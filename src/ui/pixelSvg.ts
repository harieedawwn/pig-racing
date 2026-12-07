import { PIXEL_FONT_5X7 } from '../art/pixelBuffer';
import { PALETTE } from '../palette';

export type PlankVariant = 'left' | 'rect' | 'right' | 'play';
export type PixelIconName =
  | 'sound-on'
  | 'sound-off'
  | 'settings'
  | 'close'
  | 'back'
  | 'pig'
  | 'barn'
  | 'flag'
  | 'camera'
  | 'restart'
  | 'pig-trotter'
  | 'pig-rocket'
  | 'pig-hopper'
  | 'pig-roller';

/**
 * Generates crisp integer-grid SVG <rect> elements for bitmap pixel text
 * with a solid 1px dark outline and drop shadow — zero anti-aliasing blur.
 */
export function buildPixelTextRects(
  text: string,
  centerX: number,
  topY: number,
  fillHex: string,
  outlineHex: string,
  scale = 1,
  letterSpacing = 1,
): string {
  const upper = text.toUpperCase();
  const glyphs = Array.from(upper).map((ch) => PIXEL_FONT_5X7[ch] ?? PIXEL_FONT_5X7[' ']!);
  const totalWidth =
    glyphs.reduce((acc, g) => acc + (g[0]?.length ?? 3) * scale, 0) +
    Math.max(0, glyphs.length - 1) * letterSpacing;

  const startX = Math.round(centerX - totalWidth / 2);
  const points: Array<{ x: number; y: number }> = [];

  let cx = startX;
  for (const glyph of glyphs) {
    const gw = glyph[0]?.length ?? 3;
    for (let gy = 0; gy < glyph.length; gy++) {
      const row = glyph[gy] ?? '';
      for (let gx = 0; gx < gw; gx++) {
        if (row[gx] === '1') {
          points.push({ x: cx + gx * scale, y: topY + gy * scale });
        }
      }
    }
    cx += gw * scale + letterSpacing;
  }

  const outlineSet = new Set<string>();
  const outlineRects: string[] = [];
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];

  for (const pt of points) {
    for (const [ox, oy] of offsets) {
      const rx = pt.x + ox;
      const ry = pt.y + oy;
      const key = `${rx},${ry}`;
      if (!outlineSet.has(key)) {
        outlineSet.add(key);
        outlineRects.push(`<rect x="${rx}" y="${ry}" width="${scale}" height="${scale}" fill="${outlineHex}"/>`);
      }
    }
  }

  const fillRects = points.map(
    (pt) => `<rect x="${pt.x}" y="${pt.y}" width="${scale}" height="${scale}" fill="${fillHex}"/>`,
  );

  return `${outlineRects.join('')}${fillRects.join('')}`;
}

/**
 * Generates a standalone crisp pixel-text SVG banner for headings like
 * "PASS DEVICE", "PLAYER 1 READY", and "SETTINGS".
 */
export function renderPixelTextSvg(
  text: string,
  options?: {
    fill?: string;
    outline?: string;
    scale?: number;
    letterSpacing?: number;
    className?: string;
  },
): string {
  const fill = options?.fill ?? PALETTE.creamLight;
  const outline = options?.outline ?? PALETTE.outline;
  const scale = options?.scale ?? 2;
  const spacing = options?.letterSpacing ?? 2;
  const upper = text.toUpperCase();
  const glyphs = Array.from(upper).map((ch) => PIXEL_FONT_5X7[ch] ?? PIXEL_FONT_5X7[' ']!);
  const textW =
    glyphs.reduce((acc, g) => acc + (g[0]?.length ?? 3) * scale, 0) +
    Math.max(0, glyphs.length - 1) * spacing;

  const w = textW + 6;
  const h = 7 * scale + 6;
  const rects = buildPixelTextRects(text, Math.floor(w / 2), 2, fill, outline, scale, spacing);
  const cls = options?.className ? ` class="${options.className}"` : '';

  return `<svg${cls} viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

/**
 * Generates a custom hand-crafted pixel-art Wooden Signpost Plank SVG
 * matching Style A (stepped dark outline, horizontal wood grain, cracks,
 * hammered iron nails, selection notch marker, and carved pixel lettering).
 */
export function renderWoodenPlankSvg(
  label: string,
  variant: PlankVariant,
  selected: boolean,
): string {
  const isPlay = variant === 'play';
  const textScale = 2;
  const textSpacing = label.length > 7 ? 1 : 2;
  const upper = label.toUpperCase();
  const glyphs = Array.from(upper).map((ch) => PIXEL_FONT_5X7[ch] ?? PIXEL_FONT_5X7[' ']!);
  const textW =
    glyphs.reduce((acc, g) => acc + (g[0]?.length ?? 3) * textScale, 0) +
    Math.max(0, glyphs.length - 1) * textSpacing;

  const baseW = isPlay ? 104 : 92;
  const W = Math.max(baseW, textW + 34);
  const H = isPlay ? 30 : 25;

  const topEdge = isPlay ? '#C48858' : selected ? PALETTE.bootYellowLight : PALETTE.woodLight;
  const mainWood = isPlay
    ? '#965F3B'
    : selected
      ? '#B8783E'
      : '#663E26';
  const midGrain = isPlay
    ? PALETTE.woodMid
    : selected
      ? '#9A602E'
      : PALETTE.woodDark;
  const bottomEdge = isPlay
    ? PALETTE.woodDeep
    : selected
      ? PALETTE.bootYellowDark
      : PALETTE.woodDeep;
  const textFill = isPlay ? '#F7E3BA' : selected ? '#FFF1CC' : PALETTE.creamDark;

  // Build stepped pixel silhouette rows [xLeft, xRight] for each y in [1..H-3]
  const rows: Array<{ y: number; l: number; r: number }> = [];
  const bodyTop = 1;
  const bodyBot = H - 4;
  const midY = Math.floor((bodyTop + bodyBot) / 2);

  for (let y = bodyTop; y <= bodyBot; y++) {
    let l = 3;
    let r = W - 4;
    const dy = Math.abs(y - midY);

    if (variant === 'left') {
      l = Math.min(13, 2 + Math.floor(dy * 1.15));
      if (y === bodyTop || y === bodyBot) r -= 1;
      if (y === midY - 1 || y === midY) r -= 2;
    } else if (variant === 'right') {
      r = W - 3 - Math.min(13, Math.floor(dy * 1.15));
      if (y === bodyTop || y === bodyBot) l += 1;
      if (y === midY + 1) l += 2;
    } else if (variant === 'rect') {
      if (y === bodyTop || y === bodyBot) {
        l += 1;
        r -= 1;
      }
      if (y === midY - 2) l += 2;
      if (y === midY + 2) r -= 2;
    } else {
      if (y === bodyTop || y === bodyBot) {
        l += 2;
        r -= 2;
      } else if (y === bodyTop + 1 || y === bodyBot - 1) {
        l += 1;
        r -= 1;
      }
      if (y === midY) {
        l += 1;
        r -= 1;
      }
    }

    rows.push({ y, l, r });
  }

  const parts: string[] = [];

  // 1) Hard stepped pixel drop shadow (offset +2, +3)
  for (const row of rows) {
    parts.push(
      `<rect x="${row.l + 1}" y="${row.y + 3}" width="${row.r - row.l + 1}" height="1" fill="${PALETTE.outline}"/>`,
    );
  }

  // 2) Crisp 1px dark outline silhouette
  for (const row of rows) {
    parts.push(
      `<rect x="${row.l - 1}" y="${row.y - 1}" width="${row.r - row.l + 3}" height="3" fill="${PALETTE.outline}"/>`,
    );
  }

  // 3) Plank wood fill, top bevel, underside bevel, and horizontal wood grain planks
  for (const row of rows) {
    const w = row.r - row.l + 1;
    let color = mainWood;
    if (row.y === bodyTop || row.y === bodyTop + 1) {
      color = topEdge;
    } else if (row.y >= bodyBot - 1) {
      color = bottomEdge;
    } else if (row.y === midY + 3 || row.y === bodyTop + 5) {
      color = midGrain;
    }
    parts.push(`<rect x="${row.l}" y="${row.y}" width="${w}" height="1" fill="${color}"/>`);
  }

  // 4) Horizontal wood-grain streaks & edge cracks for hand-carved texture
  const grainY1 = bodyTop + 4;
  const grainY2 = bodyBot - 4;
  parts.push(`<rect x="${15}" y="${grainY1}" width="18" height="1" fill="${bottomEdge}"/>`);
  parts.push(`<rect x="${W - 32}" y="${grainY1 + 1}" width="15" height="1" fill="${topEdge}"/>`);
  parts.push(`<rect x="${19}" y="${grainY2}" width="22" height="1" fill="${bottomEdge}"/>`);
  parts.push(`<rect x="${W - 38}" y="${grainY2 - 1}" width="16" height="1" fill="${midGrain}"/>`);

  // 5) Hammered iron nails near left & right mounting edges
  const nailPositions: ReadonlyArray<readonly [number, number]> = isPlay
    ? [
        [10, bodyTop + 4],
        [10, bodyBot - 5],
        [W - 13, bodyTop + 4],
        [W - 13, bodyBot - 5],
      ]
    : [
        [15, midY - 1],
        [W - 18, midY - 1],
      ];

  for (const [nx, ny] of nailPositions) {
    parts.push(`<rect x="${nx}" y="${ny}" width="3" height="3" fill="${PALETTE.outline}"/>`);
    parts.push(
      `<rect x="${nx + 1}" y="${ny + 1}" width="1" height="1" fill="${selected ? PALETTE.bootYellowLight : PALETTE.ironLight}"/>`,
    );
  }

  // 6) Unmistakable painted golden arrow bracket & iron clasp when selected on 1P–4P planks!
  if (selected && !isPlay) {
    // Left painted golden pointer chevron
    const lx = variant === 'left' ? 12 : 8;
    parts.push(`<rect x="${lx}" y="${midY - 4}" width="3" height="9" fill="${PALETTE.outline}"/>`);
    parts.push(`<rect x="${lx + 3}" y="${midY - 3}" width="2" height="7" fill="${PALETTE.outline}"/>`);
    parts.push(`<rect x="${lx + 5}" y="${midY - 2}" width="2" height="5" fill="${PALETTE.outline}"/>`);
    parts.push(`<rect x="${lx + 1}" y="${midY - 3}" width="2" height="7" fill="${PALETTE.bootYellowLight}"/>`);
    parts.push(`<rect x="${lx + 3}" y="${midY - 2}" width="2" height="5" fill="${PALETTE.bootYellow}"/>`);
    parts.push(`<rect x="${lx + 5}" y="${midY - 1}" width="1" height="3" fill="${PALETTE.creamLight}"/>`);

    // Right hammered brass clasp bracket
    const rx = variant === 'right' ? W - 18 : W - 13;
    parts.push(`<rect x="${rx}" y="${midY - 4}" width="6" height="9" fill="${PALETTE.outline}"/>`);
    parts.push(`<rect x="${rx + 1}" y="${midY - 3}" width="4" height="7" fill="${PALETTE.bootYellow}"/>`);
    parts.push(`<rect x="${rx + 1}" y="${midY - 3}" width="4" height="2" fill="${PALETTE.bootYellowLight}"/>`);
  }

  // 7) Carved / painted crisp pixel lettering centered on plank
  const textTop = Math.floor((bodyTop + bodyBot + 1 - 7 * textScale) / 2);
  const textCenter = variant === 'left' ? Math.floor(W / 2) + 3 : variant === 'right' ? Math.floor(W / 2) - 3 : Math.floor(W / 2);
  parts.push(buildPixelTextRects(label, textCenter, textTop, textFill, PALETTE.outline, textScale, textSpacing));

  return `<svg class="plank-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" aria-hidden="true">${parts.join('')}</svg>`;
}

/**
 * Hand-crafted 16x16 pixel-art SVG icons (ZERO emojis!).
 */
const PIXEL_ICONS_16: Record<PixelIconName, { grid: readonly string[]; colors: Record<string, string> }> = {
  'sound-on': {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      M: PALETTE.creamMid,
      D: PALETTE.creamDark,
      Y: PALETTE.bootYellowLight,
    },
    grid: [
      '................',
      '.......OO.......',
      '......OCO.......',
      '.....OCCO..OO...',
      '..OOOCCC0...YO..',
      '.OCCCCCC0.O..YO.',
      '.OCMMMMC0..YO.YO',
      '.OCMMMMC0..YO.YO',
      '.OCMMMMC0..YO.YO',
      '.ODDDDDC0.O..YO.',
      '..OOODDD0...YO..',
      '.....ODDO..OO...',
      '......ODO.......',
      '.......OO.......',
      '................',
      '................',
    ],
  },
  'sound-off': {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamMid,
      D: PALETTE.creamDark,
      R: PALETTE.barnRedLight,
      r: PALETTE.barnRed,
    },
    grid: [
      '................',
      '......OO........',
      '.....OCO........',
      '....OCCO........',
      '.OOOCCCO.O...O..',
      'OCCCCCCOO.O.O.O.',
      'OCDDDDCO..ORO...',
      'OCDDDDCO...RO...',
      'OCDDDDCO..ORO...',
      'ODDDDDCOO.O.O.O.',
      '.OOODDD0.O...O..',
      '....ODDO........',
      '.....ODO........',
      '......OO........',
      '................',
      '................',
    ],
  },
  settings: {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      M: PALETTE.creamMid,
      D: PALETTE.creamDark,
    },
    grid: [
      '......OOOO......',
      '......OCCO......',
      '..OO..OMMO..OO..',
      '.OCCOOMMMMOCCO..',
      '.OCMMMMMMMMMCO..',
      '..OMMMOOOOMMO...',
      'OOOMMOO..OOMMOOO',
      'OCCMMO....OMMCCO',
      'ODDMDO....ODMDDO',
      'OOODDOO..OODDOOO',
      '..ODDD0000DDO...',
      '.ODDDDDDDDDDDO..',
      '.ODDOODDDDOODO..',
      '..OO..ODDO..OO..',
      '......ODDO......',
      '......OOOO......',
    ],
  },
  close: {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      D: PALETTE.creamDark,
    },
    grid: [
      '................',
      '................',
      '..OOO......OOO..',
      '.OCCCO....OCCCO.',
      '.OCDDCO..OCCDCO.',
      '..OCDDCOOCCDCO..',
      '...OCDDCCCDCO...',
      '....OCDDDDCO....',
      '....OCDDDDCO....',
      '...OCCDDDDDCO...',
      '..OCCDCOOCDDCO..',
      '.OCCDCO..OCDDCO.',
      '.ODDD0....ODDD0.',
      '..OOO......OOO..',
      '................',
      '................',
    ],
  },
  back: {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      D: PALETTE.creamMid,
    },
    grid: [
      '................',
      '................',
      '......OO........',
      '.....OCCO.......',
      '....OCCCO.......',
      '...OCCCCOOOOOO..',
      '..OCCCCCCCCCCCO.',
      '.OCCCCCCCCCCCCO.',
      '.ODDDDDDDDDDDDO.',
      '..ODDDDOOOOOOO..',
      '...ODDD0........',
      '....ODDO........',
      '.....ODO........',
      '......OO........',
      '................',
      '................',
    ],
  },
  pig: {
    colors: {
      O: PALETTE.outline,
      P: PALETTE.pigPink,
      L: PALETTE.pigHighlight,
      S: PALETTE.pigShadow,
      U: PALETTE.creamLight,
    },
    grid: [
      '................',
      '..OOO......OOO..',
      '.OPLPOOOOOOPLPO.',
      '.OPPPPLLLLPPPPO.',
      '..OOPLLLLLLPOO..',
      '..OPLPPPPPPPLO..',
      '.OPPPOPPPPOPPPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPPOOOOPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.OSPPPLOLOPPPPO.',
      '..OSSPSSSSPSSO..',
      '...OSSOOOOSSO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
  barn: {
    colors: {
      O: PALETTE.outline,
      R: PALETTE.barnRed,
      r: PALETTE.barnRedDark,
      W: PALETTE.roofMid,
      L: PALETTE.roofLight,
      C: PALETTE.creamMid,
      D: PALETTE.woodDeep,
    },
    grid: [
      '................',
      '......OOOO......',
      '....OOWLLWOO....',
      '...OWWWWWWWWO...',
      '..OWWOOOOOOWWO..',
      '.OOWOORRRROOWOO.',
      '..OOORRRRRROOO..',
      '..OORRCCCCRROO..',
      '..OORRCDDDRROO..',
      '..OORRCODDRROO..',
      '..OORRCDDDRROO..',
      '..OORRCDDDRROO..',
      '..OORRCDDDRROO..',
      '..OOOOOOOOOOOO..',
      '................',
      '................',
    ],
  },
  flag: {
    colors: {
      O: PALETTE.outline,
      W: PALETTE.woodLight,
      D: PALETTE.woodDark,
      C: PALETTE.creamLight,
      K: PALETTE.outline,
    },
    grid: [
      '................',
      '..OO............',
      '..OWOOOOOOOOOO..',
      '..OWCCKKCCKKCO..',
      '..OWCCKKCCKKCO..',
      '..OWKKCCKKCCKO..',
      '..OWKKCCKKCCKO..',
      '..OWCCKKCCKKCO..',
      '..OWOOOOOOOOOO..',
      '..OWO...........',
      '..OWO...........',
      '..ODO...........',
      '..ODO...........',
      '..ODO...........',
      '..OOO...........',
      '................',
    ],
  },
  camera: {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      M: PALETTE.creamMid,
      D: PALETTE.creamDark,
      G: PALETTE.goggleBlueLight,
      B: PALETTE.goggleBlueDark,
    },
    grid: [
      '................',
      '................',
      '.....OOOOOO.....',
      '....OCCCCCC0....',
      '..OOOMMMMMMOOO..',
      '.OCCCCCCCCCCCCO.',
      '.OCMMOOOOOOMMCO.',
      '.OCMOOGGGGOOMCO.',
      '.OCMOGCGGGGOMCO.',
      '.OCMOGGGBBBOMCO.',
      '.OCMMOOOOOOMMCO.',
      '.ODDDDDDDDDDDDO.',
      '..OOOOOOOOOOOO..',
      '................',
      '................',
      '................',
    ],
  },
  restart: {
    colors: {
      O: PALETTE.outline,
      C: PALETTE.creamLight,
      M: PALETTE.creamMid,
      D: PALETTE.creamDark,
    },
    grid: [
      '................',
      '.........OO.....',
      '....OOOOOOCO....',
      '...OCCCCCCCO....',
      '..OCCOOOOCCCO...',
      '.OCCO....OOOO...',
      '.OCMO...........',
      '.OCMO......OO...',
      '.OCMO.....OCMO..',
      '.ODDO.....ODDO..',
      '..ODDO...ODDO...',
      '...ODDOOODDO....',
      '....OODDDDO.....',
      '......OOOO......',
      '................',
      '................',
    ],
  },
  'pig-trotter': {
    colors: {
      O: PALETTE.outline,
      P: PALETTE.pigPink,
      L: PALETTE.pigHighlight,
      S: PALETTE.pigShadow,
      R: PALETTE.barnRedLight,
      r: PALETTE.barnRed,
    },
    grid: [
      '................',
      '..OOO......OOO..',
      '.OPLPOOOOOOPLPO.',
      '.OPPPPLLLLPPPPO.',
      '..OORRRRRRRROO..',
      '..ORRRRRRRRRRO..',
      '.OPPPOPPPPOPPPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPPOOOOPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.OSPPPLOLOPPPPO.',
      '..OrrPSSSSPrrO..',
      '...OrrOOOOrrO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
  'pig-rocket': {
    colors: {
      O: PALETTE.outline,
      P: PALETTE.pigPink,
      L: PALETTE.pigHighlight,
      S: PALETTE.pigShadow,
      B: PALETTE.goggleBlueLight,
      b: PALETTE.goggleBlue,
      C: PALETTE.creamLight,
    },
    grid: [
      '................',
      '..OOO......OOO..',
      '.OPLPOOOOOOPLPO.',
      '.OPPPPLLLLPPPPO.',
      '..OOBBBOOBBBOO..',
      '.OOBCBBOBBCBB0O.',
      '.OOBBBBOOBBBBOO.',
      '..OPPPPOOPPPPO..',
      '.OPPPPOOOOPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.OSPPPLOLOPPPPO.',
      '..OSSPSSSSPSSO..',
      '...OSSOOOOSSO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
  'pig-hopper': {
    colors: {
      O: PALETTE.outline,
      P: PALETTE.pigPink,
      L: PALETTE.pigHighlight,
      S: PALETTE.pigShadow,
      Y: PALETTE.bootYellowLight,
      y: PALETTE.bootYellow,
    },
    grid: [
      '......OOOO......',
      '..OOO.OYYO.OOO..',
      '.OPLPOOOOOOPLPO.',
      '.OPPPPLLLLPPPPO.',
      '..OOPLLLLLLPOO..',
      '..OPLPPPPPPPLO..',
      '.OPPPOPPPPOPPPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPPOOOOPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.OSPPPLOLOPPPPO.',
      '..OyyPSSSSPyyO..',
      '...OyyOOOOyyO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
  'pig-roller': {
    colors: {
      O: PALETTE.outline,
      P: PALETTE.pigPink,
      L: PALETTE.pigHighlight,
      S: PALETTE.pigShadow,
      G: PALETTE.helmetGreenLight,
      g: PALETTE.helmetGreen,
      C: PALETTE.creamMid,
    },
    grid: [
      '....OOOOOOOO....',
      '..OOGGGCCGGGOO..',
      '.OGGGGGCCGGGGGO.',
      '.OgggggCCgggggO.',
      '.OOOOOOOOOOOOOO.',
      '..OPLPPPPPPPLO..',
      '.OPPPOPPPPOPPPO.',
      '.OPPPOOPPPPOOPO.',
      '.OPPPPOOOOPPPPO.',
      '.OPPPPLLLLPPPPO.',
      '.OSPPPLOLOPPPPO.',
      '..OSSPSSSSPSSO..',
      '...OSSOOOOSSO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
};

export function renderPixelIconSvg(name: PixelIconName, sizePx = 24): string {
  const def = PIXEL_ICONS_16[name];
  const rects: string[] = [];

  for (let y = 0; y < def.grid.length; y++) {
    const row = def.grid[y] ?? '';
    for (let x = 0; x < row.length; x++) {
      const ch = row[x] ?? '.';
      if (ch === '.') continue;
      // Treat typo '0' gracefully as outline 'O'
      const fill = def.colors[ch] ?? (ch === '0' ? PALETTE.outline : undefined);
      if (fill) {
        rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`);
      }
    }
  }

  return `<svg class="pixel-icon-svg" viewBox="0 0 16 16" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}
