'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/library.js');
const {create, comparison, localDay} = globalThis.Library;

const midday = day => new Date(2026, 0, day, 12).getTime();
const file = (path = '日志/会话.jsonl', extra = {}) => ({
  path, badLines: 0, skippedLines: 0, ...extra,
});
function session(texts = ['早上好', '欢迎'], extra = {}) {
  return {
    id: 'session-A', source: 'Codex', title: '旅行计划', cwd: 'D:/Album',
    start: midday(2), end: midday(3),
    messages: texts.map((text, i) => ({
      role: i % 2 ? 'assistant' : 'user', text, line: i + 1, time: midday(2) + i * 1000,
    })),
    ...extra,
  };
}
const ids = results => results.map(row => row.versions[0].id);

test('same title and path never merge different providers, different IDs, or unidentified sessions', () => {
  const lib = create();
  for (const props of [{}, {source:'Claude Code'}, {id:'session-B'}, {id:''}, {id:''}]) {
    assert.equal(lib.add(session(undefined, props), file()).duplicate, false);
  }
  assert.equal(lib.groups.size, 5);
  assert.equal(lib.search({source:'Claude Code'}).length, 1);
  assert.equal(new Set(lib.search().map(r => r.versions[0].uid)).size, 5);
});

test('same message sequence collapses copies even with other line numbers and times', () => {
  const lib = create();
  const first = lib.add(session(), file());
  first.version.marks.add(1);
  const copy = session();
  copy.messages[1].time += 999;
  copy.messages[1].line = 387;
  const second = lib.add(copy, file('归档/旧文件.ndjson', {badLines:1}));
  assert.equal(second.duplicate, true);
  assert.equal(second.version, first.version);
  assert.equal(second.version.files.length, 2);
  assert.ok(second.version.marks.has(1));
  assert.deepEqual(ids(lib.search({term:'旧文件', flag:'damaged'})), ['session-A']);
  assert.equal(lib.search({flag:'versions'}).length, 0);
});

test('comparison is directional and stops at the first differing role or message', () => {
  const a = session(['A', 'B', 'C']);
  const b = session(['A', 'B']);
  const c = session(['A', 'D', 'C']);
  assert.deepEqual(comparison(a, a), {common:3, left:0, right:0, type:'same'});
  assert.deepEqual(comparison(a, b), {common:2, left:1, right:0, type:'extended'});
  assert.deepEqual(comparison(b, a), {common:2, left:0, right:1, type:'extended'});
  assert.deepEqual(comparison(a, c), {common:1, left:2, right:2, type:'fork'});
  b.messages[0].role = 'assistant';
  assert.deepEqual(comparison(a, b), {common:0, left:3, right:2, type:'fork'});
});

test('longer transcript precedes shorter; ties place later versions first', () => {
  const lib = create();
  const short = lib.add(session(['A'], {end:midday(10)}), file('short.jsonl')).version;
  const older = lib.add(session(['A', 'B'], {end:midday(8)}), file('older.jsonl')).version;
  const newer = lib.add(session(['A', 'C'], {end:midday(9)}), file('newer.jsonl')).version;
  const [result] = lib.search({flag:'versions'});
  assert.deepEqual(result.versions, [newer,older,short]);
  assert.equal(result.date, midday(10));
  assert.equal(lib.search({term:'older.jsonl'})[0].date, midday(8));
});

test('query is trimmed, case insensitive, literal, and covers both roles plus metadata', () => {
  const lib = create();
  lib.add(session(['橙色 Tail', 'a.b?[C++]']), file('文档/Backup.jsonl'));
  for (const term of [' 橙色 tAIL ', 'a.b?[C++]', '旅行', 'd:/ALBUM', 'SESSION-a', '文档/backup.JSONL', ' ']) {
    assert.deepEqual(ids(lib.search({term})), ['session-A'], term);
  }
  assert.equal(lib.search({term:'.*'}).length, 0);
});

test('project/source/search/flags intersect per version without removing other versions from the group', () => {
  const lib = create();
  const a = lib.add(session(['共同', '原稿']), file('a.jsonl')).version;
  const b = lib.add(session(['共同', '修订'], {cwd:'D:/Album2'}), file('b.jsonl', {skippedLines:1})).version;
  lib.add(session(['共同', '修订'], {source:'Claude Code', cwd:'D:/Album2'}), file('c.jsonl'));
  a.marks.add(0);
  assert.deepEqual(lib.search({flag:'marked'})[0].versions, [a]);
  assert.deepEqual(lib.search({flag:'damaged'})[0].versions, [b]);
  const rows = lib.search({term:'修订', project:'D:/Album2', flag:'versions', source:'Codex'});
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].versions, [b]);
  assert.equal(rows[0].group.versions.length, 2);
  assert.equal(lib.search({flag:'damaged',term:'原稿'}).length, 0);
  assert.equal(lib.search({project:'D:/Alb'}).length, 0);
});

test('dates use local calendar days, padded and inclusive at both boundaries', () => {
  const lib = create();
  const midnight = new Date(2026,0,3,0,0,0,0).getTime();
  const late = new Date(2026,0,3,23,59,59,999).getTime();
  for (const [id,end] of [['before',midnight-1], ['first',midnight], ['last',late], ['after',late+1]]) {
    lib.add(session(undefined,{id,end}), file());
  }
  assert.equal(localDay(midnight),'2026-01-03');
  assert.equal(localDay(late),'2026-01-03');
  assert.deepEqual(ids(lib.search({from:'2026-01-03',to:'2026-01-03'})), ['last','first']);
  assert.deepEqual(ids(lib.search({from:'2026-01-04'})), ['after']);
  assert.deepEqual(ids(lib.search({to:'2026-01-02'})), ['before']);
  assert.deepEqual(lib.search({from:'2026-01-04',to:'2026-01-02'}), []);
});

test('missing end time falls back to start; unknown dates only appear without date filters', () => {
  const lib = create();
  lib.add(session(undefined,{id:'undated',start:0,end:0}), file());
  lib.add(session(undefined,{id:'start-only',start:midday(4),end:0}), file());
  assert.equal(localDay(0), '');
  assert.equal(localDay(NaN), '');
  assert.equal(localDay(Number.MAX_VALUE), '');
  assert.deepEqual(ids(lib.search()), ['start-only','undated']);
  assert.deepEqual(ids(lib.search({from:'2026-01-04'})), ['start-only']);
});

test('renamed project and title stay searchable on a folded backup', ()=>{
  const lib=create();
  lib.add(session(), file());
  lib.add(session(undefined, {cwd:'D:/Renamed',title:'新的标题'}),file('backup.jsonl'));
  assert.equal(lib.groups.size,1);
  assert.equal(lib.search({project:'D:/Renamed',term:'新的标题'})[0].versions.length,1);
  assert.equal(lib.search({term:'renamed'})[0].versions[0].files.length,2);
});

