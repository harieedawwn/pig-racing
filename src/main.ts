import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { foleyAudio } from './audio/foley';
import { createRandomSeed } from './race/prng';
import { RaceScene } from './scene/RaceScene';
import { TitleScene } from './scene/TitleScene';
import { RaceHUD } from './ui/RaceHUD';
import { SignpostUI, type PlayerCount } from './ui/SignpostUI';

class SwineSpeedwayApp {
  private readonly stageHost: HTMLElement;
  private readonly uiRoot: HTMLElement;

  private titleScene: TitleScene | null = null;
  private signpostUI: SignpostUI | null = null;
  private raceScene: RaceScene | null = null;
  private raceHUD: RaceHUD | null = null;

  private playerCount: PlayerCount = 2;
  private initialUrlSeed: number | null = null;
  private transitionSeq = 0;

  constructor(stageHost: HTMLElement, uiRoot: HTMLElement) {
    this.stageHost = stageHost;
    this.uiRoot = uiRoot;

    const params = new URLSearchParams(window.location.search);
    const seedParam = params.get('seed');
    if (seedParam !== null && /^\d+$/.test(seedParam)) {
      this.initialUrlSeed = Number.parseInt(seedParam, 10) >>> 0;
    }
  }

  public async start(): Promise<void> {
    await this.showTitle();
  }

  private clearActiveScreen(): void {
    this.signpostUI?.destroy();
    this.signpostUI = null;

    this.titleScene?.destroy();
    this.titleScene = null;

    this.raceHUD?.destroy();
    this.raceHUD = null;

    this.raceScene?.destroy();
    this.raceScene = null;

    this.stageHost.innerHTML = '';
    this.uiRoot.innerHTML = '';
  }

  private async showTitle(): Promise<void> {
    const seq = ++this.transitionSeq;
    this.clearActiveScreen();

    this.signpostUI = new SignpostUI(
      this.uiRoot,
      {
        onPlay: (count) => {
          this.playerCount = count;
          const seed = this.initialUrlSeed ?? createRandomSeed();
          this.initialUrlSeed = null;
          void this.startRace(seed);
        },
      },
      this.playerCount,
    );

    const scene = new TitleScene(this.stageHost);
    this.titleScene = scene;
    await scene.init();

    // Guard against rapid transitions during async Pixi init
    if (seq !== this.transitionSeq && this.titleScene === scene) {
      scene.destroy();
      this.titleScene = null;
    }
  }

  private async startRace(seed: number): Promise<void> {
    const seq = ++this.transitionSeq;
    this.clearActiveScreen();

    let sceneRef: RaceScene | null = null;
    const hud = new RaceHUD(this.uiRoot, this.playerCount, {
      onFocusCamera: (mode) => {
        sceneRef?.setCameraMode(mode);
      },
      onCycleCamera: () => {
        sceneRef?.cycleCameraMode();
      },
      onRestartSameSeed: () => {
        void this.startRace(seed);
      },
      onNewSeedRace: () => {
        void this.startRace(createRandomSeed());
      },
      onReturnMenu: () => {
        void this.showTitle();
      },
    });
    this.raceHUD = hud;

    const scene = new RaceScene(this.stageHost, seed, this.playerCount, {
      onHudUpdate: (snapshot) => {
        if (seq === this.transitionSeq) {
          hud.update(snapshot);
        }
      },
    });
    sceneRef = scene;
    this.raceScene = scene;
    await scene.init();

    if (seq !== this.transitionSeq && this.raceScene === scene) {
      scene.destroy();
      this.raceScene = null;
    }
  }
}

async function bootstrap(): Promise<void> {
  const stageHost = document.getElementById('stage-host');
  const uiRoot = document.getElementById('ui-root');

  if (!stageHost || !uiRoot) {
    throw new Error('Missing #stage-host or #ui-root mount elements');
  }

  const unlockOnce = (): void => {
    foleyAudio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

  const app = new SwineSpeedwayApp(stageHost, uiRoot);
  await app.start();

  registerSW({ immediate: true });
}

void bootstrap();
