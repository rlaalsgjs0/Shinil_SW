import {collaborationView} from './meeting-collaboration.mjs';
import {all,one,run,id,now,audit,tx,mutateOnce} from './storage.mjs';
import {fail,required,dateOK,json} from './http.mjs';
import {taskStatus} from './task-progress.mjs';
import {taskReadiness} from './task-readiness.mjs';

function textField(value,label,limit){
 if(typeof value!=='string'||value.length>limit)fail(400,`${label}은(는) ${limit}자 이내로 입력하세요.`);
 return value;
}

export function handleMeetingRecords({db,res,method,suffix,projectId,m,b}){
 const match=suffix.match(/^meetings\/([^/]+)\/(record|follow-ups)$/);
 if(!match)return false;
 const [,meetingId,resource]=match;
 const meeting=one(db,'SELECT * FROM meetings WHERE id=? AND project_id=?',meetingId,projectId);
 if(!meeting)fail(404,'회의를 찾을 수 없습니다.');
 const attendee=Boolean(one(db,'SELECT 1 FROM meeting_attendees WHERE meeting_id=? AND member_id=?',meetingId,m.id));
 const canEdit=meeting.status==='confirmed'&&(m.role==='owner'||attendee);

 if(resource==='record'&&method==='GET'){
  const notes=one(db,'SELECT minutes,decisions,version,updated_at FROM meeting_notes WHERE meeting_id=?',meetingId)
   ??{minutes:'',decisions:'',version:0,updated_at:null};
  const tasks=all(db,'SELECT id,title,due_date,parent_id FROM tasks WHERE project_id=? ORDER BY position,created_at',projectId);
  const linked=new Set(all(db,'SELECT task_id FROM meeting_followups WHERE meeting_id=?',meetingId).map(row=>row.task_id));
  const roles=all(db,'SELECT r.task_id,r.member_id,r.status FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',projectId);
  const parents=new Set(tasks.map(t=>t.parent_id));
  const edges=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',projectId);
  const readiness=taskReadiness(tasks,roles,edges);
  return json(res,200,{notes,can_edit:canEdit,collaboration:collaborationView(db,meeting,m),
   followups:tasks.filter(t=>linked.has(t.id)).map(t=>({id:t.id,title:t.title,due_date:t.due_date,status:parents.has(t.id)?null:taskStatus(roles.filter(r=>r.task_id===t.id),readiness.get(t.id))})),
   available_tasks:canEdit?tasks.filter(t=>!linked.has(t.id)).map(({id,title})=>({id,title})):[]});
 }
 if(!canEdit)fail(403,'방장 또는 해당 회의 참석자만 회의 결과를 수정할 수 있습니다. 취소된 회의는 읽기 전용입니다.');
 if(resource==='record'&&method==='PATCH'){
  const minutes=textField(b.minutes,'회의록',12000),decisions=textField(b.decisions,'결정 사항',6000);
  const notes=tx(db,()=>{
   const old=one(db,'SELECT version FROM meeting_notes WHERE meeting_id=?',meetingId);
   if(b.version!==(old?.version??0))fail(409,'회의록이 변경되었습니다. 최신 내용을 확인한 후 다시 저장하세요.');
   const version=(old?.version??0)+1,updatedAt=now();
   run(db,`INSERT INTO meeting_notes(meeting_id,minutes,decisions,version,updated_at,updated_by) VALUES (?,?,?,?,?,?)
    ON CONFLICT(meeting_id) DO UPDATE SET minutes=excluded.minutes,decisions=excluded.decisions,version=excluded.version,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
    meetingId,minutes,decisions,version,updatedAt,m.id);
   audit(db,projectId,m.id,'meeting',meetingId,'record_updated');
   return {minutes,decisions,version,updated_at:updatedAt};
  });
  return json(res,200,notes);
 }
 if(resource==='follow-ups'&&method==='POST'){
  return mutateOnce(db,res,`meeting-followup:${m.id}:${meetingId}`,b.requestId,201,()=>{
   let taskId=b.task_id;
   if(taskId!==undefined){
    if(typeof taskId!=='string'||!one(db,'SELECT id FROM tasks WHERE id=? AND project_id=?',taskId,projectId))fail(404,'이 프로젝트의 과제를 찾을 수 없습니다.');
   }else{
    const title=textField(required(b.title,'과제 제목'),'과제 제목',150);
    const due=b.due_date||null;
    if(due&&!dateOK(due))fail(400,'마감일이 올바르지 않습니다.');
    taskId=id();
    const position=one(db,'SELECT COALESCE(MAX(position),-1)+1 AS n FROM tasks WHERE project_id=? AND parent_id IS NULL',projectId).n;
    const timestamp=now();
    run(db,`INSERT INTO tasks(id,project_id,creator_id,title,due_date,position,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?)`,taskId,projectId,m.id,title,due,position,timestamp,timestamp);
    audit(db,projectId,m.id,'task',taskId,'created');
   }
   const result=run(db,'INSERT OR IGNORE INTO meeting_followups VALUES (?,?)',meetingId,taskId);
   if(result.changes)audit(db,projectId,m.id,'meeting',meetingId,'followup_linked',taskId);
   return {task_id:taskId};
  });
 }
 if(resource==='follow-ups'&&method==='DELETE'){
  if(typeof b.task_id!=='string')fail(400,'과제를 선택하세요.');
  tx(db,()=>{
   const result=run(db,'DELETE FROM meeting_followups WHERE meeting_id=? AND task_id=?',meetingId,b.task_id);
   if(result.changes){
    run(db,'UPDATE meeting_agenda_items SET task_id=NULL,version=version+1,updated_at=? WHERE meeting_id=? AND task_id=?',now(),meetingId,b.task_id);
    audit(db,projectId,m.id,'meeting',meetingId,'followup_unlinked',b.task_id);
   }
  });
  return json(res,200,{ok:true});
 }
 return false;
}
