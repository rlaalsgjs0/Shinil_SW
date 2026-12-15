import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../db.mjs';
import { startTestApp } from './support/http.mjs';

test('회의 캘린더는 한국 시간과 UTF-8 내용을 유지하고 변경·취소 및 프로젝트 권한을 반영한다',async()=>{
 const db=openDb(':memory:'),{base,request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'팀타임',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const other=await request('/projects','POST',{name:'다른 팀',nickname:'방장'});
  const path=`/projects/${owner.data.projectId}`;
  const ownerId=(await request('/me','GET',undefined,owner.cookie)).data.id;
  const date='2026-12-15',title='회의, 점검; '+ '한글'.repeat(30);
  const agenda='첫째 줄\\검토\r\n둘째 줄: 시간';
  await request(path+'/confirmations','POST',{start_date:date,end_date:date},owner.cookie);
  const created=await request(path+'/meetings','POST',{
   date,start:'23:30',end:'24:00',from:1380,to:1440,duration:30,
   startDate:date,endDate:date,selected:[ownerId],title,agenda,
  },owner.cookie);
  assert.equal(created.status,201);
  const id=created.data.id,download=`/api${path}/meetings/${id}/calendar.ics`;
  const get=cookie=>fetch(base+download,{headers:cookie?{cookie}:{}});
  assert.equal((await get()).status,401);
  assert.equal((await get(other.cookie)).status,403);
  const wrongProject=await fetch(base+`/api/projects/${other.data.projectId}/meetings/${id}/calendar.ics`,{headers:{cookie:other.cookie}});
  assert.equal(wrongProject.status,404);

  const response=await get(member.cookie);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'text/calendar; charset=utf-8');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="teamtime-meeting.ics"');
  const file=await response.text();
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.ok(file.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert.ok(!file.includes('\uFFFD'));
  const lines=file.replace(/\r\n /g,'').split('\r\n');
  assert.ok(lines.includes(`UID:${id}@teamtime.local`));
  assert.ok(lines.includes('SEQUENCE:0'));
  assert.ok(lines.includes('DTSTART:20261215T143000Z'));
  assert.ok(lines.includes('DTEND:20261215T150000Z'));
  assert.ok(lines.includes('SUMMARY:회의\\, 점검\\; '+'한글'.repeat(30)));
  assert.ok(lines.includes('DESCRIPTION:첫째 줄\\\\검토\\n둘째 줄: 시간'));

  const edited=await request(path+'/meetings/'+id,'PATCH',{version:1,title:'변경한 회의',date,start:'23:00',end:'23:30'},owner.cookie);
  assert.equal(edited.status,200);
  const updated=(await (await get(member.cookie)).text()).split('\r\n');
  assert.ok(updated.includes(`UID:${id}@teamtime.local`));
  assert.ok(updated.includes('SEQUENCE:1'));
  assert.ok(updated.includes('DTSTART:20261215T140000Z'));
  assert.ok(updated.includes('SUMMARY:변경한 회의'));

  const cancelled=await request(path+'/meetings/'+id,'PATCH',{version:2,cancel:true},owner.cookie);
  assert.equal(cancelled.status,200);
  assert.equal((await get(member.cookie)).status,409);
  const {data:meetings}=await request(path+'/meetings','GET',undefined,member.cookie);
  assert.equal(meetings[0].status,'cancelled');
 }finally{await close();db.close()}
});

test('기피 시간을 허용해 확정한 회의는 제목과 안건을 수정할 수 있고 시간 변경은 다시 검증한다',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
  const owner=await request('/projects','POST',{name:'기피 시간 회의',nickname:'방장'});
  const member=await request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const path=`/projects/${owner.data.projectId}`;
  const ownerId=(await request('/me','GET',undefined,owner.cookie)).data.id;
  const memberId=(await request('/me','GET',undefined,member.cookie)).data.id;
  const date='2026-12-15';
  for(const session of [owner,member]){
   assert.equal((await request(path+'/confirmations','POST',{start_date:date,end_date:date},session.cookie)).status,201);
  }
  const blocked=await request(path+'/schedules','POST',{
   date,kind:'date',start_min:540,end_min:660,status:'avoid',
  },member.cookie);
  assert.equal(blocked.status,201);
  const attendees=[ownerId,memberId];
  const created=await request(path+'/meetings','POST',{
   title:'회의',date,start:'09:00',end:'09:30',from:540,to:570,duration:30,
   startDate:date,endDate:date,selected:attendees,attendees,includeAvoid:true,
  },owner.cookie);
  assert.equal(created.status,201);
  const editPath=path+'/meetings/'+created.data.id;
  const edit=body=>request(editPath,'PATCH',body,owner.cookie);
  assert.equal((await edit({version:1,title:'제목 변경',agenda:'안건 변경'})).status,200);
  // Older clients can echo unchanged time and attendee fields.
  assert.equal((await edit({
   version:2,title:'제목 다시 변경',date,start:'09:00',end:'09:30',attendees:[memberId,ownerId],
  })).status,200);
  const unchanged=(await request(path+'/meetings','GET',undefined,owner.cookie)).data[0];
  assert.equal(unchanged.start_at,date+'T09:00:00');
  assert.equal(unchanged.end_at,date+'T09:30:00');
  assert.equal(unchanged.agenda,'안건 변경');
  assert.deepEqual(unchanged.attendees,[...attendees].sort());

  const move={version:3,date,start:'10:00',end:'10:30',attendees};
  assert.equal((await edit(move)).status,409);
  assert.equal((await edit({...move,includeAvoid:true})).status,200);
  const moved=(await request(path+'/meetings','GET',undefined,owner.cookie)).data[0];
  assert.equal(moved.start_at,date+'T10:00:00');
  assert.equal(moved.end_at,date+'T10:30:00');
  assert.equal(moved.version,4);
 }finally{await close();db.close()}
});
