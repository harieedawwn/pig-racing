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
  | 'pogo_hop'
  | 'flap_wing'
  | 'burrow_dig'
  | 'landing_thud'
  | 'overpass_bonk'
  | 'wind_gust'
  | 'struggle_hop'
  | 'oil_drop'
  | 'oil_ignite'
  | 'oil_slip'
  | 'skis_surge'
  | 'flame_vent'
  | 'flame_jostle'
  | 'glider_thermal'
  | 'bumper_ram'
  | 'coil_rebound'
  | 'magnet_tug'
  | 'chili_ignite'
  | 'chili_steam'
  | 'horn_blast'
  | 'fan_gust'
  | 'anchor_dig'
  | 'anchor_snag'
  | 'balloon_pop'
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

/** Visible dark (or ignited burning!) oil slick dropped onto the terrain surface. */
export interface OilPuddle {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly slopeRad: number;
  readonly radius: number;
  readonly ownerSlot: number;
  burning: boolean;
  age: number;
  life: number;
  readonly maxLife: number;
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

/** Expanding circular pixel shockwave ring emitted by Horn pigs. */
export interface ShockwaveRing {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly maxRadius: number;
  age: number;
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
  oilDrops: number;
  oilIgnites: number;
  oilSlips: number;
  skisOnOil: number;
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
  magnetTugs: number;
  chiliIgnites: number;
  hornBlasts: number;
  fanGusts: number;
  anchorSnags: number;
  balloonPops: number;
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
  pogoCombo: number;
  hopStretch: number;
  burrowing: boolean;
  burrowTimer: number;
  itemCooldown: number;
  gliderOpen: boolean;
  coilSnap: number;
  coilCooldown: number;
  skisSurgeTimer: number;
  oilSlipCooldown: number;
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
}

const COUNTDOWN_BEAT_TIMES = [0.0, 0.58, 1.16] as const;
const GATE_OPEN_TIME_SEC = 1.72;
const POST_FIRST_FINISH_WRAP_SEC = 5.5;
const POST_ALL_FINISH_DELAY_SEC = 0.75;

const CAT_TERRAIN = 0x0001;
const CAT_PIG = 0x0002;
const CAT_HAY = 0x0004;
const CAT_GATE = 0x0008;
const CAT_OVERPASS = 0x0010;

/** Maps 1..5 Tune notch cleanly onto [-1, +1] (3 => 0 neutral). */
function tuneNorm(tune: number): number {
  return Math.max(-1, Math.min(1, (tune - 3) / 2));
}

/**
 * Deterministic 60Hz Matter.js race simulation engine (zero DOM / Pixi dependencies).
 * Supports 2–4 racers configured with 8 zero-sum Tunable Moves, 12 Physical Counter Items,
 * 3 aerial-counter terrain zones (Overpass, Wind, Stream), 3 emergent synergies, and Photo Finish detection.
 */
export class RaceSimulation {
  public readonly track: TrackData;
  public readonly chaosMode: ChaosMode;
  public readonly pigs: PigSimState[] = [];
  public readonly hayBales: HayBaleState[] = [];
  public readonly oilPuddles: OilPuddle[] = [];
  public readonly thermalColumns: ThermalColumn[] = [];
  public readonly shockwaves: ShockwaveRing[] = [];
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
    oilDrops: 0,
    oilIgnites: 0,
    oilSlips: 0,
    skisOnOil: 0,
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
    magnetTugs: 0,
    chiliIgnites: 0,
    hornBlasts: 0,
    fanGusts: 0,
    anchorSnags: 0,
    balloonPops: 0,
    photoFinishes: 0,
  };

  private readonly physics: FixedPhysicsWorld;
  private readonly rng: SeededRNG;
  private readonly waitForAllFinish: boolean;
  private readonly events: RaceEvent[] = [];
  private readonly bodyToPig = new Map<number, PigSimState>();
  private readonly bodyToHay = new Map<number, HayBaleState>();
  private readonly terrainContacts = new Map<number, number>();
  private finishCounter = 0;
  private emittedBeats = 0;
  private nextPhenomenonId = 1;
  private pigCollisionsEnabled = false;

  constructor(options: RaceSimOptions) {
    this.chaosMode = options.chaosMode ?? 'std';
    this.waitForAllFinish = options.waitForAllFinish ?? false;
    this.track = generateTrack(options.seed, this.chaosMode, options.forcedModules);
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
          category: CAT_TERRAIN,
          mask: CAT_PIG | CAT_HAY,
        },
      });
      bodies.push(slab);
      i = j;
    }

    const leftWall = Matter.Bodies.rectangle(26, 80, 48, 600, {
      isStatic: true,
      frictionStatic: 0,
      label: 'wall:left',
      collisionFilter: { category: CAT_TERRAIN, mask: CAT_PIG | CAT_HAY },
    });
    const rightWall = Matter.Bodies.rectangle(this.track.worldEndX + 18, 120, 48, 700, {
      isStatic: true,
      frictionStatic: 0,
      label: 'wall:right',
      collisionFilter: { category: CAT_TERRAIN, mask: CAT_PIG | CAT_HAY },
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
          category: CAT_OVERPASS,
          mask: CAT_PIG | CAT_HAY,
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
          category: CAT_OVERPASS,
          mask: CAT_PIG,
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
        category: CAT_GATE,
        mask: CAT_PIG,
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
          category: CAT_HAY,
          mask: CAT_TERRAIN | CAT_PIG | CAT_HAY | CAT_OVERPASS,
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
          category: CAT_TERRAIN,
          mask: CAT_PIG | CAT_HAY,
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
    // Fair side-by-side neck-and-neck lineup right behind the drop gate (tiny 3.5u stagger, shuffled per heat!)
    const allSlots = [204, 207.5, 211, 214.5];
    const activeSlots = allSlots.slice(4 - count);
    const shuffledIndices = this.rng.shuffle(racers.map((_, idx) => idx));
    const bodies: Matter.Body[] = [];

    for (let i = 0; i < count; i++) {
      const cfg = racers[i]!;
      const { moveId, moveTune, itemId, itemTune } = cfg.loadout;
      const mt = tuneNorm(moveTune);
      const it = tuneNorm(itemTune);

      const gridPos = shuffledIndices.indexOf(i);
      const startX = activeSlots[gridPos >= 0 ? gridPos : i] ?? 210;

      const isRoll = moveId === 'roll';
      const bodyW = isRoll ? 22 : moveId === 'spring' || moveId === 'pogo' ? 25 : 26;
      const bodyH = isRoll ? 20 : 16;
      const chamferR = isRoll ? 9.5 : 7.5;

      let density =
        moveId === 'roll'
          ? 0.0048 - mt * 0.0012
          : moveId === 'wheel'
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
          : moveId === 'spring' || moveId === 'pogo'
            ? 0.32
            : moveId === 'rocket'
              ? 0.18
              : 0.15;

      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, startX);
      const startY = groundY - bodyH * 0.5 - 2;

      const body = Matter.Bodies.rectangle(startX, startY, bodyW, bodyH, {
        chamfer: { radius: chamferR },
        density,
        friction: isRoll ? 0.05 : 0,
        frictionStatic: 0,
        frictionAir:
          moveId === 'roll'
            ? 0.0036
            : moveId === 'wheel'
              ? 0.0038
              : moveId === 'spring'
                ? 0.0044
                : 0.0046,
        restitution,
        slop: 0.01,
        label: `pig:${i}`,
        collisionFilter: {
          category: CAT_PIG,
          // Pig-to-pig collision stays off behind the start gate & during the 0.42s launch grace to prevent overlap explosions!
          mask: CAT_TERRAIN | CAT_HAY | CAT_GATE | CAT_OVERPASS,
        },
      });

      const initialItemCooldown =
        itemId === 'oil'
          ? it < 0
            ? this.rng.range(0.85, 1.3)
            : this.rng.range(2.2, 3.0)
          : itemId === 'flame'
            ? this.rng.range(1.1, 1.9)
            : itemId === 'horn'
              ? this.rng.range(1.5, 2.3)
              : 0;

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
          moveId === 'rocket'
            ? this.rng.range(0.32, 0.72)
            : moveId === 'spring' || moveId === 'pogo' || moveId === 'flap'
              ? this.rng.range(0.15, 0.36)
              : moveId === 'burrow'
                ? this.rng.range(0.9, 1.5)
                : 0,
        burstRemaining: 0,
        rocketWetTimer: 0,
        rocketSputterTimer: 0,
        rocketBurstCount: 0,
        pogoCombo: 0,
        hopStretch: 0,
        burrowing: false,
        burrowTimer: 0,
        itemCooldown: initialItemCooldown,
        gliderOpen: false,
        coilSnap: 0,
        coilCooldown: 0,
        skisSurgeTimer: 0,
        oilSlipCooldown: 0,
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

    Matter.Composite.add(this.physics.engine.world, bodies);
  }

  private attachCollisionHandlers(): void {
    Matter.Events.on(this.physics.engine, 'collisionStart', (ev) => {
      for (const pair of ev.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const pigA = this.bodyToPig.get(a.id);
        const pigB = this.bodyToPig.get(b.id);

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
    pig.balloonPoppedTimer = 3.8 - it * 1.15; // 4.95s (FLOAT) .. 2.65s (QUICK)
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
    pig.pogoCombo = 0;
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
      3.8,
      (2.55 - it * 0.55) * Math.max(0.75, impactEnergy) * springCoilSynergy,
    );
    const upwardBoost =
      (1.7 + it * 1.15) * Math.max(0.8, impactEnergy) * (springCoilSynergy > 1 ? 1.18 : 1.0);

    Matter.Body.setVelocity(pig.body, {
      x: Math.min(7.5, Math.max(pig.body.velocity.x + forwardBoost, 3.85)),
      y: Math.max(-6.0, Math.min(pig.body.velocity.y, -upwardBoost)),
    });
    pig.coilSnap = 1.0;
    pig.coilCooldown = 0.62;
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

  private onPigVsPig(pigA: PigSimState, pigB: PigSimState): void {
    const rvx = pigA.body.velocity.x - pigB.body.velocity.x;
    const rvy = pigA.body.velocity.y - pigB.body.velocity.y;
    const relSpeed = Math.hypot(rvx, rvy);
    if (relSpeed < 0.72) return;

    const chaosScale = this.chaosMode === 'wild' ? 1.38 : 1.0;
    const dir = pigA.body.position.x <= pigB.body.position.x ? 1 : -1;
    const rear = dir === 1 ? pigA : pigB;
    const front = dir === 1 ? pigB : pigA;

    rear.stats.bumpsCaused += 1;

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

    // Pogo is slightly chaotic on pig-to-pig collisions and breaks its combo chain on hard shoves
    if (front.loadout.moveId === 'pogo') {
      Matter.Body.setAngularVelocity(front.body, front.body.angularVelocity + 0.14);
      if (relSpeed > 1.75) {
        front.pogoCombo = 0;
      }
    }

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

    const chaosScale = this.chaosMode === 'wild' ? 1.28 : 1.0;
    const isRoll = pig.loadout.moveId === 'roll';
    const isWheel = pig.loadout.moveId === 'wheel';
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
    // BALLOON: Loose hay NEVER pops Balloon!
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
    } else if (!isHeavy && pig.loadout.moveId !== 'spring' && pig.loadout.moveId !== 'pogo') {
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

      if (!this.pigCollisionsEnabled && this.raceElapsedSec >= 0.42) {
        let hasDeepOverlap = false;
        for (let a = 0; a < this.pigs.length; a++) {
          const pa = this.pigs[a]!.body.position;
          for (let b = a + 1; b < this.pigs.length; b++) {
            const pb = this.pigs[b]!.body.position;
            if (Math.abs(pa.x - pb.x) < 22 && Math.abs(pa.y - pb.y) < 14) {
              hasDeepOverlap = true;
              break;
            }
          }
          if (hasDeepOverlap) break;
        }

        if (!hasDeepOverlap || this.raceElapsedSec >= 0.9) {
          if (hasDeepOverlap) {
            // Gently separate any remaining overlapping pair by 1px before turning on solid pig collisions
            const sorted = [...this.pigs].sort((a, b) => a.body.position.x - b.body.position.x);
            for (let k = 1; k < sorted.length; k++) {
              const prev = sorted[k - 1]!.body;
              const cur = sorted[k]!.body;
              const gap = cur.position.x - prev.position.x;
              if (gap < 20 && Math.abs(cur.position.y - prev.position.y) < 14) {
                Matter.Body.setPosition(cur, {
                  x: cur.position.x + (20 - gap) * 0.35,
                  y: cur.position.y - 1.5,
                });
              }
            }
          }
          for (const pig of this.pigs) {
            pig.body.collisionFilter.mask =
              CAT_TERRAIN | CAT_PIG | CAT_HAY | CAT_GATE | CAT_OVERPASS;
          }
          this.pigCollisionsEnabled = true;
        }
      }
    }

    this.magnetLinks.length = 0;

    // Decay active oil puddles, flame thermals, & horn shockwaves
    for (let i = this.oilPuddles.length - 1; i >= 0; i--) {
      const p = this.oilPuddles[i]!;
      p.age += dtSec;
      p.life -= dtSec;
      if (p.life <= 0) this.oilPuddles.splice(i, 1);
    }
    for (let i = this.thermalColumns.length - 1; i >= 0; i--) {
      const c = this.thermalColumns[i]!;
      c.age += dtSec;
      const surf = sampleSurfaceAt(this.track, c.x).surface;
      // Creek water rapidly extinguishes flame thermals!
      c.life -= surf === 'stream' ? dtSec * 4.5 : dtSec;
      if (c.life <= 0) this.thermalColumns.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]!;
      sw.age += dtSec;
      if (sw.age >= sw.maxLife) this.shockwaves.splice(i, 1);
    }

    for (const pig of this.pigs) {
      this.updatePigPhysics(pig, dtSec);
    }

    this.checkPhotoFinish();
    this.checkFinishAndWrap();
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

  private igniteNearbyOilPuddles(cx: number, range: number): void {
    for (const puddle of this.oilPuddles) {
      if (!puddle.burning && Math.abs(puddle.x - cx) <= range) {
        puddle.burning = true;
        puddle.life = Math.max(puddle.life, 6.5);
        this.counterStats.oilIgnites += 1;
        this.events.push({
          kind: 'oil_ignite',
          x: puddle.x,
          y: puddle.y - 4,
        });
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
    pig.oilSlipCooldown = Math.max(0, pig.oilSlipCooldown - dtSec);
    pig.flameHitCooldown = Math.max(0, pig.flameHitCooldown - dtSec);
    pig.mudEmitTimer = Math.max(0, pig.mudEmitTimer - dtSec);
    pig.fanEmitTimer = Math.max(0, pig.fanEmitTimer - dtSec);
    pig.windHowlTimer = Math.max(0, pig.windHowlTimer - dtSec);
    pig.anchorDigTimer = Math.max(0, pig.anchorDigTimer - dtSec);
    pig.rocketWetTimer = Math.max(0, pig.rocketWetTimer - dtSec);
    pig.rocketSputterTimer = Math.max(0, pig.rocketSputterTimer - dtSec);
    pig.overpassBonkCooldown = Math.max(0, pig.overpassBonkCooldown - dtSec);
    pig.jumpSuppressTimer = Math.max(0, pig.jumpSuppressTimer - dtSec);
    pig.gliderOpen = false;
    pig.anchorDropped = false;

    // Physical weakness: crossing a shallow STREAM wets/sputters a Rocket fuse for ~0.68s!
    if (moveId === 'rocket' && pig.surface === 'stream' && (pig.grounded || distToGround < 14)) {
      pig.rocketWetTimer = Math.max(pig.rocketWetTimer, 0.68);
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
      body.collisionFilter.mask = CAT_TERRAIN | CAT_HAY | CAT_OVERPASS;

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
    // 1) Item Active Emitters & Passives (All 12 Physical Items!)
    // ------------------------------------------------------------------
    if (itemId === 'oil') {
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && pig.grounded && x > this.track.gateX + 45) {
        const phaseBias =
          it < 0
            ? progress < 0.55
              ? 0.65
              : 1.45
            : it > 0
              ? progress > 0.42
                ? 0.65
                : 1.45
              : 1.0;
        pig.itemCooldown = this.rng.range(2.05, 2.75) * phaseBias;
        const dropX = x - 14;
        const dropSample = sampleSurfaceAt(this.track, dropX);
        const dropY = sampleHeightAt(this.track.samples, this.track.sampleStep, dropX);

        // Pressurized squirt bottle delivers a small physical nozzle recoil nudge forward!
        Matter.Body.setVelocity(body, {
          x: Math.min(5.1, body.velocity.x + 0.55),
          y: body.velocity.y,
        });

        if (this.oilPuddles.length < 32 && dropSample.surface !== 'stream') {
          const autoIgnite = moveId === 'rocket' && pig.burstRemaining > 0;
          this.oilPuddles.push({
            id: this.nextPhenomenonId++,
            x: dropX,
            y: dropY,
            slopeRad: dropSample.slopeRad,
            radius: 31,
            ownerSlot: pig.slotIndex,
            burning: autoIgnite,
            age: 0,
            life: 16,
            maxLife: 16,
          });
          this.counterStats.oilDrops += 1;
          if (autoIgnite) {
            this.counterStats.oilIgnites += 1;
            this.events.push({ kind: 'oil_ignite', x: dropX, y: dropY - 4, pigIndex: pig.index });
          } else {
            this.events.push({ kind: 'oil_drop', x: dropX, y: dropY - 2, pigIndex: pig.index });
          }
        } else {
          this.events.push({ kind: 'oil_drop', x: dropX, y: dropY - 2, pigIndex: pig.index });
        }
      }
    } else if (itemId === 'flame') {
      pig.itemCooldown -= dtSec;
      // Creek water prevents venting flame thermals while inside the stream!
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 40 && pig.surface !== 'stream') {
        pig.itemCooldown = this.rng.range(2.1, 2.8);
        const colX = x - 18;
        const colBaseY = sampleHeightAt(this.track.samples, this.track.sampleStep, colX);
        if (this.thermalColumns.length < 24) {
          this.thermalColumns.push({
            id: this.nextPhenomenonId++,
            x: colX,
            baseY: colBaseY,
            width: 48 + it * 18,
            height: 110 - it * 14,
            strength: 1.05 - it * 0.28,
            ownerSlot: pig.slotIndex,
            age: 0,
            life: 4.8,
            maxLife: 4.8,
          });
          this.counterStats.flameVents += 1;
          this.events.push({ kind: 'flame_vent', x: colX, y: colBaseY - 8, pigIndex: pig.index });
          // SYNERGY: Flame vents ignite nearby Oil puddles!
          this.igniteNearbyOilPuddles(colX, 46);
        }
      }
    } else if (itemId === 'magnet') {
      // MAGNET: Tugs wearer forward toward nearest rival within forward range & gently drags target back!
      const maxRange = 115 + it * 42; // 73 (PULL) .. 157 (REACH)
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
        const pullMag = (0.00024 - it * 0.00007) * body.mass; // PULL (-1) = stronger yank
        if (body.velocity.x < 3.55) {
          Matter.Body.applyForce(body, body.position, { x: pullMag, y: 0 });
        }
        Matter.Body.applyForce(target.body, target.body.position, {
          x: -0.00009 * target.body.mass,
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
          pig.itemCooldown = 0.45;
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
        // Lightly trimmed (~9%) unconditional speed cap while keeping exciting red-hot finish surge
        const thrust = (0.00072 - it * 0.00021) * body.mass;
        const cap = 4.28 - it * 0.4;
        if (body.velocity.x < cap) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * thrust,
            y: Math.min(0, tangentY * thrust * 0.6),
          });
        }
        pig.itemCooldown -= dtSec;
        if (pig.itemCooldown <= 0) {
          pig.itemCooldown = 0.14;
          this.events.push({ kind: 'chili_steam', x: x + 10, y: y - 4, pigIndex: pig.index, intensity: 0.6 });
        }
      }
    } else if (itemId === 'horn') {
      // HORN: Wider shockwave ring drops flyers & gives honking pig a startle/recoil forward kick!
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 45) {
        pig.itemCooldown = this.rng.range(2.5, 3.15);
        const radius = 108 + it * 38; // 70 (BLAST) .. 146 (WIDE)
        const power = 1.18 - it * 0.3; // 1.48 (BLAST) .. 0.88 (WIDE)
        this.shockwaves.push({
          id: this.nextPhenomenonId++,
          x,
          y,
          maxRadius: radius,
          age: 0,
          maxLife: 0.45,
        });
        // Startle/recoil forward momentum boost even when separated from the pack!
        Matter.Body.setVelocity(body, {
          x: Math.min(5.2, body.velocity.x + 0.58 + (1 - it) * 0.08),
          y: Math.min(body.velocity.y, -0.4),
        });
        this.counterStats.hornBlasts += 1;
        this.events.push({ kind: 'horn_blast', x, y, pigIndex: pig.index, intensity: power });

        for (const other of this.pigs) {
          if (other.index === pig.index || other.finished) continue;
          const dx = other.body.position.x - x;
          const dy = other.body.position.y - y;
          const dist = Math.hypot(dx, dy);
          if (dist <= radius) {
            const falloff = Math.max(0.35, 1 - dist / radius);
            const pushSign = dx >= 0 ? 1 : -1;
            const dropY = !other.grounded ? 2.4 * power * falloff : -0.6 * falloff;
            Matter.Body.setVelocity(other.body, {
              x: Math.max(0.4, other.body.velocity.x + pushSign * 0.75 * power * falloff - 0.5 * falloff),
              y: Math.min(5.5, other.body.velocity.y + dropY),
            });
            Matter.Body.setAngularVelocity(other.body, other.body.angularVelocity + pushSign * 0.14 * power);
            pig.stats.bumpsCaused += 1;
          }
        }
      }
    } else if (itemId === 'fan') {
      // FAN: Lightly trimmed (~10%) self-thrust + strong rear gust pushing rivals (or lifting Gliders!)
      const selfPush = (0.00024 - it * 0.000085) * body.mass; // PUSH (-1) stronger self-thrust
      if (body.velocity.x < 3.4 - it * 0.12) {
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * selfPush,
          y: tangentY * selfPush * 0.5,
        });
      }
      const gustPower = 0.00058 + it * 0.00024; // GUST (+1) stronger rear knockback
      for (const other of this.pigs) {
        if (other.index === pig.index || other.finished) continue;
        const behindDx = x - other.body.position.x;
        const dy = Math.abs(other.body.position.y - y);
        if (behindDx > 14 && behindDx < 96 && dy < 44) {
          if (other.loadout.itemId === 'glider') {
            // PHYSICAL COUNTER: Fan gust feeds extra lift to a trailing Glider!
            other.gliderOpen = true;
            Matter.Body.applyForce(other.body, other.body.position, {
              x: 0.00035 * other.body.mass,
              y: -0.0012 * other.body.mass,
            });
          } else {
            Matter.Body.applyForce(other.body, other.body.position, {
              x: -gustPower * other.body.mass,
              y: 0,
            });
          }
          if (pig.fanEmitTimer <= 0) {
            pig.fanEmitTimer = 0.45;
            this.counterStats.fanGusts += 1;
            this.events.push({ kind: 'fan_gust', x: x - 14, y, pigIndex: pig.index });
          }
        }
      }
    } else if (itemId === 'anchor') {
      // ANCHOR: Digs in on uphills/mud preventing backward slip!
      if (pig.grounded && (isUphill || pig.surface === 'mud')) {
        pig.anchorDropped = true;
        const gripBonus = (0.00042 - it * 0.00014) * body.mass; // GRIP (-1) strongest uphill pull
        if (body.velocity.x < 3.0) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * gripBonus,
            y: tangentY * gripBonus * 0.75,
          });
        }
        if (body.velocity.x < 1.1) {
          Matter.Body.setVelocity(body, { x: 1.1, y: body.velocity.y });
        }
        if (pig.anchorDigTimer <= 0 && body.velocity.x > 0.7) {
          pig.anchorDigTimer = 0.55;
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
        const lift = (0.00055 - it * 0.00015) * body.mass; // FLOAT (-1) lighter gravity
        const ceilingY = groundY - 62;
        if (y > ceilingY) {
          Matter.Body.applyForce(body, body.position, {
            x: body.velocity.x < 3.7 ? 0.00024 * body.mass : 0,
            y: -lift,
          });
        }
      }
    }

    // ------------------------------------------------------------------
    // 2) World Phenomenon Interactions (Oil, Burning Oil, Flame Thermals, Wind)
    // ------------------------------------------------------------------
    let hitPuddle: OilPuddle | null = null;
    for (const puddle of this.oilPuddles) {
      if (puddle.ownerSlot === pig.slotIndex && puddle.age < 0.45) continue;
      if (pig.grounded && Math.abs(x - puddle.x) <= puddle.radius) {
        hitPuddle = puddle;
        break;
      }
    }

    const onDroppedOil = hitPuddle !== null;
    const onAnyOil = (pig.grounded && pig.surface === 'oil') || onDroppedOil;

    if (hitPuddle?.burning && pig.oilSlipCooldown <= 0) {
      // SYNERGY: Burning Oil boosts Flame/Chili pigs and panic-launches normal pigs!
      pig.oilSlipCooldown = 0.68;
      if (itemId === 'flame' || itemId === 'chili') {
        Matter.Body.setVelocity(body, {
          x: Math.min(6.4, body.velocity.x + 1.25),
          y: body.velocity.y,
        });
      } else {
        pig.pogoCombo = 0;
        Matter.Body.setVelocity(body, {
          x: Math.max(0.7, body.velocity.x * 0.72),
          y: -3.5,
        });
        Matter.Body.setAngularVelocity(body, body.angularVelocity + 0.16);
        this.popPigBalloon(pig);
        this.events.push({ kind: 'flame_jostle', x, y: groundY - 4, pigIndex: pig.index });
      }
    } else if (onAnyOil) {
      if (itemId === 'skis') {
        const surgeStrength = (0.00142 - it * 0.00038) * body.mass;
        if (body.velocity.x < 5.6 - it * 0.45) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * surgeStrength,
            y: tangentY * surgeStrength * 0.7,
          });
        }
        if (pig.skisSurgeTimer <= 0) {
          pig.skisSurgeTimer = 0.35;
          this.counterStats.skisOnOil += 1;
          this.events.push({ kind: 'skis_surge', x, y: groundY - 2, pigIndex: pig.index });
        }
      } else if (onDroppedOil && pig.oilSlipCooldown <= 0) {
        // Clearly disruptive Oil slip on rivals!
        pig.oilSlipCooldown = 0.72;
        pig.pogoCombo = 0;
        this.counterStats.oilSlips += 1;
        Matter.Body.setVelocity(body, {
          x: Math.max(0.5, body.velocity.x * 0.58),
          y: Math.min(body.velocity.y, -1.1),
        });
        Matter.Body.setAngularVelocity(
          body,
          body.angularVelocity + (this.rng.next() < 0.5 ? 0.22 : -0.22),
        );
        this.events.push({ kind: 'oil_slip', x, y: groundY - 2, pigIndex: pig.index });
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
        const liftForce = (0.00215 - it * 0.00042) * inThermal.strength * body.mass;
        const glideForward = (0.00105 + it * 0.00035) * inThermal.strength * body.mass;
        if (body.velocity.y > -3.8 && distToGround < 86) {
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
        pig.pogoCombo = 0;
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
      const liftCancel = (0.00068 - it * 0.00022) * body.mass * altitudeFactor;
      const swoopForward = (0.0004 + it * 0.00018) * body.mass;
      const glideDrag = body.velocity.x > 3.7 ? -0.00018 * body.mass : 0;
      Matter.Body.applyForce(body, body.position, {
        x: (body.velocity.x < 4.4 ? swoopForward : 0) + glideDrag,
        y: -liftCancel,
      });
      if (pig.flameHitCooldown <= 0) {
        pig.flameHitCooldown = 0.85;
        this.counterStats.gliderAirborne += 1;
      }
    }

    // WIND ZONE: Upper-air headwind gust visibly stalls airborne flyers, open Gliders, & Balloons
    for (const wz of this.track.windZones) {
      if (x >= wz.startX && x <= wz.endX) {
        if (pig.windHowlTimer <= 0) {
          pig.windHowlTimer = 0.95;
          this.events.push({ kind: 'wind_gust', x, y: y - 16, pigIndex: pig.index, intensity: wz.strength });
        }
        const exposedToWind = (!pig.grounded && distToGround > 13) || pig.gliderOpen || pig.balloonActive;
        if (exposedToWind && !pig.burrowing) {
          let drag = 0.00038 * wz.strength;
          if (pig.gliderOpen) drag += 0.00072 * wz.strength;
          if (pig.balloonActive) drag += 0.00048 * wz.strength;
          if (body.velocity.x > (pig.gliderOpen ? 0.1 : 0.65)) {
            Matter.Body.applyForce(body, body.position, {
              x: -drag * body.mass,
              y: (pig.gliderOpen ? 0.00048 : 0.00018) * body.mass,
            });
          }
          if (body.velocity.x > 1.55 && (pig.gliderOpen || pig.balloonActive)) {
            Matter.Body.setVelocity(body, {
              x: body.velocity.x * (pig.gliderOpen ? 0.974 : 0.985),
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
    // 3) Ground Surface Damping (Mud, Stream, Oil, Ramp, Cobble)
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
                : moveId === 'spring' || moveId === 'pogo'
                  ? 0.48
                  : 0.42;

    if (pig.grounded) {
      let surfaceDamp = 0.013;
      if (pig.surface === 'mud') {
        surfaceDamp = 0.075 * (1 - Math.max(0.1, Math.min(0.95, mudResBase)) * 0.62);
      } else if (pig.surface === 'stream') {
        // Shallow Creek: Skis & Flap skim smoothly; heavy Roll drags; normal pigs splash moderately
        if (itemId === 'skis' || moveId === 'flap') {
          surfaceDamp = 0.004;
          if (itemId === 'skis' && body.velocity.x < 4.35) {
            Matter.Body.applyForce(body, body.position, {
              x: tangentX * 0.00052 * body.mass,
              y: 0,
            });
          }
        } else if (moveId === 'roll') {
          surfaceDamp = 0.052;
        } else {
          surfaceDamp = 0.025;
        }
      } else if (pig.surface === 'oil' || onDroppedOil) {
        surfaceDamp = itemId === 'skis' ? 0.0008 : 0.0015;
      } else if (pig.surface === 'wood_ramp') {
        surfaceDamp = 0.004;
      } else if (pig.surface === 'cobble') {
        surfaceDamp = 0.017;
      }
      if (moveId === 'roll' && pig.surface !== 'stream') {
        surfaceDamp *= 0.65;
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
        Math.sin(pig.slopeRad) * body.mass * (itemId === 'skis' ? 0.00145 : 0.0011);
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
    // 4) 8 Tunable Moves Propulsion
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
      case 'pogo':
        this.stepPogo(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
      case 'flap':
        this.stepFlap(pig, dtSec, distToGround, tangentX, tangentY, isUphill, mt, skisUphillMod);
        break;
    }

    // ------------------------------------------------------------------
    // 5) Gentle Self-Righting & Anti-Stall Failsafe
    // ------------------------------------------------------------------
    if (moveId !== 'roll') {
      let righting = moveId === 'spring' || moveId === 'pogo' ? 0.068 : 0.062;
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
        pig.pogoCombo = 0;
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
    const clampedVx = Math.max(-3.5, Math.min(8.8, body.velocity.x));
    const clampedVy = Math.max(-9.5, Math.min(10.5, body.velocity.y));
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

    const mudGrip = 0.92 - mt * 0.12;
    const surfaceGrip = pig.surface === 'oil' ? 0.34 : pig.surface === 'mud' ? mudGrip : 1.0;
    const uphillStr = (1.68 - mt * 0.24) * skisMod;
    const flatSpeed = 3.24 + mt * 0.24;
    const targetSpeed = isUphill ? flatSpeed * (0.95 - mt * 0.04) : flatSpeed;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00112 * uphillStr : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00062 * (0.3 + speedGap * 0.45) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.85,
      });
    }

    pig.trotTimer -= dtSec;
    if (pig.trotTimer <= 0) {
      pig.trotTimer = 0.155 - mt * 0.02;
      if (body.velocity.x < targetSpeed * 1.02) {
        const kick = (isUphill ? 0.26 - mt * 0.04 : 0.16 + mt * 0.03) * surfaceGrip;
        Matter.Body.setVelocity(body, {
          x: body.velocity.x + tangentX * kick,
          y: body.velocity.y + Math.min(-0.08, tangentY * kick),
        });
      }
    }
  }

  /** 2) Rocket — Tune BLAST (-1: big dramatic bursts) <-> BURN (+1: 3x faster brisk chugs) */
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
    const u = (mt + 1) * 0.5; // 0 = BLAST (notch 1), 1 = BURN (notch 5)
    const isWet = pig.rocketWetTimer > 0;

    if (pig.grounded && pig.burstRemaining <= 0) {
      const grip = pig.surface === 'oil' ? 0.3 : pig.surface === 'mud' ? 0.54 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * (0.0009 + u * 0.0002) * skisMod : 0;
      const speedGap = Math.max(0, 2.54 + u * 0.12 - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.00046 * (0.32 + speedGap * 0.45) * grip + uphillComp * grip) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    if (isWet && pig.rocketSputterTimer <= 0) {
      pig.rocketSputterTimer = 0.16;
      this.events.push({
        kind: 'rocket_sputter',
        x: body.position.x - 10,
        y: body.position.y - 4,
        pigIndex: pig.index,
      });
    }

    if (pig.burstRemaining > 0) {
      pig.burstRemaining = Math.max(0, pig.burstRemaining - dtSec);
      const clampedAngle = Math.max(
        -0.38,
        Math.min(0.32, Math.atan2(Math.sin(body.angle), Math.cos(body.angle))),
      );
      const thrustAngle = clampedAngle - 0.03;
      // Lightly tuned Rocket thrust: BLAST (0.00156) .. BURN (0.00139)
      let thrustMag = (0.00156 - u * 0.00017) * body.mass;
      let capVx = 5.4 - u * 0.7; // 5.40 (BLAST) .. 4.70 (BURN)
      if (isWet) {
        thrustMag *= 0.48;
        capVx *= 0.82;
      }
      if (body.velocity.x < capVx) {
        Matter.Body.applyForce(body, body.position, {
          x: Math.cos(thrustAngle) * thrustMag,
          y: Math.sin(thrustAngle) * thrustMag,
        });
      }
      if (pig.surface === 'wood_ramp' || !pig.grounded) {
        Matter.Body.setAngularVelocity(body, body.angularVelocity - (0.0024 - u * 0.001));
      }
      // SYNERGY: Dry Rocket jet exhaust ignites Oil puddles right underneath!
      if (!isWet) {
        this.igniteNearbyOilPuddles(body.position.x - 10, 34);
      }
    } else {
      pig.actionCooldown -= dtSec;
      if (pig.actionCooldown <= 0) {
        // BLAST (u=0): 0.75s burst + 2.68s cooldown (~3.43s cycle)
        // BURN  (u=1): 0.32s burst + 0.70s cooldown (~1.02s cycle -> ~3.3x faster firing cadence!)
        pig.burstRemaining = 0.75 - u * 0.43;
        const baseCd = 2.68 - u * 1.98;
        pig.actionCooldown = this.rng.range(baseCd * 0.9, baseCd * 1.1);
        pig.rocketBurstCount += 1;

        // Brisk ignition chug pulse for BURN (especially smooth on climbs!)
        if (!isWet && u > 0.25 && body.velocity.x < 4.75) {
          const chugKick = (isUphill ? 0.25 : 0.16) * u;
          Matter.Body.setVelocity(body, {
            x: body.velocity.x + tangentX * chugKick,
            y: body.velocity.y + Math.min(0, tangentY * chugKick * 0.6),
          });
        }

        if (isWet) {
          this.events.push({
            kind: 'rocket_sputter',
            x: body.position.x - 10,
            y: body.position.y - 4,
            pigIndex: pig.index,
          });
        } else {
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
    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.52 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00075 * skisMod : 0;
      const speedGap = Math.max(0, 2.34 + mt * 0.16 - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.0004 * (0.3 + speedGap * 0.42) * grip + uphillComp) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.78,
        });
      }

      if (pig.actionCooldown <= 0 && pig.jumpSuppressTimer <= 0) {
        const inMudOrCobble = pig.surface === 'mud' || pig.surface === 'cobble';
        const baseVx = inMudOrCobble ? 3.12 : isUphill ? 2.6 : 2.94;
        const baseVy = inMudOrCobble ? -4.1 : isUphill ? -3.85 : -3.55;
        const hopVx = baseVx + mt * 0.18;
        const hopVy = baseVy + mt * 0.6;

        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 0.45, hopVx),
          y: Math.min(body.velocity.y - 1.05, hopVy),
        });
        Matter.Body.setAngularVelocity(body, -0.045);
        pig.hopStretch = 1.0;

        const baseCd = 0.96 - mt * 0.24;
        pig.actionCooldown = this.rng.range(baseCd * 0.9, baseCd * 1.1);

        this.events.push({
          kind: 'spring_hop',
          x: body.position.x,
          y: body.position.y + 8,
          pigIndex: pig.index,
        });
      }
    } else if (body.velocity.x < 2.2) {
      Matter.Body.applyForce(body, body.position, { x: 0.00024 * body.mass, y: 0 });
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

    const targetSpin = isDownhill ? 0.27 : isUphill ? 0.15 + mt * 0.03 : 0.21;
    if (body.angularVelocity < targetSpin) {
      Matter.Body.setAngularVelocity(body, body.angularVelocity + 0.017);
    }

    const surfaceGrip =
      pig.surface === 'oil' ? 0.56 : pig.surface === 'stream' ? 0.52 : pig.surface === 'mud' ? 0.7 : 1.0;
    const uphillStr = (0.96 + mt * 0.28) * skisMod;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00076 * uphillStr : 0;
    const slopeMult = isDownhill ? 1.68 - mt * 0.25 : isUphill ? uphillStr : 1.08;
    const targetSpeed = isDownhill
      ? 4.6 - mt * 0.38
      : isUphill
        ? 2.52 + mt * 0.34
        : 3.18;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f =
        (0.00068 * (0.32 + speedGap * 0.45) * surfaceGrip * slopeMult + uphillComp) * body.mass;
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
    const canDigHere =
      pig.grounded && pig.surface !== 'stream' && pig.surface !== 'wood_ramp';

    if (pig.burrowing) {
      pig.burrowTimer -= dtSec;
      if (!canDigHere || pig.burrowTimer <= 0) {
        pig.burrowing = false;
        body.collisionFilter.mask = CAT_TERRAIN | CAT_PIG | CAT_HAY | CAT_OVERPASS;
        pig.actionCooldown = this.rng.range(1.75, 2.35) - mt * 0.35;
        if (pig.surface === 'stream' || pig.surface === 'wood_ramp') {
          Matter.Body.setVelocity(body, { x: Math.max(1.8, body.velocity.x), y: -1.4 });
        }
      } else {
        const burrowSpeed = 3.05 + mt * 0.18;
        const speedGap = Math.max(0, burrowSpeed - body.velocity.x);
        const f =
          (0.00062 * (0.35 + speedGap * 0.48) + (isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00105 : 0)) *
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
        body.collisionFilter.mask = CAT_TERRAIN | CAT_PIG | CAT_OVERPASS;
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
    const flatSpeed = 2.86 + mt * 0.28;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0009 * skisMod : 0;
    const speedGap = Math.max(0, flatSpeed - body.velocity.x);
    if (speedGap > 0) {
      const f = (0.00052 * (0.3 + speedGap * 0.45) * grip + uphillComp) * body.mass;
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

    const topFlat = 3.28 + mt * 0.28;
    const targetSpeed = isDownhill
      ? topFlat * 1.16
      : isUphill
        ? 2.78 - mt * 0.26
        : topFlat;

    const uphillStr = (1.35 - mt * 0.32) * skisMod;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00094 * uphillStr : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00064 * (0.34 + speedGap * 0.46) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.82,
      });
    }
  }

  /** 7) Pogo (Stilt Spring Pole) — Tune HIGH (-1) <-> RAPID (+1) + Rhythm Combo Chain (0..4) */
  private stepPogo(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    mt: number,
    skisMod: number,
  ): void {
    const body = pig.body;
    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const grip = pig.surface === 'mud' ? 0.54 : pig.surface === 'oil' ? 0.3 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00075 * skisMod : 0;
      const speedGap = Math.max(0, 2.4 - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.0004 * (0.3 + speedGap * 0.4) * grip + uphillComp) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.78,
        });
      }

      if (pig.actionCooldown <= 0 && pig.jumpSuppressTimer <= 0) {
        // Rhythm Combo Chain: clean consecutive bounces build momentum & tighter hop cadence up to 4 stacks!
        const cleanLanding = Math.abs(body.angle) < 0.75 && pig.surface !== 'mud';
        if (cleanLanding) {
          pig.pogoCombo = Math.min(4, pig.pogoCombo + 1);
        } else {
          pig.pogoCombo = Math.max(0, pig.pogoCombo - 1);
        }

        const combo = pig.pogoCombo;
        const hopVx = (isUphill ? 2.48 : 2.72) + mt * 0.18 + combo * 0.16;
        const hopVy = (isUphill ? -3.85 : -3.65) + mt * 0.65 - combo * 0.07;
        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 0.34 + combo * 0.04, hopVx),
          y: Math.min(body.velocity.y - 0.95, hopVy),
        });
        pig.hopStretch = 1.0 + combo * 0.1;
        const baseCd = (0.74 - mt * 0.18) * (1 - combo * 0.065);
        pig.actionCooldown = this.rng.range(baseCd * 0.9, baseCd * 1.1);
        this.events.push({
          kind: 'pogo_hop',
          x: body.position.x,
          y: body.position.y + 8,
          pigIndex: pig.index,
          combo,
          intensity: 0.55 + combo * 0.11,
        });
      }
    } else if (body.velocity.x < 2.15 + pig.pogoCombo * 0.1) {
      Matter.Body.applyForce(body, body.position, { x: 0.00022 * body.mass, y: 0 });
    }
  }

  /** 8) Flap (Cardboard Farm Wings) — Tune SKIM (-1) <-> DART (+1) */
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
    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const speedGap = Math.max(0, 2.55 - body.velocity.x);
      if (speedGap > 0) {
        const f =
          (0.00044 * (0.3 + speedGap * 0.45) +
            (isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.0008 * skisMod : 0)) *
          body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    const lowEnough = distToGround < 14;
    if (pig.actionCooldown <= 0 && lowEnough) {
      const dartVx = 2.94 + mt * 0.26;
      const skimVy = -1.68 + mt * 0.22;
      Matter.Body.setVelocity(body, {
        x: Math.max(body.velocity.x + 0.42, dartVx),
        y: Math.min(body.velocity.y, skimVy),
      });
      pig.hopStretch = 0.85;
      const baseCd = 0.54 - mt * 0.08;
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
        x: body.velocity.x < 3.05 ? 0.00018 * body.mass : 0,
        y: -cushion,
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

    const doneAfterTimeout =
      this.firstFinishSec !== null &&
      this.raceElapsedSec - this.firstFinishSec >= POST_FIRST_FINISH_WRAP_SEC;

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
      const progress = Math.max(0, Math.min(1, (pig.body.position.x - this.track.startX) / raceSpan));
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
    const span = Math.max(1, this.track.finishX - this.track.startX);
    return Math.max(0, Math.min(1, (pig.body.position.x - this.track.startX) / span));
  }

  public destroy(): void {
    Matter.Events.off(this.physics.engine, 'collisionStart');
    Matter.Events.off(this.physics.engine, 'collisionEnd');
    this.physics.reset();
  }
}
