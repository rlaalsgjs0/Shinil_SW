import test from 'node:test';
import assert from 'node:assert/strict';
import { organizeMyRoles } from '../public/features/tasks.js';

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
