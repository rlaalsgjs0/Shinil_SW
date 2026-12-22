import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';

test('dependency HTTP lifecycle enforces project scope, permissions and cycles', async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try {
  const owner=await request('/projects','POST',{name:'Dependencies',nickname:'Owner'});
  assert.equal(owner.status,201);
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'Member'});
  assert.equal(member.status,201);
  const other=await request('/projects','POST',{name:'Other',nickname:'Owner'});
  const path='/projects/'+owner.data.projectId+'/tasks';
  async function create(url,session,title,extra={}){
   const response=await request(url,'POST',{title,...extra},session.cookie);
   assert.equal(response.status,201);
   return response.data.id;
  }
  const a=await create(path,owner,'A');
  const b=await create(path,owner,'B');
  const child=await create(path,owner,'Child',{parent_id:a});
  const foreign=await create('/projects/'+other.data.projectId+'/tasks',other,'Foreign');
  const edge=(method,task_id,predecessor_id,session=owner)=>request(path+'/dependencies',method,{task_id,predecessor_id},session.cookie);
  assert.equal((await edge('POST',b,a,member)).status,403);
  assert.equal((await edge('POST',b,foreign)).status,404);
  assert.equal((await edge('POST',b,b)).status,400);
  assert.equal((await edge('POST',child,a)).status,409);
  assert.equal((await edge('POST',b,a)).status,200);
  assert.equal((await edge('POST',b,a)).status,200);
  assert.equal((await edge('POST',a,b)).status,409);
  const read=async()=>{
   const response=await request(path,'GET',undefined,owner.cookie);
   assert.equal(response.status,200);
   return response.data;
  };
  let bundle=await read();
  assert.deepEqual(bundle.dependencies,[{task_id:b,predecessor_id:a}]);
  assert.ok(bundle.tasks.find(t=>t.id===b).blocked_by.includes(a));
  assert.equal((await edge('DELETE',b,a,member)).status,403);
  assert.equal((await edge('DELETE',b,a)).status,200);
  bundle=await read();
  assert.deepEqual(bundle.dependencies,[]);
  assert.deepEqual(bundle.tasks.find(t=>t.id===b).blocked_by,[]);
  assert.equal((await edge('POST',b,a)).status,200);
  const version=bundle.tasks.find(t=>t.id===a).version;
  assert.equal((await request(path+'/'+a,'DELETE',{version,confirm_descendants:true},owner.cookie)).status,200);
  assert.deepEqual((await read()).dependencies,[]);
 } finally {await close();db.close();}
});
