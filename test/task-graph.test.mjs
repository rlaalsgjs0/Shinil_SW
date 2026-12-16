import test from 'node:test';
import assert from 'node:assert/strict';
import {taskOrder,CycleException} from '../server/task-graph.mjs';
const tasks=['c','b','a','isolated'].map(id=>({id}));
const edges=[{task_id:'c',predecessor_id:'b'},{task_id:'b',predecessor_id:'a'}];
test('predecessors come first and isolated tasks remain',()=>{
 const order=taskOrder(tasks,edges);
 assert.equal(order.length,4);
 assert.ok(order.indexOf('a')<order.indexOf('b'));
 assert.ok(order.indexOf('b')<order.indexOf('c'));
});
test('cycles and missing nodes are rejected',()=>{
 assert.throws(()=>taskOrder(tasks,[...edges,{task_id:'a',predecessor_id:'c'}]),CycleException);
 assert.throws(()=>taskOrder(tasks,[{task_id:'a',predecessor_id:'missing'}]),/Unknown task/);
});
