import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isIntercepted,placeWidgets,moveWidget} from '../synthesis/dashboard/geometry.mjs';
test('adjacent widgets do not overlap',()=>assert.equal(isIntercepted({x:0,y:0,w:2,h:1},{x:2,y:0,w:2,h:1}),false));
test('placement resolves collision',()=>{const a=placeWidgets([{id:'a',x:0,y:0,w:2,h:1},{id:'b',x:0,y:0,w:2,h:1}],4);assert.equal(a[1].x,2);});
test('move prioritizes moved widget',()=>{const a=moveWidget([{id:'a',x:0,y:0,w:2,h:1},{id:'b',x:2,y:0,w:2,h:1}],'b',{x:0,y:0},4);assert.equal(a[1].x,0);assert.equal(isIntercepted(...a),false);});
test('bounded grid rejects overflow',()=>assert.throws(()=>placeWidgets([{id:'a',w:2,h:1},{id:'b',w:2,h:1}],2,1)));
