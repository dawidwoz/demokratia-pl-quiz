// Style guard: colours live only as tokens in src/styles.scss; everything else uses var(--...). Exits
// non-zero and lists file:line for every literal colour in a style declaration, or in a style, fill or
// stroke attribute of a template. Usage: node scripts/check-ui-tokens.mjs [path-to-src]

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2] ?? 'src';
const TOKEN_FILE = path.join(root, 'styles.scss');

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
    if (file === TOKEN_FILE && name.startsWith('--')) continue; // a token definition
    const colour = COLOUR.exec(value);
    if (!colour) continue;
    const offset = match.index + whole.lastIndexOf(value) + colour.index;
    const line = source.slice(0, offset).split('\n').length;
    found.push(`${file.replaceAll('\\', '/')}:${line} ${name}: ${value.trim()}`);
  }
  return found;
}

const files = readdirSync(path.join(root, 'app'), { recursive: true })
  .filter((name) => /\.(scss|html)$/.test(name))
  .map((name) => path.join(root, 'app', name))
  .sort();
const problems = [TOKEN_FILE, ...files].flatMap(literalColours);

if (problems.length > 0) {
  console.error(
    'UI token check failed: use a token from src/styles.scss instead of these colours:',
  );
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`UI token check passed: no literal colours in ${files.length + 1} files.`);
