import {
  Application,
  Container,
  Graphics,
  Sprite,
  Texture,
  TextureStyle,
  TilingSprite,
} from 'pixi.js';
import { PixelBuffer } from '../art/pixelBuffer';
import { createRaceEnvironmentArt, type RaceEnvironmentArt } from '../art/raceArt';
import {
  createRacerTexturePack,
  createRaceVisualAssets,
  RACE_PIG_FRAME_COUNT,
  type RacerTexturePack,
  type RaceVisualAssets,
} from '../art/racePigSprites';
import { foleyAudio } from '../audio/foley';
import { PALETTE } from '../palette';
import type { ChaosMode, ItemId, MoveId, RacerConfig } from '../race/loadouts';
import { RaceCamera, type CameraFocusMode } from '../race/RaceCamera';
import {
  RaceSimulation,
  type RaceEvent,
  type RacePhase,
  type RaceResultEntry,
} from '../race/RaceSimulation';
import { sampleHeightAt } from '../race/TrackGenerator';

export interface RaceHudPigSnapshot {
  readonly index: number;
  readonly slotIndex: number;
  readonly name: string;
  readonly tag: string;
  readonly isHuman: boolean;
  readonly accentHex: string;
  readonly moveId: MoveId;
  readonly itemId: ItemId;
  readonly progress: number;
  readonly finished: boolean;
}

export interface RaceHudSnapshot {
  readonly phase: RacePhase;
  readonly seed: number;
  readonly elapsedSec: number;
  readonly cameraMode: CameraFocusMode;
  readonly speedMultiplier: 1 | 2;
  readonly pigs: readonly RaceHudPigSnapshot[];
  readonly results: readonly RaceResultEntry[];
}

interface PigVisual {
  readonly container: Container;
  readonly sprite: Sprite;
  readonly rocketFlame: Sprite | null;
  readonly pip: Sprite;
  readonly textures: RacerTexturePack;
  readonly laneYOffset: number;
  animClock: number;
  frameIdx: number;
  prevFrameIdx: number;
  wasGliderOpen: boolean;
  smokeTimer: number;
}

interface RaceParticle {
  readonly sprite: Sprite;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
}

interface WindStreakVisual {
  readonly sprite: Sprite;
  readonly startX: number;
  readonly endX: number;
  readonly baseY: number;
  readonly speed: number;
  offsetX: number;
}

function buildColorPipTexture(fillHex: string, lightHex: string): Texture {
  const buf = new PixelBuffer(9, 7);
  buf.fillRect(2, 1, 5, 2, fillHex);
  buf.fillRect(2, 1, 5, 1, lightHex);
  buf.fillRect(3, 3, 3, 1, fillHex);
  buf.fillRect(4, 4, 1, 1, fillHex);
  buf.applyOutline(PALETTE.outline);
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

export interface RaceSceneOptions {
  readonly seed: number;
  readonly racers: readonly RacerConfig[];
  readonly chaosMode: ChaosMode;
  readonly onHudUpdate: (snapshot: RaceHudSnapshot) => void;
}

/**
 * PixiJS v8 Side-View Physics Race Renderer driven by deterministic 60Hz RaceSimulation.
 * Renders 4 seeded rural farm biomes with 5-layer parallax, 8-frame high-FPS biomechanical
 * pig animations, 8x12 gear visuals, Overpass roofs, spinning Windmills, Streams,
 * 1x/2x speed toggle, and Photo Finish 0.35x slow-mo + 2-frame warm flash.
 */
export class RaceScene {
  private readonly host: HTMLElement;
  private readonly onHudUpdate: (snapshot: RaceHudSnapshot) => void;
  private app: Application | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private sim: RaceSimulation;
  private camera: RaceCamera;
  private envArt: RaceEnvironmentArt | null = null;
  private fxArt: RaceVisualAssets | null = null;
  private pipTextures: Texture[] = [];

  private skySprite: TilingSprite | null = null;
  private cloudLayer = new Container();
  private farHills: TilingSprite | null = null;
  private midHills: TilingSprite | null = null;
  private nearHills: TilingSprite | null = null;
  private worldContainer = new Container();
  private slimeLayer = new Container();
  private thermalLayer = new Container();
  private bombLayer = new Container();
  private shockwaveLayer = new Container();
  private fxGraphics = new Graphics();
  private magnetGraphics = new Graphics();
  private particleLayer = new Container();
  private windStreaks: WindStreakVisual[] = [];
  private windmillRotors: Sprite[] = [];
  private photoFlashOverlay = new Graphics();

  private clouds: Array<{ sprite: Sprite; baseX: number; y: number; speed: number }> = [];
  private semaphoreSprite: Sprite | null = null;
  private gateSprite: Sprite | null = null;
  private haySprites: Sprite[] = [];
  private pigVisuals: PigVisual[] = [];
  private slimeSprites = new Map<number, Sprite>();
  private bombSprites = new Map<number, Sprite>();
  private explosionSprites = new Map<number, Sprite>();
  private decoyLogSprites = new Map<number, Sprite>();
  private thermalSprites = new Map<number, Sprite>();
  private shockwaveSprites = new Map<number, Sprite>();
  private particles: RaceParticle[] = [];

  private logicalW = 480;
  private logicalH = 270;
  private isPortrait = false;
  private worldClock = 0;
  private hudEmitAccum = 0;
  private lastPhase: RacePhase = 'countdown';
  private speedMultiplier: 1 | 2 = 1;
  private photoFinishSlowTimer = 0;
  private photoFlashFrames = 0;

  constructor(host: HTMLElement, options: RaceSceneOptions) {
    this.host = host;
    this.onHudUpdate = options.onHudUpdate;
    this.sim = new RaceSimulation({
      seed: options.seed,
      racers: options.racers,
      chaosMode: options.chaosMode,
    });
    this.camera = new RaceCamera(this.sim.track);
  }

  public async init(): Promise<void> {
    TextureStyle.defaultOptions.scaleMode = 'nearest';

    const app = new Application();
    await app.init({
      width: 480,
      height: 270,
      background: PALETTE.woodDeep,
      antialias: false,
      roundPixels: true,
      resolution: 1,
      autoDensity: false,
      powerPreference: 'high-performance',
    });

    app.canvas.classList.add('pixel-stage-canvas');
    this.host.appendChild(app.canvas);
    this.app = app;

    this.buildVisualWorld();
    this.handleResize();
    this.emitHudSnapshot();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);
    window.addEventListener('orientationchange', this.onWindowResize);

    app.ticker.add((ticker) => {
      const dtMs = Math.min(ticker.deltaMS, 50);
      this.onTick(dtMs);
    });
  }

  private onWindowResize = (): void => {
    this.handleResize();
  };

  public getSeed(): number {
    return this.sim.track.seed;
  }

  public setCameraMode(mode: CameraFocusMode): void {
    this.camera.setMode(mode);
    this.emitHudSnapshot();
  }

  public cycleCameraMode(): CameraFocusMode {
    const next = this.camera.cycleMode(this.sim.pigs.length);
    this.emitHudSnapshot();
    return next;
  }

  public toggleSpeedMultiplier(): 1 | 2 {
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
    this.emitHudSnapshot();
    return this.speedMultiplier;
  }

  private buildVisualWorld(): void {
    if (!this.app) return;

    const env = createRaceEnvironmentArt(this.sim.track);
    const fx = createRaceVisualAssets();
    this.envArt = env;
    this.fxArt = fx;

    const sky = new TilingSprite({
      texture: env.sky,
      width: 640,
      height: env.sky.height,
    });
    sky.position.set(0, 0);
    this.skySprite = sky;
    this.app.stage.addChild(sky);

    this.cloudLayer = new Container();
    this.clouds = [];
    const cloudDefs = [
      { texIdx: 0, x: 45, y: 24, speed: 2.2 },
      { texIdx: 1, x: 190, y: 42, speed: 1.5 },
      { texIdx: 0, x: 350, y: 28, speed: 1.9 },
      { texIdx: 1, x: 510, y: 46, speed: 1.4 },
    ];
    for (const def of cloudDefs) {
      const sprite = new Sprite(env.clouds[def.texIdx % env.clouds.length]!);
      sprite.position.set(def.x, def.y);
      this.cloudLayer.addChild(sprite);
      this.clouds.push({ sprite, baseX: def.x, y: def.y, speed: def.speed });
    }
    this.app.stage.addChild(this.cloudLayer);

    this.farHills = new TilingSprite({
      texture: env.farHills,
      width: 640,
      height: env.farHills.height,
    });
    this.midHills = new TilingSprite({
      texture: env.midHills,
      width: 640,
      height: env.midHills.height,
    });
    this.nearHills = new TilingSprite({
      texture: env.nearHills,
      width: 640,
      height: env.nearHills.height,
    });
    this.app.stage.addChild(this.farHills, this.midHills, this.nearHills);

    this.worldContainer = new Container();
    this.app.stage.addChild(this.worldContainer);

    const terrainLayer = new Container();
    for (const chunk of env.terrainChunks) {
      const sp = new Sprite(chunk.texture);
      sp.position.set(chunk.x, chunk.y);
      terrainLayer.addChild(sp);
    }

    const propLayer = new Container();
    const startGroundY = sampleHeightAt(
      this.sim.track.samples,
      this.sim.track.sampleStep,
      this.sim.track.startX,
    );
    // Continuous rustic wooden paddock fence extending far left of the barn so zero empty barnyard cliff appears!
    const leftFence = new Sprite(env.startPaddockFence);
    leftFence.anchor.set(0, 1);
    leftFence.position.set(-420, Math.round(startGroundY) + 2);
    propLayer.addChild(leftFence);

    const startBarn = new Sprite(env.startBarn);
    startBarn.anchor.set(0.5, 1);
    startBarn.position.set(112, Math.round(startGroundY) + 2);
    propLayer.addChild(startBarn);

    const gateGroundY = sampleHeightAt(
      this.sim.track.samples,
      this.sim.track.sampleStep,
      this.sim.track.gateX,
    );
    const semaphore = new Sprite(env.semaphoreTextures[0]);
    semaphore.anchor.set(0.5, 1);
    semaphore.position.set(this.sim.track.gateX + 18, Math.round(gateGroundY) + 2);
    propLayer.addChild(semaphore);
    this.semaphoreSprite = semaphore;

    for (const zone of this.sim.track.zones) {
      if (zone.kind === 'mud_pit') {
        const sx = zone.startX + 26;
        const sy = sampleHeightAt(this.sim.track.samples, this.sim.track.sampleStep, sx);
        const sign = new Sprite(env.mudSign);
        sign.anchor.set(0.5, 1);
        sign.position.set(Math.round(sx), Math.round(sy) + 1);
        propLayer.addChild(sign);
      } else if (zone.kind === 'oil_slope' && zone.propX !== undefined) {
        const bx = zone.propX;
        const by = sampleHeightAt(this.sim.track.samples, this.sim.track.sampleStep, bx);
        const barrel = new Sprite(env.oilBarrel);
        barrel.anchor.set(0.5, 0.92);
        barrel.position.set(Math.round(bx), Math.round(by));
        propLayer.addChild(barrel);
      }
    }

    // Windmill towers & spinning blades + upper-air wind streaks for WIND zones!
    this.windmillRotors = [];
    this.windStreaks = [];
    const windLayer = new Container();
    for (const wz of this.sim.track.windZones) {
      const tower = new Sprite(env.windmillTower);
      tower.anchor.set(0.5, 1);
      tower.position.set(Math.round(wz.windmillX), Math.round(wz.groundY) + 2);
      propLayer.addChild(tower);

      const blades = new Sprite(env.windmillBlades);
      blades.anchor.set(0.5, 0.5);
      blades.position.set(Math.round(wz.windmillX), Math.round(wz.groundY - 76));
      propLayer.addChild(blades);
      this.windmillRotors.push(blades);

      // 6 animated upper-air horizontal pixel wind streaks per WIND zone
      const span = Math.max(80, wz.endX - wz.startX);
      for (let s = 0; s < 6; s++) {
        const streak = new Sprite(env.windStreak);
        streak.anchor.set(0.5, 0.5);
        const offsetX = (s / 6) * span;
        const baseY = wz.groundY - 26 - (s % 3) * 24;
        streak.position.set(wz.startX + offsetX, baseY);
        windLayer.addChild(streak);
        this.windStreaks.push({
          sprite: streak,
          startX: wz.startX,
          endX: wz.endX,
          baseY,
          speed: 130 + (s % 3) * 32,
          offsetX,
        });
      }
    }

    for (const bump of this.sim.track.woodBumps) {
      const sp = new Sprite(env.woodBump);
      sp.anchor.set(0.5, 0.72);
      sp.position.set(Math.round(bump.x), Math.round(bump.y));
      propLayer.addChild(sp);
    }

    const finishGroundY = sampleHeightAt(
      this.sim.track.samples,
      this.sim.track.sampleStep,
      this.sim.track.finishX,
    );
    const finishArch = new Sprite(env.finishArch);
    finishArch.anchor.set(0.5, 0.96);
    finishArch.position.set(Math.round(this.sim.track.finishX), Math.round(finishGroundY) + 2);
    propLayer.addChild(finishArch);

    const hayLayer = new Container();
    this.haySprites = [];
    for (const hay of this.sim.hayBales) {
      const sp = new Sprite(env.hayBale);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(hay.body.position.x, hay.body.position.y);
      hayLayer.addChild(sp);
      this.haySprites.push(sp);
    }

    const gateSprite = new Sprite(env.startGate);
    gateSprite.anchor.set(0.5, 0.5);
    gateSprite.position.set(this.sim.gateBody.position.x, this.sim.gateBody.position.y);
    this.gateSprite = gateSprite;

    this.slimeLayer = new Container();
    this.thermalLayer = new Container();
    this.bombLayer = new Container();
    this.shockwaveLayer = new Container();
    this.fxGraphics = new Graphics();
    this.magnetGraphics = new Graphics();

    // Foreground Overpass barn roofs (rendered right above/around pigs so pigs visibly run underneath!)
    const overpassLayer = new Container();
    for (const op of env.overpasses) {
      const sp = new Sprite(op.texture);
      sp.position.set(op.x, op.y);
      overpassLayer.addChild(sp);
    }

    const pigLayer = new Container();
    pigLayer.sortableChildren = true;
    this.pigVisuals = [];
    this.pipTextures = [];

    const laneOffsetsByCount: Record<number, readonly number[]> = {
      2: [-3, 3],
      3: [-4, 0, 4],
      4: [-5, -2, 2, 5],
    };
    const laneOffsets = laneOffsetsByCount[this.sim.pigs.length] ?? [-5, -2, 2, 5];

    for (const pig of this.sim.pigs) {
      const laneYOffset = laneOffsets[pig.index] ?? 0;
      const texPack = createRacerTexturePack(
        pig.loadout,
        pig.accentHex,
        pig.accentLightHex,
        pig.accentDarkHex,
      );
      const container = new Container();
      container.zIndex = pig.index * 2;
      const sprite = new Sprite(texPack.trotFrames[0]!);
      sprite.anchor.set(0.5, 0.58);

      let rocketFlame: Sprite | null = null;
      if (pig.loadout.moveId === 'rocket') {
        rocketFlame = new Sprite(fx.rocketFlameFrames[0]!);
        rocketFlame.anchor.set(1, 0.5);
        rocketFlame.position.set(-10, -4);
        rocketFlame.visible = false;
        container.addChild(rocketFlame);
      }

      container.addChild(sprite);

      const pipTex = buildColorPipTexture(pig.accentHex, pig.accentLightHex);
      this.pipTextures.push(pipTex);
      const pip = new Sprite(pipTex);
      pip.anchor.set(0.5, 1);
      pip.zIndex = pig.index * 2 + 1;
      pip.position.set(pig.body.position.x, pig.body.position.y + laneYOffset - 20);

      pigLayer.addChild(container, pip);
      this.pigVisuals.push({
        container,
        sprite,
        rocketFlame,
        pip,
        textures: texPack,
        laneYOffset,
        animClock: pig.index * 1.5,
        frameIdx: 0,
        prevFrameIdx: -1,
        wasGliderOpen: false,
        smokeTimer: 0,
      });
    }

    this.particleLayer = new Container();

    this.worldContainer.addChild(
      terrainLayer,
      propLayer,
      this.slimeLayer,
      this.thermalLayer,
      hayLayer,
      this.bombLayer,
      pigLayer,
      overpassLayer,
      windLayer,
      this.shockwaveLayer,
      this.fxGraphics,
      this.magnetGraphics,
      gateSprite,
      this.particleLayer,
    );

    // 2-frame warm white Photo Finish flash overlay in screen space
    this.photoFlashOverlay = new Graphics();
    this.photoFlashOverlay.visible = false;
    this.app.stage.addChild(this.photoFlashOverlay);
  }

  public handleResize(): void {
    if (!this.app) return;

    const vw = Math.max(1, this.host.clientWidth || window.innerWidth);
    const vh = Math.max(1, this.host.clientHeight || window.innerHeight);
    const aspect = vw / vh;
    this.isPortrait = aspect < 0.95;

    if (this.isPortrait) {
      this.logicalW = 248;
      this.logicalH = Math.max(360, Math.round(this.logicalW / aspect));
    } else {
      this.logicalH = 270;
      this.logicalW = Math.max(360, Math.round(this.logicalH * aspect));
    }

    if (this.app.renderer.width !== this.logicalW || this.app.renderer.height !== this.logicalH) {
      this.app.renderer.resize(this.logicalW, this.logicalH);
    }

    if (this.skySprite) {
      this.skySprite.width = this.logicalW;
      this.skySprite.height = this.skySprite.texture.height;
      this.skySprite.y = this.isPortrait ? 0 : -90;
      this.skySprite.tilePosition.y = 0;
    }
    if (this.farHills) {
      this.farHills.width = this.logicalW + 4;
    }
    if (this.midHills) {
      this.midHills.width = this.logicalW + 4;
    }
    if (this.nearHills) {
      this.nearHills.width = this.logicalW + 4;
    }
    this.photoFlashOverlay.clear();
    this.photoFlashOverlay.rect(0, 0, this.logicalW, this.logicalH).fill({ color: 0xf7e8c8, alpha: 0.65 });
  }

  private onTick(dtMs: number): void {
    const realDtSec = dtMs / 1000;

    // Photo Finish smooth 0.35x slow-motion for 0.6s real time + 2-frame warm camera flash!
    let timeScale: number = this.speedMultiplier;
    if (this.photoFinishSlowTimer > 0) {
      this.photoFinishSlowTimer = Math.max(0, this.photoFinishSlowTimer - realDtSec);
      timeScale = 0.35;
    }

    if (this.photoFlashFrames > 0) {
      this.photoFlashOverlay.visible = true;
      this.photoFlashFrames -= 1;
    } else {
      this.photoFlashOverlay.visible = false;
    }

    const scaledMs = dtMs * timeScale;
    const dtSec = scaledMs / 1000;
    this.worldClock += dtSec;

    this.sim.update(scaledMs);

    const events = this.sim.drainEvents();
    for (const ev of events) {
      this.handleRaceEvent(ev);
    }

    const cam = this.camera.update(
      realDtSec,
      this.sim.pigs,
      this.logicalW,
      this.logicalH,
      this.isPortrait,
    );

    const horizonBaseY = this.isPortrait
      ? Math.round(this.logicalH * 0.33)
      : Math.round(this.logicalH * 0.36);
    const camVertShift = (cam.y - 165) * 0.14;

    if (this.farHills) {
      this.farHills.y = Math.round(horizonBaseY - camVertShift * 0.45);
      this.farHills.tilePosition.x = Math.round(-cam.x * 0.16);
    }
    if (this.midHills) {
      this.midHills.y = Math.round(horizonBaseY + 32 - camVertShift * 0.85);
      this.midHills.tilePosition.x = Math.round(-cam.x * 0.38);
    }
    if (this.nearHills) {
      this.nearHills.y = Math.round(horizonBaseY + 78 - camVertShift * 1.15);
      this.nearHills.tilePosition.x = Math.round(-cam.x * 0.62);
    }

    for (const c of this.clouds) {
      const wrapW = this.logicalW + 120;
      const rawX = c.baseX + this.worldClock * c.speed - cam.x * 0.06;
      const wrappedX = (((rawX % wrapW) + wrapW) % wrapW) - 60;
      c.sprite.position.set(Math.round(wrappedX), Math.round(c.y));
    }

    for (const rotor of this.windmillRotors) {
      rotor.rotation -= dtSec * 2.6;
    }
    for (const ws of this.windStreaks) {
      const span = Math.max(80, ws.endX - ws.startX);
      ws.offsetX -= ws.speed * dtSec;
      if (ws.offsetX < 0) ws.offsetX += span;
      ws.sprite.position.set(Math.round(ws.startX + ws.offsetX), Math.round(ws.baseY));
    }

    this.worldContainer.scale.set(cam.zoom);
    const viewCenterX = this.logicalW * 0.5;
    const viewCenterY = this.isPortrait ? this.logicalH * 0.56 : this.logicalH * 0.54;
    this.worldContainer.position.set(
      Math.round(viewCenterX - cam.x * cam.zoom),
      Math.round(viewCenterY - cam.y * cam.zoom),
    );

    if (this.semaphoreSprite && this.envArt) {
      const idx = Math.max(0, Math.min(3, this.sim.countdownLights)) as 0 | 1 | 2 | 3;
      this.semaphoreSprite.texture = this.envArt.semaphoreTextures[idx];
    }

    if (this.gateSprite) {
      this.gateSprite.position.set(this.sim.gateBody.position.x, this.sim.gateBody.position.y);
    }

    for (let i = 0; i < this.sim.hayBales.length; i++) {
      const hay = this.sim.hayBales[i]!;
      const sp = this.haySprites[i];
      if (!sp) continue;
      sp.position.set(hay.body.position.x, hay.body.position.y);
      sp.rotation = hay.body.angle;
    }

    this.syncWorldPhenomena();

    // Determine primary audio-focused pig for crisp, uncluttered velocity-synced hoof footsteps
    let audioPigIdx = 0;
    if (typeof this.camera.mode === 'number') {
      audioPigIdx = this.camera.mode;
    } else {
      let bestX = -1e9;
      for (let i = 0; i < this.sim.pigs.length; i++) {
        const px = this.sim.pigs[i]!.body.position.x;
        if (px > bestX) {
          bestX = px;
          audioPigIdx = i;
        }
      }
    }

    // Sync high-FPS (14–18 FPS speed-scaled) biomechanical animated pigs + active gear states
    if (this.fxArt) {
      for (let i = 0; i < this.sim.pigs.length; i++) {
        const pig = this.sim.pigs[i]!;
        const vis = this.pigVisuals[i]!;

        vis.container.position.set(pig.body.position.x, pig.body.position.y + vis.laneYOffset);
        vis.container.rotation = pig.body.angle;

        const pipLift =
          pig.gliderOpen || (pig.loadout.itemId === 'balloon' && pig.balloonActive) ? 28 : 21;
        vis.pip.position.set(
          Math.round(pig.body.position.x),
          Math.round(pig.body.position.y + vis.laneYOffset - pipLift),
        );

        const speed = Math.abs(pig.body.velocity.x);
        const vy = pig.body.velocity.y;
        const inMudOrWater = pig.surface === 'mud' || pig.surface === 'stream';

        // Speed-scaled high-FPS cadence: ~14 FPS steady trot, ~18 FPS full sprint/gallop (+28% when CHILI red-hot!)
        const baseAnimFps =
          this.sim.phase === 'countdown'
            ? 5.5
            : pig.finished
              ? 8.5
              : inMudOrWater
                ? Math.max(9.5, Math.min(14.5, 9.5 + speed * 1.4))
                : Math.max(12.5, Math.min(18.5, 11.5 + speed * 1.85));
        const animFps = pig.chiliActive && !pig.finished ? baseAnimFps * 1.28 : baseAnimFps;

        vis.animClock += dtSec * animFps;
        vis.prevFrameIdx = vis.frameIdx;
        vis.frameIdx = Math.floor(vis.animClock) % RACE_PIG_FRAME_COUNT;

        // Crisp cloth/canvas flutter snap right when Glider deploys!
        if (pig.gliderOpen && !vis.wasGliderOpen) {
          foleyAudio.playGliderWhoosh();
        }
        vis.wasGliderOpen = pig.gliderOpen;

        // Velocity-synced hoof footsteps or wooden WHEEL spoke rattle on contact beats (frames 0 & 4)
        if (
          i === audioPigIdx &&
          this.sim.phase === 'racing' &&
          !pig.finished &&
          pig.grounded &&
          !pig.burrowing &&
          speed > 0.45 &&
          vis.frameIdx !== vis.prevFrameIdx &&
          (vis.frameIdx === 0 || vis.frameIdx === 4)
        ) {
          const speedNorm = Math.min(1, speed / 4.2);
          if (pig.loadout.moveId === 'kart' && pig.surface !== 'mud' && pig.surface !== 'stream') {
            foleyAudio.playKartPutter(speedNorm);
          } else if (pig.loadout.moveId === 'wheel' && pig.surface !== 'mud' && pig.surface !== 'stream') {
            foleyAudio.playWheelRattle(speedNorm);
          } else {
            foleyAudio.playHoofStep(pig.surface, speedNorm);
          }
        }

        // Anime crouch windup right before Blink instant transmission!
        if (pig.blinkWindup > 0) {
          vis.sprite.scale.set(1.08, 0.84);
        } else {
          vis.sprite.scale.set(1, 1);
        }

        const isDazed =
          pig.overpassBonkCooldown > 0.05 ||
          Math.abs(pig.body.angularVelocity) > 0.14 ||
          Math.abs(pig.body.angle) > 1.15;
        const isPoppedBalloon = pig.loadout.itemId === 'balloon' && !pig.balloonActive;
        const isChiliHot = pig.chiliActive && vis.textures.chiliGallopFrames.length > 0;
        const isFastSprint = speed > 3.05 || pig.burstRemaining > 0 || pig.chiliActive;
        const isRollingBall =
          pig.loadout.moveId === 'roll' &&
          vis.textures.rollTuckFrames.length > 0 &&
          (Math.abs(pig.body.angularVelocity) > 0.08 || (pig.slopeRad > 0.16 && speed > 2.4));
        const isSlideBrace =
          pig.grounded &&
          pig.slopeRad > 0.17 &&
          speed > 2.5 &&
          (pig.surface === 'oil' || pig.loadout.itemId === 'skis');

        if (pig.gliderOpen && vis.textures.gliderFrames.length > 0) {
          vis.sprite.texture = vis.textures.gliderFrames[vis.frameIdx % vis.textures.gliderFrames.length]!;
        } else if (pig.coilSnap > 0.22 && vis.textures.coilSnapFrames.length > 0) {
          vis.sprite.texture = vis.textures.coilSnapFrames[vis.frameIdx % vis.textures.coilSnapFrames.length]!;
        } else if (pig.burrowing && vis.textures.burrowFrames.length > 0) {
          const pool =
            isChiliHot && vis.textures.chiliBurrowFrames.length > 0
              ? vis.textures.chiliBurrowFrames
              : vis.textures.burrowFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        } else if (isDazed) {
          vis.sprite.texture = vis.textures.dazeFrames[vis.frameIdx % vis.textures.dazeFrames.length]!;
        } else if (isRollingBall) {
          const pool =
            isChiliHot && vis.textures.chiliRollTuckFrames.length > 0
              ? vis.textures.chiliRollTuckFrames
              : vis.textures.rollTuckFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        } else if (!pig.grounded || pig.hopStretch > 0.22) {
          if (vy < -0.45 || pig.hopStretch > 0.25) {
            const pool = isChiliHot ? vis.textures.chiliAirRiseFrames : vis.textures.airRiseFrames;
            vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
          } else {
            const pool = isChiliHot ? vis.textures.chiliAirFallFrames : vis.textures.airFallFrames;
            vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
          }
        } else if (isSlideBrace && !isChiliHot) {
          vis.sprite.texture = vis.textures.slideFrame;
        } else if (inMudOrWater) {
          const pool = isChiliHot ? vis.textures.chiliMudFrames : vis.textures.mudFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        } else if (isPoppedBalloon) {
          const pool = isFastSprint ? vis.textures.poppedGallopFrames : vis.textures.poppedTrotFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        } else if (isFastSprint) {
          const pool = isChiliHot ? vis.textures.chiliGallopFrames : vis.textures.gallopFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        } else {
          const pool = isChiliHot ? vis.textures.chiliTrotFrames : vis.textures.trotFrames;
          vis.sprite.texture = pool[vis.frameIdx % pool.length]!;
        }

        if (vis.rocketFlame) {
          const boosting =
            pig.burstRemaining > 0 &&
            pig.rocketWetTimer <= 0 &&
            this.sim.phase === 'racing' &&
            !pig.finished;
          vis.rocketFlame.visible = boosting;
          if (boosting) {
            const flameIdx =
              Math.floor(this.worldClock * 22) % this.fxArt.rocketFlameFrames.length;
            vis.rocketFlame.texture = this.fxArt.rocketFlameFrames[flameIdx]!;
            const isBurn = pig.loadout.moveTune >= 4;
            vis.rocketFlame.scale.set(isBurn ? 0.85 : 1.08, isBurn ? 0.85 : 1.05);
            vis.smokeTimer -= dtSec;
            if (vis.smokeTimer <= 0) {
              vis.smokeTimer = isBurn ? 0.045 : 0.055;
              const cos = Math.cos(pig.body.angle);
              const sin = Math.sin(pig.body.angle);
              const px = pig.body.position.x - cos * 14 + sin * 4;
              const py = pig.body.position.y - sin * 14 - cos * 4;
              this.spawnParticles(px, py, 'smoke', 1, -28, -8);
              if (Math.random() < 0.65) {
                this.spawnParticles(px, py, 'spark', 1, -42, 0);
              }
            }
          }
        }
      }
    }

    this.updateParticles(dtSec);

    this.hudEmitAccum += realDtSec;
    if (this.hudEmitAccum >= 0.05 || this.sim.phase !== this.lastPhase) {
      this.hudEmitAccum = 0;
      this.lastPhase = this.sim.phase;
      this.emitHudSnapshot();
    }
  }

  private syncWorldPhenomena(): void {
    if (!this.fxArt) return;

    // 1) Dropped sticky green Slime patches
    const activeSlimeIds = new Set<number>();
    for (const s of this.sim.slimePatches) {
      activeSlimeIds.add(s.id);
      let sp = this.slimeSprites.get(s.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.slimePatch);
        sp.anchor.set(0.5, 0.72);
        sp.position.set(Math.round(s.x), Math.round(s.y));
        sp.rotation = s.slopeRad;
        this.slimeLayer.addChild(sp);
        this.slimeSprites.set(s.id, sp);
      }
      sp.alpha = Math.min(1, s.life / 1.5);
    }
    for (const [id, sp] of this.slimeSprites.entries()) {
      if (!activeSlimeIds.has(id)) {
        this.slimeLayer.removeChild(sp);
        sp.destroy();
        this.slimeSprites.delete(id);
      }
    }

    // 1b) Rolling physical Bombs with sparkling fuse
    const activeBombIds = new Set<number>();
    const bombFrame = Math.floor(this.worldClock * 14) % this.fxArt.bombFrames.length;
    for (const b of this.sim.bombs) {
      activeBombIds.add(b.id);
      let sp = this.bombSprites.get(b.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.bombFrames[0]!);
        sp.anchor.set(0.5, 0.6);
        this.bombLayer.addChild(sp);
        this.bombSprites.set(b.id, sp);
      }
      sp.texture = this.fxArt.bombFrames[bombFrame]!;
      sp.position.set(Math.round(b.body.position.x), Math.round(b.body.position.y));
      sp.rotation = b.body.angle;
    }
    for (const [id, sp] of this.bombSprites.entries()) {
      if (!activeBombIds.has(id)) {
        this.bombLayer.removeChild(sp);
        sp.destroy();
        this.bombSprites.delete(id);
      }
    }

    // 1c) Crisp pixel Bomb Explosions
    const activeExIds = new Set<number>();
    for (const ex of this.sim.bombExplosions) {
      activeExIds.add(ex.id);
      let sp = this.explosionSprites.get(ex.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.bombExplosionFrames[0]!);
        sp.anchor.set(0.5, 0.5);
        this.shockwaveLayer.addChild(sp);
        this.explosionSprites.set(ex.id, sp);
      }
      const prog = Math.max(0, Math.min(0.99, ex.age / ex.maxLife));
      const frameIdx = Math.min(
        this.fxArt.bombExplosionFrames.length - 1,
        Math.floor(prog * this.fxArt.bombExplosionFrames.length),
      );
      sp.texture = this.fxArt.bombExplosionFrames[frameIdx]!;
      sp.position.set(Math.round(ex.x), Math.round(ex.y));
      sp.alpha = 1 - prog * 0.45;
    }
    for (const [id, sp] of this.explosionSprites.entries()) {
      if (!activeExIds.has(id)) {
        this.shockwaveLayer.removeChild(sp);
        sp.destroy();
        this.explosionSprites.delete(id);
      }
    }

    // 1d) Physical wooden Decoy Logs left by 1st-place Swap substitution
    const activeLogIds = new Set<number>();
    for (const log of this.sim.decoyLogs) {
      activeLogIds.add(log.id);
      let sp = this.decoyLogSprites.get(log.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.decoyLog);
        sp.anchor.set(0.5, 0.5);
        this.bombLayer.addChild(sp);
        this.decoyLogSprites.set(log.id, sp);
      }
      sp.position.set(Math.round(log.body.position.x), Math.round(log.body.position.y));
      sp.rotation = log.body.angle;
      sp.alpha = Math.min(1, log.life / 0.8);
    }
    for (const [id, sp] of this.decoyLogSprites.entries()) {
      if (!activeLogIds.has(id)) {
        this.bombLayer.removeChild(sp);
        sp.destroy();
        this.decoyLogSprites.delete(id);
      }
    }

    // 2) Rising Flame thermal columns
    const activeThermalIds = new Set<number>();
    const thermalFrame =
      Math.floor(this.worldClock * 10) % this.fxArt.thermalColumnFrames.length;
    for (const col of this.sim.thermalColumns) {
      activeThermalIds.add(col.id);
      let sp = this.thermalSprites.get(col.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.thermalColumnFrames[0]!);
        sp.anchor.set(0.5, 1);
        sp.position.set(Math.round(col.x), Math.round(col.baseY) + 2);
        sp.width = Math.round(col.width);
        sp.height = Math.round(col.height);
        this.thermalLayer.addChild(sp);
        this.thermalSprites.set(col.id, sp);
      }
      sp.texture = this.fxArt.thermalColumnFrames[thermalFrame]!;
      const fadeIn = Math.min(1, col.age / 0.25);
      const fadeOut = Math.min(1, col.life / 0.8);
      sp.alpha = Math.min(fadeIn, fadeOut) * 0.92;
    }
    for (const [id, sp] of this.thermalSprites.entries()) {
      if (!activeThermalIds.has(id)) {
        this.thermalLayer.removeChild(sp);
        sp.destroy();
        this.thermalSprites.delete(id);
      }
    }

    // 3) Horn expanding pixel shockwave rings
    const activeSwIds = new Set<number>();
    for (const sw of this.sim.shockwaves) {
      activeSwIds.add(sw.id);
      let sp = this.shockwaveSprites.get(sw.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.shockwaveRing);
        sp.anchor.set(0.5, 0.5);
        this.shockwaveLayer.addChild(sp);
        this.shockwaveSprites.set(sw.id, sp);
      }
      const prog = Math.max(0.1, Math.min(1, sw.age / sw.maxLife));
      const dia = Math.round(sw.maxRadius * 2 * prog);
      sp.position.set(Math.round(sw.x), Math.round(sw.y));
      sp.width = dia;
      sp.height = dia;
      sp.alpha = (1 - prog) * 0.9;
    }
    for (const [id, sp] of this.shockwaveSprites.entries()) {
      if (!activeSwIds.has(id)) {
        this.shockwaveLayer.removeChild(sp);
        sp.destroy();
        this.shockwaveSprites.delete(id);
      }
    }

    // 4) Crisp pixel FX overlay: Blink speed-slash + afterimages, Lasso hemp rope, Swap pure-white implosion!
    this.fxGraphics.clear();

    // 4a) BLINK: Crisp anime horizontal pixel speed-slash lines + 3 fading pixel silhouette afterimages (NO blur/glow!)
    for (const bt of this.sim.blinkTrails) {
      const prog = Math.max(0, Math.min(1, bt.age / bt.maxLife));
      const inv = 1 - prog;
      const accentNum = Number.parseInt(bt.accentHex.replace('#', ''), 16) || 0xebba46;
      const dx = bt.toX - bt.fromX;
      const dy = bt.toY - bt.fromY;

      // 3 fading stepped pixel pig silhouette afterimages behind origin -> mid path
      for (let g = 0; g < 3; g++) {
        const t = g * 0.28;
        const gx = Math.round(bt.fromX + dx * t);
        const gy = Math.round(bt.fromY + dy * t);
        const stepAlpha = Math.max(0, inv * (0.65 - g * 0.16));
        if (stepAlpha <= 0.05) continue;
        // Crisp stepped pixel silhouette block (torso + head + snout + ear)
        this.fxGraphics
          .rect(gx - 9, gy - 5, 16, 10)
          .rect(gx + 5, gy - 4, 6, 7)
          .rect(gx + 10, gy - 2, 3, 3)
          .rect(gx + 4, gy - 8, 3, 3)
          .fill({ color: g === 0 ? 0xffffff : accentNum, alpha: stepAlpha });
      }

      // 4 crisp horizontal anime pixel speed-slash lines spanning the warp path!
      const slashOffsets = [-7, -2, 3, 7] as const;
      for (let s = 0; s < slashOffsets.length; s++) {
        const sy = Math.round(bt.fromY + dy * 0.5 + slashOffsets[s]!);
        const sx0 = Math.round(bt.fromX - 6 + s * 4);
        const len = Math.max(12, Math.round(dx + 10 - s * 5));
        const thick = s === 1 ? 2 : 1;
        this.fxGraphics
          .rect(sx0, sy, len, thick)
          .fill({ color: s % 2 === 0 ? 0xffffff : accentNum, alpha: inv * 0.92 });
      }
    }

    // 4b) LASSO: Taut pixel hemp rope + end loop
    for (const ll of this.sim.lassoLinks) {
      const inv = 1 - Math.max(0, Math.min(1, ll.age / ll.maxLife));
      const steps = Math.max(8, Math.round(Math.hypot(ll.toX - ll.fromX, ll.toY - ll.fromY) / 4));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const sag = Math.sin(t * Math.PI) * 3 * (1 - inv);
        const rx = Math.round(ll.fromX + (ll.toX - ll.fromX) * t);
        const ry = Math.round(ll.fromY + (ll.toY - ll.fromY) * t + sag);
        this.fxGraphics.rect(rx, ry, 2, 2).fill({ color: 0x241712, alpha: inv });
        this.fxGraphics.rect(rx, ry, 1, 1).fill({ color: 0xe6c26e, alpha: inv });
      }
      // Crisp rope loop around target end
      this.fxGraphics
        .rect(Math.round(ll.toX) - 4, Math.round(ll.toY) - 4, 8, 1)
        .rect(Math.round(ll.toX) - 4, Math.round(ll.toY) + 3, 8, 1)
        .rect(Math.round(ll.toX) - 4, Math.round(ll.toY) - 3, 1, 6)
        .rect(Math.round(ll.toX) + 3, Math.round(ll.toY) - 3, 1, 6)
        .fill({ color: 0xe6c26e, alpha: inv });
    }

    // 4c) SWAP: Fast, crisp PURE-WHITE pixel circle/ring flash that pops open and rapidly implodes to a point over ~0.18s!
    // STRICTLY NO smoke, NO fire, NO explosion textures!
    for (const sf of this.sim.swapFlashes) {
      const prog = Math.max(0, Math.min(1, sf.age / sf.maxLife));
      // Quick pop open (0..0.22) then rapid implosion shrink to a 1px point (0.22..1.0)
      const rNorm = prog < 0.22 ? 0.55 + (prog / 0.22) * 0.45 : Math.max(0, 1 - (prog - 0.22) / 0.78);
      const radius = Math.max(1, Math.round(16 * rNorm));
      const cx = Math.round(sf.x);
      const cy = Math.round(sf.y);

      if (radius <= 2) {
        this.fxGraphics.rect(cx - 1, cy - 1, 2, 2).fill({ color: 0xffffff, alpha: 1 });
      } else {
        // Draw crisp integer-pixel pure-white ring (zero anti-aliasing blur!)
        const thickness = prog < 0.35 ? 2 : 1;
        for (let py = -radius; py <= radius; py++) {
          for (let px = -radius; px <= radius; px++) {
            const d = Math.hypot(px, py);
            if (d <= radius && d >= radius - thickness) {
              this.fxGraphics.rect(cx + px, cy + py, 1, 1).fill({ color: 0xffffff, alpha: 1 });
            }
          }
        }
        // Bright pure-white core flash during initial pop
        if (prog < 0.32) {
          const core = Math.max(2, Math.round(radius * 0.42));
          this.fxGraphics
            .rect(cx - core, cy - core, core * 2, core * 2)
            .fill({ color: 0xffffff, alpha: 0.95 });
        }
      }
    }

    // 5) Magnet pixel spark arcs between horseshoe magnet pigs and targets
    this.magnetGraphics.clear();
    for (const link of this.sim.magnetLinks) {
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const jitter = ((s + Math.floor(this.worldClock * 18)) % 2 === 0 ? -2 : 2);
        const px = Math.round(link.fromX + (link.toX - link.fromX) * t);
        const py = Math.round(link.fromY + (link.toY - link.fromY) * t + jitter);
        this.magnetGraphics.rect(px - 1, py - 1, 3, 2).fill({ color: 0x76a4bd });
      }
    }
  }

  private handleRaceEvent(ev: RaceEvent): void {
    switch (ev.kind) {
      case 'countdown_beat':
        foleyAudio.playCountdownKnock(ev.beat ?? 1);
        break;
      case 'gate_open':
        foleyAudio.playCountdownKnock(4);
        this.spawnParticles(ev.x, ev.y + 20, 'dust', 6, 10, -25);
        break;
      case 'mud_splash':
        foleyAudio.playMudSquelch(ev.intensity ?? 0.8);
        this.spawnParticles(ev.x, ev.y, 'mud', 4, -18, -42);
        break;
      case 'water_splash':
        foleyAudio.playWaterSplash(ev.intensity ?? 0.8);
        this.spawnParticles(ev.x, ev.y, 'water', 5, -16, -46);
        break;
      case 'ramp_clack':
        foleyAudio.playWoodRampClack(ev.intensity ?? 0.8);
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -10, -26);
        break;
      case 'hay_hit':
        foleyAudio.playHayThump(ev.intensity ?? 0.8);
        this.spawnParticles(ev.x, ev.y, 'straw', 6, 15, -45);
        break;
      case 'pig_bump':
        foleyAudio.playPigBump(ev.intensity ?? 0.8);
        this.spawnParticles(ev.x, ev.y, 'spark', 3, 0, -28);
        this.spawnParticles(ev.x, ev.y, 'dust', 3, 0, -18);
        break;
      case 'rocket_burst': {
        const isBurn = (ev.intensity ?? 1) < 0.6;
        foleyAudio.playRocketPuff(isBurn);
        this.spawnParticles(ev.x, ev.y, 'spark', isBurn ? 3 : 6, -38, -10);
        this.spawnParticles(ev.x, ev.y, 'smoke', isBurn ? 2 : 4, -26, -14);
        break;
      }
      case 'rocket_sputter':
        foleyAudio.playRocketSputter();
        this.spawnParticles(ev.x, ev.y, 'steam', 6, -18, -36);
        this.spawnParticles(ev.x, ev.y, 'water', 3, -14, -22);
        break;
      case 'spring_hop':
        foleyAudio.playSpringBoing(0);
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -12, -16);
        break;
      case 'flap_wing':
        foleyAudio.playFlapWing();
        this.spawnParticles(ev.x, ev.y, 'dust', 2, -20, 12);
        break;
      case 'blink_warp':
        foleyAudio.playBlinkWarp();
        break;
      case 'kart_spark':
        this.spawnParticles(ev.x, ev.y, 'spark', 2, -32, -14);
        break;
      case 'kart_turbo':
        foleyAudio.playKartTurbo();
        this.spawnParticles(ev.x, ev.y, 'spark', 6, -44, -18);
        this.spawnParticles(ev.x, ev.y, 'ember', 4, -36, -12);
        break;
      case 'wind_gust':
        foleyAudio.playWindHowl();
        break;
      case 'burrow_dig':
        foleyAudio.playBurrowDig();
        this.spawnParticles(ev.x, ev.y, 'mud', 4, -14, -36);
        break;
      case 'overpass_bonk':
        foleyAudio.playOverpassBonk();
        this.spawnParticles(ev.x, ev.y, 'dust', 5, -12, 10);
        this.spawnParticles(ev.x, ev.y, 'spark', 4, -16, 4);
        break;
      case 'landing_thud':
        foleyAudio.playPigBump((ev.intensity ?? 0.6) * 0.75);
        this.spawnParticles(ev.x, ev.y, 'dust', 4, 0, -20);
        break;
      case 'struggle_hop':
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -8, -22);
        break;
      case 'skis_surge':
        foleyAudio.playSkisGlide();
        this.spawnParticles(ev.x - 8, ev.y, 'water', 3, -36, -24);
        this.spawnParticles(ev.x - 8, ev.y, 'spark', 2, -28, -16);
        break;
      case 'flame_vent':
        foleyAudio.playFlamePuff();
        this.spawnParticles(ev.x, ev.y, 'ember', 5, -8, -44);
        break;
      case 'flame_jostle':
        foleyAudio.playFlamePuff();
        this.spawnParticles(ev.x, ev.y, 'ember', 5, -18, -42);
        this.spawnParticles(ev.x, ev.y, 'smoke', 3, -10, -30);
        break;
      case 'glider_thermal':
        foleyAudio.playGliderWhoosh();
        this.spawnParticles(ev.x, ev.y + 6, 'dust', 3, -18, -24);
        break;
      case 'bumper_ram':
        foleyAudio.playBumperClang(ev.intensity ?? 0.9);
        this.spawnParticles(ev.x, ev.y, 'spark', 6, 12, -36);
        break;
      case 'coil_rebound':
        foleyAudio.playCoilSnap();
        this.spawnParticles(ev.x, ev.y, 'spark', 5, -24, -26);
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -20, -18);
        break;
      case 'magnet_tug':
        foleyAudio.playMagnetHum();
        this.spawnParticles(ev.x, ev.y, 'magnet', 3, 24, -8);
        break;
      case 'chili_ignite':
        foleyAudio.playChiliSizzle();
        // Big unmistakable white + fiery-orange snout/ear steam burst as pig flushes chili-red!
        this.spawnParticles(ev.x + 10, ev.y - 4, 'steam', 5, 16, -42);
        this.spawnParticles(ev.x + 2, ev.y - 10, 'steam', 4, -12, -48);
        this.spawnParticles(ev.x + 6, ev.y - 6, 'chili', 4, -16, -34);
        this.spawnParticles(ev.x + 8, ev.y - 4, 'spark', 3, 18, -32);
        break;
      case 'chili_steam':
        // Rhythmic crisp white & orange pixel steam puffs venting from snout & ears!
        this.spawnParticles(ev.x + 2, ev.y - 2, 'steam', 2, 16, -34);
        this.spawnParticles(ev.x - 6, ev.y - 7, 'steam', 1, -14, -38);
        this.spawnParticles(ev.x + 1, ev.y - 3, 'spark', 1, 14, -28);
        break;
      case 'horn_blast':
        foleyAudio.playFoghorn();
        this.spawnParticles(ev.x, ev.y, 'dust', 5, 18, -18);
        break;
      case 'fan_gust':
        foleyAudio.playFanGust();
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -46, -6);
        break;
      case 'anchor_dig':
        foleyAudio.playAnchorDig();
        this.spawnParticles(ev.x, ev.y, 'mud', 3, -18, -28);
        this.spawnParticles(ev.x, ev.y, 'spark', 2, -16, -20);
        break;
      case 'anchor_snag':
        foleyAudio.playBumperClang(0.65);
        this.spawnParticles(ev.x, ev.y, 'spark', 4, -14, -22);
        break;
      case 'balloon_pop':
        foleyAudio.playBalloonPop();
        this.spawnParticles(ev.x, ev.y, 'chili', 6, 0, -38);
        this.spawnParticles(ev.x, ev.y, 'smoke', 4, 0, -22);
        break;
      case 'slime_drop':
        foleyAudio.playSlimeGlop();
        this.spawnParticles(ev.x, ev.y, 'slime', 4, -12, -22);
        break;
      case 'slime_hit':
        foleyAudio.playSlimeGlop();
        this.spawnParticles(ev.x, ev.y, 'slime', 5, -16, -30);
        break;
      case 'slime_drip':
        this.spawnParticles(ev.x, ev.y, 'slime', 2, -8, -14);
        break;
      case 'bomb_drop':
        foleyAudio.playBombFuse();
        this.spawnParticles(ev.x, ev.y - 4, 'spark', 2, -10, -18);
        break;
      case 'bomb_quench':
        foleyAudio.playBombQuench();
        this.spawnParticles(ev.x, ev.y, 'steam', 6, 0, -38);
        this.spawnParticles(ev.x, ev.y, 'water', 4, 0, -26);
        break;
      case 'bomb_blast':
        foleyAudio.playBombBlast();
        this.spawnParticles(ev.x, ev.y, 'spark', 8, 0, -48);
        this.spawnParticles(ev.x, ev.y, 'ember', 6, 0, -42);
        this.spawnParticles(ev.x, ev.y, 'smoke', 5, 0, -28);
        break;
      case 'lasso_yank':
        foleyAudio.playLassoWhip();
        this.spawnParticles(ev.x, ev.y, 'dust', 4, 18, -16);
        this.spawnParticles(ev.x, ev.y, 'spark', 2, 22, -12);
        break;
      case 'swap_implode':
        // Strictly NO smoke, NO fire, NO explosion particles — pure-white implosion ring only!
        foleyAudio.playSwapImplode();
        break;
      case 'swap_log':
        foleyAudio.playSwapImplode();
        break;
      case 'photo_finish':
        this.photoFinishSlowTimer = 0.6;
        this.photoFlashFrames = 2;
        foleyAudio.playPhotoShutter();
        break;
      case 'pig_finish':
        if (ev.placement === 1) {
          foleyAudio.playFinishBell();
          this.spawnParticles(ev.x, ev.y - 12, 'spark', 10, 8, -58);
          this.spawnParticles(ev.x, ev.y - 12, 'straw', 8, 12, -52);
        } else {
          this.spawnParticles(ev.x, ev.y - 8, 'dust', 4, 6, -32);
        }
        break;
      case 'race_complete':
        this.emitHudSnapshot();
        break;
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    kind: keyof RaceVisualAssets['particles'],
    count: number,
    baseVx: number,
    baseVy: number,
  ): void {
    if (!this.fxArt) return;
    const tex = this.fxArt.particles[kind];

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 160) break;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 4);
      this.particleLayer.addChild(sp);

      const rising = kind === 'smoke' || kind === 'steam' || kind === 'ember' || kind === 'chili';
      const maxLife = rising ? 0.5 : kind === 'spark' || kind === 'magnet' ? 0.32 : 0.55;
      this.particles.push({
        sprite: sp,
        vx: baseVx + (Math.random() - 0.5) * 34,
        vy: baseVy + (Math.random() - 0.5) * 28,
        gravity: rising ? -30 : 135,
        life: maxLife,
        maxLife,
      });
    }
  }

  private updateParticles(dtSec: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particleLayer.removeChild(p.sprite);
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dtSec;
      p.sprite.x += p.vx * dtSec;
      p.sprite.y += p.vy * dtSec;
      p.sprite.alpha = Math.min(1, (p.life / p.maxLife) * 1.4);
    }
  }

  private emitHudSnapshot(): void {
    const pigs: RaceHudPigSnapshot[] = this.sim.pigs.map((p) => ({
      index: p.index,
      slotIndex: p.slotIndex,
      name: p.name,
      tag: p.tag,
      isHuman: p.isHuman,
      accentHex: p.accentHex,
      moveId: p.loadout.moveId,
      itemId: p.loadout.itemId,
      progress: this.sim.getPigProgress(p),
      finished: p.finished,
    }));

    this.onHudUpdate({
      phase: this.sim.phase,
      seed: this.sim.track.seed,
      elapsedSec: this.sim.raceElapsedSec,
      cameraMode: this.camera.mode,
      speedMultiplier: this.speedMultiplier,
      pigs,
      results: this.sim.results,
    });
  }

  public destroy(): void {
    this.resizeObserver?.disconnect();
    window.removeEventListener('orientationchange', this.onWindowResize);
    this.sim.destroy();

    for (const tex of this.pipTextures) {
      tex.destroy(true);
    }
    this.pipTextures = [];

    for (const vis of this.pigVisuals) {
      vis.textures.trotFrames.forEach((t) => t.destroy(true));
      vis.textures.gallopFrames.forEach((t) => t.destroy(true));
      vis.textures.mudFrames.forEach((t) => t.destroy(true));
      vis.textures.airRiseFrames.forEach((t) => t.destroy(true));
      vis.textures.airFallFrames.forEach((t) => t.destroy(true));
      vis.textures.slideFrame.destroy(true);
      vis.textures.dazeFrames.forEach((t) => t.destroy(true));
      vis.textures.gliderFrames.forEach((t) => t.destroy(true));
      vis.textures.coilSnapFrames.forEach((t) => t.destroy(true));
      vis.textures.burrowFrames.forEach((t) => t.destroy(true));
      vis.textures.rollTuckFrames.forEach((t) => t.destroy(true));
      vis.textures.poppedTrotFrames.forEach((t) => t.destroy(true));
      vis.textures.poppedGallopFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliTrotFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliGallopFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliMudFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliAirRiseFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliAirFallFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliBurrowFrames.forEach((t) => t.destroy(true));
      vis.textures.chiliRollTuckFrames.forEach((t) => t.destroy(true));
    }
    this.pigVisuals = [];

    if (this.envArt) {
      this.envArt.sky.destroy(true);
      this.envArt.farHills.destroy(true);
      this.envArt.midHills.destroy(true);
      this.envArt.nearHills.destroy(true);
      this.envArt.clouds.forEach((t) => t.destroy(true));
      this.envArt.startBarn.destroy(true);
      this.envArt.startPaddockFence.destroy(true);
      this.envArt.startGate.destroy(true);
      this.envArt.semaphoreTextures.forEach((t) => t.destroy(true));
      this.envArt.finishArch.destroy(true);
      this.envArt.hayBale.destroy(true);
      this.envArt.woodBump.destroy(true);
      this.envArt.oilBarrel.destroy(true);
      this.envArt.mudSign.destroy(true);
      this.envArt.windmillTower.destroy(true);
      this.envArt.windmillBlades.destroy(true);
      this.envArt.windStreak.destroy(true);
      this.envArt.overpasses.forEach((o) => o.texture.destroy(true));
      this.envArt.terrainChunks.forEach((c) => c.texture.destroy(true));
      this.envArt = null;
    }

    if (this.fxArt) {
      this.fxArt.rocketFlameFrames.forEach((t) => t.destroy(true));
      this.fxArt.slimePatch.destroy(true);
      this.fxArt.bombFrames.forEach((t) => t.destroy(true));
      this.fxArt.bombExplosionFrames.forEach((t) => t.destroy(true));
      this.fxArt.decoyLog.destroy(true);
      this.fxArt.thermalColumnFrames.forEach((t) => t.destroy(true));
      this.fxArt.shockwaveRing.destroy(true);
      Object.values(this.fxArt.particles).forEach((t) => t.destroy(true));
      this.fxArt = null;
    }

    this.app?.destroy(true);
    this.app = null;
  }
}
