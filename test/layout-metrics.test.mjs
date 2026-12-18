import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutMetrics} from '../public/shared/layout-metrics.js';

function box(height=0){
 const values=new Map();
 return {
  height, values,
  getBoundingClientRect(){return {height:this.height};},
  style:{getPropertyValue:key=>values.get(key)??'',setProperty:(key,value)=>values.set(key,value)},
 };
}

test('layout clearance measures actual chrome heights and reconnects on rerender',()=>{
 const root=box(), nav=box(53.25), header=box(53.5), modal=box();
 modal.querySelector=selector=>{assert.equal(selector,':scope > header');return header;};
 let observer;
 class MockObserver {
  constructor(callback){this.callback=callback;this.targets=[];observer=this;}
  observe(target,options){assert.deepEqual(options,{box:'border-box'});this.targets.push(target);}
  disconnect(){this.targets=[];}
 }
 const sync=createLayoutMetrics(root,MockObserver);
 sync(nav,modal);
 assert.deepEqual(observer.targets,[nav,header]);
 assert.equal(root.values.get('--mobile-nav-height'),'54px');
 assert.equal(modal.values.get('--modal-header-height'),'54px');
 nav.height=106.4;header.height=142;
 observer.callback();
 assert.equal(root.values.get('--mobile-nav-height'),'107px');
 assert.equal(modal.values.get('--modal-header-height'),'142px');
 // The mobile menu is display:none at the desktop breakpoint.
 nav.height=0;observer.callback();
 assert.equal(root.values.get('--mobile-nav-height'),'0px');
 const replacement=box(70);
 sync(replacement,null);
 assert.deepEqual(observer.targets,[replacement]);
 assert.equal(root.values.get('--mobile-nav-height'),'70px');
 header.height=200;observer.callback();
 assert.equal(modal.values.get('--modal-header-height'),'142px','detached dialog is no longer updated');
 sync(null,null);
 assert.deepEqual(observer.targets,[]);
 assert.equal(root.values.get('--mobile-nav-height'),'0px','login view has no mobile menu');
});

test('initial layout clearance also works without ResizeObserver',()=>{
 const root=box(),nav=box(52),modal=box(),header=box(81);
 modal.querySelector=()=>header;
 const sync=createLayoutMetrics(root,null);
 sync(nav,modal);
 assert.equal(root.values.get('--mobile-nav-height'),'52px');
 assert.equal(modal.values.get('--modal-header-height'),'81px');
});

test('layout metrics module is available as a browser JavaScript resource',async()=>{
 const {openDb}=await import('../db.mjs');
 const {startTestApp}=await import('./support/http.mjs');
 const db=openDb(':memory:'), app=await startTestApp(db);
 try {
  const response=await fetch(app.base+'/shared/layout-metrics.js');
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/text\/javascript/);
  assert.match(await response.text(),/export function createLayoutMetrics/);
 } finally {
  await app.close();db.close();
 }
});
