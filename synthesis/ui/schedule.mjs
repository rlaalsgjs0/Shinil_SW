import {addDays,calendarWeek,scheduleSegments,hhmm} from '/shared/availability.js';
export function mountSchedule(root,data,project,client){
 const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:project.timezone||'Asia/Seoul'});
 let anchor=today(),mode='week',member='';
 const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 const feedback=el('p');feedback.setAttribute('role','status');
 let busy=false;const kinds={weekly:'반복',date:'날짜별',sleep:'수면',avoid:'회피'},states={available:'가능',unavailable:'불가능',avoid:'회피'};
 function management(){
 const panel=el('details');panel.id='personal-schedule-editor';panel.append(el('summary','내 일정 관리'));root.append(panel);const status=feedback;
 async function mutate(fn,message='저장 완료'){if(busy)return;busy=true;try{if(await fn()===false)return;data=await client.schedules(project.id);if(root.contains(panel)){panel.remove();render();feedback.textContent=typeof message==='function'?message():message;}}catch(e){status.textContent=e.message;}finally{busy=false;}}
 function field(parent,label,type,value){const l=el('label',label+' '),n=el('input');n.type=type;n.value=value??'';l.append(n);parent.append(l);return n;}
 function select(parent,label,options,value){const l=el('label',label+' '),n=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;n.append(o);}n.value=value;l.append(n);parent.append(l);return n;}
 function action(parent,label,fn){const n=el('button',label,'tt-button');n.type='button';n.onclick=fn;parent.append(n);}
 function editor(s){const d=el('details');d.append(el('summary',s?(s.title||kinds[s.kind])+' · '+(s.date??['일','월','화','수','목','금','토'][s.day]):'일정 추가'));panel.append(d);const kind=select(d,'종류',Object.entries(kinds),s?.kind??'weekly'),state=select(d,'상태',Object.entries(states),s?.status??'unavailable'),date=field(d,'날짜','date',s?.date??anchor),day=select(d,'요일',['일','월','화','수','목','금','토'].map((v,i)=>[String(i),v]),String(s?.day??1)),start=field(d,'시작 시간','time',hhmm(s?.start_min??540)),end=field(d,'종료 시간','time',hhmm((s?.end_min??600)%1440)),overnight=field(d,'다음 날 종료','checkbox',''),title=field(d,'제목','text',s?.title),color=field(d,'색상','color',s?.color??'#64748b'),share=field(d,'제목 공개','checkbox',''),preserve=field(d,'반복 일정 유지','checkbox','');overnight.checked=(s?.end_min??600)>=1440;const days=[];if(!s){const group=el('fieldset');group.append(el('legend','반복 요일 (여러 개 선택)'));d.append(group);for(const [i,label] of ['일','월','화','수','목','금','토'].entries()){const c=field(group,label,'checkbox','');c.checked=i===1;days.push(c);}const sync=()=>{group.hidden=kind.value==='date';day.parentElement.hidden=true;date.parentElement.hidden=kind.value!=='date';};kind.addEventListener('change',sync);sync();}share.checked=!!s?.share_title;preserve.checked=!s||s.kind!=='date'||!data.exceptions.some(e=>e.member_id===project.member.id&&e.date===s.date);
 const syncPreserve=()=>{preserve.parentElement.hidden=kind.value!=='date';};
 kind.addEventListener('change',syncPreserve);syncPreserve();const requestId=crypto.randomUUID();
 action(d,'저장',()=>mutate(()=>{const minutes=v=>{if(!/^\d{2}:\d{2}$/.test(v))throw new Error('시간을 입력하세요.');const [h,m]=v.split(':').map(Number);return h*60+m;};const from=minutes(start.value),to=minutes(end.value)+(overnight.checked?1440:0);if(to<=from||to-from>1440)throw new Error('종료 시간은 시작 이후 24시간 이내여야 합니다.');if(s?.kind==='date'&&kind.value==='date'&&preserve.checked&&data.exceptions.some(e=>e.member_id===project.member.id&&e.date===date.value)&&!window.confirm('이 날짜 전체에 반복 일정을 다시 적용할까요? 날짜별 일정은 유지됩니다.'))return false;
 const body={kind:kind.value,status:state.value,date:date.value,day:Number(day.value),start_min:from,end_min:to,...(!s&&kind.value!=='date'?{days:days.flatMap((c,i)=>c.checked?[i]:[])}:{}),title:title.value,color:color.value,share_title:share.checked,preserve_weekly:preserve.checked,requestId};return s?client.updateSchedule(project.id,s.id,{...body,version:s.version}):client.createSchedule(project.id,body);
 },()=>`일정 저장 완료 · ${kind.value==='date'?date.value:'매주'} ${start.value}–${end.value}${overnight.checked?' (다음 날 종료)':''}`));
 if(s)action(d,'삭제',()=>{if(window.confirm('이 일정을 삭제할까요?'))mutate(()=>client.deleteSchedule(project.id,s.id,{version:s.version}));});}
 editor(null);const selected=[];for(const s of data.schedules.filter(s=>s.member_id===project.member.id)){const c=field(panel,'일괄 삭제 선택: '+(s.title||kinds[s.kind]),'checkbox','');selected.push({c,s});editor(s);}action(panel,'선택 삭제',()=>{const items=selected.filter(x=>x.c.checked).map(({s})=>({id:s.id,version:s.version}));if(items.length&&window.confirm('선택 일정 '+items.length+'개를 삭제할까요?'))mutate(()=>client.bulkDeleteSchedules(project.id,{items,requestId:crypto.randomUUID()}));});
 const date=field(panel,'예외 날짜 / 복사 대상 월요일','date',anchor);action(panel,'반복 일정 예외 추가',()=>mutate(()=>client.exception(project.id,{date:date.value})));action(panel,'반복 일정 복원',()=>{if(window.confirm('해당 날짜의 개별 일정도 삭제됩니다. 복원할까요?'))mutate(()=>client.restoreDate(project.id,date.value));});action(panel,'이전 주 복사',()=>{if(window.confirm('대상 주의 날짜별 일정과 예외를 덮어쓸까요?'))mutate(()=>client.copyWeek(project.id,{targetStart:date.value}));});
 const a=field(panel,'제출 시작','date',anchor),z=field(panel,'제출 종료','date',addDays(anchor,6));const period=()=>({start_date:a.value,end_date:z.value});action(panel,'가용 시간 제출',()=>mutate(()=>client.confirmAvailability(project.id,period())));action(panel,'제출 취소',()=>{if(window.confirm('해당 기간 제출을 취소할까요?'))mutate(()=>client.cancelAvailability(project.id,{...period(),requestId:crypto.randomUUID()}));});if(project.member.role==='owner')action(panel,'팀원에게 입력 요청',()=>mutate(()=>client.remindAvailability(project.id,period())));
 for(const c of data.confirmations.filter(c=>c.member_id===project.member.id))panel.append(el('p','제출: '+c.start_date+' ~ '+c.end_date));
 }
 function render(){
 const managementPanel=root.querySelector('#personal-schedule-editor');
 root.replaceChildren();const bar=el('div','','tt-editor-bar');root.append(bar);
 const button=(label,fn)=>{const n=el('button',label,'tt-button');n.type='button';n.onclick=()=>{fn();render();};bar.append(n);return n;};
 const move=n=>{if(mode==='week')anchor=addDays(anchor,n*7);else{const d=new Date(anchor.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);anchor=d.toISOString().slice(0,10);}};
 button('이전',()=>move(-1));button('오늘',()=>anchor=today());button('다음',()=>move(1));
 for(const [key,label] of [['week','주간'],['month','월간']])button(label,()=>mode=key).setAttribute('aria-pressed',String(mode===key));
 const select=el('select');select.setAttribute('aria-label','팀원 필터');for(const m of [{id:'',nickname:'전체 팀원'},...project.members]){const o=el('option',m.nickname);o.value=m.id;select.append(o);}select.value=member;select.onchange=()=>{member=select.value;render();};bar.append(select);
 const start=calendarWeek(mode==='month'?anchor.slice(0,7)+'-01':anchor,1).startDate,count=mode==='week'?7:42;
 root.append(el('h2',mode==='month'?anchor.slice(0,7):start+' – '+addDays(start,6)));
 root.append(feedback);if(managementPanel)root.append(managementPanel);else management();
 const grid=el('div','','tt-calendar');root.append(grid);
 for(let i=0;i<count;i++){const date=addDays(start,i),cell=el('section','','tt-calendar-day');cell.append(el('h3',date.slice(5)));grid.append(cell);
 const entries=[];for(const m of project.members.filter(m=>!member||m.id===member)){for(const s of scheduleSegments(data,m.id,date)){const from=Math.max(0,s.start),to=Math.min(1440,s.end);if(to<=from)continue;entries.push({from,text:hhmm(from)+'–'+hhmm(to)+' · '+m.nickname+' · '+(s.item.title||kinds[s.item.kind]||'일정')+' · '+(states[s.item.status]||s.item.status)});}}
 for(const m of data.meetings){if(m.status!=='confirmed'||(member&&!m.attendees.includes(member))||m.start_at>=addDays(date,1)+'T00:00:00'||m.end_at<=date+'T00:00:00')continue;const from=m.start_at.slice(0,10)<date?0:Number(m.start_at.slice(11,13))*60+Number(m.start_at.slice(14,16));entries.push({from,text:hhmm(from)+' · 회의: '+m.title});}
 for(const e of entries.sort((a,b)=>a.from-b.from))cell.append(el('div',e.text,'tt-calendar-event'));
 }}
 render();
}
