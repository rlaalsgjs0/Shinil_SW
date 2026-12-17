import {calendarWeek,addDays,weekday} from '../shared/availability.js';
import {weekAvailability} from '../shared/schedule-insights.js';
import {calendarTime} from '../calendar.js';
import {esc,dateNow,week,label,meetingGroup} from '../view.js';
import {dashboardCharts} from './dashboard/charts.js';

const duration=n=>n===0?'0분':[
 Math.floor(n/60)?Math.floor(n/60)+'시간':'',n%60?n%60+'분':''
].filter(Boolean).join(' ');
const rangeText=ranges=>ranges.map(({start,end})=>calendarTime(start)+'–'+calendarTime(end)).join(', ');
const link=(tab,title)=>`<button type="button" class="small link" data-tab="${tab}">${title} →</button>`;
const metric=(title,value,detail,extra='')=>`<section class="card team-summary-metric"><h2>${title}</h2><div class="stat">${value}</div><p class="muted tiny">${detail}</p>${extra}</section>`;

export function teamOverviewData(state,today,now){
 const members=state.project.members.filter(m=>m.active);
 const days=weekAvailability(state.schedules,members.map(m=>m.id),calendarWeek(today).startDate);
 const parents=new Set(state.tasks.tasks.map(t=>t.parent_id));
 const tasks=state.tasks.tasks.filter(t=>!parents.has(t.id));
 const open=tasks.filter(t=>t.status!=='done');
 const soon=open.filter(t=>t.due_date>=today&&t.due_date<=addDays(today,3));
 const late=open.filter(t=>t.due_date&&t.due_date<today);
 const deadlines=open.filter(t=>t.due_date).sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.title.localeCompare(b.title,'ko'));
 const meetings=state.meetings.filter(m=>['ongoing','upcoming'].includes(meetingGroup(m,now)))
  .sort((a,b)=>a.start_at.localeCompare(b.start_at));
 return {members,days,tasks,open,soon,late,deadlines,meetings};
}

function scheduleWidget(days,members,today){
 const first=days[0].date,last=days.at(-1).date;
 const legend=[['all','모두 가능'],['some','일부 가능'],['none','가능 없음'],['unknown','미입력 포함']];
 return `<section class="card team-overview-schedule" aria-labelledby="team-overview-schedule-title">
  <div class="row between team-summary-head"><h2 id="team-overview-schedule-title">주간 팀 시간표</h2><span class="muted tiny">${first.slice(5)} ~ ${last.slice(5)} · 전체 ${members.length}명</span>${link('team','팀 시간표 자세히 보기')}</div>
  ${members.length?`<div class="team-summary-heat" aria-label="30분 단위 팀 가용 시간">
   <div class="team-summary-heat-axis" aria-hidden="true"><span></span><div>${['00','06','12','18','24'].map(t=>`<span>${t}:00</span>`).join('')}</div><span></span></div>
   <ol class="team-summary-heat-days team-overview-week">${days.map(({date,slots,commonMinutes,unknownMinutes,ranges})=>`<li${date===today?' aria-current="date"':''}>
    <time datetime="${date}">${week[weekday(date)]} ${date.slice(8)}</time>
    <div class="team-summary-heat-track" role="img" aria-label="${esc(date+' 공통 가능: '+(rangeText(ranges)||'없음')+'; 미입력 포함 '+duration(unknownMinutes))}">
     ${slots.map(({available,unknown},index)=>`<span aria-hidden="true" class="heat-${unknown?'unknown':available===members.length?'all':available?'some':'none'}" title="${calendarTime(index*30)}–${calendarTime((index+1)*30)} · 가능 ${available}/${members.length}명 · 미입력 ${unknown}명"></span>`).join('')}
    </div><strong>${duration(commonMinutes)}</strong>
   </li>`).join('')}</ol>
   <div class="row tiny muted team-summary-legend">${legend.map(([key,title])=>`<span class="heat-legend"><i class="heat-${key}"></i>${title}</span>`).join('')}</div>
  </div>
  <details class="team-summary-ranges"><summary>요일별 공통 가능 시간대</summary><ul>${days.map(({date,ranges,unknownMinutes})=>`<li><b>${week[weekday(date)]} ${date.slice(5)}</b><span>${rangeText(ranges)||'확인된 공통 시간 없음'}${unknownMinutes?` <small class="muted">· 미입력 포함 ${duration(unknownMinutes)}</small>`:''}</span></li>`).join('')}</ul></details>`:'<p class="muted">활성 팀원이 없습니다.</p>'}
 </section>`;
}

function meetingWidget(meetings,now){
 return `<section class="card team-summary-list-card"><div class="row between team-summary-head"><h2>다가오는 회의</h2>${link('team','회의 보기')}</div>
  ${meetings.length?`<ul class="team-summary-list">${meetings.slice(0,4).map(m=>`<li><button type="button" class="link team-summary-item" data-action="open-meeting" data-id="${esc(m.id)}"><strong>${esc(m.title)}</strong><span class="muted tiny">${esc(m.start_at.slice(0,10))} · ${esc(m.start_at.slice(11,16))}–${m.end_at.slice(0,10)!==m.start_at.slice(0,10)?esc(m.end_at.slice(0,10))+' ':''}${esc(m.end_at.slice(11,16))} · ${m.attendees.length}명</span></button><span class="pill available">${meetingGroup(m,now)==='ongoing'?'진행 중':'확정'}</span></li>`).join('')}</ul>`:'<p class="muted">진행 중이거나 예정된 회의가 없습니다.</p>'}
  ${meetings.length>4?`<p class="muted tiny">외 ${meetings.length-4}건</p>`:''}
 </section>`;
}

function deadlineWidget(state,deadlines,today){
 return `<section class="card team-summary-list-card"><div class="row between team-summary-head"><h2>주요 과제·마감</h2>${link('tasks','과제 현황 자세히 보기')}</div>
  ${deadlines.length?`<ul class="team-summary-list">${deadlines.slice(0,5).map(t=>{
   const days=Math.round((Date.parse(t.due_date+'T12:00Z')-Date.parse(today+'T12:00Z'))/86400000);
   const owners=[...new Set(state.tasks.roles.filter(r=>r.task_id===t.id).map(r=>state.project.members.find(m=>m.id===r.member_id)?.nickname).filter(Boolean))];
   return `<li><button type="button" class="link team-summary-item" data-action="analysis-open-task" data-id="${esc(t.id)}"><strong>${esc(t.title)}</strong><span class="muted tiny">${esc(owners.join(', ')||'미배정')} · ${esc(label(t.status))} · ${esc(t.due_date)}</span></button><span class="pill ${days<0?'late':days<=3?'avoid':'unknown'}">${days<0?-days+'일 초과':days===0?'오늘':'D-'+days}</span></li>`;
  }).join('')}</ul>`:'<p class="muted">마감일이 있는 미완료 과제가 없습니다.</p>'}
  ${deadlines.length>5?`<p class="muted tiny">외 ${deadlines.length-5}개</p>`:''}
 </section>`;
}

export function renderTeamOverview(state,{today=dateNow(),now=Date.now()}={}){
 const {members,days,tasks,open,soon,late,deadlines,meetings}=teamOverviewData(state,today,now);
 const progress=state.tasks.progress==null?null:Math.round(state.tasks.progress*100);
 const [statusChart,memberChart]=dashboardCharts(state);
 const chart=html=>html.replace('<section class="card">','<section class="card team-summary-chart">').replace(/<\/section>$/,link('progress','진행 현황')+'</section>');
 return `<div class="team-overview team-summary">
  <div class="team-summary-kpis">
   ${metric('전체 진행률',progress===null?'—':progress+'%',tasks.length?'담당 역할 완료 기준':'등록된 과제 없음',progress===null?'':`<progress value="${progress}" max="100" aria-label="전체 과제 진행률"></progress>`)}
   ${metric('미완료 과제',open.length,'전체 '+tasks.length+'개 중')}
   ${metric('마감 임박',soon.length,'3일 이내 · 기한 초과 '+late.length+'개')}
   ${metric('예정·진행 중 회의',meetings.length,'확정 회의 기준')}
  </div>
  ${scheduleWidget(days,members,today)}
  ${meetingWidget(meetings,now)}
  ${deadlineWidget(state,deadlines,today)}
  ${chart(statusChart.replace("<h2>과제 상태</h2>","<h2>과제 현황</h2>"))}
  ${chart(memberChart)}
 </div>`;
}
