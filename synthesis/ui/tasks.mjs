export function mountTasks(root,data,client){
 const p=data.project,owner=p.member.role==='owner',names=new Map(p.members.map(m=>[m.id,m.nickname]));
 const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n;};
 const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone||'Asia/Seoul'});
 const states={todo:'할 일',doing:'진행 중',review:'검토',done:'완료',blocked:'차단'};
 function render(){root.replaceChildren();const status=el('p');status.setAttribute('role','status');root.append(status);
 let busy=false;async function mutate(fn){if(busy)return;busy=true;try{const result=await fn();const fresh=await client.tasks(p.id);data={...data,...fresh};if(root.isConnected&&root.contains(status)){render();root.firstChild.textContent=result?.warning||'저장 완료';}}catch(e){status.textContent=e.message;}finally{busy=false;}}
 function button(parent,label,fn){const b=el('button',label);b.type='button';b.className='tt-button';b.onclick=fn;parent.append(b);}
 function field(parent,label,value='',type='text'){const l=el('label',label+' '),n=el('input');n.type=type;n.value=value??'';l.append(n);parent.append(l);return n;}
 function select(parent,label,options,value){const l=el('label',label+' '),n=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;n.append(o);}n.value=value??'';l.append(n);parent.append(l);return n;}
 const members=[['','미지정'],...p.members.map(m=>[m.id,m.nickname])];
 function editor(parent,t,parentId=null){const panel=el('details');panel.append(el('summary',t?'과제 수정':'과제 추가'));parent.append(panel);const title=field(panel,'제목',t?.title),desc=field(panel,'설명',t?.description),priority=select(panel,'우선순위',[['low','낮음'],['normal','보통'],['high','높음']],t?.priority??'normal'),start=field(panel,'시작일',t?.start_date,'date'),target=field(panel,'목표일',t?.target_date,'date'),due=field(panel,'마감일',t?.due_date,'date'),estimate=field(panel,'예상 시간',t?.estimate,'number'),link=field(panel,'참고 링크',t?.link,'url'),lead=owner?select(panel,'대표 담당자',members,t?.lead_id):null;const requestId=crypto.randomUUID();button(panel,'저장',()=>mutate(()=>{const body={title:title.value,description:desc.value,priority:priority.value,start_date:start.value,target_date:target.value,due_date:due.value,estimate:estimate.value,link:link.value,...(lead?{lead_id:lead.value}: {})};const move_roles=!t&&parentId&&data.roles.some(r=>r.task_id===parentId);if(move_roles&&!window.confirm('기존 담당 역할을 새 하위 과제로 이동할까요?'))throw new Error('생성 취소');return t?client.updateTask(p.id,t.id,{...body,version:t.version}):client.createTask(p.id,{...body,parent_id:parentId,requestId,move_roles});}));}
 const board=el('section');board.append(el('h2','업무 흐름'));root.append(board);
 const columns=data.board??{};
 for(const [key,label] of Object.entries({unassigned:'미배정',...states})){
  const lane=el('section');lane.append(el('h3',label+' ('+(columns[key]?.length??0)+')'));board.append(lane);
  for(const id of columns[key]??[]){
   const t=data.tasks.find(x=>x.id===id);if(!t)continue;
   const card=el('article');card.append(el('strong',t.title));lane.append(card);
   if(t.blocked_by?.length)card.append(el('p','선행 과제: '+t.blocked_by.map(id=>data.tasks.find(x=>x.id===id)?.title??id).join(', ')));
   for(const role of data.roles.filter(r=>r.task_id===id&&(owner||r.member_id===p.member.id))){
    const state=select(card,names.get(role.member_id)||'미지정',Object.entries(states),role.status);
    button(card,'상태 변경',()=>mutate(()=>client.updateRole(p.id,role.id,{version:role.version,status:state.value})));
   }
  }
 }
 editor(root,null);const list=el('ul');root.append(list);const visited=new Set();
 function append(parent,t,depth){if(visited.has(t.id))return;visited.add(t.id);const item=el('li');parent.append(item);item.append(el('h3',t.title),el('p',(t.progress==null?'미산정':Math.round(t.progress*100)+'%')+' · '+(t.due_date||'마감 미정')+(t.due_date&&t.due_date<today&&t.dependency_state!=='complete'?' · 기한 초과':'')),el('p',t.description||''));if(t.can_manage){editor(item,t);if(depth<3)editor(item,null,t.id);}
 const predecessors=t.depends_on??[];
 if(t.can_manage||predecessors.length){
  const links=el('details');links.append(el('summary','선행 과제'));item.append(links);
  for(const id of predecessors){
   const row=el('div');row.append(el('span',data.tasks.find(task=>task.id===id)?.title??'과제'));links.append(row);
   if(t.can_manage)button(row,'선행 연결 해제',()=>mutate(()=>client.removeDependency(p.id,{task_id:t.id,predecessor_id:id})));
  }
  const candidates=data.tasks.filter(task=>task.id!==t.id&&!predecessors.includes(task.id));
  if(t.can_manage&&candidates.length){
   const choice=select(links,'선행 과제 선택',[['','과제 선택'],...candidates.map(task=>[task.id,task.title])],'');
   button(links,'선행 연결',()=>{if(choice.value)mutate(()=>client.addDependency(p.id,{task_id:t.id,predecessor_id:choice.value}));});
  }
 }
 const children=data.tasks.filter(x=>x.parent_id===t.id);if(t.can_delete)button(item,'과제 삭제',()=>{if(window.confirm('이 과제와 모든 하위 과제, 역할 및 댓글을 삭제할까요?'))mutate(()=>client.deleteTask(p.id,t.id,{version:t.version,confirm_descendants:true}));});if(t.can_manage){const peers=data.tasks.filter(x=>x.parent_id===t.parent_id),index=peers.findIndex(x=>x.id===t.id);for(const [label,pos] of [['위로',index-1],['아래로',index+1]])if(pos>=0&&pos<peers.length)button(item,label,()=>mutate(()=>client.reorderTask(p.id,{id:t.id,position:pos})));}
 for(const role of data.roles.filter(x=>x.task_id===t.id)){const row=el('div');item.append(row);row.append(el('p',(names.get(role.member_id)||'미지정')+' · '+role.description+' · '+(states[role.status]||role.status)));if(owner||role.member_id===p.member.id){if(owner)button(row,'역할 삭제',()=>{if(window.confirm('담당 역할을 삭제할까요?'))mutate(()=>client.deleteRole(p.id,role.id,{version:role.version}));});const state=select(row,'상태',Object.entries(states),role.status);const assignee=owner?select(row,'담당자',members,role.member_id):null;const desc=owner?field(row,'역할 설명',role.description):null;const estimate=owner?field(row,'역할 예상 시간',role.estimate,'number'):null;button(row,'역할 저장',()=>mutate(()=>client.updateRole(p.id,role.id,{version:role.version,status:state.value,...(owner?{member_id:assignee.value||null,description:desc.value,estimate:estimate.value}:{})})));}}
 if(owner&&!children.length){const role=el('details');role.append(el('summary','역할 배정'));item.append(role);const member=select(role,'담당자',members,''),desc=field(role,'역할 설명'),estimate=field(role,'역할 예상 시간','','number');const requestId=crypto.randomUUID();button(role,'배정',()=>mutate(()=>client.createRole(p.id,{task_id:t.id,member_id:member.value||null,description:desc.value,estimate:estimate.value,requestId})));}
 const comments=el('details');comments.append(el('summary','댓글'));item.append(comments);const body=el('div');comments.append(body);const input=field(comments,'댓글');async function load(){try{const rows=await client.comments(p.id,t.id);body.replaceChildren(...rows.map(c=>el('p',c.nickname+' · '+c.body)));}catch(e){body.textContent=e.message;}}comments.ontoggle=()=>{if(comments.open)load();};const requestId=crypto.randomUUID();button(comments,'등록',()=>mutate(()=>client.addComment(p.id,{task_id:t.id,body:input.value,requestId})));
 if(children.length){const sub=el('ul');item.append(sub);for(const c of children)append(sub,c,depth+1);}}
 for(const t of data.tasks.filter(t=>!t.parent_id))append(list,t,1);
 }
 render();
}
