import type { ChaosMode } from './loadouts.ts';
import { SeededRNG } from './prng.ts';

export type TerrainZoneKind =
  | 'start_barn'
  | 'rolling_hills'
  | 'mud_pit'
  | 'jump_ramp'
  | 'cobble_hay'
  | 'oil_slope'
  | 'overpass'
  | 'wind'
  | 'stream'
  | 'finish_arch';

export type SurfaceKind = 'dirt' | 'grass' | 'mud' | 'wood_ramp' | 'cobble' | 'oil' | 'stream';

export interface TrackSample {
  readonly x: number;
  readonly y: number;
  readonly surface: SurfaceKind;
  readonly slopeRad: number;
}

export interface TerrainZone {
  readonly kind: TerrainZoneKind;
  readonly startX: number;
  readonly endX: number;
  /** Optional launch lip X for jump ramps */
  readonly lipX?: number;
  /** Optional prop X (oil barrel, windmill tower, etc.) */
  readonly propX?: number;
}

export interface HayBaleSpawn {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface WoodBumpSpawn {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Low overhead wooden barn roof / timber beams blocking high-flying pigs. */
export interface OverpassSpawn {
  readonly id: number;
  readonly startX: number;
  readonly endX: number;
  /** World Y of the bottom underside edge of the overhead roof beams */
  readonly bottomY: number;
  /** Vertical thickness of the wooden roof beam structure */
  readonly height: number;
  readonly groundY: number;
}

/** Farm windmill headwind zone pushing airborne pigs & gliders backward. */
export interface WindZoneSpawn {
  readonly id: number;
  readonly startX: number;
  readonly endX: number;
  readonly windmillX: number;
  readonly groundY: number;
  readonly strength: number;
}

export interface TrackData {
  readonly seed: number;
  readonly chaosMode: ChaosMode;
  readonly sampleStep: number;
  readonly startX: number;
  readonly gateX: number;
  readonly finishX: number;
  readonly worldEndX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly samples: readonly TrackSample[];
  readonly zones: readonly TerrainZone[];
  readonly hayBales: readonly HayBaleSpawn[];
  readonly woodBumps: readonly WoodBumpSpawn[];
  readonly overpasses: readonly OverpassSpawn[];
  readonly windZones: readonly WindZoneSpawn[];
  /** Shuffled start slot order for fair grid starts across seeds */
  readonly gridOrder: readonly number[];
}

export function getZoneShortLabel(kind: TerrainZoneKind): string | null {
  switch (kind) {
    case 'rolling_hills':
      return 'HILL';
    case 'mud_pit':
      return 'MUD';
    case 'jump_ramp':
      return 'RAMP';
    case 'cobble_hay':
      return 'HAY';
    case 'oil_slope':
      return 'OIL';
    case 'overpass':
      return 'LOW';
    case 'wind':
      return 'WIND';
    case 'stream':
      return 'STREAM';
    default:
      return null;
  }
}

const SAMPLE_STEP = 20;
const BASE_Y = 204;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Generates a continuous, smooth, anti-snag side-scrolling race track (~4900–5400 world units)
 * from a numeric seed with exactly 10 ordered middle terrain segments drawn from all 8 physical
 * terrain zone types (Hills, Mud, Ramp, Hay, Oil, Overpass, Wind, Stream).
 */
export function generateTrack(
  seed: number,
  chaosMode: ChaosMode = 'normal',
  forcedModules?: readonly TerrainZoneKind[],
): TrackData {
  const rng = new SeededRNG(seed);

  const zones: TerrainZone[] = [];
  const rawY: number[] = [];
  const rawSurface: SurfaceKind[] = [];
  const hayBales: HayBaleSpawn[] = [];
  const woodBumps: WoodBumpSpawn[] = [];
  const overpasses: OverpassSpawn[] = [];
  const windZones: WindZoneSpawn[] = [];

  let cursorX = 0;
  let currentY = BASE_Y;
  let nextHayId = 1;
  let nextOverpassId = 1;
  let nextWindId = 1;

  const pushSegment = (
    length: number,
    fn: (u: number, localX: number) => { dy: number; surface: SurfaceKind },
    zoneKind: TerrainZoneKind,
    extras?: { lipRelX?: number; propRelX?: number },
  ): { startX: number; endX: number; startY: number; endY: number } => {
    const segStartX = cursorX;
    const startY = currentY;
    const steps = Math.max(2, Math.round(length / SAMPLE_STEP));
    const actualLength = steps * SAMPLE_STEP;

    const startIdx = rawY.length === 0 ? 0 : 1;
    for (let i = startIdx; i <= steps; i++) {
      const u = i / steps;
      const localX = i * SAMPLE_STEP;
      const res = fn(u, localX);
      rawY.push(startY + res.dy);
      rawSurface.push(res.surface);
    }

    currentY = rawY[rawY.length - 1] ?? startY;
    cursorX = segStartX + actualLength;

    const zone: TerrainZone = {
      kind: zoneKind,
      startX: segStartX,
      endX: cursorX,
      ...(extras?.lipRelX !== undefined ? { lipX: segStartX + extras.lipRelX } : {}),
      ...(extras?.propRelX !== undefined ? { propX: segStartX + extras.propRelX } : {}),
    };
    zones.push(zone);
    return { startX: segStartX, endX: cursorX, startY, endY: currentY };
  };

  // 1) Starting Barn Gate — flat dirt runway (x: 0..380)
  pushSegment(
    380,
    () => ({ dy: 0, surface: 'dirt' }),
    'start_barn',
  );

  // Build 10 middle terrain segments (NORMAL/WILD) or 15 segments (HYPER = 1.5x track length)
  // drawn from all 8 physical zone archetypes so every track challenges every build!
  const allMiddleTypes: readonly TerrainZoneKind[] = [
    'rolling_hills',
    'mud_pit',
    'jump_ramp',
    'cobble_hay',
    'oil_slope',
    'overpass',
    'wind',
    'stream',
  ];

  const targetSegmentCount = chaosMode === 'hyper' ? 15 : 10;
  let middleOrder: TerrainZoneKind[];
  if (forcedModules && forcedModules.length > 0) {
    middleOrder = [...forcedModules].slice(0, targetSegmentCount);
    while (middleOrder.length < targetSegmentCount) {
      middleOrder.push(allMiddleTypes[rng.int(0, allMiddleTypes.length - 1)]!);
    }
  } else {
    const picked: TerrainZoneKind[] = [...allMiddleTypes];
    while (picked.length < targetSegmentCount) {
      picked.push(allMiddleTypes[rng.int(0, allMiddleTypes.length - 1)]!);
    }
    middleOrder = rng.shuffle(picked);
  }

  // Avoid placing two identical zones back-to-back for lively pacing
  for (let i = 1; i < middleOrder.length; i++) {
    if (middleOrder[i] === middleOrder[i - 1]) {
      const swapIdx = (i + 2) % middleOrder.length;
      const tmp = middleOrder[i]!;
      middleOrder[i] = middleOrder[swapIdx]!;
      middleOrder[swapIdx] = tmp;
    }
  }

  for (const mod of middleOrder) {
    // Gently pull elevation back toward neutral horizon so courses never drift off-bounds
    const altitudeCorrection = (BASE_Y - currentY) * 0.28;

    if (mod === 'rolling_hills') {
      const len = rng.int(22, 27) * SAMPLE_STEP; // 440..540
      const amp1 = rng.range(24, 36);
      const amp2 = rng.range(16, 28);
      const netDrop = Math.max(-26, Math.min(26, altitudeCorrection + rng.range(-16, 16)));
      pushSegment(
        len,
        (u) => {
          const envelope = Math.sin(u * Math.PI);
          const wave =
            -Math.sin(u * Math.PI * 2) * amp1 * 0.72 +
            Math.sin(u * Math.PI * 3) * amp2 * 0.35 * envelope;
          const trend = smoothstep(u) * netDrop;
          return { dy: wave + trend, surface: 'grass' };
        },
        'rolling_hills',
      );
    } else if (mod === 'mud_pit') {
      const len = rng.int(19, 23) * SAMPLE_STEP; // 380..460
      const depth = rng.range(15, 21);
      pushSegment(
        len,
        (u) => {
          let dy = 0;
          let surface: SurfaceKind = 'grass';
          if (u < 0.16) {
            dy = smoothstep(u / 0.16) * depth;
            surface = u > 0.08 ? 'mud' : 'dirt';
          } else if (u < 0.84) {
            const pitU = (u - 0.16) / 0.68;
            dy = depth + Math.sin(pitU * Math.PI * 3) * 2.4;
            surface = 'mud';
          } else {
            dy = (1 - smoothstep((u - 0.84) / 0.16)) * depth;
            surface = u < 0.92 ? 'mud' : 'dirt';
          }
          return { dy, surface };
        },
        'mud_pit',
      );
    } else if (mod === 'jump_ramp') {
      const len = rng.int(21, 25) * SAMPLE_STEP; // 420..500
      const rampHeight = rng.range(34, 44);
      const basinDepth = rng.range(14, 20);
      const lipU = 0.42;
      const lipRelX = Math.round(len * lipU);

      pushSegment(
        len,
        (u) => {
          if (u < 0.12) {
            return { dy: 0, surface: 'dirt' };
          }
          if (u <= lipU) {
            const ru = (u - 0.12) / (lipU - 0.12);
            const curve = ru * ru * 0.45 + smoothstep(ru) * 0.55;
            return { dy: -curve * rampHeight, surface: 'wood_ramp' };
          }
          if (u < 0.56) {
            const du = (u - lipU) / (0.56 - lipU);
            const dy = -rampHeight + smoothstep(du) * (rampHeight + basinDepth);
            return { dy, surface: du < 0.35 ? 'dirt' : 'grass' };
          }
          if (u < 0.78) {
            return { dy: basinDepth, surface: 'dirt' };
          }
          const eu = (u - 0.78) / 0.22;
          return { dy: basinDepth * (1 - smoothstep(eu)), surface: 'grass' };
        },
        'jump_ramp',
        { lipRelX },
      );
    } else if (mod === 'cobble_hay') {
      const len = rng.int(22, 25) * SAMPLE_STEP; // 440..500
      const netSlope = Math.max(-10, Math.min(10, altitudeCorrection * 0.4));
      const seg = pushSegment(
        len,
        (u) => {
          const env = smoothstep(Math.min(1, u / 0.14)) * smoothstep(Math.min(1, (1 - u) / 0.14));
          const bumps = Math.sin(u * Math.PI * 8) * 2.8 * env;
          const surface: SurfaceKind = u > 0.08 && u < 0.92 ? 'cobble' : 'dirt';
          return { dy: smoothstep(u) * netSlope + bumps, surface };
        },
        'cobble_hay',
      );

      // Anti-gridlock spacing: 2–3 bales in NORMAL, 3–4 in WILD/HYPER with clean gaps so bales scatter cleanly
      const baleCount = chaosMode === 'wild' || chaosMode === 'hyper' ? rng.int(3, 4) : rng.int(2, 3);
      for (let b = 0; b < baleCount; b++) {
        const frac =
          baleCount === 1
            ? 0.5
            : 0.22 + (b / (baleCount - 1)) * 0.54 + rng.range(-0.02, 0.02);
        const bx = Math.round(seg.startX + len * Math.max(0.18, Math.min(0.82, frac)));
        const sampleIdx = Math.max(0, Math.min(rawY.length - 1, Math.round(bx / SAMPLE_STEP)));
        const groundY = rawY[sampleIdx] ?? currentY;
        hayBales.push({
          id: nextHayId++,
          x: bx,
          y: groundY - 10,
          width: 21,
          height: 15,
        });
      }

      const bumpCount = rng.int(1, 2);
      for (let k = 0; k < bumpCount; k++) {
        const bx = Math.round(seg.startX + len * (k === 0 ? 0.36 : 0.68));
        const sampleIdx = Math.max(0, Math.min(rawY.length - 1, Math.round(bx / SAMPLE_STEP)));
        const groundY = rawY[sampleIdx] ?? currentY;
        woodBumps.push({
          x: bx,
          y: groundY - 2,
          width: 22,
          height: 5,
        });
      }
    } else if (mod === 'oil_slope') {
      const len = rng.int(22, 26) * SAMPLE_STEP; // 440..520
      const preRise = currentY > BASE_Y - 15 ? rng.range(24, 34) : rng.range(10, 16);
      const drop = rng.range(60, 76);
      const barrelRelX = Math.round(len * 0.23);

      pushSegment(
        len,
        (u) => {
          if (u < 0.22) {
            const ru = u / 0.22;
            return { dy: -smoothstep(ru) * preRise, surface: ru > 0.78 ? 'oil' : 'dirt' };
          }
          if (u < 0.84) {
            const su = (u - 0.22) / 0.62;
            return { dy: -preRise + smoothstep(su) * drop, surface: 'oil' };
          }
          const endDy = -preRise + drop;
          return { dy: endDy, surface: u < 0.92 ? 'oil' : 'dirt' };
        },
        'oil_slope',
        { propRelX: barrelRelX },
      );
    } else if (mod === 'overpass') {
      // NEW ZONE: Low Barn Roof / Timber Beams suspended at mid-altitude.
      // Ground & Flap pigs speed underneath; high-flying Spring/Glider/Balloon bonk beams!
      const len = rng.int(19, 23) * SAMPLE_STEP; // 380..460
      const seg = pushSegment(
        len,
        (u) => ({
          dy: 0,
          surface: u > 0.1 && u < 0.9 ? 'dirt' : 'grass',
        }),
        'overpass',
      );
      const roofStartX = seg.startX + 46;
      const roofEndX = seg.endX - 46;
      const roofHeight = 20;
      const clearance = 33; // Ground pigs (16–20px) & low Flap pass cleanly; jumpers/gliders bonk!
      overpasses.push({
        id: nextOverpassId++,
        startX: roofStartX,
        endX: roofEndX,
        bottomY: seg.startY - clearance,
        height: roofHeight,
        groundY: seg.startY,
      });
    } else if (mod === 'wind') {
      // NEW ZONE: Farm Windmill Headwind — upper-air gusts blow airborne flyers & gliders back!
      const len = rng.int(20, 24) * SAMPLE_STEP; // 400..480
      const netSlope = Math.max(-14, Math.min(14, altitudeCorrection * 0.45));
      const millRelX = Math.round(len * 0.78);
      const seg = pushSegment(
        len,
        (u) => ({
          dy: smoothstep(u) * netSlope + Math.sin(u * Math.PI * 2) * 5,
          surface: 'grass',
        }),
        'wind',
        { propRelX: millRelX },
      );
      windZones.push({
        id: nextWindId++,
        startX: seg.startX + 20,
        endX: seg.endX - 20,
        windmillX: seg.startX + millRelX,
        groundY: seg.endY,
        strength: chaosMode === 'hyper' ? 1.2 : chaosMode === 'wild' ? 1.25 : 1.0,
      });
    } else if (mod === 'stream') {
      // NEW ZONE: Shallow Creek — extinguishes Flame, slows heavy Roll, forces Burrow up, boosts Skis/Flap!
      const len = rng.int(19, 23) * SAMPLE_STEP; // 380..460
      const depth = rng.range(12, 16);
      pushSegment(
        len,
        (u) => {
          let dy = 0;
          let surface: SurfaceKind = 'grass';
          if (u < 0.18) {
            dy = smoothstep(u / 0.18) * depth;
            surface = u > 0.1 ? 'stream' : 'dirt';
          } else if (u < 0.82) {
            const su = (u - 0.18) / 0.64;
            dy = depth + Math.sin(su * Math.PI * 2) * 1.5;
            surface = 'stream';
          } else {
            dy = (1 - smoothstep((u - 0.82) / 0.18)) * depth;
            surface = u < 0.9 ? 'stream' : 'dirt';
          }
          return { dy, surface };
        },
        'stream',
      );
    }
  }

  // Final Finish Straight & Arch
  const finishStraightLen = 520;
  const finishStartX = cursorX;
  const finishX = finishStartX + 200;
  pushSegment(
    finishStraightLen,
    () => ({ dy: 0, surface: 'dirt' }),
    'finish_arch',
  );

  // Light 3-tap smoothing pass over interior samples (preserving jump ramp launch lips & flat overpasses)
  const rampLips = zones
    .filter((z) => z.kind === 'jump_ramp' && z.lipX !== undefined)
    .map((z) => z.lipX!);

  const smoothedY = [...rawY];
  for (let i = 1; i < rawY.length - 1; i++) {
    const x = i * SAMPLE_STEP;
    const nearLip = rampLips.some((lx) => Math.abs(x - lx) <= SAMPLE_STEP * 2);
    if (nearLip) continue;
    smoothedY[i] = rawY[i - 1]! * 0.2 + rawY[i]! * 0.6 + rawY[i + 1]! * 0.2;
  }

  // Assemble final TrackSamples with exact slope angles
  let minY = Infinity;
  let maxY = -Infinity;
  const samples: TrackSample[] = [];
  for (let i = 0; i < smoothedY.length; i++) {
    const y = smoothedY[i]!;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    const prevY = smoothedY[Math.max(0, i - 1)]!;
    const nextY = smoothedY[Math.min(smoothedY.length - 1, i + 1)]!;
    const dx = i === 0 || i === smoothedY.length - 1 ? SAMPLE_STEP : SAMPLE_STEP * 2;
    const slopeRad = Math.atan2(nextY - prevY, dx);
    samples.push({
      x: i * SAMPLE_STEP,
      y,
      surface: rawSurface[i] ?? 'dirt',
      slopeRad,
    });
  }

  // Re-seat hay bales, bumps, overpasses, and windmills cleanly onto the smoothed heightfield
  const seatedHayBales: HayBaleSpawn[] = hayBales.map((b) => {
    const gy = sampleHeightAt(samples, SAMPLE_STEP, b.x);
    return { ...b, y: gy - b.height * 0.5 - 2 };
  });
  const seatedWoodBumps: WoodBumpSpawn[] = woodBumps.map((b) => {
    const gy = sampleHeightAt(samples, SAMPLE_STEP, b.x);
    return { ...b, y: gy - 1 };
  });
  const seatedOverpasses: OverpassSpawn[] = overpasses.map((op) => {
    const midX = (op.startX + op.endX) * 0.5;
    const gy = sampleHeightAt(samples, SAMPLE_STEP, midX);
    return { ...op, groundY: gy, bottomY: gy - 33 };
  });
  const seatedWindZones: WindZoneSpawn[] = windZones.map((wz) => {
    const gy = sampleHeightAt(samples, SAMPLE_STEP, wz.windmillX);
    return { ...wz, groundY: gy };
  });

  const gridOrder = rng.shuffle([0, 1, 2, 3]);

  return {
    seed,
    chaosMode,
    sampleStep: SAMPLE_STEP,
    startX: 165,
    gateX: 248,
    finishX,
    worldEndX: cursorX,
    minY,
    maxY,
    samples,
    zones,
    hayBales: seatedHayBales,
    woodBumps: seatedWoodBumps,
    overpasses: seatedOverpasses,
    windZones: seatedWindZones,
    gridOrder,
  };
}

export function sampleHeightAt(
  samples: readonly TrackSample[],
  sampleStep: number,
  x: number,
): number {
  if (samples.length === 0) return BASE_Y;
  const exactIdx = x / sampleStep;
  const i0 = Math.max(0, Math.min(samples.length - 1, Math.floor(exactIdx)));
  const i1 = Math.max(0, Math.min(samples.length - 1, i0 + 1));
  const frac = Math.max(0, Math.min(1, exactIdx - i0));
  const y0 = samples[i0]!.y;
  const y1 = samples[i1]!.y;
  return y0 + (y1 - y0) * frac;
}

export function sampleSurfaceAt(track: TrackData, x: number): TrackSample {
  const idx = Math.max(
    0,
    Math.min(track.samples.length - 1, Math.round(x / track.sampleStep)),
  );
  return track.samples[idx]!;
}
