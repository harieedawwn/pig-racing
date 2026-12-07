import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { sampleHeightAt, type SurfaceKind, type TrackData } from '../race/TrackGenerator';
import { PixelBuffer } from './pixelBuffer';

export type FarmBiomeId =
  | 'golden_dusk'
  | 'morning_meadow'
  | 'autumn_orchard'
  | 'country_overcast';

export const FARM_BIOME_LIST: readonly FarmBiomeId[] = [
  'golden_dusk',
  'morning_meadow',
  'autumn_orchard',
  'country_overcast',
] as const;

/** Deterministically maps any track seed to one of the 4 handcrafted Style A rural farm biomes. */
export function selectFarmBiome(seed: number): FarmBiomeId {
  const idx = ((Math.trunc(seed) % FARM_BIOME_LIST.length) + FARM_BIOME_LIST.length) % FARM_BIOME_LIST.length;
  return FARM_BIOME_LIST[idx]!;
}

interface BiomeSpec {
  readonly id: FarmBiomeId;
  readonly skyBands: readonly [string, string, string, string, string, string, string];
  readonly cloudLight: string;
  readonly cloudMid: string;
  readonly cloudShadow: string;
  readonly farHillRim: string;
  readonly farHillBody: string;
  readonly farHill2Rim: string;
  readonly farHill2Body: string;
  readonly midHillRim: string;
  readonly midHillBody: string;
  readonly midHillLow: string;
  readonly nearBushDark: string;
  readonly nearBushMid: string;
  readonly nearBushLight: string;
  readonly fenceLight: string;
  readonly fenceDark: string;
  readonly turfBright: string;
  readonly turfLight: string;
  readonly turfDark: string;
  readonly soilTop: string;
  readonly soilMid: string;
  readonly soilDeep: string;
  readonly soilAbyss: string;
  readonly mudSheen: string;
  readonly mudTop: string;
  readonly mudDeep: string;
  readonly streamFoam: string;
  readonly streamMid: string;
  readonly streamDeep: string;
}

const BIOME_SPECS: Record<FarmBiomeId, BiomeSpec> = {
  golden_dusk: {
    id: 'golden_dusk',
    skyBands: ['#47566D', '#5D6E82', '#7B7786', '#A17A6B', '#C48E6A', '#DBA872', '#ECC88E'],
    cloudLight: '#EBC8A4',
    cloudMid: '#C49A84',
    cloudShadow: '#8B7477',
    farHillRim: '#83846C',
    farHillBody: '#6E735E',
    farHill2Rim: '#758253',
    farHill2Body: '#5E6D45',
    midHillRim: '#748E48',
    midHillBody: '#5A753B',
    midHillLow: '#486030',
    nearBushDark: '#2E4022',
    nearBushMid: '#3F562C',
    nearBushLight: '#567038',
    fenceLight: '#7D543A',
    fenceDark: '#4D3221',
    turfBright: PALETTE.grassBright,
    turfLight: PALETTE.grassLight,
    turfDark: PALETTE.grassDark,
    soilTop: PALETTE.mudMid,
    soilMid: PALETTE.woodDark,
    soilDeep: PALETTE.mudDark,
    soilAbyss: PALETTE.woodDeep,
    mudSheen: '#B58972',
    mudTop: PALETTE.mudDark,
    mudDeep: PALETTE.mudDeep,
    streamFoam: PALETTE.creamLight,
    streamMid: PALETTE.goggleBlue,
    streamDeep: PALETTE.goggleBlueDark,
  },
  morning_meadow: {
    id: 'morning_meadow',
    skyBands: ['#6B87A0', '#839FB5', '#A3B8C4', '#C8C8BE', '#E3C8AE', '#F0D6B8', '#F7E5C8'],
    cloudLight: '#F8EED8',
    cloudMid: '#DCC9B4',
    cloudShadow: '#A9B4BE',
    farHillRim: '#99ABB0',
    farHillBody: '#81959A',
    farHill2Rim: '#91A87C',
    farHill2Body: '#768F68',
    midHillRim: '#8BA857',
    midHillBody: '#6D8D44',
    midHillLow: '#577536',
    nearBushDark: '#3A5328',
    nearBushMid: '#517034',
    nearBushLight: '#6F9144',
    fenceLight: '#966A4A',
    fenceDark: '#63432D',
    turfBright: '#89AB52',
    turfLight: '#678C3E',
    turfDark: '#48682C',
    soilTop: '#7B563A',
    soilMid: '#64412B',
    soilDeep: '#4E3321',
    soilAbyss: '#3D2618',
    mudSheen: '#CCAFA0',
    mudTop: '#563926',
    mudDeep: '#3E2719',
    streamFoam: '#F8F0DC',
    streamMid: '#5E92AD',
    streamDeep: '#3E6A82',
  },
  autumn_orchard: {
    id: 'autumn_orchard',
    skyBands: ['#6F7B88', '#898F94', '#AAA091', '#C8B28E', '#DEC598', '#ECD6AA', '#F5E3BD'],
    cloudLight: '#F5EBD2',
    cloudMid: '#D8C5A5',
    cloudShadow: '#A99C8C',
    farHillRim: '#9D8C72',
    farHillBody: '#86765E',
    farHill2Rim: '#9A865B',
    farHill2Body: '#7E6E4A',
    midHillRim: '#94934A',
    midHillBody: '#797A3C',
    midHillLow: '#606230',
    nearBushDark: '#4F3C22',
    nearBushMid: '#7D512C',
    nearBushLight: '#B06C35',
    fenceLight: '#8E6444',
    fenceDark: '#5B3D28',
    turfBright: '#979E49',
    turfLight: '#767F36',
    turfDark: '#545B26',
    soilTop: '#7A5132',
    soilMid: '#613C24',
    soilDeep: '#4B2D1B',
    soilAbyss: '#382014',
    mudSheen: '#C4AA88',
    mudTop: '#533522',
    mudDeep: '#3A2316',
    streamFoam: '#F5E9CE',
    streamMid: '#598499',
    streamDeep: '#3B5C6E',
  },
  country_overcast: {
    id: 'country_overcast',
    skyBands: ['#3B4856', '#4A5969', '#5B6B7C', '#6D7E8E', '#80909E', '#93A2AE', '#A6B2BA'],
    cloudLight: '#9FAAB3',
    cloudMid: '#768592',
    cloudShadow: '#515F6E',
    farHillRim: '#627378',
    farHillBody: '#4F5F65',
    farHill2Rim: '#556B57',
    farHill2Body: '#435847',
    midHillRim: '#527344',
    midHillBody: '#3F5D34',
    midHillLow: '#314A29',
    nearBushDark: '#20331D',
    nearBushMid: '#2E4728',
    nearBushLight: '#405E34',
    fenceLight: '#685143',
    fenceDark: '#3E2E26',
    turfBright: '#618845',
    turfLight: '#476A31',
    turfDark: '#304A22',
    soilTop: '#5C3E2B',
    soilMid: '#493021',
    soilDeep: '#382318',
    soilAbyss: '#291911',
    mudSheen: '#8695A1',
    mudTop: '#3E271A',
    mudDeep: '#2A1910',
    streamFoam: '#CFD7DC',
    streamMid: '#4D7387',
    streamDeep: '#324E5E',
  },
};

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
  readonly biome: FarmBiomeId;
  readonly sky: Texture;
  readonly farHills: Texture;
  readonly midHills: Texture;
  readonly nearHills: Texture;
  readonly clouds: Texture[];
  readonly startBarn: Texture;
  readonly startPaddockFence: Texture;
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
 * Clean 16-bit banded biome sky with subtle 2x2 Bayer dither seams (ZERO smooth gradients).
 */
function buildBiomeSkyTexture(biome: BiomeSpec): Texture {
  const w = 64;
  const h = 460;
  const buf = new PixelBuffer(w, h);
  const stops = [140, 175, 205, 235, 265, 295, h] as const;
  const bayer2 = [
    [0, 2],
    [3, 1],
  ];

  for (let y = 0; y < h; y++) {
    let idx = 0;
    while (idx < stops.length - 1 && y >= stops[idx]!) {
      idx++;
    }
    const curr = biome.skyBands[idx]!;
    const prev = biome.skyBands[Math.max(0, idx - 1)]!;
    const bandTop = idx === 0 ? 0 : stops[idx - 1]!;
    const dist = y - bandTop;

    for (let x = 0; x < w; x++) {
      let hex = curr;
      if (idx > 0 && dist < 4) {
        const threshold = (bayer2[y & 1]?.[x & 1] ?? 0) + 0.5;
        if (dist < threshold) {
          hex = prev;
        }
      }
      buf.set(x, y, hex);
    }
  }
  return toNearestTex(buf);
}

/** Biome-styled flat-bottomed 16-bit clouds (wider overcast banks for country_overcast). */
function buildBiomeClouds(biome: BiomeSpec): Texture[] {
  const isOvercast = biome.id === 'country_overcast';
  const specs = isOvercast
    ? [
        {
          w: 110,
          h: 24,
          puffs: [
            [20, 14, 18, 6],
            [44, 11, 22, 8],
            [70, 12, 22, 7],
            [92, 15, 16, 5],
          ],
        },
        {
          w: 84,
          h: 18,
          puffs: [
            [18, 11, 15, 5],
            [42, 9, 20, 6],
            [66, 11, 15, 5],
          ],
        },
      ]
    : [
        {
          w: 76,
          h: 20,
          puffs: [
            [18, 12, 14, 5],
            [35, 9, 16, 7],
            [53, 12, 14, 5],
          ],
        },
        {
          w: 56,
          h: 15,
          puffs: [
            [15, 9, 11, 4],
            [28, 7, 13, 5],
            [41, 9, 10, 4],
          ],
        },
      ];

  return specs.map((s) => {
    const buf = new PixelBuffer(s.w, s.h);
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy! + 2, rx!, ry!, biome.cloudShadow);
    }
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy! + 1, rx! - 1, Math.max(2, ry! - 1), biome.cloudMid);
    }
    for (const [cx, cy, rx, ry] of s.puffs) {
      buf.fillEllipse(cx!, cy!, Math.max(2, rx! - 3), Math.max(2, ry! - 2), biome.cloudLight);
    }
    for (let y = s.h - 4; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        buf.data[(y * s.w + x) * 4 + 3] = 0;
      }
    }
    return toNearestTex(buf);
  });
}

function drawSoftOak(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  r: number,
  colors: { trunk: string; dark: string; mid: string; light: string },
): void {
  const tw = Math.max(2, Math.round(r * 0.22));
  const th = Math.max(5, Math.round(r * 0.62));
  buf.fillRect(cx - Math.floor(tw / 2), baseY - th, tw, th + 2, colors.trunk);
  const cy = baseY - th - Math.round(r * 0.35);

  const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [cx - Math.round(r * 0.48), cy + Math.round(r * 0.14), Math.round(r * 0.56), Math.round(r * 0.44)],
    [cx + Math.round(r * 0.46), cy + Math.round(r * 0.16), Math.round(r * 0.54), Math.round(r * 0.42)],
    [cx, cy - Math.round(r * 0.28), Math.round(r * 0.64), Math.round(r * 0.48)],
    [cx - Math.round(r * 0.18), cy - Math.round(r * 0.04), Math.round(r * 0.58), Math.round(r * 0.46)],
  ];
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx, ly + 1, rx, ry, colors.dark);
  }
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx - 1, ly - 1, Math.max(2, rx - 2), Math.max(2, ry - 2), colors.mid);
  }
  // Only paint broad soft crown highlights on larger midground lobes (no tiny bright cross-specks!)
  if (r >= 13) {
    for (let i = 0; i < 3; i++) {
      const [lx, ly, rx, ry] = lobes[i]!;
      const hrx = rx - 4;
      const hry = ry - 3;
      if (hrx >= 3 && hry >= 2) {
        buf.fillEllipse(lx - 2, ly - 2, hrx, hry, colors.light);
      }
    }
  }
}

function drawSoftConifer(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  height: number,
  widthScale: number,
  colors: { trunk: string; dark: string; mid: string; light: string },
): void {
  const tw = Math.max(2, Math.floor(height * 0.1));
  const th = Math.max(3, Math.floor(height * 0.15));
  buf.fillRect(cx - Math.floor(tw / 2), baseY - th, tw, th + 1, colors.trunk);

  const tiers = 4;
  for (let t = tiers - 1; t >= 0; t--) {
    const frac = t / (tiers - 1);
    const top = Math.round(baseY - height + frac * height * 0.56);
    const bot = Math.round(top + height * 0.34);
    const hw = Math.max(3, Math.round((2.5 + frac * height * 0.3) * widthScale));
    buf.fillPolygon(
      [
        [cx, top],
        [cx - hw, bot - 1],
        [cx, bot + 1],
        [cx + hw, bot - 1],
      ],
      colors.dark,
    );
    buf.fillPolygon(
      [
        [cx, top],
        [cx - hw + 1, bot - 1],
        [cx + Math.round(hw * 0.3), bot - 1],
      ],
      colors.mid,
    );
    buf.fillPolygon(
      [
        [cx, top + 1],
        [cx - hw + 2, bot - 2],
        [cx - 1, bot - 2],
      ],
      colors.light,
    );
  }
}

/**
 * Low-contrast atmospheric distant oak tree silhouette (2 soft hazy tones + muted stem)
 * so far-away trees recede naturally into the horizon instead of popping visually.
 */
function drawAtmosphericFarOak(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  r: number,
  colors: { stem: string; body: string; rim: string },
): void {
  const tw = Math.max(1, Math.round(r * 0.18));
  const th = Math.max(3, Math.round(r * 0.45));
  buf.fillRect(cx - Math.floor(tw / 2), baseY - th, tw, th + 2, colors.stem);
  const cy = baseY - th - Math.round(r * 0.32);

  const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [cx - Math.round(r * 0.46), cy + Math.round(r * 0.14), Math.round(r * 0.54), Math.round(r * 0.42)],
    [cx + Math.round(r * 0.44), cy + Math.round(r * 0.16), Math.round(r * 0.52), Math.round(r * 0.4)],
    [cx, cy - Math.round(r * 0.24), Math.round(r * 0.62), Math.round(r * 0.46)],
  ];
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx, ly, rx, ry, colors.rim);
  }
  for (const [lx, ly, rx, ry] of lobes) {
    buf.fillEllipse(lx + 1, ly + 1, Math.max(2, rx - 1), Math.max(2, ry - 1), colors.body);
  }
}

/**
 * Low-contrast atmospheric distant conifer silhouette for hazy far ridges.
 */
function drawAtmosphericFarConifer(
  buf: PixelBuffer,
  cx: number,
  baseY: number,
  height: number,
  widthScale: number,
  colors: { stem: string; body: string; rim: string },
): void {
  const tw = Math.max(1, Math.floor(height * 0.08));
  const th = Math.max(2, Math.floor(height * 0.12));
  buf.fillRect(cx - Math.floor(tw / 2), baseY - th, tw, th + 1, colors.stem);

  const tiers = 3;
  for (let t = tiers - 1; t >= 0; t--) {
    const frac = t / (tiers - 1);
    const top = Math.round(baseY - height + frac * height * 0.52);
    const bot = Math.round(top + height * 0.38);
    const hw = Math.max(3, Math.round((2.2 + frac * height * 0.28) * widthScale));
    buf.fillPolygon(
      [
        [cx, top],
        [cx - hw, bot],
        [cx + hw, bot],
      ],
      colors.body,
    );
    buf.fillPolygon(
      [
        [cx, top],
        [cx - hw + 1, bot - 1],
        [cx - 1, bot - 1],
      ],
      colors.rim,
    );
  }
}

function drawDistantWindmill(buf: PixelBuffer, cx: number, baseY: number, hex: string, sailHex: string): void {
  buf.drawLine(cx - 2, baseY - 24, cx - 6, baseY, hex, 1);
  buf.drawLine(cx + 2, baseY - 24, cx + 6, baseY, hex, 1);
  buf.fillRect(cx - 4, baseY - 15, 9, 1, hex);
  buf.fillRect(cx - 5, baseY - 8, 11, 1, hex);
  const hy = baseY - 25;
  buf.drawLine(cx - 10, hy - 10, cx + 10, hy + 10, hex, 1);
  buf.drawLine(cx - 10, hy + 10, cx + 10, hy - 10, hex, 1);
  buf.fillRect(cx - 9, hy - 8, 4, 3, sailHex);
  buf.fillRect(cx + 6, hy + 5, 4, 3, sailHex);
  buf.fillRect(cx + 5, hy - 9, 3, 4, sailHex);
  buf.fillRect(cx - 8, hy + 5, 3, 4, sailHex);
}

function drawHayrick(buf: PixelBuffer, cx: number, baseY: number, lightHex: string, midHex: string, darkHex: string): void {
  buf.fillEllipse(cx, baseY - 6, 13, 8, darkHex);
  buf.fillEllipse(cx - 1, baseY - 8, 11, 7, midHex);
  buf.fillEllipse(cx - 3, baseY - 10, 7, 4, lightHex);
  buf.fillRect(cx, baseY - 17, 1, 5, PALETTE.woodDark);
}

function drawCiderCrate(buf: PixelBuffer, x: number, baseY: number, woodLit: string, woodDark: string, appleHex: string): void {
  buf.fillRect(x, baseY - 9, 11, 9, woodDark);
  buf.fillRect(x + 1, baseY - 8, 9, 2, woodLit);
  buf.fillRect(x + 1, baseY - 5, 9, 2, woodLit);
  buf.fillRect(x + 1, baseY - 2, 9, 1, woodLit);
  buf.fillRect(x + 2, baseY - 10, 2, 2, appleHex);
  buf.fillRect(x + 5, baseY - 11, 2, 2, appleHex);
  buf.fillRect(x + 8, baseY - 10, 2, 2, '#D99E38');
}

/**
 * Tileable FAR parallax layer (512x160): soft atmospheric hill ranges + low-contrast distant groves.
 * Strictly zero distant houses and strictly low-contrast atmospheric perspective on far trees.
 */
function buildFarParallaxTexture(biome: BiomeSpec): Texture {
  const w = 512;
  const h = 160;
  const buf = new PixelBuffer(w, h);

  const farRidgeAt = (x: number): number => {
    const rad = (x / w) * Math.PI * 2;
    return Math.round(54 + Math.sin(rad * 2) * 14 + Math.cos(rad * 3 + 0.8) * 7);
  };

  // Golden Dusk warm sun glow peeking behind distant saddle
  if (biome.id === 'golden_dusk') {
    buf.fillEllipse(340, 44, 24, 24, '#F0CE90', 90);
    buf.fillEllipse(340, 44, 15, 15, '#F5DDA8', 150);
  }

  // Far ridge range
  for (let x = 0; x < w; x++) {
    const ry = farRidgeAt(x);
    for (let y = ry; y < h; y++) {
      buf.set(x, y, y < ry + 2 ? biome.farHillRim : biome.farHillBody);
    }
  }

  // Subtle low-contrast distant foliage silhouettes tucked softly into the far ridge
  if (biome.id === 'golden_dusk') {
    drawDistantWindmill(buf, 398, farRidgeAt(398) + 2, '#626854', '#8B8974');
    const c = { stem: '#616855', body: '#666D59', rim: '#787E69' };
    drawAtmosphericFarConifer(buf, 134, farRidgeAt(134) + 3, 15, 0.9, c);
    drawAtmosphericFarOak(buf, 152, farRidgeAt(152) + 4, 9, c);
    drawAtmosphericFarConifer(buf, 168, farRidgeAt(168) + 3, 13, 0.85, c);
  } else if (biome.id === 'morning_meadow') {
    const c = { stem: '#72878C', body: '#798E93', rim: '#8EA2A6' };
    drawAtmosphericFarOak(buf, 122, farRidgeAt(122) + 4, 10, c);
    drawAtmosphericFarOak(buf, 140, farRidgeAt(140) + 4, 8, c);
    drawAtmosphericFarOak(buf, 372, farRidgeAt(372) + 4, 9, c);
  } else if (biome.id === 'autumn_orchard') {
    const c = { stem: '#7A6C56', body: '#82715A', rim: '#96846A' };
    for (const [tx, r] of [
      [58, 9],
      [74, 11],
      [212, 9],
      [228, 10],
      [340, 10],
      [356, 11],
      [452, 9],
    ] as const) {
      drawAtmosphericFarOak(buf, tx, farRidgeAt(tx) + 4, r, c);
    }
  } else if (biome.id === 'country_overcast') {
    const c = { stem: '#445359', body: '#4A5A60', rim: '#5B6C72' };
    drawAtmosphericFarConifer(buf, 116, farRidgeAt(116) + 3, 16, 0.9, c);
    drawAtmosphericFarConifer(buf, 132, farRidgeAt(132) + 3, 13, 0.85, c);
    drawAtmosphericFarConifer(buf, 286, farRidgeAt(286) + 3, 17, 0.92, c);
    drawAtmosphericFarOak(buf, 430, farRidgeAt(430) + 4, 10, c);
  }

  // Morning Meadow gentle low mist bands floating between far & second ridge
  if (biome.id === 'morning_meadow') {
    for (let x = 0; x < w; x++) {
      const mistTop = Math.round(70 + Math.sin((x / w) * Math.PI * 4) * 3);
      for (let y = mistTop; y < mistTop + 14; y++) {
        const a = y < mistTop + 5 ? 110 : y < mistTop + 10 ? 150 : 90;
        buf.set(x, y, '#F2E5CF', a);
      }
    }
  }

  // Second rolling far-mid hill range
  const secondRidgeAt = (x: number): number => {
    const rad = (x / w) * Math.PI * 2;
    return Math.round(82 + Math.sin(rad * 2 + 1.9) * 11 + Math.cos(rad * 4) * 4);
  };
  for (let x = 0; x < w; x++) {
    const ry = secondRidgeAt(x);
    for (let y = ry; y < h; y++) {
      buf.set(x, y, y < ry + 2 ? biome.farHill2Rim : biome.farHill2Body);
    }
  }

  // Low-contrast atmospheric woodland clusters on the second ridge (tightly matched to hill haze)
  const secondColors =
    biome.id === 'autumn_orchard'
      ? [
          { stem: '#706144', body: '#7C6648', rim: '#917A58' },
          { stem: '#706144', body: '#82714A', rim: '#97855B' },
        ]
      : biome.id === 'morning_meadow'
        ? [
            { stem: '#617958', body: '#69835E', rim: '#7E9771' },
            { stem: '#617958', body: '#6D8762', rim: '#829B75' },
          ]
        : biome.id === 'country_overcast'
          ? [
              { stem: '#384B3D', body: '#3D5142', rim: '#4E6352' },
              { stem: '#384B3D', body: '#405545', rim: '#516756' },
            ]
          : [
              { stem: '#4F5E3D', body: '#556542', rim: '#687850' },
              { stem: '#4F5E3D', body: '#596A45', rim: '#6C7D53' },
            ];

  const ridge2Trees: ReadonlyArray<{ x: number; type: 'oak' | 'pine'; s: number; ci: number }> =
    biome.id === 'autumn_orchard'
      ? [
          { x: 36, type: 'oak', s: 10, ci: 0 },
          { x: 56, type: 'oak', s: 12, ci: 1 },
          { x: 266, type: 'oak', s: 11, ci: 0 },
          { x: 286, type: 'oak', s: 9, ci: 1 },
          { x: 432, type: 'oak', s: 12, ci: 0 },
        ]
      : [
          { x: 34, type: 'pine', s: 19, ci: 0 },
          { x: 54, type: 'oak', s: 11, ci: 1 },
          { x: 264, type: 'oak', s: 12, ci: 0 },
          { x: 288, type: 'pine', s: 22, ci: 1 },
          { x: 426, type: 'pine', s: 20, ci: 0 },
          { x: 446, type: 'oak', s: 10, ci: 1 },
        ];

  for (const t of ridge2Trees) {
    const gy = secondRidgeAt(t.x) + 3;
    const col = secondColors[t.ci]!;
    if (t.type === 'oak') {
      drawAtmosphericFarOak(buf, t.x, gy, t.s, col);
    } else {
      drawAtmosphericFarConifer(buf, t.x, gy, t.s, 0.92, col);
    }
  }

  return toNearestTex(buf);
}

/**
 * Tileable MID parallax layer (512x150): handcrafted biome pastures, hayricks,
 * orchard groves, dry-stone walls, cider crates, and varied oak/conifer clusters (zero houses).
 */
function buildMidParallaxTexture(biome: BiomeSpec): Texture {
  const w = 512;
  const h = 150;
  const buf = new PixelBuffer(w, h);

  const ridgeAt = (x: number): number => {
    const rad = (x / w) * Math.PI * 2;
    return Math.round(58 + Math.sin(rad * 2 + 0.5) * 10 + Math.cos(rad * 3 - 0.6) * 5);
  };

  for (let x = 0; x < w; x++) {
    const gy = ridgeAt(x);
    for (let y = gy; y < h; y++) {
      const hex = y < gy + 3 ? biome.midHillRim : y < gy + 28 ? biome.midHillBody : biome.midHillLow;
      buf.set(x, y, hex);
    }
  }

  // Biome-specific mid-ground fence OR dry-stone wall
  if (biome.id === 'autumn_orchard') {
    for (let x = 0; x < w; x++) {
      const gy = ridgeAt(x);
      buf.fillRect(x, gy - 6, 1, 7, '#645D54');
      const stoneTop = Math.floor(x / 7) % 2 === 0 ? 0 : 1;
      buf.set(x, gy - 6 + stoneTop, '#9A9182');
      buf.set(x, gy - 5 + stoneTop, '#827A6E');
      if (x % 7 === 0) buf.fillRect(x, gy - 5, 1, 5, '#4A443D');
      if ((x + 3) % 9 === 0) buf.set(x, gy - 2, '#4A443D');
    }
    for (const cx of [144, 158, 396]) {
      const gy = ridgeAt(cx) + 1;
      drawCiderCrate(buf, cx, gy, '#A8744B', '#5F3B24', '#B4493E');
    }
  } else {
    for (let x = 0; x < w; x++) {
      const gy = ridgeAt(x);
      buf.set(x, gy - 6, biome.fenceLight);
      buf.set(x, gy - 5, biome.fenceDark);
      buf.set(x, gy - 3, biome.fenceLight);
      buf.set(x, gy - 2, biome.fenceDark);
    }
    for (let x = 16; x < w; x += 32) {
      const gy = ridgeAt(x);
      buf.fillRect(x - 1, gy - 9, 3, 11, biome.fenceDark);
      buf.fillRect(x, gy - 9, 1, 10, biome.fenceLight);
    }
  }

  // Biome-specific mid-ground landmarks & softer cohesive tree groves
  if (biome.id === 'golden_dusk') {
    drawDistantWindmill(buf, 198, ridgeAt(198) + 2, '#574333', '#B8A280');
    drawSoftOak(buf, 88, ridgeAt(88) + 3, 16, {
      trunk: '#523C2B',
      dark: '#394D2B',
      mid: '#4C6635',
      light: '#647E42',
    });
    drawSoftConifer(buf, 114, ridgeAt(114) + 3, 30, 0.96, {
      trunk: '#433124',
      dark: '#2D4026',
      mid: '#3B5230',
      light: '#4E673B',
    });
    drawSoftOak(buf, 344, ridgeAt(344) + 3, 18, {
      trunk: '#523C2B',
      dark: '#394D2B',
      mid: '#4C6635',
      light: '#647E42',
    });
    drawSoftConifer(buf, 374, ridgeAt(374) + 3, 34, 1.06, {
      trunk: '#433124',
      dark: '#2D4026',
      mid: '#3B5230',
      light: '#4E673B',
    });
    drawSoftOak(buf, 402, ridgeAt(402) + 3, 13, {
      trunk: '#523C2B',
      dark: '#394D2B',
      mid: '#4C6635',
      light: '#647E42',
    });
  } else if (biome.id === 'morning_meadow') {
    drawHayrick(buf, 168, ridgeAt(168) + 3, '#E4C57A', '#C8A254', '#9B7A39');
    drawHayrick(buf, 196, ridgeAt(196) + 4, '#E4C57A', '#C8A254', '#9B7A39');
    drawHayrick(buf, 434, ridgeAt(434) + 3, '#E4C57A', '#C8A254', '#9B7A39');
    drawSoftOak(buf, 78, ridgeAt(78) + 3, 18, {
      trunk: '#634A36',
      dark: '#466233',
      mid: '#5D7F40',
      light: '#779A4F',
    });
    drawSoftOak(buf, 108, ridgeAt(108) + 3, 14, {
      trunk: '#634A36',
      dark: '#466233',
      mid: '#5D7F40',
      light: '#779A4F',
    });
    drawSoftOak(buf, 324, ridgeAt(324) + 3, 19, {
      trunk: '#634A36',
      dark: '#466233',
      mid: '#5D7F40',
      light: '#779A4F',
    });
    drawSoftOak(buf, 358, ridgeAt(358) + 3, 15, {
      trunk: '#634A36',
      dark: '#466233',
      mid: '#5D7F40',
      light: '#779A4F',
    });
  } else if (biome.id === 'autumn_orchard') {
    const orchardPalette = [
      { trunk: '#634935', dark: '#854330', mid: '#A6563B', light: '#C2714A' },
      { trunk: '#634935', dark: '#935B30', mid: '#BA763F', light: '#D49250' },
      { trunk: '#634935', dark: '#927332', mid: '#B69240', light: '#D1B158' },
    ] as const;
    const orchardXs = [62, 102, 224, 264, 304, 352, 444, 482];
    for (let i = 0; i < orchardXs.length; i++) {
      const tx = orchardXs[i]!;
      const col = orchardPalette[i % orchardPalette.length]!;
      drawSoftOak(buf, tx, ridgeAt(tx) + 3, 14 + (i % 3) * 2, col);
    }
  } else if (biome.id === 'country_overcast') {
    drawSoftConifer(buf, 74, ridgeAt(74) + 3, 34, 0.92, {
      trunk: '#3A312A',
      dark: '#273A26',
      mid: '#344D31',
      light: '#44613C',
    });
    drawSoftOak(buf, 104, ridgeAt(104) + 3, 17, {
      trunk: '#44372E',
      dark: '#2B4028',
      mid: '#395433',
      light: '#4B693E',
    });
    drawSoftOak(buf, 224, ridgeAt(224) + 3, 15, {
      trunk: '#44372E',
      dark: '#2B4028',
      mid: '#395433',
      light: '#4B693E',
    });
    drawSoftConifer(buf, 250, ridgeAt(250) + 3, 29, 0.9, {
      trunk: '#3A312A',
      dark: '#273A26',
      mid: '#344D31',
      light: '#44613C',
    });
    drawSoftOak(buf, 344, ridgeAt(344) + 3, 18, {
      trunk: '#44372E',
      dark: '#2B4028',
      mid: '#395433',
      light: '#4B693E',
    });
    drawSoftConifer(buf, 376, ridgeAt(376) + 3, 36, 1.04, {
      trunk: '#3A312A',
      dark: '#273A26',
      mid: '#344D31',
      light: '#44613C',
    });
    drawSoftConifer(buf, 400, ridgeAt(400) + 3, 27, 0.88, {
      trunk: '#3A312A',
      dark: '#273A26',
      mid: '#344D31',
      light: '#44613C',
    });
  }

  return toNearestTex(buf);
}

/**
 * Tileable NEAR parallax layer (512x110): soft-contrast hedgerows, fences, cider crates & knolls
 * scrolling behind the bold #241712-outlined foreground track for true multi-layer depth.
 */
function buildNearParallaxTexture(biome: BiomeSpec): Texture {
  const w = 512;
  const h = 110;
  const buf = new PixelBuffer(w, h);

  const groundAt = (x: number): number => {
    const rad = (x / w) * Math.PI * 2;
    return Math.round(52 + Math.sin(rad * 3 + 1.1) * 6 + Math.cos(rad * 2) * 4);
  };

  // Soft low hedgerow foliage mounds (no black outlines so foreground track & pigs pop!)
  const bushXs = [26, 56, 152, 184, 294, 326, 442, 474];
  for (let i = 0; i < bushXs.length; i++) {
    const bx = bushXs[i]!;
    const gy = groundAt(bx);
    const rx = 16 + (i % 3) * 4;
    const ry = 9 + (i % 2) * 3;
    buf.fillEllipse(bx, gy - 2, rx, ry, biome.nearBushDark);
    buf.fillEllipse(bx - 2, gy - 4, rx - 3, ry - 2, biome.nearBushMid);
    buf.fillEllipse(bx - 4, gy - 6, Math.max(4, rx - 8), Math.max(2, ry - 5), biome.nearBushLight);
  }

  // Continuous soft pasture skirt below hedgerows
  for (let x = 0; x < w; x++) {
    const gy = groundAt(x);
    for (let y = gy; y < h; y++) {
      buf.set(x, y, y < gy + 4 ? biome.nearBushMid : biome.nearBushDark);
    }
  }

  // Near rustic fence / stone wall accents
  if (biome.id === 'autumn_orchard') {
    for (let x = 82; x < 144; x++) {
      const gy = groundAt(x);
      buf.fillRect(x, gy - 8, 1, 9, '#5E564E');
      buf.set(x, gy - 8, '#8C8376');
      if (x % 8 === 0) buf.fillRect(x, gy - 7, 1, 7, '#453F39');
    }
    drawCiderCrate(buf, 232, groundAt(232) + 1, '#9E6B44', '#563520', '#A84439');
    drawCiderCrate(buf, 244, groundAt(244) + 1, '#9E6B44', '#563520', '#CF9636');
    drawCiderCrate(buf, 237, groundAt(237) - 8, '#9E6B44', '#563520', '#B4493E');
  } else {
    // Partial wooden pasture rails in two cozy breaks across the 512px loop
    for (const [sx, ex] of [
      [80, 142],
      [352, 424],
    ] as const) {
      for (let x = sx; x <= ex; x++) {
        const gy = groundAt(x);
        buf.fillRect(x, gy - 9, 1, 2, biome.fenceLight);
        buf.fillRect(x, gy - 5, 1, 2, biome.fenceDark);
      }
      for (let px = sx + 4; px <= ex - 2; px += 22) {
        const gy = groundAt(px);
        buf.fillRect(px - 1, gy - 12, 3, 14, biome.fenceDark);
        buf.fillRect(px, gy - 12, 1, 13, biome.fenceLight);
      }
    }
  }

  // Morning Meadow subtle low mist ribbon tucked along the near pasture
  if (biome.id === 'morning_meadow') {
    for (let x = 0; x < w; x++) {
      const my = groundAt(x) + 4;
      buf.fillRect(x, my, 1, 5, '#EFE2CA', 55);
    }
  }

  return toNearestTex(buf);
}

/** Side-view starting red barn behind the paddock start line (clean shingled roof, zero text!). */
function buildStartBarnTexture(): Texture {
  const w = 136;
  const h = 104;
  const buf = new PixelBuffer(w, h);

  // Main barn red body
  buf.fillRect(10, 44, 114, 58, PALETTE.barnRed);
  for (let x = 16; x < 122; x += 7) {
    buf.drawLine(x, 44, x, 101, PALETTE.barnRedDark);
    buf.drawLine(x + 1, 44, x + 1, 101, PALETTE.barnRedLight);
  }
  buf.fillRect(10, 44, 114, 2, PALETTE.outline);
  buf.fillRect(10, 100, 114, 2, PALETTE.outline);
  buf.fillRect(10, 44, 2, 58, PALETTE.outline);
  buf.fillRect(122, 44, 2, 58, PALETTE.outline);

  // Gambrel sloped cedar shingle roof (zero text!)
  const roof: Array<[number, number]> = [
    [4, 46],
    [22, 16],
    [68, 4],
    [114, 16],
    [132, 46],
  ];
  buf.fillPolygon(roof, PALETTE.roofMid);
  for (let y = 10; y < 45; y += 6) {
    const course = Math.floor(y / 6);
    for (let x = 6; x < 130; x++) {
      if (buf.getAlpha(x, y) > 0) {
        buf.set(x, y, PALETTE.roofDark);
        if (y + 1 < 45 && buf.getAlpha(x, y + 1) > 0) {
          buf.set(x, y + 1, PALETTE.roofLight);
        }
        if ((x + course * 6) % 12 === 0 && y + 3 < 45 && buf.getAlpha(x, y + 3) > 0) {
          buf.fillRect(x, y + 2, 1, 4, PALETTE.roofDark);
        }
      }
    }
  }
  buf.strokePolygon(roof, PALETTE.outline);

  // Classic hayloft window instead of roof text
  buf.fillRect(58, 22, 20, 16, PALETTE.outline);
  buf.fillRect(59, 23, 18, 14, PALETTE.creamDark);
  buf.fillRect(62, 26, 12, 8, PALETTE.outline);
  buf.fillRect(63, 27, 10, 6, PALETTE.woodDeep);
  buf.fillRect(64, 30, 8, 3, PALETTE.hayMid);

  // Checkered farm bunting strip tucked cleanly under the barn eave
  for (let bx = 24; bx < 112; bx += 8) {
    const c = ((bx - 24) / 8) % 2 === 0 ? PALETTE.creamLight : PALETTE.outline;
    buf.fillPolygon(
      [
        [bx, 46],
        [bx + 7, 46],
        [bx + 3, 52],
      ],
      c,
    );
  }

  // Open double-door dark barn archway
  buf.fillRect(42, 58, 52, 44, PALETTE.outline);
  buf.fillRect(44, 60, 48, 42, PALETTE.creamMid);
  buf.fillRect(48, 64, 40, 38, PALETTE.woodDeep);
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

  buf.fillRect(2, 1, 10, 58, PALETTE.outline);
  buf.fillRect(3, 2, 8, 56, PALETTE.woodMid);
  buf.fillRect(3, 2, 2, 56, PALETTE.woodHighlight);
  buf.fillRect(9, 2, 2, 56, PALETTE.woodDeep);

  for (let y = 8; y < 52; y += 12) {
    buf.fillRect(3, y, 8, 5, PALETTE.barnRed);
    buf.fillRect(3, y + 5, 8, 2, PALETTE.creamMid);
  }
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

    buf.fillRect(8, 36, 6, 32, PALETTE.outline);
    buf.fillRect(9, 36, 2, 32, PALETTE.woodLight);
    buf.fillRect(11, 36, 2, 32, PALETTE.woodDark);

    buf.fillRect(2, 2, 18, 36, PALETTE.outline);
    buf.fillRect(3, 3, 16, 34, PALETTE.woodDark);
    buf.fillRect(3, 3, 16, 2, PALETTE.woodLight);
    buf.fillRect(4, 5, 14, 30, PALETTE.woodDeep);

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

  buf.fillRect(4, 16, 8, 96, PALETTE.outline);
  buf.fillRect(5, 17, 3, 94, PALETTE.woodMid);
  buf.fillRect(8, 17, 3, 94, PALETTE.woodDeep);

  buf.fillRect(38, 12, 10, 100, PALETTE.outline);
  buf.fillRect(39, 13, 4, 98, PALETTE.woodHighlight);
  buf.fillRect(43, 13, 4, 98, PALETTE.woodDark);

  buf.fillRect(1, 6, 50, 12, PALETTE.outline);
  buf.fillRect(2, 7, 48, 3, PALETTE.woodHighlight);
  buf.fillRect(2, 10, 48, 5, PALETTE.woodMid);
  buf.fillRect(2, 15, 48, 2, PALETTE.woodDeep);

  buf.fillRect(10, 18, 30, 16, PALETTE.outline);
  for (let py = 0; py < 14; py++) {
    for (let px = 0; px < 28; px++) {
      const cell = (Math.floor(px / 4) + Math.floor(py / 4)) % 2;
      buf.set(11 + px, 19 + py, cell === 0 ? PALETTE.creamLight : PALETTE.outline);
    }
  }
  buf.fillPolygon(
    [
      [48, 7],
      [51, 9],
      [48, 12],
    ],
    PALETTE.barnRed,
  );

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
  buf.fillRect(3, 6, 6, 1, PALETTE.hayDark);
  buf.fillRect(13, 8, 7, 1, PALETTE.hayLight);
  buf.fillRect(4, 11, 8, 1, PALETTE.hayLight);
  buf.fillRect(14, 12, 6, 1, PALETTE.hayDark);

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
  buf.fillRect(3, 4, 15, 11, PALETTE.woodDark);
  buf.fillRect(4, 5, 13, 3, PALETTE.woodLight);
  buf.fillRect(4, 12, 13, 2, PALETTE.woodDeep);
  buf.fillRect(6, 4, 2, 11, PALETTE.ironMid);
  buf.fillRect(13, 4, 2, 11, PALETTE.ironMid);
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
  buf.fillRect(6, 12, 4, 12, PALETTE.outline);
  buf.fillRect(7, 12, 2, 11, PALETTE.woodMid);
  buf.fillRect(1, 2, 14, 12, PALETTE.outline);
  buf.fillRect(2, 3, 12, 10, PALETTE.woodLight);
  buf.fillRect(2, 3, 12, 2, PALETTE.woodHighlight);
  buf.fillRect(2, 11, 12, 2, PALETTE.woodDark);
  buf.fillRect(7, 5, 2, 2, PALETTE.mudDeep);
  buf.fillRect(6, 7, 4, 3, PALETTE.mudDeep);
  buf.set(7, 7, PALETTE.mudLight);
  return toNearestTex(buf);
}

/**
 * Renders the continuous TrackData heightfield into crisp 512px-wide biome-harmonized
 * pixel-art terrain chunks with bold #241712 surface outlines and clean layered soil strata.
 */
function buildTerrainChunks(track: TrackData, biome: BiomeSpec): TerrainChunk[] {
  const CHUNK_W = 512;
  const LEFT_EXTEND_X = -512;
  const RIGHT_EXTEND_X = track.worldEndX + 512;
  const topY = Math.floor(track.minY) - 24;
  const bottomY = Math.ceil(track.maxY) + 380;
  const chunkH = bottomY - topY;
  const chunks: TerrainChunk[] = [];

  const posMod = (n: number, m: number): number => ((n % m) + m) % m;

  const surfaceAtX = (wx: number): SurfaceKind => {
    const idx = Math.max(0, Math.min(track.samples.length - 1, Math.floor(wx / track.sampleStep)));
    return track.samples[idx]!.surface;
  };

  for (let startX = LEFT_EXTEND_X; startX < RIGHT_EXTEND_X; startX += CHUNK_W) {
    const w = Math.min(CHUNK_W, RIGHT_EXTEND_X - startX);
    if (w <= 0) break;
    const buf = new PixelBuffer(w, chunkH);

    // 1) Timber trestle support legs UNDER wood_ramp sections
    for (let lx = 0; lx < w; lx++) {
      const wx = startX + lx;
      if (surfaceAtX(wx) !== 'wood_ramp') continue;
      const m28 = posMod(wx, 28);
      if (m28 <= 3) {
        const gy = Math.round(sampleHeightAt(track.samples, track.sampleStep, wx)) - topY;
        for (let py = gy + 6; py < Math.min(chunkH, gy + 56); py++) {
          const edge = m28 === 0 || m28 === 3;
          buf.set(lx, py, edge ? PALETTE.outline : m28 === 1 ? PALETTE.woodLight : PALETTE.woodDark);
        }
      }
    }

    // 2) Clean layered biome-tinted terrain surface & unified subterranean earth strata
    for (let lx = 0; lx < w; lx++) {
      const wx = startX + lx;
      const surf = surfaceAtX(wx);
      const gy = Math.round(sampleHeightAt(track.samples, track.sampleStep, wx)) - topY;
      const scallop = Math.round(Math.sin(wx * 0.28) * 1.6 + Math.cos(wx * 0.13) * 1.2);
      const strataWave = Math.round(Math.sin(wx * 0.032) * 5 + Math.cos(wx * 0.017) * 3);

      for (let py = Math.max(0, gy - 1); py < chunkH; py++) {
        const depth = py - gy;

        if (depth <= 1) {
          buf.set(lx, py, PALETTE.outline);
          continue;
        }

        let drawnCrust = true;
        if (surf === 'grass') {
          const turfDepth = 8 + scallop;
          if (depth <= 3) {
            buf.set(lx, py, biome.turfBright);
          } else if (depth <= turfDepth) {
            buf.set(lx, py, biome.turfLight);
          } else if (depth <= turfDepth + 2) {
            buf.set(lx, py, biome.turfDark);
          } else if (depth === turfDepth + 3) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'dirt') {
          if (depth <= 4) {
            buf.set(lx, py, PALETTE.mudLight);
          } else if (depth <= 9 + (scallop >> 1)) {
            buf.set(lx, py, biome.soilTop);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'mud') {
          if (depth <= 3) {
            const m26 = posMod(wx, 26);
            const sheen = m26 >= 6 && m26 <= 16;
            buf.set(lx, py, sheen && depth === 2 ? biome.mudSheen : biome.mudTop);
          } else if (depth <= 11 + (scallop >> 1)) {
            const m32 = posMod(wx, 32);
            const ripple = depth === 7 && m32 >= 4 && m32 <= 18;
            buf.set(lx, py, ripple ? biome.soilTop : biome.mudDeep);
          } else if (depth === 12 + (scallop >> 1)) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'wood_ramp') {
          if (depth <= 3) {
            buf.set(lx, py, PALETTE.woodHighlight);
          } else if (depth <= 7) {
            const seam = posMod(wx, 14) === 0;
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
            const localStoneX = posMod(wx, 11);
            const isJoint = localStoneX === 0 || depth === 9;
            if (isJoint) {
              buf.set(lx, py, PALETTE.outline);
            } else if (depth === 2 || (depth === 3 && localStoneX < 8)) {
              buf.set(lx, py, posMod(stoneIdx, 2) === 0 ? PALETTE.ironLight : '#7A8089');
            } else if (depth <= 7) {
              buf.set(lx, py, posMod(stoneIdx, 2) === 0 ? PALETTE.ironMid : '#4D525B');
            } else {
              buf.set(lx, py, PALETTE.ironDark);
            }
          } else {
            drawnCrust = false;
          }
        } else if (surf === 'oil') {
          if (depth <= 5) {
            const m22 = posMod(wx, 22);
            const gloss = m22 >= 4 && m22 <= 13;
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
          if (depth <= 4) {
            const m20 = posMod(wx, 20);
            const ripple = m20 >= 3 && m20 <= 11;
            buf.set(
              lx,
              py,
              depth === 2 && ripple
                ? biome.streamFoam
                : depth <= 3 && ripple
                  ? PALETTE.goggleBlueLight
                  : biome.streamMid,
            );
          } else if (depth <= 10) {
            const m15 = posMod(wx, 15);
            const stone = m15 >= 4 && m15 <= 9 && depth >= 7;
            buf.set(lx, py, stone ? PALETTE.puddleDark : biome.streamDeep);
          } else if (depth === 11) {
            buf.set(lx, py, PALETTE.outline);
          } else {
            drawnCrust = false;
          }
        }

        if (!drawnCrust) {
          const band = depth + strataWave;
          buf.set(
            lx,
            py,
            band < 34
              ? biome.soilTop
              : band < 78
                ? biome.soilMid
                : band < 155
                  ? biome.soilDeep
                  : biome.soilAbyss,
          );
        }
      }
    }

    // 3) Chunky subterranean stone clusters & biome-matched grass tufts / autumn leaves
    let cursor = 14;
    let stoneIndex = Math.abs(Math.floor(startX / 37)) + 1;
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
        buf.fillRect(cursor + 1, rockY + 1, rw - 2, rh - 2, biome.soilMid);
        buf.fillRect(cursor + 1, rockY + 1, Math.max(2, rw - 4), 1, PALETTE.woodLight);
      }

      if (surf === 'grass' && gy > 5 && stoneIndex % 2 === 0) {
        buf.set(cursor, gy - 2, biome.turfBright);
        buf.set(cursor + 1, gy - 3, biome.turfBright);
        buf.set(cursor + 2, gy - 2, biome.turfLight);
        if (biome.id === 'autumn_orchard' && stoneIndex % 4 === 0) {
          buf.set(cursor + 4, gy - 1, '#C96D34');
        } else if (biome.id === 'morning_meadow' && stoneIndex % 4 === 0) {
          buf.set(cursor + 1, gy - 4, PALETTE.flowerCream);
        }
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

    const postXs = [8, Math.floor(w / 2) - 4, w - 16];
    for (const px of postXs) {
      buf.fillRect(px, roofPeak + beamH - 2, 8, clearance + 4, PALETTE.outline);
      buf.fillRect(px + 1, roofPeak + beamH - 1, 3, clearance + 2, PALETTE.woodDark);
      buf.fillRect(px + 4, roofPeak + beamH - 1, 3, clearance + 2, PALETTE.woodDeep);
    }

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

    const beamTop = roofPeak + 2;
    buf.fillRect(2, beamTop, w - 4, beamH, PALETTE.outline);
    buf.fillRect(4, beamTop + 2, w - 8, 3, PALETTE.woodHighlight);
    buf.fillRect(4, beamTop + 5, w - 8, beamH - 10, PALETTE.woodMid);
    buf.fillRect(4, beamTop + beamH - 5, w - 8, 3, PALETTE.woodDeep);
    for (let sy = beamTop + 3; sy < beamTop + beamH - 4; sy += 5) {
      buf.fillRect(5, sy, 8, 3, PALETTE.bootYellow);
    }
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
  buf.drawLine(14, 14, 4, h - 1, PALETTE.outline, 4);
  buf.drawLine(21, 14, 31, h - 1, PALETTE.outline, 4);
  buf.drawLine(14, 14, 4, h - 1, PALETTE.woodMid, 2);
  buf.drawLine(21, 14, 31, h - 1, PALETTE.woodDark, 2);
  for (const by of [28, 46, 66]) {
    const spread = Math.round(((by - 14) / (h - 14)) * 10);
    buf.fillRect(14 - spread, by, 8 + spread * 2, 4, PALETTE.outline);
    buf.fillRect(15 - spread, by + 1, 6 + spread * 2, 2, PALETTE.woodLight);
  }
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
  buf.fillRect(c - 1, 2, 3, c - 2, PALETTE.woodDark);
  buf.fillRect(c + 2, 4, 8, 22, PALETTE.creamLight);
  buf.fillRect(c + 3, 5, 6, 20, PALETTE.creamMid);
  buf.fillRect(c - 1, c, 3, c - 2, PALETTE.woodDark);
  buf.fillRect(c - 10, c + 8, 8, 22, PALETTE.creamLight);
  buf.fillRect(c - 9, c + 9, 6, 20, PALETTE.creamMid);
  buf.fillRect(2, c - 1, c - 2, 3, PALETTE.woodDark);
  buf.fillRect(4, c - 10, 22, 8, PALETTE.creamLight);
  buf.fillRect(5, c - 9, 20, 6, PALETTE.creamMid);
  buf.fillRect(c, c - 1, c - 2, 3, PALETTE.woodDark);
  buf.fillRect(c + 8, c + 2, 22, 8, PALETTE.creamLight);
  buf.fillRect(c + 9, c + 3, 20, 6, PALETTE.creamMid);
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

/** Sturdy rustic split-rail wooden paddock fence + hay bales & trough extending left of start barn. */
function buildStartPaddockFenceTexture(): Texture {
  const w = 480;
  const h = 44;
  const buf = new PixelBuffer(w, h);

  // Two continuous weathered wooden horizontal rails
  buf.fillRect(0, 16, w, 5, PALETTE.outline);
  buf.fillRect(0, 17, w, 3, PALETTE.woodMid);
  buf.fillRect(0, 17, w, 1, PALETTE.woodHighlight);

  buf.fillRect(0, 28, w, 5, PALETTE.outline);
  buf.fillRect(0, 29, w, 3, PALETTE.woodDark);
  buf.fillRect(0, 29, w, 1, PALETTE.woodLight);

  // Sturdy vertical fence posts every 44px with iron nails
  for (let px = 12; px < w - 8; px += 44) {
    buf.fillRect(px, 10, 7, 34, PALETTE.outline);
    buf.fillRect(px + 1, 11, 3, 32, PALETTE.woodLight);
    buf.fillRect(px + 4, 11, 2, 32, PALETTE.woodDeep);
    buf.set(px + 2, 11, PALETTE.woodHighlight);
    buf.set(px + 3, 18, PALETTE.ironLight);
    buf.set(px + 3, 30, PALETTE.ironLight);
  }

  // Cozy stacked barnyard hay bales & wooden trough tucked along the left apron
  for (const bx of [118, 144, 312]) {
    buf.fillRect(bx, 26, 22, 16, PALETTE.outline);
    buf.fillRect(bx + 1, 27, 20, 14, PALETTE.hayMid);
    buf.fillRect(bx + 1, 27, 20, 3, PALETTE.hayLight);
    buf.fillRect(bx + 1, 38, 20, 3, PALETTE.hayDark);
    buf.fillRect(bx + 6, 27, 2, 14, PALETTE.woodDark);
    buf.fillRect(bx + 14, 27, 2, 14, PALETTE.woodDark);
  }
  // Wooden water trough near barn apron
  buf.fillRect(216, 30, 32, 12, PALETTE.outline);
  buf.fillRect(217, 31, 30, 10, PALETTE.woodMid);
  buf.fillRect(218, 31, 28, 3, PALETTE.goggleBlue);
  buf.fillRect(220, 31, 12, 1, PALETTE.goggleBlueLight);
  buf.fillRect(217, 38, 30, 3, PALETTE.woodDeep);

  return toNearestTex(buf);
}

export function createRaceEnvironmentArt(track: TrackData): RaceEnvironmentArt {
  const biomeId = selectFarmBiome(track.seed);
  const biome = BIOME_SPECS[biomeId];

  return {
    biome: biomeId,
    sky: buildBiomeSkyTexture(biome),
    farHills: buildFarParallaxTexture(biome),
    midHills: buildMidParallaxTexture(biome),
    nearHills: buildNearParallaxTexture(biome),
    clouds: buildBiomeClouds(biome),
    startBarn: buildStartBarnTexture(),
    startPaddockFence: buildStartPaddockFenceTexture(),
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
    terrainChunks: buildTerrainChunks(track, biome),
  };
}
