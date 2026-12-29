const path=require('node:path'),url=require('node:url'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const file=url.pathToFileURL(path.resolve(process.argv[2]||'拾话.html')).href;
async function run(test){
 const browser=await chromium.launch({channel:process.env.BROWSER||'msedge',headless:true,args:['--disable-background-networking','--disable-extensions']});
 try{
 const ctx=await browser.newContext({viewport:{width:1366,height:870},acceptDownloads:true});
 await ctx.setOffline(true);
 const page=await ctx.newPage();
 const errors=[];
 page.setDefaultTimeout(5000);
 page.on('console',msg=>{if(msg.type()==='error'){console.log('console',msg.text());errors.push(msg.text())}});
 page.on('pageerror',e=>{console.log('error',e);errors.push(e.message)});
 page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Network '+req.url())});
 await page.addInitScript(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.testClipboard=text}});
 });
 await page.goto(file);
 const click=(act,idx=0)=>page.locator('button[data-action="'+act+'"]:visible').nth(idx).click();
 
 const html=async s=>page.locator(s).innerText();
 const wait=selector=>page.locator(selector).first().waitFor({state:'visible'});
 await test({page,ctx,click,html,wait,errors});
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
run(async({page,html,wait,click})=>{
 const fixtures=path.resolve(__dirname,'../fixtures');
 const dir=async name=>{
   await page.locator('#chooseFolder').setInputFiles(path.join(fixtures,name));
   await page.locator('#progress').waitFor({state:'hidden'});
 };
 const clear=async()=>{
   await click('clear');await click('clearNow');await wait('#start');
   assert.equal(await page.locator('article').count(),0);
 };
 const query=async (text,n)=>{
   await page.locator('#query').fill(text);
   await page.waitForFunction(n=>document.getElementById('count').innerText===String(n),n);
   await page.waitForTimeout(170);
   assert.equal(await html('#count'),String(n));
 };
 const save=async action=>{
   const [file]=await Promise.all([page.waitForEvent('download'),click(action)]);
   const bytes=fs.readFileSync(await file.path());
   await file.delete();
   return bytes;
 };
 const checkSize=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 const zipCount=b=>{assert.equal(b.readUInt32LE(b.length-22),0x06054b50);return b.readUInt16LE(b.length-12)};
 await page.locator('[data-os="unix"]').click();
 assert.match(await html('#locations'),/~\/.codex\/sessions/);
 await click('path');assert.equal(await page.evaluate(()=>window.testClipboard),'~/.codex/sessions');
 await click('help');await wait('#modal');await click('close');
 await click('demo');await wait('article');assert.equal(await html('#count'),'5');
 await click('compare');assert.match(await html('#modal'),/第 5 条开始分叉/);
 await click('switch');assert.match(await html('#messages'),/打印版/);
 await click('mark',0);await click('mark',4);
 await click('handoff');await page.locator('#modal [data-action="picked"]').click();
 const draft=page.locator('#draft');
 assert.match(await draft.inputValue(),/打印版/);assert.doesNotMatch(await draft.inputValue(),/双页跨页/);
 await draft.fill('编辑后的摘录');
 await click('copyDraft');assert.equal(await page.evaluate(()=>window.testClipboard),'编辑后的摘录');
 assert.equal((await save('saveDraft')).toString(),'编辑后的摘录');
 await click('close');
 await click('batch');assert.equal(zipCount(await save('zip')),7);
 await click('batch');await page.uncheck('#allVersions');assert.equal(zipCount(await save('zip')),5);
 await click('filters');
 await page.selectOption('#flag','damaged');assert.equal(await html('#count'),'1');await click('reset');
 await page.selectOption('#flag','marked');assert.equal(await html('#count'),'1');await click('reset');
 await page.selectOption('#project',{index:1});assert.equal(await html('#count'),'1');await click('reset');
 await click('filters');
 await page.locator('[data-source="Claude Code"]').click();assert.equal(await html('#count'),'2');
 console.log('PASS demo, versions, bookmarks, handoff, ZIP and filters');
 await dir('small');await wait('article');
 assert.equal(await html('#count'),'2');assert.equal(await page.locator('article').count(),4);
 await query('银杏-739',1);
 assert.match(await html('#messages'),/<img src=/);
 assert.equal(await page.locator('article img').count(),0);
 assert.match(await html('pre'),/SELECT id/);
 assert.match((await save('md')).toString(),/银杏-739/);
 await query('海盐-582',1);assert.match(await html('#readerHead'),/Claude Code/);
 assert.match(await html('#messages'),/<script>/);
 assert.ok(!(await page.title()).includes('INJECTED'));
 await query('HIDDEN_',0);
 await click('reset');await clear();
 console.log('PASS both formats, visible text, escaping, Markdown, clear');
 await dir('edge');await wait('article');
 assert.equal(await html('#count'),'3');
 await click('report');const report=await html('#modal');
 for(const s of ['2 行无法解析','1 行超出 8 MiB','相同副本已折叠','没有可识别的对话','非日志文件'])assert.ok(report.includes(s),s);
 await click('close');
 await query('帐篷-421',1);assert.match(await html('#messages'),/露营场景/);
 await click('compare');assert.match(await html('#modal'),/第 3 条开始分叉/);
 await click('switch');assert.equal(await page.locator('#query').inputValue(),'');
 await query('断点之后-916',1);assert.match(await html('#messages'),/损坏前/);
 await query('越过长行-720',1);assert.match(await html('#messages'),/越过长行-720/);
 await clear();console.log('PASS damaged lines, long line, duplicate and forked backups');
 await dir('large');await wait('article');
 assert.match(await html('#readerHead'),/512 条消息/);
 await click('later');await click('earlier');
 await click('last');assert.match(await html('#messages'),/终点-512/);
 await click('first');assert.match(await html('#messages'),/起点-001/);
 await query('终点-512',1);await wait('#msg511');assert.match(await html('#msg511'),/🚀/);
 await query('问题',1);await click('next');assert.match(await html('#hitCount'),/第 2 /);
 await click('prev');await click('handoff');
 assert.ok((await draft.inputValue()).length<=6000);assert.match(await draft.inputValue(),/终点-512/);
 await click('close');await clear();
 console.log('PASS 50 MiB, 512 messages, search navigation and large handoff');
 for(const width of [320,390,768,1024,1366]){
   await page.setViewportSize({width,height:760});await checkSize();
   await click('demo');await wait('.result');await checkSize();
   await click('read');await wait('article');await checkSize();
   await click('compare');await checkSize();await click('close');
   if(width<=800){await click('back');await wait('.result')}
   await click('clear');
 }
 console.log('PASS responsive layout widths 320,390,768,1024,1366');
 await page.locator('#chooseFiles').setInputFiles(path.join(fixtures,'edge','empty.jsonl'));
 await wait('#modal');assert.match(await html('#modal'),/没有找到可读的对话/);
 await click('close');
 await page.locator('#chooseFiles').setInputFiles(path.join(fixtures,'edge','prefix.jsonl'));await wait('article');
 assert.equal(await page.locator('article').count(),2);
 await page.locator('#chooseFiles').setInputFiles(path.join(fixtures,'edge','fork.jsonl'));
 await wait('.versionBar');assert.match(await html('#readerHead'),/有 2 个版本/);
 await page.reload();await wait('#start');assert.equal(await page.locator('article').count(),0);
console.log('PASS empty file, incremental files, reload without storage, offline');
 const logs=await page.evaluateHandle(()=>{
   const dt=new DataTransfer();
   for(let i=0;i<81;i++){
     const msg={type:'user',sessionId:'unique-'+i,message:{role:'user',content:'拖放数据'+i}};
     dt.items.add(new File([JSON.stringify(msg)],i+'.jsonl'));
   }
   return dt;
 });
 await page.dispatchEvent('#dropzone','drop',{dataTransfer:logs});
 await wait('.result');
 assert.equal(await html('#count'),'81');
 await page.locator('#results').evaluate(el=>el.scrollTop=el.scrollHeight);
 await page.locator('[data-action="read"][data-index="80"]').click();
 assert.match(await html('#readerHead'),/拖放数据80/);
 await click('mark');await click('info');assert.match(await html('#modal'),/unique-80/);await click('close');
 await clear();
 console.log('PASS file drop, list pagination, source inspection, stubbed clipboard');

});
