'use strict';
const https=require('node:https');
const URL='https://api.github.com/repos/ubereats6/ubereats6.github.io/releases/latest';
function newer(a,b){const parse=v=>/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);const x=parse(a),y=parse(b);if(!x||!y)return false;for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
function latest(){return new Promise((resolve,reject)=>{const req=https.get(URL,{headers:{'User-Agent':'Aniimo-HUD','Accept':'application/vnd.github+json'}},res=>{if(res.statusCode!==200){res.resume();return reject(Error('Release unavailable'));}let s='';res.on('data',b=>{s+=b;if(s.length>1024*1024)res.destroy(Error('Response too large'));});res.on('error',reject);res.on('end',()=>{try{resolve(JSON.parse(s));}catch(e){reject(e);}});});req.setTimeout(8000,()=>req.destroy(Error('Timeout')));req.on('error',reject);});}
async function notify({app,dialog,shell}){try{const r=await latest();if(r.draft||r.prerelease||!newer(r.tag_name,app.getVersion()))return;const result=await dialog.showMessageBox({type:'info',title:'HUD 更新',message:`發現新版 HUD ${r.tag_name}`,detail:'此測試版可開啟官方 GitHub Releases 下載頁面。',buttons:['前往下載','稍後'],defaultId:1,cancelId:1});if(result.response===0)await shell.openExternal('https://github.com/ubereats6/ubereats6.github.io/releases');}catch(e){console.warn('Release check:',e.message);}}
module.exports={notify,newer};
