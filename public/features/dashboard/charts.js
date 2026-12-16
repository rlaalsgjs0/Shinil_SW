import {esc,label} from '../../view.js';
export function dashboardCharts(state){
 const tasks=state.tasks.tasks.filter(t=>!state.tasks.tasks.some(x=>x.parent_id===t.id));
 const statuses=['done','doing','review','todo','blocked','unassigned'];
 const counts=statuses.map(status=>({status,count:tasks.filter(t=>t.status===status).length}));
 let offset=0;
 const segments=counts.map(({status,count})=>{const size=tasks.length?count/tasks.length*100:0;const part=`<circle class="chart-${status}" cx="60" cy="60" r="46" pathLength="100" stroke-dasharray="${size} ${100-size}" stroke-dashoffset="${-offset}"/>`;offset+=size;return count?part:''}).join('');
 const members=state.project.members.filter(m=>m.active);
 return [`<section class="card"><h2>과제 상태</h2><div class="dashboard-donut"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)"><circle class="chart-track" cx="60" cy="60" r="46"/>${segments}</g><text x="60" y="64" text-anchor="middle" fill="currentColor" font-size="22">${tasks.length}</text></svg><div class="chart-legend">${counts.map(({status,count})=>`<div class="row between"><span><i class="chart-key chart-${status}"></i>${label(status)}</span><b>${count}</b></div>`).join('')}</div></div></section>`,`<section class="card"><h2>팀원별 역할 진행률</h2>${members.map(m=>{const roles=state.tasks.roles.filter(r=>r.member_id===m.id),done=roles.filter(r=>r.status==='done').length;return `<div class="member-chart"><div class="row between"><b>${esc(m.nickname)}</b><span>${done}/${roles.length}</span></div><progress max="${roles.length||1}" value="${done}" aria-label="${esc(m.nickname)} 역할 완료"></progress></div>`}).join('')||'<p>팀원이 없습니다.</p>'}</section>`]
}

