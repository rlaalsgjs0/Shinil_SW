import { createHash } from 'node:crypto';
import { all, one, run, id, now, audit, notify, tx, mutateOnce, meetingsWithAttendees } from './storage.mjs';
import { fail, required, dateOK, int, json } from './http.mjs';
import { owner } from './auth.mjs';
import { addDays, hasConfirmedPeriod, weekPeriod } from '../public/shared/availability.js';

export function scheduleData(db,projectId,range,{ownId=null,submission=range}={}){
  const {startDate,endDate}=range??{};
  const previous=range?addDays(startDate,-1):null;
  const schedules=all(db,`
    SELECT * FROM schedules WHERE project_id=?
    ${range?"AND (kind<>'date' OR date BETWEEN ? AND ? OR (date=? AND end_min>1440) OR member_id=?)":''}
    ORDER BY rowid
  `,projectId,...(range?[startDate,endDate,previous,ownId]:[]));
  const exceptions=all(db,`
    SELECT e.* FROM date_exceptions e JOIN members m ON m.id=e.member_id WHERE m.project_id=?
    ${range?'AND (e.date BETWEEN ? AND ? OR e.member_id=?)':''}
  `,projectId,...(range?[previous,endDate,ownId]:[]));
  const confirmations=all(db,`
    SELECT c.* FROM availability_confirmations c JOIN members m ON m.id=c.member_id WHERE m.project_id=?
    ${range?'AND ((c.start_date<=? AND c.end_date>=?) OR (c.start_date<=? AND c.end_date>=?) OR c.member_id=?)':''}
    ORDER BY c.rowid
  `,projectId,...(range?[endDate,startDate,submission.endDate,submission.startDate,ownId]:[]));
  return {schedules,exceptions,confirmations,meetings:meetingsWithAttendees(db,projectId,{confirmedOnly:true,range})};
}

function queryRange(query,startKey,endKey){
  const startDate=query.get(startKey),endDate=query.get(endKey);
  if(startDate===null&&endDate===null)return undefined;
  if(!dateOK(startDate)||!dateOK(endDate)||endDate<startDate||
     (Date.parse(endDate)-Date.parse(startDate))/86400000>90){
    fail(400,'조회 기간은 1~91일로 설정하세요.');
  }
  return {startDate,endDate};
}

export function availabilityRevision({schedules,exceptions,confirmations,meetings}){
  const rows=[
    schedules.map(s=>[s.member_id,s.kind,s.day,s.date,s.start_min,s.end_min,s.status]),
    exceptions.map(e=>[e.member_id,e.date]),
    confirmations.map(c=>[c.member_id,c.start_date,c.end_date]),
    meetings.map(m=>[m.start_at,m.end_at,[...m.attendees].sort()]),
  ];
  return createHash('sha256').update(JSON.stringify(rows.map(group=>group.map(row=>JSON.stringify(row)).sort()))).digest('hex');
}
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

function cancelConfirmations(db,memberId,start,end){
  const overlapping=all(db,`
    SELECT id,start_date,end_date,created_at FROM availability_confirmations
    WHERE member_id=? AND start_date<=? AND end_date>=?
  `,memberId,end,start);
  const cancelled=new Set();

  for(const row of overlapping){
    const first=row.start_date>start?row.start_date:start;
    const last=row.end_date<end?row.end_date:end;
    for(let date=first;date<=last;date=addDays(date,1))cancelled.add(date);

    const before=row.start_date<start,after=row.end_date>end;
    if(before){
      run(db,'UPDATE availability_confirmations SET end_date=? WHERE id=?',addDays(start,-1),row.id);
      if(after){
        run(db,'INSERT INTO availability_confirmations VALUES (?,?,?,?,?)',
          id(),memberId,addDays(end,1),row.end_date,row.created_at);
      }
    }else if(after){
      run(db,'UPDATE availability_confirmations SET start_date=? WHERE id=?',addDays(end,1),row.id);
    }else{
      run(db,'DELETE FROM availability_confirmations WHERE id=?',row.id);
    }
  }
  return {cancelled_days:cancelled.size};
}

export function handleSchedules({db, res, method, suffix, projectId, m, p, b, query}){
  if(method==='GET'&&suffix==='schedules'){
    const range=queryRange(query,'start_date','end_date');
    const recommendation=queryRange(query,'recommend_start','recommend_end');
    const ownId=query.get('include_own')==='1'?m.id:null;
    const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone});
    const requested=range?one(db,'SELECT start_date,end_date FROM availability_requests WHERE project_id=? AND end_date>=?',projectId,today):null;
    const period=requested??weekPeriod(today);
    const submission={startDate:period.start_date,endDate:period.end_date};
    const data=scheduleData(db,projectId,range,{ownId,submission});
    const revision=availabilityRevision(data);
    const revisions={revision};
    if(recommendation)revisions.recommendRevision=availabilityRevision(scheduleData(db,projectId,recommendation));
    if(query.get('revision_only')==='1')return json(res,200,revisions);
    data.schedules=data.schedules.map(s=>s.member_id===m.id||s.share_title?s:{...s,title:''});
    return json(res,200,{...data,...revisions});
  }
  if(method==='POST'&&suffix==='schedules'){
   return mutateOnce(db,res,`schedule:${m.id}`,b.requestId,201,()=>{
    const ids=validateScheduleList(b).map(s=>insertSchedule(db,projectId,m.id,s,b.preserve_weekly===true));
    return {id:ids[0],ids};
   },b);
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
    if(x.kind==='date'){
     if(b.preserve_weekly===true){
      if(current.kind==='date')run(db,'DELETE FROM date_exceptions WHERE member_id=? AND date=?',m.id,x.date);
     }
     else if(b.preserve_weekly===false||!dateOverlay)run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,x.date);
    }
    run(db,'UPDATE schedules SET kind=?,day=?,date=?,start_min=?,end_min=?,status=?,title=?,color=?,share_title=?,version=version+1 WHERE id=?',x.kind,x.day,x.date,x.start,x.end,x.status,x.title,x.color,x.share,s.id);
    audit(db,projectId,m.id,'schedule',s.id,'updated');
    const ids=[s.id,...schedules.filter((_,i)=>i!==index).map(x=>insertSchedule(db,projectId,m.id,x))];
    return {ok:true,ids};
   },b);
  }
  if(method==='POST'&&suffix==='exceptions'){if(!dateOK(b.date))fail(400,'날짜가 올바르지 않습니다.');run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,b.date);return json(res,200,{ok:true});}
  if(method==='POST'&&suffix==='schedules/copy-week'){if(!dateOK(b.targetStart))fail(400,'대상 주 시작일이 올바르지 않습니다.');const target=b.targetStart,source=addDays(target,-7);if(new Date(`${target}T12:00:00Z`).getUTCDay()!==1)fail(400,'월요일을 선택하세요.');let count=0;tx(db,()=>{for(let i=0;i<7;i++){const from=addDays(source,i),to=addDays(target,i),rows=all(db,"SELECT * FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,from);run(db,"DELETE FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,to);run(db,'DELETE FROM date_exceptions WHERE member_id=? AND date=?',m.id,to);if(one(db,'SELECT 1 FROM date_exceptions WHERE member_id=? AND date=?',m.id,from))run(db,'INSERT OR IGNORE INTO date_exceptions VALUES (?,?)',m.id,to);for(const s of rows){run(db,'INSERT INTO schedules VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id(),projectId,m.id,'date',null,to,s.start_min,s.end_min,s.status,s.title,s.color,s.share_title,1,now());count++;}}audit(db,projectId,m.id,'schedule',m.id,'week_copied',`${source} → ${target}`);});return json(res,200,{count});}
  if(method==='DELETE'&&suffix.startsWith('exceptions/')){
    const date=suffix.split('/')[1];
    tx(db,()=>{
      run(db,'DELETE FROM date_exceptions WHERE member_id=? AND date=?',m.id,date);
      run(db,"DELETE FROM schedules WHERE member_id=? AND kind='date' AND date=?",m.id,date);
    });
    return json(res,200,{ok:true});
  }
  if(suffix==='confirmations'&&['POST','DELETE'].includes(method)){
    const {start_date:start,end_date:end}=b;
    if(!dateOK(start)||!dateOK(end)||start>end||end>addDays(start,90))fail(400,'확인 기간을 1~91일로 입력하세요.');
    if(method==='DELETE'){
      return mutateOnce(db,res,`availability-cancel:${m.id}`,b.requestId,200,
        ()=>cancelConfirmations(db,m.id,start,end));
    }
    const existing=one(db,'SELECT id FROM availability_confirmations WHERE member_id=? AND start_date<=? AND end_date>=?',m.id,start,end);
    if(existing)return json(res,200,{id:existing.id});
    const cid=id();
    run(db,'INSERT INTO availability_confirmations VALUES (?,?,?,?,?)',cid,m.id,start,end,now());
    return json(res,201,{id:cid});
  }
  if(method==='POST'&&suffix==='availability/remind'){
    owner(m);
    const today=new Date().toLocaleDateString('en-CA',{timeZone:p.timezone});
    const current=one(db,'SELECT start_date,end_date FROM availability_requests WHERE project_id=?',projectId);
    const explicit=b.start_date!==undefined||b.end_date!==undefined;
    const period=explicit?{start_date:b.start_date,end_date:b.end_date}:
      current?.end_date>=today?current:weekPeriod(today);
    const {start_date:start,end_date:end}=period;
    if(!dateOK(start)||!dateOK(end)||start>end||end<today||end>addDays(start,60)){
      fail(400,'오늘 이후 날짜가 포함된 1~61일의 요청 기간을 선택하세요.');
    }

    const count=tx(db,()=>{
      if(explicit){
        run(db,`
          INSERT INTO availability_requests(project_id,start_date,end_date) VALUES (?,?,?)
          ON CONFLICT(project_id) DO UPDATE SET start_date=excluded.start_date,end_date=excluded.end_date
        `,projectId,start,end);
      }
      const confirmations=all(db,`
        SELECT c.* FROM availability_confirmations c JOIN members m ON m.id=c.member_id
        WHERE m.project_id=? AND c.start_date<=? AND c.end_date>=?
      `,projectId,end,start);
      const targets=all(db,'SELECT id FROM members WHERE project_id=? AND active=1 AND id<>?',projectId,m.id)
        .filter(member=>!hasConfirmedPeriod(confirmations,member.id,period));
      const message=`방장이 ${start} ~ ${end} 가능 시간 제출을 요청했어요. 내 시간표에서 제출해 주세요.`;
      return targets.reduce((total,member)=>total+Number(
        notify(db,member.id,`availability:${start}:${end}`,message).changes),0);
    });
    return json(res,200,{count});
  }
}
