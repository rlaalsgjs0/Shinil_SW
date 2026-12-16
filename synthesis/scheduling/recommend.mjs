import {rangeContainsRange,commonAvailability} from './ranges.mjs';
export function recommendMeetings(members,window,{duration,step=duration,limit=10}={}){
 if(![window.start,window.end,duration,step,limit].every(Number.isSafeInteger)||window.end<=window.start||duration<=0||step<=0||limit<=0||(window.end-window.start)/step>100000)throw new RangeError('Invalid search');
 const ids=new Set();
 const normalized=members.map(m=>{if(typeof m.id!=='string'||ids.has(m.id))throw new Error('Invalid member');ids.add(m.id);return {...m,ranges:m.ranges==null?null:commonAvailability([m.ranges],window)};});
 if(!normalized.length)return [];
 const results=[];
 for(let start=window.start;start<=window.end-duration;start+=step){
  const slot={start,end:start+duration},available=[],unavailable=[],unknown=[];
  for(const m of normalized){(m.ranges===null?unknown:m.ranges.some(r=>rangeContainsRange(r,slot))?available:unavailable).push(m.id);}
  if(available.length)results.push({...slot,available,unavailable,unknown});
 }
 return results.sort((a,b)=>b.available.length-a.available.length||a.start-b.start).slice(0,limit);
}
