import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb,DB_SCHEMA_VERSION} from '../db.mjs';
import {migrate} from '../db/migrate.mjs';
import {startTestApp} from './support/http.mjs';
import {createTaskFeature} from '../public/features/tasks.js';

test('체크리스트의 팀 격리, 배정자 체크 권한, 충돌, 진행률 독립성 및 활동 기록',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const p=await request('/projects','POST',{name:'체크리스트',nickname:'방장'});
  const member=(await request('/join','POST',{code:p.data.inviteCode,nickname:'담당자'})).cookie;
  const observer=(await request('/join','POST',{code:p.data.inviteCode,nickname:'다른 조원'})).cookie;
  const other=await request('/projects','POST',{name:'외부',nickname:'방장'});
  const memberId=(await request('/me','GET',undefined,member)).data.id;
  const root='/projects/'+p.data.projectId;
  const call=(path,method='GET',body,session=p.cookie)=>request(root+path,method,body,session);
  const tid=(await call('/tasks','POST',{title:'과제'})).data.id;
  const base='/tasks/'+tid,route=base+'/checklist';
  await call('/roles','POST',{task_id:tid,member_id:memberId,description:'담당'});
  assert.equal((await call(route,'POST',{title:'항목'},member)).status,403);
  assert.equal((await call(route,'POST',{title:' '})).status,400);
  const item=(await call(route,'POST',{title:'<세부 작업>',requestId:'once'})).data.id;
  assert.equal((await call(route,'POST',{title:'<세부 작업>',requestId:'once'})).data.id,item);
  assert.equal((await call(route,'GET',undefined,observer)).data.length,1);
  assert.equal((await call(route,'GET',undefined,other.cookie)).status,403);
  assert.equal((await request('/projects/'+other.data.projectId+route,'GET',undefined,other.cookie)).status,404);
  assert.equal((await call(route+'/'+item,'PATCH',{version:1,checked:true},observer)).status,403);
  assert.equal((await call(route+'/'+item,'PATCH',{version:1,title:'수정'},member)).status,403);
  assert.equal((await call(route+'/'+item,'PATCH',{version:1,checked:true},member)).status,200);
  assert.equal((await call(route+'/'+item,'PATCH',{version:1,checked:false},member)).status,409);
  assert.equal((await call('/tasks')).data.progress,0);
  assert.equal((await call('/tasks')).data.checklists[0].checked,1);
  assert.equal((await call(route+'/'+item,'DELETE',{version:2},member)).status,403);
  assert.equal((await call(route+'/'+item,'PATCH',{version:2,title:'수정된 항목'})).status,200);
  assert.equal((await call(route+'/'+item,'DELETE',{version:3})).status,200);
  await call('/comments','POST',{task_id:tid,body:'댓글'});
  const actions=(await call(base+'/activity')).data.map(x=>x.action);
  for(const action of ['created','role_assigned','checklist_added','checklist_checked','checklist_updated','checklist_deleted','comment_added'])assert.ok(actions.includes(action),action);
  await call(route,'POST',{title:'삭제 검증'});
  assert.equal((await call(base,'DELETE',{version:1})).status,200);
  assert.equal(db.prepare('SELECT count(*) n FROM task_checklists').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{await close();db.close();}
});
test('칸반 이동은 역할 버전과 권한 및 선행 과제를 확인하고 원자적으로 진행률을 계산한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const p=await request('/projects','POST',{name:'칸반',nickname:'방장'});
  const ownerId=(await request('/me','GET',undefined,p.cookie)).data.id;
  const member=(await request('/join','POST',{code:p.data.inviteCode,nickname:'조원'})).cookie;
  const memberId=(await request('/me','GET',undefined,member)).data.id;
  const root='/projects/'+p.data.projectId,call=(path,method='GET',body,session=p.cookie)=>request(root+path,method,body,session);
  const first=(await call('/tasks','POST',{title:'선행'})).data.id;
  const second=(await call('/tasks','POST',{title:'후행'})).data.id;
  const r1=(await call('/roles','POST',{task_id:first,member_id:ownerId})).data.id;
  const r2=(await call('/roles','POST',{task_id:first,member_id:memberId})).data.id;
  const r3=(await call('/roles','POST',{task_id:second,member_id:memberId})).data.id;
  await call('/tasks/dependencies','POST',{task_id:second,predecessor_id:first});
  const body={status:'done',roles:[{id:r1,version:1},{id:r2,version:1}]};
  assert.equal((await call('/tasks/'+first+'/workflow','PATCH',body,member)).status,403);
  assert.equal((await call('/tasks/'+first+'/workflow','PATCH',{...body,roles:[{id:r1,version:1}]})).status,409);
  assert.equal((await call('/tasks/'+second+'/workflow','PATCH',{status:'done',roles:[{id:r3,version:1}]},member)).status,409);
  assert.equal((await call('/tasks/'+first+'/workflow','PATCH',body)).status,200);
  assert.equal((await call('/tasks/'+first+'/workflow','PATCH',body)).status,409);
  const bundle=(await call('/tasks')).data;
  assert.deepEqual(bundle.board.done,[first]);assert.equal(bundle.progress,.5);
  assert.equal((await call('/tasks/'+second+'/workflow','PATCH',{status:'done',roles:[{id:r3,version:1}]},member)).status,200);
  assert.equal((await call('/tasks')).data.progress,1);
  assert.ok((await call('/tasks/'+first+'/activity')).data.some(x=>x.action==='workflow_changed'));
 }finally{await close();db.close();}
});
test('v9→v10 preserves existing rows; legacy UI exposes move fallback and escapes checklist text',()=>{
 const db=openDb(':memory:');
 try{
  db.exec("INSERT INTO projects(id,name,invite_hash,created_at) VALUES ('p','기존','hash','today'); INSERT INTO tasks(id,project_id,title,created_at,updated_at) VALUES ('t','p','과제','today','today'); DROP TABLE task_checklists; PRAGMA user_version=9;");
  migrate(db);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,DB_SCHEMA_VERSION);
  assert.equal(db.prepare('SELECT title FROM tasks WHERE id=?').get('t').title,'과제');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
 const task={id:'t',title:'과제',status:'todo',priority:'normal',progress:0,version:1,can_manage:true,blocked_by:[]};
 const state={taskView:'board',me:{role:'owner'},tasks:{tasks:[task],roles:[{id:'r',task_id:'t',member_id:'me',status:'todo',version:1}],board:{todo:['t']},checklists:[{id:'c',task_id:'t',title:'<항목>',checked:0,version:1}]}};
 const feature=createTaskFeature(state,{mine:()=> 'me',member:()=> '방장',activeMembers:()=>[]});
 assert.match(feature.tasksView(),/draggable="true"/);assert.match(feature.tasksView(),/workflow-move-t/);
 assert.match(feature.modalContent({type:'checklist',taskId:'t'}),/&lt;항목&gt;/);
 assert.match(feature.modalContent({type:'quick-task',data:task}),/name="priority"/);
});
