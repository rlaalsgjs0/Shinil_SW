import {helpTip} from '../shared/ui.js';
import { $, createRequestId, dateNow, esc, fmt, label, priorityText } from '../view.js';

const statuses=['todo','doing','review','done','blocked'];

function roleStatusControl(role,name){
 return `<select class="role-status" data-id="${esc(role.id)}" data-version="${role.version}" aria-label="${esc(name)} 상태">
  ${statuses.map(status=>`<option value="${status}" ${role.status===status?'selected':''}>${label(status)}</option>`).join('')}
 </select>`;
}

function taskPath(task,byId){
 const path=[task.title],seen=new Set([task.id]);
 for(let parent=byId.get(task.parent_id);parent&&!seen.has(parent.id);parent=byId.get(parent.parent_id)){
  seen.add(parent.id);
  path.unshift(parent.title);
 }
 return path;
}
function workGroup(task,done,today){
 return done?'done':!task.due_date?'undated':task.due_date<today?'overdue':'dated';
}
function sortWorkGroups(groups){
 for(const items of Object.values(groups)){
  items.sort((a,b)=>{
   const aDue=a.task.due_date,bDue=b.task.due_date;
   if(aDue!==bDue){
    if(!aDue)return 1;
    if(!bDue)return -1;
    return aDue.localeCompare(bDue);
   }
   return a.task.title.localeCompare(b.task.title,'ko')||String(a.role?.id??a.task.id).localeCompare(String(b.role?.id??b.task.id));
  });
 }
 return groups;
}
export function organizeMyRoles(tasks,roles,memberId,today){
 const byId=new Map(tasks.map(task=>[task.id,task]));
 const groups={overdue:[],dated:[],undated:[],done:[]};
 if(!memberId)return groups;
 for(const role of roles){
  if(role.member_id!==memberId)continue;
  const task=byId.get(role.task_id);
  if(!task)continue;
  groups[workGroup(task,role.status==='done',today)].push({role,task,path:taskPath(task,byId)});
 }
 return sortWorkGroups(groups);
}

// A coordination assignment is not a role: never create a synthetic role or
// grant role-status editing rights. Share the row when both responsibilities
// are in the same completion group; keep unfinished coordination visible
// even if all of the person's own roles on the task are already complete.
export function organizeMyWork(tasks,roles,memberId,today){
 const groups=organizeMyRoles(tasks,roles,memberId,today);
 if(!memberId)return groups;
 const byId=new Map(tasks.map(task=>[task.id,task]));
 const parents=new Set(tasks.map(task=>task.parent_id));
 for(const task of tasks){
  if(task.lead_id!==memberId)continue;
  const done=parents.has(task.id)?task.progress===1:task.status==='done';
  const group=workGroup(task,done,today);
  const matching=groups[group].find(item=>item.task.id===task.id);
  if(matching)matching.isLead=true;
  else groups[group].push({role:null,task,path:taskPath(task,byId),isLead:true});
 }
 return sortWorkGroups(groups);
}

export function createTaskFeature(state,{mine,member,activeMembers,render,api,action,pid,refresh,save,toast,openModal,recordView}){
 function taskForm(task={},parentId=''){
  return `<form id="task-form" data-id="${task.id||''}" data-version="${task.version||''}" data-parent="${parentId}">
   <label>제목<input name="title" value="${esc(task.title||'')}" required maxlength="150"></label>
   <label>설명<textarea name="description">${esc(task.description||'')}</textarea></label>
   <div class="form-row">
    <label>우선순위<select name="priority">
     ${['low','normal','high'].map(value=>`<option value="${value}" ${task.priority===value?'selected':''}>${priorityText[value]}</option>`).join('')}
    </select></label>
    <label>시작 예정일<input type="date" name="start_date" value="${esc(task.start_date||'')}"></label>
    <label>목표 완료일<input type="date" name="target_date" value="${esc(task.target_date||'')}"></label>
    <label>최종 마감일<input type="date" name="due_date" value="${esc(task.due_date||'')}"></label>
    <label>예상 소요 시간<input type="number" name="estimate" min="0" step="0.5" value="${esc(task.estimate??'')}"></label>
   </div>
   <label>참고 링크<input type="url" name="link" value="${esc(task.link||'')}"></label>
   ${state.me.role==='owner'?`<label>대표 담당자 (상위 과제 조율)<select name="lead_id">
    <option value="">없음</option>
    ${activeMembers().map(m=>`<option value="${m.id}" ${task.lead_id===m.id?'selected':''}>${esc(m.nickname)}</option>`).join('')}
   </select></label>`:''}
   <button>저장</button>
  </form>`;
 }

 function checklistCount(task){const items=(state.tasks.checklists||[]).filter(c=>c.task_id===task.id);return items.filter(c=>c.checked).length+'/'+items.length;}
 function checklistButton(task){return `<button class="link small" data-action="task-checklist" data-id="${esc(task.id)}">체크리스트 (${checklistCount(task)})</button>`;}
 function workflowRoles(task){
  const roles=state.tasks.roles.filter(r=>r.task_id===task.id);
  return roles.length&&roles.every(r=>r.member_id&&(state.me.role==='owner'||r.member_id===mine()))&&!task.blocked_by?.length?roles:[];
 }
 function taskActions(task,depth,index,siblingCount){
  if(!task.can_manage)return '';
  const id=esc(task.id);
  return `<details class="task-more"><summary aria-label="${esc(task.title)} 더보기" title="더보기"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></summary>
   <div class="task-more-actions" role="group" aria-label="과제 관리">
    <button type="button" class="small ghost" data-action="add-child" data-id="${id}" ${depth>=2?'disabled':''}>하위 과제 추가</button>
    <button type="button" class="small ghost" data-action="quick-task" data-id="${id}">빠른 편집</button>
    <button type="button" class="small ghost" data-action="edit-task" data-id="${id}">편집</button>
    <button type="button" class="small ghost" data-action="move-task" data-id="${id}" data-dir="-1" ${index===0?'disabled':''}>위로 이동</button>
    <button type="button" class="small ghost" data-action="move-task" data-id="${id}" data-dir="1" ${index===siblingCount-1?'disabled':''}>아래로 이동</button>
    ${task.can_delete?`<button type="button" class="small danger" data-action="delete-task" data-id="${id}" data-version="${task.version}">삭제</button>`:''}
   </div>
  </details>`;
 }
 function taskProgress(task){
  if(!Number.isFinite(task.progress))return '';
  const percent=Math.min(100,Math.max(0,Math.round(task.progress*100)));
  return `<div class="task-progress"><progress class="progress" value="${percent}" max="100" aria-label="${esc(task.title)} 진행률"></progress><span class="muted tiny">${percent}%</span></div>`;
 }
 function taskAssignees(task,assigned){
  const lead=task.lead_id?'대표 '+esc(member(task.lead_id)):'';
  const ids=[...new Set(assigned.map(r=>r.member_id).filter(id=>id&&id!==task.lead_id))];
  if(!ids.length)return lead||'담당자 미배정';
  const names=ids.slice(0,3).map(id=>esc(member(id))).join(', ')+(ids.length>3?` 외 ${ids.length-3}명`:'');
  return lead?`${lead} · 역할 ${names}`:'역할 '+names;
 }
 function taskTree(){
  const {tasks,roles}=state.tasks;
  function renderTask(task,depth,index,siblingCount){
   const children=tasks.filter(child=>child.parent_id===task.id);
   const assigned=roles.filter(role=>role.task_id===task.id);
   const collapsed=state.collapsed.has(task.id),id=esc(task.id);
   return `<div class="task depth-${depth}" id="task-${id}" tabindex="-1">
    <div class="task-overview">
     <div class="task-summary">
      <div class="task-identity"><span class="task-name">
       ${children.length?`<button type="button" class="link small task-toggle" data-action="toggle-task" data-id="${id}" aria-label="${esc(task.title)} ${collapsed?'펼치기':'접기'}" aria-expanded="${!collapsed}" aria-controls="task-children-${id}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${collapsed?'m9 6 6 6-6 6':'m6 9 6 6 6-6'}"/></svg></button>`:''}
       <button type="button" class="link task-title" data-action="task-detail" data-id="${id}" aria-haspopup="dialog">${esc(task.title)}</button></span>
       <span class="pill ${task.status||'todo'}">${label(task.status||'todo')}</span>
       ${task.priority==='high'?'<span class="pill late">높은 우선순위</span>':''}
       ${task.blocked_by?.length?'<span class="pill blocked">선행 작업 대기</span>':''}
      </div>
      <div class="task-meta"><span>${task.due_date?`마감 ${esc(task.due_date)}`:'마감일 없음'}</span>${task.due_date&&task.status!=='done'?deadlineText(task):''}<span>${taskAssignees(task,assigned)}</span>${children.length?`<span>하위 과제 ${children.length}개</span>`:''}</div>
      ${taskProgress(task)}
     </div>
     ${taskActions(task,depth,index,siblingCount)}
    </div>
    ${children.length?`<div class="task-children" id="task-children-${id}" ${collapsed?'hidden':''}>${collapsed?'':children.map((child,i)=>renderTask(child,depth+1,i,children.length)).join('')}</div>`:''}
   </div>`;
  }
  return tasks.filter(task=>!task.parent_id).map((task,i,roots)=>renderTask(task,0,i,roots.length)).join('');
 }
 function taskDetailContent(task){
  if(!task)return '<p class="muted">과제를 찾을 수 없습니다.</p>';
  const id=esc(task.id),children=state.tasks.tasks.filter(t=>t.parent_id===task.id);
  const assigned=state.tasks.roles.filter(r=>r.task_id===task.id),owner=state.me.role==='owner';
  return `<div class="task-detail-flow">
    <div class="row"><span class="pill ${task.status||'todo'}">${label(task.status||'todo')}</span><span class="pill">${priorityText[task.priority]||'보통'}</span>${task.can_manage?`<button type="button" class="small ghost" data-action="edit-task" data-id="${id}">과제 편집</button>`:''}</div>
    ${taskProgress(task)}
    ${dependencyWarning(task)}
    <section class="task-detail-section"><h3>개요</h3><dl class="task-detail-fields">
     <div><dt>최종 마감</dt><dd>${esc(task.due_date||'미설정')}</dd></div>
     <div><dt>시작 예정</dt><dd>${esc(task.start_date||'미설정')}</dd></div>
     <div><dt>목표 완료</dt><dd>${esc(task.target_date||'미설정')}</dd></div>
     <div><dt>예상 시간</dt><dd>${task.estimate==null?'미입력':esc(task.estimate)+'시간'}</dd></div>
     <div><dt>담당자</dt><dd>${taskAssignees(task,assigned)}</dd></div>
     ${task.lead_id?`<div><dt>대표 담당자</dt><dd>${esc(member(task.lead_id))}</dd></div>`:''}
     </dl>${task.description?`<p class="task-detail-description">${esc(task.description)}</p>`:''}
     ${task.link?`<a href="${esc(task.link)}" target="_blank" rel="noopener">참고 링크</a>`:''}
    </section>
    <section class="task-detail-section"><div class="row between"><h3>${children.length?'하위 과제':'담당 역할'}</h3>${!children.length&&owner?`<button type="button" class="small ghost" data-action="add-role" data-id="${id}">역할 추가</button>`:''}</div>
     ${children.length?`<div class="list">${children.map(t=>`<button type="button" class="ghost task-child-link" data-action="task-detail" data-id="${esc(t.id)}">${esc(t.title)}</button>`).join('')}</div>`:`<div class="list">${assigned.map(role=>`<div class="list-item task-detail-role"><div class="row between"><b>${esc(member(role.member_id))}</b><span class="pill ${role.status}">${label(role.status)}</span></div><p>${esc(role.description||'담당 역할')}</p><span class="muted tiny">${role.estimate==null?'시간 미입력':esc(role.estimate)+'시간'}</span><div class="row">${role.member_id===mine()||owner?roleStatusControl(role,`${task.title} · ${role.description||'담당 역할'}`):''}${owner?`<button type="button" class="small ghost" data-action="edit-role" data-id="${esc(role.id)}">편집</button>`:''}</div></div>`).join('')||'<p class="muted">담당 역할 미배정</p>'}</div>`}
    </section>
    <section class="task-detail-section"><h3>협업</h3><div class="task-detail-links">
     <button type="button" class="ghost" data-action="task-checklist" data-id="${id}">체크리스트 (${checklistCount(task)})</button>
     <button type="button" class="ghost" data-action="task-dependencies" data-id="${id}">선행 과제 (${task.depends_on?.length??0})</button>
     <button type="button" class="ghost" data-action="comments" data-id="${id}">댓글</button>
     <button type="button" class="ghost" data-action="history" data-id="${id}">변경 이력</button>
    </div></section>
   </div>`;
 }

 function deadlineText(task){
  if(task.status==='done')return '';
  const days=Math.round((new Date(`${task.due_date}T12:00Z`)-new Date(`${dateNow()}T12:00Z`))/86400000);
  if(days<0)return `<span class="pill late">${-days}일 지연</span>`;
  if(days===0)return '<span class="pill review">오늘 마감</span>';
  return `<span class="pill">${days}일 남음</span>`;
 }

 function dependencyWarning(task){
  if(!task.blocked_by?.length)return '';
  const names=task.blocked_by.map(id=>state.tasks.tasks.find(t=>t.id===id)?.title||'과제');
  return `<p class="tiny task-dependency-warning"><span class="pill blocked">선행 작업 대기</span> ${names.map(esc).join(', ')}</p>`;
 }
 function dependencyForm(task){
  if(!task)return '<p class="muted">과제를 찾을 수 없습니다.</p>';
  const tasks=state.tasks.tasks;
  const current=new Set(task.depends_on??[]);
  const choices=tasks.filter(t=>t.id!==task.id&&!current.has(t.id));
  return `<p><b>${esc(task.title)}</b></p>
   <p class="muted tiny">선행 과제가 완료되면 업무 흐름의 대기 표시가 해제됩니다. 기존 역할 상태는 유지됩니다.</p>
   ${dependencyWarning(task)}
   <ul class="dependency-list">${[...current].map(id=>`<li class="row between"><span>${esc(tasks.find(t=>t.id===id)?.title||'과제')}</span>${task.can_manage?`<button type="button" class="small ghost" data-action="remove-dependency" data-id="${esc(task.id)}" data-predecessor="${esc(id)}" aria-label="${esc(tasks.find(t=>t.id===id)?.title||'과제')} 선행 관계 제거">제거</button>`:''}</li>`).join('')||'<li class="muted">등록된 선행 과제가 없습니다.</li>'}</ul>
   ${task.can_manage&&choices.length?`<form id="dependency-form" data-id="${esc(task.id)}"><label>선행 과제 추가<select name="predecessor_id" required><option value="">과제 선택</option>${choices.map(t=>`<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('')}</select></label><button>선행 관계 추가</button></form>`:''}`;
 }
 function workflowView(){
  const {tasks,roles,board}=state.tasks;
  const owner=state.me.role==='owner';
  const columns=['unassigned',...statuses];
  const taskById=new Map(tasks.map(t=>[t.id,t]));
  const allIds=columns.flatMap(key=>board?.[key]??[]);
  return `<section class="card workflow-card" aria-labelledby="workflow-heading">
   <div class="row between"><h2 id="workflow-heading" tabindex="-1">업무 흐름</h2><button data-action="add-task">새 과제</button></div>
   <p class="muted tiny">말단 과제 ${allIds.length}개 · 완료 ${board?.done?.length??0}개 · 선행 작업 대기는 보류 열에 표시됩니다. 배정된 역할을 모두 수정할 수 있는 과제만 이동 가능합니다.</p>
   <div class="workflow-grid">${columns.map(key=>{
    const items=(board?.[key]??[]).map(id=>taskById.get(id)).filter(Boolean);
    return `<section class="workflow-lane" data-workflow-lane="${key}" aria-label="${label(key)}"><h3><span class="pill ${key}">${label(key)}</span> ${items.length}</h3>
     ${items.map(task=>`<article class="workflow-item"><h4>${esc(task.title)}</h4>
      <p class="muted tiny">${Math.round((task.progress??0)*100)}% 완료 · ${esc(task.due_date||'마감일 없음')} · ${priorityText[task.priority]||'보통'}</p>
      ${dependencyWarning(task)}
      ${workflowRoles(task).length?`<div class="workflow-move"><button type="button" class="small ghost" draggable="true" data-workflow-drag="${esc(task.id)}" aria-label="${esc(task.title)} 드래그 이동">끌어서 이동</button><form id="workflow-move-${esc(task.id)}" data-id="${esc(task.id)}"><label>상태 이동<select name="status" required><option value="">상태 선택</option>${statuses.map(status=>`<option value="${status}">${label(status)}</option>`).join('')}</select></label><button class="small ghost">이동</button></form></div>`:''}
      ${roles.filter(r=>r.task_id===task.id).map(r=>`<div class="workflow-role"><span>${esc(member(r.member_id))} · ${esc(r.description||'담당 역할')}</span>${owner||r.member_id===mine()?roleStatusControl(r,`${task.title} · ${r.description||'담당 역할'}`):`<span class="pill ${r.status}">${label(r.status)}</span>`}</div>`).join('')||'<p class="muted tiny">담당 역할 없음</p>'}
      <div class="row">${checklistButton(task)}<button class="small ghost" data-action="history" data-id="${esc(task.id)}">활동 이력</button><button class="small ghost" data-action="task-dependencies" data-id="${esc(task.id)}">선행 과제</button>${task.can_manage?`<button class="small ghost" data-action="quick-task" data-id="${esc(task.id)}">빠른 편집</button><button class="small ghost" data-action="edit-task" data-id="${esc(task.id)}">편집</button>`:''}${owner?`<button class="small ghost" data-action="add-role" data-id="${esc(task.id)}">역할 추가</button>`:''}</div>
     </article>`).join('')||'<p class="muted tiny">과제 없음</p>'}</section>`;
   }).join('')}</div></section>`;
 }
 function tasksView(){
  const view=state.taskView;
  return `<nav class="row task-view-nav" aria-label="과제 보기 방식">
   ${[['all','전체 과제'],['mine','내 할 일'],['board','업무 흐름']].map(([key,name])=>`<button type="button" class="${view===key?'':'ghost'}" data-action="show-task-view" data-view="${key}" aria-pressed="${view===key}">${name}</button>`).join('')}
  </nav>${view==='mine'?myTasksView():view==='board'?workflowView():`
   <section class="card task-board"><div class="row between task-view-toolbar"><div class="help-heading"><h2 id="task-tree-heading" tabindex="-1">전체 과제</h2>${helpTip("담당 역할은 말단 과제에 배정합니다.")}</div><button data-action="add-task">새 과제</button></div>
   ${state.tasks.tasks.length?taskTree():'<div class="empty">아직 등록된 과제가 없습니다. 새 과제를 추가해 주세요.</div>'}</section>
  `}`;
 }
 function roleForm(role={},taskId=''){
  return `<form id="role-form" data-id="${role.id||''}" data-task="${taskId||role.task_id||''}" data-version="${role.version||''}">
   <label>담당자<select name="member_id"><option value="">미배정</option>
    ${activeMembers().map(m=>`<option value="${m.id}" ${role.member_id===m.id?'selected':''}>${esc(m.nickname)}</option>`).join('')}
   </select></label>
   <label>구체적인 역할<input name="description" value="${esc(role.description||'')}" placeholder="예: 그래프 제작"></label>
   <label>예상 소요 시간<input type="number" name="estimate" min="0" step="0.5" value="${esc(role.estimate??'')}"></label>
   <button>저장</button>
   ${role.id?`<button type="button" class="danger" data-action="delete-role" data-id="${role.id}" data-version="${role.version}">역할 삭제</button>`:''}
  </form>`;
 }

 function nextDeadlineView(){
  const today=dateNow(),groups=organizeMyWork(state.tasks.tasks,state.tasks.roles,mine(),today);
  const next=groups.overdue[0]??groups.dated[0];
  if(!next)return '<section class="card"><h2>내 마감</h2><p class="muted">마감일이 있는 미완료 할 일이 없습니다.</p></section>';
  const {role,task,isLead}=next;
  const status=task.due_date<today?'기한 초과':task.due_date===today?'오늘 마감':'마감 예정';
  const target=role?`data-action="show-task-view" data-view="mine" data-role-id="${esc(role.id)}"`:`data-action="task-detail" data-id="${esc(task.id)}"`;
  return `<section class="card"><h2>내 마감</h2>
   <span class="pill ${task.due_date<today?'late':'review'}">${status}</span>
   <button type="button" class="link dashboard-item" ${target}>
    <strong>${esc(task.title)}${role?.description?` · ${esc(role.description)}`:''}${isLead?' · 대표 담당':''}</strong>
    <span class="tiny">마감 ${esc(task.due_date)}</span>
   </button>
  </section>`;
 }

 function myTasksView(){
  const today=dateNow(),groups=organizeMyWork(state.tasks.tasks,state.tasks.roles,mine(),today);
  const section=(title,items,completed=false)=>items.length?`<section class="card my-task-group"><h3>${title} · ${items.length}개</h3><ul>${items.map(({role,task,path,isLead})=>{
   const name=role?(role.description||'담당 역할'):'대표 담당 과제';
   const itemId=role?`my-role-${esc(role.id)}`:`my-lead-${esc(task.id)}`;
   const leadStatus=task.status?label(task.status):task.progress===1?'완료':'조율 중';
   return `<li class="list-item my-task-item" id="${itemId}" tabindex="-1">
    <div><p class="muted tiny">${path.map(esc).join(' › ')}</p><h4>${esc(name)}${role&&isLead?' <span class="pill">대표 담당</span>':''}</h4>
    <p class="tiny"><span class="pill">${priorityText[task.priority]||'보통'}</span> ${task.due_date?`마감 ${esc(task.due_date)}${task.due_date===today&&!completed?' · 오늘 마감':''}`:'마감일 없음'}</p></div>
    ${role?`<label>역할 상태${roleStatusControl(role,`${task.title} · ${name}`)}</label>`:`<div><p class="tiny">과제 상태 · ${esc(leadStatus)}</p><button type="button" class="ghost" data-action="task-detail" data-id="${esc(task.id)}" aria-label="${esc(task.title)} 과제 상세">과제 상세</button></div>`}
   </li>`;
  }).join('')}</ul></section>`:'';
  const remaining=groups.overdue.length+groups.dated.length+groups.undated.length;
  return `<section class="my-tasks" aria-labelledby="my-tasks-heading">
   <div class="row between my-tasks-heading"><h2 id="my-tasks-heading" tabindex="-1">내 할 일</h2>
   ${groups.done.length?`<button class="ghost" type="button" data-action="toggle-completed-roles" aria-pressed="${state.showCompletedRoles}">${state.showCompletedRoles?'완료한 할 일 숨기기':'완료한 할 일 보기'} (${groups.done.length})</button>`:''}</div>
   <p class="muted" role="status">미완료 ${remaining}개 · 완료 ${groups.done.length}개</p>
   ${remaining?section('기한 초과',groups.overdue)+section('마감 예정',groups.dated)+section('마감일 없음',groups.undated):
    `<p class="card empty">${groups.done.length?'진행할 할 일이 모두 완료됐어요.':'아직 배정된 과제나 역할이 없어요.'}</p>`}
   ${state.showCompletedRoles?section('완료한 할 일',groups.done,true):''}
  </section>`;
 }
 function showTaskView(view,roleId){
  state.tab='tasks';
  state.taskView=view;
  state.modal=null;
  recordView();
  render();
  const roleItem=roleId&&document.getElementById(`my-role-${roleId}`);
  (roleItem||$(view==='mine'?'#my-tasks-heading':view==='board'?'#workflow-heading':'#task-tree-heading'))?.focus();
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
  if(state.tab==='tasks'&&state.taskView==='board'){
   const control=[...document.querySelectorAll('.workflow-card .role-status')].find(input=>input.dataset.id===roleId);
   (control||$('#workflow-heading'))?.focus({preventScroll:true});
  }
  if(state.tab==='tasks'&&state.taskView==='mine'){
   const control=[...document.querySelectorAll('.my-tasks .role-status')].find(input=>input.dataset.id===roleId);
   (control||$('#my-tasks-heading'))?.focus({preventScroll:true});
  }
 }
 function checklistContent(task){
  if(!task)return '<p>과제를 찾을 수 없습니다.</p>';
  const items=(state.tasks.checklists||[]).filter(c=>c.task_id===task.id);
  const canToggle=task.can_manage||state.tasks.roles.some(r=>r.task_id===task.id&&r.member_id===mine());
  return `<p><b>${esc(task.title)}</b> · ${checklistCount(task)} 완료</p><p class="muted tiny">체크리스트는 세부 작업 확인용이며 역할 기반 진행률을 변경하지 않습니다.</p>
   <div class="list">${items.map(c=>`<div class="list-item" id="checklist-${esc(c.id)}" tabindex="-1"><div class="row between"><span>${c.checked?'✓ ':''}${esc(c.title)}</span>${canToggle?`<button type="button" class="small ghost" data-action="checklist-toggle" data-id="${esc(c.id)}" data-task-id="${esc(task.id)}" aria-pressed="${!!c.checked}">${c.checked?'완료 취소':'완료'}</button>`:''}</div>
   ${task.can_manage?`<details><summary>항목 편집</summary><form id="checklist-edit-${esc(c.id)}" data-id="${esc(c.id)}" data-task-id="${esc(task.id)}" data-version="${c.version}"><label>제목<input name="title" value="${esc(c.title)}" required maxlength="150"></label><div class="row"><button>저장</button><button type="button" class="danger small" data-action="checklist-delete" data-id="${esc(c.id)}" data-task-id="${esc(task.id)}">삭제</button></div></form></details>`:''}</div>`).join('')||'<p class="muted">체크리스트 항목이 없습니다.</p>'}</div>
   ${task.can_manage?`<form id="checklist-add" data-task-id="${esc(task.id)}"><label>새 항목<input name="title" required maxlength="150"></label><button>추가</button></form>`:''}`;
 }
 function quickTaskForm(task){
  if(!task)return '<p>과제를 찾을 수 없습니다.</p>';
  return `<form id="quick-task-form" data-id="${esc(task.id)}" data-version="${task.version}"><p><b>${esc(task.title)}</b></p><label>우선순위<select name="priority">${['low','normal','high'].map(p=>`<option value="${p}" ${p===task.priority?'selected':''}>${priorityText[p]}</option>`).join('')}</select></label>
   ${state.me.role==='owner'?`<label>대표 담당자<select name="lead_id"><option value="">없음</option>${activeMembers().map(m=>`<option value="${esc(m.id)}" ${m.id===task.lead_id?'selected':''}>${esc(m.nickname)}</option>`).join('')}</select></label>`:''}<button>저장</button></form>`;
 }
 async function moveWorkflow(taskId,status,expected){
  const task=state.tasks.tasks.find(t=>t.id===taskId);
  if(!task||!statuses.includes(status))return;
  const roles=workflowRoles(task);
  if(!roles.length){toast('이 과제는 현재 이동할 수 없습니다.',{error:true});return;}
  if(roles.every(r=>r.status===status))return;
  if(roles.length>1&&!confirm('이 과제의 배정된 모든 역할 상태를 변경할까요?'))return;
  await action(()=>api(`/projects/${pid()}/tasks/${taskId}/workflow`,'PATCH',{status,roles:expected||roles.map(r=>({id:r.id,version:r.version}))}));
  await refresh();
  $('#workflow-heading')?.focus({preventScroll:true});
 }
 let dragging=null;
 function dragStart(e){const button=e.target.closest?.('[data-workflow-drag]');if(!button||!e.dataTransfer)return;const task=state.tasks.tasks.find(t=>t.id===button.dataset.workflowDrag);const roles=task&&workflowRoles(task);if(!roles?.length){e.preventDefault();return;}dragging={taskId:task.id,roles:roles.map(r=>({id:r.id,version:r.version}))};e.dataTransfer.setData('text/plain',task.id);e.dataTransfer.effectAllowed='move';}
 function dragOver(e){const lane=e.target.closest?.('[data-workflow-lane]');if(dragging&&statuses.includes(lane?.dataset.workflowLane)){e.preventDefault();e.dataTransfer.dropEffect='move';}}
 async function drop(e){const lane=e.target.closest?.('[data-workflow-lane]');if(!dragging||!statuses.includes(lane?.dataset.workflowLane))return;e.preventDefault();const current=dragging;dragging=null;try{await moveWorkflow(current.taskId,lane.dataset.workflowLane,current.roles);}catch(error){toast(error.message,{error:true});}}
 function dragEnd(){dragging=null;}
 function modalContent(modal){
  if(modal.type==='task-detail')return taskDetailContent(state.tasks.tasks.find(t=>t.id===modal.taskId));
  if(modal.type==='checklist')return checklistContent(state.tasks.tasks.find(t=>t.id===modal.taskId));
  if(modal.type==='quick-task')return quickTaskForm(modal.data);
  if(modal.type==='dependencies')return dependencyForm(state.tasks.tasks.find(t=>t.id===modal.taskId));
  if(modal.type==='task')return taskForm(modal.data,modal.parentId);
  if(modal.type==='role')return roleForm(modal.data,modal.taskId);
  if(modal.type==='comments')return `<div id="comments-list">불러오는 중…</div>
   <form id="comment-form" data-id="${modal.taskId}"><label>댓글<textarea name="body" required></textarea></label><button>등록</button></form>`;
  if(modal.type==='history')return '<div id="history-list">불러오는 중…</div>';
  return '';
 }

 async function loadComments(taskId){
  try{
   const rows=await api(`/projects/${pid()}/comments/${taskId}`);
   if(state.modal?.type!=='comments'||state.modal.taskId!==taskId)return;
   $('#comments-list').innerHTML=rows.length
    ?rows.map(row=>`<div class="list-item" id="comment-${esc(row.id)}" tabindex="-1"><b>${esc(row.nickname)}</b> <small class="muted">${fmt(row.created_at)}</small><p>${esc(row.body)}</p></div>`).join('')
    :'댓글이 없습니다.';
  }catch(error){toast(error.message,{error:true})}
 }

 const activityLabel=key=>({created:'과제 생성',updated:'과제 편집',deadline_changed:'마감일 변경',dependency_added:'선행 과제 연결',dependency_removed:'선행 과제 해제',reordered:'순서 변경',role_assigned:'역할 추가',role_deleted:'역할 삭제',role_updated:'역할 편집',role_assignee_changed:'담당자 변경',role_status_changed:'역할 상태 변경',workflow_changed:'업무 흐름 이동',comment_added:'댓글 등록',checklist_added:'체크리스트 추가',checklist_deleted:'체크리스트 삭제',checklist_updated:'체크리스트 편집',checklist_checked:'체크리스트 완료',checklist_unchecked:'체크리스트 완료 취소'})[key]||key;
 async function loadHistory(taskId){
  try{
   const rows=await api(`/projects/${pid()}/tasks/${taskId}/activity`);
   if(state.modal?.type!=='history'||state.modal.taskId!==taskId)return;
   $('#history-list').innerHTML=rows.map(row=>`<div class="list-item">${esc(row.nickname||'프로젝트')} · ${esc(activityLabel(row.action))} · ${fmt(row.created_at)}${row.detail?`<p class="muted tiny">${esc(row.detail)}</p>`:''}</div>`).join('')||'이력이 없습니다.';
  }catch(error){toast(error.message,{error:true})}
 }

 async function submit(form,data){
  const {id,version,parent,task}=form.dataset;
  if(form.id.startsWith('workflow-move-')){await moveWorkflow(id,data.status);return true;}
  if(form.id==='quick-task-form'){
   await action(()=>api(`/projects/${pid()}/tasks/${id}`,'PATCH',{priority:data.priority,...(data.lead_id!==undefined?{lead_id:data.lead_id||null}:{}),version:Number(version)}));
   state.modal=state.modal?.returnToTask||null;await refresh();return true;
  }
  if(form.id==='checklist-add'||form.id.startsWith('checklist-edit-')){
   const path=`/projects/${pid()}/tasks/${form.dataset.taskId}/checklist`;
   if(id)await action(()=>api(path+'/'+id,'PATCH',{title:data.title,version:Number(version)}));
   else {form.dataset.requestId ||= createRequestId();await action(()=>api(path,'POST',{title:data.title,requestId:form.dataset.requestId}));}
   await refresh();return true;
  }
  if(form.id==='dependency-form'){
   await action(()=>api(`/projects/${pid()}/tasks/dependencies`,'POST',{task_id:id,predecessor_id:data.predecessor_id}));
   await refresh();
   return true;
  }
  if(form.id==='task-form'){
   form.dataset.requestId ||= createRequestId();
   const body={
    ...data,parent_id:parent||null,estimate:data.estimate===''?null:Number(data.estimate),
    requestId:form.dataset.requestId,...(data.lead_id!==undefined?{lead_id:data.lead_id||null}:{}),
   };
   const path=`/projects/${pid()}/tasks`;
   let result;
   if(id){
    result=await action(()=>api(`${path}/${id}`,'PATCH',{...body,version:Number(version)}));
   }else{
    try{result=await action(()=>api(path,'POST',body));}
    catch(error){
     if(!error.data?.needsRoleMove||!confirm('상위 과제에 있는 기존 담당 역할을 새 하위 과제로 이동할까요?'))throw error;
     result=await action(()=>api(path,'POST',{...body,move_roles:true}));
    }
   }
   state.modal=state.modal?.returnToTask||null;
   await refresh();
   if(result?.warning)toast(result.warning,{persistent:true});
   return true;
  }
  if(form.id==='role-form'){
   const body={...data,estimate:data.estimate===''?null:Number(data.estimate),member_id:data.member_id||null};
   const path=`/projects/${pid()}/roles`;
   if(id)await action(()=>api(`${path}/${id}`,'PATCH',{...body,version:Number(version)}));
   else {
    form.dataset.requestId ||= createRequestId();
    await action(()=>api(path,'POST',{...body,task_id:task,requestId:form.dataset.requestId}));
   }
   state.modal=state.modal?.returnToTask||null;
   await refresh();
   return true;
  }
  if(form.id==='comment-form'){
   form.dataset.requestId ||= createRequestId();
   await action(()=>api(`/projects/${pid()}/comments`,'POST',{task_id:id,body:data.body,requestId:form.dataset.requestId}));
   delete form.dataset.requestId;
   form.reset();
   await loadComments(id);
   return true;
  }
  return false;
 }

 async function click(a,x){
  const {id}=x.dataset;
  if(a==='show-task-view'){showTaskView(x.dataset.view,x.dataset.roleId);return true;}
  if(a==='toggle-completed-roles'){
   state.showCompletedRoles=!state.showCompletedRoles;
   render();
   $('[data-action="toggle-completed-roles"]')?.focus({preventScroll:true});
   return true;
  }
  if(a==='task-detail'){const task=state.tasks.tasks.find(t=>t.id===id);if(task)openModal({type:'task-detail',title:task.title,taskId:id},x);return true;}
  if(a==='task-checklist'){openModal({type:'checklist',title:'과제 체크리스트',taskId:id},x);return true;}
  if(a==='quick-task'){openModal({type:'quick-task',title:'빠른 과제 편집',data:state.tasks.tasks.find(t=>t.id===id)},x);return true;}
  if(a==='checklist-toggle'||a==='checklist-delete'){
   const item=(state.tasks.checklists||[]).find(c=>c.id===id&&c.task_id===x.dataset.taskId);
   if(!item)return true;
   const deleting=a==='checklist-delete';
   if(deleting&&!confirm('이 체크리스트 항목만 삭제할까요?'))return true;
   x.disabled=true;
   try{await action(()=>api(`/projects/${pid()}/tasks/${item.task_id}/checklist/${id}`,deleting?'DELETE':'PATCH',{version:item.version,...(deleting?{}:{checked:!item.checked})}));await refresh();}
   finally{x.disabled=false;}
   return true;
  }
  if(a==='task-dependencies'){
   openModal({type:'dependencies',title:'선행 과제 관리',taskId:id},x);
   return true;
  }
  if(a==='remove-dependency'){
   x.disabled=true;
   try{
    await action(()=>api(`/projects/${pid()}/tasks/dependencies`,'DELETE',{task_id:id,predecessor_id:x.dataset.predecessor}));
    await refresh();
   }finally{x.disabled=false;}
   return true;
  }
  if(a==='add-task'){openModal({type:'task',title:'새 과제'},x);return true;}
  if(a==='add-child'){openModal({type:'task',title:'하위 과제 추가',parentId:id},x);return true;}
  if(a==='edit-task'){
   openModal({type:'task',title:'과제 편집',data:state.tasks.tasks.find(task=>task.id===id)},x);
   return true;
  }
  if(a==='toggle-task'){
   if(state.collapsed.has(id))state.collapsed.delete(id);
   else state.collapsed.add(id);
   render();
   $(`[data-action="toggle-task"][data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
   return true;
  }
  if(a==='move-task'){
   const task=state.tasks.tasks.find(item=>item.id===id);
   const peers=state.tasks.tasks.filter(item=>item.parent_id===task.parent_id);
   const index=peers.findIndex(item=>item.id===id)+Number(x.dataset.dir);
   if(index<0||index>=peers.length)return true;
   await action(()=>api(`/projects/${pid()}/tasks/reorder`,'POST',{id,position:index}));
   await refresh();
   return true;
  }
  if(a==='delete-task'){
   const task=state.tasks.tasks.find(item=>item.id===id);
   const hasChildren=state.tasks.tasks.some(item=>item.parent_id===id);
   if(!confirm(`과제 “${task.title}”을 삭제할까요? ${hasChildren?'하위 과제와 역할도 함께 삭제됩니다.':''}`))return true;
   try{
    await action(()=>api(`/projects/${pid()}/tasks/${id}`,'DELETE',{version:task.version,confirm_descendants:true}));
    await refresh();
   }catch{}
   return true;
  }
  if(a==='add-role'){openModal({type:'role',title:'담당 역할 추가',taskId:id},x);return true;}
  if(a==='edit-role'){
   openModal({type:'role',title:'담당 역할 편집',data:state.tasks.roles.find(role=>role.id===id)},x);
   return true;
  }
  if(a==='delete-role'){
   if(!confirm('담당 역할을 삭제할까요?'))return true;
   await action(()=>api(`/projects/${pid()}/roles/${id}`,'DELETE',{version:Number(x.dataset.version)}));
   state.modal=state.modal?.returnToTask||null;
   await refresh();
   return true;
  }
  if(a==='comments'){
   openModal({type:'comments',title:'과제 댓글',taskId:id},x);
   await loadComments(id);
   return true;
  }
  if(a==='history'){
   openModal({type:'history',title:'변경 이력',taskId:id},x);
   await loadHistory(id);
   return true;
  }
  return false;
 }
 return {tasksView,deadlineText,nextDeadlineView,modalContent,changeStatus,submit,click,dragStart,dragOver,drop,dragEnd};
}
