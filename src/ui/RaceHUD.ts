import { foleyAudio } from '../audio/foley';
import {
  computePodiumBadges,
  HEAT_POINTS_BY_PLACE,
  sortCupStandings,
  type CupRacerState,
} from '../game/matchState';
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

export interface RaceHUDCallbacks {
  readonly onFocusCamera: (mode: CameraFocusMode) => void;
  readonly onCycleCamera: () => void;
  readonly onToggleSpeed: () => 1 | 2;
  readonly onRebuildSolo: () => void;
  readonly onHeatCompleted: (results: readonly RaceResultEntry[]) => void;
  readonly onNextHeat: () => void;
  readonly onRematch: () => void;
  readonly onReturnMenu: () => void;
}

/**
 * Diegetic Rustic Wooden Race HUD, Heat Results Board, and Cup Podium (Milestone 4):
 * - Clickable top-left pig roster buttons lock camera onto that pig (re-click -> PACK)
 * - 1X / 2X fast-forward speed toggle peg
 * - REBUILD peg (1P only; hidden in 2P-4P to prevent cheating)
 * - 2-tap inline SURE? confirmation (3s) on mid-race MENU/EXIT
 * - Honest DNF • XX% display for unfinished pigs
 * - Cup Podium with explicit tie-breaker order, heat-by-heat rank strip, champ build icons, & stat badges
 */
export class RaceHUD {
  private readonly root: HTMLElement;
  private readonly roster: readonly CupRacerState[];
  private readonly heatIndex: number;
  private readonly heatsTotal: number;
  private readonly isSoloMode: boolean;
  private readonly callbacks: RaceHUDCallbacks;

  private pinButtons: HTMLButtonElement[] = [];
  private rosterButtons: HTMLButtonElement[] = [];
  private soundBtn: HTMLButtonElement | null = null;
  private speedBtn: HTMLButtonElement | null = null;
  private menuBtn: HTMLButtonElement | null = null;
  private camBadgeEl: HTMLElement | null = null;
  private resultsHost: HTMLElement | null = null;
  private currentCameraMode: CameraFocusMode = 'pack';
  private lastSpeedMult: 1 | 2 | null = null;
  private resultsRendered = false;
  private podiumShown = false;
  private menuConfirming = false;
  private menuConfirmUntil = 0;
  private menuConfirmTimer: number | null = null;

  constructor(
    root: HTMLElement,
    roster: readonly CupRacerState[],
    heatIndex: number,
    heatsTotal: number,
    isSoloMode: boolean,
    callbacks: RaceHUDCallbacks,
  ) {
    this.root = root;
    this.roster = roster;
    this.heatIndex = heatIndex;
    this.heatsTotal = heatsTotal;
    this.isSoloMode = isSoloMode;
    this.callbacks = callbacks;
    this.renderHud();
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'c' || e.key === 'C') {
      foleyAudio.playPegClick();
      this.callbacks.onCycleCamera();
    } else if (e.key === 'f' || e.key === 'F') {
      foleyAudio.playPegClick();
      const mult = this.callbacks.onToggleSpeed();
      this.syncSpeedButton(mult);
    } else if (e.key === 'm' || e.key === 'M') {
      const muted = foleyAudio.toggleMute();
      this.syncSoundButton(muted);
    } else if (e.key === 'Escape' && this.resultsRendered) {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
    }
  };

  private clearMenuConfirm(): void {
    this.menuConfirming = false;
    this.menuConfirmUntil = 0;
    if (this.menuConfirmTimer !== null) {
      window.clearTimeout(this.menuConfirmTimer);
      this.menuConfirmTimer = null;
    }
    this.syncMenuButton();
  }

  private renderHud(): void {
    const muted = foleyAudio.isMuted();

    const pinsHtml = this.roster
      .map((racer, idx) => {
        const icon = SLOT_PIG_ICONS[racer.slotIndex] ?? 'pig';
        return `
          <button
            type="button"
            class="rail-pin-btn"
            id="btn-pin-${idx}"
            data-pig="${idx}"
            style="left: 0%;"
            aria-label="Focus ${racer.name}"
            title="Focus ${racer.name}"
          >
            <span class="rail-pin-frame" style="background-color: ${racer.accentHex};">
              ${renderPixelIconSvg(icon, 20)}
            </span>
          </button>
        `;
      })
      .join('');

    const rosterHtml = this.roster
      .map(
        (racer, idx) => `
          <button
            type="button"
            class="roster-chip-btn${racer.isHuman ? ' is-human' : ''}"
            id="btn-roster-cam-${idx}"
            data-roster-pig="${idx}"
            aria-pressed="false"
            aria-label="Follow ${racer.name}"
            title="Follow ${racer.name}"
          >
            <span class="roster-swatch" style="background-color: ${racer.accentHex};"></span>
            ${renderPixelTextSvg(racer.name, {
              fill: racer.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
              scale: 1,
              letterSpacing: 1,
            })}
          </button>
        `,
      )
      .join('');

    const rebuildBtnHtml = this.isSoloMode
      ? `
        <button
          type="button"
          id="btn-race-rebuild"
          class="wood-peg-btn"
          aria-label="Rebuild"
          title="Rebuild"
        >
          ${renderBarnIconSvg('rebuild', 24)}
        </button>
      `
      : '';

    this.root.innerHTML = `
      <div class="race-hud-top" aria-label="Race HUD">
        <div class="race-rail-cluster">
          <div class="progress-rail" role="group" aria-label="Race Progress">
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

          <div class="roster-strip" role="group" aria-label="Camera Focus Roster">
            ${rosterHtml}
          </div>
        </div>

        <div class="race-pegs" role="toolbar" aria-label="Race Controls">
          <button
            type="button"
            id="btn-race-speed"
            class="wood-peg-btn wood-peg-btn--speed"
            aria-pressed="false"
            aria-label="Speed 1x"
            title="Toggle 2x Speed"
          >
            ${renderPixelTextSvg('1X', { fill: PALETTE.creamLight, scale: 2, letterSpacing: 1 })}
          </button>

          <button
            type="button"
            id="btn-race-sound"
            class="wood-peg-btn${muted ? ' is-muted' : ''}"
            aria-pressed="${muted ? 'true' : 'false'}"
            aria-label="${muted ? 'Sound Off' : 'Sound On'}"
            title="${muted ? 'Sound Off' : 'Sound On'}"
          >
            ${renderPixelIconSvg(muted ? 'sound-off' : 'sound-on', 24)}
          </button>

          <button
            type="button"
            id="btn-race-cam"
            class="wood-peg-btn wood-peg-btn--cam"
            aria-label="Camera Focus"
            title="Camera Focus"
          >
            ${renderPixelIconSvg('camera', 24)}
            <span class="cam-pip" id="cam-mode-pip" aria-hidden="true"></span>
          </button>

          ${rebuildBtnHtml}

          <button
            type="button"
            id="btn-race-menu"
            class="wood-peg-btn wood-peg-btn--exit"
            aria-label="Exit to Menu"
            title="Exit to Menu"
          >
            ${renderPixelIconSvg('back', 24)}
          </button>
        </div>
      </div>

      <div id="race-results-host"></div>
    `;

    this.pinButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-pig]'));
    this.rosterButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-roster-pig]'));
    this.soundBtn = this.root.querySelector<HTMLButtonElement>('#btn-race-sound');
    this.speedBtn = this.root.querySelector<HTMLButtonElement>('#btn-race-speed');
    this.menuBtn = this.root.querySelector<HTMLButtonElement>('#btn-race-menu');
    this.camBadgeEl = this.root.querySelector<HTMLElement>('#cam-mode-pip');
    this.resultsHost = this.root.querySelector<HTMLElement>('#race-results-host');

    const toggleFocusPig = (idx: 0 | 1 | 2 | 3): void => {
      foleyAudio.playPegClick();
      const nextMode: CameraFocusMode = this.currentCameraMode === idx ? 'pack' : idx;
      this.callbacks.onFocusCamera(nextMode);
    };

    for (const pin of this.pinButtons) {
      pin.addEventListener('click', () => {
        toggleFocusPig(Number(pin.dataset.pig) as 0 | 1 | 2 | 3);
      });
    }

    for (const chip of this.rosterButtons) {
      chip.addEventListener('click', () => {
        toggleFocusPig(Number(chip.dataset.rosterPig) as 0 | 1 | 2 | 3);
      });
    }

    this.speedBtn?.addEventListener('click', () => {
      foleyAudio.playPegClick();
      const mult = this.callbacks.onToggleSpeed();
      this.syncSpeedButton(mult);
    });

    this.soundBtn?.addEventListener('click', () => {
      const nowMuted = foleyAudio.toggleMute();
      this.syncSoundButton(nowMuted);
    });

    this.root.querySelector('#btn-race-cam')?.addEventListener('click', () => {
      foleyAudio.playPegClick();
      this.callbacks.onCycleCamera();
    });

    this.root.querySelector('#btn-race-rebuild')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onRebuildSolo();
    });

    this.menuBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.handleExitRequest();
    });
  }

  public isShowingResults(): boolean {
    return this.resultsRendered;
  }

  /**
   * Handles hardware Back button or Exit button press during a race.
   * Returns true if an inline SURE? confirmation was armed (stay in race),
   * or false if exit was confirmed and onReturnMenu() was invoked.
   */
  public triggerBackExit(): boolean {
    return this.handleExitRequest();
  }

  private handleExitRequest(): boolean {
    if (this.resultsRendered) {
      foleyAudio.playBoardThud();
      this.callbacks.onReturnMenu();
      return false;
    }
    const now = performance.now();
    if (!this.menuConfirming || now > this.menuConfirmUntil) {
      if (this.menuConfirmTimer !== null) {
        window.clearTimeout(this.menuConfirmTimer);
        this.menuConfirmTimer = null;
      }
      this.menuConfirming = true;
      this.menuConfirmUntil = now + 3500;
      foleyAudio.playWoodKnock(2);
      this.syncMenuButton();
      this.menuConfirmTimer = window.setTimeout(() => {
        this.clearMenuConfirm();
      }, 3500);
      return true;
    }
    this.clearMenuConfirm();
    foleyAudio.playBoardThud();
    this.callbacks.onReturnMenu();
    return false;
  }

  private syncSpeedButton(mult: 1 | 2): void {
    if (!this.speedBtn || this.lastSpeedMult === mult) return;
    this.lastSpeedMult = mult;
    const fast = mult === 2;
    this.speedBtn.classList.toggle('is-speed-2x', fast);
    this.speedBtn.setAttribute('aria-pressed', fast ? 'true' : 'false');
    this.speedBtn.setAttribute('aria-label', fast ? 'Speed 2x' : 'Speed 1x');
    this.speedBtn.innerHTML = renderPixelTextSvg(fast ? '2X' : '1X', {
      fill: fast ? PALETTE.bootYellowLight : PALETTE.creamLight,
      scale: 2,
      letterSpacing: 1,
    });
  }

  private syncMenuButton(): void {
    if (!this.menuBtn) return;
    this.menuBtn.classList.toggle('is-confirming', this.menuConfirming);
    this.menuBtn.setAttribute('aria-label', this.menuConfirming ? 'Confirm Exit' : 'Exit to Menu');
    this.menuBtn.innerHTML = this.menuConfirming
      ? renderPixelTextSvg('SURE?', { fill: PALETTE.bootYellowLight, scale: 1, letterSpacing: 1 })
      : renderPixelIconSvg('back', 24);
  }

  private syncSoundButton(muted: boolean): void {
    if (!this.soundBtn) return;
    this.soundBtn.classList.toggle('is-muted', muted);
    this.soundBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.soundBtn.setAttribute('aria-label', muted ? 'Sound Off' : 'Sound On');
    this.soundBtn.setAttribute('title', muted ? 'Sound Off' : 'Sound On');
    this.soundBtn.innerHTML = renderPixelIconSvg(muted ? 'sound-off' : 'sound-on', 24);
  }

  public update(snapshot: RaceHudSnapshot): void {
    this.currentCameraMode = snapshot.cameraMode;
    this.syncSpeedButton(snapshot.speedMultiplier);

    for (let i = 0; i < snapshot.pigs.length; i++) {
      const pig = snapshot.pigs[i]!;
      const btn = this.pinButtons[i];
      if (!btn) continue;
      const pct = Math.max(0, Math.min(100, pig.progress * 100));
      btn.style.left = `${pct.toFixed(2)}%`;
      btn.classList.toggle('is-focused', snapshot.cameraMode === i);
      btn.style.zIndex = snapshot.cameraMode === i ? '12' : String(4 + Math.round(pig.progress * 4));
    }

    for (let i = 0; i < this.rosterButtons.length; i++) {
      const focused = snapshot.cameraMode === i;
      this.rosterButtons[i]!.classList.toggle('is-focused', focused);
      this.rosterButtons[i]!.setAttribute('aria-pressed', focused ? 'true' : 'false');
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
      this.clearMenuConfirm();
      this.callbacks.onHeatCompleted(snapshot.results);
      this.renderHeatResultsBoard(snapshot.results);
    }
  }

  private renderHeatResultsBoard(results: readonly RaceResultEntry[]): void {
    if (!this.resultsHost) return;
    foleyAudio.playCelebrationClappers();
    const isFinalHeat = this.heatIndex >= this.heatsTotal;

    const rowsHtml = results
      .map((entry, idx) => {
        const racer = this.roster.find((r) => r.slotIndex === entry.slotIndex);
        const icon = SLOT_PIG_ICONS[entry.slotIndex] ?? 'pig';
        const ord = ORDINALS[idx] ?? `${idx + 1}TH`;
        const isWinner = idx === 0;
        const earned = HEAT_POINTS_BY_PLACE[idx] ?? 1;
        const totalPts = racer?.points ?? earned;
        const isDnf = !entry.finishedNaturally || entry.finishTimeSec === null;
        const dnfPct = Math.max(0, Math.min(99, Math.floor(entry.progress * 100)));
        const timeStr = isDnf
          ? `DNF • ${dnfPct}%`
          : `${entry.finishTimeSec!.toFixed(1)}S`;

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

            <span class="result-time${isDnf ? ' is-dnf' : ''}">
              ${renderPixelTextSvg(timeStr, {
                fill: isDnf
                  ? PALETTE.barnRedLight
                  : isWinner
                    ? PALETTE.bootYellowLight
                    : PALETTE.creamLight,
                scale: 1,
                letterSpacing: 1,
              })}
              <span class="sr-only">${timeStr}</span>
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
    foleyAudio.playCelebrationClappers();

    const { ranked, hasPointTie } = sortCupStandings(this.roster);
    const badgesMap = computePodiumBadges(this.roster);
    const champ = ranked[0]!;

    const rowsHtml = ranked
      .map((racer, idx) => {
        const icon = SLOT_PIG_ICONS[racer.slotIndex] ?? 'pig';
        const ord = ORDINALS[idx] ?? `${idx + 1}TH`;
        const isChamp = idx === 0;
        const racerBadges = badgesMap.get(racer.slotIndex) ?? [];
        const heatStripHtml = racer.heatRanks
          .map(
            (rank) =>
              `<span class="podium-heat-pip${rank === 1 ? ' is-first' : ''}">${rank}</span>`,
          )
          .join('');
        const badgesHtml = racerBadges
          .map((b) => `<span class="podium-badge-chip">${b}</span>`)
          .join('');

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
            <div class="podium-identity-col">
              <div class="podium-name-line">
                ${renderPixelTextSvg(racer.name, {
                  fill: isChamp || racer.isHuman ? PALETTE.creamLight : PALETTE.creamMid,
                  scale: 2,
                  letterSpacing: 1,
                })}
                <span class="podium-heat-strip" title="Heat Ranks">${heatStripHtml}</span>
              </div>
              ${badgesHtml ? `<div class="podium-badges-row">${badgesHtml}</div>` : ''}
            </div>
            <div class="podium-score-col">
              ${renderPixelTextSvg(`${racer.points} PTS`, {
                fill: isChamp ? PALETTE.bootYellowLight : PALETTE.creamLight,
                scale: 2,
                letterSpacing: 1,
              })}
              <span class="podium-tie-detail">${racer.wins}W • ${racer.totalFinishTimeSec.toFixed(1)}S</span>
            </div>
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
            ${renderBarnIconSvg('trophy', 28)}
            <h1 class="results-title">
              ${renderPixelTextSvg(champ.name, { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 2 })}
              <span class="sr-only">${champ.name} WINS</span>
            </h1>
            <span class="podium-champ-gear" title="Winning Build">
              ${renderBarnIconSvg(getMoveIconId(champ.loadout.moveId), 18)}
              ${renderBarnIconSvg(getItemIconId(champ.loadout.itemId), 18)}
            </span>
            ${renderBarnIconSvg('trophy', 28)}
          </div>

          <div class="results-list">
            ${rowsHtml}
          </div>

          <div class="podium-tie-rule${hasPointTie ? ' is-active' : ''}">
            TIE-BREAK: 1. PTS &gt; 2. 1ST WINS &gt; 3. FAST TIME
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
    this.clearMenuConfirm();
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.innerHTML = '';
  }
}
