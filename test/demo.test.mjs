import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../db.mjs';
import { startTestApp } from './support/http.mjs';

test('시연은 브라우저별로 실제 기능에서 쓸 모의 데이터를 만들고 별도 DB에 보관한다',async()=>{
 const db=openDb(':memory:');
 const app=await startTestApp(db,{requireBetaCode:true,betaCode:''});
 async function demo(path,{method='GET',data,cookie}={}){
  const response=await fetch(app.base+'/demo/api'+path,{
   method,headers:{...(cookie?{cookie}:{}),...(data?{'content-type':'application/json'}:{})},
   ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
  const first=await demo('/start',{method:'POST',data:{}});
  const second=await demo('/start',{method:'POST',data:{}});
  assert.equal(first.status,200);
  assert.equal(second.status,200);
  const {data:me}=await demo('/me',{cookie:first.cookie});
  const {data:other}=await demo('/me',{cookie:second.cookie});
  assert.notEqual(me.project_id,other.project_id);
  const project='/projects/'+me.project_id;
  assert.equal((await demo(project,{cookie:second.cookie})).status,403);
  assert.equal((await app.request(project,'GET',undefined,first.cookie)).status,401);
  assert.equal((await app.request('/me','GET',undefined,first.cookie)).data,null);
  const tasks=await demo(project+'/tasks',{cookie:first.cookie});
  assert.equal(tasks.data.tasks.length,4);
  const role=tasks.data.roles[0];
  assert.equal((await demo(project+'/roles/'+role.id,{cookie:first.cookie,method:'PATCH',data:{status:'blocked',version:role.version}})).status,200);
  const meetings=await demo(project+'/meetings',{cookie:first.cookie});
  assert.equal(meetings.data[0].attendees.length,4);
  const repeat=await demo('/start',{method:'POST',data:{},cookie:first.cookie});
  assert.equal(repeat.cookie,undefined);
  const reset=await demo('/start',{method:'POST',data:{reset:true},cookie:first.cookie});
  assert.notEqual(reset.cookie,first.cookie);
  assert.equal((await demo('/me',{cookie:first.cookie})).data,null);
  assert.equal((await demo('/me',{cookie:second.cookie})).data.id,other.id);
  assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n,0);
 }finally{await app.close();db.close();}
});
