import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../db.mjs';
import { createApp } from '../server.mjs';

async function start(db, trustedProxyIp) {
  const server = createApp(db, { trustedProxyIp });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = `http://127.0.0.1:${server.address().port}/api`;
  return {
    async request(path, { body, cookie, ip } = {}) {
      const result = await fetch(address + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(cookie ? { cookie } : {}),
          ...(ip ? { 'x-teamtime-client-ip': ip } : {}),
        },
        body: JSON.stringify(body),
      });
      return { status: result.status, data: await result.json(), cookie: result.headers.get('set-cookie')?.split(';')[0] };
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

test('생성 재시도는 재시작 후에도 기존 프로젝트·과제·회의를 반환하고 자격 증명은 해시만 저장한다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'teamtime-retries-'));
  const file = join(dir, 'teamtime.sqlite');
  let db = openDb(file), app = await start(db);
  try {
    const project = { name: '협업 팀', nickname: '방장', requestId: randomUUID() };
    const creates = await Promise.all([app.request('/projects', { body: project }), app.request('/projects', { body: project })]);
    assert.deepEqual(creates[0], creates[1]);
    const { data, cookie, status } = creates[0];
    assert.equal(status, 201);
    const path = `/projects/${data.projectId}`;
    const ownerId = (await app.request('/me', { cookie })).data.id;
    const task = { title: '자료 조사', requestId: randomUUID() };
    const meeting = {
      title: '팀 회의', date: '2026-12-15', start: '09:00', end: '10:00',
      startDate: '2026-12-15', endDate: '2026-12-15', duration: 60, selected: [ownerId], requestId: randomUUID(),
    };
    await app.request(path+'/confirmations', { cookie, body: { start_date: meeting.date, end_date: meeting.date } });
    const taskResult = await app.request(path+'/tasks', { cookie, body: task });
    const meetingResult = await app.request(path+'/meetings', { cookie, body: meeting });
    assert.equal(taskResult.status, 201);
    assert.equal(meetingResult.status, 201);

    const persisted = JSON.stringify(db.prepare('SELECT * FROM project_requests').all());
    for (const value of [data.inviteCode,data.recoveryCode,cookie.slice('tt_session='.length),project.requestId]) {
      assert.ok(!persisted.includes(value));
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n, 1);
    await app.close();
    db.close();
    db = openDb(file);
    app = await start(db);
    assert.deepEqual(await app.request('/projects', { body: project }), creates[0]);
    assert.deepEqual(await app.request(path+'/tasks', { cookie, body: task }), taskResult);
    assert.deepEqual(await app.request(path+'/meetings', { cookie, body: meeting }), meetingResult);
    assert.equal((await app.request('/projects', { body: { ...project, name:'다른 이름' } })).status, 409);

    const recovered = await app.request('/recover', { body: { code: data.recoveryCode } });
    assert.equal(recovered.status, 200);
    assert.equal((await app.request('/projects', { body: project })).status, 409);
    assert.equal((await app.request('/me', { cookie })).data, null);
    db.prepare('UPDATE project_requests SET retry_until=0 WHERE project_id=?').run(data.projectId);
    assert.equal((await app.request('/projects', { body: project })).status, 409);
    assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM tasks').get().n, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM meetings').get().n, 1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM notifications WHERE event_key LIKE 'meeting:%'").get().n, 1);
  } finally {
    await app.close();
    db.close();
    rmSync(dir, { recursive: true, force:true });
  }
});

test('요청 기록 저장이 실패하면 프로젝트·과제·회의 변경도 롤백된다', async () => {
  const db = openDb(':memory:'), app = await start(db);
  try {
    const project = { name: '롤백 검증', nickname: '방장', requestId: randomUUID() };
    db.exec("CREATE TRIGGER fail_project_request BEFORE INSERT ON project_requests BEGIN SELECT RAISE(ABORT,'test failure'); END;");
    assert.equal((await app.request('/projects', { body:project })).status, 500);
    assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n, 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
    db.exec('DROP TRIGGER fail_project_request');
    const { data, cookie } = await app.request('/projects', { body:project });
    const path = `/projects/${data.projectId}`;
    const ownerId = (await app.request('/me', { cookie })).data.id;
    const task={ title:'과제', requestId:randomUUID() };
    const meeting={
      title:'회의', requestId:randomUUID(), date:'2026-12-15', start:'09:00', end:'10:00',
      startDate:'2026-12-15', endDate:'2026-12-15', duration:60, selected:[ownerId],
    };
    await app.request(path+'/confirmations',{cookie,body:{start_date:meeting.date,end_date:meeting.date}});
    db.exec("CREATE TRIGGER fail_request BEFORE INSERT ON idempotency BEGIN SELECT RAISE(ABORT,'test failure'); END;");
    for(const [suffix,body] of [['tasks',task],['meetings',meeting]]){
      assert.equal((await app.request(path+'/'+suffix,{cookie,body})).status,500);
      assert.equal(db.prepare(`SELECT count(*) AS n FROM ${suffix}`).get().n,0);
    }
    assert.equal(db.prepare('SELECT count(*) AS n FROM notifications').get().n,0);
    db.exec('DROP TRIGGER fail_request');
    assert.equal((await app.request(path+'/tasks',{cookie,body:task})).status,201);
    assert.equal((await app.request(path+'/meetings',{cookie,body:meeting})).status,201);
  } finally {
    await app.close();db.close();
  }
});

test('신뢰한 프록시에서만 접속 IP를 구분하고 초대와 복구의 한도를 적용한다', async () => {
  const db = openDb(':memory:');
  const direct = await start(db, '192.0.2.10');
  const proxied = await start(db, '127.0.0.1');
  try {
    for(let i=1;i<=12;i++){
      assert.equal((await direct.request('/invite/preview',{body:{code:'invalid'},ip:`192.0.2.${i}`})).status,404);
      assert.equal((await proxied.request('/join',{body:{code:'invalid',nickname:'테스트'},ip:'192.0.2.1'})).status,404);
    }
    assert.equal((await direct.request('/invite/preview',{body:{code:'invalid'},ip:'192.0.2.200'})).status,429);
    assert.equal((await proxied.request('/join',{body:{code:'invalid',nickname:'테스트'},ip:'192.0.2.1'})).status,429);
    assert.equal((await proxied.request('/join',{body:{code:'invalid',nickname:'테스트'},ip:'192.0.2.2'})).status,404);
    for(let i=0;i<8;i++){
      assert.equal((await proxied.request('/recover',{body:{code:'invalid'},ip:'192.0.2.1'})).status,404);
    }
    assert.equal((await proxied.request('/recover',{body:{code:'invalid'},ip:'192.0.2.1'})).status,429);
    assert.equal((await proxied.request('/recover',{body:{code:'invalid'},ip:'192.0.2.2'})).status,404);
  } finally {
    await direct.close();await proxied.close();db.close();
  }
});

test('비공개 일정 제목은 작성자에게만 보이고 다른 프로젝트는 일정에 접근할 수 없다', async () => {
  const db = openDb(':memory:'), app = await start(db);
  try {
    const owner = await app.request('/projects',{body:{name:'팀 A',nickname:'방장'}});
    const author = await app.request('/join',{body:{code:owner.data.inviteCode,nickname:'작성자'}});
    const teammate = await app.request('/join',{body:{code:owner.data.inviteCode,nickname:'다른 조원'}});
    const outsider = await app.request('/projects',{body:{name:'팀 B',nickname:'외부인'}});
    const path = `/projects/${owner.data.projectId}/schedules`;
    const schedule = {kind:'weekly',day:1,start_min:540,end_min:600,status:'unavailable'};
    const hidden = await app.request(path,{cookie:author.cookie,body:{...schedule,title:'내 비공개 일정'}});
    const shared = await app.request(path,{cookie:author.cookie,body:{...schedule,title:'공개 일정',share_title:true}});
    assert.equal(hidden.status,201);
    assert.equal(shared.status,201);
    for(const {cookie} of [owner,author,teammate]){
      const response = await app.request(path,{cookie});
      assert.equal(response.status,200);
      const entries = response.data.schedules;
      assert.equal(entries.find(s=>s.id===hidden.data.id).title,cookie===author.cookie?'내 비공개 일정':'');
      assert.equal(entries.find(s=>s.id===shared.data.id).title,'공개 일정');
    }
    assert.equal((await app.request(path,{cookie:outsider.cookie})).status,403);
    assert.equal((await app.request(path)).status,401);
  } finally {
    await app.close();db.close();
  }
});

test('참여·복구 응답을 못 받은 브라우저는 같은 요청으로 서버 재시작 뒤에도 다시 접속한다', async () => {
  const dir=mkdtempSync(join(tmpdir(),'teamtime-access-'));
  const file=join(dir,'teamtime.sqlite');
  let db=openDb(file),app=await start(db);
  try{
    const owner=await app.request('/projects',{body:{name:'팀',nickname:'방장'}});
    const joinBody={code:owner.data.inviteCode,nickname:'조원',requestId:randomUUID()};
    const joined=await app.request('/join',{body:joinBody});
    assert.equal(joined.status,201);
    const recoverBody={code:joined.data.recoveryCode,requestId:randomUUID()};
    const recovered=await app.request('/recover',{body:recoverBody});
    assert.equal(recovered.status,200);
    await app.close();
    db.close();
    db=openDb(file);
    app=await start(db);

    assert.equal((await app.request('/join',{body:joinBody})).status,409);
    assert.equal((await app.request('/recover',{body:{...recoverBody,requestId:randomUUID()}})).status,404);
    assert.deepEqual(await app.request('/recover',{body:recoverBody}),recovered);
    assert.equal((await app.request('/me',{cookie:recovered.cookie})).data.nickname,'조원');
    assert.equal((await app.request('/me',{cookie:joined.cookie})).data,null);
    const another={...joinBody,nickname:'다른 조원',requestId:randomUUID()};
    const expected=await app.request('/join',{body:another});
    await app.close();
    db.close();
    db=openDb(file);
    app=await start(db);
    assert.deepEqual(await app.request('/join',{body:another}),expected);
    assert.equal((await app.request('/join',{body:{...another,nickname:'바뀐 닉네임'}})).status,409);
    db.exec('UPDATE access_requests SET retry_until=0');
    assert.equal((await app.request('/recover',{body:recoverBody})).status,409);
    assert.equal(db.prepare('SELECT count(*) AS n FROM members').get().n,3);
    const cache=JSON.stringify(db.prepare('SELECT * FROM access_requests').all());
    for(const secret of [recoverBody.code,recoverBody.requestId,recovered.data.recoveryCode,recovered.cookie]){
      assert.ok(!cache.includes(secret));
    }
  }finally{
    await app.close();
    db.close();
    rmSync(dir,{recursive:true,force:true});
  }
});

test('헬스 체크는 DB 조회가 실패하면 503을 반환한다', async () => {
  const db=openDb(':memory:'),app=await start(db);
  try{
    assert.equal((await app.request('/../healthz')).status,200);
    db.close();
    assert.equal((await app.request('/../healthz')).status,503);
  }finally{
    await app.close();
    if(db.isOpen)db.close();
  }
});
