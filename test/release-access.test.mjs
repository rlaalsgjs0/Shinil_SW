import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../db.mjs';
import { startTestApp } from './support/http.mjs';

test('베타는 팀 생성 코드만 제한하고 데모와 기존 팀 참여를 열어 둔다',async()=>{
 const db=openDb(':memory:');
 const betaCode='local-test-only-approval-code';
 const app=await startTestApp(db,{requireBetaCode:true,betaCode});
 try{
  const {base,request}=app;
  assert.deepEqual((await request('/service')).data,{creation:'beta'});
  const html=await fetch(base+'/demo');
  assert.equal(html.status,200);
  assert.match(await html.text(),/팀타임 데모/);
  for(const path of ['/demo.js','/shared/meeting-recommendation.js']){
   assert.equal((await fetch(base+path)).status,200);
  }
  const project={name:'테스트 팀',nickname:'방장'};
  assert.equal((await request('/projects','POST',project)).status,403);
  assert.equal((await request('/projects','POST',{...project,beta_code:'틀린 코드'})).status,403);
  assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n,0);
  const approved=await request('/projects','POST',{...project,beta_code:betaCode});
  assert.equal(approved.status,201);
  const member=await request('/join','POST',{code:approved.data.inviteCode,nickname:'조원'});
  assert.equal(member.status,201);
  assert.equal((await request('/me','GET',undefined,member.cookie)).data.role,'member');
 }finally{await app.close();db.close();}
});

test('운영에서 생성 코드를 비워 두면 실제 팀 생성이 닫힌다',async()=>{
 const db=openDb(':memory:'),app=await startTestApp(db,{requireBetaCode:true,betaCode:''});
 try{
  assert.deepEqual((await app.request('/service')).data,{creation:'closed'});
  assert.equal((await app.request('/projects','POST',{name:'팀',nickname:'방장',beta_code:''})).status,403);
 }finally{await app.close();db.close();}
});
