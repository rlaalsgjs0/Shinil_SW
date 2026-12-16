import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyProjectEvent} from '../synthesis/projects/events.mjs';
const project={members:[{id:'a'}],tasks:[{id:'x',status:'review',dependsOn:[]},{id:'y',status:'ready',dependsOn:['x'],assignee:'a'}]};
const event={id:'e1',expectedRevision:0,type:'task.transition',taskId:'x',status:'done'};
test('completion emits ordered events',()=>{const v=applyProjectEvent(project,event);assert.deepEqual(v.events.map(e=>e.type),['task.changed','task.unblocked','project.progress.changed','dashboard.invalidated']);assert.equal(v.events[1].recipient,'a');assert.equal(v.overview.progress.progress,.5);assert.equal(project.tasks[0].status,'review');});
test('replay does not emit duplicates',()=>{const v=applyProjectEvent(project,event);assert.deepEqual(applyProjectEvent(v.project,event).events,[]);});
test('stale revision rejected',()=>assert.throws(()=>applyProjectEvent(project,{...event,expectedRevision:1}),/Revision conflict/));
