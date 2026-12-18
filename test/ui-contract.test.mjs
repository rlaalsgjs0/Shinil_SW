import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectInventory, declarationCounts, inventoryKey, readDeclarations } from './support/ui-css-inventory.mjs';
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const values = name => [...css.matchAll(new RegExp('(?:^|[;{\\n])\\s*--'+name+'\\s*:\\s*([^;}]+)', 'g'))].map(m=>m[1].trim());
test('core UI contract tokens remain defined', () => {
  const expected = {
    'space-1':'4px','space-2':'8px','space-3':'12px','space-4':'16px',
    'space-5':'20px','space-6':'24px','control-height':'44px',
    'calendar-axis-width':'56px','calendar-day-min-width':'86px',
    'calendar-slots-per-day':'48','progress-compact-height':'8px',
    'compact-height':'36px','inline-target':'24px','border-width':'1px',
    'surface-radius':'14px','control-radius':'8px','icon-size':'20px',
    'icon-inline-size':'18px','icon-stroke':'2px','icon-inline-stroke':'1.5px',
    'gap-form-group':'var(--space-4)','focus-width':'2px','focus-offset':'2px',
    'leading-body':'1.5','leading-compact':'1.35','leading-tight':'1.2','leading-label':'1.4',
    'type-control':'.875rem','type-meta':'.8125rem','font-label':'var(--type-control)',
    'motion-control':'150ms','layer-navigation':'5','layer-modal':'10',
    'layer-help':'40','layer-toast':'100'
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
  const names = ['navigation','modal','help','toast'];
  const layers = names.map(n=>Number(values('layer-'+n)[0]));
  assert.ok(layers.every((v,i)=>Number.isFinite(v)&&(i===0||v>layers[i-1])));
  for (const n of names) assert.ok(css.includes('z-index:var(--layer-'+n+')') || css.includes('z-index: var(--layer-'+n+')'));
});

const scanned = collectInventory(css);
const readJson = name => JSON.parse(readFileSync(new URL('./' + name, import.meta.url), 'utf8'));

for (const kind of ['spacing', 'visual']) {
  test(`literal ${kind} counts match the current reviewed baseline`, () => {
    assert.deepEqual(declarationCounts(scanned[kind]), readJson(`ui-${kind}-baseline.json`),
      'Use semantic tokens or review and document baseline changes.');
  });

  test(`literal ${kind} stays within the context-specific review inventory`, () => {
    const inventory = readJson(`ui-${kind}-exceptions.json`);
    const allowed = new Map();
    for (const item of inventory) {
      assert.ok(Array.isArray(item.context) && item.context.every(part => typeof part === 'string' && part.trim()));
      assert.ok(item.reason.trim() && (kind !== 'visual' || item.category.trim()), 'Inventory requires a rationale');
      const key = inventoryKey(item);
      allowed.set(key, (allowed.get(key) || 0) + 1);
    }
    for (const item of scanned[kind]) {
      const key = inventoryKey(item);
      assert.ok((allowed.get(key) || 0) > 0, 'Unreviewed literal declaration: ' + key);
      allowed.set(key, allowed.get(key) - 1);
    }
    assert.deepEqual([...allowed].filter(([, count]) => count !== 0), [], 'Remove stale review inventory entries.');
  });
}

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


test('local shared calendar layers preserve ordering', () => {
  const layer = name => Number(values('layer-local-'+name)[0]);
  for (const chain of [['calendar-events','shared-calendar-axis','calendar-header','shared-calendar-corner']]) {
    const levels = chain.map(layer);
    assert.ok(levels.every((v,i)=>Number.isFinite(v)&&(i===0||v>levels[i-1])), chain.join(' < '));
  }
});

test('responsive calendar sizing is shared and week tracks use their geometry tokens', () => {
  assert.match(css, /\.calendar-header,\.calendar-body\{[^}]*grid-template-columns:var\(--calendar-axis-width\) repeat\(7,minmax\(var\(--calendar-day-min-width\),1fr\)\);min-width:calc\(var\(--calendar-axis-width\) \+ 7 \* var\(--calendar-day-min-width\)\)/);
  assert.match(css, /\.calendar-single \.calendar-header,\.calendar-single \.calendar-body\{grid-template-columns:var\(--calendar-axis-width\) minmax\(0,1fr\);min-width:0\}/);
  const scrollLimits = readDeclarations(css).filter(d => d.selector === '.calendar-scroll' && d.property === 'max-height');
  assert.deepEqual(scrollLimits.map(d => d.value), ['700px','60vh']);
  assert.ok(!readDeclarations(css).some(d => d.selector === '.heat-scroll' && d.property === 'max-height'), 'Team calendar must use the same scroll limit');
  assert.match(css, /@media\(max-width:850px\)\{\.calendar-scroll\{max-height:60vh;min-height:320px\}\}/);
});

test('inward focus offsets track their ring widths', () => {
  assert.match(css, /\.calendar-hour:focus-visible\{[^}]*outline:var\(--focus-width\)[^}]*outline-offset:calc\(-1 \* var\(--focus-width\)\)/);
  assert.match(css, /\.calendar-event\.selected\{[^}]*outline:var\(--focus-width-selected\)[^}]*outline-offset:calc\(-1 \* var\(--focus-width-selected\)\)/);
  assert.match(css, /\.nav button:focus-visible, \.bottom-nav button:focus-visible \{[^}]*outline-offset: calc\(-1 \* var\(--focus-width\)\)/);
});

test('banner and base typography reuse shared roles and touch target', () => {
  const declarations = readDeclarations(css);
  const value = (selector, property) => declarations.find(d => d.selector === selector && d.property === property)?.value;
  assert.equal(value('.small', 'font-size'), 'var(--type-control)');
  assert.equal(value('.tiny', 'font-size'), 'var(--type-meta)');
  assert.equal(value('.pill', 'font-size'), 'var(--type-meta)');
  assert.equal(value('.demo-banner:not([hidden])', 'padding'), 'var(--gap-control) var(--inset-page)');
  assert.equal(value('.demo-banner:not([hidden])', 'gap'), 'var(--gap-control) var(--gap-form-group)');
  assert.equal(value('.demo-banner-note', 'font-size'), 'var(--type-meta)');
  assert.equal(value('.demo-banner-actions > :is(button, a)', 'min-height'), 'var(--control-height)');
  assert.equal(value('.team-summary-heat-axis>div', 'font-size'), 'var(--type-meta)');
  assert.ok(declarations.filter(d => d.selector === '.team-summary-heat-axis>div' && d.property === 'font-size').length === 1,
    'Do not shrink the heat axis text in another breakpoint; reduce label count instead.');
});

test('live calendar and heatmap data styles share their palette and half-hour geometry', () => {
  const declarations = readDeclarations(css);
  const value = (selector, property) => declarations.find(d => d.selector === selector && d.property === property)?.value;
  for (const state of ['available','unavailable','avoid']) {
    const ink = 'var(--status-' + state + '-ink)';
    assert.equal(value('.calendar-legend .' + state, 'background'), ink);
    assert.equal(value('.calendar-event.' + state, 'border-color'), ink);
    assert.equal(value('.calendar-event.' + state, 'color'), ink);
  }
  const heatSelector = state => '.heat.heat-' + state + ',.heat-legend .heat-' + state + ',.team-summary-heat-track .heat-' + state;
  for (const state of ['all','some','none']) {
    assert.equal(value(heatSelector(state), 'background'), 'var(--data-heat-' + state + ')');
  }
  assert.match(value(heatSelector('unknown'), 'background'), /repeating-linear-gradient.*var\(--heat-hatch-step\)/);
  assert.deepEqual(values('heat-hatch-step'), ['5px','3px']);
  const tracks = 'repeat(var(--calendar-slots-per-day),minmax(0,1fr))';
  assert.equal(value('.team-slot-layer', 'grid-template-rows'), tracks);
  assert.equal(value('.team-summary-heat-track', 'grid-template-columns'), tracks);
});

test('dashboard and team summary charts share progress geometry and status colors', () => {
  const declarations = readDeclarations(css);
  const selector = ':is(.task-status-chart,.member-chart) progress';
  const value = (s, property) => declarations.find(d => d.selector === s && d.property === property && !d.context.length)?.value;
  const color = 'var(--chart-color,var(--accent-ink))';
  assert.equal(value(selector, 'height'), 'var(--progress-compact-height)');
  assert.equal(value(selector, 'background'), 'var(--edge)');
  assert.equal(value(selector, 'accent-color'), color);
  for (const pseudo of ['::-webkit-progress-value','::-moz-progress-bar']) {
    assert.equal(value(selector + pseudo, 'background'), color);
  }
  for (const state of ['done','doing','review','todo','blocked','unassigned']) {
    assert.equal(value('.chart-' + state, '--chart-color'), 'var(--data-chart-' + state + ')');
  }
  assert.ok(declarations.some(d => d.context.includes('@media (forced-colors:active)') && d.selector === selector && d.property === 'appearance' && d.value === 'auto'));
});

test('workspace and overlay clearance use the shared inset and measured chrome',()=>{
 const declarations=readDeclarations(css);
 const value=(selector,property,context=[])=>declarations.find(d=>d.selector===selector&&d.property===property&&JSON.stringify(d.context)===JSON.stringify(context))?.value;
 assert.equal(value('.main','padding'),'var(--inset-page)');
 assert.equal(value('.main','padding-block-end',['@media (max-width: 850px)']),'calc(var(--mobile-nav-height) + var(--space-4))');
 assert.equal(value('html','scroll-padding-block-end',['@media (max-width: 850px)']),'var(--mobile-nav-height)');
 assert.equal(value('#toast','inset-block-end',['@media (max-width: 850px)']),'calc(var(--mobile-nav-height) + var(--space-2))');
 assert.match(value('.modal','scroll-padding-block-start'),/var\(--modal-header-height/);
 assert.equal(value('.modal-wrap','padding'),'var(--modal-gutter)');
 assert.equal(value('.modal-wrap','--modal-gutter',['@media(max-width:480px)']),'var(--space-2)');
 assert.ok(!declarations.some(d=>d.selector==='.meeting-record section[id]'&&d.property==='scroll-margin-block-start'),'Meeting jumps must not add a second header offset');
 assert.equal(value('.modal>header>[data-action="close-modal"]','min-inline-size'),'var(--control-height)');
 assert.equal(value('#toast','overflow-wrap'),'anywhere');
 const compact=declarations.findIndex(d=>d.selector===':where(main,.auth,.modal) button:is(.small,.link):not(.calendar-event,.calendar-hour,.heat)'&&d.property==='min-height'&&!d.context.length);
 const modal=declarations.findIndex(d=>d.selector==='.modal :is(button.small,button.ghost,button.link,a.small,summary)'&&d.property==='min-height');
 assert.ok(compact>=0&&modal>compact,'Full-height modal controls must override equal-specificity compact controls');
 assert.equal(declarations[modal].value,'var(--control-height)');
});

test('access flows share spacing, form type roles and explicit error presentation',()=>{
 const declarations=readDeclarations(css);
 const value=(selector,property)=>declarations.find(d=>d.selector===selector&&d.property===property&&!d.context.length)?.value;
 assert.equal(value('.auth','margin'),'var(--inset-page) auto');
 assert.equal(value('.auth .auth-card','gap'),'var(--gap-group)');
 assert.equal(value('.auth .auth-form','gap'),'var(--gap-group)');
 assert.equal(value('.auth .auth-card > *','margin-block'),'0');
 assert.equal(value('.auth :is(button,.button-link)','min-height'),'var(--control-height)');
 assert.equal(value('.auth :is(button,.button-link)','font-size'),'var(--type-control)');
 assert.equal(value('.auth h2','font-size'),'var(--type-card)');
 assert.equal(value('.auth-form input:not([type=checkbox],[type=hidden]),.auth-form textarea','font-size'),'var(--font-body)');
 assert.equal(value('.auth-form-error','border'),'var(--border-width) solid var(--status-danger-ink)');
 assert.equal(value('.auth-code code','overflow-wrap'),'anywhere');
 assert.ok(declarations.filter(d=>d.selector.startsWith('.card:not(')&&d.property==='margin-block-start').every(d=>d.selector.includes('.auth-card')));
});

test('help and ordinary disclosures use explicit state and responsive targets',()=>{
 const declarations=readDeclarations(css);
 const value=(selector,property,context=[])=>declarations.find(d=>d.selector===selector&&d.property===property&&JSON.stringify(d.context)===JSON.stringify(context))?.value;
 assert.equal(value('.help-tip-text','position'),'fixed');
 assert.equal(value('.help-tip-text','width'),'var(--help-width)');
 assert.equal(value('.help-tip-text','overflow'),'auto');
 assert.equal(value('.help-tip-trigger','inline-size',['@media(max-width:850px),(pointer:coarse)']),'var(--control-height)');
 assert.equal(value('.availability-cancel summary','min-height'),'var(--control-height)');
 assert.equal(value('.team-summary-ranges summary','min-height'),'var(--control-height)');
 assert.doesNotMatch(css,/\.help-tip:(?:hover|focus-within) \.help-tip-text/);
 assert.equal(value('#toast .toast-error','color'),'var(--status-danger-ink)');
 assert.equal(value('#toast .toast-dismiss','min-height'),'var(--control-height)');
});
