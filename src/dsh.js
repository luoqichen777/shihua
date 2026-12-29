// DeepSeek Harness. Read the logical transcript only, never the model stream,
// tool results or subagent logs. ZIP dispatch passes the root JSONL as a Blob.
(() => {
  'use strict';
  const MAX_LINE = 8 * 1024 ** 2;
  const MAX_EXPANDED = 512 * 1024 ** 2;
  const string = v => typeof v === 'string' ? v : '';
  const time = v => Number.isSafeInteger(v) && v > 0 && v <= 8640000000000000 ? v : 0;
  const header = v => v?.type === 'session' && typeof v.id === 'string' &&
    (Number.isInteger(v.version) || typeof v.createdAt === 'number');
  const content = blocks => Array.isArray(blocks) ? blocks.filter(b =>
    b?.type === 'text' && !b.hidden && b.visibility !== 'hidden' && string(b.text).trim()
  ).map(b => b.text).join('\n\n') : '';

  async function parse(blob, path = '', onProgress, maxWeight = Infinity) {
    const compressed = /\.zst(?:d)?$/i.test(path);
    const named = /(?:^|[\\/])session(?:\.v\d+)?\.jsonl(?:\.zst(?:d)?)?$/i.test(path);
    if (!compressed && !named) {
      // Allow renamed exports without processing large non-DSH logs twice.
      const first = (await blob.slice(0, 65536).text()).trimStart().split('\n', 1)[0];
      try { if (!header(JSON.parse(first))) return null; } catch { return null; }
    }
    const messages = [];
    let id = '', cwd = '', title = '', start = 0, end = 0;
    let detected = false, subagent = false, weight = 0;
    let badLines = 0, skippedLines = 0, line = 0;
    function accept(row) {
      if (header(row)) {
        if (detected && id && id !== row.id) throw new Error('DSH 日志中混有不同会话');
        detected = true;
        subagent ||= row.origin === 'subagent';
        id = row.id.slice(0, 1024);
        cwd = string(row.cwd).slice(0, 8192);
        start = time(row.createdAt);
        return;
      }
      if (subagent || row.hidden || row.visibility === 'hidden') return;
      if (row.type === 'session/title') {
        title = string(row.data?.title).slice(0, 512);
        return;
      }
      if (row.surfaceOp !== 'append') return;
      let role, blocks;
      if (row.type === 'user/message' && row.data?.source?.kind === 'user') {
        role = 'user';
        blocks = row.data.content;
      } else if (row.type === 'assistant/message' && !row.data?.message?.hidden) {
        role = 'assistant';
        blocks = row.data?.message?.content;
      } else return;
      if (!Array.isArray(blocks)) return;
      detected = true;
      const text = content(blocks);
      if (!text) return;
      weight += text.length + 60;
      if (weight > maxWeight) {
        const error = new RangeError('DSH 会话超过本页文本容量');
        error.code = 'TEXT_LIMIT';
        throw error;
      }
      const stamp = time(row.time);
      if (stamp && (!start || stamp < start)) start = stamp;
      end = Math.max(end, stamp);
      messages.push({role, text, time:stamp, line});
    }
    const decoder = new TextDecoder('utf-8', {fatal:true});
    let pending = new Uint8Array(8192), size = 0, expanded = 0;
    function flush() {
      ++line;
      if (size > MAX_LINE) skippedLines++;
      else if (size) {
        let row;
        try {
          const raw = decoder.decode(pending.subarray(0, size));
          if (raw.trim()) {
            row = JSON.parse(raw);
            if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error();
          }
        } catch { badLines++; row = null; }
        if (row) accept(row);
      }
      size = 0;
    }
    function consume(bytes) {
      expanded += bytes.length;
      if (compressed && expanded > MAX_EXPANDED) throw new RangeError('DSH 解压后超过 512 MiB');
      for (let pos = 0; pos < bytes.length;) {
        const next = bytes.indexOf(10, pos);
        const stop = next < 0 ? bytes.length : next;
        const total = size + stop - pos;
        if (total <= MAX_LINE) {
          if (total > pending.length) {
            const grown = new Uint8Array(Math.min(MAX_LINE, Math.max(total, pending.length * 2)));
            grown.set(pending);
            pending = grown;
          }
          pending.set(bytes.subarray(pos, stop), size);
        }
        size = total;
        if (next >= 0) flush();
        pos = stop + 1;
      }
    }
    const unpack = compressed ? new globalThis.fzstd.Decompress(consume) : null;
    const reader = blob.stream().getReader();
    let read = 0;
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (!unpack) consume(value);
        else {
          // Bound recursive transitions when a chunk contains many tiny frames.
          for (let i = 0; i < value.length; i += 4096) unpack.push(value.subarray(i, i+4096), false);
        }
        read += value.length;
        onProgress?.(read);
      }
      if (unpack) {
        if (!read) throw new Error('DSH 压缩日志为空');
        try {
          unpack.push(new Uint8Array(), true);
          if (typeof unpack.s === 'number' && unpack.s > 0) badLines++;
        } catch (e) {
          // A torn final frame does not erase complete lines from earlier frames.
          if (e.code !== 5 || !detected) throw e;
          badLines++;
          size = 0;
        }
      }
      if (size) flush();
    } catch (e) {
      try { await reader.cancel(); } catch {}
      throw e;
    } finally { reader.releaseLock(); }
    if (!detected) return null;
    if (subagent || !messages.length) return {session:null, badLines, skippedLines};
    const first = messages.find(m => m.role === 'user') || messages[0];
    const chars = Array.from((title.trim() || first.text.trim().slice(0, 512)).replace(/\s+/g, ' '));
    title = chars.slice(0, 48).join('') + (chars.length > 48 ? '…' : '');
    const session = {id, cwd, source:'DSH', title, start, end:end || start, messages};
    return {session, badLines, skippedLines};
  }
  globalThis.DSH = {parse};
})();
