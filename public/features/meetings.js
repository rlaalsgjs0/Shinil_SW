import {helpTip} from '../shared/ui.js';
import { renderCalendarFrame, calendarToday } from '../calendar.js';
import { API_BASE, APP_PATH } from '../config.js';
import { viewHash } from '../navigation.js';
import { addDays, calendarWeek, minutes as min, slotState, weekday as day } from '../shared/availability.js';
import { $, esc, week, dateNow, hm, createRequestId, meetingGroup } from '../view.js';

const meetingViews=[
 {key:'upcoming',label:'예정',empty:'진행 중이거나 예정된 회의가 없습니다.'},
 {key:'past',label:'지난 회의',empty:'지난 회의가 없습니다.'},
 {key:'cancelled',label:'취소',empty:'취소된 회의가 없습니다.'},
];

export function createMeetingFeature(state,{api,action,pid,mine,member,activeMembers,deadlines,availabilityPeriod,requestedPeriod,submitted,render,refresh,navigateCalendar,recordView,toast,openModal}){
 document.addEventListener('keydown',e=>{
  if(!e.target.matches('[data-action="heat-cell"]'))return;
  const steps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
  const step=steps[e.key];
  if(!step)return;
  e.preventDefault();
  const current=Number(e.target.dataset.slot),next=current+step;
  if(Math.abs(step)===1&&Math.floor(current/7)!==Math.floor(next/7))return;
  const target=$(`[data-action="heat-cell"][data-slot="${next}"]`);
  if(!target)return;
  e.target.tabIndex=-1;
  target.tabIndex=0;
  state.heatSlot=next;
  target.focus();
 });
 function submissionProgress(){
  const period=availabilityPeriod(),members=activeMembers(),missing=members.filter(m=>!submitted(m.id,period));
  const remind=missing.some(m=>m.id!==mine());
  return `<section class="card flow-card">
   <h2>${requestedPeriod()?'요청 기간 가능 시간':'이번 주 가능 시간'} · ${members.length-missing.length}/${members.length}명 제출</h2>
   <p>${period.start_date} ~ ${period.end_date}</p>
   <p class="muted">${missing.length?`제출 대기 · ${missing.map(m=>esc(m.nickname)).join(', ')}`:'모든 팀원이 제출했어요.'}</p>
   <div class="row">
    ${state.tab==='dashboard'?'<button data-tab="team">회의 시간 찾기</button>':''}
    ${remind?'<button class="ghost" data-action="remind-availability">미제출 팀원에게 알림</button>':''}
   </div>
  </section>`;
 }
 function selectedChecks(){return `<div class="row"><button type="button" class="small ghost" data-action="select-all">전체 선택</button><button type="button" class="small ghost" data-action="select-none">전체 해제</button></div><div class="member-checks">${activeMembers().map(m=>`<label><input type="checkbox" class="member-select" value="${m.id}" ${state.selected.includes(m.id)?'checked':''}>${esc(m.nickname)}</label>`).join('')}</div>`}
 function meetingStatus(meeting){
  return meeting.status==='cancelled'?'취소됨':meeting.version>1?'변경됨':'확정';
 }
 function meetingTime(meeting){
  const startDate=meeting.start_at.slice(0,10),endDate=meeting.end_at.slice(0,10);
  const time=value=>value.slice(11).split(':').slice(0,2).map(part=>part.padStart(2,'0')).join(':');
  const start=time(meeting.start_at),end=time(meeting.end_at);
  return `${startDate} ${start} ~ ${startDate===endDate?'':endDate+' '}${end} (한국 시간)`;
 }
 function meetingShareText(meeting){
  const lines=[`[회의 ${meetingStatus(meeting)}] ${meeting.title}`,meetingTime(meeting)];
  if(meeting.agenda)lines.push(`안건: ${meeting.agenda}`);
  const hash=viewHash({tab:'team',projectId:pid(),meetingId:meeting.id});
  lines.push(`팀타임 회의: ${location.origin}${APP_PATH}${hash}`);
  return lines.join('\n');
 }
 function meetingShareForm(meeting){
  return `<label>공유 문구<textarea readonly>${esc(meetingShareText(meeting))}</textarea></label>`;
 }
 function meetingEditForm(meeting){
  const date=meeting.start_at.slice(0,10);
  const end=meeting.end_at.slice(0,10)>date?'00:00':meeting.end_at.slice(11,16);
  return `<form id="meeting-edit-form" data-id="${meeting.id}" data-version="${meeting.version}">
   <label>제목<input name="title" value="${esc(meeting.title)}" required></label>
   <label>안건<textarea name="agenda">${esc(meeting.agenda)}</textarea></label>
   <div class="form-row">
    <label>날짜<input type="date" name="date" value="${date}" required></label>
    <label>시작<input type="time" name="start" step="1800" value="${meeting.start_at.slice(11,16)}" required></label>
    <label>종료<input type="time" name="end" step="1800" value="${end}" required></label>
   </div>
   <h3>참석 대상</h3>
   <div class="member-checks">${activeMembers().map(m=>`<label><input type="checkbox" name="attendee" value="${m.id}" ${meeting.attendees.includes(m.id)?'checked':''}>${esc(m.nickname)}</label>`).join('')}</div>
   <label class="check"><input type="checkbox" name="includeAvoid">시간·참석자 변경 시 기피 시간 허용</label>
   <p class="muted tiny">시간·참석자 변경은 저장 직전에 최신 일정과 충돌을 다시 확인합니다.</p>
   <button>저장</button>
  </form>`;
 }
 function nextMeetingView(heading='h2'){
  const now=state.meetingViewRenderedAt=Date.now();
  const next=state.meetings.map(meeting=>({meeting,group:meetingGroup(meeting,now)}))
   .filter(({group})=>group==='ongoing'||group==='upcoming')
   .sort((a,b)=>a.meeting.start_at.localeCompare(b.meeting.start_at))[0];
  return `<section class="card"><${heading}>다음 회의</${heading}>${next?`
   ${next.group==='ongoing'?'<span class="pill available">진행 중</span>':''}
   <button class="link dashboard-item" data-action="open-meeting" data-id="${esc(next.meeting.id)}">
    <strong>${esc(next.meeting.title)}</strong>
    <span class="tiny">${esc(meetingTime(next.meeting))}</span>
   </button>`:'<p class="muted">진행 중이거나 예정된 회의가 없습니다.</p>'}
  </section>`;
 }
 function meetingsView(){
  const now=state.meetingViewRenderedAt=Date.now();
  const view=meetingViews.find(item=>item.key===state.meetingView)??meetingViews[0];
  const meetings=state.meetings.map(meeting=>({meeting,group:meetingGroup(meeting,now)}))
   .filter(({group})=>group===view.key||(view.key==='upcoming'&&group==='ongoing'))
   .sort((a,b)=>view.key==='upcoming'
    ?a.meeting.start_at.localeCompare(b.meeting.start_at)
    :b.meeting.start_at.localeCompare(a.meeting.start_at));
  const renderMeeting=({meeting,group})=>{
   const cancelled=meeting.status==='cancelled',key=esc(meeting.id);
   const owner=state.me.role==='owner';
   const status=group==='ongoing'?'진행 중':meetingStatus(meeting);
   return `<article id="meeting-${key}" class="list-item meeting-item" tabindex="-1">
    <div class="row between"><h3>${esc(meeting.title)}</h3><span class="pill ${cancelled?'unknown':'available'}">${status}</span></div>
    <p>${esc(meetingTime(meeting))}</p>
    ${meeting.agenda?`<p class="meeting-agenda">${esc(meeting.agenda)}</p>`:''}
    <p class="muted tiny">${meeting.attendees.map(member).map(esc).join(', ')}</p>
    <div class="row meeting-actions">
     <button class="small ghost" data-action="copy-meeting" data-id="${key}">회의 정보 복사</button>
     ${cancelled?'':`<a class="small ghost meeting-download" href="${API_BASE}/projects/${encodeURIComponent(pid())}/meetings/${encodeURIComponent(meeting.id)}/calendar.ics" download>캘린더에 추가 (.ics)</a>`}
     ${owner&&!cancelled?`<button class="small ghost" data-action="edit-meeting" data-id="${key}">수정</button><button class="small danger" data-action="cancel-meeting" data-id="${key}" data-version="${meeting.version}">취소</button>`:''}
    </div>
   </article>`;
  };
  return `<section class="card flow-card meetings-card"><div class="help-heading"><h2>회의 일정</h2>${helpTip("가져온 캘린더 일정은 자동 갱신되지 않습니다. 시간 변경 시 최신 파일을 다시 공유하고, 취소 시 개인 캘린더에서도 삭제해 주세요.")}</div>
   <nav class="row" aria-label="회의 목록 보기">
    ${meetingViews.map(({key,label})=>`<button type="button" class="small ${key===view.key?'':'ghost'}" data-action="meeting-view" data-view="${key}" aria-pressed="${key===view.key}">${label}</button>`).join('')}
   </nav>
   ${meetings.length?`${meetings.map(renderMeeting).join('')}`:`<p class="muted">${view.empty}</p>`}
  </section>`;
 }
 async function focusMeeting(id,{record=true}={}){
  const meeting=state.meetings.find(item=>item.id===id);
  if(!meeting)return false;
  const group=meetingGroup(meeting);
  const meetingView=group==='ongoing'?'upcoming':group;
  if(state.tab!=='team'){
   if(!await navigateCalendar({tab:'team',meetingView},{record:false}))return false;
  }else{
   state.meetingView=meetingView;
   render();
  }
  if(record)recordView({projectId:pid(),meetingId:id});
  document.getElementById(`meeting-${id}`)?.focus();
  return true;
 }
 document.addEventListener('toggle',event=>{
  if(event.target.matches?.('.calendar-member-filter')&&event.target.isConnected)state.calendarMembersOpen=event.target.open;
 },true);
 document.addEventListener('change',event=>{
  if(event.target.name!=='calendar-member')return;
  const filter=event.target.closest('.calendar-member-filter');
  if(filter)updateCalendarMembers([...filter.querySelectorAll('input:checked')].map(input=>input.value));
 });
 function calendarMemberIds(){
  const active=activeMembers().map(member=>member.id);
  return state.calendarMembers===null?active:active.filter(id=>state.calendarMembers.includes(id));
 }
 function calendarMemberFilter(ids){
  const members=activeMembers();
  return `<details class="calendar-member-filter" ${state.calendarMembersOpen?'open':''}>
   <summary>표시할 팀원 · <span id="calendar-member-count" role="status">${members.length}명 중 ${ids.length}명</span></summary>
   <div class="row"><button type="button" class="small ghost" data-action="calendar-members-all">전체 선택</button></div>
   <div class="member-checks">${members.map(member=>`<label><input type="checkbox" name="calendar-member" value="${esc(member.id)}" ${ids.includes(member.id)?'checked':''}>${esc(member.nickname)}</label>`).join('')}</div>
  </details>`;
 }
 function calendarContent(start,ids){
  return ids.length?teamCalendar(start,ids):'<p class="muted">시간표에 표시할 팀원을 선택하세요.</p>';
 }
 function updateCalendarMembers(ids){
  state.calendarMembers=ids;
  const filter=$('.calendar-member-filter');
  state.calendarMembersOpen=filter.open;
  const selected=calendarMemberIds();
  for(const input of filter.querySelectorAll('input'))input.checked=selected.includes(input.value);
  $('#calendar-member-count').textContent=`${activeMembers().length}명 중 ${selected.length}명`;
  const grid=$('#team-calendar-grid');
  const {scrollTop=0,scrollLeft=0}=grid.querySelector('.calendar-scroll')??{};
  grid.innerHTML=calendarContent(calendarWeek(state.heatDate).startDate,selected);
  const next=grid.querySelector('.calendar-scroll');
  if(next){
   next.scrollTop=scrollTop;
   next.scrollLeft=scrollLeft;
  }
 }
 function teamCalendar(start,selected){
 const dates=Array.from({length:7},(_,i)=>addDays(start,i));
 const columns=dates.map((d,j)=>`<div class="calendar-day-track ${d===calendarToday()?'is-today':''}" data-date="${d}"><div class="team-slot-layer">${Array.from({length:48},(_,i)=>{const n=i*30,states=selected.map(id=>slotState(state.schedules,id,d,n,n+30)),ok=states.filter(x=>x==='available').length,unknown=states.filter(x=>x==='unknown').length;return `<button type="button" class="heat heat-${!selected.length||unknown?'unknown':ok===selected.length?'all':ok?'some':'none'}" title="가능 ${ok} / 선택 ${selected.length} · 미입력 ${unknown}" data-action="heat-cell" data-date="${d}" data-min="${n}" data-slot="${i*7+j}" tabindex="${(state.heatSlot??0)===i*7+j?0:-1}" aria-label="${d.slice(5)} ${week[day(d)]}요일 ${hm(n)}, ${selected.length}명 중 ${ok}명 가능, 미입력 ${unknown}명" aria-haspopup="dialog"></button>`}).join('')}</div></div>`).join('');
 return renderCalendarFrame({dates,columns,team:true});
 }
 function teamView(){const start=calendarWeek(state.heatDate).startDate,selected=state.selected;const prefs=state.prefs||{},calendarMembers=calendarMemberIds();
  const defaults=availabilityPeriod(),active=requestedPeriod();
  const suggestedRange=state.recommend?.options;
  const startDate=suggestedRange?.startDate??active?.start_date??(prefs.startDate>=dateNow()?prefs.startDate:defaults.start_date);
  const endDate=suggestedRange?.endDate??active?.end_date??(prefs.endDate>=dateNow()?prefs.endDate:defaults.end_date);
  return `<div class="stack team-schedule-home">
  <section class="card team-calendar"><div class="row between team-calendar-header"><div class="help-heading"><h2 id="team-calendar-heading" tabindex="-1">팀 시간표</h2><span class="calendar-range">${start.slice(5).replace("-","/")}–${addDays(start,6).slice(5).replace("-","/")}</span>${helpTip("좌우로 날짜를 탐색할 수 있습니다. 키보드에서는 방향키로 이동하고 Enter로 상세 상태를 엽니다.")}</div><div class="row calendar-controls"><button class="small ghost" data-action="team-calendar-nav" data-offset="-7" aria-label="이전 주">‹</button><button class="small ghost" data-action="team-calendar-today">오늘</button><button class="small ghost" data-action="team-calendar-nav" data-offset="7" aria-label="다음 주">›</button><label>기준 날짜<input id="heat-date" type="date" value="${state.heatDate}"></label></div></div>${calendarMemberFilter(calendarMembers)}<div class="row tiny muted"><span class="heat-legend"><i class="heat-all"></i>모두 가능</span><span class="heat-legend"><i class="heat-some"></i>일부 가능</span><span class="heat-legend"><i class="heat-none"></i>가능 없음</span><span class="heat-legend"><i class="heat-unknown"></i>미입력 포함</span></div><span id="heat-keyboard" hidden>좌우로 날짜를 탐색할 수 있습니다. 키보드에서는 방향키로 이동하고 Enter로 상세 상태를 엽니다.</span><div id="team-calendar-grid">${calendarContent(start,calendarMembers)}</div></section>
   ${teamScheduleOverview()}
   ${state.me.role==='owner'?submissionProgress():''}
   <div class="meeting-workspace"><section class="card flow-card">
    <h2 id="meeting-recommend-heading" tabindex="-1">회의 시간 추천</h2>
    <form id="recommend-form">
     <fieldset class="recommend-attendees">
      <legend>참석 대상</legend>
      ${selectedChecks()}
      <p class="muted tiny">${selected.length}명 선택</p>
      <button type="button" class="small ghost" data-action="copy-calendar-members">시간표에 표시된 팀원 가져오기</button>
     </fieldset>
     <div class="form-row">
      <label>조회 시작<input type="date" name="startDate" value="${esc(startDate)}" required></label>
      <label>조회 종료<input type="date" name="endDate" value="${esc(endDate)}" required></label>
      <label>회의 길이<select name="duration">${[30,60,90,120,150,180].map(n=>`<option value="${n}" ${Number(prefs.duration||60)===n?'selected':''}>${n}분</option>`).join('')}</select></label>
     </div>
     <details id="recommend-advanced" class="recommend-advanced" ${state.recommendAdvancedOpen?'open':''}>
      <summary>고급 조건</summary>
      <div class="form-row">
       <label>검색 시작<input type="time" name="from" step="1800" value="${hm(prefs.from??540)}"></label>
       <label>검색 종료<input type="time" name="to" step="1800" value="${hm((prefs.to??1320)%1440)}"></label>
       <label>추천 방식<select name="mode"><option value="all" ${prefs.mode!=='max'?'selected':''}>전원 참석</option><option value="max" ${prefs.mode==='max'?'selected':''}>최대 인원 참석</option></select></label>
       <label>추천 개수<input type="number" name="topN" min="1" max="20" value="${esc(prefs.topN||5)}"></label>
      </div>
      ${selected.length?`<fieldset class="recommend-attendees">
       <legend>필수 참석자</legend>
       <div class="member-checks">${selected.map(id=>`<label><input type="checkbox" class="required-select" value="${id}" ${state.required.includes(id)?'checked':''}>${esc(member(id))}</label>`).join('')}</div>
      </fieldset>`:''}
      <div class="row">
       <label class="check"><input type="checkbox" name="weekends" ${(prefs.weekends??true)?'checked':''}>주말 포함</label>
       <label class="check"><input type="checkbox" name="includeAvoid" ${prefs.includeAvoid?'checked':''}>기피 시간 포함</label>
       <label class="check"><input type="checkbox" name="overlap" ${prefs.overlap?'checked':''}>겹치는 후보도 보기</label>
      </div>
     </details>
     ${selected.length?'':'<p class="alert">추천할 팀원을 한 명 이상 선택하세요.</p>'}
     <div class="row">
      <button type="submit" ${selected.length?'':'disabled'}>추천 찾기</button>
      ${state.me.role==='owner'?'<button type="button" class="ghost" data-action="request-availability">이 기간 입력 요청</button>':''}
     </div>
    </form>
    ${state.recommendError?`<p class="alert error" id="recommend-error" role="alert" tabindex="-1">${esc(state.recommendError)}</p>`:''}
    ${recommendResults()}
   </section>${meetingsView()}</div></div>`}
 function teamScheduleOverview(){
  const due=deadlines().sort((a,b)=>a.days-b.days||a.title.localeCompare(b.title,'ko'));
  const goalDate=state.project.goal_date;
  return `<section class="stack team-schedule-overview" aria-labelledby="team-schedule-overview-heading">
   <div class="row between">
    <h2 id="team-schedule-overview-heading">팀 일정 요약</h2>
    <button type="button" class="ghost" data-action="team-schedule-jump" data-target="meeting-recommend-heading">회의 잡기</button>
   </div>
   <div class="team-schedule-cards">
    <section class="card"><h3>프로젝트 목표일</h3>
     ${goalDate?`<time datetime="${esc(goalDate)}">${esc(goalDate)}</time>`:'<p class="muted">정해진 목표일이 없습니다.</p>'}
    </section>
    ${nextMeetingView('h3')}
    <section class="card"><div class="row between"><h3>과제 마감</h3><span class="pill">${due.length}개</span></div>
     ${due.length?`<ul class="deadline-list">${due.slice(0,3).map(task=>`<li>
      <button type="button" class="link deadline-task-link" data-action="open-task-summary" data-id="${esc(task.id)}">${esc(task.title)}</button>
      <div class="deadline-list-date">
       <span class="pill ${task.days<0?'late':''}">${task.days<0?`${-task.days}일 초과`:task.days===0?'오늘':`D-${task.days}`}</span>
       <time datetime="${esc(task.due_date)}">${esc(task.due_date)}</time>
      </div></li>`).join('')}</ul>`:'<p class="muted">마감일이 있는 미완료 과제가 없습니다.</p>'}
     <button type="button" class="link" data-team-section="tasks">과제·역할 보기</button>
    </section>
   </div>
  </section>`;
 }
 function recommendResults(){
  if(!state.recommend)return state.recommendNeedsRefresh?'<p class="alert" role="status">팀 일정이 변경됐어요. 회의 시간을 다시 검색해 주세요.</p>':'';
  const {items,options,unknownMembers}=state.recommend;
  const canExtend=options.endDate<addDays(options.startDate,60);
  const canShorten=options.duration>30;
  const required=options.required;
  return `<section class="recommend-results" id="recommend-results" tabindex="-1"><h3>추천 결과 · ${items.length}개</h3>
   ${items.length?items.map((r,i)=>`<article class="result">
    <div class="row between"><b>${r.date} (${week[day(r.date)]}) ${r.start}~${r.end}</b><span class="pill ${r.attending.length===r.total?'available':'unknown'}">${r.attending.length}/${r.total}명 참석 가능</span></div>
    <details class="recommend-attendance"><summary>참석자 상세</summary>
    ${required.length?`<p class="tiny"><b>필수 참석자 ${required.length}명 모두 가능</b> · ${required.map(member).map(esc).join(', ')}</p>`:''}
    <p class="tiny">가능 ${r.attending.length}명${r.attending.length?' · '+r.attending.map(member).map(esc).join(', '):''}<br>
    불가 ${r.unavailable.length}명${r.unavailable.length?' · '+r.unavailable.map(member).map(esc).join(', '):''}<br>
    미입력 ${r.unknown.length}명${r.unknown.length?' · '+r.unknown.map(member).map(esc).join(', '):''}
    ${r.avoidCount?`<br>기피 시간 포함 · ${r.avoidCount}명`:''}</p>
    </details>
    ${state.me.role==='owner'?`<button data-action="confirm-meeting" data-index="${i}">이 시간으로 회의 확정</button>`:''}
   </article>`).join(''):`<div class="alert">
    <p>${options.mode==='all'?'선택한 전원이 참석 가능한 시간이 없어요.':'조건에 맞는 시간이 없어요.'}</p>
    ${unknownMembers?.length?`<p class="tiny">미입력 시간이 있는 팀원 · ${unknownMembers.map(member).map(esc).join(', ')}</p>`:''}
    <div class="row">
    ${canExtend?'<button class="ghost" data-action="extend-recommend">기간 1주 늘려 검색</button>':''}
    ${canShorten?'<button class="ghost" data-action="shorten-recommend">30분 줄여 검색</button>':''}
    ${state.me.role==='owner'&&activeMembers().some(m=>m.id!==mine()&&!submitted(m.id,{start_date:options.startDate,end_date:options.endDate}))?'<button class="ghost" data-action="request-result-availability">검색 기간 미제출 팀원에게 요청</button>':''}
    </div>
   </div>`}</section>`;
 }
 async function searchMeetings(body){
  const projectId=pid();
  state.recommendError=null;
  $('#recommend-error')?.remove();
  let result;
  try{
   result=await action(()=>api(`/projects/${projectId}/recommend`,'POST',body),{
    pending:'회의 시간 검색 중…',
    success:'회의 시간 검색 완료',
    failure:'회의 시간 검색 실패',
    notifyError:false,
   });
  }catch(error){
   if(pid()!==projectId||state.tab!=='team')return false;
   state.recommendError=`회의 시간을 검색하지 못했어요. ${error.message} 조건을 확인한 뒤 ‘추천 찾기’를 다시 눌러 주세요.`;
   render();
   $('#recommend-error')?.focus();
   return false;
  }
  if(pid()!==projectId||state.tab!=='team')return false;
  state.recommend={...result,selected:[...body.selected]};
  state.recommendNeedsRefresh=false;
  state.prefs=body;
  state.recommendDraft=null;
  render();
  $('#recommend-results')?.focus();
  return true;
 }
 async function submit(form,data){
  if(form.id==='recommend-form'){const body={...data,selected:state.selected,required:state.required,duration:Number(data.duration),topN:Number(data.topN),from:min(data.from),to:data.to==='00:00'?1440:min(data.to),upcoming:true,weekends:!!data.weekends,includeAvoid:!!data.includeAvoid,overlap:!!data.overlap};await searchMeetings(body);return true}
  if(form.id==='meeting-form'){form.dataset.requestId ||= createRequestId();const r=state.recommend.items[Number(form.dataset.index)];const attendees=[...form.querySelectorAll('input[name=attendee]:checked')].map(x=>x.value);const body={...state.recommend.options,selected:[...r.attending,...r.unavailable,...r.unknown],date:r.date,start:r.start,end:r.end,attendees,title:data.title,agenda:data.agenda,requestId:form.dataset.requestId};let meetingId;try{({id:meetingId}=await action(()=>api(`/projects/${pid()}/meetings`,'POST',body)));}
  catch(error){
   if(error.status!==409)throw error;
   const search={...state.recommend.options,selected:state.recommend.selected};
   state.meetingDraft={title:data.title,agenda:data.agenda};
   state.modal=null;
   state.recommend=null;
   state.recommendNeedsRefresh=true;
   render();
   if(await searchMeetings(search))toast('일정이 바뀌어 다시 검색했어요. 새 시간을 선택하면 제목과 안건을 이어서 쓸 수 있어요.');
   return true;
  }
  state.modal=null;state.recommend=null;state.meetingDraft=null;await refresh();await focusMeeting(meetingId);toast('회의를 확정했어요.');return true}
  if(form.id==='meeting-edit-form'){
   const previous=state.modal.data;
   const attendees=[...form.querySelectorAll('input[name=attendee]:checked')].map(input=>input.value);
   const {date,start,title,agenda}=data;
   const end=data.end==='00:00'&&min(start)>0?'24:00':data.end;
   const oldDate=previous.start_at.slice(0,10);
   const oldEnd=previous.end_at.slice(0,10)>oldDate?'24:00':previous.end_at.slice(11,16);
   const scheduleChanged=date!==oldDate||start!==previous.start_at.slice(11,16)||end!==oldEnd||
    attendees.length!==previous.attendees.length||attendees.some(id=>!previous.attendees.includes(id));
   const body={title,agenda,version:Number(form.dataset.version)};
   if(scheduleChanged){
    if(!attendees.length)throw Error('참석 대상자를 한 명 이상 선택하세요.');
    if(min(end)<=min(start))throw Error('종료 시각은 시작 시각 이후여야 합니다.');
    Object.assign(body,{date,start,end,attendees,includeAvoid:!!data.includeAvoid});
   }
   await action(()=>api(`/projects/${pid()}/meetings/${form.dataset.id}`,'PATCH',body));
   state.modal=null;
   await refresh();
   await focusMeeting(form.dataset.id);
   return true;
  }
 }
 async function click(a,x){
  if(a==="team-calendar-nav"||a==="team-calendar-today"){await navigateCalendar({heatDate:a==="team-calendar-today"?dateNow():addDays(state.heatDate,Number(x.dataset.offset))});return true}
  if(['remind-availability','request-availability','request-result-availability'].includes(a)){
   let body={};
   if(a==='request-availability'){
    const form=x.form;
    const start=form.elements.startDate,end=form.elements.endDate;
    if(!start.reportValidity()||!end.reportValidity())return true;
    body={start_date:start.value,end_date:end.value};
   }else if(a==='request-result-availability'){
    const {startDate,endDate}=state.recommend.options;
    body={start_date:startDate,end_date:endDate};
   }
   x.disabled=true;
   try{
    const {count}=await action(()=>api(`/projects/${pid()}/availability/remind`,'POST',body));
    if(a!=='remind-availability')await refresh();
    toast(count?`${count}명에게 앱 알림을 보냈어요.`:
      a==='remind-availability'?'이 기간에 새로 알릴 팀원이 없어요.':'입력 요청 기간을 저장했어요.');
   }finally{x.disabled=false;}
   return true;
  }
  if(a==='extend-recommend'||a==='shorten-recommend'){
   const options={...state.recommend.options,selected:state.selected};
   if(a==='shorten-recommend')options.duration-=30;
   else options.endDate=[addDays(options.endDate,7),addDays(options.startDate,60)].sort()[0];
   x.disabled=true;
   try{await searchMeetings(options);}finally{x.disabled=false;}
   return true;
  }
  if(a==='calendar-members-all'){updateCalendarMembers(null);return true}
  if(a==='copy-calendar-members'){
   const ids=calendarMemberIds();
   if(!ids.length){toast('시간표에 표시할 팀원을 먼저 선택하세요.');return true}
   state.selected=ids;
   state.required=state.required.filter(id=>ids.includes(id));
   Object.assign(state,{recommend:null,recommendError:null,recommendNeedsRefresh:false});
   render();
   $('[data-action="copy-calendar-members"]')?.focus({preventScroll:true});
   toast(`시간표에서 ${ids.length}명을 가져왔어요.`);
   return true;
  }
  if(a==='select-all'){state.selected=activeMembers().map(x=>x.id);state.recommend=null;render();return true}
  if(a==='select-none'){state.selected=[];state.required=[];state.recommend=null;render();return true}
  if(a==='heat-cell'){
   state.heatSlot=Number(x.dataset.slot);
   openModal({type:'heat',title:'시간별 팀원 상태',date:x.dataset.date,min:Number(x.dataset.min),memberIds:calendarMemberIds()},x);
   return true;
  }
  if(a==='meeting-view'){
   state.meetingView=x.dataset.view;
   recordView();
   render();
   $(`[data-action="meeting-view"][aria-pressed="true"]`)?.focus();
   return true;
  }
  if(a==='team-schedule-jump'){
   const heading=document.getElementById(x.dataset.target);
   heading?.focus({preventScroll:true});
   heading?.scrollIntoView({block:'start'});
   return true;
  }
  if(a==='calendar-meeting'||a==='open-meeting'){
   await focusMeeting(x.dataset.id);
   return true;
  }
  if(a==='copy-meeting'){
   const meeting=state.meetings.find(item=>item.id===x.dataset.id);
   if(!meeting)return true;
   try{
    await navigator.clipboard.writeText(meetingShareText(meeting));
    toast('회의 정보를 복사했어요.');
   }catch{
    openModal({type:'meeting-share',title:'회의 정보 복사',data:meeting},x);
    const field=document.querySelector('[role="dialog"] textarea');
    field?.focus();
    field?.select();
   }
   return true;
  }
  if(a==='confirm-meeting'){openModal({type:'meeting',title:'회의 확정',index:Number(x.dataset.index)},x);return true}
  if(a==='edit-meeting'){openModal({type:'meeting-edit',title:'회의 수정',data:state.meetings.find(m=>m.id===x.dataset.id)},x);return true}
  if(a==='cancel-meeting'){if(!confirm('이 회의를 취소할까요? 참석자의 시간표에 추가된 회의 점유도 제거됩니다.'))return true;await action(()=>api(`/projects/${pid()}/meetings/${x.dataset.id}`,'PATCH',{version:Number(x.dataset.version),cancel:true}));await refresh();await focusMeeting(x.dataset.id);return true}
 }
 return {teamView,submissionProgress,meetingShareForm,meetingEditForm,nextMeetingView,focusMeeting,submit,click};
}
