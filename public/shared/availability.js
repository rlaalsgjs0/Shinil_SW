import {expandWeekly} from './fullcalendar-recurrence.js';
export const isoDate = d => new Date(d).toISOString().slice(0,10);
export const addDays = (date,n) => isoDate(new Date(`${date}T12:00:00Z`).getTime()+n*86400000);
export const weekday = date => new Date(`${date}T12:00:00Z`).getUTCDay();
export function calendarWeek(date,firstDay=0){
  const startDate=addDays(date,-((weekday(date)-firstDay+7)%7));
  return {startDate,endDate:addDays(startDate,6)};
}
export const minutes = time => { const [h,m]=String(time).split(':').map(Number); return h*60+m; };
export const hhmm = n => n===1440?'24:00':`${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
export function weekPeriod(today){
  return {start_date:today,end_date:addDays(today,(7-weekday(today))%7)};
}

export function hasConfirmedPeriod(confirmations,memberId,{start_date:start,end_date:end}){
  const personal=confirmations.filter(item=>item.member_id===memberId);
  for(let date=start;date<=end;date=addDays(date,1)){
    if(!personal.some(item=>item.start_date<=date&&item.end_date>=date))return false;
  }
  return true;
}

export function intersects(start, end, from, to) {
  return start < to && end > from;
}

// Overnight entries follow the exception status of the date they started on.
export function scheduleSegments({schedules, exceptions}, memberId, date) {
  const previous=addDays(date,-1);
  const repeatsOn=source=>!exceptions.some(item=>item.member_id===memberId&&item.date===source);
  const todayRepeats=repeatsOn(date),previousRepeats=repeatsOn(previous);
  const segments=[];
  for(const item of schedules){
    if(item.member_id!==memberId)continue;
    const applies=(source,repeats)=>item.kind==='date'?item.date===source:
      (item.kind!=='weekly'||repeats)&&expandWeekly([item.day],item.start_min,source,addDays(source,1)).length>0;
    if(applies(date,todayRepeats)){
      segments.push({item,start:item.start_min,end:item.end_min,continuation:false});
    }
    if(item.end_min>1440&&applies(previous,previousRepeats)){
      segments.push({item,start:item.start_min-1440,end:item.end_min-1440,continuation:true});
    }
  }
  return segments;
}

export function confirmedMeetingFor(meeting, memberId) {
  return meeting.status==='confirmed'&&meeting.attendees.includes(memberId);
}

function covers(intervals,from,to){
  let edge=from;
  for(const {start,end} of intervals.sort((a,b)=>a.start-b.start)){
    if(start>edge)break;
    edge=Math.max(edge,end);
    if(edge>=to)return true;
  }
  return false;
}

export function slotState(data,memberId,date,from,to) {
  const segments=scheduleSegments(data,memberId,date).filter(segment=>intersects(segment.start,segment.end,from,to));
  const start=`${date}T${hhmm(from)}:00`;
  const end=to===1440?`${addDays(date,1)}T00:00:00`:`${date}T${hhmm(to)}:00`;
  const busyMeeting=data.meetings.some(meeting=>confirmedMeetingFor(meeting,memberId)&&meeting.start_at<end&&meeting.end_at>start);
  if(busyMeeting||segments.some(({item})=>item.kind==='sleep'||item.status==='unavailable'))return 'unavailable';

  const confirmed=data.confirmations.some(entry=>entry.member_id===memberId&&entry.start_date<=date&&entry.end_date>=date);
  const available=segments.filter(({item})=>item.status==='available');
  const avoid=segments.filter(({item})=>item.kind==='avoid'||item.status==='avoid');
  if(avoid.length)return confirmed||covers([...available,...avoid],from,to)?'avoid':'unknown';
  if(confirmed||covers(available,from,to))return 'available';
  return 'unknown';
}
