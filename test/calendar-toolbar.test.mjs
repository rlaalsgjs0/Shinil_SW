import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCalendarToolbar} from '../public/calendar.js';

const options={date:'2026-12-30',start:'2026-12-28',dateId:'personal-week',navigateAction:'schedule-navigate',todayAction:'schedule-today'};
test('weekly toolbar shows both years at year boundary and preserves action contracts',()=>{
 const html=renderCalendarToolbar(options);
 assert.match(html,/2026\.12\.28/);assert.match(html,/2027\.01\.03/);
 assert.match(html,/data-offset="-7" aria-label="이전 주"/);
 assert.match(html,/data-offset="7" aria-label="다음 주"/);
 assert.match(html,/id="personal-week" type="date" value="2026-12-30"/);
});
test('mobile toolbar shows the selected day and uses daily navigation',()=>{
 const html=renderCalendarToolbar({...options,start:options.date,dateId:'mobile-day',single:true});
 assert.match(html,/2026\.12\.30 \(수\)/);
 assert.match(html,/data-offset="-1" aria-label="이전 날"/);
 assert.match(html,/data-offset="1" aria-label="다음 날"/);
 assert.match(html,/id="mobile-day-today" data-action="schedule-today"/);
});
test('team toolbar retains its navigation, selection input, and same-year end date',()=>{
 const html=renderCalendarToolbar({...options,date:'2026-12-18',start:'2026-12-13',dateId:'heat-date',navigateAction:'team-calendar-nav',todayAction:'team-calendar-today'});
 assert.match(html,/2026\.12\.13/);assert.match(html,/>12\.19<\/time>/);
 assert.match(html,/data-action="team-calendar-nav"/);assert.match(html,/data-action="team-calendar-today"/);
 assert.match(html,/id="heat-date" type="date"/);
});
