import {rangesIntersect} from '../scheduling/ranges.mjs';
const day=86400000;
export function mountSchedule(root,events=[]){
 let anchor=new Date(),mode='week',member='';
 const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 const midnight=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
 const shift=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
 function render(){
 root.replaceChildren();const bar=el('div','','tt-editor-bar');root.append(bar);
 const button=(label,fn)=>{const n=el('button',label,'tt-button');n.type='button';n.onclick=()=>{fn();render();};bar.append(n);return n;};
 const move=n=>{anchor=mode==='week'?shift(anchor,n*7):new Date(anchor.getFullYear(),anchor.getMonth()+n,1);};
 button('이전',()=>move(-1));button('오늘',()=>anchor=new Date());button('다음',()=>move(1));
 for(const [key,label] of [['week','주간'],['month','월간']])button(label,()=>mode=key).setAttribute('aria-pressed',String(mode===key));
 const select=el('select');select.setAttribute('aria-label','팀원 필터');for(const id of ['',...new Set(events.map(e=>e.member))]){const o=el('option',id||'전체 팀원');o.value=id;select.append(o);}select.value=member;select.onchange=()=>{member=select.value;render();};bar.append(select);
 const first=mode==='month'?new Date(anchor.getFullYear(),anchor.getMonth(),1):midnight(anchor);
 const start=shift(first,-((first.getDay()+6)%7));const count=mode==='week'?7:42;
 root.append(el('h2',mode==='month'?anchor.toLocaleDateString('ko-KR',{year:'numeric',month:'long'}):start.toLocaleDateString('ko-KR')+' – '+shift(start,6).toLocaleDateString('ko-KR')));
 if(!events.length)root.append(el('p','연결된 일정이 없습니다.','tt-muted'));
 const grid=el('div','','tt-calendar');root.append(grid);
 for(let i=0;i<count;i++){const date=shift(start,i),end=shift(date,1),cell=el('section','','tt-calendar-day');cell.append(el('h3',date.toLocaleDateString('ko-KR',{month:'numeric',day:'numeric',weekday:'short'})));grid.append(cell);
 const visible=events.filter(e=>(!member||e.member===member)&&rangesIntersect(e,{start:+date,end:+end})).sort((a,b)=>a.start-b.start);
 for(const e of visible){const conflict=events.some(other=>other!==e&&other.member===e.member&&rangesIntersect(e,other));const time=new Date(e.start).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});cell.append(el('div',time+' '+e.title+' · '+e.member+(conflict?' · 충돌':''),'tt-calendar-event'+(conflict?' tt-conflict':'')));}}
 }
 render();
}
