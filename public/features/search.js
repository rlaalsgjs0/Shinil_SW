import {esc} from '../view.js';
export function searchProject(state,query){
 const terms=String(query??'').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
 if(!terms.length)return [];
 const rows=[];
 const add=(kind,title,detail,tab)=>rows.push({kind,title:String(title??''),detail:String(detail??''),tab});
 for(const t of state.tasks?.tasks||[])add('과제',t.title,t.description,'tasks');
 for(const m of state.meetings||[])add('회의',m.title,m.agenda,'team');
 for(const s of state.schedules?.schedules||[])if(s.member_id===state.me?.id)add('내 일정',s.title,s.date,'mine');
 for(const m of state.project?.members||[])if(m.active)add('팀원',m.nickname,m.role==='owner'?'방장':'조원','settings');
 return rows.filter(r=>{const hay=(r.title+' '+r.detail).normalize('NFKC').toLowerCase();return terms.every(t=>hay.includes(t));});
}
export function searchResults(state,query){
 if(!String(query??'').trim())return '<p class="muted">검색어를 입력하세요.</p>';
 const results=searchProject(state,query);
 return '<p>'+results.length+'개 결과'+(results.length>50?' · 처음 50개 표시':'')+'</p>'+results.slice(0,50).map(r=>`<div class="list-item"><span class="pill">${esc(r.kind)}</span> <b>${esc(r.title)}</b><p class="muted tiny">${esc(r.detail.slice(0,160))}</p><button type="button" class="link" data-tab="${r.tab}">관련 화면 보기</button></div>`).join('');
}
export function searchView(state,query=''){
 return `<label>프로젝트 검색<input id="project-search" type="search" value="${esc(query)}" placeholder="과제, 회의, 내 일정, 팀원"></label><p class="muted tiny">현재 불러온 프로젝트 데이터에서 검색합니다.</p><div id="project-search-results" aria-live="polite">${searchResults(state,query)}</div>`;
}
