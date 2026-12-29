'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../src/muse.js');
const parse=globalThis.Muse.parse;
const txt='export/Conversation with Muse AI_2026.txt';
const chat='Conversation with Muse AI\r\n\r\n[2026-09-25 17:44:04] Muse AI: 你好。\r\n'+
  '[2026-09-25 17:48:52] You: 多行 🍃\r\nYou: 这一行属于内容\r\n\r\n下一段。\r\n'+
  '[2026-09-25 17:49:01] Muse AI: <script>alert(1)</script>';
const rows=x=>new Blob([x.map(row=>typeof row==='string'?row:JSON.stringify(row)).join('\n')]);
const event=(kind,body,id='test')=>({stream:{kind:'session',id},recorded_at:1790845200300500,
  payload_type:'runtime.session',payload:{kind:'run',event:{kind,...body}}});
test('Muse desktop transcript retains multi-line prose and parses UTC time, roles and line numbers',async()=>{
  const blob=new Blob(['\uFEFF'+chat]);
  let measured=0;
  const r=await parse(blob,'renamed.txt',n=>measured=n);
  assert.equal(measured,blob.size);
  assert.equal(r.sessions.length,1);
  const s=r.sessions[0];
  assert.deepEqual([s.source,s.id,s.start,s.end],['Muse','',Date.parse('2026-09-25T17:44:04Z'),Date.parse('2026-09-25T17:49:01Z')]);
  assert.deepEqual(s.messages.map(m=>m.role),['assistant','user','assistant']);
  assert.equal(s.messages[1].text,'多行 🍃\nYou: 这一行属于内容\n\n下一段。');
  assert.equal(s.messages[1].line,4);
  assert.equal(s.messages[2].text,'<script>alert(1)</script>');
  assert.equal(r.note,undefined);
});
test('Muse text keeps unrecognized authors visible with a warning, ignores system events',async()=>{
  const r=await parse(new Blob(['Conversation with Muse AI\n[2026-09-25 17:44:04] Speaker: 原话\n'+
    '[2026-09-25 17:44:06] System: hidden\nhidden\n[2026-09-25 17:44:08] You: 你好']),txt);
  assert.deepEqual(r.sessions[0].messages.map(m=>[m.role,m.text]),[['unknown','原话'],['user','你好']]);
  assert.match(r.note,/发言人/);
  const plain=await parse(new Blob(['用户：明天\nMuse AI：后天']),'test.txt');
  assert.deepEqual(plain.sessions[0].messages.map(m=>m.role),['user','assistant']);
});
test('Muse Code accepts only user start and committed assistant events, groups by stream',async()=>{
  const x=event('started',{prompt:'问题'});
  const r=await parse(rows([
    {...x,payload_type:'runtime.session.metadata',payload:{record:{workspace_root:'D:/示例'}}},
    {...x,payload_type:'session.name.changed',payload:{new_name:'标题'}},
    x,'{broken',event('assistant_delta',{text:'internal'}),
    event('assistant_message_committed',{text:'答案'}),
    event('assistant_message_committed',{text:'hidden',phase:'reasoning'}),
    {...x,payload_type:'runtime.user_intent.accepted'},
    {...x,stream:{kind:'approval.review.runtime',id:'other'}},
    event('started',{prompt:'另一个问题'},'session-B')
  ]),'session.jsonl');
  assert.equal(r.badLines,1);
  assert.equal(r.sessions.length,2);
  const s=r.sessions[0];
  assert.deepEqual([s.id,s.cwd,s.title,s.start],['test','D:/示例','标题',1790845200300]);
  assert.deepEqual(s.messages.map(m=>[m.text,m.line]),[['问题',3],['答案',6]]);
  assert.equal(r.sessions[1].id,'session-B');
});
test('Muse JSON accepts explicit product and text blocks, never hidden or tool text',async()=>{
  const root={provider:'Meta Muse',conversations:[
    {id:'A',title:'标题',messages:[
      {role:'assistant',text:'回复',time:'2026-01-01T00:00:01Z'},
      {role:'user',content:[{type:'text',text:'问题'},{type:'thinking',text:'hidden'}],timestamp_ms:Date.UTC(2026,0,1)},
      {role:'system',content:'hidden'},{role:'user',hidden:true,content:'hidden'},{type:'tool_result',text:'hidden'}
    ]},
    {id:'B',messages:[{sender_name:'Muse AI',content:'B'}]}
  ]};
  const r=await parse(rows([root]),'backup.json');
  assert.deepEqual(r.sessions.map(s=>s.id),['A','B']);
  assert.deepEqual(r.sessions[0].messages.map(m=>m.text),['问题','回复']);
  assert.equal(r.sessions[1].messages[0].role,'assistant');
});
test('unbranded logs, unrelated text, approval and subagent transcripts are not Muse sessions',async()=>{
  assert.equal(await parse(new Blob(['You: 我\nAssistant: 答复']),'meeting.txt'),null);
  assert.equal(await parse(rows([{messages:[{role:'user',text:'hello'}]}]),'messages.json'),null);
  assert.equal(await parse(rows([{type:'session_meta',payload:{id:'one'}}]),'session.jsonl'),null);
  const data=rows([event('started',{prompt:'x'})]);
  for(const path of ['subagent/session.jsonl','approval-review/child.jsonl','x\\subagents\\session.jsonl'])
    assert.equal(await parse(data,path),null);
});
test('Muse skips oversized lines, preserves following records, and enforces remaining budget',async()=>{
  const r=await parse(rows(['x'.repeat(8*1024**2+1),event('started',{prompt:'after'})]),'session.jsonl');
  assert.equal(r.skippedLines,1);
  assert.equal(r.sessions[0].messages[0].text,'after');
  await assert.rejects(parse(new Blob([chat]),txt,null,32),{code:'TEXT_LIMIT'});
});
