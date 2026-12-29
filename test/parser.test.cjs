const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../src/parser.js');
const {parse} = globalThis.LogParser;
const file = rows => new Blob([rows.map(r => typeof r === 'string' ? r : JSON.stringify(r)).join('\n')]);
const texts = result => result.session?.messages.map(m => m.text);
const meta = {type: 'session_meta', payload: {
  id: 'thread-1', session_id: 'parent-thread', cwd: 'C:\\work\\demo', timestamp: '2026-03-02T12:00:00Z'
}};
const response = (role, text, extra) => ({type:'response_item', payload:{
  type:'message', role, content: typeof text === 'string' ?
    [{type: role === 'user' ? 'input_text' : 'output_text', text}] : text, ...extra
}});
const event = (type, message) => ({type: 'event_msg', payload:{type, message}});
const user = text => event('user_message', text);
const answer = text => event('agent_message', text);
const claude = (type, content, fields) => ({
  type, sessionId:'session-1', cwd:'/work/hello', message:{role:type, content}, ...fields
});

test('Codex uses thread id and visible text, mirrors may arrive in either order', async () => {
  const result = await parse(file([
    meta, {type:'turn_context',payload:{cwd:'ignored'}}, response('user', '修正屏幕布局'),
    user('修正屏幕布局'), answer('处理中'), response('assistant', '处理中', {phase:'commentary'}),
    {type:'response_item',payload:{type:'function_call_output',output:'tool contents'}},
    {...response('assistant', '完成', {phase:'final_answer'}), timestamp:'2026-03-02T12:00:12Z'},
    answer('完成'), {type:'event_msg', payload:{type:'task_complete', last_agent_message:'完成'}}
  ]), 'sessions/2026/rollout-example.jsonl');
  const t = Date.parse(meta.payload.timestamp);
  assert.deepEqual(result, {badLines:0, skippedLines:0, session:{
    id:'thread-1', source:'Codex', title:'修正屏幕布局', cwd:'C:\\work\\demo', start:t, end:t+12000,
    messages:[
      {role:'user',text:'修正屏幕布局',time:0,line:3},
      {role:'assistant',text:'处理中',time:0,line:5},
      {role:'assistant',text:'完成',time:t+12000,line:8}
    ]
  }});
});

test('real identical prompts survive with one or both channels present', async () => {
  const result = await parse(file([
    user('继续'),user('继续'),response('user','继续'),response('user','继续'),
    response('assistant','好'),answer('好'),answer('好'),response('assistant','好'),
    user('继续'),event('task_started'),response('user','继续'),
    answer('收到'), answer('收到'), user('继续'),user('继续')
  ]));
  assert.deepEqual(texts(result), ['继续','继续','好','好','继续','继续','收到','收到','继续','继续']);
  assert.equal(result.session.id, '');
  assert.equal(result.session.start,0);
});

test('Codex ignores system, generated context and non-visible records', async () => {
  const hidden = 'irrelevant';
  const result = await parse(file([
    response('developer', hidden), response('system', hidden), response('tool', hidden),
    response('assistant',hidden,{phase:'analysis'}), event('agent_reasoning', hidden),
    event('agent_message_delta', hidden), event('raw_response_item',hidden),
    response('user','# AGENTS.md instructions for /repo\n<INSTRUCTIONS>irrelevant</INSTRUCTIONS>'),
    response('user','<environment_context>irrelevant</environment_context>'),
    response('user','<turn_aborted>irrelevant</turn_aborted>'),
    response('user',[
      {type:'input_text', text:'<skills_instructions>irrelevant</skills_instructions>'},
      {type:'input_image', image_url:'irrelevant'},
      {type:'input_text', text:'# Context from my IDE setup:\nignored\n## My request for Codex:\n诊断'}
    ]),
    user('诊断'),response('assistant',[
      {type:'reasoning',text:hidden}, {type:'output_text',text:'  保留缩进\n换行'},
      {type:'output_text',text:'完成'}
    ])
  ]));
  assert.deepEqual(texts(result), ['诊断','  保留缩进\n换行\n完成']);
  assert.equal(result.badLines,0);
  assert.equal(result.skippedLines,0);
});

test('Claude string/array messages, title, time units and unique record IDs', async () => {
  const result = await parse(file([
    claude('user','整理清单',{uuid:'1',timestamp:1700000000}),
    claude('user','整理清单',{uuid:'1'}),
    claude('user','整理清单',{uuid:'2'}),
    claude('assistant',[
      {type:'thinking',thinking:'internal'},
      {type:'text',text:'清单如下'}, {type:'tool_use',input:'internal'}, {type:'text',text:'1. 说明'}
    ],{timestamp:1700000021800}),
    {type:'custom-title',customTitle:'需求清单'}
  ]));
  assert.equal(result.session.source, 'Claude Code');
  assert.equal(result.session.id, 'session-1');
  assert.equal(result.session.title, '需求清单');
  assert.equal(result.session.cwd, '/work/hello');
  assert.equal(result.session.start, 1700000000000);
  assert.equal(result.session.end, 1700000021800);
  assert.deepEqual(texts(result), ['整理清单','整理清单','清单如下\n1. 说明']);
});

test('Claude tool payloads, attachments, sidechains and metadata do not leak', async () => {
  const result = await parse(file([
    {type:'system',message:{role:'user',content:'hidden'}},
    claude('user', 'hidden',{isMeta:true}), claude('user','hidden',{isSidechain:true}),
    claude('user', 'hidden',{isCompactSummary:true}),
    claude('user','hidden',{toolUseResult:{}}),
    claude('user',[{type:'tool_result',content:[{type:'text',text:'hidden'}]}]),
    claude('user','<local-command-caveat>hidden</local-command-caveat>'),
    claude('assistant',[{type:'thinking',text:'hidden'}]),
    claude('user',[
      {type:'image',source:'hidden'}, {type:'text',text:'<system-reminder>hidden</system-reminder>\n问题'},
      {type:'text',text:'附件'}
    ])
  ]));
  assert.deepEqual(texts(result), ['问题\n附件']);
});

test('indexes, history, unsupported files, empty or internal sessions return null', async () => {
  for (const [name, rows] of [
    ['history.jsonl', [{session_id:'1',ts:1234,text:'partial'}]],
    ['session_index.jsonl', [{id:'a',thread_name:'title',updated_at:'2026-01-01'}]],
    ['meta.jsonl',[meta]], ['other.jsonl',[{role:'user',content:'not supported'}]],
    ['child.jsonl',[{...meta,payload:{source:{subagent:{thread_spawn:{}}}}}, user('child')]],
    ['empty.jsonl',[]]
  ]) {
    assert.deepEqual(await parse(file(rows),name), {session:null,badLines:0,skippedLines:0});
  }
});

test('handles BOM, CRLF, invalid UTF-8, truncated JSON, missing final LF and blank lines', async () => {
  const blob = new Blob(['\ufeff'+JSON.stringify(user('一'))+'\r\n\r\nbad\nnull\n[]\n',new Uint8Array([0xff]),
    '\n',JSON.stringify(answer('二')),'\n{"part"']);
  const result = await parse(blob);
  assert.equal(result.badLines,5);
  assert.equal(result.skippedLines,0);
  assert.deepEqual(texts(result),['一','二']);
  assert.deepEqual(result.session.messages.map(m=>m.line),[1,7]);
});

test('UTF-8 characters split across byte chunks are preserved', async () => {
  const source = new TextEncoder().encode(JSON.stringify(user('你好🛠️'))+'\r\n'+JSON.stringify(answer('好')));
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of source) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    }
  });
  const result = await parse({stream:()=>stream});
  assert.deepEqual(texts(result), ['你好🛠️','好']);
});

test('skips oversized records, resumes at LF, and reports total byte progress', async () => {
  const reports = [];
  const blob = new Blob([JSON.stringify(user('早安')),'\n','x'.repeat(8*1024*1024+1),'\n',JSON.stringify(answer('🌏'))]);
  const result = await parse(blob,'large.jsonl', n=>reports.push(n));
  assert.equal(result.badLines,0);
  assert.equal(result.skippedLines,1);
  assert.equal(reports.at(-1),blob.size);
  assert.ok(reports.every((n,i)=>i===0 || reports[i-1]<n));
  assert.deepEqual(texts(result), ['早安','🌏']);
  assert.equal(result.session.messages.at(-1).line,3);
});

test('optional budget charges only retained messages and cancels oversized input early', async () => {
  const contents = file([user('你'), response('user','你'), answer('好')]);
  const result = await parse(contents, 'a.jsonl', undefined, 122);
  assert.deepEqual(texts(result), ['你','好']);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify(user('你'))+'\n'));
    },
    cancel() { cancelled = true; }
  });
  await assert.rejects(parse({stream:()=>stream}, 'b.jsonl', undefined, 60), {code:'TEXT_LIMIT'});
  assert.equal(cancelled,true);
  assert.equal(stream.locked,false);
});
