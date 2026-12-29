// Gemini CLI session files and Google Takeout's Gemini Apps activity export.
// Parsing must also work in a Web Worker without a DOM or network access.
(() => {
  'use strict';
  const MiB = 1024 * 1024;
  const str = v => typeof v === 'string' ? v : '';
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const weight = m => m?.text ? m.text.length + 60 : 0;

  function check(n, limit) {
    if (n <= limit) return;
    const err = new RangeError('Gemini 对话超出当前文本容量');
    err.code = 'TEXT_LIMIT';
    throw err;
  }
  function stamp(value) {
    let n = typeof value === 'number' || /^\d{10,13}$/.test(str(value))
      ? Number(value) : Date.parse(str(value));
    if (n > 0 && n < 1e11 && !isNaN(Number(value))) n *= 1000;
    return n > 0 && n <= 8640000000000000 ? Math.floor(n) : 0;
  }
  function session(id, cwd, messages, meta = {}) {
    const first = messages.find(m => m.role === 'user') || messages[0];
    const title = str(meta.summary).trim() || first.text;
    const chars = Array.from(title.trim().slice(0, 512).replace(/\s+/g, ' '));
    let start = stamp(meta.startTime), end = stamp(meta.lastUpdated);
    for (const {time} of messages) {
      if (!time) continue;
      if (!start || time < start) start = time;
      if (time > end) end = time;
    }
    return {source:'Gemini', id, cwd, messages, start:start || end, end:end || start,
      title:chars.slice(0, 48).join('') + (chars.length > 48 ? '…' : '')};
  }

  // Only extract text. Do not insert markup in a document or resolve linked assets.
  function plain(html) {
    const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',hellip:'…'};
    return str(html).replace(/<!--[\s\S]*?-->/g,'')
      .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
      .replace(/<br\b[^>]*>|<\/(?:p|div|h[1-6]|li|tr|blockquote|pre)\s*>/gi,'\n')
      .replace(/<li\b[^>]*>/gi,'- ').replace(/<\/t[dh]>/gi,'\t')
      .replace(/<\/?[a-z][^<>]*>/gi,'')
      .replace(/&(#\d{1,8}|#x[0-9a-f]{1,6}|[a-z]+);/gi,(raw,key) => {
        if (key[0] !== '#') return Object.hasOwn(entities,key) ? entities[key] : raw;
        const n = /^#x/i.test(key) ? parseInt(key.slice(2),16) : Number(key.slice(1));
        return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : raw;
      }).replace(/\n{3,}/g,'\n\n').trim();
  }
  function parts(content) {
    return list(content).map(p => {
      if (typeof p === 'string') return p;
      if (!object(p) || p.thought || p.hidden || p.functionResponse || p.functionCall ||
          p.inlineData || p.type && p.type !== 'text') return '';
      return str(p.text);
    }).join('');
  }
  function interaction(value) {
    if (typeof value === 'string' && /^[\s]*[{\[]/.test(value)) {
      try { value = JSON.parse(value); } catch { return ''; }
    }
    if (object(value)) value = value.text ?? value.parts ?? value.content?.parts ?? value.content;
    return parts(value).trim();
  }
  function threadId(row) {
    const explicit = str(row.conversationId) || str(row.threadId);
    if (explicit) return explicit;
    const urls = [row.titleUrl, ...list(row.details).map(d => d?.url)];
    for (const url of urls) {
      const m = /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/(?:c\/)?([\w-]+)\/?(?:[?#]|$)/i.exec(str(url));
      if (m && !/^(?:new|c|activity|settings)$/i.test(m[1])) return m[1];
    }
    return '';
  }
  function takeout(rows, limit) {
    const groups = new Map();
    let used = 0, recognized = false, missing = 0;
    const marker = /^(?:Google\s*)?Gemini(?:\s*(?:Apps?(?: Activity)?|应用(?:活动记录)?|應用(?:程式)?(?:活動記錄)?))?$/i;
    const prefix = /^(?:Prompted\b|(?:已|你|您)?(?:输入了?|輸入了?|发出(?:了)?|傳送了?|提交了?)?提示(?:词|詞|语|詞內容|了)?|(?:已|你|您)?(?:提问|提問|询问|詢問|问|問)(?:了)?)(?:\s*[:：]\s*|\s+|(?=[“「]))/i;
    for (let i = 0; i < rows.length; ++i) {
      const row = rows[i];
      // Full Takeout archives can also contain searches, maps and other personal activity.
      if (!object(row) || ![row.header, ...list(row.products)].some(x => marker.test(str(x).trim()))) continue;
      recognized = true;
      const details = list(row.details);
      const field = re => {
        const d = details.find(item => re.test(str(item?.name).trim()));
        return interaction(d?.value ?? d?.text ?? d?.content);
      };
      const title = str(row.title).trim();
      const prompt = field(/^(?:Request|Prompt|请求|請求|提示词|提示詞)$/i) ||
        (prefix.test(title) ? title.replace(prefix,'').trim() : '');
      const answer = list(row.safeHtmlItem).map(item => plain(item?.html ?? item)).filter(Boolean).join('\n') ||
        field(/^(?:Response|Answer|答复|回覆|回复|响应|回應)$/i);
      const turns = list(row.userInteractions).map(x => [interaction(x?.request),interaction(x?.response)])
        .filter(([q,a]) => q || a);
      if (!turns.length) {
        if (!prompt && !answer) continue;
        turns.push([prompt || title,answer]);
      } else if (turns.length === 1) {
        turns[0][0] ||= prompt;
        turns[0][1] ||= answer;
      }
      const id = threadId(row);
      // Without an explicit thread identity, keep each activity separate.
      const key = id || i;
      if (!groups.has(key)) groups.set(key, {id,messages:[]});
      const time = stamp(row.time);
      for (const [question,reply] of turns) {
        if (question && !reply) missing++;
        for (const [role,text] of [['user',question],['assistant',reply]]) {
          if (!text) continue;
          const m = {role,text,time,line:i+1};
          check(used += weight(m),limit);
          groups.get(key).messages.push(m);
        }
      }
    }
    if (!recognized) return null;
    const sessions = [];
    for (const {id,messages} of groups.values()) {
      messages.sort((a,b) => (a.time || Infinity) - (b.time || Infinity));
      sessions.push(session(id,'',messages));
    }
    const result = {sessions,badLines:0,skippedLines:0};
    if (missing) result.note = `Gemini 导出中有 ${missing} 条记录只有提示词，未找到对应回复。`;
    else if (!sessions.length) result.note = 'Gemini 活动中没有可识别的问答。';
    return result;
  }

  // Replay the CLI's append-only log, replacing rewritten IDs in place.
  // Only keep display text and ordering anchors, never raw tool results.
  function cli(path, limit) {
    const meta = {}, records = new Map();
    let used = 0, recognized = false;
    function put(id, rec) {
      used += weight(rec) - weight(records.get(id));
      check(used,limit);
      records.set(id,rec);
    }
    function remove(id) {
      used -= weight(records.get(id));
      records.delete(id);
    }
    function message(m, line) {
      if (!object(m) || !['user','gemini','info','error','warning'].includes(m.type)) return;
      if (m.type === 'gemini') recognized = true;
      const id = str(m.id) || Symbol();
      if (m.hidden || !['user','gemini'].includes(m.type)) { put(id,null); return; }
      const role = m.type === 'user' ? 'user' : 'assistant';
      const display = parts(m.displayContent);
      const text = display.trim() ? display : parts(m.content);
      put(id,{role,time:stamp(m.timestamp),text,line,display:!!display.trim()});
    }
    function process(record,line,document=false) {
      const data = object(record.$set) ? record.$set : record;
      if (str(data.sessionId) && str(data.projectHash)) recognized = true;
      if (data.sessionId || record.$set || Array.isArray(data.messages)) {
        for (const k of ['sessionId','projectHash','startTime','lastUpdated','summary','cwd','kind']) {
          if (typeof data[k] === 'string') meta[k] = data[k];
        }
        if (Array.isArray(data.messages)) {
          if (record.$set) { records.clear(); used = 0; }
          data.messages.forEach((m,i) => message(m,document ? i+1 : line));
        }
      } else if (typeof record.$rewindTo === 'string') {
        let drop = !records.has(record.$rewindTo);
        for (const id of records.keys()) {
          if (id === record.$rewindTo) drop = true;
          if (drop) remove(id);
        }
      } else if (object(record.$patch)) {
        const p = record.$patch;
        for (const change of [p,...list(p.updates)]) {
          const prev = records.get(change?.id);
          if (prev && !prev.display && change.content !== undefined) {
            put(change.id,{...prev,text:parts(change.content),line});
          }
        }
        for (const id of list(p.removeIds)) remove(id);
        for (const id of list(p.orderIds)) {
          if (!records.has(id)) continue;
          const rec = records.get(id);
          records.delete(id); records.set(id,rec);
        }
      } else {
        message(record,line);
      }
    }
    function finish(badLines=0,skippedLines=0) {
      if (!recognized) return null;
      const result = {sessions:[],badLines,skippedLines};
      if (meta.kind === 'subagent') return result;
      const messages = [];
      for (const rec of records.values()) {
        if (!rec || !rec.text.trim()) continue;
        const {role,text,time,line} = rec;
        if (role === 'user' && /^\s*<(?:session_context|hook_context)>/.test(text)) continue;
        messages.push({role,text,time,line});
      }
      const project = path.replace(/\\/g,'/').match(/(?:^|\/)([^/]+)\/chats\/[^/]+$/i)?.[1];
      if (messages.length) result.sessions.push(session(meta.sessionId || '',meta.cwd || project || meta.projectHash || '',messages,meta));
      return result;
    }
    return {process,finish};
  }

  async function jsonLines(blob,path,onProgress,limit) {
    const log = cli(path,limit);
    const decoder = new TextDecoder('utf-8',{fatal:true});
    let bad = 0, skipped = 0, line = 0, read = 0, last = 0, length = 0, chunks = [];
    const add = chunk => {
      length += chunk.length;
      if (length > 8*MiB) chunks = [];
      else if (chunk.length) chunks.push(chunk);
    };
    function flush() {
      line++;
      if (length > 8*MiB) skipped++;
      else if (length) {
        let data = chunks[0];
        if (chunks.length > 1) {
          data = new Uint8Array(length);
          let offset = 0;
          for (const chunk of chunks) { data.set(chunk,offset); offset += chunk.length; }
        }
        let row;
        try {
          const s = decoder.decode(data);
          if (s.trim()) { row = JSON.parse(s); if (!object(row)) bad++; }
        } catch { bad++; }
        if (object(row)) log.process(row,line);
      }
      length = 0; chunks = [];
    }
    const stream = blob.stream().getReader();
    try {
      while (true) {
        const {done,value} = await stream.read();
        if (done) break;
        let start = 0;
        while (start < value.length) {
          const lf = value.indexOf(10,start);
          if (lf < 0) { add(value.subarray(start)); break; }
          add(value.subarray(start,lf)); flush(); start = lf+1;
        }
        read += value.length;
        if (read-last >= MiB/2) { onProgress?.(read); last = read; }
      }
      if (length) flush();
      if (last !== read) onProgress?.(read);
      return log.finish(bad,skipped);
    } catch (error) {
      try { await stream.cancel(); } catch {}
      throw error;
    } finally { stream.releaseLock(); }
  }

  async function parse(blob,path='',onProgress,maxWeight=Infinity) {
    if (/\.(?:jsonl|ndjson)$/i.test(path)) {
      const sample = await blob.slice(0,65536).text();
      if (!/"(?:projectHash|\$set|\$patch|\$rewindTo)"\s*:|"type"\s*:\s*"gemini"/.test(sample) &&
          !/(?:^|[\\/])(?:\.gemini[\\/]|session-[^\\/]+$)/i.test(path)) return null;
      return jsonLines(blob,path,onProgress,maxWeight);
    }
    if (blob.size > 128*MiB) {
      const sample = await blob.slice(0,65536).text();
      if (!/"(?:projectHash|header|products)"\s*:/.test(sample) || !/gemini|projectHash/i.test(sample)) return null;
      return {sessions:[],badLines:0,skippedLines:0,note:'Gemini JSON 超过 128 MiB，请分批导出。'};
    }
    let doc;
    try { doc = JSON.parse(await blob.text()); }
    catch (e) { if (e instanceof SyntaxError) return null; throw e; }
    if (Array.isArray(doc)) {
      const result = takeout(doc,maxWeight);
      if (result) onProgress?.(blob.size);
      return result;
    }
    if (!object(doc) || !Array.isArray(doc.messages) ||
        !(str(doc.projectHash) && str(doc.sessionId) || doc.messages.some(m => m?.type === 'gemini'))) return null;
    const log = cli(path,maxWeight);
    log.process(doc,1,true);
    onProgress?.(blob.size);
    return log.finish();
  }
  globalThis.Gemini = {parse};
})();
