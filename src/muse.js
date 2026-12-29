// Meta Muse text exports, explicitly identified JSON conversations and Muse Code.
// No desktop caches or account information are accessed.
(() => {
  'use strict';
  const MiB=1024**2;
  const str=x=>typeof x==='string'?x:'';
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const brand=/^(?:meta[ _-]?)?muse(?:[ _-]?(?:ai|code))?$/i;
  const header=/^Conversation with (?:Meta )?Muse(?: AI)?\s*$/i;
  const marker=/^(?:\[(\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?)\][ \t]*)?([^:：\r\n]{1,64})[:：][ \t]?/;
  function role(label){
    const name=str(label).trim();
    if(/^(?:you|user|human|用户|我|你|您)$/i.test(name))return 'user';
    if(brand.test(name)||/^(?:assistant|ai|助手|bot)$/i.test(name))return 'assistant';
    if(/^(?:system|developer|tool|function|analysis|reasoning|thinking|internal|系统|工具)$/i.test(name))return '';
    return 'unknown';
  }
  const hidden=x=>x?.hidden||x?.is_hidden||x?.visibility==='hidden'||
    /^(?:analysis|reasoning|thinking|tool|system|tool_result|tool_use|internal)$/i.test(x?.type||'')||
    /^(?:analysis|reasoning|thinking|internal)$/i.test(x?.phase||x?.channel||'');
  function stamp(x){
    let t=0;
    if(typeof x==='number'||/^\d{10,16}$/.test(str(x))){
      t=Number(x);
      if(t>=1e15)t/=1000;
      else if(t<1e11)t*=1000;
    }else if(typeof x==='string'){
      const s=x.replace(/^(\d{4}-\d\d-\d\d) /,'$1T');
      t=Date.parse(/^\d{4}-\d\d-\d\dT\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(s)?s+'Z':s);
    }
    return t>0&&t<=8640000000000000?Math.floor(t):0;
  }
  function content(value){
    const parts=Array.isArray(value)?value:[value];
    return parts.map(x=>{
      if(typeof x==='string')return x;
      if(!object(x)||hidden(x)||!['text','input_text','output_text'].includes(x.type||x.kind||'text'))return '';
      return str(x.text);
    }).filter(Boolean).join('\n');
  }
  function label(m){
    return str(m?.role)||str(m?.sender_name)||str(m?.sender)||str(m?.author?.role)||
      str(m?.sender?.name)||str(m?.author?.name)||str(m?.author);
  }
  function thread(id='',title='',cwd=''){
    return {source:'Muse',id:str(id).slice(0,1024),title:str(title).slice(0,512),
      cwd:str(cwd).slice(0,8192),messages:[],start:0,end:0};
  }
  async function parse(blob,path='',onProgress,maxWeight=Infinity){
    const file=path.split(/[\\/]/).pop();
    if(/(?:^|[\\/])(?:subagents?|approval-review)(?:[\\/]|$)/i.test(path))return null;
    const txt=/\.txt$/i.test(file),json=/\.json$/i.test(file);
    const named=/^(?:conversation with (?:meta )?muse|(?:meta[ _-])?muse)(?:[ ._-]|$)/i.test(file);
    const result={sessions:[],badLines:0,skippedLines:0};
    let used=0,unknown=false,detected=false;
    function check(n){
      if(used+n>maxWeight)throw Object.assign(new RangeError('Muse 文本超过本页容量'),{code:'TEXT_LIMIT'});
    }
    function add(s,r,text,time,line){
      if(!r||!text.trim())return;
      check(text.length+60);
      used+=text.length+60;
      if(r==='unknown')unknown=true;
      if(time){
        s.start=s.start?Math.min(s.start,time):time;
        s.end=Math.max(s.end,time);
      }
      s.messages.push({role:r,text,time,line});
    }
    function save(s){
      if(!s.messages.length)return;
      const first=s.messages.find(m=>m.role==='user')||s.messages[0];
      const title=(s.title.trim()||first.text.trim().slice(0,512)).replace(/\s+/g,' ');
      const chars=Array.from(title);
      s.title=chars.slice(0,48).join('')+(chars.length>48?'…':'');
      result.sessions.push(s);
    }
    if(json){
      if(blob.size>64*MiB)return named?{...result,note:'Muse JSON 超过 64 MiB，请分批导出。'}:null;
      let root;
      try{root=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer()))}
      catch{return named?{...result,badLines:1}:null}
      onProgress?.(blob.size);
      const branded=x=>[x?.source,x?.provider,x?.app,x?.product,x?.platform].some(v=>brand.test(str(v)));
      const parentBrand=branded(root);
      const rows=Array.isArray(root)?root:root?.conversations||root?.chats||[root];
      if(!Array.isArray(rows))return null;
      const groups=Array.isArray(root)&&!rows.some(x=>Array.isArray(x?.messages))?[{messages:root}]:rows;
      for(const group of groups){
        const records=group?.messages;
        if(!Array.isArray(records)||hidden(group))continue;
        if(!parentBrand&&!branded(group)&&!named&&!records.some(m=>brand.test(label(m))))continue;
        if([root,group].some(x=>/^(?:codex|claude(?: code)?|gemini|dsh)$/i.test(str(x?.source))))continue;
        detected=true;
        const s=thread(group.id||group.conversation_id||group.sessionId,group.title||group.name,group.cwd);
        records.forEach((m,i)=>{
          if(!object(m)||hidden(m))return;
          const r=role(label(m));
          const time=stamp(m.timestamp_ms??m.timestamp??m.time??m.created_at??m.createdAt);
          add(s,r,content(m.content??m.text??m.body??m.message),time,i+1);
        });
        if(s.messages.every(m=>m.time))s.messages.sort((a,b)=>a.time-b.time);
        save(s);
      }
    }else{
      const sniff=await blob.slice(0,131072).text();
      const first=sniff.trimStart().split(/\r?\n/,1)[0];
      const official=header.test(first);
      const dated=/^\[\d{4}-\d\d-\d\d[ T]\d\d:\d\d:/m.test(sniff);
      if(txt){
        if(!official&&!/^conversation with (?:meta )?muse(?:[ ._-]|$)/i.test(file)&&
           !/^(?:\[[^\]\n]{1,40}\][ \t]*)?(?:Meta )?Muse(?: AI)?[：:]/im.test(sniff))return null;
        detected=true;
      }else if(!/^session\.jsonl$/i.test(file)&&
               !/"payload_type"\s*:\s*"(?:runtime\.session|session\.name\.changed)/.test(sniff))return null;
      const conversations=new Map(),s=thread();
      let block=null;
      function flush(){
        if(block){
          const text=block.parts.join('\n').replace(/\n+$/g,'');
          add(s,block.role,text,block.time,block.line);
        }
        block=null;
      }
      function acceptText(text,line){
        if(!block&&(!text.trim()||header.test(text.trim())))return;
        const match=marker.exec(text);
        // In timestamped exports labels such as "You:" inside code or quotes are content.
        if(match&&(match[1]||(!dated&&role(match[2])!=='unknown'))){
          flush();
          block={role:role(match[2]),time:stamp(match[1]),parts:[],size:0,line};
          text=text.slice(match[0].length);
        }
        if(!block)block={role:'unknown',time:0,parts:[],size:0,line};
        if(!block.role)return;
        block.size+=text.length+(block.parts.length?1:0);
        check(block.size+60);
        block.parts.push(text);
      }
      function acceptCode(text,line){
        if(!text.trim())return;
        let row;
        try{row=JSON.parse(text)}catch{result.badLines++;return}
        if(!object(row)){result.badLines++;return}
        const {payload_type:type,payload:p,stream}=row;
        if(stream?.kind!=='session'||!str(stream.id)||hidden(row)||!object(p)||hidden(p))return;
        if(!['runtime.session.metadata','runtime.session.route_facts','session.name.changed','runtime.session'].includes(type))return;
        detected=true;
        if(!conversations.has(stream.id))conversations.set(stream.id,thread(stream.id));
        const t=conversations.get(stream.id);
        if(type==='runtime.session.metadata')t.cwd=str(p.record?.workspace_root).slice(0,8192)||t.cwd;
        if(type==='runtime.session.route_facts')t.cwd||=str(p.record?.cwd).slice(0,8192);
        if(type==='session.name.changed')t.title=str(p.new_name).slice(0,512);
        if(type!=='runtime.session'||p.kind!=='run'||hidden(p.event))return;
        const e=p.event;
        const time=stamp(row.recorded_at);
        if(e?.kind==='started')add(t,'user',content(e.prompt),time,line);
        if(e?.kind==='assistant_message_committed')add(t,'assistant',content(e.text),time,line);
      }
      const dec=new TextDecoder('utf-8',{fatal:true});
      const reader=blob.stream().getReader();
      let read=0,line=0,length=0,parts=[];
      function consume(data){
        length+=data.length;
        if(length>8*MiB)parts.length=0;
        else if(data.length)parts.push(data);
      }
      function finishLine(){
        ++line;
        if(length>8*MiB)result.skippedLines++;
        else{
          let bytes=parts[0];
          if(parts.length>1){
            bytes=new Uint8Array(length);
            let offset=0;
            for(const part of parts){bytes.set(part,offset);offset+=part.length}
          }
          let text;
          try{text=dec.decode(bytes).replace(/\r$/,'')}catch{result.badLines++}
          if(text!==undefined)(txt?acceptText:acceptCode)(text,line);
        }
        length=0;parts=[];
      }
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          for(let offset=0;offset<value.length;){
            const lf=value.indexOf(10,offset);
            if(lf===-1){consume(value.subarray(offset));break}
            consume(value.subarray(offset,lf));
            finishLine();
            offset=lf+1;
          }
          read+=value.length;
          onProgress?.(read);
        }
        if(length)finishLine();
      }catch(error){
        try{await reader.cancel()}catch{}
        throw error;
      }finally{reader.releaseLock()}
      if(txt){flush();save(s)}
      else for(const t of conversations.values())save(t);
    }
    if(!detected)return null;
    if(unknown)result.note='部分发言人无法识别，已按原文保留，请核对。';
    return result;
  }
  globalThis.Muse={parse};
})();
