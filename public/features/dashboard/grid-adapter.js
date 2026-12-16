// GridStack 14 public API; no widget HTML is serialized.
export function createGridAdapter(GridStack){
 let grid=null;
 return {
  mount(element,{editing=false,onLayout=()=>{}}={}){
   this.destroy();
   if(!GridStack||!element)return false;
   grid=GridStack.init({column:6,cellHeight:72,margin:6,mode:'top',staticGrid:!editing,handle:'.widget-drag-handle',resizable:{handles:'se'}},element);
   if(!grid)return false;
   if(editing)grid.on('dragstop resizestop',()=>onLayout(this.snapshot()));
   return true;
  },
  snapshot(){
   if(!grid)return [];
   return grid.save(false,false).map(({id,x,y,w,h})=>({id:String(id),x,y,size:w,height:h}));
  },
  destroy(){if(grid){grid.destroy(false);grid=null;}}
 };
}
