import test from 'node:test';
import assert from 'node:assert/strict';
import {areIntervalsOverlapping as overlaps} from '../public/shared/date-fns-overlap.js';
import {recommend} from '../public/shared/meeting-recommendation.js';
test('adjacent, reversed and overlapping intervals',()=>{
 assert.equal(overlaps({start:0,end:30},{start:30,end:60}),false);
 assert.equal(overlaps({start:30,end:0},{start:20,end:60}),true);
 assert.equal(overlaps({start:0,end:30},{start:30,end:60},{inclusive:true}),true);
});
test('recommendation preserves adjacent windows and excludes overlaps',()=>{
 const date='2026-12-28';
 const data={schedules:[],exceptions:[],meetings:[],confirmations:['a','b'].map(member_id=>({member_id,start_date:date,end_date:date}))};
 const opts={startDate:date,endDate:date,from:540,to:660,duration:60,required:['b'],topN:5};
 assert.deepEqual(recommend(data,['a','b'],opts).map(x=>x.startMin),[540,600]);
 assert.deepEqual(recommend(data,['a','b'],{...opts,overlap:true}).map(x=>x.startMin),[540,570,600]);
});
