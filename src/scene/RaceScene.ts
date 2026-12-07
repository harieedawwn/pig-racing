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
  animClock: number;
  frameIdx: number;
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
 * Renders 8x12 gear pig sprites, Overpass roofs, spinning Windmills + upper-air wind streaks,
 * shallow Streams, burning Oil puddles, Flame thermals, Horn shockwaves, Magnet arcs,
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

  private skySprite: Sprite | null = null;
  private cloudLayer = new Container();
  private farHills: TilingSprite | null = null;
  private midHills: TilingSprite | null = null;
  private worldContainer = new Container();
  private oilLayer = new Container();
  private thermalLayer = new Container();
  private shockwaveLayer = new Container();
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
  private oilSprites = new Map<number, Sprite>();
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

    const sky = new Sprite(env.sky);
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
    this.app.stage.addChild(this.farHills, this.midHills);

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

    this.oilLayer = new Container();
    this.thermalLayer = new Container();
    this.shockwaveLayer = new Container();
    this.magnetGraphics = new Graphics();

    // Foreground Overpass barn roofs (rendered right above/around pigs so pigs visibly run underneath!)
    const overpassLayer = new Container();
    for (const op of env.overpasses) {
      const sp = new Sprite(op.texture);
      sp.position.set(op.x, op.y);
      overpassLayer.addChild(sp);
    }

    const pigLayer = new Container();
    this.pigVisuals = [];
    this.pipTextures = [];

    for (const pig of this.sim.pigs) {
      const texPack = createRacerTexturePack(
        pig.loadout,
        pig.accentHex,
        pig.accentLightHex,
        pig.accentDarkHex,
      );
      const container = new Container();
      const sprite = new Sprite(texPack.baseFrames[0]!);
      sprite.anchor.set(0.5, 0.56);

      let rocketFlame: Sprite | null = null;
      if (pig.loadout.moveId === 'rocket' || pig.loadout.itemId === 'chili') {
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
      pip.position.set(pig.body.position.x, pig.body.position.y - 19);

      pigLayer.addChild(container, pip);
      this.pigVisuals.push({
        container,
        sprite,
        rocketFlame,
        pip,
        textures: texPack,
        animClock: pig.index * 0.08,
        frameIdx: 0,
        smokeTimer: 0,
      });
    }

    this.particleLayer = new Container();

    this.worldContainer.addChild(
      terrainLayer,
      propLayer,
      this.oilLayer,
      this.thermalLayer,
      hayLayer,
      pigLayer,
      overpassLayer,
      windLayer,
      this.shockwaveLayer,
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
      this.skySprite.height = Math.max(this.logicalH * 0.72, 220);
    }
    if (this.farHills) {
      this.farHills.width = this.logicalW + 4;
    }
    if (this.midHills) {
      this.midHills.width = this.logicalW + 4;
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
      ? Math.round(this.logicalH * 0.34)
      : Math.round(this.logicalH * 0.38);
    const camVertShift = (cam.y - 165) * 0.14;

    if (this.farHills) {
      this.farHills.y = Math.round(horizonBaseY - camVertShift * 0.5);
      this.farHills.tilePosition.x = Math.round(-cam.x * 0.18);
    }
    if (this.midHills) {
      this.midHills.y = Math.round(horizonBaseY + 34 - camVertShift);
      this.midHills.tilePosition.x = Math.round(-cam.x * 0.42);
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

    // Sync animated pigs + active gear states
    if (this.fxArt) {
      for (let i = 0; i < this.sim.pigs.length; i++) {
        const pig = this.sim.pigs[i]!;
        const vis = this.pigVisuals[i]!;

        vis.container.position.set(pig.body.position.x, pig.body.position.y);
        vis.container.rotation = pig.body.angle;

        const pipLift = pig.gliderOpen || (pig.loadout.itemId === 'balloon' && pig.balloonActive) ? 26 : 19;
        vis.pip.position.set(
          Math.round(pig.body.position.x),
          Math.round(pig.body.position.y - pipLift),
        );

        const speed = Math.abs(pig.body.velocity.x);
        const stepRate =
          this.sim.phase === 'countdown' ? 0.24 : Math.max(0.06, 0.2 - speed * 0.032);
        vis.animClock += dtSec;
        if (vis.animClock >= stepRate) {
          vis.animClock -= stepRate;
          vis.frameIdx = (vis.frameIdx + 1) % 4;
        }

        if (pig.gliderOpen) {
          vis.sprite.texture = vis.textures.gliderFrames[vis.frameIdx % 2]!;
        } else if (pig.coilSnap > 0.25) {
          vis.sprite.texture = vis.textures.coilSnapFrame;
        } else if (pig.burrowing || (pig.loadout.itemId === 'balloon' && !pig.balloonActive)) {
          vis.sprite.texture = vis.textures.altFrames[vis.frameIdx % 2]!;
        } else if (
          (pig.loadout.moveId === 'spring' || pig.loadout.moveId === 'pogo' || pig.loadout.moveId === 'flap') &&
          pig.hopStretch > 0.2
        ) {
          vis.sprite.texture = vis.textures.leapFrame;
        } else {
          vis.sprite.texture = vis.textures.baseFrames[vis.frameIdx]!;
        }

        if (vis.rocketFlame) {
          const boosting =
            (pig.burstRemaining > 0 || pig.chiliActive) &&
            this.sim.phase === 'racing' &&
            !pig.finished;
          vis.rocketFlame.visible = boosting;
          if (boosting) {
            const flameIdx =
              Math.floor(this.worldClock * 20) % this.fxArt.rocketFlameFrames.length;
            vis.rocketFlame.texture = this.fxArt.rocketFlameFrames[flameIdx]!;
            vis.smokeTimer -= dtSec;
            if (vis.smokeTimer <= 0) {
              vis.smokeTimer = 0.055;
              const cos = Math.cos(pig.body.angle);
              const sin = Math.sin(pig.body.angle);
              const px = pig.body.position.x - cos * 14 + sin * 4;
              const py = pig.body.position.y - sin * 14 - cos * 4;
              this.spawnParticles(px, py, pig.chiliActive ? 'chili' : 'smoke', 1, -28, -8);
              if (Math.random() < 0.6) {
                this.spawnParticles(px, py, 'spark', 1, -40, 0);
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

    // 1) Dropped Oil puddles (and burning oil flames!)
    const activeOilIds = new Set<number>();
    const burnFrame = Math.floor(this.worldClock * 12) % this.fxArt.burningOilFrames.length;
    for (const p of this.sim.oilPuddles) {
      activeOilIds.add(p.id);
      let sp = this.oilSprites.get(p.id);
      if (!sp) {
        sp = new Sprite(this.fxArt.oilPuddle);
        sp.anchor.set(0.5, 0.72);
        sp.position.set(Math.round(p.x), Math.round(p.y));
        sp.rotation = p.slopeRad;
        this.oilLayer.addChild(sp);
        this.oilSprites.set(p.id, sp);
      }
      sp.texture = p.burning ? this.fxArt.burningOilFrames[burnFrame]! : this.fxArt.oilPuddle;
      sp.alpha = Math.min(1, p.life / 1.5);
    }
    for (const [id, sp] of this.oilSprites.entries()) {
      if (!activeOilIds.has(id)) {
        this.oilLayer.removeChild(sp);
        sp.destroy();
        this.oilSprites.delete(id);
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

    // 4) Magnet pixel spark arcs between horseshoe magnet pigs and targets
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
      case 'rocket_burst':
        foleyAudio.playRocketPuff();
        this.spawnParticles(ev.x, ev.y, 'spark', 5, -36, -12);
        this.spawnParticles(ev.x, ev.y, 'smoke', 3, -24, -14);
        break;
      case 'spring_hop':
        foleyAudio.playSpringBoing();
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -12, -16);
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
      case 'oil_drop':
        foleyAudio.playOilDrip();
        this.spawnParticles(ev.x, ev.y, 'oil', 3, -10, -18);
        break;
      case 'oil_ignite':
        foleyAudio.playFlamePuff();
        this.spawnParticles(ev.x, ev.y, 'ember', 6, 0, -48);
        break;
      case 'oil_slip':
        foleyAudio.playOilDrip();
        this.spawnParticles(ev.x, ev.y, 'oil', 5, -18, -36);
        break;
      case 'skis_surge':
        foleyAudio.playSkisGlide();
        this.spawnParticles(ev.x - 8, ev.y, 'oil', 4, -36, -24);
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
        foleyAudio.playFlamePuff();
        this.spawnParticles(ev.x, ev.y, 'chili', 4, -22, -28);
        break;
      case 'horn_blast':
        foleyAudio.playFoghorn();
        this.spawnParticles(ev.x, ev.y, 'dust', 5, 18, -18);
        break;
      case 'fan_gust':
        foleyAudio.playGliderWhoosh();
        this.spawnParticles(ev.x, ev.y, 'dust', 4, -46, -6);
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
      if (this.particles.length >= 140) break;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 4);
      this.particleLayer.addChild(sp);

      const rising = kind === 'smoke' || kind === 'ember' || kind === 'chili';
      const maxLife = rising ? 0.45 : kind === 'spark' || kind === 'magnet' ? 0.3 : 0.55;
      this.particles.push({
        sprite: sp,
        vx: baseVx + (Math.random() - 0.5) * 34,
        vy: baseVy + (Math.random() - 0.5) * 28,
        gravity: rising ? -26 : 135,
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
      vis.textures.baseFrames.forEach((t) => t.destroy(true));
      vis.textures.leapFrame.destroy(true);
      vis.textures.gliderFrames.forEach((t) => t.destroy(true));
      vis.textures.coilSnapFrame.destroy(true);
      vis.textures.altFrames.forEach((t) => t.destroy(true));
    }
    this.pigVisuals = [];

    if (this.envArt) {
      this.envArt.sky.destroy(true);
      this.envArt.farHills.destroy(true);
      this.envArt.midHills.destroy(true);
      this.envArt.clouds.forEach((t) => t.destroy(true));
      this.envArt.startBarn.destroy(true);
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
      this.fxArt.oilPuddle.destroy(true);
      this.fxArt.burningOilFrames.forEach((t) => t.destroy(true));
      this.fxArt.thermalColumnFrames.forEach((t) => t.destroy(true));
      this.fxArt.shockwaveRing.destroy(true);
      Object.values(this.fxArt.particles).forEach((t) => t.destroy(true));
      this.fxArt = null;
    }

    this.app?.destroy(true);
    this.app = null;
  }
}
