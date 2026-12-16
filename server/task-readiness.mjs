import {taskOrder} from './task-graph.mjs';
export function taskReadiness(tasks,roles,edges){
 const children=new Map(),assigned=new Map(),pred=new Map(),complete=new Map(),result=new Map();
 for(const t of tasks){if(!children.has(t.parent_id))children.set(t.parent_id,[]);children.get(t.parent_id).push(t.id);}
 for(const r of roles){if(!assigned.has(r.task_id))assigned.set(r.task_id,[]);assigned.get(r.task_id).push(r);}
 for(const e of edges){if(!pred.has(e.task_id))pred.set(e.task_id,[]);pred.get(e.task_id).push(e.predecessor_id);}
 function done(id){
  if(complete.has(id))return complete.get(id);
  const kids=children.get(id)??[],rs=assigned.get(id)??[];
  const value=kids.length?kids.every(done):rs.length>0&&rs.every(r=>r.member_id&&r.status==='done');
  complete.set(id,value);return value;
 }
 for(const id of taskOrder(tasks,edges)){
  const predecessors=pred.get(id)??[];
  const blockers=[...new Set(predecessors.flatMap(p=>[...(!done(p)?[p]:[]),...result.get(p).blocked_by]))];
  result.set(id,{depends_on:predecessors,blocked_by:blockers,ready:!done(id)&&blockers.length===0,dependency_state:done(id)?'complete':blockers.length?'waiting':'ready'});
 }
 return result;
}
