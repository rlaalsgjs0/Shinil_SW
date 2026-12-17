import {mountActivity} from './activity.mjs';
import {mountAccess} from './access.mjs';
import {mountSettings} from './settings.mjs';
import {createLegacyClient} from './legacy-client.mjs';
import {loadProjectData} from './project-data.mjs';
const demo=new URLSearchParams(location.search).get('demo')==='1';
if(demo){document.querySelector("#version-original").href="/demo";document.querySelector("#version-preview").href="/synthesis/ui/workspace.html?demo=1";}
const client=createLegacyClient({demo});
let generation=0;
import {mountTasks} from './tasks.mjs';
import {mountMeetings} from './meetings.mjs';
import {mountSchedule} from './schedule.mjs';
import {mountDashboard} from './dashboard.mjs';
const pages={activity:['알림 및 활동','프로젝트 활동과 개인 알림'],settings:['설정','프로젝트 및 계정 관리'],dashboard:['대시보드','프로젝트 현황 및 위젯'],schedule:['일정','팀 일정 및 캘린더'],meetings:['회의','가능 시간 및 회의 추천'],tasks:['과제','업무 상태 및 의존 관계']};
const root=document.querySelector('#page-body');
let current=null,polling=false,dirty=false,loadFailed=false;
async function loadPage(key){
 if(key==='dashboard'||key==='tasks')return loadProjectData(client);
 const me=await client.me();
 if(!me?.project_id)return null;
 const id=me.project_id;
 const records=key==='schedule'?client.schedules(id):
  key==='meetings'?client.meetings(id):key==='activity'?client.notifications(id):null;
 const [project,data]=await Promise.all([client.project(id),records]);
 return {project,data};
}
async function render(){
 const request=++generation,key=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'dashboard';
 const [title]=pages[key];
 current=null;
 loadFailed=false;
 dirty=false;
 document.querySelector('#workspace-update')?.remove();
 document.querySelector('#page-title').textContent=title;
 document.title=title+' | TeamTime';
 for(const a of document.querySelectorAll('.tt-nav a')){
  if(a.hash==='#'+key)a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
 root.textContent='프로젝트 데이터 불러오는 중';
 try{
  const data=await loadPage(key);
  if(request!==generation)return;
  if(!data){mountAccess(root,client,render);return;}
  const {project,data:records}=data;
  current={key,snapshot:JSON.stringify(data)};
  if(key==='activity')mountActivity(root,project,client,n=>{
   if(request===generation)document.querySelector('#activity-link').textContent=n?'알림 ('+n+')':'알림';
  });
  else if(key==='settings')mountSettings(root,project,client,{demo});
  else if(key==='schedule')mountSchedule(root,records,project,client);
  else if(key==='meetings')current.checkScheduleUpdates=mountMeetings(root,project,records,client);
  else if(key==='tasks')mountTasks(root,data,client);
  else mountDashboard(root,data,{demo});
 }catch{
  if(request===generation){
   current=null;
   loadFailed=true;
   root.textContent='데이터를 불러오지 못했습니다. ';
   const retry=document.createElement('button');
   retry.type='button';retry.textContent='다시 불러오기';retry.onclick=render;
   root.append(retry);
  }
 }
}
root.addEventListener('input',()=>{dirty=true;});
async function checkForUpdates(){
 if(!current||polling||document.hidden)return;
 const view=current,noticeVisible=Boolean(document.querySelector('#workspace-update'));
 if(noticeVisible&&!view.checkScheduleUpdates)return;
 polling=true;
 try{
  const [data]=await Promise.all([
   noticeVisible?null:loadPage(view.key),
   view.checkScheduleUpdates?.().catch(()=>{}),
  ]);
  if(noticeVisible||view!==current||JSON.stringify(data)===view.snapshot)return;
  const notice=document.createElement('div');
  notice.id='workspace-update';
  notice.className='tt-card tt-card-body';
  const message=document.createElement('p');
  message.setAttribute('role','status');
  message.textContent='프로젝트에 변경 사항이 있습니다. 새로고침하면 최신 정보를 볼 수 있습니다.';
  const refresh=document.createElement('button');
  refresh.type='button';
  refresh.textContent='변경 사항 불러오기';
  refresh.onclick=()=>{
   if(!dirty||window.confirm('저장하지 않은 입력이 있다면 사라집니다. 최신 정보를 불러올까요?'))render();
  };
  notice.append(message,refresh);
  root.before(notice);
 }catch{
  // Leave the current view and its inputs intact until the next check.
 }finally{polling=false;}
}
setInterval(checkForUpdates,15_000);
window.addEventListener('hashchange',render);
document.querySelector('.tt-nav').addEventListener('click',event=>{
 const link=event.target.closest('a');
 if(!loadFailed||!link||link.getAttribute('aria-current')!=='page')return;
 event.preventDefault();
 render();
});
document.querySelector('a[href="#content"]').addEventListener('click',event=>{
 event.preventDefault();
 const content=document.querySelector('#content');
 content.focus();
 content.scrollIntoView({block:'start'});
});
render();
document.querySelector('#theme').addEventListener('click',e=>{const dark=document.body.dataset.theme!=='dark';document.body.dataset.theme=dark?'dark':'light';e.currentTarget.setAttribute('aria-pressed',String(dark));e.currentTarget.textContent=dark?'라이트 모드':'다크 모드';});
