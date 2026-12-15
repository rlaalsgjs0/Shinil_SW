import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { randomBytes, randomUUID, createHash, createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isIP } from 'node:net';
import { openDb } from './db.mjs';
import { eraseMembers, eraseInactiveMembers } from './member-cleanup.mjs';
import { addDays, progress, recommend, slotState, windowState, taskStatus } from './logic.mjs';

const id=()=>randomUUID(), now=()=>new Date().toISOString(), secret=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(status,message,extra={})=>{throw Object.assign(new Error(message),{status,extra});};
const required=(value,name)=>{if(!String(value??'').trim())fail(400,`${name}을(를) 입력하세요.`);return String(value).trim();};
const dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(`${s}T12:00:00Z`))&&new Date(`${s}T12:00:00Z`).toISOString().slice(0,10)===s;
const int=(n,min,max,name)=>{n=Number(n);if(!Number.isInteger(n)||n<min||n>max)fail(400,`${name} 값이 올바르지 않습니다.`);return n;};
const json=(res,status,data,cookie)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...(cookie?{'set-cookie':cookie}:{})});res.end(JSON.stringify(data));};
const all=(db,sql,...args)=>db.prepare(sql).all(...args);
const one=(db,sql,...args)=>db.prepare(sql).get(...args);
const run=(db,sql,...args)=>db.prepare(sql).run(...args);
const audit=(db,p,m,e,eid,action,detail='')=>run(db,'INSERT INTO audit VALUES (?,?,?,?,?,?,?,?)',id(),p,m,e,eid,action,detail,now());
const notify=(db,m,key,body)=>run(db,'INSERT OR IGNORE INTO notifications VALUES (?,?,?,?,?,NULL)',id(),m,key,body,now());
const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};

function mutateOnce(db, res, scope, key, status, mutate) {
  if (key != null && (typeof key !== 'string' || key.length > 128)) {
    fail(400,'요청 ID가 올바르지 않습니다.');
  }
  const result=tx(db,()=>{
    const previous=key&&one(db,'SELECT response,status FROM idempotency WHERE scope=? AND key=?',scope,key);
    if(previous)return {status:previous.status,data:JSON.parse(previous.response)};
    const data=mutate();
    if(key)run(db,'INSERT INTO idempotency VALUES (?,?,?,NULL,?)',scope,key,JSON.stringify(data),status);
    return {status,data};
  });
  return json(res,result.status,result.data);
}

const requestWindow=600_000;
function createRateLimiter(trustedProxyIp) {
  const attempts=new Map();
  let cleanupAt=0;
  return (req,purpose,limit)=>{
    const peer=req.socket.remoteAddress?.replace(/^::ffff:/,'');
    const forwarded=req.headers['x-teamtime-client-ip'];
    const address=trustedProxyIp&&peer===trustedProxyIp&&typeof forwarded==='string'&&isIP(forwarded)
      ? forwarded.replace(/^::ffff:/,'') : peer;
    const time=Date.now(),key=`${address}:${purpose}`;
    if(time>=cleanupAt){
      for(const [bucket,times] of attempts){
        if(times.at(-1)<=time-requestWindow)attempts.delete(bucket);
      }
      cleanupAt=time+60_000;
    }
    if(!attempts.has(key)&&attempts.size>=20_000)fail(429,'시도가 너무 많습니다. 잠시 후 다시 시도하세요.');
    const recent=(attempts.get(key)||[]).filter(at=>at>time-requestWindow);
    if(recent.length>=limit)fail(429,'시도가 너무 많습니다. 잠시 후 다시 시도하세요.');
    recent.push(time);
    attempts.set(key,recent);
  };
}

function invitedProject(db, value) {
  const code=required(value,'초대 코드');
  const project=one(db,'SELECT id,name FROM projects WHERE invite_open=1 AND invite_hash=?',hash(code));
  if(!project)fail(404,'초대 코드가 유효하지 않거나 참여가 중단되었습니다.');
  return project;
}
function session(db,req){const token=/tt_session=([^;]+)/.exec(req.headers.cookie||'')?.[1];if(!token)return null;const s=one(db,`SELECT m.*,p.name project_name,p.timezone FROM sessions s JOIN members m ON m.id=s.member_id JOIN projects p ON p.id=m.project_id WHERE s.token_hash=? AND s.expires_at>? AND m.active=1`,hash(token),now());return s||null;}
function needMember(db,req,projectId){const m=session(db,req);if(!m)fail(401,'로그인이 필요합니다.');if(projectId&&m.project_id!==projectId)fail(403,'이 프로젝트에 접근할 수 없습니다.');return m;}
function owner(m){if(m.role!=='owner')fail(403,'방장 권한이 필요합니다.');}
function sessionCookie(token, expiresAt) {
  const maxAge=Math.max(0,Math.ceil((Date.parse(expiresAt)-Date.now())/1000));
  return `tt_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.COOKIE_SECURE==='1'?'; Secure':''}`;
}
function issueSession(db,memberId,token=secret()){
  const expiresAt=new Date(Date.now()+180*86400_000).toISOString();
  run(db,'INSERT INTO sessions VALUES (?,?,?)',hash(token),memberId,expiresAt);
  return sessionCookie(token,expiresAt);
}

// Reconstruct a response from the client's random retry key without storing bearer credentials.
function creationSecrets(key, projectId) {
  const derive=purpose=>key
    ? createHmac('sha256',key).update(`teamtime/project/${projectId}/${purpose}`).digest('base64url')
    : secret();
  return {inviteCode:derive('invite'),recoveryCode:derive('recovery'),token:derive('session')};
}

const uuidV4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function accessOnce(db,purpose,body,code,nickname,mutate){
  const key=body.requestId;
  if(key!=null&&(typeof key!=='string'||!uuidV4.test(key)))fail(400,'접속 요청 ID가 올바르지 않습니다.');
  const keyHash=key?hash(`${purpose}:${key}`):null;
  const payloadHash=key?hash(JSON.stringify([code,nickname])):null;
  return tx(db,()=>{
    const time=Date.now();
    const previous=keyHash&&one(db,'SELECT * FROM access_requests WHERE key_hash=?',keyHash);
    const randomRecovery=key?null:secret();
    const derive=(memberId,kind)=>key
      ? createHmac('sha256',key).update(JSON.stringify(['teamtime/access',purpose,memberId,code,kind])).digest('base64url')
      : kind==='recovery'?randomRecovery:secret();
    if(previous){
      if(previous.payload_hash!==payloadHash)fail(409,'이미 사용한 접속 요청 ID입니다.');
      if(previous.retry_until<=time)fail(409,'다시 접속할 수 있는 시간이 지났습니다.');
      const recoveryCode=derive(previous.member_id,'recovery'),token=derive(previous.member_id,'session');
      const current=one(db,`
        SELECT m.project_id,m.recovery_hash,s.expires_at FROM members m
        JOIN sessions s ON s.member_id=m.id AND s.token_hash=?
        WHERE m.id=? AND m.active=1 AND s.expires_at>?
      `,hash(token),previous.member_id,now());
      if(!current||current.recovery_hash!==hash(recoveryCode))fail(409,'이 접속 요청은 더 이상 유효하지 않습니다.');
      return {data:{projectId:current.project_id,recoveryCode},cookie:sessionCookie(token,current.expires_at)};
    }
    const member=mutate(memberId=>hash(derive(memberId,'recovery')));
    const recoveryCode=derive(member.id,'recovery'),token=derive(member.id,'session');
    const cookie=issueSession(db,member.id,token);
    if(keyHash){
      run(db,'DELETE FROM access_requests WHERE retry_until<=?',time);
      run(db,'INSERT INTO access_requests VALUES (?,?,?,?)',keyHash,payloadHash,member.id,time+requestWindow);
    }
    return {data:{projectId:member.project_id,recoveryCode},cookie};
  });
}
function createProject(db,req,body,rate) {
  const {requestId:key}=body;
  if(key!=null&&(typeof key!=='string'||!uuidV4.test(key))){
    fail(400,'프로젝트 생성 요청 ID가 올바르지 않습니다.');
  }
  const name=required(body.name,'프로젝트 이름'),nickname=required(body.nickname,'닉네임');
  if(body.goal_date&&!dateOK(body.goal_date))fail(400,'목표 종료일이 올바르지 않습니다.');
  const description=String(body.description||''),goalDate=body.goal_date||null;
  const keyHash=key?hash(key):null,payloadHash=hash(JSON.stringify([name,nickname,description,goalDate]));
  return tx(db,()=>{
    const previous=keyHash&&one(db,'SELECT * FROM project_requests WHERE key_hash=?',keyHash);
    if(previous){
      if(previous.payload_hash!==payloadHash)fail(409,'이미 사용한 요청 ID입니다.');
      const projectId=previous.project_id;
      const {inviteCode,recoveryCode,token}=creationSecrets(key,projectId);
      const current=one(db,`
        SELECT s.expires_at,m.recovery_hash,p.invite_hash,p.invite_open
        FROM sessions s JOIN members m ON m.id=s.member_id JOIN projects p ON p.id=m.project_id
        WHERE s.token_hash=? AND m.id=? AND m.active=1 AND m.role='owner' AND p.id=? AND s.expires_at>?
      `,hash(token),previous.member_id,projectId,now());
      if(previous.retry_until<=Date.now()||!current||!current.invite_open||
         current.invite_hash!==hash(inviteCode)||current.recovery_hash!==hash(recoveryCode)){
        fail(409,'이미 생성된 프로젝트입니다. 기존 계정으로 접속하세요.');
      }
      return {data:{projectId,inviteCode,recoveryCode},cookie:sessionCookie(token,current.expires_at)};
    }
    rate(req,'create',8);
    const projectId=id(),memberId=id();
    const {inviteCode,recoveryCode,token}=creationSecrets(key,projectId);
    run(db,'INSERT INTO projects VALUES (?,?,?,?,?,?,?,?,?)',projectId,name,description,goalDate,'Asia/Seoul',hash(inviteCode),1,1,now());
    run(db,'INSERT INTO members VALUES (?,?,?,?,?,?,?)',memberId,projectId,nickname,'owner',hash(recoveryCode),1,now());
    audit(db,projectId,memberId,'project',projectId,'created');
    const cookie=issueSession(db,memberId,token);
    if(keyHash)run(db,'INSERT INTO project_requests VALUES (?,?,?,?,?)',keyHash,projectId,memberId,payloadHash,Date.now()+requestWindow);
    return {data:{projectId,inviteCode,recoveryCode},cookie};
  });
}
function projectView(db,p,m){return {id:p.id,name:p.name,description:p.description,goal_date:p.goal_date,timezone:p.timezone,invite_open:p.invite_open,version:p.version,member:{id:m.id,nickname:m.nickname,role:m.role},members:all(db,'SELECT id,nickname,role,active,created_at FROM members WHERE project_id=? AND active=1 ORDER BY created_at',p.id),inactive_member_count:m.role==='owner'?one(db,"SELECT COUNT(*) n FROM members WHERE project_id=? AND active=0 AND role!='owner'",p.id).n:0};}
function scheduleData(db,p){const meetings=all(db,"SELECT * FROM meetings WHERE project_id=? AND status='confirmed'",p).map(x=>({...x,attendees:all(db,'SELECT member_id FROM meeting_attendees WHERE meeting_id=?',x.id).map(a=>a.member_id)}));return {schedules:all(db,'SELECT * FROM schedules WHERE project_id=?',p),exceptions:all(db,'SELECT e.* FROM date_exceptions e JOIN members m ON m.id=e.member_id WHERE m.project_id=?',p),confirmations:all(db,'SELECT c.* FROM availability_confirmations c JOIN members m ON m.id=c.member_id WHERE m.project_id=?',p),meetings};}
function taskBundle(db,p){const tasks=all(db,'SELECT * FROM tasks WHERE project_id=? ORDER BY position,created_at',p),roles=all(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE t.project_id=?',p);return {tasks:tasks.map(t=>{const rs=roles.filter(r=>r.task_id===t.id);const hasChildren=tasks.some(x=>x.parent_id===t.id);return {...t,status:hasChildren?null:taskStatus(rs),progress:progress(tasks,roles,t.id)??(hasChildren?null:(rs.length?rs.filter(r=>r.status==='done').length/rs.length:0))};}),roles,progress:progress(tasks,roles)};}
function taskOf(db,m,taskId){const t=one(db,'SELECT * FROM tasks WHERE id=? AND project_id=?',taskId,m.project_id);if(!t)fail(404,'과제를 찾을 수 없습니다.');return t;}
function depth(db,parent){let n=0,p=parent;while(p){n++;p=one(db,'SELECT parent_id FROM tasks WHERE id=?',p)?.parent_id;if(n>3)break;}return n;}
function taskFields(body,t={}){const x={title:required(body.title??t.title,'제목'),description:String(body.description??t.description??'').slice(0,4000),priority:body.priority??t.priority??'normal',start_date:body.start_date??t.start_date??null,target_date:body.target_date??t.target_date??null,due_date:body.due_date??t.due_date??null,estimate:body.estimate===''?null:(body.estimate??t.estimate??null),link:String(body.link??t.link??'').slice(0,1000),lead_id:body.lead_id===undefined?(t.lead_id??null):(body.lead_id||null)};if(!['low','normal','high'].includes(x.priority))fail(400,'우선순위가 올바르지 않습니다.');for(const k of ['start_date','target_date','due_date']){if(x[k]==='')x[k]=null;if(x[k]&&!dateOK(x[k]))fail(400,'날짜가 올바르지 않습니다.');}if(x.target_date&&x.due_date&&x.target_date>x.due_date)fail(400,'목표 완료일은 최종 마감일보다 늦을 수 없습니다.');if(x.estimate!==null&&(Number(x.estimate)<0||!Number.isFinite(Number(x.estimate))))fail(400,'예상 시간이 올바르지 않습니다.');if(x.link&&!/^https?:\/\//.test(x.link))fail(400,'참고 링크는 http 또는 https로 시작해야 합니다.');return x;}
function memberIn(db,p,id){if(!id)return null;const m=one(db,'SELECT * FROM members WHERE id=? AND project_id=? AND active=1',id,p);if(!m)fail(400,'유효한 팀원을 선택하세요.');return m;}
function validateSchedule(b){const kind=b.kind;if(!['weekly','date','sleep','avoid'].includes(kind))fail(400,'일정 종류가 올바르지 않습니다.');const start=int(b.start_min,0,1439,'시작 시간'),end=int(b.end_min,1,2880,'종료 시간');if(end<=start||end-start>1440)fail(400,'종료 시간은 시작 시간 이후여야 합니다.');const day=kind==='date'?null:int(b.day,0,6,'요일');const date=kind==='date'?required(b.date,'날짜'):null;if(date&&!dateOK(date))fail(400,'날짜가 올바르지 않습니다.');const status=kind==='sleep'?'unavailable':kind==='avoid'?'avoid':b.status;if(!['available','unavailable','avoid'].includes(status))fail(400,'시간 상태가 올바르지 않습니다.');return {kind,start,end,day,date,status,title:String(b.title||'').slice(0,100),color:/^#[0-9a-fA-F]{6}$/.test(b.color||'')?b.color:'#64748b',share:b.share_title?1:0};}
function validateScheduleList(b){
 if(b.kind==='date'||b.days===undefined)return [validateSchedule(b)];
 if(!Array.isArray(b.days)||!b.days.length||b.days.length>7)fail(400,'반복할 요일을 한 개 이상 선택하세요.');
 const days=[...new Set(b.days.map(day=>{if(day===null||typeof day==='boolean'||day==='')fail(400,'요일 값이 올바르지 않습니다.');return int(day,0,6,'요일')}))];
 return days.map(day=>validateSchedule({...b,day}));
}
function insertSchedule(db,projectId,memberId,s,preserveWeekly=false){
 const sid=id();
 if(s.kind==='date'&&!preserveWeekly)run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',memberId,s.date);
 run(db,'INSERT INTO schedules VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',sid,projectId,memberId,s.kind,s.day,s.date,s.start,s.end,s.status,s.title,s.color,s.share,1,now());
 audit(db,projectId,memberId,'schedule',sid,'created');return sid;
}
function options(b){const startDate=b.startDate||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),endDate=b.endDate||addDays(startDate,6);if(!dateOK(startDate)||!dateOK(endDate)||endDate<startDate||endDate>addDays(startDate,60))fail(400,'조회 기간은 1~61일로 설정하세요.');const duration=int(b.duration??60,30,480,'회의 길이');if(duration%30)fail(400,'회의 길이는 30분 단위로 설정하세요.');const from=int(b.from??540,0,1410,'시작 시각'),to=int(b.to??1320,30,1440,'종료 시각');if(from>=to)fail(400,'검색 시간 범위가 올바르지 않습니다.');const topN=int(b.topN??5,1,20,'추천 개수');if(!['all','max'].includes(b.mode||'all'))fail(400,'추천 모드가 올바르지 않습니다.');return {startDate,endDate,duration,from,to,topN,weekends:!!b.weekends,includeAvoid:!!b.includeAvoid,mode:b.mode||'all',upcoming:b.upcoming===true,required:b.required||[],overlap:!!b.overlap};}
function projectLocalTime(){
 const date=new Date(),format={timeZone:'Asia/Seoul'};
 return `${date.toLocaleDateString('en-CA',format)}T${date.toLocaleTimeString('en-GB',format)}`;
}
function recommendation(db,m,b){const selected=[...new Set(b.selected||[])],o=options(b);if(!selected.length)fail(400,'추천 대상 팀원을 선택하세요.');selected.forEach(x=>memberIn(db,m.project_id,x));o.required=[...new Set(o.required)];if(o.required.some(x=>!selected.includes(x)))fail(400,'필수 참석자는 추천 대상에 포함되어야 합니다.');const data=scheduleData(db,m.project_id),items=recommend(data,selected,{...o,notBefore:o.upcoming?projectLocalTime():''}),unknownMembers=[];if(!items.length){for(const memberId of selected){let found=false;for(let date=o.startDate;date<=o.endDate&&!found;date=addDays(date,1)){const weekday=new Date(`${date}T12:00:00Z`).getUTCDay();if(!o.weekends&&(weekday===0||weekday===6))continue;for(let n=o.from;n+30<=o.to;n+=30){if(slotState(data,memberId,date,n,n+30)==='unknown'){found=true;break}}}if(found)unknownMembers.push(memberId)}}return {options:o,items,unknownMembers};}
function meetingCheck(db,m,b,excludeId=null){const selected=[...new Set(b.selected||[])],o=options(b);if(o.upcoming&&`${b.date}T${b.start}:00`<projectLocalTime())fail(409,'이미 지난 시간이에요. 회의 시간을 다시 추천받으세요.');if(!dateOK(b.date)||b.date<o.startDate||b.date>o.endDate)fail(400,'회의 날짜가 조회 기간 밖입니다.');if(!o.weekends&&[0,6].includes(new Date(`${b.date}T12:00:00Z`).getUTCDay()))fail(400,'주말 제외 조건과 맞지 않습니다.');const start=Number(b.start?.split(':')[0])*60+Number(b.start?.split(':')[1]),end=Number(b.end?.split(':')[0])*60+Number(b.end?.split(':')[1]);if(!Number.isInteger(start)||start%30||end-start!==o.duration||start<o.from||end>o.to)fail(400,'회의 시간이 추천 조건과 맞지 않습니다.');selected.forEach(x=>memberIn(db,m.project_id,x));if(o.required.some(x=>!selected.includes(x)))fail(400,'필수 참석자가 추천 대상에 없습니다.');const data=scheduleData(db,m.project_id);if(excludeId)data.meetings=data.meetings.filter(x=>x.id!==excludeId);const states=selected.map(x=>({id:x,...windowState(data,x,b.date,start,o.duration,o.includeAvoid)})),attending=states.filter(x=>x.status==='available').map(x=>x.id);if(!attending.length||o.required.some(x=>!attending.includes(x))||(o.mode==='all'&&attending.length!==selected.length))fail(409,'현재 일정과 충돌합니다. 추천 결과를 다시 확인하세요.');const attendees=[...new Set(b.attendees||attending)];if(!attendees.length||attendees.some(x=>!attending.includes(x)))fail(409,'선택한 참석자의 일정이 변경되었습니다.');if(o.required.some(x=>!attendees.includes(x)))fail(400,'필수 참석자를 회의에 포함하세요.');return {attendees};}
const meetingEnd=(date,time)=>time==='24:00'?`${addDays(date,1)}T00:00:00`:`${date}T${time}:00`;
export function createApp(db=openDb(),{trustedProxyIp=process.env.TRUSTED_PROXY_IP}={}){
  const rate=createRateLimiter(trustedProxyIp);
  return http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;
      if(method==='GET'&&path==='/healthz'){
        try{
          one(db,'SELECT id FROM projects LIMIT 1');
          return json(res,200,{ok:true});
        }catch{
          return json(res,503,{ok:false});
        }
      }
      if(path.startsWith('/api/')&&method!=='GET'){const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)fail(403,'요청 출처를 확인할 수 없습니다.');}
      let b={};if(method!=='GET'&&method!=='HEAD'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1_000_000)fail(413,'요청이 너무 큽니다.');}if(raw)try{b=JSON.parse(raw);}catch{fail(400,'요청 형식이 올바르지 않습니다.');}}
      const match=(pattern)=>path.match(pattern);
      if(method==='GET'&&path==='/api/me'){const m=session(db,req);return json(res,200,m?{id:m.id,project_id:m.project_id,nickname:m.nickname,role:m.role,project_name:m.project_name}:null);}
      if(method==='POST'&&path==='/api/projects'){
        const {data,cookie}=createProject(db,req,b,rate);
        return json(res,201,data,cookie);
      }
      if(method==='POST'&&path==='/api/invite/preview'){
        rate(req,'invite-preview',12);
        const project=invitedProject(db,b.code);
        return json(res,200,{name:project.name,alreadyMember:session(db,req)?.project_id===project.id});
      }
      if(method==='POST'&&path==='/api/join'){
        rate(req,'join',12);
        const nick=required(b.nickname,'닉네임'),code=required(b.code,'초대 코드');
        const result=accessOnce(db,'join',b,code,nick,recoveryHash=>{
          const p=invitedProject(db,code);
          if(one(db,'SELECT id FROM members WHERE project_id=? AND nickname=?',p.id,nick)){
            fail(409,'이미 사용 중인 닉네임입니다. 기존 사용자는 복구 코드로 접속하세요.');
          }
          const m=id();
          run(db,'INSERT INTO members VALUES (?,?,?,?,?,?,?)',m,p.id,nick,'member',recoveryHash(m),1,now());
          audit(db,p.id,m,'member',m,'joined');
          return {id:m,project_id:p.id};
        });
        return json(res,201,result.data,result.cookie);
      }
      if(method==='POST'&&path==='/api/recover'){
        rate(req,'recover',8);
        const code=required(b.code,'복구 코드');
        const result=accessOnce(db,'recover',b,code,null,recoveryHash=>{
          const member=one(db,'SELECT id,project_id FROM members WHERE active=1 AND recovery_hash=?',hash(code));
          if(!member)fail(404,'복구 코드를 확인할 수 없습니다.');
          run(db,'UPDATE members SET recovery_hash=? WHERE id=?',recoveryHash(member.id),member.id);
          run(db,'DELETE FROM sessions WHERE member_id=?',member.id);
          audit(db,member.project_id,member.id,'member',member.id,'recovered');
          return member;
        });
        return json(res,200,result.data,result.cookie);
      }
      if(method==='POST'&&path==='/api/logout'){const token=/tt_session=([^;]+)/.exec(req.headers.cookie||'')?.[1];if(token)run(db,'DELETE FROM sessions WHERE token_hash=?',hash(token));return json(res,200,{ok:true},'tt_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');}
      const pMatch=match(/^\/api\/projects\/([^/]+)(?:\/(.*))?$/);if(!pMatch){if(path.startsWith('/api/'))fail(404,'요청을 찾을 수 없습니다.');const file=path==='/'?'index.html':path.slice(1);if(!['index.html','app.js','calendar.js','config.js','style.css'].includes(file))fail(404,'파일을 찾을 수 없습니다.');const data=readFileSync(resolve('public',file));res.writeHead(200,{'content-type':{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'}[extname(file)],'cache-control':'no-cache'});return res.end(data);}
      const projectId=pMatch[1],suffix=pMatch[2]||'',m=needMember(db,req,projectId),p=one(db,'SELECT * FROM projects WHERE id=?',projectId);if(!p)fail(404,'프로젝트를 찾을 수 없습니다.');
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
      if(method==='GET'&&suffix==='schedules'){const data=scheduleData(db,projectId);data.schedules=data.schedules.map(s=>s.member_id===m.id||s.share_title?s:{...s,title:''});return json(res,200,data);}
      if(method==='POST'&&suffix==='schedules'){
       return mutateOnce(db,res,`schedule:${m.id}`,b.requestId,201,()=>{
        const ids=validateScheduleList(b).map(s=>insertSchedule(db,projectId,m.id,s,b.preserve_weekly===true));
        return {id:ids[0],ids};
       });
      }
      if(method==='POST'&&suffix==='schedules/bulk-delete'){
       return mutateOnce(db,res,`schedule-delete:${m.id}`,b.requestId,200,()=>{
        if(!Array.isArray(b.items)||!b.items.length||b.items.length>1000)fail(400,'삭제할 일정을 1~1000개 선택하세요.');
        const ids=new Set();
        // Validate every row before deleting anything, including the versions
        // captured when the user selected the schedules.
        for(const item of b.items){
         if(!item||typeof item.id!=='string'||!Number.isInteger(item.version)||ids.has(item.id))fail(400,'선택한 일정 정보가 올바르지 않습니다.');
         ids.add(item.id);
         const s=one(db,'SELECT * FROM schedules WHERE id=? AND project_id=?',item.id,projectId);
         if(!s)fail(409,'선택한 일정이 삭제되었거나 변경되었습니다. 목록을 확인하고 다시 선택하세요.');
         if(s.member_id!==m.id)fail(403,'본인 일정만 삭제할 수 있습니다.');
         if(s.version!==item.version)fail(409,'선택한 일정이 변경되었습니다. 목록을 확인하고 다시 선택하세요.');
        }
        for(const sid of ids){run(db,'DELETE FROM schedules WHERE id=?',sid);audit(db,projectId,m.id,'schedule',sid,'deleted');}
        return {deleted:ids.size};
       });
      }
      const scheduleMatch=suffix.match(/^schedules\/([^/]+)$/);
      if(scheduleMatch&&['PATCH','DELETE'].includes(method)){
       const s=one(db,'SELECT * FROM schedules WHERE id=? AND project_id=?',scheduleMatch[1],projectId);if(!s)fail(404,'일정을 찾을 수 없습니다.');if(s.member_id!==m.id)fail(403,'본인 일정만 수정할 수 있습니다.');
       if(method==='DELETE'){
        if(b.version!==s.version)fail(409,'일정이 변경되었습니다. 새로고침 후 다시 시도하세요.');
        run(db,'DELETE FROM schedules WHERE id=?',s.id);
        audit(db,projectId,m.id,'schedule',s.id,'deleted');
        return json(res,200,{ok:true});
       }
       return mutateOnce(db,res,`schedule-edit:${m.id}:${s.id}`,b.requestId,200,()=>{
        const current=one(db,'SELECT * FROM schedules WHERE id=? AND project_id=?',s.id,projectId);
        if(!current||b.version!==current.version)fail(409,'일정이 변경되었습니다. 새로고침 후 다시 시도하세요.');
        const schedules=validateScheduleList({...current,...b});
        const index=Math.max(0,schedules.findIndex(x=>x.day===current.day)),x=schedules[index];
        const dateOverlay=current.kind==='date'&&!one(db,'SELECT 1 FROM date_exceptions WHERE member_id=? AND date=?',m.id,current.date);
        if(x.kind==='date'&&b.preserve_weekly!==true&&!dateOverlay)run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,x.date);
        run(db,'UPDATE schedules SET kind=?,day=?,date=?,start_min=?,end_min=?,status=?,title=?,color=?,share_title=?,version=version+1 WHERE id=?',x.kind,x.day,x.date,x.start,x.end,x.status,x.title,x.color,x.share,s.id);
        audit(db,projectId,m.id,'schedule',s.id,'updated');
        const ids=[s.id,...schedules.filter((_,i)=>i!==index).map(x=>insertSchedule(db,projectId,m.id,x))];
        return {ok:true,ids};
       });
      }
      if(method==='POST'&&suffix==='exceptions'){if(!dateOK(b.date))fail(400,'날짜가 올바르지 않습니다.');run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,b.date);return json(res,200,{ok:true});}
      if(method==='POST'&&suffix==='schedules/copy-week'){if(!dateOK(b.targetStart))fail(400,'대상 주 시작일이 올바르지 않습니다.');const target=b.targetStart,source=addDays(target,-7);if(new Date(`${target}T12:00:00Z`).getUTCDay()!==1)fail(400,'월요일을 선택하세요.');let count=0;tx(db,()=>{for(let i=0;i<7;i++){const from=addDays(source,i),to=addDays(target,i),rows=all(db,"SELECT * FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,from);run(db,"DELETE FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,to);run(db,'DELETE FROM date_exceptions WHERE member_id=? AND date=?',m.id,to);if(one(db,'SELECT 1 FROM date_exceptions WHERE member_id=? AND date=?',m.id,from))run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,to);for(const s of rows){run(db,'INSERT INTO schedules VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id(),projectId,m.id,'date',null,to,s.start_min,s.end_min,s.status,s.title,s.color,s.share_title,1,now());count++;}}audit(db,projectId,m.id,'schedule',m.id,'week_copied',`${source} → ${target}`);});return json(res,200,{count});}
      if(method==='DELETE'&&suffix.startsWith('exceptions/')){run(db,'DELETE FROM date_exceptions WHERE member_id=? AND date=?',m.id,suffix.split('/')[1]);run(db,"DELETE FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,suffix.split('/')[1]);return json(res,200,{ok:true});}
      if(method==='POST'&&suffix==='confirmations'){
        const {start_date:start,end_date:end}=b;
        if(!dateOK(start)||!dateOK(end)||start>end||end>addDays(start,90))fail(400,'확인 기간을 1~91일로 입력하세요.');
        const existing=one(db,'SELECT id FROM availability_confirmations WHERE member_id=? AND start_date<=? AND end_date>=?',m.id,start,end);
        if(existing)return json(res,200,{id:existing.id});
        const cid=id();
        run(db,'INSERT INTO availability_confirmations VALUES (?,?,?,?,?)',cid,m.id,start,end,now());
        return json(res,201,{id:cid});
      }
      if(method==='POST'&&suffix==='availability/remind'){
        owner(m);
        const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone});
        const daysUntilSunday=(7-new Date(`${today}T12:00:00Z`).getUTCDay())%7;
        const sunday=addDays(today,daysUntilSunday);
        const confirmations=scheduleData(db,projectId).confirmations;
        const targets=all(db,'SELECT id FROM members WHERE project_id=? AND active=1 AND id<>?',projectId,m.id)
          .filter(({id})=>Array.from({length:daysUntilSunday+1},(_,i)=>addDays(today,i))
            .some(date=>!confirmations.some(c=>c.member_id===id&&c.start_date<=date&&c.end_date>=date)));
        const count=tx(db,()=>targets.reduce((total,{id})=>total+Number(
          notify(db,id,`availability:${sunday}`,'방장이 이번 주 가능 시간 제출을 요청했어요. 내 시간표에서 제출해 주세요.').changes),0));
        return json(res,200,{count});
      }
      if(method==='GET'&&suffix==='tasks')return json(res,200,taskBundle(db,projectId));
      if(method==='POST'&&suffix==='tasks')return mutateOnce(db,res,`task:${m.id}`,b.requestId,201,()=>{
        const parent=b.parent_id?taskOf(db,m,b.parent_id):null;
        if(parent&&m.role!=='owner'&&parent.creator_id!==m.id)fail(403,'다른 사람이 만든 과제의 구조는 변경할 수 없습니다.');
        if(parent&&depth(db,parent.id)>=3)fail(400,'화면에서는 최대 3단계까지 지원합니다.');
        const existing=parent?all(db,'SELECT * FROM roles WHERE task_id=?',parent.id):[];
        if(existing.length&&!b.move_roles)fail(409,'상위 과제의 담당 역할을 새 하위 과제로 이동할지 확인하세요.',{needsRoleMove:true});
        const x=taskFields(b);
        if(m.role!=='owner'&&x.lead_id)fail(403,'대표 담당자는 방장만 지정할 수 있습니다.');
        memberIn(db,projectId,x.lead_id);
        const tid=id(),pos=one(db,'SELECT COALESCE(MAX(position),-1)+1 n FROM tasks WHERE project_id=? AND parent_id IS ?',projectId,parent?.id||null).n;
        run(db,'INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',tid,projectId,parent?.id||null,m.id,x.lead_id,x.title,x.description,x.priority,x.start_date,x.target_date,x.due_date,x.estimate,x.link,pos,1,now(),now());
        if(existing.length)run(db,'UPDATE roles SET task_id=? WHERE task_id=?',tid,parent.id);
        audit(db,projectId,m.id,'task',tid,'created');
        return {id:tid,warning:parent?.due_date&&x.due_date>parent.due_date?'하위 과제 마감일이 상위 과제보다 늦습니다.':null};
      });
      const taskMatch=suffix.match(/^tasks\/([^/]+)$/);
      if(taskMatch&&['PATCH','DELETE'].includes(method)){const t=taskOf(db,m,taskMatch[1]);if(m.role!=='owner'&&t.creator_id!==m.id)fail(403,'이 과제를 수정할 권한이 없습니다.');if(b.version!==t.version)fail(409,'과제가 변경되었습니다. 새로고침 후 다시 시도하세요.');if(method==='DELETE'){const descendants=[];const walk=x=>{for(const y of all(db,'SELECT id FROM tasks WHERE parent_id=?',x)){descendants.push(y.id);walk(y.id);}};walk(t.id);if(m.role!=='owner'&&descendants.some(x=>one(db,'SELECT creator_id FROM tasks WHERE id=?',x)?.creator_id!==m.id))fail(403,'다른 사람이 만든 하위 과제가 있어 방장만 삭제할 수 있습니다.');if(descendants.length&&!b.confirm_descendants)fail(409,`하위 과제 ${descendants.length}개와 담당 역할이 함께 삭제됩니다. 확인이 필요합니다.`,{descendantCount:descendants.length});tx(db,()=>{for(const x of [...descendants.reverse(),t.id]){run(db,'DELETE FROM comments WHERE task_id=?',x);run(db,'DELETE FROM roles WHERE task_id=?',x);run(db,'DELETE FROM tasks WHERE id=?',x);}audit(db,projectId,m.id,'task',t.id,'deleted');});return json(res,200,{ok:true});}const x=taskFields(b,t);if(x.lead_id!==t.lead_id&&m.role!=='owner')fail(403,'대표 담당자는 방장만 변경할 수 있습니다.');memberIn(db,projectId,x.lead_id);run(db,'UPDATE tasks SET lead_id=?,title=?,description=?,priority=?,start_date=?,target_date=?,due_date=?,estimate=?,link=?,version=version+1,updated_at=? WHERE id=?',x.lead_id,x.title,x.description,x.priority,x.start_date,x.target_date,x.due_date,x.estimate,x.link,now(),t.id);audit(db,projectId,m.id,'task',t.id,x.due_date!==t.due_date?'deadline_changed':'updated',x.due_date!==t.due_date?`${t.due_date||'없음'} → ${x.due_date||'없음'}`:'');const parent=t.parent_id?taskOf(db,m,t.parent_id):null;return json(res,200,{ok:true,warning:parent?.due_date&&x.due_date>parent.due_date?'하위 과제 마감일이 상위 과제보다 늦습니다.':null});}
      if(method==='POST'&&suffix==='tasks/reorder'){const t=taskOf(db,m,b.id);if(m.role!=='owner'&&t.creator_id!==m.id)fail(403,'순서를 바꿀 권한이 없습니다.');const peers=all(db,'SELECT id FROM tasks WHERE project_id=? AND parent_id IS ? ORDER BY position,created_at',projectId,t.parent_id).map(x=>x.id);const target=int(b.position,0,peers.length-1,'위치');peers.splice(peers.indexOf(t.id),1);peers.splice(target,0,t.id);tx(db,()=>peers.forEach((x,i)=>run(db,'UPDATE tasks SET position=? WHERE id=?',i,x)));return json(res,200,{ok:true});}
      if(method==='POST'&&suffix==='roles'){owner(m);const t=taskOf(db,m,b.task_id);if(one(db,'SELECT id FROM tasks WHERE parent_id=? LIMIT 1',t.id))fail(400,'담당 역할은 말단 과제에만 배정할 수 있습니다.');memberIn(db,projectId,b.member_id);const rid=id(),estimate=b.estimate===''||b.estimate==null?null:Number(b.estimate);if(estimate!==null&&(!Number.isFinite(estimate)||estimate<0))fail(400,'예상 시간이 올바르지 않습니다.');run(db,'INSERT INTO roles VALUES (?,?,?,?,?,?,?,?,?)',rid,t.id,b.member_id||null,String(b.description||''),estimate,'todo',1,now(),m.id);audit(db,projectId,m.id,'role',rid,'assigned');if(b.member_id)notify(db,b.member_id,`role:${rid}:assigned`,`새 담당 역할: ${t.title}`);return json(res,201,{id:rid});}
      const roleMatch=suffix.match(/^roles\/([^/]+)$/);
      if(roleMatch&&['PATCH','DELETE'].includes(method)){const r=one(db,'SELECT r.* FROM roles r JOIN tasks t ON t.id=r.task_id WHERE r.id=? AND t.project_id=?',roleMatch[1],projectId);if(!r)fail(404,'담당 역할을 찾을 수 없습니다.');if(b.version!==r.version)fail(409,'담당 역할이 변경되었습니다. 새로고침 후 다시 시도하세요.');if(method==='DELETE'){owner(m);run(db,'DELETE FROM roles WHERE id=?',r.id);audit(db,projectId,m.id,'role',r.id,'deleted');return json(res,200,{ok:true});}const status=b.status??r.status;if(!['todo','doing','review','done','blocked'].includes(status))fail(400,'상태가 올바르지 않습니다.');if(m.role!=='owner'&&(r.member_id!==m.id||b.member_id!==undefined||b.description!==undefined||b.estimate!==undefined))fail(403,'본인 역할의 상태만 바꿀 수 있습니다.');const memberId=b.member_id===undefined?r.member_id:b.member_id;if(memberId!==r.member_id)owner(m);memberIn(db,projectId,memberId);const estimate=b.estimate===undefined?r.estimate:(b.estimate===''?null:Number(b.estimate));if(estimate!==null&&(!Number.isFinite(estimate)||estimate<0))fail(400,'예상 시간이 올바르지 않습니다.');run(db,'UPDATE roles SET member_id=?,description=?,estimate=?,status=?,version=version+1,updated_at=?,updated_by=? WHERE id=?',memberId,String(b.description??r.description),estimate,status,now(),m.id,r.id);audit(db,projectId,m.id,'role',r.id,memberId!==r.member_id?'assignee_changed':status!==r.status?'status_changed':'updated',memberId!==r.member_id?`${r.member_id||'없음'} → ${memberId||'없음'}`:`${r.status} → ${status}`);if(memberId&&memberId!==r.member_id)notify(db,memberId,`role:${r.id}:assigned:${r.version}`,`담당 역할이 배정되었습니다.`);return json(res,200,{ok:true});}
      if(method==='GET'&&suffix==='meetings')return json(res,200,all(db,'SELECT * FROM meetings WHERE project_id=? ORDER BY start_at',projectId).map(x=>({...x,attendees:all(db,'SELECT member_id FROM meeting_attendees WHERE meeting_id=?',x.id).map(y=>y.member_id)})));
      if(method==='POST'&&suffix==='recommend'){const r=recommendation(db,m,b);run(db,'INSERT INTO preferences(member_id,data) VALUES (?,?) ON CONFLICT(member_id) DO UPDATE SET data=excluded.data',m.id,JSON.stringify({...b,selected:b.selected}));return json(res,200,r);}
      if(method==='GET'&&suffix==='preferences')return json(res,200,JSON.parse(one(db,'SELECT data FROM preferences WHERE member_id=?',m.id)?.data||'{}'));
      if(method==='POST'&&suffix==='meetings'){
        owner(m);
        return mutateOnce(db,res,`meeting:${m.id}`,b.requestId,201,()=>{
          const title=required(b.title,'회의 제목'),check=meetingCheck(db,m,b),mid=id();
          const start=`${b.date}T${b.start}:00`,end=meetingEnd(b.date,b.end);
          run(db,'INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?,?)',mid,projectId,title,String(b.agenda||''),start,end,'confirmed',1,m.id,now());
          for(const attendee of check.attendees){
            run(db,'INSERT INTO meeting_attendees VALUES (?,?)',mid,attendee);
            notify(db,attendee,`meeting:${mid}:confirmed`,`회의 확정: ${title} · ${b.date} ${b.start}`);
          }
          audit(db,projectId,m.id,'meeting',mid,'confirmed');
          return {id:mid};
        });
      }
      const meetingMatch=suffix.match(/^meetings\/([^/]+)$/);
      if(method==='PATCH'&&meetingMatch){owner(m);const old=one(db,'SELECT * FROM meetings WHERE id=? AND project_id=?',meetingMatch[1],projectId);if(!old)fail(404,'회의를 찾을 수 없습니다.');if(b.version!==old.version)fail(409,'회의가 변경되었습니다.');if(b.cancel){tx(db,()=>{run(db,"UPDATE meetings SET status='cancelled',version=version+1,updated_at=? WHERE id=?",now(),old.id);for(const a of all(db,'SELECT member_id FROM meeting_attendees WHERE meeting_id=?',old.id))notify(db,a.member_id,`meeting:${old.id}:cancelled:${old.version}`,`회의 취소: ${old.title}`);audit(db,projectId,m.id,'meeting',old.id,'cancelled');});return json(res,200,{ok:true});}const title=required(b.title??old.title,'회의 제목'),agenda=String(b.agenda??old.agenda),oldAttendees=all(db,'SELECT member_id FROM meeting_attendees WHERE meeting_id=?',old.id).map(x=>x.member_id);let date=old.start_at.slice(0,10),start=old.start_at.slice(11,16),end=old.end_at.slice(0,10)>date?'24:00':old.end_at.slice(11,16),attendees=oldAttendees;if(b.date||b.start||b.end||b.attendees){date=b.date||date;start=b.start||start;end=b.end||end;attendees=meetingCheck(db,m,{selected:b.attendees||oldAttendees,attendees:b.attendees||oldAttendees,date,start,end,startDate:date,endDate:date,duration:(Number(end.slice(0,2))*60+Number(end.slice(3)))-(Number(start.slice(0,2))*60+Number(start.slice(3))),from:0,to:1440,mode:'all',weekends:true,includeAvoid:!!b.includeAvoid},old.id).attendees;}tx(db,()=>{run(db,'UPDATE meetings SET title=?,agenda=?,start_at=?,end_at=?,version=version+1,updated_at=? WHERE id=?',title,agenda,`${date}T${start}:00`,meetingEnd(date,end),now(),old.id);run(db,'DELETE FROM meeting_attendees WHERE meeting_id=?',old.id);for(const a of attendees)run(db,'INSERT INTO meeting_attendees VALUES (?,?)',old.id,a);for(const a of new Set([...oldAttendees,...attendees]))notify(db,a,`meeting:${old.id}:changed:${old.version}`,`회의 변경: ${title} · ${date} ${start}`);audit(db,projectId,m.id,'meeting',old.id,'updated');});return json(res,200,{ok:true});}
      if(method==='POST'&&suffix==='comments'){const t=taskOf(db,m,b.task_id),body=required(b.body,'댓글');const cid=id();run(db,'INSERT INTO comments VALUES (?,?,?,?,?)',cid,t.id,m.id,body.slice(0,2000),now());return json(res,201,{id:cid});}
      if(method==='GET'&&suffix.startsWith('comments/')){taskOf(db,m,suffix.split('/')[1]);return json(res,200,all(db,'SELECT c.*,m.nickname FROM comments c JOIN members m ON m.id=c.member_id WHERE c.task_id=? ORDER BY c.created_at',suffix.split('/')[1]));}
      if(method==='GET'&&suffix==='notifications'){const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone});for(const r of all(db,'SELECT r.*,t.title,t.due_date FROM roles r JOIN tasks t ON t.id=r.task_id WHERE r.member_id=? AND t.project_id=? AND t.due_date IS NOT NULL',m.id,projectId)){if(r.status==='done')continue;const days=Math.round((new Date(`${r.due_date}T12:00:00Z`)-new Date(`${today}T12:00:00Z`))/86400000);if(days>=0&&days<=3)notify(db,m.id,`role:${r.id}:due:${r.due_date}`,`마감 임박: ${r.title} · ${r.due_date}`);}const me=all(db,'SELECT * FROM notifications WHERE member_id=? ORDER BY created_at DESC LIMIT 50',m.id);return json(res,200,me);}
      if(method==='POST'&&suffix.startsWith('notifications/')&&suffix.endsWith('/read')){run(db,'UPDATE notifications SET read_at=? WHERE id=? AND member_id=?',now(),suffix.split('/')[1],m.id);return json(res,200,{ok:true});}
      if(method==='GET'&&suffix==='audit')return json(res,200,all(db,'SELECT a.*,m.nickname FROM audit a LEFT JOIN members m ON m.id=a.member_id WHERE a.project_id=? ORDER BY a.created_at DESC LIMIT 100',projectId));
      fail(404,'요청을 찾을 수 없습니다.');
    }catch(e){const status=e.status||500;json(res,status,{error:status===500?'서버 오류가 발생했습니다.':e.message,...e.extra});if(status===500)console.error(e);}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const port=Number(process.env.PORT||3000);createApp().listen(port,()=>console.log(`팀타임: http://localhost:${port}`));}
