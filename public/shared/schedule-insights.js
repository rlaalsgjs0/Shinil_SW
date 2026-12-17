import { addDays, slotState } from './availability.js';
import { availableRanges, intersect } from './cal-common-availability.js';
import { calendarSegments } from '../calendar.js';

// Use the same confirmed/unknown/exception semantics as the shared calendar.
export function weekAvailability(data, selected, startDate) {
 const members=[...new Set(selected)];
 return Array.from({length:7},(_,day)=>{
  const date=addDays(startDate,day);
  const byMember=members.map(id=>{
   const states=Array.from({length:48},(_,i)=>slotState(data,id,date,i*30,(i+1)*30));
   const ranges=availableRanges(min=>states[min/30],0,1440,false);
   return {id,states,ranges,availableMinutes:ranges.reduce((sum,r)=>sum+r.end-r.start,0),
    unknownMinutes:states.filter(state=>state==='unknown').length*30};
  });
  const ranges=intersect(byMember.map(member=>member.ranges));
  const slots=Array.from({length:48},(_,i)=>{
   const states=byMember.map(member=>member.states[i]);
   return {available:states.filter(state=>state==='available').length,
    unknown:states.filter(state=>state==='unknown').length};
  });
  return {date,byMember,ranges,slots,
   commonMinutes:ranges.reduce((sum,r)=>sum+r.end-r.start,0),
   unknownMinutes:members.length?slots.filter(slot=>slot.unknown>0).length*30:0};
 });
}

// Only flag actual incompatible states or overlapping busy meetings.
// Two overlapping same-status personal schedules are allowed by design.
export function personalConflicts(data, memberId, date) {
 const segments=calendarSegments(data,memberId,date);
 const results=[];
 for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){
  const a=segments[i],b=segments[j];
  if(a.id===b.id&&a.source===b.source)continue;
  const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
  if(start>=end)continue;
  const meetings=a.source==='meeting'&&b.source==='meeting';
  const meetingBusy=(a.source==='meeting'&&b.source==='schedule'&&b.status!=='available')||
   (b.source==='meeting'&&a.source==='schedule'&&a.status!=='available');
  const contradictory=a.source==='schedule'&&b.source==='schedule'&&a.status!==b.status;
  if(meetings||meetingBusy||contradictory)results.push({start,end,items:[a,b],kind:meetings?'meeting-overlap':meetingBusy?'meeting-busy':'status-conflict'});
 }
 return results.sort((a,b)=>a.start-b.start||a.end-b.end);
}
