import {all,one,run,id,now,audit,tx,mutateOnce} from './storage.mjs';
import {fail,json} from './http.mjs';
import {taskReadiness} from './task-readiness.mjs';

const statuses=['todo','doing','review','blocked','done'];
const manages=(m,t)=>m.role==='owner'||t.creator_id===m.id;
const assigned=(db,m,t)=>Boolean(one(db,'SELECT 1 FROM roles WHERE task_id=? AND member_id=?',t.id,m.id));
const title=value=>{
 if(typeof value!=='string'||!value.trim()||value.trim().length>150)fail(400,'체크리스트 제목은 1~150자로 입력하세요.');
 return value.trim();
};
export function checklistRows(db,projectId){
 return all(db,'SELECT c.* FROM task_checklists c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=? ORDER BY c.created_at,c.id',projectId);
}
export function handleTaskManagement({db,res,method,suffix,projectId,m,b}){
 const match=suffix.match(/^tasks\/([^/]+)\/(checklist|activity|workflow)(?:\/([^/]+))?$/);
 if(!match)return false;
 const [,tid,resource,itemId]=match;
 const task=one(db,'SELECT * FROM tasks WHERE id=? AND project_id=?',tid,projectId);
 if(!task)fail(404,'과제를 찾을 수 없습니다.');
 const canManage=manages(m,task);
 if(resource==='activity'&&method==='GET'&&!itemId){
  return json(res,200,all(db,`SELECT a.*,m.nickname FROM audit a LEFT JOIN members m ON m.id=a.member_id
   WHERE a.project_id=? AND a.entity='task' AND a.entity_id=? ORDER BY a.created_at DESC,a.rowid DESC LIMIT 100`,projectId,tid));
 }
 if(resource==='workflow'&&method==='PATCH'&&!itemId){
  if(!statuses.includes(b.status))fail(400,'업무 상태가 올바르지 않습니다.');
  const roles=all(db,'SELECT * FROM roles WHERE task_id=? ORDER BY id',tid);
  if(!roles.length||roles.some(r=>!r.member_id)||one(db,'SELECT 1 FROM tasks WHERE parent_id=?',tid))fail(409,'모든 담당 역할을 배정한 말단 과제만 이동할 수 있습니다.');
  if(m.role!=='owner'&&roles.some(r=>r.member_id!==m.id))fail(403,'본인이 맡은 역할만 변경할 수 있습니다.');
  if(!Array.isArray(b.roles)||b.roles.length!==roles.length||new Set(b.roles.map(r=>r?.id)).size!==roles.length||roles.some(r=>!b.roles.some(v=>v?.id===r.id&&v.version===r.version)))fail(409,'담당 역할이 변경되었습니다. 다시 불러와 주세요.');
  const tasks=all(db,'SELECT id,parent_id FROM tasks WHERE project_id=?',projectId);
  const allRoles=all(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',projectId);
  const edges=all(db,'SELECT d.* FROM task_dependencies d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=?',projectId);
  if(taskReadiness(tasks,allRoles,edges).get(tid).blocked_by.length)fail(409,'선행 작업을 완료한 후 이동하세요.');
  tx(db,()=>{
   for(const role of roles)if(role.status!==b.status){
    run(db,'UPDATE roles SET status=?,version=version+1,updated_at=?,updated_by=? WHERE id=?',b.status,now(),m.id,role.id);
    audit(db,projectId,m.id,'role',role.id,'status_changed',role.status+' → '+b.status);
   }
   if(roles.some(r=>r.status!==b.status))audit(db,projectId,m.id,'task',tid,'workflow_changed',b.status);
  });
  return json(res,200,{ok:true});
 }
 if(resource!=='checklist')return false;
 if(method==='GET'&&!itemId)return json(res,200,all(db,'SELECT * FROM task_checklists WHERE task_id=? ORDER BY created_at,id',tid));
 if(method==='POST'&&!itemId){
  if(!canManage)fail(403,'과제 관리자만 체크리스트를 등록할 수 있습니다.');
  const name=title(b.title);
  return mutateOnce(db,res,'checklist:'+m.id+':'+tid,b.requestId,201,()=>{
   const cid=id(),stamp=now();run(db,'INSERT INTO task_checklists(id,task_id,title,created_at,updated_at) VALUES (?,?,?,?,?)',cid,tid,name,stamp,stamp);
   audit(db,projectId,m.id,'task',tid,'checklist_added',name);return {id:cid};
  });
 }
 if(itemId&&['PATCH','DELETE'].includes(method)){
  const row=one(db,'SELECT * FROM task_checklists WHERE id=? AND task_id=?',itemId,tid);
  if(!row)fail(404,'체크리스트 항목을 찾을 수 없습니다.');
  if(!canManage&&(method==='DELETE'||b.title!==undefined||!assigned(db,m,task)))fail(403,'본인에게 배정된 과제의 체크 상태만 변경할 수 있습니다.');
  if(b.version!==row.version)fail(409,'체크리스트가 변경되었습니다. 다시 불러와 주세요.');
  if(method==='DELETE'){
   tx(db,()=>{run(db,'DELETE FROM task_checklists WHERE id=?',row.id);audit(db,projectId,m.id,'task',tid,'checklist_deleted',row.title);});
  }else{
   if(b.checked!==undefined&&typeof b.checked!=='boolean')fail(400,'체크 상태가 올바르지 않습니다.');
   const name=b.title===undefined?row.title:title(b.title),checked=b.checked===undefined?row.checked:Number(b.checked);
   tx(db,()=>{
    run(db,'UPDATE task_checklists SET title=?,checked=?,version=version+1,updated_at=? WHERE id=?',name,checked,now(),row.id);
    audit(db,projectId,m.id,'task',tid,checked!==row.checked?(checked?'checklist_checked':'checklist_unchecked'):'checklist_updated',name);
   });
  }
  return json(res,200,{ok:true});
 }
 return false;
}
