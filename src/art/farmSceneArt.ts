import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { hash2D, PixelBuffer } from './pixelBuffer';

export const WORLD_W = 640;
export const WORLD_H = 700;
export const HORIZON_Y = 172;

export interface TrackPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Centerline of the winding S-curve muddy dirt track (world coordinates).
 * Starts inside the open barn doors, sweeps left-down, bends across the
 * foreground, and climbs diagonally up-right toward the woodland ridge.
 */
export const TRACK_WAYPOINTS: readonly TrackPoint[] = [
  { x: 252, y: 242 },
  { x: 266, y: 254 },
  { x: 235, y: 264 },
  { x: 184, y: 274 },
  { x: 162, y: 292 },
  { x: 185, y: 312 },
  { x: 242, y: 320 },
  { x: 300, y: 306 },
  { x: 344, y: 278 },
  { x: 382, y: 246 },
  { x: 420, y: 218 },
  { x: 458, y: 196 },
  { x: 492, y: 182 },
];

export interface FarmSceneTextures {
  sky: Texture;
  world: Texture;
  clouds: Texture[];
}

function makeNearestTexture(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Banded dusk sky — crisp horizontal pixel color bands with subtle 2x2 Bayer dithering.
 * Strictly zero smooth CSS or canvas gradients.
 */
function buildBandedSkyTexture(): Texture {
  const skyH = HORIZON_Y + 24;
  const buf = new PixelBuffer(WORLD_W, skyH);

  const bands: ReadonlyArray<{ untilY: number; hex: string }> = [
    { untilY: 74, hex: PALETTE.skyTop },
    { untilY: 100, hex: PALETTE.skyBand1 },
    { untilY: 120, hex: PALETTE.skyBand2 },
    { untilY: 138, hex: PALETTE.skyBand3 },
    { untilY: 154, hex: PALETTE.skyBand4 },
    { untilY: 167, hex: PALETTE.skyBand5 },
    { untilY: skyH, hex: PALETTE.skyHorizon },
  ];

  const bayer2 = [
    [0, 2],
    [3, 1],
  ];

  for (let y = 0; y < skyH; y++) {
    let bandIdx = 0;
    while (bandIdx < bands.length - 1 && y >= (bands[bandIdx]?.untilY ?? skyH)) {
      bandIdx++;
    }
    const curr = bands[bandIdx]!;
    const prev = bands[Math.max(0, bandIdx - 1)]!;
    const bandTop = bandIdx === 0 ? 0 : (bands[bandIdx - 1]?.untilY ?? 0);
    const distFromEdge = y - bandTop;

    for (let x = 0; x < WORLD_W; x++) {
      let hex = curr.hex;
      if (bandIdx > 0 && distFromEdge < 4) {
        const threshold = (bayer2[y & 1]?.[x & 1] ?? 0) + 0.5;
        if (distFromEdge < threshold) {
          hex = prev.hex;
        }
      }
      buf.set(x, y, hex);
    }
  }

  return makeNearestTexture(buf);
}

/**
 * Hand-crafted flat-bottomed 16-bit dusk clouds with lit upper rim & cool underside.
 */
function buildCloudTextures(): Texture[] {
  const configs = [
    {
      w: 76,
      h: 22,
      puffs: [
        [20, 14, 14, 6],
        [34, 10, 16, 8],
        [48, 13, 14, 6],
        [60, 15, 10, 4],
      ],
    },
    {
      w: 58,
      h: 16,
      puffs: [
        [15, 10, 11, 4],
        [28, 7, 13, 6],
        [42, 10, 11, 4],
      ],
    },
    {
      w: 92,
      h: 20,
      puffs: [
        [18, 13, 14, 4],
        [36, 10, 18, 6],
        [56, 11, 16, 6],
        [74, 13, 12, 4],
      ],
    },
  ];

  return configs.map((cfg) => {
    const buf = new PixelBuffer(cfg.w, cfg.h);
    const baseY = cfg.h - 4;
    for (const [cx, cy, rx, ry] of cfg.puffs) {
      buf.fillEllipse(cx!, cy! + 2, rx!, ry!, PALETTE.cloudShadow);
    }
    for (const [cx, cy, rx, ry] of cfg.puffs) {
      buf.fillEllipse(cx!, cy! + 1, rx! - 1, Math.max(2, ry! - 1), PALETTE.cloudMid);
    }
    for (const [cx, cy, rx, ry] of cfg.puffs) {
      buf.fillEllipse(cx!, cy!, Math.max(3, rx! - 3), Math.max(2, ry! - 2), PALETTE.cloudLight);
    }
    for (let y = baseY; y < cfg.h; y++) {
      for (let x = 0; x < cfg.w; x++) {
        const idx = (y * cfg.w + x) * 4;
        buf.data[idx + 3] = 0;
      }
    }
    return makeNearestTexture(buf);
  });
}

/**
 * Hand-crafted organic broadleaf oak tree with multi-lobed canopy clusters,
 * warm sunlit upper-left leaf tufts, deep canopy shadow, and gnarled trunk.
 */
function drawOakTree(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  radius: number,
  options: { distant?: boolean; variant?: number } = {},
): void {
  const distant = options.distant ?? false;
  const v = options.variant ?? 0;

  const trunkH = Math.max(6, Math.round(radius * 0.72));
  const trunkW = Math.max(3, Math.round(radius * 0.24));
  const canopyY = baseY - trunkH - Math.round(radius * 0.42);

  // Soft ground contact shadow for midground/foreground oaks
  if (!distant) {
    buf.fillEllipse(cx + 2, baseY + 1, Math.round(radius * 0.92), Math.max(3, Math.round(radius * 0.24)), PALETTE.grassDeep, 155);
  }

  // Trunk with subtle root flare
  const trunkColor = distant ? '#3C3227' : PALETTE.woodDark;
  const trunkLit = distant ? '#4F4232' : PALETTE.woodLight;
  const trunkOutline = distant ? '#2C2A22' : PALETTE.outline;
  buf.fillRect(cx - Math.floor(trunkW / 2) - 1, baseY - trunkH - 3, trunkW + 2, trunkH + 4, trunkOutline);
  buf.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH - 2, trunkW, trunkH + 2, trunkColor);
  buf.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH - 2, Math.max(1, Math.floor(trunkW / 2)), trunkH + 1, trunkLit);

  // Overlapping asymmetrical leaf lobes
  const lean = v % 2 === 0 ? -1 : 1;
  const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [cx - Math.round(radius * 0.56), canopyY + Math.round(radius * 0.16), Math.round(radius * 0.58), Math.round(radius * 0.46)],
    [cx + Math.round(radius * 0.54), canopyY + Math.round(radius * 0.2), Math.round(radius * 0.55), Math.round(radius * 0.44)],
    [cx + lean * Math.round(radius * 0.14), canopyY - Math.round(radius * 0.34), Math.round(radius * 0.64), Math.round(radius * 0.5)],
    [cx - Math.round(radius * 0.28), canopyY - Math.round(radius * 0.12), Math.round(radius * 0.62), Math.round(radius * 0.52)],
    [cx + Math.round(radius * 0.24), canopyY + Math.round(radius * 0.06), Math.round(radius * 0.6), Math.round(radius * 0.48)],
  ];

  const shadowHex = distant ? '#31422A' : PALETTE.pineDark;
  const darkHex = distant ? '#3D5231' : PALETTE.grassDeep;
  const midHex = distant ? '#4E653A' : PALETTE.grassDark;
  const lightHex = distant ? '#637A45' : PALETTE.grassLight;
  const brightHex = distant ? '#768D50' : PALETTE.grassBright;

  // Outline / outer rim
  if (!distant) {
    for (const [lx, ly, rx, ry] of lobes) {
      buf.fillEllipse(lx, ly, rx + 1, ry + 1, PALETTE.outline);
    }
  }

  // Deep underside mass
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx, ly + 1, rx, ry, shadowHex);
  }
  // Core shaded foliage
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx - 1, ly, Math.max(3, rx - 1), Math.max(3, ry - 1), darkHex);
  }
  // Mid foliage clusters shifted slightly upper-left toward warm dusk light
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx - 2, ly - 2, Math.max(2, rx - 3), Math.max(2, ry - 3), midHex);
  }
  // Sunlit crown clusters (top 3 lobes catch golden-dusk sun)
  for (let i = 0; i < 4; i++) {
    const [lx, ly, rx, ry] = lobes[i]!;
    buf.fillEllipse(lx - 3, ly - 3, Math.max(2, rx - 5), Math.max(2, ry - 4), lightHex);
    if (i === 2 || i === 3) {
      buf.fillEllipse(lx - 4, ly - 4, Math.max(2, rx - 7), Math.max(1, ry - 6), brightHex);
    }
  }
}

/**
 * Varied asymmetric conifer/pine tree with scalloped drooping boughs and
 * natural width/height/lean diversity (replaces copy-pasted rigid triangles).
 */
function drawOrganicPine(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  height: number,
  options: { widthScale?: number; lean?: number; distant?: boolean; shade?: 'dark' | 'mid' | 'warm' } = {},
): void {
  const widthScale = options.widthScale ?? 1.0;
  const lean = options.lean ?? 0;
  const distant = options.distant ?? false;
  const shade = options.shade ?? 'mid';

  const trunkW = Math.max(2, Math.floor(height * 0.11));
  const trunkH = Math.max(4, Math.floor(height * 0.17));

  if (!distant) {
    buf.fillEllipse(cx + 1, baseY + 1, Math.max(5, Math.round(height * 0.25 * widthScale)), 3, PALETTE.grassDeep, 145);
  }
  buf.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH, trunkW, trunkH + 1, distant ? '#362D24' : PALETTE.woodDeep);

  const deepHex = distant ? '#2C3D28' : shade === 'dark' ? '#192817' : PALETTE.pineDark;
  const midHex = distant ? '#3A4F31' : shade === 'dark' ? PALETTE.pineDark : PALETTE.pineMid;
  const litHex = distant ? '#4E653C' : shade === 'warm' ? PALETTE.grassDark : PALETTE.pineLight;
  const rimHex = distant ? '#627848' : PALETTE.grassMid;

  const tiers = Math.max(4, Math.min(7, Math.floor(height / 8) + 1));
  for (let t = tiers - 1; t >= 0; t--) {
    const frac = t / Math.max(1, tiers - 1);
    const tierCx = Math.round(cx + lean * (1 - frac) * 2);
    const tierTop = Math.round(baseY - height + frac * (height * 0.62));
    const tierH = Math.max(6, Math.round(height * (0.24 + frac * 0.08)));
    const tierBot = tierTop + tierH;
    const asymL = (t % 2 === 0 ? 1 : -1) * Math.max(0, Math.round(height * 0.03));
    const halfWL = Math.max(3, Math.round((2.5 + frac * height * 0.3) * widthScale) + asymL);
    const halfWR = Math.max(3, Math.round((2.5 + frac * height * 0.3) * widthScale) - asymL);

    const boughPoly: Array<[number, number]> = [
      [tierCx, tierTop],
      [tierCx - halfWL, tierBot - 1],
      [tierCx - Math.round(halfWL * 0.45), tierBot + 1],
      [tierCx, tierBot],
      [tierCx + Math.round(halfWR * 0.45), tierBot + 1],
      [tierCx + halfWR, tierBot - 1],
    ];

    if (!distant) {
      buf.fillPolygon(
        [
          [tierCx, tierTop - 1],
          [tierCx - halfWL - 1, tierBot],
          [tierCx, tierBot + 2],
          [tierCx + halfWR + 1, tierBot],
        ],
        PALETTE.outline,
      );
    }

    // Shadowed full bough
    buf.fillPolygon(boughPoly, deepHex);
    // Mid bough mass
    buf.fillPolygon(
      [
        [tierCx, tierTop],
        [tierCx - halfWL + 1, tierBot - 1],
        [tierCx + Math.round(halfWR * 0.35), tierBot - 1],
      ],
      midHex,
    );
    // Sunlit upper-left boughs
    buf.fillPolygon(
      [
        [tierCx, tierTop + 1],
        [tierCx - halfWL + 2, tierBot - 2],
        [tierCx - 1, tierBot - 3],
      ],
      litHex,
    );
    if (t <= 2) {
      buf.drawLine(tierCx, tierTop + 1, tierCx - Math.max(2, halfWL - 2), tierBot - 3, rimHex);
    }
  }
}

/**
 * Cohesive scalloped distant woodland treeline along the horizon ridge so
 * individual pines/oaks emerge naturally from forest cover.
 */
function drawDistantTreeline(buf: PixelBuffer, xStart: number, xEnd: number, baseYFn: (x: number) => number): void {
  for (let x = xStart; x <= xEnd; x++) {
    const baseY = baseYFn(x);
    const crownH = Math.round(
      7 +
        Math.sin(x * 0.14) * 3.5 +
        Math.cos(x * 0.29 + 1.1) * 2.4 +
        Math.sin(x * 0.06 - 0.5) * 4.0,
    );
    const topY = baseY - Math.max(3, crownH);
    for (let y = topY; y <= baseY + 6; y++) {
      const hex = y < topY + 2 ? '#596C44' : y < topY + 6 ? '#465838' : '#35452D';
      buf.set(x, y, hex);
    }
  }
}

function drawSplitRailFence(
  buf: PixelBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  segments: number,
): void {
  const dx = (x1 - x0) / segments;
  const dy = (y1 - y0) / segments;

  for (let r = 0; r < 2; r++) {
    const ryOff = r === 0 ? -9 : -4;
    buf.drawLine(x0, y0 + ryOff - 1, x1, y1 + ryOff - 1, PALETTE.outline, 1);
    buf.drawLine(x0, y0 + ryOff, x1, y1 + ryOff, PALETTE.woodLight, 2);
    buf.drawLine(x0, y0 + ryOff + 1, x1, y1 + ryOff + 1, PALETTE.woodDark, 1);
    buf.drawLine(x0, y0 + ryOff + 2, x1, y1 + ryOff + 2, PALETTE.outline, 1);
  }

  for (let i = 0; i <= segments; i++) {
    const px = Math.round(x0 + dx * i);
    const py = Math.round(y0 + dy * i);
    buf.fillRect(px - 2, py - 14, 5, 16, PALETTE.outline);
    buf.fillRect(px - 1, py - 13, 2, 14, PALETTE.woodLight);
    buf.fillRect(px + 1, py - 13, 1, 14, PALETTE.woodDark);
    buf.set(px - 1, py - 13, PALETTE.woodHighlight);
  }
}

function drawBarrel(buf: PixelBuffer, cx: number, baseY: number): void {
  buf.fillRect(cx - 5, baseY - 12, 10, 12, PALETTE.outline);
  buf.fillRect(cx - 4, baseY - 11, 8, 10, PALETTE.woodMid);
  buf.fillRect(cx - 4, baseY - 11, 3, 10, PALETTE.woodLight);
  buf.fillRect(cx + 2, baseY - 11, 2, 10, PALETTE.woodDark);
  buf.fillRect(cx - 3, baseY - 11, 6, 2, PALETTE.woodHighlight);
  buf.fillRect(cx - 4, baseY - 8, 8, 1, PALETTE.ironDark);
  buf.fillRect(cx - 4, baseY - 4, 8, 1, PALETTE.ironDark);
  buf.set(cx - 3, baseY - 8, PALETTE.ironLight);
  buf.set(cx - 3, baseY - 4, PALETTE.ironLight);
}

function drawDistantShed(buf: PixelBuffer, x: number, y: number): void {
  buf.fillRect(x, y + 6, 18, 11, PALETTE.outline);
  buf.fillRect(x + 1, y + 7, 10, 9, PALETTE.barnRedDark);
  buf.fillRect(x + 11, y + 7, 6, 9, PALETTE.barnRedShadow);
  const roof: Array<[number, number]> = [
    [x - 1, y + 7],
    [x + 6, y],
    [x + 15, y + 1],
    [x + 19, y + 7],
  ];
  buf.fillPolygon(roof, PALETTE.roofDark);
  buf.strokePolygon(roof, PALETTE.outline);
}

/**
 * Draws the hero Weathered Red Gambrel Barn with:
 * - ZERO roof text (clean weathered overlapping wooden shingles/planks)
 * - Structurally solid main left timber wall extending directly beneath the upper roof overhang
 * - Flush-attached left lean-to shed roof joined cleanly into the red timber wall with matching
 *   perspective planks, crisp eave shadows, sturdy timber support posts, and zero background gap!
 */
function drawHeroBarn(buf: PixelBuffer): void {
  const bx = 122;
  const by = 112;

  // Soft grounded barn footprint shadow on the pasture
  buf.fillEllipse(bx + 92, by + 138, 96, 12, PALETTE.grassDeep, 120);

  // 1) Right back lean-to extension (tucked cleanly behind right facade)
  const rightLeanRoof: Array<[number, number]> = [
    [bx + 152, by + 84],
    [bx + 184, by + 94],
    [bx + 182, by + 100],
    [bx + 150, by + 91],
  ];
  buf.fillRect(bx + 150, by + 91, 30, 35, PALETTE.outline);
  buf.fillRect(bx + 151, by + 92, 28, 33, PALETTE.barnRedShadow);
  for (let x = bx + 155; x < bx + 178; x += 5) {
    buf.drawLine(x, by + 92, x, by + 124, PALETTE.outline);
  }
  buf.fillPolygon(rightLeanRoof, PALETTE.roofDark);
  buf.strokePolygon(rightLeanRoof, PALETTE.outline);

  // 2) Main front red barn gable wall (right-facing facade with double doors)
  const gableWall: Array<[number, number]> = [
    [bx + 104, by + 68],
    [bx + 126, by + 26],
    [bx + 144, by + 12],
    [bx + 158, by + 26],
    [bx + 168, by + 68],
    [bx + 168, by + 132],
    [bx + 104, by + 142],
  ];
  buf.fillPolygon(gableWall, PALETTE.barnRed);

  // Clean vertical barn timber planks (zero noisy static!)
  for (let x = bx + 106; x < bx + 167; x++) {
    const plankCol = (x - bx) % 5;
    const isShadowStrip = x >= bx + 157;
    for (let y = by + 14; y < by + 142; y++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 158 && buf.data[idx + 1] === 59) {
        if (isShadowStrip) {
          buf.set(x, y, plankCol === 0 ? PALETTE.barnRedShadow : PALETTE.barnRedDark);
        } else if (plankCol === 0) {
          buf.set(x, y, PALETTE.barnRedDark);
        } else if (plankCol === 1) {
          buf.set(x, y, PALETTE.barnRedLight);
        }
      }
    }
  }
  // Crisp eave shadow cast under the gable bargeboard overhang
  buf.drawLine(bx + 126, by + 29, bx + 144, by + 15, PALETTE.barnRedShadow, 2);
  buf.drawLine(bx + 144, by + 15, bx + 157, by + 28, PALETTE.barnRedShadow, 2);
  buf.drawLine(bx + 157, by + 28, bx + 167, by + 70, PALETTE.barnRedShadow, 2);
  buf.strokePolygon(gableWall, PALETTE.outline);

  // 3) FULL-HEIGHT Main Barn Left Side Timber Wall!
  // Extends snugly UP behind the upper gambrel roof overhang (by + 66..74) down to ground (by + 132..142)
  // so ZERO green grass pixels can EVER leak through between the upper roof and lean-to roof!
  const mainLeftWall: Array<[number, number]> = [
    [bx + 12, by + 66],
    [bx + 104, by + 74],
    [bx + 104, by + 142],
    [bx + 12, by + 133],
  ];
  buf.fillPolygon(mainLeftWall, PALETTE.barnRedDark);
  for (let x = bx + 14; x < bx + 103; x++) {
    const plankCol = (x - bx) % 5;
    for (let y = by + 66; y < by + 142; y++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 110 && buf.data[idx + 1] === 36) {
        if (plankCol === 0) {
          buf.set(x, y, PALETTE.barnRedShadow);
        } else if (plankCol === 1 && y > by + 78) {
          buf.set(x, y, PALETTE.barnRed);
        }
      }
    }
  }
  // Crisp deep shadow cast directly beneath upper gambrel roof eaves onto the red timber wall
  const upperEaveShadow: Array<[number, number]> = [
    [bx + 12, by + 68],
    [bx + 104, by + 76],
    [bx + 104, by + 81],
    [bx + 12, by + 73],
  ];
  buf.fillPolygon(upperEaveShadow, PALETTE.barnRedShadow);
  buf.strokePolygon(mainLeftWall, PALETTE.outline);

  // 4) Attached Left Lean-To Shed (lower red end-wall, open hay bay, sturdy timber posts)
  // Far-left enclosed red wall of the lean-to
  const leanEndWall: Array<[number, number]> = [
    [bx + 2, by + 98],
    [bx + 36, by + 101],
    [bx + 36, by + 136],
    [bx + 2, by + 132],
  ];
  buf.fillPolygon(leanEndWall, PALETTE.barnRedDark);
  for (let x = bx + 5; x < bx + 35; x += 5) {
    for (let y = by + 98; y < by + 136; y++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 110 && buf.data[idx + 1] === 36) {
        buf.set(x, y, PALETTE.barnRedShadow);
      }
    }
  }
  buf.strokePolygon(leanEndWall, PALETTE.outline);

  // Shadowed open hay storage bay under the lean-to roof
  const hayBay: Array<[number, number]> = [
    [bx + 36, by + 101],
    [bx + 90, by + 106],
    [bx + 90, by + 141],
    [bx + 36, by + 136],
  ];
  buf.fillPolygon(hayBay, PALETTE.woodDeep);
  // Subtle interior vertical barn planks in deep shadow
  for (let x = bx + 42; x < bx + 88; x += 6) {
    buf.drawLine(x, by + 104, x, by + 138, '#2C1A10');
  }

  // Stacked golden hay bales inside the sheltered bay
  buf.fillRect(bx + 42, by + 115, 20, 12, PALETTE.hayDark);
  buf.fillRect(bx + 43, by + 116, 18, 4, PALETTE.hayLight);
  buf.fillRect(bx + 43, by + 120, 18, 6, PALETTE.hayMid);
  buf.fillRect(bx + 48, by + 116, 1, 10, PALETTE.woodDark);
  buf.fillRect(bx + 56, by + 116, 1, 10, PALETTE.woodDark);
  buf.fillRect(bx + 42, by + 115, 20, 1, PALETTE.outline);

  buf.fillRect(bx + 55, by + 120, 22, 13, PALETTE.hayDark);
  buf.fillRect(bx + 56, by + 121, 20, 4, PALETTE.hayLight);
  buf.fillRect(bx + 56, by + 125, 20, 7, PALETTE.hayMid);
  buf.fillRect(bx + 62, by + 121, 1, 11, PALETTE.woodDark);
  buf.fillRect(bx + 70, by + 121, 1, 11, PALETTE.woodDark);
  buf.fillRect(bx + 55, by + 120, 22, 1, PALETTE.outline);

  // Dark eave shadow cast cleanly underneath the lean-to roof across the end-wall & bay
  buf.fillPolygon(
    [
      [bx + 3, by + 99],
      [bx + 35, by + 102],
      [bx + 35, by + 107],
      [bx + 3, by + 104],
    ],
    PALETTE.barnRedShadow,
  );
  buf.fillPolygon(
    [
      [bx + 36, by + 102],
      [bx + 89, by + 107],
      [bx + 89, by + 112],
      [bx + 36, by + 107],
    ],
    '#26160E',
  );

  // Sturdy wooden support posts standing squarely under the lean-to eaves
  const leanPosts: ReadonlyArray<readonly [number, number, number]> = [
    [bx + 2, by + 98, 35],
    [bx + 35, by + 101, 36],
    [bx + 62, by + 104, 36],
    [bx + 87, by + 106, 36],
  ];
  for (const [px, py, ph] of leanPosts) {
    buf.fillRect(px, py, 5, ph, PALETTE.outline);
    buf.fillRect(px + 1, py + 1, 2, ph - 2, PALETTE.woodLight);
    buf.fillRect(px + 3, py + 1, 1, ph - 2, PALETTE.woodDark);
  }
  // Diagonal timber knee braces under the lean-to beam
  buf.drawLine(bx + 40, by + 108, bx + 45, by + 103, PALETTE.woodMid, 2);
  buf.drawLine(bx + 67, by + 110, bx + 72, by + 105, PALETTE.woodMid, 2);
  buf.drawLine(bx + 86, by + 112, bx + 81, by + 107, PALETTE.woodMid, 2);

  // Horizontal wooden corral rail across the open hay bay
  buf.drawLine(bx + 36, by + 127, bx + 92, by + 132, PALETTE.outline, 1);
  buf.drawLine(bx + 36, by + 128, bx + 92, by + 133, PALETTE.woodLight, 2);
  buf.drawLine(bx + 36, by + 130, bx + 92, by + 135, PALETTE.woodDark, 1);
  buf.drawLine(bx + 36, by + 131, bx + 92, by + 136, PALETTE.outline, 1);

  // 5) FLUSH-ATTACHED Left Lean-To Shed Roof!
  // Back edge attaches flush into the red side timber wall along [bx+12, by+78] -> [bx+104, by+86]
  // Front eave slopes cleanly outward-downward with matching axonometric perspective to [bx-4, by+98] -> [bx+90, by+106]
  const leanRoof: Array<[number, number]> = [
    [bx + 12, by + 78],
    [bx + 104, by + 86],
    [bx + 90, by + 106],
    [bx - 4, by + 98],
  ];
  buf.fillPolygon(leanRoof, PALETTE.roofDark);

  // Horizontal overlapping shingle courses matching the main roof perspective slope!
  for (let y = by + 78; y <= by + 106; y++) {
    for (let x = bx - 4; x <= bx + 104; x++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 110 && buf.data[idx + 1] === 76) {
        const slopeAdj = y - Math.floor((x - bx) * 0.085);
        const course = Math.floor(slopeAdj / 6);
        const rowInCourse = ((slopeAdj % 6) + 6) % 6;
        const tileId = Math.floor((x + course * 9) / 11);
        const shadePick = (tileId * 7 + course * 3) % 5;

        if (rowInCourse === 0) {
          buf.set(x, y, PALETTE.roofShadow);
        } else if (rowInCourse === 1) {
          buf.set(x, y, PALETTE.roofMid);
        } else if ((x + course * 9) % 11 === 0) {
          buf.set(x, y, PALETTE.roofShadow);
        } else {
          buf.set(x, y, shadePick === 0 ? PALETTE.roofShadow : shadePick === 3 ? PALETTE.roofMid : PALETTE.roofDark);
        }
      }
    }
  }
  // Crisp timber flashing beam where lean-to joins flush into main red wall
  buf.drawLine(bx + 12, by + 78, bx + 104, by + 86, PALETTE.outline, 2);
  buf.drawLine(bx + 12, by + 79, bx + 104, by + 87, PALETTE.roofShadow, 1);
  // Front wooden fascia trim beam along the lean-to eave
  buf.drawLine(bx - 4, by + 99, bx + 90, by + 107, PALETTE.woodDark, 2);
  buf.drawLine(bx - 4, by + 98, bx + 90, by + 106, PALETTE.roofLight, 1);
  buf.strokePolygon(leanRoof, PALETTE.outline);
  // Side bargeboard trim on the right edge of the lean-to roof
  buf.drawLine(bx + 104, by + 86, bx + 90, by + 106, PALETTE.outline, 2);
  buf.drawLine(bx + 103, by + 87, bx + 90, by + 105, PALETTE.roofLight, 1);

  // 6) MAIN SLOPED GAMBREL BARN ROOF (Clean Weathered Cedar Shingles — ZERO ROOF TEXT!)
  const upperSlope: Array<[number, number]> = [
    [bx + 42, by + 6],
    [bx + 144, by + 12],
    [bx + 126, by + 30],
    [bx + 26, by + 24],
  ];
  const lowerSlope: Array<[number, number]> = [
    [bx + 26, by + 24],
    [bx + 126, by + 30],
    [bx + 106, by + 76],
    [bx + 8, by + 68],
  ];

  buf.fillPolygon(upperSlope, PALETTE.roofMid);
  buf.fillPolygon(lowerSlope, PALETTE.roofMid);

  // Coherent overlapping wooden cedar shingle courses (zero random static, zero text)
  for (let y = by + 6; y <= by + 76; y++) {
    for (let x = bx + 8; x <= bx + 144; x++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 148 && buf.data[idx + 1] === 110) {
        const slopeAdj = y - Math.floor((x - bx) * 0.068);
        const isUpper = y < by + 24 + Math.floor((x - bx - 26) * 0.06);
        const courseH = isUpper ? 6 : 7;
        const course = Math.floor(slopeAdj / courseH);
        const rowInCourse = ((slopeAdj % courseH) + courseH) % courseH;
        const tileW = 12;
        const shiftedX = x + (course % 2) * 6 + course * 3;
        const tileId = Math.floor(shiftedX / tileW);
        const seamX = ((shiftedX % tileW) + tileW) % tileW === 0;
        const tone = (tileId * 13 + course * 5) % 6;

        if (rowInCourse === 0) {
          buf.set(x, y, PALETTE.roofShadow);
        } else if (rowInCourse === 1) {
          buf.set(x, y, isUpper ? PALETTE.creamDark : PALETTE.roofLight);
        } else if (seamX) {
          buf.set(x, y, PALETTE.roofDark);
        } else if (isUpper) {
          buf.set(x, y, tone === 0 ? PALETTE.roofDark : tone >= 4 ? PALETTE.roofLight : PALETTE.roofMid);
        } else {
          buf.set(
            x,
            y,
            tone === 0 ? PALETTE.roofDark : tone === 5 ? PALETTE.roofLight : PALETTE.roofMid,
          );
        }
      }
    }
  }

  // Sunlit wooden ridge beam along very top crest + crisp gambrel break line
  buf.drawLine(bx + 42, by + 7, bx + 144, by + 13, PALETTE.creamDark, 2);
  buf.drawLine(bx + 26, by + 25, bx + 126, by + 31, PALETTE.roofLight, 1);
  // Crisp bottom roof eave fascia trim
  buf.drawLine(bx + 8, by + 68, bx + 106, by + 76, PALETTE.roofDark, 2);

  buf.strokePolygon(upperSlope, PALETTE.outline);
  buf.strokePolygon(lowerSlope, PALETTE.outline);
  // Right gable bargeboard overhang
  buf.drawLine(bx + 144, by + 12, bx + 158, by + 26, PALETTE.outline, 2);
  buf.drawLine(bx + 158, by + 26, bx + 170, by + 68, PALETTE.outline, 2);
  buf.drawLine(bx + 144, by + 13, bx + 157, by + 27, PALETTE.creamDark, 1);
  buf.drawLine(bx + 157, by + 27, bx + 169, by + 68, PALETTE.roofLight, 1);

  // Small classic timber hay-hood beam jutting out at gable apex
  buf.fillRect(bx + 142, by + 15, 7, 3, PALETTE.outline);
  buf.fillRect(bx + 143, by + 16, 5, 1, PALETTE.woodHighlight);

  // 7) Hayloft window in upper gable with tidy cream trim & hay peeking out
  buf.fillRect(bx + 134, by + 35, 16, 16, PALETTE.outline);
  buf.fillRect(bx + 135, by + 36, 14, 14, PALETTE.creamDark);
  buf.fillRect(bx + 137, by + 38, 10, 10, PALETTE.outline);
  buf.fillRect(bx + 138, by + 39, 8, 8, PALETTE.woodDeep);
  buf.fillRect(bx + 139, by + 44, 6, 3, PALETTE.hayMid);
  buf.set(bx + 141, by + 43, PALETTE.hayLight);

  // 8) Barn front double doors (open onto the muddy track!)
  buf.fillRect(bx + 114, by + 84, 46, 54, PALETTE.outline);
  buf.fillRect(bx + 115, by + 85, 44, 52, PALETTE.creamDark);
  buf.fillRect(bx + 123, by + 91, 28, 45, PALETTE.outline);
  buf.fillRect(bx + 124, by + 92, 26, 44, PALETTE.woodDeep);
  buf.fillRect(bx + 124, by + 126, 26, 10, PALETTE.mudDark);

  // Left swung-open barn door panel (red with cream X-brace)
  buf.fillRect(bx + 109, by + 88, 14, 49, PALETTE.outline);
  buf.fillRect(bx + 110, by + 89, 12, 47, PALETTE.barnRed);
  buf.drawLine(bx + 110, by + 89, bx + 121, by + 135, PALETTE.creamMid);
  buf.drawLine(bx + 121, by + 89, bx + 110, by + 135, PALETTE.creamMid);
  buf.fillRect(bx + 110, by + 89, 12, 2, PALETTE.creamMid);
  buf.fillRect(bx + 110, by + 134, 12, 2, PALETTE.creamMid);

  // Right swung-open barn door panel
  buf.fillRect(bx + 151, by + 85, 12, 47, PALETTE.outline);
  buf.fillRect(bx + 152, by + 86, 10, 45, PALETTE.barnRedDark);
  buf.drawLine(bx + 152, by + 86, bx + 161, by + 130, PALETTE.creamDark);
  buf.drawLine(bx + 161, by + 86, bx + 152, by + 130, PALETTE.creamDark);

  // Rustic barrels beside barn
  drawBarrel(buf, bx + 101, by + 144);
  drawBarrel(buf, bx + 174, by + 132);
  drawBarrel(buf, bx + 10, by + 136);
}

/**
 * Evaluates minimum distance and nearest segment parameter t in [0, 1]
 * along the polyline defined by TRACK_WAYPOINTS.
 */
function sampleTrackDistance(x: number, y: number): { dist: number; t: number; width: number } {
  let minDist = 1e9;
  let bestT = 0;
  const totalSegs = TRACK_WAYPOINTS.length - 1;

  for (let i = 0; i < totalSegs; i++) {
    const a = TRACK_WAYPOINTS[i]!;
    const b = TRACK_WAYPOINTS[i + 1]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy;
    let u = lenSq > 0 ? ((x - a.x) * vx + (y - a.y) * vy) / lenSq : 0;
    u = Math.max(0, Math.min(1, u));
    const px = a.x + u * vx;
    const py = a.y + u * vy;
    const dx = x - px;
    const dy = (y - py) * 1.38;
    const d = Math.hypot(dx, dy);
    if (d < minDist) {
      minDist = d;
      bestT = (i + u) / totalSegs;
    }
  }

  const foregroundBoost = Math.sin(Math.min(1, bestT * 1.15) * Math.PI);
  const width = 14 + foregroundBoost * 24 + (1 - bestT) * 4;
  return { dist: minDist, t: bestT, width };
}

/**
 * Draws an intentional 16-bit meadow grass tuft (3-blade cluster, zero random speckle).
 */
function drawGrassTuft(buf: PixelBuffer, x: number, y: number, sunlit: boolean): void {
  const dark = sunlit ? PALETTE.grassMid : PALETTE.grassDeep;
  const light = sunlit ? PALETTE.grassBright : PALETTE.grassLight;
  buf.fillRect(x - 2, y, 5, 1, dark);
  buf.set(x - 2, y - 1, light);
  buf.set(x - 3, y - 2, light);
  buf.set(x, y - 1, light);
  buf.set(x, y - 2, sunlit ? '#89A852' : light);
  buf.set(x + 2, y - 1, dark);
  buf.set(x + 3, y - 2, light);
}

/**
 * Draws a cozy pixel clover & meadow wildflower cluster.
 */
function drawCloverPatch(buf: PixelBuffer, x: number, y: number, hasBlossom: boolean, yellow: boolean): void {
  buf.fillEllipse(x, y, 4, 2, PALETTE.grassDark);
  buf.set(x - 2, y - 1, PALETTE.grassLight);
  buf.set(x + 1, y - 1, PALETTE.grassBright);
  buf.set(x - 1, y, PALETTE.grassBright);
  if (hasBlossom) {
    const col = yellow ? PALETTE.flowerYellow : PALETTE.flowerCream;
    buf.set(x - 2, y - 2, col);
    buf.set(x + 2, y - 1, col);
    if (yellow) buf.set(x, y - 2, PALETTE.flowerCream);
  }
}

/**
 * Draws a layered scalloped 16-bit leafy farm hedgerow bush.
 */
function drawLeafyBush(buf: PixelBuffer, cx: number, cy: number, rx: number, ry: number): void {
  const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [cx - Math.round(rx * 0.45), cy + 1, Math.round(rx * 0.52), Math.round(ry * 0.72)],
    [cx + Math.round(rx * 0.42), cy + 2, Math.round(rx * 0.5), Math.round(ry * 0.68)],
    [cx, cy - Math.round(ry * 0.22), Math.round(rx * 0.62), Math.round(ry * 0.82)],
  ];
  for (const [px, py, prx, pry] of puffs) {
    buf.fillEllipse(px, py, prx + 1, pry + 1, PALETTE.outline);
  }
  for (const [px, py, prx, pry] of puffs) {
    buf.fillEllipse(px, py + 1, prx, pry, PALETTE.pineDark);
  }
  for (const [px, py, prx, pry] of puffs) {
    buf.fillEllipse(px - 1, py - 1, Math.max(3, prx - 2), Math.max(2, pry - 2), PALETTE.pineMid);
  }
  for (const [px, py, prx, pry] of puffs) {
    buf.fillEllipse(px - 2, py - 3, Math.max(2, prx - 5), Math.max(2, pry - 4), PALETTE.grassDark);
  }
  buf.fillEllipse(cx - 3, cy - Math.round(ry * 0.45), Math.max(3, Math.round(rx * 0.28)), Math.max(2, Math.round(ry * 0.26)), PALETTE.grassLight);
}

/**
 * Builds the extended 640x700 hillside world texture with cohesive Style A 16-bit craft:
 * - Layered rolling hills & continuous undulating distant treeline
 * - Varied organic oak & conifer tree clusters (zero copy-pasted triangles)
 * - Clean handcrafted hillside meadow with sunlit contour bands, grass tufts & clover patches
 * - Fixed Weathered Red Gambrel Barn (zero roof text, flush lean-to roof, zero grass gap)
 * - Winding muddy track with recessed warm dusk sky-reflecting water puddles
 */
function buildWorldTexture(): Texture {
  const buf = new PixelBuffer(WORLD_W, WORLD_H);

  // 1) Far misty hills along horizon
  for (let x = 0; x < WORLD_W; x++) {
    const farRidgeY = Math.round(
      HORIZON_Y - 12 - Math.sin(x * 0.012 + 0.6) * 11 - Math.cos(x * 0.025) * 5,
    );
    for (let y = farRidgeY; y < HORIZON_Y + 45; y++) {
      buf.set(x, y, y < farRidgeY + 2 ? '#80876D' : PALETTE.hillFar);
    }
  }

  // 2) Mid-distance rolling golden-green farm ridge
  const midRidgeAt = (x: number): number =>
    Math.round(HORIZON_Y + 4 - Math.sin(x * 0.009 - 1.1) * 14 - Math.sin(x * 0.03) * 3);

  for (let x = 0; x < WORLD_W; x++) {
    const midRidgeY = midRidgeAt(x);
    for (let y = midRidgeY; y < HORIZON_Y + 75; y++) {
      const shade = y < midRidgeY + 3 ? '#768B50' : y < midRidgeY + 14 ? PALETTE.hillMid : '#4D613B';
      buf.set(x, y, shade);
    }
  }

  // Tiny distant shed on far-left hill
  drawDistantShed(buf, 92, HORIZON_Y - 6);

  // 3) Continuous undulating distant treeline + varied overlapping organic oak & pine groves!
  drawDistantTreeline(buf, 0, 88, (x) => midRidgeAt(x) + 4);
  drawDistantTreeline(buf, 314, WORLD_W - 1, (x) => midRidgeAt(x) + 3);

  // West distant grove (varied oaks + varied pines)
  drawOrganicPine(buf, 14, 185, 34, { widthScale: 0.92, lean: -1, distant: true, shade: 'dark' });
  drawOakTree(buf, 34, 183, 13, { distant: true, variant: 0 });
  drawOrganicPine(buf, 54, 180, 29, { widthScale: 1.08, lean: 1, distant: true, shade: 'mid' });
  drawOakTree(buf, 74, 179, 10, { distant: true, variant: 1 });

  // East horizon woodland (organic overlapping mix of oaks and varied-height/width conifers!)
  drawOakTree(buf, 330, 178, 11, { distant: true, variant: 0 });
  drawOrganicPine(buf, 348, 176, 25, { widthScale: 0.88, lean: -1, distant: true, shade: 'dark' });
  drawOakTree(buf, 368, 175, 14, { distant: true, variant: 1 });
  drawOrganicPine(buf, 390, 173, 33, { widthScale: 1.05, lean: 0, distant: true, shade: 'mid' });
  drawOrganicPine(buf, 405, 172, 23, { widthScale: 0.85, lean: 1, distant: true, shade: 'dark' });
  drawOakTree(buf, 426, 171, 15, { distant: true, variant: 0 });
  drawOakTree(buf, 444, 170, 12, { distant: true, variant: 1 });
  drawOrganicPine(buf, 464, 169, 37, { widthScale: 1.1, lean: -1, distant: true, shade: 'mid' });
  drawOrganicPine(buf, 482, 169, 28, { widthScale: 0.9, lean: 1, distant: true, shade: 'dark' });
  drawOakTree(buf, 504, 170, 16, { distant: true, variant: 0 });
  drawOrganicPine(buf, 526, 172, 41, { widthScale: 1.06, lean: 0, distant: true, shade: 'mid' });
  drawOakTree(buf, 550, 174, 15, { distant: true, variant: 1 });
  drawOrganicPine(buf, 574, 177, 36, { widthScale: 0.94, lean: -1, distant: true, shade: 'dark' });
  drawOakTree(buf, 598, 180, 17, { distant: true, variant: 0 });
  drawOrganicPine(buf, 622, 183, 38, { widthScale: 1.08, lean: 1, distant: true, shade: 'mid' });

  // 4) Cohesive Handcrafted Rolling Hillside Meadow (ZERO salt-and-pepper noise!)
  // Clean layered sunlit contours & soft organic hill shadows extending down for Mobile Portrait
  for (let x = 0; x < WORLD_W; x++) {
    const hillTopY = Math.round(
      HORIZON_Y + 18 - Math.sin(x * 0.011 + 0.2) * 10 + Math.cos(x * 0.006) * 8,
    );
    const contour1 = Math.round(238 + Math.sin(x * 0.013 + 0.9) * 16 + Math.cos(x * 0.024) * 6);
    const contour2 = Math.round(316 + Math.sin(x * 0.01 + 2.2) * 20 + Math.cos(x * 0.019) * 8);
    const contour3 = Math.round(418 + Math.sin(x * 0.012 - 0.5) * 18 + Math.cos(x * 0.022) * 7);
    const contour4 = Math.round(545 + Math.sin(x * 0.009 + 1.4) * 16);

    for (let y = hillTopY; y < WORLD_H; y++) {
      let hex: string;
      if (y < hillTopY + 3) {
        hex = PALETTE.grassBright;
      } else if (y < contour1) {
        hex = y < hillTopY + 18 ? '#698842' : PALETTE.grassLight;
      } else if (y < contour1 + 2) {
        hex = PALETTE.grassBright;
      } else if (y < contour2) {
        hex = PALETTE.grassLight;
      } else if (y < contour2 + 2) {
        hex = '#64833F';
      } else if (y < contour3) {
        hex = PALETTE.grassMid;
      } else if (y < contour3 + 2) {
        hex = PALETTE.grassLight;
      } else if (y < contour4) {
        hex = PALETTE.grassDark;
      } else {
        hex = PALETTE.grassDeep;
      }
      buf.set(x, y, hex);
    }
  }

  // Subtle sunlit warm hill swells (large cohesive patches, never noisy dots)
  const sunSwells: ReadonlyArray<readonly [number, number, number, number, string]> = [
    [118, 224, 56, 16, '#698842'],
    [358, 214, 62, 16, '#698842'],
    [470, 246, 58, 18, PALETTE.grassLight],
    [130, 358, 68, 20, PALETTE.grassLight],
    [340, 386, 74, 22, PALETTE.grassMid],
    [220, 476, 86, 24, PALETTE.grassMid],
  ];
  for (const [sx, sy, rx, ry, col] of sunSwells) {
    buf.fillEllipse(sx, sy, rx, ry, col, 145);
  }

  // 5) Winding S-curve Muddy Dirt Track with smooth layered ruts & crisp scalloped edges
  for (let y = 175; y < 385; y++) {
    for (let x = 115; x < 525; x++) {
      const { dist, width } = sampleTrackDistance(x, y);
      const edgeWave = (Math.sin(x * 0.14 + y * 0.11) + Math.cos(x * 0.08 - y * 0.16)) * 2.0;
      const effW = width + edgeWave;
      if (dist > effW + 2.5) continue;

      if (dist > effW + 0.8) {
        buf.set(x, y, PALETTE.grassDeep);
      } else if (dist > effW - 0.6) {
        buf.set(x, y, PALETTE.mudDeep);
      } else {
        const normDist = dist / Math.max(1, effW);
        const rutBand = Math.abs(normDist - 0.52);
        const ridgeWave = Math.sin(x * 0.12 - y * 0.09);

        let hex: string = PALETTE.mudMid;
        if (rutBand < 0.1) {
          hex = PALETTE.mudDeep;
        } else if (rutBand < 0.16) {
          hex = PALETTE.mudDark;
        } else if (rutBand < 0.25 && normDist < 0.52) {
          hex = PALETTE.mudLight;
        } else if (normDist > 0.82) {
          hex = PALETTE.mudDark;
        } else if (normDist < 0.18 && ridgeWave > 0.15) {
          hex = PALETTE.mudLight;
        }
        buf.set(x, y, hex);
      }
    }
  }

  // Hand-crafted recessed sky-reflecting dusk farm puddles tucked along the mud ruts
  // (Reflects warm banded dusk sky & peach horizon instead of flat grey stone ovals!)
  const puddles: ReadonlyArray<{ x: number; y: number; rx: number; ry: number; tilt: number }> = [
    { x: 204, y: 268, rx: 14, ry: 3.2, tilt: -0.15 },
    { x: 170, y: 298, rx: 11, ry: 2.8, tilt: 0.22 },
    { x: 238, y: 320, rx: 20, ry: 4.0, tilt: 0.03 },
    { x: 296, y: 308, rx: 14, ry: 3.0, tilt: -0.24 },
    { x: 356, y: 268, rx: 16, ry: 3.2, tilt: -0.44 },
    { x: 398, y: 236, rx: 12, ry: 2.8, tilt: -0.46 },
    { x: 438, y: 208, rx: 9, ry: 2.2, tilt: -0.4 },
  ];
  for (const p of puddles) {
    const cos = Math.cos(p.tilt);
    const sin = Math.sin(p.tilt);
    const bound = Math.ceil(Math.max(p.rx, p.ry) + 3);
    for (let dy = -bound; dy <= bound; dy++) {
      for (let dx = -bound; dx <= bound; dx++) {
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        const rippleEdge = Math.sin(lx * 0.45) * 0.08;
        const d2 = (lx * lx) / (p.rx * p.rx) + (ly * ly) / (p.ry * p.ry) + rippleEdge;
        if (d2 <= 1.28) {
          const px = p.x + dx;
          const py = p.y + dy;
          if (d2 > 0.96) {
            // Soft wet mud depression rim (no harsh stone outline!)
            buf.set(px, py, PALETTE.mudDeep);
          } else if (d2 > 0.78) {
            // Wet dark dusk-water edge blending into mud
            buf.set(px, py, '#5B4E54');
          } else if (ly < -p.ry * 0.15) {
            // Upper water band reflects warm lavender-dusk sky
            buf.set(px, py, '#887B86');
          } else if (Math.abs(ly) <= p.ry * 0.28 && Math.abs(lx) < p.rx * 0.62) {
            // Crisp warm peach horizon reflection glinting on the water surface!
            buf.set(px, py, (px + py) % 4 === 0 ? PALETTE.skyHorizon : PALETTE.skyBand5);
          } else {
            // Lower reflection band catches amber dusk tint
            buf.set(px, py, '#B58972');
          }
        }
      }
    }
  }

  // 6) Intentional Hand-Placed Grass Tufts & Clover/Wildflower Clusters (avoiding track & barn)
  for (let y = 200; y < WORLD_H - 18; y += 15) {
    for (let x = 22; x < WORLD_W - 22; x += 22) {
      const jx = x + Math.floor(hash2D(x, y, 31) * 14) - 7;
      const jy = y + Math.floor(hash2D(x, y, 47) * 10) - 5;
      const { dist, width } = sampleTrackDistance(jx, jy);
      if (dist < width + 8 && jy < 388) continue;
      if (jx > 112 && jx < 312 && jy > 108 && jy < 262) continue;

      const r = hash2D(jx, jy, 91);
      const sunlit = jy < 330;
      if (r < 0.38) {
        drawGrassTuft(buf, jx, jy, sunlit);
      } else if (r > 0.78) {
        drawCloverPatch(buf, jx, jy, r > 0.87, r > 0.93);
      }
    }
  }

  // 7) Split-rail fences around barn yard & eastern hillside
  drawSplitRailFence(buf, 55, 282, 130, 250, 4);
  drawSplitRailFence(buf, 294, 232, 396, 212, 5);
  drawSplitRailFence(buf, 412, 260, 545, 294, 5);
  drawSplitRailFence(buf, 75, 424, 465, 434, 11);

  // Small weathered tree stump near barn right side
  buf.fillRect(306, 246, 12, 9, PALETTE.outline);
  buf.fillRect(307, 247, 10, 3, PALETTE.creamDark);
  buf.fillRect(307, 250, 10, 4, PALETTE.woodDark);
  buf.fillRect(308, 250, 3, 4, PALETTE.woodLight);

  // 8) Draw the Hero Weathered Red Gambrel Barn (clean roof, zero text, zero gap!)
  drawHeroBarn(buf);

  // 9) Varied organic foreground framing oaks, conifers & leafy shrubs on left / right edges
  drawOakTree(buf, 42, 344, 26, { variant: 0 });
  drawOrganicPine(buf, 74, 348, 56, { widthScale: 0.95, lean: 1, shade: 'mid' });

  drawOakTree(buf, 554, 272, 22, { variant: 1 });
  drawOrganicPine(buf, 588, 298, 62, { widthScale: 1.04, lean: -1, shade: 'warm' });
  drawOakTree(buf, 616, 336, 26, { variant: 0 });

  // Foreground rustic wooden fence corner at bottom-center
  drawSplitRailFence(buf, 266, 354, 334, 336, 2);

  // Scalloped leafy foreground bushes along lower meadow edges
  drawLeafyBush(buf, 456, 340, 24, 13);
  drawLeafyBush(buf, 492, 335, 28, 15);
  drawLeafyBush(buf, 530, 343, 28, 15);
  drawLeafyBush(buf, 98, 344, 22, 12);

  return makeNearestTexture(buf);
}

export function createFarmSceneTextures(): FarmSceneTextures {
  return {
    sky: buildBandedSkyTexture(),
    world: buildWorldTexture(),
    clouds: buildCloudTextures(),
  };
}
