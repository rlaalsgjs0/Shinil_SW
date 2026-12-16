import {mountActivity} from './activity.mjs';
import {mountAccess} from './access.mjs';
import {mountSettings} from './settings.mjs';
import {createLegacyClient} from './legacy-client.mjs';
import {loadProjectData} from './project-data.mjs';
import {renderLiveOverview,renderLiveCalendar} from './live-overview.mjs';
const demo=new URLSearchParams(location.search).get('demo')==='1';
if(demo){document.querySelector("#version-original").href="/demo";document.querySelector("#version-preview").href="/synthesis/ui/workspace.html?demo=1";}
const client=createLegacyClient({demo});
let generation=0;
import {mountTasks} from './tasks.mjs';
import {mountMeetings} from './meetings.mjs';
import {mountSchedule} from './schedule.mjs';
import {mountDashboard} from './dashboard.mjs';
const pages={activity:['알림 및 활동','프로젝트 활동과 개인 알림'],settings:['설정','프로젝트 및 계정 관리'],dashboard:['대시보드','프로젝트 현황 및 위젯'],schedule:['일정','팀 일정 및 캘린더'],meetings:['회의','가능 시간 및 회의 추천'],tasks:['과제','업무 상태 및 의존 관계']};
async function render(){const request=++generation;const key=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'dashboard';const [title,description]=pages[key];document.querySelector('#page-title').textContent=title;document.querySelector('#page-body').textContent=description+' · 기능 연결 준비 중';document.title=title+' | TeamTime';for(const a of document.querySelectorAll('.tt-nav a')){if(a.hash==='#'+key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}{const root=document.querySelector('#page-body');root.textContent='프로젝트 데이터 불러오는 중';try{if(key==='activity'){const me=await client.me();if(request!==generation)return;if(!me?.project_id){mountAccess(root,client,render);return;}const project=await client.project(me.project_id);if(request===generation)mountActivity(root,project,client,n=>{if(request===generation)document.querySelector('#activity-link').textContent=n?'알림 ('+n+')':'알림';});return;}if(key==='settings'){const me=await client.me();if(request!==generation)return;if(!me?.project_id){mountAccess(root,client,render);return;}const project=await client.project(me.project_id);if(request===generation)mountSettings(root,project,client,{demo});return;}if(key==='schedule'||key==='meetings'){const me=await client.me();if(request!==generation)return;if(!me?.project_id){mountAccess(root,client,render);return;}const [project,records]=await Promise.all([client.project(me.project_id),key==='schedule'?client.schedules(me.project_id):client.meetings(me.project_id)]);if(request===generation){if(key==='schedule')mountSchedule(root,records,project,client);else mountMeetings(root,project,records,client);}return;}const data=await loadProjectData(client);if(request!==generation)return;if(data){if(key==='dashboard')mountDashboard(root,data,{demo});else mountTasks(root,data,client);}else mountAccess(root,client,render);}catch{if(request===generation)root.textContent='데이터를 불러오지 못했습니다. 기존 화면에서 다시 접속하세요.';}}}
window.addEventListener('hashchange',render);render();
document.querySelector('#theme').addEventListener('click',e=>{const dark=document.body.dataset.theme!=='dark';document.body.dataset.theme=dark?'dark':'light';e.currentTarget.setAttribute('aria-pressed',String(dark));e.currentTarget.textContent=dark?'라이트 모드':'다크 모드';});
