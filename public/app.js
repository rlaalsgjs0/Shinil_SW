import { calendarWeek, hasConfirmedPeriod, slotState, weekPeriod } from './shared/availability.js';
import { APP_NAME } from './config.js';
import { $, esc, priorityText, dateNow, hm, week, fmt, label, createRequestId, meetingGroup } from './view.js';
import { createScheduleFeature } from './features/schedule.js';
import { createMeetingFeature } from './features/meetings.js';
import { createTaskFeature, roleStatusControl } from './features/tasks.js';
document.title=APP_NAME;
const inviteCode=()=>new URLSearchParams(location.hash.slice(1)).get('invite')||'';
const requestedPeriod=()=>{
 const request=state.project?.availability_request;
 return request?.end_date>=dateNow()?request:null;
};
const availabilityPeriod=()=>requestedPeriod()||weekPeriod(dateNow());
const submitted=(id,period=availabilityPeriod())=>hasConfirmedPeriod(state.schedules.confirmations,id,period);
const state={me:null,project:null,tab:'dashboard',taskView:'all',meetingView:'upcoming',showCompletedRoles:false,schedules:null,tasks:null,meetings:null,notifications:null,prefs:{},selected:[],required:[],selectionInitialized:false,heatDate:dateNow(),mobileDay:dateNow(),recommend:null,recommendNeedsRefresh:false,meetingDraft:null,createResult:null,modal:null,save:'',scheduleSelectionMode:false,selectedSchedules:{},scheduleDeleting:false,scheduleDeleteRequest:null,collapsed:new Set(),filter:{}};
let toastTimer, invitePreview, loadVersion=0, polling=false, pendingActions=0;
const editedForms=new WeakSet();
function canPoll(){
 return !document.hidden&&state.me&&!inviteCode()&&!state.modal&&!state.scheduleDeleting&&!pendingActions&&
  !document.activeElement?.closest('input,textarea,select,button:focus-visible,a:focus-visible,summary:focus-visible,[contenteditable]')&&
  ![...document.forms].some(form=>editedForms.has(form));
}
function toast(text){$('#toast').innerHTML=`<div>${esc(text)}</div>`;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').innerHTML='',4500)}
function save(text,error=false){state.save=text;const x=$('#save-status');if(x){x.textContent=text;x.className=`save-status${error?' error':''}`}}
async function api(path,method='GET',body){const opts={method,credentials:'same-origin',headers:{}};if(body!==undefined){opts.headers['content-type']='application/json';opts.body=JSON.stringify(body)}let r;try{r=await fetch('/api'+path,opts)}catch{throw Error('네트워크 연결에 실패했습니다. 다시 시도하세요.')}let data;try{data=await r.json()}catch{throw Error('서버 응답을 읽지 못했습니다. 다시 시도하세요.')}if(!r.ok)throw Object.assign(Error(data.error||'요청에 실패했습니다.'),{status:r.status,data});return data}
async function action(fn){pendingActions++;save('저장 중…');try{const x=await fn();save('저장 완료');return x}catch(e){save('저장 실패 · 다시 시도하세요',true);toast(e.message);e.reported=true;throw e}finally{pendingActions--}}
const pid=()=>state.me?.project_id;
function calendarSchedulePath(projectId,view){
 const {tab,mobileDay,heatDate,recommend}=view;
 const {startDate,endDate}=tab==='mine'?calendarWeek(mobileDay,1):
  tab==='team'?calendarWeek(heatDate):calendarWeek(dateNow());
 const query=new URLSearchParams({start_date:startDate,end_date:endDate});
 if(tab==='mine')query.set('include_own','1');
 if(recommend){
  query.set('recommend_start',recommend.options.startDate);
  query.set('recommend_end',recommend.options.endDate);
 }
 return `/projects/${projectId}/schedules?${query}`;
}
function checkRecommendation(schedules){
 if(state.recommend&&schedules.recommendRevision!==state.recommend.revision){
  state.recommend=null;
  state.recommendNeedsRefresh=true;
 }
}
async function navigateCalendar(changes){
 const version=++loadVersion;
 const next={...state,...changes};
 pendingActions++;
 try{
  const schedules=await api(calendarSchedulePath(pid(),next));
  if(version!==loadVersion)return false;
  Object.assign(state,changes,{schedules});
  if(state.recommend===next.recommend)checkRecommendation(schedules);
  render();
  return true;
 }catch(error){
  if(version===loadVersion){render();toast(error.message);}
  return false;
 }finally{pendingActions--}
}
async function load({background=false}={}){
 const version=++loadVersion,me=await api('/me');
 const canApply=()=>version===loadVersion&&(!background||canPoll());
 if(!canApply())return;
 if(!me){state.me=null;render();return}
 const p=me.project_id;
 const root=`/projects/${p}`;
 const projectRequest=api(root);
 const view={...state};
 const schedulesRequest=(async()=>{
  if(view.tab==='mine'&&state.project?.id!==p){
   const incoming=await projectRequest;
   const today=dateNow();
   const period=incoming.availability_request;
   view.mobileDay=period?.end_date>=today?period.start_date:today;
  }
  return api(calendarSchedulePath(p,view));
 })();
 const [project,schedules,tasks,meetings,notifications,prefs]=await Promise.all([
  projectRequest,schedulesRequest,...['/tasks','/meetings','/notifications','/preferences'].map(suffix=>api(root+suffix)),
 ]);
 if(!canApply())return;
 const snapshot={me,project,schedules,tasks,meetings,notifications,prefs};
 const now=Date.now();
 const meetingGroupChanged=['team','dashboard'].includes(state.tab)&&state.meetingViewRenderedAt&&meetings.some(meeting=>
  meetingGroup(meeting,state.meetingViewRenderedAt)!==meetingGroup(meeting,now));
 if(background&&!meetingGroupChanged&&(!state.recommend||state.recommend.revision===schedules.recommendRevision)&&Object.entries(snapshot).every(([key,value])=>JSON.stringify(state[key])===JSON.stringify(value)))return;
 if(state.me?.id!==me.id||state.project?.id!==p){
  Object.assign(state,{selectionInitialized:false,selected:[],required:[],recommend:null,recommendNeedsRefresh:false,meetingDraft:null,invite:null,recommendDraft:null,recommendAdvancedOpen:false,taskView:'all',meetingView:'upcoming',showCompletedRoles:false});
 }
 const priorProject=state.project?.id;
 Object.assign(state,snapshot);
 if(priorProject!==p&&state.tab==='mine')state.mobileDay=view.mobileDay;
 const active=new Set(project.members.filter(member=>member.active).map(member=>member.id));
 if(!state.selectionInitialized){
  state.selected=prefs.selected?.length?prefs.selected:[...active];
  state.required=prefs.required||[];
  state.selectionInitialized=true;
 }
 state.selected=state.selected.filter(id=>active.has(id));
 state.required=state.required.filter(id=>state.selected.includes(id));
 if(state.recommend&&state.recommend.selected.some(id=>!active.has(id))){
  state.recommend=null;
  state.recommendNeedsRefresh=true;
 }
 if(state.recommend===view.recommend)checkRecommendation(schedules);
 render();
}
const member=id=>{const m=state.project?.members.find(x=>x.id===id);return m?m.nickname:'미배정'};
const mine=()=>state.me?.id;
const activeMembers=()=>state.project.members.filter(x=>x.active);
function nav(){const links=[['dashboard','대시보드'],['mine','내 시간표'],['team','팀 시간표'],['tasks','과제·역할'],['progress','진행 현황'],['settings','설정']];return links.map(([key,title])=>`<button data-tab="${key}" class="${state.tab===key?'active':''}">${title}</button>`).join('')}
function render(){const app=$('#app'),heatScroll=app.querySelector('.heat-scroll')?.scrollLeft,calendarScroll=[...app.querySelectorAll('.calendar-scroll')].map(el=>({top:el.scrollTop,left:el.scrollLeft}));if(!state.me||inviteCode()){app.innerHTML=authView();return}app.innerHTML=`<div class="app-shell" ${state.modal?'inert':''}><aside class="sidebar"><div><div class="brand">${esc(APP_NAME)}</div><div class="project-name">${esc(state.project?.name||'')}</div></div><nav class="nav">${nav()}</nav><div class="side-foot">${esc(state.me.nickname)} · ${state.me.role==='owner'?'방장':'조원'}<br><button class="link" data-action="logout" style="color:#cbdcfb">로그아웃</button></div></aside><main class="main"><header class="page"><h1>${({dashboard:'대시보드',mine:'내 시간표',team:'팀 시간표와 회의',tasks:'과제와 역할',progress:'진행 현황',settings:'프로젝트 설정'})[state.tab]}</h1><span id="save-status" class="save-status">${esc(state.save)}</span></header>${({dashboard:dashboardView,mine:mineView,team:teamView,tasks:tasksView,progress:progressPage,settings:settingsView})[state.tab]()}</main></div><nav class="bottom-nav" ${state.modal?'inert':''}>${nav()}</nav>${state.modal?modalView():''}`;if(state.recommendDraft){
 const form=app.querySelector('#recommend-form');
 if(form)for(const [name,value] of Object.entries(state.recommendDraft)){
  const input=form.elements.namedItem(name);
  if(!input)continue;
  if(input.type==='checkbox')input.checked=value;else input.value=value;
 }
}
app.querySelectorAll('.calendar-scroll').forEach((el,i)=>{if(calendarScroll[i]){el.scrollTop=calendarScroll[i].top;el.scrollLeft=calendarScroll[i].left}});
 const heat=app.querySelector('.heat-scroll');
 if(heat&&heatScroll!==undefined)heat.scrollLeft=heatScroll;
 if(state.modal)$('#modal-title')?.focus();
}
function authView(){
 const invite=inviteCode();
 if(invite&&!state.createResult)return inviteView(invite);
 return `<div class="auth"><div class="auth-head"><h1>${esc(APP_NAME)}</h1><p class="muted">팀 프로젝트의 시간과 역할을 한곳에서 맞춰 보세요.</p></div>${state.createResult?`<div class="card success"><h2>접속 정보 보관</h2><p>개인 복구 코드는 새 기기에서 본인 계정을 찾는 데 사용합니다. 남에게 공개하지 마세요. 새로고침 전 안전한 곳에 저장하세요.</p><div class="recovery"><b>복구 코드</b><br><code>${esc(state.createResult.recoveryCode)}</code></div><div class="row" style="margin-top:12px"><button data-copy="${esc(state.createResult.recoveryCode)}">복구 코드 복사</button><button data-action="enter">프로젝트로 이동</button></div>${state.createResult.inviteCode?`<p>초대 코드는 팀원이 참여할 때만 사용합니다.</p><div class="recovery"><b>초대 코드</b><br><code>${esc(state.createResult.inviteCode)}</code></div><div class="row" style="margin-top:12px"><button class="ghost" data-copy="${esc(state.createResult.inviteCode)}">코드 복사</button><button class="ghost" data-copy="${esc(location.origin+'/#invite='+encodeURIComponent(state.createResult.inviteCode))}">초대 링크 복사</button></div>`:''}</div>`:`<div class="auth-grid"><section class="card"><h2>새 프로젝트 만들기</h2><form id="create-form"><label>프로젝트 이름<input name="name" required maxlength="100" placeholder="예: 캡스톤 디자인"></label><label>내 닉네임<input name="nickname" required maxlength="40" placeholder="팀에서 사용할 이름"></label><label>설명 (선택)<textarea name="description" placeholder="프로젝트 목표를 적어 주세요"></textarea></label><label>목표 종료일 (선택)<input type="date" name="goal_date"></label><button>프로젝트 생성</button></form></section><div class="stack"><section class="card"><h2>초대 코드로 참여</h2><form id="join-form"><label>초대 코드<input name="code" required value="${esc(invite)}" autocomplete="off"></label><label>내 닉네임<input name="nickname" required maxlength="40"></label><button>참여하기</button></form></section><section class="card"><h2>기존 계정 복구</h2><p class="muted tiny">닉네임만으로는 계정에 접속할 수 없습니다.</p><form id="recover-form"><label>개인 복구 코드<input name="code" required autocomplete="off"></label><button class="ghost">복구하기</button></form></section></div></div>`}</div>`}
function inviteView(code){
 const preview=invitePreview?.code===code?invitePreview:null;
 const heading=preview?.name?`${esc(preview.name)} 초대`:'프로젝트 초대';
 return `<main class="auth auth-invite"><section class="card stack">
  <div><p class="muted">${esc(APP_NAME)}</p><h1>${heading}</h1>
  <p>프로젝트에 참여하고 이번 주 가능 시간을 제출해 회의 시간을 정하세요.</p></div>
  ${!preview?'<p role="status">초대 확인 중…</p>':preview.error?
    `<p role="alert">${esc(preview.error)}</p>`:preview.alreadyMember?
    '<button data-action="leave-invite" data-tab-target="mine">이번 주 가능 시간 입력</button>':
    `<form id="join-form"><input type="hidden" name="code" value="${esc(code)}">
    <label>내 닉네임<input name="nickname" required maxlength="40" autocomplete="nickname"></label>
    <button>참여하고 시간 입력</button></form>`}
  <button class="ghost" data-action="leave-invite">${state.me?'내 프로젝트로 돌아가기':'다른 코드로 참여 또는 계정 복구'}</button>
 </section></main>`;
}
async function loadInvite(){
 const code=inviteCode();
 if(!code)return;
 invitePreview=null;
 render();
 let preview;
 try{preview=await api('/invite/preview','POST',{code});}
 catch(error){preview={error:error.message};}
 if(inviteCode()!==code)return;
 invitePreview={code,...preview};
 render();
}
function progressBar(value){return value===null?'<span class="muted">등록된 과제 없음</span>':`<div class="row"><b>${Math.round(value*100)}%</b><div class="progress" style="flex:1"><span style="width:${Math.round(value*100)}%"></span></div></div>`}
function deadlines(){const today=dateNow();return state.tasks.tasks.filter(t=>t.due_date&&t.status!=='done'&&!state.tasks.tasks.some(x=>x.parent_id===t.id)).map(t=>({...t,days:Math.round((new Date(`${t.due_date}T12:00Z`)-new Date(`${today}T12:00Z`))/86400000)}))}
function dashboardView(){const roles=state.tasks.roles.filter(r=>r.member_id===mine()),due=deadlines(),unassigned=state.tasks.tasks.filter(t=>t.status==='unassigned');
return `${state.me.role==='owner'?submissionProgress():''}<div class="onboard row between"><span>${submitted(mine())?'가능 시간을 제출했어요.':requestedPeriod()?'방장이 요청한 기간의 가능 시간을 제출해 주세요.':'이번 주 가능 시간을 제출해 회의 시간을 정해 보세요.'}</span><button class="ghost" data-action="open-availability">내 가능 시간 보기</button></div><div class="grid">${meetingFeature.nextMeetingView()}${taskFeature.nextDeadlineView()}</div><div class="grid dashboard-summary"><section class="card"><h2>전체 진행률</h2>${progressBar(state.tasks.progress)}<p class="muted tiny">완료한 담당 역할을 기준으로 계산합니다. 시간 추정치가 아닙니다.</p></section><section class="card"><h2>내 진행 중 역할</h2><div class="stat">${roles.filter(r=>r.status==='doing').length}</div><span class="muted">전체 ${roles.length}개</span><div><button class="link" data-action="show-task-view" data-view="mine">내 할 일 보기</button></div></section><section class="card"><h2>마감 임박</h2><div class="stat">${due.filter(t=>t.days>=0&&t.days<=3).length}</div><span class="muted tiny">3일 이내</span></section><section class="card"><h2>기한 초과</h2><div class="stat">${due.filter(t=>t.days<0).length}</div></section><section class="card"><h2>미배정 과제</h2><div class="stat">${unassigned.length}</div></section></div><section class="card" style="margin-top:16px"><h2>내 알림</h2>${state.notifications.length?state.notifications.slice(0,8).map(n=>`<div class="list-item row between"><div>${n.read_at?'':'● '}${esc(n.body)} <small class="muted">${fmt(n.created_at)}</small></div>${n.read_at?'':`<button class="small ghost" data-action="read-notice" data-id="${n.id}">읽음</button>`}</div>`).join(''):'새 알림이 없습니다.'}</section>`}
function taskForm(t={},parentId=''){return `<form id="task-form" data-id="${t.id||''}" data-version="${t.version||''}" data-parent="${parentId}"><label>제목<input name="title" value="${esc(t.title||'')}" required maxlength="150"></label><label>설명<textarea name="description">${esc(t.description||'')}</textarea></label><div class="form-row"><label>우선순위<select name="priority">${['low','normal','high'].map(x=>`<option value="${x}" ${t.priority===x?'selected':''}>${priorityText[x]}</option>`).join('')}</select></label><label>시작 예정일<input type="date" name="start_date" value="${esc(t.start_date||'')}"></label><label>목표 완료일<input type="date" name="target_date" value="${esc(t.target_date||'')}"></label><label>최종 마감일<input type="date" name="due_date" value="${esc(t.due_date||'')}"></label><label>예상 소요 시간<input type="number" name="estimate" min="0" step="0.5" value="${esc(t.estimate??'')}"></label></div><label>참고 링크<input type="url" name="link" value="${esc(t.link||'')}"></label>${state.me.role==='owner'?`<label>대표 담당자 (상위 과제 조율)<select name="lead_id"><option value="">없음</option>${activeMembers().map(m=>`<option value="${m.id}" ${t.lead_id===m.id?'selected':''}>${esc(m.nickname)}</option>`).join('')}</select></label>`:''}<button>저장</button></form>`}
function taskTree(){const tasks=state.tasks.tasks,roles=state.tasks.roles;function renderTask(t,depth,index,siblingCount){const children=tasks.filter(x=>x.parent_id===t.id),rs=roles.filter(x=>x.task_id===t.id),collapsed=state.collapsed.has(t.id),pct=t.progress===null?'':`${Math.round(t.progress*100)}%`,due=t.due_date?deadlineText(t):'';return `<div class="task depth-${depth}"><div class="row between"><div><button class="link small" data-action="toggle-task" data-id="${t.id}">${children.length?(collapsed?'▶':'▼'):'•'}</button><span class="task-title">${esc(t.title)}</span> <span class="pill ${t.status||'todo'}">${children.length?'상위 과제':label(t.status)}</span> <span class="pill">${priorityText[t.priority]}</span> ${pct?`<span class="muted tiny">${pct} 완료</span>`:''}</div><div class="row">${t.can_manage?`
 <button class="small ghost" data-action="add-child" data-id="${t.id}" ${depth>=2?'disabled':''}>하위 추가</button>
 <button class="small ghost" data-action="edit-task" data-id="${t.id}">편집</button>
 <button class="small ghost" data-action="move-task" data-id="${t.id}" data-dir="-1" aria-label="위로 이동" ${index===0?'disabled':''}>↑</button>
 <button class="small ghost" data-action="move-task" data-id="${t.id}" data-dir="1" aria-label="아래로 이동" ${index===siblingCount-1?'disabled':''}>↓</button>
 ${t.can_delete?`<button class="small danger" data-action="delete-task" data-id="${t.id}" data-version="${t.version}">삭제</button>`:''}`:''}</div></div>${t.description?`<p class="muted tiny">${esc(t.description)}</p>`:''}<div class="tiny muted">${t.target_date?'목표 '+t.target_date+' · ':''}${t.due_date?'최종 마감 '+t.due_date+' '+due:''}${t.lead_id?' · 대표 '+esc(member(t.lead_id)):''}${t.link?` · <a href="${esc(t.link)}" target="_blank" rel="noopener">참고 링크</a>`:''}</div>${!children.length?`<div class="list">${rs.length?rs.map(r=>`<div class="role row between"><div><b>${esc(member(r.member_id))}</b> · ${esc(r.description||'담당 역할')} <span class="pill ${r.status}">${label(r.status)}</span> <span class="muted tiny">${r.estimate??'시간 미입력'}${r.estimate==null?'':'시간'}</span></div><div class="row">${r.member_id===mine()||state.me.role==='owner'?roleStatusControl(r,`${t.title} · ${r.description||'담당 역할'}`):''}${state.me.role==='owner'?`<button class="small ghost" data-action="edit-role" data-id="${r.id}">편집</button>`:''}</div></div>`).join(''):'<span class="muted tiny">미배정</span>'}</div>${state.me.role==='owner'?`<button class="small ghost" data-action="add-role" data-id="${t.id}">담당 역할 추가</button>`:''}`:''}<div class="row"><button class="link small" data-action="comments" data-id="${t.id}">댓글</button><button class="link small" data-action="history" data-id="${t.id}">변경 이력</button></div>${collapsed?'':children.map((child,index)=>renderTask(child,depth+1,index,children.length)).join('')}</div>`}return tasks.filter(t=>!t.parent_id).map((task,index,roots)=>renderTask(task,0,index,roots.length)).join('')}
function deadlineText(t){const diff=Math.round((new Date(`${t.due_date}T12:00Z`)-new Date(`${dateNow()}T12:00Z`))/86400000);return t.status==='done'?'':diff<0?`<span class="pill late">${-diff}일 지연</span>`:diff===0?'<span class="pill review">오늘 마감</span>':`<span class="pill">${diff}일 남음</span>`}
function tasksView(){
 const mine=state.taskView==='mine';
 return `<nav class="row task-view-nav" aria-label="과제 보기 방식">
  <button type="button" class="${mine?'ghost':''}" data-action="show-task-view" data-view="all" aria-pressed="${!mine}">전체 과제</button>
  <button type="button" class="${mine?'':'ghost'}" data-action="show-task-view" data-view="mine" aria-pressed="${mine}">내 할 일</button>
 </nav>${mine?taskFeature.myTasksView():`
  <div class="row between task-view-toolbar"><h2 id="task-tree-heading" tabindex="-1">전체 과제</h2><button data-action="add-task">새 과제</button></div>
  <p class="muted tiny">담당 역할은 말단 과제에 배정합니다.</p>
  ${state.tasks.tasks.length?taskTree():'<div class="card empty">아직 등록된 과제가 없습니다. 새 과제를 추가해 주세요.</div>'}
 `}`;
}
function roleForm(r={},taskId=''){return `<form id="role-form" data-id="${r.id||''}" data-task="${taskId||r.task_id||''}" data-version="${r.version||''}"><label>담당자<select name="member_id"><option value="">미배정</option>${activeMembers().map(m=>`<option value="${m.id}" ${r.member_id===m.id?'selected':''}>${esc(m.nickname)}</option>`).join('')}</select></label><label>구체적인 역할<input name="description" value="${esc(r.description||'')}" placeholder="예: 그래프 제작"></label><label>예상 소요 시간<input type="number" name="estimate" min="0" step="0.5" value="${esc(r.estimate??'')}"></label><button>저장</button>${r.id?`<button type="button" class="danger" data-action="delete-role" data-id="${r.id}" data-version="${r.version}">역할 삭제</button>`:''}</form>`}
function settingsView(){const p=state.project;return `<div class="cols"><div class="stack"><section class="card"><h2>프로젝트 정보</h2>${state.me.role==='owner'?`<form id="project-form"><label>이름<input name="name" value="${esc(p.name)}" required></label><label>설명<textarea name="description">${esc(p.description)}</textarea></label><label>목표 종료일<input type="date" name="goal_date" value="${esc(p.goal_date||'')}"></label><label class="check"><input type="checkbox" name="invite_open" ${p.invite_open?'checked':''}>신규 참여 허용</label><button>설정 저장</button></form>`:`<p>${esc(p.description||'설명 없음')}</p><p>목표 종료일: ${p.goal_date||'미설정'}</p>`}</section><section class="card"><h2>초대</h2><p class="muted tiny">초대 코드는 프로젝트 참여용입니다. 개인 복구 코드와 다릅니다.</p><span class="pill ${p.invite_open?'available':'unavailable'}">${p.invite_open?'참여 가능':'참여 중단'}</span>${state.me.role==='owner'?`<p>보안상 기존 초대 코드는 다시 표시하지 않습니다. 새 코드를 발급하면 이전 코드는 무효가 됩니다.</p><div class="row"><button data-action="rotate-invite">코드·링크 재발급</button><button class="danger" data-action="close-invite">신규 참여 중단</button></div>${state.invite?`<div class="recovery"><code>${esc(state.invite)}</code></div><div class="row"><button class="ghost" data-copy="${esc(state.invite)}">코드 복사</button><button class="ghost" data-copy="${esc(location.origin+'/#invite='+encodeURIComponent(state.invite))}">링크 복사</button></div>`:''}`:''}</section></div><div class="stack"><section class="card"><h2>멤버 관리</h2>${activeMembers().map(m=>`<div class="list-item row between"><div><b>${esc(m.nickname)}</b> <span class="pill">${m.role==='owner'?'방장':'조원'}</span> </div>${state.me.role==='owner'&&m.role!=='owner'?`<button class="small danger" data-action="remove-member" data-id="${m.id}">제외</button>`:m.id===mine()&&m.role!=='owner'?`<button class="small danger" data-action="leave">탈퇴</button>`:''}</div>`).join('')}${state.me.role==='owner'&&p.inactive_member_count?`<p class="muted tiny">${p.inactive_member_count}명의 기존 탈퇴·제외 멤버 기록이 남아 있습니다.</p><button class="danger" data-action="cleanup-members">기존 개인 기록 영구 삭제</button>`:''}</section><section class="card"><h2>최근 변경 이력</h2><div id="audit-list" class="list"><button class="ghost" data-action="load-audit">이력 불러오기</button></div></section></div></div>`}
function progressPage(){
 const f=state.filter,tasks=state.tasks.tasks,roles=state.tasks.roles,leaves=tasks.filter(t=>!tasks.some(x=>x.parent_id===t.id));
 const inGroup=t=>{let x=t;while(x){if(x.id===f.group)return true;x=tasks.find(y=>y.id===x.parent_id)}return false};
 const picked=f.members||[];
 const filtered=leaves.filter(t=>!f.search||t.title.toLowerCase().includes(f.search.toLowerCase())).filter(t=>!f.status||t.status===f.status).filter(t=>!f.priority||t.priority===f.priority).filter(t=>!f.group||inGroup(t)).filter(t=>!f.unassigned||t.status==='unassigned').filter(t=>!picked.length||roles.some(r=>r.task_id===t.id&&picked.includes(r.member_id))).filter(t=>{if(!f.deadline)return true;const x=deadlines().find(y=>y.id===t.id);return x&&(f.deadline==='late'?x.days<0:x.days>=0&&x.days<=3)});
 const groups=tasks.filter(t=>tasks.some(x=>x.parent_id===t.id));
 const workload=activeMembers().map(m=>{const own=roles.filter(r=>r.member_id===m.id),open=own.filter(r=>r.status!=='done');return {m,done:own.length-open.length,total:own.length,open:open.length,hours:open.reduce((v,r)=>v+(r.estimate||0),0),unknown:open.filter(r=>r.estimate==null).length}});
 return `<section class="card"><h2>과제 필터</h2><div class="form-row"><label>제목 검색<input id="filter-search" value="${esc(f.search||'')}"></label><label>상태<select id="filter-status"><option value="">전체</option>${['unassigned','todo','doing','review','done','blocked'].map(x=>`<option value="${x}" ${f.status===x?'selected':''}>${label(x)}</option>`).join('')}</select></label><label>우선순위<select id="filter-priority"><option value="">전체</option>${['low','normal','high'].map(x=>`<option value="${x}" ${f.priority===x?'selected':''}>${priorityText[x]}</option>`).join('')}</select></label><label>마감<select id="filter-deadline"><option value="">전체</option><option value="soon" ${f.deadline==='soon'?'selected':''}>3일 이내</option><option value="late" ${f.deadline==='late'?'selected':''}>기한 초과</option></select></label><label>상위 과제<select id="filter-group"><option value="">전체</option>${groups.map(t=>`<option value="${t.id}" ${f.group===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label></div><div class="row" style="margin-top:12px"><button class="small ghost" data-action="filter-mine">내 과제</button><button class="small ghost" data-action="filter-all">전체 보기</button><label class="check"><input id="filter-unassigned" type="checkbox" ${f.unassigned?'checked':''}>미배정만</label></div><h3 style="margin-top:14px">담당 팀원 (여러 명 선택 가능)</h3><div class="member-checks">${activeMembers().map(m=>`<label><input class="progress-member" type="checkbox" value="${m.id}" ${picked.includes(m.id)?'checked':''}>${esc(m.nickname)}</label>`).join('')}</div></section><div class="cols" style="margin-top:16px"><section class="card"><h2>사람별 작업량</h2><p class="muted tiny">완료 전 역할 수와 역할별 남은 예상 시간입니다. 자동으로 담당자를 변경하지 않습니다.</p><table class="table"><tr><th>팀원</th><th>역할</th><th>시간</th></tr>${workload.map(w=>`<tr><td>${esc(w.m.nickname)}<div class="muted tiny">완료 ${w.done}/${w.total}</div></td><td>${w.open}</td><td>${w.hours}시간${w.unknown?`<div class="muted tiny">시간 미입력 ${w.unknown}개</div>`:''}</td></tr>`).join('')}</table><h3 style="margin-top:22px">상위 과제</h3>${groups.map(t=>`<div class="list-item row between"><b>${esc(t.title)}</b><span>${t.progress==null?'등록된 과제 없음':Math.round(t.progress*100)+'% 완료'}</span></div>`).join('')||'<p class="muted">상위 과제가 없습니다.</p>'}</section><section class="card"><h2>과제 현황</h2>${progressBar(state.tasks.progress)}<p class="muted tiny">말단 과제의 완료 역할 비율을 평균합니다. 시간 기반 추정치가 아닙니다.</p><div class="list">${filtered.length?filtered.map(t=>`<div class="list-item"><div class="row between"><b>${esc(t.title)}</b><span class="pill ${t.status}">${label(t.status)}</span></div><div class="muted tiny">${Math.round((t.progress||0)*100)}% 완료 · ${priorityText[t.priority]}${t.due_date?' · '+t.due_date+' '+deadlineText(t):''}</div><div class="tiny">${roles.filter(r=>r.task_id===t.id).map(r=>`${esc(member(r.member_id))}: ${esc(r.description||'담당')} (${label(r.status)})`).join(' · ')||'담당자 재지정 필요 / 미배정'}</div></div>`).join(''):'조건에 맞는 과제가 없습니다.'}</div></section></div>`
}
function modalView(){const m=state.modal;if(!m)return '';let content='';if(m.type==='schedule')content=scheduleForm(m.data||{});if(m.type==='quick-busy')content=quickBusyForm(m.date);if(m.type==='meeting-share')content=meetingShareForm(m.data);if(m.type==='task')content=taskForm(m.data||{},m.parentId||'');if(m.type==='role')content=roleForm(m.data||{},m.taskId||'');if(m.type==='heat'){const states=state.selected.map(id=>({id,status:slotState(state.schedules,id,m.date,m.min,m.min+30)}));content=`<p><b>${m.date} ${hm(m.min)}~${hm(m.min+30)}</b></p>${['available','unavailable','avoid','unknown'].map(x=>`<p><span class="pill ${x}">${label(x)}</span> ${states.filter(a=>a.status===x).map(a=>esc(member(a.id))).join(', ')||'없음'}</p>`).join('')}`;}if(m.type==='meeting'){const {items,options}=state.recommend,r=items[m.index];content=`<p><b>${r.date} ${r.start}~${r.end}</b></p><p>실제 참석 대상자를 확인하세요. 저장 직전 최신 일정과 회의 충돌을 다시 확인합니다.</p><form id="meeting-form" data-index="${m.index}"><label>회의 제목<input name="title" required value="${esc(state.meetingDraft?.title??'팀 회의')}" maxlength="150"></label><label>간단한 안건<textarea name="agenda">${esc(state.meetingDraft?.agenda??'')}</textarea><div class="member-checks">${r.attending.map(id=>`<label><input type="checkbox" name="attendee" value="${id}" checked ${options.required.includes(id)?'disabled':''}>${esc(member(id))}${options.required.includes(id)?' · 필수':''}</label>`).join('')}</div><button>회의 확정</button></form>`}if(m.type==='meeting-edit'){const d=m.data,date=d.start_at.slice(0,10),end=d.end_at.slice(0,10)>date?'00:00':d.end_at.slice(11,16);content=`<form id="meeting-edit-form" data-id="${d.id}" data-version="${d.version}"><label>제목<input name="title" value="${esc(d.title)}" required></label><label>안건<textarea name="agenda">${esc(d.agenda)}</textarea></label><div class="form-row"><label>날짜<input type="date" name="date" value="${date}" required></label><label>시작<input type="time" name="start" step="1800" value="${d.start_at.slice(11,16)}" required></label><label>종료<input type="time" name="end" step="1800" value="${end}" required></label></div><h3>참석 대상</h3><div class="member-checks">${activeMembers().map(x=>`<label><input type="checkbox" name="attendee" value="${x.id}" ${d.attendees.includes(x.id)?'checked':''}>${esc(x.nickname)}</label>`).join('')}</div><p class="muted tiny">시간·참석자 변경은 저장 직전에 최신 일정과 충돌을 다시 확인합니다.</p><button>저장</button></form>`}if(m.type==='comments'){content=`<div id="comments-list">불러오는 중…</div><form id="comment-form" data-id="${m.taskId}"><label>댓글<textarea name="body" required></textarea></label><button>등록</button></form>`}if(m.type==='history'){content='<div id="history-list">불러오는 중…</div>'}return `<div class="modal-wrap"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header><h2 id="modal-title" tabindex="-1">${esc(m.title||'상세')}</h2><button data-action="close-modal" aria-label="닫기">×</button></header>${content}</div></div>`}
function rememberEdit(event){
 const form=event.target.form;
 if(!form)return;
 editedForms.add(form);
 if(form.id!=='recommend-form')return;
 const input=event.target;
 if(input.name)state.recommendDraft={...state.recommendDraft,[input.name]:input.type==='checkbox'?input.checked:input.value};
}
function formData(form){return Object.fromEntries(new FormData(form).entries())}
function openModal(modal,trigger){
 state.modal={...modal,trigger:trigger?.dataset?{...trigger.dataset}:null};
 render();
 if(modal.type==='comments')loadComments(modal.taskId);
 if(modal.type==='history')loadHistory(modal.taskId);
}
function closeModal(){
 const trigger=state.modal.trigger;
 state.modal=null;
 render();
 const opener=trigger&&[...document.querySelectorAll('[data-action]')].find(el=>
  el.getClientRects().length&&Object.entries(trigger).every(([key,value])=>el.dataset[key]===value));
 if(opener){opener.focus();return;}
 const heading=$('.page h1');
 if(heading){
  heading.tabIndex=-1;
  heading.focus();
 }
}
document.addEventListener('keydown',e=>{
 if(!state.modal||e.defaultPrevented)return;
 if(e.key==='Escape'){
  e.preventDefault();
  closeModal();
  return;
 }
 if(e.key!=='Tab')return;
 const controls=[...document.querySelectorAll('.modal :is(button,input,select,textarea,a[href])')]
  .filter(el=>!el.matches(':disabled')&&el.tabIndex>=0&&el.getClientRects().length);
 const first=controls[0],last=controls.at(-1),active=document.activeElement;
 if(e.shiftKey&&(active===first||!controls.includes(active))){
  e.preventDefault();
  last?.focus();
 }else if(!e.shiftKey&&active===last){
  e.preventDefault();
  first?.focus();
 }
});
async function refresh(){await load()}
async function loadComments(taskId){try{const rows=await api(`/projects/${pid()}/comments/${taskId}`);const el=$('#comments-list');if(el)el.innerHTML=rows.length?rows.map(x=>`<div class="list-item"><b>${esc(x.nickname)}</b> <span class="muted tiny">${fmt(x.created_at)}</span><p>${esc(x.body)}</p></div>`).join(''):'댓글이 없습니다.'}catch(e){toast(e.message)}}
async function loadHistory(taskId){try{const rows=await api(`/projects/${pid()}/audit`),el=$('#history-list');if(el)el.innerHTML=rows.filter(x=>x.entity_id===taskId).map(x=>`<div class="list-item">${esc(x.nickname||'프로젝트')} · ${esc(x.action)} · ${fmt(x.created_at)}</div>`).join('')||'이력이 없습니다.'}catch(e){toast(e.message)}}
const accessRequestIds=new Map();
async function accessRequestId(path,data){
 const payload=JSON.stringify([path,data.code.trim(),data.nickname?.trim()??null]);
 const now=Date.now();
 for(const [oldKey,value] of accessRequestIds)if(value.expires<=now)accessRequestIds.delete(oldKey);
 if(!crypto.subtle){
  // On HTTP, keep retries in memory without storing the raw code in sessionStorage.
  const entry=accessRequestIds.get(payload)??{id:createRequestId(),expires:now+600000};
  accessRequestIds.set(payload,entry);
  return entry.id;
 }
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
 const key='teamtime-access:'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 let entry=accessRequestIds.get(key);
 try{
  const stored=JSON.parse(sessionStorage.getItem('teamtime-access-requests')||'{}');
  for(const [oldKey,value] of Object.entries(stored))if(value.expires<=now)delete stored[oldKey];
  entry=stored[key]??entry;
  if(!entry||entry.expires<=now)entry={id:createRequestId(),expires:now+600000};
  stored[key]=entry;
  sessionStorage.setItem('teamtime-access-requests',JSON.stringify(stored));
 }catch{
  if(!entry||entry.expires<=now)entry={id:createRequestId(),expires:now+600000};
 }
 accessRequestIds.set(key,entry);
 return entry.id;
}
document.addEventListener('toggle',e=>{
 const details=e.target;
 if(details.id==='recommend-advanced'&&details.isConnected)state.recommendAdvancedOpen=details.open;
},true);
document.addEventListener('invalid',e=>{
 const details=e.target.closest('#recommend-advanced');
 if(details){details.open=true;state.recommendAdvancedOpen=true;}
},true);
document.addEventListener('submit',async e=>{const form=e.target;if(!form.id)return;e.preventDefault();const data=formData(form),button=form.querySelector('button[type=submit],button:not([type])');if(button)button.disabled=true;try{
 if(await scheduleFeature.submit(form,data)||await meetingFeature.submit(form,data))return;
 if(form.id==='create-form'){form.dataset.requestId ||= createRequestId();const x=await action(()=>api('/projects','POST',{...data,requestId:form.dataset.requestId}));state.createResult=x;state.me=null;render();return}
 if(form.id==='join-form'){const x=await action(async()=>api('/join','POST',{...data,requestId:await accessRequestId('/join',data)}));state.joinRecoveryCode=x.recoveryCode;state.tab='mine';state.mobileDay=dateNow();
  history.replaceState(null,'',location.pathname+location.search);
  await load();return}
 if(form.id==='recover-form'){const x=await action(async()=>api('/recover','POST',{...data,requestId:await accessRequestId('/recover',data)}));state.createResult=x;state.me=null;render();return}
 if(form.id==='task-form'){form.dataset.requestId ||= createRequestId();const body={...data,parent_id:form.dataset.parent||null,estimate:data.estimate===''?null:Number(data.estimate),requestId:form.dataset.requestId,...(data.lead_id!==undefined?{lead_id:data.lead_id||null}:{})};let result;if(form.dataset.id){result=await action(()=>api(`/projects/${pid()}/tasks/${form.dataset.id}`,'PATCH',{...body,version:Number(form.dataset.version)}))}else{try{result=await action(()=>api(`/projects/${pid()}/tasks`,'POST',body))}catch(err){if(err.data?.needsRoleMove&&confirm('상위 과제에 있는 기존 담당 역할을 새 하위 과제로 이동할까요?'))result=await action(()=>api(`/projects/${pid()}/tasks`,'POST',{...body,move_roles:true}));else throw err}}state.modal=null;await refresh();if(result?.warning)toast(result.warning);return}
 if(form.id==='role-form'){const body={...data,estimate:data.estimate===''?null:Number(data.estimate),member_id:data.member_id||null};if(form.dataset.id)await action(()=>api(`/projects/${pid()}/roles/${form.dataset.id}`,'PATCH',{...body,version:Number(form.dataset.version)}));else await action(()=>api(`/projects/${pid()}/roles`,'POST',{...body,task_id:form.dataset.task}));state.modal=null;await refresh();return}
 if(form.id==='comment-form'){await action(()=>api(`/projects/${pid()}/comments`,'POST',{task_id:form.dataset.id,body:data.body}));form.reset();await loadComments(form.dataset.id);return}
 if(form.id==='project-form'){await action(()=>api(`/projects/${pid()}`,'PATCH',{...data,goal_date:data.goal_date||null,invite_open:!!data.invite_open,version:state.project.version}));await refresh();return}
 }catch(err){if(form.id==='join-form'&&err.status===404){form.querySelector('.invite-error')?.remove();form.insertAdjacentHTML('afterbegin',`<div class="alert error invite-error">초대 코드가 잘못되었거나 참여가 중단되었습니다. 방장에게 새 코드를 요청하세요.</div>`)}if(!err.reported){save('저장 실패 · 다시 시도하세요',true);toast(err.message)}}finally{if(button)button.disabled=false}});
document.addEventListener('change',async e=>{const x=e.target;rememberEdit(e);if(x.classList.contains('schedule-select-checkbox')){toggleScheduleSelection(x.dataset.id,x.checked);return}if(x.id==='schedule-kind'){syncScheduleForm(x.closest('form'));return}if(x.classList.contains('member-select')){state.selected=[...document.querySelectorAll('.member-select:checked')].map(x=>x.value);state.required=state.required.filter(id=>state.selected.includes(id));state.recommend=null;render()}else if(x.classList.contains('required-select')){
 state.required=[...document.querySelectorAll('.required-select:checked')].map(x=>x.value);
 state.recommend=null;$('#recommend-results')?.remove();
 }
 else if(x.closest('#recommend-form')){state.recommend=null;$('#recommend-results')?.remove();}else if(x.classList.contains('progress-member')){state.filter.members=[...document.querySelectorAll('.progress-member:checked')].map(x=>x.value);render()}else if(x.id==='heat-date'){if(x.value)await navigateCalendar({heatDate:x.value});else render()}else if(x.id==='mobile-day'||x.id==='personal-week'){if(x.value)await navigateCalendar({mobileDay:x.value});else render()}else if(x.classList.contains('role-status')){await taskFeature.changeStatus(x)}else if(x.id.startsWith('filter-')){state.filter[x.id.slice(7)]=x.type==='checkbox'?x.checked:x.value;render()}});
document.addEventListener('input',e=>{rememberEdit(e);if(e.target.id==='filter-search'){state.filter.search=e.target.value;const pos=e.target.selectionStart;render();const input=$('#filter-search');input.focus();input.setSelectionRange(pos,pos)}});
document.addEventListener('click',async e=>{const tab=e.target.closest('[data-tab]');if(tab){const next=tab.dataset.tab;if(next==='mine'||next==='team'){
 const changes={tab:next,modal:null};
 if(next==='mine'&&state.tab!=='mine'&&requestedPeriod())changes.mobileDay=requestedPeriod().start_date;
 await navigateCalendar(changes);
 }else{loadVersion++;state.tab=next;state.modal=null;render();}return}const copy=e.target.closest('[data-copy]');if(copy){try{await navigator.clipboard.writeText(copy.dataset.copy);toast('복사했습니다.')}catch{toast('복사할 수 없습니다. 텍스트를 직접 선택해 주세요.')}return}const x=e.target.closest('[data-action]');if(!x)return;const a=x.dataset.action;try{
 if(taskFeature.click(a,x)||await scheduleFeature.click(a,x)||await meetingFeature.click(a,x))return;
 if(a==='enter'){
  state.createResult=null;await load();return;
 }
 if(a==='leave-invite'){
  history.replaceState(null,'',location.pathname+location.search);
  if(x.dataset.tabTarget){state.tab=x.dataset.tabTarget;state.mobileDay=dateNow();}
  await load();return;
 }
 if(a==='logout'){await api('/logout','POST',{});Object.assign(state,{me:null,project:null,createResult:null,joinRecoveryCode:null,tab:'dashboard',taskView:'all',meetingView:'upcoming',showCompletedRoles:false,recommend:null,recommendNeedsRefresh:false,meetingDraft:null,recommendDraft:null,recommendAdvancedOpen:false,invite:null,selectionInitialized:false,selected:[],required:[],scheduleSelectionMode:false,selectedSchedules:{},scheduleDeleteRequest:null});render();return}
 if(a==='close-modal'){closeModal();return}
 if(a==='filter-mine'){state.filter.members=[mine()];state.filter.unassigned=false;render();return}
 if(a==='filter-all'){state.filter={};render();return}
 if(a==='add-task'){openModal({type:'task',title:'새 과제'},x);return}
 if(a==='add-child'){openModal({type:'task',title:'하위 과제 추가',parentId:x.dataset.id},x);return}
 if(a==='edit-task'){openModal({type:'task',title:'과제 편집',data:state.tasks.tasks.find(t=>t.id===x.dataset.id)},x);return}
 if(a==='toggle-task'){state.collapsed.has(x.dataset.id)?state.collapsed.delete(x.dataset.id):state.collapsed.add(x.dataset.id);render();return}
 if(a==='move-task'){const t=state.tasks.tasks.find(t=>t.id===x.dataset.id),peers=state.tasks.tasks.filter(y=>y.parent_id===t.parent_id),index=peers.findIndex(y=>y.id===t.id)+Number(x.dataset.dir);if(index<0||index>=peers.length)return;await action(()=>api(`/projects/${pid()}/tasks/reorder`,'POST',{id:t.id,position:index}));await refresh();return}
 if(a==='delete-task'){const t=state.tasks.tasks.find(t=>t.id===x.dataset.id),desc=state.tasks.tasks.filter(y=>y.parent_id===t.id).length;if(!confirm(`과제 “${t.title}”을 삭제할까요? ${desc?'하위 과제와 역할도 함께 삭제됩니다.':''}`))return;try{await action(()=>api(`/projects/${pid()}/tasks/${t.id}`,'DELETE',{version:t.version,confirm_descendants:true}));await refresh()}catch{}return}
 if(a==='add-role'){openModal({type:'role',title:'담당 역할 추가',taskId:x.dataset.id},x);return}
 if(a==='edit-role'){openModal({type:'role',title:'담당 역할 편집',data:state.tasks.roles.find(r=>r.id===x.dataset.id)},x);return}
 if(a==='delete-role'){if(!confirm('담당 역할을 삭제할까요?'))return;await action(()=>api(`/projects/${pid()}/roles/${x.dataset.id}`,'DELETE',{version:Number(x.dataset.version)}));state.modal=null;await refresh();return}
 if(a==='comments'){openModal({type:'comments',title:'과제 댓글',taskId:x.dataset.id},x);return}
 if(a==='history'){openModal({type:'history',title:'변경 이력',taskId:x.dataset.id},x);return}
 if(a==='read-notice'){await action(()=>api(`/projects/${pid()}/notifications/${x.dataset.id}/read`,'POST',{}));await refresh();return}
 if(a==='rotate-invite'){if(!confirm('새 초대 코드를 발급하면 이전 코드는 사용할 수 없습니다. 계속할까요?'))return;const r=await action(()=>api(`/projects/${pid()}/invite/rotate`,'POST',{}));state.invite=r.inviteCode;await refresh();return}
 if(a==='close-invite'){if(!confirm('신규 참여를 중단할까요?'))return;await action(()=>api(`/projects/${pid()}/invite/close`,'POST',{}));await refresh();return}
 if(a==='remove-member'||a==='leave'){
  const name=a==='leave'?state.me.nickname:member(x.dataset.id);
  if(!confirm(`${name} 님의 계정과 프로젝트 개인 기록을 영구 삭제할까요?\n\n시간표, 담당 역할, 댓글, 알림과 관련 변경 이력이 삭제됩니다. 공동 과제·회의는 남고 이 멤버의 작성자·담당자·참석자 연결은 제거됩니다. 기존 복구 코드로 되돌릴 수 없습니다.`))return;
  await action(()=>api(`/projects/${pid()}/members/${a==='leave'?mine():x.dataset.id}`,'DELETE',{confirm_permanent:true}));
  if(a==='leave'){state.joinRecoveryCode=null;state.me=null;state.project=null;state.schedules=null;state.tasks=null;state.meetings=null;state.notifications=null;state.createResult=null;state.selected=[];state.required=[];state.selectionInitialized=false;state.selectedSchedules={};state.scheduleSelectionMode=false;state.modal=null;render()}
  else{state.recommend=null;await refresh()}
  return;
 }
 if(a==='cleanup-members'){
  if(!confirm('이 프로젝트에 남아 있는 기존 탈퇴·제외 멤버의 계정, 시간표, 담당 역할, 댓글, 알림과 관련 변경 이력을 영구 삭제할까요? 공동 과제·회의는 유지하고 해당 멤버의 연결을 제거합니다. 이 작업은 복구할 수 없습니다.'))return;
  const result=await action(()=>api(`/projects/${pid()}/members/cleanup`,'POST',{confirm_permanent:true}));state.recommend=null;await refresh();toast(`${result.deleted}명의 기존 개인 기록을 정리했습니다.`);return;
 }
 if(a==='load-audit'){const rows=await api(`/projects/${pid()}/audit`),el=$('#audit-list');if(el)el.innerHTML=rows.length?rows.map(r=>`<div class="list-item tiny">${esc(r.nickname||'프로젝트')} · ${esc(r.entity)} ${esc(r.action)} · ${fmt(r.created_at)}</div>`).join(''):'이력이 없습니다.';return}
 }catch(err){toast(err.message)}});
const scheduleFeature=createScheduleFeature(state,{api,action,pid,mine,render,refresh,navigateCalendar,toast,save,openModal,availabilityPeriod,requestedPeriod,submitted});
const {mineView,scheduleForm,quickBusyForm,syncScheduleForm,toggleScheduleSelection}=scheduleFeature;
const meetingFeature=createMeetingFeature(state,{api,action,pid,mine,member,activeMembers,availabilityPeriod,requestedPeriod,submitted,render,refresh,navigateCalendar,toast,openModal});
const {teamView,submissionProgress,meetingShareForm}=meetingFeature;
const taskFeature=createTaskFeature(state,{mine,render,api,action,pid,refresh,save});

window.addEventListener('hashchange',()=>{if(inviteCode())loadInvite();else render();});
load().then(loadInvite).catch(e=>{$('#app').innerHTML=`<div class="auth"><div class="card error"><h2>${e.status===403?'접근 권한이 없습니다':'불러오지 못했습니다'}</h2><p>${esc(e.message)}</p><button onclick="location.reload()">다시 시도</button></div></div>`});
setInterval(async()=>{
 if(polling||!canPoll())return;
 polling=true;
 try{await load({background:true});}
 catch{if(canPoll())save('자동 갱신 실패 · 다시 시도하세요',true);}
 finally{polling=false;}
},15000);
