import Matter from 'matter-js';
import { FIXED_DT_MS, FixedPhysicsWorld } from '../physics/fixedStep.ts';
import {
  getPlayerTag,
  PIG_ARCHETYPES,
  type PigArchetypeId,
  type PigArchetypeSpec,
} from './archetypes.ts';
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

export interface PigSimState {
  readonly index: number;
  readonly spec: PigArchetypeSpec;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly body: Matter.Body;
  grounded: boolean;
  surface: SurfaceKind;
  slopeRad: number;
  trotTimer: number;
  actionCooldown: number;
  burstRemaining: number;
  hopStretch: number;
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
  readonly archetypeId: PigArchetypeId;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly placement: number;
  readonly finishTimeSec: number;
  readonly finishedNaturally: boolean;
  readonly progress: number;
}

export interface RaceSimOptions {
  readonly seed: number;
  readonly humanPlayers: number;
  /**
   * When true (used in headless tests), lets all 4 pigs physically cross the
   * finish line instead of wrapping 5s after 1st place crosses.
   */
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

/**
 * Deterministic 60Hz Matter.js race simulation engine (zero DOM / Pixi dependencies).
 * Drives the exact same physics loop in the browser and headless Node verification tests.
 */
export class RaceSimulation {
  public readonly track: TrackData;
  public readonly humanPlayers: number;
  public readonly pigs: PigSimState[] = [];
  public readonly hayBales: HayBaleState[] = [];
  public readonly gateBody: Matter.Body;
  public readonly gateClosedY: number;

  public phase: RacePhase = 'countdown';
  public countdownClock = 0;
  public countdownLights = 0; // 0, 1, 2, 3
  public gateLiftProgress = 0; // 0 = closed, 1 = fully lifted
  public raceElapsedSec = 0;
  public firstFinishSec: number | null = null;
  public allFinishSec: number | null = null;
  public results: RaceResultEntry[] = [];

  private readonly physics: FixedPhysicsWorld;
  private readonly rng: SeededRNG;
  private readonly waitForAllFinish: boolean;
  private readonly events: RaceEvent[] = [];
  private readonly bodyToPig = new Map<number, PigSimState>();
  private readonly bodyToHay = new Map<number, HayBaleState>();
  private readonly terrainContacts = new Map<number, number>();
  private finishCounter = 0;
  private emittedBeats = 0;

  constructor(options: RaceSimOptions) {
    this.humanPlayers = Math.max(1, Math.min(4, options.humanPlayers));
    this.waitForAllFinish = options.waitForAllFinish ?? false;
    this.track = generateTrack(options.seed);
    this.rng = new SeededRNG(options.seed ^ 0x51a7c3);
    this.physics = new FixedPhysicsWorld();
    // Crisp, snappy arcade-physics gravity tuned for 270px side-view height
    this.physics.engine.gravity.y = 1.12;
    this.physics.engine.positionIterations = 8;
    this.physics.engine.velocityIterations = 6;

    this.buildTerrainBodies();
    this.gateClosedY = sampleHeightAt(this.track.samples, this.track.sampleStep, this.track.gateX) - 26;
    this.gateBody = this.buildStartGate();
    this.buildHayBales();
    this.buildWoodBumps();
    this.buildPigs();
    this.attachCollisionHandlers();
  }

  private buildTerrainBodies(): void {
    const { samples } = this.track;
    const SLAB_THICKNESS = 112;
    const bodies: Matter.Body[] = [];

    // Merge consecutive collinear segments of the same surface to minimize seam count,
    // and build flush overlapping tilted slabs (zero top-edge notch, frictionStatic = 0)
    // so rounded pig capsules glide smoothly across crests and dips with zero phantom catches.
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

      // Flush top edge with tiny +1.5px tangent overlap and zero top-corner recess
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

    // Left barn wall & far right catch wall so nothing escapes world bounds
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

  private buildPigs(): void {
    // 4 staggered slots right behind the starting gate (shuffled per seed for fairness)
    const slotXs = [132, 160, 188, 216];
    const bodies: Matter.Body[] = [];

    for (let i = 0; i < PIG_ARCHETYPES.length; i++) {
      const spec = PIG_ARCHETYPES[i]!;
      const slotIdx = this.track.gridOrder.indexOf(i);
      const startX = slotXs[slotIdx >= 0 ? slotIdx : i] ?? 170;
      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, startX);
      const startY = groundY - spec.bodyHeight * 0.5 - 2;

      const body = Matter.Bodies.rectangle(startX, startY, spec.bodyWidth, spec.bodyHeight, {
        chamfer: { radius: spec.chamferRadius },
        density: spec.density,
        friction: spec.friction,
        frictionStatic: 0,
        frictionAir: spec.frictionAir,
        restitution: spec.restitution,
        slop: 0.01,
        label: `pig:${i}`,
        collisionFilter: {
          category: CAT_PIG,
          mask: CAT_TERRAIN | CAT_PIG | CAT_HAY | CAT_GATE,
        },
      });

      const pigState: PigSimState = {
        index: i,
        spec,
        tag: getPlayerTag(i, this.humanPlayers),
        isHuman: i < this.humanPlayers,
        body,
        grounded: true,
        surface: 'dirt',
        slopeRad: 0,
        trotTimer: this.rng.range(0.02, 0.14),
        actionCooldown:
          spec.id === 'rocket'
            ? this.rng.range(0.55, 1.05)
            : spec.id === 'hopper'
              ? this.rng.range(0.18, 0.45)
              : 0,
        burstRemaining: 0,
        hopStretch: 0,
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

        // Track active terrain contacts per pig
        if (pigA && b.label.startsWith('terrain:')) {
          this.terrainContacts.set(a.id, (this.terrainContacts.get(a.id) ?? 0) + 1);
          this.onPigTerrainTouch(pigA, b.label.slice(8) as SurfaceKind);
        }
        if (pigB && a.label.startsWith('terrain:')) {
          this.terrainContacts.set(b.id, (this.terrainContacts.get(b.id) ?? 0) + 1);
          this.onPigTerrainTouch(pigB, a.label.slice(8) as SurfaceKind);
        }

        // Pig-to-Pig chaotic bump & shove impulses
        if (pigA && pigB && this.phase === 'racing') {
          this.onPigVsPig(pigA, pigB);
        }

        // Pig vs loose Hay Bale impact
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

  private onPigTerrainTouch(pig: PigSimState, surf: SurfaceKind): void {
    if (this.phase !== 'racing') return;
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
    if (relSpeed < 0.9) return;

    const massA = pigA.body.mass;
    const massB = pigB.body.mass;
    const dir = pigA.body.position.x <= pigB.body.position.x ? 1 : -1;

    // Heavier pig (e.g. Heavy Roller) knocks lighter pig flying forward/upward!
    const heavyBonusA = massB / (massA + massB);
    const heavyBonusB = massA / (massA + massB);
    const shove = Math.min(2.4, relSpeed * 0.42 + 0.55);

    // Push front pig ahead with playful pop so traffic never deadlocks
    const front = dir === 1 ? pigB : pigA;
    const rear = dir === 1 ? pigA : pigB;
    const frontFactor = dir === 1 ? heavyBonusB : heavyBonusA;
    const rearFactor = dir === 1 ? heavyBonusA : heavyBonusB;

    Matter.Body.setVelocity(front.body, {
      x: Math.min(8.5, front.body.velocity.x + shove * (0.6 + frontFactor)),
      y: Math.max(-5.2, front.body.velocity.y - (0.65 + frontFactor * 1.1)),
    });

    // Slight bounce/vault on rear pig if it's lighter, or plow-through if heavy roller
    const rearPop = rear.spec.id === 'roller' ? 0.15 : 0.75 * rearFactor;
    Matter.Body.setVelocity(rear.body, {
      x: Math.max(0.4, rear.body.velocity.x - shove * 0.25 * rearFactor),
      y: Math.max(-4.5, rear.body.velocity.y - rearPop),
    });

    this.events.push({
      kind: 'pig_bump',
      x: (pigA.body.position.x + pigB.body.position.x) * 0.5,
      y: (pigA.body.position.y + pigB.body.position.y) * 0.5,
      intensity: Math.min(1, relSpeed / 4.5),
    });
  }

  private onPigVsHay(pig: PigSimState, hay: HayBaleState): void {
    const speed = Math.hypot(pig.body.velocity.x, pig.body.velocity.y);
    if (speed < 0.2) return;

    const isRoller = pig.spec.id === 'roller';
    const kickX = isRoller ? Math.max(3.8, speed * 1.4) : Math.max(2.2, speed * 0.95);
    const kickY = isRoller ? -3.4 : -2.4;
    Matter.Body.setVelocity(hay.body, {
      x: hay.body.velocity.x + kickX,
      y: Math.min(hay.body.velocity.y, kickY),
    });
    Matter.Body.setAngularVelocity(hay.body, (this.rng.next() - 0.3) * (isRoller ? 0.34 : 0.22));

    // Lighter non-hopper pigs lose a tiny bit of speed ramming hay; Roller plows cleanly
    if (!isRoller && pig.spec.id !== 'hopper') {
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

  /** Advance simulation by elapsed frame delta (ms) using strictly fixed 60Hz steps. */
  public update(frameDeltaMs: number): number {
    return this.physics.advance(frameDeltaMs, (dtMs) => {
      this.onFixedStep(dtMs / 1000);
    });
  }

  /** Step exactly one fixed 1/60s physics frame (ideal for headless verification). */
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

    // Animate gate smoothly lifting up once race starts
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
      // Give every pig an eager opening kick out of the barn!
      for (const pig of this.pigs) {
        const startKick = pig.spec.id === 'roller' ? 1.05 : 1.55;
        Matter.Body.setVelocity(pig.body, { x: startKick, y: -0.35 });
      }
    }
  }

  private stabilizePigsPreStart(): void {
    for (const pig of this.pigs) {
      // Gentle idle anticipation bounce behind the closed gate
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
    const spec = pig.spec;
    const x = body.position.x;
    const y = body.position.y;

    const sample = sampleSurfaceAt(this.track, x);
    const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, x);
    const distToGround = groundY - (y + spec.bodyHeight * 0.5);
    const hasContact = (this.terrainContacts.get(body.id) ?? 0) > 0;

    pig.grounded = hasContact || (distToGround <= 6 && distToGround >= -14);
    pig.surface = sample.surface;
    pig.slopeRad = sample.slopeRad;
    pig.hopStretch = Math.max(0, pig.hopStretch - dtSec * 3.5);
    pig.mudEmitTimer = Math.max(0, pig.mudEmitTimer - dtSec);

    // Check finish line crossing
    if (!pig.finished && x >= this.track.finishX) {
      pig.finished = true;
      pig.finishTimeSec = this.raceElapsedSec;
      this.finishCounter += 1;
      pig.placement = this.finishCounter;
      // Clear pig-to-pig blocking once crossed so trailing pigs never pile into a stopped winner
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

    // After crossing finish line, trot happily into the victory runoff zone then slow gently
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

    // Surface & slope helpers
    const tangentX = Math.cos(pig.slopeRad);
    const tangentY = Math.sin(pig.slopeRad);
    const isUphill = pig.slopeRad < -0.04;
    const isDownhill = pig.slopeRad > 0.05;

    // 1) Genuine surface-specific ground resistance:
    //    - mud: heavy viscous fluid drag scaled by (1 - mudResistance)
    //    - dirt/grass/cobble: subtle hoof rolling resistance
    //    - wood_ramp/oil: ultra-low resistance so jumps launch & oil slides fast!
    if (pig.grounded) {
      let surfaceDamp = 0.014;
      if (pig.surface === 'mud') {
        surfaceDamp = 0.078 * (1 - spec.mudResistance * 0.62);
      } else if (pig.surface === 'oil') {
        surfaceDamp = 0.0015;
      } else if (pig.surface === 'wood_ramp') {
        surfaceDamp = 0.004;
      } else if (pig.surface === 'cobble') {
        surfaceDamp = 0.018;
      }
      if (spec.id === 'roller') {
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

    // 2) Slick oil downhill acceleration boost (low friction slide + pileup!)
    if (pig.grounded && pig.surface === 'oil' && isDownhill) {
      const oilPush = Math.sin(pig.slopeRad) * body.mass * 0.0011;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * oilPush,
        y: tangentY * oilPush,
      });
    }

    // 3) Archetype-specific physical locomotion
    if (spec.id === 'trotter') {
      this.stepTrotter(pig, dtSec, tangentX, tangentY, isUphill);
    } else if (spec.id === 'rocket') {
      this.stepRocketBurst(pig, dtSec, tangentX, tangentY, isUphill);
    } else if (spec.id === 'hopper') {
      this.stepSpringHopper(pig, dtSec, tangentX, tangentY, isUphill);
    } else {
      this.stepHeavyRoller(pig, dtSec, tangentX, tangentY, isUphill, isDownhill);
    }

    // 4) Gentle self-righting torque (allows hilarious tumbles while reliably rocking back onto hooves)
    if (spec.selfRightingStrength > 0) {
      this.applySelfRighting(pig, spec.selfRightingStrength, pig.grounded ? pig.slopeRad * 0.65 : 0);
    }

    // 5) Anti-stall failsafe: if forward progress stalls near zero for > 2.5s, fire struggle hop!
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

    // 6) Safety clamps so velocities/rotations can never explode or become NaN
    const clampedVx = Math.max(-3.5, Math.min(8.8, body.velocity.x));
    const clampedVy = Math.max(-9.5, Math.min(10.5, body.velocity.y));
    if (clampedVx !== body.velocity.x || clampedVy !== body.velocity.y) {
      Matter.Body.setVelocity(body, { x: clampedVx, y: clampedVy });
    }
    const maxAngVel = spec.id === 'roller' ? 0.34 : 0.22;
    if (Math.abs(body.angularVelocity) > maxAngVel) {
      Matter.Body.setAngularVelocity(body, Math.sign(body.angularVelocity) * maxAngVel);
    }
    // Keep pig from bouncing above roof ceiling
    if (body.position.y < this.track.minY - 220) {
      Matter.Body.setPosition(body, { x: body.position.x, y: this.track.minY - 220 });
      Matter.Body.setVelocity(body, { x: body.velocity.x, y: Math.max(0, body.velocity.y) });
    }

    pig.prevVy = body.velocity.y;
  }

  /** Pig 1 — Red Bandana: steady high-traction leg impulse stride. */
  private stepTrotter(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
  ): void {
    const body = pig.body;
    const spec = pig.spec;
    if (!pig.grounded) return;

    const surfaceGrip = pig.surface === 'oil' ? 0.32 : pig.surface === 'mud' ? 0.9 : 1.0;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00105 * spec.uphillStrength : 0;
    const targetSpeed = isUphill ? spec.baseTargetSpeed * 0.94 : spec.baseTargetSpeed;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (spec.driveStrength * (0.3 + speedGap * 0.45) * surfaceGrip + uphillComp) * body.mass;
      Matter.Body.applyForce(body, body.position, {
        x: tangentX * f,
        y: tangentY * f * 0.85,
      });
    }

    // Rhythmic leg-stride micro-impulse every 0.16s
    pig.trotTimer -= dtSec;
    if (pig.trotTimer <= 0) {
      pig.trotTimer = 0.16;
      if (body.velocity.x < targetSpeed * 1.02) {
        const kick = (isUphill ? 0.24 : 0.15) * surfaceGrip;
        Matter.Body.setVelocity(body, {
          x: body.velocity.x + tangentX * kick,
          y: body.velocity.y + Math.min(-0.08, tangentY * kick),
        });
      }
    }
  }

  /** Pig 2 — Blue Goggles: modest base trot + periodic rear rocket thrust bursts. */
  private stepRocketBurst(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
  ): void {
    const body = pig.body;
    const spec = pig.spec;

    if (pig.grounded && pig.burstRemaining <= 0) {
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.46 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00082 * spec.uphillStrength : 0;
      const speedGap = Math.max(0, spec.baseTargetSpeed - body.velocity.x);
      if (speedGap > 0) {
        const f = (spec.driveStrength * (0.3 + speedGap * 0.45) * grip + uphillComp * grip) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.8,
        });
      }
    }

    if (pig.burstRemaining > 0) {
      pig.burstRemaining = Math.max(0, pig.burstRemaining - dtSec);
      const clampedAngle = Math.max(-0.4, Math.min(0.35, Math.atan2(Math.sin(body.angle), Math.cos(body.angle))));
      const thrustAngle = clampedAngle - 0.04;
      const thrustMag = 0.00142 * body.mass;
      if (body.velocity.x < 5.6) {
        Matter.Body.applyForce(body, body.position, {
          x: Math.cos(thrustAngle) * thrustMag,
          y: Math.sin(thrustAngle) * thrustMag,
        });
      }
      if (pig.surface === 'wood_ramp' || !pig.grounded) {
        Matter.Body.setAngularVelocity(body, body.angularVelocity - 0.003);
      }
    } else {
      pig.actionCooldown -= dtSec;
      if (pig.actionCooldown <= 0) {
        pig.burstRemaining = 0.68;
        pig.actionCooldown = this.rng.range(1.85, 2.45);
        this.events.push({
          kind: 'rocket_burst',
          x: body.position.x - 10,
          y: body.position.y - 3,
          pigIndex: pig.index,
        });
      }
    }
  }

  /** Pig 3 — Yellow Boots: rhythmic angled spring-bounce leaps clearing mud & hay. */
  private stepSpringHopper(
    pig: PigSimState,
    dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
  ): void {
    const body = pig.body;
    const spec = pig.spec;

    pig.actionCooldown = Math.max(0, pig.actionCooldown - dtSec);

    if (pig.grounded) {
      const grip = pig.surface === 'oil' ? 0.28 : pig.surface === 'mud' ? 0.55 : 1.0;
      const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00075 : 0;
      const speedGap = Math.max(0, spec.baseTargetSpeed - body.velocity.x);
      if (speedGap > 0) {
        const f = (spec.driveStrength * (0.3 + speedGap * 0.42) * grip + uphillComp) * body.mass;
        Matter.Body.applyForce(body, body.position, {
          x: tangentX * f,
          y: tangentY * f * 0.78,
        });
      }

      if (pig.actionCooldown <= 0) {
        const inMudOrCobble = pig.surface === 'mud' || pig.surface === 'cobble';
        const hopVx = inMudOrCobble ? 3.55 : isUphill ? 2.75 : 3.2;
        const hopVy = inMudOrCobble ? -4.35 : isUphill ? -4.1 : -3.8;

        Matter.Body.setVelocity(body, {
          x: Math.max(body.velocity.x + 0.9, hopVx),
          y: Math.min(body.velocity.y - 1.3, hopVy),
        });
        Matter.Body.setAngularVelocity(body, -0.05);
        pig.hopStretch = 1.0;
        pig.actionCooldown = this.rng.range(0.78, 1.0);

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

  /** Pig 4 — Green Helmet: heavier mass + rotational rolling torque & downhill momentum. */
  private stepHeavyRoller(
    pig: PigSimState,
    _dtSec: number,
    tangentX: number,
    tangentY: number,
    isUphill: boolean,
    isDownhill: boolean,
  ): void {
    const body = pig.body;
    const spec = pig.spec;
    if (!pig.grounded) return;

    const targetSpin = isDownhill ? 0.26 : isUphill ? 0.14 : 0.2;
    if (body.angularVelocity < targetSpin) {
      Matter.Body.setAngularVelocity(body, body.angularVelocity + 0.016);
    }

    const surfaceGrip = pig.surface === 'oil' ? 0.55 : pig.surface === 'mud' ? 0.68 : 1.0;
    const uphillComp = isUphill ? Math.abs(Math.sin(pig.slopeRad)) * 0.00072 * spec.uphillStrength : 0;
    const slopeMult = isDownhill ? 1.65 : isUphill ? spec.uphillStrength : 1.05;
    const targetSpeed = isDownhill ? 4.65 : isUphill ? 2.45 : spec.baseTargetSpeed;
    const speedGap = Math.max(0, targetSpeed - body.velocity.x);

    if (speedGap > 0) {
      const f = (spec.driveStrength * (0.32 + speedGap * 0.45) * surfaceGrip * slopeMult + uphillComp) * body.mass;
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

    // Sort finished pigs by placement, then any remaining pigs by farthest x distance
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
        archetypeId: pig.spec.id,
        tag: pig.tag,
        isHuman: pig.isHuman,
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
