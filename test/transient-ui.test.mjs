import {test} from 'node:test';
import assert from 'node:assert/strict';
import {helpPlacement} from '../public/shared/transient-ui.js';
const viewport={left:16,right:304,top:16,bottom:480};
test('help remains within the viewport on either inline edge',()=>{
 const panel={width:260,height:90};
 assert.deepEqual(helpPlacement({left:270,top:40,bottom:84},viewport,panel,8),{left:44,top:92,width:260,height:90});
 assert.deepEqual(helpPlacement({left:0,top:40,bottom:84},viewport,panel,8),{left:16,top:92,width:260,height:90});
});
test('long help chooses the roomier side and reserves scrolling space',()=>{
 const panel={width:330,height:600};
 assert.deepEqual(helpPlacement({left:100,top:360,bottom:404},viewport,panel,8),{left:16,top:16,width:288,height:336});
 assert.deepEqual(helpPlacement({left:100,top:30,bottom:74},viewport,panel,8),{left:16,top:82,width:288,height:398});
});
