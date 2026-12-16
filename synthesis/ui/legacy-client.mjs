export function createLegacyClient({demo=false,fetcher=globalThis.fetch}={}){
 const prefix=demo?'/demo/api':'/api';
 async function read(path,body){const res=await fetcher(prefix+path,{credentials:'same-origin',headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},cache:'no-store',...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});if(!res.ok){const error=await Promise.resolve().then(()=>res.json()).catch(()=>null);throw new Error(error?.error||'API '+res.status);}return res.json();}
 function project(id,suffix='',body){if(typeof id!=='string'||!id||id==='.'||id==='..')throw new Error('Invalid project ID');return read('/projects/'+encodeURIComponent(id)+suffix,body);}
 return {recommend:(id,body)=>project(id,'/recommend',body),createMeeting:(id,body)=>project(id,'/meetings',body),ics:(id,mid)=>prefix+'/projects/'+encodeURIComponent(id)+'/meetings/'+encodeURIComponent(mid)+'/calendar.ics',me:()=>read('/me'),project:id=>project(id),tasks:id=>project(id,'/tasks'),meetings:id=>project(id,'/meetings'),schedules:id=>project(id,'/schedules'),notifications:id=>project(id,'/notifications')};
}
