function handoff(picked=false){
  const s=active;
  const messages=picked?[...s.marks].sort((a,b)=>a-b).map(i=>s.messages[i]):s.messages;
  const text=ArchiveExport.handoff({...s,messages});
  show(picked?`手选摘录 · ${s.marks.size} 条`:'接着聊',`<p class="sub">${picked?'所选消息按原对话顺序重新编号。':'从首个需求和最近消息中截取原话。'}自动摘录最多 6000 字符，省略处有标记。可在下方编辑，检查后复制到新对话。</p>
    <textarea spellcheck="false" id="draft" aria-label="交接内容"></textarea>
    <div class="split"><small id="length"></small><small>关闭后不保留编辑</small></div>`,
    btn('saveDraft','存为文本','download')+btn('copyDraft','复制交接内容','copy','btn primary small'),true);
  const draft=$('draft');
  draft.value=text;
  draft.oninput=()=>$('length').textContent=draft.value.length+' 字符';
  draft.oninput();
}
function chooseHandoff(){
  if(!active.marks.size)return handoff();
  show('选择交接内容','<p>可以只带上已标记的消息，也可以根据首问和最近对话生成摘录。</p>',btn('recent','首问和最近对话','clock')+btn('picked',`已标记的 ${active.marks.size} 条`,'mark','btn primary small'));
}
function exportBatch(){
  const n=matches.reduce((sum,g)=>sum+g.versions.length,0);
  show('导出匹配结果',`<p>将 ${matches.length} 个对话保存到一个 ZIP 文件，每份记录单独存为 Markdown。导出包含匹配版本的全部可读正文。</p>
    ${n>matches.length?`<label class="check"><input type="checkbox" id="allVersions" checked>保留所有匹配的版本，共 ${n} 份</label><p class="sub">取消勾选时，每个对话只保留匹配结果里消息最多的版本。</p>`:''}
    <p class="sub">对话可能包含私人内容和外部链接，分享前请核对。</p>`,btn('close','取消')+btn('zip','下载 ZIP','archive','btn primary small'));
}
function doZip(){
  const all=$('allVersions')?.checked;
  const sessions=matches.flatMap(g=>all?g.versions:[g.versions[0]]);
  try{
    const blob=ArchiveExport.zip(sessions);
    download(blob,'拾话-'+Library.localDay(Date.now())+'.zip');
    modal.close();toast(`已生成 ${sessions.length} 份 Markdown`);
  }catch(e){show('未能打包',`<p>${esc(e.message)} 请缩小筛选范围重试。</p>`,btn('close','关闭'))}
}
const actions={
  help,how,paste:pasteDialog,pasteSave:savePaste, demo:()=>begin(sampleFiles(),true),folder:()=>choose('chooseFolder'),files:()=>choose('chooseFiles'),
  stop:()=>finish('已停止，仅保留读完的文件。'),path:i=>copy(locationFor(i),'路径已复制'),close:()=>modal.close(),
  add:()=>show('导入日志',`<p>${demo?'选好日志后将退出示例。':'追加已有记录或备份。相同来源和会话 ID 的日志会自动比对。'}</p>`+
    roots.map(([s,n],i)=>`<div class="pathRow"><span>${s} ${n}</span><code>${esc(locationFor(i))}</code><div class="pathTools">${i>=3?btn('how','指南','','link',i):''}${ctl('path','复制路径','copy',i)}</div></div>`).join(''),
    btn('paste','粘贴对话','copy')+btn('files','选择文件','files')+btn('folder','选择文件夹','folder','btn primary small')),
  clear:()=>{
    if(demo){clearAll();return}
    show('清空本次导入？','<p>本页的对话和书签将被清空。原始日志、已导出的文件不会受到影响。</p>',btn('close','取消')+btn('clearNow','确认清空','clear','btn primary small'));
  },
  clearNow:()=>{modal.close();clearAll()},
  report,reset,read:selectRecord,info,compare,
  switch:switchTo,jumpDiff:i=>{modal.close();renderWindow(Math.min(i,active.messages.length-1))},
  id:()=>copy(active.id),copyMsg:i=>copy(active.messages[i].text,'消息已复制'),mark:toggleMark,
  back:()=>document.body.classList.remove('reading'),
  filters:()=>{const filters=$('filters');filters.hidden=!filters.hidden;$('filterBtn').setAttribute('aria-expanded',!filters.hidden)},
  next:()=>nextHit(1),prev:()=>nextHit(-1),first:()=>renderWindow(0),last:()=>{renderWindow(active.messages.length-1);$('messages').scrollTop=$('messages').scrollHeight},
  earlier:()=>renderWindow(Math.max(0,shownStart-40)),later:()=>renderWindow(shownEnd),
  handoff:chooseHandoff,recent:()=>handoff(),picked:()=>handoff(true),copyDraft:()=>copy($('draft').value,'已复制'),
  saveDraft:()=>download(new Blob([$('draft').value],{type:'text/plain;charset=utf-8'}),'拾话-交接摘录.txt'),
  md:()=>{download(new Blob([ArchiveExport.markdown(active)],{type:'text/markdown;charset=utf-8'}),ArchiveExport.filename(active));toast('已生成 Markdown，分享前请检查对话中的私人内容')},
  batch:exportBatch,zip:doZip
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  if(b.hasAttribute('data-os'))locations(b.dataset.os);
  else if(b.hasAttribute('data-source')){source=b.dataset.source;update()}
  else if(b.dataset.action)actions[b.dataset.action]?.(Number(b.dataset.index),b);
});
document.addEventListener('keydown',e=>{
  if(modal.open||job||$('workspace').hidden||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='/'&&e.target.tagName!=='INPUT'){
    e.preventDefault();document.body.classList.remove('reading');$('query').focus();$('query').select();
  }
  if(e.key==='Enter'&&e.target===$('query')){
    e.preventDefault();update();if(matches.length)selectRecord(0);
  }
});
// Honor the shared demo link once on a fresh load. A hash change never replaces an active import.
if(location.hash==='#demo'){
  try{history.replaceState(null,'',location.href.split('#')[0])}catch{}
  begin(sampleFiles(),true);
}
