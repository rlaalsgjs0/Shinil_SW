/* Adapted from FullCalendar v6.1.19 date-range.ts, blob 279c25371b36c1897c052ad7dbacd540c202c8ad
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
export function rangesIntersect(range0, range1) {
  return (range0.end === null || range1.start === null || range0.end > range1.start) &&
    (range0.start === null || range1.end === null || range0.start < range1.end)
}

export function rangeContainsRange(outerRange, innerRange) {
  return (outerRange.start === null || (innerRange.start !== null && innerRange.start >= outerRange.start)) &&
    (outerRange.end === null || (innerRange.end !== null && innerRange.end <= outerRange.end))
}

export function rangeContainsMarker(range, date) { // date can be a millisecond time
  return (range.start === null || date >= range.start) &&
    (range.end === null || date < range.end)
}


export function commonAvailability(members, window){
 if(!Number.isFinite(window.start)||!Number.isFinite(window.end)||window.start>=window.end)throw new RangeError('Invalid window');
 let common=[window];
 for(const ranges of members){
  const next=[];
  for(const a of common)for(const b of ranges){
   if(!Number.isFinite(b.start)||!Number.isFinite(b.end)||b.start>=b.end)throw new RangeError('Invalid availability');
   if(rangesIntersect(a,b))next.push({start:Math.max(a.start,b.start),end:Math.min(a.end,b.end)});
  }
  common=[];
  for(const item of next.sort((a,b)=>a.start-b.start)){
   const last=common.at(-1);
   if(last&&item.start<=last.end)last.end=Math.max(last.end,item.end);else common.push({...item});
  }
 }
 return members.length?common:[];
}
