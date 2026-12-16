import {loadLayout,storeLayout,normalizeLayout} from './storage.js';
import {createLayoutEditor} from './editor.js';
export function createWidgetLayout(render){
 const editor=createLayoutEditor();
 let gesture=null;
 document.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-widget-gesture]');if(!handle||!editor.active()||e.button!==0)return;const tile=handle.closest('[data-widget-id]'),grid=tile.parentElement;gesture={id:tile.dataset.widgetId,kind:handle.dataset.widgetGesture,x:e.clientX,y:e.clientY,grid,tile,pointer:e.pointerId};handle.setPointerCapture(e.pointerId);e.preventDefault();});
 document.addEventListener('pointermove',e=>{if(!gesture||gesture.pointer!==e.pointerId)return;const g=gesture;g.tile.classList.add('widget-moving');if(g.kind==='move'){g.tile.style.transform=`translate(${e.clientX-g.x}px,${e.clientY-g.y}px)`;}else{g.tile.style.opacity='.65';}});
 document.addEventListener('pointercancel',()=>{if(gesture){gesture.tile.style.transform='';gesture.tile.style.opacity='';gesture.tile.classList.remove('widget-moving');gesture=null;}});
 document.addEventListener('pointerup',e=>{if(!gesture||gesture.pointer!==e.pointerId)return;const g=gesture;gesture=null;g.tile.style.transform='';g.tile.style.opacity='';g.tile.classList.remove('widget-moving');if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-widget-id]');editor.change(items=>{const i=items.findIndex(w=>w.id===g.id);if(i<0)return;if(g.kind==='move'){const j=items.findIndex(w=>w.id===target?.dataset.widgetId);if(j>=0&&i!==j){const [w]=items.splice(i,1);items.splice(j,0,w);}}else{const cols=getComputedStyle(g.grid).gridTemplateColumns.split(' ').length;const unit=g.grid.clientWidth/cols;items[i].size=Math.max(1,Math.min(6,items[i].size+Math.round((e.clientX-g.x)/unit)));items[i].height=Math.max(1,Math.min(8,items[i].height+Math.round((e.clientY-g.y)/72)));}});render();});let widgets=[],scope='',error='';
 const button=(action,id,label)=>`<button type="button" class="small ghost" data-action="dashboard-widget-${action}" data-id="${id}">${label}</button>`;
 function view(next,s){
 widgets=next;scope=s;if(editor.active()&&editor.scope()!==s)editor.cancel();
 const editing=editor.active(),items=normalizeLayout(widgets,editing?editor.items():loadLayout(s));
 return `<div class="row between dashboard-toolbar"><h2>나의 대시보드</h2><div class="row">${editing?button('undo','','실행 취소')+button('reset','','기본 배치')+button('cancel','','취소')+button('save','','저장'):button('begin','','레이아웃 편집')}</div></div>${error?'<p role="alert">레이아웃을 저장하지 못했습니다.</p>':''}<div class="dashboard-widget-grid ${editing?'dashboard-editing':''}">${items.filter(w=>!w.hidden).map(w=>`<div class="dashboard-widget widget-span-${w.size}" data-widget-id="${w.id}" style="--widget-height:${w.height}">${editing?`<div class="widget-controls"><button type="button" class="widget-drag-handle" data-widget-gesture="move" aria-label="위젯 이동">⠿</button><b>${w.title}</b><div class="row">${button('up',w.id,'←')}${button('down',w.id,'→')}${button('size',w.id,'너비')}${button('height',w.id,'높이')}${button('toggle',w.id,'제거')}</div></div>`:''}${w.html}${editing?'<button type="button" class="widget-resize-handle" data-widget-gesture="resize" aria-label="위젯 크기 조절">◢</button>':''}</div>`).join('')}</div>${editing?`<section class="card"><h2>위젯 추가</h2><div class="row">${items.filter(w=>w.hidden).map(w=>button('toggle',w.id,w.title)).join('')||'모든 위젯이 표시되어 있습니다.'}</div></section>`:''}`;
 }
 function click(action,id){
 error='';
 if(action==='begin'){editor.begin(scope,normalizeLayout(widgets,loadLayout(scope)));return;}
 if(!editor.active())return;
 if(action==='cancel'){editor.cancel();return;}
 if(action==='save'){if(storeLayout(scope,editor.items()))editor.cancel();else error='save';return;}
 if(action==='undo'){editor.undo();return;}
 editor.change(items=>{if(action==='reset'){items.splice(0,items.length,...normalizeLayout(widgets,[]));return;}const i=items.findIndex(w=>w.id===id);if(i<0)return;const w=items[i];if(action==='toggle')w.hidden=!w.hidden;else if(action==='size')w.size=w.size%6+1;else if(action==='height')w.height=w.height%8+1;else if(action==='up'||action==='down'){const j=i+(action==='up'?-1:1);if(j>=0&&j<items.length)[items[i],items[j]]=[items[j],items[i]];}});
 }
 return {view,click};
}
