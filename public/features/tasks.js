import { $, dateNow, esc, label } from '../view.js';

const statuses=['todo','doing','review','done','blocked'];

export function roleStatusControl(role,name){
 return `<select class="role-status" data-id="${esc(role.id)}" data-version="${role.version}" aria-label="${esc(name)} 상태">
  ${statuses.map(status=>`<option value="${status}" ${role.status===status?'selected':''}>${label(status)}</option>`).join('')}
 </select>`;
}

export function organizeMyRoles(tasks,roles,memberId,today){
 const byId=new Map(tasks.map(task=>[task.id,task]));
 const groups={overdue:[],dated:[],undated:[],done:[]};
 for(const role of roles){
  if(role.member_id!==memberId)continue;
  const task=byId.get(role.task_id);
  if(!task)continue;
  const path=[task.title];
  const seen=new Set([task.id]);
  for(let parent=byId.get(task.parent_id);parent&&!seen.has(parent.id);parent=byId.get(parent.parent_id)){
   seen.add(parent.id);
   path.unshift(parent.title);
  }
  const group=role.status==='done'?'done':!task.due_date?'undated':task.due_date<today?'overdue':'dated';
  groups[group].push({role,task,path});
 }
 for(const items of Object.values(groups)){
  items.sort((a,b)=>{
   const aDue=a.task.due_date,bDue=b.task.due_date;
   if(aDue!==bDue){
    if(!aDue)return 1;
    if(!bDue)return -1;
    return aDue.localeCompare(bDue);
   }
   return a.task.title.localeCompare(b.task.title,'ko')||a.role.id.localeCompare(b.role.id);
  });
 }
 return groups;
}

export function createTaskFeature(state,{mine,render,api,action,pid,refresh,save}){
 function nextDeadlineView(){
  const today=dateNow(),groups=organizeMyRoles(state.tasks.tasks,state.tasks.roles,mine(),today);
  const next=groups.overdue[0]??groups.dated[0];
  if(!next)return '<section class="card"><h2>내 마감</h2><p class="muted">마감일이 있는 미완료 역할이 없습니다.</p></section>';
  const {role,task}=next;
  const status=task.due_date<today?'기한 초과':task.due_date===today?'오늘 마감':'마감 예정';
  return `<section class="card"><h2>내 마감</h2>
   <span class="pill ${task.due_date<today?'late':'review'}">${status}</span>
   <button class="link dashboard-item" data-action="show-task-view" data-view="mine" data-role-id="${esc(role.id)}">
    <strong>${esc(task.title)}${role.description?` · ${esc(role.description)}`:''}</strong>
    <span class="tiny">마감 ${esc(task.due_date)}</span>
   </button>
  </section>`;
 }
 function myTasksView(){
  const today=dateNow(),groups=organizeMyRoles(state.tasks.tasks,state.tasks.roles,mine(),today);
  const section=(title,items)=>items.length?`<section class="card my-task-group"><h3>${title}</h3><ul>${items.map(({role,task,path})=>{
   const name=role.description||'담당 역할';
  return `<li class="list-item my-task-item" id="my-role-${esc(role.id)}" tabindex="-1">
    <div><p class="muted tiny">${path.map(esc).join(' › ')}</p><h4>${esc(name)}</h4>
    <p class="tiny">${task.due_date?`마감 ${esc(task.due_date)}${task.due_date===today&&role.status!=='done'?' · 오늘 마감':''}`:'마감일 없음'}</p></div>
    <label>역할 상태${roleStatusControl(role,`${task.title} · ${name}`)}</label>
   </li>`;
  }).join('')}</ul></section>`:'';
  const remaining=groups.overdue.length+groups.dated.length+groups.undated.length;
  return `<section class="my-tasks" aria-labelledby="my-tasks-heading">
   <div class="row between my-tasks-heading"><h2 id="my-tasks-heading" tabindex="-1">내 할 일</h2>
   ${groups.done.length?`<button class="ghost" type="button" data-action="toggle-completed-roles" aria-pressed="${state.showCompletedRoles}">${state.showCompletedRoles?'완료한 역할 숨기기':'완료한 역할 보기'} (${groups.done.length})</button>`:''}</div>
   ${remaining?section('기한 초과',groups.overdue)+section('마감 예정',groups.dated)+section('마감일 없음',groups.undated):
    `<p class="card empty">${groups.done.length?'진행할 역할이 모두 완료됐어요.':'아직 배정된 역할이 없어요.'}</p>`}
   ${state.showCompletedRoles?section('완료한 역할',groups.done):''}
  </section>`;
 }
 function showTaskView(view,roleId){
  state.tab='tasks';
  state.taskView=view;
  state.modal=null;
  render();
  const roleItem=roleId&&document.getElementById(`my-role-${roleId}`);
  (roleItem||$(view==='mine'?'#my-tasks-heading':'#task-tree-heading'))?.focus();
 }
 async function changeStatus(select){
  const roleId=select.dataset.id;
  const role=state.tasks.roles.find(role=>role.id===roleId);
  if(!role||role.status===select.value)return;
  select.disabled=true;
  try{
   await action(()=>api(`/projects/${pid()}/roles/${roleId}`,'PATCH',{
    version:Number(select.dataset.version),status:select.value,
   }));
  }catch{
   select.value=role.status;
  }
  try{await refresh();}
  catch{save('최신 역할 상태를 불러오지 못했어요.',true);}
  finally{select.disabled=false;}
  if(state.tab==='tasks'&&state.taskView==='mine'){
   const control=[...document.querySelectorAll('.my-tasks .role-status')].find(input=>input.dataset.id===roleId);
   (control||$('#my-tasks-heading'))?.focus({preventScroll:true});
  }
 }
 function click(action,button){
  if(action==='show-task-view'){showTaskView(button.dataset.view,button.dataset.roleId);return true;}
  if(action==='toggle-completed-roles'){
   state.showCompletedRoles=!state.showCompletedRoles;
   render();
   $('[data-action="toggle-completed-roles"]')?.focus({preventScroll:true});
   return true;
  }
  return false;
 }
 return {myTasksView,nextDeadlineView,changeStatus,click};
}
