import {addDays} from './availability.js';

const distance=(from,to)=>Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);
export function projectDay(project,at=new Date()){
 return at.toLocaleDateString('en-CA',{timeZone:project.timezone||'Asia/Seoul'});
}
export function analysisSummary(bundle){
 const parents=new Set(bundle.tasks.filter(t=>t.parent_id).map(t=>t.parent_id));
 const leaves=bundle.tasks.filter(t=>!parents.has(t.id));
 return {progress:bundle.progress,total:leaves.length,completed:leaves.filter(t=>t.dependency_state==='complete').length};
}
export function projectAnalysis(bundle,project,today,history=[],days=30){
 const byId=new Map(bundle.tasks.map(t=>[t.id,t]));
 const parents=new Set(bundle.tasks.filter(t=>t.parent_id).map(t=>t.parent_id));
 const active=new Set(project.members.filter(m=>m.active).map(m=>m.id));
 const rolesByTask=new Map();
 for(const r of bundle.roles){if(!rolesByTask.has(r.task_id))rolesByTask.set(r.task_id,[]);rolesByTask.get(r.task_id).push(r);}
 const summary=analysisSummary(bundle),counts={overdue:0,soon:0,blocked:0,unassigned:0,noDeadline:0};
 const risks=[],openTasks=new Map();
 for(const task of bundle.tasks){
  if(parents.has(task.id)||task.dependency_state==='complete')continue;
  // A parent's earlier deadline also constrains its unfinished child.
  let due=task.due_date||null,source=due?task.id:null,ancestor=task.parent_id;
  const seen=new Set([task.id]);
  while(ancestor&&!seen.has(ancestor)){
   seen.add(ancestor);const parent=byId.get(ancestor);if(!parent)break;
   if(parent.due_date&&(!due||parent.due_date<due)){due=parent.due_date;source=parent.id;}
   ancestor=parent.parent_id;
  }
  const remaining=due?distance(today,due):null;
  const reasons=[];
  if(remaining===null)reasons.push('noDeadline');
  else if(remaining<0)reasons.push('overdue');
  else if(remaining<=3)reasons.push('soon');
  const roles=rolesByTask.get(task.id)||[];
  if(task.blocked_by?.length||roles.some(r=>r.status==='blocked'))reasons.push('blocked');
  if(!roles.length||roles.some(r=>!active.has(r.member_id)))reasons.push('unassigned');
  for(const reason of reasons)counts[reason]++;
  const item={id:task.id,title:task.title,priority:task.priority,progress:task.progress,days:remaining,due_date:due,deadline_source:source,blocked_by:(task.blocked_by||[]).map(id=>({id,title:byId.get(id)?.title||'과제'})),reasons};
  openTasks.set(task.id,item);
  if(reasons.length)risks.push(item);
 }
 const order=x=>x.reasons.includes('overdue')?0:x.reasons.includes('blocked')&&x.reasons.includes('soon')?1:x.reasons.includes('soon')?2:x.reasons.includes('blocked')?3:x.reasons.includes('unassigned')?4:5;
 risks.sort((a,b)=>order(a)-order(b)||(a.days??Infinity)-(b.days??Infinity)||(b.priority==='high')-(a.priority==='high')||a.id.localeCompare(b.id));
 const workload=project.members.filter(m=>m.active).map(member=>{
  const assigned=bundle.roles.filter(r=>r.member_id===member.id);
  const open=assigned.filter(r=>r.status!=='done'&&openTasks.has(r.task_id));
  const taskIds=[...new Set(open.map(r=>r.task_id))];
  const urgent=taskIds.filter(id=>openTasks.get(id).days!==null&&openTasks.get(id).days<=3);
  return {id:member.id,nickname:member.nickname,total:assigned.length,open:open.length,
   completed:assigned.filter(r=>r.status==='done').length,
   hours:open.reduce((n,r)=>n+(r.estimate??0),0),unknown:open.filter(r=>r.estimate==null).length,
   urgent:urgent.length,overdue:urgent.filter(id=>openTasks.get(id).days<0).length};
 }).sort((a,b)=>b.overdue-a.overdue||b.urgent-a.urgent||b.open-a.open||a.id.localeCompare(b.id));
 const start=addDays(today,1-days);
 const trend=history.filter(x=>x.date>=start&&x.date<today).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>({date:x.date,progress:x.progress,total:x.total,completed:x.completed}));
 trend.push({date:today,...summary});
 const last=trend.slice(0,-1).filter(x=>x.progress!==null).at(0);
 return {today,days,summary,counts,risks,workload,trend,change:last&&summary.progress!==null?summary.progress-last.progress:null,baseline:last?.date??null};
}
