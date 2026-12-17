export function mountAccess(root,client,onReady){
 root.replaceChildren();const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n;};const status=el('p');status.setAttribute('role','status');root.append(el('h2','TeamTime 시작하기'),status);let busy=false;
 function section(title){const f=el('form');f.className='tt-card tt-card-body';f.append(el('h3',title));root.append(f);return f;}
 function field(f,label,type='text',required=true){const l=el('label',label+' '),n=el('input');n.type=type;n.required=required;if(type==='password')n.autocomplete='off';l.append(n);f.append(l);return n;}
 function submit(f,label,fn){const b=el('button',label);b.className='tt-button';f.append(b);f.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;b.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;b.disabled=false;}};}
 function credentials(result){
  if(!root.contains(status))return;
  const feedback=el('p');feedback.setAttribute('role','status');
  root.replaceChildren(el('h2','접속 완료'),el('p','아래 코드를 안전한 곳에 보관하세요. 복구 코드는 계정 접속에 필요하며 다시 표시되지 않습니다.'),feedback);
  const fields=[];
  if(result.inviteCode){
   const invite=new URL('/',location.origin);
   invite.hash='invite='+encodeURIComponent(result.inviteCode);
   fields.push(['초대 링크',invite.href],['초대 코드',result.inviteCode]);
  }
  if(result.recoveryCode)fields.push(['복구 코드',result.recoveryCode]);
  for(const [label,value] of fields){
   const l=el('label',label+' '),n=el('input');n.readOnly=true;n.value=value;l.append(n);
   const copy=el('button',label+' 복사');copy.type='button';
   copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(value);feedback.textContent=label+'를 복사했습니다.';}
    catch{n.focus();n.select();feedback.textContent='선택된 '+label+'를 직접 복사하세요.';}
   };
   root.append(l,copy);
  }
  const label=el('label','코드를 안전하게 보관했습니다. '),check=el('input');check.type='checkbox';label.append(check);
  const next=el('button','작업 공간 열기');next.disabled=true;check.onchange=()=>{next.disabled=!check.checked;};
  next.onclick=onReady;root.append(label,next);
 }
 function retry(){let key,payload;return body=>{const serialized=JSON.stringify(body);if(serialized!==payload){key=crypto.randomUUID();payload=serialized;}return {...body,requestId:key};};}
 const join=section('프로젝트 참여'),code=field(join,'초대 코드','password'),nick=field(join,'닉네임');const preview=el('button','초대 확인');preview.type='button';join.append(preview);preview.onclick=async()=>{if(busy)return;busy=true;preview.disabled=true;try{const p=await client.previewInvite({code:code.value});status.textContent='프로젝트: '+p.name+(p.alreadyMember?' · 이미 참여 중':'');}catch(e){status.textContent=e.message;}finally{busy=false;preview.disabled=false;}};const joinRetry=retry();submit(join,'참여',async()=>credentials(await client.join(joinRetry({code:code.value,nickname:nick.value}))));
 const recover=section('기존 계정 복구'),recovery=field(recover,'복구 코드','password'),recoverRetry=retry();submit(recover,'복구 및 접속',async()=>{if(window.confirm('기존 복구 코드와 접속 세션이 무효화됩니다. 계속할까요?'))credentials(await client.recover(recoverRetry({code:recovery.value})));});
 client.service().then(service=>{if(!root.contains(status))return;if(service.creation==='closed'){root.append(el('p','프로젝트 생성은 운영자에게 문의하세요.'));return;}if(!['open','beta'].includes(service.creation))return;const create=section('새 프로젝트 생성');const jump=el('button','새 프로젝트 생성으로 이동');jump.type='button';jump.onclick=()=>name.focus();status.before(jump);const name=field(create,'프로젝트 이름'),nickname=field(create,'닉네임'),description=field(create,'설명','text',false),goal=field(create,'목표 종료일','date',false),beta=service.creation==='beta'?field(create,'팀 생성 코드','password'):null,createRetry=retry();submit(create,'프로젝트 생성',async()=>credentials(await client.createProject(createRetry({name:name.value,nickname:nickname.value,description:description.value,goal_date:goal.value,...(beta?{beta_code:beta.value}:{})}))));}).catch(e=>{if(root.contains(status))status.textContent='생성 정책 확인 실패: '+e.message;});
}
