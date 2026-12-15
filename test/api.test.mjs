import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {createRequestId} from '../public/view.js';

test('두 세션의 협업, 권한, 충돌, 회의 재검사',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const projectBody={name:'팀 A',nickname:'방장',requestId:createRequestId()};
  const created=await request('/projects','POST',projectBody);assert.equal(created.status,201);const owner=created.cookie,p=created.data.projectId;
  const repeated=await request('/projects','POST',projectBody);assert.equal(repeated.data.projectId,p);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM idempotency WHERE scope='create'").get().n,0);
  const invite=await request('/invite/preview','POST',{code:created.data.inviteCode});
  assert.deepEqual(invite.data,{name:'팀 A',alreadyMember:false});
  assert.equal((await request('/invite/preview','POST',{code:'invalid'})).status,404);
  assert.equal((await request('/invite/preview','POST',{code:created.data.inviteCode},owner)).data.alreadyMember,true);
  const join=await request('/join','POST',{code:created.data.inviteCode,nickname:'조원'});assert.equal(join.status,201);const member=join.cookie;
  assert.equal((await request('/join','POST',{code:created.data.inviteCode,nickname:'조원'})).status,409);
  assert.equal((await request('/recover','POST',{code:'조원'})).status,404);
  const recovered=await request('/recover','POST',{code:join.data.recoveryCode});assert.equal(recovered.status,200);assert.notEqual(recovered.data.recoveryCode,join.data.recoveryCode);
  assert.equal((await request('/recover','POST',{code:join.data.recoveryCode})).status,404);
  const activeMember=recovered.cookie;
  assert.equal((await request(`/projects/${p}`,'GET',undefined,member)).status,401);
  const other=await request('/projects','POST',{name:'팀 B',nickname:'방장'});assert.equal((await request(`/projects/${other.data.projectId}`,'GET',undefined,activeMember)).status,403);
  const projectResponse=(await request(`/projects/${p}`,'GET',undefined,owner)).data;assert.equal('recovery_hash' in projectResponse.member,false);assert.equal('invite_hash' in projectResponse,false);const members=projectResponse.members,ownerId=members.find(x=>x.role==='owner').id,memberId=members.find(x=>x.role==='member').id;
  const dates={start_date:'2026-10-13',end_date:'2026-10-13'};
  const submitted=await request(`/projects/${p}/confirmations`,'POST',dates,owner);
  assert.equal(submitted.status,201);
  assert.equal((await request(`/projects/${p}/confirmations`,'POST',dates,owner)).data.id,submitted.data.id);
  const sched={kind:'weekly',day:1,start_min:540,end_min:660,status:'available',title:'비밀 수업'};
  const s=await request(`/projects/${p}/schedules`,'POST',sched,activeMember);assert.equal(s.status,201);
  const visible=(await request(`/projects/${p}/schedules`,'GET',undefined,owner)).data;assert.equal(visible.schedules.find(x=>x.id===s.data.id).title,'');
  assert.equal((await request(`/projects/${p}/schedules/${s.data.id}`,'PATCH',{...sched,version:1,title:'변경'},owner)).status,403);
  assert.equal((await request(`/projects/${p}/schedules/${s.data.id}`,'PATCH',{...sched,version:1,title:'변경'},activeMember)).status,200);
  assert.equal((await request(`/projects/${p}/schedules/${s.data.id}`,'PATCH',{...sched,version:1,title:'구버전'},activeMember)).status,409);
  const task=await request(`/projects/${p}/tasks`,'POST',{title:'조사',target_date:'2026-10-15',due_date:'2026-10-14'},activeMember);assert.equal(task.status,400);
  const good=await request(`/projects/${p}/tasks`,'POST',{title:'조사',target_date:'2026-10-14',due_date:'2026-10-15',requestId:'task-a'},activeMember);assert.equal(good.status,201);assert.equal((await request(`/projects/${p}/tasks`,'POST',{title:'조사',requestId:'task-a'},activeMember)).data.id,good.data.id);
  assert.equal((await request(`/projects/${p}/tasks`,'POST',{title:'대표 지정 시도',lead_id:ownerId},activeMember)).status,403);
  const ownerTask=await request(`/projects/${p}/tasks`,'POST',{title:'방장 과제'},owner);assert.equal(ownerTask.status,201);
  assert.equal((await request(`/projects/${p}/tasks`,'POST',{title:'무단 하위',parent_id:ownerTask.data.id},activeMember)).status,403);
  assert.equal((await request(`/projects/${p}/tasks/${good.data.id}`,'PATCH',{version:1,title:'조사',lead_id:ownerId},owner)).status,200);
  assert.equal((await request(`/projects/${p}/tasks/${good.data.id}`,'PATCH',{version:2,title:'조사 수정'},activeMember)).status,200);
  const role=await request(`/projects/${p}/roles`,'POST',{task_id:good.data.id,member_id:memberId,description:'자료 조사',estimate:2},owner);assert.equal(role.status,201);
  const secondRole=await request(`/projects/${p}/roles`,'POST',{task_id:good.data.id,member_id:ownerId,description:'정리',estimate:1},owner);assert.equal(secondRole.status,201);
  assert.equal((await request(`/projects/${p}/roles/${role.data.id}`,'PATCH',{version:1,status:'doing'},activeMember)).status,200);
  assert.equal((await request(`/projects/${p}/roles/${role.data.id}`,'PATCH',{version:2,member_id:ownerId},activeMember)).status,403);
  const roleBundle=(await request(`/projects/${p}/tasks`,'GET',undefined,owner)).data;assert.equal(roleBundle.roles.length,2);assert.equal(roleBundle.roles.find(x=>x.id===secondRole.data.id).status,'todo');assert.equal(roleBundle.tasks.find(x=>x.id===good.data.id).status,'doing');
  assert.equal((await request(`/projects/${p}/roles/${role.data.id}`,'PATCH',{version:1,status:'done'},owner)).status,409);
  await request(`/projects/${p}/schedules`,'POST',{kind:'weekly',day:1,start_min:540,end_min:660,status:'available'},owner);
  const options={selected:[ownerId,memberId],required:[],startDate:'2026-10-12',endDate:'2026-10-12',duration:60,from:540,to:660,mode:'all',topN:5};
  const schedulesPath=`/projects/${p}/schedules`;
  const recommendationSnapshot=`${schedulesPath}?recommend_start=${options.startDate}&recommend_end=${options.endDate}`;
  const rec=await request(`/projects/${p}/recommend`,'POST',options,owner);assert.equal(rec.data.items.length,2);
  assert.equal(rec.data.revision,(await request(recommendationSnapshot,'GET',undefined,owner)).data.recommendRevision);
  const blocked=await request(`/projects/${p}/schedules`,'POST',{kind:'date',date:'2026-10-12',start_min:570,end_min:600,status:'unavailable'},activeMember);assert.equal(blocked.status,201);
  assert.notEqual(rec.data.revision,(await request(recommendationSnapshot,'GET',undefined,owner)).data.recommendRevision);
  const meeting=await request(`/projects/${p}/meetings`,'POST',{...options,date:'2026-10-12',start:'09:00',end:'10:00',attendees:[ownerId,memberId],title:'회의'},owner);assert.equal(meeting.status,409);
  assert.equal((await request(`/projects/${p}/schedules/${blocked.data.id}`,'DELETE',{version:1},activeMember)).status,200);
  assert.equal((await request(`/projects/${p}/exceptions/2026-10-12`,'DELETE',{},activeMember)).status,200);
  const overlay=await request(`/projects/${p}/schedules`,'POST',{
   kind:'date',date:'2026-10-12',start_min:660,end_min:690,status:'unavailable',preserve_weekly:true
  },activeMember);
  const withOverlay=(await request(`/projects/${p}/schedules`,'GET',undefined,owner)).data;
  assert.equal(withOverlay.exceptions.length,0);
  assert.equal(withOverlay.schedules.some(x=>x.id===overlay.data.id),true);
  assert.equal((await request(`/projects/${p}/recommend`,'POST',options,owner)).data.items.length,2);
  const required={...options,required:[memberId],date:'2026-10-12',start:'09:00',end:'10:00',attendees:[ownerId],title:'회의'};
  assert.equal((await request(`/projects/${p}/meetings`,'POST',required,owner)).status,400);
  const meetingBody={...options,date:'2026-10-12',start:'09:00',end:'10:00',attendees:[ownerId,memberId],title:'회의',requestId:'meeting-a'};
  const confirmed=await request(`/projects/${p}/meetings`,'POST',meetingBody,owner);assert.equal(confirmed.status,201);
  assert.equal((await request(`/projects/${p}/meetings`,'POST',meetingBody,owner)).data.id,confirmed.data.id);
  const notificationsPath=`/projects/${p}/notifications`;
  const eventKey=`meeting:${confirmed.data.id}:confirmed`;
  const ownerNotice=(await request(notificationsPath,'GET',undefined,owner)).data.find(n=>n.event_key===eventKey);
  const memberNotice=(await request(notificationsPath,'GET',undefined,activeMember)).data.find(n=>n.event_key===eventKey);
  assert.equal(memberNotice.read_at,null);
  assert.equal((await request(`${notificationsPath}/${memberNotice.id}/read`,'POST',{},activeMember)).status,200);
  const updatedNotice=(await request(notificationsPath,'GET',undefined,activeMember)).data.find(n=>n.id===memberNotice.id);
  assert.ok(Number.isFinite(Date.parse(updatedNotice.read_at)));
  const otherNotice=(await request(notificationsPath,'GET',undefined,owner)).data.find(n=>n.id===ownerNotice.id);
  assert.equal(otherNotice.read_at,null);
  const afterMeeting=await request(`/projects/${p}/recommend`,'POST',options,owner);assert.equal(afterMeeting.data.items.some(x=>x.start==='09:00'),false);
  assert.notEqual(afterMeeting.data.revision,withOverlay.revision);
  const changed=await request(`/projects/${p}/meetings/${confirmed.data.id}`,'PATCH',{version:1,title:'변경 회의',date:'2026-10-12',start:'10:00',end:'11:00',attendees:[ownerId,memberId]},owner);assert.equal(changed.status,200);
  assert.equal((await request(`/projects/${p}/meetings/${confirmed.data.id}`,'PATCH',{version:2,cancel:true},activeMember)).status,403);
  assert.equal((await request(`/projects/${p}/meetings/${confirmed.data.id}`,'PATCH',{version:2,cancel:true},owner)).status,200);
  assert.equal((await request(schedulesPath,'GET',undefined,owner)).data.revision,withOverlay.revision);
  const tasksPath=`/projects/${p}/tasks`;
  const child=await request(tasksPath,'POST',{title:'조원 하위 과제',parent_id:good.data.id,move_roles:true},activeMember);
  assert.equal(child.status,201);
  const grandchild=await request(tasksPath,'POST',{title:'방장 하위 과제',parent_id:child.data.id,move_roles:true},owner);
  assert.equal(grandchild.status,201);
  const memberTasks=(await request(tasksPath,'GET',undefined,activeMember)).data.tasks;
  const ownerTasks=(await request(tasksPath,'GET',undefined,owner)).data.tasks;
  assert.equal(memberTasks.find(t=>t.id===good.data.id).can_manage,true);
  assert.equal(memberTasks.find(t=>t.id===good.data.id).can_delete,false);
  assert.equal(memberTasks.find(t=>t.id===grandchild.data.id).can_manage,false);
  assert.equal(ownerTasks.find(t=>t.id===good.data.id).can_delete,true);
  assert.equal((await request(`${tasksPath}/${good.data.id}`,'DELETE',{version:3,confirm_descendants:true},activeMember)).status,403);
 }finally{await close();db.close()}
});

test('회의 목록과 시간표는 참석자를 한 번에 조회하고 프로젝트와 회의 상태를 구분한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'회의 조회',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const other=await request('/projects','POST',{name:'다른 프로젝트',nickname:'방장'});
  const projectId=owner.data.projectId,otherProjectId=other.data.projectId;
  const path=`/projects/${projectId}`;
  const memberId=async session=>(await request('/me','GET',undefined,session.cookie)).data.id;
  const ownerId=await memberId(owner),teammateId=await memberId(member),otherId=await memberId(other);
  const insert=db.prepare('INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?)');
  const attendee=db.prepare('INSERT INTO meeting_attendees VALUES (?,?)');
  const add=(id,project,creator,start,status='confirmed')=>insert.run(
   id,project,id,'',`2026-12-15T${start}:00`,'2026-12-15T23:00:00',status,1,creator,'2026-12-15',
  );
  add('with-attendees',projectId,ownerId,'11:00');
  attendee.run('with-attendees',teammateId);
  attendee.run('with-attendees',ownerId);
  add('other-project',otherProjectId,otherId,'08:00');
  attendee.run('other-project',otherId);

  const prepare=db.prepare.bind(db);
  let reads=0;
  db.prepare=sql=>{
   if(/SELECT\s[\s\S]*\bmeeting_attendees\b/i.test(sql))reads++;
   return prepare(sql);
  };
  async function readMeetings(url){
   reads=0;
   const response=await request(url,'GET',undefined,member.cookie);
   assert.equal(response.status,200);
   assert.equal(reads,1,url);
   return response.data;
  }

  const oneMeeting=await readMeetings(path+'/meetings');
  assert.deepEqual(oneMeeting.map(m=>m.attendees),[[ownerId,teammateId].sort()]);
  assert.deepEqual((await readMeetings(path+'/schedules')).meetings,oneMeeting);

  add('without-attendees',projectId,ownerId,'09:00');
  add('cancelled',projectId,ownerId,'10:00','cancelled');
  attendee.run('cancelled',ownerId);
  for(let i=0;i<20;i++){
   add(`additional-${i}`,projectId,ownerId,'12:00');
   attendee.run(`additional-${i}`,ownerId);
  }
  const meetings=await readMeetings(path+'/meetings');
  assert.equal(meetings.length,23);
  assert.deepEqual(meetings.slice(0,3).map(m=>[m.id,m.attendees]),[
   ['without-attendees',[]],['cancelled',[ownerId]],['with-attendees',[ownerId,teammateId].sort()],
  ]);
  const schedule=await readMeetings(path+'/schedules');
  assert.deepEqual(schedule.meetings.map(m=>m.id),[
   'with-attendees','without-attendees',...Array.from({length:20},(_,i)=>`additional-${i}`),
  ]);
 }finally{await close();db.close()}
});
