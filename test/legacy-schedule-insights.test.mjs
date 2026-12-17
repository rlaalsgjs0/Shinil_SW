import test from 'node:test';
import assert from 'node:assert/strict';
import {weekAvailability,personalConflicts} from '../public/shared/schedule-insights.js';

const date='2026-12-14';
const empty=()=>({schedules:[],exceptions:[],confirmations:[],meetings:[]});
const schedule=(id,member_id,start_min,end_min,status,extra={})=>({id,member_id,kind:'date',date,start_min,end_min,status,...extra});
const meeting=(id,attendees,start_at,end_at,extra={})=>({id,attendees,start_at,end_at,status:'confirmed',...extra});

test('선택 팀원 공통 시간은 기피, 확정 회의 및 미입력 시간을 제외한다',()=>{
 const data=empty();
 data.schedules.push(schedule('a','a',540,780,'available'),schedule('b','b',600,840,'available'),schedule('avoid','b',630,660,'avoid'));
 data.meetings.push(meeting('m',['a'],date+'T11:30:00',date+'T12:00:00'));
 const [day]=weekAvailability(data,['a','b'],date);
 assert.deepEqual(day.ranges,[{start:600,end:630},{start:660,end:690},{start:720,end:780}]);
 assert.equal(day.commonMinutes,120);
 assert.deepEqual(day.slots[21],{available:1,unknown:0});
 assert.equal(day.byMember[0].availableMinutes,210);
 assert.equal(day.byMember[1].availableMinutes,210);
 assert.ok(day.unknownMinutes>0);
 assert.equal(weekAvailability(data,[],date)[0].commonMinutes,0);
 assert.equal(weekAvailability(data,[],date)[0].unknownMinutes,0);
 assert.equal(weekAvailability(data,['a','a'],date)[0].byMember.length,1);
});

test('확인 기간과 날짜 예외 및 자정 경계가 공통 시간 분석에도 반영된다',()=>{
 const data=empty();
 data.confirmations.push({member_id:'a',start_date:date,end_date:'2026-12-15'});
 data.schedules.push(schedule('repeat','a',540,660,'unavailable',{kind:'weekly',day:1,date:null}));
 data.exceptions.push({member_id:'a',date});
 data.schedules.push(schedule('night','a',1410,1500,'unavailable'));
 const [monday,tuesday]=weekAvailability(data,['a'],date);
 assert.deepEqual(monday.ranges,[{start:0,end:1410}]);
 assert.deepEqual(tuesday.ranges,[{start:60,end:1440}]);
 assert.equal(monday.unknownMinutes,0);
 assert.equal(tuesday.unknownMinutes,0);
});

test('개인 충돌은 실제 겹침만 포함하고 인접·동일 상태·다른 팀원·취소 회의를 제외한다',()=>{
 const data=empty();
 data.schedules.push(schedule('free','a',540,660,'available'),schedule('busy','a',600,720,'unavailable'),schedule('same','a',660,720,'unavailable'),schedule('other','b',540,720,'unavailable'));
 data.meetings.push(meeting('adjacent',['a'],date+'T12:00:00',date+'T13:00:00'),meeting('cancelled',['a'],date+'T10:00:00',date+'T11:00:00',{status:'cancelled'}));
 const conflicts=personalConflicts(data,'a',date);
 assert.deepEqual(conflicts.map(c=>[c.start,c.end,c.kind,c.items.map(i=>i.id)]),[[600,660,'status-conflict',['free','busy']]]);
});

test('자정을 넘는 개인 일정과 확정 회의의 다음 날 충돌도 표시한다',()=>{
 const data=empty();
 data.schedules.push(schedule('night','a',1410,1500,'unavailable'));
 data.meetings.push(meeting('meeting',['a'],'2026-12-15T00:30:00','2026-12-15T01:30:00'));
 assert.deepEqual(personalConflicts(data,'a','2026-12-15').map(c=>[c.start,c.end,c.kind]),[[30,60,'meeting-busy']]);
 assert.equal(personalConflicts(data,'b','2026-12-15').length,0);
});
