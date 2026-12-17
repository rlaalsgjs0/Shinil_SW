import {all,run,tx} from './storage.mjs';
import {int,json} from './http.mjs';
import {taskBundle} from './tasks.mjs';
import {progress} from './task-progress.mjs';
import {taskReadiness} from './task-readiness.mjs';
import {analysisSummary,projectAnalysis,projectDay} from '../public/shared/project-analysis.js';
import {addDays} from '../public/shared/availability.js';

// Aggregate-only, last observed value per local calendar day; never reconstruct past dates.
export function captureProgressHistory(db,at=new Date()){
 tx(db,()=>{
  for(const p of all(db,'SELECT id,timezone FROM projects')){
   const tasks=all(db,'SELECT id,parent_id FROM tasks WHERE project_id=?',p.id);
   const roles=all(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',p.id);
   const edges=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',p.id);
   const ready=taskReadiness(tasks,roles,edges);
   const summary=analysisSummary({tasks:tasks.map(t=>({...t,...ready.get(t.id)})),progress:progress(tasks,roles,null,ready)});
   run(db,`INSERT INTO project_progress_history VALUES (?,?,?,?,?)
    ON CONFLICT(project_id,date) DO UPDATE SET progress=excluded.progress,total=excluded.total,completed=excluded.completed
    WHERE progress IS NOT excluded.progress OR total<>excluded.total OR completed<>excluded.completed`,p.id,projectDay(p,at),summary.progress,summary.total,summary.completed);
  }
 });
}
export function handleProjectAnalysis({db,res,method,suffix,projectId,m,p,query}){
 if(method!=='GET'||suffix!=='analytics')return;
 const days=int(query.get('days')??30,7,90,'조회 기간');
 const today=projectDay(p),history=all(db,'SELECT date,progress,total,completed FROM project_progress_history WHERE project_id=? AND date>=? AND date<? ORDER BY date',projectId,addDays(today,1-days),today);
 const members=all(db,'SELECT id,nickname,active FROM members WHERE project_id=?',projectId);
 return json(res,200,projectAnalysis(taskBundle(db,m),{...p,members},today,history,days));
}
