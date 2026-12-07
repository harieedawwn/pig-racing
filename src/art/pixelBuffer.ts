import { hexToRgb, type RGB } from '../palette';

/**
 * Crisp integer-coordinate RGBA pixel buffer for authentic 16-bit pixel art.
 * Zero anti-aliasing; every pixel is placed intentionally on the logical grid.
 */
export class PixelBuffer {
  public readonly width: number;
  public readonly height: number;
  public readonly data: Uint8ClampedArray;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  public setRgb(x: number, y: number, rgb: RGB, alpha = 255): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const idx = (iy * this.width + ix) * 4;
    if (alpha >= 255) {
      this.data[idx] = rgb[0];
      this.data[idx + 1] = rgb[1];
      this.data[idx + 2] = rgb[2];
      this.data[idx + 3] = 255;
    } else if (alpha > 0) {
      const srcA = alpha / 255;
      const dstA = (this.data[idx + 3] ?? 0) / 255;
      const outA = srcA + dstA * (1 - srcA);
      if (outA > 0) {
        this.data[idx] = Math.round((rgb[0] * srcA + (this.data[idx] ?? 0) * dstA * (1 - srcA)) / outA);
        this.data[idx + 1] = Math.round((rgb[1] * srcA + (this.data[idx + 1] ?? 0) * dstA * (1 - srcA)) / outA);
        this.data[idx + 2] = Math.round((rgb[2] * srcA + (this.data[idx + 2] ?? 0) * dstA * (1 - srcA)) / outA);
        this.data[idx + 3] = Math.round(outA * 255);
      }
    }
  }

  public set(x: number, y: number, hex: string, alpha = 255): void {
    this.setRgb(x, y, hexToRgb(hex), alpha);
  }

  public getAlpha(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return 0;
    return this.data[(iy * this.width + ix) * 4 + 3] ?? 0;
  }

  public fillRect(x: number, y: number, w: number, h: number, hex: string, alpha = 255): void {
    const rgb = hexToRgb(hex);
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.setRgb(px, py, rgb, alpha);
      }
    }
  }

  public drawLine(x0: number, y0: number, x1: number, y1: number, hex: string, thickness = 1): void {
    const rgb = hexToRgb(hex);
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    const r = Math.floor(thickness / 2);

    while (true) {
      for (let oy = -r; oy <= thickness - 1 - r; oy++) {
        for (let ox = -r; ox <= thickness - 1 - r; ox++) {
          this.setRgb(ix0 + ox, iy0 + oy, rgb);
        }
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  public fillEllipse(cx: number, cy: number, rx: number, ry: number, hex: string, alpha = 255): void {
    const rgb = hexToRgb(hex);
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          this.setRgb(x, y, rgb, alpha);
        }
      }
    }
  }

  public fillPolygon(points: ReadonlyArray<readonly [number, number]>, hex: string): void {
    if (points.length < 3) return;
    const rgb = hexToRgb(hex);
    let minY = this.height;
    let maxY = 0;
    for (const [, py] of points) {
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(this.height - 1, Math.ceil(maxY));

    for (let y = yStart; y <= yEnd; y++) {
      const scanY = y + 0.5;
      const nodes: number[] = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const pi = points[i];
        const pj = points[j];
        if (!pi || !pj) continue;
        const [xi, yi] = pi;
        const [xj, yj] = pj;
        if ((yi < scanY && yj >= scanY) || (yj < scanY && yi >= scanY)) {
          nodes.push(xi + ((scanY - yi) / (yj - yi)) * (xj - xi));
        }
      }
      nodes.sort((a, b) => a - b);
      for (let i = 0; i < nodes.length - 1; i += 2) {
        const start = Math.max(0, Math.floor(nodes[i] ?? 0));
        const end = Math.min(this.width - 1, Math.floor(nodes[i + 1] ?? 0));
        for (let x = start; x <= end; x++) {
          this.setRgb(x, y, rgb);
        }
      }
    }
  }

  public strokePolygon(points: ReadonlyArray<readonly [number, number]>, hex: string): void {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if (!a || !b) continue;
      this.drawLine(a[0], a[1], b[0], b[1], hex, 1);
    }
  }

  /**
   * Draws a 1px crisp dark outline around all opaque pixels currently in the buffer.
   */
  public applyOutline(outlineHex: string): void {
    const rgb = hexToRgb(outlineHex);
    const snapshot = new Uint8ClampedArray(this.data);
    const isOpaque = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
      return (snapshot[(y * this.width + x) * 4 + 3] ?? 0) > 128;
    };

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (isOpaque(x, y)) continue;
        if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
          this.setRgb(x, y, rgb, 255);
        }
      }
    }
  }

  public toCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = new ImageData(new Uint8ClampedArray(this.data), this.width, this.height);
      ctx.putImageData(imgData, 0, 0);
    }
    return canvas;
  }
}

/** Deterministic fast integer hash in [0, 1) for authentic pixel texture noise. */
export function hash2D(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Crisp 5x7 pixel bitmap font for painted barn roof signs & pixel labels. */
export const PIXEL_FONT_5X7: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00', '00', '00', '00', '00', '11', '11'],
  ':': ['00', '11', '11', '00', '11', '11', '00'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '!': ['010', '010', '010', '010', '010', '000', '010'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '|': ['010', '010', '010', '010', '010', '010', '010'],
  '>': ['1000', '0100', '0010', '0001', '0010', '0100', '1000'],
  '•': ['000', '000', '010', '111', '010', '000', '000'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

/**
 * Draws crisp pixel text onto a PixelBuffer, optionally shearing vertically
 * along a roof plank slope (dyPerPx) with a 1px dark outline / drop shadow.
 */
export function drawPixelText(
  buf: PixelBuffer,
  text: string,
  startX: number,
  startY: number,
  fillHex: string,
  shadowHex: string,
  options?: {
    scale?: number;
    letterSpacing?: number;
    slopePerPx?: number;
    weathered?: boolean;
  },
): void {
  const scale = options?.scale ?? 1;
  const spacing = options?.letterSpacing ?? 1;
  const slope = options?.slopePerPx ?? 0;
  const weathered = options?.weathered ?? false;
  const upper = text.toUpperCase();

  let cursorX = 0;
  const coords: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i] ?? ' ';
    const glyph = PIXEL_FONT_5X7[ch] ?? PIXEL_FONT_5X7[' ']!;
    const gw = glyph[0]?.length ?? 3;

    for (let gy = 0; gy < glyph.length; gy++) {
      const row = glyph[gy] ?? '';
      for (let gx = 0; gx < gw; gx++) {
        if (row[gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const lx = cursorX + gx * scale + sx;
            const ly = gy * scale + sy;
            const px = Math.round(startX + lx);
            const py = Math.round(startY + ly + lx * slope);
            coords.push({ x: px, y: py });
          }
        }
      }
    }
    cursorX += gw * scale + spacing;
  }

  // First pass: crisp dark drop shadow & outline
  for (const { x, y } of coords) {
    buf.set(x + 1, y + 1, shadowHex);
    buf.set(x, y + 1, shadowHex);
    buf.set(x + 1, y, shadowHex);
    buf.set(x - 1, y, shadowHex);
    buf.set(x, y - 1, shadowHex);
  }

  // Second pass: warm painted pigment (optionally slightly weathered)
  for (const { x, y } of coords) {
    if (weathered && hash2D(x, y, 91) < 0.08) continue;
    buf.set(x, y, fillHex);
  }
}
