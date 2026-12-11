(function(root){
 const defaults=[{id:'all',label:'全部'},{id:'normal',label:'一般地宮',hasTide:false},{id:'tidal',label:'潮汐地宮',hasTide:true}];
 function config(raw){if(!Array.isArray(raw)||raw.length>12)return defaults;const seen=new Set(['all']);const out=[defaults[0]];for(const c of raw){if(!c||typeof c.id!=='string'||!/^[a-z0-9-]{1,32}$/.test(c.id)||seen.has(c.id)||typeof c.label!=='string'||!c.label.trim()||c.label.length>32)continue;if(typeof c.hasTide!=='boolean'&&typeof c.mapCategory!=='string')continue;seen.add(c.id);out.push({id:c.id,label:c.label,hasTide:c.hasTide,mapCategory:c.mapCategory});}return out.length>1?out:defaults;}
 function filter(maps,difficulty,id,cfg=defaults){const c=cfg.find(x=>x.id===id)||defaults[0];return maps.filter(m=>m.difficulty===difficulty&&(c.id==='all'||(typeof c.mapCategory==='string'?m.mapCategory===c.mapCategory:Boolean(m.hasTide)===c.hasTide)));}
 const api={defaults,config,filter};if(typeof module==='object')module.exports=api;else root.HudCategories=api;
})(globalThis);
