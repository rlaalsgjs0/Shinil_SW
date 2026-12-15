import test from 'node:test';
import assert from 'node:assert/strict';
import { progress,taskStatus } from '../server/task-progress.mjs';

test('말단 역할만 평균하고 상태를 계산한다',()=>{const tasks=[{id:'parent',parent_id:null},{id:'x',parent_id:'parent'},{id:'y',parent_id:'parent'}],roles=[{task_id:'x',status:'done',member_id:'a'},{task_id:'x',status:'todo',member_id:'b'},{task_id:'y',status:'done',member_id:'a'}];assert.equal(progress(tasks,roles),.75);assert.equal(progress([],[]),null);assert.equal(taskStatus([{status:'review',member_id:'a'},{status:'done',member_id:'b'}]),'review');assert.equal(taskStatus([]),'unassigned');assert.equal(taskStatus([{status:'todo',member_id:null}]),'unassigned')});
