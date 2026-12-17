import test from 'node:test';
import assert from 'node:assert/strict';
import {taskInsights} from '../server/task-insights.mjs';
import {openDb} from '../db.mjs';
import {startTestApp} from './support/http.mjs';
test('deadline and dependency summary excludes parent and completed tasks',()=>{
 const tasks=[{id:'p',status:null,due_date:'2026-12-01'},{id:'a',status:'todo',due_date:'2026-12-16',blocked_by:['b']},{id:'b',status:'unassigned',due_date:'2026-12-20'},{id:'c',status:'done',due_date:'2026-12-16'},{id:'d',status:'todo',due_date:'2026-12-21'}];
 assert.deepEqual(taskInsights(tasks,'2026-12-17'),{total:4,completed:1,overdue:['a'],dueSoon:['b'],waiting:['a'],unassigned:['b']});
});
test('tasks API retains existing fields and exposes insights',async()=>{
 const db=openDb(':memory:'),{request,close}=await startTestApp(db);
 try{
 const p=await request('/projects','POST',{name:'Insights',nickname:'Owner'});
 assert.equal(p.status,201);
 const path='/projects/'+p.data.projectId+'/tasks';
 const t=await request(path,'POST',{title:'Task',due_date:'2000-01-01'},p.cookie);
 assert.equal(t.status,201);
 const r=await request(path,'GET',undefined,p.cookie);
 assert.equal(r.status,200);
 assert.deepEqual(r.data.insights.overdue,[t.data.id]);
 assert.deepEqual(r.data.insights.unassigned,[t.data.id]);
 assert.equal(r.data.progress,0);
 assert.ok(Array.isArray(r.data.roles));
 assert.ok(r.data.board);
 assert.ok(Array.isArray(r.data.checklists));
 }finally{await close();db.close();}
});
