import test from 'node:test';
import assert from 'node:assert/strict';
import {teamOverviewData,renderTeamOverview} from '../public/features/team-overview.js';

const today='2026-12-18', now=Date.parse(today+'T10:00:00+09:00');
function fixture(){
 const members=[{id:'a',nickname:'<A>',active:true},{id:'b',nickname:'B',active:true},{id:'c',nickname:'C',active:false}];
 const meetings=[
  {id:'next',title:'<다음 회의>',status:'confirmed',start_at:today+'T15:00:00',end_at:today+'T16:00:00',attendees:['a','b']},
  {id:'past',title:'지난 회의',status:'confirmed',start_at:today+'T08:00:00',end_at:today+'T09:00:00',attendees:['a']},
  {id:'cancelled',title:'취소 회의',status:'cancelled',start_at:today+'T17:00:00',end_at:today+'T18:00:00',attendees:['a']},
 ];
 return {project:{members},selected:['a'],meetings,
  schedules:{schedules:[],exceptions:[],confirmations:[{member_id:'a',start_date:'2026-12-13',end_date:'2026-12-19'}],meetings},
  tasks:{progress:.25,tasks:[
   {id:'parent',title:'상위 과제',status:'doing',due_date:today},
   {id:'late',parent_id:'parent',title:'기한 초과',status:'doing',due_date:'2026-12-17'},
   {id:'today',title:'<오늘 과제>',status:'todo',due_date:today},
   {id:'future',title:'나중 과제',status:'todo',due_date:'2026-12-30'},
   {id:'done',title:'완료 과제',status:'done',due_date:today},
  ],roles:[{member_id:'a',task_id:'today',status:'todo'},{member_id:'b',task_id:'done',status:'done'}]}};
}
test('team overview uses all active members, excludes parent and completed deadlines and past/cancelled meetings',()=>{
 const d=teamOverviewData(fixture(),today,now);
 assert.deepEqual(d.members.map(m=>m.id),['a','b']);
 assert.equal(d.days.length,7);
 assert.equal(d.tasks.length,4);
 assert.equal(d.open.length,3);
 assert.deepEqual(d.soon.map(t=>t.id),['today']);
 assert.deepEqual(d.late.map(t=>t.id),['late']);
 assert.deepEqual(d.deadlines.map(t=>t.id),['late','today','future']);
 assert.deepEqual(d.meetings.map(m=>m.id),['next']);
 assert.equal(d.days.find(d=>d.date===today).commonMinutes,0);
 assert.ok(d.days.find(d=>d.date===today).unknownMinutes>0);
});
test('confirmed common periods exclude busy meetings and preserve accurate half-hour states',()=>{
 const s=fixture();
 s.schedules.confirmations.push({member_id:'b',start_date:today,end_date:today});
 const day=teamOverviewData(s,today,now).days.find(d=>d.date===today);
 assert.equal(day.commonMinutes,21*60+60);
 assert.equal(day.slots[30].available,0);
 assert.equal(day.slots[28].available,2);
 assert.equal(day.unknownMinutes,0);
});
test('render exposes widgets, escapes untrusted data, and retains existing navigation',()=>{
 const html=renderTeamOverview(fixture(),{today,now});
 for(const title of ['전체 진행률','주간 팀 시간표','다가오는 회의','주요 과제·마감','과제 현황','팀원별 역할 진행률'])assert.ok(html.includes(title),title);
 assert.match(html,/25%/);
 assert.match(html,/&lt;오늘 과제&gt;/);
 assert.match(html,/&lt;다음 회의&gt;/);
 assert.doesNotMatch(html,/<오늘 과제>|<다음 회의>|취소 회의|지난 회의/);
 assert.match(html,/data-action="analysis-open-task" data-id="today"/);
 assert.match(html,/data-action="open-meeting" data-id="next"/);
 assert.equal((html.match(/aria-hidden="true" class="heat-/g)||[]).length,336);
 assert.match(html,/미입력 포함/);
});
test('empty project is not presented as completed or fully available',()=>{
 const s=fixture();s.project.members=[];s.tasks={tasks:[],roles:[],progress:null};s.meetings=[];
 const html=renderTeamOverview(s,{today,now});
 assert.match(html,/등록된 과제 없음/);
 assert.match(html,/활성 팀원이 없습니다/);
 assert.match(html,/마감일이 있는 미완료 과제가 없습니다/);
 assert.doesNotMatch(html,/class="heat-all"/);
});
