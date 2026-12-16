/* Adapted from Cal.diy buildSlotsWithDateRanges, blob a8733fecf95932ca128e27a7770a025dc021c88b.
MIT License

Copyright (c) 2020-present Cal.com, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

TeamTime uses local civil minute ranges and preserves the requested start alignment.
*/
export function buildSlotsWithDateRanges({dateRanges,frequency,eventLength}){
 if(!Number.isInteger(frequency)||frequency<1||!Number.isInteger(eventLength)||eventLength<1)throw new RangeError('Invalid slot duration');
 const orderedDateRanges=[...dateRanges].sort((a,b)=>a.start-b.start);
 const slots=new Map();
 for(const range of orderedDateRanges){
   if(!Number.isInteger(range.start)||!Number.isInteger(range.end)||range.start<0||range.end>1440)throw new RangeError('Invalid minute range');
   let slotStartTime=range.start;
   while(slotStartTime+eventLength<=range.end){
     if(!slots.has(slotStartTime))slots.set(slotStartTime,{start:slotStartTime,end:slotStartTime+eventLength});
     slotStartTime+=frequency;
   }
 }
 return Array.from(slots.values()).sort((a,b)=>a.start-b.start);
}
