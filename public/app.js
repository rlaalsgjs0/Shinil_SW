import {renderNoticeItem} from './features/notices.js';
import {analysisView} from './features/project-analysis.js';
import {notificationTypes} from './shared/notification-types.js';
import {managementPanel} from './features/project-management.js';
import {searchView,serverSearchResults} from './features/search.js';
import {helpTip,pageActions} from './shared/ui.js';
import {createTransientUI} from './shared/transient-ui.js';
import {createFeedback} from './shared/feedback.js';
import {createLayoutMetrics} from './shared/layout-metrics.js';
import {THEMES,readTheme,applyTheme,themeView} from './shared/theme.js';
import {createDashboard} from './features/dashboard/index.js';
import { calendarWeek, hasConfirmedPeriod, slotState, weekPeriod } from './shared/availability.js';
import { APP_NAME, API_BASE, DEMO_MODE } from './config.js';
import { viewFromHash, viewHash } from './navigation.js';
import { $, esc, createRequestId, priorityText, dateNow, hm, week, fmt, label, meetingGroup } from './view.js';
import { createAccessFeature, inviteCode } from './features/access.js';
import { createScheduleFeature } from './features/schedule.js';
import { createMeetingFeature } from './features/meetings.js';
import { createTaskFeature } from './features/tasks.js';
document.title=APP_NAME;
const syncLayoutMetrics=createLayoutMetrics(document.documentElement);
const transientUI=createTransientUI();
const feedback=createFeedback($('#toast'),$('#toast-announcer'));
const themeStorage=()=>window.localStorage;
let currentTheme=readTheme(themeStorage);
document.documentElement.dataset.theme=currentTheme;
const requestedPeriod=()=>{
 const request=state.project?.availability_request;
 return request?.end_date>=dateNow()?request:null;
};
const availabilityPeriod=()=>requestedPeriod()||weekPeriod(dateNow());
const submitted=(id,period=availabilityPeriod())=>hasConfirmedPeriod(state.schedules.confirmations,id,period);
const state={me:null,project:null,creation:'closed',tab:'dashboard',taskView:'all',meetingView:'upcoming',showCompletedRoles:false,schedules:null,tasks:null,meetings:null,notifications:null,prefs:{},selected:[],required:[],selectionInitialized:false,heatDate:dateNow(),mobileDay:dateNow(),recommend:null,recommendNeedsRefresh:false,meetingDraft:null,createResult:null,modal:null,save:'',saveError:false,scheduleSelectionMode:false,selectedSchedules:{},scheduleDeleting:false,scheduleDeleteRequest:null,collapsed:new Set(),filter:{},progressAdvancedOpen:false,projectAnalysisOpen:false};
let loadVersion=0, polling=false, pendingActions=0;
const editedForms=new WeakSet();
function canPoll(){
 return !document.hidden&&state.me&&!inviteCode()&&!state.modal&&!state.scheduleDeleting&&!pendingActions&&!transientUI.hasOpen()&&
  !document.activeElement?.closest('input,textarea,select,button:focus-visible,a:focus-visible,summary:focus-visible,[contenteditable]')&&
  ![...document.forms].some(form=>editedForms.has(form));
}
const toast=feedback.toast;
function save(text,error=false){state.save=text;state.saveError=error;const x=$('#save-status');if(x){x.textContent=text;x.className=`save-status${error?' error':''}`}}
async function api(path,method='GET',body){const opts={method,credentials:'same-origin',headers:{}};if(body!==undefined){opts.headers['content-type']='application/json';opts.body=JSON.stringify(body)}let r;try{r=await fetch(API_BASE+path,opts)}catch{throw Error('네트워크 연결에 실패했습니다. 다시 시도하세요.')}let data;try{data=await r.json()}catch{throw Error('서버 응답을 읽지 못했습니다. 다시 시도하세요.')}if(!r.ok)throw Object.assign(Error(data.error||'요청에 실패했습니다.'),{status:r.status,data});return data}
async function action(fn,{pending='저장 중…',success='저장 완료',failure='저장 실패 · 다시 시도하세요',notifyError=true}={}){
 pendingActions++;
 save(pending);
 try{
  const result=await fn();
  save(success);
  feedback.clearError();
  return result;
 }catch(error){
  save(failure,true);
  if(notifyError){
   toast(error.message,{error:true});
   error.reported=true;
  }
  throw error;
 }finally{pendingActions--;}
}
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
const backgroundResources={
 dashboard:['schedules','tasks','meetings','notifications','noticeSummary','analytics'],
 mine:['schedules','notifications','noticeSummary'],
 team:['schedules','meetings','prefs','notifications','noticeSummary'],
 'team-overview':['schedules','tasks','meetings','notifications','noticeSummary'],
 tasks:['tasks','notifications','noticeSummary'],
 progress:['tasks','notifications','noticeSummary','analytics'],
 settings:['notifications','noticeSummary'],
};
const resourcePaths={analytics:'/analytics',tasks:'/tasks',meetings:'/meetings',notifications:'/notifications',noticeSummary:'/notifications/history?limit=1',prefs:'/preferences'};

function recordView(overrides={},replace=false){
 const hash=viewHash({...state,...overrides});
 if(location.hash===hash)return;
 if(replace)history.replaceState(null,'',hash);
 else history.pushState(null,'',hash);
}
async function applyLocation(){
 if(inviteCode()){loadVersion++;await loadInvite();return;}
 if(!state.me){render();return;}
 const route=viewFromHash(location.hash)||{tab:'dashboard'};
 const {meetingId,projectId,...changes}=route;
 if(meetingId&&projectId!==pid()){
  await navigatePage({tab:'dashboard',modal:null},{record:false});
  toast('다른 프로젝트의 회의 링크입니다. 해당 팀 계정으로 접속해 주세요.',{error:true});
  return;
 }
 if(['mine','team','team-overview'].includes(changes.tab)){
  if(changes.tab==='mine'&&state.tab!=='mine'&&requestedPeriod())changes.mobileDay=requestedPeriod().start_date;
  if(!await navigateCalendar({...changes,modal:null},{record:false}))return;
 }else{
  await navigatePage({...changes,modal:null},{record:false});
 }
 if(meetingId&&!await meetingFeature.focusMeeting(meetingId,{record:false})){
  toast('이 프로젝트에서 해당 회의를 찾을 수 없어요.',{error:true});
 }
}
async function navigatePage(changes,{record=true}={}){
 const changed=state.tab!==changes.tab;
 loadVersion++;
 Object.assign(state,changes);
 if(record)recordView();
 if(changed){
  pendingActions++;
  try{await load({viewOnly:true,focusPage:true});}
  catch(error){render({focusPage:true});throw error;}
  finally{pendingActions--;}
 }else render({focusPage:true});
}
async function navigateCalendar(changes,{record=true}={}){
 const activeControl=!changes.tab&&document.activeElement?.closest('.calendar-date-toolbar')?document.activeElement:null;
 const restoreControl=()=>{if(activeControl?.id)document.getElementById(activeControl.id)?.focus({preventScroll:true})};
 const version=++loadVersion;
 const next={...state,...changes};
 pendingActions++;
 try{
  const root=`/projects/${pid()}`;
  const scheduled=api(calendarSchedulePath(pid(),next));
  const overview=next.tab==='team-overview';
  const enteringTeam=next.tab==='team'&&(state.tab!=='team'||changes.tab==='team');
  const resources=overview||enteringTeam?backgroundResources[next.tab].filter(key=>key!=='schedules'):['notifications','noticeSummary'];
  const [schedules,...values]=await Promise.all([scheduled,...resources.map(key=>api(root+resourcePaths[key]))]);
  if(version!==loadVersion)return false;
  Object.assign(state,changes,{schedules},Object.fromEntries(resources.map((key,index)=>[key,values[index]])));
  if(state.recommend===next.recommend)checkRecommendation(schedules);
  if(record&&changes.tab)recordView();
  const keepFocus=activeControl&&document.activeElement===activeControl;
  render({focusPage:Boolean(changes.tab)});
  if(keepFocus)restoreControl();
  return true;
 }catch(error){
  if(version===loadVersion){const keepFocus=activeControl&&document.activeElement===activeControl;render();if(keepFocus)restoreControl();toast(error.message,{error:true});}
  return false;
 }finally{pendingActions--}
}
async function load({background=false,viewOnly=false,focusPage=false}={}){
 const version=++loadVersion,me=await api('/me');
 const canApply=()=>version===loadVersion&&(!background||canPoll());
 if(!canApply())return;
 if(!me){state.me=null;render();return}
 const p=me.project_id;
 const root=`/projects/${p}`;
 const projectRequest=api(root);
 const view={...state};
 const sameAccount=state.me?.id===me.id&&state.project?.id===p;
 const resources=sameAccount&&(background||viewOnly)?backgroundResources[view.tab]:['schedules',...Object.keys(resourcePaths)];
 const fetchResource=async key=>{
  if(key!=='schedules')return api(root+resourcePaths[key]);
  if(view.tab==='mine'&&state.project?.id!==p){
   const incoming=await projectRequest;
   const today=dateNow();
   const period=incoming.availability_request;
   view.mobileDay=period?.end_date>=today?period.start_date:today;
  }
  return api(calendarSchedulePath(p,view));
 };
 const [project,...values]=await Promise.all([projectRequest,...resources.map(fetchResource)]);
 if(!canApply())return;
 const snapshot={me,project,...Object.fromEntries(resources.map((key,index)=>[key,values[index]]))};
 const {meetings,schedules}=snapshot;
 const now=Date.now();
 const meetingGroupChanged=meetings&&state.meetingViewRenderedAt&&meetings.some(meeting=>
  meetingGroup(meeting,state.meetingViewRenderedAt)!==meetingGroup(meeting,now));
 if(background&&!meetingGroupChanged&&(!schedules||!state.recommend||state.recommend.revision===schedules.recommendRevision)&&Object.entries(snapshot).every(([key,value])=>JSON.stringify(state[key])===JSON.stringify(value)))return;
 if(state.me?.id!==me.id||state.project?.id!==p){
  Object.assign(state,{selectionInitialized:false,selected:[],required:[],recommend:null,recommendError:null,recommendNeedsRefresh:false,meetingDraft:null,modal:null,invite:null,recommendDraft:null,recommendAdvancedOpen:false,taskView:'all',meetingView:'upcoming',showCompletedRoles:false});
 }
 const priorProject=state.project?.id;
 if(!sameAccount){state.projectAnalysisOpen=false;state.save='';state.saveError=false;feedback.clear();}
 Object.assign(state,snapshot);
 if(priorProject!==p&&state.tab==='mine')state.mobileDay=view.mobileDay;
 const active=new Set(project.members.filter(member=>member.active).map(member=>member.id));
 if(!state.selectionInitialized){
  const {prefs}=state;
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
 if(schedules&&state.recommend===view.recommend)checkRecommendation(schedules);
 render({focusPage});
}
const member=id=>{const m=state.project?.members.find(x=>x.id===id);return m?m.nickname:'미배정'};
const mine=()=>state.me?.id;
const activeMembers=()=>state.project.members.filter(x=>x.active);
const teamSections=[['team-overview','요약'],['team','시간표·회의'],['tasks','과제·역할'],['progress','진행 현황']];
const isTeamSection=tab=>teamSections.some(([key])=>key===tab);
const pageTitles={
 dashboard:'대시보드',mine:'내 일정','team-overview':'팀 일정 대시보드',team:'팀 시간표·회의',
 tasks:'과제·역할',progress:'진행 현황',settings:'설정',
};
function nav(){
 const current=isTeamSection(state.tab)?'team-overview':state.tab;
 const links=[['dashboard','대시보드'],['mine','내 일정'],['team-overview','팀 일정'],['settings','설정']];
 return links.map(([key,title])=>`<button data-tab="${key}" class="${current===key?'active':''}" ${current===key?'aria-current="page"':''}>${title}</button>`).join('');
}
function teamSectionNav(){
 return `<nav class="team-section-nav" aria-label="팀 일정 보기">${teamSections.map(([key,title])=>`<button type="button" data-team-section="${key}" class="${state.tab===key?'':'ghost'}" aria-pressed="${state.tab===key}">${title}</button>`).join('')}</nav>`;
}
function render({focusPage=false}={}){
 transientUI.closeHelp();
 if(!state.me||state.tab!=='progress')state.projectAnalysisOpen=false;
 // Preserve the user's disclosure state when filters, data or navigation rerender the app.
 const previousAdvanced=$('#progress-advanced');
 if(previousAdvanced)state.progressAdvancedOpen=previousAdvanced.open;
 const pageHadFocus=document.activeElement?.id==='page-title';
 const oldModal=$('.modal'),sameModal=state.modal&&oldModal?.dataset.modalType===state.modal.type;
 const modalScroll=sameModal?oldModal.scrollTop:0;
 const oldActive=sameModal&&oldModal.contains(document.activeElement)?document.activeElement:null;
 const oldFocus=oldActive?.id?{id:oldActive.id}:oldActive?.form?.id?{form:oldActive.form.id,name:oldActive.name||null}:oldActive?.dataset.action?{dataset:{...oldActive.dataset}}:null;
 const skip=$('#skip-to-content');if(skip){skip.hidden=!state.me||Boolean(inviteCode())||Boolean(state.modal);}
 if(DEMO_MODE)$('#demo-banner').inert=Boolean(state.modal);
 feedback.attach();
 const app=$('#app'),heatScroll=app.querySelector('.heat-scroll')?.scrollLeft,calendarScroll=[...app.querySelectorAll('.calendar-scroll')].map(el=>({top:el.scrollTop,left:el.scrollLeft}));
 const previousAuth=app.querySelector('[data-auth-view]'),previousPage=app.querySelector('main[data-view]');
 const previousAuthView=previousAuth?.dataset.authView,previousAuthState=previousAuth?.dataset.authState;
 const previousBack=previousAuth?.contains(document.activeElement)&&document.activeElement.matches('[data-action="leave-invite"]:not([data-tab-target])');
 if(!state.me||inviteCode()){
 if(previousPage&&!state.me){feedback.clear();state.save='';state.saveError=false;}
 document.title=APP_NAME;
 app.innerHTML=DEMO_MODE?'<main class="auth auth-result" data-auth-view="demo-retry"><section class="card auth-card"><h1 id="auth-title" tabindex="-1">시연 다시 열기</h1><p>이 브라우저에서 시연 세션을 확인할 수 없습니다. 미리보기 주소를 새 탭에서 열거나 시연을 다시 시작해 주세요.</p><a class="button-link" href="/demo">시연 다시 시작</a></section></main>':authView();
 syncLayoutMetrics(null,null);
 const currentAuth=app.querySelector('[data-auth-view]'),title=app.querySelector('#auth-title');
 if(title&&currentAuth?.dataset.authView!=='workspace')document.title=`${title.textContent} · ${APP_NAME}`;
 const changedView=previousAuthView!==currentAuth?.dataset.authView;
 const changedState=previousAuthState!==currentAuth?.dataset.authState;
 if(previousPage||(previousAuth&&(changedView||changedState))){
  if(previousBack&&!changedView)currentAuth.querySelector('[data-action="leave-invite"]:not([data-tab-target])')?.focus({preventScroll:true});
  else title?.focus();
 }
 return;
}
 const pageTitle=pageTitles[state.tab];
 document.title=`${pageTitle} · ${APP_NAME}`;
 const projectName=esc(state.project?.name||'');
 const roleName=state.me.role==='owner'?'방장':'조원';
 app.innerHTML=`<div class="app-shell" ${state.modal?'inert':''}>
  <aside class="sidebar">
   <div class="sidebar-brand"><span class="teamtime-mark" aria-hidden="true"></span><span class="brand">${esc(APP_NAME)}</span></div>
   <div class="sidebar-project"><span class="project-avatar" aria-hidden="true">${esc(Array.from(state.project?.name||'팀')[0]||'팀')}</span><div class="project-name">${projectName}</div></div>
   <nav class="nav" aria-label="프로젝트 메뉴">${nav()}</nav>
   <div class="side-foot">
    <div class="account-identity"><span class="account-avatar" aria-hidden="true">${esc(Array.from(state.me.nickname||'팀')[0])}</span><div><b>${esc(state.me.nickname)}</b><small>${roleName}</small></div></div>
    <button type="button" class="link sidebar-logout" data-action="logout">로그아웃</button>
   </div>
  </aside>
  <div class="workspace-pane">
   <main class="main" id="main-content" tabindex="-1" data-view="${state.tab}">
    <header class="page"><h1 id="page-title" tabindex="-1">${pageTitle}</h1><span id="save-status" class="save-status${state.saveError?' error':''}" role="status">${esc(state.save)}</span>${pageActions(noticeButton())}</header>
    ${isTeamSection(state.tab)?teamSectionNav():''}
    ${({dashboard:dashboardView,mine:mineView,team:teamView,'team-overview':teamOverview,tasks:tasksView,progress:progressPage,settings:settingsView})[state.tab]()}
   </main>
  </div>
 </div><nav class="bottom-nav" aria-label="프로젝트 메뉴" ${state.modal?'inert':''}>${nav()}</nav>${state.modal?modalView():''}`;
 feedback.attach(app.querySelector('.modal'));
 syncLayoutMetrics(app.querySelector('.bottom-nav'),app.querySelector('.modal'));
 if(state.tab==='mine')scheduleFeature.syncScheduleOrder();
 if(state.recommendDraft){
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
 if(state.modal){
  const modal=$('.modal');let target=null;
  if(oldFocus?.id)target=document.getElementById(oldFocus.id);
  else if(oldFocus?.form){const form=document.getElementById(oldFocus.form);target=oldFocus.name?form?.elements.namedItem(oldFocus.name):form?.querySelector('button:is([type=submit],:not([type]))');}
  else if(oldFocus?.dataset)target=[...modal.querySelectorAll('[data-action]')].find(el=>Object.entries(oldFocus.dataset).every(([k,v])=>el.dataset[k]===v));
  if(!(target instanceof HTMLElement)||!modal.contains(target)||!target.getClientRects().length||target.matches(':disabled'))target=sameModal?modal:$('#modal-title');
  target?.focus({preventScroll:!!sameModal});
  if(sameModal)modal.scrollTop=modalScroll;
 }
 else if(focusPage||pageHadFocus||previousAuth)$('#page-title')?.focus({preventScroll:!focusPage&&!previousAuth});
}
function progressBar(value){return value===null?'<span class="muted">등록된 과제 없음</span>':`<div class="row"><b>${Math.round(value*100)}%</b><progress class="progress" value="${Math.round(value*100)}" max="100" aria-label="과제 진행률"></progress></div>`}
function deadlines(){const today=dateNow();return state.tasks.tasks.filter(t=>t.due_date&&t.status!=='done'&&!state.tasks.tasks.some(x=>x.parent_id===t.id)).map(t=>({...t,days:Math.round((new Date(`${t.due_date}T12:00Z`)-new Date(`${today}T12:00Z`))/86400000)}))}

function noticeButton(){const count=state.noticeSummary?.unread??(state.notifications||[]).filter(n=>!n.read_at).length;return `<button type="button" class="notice-trigger ghost" data-action="open-notices" aria-label="알림 · 미확인 ${count}개" aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>${count?`<span class="notice-count">${count>99?'99+':count}</span>`:''}</button>`}
function noticeList(){
 const m=state.modal,filter=m.filter||'all',type=m.noticeType||'all';
 return `<div class="row between notice-toolbar"><div class="row" role="group" aria-label="읽음 상태">${[['all','전체'],['unread','미확인'],['read','읽음']].map(([key,label])=>`<button type="button" class="small ghost" data-action="notice-filter" data-filter="${key}" aria-pressed="${filter===key}">${label}</button>`).join('')}</div><button type="button" class="small ghost" data-action="notice-settings">알림 설정</button></div>
 <form id="notice-history-form"><label>유형<select id="notice-type" name="type"><option value="all">전체 유형</option>${Object.entries(notificationTypes).map(([key,label])=>`<option value="${key}" ${type===key?'selected':''}>${label}</option>`).join('')}</select></label><label>알림 검색<input type="search" id="notice-search" name="query" maxlength="200" value="${esc(m.query||'')}"></label><button type="submit" class="small ghost">검색</button></form><div id="notice-results" class="result-region" tabindex="-1" aria-label="알림 조회 결과" aria-live="polite" aria-busy="${!!m.loading}">${noticeResults(m.history?.items||[])}</div>`;
}
function noticeResults(notices){
 const m=state.modal,h=m?.history;
 if(m?.loading)return '<p class="muted" role="status">알림을 불러오는 중…</p>';
 if(m?.error)return `<p role="alert">${esc(m.error)}</p><button type="button" data-action="notice-page" data-offset="0">다시 시도</button>`;
 if(!h)return '<p>알림을 불러오는 중…</p>';
 return `<div class="row between notice-summary"><p class="muted">검색 결과 ${h.total}개 · 전체 미확인 ${h.unread}개</p>${notices.some(n=>!n.read_at)?'<button type="button" class="small ghost" data-action="read-visible-notices">표시된 알림 모두 읽음</button>':''}</div><div class="notice-list">${notices.length?notices.map(renderNoticeItem).join(''):'조건에 맞는 알림이 없습니다.'}</div><div class="row between notice-pagination"><button type="button" class="small ghost" data-action="notice-page" data-offset="${Math.max(0,h.offset-h.limit)}" ${h.offset===0?'disabled':''}>이전</button><span>${h.total?Math.floor(h.offset/h.limit)+1:0} / ${Math.ceil(h.total/h.limit)}</span><button type="button" class="small ghost" data-action="notice-page" data-offset="${h.offset+h.limit}" ${h.offset+h.limit>=h.total?'disabled':''}>다음</button></div>`;
}
function visibleNotices(){return state.modal?.history?.items||[]}
let noticeRequest=0;
async function loadNoticeHistory(offset=0){
 const m=state.modal;if(m?.type!=='notices')return;const request=++noticeRequest;
 m.loading=true;updateResultRegion($('#notice-results'),noticeResults([]),true);
 const query=new URLSearchParams({read:m.filter||'all',type:m.noticeType||'all',q:m.query||'',offset,limit:20});
 try{
  const h=await api(`/projects/${pid()}/notifications/history?${query}`);
  if(state.modal!==m||request!==noticeRequest)return;
  if(offset>0&&offset>=h.total)return loadNoticeHistory(Math.max(0,offset-h.limit));
  m.history=h;m.error='';state.noticeSummary={unread:h.unread};
 }catch(error){if(state.modal!==m||request!==noticeRequest)return;m.error=error.message;}
 m.loading=false;updateResultRegion($('#notice-results'),noticeResults(visibleNotices()));
}
function noticeSettingsView(m){
 return `<p class="muted">끄면 해당 유형의 새 알림을 받지 않습니다. 이전 알림은 유지됩니다.</p>${m.settings?`<form id="notice-settings-form"><fieldset><legend>받을 알림 유형</legend><div class="member-checks">${Object.entries(notificationTypes).map(([key,label])=>`<label><input type="checkbox" name="${key}" ${m.settings[key]?'checked':''}>${label}</label>`).join('')}</div></fieldset><button>설정 저장</button></form>`:m.error?`<p role="alert">${esc(m.error)}</p><button type="button" class="ghost" data-action="notice-settings">다시 불러오기</button>`:'<p>설정을 불러오는 중…</p>'}<button type="button" class="ghost" data-action="open-notices">알림으로 돌아가기</button>`;
}
async function openNoticeSettings(){
 const trigger=state.modal?.trigger;state.modal={type:'notice-settings',title:'알림 설정',trigger};const m=state.modal;render();
 try{m.settings=await api(`/projects/${pid()}/notification-settings`);}catch(error){m.error=error.message;}
 if(state.modal===m)render();
}
function dashboardView(){return dashboardFeature.view()}
function accountSettingsView(){
 const candidates=activeMembers().filter(member=>member.id!==mine());
 return `<section class="card"><div class="help-heading"><h2>계정과 권한</h2>${helpTip("새 기기에서 접속할 때 개인 복구 코드를 사용합니다.")}</div>
  
  <div class="row">
   <button type="button" class="ghost" data-action="rotate-recovery">복구 코드 재발급</button>
   ${DEMO_MODE?'':'<button type="button" class="ghost mobile-logout" data-action="logout">로그아웃</button>'}
  </div>
  ${state.me.role==='owner'?`<h3>방장 권한 위임</h3>${candidates.length?`
   <form id="ownership-form" data-version="${state.project.version}">
    <label>새 방장<select name="member_id" required>
     <option value="">조원 선택</option>
     ${candidates.map(member=>`<option value="${esc(member.id)}">${esc(member.nickname)}</option>`).join('')}
    </select></label>
    <p class="muted tiny">위임을 완료하면 현재 방장은 조원이 됩니다.</p>
    <button type="submit" class="danger">방장 권한 위임</button>
   </form>`:'<p class="muted tiny">권한을 넘기려면 먼저 조원을 초대하세요.</p>'}`:''}
 </section>`;
}
function settingsView(){
 const p=state.project,owner=state.me.role==='owner',inactive=p.status&&p.status!=='active';
 const members=activeMembers();
 return `<div class="cols settings-layout">
  <section class="card">
   <h2>프로젝트 정보</h2>
   ${owner?`<form id="project-form">
    <div class="form-row settings-project-fields">
     <label>이름<input name="name" value="${esc(p.name)}" required></label>
     <label>목표 종료일<input type="date" name="goal_date" value="${esc(p.goal_date||'')}"></label>
    </div>
    <label>설명<textarea name="description" rows="2">${esc(p.description)}</textarea></label>
    <div class="row settings-project-actions">
     <label class="check"><input type="checkbox" name="invite_open" ${p.invite_open?'checked':''} ${inactive?'disabled':''}>신규 참여 허용</label>
     <button>설정 저장</button>
    </div>
   </form>`:`<p>${esc(p.description||'설명 없음')}</p><p>목표 종료일: ${esc(p.goal_date||'미설정')}</p>`}
  </section>
  <section class="card settings-members">
   <div class="row between"><h2>멤버 관리</h2><span class="muted tiny">${members.length}명</span></div>
   <ul class="settings-member-list">${members.map(m=>`<li class="row between" id="member-${esc(m.id)}" tabindex="-1">
    <div><b>${esc(m.nickname)}</b> <span class="pill">${m.role==='owner'?'방장':'조원'}</span></div>
    ${owner&&m.role!=='owner'?`<button class="small danger" data-action="remove-member" data-id="${m.id}">제외</button>`:m.id===mine()&&m.role!=='owner'?`<button class="small danger" data-action="leave">탈퇴</button>`:''}
   </li>`).join('')}</ul>
   ${owner&&p.inactive_member_count?`<p class="muted tiny">${p.inactive_member_count}명의 기존 탈퇴·제외 멤버 기록이 남아 있습니다.</p><button class="danger" data-action="cleanup-members">기존 개인 기록 영구 삭제</button>`:''}
   <section class="settings-invite">
    <div class="row between"><h3>초대</h3>${DEMO_MODE?'':`<span class="pill ${p.invite_open?'available':'unavailable'}">${p.invite_open?'참여 가능':'참여 중단'}</span>`}</div>
    ${DEMO_MODE?'<p class="muted tiny">시연 프로젝트는 현재 브라우저에서만 열 수 있습니다.</p>':owner?`
     <p class="muted tiny">새 초대 코드를 발급하면 이전 코드는 무효가 됩니다.</p>
     <div class="row"><button data-action="rotate-invite" ${inactive?'disabled':''}>코드·링크 재발급</button><button class="danger" data-action="close-invite">신규 참여 중단</button></div>
     ${state.invite?`<div class="recovery"><code>${esc(state.invite)}</code></div><div class="row"><button class="ghost" data-copy="${esc(state.invite)}">코드 복사</button><button class="ghost" data-copy="${esc(location.origin+'/#invite='+encodeURIComponent(state.invite))}">링크 복사</button></div>`:''}
    `:'<p class="muted tiny">초대 코드는 새 멤버가 프로젝트에 참여할 때 사용합니다.</p>'}
   </section>
  </section>
  <div class="stack">${managementPanel(p,owner)}</div>
  <div class="stack">
   ${accountSettingsView()}
   <section class="card"><h2>최근 변경 이력</h2><div id="audit-list" class="list"><button class="ghost" data-action="load-audit">이력 불러오기</button></div></section>
  </div>
 </div>`;
}
function progressPage(){
 const f=state.filter,tasks=state.tasks.tasks;
 const picked=f.members||[];
 const groups=tasks.filter(t=>tasks.some(x=>x.parent_id===t.id));
 const advancedCount=[f.priority,f.deadline,f.dependency,f.group,picked.length].filter(Boolean).length;
 return `<section id="progress-filters" tabindex="-1" class="card progress-filters"><div class="row between progress-filter-heading"><h2>과제 필터</h2><button type="button" class="small ghost" data-action="jump-section" data-target="project-analysis">프로젝트 분석 보기</button></div><div class="form-row progress-primary-filters"><label>제목 검색<input id="filter-search" placeholder="과제 제목 입력" value="${esc(f.search||'')}"></label><label>상태<select id="filter-status"><option value="">전체</option>${['unassigned','todo','doing','review','done','blocked'].map(x=>`<option value="${x}" ${f.status===x?'selected':''}>${label(x)}</option>`).join('')}</select></label></div><div class="row filter-actions"><button type="button" class="small ghost" data-action="filter-mine" aria-pressed="${picked.length===1&&picked[0]===mine()&&!f.unassigned}">내 과제</button><button type="button" class="small ghost" data-action="filter-all">전체 보기</button><label class="check"><input id="filter-unassigned" type="checkbox" ${f.unassigned?'checked':''}>미배정만</label></div><details id="progress-advanced" class="progress-advanced" ${state.progressAdvancedOpen?'open':''}><summary>상세 조건${advancedCount?` <span class="pill">${advancedCount}개 적용</span>`:''}</summary><div class="form-row progress-advanced-fields"><label>우선순위<select id="filter-priority"><option value="">전체</option>${['low','normal','high'].map(x=>`<option value="${x}" ${f.priority===x?'selected':''}>${priorityText[x]}</option>`).join('')}</select></label><label>마감<select id="filter-deadline"><option value="">전체</option><option value="soon" ${f.deadline==='soon'?'selected':''}>3일 이내</option><option value="late" ${f.deadline==='late'?'selected':''}>기한 초과</option></select></label><label>선행 작업<select id="filter-dependency"><option value="">전체</option><option value="ready" ${f.dependency==='ready'?'selected':''}>선행 조건 충족</option><option value="waiting" ${f.dependency==='waiting'?'selected':''}>선행 작업 대기</option><option value="complete" ${f.dependency==='complete'?'selected':''}>완료</option></select></label><label>상위 과제<select id="filter-group"><option value="">전체</option>${groups.map(t=>`<option value="${t.id}" ${f.group===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label></div><h3 class="filter-members-heading">담당 팀원 (여러 명 선택 가능)</h3><div class="member-checks">${activeMembers().map(m=>`<label><input class="progress-member" type="checkbox" value="${m.id}" ${picked.includes(m.id)?'checked':''}>${esc(m.nickname)}</label>`).join('')}</div></details></section>${progressResults()}${analysisView(state.analytics,{open:state.projectAnalysisOpen})}`;
}
function progressResults(){
 const f=state.filter,tasks=state.tasks.tasks,roles=state.tasks.roles,leaves=tasks.filter(t=>!tasks.some(x=>x.parent_id===t.id));
 const inGroup=t=>{let x=t;while(x){if(x.id===f.group)return true;x=tasks.find(y=>y.id===x.parent_id)}return false};
 const picked=f.members||[];
 const hasFilters=Boolean(f.search||f.status||f.priority||f.group||f.unassigned||picked.length||f.deadline||f.dependency);
 const emptyResults=hasFilters?`<div class="empty">
  <p>${f.search?`‘${esc(f.search)}’ 검색과 필터 조건에 맞는 과제가 없습니다.`:'선택한 필터에 맞는 과제가 없습니다.'}</p>
  <button type="button" class="small ghost" data-action="filter-all">필터 초기화</button>
 </div>`:'<p class="muted">아직 등록된 과제가 없습니다.</p>';
 const dueById=new Map(f.deadline?deadlines().map(task=>[task.id,task]):[]);
 const filtered=leaves.filter(t=>!f.search||t.title.toLowerCase().includes(f.search.toLowerCase())).filter(t=>!f.status||t.status===f.status).filter(t=>!f.priority||t.priority===f.priority).filter(t=>!f.dependency||t.dependency_state===f.dependency).filter(t=>!f.group||inGroup(t)).filter(t=>!f.unassigned||t.status==='unassigned').filter(t=>!picked.length||roles.some(r=>r.task_id===t.id&&picked.includes(r.member_id))).filter(t=>{if(!f.deadline)return true;const x=dueById.get(t.id);return x&&(f.deadline==='late'?x.days<0:x.days>=0&&x.days<=3)});
 const workload=activeMembers().map(m=>{const own=roles.filter(r=>r.member_id===m.id),open=own.filter(r=>r.status!=='done');return {m,done:own.length-open.length,total:own.length,open:open.length,hours:open.reduce((v,r)=>v+(r.estimate||0),0),unknown:open.filter(r=>r.estimate==null).length}});
 const groups=tasks.filter(t=>tasks.some(x=>x.parent_id===t.id));
 return `<div class="cols progress-results"><section class="card progress-task-results"><div class="help-heading"><h2>과제 현황</h2>${helpTip("말단 과제의 완료 역할 비율을 평균합니다. 시간 기반 추정치가 아닙니다.")}</div> ${progressBar(state.tasks.progress)}<div class="row workflow-summary"><span class="pill available">선행 조건 충족 ${leaves.filter(t=>t.dependency_state==='ready').length}개</span><span class="pill blocked">선행 작업 대기 ${leaves.filter(t=>t.dependency_state==='waiting').length}개</span><span class="pill done">완료 ${leaves.filter(t=>t.dependency_state==='complete').length}개</span></div><p class="muted tiny" role="status">${leaves.length}개 중 ${filtered.length}개 과제${hasFilters?' · 필터 적용 중':''}</p><div class="list">${filtered.length?filtered.map(t=>`<div class="list-item"><div class="row between"><b>${esc(t.title)}</b><span class="pill ${t.status}">${label(t.status)}</span></div><div class="muted tiny">${Math.round((t.progress||0)*100)}% 완료 · ${priorityText[t.priority]}${t.due_date?' · '+t.due_date+' '+deadlineText(t):''}</div><div class="tiny">${t.blocked_by?.length?`<p class="tiny muted">선행 작업 대기: ${t.blocked_by.map(id=>esc(tasks.find(task=>task.id===id)?.title||'과제')).join(', ')}</p>`:''}${roles.filter(r=>r.task_id===t.id).map(r=>`${esc(member(r.member_id))}: ${esc(r.description||'담당')} (${label(r.status)})`).join(' · ')||'담당자 재지정 필요 / 미배정'}</div></div>`).join(''):emptyResults}</div></section><section class="card progress-workload"><div class="help-heading"><h2>사람별 작업량</h2>${helpTip("완료 전 역할 수와 역할별 남은 예상 시간입니다. 자동으로 담당자를 변경하지 않습니다.")}</div><table class="table"><tr><th>팀원</th><th>역할</th><th>시간</th></tr>${workload.map(w=>`<tr><td>${esc(w.m.nickname)}<div class="muted tiny">완료 ${w.done}/${w.total}</div>${w.total?`<progress class="workload-progress" aria-label="${esc(w.m.nickname)} 역할 완료" value="${w.done}" max="${w.total}"></progress>`:''}</td><td>${w.open}</td><td>${w.hours}시간${w.unknown?`<div class="muted tiny">시간 미입력 ${w.unknown}개</div>`:''}</td></tr>`).join('')}</table><h3 class="progress-group-heading">상위 과제</h3>${groups.map(t=>`<div class="list-item row between"><b>${esc(t.title)}</b><span>${t.progress==null?'등록된 과제 없음':Math.round(t.progress*100)+'% 완료'}</span></div>`).join('')||'<p class="muted">상위 과제가 없습니다.</p>'}</section></div>`
}
function modalView(){const m=state.modal;if(!m)return '';let content=taskFeature.modalContent(m);if(m.type==='recovery-rotated')content=`<p>새 복구 코드를 안전한 곳에 보관하세요. 이전 코드는 무효입니다.</p><label>개인 복구 코드<textarea readonly>${esc(m.data)}</textarea></label><button type="button" data-copy="${esc(m.data)}">복구 코드 복사</button>`;if(m.type==='appearance')content=themeView(currentTheme);if(m.type==='notices')content=noticeList();if(m.type==='notice-settings')content=noticeSettingsView(m);if(m.type==='search')content=searchView(m);if(m.type==='schedule')content=scheduleForm(m.data||{});if(m.type==='quick-busy')content=quickBusyForm(m.date);if(m.type==='meeting-share')content=meetingShareForm(m.data);if(m.type==='heat'){const states=state.selected.map(id=>({id,status:slotState(state.schedules,id,m.date,m.min,m.min+30)}));content=`<p><b>${m.date} ${hm(m.min)}~${hm(m.min+30)}</b></p>${['available','unavailable','avoid','unknown'].map(x=>`<p><span class="pill ${x}">${label(x)}</span> ${states.filter(a=>a.status===x).map(a=>esc(member(a.id))).join(', ')||'없음'}</p>`).join('')}`;}if(m.type==='meeting'){const {items,options}=state.recommend,r=items[m.index];content=`<p><b>${r.date} ${r.start}~${r.end}</b></p><p>실제 참석 대상자를 확인하세요. 저장 직전 최신 일정과 회의 충돌을 다시 확인합니다.</p><form id="meeting-form" data-index="${m.index}"><label>회의 제목<input name="title" required value="${esc(state.meetingDraft?.title??'팀 회의')}" maxlength="150"></label><label>간단한 안건<textarea name="agenda">${esc(state.meetingDraft?.agenda??'')}</textarea><fieldset><legend>참석자 선택 · ${r.attending.length}명 가능</legend><p class="muted tiny">필수 참석자는 선택을 해제할 수 없습니다.</p><div class="member-checks">${r.attending.map(id=>`<label><input type="checkbox" name="attendee" value="${id}" checked ${options.required.includes(id)?'disabled':''}>${esc(member(id))}${options.required.includes(id)?' · 필수':''}</label>`).join('')}</div></fieldset><button>회의 확정</button></form>`}if(m.type==='meeting-edit')content=meetingEditForm(m.data);if(m.type==='meeting-record')content=meetingFeature.meetingRecordForm(m);return `<div class="modal-wrap"><div class="modal" data-modal-type="${esc(m.type)}" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header><h2 id="modal-title" tabindex="-1">${esc(m.title||'상세')}</h2><button data-action="close-modal" aria-label="닫기"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>${content}</div></div>`}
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
 const previous=state.modal;
 const fromDetail=previous?.type==='task-detail';
 const returnToTask=fromDetail&&modal.type!=='task-detail'?{...previous}:undefined;
 state.modal={...modal,...(returnToTask?{returnToTask}:{}),trigger:fromDetail?previous.trigger:trigger?.dataset?{...trigger.dataset}:null};
 render();
}
function closeModal(){
 const trigger=state.modal.trigger;
 const back=state.modal.returnToTask;
 if(back&&state.tasks?.tasks.some(task=>task.id===back.taskId)){state.modal=back;render();return;}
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
 const controls=[...document.querySelectorAll('.modal :is(button,input,select,textarea,a[href],summary,[tabindex])')]
  .filter(el=>!el.matches(':disabled')&&el.tabIndex>=0&&el.getClientRects().length&&(!el.closest('details:not([open])')||el.matches('details:not([open]) > summary')));
 const first=controls[0],last=controls.at(-1),active=document.activeElement;
 if(!first){e.preventDefault();return;}
 if(e.shiftKey&&(active===first||!controls.includes(active))){
  e.preventDefault();
  last?.focus();
 }else if(!e.shiftKey&&active===last){
  e.preventDefault();
  first?.focus();
 }
});
async function refresh(){await load()}
let searchTimer,searchSequence=0;
function updateResultRegion(element,html,busy=false){
 if(!element)return;
 const hadFocus=element.contains(document.activeElement);
 element.setAttribute('aria-busy',String(busy));
 element.innerHTML=html;
 if(hadFocus)element.focus({preventScroll:true});
}
function searchDisplay(modal){const element=$('#project-search-results');if(element&&state.modal===modal)updateResultRegion(element,serverSearchResults(modal),modal.pending);}
function queueProjectSearch({offset=0,immediate=false}={}){
 const modal=state.modal,form=$('#project-search-form');
 if(modal?.type!=='search'||!form)return;
 const data=formData(form),sequence=++searchSequence,project=pid();
 clearTimeout(searchTimer);
 Object.assign(modal,{query:data.q,typeFilter:data.type,from:data.from,to:data.to,result:null,error:'',pending:!!data.q.trim()});
 searchDisplay(modal);
 if(!modal.pending)return;
 const run=async()=>{
  try{
   const result=await api(`/projects/${project}/search?${new URLSearchParams({q:data.q,type:data.type,from:data.from,to:data.to,offset:String(offset),limit:'25'})}`);
   if(state.modal!==modal||searchSequence!==sequence||pid()!==project)return;
   modal.result=result;
  }catch(error){if(state.modal!==modal||searchSequence!==sequence||pid()!==project)return;modal.error=error.message;}
  finally{if(state.modal===modal&&searchSequence===sequence&&pid()===project){modal.pending=false;searchDisplay(modal);}}
 };
 if(immediate)return run();
 searchTimer=setTimeout(run,250);
}
function setProjectAnalysisOpen(open){
 state.projectAnalysisOpen=open;
 const body=document.getElementById('project-analysis-body'),button=document.querySelector('[data-action="toggle-project-analysis"]');
 if(body)body.hidden=!open;
 if(button){
  button.setAttribute('aria-expanded',String(open));
  button.setAttribute('aria-label','프로젝트 분석 '+(open?'접기':'펼치기'));
  button.querySelector('[data-analysis-toggle-label]').textContent=open?'접기':'보기';
 }
}
async function focusAnalysisTask(target){
 const project=pid();
  await navigatePage({tab:'tasks',taskView:'all',modal:null});await load();
  if(pid()!==project)return;
  const t=state.tasks.tasks.find(x=>x.id===target);
  if(!t){toast('과제를 찾을 수 없습니다.',{error:true});return;}
  const seen=new Set();let parent=t.parent_id;
  while(parent&&!seen.has(parent)){seen.add(parent);state.collapsed.delete(parent);parent=state.tasks.tasks.find(x=>x.id===parent)?.parent_id;}
  render();
  const card=document.getElementById('task-'+target);card?.focus();
 return card;
}
async function openSearchResult(index){
 const result=state.modal?.type==='search'&&state.modal.result?.results?.[index];
 if(!result)return;
 const project=pid(),target=result.targetId;
 if(['task','checklist','comment'].includes(result.type)){
  const card=await focusAnalysisTask(target);if(!card)return;
  const actionName=result.type==='comment'?'comments':result.type==='checklist'?'task-checklist':null;
  const button=card.querySelector('[data-action="task-detail"]');
  if(button){await taskFeature.click(actionName||'task-detail',button);if(actionName)document.getElementById(result.type+'-'+result.id)?.focus();}
 }else if(['meeting','record'].includes(result.type)){
  if(!await navigateCalendar({tab:'team',modal:null}))return;
  if(pid()!==project||!await meetingFeature.focusMeeting(target)){toast('회의를 찾을 수 없습니다.',{error:true});return;}
  if(result.type==='record'){
   const button=document.getElementById('meeting-'+target)?.querySelector('[data-action="meeting-record"]');
   if(button)await meetingFeature.click('meeting-record',button);
  }
 }else if(result.type==='schedule'){
  if(!await navigateCalendar({tab:'mine',modal:null,...(result.date?{mobileDay:result.date}:{})}))return;
  if(pid()!==project)return;
  const item=state.schedules.schedules.find(x=>x.id===target&&x.member_id===mine());
  if(!item){toast('일정을 찾을 수 없습니다.',{error:true});return;}
  const button=[...document.querySelectorAll('[data-action="edit-schedule"]')].find(x=>x.dataset.id===target);
  openModal({type:'schedule',title:'일정 수정',data:item},button);
 }else if(['member','milestone'].includes(result.type)){
  await navigatePage({tab:'settings',modal:null});await load();
  if(pid()!==project)return;
  const element=document.getElementById(result.type+'-'+target);
  if(element)element.focus();else toast('항목을 찾을 수 없습니다.',{error:true});
 }
}

document.addEventListener('toggle',e=>{
 const details=e.target;
 if(details.id==='recommend-advanced'&&details.isConnected)state.recommendAdvancedOpen=details.open;
},true);
document.addEventListener('invalid',e=>{
 if(e.target.matches('input,select,textarea'))e.target.setAttribute('aria-invalid','true');
 const details=e.target.closest('#recommend-advanced');
 if(details){details.open=true;state.recommendAdvancedOpen=true;}
},true);
function clearCorrectedFieldError(e){
 const field=e.target;
 if(field.matches('input,select,textarea')){
  accessFeature.clearEditedError(field);
  if(field.getAttribute('aria-invalid')==='true'&&field.validity.valid)field.removeAttribute('aria-invalid');
 }
}
document.addEventListener('input',clearCorrectedFieldError);
document.addEventListener('change',clearCorrectedFieldError);
document.addEventListener('submit',async e=>{const form=e.target;if(!form.id)return;e.preventDefault();const data=formData(form),button=form.querySelector('button[type=submit],button:not([type])');if(button)button.disabled=true;try{
 if(form.id==='notice-history-form'){const m=state.modal;m.noticeType=data.type;m.query=data.query;await loadNoticeHistory(0);return;}
 if(form.id==='notice-settings-form'){const settings=Object.fromEntries(Object.keys(notificationTypes).map(key=>[key,!!data[key]]));const m=state.modal;m.settings=await action(()=>api(`/projects/${pid()}/notification-settings`,'PATCH',settings));if(state.modal===m)render();return;}
 if(form.id==='project-search-form'){await queueProjectSearch({immediate:true});return;}
 if(await scheduleFeature.submit(form,data)||await meetingFeature.submit(form,data)||await taskFeature.submit(form,data))return;
 if(await accessFeature.submit(form,data))return;
 if(form.id==='ownership-form'){
  const recipient=activeMembers().find(member=>member.id===data.member_id);
  if(!recipient||!confirm(`${recipient.nickname} 님에게 방장 권한을 넘길까요? 완료되면 현재 계정은 조원이 됩니다.`))return;
  await action(()=>api(`/projects/${pid()}/ownership/transfer`,'POST',{
   member_id:recipient.id,version:Number(form.dataset.version),
  }));
  state.invite=null;
  await refresh();
  toast(`${recipient.nickname} 님이 새 방장이 되었습니다.`);
  return;
 }
 if(form.id==='project-lifecycle-form'){
  if(data.status!=='active'&&data.status!==state.project.status&&!confirm('프로젝트 신규 참여가 중단됩니다. 상태를 변경할까요?'))return;
  await action(()=>api(`/projects/${pid()}/lifecycle`,'PATCH',{status:data.status,version:Number(form.dataset.version)}));
  state.invite=null;await refresh();return;
 }
 if(form.id.startsWith('project-milestone-')){
  const milestoneId=form.dataset.milestoneId;
  const root=`/projects/${pid()}/milestones`;
  const body={title:data.title,due_date:data.due_date||null,status:data.status};
  if(milestoneId)await action(()=>api(root+'/'+milestoneId,'PATCH',{...body,version:Number(form.dataset.version)}));
  else {form.dataset.requestId ||= createRequestId();await action(()=>api(root,'POST',{...body,requestId:form.dataset.requestId}));}
  await refresh();return;
 }
 if(form.id==='project-form'){await action(()=>api(`/projects/${pid()}`,'PATCH',{...data,goal_date:data.goal_date||null,invite_open:!!data.invite_open,version:state.project.version}));await refresh();return}
 }catch(err){if(!err.reported){save('저장 실패 · 다시 시도하세요',true);toast(err.message,{error:true})}}finally{if(button)button.disabled=false}});
document.addEventListener('change',async e=>{const x=e.target;rememberEdit(e);if(x.form?.id==='project-search-form'&&x.id!=='project-search'){queueProjectSearch();return;}if(x.classList.contains('schedule-select-checkbox')){toggleScheduleSelection(x.dataset.id,x.checked);return}if(x.id==='schedule-kind'){syncScheduleForm(x.closest('form'));return}if(x.classList.contains('member-select')){state.selected=[...document.querySelectorAll('.member-select:checked')].map(x=>x.value);state.required=state.required.filter(id=>state.selected.includes(id));state.recommend=null;render()}else if(x.classList.contains('required-select')){
 state.required=[...document.querySelectorAll('.required-select:checked')].map(x=>x.value);
 state.recommend=null;$('#recommend-results')?.remove();
 }
 else if(x.closest('#recommend-form')){state.recommend=null;$('#recommend-results')?.remove();}else if(x.classList.contains('progress-member')){state.filter.members=[...document.querySelectorAll('.progress-member:checked')].map(x=>x.value);const memberId=x.value;render();[...document.querySelectorAll('.progress-member')].find(input=>input.value===memberId)?.focus({preventScroll:true})}else if(x.id==='heat-date'){if(x.value)await navigateCalendar({heatDate:x.value});else render()}else if(x.id==='mobile-day'||x.id==='personal-week'){if(x.value)await navigateCalendar({mobileDay:x.value});else render()}else if(x.classList.contains('role-status')){await taskFeature.changeStatus(x)}else if(x.id.startsWith('filter-')&&x.id!=='filter-search'){state.filter[x.id.slice(7)]=x.type==='checkbox'?x.checked:x.value;const filterId=x.id;render();document.getElementById(filterId)?.focus({preventScroll:true})}});
document.addEventListener('input',e=>{
 rememberEdit(e);
 if(e.target.id==='project-search'&&state.modal?.type==='search'){queueProjectSearch();return;}
 
 if(e.target.id==='filter-search'){
  state.filter.search=e.target.value;
  const results=$('.progress-results');
  if(results)results.outerHTML=progressResults();
 }
});
document.addEventListener('click',async e=>{const tab=e.target.closest('[data-tab],[data-team-section]');if(tab){const next=tab.dataset.teamSection||tab.dataset.tab;if(['mine','team','team-overview'].includes(next)){
 const changes={tab:next,modal:null};
 if(next==='team'&&state.tab==='team-overview')changes.heatDate=dateNow();
 if(next==='mine'&&state.tab!=='mine'&&requestedPeriod())changes.mobileDay=requestedPeriod().start_date;
 await navigateCalendar(changes);
 }else{try{await navigatePage({tab:next,modal:null});}catch(err){toast(err.message,{error:true});}}return}const copy=e.target.closest('[data-copy]');if(copy){try{await navigator.clipboard.writeText(copy.dataset.copy);toast('복사했습니다.')}catch{toast('복사할 수 없습니다. 텍스트를 직접 선택해 주세요.',{error:true})}return}const x=e.target.closest('[data-action]');if(!x)return;const a=x.dataset.action;try{if(dashboardFeature.click(a,x))return;
 if(await taskFeature.click(a,x)||await scheduleFeature.click(a,x)||await meetingFeature.click(a,x))return;
 if(await accessFeature.click(a,x))return;
 if(a==='logout'&&DEMO_MODE){location.assign('/');return}
 if(a==='logout'){await api('/logout','POST',{});Object.assign(state,{me:null,project:null,createResult:null,joinRecoveryCode:null,modal:null,tab:'dashboard',taskView:'all',meetingView:'upcoming',showCompletedRoles:false,recommend:null,recommendNeedsRefresh:false,meetingDraft:null,recommendDraft:null,recommendAdvancedOpen:false,invite:null,selectionInitialized:false,selected:[],required:[],scheduleSelectionMode:false,selectedSchedules:{},scheduleDeleteRequest:null});render();return}
 if(a==='close-modal'){closeModal();return}
 if(a==='skip-content'){document.getElementById('main-content')?.focus();return}
 if(a==='toggle-project-analysis'){setProjectAnalysisOpen(!state.projectAnalysisOpen);return}
 if(a==='jump-section'){const target=document.getElementById(x.dataset.target);if(target){if(target.id==='project-analysis')setProjectAnalysisOpen(true);target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}return}
 if(a==='open-project-analysis'){await navigatePage({tab:'progress',modal:null});setProjectAnalysisOpen(true);const target=document.getElementById('project-analysis');target?.focus({preventScroll:true});target?.scrollIntoView({block:'start'});return}
 if(a==='analysis-open-task'){await focusAnalysisTask(x.dataset.id);return}
 if(a==='dashboard-deadline'){const deadline=x.dataset.deadline;if(['soon','late'].includes(deadline))await navigatePage({tab:'progress',modal:null,filter:{deadline}});return}
 if(a==='filter-mine'){state.filter.members=[mine()];state.filter.unassigned=false;render();$('[data-action=filter-mine]')?.focus({preventScroll:true});return}
 if(a==='filter-all'){state.filter={};render();$('#filter-search')?.focus();return}
 if(a==='search-open-result'){await openSearchResult(Number(x.dataset.index));return;}
 if(a==='search-page'){await queueProjectSearch({offset:Number(x.dataset.offset),immediate:true});return;}
 if(a==='search-retry'){await queueProjectSearch({immediate:true});return;}
 if(a==='search-reset'){const form=$('#project-search-form');if(form){for(const name of ['q','type','from','to'])form.elements[name].value='';queueProjectSearch();$('#project-search')?.focus();}return;}
 if(a==='open-search'){openModal({type:'search',title:'프로젝트 통합 검색',query:''},x);$('#project-search')?.focus();return}
 if(a==='open-appearance'){openModal({type:'appearance',title:'테마 설정'},x);return}
 if(a==='select-theme'&&state.modal?.type==='appearance'){
  if(THEMES.some(theme=>theme.id===x.dataset.themeId)){
   currentTheme=applyTheme(x.dataset.themeId,document.documentElement,themeStorage);
   for(const button of document.querySelectorAll('.theme-option'))button.setAttribute('aria-pressed',String(button.dataset.themeId===currentTheme));
  }
  return;
 }
 if(a==='open-notices'){const trigger=state.modal?.trigger;openModal({type:'notices',title:'알림'},x);if(trigger)state.modal.trigger=trigger;await loadNoticeHistory();return}
 if(a==='notice-settings'){await openNoticeSettings();return}
 if(a==='notice-page'){await loadNoticeHistory(Number(x.dataset.offset));return}
 if(a==='notice-filter'&&state.modal?.type==='notices'){if(['all','unread','read'].includes(x.dataset.filter)){state.modal.filter=x.dataset.filter;state.modal.history=null;render();document.querySelector('[data-action=notice-filter][aria-pressed=true]')?.focus();await loadNoticeHistory();}return}
 if(a==='read-visible-notices'&&state.modal?.type==='notices'){for(const n of visibleNotices().filter(n=>!n.read_at))await action(()=>api(`/projects/${pid()}/notifications/${n.id}/read`,'POST',{}));await refresh();await loadNoticeHistory(state.modal?.history?.offset||0);return}
 if(a==='read-all-notices'){for(const n of state.notifications.filter(n=>!n.read_at))await action(()=>api(`/projects/${pid()}/notifications/${n.id}/read`,'POST',{}));await refresh();return}
 if(a==='read-notice'){await action(()=>api(`/projects/${pid()}/notifications/${x.dataset.id}/read`,'POST',{}));await refresh();await loadNoticeHistory(state.modal?.history?.offset||0);return}
 if(a==='rotate-recovery'){
  if(!confirm('새 복구 코드를 발급할까요? 이전 코드는 즉시 무효가 됩니다.'))return;
  const accountId=mine();
  x.disabled=true;
  try{
   const {recoveryCode}=await action(()=>api(`/projects/${pid()}/recovery/rotate`,'POST',{}));
   if(mine()!==accountId)return;
   state.joinRecoveryCode=null;
   openModal({type:'recovery-rotated',title:'새 복구 코드 보관',data:recoveryCode},x);
  }finally{x.disabled=false;}
  return;
 }
 if(a==='delete-milestone'){
  if(!confirm('이 마일스톤을 삭제할까요? 기존 과제와 회의는 삭제되지 않습니다.'))return;
  await action(()=>api(`/projects/${pid()}/milestones/${x.dataset.id}`,'DELETE',{version:Number(x.dataset.version)}));await refresh();return;
 }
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
 }catch(err){toast(err.message,{error:true})}});
const accessFeature=createAccessFeature(state,{api,action,render,load,applyLocation,recordView});
const {authView,loadInvite}=accessFeature;
const scheduleFeature=createScheduleFeature(state,{api,action,pid,mine,render,refresh,navigateCalendar,toast,save,openModal,availabilityPeriod,requestedPeriod,submitted});
const {mineView,scheduleForm,quickBusyForm,syncScheduleForm,toggleScheduleSelection}=scheduleFeature;
const meetingFeature=createMeetingFeature(state,{api,action,pid,mine,member,activeMembers,availabilityPeriod,requestedPeriod,submitted,render,refresh,navigateCalendar,navigatePage,recordView,toast,openModal});
const {teamView,teamOverview,submissionProgress,meetingShareForm,meetingEditForm}=meetingFeature;
const taskFeature=createTaskFeature(state,{mine,member,activeMembers,render,api,action,pid,refresh,save,toast,openModal,recordView});
const {tasksView,deadlineText}=taskFeature;
for(const [event,handler] of [['dragstart',taskFeature.dragStart],['dragover',taskFeature.dragOver],['drop',taskFeature.drop],['dragend',taskFeature.dragEnd]])document.addEventListener(event,handler);
const dashboardFeature=createDashboard({state,mine,pid,deadlines,submissionProgress,submitted,requestedPeriod,progressBar,meetingFeature,taskFeature,render});

window.addEventListener('hashchange',()=>{applyLocation().catch(error=>toast(error.message,{error:true}));});
if(DEMO_MODE){
 $('#demo-banner').hidden=false;
 $('#reset-demo').addEventListener('click',async event=>{
  const button=event.currentTarget;
  if(!window.confirm('시연 중 변경한 내용을 지우고 가상 데이터를 다시 생성할까요?'))return;
  button.disabled=true;
  try{
   await api('/start','POST',{reset:true});
   history.replaceState(null,'','/demo');
   location.reload();
  }catch(error){toast(error.message,{error:true});button.disabled=false;}
 });
}
const start=DEMO_MODE?api('/start','POST',{}):api('/service').then(({creation})=>{state.creation=creation;});
start.then(()=>load()).then(applyLocation).catch(e=>{$('#app').innerHTML=`<div class="auth"><div class="card error"><h2>${e.status===403?'접근 권한이 없습니다':'불러오지 못했습니다'}</h2><p>${esc(e.message)}</p><button onclick="location.reload()">다시 시도</button></div></div>`});
setInterval(async()=>{
 if(polling||!canPoll())return;
 polling=true;
 try{await load({background:true});}
 catch{if(canPoll())save('자동 갱신 실패 · 다시 시도하세요',true);}
 finally{polling=false;}
},15000);
