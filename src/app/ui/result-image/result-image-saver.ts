import { DOCUMENT, Injectable, inject } from '@angular/core';

import { LOGO_MARK } from '../logo/logo-mark';
import { ResultImageContent } from './result-image-content';
import {
  BAR,
  BarItem,
  BoxItem,
  IMAGE_COLOURS,
  ImageColour,
  ImageFont,
  MarkItem,
  TextItem,
  layoutResultImage,
} from './result-image-layout';

export const IMAGE_FILE_NAME = 'z-kim-mi-po-drodze-wynik.png';

/** Some browsers read the file only after the click has returned, so its URL has to live a little longer. */
const URL_LIFETIME_MS = 60_000;

type Palette = Record<ImageColour, string>;

/**
 * Turns the content of a result image into a PNG and hands it to the browser. All of it happens in the
 * browser: no request is sent and nothing is stored.
 */
@Injectable({ providedIn: 'root' })
export class ResultImageSaver {
  private readonly document = inject(DOCUMENT);

  /** Draws the image in the theme the page shows now. Rejects when the browser cannot make it. */
  async create(content: ResultImageContent): Promise<Blob> {
    const canvas = this.document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas is not available');

    const family = getComputedStyle(this.document.body).fontFamily || 'sans-serif';
    const css = (font: ImageFont) => `${font.weight} ${font.size}px ${family}`;
    const layout = layoutResultImage(content, (text, font) => {
      context.font = css(font);
      return context.measureText(text).width;
    });

    canvas.width = layout.width;
    canvas.height = layout.height;
    const palette = this.palette();
    for (const item of layout.items) {
      if (item.kind === 'text') drawText(context, item, css(item.font), palette);
      else if (item.kind === 'box') drawBox(context, item, palette);
      else if (item.kind === 'mark') drawMark(context, item, palette);
      else drawBar(context, item, palette);
    }

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('the image could not be encoded');
    return blob;
  }

  download(image: Blob): void {
    const url = URL.createObjectURL(image);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = IMAGE_FILE_NAME;
    this.document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), URL_LIFETIME_MS);
  }

  /**
   * The tokens are light-dark() pairs, which a canvas ignores and the custom property returns unresolved.
   * The computed colour of an element that uses the token is the value for the current theme.
   */
  private palette(): Palette {
    const probe = this.document.createElement('span');
    // In a high-contrast mode the browser would give every token the same system colour.
    probe.style.setProperty('forced-color-adjust', 'none');
    this.document.body.append(probe);
    try {
      return Object.fromEntries(
        IMAGE_COLOURS.map((token) => {
          probe.style.setProperty('color', `var(${token})`);
          return [token, getComputedStyle(probe).color];
        }),
      ) as Palette;
    } finally {
      probe.remove();
    }
  }
}

function drawText(
  context: CanvasRenderingContext2D,
  item: TextItem,
  font: string,
  palette: Palette,
): void {
  context.font = font;
  context.textAlign = item.align;
  context.fillStyle = palette[item.colour];
  context.fillText(item.text, item.x, item.y);
}

function drawBox(context: CanvasRenderingContext2D, item: BoxItem, palette: Palette): void {
  context.beginPath();
  context.roundRect(item.x, item.y, item.width, item.height, item.radius);
  context.fillStyle = palette[item.fill];
  context.fill();
  if (item.border) {
    context.lineWidth = 2;
    context.strokeStyle = palette[item.border];
    context.stroke();
  }
}

/** The same shape as ui/logo, scaled from its own square to the size of the item. */
function drawMark(context: CanvasRenderingContext2D, item: MarkItem, palette: Palette): void {
  const { size, route, ring, start } = LOGO_MARK;
  context.save();
  context.translate(item.x, item.y);
  context.scale(item.size / size, item.size / size);
  context.strokeStyle = palette[item.colour];
  context.fillStyle = palette[item.colour];

  context.lineCap = 'round';
  context.lineWidth = route.width;
  context.stroke(new Path2D(route.d));

  context.beginPath();
  context.arc(ring.x, ring.y, ring.radius, 0, 2 * Math.PI);
  context.lineWidth = ring.width;
  context.stroke();

  context.beginPath();
  context.arc(start.x, start.y, start.radius, 0, 2 * Math.PI);
  context.fill();
  context.restore();
}

/** Same parts as route-line.scss: the whole route, a stop at its end, the part travelled and the point. */
function drawBar(context: CanvasRenderingContext2D, item: BarItem, palette: Palette): void {
  const pill = (x: number, width: number, height: number, colour: ImageColour) => {
    context.beginPath();
    context.roundRect(x, item.y - height / 2, width, height, height / 2);
    context.fillStyle = palette[colour];
    context.fill();
  };
  pill(item.x, item.width, BAR.line, '--track');
  pill(item.x + item.width - BAR.stop, BAR.stop, BAR.stop, '--track');
  pill(item.x, item.pointX - item.x, BAR.line, '--accent');

  context.beginPath();
  context.arc(item.pointX, item.y, (BAR.point - BAR.line) / 2, 0, 2 * Math.PI);
  context.fillStyle = palette['--surface'];
  context.fill();
  context.lineWidth = BAR.line;
  context.strokeStyle = palette['--accent'];
  context.stroke();
}
