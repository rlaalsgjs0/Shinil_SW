import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const values = name => [...css.matchAll(new RegExp('(?:^|[;{\\n])\\s*--'+name+'\\s*:\\s*([^;}]+)', 'g'))].map(m=>m[1].trim());
test('core UI contract tokens remain defined', () => {
  const expected = {
    'space-1':'4px','space-2':'8px','space-3':'12px','space-4':'16px',
    'space-5':'20px','space-6':'24px','control-height':'44px',
    'compact-height':'36px','inline-target':'24px','border-width':'1px',
    'surface-radius':'14px','control-radius':'8px','icon-size':'20px',
    'icon-inline-size':'18px','icon-stroke':'2px','icon-inline-stroke':'1.5px',
    'gap-form-group':'var(--space-4)','focus-width':'2px','focus-offset':'2px',
    'motion-control':'150ms','layer-navigation':'5','layer-modal':'10',
    'layer-tooltip':'30','layer-help':'40','layer-toast':'100'
  };
  for (const [name,value] of Object.entries(expected)) {
    assert.ok(values(name).includes(value), '--'+name+' must define '+value);
  }
});
test('semantic focus and motion are used by shared controls', () => {
  assert.match(css, /:focus-visible\s*\{\s*outline:\s*var\(--focus-width\) solid var\(--focus-ring\)/);
  assert.match(css, /transition:background-color var\(--motion-control\),box-shadow var\(--motion-control\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
test('overlay layers preserve their established ordering', () => {
  const names = ['navigation','modal','tooltip','help','toast'];
  const layers = names.map(n=>Number(values('layer-'+n)[0]));
  assert.ok(layers.every((v,i)=>Number.isFinite(v)&&(i===0||v>layers[i-1])));
  for (const n of names) assert.ok(css.includes('z-index:var(--layer-'+n+')') || css.includes('z-index: var(--layer-'+n+')'));
});

test('new literal spacing declarations do not exceed legacy baseline', () => {
  const baseline = JSON.parse(readFileSync(new URL('./ui-spacing-baseline.json', import.meta.url), 'utf8'));
  const counts = new Map();
  const declarations = /(?:^|[;{])\s*(gap|row-gap|column-gap|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g;
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(declarations)) {
    if (!/(?:^|\s)(?:[1-9]\d*)px\b/.test(m[2])) continue;
    const key = m[1]+':'+m[2].trim().replace(/\s+/g,' ');
    counts.set(key,(counts.get(key)||0)+1);
  }
  const violations = [...counts].filter(([key,count]) => count > (baseline[key] || 0));
  assert.deepEqual(violations, [], 'Use semantic spacing tokens; document reviewed exceptions before changing the baseline.');
});
