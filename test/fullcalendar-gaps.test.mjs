import test from 'node:test';
import assert from 'node:assert/strict';
import {uncoveredMinutes} from '../public/shared/fullcalendar-gaps.js';
import {slotState} from '../public/shared/availability.js';
test('clips, merges overlapping and adjacent intervals without mutating input',()=>{
 const intervals=[{start:20,end:40},{start:-5,end:10},{start:10,end:25},{start:50,end:80}];
 const original=structuredClone(intervals);
 assert.deepEqual(uncoveredMinutes(intervals,0,60),[{start:40,end:50}]);
 assert.deepEqual(intervals,original);
});
test('meeting slot requires full coverage and rejects busy time',()=>{
 const item={member_id:'m',kind:'date',date:'2026-12-28',status:'available'};
 const data={schedules:[{...item,start_min:540,end_min:555},{...item,start_min:555,end_min:570}],exceptions:[],meetings:[],confirmations:[]};
 assert.equal(slotState(data,'m',item.date,540,570),'available');
 data.schedules[1].start_min=556;
 assert.equal(slotState(data,'m',item.date,540,570),'unknown');
 data.schedules.push({...item,status:'unavailable',start_min:550,end_min:560});
 assert.equal(slotState(data,'m',item.date,540,570),'unavailable');
});
