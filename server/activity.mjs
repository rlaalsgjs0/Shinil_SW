import { all, run, notify } from './storage.mjs';
import { json } from './http.mjs';

export function handleActivity({db, res, method, suffix, projectId, m, p}){
  if(method==='GET'&&suffix==='notifications'){const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone});for(const r of all(db,'SELECT r.*,t.title,t.due_date FROM roles r JOIN tasks t ON t.id=r.task_id WHERE r.member_id=? AND t.project_id=? AND t.due_date IS NOT NULL',m.id,projectId)){if(r.status==='done')continue;const days=Math.round((new Date(`${r.due_date}T12:00:00Z`)-new Date(`${today}T12:00:00Z`))/86400000);if(days>=0&&days<=3)notify(db,m.id,`role:${r.id}:due:${r.due_date}`,`마감 임박: ${r.title} · ${r.due_date}`);}const me=all(db,'SELECT * FROM notifications WHERE member_id=? ORDER BY created_at DESC LIMIT 50',m.id);return json(res,200,me);}
  if(method==='POST'&&suffix.startsWith('notifications/')&&suffix.endsWith('/read')){run(db,'UPDATE notifications SET read_at=? WHERE id=? AND member_id=?',now(),suffix.split('/')[1],m.id);return json(res,200,{ok:true});}
  if(method==='GET'&&suffix==='audit')return json(res,200,all(db,'SELECT a.*,m.nickname FROM audit a LEFT JOIN members m ON m.id=a.member_id WHERE a.project_id=? ORDER BY a.created_at DESC LIMIT 100',projectId));
}
