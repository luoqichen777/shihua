// Read a bounded subset of export ZIPs. Never extract entries to the filesystem.
(() => {
  'use strict';
  const MiB=1024*1024;
  const bytes=async (file,start,end)=>new Uint8Array(await file.slice(start,end).arrayBuffer());
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const crcTable=Uint32Array.from({length:256},(_,value)=>{
    for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
    return value>>>0;
  });
  function reject(note){
    throw Object.assign(new Error(note),{code:'ARCHIVE',note});
  }
  function validate(ok){
    if(!ok)reject('ZIP 目录或数据不完整，请重新导出或先在本机解压。');
  }
  function excluded(name,selected=false){
    // A user-selected root may itself be called workspace or files.
    const relative=selected?name.replace(/^(?:workspace|files)\//i,''):name;
    if(/^[\\/]|^[A-Za-z]:|[\\\0]|(?:^|\/)(?:\.{1,2}|__MACOSX|subagents?|approval-review|mail|workspace|files|media|attachments|node_modules|\.git)\//i.test(relative))return true;
    if(/(?:^|\/)manifest\.json$/i.test(name))return true;
    const folder=/(?:^|\/)(?:My Activity|我的活动(?:记录)?|我的活動(?:記錄)?)\/([^/]+)\//i.exec(name);
    return !!folder&&!/gemini/i.test(folder[1]);
  }
  function allowed(name){
    if(excluded(name))return false;
    const base=name.split('/').pop();
    if(/^session(?:\.v\d+)?\.jsonl(?:\.zst[d]?)?$/i.test(base))return true;
    if(/^(?:My[ _-]?Activity|我的活动(?:记录)?|我的活動(?:記錄)?|session-[\w.-]+)\.jsonl?$/i.test(base))return true;
    if(/^(?:conversation with (?:meta )?muse|(?:meta[ _-])?muse(?=[ ._-])).*\.(?:txt|json)$/i.test(base))return true;
    if(/(?:^|\/)(?:gemini(?: apps)?|gemini 应用|muse(?: ai)?|meta muse)\//i.test(name)&&/\.json$/i.test(base))return true;
    return false;
  }
  async function directory(file){
    const tail=await bytes(file,Math.max(0,file.size-65557),file.size);
    const info=view(tail);
    let pos=tail.length-22;
    while(pos>=0 && !(info.getUint32(pos,true)===0x06054b50 && info.getUint16(pos+20,true)+pos+22===tail.length))pos--;
    validate(pos>=0);
    const length=info.getUint32(pos+12,true),start=info.getUint32(pos+16,true),count=info.getUint16(pos+10,true);
    if(info.getUint32(pos+4,true)||count===65535||length>12*MiB||start===0xffffffff||count>40000)
      reject('此 ZIP 太大或分卷了，请先解压再选会话文件。');
    validate(start+length<=file.size-tail.length+pos && count===info.getUint16(pos+8,true));
    const entries=[],buf=await bytes(file,start,start+length),cd=view(buf),dec=new TextDecoder();
    let off=0,total=0;
    for(let i=0;i<count;i++){
      validate(off+46<=length && cd.getUint32(off,true)===0x02014b50);
      const flags=cd.getUint16(off+8,true),method=cd.getUint16(off+10,true);
      const crc=cd.getUint32(off+16,true),compressed=cd.getUint32(off+20,true),size=cd.getUint32(off+24,true);
      const n=cd.getUint16(off+28,true),extra=cd.getUint16(off+30,true)+cd.getUint16(off+32,true),local=cd.getUint32(off+42,true);
      const raw=buf.subarray(off+46,off+46+n);
      off+=46+n+extra;
      validate(off<=length);
      if(n>2048||!size)continue;
      const name=dec.decode(raw);
      if(!allowed(name))continue;
      if(flags&1 || ![0,8].includes(method))reject('此 ZIP 已加密或使用了不支持的压缩方式，请先在本机解压。');
      if(size>128*MiB||compressed>144*MiB||(total+=size)>256*MiB||entries.length>=1000)
        reject('会话文件超过 ZIP 读取上限，请解压后分批导入。');
      validate(local+30<=start);
      entries.push({name,local,method,compressed,size,crc,raw,start});
    }
    if(!entries.length)reject('没有找到支持的会话文件。请确认导出类型，或先解压后选择具体日志。Gemini 活动请导出为 JSON。');
    return entries;
  }
  async function extract(file,e){
    const head=view(await bytes(file,e.local,e.local+30));
    validate(head.getUint32(0,true)===0x04034b50 && !(head.getUint16(6,true)&1) && head.getUint16(8,true)===e.method);
    const n=head.getUint16(26,true);
    const payload=e.local+30+n+head.getUint16(28,true);
    validate(n===e.raw.length && payload+e.compressed<=e.start);
    const raw=await bytes(file,e.local+30,e.local+30+n);
    validate(raw.every((v,i)=>v===e.raw[i]));
    const data=file.slice(payload,payload+e.compressed);
    let crc=-1,total=0;
    const parts=[];
    try{
      const stream=e.method===8?data.stream().pipeThrough(new DecompressionStream('deflate-raw')):data.stream();
      const reader=stream.getReader();
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          total+=value.length;
          if(total>e.size){await reader.cancel();validate(false)}
          for(let i=0;i<value.length;i++)crc=(crc>>>8)^crcTable[(crc^value[i])&255];
          parts.push(value);
        }
      }finally{reader.releaseLock()}
    }catch{reject('ZIP 解压失败，请在本机解压后重试。')}
    validate(total===e.size && ((crc^-1)>>>0)===e.crc);
    return new Blob(parts);
  }
  globalThis.Unpack={directory,extract,allowed,excluded};
})();
