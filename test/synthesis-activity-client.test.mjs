import test from 'node:test';
import assert from 'node:assert/strict';
import {createLegacyClient} from '../synthesis/ui/legacy-client.mjs';
for(const demo of [false,true])test('activity API contracts demo='+demo,async()=>{
 const calls=[];const client=createLegacyClient({demo,fetcher:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>[]};}});
 await client.notifications('project');await client.audit('project');await client.readNotification('project','notification');
 const base=(demo?'/demo/api':'/api')+'/projects/project';
 assert.deepEqual(calls.map(x=>x.url),[base+'/notifications',base+'/audit',base+'/notifications/notification/read']);
 assert.equal(calls[0].options.method,undefined);assert.equal(calls[1].options.method,undefined);
 assert.equal(calls[2].options.method,'POST');assert.equal(calls[2].options.body,'{}');
 assert.ok(calls.every(x=>x.options.credentials==='same-origin'));
});
