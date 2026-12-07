import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { drawPixelText, hash2D, PixelBuffer } from './pixelBuffer';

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
 * foreground, and climbs diagonally up-right toward the pine ridge.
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
 * Banded dusk sky — crisp horizontal pixel color bands with subtle Bayer dithering.
 * Strictly zero smooth CSS or canvas gradients.
 */
function buildBandedSkyTexture(): Texture {
  const skyH = HORIZON_Y + 24;
  const buf = new PixelBuffer(WORLD_W, skyH);

  const bands: ReadonlyArray<{ untilY: number; hex: string }> = [
    { untilY: 76, hex: PALETTE.skyTop },
    { untilY: 102, hex: PALETTE.skyBand1 },
    { untilY: 122, hex: PALETTE.skyBand2 },
    { untilY: 140, hex: PALETTE.skyBand3 },
    { untilY: 155, hex: PALETTE.skyBand4 },
    { untilY: 168, hex: PALETTE.skyBand5 },
    { untilY: skyH, hex: PALETTE.skyHorizon },
  ];

  // Ordered 2x2 Bayer dither matrix thresholds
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
      // 4px dithered seam between dusk bands for authentic 16-bit sky banding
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
    // Flatten cloud underside cleanly like classic 16-bit pixel art
    for (let y = baseY; y < cfg.h; y++) {
      for (let x = 0; x < cfg.w; x++) {
        const idx = (y * cfg.w + x) * 4;
        buf.data[idx + 3] = 0;
      }
    }
    return makeNearestTexture(buf);
  });
}

function drawPineTree(buf: PixelBuffer, cx: number, baseY: number, height: number, darkOnly = false): void {
  const trunkW = Math.max(2, Math.floor(height * 0.13));
  const trunkH = Math.max(4, Math.floor(height * 0.18));
  buf.fillRect(cx - Math.floor(trunkW / 2), baseY - trunkH, trunkW, trunkH, PALETTE.woodDeep);

  const tiers = Math.max(4, Math.floor(height / 7));
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const tierTop = Math.round(baseY - height + frac * (height * 0.64));
    const tierBottom = Math.round(tierTop + height * 0.34);
    const halfW = Math.max(4, Math.round(3 + frac * (height * 0.36)));

    const poly: Array<[number, number]> = [
      [cx, tierTop],
      [cx - halfW, tierBottom],
      [cx + halfW, tierBottom],
    ];
    buf.fillPolygon(poly, darkOnly ? PALETTE.pineDark : PALETTE.pineMid);

    // Sunlit left-side pine boughs
    if (!darkOnly) {
      const litPoly: Array<[number, number]> = [
        [cx, tierTop + 1],
        [cx - halfW + 1, tierBottom - 1],
        [cx - 1, tierBottom - 2],
      ];
      buf.fillPolygon(litPoly, PALETTE.pineLight);
    }

    // Crisp outline on top bough edges
    buf.drawLine(cx, tierTop, cx - halfW, tierBottom, PALETTE.outline);
    buf.drawLine(cx, tierTop, cx + halfW, tierBottom, PALETTE.outline);
    if (t === tiers - 1) {
      buf.drawLine(cx - halfW, tierBottom, cx + halfW, tierBottom, PALETTE.outline);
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

  // Rails first (behind posts slightly)
  for (let r = 0; r < 2; r++) {
    const ryOff = r === 0 ? -9 : -4;
    buf.drawLine(x0, y0 + ryOff - 1, x1, y1 + ryOff - 1, PALETTE.outline, 1);
    buf.drawLine(x0, y0 + ryOff, x1, y1 + ryOff, PALETTE.woodLight, 2);
    buf.drawLine(x0, y0 + ryOff + 1, x1, y1 + ryOff + 1, PALETTE.woodDark, 1);
    buf.drawLine(x0, y0 + ryOff + 2, x1, y1 + ryOff + 2, PALETTE.outline, 1);
  }

  // Posts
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
  // Top rim
  buf.fillRect(cx - 3, baseY - 11, 6, 2, PALETTE.woodHighlight);
  // Iron hoops
  buf.fillRect(cx - 4, baseY - 8, 8, 1, PALETTE.ironDark);
  buf.fillRect(cx - 4, baseY - 4, 8, 1, PALETTE.ironDark);
  buf.set(cx - 3, baseY - 8, PALETTE.ironLight);
  buf.set(cx - 3, baseY - 4, PALETTE.ironLight);
}

function drawDistantShed(buf: PixelBuffer, x: number, y: number): void {
  // Tiny distant barn on the left hill for depth (matching reference image)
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
 * Draws the hero Weathered Red Gambrel Barn with "SWINE SPEEDWAY" painted
 * directly onto its sloped wooden roof planks in crisp pixel block lettering.
 */
function drawHeroBarn(buf: PixelBuffer): void {
  // Coordinates tuned so barn sits proudly on left-center across all 3 viewports
  const bx = 122;
  const by = 112;

  // 1) Right back lean-to extension
  const rightLeanRoof: Array<[number, number]> = [
    [bx + 152, by + 84],
    [bx + 184, by + 95],
    [bx + 182, by + 101],
    [bx + 150, by + 91],
  ];
  buf.fillRect(bx + 150, by + 92, 30, 34, PALETTE.outline);
  buf.fillRect(bx + 151, by + 93, 28, 32, PALETTE.barnRedShadow);
  for (let x = bx + 154; x < bx + 178; x += 4) {
    buf.drawLine(x, by + 93, x, by + 124, PALETTE.outline);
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

  // Vertical red barn siding planks & weathering grain (preserving planks on shaded right strip)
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
        } else if (plankCol === 1 && hash2D(x, y, 7) > 0.55) {
          buf.set(x, y, PALETTE.barnRedLight);
        } else if (hash2D(x, y, 19) < 0.08) {
          buf.set(x, y, PALETTE.barnRedDark);
        }
      }
    }
  }
  buf.strokePolygon(gableWall, PALETTE.outline);

  // 3) Left side barn wall (strictly masked to filled polygon pixels — zero stray lines)
  const leftWall: Array<[number, number]> = [
    [bx + 10, by + 95],
    [bx + 104, by + 74],
    [bx + 104, by + 142],
    [bx + 10, by + 132],
  ];
  buf.fillPolygon(leftWall, PALETTE.barnRedDark);
  for (let x = bx + 12; x < bx + 103; x += 5) {
    for (let y = by + 74; y < by + 142; y++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 110 && buf.data[idx + 1] === 36) {
        buf.set(x, y, PALETTE.barnRedShadow);
      }
    }
  }
  buf.strokePolygon(leftWall, PALETTE.outline);

  // 4) Open hay/storage lean-to bay on left side
  buf.fillRect(bx + 36, by + 106, 54, 30, PALETTE.woodDeep);
  // Stacked golden hay bales inside bay
  buf.fillRect(bx + 42, by + 114, 18, 12, PALETTE.roofMid);
  buf.fillRect(bx + 43, by + 115, 16, 4, PALETTE.creamMid);
  buf.fillRect(bx + 54, by + 118, 20, 14, PALETTE.roofDark);
  buf.fillRect(bx + 55, by + 119, 18, 5, PALETTE.roofLight);
  buf.fillRect(bx + 42, by + 114, 18, 1, PALETTE.outline);
  buf.fillRect(bx + 54, by + 118, 20, 1, PALETTE.outline);

  // Wooden support posts & rail for lean-to
  buf.fillRect(bx + 36, by + 102, 4, 34, PALETTE.woodMid);
  buf.fillRect(bx + 36, by + 102, 1, 34, PALETTE.outline);
  buf.fillRect(bx + 39, by + 102, 1, 34, PALETTE.outline);
  buf.fillRect(bx + 68, by + 102, 4, 38, PALETTE.woodMid);
  buf.fillRect(bx + 68, by + 102, 1, 38, PALETTE.outline);
  buf.fillRect(bx + 71, by + 102, 1, 38, PALETTE.outline);
  // Horizontal rail
  buf.drawLine(bx + 36, by + 126, bx + 102, by + 135, PALETTE.woodLight, 2);
  buf.drawLine(bx + 36, by + 125, bx + 102, by + 134, PALETTE.outline, 1);

  // Left lean-to lower roof
  const leanRoof: Array<[number, number]> = [
    [bx + 4, by + 95],
    [bx + 36, by + 72],
    [bx + 104, by + 78],
    [bx + 82, by + 106],
  ];
  buf.fillPolygon(leanRoof, PALETTE.roofDark);
  // Weathered roof plank stripes on lean-to
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const rx0 = Math.round(bx + 4 + (36 - 4) * 0.05 + t * 76);
    const ry0 = Math.round(by + 95 + t * 11);
    const rx1 = Math.round(bx + 36 + t * 68);
    const ry1 = Math.round(by + 72 + t * 6);
    buf.drawLine(rx0, ry0, rx1, ry1, i % 2 === 0 ? PALETTE.roofShadow : PALETTE.roofMid);
  }
  buf.strokePolygon(leanRoof, PALETTE.outline);

  // 5) MAIN SLOPED GAMBREL BARN ROOF (Hero surface for "SWINE SPEEDWAY"!)
  // Upper gentle slope + lower steeper slope facing the viewer cleanly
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

  // Paint weathered rustic wooden plank grain & seams across both roof slopes
  for (let y = by + 6; y <= by + 76; y++) {
    for (let x = bx + 8; x <= bx + 144; x++) {
      const idx = (y * buf.width + x) * 4;
      if (buf.data[idx] === 148 && buf.data[idx + 1] === 110) {
        const slopeAdj = y - Math.floor((x - bx) * 0.06);
        const plankRow = slopeAdj % 7;
        const n = hash2D(x, y, 42);
        if (plankRow === 0) {
          buf.set(x, y, PALETTE.roofShadow);
        } else if (plankRow === 1) {
          buf.set(x, y, PALETTE.roofLight);
        } else if (y < by + 28) {
          buf.set(x, y, n < 0.2 ? PALETTE.roofLight : PALETTE.roofMid);
        } else {
          buf.set(x, y, n < 0.16 ? PALETTE.roofDark : n > 0.85 ? PALETTE.roofLight : PALETTE.roofMid);
        }
        // Occasional shingle vertical joint
        if ((x + Math.floor(slopeAdj / 7) * 11) % 19 === 0 && plankRow > 0) {
          buf.set(x, y, PALETTE.roofDark);
        }
      }
    }
  }

  // Roof ridge trim & gable bargeboard overhang
  buf.strokePolygon(upperSlope, PALETTE.outline);
  buf.strokePolygon(lowerSlope, PALETTE.outline);
  buf.drawLine(bx + 144, by + 12, bx + 158, by + 26, PALETTE.outline, 2);
  buf.drawLine(bx + 158, by + 26, bx + 170, by + 68, PALETTE.outline, 2);
  buf.drawLine(bx + 144, by + 13, bx + 157, by + 27, PALETTE.roofLight, 1);
  buf.drawLine(bx + 157, by + 27, bx + 169, by + 68, PALETTE.roofLight, 1);

  // 6) PAINT "SWINE SPEEDWAY" DIRECTLY ONTO THE SLOPED ROOF PLANKS
  // Crisp pixel block lettering following the roof plank tilt (slopePerPx ~ 0.065)
  drawPixelText(buf, 'SWINE', bx + 38, by + 13, PALETTE.creamLight, PALETTE.outline, {
    scale: 2,
    letterSpacing: 2,
    slopePerPx: 0.055,
    weathered: true,
  });
  drawPixelText(buf, 'SPEEDWAY', bx + 20, by + 40, PALETTE.creamLight, PALETTE.outline, {
    scale: 2,
    letterSpacing: 1,
    slopePerPx: 0.065,
    weathered: true,
  });

  // 7) Hayloft window in upper gable
  buf.fillRect(bx + 134, by + 35, 16, 16, PALETTE.outline);
  buf.fillRect(bx + 135, by + 36, 14, 14, PALETTE.creamDark);
  buf.fillRect(bx + 137, by + 38, 10, 10, PALETTE.outline);
  buf.fillRect(bx + 138, by + 39, 8, 8, PALETTE.woodDeep);
  // Tiny hay tuft inside loft
  buf.fillRect(bx + 139, by + 44, 6, 3, PALETTE.roofMid);
  buf.set(bx + 141, by + 43, PALETTE.creamMid);

  // 8) Barn front double doors (open onto the muddy track!)
  // Cream doorframe trim
  buf.fillRect(bx + 114, by + 84, 46, 54, PALETTE.outline);
  buf.fillRect(bx + 115, by + 85, 44, 52, PALETTE.creamDark);
  // Dark shadowed barn interior doorway
  buf.fillRect(bx + 123, by + 91, 28, 45, PALETTE.outline);
  buf.fillRect(bx + 124, by + 92, 26, 44, PALETTE.woodDeep);
  // Floor dirt bleeding inside barn doorway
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

  // Barrels beside barn
  drawBarrel(buf, bx + 101, by + 144);
  drawBarrel(buf, bx + 174, by + 132);
  drawBarrel(buf, bx + 16, by + 136);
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
    // Slight vertical foreshortening for natural hillside perspective
    const dx = x - px;
    const dy = (y - py) * 1.38;
    const d = Math.hypot(dx, dy);
    if (d < minDist) {
      minDist = d;
      bestT = (i + u) / totalSegs;
    }
  }

  // Track is wider in the foreground bend and narrows nicely over the far hill
  const foregroundBoost = Math.sin(Math.min(1, bestT * 1.15) * Math.PI);
  const width = 14 + foregroundBoost * 24 + (1 - bestT) * 4;
  return { dist: minDist, t: bestT, width };
}

/**
 * Builds the extended 640x700 hillside world texture covering:
 * - Distant rolling hills & pine forest ridge
 * - Weathered Red Barn ("SWINE SPEEDWAY")
 * - S-curve muddy dirt track with ruts & reflective sky puddles
 * - Split-rail fences, barrels, stump, tufts, wildflowers
 * - Extended lush lower hillside pasture for Mobile Portrait framing
 */
function buildWorldTexture(): Texture {
  const buf = new PixelBuffer(WORLD_W, WORLD_H);

  // 1) Far misty hills along horizon
  for (let x = 0; x < WORLD_W; x++) {
    const farRidgeY = Math.round(
      HORIZON_Y - 12 - Math.sin(x * 0.012 + 0.6) * 11 - Math.cos(x * 0.025) * 5,
    );
    for (let y = farRidgeY; y < HORIZON_Y + 45; y++) {
      buf.set(x, y, PALETTE.hillFar);
    }
  }

  // 2) Mid-distance rolling golden-green farm ridge
  for (let x = 0; x < WORLD_W; x++) {
    const midRidgeY = Math.round(
      HORIZON_Y + 4 - Math.sin(x * 0.009 - 1.1) * 14 - Math.sin(x * 0.03) * 3,
    );
    for (let y = midRidgeY; y < HORIZON_Y + 75; y++) {
      const shade = y < midRidgeY + 2 ? PALETTE.grassLight : PALETTE.hillMid;
      buf.set(x, y, shade);
    }
  }

  // Tiny distant shed on far-left hill
  drawDistantShed(buf, 96, HORIZON_Y - 5);

  // 3) Organic overlapping pine tree forest along the horizon ridge
  const ridgePines: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [14, 186, 36, true],
    [30, 182, 32, false],
    [46, 180, 38, true],
    [60, 181, 28, false],
    [76, 179, 32, true],
    [90, 178, 22, false],
    // Eastern pine ridge forest (dense layered silhouettes matching reference!)
    [318, 178, 20, true],
    [332, 177, 25, false],
    [345, 175, 22, true],
    [358, 175, 29, false],
    [372, 173, 24, true],
    [384, 172, 31, false],
    [398, 171, 27, true],
    [412, 170, 34, false],
    [426, 169, 28, true],
    [440, 168, 36, false],
    [454, 167, 30, true],
    [468, 167, 38, false],
    [484, 168, 34, true],
    [498, 168, 42, false],
    [514, 170, 36, true],
    [530, 171, 44, false],
    [546, 173, 38, true],
    [562, 175, 46, false],
    [578, 177, 40, true],
    [594, 179, 44, false],
    [612, 181, 40, true],
    [628, 183, 36, false],
  ];
  for (const [px, py, ph, darkOnly] of ridgePines) {
    drawPineTree(buf, px, py, ph, darkOnly);
  }

  // 4) Main lush hillside meadow surface (extending all the way down for Portrait mode)
  for (let x = 0; x < WORLD_W; x++) {
    const hillTopY = Math.round(
      HORIZON_Y + 18 - Math.sin(x * 0.011 + 0.2) * 10 + Math.cos(x * 0.006) * 8,
    );
    for (let y = hillTopY; y < WORLD_H; y++) {
      const n = hash2D(x, y, 2026);
      const bandWave = Math.sin(x * 0.018 + y * 0.012) * 14 + Math.cos(x * 0.008) * 12;
      let hex: string = PALETTE.grassLight;

      if (y < hillTopY + 16) {
        hex = n > 0.72 ? PALETTE.grassBright : PALETTE.grassLight;
      } else if (y > 410 + bandWave) {
        hex = n < 0.25 ? PALETTE.grassDeep : PALETTE.grassDark;
      } else if (y > 325 + bandWave) {
        hex = n < 0.35 ? PALETTE.grassDark : PALETTE.grassMid;
      } else {
        hex = n < 0.14 ? PALETTE.grassMid : n > 0.88 ? PALETTE.grassBright : PALETTE.grassLight;
      }
      buf.set(x, y, hex);
    }
  }

  // 5) Winding S-curve Muddy Dirt Track with ruts & reflective flat dusk puddles
  for (let y = 175; y < 385; y++) {
    for (let x = 115; x < 525; x++) {
      const { dist, width } = sampleTrackDistance(x, y);
      const edgeNoise = (Math.sin(x * 0.17 + y * 0.13) + Math.cos(x * 0.09 - y * 0.21)) * 2.2;
      const effW = width + edgeNoise;
      if (dist > effW + 2) continue;

      const n = hash2D(x, y, 505);
      if (dist > effW) {
        buf.set(x, y, n < 0.55 ? PALETTE.mudDeep : PALETTE.grassDeep);
      } else {
        const normDist = dist / Math.max(1, effW);
        const rutBand = Math.abs(normDist - 0.52);
        let hex: string = PALETTE.mudMid;

        if (rutBand < 0.11) {
          hex = n < 0.45 ? PALETTE.mudDark : PALETTE.mudDeep;
        } else if (rutBand < 0.18) {
          hex = PALETTE.mudLight;
        } else if (normDist > 0.82) {
          hex = PALETTE.mudDark;
        } else if (n < 0.15) {
          hex = PALETTE.mudDark;
        } else if (n > 0.86) {
          hex = PALETTE.mudLight;
        }

        buf.set(x, y, hex);
      }
    }
  }

  // Hand-placed sleek, flat reflective dusk rain puddles tucked naturally along track ruts
  const puddles: ReadonlyArray<{ x: number; y: number; rx: number; ry: number; tilt: number }> = [
    { x: 204, y: 268, rx: 14, ry: 3, tilt: -0.15 },
    { x: 170, y: 298, rx: 12, ry: 3, tilt: 0.25 },
    { x: 238, y: 321, rx: 20, ry: 4, tilt: 0.04 },
    { x: 296, y: 309, rx: 14, ry: 3, tilt: -0.25 },
    { x: 356, y: 268, rx: 16, ry: 3, tilt: -0.45 },
    { x: 398, y: 236, rx: 13, ry: 3, tilt: -0.48 },
    { x: 438, y: 208, rx: 9, ry: 2, tilt: -0.42 },
  ];
  for (const p of puddles) {
    const cos = Math.cos(p.tilt);
    const sin = Math.sin(p.tilt);
    const bound = Math.ceil(Math.max(p.rx, p.ry) + 3);
    for (let dy = -bound; dy <= bound; dy++) {
      for (let dx = -bound; dx <= bound; dx++) {
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        const d2 = (lx * lx) / (p.rx * p.rx) + (ly * ly) / (p.ry * p.ry);
        if (d2 <= 1.25) {
          const px = p.x + dx;
          const py = p.y + dy;
          if (d2 > 0.92) {
            buf.set(px, py, PALETTE.mudDeep);
          } else if (ly < -p.ry * 0.25 && lx < p.rx * 0.4) {
            buf.set(px, py, PALETTE.puddleLight);
          } else if (d2 > 0.65) {
            buf.set(px, py, PALETTE.puddleDark);
          } else {
            buf.set(px, py, PALETTE.puddleMid);
          }
        }
      }
    }
  }

  // 6) Grass blade tufts & tiny yellow/cream meadow wildflowers (avoiding mud track)
  for (let y = 195; y < WORLD_H - 12; y += 7) {
    for (let x = 16; x < WORLD_W - 16; x += 9) {
      const jx = x + Math.floor(hash2D(x, y, 3) * 6);
      const jy = y + Math.floor(hash2D(x, y, 9) * 5);
      const { dist, width } = sampleTrackDistance(jx, jy);
      if (dist < width + 5 && jy < 385) continue;
      // Skip barn footprint
      if (jx > 118 && jx < 306 && jy > 110 && jy < 258) continue;

      const r = hash2D(jx, jy, 77);
      if (r < 0.34) {
        // 3-pixel rustic grass tuft
        buf.set(jx, jy, PALETTE.grassDark);
        buf.set(jx - 1, jy - 1, PALETTE.grassBright);
        buf.set(jx + 1, jy - 1, PALETTE.grassDark);
      } else if (r > 0.91) {
        // Tiny yellow or cream meadow flower speck
        buf.set(jx, jy, r > 0.955 ? PALETTE.flowerYellow : PALETTE.flowerCream);
        buf.set(jx, jy + 1, PALETTE.grassDeep);
      }
    }
  }

  // 7) Split-rail fences around barn yard & eastern hillside
  drawSplitRailFence(buf, 55, 282, 130, 250, 4);
  drawSplitRailFence(buf, 294, 232, 396, 212, 5);
  drawSplitRailFence(buf, 412, 260, 545, 294, 5);
  // Lower pasture fence (frames the Portrait lower half cleanly behind signpost)
  drawSplitRailFence(buf, 75, 424, 465, 434, 11);

  // Small weathered tree stump near barn right side
  buf.fillRect(306, 246, 12, 9, PALETTE.outline);
  buf.fillRect(307, 247, 10, 3, PALETTE.creamDark);
  buf.fillRect(307, 250, 10, 4, PALETTE.woodDark);
  buf.fillRect(308, 250, 3, 4, PALETTE.woodLight);

  // 8) Draw the Hero Weathered Red Gambrel Barn ("SWINE SPEEDWAY")
  drawHeroBarn(buf);

  // 9) Foreground framing pine trees & dark shrubs on far left / far right edges
  drawPineTree(buf, 68, 344, 68, false);
  drawPineTree(buf, 42, 355, 62, true);
  drawPineTree(buf, 552, 275, 58, false);
  drawPineTree(buf, 586, 298, 66, false);
  drawPineTree(buf, 616, 336, 72, true);

  // Foreground rustic wooden fence corner at bottom-center (like reference image)
  drawSplitRailFence(buf, 266, 354, 334, 336, 2);

  // Dark mossy foreground bushes along lower-right meadow edge
  const bushes: ReadonlyArray<readonly [number, number, number, number]> = [
    [455, 342, 24, 13],
    [488, 336, 28, 15],
    [526, 344, 30, 16],
    [98, 344, 22, 12],
  ];
  for (const [cx, cy, rx, ry] of bushes) {
    buf.fillEllipse(cx, cy, rx + 1, ry + 1, PALETTE.outline);
    buf.fillEllipse(cx, cy, rx, ry, PALETTE.pineDark);
    buf.fillEllipse(cx - 3, cy - 3, Math.max(4, rx - 5), Math.max(3, ry - 4), PALETTE.pineMid);
    buf.fillEllipse(cx - 5, cy - 5, Math.max(3, rx - 10), Math.max(2, ry - 7), PALETTE.grassDark);
  }

  return makeNearestTexture(buf);
}

export function createFarmSceneTextures(): FarmSceneTextures {
  return {
    sky: buildBandedSkyTexture(),
    world: buildWorldTexture(),
    clouds: buildCloudTextures(),
  };
}
