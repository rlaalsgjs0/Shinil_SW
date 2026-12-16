import {addDays,calendarWeek,scheduleSegments,hhmm} from '/shared/availability.js';
export function mountSchedule(root,data,project){
 const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:project.timezone||'Asia/Seoul'});
 let anchor=today(),mode='week',member='';
 const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 const kinds={weekly:'반복',date:'날짜별',sleep:'수면',avoid:'회피'},states={available:'가능',unavailable:'불가능',avoid:'회피'};
 function render(){
 root.replaceChildren();const bar=el('div','','tt-editor-bar');root.append(bar);
 const button=(label,fn)=>{const n=el('button',label,'tt-button');n.type='button';n.onclick=()=>{fn();render();};bar.append(n);return n;};
 const move=n=>{if(mode==='week')anchor=addDays(anchor,n*7);else{const d=new Date(anchor.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);anchor=d.toISOString().slice(0,10);}};
 button('이전',()=>move(-1));button('오늘',()=>anchor=today());button('다음',()=>move(1));
 for(const [key,label] of [['week','주간'],['month','월간']])button(label,()=>mode=key).setAttribute('aria-pressed',String(mode===key));
 const select=el('select');select.setAttribute('aria-label','팀원 필터');for(const m of [{id:'',nickname:'전체 팀원'},...project.members]){const o=el('option',m.nickname);o.value=m.id;select.append(o);}select.value=member;select.onchange=()=>{member=select.value;render();};bar.append(select);
 const start=calendarWeek(mode==='month'?anchor.slice(0,7)+'-01':anchor,1).startDate,count=mode==='week'?7:42;
 root.append(el('h2',mode==='month'?anchor.slice(0,7):start+' – '+addDays(start,6)));
 root.append(el('p','읽기 전용 · 기존 일정 규칙 적용','tt-muted'));
 const grid=el('div','','tt-calendar');root.append(grid);
 for(let i=0;i<count;i++){const date=addDays(start,i),cell=el('section','','tt-calendar-day');cell.append(el('h3',date.slice(5)));grid.append(cell);
 const entries=[];for(const m of project.members.filter(m=>!member||m.id===member)){for(const s of scheduleSegments(data,m.id,date)){const from=Math.max(0,s.start),to=Math.min(1440,s.end);if(to<=from)continue;entries.push({from,text:hhmm(from)+'–'+hhmm(to)+' · '+m.nickname+' · '+(s.item.title||kinds[s.item.kind]||'일정')+' · '+(states[s.item.status]||s.item.status)});}}
 for(const m of data.meetings){if(m.status!=='confirmed'||(member&&!m.attendees.includes(member))||m.start_at>=addDays(date,1)+'T00:00:00'||m.end_at<=date+'T00:00:00')continue;const from=m.start_at.slice(0,10)<date?0:Number(m.start_at.slice(11,13))*60+Number(m.start_at.slice(14,16));entries.push({from,text:hhmm(from)+' · 회의: '+m.title});}
 for(const e of entries.sort((a,b)=>a.from-b.from))cell.append(el('div',e.text,'tt-calendar-event'));
 }}
 render();
}
