import {all} from './storage.mjs';
import {fail,dateOK,int,json} from './http.mjs';
import {searchKinds,projectSearchRows,matchSearchRows} from '../public/shared/project-search.js';

export function handleSearch({db,res,method,suffix,projectId,m,query}){
 if(method!=='GET'||suffix!=='search')return false;
 const q=(query.get('q')||'').trim(),type=query.get('type')||'',from=query.get('from')||'',to=query.get('to')||'';
 const offset=int(query.get('offset')??0,0,100000,'검색 위치'),limit=int(query.get('limit')??25,1,50,'검색 개수');
 if(q.length>150||q.split(/\s+/).length>12)fail(400,'검색어는 150자, 12개 단어 이내로 입력하세요.');
 if(type&&!Object.hasOwn(searchKinds,type))fail(400,'검색 유형이 올바르지 않습니다.');
 if((from&&!dateOK(from))||(to&&!dateOK(to))||(from&&to&&from>to))fail(400,'검색 날짜 범위가 올바르지 않습니다.');
 if(!q)return json(res,200,{results:[],total:0,offset,limit});
 const want=(...types)=>!type||types.includes(type);
 // Every query is scoped before rows reach the matcher. Private schedules are
 // never loaded for other members, even when their titles are shared.
 const data={
  tasks:want('task','checklist','comment')?all(db,'SELECT id,title,description,due_date FROM tasks WHERE project_id=?',projectId):[],
  checklists:want('checklist')?all(db,'SELECT c.* FROM task_checklists c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?',projectId):[],
  comments:want('comment')?all(db,'SELECT c.id,c.task_id,c.body,c.created_at FROM comments c JOIN tasks t ON t.id=c.task_id WHERE t.project_id=?',projectId):[],
  meetings:want('meeting','record')?all(db,'SELECT id,title,agenda,start_at FROM meetings WHERE project_id=?',projectId):[],
  records:want('record')?all(db,'SELECT n.meeting_id,n.minutes,n.decisions,n.updated_at FROM meeting_notes n JOIN meetings m ON m.id=n.meeting_id WHERE m.project_id=?',projectId):[],
  schedules:want('schedule')?all(db,'SELECT id,member_id,title,date,kind FROM schedules WHERE project_id=? AND member_id=?',projectId,m.id):[],
  members:want('member')?all(db,'SELECT id,nickname,role,active,created_at FROM members WHERE project_id=? AND active=1',projectId):[],
  milestones:want('milestone')?all(db,'SELECT id,title,due_date FROM project_milestones WHERE project_id=?',projectId):[]
 };
 return json(res,200,matchSearchRows(projectSearchRows(data,m.id),{q,type,from,to,offset,limit}));
}
