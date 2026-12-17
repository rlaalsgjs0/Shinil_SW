import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisView} from '../public/features/project-analysis.js';

const data={today:'2026-12-18',days:7,counts:{overdue:1,soon:0,blocked:0,unassigned:0,noDeadline:0},summary:{progress:.5},change:null,trend:[],workload:[],risks:[]};
test('project analysis defaults to collapsed with an accessible toggle',()=>{
 const html=analysisView(data);
 assert.match(html,/aria-controls="project-analysis-body" aria-expanded="false" aria-label="프로젝트 분석 펼치기"/);
 assert.match(html,/id="project-analysis-body" class="analysis-body" hidden>/);
 assert.match(html,/최근 7일 진행률 추이/);
});
test('expanded analysis retains data and correct disclosure controls',()=>{
 const html=analysisView(data,{open:true});
 assert.match(html,/aria-expanded="true" aria-label="프로젝트 분석 접기"/);
 assert.match(html,/id="project-analysis-body" class="analysis-body">/);
 assert.match(html,/50%/);
 assert.match(html,/팀원별 업무 부담/);
});
test('loading analysis supports both states',()=>{
 assert.match(analysisView(null),/class="analysis-body" hidden>/);
 assert.match(analysisView(null,{open:true}),/class="analysis-body"><p class="muted">분석 정보를 불러오는 중…/);
});
