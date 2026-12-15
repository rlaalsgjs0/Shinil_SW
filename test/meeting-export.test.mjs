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
