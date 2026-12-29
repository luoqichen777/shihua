'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../src/gemini.js');
const {parse} = globalThis.Gemini;
const json = obj => new Blob(['\ufeff'+JSON.stringify(obj,null,2)]);
const lines = (...rows) => new Blob([rows.map(r=>typeof r==='string'?r:JSON.stringify(r)).join('\r\n')]);
const meta = {sessionId:'s1',projectHash:'workspace',startTime:'2026-01-01T00:00:00.000Z'};
const q = {id:'q',type:'user',timestamp:'2026-01-01T00:00:01Z',content:'你好'};
const a = {id:'a',type:'gemini',timestamp:'2026-01-01T00:00:03Z',content:[{text:'完成'}]};
const pairs = r => r.sessions.map(s => s.messages.map(m => m.text));
const takeout = 'Takeout/My Activity/Gemini Apps/MyActivity.json';
const prompt = {header:'Gemini Apps',title:'Prompted Make a plan',time:'2026-11-02T03:10:01Z'};
test('Gemini CLI legacy JSON uses visible parts, original line numbers and project folders',async()=>{
  const file = json({...meta,messages:[
    {type:'user',content:'<session_context>hidden</session_context>'},
    {type:'user',content:[{text:'<hook_context>hidden</hook_context>'}]},
    {...q,content:'sensitive expanded text',displayContent:['你好', {text:' 🦔'}]},
    {type:'error',content:'hidden'},
    {...a,content:[{text:'hidden',thought:true},{text:'完成'},'了',{functionCall:{name:'hidden'}},{functionResponse:{response:'hidden'}}],thoughts:['hidden'],toolCalls:[{result:'hidden'}]}
  ]});
  const r = await parse(file,'tmp\\项目甲\\chats\\session-example.json');
  assert.deepEqual(r.sessions,[{source:'Gemini',id:'s1',cwd:'项目甲',start:Date.parse(meta.startTime),end:Date.parse(a.timestamp),
    title:'你好 🦔',messages:[{role:'user',text:'你好 🦔',time:Date.parse(q.timestamp),line:3},
      {role:'assistant',text:'完成了',time:Date.parse(a.timestamp),line:5}]}]);
});
test('Gemini JSONL replays same-ID replacements, patches and ordering, then rewinds inclusively', async()=>{
  const file = lines(meta,q,a,{...q,content:'第二次'},{$set:{summary:'会话标题'}},
    {...a,id:'b',content:'丢弃'},{$patch:{id:'a',content:'更正回复',updates:[{id:'q',content:{text:'更正问题'}}],removeIds:['b'],orderIds:['a','q']}},
    {$rewindTo:'q'}, {...q,id:'c',content:'新问题'});
  const result = await parse(file,'session-x.jsonl');
  assert.deepEqual(pairs(result),[['更正回复','新问题']]);
  assert.equal(result.sessions[0].title,'会话标题');
  assert.equal(result.sessions[0].messages[0].line,7);
});
test('Gemini CLI handles old checkpoints, damaged lines and inaccessible subagent sessions', async()=>{
  const file = lines(meta,'malformed','',q,a,{$set:{messages:[{...q,content:'replaced'}]}},a,'{"damaged"');
  assert.deepEqual(pairs(await parse(file,'test.ndjson')),[['replaced','完成']]);
  assert.equal((await parse(file,'test.ndjson')).badLines,2);
  assert.deepEqual((await parse(lines({...meta,kind:'subagent'},q,a),'test.jsonl')).sessions,[]);
  assert.deepEqual((await parse(lines(meta,q,a,{$rewindTo:'absent'}),'test.jsonl')).sessions,[]);
});
test('Gemini JSONL skips an oversized line and preserves subsequent UTF-8 across chunks', async()=>{
  const file=lines(meta,q,'a'.repeat(8*1024*1024+1),a);
  const events=[];
  const result=await parse(file,'session-01.jsonl',n=>events.push(n));
  assert.equal(result.skippedLines,1);
  assert.equal(result.badLines,0);
  assert.equal(events.at(-1),file.size);
  assert.equal(result.sessions[0].messages[1].line,4);
});
test('Takeout groups only stable Gemini links, sorts by time, and keeps original row numbers',async()=>{
  const r=await parse(json([
    {...prompt,details:[{url:'https://gemini.google.com/app/demo?hl=zh'}],safeHtmlItem:[{html:'<p>1 &amp; 2<br>OK</p><img src="invalid"><script>hidden()</script>'}]},
    {header:'Google Search',products:['Search'],title:'Prompted Gemini Apps',time:prompt.time,safeHtmlItem:'hidden'},
    {...prompt,header:'Gemini 应用',title:'提示词：第一问',time:'2026-11-02T01:03:04Z',titleUrl:'https://gemini.google.com/u/1/app/c/demo',safeHtmlItem:{html:'<style>hidden</style><p>第一答 &#x1F60A;</p>'}},
    {header:'Gemini Apps',title:'Used Gemini Apps'},
    {products:['Gemini 應用程式'],title:'提示詞：今晚吃什么',safeHtmlItem:'<p>粥</p>'}
  ]),takeout);
  assert.deepEqual(pairs(r),[['第一问','第一答 😊','Make a plan','1 & 2\nOK'],['今晚吃什么','粥']]);
  assert.deepEqual(r.sessions[0].messages.map(m=>m.line),[3,3,1,1]);
  assert.equal(r.sessions[0].id,'demo');
  assert.equal(r.sessions[1].start,0);
  assert.equal(r.note,undefined);
});
test('Takeout unlinked prompts remain separate, missing responses receive a note',async()=>{
  const r=await parse(json([prompt,{...prompt,title:'Prompted Second prompt'}, {...prompt,title:'已输入提示：问题'}]),'我的活动记录/活动.json');
  assert.deepEqual(pairs(r),[['Make a plan'],['Second prompt'],['问题']]);
  assert.ok(r.sessions.every(s=>s.id===''));
  assert.match(r.note,/3 条记录只有提示词/);
});
test('Takeout preserves serialized questions and replies without duplicate title fallback',async()=>{
  const r=await parse(json([
    {...prompt,userInteractions:[{request:JSON.stringify({text:'Question'}),response:JSON.stringify({content:{parts:[{text:'Answer'}]}})}]},
    {header:'Gemini',details:[{name:'请求',value:'中文问题'},{name:'回复',value:'中文答案'}]}
  ]),takeout);
  assert.deepEqual(pairs(r),[['Question','Answer'],['中文问题','中文答案']]);
});
test('Other exports, chats and Google services are never treated as Gemini',async()=>{
  for(const blob of [json([{header:'YouTube',title:'Prompted Something'}]),json([q,a]),json({messages:[q]}),json({conversation:'gemini'})]){
    assert.equal(await parse(blob,takeout),null);
  }
  const claude=lines({type:'user',sessionId:'s1',message:{role:'user',content:'Hello'}});
  assert.equal(await parse(claude,'session-test.jsonl'),null);
  assert.equal(await parse(claude,'ordinary.jsonl'),null);
});
test('JSONL, JSON and Takeout enforce cumulative UTF-16 display budgets',async()=>{
  for (const [file,name] of [[lines(meta,q,a),'test.jsonl'],[json({...meta,messages:[q,a]}),'test.json'],[json([prompt,prompt]),takeout]]) {
    await assert.rejects(parse(file,name,undefined,80),{code:'TEXT_LIMIT'});
  }
  const result=await parse(lines(meta,q,q,a,a),'t.jsonl',undefined,124);
  assert.deepEqual(pairs(result),[['你好','完成']]);
});
