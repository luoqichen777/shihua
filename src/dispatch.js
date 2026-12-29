(() => {
  'use strict';
  const MiB=1024*1024;
  function weight(s){return s.messages.reduce((n,m)=>n+m.text.length+60,0)}
  function limit(){throw Object.assign(new RangeError('Text budget'),{code:'TEXT_LIMIT'})}
  async function parse(blob,path,progress,remaining){
    if(/(?:^|[\\/])(?:subagents?|approval-review)(?:[\\/]|$)/i.test(path))return null;
    if(/\.zstd?$/i.test(path))return DSH.parse(blob,path,progress,remaining);
    if(/\.txt$/i.test(path))return Muse.parse(blob,path,progress,remaining);
    const isJson=/\.json$/i.test(path);
    if(isJson && blob.size>128*MiB)return {sessions:[],note:'单个 JSON 超过 128 MiB，请分批导出。'};
    const head=await blob.slice(0,65536).text();
    if(!isJson && /"type"\s*:\s*"(?:session|user\/message|assistant\/message)"/.test(head)){
      const log=await DSH.parse(blob,path,progress,remaining);
      if(log)return log;
    }
    const isMuse=/muse/i.test(path)||/"payload_type"\s*:\s*"(?:runtime\.session|session\.name|session_permission)/i.test(head);
    if(isMuse||(!isJson&&/(?:^|\/)session\.jsonl$/i.test(path))){
      const log=await Muse.parse(blob,path,progress,remaining);
      if(log)return log;
    }
    if(isJson||/\.gemini[\\/]|session-[^/]*\.jsonl$/i.test(path)||/"(?:projectHash|startTime|\$set|\$rewindTo|\$patch)"|"type"\s*:\s*"gemini"/.test(head)){
      const log=await Gemini.parse(blob,path,progress,remaining);
      if(log)return log;
    }
    if(isJson)return isMuse?null:Muse.parse(blob,path,progress,remaining);
    if(/(?:^|[\\/])session(?:\.v\d+)?\.jsonl$/i.test(path)){
      const log=await DSH.parse(blob,path,progress,remaining);
      if(log)return log;
    }
    return LogParser.parse(blob,path,progress,remaining);
  }
  async function read(file,path,progress=()=>{},budget=48000000){
    const records=[],notes=[];
    let badLines=0,skippedLines=0,used=0;
    async function accept(blob,name,showPath,cb){
      const log=await parse(blob,name,cb,budget-used);
      if(!log)return;
      const sessions=log.sessions||(log.session?[log.session]:[]);
      const fileInfo={path:showPath,badLines:log.badLines||0,skippedLines:log.skippedLines||0,note:log.note||''};
      badLines+=fileInfo.badLines;
      skippedLines+=fileInfo.skippedLines;
      if(log.note&&notes.length<5&&!notes.includes(log.note))notes.push(log.note);
      for(const session of sessions){
        if(!session.messages?.length)continue;
        const size=weight(session);
        if((used+=size)>budget)limit();
        records.push({session,weight:size,file:{...fileInfo}});
      }
    }
    if(Unpack.excluded(path.replace(/\\/g,'/'),true)){
      return {records,weight:0,file:{path,badLines,skippedLines,note:'已跳过附件、辅助目录或其他产品的数据。'}};
    }
    if(/\.zip$/i.test(path)){
      const entries=await Unpack.directory(file);
      for(const [i,e] of entries.entries()){
        try{
          const inner=await Unpack.extract(file,e);
          await accept(inner,e.name,path+' → '+e.name,()=>{});
        }catch(err){
          if(err.code==='TEXT_LIMIT')throw err;
          if(notes.length<5)notes.push(e.name+' · '+(err.note||'该文件未能读取'));
        }
        progress(Math.round(file.size*(i+1)/entries.length));
      }
    }else await accept(file,path,path,progress);
    const note=notes.join(' / ');
    return {records,weight:used,file:{path,badLines,skippedLines,note}};
  }
  globalThis.Intake={read,weight};
})();
