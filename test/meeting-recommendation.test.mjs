import test from 'node:test';
import assert from 'node:assert/strict';
import { slotState } from '../public/shared/availability.js';
import { recommend,windowState } from '../public/shared/meeting-recommendation.js';

const empty=()=>({schedules:[],exceptions:[],confirmations:[],meetings:[]});
const schedule=(member_id,day,start_min,end_min,status='available',kind='weekly',date=null)=>({member_id,day,start_min,end_min,status,kind,date});
const opts=(overrides={})=>({startDate:'2026-10-12',endDate:'2026-10-12',duration:60,from:540,to:660,topN:5,weekends:false,includeAvoid:false,mode:'all',required:[],overlap:false,...overrides});
test('미입력과 부분 슬롯은 가능으로 확정하지 않는다',()=>{const d=empty();assert.equal(slotState(d,'a','2026-10-12',540,570),'unknown');d.schedules.push(schedule('a',1,555,585));assert.equal(slotState(d,'a','2026-10-12',540,570),'unknown');d.confirmations.push({member_id:'a',start_date:'2026-10-12',end_date:'2026-10-12'});assert.equal(slotState(d,'a','2026-10-12',540,570),'available');assert.equal(slotState(d,'a','2026-10-13',540,570),'unknown')});
test('슬롯별 인원 수가 같아도 연속 참석자가 다르면 전원 회의를 추천하지 않는다',()=>{const d=empty();d.schedules.push(schedule('a',1,540,570),schedule('b',1,570,600));assert.equal(recommend(d,['a','b'],opts({from:540,to:600})).length,0);assert.equal(recommend(d,['a','b'],opts({from:540,to:600,mode:'max'})).length,0)});
test('60분 중간 30분 불가능은 참석 인원에서 제외한다',()=>{const d=empty();d.schedules.push(schedule('a',1,540,600),schedule('a',1,570,600,'unavailable'),schedule('b',1,540,600));const r=recommend(d,['a','b'],opts({from:540,to:600,mode:'max'}));assert.deepEqual(r[0].attending,['b']);assert.deepEqual(r[0].unavailable,['a'])});
test('취침, 기피, 날짜 예외, 자정 경계',()=>{const d=empty();d.schedules.push(schedule('a',1,1320,1560,'unavailable','sleep'),schedule('a',2,0,180,'available'),schedule('a',1,600,660,'avoid','avoid'),schedule('a',1,540,600),schedule('a',1,540,600,'unavailable','date','2026-10-12'));d.exceptions.push({member_id:'a',date:'2026-10-12'});assert.equal(slotState(d,'a','2026-10-13',60,90),'unavailable');assert.equal(slotState(d,'a','2026-10-12',540,570),'unavailable');assert.equal(windowState(d,'a','2026-10-12',600,60,false).status,'unavailable');assert.equal(windowState(d,'a','2026-10-12',600,60,true).status,'available')});
test('전원/최대 인원, 필수 참석, 개수, 기간, 겹침 제외',()=>{const d=empty();for(const id of ['a','b'])d.schedules.push(schedule(id,1,540,720));d.schedules.push(schedule('c',1,600,720));assert.equal(recommend(d,['a','b','c'],opts({from:540,to:720,mode:'all'})).length,2);const max=recommend(d,['a','b','c'],opts({from:540,to:720,mode:'max',topN:2}));assert.equal(max.length,2);assert.equal(max[0].attending.length,3);assert.equal(recommend(d,['a','b','c'],opts({from:540,to:600,mode:'max',required:['c']})).length,0);assert.equal(recommend(d,['a','b'],opts({startDate:'2026-10-13',endDate:'2026-10-13'})).length,0);assert.equal(recommend(d,['a','b'],opts({from:540,to:720,overlap:true,topN:2})).length,2)});
test('전원 참석과 최대 인원 모드는 서로 다른 후보를 낸다',()=>{const d=empty();d.schedules.push(schedule('a',1,540,600),schedule('b',1,540,600));assert.equal(recommend(d,['a','b','c'],opts({from:540,to:600,mode:'all'})).length,0);const best=recommend(d,['a','b','c'],opts({from:540,to:600,mode:'max'}));assert.deepEqual(best[0].attending,['a','b']);assert.deepEqual(best[0].unknown,['c'])});

test('겹친 후보의 슬롯을 재사용해도 날짜별 예외와 회의 점유를 반영한다',()=>{
 const data=empty();
 data.confirmations.push(...['a','b'].map(member_id=>({member_id,start_date:'2026-10-12',end_date:'2026-10-13'})));
 data.schedules.push(schedule('a',1,540,570,'avoid','avoid'));
 data.meetings.push({status:'confirmed',attendees:['b'],start_at:'2026-10-12T10:00:00',end_at:'2026-10-12T10:30:00'});
 const results=recommend(data,['a','b'],opts({endDate:'2026-10-13',mode:'max',to:660,overlap:true,includeAvoid:true,topN:10}));
 assert.deepEqual(results.map(({date,start,attending,avoidCount})=>[date,start,attending,avoidCount]),[
  ['2026-10-13','09:00',['a','b'],0],['2026-10-13','09:30',['a','b'],0],['2026-10-13','10:00',['a','b'],0],
  ['2026-10-12','09:00',['a','b'],1],['2026-10-12','09:30',['a'],0],['2026-10-12','10:00',['a'],0],
 ]);
});
