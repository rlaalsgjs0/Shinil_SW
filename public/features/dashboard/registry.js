export function createWidgetRegistry(widgets){
 const entries=new Map();
 for(const widget of widgets){
  if(typeof widget.id!=='string'||entries.has(widget.id))throw new Error('Invalid widget ID');
  entries.set(widget.id,widget);
 }
 return {
  list:()=>Array.from(entries.values()),
  get:id=>entries.get(id),
  validate(items){
   const seen=new Set();
   return items.filter(item=>entries.has(item.id)&&!seen.has(item.id)&&seen.add(item.id)).map(item=>{
    const size=Number.isInteger(item.size)?Math.max(1,Math.min(6,item.size)):2;
    return {id:item.id,size,height:Number.isInteger(item.height)?Math.max(1,Math.min(8,item.height)):2,hidden:item.hidden===true,
     ...(Number.isInteger(item.x)&&Number.isInteger(item.y)&&item.y>=0?{x:Math.max(0,Math.min(6-size,item.x)),y:item.y}:{})};
   });
  }
 };
}
