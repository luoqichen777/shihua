'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
require('../src/fzstd.js');
require('../src/dsh.js');
const {parse} = globalThis.DSH;
const start = Date.UTC(2026,8,15);
const header = {type:'session',id:'session-test',version:4,createdAt:start,cwd:'D:\\demo',isSeeded:false,delegationDepth:0};
const say = text => ({type:'text',text});
const user = {type:'user/message',seq:0,time:start+23,surfaceOp:'append',
  data:{source:{kind:'user'},role:'user',content:[say('茶 🍵'),say('蓝天')]}};
const assistant = {type:'assistant/message',seq:1,time:start+77,surfaceOp:'append',
  data:{message:{role:'assistant',content:[{type:'reasoning',text:'hidden'},say('明白'),{type:'tool-call',text:'hidden'}]}}};
const title = t => ({type:'session/title',data:{title:t}});
const line = row => JSON.stringify(row)+'\n';
const frame = row => zlib.zstdCompressSync(Buffer.from(line(row)),{
  params:{[zlib.constants.ZSTD_c_checksumFlag]:1}
});
const path = 'session.v4.jsonl.zstd';
test('DSH canonical ZIP root or renamed JSONL: append human and assistant text only',async()=>{
  const rows = [header,title('old'),user,{...user,surfaceOp:'replace'},
    {...user,data:{...user.data,source:{kind:'model'}}},
    {type:'assistant/attempt',data:assistant.data,surfaceOp:'append'},
    {...assistant,surfaceOp:'none'},assistant,title('新标题')];
  const blob = new Blob(['\uFEFF'+rows.map(line).join('').trimEnd().replace(/\n/g,'\r\n')]);
  const {session:s,badLines} = await parse(blob,'renamed.jsonl');
  assert.equal(badLines,0);
  assert.deepEqual(s,{source:'DSH',id:header.id,cwd:header.cwd,title:'新标题',start,end:assistant.time,
    messages:[{role:'user',text:'茶 🍵\n\n蓝天',time:user.time,line:3},
      {role:'assistant',text:'明白',time:assistant.time,line:8}]});
});
test('DSH concatenated Zstandard frames with checksum and chunk-boundary splits',async()=>{
  const bytes = Buffer.concat([header,user,assistant,...Array.from({length:230},(_,i)=>title('标题'+i))].map(frame));
  for (const stride of [1,11,111,4096,bytes.length]) {
    let pos=0, progress=0;
    const blob={stream(){return new ReadableStream({pull(controller){
      if(pos===bytes.length)return controller.close();
      const end=Math.min(pos+stride,bytes.length);
      controller.enqueue(bytes.subarray(pos,end));pos=end;
    }})}};
    const v=await parse(blob,path,n=>progress=n);
    assert.equal(v.session.messages.length,2);
    assert.equal(v.session.messages[1].text,'明白');
    assert.equal(v.session.title,'标题229');
    assert.equal(progress,bytes.length);
    assert.equal(v.badLines,0);
  }
});
test('DSH handles a long compressed event, corrupt plain lines and oversized records',async()=>{
  const t=Array.from({length:42000},(_,i)=>'测试长消息 '+i).join('\n');
  const long={...user,data:{...user.data,content:[say(t)]}};
  const res=await parse(new Blob([frame(header),frame(long),frame(assistant)]),path);
  assert.equal(res.session.messages[0].text,t);
  const raw=await parse(new Blob([line(header),'{oops\n','a'.repeat(8388609),'\n',line(assistant)]),'session.jsonl');
  assert.deepEqual([raw.badLines,raw.skippedLines,raw.session.messages[0].line],[1,1,4]);
});
test('DSH ignores subagent and non-DSH records, rejects dangerous windows and respects text budget',async()=>{
  assert.equal((await parse(new Blob([line({...header,origin:'subagent'}),line(user)]),'session.v4.jsonl')).session,null);
  assert.equal(await parse(new Blob([line({type:'session_meta',payload:{}})]),'session.jsonl'),null);
  assert.equal(await parse(new Blob([line({type:'thread'})]),'other.jsonl'),null);
  await assert.rejects(parse(new Blob([frame(header),frame(user)]),path,null,2),{code:'TEXT_LIMIT'});
  const huge=Uint8Array.of(0x28,0xb5,0x2f,0xfd,0xa0,0,0,0xff,0x7f,1,0,0);
  await assert.rejects(parse(new Blob([huge]),path),/window size/);
});
test('DSH retains complete earlier frames when the last event is cut off',async()=>{
  const parsed=await parse(new Blob([frame(header),frame(user),frame(assistant).subarray(0,21)]),path);
  assert.equal(parsed.badLines,1);
  assert.equal(parsed.session.messages.length,1);
});
