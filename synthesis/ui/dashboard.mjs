import {placeWidgets,moveWidget} from '../dashboard/geometry.mjs';
const catalog={progress:'프로젝트 진행률',workload:'팀원별 업무량',meetings:'확정 회의',tasks:'과제 현황'};
const defaults=[{id:'progress',w:2,h:2},{id:'workload',w:4,h:2},{id:'meetings',w:6,h:2}];
export function mountDashboard(root,data,{demo=false}={}){
 const key='teamtime.synthesis.preview.layout.v2:'+JSON.stringify([demo,data.project.id,data.project.member.id]);let saved=placeWidgets(defaults),draft=null;
 try{const raw=JSON.parse(localStorage.getItem(key));if(Array.isArray(raw)&&raw.every(w=>Object.hasOwn(catalog,w.id)))saved=placeWidgets(raw);}catch{}
 const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text??'';if(cls)n.className=cls;return n;};
 function render(message=''){
 root.replaceChildren();const bar=el('div','','tt-editor-bar');root.append(bar);
 const status=el('p',message,'tt-muted');status.setAttribute('role','status');
 const button=(parent,label,fn)=>{const n=el('button',label,'tt-button');n.type='button';n.onclick=()=>{try{fn();}catch(e){status.textContent=e.message;}};parent.append(n);return n;};
 if(draft===null)button(bar,'편집',()=>{draft=structuredClone(saved);render();});
 else{button(bar,'저장',()=>{localStorage.setItem(key,JSON.stringify(draft));saved=draft;draft=null;render('저장 완료');});button(bar,'취소',()=>{draft=null;render();});for(const id of Object.keys(catalog))if(!draft.some(w=>w.id===id))button(bar,'추가: '+catalog[id],()=>{draft=placeWidgets([...draft,{id,w:2,h:2}]);render();});}
 root.append(status);const grid=el('div','','tt-widget-grid');root.append(grid);
 for(const w of draft??saved){const card=el('section','','tt-card tt-widget');card.style.gridColumn=(w.x+1)+' / span '+w.w;card.style.gridRow=(w.y+1)+' / span '+w.h;card.append(el('header',catalog[w.id],'tt-card-header'));const body=el('div','','tt-card-body');if(w.id==='progress'){body.append(el('strong',data.progress==null?'미산정':Math.round(data.progress*100)+'%'));}if(w.id==='workload'){for(const m of data.project.members){const roles=data.roles.filter(r=>r.member_id===m.id);body.append(el('p',m.nickname+' · '+roles.filter(r=>r.status==='done').length+'/'+roles.length+' 역할 완료'));}}if(w.id==='meetings'){const meetings=data.meetings.filter(m=>m.status==='confirmed');body.append(el('strong',meetings.length+'건'));for(const m of meetings.slice(0,5))body.append(el('p',m.title+' · '+m.start_at));}if(w.id==='tasks'){body.append(el('p','전체 '+data.tasks.length+'개'),el('p','말단 과제 '+data.tasks.filter(t=>t.status!==null).length+'개'));}card.append(body);grid.append(card);
 if(draft){const controls=el('div','','tt-editor-bar');body.append(controls);const change=(pos)=>{draft=moveWidget(draft,w.id,pos);render();};for(const [label,pos,valid] of [['왼쪽',{x:w.x-1},w.x>0],['오른쪽',{x:w.x+1},w.x+w.w<6],['위',{y:w.y-1},w.y>0],['아래',{y:w.y+1},w.y+w.h<200],['넓게',{w:w.w+1},w.x+w.w<6],['좁게',{w:w.w-1},w.w>1],['높게',{h:w.h+1},w.y+w.h<200],['낮게',{h:w.h-1},w.h>1]])button(controls,label,()=>change(pos)).disabled=!valid;button(controls,'삭제',()=>{draft=draft.filter(x=>x.id!==w.id);render();});}}
 }
 render();
}
