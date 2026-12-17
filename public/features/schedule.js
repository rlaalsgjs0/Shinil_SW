import {personalConflicts} from '../shared/schedule-insights.js';
import {helpTip} from '../shared/ui.js';
import { addDays, calendarWeek, minutes as min, slotState, weekday as day } from '../shared/availability.js';
import { renderCalendar, SCHEDULE_COLORS, calendarTime } from '../calendar.js';
import { $, esc, week, dateNow, hm, label, createRequestId } from '../view.js';

export function createScheduleFeature(state,{api,action,pid,mine,render,refresh,navigateCalendar,toast,save,openModal,availabilityPeriod,requestedPeriod,submitted}){
 const info=helpTip;
 function scheduleForm(s={}){
  const kind=s.kind||'weekly',start=hm(s.start_min??540),end=hm((s.end_min??600)%1440);
  const selectedDays=s.days||[s.day??day(state.mobileDay)],isDate=kind==='date',fixedStatus=['sleep','avoid'].includes(kind);
  const status=kind==='sleep'?'unavailable':kind==='avoid'?'avoid':s.status||'unavailable';
  return `<form id="schedule-form" data-id="${s.id||''}"><label>종류<select name="kind" id="schedule-kind"><option value="weekly" ${kind==='weekly'?'selected':''}>매주 반복</option><option value="date" ${isDate?'selected':''}>특정 날짜에 추가</option><option value="sleep" ${kind==='sleep'?'selected':''}>취침시간</option><option value="avoid" ${kind==='avoid'?'selected':''}>반복 기피 시간</option></select></label>
  <fieldset class="schedule-days" data-schedule-days ${isDate?'hidden':''}><legend>반복 요일 · 여러 개 선택 가능</legend><div class="weekday-choices">${[1,2,3,4,5,6,0].map(i=>`<label class="weekday-choice"><input type="checkbox" name="days" value="${i}" ${selectedDays.includes(i)?'checked':''} ${isDate?'disabled':''}><span>${week[i]}</span></label>`).join('')}</div><div class="row"><button type="button" class="link small" data-action="schedule-days" data-mode="weekdays">평일</button><button type="button" class="link small" data-action="schedule-days" data-mode="all">매일</button><button type="button" class="link small" data-action="schedule-days" data-mode="none">선택 해제</button></div></fieldset>
  <label data-schedule-date ${isDate?'':'hidden'}>날짜<input type="date" name="date" value="${esc(s.date||state.mobileDay)}" ${isDate?'required':'disabled'}></label>
  ${s.id?'':`<label class="check" data-replace-weekly ${isDate?'':'hidden'}><input type="checkbox" name="replace_weekly" ${isDate?'':'disabled'}>이날은 반복 일정 대신 날짜별 일정만 적용</label>`}
  <div class="form-row"><label>시작<input type="time" name="start" step="1800" value="${start}" required></label><label>종료<input type="time" name="end" step="1800" value="${end}" required></label><label>상태<select name="status" ${fixedStatus?'disabled':''}>${['available','unavailable','avoid'].map(x=>`<option value="${x}" ${status===x?'selected':''}>${label(x)}</option>`).join('')}</select></label></div>
  <label>일정 이름<input name="title" maxlength="100" value="${esc(s.title||'')}" placeholder="예: 수업"></label><label class="check"><input type="checkbox" name="share_title" ${s.share_title?'checked':''}>팀원에게 일정 이름 공유</label>
  <p class="muted tiny">종료가 시작보다 빠르거나 같으면 다음 날까지 이어집니다. 가능은 초록색, 불가능·취침은 빨간색, 기피는 노란색으로 표시합니다.${s.id?' 여러 요일을 선택하면 현재 일정을 수정하고 추가 요일에 같은 일정을 등록합니다.':''}</p>
  <div class="row"><button ${state.scheduleSelectionMode?'disabled':''}>저장</button><button type="button" class="ghost" data-action="toggle-schedule-selection" aria-pressed="${state.scheduleSelectionMode}" ${state.scheduleDeleting?'disabled':''}>${state.scheduleSelectionMode?'선택 취소':'선택'}</button>${s.id?`<button type="button" class="danger" data-action="delete-schedule" data-id="${s.id}" data-version="${s.version}">삭제</button>`:''}</div></form>`
 }
 function syncScheduleForm(form){
  const kind=form.elements.kind.value,isDate=kind==='date',fixed=['sleep','avoid'].includes(kind);
  form.querySelector('[data-schedule-days]').hidden=isDate;
  form.querySelectorAll('input[name=days]').forEach(input=>input.disabled=isDate);
  form.querySelector('[data-schedule-date]').hidden=!isDate;
  const replaceWeekly=form.querySelector('[data-replace-weekly]');
  if(replaceWeekly){replaceWeekly.hidden=!isDate;form.elements.replace_weekly.disabled=!isDate;}
  form.elements.date.disabled=!isDate;form.elements.date.required=isDate;
  form.elements.status.disabled=fixed;
  if(fixed)form.elements.status.value=kind==='sleep'?'unavailable':'avoid';
 }
 function scheduleStatus(memberId,date,from){
  return slotState(state.schedules,memberId,date,from,from+30);
 }
 function scheduleSelectionControls(){
  if(!state.scheduleSelectionMode)return '';
  const count=Object.keys(state.selectedSchedules).length,busy=state.scheduleDeleting;
  return `<div class="schedule-selection-panel"><p><b>일정 선택 · ${count}개 선택됨</b><br><span class="tiny">일정 막대 또는 목록의 체크박스로 선택하세요. 반복 일정은 해당 요일의 모든 주에서 삭제되고, 자정을 넘는 막대는 하나의 일정으로 선택됩니다. 확정 회의는 선택 대상에서 제외됩니다.</span></p><div class="row"><button type="button" class="small ghost" data-action="select-all-schedules" ${busy?'disabled':''}>등록한 일정 전체 선택</button><button type="button" class="small ghost" data-action="clear-schedule-selection" ${busy?'disabled':''}>선택 해제</button><button type="button" class="small danger" data-action="delete-selected-schedules" ${!count||busy?'disabled':''}>${busy?'삭제 중…':`선택 삭제 (${count})`}</button><button type="button" class="small ghost" data-action="toggle-schedule-selection" ${busy?'disabled':''}>취소</button></div></div>`;
 }
 function scheduleList(my){
  return my.length?my.map(s=>`<div class="list-item row between ${state.selectedSchedules[s.id]!==undefined?'schedule-list-selected':''}"><div>${state.scheduleSelectionMode?`<label class="check"><input type="checkbox" class="schedule-select-checkbox" data-id="${s.id}" ${state.selectedSchedules[s.id]!==undefined?'checked':''} ${state.scheduleDeleting?'disabled':''}><span>${esc(s.title||({'sleep':'취침','avoid':'기피'}[s.kind]||'이름 없음'))}</span></label>`:`<b>${esc(s.title||({'sleep':'취침','avoid':'기피'}[s.kind]||'이름 없음'))}</b>`} <span class="pill ${s.status}">${label(s.status)}</span><div class="muted tiny">${s.kind==='date'?s.date:week[s.day]+'요일'} · ${calendarTime(s.start_min)}~${s.end_min===1440?'24:00':hm(s.end_min%1440)}${s.end_min>1440?' (다음 날)':''}</div></div>${state.scheduleSelectionMode?'':`<button class="small ghost" data-action="edit-schedule" data-id="${s.id}">수정</button>`}</div>`).join(''):'등록된 일정이 없습니다.';
 }
 function toggleScheduleSelection(id,checked){
  if(!state.scheduleSelectionMode||state.scheduleDeleting)return;
  const schedule=state.schedules.schedules.find(s=>s.id===id&&s.member_id===mine());if(!schedule)return;
  const select=checked??state.selectedSchedules[id]===undefined;
  if(select)state.selectedSchedules[id]=schedule.version;else delete state.selectedSchedules[id];
  state.scheduleDeleteRequest=null;render();
 }
 function cancelAvailabilityForm(start,end){
  const own=state.schedules.confirmations.filter(entry=>entry.member_id===mine());
  if(!own.length)return '';
  const overlaps=own.some(entry=>entry.start_date<=end&&entry.end_date>=start);
  const latest=own.reduce((current,entry)=>entry.end_date>current.end_date?entry:current);
  const defaultStart=overlaps?start:latest.start_date;
  const defaultEnd=overlaps?end:latest.end_date;
  return `<details class="availability-cancel">
   <summary>제출 취소</summary>
   <form id="availability-cancel-form">
    <p>선택한 날짜의 빈 시간은 다시 미입력으로 표시됩니다. 등록한 일정과 확정 회의는 유지됩니다.</p>
    <div class="form-row">
     <label>취소 시작일<input type="date" name="start_date" value="${defaultStart}" required></label>
     <label>취소 종료일<input type="date" name="end_date" value="${defaultEnd}" required></label>
    </div>
    <button class="danger">선택 기간 제출 취소</button>
   </form>
  </details>`;
 }
 let availabilityOpen=false;
 function availabilityView(my){
  const {start_date:start,end_date:end}=availabilityPeriod();
  const confirmed=submitted(mine());
  const partial=!confirmed&&state.schedules.confirmations.some(entry=>
   entry.member_id===mine()&&entry.start_date<=end&&entry.end_date>=start);
  const status=confirmed?'제출 완료':partial?'일부 제출':'미제출';
  const selected=state.mobileDay>=start&&state.mobileDay<=end?state.mobileDay:start;
  const daily=my.filter(s=>s.kind==='date'&&s.date===selected);
  const elapsed=(Date.parse(selected)-Date.parse(start))/86400000;
  const first=addDays(start,Math.floor(elapsed/7)*7);
  const last=addDays(first,6);
  const dates=[];
  for(let date=first;date<=last&&date<=end;date=addDays(date,1))dates.push(date);
  return `<details id="personal-availability" class="card availability-disclosure" ${availabilityOpen?'open':''}>
   <summary><span class="availability-disclosure-label">${requestedPeriod()?'요청받은 가능 시간':'이번 주 가능 시간'}</span> <span class="pill ${confirmed?'available':'unknown'}">${status}</span> <span class="muted tiny availability-disclosure-period"><time datetime="${start}">${start}</time> ~ <time datetime="${end}">${end}</time></span></summary>
   <section class="availability" aria-label="가능 시간 제출">
   <p class="muted">막힌 시간을 먼저 등록하고, 남은 빈 시간을 가능으로 제출하세요.</p>
   ${first>start||last<end?`<div class="row between">
    <button type="button" class="small ghost" data-action="availability-day" data-date="${addDays(first,-7)}" ${first===start?'disabled':''}>이전 7일</button>
    <button type="button" class="small ghost" data-action="availability-day" data-date="${addDays(first,7)}" ${last>=end?'disabled':''}>다음 7일</button>
   </div>`:''}
   <div class="availability-days" aria-label="요청 기간 날짜">${dates.map(date=>`<button type="button" class="${date===selected?'':'ghost'}" data-action="availability-day" data-date="${date}" aria-pressed="${date===selected}">${week[day(date)]} <span>${date.slice(5)}</span></button>`).join('')}</div>
   <div class="row between">
    <b>${selected.slice(5)} (${week[day(selected)]}) · ${submitted(mine(),{start_date:selected,end_date:selected})?'제출 완료':'미입력'}</b>
    <button class="ghost" data-action="quick-busy" data-date="${selected}" ${state.scheduleSelectionMode?'disabled':''}>막힌 시간 추가</button>
   </div>
   ${daily.length?`<div class="list">${scheduleList(daily)}</div>`:''}
   ${confirmed?`<div class="help-heading"><span>제출 시간 자동 반영</span>${info("시간표를 수정하면 이 기간의 가능 시간에도 바로 반영됩니다.")}</div>`:`<form id="week-submit-form">
    <input type="hidden" name="start_date" value="${start}"><input type="hidden" name="end_date" value="${end}">
    <label class="check"><input type="checkbox" required>이 기간에 더 등록할 막힌 시간이 없어요.</label>
    <button>${my.length?'빈 시간을 가능으로 제출':'막힌 시간 없이 제출'}</button>
   </form>`}
   ${cancelAvailabilityForm(start,end)}
   </section>
  </details>`;
 }
 function syncScheduleOrder(){}

 function conflictView(date){
  const conflicts=personalConflicts(state.schedules,mine(),date);
  const reasons={'meeting-overlap':'확정 회의 중복','meeting-busy':'회의와 막힌 시간·기피 시간 중복','status-conflict':'서로 다른 일정 상태 중복'};
  return `<section class="card schedule-conflicts" aria-labelledby="schedule-conflicts-title">
   <div class="row between"><div class="help-heading"><h2 id="schedule-conflicts-title">일정 충돌 점검</h2>${info("겹친 가능/불가능/기피 상태 또는 회의 충돌을 표시합니다. 일정은 자동 변경하지 않습니다.")}</div><span class="pill ${conflicts.length?'blocked':'available'}">${conflicts.length}건</span></div>
   <small class="muted">${date} 기준</small>
   ${conflicts.length?`<div class="list">${conflicts.map(c=>`<article class="list-item"><b>${calendarTime(c.start)}~${calendarTime(c.end)} · ${reasons[c.kind]}</b>
     <ul class="conflict-items">${c.items.map(item=>`<li class="row between"><span>${esc(item.title)} · ${item.source==='meeting'?'확정 회의':label(item.status)}</span><button class="small ghost" data-action="${item.source==='meeting'?'calendar-meeting':'edit-schedule'}" data-id="${esc(item.id)}" ${state.scheduleSelectionMode?'disabled':''}>${item.source==='meeting'?'회의 보기':'수정'}</button></li>`).join('')}</ul></article>`).join('')}</div>`:'<p class="muted">검토할 충돌이 없습니다.</p>'}</section>`;
 }
 document.addEventListener('toggle', event=>{
  if(event.target.id==='personal-availability'&&event.target.isConnected)availabilityOpen=event.target.open;
 },true);
 function mineView(){
  const previousAvailability=$('#personal-availability');
  if(previousAvailability)availabilityOpen=previousAvailability.open;
  const my=state.schedules.schedules.filter(s=>s.member_id===mine()),date=state.mobileDay,start=calendarWeek(date,1).startDate;
  const calendarOptions={data:state.schedules,memberId:mine(),getStatus:(date,minute)=>scheduleStatus(mine(),date,minute),selectionMode:state.scheduleSelectionMode,selectedScheduleIds:new Set(Object.keys(state.selectedSchedules)),selectionBusy:state.scheduleDeleting};
  return `${state.joinRecoveryCode?`<details class="card flow-card">
   <summary>다른 기기에서도 접속하려면 복구 코드를 보관하세요</summary>
   <p>복구 코드는 본인만 사용해 주세요. 페이지를 새로고침하면 다시 표시되지 않습니다.</p>
   <div class="recovery"><code>${esc(state.joinRecoveryCode)}</code></div>
   <button class="ghost" data-copy="${esc(state.joinRecoveryCode)}">개인 복구 코드 복사</button>
  </details>`:''}${availabilityView(my)}<div class="schedule-layout" id="schedule-details">
  <div class="stack schedule-main"><section class="card calendar-panel"><div class="row between calendar-panel-header"><div class="help-heading"><h2 tabindex="-1" id="schedule-input-heading">내 시간표</h2>${info("00:00~24:00 전체를 1시간 눈금으로 보여 줍니다. 일정 막대를 누르면 수정할 수 있고, 빈 시간은 클릭하거나 같은 날에서 드래그해 등록할 수 있습니다. 빈 시간은 기간을 확인한 경우에만 초록색으로 표시합니다. 일정이 없고 확인하지 않은 시간은 미입력입니다.")}</div><div class="row"><button type="button" class="small ghost" data-action="toggle-schedule-selection" aria-pressed="${state.scheduleSelectionMode}" ${state.scheduleDeleting?'disabled':''}>${state.scheduleSelectionMode?'선택 취소':'선택'}</button><button class="small" data-action="add-schedule" ${state.scheduleSelectionMode?'disabled':''}><span aria-hidden="true">＋</span> 일정 추가</button></div></div>
  ${scheduleSelectionControls()}<div class="calendar-legend"><span><i class="available"></i>가능</span><span><i class="unavailable"></i>불가능·취침</span><span><i class="avoid"></i>기피</span><span><i class="unknown"></i>미입력</span></div>
  <div class="calendar-desktop"><div class="row between calendar-controls"><div class="row"><strong class="calendar-range">${start.slice(0,7).replace("-","년 ")}월 · ${start.slice(5).replace("-","/")}–${addDays(start,6).slice(5).replace("-","/")}</strong><button class="small ghost" data-action="schedule-navigate" data-offset="-7" aria-label="이전 주">‹</button><button class="small ghost" data-action="schedule-today">오늘</button><button class="small ghost" data-action="schedule-navigate" data-offset="7" aria-label="다음 주">›</button></div><label>기준 날짜<input id="personal-week" type="date" value="${date}"></label></div>${renderCalendar({...calendarOptions,dates:Array.from({length:7},(_,i)=>addDays(start,i))})}</div>
  <div class="calendar-mobile"><div class="row between calendar-controls"><button class="small ghost" data-action="schedule-navigate" data-offset="-1" aria-label="이전 날">이전</button><label>날짜<input id="mobile-day" type="date" value="${date}"></label><button class="small ghost" data-action="schedule-navigate" data-offset="1" aria-label="다음 날">다음</button><button type="button" class="small ghost" data-action="schedule-today">오늘</button></div>${renderCalendar({...calendarOptions,dates:[date],single:true})}</div></section>
  ${conflictView(date)}
  <section class="card"><h2>등록한 일정</h2><div class="list">${scheduleList(my)}</div></section>
  <section class="card schedule-period-panel">
   <div class="help-heading section-info-heading">
    <h2>빈 시간 확인</h2>${info("선택한 기간의 나머지 빈 시간을 가능으로 확인합니다. 그 외 기간은 미입력입니다.")}
   </div>
   <form id="confirm-form" class="form-row">
    <label>시작일<input type="date" name="start_date" value="${dateNow()}" required></label>
    <label>종료일<input type="date" name="end_date" value="${addDays(dateNow(),6)}" required></label>
    <button>이 기간 확인</button>
   </form>
   <div class="schedule-period-tools">
    <div>
     <div class="help-heading section-info-heading">
      <h3>이전 주 복사</h3>${info("이전 주의 날짜 예외 일정을 선택한 주에 복사합니다. 대상 주의 기존 날짜 예외 일정은 대체됩니다.")}
     </div>
     <form id="copy-week-form" class="field-action">
      <label>대상 주의 월요일<input type="date" name="targetStart" value="${addDays(dateNow(),(8-day(dateNow()))%7)}" required></label>
      <button class="ghost">복사</button>
     </form>
    </div>
    <div>
     <div class="help-heading section-info-heading">
      <h3>날짜 예외</h3>${info("예외 날짜에는 반복 일정이 적용되지 않습니다. 필요하면 그 날짜의 일정을 별도로 추가하세요.")}
     </div>
     <form id="exception-form" class="field-action">
      <label>예외 날짜<input type="date" name="date" value="${date}" required></label>
      <button class="ghost">빈 날짜 예외 적용</button>
     </form>
     ${state.schedules.exceptions.filter(e=>e.member_id===mine()).map(e=>`<div class="row between list-item">${e.date}<button class="small danger" data-action="delete-exception" data-date="${e.date}">예외 삭제</button></div>`).join('')}
    </div>
   </div>
  </section></div></div>`
 }
 function quickBusyForm(date){
  return `<form id="quick-busy-form">
   <b>${date} (${week[day(date)]})</b>
   <input type="hidden" name="date" value="${date}">
   <div class="form-row"><label>시작<input type="time" name="start" step="1800" value="09:00" required></label>
   <label>종료<input type="time" name="end" step="1800" value="10:00" required></label></div>
   <button>막힌 시간 저장</button>
  </form>`;
 }
 let dragStart=null,suppressSlotClickUntil=0;
 document.addEventListener('pointerdown',e=>{const slot=e.target.closest('.calendar-hour');if(slot&&!state.scheduleSelectionMode&&e.pointerType==='mouse'&&e.button===0)dragStart={slot,date:slot.dataset.date,min:Number(slot.dataset.min)}});
 document.addEventListener('pointercancel',()=>{dragStart=null});
 document.addEventListener('pointerup',e=>{if(!dragStart)return;const start=dragStart;dragStart=null;const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest('.calendar-hour');if(slot&&slot.dataset.date===start.date&&Number(slot.dataset.min)!==start.min){const a=Math.min(start.min,Number(slot.dataset.min)),b=Math.max(start.min,Number(slot.dataset.min))+60;suppressSlotClickUntil=Date.now()+500;openModal({type:'schedule',title:'시간 등록',data:{kind:'date',date:start.date,start_min:a,end_min:b,status:'unavailable'}},start.slot)}});
 async function submit(form,data){
  if(form.id==='quick-busy-form'){
   const start=min(data.start),end=min(data.end);
   if(start===end)throw Error('시작과 종료를 서로 다른 시간으로 선택하세요.');
   form.dataset.requestId ||= createRequestId();
   await action(()=>api(`/projects/${pid()}/schedules`,'POST',{
    kind:'date',date:data.date,start_min:start,end_min:end<start?end+1440:end,
    status:'unavailable',title:'막힌 시간',color:SCHEDULE_COLORS.unavailable,
    preserve_weekly:true,requestId:form.dataset.requestId
   }));
   state.modal=null;await refresh();return true;
  }
  if(form.id==='schedule-form'){
   if(state.scheduleSelectionMode||state.scheduleDeleting)throw Error('선택 모드를 종료한 뒤 일정을 저장하세요.');
   let from=min(data.start),to=min(data.end);if(to<=from)to+=1440;
   const days=[...form.querySelectorAll('input[name=days]:checked')].map(x=>Number(x.value));
   if(data.kind!=='date'&&!days.length)throw Error('반복할 요일을 한 개 이상 선택하세요.');
   const status=data.kind==='sleep'?'unavailable':data.kind==='avoid'?'avoid':data.status;
   form.dataset.requestId ||= createRequestId();
   const body={kind:data.kind,days,date:data.kind==='date'?data.date:null,start_min:from,end_min:to,status,title:data.title,color:SCHEDULE_COLORS[status],share_title:!!data.share_title,requestId:form.dataset.requestId};
   if(form.dataset.id){const old=state.schedules.schedules.find(x=>x.id===form.dataset.id);await action(()=>api(`/projects/${pid()}/schedules/${old.id}`,'PATCH',{...body,version:old.version,...(old.kind!=='date'?{preserve_weekly:true}:{})}))}
   else await action(()=>api(`/projects/${pid()}/schedules`,'POST',{...body,preserve_weekly:!data.replace_weekly}));
   state.modal=null;await refresh();return true
  }
  if(form.id==='availability-cancel-form'){
   if(data.start_date>data.end_date)throw Error('취소 종료일은 시작일 이후로 선택하세요.');
   // A retry after an interrupted response must not undo a later submission.
   const key=`${data.start_date}:${data.end_date}`;
   if(form.dataset.cancelRange!==key){
    form.dataset.cancelRange=key;
    form.dataset.requestId=createRequestId();
   }
   const {cancelled_days:days}=await action(()=>api(`/projects/${pid()}/confirmations`,'DELETE',{
    ...data,requestId:form.dataset.requestId,
   }));
   await refresh();
   toast(days?`${days}일의 가능 시간 제출을 취소했어요.`:'선택한 기간에 취소할 제출이 없어요.');
   return true;
  }
  if(form.id==='confirm-form'||form.id==='week-submit-form'){await action(()=>api(`/projects/${pid()}/confirmations`,'POST',data));await refresh();if(form.id==='week-submit-form')toast('가능 시간을 제출했어요.');return true}
  if(form.id==='copy-week-form'){if(day(data.targetStart)!==1)throw Error('대상 주의 월요일을 선택하세요.');if(!confirm('대상 주의 기존 날짜 예외 일정을 대체하고 이전 주를 복사할까요?'))return true;const result=await action(()=>api(`/projects/${pid()}/schedules/copy-week`,'POST',data));toast(`${result.count}개 일정을 복사했습니다.`);await refresh();return true}
  if(form.id==='exception-form'){await action(()=>api(`/projects/${pid()}/exceptions`,'POST',data));await refresh();return true}
 }
 async function click(a,x){
  if(a==='open-availability'){
   const navigated=await navigateCalendar({tab:'mine',mobileDay:availabilityPeriod().start_date});
   if(!navigated)return true;
   const details=$('#personal-availability');
   if(details){details.open=true;availabilityOpen=true;details.querySelector('summary').focus();}
   return true;
  }
  if(a==='availability-day'){await navigateCalendar({mobileDay:x.dataset.date});return true}
  if(a==='quick-busy'){
   openModal({type:'quick-busy',title:'막힌 시간 추가',date:x.dataset.date},x);
   return true;
  }
  if(a==='pick-slot'){if(state.scheduleSelectionMode||Date.now()<suppressSlotClickUntil)return true;const n=Number(x.dataset.min);openModal({type:'schedule',title:'시간 등록',data:{kind:'date',date:x.dataset.date,start_min:n,end_min:n+Number(x.dataset.step||60),status:'unavailable'}},x);return true}
  if(a==='add-schedule'){if(state.scheduleSelectionMode||state.scheduleDeleting)return true;openModal({type:'schedule',title:'일정 등록'},x);return true}
  if(a==='schedule-navigate'){await navigateCalendar({mobileDay:addDays(state.mobileDay,Number(x.dataset.offset))});return true}
  if(a==='schedule-today'){await navigateCalendar({mobileDay:dateNow()});return true}
  if(a==='schedule-days'){for(const input of x.closest('form').querySelectorAll('input[name=days]'))input.checked=x.dataset.mode==='all'||(x.dataset.mode==='weekdays'&&Number(input.value)>0&&Number(input.value)<6);return true}
  if(a==='toggle-schedule-selection'){
   if(state.scheduleDeleting)return true;
   state.scheduleSelectionMode=!state.scheduleSelectionMode;state.selectedSchedules={};state.scheduleDeleteRequest=null;state.modal=null;state.tab='mine';render();return true;
  }
  if(a==='select-schedule'){toggleScheduleSelection(x.dataset.id);return true}
  if(a==='select-all-schedules'){
   if(!state.scheduleSelectionMode||state.scheduleDeleting)return true;
   state.selectedSchedules=Object.fromEntries(state.schedules.schedules.filter(s=>s.member_id===mine()).map(s=>[s.id,s.version]));state.scheduleDeleteRequest=null;render();return true;
  }
  if(a==='clear-schedule-selection'){if(state.scheduleDeleting)return true;state.selectedSchedules={};state.scheduleDeleteRequest=null;render();return true}
  if(a==='delete-selected-schedules'){
   if(!state.scheduleSelectionMode||state.scheduleDeleting)return true;
   const items=Object.entries(state.selectedSchedules).map(([id,version])=>({id,version}));if(!items.length)return true;
   const schedules=items.map(item=>state.schedules.schedules.find(s=>s.id===item.id)).filter(Boolean);
   const details=schedules.map(s=>`• ${s.title||({'sleep':'취침','avoid':'기피'}[s.kind]||'이름 없음')} · ${s.kind==='date'?s.date:week[s.day]+'요일 매주 반복'} · ${hm(s.start_min)}~${s.end_min===1440?'24:00':hm(s.end_min%1440)}${s.end_min>1440?' (다음 날)':''}`).join('\n');
   if(!confirm(`선택한 일정 ${items.length}개를 삭제할까요?\n\n${details}\n\n반복 일정은 해당 요일의 모든 주에서 삭제됩니다. 날짜 예외와 빈 시간 확인 범위는 유지됩니다.`))return true;
   state.scheduleDeleteRequest ||= {items,requestId:createRequestId()};state.scheduleDeleting=true;render();
   try{
    const result=await action(()=>api(`/projects/${pid()}/schedules/bulk-delete`,'POST',state.scheduleDeleteRequest));
    state.schedules.schedules=state.schedules.schedules.filter(s=>!state.selectedSchedules[s.id]);state.selectedSchedules={};state.scheduleDeleteRequest=null;state.scheduleSelectionMode=false;
    toast(`${result.deleted}개 일정을 삭제했습니다.`);
    try{await refresh()}catch{save('삭제 완료 · 목록 갱신에 실패했습니다. 새로고침하세요.',true)}
   }catch(err){
    if(err.status===409){state.selectedSchedules={};state.scheduleDeleteRequest=null;try{await refresh()}catch{}}
   }finally{state.scheduleDeleting=false;render()}
   return true;
  }
  if(a==='edit-schedule'){if(state.scheduleSelectionMode){toggleScheduleSelection(x.dataset.id);return true}openModal({type:'schedule',title:'일정 수정',data:state.schedules.schedules.find(s=>s.id===x.dataset.id)},x);return true}
  if(a==='delete-schedule'){if(!confirm('이 일정을 삭제할까요?'))return true;await action(()=>api(`/projects/${pid()}/schedules/${x.dataset.id}`,'DELETE',{version:Number(x.dataset.version)}));state.modal=null;await refresh();return true}
  if(a==='delete-exception'){if(!confirm('날짜 예외와 해당 날짜 일정을 삭제할까요?'))return true;await action(()=>api(`/projects/${pid()}/exceptions/${x.dataset.date}`,'DELETE',{}));await refresh();return true}
 }
 return {syncScheduleOrder,mineView,scheduleForm,quickBusyForm,syncScheduleForm,toggleScheduleSelection,submit,click};
}
