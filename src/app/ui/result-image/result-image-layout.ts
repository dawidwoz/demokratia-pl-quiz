import { ResultImageContent } from './result-image-content';

/** Colours are named by their token in styles.scss; the saver looks up the value for the theme in use. */
export const IMAGE_COLOURS = [
  '--bg',
  '--surface',
  '--border',
  '--text',
  '--muted',
  '--accent',
  '--track',
] as const;
export type ImageColour = (typeof IMAGE_COLOURS)[number];

export interface ImageFont {
  size: number;
  weight: 400 | 700;
}

export type MeasureText = (text: string, font: ImageFont) => number;

export interface TextItem {
  kind: 'text';
  text: string;
  /** Left edge, or right edge when `align` is 'right'. */
  x: number;
  /** Baseline. */
  y: number;
  align: 'left' | 'right';
  font: ImageFont;
  colour: ImageColour;
}

export interface BoxItem {
  kind: 'box';
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  fill: ImageColour;
  border: ImageColour | null;
}

/** A route line (see ui/route-line): `pointX` is the centre of the point, `y` the middle of the line. */
export interface BarItem {
  kind: 'bar';
  x: number;
  y: number;
  width: number;
  pointX: number;
}

/** The logo (see ui/logo) in a square with its top left corner at `x`, `y`. */
export interface MarkItem {
  kind: 'mark';
  x: number;
  y: number;
  size: number;
  colour: ImageColour;
}

export type ImageItem = TextItem | BoxItem | BarItem | MarkItem;

export interface ImageLayout {
  width: number;
  height: number;
  /** In drawing order. */
  items: ImageItem[];
}

const WIDTH = 1080;
const MARGIN = 64;
const PADDING = 40;
const LINE_HEIGHT = 1.35;
/** Where the baseline lies within a line, from its top. */
const BASELINE = 0.98;
const GAP = 32;

/** Sizes of the route line, in the proportions of route-line.scss (16px point, 4px line, 8px stop). */
export const BAR = { point: 28, line: 7, stop: 14 };

/** Lower than a line of the brand, so the logo does not make the image higher. */
const MARK = { size: 40, gap: 12 };

const BRAND: ImageFont = { size: 32, weight: 700 };
const TITLE: ImageFont = { size: 48, weight: 700 };
const BODY: ImageFont = { size: 30, weight: 400 };
const NAME: ImageFont = { size: 34, weight: 700 };
const VALUE: ImageFont = { size: 38, weight: 700 };
const BASIS: ImageFont = { size: 26, weight: 400 };
const QUESTION: ImageFont = { size: 34, weight: 700 };
const LINK: ImageFont = { size: 30, weight: 700 };
const SMALL: ImageFont = { size: 20, weight: 400 };

/**
 * Places the content on an image of a fixed width; the height follows from the texts and the number of
 * parties. Every party is laid out the same way, and only its texts and its point differ.
 */
export function layoutResultImage(content: ResultImageContent, measure: MeasureText): ImageLayout {
  const items: ImageItem[] = [];
  let y = MARGIN;

  const text = (value: string, x: number, width: number, font: ImageFont, colour: ImageColour) => {
    for (const line of wrapText(value, width, font, measure)) {
      items.push({
        kind: 'text',
        text: line,
        x,
        y: y + font.size * BASELINE,
        align: 'left',
        font,
        colour,
      });
      y += font.size * LINE_HEIGHT;
    }
  };

  const full = WIDTH - 2 * MARGIN;
  items.push({
    kind: 'mark',
    x: MARGIN,
    y: y + (BRAND.size * LINE_HEIGHT - MARK.size) / 2,
    size: MARK.size,
    colour: '--accent',
  });
  const brandIndent = MARK.size + MARK.gap;
  text(content.brand, MARGIN + brandIndent, full - brandIndent, BRAND, '--accent');
  y += 12;
  text(content.title, MARGIN, full, TITLE, '--text');
  y += 12;
  text(content.date, MARGIN, full, BODY, '--muted');
  text(content.answers, MARGIN, full, BODY, '--muted');
  if (content.sampleNote) text(content.sampleNote, MARGIN, full, BODY, '--text');
  y += GAP;

  const card: BoxItem = {
    kind: 'box',
    x: MARGIN,
    y,
    width: full,
    height: 0, // known once the parties are placed
    radius: 20,
    fill: '--surface',
    border: '--border',
  };
  items.push(card);

  const left = MARGIN + PADDING;
  const inner = full - 2 * PADDING;
  // One column for all values, so a long name wraps before it whatever its own value is.
  const valueWidth = Math.max(0, ...content.parties.map((party) => measure(party.value, VALUE)));
  content.parties.forEach((party, index) => {
    if (index > 0) {
      items.push({
        kind: 'box',
        x: left,
        y,
        width: inner,
        height: 2,
        radius: 0,
        fill: '--border',
        border: null,
      });
    }
    y += GAP;
    items.push({
      kind: 'text',
      text: party.value,
      x: left + inner,
      y: y + NAME.size * BASELINE, // on the baseline of the name's first line
      align: 'right',
      font: VALUE,
      colour: party.percent === null ? '--muted' : '--text',
    });
    text(party.name, left, inner - valueWidth - GAP, NAME, '--text');
    if (party.percent !== null) {
      const at = Math.min(100, Math.max(0, party.percent)) / 100;
      y += 12;
      items.push({
        kind: 'bar',
        x: left,
        y: y + BAR.point / 2,
        width: inner,
        pointX: left + BAR.point / 2 + (inner - BAR.point) * at,
      });
      y += BAR.point + 8;
    }
    text(party.basis, left, inner, BASIS, '--muted');
    y += GAP - 8;
  });
  card.height = y - card.y;

  y += GAP;
  if (content.savedNote) {
    text(content.savedNote, MARGIN, full, BASIS, '--muted');
    y += 16;
  }
  const { question, call, address } = content.invitation;
  text(question, MARGIN, full, QUESTION, '--text');
  const callLine = y;
  text(call, MARGIN, full, BODY, '--text');
  // The address goes on the same line, in its own colour.
  items.push({
    kind: 'text',
    text: address,
    x: MARGIN + measure(`${call} `, BODY),
    y: callLine + BODY.size * BASELINE,
    align: 'left',
    font: LINK,
    colour: '--accent',
  });
  y += 16;
  items.push({
    kind: 'text',
    text: content.disclaimer,
    x: MARGIN + full,
    y: y + SMALL.size * BASELINE,
    align: 'right',
    font: SMALL,
    colour: '--muted',
  });
  y += SMALL.size * LINE_HEIGHT;

  const height = Math.ceil(y + MARGIN);
  const background: BoxItem = {
    kind: 'box',
    x: 0,
    y: 0,
    width: WIDTH,
    height,
    radius: 0,
    fill: '--bg',
    border: null,
  };
  return { width: WIDTH, height, items: [background, ...items] };
}

/** Breaks a text into lines at spaces; a word wider than the line is broken where the line ends. */
export function wrapText(
  text: string,
  width: number,
  font: ImageFont,
  measure: MeasureText,
): string[] {
  const fits = (line: string) => measure(line, font) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && !fits(line + character)) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}
