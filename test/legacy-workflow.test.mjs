import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {taskBoard} from '../server/task-board.mjs';
import {createTaskFeature} from '../public/features/tasks.js';

test('업무 흐름은 상위 요약 과제를 제외하고 대기 및 완료 상태를 구분한다',()=>{
 const tasks=[{id:'p',status:null},{id:'a',status:'doing'},{id:'b',status:'todo',blocked_by:['a']},{id:'c',status:'done',blocked_by:['a']},{id:'d',status:'unassigned'}];
 assert.deepEqual(taskBoard(tasks),{unassigned:['d'],todo:[],doing:['a'],review:[],blocked:['b'],done:['c']});
 assert.equal(tasks[2].status,'todo');
});

test('권한, 순환 검증, 역할 완료와 선행 관계 삭제가 실제 업무 흐름 API에 반영된다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const created=await request('/projects','POST',{name:'업무 흐름 팀',nickname:'방장'});
  assert.equal(created.status,201);
  const owner=created.cookie,root='/projects/'+created.data.projectId;
  const joined=await request('/join','POST',{code:created.data.inviteCode,nickname:'조원'});
  assert.equal(joined.status,201);
  const member=joined.cookie;
  const memberId=(await request('/me','GET',undefined,member)).data.id;
  const call=(path,method='GET',body,session=owner)=>request(root+path,method,body,session);
  const a=(await call('/tasks','POST',{title:'자료 조사'})).data.id;
  const b=(await call('/tasks','POST',{title:'자료 정리'})).data.id;
  const r=(await call('/roles','POST',{task_id:a,member_id:memberId,description:'조사'})).data.id;
  const successor=(await call('/roles','POST',{task_id:b,member_id:memberId,description:'정리'})).data.id;
  const unassigned=(await call('/roles','POST',{task_id:a,description:'검토'})).data.id;
  assert.equal((await call('/roles/'+unassigned,'PATCH',{version:1,status:'done'})).status,409);
  db.prepare("UPDATE roles SET status='done' WHERE id=?").run(unassigned);
  const oldBundle=(await call('/tasks')).data;
  assert.equal(oldBundle.tasks.find(t=>t.id===a).progress,0);
  assert.ok(oldBundle.board.unassigned.includes(a));
  assert.equal((await call('/roles/'+unassigned,'DELETE',{version:1})).status,200);
  const edge={task_id:b,predecessor_id:a};
  assert.equal((await call('/tasks/dependencies','POST',edge,member)).status,403);
  assert.equal((await call('/tasks/dependencies','POST',edge)).status,200);
  assert.equal((await call('/tasks/dependencies','POST',{task_id:a,predecessor_id:b})).status,409);
  assert.equal((await call('/tasks/dependencies','POST',{task_id:a,predecessor_id:a})).status,400);
  let bundle=(await call('/tasks')).data;
  assert.deepEqual(bundle.board.todo,[a]);
  assert.deepEqual(bundle.board.blocked,[b]);
  assert.deepEqual(bundle.tasks.find(t=>t.id===b).blocked_by,[a]);
  assert.equal((await call('/roles/'+successor,'PATCH',{version:1,status:'done'},member)).status,409);
  assert.equal((await call('/roles/'+r,'PATCH',{version:1,status:'done'},member)).status,200);
  bundle=(await call('/tasks')).data;
  assert.deepEqual(bundle.board.done,[a]);
  assert.deepEqual(bundle.board.todo,[b]);
  assert.deepEqual(bundle.board.blocked,[]);
  assert.equal(bundle.progress,0.5);
  assert.equal((await call('/tasks/dependencies','DELETE',edge,member)).status,403);
  assert.equal((await call('/tasks/dependencies','DELETE',edge)).status,200);
  const group=(await call('/tasks','POST',{title:'상위 과제'})).data.id;
  const child=(await call('/tasks','POST',{title:'하위 과제',parent_id:group})).data.id;
  assert.equal((await call('/tasks/dependencies','POST',{task_id:child,predecessor_id:group})).status,409);
  assert.equal((await call('/tasks/dependencies','POST',{task_id:child,predecessor_id:b})).status,200);
  assert.equal((await call('/tasks/dependencies','POST',{task_id:b,predecessor_id:group})).status,409);
  assert.equal((await call('/tasks/dependencies','DELETE',{task_id:child,predecessor_id:b})).status,200);
  bundle=(await call('/tasks')).data;
  assert.deepEqual(bundle.dependencies,[]);
  assert.deepEqual(bundle.tasks.find(t=>t.id===b).depends_on,[]);
 }finally{await close();db.close();}
});

test('기존 UI는 선행 관계와 칸반을 표시하고 조원의 편집 권한을 제한한다',()=>{
 const a={id:'a',title:'<선행>',status:'doing',priority:'normal',progress:0,can_manage:false,depends_on:[],blocked_by:[]};
 const b={id:'b',title:'후행',status:'todo',priority:'high',progress:0,can_manage:false,depends_on:['a'],blocked_by:['a']};
 const state={taskView:'board',me:{role:'member'},tasks:{tasks:[a,b],roles:[{id:'role',task_id:'b',member_id:'other',status:'todo',version:1}],board:taskBoard([a,b])}};
 const feature=createTaskFeature(state,{mine:()=> 'me',member:()=> '다른 팀원'});
 const html=feature.tasksView();
 assert.match(html,/업무 흐름/);
 assert.match(html,/선행 작업 대기/);
 assert.match(html,/&lt;선행&gt;/);
 assert.doesNotMatch(html,/<선행>/);
 assert.doesNotMatch(html,/class="role-status"/);
 assert.doesNotMatch(html,/data-action="edit-task"/);
 const dialog=feature.modalContent({type:'dependencies',taskId:'b'});
 assert.match(dialog,/&lt;선행&gt;/);
 assert.doesNotMatch(dialog,/remove-dependency|dependency-form/);
});
