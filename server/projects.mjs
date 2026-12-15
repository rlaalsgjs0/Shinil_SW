import { eraseMembers, eraseInactiveMembers } from '../member-cleanup.mjs';
import { one, run, audit, all } from './storage.mjs';
import { fail, required, dateOK, json } from './http.mjs';
import { owner, secret, hash } from './auth.mjs';

function projectView(db,p,m){return {id:p.id,name:p.name,description:p.description,goal_date:p.goal_date,timezone:p.timezone,invite_open:p.invite_open,version:p.version,availability_request:one(db,'SELECT start_date,end_date FROM availability_requests WHERE project_id=?',p.id)??null,member:{id:m.id,nickname:m.nickname,role:m.role},members:all(db,'SELECT id,nickname,role,active,created_at FROM members WHERE project_id=? AND active=1 ORDER BY created_at',p.id),inactive_member_count:m.role==='owner'?one(db,"SELECT COUNT(*) n FROM members WHERE project_id=? AND active=0 AND role!='owner'",p.id).n:0};}
export function memberIn(db,p,id){if(!id)return null;const m=one(db,'SELECT * FROM members WHERE id=? AND project_id=? AND active=1',id,p);if(!m)fail(400,'유효한 팀원을 선택하세요.');return m;}

export function handleProjects({db, res, method, suffix, projectId, m, p, b}){
  if(method==='GET'&&suffix==='')return json(res,200,projectView(db,p,m));
  if(method==='PATCH'&&suffix===''){owner(m);if(b.version!==p.version)fail(409,'다른 사용자가 설정을 변경했습니다. 새로고침 후 다시 시도하세요.');const name=required(b.name??p.name,'프로젝트 이름');if(b.goal_date&&!dateOK(b.goal_date))fail(400,'종료일이 올바르지 않습니다.');run(db,'UPDATE projects SET name=?,description=?,goal_date=?,invite_open=?,version=version+1 WHERE id=?',name,String(b.description??p.description),b.goal_date===undefined?p.goal_date:(b.goal_date||null),b.invite_open===undefined?p.invite_open:(b.invite_open?1:0),projectId);audit(db,projectId,m.id,'project',projectId,'updated');return json(res,200,{ok:true});}
  if(method==='POST'&&suffix==='invite/rotate'){owner(m);const code=secret();run(db,'UPDATE projects SET invite_hash=?,invite_open=1,version=version+1 WHERE id=?',hash(code),projectId);audit(db,projectId,m.id,'project',projectId,'invite_rotated');return json(res,200,{inviteCode:code});}
  if(method==='POST'&&suffix==='invite/close'){owner(m);run(db,'UPDATE projects SET invite_open=0,version=version+1 WHERE id=?',projectId);audit(db,projectId,m.id,'project',projectId,'invite_closed');return json(res,200,{ok:true});}
  if(method==='POST'&&suffix==='members/cleanup'){
   owner(m);if(b.confirm_permanent!==true)fail(400,'기존 탈퇴·제외 멤버 기록의 영구 삭제를 확인하세요.');
   return json(res,200,eraseInactiveMembers(db,projectId));
  }
  const memberMatch=suffix.match(/^members\/([^/]+)$/);
  if(method==='DELETE'&&memberMatch){
   if(m.id!==memberMatch[1])owner(m);
   const target=one(db,'SELECT * FROM members WHERE id=? AND project_id=?',memberMatch[1],projectId);
   if(!target)fail(404,'멤버를 찾을 수 없습니다.');if(target.role==='owner')fail(400,'방장은 제외할 수 없습니다.');
   if(b.confirm_permanent!==true)fail(400,'계정과 개인 기록의 영구 삭제를 확인하세요.');
   eraseMembers(db,projectId,[target.id]);
   return json(res,200,{ok:true},m.id===target.id?'tt_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0':undefined);
  }
}
