import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTaskFeature} from '../public/features/tasks.js';

function fixture(owner){
 const task={id:'t',title:'Task title',description:'Private detail text',parent_id:null,status:'doing',priority:'high',progress:.5,due_date:'2026-12-21',can_manage:owner,can_delete:owner,version:2,depends_on:[]};
 const role={id:'r',task_id:'t',member_id:'me',description:'Role details',status:'doing',estimate:2,version:1};
 const state={me:{role:owner?'owner':'member'},taskView:'all',collapsed:new Set(),tasks:{tasks:[task],roles:[role],checklists:[]}};
 let opened;
 const feature=createTaskFeature(state,{mine:()=> 'me',member:()=> 'Member',openModal:m=>{opened=m}});
 return {task,role,state,feature,getOpened:()=>opened};
}
test('compact list shows task summary, actual progress and disclosed management; details stay out of overview',()=>{
 const {feature}=fixture(true),html=feature.tasksView();
 assert.match(html,/data-action="task-detail" data-id="t"/);
 assert.match(html,/마감 2026-12-21/);
 assert.match(html,/높은 우선순위/);
 assert.match(html,/<progress[^>]+value="50" max="100"/);
 assert.match(html,/<details class="task-more">/);
 assert.match(html,/data-action="delete-task"/);
 assert.doesNotMatch(html,/Private detail text|Role details|data-action="comments"|data-action="task-checklist"/);
});
test('detail drawer preserves description, role controls, and related task actions',async()=>{
 const {feature,getOpened}=fixture(true);
 assert.equal(await feature.click('task-detail',{dataset:{id:'t'}}),true);
 assert.deepEqual(getOpened(),{type:'task-detail',title:'Task title',taskId:'t'});
 const html=feature.modalContent(getOpened());
 assert.match(html,/Private detail text/);
 assert.match(html,/Role details/);
 assert.match(html,/class="role-status"/);
 for(const action of ['task-checklist','task-dependencies','comments','history','add-role','edit-task'])assert.ok(html.includes('data-action="'+action+'"'));
});
test('non-managers retain detail and own role status without owner-only actions',()=>{
 const {feature}=fixture(false);
 const list=feature.tasksView(),detail=feature.modalContent({type:'task-detail',taskId:'t'});
 assert.doesNotMatch(list,/task-more|data-action="delete-task"/);
 assert.doesNotMatch(detail,/data-action="add-role"|data-action="edit-task"|data-action="edit-role"/);
 assert.match(detail,/class="role-status"/);
 assert.match(detail,/data-action="comments"/);
});
test('task list follows only the task assignee, keeping roles in details',()=>{
 const {task,state}=fixture(false);
 const feature=createTaskFeature(state,{mine:()=> 'me',member:id=>id==='me'?'민수':'지수'});
 task.lead_id='me';
 assert.match(feature.tasksView(),/<span>담당자 민수<\/span>/);
 task.lead_id='other';
 assert.match(feature.tasksView(),/<span>담당자 지수<\/span>/);
 assert.doesNotMatch(feature.tasksView(),/민수/);
 const detail=feature.modalContent({type:'task-detail',taskId:'t'});
 assert.match(detail,/<dt>담당자<\/dt><dd>지수<\/dd>/);
 assert.match(detail,/<b>민수<\/b>/);
 task.lead_id=null;
 assert.match(feature.tasksView(),/<span>담당자 미배정<\/span>/);
});
test('tasks without roles only offer owners an optional add action',()=>{
 for(const owner of [true,false]){
  const {state,feature}=fixture(owner);
  state.tasks.roles=[];
  const detail=feature.modalContent({type:'task-detail',taskId:'t'});
  assert.doesNotMatch(detail,/담당 역할|role-status|대표 담당자/);
  assert.equal((detail.match(/data-action="add-role"/g)||[]).length,owner?1:0);
 }
});
