import { addDays, confirmedMeetingFor, scheduleSegments, weekday } from './shared/availability.js';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const SCHEDULE_COLORS = { available: '#22a563', unavailable: '#df515c', avoid: '#e8b82f' };
const LABELS = { available: '가능', unavailable: '불가능', avoid: '기피' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const dateValue = date => new Date(`${date}T12:00:00Z`).getTime();
export const calendarTime = minute => minute === 1440 ? '24:00' : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

// Build only the portions that are visible on this date; overnight entries keep
// their original ID so clicking either portion edits the same personal schedule.
export function calendarSegments(data, memberId, date) {
  const segments = [];
  function append(item, start, end, continuation, source = 'schedule') {
    const clippedStart = Math.max(0, start), clippedEnd = Math.min(1440, end);
    if (clippedStart >= clippedEnd) return;
    segments.push({
      id: item.id, source, start: clippedStart, end: clippedEnd, continuation,
      status: source === 'meeting' || item.kind === 'sleep' ? 'unavailable' : item.kind === 'avoid' ? 'avoid' : item.status,
      title: item.title || (item.kind === 'sleep' ? '취침' : item.kind === 'avoid' ? '기피 시간' : '일정'),
    });
  }
  for (const {item,start,end,continuation} of scheduleSegments(data,memberId,date)) {
    append(item,start,end,continuation);
  }
  for (const meeting of data.meetings || []) {
    if (!confirmedMeetingFor(meeting,memberId)) continue;
    const offset = timestamp => (dateValue(timestamp.slice(0, 10)) - dateValue(date)) / 86400000 * 1440 + Number(timestamp.slice(11, 13)) * 60 + Number(timestamp.slice(14, 16));
    const start = offset(meeting.start_at), end = offset(meeting.end_at);
    append(meeting, start, end, start < 0, 'meeting');
  }
  return segments;
}

// Overlapping events share the day's width instead of hiding each other.
export function layoutCalendarEvents(segments) {
  const sorted = segments.map(item => ({ ...item })).sort((a, b) => a.start - b.start || b.end - a.end);
  let group = [], laneEnds = [], groupEnd = -1;
  const finish = () => { for (const item of group) item.lanes = laneEnds.length; };
  for (const item of sorted) {
    if (item.start >= groupEnd) { finish(); group = []; laneEnds = []; }
    let lane = laneEnds.findIndex(end => end <= item.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.end;
    item.lane = lane;
    group.push(item);
    groupEnd = Math.max(groupEnd, item.end);
  }
  finish();
  return sorted;
}

function availabilityBackground(date, getStatus) {
  if (!getStatus) return '';
  const runs = [];
  for (let start = 0; start < 1440; start += 30) {
    if (getStatus(date, start) !== 'available') continue;
    const last = runs.at(-1);
    if (last && last.end === start) last.end += 30;
    else runs.push({ start, end: start + 30 });
  }
  return runs.map(run => `<div class="calendar-available-background" style="top:${run.start / 14.4}%;height:${(run.end - run.start) / 14.4}%" aria-hidden="true"></div>`).join('');
}

export function renderCalendar({ data, memberId, dates, getStatus, single = false, selectionMode = false, selectedScheduleIds = new Set(), selectionBusy = false }) {
  const today = calendarToday();
  const columns = dates.map(date => {
    const targets = Array.from({ length: 24 }, (_, hour) => `<button type="button" class="calendar-hour" data-action="pick-slot" data-date="${date}" data-min="${hour * 60}" data-step="60" ${selectionMode?'disabled':''} aria-label="${date} ${calendarTime(hour * 60)}~${calendarTime((hour + 1) * 60)} 일정 추가"></button>`).join('');
    const events = layoutCalendarEvents(calendarSegments(data, memberId, date)).map(item => {
      const time = `${calendarTime(item.start)}~${calendarTime(item.end)}`;
      const description = `${item.continuation ? '이전 날부터 · ' : ''}${time} · ${LABELS[item.status]}${item.source === 'meeting' ? ' · 확정 회의' : ''}`;
      const selectable=selectionMode&&item.source==='schedule',selected=selectable&&selectedScheduleIds.has(item.id);
      const action=item.source==='meeting'?'calendar-meeting':selectable?'select-schedule':'edit-schedule';
      return `<button type="button" class="calendar-event ${item.source==='meeting'?'meeting-event ':''}${item.status}${item.end - item.start < 60 ? ' short' : ''}${selected?' selected':''}" data-action="${action}" data-id="${escape(item.id)}" ${selectable?`aria-pressed="${selected}"`:''} ${selectionMode&&(selectionBusy||item.source==='meeting')?'disabled':''} style="top:${item.start / 14.4}%;height:${(item.end - item.start) / 14.4}%;left:calc(${item.lane / item.lanes * 100}% + 3px);width:calc(${100 / item.lanes}% - 6px)" aria-label="${escape((selectable?(selected?'선택됨 · ':'선택 · '):'')+item.title + ' · ' + description)}" title="${escape(item.title + ' · ' + description)}"><span class="calendar-event-title">${selectable?(selected?'☑ ':'☐ '):''}${escape(item.title)}</span><span class="calendar-event-status">${LABELS[item.status]}${item.source === 'meeting' ? ' · 회의' : ''}</span><span class="calendar-event-time">${time}${item.continuation ? ' ↳' : ''}</span></button>`;
    }).join('');
    return `<div class="calendar-day-track ${date===today?'is-today':''}" data-date="${date}">${availabilityBackground(date, getStatus)}<div class="calendar-hour-targets">${targets}</div><div class="calendar-event-layer">${events}</div></div>`;
  }).join('');
  return renderCalendarFrame({dates,columns,single});
}

export const calendarToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
export function renderCalendarFrame({dates,columns,single=false,team=false}) {
  const today = calendarToday();
  const heads = dates.map(date => `<div class="calendar-heading ${date===today?'is-today':''}"><span>${WEEK[weekday(date)]}요일</span><b class="calendar-date-number">${Number(date.slice(8))}</b></div>`).join('');
  const axis = `<div class="calendar-axis" aria-label="00:00부터 24:00까지 1시간 눈금">${Array.from({ length: 25 }, (_, hour) => `<span class="calendar-hour-label ${hour === 0 ? 'first' : hour === 24 ? 'last' : ''}" style="top:${hour / 24 * 100}%">${String(hour).padStart(2, '0')}:00</span>`).join('')}</div>`;
  return `<div class="calendar-scroll ${single?'calendar-single':'calendar-week'}${team?' heat-scroll team-shared-calendar':''}" ${team?'role="group" aria-label="팀 시간표" aria-describedby="heat-keyboard"':''}><div class="calendar-header"><div class="calendar-heading">시간</div>${heads}</div><div class="calendar-body">${axis}${columns}</div></div>`;
}

/** Shared date navigation for personal day/week and team week. Keep date inputs
 * and action contracts stable so the same API and date selection logic are used. */
export function renderCalendarToolbar({date,start=date,single=false,dateId,navigateAction,todayAction}) {
  const end=single?start:addDays(start,6),step=single?1:7,unit=single?'날':'주';
  const full=day=>day.replaceAll('-','.');
  const endLabel=start.slice(0,4)===end.slice(0,4)?full(end).slice(5):full(end);
  const range=single?`<time datetime="${escape(date)}">${full(date)} (${WEEK[weekday(date)]})</time>`:
    `<time datetime="${escape(start)}">${full(start)}</time><span aria-hidden="true">–</span><time datetime="${escape(end)}">${endLabel}</time>`;
  const arrow=(offset,side,label)=>`<button type="button" class="small ghost calendar-arrow" id="${escape(dateId)}-${side}" data-action="${escape(navigateAction)}" data-offset="${offset}" aria-label="${label}" title="${label}"><span class="calendar-chevron ${side}" aria-hidden="true"></span></button>`;
  return `<div class="calendar-controls calendar-date-toolbar" role="group" aria-label="시간표 날짜 이동">
    <div class="calendar-period-nav">${arrow(-step,'prev','이전 '+unit)}<strong class="calendar-range" aria-live="polite">${range}</strong>${arrow(step,'next','다음 '+unit)}</div>
    <div class="calendar-date-actions"><button type="button" class="small ghost" id="${escape(dateId)}-today" data-action="${escape(todayAction)}">오늘</button><label>${single?'날짜':'기준 날짜'}<input id="${escape(dateId)}" type="date" value="${escape(date)}"></label></div>
  </div>`;
}
