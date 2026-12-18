import test from 'node:test';
import assert from 'node:assert/strict';
import { collectInventory, declarationCounts, inventoryKey, readDeclarations } from './support/ui-css-inventory.mjs';

test('scanner reads consecutive declarations and function arguments including the final declaration', () => {
  const { spacing, visual } = collectInventory(`
    .card { gap: 2px; padding: .5rem; margin: calc(100% - 3px);
      font-size: clamp(.8rem, 2vw, 1rem); font-weight: 600;
      max-inline-size: min(240px, 100%); outline-offset: -2px;
      color: #abc; background-image: linear-gradient(rgb(0 0 0), #123456);
      stroke-width: 2; line-height: var(--leading, 1.2) }
  `);
  assert.deepEqual(spacing.map(d => d.property), ['gap', 'padding', 'margin']);
  assert.deepEqual(visual.map(d => d.property), [
    'font-size', 'font-weight', 'max-inline-size', 'outline-offset', 'color',
    'background-image', 'stroke-width', 'line-height'
  ]);
  assert.equal(declarationCounts(visual)['outline-offset:-2px'], 1);
});

test('comments, quoted delimiters and data URLs do not manufacture declarations', () => {
  const css = `
    /* .unused { color: #fff; margin: 6px } */
    .card[data-text="a  ;{b}"] {
      content: "a  }; gap:7px; /* literal */";
      background: url("data:image/svg+xml;utf8,<svg fill='#abc' width='8px'/>");
      --brand: #abc; --gap: 12px;
      padding: var(--space-3); margin: 0px;
      width: 100%; border-radius: 50%; color: var(--ink);
      outline: var(--focus-width) solid Highlight;
      line-height: var(--leading-body);
      gap: /* adjacent comment */ 4px
    }
  `;
  const { spacing, visual } = collectInventory(css);
  assert.deepEqual(spacing, [{
    context: [], selector: '.card[data-text="a  ;{b}"]', property: 'gap', value: '4px'
  }]);
  assert.deepEqual(visual, []);
  const content = readDeclarations(css).find(d => d.property === 'content');
  assert.equal(content.value, '"a  }; gap:7px; /* literal */"');
});

test('enclosing conditions distinguish identical selector/value pairs', () => {
  const { spacing } = collectInventory(`
    .card { padding: 6px }
    @media (max-width: 650px) {
      .card { padding: 6px }
      @supports (display: grid) { .card { padding: 6px } }
    }
    @container (min-width: 400px) { .card { padding: 6px } }
  `);
  assert.deepEqual(spacing.map(d => d.context), [
    [], ['@media (max-width: 650px)'],
    ['@media (max-width: 650px)', '@supports (display: grid)'],
    ['@container (min-width: 400px)']
  ]);
  assert.equal(new Set(spacing.map(inventoryKey)).size, 4);
  assert.deepEqual(declarationCounts(spacing), { 'padding:6px': 4 });
});

test('duplicate declarations remain counted, even if a later one overrides them', () => {
  const { spacing } = collectInventory('.card { gap: 2px; gap: 2px; gap: var(--gap-control) }');
  assert.equal(spacing.length, 2);
  assert.equal(inventoryKey(spacing[0]), inventoryKey(spacing[1]));
});

test('font metadata is visible and malformed block structures fail instead of being silently skipped', () => {
  const { visual } = collectInventory('@font-face { font-weight: 45 920; src: url(font.woff2) }');
  assert.deepEqual(visual, [{ context: [], selector: '@font-face', property: 'font-weight', value: '45 920' }]);
  for (const invalid of ['.card { padding: 5px', '.card { /*', '.card { padding: calc(1px }', ':root { --x: {a:b} }']) {
    assert.throws(() => readDeclarations(invalid));
  }
});
