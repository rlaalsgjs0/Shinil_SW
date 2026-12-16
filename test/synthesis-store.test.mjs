import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openProjectStore} from '../synthesis/projects/store.mjs';
test('persists snapshots and outbox across reopen',()=>{const dir=mkdtempSync(join(tmpdir(),'teamtime-'));let s;try{const path=join(dir,'db.sqlite');s=openProjectStore(path);s.create('p',{members:[],tasks:[{id:'a',status:'review',dependsOn:[]}]});const event={id:'e',expectedRevision:0,type:'task.transition',taskId:'a',status:'done'};s.apply('p',event);s.close();s=openProjectStore(path);assert.equal(s.get('p').revision,1);assert.equal(s.pending('p').length,3);assert.equal(s.apply('p',event).events.length,0);assert.equal(s.acknowledge('p','e:0'),1);assert.equal(s.pending('p').length,2);assert.throws(()=>s.apply('p',{...event,id:'e2'}));assert.equal(s.get('p').revision,1);}finally{s?.close();rmSync(dir,{recursive:true,force:true});}});
