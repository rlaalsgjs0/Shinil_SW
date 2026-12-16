export function createLegacyClient({demo=false,fetcher=globalThis.fetch}={}){
 const prefix=demo?'/demo/api':'/api';
 async function read(path){const res=await fetcher(prefix+path,{credentials:'same-origin',headers:{Accept:'application/json'},cache:'no-store'});if(!res.ok)throw new Error('API '+res.status);return res.json();}
 function project(id,suffix=''){if(typeof id!=='string'||!id||id==='.'||id==='..')throw new Error('Invalid project ID');return read('/projects/'+encodeURIComponent(id)+suffix);}
 return {me:()=>read('/me'),project:id=>project(id),tasks:id=>project(id,'/tasks'),meetings:id=>project(id,'/meetings'),schedules:id=>project(id,'/schedules'),notifications:id=>project(id,'/notifications')};
}
