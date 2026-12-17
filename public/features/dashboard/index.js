import {analysisWidget} from '../project-analysis.js';
import {projectOverviewWidget} from '../project-management.js';
import {addDays} from '../../shared/availability.js';
import {calendarSegments,calendarTime} from '../../calendar.js';
import {dateNow} from '../../view.js';
import {esc} from '../../view.js';
import {helpTip} from '../../shared/ui.js';
import {dashboardCharts} from './charts.js';
import {renderWidgetLayout,editWidgetLayout} from './layout.js';

export function actionWidgets(state,mine,due){
 const parents=new Set(state.tasks.tasks.map(t=>t.parent_id));
 const open=state.tasks.tasks.filter(t=>!parents.has(t.id)&&t.status!=='done');
 const own=new Set(state.tasks.roles.filter(r=>r.member_id===mine&&r.status!=='done').map(r=>r.task_id));
 const days=new Map(due.map(t=>[t.id,t.days]));
 const urgent=open.filter(t=>own.has(t.id)&&(t.priority==='high'||(days.has(t.id)&&days.get(t.id)<=3))).sort((a,b)=>(days.get(a.id)??Infinity)-(days.get(b.id)??Infinity)||Number(b.priority==='high')-Number(a.priority==='high'));
 const waiting=open.filter(t=>t.blocked_by?.length);
 const list=(items,empty)=>items.length?'<ul>'+items.slice(0,5).map(t=>'<li>'+esc(t.title)+(t.due_date?' · '+esc(t.due_date):'')+'</li>').join('')+'</ul>':'<p class="muted">'+empty+'</p>';
 const members=state.project.members.filter(m=>m.active).map(m=>({name:m.nickname,count:state.tasks.roles.filter(r=>r.member_id===m.id&&r.status!=='done').length})).sort((a,b)=>b.count-a.count);
 return [{id:'urgent-own',title:'내 우선 처리 과제',size:3,html:'<section class="card"><h2>내 우선 처리 과제 ('+urgent.length+')</h2>'+list(urgent,'우선 처리할 과제가 없습니다.')+'<button class="link" data-action="show-task-view" data-view="mine">내 할 일 보기</button></section>'},{id:'waiting',title:'선행 작업 대기',size:3,html:'<section class="card"><h2>선행 작업 대기 ('+waiting.length+')</h2>'+list(waiting,'선행 작업을 기다리는 과제가 없습니다.')+'<button class="link" data-action="show-task-view" data-view="board">업무 흐름 보기</button></section>'},{id:'workload',title:'팀원별 남은 역할',size:3,html:'<section class="card"><h2>팀원별 남은 역할</h2><p class="muted tiny">완료하지 않은 역할 수 (예상 시간 아님)</p>'+ (members.map(m=>'<div class="row between"><span>'+esc(m.name)+'</span><b>'+m.count+'개</b></div>').join('')||'<p class="muted">팀원이 없습니다.</p>')+'</section>'}];
}
export function dailyWidgets(state,member,date){
 const events=calendarSegments(state.schedules,member,date).sort((a,b)=>a.start-b.start||a.end-b.end);
 const notices=(state.notifications||[]).filter(n=>!n.read_at).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
 return [{id:'today-agenda',title:'오늘의 일정',size:3,html:`<section class="card"><h2>오늘의 일정 (${events.length})</h2><p class="muted">${esc(date)}</p>${events.map(e=>`<div class="list-item"><b>${calendarTime(e.start)}–${calendarTime(e.end)}</b> · ${esc(e.title)} <span class="muted tiny">${e.source==='meeting'?'확정 회의':({available:'가능',unavailable:'불가능',avoid:'기피'}[e.status]||'일정')}</span></div>`).join('')||'<p class="muted">등록된 일정이 없습니다.</p>'}<button class="link" data-tab="mine">내 일정 보기</button></section>`},{id:'unread-notices',title:'미확인 알림',size:3,html:`<section class="card"><h2>미확인 알림 (${notices.length})</h2>${notices.slice(0,5).map(n=>`<div class="list-item">${esc(n.body)}</div>`).join('')||'<p class="muted">미확인 알림이 없습니다.</p>'}<button class="link" data-action="open-notices">전체 알림 보기</button></section>`}];
}
export function weeklyWidget(state,date){
 const start=addDays(date,-6);
 const parents=new Set(state.tasks.tasks.map(t=>t.parent_id));
 const tasks=state.tasks.tasks.filter(t=>!parents.has(t.id));
 const recent=Array.from({length:7},(_,i)=>{
  const day=addDays(start,i);
  const created=tasks.filter(t=>t.created_at?.slice(0,10)===day).length;
  const updated=state.tasks.roles.filter(r=>r.updated_at?.slice(0,10)===day).length;
  return {day,created,updated};
 });
 return {id:'weekly-activity',title:'최근 7일 업무 활동',size:3,html:`<section class="card"><h2>최근 7일 업무 활동</h2><p class="muted tiny">현재 남아 있는 과제의 생성일과 역할의 마지막 수정일 기준이며, 전체 변경 이력은 아닙니다.</p><table class="table"><thead><tr><th scope="col">날짜</th><th scope="col">새 과제</th><th scope="col">수정된 역할</th></tr></thead><tbody>${recent.map(d=>`<tr><th scope="row">${esc(d.day.slice(5))}</th><td>${d.created}</td><td>${d.updated}</td></tr>`).join('')}</tbody></table></section>`};
}
export function createDashboard({state,mine,pid,deadlines,submissionProgress,submitted,requestedPeriod,progressBar,meetingFeature,taskFeature,render}){
let editing=false;
function view(){const roles=state.tasks.roles.filter(r=>r.member_id===mine()),due=deadlines(),unassigned=state.tasks.tasks.filter(t=>t.status==='unassigned');const charts=dashboardCharts(state);const widgets=[{id:'progress',title:'전체 진행률',size:1,html:`<section class="card"><div class="help-heading"><h2>전체 진행률</h2>${helpTip("완료한 담당 역할을 기준으로 계산합니다. 시간 추정치가 아닙니다.")}</div>${progressBar(state.tasks.progress)}</section>`},{id:'roles',title:'내 진행 중 역할',size:1,html:`<section class="card"><h2>내 진행 중 역할</h2><div class="stat">${roles.filter(r=>r.status==='doing').length}</div><span class="muted">전체 ${roles.length}개</span><div><button class="link" data-action="show-task-view" data-view="mine">내 할 일 보기</button></div></section>`},{id:'soon',title:'마감 임박',size:1,html:`<section class="card"><h2>마감 임박</h2><div class="stat">${due.filter(t=>t.days>=0&&t.days<=3).length}</div><span class="muted tiny">3일 이내</span><div><button type="button" class="link" data-action="dashboard-deadline" data-deadline="soon">마감 임박 과제 보기</button></div></section>`},{id:'late',title:'기한 초과',size:1,html:`<section class="card"><h2>기한 초과</h2><div class="stat">${due.filter(t=>t.days<0).length}</div><div><button type="button" class="link" data-action="dashboard-deadline" data-deadline="late">기한 초과 과제 보기</button></div></section>`},{id:'unassigned',title:'미배정 과제',size:1,html:`<section class="card"><h2>미배정 과제</h2><div class="stat">${unassigned.length}</div></section>`},{id:'tasks',title:'과제 상태',size:3,html:charts[0]},{id:'members',title:'팀원별 역할 진행률',size:3,html:charts[1]},{id:'meeting',title:'다가오는 회의',size:3,html:meetingFeature.nextMeetingView()},{id:'deadline',title:'다가오는 마감',size:3,html:taskFeature.nextDeadlineView()},...actionWidgets(state,mine(),due),...dailyWidgets(state,mine(),dateNow()),analysisWidget(state.analytics),weeklyWidget(state,dateNow()),projectOverviewWidget(state.project)];return `${state.me.role==='owner'?submissionProgress():''}<div class="onboard row between"><span>${submitted(mine())?'가능 시간을 제출했어요.':requestedPeriod()?'방장이 요청한 기간의 가능 시간을 제출해 주세요.':'이번 주 가능 시간을 제출해 회의 시간을 정해 보세요.'}</span><button class="ghost" data-action="open-availability">${submitted(mine())?'제출한 시간 확인':'가능 시간 제출'}</button></div>`+renderWidgetLayout(widgets,scope(),editing)}
const scope=()=>JSON.stringify([pid(),mine()]);
function click(a,x){if(a==='dashboard-edit'){editing=!editing;render();return true}if(a.startsWith('dashboard-widget-')){editWidgetLayout(scope(),a.slice(17),x.dataset.id);render();return true}return false}
return {view,click};}
