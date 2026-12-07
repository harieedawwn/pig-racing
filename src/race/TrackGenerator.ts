import type { ChaosMode } from './loadouts.ts';
import { SeededRNG } from './prng.ts';

export type TerrainZoneKind =
  | 'start_barn'
  | 'rolling_hills'
  | 'mud_pit'
  | 'jump_ramp'
  | 'cobble_hay'
  | 'oil_slope'
  | 'finish_arch';

export type SurfaceKind = 'dirt' | 'grass' | 'mud' | 'wood_ramp' | 'cobble' | 'oil';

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
  /** Optional oil barrel X for oil slopes */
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
  /** Shuffled start slot order for fair grid starts across seeds */
  readonly gridOrder: readonly number[];
}

const SAMPLE_STEP = 20;
const BASE_Y = 204;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Generates a continuous, smooth, anti-snag side-scrolling race track (~5200 world units)
 * from a numeric seed. Every track includes all 7 physical zone types in a shuffled
 * order with varied hills, mud pits, timber jump ramps, hay/cobble stretches, and oil slopes.
 */
export function generateTrack(seed: number, chaosMode: ChaosMode = 'std'): TrackData {
  const rng = new SeededRNG(seed);

  const zones: TerrainZone[] = [];
  const rawY: number[] = [];
  const rawSurface: SurfaceKind[] = [];
  const hayBales: HayBaleSpawn[] = [];
  const woodBumps: WoodBumpSpawn[] = [];

  let cursorX = 0;
  let currentY = BASE_Y;
  let nextHayId = 1;

  const pushSegment = (
    length: number,
    fn: (u: number, localX: number) => { dy: number; surface: SurfaceKind },
    zoneKind: TerrainZoneKind,
    extras?: { lipRelX?: number; propRelX?: number },
  ): { startX: number; endX: number; endY: number } => {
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
    return { startX: segStartX, endX: cursorX, endY: currentY };
  };

  // 1) Starting Barn Gate — flat dirt runway (x: 0..380)
  pushSegment(
    380,
    () => ({ dy: 0, surface: 'dirt' }),
    'start_barn',
  );

  // Build a balanced shuffled middle sequence (~4700 units) guaranteeing all terrain zones
  // and allowing seed-driven variety in hill/mud/ramp/oil dominance.
  const baseModules: TerrainZoneKind[] = [
    'rolling_hills',
    'mud_pit',
    'jump_ramp',
    'cobble_hay',
    'oil_slope',
    'rolling_hills',
    'mud_pit',
    'jump_ramp',
    'cobble_hay',
  ];

  // Add a 10th bonus module picked by seed so some tracks favor hill climbers,
  // some favor downhills/rollers, and some favor jumpers/rockets!
  const bonusPool: readonly TerrainZoneKind[] = [
    'rolling_hills',
    'oil_slope',
    'mud_pit',
    'jump_ramp',
    'cobble_hay',
  ];
  const bonusKind = bonusPool[rng.int(0, bonusPool.length - 1)]!;
  const middleOrder = rng.shuffle([...baseModules, bonusKind]);

  // Avoid two identical zones right next to each other for great pacing
  for (let i = 1; i < middleOrder.length; i++) {
    if (middleOrder[i] === middleOrder[i - 1]) {
      const swapIdx = (i + 2) % middleOrder.length;
      const tmp = middleOrder[i]!;
      middleOrder[i] = middleOrder[swapIdx]!;
      middleOrder[swapIdx] = tmp;
    }
  }

  for (const mod of middleOrder) {
    // Softly bias elevation toward neutral altitude so track never drifts wildly off-range
    const altitudeCorrection = (BASE_Y - currentY) * 0.25;

    if (mod === 'rolling_hills') {
      const len = rng.int(24, 30) * SAMPLE_STEP; // 480..600 units
      const amp1 = rng.range(24, 38);
      const amp2 = rng.range(18, 30);
      const netDrop = Math.max(-28, Math.min(28, altitudeCorrection + rng.range(-18, 18)));
      pushSegment(
        len,
        (u) => {
          // Smooth double rolling hills with gentle start/end derivatives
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
      const len = rng.int(19, 24) * SAMPLE_STEP; // 380..480 units
      const depth = rng.range(16, 22);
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
            dy = depth + Math.sin(pitU * Math.PI * 3) * 2.5;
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
      const len = rng.int(22, 26) * SAMPLE_STEP; // 440..520 units
      const rampHeight = rng.range(34, 46);
      const basinDepth = rng.range(14, 22);
      const lipU = 0.42;
      const lipRelX = Math.round(len * lipU);

      pushSegment(
        len,
        (u) => {
          if (u < 0.12) {
            // Flat dirt run-up
            return { dy: 0, surface: 'dirt' };
          }
          if (u <= lipU) {
            // Smooth upward-curving wooden timber ramp!
            const ru = (u - 0.12) / (lipU - 0.12);
            const curve = ru * ru * 0.45 + smoothstep(ru) * 0.55;
            return { dy: -curve * rampHeight, surface: 'wood_ramp' };
          }
          if (u < 0.56) {
            // Smooth steep back face dropping into landing trough (never a snag cliff)
            const du = (u - lipU) / (0.56 - lipU);
            const dy = -rampHeight + smoothstep(du) * (rampHeight + basinDepth);
            return { dy, surface: du < 0.35 ? 'dirt' : 'grass' };
          }
          if (u < 0.78) {
            // Smooth landing basin
            return { dy: basinDepth, surface: 'dirt' };
          }
          // Gentle exit rise back to track elevation
          const eu = (u - 0.78) / 0.22;
          return { dy: basinDepth * (1 - smoothstep(eu)), surface: 'grass' };
        },
        'jump_ramp',
        { lipRelX },
      );
    } else if (mod === 'cobble_hay') {
      const len = rng.int(22, 26) * SAMPLE_STEP; // 440..520 units
      const netSlope = Math.max(-18, Math.min(18, altitudeCorrection * 0.6));
      const seg = pushSegment(
        len,
        (u) => {
          const env = smoothstep(Math.min(1, u / 0.12)) * smoothstep(Math.min(1, (1 - u) / 0.12));
          const bumps = Math.sin(u * Math.PI * 10) * 3.5 * env;
          const surface: SurfaceKind = u > 0.08 && u < 0.92 ? 'cobble' : 'dirt';
          return { dy: smoothstep(u) * netSlope + bumps, surface };
        },
        'cobble_hay',
      );

      // Spawn loose pushable hay bales along the cobble stretch (extra dense in WILD chaos mode!)
      const baleCount = chaosMode === 'wild' ? rng.int(5, 6) : rng.int(3, 4);
      for (let b = 0; b < baleCount; b++) {
        const frac = 0.18 + (b / Math.max(1, baleCount - 1)) * 0.64 + rng.range(-0.025, 0.025);
        const bx = Math.round(seg.startX + len * Math.max(0.14, Math.min(0.86, frac)));
        const sampleIdx = Math.max(0, Math.min(rawY.length - 1, Math.round(bx / SAMPLE_STEP)));
        const groundY = rawY[sampleIdx] ?? currentY;
        hayBales.push({
          id: nextHayId++,
          x: bx,
          y: groundY - 11,
          width: 22,
          height: 16,
        });
      }

      // Add 1–2 low wooden speed-bump sleepers
      const bumpCount = rng.int(1, 2);
      for (let k = 0; k < bumpCount; k++) {
        const bx = Math.round(seg.startX + len * (k === 0 ? 0.34 : 0.66));
        const sampleIdx = Math.max(0, Math.min(rawY.length - 1, Math.round(bx / SAMPLE_STEP)));
        const groundY = rawY[sampleIdx] ?? currentY;
        woodBumps.push({
          x: bx,
          y: groundY - 2,
          width: 24,
          height: 6,
        });
      }
    } else if (mod === 'oil_slope') {
      // Slick Oil / Wet Clay Downhill — climb gently to top lip, then long ultra-low-friction slide!
      const len = rng.int(23, 27) * SAMPLE_STEP; // 460..540 units
      const preRise = currentY > BASE_Y - 15 ? rng.range(26, 38) : rng.range(10, 18);
      const drop = rng.range(64, 82);
      const barrelRelX = Math.round(len * 0.23);

      pushSegment(
        len,
        (u) => {
          if (u < 0.22) {
            // Smooth lead-in rise to oil crest
            const ru = u / 0.22;
            return { dy: -smoothstep(ru) * preRise, surface: ru > 0.78 ? 'oil' : 'dirt' };
          }
          if (u < 0.84) {
            // Long sleek glossy oil downhill slope!
            const su = (u - 0.22) / 0.62;
            return { dy: -preRise + smoothstep(su) * drop, surface: 'oil' };
          }
          // Smooth flat runoff catch at bottom of oil slide
          const endDy = -preRise + drop;
          return { dy: endDy, surface: u < 0.92 ? 'oil' : 'dirt' };
        },
        'oil_slope',
        { propRelX: barrelRelX },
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

  // Light 3-tap smoothing pass over interior samples to guarantee zero harsh kinks
  // (skip jump ramp launch lips so ramps keep crisp launch angles!)
  const rampLips = zones
    .filter((z) => z.kind === 'jump_ramp' && z.lipX !== undefined)
    .map((z) => z.lipX!);

  const smoothedY = [...rawY];
  for (let i = 1; i < rawY.length - 1; i++) {
    const x = i * SAMPLE_STEP;
    const nearLip = rampLips.some((lx) => Math.abs(x - lx) <= SAMPLE_STEP * 2);
    if (nearLip) continue;
    smoothedY[i] = (rawY[i - 1]! * 0.2 + rawY[i]! * 0.6 + rawY[i + 1]! * 0.2);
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

  // Re-seat hay bales & bumps cleanly onto the smoothed heightfield
  const seatedHayBales: HayBaleSpawn[] = hayBales.map((b) => {
    const gy = sampleHeightAt(samples, SAMPLE_STEP, b.x);
    return { ...b, y: gy - b.height * 0.5 - 2 };
  });
  const seatedWoodBumps: WoodBumpSpawn[] = woodBumps.map((b) => {
    const gy = sampleHeightAt(samples, SAMPLE_STEP, b.x);
    return { ...b, y: gy - 1 };
  });

  // Shuffle starting slot order per seed for fairness across archetypes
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
