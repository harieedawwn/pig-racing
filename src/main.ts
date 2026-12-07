import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { foleyAudio } from './audio/foley';
import {
  createCupRoster,
  HEAT_POINTS_BY_PLACE,
  loadPrefs,
  resetPrefs,
  savePrefs,
  toRacerConfigs,
  type CupRacerState,
  type GameSettings,
  type PersistedPrefs,
} from './game/matchState';
import { buildBotLoadout } from './race/loadouts';
import { createRandomSeed } from './race/prng';
import type { RaceResultEntry } from './race/RaceSimulation';
import { generateTrack, type TrackData } from './race/TrackGenerator';
import { RaceScene } from './scene/RaceScene';
import { TitleScene } from './scene/TitleScene';
import { BuildBarnUI } from './ui/BuildBarnUI';
import { CurtainUI } from './ui/CurtainUI';
import { RaceHUD } from './ui/RaceHUD';
import { RosterUI } from './ui/RosterUI';
import { SignpostUI, type PlayerCount } from './ui/SignpostUI';
import { TrackScoutUI } from './ui/TrackScoutUI';

interface ActiveUI {
  destroy(): void;
}

class SwineSpeedwayApp {
  private readonly stageHost: HTMLElement;
  private readonly uiRoot: HTMLElement;

  private titleScene: TitleScene | null = null;
  private raceScene: RaceScene | null = null;
  private activeUI: ActiveUI | null = null;

  private prefs: PersistedPrefs;
  private playerCount: PlayerCount = 2;
  private roster: CupRacerState[] = [];
  private heatIndex = 1;
  private currentSeed = 101;
  private currentTrack: TrackData | null = null;
  private buildingHumanCursor = 0;

  private initialUrlSeed: number | null = null;
  private transitionSeq = 0;

  constructor(stageHost: HTMLElement, uiRoot: HTMLElement) {
    this.stageHost = stageHost;
    this.uiRoot = uiRoot;
    this.prefs = loadPrefs();

    const params = new URLSearchParams(window.location.search);
    const seedParam = params.get('seed');
    if (seedParam !== null && /^\d+$/.test(seedParam)) {
      this.initialUrlSeed = Number.parseInt(seedParam, 10) >>> 0;
    }
  }

  public async start(): Promise<void> {
    await this.showTitle();
  }

  private clearUI(): void {
    this.activeUI?.destroy();
    this.activeUI = null;
    this.uiRoot.innerHTML = '';
  }

  private clearRaceStage(): void {
    this.raceScene?.destroy();
    this.raceScene = null;
  }

  private clearTitleStage(): void {
    this.titleScene?.destroy();
    this.titleScene = null;
  }

  private async ensureTitleBackdrop(): Promise<void> {
    if (this.titleScene) return;
    this.clearRaceStage();
    this.stageHost.innerHTML = '';
    const scene = new TitleScene(this.stageHost);
    this.titleScene = scene;
    await scene.init();
  }

  private pickNextSeed(): number {
    if (this.initialUrlSeed !== null) {
      const s = this.initialUrlSeed;
      this.initialUrlSeed = null;
      return s;
    }
    return createRandomSeed();
  }

  private prepareHeatTrack(seed: number): void {
    this.currentSeed = seed;
    this.currentTrack = generateTrack(seed, this.prefs.settings.chaosMode);
    // Refresh deterministic Bot loadouts based on their visible Bot Style + upcoming heat seed
    for (const racer of this.roster) {
      if (!racer.isHuman && racer.botStyle) {
        racer.loadout = buildBotLoadout(racer.botStyle, seed, racer.slotIndex);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 1) TITLE SCREEN
  // -------------------------------------------------------------------------
  private async showTitle(): Promise<void> {
    this.transitionSeq++;
    this.clearUI();
    await this.ensureTitleBackdrop();

    this.activeUI = new SignpostUI(
      this.uiRoot,
      {
        onPlay: (count) => {
          this.playerCount = count;
          this.heatIndex = 1;
          const seed = this.pickNextSeed();
          this.roster = createCupRoster(this.playerCount, this.prefs, seed);
          this.prepareHeatTrack(seed);
          this.showRoster();
        },
        onUpdateSettings: (next: GameSettings) => {
          this.prefs = { ...this.prefs, settings: { ...next } };
          savePrefs(this.prefs);
        },
        onResetAll: () => {
          this.prefs = resetPrefs();
          return this.prefs.settings;
        },
      },
      this.playerCount,
      this.prefs.settings,
    );
  }

  // -------------------------------------------------------------------------
  // 2) ROSTER SETUP
  // -------------------------------------------------------------------------
  private showRoster(): void {
    this.clearUI();
    this.activeUI = new RosterUI(this.uiRoot, this.roster, {
      onRenameHuman: (slotIndex, name) => {
        if (slotIndex >= 0 && slotIndex < 4) {
          const nextNames = [...this.prefs.playerNames] as [string, string, string, string];
          nextNames[slotIndex] = name;
          this.prefs = { ...this.prefs, playerNames: nextNames };
          savePrefs(this.prefs);
        }
      },
      onBack: () => {
        void this.showTitle();
      },
      onNext: () => {
        this.showTrackScout();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 3) TRACK SCOUT (Shared Screen before passing device)
  // -------------------------------------------------------------------------
  private async showTrackScout(): Promise<void> {
    this.clearUI();
    await this.ensureTitleBackdrop();
    if (!this.currentTrack) {
      this.prepareHeatTrack(this.pickNextSeed());
    }

    this.activeUI = new TrackScoutUI(
      this.uiRoot,
      this.currentTrack!,
      this.heatIndex,
      this.prefs.settings.heatsTotal,
      this.roster,
      {
        onBack: () => {
          if (this.heatIndex === 1) {
            this.showRoster();
          } else {
            void this.showTitle();
          }
        },
        onBuild: () => {
          this.buildingHumanCursor = 0;
          this.advanceBuildTurn();
        },
      },
    );
  }

  // -------------------------------------------------------------------------
  // 4) CURTAIN (2P-4P Only) -> 5) BUILD & TUNE BARN
  // -------------------------------------------------------------------------
  private advanceBuildTurn(): void {
    const humanRacers = this.roster.filter((r) => r.isHuman);
    if (this.buildingHumanCursor >= humanRacers.length) {
      void this.startRace(this.currentSeed);
      return;
    }

    const currentHuman = humanRacers[this.buildingHumanCursor]!;
    // Skip pass-and-play Curtain in 1P mode; show Curtain before every human turn in 2P-4P!
    if (humanRacers.length > 1) {
      this.showCurtain(currentHuman);
    } else {
      this.showBuildBarn(currentHuman);
    }
  }

  private showCurtain(racer: CupRacerState): void {
    this.clearUI();
    this.activeUI = new CurtainUI(this.uiRoot, racer, {
      onOpen: () => {
        this.showBuildBarn(racer);
      },
    });
  }

  private showBuildBarn(racer: CupRacerState): void {
    this.clearUI();
    this.activeUI = new BuildBarnUI(
      this.uiRoot,
      racer,
      this.currentTrack!,
      this.heatIndex,
      this.prefs.settings.heatsTotal,
      {
        onLockIn: (loadout) => {
          racer.loadout = { ...loadout };
          this.buildingHumanCursor += 1;
          this.advanceBuildTurn();
        },
      },
    );
  }

  // -------------------------------------------------------------------------
  // 6) LIVE PHYSICS RACE -> HEAT RESULTS -> CUP PODIUM
  // -------------------------------------------------------------------------
  private async startRace(seed: number): Promise<void> {
    const seq = ++this.transitionSeq;
    this.clearUI();
    this.clearTitleStage();
    this.clearRaceStage();
    this.stageHost.innerHTML = '';

    let awardedThisHeat = false;
    let sceneRef: RaceScene | null = null;

    const hud = new RaceHUD(
      this.uiRoot,
      this.roster,
      this.heatIndex,
      this.prefs.settings.heatsTotal,
      {
        onFocusCamera: (mode) => {
          sceneRef?.setCameraMode(mode);
        },
        onCycleCamera: () => {
          sceneRef?.cycleCameraMode();
        },
        onRestartSameSeed: () => {
          // Roll back points if restarting after results were already scored
          if (awardedThisHeat) {
            for (const r of this.roster) {
              r.points = Math.max(0, r.points - r.lastHeatPoints);
              r.lastHeatPoints = 0;
            }
          }
          void this.startRace(seed);
        },
        onHeatCompleted: (results: readonly RaceResultEntry[]) => {
          if (awardedThisHeat) return;
          awardedThisHeat = true;
          for (const r of this.roster) {
            r.lastHeatPoints = 0;
          }
          results.forEach((res, idx) => {
            const racer = this.roster.find((r) => r.slotIndex === res.slotIndex);
            if (!racer) return;
            const pts = HEAT_POINTS_BY_PLACE[idx] ?? 1;
            racer.lastHeatPoints = pts;
            racer.points += pts;
          });
        },
        onNextHeat: () => {
          this.heatIndex += 1;
          this.prepareHeatTrack(this.pickNextSeed());
          void this.showTrackScout();
        },
        onRematch: () => {
          this.heatIndex = 1;
          for (const r of this.roster) {
            r.points = 0;
            r.lastHeatPoints = 0;
          }
          this.prepareHeatTrack(this.pickNextSeed());
          void this.showTrackScout();
        },
        onReturnMenu: () => {
          void this.showTitle();
        },
      },
    );
    this.activeUI = hud;

    const scene = new RaceScene(this.stageHost, {
      seed,
      racers: toRacerConfigs(this.roster),
      chaosMode: this.prefs.settings.chaosMode,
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
