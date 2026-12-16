const key=(scope,version)=>'teamtime.dashboard.v'+version+':'+scope;
export function loadLayout(scope){
 try {const raw=localStorage.getItem(key(scope,2))??localStorage.getItem(key(scope,1));const items=JSON.parse(raw??'[]');return Array.isArray(items)?items.filter(x=>x&&typeof x.id==='string'):[];}catch{return [];}
}
export function storeLayout(scope,items){try{localStorage.setItem(key(scope,2),JSON.stringify(items));return true;}catch{return false;}}
export function normalizeLayout(widgets,saved){
 const remaining=new Map(widgets.map(w=>[w.id,w])),result=[];
 for(const item of saved){const w=remaining.get(item.id);if(!w)continue;result.push({...w,hidden:item.hidden===true,size:[1,2,3,4,5,6].includes(item.size)?item.size:w.size,height:Number.isInteger(item.height)?Math.max(1,Math.min(8,item.height)):2});remaining.delete(item.id);}
 return result.concat([...remaining.values()].map(w=>({...w,height:w.height??2})));
}
