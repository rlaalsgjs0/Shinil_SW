import test from 'node:test';
import assert from 'node:assert/strict';
import {searchProject,searchResults} from '../public/features/search.js';
const state={me:{id:'m'},tasks:{tasks:[{title:'<Alpha>',description:'Report'}]},meetings:[{title:'Alpha meeting'}],schedules:{schedules:[{member_id:'m',title:'Alpha study'},{member_id:'other',title:'Alpha private'}]},project:{members:[{active:true,nickname:'Alpha member'},{active:false,nickname:'Alpha inactive'}]}};
test('search matches multiple terms and limits personal schedules',()=>{
 assert.equal(searchProject(state,'ALPHA').length,4);
 assert.equal(searchProject(state,'alpha report').length,1);
 assert.equal(searchProject(state,'private').length,0);
 assert.equal(searchProject(state,'inactive').length,0);
 assert.equal(searchProject(state,' ').length,0);
});
test('search escapes markup and links to relevant section',()=>{
 const html=searchResults(state,'alpha report');
 assert.match(html,/&lt;Alpha&gt;/);
 assert.match(html,/data-tab="tasks"/);
 assert.doesNotMatch(html,/<Alpha>/);
});
