import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const values = name => [...css.matchAll(new RegExp('(?:^|[;{\\n])\\s*--'+name+'\\s*:\\s*([^;}]+)', 'g'))].map(m=>m[1].trim());
test('core UI contract tokens remain defined', () => {
  const expected = {
    'space-1':'4px','space-2':'8px','space-3':'12px','space-4':'16px',
    'space-5':'20px','space-6':'24px','control-height':'44px',
    'calendar-axis-width':'56px','calendar-day-min-width':'86px',
    'compact-height':'36px','inline-target':'24px','border-width':'1px',
    'surface-radius':'14px','control-radius':'8px','icon-size':'20px',
    'icon-inline-size':'18px','icon-stroke':'2px','icon-inline-stroke':'1.5px',
    'gap-form-group':'var(--space-4)','focus-width':'2px','focus-offset':'2px',
    'leading-body':'1.5','leading-compact':'1.35','leading-tight':'1.2','leading-label':'1.4',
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

const visualDeclarations = /(?:^|[;{])\s*(color|background(?:-color)?|border(?:-[\w-]+)?|outline(?:-[\w-]+)?|box-shadow|font-size|font-weight|line-height|z-index|(?:min-|max-)?height|(?:min-|max-)?width)\s*:\s*([^;{}]+)/g;
function visualCounts(source) {
  const counts = {};
  for (const m of source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(visualDeclarations)) {
    const prop=m[1], value=m[2].trim().replace(/\s+/g,' ');
    const literal = /#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(/i.test(value)
      || (/^(?:font-size|font-weight|line-height|z-index)$/.test(prop) && /^\d/.test(value))
      || ( /^(?:border|outline|box-shadow|(?:min-|max-)?height|(?:min-|max-)?width)/.test(prop) && /(?:^|\s)[1-9]\d*(?:\.\d+)?(?:px|rem)\b/.test(value));
    if (!literal) continue;
    const key=prop+':'+value;
    counts[key]=(counts[key]||0)+1;
  }
  return counts;
}

test('new literal visual declarations do not exceed legacy baseline', () => {
  const baseline=JSON.parse(readFileSync(new URL('./ui-visual-baseline.json', import.meta.url),'utf8'));
  const violations=Object.entries(visualCounts(css)).filter(([key,count])=>count>(baseline[key]||0));
  assert.deepEqual(violations, [], 'Reuse semantic visual tokens or document a reviewed exception.');
});

test('shared component states use semantic tokens', () => {
  assert.deepEqual(values('opacity-disabled'), ['.45']);
  assert.deepEqual(values('inset-empty'), ['var(--space-6)']);
  assert.match(css, /button:disabled\s*\{[^}]*opacity:var\(--opacity-disabled\)[^}]*cursor:not-allowed/);
  assert.match(css, /\.empty\s*\{[^}]*padding:var\(--inset-empty\)[^}]*color:var\(--muted\)/);
  assert.match(css, /\.error\s*\{[^}]*background:var\(--status-danger-bg\)[^}]*color:var\(--status-danger-ink\)/);
  assert.match(css, /\.modal-wrap\s*\{[^}]*background:\s*var\(--modal-backdrop\)/);
});

test('synthesis shared dimensions match production UI tokens', () => {
  const candidate = readFileSync(new URL('../synthesis/ui/design.css', import.meta.url), 'utf8');
  const mapping = {'radius':'control-radius','card-radius':'surface-radius','space':'space-4','inset-card':'space-3','gap-label':'space-1','gap-control':'space-2','gap-group':'space-3','control-height':'control-height','border-width':'border-width','focus-width':'focus-width','focus-offset':'focus-offset','disabled-opacity':'opacity-disabled','type-control':'type-control'};
  for (const [alias,token] of Object.entries(mapping)) {
    const match=candidate.match(new RegExp('--tt-'+alias+':([^;}]+)'));
    assert.ok(match, alias);
    const normalize=v=>v.trim().replace(/^0\./,'.');
    assert.ok(values(token).some(v=>normalize(v)===normalize(match[1])), alias+' differs from '+token);
  }
});


test('literal spacing stays within selector-specific review inventory', () => {
  const inventory = JSON.parse(readFileSync(new URL('./ui-spacing-exceptions.json', import.meta.url), 'utf8'));
  const key = (selector, property, value) => JSON.stringify([selector, property, value]);
  const allowed = new Map();
  for (const item of inventory) {
    assert.ok(item.reason.trim(), 'Spacing inventory requires a rationale');
    const k = key(item.selector, item.property, item.value);
    allowed.set(k, (allowed.get(k) || 0) + 1);
  }
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    const selector = rule[1].trim().replace(/\s+/g, ' ');
    for (const m of rule[2].matchAll(/(?:^|;)\s*(gap|row-gap|column-gap|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g)) {
      if (!/(?:^|\s)(?:[1-9]\d*)px\b/.test(m[2])) continue;
      const k = key(selector, m[1], m[2].trim().replace(/\s+/g, ' '));
      assert.ok((allowed.get(k) || 0) > 0, 'Unreviewed literal spacing: ' + k);
      allowed.set(k, allowed.get(k) - 1);
    }
  }
  assert.deepEqual([...allowed].filter(([,count]) => count !== 0), [], 'Remove obsolete spacing inventory entries.');
});


test('literal visual declarations stay within selector-specific review inventory', () => {
  const inventory = JSON.parse(readFileSync(new URL('./ui-visual-exceptions.json', import.meta.url), 'utf8'));
  const key = (selector, property, value) => JSON.stringify([selector, property, value]);
  const allowed = new Map();
  for (const item of inventory) {
    assert.ok(item.category.trim() && item.reason.trim());
    const k = key(item.selector, item.property, item.value);
    allowed.set(k, (allowed.get(k) || 0) + 1);
  }
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    const selector = rule[1].trim().replace(/\s+/g, ' ');
    for (const [declaration, count] of Object.entries(visualCounts('{' + rule[2] + '}'))) {
      const i = declaration.indexOf(':');
      const k = key(selector, declaration.slice(0,i), declaration.slice(i+1));
      assert.ok((allowed.get(k) || 0) >= count, 'Unreviewed visual declaration: ' + k);
      allowed.set(k, allowed.get(k) - count);
    }
  }
  assert.deepEqual([...allowed].filter(([,count]) => count !== 0), [], 'Remove obsolete visual inventory entries.');
});

test('local calendar and heatmap layers preserve ordering', () => {
  const layer = name => Number(values('layer-local-'+name)[0]);
  for (const chain of [['calendar-events','calendar-header'],['heat-axis','heat-header','heat-corner'],['shared-calendar-axis','shared-calendar-corner']]) {
    const levels = chain.map(layer);
    assert.ok(levels.every((v,i)=>Number.isFinite(v)&&(i===0||v>levels[i-1])), chain.join(' < '));
  }
});

test('responsive calendar sizing is shared and week tracks use their geometry tokens', () => {
  assert.match(css, /\.calendar-header,\.calendar-body\{[^}]*grid-template-columns:var\(--calendar-axis-width\) repeat\(7,minmax\(var\(--calendar-day-min-width\),1fr\)\);min-width:calc\(var\(--calendar-axis-width\) \+ 7 \* var\(--calendar-day-min-width\)\)/);
  assert.match(css, /\.calendar-single \.calendar-header,\.calendar-single \.calendar-body\{grid-template-columns:var\(--calendar-axis-width\) minmax\(0,1fr\);min-width:0\}/);
  const heatLimit = css.indexOf('.heat-scroll { max-height: 62vh;');
  const calendarLimit = css.indexOf('.calendar-scroll{max-height:700px}');
  assert.ok(heatLimit >= 0 && calendarLimit > heatLimit, 'Calendar scroll sizing must override the ordinary heatmap cap');
  assert.match(css, /@media\(max-width:850px\)\{\.calendar-scroll\{max-height:60vh;min-height:320px\}\}/);
});
