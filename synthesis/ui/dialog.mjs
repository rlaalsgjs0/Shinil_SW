export function openDetail({title,content,actions=[]}){
 const dialog=document.createElement('dialog');dialog.className='tt-dialog';const heading=document.createElement('h2');heading.id='tt-dialog-title-'+crypto.randomUUID();heading.textContent=title;dialog.setAttribute('aria-labelledby',heading.id);dialog.append(heading);
 const body=document.createElement('div');body.className='tt-dialog-body';if(content instanceof Node)body.append(content);else body.textContent=String(content??'');dialog.append(body);
 const footer=document.createElement('footer');footer.className='tt-editor-bar';dialog.append(footer);
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='tt-button';b.textContent=label;b.addEventListener('click',fn);footer.append(b);};
 const previous=document.activeElement;button('닫기',()=>dialog.close());for(const action of actions)button(action.label,()=>action.run(dialog));
 dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus();},{once:true});document.body.append(dialog);try{dialog.showModal();}catch(e){dialog.remove();throw e;}return dialog;
}
