import {test} from 'node:test';
import assert from 'node:assert/strict';
import {THEMES,THEME_KEY,readTheme,applyTheme,themeView} from '../public/shared/theme.js';
import {pageActions} from '../public/shared/ui.js';
test('appearance supports known themes and restores stored preferences',()=>{
 const values=new Map(),storage=()=>({getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)});
 const root={dataset:{}};
 assert.equal(readTheme(storage),'purple');
 for(const {id} of THEMES){
  assert.equal(applyTheme(id,root,storage),id);
  assert.equal(root.dataset.theme,id);
  assert.equal(values.get(THEME_KEY),id);
  assert.equal(readTheme(storage),id);
  assert.equal((themeView(id).match(/aria-pressed="true"/g)||[]).length,1);
 }
 values.set(THEME_KEY,'invalid');
 assert.equal(readTheme(storage),'purple');
 assert.equal(applyTheme('invalid',root,storage),'purple');
});
test('appearance remains usable with blocked storage',()=>{
 const storage=()=>{throw Error('blocked')},root={dataset:{}};
 assert.equal(readTheme(storage),'purple');
 assert.equal(applyTheme('dark',root,storage),'dark');
 assert.equal(root.dataset.theme,'dark');
});
test('appearance button follows notifications in page tools',()=>{
 const markup=pageActions('<button data-action="open-notices">알림</button>');
 assert.match(markup,/data-action="open-appearance" aria-label="테마 설정"/);
 assert.ok(markup.indexOf('open-notices')<markup.indexOf('open-appearance'));
});
import {readFileSync} from 'node:fs';
import {readDeclarations} from './support/ui-css-inventory.mjs';
const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
function tokens(block){return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[a-f\d]{3,6})\s*;/gi)].map(([,key,value])=>[key,value]))}
function luminance(hex){
 const h=hex.slice(1);const channels=(h.length===3?h.split('').map(x=>x+x):h.match(/../g)).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
}
test('theme text, controls and focus have sufficient declared contrast',()=>{
 const base=Object.assign({},...[...css.matchAll(/:root\s*\{([^}]+)\}/g)].map(m=>tokens(m[1])));
 for(const {id} of THEMES){
  const block=css.match(new RegExp(':root\\[data-theme="'+id+'"\\]\\s*\\{([^}]+)\\}'))?.[1]||'';
  const colors={...base,...tokens(block)};
  const pairs=[['ink','surface',4.5],['ink','canvas',4.5],['muted','surface',4.5],['muted','surface-subtle',4.5],['accent-ink','accent-soft',4.5],['color-white','accent',4.5],['focus-ring','surface',3],['field-edge','surface',3],...['neutral','info','review','done','danger','available','unavailable','avoid'].map(state=>[`status-${state}-ink`,`status-${state}-bg`,4.5])];
  for(const [fg,bg,min] of pairs){
   const a=luminance(colors[fg]),b=luminance(colors[bg]);
   const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   assert.ok(ratio>=min,`${id}: ${fg}/${bg} ${ratio.toFixed(2)} < ${min}`);
  }
 }
});

test('synthesis text and control contrast in light and dark themes',()=>{
 const candidate=readFileSync(new URL('../synthesis/ui/design.css',import.meta.url),'utf8');
 const extract=block=>Object.fromEntries([...block.matchAll(/--tt-([\w-]+):\s*(#[a-f\d]{3,6})\s*(?=;|$)/gi)].map(([,k,v])=>[k,v]));
 const base=extract(candidate.match(/\.tt-ui\{([^}]+)\}/)[1]);
 const dark=extract(candidate.match(/\.tt-ui\[data-theme="dark"\]\{([^}]+)\}/)[1]);
 for(const [id,c] of [['light',base],['dark',{...base,...dark}]]){
  for(const [fg,bg,min] of [['text','surface',4.5],['text','bg',4.5],['muted','surface',4.5],['muted','bg',4.5],['primary','surface',4.5],['primary','bg',4.5],['field-border','surface',3]]){
   assert.ok(c[fg]&&c[bg],id+': missing token');
   const a=luminance(c[fg]),b=luminance(c[bg]),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   assert.ok(ratio>=min,id+': '+fg+'/'+bg+' '+ratio.toFixed(2));
  }
 }
});

test('chart fills have sufficient declared contrast against the shared track in every theme',()=>{
 const declarations=readDeclarations(css);
 const properties=selector=>Object.fromEntries(declarations.filter(d=>!d.context.length&&d.selector===selector&&d.property.startsWith('--')).map(d=>[d.property,d.value]));
 const base=properties(':root');
 for(const {id} of THEMES){
  const colors={...base,...properties(':root[data-theme="'+id+'"]')};
  const resolve=(key,visited=[])=>{
   assert.ok(!visited.includes(key),'Circular color alias: '+key);
   const value=colors[key],alias=value?.match(/^var\((--[\w-]+)\)$/);
   if(alias) return resolve(alias[1],[...visited,key]);
   assert.match(value??'',/^#[a-f\d]{3}(?:[a-f\d]{3})?$/i,id+': '+key);
   return value;
  };
  const track=luminance(resolve('--edge'));
  for(const fill of ['--accent-ink',...['done','doing','review','todo','blocked','unassigned'].map(state=>'--data-chart-'+state)]){
   const a=luminance(resolve(fill)),ratio=(Math.max(a,track)+.05)/(Math.min(a,track)+.05);
   assert.ok(ratio>=3,id+': '+fill+' / --edge '+ratio.toFixed(2));
  }
 }
});
