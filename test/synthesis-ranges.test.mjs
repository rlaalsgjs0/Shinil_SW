import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rangesIntersect,rangeContainsMarker,commonAvailability} from '../synthesis/scheduling/ranges.mjs';
test('adjacent intervals do not overlap',()=>assert.equal(rangesIntersect({start:0,end:5},{start:5,end:10}),false));
test('end is exclusive',()=>assert.equal(rangeContainsMarker({start:0,end:5},5),false));
test('common availability merges overlapping intervals',()=>assert.deepEqual(commonAvailability([[{start:0,end:8},{start:5,end:10}],[{start:3,end:9}]],{start:0,end:12}),[{start:3,end:9}]));
test('no members yields no recommendation',()=>assert.deepEqual(commonAvailability([],{start:0,end:12}),[]));
