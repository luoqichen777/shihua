'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {crc32} = require('node:zlib');
require('../src/export.js');
const {markdown, handoff, zip, filename} = globalThis.ArchiveExport;

const stamp = new Date(2026, 6, 1, 12, 34, 56).getTime();
const code = '\x60\x60\x60js\nconsole.log("好");\n\x60\x60\x60';
const msg = (text, role = 'user') => ({role, text, time: stamp, line: 1});
const sample = (extra = {}) => ({
  id: 'sample-abc-def', source: 'Codex', path: 'old/session.jsonl', cwd: 'C:\\workspace\\private',
  title: '夏天的对话 🥥', start: stamp, end: stamp + 2000,
  messages: [msg('写两个例子\n\n保留空行。'), msg(code, 'assistant')], ...extra
});
test('Markdown preserves message content and uses local time without automatic paths or IDs', () => {
  const s = sample();
  s.title += '\n' + [s.id, s.path, s.cwd, '[标题]'].join(' ');
  const md = markdown(s);
  assert.ok(md.includes('## 用户 · 2026-07-01 12:34:56\n\n写两个例子\n\n保留空行。'));
  assert.ok(md.includes('## 助手 · 2026-07-01 12:34:56\n\n' + code));
  assert.ok(md.includes('\\[标题\\]'));
  for (const key of ['id', 'path', 'cwd']) {
    assert.ok(!md.includes(s[key]));
    assert.ok(!filename(s).includes(s[key]));
  }
  const unknown = sample({start: 0, end: 0, messages: [{role:'user', text:'好', time:0}]});
  assert.doesNotMatch(markdown(unknown), /1970|Invalid Date/);
  assert.match(filename(unknown), /^日期未知/);
});
test('filenames remain flat, UTF-8 bounded, and valid on Windows', () => {
  for (const title of ['... /\\..\\CON.*', 'a:\n|?<" >\0\u202e', '🥥'.repeat(300), '中文'.repeat(500), 'NUL', '']) {
    const name = filename(sample({title}));
    assert.match(name, /^2026-07-01 Codex - .+\.md$/u);
    assert.doesNotMatch(name, /[\x00-\x1f<>:"/\\|?*\u202e\ufffd]/);
    assert.ok(Buffer.byteLength(name) < 225);
    assert.equal(Buffer.from(name).toString(), name);
  }
});
test('handoff extracts individual positions once, in source order', () => {
  const short = handoff(sample({source: 'Claude Code'}));
  assert.match(short, /Claude Code/);
  assert.equal(short.split('写两个例子').length, 2);
  assert.equal(short.split(code).length, 2);
  assert.ok(short.indexOf('写两个例子') < short.indexOf(code));
  assert.doesNotMatch(short, /已省略/);
  assert.match(handoff(sample({messages: []})), /没有/);
  const solo = handoff(sample({messages: [msg('仅一次', 'assistant')]}));
  assert.equal(solo.split('仅一次').length, 2);
});
test('handoff preserves latest request, reply and first task even with huge messages', () => {
  const long = '🥥'.repeat(6000);
  for (const lastRole of ['user', 'assistant']) {
    const otherRole = lastRole === 'user' ? 'assistant' : 'user';
    const s = sample({messages: [
      msg('首问' + long + '首尾'), msg('不应保留' + long, 'assistant'),
      msg('倒二' + long + '倒二尾', otherRole), msg('最新' + long + '最新尾', lastRole)
    ]});
    const result = handoff(s);
    assert.ok(result.length <= 6000);
    assert.equal(Buffer.from(result).toString(), result);
    assert.match(result, /首问.*中段已省略.*首尾.*已省略 1 条消息.*倒二.*倒二尾.*最新.*最新尾/s);
    assert.doesNotMatch(result, /不应保留/);
  }
});
test('handoff stays bounded across many tiny messages and consecutive assistant messages', () => {
  const messages = [msg('需求')];
  for (let i = 1; i < 2000; i++) messages.push(msg('片段 ' + i, 'assistant'));
  const result = handoff(sample({messages}));
  assert.ok(result.length <= 6000);
  assert.match(result, /需求.*已省略.*片段 1998.*片段 1999$/s);
  const positions = Array.from(result.matchAll(/【第 (\d+) 条/g), m => Number(m[1]));
  assert.ok(positions.every((n, i) => i === 0 || n > positions[i - 1]));
});

function cases() {
  return [sample(), sample(), sample({title: '夏天的对话 🥥 (2)'}),
    sample({title: 'Case'}), sample({title: 'case'}), sample({title: '../CON\\设备名'}),
    sample({title: '损坏的转义\ud800'}), sample({title: '损坏的转义\udc00'}),
    sample({title: '长记录', messages: [msg('压缩包测试 🥥\n'.repeat(10000))]})];
}
test('ZIP records contain valid UTF-8 names, offsets, checksums and complete Markdown', async () => {
  const sessions = cases();
  const result = zip(sessions);
  assert.ok(result instanceof Blob);
  assert.equal(result.type, 'application/zip');
  const bytes = Buffer.from(await result.arrayBuffer());
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), sessions.length);
  let c = bytes.readUInt32LE(end + 16);
  assert.equal(c + bytes.readUInt32LE(end + 12), end);
  const names = new Set();
  for (const session of sessions) {
    assert.equal(bytes.readUInt32LE(c), 0x02014b50);
    const l = bytes.readUInt32LE(c + 42);
    assert.equal(bytes.readUInt32LE(l), 0x04034b50);
    assert.equal(bytes.readUInt16LE(c + 8), 0x800);
    assert.equal(bytes.readUInt16LE(l + 6), 0x800);
    const n = bytes.readUInt16LE(c + 28);
    const name = bytes.toString('utf8', c + 46, c + 46 + n);
    assert.equal(name, bytes.toString('utf8', l + 30, l + 30 + n));
    assert.doesNotMatch(name, /[/\\]/);
    assert.ok(!names.has(name.toUpperCase()));
    names.add(name.toUpperCase());
    const start = l + 30 + n;
    const data = bytes.subarray(start, start + bytes.readUInt32LE(l + 18));
    assert.equal(data.toString('utf8'), markdown(session));
    if (crc32) assert.equal(bytes.readUInt32LE(l + 14), crc32(data));
    assert.equal(bytes.readUInt32LE(l + 14), bytes.readUInt32LE(c + 16));
    c += 46 + n;
  }
  assert.equal(c, end);
  assert.throws(() => zip([]), /选择/);
  assert.throws(() => zip(new Array(65535)), /分批/);
});
test('Windows .NET ZipFile reads every Chinese name and file intact', {skip: process.platform !== 'win32'}, async () => {
  const sessions = cases();
  const dir = fs.mkdtempSync(path.resolve(__dirname, '..', 'verify-'));
  const archive = path.join(dir, 'test.zip');
  const out = path.join(dir, 'expanded');
  try {
    fs.writeFileSync(archive, Buffer.from(await zip(sessions).arrayBuffer()));
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '$ErrorActionPreference = "Stop"; Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
      '[System.IO.Compression.ZipFile]::ExtractToDirectory("test.zip", "expanded")'],
      {cwd: dir, windowsHide: true});
    const files = fs.readdirSync(out);
    assert.ok(files.includes(filename(sessions[0])));
    const actual = files.map(f => fs.readFileSync(path.join(out, f), 'utf8')).sort();
    assert.deepEqual(actual, sessions.map(markdown).sort());
  } finally {
    if (fs.existsSync(out)) {
      for (const f of fs.readdirSync(out)) fs.unlinkSync(path.join(out, f));
      fs.rmdirSync(out);
    }
    if (fs.existsSync(archive)) fs.unlinkSync(archive);
    fs.rmdirSync(dir);
  }
});
