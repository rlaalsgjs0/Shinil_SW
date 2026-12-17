import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {readBody} from '../server/http.mjs';
import {slotState} from '../public/shared/availability.js';

test('JSON 입력은 모든 UTF-8 바이트 경계에서 원문을 유지한다',async()=>{
 const value={title:'회의자료 📝',description:'팀 타임'};
 const raw=Buffer.from(JSON.stringify(value));
 for(let i=1;i<raw.length;i++){
  const chunks=[raw.subarray(0,i),raw.subarray(i)];
  assert.deepEqual(await readBody({method:'POST',[Symbol.iterator]:()=>chunks.values()}),value);
 }
});

test('역할과 댓글 재시도는 한 번만 저장하고 별도 작업은 허용한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const project=await request('/projects','POST',{name:'재시도',nickname:'방장'});
  const member=(await request('/me','GET',undefined,project.cookie)).data;
  const call=(suffix,method='GET',body)=>request(`/projects/${project.data.projectId}/${suffix}`,method,body,project.cookie);
  const task=(await call('tasks','POST',{title:'과제'})).data.id;
  for(const [resource,body,field] of [
   ['roles',{task_id:task,member_id:member.id,description:'발표',requestId:'role-attempt'},'description'],
   ['comments',{task_id:task,body:'완료했습니다',requestId:'comment-attempt'},'body'],
  ]){
   const first=await call(resource,'POST',body);
   assert.equal(first.status,201);
   assert.deepEqual((await call(resource,'POST',body)).data,first.data);
   assert.equal((await call(resource,'POST',{...body,[field]:'새 입력'})).status,409);
   const rows=resource==='roles'?(await call('tasks')).data.roles:(await call('comments/'+task)).data;
   assert.equal(rows.length,1);
   const separate=await call(resource,'POST',{...body,requestId:body.requestId+'-new'});
   assert.equal(separate.status,201);
   assert.notEqual(separate.data.id,first.data.id);
  }
  db.prepare('INSERT INTO idempotency VALUES (?,?,?,?,?)').run('task:'+member.id,'old',JSON.stringify({id:task}),null,201);
  assert.equal((await call('tasks','POST',{title:'다른 제목',requestId:'old'})).status,409);
  assert.equal((await call('tasks')).data.tasks.length,1);
 }finally{await close();db.close();}
});

test('반복 일정만 복원하고 해당 날짜의 개별 일정은 모두 유지한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const project=await request('/projects','POST',{name:'반복 일정',nickname:'방장'});
  const me=(await request('/me','GET',undefined,project.cookie)).data;
  const call=(suffix,method='GET',body)=>request(`/projects/${project.data.projectId}/${suffix}`,method,body,project.cookie);
  const date='2030-01-07';
  await call('confirmations','POST',{start_date:date,end_date:date});
  await call('schedules','POST',{kind:'weekly',day:1,start_min:540,end_min:600,status:'unavailable'});
  const body={kind:'date',date,start_min:900,end_min:960,status:'unavailable'};
  const first=await call('schedules','POST',body);
  const second=await call('schedules','POST',{...body,start_min:960,end_min:1020});
  const before=(await call('schedules')).data;
  assert.equal(slotState(before,me.id,date,540,570),'available');
  assert.equal((await call('schedules/'+first.data.id,'PATCH',{...body,version:1,preserve_weekly:true})).status,200);
  const after=(await call('schedules')).data;
  assert.equal(slotState(after,me.id,date,540,570),'unavailable');
  assert.equal(after.exceptions.length,0);
  assert.ok(after.schedules.some(s=>s.id===first.data.id));
  assert.ok(after.schedules.some(s=>s.id===second.data.id));
  const invalid=await call('recommend','POST',{selected:[me.id],startDate:date,endDate:date,from:721,to:781});
  assert.equal(invalid.status,400);
 }finally{await close();db.close();}
});
