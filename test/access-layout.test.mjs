import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccessFeature} from '../public/features/access.js';

const withLocation=async(hash,run)=>{
 const previous=globalThis.location;
 globalThis.location={hash,origin:'https://example.invalid'};
 try{return await run();}
 finally{if(previous===undefined)delete globalThis.location;else globalThis.location=previous;}
};

test('access workspace retains open, beta and closed creation and code-based access',async()=>{
 await withLocation('',()=>{
  const state={creation:'open'};
  const feature=createAccessFeature(state,{});
  let html=feature.authView();
  assert.match(html,/data-auth-view="workspace"/);
  assert.match(html,/id="auth-title" tabindex="-1"/);
  assert.match(html,/id="create-form" class="auth-form"/);
  assert.doesNotMatch(html,/name="beta_code"/);
  state.creation='beta';
  html=feature.authView();
  assert.match(html,/name="beta_code" required autocomplete="off"/);
  for(const id of ['create-form','join-form','recover-form']){
   assert.match(html,new RegExp('id="'+id+'-error" class="auth-form-error error" role="alert" tabindex="-1" hidden'));
  }
  assert.equal((html.match(/autocomplete="nickname"/g)||[]).length,2);
  state.creation='closed';
  html=feature.authView();
  assert.doesNotMatch(html,/id="create-form"/);
  assert.match(html,/id="join-form" class="auth-form"/);
  assert.match(html,/id="recover-form" class="auth-form"/);
 });
});

test('credential result distinguishes shareable invite from private recovery and has one final entry action',async()=>{
 await withLocation('',()=>{
  const state={createResult:{recoveryCode:'private<&>',inviteCode:'invite&123'}};
  const feature=createAccessFeature(state,{});
  const html=feature.authView();
  assert.match(html,/data-auth-view="result"/);
  assert.match(html,/aria-labelledby="recovery-heading"/);
  assert.match(html,/aria-labelledby="invite-heading"/);
  assert.match(html,/private&lt;&amp;&gt;/);
  assert.match(html,/invite&amp;123/);
  assert.match(html,/#invite=invite%26123/);
  assert.doesNotMatch(html,/style="/);
  assert.equal((html.match(/class="ghost" data-copy=/g)||[]).length,3);
  assert.ok(html.indexOf('data-action="enter"')>html.indexOf('초대 링크 복사'));
  state.createResult={recoveryCode:'private-only'};
  assert.doesNotMatch(feature.authView(),/id="invite-heading"|초대 링크 복사/);
 });
});

test('invite preview covers loading, switching, existing membership and error with escaped names',async()=>{
 await withLocation('#invite=fixture',async()=>{
  const state={me:{project_name:'previous<&>'}};
  let result={name:'team<&>',alreadyMember:false}, renders=[];
  const feature=createAccessFeature(state,{api:async()=>{if(result instanceof Error)throw result;return result;},render:()=>renders.push(feature.authView())});
  assert.match(feature.authView(),/data-auth-state="loading"/);
  await feature.loadInvite();
  const html=feature.authView();
  assert.match(html,/data-auth-state="ready"/);
  assert.match(html,/team&lt;&amp;&gt; 초대/);
  assert.match(html,/previous&lt;&amp;&gt;/);
  assert.match(html,/type="checkbox" required aria-describedby="invite-switch-warning"/);
  assert.match(html,/type="hidden" name="code" value="fixture"/);
  assert.equal(renders.length,2);
  result={name:'team',alreadyMember:true};
  await feature.loadInvite();
  assert.match(feature.authView(),/data-tab-target="mine"/);
  assert.doesNotMatch(feature.authView(),/id="join-form"/);
  result=new Error('invalid <code>');
  await feature.loadInvite();
  assert.match(feature.authView(),/data-auth-state="error"/);
  assert.match(feature.authView(),/role="alert">invalid &lt;code&gt;/);
  assert.doesNotMatch(feature.authView(),/id="join-form"/);
 });
});

test('known access errors are connected to the editable field and clear on edit',async()=>{
 const attrs=new Map();
 const region={id:'create-form-error',hidden:true,textContent:'',focus(){this.focused=true;}};
 const label={after(node){assert.equal(node,region);this.error=node;}};
 const field={
  type:'password',closest:()=>label,
  setAttribute:(key,value)=>attrs.set(key,value),
  getAttribute:key=>attrs.get(key)??null,
  removeAttribute:key=>attrs.delete(key),focus(){this.focused=true;},
 };
 const form={
  id:'create-form',dataset:{},isConnected:true,
  querySelector:()=>region,querySelectorAll:()=>[field],
  prepend(node){assert.equal(node,region);label.error=null;},
  elements:{namedItem:name=>name==='beta_code'?field:null},
 };
 field.form=form;
 let error=Object.assign(new Error('팀 생성 코드를 확인해 주세요.'),{status:403});
 const access=createAccessFeature({},{
  api:async()=>{throw error;},action:fn=>fn(),render(){assert.fail('unexpected render');},
 });
 await assert.rejects(access.submit(form,{}),/팀 생성 코드/);
 assert.equal(region.hidden,false);
 assert.equal(region.textContent,error.message);
 assert.equal(label.error,region);
 assert.equal(attrs.get('aria-invalid'),'true');
 assert.equal(attrs.get('aria-describedby'),region.id);
 assert.equal(field.focused,true);
 access.clearEditedError(field);
 assert.equal(region.hidden,true);
 assert.equal(region.textContent,'');
 assert.equal(attrs.size,0);
 error=new Error('네트워크 연결에 실패했습니다.');
 await assert.rejects(access.submit(form,{}),/네트워크/);
 assert.equal(region.hidden,false);
 assert.equal(region.focused,true);
 assert.equal(attrs.size,0,'form-level errors must not arbitrarily mark a field');
});

test('entry failure before unmount preserves the result for retry and gives a persistent error',async()=>{
 const result={projectId:'fixture',recoveryCode:'fake-private'},state={createResult:result};
 const region={isConnected:true,hidden:true,textContent:'',focus(){this.focused=true;}};
 const element={parentElement:{querySelector:()=>region}};
 let fail=true;
 const access=createAccessFeature(state,{
  api:async()=>({project_id:'fixture'}),
  load:async()=>{if(fail)throw new Error('불러오기에 실패했습니다.');},
  applyLocation:async()=>{},
 });
 await assert.rejects(access.click('enter',element),/불러오기/);
 assert.equal(state.createResult,result);
 assert.equal(region.hidden,false);
 assert.equal(region.focused,true);
 fail=false;
 assert.equal(await access.click('enter',element),true);
 assert.equal(state.createResult,null);
 assert.equal(region.hidden,true);
});
