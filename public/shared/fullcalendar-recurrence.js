/* Adapted from FullCalendar v6.1.19, recurring-event-simple.ts, expandRanges.
 * Upstream blob 5042b905250ea5c01d534c37ae382454d3acdcf3; UTC civil-date markers, minute offsets, no DateEnv dependency.
 * Original license:
MIT License

Copyright (c) 2021 Adam Shaw

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

 */
export function expandWeekly(daysOfWeek,startTime,from,to){
  const dowHash=daysOfWeek?Object.fromEntries(daysOfWeek.map(day=>[day,true])):null;
  let dayMarker=new Date(from+'T00:00:00Z');
  const endMarker=new Date(to+'T00:00:00Z');
  const instanceStarts=[];
  if(!Number.isFinite(+dayMarker)||!Number.isFinite(+endMarker)||!Number.isInteger(startTime)||startTime<0||startTime>=1440||endMarker-dayMarker>366*86400000)throw new RangeError('Invalid recurrence range');
  while(dayMarker<endMarker){
    if(!dowHash||dowHash[dayMarker.getUTCDay()]){
      const instanceStart=new Date(+dayMarker+startTime*60000);
      instanceStarts.push(instanceStart);
    }
    dayMarker=new Date(+dayMarker+86400000);
  }
  return instanceStarts;
}
