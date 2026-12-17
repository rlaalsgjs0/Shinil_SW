import {all,one,run,id,now,audit,tx,mutateOnce} from './storage.mjs';
import {fail,json} from './http.mjs';

const responseStatuses=['pending','accepted','tentative','declined'];
const agendaStatuses=['pending','discussed','decided'];

export function collaborationView(db,meeting,m){
 const responses=all(db,`SELECT a.member_id,m.nickname,COALESCE(r.status,'pending') status,
  COALESCE(r.version,0) version,r.updated_at
  FROM meeting_attendees a JOIN members m ON m.id=a.member_id
  LEFT JOIN meeting_responses r ON r.meeting_id=a.meeting_id AND r.member_id=a.member_id
  WHERE a.meeting_id=? AND m.active=1 ORDER BY m.created_at,m.id`,meeting.id);
 return {meeting_version:meeting.version,can_respond:meeting.status==='confirmed'&&responses.some(r=>r.member_id===m.id),
  responses,agenda_items:all(db,`SELECT a.*,t.title task_title FROM meeting_agenda_items a
   LEFT JOIN tasks t ON t.id=a.task_id WHERE a.meeting_id=? ORDER BY a.created_at,a.id`,meeting.id)};
}

function agendaFields(db,projectId,b,old={}){
 const title=b.title??old.title,status=b.status??old.status??'pending',decision=b.decision??old.decision??'';
 const taskId=b.task_id===undefined?old.task_id??null:b.task_id||null;
 if(typeof title!=='string'||!title.trim()||title.trim().length>150)fail(400,'안건 제목은 1~150자로 입력하세요.');
 if(!agendaStatuses.includes(status)||typeof decision!=='string'||decision.length>6000)fail(400,'안건 상태 또는 결정 내용이 올바르지 않습니다.');
 if(status==='decided'&&!decision.trim())fail(400,'결정 완료 시 결정 내용을 입력하세요.');
 if(taskId!==null&&(typeof taskId!=='string'||!one(db,'SELECT 1 FROM tasks WHERE id=? AND project_id=?',taskId,projectId)))fail(404,'이 프로젝트의 과제를 찾을 수 없습니다.');
 return {title:title.trim(),status,decision,taskId};
}
function linkDecision(db,meeting,m,taskId){
 if(taskId&&run(db,'INSERT OR IGNORE INTO meeting_followups VALUES (?,?)',meeting.id,taskId).changes)
  audit(db,meeting.project_id,m.id,'meeting',meeting.id,'followup_linked',taskId);
}

export function handleMeetingCollaboration({db,res,method,suffix,projectId,m,b}){
 const match=suffix.match(/^meetings\/([^/]+)\/(response|agenda-items)(?:\/([^/]+))?$/);
 if(!match)return false;
 const [,meetingId,resource,itemId]=match;
 const meeting=one(db,'SELECT * FROM meetings WHERE id=? AND project_id=?',meetingId,projectId);
 if(!meeting)fail(404,'회의를 찾을 수 없습니다.');
 const attendee=!!one(db,'SELECT 1 FROM meeting_attendees WHERE meeting_id=? AND member_id=?',meetingId,m.id);
 if(resource==='response'&&method==='PATCH'&&!itemId){
  if(meeting.status!=='confirmed'||!attendee)fail(403,'해당 회의 참석 대상자만 응답할 수 있습니다.');
  if(!responseStatuses.includes(b.status))fail(400,'참석 응답이 올바르지 않습니다.');
  if(b.meeting_version!==meeting.version)fail(409,'회의 정보가 변경되었습니다. 최신 내용을 확인하세요.');
  return json(res,200,tx(db,()=>{
   const old=one(db,'SELECT status,version FROM meeting_responses WHERE meeting_id=? AND member_id=?',meetingId,m.id);
   if(b.version!==(old?.version??0))fail(409,'참석 응답이 변경되었습니다.');
   if(b.status===(old?.status??'pending'))return {status:b.status,version:old?.version??0};
   const version=(old?.version??0)+1;
   run(db,`INSERT INTO meeting_responses VALUES (?,?,?,?,?)
    ON CONFLICT(meeting_id,member_id) DO UPDATE SET status=excluded.status,version=excluded.version,updated_at=excluded.updated_at`,meetingId,m.id,b.status,version,now());
   audit(db,projectId,m.id,'meeting',meetingId,'response_changed',b.status);
   return {status:b.status,version};
  }));
 }
 if(resource!=='agenda-items')return false;
 if(meeting.status!=='confirmed'||!(m.role==='owner'||attendee))fail(403,'방장 또는 참석자만 안건을 편집할 수 있습니다.');
 if(method==='POST'&&!itemId){
  return mutateOnce(db,res,`meeting-agenda:${m.id}:${meetingId}`,b.requestId,201,()=>{
   const fields=agendaFields(db,projectId,b),aid=id(),stamp=now();
   run(db,'INSERT INTO meeting_agenda_items VALUES (?,?,?,?,?,?,?,?,?)',aid,meetingId,fields.title,fields.status,fields.decision,fields.taskId,1,stamp,stamp);
   linkDecision(db,meeting,m,fields.taskId);
   audit(db,projectId,m.id,'meeting',meetingId,'agenda_added',aid);
   return {id:aid,version:1};
  });
 }
 if(itemId&&['PATCH','DELETE'].includes(method)){
  return json(res,200,tx(db,()=>{
   const old=one(db,'SELECT * FROM meeting_agenda_items WHERE id=? AND meeting_id=?',itemId,meetingId);
   if(!old)fail(404,'안건을 찾을 수 없습니다.');
   if(b.version!==old.version)fail(409,'안건이 변경되었습니다. 최신 내용을 확인하세요.');
   if(method==='DELETE'){
    run(db,'DELETE FROM meeting_agenda_items WHERE id=?',itemId);
    audit(db,projectId,m.id,'meeting',meetingId,'agenda_deleted',itemId);
    return {ok:true};
   }
   const fields=agendaFields(db,projectId,b,old);
   run(db,'UPDATE meeting_agenda_items SET title=?,status=?,decision=?,task_id=?,version=version+1,updated_at=? WHERE id=?',fields.title,fields.status,fields.decision,fields.taskId,now(),itemId);
   linkDecision(db,meeting,m,fields.taskId);
   audit(db,projectId,m.id,'meeting',meetingId,'agenda_updated',itemId);
   return {id:itemId,version:old.version+1};
  }));
 }
 return false;
}
