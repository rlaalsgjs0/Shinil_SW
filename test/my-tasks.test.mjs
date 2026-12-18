import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskFeature, organizeMyRoles, organizeMyWork } from '../public/features/tasks.js';
import { actionWidgets } from '../public/features/dashboard/index.js';
import { openDb } from '../db.mjs';
import { startTestApp } from './support/http.mjs';

test('내 역할만 마감별로 정렬하고 과제 경로와 완료한 역할을 유지한다',()=>{
 const task=(id,title,due_date,parent_id=null)=>({id,title,due_date,parent_id});
 const role=(id,task_id,status='todo',member_id='me')=>({id,task_id,status,member_id});
 const tasks=[
  task('root','팀 과제',null),
  task('middle','조사',null,'root'),
  task('late','초안','2026-12-14','middle'),
  task('today','읽기','2026-12-15'),
  task('later','정리','2026-12-18'),
  task('undated','참고 자료',null),
  task('done','제출','2026-12-10'),
 ];
 const roles=[
  role('other','late','todo','other'),
  role('undated','undated'),
  role('later','later','review'),
  role('complete','done','done'),
  role('orphan','missing'),
  role('today','today','doing'),
  role('late','late','blocked'),
 ];
 const {overdue,dated,undated,done}=organizeMyRoles(tasks,roles,'me','2026-12-15');
 assert.deepEqual(overdue.map(({role})=>role.id),['late']);
 assert.deepEqual(overdue[0].path,['팀 과제','조사','초안']);
 assert.deepEqual(dated.map(({role})=>role.id),['today','later']);
 assert.deepEqual(undated.map(({role})=>role.id),['undated']);
 assert.deepEqual(done.map(({role})=>role.id),['complete']);
 assert.ok(Object.values(organizeMyRoles(tasks,roles,'new','2026-12-15')).every(items=>!items.length));
});

test('대표 담당 과제는 담당 역할과 구분되며 같은 상태의 중복 항목을 만들지 않는다',()=>{
 const tasks=[
  {id:'parent',title:'상위 과제',lead_id:'me',due_date:'2026-12-18',progress:0.5,status:null},
  {id:'child',title:'하위 과제',parent_id:'parent',lead_id:'me',due_date:'2026-12-18',status:'doing'},
  {id:'open',title:'조율 남음',lead_id:'me',status:'doing'},
  {id:'done',title:'완료 과제',lead_id:'me',status:'done'},
  {id:'other',title:'다른 대표',lead_id:'other',status:'todo'},
 ];
 const roles=[
  {id:'r1',task_id:'child',member_id:'me',status:'doing'},
  {id:'r2',task_id:'open',member_id:'me',status:'done'},
  {id:'r3',task_id:'done',member_id:'me',status:'done'},
 ];
 const groups=organizeMyWork(tasks,roles,'me','2026-12-18');
 assert.deepEqual(groups.dated.map(x=>[x.task.id,x.role?.id??null,x.isLead]),[['parent',null,true],['child','r1',true]]);
 assert.deepEqual(groups.undated.map(x=>[x.task.id,x.role]),[['open',null]]);
 assert.equal(groups.done.length,2);
 assert.equal(groups.done.find(x=>x.task.id==='done').isLead,true);
 assert.equal(groups.done.find(x=>x.task.id==='open').isLead,undefined);
 const completedParent=organizeMyWork([{...tasks[0],progress:1},tasks[1]],[],'me','2026-12-18');
 assert.equal(completedParent.done[0].task.id,'parent');
 assert.ok(Object.values(organizeMyWork(tasks,roles,null,'2026-12-18')).every(items=>!items.length));
});

test('대표 과제 표시, 상세 열기 버튼, 마감 및 우선 처리 목록이 같은 배정 기준을 따른다',()=>{
 const tasks=[{id:'p',title:'대표 <과제>',lead_id:'me',due_date:'2026-12-18',priority:'high',progress:0,status:null},
  {id:'t',parent_id:'p',title:'하위 과제',priority:'normal',status:'todo'}];
 const state={me:{id:'me',role:'member'},taskView:'mine',tasks:{tasks,roles:[]},project:{members:[{id:'me',nickname:'나',active:true}]}};
 const feature=createTaskFeature(state,{mine:()=>state.me.id});
 const html=feature.tasksView();
 assert.match(html,/미완료 1개 · 완료 0개/);
 assert.match(html,/<h4>담당 과제<\/h4>/);
 assert.match(html,/id="my-lead-p"/);
 assert.match(html,/data-action="task-detail" data-id="p"/);
 assert.match(html,/대표 &lt;과제&gt;/);
 assert.doesNotMatch(html,/class="role-status"/);
 assert.match(feature.nextDeadlineView(),/data-action="task-detail" data-id="p"/);
 assert.match(actionWidgets(state,'me',[],'2026-12-18')[0].html,/대표 &lt;과제&gt;/);
 assert.doesNotMatch(actionWidgets(state,'other',[],'2026-12-18')[0].html,/대표 &lt;과제&gt;/);
});

test('대표 담당자 변경과 해제는 두 계정의 내 할 일에 반영되고 실제 역할은 유지된다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const call=async(path,method='GET',body,cookie='')=>{
   const result=await request(path,method,body,cookie);
   assert.ok(result.status<300,JSON.stringify(result.data));return result;
  };
  const created=await call('/projects','POST',{name:'대표 담당 검증',nickname:'방장'});
  const owner=created.cookie,guest=(await call('/join','POST',{code:created.data.inviteCode,nickname:'조원'})).cookie;
  const ownerId=(await call('/me','GET',undefined,owner)).data.id,guestId=(await call('/me','GET',undefined,guest)).data.id;
  const root='/projects/'+created.data.projectId;
  const taskId=(await call(root+'/tasks','POST',{title:'검증 과제',lead_id:ownerId},owner)).data.id;
  const inspect=async(cookie,memberId)=>{
   const bundle=(await call(root+'/tasks','GET',undefined,cookie)).data;
   const groups=organizeMyWork(bundle.tasks,bundle.roles,memberId,'2026-12-18');
   const state={me:{id:memberId},taskView:'mine',tasks:bundle};
   const html=createTaskFeature(state,{mine:()=>memberId}).tasksView();
   const open=[...groups.overdue,...groups.dated,...groups.undated];
   assert.equal((html.match(/class="list-item my-task-item"/g)||[]).length,open.length);
   return {open,roles:bundle.roles};
  };
  assert.equal((await inspect(owner,ownerId)).open.length,1);
  assert.equal((await inspect(guest,guestId)).open.length,0);
  await call(root+'/tasks/'+taskId,'PATCH',{version:1,lead_id:guestId},owner);
  assert.equal((await inspect(owner,ownerId)).open.length,0);
  assert.equal((await inspect(guest,guestId)).open.length,1);
  const roleId=(await call(root+'/roles','POST',{task_id:taskId,member_id:guestId,description:'수행 역할'},owner)).data.id;
  let result=await inspect(guest,guestId);
  assert.equal(result.open.length,1);
  assert.equal(result.open[0].role.id,roleId);
  assert.equal(result.open[0].isLead,true);
  await call(root+'/tasks/'+taskId,'PATCH',{version:2,lead_id:null},owner);
  result=await inspect(guest,guestId);
  assert.equal(result.open.length,1);
  assert.equal(result.open[0].role.id,roleId);
  assert.equal(result.open[0].isLead,undefined);
  await call(root+'/roles/'+roleId,'PATCH',{version:1,member_id:ownerId},owner);
  assert.equal((await inspect(owner,ownerId)).open.length,1);
  assert.equal((await inspect(guest,guestId)).open.length,0);
 }finally{await close();db.close();}
});
