function refreshProjects(){
  const paths=new Set();
  for(const group of lib.groups.values())for(const v of group.versions)for(const f of v.files)if(f.cwd)paths.add(f.cwd);
  $('project').replaceChildren(new Option('全部项目',''));
  for(const path of [...paths].sort())$('project').add(new Option(path,path));
}
function reset(){
  source='';
  for(const id of ['query','project','from','to','flag'])$(id).value='';
  update();
}
function hi(str){
  if(!term)return esc(str);
  const regex=new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'ig');
  let last=0,count=0,html='',m;
  while(count<500 && (m=regex.exec(str))){
    html+=esc(str.slice(last,m.index))+'<mark>'+esc(m[0])+'</mark>';
    last=regex.lastIndex;count++;
  }
  return html+esc(str.slice(last));
}
function snippet(text,max=80){
  const pos=term?text.toLowerCase().indexOf(term.toLowerCase()):-1;
  const start=Math.max(0,pos-16);
  return (start?'…':'')+hi(clip(text.slice(start,start+max+1).replace(/\s+/g,' '),max));
}
function update(){
  clearTimeout(delay);
  term=$('query').value.trim();
  const options={term,source};
  for(const id of ['project','flag','from','to'])options[id]=$(id).value;
  $('filterBtn').classList.toggle('active',!!(options.project||options.flag||options.from||options.to));
  for(const b of document.querySelectorAll('[data-source]'))b.setAttribute('aria-pressed',b.dataset.source===source);
  matches=lib.search(options);
  $('count').textContent=matches.length+'';
  $('batch').disabled=!matches.length;
  $('batch').querySelector('span').textContent=`导出结果 · ${matches.length} 个对话`;
  active=matches.find(x=>x.versions.includes(active))?active:matches[0]?.versions[0];
  visibleRows=0;
  $('results').replaceChildren();
  $('results').scrollTop=0;
  if(!matches.length)$('results').innerHTML=`<div class="empty">没有匹配的对话<br>${btn('reset','清除筛选','','link')}</div>`;
  appendRows();
  renderReader();
}
function resultRow({group,versions,date},idx){
    const chosen=versions.includes(active);
    const v=chosen?active:versions[0];
    const hit=term?v.messages.find(m=>m.text.toLowerCase().includes(term.toLowerCase())):null;
    const title=hi(clip(v.title,65));
    return `<button class="result ${chosen?'selected':''}" data-action="read" data-index="${idx}" aria-current="${chosen}">
      <div class="split">${badge(v.source)}<small>${Library.localDay(date)||'时间未知'}</small></div>
      <strong>${title}</strong>
      <div class="preview">${snippet(hit?.text||v.messages[v.messages.length-1].text)}</div>
      <div class="row rowMeta"><span>${esc(leaf(v.cwd))}</span> · ${v.messages.length} 条 ${group.versions.length>1?`<em>${icon('fork')}${group.versions.length} 版</em>`:''}${v.marks.size?icon('mark'):''}${v.files.some(warnings)?'<i title="有跳过的行">!</i>':''}</div>
    </button>`;
}
function refreshRow(index){
  const row=$('results').children[index];
  if(row&&matches[index])row.outerHTML=resultRow(matches[index],index);
}
function appendRows(){
  const rows=matches.slice(visibleRows,visibleRows+60).map((m,i)=>resultRow(m,visibleRows+i));
  visibleRows+=rows.length;
  $('results').insertAdjacentHTML('beforeend',rows.join(''));
}
$('results').onscroll=()=>{
  const list=$('results');
  if(visibleRows<matches.length && list.scrollHeight-list.scrollTop-list.clientHeight<300)appendRows();
};
$('query').oninput=()=>{clearTimeout(delay);delay=setTimeout(update,130)};
for(const id of ['project','flag','from','to'])$(id).onchange=update;
function selectRecord(index){
  if(!matches[index].versions.includes(active))active=matches[index].versions[0];
  document.body.classList.add('reading');
  const previous=$('results').querySelector('.selected');
  if(previous)refreshRow(Number(previous.dataset.index));
  refreshRow(index);
  renderReader();
}
function bubble(m,i){
  const user=m.role==='user';
  // Only render plain text and fenced code. Log content never becomes live HTML.
  const text=m.text.split(/^[ \t]*\x60\x60\x60[^\x60\r\n]*\r?$/gm);
  const html=text.map((s,k)=>k%2?`<pre><code>${hi(s.replace(/^\r?\n|\r?\n$/g,''))}</code></pre>`:hi(s)).join('');
  const body=text.length%2===0?hi(m.text):html;
  return `<article id="msg${i}" class="${user?'user':'assistant'}">
    <div class="msgTop row"><strong>${esc(speaker(m.role,active.source))}</strong><small>${m.time?stamp(m.time).slice(5):''}</small><small class="line" title="日志行号或导出记录序号">L${m.line}</small>
    <div class="msgTools row">${ctl('copyMsg','复制消息','copy',i)}${ctl('mark',active.marks.has(i)?'移除摘录':'加入摘录','mark',i,active.marks.has(i))}</div></div>
    <div class="msgBody">${body}</div></article>`;
}
function renderReader(){
  if(!active){
    $('readerHead').replaceChildren();$('readerFoot').replaceChildren();
    $('messages').innerHTML=`<div class="empty">${icon('search')}<h3>没有匹配结果</h3>试试更短的关键词，或清除日期和项目筛选。<br>${btn('reset','清除筛选','','link')}</div>`;
    document.body.classList.remove('reading');return;
  }
  const v=active;
  const all=lib.groups.get(v.key).versions;
  const idx=all.indexOf(v);
  hits=[];cursor=0;
  const q=term.toLowerCase();
  if(q)v.messages.forEach((m,i)=>{if(m.text.toLowerCase().includes(q))hits.push(i)});
  $('readerHead').innerHTML=`<div class="titleRow row">
    ${btn('back','列表','back','plain mobile')}
    <div class="fullTitle"><h2>${hi(v.title)}</h2>
      <div class="row meta">${badge(v.source)}<span title="${esc(v.cwd)}">${esc(leaf(v.cwd))}</span><span>${v.messages.length} 条消息</span>${btn('info','来源','info','plain')}</div>
    </div>${btn('md','导出 MD','download')}${btn('handoff','接着聊','send','btn small primary')}</div>
    ${all.length>1?`<div class="versionBar row">${icon('fork')}<span>同一会话有 ${all.length} 个版本 · 正在看版本 ${idx+1}</span>${btn('compare','比对版本','right','link')}</div>`:''}
    ${v.files.some(warnings)?`<div class="notice">${btn('info','有导入提示，查看详情','info','link warn')}</div>`:''}
    ${q?`<div class="hitBar row"><span id="hitCount">${hits.length?'第 1 / '+hits.length+' 条命中消息':'匹配到对话信息'}</span>${hits.length?ctl('prev','上一条匹配','up')+ctl('next','下一条匹配','down'):''}</div>`:''}`;
  readerFoot();
  renderWindow(hits[0]||0);
}
function readerFoot(){
  $('readerFoot').innerHTML=`<div class="row">${btn('first','开头','up','plain')}${btn('last','末尾','down','plain')}</div>${active.marks.size?btn('picked','查看摘录 · '+active.marks.size,'mark','link'):'<small>点消息旁的书签，挑选交接内容</small>'}`;
}
function renderWindow(target){
  const total=active.messages.length;
  shownStart=Math.max(0,target-18);
  shownEnd=Math.min(total,shownStart+60);
  const box=$('messages');
  box.innerHTML=`<div class="thread">
    ${shownStart?btn('earlier',`前面还有 ${shownStart} 条`,'up','plain more'):''}
    ${active.messages.slice(shownStart,shownEnd).map((m,i)=>bubble(m,shownStart+i)).join('')}
    ${shownEnd<total?btn('later',`后面还有 ${total-shownEnd} 条`,'down','plain more'):''}</div>`;
  const m=$('msg'+target);
  box.scrollTop=0;
  if(target)box.scrollTop=m.getBoundingClientRect().top-box.getBoundingClientRect().top-12;
  if(term && hits.length){
    const mark=m.querySelector('mark');
    if(mark && mark.getBoundingClientRect().top>box.getBoundingClientRect().bottom-30)box.scrollTop+=mark.getBoundingClientRect().top-box.getBoundingClientRect().top-90;
    m.classList.add('found');
  }
}
function nextHit(step){
  cursor=(cursor+step+hits.length)%hits.length;
  $('hitCount').textContent=`第 ${cursor+1} / ${hits.length} 条命中消息`;
  renderWindow(hits[cursor]);
}
function toggleMark(i,b){
  const set=active.marks;
  if(set.has(i))set.delete(i);else set.add(i);
  b.classList.toggle('active',set.has(i));
  b.title=set.has(i)?'移除摘录':'加入摘录';b.setAttribute('aria-label',b.title);
  readerFoot();
  if($('flag').value==='marked'&&!set.size){update();return}
  refreshRow(matches.findIndex(g=>g.versions.includes(active)));
}
function info(){
  const v=active;
  show('记录来源',`<div class="prose"><h3>原项目路径</h3><code>${esc(v.cwd||'未记录')}</code>
    <h3>会话 ID</h3><code>${esc(v.id||'未记录')}</code>${v.id?ctl('id','复制会话 ID','copy'):''}
    <h3>时间范围</h3><p>${stamp(v.start)} 至 ${stamp(v.end)}</p>
    <h3>来源文件 · ${v.files.length} 份</h3>
    ${v.files.map(f=>`<div class="fileNote"><code>${esc(f.path)}</code>${f.cwd!==v.cwd?'<small>项目　'+esc(f.cwd||'未记录')+'</small>':''}${f.title!==v.title?'<small>标题　'+esc(f.title)+'</small>':''}<small>${warnings(f)||'未检测到损坏或超长行'}</small></div>`).join('')}
    <p>路径相对于所选目录。相同副本沿用第一份的时间和标题，消息旁的 L 表示第一份文件中的行号或导出记录序号。只显示可识别的用户和助手文本。</p></div>`,btn('close','完成','check'));
}
function compare(){
  const versions=lib.groups.get(active.key).versions;
  const idx=versions.indexOf(active);
const sample=(v,other,i)=>{
    const m=v.messages[i],n=other.messages[i];
    if(!m)return '此版本在这里结束';
    const label=`<b>${esc(speaker(m.role,v.source))}</b>　`;
    if(!n || m.role!==n.role)return label+esc(clip(m.text,180));
    let pos=0;
    while(pos<m.text.length && m.text[pos]===n.text[pos])pos++;
    if(pos&&/[\uD800-\uDBFF]/.test(m.text[pos-1]))pos--;
    const start=Math.max(pos-34,0);
    const before=(start?'…':'')+esc(m.text.slice(start,pos));
    const after=m.text.slice(pos,pos+140);
    const head=Array.from(after).slice(0,10).join('');
    return label+before+'<mark>'+esc(head||'〔本条结束〕')+'</mark>'+esc(after.slice(head.length))+(pos+140<m.text.length?'…':'');
  };

  show('比对版本',`<p class="sub">正在阅读版本 ${idx+1}，共 ${active.messages.length} 条。下方按角色和原文逐条比对，不自动合并。</p>`+
    versions.map((v,i)=>{
      if(v===active)return '';
      const {common,left,right,type}=Library.comparison(active,v);
      const msg=type==='fork'?`第 ${common+1} 条开始分叉`:right?`这个版本多 ${right} 条`:`当前版本多 ${left} 条`;
      return `<section class="compareBlock"><div class="split"><h3>版本 ${i+1} · ${v.messages.length} 条</h3><span class="badge ${type==='fork'?'amber':'green'}">${msg}</span></div>
        <code>${esc(v.path)}</code><p>开头 ${common} 条相同</p>
        <div class="twins"><div><small>当前版本 ${idx+1}</small>${sample(active,v,common)}</div><div><small>版本 ${i+1}</small>${sample(v,active,common)}</div></div>
        <div class="row end">${btn('jumpDiff','定位当前差异','','plain',common)}${btn('switch','打开版本 '+(i+1),'right','btn small',i)}</div></section>`;
    }).join(''),btn('close','关闭'),true);
}
function switchTo(i){
  const v=lib.groups.get(active.key).versions[i];
  const diff=Library.comparison(active,v);
  modal.close();
  const included=matches.some(group=>group.versions.includes(v));
  active=v;
  if(!included){reset();toast('已清除筛选以显示该版本')}else update();
  const row=matches.findIndex(g=>g.versions.includes(active));
  while(visibleRows<=row)appendRows();
  $('results').querySelector('.selected')?.scrollIntoView({block:'nearest'});
  renderWindow(Math.min(active.messages.length-1,diff.common));
}
