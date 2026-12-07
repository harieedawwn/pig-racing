import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { sampleHeightAt, type SurfaceKind, type TrackData } from '../race/TrackGenerator';
import { drawPixelText, PixelBuffer } from './pixelBuffer';

export interface TerrainChunk {
  readonly x: number;
  readonly y: number;
  readonly texture: Texture;
}

export interface OverpassSpriteEntry {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly texture: Texture;
}

export interface RaceEnvironmentArt {
  readonly sky: Texture;
  readonly farHills: Texture;
  readonly midHills: Texture;
  readonly clouds: Texture[];
  readonly startBarn: Texture;
  readonly startGate: Texture;
  readonly semaphoreTextures: readonly [Texture, Texture, Texture, Texture];
  readonly finishArch: Texture;
  readonly hayBale: Texture;
  readonly woodBump: Texture;
  readonly oilBarrel: Texture;
  readonly mudSign: Texture;
  readonly windmillTower: Texture;
  readonly windmillBlades: Texture;
  readonly windStreak: Texture;
  readonly overpasses: OverpassSpriteEntry[];
  readonly terrainChunks: TerrainChunk[];
}

function toNearestTex(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Clean flat-banded Style A dusk sky (ZERO speckled noise, ZERO CSS gradients).
 */
function buildCleanSkyTexture(): Texture {
  const w = 64;
  const h = 240;
  const buf = new PixelBuffer(w, h);
  const bands: ReadonlyArray<{ untilY: number; hex: string }> = [
    { untilY: 66, hex: PALETTE.skyTop },
    { untilY: 102, hex: PALETTE.skyBand1 },
    { untilY: 132, hex: PALETTE.skyBand2 },
    { untilY: 162, hex: PALETTE.skyBand3 },
    { untilY: 190, hex: PALETTE.skyBand4 },
    { untilY: 214, hex: PALETTE.skyBand5 },
    { untilY: h, hex: PALETTE.skyHorizon },
  ];

  for (let y = 0; y < h; y++) {
    let idx = 0;
    while (idx < bands.length - 1 && y >= bands[idx]!.untilY) {
      idx++;
    }
    const hex = bands[idx]!.hex;
    for (let x = 0; x < w; x++) {
      buf.set(x, y, hex);
    }
  }
  return toNearestTex(buf);
}

/** Clean flat-bottomed 16-bit dusk clouds with 3 crisp tones. */
function buildCleanClouds(): Texture[] {
  const specs = [
    {
      w: 72,
      h: 20,
      puffs: [
        [18, 12, 13, 5],
        [33, 9, 15, 7],
        [49, 12, 12, 5],
      ],
    },
    {
      w: 54,
      h: 15,
      puffs: [
        [15, 9, 10, 4],
        [27, 7, 12, 5],
        [39, 9, 10, 4],
      ],
    },
  ];
  return specs.map((s) => {
    const buf = new PixelBuffer(s.w, s.h);
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy! + 2, rx!, ry!, PALETTE.cloudShadow);
    }
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy! + 1, rx! - 1, Math.max(2, ry! - 1), PALETTE.cloudMid);
    }
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy!, Math.max(2, rx! - 3), Math.max(2, ry! - 2), PALETTE.cloudLight);
    }
    for (let y = s.h - 4; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        buf.data[(y * s.w + x) * 4 + 3] = 0;
      }
    }
    return toNearestTex(buf);
  });
}

function drawCleanPineSilhouette(buf: PixelBuffer, cx: number, baseY: number, height: number, fillHex: string, rimHex: string): void {
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const top = Math.round(baseY - height + frac * height * 0.56);
    const bot = Math.round(top + height * 0.36);
    const hw = Math.round(3 + frac * height * 0.34);
    buf.fillPolygon(
      [
        [cx, top],
        [cx - hw, bot],
        [cx + hw, bot],
      ],
      fillHex,
    );
    buf.fillPolygon(
      [
        [cx, top + 1],
        [cx - hw + 1, bot - 1],
        [cx - 1, bot - 1],
      ],
      rimHex,
    );
  }
}

/**
 * Tileable far parallax ridge (512x160): clean rolling hills + distant barn & silo silhouettes.
 * Zero random noise speckles — crisp 2-tone silhouette discipline.
 */
function buildFarParallaxTexture(): Texture {
  const w = 512;
  const h = 160;
  const buf = new PixelBuffer(w, h);

  // Far misty hill range (periodic over 512px)
  for (let x = 0; x < w; x++) {
    const rad = (x / w) * Math.PI * 2;
    const ridgeY = Math.round(52 + Math.sin(rad * 2) * 14 + Math.cos(rad * 3 + 0.8) * 7);
    for (let y = ridgeY; y < h; y++) {
      buf.set(x, y, y < ridgeY + 2 ? '#7C8269' : PALETTE.hillFar);
    }
  }

  // Distant barn + silo silhouette on far hill
  const barnX = 148;
  const barnY = 44;
  // Silo
  buf.fillRect(barnX + 26, barnY - 6, 8, 22, '#545C46');
  buf.fillEllipse(barnX + 30, barnY - 6, 4, 3, '#545C46');
  // Gambrel silhouette
  buf.fillPolygon(
    [
      [barnX, barnY + 8],
      [barnX + 5, barnY + 1],
      [barnX + 13, barnY - 3],
      [barnX + 21, barnY + 1],
      [barnX + 25, barnY + 8],
      [barnX + 25, barnY + 18],
      [barnX, barnY + 18],
    ],
    '#545C46',
  );

  // Second rolling olive ridge in front with pine cluster silhouettes
  for (let x = 0; x < w; x++) {
    const rad = (x / w) * Math.PI * 2;
    const ridgeY = Math.round(78 + Math.sin(rad * 2 + 1.9) * 12 + Math.cos(rad * 4) * 4);
    for (let y = ridgeY; y < h; y++) {
      buf.set(x, y, y < ridgeY + 3 ? PALETTE.grassLight : PALETTE.hillMid);
    }
  }

  const pineXs = [32, 46, 62, 260, 276, 294, 310, 422, 438, 456];
  for (let i = 0; i < pineXs.length; i++) {
    const px = pineXs[i]!;
    const rad = (px / w) * Math.PI * 2;
    const gy = Math.round(78 + Math.sin(rad * 2 + 1.9) * 12 + Math.cos(rad * 4) * 4) + 3;
    drawCleanPineSilhouette(buf, px, gy, 18 + (i % 3) * 5, PALETTE.pineMid, PALETTE.pineLight);
  }

  return toNearestTex(buf);
}

/**
 * Tileable mid parallax pasture (512x150): clean layered meadow hills + split-rail fence posts.
 */
function buildMidParallaxTexture(): Texture {
  const w = 512;
  const h = 150;
  const buf = new PixelBuffer(w, h);

  const ridgeAt = (x: number): number => {
    const rad = (x / w) * Math.PI * 2;
    return Math.round(54 + Math.sin(rad * 2 + 0.5) * 10 + Math.cos(rad * 3 - 0.6) * 5);
  };

  for (let x = 0; x < w; x++) {
    const gy = ridgeAt(x);
    for (let y = gy; y < h; y++) {
      const hex = y < gy + 3 ? PALETTE.grassLight : y < gy + 26 ? PALETTE.grassMid : PALETTE.grassDark;
      buf.set(x, y, hex);
    }
  }

  // Clean repeating distant pasture split-rail wooden fence along the ridge
  for (let x = 0; x < w; x++) {
    const gy = ridgeAt(x);
    buf.set(x, gy - 6, PALETTE.woodDark);
    buf.set(x, gy - 5, PALETTE.woodDeep);
    buf.set(x, gy - 3, PALETTE.woodDark);
    buf.set(x, gy - 2, PALETTE.woodDeep);
  }
  for (let x = 16; x < w; x += 32) {
    const gy = ridgeAt(x);
    buf.fillRect(x - 1, gy - 9, 3, 11, PALETTE.woodDeep);
    buf.fillRect(x, gy - 9, 1, 10, PALETTE.woodLight);
  }

  // Clean mid-distance pine tree clusters
  const treeXs = [92, 110, 354, 372, 392];
  for (let i = 0; i < treeXs.length; i++) {
    const tx = treeXs[i]!;
    const gy = ridgeAt(tx) + 2;
    drawCleanPineSilhouette(buf, tx, gy, 28 + (i % 2) * 8, PALETTE.pineDark, PALETTE.pineMid);
  }

  return toNearestTex(buf);
}

/** Side-view starting red barn behind the paddock start line. */
function buildStartBarnTexture(): Texture {
  const w = 136;
  const h = 104;
  const buf = new PixelBuffer(w, h);

  // Main barn red body
  buf.fillRect(10, 44, 114, 58, PALETTE.barnRed);
  // Clean vertical plank lines (no random speckles!)
  for (let x = 16; x < 122; x += 7) {
    buf.drawLine(x, 44, x, 101, PALETTE.barnRedDark);
    buf.drawLine(x + 1, 44, x + 1, 101, PALETTE.barnRedLight);
  }
  buf.fillRect(10, 44, 114, 2, PALETTE.outline);
  buf.fillRect(10, 100, 114, 2, PALETTE.outline);
  buf.fillRect(10, 44, 2, 58, PALETTE.outline);
  buf.fillRect(122, 44, 2, 58, PALETTE.outline);

  // Gambrel sloped roof
  const roof: Array<[number, number]> = [
    [4, 46],
    [22, 16],
    [68, 4],
    [114, 16],
    [132, 46],
  ];
  buf.fillPolygon(roof, PALETTE.roofMid);
  // Clean horizontal shingle bands
  for (let y = 10; y < 45; y += 6) {
    for (let x = 6; x < 130; x++) {
      if (buf.getAlpha(x, y) > 0) {
        buf.set(x, y, PALETTE.roofDark);
        if (y + 1 < 45 && buf.getAlpha(x, y + 1) > 0) {
          buf.set(x, y + 1, PALETTE.roofLight);
        }
      }
    }
  }
  buf.strokePolygon(roof, PALETTE.outline);

  // Crisp cream painted "START" banner on the barn roof
  drawPixelText(buf, 'START', 44, 23, PALETTE.creamLight, PALETTE.outline, {
    scale: 2,
    letterSpacing: 1,
  });

  // Open double-door dark barn archway
  buf.fillRect(42, 58, 52, 44, PALETTE.outline);
  buf.fillRect(44, 60, 48, 42, PALETTE.creamMid);
  buf.fillRect(48, 64, 40, 38, PALETTE.woodDeep);
  // Open door wings with X-braces
  buf.fillRect(28, 62, 14, 38, PALETTE.outline);
  buf.fillRect(30, 64, 10, 34, PALETTE.barnRed);
  buf.drawLine(30, 64, 39, 97, PALETTE.creamMid);
  buf.drawLine(39, 64, 30, 97, PALETTE.creamMid);

  buf.fillRect(94, 62, 14, 38, PALETTE.outline);
  buf.fillRect(96, 64, 10, 34, PALETTE.barnRedDark);
  buf.drawLine(96, 64, 105, 97, PALETTE.creamDark);
  buf.drawLine(105, 64, 96, 97, PALETTE.creamDark);

  return toNearestTex(buf);
}

/** Physical wooden drop-gate barrier that slides upward on race start. */
function buildStartGateTexture(): Texture {
  const w = 14;
  const h = 60;
  const buf = new PixelBuffer(w, h);

  // Twin vertical iron guide rods + heavy wooden crossbar stripes
  buf.fillRect(2, 1, 10, 58, PALETTE.outline);
  buf.fillRect(3, 2, 8, 56, PALETTE.woodMid);
  buf.fillRect(3, 2, 2, 56, PALETTE.woodHighlight);
  buf.fillRect(9, 2, 2, 56, PALETTE.woodDeep);

  // Diagonal cream/red barn-gate caution stripes
  for (let y = 8; y < 52; y += 12) {
    buf.fillRect(3, y, 8, 5, PALETTE.barnRed);
    buf.fillRect(3, y + 5, 8, 2, PALETTE.creamMid);
  }
  // Top and bottom hammered iron brackets
  buf.fillRect(1, 2, 12, 5, PALETTE.outline);
  buf.fillRect(2, 3, 10, 3, PALETTE.ironMid);
  buf.fillRect(2, 3, 10, 1, PALETTE.ironLight);
  buf.fillRect(1, 52, 12, 6, PALETTE.outline);
  buf.fillRect(2, 53, 10, 4, PALETTE.ironMid);

  return toNearestTex(buf);
}

/**
 * 3-lamp wooden semaphore countdown post (states 0..3 lights lit — ZERO text).
 */
function buildSemaphoreTextures(): readonly [Texture, Texture, Texture, Texture] {
  const states: [0, 1, 2, 3] = [0, 1, 2, 3];
  return states.map((litCount) => {
    const w = 22;
    const h = 68;
    const buf = new PixelBuffer(w, h);

    // Wooden post
    buf.fillRect(8, 36, 6, 32, PALETTE.outline);
    buf.fillRect(9, 36, 2, 32, PALETTE.woodLight);
    buf.fillRect(11, 36, 2, 32, PALETTE.woodDark);

    // Lamp housing box
    buf.fillRect(2, 2, 18, 36, PALETTE.outline);
    buf.fillRect(3, 3, 16, 34, PALETTE.woodDark);
    buf.fillRect(3, 3, 16, 2, PALETTE.woodLight);
    buf.fillRect(4, 5, 14, 30, PALETTE.woodDeep);

    // 3 lamps: Red (beat 1), Amber (beat 2), Green (beat 3 / GO!)
    const lampColors: ReadonlyArray<{ on: string; hi: string }> = [
      { on: PALETTE.barnRedLight, hi: '#E07A68' },
      { on: PALETTE.bootYellow, hi: PALETTE.bootYellowLight },
      { on: PALETTE.grassBright, hi: '#A8CC68' },
    ];

    for (let idx = 0; idx < 3; idx++) {
      const ly = 7 + idx * 10;
      const isOn = idx < litCount;
      buf.fillRect(6, ly, 10, 8, PALETTE.outline);
      if (isOn) {
        buf.fillRect(7, ly + 1, 8, 6, lampColors[idx]!.on);
        buf.fillRect(8, ly + 2, 3, 2, lampColors[idx]!.hi);
      } else {
        buf.fillRect(7, ly + 1, 8, 6, '#2E231D');
        buf.fillRect(8, ly + 2, 2, 1, '#44342B');
      }
    }

    return toNearestTex(buf);
  }) as unknown as readonly [Texture, Texture, Texture, Texture];
}

/** Wooden barn-post Finish Line Arch with crisp checkered pixel banner. */
function buildFinishArchTexture(): Texture {
  const w = 52;
  const h = 112;
  const buf = new PixelBuffer(w, h);

  // Tall sturdy timber post on right (and slim background post on left for arch depth)
  buf.fillRect(4, 16, 8, 96, PALETTE.outline);
  buf.fillRect(5, 17, 3, 94, PALETTE.woodMid);
  buf.fillRect(8, 17, 3, 94, PALETTE.woodDeep);

  buf.fillRect(38, 12, 10, 100, PALETTE.outline);
  buf.fillRect(39, 13, 4, 98, PALETTE.woodHighlight);
  buf.fillRect(43, 13, 4, 98, PALETTE.woodDark);

  // Top carved wooden crossbeam & roof cap
  buf.fillRect(1, 6, 50, 12, PALETTE.outline);
  buf.fillRect(2, 7, 48, 3, PALETTE.woodHighlight);
  buf.fillRect(2, 10, 48, 5, PALETTE.woodMid);
  buf.fillRect(2, 15, 48, 2, PALETTE.woodDeep);

  // Crisp checkered cloth banner hanging beneath crossbeam
  buf.fillRect(10, 18, 30, 16, PALETTE.outline);
  for (let py = 0; py < 14; py++) {
    for (let px = 0; px < 28; px++) {
      const cell = (Math.floor(px / 4) + Math.floor(py / 4)) % 2;
      buf.set(11 + px, 19 + py, cell === 0 ? PALETTE.creamLight : PALETTE.outline);
    }
  }
  // Barn-red corner pennants fluttering off the top corners
  buf.fillPolygon(
    [
      [48, 7],
      [51, 9],
      [48, 12],
    ],
    PALETTE.barnRed,
  );

  // Ground checkered finish strip marker
  buf.fillRect(16, 106, 20, 6, PALETTE.outline);
  for (let px = 0; px < 18; px += 3) {
    const c = (px / 3) % 2 === 0 ? PALETTE.creamLight : PALETTE.outline;
    buf.fillRect(17 + px, 107, 3, 4, c);
  }

  return toNearestTex(buf);
}

/** Loose pushable golden Hay Bale prop (24x18). */
function buildHayBaleTexture(): Texture {
  const w = 24;
  const h = 18;
  const buf = new PixelBuffer(w, h);

  buf.fillRect(1, 1, w - 2, h - 2, PALETTE.hayMid);
  buf.fillRect(2, 2, w - 4, 3, PALETTE.hayLight);
  buf.fillRect(2, h - 5, w - 4, 3, PALETTE.hayDark);
  // Clean horizontal straw layer stripes (chunky pixel clusters, no static noise)
  buf.fillRect(3, 6, 6, 1, PALETTE.hayDark);
  buf.fillRect(13, 8, 7, 1, PALETTE.hayLight);
  buf.fillRect(4, 11, 8, 1, PALETTE.hayLight);
  buf.fillRect(14, 12, 6, 1, PALETTE.hayDark);

  // Twin vertical twine bindings
  buf.fillRect(6, 1, 2, h - 2, PALETTE.woodDark);
  buf.fillRect(w - 8, 1, 2, h - 2, PALETTE.woodDark);
  buf.fillRect(6, 2, 1, 3, PALETTE.woodLight);
  buf.fillRect(w - 8, 2, 1, 3, PALETTE.woodLight);

  buf.applyOutline(PALETTE.outline);
  return toNearestTex(buf);
}

/** Low chamfered wooden bump sleeper for cobble stretches. */
function buildWoodBumpTexture(): Texture {
  const w = 26;
  const h = 8;
  const buf = new PixelBuffer(w, h);
  buf.fillRect(3, 1, w - 6, h - 2, PALETTE.woodMid);
  buf.fillRect(1, 3, w - 2, h - 4, PALETTE.woodMid);
  buf.fillRect(3, 1, w - 6, 2, PALETTE.woodHighlight);
  buf.fillRect(2, h - 3, w - 4, 2, PALETTE.woodDeep);
  // Iron nails
  buf.set(6, 3, PALETTE.ironLight);
  buf.set(w - 7, 3, PALETTE.ironLight);
  buf.applyOutline(PALETTE.outline);
  return toNearestTex(buf);
}

/** Tipped oil barrel prop at the crest of slick oil slopes. */
function buildOilBarrelTexture(): Texture {
  const w = 22;
  const h = 18;
  const buf = new PixelBuffer(w, h);
  // Tilted dark iron-hooped barrel lying sideways
  buf.fillRect(3, 4, 15, 11, PALETTE.woodDark);
  buf.fillRect(4, 5, 13, 3, PALETTE.woodLight);
  buf.fillRect(4, 12, 13, 2, PALETTE.woodDeep);
  // Iron bands
  buf.fillRect(6, 4, 2, 11, PALETTE.ironMid);
  buf.fillRect(13, 4, 2, 11, PALETTE.ironMid);
  // Glossy oil spill mouth on right
  buf.fillRect(17, 6, 3, 7, PALETTE.oilDark);
  buf.fillRect(18, 11, 3, 5, PALETTE.oilMid);
  buf.set(18, 12, PALETTE.puddleLight);
  buf.applyOutline(PALETTE.outline);
  return toNearestTex(buf);
}

/** Small diegetic wooden mud-warning stake (mud droplet icon only, zero text). */
function buildMudSignTexture(): Texture {
  const w = 16;
  const h = 24;
  const buf = new PixelBuffer(w, h);
  // Wooden stake post
  buf.fillRect(6, 12, 4, 12, PALETTE.outline);
  buf.fillRect(7, 12, 2, 11, PALETTE.woodMid);
  // Plank sign head
  buf.fillRect(1, 2, 14, 12, PALETTE.outline);
  buf.fillRect(2, 3, 12, 10, PALETTE.woodLight);
  buf.fillRect(2, 3, 12, 2, PALETTE.woodHighlight);
  buf.fillRect(2, 11, 12, 2, PALETTE.woodDark);
  // Mud droplet pixel icon in center
  buf.fillRect(7, 5, 2, 2, PALETTE.mudDeep);
  buf.fillRect(6, 7, 4, 3, PALETTE.mudDeep);
  buf.set(7, 7, PALETTE.mudLight);
  return toNearestTex(buf);
}

/**
 * Renders the exact continuous TrackData heightfield into crisp 512px-wide
 * nearest-neighbor pixel-art terrain chunks with clean layered 2-3 tone clusters
 * and bold #241712 surface outlines — ZERO noisy speckles!
 */
function buildTerrainChunks(track: TrackData): TerrainChunk[] {
  const CHUNK_W = 512;
  const topY = Math.floor(track.minY) - 24;
  // Deep earth skirt (+380px) ensures tall mobile portrait viewports never expose empty void below ground
  const bottomY = Math.ceil(track.maxY) + 380;
  const chunkH = bottomY - topY;
  const chunks: TerrainChunk[] = [];

  const surfaceAtX = (wx: number): SurfaceKind => {
    const idx = Math.max(0, Math.min(track.samples.length - 1, Math.floor(wx / track.sampleStep)));
    return track.samples[idx]!.surface;
  };

  for (let startX = 0; startX < track.worldEndX + 80; startX += CHUNK_W) {
    const w = Math.min(CHUNK_W, track.worldEndX + 80 - startX);
    if (w <= 0) break;
    const buf = new PixelBuffer(w, chunkH);

    // 1) Draw timber trestle support legs UNDER wood_ramp sections first
    for (let lx = 0; lx < w; lx++) {
      const wx = startX + lx;
      if (surfaceAtX(wx) !== 'wood_ramp') continue;
      if (wx % 28 === 0 || wx % 28 === 1 || wx % 28 === 2 || wx % 28 === 3) {
        const gy = Math.round(sampleHeightAt(track.samples, track.sampleStep, wx)) - topY;
        for (let py = gy + 6; py < Math.min(chunkH, gy + 56); py++) {
          const edge = wx % 28 === 0 || wx % 28 === 3;
          buf.set(lx, py, edge ? PALETTE.outline : wx % 28 === 1 ? PALETTE.woodLight : PALETTE.woodDark);
        }
      }
    }

    // 2) Fill clean layered terrain surface & unified continuous subterranean earth strata
    for (let lx = 0; lx < w; lx++) {
      const wx = startX + lx;
      const surf = surfaceAtX(wx);
      const gy = Math.round(sampleHeightAt(track.samples, track.sampleStep, wx)) - topY;
      const scallop = Math.round(Math.sin(wx * 0.28) * 1.6 + Math.cos(wx * 0.13) * 1.2);
      const strataWave = Math.round(Math.sin(wx * 0.032) * 5 + Math.cos(wx * 0.017) * 3);

      for (let py = Math.max(0, gy - 1); py < chunkH; py++) {
        const depth = py - gy;

        // Crisp 2px dark outline along exact playable physical edge
        if (depth <= 1) {
          buf.set(lx, py, PALETTE.outline);
          continue;
        }

        // Top 10-14px surface crust communicates exact physical zone properties at a glance
        let drawnCrust = true;
        if (surf === 'grass') {
          const turfDepth = 8 + scallop;
          if (depth <= 3) {
            buf.set(lx, py, PALETTE.grassBright);
          } else if (depth <= turfDepth) {
            buf.set(lx, py, PALETTE.grassLight);
          } else if (depth <= turfDepth + 2) {
            buf.set(lx, py, PALETTE.grassDark);
          } else if (depth === turfDepth + 3) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'dirt') {
          if (depth <= 4) {
            buf.set(lx, py, PALETTE.mudLight);
          } else if (depth <= 9 + (scallop >> 1)) {
            buf.set(lx, py, PALETTE.mudMid);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'mud') {
          if (depth <= 3) {
            const sheen = (wx % 26) >= 6 && (wx % 26) <= 16;
            buf.set(lx, py, sheen && depth === 2 ? PALETTE.puddleMid : PALETTE.mudDark);
          } else if (depth <= 11 + (scallop >> 1)) {
            const ripple = depth === 7 && (wx % 32) >= 4 && (wx % 32) <= 18;
            buf.set(lx, py, ripple ? PALETTE.mudMid : PALETTE.mudDeep);
          } else if (depth === 12 + (scallop >> 1)) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'wood_ramp') {
          if (depth <= 3) {
            buf.set(lx, py, PALETTE.woodHighlight);
          } else if (depth <= 7) {
            const seam = wx % 14 === 0;
            buf.set(lx, py, seam ? PALETTE.woodDeep : PALETTE.woodLight);
          } else if (depth <= 9) {
            buf.set(lx, py, PALETTE.woodDark);
          } else if (depth === 10) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'cobble') {
          if (depth <= 9) {
            const stoneIdx = Math.floor(wx / 11);
            const localStoneX = wx % 11;
            const isJoint = localStoneX === 0 || depth === 9;
            if (isJoint) {
              buf.set(lx, py, PALETTE.outline);
            } else if (depth === 2 || (depth === 3 && localStoneX < 8)) {
              buf.set(lx, py, stoneIdx % 2 === 0 ? PALETTE.ironLight : '#7A8089');
            } else if (depth <= 7) {
              buf.set(lx, py, stoneIdx % 2 === 0 ? PALETTE.ironMid : '#4D525B');
            } else {
              buf.set(lx, py, PALETTE.ironDark);
            }
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'oil') {
          if (depth <= 5) {
            const gloss = (wx % 22) >= 4 && (wx % 22) <= 13;
            buf.set(
              lx,
              py,
              depth === 2 && gloss
                ? PALETTE.puddleLight
                : depth <= 3 && gloss
                  ? PALETTE.oilLight
                  : PALETTE.oilDark,
            );
          } else if (depth <= 9) {
            buf.set(lx, py, PALETTE.oilMid);
          } else if (depth === 10) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'stream') {
          // Shallow creek water with crisp dusk-blue pixel ripples & wet pebble bed
          if (depth <= 4) {
            const ripple = (wx % 20) >= 3 && (wx % 20) <= 11;
            buf.set(
              lx,
              py,
              depth === 2 && ripple
                ? PALETTE.creamLight
                : depth <= 3 && ripple
                  ? PALETTE.goggleBlueLight
                  : PALETTE.goggleBlue,
            );
          } else if (depth <= 10) {
            const stone = (wx % 15) >= 4 && (wx % 15) <= 9 && depth >= 7;
            buf.set(lx, py, stone ? PALETTE.puddleDark : PALETTE.goggleBlueDark);
          } else if (depth === 11) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        }

        // Unified continuous subterranean soil layers (zero vertical seams between zones!)
        if (!drawnCrust) {
          const band = depth + strataWave;
          buf.set(
            lx,
            py,
            band < 34
              ? PALETTE.mudMid
              : band < 78
                ? PALETTE.woodDark
                : band < 155
                  ? PALETTE.mudDark
                  : PALETTE.woodDeep,
          );
        }
      }
    }

    // 3) Staggered clean chunky subterranean stone clusters & grass blade tufts
    let cursor = 14;
    let stoneIndex = Math.floor(startX / 37);
    while (cursor < w - 18) {
      const wx = startX + cursor;
      const surf = surfaceAtX(wx);
      const gy = Math.round(sampleHeightAt(track.samples, track.sampleStep, wx)) - topY;

      const isLarge = stoneIndex % 3 === 0;
      const rw = isLarge ? 9 : 6;
      const rh = isLarge ? 5 : 4;
      const rockDepth = 22 + ((stoneIndex * 31) % 72);
      const rockY = gy + rockDepth;
      if (rockY + rh + 1 < chunkH) {
        buf.fillRect(cursor, rockY, rw, rh, PALETTE.outline);
        buf.fillRect(cursor + 1, rockY + 1, rw - 2, rh - 2, PALETTE.woodDark);
        buf.fillRect(cursor + 1, rockY + 1, Math.max(2, rw - 4), 1, PALETTE.woodLight);
      }

      if (surf === 'grass' && gy > 4 && stoneIndex % 2 === 0) {
        buf.set(cursor, gy - 2, PALETTE.grassBright);
        buf.set(cursor + 1, gy - 3, PALETTE.grassBright);
        buf.set(cursor + 2, gy - 2, PALETTE.grassLight);
      }

      cursor += 34 + ((stoneIndex * 19) % 38);
      stoneIndex++;
    }

    chunks.push({
      x: startX,
      y: topY,
      texture: toNearestTex(buf),
    });
  }

  return chunks;
}

/** Rustic wooden farm barn Overpass / Low Roof structure spanning across the track. */
function buildOverpassSprites(track: TrackData): OverpassSpriteEntry[] {
  return track.overpasses.map((op) => {
    const w = Math.max(64, Math.round(op.endX - op.startX) + 12);
    const clearance = Math.max(24, Math.round(op.groundY - op.bottomY));
    const roofPeak = 14;
    const beamH = Math.round(op.height);
    const h = roofPeak + beamH + clearance + 4;
    const buf = new PixelBuffer(w, h);

    // Background timber support pillars at left, center, & right (pigs run cleanly in front!)
    const postXs = [8, Math.floor(w / 2) - 4, w - 16];
    for (const px of postXs) {
      buf.fillRect(px, roofPeak + beamH - 2, 8, clearance + 4, PALETTE.outline);
      buf.fillRect(px + 1, roofPeak + beamH - 1, 3, clearance + 2, PALETTE.woodDark);
      buf.fillRect(px + 4, roofPeak + beamH - 1, 3, clearance + 2, PALETTE.woodDeep);
    }

    // Sloped rustic barn-red shingled roof overhang above timber beam
    const roofPoly: Array<[number, number]> = [
      [0, roofPeak + 4],
      [14, 1],
      [w - 14, 1],
      [w - 1, roofPeak + 4],
    ];
    buf.fillPolygon(roofPoly, PALETTE.barnRed);
    for (let y = 4; y < roofPeak + 3; y += 4) {
      for (let x = 2; x < w - 2; x++) {
        if (buf.getAlpha(x, y) > 0) {
          buf.set(x, y, PALETTE.barnRedDark);
          if (y + 1 < roofPeak + 3 && buf.getAlpha(x, y + 1) > 0) {
            buf.set(x, y + 1, PALETTE.barnRedLight);
          }
        }
      }
    }
    buf.strokePolygon(roofPoly, PALETTE.outline);

    // Heavy horizontal overhead wooden timber lintel beam (exact physical collision height!)
    const beamTop = roofPeak + 2;
    buf.fillRect(2, beamTop, w - 4, beamH, PALETTE.outline);
    buf.fillRect(4, beamTop + 2, w - 8, 3, PALETTE.woodHighlight);
    buf.fillRect(4, beamTop + 5, w - 8, beamH - 10, PALETTE.woodMid);
    buf.fillRect(4, beamTop + beamH - 5, w - 8, 3, PALETTE.woodDeep);
    // Caution painted stripes on front entry edge so players spot the low clearance immediately!
    for (let sy = beamTop + 3; sy < beamTop + beamH - 4; sy += 5) {
      buf.fillRect(5, sy, 8, 3, PALETTE.bootYellow);
    }
    // Iron bolt heads along timber lintel
    for (let bx = 20; bx < w - 16; bx += 28) {
      buf.fillRect(bx, beamTop + 6, 4, 4, PALETTE.outline);
      buf.fillRect(bx + 1, beamTop + 7, 2, 2, PALETTE.ironLight);
    }

    return {
      id: op.id,
      x: Math.round(op.startX) - 6,
      y: Math.round(op.bottomY - beamH - roofPeak),
      texture: toNearestTex(buf),
    };
  });
}

/** Weathered wooden farm windmill lattice tower for WIND zones. */
function buildWindmillTowerTexture(): Texture {
  const w = 36;
  const h = 88;
  const buf = new PixelBuffer(w, h);
  // Tapered wooden trestle legs
  buf.drawLine(14, 14, 4, h - 1, PALETTE.outline, 4);
  buf.drawLine(21, 14, 31, h - 1, PALETTE.outline, 4);
  buf.drawLine(14, 14, 4, h - 1, PALETTE.woodMid, 2);
  buf.drawLine(21, 14, 31, h - 1, PALETTE.woodDark, 2);
  // Cross braces
  for (const by of [28, 46, 66]) {
    const spread = Math.round(((by - 14) / (h - 14)) * 10);
    buf.fillRect(14 - spread, by, 8 + spread * 2, 4, PALETTE.outline);
    buf.fillRect(15 - spread, by + 1, 6 + spread * 2, 2, PALETTE.woodLight);
  }
  // Top axle hub box
  buf.fillRect(11, 6, 14, 12, PALETTE.outline);
  buf.fillRect(12, 7, 12, 10, PALETTE.barnRed);
  buf.fillRect(13, 8, 10, 2, PALETTE.barnRedLight);
  return toNearestTex(buf);
}

/** 4-blade wooden & cloth windmill rotor (rotates smoothly in RaceScene). */
function buildWindmillBladesTexture(): Texture {
  const s = 68;
  const c = 34;
  const buf = new PixelBuffer(s, s);
  // Vertical & horizontal wooden spars + stitched cloth sails
  // Top blade
  buf.fillRect(c - 1, 2, 3, c - 2, PALETTE.woodDark);
  buf.fillRect(c + 2, 4, 8, 22, PALETTE.creamLight);
  buf.fillRect(c + 3, 5, 6, 20, PALETTE.creamMid);
  // Bottom blade
  buf.fillRect(c - 1, c, 3, c - 2, PALETTE.woodDark);
  buf.fillRect(c - 10, c + 8, 8, 22, PALETTE.creamLight);
  buf.fillRect(c - 9, c + 9, 6, 20, PALETTE.creamMid);
  // Left blade
  buf.fillRect(2, c - 1, c - 2, 3, PALETTE.woodDark);
  buf.fillRect(4, c - 10, 22, 8, PALETTE.creamLight);
  buf.fillRect(5, c - 9, 20, 6, PALETTE.creamMid);
  // Right blade
  buf.fillRect(c, c - 1, c - 2, 3, PALETTE.woodDark);
  buf.fillRect(c + 8, c + 2, 22, 8, PALETTE.creamLight);
  buf.fillRect(c + 9, c + 3, 20, 6, PALETTE.creamMid);
  // Center iron hub
  buf.fillRect(c - 4, c - 4, 9, 9, PALETTE.ironMid);
  buf.fillRect(c - 2, c - 2, 5, 5, PALETTE.ironLight);
  buf.applyOutline(PALETTE.outline);
  return toNearestTex(buf);
}

/** Crisp horizontal pixel wind gust streak sprite for WIND zones. */
function buildWindStreakTexture(): Texture {
  const buf = new PixelBuffer(36, 6);
  buf.fillRect(4, 2, 28, 2, PALETTE.creamLight, 185);
  buf.fillRect(0, 3, 14, 1, PALETTE.puddleLight, 140);
  buf.fillRect(24, 1, 10, 1, PALETTE.creamMid, 160);
  return toNearestTex(buf);
}

export function createRaceEnvironmentArt(track: TrackData): RaceEnvironmentArt {
  return {
    sky: buildCleanSkyTexture(),
    farHills: buildFarParallaxTexture(),
    midHills: buildMidParallaxTexture(),
    clouds: buildCleanClouds(),
    startBarn: buildStartBarnTexture(),
    startGate: buildStartGateTexture(),
    semaphoreTextures: buildSemaphoreTextures(),
    finishArch: buildFinishArchTexture(),
    hayBale: buildHayBaleTexture(),
    woodBump: buildWoodBumpTexture(),
    oilBarrel: buildOilBarrelTexture(),
    mudSign: buildMudSignTexture(),
    windmillTower: buildWindmillTowerTexture(),
    windmillBlades: buildWindmillBladesTexture(),
    windStreak: buildWindStreakTexture(),
    overpasses: buildOverpassSprites(track),
    terrainChunks: buildTerrainChunks(track),
  };
}
