// Never send source lines to the main window. Keep records with displayable text only.
self.onmessage=async ({data:{files,used}})=>{
  const total=files.reduce((n,x)=>n+x.file.size,0);
  let base=0,last=-1000;
  for(let i=0;i<files.length;i++){
    const {file,path}=files[i];
    function progress(n) {
      const now=performance.now();
      if(now-last<90) return;
      last=now;
      postMessage({type:'progress',i,name:file.name,ratio:total?(base+n)/total:i/files.length});
    }
    try {
      progress(0);
      const {session,badLines,skippedLines}=await LogParser.parse(file,path,progress,48000000-used);
      const weight=session?session.messages.reduce((n,m)=>n+m.text.length+60,0):0;
      if(used+weight>48000000){
        postMessage({type:'limit',i});
        return;
      }
      used+=weight;
      postMessage({type:'file',file:{path,badLines,skippedLines},session,weight});
    }catch(e){
      if(e.code==='TEXT_LIMIT'){
        postMessage({type:'limit',i});
        return;
      }
      postMessage({type:'file',file:{path,error:true,badLines:0,skippedLines:0}});
    }
    base+=file.size;
  }
  postMessage({type:'end'});
};
