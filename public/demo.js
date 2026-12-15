import { addDays, hhmm } from './shared/availability.js';
import { recommend } from './shared/meeting-recommendation.js';

const form=document.querySelector('#demo-form');
const schedules=document.querySelector('#demo-schedules');
const results=document.querySelector('#demo-results');
const date=addDays(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),1);
const members=[['me','나'],['research','조사 담당'],['design','디자인 담당']];
const exampleBlocks=[['research',540,600],['design',660,720]];

document.querySelector('#demo-date').textContent=`${date} · 09:00–12:00 (한국 시간)`;

function updateSchedule(){
 const busy=form.elements.busy.value;
 const blocks=busy===''?exampleBlocks:[['me',Number(busy),Number(busy)+60],...exampleBlocks];
 schedules.replaceChildren(...members.map(([id,name])=>{
  const item=document.createElement('li');
  const block=blocks.find(([member])=>member===id);
  item.textContent=`${name} · ${block?`막힌 시간 ${hhmm(block[1])}–${hhmm(block[2])}`:'막힌 시간 없음'}`;
  return item;
 }));
 return blocks.map(([member_id,start_min,end_min])=>({member_id,start_min,end_min,date,kind:'date',status:'unavailable'}));
}

form.addEventListener('change',()=>{
 updateSchedule();
 results.hidden=true;
});
form.addEventListener('submit',event=>{
 event.preventDefault();
 const data={
  schedules:updateSchedule(),exceptions:[],meetings:[],
  confirmations:members.map(([member_id])=>({member_id,start_date:date,end_date:date})),
 };
 const items=recommend(data,members.map(([id])=>id),{
  startDate:date,endDate:date,from:540,to:720,duration:Number(form.elements.duration.value),weekends:true,
 });
 const heading=document.createElement('h2');
 heading.textContent='추천 결과';
 const details=document.createElement(items.length?'ul':'p');
 if(items.length){
  for(const {start,end,attending} of items){
   const item=document.createElement('li');
   item.textContent=`${start}–${end} · ${attending.length}명 참석 가능`;
   details.append(item);
  }
 }else{
  details.textContent='세 명이 함께 가능한 시간이 없습니다. 막힌 시간을 바꾸거나 회의 길이를 줄여 보세요.';
 }
 results.replaceChildren(heading,details);
 results.hidden=false;
});
updateSchedule();
