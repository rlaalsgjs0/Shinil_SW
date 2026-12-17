import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,renderWidgetLayout} from '../public/features/dashboard/layout.js';
const widgets=[
 {id:'progress',title:'전체 진행률',size:1,html:'<section>25%</section>'},
 {id:'analysis',title:'프로젝트 분석',size:3,hidden:true,html:'<section>분석</section>'}
];
test('default layout hides optional widgets but exposes them in edit mode',()=>{
 globalThis.localStorage={getItem:()=>null};
 assert.match(renderWidgetLayout(widgets,'demo',false),/data-widget-id="progress"/);
 assert.doesNotMatch(renderWidgetLayout(widgets,'demo',false),/data-widget-id="analysis"/);
 assert.match(renderWidgetLayout(widgets,'demo',true),/data-widget-id="analysis"/);
});
test('saved preferences preserve layout order, visible optional widgets and supported sizes',()=>{
 const result=normalize(widgets,[{id:'analysis',size:6,hidden:false},{id:'progress',size:99,hidden:true},{id:'unknown',size:1}]);
 assert.deepEqual(result.map(({id,size,hidden})=>({id,size,hidden})),[{id:'analysis',size:6,hidden:false},{id:'progress',size:1,hidden:true}]);
});
test('new widgets use defaults without altering saved preferences',()=>{
 const result=normalize(widgets,[{id:'progress',size:2,hidden:false}]);
 assert.equal(result[0].size,2);
 assert.equal(result[1].hidden,true);
});
