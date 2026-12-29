// Synthetic JSONL only. Run in the project root with a new, empty target:
// node test/fixtures.cjs ./fixtures
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
if (!process.argv[2]) {
  console.error('Usage: node test/fixtures.cjs <new-output-directory>');
  process.exit(1);
}
const out = path.resolve(process.argv[2]);
const stamp = n => new Date(Date.UTC(2026, 10, 23, 7, 30, n)).toISOString();
const key = n => '019a6c43-f9af-702e-b2de-' + String(n).padStart(12, '0');
function make(subdir, name, fn) {
  const dir = path.join(out, subdir);
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, name);
  // Never overwrite an existing transcript, even if a real directory is passed.
  const fd = fs.openSync(file, 'wx');
  try {
    fn((obj, end = '\n') => {
      const bytes = Buffer.from((typeof obj === 'string' ? obj : JSON.stringify(obj)) + end);
      for (let pos = 0; pos < bytes.length;) pos += fs.writeSync(fd, bytes, pos);
    });
  } finally { fs.closeSync(fd); }
  return fs.statSync(file).size;
}
function meta(n, cwd = 'C:\\demo\\票务') {
  return {
    timestamp: stamp(0), type: 'session_meta',
    payload: {id: key(n), timestamp: stamp(0), cwd, source: 'cli', originator: 'codex_cli_rs'}
  };
}
function chat(n, text, role = n % 2 ? 'user' : 'assistant') {
  return {
    timestamp: stamp(n), type: 'response_item',
    payload: {type: 'message', role, content: [
      {type: role === 'assistant' ? 'output_text' : 'input_text', text}
    ]}
  };
}
function tool(n, output) {
  return {
    timestamp: stamp(n), type: 'response_item',
    payload: {type: 'function_call_output', call_id: 'call_' + n, output}
  };
}
function claude(n, type, content) {
  const message = {role: type, content};
  if (type === 'assistant') Object.assign(message, {type: 'message', id: 'msg_' + n, model: 'claude-test'});
  return {
    type, sessionId: key(2), cwd: '/home/demo/笔记', uuid: key(n + 100),
    parentUuid: n === 1 ? null : key(n + 99), isSidechain: false, timestamp: stamp(n), message
  };
}

// Two sessions, four visible messages each. A viewer should show HTML as text,
// not create elements, execute handlers, or expose any HIDDEN_... markers.
make('small', 'rollout-2026-11-23T07-30-00-' + key(1) + '.jsonl', put => {
  put(meta(1));
  put(chat(0, 'HIDDEN_SYSTEM', 'developer'));
  put(chat(0, '<environment_context>\n  <cwd>HIDDEN_ENV</cwd>\n</environment_context>', 'user'));
  const q = '帮我查票务系统里的重复订单。';
  put({timestamp: stamp(1), type: 'event_msg', payload: {type: 'user_message', message: q, images: []}});
  put(chat(1, q));
  put(tool(2, 'HIDDEN_CODEX_TOOL'));
  put(chat(2, '用订单号 银杏-739 做回归测试。\n\n```sql\nSELECT id FROM tickets;\n```'));
  put(chat(3, '这段文字要原样显示：<img src="x" onerror="document.title=\'INJECTED\'">'));
  put(chat(4, '可以。保留 &、<b>标签</b> 和中文标点。'));
});
make('small', key(2) + '.jsonl', put => {
  put(claude(1, 'user', '整理这周的读书笔记。'), '\r\n');
  put(claude(2, 'assistant', [
    {type: 'thinking', thinking: 'HIDDEN_THINKING'},
    {type: 'tool_use', id: 'toolu_1', name: 'Read', input: {file_path: 'HIDDEN_CLAUDE_TOOL'}}
  ]), '\r\n');
  put(claude(3, 'user', [{type: 'tool_result', tool_use_id: 'toolu_1', content: 'HIDDEN_RESULT'}]), '\r\n');
  put(claude(4, 'assistant', [{type: 'text', text: '笔记标签是 海盐-582。'}]), '\r\n');
  put(claude(5, 'user', [{type: 'text', text: '再给一个示例，包含 <script>document.title="INJECTED"</script>。'}]), '\r\n');
  put(claude(6, 'assistant', [{type: 'text', text: '示例\n```txt\n海风 🍃\n```'}]), '');
});

// Backups share two messages. Full and its duplicate have four. Prefix has
// only the first two. Fork diverges at the third and also has four.
for (const name of ['complete', 'prefix', 'fork', 'duplicate']) {
  make('edge', name + '.jsonl', put => {
    put(meta(3, '/demo/备份'));
    put(chat(1, '给春季新品写一句文案。'));
    put(chat(2, '从使用场景切入。'));
    if (name === 'prefix') return;
    const fork = name === 'fork';
    put(chat(3, fork ? '改成露营场景。' : '改成通勤场景。'));
    put(chat(4, fork ? '帐篷-421' : '地铁-308'));
  });
}
make('edge', 'damaged.jsonl', put => {
  put(meta(4));
  put(chat(1, '损坏前'));
  put('{"type":"event_msg",broken}');
  put(chat(2, '断点之后-916'));
  put('{"truncated":', '');
});
make('edge', 'oversize.jsonl', put => {
  put(meta(5));
  put(chat(1, '超大行之前'));
  put(tool(2, 'x'.repeat(9 * 1024 * 1024)));
  put(chat(2, '越过长行-720'), '');
});
make('edge', 'empty.jsonl', () => {});
make('edge', 'unrelated.jsonl', put => put({project: 'HIDDEN_UNRELATED', count: 4}));
make('edge', 'notes.txt', put => put('HIDDEN_TXT'));

// 256 * 200 KiB tool outputs + small text records, no giant in-memory string.
const size = make('large', 'stress.jsonl', put => {
  put(meta(6, '/demo/长对话'));
  const payload = 'HIDDEN_STRESS_' + 'x'.repeat(200 * 1024);
  for (let i = 0; i < 256; i++) {
    put(chat(i*2+1, i === 0 ? '起点-001' : '问题 ' + (i+1)));
    put(tool(i*2+2, payload));
    put(chat(i*2+2, i === 255 ? '终点-512 🚀' : '答复 ' + (i+1)));
  }
});
assert(size >= 50 * 1024 ** 2 && size < 51 * 1024 ** 2);
console.log('Fixtures created in', out);
console.log('small: 2 sessions, 8 messages; edge: 3 distinct IDs, 2 bad lines, 1 oversized line');
console.log('large: 512 messages,', size, 'bytes');
