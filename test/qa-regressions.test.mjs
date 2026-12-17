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

test('과제 생성과 수정에서 시작일이 목표일이나 마감일보다 늦으면 기존 값을 보존한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const project=await request('/projects','POST',{name:'날짜 순서',nickname:'방장'});
  const root=`/projects/${project.data.projectId}/tasks`;
  const call=(path,method='GET',body)=>request(root+path,method,body,project.cookie);
  for(const invalid of [{target_date:'2030-01-03'},{due_date:'2030-01-04'}]){
   assert.equal((await call('','POST',{title:'과제',start_date:'2030-01-10',...invalid})).status,400);
  }
  const valid={title:'과제',start_date:'2030-01-03',target_date:'2030-01-03',due_date:'2030-01-04'};
  const saved=await call('','POST',valid);
  assert.equal(saved.status,201);
  assert.equal((await call('/'+saved.data.id,'PATCH',{version:1,start_date:'2030-01-10'})).status,400);
  const [stored]=(await call('')).data.tasks;
  assert.equal(stored.start_date,valid.start_date);
  assert.equal(stored.version,1);
 }finally{await close();db.close();}
});

test('일정 생성·편집과 회의 확정의 재시도는 같은 내용만 성공 응답을 재사용한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const project=await request('/projects','POST',{name:'저장 응답 재시도',nickname:'방장'});
  const me=(await request('/me','GET',undefined,project.cookie)).data;
  const call=(path,method='GET',body)=>request(`/projects/${project.data.projectId}/${path}`,method,body,project.cookie);
  async function retry(path,method,body,status){
   const first=await call(path,method,body);
   assert.equal(first.status,status);
   assert.deepEqual(await call(path,method,body),first);
   const changed=await call(path,method,{...body,title:'응답 유실 후 바꾼 제목'});
   assert.equal(changed.status,409);
   return first.data;
  }
  const schedule={kind:'weekly',day:1,start_min:720,end_min:780,status:'unavailable',title:'원래 일정'};
  const created=await retry('schedules','POST',{...schedule,requestId:'create-schedule'},201);
  await retry('schedules/'+created.id,'PATCH',{...schedule,version:1,title:'저장한 편집',requestId:'edit-schedule'},200);
  const [record]=(await call('schedules')).data.schedules;
  assert.equal(record.title,'저장한 편집');
  assert.equal(record.version,2);
  const date='2030-01-07';
  await call('confirmations','POST',{start_date:date,end_date:date});
  const meeting={date,startDate:date,endDate:date,start:'09:00',end:'10:00',from:540,to:600,duration:60,
   selected:[me.id],attendees:[me.id],title:'원래 회의',requestId:'create-meeting'};
  await retry('meetings','POST',meeting,201);
  const meetings=(await call('meetings')).data;
  assert.equal(meetings.length,1);
  assert.equal(meetings[0].title,'원래 회의');
  db.prepare('INSERT INTO idempotency VALUES (?,?,?,?,?)').run('schedule:'+me.id,'legacy-schedule',JSON.stringify(created),null,201);
  assert.equal((await call('schedules','POST',{...schedule,requestId:'legacy-schedule'})).status,409);
  assert.equal((await call('schedules')).data.schedules.length,1);
 }finally{await close();db.close();}
});

test('과제 날짜 생략은 값을 보존하고 null 또는 빈 문자열은 해당 날짜를 지운다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const project=await request('/projects','POST',{name:'과제 날짜 초기화',nickname:'방장'});
  const root=`/projects/${project.data.projectId}/tasks`;
  const call=(suffix,method='GET',body)=>request(root+suffix,method,body,project.cookie);
  const dates={start_date:'2030-01-01',target_date:'2030-01-03',due_date:'2030-01-05'};
  const result=await call('','POST',{title:'과제',...dates});
  const tid='/'+result.data.id;
  assert.equal((await call(tid,'PATCH',{version:1,title:'제목만 수정'})).status,200);
  assert.equal((await call('')).data.tasks[0].due_date,dates.due_date);
  assert.equal((await call(tid,'PATCH',{version:2,start_date:null,target_date:'',due_date:null})).status,200);
  const [stored]=(await call('')).data.tasks;
  for(const field of Object.keys(dates))assert.equal(stored[field],null);
 }finally{await close();db.close();}
});
