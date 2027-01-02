// Style guard: colours live only as tokens in src/styles.scss; everything else uses var(--...). Exits
// non-zero and lists file:line for every literal colour in a style declaration, or in a style, fill or
// stroke attribute of a template. Also checks that the token pairs stay readable in both themes and that
// public/icon.svg is still the logo. Usage: node scripts/check-ui-tokens.mjs [path-to-src]

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2] ?? 'src';
const TOKEN_FILE = path.join(root, 'styles.scss');
const PUBLIC = path.join(root, '..', 'public');

// The shape comes from the file the app uses. Without its `as const` that file is plain JavaScript.
const logoMark = readFileSync(path.join(root, 'app/ui/logo/logo-mark.ts'), 'utf8');
const { LOGO_MARK } = await import(
  `data:text/javascript,${encodeURIComponent(logoMark.replace(' as const', ''))}`
);

const NAMED =
  'aqua|azure|beige|black|blue|brown|coral|crimson|cyan|fuchsia|gold|gray|green|grey|indigo|ivory|' +
  'khaki|lavender|lime|magenta|maroon|navy|olive|orange|orchid|pink|plum|purple|red|salmon|silver|' +
  'tan|teal|tomato|turquoise|violet|wheat|white|yellow';
// The lookarounds keep names such as `--error-red` or `white-space` from matching as colours.
const COLOUR = new RegExp(
  `#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\(|(?<![\\w-])(?:${NAMED})(?![\\w-])`,
  'i',
);

const DECLARATION = /(?<=^|[;{}])\s*([\w$-]+)\s*:\s*([^;{}]+)(?=[;}])/g;
const ATTRIBUTE = /(?<=\s)(\[?(?:attr\.)?(?:style|fill|stroke)(?:\.[\w-]+)*\]?)\s*=\s*"([^"]*)"/g;

/** Blanks comments but keeps line breaks, so reported line numbers stay right. */
function withoutComments(source, isTemplate) {
  const pattern = isTemplate ? /<!--[\s\S]*?-->/g : /\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g;
  return source.replace(pattern, (comment) => comment.replace(/[^\n]/g, ' '));
}

function literalColours(file) {
  const isTemplate = file.endsWith('.html');
  const source = withoutComments(readFileSync(file, 'utf8'), isTemplate);
  const found = [];
  for (const match of source.matchAll(isTemplate ? ATTRIBUTE : DECLARATION)) {
    const [whole, name, value] = match;
    if (file === TOKEN_FILE && name.startsWith('--')) continue; // checked by paletteProblems()
    const colour = COLOUR.exec(value);
    if (!colour) continue;
    const offset = match.index + whole.lastIndexOf(value) + colour.index;
    const line = source.slice(0, offset).split('\n').length;
    found.push(`${file.replaceAll('\\', '/')}:${line} ${name}: ${value.trim()}`);
  }
  return found;
}

const TEXT = 4.5; // WCAG 2.2 AA, normal text
const CONTROL = 3; // WCAG 2.2 AA, edges of controls, focus and graphics
// [foreground, backgrounds, minimum ratio]
const PAIRS = [
  ['text', ['bg', 'surface', 'note-bg'], TEXT],
  ['muted', ['bg', 'surface', 'note-bg'], TEXT],
  ['accent', ['bg', 'surface', 'note-bg', 'error-bg'], TEXT],
  ['accent-hover', ['surface'], TEXT],
  ['accent-text', ['accent', 'accent-hover'], TEXT],
  ['error-text', ['error-bg', 'surface'], TEXT],
  ['disabled-text', ['disabled-bg'], TEXT],
  ['border-strong', ['bg', 'surface'], CONTROL],
  ['ring', ['bg', 'surface'], CONTROL],
  ['accent', ['track'], CONTROL],
];

const PAIR = /^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i;

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one, other) {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour tokens with their light and dark values, and what is wrong with how they are written. */
function colourTokens() {
  const source = withoutComments(readFileSync(TOKEN_FILE, 'utf8'), false);
  const tokens = new Map();
  const found = [];
  for (const [, name, raw] of source.matchAll(DECLARATION)) {
    const value = raw.trim();
    if (!name.startsWith('--') || !COLOUR.test(value)) continue;
    const pair = PAIR.exec(value);
    if (!pair) found.push(`${name}: write it as light-dark(#rrggbb, #rrggbb)`);
    else if (tokens.has(name)) found.push(`${name}: defined twice`);
    else tokens.set(name, { light: pair[1], dark: pair[2] });
  }
  return { tokens, found };
}

/** Every colour token is defined once, for both themes, and every pair above is readable. */
function paletteProblems() {
  const { tokens, found } = colourTokens();
  for (const [front, backs, minimum] of PAIRS) {
    for (const back of backs) {
      const [one, other] = [tokens.get(`--${front}`), tokens.get(`--${back}`)];
      if (!one || !other) {
        found.push(`--${one ? back : front}: colour token not found`);
        continue;
      }
      for (const theme of ['light', 'dark']) {
        const ratio = contrast(one[theme], other[theme]);
        if (ratio >= minimum) continue;
        found.push(`--${front} on --${back}, ${theme}: ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
      }
    }
  }
  return [...new Set(found)];
}

/**
 * The tab icon is a static file, so it repeats the shape of the logo and the light accent colours. Also
 * every icon that index.html links to has to exist. The .ico and .png made from the icon are not read.
 */
function iconProblems() {
  const { tokens } = colourTokens();
  const tile = tokens.get('--accent')?.light;
  const line = tokens.get('--accent-text')?.light;
  const { size, route, ring, start } = LOGO_MARK;
  const expected = [
    ['svg', { viewBox: `0 0 ${size} ${size}` }],
    ['rect', { width: size, height: size, fill: tile }],
    [
      'path',
      {
        d: route.d,
        fill: 'none',
        stroke: line,
        'stroke-width': route.width,
        'stroke-linecap': 'round',
      },
    ],
    [
      'circle',
      {
        cx: ring.x,
        cy: ring.y,
        r: ring.radius,
        fill: 'none',
        stroke: line,
        'stroke-width': ring.width,
      },
    ],
    ['circle', { cx: start.x, cy: start.y, r: start.radius, fill: line }],
  ];

  const found = [];
  const icon = path.join(PUBLIC, 'icon.svg');
  const source = existsSync(icon) ? withoutComments(readFileSync(icon, 'utf8'), true) : '';
  const shapes = [...source.matchAll(/<(\w+)([^>]*)>/g)].map(([, name, attributes]) => [
    name,
    Object.fromEntries(
      [...attributes.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)].map(([, key, value]) => [key, value]),
    ),
  ]);
  const names = (list) => list.map(([name]) => name).join(', ');
  if (names(shapes) !== names(expected)) {
    found.push(`public/icon.svg: has ${names(shapes) || 'nothing'}, needs ${names(expected)}`);
  } else {
    expected.forEach(([name, attributes], index) => {
      for (const [key, value] of Object.entries(attributes)) {
        const actual = shapes[index][1][key];
        if (actual?.toLowerCase() === String(value).toLowerCase()) continue;
        found.push(`public/icon.svg: <${name}> ${key} is ${actual}, needs ${value}`);
      }
    });
  }

  const page = withoutComments(readFileSync(path.join(root, 'index.html'), 'utf8'), true);
  for (const [link] of page.matchAll(/<link\s[^>]*rel="(?:icon|apple-touch-icon)"[^>]*>/g)) {
    const href = /\shref="([^"]*)"/.exec(link)?.[1];
    if (href && existsSync(path.join(PUBLIC, href))) continue;
    found.push(`src/index.html: icon ${href} is not in public/`);
  }
  return found;
}

// A confirmation with its own buttons, not a banner.
const NOT_BANNERS = ['data-testid="unpublish-warning"'];

/** Every `.notice` of a template stands in <app-banners>, so all pages show banners in one place. */
function strayBanners(file) {
  const source = withoutComments(readFileSync(file, 'utf8'), true);
  const found = [];
  for (const match of source.matchAll(/<\w+[^>]*\sclass="(?:[^"]*\s)?notice(?:\s[^"]*)?"[^>]*>/g)) {
    if (NOT_BANNERS.some((exception) => match[0].includes(exception))) continue;
    const before = source.slice(0, match.index);
    if (before.lastIndexOf('<app-banners') > before.lastIndexOf('</app-banners>')) continue;
    found.push(`${file.replaceAll('\\', '/')}:${before.split('\n').length}`);
  }
  return found;
}

const files = readdirSync(path.join(root, 'app'), { recursive: true })
  .filter((name) => /\.(scss|html)$/.test(name))
  .map((name) => path.join(root, 'app', name))
  .sort();
const literals = [TOKEN_FILE, ...files].flatMap(literalColours);
const palette = paletteProblems();
const icons = iconProblems();
const stray = files
  .filter((file) => file.endsWith('.html') && !file.includes('dev-preview'))
  .flatMap(strayBanners);

function report(heading, problems) {
  if (problems.length === 0) return;
  console.error(heading);
  for (const problem of problems) console.error(`  - ${problem}`);
}

report('UI token check failed: use a token from src/styles.scss for these colours:', literals);
report('UI token check failed: fix the palette in src/styles.scss:', palette);
report('UI token check failed: keep the icon the same as src/app/ui/logo/logo-mark.ts:', icons);
report('UI token check failed: put these banners in <app-banners> under the page heading:', stray);
if (literals.length + palette.length + icons.length + stray.length > 0) process.exit(1);
console.log(
  `UI token check passed: ${files.length + 1} files without literal colours, palette readable, icon matches the logo, banners in place.`,
);
