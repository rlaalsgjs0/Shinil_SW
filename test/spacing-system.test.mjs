import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
test('shared spacing uses a single semantic token contract and responsive section gap',()=>{
 const values={
  'gap-icon':'2px','gap-label':'var(--space-1)','gap-control':'var(--space-2)',
  'gap-content':'var(--space-2)','gap-group':'var(--space-3)',
  'gap-section':'var(--space-4)','inset-card':'var(--space-3)',
  'inset-panel':'var(--space-3)','inset-page':'var(--space-6)'
 };
 for(const [token,value] of Object.entries(values)){
  assert.ok(css.includes('--'+token+': '+value+';'),'missing '+token);
 }
 assert.equal((css.match(/--card-padding\s*:/g)||[]).length,1);
 assert.ok(css.includes('--card-padding: var(--inset-card);'));
 assert.ok(css.includes('--gap-section:var(--space-3);--inset-page:var(--space-4)'));
});
test('main and card grids delegate spacing to parent tokens without double card margins',()=>{
 assert.ok(css.includes('.main{display:flex;flex-direction:column;gap:var(--gap-section)'));
 assert.ok(css.includes('main.main>*{margin-block:0;min-width:0}'));
 assert.ok(css.includes('>.card+.card{margin-block-start:0}'));
 assert.ok(css.includes('.card{padding:var(--inset-card)}'));
});
