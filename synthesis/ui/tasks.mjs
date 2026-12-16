import {openDetail} from './dialog.mjs';
import {blockers,transition,summarize} from '../tasks/workflow.mjs';
export function mountTasks(root,initial=[]){
 let tasks=structuredClone(initial);const states=['ready','doing','review','done'],labels=['대기','진행','검토','완료'];
 const el=(tag,t='',cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 function render(message=''){root.replaceChildren();const summary=summarize(tasks);root.append(el('p',summary.done+'/'+summary.total+' 완료 · '+Math.round(summary.progress*100)+'%'));const status=el('p',message);status.setAttribute('role','status');root.append(status);if(!tasks.length)root.append(el('p','연결된 과제가 없습니다.','tt-muted'));const board=el('div','','tt-kanban');root.append(board);
 for(const [i,state] of states.entries()){const col=el('section','','tt-card tt-card-body');col.append(el('h3',labels[i]));board.append(col);for(const t of tasks.filter(t=>t.status===state)){const card=el('article','','tt-card tt-card-body');card.append(el('strong',t.title??t.id),el('p','담당: '+(t.assignee??'미지정')));const detail=el('button','상세','tt-button');detail.type='button';detail.onclick=()=>openDetail({title:t.title??t.id,content:'담당: '+(t.assignee??'미지정')+' / 상태: '+labels[i]+' / 선행 과제: '+(t.dependsOn.join(', ')||'없음')});card.append(detail);const blocked=blockers(tasks,t.id);if(blocked.length)card.append(el('p','선행 과제: '+blocked.join(', ')));for(const j of [i-1,i+1].filter(j=>j>=0&&j<states.length)){const btn=el('button',labels[j]+' 이동','tt-button');btn.type='button';btn.onclick=()=>{try{tasks=transition(tasks,t.id,states[j]);render();}catch(e){status.textContent=e.message;}};card.append(btn);}col.append(card);}}}
 render();
}
