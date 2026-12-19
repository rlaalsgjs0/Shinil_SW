import {addDays,calendarWeek,createSlotReader,hhmm,hasConfirmedPeriod,minutes} from '/shared/availability.js';
export function mountMeetings(root,project,meetings,client){
 root.replaceChildren();const el=(tag,t='',className='')=>{const n=document.createElement(tag);n.textContent=t;n.className=className;return n;};const form=el('form');root.append(form);
 const field=(label,type,value,parent=form)=>{const l=el('label',label+' '),n=el('input');n.type=type;n.value=value;l.append(n);parent.append(l);return n;};
 const today=new Date().toLocaleDateString('en-CA',{timeZone:project.timezone||'Asia/Seoul'});
 const start=field('시작일','date',today),end=field('종료일','date',addDays(today,6)),duration=field('회의 길이(분)','number',60),from=field('검색 시작','time','09:00'),to=field('검색 종료','time','22:00'),top=field('추천 개수','number',5);
 duration.min=30;duration.max=480;duration.step=30;from.step=1800;to.step=1800;from.required=to.required=true;top.min=1;top.max=20;
 const mode=el('select');for(const [v,t] of [['all','전원 참석'],['max','최대 인원']]){const o=el('option',t);o.value=v;mode.append(o);}mode.setAttribute('aria-label','추천 방식');form.append(mode);
 const participants=el('div','','tt-meeting-members');form.append(participants);
 const midnight=field('자정까지 검색','checkbox','');
 midnight.addEventListener('change',()=>{to.disabled=midnight.checked;});
 const checks=[];for(const m of project.members){const group=el('fieldset');group.className='tt-meeting-member';group.append(el('legend',m.nickname));participants.append(group);const selected=field(m.nickname,'checkbox','',group),required=field(m.nickname+' 필수 참석','checkbox','',group);selected.checked=true;checks.push({id:m.id,selected,required});}
 const weekends=field('주말 포함','checkbox',''),avoid=field('회피 시간 포함','checkbox',''),overlap=field('중복 후보 포함','checkbox','');weekends.checked=true;
 let recommendationGeneration=0,confirming=false,recommendationSnapshot;
 const submit=el('button','추천 찾기');form.append(submit);const status=el('p');status.setAttribute('role','status');root.append(status);const results=el('section');root.append(results);const list=el('section');root.append(list);
 function invalidateRecommendation(message='조건이 변경되었습니다. 다시 추천을 찾아 주세요.',keepDrafts=false){
  recommendationGeneration++;
  recommendationSnapshot=null;
  if(keepDrafts){
   for(const button of results.querySelectorAll('button'))button.disabled=true;
  }else results.replaceChildren();
  status.textContent=message;
 }
 async function refreshMeetingViews(message){
  invalidateRecommendation(message);
  const [updated,heatUpdated]=await Promise.allSettled([client.meetings(project.id),renderHeat(true)]);
  if(!root.contains(form))return;
  if(updated.status==='fulfilled')renderList(updated.value);
  if(updated.status==='rejected'||heatUpdated.status==='rejected'||heatUpdated.value===false){
   status.textContent=message+' · 회의 목록 또는 시간표를 갱신하지 못했습니다. 화면을 새로고침하세요.';
  }
 }
 function renderList(items){list.replaceChildren(el('h2','회의 목록'));for(const m of items){const row=el('article');row.append(el('h3',m.title),el('p',m.start_at+' – '+m.end_at+' · '+m.status),el('p',m.agenda||''));if(m.status==='confirmed'){const a=el('a','ICS 내보내기');a.href=client.ics(project.id,m.id);a.download='';row.append(a);if(project.member.role==='owner'){const panel=el('details');panel.append(el('summary','회의 수정'));const title=el('input');title.value=m.title;title.setAttribute('aria-label','회의 제목');const agenda=el('textarea');agenda.value=m.agenda||'';agenda.setAttribute('aria-label','안건');const editField=(label,type,value)=>{const l=el('label',label+' '),n=el('input');n.type=type;n.value=value;l.append(n);panel.append(l);return n;};const date=editField('날짜','date',m.start_at.slice(0,10)),begin=editField('시작','time',m.start_at.slice(11,16)),finish=editField('종료','time',m.end_at.slice(0,10)>m.start_at.slice(0,10)?'00:00':m.end_at.slice(11,16));begin.step=finish.step=1800;const attendees=project.members.map(member=>{const c=editField(member.nickname,'checkbox','');c.checked=m.attendees.includes(member.id);return {id:member.id,c};});const allow=editField('회피 시간 허용','checkbox','');const save=el('button','저장'),cancel=el('button','회의 취소');save.type=cancel.type='button';async function change(body,button){button.disabled=true;try{await client.updateMeeting(project.id,m.id,{version:m.version,...body});await refreshMeetingViews('변경 완료');}catch(e){status.textContent=e.message;button.disabled=false;}}save.onclick=()=>change({title:title.value,agenda:agenda.value,date:date.value,start:begin.value,end:finish.value==='00:00'?'24:00':finish.value,attendees:attendees.filter(x=>x.c.checked).map(x=>x.id),includeAvoid:allow.checked},save);cancel.onclick=()=>{if(window.confirm('회의를 취소할까요?'))change({cancel:true},cancel);};panel.append(title,agenda,save,cancel);row.append(panel);}}list.append(row);}}
 renderList(meetings);
 const heat=el('section');root.append(heat);
 let week=calendarWeek(today,1).startDate,heatGeneration=0,scheduleRequest;
 const weekRange=()=>({start_date:week,end_date:addDays(week,6)});
 function scheduleSnapshot(refresh){
  if(refresh||!scheduleRequest){
   const request=client.schedules(project.id,weekRange()).catch(error=>{
    if(scheduleRequest===request)scheduleRequest=null;
    throw error;
   });
   scheduleRequest=request;
  }
  return scheduleRequest;
 }
 async function renderHeat(refresh=false){
  const generation=++heatGeneration;
  heat.replaceChildren(el('h2','팀 가용 시간표'));
  const bar=el('div');heat.append(bar);
  for(const [label,offset] of [['이전 주',-7],['다음 주',7]]){
   const b=el('button',label);b.type='button';b.onclick=()=>{week=addDays(week,offset);renderHeat(true);};bar.append(b);
  }
  bar.append(el('span',week+' ~ '+addDays(week,6)));
  try{
   const data=await scheduleSnapshot(refresh);
   const isCurrent=()=>generation===heatGeneration&&root.contains(heat);
   if(!isCurrent())return;
   const ids=checks.filter(x=>x.selected.checked).map(x=>x.id);
   const requested=project.availability_request;
   const period=requested?.end_date>=today?requested:{start_date:week,end_date:addDays(week,6)};
   const missing=project.members.filter(m=>!hasConfirmedPeriod(data.confirmations,m.id,period));
   const dates=Array.from({length:7},(_,day)=>addDays(week,day));
   const table=el('table');table.className='tt-heatmap';
   const header=el('tr');header.append(el('th','시간'));
   for(const date of dates)header.append(el('th',date.slice(5)));
   table.append(header);
   const columns=[];
   let deadline=performance.now()+8;
   for(const date of dates){
    const counts=Array.from({length:48},()=>({ok:0,unknown:0}));
    for(const id of ids){
     const read=createSlotReader(data,id,date);
     for(const [slot,count] of counts.entries()){
      const state=read(slot*30,(slot+1)*30);
      if(state==='available')count.ok++;
      if(state==='unknown')count.unknown++;
     }
     if(performance.now()>=deadline){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(!isCurrent())return;
      deadline=performance.now()+8;
     }
    }
    columns.push(counts);
   }
   for(let n=0;n<1440;n+=30){
    const row=el('tr');row.append(el('th',hhmm(n)));
    for(const counts of columns){
     const {ok,unknown}=counts[n/30];
     const cell=el('td',ok+'/'+ids.length+(unknown?' ?'+unknown:''));
     cell.style.backgroundColor=!ids.length||unknown?'#64748b':ok===ids.length?'#166534':ok?'#92400e':'#991b1b';
     cell.style.color='#fff';cell.title='가능 '+ok+'명, 미입력 '+unknown+'명';row.append(cell);
    }
    table.append(row);
   }
   const scroll=el('div');scroll.className='tt-heatmap-scroll';scroll.tabIndex=0;
   scroll.setAttribute('role','region');scroll.setAttribute('aria-label','주간 팀 가용 시간표');
   scroll.append(table);heat.append(el('p','가능 인원 / 전체 인원 · ?는 미입력 인원입니다.'),el('p','표를 가로로 이동해 나머지 날짜를 볼 수 있습니다.','tt-heatmap-hint'),scroll);
   return true;
  }catch(e){
   if(generation===heatGeneration)heat.append(el('p','시간표를 불러오지 못했습니다. '+e.message));
   return false;
  }
 }
 function syncRequired(){
  for(const {selected,required} of checks){
   if(!selected.checked)required.checked=false;
   required.disabled=!selected.checked;
  }
 }
 form.addEventListener('input',()=>{syncRequired();invalidateRecommendation();});
 let selectionFrame;
 for(const c of checks)c.selected.addEventListener('change',()=>{
  heatGeneration++;
  cancelAnimationFrame(selectionFrame);
  selectionFrame=requestAnimationFrame(()=>{if(root.contains(heat))renderHeat();});
 });
 submit.disabled=true;
 client.preferences(project.id).then(p=>{
  if(!root.contains(form)||recommendationGeneration!==0)return;
  for(const [input,key] of [[start,'startDate'],[end,'endDate'],[duration,'duration'],[top,'topN'],[mode,'mode']]){
   if(p[key]!=null&&(!['startDate','endDate'].includes(key)||p[key]>=today))input.value=p[key];
  }
  if(Number.isInteger(p.from))from.value=hhmm(p.from);
  if(Number.isInteger(p.to)){
   midnight.checked=p.to===1440;
   to.value=midnight.checked?'00:00':hhmm(p.to);
   to.disabled=midnight.checked;
  }
  for(const [input,key] of [[weekends,'weekends'],[avoid,'includeAvoid'],[overlap,'overlap']]){
   if(typeof p[key]==='boolean')input.checked=p[key];
  }
  for(const {id,selected,required} of checks){
   if(Array.isArray(p.selected))selected.checked=p.selected.includes(id);
   if(Array.isArray(p.required))required.checked=p.required.includes(id);
  }
 }).catch(e=>{status.textContent='추천 설정 복원 실패: '+e.message;}).finally(()=>{
  submit.disabled=false;
  if(root.contains(form)){syncRequired();renderHeat();}
 });

 form.onsubmit=async event=>{
  event.preventDefault();
  if(confirming||submit.disabled)return;
  submit.disabled=true;
  invalidateRecommendation('추천 중');
  const generation=recommendationGeneration;
  const opts={
   startDate:start.value,endDate:end.value,duration:Number(duration.value),from:minutes(from.value),to:midnight.checked?1440:minutes(to.value),
   topN:Number(top.value),mode:mode.value,selected:checks.filter(x=>x.selected.checked).map(x=>x.id),
   required:checks.filter(x=>x.required.checked).map(x=>x.id),weekends:weekends.checked,
   includeAvoid:avoid.checked,overlap:overlap.checked,upcoming:true,
  };
  try{
   const response=await client.recommend(project.id,opts);
   if(generation!==recommendationGeneration||!root.contains(form))return;
   if(response.items.length)recommendationSnapshot={
    revision:response.revision,recommend_start:opts.startDate,recommend_end:opts.endDate,
   };
   void renderHeat(true);
   status.textContent=response.items.length?response.items.length+'개 후보 · 참석 인원이 많은 후보를 먼저 표시합니다.':
    response.unknownMembers.length?'추천 후보가 없습니다. 미입력 팀원의 가용 시간을 확인하세요.':'조건에 맞는 추천 후보가 없습니다.';
   const names=new Map(project.members.map(member=>[member.id,member.nickname]));
   for(const item of response.items){
    const row=el('article');
    row.append(
     el('p',item.date+' '+item.start+'–'+item.end+' · '+item.attending.length+'/'+item.total+'명'),
     el('p','참석자: '+item.attending.map(id=>names.get(id)??id).join(', '))
    );
    if(item.avoidCount)row.append(el('p','기피 시간 포함 · '+item.avoidCount+'명'));
    if(project.member.role==='owner'){
     const title=el('input');title.placeholder='회의 제목';title.setAttribute('aria-label','회의 제목');
     const agenda=el('textarea');agenda.placeholder='안건';agenda.setAttribute('aria-label','안건');
     const confirm=el('button','확정');confirm.type='button';
     const requestId=crypto.randomUUID();
     confirm.onclick=async()=>{
      if(confirming||submit.disabled||generation!==recommendationGeneration||!root.contains(row))return;
      if(!title.value.trim()){status.textContent='회의 제목을 입력하세요.';return;}
      confirming=true;confirm.disabled=true;
      try{
       await client.createMeeting(project.id,{
        ...opts,date:item.date,start:item.start,end:item.end,attendees:item.attending,
        title:title.value,agenda:agenda.value,requestId,
       });
       await refreshMeetingViews('회의 확정 완료');
      }catch(error){status.textContent=error.message;confirm.disabled=generation!==recommendationGeneration;}
      finally{confirming=false;}
     };
     row.append(title,agenda,confirm);
    }
    results.append(row);
   }
  }catch(error){
   if(generation===recommendationGeneration)status.textContent=error.message;
  }finally{submit.disabled=false;}
 };
 return async function checkScheduleUpdates(){
  if(!scheduleRequest||!root.contains(heat)||confirming)return;
  const request=scheduleRequest,snapshot=recommendationSnapshot;
  const range={...weekRange(),revision_only:'1'};
  if(snapshot){
   range.recommend_start=snapshot.recommend_start;
   range.recommend_end=snapshot.recommend_end;
  }
  const [shown,latest]=await Promise.all([request,client.schedules(project.id,range)]);
  if(request!==scheduleRequest||!root.contains(heat)||confirming)return;
  if(snapshot&&snapshot===recommendationSnapshot&&snapshot.revision!==latest.recommendRevision){
   invalidateRecommendation('가용 시간이 변경되었습니다. 회의 시간을 다시 추천받으세요.',true);
  }
  if(shown.revision!==latest.revision)await renderHeat(true);
 };

}
