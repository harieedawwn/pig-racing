import { foleyAudio } from '../audio/foley';
import { PALETTE } from '../palette';
import { getPlayerTag, PIG_ARCHETYPES, type PigArchetypeId } from '../race/archetypes';
import type { CameraFocusMode } from '../race/RaceCamera';
import type { RaceResultEntry } from '../race/RaceSimulation';
import type { RaceHudSnapshot } from '../scene/RaceScene';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  renderWoodenPlankSvg,
  type PixelIconName,
} from './pixelSvg';

const ARCHETYPE_ICON: Record<PigArchetypeId, PixelIconName> = {
  trotter: 'pig-trotter',
  rocket: 'pig-rocket',
  hopper: 'pig-hopper',
  roller: 'pig-roller',
};

const ORDINALS = ['1ST', '2ND', '3RD', '4TH'] as const;

export interface RaceHudCallbacks {
  readonly onFocusCamera: (mode: CameraFocusMode) => void;
  readonly onCycleCamera: () => void;
  readonly onRestartSameSeed: () => void;
  readonly onNewSeedRace: () => void;
  readonly onReturnMenu: () => void;
}

/**
 * Minimal diegetic Race HUD & Finish Results Board:
 * - Top wooden progress rail with Barn, Checkered Flag, and 4 live sliding pig pins
 * - Compact P1..Pn / BOT roster badges (zero prose, zero floating callouts)
 * - Top-right 48x48px+ wooden peg buttons (Sound, Camera, Restart, Menu)
 * - Nailed wooden Finish Results Board with 1ST-4TH times + AGAIN / MENU planks
 */
export class RaceHUD {
  private readonly root: HTMLElement;
  private readonly humanPlayers: number;
  private readonly callbacks: RaceHudCallbacks;

  private pinButtons: HTMLButtonElement[] = [];
  private rosterTags: HTMLElement[] = [];
  private soundBtn: HTMLButtonElement | null = null;
  private camBadgeEl: HTMLElement | null = null;
  private resultsHost: HTMLElement | null = null;

  private currentCameraMode: CameraFocusMode = 'pack';
  private resultsRendered = false;

  constructor(root: HTMLElement, humanPlayers: number, callbacks: RaceHudCallbacks) {
    this.root = root;
    this.humanPlayers = humanPlayers;
    this.callbacks = callbacks;
    this.mountBaseMarkup();
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'c' || e.key === 'C') {
      foleyAudio.playPegClick();
      this.callbacks.onCycleCamera();
    } else if (e.key === 'r' || e.key === 'R') {
      foleyAudio.playBoardThud();
      this.callbacks.onRestartSameSeed();
    } else if (e.key === 'Escape') {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    }
  };

  private mountBaseMarkup(): void {
    const muted = foleyAudio.isMuted();

    const pinsHtml = PIG_ARCHETYPES.map((spec) => {
      const icon = ARCHETYPE_ICON[spec.id];
      const tag = getPlayerTag(spec.index, this.humanPlayers);
      return `
        <button
          type="button"
          id="pin-pig-${spec.index}"
          class="rail-pin-btn"
          data-pig="${spec.index}"
          aria-label="Focus ${tag}"
          title="Focus ${tag}"
          style="left: 0%;"
        >
          <span class="rail-pin-frame" style="background-color: ${spec.accentHex};">
            ${renderPixelIconSvg(icon, 18)}
          </span>
        </button>
      `;
    }).join('');

    const rosterHtml = PIG_ARCHETYPES.map((spec) => {
      const tag = getPlayerTag(spec.index, this.humanPlayers);
      const isHuman = spec.index < this.humanPlayers;
      return `
        <span
          class="roster-chip${isHuman ? ' is-human' : ''}"
          data-roster-pig="${spec.index}"
          aria-label="${tag}"
        >
          <span class="roster-swatch" style="background-color: ${spec.accentHex};"></span>
          ${renderPixelTextSvg(tag, {
            fill: isHuman ? PALETTE.creamLight : PALETTE.creamDark,
            scale: 1,
            letterSpacing: 1,
          })}
        </span>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="race-hud-top">
        <div class="race-rail-cluster">
          <div class="progress-rail" role="region" aria-label="Race Progress">
            <span class="rail-cap rail-cap--left" aria-hidden="true">
              ${renderPixelIconSvg('barn', 22)}
            </span>

            <div class="rail-track">
              <div class="rail-groove" aria-hidden="true"></div>
              ${pinsHtml}
            </div>

            <span class="rail-cap rail-cap--right" aria-hidden="true">
              ${renderPixelIconSvg('flag', 22)}
            </span>
          </div>

          <div class="roster-strip" aria-label="Racers">
            ${rosterHtml}
          </div>
        </div>

        <div class="race-pegs" role="toolbar" aria-label="Race Controls">
          <button
            type="button"
            id="btn-race-sound"
            class="wood-peg-btn${muted ? ' is-muted' : ''}"
            aria-pressed="${muted ? 'true' : 'false'}"
            aria-label="${muted ? 'Sound Off' : 'Sound On'}"
            title="${muted ? 'Sound Off' : 'Sound On'}"
          >
            ${renderPixelIconSvg(muted ? 'sound-off' : 'sound-on', 26)}
          </button>

          <button
            type="button"
            id="btn-race-cam"
            class="wood-peg-btn wood-peg-btn--cam"
            aria-label="Camera Focus"
            title="Camera Focus"
          >
            ${renderPixelIconSvg('camera', 26)}
            <span class="cam-pip" id="cam-mode-pip" aria-hidden="true"></span>
          </button>

          <button
            type="button"
            id="btn-race-restart"
            class="wood-peg-btn"
            aria-label="Restart"
            title="Restart"
          >
            ${renderPixelIconSvg('restart', 26)}
          </button>

          <button
            type="button"
            id="btn-race-menu"
            class="wood-peg-btn"
            aria-label="Menu"
            title="Menu"
          >
            ${renderPixelIconSvg('back', 26)}
          </button>
        </div>
      </div>

      <div id="race-results-host"></div>
    `;

    this.pinButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-pig]'));
    this.rosterTags = Array.from(this.root.querySelectorAll<HTMLElement>('[data-roster-pig]'));
    this.soundBtn = this.root.querySelector<HTMLButtonElement>('#btn-race-sound');
    this.camBadgeEl = this.root.querySelector<HTMLElement>('#cam-mode-pip');
    this.resultsHost = this.root.querySelector<HTMLElement>('#race-results-host');

    // Bind control listeners once (zero DOM re-binding churn!)
    for (const pin of this.pinButtons) {
      pin.addEventListener('click', () => {
        const idx = Number(pin.dataset.pig) as 0 | 1 | 2 | 3;
        foleyAudio.playPegClick();
        const nextMode: CameraFocusMode = this.currentCameraMode === idx ? 'pack' : idx;
        this.callbacks.onFocusCamera(nextMode);
      });
    }

    this.soundBtn?.addEventListener('click', () => {
      const nowMuted = foleyAudio.toggleMute();
      this.syncSoundButton(nowMuted);
    });

    this.root.querySelector('#btn-race-cam')?.addEventListener('click', () => {
      foleyAudio.playPegClick();
      this.callbacks.onCycleCamera();
    });

    this.root.querySelector('#btn-race-restart')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onRestartSameSeed();
    });

    this.root.querySelector('#btn-race-menu')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    });
  }

  private syncSoundButton(muted: boolean): void {
    if (!this.soundBtn) return;
    this.soundBtn.classList.toggle('is-muted', muted);
    this.soundBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.soundBtn.setAttribute('aria-label', muted ? 'Sound Off' : 'Sound On');
    this.soundBtn.setAttribute('title', muted ? 'Sound Off' : 'Sound On');
    this.soundBtn.innerHTML = renderPixelIconSvg(muted ? 'sound-off' : 'sound-on', 26);
  }

  public update(snapshot: RaceHudSnapshot): void {
    this.currentCameraMode = snapshot.cameraMode;

    // 1) Slide each color-coded pig pin smoothly along the wooden rail
    for (let i = 0; i < snapshot.pigs.length; i++) {
      const pig = snapshot.pigs[i]!;
      const btn = this.pinButtons[i];
      if (!btn) continue;
      const pct = Math.max(0, Math.min(100, pig.progress * 100));
      btn.style.left = `${pct.toFixed(2)}%`;
      btn.classList.toggle('is-focused', snapshot.cameraMode === i);
      btn.style.zIndex = snapshot.cameraMode === i ? '12' : String(4 + Math.round(pig.progress * 4));
    }

    // 2) Highlight focused pig in roster strip & camera peg pip
    for (let i = 0; i < this.rosterTags.length; i++) {
      this.rosterTags[i]!.classList.toggle('is-focused', snapshot.cameraMode === i);
    }
    if (this.camBadgeEl) {
      if (snapshot.cameraMode === 'pack') {
        this.camBadgeEl.style.backgroundColor = PALETTE.creamLight;
      } else {
        const spec = PIG_ARCHETYPES[snapshot.cameraMode]!;
        this.camBadgeEl.style.backgroundColor = spec.accentLightHex;
      }
    }

    // 3) Render Finish Results Board cleanly once the race concludes
    if (snapshot.phase === 'finished' && !this.resultsRendered && snapshot.results.length > 0) {
      this.resultsRendered = true;
      this.renderResultsBoard(snapshot.results);
    }
  }

  private renderResultsBoard(results: readonly RaceResultEntry[]): void {
    if (!this.resultsHost) return;

    const rowsHtml = results
      .map((entry, idx) => {
        const spec = PIG_ARCHETYPES[entry.pigIndex]!;
        const icon = ARCHETYPE_ICON[entry.archetypeId];
        const ord = ORDINALS[idx] ?? `${idx + 1}TH`;
        const isWinner = idx === 0;
        const timeStr = `${entry.finishTimeSec.toFixed(1)}S`;

        return `
          <div class="result-row${isWinner ? ' is-winner' : ''}">
            <span class="result-place">
              ${renderPixelTextSvg(ord, {
                fill: isWinner ? PALETTE.bootYellowLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="sr-only">${ord}</span>
            </span>

            <span class="result-pig-icon" style="background-color: ${spec.accentHex};" aria-hidden="true">
              ${renderPixelIconSvg(icon, 24)}
            </span>

            <span class="result-tag">
              ${renderPixelTextSvg(entry.tag, {
                fill: isWinner || entry.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="sr-only">${entry.tag}</span>
            </span>

            <span class="result-time">
              ${renderPixelTextSvg(timeStr, {
                fill: isWinner ? PALETTE.bootYellowLight : PALETTE.creamLight,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="sr-only">${timeStr}</span>
            </span>
          </div>
        `;
      })
      .join('');

    this.resultsHost.innerHTML = `
      <div class="wood-overlay wood-overlay--results" id="results-overlay" role="dialog" aria-modal="true" aria-label="Race Results">
        <div class="wood-board wood-board--results">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="results-header">
            ${renderPixelIconSvg('flag', 26)}
            <h1 class="results-title">
              ${renderPixelTextSvg('FINISH', { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 2 })}
              <span class="sr-only">FINISH</span>
            </h1>
            ${renderPixelIconSvg('flag', 26)}
          </div>

          <div class="results-list">
            ${rowsHtml}
          </div>

          <div class="results-actions">
            <button type="button" id="btn-results-again" class="plank-btn plank-btn--result" aria-label="Again">
              ${renderWoodenPlankSvg('AGAIN', 'play', true)}
              <span class="sr-only">AGAIN</span>
            </button>
            <button type="button" id="btn-results-menu" class="plank-btn plank-btn--result" aria-label="Menu">
              ${renderWoodenPlankSvg('MENU', 'rect', false)}
              <span class="sr-only">MENU</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.resultsHost.querySelector('#btn-results-again')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onNewSeedRace();
    });
    this.resultsHost.querySelector('#btn-results-menu')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    });
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.innerHTML = '';
  }
}
