import {projectMetrics} from './project-data.mjs';
export function renderLiveOverview(root,data,view){
 root.replaceChildren();const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 root.append(el('p','기존 프로젝트 데이터 · 읽기 전용','tt-muted'));
 if(view==='dashboard'){const grid=el('div','','tt-grid');root.append(grid);const m=projectMetrics(data);for(const [label,value] of [['팀원',m.members],['과제',m.tasks],['진행률',m.progress==null?'미산정':Math.round(m.progress*100)+'%'],['확정 회의',m.meetings]]){const card=el('section','','tt-card tt-card-body');card.append(el('h3',label),el('strong',String(value)));grid.append(card);}return;}
 const names=new Map(data.project.members.map(m=>[m.id,m.nickname]));const list=el('ul');root.append(list);const visited=new Set();function append(parent,t){if(visited.has(t.id))return;visited.add(t.id);const item=el('li',t.title+' · '+(t.progress==null?'미산정':Math.round(t.progress*100)+'%'));parent.append(item);for(const role of data.roles.filter(r=>r.task_id===t.id))item.append(el('p',(names.get(role.member_id)??'미지정')+' · '+role.status+' · '+(role.description??'')));const children=data.tasks.filter(x=>x.parent_id===t.id);if(children.length){const sub=el('ul');item.append(sub);for(const child of children)append(sub,child);}}for(const t of data.tasks.filter(t=>!t.parent_id))append(list,t);for(const t of data.tasks)if(!visited.has(t.id))append(list,t);
}

export function renderLiveCalendar(root,project,records,view){
 root.replaceChildren();const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n;};const names=new Map(project.members.map(m=>[m.id,m.nickname]));root.append(el('p','기존 데이터 · 읽기 전용 목록'));
 const list=el('ul');root.append(list);const name=id=>names.get(id)??'알 수 없는 팀원';
 const time=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0')+(n>=1440?' (+1일)':'');
 if(view==='schedule'){const kinds={weekly:'반복',date:'날짜별',sleep:'수면',avoid:'회피'},states={available:'가능',unavailable:'불가능',avoid:'회피'};for(const s of records.schedules){list.append(el('li',[name(s.member_id),kinds[s.kind]??s.kind,s.date??['일','월','화','수','목','금','토'][s.day],time(s.start_min)+'–'+time(s.end_min),states[s.status]??s.status,s.title||''].filter(Boolean).join(' · ')));}root.append(el('p','날짜 예외 '+records.exceptions.length+'건 · 가용 시간 확인 '+records.confirmations.length+'건'));}else{for(const m of records){list.append(el('li',[m.title,m.start_at,m.end_at,m.status==='confirmed'?'확정':m.status==='cancelled'?'취소':m.status,(m.attendees??[]).map(name).join(', ')].join(' · ')));}}
 if(!list.children.length)list.append(el('li','등록된 항목이 없습니다.'));
}
