import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSlotsWithDateRanges as slots} from '../public/shared/cal-slot-engine.js';
test('deduplicates overlapping ranges and requires full duration',()=>{
 assert.deepEqual(slots({dateRanges:[{start:570,end:660},{start:540,end:630}],frequency:30,eventLength:60}),[{start:540,end:600},{start:570,end:630},{start:600,end:660}]);
});
test('preserves start alignment and midnight boundary',()=>{
 assert.deepEqual(slots({dateRanges:[{start:1355,end:1440}],frequency:30,eventLength:60}),[{start:1355,end:1415}]);
 assert.throws(()=>slots({dateRanges:[],frequency:0,eventLength:60}),RangeError);
});
