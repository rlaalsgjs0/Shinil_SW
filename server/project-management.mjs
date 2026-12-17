import {all,one,run,id,now,audit,tx,mutateOnce} from './storage.mjs';
import {fail,dateOK,json} from './http.mjs';
import {owner} from './auth.mjs';

export const lifecycleStatus=(db,projectId)=>one(db,'SELECT status FROM project_lifecycle WHERE project_id=?',projectId)?.status??'active';
export function managementView(db,projectId){
 return {status:lifecycleStatus(db,projectId),milestones:all(db,'SELECT * FROM project_milestones WHERE project_id=? ORDER BY due_date IS NULL,due_date,created_at,id',projectId)};
}
function fields(body,old={}){
 const title=body.title===undefined?old.title:body.title;
 if(typeof title!=='string'||!title.trim()||title.trim().length>150)fail(400,'마일스톤 제목은 1~150자로 입력하세요.');
 const due=body.due_date===undefined?old.due_date??null:body.due_date||null;
 if(due!==null&&(typeof due!=='string'||!dateOK(due)))fail(400,'목표일이 올바르지 않습니다.');
 const status=body.status===undefined?old.status??'planned':body.status;
 if(!['planned','doing','done'].includes(status))fail(400,'마일스톤 상태가 올바르지 않습니다.');
 return {title:title.trim(),due,status};
}
export function handleProjectManagement({db,res,method,suffix,projectId,m,p,b}){
 if(suffix==='lifecycle'&&method==='PATCH'){
  owner(m);
  if(b.version!==p.version)fail(409,'프로젝트 설정이 변경되었습니다. 다시 불러와 주세요.');
  if(!['active','completed','archived'].includes(b.status))fail(400,'프로젝트 상태가 올바르지 않습니다.');
  if(b.status===lifecycleStatus(db,projectId))return json(res,200,{ok:true,version:p.version});
  tx(db,()=>{
   run(db,'INSERT INTO project_lifecycle VALUES (?,?,?) ON CONFLICT(project_id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at',projectId,b.status,now());
   // Closing or archiving disables new joins; reactivation does not silently reopen invitations.
   run(db,'UPDATE projects SET invite_open=CASE WHEN ?=\'active\' THEN invite_open ELSE 0 END,version=version+1 WHERE id=?',b.status,projectId);
   audit(db,projectId,m.id,'project',projectId,'status_changed',b.status);
  });
  return json(res,200,{ok:true,version:p.version+1});
 }
 if(suffix==='milestones'&&method==='GET')return json(res,200,managementView(db,projectId).milestones);
 if(suffix==='milestones'&&method==='POST'){
  owner(m);
  const x=fields(b);
  return mutateOnce(db,res,'milestone:'+m.id,b.requestId,201,()=>{
   const mid=id(),stamp=now();
   run(db,'INSERT INTO project_milestones(id,project_id,title,due_date,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',mid,projectId,x.title,x.due,x.status,stamp,stamp);
   audit(db,projectId,m.id,'milestone',mid,'created');
   return {id:mid};
  });
 }
 const match=suffix.match(/^milestones\/([^/]+)$/);
 if(match&&['PATCH','DELETE'].includes(method)){
  owner(m);
  const row=one(db,'SELECT * FROM project_milestones WHERE project_id=? AND id=?',projectId,match[1]);
  if(!row)fail(404,'마일스톤을 찾을 수 없습니다.');
  if(b.version!==row.version)fail(409,'마일스톤이 변경되었습니다. 다시 불러와 주세요.');
  if(method==='DELETE'){
   tx(db,()=>{run(db,'DELETE FROM project_milestones WHERE id=? AND project_id=?',row.id,projectId);audit(db,projectId,m.id,'milestone',row.id,'deleted');});
  }else{
   const x=fields(b,row);
   tx(db,()=>{run(db,'UPDATE project_milestones SET title=?,due_date=?,status=?,version=version+1,updated_at=? WHERE id=? AND project_id=?',x.title,x.due,x.status,now(),row.id,projectId);audit(db,projectId,m.id,'milestone',row.id,'updated');});
  }
  return json(res,200,{ok:true});
 }
 return false;
}
