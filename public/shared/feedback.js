export function createFeedback(container,announcer,{doc=document,win=window}={}){
 let timer, persistent=false, error=false, previousFocus=null;
 const cancelTimer=()=>{win.clearTimeout(timer);timer=undefined;};
 function clear(restore=false){
  const focused=container.contains(doc.activeElement);
  cancelTimer();
  container.replaceChildren();announcer.textContent='';
  persistent=false;error=false;
  if(restore&&focused){
   const prior=previousFocus?.isConnected&&!previousFocus.matches(':disabled')&&!previousFocus.closest('[inert]')&&previousFocus.getClientRects().length?previousFocus:null;
   (prior||(doc.querySelector('#modal-title')||doc.querySelector('#page-title')||doc.querySelector('#auth-title')))?.focus({preventScroll:true});
  }
  previousFocus=null;
 }
 function schedule(){
  cancelTimer();
  if(!persistent&&container.childElementCount&&!container.matches(':hover')&&!container.contains(doc.activeElement)){
   timer=win.setTimeout(()=>clear(),5000);
  }
 }
 function toast(message,{error:isError=false,persistent:keep=isError}={}){
  cancelTimer();
  const hadFocus=container.contains(doc.activeElement);
  persistent=keep;error=isError;
  const card=doc.createElement('div'),text=doc.createElement('span');
  card.className='toast-message'+(isError?' toast-error':'');
  text.textContent=message;card.append(text);
  if(keep){
   const dismiss=doc.createElement('button');
   dismiss.type='button';dismiss.id='toast-dismiss';dismiss.className='toast-dismiss ghost';dismiss.textContent='닫기';
   dismiss.setAttribute('aria-label','안내 닫기');
   dismiss.addEventListener('click',()=>clear(true));
   card.append(dismiss);
  }
  container.replaceChildren(card);
  // Keep the live region mounted; its visual counterpart stays in the user's
  // reading order with an independently operable dismissal button.
  announcer.textContent=message;
  if(hadFocus){
   const dismiss=card.querySelector('button');
   (dismiss||previousFocus||(doc.querySelector('#modal-title')||doc.querySelector('#page-title')||doc.querySelector('#auth-title')))?.focus({preventScroll:true});
  }
  schedule();
 }
 container.addEventListener('pointerenter',cancelTimer);
 container.addEventListener('pointerleave',schedule);
 container.addEventListener('focusin',e=>{
  if(e.relatedTarget&&!container.contains(e.relatedTarget))previousFocus=e.relatedTarget;
  cancelTimer();
 });
 container.addEventListener('focusout',()=>win.setTimeout(schedule,0));
 return {
  toast,clear,
  clearError(){if(error)clear(true);},
  // Keep the same toast DOM across renders, and keep a dismissal button
  // within the existing modal focus trap when a dialog is open.
  attach(modal=null){const parent=modal||doc.body;if(container.parentElement!==parent)parent.append(container);}
 };
}
