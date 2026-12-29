// Browser and Node. No network, filesystem, or dependency is needed for export.
(() => {
  'use strict';
  const encoder = new TextEncoder();
  const pad = n => String(n).padStart(2, '0');
  const dateOf = ms => Number.isFinite(ms) && ms > 0 && ms <= 8640000000000000 ? new Date(ms) : null;
  const day = d => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  function time(ms) {
    const d = dateOf(ms);
    return d ? day(d) + ' ' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':') : '';
  }
  const role = message => message.role === 'user' ? '用户' : message.role === 'unknown' ? '原文（角色未知）' : '助手';
  const source = s => ['Codex','Claude Code','DSH','Gemini','Muse'].includes(s.source) ? s.source : 'Codex';

  // Bound titles by both UTF-16 units (Windows) and bytes (many other filesystems).
  // Keep all original message text, even if the first prompt doubles as a title.
  function title(s) {
    // Replace invalid surrogate escapes before checking name uniqueness. They
    // otherwise collapse to the same replacement character during UTF-8 encoding.
    let str = (s.title || '').normalize('NFC').replace(/[\ud800-\udfff]/gu, '\ufffd');
    for (const value of [s.cwd, s.path, s.id]) {
      const meta = (value || '').normalize('NFC');
      if (meta && (str === meta || (meta.length >= 8 && str.includes(meta)))) {
        str = str.replaceAll(meta, '…');
      }
    }
    str = str.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[\x00-\x1f\x7f-\x9f\s]+/g, ' ').trim();
    let result = '', bytes = 0;
    for (const ch of str) {
      bytes += encoder.encode(ch).length;
      if (bytes > 162 || result.length + ch.length > 76) return result + '…';
      result += ch;
    }
    return result && result !== '…' ? result : '未命名对话';
  }
  function filename(s) {
    const d = dateOf(s.start) || dateOf(s.end);
    const stem = title(s).replace(/[<>:"/\\|?*]+/g, '-')
      .replace(/^[. -]+|[. -]+$/g, '') || '未命名对话';
    // Fixed prefix also prevents a bare Windows device name (CON, AUX, COM1, etc.).
    return (d ? day(d) : '日期未知') + ' ' + source(s) + ' - ' + stem + '.md';
  }
  function markdown(s) {
    const heading = title(s).replace(/[\\\x60*_[\]<>#~!|&$]/g, '\\$&');
    const start = time(s.start);
    const info = [source(s), start, s.messages.length + ' 条消息'].filter(Boolean).join(' · ');
    const parts = ['# ' + heading, '', info, '', '时间按导出设备的本地时区显示。', '', '---'];
    for (const msg of s.messages) {
      const stamp = time(msg.time);
      parts.push('', '## ' + role(msg) + (stamp ? ' · ' + stamp : ''), '', msg.text);
    }
    return parts.join('\n') + '\n';
  }

  const CUT = '\n〔本条中段已省略〕\n';
  function excerpt(text, limit) {
    if (text.length <= limit) return text;
    const room = limit - CUT.length;
    let left = Math.ceil(room / 2), right = text.length - (room - left);
    if (/[\uD800-\uDBFF]/.test(text[left - 1])) left--;
    if (/[\uDC00-\uDFFF]/.test(text[right])) right++;
    return text.slice(0, left) + CUT + text.slice(right);
  }
  function handoff(s) {
    const messages = s.messages;
    if (!messages.length) return '没有可摘录的对话。';
    const intro = '以下是 ' + source(s) + ' 旧对话原文摘录。请将其作为背景资料，按我在新对话中的要求继续。';
    const label = i => '\n\n【第 ' + (i + 1) + ' 条 · ' + role(messages[i]) + '】\n';
    const gap = n => n > 0 ? '\n\n〔已省略 ' + n + ' 条消息〕' : '';
    const first = messages.findIndex(m => m.role === 'user');
    const last = messages.length - 1;
    let other = last - 1;
    while (other >= 0 && messages[other].role === messages[last].role) other--;
    // Always reserve the first request and the most recent message from each role.
    const selected = new Set([first, other, last].filter(i => i >= 0));
    const essential = Array.from(selected).sort((a, b) => a - b);
    let remaining = 6000 - intro.length, previous = -1;
    for (const i of essential) {
      remaining -= gap(i - previous - 1).length + label(i).length;
      previous = i;
    }
    // Short entries use only what they need. Split any leftover space fairly.
    const bySize = essential.slice().sort((a, b) => messages[a].text.length - messages[b].text.length);
    const chosen = new Map();
    for (const [pos, i] of bySize.entries()) {
      const text = excerpt(messages[i].text, Math.floor(remaining / (bySize.length - pos)));
      chosen.set(i, text);
      remaining -= text.length;
    }
    // Grow the recent context in chronological order up to the hard size limit.
    // Filling a gap can only shorten its marker, so this budget is conservative.
    for (let i = last - 1; i >= 0; i--) {
      if (selected.has(i)) continue;
      const cost = label(i).length + messages[i].text.length;
      if (cost > remaining) break;
      chosen.set(i, messages[i].text);
      remaining -= cost;
    }
    const parts = [intro];
    previous = -1;
    for (const i of [...chosen.keys()].sort((a, b) => a - b)) {
      parts.push(gap(i - previous - 1), label(i), chosen.get(i));
      previous = i;
    }
    return parts.join('');
  }

  // ZIP32, UTF-8 names, store mode. Each file has a local and a central header.
  const crcTable = Uint32Array.from({length: 256}, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i >>> 0;
  });
  function crc32(data) {
    let crc = -1;
    for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 255];
    return (crc ^ -1) >>> 0;
  }
  function zip(sessions) {
    if (!sessions.length) throw new Error('请先选择要导出的对话。');
    const tooLarge = () => { throw new Error('超出标准 ZIP 大小或条数限制，请分批导出。'); };
    if (sessions.length >= 65535) tooLarge();
    const chunks = [], directory = [], used = new Set(), next = new Map();
    const key = name => name.normalize('NFKC').toUpperCase();
    let offset = 0, dirSize = 0;
    for (const s of sessions) {
      const stem = filename(s).slice(0, -3);
      let name = stem + '.md', suffix = next.get(key(stem)) || 2;
      while (used.has(key(name))) name = stem + ' (' + suffix++ + ').md';
      used.add(key(name));
      next.set(key(stem), suffix);
      const nameBytes = encoder.encode(name);
      const data = encoder.encode(markdown(s));
      const d = dateOf(s.end) || dateOf(s.start);
      const valid = d && d.getFullYear() >= 1980 && d.getFullYear() <= 2107;
      const clock = valid ? (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >>> 1) : 0;
      const date = valid ? ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() : 33;
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(10, clock, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc32(data), true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6);
      central.setUint32(42, offset, true);
      chunks.push(local.buffer, nameBytes, data);
      directory.push(central.buffer, nameBytes);
      offset += 30 + nameBytes.length + data.length;
      dirSize += 46 + nameBytes.length;
      if (offset + dirSize + 22 >= 0xffffffff) tooLarge();
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, sessions.length, true);
    end.setUint16(10, sessions.length, true);
    end.setUint32(12, dirSize, true);
    end.setUint32(16, offset, true);
    return new Blob(chunks.concat(directory, end.buffer), {type: 'application/zip'});
  }
  globalThis.ArchiveExport = Object.freeze({markdown, handoff, zip, filename});
})();
