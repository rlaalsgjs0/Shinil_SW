import {transition,summarize} from '../tasks/workflow.mjs';
import {projectOverview} from './overview.mjs';
export function applyProjectEvent(project,event,options={}){
 if(typeof event.id!=='string'||!event.id||!Number.isSafeInteger(event.expectedRevision))throw new Error('Invalid event');
 const revision=project.revision??0, processed=project.processedEvents??[];
 if(processed.includes(event.id))return {project,events:[],overview:projectOverview(project,options)};
 if(event.expectedRevision!==revision)throw new Error('Revision conflict');
 if(event.type!=='task.transition')throw new Error('Unknown event type');
 const before=summarize(project.tasks);
 const tasks=transition(project.tasks,event.taskId,event.status);
 const after=summarize(tasks);
 const next={...project,tasks,revision:revision+1,processedEvents:[...processed,event.id]};
 const events=[];
 if(tasks!==project.tasks){
 events.push({type:'task.changed',taskId:event.taskId,status:event.status});
 for(const id of after.actionable.filter(id=>!before.actionable.includes(id))){
 const task=tasks.find(t=>t.id===id);
 events.push({type:'task.unblocked',taskId:id,recipient:task.assignee??null});
 }
 if(before.progress!==after.progress)events.push({type:'project.progress.changed',progress:after.progress});
 events.push({type:'dashboard.invalidated'});
 }
 return {project:next,events:events.map((e,i)=>({...e,id:event.id+':'+i,revision:next.revision})),overview:projectOverview(next,options)};
}
