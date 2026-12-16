import test from 'node:test';
import assert from 'node:assert/strict';
import {taskBoard} from '../server/task-board.mjs';
test('board excludes parent summaries and groups blocked leaf tasks',()=>{
 const tasks=[{id:'p',status:null},{id:'a',status:'doing'},{id:'b',status:'todo',blocked_by:['a']},{id:'c',status:'done',blocked_by:['a']},{id:'d',status:'unassigned'}];
 const board=taskBoard(tasks);
 assert.deepEqual(board.doing,['a']);
 assert.deepEqual(board.blocked,['b']);
 assert.deepEqual(board.done,['c']);
 assert.deepEqual(board.unassigned,['d']);
 assert.equal(tasks[2].status,'todo');
});
