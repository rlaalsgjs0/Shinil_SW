import { all, one, run, notify, now, tx } from './storage.mjs';
import { fail, json } from './http.mjs';
import { addDays } from '../public/shared/availability.js';

import { notificationTypes, notificationType } from '../public/shared/notification-types.js';
import { personalConflicts } from '../public/shared/schedule-insights.js';
import { scheduleData } from './schedules.mjs';

export function generateDueReminders(db,at=new Date()){
  tx(db,()=>{
    for(const {timezone} of all(db,'SELECT DISTINCT timezone FROM projects')){
      const today=at.toLocaleDateString('en-CA',{timeZone:timezone});
      const reminders=all(db,`
        SELECT r.member_id, t.title, t.due_date, 'role:' || r.id || CASE WHEN t.due_date<? THEN ':overdue:' ELSE ':due:' END || t.due_date AS event_key
        FROM roles r
        JOIN tasks t ON t.id=r.task_id
        JOIN projects p ON p.id=t.project_id
        JOIN members m ON m.id=r.member_id AND m.project_id=t.project_id
        WHERE p.timezone=? AND m.active=1 AND r.status<>'done'
          AND t.due_date<=? AND t.due_date IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
            WHERE n.member_id=r.member_id AND n.event_key='role:' || r.id || CASE WHEN t.due_date<? THEN ':overdue:' ELSE ':due:' END || t.due_date
          )
      `,today,timezone,addDays(today,3),today);
      for(const reminder of reminders){
        notify(db,reminder.member_id,reminder.event_key,`${reminder.due_date<today?'마감 초과':'마감 임박'}: ${reminder.title} · ${reminder.due_date}`);
      }
    }
    for(const project of all(db,'SELECT id,timezone FROM projects')){
      const today=at.toLocaleDateString('en-CA',{timeZone:project.timezone});
      const data=scheduleData(db,project.id,{startDate:today,endDate:addDays(today,6)});
      for(const member of all(db,'SELECT id FROM members WHERE project_id=? AND active=1',project.id)){
        for(let day=0;day<7;day++){
          const date=addDays(today,day);
          for(const conflict of personalConflicts(data,member.id,date)){
            const pair=conflict.items.map(item=>item.source+':'+item.id).sort().join(':');
            const key=`conflict:${date}:${pair}`;
            const hm=min=>String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
            notify(db,member.id,key,`일정 충돌: ${date} ${hm(conflict.start)}~${hm(conflict.end)} · ${conflict.items.map(item=>item.title).join(' / ')}`);
          }
        }
      }
    }
  });
}

export function handleActivity({db, res, method, suffix, projectId, m, b, query}){
  if(suffix==='notification-settings'){
    if(method==='PATCH'){
      if(!b||typeof b!=='object'||Array.isArray(b)||Object.entries(b).some(([k,v])=>!Object.hasOwn(notificationTypes,k)||typeof v!=='boolean'))fail(400,'알림 설정이 올바르지 않습니다.');
      tx(db,()=>{for(const [type,enabled] of Object.entries(b))run(db,'INSERT INTO notification_settings VALUES (?,?,?) ON CONFLICT(member_id,type) DO UPDATE SET enabled=excluded.enabled',m.id,type,Number(enabled));});
    }
    if(method==='GET'||method==='PATCH'){
      const settings=Object.fromEntries(Object.keys(notificationTypes).map(type=>[type,true]));
      for(const row of all(db,'SELECT type,enabled FROM notification_settings WHERE member_id=?',m.id))settings[row.type]=!!row.enabled;
      return json(res,200,settings);
    }
  }
  if(method==='GET'&&suffix==='notifications/history'){
    const type=query.get('type')||'all',read=query.get('read')||'all',q=(query.get('q')||'').trim().toLowerCase();
    const offset=Number(query.get('offset')??0),limit=Number(query.get('limit')??20);
    if((type!=='all'&&!Object.hasOwn(notificationTypes,type))||!['all','unread','read'].includes(read)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100||q.length>200)fail(400,'알림 조회 조건이 올바르지 않습니다.');
    const category=`CASE WHEN event_key LIKE 'role:%:overdue:%' THEN 'overdue'
      WHEN event_key LIKE 'role:%:due:%' THEN 'due' WHEN event_key LIKE 'role:%' THEN 'assignment'
      WHEN event_key LIKE 'conflict:%' THEN 'conflict' WHEN event_key LIKE 'meeting:%' OR event_key='demo:meeting' THEN 'meeting'
      WHEN event_key LIKE 'availability:%' THEN 'availability' WHEN event_key LIKE 'ownership:%' THEN 'project' ELSE 'other' END`;
    const where=`member_id=? AND (?='all' OR ${category}=?) AND (?='all' OR (?='read' AND read_at IS NOT NULL) OR (?='unread' AND read_at IS NULL)) AND instr(lower(body),?)>0`;
    const args=[m.id,type,type,read,read,read,q];
    const total=one(db,`SELECT count(*) AS n FROM notifications WHERE ${where}`,...args).n;
    const unread=one(db,'SELECT count(*) AS n FROM notifications WHERE member_id=? AND read_at IS NULL',m.id).n;
    const items=all(db,`SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`,...args,limit,offset).map(n=>({...n,type:notificationType(n.event_key)}));
    return json(res,200,{items,total,unread,offset,limit});
  }
  if(method==='GET'&&suffix==='notifications'){
    return json(res,200,all(db,'SELECT * FROM notifications WHERE member_id=? ORDER BY created_at DESC LIMIT 50',m.id));
  }
  if(method==='POST'&&suffix.startsWith('notifications/')&&suffix.endsWith('/read')){run(db,'UPDATE notifications SET read_at=? WHERE id=? AND member_id=?',now(),suffix.split('/')[1],m.id);return json(res,200,{ok:true});}
  if(method==='GET'&&suffix==='audit')return json(res,200,all(db,'SELECT a.*,m.nickname FROM audit a LEFT JOIN members m ON m.id=a.member_id WHERE a.project_id=? ORDER BY a.created_at DESC LIMIT 100',projectId));
}
