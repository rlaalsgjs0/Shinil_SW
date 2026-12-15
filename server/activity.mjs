import { all, run, notify, now, tx } from './storage.mjs';
import { json } from './http.mjs';
import { addDays } from '../public/shared/availability.js';

export function generateDueReminders(db,at=new Date()){
  tx(db,()=>{
    for(const {timezone} of all(db,'SELECT DISTINCT timezone FROM projects')){
      const today=at.toLocaleDateString('en-CA',{timeZone:timezone});
      const reminders=all(db,`
        SELECT r.member_id, t.title, t.due_date, 'role:' || r.id || ':due:' || t.due_date AS event_key
        FROM roles r
        JOIN tasks t ON t.id=r.task_id
        JOIN projects p ON p.id=t.project_id
        JOIN members m ON m.id=r.member_id AND m.project_id=t.project_id
        WHERE p.timezone=? AND m.active=1 AND r.status<>'done'
          AND t.due_date BETWEEN ? AND ?
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
            WHERE n.member_id=r.member_id AND n.event_key='role:' || r.id || ':due:' || t.due_date
          )
      `,timezone,today,addDays(today,3));
      for(const reminder of reminders){
        notify(db,reminder.member_id,reminder.event_key,`마감 임박: ${reminder.title} · ${reminder.due_date}`);
      }
    }
  });
}

export function handleActivity({db, res, method, suffix, projectId, m}){
  if(method==='GET'&&suffix==='notifications'){
    return json(res,200,all(db,'SELECT * FROM notifications WHERE member_id=? ORDER BY created_at DESC LIMIT 50',m.id));
  }
  if(method==='POST'&&suffix.startsWith('notifications/')&&suffix.endsWith('/read')){run(db,'UPDATE notifications SET read_at=? WHERE id=? AND member_id=?',now(),suffix.split('/')[1],m.id);return json(res,200,{ok:true});}
  if(method==='GET'&&suffix==='audit')return json(res,200,all(db,'SELECT a.*,m.nickname FROM audit a LEFT JOIN members m ON m.id=a.member_id WHERE a.project_id=? ORDER BY a.created_at DESC LIMIT 100',projectId));
}
