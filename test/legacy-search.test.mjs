import test from 'node:test';
import assert from 'node:assert/strict';
import {searchProject,searchResults} from '../public/features/search.js';
const state={me:{id:'m'},tasks:{tasks:[{title:'<Alpha>',description:'Report'}]},meetings:[{title:'Alpha meeting'}],schedules:{schedules:[{member_id:'m',title:'Alpha study'},{member_id:'other',title:'Alpha private'}]},project:{members:[{active:true,nickname:'Alpha member'},{active:false,nickname:'Alpha inactive'}]}};
test('search matches multiple terms and limits personal schedules',()=>{
 assert.equal(searchProject(state,'ALPHA').length,4);
 assert.equal(searchProject(state,'alpha report').length,1);
 assert.equal(searchProject(state,'private').length,0);
 assert.equal(searchProject(state,'inactive').length,0);
 assert.equal(searchProject(state,' ').length,0);
});
test('search escapes markup and links to relevant section',()=>{
 const html=searchResults(state,'alpha report');
 assert.match(html,/&lt;Alpha&gt;/);
 assert.match(html,/data-tab="tasks"/);
 assert.doesNotMatch(html,/<Alpha>/);
});

import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
import {serverSearchResults,searchView} from '../public/features/search.js';

test('서버 검색은 현재 화면과 무관하게 모든 프로젝트 자원 및 세부 기록을 검색한다',async()=>{
 const db=openDb(':memory:'),{request,close,base}=await startTestApp(db);
 try{
  const p=await request('/projects','POST',{name:'검색 검증',nickname:'알파 방장'});
  const member=(await request('/join','POST',{code:p.data.inviteCode,nickname:'알파 조원'})).cookie;
  const other=await request('/projects','POST',{name:'외부',nickname:'외부 알파'});
  const root='/projects/'+p.data.projectId,ownerId=(await request('/me','GET',undefined,p.cookie)).data.id,memberId=(await request('/me','GET',undefined,member)).data.id;
  const call=(path,method='GET',body,session=p.cookie)=>request(root+path,method,body,session);
  const task=(await call('/tasks','POST',{title:'ＡＬＰＨＡ 과제',description:'자료 검토',due_date:'2027-02-03'})).data.id;
  const comment=(await call('/comments','POST',{task_id:task,body:'댓글 비밀하지 않은 검증'})).data.id;
  const checklist=(await call('/tasks/'+task+'/checklist','POST',{title:'체크 검증'})).data.id;
  const milestone=(await call('/milestones','POST',{title:'마일스톤 검증',due_date:'2027-02-04'})).data.id;
  // Fixture rows include a meeting note and schedules that are outside any calendar viewport.
  db.prepare('INSERT INTO meetings(id,project_id,title,agenda,start_at,end_at,status,created_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run('meeting-a',p.data.projectId,'회의 검증','안건 검증','2027-02-05T10:00:00','2027-02-05T11:00:00','confirmed',ownerId,'2027-02-05T00:00:00Z');
  db.prepare('INSERT INTO meeting_notes(meeting_id,minutes,decisions,version,updated_at,updated_by) VALUES (?,?,?,?,?,?)').run('meeting-a','회의록 '+ 'x'.repeat(300)+' 결정검증','후속 결정',1,'2027-02-05T00:00:00Z',ownerId);
  const stmt=db.prepare('INSERT INTO schedules(id,project_id,member_id,kind,date,start_min,end_min,status,title,share_title,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  stmt.run('own',p.data.projectId,ownerId,'date','2099-03-01',540,600,'unavailable','개인 검증',0,'2026-01-01');
  stmt.run('others',p.data.projectId,memberId,'date','2099-03-02',540,600,'unavailable','타인 검증',1,'2026-01-01');
  await request('/projects/'+other.data.projectId+'/tasks','POST',{title:'외부 검색 검증'},other.cookie);
  const search=(q,extra={},session=p.cookie)=>call('/search?'+new URLSearchParams({q,...extra}),'GET',undefined,session);
  assert.equal((await search('alpha 자료',{type:'task'})).data.results[0].id,task);
  assert.equal((await search('댓글 비밀',{type:'comment'})).data.results[0].id,comment);
  assert.equal((await search('체크',{type:'checklist'})).data.results[0].id,checklist);
  assert.equal((await search('마일스톤',{type:'milestone'})).data.results[0].id,milestone);
  const notes=(await search('결정검증',{type:'record'},member)).data.results[0];
  assert.equal(notes.targetId,'meeting-a');assert.ok(notes.detail.includes('결정검증'));assert.ok(notes.detail.length<230);
  assert.equal((await search('검증',{type:'meeting',from:'2027-02-05',to:'2027-02-05'})).data.total,1);
  assert.equal((await search('개인',{type:'schedule'})).data.results[0].id,'own');
  assert.equal((await search('타인',{type:'schedule'})).data.total,0);
  assert.equal((await search('타인',{type:'schedule'},member)).data.results[0].id,'others');
  assert.equal((await search('외부')).data.total,0);
  assert.equal((await search('검증',{},other.cookie)).status,403);
  assert.equal((await search('검증',{type:'bad'})).status,400);
  assert.equal((await search('검증',{from:'2027-02-30'})).status,400);
  assert.equal((await search('검증',{from:'2027-03-01',to:'2027-02-01'})).status,400);
  assert.equal((await search('검증',{limit:'100'})).status,400);
  assert.equal((await search('x'.repeat(151))).status,400);
  const first=(await search('검증',{limit:'1'})).data,second=(await search('검증',{limit:'1',offset:'1'})).data;
  assert.equal(first.results.length,1);assert.ok(first.total>1);assert.notEqual(first.results[0].id,second.results[0].id);
  assert.equal((await search(' ')).data.total,0);
  assert.equal((await fetch(base+'/shared/project-search.js')).status,200);
 }finally{await close();db.close();}
});
test('server result rendering is escaped and provides precise action with pagination',()=>{
 const modal={query:'alpha',result:{total:26,offset:0,limit:25,results:[{type:'comment',id:'c',targetId:'t',title:'<script>',detail:'<img>'}]}};
 const html=serverSearchResults(modal);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/data-action="search-open-result"/);assert.match(html,/data-offset="25"/);
 assert.match(searchView(modal),/name="from"/);
});
