import {summarize,validateTasks,blockers} from '../tasks/workflow.mjs';
import {recommendMeetings} from '../scheduling/recommend.mjs';
import {placeWidgets} from '../dashboard/geometry.mjs';
export function projectOverview(project,{window,meeting,columns=6}={}){
 const {members,tasks}=project;
 validateTasks(tasks);
 const ids=new Set();
 for(const m of members){if(typeof m.id!=='string'||ids.has(m.id))throw new Error('Invalid member');ids.add(m.id);}
 for(const t of tasks){if(t.assignee!=null&&!ids.has(t.assignee))throw new Error('Unknown assignee');}
 const progress=summarize(tasks);
 const workload=members.map(m=>{const assigned=tasks.filter(t=>t.assignee===m.id);return {id:m.id,total:assigned.length,done:assigned.filter(t=>t.status==='done').length,active:assigned.filter(t=>['doing','review'].includes(t.status)).length,blocked:assigned.filter(t=>t.status==='ready'&&blockers(tasks,t.id).length>0).length};});
 const recommendations=window&&meeting?recommendMeetings(members,window,meeting):[];
 const widgets=placeWidgets(project.widgets??[{id:'progress',w:Math.min(2,columns),h:2},{id:'workload',w:Math.min(4,columns),h:2},{id:'meetings',w:columns,h:2}],columns);
 return {progress,workload,recommendations,widgets,unassigned:tasks.filter(t=>t.assignee==null&&t.status!=='done').map(t=>t.id)};
}
