/* Adapted from GridStack utils.ts, source blob 00025ed12489974b2f5d34b6ff71139703535610
MIT License

Copyright (c) 2019-2026 Alain Dumesny. v0.4.0 and older (c) 2014-2018 Pavel Reznikov, Dylan Weiss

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

*/
export function isIntercepted(a, b) {
    return !(a.y >= b.y + b.h || a.y + a.h <= b.y || a.x + a.w <= b.x || a.x >= b.x + b.w);
  }
export function placeWidgets(items,columns=6,maxRows=200){
 if(!Number.isInteger(columns)||columns<1||columns>24||!Number.isInteger(maxRows)||maxRows<1||maxRows>1000)throw new RangeError('Invalid grid');
 const placed=[],ids=new Set();
 for(const item of items){
  if(typeof item.id!=='string'||ids.has(item.id)||![item.w,item.h].every(Number.isInteger)||item.w<1||item.w>columns||item.h<1||item.h>maxRows)throw new RangeError('Invalid widget');
  ids.add(item.id);
  const fits=p=>p.x>=0&&p.y>=0&&p.x+p.w<=columns&&p.y+p.h<=maxRows&&!placed.some(n=>isIntercepted(n,p));
  let box={...item};
  if(!Number.isInteger(box.x)||!Number.isInteger(box.y)||!fits(box)){
   let found=false;
   for(let i=0;i<columns*maxRows;i++){box={...item,x:i%columns,y:Math.floor(i/columns)};if(fits(box)){found=true;break;}}
   if(!found)throw new RangeError('Grid full');
  }
  placed.push(box);
 }
 return placed;
}
export function moveWidget(items,id,position,columns=6,maxRows=200){
 const item=items.find(n=>n.id===id);if(!item)throw new Error('Unknown widget');
 const moved={...item,...position,id};
 const result=placeWidgets([moved,...items.filter(n=>n.id!==id)],columns,maxRows);
 const map=new Map(result.map(n=>[n.id,n]));return items.map(n=>map.get(n.id));
}
