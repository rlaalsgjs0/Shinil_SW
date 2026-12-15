import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { id, now, one, run, audit, tx } from './storage.mjs';
import { fail, required, dateOK, json } from './http.mjs';

export const secret=()=>randomBytes(32).toString('base64url');
export const hash=value=>createHash('sha256').update(value).digest('hex');
const requestWindow=600_000;
export function createRateLimiter(trustedProxyIp) {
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
export function needMember(db,req,projectId){const m=session(db,req);if(!m)fail(401,'로그인이 필요합니다.');if(projectId&&m.project_id!==projectId)fail(403,'이 프로젝트에 접근할 수 없습니다.');return m;}
export function owner(m){if(m.role!=='owner')fail(403,'방장 권한이 필요합니다.');}
export function sessionCookieAttributes(path='/') {
  const base=`HttpOnly; Path=${path}`;
  if(process.env.COOKIE_SECURE==='1'){
    return process.env.TEAMTIME_PREVIEW_COOKIE==='1'
      ?`${base}; SameSite=None; Secure; Partitioned`
      :`${base}; SameSite=Lax; Secure`;
  }
  return `${base}; SameSite=Lax`;
}

function sessionCookie(token, expiresAt) {
  const maxAge=Math.max(0,Math.ceil((Date.parse(expiresAt)-Date.now())/1000));
  return `tt_session=${token}; ${sessionCookieAttributes()}; Max-Age=${maxAge}`;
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
function createProject(db,req,body,rate,projectAccess) {
  if(projectAccess.required){
    rate(req,'beta-create',8);
    if(!projectAccess.code)fail(403,'베타 팀 생성은 운영자에게 요청해 주세요.');
    const code=body.beta_code;
    if(typeof code!=='string'||code.length>256||
       !timingSafeEqual(Buffer.from(hash(code.trim())),Buffer.from(hash(projectAccess.code)))){
      fail(403,'팀 생성 코드를 확인해 주세요.');
    }
  }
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

export function handleAccess({db, req, res, path, method, b, rate, projectAccess}){
  if(method==='GET'&&path==='/api/service'){
    const creation=projectAccess.required?(projectAccess.code?'beta':'closed'):'open';
    return json(res,200,{creation});
  }
  if(method==='GET'&&path==='/api/me'){const m=session(db,req);return json(res,200,m?{id:m.id,project_id:m.project_id,nickname:m.nickname,role:m.role,project_name:m.project_name}:null);}
  if(method==='POST'&&path==='/api/projects'){
    const {data,cookie}=createProject(db,req,b,rate,projectAccess);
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
  if(method==='POST'&&path==='/api/logout'){const token=/tt_session=([^;]+)/.exec(req.headers.cookie||'')?.[1];if(token)run(db,'DELETE FROM sessions WHERE token_hash=?',hash(token));return json(res,200,{ok:true},`tt_session=; ${sessionCookieAttributes()}; Max-Age=0`);}
}
