import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendMeetings} from '../synthesis/scheduling/recommend.mjs';
test('ranks common availability first and distinguishes unknown',()=>{const result=recommendMeetings([{id:'a',ranges:[{start:0,end:20}]},{id:'b',ranges:[{start:10,end:20}]},{id:'c',ranges:null}],{start:0,end:20},{duration:10});assert.equal(result[0].start,10);assert.deepEqual(result[0].available,['a','b']);assert.deepEqual(result[0].unknown,['c']);assert.deepEqual(result[1].unavailable,['b']);});
test('merges adjacent availability',()=>assert.equal(recommendMeetings([{id:'a',ranges:[{start:0,end:5},{start:5,end:10}]}],{start:0,end:10},{duration:10}).length,1));
test('rejects zero step',()=>assert.throws(()=>recommendMeetings([],{start:0,end:10},{duration:5,step:0})));
