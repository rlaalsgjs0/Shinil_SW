import { addDays, minutes as min, slotState, weekday as day } from '../shared/availability.js';
import { $, esc, week, dateNow, hm } from '../view.js';

export function createMeetingFeature(state,{api,action,pid,mine,member,activeMembers,availabilityPeriod,requestedPeriod,submitted,render,refresh,toast,openModal}){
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
 function selectedChecks(){return `<div class="row"><button class="small ghost" data-action="select-all">전체 선택</button><button class="small ghost" data-action="select-none">전체 해제</button></div><div class="member-checks">${activeMembers().map(m=>`<label><input type="checkbox" class="member-select" value="${m.id}" ${state.selected.includes(m.id)?'checked':''}>${esc(m.nickname)}</label>`).join('')}</div>`}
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
  return lines.join('\n');
 }
 function meetingShareForm(meeting){
  return `<label>공유 문구<textarea readonly>${esc(meetingShareText(meeting))}</textarea></label>`;
 }
 function meetingsView(){
  const renderMeeting=meeting=>{
   const cancelled=meeting.status==='cancelled',key=esc(meeting.id);
   const owner=state.me.role==='owner';
   return `<article id="meeting-${key}" class="list-item meeting-item" tabindex="-1">
    <div class="row between"><h3>${esc(meeting.title)}</h3><span class="pill ${cancelled?'unknown':'available'}">${meetingStatus(meeting)}</span></div>
    <p>${esc(meetingTime(meeting))}</p>
    ${meeting.agenda?`<p class="meeting-agenda">${esc(meeting.agenda)}</p>`:''}
    <p class="muted tiny">${meeting.attendees.map(member).map(esc).join(', ')}</p>
    <div class="row meeting-actions">
     <button class="small ghost" data-action="copy-meeting" data-id="${key}">회의 정보 복사</button>
     ${cancelled?'':`<a class="small ghost meeting-download" href="/api/projects/${encodeURIComponent(pid())}/meetings/${encodeURIComponent(meeting.id)}/calendar.ics" download>캘린더에 추가 (.ics)</a>`}
     ${owner&&!cancelled?`<button class="small ghost" data-action="edit-meeting" data-id="${key}">수정</button><button class="small danger" data-action="cancel-meeting" data-id="${key}" data-version="${meeting.version}">취소</button>`:''}
    </div>
   </article>`;
  };
  return `<section class="card flow-card meetings-card"><h2>회의 일정</h2>
   ${state.meetings.length?`<p class="muted tiny">가져온 캘린더 일정은 자동 갱신되지 않습니다. 시간 변경 시 최신 파일을 다시 공유하고, 취소 시 개인 캘린더에서도 삭제해 주세요.</p>${state.meetings.map(renderMeeting).join('')}`:'확정된 회의가 없습니다.'}
  </section>`;
 }
 function focusMeeting(id){
  document.getElementById(`meeting-${id}`)?.focus();
 }
 function teamView(){const start=addDays(state.heatDate,-day(state.heatDate)),selected=state.selected;const prefs=state.prefs||{};
  const defaults=availabilityPeriod(),active=requestedPeriod();
  const suggestedRange=state.recommend?.options;
  const startDate=suggestedRange?.startDate??active?.start_date??(prefs.startDate>=dateNow()?prefs.startDate:defaults.start_date);
  const endDate=suggestedRange?.endDate??active?.end_date??(prefs.endDate>=dateNow()?prefs.endDate:defaults.end_date);
  return `${state.me.role==='owner'?submissionProgress():''}<section class="card"><h2>팀원 선택</h2>${selectedChecks()}<p class="muted tiny">선택한 팀원만 히트맵과 회의 추천에 포함됩니다. 추천 대상: <b>${selected.length?selected.map(member).map(esc).join(', '):'선택 없음'}</b></p></section><section class="card" style="margin-top:16px"><h2>회의 시간 추천</h2>${selected.length?'':`<div class="alert">추천할 팀원을 한 명 이상 선택하세요.</div>`}<form id="recommend-form"><div class="form-row"><label>조회 시작<input type="date" name="startDate" value="${esc(startDate)}" required></label><label>조회 종료<input type="date" name="endDate" value="${esc(endDate)}" required></label><label>회의 길이<select name="duration">${[30,60,90,120,150,180].map(n=>`<option value="${n}" ${Number(prefs.duration||60)===n?'selected':''}>${n}분</option>`).join('')}</select></label><label>추천 개수<input type="number" name="topN" min="1" max="20" value="${esc(prefs.topN||5)}"></label><label>검색 시작<input type="time" name="from" step="1800" value="${hm(prefs.from??540)}"></label><label>검색 종료<input type="time" name="to" step="1800" value="${hm((prefs.to??1320)%1440)}"></label><label>추천 방식<select name="mode"><option value="all" ${prefs.mode!=='max'?'selected':''}>전원 참석</option><option value="max" ${prefs.mode==='max'?'selected':''}>최대 인원 참석</option></select></label></div><h3>필수 참석자</h3><div class="member-checks">${selected.map(id=>`<label><input type="checkbox" class="required-select" value="${id}" ${state.required.includes(id)?'checked':''}>${esc(member(id))}</label>`).join('')}</div><div class="row"><label class="check"><input type="checkbox" name="weekends" ${(prefs.weekends??true)?'checked':''}>주말 포함</label><label class="check"><input type="checkbox" name="includeAvoid" ${prefs.includeAvoid?'checked':''}>기피 시간 포함</label><label class="check"><input type="checkbox" name="overlap" ${prefs.overlap?'checked':''}>겹치는 후보도 보기</label></div><button ${selected.length?'':'disabled'}>추천 찾기</button>${state.me.role==='owner'?'<button type="button" class="ghost" data-action="request-availability">이 기간 입력 요청</button>':''}</form>${recommendResults()}</section>${meetingsView()}<section class="card" style="margin-top:16px"><div class="row between"><h2>주간 시간표</h2><label>기준 날짜<input id="heat-date" type="date" value="${state.heatDate}"></label></div><div class="row tiny muted">가능 인원이 많을수록 진해집니다. <span class="legend"></span></div><div class="scroll"><div class="heat-grid"><div class="head">시간</div>${Array.from({length:7},(_,i)=>`<div class="head">${week[day(addDays(start,i))]} ${addDays(start,i).slice(5)}</div>`).join('')}${Array.from({length:26},(_,i)=>{const n=540+i*30;return `<div>${hm(n)}</div>${Array.from({length:7},(_,j)=>{const d=addDays(start,j),states=selected.map(id=>slotState(state.schedules,id,d,n,n+30)),ok=states.filter(x=>x==='available').length,unknown=states.filter(x=>x==='unknown').length;return `<div class="heat" style="--intensity:${selected.length?(0.08+ok/selected.length*.7).toFixed(2):0}" data-action="heat-cell" data-date="${d}" data-min="${n}">가능 ${ok} / 선택 ${selected.length}<br>미입력 ${unknown}</div>`}).join('')}`}).join('')}</div></div></section>`}
 function recommendResults(){
  if(!state.recommend)return state.recommendNeedsRefresh?'<p class="alert" role="status">가능 시간 제출 상태가 변경됐어요. 회의 시간을 다시 검색해 주세요.</p>':'';
  const {items,options,unknownMembers}=state.recommend;
  const canExtend=options.endDate<addDays(options.startDate,60);
  const canShorten=options.duration>30;
  const required=options.required;
  return `<section class="recommend-results" id="recommend-results" tabindex="-1"><h3>추천 결과</h3>
   ${items.length?items.map((r,i)=>`<article class="result">
    <div class="row between"><b>${r.date} (${week[day(r.date)]}) ${r.start}~${r.end}</b><span class="pill available">${r.attending.length}/${r.total}명 참석 가능</span></div>
    ${required.length?`<p class="tiny"><b>필수 참석자 ${required.length}명 모두 가능</b> · ${required.map(member).map(esc).join(', ')}</p>`:''}
    <p class="tiny">가능 · ${r.attending.map(member).map(esc).join(', ')}<br>
    불가 ${r.unavailable.length}명${r.unavailable.length?' · '+r.unavailable.map(member).map(esc).join(', '):''}<br>
    미입력 ${r.unknown.length}명${r.unknown.length?' · '+r.unknown.map(member).map(esc).join(', '):''}
    ${r.avoidCount?`<br>기피 시간 포함 · ${r.avoidCount}명`:''}</p>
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
  state.recommend=await action(()=>api(`/projects/${pid()}/recommend`,'POST',body));
  state.recommendNeedsRefresh=false;
  state.prefs=body;
  state.recommendDraft=null;
  render();
  $('#recommend-results')?.focus();
 }
 async function submit(form,data){
  if(form.id==='recommend-form'){const body={...data,selected:state.selected,required:state.required,duration:Number(data.duration),topN:Number(data.topN),from:min(data.from),to:data.to==='00:00'?1440:min(data.to),upcoming:true,weekends:!!data.weekends,includeAvoid:!!data.includeAvoid,overlap:!!data.overlap};await searchMeetings(body);return true}
  if(form.id==='meeting-form'){form.dataset.requestId ||= crypto.randomUUID();const r=state.recommend.items[Number(form.dataset.index)];const attendees=[...form.querySelectorAll('input[name=attendee]:checked')].map(x=>x.value);const body={...state.recommend.options,selected:[...r.attending,...r.unavailable,...r.unknown],date:r.date,start:r.start,end:r.end,attendees,title:data.title,agenda:data.agenda,requestId:form.dataset.requestId};let meetingId;try{({id:meetingId}=await action(()=>api(`/projects/${pid()}/meetings`,'POST',body)));}
  catch(error){
   if(error.status===409){state.modal=null;await searchMeetings({...state.recommend.options,selected:state.selected});toast(error.message);}
   else throw error;
   return true;
  }
  state.modal=null;state.recommend=null;await refresh();focusMeeting(meetingId);toast('회의를 확정했어요.');return true}
  if(form.id==='meeting-edit-form'){const attendees=[...form.querySelectorAll('input[name=attendee]:checked')].map(x=>x.value);if(!attendees.length)throw Error('참석 대상자를 한 명 이상 선택하세요.');if(data.end==='00:00'&&min(data.start)>0)data.end='24:00';if(min(data.end)<=min(data.start))throw Error('종료 시각은 시작 시각 이후여야 합니다.');await action(()=>api(`/projects/${pid()}/meetings/${form.dataset.id}`,'PATCH',{...data,attendees,version:Number(form.dataset.version)}));state.modal=null;await refresh();focusMeeting(form.dataset.id);return true}
 }
 async function click(a,x){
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
  if(a==='select-all'){state.selected=activeMembers().map(x=>x.id);state.recommend=null;render();return true}
  if(a==='select-none'){state.selected=[];state.required=[];state.recommend=null;render();return true}
  if(a==='heat-cell'){openModal({type:'heat',title:'시간별 팀원 상태',date:x.dataset.date,min:Number(x.dataset.min)});return true}
  if(a==='calendar-meeting'){
   state.tab='team';
   render();
   focusMeeting(x.dataset.id);
   return true;
  }
  if(a==='copy-meeting'){
   const meeting=state.meetings.find(item=>item.id===x.dataset.id);
   if(!meeting)return true;
   try{
    await navigator.clipboard.writeText(meetingShareText(meeting));
    toast('회의 정보를 복사했어요.');
   }catch{
    openModal({type:'meeting-share',title:'회의 정보 복사',data:meeting});
    const field=document.querySelector('[role="dialog"] textarea');
    field?.focus();
    field?.select();
   }
   return true;
  }
  if(a==='confirm-meeting'){openModal({type:'meeting',title:'회의 확정',index:Number(x.dataset.index)});return true}
  if(a==='edit-meeting'){openModal({type:'meeting-edit',title:'회의 수정',data:state.meetings.find(m=>m.id===x.dataset.id)});return true}
  if(a==='cancel-meeting'){if(!confirm('이 회의를 취소할까요? 참석자의 시간표에 추가된 회의 점유도 제거됩니다.'))return true;await action(()=>api(`/projects/${pid()}/meetings/${x.dataset.id}`,'PATCH',{version:Number(x.dataset.version),cancel:true}));await refresh();focusMeeting(x.dataset.id);return true}
 }
 return {teamView,submissionProgress,meetingShareForm,submit,click};
}
