import test from 'node:test';
import assert from 'node:assert/strict';
import {recommend,windowState} from '../public/shared/meeting-recommendation.js';
import {hhmm} from '../public/shared/availability.js';
test('intersection optimization preserves exhaustive recommendation results',()=>{
 const date='2026-12-28', selected=['a','b','c'];
 let seed=17;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%7);
 for(let trial=0;trial<40;trial++){
  const data={schedules:[],exceptions:[],meetings:[],confirmations:[]};
  for(const member_id of selected)for(let n=540;n<780;n+=30){
   const status=['available','available','available','unavailable','avoid',null,null][rand()];
   if(status)data.schedules.push({member_id,kind:'date',date,start_min:n,end_min:n+30,status});
  }
  for(const mode of ['all','partial'])for(const includeAvoid of [false,true])for(const duration of [30,60,90]){
   const required=mode==='partial'?['b']:[];
   const expected=[];
   for(let n=540;n+duration<=780;n+=30){
    const states=selected.map(id=>({id,...windowState(data,id,date,n,duration,includeAvoid)}));
    const attending=states.filter(s=>s.status==='available').map(s=>s.id);
    if(!attending.length||required.some(id=>!attending.includes(id))||(mode==='all'&&attending.length!==selected.length))continue;
    expected.push({date,start:hhmm(n),end:hhmm(n+duration),startMin:n,endMin:n+duration,attending,unavailable:states.filter(s=>s.status==='unavailable').map(s=>s.id),unknown:states.filter(s=>s.status==='unknown').map(s=>s.id),avoidCount:states.filter(s=>s.avoided).length,total:selected.length});
   }
   expected.sort((a,b)=>b.attending.length-a.attending.length||a.avoidCount-b.avoidCount||a.startMin-b.startMin);
   assert.deepEqual(recommend(data,selected,{startDate:date,endDate:date,from:540,to:780,duration,mode,required,includeAvoid,overlap:true,topN:100}),expected);
  }
 }
});
