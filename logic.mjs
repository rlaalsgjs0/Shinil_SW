import { addDays, weekday, hhmm, intersects, slotState } from './public/shared/availability.js';

export { isoDate, addDays, weekday, minutes, hhmm, slotState } from './public/shared/availability.js';

export function taskStatus(roles) {
  if (!roles.length||roles.every(r=>!r.member_id)) return 'unassigned';
  if (roles.every(r=>r.status==='done')) return 'done';
  if (roles.some(r=>r.status==='blocked' && r.status!=='done')) return 'blocked';
  if (roles.filter(r=>r.status!=='done').every(r=>r.status==='review')) return 'review';
  if (roles.some(r=>r.status!=='todo')) return 'doing';
  return 'todo';
}
export function progress(tasks, roles, rootId = null) {
  const children = id => tasks.filter(t=>t.parent_id===id);
  const leaves = id => { const own=children(id); return own.flatMap(t => children(t.id).length ? leaves(t.id) : [t]); };
  const list = leaves(rootId);
  if (!list.length) return null;
  return list.reduce((n,t)=>{const rs=roles.filter(r=>r.task_id===t.id);return n+(rs.length?rs.filter(r=>r.status==='done').length/rs.length:0);},0)/list.length;
}
export function windowState(data,memberId,date,from,duration,includeAvoid=false) {
  let avoided=false,unknown=false,unavailable=false;
  for(let n=from;n<from+duration;n+=30){
    const st=slotState(data,memberId,date,n,n+30);
    if(st==='unknown') unknown=true;
    if(st==='unavailable'||(st==='avoid'&&!includeAvoid)) unavailable=true;
    if(st==='avoid') avoided=true;
  }
  if(unavailable)return {status:'unavailable'};
  if(unknown)return {status:'unknown'};
  return {status:'available',avoided};
}
export function recommend(data, selected, opts) {
  const {startDate,endDate,duration=60,from=540,to=1320,topN=5,weekends=false,includeAvoid=false,mode='all',required=[],overlap=false,notBefore=''}=opts;
  if(!selected.length) return [];
  const result=[];
  for(let date=startDate;date<=endDate;date=addDays(date,1)){
    const day=weekday(date); if(!weekends&&(day===0||day===6)) continue;
    for(let n=from;n+duration<=to;n+=30){
      if(`${date}T${hhmm(n)}:00`<notBefore)continue;
      const states=selected.map(id=>({id,...windowState(data,id,date,n,duration,includeAvoid)}));
      const attending=states.filter(s=>s.status==='available').map(s=>s.id);
      if(!attending.length||required.some(id=>!attending.includes(id))||(mode==='all'&&attending.length!==selected.length)) continue;
      result.push({date,start:hhmm(n),end:hhmm(n+duration),startMin:n,endMin:n+duration,attending,unavailable:states.filter(s=>s.status==='unavailable').map(s=>s.id),unknown:states.filter(s=>s.status==='unknown').map(s=>s.id),avoidCount:states.filter(s=>s.avoided).length,total:selected.length});
    }
  }
  result.sort((a,b)=>b.attending.length-a.attending.length||a.avoidCount-b.avoidCount||a.date.localeCompare(b.date)||a.startMin-b.startMin);
  const picked=[];
  for(const r of result){if(!overlap&&picked.some(p=>p.date===r.date&&intersects(p.startMin,p.endMin,r.startMin,r.endMin)))continue;picked.push(r);if(picked.length>=topN)break;}
  return picked;
}
