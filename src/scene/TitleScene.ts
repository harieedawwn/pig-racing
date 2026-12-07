import { Application, Container, Sprite, TextureStyle } from 'pixi.js';
import {
  createFarmSceneTextures,
  TRACK_WAYPOINTS,
  WORLD_H,
  WORLD_W,
  type TrackPoint,
} from '../art/farmSceneArt';
import { createPigSpriteSet, TITLE_PIG_FRAME_COUNT, type PigGearType } from '../art/pigSprites';
import { PALETTE } from '../palette';

interface AnimatedCloud {
  sprite: Sprite;
  speed: number;
}

interface AnimatedPig {
  gear: PigGearType;
  sprite: Sprite;
  /** Parameter along TRACK_WAYPOINTS in [0, 1] */
  t: number;
  minT: number;
  maxT: number;
  dir: 1 | -1;
  speed: number;
  laneOffsetY: number;
  animClock: number;
  stepInterval: number;
  frameIdx: number;
  particleTimer: number;
}

interface MudParticle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

function sampleTrackPoint(t: number): TrackPoint {
  const clamped = Math.max(0, Math.min(1, t));
  const segCount = TRACK_WAYPOINTS.length - 1;
  const scaled = clamped * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const frac = scaled - idx;
  const a = TRACK_WAYPOINTS[idx]!;
  const b = TRACK_WAYPOINTS[idx + 1]!;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
}

/**
 * Style A Title Screen rendered in PixiJS v8 with crisp nearest-neighbor pixel art.
 * Expands margins cleanly without ever stretching pixels asymmetrically.
 */
export class TitleScene {
  private app: Application | null = null;
  private worldContainer = new Container();
  private skyLayer = new Container();
  private cloudLayer = new Container();
  private terrainLayer = new Container();
  private actorLayer = new Container();
  private particleLayer = new Container();

  private clouds: AnimatedCloud[] = [];
  private pigs: AnimatedPig[] = [];
  private particles: MudParticle[] = [];
  private pigTextures: ReturnType<typeof createPigSpriteSet> | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  public async init(): Promise<void> {
    // Enforce nearest-neighbor crisp pixel rendering globally for PixiJS v8
    TextureStyle.defaultOptions.scaleMode = 'nearest';

    const app = new Application();
    await app.init({
      width: 480,
      height: 270,
      background: PALETTE.deepBg,
      antialias: false,
      roundPixels: true,
      resolution: 1,
      autoDensity: false,
      powerPreference: 'high-performance',
    });

    app.canvas.classList.add('pixel-stage-canvas');
    this.host.appendChild(app.canvas);
    this.app = app;

    this.buildSceneGraph();
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);
    window.addEventListener('orientationchange', this.onWindowResize);

    app.ticker.add((ticker) => {
      const dtSec = Math.min(ticker.deltaMS / 1000, 0.05);
      this.update(dtSec);
    });
  }

  private onWindowResize = (): void => {
    this.handleResize();
  };

  private buildSceneGraph(): void {
    if (!this.app) return;

    const farm = createFarmSceneTextures();
    const pigSet = createPigSpriteSet();
    this.pigTextures = pigSet;

    // Sky backdrop
    const skySprite = new Sprite(farm.sky);
    skySprite.position.set(0, 0);
    this.skyLayer.addChild(skySprite);

    // Drifting dusk pixel clouds
    const cloudConfigs: ReadonlyArray<{ texIdx: number; x: number; y: number; speed: number }> = [
      { texIdx: 0, x: 135, y: 82, speed: 3.2 },
      { texIdx: 1, x: 295, y: 98, speed: 2.1 },
      { texIdx: 2, x: 430, y: 86, speed: 2.7 },
      { texIdx: 1, x: 560, y: 112, speed: 1.8 },
      { texIdx: 0, x: 210, y: 42, speed: 2.5 }, // Visible in Portrait upper sky
    ];
    for (const cfg of cloudConfigs) {
      const tex = farm.clouds[cfg.texIdx % farm.clouds.length]!;
      const sprite = new Sprite(tex);
      sprite.position.set(cfg.x, cfg.y);
      this.cloudLayer.addChild(sprite);
      this.clouds.push({ sprite, speed: cfg.speed });
    }

    // Hillside, barn, fences, and muddy dirt track
    const worldSprite = new Sprite(farm.world);
    worldSprite.position.set(0, 0);
    this.terrainLayer.addChild(worldSprite);

    // 4 lively racing pigs trotting along distinct sections of the muddy S-curve track
    // Kept well inside worldX = 148..395 so all 4 are visible on Desktop, Landscape & Portrait!
    const pigConfigs: ReadonlyArray<{
      gear: PigGearType;
      startT: number;
      minT: number;
      maxT: number;
      dir: 1 | -1;
      speed: number;
      laneOffsetY: number;
    }> = [
      { gear: 'bandana', startT: 0.24, minT: 0.16, maxT: 0.30, dir: 1, speed: 0.036, laneOffsetY: -5 },
      { gear: 'rocket', startT: 0.42, minT: 0.35, maxT: 0.49, dir: 1, speed: 0.044, laneOffsetY: 5 },
      { gear: 'goggles', startT: 0.59, minT: 0.53, maxT: 0.65, dir: 1, speed: 0.048, laneOffsetY: -6 },
      { gear: 'boots', startT: 0.74, minT: 0.69, maxT: 0.81, dir: -1, speed: 0.039, laneOffsetY: 5 },
    ];

    for (const cfg of pigConfigs) {
      const frames = pigSet.frames[cfg.gear];
      const sprite = new Sprite(frames[0]!);
      sprite.anchor.set(0.5, 0.88);
      const pt = sampleTrackPoint(cfg.startT);
      sprite.position.set(Math.round(pt.x), Math.round(pt.y + cfg.laneOffsetY));
      this.actorLayer.addChild(sprite);

      this.pigs.push({
        gear: cfg.gear,
        sprite,
        t: cfg.startT,
        minT: cfg.minT,
        maxT: cfg.maxT,
        dir: cfg.dir,
        speed: cfg.speed,
        laneOffsetY: cfg.laneOffsetY,
        animClock: Math.random() * 0.4,
        stepInterval: 0.072,
        frameIdx: Math.floor(Math.random() * TITLE_PIG_FRAME_COUNT),
        particleTimer: Math.random() * 0.25,
      });
    }

    this.worldContainer.addChild(
      this.skyLayer,
      this.cloudLayer,
      this.terrainLayer,
      this.particleLayer,
      this.actorLayer,
    );
    this.app.stage.addChild(this.worldContainer);
  }

  /**
   * Computes a strictly 1:1 square-pixel logical viewport size matching the host's
   * aspect ratio, then positions the extended farm world cleanly:
   * - Desktop (1280x720) & Mobile Landscape (844x390): Barn & track left-center, right space for signpost.
   * - Mobile Portrait (390x844): Barn & track framed cleanly in upper half, lower pasture behind signpost grid.
   */
  public handleResize(): void {
    if (!this.app) return;

    const vw = Math.max(1, this.host.clientWidth || window.innerWidth);
    const vh = Math.max(1, this.host.clientHeight || window.innerHeight);
    const aspect = vw / vh;
    const isPortrait = aspect < 0.95;

    let logicalW: number;
    let logicalH: number;
    let camX: number;
    let camY: number;

    if (isPortrait) {
      // Portrait: fit Barn ("SWINE SPEEDWAY") + muddy S-curve + all 4 pigs cleanly in upper half
      logicalW = 308;
      logicalH = Math.max(360, Math.round(logicalW / aspect));
      // Frame worldX = 110..418 horizontally, worldY = 18..(18 + logicalH) vertically
      camX = 110;
      camY = 18;
      // Clamp camera cleanly within extended world bounds
      camY = Math.max(0, Math.min(WORLD_H - logicalH, camY));
    } else {
      // Landscape / Desktop: base height = 270px (standard 480x270 16-bit logical grid)
      logicalH = 270;
      logicalW = Math.max(360, Math.min(WORLD_W, Math.round(logicalH * aspect)));
      // Keep Barn & track nicely left-of-center so right wooden signpost has natural meadow backdrop
      const extraW = logicalW - 480;
      camX = Math.round(80 - extraW * 0.35);
      camX = Math.max(0, Math.min(WORLD_W - logicalW, camX));
      camY = 70;
    }

    if (this.app.renderer.width !== logicalW || this.app.renderer.height !== logicalH) {
      this.app.renderer.resize(logicalW, logicalH);
    }

    this.worldContainer.position.set(-camX, -camY);
  }

  private spawnParticle(x: number, y: number, type: 'mud' | 'dust' | 'spark'): void {
    if (!this.pigTextures || this.particles.length > 48) return;
    const tex =
      type === 'mud'
        ? this.pigTextures.mudParticle
        : type === 'spark'
          ? this.pigTextures.sparkParticle
          : this.pigTextures.dustParticle;

    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5);
    sprite.position.set(Math.round(x), Math.round(y));
    this.particleLayer.addChild(sprite);

    const maxLife = type === 'spark' ? 0.32 : 0.48;
    this.particles.push({
      sprite,
      vx: (Math.random() - 0.5) * 18,
      vy: type === 'spark' ? -6 - Math.random() * 10 : -14 - Math.random() * 12,
      life: maxLife,
      maxLife,
    });
  }

  private update(dtSec: number): void {
    // 1) Gently drift dusk clouds across sky
    for (const cloud of this.clouds) {
      cloud.sprite.x += cloud.speed * dtSec;
      if (cloud.sprite.x > WORLD_W + 20) {
        cloud.sprite.x = -cloud.sprite.width - 10;
      }
    }

    // 2) Animate the 4 lively pigs trotting along the muddy dirt track
    if (this.pigTextures) {
      for (const pig of this.pigs) {
        const prevPt = sampleTrackPoint(pig.t);
        pig.t += pig.dir * pig.speed * dtSec;
        if (pig.t >= pig.maxT) {
          pig.t = pig.maxT;
          pig.dir = -1;
        } else if (pig.t <= pig.minT) {
          pig.t = pig.minT;
          pig.dir = 1;
        }

        const nextPt = sampleTrackPoint(pig.t);
        const facingLeft = nextPt.x < prevPt.x;
        pig.sprite.scale.x = facingLeft ? -1 : 1;
        pig.sprite.position.set(Math.round(nextPt.x), Math.round(nextPt.y + pig.laneOffsetY));

        // Smooth 8-frame biomechanical trot cycle (~14 FPS)
        pig.animClock += dtSec;
        if (pig.animClock >= pig.stepInterval) {
          pig.animClock -= pig.stepInterval;
          pig.frameIdx = (pig.frameIdx + 1) % TITLE_PIG_FRAME_COUNT;
          const frames = this.pigTextures.frames[pig.gear];
          pig.sprite.texture = frames[pig.frameIdx]!;
        }

        // Tiny mud hoof splashes & rocket sparks
        pig.particleTimer -= dtSec;
        if (pig.particleTimer <= 0) {
          pig.particleTimer = pig.gear === 'rocket' ? 0.14 : 0.28 + Math.random() * 0.22;
          const hoofX = nextPt.x + (facingLeft ? 7 : -7);
          const hoofY = nextPt.y + pig.laneOffsetY - 2;
          this.spawnParticle(hoofX, hoofY, Math.random() < 0.65 ? 'mud' : 'dust');
          if (pig.gear === 'rocket') {
            this.spawnParticle(nextPt.x + (facingLeft ? 12 : -12), nextPt.y + pig.laneOffsetY - 14, 'spark');
          }
        }
      }

      // Depth-sort pigs by Y so closer pigs overlap farther pigs naturally
      this.actorLayer.children.sort((a, b) => a.y - b.y);
    }

    // 3) Update mud/dust/spark pixel particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particleLayer.removeChild(p.sprite);
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 46 * dtSec;
      p.sprite.x = Math.round(p.sprite.x + p.vx * dtSec);
      p.sprite.y = Math.round(p.sprite.y + p.vy * dtSec);
      p.sprite.alpha = Math.min(1, (p.life / p.maxLife) * 1.4);
    }
  }

  public destroy(): void {
    this.resizeObserver?.disconnect();
    window.removeEventListener('orientationchange', this.onWindowResize);
    this.app?.destroy(true);
    this.app = null;
  }
}
