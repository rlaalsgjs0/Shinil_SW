// Independent implementation of documented kanban dependency behavior.
const states=['ready','doing','review','done'];
export function validateTasks(tasks){
 const map=new Map();
 for(const t of tasks){if(typeof t.id!=='string'||map.has(t.id)||!states.includes(t.status)||!Array.isArray(t.dependsOn))throw new Error('Invalid task');map.set(t.id,t);}
 const visiting=new Set(),visited=new Set();
 function visit(id){if(visiting.has(id))throw new Error('Circular dependency');if(visited.has(id))return;const t=map.get(id);if(!t)throw new Error('Unknown dependency');visiting.add(id);for(const d of t.dependsOn)visit(d);visiting.delete(id);visited.add(id);}
 for(const id of map.keys())visit(id);
 return map;
}
export function blockers(tasks,id){const map=validateTasks(tasks),t=map.get(id);if(!t)throw new Error('Unknown task');return [...new Set(t.dependsOn)].filter(d=>map.get(d).status!=='done');}
export function transition(tasks,id,status){
 const map=validateTasks(tasks),t=map.get(id);if(!t||!states.includes(status))throw new Error('Invalid transition');
 if(status===t.status)return tasks;
 if(Math.abs(states.indexOf(status)-states.indexOf(t.status))!==1)throw new Error('Invalid transition');
 if(status!=='ready'&&blockers(tasks,id).length)throw new Error('Blocked task');
 if(t.status==='done'&&tasks.some(x=>x.dependsOn.includes(id)&&x.status!=='ready'))throw new Error('Active dependent task');
 return tasks.map(x=>x.id===id?{...x,status}:x);
}
export function summarize(tasks){validateTasks(tasks);const done=tasks.filter(t=>t.status==='done').length;return {total:tasks.length,done,progress:tasks.length?done/tasks.length:0,actionable:tasks.filter(t=>t.status==='ready'&&!blockers(tasks,t.id).length).map(t=>t.id)};}
