// Display versions are grouped by recorded identity, never by title or file name.
(() => {
  'use strict';
  function prefix(a, b) {
    const max = Math.min(a.messages.length, b.messages.length);
    let i = 0;
    for (; i < max; i++) {
      const x = a.messages[i], y = b.messages[i];
      if (x.role !== y.role || x.text !== y.text) break;
    }
    return i;
  }
  function comparison(a,b) {
    const common = prefix(a,b);
    const left = a.messages.length-common, right = b.messages.length-common;
    return { common, left, right, type: left && right ? 'fork' : left || right ? 'extended' : 'same' };
  }
  function create() {
    const groups = new Map();
    let seq=0;
    function add(s, file) {
      file.cwd=s.cwd;
      file.title=s.title;
      const key = s.id ? JSON.stringify([s.source, s.id]) : 'unknown-' + seq++;
      if(!groups.has(key)) groups.set(key,{key, versions:[]});
      const group=groups.get(key);
      const old=group.versions.find(v=>v.messages.length===s.messages.length && prefix(s,v)===s.messages.length);
      if(old) {
        old.files.push(file);
        return {duplicate:true,version:old,group};
      }
      const version=Object.assign(s, {key,uid:++seq,path:file.path,files:[file],marks:new Set()});
      group.versions.push(version);
      group.versions.sort((a,b)=>b.messages.length-a.messages.length || b.end-a.end);
      return {duplicate:false,version,group};
    }
    function search({term='',source='',project='',flag='',from='',to=''}={}) {
      const q = term.trim().toLowerCase();
      const results=[];
      for(const group of groups.values()) {
        if(flag==='versions' && group.versions.length<2) continue;
        const versions=group.versions.filter(v=>{
          if(source && v.source!==source || project && !v.files.some(f=>f.cwd===project)) return false;
          if(flag==='damaged' && !v.files.some(f=>f.badLines || f.skippedLines)) return false;
          if(flag==='marked' && !v.marks.size) return false;
          if(from || to) {
            const d=localDay(v.end||v.start);
            if(!d || from && d<from || to && d>to) return false;
          }
          return !q || v.id.toLowerCase().includes(q) ||
            v.files.some(f=>[f.path,f.title,f.cwd].some(t=>t.toLowerCase().includes(q))) ||
            v.messages.some(m=>m.text.toLowerCase().includes(q));
        });
        if(versions.length) {
          const date=versions.reduce((d,v)=>Math.max(d,v.end||v.start),0);
          results.push({group,versions,date});
        }
      }
      return results.sort((a,b)=>b.date-a.date);
    }
    return {groups,add,search};
  }
  function localDay(ms) {
    if(!ms) return '';
    const d=new Date(ms);
    if(!Number.isFinite(d.getTime())) return '';
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  globalThis.Library={create,comparison,localDay};
})();
