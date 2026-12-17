import test from 'node:test';
import assert from 'node:assert/strict';
import {actionWidgets,dailyWidgets,weeklyWidget} from '../public/features/dashboard/index.js';
test('dashboard prioritizes own unfinished leaf tasks and escapes titles',()=>{
 const state={tasks:{tasks:[{id:'a',title:'<urgent>',priority:'high',status:'todo',blocked_by:['b']},{id:'b',title:'finished',status:'done'},{id:'c',title:'other',priority:'high',status:'todo'}],roles:[{task_id:'a',member_id:'m',status:'todo'},{task_id:'b',member_id:'m',status:'done'}]},project:{members:[{id:'m',nickname:'Member',active:true}]}};
 const [urgent,waiting,load]=actionWidgets(state,'m',[]);
 assert.match(urgent.html,/&lt;urgent&gt;/);
 assert.doesNotMatch(urgent.html,/finished|other/);
 assert.match(waiting.html,/&lt;urgent&gt;/);
 assert.match(load.html,/1개/);
});
test('daily dashboard includes confirmed personal meetings and unread notices only',()=>{
 const date='2026-12-17';
 const state={schedules:{schedules:[{id:'s',member_id:'m',kind:'date',date,start_min:540,end_min:600,title:'Study',status:'unavailable'}],exceptions:[],meetings:[{id:'x',status:'confirmed',attendees:['m'],start_at:date+'T11:00:00',end_at:date+'T12:00:00',title:'Meeting'}]},notifications:[{body:'<new>',created_at:date},{body:'old',read_at:date}]};
 const [agenda,notices]=dailyWidgets(state,'m',date);
 assert.match(agenda.html,/Study.*Meeting/);
 assert.match(notices.html,/&lt;new&gt;/);
 assert.doesNotMatch(notices.html,/>old</);
});

test('weekly activity includes seven dates and excludes parent tasks',()=>{
 const state={tasks:{tasks:[{id:'p',created_at:'2026-12-17'},{id:'a',parent_id:'p',created_at:'2026-12-17'},{id:'old',created_at:'2026-12-10'}],roles:[{updated_at:'2026-12-17'},{updated_at:'2026-12-11'}]}};
 const html=weeklyWidget(state,'2026-12-17').html;
 assert.match(html,/<th scope="row">12-17<\/th><td>1<\/td><td>1<\/td>/);
 assert.match(html,/<th scope="row">12-11<\/th><td>0<\/td><td>1<\/td>/);
 assert.doesNotMatch(html,/12-10/);
});
