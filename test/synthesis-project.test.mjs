import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectOverview} from '../synthesis/projects/overview.mjs';
import {transition} from '../synthesis/tasks/workflow.mjs';
const project={members:[{id:'a',ranges:[{start:0,end:20}]},{id:'b',ranges:[{start:10,end:20}]}],tasks:[{id:'t1',assignee:'a',status:'review',dependsOn:[]},{id:'t2',assignee:'b',status:'ready',dependsOn:['t1']}]};
test('project combines workload, meetings and geometry',()=>{const v=projectOverview(project,{window:{start:0,end:20},meeting:{duration:10}});assert.equal(v.workload[1].blocked,1);assert.equal(v.recommendations[0].start,10);assert.equal(v.widgets.length,3);});
test('completion updates project overview',()=>{const v=projectOverview({...project,tasks:transition(project.tasks,'t1','done')});assert.equal(v.progress.progress,.5);assert.equal(v.workload[1].blocked,0);assert.deepEqual(v.progress.actionable,['t2']);});
test('unknown assignee rejected',()=>assert.throws(()=>projectOverview({...project,tasks:[{id:'x',status:'ready',dependsOn:[],assignee:'unknown'}]})));
