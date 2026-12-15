import { openDb } from '../db.mjs';
import { addDays, weekday } from '../public/shared/availability.js';
import { hash, secret, sessionCookieAttributes } from './auth.mjs';
import { fail, json } from './http.mjs';
import { id, now, notify, run, tx } from './storage.mjs';

const lifetime=60*60*1000;
const capacity=32;

function seed(db,token){
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});
 let nextWeekday=addDays(today,1);
 while([0,6].includes(weekday(nextWeekday)))nextWeekday=addDays(nextWeekday,1);
 const timestamp=now(),projectId=id();
 const members=['김하늘','이서윤','박도현','정민서'].map((name,index)=>({
  id:id(),name,role:index===0?'owner':'member',
 }));
 const [owner,designer,developer,researcher]=members;
 tx(db,()=>{
  run(db,`INSERT INTO projects(id,name,description,goal_date,invite_hash,invite_open,created_at)
   VALUES (?,?,?,?,?,0,?)`,projectId,'캠퍼스 길찾기 개선','신입생이 강의실을 쉽게 찾을 수 있도록 캠퍼스 안내 화면을 개선하는 시연 프로젝트입니다.',addDays(today,14),hash(secret()),timestamp);
  run(db,'INSERT INTO availability_requests(project_id,start_date,end_date) VALUES (?,?,?)',
   projectId,nextWeekday,addDays(nextWeekday,4));
  for(const member of members){
   run(db,`INSERT INTO members(id,project_id,nickname,role,recovery_hash,created_at)
    VALUES (?,?,?,?,?,?)`,member.id,projectId,member.name,member.role,hash(secret()),timestamp);
   run(db,`INSERT INTO availability_confirmations(id,member_id,start_date,end_date,created_at)
    VALUES (?,?,?,?,?)`,id(),member.id,today,addDays(today,13),timestamp);
  }
  run(db,'INSERT INTO sessions(token_hash,member_id,expires_at) VALUES (?,?,?)',
   hash(token),owner.id,new Date(Date.now()+lifetime).toISOString());
  const blocks=[
   [owner,540,600,'자료 정리'],[designer,600,660,'디자인 수업'],
   [developer,690,750,'개발 실습'],[researcher,780,840,'학생 인터뷰'],
  ];
  for(const [member,from,to,title] of blocks){
   run(db,`INSERT INTO schedules(id,project_id,member_id,kind,day,start_min,end_min,status,title,share_title,created_at)
    VALUES (?,?,?,'weekly',?,?,?,'unavailable',?,1,?)`,
   id(),projectId,member.id,weekday(nextWeekday),from,to,title,timestamp);
  }
  const tasks=[
   ['신입생 인터뷰',researcher,'done',1,'인터뷰 답변을 정리해 불편한 지점을 찾습니다.'],
   ['층별 안내 화면 설계',designer,'doing',3,'층별 지도와 강의실 카드의 시안을 만듭니다.'],
   ['강의실 검색 구현',developer,'todo',6,'건물과 강의실 이름으로 검색할 수 있게 합니다.'],
   ['중간 발표 자료 정리',owner,'review',2,'중간 발표에 쓸 화면과 조사 결과를 정리합니다.'],
  ];
  for(const [position,[title,member,status,days,description]] of tasks.entries()){
   const taskId=id();
   run(db,`INSERT INTO tasks(id,project_id,creator_id,lead_id,title,description,due_date,position,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`,taskId,projectId,owner.id,member.id,title,description,addDays(today,days),position,timestamp,timestamp);
   run(db,`INSERT INTO roles(id,task_id,member_id,description,status,updated_at,updated_by)
    VALUES (?,?,?,?,?,?,?)`,id(),taskId,member.id,description,status,timestamp,owner.id);
  }
  const meetingId=id();
  run(db,`INSERT INTO meetings(id,project_id,title,agenda,start_at,end_at,created_by,updated_at)
   VALUES (?,?,?,?,?,?,?,?)`,meetingId,projectId,'프로토타입 중간 점검','인터뷰 결과와 강의실 검색 시안을 함께 검토합니다.',
   `${nextWeekday}T15:00:00`,`${nextWeekday}T15:30:00`,owner.id,timestamp);
  for(const member of members)run(db,'INSERT INTO meeting_attendees(meeting_id,member_id) VALUES (?,?)',meetingId,member.id);
  notify(db,owner.id,'demo:meeting','회의 확정: 프로토타입 중간 점검');
 });
}

export function createDemoSessions(){
 const sessions=new Map();
 function remove(token){
  sessions.get(token)?.db.close();
  sessions.delete(token);
 }
 function read(req){
  const token=/(?:^|; *)tt_demo=([A-Za-z0-9_-]+)(?:;|$)/.exec(req.headers.cookie||'')?.[1];
  const session=sessions.get(token);
  if(session&&session.expires>Date.now())return {token,db:session.db};
  if(session)remove(token);
  return null;
 }
 function start(req,res,rate,reset){
  for(const [key,session] of sessions)if(session.expires<=Date.now())remove(key);
  const previous=read(req);
  if(previous&&!reset)return json(res,200,{ok:true});
  rate(req,'demo-start',12);
  if(!previous&&sessions.size>=capacity)fail(503,'현재 시연 이용자가 많습니다. 잠시 후 다시 시도해 주세요.');
  const token=secret(),db=openDb(':memory:');
  try{seed(db,token);}
  catch(error){db.close();throw error;}
  if(previous)remove(previous.token);
  sessions.set(token,{db,expires:Date.now()+lifetime});
  return json(res,200,{ok:true},`tt_demo=${token}; ${sessionCookieAttributes('/demo')}; Max-Age=${lifetime/1000}`);
 }
 return {read,start,close(){for(const token of sessions.keys())remove(token);}};
}
