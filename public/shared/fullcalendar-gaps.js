/* FullCalendar v6.1.19 date-range.ts, blob 279c25371b36c1897c052ad7dbacd540c202c8ad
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
export function invertRanges(ranges, constraintRange) {
  let invertedRanges = []
  let { start } = constraintRange // the end of the previous range. the start of the new range
  let i
  let dateRange

  // ranges need to be in order. required for our date-walking algorithm
  ranges.sort(compareRanges)

  for (i = 0; i < ranges.length; i += 1) {
    dateRange = ranges[i]

    // add the span of time before the event (if there is any)
    if (dateRange.start > start) { // compare millisecond time (skip any ambig logic)
      invertedRanges.push({ start, end: dateRange.start })
    }

    if (dateRange.end > start) {
      start = dateRange.end
    }
  }

  // add the span of time after the last event (if there is any)
  if (start < constraintRange.end) { // compare millisecond time (skip any ambig logic)
    invertedRanges.push({ start, end: constraintRange.end })
  }

  return invertedRanges
}

function compareRanges(range0, range1) {
  return range0.start.valueOf() - range1.start.valueOf() // earlier ranges go first
}


// TeamTime adapter: clip intervals to the requested window; preserve caller data.
export function uncoveredMinutes(intervals,from,to){
 return invertRanges(intervals.map(({start,end})=>({start:Math.max(start,from),end:Math.min(end,to)})).filter(r=>r.start<r.end),{start:from,end:to});
}
