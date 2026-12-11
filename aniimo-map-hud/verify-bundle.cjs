const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {readDirectory,validateIndex}=require('./database');
const root=__dirname;
const index=JSON.parse(fs.readFileSync(path.join(root,'database-version.json'),'utf8'));
validateIndex(index);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const f of index.files){
 const p=path.join(root,f.path), b=fs.readFileSync(p);
 if(b.length===f.bytes && hash(b)===f.sha256) continue;
 if(f.path.endsWith('.json')){
  const normalized=Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
  if(normalized.length===f.bytes && hash(normalized)===f.sha256){fs.writeFileSync(p,normalized);console.log('Restored verified LF:',f.path);continue;}
 }
 throw Error(`Bundle mismatch: ${f.path}; bytes=${b.length}/${f.bytes}; SHA256=${hash(b)}/${f.sha256}`);
}
readDirectory(root,index);
console.log(`Verified ${index.files.length} database files`);
