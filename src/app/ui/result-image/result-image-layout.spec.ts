import { PartyResult } from '../../quiz.models';
import { resultImageContent } from './result-image-content';
import {
  BAR,
  BarItem,
  ImageItem,
  ImageLayout,
  MarkItem,
  MeasureText,
  TextItem,
  layoutResultImage,
  wrapText,
} from './result-image-layout';

/** Every character is half as wide as the font is tall. */
const measure: MeasureText = (text, font) => text.length * font.size * 0.5;

const party = (name: string, percent: number | null): PartyResult => ({
  id: 1,
  name,
  percent,
  counted: percent === null ? 0 : 8,
});

const layout = (parties: PartyResult[], quizTitle = 'Quiz'): ImageLayout =>
  layoutResultImage(
    resultImageContent({
      quizTitle,
      parties,
      answered: 8,
      total: 8,
      date: '2027-01-02T12:00:00',
      saved: true,
      isSample: true,
    }),
    measure,
  );

const texts = (items: ImageItem[]) =>
  items.filter((item): item is TextItem => item.kind === 'text');
const bars = (items: ImageItem[]) => items.filter((item): item is BarItem => item.kind === 'bar');
const edges = (item: TextItem) => {
  const width = measure(item.text, item.font);
  return item.align === 'left' ? [item.x, item.x + width] : [item.x - width, item.x];
};

describe('layoutResultImage', () => {
  it('keeps every text inside the image, also a long title and a long name without spaces', () => {
    const { width, height, items } = layout(
      [party('N'.repeat(120), 100), party('Partia o długiej nazwie '.repeat(5), null)],
      'Tytuł '.repeat(33),
    );
    expect(width).toBe(1080);
    for (const item of texts(items)) {
      const [left, right] = edges(item);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
      expect(item.y).toBeLessThan(height);
    }
  });

  it('never lets a name run into the column of values, whatever the other values are', () => {
    const { items } = layout([party('N'.repeat(120), 5), party('Beta', null)]);
    const values = texts(items).filter((item) => ['5%', 'brak danych'].includes(item.text));
    const column = Math.min(...values.map((item) => edges(item)[0]));
    const name = texts(items).filter((item) => /^N+$/.test(item.text));
    expect(name.length).toBeGreaterThan(1);
    expect(name.map((item) => item.text).join('')).toBe('N'.repeat(120));
    for (const line of name) expect(edges(line)[1]).toBeLessThan(column);
  });

  it('places texts on the left from top to bottom without overlap', () => {
    const lines = texts(layout([party('Alfa', 50), party('Beta', null)]).items).filter(
      (item) => item.align === 'left' && item.text !== 'quiz.demokratia.pl',
    );
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].y - lines[i - 1].y).toBeGreaterThanOrEqual(lines[i].font.size);
    }
  });

  it('ends with the invitation, its address on the same line, and the disclaimer small in the corner', () => {
    const { width, items } = layout([party('Alfa', 50)]);
    const [question, call, address, disclaimer] = texts(items).slice(-4);
    expect(question.text).toBe('Ciekawy swojego wyniku?');
    expect(call.y).toBeGreaterThan(question.y);
    expect(address.y).toBe(call.y);
    expect(address.x).toBeGreaterThan(edges(call)[1]);
    expect(disclaimer.text).toContain('orientacyjna wskazówka');
    expect(disclaimer.align).toBe('right');
    expect(width - disclaimer.x).toBe(question.x);
    expect(disclaimer.y).toBeGreaterThan(address.y);
    const sizes = texts(items).map((item) => item.font.size);
    expect(disclaimer.font.size).toBe(Math.min(...sizes));
  });

  it('starts with one logo, in the line of the brand and clear of its text', () => {
    const { items } = layout([party('Alfa', 50)]);
    const marks = items.filter((item): item is MarkItem => item.kind === 'mark');
    expect(marks).toHaveLength(1);
    const [mark] = marks;
    const [brand, title] = texts(items);
    expect(brand.text).toBe('Z kim mi po drodze');
    expect(mark.x).toBe(title.x);
    expect(brand.x).toBeGreaterThan(mark.x + mark.size);
    expect(mark.y).toBeLessThan(brand.y);
    expect(mark.y + mark.size).toBeGreaterThan(brand.y);
    expect(mark.y + mark.size).toBeLessThan(title.y - title.font.size * 0.8);
    expect(mark.colour).toBe(brand.colour);
  });

  it('grows with the number of parties', () => {
    const one = layout([party('Alfa', 50)]).height;
    const two = layout([party('Alfa', 50), party('Beta', 50)]).height;
    const three = layout([party('Alfa', 50), party('Beta', 50), party('Cela', 50)]).height;
    expect(two).toBeGreaterThan(one);
    expect(three - two).toBeCloseTo(two - one, 0);
  });

  it('draws a route only for a party with a percent, and keeps its point inside the line', () => {
    const drawn = bars(layout([party('A', 100), party('B', 0), party('C', null)]).items);
    expect(drawn).toHaveLength(2);
    expect(drawn[0].pointX + BAR.point / 2).toBe(drawn[0].x + drawn[0].width);
    expect(drawn[1].pointX - BAR.point / 2).toBe(drawn[1].x);
  });

  it('lays out every party with data the same way: no highlighted winner', () => {
    const { items } = layout([party('Alfa', 90), party('Beta', 10)]);
    const from = (name: string) =>
      items.findIndex((item) => item.kind === 'text' && item.text === name);
    // The value comes just before the name; the route and the basis follow it.
    const look = (name: string) => {
      const block = items.slice(from(name) - 1, from(name) + 3);
      const top = (block[1] as TextItem).y;
      return block.map((item) => ({ ...item, y: Math.round(item.y - top), text: '', pointX: 0 }));
    };
    expect(look('Beta')).toEqual(look('Alfa'));
  });
});

describe('wrapText', () => {
  const font = { size: 10, weight: 400 } as const; // 5 units per character

  it('breaks at spaces and keeps every word', () => {
    expect(wrapText('ala ma  kota', 30, font, measure)).toEqual(['ala ma', 'kota']);
  });

  it('breaks a word that is wider than the line', () => {
    expect(wrapText('a bcdefgh', 20, font, measure)).toEqual(['a', 'bcde', 'fgh']);
  });
});
