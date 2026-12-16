import test from 'node:test';
import assert from 'node:assert/strict';
import {expandWeekly} from '../public/shared/fullcalendar-recurrence.js';
import {scheduleSegments} from '../public/shared/availability.js';
test('weekly recurrence crosses month and excludes end date',()=>{
 assert.deepEqual(expandWeekly([1,3],540,'2026-12-28','2027-01-04').map(d=>d.toISOString()),['2026-12-28T09:00:00.000Z','2026-12-30T09:00:00.000Z']);
});
test('overnight recurrence respects originating date exception',()=>{
 const item={member_id:'m',kind:'weekly',day:1,start_min:1380,end_min:1500};
 const data={schedules:[item],exceptions:[]};
 assert.deepEqual(scheduleSegments(data,'m','2026-12-29'),[{item,start:-60,end:60,continuation:true}]);
 data.exceptions.push({member_id:'m',date:'2026-12-28'});
 assert.deepEqual(scheduleSegments(data,'m','2026-12-29'),[]);
});
