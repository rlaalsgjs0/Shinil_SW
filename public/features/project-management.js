import {esc} from '../view.js';
export const projectStatuses={active:'진행 중',completed:'종료',archived:'보관'};
export const milestoneStatuses={planned:'예정',doing:'진행 중',done:'완료'};
const options=(labels,value)=>Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${label}</option>`).join('');
const milestoneFields=(m={})=>`<label>제목<input name="title" maxlength="150" required value="${esc(m.title||'')}"></label><label>목표일<input type="date" name="due_date" value="${esc(m.due_date||'')}"></label><label>상태<select name="status">${options(milestoneStatuses,m.status||'planned')}</select></label>`;
export function managementPanel(project,canEdit){
 const status=project.status||'active',milestones=project.milestones||[];
 return `<section class="card"><h2>프로젝트 상태</h2><span class="pill">${projectStatuses[status]||'진행 중'}</span>${canEdit?`<form id="project-lifecycle-form" data-version="${project.version}"><label>상태 변경<select name="status">${options(projectStatuses,status)}</select></label><p class="muted tiny">종료·보관 시 신규 참여가 중단됩니다. 기존 과제, 일정, 회의와 기록은 유지되며 수정할 수 있습니다. 다시 진행 중으로 변경한 뒤 초대를 재발급할 수 있습니다.</p><button type="submit">상태 저장</button></form>`:''}</section>
 <section class="card"><h2>마일스톤</h2><p class="muted">${milestones.filter(m=>m.status==='done').length} / ${milestones.length} 완료</p>
 ${milestones.map(m=>`<div class="list-item" id="milestone-${esc(m.id)}" tabindex="-1"><div class="row between"><b>${esc(m.title)}</b><span class="pill">${milestoneStatuses[m.status]||'예정'}</span></div><p class="muted tiny">${esc(m.due_date||'목표일 미설정')}</p>${canEdit?`<details><summary>편집</summary><form id="project-milestone-${esc(m.id)}" data-milestone-id="${esc(m.id)}" data-version="${m.version}">${milestoneFields(m)}<div class="row"><button type="submit">저장</button><button type="button" class="danger" data-action="delete-milestone" data-id="${esc(m.id)}" data-version="${m.version}">삭제</button></div></form></details>`:''}</div>`).join('')||'<p class="muted">등록된 마일스톤이 없습니다.</p>'}
 ${canEdit?`<details><summary>마일스톤 추가</summary><form id="project-milestone-new">${milestoneFields()}<button type="submit">추가</button></form></details>`:''}</section>`;
}
export function projectOverviewWidget(project){
 const milestones=project.milestones||[],done=milestones.filter(m=>m.status==='done').length,upcoming=milestones.filter(m=>m.status!=='done').slice(0,3);
 return {id:'project-overview',title:'프로젝트 요약',size:3,html:`<section class="card"><div class="row between"><h2>프로젝트 요약</h2><span class="pill">${projectStatuses[project.status]||'진행 중'}</span></div><p>목표 종료일: ${esc(project.goal_date||'미설정')}</p><p>마일스톤: ${done} / ${milestones.length} 완료</p>${milestones.length?`<progress class="progress" max="${milestones.length}" value="${done}" aria-label="마일스톤 완료 진행률"></progress>`:''}${upcoming.map(m=>`<div class="list-item"><b>${esc(m.title)}</b> · ${esc(m.due_date||'목표일 미설정')}</div>`).join('')}<button class="link" type="button" data-tab="settings">프로젝트 관리</button></section>`};
}
