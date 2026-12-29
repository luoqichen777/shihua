const fs=require('node:fs'), path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'src',f),'utf8');
const join=s=>s.split(' ').map(f=>read(f+'.js')).join('\n;\n');
const worker=join('parser fzstd dsh gemini muse unpack dispatch worker');
const app=join('export library demo icons import paste reader actions');
if(/<\/script/i.test(worker+app)) throw Error('Unsafe closing tag');
const page=read('index.html')
 .replace('/*--CSS--*/',()=>read('style.css'))
 .replace('<!--ART-->',()=>read('folder.svg'))
 .replace('/*--WORKER--*/',()=>worker)
 .replace('/*--APP--*/',()=>`(()=>{\n'use strict';\n${app}\n})();`);
fs.writeFileSync(process.argv[2]||path.join(__dirname,'拾话.html'),page);
