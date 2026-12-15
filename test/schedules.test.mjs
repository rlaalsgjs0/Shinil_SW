import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {addDays,slotState as intervalState} from '../public/shared/availability.js';
import {recommend} from '../public/shared/meeting-recommendation.js';
const slotState=(data,member,date,start)=>intervalState(data,member,date,start,start+30);

test('여러 요일을 원자적으로 저장·수정하고 다른 세션에서 조회하며 재시도 중복을 방지',async()=>{
 const db=openDb(':memory:'),{base,request,close}=await startTestApp(db);
 try{
  for(const file of ['app.js','calendar.js','view.js','shared/availability.js','features/schedule.js','features/meetings.js','features/tasks.js']){
   const response=await fetch(`${base}/${file}`);
   assert.equal(response.status,200,file);
   assert.match(response.headers.get('content-type'),/javascript/);
  }
  assert.equal((await fetch(base+'/server/auth.mjs')).status,404);
  const owner=await request('/projects','POST',{name:'시간표 검증',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const path=`/projects/${owner.data.projectId}/schedules`;
  const memberId=(await request('/me','GET',undefined,member.cookie)).data.id;
  const body={kind:'weekly',days:[1,3,5],start_min:570,end_min:660,status:'unavailable',title:'수업',requestId:'multi-create'};
  const result=await request(path,'POST',body,member.cookie);assert.equal(result.status,201);assert.equal(result.data.ids.length,3);
  assert.deepEqual((await request(path,'POST',body,member.cookie)).data.ids,result.data.ids);
  let data=(await request(path,'GET',undefined,owner.cookie)).data;
  assert.deepEqual(data.schedules.map(x=>x.day),[1,3,5]);assert.equal(data.schedules.length,3);
  assert.equal(data.schedules.every(x=>x.title===''),true);
  for(const date of ['2026-10-12','2026-10-14','2026-10-16'])assert.equal(slotState(data,memberId,date,570),'unavailable');
  assert.equal(slotState(data,memberId,'2026-10-13',570),'unknown');
  for(const days of [[],[1,9],[null],[true],[''],[1,2,3,4,5,6,0,1]])assert.equal((await request(path,'POST',{...body,days,requestId:undefined},member.cookie)).status,400);
  assert.equal((await request(path,'GET',undefined,member.cookie)).data.schedules.length,3);
  const edit={...body,days:[1,2],status:'available',version:1,requestId:'multi-edit'};
  assert.equal((await request(path+'/'+result.data.id,'PATCH',edit,owner.cookie)).status,403);
  const edited=await request(path+'/'+result.data.id,'PATCH',edit,member.cookie);assert.equal(edited.status,200);assert.equal(edited.data.ids.length,2);
  assert.deepEqual((await request(path+'/'+result.data.id,'PATCH',edit,member.cookie)).data.ids,edited.data.ids);
  assert.equal((await request(path+'/'+result.data.id,'PATCH',{...edit,requestId:'stale-edit'},member.cookie)).status,409);
  data=(await request(path,'GET',undefined,owner.cookie)).data;assert.equal(data.schedules.length,4);
  assert.equal(slotState(data,memberId,'2026-10-12',570),'available');assert.equal(slotState(data,memberId,'2026-10-13',570),'available');
  const sleep=await request(path,'POST',{kind:'sleep',days:[0,6],start_min:1380,end_min:1860,title:'취침'},member.cookie);assert.equal(sleep.status,201);
  data=(await request(path,'GET',undefined,owner.cookie)).data;
  assert.equal(slotState(data,memberId,'2026-10-12',0),'unavailable');
  // A move to a different weekday updates the existing row rather than leaving a copy on its old day.
  const moved=await request(path+'/'+edited.data.ids[1],'PATCH',{days:[4],version:1},member.cookie);assert.equal(moved.status,200);
  data=(await request(path,'GET',undefined,owner.cookie)).data;
  assert.equal(slotState(data,memberId,'2026-10-13',570),'unknown');assert.equal(slotState(data,memberId,'2026-10-15',570),'available');
 }finally{await close();db.close()}
});

test('날짜 예외와 해당 날짜의 본인 일정을 함께 삭제하고 실패 시 모두 복원한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'날짜 예외 삭제',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const project=`/projects/${owner.data.projectId}`;
  const schedules=`${project}/schedules`;
  const date='2026-10-12',otherDate=addDays(date,1);
  const exception=`${project}/exceptions/${date}`;
  const body={kind:'date',date,start_min:540,end_min:600,status:'unavailable'};
  const mine=await request(schedules,'POST',body,member.cookie);
  const second=await request(schedules,'POST',{...body,start_min:600,end_min:660},member.cookie);
  const theirSchedule=await request(schedules,'POST',body,owner.cookie);
  const anotherDay=await request(schedules,'POST',{...body,date:otherDate},member.cookie);
  for(const result of [mine,second,theirSchedule,anotherDay])assert.equal(result.status,201);
  const memberId=(await request('/me','GET',undefined,member.cookie)).data.id;
  const getSchedules=async()=>(await request(schedules,'GET',undefined,member.cookie)).data;
  const before=await getSchedules();
  assert.ok(before.exceptions.some(e=>e.member_id===memberId&&e.date===date));

  db.exec(`CREATE TEMP TRIGGER fail_schedule_delete BEFORE DELETE ON schedules
   BEGIN SELECT RAISE(ABORT,'test schedule deletion failure'); END;`);
  assert.equal((await request(exception,'DELETE',{},member.cookie)).status,500);
  assert.deepEqual(await getSchedules(),before);
  db.exec('DROP TRIGGER fail_schedule_delete');

  assert.equal((await request(exception,'DELETE',{},member.cookie)).status,200);
  const after=await getSchedules();
  assert.deepEqual(after.exceptions,before.exceptions.filter(e=>e.member_id!==memberId||e.date!==date));
  assert.deepEqual(after.schedules,before.schedules.filter(s=>s.id!==mine.data.id&&s.id!==second.data.id));
  assert.equal((await request(exception,'DELETE',{},member.cookie)).status,200);
  assert.deepEqual(await getSchedules(),after);
 }finally{await close();db.close()}
});

test('일괄 삭제는 본인 일정의 최신 버전만 전부 삭제하고 오류 시 일부도 삭제하지 않는다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'일괄 삭제 검증',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const path=`/projects/${owner.data.projectId}/schedules`;
  const recurring={kind:'weekly',days:[1,3,5],start_min:540,end_min:600,status:'unavailable',title:'수업'};
  const created=await request(path,'POST',recurring,member.cookie);
  const foreign=await request(path,'POST',{...recurring,days:[1]},owner.cookie);
  const items=created.data.ids.map(id=>({id,version:1}));
  const rows=()=>request(path,'GET',undefined,owner.cookie);
  const count=async()=> (await rows()).data.schedules.length;
  assert.equal((await request(path+'/bulk-delete','POST',{items},'')).status,401);
  assert.equal((await request(path+'/bulk-delete','POST',{items:[items[0],{id:foreign.data.id,version:1}]},member.cookie)).status,403);
  assert.equal(await count(),4);
  for(const invalid of [[],[items[0],items[0]],[{id:items[0].id,version:'1'}],[null]]){
   assert.equal((await request(path+'/bulk-delete','POST',{items:invalid},member.cookie)).status,400);
   assert.equal(await count(),4);
  }
  assert.equal((await request(path+'/'+items[1].id,'PATCH',{title:'수정된 수업',version:1},member.cookie)).status,200);
  assert.equal((await request(path+'/bulk-delete','POST',{items},member.cookie)).status,409);
  assert.equal(await count(),4);
  assert.equal((await request(path+'/bulk-delete','POST',{items:[items[0],{id:'missing',version:1}]},member.cookie)).status,409);
  assert.equal(await count(),4);
  const otherProject=await request('/projects','POST',{name:'별도 프로젝트',nickname:'별도 방장'});
  assert.equal((await request(`/projects/${otherProject.data.projectId}/schedules/bulk-delete`,'POST',{items},member.cookie)).status,403);
  items[1].version=2;
  const body={items,requestId:'bulk-delete-a'};
  const deleted=await request(path+'/bulk-delete','POST',body,member.cookie);assert.equal(deleted.status,200);assert.equal(deleted.data.deleted,3);
  assert.equal(await count(),1);
  assert.deepEqual((await request(path+'/bulk-delete','POST',body,member.cookie)).data,deleted.data);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit WHERE entity='schedule' AND action='deleted'").get().n,3);
  // Removing a date entry preserves its exception day and availability confirmation.
  const dated=await request(path,'POST',{kind:'date',date:'2026-10-12',start_min:1380,end_min:1860,status:'unavailable'},member.cookie);
  await request(`/projects/${owner.data.projectId}/confirmations`,'POST',{start_date:'2026-10-12',end_date:'2026-10-12'},member.cookie);
  const before=(await rows()).data;
  const removedDate=await request(path+'/bulk-delete','POST',{items:[{id:dated.data.id,version:1}]},member.cookie);assert.equal(removedDate.status,200);
  const after=(await rows()).data;
  assert.deepEqual(after.exceptions,before.exceptions);assert.deepEqual(after.confirmations,before.confirmations);assert.equal(after.meetings.length,before.meetings.length);
  assert.equal(after.schedules.length,1);assert.equal(after.schedules[0].id,foreign.data.id);
 }finally{await close();db.close()}
});

test('방장이 요청한 회의 기간에만 제출 현황을 계산하고 미제출 조원에게 한 번만 알린다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'다음 회의',nickname:'방장'});
  const join=nickname=>request('/join','POST',{code:owner.data.inviteCode,nickname});
  const completed=await join('사전 제출'),pending=await join('미제출');
  const path=`/projects/${owner.data.projectId}`;
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});
  const start=addDays(today,7),end=addDays(start,8);
  const period={start_date:start,end_date:end};
  assert.equal((await request(path,'GET',undefined,pending.cookie)).data.availability_request,null);
  assert.equal((await request(path+'/availability/remind','POST',period,pending.cookie)).status,403);
  assert.equal((await request(path+'/availability/remind','POST',{...period,end_date:addDays(start,61)},owner.cookie)).status,400);

  const confirm=(body,cookie)=>request(path+'/confirmations','POST',body,cookie);
  await confirm({start_date:start,end_date:addDays(start,4)},completed.cookie);
  await confirm({start_date:addDays(start,5),end_date:end},completed.cookie);
  await confirm({start_date:today,end_date:addDays(today,6)},pending.cookie);

  assert.deepEqual((await request(path+'/availability/remind','POST',period,owner.cookie)).data,{count:1});
  assert.deepEqual((await request(path,'GET',undefined,pending.cookie)).data.availability_request,period);
  assert.deepEqual((await request(path+'/availability/remind','POST',period,owner.cookie)).data,{count:0});
  assert.equal((await request(path+'/notifications','GET',undefined,completed.cookie)).data.length,0);
  const notices=(await request(path+'/notifications','GET',undefined,pending.cookie)).data;
  assert.equal(notices.length,1);
  assert.ok(notices[0].body.includes(`${start} ~ ${end}`));

  assert.equal((await confirm(period,pending.cookie)).status,201);
  assert.deepEqual((await request(path+'/availability/remind','POST',{},owner.cookie)).data,{count:0});
  const selected=[];
  for(const cookie of [completed.cookie,pending.cookie])selected.push((await request('/me','GET',undefined,cookie)).data.id);
  const results=await request(path+'/recommend','POST',{selected,startDate:start,endDate:end,weekends:true},owner.cookie);
  assert.equal(results.status,200);
  assert.ok(results.data.items.length>0);
  assert.ok(results.data.items.every(item=>item.date>=start&&item.date<=end&&item.attending.length===2));

  const updated={start_date:addDays(end,1),end_date:addDays(end,2)};
  assert.deepEqual((await request(path+'/availability/remind','POST',updated,owner.cookie)).data,{count:2});
  assert.deepEqual((await request(path,'GET',undefined,pending.cookie)).data.availability_request,updated);
 }finally{await close();db.close()}
});

test('겹친 제출 중 선택한 날짜만 취소하고 일정·확정 회의·다른 멤버 제출을 보존한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'제출 수정',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const path=`/projects/${owner.data.projectId}`;
  const ownerId=(await request('/me','GET',undefined,owner.cookie)).data.id;
  const memberId=(await request('/me','GET',undefined,member.cookie)).data.id;
  const first='2026-12-13',start='2026-12-15',end='2026-12-16',last='2026-12-18';
  const period=(start_date,end_date)=>({start_date,end_date});
  const submit=(from,to,cookie)=>request(path+'/confirmations','POST',period(from,to),cookie);
  await submit(first,last,owner.cookie);
  await submit(first,'2026-12-17',member.cookie);
  await submit(start,last,member.cookie);
  const registered=await request(path+'/schedules','POST',{
   kind:'date',date:start,start_min:780,end_min:840,status:'unavailable',preserve_weekly:true,
  },member.cookie);
  assert.equal(registered.status,201);
  const query={selected:[ownerId,memberId],startDate:start,endDate:start,from:540,to:660,duration:60,mode:'all'};
  const confirmed=await request(path+'/meetings','POST',{
   ...query,title:'회의',date:start,start:'09:00',end:'10:00',attendees:[ownerId,memberId],
  },owner.cookie);
  assert.equal(confirmed.status,201);

  const payload={...period(start,end),requestId:'cancel-middle'};
  assert.equal((await request(path+'/confirmations','DELETE',period(end,start),member.cookie)).status,400);
  assert.equal((await request(path+'/confirmations','DELETE',payload)).status,401);
  const cancelled=await request(path+'/confirmations','DELETE',payload,member.cookie);
  assert.deepEqual(cancelled.data,{cancelled_days:2});
  const snapshot=(await request(path+'/schedules','GET',undefined,owner.cookie)).data;
  for(const date of [first,'2026-12-14','2026-12-17',last]){
   assert.equal(slotState(snapshot,memberId,date,600),'available',date);
  }
  for(const date of [start,end]){
   assert.equal(slotState(snapshot,memberId,date,600),'unknown',date);
   assert.equal(slotState(snapshot,ownerId,date,600),'available',date);
  }
  assert.equal(slotState(snapshot,memberId,start,540),'unavailable');
  assert.equal(slotState(snapshot,memberId,start,780),'unavailable');
  assert.equal(snapshot.meetings.find(item=>item.id===confirmed.data.id).status,'confirmed');
  assert.ok(snapshot.schedules.some(item=>item.id===registered.data.id));
  assert.deepEqual((await request(path+'/recommend','POST',query,owner.cookie)).data.items,[]);

  await submit(start,end,member.cookie);
  assert.deepEqual((await request(path+'/confirmations','DELETE',payload,member.cookie)).data,cancelled.data);
  assert.ok((await request(path+'/recommend','POST',query,owner.cookie)).data.items.some(item=>item.start==='10:00'));

  const whole={...period(first,last),requestId:'cancel-all'};
  assert.deepEqual((await request(path+'/confirmations','DELETE',whole,member.cookie)).data,{cancelled_days:6});
  assert.deepEqual((await request(path+'/confirmations','DELETE',period(first,last),member.cookie)).data,{cancelled_days:0});
  const final=(await request(path+'/schedules','GET',undefined,owner.cookie)).data;
  assert.ok(final.confirmations.every(entry=>entry.member_id!==memberId));
  assert.equal(final.confirmations.filter(entry=>entry.member_id===ownerId).length,1);
 }finally{await close();db.close()}
});

test('기간 조회는 자정 경계와 기존 추천 결과를 보존하고 개인 일정 관리에는 전체 본인 일정을 포함한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'기간 조회',nickname:'방장'});
  const teammate=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const projectId=owner.data.projectId;
  const root=`/projects/${projectId}`,path=root+'/schedules';
  const ownerId=(await request('/me','GET',undefined,owner.cookie)).data.id;
  const teammateId=(await request('/me','GET',undefined,teammate.cookie)).data.id;
  const start='2026-12-14',end=addDays(start,1),previous=addDays(start,-1);
  async function add(session,body){
   const response=await request(path,'POST',body,session.cookie);
   assert.equal(response.status,201);
   return response.data.id;
  }
  const dated={kind:'date',date:previous,start_min:1380,end_min:1500,status:'unavailable'};
  const overnight=await add(teammate,dated);
  const irrelevantPrevious=await add(teammate,{...dated,start_min:660,end_min:720,preserve_weekly:true});
  const remote=await add(teammate,{...dated,date:'2026-03-01'});
  const ownRemote=await add(owner,{...dated,date:'2026-03-01'});
  const recurring=await add(teammate,{kind:'weekly',day:0,start_min:1380,end_min:1560,status:'unavailable'});
  for(const session of [owner,teammate]){
   assert.equal((await request(root+'/confirmations','POST',{start_date:previous,end_date:end},session.cookie)).status,201);
  }
  const insertMeeting=db.prepare('INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?)');
  const insertAttendee=db.prepare('INSERT INTO meeting_attendees VALUES (?,?)');
  for(const [id,from,to] of [
   ['past',previous+'T21:00:00',start+'T00:00:00'],
   ['crossing',previous+'T23:30:00',start+'T00:30:00'],
   ['future',addDays(end,1)+'T09:00:00',addDays(end,1)+'T10:00:00'],
  ]){
   insertMeeting.run(id,projectId,id,'',from,to,'confirmed',1,ownerId,'today');
   insertAttendee.run(id,ownerId);
  }
  const query=`?start_date=${start}&end_date=${end}`;
  const full=(await request(path,'GET',undefined,owner.cookie)).data;
  const scoped=(await request(path+query,'GET',undefined,owner.cookie)).data;
  assert.deepEqual(scoped.schedules.map(s=>s.id),[overnight,recurring]);
  assert.deepEqual(scoped.meetings.map(m=>m.id),['crossing']);
  assert.ok(scoped.exceptions.some(e=>e.member_id===teammateId&&e.date===previous));
  assert.ok(full.schedules.some(s=>s.id===remote));
  assert.ok(full.schedules.some(s=>s.id===irrelevantPrevious));
  const mine=(await request(path+query+'&include_own=1','GET',undefined,owner.cookie)).data;
  assert.ok(mine.schedules.some(s=>s.id===ownRemote));
  assert.equal(mine.schedules.some(s=>s.id===remote),false);
  for(const id of [ownerId,teammateId]){
   for(const date of [start,end]){
    for(let time=0;time<1440;time+=30){
     assert.equal(slotState(scoped,id,date,time),slotState(full,id,date,time));
    }
   }
  }
  const options={startDate:start,endDate:end,selected:[ownerId,teammateId],required:[],duration:30,from:0,to:180,topN:6,mode:'all',weekends:true};
  const result=await request(root+'/recommend','POST',options,owner.cookie);
  assert.equal(result.status,200);
  assert.deepEqual(result.data.items,recommend(full,options.selected,options));
  const compare=await request(path+query+`&recommend_start=${start}&recommend_end=${end}`,'GET',undefined,owner.cookie);
  assert.equal(compare.data.recommendRevision,result.data.revision);
  assert.equal((await request(path+`?start_date=${start}`,'GET',undefined,owner.cookie)).status,400);
 }finally{await close();db.close()}
});
