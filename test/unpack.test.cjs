'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../src/unpack.js');
const {directory, extract, allowed} = globalThis.Unpack;

const {makeZip}=require('./sample-zip.cjs');
const archive = (...entries) => new Blob([makeZip(entries)]);
const error = {code: 'ARCHIVE'};
const dsh = {name:'session.v4.jsonl', body:'{"type":"session","id":"纸船🛶"}\n'};
const muse = {name:'Conversation with Muse AI_2026-12-12.txt', body:'[2026-12-12 10:00:01] You: 清晨\n'};
const gem = {name:'Takeout/My Activity/Gemini Apps/MyActivity.json', body:'[{"header":"Gemini Apps"}]'};

test('stored DSH, deflated Takeout and streamed Muse entries retain UTF-8 bytes and archive order', async () => {
  const entries = [dsh, {...gem, method:8}, {...muse, method:8, descriptor:true}];
  const file = new Blob([makeZip(entries, '演示 ZIP')]);
  const index = await directory(file);
  assert.deepEqual(index.map(e=>e.name), entries.map(e=>e.name));
  for (const [i,e] of index.entries()) {
    const data = await extract(file,e);
    assert.equal(data.size, Buffer.byteLength(entries[i].body));
    assert.equal(await data.text(), entries[i].body);
  }
});

test('mixed archives ignore attachments, subagents, workspace contents, sidecars and empty entries', async () => {
  const ignored = ['attachments/session.jsonl','media/session.jsonl','subagents/a/session.v4.jsonl',
    'approval-review/session.jsonl','__MACOSX/session.jsonl','Workspace/Muse AI.txt',
    'mail/Muse AI.json','files/session.v2.jsonl.zstd','manifest.json','Takeout/My Activity/YouTube/MyActivity.json','notes.txt','readme.md'];
  const file = archive(...ignored.map(name=>({name, method:99})), dsh, {...gem,body:''}, muse);
  assert.deepEqual((await directory(file)).map(e=>e.name),[dsh.name,muse.name]);
});

test('recognized paths cover localized Takeout, compressed DSH and Muse exports', () => {
  for (const name of ['session.jsonl','session.v4.jsonl.zstd','nested/session.v2.jsonl.zst',
    'Takeout/我的活动记录/Gemini 应用/我的活动记录.json','我的活動記錄.json',
    'session-2026-12-09-abcdef.jsonl','Muse Code/session.jsonl',
    'Meta Muse/messages.json','Conversation with Muse AI 01.txt']) {
    assert.equal(allowed(name),true,name);
  }
  for (const name of ['../session.jsonl','top/../session.jsonl','/session.jsonl',
    'C:/session.jsonl','subdir\\session.jsonl','a\0b/session.jsonl','session.jsonl.exe']) {
    assert.equal(allowed(name),false,name);
  }
});

test('reject absent transcripts, unsupported compression, encryption and excessive declared size', async () => {
  await assert.rejects(directory(archive({name:'MyActivity.html'})),{...error, note:/JSON/});
  await assert.rejects(directory(archive({...dsh,flags:1})),error);
  await assert.rejects(directory(archive({...muse,method:99})),error);
  await assert.rejects(directory(archive({...dsh,size:128*1024*1024+1})),error);
  const max=128*1024*1024;
  await assert.rejects(directory(archive({...dsh,size:max},{...gem,size:max},muse)),error);
});

test('reject broken central directory, truncated end records and inconsistent local headers', async () => {
  const zip = makeZip([dsh]);
  await assert.rejects(directory(new Blob([zip.subarray(0,-1)])),error);
  await assert.rejects(directory(new Blob([])),error);
  const cd = zip.readUInt32LE(zip.length-6);
  const broken = Buffer.from(zip);
  broken[cd] ^= 1;
  await assert.rejects(directory(new Blob([broken])),error);
  for (const pos of [0,8,30]) {
    const bytes = Buffer.from(zip);
    bytes[pos] ^= 1;
    const file = new Blob([bytes]);
    const [entry] = await directory(file);
    await assert.rejects(extract(file,entry),error);
  }
});

test('corrupted payload fails CRC while unaffected sibling still extracts', async () => {
  const zip = makeZip([dsh,muse]);
  zip[30+Buffer.byteLength(dsh.name)] ^= 1;
  const file = new Blob([zip]);
  const [bad,good] = await directory(file);
  await assert.rejects(extract(file,bad),error);
  assert.equal(await (await extract(file,good)).text(),muse.body);
});

test('verify multi-chunk DEFLATE output and stop when actual size exceeds declared size', async () => {
  const body='多行内容\n'.repeat(18000);
  const file = archive({...muse,body,method:8},{...gem,body,method:8,size:42});
  const [good,bad] = await directory(file);
  assert.equal(await (await extract(file,good)).text(),body);
  await assert.rejects(extract(file,bad),error);
});

test('opened folders and ZIPs exclude the same side data without blocking a selected workspace root',async()=>{
  require('../src/dispatch.js');
  require('../src/gemini.js');
  const data=new Blob([JSON.stringify([{header:'Gemini Apps',title:'Prompted hello'}])]);
  for(const dir of ['files','workspace','mail','media','attachments','subagents','My Activity/YouTube']){
    const path='export/'+dir+'/MyActivity.json';
    assert.equal(allowed(path),false);
    assert.equal((await Intake.read(data,path)).records.length,0);
  }
  assert.equal((await Intake.read(data,'workspace/MyActivity.json')).records.length,1);
  assert.equal((await Intake.read(data,gem.name)).records.length,1);
});
