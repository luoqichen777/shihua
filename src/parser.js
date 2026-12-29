// Only inspect the public text fields of supported transcript records.
// Keep this file dependency-free so the same code can run in a worker or in Node.
(() => {
  'use strict';

  const MAX_BYTES = 8 * 1024 * 1024;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const str = value => typeof value === 'string' ? value : '';

  function timeOf(value) {
    let time = 0;
    if (typeof value === 'number' || /^\d{10,13}$/.test(str(value))) {
      time = Number(value);
      if (time < 1e11) time *= 1000;
    } else if (typeof value === 'string') {
      time = Date.parse(value);
    }
    return time > 0 && time <= 8640000000000000 ? Math.floor(time) : 0;
  }

  function shortTitle(value) {
    const clean = value.trim().slice(0, 512).replace(/\s+/g, ' ');
    const chars = Array.from(clean);
    return chars.length > 48 ? chars.slice(0, 48).join('') + '…' : clean;
  }

  // Generated context can be a separate content block or a prefix before the
  // actual request. Only remove envelopes at the beginning of a user block.
  const prefix = /^<(environment_context|skills_instructions|permissions|app-context|system-reminder|ide_opened_file|ide_selection|user_instructions|collaboration_mode|additional_context|local-command-caveat|local-command-stdout|local-command-stderr|command-name|command-message|command-args|task-notification|subagent_notification|turn_aborted|user_shell_command|teammate-message|skill|INSTRUCTIONS)(?:\s[^>]*)?>/i;
  function userText(value) {
    let text = value;
    while (text) {
      const start = text.trimStart();
      if (/^# AGENTS\.md instructions for\b/i.test(start)) {
        const end = start.indexOf('</INSTRUCTIONS>');
        if (end < 0) return '';
        text = start.slice(end + '</INSTRUCTIONS>'.length).replace(/^[\r\n]+/, '');
        continue;
      }
      if (/^# Context from my IDE setup:/i.test(start)) {
        const match = /\n##+ My request for Codex:\s*/i.exec(start);
        if (match) text = start.slice(match.index + match[0].length);
        else return '';
        continue;
      }
      const match = prefix.exec(start);
      if (!match) break;
      const tag = '</' + match[1] + '>';
      const end = start.indexOf(tag, match[0].length);
      if (end < 0) return '';
      text = start.slice(end + tag.length).replace(/^[\r\n]+/, '');
    }
    return /^<\/?(?:image|audio|file|image_asset_pointer)(?:\s[^>]*)?>\s*$/i.test(text.trimStart()) ? '' : text;
  }

  function visibleText(content, role) {
    const blocks = Array.isArray(content) ? content : [content];
    const lines = [];
    for (const block of blocks) {
      let text = str(block);
      if (object(block) && ['text', 'input_text', 'output_text'].includes(block.type)) {
        if (block.hidden || block.isMeta || block.visibility === 'hidden') continue;
        text = str(block.text);
      }
      if (role === 'user') text = userText(text);
      if (text.trim()) lines.push(text);
    }
    return lines.join('\n');
  }

  function hidden(item) {
    return item.hidden || item.isMeta || item.isSidechain || item.isCompactSummary ||
      item.isVirtual || item.isApiErrorMessage || item.visibility === 'hidden' ||
      ['analysis', 'reasoning', 'thinking', 'internal'].includes(item.phase) ||
      item.channel === 'analysis' || item.moderation?.moderated;
  }

  function transcript(maxWeight) {
    let id = '', source = '', cwd = '', custom = '', generated = '';
    let start = 0, end = 0, weight = 0, internal = false;
    const messages = [];
    const pending = [];
    const seen = new Set();

    function includeTime(time) {
      if (!time) return;
      start = start ? Math.min(start, time) : time;
      end = Math.max(end, time);
    }
    function add(role, content, time, line, origin) {
      if (role !== 'user' && role !== 'assistant') return;
      const text = visibleText(content, role);
      if (!text) return;
      includeTime(time);
      // Pair each response_item with at most one nearby event_msg. Identical
      // prompts from the same channel (e.g. two "continue"s) remain distinct.
      if (origin) {
        if (pending.length && pending[0].role !== role) pending.length = 0;
        const key = text.trim().replace(/\r\n/g, '\n');
        const index = pending.findIndex(p => p.origin !== origin && p.key === key &&
          (!time || !p.time || Math.abs(p.time - time) <= 5000));
        if (index >= 0) {
          pending.splice(index, 1);
          return;
        }
        pending.push({role, origin, key, time});
        if (pending.length > 8) pending.shift();
      }
      // Same accounting as the import worker. Check before retaining each
      // message so a very large individual file cannot exhaust the session budget.
      weight += text.length + 60;
      if (weight > maxWeight) {
        const error = new RangeError('Transcript exceeds the remaining display budget');
        error.code = 'TEXT_LIMIT';
        throw error;
      }
      messages.push({role, text, time, line});
      return true;
    }

    function accept(record, line) {
      if (internal || hidden(record)) return;
      const type = record.type;
      const payload = record.payload;
      if (source !== 'Claude Code' && object(payload)) {
        if (type === 'session_meta') {
          source = 'Codex';
          internal = ['subagent', 'guardian_review', 'memory_consolidation'].includes(payload.thread_source) ||
            Boolean(payload.source?.subagent || payload.source?.internal) ||
            /^(?:subagent|internal)(?:_|$)/.test(str(payload.source));
          id ||= str(payload.id) || str(payload.thread_id) || str(payload.session_id);
          cwd ||= str(payload.cwd);
          custom ||= str(payload.title) || str(payload.thread_name);
          includeTime(timeOf(payload.timestamp) || timeOf(record.timestamp));
          return;
        }
        if (type === 'turn_context') {
          cwd ||= str(payload.cwd);
          return;
        }
        if (hidden(payload)) return;
        const time = timeOf(record.timestamp) || timeOf(payload.timestamp);
        if (type === 'event_msg') {
          if (payload.type === 'task_started' || payload.type === 'task_complete' ||
              payload.type === 'turn_started' || payload.type === 'turn_complete') pending.length = 0;
          if (payload.type === 'thread_name_updated') custom = str(payload.thread_name);
          if (payload.type !== 'user_message' && payload.type !== 'agent_message') return;
          source = 'Codex';
          add(payload.type === 'user_message' ? 'user' : 'assistant', payload.message, time, line, type);
          return;
        }
        if (type === 'response_item' && payload.type === 'message') {
          source = 'Codex';
          add(payload.role, payload.content, time, line, type);
          return;
        }
      }

      if (source === 'Codex') return;
      if (type === 'custom-title') custom = str(record.customTitle);
      if (type === 'ai-title') generated = str(record.aiTitle);
      if (type !== 'user' && type !== 'assistant') return;
      const msg = record.message;
      if (!object(msg) || hidden(msg) || (msg.role && msg.role !== type)) return;
      if (record.toolUseResult != null || record.sourceToolAssistantUUID != null) return;
      source = 'Claude Code';
      id ||= str(record.sessionId) || str(record.session_id);
      cwd ||= str(record.cwd);
      const uuid = str(record.uuid);
      if (uuid && seen.has(uuid)) return;
      if (add(type, msg.content, timeOf(record.timestamp) || timeOf(msg.timestamp), line, '') && uuid) {
        seen.add(uuid);
      }
    }

    function finish() {
      if (internal || !messages.length) return null;
      const first = messages.find(m => m.role === 'user') || messages[0];
      const title = shortTitle(custom) || shortTitle(generated) || shortTitle(first.text) || '未命名对话';
      return {id, source, cwd, title, start, end, messages};
    }
    return {accept, finish};
  }

  async function parse(blob, filePath = '', onProgress, maxWeight = Infinity) {
    // Deliberately identify files by their contents. A history.jsonl or
    // session_index.jsonl record is never considered a transcript message.
    const log = transcript(maxWeight);
    const decoder = new TextDecoder('utf-8', {fatal: true});
    let line = 0, badLines = 0, skippedLines = 0;
    let read = 0, reported = 0, length = 0;
    let fragments = [];
    function part(bytes) {
      length += bytes.length;
      if (length > MAX_BYTES) fragments.length = 0;
      else if (bytes.length) fragments.push(bytes);
    }
    function flush() {
      line++;
      if (length > MAX_BYTES) {
        skippedLines++;
      } else if (length) {
        let bytes = fragments[0];
        if (fragments.length > 1) {
          bytes = new Uint8Array(length);
          let offset = 0;
          for (const chunk of fragments) {
            bytes.set(chunk, offset);
            offset += chunk.length;
          }
        }
        let obj;
        try {
          const raw = decoder.decode(bytes);
          if (raw.trim()) {
            obj = JSON.parse(raw);
            if (!object(obj)) badLines++;
          }
        } catch {
          badLines++;
        }
        if (object(obj)) log.accept(obj, line);
      }
      fragments.length = 0;
      length = 0;
    }

    const reader = blob.stream().getReader();
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        let offset = 0;
        while (offset < value.length) {
          const lf = value.indexOf(10, offset);
          if (lf < 0) {
            part(value.subarray(offset));
            break;
          }
          part(value.subarray(offset, lf));
          flush();
          offset = lf + 1;
        }
        read += value.length;
        if (read - reported >= 512 * 1024) {
          onProgress?.(read);
          reported = read;
        }
      }
      if (length) flush();
      if (!read || reported !== read) onProgress?.(read);
    } catch (error) {
      try { await reader.cancel(); } catch { /* Keep the original error. */ }
      throw error;
    } finally {
      reader.releaseLock();
    }
    return {session: log.finish(), badLines, skippedLines};
  }
  globalThis.LogParser = {parse};
})();
