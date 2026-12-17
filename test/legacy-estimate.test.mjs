import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';

test('기존 과제·역할 편집에서 예상 시간을 지우면 미입력 상태로 저장된다', async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try {
  const created=await request('/projects','POST',{name:'구버전 검증',nickname:'방장'});
  assert.equal(created.status,201);
  const root='/projects/'+created.data.projectId,session=created.cookie;
  const call=(path,method='GET',body)=>request(root+path,method,body,session);
  const task=await call('/tasks','POST',{title:'검증 과제',estimate:2});
  assert.equal(task.status,201);
  const role=await call('/roles','POST',{task_id:task.data.id,description:'검증 역할',estimate:3});
  assert.equal(role.status,201);
  const taskPath='/tasks/'+task.data.id,rolePath='/roles/'+role.data.id;
  assert.equal((await call(taskPath,'PATCH',{version:1,title:'수정'})).status,200);
  assert.equal((await call(rolePath,'PATCH',{version:1,status:'doing'})).status,200);
  let bundle=(await call('/tasks')).data;
  assert.equal(bundle.tasks[0].estimate,2);
  assert.equal(bundle.roles[0].estimate,3);
  assert.equal((await call(taskPath,'PATCH',{version:2,estimate:null})).status,200);
  assert.equal((await call(rolePath,'PATCH',{version:2,estimate:null})).status,200);
  bundle=(await call('/tasks')).data;
  assert.equal(bundle.tasks[0].estimate,null);
  assert.equal(bundle.roles[0].estimate,null);
  assert.equal((await call(taskPath,'PATCH',{version:3,estimate:0})).status,200);
  assert.equal((await call(rolePath,'PATCH',{version:3,estimate:0})).status,200);
  bundle=(await call('/tasks')).data;
  assert.equal(bundle.tasks[0].estimate,0);
  assert.equal(bundle.roles[0].estimate,0);
  assert.equal((await call(rolePath,'DELETE',{version:4})).status,200);
  assert.equal((await call(taskPath,'DELETE',{version:4})).status,200);
  bundle=(await call('/tasks')).data;
  assert.equal(bundle.tasks.length,0);
  assert.equal(bundle.roles.length,0);
 } finally {await close();db.close();}
});
