// Shared, deterministic text matching for the server search and isolated preview.
export const searchKinds={task:'과제',checklist:'체크리스트',comment:'댓글',meeting:'회의',record:'회의록',schedule:'내 일정',member:'팀원',milestone:'마일스톤'};
const normalized=value=>String(value??'').normalize('NFKC').toLowerCase();
export function searchDate(value){
 if(!value)return '';
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const date=new Date(value);
 return Number.isFinite(date.valueOf())?date.toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}):'';
}
export function projectSearchRows(data,memberId){
 const tasks=data.tasks||[],meetings=data.meetings||[],taskById=new Map(tasks.map(t=>[t.id,t])),meetingById=new Map(meetings.map(m=>[m.id,m]));
 const rows=[];
 const add=(type,id,targetId,title,detail,date)=>rows.push({type,id,targetId,title:String(title??''),detail:String(detail??''),date:searchDate(date)});
 for(const t of tasks)add('task',t.id,t.id,t.title,t.description,t.due_date);
 for(const c of data.checklists||[]){const t=taskById.get(c.task_id);if(t)add('checklist',c.id,t.id,t.title,c.title,c.updated_at);}
 for(const c of data.comments||[]){const t=taskById.get(c.task_id);if(t)add('comment',c.id,t.id,t.title,c.body,c.created_at);}
 for(const m of meetings)add('meeting',m.id,m.id,m.title,m.agenda,m.start_at?.slice(0,10));
 for(const r of data.records||[]){const m=meetingById.get(r.meeting_id);if(m)add('record',m.id,m.id,m.title,[r.minutes,r.decisions].filter(Boolean).join('\n'),r.updated_at);}
 for(const s of data.schedules||[])if(s.member_id===memberId)add('schedule',s.id,s.id,s.title||'이름 없는 일정',s.date||'',s.kind==='date'?s.date:null);
 for(const m of data.members||[])if(m.active)add('member',m.id,m.id,m.nickname,m.role==='owner'?'방장':'조원',m.created_at);
 for(const m of data.milestones||[])add('milestone',m.id,m.id,m.title,'',m.due_date);
 return rows;
}
export function matchSearchRows(rows,{q='',type='',from='',to='',offset=0,limit=25}={}){
 const terms=normalized(q).trim().split(/\s+/).filter(Boolean);
 if(!terms.length)return {results:[],total:0,offset,limit};
 const matches=rows.filter(r=>(!type||r.type===type)&&(!from||r.date&&r.date>=from)&&(!to||r.date&&r.date<=to)&&terms.every(t=>normalized(r.title+' '+r.detail).includes(t))).sort((a,b)=>Number(normalized(b.title).includes(normalized(q).trim()))-Number(normalized(a.title).includes(normalized(q).trim()))||b.date.localeCompare(a.date)||a.title.localeCompare(b.title,'ko')||String(a.id).localeCompare(String(b.id)));
 return {total:matches.length,offset,limit,results:matches.slice(offset,offset+limit).map(r=>{
  // Expose a bounded excerpt around the first matched term, not the full note.
  const index=normalized(r.detail).indexOf(terms[0]),start=Math.max(0,index-55);
  return {...r,detail:(start?'…':'')+r.detail.slice(start,start+220)+(r.detail.length>start+220?'…':'')};
 })};
}
