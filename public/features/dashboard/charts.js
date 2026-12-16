import {esc,label} from '../../view.js';
export function dashboardCharts(state){
 const tasks=state.tasks.tasks.filter(t=>!state.tasks.tasks.some(x=>x.parent_id===t.id));
 const statuses=['done','doing','review','todo','blocked','unassigned'];
 const counts=statuses.map(status=>({status,count:tasks.filter(t=>t.status===status).length}));
 const members=state.project.members.filter(m=>m.active);
 return [`<section class="card"><h2>과제 상태</h2><p class="muted"><strong>${counts[0].count}/${tasks.length}</strong>개 과제 완료</p>
 <div class="task-status-chart">${counts.map(({status,count})=>`<div>
  <div class="row between"><span>${label(status)}</span><b>${count}개</b></div>
  <progress class="chart-${status}" max="${tasks.length||1}" value="${count}" aria-label="${label(status)} 과제"></progress>
 </div>`).join('')}</div></section>`,`<section class="card"><h2>팀원별 역할 진행률</h2>${members.map(m=>{const roles=state.tasks.roles.filter(r=>r.member_id===m.id),done=roles.filter(r=>r.status==='done').length;return `<div class="member-chart"><div class="row between"><b>${esc(m.nickname)}</b><span>${done}/${roles.length}</span></div><progress max="${roles.length||1}" value="${done}" aria-label="${esc(m.nickname)} 역할 완료"></progress></div>`}).join('')||'<p>팀원이 없습니다.</p>'}</section>`]
}

