import {esc,label} from '../../view.js';
import {helpTip} from '../../shared/ui.js';
import {dashboardCharts} from './charts.js';
import {renderWidgetLayout,editWidgetLayout} from './layout.js';
export function createDashboard({state,mine,pid,deadlines,submitted,requestedPeriod,progressBar,meetingFeature,taskFeature,render}){
let editing=false;
function deadlineWidget(id,title,tasks,empty){
 const items=[...tasks].sort((a,b)=>a.days-b.days||a.title.localeCompare(b.title,'ko'));
 return {id,title,size:3,html:`<section class="card deadline-widget">
  <div class="row between"><h2>${title}</h2><span class="pill">${items.length}개</span></div>
  ${items.length?`<ul class="deadline-list">${items.slice(0,3).map(task=>{
   const owners=state.tasks.roles.filter(role=>role.task_id===task.id&&role.member_id)
    .map(role=>state.project.members.find(member=>member.id===role.member_id)?.nickname).filter(Boolean);
   const timing=task.days<0?`${-task.days}일 초과`:task.days===0?'오늘':`D-${task.days}`;
   return `<li><div><button type="button" class="link deadline-task-link" data-action="open-task-summary" data-id="${esc(task.id)}">${esc(task.title)}</button><div class="muted tiny">${esc([...new Set(owners)].join(', ')||'담당자 미배정')} · ${label(task.status)}</div></div>
    <div class="deadline-list-date"><span class="pill ${id==='late'?'late':''}">${timing}</span><time datetime="${esc(task.due_date)}">${esc(task.due_date)}</time></div></li>`;
  }).join('')}</ul>`:`<p class="muted">${empty}</p>`}
  <button type="button" class="link" data-action="dashboard-deadline" data-deadline="${id}">${title} 과제 보기</button>
 </section>`};
}
function view(){const roles=state.tasks.roles.filter(r=>r.member_id===mine()),due=deadlines(),unassigned=state.tasks.tasks.filter(t=>t.status==='unassigned');const charts=dashboardCharts(state);const widgets=[
 deadlineWidget('soon','마감 임박',due.filter(t=>t.days>=0&&t.days<=3),'3일 이내에 마감하는 미완료 과제가 없습니다.'),
 deadlineWidget('late','기한 초과',due.filter(t=>t.days<0),'기한을 넘긴 미완료 과제가 없습니다.'),
 {id:'tasks',title:'과제 상태',size:3,html:charts[0]},
 {id:'members',title:'팀원별 역할 진행률',size:3,html:charts[1]},
 {id:'progress',title:'역할 기준 진행률',size:1,html:`<section class="card"><div class="help-heading"><h2>역할 기준 진행률</h2>${helpTip("완료한 담당 역할을 기준으로 계산합니다. 시간 추정치가 아닙니다.")}</div>${progressBar(state.tasks.progress)}</section>`},{id:'roles',title:'내 진행 중 역할',size:1,html:`<section class="card"><h2>내 진행 중 역할</h2><div class="stat">${roles.filter(r=>r.status==='doing').length}</div><span class="muted">전체 ${roles.length}개</span><div><button class="link" data-action="show-task-view" data-view="mine">내 할 일 보기</button></div></section>`},{id:'unassigned',title:'미배정 과제',size:1,html:`<section class="card"><h2>미배정 과제</h2><div class="stat">${unassigned.length}</div></section>`},{id:'meeting',title:'다가오는 회의',size:3,html:meetingFeature.nextMeetingView()},{id:'deadline',title:'다가오는 마감',size:3,html:taskFeature.nextDeadlineView()}];const hasSubmitted=submitted(mine());
 const personalAvailability=`<div class="onboard row between">
  <span>${hasSubmitted?'가능 시간을 제출했어요.':requestedPeriod()?'방장이 요청한 기간의 가능 시간을 제출해 주세요.':'이번 주 가능 시간을 제출해 회의 시간을 정해 보세요.'}</span>
  <button class="${hasSubmitted?'ghost':''}" data-action="open-availability">${hasSubmitted?'제출한 시간 확인':'가능 시간 제출'}</button>
 </div>`;
 return personalAvailability+renderWidgetLayout(widgets,scope(),editing)}
const scope=()=>JSON.stringify([pid(),mine()]);
function click(a,x){if(a==='dashboard-edit'){editing=!editing;render();return true}if(a.startsWith('dashboard-widget-')){editWidgetLayout(scope(),a.slice(17),x.dataset.id);render();return true}return false}
return {view,click};}
