import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateTasks,transition,summarize} from '../synthesis/tasks/workflow.mjs';
const tasks=[{id:'a',status:'review',dependsOn:[]},{id:'b',status:'ready',dependsOn:['a']}];
test('blocked task cannot start',()=>assert.throws(()=>transition(tasks,'b','doing'),/Blocked/));
test('completion unlocks successor',()=>{const next=transition(tasks,'a','done');assert.deepEqual(summarize(next).actionable,['b']);assert.equal(summarize(next).progress,.5);});
test('cycles rejected',()=>assert.throws(()=>validateTasks([{id:'a',status:'ready',dependsOn:['a']}]),/Circular/));
test('missing dependencies rejected',()=>assert.throws(()=>validateTasks([{id:'a',status:'ready',dependsOn:['b']}]),/Unknown/));
