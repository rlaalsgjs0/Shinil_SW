import { APP_NAME } from '../config.js';
import { viewFromHash } from '../navigation.js';
import { createRequestId, dateNow, esc } from '../view.js';

export const inviteCode=()=>new URLSearchParams(location.hash.slice(1)).get('invite')||'';

export function createAccessFeature(state,{api,action,render,load,applyLocation,recordView}){
 let invitePreview;

 const accessRequestIds=new Map();
 async function accessRequestId(path,data){
  const payload=JSON.stringify([path,data.code.trim(),data.nickname?.trim()??null]);
  const now=Date.now();
  for(const [oldKey,value] of accessRequestIds)if(value.expires<=now)accessRequestIds.delete(oldKey);
  if(!crypto.subtle){
   // On HTTP, keep retries in memory without storing the raw code in sessionStorage.
   const entry=accessRequestIds.get(payload)??{id:createRequestId(),expires:now+600000};
   accessRequestIds.set(payload,entry);
   return entry.id;
  }
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
  const key='teamtime-access:'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  let entry=accessRequestIds.get(key);
  try{
   const stored=JSON.parse(sessionStorage.getItem('teamtime-access-requests')||'{}');
   for(const [oldKey,value] of Object.entries(stored))if(value.expires<=now)delete stored[oldKey];
   entry=stored[key]??entry;
   if(!entry||entry.expires<=now)entry={id:createRequestId(),expires:now+600000};
   stored[key]=entry;
   sessionStorage.setItem('teamtime-access-requests',JSON.stringify(stored));
  }catch{
   if(!entry||entry.expires<=now)entry={id:createRequestId(),expires:now+600000};
  }
  accessRequestIds.set(key,entry);
  return entry.id;
 }

 function brand(){
  return `<div class="auth-brand"><span class="teamtime-mark" aria-hidden="true"></span><span>${esc(APP_NAME)}</span></div>`;
 }
 function formError(id){
  return `<p id="${id}-error" class="auth-form-error error" role="alert" tabindex="-1" hidden></p>`;
 }
 function authView(){
  const invite=inviteCode(),result=state.createResult;
  if(invite&&!result)return inviteView(invite);
  const meetingHint=viewFromHash(location.hash)?.meetingId
   ?'<p role="status">공유된 회의를 보려면 해당 팀 계정으로 접속하세요.</p>':'';
  return `<main class="auth ${result?'auth-result':'auth-workspace'}" data-auth-view="${result?'result':'workspace'}">
   <header class="auth-head">
    ${brand()}
    <h1 id="auth-title" tabindex="-1">${result?'프로젝트 접속 준비':'팀의 시간과 일을 한곳에서'}</h1>
    ${result?'':'<p class="muted">함께 가능한 시간을 찾고, 회의와 과제의 진행 상황을 확인하세요.</p>'}
    ${result?'':meetingHint}
   </header>
   <div class="auth-content">${result?accessResult(result):accessForms(invite)}</div>
  </main>`;
 }

 function accessResult(result){
  const escapedInvite=esc(result.inviteCode);
  return `<section class="card auth-card auth-credentials">
   <h2>접속 정보 보관</h2>
   <section class="auth-credential-group" aria-labelledby="recovery-heading">
    <h3 id="recovery-heading">개인 복구 코드</h3>
    <p>새 기기에서 계정을 찾는 데 쓰는 코드입니다. 본인만 사용하고, 새로고침하기 전에 안전한 곳에 저장하세요.</p>
    <div class="recovery auth-code"><code dir="ltr">${esc(result.recoveryCode)}</code></div>
    <div class="row auth-actions"><button type="button" class="ghost" data-copy="${esc(result.recoveryCode)}">복구 코드 복사</button></div>
   </section>
   ${result.inviteCode?`<section class="auth-credential-group" aria-labelledby="invite-heading">
    <h3 id="invite-heading">팀 초대 코드</h3>
    <p>팀원이 참여할 때 공유하는 코드입니다.</p>
    <div class="auth-code auth-invite-code"><code dir="ltr">${escapedInvite}</code></div>
    <div class="row auth-actions">
     <button type="button" class="ghost" data-copy="${escapedInvite}">코드 복사</button>
     <button type="button" class="ghost" data-copy="${esc(location.origin+'/#invite='+encodeURIComponent(result.inviteCode))}">초대 링크 복사</button>
    </div>
   </section>`:''}
   <p id="enter-error" class="auth-form-error error" role="alert" tabindex="-1" hidden></p>
   <button type="button" data-action="enter">프로젝트로 이동</button>
  </section>`;
 }

 function accessForms(invite){
  const {creation}=state;
  return `<section class="card demo-entry">
   <div><h2>시연 모드</h2><p>가상 팀의 데이터가 채워진 실제 팀타임 화면을 체험해 보세요.</p></div>
   <a class="button-link" href="/demo">시연 모드 시작</a>
  </section>
  <div class="auth-grid">
   <section class="card auth-card">
    <h2>${creation==='open'?'새 프로젝트 만들기':'베타 팀 만들기'}</h2>
    ${creation==='closed'?'<p>팀 생성은 운영자에게 요청해 주세요. 초대 코드를 받은 조원은 바로 참여할 수 있습니다.</p>':`
    <form id="create-form" class="auth-form">
     ${formError('create-form')}
     ${creation==='beta'?'<label>팀 생성 코드<input type="password" name="beta_code" required autocomplete="off" maxlength="256" autocapitalize="none" spellcheck="false"></label>':''}
     <label>프로젝트 이름<input name="name" required maxlength="100" placeholder="예: 캡스톤 디자인"></label>
     <label>내 닉네임<input name="nickname" required maxlength="40" autocomplete="nickname" placeholder="팀에서 사용할 이름"></label>
     <label>설명 (선택)<textarea name="description" placeholder="프로젝트 목표를 적어 주세요"></textarea></label>
     <label>목표 종료일 (선택)<input type="date" name="goal_date"></label>
     <button type="submit">프로젝트 생성</button>
    </form>`}
   </section>
   <div class="stack">
    <section class="card auth-card">
     <h2>초대 코드로 참여</h2>
     <form id="join-form" class="auth-form">
      ${formError('join-form')}
      <label>초대 코드<input name="code" required value="${esc(invite)}" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <label>내 닉네임<input name="nickname" required maxlength="40" autocomplete="nickname"></label>
      <button type="submit">참여하기</button>
     </form>
    </section>
    <section class="card auth-card">
     <h2>기존 계정 복구</h2>
     <p class="muted tiny">닉네임만으로는 계정에 접속할 수 없습니다.</p>
     <form id="recover-form" class="auth-form">
      ${formError('recover-form')}
      <label>개인 복구 코드<input name="code" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <button type="submit" class="ghost">복구하기</button>
     </form>
    </section>
   </div>
  </div>`;
 }

 function inviteView(code){
  const preview=invitePreview?.code===code?invitePreview:null;
  const heading=preview?.name?`${esc(preview.name)} 초대`:'프로젝트 초대';
  return `<main class="auth auth-invite" data-auth-view="invite" data-auth-state="${!preview?'loading':preview.error?'error':'ready'}">
   <section class="card auth-card">
    <header class="auth-head">${brand()}<h1 id="auth-title" tabindex="-1">${heading}</h1>
     <p>프로젝트에 참여하고 이번 주 가능 시간을 제출해 회의 시간을 정하세요.</p>
    </header>
    ${!preview?'<p role="status">초대 확인 중…</p>':preview.error?
     `<p class="auth-form-error error" role="alert">${esc(preview.error)}</p>`:preview.alreadyMember?
     '<button type="button" data-action="leave-invite" data-tab-target="mine">이번 주 가능 시간 입력</button>':
     `<form id="join-form" class="auth-form"><input type="hidden" name="code" value="${esc(code)}">
     ${formError('join-form')}
     ${state.me?`<p class="alert" id="invite-switch-warning">참여하면 이 브라우저의 ‘${esc(state.me.project_name)}’ 접속에서 새 팀으로 전환됩니다. 이전 팀의 개인 복구 코드를 보관해 주세요.</p>
     <label class="check"><input type="checkbox" required aria-describedby="invite-switch-warning">새 팀으로 전환합니다.</label>`:''}
     <label>내 닉네임<input name="nickname" required maxlength="40" autocomplete="nickname"></label>
     <button type="submit">참여하고 시간 입력</button></form>`}
    <button type="button" class="ghost" data-action="leave-invite">${state.me?'내 프로젝트로 돌아가기':'다른 코드로 참여 또는 계정 복구'}</button>
   </section>
  </main>`;
 }
 async function loadInvite(){
  const code=inviteCode();
  if(!code)return;
  invitePreview=null;
  render();
  let preview;
  try{preview=await api('/invite/preview','POST',{code});}
  catch(error){preview={error:error.message};}
  if(inviteCode()!==code)return;
  invitePreview={code,...preview};
  render();
 }

 function clearFormError(form){
  const region=form.querySelector('.auth-form-error');
  if(!region)return;
  for(const field of form.querySelectorAll('[aria-describedby]')){
   if(field.getAttribute('aria-describedby')!==region.id)continue;
   field.removeAttribute('aria-invalid');
   field.removeAttribute('aria-describedby');
  }
  region.hidden=true;
  region.textContent='';
  form.prepend(region);
 }
 function reportFormError(form,error){
  const region=form.querySelector('.auth-form-error');
  if(!region||!form.isConnected)return;
  let name;
  if(form.id==='create-form'&&error.status===403&&error.message.includes('팀 생성 코드'))name='beta_code';
  if(form.id==='join-form'){
   if(error.status===404)name='code';
   if(error.status===409&&error.message.includes('닉네임'))name='nickname';
  }
  if(form.id==='recover-form'&&error.status===404)name='code';
  const field=name?form.elements.namedItem(name):null;
  const visibleField=field&&field.type!=='hidden'&&field.closest('label');
  region.textContent=form.id==='join-form'&&error.status===404
   ?'초대 코드가 잘못되었거나 참여가 중단되었습니다. 방장에게 새 코드를 요청하세요.':error.message;
  if(visibleField){
   field.closest('label').after(region);
   field.setAttribute('aria-invalid','true');
   field.setAttribute('aria-describedby',region.id);
  }
  region.hidden=false;
  (visibleField?field:region).focus();
 }
 function clearEditedError(field){
  const form=field.form,region=form?.querySelector('.auth-form-error');
  if(region&&field.getAttribute('aria-describedby')===region.id){
   clearFormError(form);
  }
 }
 async function submit(form,data){
  if(!['create-form','join-form','recover-form'].includes(form.id))return false;
  clearFormError(form);
  try{
   switch(form.id){
    case 'create-form':
     form.dataset.requestId ||= createRequestId();
     state.createResult=await action(()=>api('/projects','POST',{...data,requestId:form.dataset.requestId}));
     state.me=null;
     render();
     return true;
    case 'join-form': {
     const result=await action(async()=>api('/join','POST',{...data,requestId:await accessRequestId('/join',data)}));
     state.joinRecoveryCode=result.recoveryCode;
     state.tab='mine';
     state.mobileDay=dateNow();
     recordView({},true);
     await load();
     return true;
    }
    case 'recover-form':
     state.createResult=await action(async()=>api('/recover','POST',{...data,requestId:await accessRequestId('/recover',data)}));
     state.me=null;
     render();
     return true;
   }
  }catch(error){
   reportFormError(form,error);
   throw error;
  }
 }

 async function click(actionName,element){
  if(actionName==='enter'){
   const region=element.parentElement.querySelector('#enter-error');
   if(region){region.textContent='';region.hidden=true;}
   const result=state.createResult;
   try{
    const me=await api('/me');
    if(!me||me.project_id!==result?.projectId){
     throw new Error('이 브라우저에서 접속 세션을 저장하지 못했습니다. 복구 코드를 보관하고 미리보기 주소를 새 탭에서 열어 계정을 복구해 주세요.');
    }
    state.createResult=null;
    try{await load();}
    catch(error){
     // A failed load before the access result unmounts must not prevent retry.
     if(region?.isConnected)state.createResult=result;
     throw error;
    }
    await applyLocation();
    return true;
   }catch(error){
    if(region?.isConnected){region.textContent=error.message;region.hidden=false;region.focus();}
    throw error;
   }
  }
  if(actionName==='leave-invite'){
   history.replaceState(null,'',location.pathname+location.search);
   if(element.dataset.tabTarget){
    state.tab=element.dataset.tabTarget;
    state.mobileDay=dateNow();
    recordView({},true);
   }
   await load();
   return true;
  }
  return false;
 }

 return {authView,loadInvite,submit,click,clearEditedError};
}
