import {analysisWidget} from '../project-analysis.js';
import {projectOverviewWidget} from '../project-management.js';
import {addDays} from '../../shared/availability.js';
import {calendarSegments,calendarTime} from '../../calendar.js';
import {dateNow} from '../../view.js';
import {esc,label} from '../../view.js';
import {helpTip} from '../../shared/ui.js';
import {dashboardCharts} from './charts.js';
import {organizeMyWork} from '../tasks.js';
import {renderWidgetLayout,editWidgetLayout} from './layout.js';

export function actionWidgets(state,mine,due,today=dateNow()){
 const parents=new Set(state.tasks.tasks.map(t=>t.parent_id));
 const open=state.tasks.tasks.filter(t=>!parents.has(t.id)&&t.status!=='done');
 const groups=organizeMyWork(state.tasks.tasks,state.tasks.roles,mine,today);
 const own=new Map([...groups.overdue,...groups.dated,...groups.undated].map(({task})=>[task.id,task]));
 const days=new Map(due.map(t=>[t.id,t.days]));
 // The global deadline widget is leaf-only; coordination may include parents.
 for(const task of own.values())if(task.due_date&&!days.has(task.id))
  days.set(task.id,Math.round((Date.parse(task.due_date+'T12:00Z')-Date.parse(today+'T12:00Z'))/86400000));
 const urgent=[...own.values()].filter(t=>t.priority==='high'||(days.has(t.id)&&days.get(t.id)<=3)).sort((a,b)=>(days.get(a.id)??Infinity)-(days.get(b.id)??Infinity)||Number(b.priority==='high')-Number(a.priority==='high'));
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
 return {id:'weekly-activity',title:'최근 7일 업무 활동',size:3,html:`<section class="card"><div class="help-heading"><h2>최근 7일 업무 활동</h2>${helpTip("현재 남아 있는 과제의 생성일과 역할의 마지막 수정일 기준이며, 전체 변경 이력은 아닙니다.")}</div><table class="table"><thead><tr><th scope="col">날짜</th><th scope="col">새 과제</th><th scope="col">수정된 역할</th></tr></thead><tbody>${recent.map(d=>`<tr><th scope="row">${esc(d.day.slice(5))}</th><td>${d.created}</td><td>${d.updated}</td></tr>`).join('')}</tbody></table></section>`};
}
export function deadlineWidget(state,id,title,tasks,empty){
 const late=id==="late-detail";
 const items=[...tasks].sort((a,b)=>a.days-b.days||a.title.localeCompare(b.title,'ko'));
 return {id,title,size:3,html:`<section class="card deadline-widget">
  <div class="row between"><h2>${title}</h2><span class="pill">${items.length}개</span></div>
  ${items.length?`<ul class="deadline-list">${items.map(task=>{
   const owners=state.tasks.roles.filter(role=>role.task_id===task.id&&role.member_id)
    .map(role=>state.project.members.find(member=>member.id===role.member_id)?.nickname).filter(Boolean);
   const timing=task.days<0?`${-task.days}일 초과`:task.days===0?'오늘':`D-${task.days}`;
   return `<li><div><b>${esc(task.title)}</b><div class="muted tiny">${esc([...new Set(owners)].join(', ')||'담당자 미배정')} · ${label(task.status)}</div></div>
    <div class="deadline-list-date"><span class="pill ${late?'late':''}">${timing}</span><time datetime="${esc(task.due_date)}">${esc(task.due_date)}</time></div></li>`;
  }).join('')}</ul>`:`<p class="muted">${empty}</p>`}
  <button type="button" class="link" data-action="dashboard-deadline" data-deadline="${late?'late':'soon'}">${title} 과제 보기</button>
 </section>`};
}

export function createDashboard({state,mine,pid,deadlines,submissionProgress,submitted,requestedPeriod,progressBar,meetingFeature,taskFeature,render}){
let editing=false;
function view(){const groups=organizeMyWork(state.tasks.tasks,state.tasks.roles,mine(),dateNow()),due=deadlines(),unassigned=state.tasks.tasks.filter(t=>t.status==='unassigned');const charts=dashboardCharts(state);const metric=(id,title,value,detail,action='',help='')=>({id,title,size:1,html:`<section class="card dashboard-metric"><div class="help-heading"><h2>${title}</h2>${help?helpTip(help):''}</div><div class="stat">${value}</div><div class="metric-detail">${detail||''}</div>${action}</section>`});
 const ownOpen=groups.overdue.length+groups.dated.length+groups.undated.length;
 const ratio=state.tasks.progress;
 const all=[
  metric('progress','전체 진행률',ratio==null?'—':Math.round(ratio*100)+'%',ratio==null?'등록된 과제 없음':`<progress class="progress" value="${Math.round(ratio*100)}" max="100" aria-label="과제 진행률"></progress>`,'','완료한 담당 역할을 기준으로 계산합니다. 시간 추정치가 아닙니다.'),
  metric('roles','내 할 일',ownOpen,'전체 '+(ownOpen+groups.done.length)+'개','<button class="link metric-action" data-action="show-task-view" data-view="mine">내 할 일 보기</button>'),
  metric('soon','마감 임박',due.filter(t=>t.days>=0&&t.days<=3).length,'3일 이내','<button type="button" class="link metric-action" data-action="dashboard-deadline" data-deadline="soon" aria-label="마감 임박 과제 보기">과제 보기</button>'),
  metric('late','기한 초과',due.filter(t=>t.days<0).length,'','<button type="button" class="link metric-action" data-action="dashboard-deadline" data-deadline="late" aria-label="기한 초과 과제 보기">과제 보기</button>'),
  metric('unassigned','미배정 과제',unassigned.length,''),
  deadlineWidget(state,'soon-detail','마감 임박 상세',due.filter(t=>t.days>=0&&t.days<=3),'3일 이내에 마감하는 미완료 과제가 없습니다.'),
  deadlineWidget(state,'late-detail','기한 초과 상세',due.filter(t=>t.days<0),'기한을 넘긴 미완료 과제가 없습니다.'),
  {id:'tasks',title:'과제 상태',size:3,html:charts[0]},
  {id:'members',title:'팀원별 역할 진행률',size:3,html:charts[1]},
  {id:'meeting',title:'다가오는 회의',size:3,html:meetingFeature.nextMeetingView()},
  {id:'deadline',title:'다가오는 마감',size:3,html:taskFeature.nextDeadlineView()},
  ...actionWidgets(state,mine(),due),...dailyWidgets(state,mine(),dateNow()),analysisWidget(state.analytics),weeklyWidget(state,dateNow()),projectOverviewWidget(state.project)
 ];
 const defaults=['progress','roles','soon','late','today-agenda','urgent-own','meeting','unread-notices','tasks','members'];
 const order=new Map(defaults.map((id,i)=>[id,i]));
 const widgets=all.map(w=>({...w,hidden:!order.has(w.id)})).sort((a,b)=>(order.get(a.id)??99)-(order.get(b.id)??99));
 const confirmed=submitted(mine());
 const personalAction=`<button type="button" class="ghost" data-action="open-availability">${confirmed?'내 제출 시간 확인':'가능 시간 제출'}</button>`;
 const availability=state.me.role==='owner'?submissionProgress(personalAction):`<div class="onboard row between"><span>${confirmed?'내 가용 시간 제출 완료':requestedPeriod()?'요청된 가용 시간을 제출하세요.':'이번 주 가용 시간을 제출하세요.'}</span>${personalAction}</div>`;
 return `<div class="dashboard-availability">${availability}</div>`+renderWidgetLayout(widgets,scope(),editing);
}

const scope=()=>JSON.stringify([pid(),mine()]);
function click(a,x){if(a==='dashboard-edit'){editing=!editing;render();return true}if(a.startsWith('dashboard-widget-')){editWidgetLayout(scope(),a.slice(17),x.dataset.id);render();return true}return false}
return {view,click};}
