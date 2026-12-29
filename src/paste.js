// This dialog only processes text provided by the user. It does not read the clipboard.
const providers=['DSH','Gemini','Muse','Codex','Claude Code'];
function speaker(role,source){return role==='user'?'你':role==='unknown'?'原文（角色未知）':source}
function how(i){
  const [name,kind]=roots[i];
  const guides={
    3:`<h3>直接打开 DeepSeek Harness 本地会话</h3>
    <p>复制下方路径，打开 sessions 文件夹，选取整个目录或其中的 session.v4.jsonl.zstd。拾话会在浏览器中解压。</p>
    <h3>从 DSH 导出</h3><p>在原对话里使用 <code>/export</code>，选择导出的会话 ZIP，或解压后选择主会话的 session.jsonl。不会导入附件和子代理记录。</p>`,
    4:`<h3>Gemini 桌面版和网页版</h3>
    <p>打开 <a href="https://takeout.google.com/" rel="noopener noreferrer" target="_blank">Google Takeout ↗</a>，取消全选，勾选「我的活动记录」。在「已包含所有活动数据」中只选「Gemini 应用」，将格式设为 <b>JSON</b> 后导出。</p>
    <p>选择下载的 ZIP 或解压后 Gemini Apps 下的 MyActivity.json。部分导出只含提问。缺少会话 ID 的记录会分开显示。</p>
    <h3>Gemini CLI</h3><p>选择下方目录，或进入项目的 chats 文件夹选择 session 开头的 JSON 或 JSONL。</p>`,
    5:`<h3>Meta Muse 桌面版和网页版</h3>
    <p>在 Muse 中打开 Settings → Data controls → Download your Muse data，下载完成后导入 ZIP，或选择里面以 <b>Conversation with Muse AI</b> 开头的 TXT 文件。</p>
    <p>不要导入 Windows 的受保护缓存或账户配置。没有导出文件时，可以粘贴聊天原文。</p>
    <h3>Muse Code</h3><p>下面是使用默认数据目录时的 CLI 会话位置。自定义路径或 WSL 环境请在对应的用户目录中查找 session.jsonl。</p>`
  };
  show(name+' 导入指南',`<div class="prose">${guides[i]}<div class="pathRow"><span>${name} ${kind}</span><code>${esc(locationFor(i))}</code>${ctl('path','复制路径','copy',i)}</div></div>`,
    btn('paste','粘贴对话','copy','btn small',i-3)+btn('files','选择文件','files','btn primary small'));
}
function pasted(raw,mode){
  const lines=raw.replace(/\r\n?/g,'\n').split('\n');
  if(mode!=='auto')return raw.trim()?[{role:mode,text:raw.trim(),line:1,time:0}]:[];
  const out=[];
  let role='unknown',line=1,buffer=[],fence='';
  const emit=()=>{const text=buffer.join('\n').trim();if(text)out.push({role,text,time:0,line});buffer=[]};
  const actor=/^\s*(?:#{1,4}\s*)?(?:\*\*)?(You said|You|User|Me|用户|我|你说|你|您说|您|Assistant|助手|AI|Gemini said|Gemini|Muse AI|Meta Muse|Muse|DSH|DeepSeek Harness|DeepSeek|Claude Code|Claude|Codex)(?:\*\*)?\s*(?:(?:[：:]\s*(?:\*\*)?|[·]\s+\d{4}-\d\d-\d\d .*$)(.*)|$)/i;
  for(let i=0;i<lines.length;i++){
    const value=lines[i];
    const marker=/^\s*(\x60{3,}|~{3,})/.exec(value)?.[1];
    if(marker){if(!fence)fence=marker;else if(marker.startsWith(fence))fence='';buffer.push(value);continue}
    const m=!fence&&actor.exec(value);
    if(!m){buffer.push(value);continue}
    emit();
    line=i+1;
    role=/^(you(?: said)?|me|user|用户|我|你说?|您说?)$/i.test(m[1])?'user':'assistant';
    if(m[2])buffer.push(m[2]);
  }
  emit();return out;
}
function pasteDialog(index=0){
  const name=providers[index]||'DSH';
  show('粘贴对话',`<div class="pasteForm">
    <div class="row"><label>来源<select id="pasteSource">${providers.map(p=>`<option${p===name?' selected':''}>${p}</option>`).join('')}</select></label>
    <label>发言人<select id="pasteMode"><option value="auto">自动识别</option><option value="unknown">保留整段原文</option><option value="user">全部是我的提问</option><option value="assistant">全部是助手回复</option></select></label></div>
    <textarea id="pasteText" spellcheck="false" aria-label="聊天原文" placeholder="粘贴一段对话，例如&#10;我：整理今天的讨论&#10;${name}：你们决定下周发布第一版。"></textarea>
    <p class="sub" id="pasteCount" aria-live="polite"></p>
    <p class="sub">只保留粘贴的内容。未标明发言人的文字会标为「原文」。${demo?'导入后退出示例模式。':''}</p></div>`,
    btn('close','取消')+btn('pasteSave','导入对话','plus','btn primary small'),true);
  const refresh=()=>{
    const tooLong=$('pasteText').value.length>2000000;
    if(tooLong){
      $('pasteCount').textContent='单次粘贴最多 200 万个字符，请分段导入。';
      modal.querySelector('[data-action="pasteSave"]').disabled=true;
      return;
    }
    const items=pasted($('pasteText').value,$('pasteMode').value);
    const unknown=items.filter(m=>m.role==='unknown').length;
    const mine=items.filter(m=>m.role==='user').length;
    $('pasteCount').textContent=`识别到 ${items.length} 条 · 提问 ${mine} · 回复 ${items.length-mine-unknown} · 原文 ${unknown}`;
    modal.querySelector('[data-action="pasteSave"]').disabled=!items.length;
  };
  let timer;
  $('pasteText').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if($('pasteText'))refresh()},100)};
  $('pasteSource').onchange=$('pasteMode').onchange=refresh;
  refresh();$('pasteText').focus();
}
function savePaste(){
  const src=$('pasteSource').value;
  if($('pasteText').value.length>2000000)return;
  const messages=pasted($('pasteText').value,$('pasteMode').value);
  if(!messages.length)return;
  const weight=messages.reduce((n,m)=>n+m.text.length+60,0);
  if(weight+(demo?0:used)>48000000){$('pasteCount').textContent='超过本页容量，请缩短文本或先清空已有内容。';return}
  const session={source:src,id:'',title:clip(messages[0].text.replace(/\s+/g,' '),48),cwd:'',start:0,end:0,messages};
  modal.close();
  if(demo)clearAll();
  active=lib.add(session,{path:'手动粘贴 · '+src,badLines:0,skippedLines:0}).version;
  used+=weight;
  const j=loading();j.total=j.processed=j.added=1;
  finish();
  const row=matches.findIndex(g=>g.versions.includes(active));
  while(visibleRows<=row)appendRows();
  document.body.classList.add('reading');
  $('results').querySelector('.selected')?.scrollIntoView({block:'nearest'});
}
