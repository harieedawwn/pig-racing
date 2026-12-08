import Matter from 'matter-js';
import { FIXED_DT_MS, FixedPhysicsWorld } from '../physics/fixedStep.ts';
import {
  createDefaultRacers,
  type ChaosMode,
  type ItemId,
  type MoveId,
  type PigLoadout,
  type RacerConfig,
} from './loadouts.ts';
import { SeededRNG } from './prng.ts';
import {
  generateTrack,
  sampleHeightAt,
  sampleSurfaceAt,
  type SurfaceKind,
  type TerrainZoneKind,
  type TrackData,
  type TrackLengthOption,
  type TrackShape,
} from './TrackGenerator.ts';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export type RaceEventKind =
  | 'countdown_beat'
  | 'gate_open'
  | 'mud_splash'
  | 'water_splash'
  | 'ramp_clack'
  | 'hay_hit'
  | 'pig_bump'
  | 'rocket_burst'
  | 'rocket_sputter'
  | 'spring_hop'
  | 'flap_wing'
  | 'burrow_dig'
  | 'blink_warp'
  | 'kart_spark'
  | 'kart_turbo'
  | 'landing_thud'
  | 'overpass_bonk'
  | 'wind_gust'
  | 'struggle_hop'
  | 'skis_surge'
  | 'flame_vent'
  | 'flame_jostle'
  | 'glider_thermal'
  | 'bumper_ram'
  | 'coil_rebound'
  | 'magnet_tug'
  | 'chili_ignite'
  | 'chili_steam'
  | 'fan_gust'
  | 'anchor_dig'
  | 'anchor_snag'
  | 'balloon_pop'
  | 'slime_drop'
  | 'slime_hit'
  | 'slime_drip'
  | 'bomb_drop'
  | 'bomb_quench'
  | 'bomb_blast'
  | 'lasso_yank'
  | 'swap_implode'
  | 'swap_log'
  | 'photo_finish'
  | 'pig_finish'
  | 'race_complete';

export interface RaceEvent {
  readonly kind: RaceEventKind;
  readonly x: number;
  readonly y: number;
  readonly pigIndex?: number;
  readonly beat?: 1 | 2 | 3;
  readonly intensity?: number;
  readonly placement?: number;
  readonly combo?: number;
}

/** Visible sticky green slime patch splattered onto the track by Slime pigs. */
export interface SlimePatch {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly slopeRad: number;
  readonly radius: number;
  readonly ownerSlot: number;
  readonly slowFactor: number;
  age: number;
  life: number;
  readonly maxLife: number;
}

/** Real physical rolling fuse bomb dropped behind Bomb pigs. */
export interface RollingBomb {
  readonly id: number;
  readonly body: Matter.Body;
  readonly ownerSlot: number;
  fuseRemaining: number;
  readonly maxFuse: number;
  age: number;
}

/** Brief crisp pixel explosion burst when a RollingBomb detonates. */
export interface BombExplosion {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  age: number;
  readonly maxLife: number;
}

/** Anime instant-transmission horizontal speed-slash + fading silhouette afterimages. */
export interface BlinkTrail {
  readonly id: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly accentHex: string;
  age: number;
  readonly maxLife: number;
}

/** Visible taut pixel rope cast by Lasso pigs. */
export interface LassoLink {
  readonly id: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  age: number;
  readonly maxLife: number;
}

/** Crisp pure-white pixel circle/ring flash that pops open and implodes inward over ~0.18s. */
export interface SwapFlash {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  age: number;
  readonly maxLife: number;
}

/** Physical wooden log chunk left behind by 1st-place Swap substitution. */
export interface DecoyLog {
  readonly id: number;
  readonly body: Matter.Body;
  readonly width: number;
  readonly height: number;
  life: number;
}

/** Visible rising hot thermal updraft column vented behind Flame pigs. */
export interface ThermalColumn {
  readonly id: number;
  readonly x: number;
  readonly baseY: number;
  readonly width: number;
  readonly height: number;
  readonly strength: number;
  readonly ownerSlot: number;
  age: number;
  life: number;
  readonly maxLife: number;
}

/** Active magnetic pull arc between a Magnet pig and its forward target. */
export interface MagnetLink {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
}

export interface CounterStats {
  skisOnSlick: number;
  flameVents: number;
  flameJostles: number;
  gliderInThermal: number;
  gliderAirborne: number;
  bumperRams: number;
  coilRebounds: number;
  overpassBonks: number;
  windDrags: number;
  streamSplashes: number;
  burrowDives: number;
  blinkWarps: number;
  kartTurbos: number;
  magnetTugs: number;
  chiliIgnites: number;
  fanGusts: number;
  anchorSnags: number;
  balloonPops: number;
  slimeDrops: number;
  slimeLobs: number;
  slimeHits: number;
  bombDrops: number;
  bombBlasts: number;
  bombQuenches: number;
  lassoYanks: number;
  swapTriggers: number;
  swapLogs: number;
  photoFinishes: number;
}

export interface PigRaceStats {
  hayHits: number;
  airtimeSec: number;
  mudSec: number;
  bumpsCaused: number;
  photoFinish: boolean;
}

export interface PigSimState {
  readonly index: number;
  readonly slotIndex: number;
  readonly name: string;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly accentHex: string;
  readonly accentLightHex: string;
  readonly accentDarkHex: string;
  readonly loadout: PigLoadout;
  readonly body: Matter.Body;
  readonly bodyHeight: number;
  grounded: boolean;
  surface: SurfaceKind;
  slopeRad: number;
  trotTimer: number;
  actionCooldown: number;
  burstRemaining: number;
  rocketWetTimer: number;
  rocketSputterTimer: number;
  rocketBurstCount: number;
  blinkWindup: number;
  blinkRecoverTimer: number;
  kartCharge: number;
  kartTurboTimer: number;
  kartSparkTimer: number;
  hopStretch: number;
  burrowing: boolean;
  burrowTimer: number;
  itemCooldown: number;
  gliderOpen: boolean;
  coilSnap: number;
  coilCooldown: number;
  skisSurgeTimer: number;
  slimeSlowTimer: number;
  slimeSlowFactor: number;
  slimeDripTimer: number;
  flameHitCooldown: number;
  chiliActive: boolean;
  balloonActive: boolean;
  balloonPoppedTimer: number;
  anchorDropped: boolean;
  anchorDigTimer: number;
  fanEmitTimer: number;
  mudEmitTimer: number;
  windHowlTimer: number;
  overpassBonkCooldown: number;
  jumpSuppressTimer: number;
  prevVy: number;
  stallAnchorX: number;
  stallTimer: number;
  finished: boolean;
  finishTimeSec: number | null;
  placement: number | null;
  stats: PigRaceStats;
}

export interface HayBaleState {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly body: Matter.Body;
}

export interface RaceResultEntry {
  readonly pigIndex: number;
  readonly slotIndex: number;
  readonly name: string;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly accentHex: string;
  readonly moveId: MoveId;
  readonly itemId: ItemId;
  readonly placement: number;
  /** Exact finish time in seconds, or null if the pig did not cross before cutoff (DNF). */
  readonly finishTimeSec: number | null;
  /** Elapsed time at race end (used for tie-breaker accounting on DNF). */
  readonly raceEndSec: number;
  readonly finishedNaturally: boolean;
  readonly progress: number;
  readonly stats: PigRaceStats;
}

export interface RaceSimOptions {
  readonly seed: number;
  readonly humanPlayers?: number;
  readonly racers?: readonly RacerConfig[];
  readonly chaosMode?: ChaosMode;
  readonly waitForAllFinish?: boolean;
  readonly forcedModules?: readonly TerrainZoneKind[];
  readonly trackShape?: TrackShape;
  readonly segmentCount?: TrackLengthOption;
  readonly preserveModuleOrder?: boolean;
}

const COUNTDOWN_BEAT_TIMES = [0.0, 0.58, 1.16] as const;
const GATE_OPEN_TIME_SEC = 1.72;
const POST_FIRST_FINISH_WRAP_SEC = 5.5;
const POST_ALL_FINISH_DELAY_SEC = 0.75;
const GHOST_START_SEC = 3.5;
const GHOST_OVERLAP_BIAS_SEC = 5.5;

const CAT_WORLD = 0x0001;
const CAT_PIG = [0x0002, 0x0004, 0x0008, 0x0010] as const;
const CAT_PIG_ALL = CAT_PIG[0] | CAT_PIG[1] | CAT_PIG[2] | CAT_PIG[3];
const CAT_HAY = 0x0020;
const CAT_BOMB = 0x0040;

/** Maps 1..5 Tune notch cleanly onto [-1, +1] (3 => 0 neutral). */
function tuneNorm(tune: number): number {
  return Math.max(-1, Math.min(1, (tune - 3) / 2));
}

function pairKey(idA: number, idB: number): string {
  return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
}

/**
 * Deterministic 60Hz Matter.js race simulation engine (zero DOM / Pixi dependencies).
 * Supports 2–4 racers configured with 9 zero-sum Tunable Moves, 15 Physical Counter Items,
 * 3 aerial-counter terrain zones (Overpass, Wind, Stream), emergent synergies, and Photo Finish detection.
 */
export class RaceSimulation {
  public readonly track: TrackData;
  public readonly chaosMode: ChaosMode;
  public readonly pigs: PigSimState[] = [];
  public readonly hayBales: HayBaleState[] = [];
  public readonly slimePatches: SlimePatch[] = [];
  public readonly bombs: RollingBomb[] = [];
  public readonly bombExplosions: BombExplosion[] = [];
  public readonly blinkTrails: BlinkTrail[] = [];
  public readonly lassoLinks: LassoLink[] = [];
  public readonly swapFlashes: SwapFlash[] = [];
  public readonly decoyLogs: DecoyLog[] = [];
  public readonly thermalColumns: ThermalColumn[] = [];
  public readonly magnetLinks: MagnetLink[] = [];
  public readonly gateBody: Matter.Body;
  public readonly gateClosedY: number;

  public phase: RacePhase = 'countdown';
  public countdownClock = 0;
  public countdownLights = 0;
  public gateLiftProgress = 0;
  public raceElapsedSec = 0;
  public firstFinishSec: number | null = null;
  public allFinishSec: number | null = null;
  public photoFinishTriggered = false;
  public results: RaceResultEntry[] = [];
  public readonly counterStats: CounterStats = {
    skisOnSlick: 0,
    flameVents: 0,
    flameJostles: 0,
    gliderInThermal: 0,
    gliderAirborne: 0,
    bumperRams: 0,
    coilRebounds: 0,
    overpassBonks: 0,
    windDrags: 0,
    streamSplashes: 0,
    burrowDives: 0,
    blinkWarps: 0,
    kartTurbos: 0,
    magnetTugs: 0,
    chiliIgnites: 0,
    fanGusts: 0,
    anchorSnags: 0,
    balloonPops: 0,
    slimeDrops: 0,
    slimeLobs: 0,
    slimeHits: 0,
    bombDrops: 0,
    bombBlasts: 0,
    bombQuenches: 0,
    lassoYanks: 0,
    swapTriggers: 0,
    swapLogs: 0,
    photoFinishes: 0,
  };

  private readonly physics: FixedPhysicsWorld;
  private readonly rng: SeededRNG;
  private readonly waitForAllFinish: boolean;
  private readonly events: RaceEvent[] = [];
  private readonly bodyToPig = new Map<number, PigSimState>();
  private readonly bodyToHay = new Map<number, HayBaleState>();
  private readonly terrainContacts = new Map<number, number>();
  private readonly startPassThroughPairs = new Map<
    string,
    { pigA: PigSimState; pigB: PigSimState }
  >();
  private readonly passThroughPairs = new Map<
    string,
    { pigA: PigSimState; pigB: PigSimState; timer: number }
  >();
  private finishCounter = 0;
  private emittedBeats = 0;
  private nextPhenomenonId = 1;

  private get cdScale(): number {
    return this.chaosMode === 'hyper' ? 0.62 : 1.0;
  }

  private get hyperPower(): number {
    return this.chaosMode === 'hyper' ? 1.24 : 1.0;
  }

  private get chaosKnockback(): number {
    return this.chaosMode === 'hyper' ? 1.45 : this.chaosMode === 'wild' ? 1.38 : 1.0;
  }

  public getActiveStartPassThroughCount(): number {
    return this.startPassThroughPairs.size;
  }

  constructor(options: RaceSimOptions) {
    this.chaosMode = options.chaosMode ?? 'normal';
    this.waitForAllFinish = options.waitForAllFinish ?? false;
    this.track = generateTrack(
      options.seed,
      this.chaosMode,
      options.forcedModules,
      options.trackShape || options.segmentCount || options.preserveModuleOrder
        ? {
            shape: options.trackShape,
            segmentCount: options.segmentCount,
            preserveOrder: options.preserveModuleOrder,
          }
        : undefined,
    );
    this.rng = new SeededRNG(options.seed ^ 0x51a7c3);
    this.physics = new FixedPhysicsWorld();
    this.physics.engine.gravity.y = 1.12;
    this.physics.engine.positionIterations = 8;
    this.physics.engine.velocityIterations = 6;

    const racerConfigs =
      options.racers && options.racers.length >= 2
        ? options.racers
        : createDefaultRacers(options.humanPlayers ?? 2);

    this.buildTerrainBodies();
    this.buildOverpassBodies();
    this.gateClosedY =
      sampleHeightAt(this.track.samples, this.track.sampleStep, this.track.gateX) - 26;
    this.gateBody = this.buildStartGate();
    this.buildHayBales();
    this.buildWoodBumps();
    this.buildPigs(racerConfigs);
    this.attachCollisionHandlers();
  }

  private buildTerrainBodies(): void {
    const { samples } = this.track;
    const SLAB_THICKNESS = 112;
    const bodies: Matter.Body[] = [];

    let i = 0;
    while (i < samples.length - 1) {
      const a = samples[i]!;
      const surf = a.surface;
      const baseSlope = Math.atan2(samples[i + 1]!.y - a.y, samples[i + 1]!.x - a.x);

      let j = i + 1;
      while (j < samples.length - 1) {
        const nextA = samples[j]!;
        const nextB = samples[j + 1]!;
        if (nextA.surface !== surf) break;
        const nextSlope = Math.atan2(nextB.y - nextA.y, nextB.x - nextA.x);
        if (Math.abs(nextSlope - baseSlope) > 0.008) break;
        j++;
      }

      const b = samples[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const segLen = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const cx = mx - Math.sin(angle) * (SLAB_THICKNESS * 0.5);
      const cy = my + Math.cos(angle) * (SLAB_THICKNESS * 0.5);

      const friction =
        surf === 'oil'
          ? 0.01
          : surf === 'stream'
            ? 0.03
            : surf === 'wood_ramp'
              ? 0.04
              : surf === 'cobble'
                ? 0.14
                : surf === 'mud'
                  ? 0.24
                  : 0.16;

      const slab = Matter.Bodies.rectangle(cx, cy, segLen + 1.5, SLAB_THICKNESS, {
        isStatic: true,
        angle,
        friction,
        frictionStatic: 0,
        restitution: surf === 'wood_ramp' ? 0.12 : 0.06,
        slop: 0.01,
        label: `terrain:${surf}`,
        collisionFilter: {
          group: 0,
          category: CAT_WORLD,
          mask: 0xffff,
        },
      });
      bodies.push(slab);
      i = j;
    }

    const leftWall = Matter.Bodies.rectangle(26, 80, 48, 600, {
      isStatic: true,
      frictionStatic: 0,
      label: 'wall:left',
      collisionFilter: { group: 0, category: CAT_WORLD, mask: 0xffff },
    });
    const rightWall = Matter.Bodies.rectangle(this.track.worldEndX + 18, 120, 48, 700, {
      isStatic: true,
      frictionStatic: 0,
      label: 'wall:right',
      collisionFilter: { group: 0, category: CAT_WORLD, mask: 0xffff },
    });
    bodies.push(leftWall, rightWall);

    Matter.Composite.add(this.physics.engine.world, bodies);
  }

  private buildOverpassBodies(): void {
    const bodies: Matter.Body[] = [];
    for (const op of this.track.overpasses) {
      const len = Math.max(40, op.endX - op.startX);
      const midX = (op.startX + op.endX) * 0.5;
      const midY = op.bottomY - op.height * 0.5;
      // Overhead solid wooden barn roof beam + top guard so jumpers cannot ride across the top roof!
      const beam = Matter.Bodies.rectangle(midX, midY, len, op.height, {
        isStatic: true,
        chamfer: { radius: 2 },
        friction: 0.08,
        frictionStatic: 0,
        restitution: 0.35,
        label: `overpass_beam:${op.id}`,
        collisionFilter: {
          group: 0,
          category: CAT_WORLD,
          mask: 0xffff,
        },
      });
      // Vertical entry baffle above roof edge so high gliders hit the gable instead of flying over the roof!
      const gable = Matter.Bodies.rectangle(op.startX + 12, midY - 46, 22, 74, {
        isStatic: true,
        friction: 0.05,
        frictionStatic: 0,
        restitution: 0.38,
        label: `overpass_beam:${op.id}`,
        collisionFilter: {
          group: 0,
          category: CAT_WORLD,
          mask: CAT_PIG_ALL,
        },
      });
      bodies.push(beam, gable);
    }
    if (bodies.length > 0) {
      Matter.Composite.add(this.physics.engine.world, bodies);
    }
  }

  private buildStartGate(): Matter.Body {
    const gate = Matter.Bodies.rectangle(this.track.gateX, this.gateClosedY, 10, 56, {
      isStatic: true,
      label: 'start_gate',
      friction: 0.1,
      restitution: 0.1,
      collisionFilter: {
        group: 0,
        category: CAT_WORLD,
        mask: CAT_PIG_ALL,
      },
    });
    Matter.Composite.add(this.physics.engine.world, gate);
    return gate;
  }

  private buildHayBales(): void {
    const bodies: Matter.Body[] = [];
    for (const spawn of this.track.hayBales) {
      // Anti-gridlock tuning: lighter mass & lower restitution so pigs scatter hay cleanly!
      const body = Matter.Bodies.rectangle(spawn.x, spawn.y, spawn.width, spawn.height, {
        chamfer: { radius: 4 },
        density: 0.00062,
        friction: 0.1,
        frictionStatic: 0,
        frictionAir: 0.015,
        restitution: 0.22,
        slop: 0.01,
        label: `hay:${spawn.id}`,
        collisionFilter: {
          group: 0,
          category: CAT_HAY,
          mask: 0xffff,
        },
      });
      const state: HayBaleState = {
        id: spawn.id,
        width: spawn.width,
        height: spawn.height,
        body,
      };
      this.hayBales.push(state);
      this.bodyToHay.set(body.id, state);
      bodies.push(body);
    }
    if (bodies.length > 0) {
      Matter.Composite.add(this.physics.engine.world, bodies);
    }
  }

  private buildWoodBumps(): void {
    const bodies: Matter.Body[] = [];
    for (const bump of this.track.woodBumps) {
      const body = Matter.Bodies.rectangle(bump.x, bump.y, bump.width, bump.height, {
        isStatic: true,
        chamfer: { radius: 2.5 },
        friction: 0.18,
        restitution: 0.18,
        label: 'terrain:cobble',
        collisionFilter: {
          group: 0,
          category: CAT_WORLD,
          mask: 0xffff,
        },
      });
      bodies.push(body);
    }
    if (bodies.length > 0) {
      Matter.Composite.add(this.physics.engine.world, bodies);
    }
  }

  private buildPigs(racers: readonly RacerConfig[]): void {
    const count = racers.length;
    // Dead-even fair starting lineup: all pigs spawn at the exact same X right behind the drop gate.
    // Visual 2.5D laneYOffset in RaceScene keeps all 4 pigs clearly visible side-by-side.
    const START_LINE_X = 212;
    const bodies: Matter.Body[] = [];

    for (let i = 0; i < count; i++) {
      const cfg = racers[i]!;
      const { moveId, moveTune, itemId, itemTune } = cfg.loadout;
      const mt = tuneNorm(moveTune);
      const it = tuneNorm(itemTune);

      const startX = START_LINE_X;

      const isRoll = moveId === 'roll';
      const bodyW = isRoll ? 22 : moveId === 'spring' ? 25 : 26;
      const bodyH = isRoll ? 20 : 16;
      const chamferR = isRoll ? 9.5 : 7.5;

      let density =
        moveId === 'roll'
          ? 0.0048 - mt * 0.0012
          : moveId === 'wheel' || moveId === 'kart'
            ? 0.00305
            : moveId === 'trot' || moveId === 'burrow'
              ? 0.0028
              : moveId === 'rocket'
                ? 0.0025
                : 0.0024;
      if (itemId === 'bumper') {
        density *= 1.12 + Math.max(0, it) * 0.06;
      } else if (itemId === 'anchor') {
        density *= 1.1;
      }

      const restitution =
        itemId === 'coil'
          ? 0.36
          : moveId === 'spring'
            ? 0.32
            : moveId === 'rocket'
              ? 0.18
              : 0.15;

      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, startX);
      const startY = groundY - bodyH * 0.5 - 2;
      const pigCat = CAT_PIG[i] ?? CAT_PIG[0];

      const body = Matter.Bodies.rectangle(startX, startY, bodyW, bodyH, {
        chamfer: { radius: chamferR },
        density,
        friction: isRoll ? 0.05 : 0,
        frictionStatic: 0,
        frictionAir:
          moveId === 'roll'
            ? 0.0036
            : moveId === 'wheel' || moveId === 'kart'
              ? 0.0038
              : moveId === 'spring'
                ? 0.0044
                : 0.0046,
        restitution,
        slop: 0.01,
        label: `pig:${i}`,
        collisionFilter: {
          group: 0,
          category: pigCat,
          // True Ghost Start: exclude all other CAT_PIG bits during countdown & first 3.5s
          mask: CAT_WORLD | CAT_HAY,
        },
      });

      const initialItemCooldown =
        (itemId === 'slime'
          ? this.rng.range(1.1, 1.7)
          : itemId === 'bomb'
            ? this.rng.range(1.8, 2.5)
            : itemId === 'lasso'
              ? this.rng.range(1.4, 2.1)
              : itemId === 'swap'
                ? this.rng.range(3.2, 4.2)
                : itemId === 'flame'
                  ? this.rng.range(1.1, 1.9)
                  : 0) * this.cdScale;

      const pigState: PigSimState = {
        index: i,
        slotIndex: cfg.slotIndex,
        name: cfg.name,
        tag: cfg.tag,
        isHuman: cfg.isHuman,
        accentHex: cfg.accentHex,
        accentLightHex: cfg.accentLightHex,
        accentDarkHex: cfg.accentDarkHex,
        loadout: { ...cfg.loadout },
        body,
        bodyHeight: bodyH,
        grounded: true,
        surface: 'dirt',
        slopeRad: 0,
        trotTimer: this.rng.range(0.02, 0.14),
        actionCooldown:
          (moveId === 'rocket'
            ? this.rng.range(0.45, 0.85)
            : moveId === 'spring' || moveId === 'flap'
              ? this.rng.range(0.15, 0.36)
              : moveId === 'burrow'
                ? this.rng.range(0.9, 1.5)
                : moveId === 'blink'
                  ? this.rng.range(1.25, 1.85)
                  : 0) * this.cdScale,
        burstRemaining: 0,
        rocketWetTimer: 0,
        rocketSputterTimer: 0,
        rocketBurstCount: 0,
        blinkWindup: 0,
        blinkRecoverTimer: 0,
        kartCharge: 0,
        kartTurboTimer: 0,
        kartSparkTimer: 0,
        hopStretch: 0,
        burrowing: false,
        burrowTimer: 0,
        itemCooldown: initialItemCooldown,
        gliderOpen: false,
        coilSnap: 0,
        coilCooldown: 0,
        skisSurgeTimer: 0,
        slimeSlowTimer: 0,
        slimeSlowFactor: 1,
        slimeDripTimer: 0,
        flameHitCooldown: 0,
        chiliActive: false,
        balloonActive: itemId === 'balloon',
        balloonPoppedTimer: 0,
        anchorDropped: false,
        anchorDigTimer: 0,
        fanEmitTimer: 0,
        mudEmitTimer: 0,
        windHowlTimer: 0,
        overpassBonkCooldown: 0,
        jumpSuppressTimer: 0,
        prevVy: 0,
        stallAnchorX: startX,
        stallTimer: 0,
        finished: false,
        finishTimeSec: null,
        placement: null,
        stats: {
          hayHits: 0,
          airtimeSec: 0,
          mudSec: 0,
          bumpsCaused: 0,
          photoFinish: false,
        },
      };

      this.pigs.push(pigState);
      this.bodyToPig.set(body.id, pigState);
      this.terrainContacts.set(body.id, 0);
      bodies.push(body);
    }

    // Mark every unordered pig pair (i, j) in startPassThroughPairs so pigs run smoothly side-by-side at launch
    for (let i = 0; i < this.pigs.length; i++) {
      for (let j = i + 1; j < this.pigs.length; j++) {
        const pigA = this.pigs[i]!;
        const pigB = this.pigs[j]!;
        this.startPassThroughPairs.set(pairKey(pigA.body.id, pigB.body.id), { pigA, pigB });
      }
    }

    Matter.Composite.add(this.physics.engine.world, bodies);
  }

  private setPigPairCollision(pigA: PigSimState, pigB: PigSimState, enabled: boolean): void {
    const bitA = CAT_PIG[pigA.index] ?? CAT_PIG[0];
    const bitB = CAT_PIG[pigB.index] ?? CAT_PIG[0];
    const maskA = pigA.body.collisionFilter.mask ?? (CAT_WORLD | CAT_HAY);
    const maskB = pigB.body.collisionFilter.mask ?? (CAT_WORLD | CAT_HAY);
    if (enabled) {
      pigA.body.collisionFilter.mask = maskA | bitB;
      pigB.body.collisionFilter.mask = maskB | bitA;
    } else {
      pigA.body.collisionFilter.mask = maskA & ~bitB;
      pigB.body.collisionFilter.mask = maskB & ~bitA;
    }
  }

  private isPigPairGhosted(pigA: PigSimState, pigB: PigSimState): boolean {
    const key = pairKey(pigA.body.id, pigB.body.id);
    if (this.startPassThroughPairs.has(key) || this.passThroughPairs.has(key)) {
      return true;
    }
    const bitA = CAT_PIG[pigA.index] ?? CAT_PIG[0];
    const bitB = CAT_PIG[pigB.index] ?? CAT_PIG[0];
    const maskA = pigA.body.collisionFilter.mask ?? 0;
    const maskB = pigB.body.collisionFilter.mask ?? 0;
    return (maskA & bitB) === 0 || (maskB & bitA) === 0;
  }

  private attachCollisionHandlers(): void {
    Matter.Events.on(this.physics.engine, 'collisionStart', (ev) => {
      for (const pair of ev.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const pigA = this.bodyToPig.get(a.id);
        const pigB = this.bodyToPig.get(b.id);

        if (pigA && pigB && this.isPigPairGhosted(pigA, pigB)) {
          continue;
        }

        if (pigA && b.label.startsWith('terrain:')) {
          this.terrainContacts.set(a.id, (this.terrainContacts.get(a.id) ?? 0) + 1);
          this.onPigTerrainTouch(pigA, b.label.slice(8) as SurfaceKind);
        }
        if (pigB && a.label.startsWith('terrain:')) {
          this.terrainContacts.set(b.id, (this.terrainContacts.get(b.id) ?? 0) + 1);
          this.onPigTerrainTouch(pigB, a.label.slice(8) as SurfaceKind);
        }

        if (pigA && b.label.startsWith('overpass_beam:')) {
          this.onPigHitOverpass(pigA);
        } else if (pigB && a.label.startsWith('overpass_beam:')) {
          this.onPigHitOverpass(pigB);
        }

        if (pigA && pigB && this.phase === 'racing') {
          this.onPigVsPig(pigA, pigB);
        }

        const hayA = this.bodyToHay.get(a.id);
        const hayB = this.bodyToHay.get(b.id);
        if (pigA && hayB) {
          this.onPigVsHay(pigA, hayB);
        } else if (pigB && hayA) {
          this.onPigVsHay(pigB, hayA);
        }
      }
    });

    Matter.Events.on(this.physics.engine, 'collisionEnd', (ev) => {
      for (const pair of ev.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        if (this.bodyToPig.has(a.id) && b.label.startsWith('terrain:')) {
          this.terrainContacts.set(a.id, Math.max(0, (this.terrainContacts.get(a.id) ?? 0) - 1));
        }
        if (this.bodyToPig.has(b.id) && a.label.startsWith('terrain:')) {
          this.terrainContacts.set(b.id, Math.max(0, (this.terrainContacts.get(b.id) ?? 0) - 1));
        }
      }
    });
  }

  private popPigBalloon(pig: PigSimState): void {
    if (pig.loadout.itemId !== 'balloon' || !pig.balloonActive) return;
    const it = tuneNorm(pig.loadout.itemTune); // +1 QUICK reinflates faster
    pig.balloonActive = false;
    pig.balloonPoppedTimer = (3.8 - it * 1.15) * this.cdScale; // 4.95s (FLOAT) .. 2.65s (QUICK)
    this.counterStats.balloonPops += 1;
    Matter.Body.setVelocity(pig.body, {
      x: Math.max(0.4, pig.body.velocity.x * 0.78),
      y: Math.max(pig.body.velocity.y, 1.4),
    });
    this.events.push({
      kind: 'balloon_pop',
      x: pig.body.position.x,
      y: pig.body.position.y - 16,
      pigIndex: pig.index,
    });
  }

  private onPigHitOverpass(pig: PigSimState): void {
    if (this.phase !== 'racing' || pig.finished || pig.overpassBonkCooldown > 0) return;
    pig.overpassBonkCooldown = 0.42;
    pig.jumpSuppressTimer = 0.68;
    pig.gliderOpen = false;
    pig.blinkWindup = 0;
    this.counterStats.overpassBonks += 1;

    // Pop Balloon on roof bonk!
    this.popPigBalloon(pig);

    // Bonk off timber beams: lose speed & tumble back down onto the dirt!
    Matter.Body.setVelocity(pig.body, {
      x: Math.max(1.35, pig.body.velocity.x * 0.58),
      y: Math.max(pig.body.velocity.y + 1.6, 2.2),
    });
    Matter.Body.setAngularVelocity(pig.body, pig.body.angularVelocity - 0.13);

    this.events.push({
      kind: 'overpass_bonk',
      x: pig.body.position.x,
      y: pig.body.position.y - 8,
      pigIndex: pig.index,
      intensity: 1.0,
    });
  }

  private triggerCoilSlingshot(pig: PigSimState, impactEnergy: number): void {
    if (pig.coilCooldown > 0 || pig.finished) return;
    const it = tuneNorm(pig.loadout.itemTune); // -1 = SNAP (flat billiard), +1 = VAULT (angled leap)
    // SYNERGY: Spring + Coil chains an amplified second vault!
    const springCoilSynergy = pig.loadout.moveId === 'spring' ? 1.24 : 1.0;

    const forwardBoost = Math.min(
      3.8 * this.hyperPower,
      (2.55 - it * 0.55) * Math.max(0.75, impactEnergy) * springCoilSynergy * this.hyperPower,
    );
    const upwardBoost =
      (1.7 + it * 1.15) *
      Math.max(0.8, impactEnergy) *
      (springCoilSynergy > 1 ? 1.18 : 1.0) *
      (this.chaosMode === 'hyper' ? 1.15 : 1.0);

    Matter.Body.setVelocity(pig.body, {
      x: Math.min(7.5 * this.hyperPower, Math.max(pig.body.velocity.x + forwardBoost, 3.85 * this.hyperPower)),
      y: Math.max(-6.6, Math.min(pig.body.velocity.y, -upwardBoost)),
    });
    pig.coilSnap = 1.0;
    pig.coilCooldown = 0.62 * this.cdScale;
    this.counterStats.coilRebounds += 1;
    this.events.push({
      kind: 'coil_rebound',
      x: pig.body.position.x - 8,
      y: pig.body.position.y,
      pigIndex: pig.index,
      intensity: Math.min(1, impactEnergy),
    });
  }

  private onPigTerrainTouch(pig: PigSimState, surf: SurfaceKind): void {
    if (this.phase !== 'racing') return;

    // Kart landing off a ramp or drop charges Mini-Turbo!
    if (pig.loadout.moveId === 'kart' && pig.prevVy > 2.0 && pig.kartTurboTimer <= 0) {
      pig.kartCharge = Math.min(1, pig.kartCharge + 0.56);
    }

    // Coil hard-landing rebound converts vertical impact into forward snap (amplified with Spring!)
    const coilLandingThreshold = pig.loadout.moveId === 'spring' ? 3.1 : 3.45;
    if (pig.loadout.itemId === 'coil' && pig.prevVy > coilLandingThreshold && pig.coilCooldown <= 0) {
      this.triggerCoilSlingshot(pig, Math.min(1.3, pig.prevVy / 4.0));
      return;
    }

    if (pig.prevVy > 2.25) {
      if (surf === 'wood_ramp') {
        this.events.push({
          kind: 'ramp_clack',
          x: pig.body.position.x,
          y: pig.body.position.y + 8,
          pigIndex: pig.index,
          intensity: Math.min(1, pig.prevVy / 6),
        });
      } else if (surf === 'mud') {
        this.events.push({
          kind: 'mud_splash',
          x: pig.body.position.x,
          y: pig.body.position.y + 8,
          pigIndex: pig.index,
          intensity: Math.min(1, pig.prevVy / 5),
        });
      } else if (surf === 'stream') {
        this.counterStats.streamSplashes += 1;
        this.events.push({
          kind: 'water_splash',
          x: pig.body.position.x,
          y: pig.body.position.y + 8,
          pigIndex: pig.index,
          intensity: Math.min(1, pig.prevVy / 5),
        });
      } else {
        this.events.push({
          kind: 'landing_thud',
          x: pig.body.position.x,
          y: pig.body.position.y + 8,
          pigIndex: pig.index,
          intensity: Math.min(1, pig.prevVy / 6),
        });
      }
    }
  }

  private clampSafePosition(x: number, bodyHeight: number): number {
    const gY = sampleHeightAt(this.track.samples, this.track.sampleStep, x);
    let safeY = gY - bodyHeight * 0.5 - 4;
    for (const op of this.track.overpasses) {
      if (x >= op.startX - 16 && x <= op.endX + 16) {
        const minUnderBeamY = op.bottomY + bodyHeight * 0.5 + 3;
        safeY = Math.max(safeY, minUnderBeamY);
        safeY = Math.min(safeY, gY - bodyHeight * 0.5 - 2);
      }
    }
    return safeY;
  }

  private onPigVsPig(pigA: PigSimState, pigB: PigSimState): void {
    if (this.isPigPairGhosted(pigA, pigB)) return;

    const rvx = pigA.body.velocity.x - pigB.body.velocity.x;
    const rvy = pigA.body.velocity.y - pigB.body.velocity.y;
    const relSpeed = Math.hypot(rvx, rvy);
    if (relSpeed < 0.72) return;

    const chaosScale = this.chaosKnockback;
    const dir = pigA.body.position.x <= pigB.body.position.x ? 1 : -1;
    const rear = dir === 1 ? pigA : pigB;
    const front = dir === 1 ? pigB : pigA;

    rear.stats.bumpsCaused += 1;

    // Heavy bump interrupts Blink crouch windup!
    if (relSpeed > 1.35) {
      if (front.blinkWindup > 0) {
        front.blinkWindup = 0;
        front.actionCooldown = Math.max(front.actionCooldown, 1.0);
      }
      if (rear.blinkWindup > 0) {
        rear.blinkWindup = 0;
        rear.actionCooldown = Math.max(rear.actionCooldown, 1.0);
      }
    }

    // SWAP 1ST-PLACE WOODEN LOG SUBSTITUTION:
    // If the leading pig has Swap ready and gets bumped from behind, hop ~35u forward & leave a physical wooden log!
    const frontProg = this.getPigProgress(front);
    if (
      front.loadout.itemId === 'swap' &&
      front.itemCooldown <= 0 &&
      !front.finished &&
      frontProg >= 0.18 &&
      frontProg <= 0.92 &&
      this.isLeadingPig(front)
    ) {
      const it = tuneNorm(front.loadout.itemTune);
      const oldX = front.body.position.x;
      const oldY = front.body.position.y;
      const newX = Math.min(this.track.finishX - 24, oldX + 35);
      const newY = this.clampSafePosition(newX, front.bodyHeight);

      Matter.Body.setPosition(front.body, { x: newX, y: newY });
      Matter.Body.setVelocity(front.body, {
        x: Math.max(2.9, Math.min(4.4, front.body.velocity.x + 0.65)),
        y: -0.9,
      });
      Matter.Body.setAngularVelocity(front.body, 0);

      // Spawn physical wooden decoy log at old position to block the attacker!
      const logBody = Matter.Bodies.rectangle(oldX, oldY, 20, 12, {
        chamfer: { radius: 2 },
        density: 0.0018,
        friction: 0.28,
        restitution: 0.2,
        label: `decoy_log:${this.nextPhenomenonId}`,
        collisionFilter: {
          group: 0,
          category: CAT_HAY,
          mask: 0xffff,
        },
      });
      Matter.Composite.add(this.physics.engine.world, logBody);
      this.decoyLogs.push({
        id: this.nextPhenomenonId++,
        body: logBody,
        width: 20,
        height: 12,
        life: 6.5,
      });

      this.swapFlashes.push(
        { id: this.nextPhenomenonId++, x: oldX, y: oldY, age: 0, maxLife: 0.18 },
        { id: this.nextPhenomenonId++, x: newX, y: newY, age: 0, maxLife: 0.18 },
      );

      front.itemCooldown = (11.5 + it * 2.5) * this.cdScale;
      this.counterStats.swapLogs += 1;
      this.events.push({ kind: 'swap_log', x: oldX, y: oldY, pigIndex: front.index });
      return;
    }

    // Bumper ram pops rival Balloon immediately!
    if (rear.loadout.itemId === 'bumper') {
      this.popPigBalloon(front);
    }
    if (front.loadout.itemId === 'bumper') {
      this.popPigBalloon(rear);
    }

    // ANCHOR SNAG: Front pig wearing Anchor briefly snags/tethers rival colliding from behind!
    if (front.loadout.itemId === 'anchor') {
      const it = tuneNorm(front.loadout.itemTune); // +1 SNAG slows tailgater harder
      const snagDamp = 0.64 - it * 0.14; // 0.78 (GRIP) .. 0.50 (SNAG)
      Matter.Body.setVelocity(rear.body, {
        x: Math.max(0.35, rear.body.velocity.x * snagDamp),
        y: rear.body.velocity.y,
      });
      this.counterStats.anchorSnags += 1;
      this.events.push({
        kind: 'anchor_snag',
        x: (rear.body.position.x + front.body.position.x) * 0.5,
        y: front.body.position.y,
        pigIndex: front.index,
      });
    }

    const massRear = rear.body.mass;
    const massFront = front.body.mass;
    const frontShare = massRear / (massRear + massFront);
    const rearShare = massFront / (massRear + massFront);

    let ramMult = 1.0;
    if (rear.loadout.itemId === 'bumper') {
      const it = tuneNorm(rear.loadout.itemTune);
      ramMult = 1.65 - it * 0.34;
      this.counterStats.bumperRams += 1;
      this.events.push({
        kind: 'bumper_ram',
        x: (rear.body.position.x + front.body.position.x) * 0.5,
        y: (rear.body.position.y + front.body.position.y) * 0.5,
        pigIndex: rear.index,
        intensity: Math.min(1, relSpeed / 3.5),
      });
    }

    let frontGuardMult = 1.0;
    if (front.loadout.itemId === 'bumper') {
      const it = tuneNorm(front.loadout.itemTune);
      frontGuardMult = 0.78 - it * 0.24;
    }

    const baseShove = Math.min(2.8, (relSpeed * 0.44 + 0.58) * chaosScale);

    // COIL COUNTER: Front pig wearing Coil absorbs impact and slingshots forward!
    if (front.loadout.itemId === 'coil' && front.coilCooldown <= 0) {
      const energy = Math.min(1.5, (relSpeed * 0.36 + 0.72) * ramMult * chaosScale);
      this.triggerCoilSlingshot(front, energy);
      Matter.Body.setVelocity(rear.body, {
        x: Math.max(0.25, rear.body.velocity.x - 0.85 * rearShare),
        y: Math.max(-4.0, rear.body.velocity.y - 0.7),
      });
      return;
    }

    const shoveX = baseShove * (0.62 + frontShare) * ramMult * frontGuardMult;
    const popY = (0.7 + frontShare * 1.15) * (ramMult > 1 ? 1.25 : 1.0) * frontGuardMult * chaosScale;

    Matter.Body.setVelocity(front.body, {
      x: Math.min(8.5, front.body.velocity.x + shoveX),
      y: Math.max(-5.6, front.body.velocity.y - popY),
    });

    const rearPop =
      rear.loadout.moveId === 'roll' || rear.loadout.itemId === 'bumper'
        ? 0.14
        : 0.72 * rearShare;
    Matter.Body.setVelocity(rear.body, {
      x: Math.max(0.45, rear.body.velocity.x - baseShove * 0.24 * rearShare),
      y: Math.max(-4.5, rear.body.velocity.y - rearPop),
    });

    if (rear.loadout.itemId === 'coil' && rear.coilCooldown <= 0 && relSpeed > 1.35) {
      this.triggerCoilSlingshot(rear, 0.95);
      return;
    }

    this.events.push({
      kind: 'pig_bump',
      x: (pigA.body.position.x + pigB.body.position.x) * 0.5,
      y: (pigA.body.position.y + pigB.body.position.y) * 0.5,
      intensity: Math.min(1, relSpeed / 4.2),
    });
  }

  private onPigVsHay(pig: PigSimState, hay: HayBaleState): void {
    const speed = Math.hypot(pig.body.velocity.x, pig.body.velocity.y);
    if (speed < 0.15) return;

    pig.stats.hayHits += 1;

    const chaosScale = this.chaosMode === 'hyper' ? 1.36 : this.chaosMode === 'wild' ? 1.28 : 1.0;
    const isRoll = pig.loadout.moveId === 'roll';
    const isWheel = pig.loadout.moveId === 'wheel';
    const isKartNoTurbo = pig.loadout.moveId === 'kart' && pig.kartTurboTimer <= 0;
    const isBumper = pig.loadout.itemId === 'bumper';
    const rollBumperSynergy = isRoll && isBumper;
    const isHeavy = isRoll || isBumper;

    // Strong forward + upward hay scatter prevents hay walls from ever wedging!
    const kickMult = rollBumperSynergy ? 1.65 : isHeavy ? 1.4 : isWheel ? 1.28 : 1.12;
    const kickX = Math.max(3.1, speed * kickMult) * chaosScale;
    const kickY = (rollBumperSynergy ? -4.4 : isHeavy ? -3.8 : isWheel ? -3.2 : -2.9) * chaosScale;

    Matter.Body.setVelocity(hay.body, {
      x: Math.min(9.5, hay.body.velocity.x + kickX),
      y: Math.max(-6.5, Math.min(hay.body.velocity.y, kickY)),
    });
    Matter.Body.setAngularVelocity(
      hay.body,
      (this.rng.next() - 0.3) * (isHeavy ? 0.32 : 0.2),
    );

    if (isBumper) {
      this.counterStats.bumperRams += 1;
    }

    // SYNERGY: Roll + Bumper smashes straight through hay with ZERO velocity loss!
    // WHEEL: High wheel inertia rolls cleanly over/through glancing hay bales instead of dead-stopping.
    // KART: Loses noticeable momentum if ramming thick hay stacks without turbo!
    if (rollBumperSynergy) {
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(pig.body.velocity.x, 3.3),
        y: pig.body.velocity.y,
      });
    } else if (isWheel) {
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(2.45, pig.body.velocity.x * 0.96),
        y: Math.min(pig.body.velocity.y, -0.55),
      });
    } else if (isKartNoTurbo && !isBumper) {
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(1.2, pig.body.velocity.x * 0.74),
        y: pig.body.velocity.y,
      });
    } else if (!isHeavy && pig.loadout.moveId !== 'spring') {
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(1.55, pig.body.velocity.x * 0.94),
        y: pig.body.velocity.y,
      });
    }

    this.events.push({
      kind: 'hay_hit',
      x: hay.body.position.x,
      y: hay.body.position.y,
      pigIndex: pig.index,
      intensity: Math.min(1, speed / 4),
    });
  }

  public update(frameDeltaMs: number): number {
    return this.physics.advance(frameDeltaMs, (dtMs) => {
      this.onFixedStep(dtMs / 1000);
    });
  }

  public stepFixed(): void {
    this.physics.advance(FIXED_DT_MS, (dtMs) => {
      this.onFixedStep(dtMs / 1000);
    });
  }

  public drainEvents(): RaceEvent[] {
    if (this.events.length === 0) return [];
    const copy = [...this.events];
    this.events.length = 0;
    return copy;
  }

  private onFixedStep(dtSec: number): void {
    if (this.phase === 'countdown') {
      this.updateCountdown(dtSec);
      this.stabilizePigsPreStart();
      return;
    }

    if (this.gateLiftProgress < 1) {
      this.gateLiftProgress = Math.min(1, this.gateLiftProgress + dtSec / 0.34);
      const liftY = this.gateClosedY - this.gateLiftProgress * 78;
      Matter.Body.setPosition(this.gateBody, { x: this.track.gateX, y: liftY });
      if (this.gateLiftProgress >= 0.45) {
        this.gateBody.collisionFilter.mask = 0;
      }
    }

    if (this.phase === 'racing') {
      this.raceElapsedSec += dtSec;

      // True Ghost Start (3.5s) + Safe Bitmask Re-Enable:
      // Keep all pig pairs ghosted via collisionFilter bitmasks for the first 3.5s after gate open.
      // Once raceElapsedSec >= 3.5, flip mutual CAT_PIG bits ON ONLY when bounds separate by >= 4u.
      // If a pair somehow stays overlapping past 5.5s, apply a tiny smooth horizontal speed bias (±0.08).
      if (this.raceElapsedSec >= GHOST_START_SEC && this.startPassThroughPairs.size > 0) {
        const SEPARATION_MARGIN = 4;
        for (const [key, entry] of this.startPassThroughPairs.entries()) {
          const { pigA, pigB } = entry;
          if (pigA.finished || pigB.finished) {
            this.startPassThroughPairs.delete(key);
            continue;
          }
          const bA = pigA.body.bounds;
          const bB = pigB.body.bounds;
          const sepX =
            bA.max.x + SEPARATION_MARGIN <= bB.min.x ||
            bB.max.x + SEPARATION_MARGIN <= bA.min.x;
          const sepY =
            bA.max.y + SEPARATION_MARGIN <= bB.min.y ||
            bB.max.y + SEPARATION_MARGIN <= bA.min.y;

          if (sepX || sepY) {
            this.startPassThroughPairs.delete(key);
            if (!this.passThroughPairs.has(key)) {
              this.setPigPairCollision(pigA, pigB, true);
            }
          } else if (this.raceElapsedSec >= GHOST_OVERLAP_BIAS_SEC) {
            const aAhead =
              pigA.body.position.x > pigB.body.position.x ||
              (pigA.body.position.x === pigB.body.position.x && pigA.index < pigB.index);
            const frontPig = aAhead ? pigA : pigB;
            const backPig = aAhead ? pigB : pigA;
            Matter.Body.setVelocity(frontPig.body, {
              x: Math.min(6.0 * this.hyperPower, frontPig.body.velocity.x + 0.08),
              y: frontPig.body.velocity.y,
            });
            Matter.Body.setVelocity(backPig.body, {
              x: Math.max(0.5, backPig.body.velocity.x - 0.08),
              y: backPig.body.velocity.y,
            });
          }
        }
      }
    }

    this.magnetLinks.length = 0;

    // Update Lasso anti-glitch pairwise bitmask pass-through timers (re-enable ONLY once separated by >= 4u)
    for (const [key, entry] of this.passThroughPairs.entries()) {
      entry.timer -= dtSec;
      const { pigA, pigB } = entry;
      if (pigA.finished || pigB.finished) {
        this.passThroughPairs.delete(key);
        continue;
      }
      const bA = pigA.body.bounds;
      const bB = pigB.body.bounds;
      const sepX = bA.max.x + 4 <= bB.min.x || bB.max.x + 4 <= bA.min.x;
      const sepY = bA.max.y + 4 <= bB.min.y || bB.max.y + 4 <= bA.min.y;
      if (entry.timer <= 0 && (sepX || sepY)) {
        this.passThroughPairs.delete(key);
        if (!this.startPassThroughPairs.has(key)) {
          this.setPigPairCollision(pigA, pigB, true);
        }
      }
    }

    // Decay active slime patches, rolling bombs, explosions, blink trails, lasso ropes, swap flashes, decoy logs, thermals
    for (let i = this.slimePatches.length - 1; i >= 0; i--) {
      const s = this.slimePatches[i]!;
      s.age += dtSec;
      s.life -= dtSec;
      if (s.life <= 0) this.slimePatches.splice(i, 1);
    }
    this.updateRollingBombs(dtSec);
    for (let i = this.bombExplosions.length - 1; i >= 0; i--) {
      const ex = this.bombExplosions[i]!;
      ex.age += dtSec;
      if (ex.age >= ex.maxLife) this.bombExplosions.splice(i, 1);
    }
    for (let i = this.blinkTrails.length - 1; i >= 0; i--) {
      const bt = this.blinkTrails[i]!;
      bt.age += dtSec;
      if (bt.age >= bt.maxLife) this.blinkTrails.splice(i, 1);
    }
    for (let i = this.lassoLinks.length - 1; i >= 0; i--) {
      const ll = this.lassoLinks[i]!;
      ll.age += dtSec;
      if (ll.age >= ll.maxLife) this.lassoLinks.splice(i, 1);
    }
    for (let i = this.swapFlashes.length - 1; i >= 0; i--) {
      const sf = this.swapFlashes[i]!;
      sf.age += dtSec;
      if (sf.age >= sf.maxLife) this.swapFlashes.splice(i, 1);
    }
    for (let i = this.decoyLogs.length - 1; i >= 0; i--) {
      const log = this.decoyLogs[i]!;
      log.life -= dtSec;
      if (log.life <= 0) {
        Matter.Composite.remove(this.physics.engine.world, log.body);
        this.decoyLogs.splice(i, 1);
      }
    }
    for (let i = this.thermalColumns.length - 1; i >= 0; i--) {
      const c = this.thermalColumns[i]!;
      c.age += dtSec;
      const surf = sampleSurfaceAt(this.track, c.x).surface;
      // Creek water rapidly extinguishes flame thermals!
      c.life -= surf === 'stream' ? dtSec * 4.5 : dtSec;
      // Synergy: active Flame thermals dry nearby Slime patches & speed up Bomb fuses!
      this.dryNearbySlime(c.x, c.width * 0.75, dtSec * 4.5);
      this.accelerateNearbyBombs(c.x, c.width * 0.8, dtSec * 2.2);
      if (c.life <= 0) this.thermalColumns.splice(i, 1);
    }

    for (const pig of this.pigs) {
      this.updatePigPhysics(pig, dtSec);
    }

    this.checkPhotoFinish();
    this.checkFinishAndWrap();
  }

  private getPigRank(pig: PigSimState): number {
    const px = pig.body.position.x;
    let rank = 1;
    for (const other of this.pigs) {
      if (other.index === pig.index) continue;
      if (other.finished || other.body.position.x > px + 2) {
        rank += 1;
      }
    }
    return rank;
  }

  private isLeadingPig(pig: PigSimState): boolean {
    return this.getPigRank(pig) === 1;
  }

  private dryNearbySlime(cx: number, range: number, amount: number): void {
    for (const s of this.slimePatches) {
      if (Math.abs(s.x - cx) <= range) {
        s.life -= amount;
      }
    }
  }

  private accelerateNearbyBombs(cx: number, range: number, amount: number): void {
    for (const b of this.bombs) {
      if (Math.abs(b.body.position.x - cx) <= range) {
        b.fuseRemaining -= amount;
      }
    }
  }

  private updateRollingBombs(dtSec: number): void {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const bomb = this.bombs[i]!;
      bomb.age += dtSec;
      bomb.fuseRemaining -= dtSec;
      const bx = bomb.body.position.x;
      const by = bomb.body.position.y;

      const sample = sampleSurfaceAt(this.track, bx);
      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, bx);
      const nearGround = groundY - by <= 18;

      // Counter: Rolling into STREAM quenches the fuse cleanly (wet steam puff, no blast)!
      if (sample.surface === 'stream' && nearGround) {
        Matter.Composite.remove(this.physics.engine.world, bomb.body);
        this.bombs.splice(i, 1);
        this.counterStats.bombQuenches += 1;
        this.events.push({ kind: 'bomb_quench', x: bx, y: by - 4 });
        continue;
      }

      // Check direct impact with a rival pig after short arming grace (0.32s)
      let impactTriggered = false;
      if (bomb.age > 0.32) {
        for (const pig of this.pigs) {
          if (pig.finished || (pig.slotIndex === bomb.ownerSlot && bomb.age < 0.7)) continue;
          const dist = Math.hypot(pig.body.position.x - bx, pig.body.position.y - by);
          if (dist < 17) {
            impactTriggered = true;
            break;
          }
        }
      }

      if (bomb.fuseRemaining <= 0 || impactTriggered) {
        this.detonateBomb(bomb);
        Matter.Composite.remove(this.physics.engine.world, bomb.body);
        this.bombs.splice(i, 1);
      }
    }
  }

  private detonateBomb(bomb: RollingBomb): void {
    const bx = bomb.body.position.x;
    const by = bomb.body.position.y;
    const chaosScale = this.chaosMode === 'hyper' ? 1.38 : this.chaosMode === 'wild' ? 1.25 : 1.0;

    this.bombExplosions.push({
      id: this.nextPhenomenonId++,
      x: bx,
      y: by,
      age: 0,
      maxLife: 0.34,
    });
    this.counterStats.bombBlasts += 1;
    this.events.push({ kind: 'bomb_blast', x: bx, y: by, intensity: 1.0 });

    // Scatter nearby HAY bales cleanly!
    for (const hay of this.hayBales) {
      const dx = hay.body.position.x - bx;
      const dy = hay.body.position.y - by;
      const dist = Math.hypot(dx, dy);
      if (dist < 90 && dist > 0.1) {
        const falloff = 1 - dist / 90;
        Matter.Body.setVelocity(hay.body, {
          x: Math.max(-7, Math.min(9, hay.body.velocity.x + (dx / dist) * 5.2 * falloff * chaosScale)),
          y: Math.max(-6.8, hay.body.velocity.y - 4.2 * falloff * chaosScale),
        });
        Matter.Body.setAngularVelocity(hay.body, (dx >= 0 ? 1 : -1) * 0.32 * falloff);
      }
    }

    // Apply radial knockback to nearby pigs (with Coil / Glider forward-edge shockwave ride!)
    for (const pig of this.pigs) {
      if (pig.finished) continue;
      if (pig.slotIndex === bomb.ownerSlot && bomb.age < 0.55) continue;
      const dx = pig.body.position.x - bx;
      const dy = pig.body.position.y - by;
      const dist = Math.hypot(dx, dy);
      if (dist > 82) continue;

      const falloff = Math.max(0.32, 1 - dist / 82);
      pig.blinkWindup = 0;

      // Synergy/Counter: Coil or Glider caught on the forward edge rides the shockwave forward!
      if (dx > 4 && (pig.loadout.itemId === 'coil' || pig.loadout.itemId === 'glider')) {
        if (pig.loadout.itemId === 'coil' && pig.coilCooldown <= 0) {
          this.triggerCoilSlingshot(pig, 1.05 * falloff);
        } else {
          pig.gliderOpen = true;
          Matter.Body.setVelocity(pig.body, {
            x: Math.min(6.4, pig.body.velocity.x + 2.1 * falloff),
            y: Math.max(-5.2, pig.body.velocity.y - 2.6 * falloff),
          });
        }
        continue;
      }

      const pushSign = dx >= 0 ? 1 : -1;
      const guard = pig.loadout.itemId === 'bumper' ? 0.65 : 1.0;
      const vxDelta = (pushSign * 1.95 - (pushSign < 0 ? 0.65 : 0)) * falloff * guard * chaosScale;
      const vyDelta = -2.85 * falloff * guard * chaosScale;
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(-1.6, Math.min(6.5, pig.body.velocity.x + vxDelta)),
        y: Math.max(-5.8, Math.min(pig.body.velocity.y, vyDelta)),
      });
      Matter.Body.setAngularVelocity(pig.body, pig.body.angularVelocity + pushSign * 0.16 * falloff);
      this.popPigBalloon(pig);
    }
  }

  private checkPhotoFinish(): void {
    if (this.phase !== 'racing' || this.photoFinishTriggered || this.pigs.length < 2) return;
    const unfinished = this.pigs.filter((p) => !p.finished);
    if (unfinished.length < 2) return;

    const sorted = [...unfinished].sort((a, b) => b.body.position.x - a.body.position.x);
    const lead = sorted[0]!;
    const second = sorted[1]!;

    const distToFinish = this.track.finishX - lead.body.position.x;
    const gap = lead.body.position.x - second.body.position.x;
    if (distToFinish <= 100 && distToFinish > -10 && gap <= 80) {
      this.photoFinishTriggered = true;
      this.counterStats.photoFinishes += 1;
      for (const p of sorted) {
        if (this.track.finishX - p.body.position.x <= 160) {
          p.stats.photoFinish = true;
        }
      }
      this.events.push({
        kind: 'photo_finish',
        x: this.track.finishX,
        y: lead.body.position.y,
      });
    }
  }

  private updateCountdown(dtSec: number): void {
    this.countdownClock += dtSec;

    while (
      this.emittedBeats < COUNTDOWN_BEAT_TIMES.length &&
      this.countdownClock >= COUNTDOWN_BEAT_TIMES[this.emittedBeats]!
    ) {
      const beat = (this.emittedBeats + 1) as 1 | 2 | 3;
      this.emittedBeats = beat;
      this.countdownLights = beat;
      this.events.push({
        kind: 'countdown_beat',
        x: this.track.gateX,
        y: this.gateClosedY,
        beat,
      });
    }

    if (this.countdownClock >= GATE_OPEN_TIME_SEC) {
      this.phase = 'racing';
      this.events.push({
        kind: 'gate_open',
        x: this.track.gateX,
        y: this.gateClosedY,
      });
      for (const pig of this.pigs) {
        const startKick = pig.loadout.moveId === 'roll' ? 1.15 : 1.6;
        Matter.Body.setVelocity(pig.body, { x: startKick, y: -0.35 });
      }
    }
  }

  private stabilizePigsPreStart(): void {
    for (const pig of this.pigs) {
      if (Math.abs(pig.body.angle) > 0.05) {
        Matter.Body.setAngularVelocity(pig.body, pig.body.angularVelocity - pig.body.angle * 0.08);
      }
      if (pig.body.velocity.x > 0.4) {
        Matter.Body.setVelocity(pig.body, { x: 0.4, y: pig.body.velocity.y });
      }
    }
  }

  private updatePigPhysics(pig: PigSimState, dtSec: number): void {
    const body = pig.body;
    const { moveId, moveTune, itemId, itemTune } = pig.loadout;
    const mt = tuneNorm(moveTune);
    const it = tuneNorm(itemTune);
    const x = body.position.x;
    const y = body.position.y;

    const sample = sampleSurfaceAt(this.track, x);
    const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, x);
    const distToGround = groundY - (y + pig.bodyHeight * 0.5);
    const hasContact = (this.terrainContacts.get(body.id) ?? 0) > 0;

    pig.grounded = hasContact || (distToGround <= 6 && distToGround >= -14);
    pig.surface = sample.surface;
    pig.slopeRad = sample.slopeRad;
    pig.hopStretch = Math.max(0, pig.hopStretch - dtSec * 3.5);
    pig.coilSnap = Math.max(0, pig.coilSnap - dtSec * 3.8);
    pig.coilCooldown = Math.max(0, pig.coilCooldown - dtSec);
    pig.skisSurgeTimer = Math.max(0, pig.skisSurgeTimer - dtSec);
    pig.slimeSlowTimer = Math.max(0, pig.slimeSlowTimer - dtSec);
    if (pig.slimeSlowTimer <= 0) pig.slimeSlowFactor = 1;
    pig.slimeDripTimer = Math.max(0, pig.slimeDripTimer - dtSec);
    pig.flameHitCooldown = Math.max(0, pig.flameHitCooldown - dtSec);
    pig.mudEmitTimer = Math.max(0, pig.mudEmitTimer - dtSec);
    pig.fanEmitTimer = Math.max(0, pig.fanEmitTimer - dtSec);
    pig.windHowlTimer = Math.max(0, pig.windHowlTimer - dtSec);
    pig.anchorDigTimer = Math.max(0, pig.anchorDigTimer - dtSec);
    pig.rocketWetTimer = Math.max(0, pig.rocketWetTimer - dtSec);
    pig.rocketSputterTimer = Math.max(0, pig.rocketSputterTimer - dtSec);
    pig.kartTurboTimer = Math.max(0, pig.kartTurboTimer - dtSec);
    pig.kartSparkTimer = Math.max(0, pig.kartSparkTimer - dtSec);
    pig.blinkRecoverTimer = Math.max(0, pig.blinkRecoverTimer - dtSec);
    pig.overpassBonkCooldown = Math.max(0, pig.overpassBonkCooldown - dtSec);
    pig.jumpSuppressTimer = Math.max(0, pig.jumpSuppressTimer - dtSec);
    pig.gliderOpen = false;
    pig.anchorDropped = false;

    // REAL ENVIRONMENTAL COUNTER: Entering STREAM thoroughly drenches Rocket fuse —
    // immediately cancels active rocket thrust & locks out ignition for 1.4s!
    if (moveId === 'rocket' && pig.surface === 'stream' && (pig.grounded || distToGround < 16)) {
      const wasActiveOrDry = pig.burstRemaining > 0 || pig.rocketWetTimer <= 0.1;
      pig.burstRemaining = 0;
      pig.rocketWetTimer = Math.max(pig.rocketWetTimer, 1.4);
      if (wasActiveOrDry && pig.rocketSputterTimer <= 0) {
        pig.rocketSputterTimer = 0.22;
        this.events.push({
          kind: 'rocket_sputter',
          x: x - 10,
          y: y - 4,
          pigIndex: pig.index,
        });
      }
    }

    // Track real airtime & mud time for Podium badges
    if (this.phase === 'racing' && !pig.finished) {
      if (!pig.grounded && distToGround > 10) {
        pig.stats.airtimeSec += dtSec;
      }
      if (pig.grounded && pig.surface === 'mud') {
        pig.stats.mudSec += dtSec;
      }
    }

    // Finish crossing check
    if (!pig.finished && x >= this.track.finishX) {
      pig.finished = true;
      pig.finishTimeSec = this.raceElapsedSec;
      this.finishCounter += 1;
      pig.placement = this.finishCounter;
      pig.burrowing = false;
      pig.blinkWindup = 0;
      body.collisionFilter.mask = CAT_WORLD | CAT_HAY;

      if (this.firstFinishSec === null) {
        this.firstFinishSec = this.raceElapsedSec;
      }
      if (this.finishCounter === this.pigs.length) {
        this.allFinishSec = this.raceElapsedSec;
      }

      this.events.push({
        kind: 'pig_finish',
        x: this.track.finishX,
        y,
        pigIndex: pig.index,
        placement: pig.placement,
      });
    }

    if (pig.finished) {
      const targetRunoffX = this.track.finishX + 90 + (4 - (pig.placement ?? 1)) * 34;
      if (x < targetRunoffX) {
        Matter.Body.setVelocity(body, {
          x: Math.max(1.4, body.velocity.x * 0.985),
          y: body.velocity.y,
        });
      } else {
        Matter.Body.setVelocity(body, { x: body.velocity.x * 0.93, y: body.velocity.y });
      }
      this.applySelfRighting(pig, 0.055, 0);
      pig.prevVy = body.velocity.y;
      return;
    }

    const tangentX = Math.cos(pig.slopeRad);
    const tangentY = Math.sin(pig.slopeRad);
    const isUphill = pig.slopeRad < -0.04;
    const isDownhill = pig.slopeRad > 0.05;
    const progress = this.getPigProgress(pig);

    // ------------------------------------------------------------------
    // 1) Item Active Emitters & Passives (All 14 Physical Items!)
    // ------------------------------------------------------------------
    const hp = this.hyperPower;
    const cd = this.cdScale;

    if (itemId === 'slime') {
      // SLIME (Rank-Aware):
      // - 1st-2nd place: drops sticky green goo behind to slow chasers.
      // - 3rd-4th place: lobs a short green goo glob ahead to catch leaders + nozzle-recoil forward nudge!
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && pig.grounded && x > this.track.gateX + 45) {
        const baseCd = (2.25 - it * 0.62) * cd; // 2.87s (STICK) .. 1.63s (GLOB)
        pig.itemCooldown = this.rng.range(baseCd * 0.9, baseCd * 1.1);
        const rank = this.getPigRank(pig);
        const chasing = rank >= 3;

        let dropX = x - 14;
        if (chasing) {
          // Aim slightly ahead of nearest rival in front if within lob range, otherwise short lob ahead
          let lobX = x + 64 + it * 12;
          let bestAheadDx = 140;
          for (const other of this.pigs) {
            if (other.index === pig.index || other.finished) continue;
            const dx = other.body.position.x - x;
            if (dx >= 34 && dx <= bestAheadDx) {
              bestAheadDx = dx;
              lobX = other.body.position.x + 24;
            }
          }
          dropX = Math.min(this.track.finishX - 24, lobX);
        }

        const dropSample = sampleSurfaceAt(this.track, dropX);
        const dropY = sampleHeightAt(this.track.samples, this.track.sampleStep, dropX);

        // Nozzle recoil nudge forward (punchier while chasing in 3rd-4th!)
        const recoilKick = (chasing ? 0.56 : 0.30) * hp;
        Matter.Body.setVelocity(body, {
          x: Math.min(5.0 * hp, body.velocity.x + recoilKick),
          y: body.velocity.y,
        });

        if (this.slimePatches.length < 36 && dropSample.surface !== 'stream') {
          this.slimePatches.push({
            id: this.nextPhenomenonId++,
            x: dropX,
            y: dropY,
            slopeRad: dropSample.slopeRad,
            radius: chasing ? 32 : 30,
            ownerSlot: pig.slotIndex,
            slowFactor: Math.max(0.45, (0.64 + it * 0.09) - (this.chaosMode === 'hyper' ? 0.06 : 0)),
            age: 0,
            life: 14.5,
            maxLife: 14.5,
          });
          if (chasing) {
            this.counterStats.slimeLobs += 1;
          } else {
            this.counterStats.slimeDrops += 1;
          }
        }
        this.events.push({ kind: 'slime_drop', x: dropX, y: dropY - 2, pigIndex: pig.index });
      }
    } else if (itemId === 'bomb') {
      // BOMB: Rolling fuse bomb behind pig. SHORT (-1) = short close fuse, ROLL (+1) = longer rolling downhill fuse.
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 55) {
        pig.itemCooldown = this.rng.range(3.15, 3.85) * cd;
        if (this.bombs.length < 16) {
          const bx = x - 16;
          const by = y - 3;
          const fuse = (1.65 + it * 0.65) * (this.chaosMode === 'hyper' ? 0.82 : 1.0); // 1.0s (SHORT) .. 2.3s (ROLL)
          const bombBody = Matter.Bodies.circle(bx, by, 6.5, {
            density: 0.0022,
            friction: 0.05,
            frictionAir: 0.006,
            restitution: 0.42,
            label: `bomb:${this.nextPhenomenonId}`,
            collisionFilter: {
              group: 0,
              category: CAT_BOMB,
              mask: CAT_WORLD | CAT_HAY,
            },
          });
          Matter.Body.setVelocity(bombBody, {
            x: Math.max(-1.2, body.velocity.x * 0.35 - 0.55),
            y: -1.6 * (this.chaosMode === 'hyper' ? 1.15 : 1.0),
          });
          Matter.Composite.add(this.physics.engine.world, bombBody);
          this.bombs.push({
            id: this.nextPhenomenonId++,
            body: bombBody,
            ownerSlot: pig.slotIndex,
            fuseRemaining: fuse,
            maxFuse: fuse,
            age: 0,
          });
          this.counterStats.bombDrops += 1;
          this.events.push({ kind: 'bomb_drop', x: bx, y: by, pigIndex: pig.index });
        }
      }
    } else if (itemId === 'lasso') {
      // LASSO: Casts visible pixel rope onto rival ahead, yanks hard with ZERO-GLITCH pairwise bitmask pass-through!
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 50) {
        const maxRange = (175 + it * 45) * (this.chaosMode === 'hyper' ? 1.15 : 1.0); // 130 (YANK) .. 220 (REACH)
        let target: PigSimState | null = null;
        let bestDx = maxRange;
        for (const other of this.pigs) {
          if (other.index === pig.index || other.finished) continue;
          const dx = other.body.position.x - x;
          const dy = Math.abs(other.body.position.y - y);
          if (dx >= 45 && dx <= bestDx && dy < 76) {
            bestDx = dx;
            target = other;
          }
        }

        if (target) {
          pig.itemCooldown = this.rng.range(2.65, 3.25) * cd;
          // Disable mutual CAT_PIG bits so (Pig A, Target B) cleanly pass THROUGH each other!
          const key = pairKey(body.id, target.body.id);
          this.passThroughPairs.set(key, { pigA: pig, pigB: target, timer: 0.44 });
          this.setPigPairCollision(pig, target, false);

          const anchorResist = target.loadout.itemId === 'anchor' ? 0.42 : 1.0;
          const pullBoost = (2.05 - it * 0.35) * (0.55 + 0.45 * anchorResist) * hp;
          const yankBack = (1.45 - it * 0.28) * anchorResist * hp;

          Matter.Body.setVelocity(body, {
            x: Math.min(6.3 * hp, Math.max(body.velocity.x + pullBoost, 4.3 * hp)),
            y: Math.min(body.velocity.y, -2.05 * (this.chaosMode === 'hyper' ? 1.12 : 1.0)),
          });
          Matter.Body.setVelocity(target.body, {
            x: Math.max(0.45, target.body.velocity.x - yankBack),
            y: Math.min(target.body.velocity.y, -0.85 * anchorResist),
          });
          target.blinkWindup = 0;

          this.lassoLinks.push({
            id: this.nextPhenomenonId++,
            fromX: x + 8,
            fromY: y - 3,
            toX: target.body.position.x - 6,
            toY: target.body.position.y - 2,
            age: 0,
            maxLife: 0.3,
          });
          this.counterStats.lassoYanks += 1;
          this.events.push({ kind: 'lasso_yank', x: x + 10, y: y - 3, pigIndex: pig.index });
        } else {
          // No rival in range: light forward terrain/hay tug so leading Lasso stays responsive
          pig.itemCooldown = this.rng.range(2.4, 2.9) * cd;
          const hookX = x + 64;
          const hookY = sampleHeightAt(this.track.samples, this.track.sampleStep, hookX) - 6;
          Matter.Body.setVelocity(body, {
            x: Math.min(4.9 * hp, body.velocity.x + 0.72 * hp),
            y: Math.min(body.velocity.y, -0.5),
          });
          this.lassoLinks.push({
            id: this.nextPhenomenonId++,
            fromX: x + 8,
            fromY: y - 3,
            toX: hookX,
            toY: hookY,
            age: 0,
            maxLife: 0.22,
          });
          this.events.push({ kind: 'lasso_yank', x: x + 10, y: y - 3, pigIndex: pig.index, intensity: 0.55 });
        }
      }
    } else if (itemId === 'swap') {
      // SWAP: Chasing (2nd-4th) swaps positions with nearest rival ahead; disabled <18% and >92% finish!
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && progress >= 0.18 && progress <= 0.92 && !this.isLeadingPig(pig)) {
        const maxRange = (240 + it * 140) * (this.chaosMode === 'hyper' ? 1.2 : 1.0); // 100 (NEAR) .. 380 (FAR)
        let target: PigSimState | null = null;
        let bestDx = maxRange;
        for (const other of this.pigs) {
          if (other.index === pig.index || other.finished) continue;
          const otherProg = this.getPigProgress(other);
          if (otherProg > 0.92) continue; // Never swap someone right at the finish line!
          const dx = other.body.position.x - x;
          if (dx >= 34 && dx <= bestDx) {
            bestDx = dx;
            target = other;
          }
        }

        if (target) {
          const oldAx = x;
          const oldAy = y;
          const oldBx = target.body.position.x;
          const oldBy = target.body.position.y;

          const newAy = this.clampSafePosition(oldBx, pig.bodyHeight);
          const newBy = this.clampSafePosition(oldAx, target.bodyHeight);

          Matter.Body.setPosition(body, { x: oldBx, y: newAy });
          Matter.Body.setPosition(target.body, { x: oldAx, y: newBy });

          // Keep moderate forward momentum & zero erratic spin
          Matter.Body.setVelocity(body, {
            x: Math.max(2.3 * hp, Math.min(3.8 * hp, body.velocity.x)),
            y: -0.25,
          });
          Matter.Body.setVelocity(target.body, {
            x: Math.max(1.9, Math.min(3.5 * hp, target.body.velocity.x)),
            y: -0.25,
          });
          Matter.Body.setAngularVelocity(body, 0);
          Matter.Body.setAngularVelocity(target.body, 0);
          pig.blinkWindup = 0;
          target.blinkWindup = 0;

          // Pure-white imploding pixel circle/ring flash at BOTH swap points (0.18s)
          this.swapFlashes.push(
            { id: this.nextPhenomenonId++, x: oldAx, y: oldAy, age: 0, maxLife: 0.18 },
            { id: this.nextPhenomenonId++, x: oldBx, y: oldBy, age: 0, maxLife: 0.18 },
          );

          pig.itemCooldown = (11.5 + it * 2.5) * cd; // 9.0s (NEAR) .. 14.0s (FAR) => faster in HYPER!
          this.counterStats.swapTriggers += 1;
          this.events.push({ kind: 'swap_implode', x: oldBx, y: newAy, pigIndex: pig.index });
        }
      }
    } else if (itemId === 'flame') {
      pig.itemCooldown -= dtSec;
      // Creek water prevents venting flame thermals while inside the stream!
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 40 && pig.surface !== 'stream') {
        pig.itemCooldown = this.rng.range(2.1, 2.8) * cd;
        const colX = x - 18;
        const colBaseY = sampleHeightAt(this.track.samples, this.track.sampleStep, colX);
        if (this.thermalColumns.length < 28) {
          this.thermalColumns.push({
            id: this.nextPhenomenonId++,
            x: colX,
            baseY: colBaseY,
            width: 48 + it * 18,
            height: 110 - it * 14,
            strength: (1.05 - it * 0.28) * (this.chaosMode === 'hyper' ? 1.18 : 1.0),
            ownerSlot: pig.slotIndex,
            age: 0,
            life: 4.8,
            maxLife: 4.8,
          });
          this.counterStats.flameVents += 1;
          this.events.push({ kind: 'flame_vent', x: colX, y: colBaseY - 8, pigIndex: pig.index });
          // SYNERGY: Flame vents rapidly dry nearby Slime patches & ignite Bomb fuses faster!
          this.dryNearbySlime(colX, 52, 6.0);
          this.accelerateNearbyBombs(colX, 56, 0.75);
        }
      }
    } else if (itemId === 'magnet') {
      // MAGNET: Tugs wearer forward toward nearest rival within forward range & gently drags target back!
      const maxRange = (115 + it * 42) * (this.chaosMode === 'hyper' ? 1.15 : 1.0); // 73 (PULL) .. 157 (REACH)
      let target: PigSimState | null = null;
      let bestDx = maxRange;
      for (const other of this.pigs) {
        if (other.index === pig.index || other.finished) continue;
        const dx = other.body.position.x - x;
        const dy = Math.abs(other.body.position.y - y);
        if (dx > 18 && dx < bestDx && dy < 72) {
          bestDx = dx;
          target = other;
        }
      }
      if (target) {
        const pullMag = (0.00024 - it * 0.00007) * body.mass * hp; // PULL (-1) = stronger yank
        if (body.velocity.x < 3.55 * hp) {
          Matter.Body.applyForce(body, body.position, { x: pullMag, y: 0 });
        }
        Matter.Body.applyForce(target.body, target.body.position, {
          x: -0.00009 * target.body.mass * hp,
          y: 0,
        });
        this.magnetLinks.push({
          fromX: x + 10,
          fromY: y - 4,
          toX: target.body.position.x - 8,
          toY: target.body.position.y - 2,
        });
        pig.itemCooldown -= dtSec;
        if (pig.itemCooldown <= 0) {
          pig.itemCooldown = 0.45 * cd;
          this.counterStats.magnetTugs += 1;
          this.events.push({ kind: 'magnet_tug', x: x + 12, y: y - 4, pigIndex: pig.index });
        }
      }
    } else if (itemId === 'chili') {
      // CHILI: Dormant early, ignites automatically in the final stretch for a red-hot comeback sprint!
      const threshold = 0.72 - it * 0.08; // 0.80 (LATE) .. 0.64 (LONG)
      if (!pig.chiliActive && progress >= threshold) {
        pig.chiliActive = true;
        this.counterStats.chiliIgnites += 1;
        this.events.push({ kind: 'chili_ignite', x, y: y - 6, pigIndex: pig.index, intensity: 1.0 });
      }
      if (pig.chiliActive) {
        const thrust = (0.00072 - it * 0.00021) * body.mass * hp;
        const cap = (4.28 - it * 0.4) * hp;
        if (body.velocity.x < cap) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * thrust,
            y: Math.min(0, tangentY * thrust * 0.6),
          });
        }
        pig.itemCooldown -= dtSec;
        if (pig.itemCooldown <= 0) {
          pig.itemCooldown = 0.13 * cd;
          this.events.push({ kind: 'chili_steam', x: x + 10, y: y - 4, pigIndex: pig.index, intensity: 0.75 });
        }
      }
    } else if (itemId === 'fan') {
      // FAN: Self-thrust + strong rear gust pushing rivals (or lifting Gliders!)
      const selfPush = (0.00024 - it * 0.000085) * body.mass * hp; // PUSH (-1) stronger self-thrust
      if (body.velocity.x < (3.4 - it * 0.12) * hp) {
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * selfPush,
          y: tangentY * selfPush * 0.5,
        });
      }
      const gustPower = (0.00058 + it * 0.00024) * hp; // GUST (+1) stronger rear knockback
      for (const other of this.pigs) {
        if (other.index === pig.index || other.finished) continue;
        const behindDx = x - other.body.position.x;
        const dy = Math.abs(other.body.position.y - y);
        if (behindDx > 14 && behindDx < 96 && dy < 44) {
          if (other.loadout.itemId === 'glider') {
            // PHYSICAL COUNTER: Fan gust feeds extra lift to a trailing Glider!
            other.gliderOpen = true;
            Matter.Body.applyForce(other.body, other.body.position, {
              x: 0.00035 * other.body.mass * hp,
              y: -0.0012 * other.body.mass * hp,
            });
          } else {
            Matter.Body.applyForce(other.body, other.body.position, {
              x: -gustPower * other.body.mass,
              y: 0,
            });
          }
          if (pig.fanEmitTimer <= 0) {
            pig.fanEmitTimer = 0.45 * cd;
            this.counterStats.fanGusts += 1;
            this.events.push({ kind: 'fan_gust', x: x - 14, y, pigIndex: pig.index });
          }
        }
      }
    } else if (itemId === 'anchor') {
      // ANCHOR: Digs in on uphills/mud preventing backward slip!
      if (pig.grounded && (isUphill || pig.surface === 'mud')) {
        pig.anchorDropped = true;
        const gripBonus = (0.00042 - it * 0.00014) * body.mass * hp; // GRIP (-1) strongest uphill pull
        if (body.velocity.x < 3.0 * hp) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * gripBonus,
            y: tangentY * gripBonus * 0.75,
          });
        }
        if (body.velocity.x < 1.1 * hp) {
          Matter.Body.setVelocity(body, { x: 1.1 * hp, y: body.velocity.y });
        }
        if (pig.anchorDigTimer <= 0 && body.velocity.x > 0.7) {
          pig.anchorDigTimer = 0.55 * cd;
          this.events.push({ kind: 'anchor_dig', x: x - 8, y: groundY - 2, pigIndex: pig.index });
        }
      }
    } else if (itemId === 'balloon') {
      // BALLOON: Buoyant low-gravity float with brisk horizontal breeze drift!
      // Pops ONLY on true counters: Flame thermal, burning oil, Bumper ram, or Overpass bonk.
      if (!pig.balloonActive) {
        pig.balloonPoppedTimer -= dtSec;
        if (pig.balloonPoppedTimer <= 0) {
          pig.balloonActive = true;
        }
      }
      if (pig.balloonActive) {
        const lift = (0.00055 - it * 0.00015) * body.mass * (this.chaosMode === 'hyper' ? 1.12 : 1.0);
        const ceilingY = groundY - 62;
        if (y > ceilingY) {
          Matter.Body.applyForce(body, body.position, {
            x: body.velocity.x < 3.7 * hp ? 0.00024 * body.mass * hp : 0,
            y: -lift,
          });
        }
      }
    }

    // ------------------------------------------------------------------
    // 2) World Phenomenon Interactions (Slime, Slick Slope, Flame Thermals, Wind)
    // ------------------------------------------------------------------
    // Slime patch sticky goo check (bypassed by Blink/Glider/Flap/Spring while airborne, or Burrow)
    if (pig.grounded && !pig.burrowing) {
      for (const patch of this.slimePatches) {
        if (patch.ownerSlot === pig.slotIndex && patch.age < 0.55) continue;
        if (Math.abs(x - patch.x) <= patch.radius) {
          const wasClean = pig.slimeSlowTimer <= 0.1;
          pig.slimeSlowTimer = Math.max(pig.slimeSlowTimer, 1.4);
          pig.slimeSlowFactor = Math.min(pig.slimeSlowFactor, patch.slowFactor);
          if (wasClean) {
            this.counterStats.slimeHits += 1;
            this.events.push({ kind: 'slime_hit', x, y: groundY - 2, pigIndex: pig.index });
          }
          break;
        }
      }
    }

    // Track slick downhill surface ('oil') still rewards Skis & Kart!
    if (pig.grounded && pig.surface === 'oil') {
      if (itemId === 'skis') {
        const surgeStrength = (0.00142 - it * 0.00038) * body.mass * hp;
        if (body.velocity.x < (5.6 - it * 0.45) * hp) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * surgeStrength,
            y: tangentY * surgeStrength * 0.7,
          });
        }
        if (pig.skisSurgeTimer <= 0) {
          pig.skisSurgeTimer = 0.35 * cd;
          this.counterStats.skisOnSlick += 1;
          this.events.push({ kind: 'skis_surge', x, y: groundY - 2, pigIndex: pig.index });
        }
      }
    }

    // Flame thermal updraft interactions
    let inThermal: ThermalColumn | null = null;
    for (const col of this.thermalColumns) {
      if (col.ownerSlot === pig.slotIndex && col.age < 0.35) continue;
      const inX = Math.abs(x - col.x) <= col.width * 0.52;
      const inY = y <= col.baseY + 8 && y >= col.baseY - col.height;
      if (inX && inY) {
        inThermal = col;
        break;
      }
    }

    if (inThermal) {
      if (itemId === 'glider') {
        pig.gliderOpen = true;
        const liftForce = (0.00215 - it * 0.00042) * inThermal.strength * body.mass * hp;
        const glideForward = (0.00105 + it * 0.00035) * inThermal.strength * body.mass * hp;
        if (body.velocity.y > -3.8 * (this.chaosMode === 'hyper' ? 1.12 : 1.0) && distToGround < 86) {
          Matter.Body.applyForce(body, body.position, {
            x: glideForward,
            y: -liftForce,
          });
        }
        if (pig.flameHitCooldown <= 0) {
          pig.flameHitCooldown = 0.55;
          this.counterStats.gliderInThermal += 1;
          this.events.push({ kind: 'glider_thermal', x, y, pigIndex: pig.index });
        }
      } else if (pig.flameHitCooldown <= 0) {
        pig.flameHitCooldown = 0.7;
        pig.blinkWindup = 0;
        this.counterStats.flameJostles += 1;
        this.popPigBalloon(pig);
        Matter.Body.setVelocity(body, {
          x: Math.max(0.5, body.velocity.x - 0.95 * inThermal.strength),
          y: Math.min(body.velocity.y, -1.85 * inThermal.strength),
        });
        Matter.Body.setAngularVelocity(body, body.angularVelocity - 0.12 * inThermal.strength);
        this.events.push({ kind: 'flame_jostle', x, y, pigIndex: pig.index });
      }
    }

    // Glider natural airtime deployment (balanced ceiling + stall drag so aerial meta is fun, not unstoppable!)
    if (itemId === 'glider' && !pig.grounded && distToGround > 14 && body.velocity.y > -0.35) {
      pig.gliderOpen = true;
      const altitudeFactor = distToGround > 74 ? 0.35 : 1.0;
      const liftCancel = (0.00068 - it * 0.00022) * body.mass * altitudeFactor * (this.chaosMode === 'hyper' ? 1.1 : 1.0);
      const swoopForward = (0.0004 + it * 0.00018) * body.mass * hp;
      const glideDrag = body.velocity.x > 3.7 * hp ? -0.00018 * body.mass : 0;
      Matter.Body.applyForce(body, body.position, {
        x: (body.velocity.x < 4.4 * hp ? swoopForward : 0) + glideDrag,
        y: -liftCancel,
      });
      if (pig.flameHitCooldown <= 0) {
        pig.flameHitCooldown = 0.85;
        this.counterStats.gliderAirborne += 1;
      }
    }

    // WIND ZONE: Upper-air headwind gust visibly stalls airborne flyers, open Gliders, Balloons, AND firing/airborne Rockets!
    for (const wz of this.track.windZones) {
      if (x >= wz.startX && x <= wz.endX) {
        if (pig.windHowlTimer <= 0) {
          pig.windHowlTimer = 0.95;
          this.events.push({ kind: 'wind_gust', x, y: y - 16, pigIndex: pig.index, intensity: wz.strength });
        }
        const rocketExposed = moveId === 'rocket' && (pig.burstRemaining > 0 || !pig.grounded);
        const exposedToWind =
          (!pig.grounded && distToGround > 13) || pig.gliderOpen || pig.balloonActive || rocketExposed;
        if (exposedToWind && !pig.burrowing) {
          let drag = 0.00038 * wz.strength;
          if (pig.gliderOpen) drag += 0.00072 * wz.strength;
          if (pig.balloonActive) drag += 0.00048 * wz.strength;
          if (rocketExposed) drag += 0.00062 * wz.strength;
          if (body.velocity.x > (pig.gliderOpen ? 0.1 : 0.65)) {
            Matter.Body.applyForce(body, body.position, {
              x: -drag * body.mass,
              y: (pig.gliderOpen ? 0.00048 : 0.00018) * body.mass,
            });
          }
          if (body.velocity.x > 1.55 && (pig.gliderOpen || pig.balloonActive || rocketExposed)) {
            Matter.Body.setVelocity(body, {
              x: body.velocity.x * (pig.gliderOpen ? 0.974 : rocketExposed ? 0.982 : 0.985),
              y: body.velocity.y,
            });
          }
          if (pig.mudEmitTimer <= 0) {
            pig.mudEmitTimer = 0.35;
            this.counterStats.windDrags += 1;
          }
        }
        break;
      }
    }

    // ------------------------------------------------------------------
    // 3) Ground Surface Damping (Mud, Stream, Slick, Ramp, Cobble, Slime)
    // ------------------------------------------------------------------
    const mudResBase =
      moveId === 'trot'
        ? 0.86 - mt * 0.14
        : moveId === 'burrow'
          ? 0.88
          : moveId === 'flap'
            ? 0.78
            : moveId === 'roll'
              ? 0.58
              : moveId === 'wheel'
                ? 0.42 - mt * 0.24
                : moveId === 'kart'
                  ? 0.48 + mt * 0.14
                  : moveId === 'rocket'
                    ? 0.26
                    : moveId === 'spring'
                      ? 0.48
                      : moveId === 'blink'
                        ? 0.36
                        : 0.42;

    if (pig.grounded) {
      let surfaceDamp = 0.013;
      if (pig.surface === 'mud') {
        surfaceDamp = 0.075 * (1 - Math.max(0.1, Math.min(0.95, mudResBase)) * 0.62);
      } else if (pig.surface === 'stream') {
        // Shallow Creek: Skis & Flap skim smoothly; heavy Roll drags; normal pigs splash moderately
        if (itemId === 'skis' || moveId === 'flap') {
          surfaceDamp = 0.004;
          if (itemId === 'skis' && body.velocity.x < 4.35 * hp) {
            Matter.Body.applyForce(body, body.position, {
              x: tangentX * 0.00052 * body.mass * hp,
              y: 0,
            });
          }
        } else if (moveId === 'roll') {
          surfaceDamp = 0.052;
        } else {
          surfaceDamp = 0.025;
        }
      } else if (pig.surface === 'oil') {
        surfaceDamp = itemId === 'skis' ? 0.0008 : 0.0015;
      } else if (pig.surface === 'wood_ramp') {
        surfaceDamp = 0.004;
      } else if (pig.surface === 'cobble') {
        surfaceDamp = 0.017;
      }
      if (moveId === 'roll' && pig.surface !== 'stream') {
        surfaceDamp *= 0.65;
      }

      // Temporary sticky green Slime slow drag (~1.4s; slightly stickier for Kart)
      if (pig.slimeSlowTimer > 0) {
        const kartPenalty = moveId === 'kart' ? 1.2 : 1.0;
        surfaceDamp += (1 - pig.slimeSlowFactor) * 0.088 * kartPenalty;
        if (pig.slimeDripTimer <= 0 && body.velocity.x > 0.5) {
          pig.slimeDripTimer = 0.24;
          this.events.push({ kind: 'slime_drip', x: x - 4, y: groundY - 2, pigIndex: pig.index });
        }
      }

      Matter.Body.setVelocity(body, {
        x: body.velocity.x * (1 - surfaceDamp),
        y: body.velocity.y,
      });

      if (pig.surface === 'mud' && body.velocity.x > 0.9 && pig.mudEmitTimer <= 0) {
        pig.mudEmitTimer = 0.14;
        this.events.push({
          kind: 'mud_splash',
          x: x - 6,
          y: groundY - 2,
          pigIndex: pig.index,
          intensity: Math.min(1, body.velocity.x / 3.5),
        });
      } else if (pig.surface === 'stream' && body.velocity.x > 0.85 && pig.mudEmitTimer <= 0) {
        pig.mudEmitTimer = 0.16;
        this.counterStats.streamSplashes += 1;
        this.events.push({
          kind: 'water_splash',
          x: x - 5,
          y: groundY - 2,
          pigIndex: pig.index,
          intensity: Math.min(1, body.velocity.x / 3.5),
        });
      }
    }

    if (pig.grounded && pig.surface === 'oil' && isDownhill) {
      const oilPush =
        Math.sin(pig.slopeRad) *
        body.mass *
        (itemId === 'skis' ? 0.00145 : moveId === 'kart' ? 0.00135 : 0.0011) *
        hp;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * oilPush,
        y: tangentY * oilPush,
      });
    }

    const skisUphillMod =
      itemId === 'skis' && isUphill && pig.surface !== 'oil'
        ? 0.9 + it * 0.06
        : 1.0;

    // ------------------------------------------------------------------
    // 4) 9 Tunable Moves Propulsion
    // ------------------------------------------------------------------
    switch (moveId) {
      case 'trot':
        this.stepTrot(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'rocket':
        this.stepRocket(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'spring':
        this.stepSpring(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'roll':
        this.stepRoll(pig, tangentX, tangentY, isUphill, isDownhill, mt, skisUphillMod);
        break;
      case 'burrow':
        this.stepBurrow(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'wheel':
        this.stepWheel(pig, tangentX, tangentY, isUphill, isDownhill, mt, skisUphillMod);
        break;
      case 'flap':
        this.stepFlap(pig, dtSec, distToGround, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'blink':
        this.stepBlink(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'kart':
        this.stepKart(pig, dtSec, tangentX, tangentY, isUphill, isDownhill, mt, skisUphillMod);
        break;
    }

    // ------------------------------------------------------------------
    // 5) Gentle Self-Righting & Anti-Stall Failsafe
    // ------------------------------------------------------------------
    if (moveId !== 'roll') {
      let righting = moveId === 'spring' ? 0.068 : moveId === 'kart' ? 0.08 : 0.062;
      if (itemId === 'bumper' && it > 0) {
        righting += it * 0.018;
      }
      if (pig.gliderOpen || moveId === 'flap') {
        righting = 0.095;
      }
      this.applySelfRighting(pig, righting, pig.grounded ? pig.slopeRad * 0.65 : 0);
    }

    if (x > pig.stallAnchorX + 16) {
      pig.stallAnchorX = x;
      pig.stallTimer = 0;
    } else if (body.velocity.x < 0.55) {
      pig.stallTimer += dtSec;
      if (pig.stallTimer >= 2.3) {
        pig.stallTimer = 0;
        pig.blinkWindup = 0;
        pig.stallAnchorX = x;
        const nearOverpass = this.track.overpasses.some(
          (op) => x >= op.startX - 45 && x <= op.endX + 20,
        );
        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 2.3, 2.75),
          y: nearOverpass ? -0.5 : -4.2,
        });
        Matter.Body.setAngularVelocity(body, -Math.sin(body.angle) * 0.14);
        this.events.push({
          kind: 'struggle_hop',
          x,
          y: y + 6,
          pigIndex: pig.index,
        });
      }
    } else {
      pig.stallTimer = Math.max(0, pig.stallTimer - dtSec * 0.6);
    }

    // Safety clamps (zero NaN / explosions)
    const maxVx = this.chaosMode === 'hyper' ? 10.6 : 8.8;
    const minVy = this.chaosMode === 'hyper' ? -10.8 : -9.5;
    const maxVy = this.chaosMode === 'hyper' ? 11.4 : 10.5;
    const clampedVx = Math.max(-3.8, Math.min(maxVx, body.velocity.x));
    const clampedVy = Math.max(minVy, Math.min(maxVy, body.velocity.y));
    if (clampedVx !== body.velocity.x || clampedVy !== body.velocity.y) {
      Matter.Body.setVelocity(body, { x: clampedVx, y: clampedVy });
    }
    const maxAngVel = moveId === 'roll' ? 0.34 : 0.22;
    if (Math.abs(body.angularVelocity) > maxAngVel) {
      Matter.Body.setAngularVelocity(body, Math.sign(body.angularVelocity) * maxAngVel);
    }
    if (body.position.y < this.track.minY - 220) {
      Matter.Body.setPosition(body, { x: body.position.x, y: this.track.minY - 220 });
      Matter.Body.setVelocity(body, { x: body.velocity.x, y: Math.max(0, body.velocity.y) });
    }

    pig.prevVy = body.velocity.y;
  }

  /** 1) Trot — Tune GRIP (-1) <-> PACE (+1) */
  private stepTrot(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    if (!pig.grounded) return;

    const hp = this.hyperPower;
    const mudGrip = 0.92 - mt * 0.12;
    const surfaceGrip = pig.surface === 'oil' ? 0.34 : pig.surface === 'mud' ? mudGrip : 1.0;
    const uphillStr = (1.68 - mt * 0.24) * skisMod;
    const flatSpeed = (3.24 + mt * 0.24) * hp;
    const targetSpeed = isUphill ? flatSpeed * (0.95 - mt * 0.04) : flatSpeed;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00112 * uphillStr * hp : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00062 * hp * (0.3 + speedGap * 0.45) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.85,
      });
    }

    pig.trotTimer -= dtSec;
    if (pig.trotTimer <= 0) {
      pig.trotTimer = (0.155 - mt * 0.02) * this.cdScale;
      if (body.velocity.x < targetSpeed * 1.02) {
        const kick = (isUphill ? 0.26 - mt * 0.04 : 0.16 + mt * 0.03) * surfaceGrip * hp;
        Matter.Body.setVelocity(body, {
          x: body.velocity.x + tangentX * kick,
          y: body.velocity.y + Math.min(-0.08, tangentY * kick),
        });
      }
    }
  }

  /** 2) Rocket — Tune BLAST (-1: big dramatic bursts) <-> BURN (+1: rapid chugs) with real environmental counters */
  private stepRocket(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;
    const u = (mt + 1) * 0.5; // 0 = BLAST (notch 1), 1 = BURN (notch 5)
    const isWet = pig.rocketWetTimer > 0;

    // Entering water already zeroes burstRemaining & locks out ignition for 1.4s!
    if (isWet) {
      pig.burstRemaining = 0;
    }

    if (pig.grounded && pig.burstRemaining <= 0) {
      const grip = pig.surface === 'oil' ? 0.3 : pig.surface === 'mud' ? 0.42 : 1.0;
      const uphillComp = isUphill
        ? Math.abs(Math.sin(pig.slopeRad)) * (0.00084 + u * 0.00018) * skisMod * hp
        : 0;
      const speedGap = Math.max(0, (2.42 + u * 0.1) * hp - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.00044 * hp * (0.32 + speedGap * 0.45) * grip + uphillComp * grip) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    if (isWet && pig.rocketSputterTimer <= 0) {
      pig.rocketSputterTimer = 0.24;
      this.events.push({
        kind: 'rocket_sputter',
        x: body.position.x - 10,
        y: body.position.y - 4,
        pigIndex: pig.index,
      });
    }

    if (pig.burstRemaining > 0 && !isWet) {
      pig.burstRemaining = Math.max(0, pig.burstRemaining - dtSec);
      const clampedAngle = Math.max(
        -0.38,
        Math.min(0.32, Math.atan2(Math.sin(body.angle), Math.cos(body.angle))),
      );
      const underOverpass = this.track.overpasses.some(
        (op) => body.position.x >= op.startX - 10 && body.position.x <= op.endX + 10,
      );
      const thrustAngle = clampedAngle - (underOverpass ? 0.14 : 0.03);

      let thrustMag = (0.00134 - u * 0.00015) * body.mass * hp;
      let capVx = (4.65 - u * 0.55) * hp; // 4.65 (BLAST) .. 4.10 (BURN)

      // MUD Counter: heavy mud drag noticeably cuts rocket forward acceleration!
      if (pig.grounded && pig.surface === 'mud') {
        thrustMag *= 0.54;
        capVx *= 0.78;
      }

      if (body.velocity.x < capVx) {
        Matter.Body.applyForce(body, body.position, {
          x: Math.cos(thrustAngle) * thrustMag,
          y: Math.sin(thrustAngle) * thrustMag,
        });
      }

      // OVERPASS Counter: firing rockets underneath risks pitching up and bonking the timber beams!
      if (underOverpass) {
        Matter.Body.setAngularVelocity(body, body.angularVelocity - 0.0065);
      } else if (pig.surface === 'wood_ramp' || !pig.grounded) {
        Matter.Body.setAngularVelocity(body, body.angularVelocity - (0.0024 - u * 0.001));
      }

      // SYNERGY: Dry Rocket jet exhaust dries nearby Slime & ignites Bomb fuses faster!
      this.dryNearbySlime(body.position.x - 10, 38, dtSec * 5.0);
      this.accelerateNearbyBombs(body.position.x - 10, 42, dtSec * 2.5);
    } else if (!isWet) {
      pig.actionCooldown -= dtSec;
      if (pig.actionCooldown <= 0) {
        // BLAST (u=0): 0.70s burst + 3.35s cooldown (~4.05s cycle)
        // BURN  (u=1): 0.30s burst + 0.78s cooldown (~1.08s cycle -> ~3.7x faster firing cadence!)
        pig.burstRemaining = 0.7 - u * 0.4;
        const baseCd = (3.35 - u * 2.57) * this.cdScale;
        pig.actionCooldown = this.rng.range(baseCd * 0.92, baseCd * 1.08);
        pig.rocketBurstCount += 1;

        // Brisk ignition chug pulse for BURN (trimmed peak speed)
        if (u > 0.25 && body.velocity.x < 4.15 * hp) {
          const chugKick = (isUphill ? 0.2 : 0.13) * u * (pig.surface === 'mud' ? 0.55 : 1.0) * hp;
          Matter.Body.setVelocity(body, {
            x: body.velocity.x + tangentX * chugKick,
            y: body.velocity.y + Math.min(0, tangentY * chugKick * 0.6),
          });
        }

        // intensity encodes BLAST (1.0) vs rapid BURN (0.35) so Foley & flame puffs feel distinct!
        this.events.push({
          kind: 'rocket_burst',
          x: body.position.x - 10,
          y: body.position.y - 3,
          pigIndex: pig.index,
          intensity: 1.0 - u * 0.65,
        });
      }
    }
  }

  /** 3) Spring — Tune HIGH (-1) <-> LONG (+1) */
  private stepSpring(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;
    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.52 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00075 * skisMod * hp : 0;
      const speedGap = Math.max(0, (2.34 + mt * 0.16) * hp - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.0004 * hp * (0.3 + speedGap * 0.42) * grip + uphillComp) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.78,
        });
      }

      if (pig.actionCooldown <= 0 && pig.jumpSuppressTimer <= 0) {
        const inMudOrCobble = pig.surface === 'mud' || pig.surface === 'cobble';
        const baseVx = inMudOrCobble ? 3.12 : isUphill ? 2.6 : 2.94;
        const baseVy = inMudOrCobble ? -4.1 : isUphill ? -3.85 : -3.55;
        const hopVx = (baseVx + mt * 0.18) * hp;
        const hopVy = (baseVy + mt * 0.6) * (this.chaosMode === 'hyper' ? 1.12 : 1.0);

        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 0.45 * hp, hopVx),
          y: Math.min(body.velocity.y - 1.05, hopVy),
        });
        Matter.Body.setAngularVelocity(body, -0.045);
        pig.hopStretch = 1.0;

        const baseCd = (0.96 - mt * 0.24) * this.cdScale;
        pig.actionCooldown = this.rng.range(baseCd * 0.9, baseCd * 1.1);

        this.events.push({
          kind: 'spring_hop',
          x: body.position.x,
          y: body.position.y + 8,
          pigIndex: pig.index,
        });
      }
    } else if (body.velocity.x < 2.2 * hp) {
      Matter.Body.applyForce(body, body.position, { x: 0.00024 * body.mass * hp, y: 0 });
    }
  }

  /** 4) Roll — Tune HEAVY (-1) <-> QUICK (+1) */
  private stepRoll(
    pig: PigSimState,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    isDownhill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    if (!pig.grounded) return;

    const hp = this.hyperPower;
    const targetSpin = (isDownhill ? 0.27 : isUphill ? 0.15 + mt * 0.03 : 0.21) * (this.chaosMode === 'hyper' ? 1.15 : 1.0);
    if (body.angularVelocity < targetSpin) {
      Matter.Body.setAngularVelocity(body, body.angularVelocity + 0.017 * hp);
    }

    const surfaceGrip =
      pig.surface === 'oil' ? 0.56 : pig.surface === 'stream' ? 0.52 : pig.surface === 'mud' ? 0.7 : 1.0;
    const uphillStr = (0.96 + mt * 0.28) * skisMod;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00076 * uphillStr * hp : 0;
    const slopeMult = isDownhill ? 1.68 - mt * 0.25 : isUphill ? uphillStr : 1.08;
    const targetSpeed =
      (isDownhill
        ? 4.6 - mt * 0.38
        : isUphill
          ? 2.52 + mt * 0.34
          : 3.18) * hp;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f =
        (0.00068 * hp * (0.32 + speedGap * 0.45) * surfaceGrip * slopeMult + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.8,
      });
    }
  }

  /** 5) Burrow (Mole Snout Helmet) — Tune DEEP (-1) <-> QUICK (+1) */
  private stepBurrow(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;
    const canDigHere =
      pig.grounded && pig.surface !== 'stream' && pig.surface !== 'wood_ramp';

    if (pig.burrowing) {
      pig.burrowTimer -= dtSec;
      if (!canDigHere || pig.burrowTimer <= 0) {
        pig.burrowing = false;
        body.collisionFilter.mask = (body.collisionFilter.mask ?? CAT_WORLD) | CAT_HAY;
        pig.actionCooldown = (this.rng.range(1.75, 2.35) - mt * 0.35) * this.cdScale;
        if (pig.surface === 'stream' || pig.surface === 'wood_ramp') {
          Matter.Body.setVelocity(body, { x: Math.max(1.8 * hp, body.velocity.x), y: -1.4 });
        }
      } else {
        const burrowSpeed = (3.05 + mt * 0.18) * hp;
        const speedGap = Math.max(0, burrowSpeed - body.velocity.x);
        const f =
          (0.00062 * hp * (0.35 + speedGap * 0.48) + (isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00105 * hp : 0)) *
          body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.85,
        });
        if (pig.mudEmitTimer <= 0) {
          pig.mudEmitTimer = 0.16;
          this.events.push({
            kind: 'burrow_dig',
            x: body.position.x + 8,
            y: body.position.y + 6,
            pigIndex: pig.index,
          });
        }
        return;
      }
    } else {
      pig.actionCooldown -= dtSec;
      if (pig.actionCooldown <= 0 && canDigHere && body.position.x > this.track.gateX + 40) {
        pig.burrowing = true;
        pig.burrowTimer = 1.55 - mt * 0.4;
        body.collisionFilter.mask = (body.collisionFilter.mask ?? (CAT_WORLD | CAT_HAY)) & ~CAT_HAY;
        this.counterStats.burrowDives += 1;
        this.events.push({
          kind: 'burrow_dig',
          x: body.position.x + 6,
          y: body.position.y + 6,
          pigIndex: pig.index,
        });
        return;
      }
    }

    if (!pig.grounded) return;
    const grip = pig.surface === 'oil' ? 0.34 : pig.surface === 'mud' ? 0.68 : 1.0;
    const flatSpeed = (2.86 + mt * 0.28) * hp;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0009 * skisMod * hp : 0;
    const speedGap = Math.max(0, flatSpeed - body.velocity.x);
    if (speedGap > 0) {
      const f = (0.00052 * hp * (0.3 + speedGap * 0.45) * grip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.82,
      });
    }
  }

  /** 6) Wheel (Spoked Farm Cart Wheel) — Tune TORQUE (-1) <-> TOP (+1) */
  private stepWheel(
    pig: PigSimState,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    isDownhill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    if (!pig.grounded) return;

    const hp = this.hyperPower;
    const mudGrip = 0.4 - mt * 0.18;
    const surfaceGrip =
      pig.surface === 'mud'
        ? mudGrip
        : pig.surface === 'oil'
          ? 0.42
          : pig.surface === 'cobble'
            ? 1.08
            : pig.surface === 'wood_ramp'
              ? 1.12
              : 1.0;

    const topFlat = (3.28 + mt * 0.28) * hp;
    const targetSpeed = isDownhill
      ? topFlat * 1.16
      : isUphill
        ? (2.78 - mt * 0.26) * hp
        : topFlat;

    const uphillStr = (1.35 - mt * 0.32) * skisMod;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00094 * uphillStr * hp : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00064 * hp * (0.34 + speedGap * 0.46) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.82,
      });
    }
  }

  /** 7) Flap (Cardboard Farm Wings) — Tune SKIM (-1) <-> DART (+1) */
  private stepFlap(
    pig: PigSimState,
    dtSec: number,
    distToGround: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;
    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const speedGap = Math.max(0, 2.55 * hp - body.velocity.x);
      if (speedGap > 0) {
        const f =
          (0.00044 * hp * (0.3 + speedGap * 0.45) +
            (isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0008 * skisMod * hp : 0)) *
          body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    const lowEnough = distToGround < 14;
    if (pig.actionCooldown <= 0 && lowEnough) {
      const dartVx = (2.94 + mt * 0.26) * hp;
      const skimVy = (-1.68 + mt * 0.22) * (this.chaosMode === 'hyper' ? 1.12 : 1.0);
      Matter.Body.setVelocity(body, {
        x: Math.max(body.velocity.x + 0.42 * hp, dartVx),
        y: Math.min(body.velocity.y, skimVy),
      });
      pig.hopStretch = 0.85;
      const baseCd = (0.54 - mt * 0.08) * this.cdScale;
      pig.actionCooldown = baseCd;
      this.events.push({
        kind: 'flap_wing',
        x: body.position.x - 4,
        y: body.position.y + 4,
        pigIndex: pig.index,
        intensity: 0.55,
      });
    } else if (!pig.grounded && distToGround < 18 && body.velocity.y > 0) {
      const cushion = (0.00058 - mt * 0.00018) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: body.velocity.x < 3.05 * hp ? 0.00018 * body.mass * hp : 0,
        y: -cushion,
      });
    }
  }

  /** 8) Blink (Anime Instant Transmission) — Tune FAR (-1: ~155u long warps) <-> QUICK (+1: crisp short hops) */
  private stepBlink(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;

    // Brief subtle post-warp landing recovery beat (~0.22s)
    if (pig.blinkRecoverTimer > 0) {
      Matter.Body.setVelocity(body, {
        x: body.velocity.x * 0.94,
        y: body.velocity.y,
      });
      return;
    }

    // Active crouch windup (~0.30s) before instant forward warp!
    if (pig.blinkWindup > 0) {
      pig.blinkWindup -= dtSec;
      Matter.Body.setVelocity(body, {
        x: body.velocity.x * 0.9,
        y: body.velocity.y,
      });
      if (pig.blinkWindup <= 0) {
        const fromX = body.position.x;
        const fromY = body.position.y;
        // FAR (mt=-1) => ~160u, Neutral (mt=0) => ~108u, QUICK (mt=+1) => ~56u
        let warpDist = (108 - mt * 52) * (this.chaosMode === 'hyper' ? 1.18 : 1.0);

        // HILL Counter: reduce warp distance when blinking uphill!
        const probeX = Math.min(this.track.finishX + 18, fromX + warpDist);
        const fromGroundY = sampleHeightAt(this.track.samples, this.track.sampleStep, fromX);
        const probeGroundY = sampleHeightAt(this.track.samples, this.track.sampleStep, probeX);
        if (isUphill || probeGroundY < fromGroundY - 7) {
          warpDist *= 0.72;
        }

        const targetX = Math.min(this.track.finishX + 18, fromX + warpDist);
        const safeY = this.clampSafePosition(targetX, pig.bodyHeight);
        const targetSample = sampleSurfaceAt(this.track, targetX);

        // MUD & SLIME Landing Counter: heavier momentum drag when warping directly into mud or slime!
        const landedOnSlime = this.slimePatches.some(
          (p) => Math.abs(targetX - p.x) <= p.radius + 4,
        );
        const landedInMuck = targetSample.surface === 'mud' || landedOnSlime;

        Matter.Body.setPosition(body, { x: targetX, y: safeY });
        Matter.Body.setAngle(body, targetSample.slopeRad * 0.45);
        Matter.Body.setAngularVelocity(body, 0);

        const exitVx = landedInMuck
          ? Math.max(0.75, Math.min(1.45 * hp, body.velocity.x * 0.45))
          : Math.max(1.75 * hp, Math.min(2.85 * hp, body.velocity.x + 0.15 * hp));
        Matter.Body.setVelocity(body, {
          x: exitVx,
          y: -0.25,
        });

        if (landedOnSlime) {
          pig.slimeSlowTimer = Math.max(pig.slimeSlowTimer, 1.4);
          pig.slimeSlowFactor = Math.min(pig.slimeSlowFactor, 0.6);
        }

        pig.blinkRecoverTimer = 0.22;

        this.blinkTrails.push({
          id: this.nextPhenomenonId++,
          fromX,
          fromY,
          toX: targetX,
          toY: safeY,
          accentHex: pig.accentHex,
          age: 0,
          maxLife: 0.36,
        });
        this.counterStats.blinkWarps += 1;
        this.events.push({ kind: 'blink_warp', x: targetX, y: safeY, pigIndex: pig.index });

        // Fair proportional cooldown: FAR ~5.50s, Neutral ~4.35s, QUICK ~3.20s (faster in HYPER!)
        const baseCd = (4.35 - mt * 1.15) * this.cdScale;
        pig.actionCooldown = this.rng.range(baseCd * 0.92, baseCd * 1.08);
      }
      return;
    }

    pig.actionCooldown -= dtSec;
    if (pig.actionCooldown <= 0 && body.position.x > this.track.gateX + 42) {
      pig.blinkWindup = 0.3;
      return;
    }

    // Modest base trot between warps
    if (!pig.grounded) return;
    const grip = pig.surface === 'oil' ? 0.34 : pig.surface === 'mud' ? 0.5 : 1.0;
    const flatSpeed = (2.08 + mt * 0.14) * hp;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0008 * skisMod * hp : 0;
    const speedGap = Math.max(0, flatSpeed - body.velocity.x);
    if (speedGap > 0) {
      const f = (0.00044 * hp * (0.3 + speedGap * 0.44) * grip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.82,
      });
    }
  }

  /** 9) Kart (Mini Farm Kart) — Tune TURBO (-1: punchier slope/ramp turbo) <-> GRIP (+1: steadier mud/hills) */
  private stepKart(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    isDownhill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    const hp = this.hyperPower;
    const hyperChargeMult = this.chaosMode === 'hyper' ? 1.45 : 1.0;

    // Charge Mini-Turbo when riding down slopes or slick terrain!
    if (pig.grounded && pig.kartTurboTimer <= 0) {
      const chargeRate =
        pig.surface === 'oil'
          ? 0.95
          : isDownhill
            ? 0.68
            : pig.surface === 'wood_ramp'
              ? 0.55
              : 0;
      if (chargeRate > 0) {
        pig.kartCharge = Math.min(
          1,
          pig.kartCharge + chargeRate * dtSec * (1.1 - mt * 0.18) * hyperChargeMult,
        );
        if (pig.kartCharge > 0.28 && pig.kartSparkTimer <= 0) {
          pig.kartSparkTimer = 0.12;
          this.events.push({
            kind: 'kart_spark',
            x: body.position.x - 10,
            y: body.position.y + 6,
            pigIndex: pig.index,
          });
        }
      } else {
        pig.kartCharge = Math.max(0, pig.kartCharge - dtSec * 0.16);
      }

      if (pig.kartCharge >= 1) {
        pig.kartCharge = 0;
        pig.kartTurboTimer = 0.95 - mt * 0.2; // 1.15s (TURBO) .. 0.75s (GRIP)
        const kick = (1.15 - mt * 0.3) * hp; // 1.45 (TURBO) .. 0.85 (GRIP)
        Matter.Body.setVelocity(body, {
          x: Math.min((5.2 - mt * 0.4) * hp, body.velocity.x + kick),
          y: body.velocity.y,
        });
        this.counterStats.kartTurbos += 1;
        this.events.push({
          kind: 'kart_turbo',
          x: body.position.x - 10,
          y: body.position.y + 4,
          pigIndex: pig.index,
          intensity: 1.0 - (mt + 1) * 0.25,
        });
      }
    }

    if (!pig.grounded) return;

    // Softened mud penalty: mud clearly slows Kart down as its weakness, but Kart steadily powers through!
    const mudGrip = 0.58 + mt * 0.12; // 0.46 (TURBO) .. 0.70 (GRIP)
    const surfaceGrip =
      pig.surface === 'mud'
        ? mudGrip
        : pig.surface === 'oil'
          ? 0.72
          : pig.surface === 'wood_ramp'
            ? 1.14
            : 1.0;

    const turboActive = pig.kartTurboTimer > 0;
    const baseFlat = (3.24 - mt * 0.1) * hp;
    const targetSpeed = turboActive
      ? (4.75 - mt * 0.38) * hp
      : isDownhill
        ? baseFlat * (1.2 - mt * 0.05)
        : isUphill
          ? (2.58 + mt * 0.32) * hp
          : baseFlat;

    const uphillStr = (1.28 + mt * 0.24) * skisMod;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0009 * uphillStr * hp : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const accelBase = (turboActive ? 0.00092 : 0.00062) * hp;
      const f = (accelBase * (0.34 + speedGap * 0.46) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.82,
      });
    }
  }

  private applySelfRighting(pig: PigSimState, strength: number, targetAngle = 0): void {
    const body = pig.body;
    const diff = body.angle - targetAngle;
    const uprightErr = Math.atan2(Math.sin(diff), Math.cos(diff));
    const restoring = -uprightErr * strength - body.angularVelocity * (strength * 2.8);
    Matter.Body.setAngularVelocity(
      body,
      body.angularVelocity + Math.max(-0.08, Math.min(0.08, restoring)),
    );
  }

  private checkFinishAndWrap(): void {
    if (this.phase !== 'racing') return;

    const allFinished = this.finishCounter >= this.pigs.length;
    if (this.waitForAllFinish) {
      if (allFinished) {
        this.finalizeRace();
      }
      return;
    }

    const doneAfterAll =
      allFinished &&
      this.allFinishSec !== null &&
      this.raceElapsedSec - this.allFinishSec >= POST_ALL_FINISH_DELAY_SEC;

    const middleSegmentCount = Math.max(6, this.track.zones.length - 2);
    const scaledWrapSec = Math.max(
      POST_FIRST_FINISH_WRAP_SEC,
      POST_FIRST_FINISH_WRAP_SEC * (middleSegmentCount / 10),
    );

    const doneAfterTimeout =
      this.firstFinishSec !== null &&
      this.raceElapsedSec - this.firstFinishSec >= scaledWrapSec;

    if (doneAfterAll || doneAfterTimeout) {
      this.finalizeRace();
    }
  }

  private finalizeRace(): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';

    const sorted = [...this.pigs].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.placement ?? 9) - (b.placement ?? 9);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.body.position.x - a.body.position.x;
    });

    const raceSpan = Math.max(1, this.track.finishX - this.track.startX);
    this.results = sorted.map((pig, idx) => {
      const rawProg = Math.max(0, Math.min(1, (pig.body.position.x - this.track.startX) / raceSpan));
      const progress = pig.finished ? 1 : Math.min(0.999, rawProg);
      return {
        pigIndex: pig.index,
        slotIndex: pig.slotIndex,
        name: pig.name,
        tag: pig.tag,
        isHuman: pig.isHuman,
        accentHex: pig.accentHex,
        moveId: pig.loadout.moveId,
        itemId: pig.loadout.itemId,
        placement: idx + 1,
        finishTimeSec: pig.finished ? pig.finishTimeSec : null,
        raceEndSec: this.raceElapsedSec,
        finishedNaturally: pig.finished,
        progress,
        stats: { ...pig.stats },
      };
    });

    this.events.push({
      kind: 'race_complete',
      x: this.track.finishX,
      y: sampleHeightAt(this.track.samples, this.track.sampleStep, this.track.finishX),
    });
  }

  public getPigProgress(pig: PigSimState): number {
    if (pig.finished) return 1;
    const span = Math.max(1, this.track.finishX - this.track.startX);
    return Math.max(0, Math.min(0.999, (pig.body.position.x - this.track.startX) / span));
  }

  public destroy(): void {
    Matter.Events.off(this.physics.engine, 'collisionStart');
    Matter.Events.off(this.physics.engine, 'collisionEnd');
    this.physics.reset();
  }
}
