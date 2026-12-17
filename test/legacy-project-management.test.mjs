import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb,DB_SCHEMA_VERSION} from '../db.mjs';
import {migrate} from '../db/migrate.mjs';
import {startTestApp} from './support/http.mjs';
import {managementPanel,projectOverviewWidget} from '../public/features/project-management.js';

test('프로젝트 상태, 마일스톤 CRUD, 권한, 격리, 버전 검사 및 초대 제어',async()=>{
 const db=openDb(':memory:'),{request,close,base}=await startTestApp(db);
 try{
  for(const path of ['/features/search.js','/features/project-management.js']){const r=await fetch(base+path);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/javascript/);}
  const p=await request('/projects','POST',{name:'관리 테스트',nickname:'방장'});
  const root='/projects/'+p.data.projectId;
  const member=(await request('/join','POST',{code:p.data.inviteCode,nickname:'조원'})).cookie;
  const foreign=await request('/projects','POST',{name:'외부',nickname:'외부 방장'});
  const other='/projects/'+foreign.data.projectId;
  const call=(path,method='GET',body,session=p.cookie)=>request(root+path,method,body,session);
  let project=(await call('')).data;
  assert.equal(project.status,'active');assert.deepEqual(project.milestones,[]);
  assert.equal((await call('/milestones','POST',{title:'새 단계'},member)).status,403);
  assert.equal((await call('/milestones','POST',{title:'틀린 날짜',due_date:'2027-02-29'})).status,400);
  const payload={title:'<설계>',due_date:'2027-01-05',requestId:'milestone-one'};
  const result=await call('/milestones','POST',payload);
  assert.equal(result.status,201);const mid=result.data.id;
  assert.equal((await call('/milestones','POST',payload)).data.id,mid);
  assert.equal((await call('/milestones','GET',undefined,member)).data.length,1);
  assert.equal((await call('/milestones','GET',undefined,foreign.cookie)).status,403);
  assert.equal((await request(other+'/milestones/'+mid,'PATCH',{version:1,status:'done'},foreign.cookie)).status,404);
  assert.equal((await call('/milestones/'+mid,'PATCH',{version:1,status:'done'},member)).status,403);
  assert.equal((await call('/milestones/'+mid,'PATCH',{version:1,status:'done'})).status,200);
  assert.equal((await call('/milestones/'+mid,'PATCH',{version:1,status:'doing'})).status,409);
  project=(await call('')).data;assert.equal(project.milestones[0].status,'done');
  assert.match(managementPanel(project,true),/&lt;설계&gt;/);
  assert.doesNotMatch(managementPanel(project,false),/project-milestone-new/);
  assert.match(projectOverviewWidget(project).html,/1 \/ 1 완료/);
  const version=project.version;
  assert.equal((await call('/lifecycle','PATCH',{version,status:'archived'},member)).status,403);
  assert.equal((await call('/lifecycle','PATCH',{version,status:'archived'})).status,200);
  project=(await call('')).data;assert.equal(project.status,'archived');assert.equal(project.invite_open,0);
  assert.equal(project.milestones.length,1);
  assert.equal((await call('/invite/rotate','POST',{})).status,409);
  assert.equal((await call('','PATCH',{version:project.version,invite_open:true})).status,409);
  assert.notEqual((await request('/join','POST',{code:p.data.inviteCode,nickname:'신규'})).status,201);
  assert.equal((await call('/lifecycle','PATCH',{version,status:'active'})).status,409);
  assert.equal((await call('/lifecycle','PATCH',{version:project.version,status:'active'})).status,200);
  assert.equal((await call('')).data.invite_open,0);
  assert.equal((await call('/invite/rotate','POST',{})).status,200);
  assert.equal((await call('/milestones/'+mid,'DELETE',{version:1})).status,409);
  assert.equal((await call('/milestones/'+mid,'DELETE',{version:2})).status,200);
  assert.deepEqual((await call('')).data.milestones,[]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{await close();db.close()}
});

test('v8→v9 마이그레이션은 기존 프로젝트 데이터를 보존한다',()=>{
 const db=openDb(':memory:');
 try{
  db.exec("INSERT INTO projects(id,name,invite_hash,created_at) VALUES ('p','기존 팀','hash','today'); DROP TABLE project_milestones; DROP TABLE project_lifecycle; PRAGMA user_version=8;");
  migrate(db);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,DB_SCHEMA_VERSION);
  assert.equal(db.prepare('SELECT name FROM projects WHERE id=?').get('p').name,'기존 팀');
  assert.equal(db.prepare('SELECT count(*) n FROM project_milestones').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
