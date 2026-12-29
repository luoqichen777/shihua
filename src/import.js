'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const leaf=path=>path.split(/[\\/]/).filter(Boolean).pop()||'未知项目';
const stamp=ms=>ms?Library.localDay(ms)+' '+new Date(ms).toTimeString().slice(0,5):'时间未知';
const clip=(t,n=60)=>t.length>n?t.slice(0,n)+'…':t;
const btn=(act,txt,ico='',cls='btn small',index='')=>`<button class="${cls}" data-action="${act}" data-index="${index}">${ico?icon(ico):''}${txt}</button>`;
const ctl=(act,label,ico,index='',on=false)=>`<button class="plain square${on?' active':''}" data-action="${act}" data-index="${index}" title="${label}" aria-label="${label}">${icon(ico)}</button>`;
const badge=(source)=>`<span class="badge ${({Codex:'green','Claude Code':'orange',DSH:'indigo',Gemini:'blue',Muse:'violet'})[source]||'green'}">${esc(source)}</span>`;
let lib=Library.create(),reports=[],used=0,job=null,demo=false,term='',source='',matches=[],active=null,hits=[],cursor=0;
let toastTime,delay,visibleRows,shownStart,shownEnd,lastOs,dragCount=0;
const modal=$('modal'),progress=$('progress');
function toast(t){
  clearTimeout(toastTime);
  $('toast').textContent=t;
  $('toast').hidden=false;
  toastTime=setTimeout(()=>$('toast').hidden=true,3400);
}
function show(title,body,actions='',wide=false){
  $('modalTitle').textContent=title;
  $('modalBody').innerHTML=body;
  $('modalActions').innerHTML=actions;
  modal.classList.toggle('big',wide);
  if(!modal.open)modal.showModal();
  $('modalBody').scrollTop=0;
}
modal.onclose=()=>{if(!modal.open) $('modalBody').replaceChildren()};
modal.onclick=e=>{if(e.target===modal && (e.clientX < modal.getBoundingClientRect().left||e.clientX>modal.getBoundingClientRect().right||e.clientY<modal.getBoundingClientRect().top||e.clientY>modal.getBoundingClientRect().bottom))modal.close()};
async function copy(text,label='已复制'){
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const box=document.createElement('textarea');
    box.value=text;
    box.className='clipboard';
    (modal.open?modal:document.body).append(box);
    box.select();
    let ok=false;
    try{ok=document.execCommand('copy')}catch{}
    box.remove();
    if(!ok) {
      show('请手动复制',`<textarea id="manual" readonly>${esc(text)}</textarea>`,btn('close','完成'));
      $('manual').select();
      return;
    }
  }
  if(modal.open){
    const status=$('modalStatus')||document.createElement('span');
    status.id='modalStatus';
    status.textContent=label;
    $('modalActions').prepend(status);
  }else toast(label);
}
function download(blob,name) {
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
}
const roots=[['Codex','会话','.codex/sessions'],['Codex','归档','.codex/archived_sessions'],['Claude Code','会话','.claude/projects'],['DSH','DeepSeek','.dsh/sessions'],['Gemini','CLI','.gemini/tmp'],['Muse','Code','.local/share/muse/sessions']];
function locationFor(i){
  return lastOs==='windows'?'%USERPROFILE%\\'+roots[i][2].replaceAll('/','\\'):'~/'+roots[i][2];
}
function locations(os){
  lastOs=os;
  for(const b of document.querySelectorAll('[data-os]')) b.setAttribute('aria-pressed',b.dataset.os===os);
  $('hint').textContent=os==='windows'?'把路径复制到文件资源管理器地址栏。Gemini 和 Muse 桌面版请点「导入指南」。':'在访达按 ⌘ ⇧ G，或在主目录显示隐藏文件。桌面版导出步骤见「导入指南」。';
  $('locations').innerHTML=roots.map(([s,name],i)=>`<div class="pathRow"><span class="srcTag ${['','','cl','indigo','blue','violet'][i]}">${icon(i>=2?'spark':'code')}${s} <em>${name}</em></span><code>${esc(locationFor(i))}</code><div class="pathTools">${i>=3?btn('how','导入指南','','link',i):''}${ctl('path','复制路径','copy',i)}</div></div>`).join('');
}
locations(/Mac|Linux|Android|iPhone|iPad/i.test(navigator.platform)?'unix':'windows');
function help(){
  show('怎样找回对话？',`<div class="prose">
    <h3>1　找到仍在磁盘上的日志</h3><p>选择会话目录或备份副本。若换过系统、项目名或工作环境，可分批导入旧目录和新目录。</p>
    ${roots.map(([s,n],i)=>`<p>${s} ${n}　<code>${esc(locationFor(i))}</code></p>`).join('')}
    <p>DSH 可直接打开压缩会话或 /export 生成的 ZIP。Gemini 应用请从 Google Takeout 导出「我的活动记录」中的 Gemini 应用 JSON。Muse 桌面版请从 Data controls 下载对话 ZIP 或 TXT。也可直接粘贴对话。</p>
    <p>以上为常见默认目录，已更改数据目录时请按实际位置选择。WSL 会话可能在对应 Linux 用户主目录中。浏览器的文件夹确认框可能写着“上传”，本工具没有服务器，文件只在当前页面中处理。</p>
    <h3>2　找出你需要的版本</h3><p>用 / 聚焦搜索，按正文、项目路径、文件名或会话 ID 查找。点击“比对版本”，可查看同一来源、同一 ID 下第一处不同的发言。默认展示匹配结果里消息最多的一份。相同角色和正文的副本按顺序折叠，保留文件来源。比对不会自动合并或修改文件。</p>
    <h3>3　把工作接下去</h3><p>在消息旁点书签，挑出决定和待办。打开“接着聊”可预览、编辑、复制交接文字，粘贴到新对话。未选择消息时按首问和最近对话摘录。交接只提供原话，不会执行命令。</p>
    <h3>边界与隐私</h3><p>支持 UTF-8 日志和明确标识来源的导出记录。若导出中缺少会话 ID，各段会单独展示。仅提取可识别的用户和助手文本，按文件顺序展示，不还原图片、工具结果或完整分支树。无日志、已删除或仅保存在云端的内容无法恢复，也不会修复原应用的会话列表。</p>
    <p>无法解析的行和超过 8 MiB 的单行会被跳过。页面保留的文本有约 4800 万字符的预算，较大的目录请分批处理。日期按本机时区显示。清空、刷新或关闭页面会丢弃当前导入和书签，已下载的文件及已复制的文字不受影响。</p>
    <p>建议只打开自己的日志。分享前请检查对话中的私人信息、链接和代码。</p></div>`,btn('close','知道了','check','btn primary small'));
}
const valid=(name,folder=false)=>/\.(jsonl|ndjson|zstd?|json|zip)$/i.test(name)||(/\.txt$/i.test(name)&&(!folder||/muse/i.test(name)));
function choose(input){
  modal.close();
  const el=$(input);
  el.value='';
  el.click();
}
for(const id of ['chooseFiles','chooseFolder']){
  $(id).onchange=e=>{
    const files=Array.from(e.target.files,file=>({file,path:file.webkitRelativePath||file.name}));
    e.target.value='';
    if(files.length)begin(files);
  };
}
async function readEntry(entry,list,token){
  if(token!==job)return;
  if(entry.isFile){
    if(!valid(entry.name,entry.fullPath.lastIndexOf('/')>0)){token.ignored++;return}
    try{
      const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));
      list.push({file,path:entry.fullPath.replace(/^\//,'')});
    }catch{token.failed++}
  }else if(entry.isDirectory){
    const reader=entry.createReader();
    while(job===token){
      const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
      if(!batch.length)break;
      for(const file of batch){
        if(job!==token)return;
        await readEntry(file,list,token);
      }
    }
  }
}
const dragging=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
document.addEventListener('dragenter',e=>{
  if(dragging(e)){e.preventDefault();if(!job&&!modal.open){dragCount++;$('drag').hidden=false}}
});
document.addEventListener('dragleave',()=>{if(--dragCount<=0){dragCount=0;$('drag').hidden=true}});
document.addEventListener('dragover',e=>{if(dragging(e))e.preventDefault()});
document.addEventListener('drop',async e=>{
  if(!dragging(e))return;
  e.preventDefault();dragCount=0;$('drag').hidden=true;
  if(job||modal.open)return;
  const entries=Array.from(e.dataTransfer.items,x=>x.webkitGetAsEntry?.()).filter(Boolean);
  if(!entries.length){
    begin(Array.from(e.dataTransfer.files,file=>({file,path:file.name})));return;
  }
  const token=loading();
  const files=[];
  try{for(const ent of entries)await readEntry(ent,files,token)}
  catch{token.failed++}
  if(job===token)begin(files,false,token);
});
function loading(){
  job={ignored:0,failed:0,processed:0,added:0,duplicates:0,rows:[],worker:null,status:''};
  $('progressText').textContent='正在查找日志…';
  $('meter').removeAttribute('value');$('currentFile').textContent='';
  progress.showModal();
  return job;
}
function begin(entries,isDemo=false,token=null){
  if(job && job!==token)return;
  const files=entries.filter(x=>valid(x.file.name,!!x.file.webkitRelativePath));
  if(!files.length){
    if(token)endJob();
    show('没有找到日志','<p>可选择 JSONL、JSON、Zstd、ZIP 或 Muse 的 TXT 文件。如果拖放失败，可以改用“选择文件夹”。</p>',btn('close','关闭')+btn('folder','选择文件夹','folder','btn primary small'));
    return;
  }
  if(demo!==isDemo){clearAll();demo=isDemo}
  const j=token||loading();
  j.ignored+=entries.length-files.length;
  j.total=files.length;
  $('progressText').textContent='正在读取日志…';
  let url;
  try{
    url=URL.createObjectURL(new Blob([$('workerCode').textContent],{type:'text/javascript'}));
    j.worker=new Worker(url);
    j.worker.onerror=e=>{e.preventDefault();if(job===j)finish('读取进程中断，请用新版 Edge 或 Chrome 分批打开。')};
    j.worker.onmessage=({data:d})=>{
      if(job!==j)return;
      if(d.type==='progress'){
        $('progressText').textContent=`正在读取 ${d.i+1} / ${files.length}`;
        $('currentFile').textContent=d.name;
        $('meter').value=d.ratio;
      }else if(d.type==='file'){
        j.processed++;
        const f=d.file;
        let added=0,duplicates=0;
        for(const record of d.records||[]){
          const item=lib.add(record.session,record.file);
          if(item.duplicate){j.duplicates++;duplicates++}
          else{used+=record.weight;j.added++;added++}
        }
        const status=f.error?'未能读取':duplicates?'相同副本已折叠 · '+duplicates+' 份':added?'已读取 '+added+' 份':'没有可识别的对话';
        if(!added||duplicates||f.badLines||f.skippedLines||f.note)j.rows.push({...f,status});
      }else if(d.type==='limit')finish('已达本页文本容量上限。请先导出，再清空并分批导入。未读完的文件不计入结果。');
      else if(d.type==='end')finish();
    };
    j.worker.postMessage({files,used});
  }catch{finish('浏览器未能启动本地解析，请用新版 Edge 或 Chrome 打开。')}
  finally{if(url)URL.revokeObjectURL(url)}
}
function endJob(){
  job?.worker?.terminate();
  job=null;
  progress.close();
}
progress.oncancel=e=>{e.preventDefault();finish('已停止，仅保留读完的文件。')};
function finish(reason=''){
  const j=job;if(!j)return;
  endJob();
  j.worker=null;j.status=reason;
  reports.unshift(j);
  if(lib.groups.size){
    $('start').hidden=true;
    $('workspace').hidden=$('tools').hidden=false;
    $('demoTag').hidden=!demo;
    $('leave').textContent=demo?'退出示例':'清空';
    $('report').classList.toggle('warn',reports.some(r=>r.rows.length||r.status||r.failed));
    refreshProjects();
    reset();
    document.body.classList.remove('reading');
    if(!reason)toast((demo?'示例已加载':`新增 ${j.added} 份对话记录`)+(j.rows.length||j.failed?'，详情见导入报告':''));
  }
  if(!lib.groups.size||reason)report();
}
function clearAll(){
  clearTimeout(delay);clearTimeout(toastTime);
  $('toast').hidden=true;
  lib=Library.create();reports=[];used=0;demo=false;
  matches=[];active=null;hits=[];term='';source='';
  for(const id of ['readerHead','messages','readerFoot','results','project','modalBody','modalActions'])$(id).replaceChildren();
  $('query').value='';$('filters').hidden=true;$('filterBtn').setAttribute('aria-expanded','false');
  $('workspace').hidden=$('tools').hidden=$('demoTag').hidden=true;
  $('start').hidden=false;document.body.classList.remove('reading');
}
function warnings(f){
  return [f.note?esc(f.note):'',f.badLines?`${f.badLines} 行无法解析`:'',f.skippedLines?`${f.skippedLines} 行超出 8 MiB`:''].filter(Boolean).join(' · ');
}
function report(){
  const blocks=reports.map((j,i)=>`<section class="reportBlock"><h3>第 ${reports.length-i} 次导入</h3>
    <p>读取 ${j.processed} / ${j.total??'—'} 个日志，新增 ${j.added} 份，折叠 ${j.duplicates} 份。${j.ignored?'另有 '+j.ignored+' 个非日志文件已忽略。':''}</p>
    ${j.status?`<p class="warn">${esc(j.status)}</p>`:''}
    ${j.failed?`<p class="warn">${j.failed} 个文件或目录未能打开。</p>`:''}
    ${j.rows.slice(0,300).map(f=>`<div class="fileNote"><code>${esc(f.path)}</code><small>${f.status}　${warnings(f)}</small></div>`).join('')}
    ${j.rows.length>300?'<p>仅列出本批前 300 条提示。</p>':''}</section>`).join('');
  show('导入报告',(!lib.groups.size?'<p>没有找到可读的对话。请使用受支持的会话日志或导出文件。也可选择「粘贴对话」。</p>':'')+blocks,btn('paste','粘贴对话','copy')+btn('close','完成','check'));
}
