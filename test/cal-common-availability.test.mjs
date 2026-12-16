import test from 'node:test';
import assert from 'node:assert/strict';
import {intersect,availableRanges} from '../public/shared/cal-common-availability.js';
import {recommend} from '../public/shared/meeting-recommendation.js';
test('three-way intersection and touching boundaries',()=>{
 assert.deepEqual(intersect([[{start:0,end:90}],[{start:30,end:120}],[{start:60,end:100}]]),[{start:60,end:90}]);
 assert.deepEqual(intersect([[{start:0,end:30}],[{start:30,end:60}]]),[]);
});
test('avoid policy and unknown gaps',()=>{
 const read=n=>({0:'available',30:'avoid',60:'unknown',90:'available'})[n];
 assert.deepEqual(availableRanges(read,0,120,true),[{start:0,end:60},{start:90,end:120}]);
 assert.deepEqual(availableRanges(read,0,120,false),[{start:0,end:30},{start:90,end:120}]);
});
test('required attendee common availability limits recommendations',()=>{
 const date='2026-12-28';
 const data={schedules:[{member_id:'b',kind:'date',date,status:'unavailable',start_min:540,end_min:600}],exceptions:[],meetings:[],confirmations:['a','b'].map(member_id=>({member_id,start_date:date,end_date:date}))};
 const opts={startDate:date,endDate:date,from:540,to:660,duration:60,mode:'partial',required:['b']};
 assert.deepEqual(recommend(data,['a','b'],opts).map(x=>x.startMin),[600]);
});
