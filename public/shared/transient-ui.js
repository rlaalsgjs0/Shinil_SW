// Geometry is viewport-relative. Use the roomier side for long help while
// leaving the trigger visible and keeping clear of measured mobile chrome.
export function helpPlacement(trigger,viewport,panel,gap){
 const width=Math.min(panel.width,viewport.right-viewport.left);
 const left=Math.max(viewport.left,Math.min(trigger.left,viewport.right-width));
 const below=Math.max(0,viewport.bottom-trigger.bottom-gap);
 const above=Math.max(0,trigger.top-viewport.top-gap);
 const openAbove=panel.height>below&&above>below;
 const height=Math.min(panel.height,openAbove?above:below);
 return {left,top:openAbove?trigger.top-gap-height:trigger.bottom+gap,width,height};
}

export function createTransientUI(doc=document,win=window){
 let active=null,observer=null,pointerPress=false,pointerRelease;
 function closeHelp(restore=false){
  if(!active)return false;
  const {trigger,panel}=active;active=null;
  observer?.disconnect();observer=null;
  if(typeof panel.hidePopover==='function'&&panel.hasAttribute('popover')){
   try{panel.hidePopover();}catch{/* A rerender may already have removed the panel. */}
   panel.removeAttribute('popover');
  }
  panel.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  if(restore&&trigger.isConnected)trigger.focus({preventScroll:true});
  return true;
 }
 function positionHelp(){
  if(!active)return;
  const {trigger,panel}=active;
  if(!trigger.isConnected||!panel.isConnected){closeHelp();return;}
  const winRect=win.visualViewport;
  const root=doc.documentElement;
  const tokens=win.getComputedStyle(root);
  const gutter=parseFloat(tokens.getPropertyValue('--space-4'))||16;
  const gap=parseFloat(tokens.getPropertyValue('--gap-control'))||8;
  const viewport={left:(winRect?.offsetLeft||0)+gutter,top:(winRect?.offsetTop||0)+gutter,
   right:(winRect?.offsetLeft||0)+(winRect?.width||root.clientWidth)-gutter,
   bottom:(winRect?.offsetTop||0)+(winRect?.height||root.clientHeight)-gutter};
  const modal=trigger.closest('.modal');
  const nav=doc.querySelector('.bottom-nav');
  if(modal){
   const bounds=modal.getBoundingClientRect(),header=modal.querySelector(':scope > header')?.getBoundingClientRect();
   viewport.left=Math.max(viewport.left,bounds.left+gutter);
   viewport.right=Math.min(viewport.right,bounds.right-gutter);
   viewport.top=Math.max(viewport.top,header?.bottom??bounds.top);
   viewport.bottom=Math.min(viewport.bottom,bounds.bottom-gutter);
  }else if(nav?.getClientRects().length){
   viewport.bottom=Math.min(viewport.bottom,nav.getBoundingClientRect().top-gap);
  }
  const anchor=trigger.getBoundingClientRect();
  if(anchor.bottom<=viewport.top||anchor.top>=viewport.bottom||viewport.right<=viewport.left){closeHelp();return;}
  panel.style.maxWidth=Math.max(0,viewport.right-viewport.left)+'px';
  panel.style.maxHeight='none';
  const bounds=panel.getBoundingClientRect();
  const place=helpPlacement(anchor,viewport,bounds,gap);
  if(place.height<=0){closeHelp();return;}
  Object.assign(panel.style,{left:place.left+'px',top:place.top+'px',maxHeight:place.height+'px'});
 }
 function openHelp(trigger){
  closeHelp();
  const panel=doc.getElementById(trigger.getAttribute('aria-controls'));
  if(!panel)return;
  panel.hidden=false;
  // A native top layer avoids clipping by a calendar, card or scrollable modal.
  // Fixed positioning still works as the fallback on older browsers.
  if(typeof panel.showPopover==='function'){
   panel.setAttribute('popover','manual');
   try{panel.showPopover();}catch{panel.removeAttribute('popover');}
  }
  active={trigger,panel};
  trigger.setAttribute('aria-expanded','true');
  positionHelp();
  if(active&&typeof win.ResizeObserver==='function'){
   observer=new win.ResizeObserver(positionHelp);
   const nav=doc.querySelector('.bottom-nav'),modal=trigger.closest('.modal');
   if(nav)observer.observe(nav);
   if(modal)observer.observe(modal);
   observer.observe(trigger);
  }
 }
 function closeMenus(except=null){
  for(const menu of doc.querySelectorAll('.task-more[open]')){
   if(menu!==except)menu.open=false;
  }
 }
 function dismissMenu(){
  const menus=[...doc.querySelectorAll('.task-more[open]')];
  const menu=doc.activeElement?.closest('.task-more[open]')||menus.at(-1);
  if(!menu)return false;
  closeMenus();menu.querySelector(':scope > summary')?.focus({preventScroll:true});return true;
 }
 // A disclosure changes document geometry when it closes. Defer a pointer
 // focus transition until click, otherwise the second summary can move
 // between pointerdown and pointerup and never receive its native click.
 // Touch compatibility clicks may follow pointerup in a later task; keep
 // the guard until click, cancellation, keyboard input, or a bounded timeout.
 doc.addEventListener('pointerdown',()=>{
  win.clearTimeout(pointerRelease);pointerPress=true;
 },true);
 doc.addEventListener('pointerup',()=>{pointerRelease=win.setTimeout(()=>{pointerPress=false;},500);},true);
 doc.addEventListener('pointercancel',()=>{win.clearTimeout(pointerRelease);pointerPress=false;},true);
 doc.addEventListener('click',e=>{
  pointerPress=false;win.clearTimeout(pointerRelease);
  const trigger=e.target.closest?.('.help-tip-trigger');
  if(trigger){
   if(active?.trigger===trigger)closeHelp();else openHelp(trigger);
  }else if(active&&!active.panel.contains(e.target))closeHelp();
  const menu=e.target.closest?.('.task-more');
  closeMenus(menu);
 });
 doc.addEventListener('focusin',e=>{
  if(active&&e.target!==active.trigger&&!active.panel.contains(e.target))closeHelp();
  if(!pointerPress)closeMenus(e.target.closest?.('.task-more'));
 });
 // Capture Escape before the existing modal handler, so an inner disclosure
 // closes before the dialog itself and leaves the user's focus on its trigger.
 doc.addEventListener('keydown',e=>{
  // Keyboard navigation must not inherit a pending touch activation.
  win.clearTimeout(pointerRelease);pointerPress=false;
  if(e.key==='Escape'&&!e.defaultPrevented&&(closeHelp(true)||dismissMenu())){
   e.preventDefault();e.stopPropagation();
  }
 },true);
 doc.addEventListener('toggle',e=>{
  if(e.target.matches?.('.task-more[open]'))closeMenus(e.target);
 },true);
 doc.addEventListener('scroll',e=>{if(active&&e.target!==active.panel)positionHelp();},true);
 win.addEventListener('resize',positionHelp);
 win.visualViewport?.addEventListener('resize',positionHelp);
 win.visualViewport?.addEventListener('scroll',positionHelp);
 return {closeHelp,hasOpen:()=>Boolean(active?.trigger.isConnected||doc.querySelector('.task-more[open]'))};
}
