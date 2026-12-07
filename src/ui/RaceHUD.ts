import { foleyAudio } from '../audio/foley';
import { HEAT_POINTS_BY_PLACE, type CupRacerState } from '../game/matchState';
import { PALETTE } from '../palette';
import type { CameraFocusMode } from '../race/RaceCamera';
import type { RaceResultEntry } from '../race/RaceSimulation';
import type { RaceHudSnapshot } from '../scene/RaceScene';
import { getItemIconId, getMoveIconId, renderBarnIconSvg } from './barnIcons';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  renderWoodenPlankSvg,
  type PixelIconName,
} from './pixelSvg';

const SLOT_PIG_ICONS: readonly PixelIconName[] = [
  'pig-trotter',
  'pig-rocket',
  'pig-hopper',
  'pig-roller',
];

const ORDINALS = ['1ST', '2ND', '3RD', '4TH'] as const;

export interface RaceHudCallbacks {
  readonly onFocusCamera: (mode: CameraFocusMode) => void;
  readonly onCycleCamera: () => void;
  readonly onRestartSameSeed: () => void;
  readonly onHeatCompleted: (results: readonly RaceResultEntry[]) => void;
  readonly onNextHeat: () => void;
  readonly onRematch: () => void;
  readonly onReturnMenu: () => void;
}

/**
 * Minimal diegetic Race HUD + HEAT_RESULTS + CUP_PODIUM boards:
 * - Supports 2–4 custom-named racers with cumulative Cup points (4/3/2/1 per heat)
 * - Top wooden progress rail (Barn -> sliding pig pins -> Flag) + custom name roster chips
 * - Top-right 48x48px+ wooden peg controls (Sound, Camera, Restart, Menu)
 */
export class RaceHUD {
  private readonly root: HTMLElement;
  private readonly roster: readonly CupRacerState[];
  private readonly heatIndex: number;
  private readonly heatsTotal: number;
  private readonly callbacks: RaceHudCallbacks;

  private pinButtons: HTMLButtonElement[] = [];
  private rosterTags: HTMLElement[] = [];
  private soundBtn: HTMLButtonElement | null = null;
  private camBadgeEl: HTMLElement | null = null;
  private resultsHost: HTMLElement | null = null;

  private currentCameraMode: CameraFocusMode = 'pack';
  private resultsRendered = false;
  private podiumShown = false;

  constructor(
    root: HTMLElement,
    roster: readonly CupRacerState[],
    heatIndex: number,
    heatsTotal: number,
    callbacks: RaceHudCallbacks,
  ) {
    this.root = root;
    this.roster = roster;
    this.heatIndex = heatIndex;
    this.heatsTotal = heatsTotal;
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

    const pinsHtml = this.roster
      .map((racer, idx) => {
        const icon = SLOT_PIG_ICONS[racer.slotIndex] ?? 'pig';
        return `
          <button
            type="button"
            id="pin-pig-${idx}"
            class="rail-pin-btn"
            data-pig="${idx}"
            aria-label="Focus ${racer.name}"
            title="Focus ${racer.name}"
            style="left: 0%;"
          >
            <span class="rail-pin-frame" style="background-color: ${racer.accentHex};">
              ${renderPixelIconSvg(icon, 18)}
            </span>
          </button>
        `;
      })
      .join('');

    const rosterHtml = this.roster
      .map(
        (racer, idx) => `
          <span
            class="roster-chip${racer.isHuman ? ' is-human' : ''}"
            data-roster-pig="${idx}"
            aria-label="${racer.name}"
          >
            <span class="roster-swatch" style="background-color: ${racer.accentHex};"></span>
            ${renderPixelTextSvg(racer.name, {
              fill: racer.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
              scale: 1,
              letterSpacing: 1,
            })}
          </span>
        `,
      )
      .join('');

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

    for (let i = 0; i < snapshot.pigs.length; i++) {
      const pig = snapshot.pigs[i]!;
      const btn = this.pinButtons[i];
      if (!btn) continue;
      const pct = Math.max(0, Math.min(100, pig.progress * 100));
      btn.style.left = `${pct.toFixed(2)}%`;
      btn.classList.toggle('is-focused', snapshot.cameraMode === i);
      btn.style.zIndex = snapshot.cameraMode === i ? '12' : String(4 + Math.round(pig.progress * 4));
    }

    for (let i = 0; i < this.rosterTags.length; i++) {
      this.rosterTags[i]!.classList.toggle('is-focused', snapshot.cameraMode === i);
    }

    if (this.camBadgeEl) {
      if (snapshot.cameraMode === 'pack') {
        this.camBadgeEl.style.backgroundColor = PALETTE.creamLight;
      } else {
        const focused = this.roster[snapshot.cameraMode];
        this.camBadgeEl.style.backgroundColor = focused?.accentLightHex ?? PALETTE.creamLight;
      }
    }

    if (snapshot.phase === 'finished' && !this.resultsRendered && snapshot.results.length > 0) {
      this.resultsRendered = true;
      this.callbacks.onHeatCompleted(snapshot.results);
      this.renderHeatResultsBoard(snapshot.results);
    }
  }

  private renderHeatResultsBoard(results: readonly RaceResultEntry[]): void {
    if (!this.resultsHost) return;
    const isFinalHeat = this.heatIndex >= this.heatsTotal;

    const rowsHtml = results
      .map((entry, idx) => {
        const racer = this.roster.find((r) => r.slotIndex === entry.slotIndex);
        const icon = SLOT_PIG_ICONS[entry.slotIndex] ?? 'pig';
        const ord = ORDINALS[idx] ?? `${idx + 1}TH`;
        const isWinner = idx === 0;
        const earned = HEAT_POINTS_BY_PLACE[idx] ?? 1;
        const totalPts = racer?.points ?? earned;
        const timeStr = `${entry.finishTimeSec.toFixed(1)}S`;

        return `
          <div class="result-row result-row--cup${isWinner ? ' is-winner' : ''}">
            <span class="result-place">
              ${renderPixelTextSvg(ord, {
                fill: isWinner ? PALETTE.bootYellowLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="sr-only">${ord}</span>
            </span>

            <span class="result-pig-icon" style="background-color: ${entry.accentHex};" aria-hidden="true">
              ${renderPixelIconSvg(icon, 24)}
            </span>

            <span class="result-identity">
              ${renderPixelTextSvg(entry.name, {
                fill: isWinner || entry.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="result-gear-mini" aria-hidden="true">
                ${renderBarnIconSvg(getMoveIconId(entry.moveId), 14)}
                ${renderBarnIconSvg(getItemIconId(entry.itemId), 14)}
              </span>
            </span>

            <span class="result-time">
              ${renderPixelTextSvg(timeStr, {
                fill: isWinner ? PALETTE.bootYellowLight : PALETTE.creamLight,
                scale: 1,
                letterSpacing: 1,
              })}
            </span>

            <span class="result-pts-pill">
              ${renderPixelTextSvg(`+${earned}`, {
                fill: PALETTE.bootYellowLight,
                scale: 1,
                letterSpacing: 1,
              })}
              ${renderPixelTextSvg(`${totalPts}`, {
                fill: PALETTE.creamLight,
                scale: 2,
                letterSpacing: 1,
              })}
            </span>
          </div>
        `;
      })
      .join('');

    const primaryLabel = isFinalHeat ? 'PODIUM' : 'NEXT HEAT';

    this.resultsHost.innerHTML = `
      <div class="wood-overlay wood-overlay--results" id="results-overlay" role="dialog" aria-modal="true" aria-label="Heat Results">
        <div class="wood-board wood-board--results">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="results-header">
            ${renderPixelIconSvg('flag', 24)}
            <h1 class="results-title">
              ${renderPixelTextSvg(`HEAT ${this.heatIndex}/${this.heatsTotal}`, {
                fill: PALETTE.bootYellowLight,
                scale: 2,
                letterSpacing: 2,
              })}
              <span class="sr-only">HEAT ${this.heatIndex} OF ${this.heatsTotal}</span>
            </h1>
            ${renderPixelIconSvg('flag', 24)}
          </div>

          <div class="results-list">
            ${rowsHtml}
          </div>

          <div class="results-actions">
            <button type="button" id="btn-results-primary" class="plank-btn plank-btn--result" aria-label="${primaryLabel}">
              ${renderWoodenPlankSvg(primaryLabel, 'play', true)}
              <span class="sr-only">${primaryLabel}</span>
            </button>
            <button type="button" id="btn-results-menu" class="plank-btn plank-btn--result" aria-label="Menu">
              ${renderWoodenPlankSvg('MENU', 'rect', false)}
              <span class="sr-only">MENU</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.resultsHost.querySelector('#btn-results-primary')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      if (isFinalHeat) {
        this.renderCupPodium();
      } else {
        this.callbacks.onNextHeat();
      }
    });
    this.resultsHost.querySelector('#btn-results-menu')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    });
  }

  private renderCupPodium(): void {
    if (!this.resultsHost || this.podiumShown) return;
    this.podiumShown = true;

    const ranked = [...this.roster].sort((a, b) => b.points - a.points || a.slotIndex - b.slotIndex);
    const champ = ranked[0]!;

    const rowsHtml = ranked
      .map((racer, idx) => {
        const icon = SLOT_PIG_ICONS[racer.slotIndex] ?? 'pig';
        const ord = ORDINALS[idx] ?? `${idx + 1}TH`;
        const isChamp = idx === 0;
        return `
          <div class="result-row result-row--podium${isChamp ? ' is-winner' : ''}">
            <span class="result-place">
              ${renderPixelTextSvg(ord, {
                fill: isChamp ? PALETTE.bootYellowLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
            </span>
            <span class="result-pig-icon" style="background-color: ${racer.accentHex};" aria-hidden="true">
              ${renderPixelIconSvg(icon, 24)}
            </span>
            <span class="result-tag">
              ${renderPixelTextSvg(racer.name, {
                fill: isChamp || racer.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
                scale: 2,
                letterSpacing: 1,
              })}
            </span>
            <span class="result-time">
              ${renderPixelTextSvg(`${racer.points} PTS`, {
                fill: isChamp ? PALETTE.bootYellowLight : PALETTE.creamLight,
                scale: 2,
                letterSpacing: 1,
              })}
            </span>
          </div>
        `;
      })
      .join('');

    this.resultsHost.innerHTML = `
      <div class="wood-overlay wood-overlay--results" id="podium-overlay" role="dialog" aria-modal="true" aria-label="Cup Podium">
        <div class="wood-board wood-board--results wood-board--podium">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="results-header results-header--podium">
            ${renderBarnIconSvg('trophy', 30)}
            <h1 class="results-title">
              ${renderPixelTextSvg(champ.name, { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 2 })}
              <span class="sr-only">${champ.name} WINS</span>
            </h1>
            ${renderBarnIconSvg('trophy', 30)}
          </div>

          <div class="results-list">
            ${rowsHtml}
          </div>

          <div class="results-actions">
            <button type="button" id="btn-podium-rematch" class="plank-btn plank-btn--result" aria-label="Rematch">
              ${renderWoodenPlankSvg('REMATCH', 'play', true)}
              <span class="sr-only">REMATCH</span>
            </button>
            <button type="button" id="btn-podium-menu" class="plank-btn plank-btn--result" aria-label="Menu">
              ${renderWoodenPlankSvg('MENU', 'rect', false)}
              <span class="sr-only">MENU</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.resultsHost.querySelector('#btn-podium-rematch')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onRematch();
    });
    this.resultsHost.querySelector('#btn-podium-menu')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    });
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.innerHTML = '';
  }
}
