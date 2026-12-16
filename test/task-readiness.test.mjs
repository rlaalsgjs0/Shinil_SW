import test from 'node:test';
import assert from 'node:assert/strict';
import {taskReadiness} from '../server/task-readiness.mjs';
test('readiness follows dependencies and child completion',()=>{
 const tasks=[{id:'a'},{id:'child',parent_id:'a'},{id:'b'},{id:'c'}];
 const roles=[{task_id:'child',member_id:'m',status:'doing'}];
 const edges=[{task_id:'b',predecessor_id:'a'},{task_id:'c',predecessor_id:'b'}];
 let state=taskReadiness(tasks,roles,edges);
 assert.equal(state.get('b').ready,false);
 assert.deepEqual(state.get('c').blocked_by,['b','a']);
 roles[0].status='done';
 state=taskReadiness(tasks,roles,edges);
 assert.equal(state.get('a').dependency_state,'complete');
 assert.equal(state.get('b').ready,true);
 assert.deepEqual(state.get('c').blocked_by,['b']);
});
