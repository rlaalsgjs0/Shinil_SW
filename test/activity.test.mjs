import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { openDb } from '../db.mjs';
import { addDays } from '../public/shared/availability.js';
import { generateDueReminders } from '../server/activity.mjs';
import { startTestApp } from './support/http.mjs';

test('마감 알림은 조회와 독립적으로 생성되고 재시작과 반복 실행에서 중복되지 않는다',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'teamtime-due-reminders-'));
  const path=join(directory,'test.sqlite');
  let db,app;
  try{
    db=openDb(path);
    app=await startTestApp(db);
    const owner=await app.request('/projects','POST',{name:'마감 알림',nickname:'방장'});
    const member=await app.request('/join','POST',{code:owner.data.inviteCode,nickname:'조원'});
    const inactive=await app.request('/join','POST',{code:owner.data.inviteCode,nickname:'탈퇴 조원'});
    const ownerCookie=owner.cookie,memberCookie=member.cookie;
    const memberId=(await app.request('/me','GET',undefined,memberCookie)).data.id;
    const inactiveId=(await app.request('/me','GET',undefined,inactive.cookie)).data.id;
    const root=`/projects/${owner.data.projectId}`;
    const notifications=root+'/notifications';
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});
    const dueDate=addDays(today,1);
    async function addRole(title,date,assignee){
      const task=await app.request(root+'/tasks','POST',{title,due_date:date},ownerCookie);
      assert.equal(task.status,201);
      const role=await app.request(root+'/roles','POST',{task_id:task.data.id,member_id:assignee},ownerCookie);
      assert.equal(role.status,201);
      return role.data.id;
    }
    const roleId=await addRole('발표 준비',dueDate,memberId);
    const doneId=await addRole('완료',dueDate,memberId);
    await addRole('기한 초과',addDays(today,-2),memberId);
    await addRole('다음 주',addDays(today,5),memberId);
    await addRole('마감일 없음',null,memberId);
    await addRole('미배정',dueDate,null);
    await addRole('비활성 멤버',dueDate,inactiveId);
    db.prepare("UPDATE roles SET status='done' WHERE id=?").run(doneId);
    db.prepare('UPDATE members SET active=0 WHERE id=?').run(inactiveId);

    const changes=()=>db.prepare('SELECT total_changes() AS n').get().n;
    const before=changes();
    for(let i=0;i<2;i++){
      const result=await app.request(notifications,'GET',undefined,memberCookie);
      assert.equal(result.status,200);
      assert.equal(result.data.some(n=>n.event_key.includes(':due:')),false);
    }
    assert.equal(changes(),before);

    await app.close();
    app=null;
    db.close();
    db=openDb(path);
    app=await startTestApp(db);
    const key=`role:${roleId}:due:${dueDate}`;
    const reminders=()=>db.prepare("SELECT * FROM notifications WHERE event_key LIKE '%:due:%' ORDER BY event_key").all();
    assert.deepEqual(reminders().map(n=>[n.member_id,n.event_key,n.body]),[
      [memberId,key,`마감 임박: 발표 준비 · ${dueDate}`],
    ]);
    const notice=reminders()[0];
    assert.equal((await app.request(`${notifications}/${notice.id}/read`,'POST',{},memberCookie)).status,200);
    generateDueReminders(db);
    generateDueReminders(db);
    assert.equal(reminders().length,1);
    assert.equal(reminders()[0].id,notice.id);
    assert.ok(reminders()[0].read_at);

    const readAt=reminders()[0].read_at;
    await app.close();
    app=null;
    db.close();
    db=openDb(path);
    app=await startTestApp(db,{dueReminderIntervalMs:20});
    assert.deepEqual(reminders().map(n=>[n.id,n.read_at]),[[notice.id,readAt]]);

    const periodic=await addRole('추가 준비',dueDate,memberId);
    const periodicKey=`role:${periodic}:due:${dueDate}`;
    for(let attempts=0;attempts<50&&!reminders().some(n=>n.event_key===periodicKey);attempts++)await delay(20);
    const visible=await app.request(notifications,'GET',undefined,memberCookie);
    assert.deepEqual(visible.data.filter(n=>n.event_key.includes(':due:')).map(n=>n.event_key).sort(),[key,periodicKey].sort());
  }finally{
    if(app)await app.close();
    if(db?.isOpen)db.close();
    rmSync(directory,{recursive:true,force:true});
  }
});
