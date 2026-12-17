import {intersect,availableRanges} from './cal-common-availability.js';
import {buildSlotsWithDateRanges} from './cal-slot-engine.js';
import {areIntervalsOverlapping} from './date-fns-overlap.js';
import { addDays, weekday, hhmm, createSlotReader } from './availability.js';

export function windowState(data,memberId,date,from,duration,includeAvoid=false) {
  const read=createSlotReader(data,memberId,date);
  return windowStatus(n=>read(n,n+30),from,duration,includeAvoid);
}

function windowStatus(readSlot,from,duration,includeAvoid) {
  let avoided=false,unknown=false,unavailable=false;
  for(let n=from;n<from+duration;n+=30){
    const st=readSlot(n);
    if(st==='unknown') unknown=true;
    if(st==='unavailable'||(st==='avoid'&&!includeAvoid)) unavailable=true;
    if(st==='avoid') avoided=true;
  }
  if(unavailable)return {status:'unavailable'};
  if(unknown)return {status:'unknown'};
  return {status:'available',avoided};
}
export function recommend(data,selected,opts){
  const steps=recommendSteps(data,selected,opts);
  let step=steps.next();
  while(!step.done)step=steps.next();
  return step.value;
}

export function* recommendSteps(data, selected, opts) {
  const {startDate,endDate,duration=60,from=540,to=1320,topN=5,weekends=false,includeAvoid=false,mode='all',required=[],overlap=false,notBefore=''}=opts;
  if(!selected.length) return [];
  const result=[];
  const candidates=buildSlotsWithDateRanges({dateRanges:[{start:from,end:to}],frequency:30,eventLength:duration});
  for(let date=startDate;date<=endDate;date=addDays(date,1)){
    const day=weekday(date); if(!weekends&&(day===0||day===6)) continue;
    const members=selected.map(id=>{
      const slots=new Map(),read=createSlotReader(data,id,date);
      return {id,readSlot(n){
        if(!slots.has(n))slots.set(n,read(n,n+30));
        return slots.get(n);
      }};
    });
    const mandatory=members.filter(m=>mode==='all'||required.includes(m.id));
    const common=mandatory.length&&duration%30===0?intersect(mandatory.map(m=>availableRanges(m.readSlot,from,to,includeAvoid))):null;
    for(const {start:n} of candidates){
      if(common&&!common.some(r=>r.start<=n&&r.end>=n+duration))continue;
      if(`${date}T${hhmm(n)}:00`<notBefore)continue;
      const states=members.map(({id,readSlot})=>({id,...windowStatus(readSlot,n,duration,includeAvoid)}));
      const attending=states.filter(s=>s.status==='available').map(s=>s.id);
      if(!attending.length||required.some(id=>!attending.includes(id))||(mode==='all'&&attending.length!==selected.length)) continue;
      result.push({date,start:hhmm(n),end:hhmm(n+duration),startMin:n,endMin:n+duration,attending,unavailable:states.filter(s=>s.status==='unavailable').map(s=>s.id),unknown:states.filter(s=>s.status==='unknown').map(s=>s.id),avoidCount:states.filter(s=>s.avoided).length,total:selected.length});
    }
    yield;
  }
  result.sort((a,b)=>b.attending.length-a.attending.length||a.avoidCount-b.avoidCount||a.date.localeCompare(b.date)||a.startMin-b.startMin);
  const picked=[];
  for(const r of result){if(!overlap&&picked.some(p=>p.date===r.date&&areIntervalsOverlapping({start:p.startMin,end:p.endMin},{start:r.startMin,end:r.endMin})))continue;picked.push(r);if(picked.length>=topN)break;}
  return picked;
}
