import {searchKinds} from '../shared/project-search.js';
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
export function serverSearchResults(modal){
 if(modal.pending)return '<p class="muted" role="status">검색 중…</p>';
 if(modal.error)return `<p role="alert">${esc(modal.error)}</p><button type="button" data-action="search-retry" class="ghost">다시 검색</button>`;
 if(!modal.query?.trim())return '<p class="muted">검색어를 입력하세요.</p>';
 const {results=[],total=0,offset=0,limit=25}=modal.result||{};
 if(!total)return `<p>0개 결과</p><p class="muted">검색어 또는 필터를 바꿔 다시 검색하세요.</p>`;
 return `<p>${total}개 결과${total?` · ${offset+1}–${offset+results.length}`:''}</p>
 ${results.map((r,index)=>`<div class="list-item"><span class="pill">${esc(searchKinds[r.type]||r.type)}</span> <b>${esc(r.title)}</b>${r.date?` <span class="muted tiny">${esc(r.date)}</span>`:''}<p class="muted tiny">${esc(r.detail)}</p><button type="button" class="link" data-action="search-open-result" data-index="${index}">항목 열기</button></div>`).join('')}
 ${total>limit?`<div class="row between"><button type="button" class="ghost small" data-action="search-page" data-offset="${Math.max(0,offset-limit)}" ${offset===0?'disabled':''}>이전</button><button type="button" class="ghost small" data-action="search-page" data-offset="${offset+limit}" ${offset+limit>=total||offset+limit>100000?'disabled':''}>다음</button></div>`:''}`;
}
export function searchView(modal={}){
 return `<form id="project-search-form"><label>프로젝트 검색<input id="project-search" name="q" type="search" maxlength="150" value="${esc(modal.query||'')}" placeholder="과제, 회의, 댓글, 일정…"></label>
 <div class="form-row"><label>유형<select id="search-type" name="type"><option value="">전체</option>${Object.entries(searchKinds).map(([key,label])=>`<option value="${key}" ${modal.typeFilter===key?'selected':''}>${label}</option>`).join('')}</select></label><label>시작 날짜<input type="date" name="from" value="${esc(modal.from||'')}"></label><label>종료 날짜<input type="date" name="to" value="${esc(modal.to||'')}"></label></div>
 <p class="muted tiny">날짜는 유형별 목표일·회의일·기록일을 기준으로 합니다. 반복 일정은 날짜 조건이 없는 경우 검색됩니다. 내 일정만 검색합니다.</p><div class="row"><button type="submit">검색</button><button type="button" class="ghost" data-action="search-reset">초기화</button></div></form>
 <div id="project-search-results" class="result-region" tabindex="-1" aria-label="프로젝트 검색 결과" aria-live="polite" aria-busy="${!!modal.pending}">${serverSearchResults(modal)}</div>`;
}
