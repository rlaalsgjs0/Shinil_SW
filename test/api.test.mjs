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
  const taskDraft={title:'조사',target_date:'2026-10-14',due_date:'2026-10-15',requestId:'task-a'};
  const good=await request(`/projects/${p}/tasks`,'POST',taskDraft,activeMember);
  assert.equal(good.status,201);
  assert.equal((await request(`/projects/${p}/tasks`,'POST',taskDraft,activeMember)).data.id,good.data.id);
  assert.equal((await request(`/projects/${p}/tasks`,'POST',{...taskDraft,title:'바꾼 제목'},activeMember)).status,409);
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

test('로그인한 사용자는 본인 복구 코드만 재발급하며 이전 코드는 무효화된다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const created=await request('/projects','POST',{name:'복구 코드 재발급',nickname:'방장'});
  const member=await request('/join','POST',{code:created.data.inviteCode,nickname:'조원'});
  const path=`/projects/${created.data.projectId}/recovery/rotate`;
  assert.equal((await request(path,'POST',{})).status,401);
  const rotated=await request(path,'POST',{},created.cookie);
  assert.equal(rotated.status,200);
  assert.notEqual(rotated.data.recoveryCode,created.data.recoveryCode);
  assert.equal((await request('/me','GET',undefined,created.cookie)).data.role,'owner');
  assert.equal((await request('/recover','POST',{code:created.data.recoveryCode})).status,404);
  const restored=await request('/recover','POST',{code:rotated.data.recoveryCode});
  assert.equal(restored.status,200);
  assert.equal((await request('/me','GET',undefined,restored.cookie)).data.role,'owner');
  assert.equal((await request('/recover','POST',{code:member.data.recoveryCode})).status,200);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit WHERE action='recovery_rotated'").get().count,1);
 }finally{await close();db.close()}
});

test('방장 권한은 같은 프로젝트의 활성 조원에게 원자적으로 위임된다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const created=await request('/projects','POST',{name:'방장 위임',nickname:'기존 방장'});
  const member=await request('/join','POST',{code:created.data.inviteCode,nickname:'새 방장'});
  const other=await request('/projects','POST',{name:'다른 팀',nickname:'다른 방장'});
  const me=async cookie=>(await request('/me','GET',undefined,cookie)).data;
  const ownerId=(await me(created.cookie)).id,newOwnerId=(await me(member.cookie)).id;
  const otherId=(await me(other.cookie)).id;
  const root=`/projects/${created.data.projectId}`;
  const project=(await request(root,'GET',undefined,created.cookie)).data;
  const transfer=(member_id,cookie=created.cookie,version=project.version)=>
   request(root+'/ownership/transfer','POST',{member_id,version},cookie);

  assert.equal((await transfer(ownerId,member.cookie)).status,403);
  assert.equal((await transfer(ownerId)).status,400);
  assert.equal((await transfer(otherId)).status,400);
  assert.equal((await transfer(newOwnerId,created.cookie,project.version+1)).status,409);
  db.prepare('UPDATE members SET active=0 WHERE id=?').run(newOwnerId);
  assert.equal((await transfer(newOwnerId)).status,400);
  db.prepare('UPDATE members SET active=1 WHERE id=?').run(newOwnerId);

  db.exec(`CREATE TEMP TRIGGER fail_owner_transfer BEFORE UPDATE OF role ON members
   WHEN NEW.role='owner' BEGIN SELECT RAISE(ABORT,'test owner transfer failure'); END;`);
  assert.equal((await transfer(newOwnerId)).status,500);
  assert.equal((await me(created.cookie)).role,'owner');
  assert.equal((await me(member.cookie)).role,'member');
  db.exec('DROP TRIGGER fail_owner_transfer');

  assert.equal((await transfer(newOwnerId)).status,200);
  assert.equal((await me(created.cookie)).role,'member');
  assert.equal((await me(member.cookie)).role,'owner');
  assert.equal((await transfer(newOwnerId)).status,403);
  assert.equal((await request(root+'/invite/rotate','POST',{},created.cookie)).status,403);
  assert.equal((await request(root+'/invite/rotate','POST',{},member.cookie)).status,200);
  const notices=(await request(root+'/notifications','GET',undefined,member.cookie)).data;
  assert.ok(notices.some(n=>n.event_key.startsWith('ownership:')));
  const owners=db.prepare("SELECT id FROM members WHERE project_id=? AND role='owner'").all(created.data.projectId);
  assert.deepEqual(owners.map(row=>row.id),[newOwnerId]);
 }finally{await close();db.close()}
});

 test('date overlay edits preserve default behavior and honor explicit replacement',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
 const created=await request('/projects','POST',{name:'Exceptions',nickname:'Owner'});
 assert.equal(created.status,201);
 const path=`/projects/${created.data.projectId}/schedules`,cookie=created.cookie;
 const body={kind:'date',date:'2026-10-12',start_min:540,end_min:600,status:'available',preserve_weekly:true};
 const overlay=await request(path,'POST',body,cookie);assert.equal(overlay.status,201);
 const item=path+'/'+overlay.data.id;
 assert.equal((await request(item,'PATCH',{version:1,title:'edited'},cookie)).status,200);
 assert.equal((await request(path,'GET',undefined,cookie)).data.exceptions.length,0);
 assert.equal((await request(item,'PATCH',{version:2,preserve_weekly:false},cookie)).status,200);
 assert.equal((await request(path,'GET',undefined,cookie)).data.exceptions.length,1);
 assert.equal((await request(item,'PATCH',{version:2,preserve_weekly:false},cookie)).status,409);
 }finally{await close();db.close();}
 });
