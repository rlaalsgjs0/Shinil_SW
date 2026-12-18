// A deliberately small lexical scanner for the project's stylesheet, not a full CSS parser.
// Read each declaration separately and retain its enclosing rule/at-rule path.
export function readDeclarations(source) {
  const rules = [];
  const declarations = [];
  let pending = '', quote = '', parens = 0, brackets = 0;
  const normalize = value => value.trim().replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\s+/g,
    part => /^\s+$/.test(part) ? ' ' : part);
  const flush = () => {
    const match = pending.match(/^\s*([\w-]+)\s*:\s*([\s\S]+)$/);
    if (rules.length && match) {
      const property = match[1].startsWith('--') ? match[1] : match[1].toLowerCase();
      declarations.push({
        context: rules.slice(0, -1),
        selector: rules.at(-1),
        property,
        value: normalize(match[2]),
      });
    }
    pending = '';
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') {
      pending += ch + (source[++i] ?? '');
      continue;
    }
    if (quote) {
      pending += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      pending += ch;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end < 0) throw new Error('Unterminated CSS comment');
      pending += ' ';
      i = end + 1;
      continue;
    }
    if (ch === '(') parens++;
    if (ch === ')') parens--;
    if (ch === '[') brackets++;
    if (ch === ']') brackets--;
    if (parens < 0 || brackets < 0) throw new Error('Unbalanced CSS grouping');
    if (parens || brackets) {
      pending += ch;
      continue;
    }
    if (ch === '{') {
      const prelude = normalize(pending);
      if (!prelude) throw new Error('Empty CSS rule');
      // Declaration values with top-level braces (e.g. custom property blocks)
      // are outside the supported stylesheet subset. Fail rather than skip silently.
      if (/^--[\w-]+\s*:/.test(prelude)) throw new Error('Unsupported CSS custom property block');
      rules.push(prelude);
      pending = '';
    } else if (ch === ';') {
      flush();
    } else if (ch === '}') {
      if (!rules.length) throw new Error('Unexpected CSS closing brace');
      flush();
      rules.pop();
    } else {
      pending += ch;
    }
  }
  if (rules.length || quote || parens || brackets || pending.trim()) {
    throw new Error('Unterminated CSS rule or value');
  }
  return declarations;
}

const spacingProperty = /^(?:gap|row-gap|column-gap|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?)$/;
const visualProperty = /^(?:color|background(?:-color|-image)?|border(?:-[\w-]+)?|outline(?:-[\w-]+)?|box-shadow|text-shadow|fill|stroke|stroke-width|accent-color|font-size|font-weight|line-height|z-index|(?:min-|max-)?(?:height|width|inline-size|block-size))$/;
const typographyNumber = /^(?:font-weight|line-height|z-index|stroke-width)$/;

// Quoted strings and URL arguments are content, not color/length declarations.
const withoutContent = value => value.replace(/url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gi, ' ');
const fixedLengths = value => [...value.matchAll(/(?<![\w.-])[+-]?(?:\d*\.\d+|\d+)(?:px|rem|em)\b/gi)]
  .some(match => Number.parseFloat(match[0]) !== 0);
const literalColor = value => /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(value);
const literalNumber = value => /^(?:[+-]?(?:\d*\.\d+|\d+))(?=\s|$|!)/.test(value) ||
  /\bvar\(\s*--[\w-]+\s*,\s*[+-]?(?:\d*\.\d+|\d+)(?=\s*\))/i.test(value);

export function collectInventory(source) {
  const spacing = [], visual = [];
  for (const declaration of readDeclarations(source)) {
    const { property, value } = declaration;
    const inspect = withoutContent(value);
    if (spacingProperty.test(property) && fixedLengths(inspect)) spacing.push(declaration);
    if (visualProperty.test(property) && (
      literalColor(inspect) || fixedLengths(inspect) ||
      (typographyNumber.test(property) && literalNumber(inspect))
    )) visual.push(declaration);
  }
  return { spacing, visual };
}

export const inventoryKey = ({ context, selector, property, value }) =>
  JSON.stringify([context, selector, property, value]);

export function declarationCounts(inventory) {
  const counts = {};
  for (const { property, value } of inventory) {
    const key = property + ':' + value;
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b, 'en')));
}
