export function createLayoutEditor(){
 let scope=null,draft=null,history=[];
 const copy=items=>items.map(({id,size,height,hidden,x,y})=>({id,size,height,hidden:!!hidden,...(Number.isInteger(x)&&Number.isInteger(y)?{x,y}:{})}));
 return {
 active:()=>draft!==null,
 scope:()=>scope,
 items:()=>draft,
 begin(s,items){scope=s;draft=copy(items);history=[];},
 change(fn){if(!draft)return;const next=copy(draft);fn(next);history.push(draft);draft=next;},
 undo(){if(history.length)draft=history.pop();},
 canUndo:()=>history.length>0,
 cancel(){scope=null;draft=null;history=[];},
 };
}
