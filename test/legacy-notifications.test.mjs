import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {generateDueReminders} from '../server/activity.mjs';
import {notify} from '../server/storage.mjs';
import {addDays} from '../public/shared/availability.js';

test('알림 설정 · 마감 초과 · 일정 충돌 · 과거 알림 조회 및 멤버 격리',async()=>{
 const db=openDb(':memory:'),app=await startTestApp(db);
 try{
  const owner=await app.request('/projects','POST',{name:'알림',nickname:'방장'});
  const member=await app.request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
  const id=(await app.request('/me','GET',undefined,member.cookie)).data.id;
  const ownerId=(await app.request('/me','GET',undefined,owner.cookie)).data.id;
  const root='/projects/'+owner.data.projectId;
  const request=(path,method='GET',body,cookie=member.cookie)=>app.request(root+path,method,body,cookie);
  const settings=await request('/notification-settings');
  assert.equal(settings.data.overdue,true);
  assert.equal((await request('/notification-settings','PATCH',{meeting:false})).data.meeting,false);
  assert.equal((await request('/notification-settings','PATCH',{overdue:'false'})).status,400);
  assert.equal((await request('/notification-settings','PATCH',{unknown:true})).status,400);
  assert.equal((await request('/notification-settings','GET',undefined,owner.cookie)).data.meeting,true);
  notify(db,id,'meeting:one:changed:1','회의 변경');
  notify(db,ownerId,'meeting:one:changed:1','회의 변경');
  assert.equal((await request('/notifications/history?type=meeting')).data.total,0);
  assert.equal((await request('/notifications/history?type=meeting','GET',undefined,owner.cookie)).data.total,1);
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),date=addDays(today,1);
  const task=await request('/tasks','POST',{title:'기한 초과 과제',due_date:addDays(today,-1)},owner.cookie);
  assert.equal(task.status,201);
  assert.equal((await request('/roles','POST',{task_id:task.data.id,member_id:id},owner.cookie)).status,201);
  for(const [status,title] of [['available','가능'],['unavailable','개인 일정']]){
   assert.equal((await request('/schedules','POST',{kind:'date',date,start_min:600,end_min:660,status,title})).status,201);
  }
  generateDueReminders(db);generateDueReminders(db);
  const overdue=await request('/notifications/history?type=overdue');
  assert.equal(overdue.data.total,1);
  assert.match(overdue.data.items[0].body,/마감 초과/);
  const conflict=await request('/notifications/history?type=conflict');
  assert.equal(conflict.data.total,1);
  assert.match(conflict.data.items[0].body,/개인 일정/);
  assert.equal((await request('/notifications/history?type=conflict','GET',undefined,owner.cookie)).data.total,0);
  assert.equal((await request('/notifications/'+overdue.data.items[0].id+'/read','POST',{},owner.cookie)).status,200);
  assert.equal((await request('/notifications/history?type=overdue&read=unread')).data.total,1);
  await request('/notifications/'+overdue.data.items[0].id+'/read','POST',{});
  assert.equal((await request('/notifications/history?type=overdue&read=read')).data.total,1);
  await request('/notification-settings','PATCH',{meeting:true});
  for(let i=0;i<65;i++)notify(db,id,'meeting:m'+i+':changed:1','이전 회의 '+i);
  assert.equal((await request('/notifications')).data.length,50);
  const first=await request('/notifications/history?type=meeting&limit=20');
  const last=await request('/notifications/history?type=meeting&offset=60&limit=20');
  assert.equal(first.data.total,65);assert.equal(last.data.items.length,5);
  assert.equal(first.data.items.some(n=>last.data.items.some(x=>x.id===n.id)),false);
  assert.equal((await request('/notifications/history?type=meeting&q=이전%20회의%2064')).data.total,1);
  assert.equal((await request('/notifications/history?offset=-1')).status,400);
 }finally{await app.close();db.close();}
});

test('모든 구버전 정적 JS import는 일반 및 데모 경로에서 제공된다',async()=>{
 const db=openDb(':memory:'),app=await startTestApp(db);
 try{
  for(const page of ['/', '/demo']){
   const document=await fetch(app.base+page);
   assert.equal(document.status,200);
   assert.match(await document.text(),/src="\/app\.js"/);
   const seen=new Set();
   async function visit(path){
    if(seen.has(path))return;seen.add(path);
    const response=await fetch(app.base+path);
    assert.equal(response.status,200,path);
    assert.match(response.headers.get('content-type'),/javascript/,path);
    const source=await response.text();
    for(const match of source.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)){
     const dependency=new URL(match[1],'http://localhost'+path).pathname;
     await visit(dependency);
    }
   }
   await visit('/app.js');
   assert.ok(seen.has('/shared/notification-types.js'));
   assert.ok(seen.has('/features/team-overview.js'));
  }
 }finally{await app.close();db.close();}
});
