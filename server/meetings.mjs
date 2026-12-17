import {setImmediate as yieldToRequests} from 'node:timers/promises';
import {handleMeetingCollaboration} from './meeting-collaboration.mjs';
import {handleMeetingRecords} from './meeting-records.mjs';
import { all, one, run, id, now, audit, notify, tx, mutateOnce, meetingsWithAttendees } from './storage.mjs';
import { fail, required, dateOK, int, json } from './http.mjs';
import { owner } from './auth.mjs';
import { addDays, minutes, createSlotReader } from '../public/shared/availability.js';
import { recommendSteps, windowState } from '../public/shared/meeting-recommendation.js';
import { memberIn } from './projects.mjs';
import { scheduleData, availabilityRevision } from './schedules.mjs';
import { meetingCalendar } from './calendar-export.mjs';

function options(b){const startDate=b.startDate||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),endDate=b.endDate||addDays(startDate,6);if(!dateOK(startDate)||!dateOK(endDate)||endDate<startDate||endDate>addDays(startDate,60))fail(400,'조회 기간은 1~61일로 설정하세요.');const duration=int(b.duration??60,30,480,'회의 길이');if(duration%30)fail(400,'회의 길이는 30분 단위로 설정하세요.');const from=int(b.from??540,0,1410,'시작 시각'),to=int(b.to??1320,30,1440,'종료 시각');if(from%30||to%30)fail(400,'검색 시각은 30분 단위로 설정하세요.');if(from>=to)fail(400,'검색 시간 범위가 올바르지 않습니다.');const topN=int(b.topN??5,1,20,'추천 개수');if(!['all','max'].includes(b.mode||'all'))fail(400,'추천 모드가 올바르지 않습니다.');return {startDate,endDate,duration,from,to,topN,weekends:!!b.weekends,includeAvoid:!!b.includeAvoid,mode:b.mode||'all',upcoming:b.upcoming===true,required:b.required||[],overlap:!!b.overlap};}
function projectLocalTime(){
 const date=new Date(),format={timeZone:'Asia/Seoul'};
 return `${date.toLocaleDateString('en-CA',format)}T${date.toLocaleTimeString('en-GB',format)}`;
}
async function recommendation(db,m,b){
 const selected=[...new Set(b.selected||[])],o=options(b);
 if(!selected.length)fail(400,'추천 대상 팀원을 선택하세요.');
 selected.forEach(x=>memberIn(db,m.project_id,x));
 o.required=[...new Set(o.required)];
 if(o.required.some(x=>!selected.includes(x)))fail(400,'필수 참석자는 추천 대상에 포함되어야 합니다.');
 const data=scheduleData(db,m.project_id,o);
 run(db,'INSERT INTO preferences(member_id,data) VALUES (?,?) ON CONFLICT(member_id) DO UPDATE SET data=excluded.data',m.id,JSON.stringify(b));

 const steps=recommendSteps(data,selected,{...o,notBefore:o.upcoming?projectLocalTime():''});
 let step=steps.next();
 while(!step.done){
  await yieldToRequests();
  step=steps.next();
 }
 const items=step.value,unknownMembers=[];
 if(!items.length){
  for(const memberId of selected){
   let found=false;
   for(let date=o.startDate;date<=o.endDate&&!found;date=addDays(date,1)){
    const weekday=new Date(`${date}T12:00:00Z`).getUTCDay();
    if(!o.weekends&&(weekday===0||weekday===6))continue;
    const read=createSlotReader(data,memberId,date);
    for(let n=o.from;n+30<=o.to;n+=30){
     if(read(n,n+30)==='unknown'){found=true;break;}
    }
   }
   if(found)unknownMembers.push(memberId);
   await yieldToRequests();
  }
 }
 return {options:o,items,unknownMembers,revision:availabilityRevision(data)};
}
function meetingCheck(db,m,b,excludeId=null){const selected=[...new Set(b.selected||[])],o=options(b);if(o.upcoming&&`${b.date}T${b.start}:00`<projectLocalTime())fail(409,'이미 지난 시간이에요. 회의 시간을 다시 추천받으세요.');if(!dateOK(b.date)||b.date<o.startDate||b.date>o.endDate)fail(400,'회의 날짜가 조회 기간 밖입니다.');if(!o.weekends&&[0,6].includes(new Date(`${b.date}T12:00:00Z`).getUTCDay()))fail(400,'주말 제외 조건과 맞지 않습니다.');const start=Number(b.start?.split(':')[0])*60+Number(b.start?.split(':')[1]),end=Number(b.end?.split(':')[0])*60+Number(b.end?.split(':')[1]);if(!Number.isInteger(start)||start%30||end-start!==o.duration||start<o.from||end>o.to)fail(400,'회의 시간이 추천 조건과 맞지 않습니다.');selected.forEach(x=>memberIn(db,m.project_id,x));if(o.required.some(x=>!selected.includes(x)))fail(400,'필수 참석자가 추천 대상에 없습니다.');const data=scheduleData(db,m.project_id,{startDate:b.date,endDate:b.date});if(excludeId)data.meetings=data.meetings.filter(x=>x.id!==excludeId);const states=selected.map(x=>({id:x,...windowState(data,x,b.date,start,o.duration,o.includeAvoid)})),attending=states.filter(x=>x.status==='available').map(x=>x.id);if(!attending.length||o.required.some(x=>!attending.includes(x))||(o.mode==='all'&&attending.length!==selected.length))fail(409,'현재 일정과 충돌합니다. 추천 결과를 다시 확인하세요.');const attendees=[...new Set(b.attendees||attending)];if(!attendees.length||attendees.some(x=>!attending.includes(x)))fail(409,'선택한 참석자의 일정이 변경되었습니다.');if(o.required.some(x=>!attendees.includes(x)))fail(400,'필수 참석자를 회의에 포함하세요.');return {attendees};}
const meetingEnd=(date,time)=>time==='24:00'?`${addDays(date,1)}T00:00:00`:`${date}T${time}:00`;

export function handleMeetings({db, res, method, suffix, projectId, m, b}){
  if(handleMeetingCollaboration({db,res,method,suffix,projectId,m,b}))return true;
  if(handleMeetingRecords({db,res,method,suffix,projectId,m,b}))return true;
  const exportMatch=suffix.match(/^meetings\/([^/]+)\/calendar\.ics$/);
  if(method==='GET'&&exportMatch){
    const meeting=one(db,'SELECT * FROM meetings WHERE id=? AND project_id=?',exportMatch[1],projectId);
    if(!meeting)fail(404,'회의를 찾을 수 없습니다.');
    if(meeting.status!=='confirmed')fail(409,'취소된 회의는 캘린더에 추가할 수 없습니다.');
    let file;
    try{file=meetingCalendar(meeting);}
    catch(error){
      if(error instanceof RangeError)fail(422,'회의 날짜와 시간을 확인한 뒤 다시 시도하세요.');
      throw error;
    }
    res.writeHead(200,{
      'content-type':'text/calendar; charset=utf-8',
      'content-disposition':'attachment; filename="teamtime-meeting.ics"',
      'cache-control':'no-store',
      'x-content-type-options':'nosniff',
    });
    res.end(file);
    return true;
  }
  if(method==='GET'&&suffix==='meetings')return json(res,200,meetingsWithAttendees(db,projectId));
  if(method==='POST'&&suffix==='recommend')return recommendation(db,m,b).then(result=>json(res,200,result));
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
    },b);
  }
  const meetingMatch=suffix.match(/^meetings\/([^/]+)$/);
  if(method==='PATCH'&&meetingMatch){
    owner(m);
    const old=one(db,'SELECT * FROM meetings WHERE id=? AND project_id=?',meetingMatch[1],projectId);
    if(!old)fail(404,'회의를 찾을 수 없습니다.');
    if(b.version!==old.version)fail(409,'회의가 변경되었습니다.');

    const oldAttendees=all(db,'SELECT member_id FROM meeting_attendees WHERE meeting_id=?',old.id).map(row=>row.member_id);
    if(b.cancel){
      tx(db,()=>{
        run(db,"UPDATE meetings SET status='cancelled',version=version+1,updated_at=? WHERE id=?",now(),old.id);
        for(const attendee of oldAttendees){
          notify(db,attendee,`meeting:${old.id}:cancelled:${old.version}`,`회의 취소: ${old.title}`);
        }
        audit(db,projectId,m.id,'meeting',old.id,'cancelled');
      });
      return json(res,200,{ok:true});
    }

    const title=required(b.title??old.title,'회의 제목');
    const agenda=String(b.agenda??old.agenda);
    const oldDate=old.start_at.slice(0,10);
    const oldStart=old.start_at.slice(11,16);
    const oldEnd=old.end_at.slice(0,10)>oldDate?'24:00':old.end_at.slice(11,16);
    const date=b.date||oldDate,start=b.start||oldStart,end=b.end||oldEnd;
    if(b.attendees!=null&&!Array.isArray(b.attendees))fail(400,'참석 대상이 올바르지 않습니다.');
    const requested=[...new Set(b.attendees??oldAttendees)];
    const attendeesChanged=requested.length!==oldAttendees.length||requested.some(id=>!oldAttendees.includes(id));
    const timeChanged=date!==oldDate||start!==oldStart||end!==oldEnd;
    const attendees=timeChanged||attendeesChanged?meetingCheck(db,m,{
      selected:requested,attendees:requested,date,start,end,startDate:date,endDate:date,
      duration:minutes(end)-minutes(start),from:0,to:1440,mode:'all',weekends:true,includeAvoid:!!b.includeAvoid,
    },old.id).attendees:oldAttendees;

    tx(db,()=>{
      run(db,'UPDATE meetings SET title=?,agenda=?,start_at=?,end_at=?,version=version+1,updated_at=? WHERE id=?',
        title,agenda,timeChanged?`${date}T${start}:00`:old.start_at,timeChanged?meetingEnd(date,end):old.end_at,now(),old.id);
      if(attendeesChanged){
        for(const attendee of oldAttendees)if(!attendees.includes(attendee))run(db,'DELETE FROM meeting_attendees WHERE meeting_id=? AND member_id=?',old.id,attendee);
        for(const attendee of attendees)if(!oldAttendees.includes(attendee))run(db,'INSERT INTO meeting_attendees VALUES (?,?)',old.id,attendee);
      }
      if(timeChanged)run(db,'DELETE FROM meeting_responses WHERE meeting_id=?',old.id);
      for(const attendee of new Set([...oldAttendees,...attendees])){
        notify(db,attendee,`meeting:${old.id}:changed:${old.version}`,attendees.includes(attendee)?`회의 변경: ${title} · ${date} ${start}`:`회의 참석 대상에서 제외: ${old.title}`);
      }
      audit(db,projectId,m.id,'meeting',old.id,'updated');
    });
    return json(res,200,{ok:true});
  }
}
