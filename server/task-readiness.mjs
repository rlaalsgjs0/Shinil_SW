import {taskOrder} from './task-graph.mjs';
import {roleDone} from './task-progress.mjs';
export function taskReadiness(tasks,roles,edges){
 const children=new Map(),assigned=new Map(),pred=new Map(),complete=new Set(),result=new Map();
 for(const t of tasks){if(!children.has(t.parent_id))children.set(t.parent_id,[]);children.get(t.parent_id).push(t.id);}
 for(const r of roles){if(!assigned.has(r.task_id))assigned.set(r.task_id,[]);assigned.get(r.task_id).push(r);}
 for(const e of edges){if(!pred.has(e.task_id))pred.set(e.task_id,[]);pred.get(e.task_id).push(e.predecessor_id);}
 // A task becomes complete only once its dependencies and all of its
 // children (or its own assigned roles, for a leaf) are complete.
 let changed=true;
 while(changed){
  changed=false;
  for(const {id} of tasks){
   if(complete.has(id)||!(pred.get(id)??[]).every(p=>complete.has(p)))continue;
   const kids=children.get(id)??[],rs=assigned.get(id)??[];
   if(kids.length?!kids.every(child=>complete.has(child)):!rs.length||!rs.every(roleDone))continue;
   complete.add(id);
   changed=true;
  }
 }
 for(const id of taskOrder(tasks,edges)){
  const predecessors=pred.get(id)??[];
  const blockers=[...new Set(predecessors.flatMap(p=>[...(!complete.has(p)?[p]:[]),...result.get(p).blocked_by]))];
  result.set(id,{depends_on:predecessors,blocked_by:blockers,ready:!complete.has(id)&&blockers.length===0,dependency_state:complete.has(id)?'complete':blockers.length?'waiting':'ready'});
 }
 return result;
}
