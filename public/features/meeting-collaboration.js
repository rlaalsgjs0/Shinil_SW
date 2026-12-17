import {esc,fmt} from '../view.js';
export const responseLabels={pending:'미응답',accepted:'참석',tentative:'미정',declined:'불참'};
export const agendaLabels={pending:'논의 예정',discussed:'논의 완료',decided:'결정 완료'};
const options=(values,current)=>Object.entries(values).map(([key,label])=>`<option value="${key}" ${key===current?'selected':''}>${label}</option>`).join('');
function agendaFields(item,tasks){
 return `<label>안건 제목<input name="title" required maxlength="150" value="${esc(item.title||'')}"></label><label>안건 상태<select name="status">${options(agendaLabels,item.status||'pending')}</select></label><label>결정 내용<textarea name="decision" maxlength="6000" rows="3">${esc(item.decision||'')}</textarea></label><label>연결 과제<select name="task_id"><option value="">연결하지 않음</option>${tasks.map(t=>`<option value="${esc(t.id)}" ${item.task_id===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label>`;
}
export function collaborationPanel(meeting,record,mine){
 const c=record.collaboration;if(!c)return '';
 const own=c.responses.find(r=>r.member_id===mine);
 const counts=Object.keys(responseLabels).map(key=>`<span class="pill ${key==='accepted'?'available':key==='declined'?'unavailable':''}">${responseLabels[key]} ${c.responses.filter(r=>r.status===key).length}</span>`).join('');
 const tasks=[...record.followups,...record.available_tasks];
 return `<section id="meeting-response-section" tabindex="-1" class="meeting-collaboration"><div class="row between"><h3>참석 응답</h3><button type="button" class="small ghost" data-action="reload-collaboration">새로고침</button></div><div class="row">${counts}</div>
 <div class="list">${c.responses.map(r=>`<div class="list-item row between"><span>${esc(r.nickname)}</span><span>${responseLabels[r.status]} ${r.updated_at?`<small class="muted">${esc(fmt(r.updated_at))}</small>`:''}</span></div>`).join('')||'<p class="muted">현재 참석 대상자가 없습니다.</p>'}</div>
 ${c.can_respond&&own?`<form id="meeting-response-form" data-id="${esc(meeting.id)}" data-version="${own.version}" data-meeting-version="${c.meeting_version}"><label>내 참석 응답<select name="status">${options(responseLabels,own.status)}</select></label><button>응답 저장</button><p class="muted tiny">응답은 참석 의사 표시이며 회의 예약 시간 자체는 변경하지 않습니다.</p></form>`:''}</section>
 <section id="meeting-agenda-section" tabindex="-1" class="meeting-collaboration"><h3>안건 및 결정 사항 · ${c.agenda_items.length}개</h3>
 <div class="list">${c.agenda_items.map(item=>`<article class="list-item"><div class="row between"><b>${esc(item.title)}</b><span class="pill ${item.status==='decided'?'available':''}">${agendaLabels[item.status]}</span></div>${item.decision?`<div class="record-text">${esc(item.decision)}</div>`:''}${item.task_id?`<div class="row"><span class="muted">${esc(item.task_title||'연결 과제')}</span><button type="button" class="small ghost" data-action="open-followup-task" data-id="${esc(item.task_id)}">연결 과제 보기</button></div>`:''}
 ${record.can_edit?`<details><summary>안건 수정</summary><form id="meeting-agenda-edit-${esc(item.id)}" data-meeting-agenda="edit" data-id="${esc(meeting.id)}" data-item="${esc(item.id)}" data-version="${item.version}">${agendaFields(item,tasks)}<button>안건 저장</button></form><button type="button" class="small danger" data-action="delete-meeting-agenda" data-id="${esc(item.id)}" data-version="${item.version}">안건 삭제</button></details>`:''}</article>`).join('')||'<p class="muted">등록된 안건이 없습니다.</p>'}</div>
 ${record.can_edit?`<details><summary>새 안건 등록</summary><form id="meeting-agenda-create" data-meeting-agenda="create" data-id="${esc(meeting.id)}">${agendaFields({},tasks)}<button>안건 추가</button></form></details><p class="muted tiny">결정 완료에는 결정 내용이 필요합니다. 과제를 연결하면 후속 과제에도 추가됩니다.</p>`:''}</section>`;
}
