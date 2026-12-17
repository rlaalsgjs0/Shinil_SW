import {taskInsights} from './task-insights.mjs';
import {checklistRows,handleTaskManagement} from './task-management.mjs';
import {taskBoard} from './task-board.mjs';
import {taskReadiness} from './task-readiness.mjs';
import {taskOrder} from './task-graph.mjs';
import { all, one, run, id, now, audit, notify, tx, mutateOnce } from './storage.mjs';
import { fail, required, dateOK, int, json } from './http.mjs';
import { owner } from './auth.mjs';
import { progress, taskStatus, roleProgress } from './task-progress.mjs';
import { memberIn } from './projects.mjs';

const canManageTask=(member,task)=>member.role==='owner'||task.creator_id===member.id;

function descendantsOf(taskId,childrenOf){
  const descendants=[];
  function visit(parentId){
    for(const child of childrenOf(parentId)){
      descendants.push(child);
      visit(child.id);
    }
  }
  visit(taskId);
  return descendants;
}

export function taskBundle(db,member){
  const tasks=all(db,'SELECT * FROM tasks WHERE project_id=? ORDER BY position,created_at',member.project_id);
  const roles=all(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',member.project_id);
  const children=new Map();
  for(const task of tasks){
    if(!children.has(task.parent_id))children.set(task.parent_id,[]);
    children.get(task.parent_id).push(task);
  }
  const executionOrder=taskOrder(tasks,tasks.filter(t=>t.parent_id).map(t=>({task_id:t.id,predecessor_id:t.parent_id})));
  const dependencies=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',member.project_id);
  const readiness=taskReadiness(tasks,roles,dependencies);
  const items=tasks.map(t=>{
    const rs=roles.filter(r=>r.task_id===t.id);
    const hasChildren=children.has(t.id);
    const canManage=canManageTask(member,t);
    return {
      ...t,
      ...readiness.get(t.id),
      status:hasChildren?null:taskStatus(rs,readiness.get(t.id)),
      progress:progress(tasks,roles,t.id,readiness)??(hasChildren?null:roleProgress(rs,readiness.get(t.id))),
      can_manage:canManage,
      can_delete:canManage&&(member.role==='owner'||
        descendantsOf(t.id,id=>children.get(id)??[]).every(child=>canManageTask(member,child))),
    };
  });
  return {executionOrder,dependencies,dependencyOrder:taskOrder(tasks,dependencies),tasks:items,board:taskBoard(items),insights:taskInsights(items,new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())),roles:roles.map(r=>!r.member_id&&r.status==='done'?{...r,status:'todo'}:r),checklists:checklistRows(db,member.project_id),progress:progress(tasks,roles,null,readiness)};
}
function taskOf(db,m,taskId){const t=one(db,'SELECT * FROM tasks WHERE id=? AND project_id=?',taskId,m.project_id);if(!t)fail(404,'과제를 찾을 수 없습니다.');return t;}
function depth(db,parent){let n=0,p=parent;while(p){n++;p=one(db,'SELECT parent_id FROM tasks WHERE id=?',p)?.parent_id;if(n>3)break;}return n;}
function taskFields(body,t={}){const x={title:required(body.title??t.title,'제목'),description:String(body.description??t.description??'').slice(0,4000),priority:body.priority??t.priority??'normal',start_date:body.start_date===undefined?(t.start_date??null):body.start_date,target_date:body.target_date===undefined?(t.target_date??null):body.target_date,due_date:body.due_date===undefined?(t.due_date??null):body.due_date,estimate:body.estimate===undefined?(t.estimate??null):(body.estimate===''||body.estimate===null?null:body.estimate),link:String(body.link??t.link??'').slice(0,1000),lead_id:body.lead_id===undefined?(t.lead_id??null):(body.lead_id||null)};if(!['low','normal','high'].includes(x.priority))fail(400,'우선순위가 올바르지 않습니다.');for(const k of ['start_date','target_date','due_date']){if(x[k]==='')x[k]=null;if(x[k]&&!dateOK(x[k]))fail(400,'날짜가 올바르지 않습니다.');}if(x.start_date&&[x.target_date,x.due_date].some(date=>date&&date<x.start_date))fail(400,'시작일은 목표 완료일이나 최종 마감일보다 늦을 수 없습니다.');if(x.target_date&&x.due_date&&x.target_date>x.due_date)fail(400,'목표 완료일은 최종 마감일보다 늦을 수 없습니다.');if(x.estimate!==null&&(Number(x.estimate)<0||!Number.isFinite(Number(x.estimate))))fail(400,'예상 시간이 올바르지 않습니다.');if(x.link&&!/^https?:\/\//.test(x.link))fail(400,'참고 링크는 http 또는 https로 시작해야 합니다.');return x;}

export function handleTasks({db, res, method, suffix, projectId, m, b}){
  if(handleTaskManagement({db,res,method,suffix,projectId,m,b}))return true;
  if(method==='GET'&&suffix==='tasks')return json(res,200,taskBundle(db,m));
  if(method==='POST'&&suffix==='tasks')return mutateOnce(db,res,`task:${m.id}`,b.requestId,201,()=>{
    const parent=b.parent_id?taskOf(db,m,b.parent_id):null;
    if(parent&&!canManageTask(m,parent))fail(403,'다른 사람이 만든 과제의 구조는 변경할 수 없습니다.');
    if(parent&&depth(db,parent.id)>=3)fail(400,'화면에서는 최대 3단계까지 지원합니다.');
    const existing=parent?all(db,'SELECT * FROM roles WHERE task_id=?',parent.id):[];
    if(existing.length&&!b.move_roles)fail(409,'상위 과제의 담당 역할을 새 하위 과제로 이동할지 확인하세요.',{needsRoleMove:true});
    const x=taskFields(b);
    if(m.role!=='owner'&&x.lead_id)fail(403,'대표 담당자는 방장만 지정할 수 있습니다.');
    memberIn(db,projectId,x.lead_id);
    const tid=id(),pos=one(db,'SELECT COALESCE(MAX(position),-1)+1 n FROM tasks WHERE project_id=? AND parent_id IS ?',projectId,parent?.id||null).n;
    run(db,'INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',tid,projectId,parent?.id||null,m.id,x.lead_id,x.title,x.description,x.priority,x.start_date,x.target_date,x.due_date,x.estimate,x.link,pos,1,now(),now());
    if(existing.length)run(db,'UPDATE roles SET task_id=? WHERE task_id=?',tid,parent.id);
    audit(db,projectId,m.id,'task',tid,'created');
    return {id:tid,warning:parent?.due_date&&x.due_date>parent.due_date?'하위 과제 마감일이 상위 과제보다 늦습니다.':null};
  },b);
  if(suffix==='tasks/dependencies'&&['POST','DELETE'].includes(method)){
    const t=taskOf(db,m,b.task_id),pre=taskOf(db,m,b.predecessor_id);
    if(!canManageTask(m,t))fail(403,'과제를 수정할 권한이 없습니다.');
    if(t.id===pre.id)fail(400,'자기 자신을 선행 과제로 지정할 수 없습니다.');
    tx(db,()=>{
      if(method==='POST'){
        const tasks=all(db,'SELECT id,parent_id FROM tasks WHERE project_id=?',projectId);
        const edges=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',projectId);
        const prerequisites=new Map(tasks.map(task=>[task.id,[]]));
        for(const task of tasks)if(task.parent_id)prerequisites.get(task.parent_id).push(task.id);
        for(const edge of edges)prerequisites.get(edge.task_id).push(edge.predecessor_id);
        const pending=[pre.id],visited=new Set();
        while(pending.length){
          const next=pending.pop();
          if(next===t.id)fail(409,'하위 과제와 선행 과제를 포함해 순환 의존성을 만들 수 없습니다.');
          if(visited.has(next))continue;
          visited.add(next);
          pending.push(...prerequisites.get(next));
        }
        run(db,'INSERT OR IGNORE INTO task_dependencies VALUES (?,?)',t.id,pre.id);
      }else run(db,'DELETE FROM task_dependencies WHERE task_id=? AND predecessor_id=?',t.id,pre.id);
      audit(db,projectId,m.id,'task',t.id,method==='POST'?'dependency_added':'dependency_removed',pre.id);
    });
    return json(res,200,{ok:true});
  }
  const taskMatch=suffix.match(/^tasks\/([^/]+)$/);
  if(taskMatch&&['PATCH','DELETE'].includes(method)){const t=taskOf(db,m,taskMatch[1]);if(!canManageTask(m,t))fail(403,'이 과제를 수정할 권한이 없습니다.');if(b.version!==t.version)fail(409,'과제가 변경되었습니다. 새로고침 후 다시 시도하세요.');if(method==='DELETE'){const descendants=descendantsOf(t.id,id=>all(db,'SELECT id,creator_id FROM tasks WHERE parent_id=?',id));if(descendants.some(child=>!canManageTask(m,child)))fail(403,'다른 사람이 만든 하위 과제가 있어 방장만 삭제할 수 있습니다.');if(descendants.length&&!b.confirm_descendants)fail(409,`하위 과제 ${descendants.length}개와 담당 역할이 함께 삭제됩니다. 확인이 필요합니다.`,{descendantCount:descendants.length});tx(db,()=>{for(const x of [...descendants.reverse().map(child=>child.id),t.id]){run(db,'DELETE FROM comments WHERE task_id=?',x);run(db,'DELETE FROM roles WHERE task_id=?',x);run(db,'DELETE FROM tasks WHERE id=?',x);}audit(db,projectId,m.id,'task',t.id,'deleted');});return json(res,200,{ok:true});}const x=taskFields(b,t);if(x.lead_id!==t.lead_id&&m.role!=='owner')fail(403,'대표 담당자는 방장만 변경할 수 있습니다.');memberIn(db,projectId,x.lead_id);run(db,'UPDATE tasks SET lead_id=?,title=?,description=?,priority=?,start_date=?,target_date=?,due_date=?,estimate=?,link=?,version=version+1,updated_at=? WHERE id=?',x.lead_id,x.title,x.description,x.priority,x.start_date,x.target_date,x.due_date,x.estimate,x.link,now(),t.id);audit(db,projectId,m.id,'task',t.id,x.due_date!==t.due_date?'deadline_changed':'updated',x.due_date!==t.due_date?`${t.due_date||'없음'} → ${x.due_date||'없음'}`:'');const parent=t.parent_id?taskOf(db,m,t.parent_id):null;return json(res,200,{ok:true,warning:parent?.due_date&&x.due_date>parent.due_date?'하위 과제 마감일이 상위 과제보다 늦습니다.':null});}
  if(method==='POST'&&suffix==='tasks/reorder'){const t=taskOf(db,m,b.id);if(!canManageTask(m,t))fail(403,'순서를 바꿀 권한이 없습니다.');const peers=all(db,'SELECT id FROM tasks WHERE project_id=? AND parent_id IS ? ORDER BY position,created_at',projectId,t.parent_id).map(x=>x.id);const target=int(b.position,0,peers.length-1,'위치');peers.splice(peers.indexOf(t.id),1);peers.splice(target,0,t.id);tx(db,()=>{peers.forEach((x,i)=>run(db,'UPDATE tasks SET position=? WHERE id=?',i,x));audit(db,projectId,m.id,'task',t.id,'reordered');});return json(res,200,{ok:true});}
  if(method==='POST'&&suffix==='roles'){owner(m);return mutateOnce(db,res,`role:${m.id}`,b.requestId,201,()=>{const t=taskOf(db,m,b.task_id);if(one(db,'SELECT id FROM tasks WHERE parent_id=? LIMIT 1',t.id))fail(400,'담당 역할은 말단 과제에만 배정할 수 있습니다.');memberIn(db,projectId,b.member_id);const rid=id(),estimate=b.estimate===''||b.estimate==null?null:Number(b.estimate);if(estimate!==null&&(!Number.isFinite(estimate)||estimate<0))fail(400,'예상 시간이 올바르지 않습니다.');run(db,'INSERT INTO roles VALUES (?,?,?,?,?,?,?,?,?)',rid,t.id,b.member_id||null,String(b.description||''),estimate,'todo',1,now(),m.id);audit(db,projectId,m.id,'role',rid,'assigned');audit(db,projectId,m.id,'task',t.id,'role_assigned');if(b.member_id)notify(db,b.member_id,`role:${rid}:assigned`,`새 담당 역할: ${t.title}`);return {id:rid};},b);}
  const roleMatch=suffix.match(/^roles\/([^/]+)$/);
  if(roleMatch&&['PATCH','DELETE'].includes(method)){const r=one(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE r.id=? AND t.project_id=?',roleMatch[1],projectId);if(!r)fail(404,'담당 역할을 찾을 수 없습니다.');if(b.version!==r.version)fail(409,'담당 역할이 변경되었습니다. 새로고침 후 다시 시도하세요.');if(method==='DELETE'){owner(m);run(db,'DELETE FROM roles WHERE id=?',r.id);audit(db,projectId,m.id,'role',r.id,'deleted');audit(db,projectId,m.id,'task',r.task_id,'role_deleted');return json(res,200,{ok:true});}let status=b.status??r.status;if(!['todo','doing','review','done','blocked'].includes(status))fail(400,'상태가 올바르지 않습니다.');if(m.role!=='owner'&&(r.member_id!==m.id||b.member_id!==undefined||b.description!==undefined||b.estimate!==undefined))fail(403,'본인 역할의 상태만 바꿀 수 있습니다.');const memberId=b.member_id===undefined?r.member_id:b.member_id;if(memberId!==r.member_id)owner(m);memberIn(db,projectId,memberId);
    if(status==='done'){
      if(!memberId){
        if(!r.member_id&&b.status==='done'&&r.status!=='done')fail(409,'담당자를 지정한 후 역할을 완료하세요.');
        status='todo';
      }else if(r.status!=='done'||memberId!==r.member_id){
        const tasks=all(db,'SELECT id,parent_id FROM tasks WHERE project_id=?',projectId);
        const roles=all(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',projectId);
        const dependencies=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',projectId);
        if(taskReadiness(tasks,roles,dependencies).get(r.task_id).blocked_by.length)fail(409,'선행 작업을 완료한 후 역할을 완료하세요.');
      }
    }
    const estimate=b.estimate===undefined?r.estimate:(b.estimate===''||b.estimate===null?null:Number(b.estimate));if(estimate!==null&&(!Number.isFinite(estimate)||estimate<0))fail(400,'예상 시간이 올바르지 않습니다.');run(db,'UPDATE roles SET member_id=?,description=?,estimate=?,status=?,version=version+1,updated_at=?,updated_by=? WHERE id=?',memberId,String(b.description??r.description),estimate,status,now(),m.id,r.id);audit(db,projectId,m.id,'role',r.id,memberId!==r.member_id?'assignee_changed':status!==r.status?'status_changed':'updated',memberId!==r.member_id?`${r.member_id||'없음'} → ${memberId||'없음'}`:`${r.status} → ${status}`);audit(db,projectId,m.id,'task',r.task_id,memberId!==r.member_id?'role_assignee_changed':status!==r.status?'role_status_changed':'role_updated',status!==r.status?r.status+' → '+status:'');if(memberId&&memberId!==r.member_id)notify(db,memberId,`role:${r.id}:assigned:${r.version}`,`담당 역할이 배정되었습니다.`);return json(res,200,{ok:true});}
  if(method==='POST'&&suffix==='comments')return mutateOnce(db,res,`comment:${m.id}`,b.requestId,201,()=>{const t=taskOf(db,m,b.task_id),body=required(b.body,'댓글');const cid=id();run(db,'INSERT INTO comments VALUES (?,?,?,?,?)',cid,t.id,m.id,body.slice(0,2000),now());audit(db,projectId,m.id,'task',t.id,'comment_added');return {id:cid};},b);
  if(method==='GET'&&suffix.startsWith('comments/')){taskOf(db,m,suffix.split('/')[1]);return json(res,200,all(db,'SELECT c.*,m.nickname FROM comments c JOIN members m ON m.id=c.member_id WHERE c.task_id=? ORDER BY c.created_at',suffix.split('/')[1]));}
}
