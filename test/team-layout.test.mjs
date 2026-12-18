import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMeetingFeature} from '../public/features/meetings.js';
import {helpTip,pageActions} from '../public/shared/ui.js';

const members=[{id:'a',nickname:'A',active:true},{id:'b',nickname:'B',active:true}];
function renderTeam(selected,taskBundle={board:{todo:[],doing:[],review:[],done:[],unassigned:[],blocked:[]},progress:null},view='teamView'){
 const previous=globalThis.document;
 globalThis.document={addEventListener(){}};
 try{
  const state={project:{members},heatDate:'2026-12-18',selected,required:[],schedules:{schedules:[],exceptions:[],confirmations:[],meetings:[]},meetings:[],tasks:{tasks:[],roles:[],...taskBundle},me:{role:'member'},prefs:{},tab:'team'};
  return createMeetingFeature(state,{activeMembers:()=>members,member:id=>members.find(m=>m.id===id)?.nickname,availabilityPeriod:()=>({start_date:'2026-12-18',end_date:'2026-12-22'}),requestedPeriod:()=>null})[view]();
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
}

test('team timetable contains common availability and one attendee picker before recommendation and confirmed meetings',()=>{
 const html=renderTeam(['a','b']);
 const positions=['team-timetable','team-attendees','common-availability-title','meeting-recommendation','confirmed-meetings'].map(id=>html.indexOf('id="'+id+'"'));
 assert.ok(positions.every((p,i)=>p>=0&&(!i||p>positions[i-1])));
 assert.equal((html.match(/class="member-select"/g)||[]).length,2);
 assert.match(html,/참석 대상 <b>2명<\/b>/);
 assert.match(html,/팀원별 가능 시간/);
});

test('team overview counts leaf tasks by workflow status and shows the measured progress',()=>{
 const html=renderTeam(['a','b'],{
  tasks:['todo','doing','review','done','unassigned','blocked'].map((status,i)=>({id:String(i),title:status,status,parent_id:'parent'})).concat({id:'parent',title:'상위 과제',status:'doing'}),progress:0.375,
 },'teamOverview');
 assert.match(html,/전체 6개/);
 assert.doesNotMatch(html,/id="team-timetable"|id="recommend-form"/);
 assert.match(html,/<progress class="chart-doing" max="6" value="1"/);
 assert.match(html,/<progress class="chart-review" max="6" value="1"/);
 assert.match(html,/<progress value="38" max="100" aria-label="전체 과제 진행률">/);
});

test('no selected attendees disables recommendation and shows empty common availability',()=>{
 const html=renderTeam([]);
 assert.match(html,/팀원을 선택하면 공통 가능 시간이 표시됩니다/);
 assert.match(html,/<button type="submit" disabled>추천 찾기/);
});

test('help uses a focusable button and escapes its accessible label and text',()=>{
 const html=helpTip('<b>"안내"</b>');
 assert.match(html,/<button type="button" class="help-tip-trigger" aria-label="안내: &lt;b&gt;&quot;안내&quot;&lt;\/b&gt;"/);
 assert.match(html,/<svg[^>]*aria-hidden="true"/);
 const id=html.match(/aria-expanded="false" aria-controls="([^"]+)"/)[1];
 assert.ok(html.includes(`id="${id}" role="region" aria-label="도움말" tabindex="0" hidden`));
 assert.notEqual(id,helpTip('다른 안내').match(/aria-controls="([^"]+)"/)[1]);
 assert.doesNotMatch(html,/<b>/);
});

test('team calendar help is immediately adjacent to the title, before the date range',()=>{
 const html=renderTeam(['a','b']);
 assert.match(html,/<h2>팀 시간표<\/h2><span class="help-tip"><button/);
 const heading=html.indexOf('<h2>팀 시간표</h2>');
 assert.ok(html.indexOf('class="help-tip"',heading)<html.indexOf('class="calendar-range"',heading));
});

test('bulk attendee actions precede the individual names inside the same wrapping row',()=>{
 const html=renderTeam(['a','b']);
 const row=html.indexOf('class="member-checks attendee-checks"');
 const all=html.indexOf('data-action="select-all"',row);
 const none=html.indexOf('data-action="select-none"',row);
 const first=html.indexOf('class="member-select"',row);
 assert.ok(row>=0&&all>row&&none>all&&first>none);
 assert.match(html.slice(row,first),/class="attendee-bulk" role="group"/);
});

test('search icon precedes the adjacent notification control and retains an accessible name',()=>{
 const html=pageActions('<button data-action="open-notices">알림</button>');
 assert.match(html,/class="page-actions" role="group"/);
 assert.match(html,/class="ghost search-trigger" data-action="open-search" aria-label="검색"/);
 assert.ok(html.indexOf('data-action="open-search"')<html.indexOf('data-action="open-notices"'));
 assert.match(html,/<svg aria-hidden="true"/);
});
