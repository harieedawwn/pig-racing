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
  type TrackData,
} from './TrackGenerator.ts';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export type RaceEventKind =
  | 'countdown_beat'
  | 'gate_open'
  | 'mud_splash'
  | 'ramp_clack'
  | 'hay_hit'
  | 'pig_bump'
  | 'rocket_burst'
  | 'spring_hop'
  | 'landing_thud'
  | 'struggle_hop'
  | 'oil_drop'
  | 'oil_slip'
  | 'skis_surge'
  | 'flame_vent'
  | 'flame_jostle'
  | 'glider_thermal'
  | 'bumper_ram'
  | 'coil_rebound'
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
}

/** Visible dark oil slick dropped onto the terrain surface by Oil pigs. */
export interface OilPuddle {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly slopeRad: number;
  readonly radius: number;
  readonly ownerSlot: number;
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

export interface CounterStats {
  oilDrops: number;
  oilSlips: number;
  skisOnOil: number;
  flameVents: number;
  flameJostles: number;
  gliderInThermal: number;
  gliderAirborne: number;
  bumperRams: number;
  coilRebounds: number;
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
  hopStretch: number;
  itemCooldown: number;
  gliderOpen: boolean;
  coilSnap: number;
  coilCooldown: number;
  skisSurgeTimer: number;
  oilSlipCooldown: number;
  flameHitCooldown: number;
  mudEmitTimer: number;
  prevVy: number;
  stallAnchorX: number;
  stallTimer: number;
  finished: boolean;
  finishTimeSec: number | null;
  placement: number | null;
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
  readonly finishTimeSec: number;
  readonly finishedNaturally: boolean;
  readonly progress: number;
}

export interface RaceSimOptions {
  readonly seed: number;
  readonly humanPlayers?: number;
  readonly racers?: readonly RacerConfig[];
  readonly chaosMode?: ChaosMode;
  readonly waitForAllFinish?: boolean;
}

const COUNTDOWN_BEAT_TIMES = [0.0, 0.58, 1.16] as const;
const GATE_OPEN_TIME_SEC = 1.72;
const POST_FIRST_FINISH_WRAP_SEC = 5.0;
const POST_ALL_FINISH_DELAY_SEC = 0.75;

const CAT_TERRAIN = 0x0001;
const CAT_PIG = 0x0002;
const CAT_HAY = 0x0004;
const CAT_GATE = 0x0008;

/** Maps 1..5 Tune notch cleanly onto [-1, +1] (3 => 0 neutral). */
function tuneNorm(tune: number): number {
  return Math.max(-1, Math.min(1, (tune - 3) / 2));
}

/**
 * Deterministic 60Hz Matter.js race simulation engine (zero DOM / Pixi dependencies).
 * Supports 2–4 racers configured with zero-sum Tunable Moves & 6 Physical Counter Items.
 */
export class RaceSimulation {
  public readonly track: TrackData;
  public readonly chaosMode: ChaosMode;
  public readonly pigs: PigSimState[] = [];
  public readonly hayBales: HayBaleState[] = [];
  public readonly oilPuddles: OilPuddle[] = [];
  public readonly thermalColumns: ThermalColumn[] = [];
  public readonly gateBody: Matter.Body;
  public readonly gateClosedY: number;

  public phase: RacePhase = 'countdown';
  public countdownClock = 0;
  public countdownLights = 0;
  public gateLiftProgress = 0;
  public raceElapsedSec = 0;
  public firstFinishSec: number | null = null;
  public allFinishSec: number | null = null;
  public results: RaceResultEntry[] = [];
  public readonly counterStats: CounterStats = {
    oilDrops: 0,
    oilSlips: 0,
    skisOnOil: 0,
    flameVents: 0,
    flameJostles: 0,
    gliderInThermal: 0,
    gliderAirborne: 0,
    bumperRams: 0,
    coilRebounds: 0,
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

  constructor(options: RaceSimOptions) {
    this.chaosMode = options.chaosMode ?? 'std';
    this.waitForAllFinish = options.waitForAllFinish ?? false;
    this.track = generateTrack(options.seed, this.chaosMode);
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
      const body = Matter.Bodies.rectangle(spawn.x, spawn.y, spawn.width, spawn.height, {
        chamfer: { radius: 4 },
        density: 0.0009,
        friction: 0.12,
        frictionStatic: 0,
        frictionAir: 0.012,
        restitution: 0.28,
        slop: 0.01,
        label: `hay:${spawn.id}`,
        collisionFilter: {
          category: CAT_HAY,
          mask: CAT_TERRAIN | CAT_PIG | CAT_HAY,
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
        friction: 0.2,
        restitution: 0.2,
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
    const allSlots = [132, 160, 188, 216];
    // Right-justify active slots right behind the drop gate for 2P/3P/4P
    const activeSlots = allSlots.slice(4 - count);
    const shuffledIndices = this.rng.shuffle(racers.map((_, idx) => idx));
    const bodies: Matter.Body[] = [];

    for (let i = 0; i < count; i++) {
      const cfg = racers[i]!;
      const { moveId, moveTune, itemId, itemTune } = cfg.loadout;
      const mt = tuneNorm(moveTune);
      const it = tuneNorm(itemTune);

      const gridPos = shuffledIndices.indexOf(i);
      const startX = activeSlots[gridPos >= 0 ? gridPos : i] ?? 170;

      const isRoll = moveId === 'roll';
      const bodyW = isRoll ? 22 : moveId === 'spring' ? 25 : 26;
      const bodyH = isRoll ? 20 : 16;
      const chamferR = isRoll ? 9.5 : 7.5;

      // Zero-sum Roll density trade-off (HEAVY <-> NIMBLE) + Bumper iron weight
      let density =
        moveId === 'roll'
          ? 0.0048 - mt * 0.0012 // 0.0060 (HEAVY) .. 0.0036 (NIMBLE)
          : moveId === 'trot'
            ? 0.0028
            : moveId === 'rocket'
              ? 0.0025
              : 0.0024;
      if (itemId === 'bumper') {
        density *= 1.12 + Math.max(0, it) * 0.06; // GUARD adds extra bracing mass
      }

      const restitution =
        itemId === 'coil'
          ? 0.36
          : moveId === 'spring'
            ? 0.34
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
        frictionAir: moveId === 'roll' ? 0.0036 : moveId === 'spring' ? 0.0042 : 0.0048,
        restitution,
        slop: 0.01,
        label: `pig:${i}`,
        collisionFilter: {
          category: CAT_PIG,
          mask: CAT_TERRAIN | CAT_PIG | CAT_HAY | CAT_GATE,
        },
      });

      const initialItemCooldown =
        itemId === 'oil'
          ? it < 0
            ? this.rng.range(1.0, 1.5) // EARLY tune drops right out of the barn
            : this.rng.range(2.6, 3.8)
          : itemId === 'flame'
            ? this.rng.range(1.2, 2.0)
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
            ? this.rng.range(0.5, 1.0)
            : moveId === 'spring'
              ? this.rng.range(0.18, 0.42)
              : 0,
        burstRemaining: 0,
        hopStretch: 0,
        itemCooldown: initialItemCooldown,
        gliderOpen: false,
        coilSnap: 0,
        coilCooldown: 0,
        skisSurgeTimer: 0,
        oilSlipCooldown: 0,
        flameHitCooldown: 0,
        mudEmitTimer: 0,
        prevVy: 0,
        stallAnchorX: startX,
        stallTimer: 0,
        finished: false,
        finishTimeSec: null,
        placement: null,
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

  private triggerCoilSlingshot(pig: PigSimState, impactEnergy: number): void {
    if (pig.coilCooldown > 0 || pig.finished) return;
    const it = tuneNorm(pig.loadout.itemTune); // -1 = SNAP (flat billiard), +1 = VAULT (angled leap)
    const forwardBoost = Math.min(3.4, (2.25 - it * 0.55) * Math.max(0.75, impactEnergy));
    const upwardBoost = (1.65 + it * 1.15) * Math.max(0.8, impactEnergy);

    Matter.Body.setVelocity(pig.body, {
      x: Math.min(7.2, Math.max(pig.body.velocity.x + forwardBoost, 3.6)),
      y: Math.max(-5.8, Math.min(pig.body.velocity.y, -upwardBoost)),
    });
    pig.coilSnap = 1.0;
    pig.coilCooldown = 0.65;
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

    // Coil hard-landing rebound converts vertical impact into forward snap!
    if (pig.loadout.itemId === 'coil' && pig.prevVy > 3.55 && pig.coilCooldown <= 0) {
      this.triggerCoilSlingshot(pig, Math.min(1.25, pig.prevVy / 4.2));
      return;
    }

    if (pig.prevVy > 2.35) {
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
    if (relSpeed < 0.75) return;

    const chaosScale = this.chaosMode === 'wild' ? 1.38 : 1.0;
    const dir = pigA.body.position.x <= pigB.body.position.x ? 1 : -1;
    const rear = dir === 1 ? pigA : pigB;
    const front = dir === 1 ? pigB : pigA;

    const massRear = rear.body.mass;
    const massFront = front.body.mass;
    const frontShare = massRear / (massRear + massFront);
    const rearShare = massFront / (massRear + massFront);

    // Bumper offensive ram multiplier & defensive guard resistance
    let ramMult = 1.0;
    if (rear.loadout.itemId === 'bumper') {
      const it = tuneNorm(rear.loadout.itemTune); // -1 = RAM (max shove), +1 = GUARD
      ramMult = 1.62 - it * 0.34;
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
      const it = tuneNorm(front.loadout.itemTune); // +1 = GUARD braces against knockback
      frontGuardMult = 0.78 - it * 0.24;
    }

    const baseShove = Math.min(2.8, (relSpeed * 0.44 + 0.58) * chaosScale);

    // COIL COUNTER: Front pig wearing Coil absorbs impact from rear pig (especially Bumper/Roll!)
    // and slingshots forward like a billiard shot!
    if (front.loadout.itemId === 'coil' && front.coilCooldown <= 0) {
      const energy = Math.min(1.5, (relSpeed * 0.35 + 0.7) * ramMult * chaosScale);
      this.triggerCoilSlingshot(front, energy);
      // Recoil the attacker backward slightly on spring absorption!
      Matter.Body.setVelocity(rear.body, {
        x: Math.max(0.25, rear.body.velocity.x - 0.85 * rearShare),
        y: Math.max(-4.0, rear.body.velocity.y - 0.7),
      });
      return;
    }

    // Standard / Bumper / Heavy Roller impact transfer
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

    // If rear pig also has Coil and bumps into a slower pig ahead, pop it cleanly over!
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
    if (speed < 0.2) return;

    const chaosScale = this.chaosMode === 'wild' ? 1.3 : 1.0;
    const isHeavy = pig.loadout.moveId === 'roll' || pig.loadout.itemId === 'bumper';
    const isBumper = pig.loadout.itemId === 'bumper';
    const kickX = (isHeavy ? Math.max(4.0, speed * 1.45) : Math.max(2.2, speed * 0.95)) * chaosScale;
    const kickY = (isHeavy ? -3.6 : -2.4) * chaosScale;

    Matter.Body.setVelocity(hay.body, {
      x: hay.body.velocity.x + kickX,
      y: Math.min(hay.body.velocity.y, kickY),
    });
    Matter.Body.setAngularVelocity(
      hay.body,
      (this.rng.next() - 0.3) * (isHeavy ? 0.36 : 0.22),
    );

    if (isBumper) {
      this.counterStats.bumperRams += 1;
    }

    // Bumper & Heavy Roll & Spring Hopper plow/clear hay with zero slowdown
    if (!isHeavy && pig.loadout.moveId !== 'spring') {
      Matter.Body.setVelocity(pig.body, {
        x: Math.max(1.2, pig.body.velocity.x * 0.88),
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
    }

    // Decay active oil puddles & flame thermal columns
    for (let i = this.oilPuddles.length - 1; i >= 0; i--) {
      const p = this.oilPuddles[i]!;
      p.age += dtSec;
      p.life -= dtSec;
      if (p.life <= 0) this.oilPuddles.splice(i, 1);
    }
    for (let i = this.thermalColumns.length - 1; i >= 0; i--) {
      const c = this.thermalColumns[i]!;
      c.age += dtSec;
      c.life -= dtSec;
      if (c.life <= 0) this.thermalColumns.splice(i, 1);
    }

    for (const pig of this.pigs) {
      this.updatePigPhysics(pig, dtSec);
    }

    this.checkFinishAndWrap();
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
        const startKick = pig.loadout.moveId === 'roll' ? 1.05 : 1.55;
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
    pig.oilSlipCooldown = Math.max(0, pig.oilSlipCooldown - dtSec);
    pig.flameHitCooldown = Math.max(0, pig.flameHitCooldown - dtSec);
    pig.mudEmitTimer = Math.max(0, pig.mudEmitTimer - dtSec);
    pig.gliderOpen = false;

    // Finish crossing check
    if (!pig.finished && x >= this.track.finishX) {
      pig.finished = true;
      pig.finishTimeSec = this.raceElapsedSec;
      this.finishCounter += 1;
      pig.placement = this.finishCounter;
      body.collisionFilter.mask = CAT_TERRAIN | CAT_HAY;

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
    // 1) Item Emitters (Oil drops & Flame thermal columns)
    // ------------------------------------------------------------------
    if (itemId === 'oil') {
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && pig.grounded && x > this.track.gateX + 45) {
        // Tune EARLY (-1) drops rapidly early in track; LATE (+1) concentrates drops later!
        const phaseBias = it < 0 ? (progress < 0.55 ? 0.65 : 1.45) : it > 0 ? (progress > 0.42 ? 0.65 : 1.45) : 1.0;
        pig.itemCooldown = this.rng.range(2.4, 3.2) * phaseBias;
        const dropX = x - 14;
        const dropSample = sampleSurfaceAt(this.track, dropX);
        const dropY = sampleHeightAt(this.track.samples, this.track.sampleStep, dropX);
        if (this.oilPuddles.length < 32) {
          this.oilPuddles.push({
            id: this.nextPhenomenonId++,
            x: dropX,
            y: dropY,
            slopeRad: dropSample.slopeRad,
            radius: 24,
            ownerSlot: pig.slotIndex,
            age: 0,
            life: 16,
            maxLife: 16,
          });
          this.counterStats.oilDrops += 1;
          this.events.push({
            kind: 'oil_drop',
            x: dropX,
            y: dropY - 2,
            pigIndex: pig.index,
          });
        }
      }
    } else if (itemId === 'flame') {
      pig.itemCooldown -= dtSec;
      if (pig.itemCooldown <= 0 && x > this.track.gateX + 40) {
        // Tune HOT (-1) = intense narrow column; WIDE (+1) = broader gentler plume
        pig.itemCooldown = this.rng.range(2.2, 2.9);
        const colX = x - 18;
        const colBaseY = sampleHeightAt(this.track.samples, this.track.sampleStep, colX);
        if (this.thermalColumns.length < 24) {
          this.thermalColumns.push({
            id: this.nextPhenomenonId++,
            x: colX,
            baseY: colBaseY,
            width: 48 + it * 18, // 30 (HOT) .. 66 (WIDE)
            height: 112 - it * 14, // 126 (HOT) .. 98 (WIDE)
            strength: 1.05 - it * 0.28, // 1.33 (HOT) .. 0.77 (WIDE)
            ownerSlot: pig.slotIndex,
            age: 0,
            life: 4.8,
            maxLife: 4.8,
          });
          this.counterStats.flameVents += 1;
          this.events.push({
            kind: 'flame_vent',
            x: colX,
            y: colBaseY - 8,
            pigIndex: pig.index,
          });
        }
      }
    }

    // ------------------------------------------------------------------
    // 2) World Phenomenon Interactions (Oil Puddles + Flame Thermals)
    // ------------------------------------------------------------------
    let onDroppedOil = false;
    for (const puddle of this.oilPuddles) {
      if (puddle.ownerSlot === pig.slotIndex && puddle.age < 0.45) continue;
      if (pig.grounded && Math.abs(x - puddle.x) <= puddle.radius) {
        onDroppedOil = true;
        break;
      }
    }

    const onAnyOil = (pig.grounded && pig.surface === 'oil') || onDroppedOil;

    if (onAnyOil) {
      if (itemId === 'skis') {
        // SKIS COUNTER/SYNERGY: Massive smooth low-friction surge forward!
        const surgeStrength = (0.00145 - it * 0.00038) * body.mass; // GLIDE (-1) stronger surge
        if (body.velocity.x < 5.9 - it * 0.45) {
          Matter.Body.applyForce(body, body.position, {
            x: tangentX * surgeStrength,
            y: tangentY * surgeStrength * 0.7,
          });
        }
        if (pig.skisSurgeTimer <= 0) {
          pig.skisSurgeTimer = 0.35;
          this.counterStats.skisOnOil += 1;
          this.events.push({
            kind: 'skis_surge',
            x,
            y: groundY - 2,
            pigIndex: pig.index,
          });
        }
      } else if (onDroppedOil && pig.oilSlipCooldown <= 0) {
        // Non-Skis pigs hitting an Oil trap lose traction & spin/slide wildly!
        pig.oilSlipCooldown = 0.75;
        this.counterStats.oilSlips += 1;
        Matter.Body.setVelocity(body, {
          x: Math.max(0.65, body.velocity.x * 0.68),
          y: Math.min(body.velocity.y, -0.8),
        });
        Matter.Body.setAngularVelocity(
          body,
          body.angularVelocity + (this.rng.next() < 0.5 ? 0.17 : -0.17),
        );
        this.events.push({
          kind: 'oil_slip',
          x,
          y: groundY - 2,
          pigIndex: pig.index,
        });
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
        // GLIDER COUNTER/SYNERGY: Catch the Flame thermal & soar forward over rivals/mud!
        pig.gliderOpen = true;
        const liftForce = (0.0023 - it * 0.00045) * inThermal.strength * body.mass;
        const glideForward = (0.00115 + it * 0.00038) * inThermal.strength * body.mass;
        if (body.velocity.y > -4.2) {
          Matter.Body.applyForce(body, body.position, {
            x: glideForward,
            y: -liftForce,
          });
        }
        if (pig.flameHitCooldown <= 0) {
          pig.flameHitCooldown = 0.55;
          this.counterStats.gliderInThermal += 1;
          this.events.push({
            kind: 'glider_thermal',
            x,
            y,
            pigIndex: pig.index,
          });
        }
      } else if (pig.flameHitCooldown <= 0) {
        // Non-Glider tailgaters get jostled backward by hot thermal blast!
        pig.flameHitCooldown = 0.7;
        this.counterStats.flameJostles += 1;
        Matter.Body.setVelocity(body, {
          x: Math.max(0.5, body.velocity.x - 0.95 * inThermal.strength),
          y: Math.min(body.velocity.y, -1.85 * inThermal.strength),
        });
        Matter.Body.setAngularVelocity(body, body.angularVelocity - 0.12 * inThermal.strength);
        this.events.push({
          kind: 'flame_jostle',
          x,
          y,
          pigIndex: pig.index,
        });
      }
    }

    // Glider natural airtime deployment (off jump ramps / spring hops!)
    if (itemId === 'glider' && !pig.grounded && distToGround > 13 && body.velocity.y > -0.4) {
      pig.gliderOpen = true;
      // LIFT (-1) floats slowly downward; DIVE (+1) swoops forward faster!
      const liftCancel = (0.00072 - it * 0.00024) * body.mass;
      const swoopForward = (0.00042 + it * 0.00022) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: body.velocity.x < 4.8 ? swoopForward : 0,
        y: -liftCancel,
      });
      if (pig.flameHitCooldown <= 0) {
        pig.flameHitCooldown = 0.85;
        this.counterStats.gliderAirborne += 1;
      }
    }

    // ------------------------------------------------------------------
    // 3) Ground Surface Damping & Oil Downhill Slide
    // ------------------------------------------------------------------
    const mudResBase =
      moveId === 'trot'
        ? 0.84 - mt * 0.14 // GRIP (-1) = 0.98, PACE (+1) = 0.70
        : moveId === 'roll'
          ? 0.56
          : moveId === 'spring'
            ? 0.46
            : 0.36;

    if (pig.grounded) {
      let surfaceDamp = 0.014;
      if (pig.surface === 'mud') {
        surfaceDamp = 0.078 * (1 - mudResBase * 0.62);
      } else if (pig.surface === 'oil' || onDroppedOil) {
        surfaceDamp = itemId === 'skis' ? 0.0008 : 0.0015;
      } else if (pig.surface === 'wood_ramp') {
        surfaceDamp = 0.004;
      } else if (pig.surface === 'cobble') {
        surfaceDamp = 0.018;
      }
      if (moveId === 'roll') {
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
      }
    }

    if (pig.grounded && pig.surface === 'oil' && isDownhill) {
      const oilPush = Math.sin(pig.slopeRad) * body.mass * (itemId === 'skis' ? 0.00145 : 0.0011);
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * oilPush,
        y: tangentY * oilPush,
      });
    }

    // Skis zero-sum trade-off: slightly looser dry uphill traction (especially at GLIDE -1)
    const skisUphillMod =
      itemId === 'skis' && isUphill && pig.surface !== 'oil'
        ? 0.9 + it * 0.06 // 0.84 (GLIDE) .. 0.96 (CARVE)
        : 1.0;

    // ------------------------------------------------------------------
    // 4) Tunable Move Propulsion (4 Zero-Sum Tunable Moves)
    // ------------------------------------------------------------------
    if (moveId === 'trot') {
      this.stepTrot(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
    } else if (moveId === 'rocket') {
      this.stepRocket(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
    } else if (moveId === 'spring') {
      this.stepSpring(pig, dtSec, tangentX, tangentY, isUphill, mt, skisUphillMod);
    } else {
      this.stepRoll(pig, tangentX, tangentY, isUphill, isDownhill, mt, skisUphillMod);
    }

    // ------------------------------------------------------------------
    // 5) Gentle Self-Righting & Anti-Stall Failsafe
    // ------------------------------------------------------------------
    if (moveId !== 'roll') {
      let righting = moveId === 'spring' ? 0.068 : moveId === 'trot' ? 0.065 : 0.052;
      if (itemId === 'bumper' && it > 0) {
        righting += it * 0.018; // GUARD steadies landings
      }
      if (pig.gliderOpen) {
        righting = 0.09; // Glider stabilizes pitch cleanly while soaring
      }
      this.applySelfRighting(pig, righting, pig.grounded ? pig.slopeRad * 0.65 : 0);
    }

    if (x > pig.stallAnchorX + 16) {
      pig.stallAnchorX = x;
      pig.stallTimer = 0;
    } else if (body.velocity.x < 0.55) {
      pig.stallTimer += dtSec;
      if (pig.stallTimer >= 2.5) {
        pig.stallTimer = 0;
        pig.stallAnchorX = x;
        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 2.1, 2.45),
          y: -4.4,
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

  /** Trot — Tune GRIP (-1) <-> PACE (+1) */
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

    const mudGrip = 0.9 - mt * 0.12;
    const surfaceGrip = pig.surface === 'oil' ? 0.32 : pig.surface === 'mud' ? mudGrip : 1.0;
    const uphillStr = (1.5 - mt * 0.24) * skisMod;
    const flatSpeed = 3.16 + mt * 0.22; // 2.94 (GRIP) .. 3.38 (PACE)
    const targetSpeed = isUphill ? flatSpeed * (0.94 - mt * 0.05) : flatSpeed;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00105 * uphillStr : 0;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00058 * (0.3 + speedGap * 0.45) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.85,
      });
    }

    pig.trotTimer -= dtSec;
    if (pig.trotTimer <= 0) {
      pig.trotTimer = 0.16 - mt * 0.02;
      if (body.velocity.x < targetSpeed * 1.02) {
        const kick = (isUphill ? 0.24 - mt * 0.04 : 0.15 + mt * 0.03) * surfaceGrip;
        Matter.Body.setVelocity(body, {
          x: body.velocity.x + tangentX * kick,
          y: body.velocity.y + Math.min(-0.08, tangentY * kick),
        });
      }
    }
  }

  /** Rocket — Tune BLAST (-1) <-> BURN (+1) */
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

    if (pig.grounded && pig.burstRemaining <= 0) {
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.46 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00082 * skisMod : 0;
      const speedGap = Math.max(0, 2.48 - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.00043 * (0.3 + speedGap * 0.45) * grip + uphillComp * grip) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    if (pig.burstRemaining > 0) {
      pig.burstRemaining = Math.max(0, pig.burstRemaining - dtSec);
      const clampedAngle = Math.max(
        -0.4,
        Math.min(0.35, Math.atan2(Math.sin(body.angle), Math.cos(body.angle))),
      );
      const thrustAngle = clampedAngle - 0.04;
      // BLAST (-1): big 0.00182 thrust; BURN (+1): steady 0.00108 thrust
      const thrustMag = (0.00144 - mt * 0.00036) * body.mass;
      const capVx = 5.6 - mt * 0.7;
      if (body.velocity.x < capVx) {
        Matter.Body.applyForce(body, body.position, {
          x: Math.cos(thrustAngle) * thrustMag,
          y: Math.sin(thrustAngle) * thrustMag,
        });
      }
      if (pig.surface === 'wood_ramp' || !pig.grounded) {
        Matter.Body.setAngularVelocity(body, body.angularVelocity - (0.003 - mt * 0.001));
      }
    } else {
      pig.actionCooldown -= dtSec;
      if (pig.actionCooldown <= 0) {
        // BLAST (-1): longer 0.72s burst, longer 2.65s cooldown; BURN (+1): frequent 0.56s pulses every 1.45s
        pig.burstRemaining = 0.66 - mt * 0.1;
        const baseCd = 2.1 - mt * 0.62;
        pig.actionCooldown = this.rng.range(baseCd * 0.88, baseCd * 1.12);
        this.events.push({
          kind: 'rocket_burst',
          x: body.position.x - 10,
          y: body.position.y - 3,
          pigIndex: pig.index,
        });
      }
    }
  }

  /** Spring — Tune ARC (-1) <-> HOP (+1) */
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
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.55 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00075 * skisMod : 0;
      const speedGap = Math.max(0, 2.34 + mt * 0.16 - body.velocity.x);
      if (speedGap > 0) {
        const f = (0.00041 * (0.3 + speedGap * 0.42) * grip + uphillComp) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.78,
        });
      }

      if (pig.actionCooldown <= 0) {
        const inMudOrCobble = pig.surface === 'mud' || pig.surface === 'cobble';
        // ARC (-1): tall parabolic leaps, longer cooldown; HOP (+1): low rapid rhythmic hops
        const baseVx = inMudOrCobble ? 3.12 : isUphill ? 2.48 : 2.86;
        const baseVy = inMudOrCobble ? -4.25 : isUphill ? -4.0 : -3.7;
        const hopVx = baseVx - mt * 0.18;
        const hopVy = baseVy + mt * 0.65;

        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 0.45, hopVx),
          y: Math.min(body.velocity.y - 1.15, hopVy),
        });
        Matter.Body.setAngularVelocity(body, -0.05);
        pig.hopStretch = 1.0;

        const baseCd = 0.96 - mt * 0.28; // 1.24s (ARC) .. 0.68s (HOP)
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

  /** Roll — Tune HEAVY (-1) <-> NIMBLE (+1) */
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

    const targetSpin = isDownhill ? 0.26 : isUphill ? 0.14 + mt * 0.03 : 0.2;
    if (body.angularVelocity < targetSpin) {
      Matter.Body.setAngularVelocity(body, body.angularVelocity + 0.016);
    }

    const surfaceGrip = pig.surface === 'oil' ? 0.55 : pig.surface === 'mud' ? 0.68 : 1.0;
    const uphillStr = (0.92 + mt * 0.28) * skisMod; // HEAVY slower uphill, NIMBLE climbs quicker
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00072 * uphillStr : 0;
    const slopeMult = isDownhill ? 1.65 - mt * 0.25 : isUphill ? uphillStr : 1.05;
    const targetSpeed = isDownhill
      ? 4.65 - mt * 0.42 // HEAVY bombs downhill faster!
      : isUphill
        ? 2.45 + mt * 0.34 // NIMBLE climbs faster!
        : 3.12;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (0.00066 * (0.32 + speedGap * 0.45) * surfaceGrip * slopeMult + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.8,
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
      const timeSec = pig.finishTimeSec ?? this.raceElapsedSec;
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
        finishTimeSec: timeSec,
        finishedNaturally: pig.finished,
        progress,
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
