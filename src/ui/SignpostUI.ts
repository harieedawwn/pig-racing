import { foleyAudio, type VolumeStep } from '../audio/foley';
import type { GameSettings, HeatCountOption } from '../game/matchState';
import { PALETTE } from '../palette';
import { fullscreenController } from './fullscreen';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  renderWoodenPlankSvg,
  type PlankVariant,
} from './pixelSvg';

export type PlayerCount = 1 | 2 | 3 | 4;

interface PlayerOption {
  count: PlayerCount;
  label: string;
  variant: PlankVariant;
}

const PLAYER_OPTIONS: readonly PlayerOption[] = [
  { count: 1, label: '1P', variant: 'left' },
  { count: 2, label: '2P', variant: 'rect' },
  { count: 3, label: '3P', variant: 'left' },
  { count: 4, label: '4P', variant: 'right' },
];

const HEAT_CYCLE: readonly HeatCountOption[] = [1, 3, 5];
const VOLUME_STEPS: readonly VolumeStep[] = [1, 2, 3, 4];

export interface SignpostUICallbacks {
  readonly onPlay: (playerCount: PlayerCount) => void;
  readonly onUpdateSettings: (next: GameSettings) => void;
  readonly onResetAll: () => GameSettings;
  readonly onSettingsOpenChange?: (open: boolean) => void;
}

/**
 * Diegetic Wooden Signpost UI overlay for Swine Speedway (Title Screen + Expanded Settings Modal).
 * - Unmistakably highlighted active 1P-4P plank
 * - Tactile 4-step wooden VOL bar (25%-100%, persisted) right beside SOUND ON/OFF
 * - FULLSCREEN: ON / OFF toggle (persisted + 'F' shortcut on PC)
 * - COOLDOWN: ON / OFF toggle for multi-heat cups
 * - 2-tap inline SURE? confirmation (3s) on destructive RESET
 */
export class SignpostUI {
  private root: HTMLElement;
  private callbacks: SignpostUICallbacks;
  private playerCount: PlayerCount;
  private settings: GameSettings;
  private settingsOpen = false;
  private resetConfirming = false;
  private resetConfirmTimer: number | null = null;
  private backToastVisible = false;
  private backToastTimer: number | null = null;
  private unsubFullscreen: (() => void) | null = null;

  constructor(
    root: HTMLElement,
    callbacks: SignpostUICallbacks,
    initialPlayerCount: PlayerCount,
    initialSettings: GameSettings,
  ) {
    this.root = root;
    this.callbacks = callbacks;
    this.playerCount = initialPlayerCount;
    this.settings = { ...initialSettings };
    this.unsubFullscreen = fullscreenController.onPreferenceChange(() => {
      if (this.settingsOpen) this.render();
    });
    this.render();
    window.addEventListener('keydown', this.onKeyDown);
  }

  public isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  public closeSettings(silent = false): boolean {
    if (!this.settingsOpen) return false;
    if (!silent) foleyAudio.playPegClick();
    this.clearResetConfirm();
    this.settingsOpen = false;
    this.render();
    return true;
  }

  public showBackExitToast(): void {
    this.backToastVisible = true;
    if (this.backToastTimer !== null) {
      window.clearTimeout(this.backToastTimer);
    }
    this.backToastTimer = window.setTimeout(() => {
      this.backToastVisible = false;
      this.backToastTimer = null;
      this.render();
    }, 2000);
    this.render();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.settingsOpen) {
      this.closeSettings();
      this.callbacks.onSettingsOpenChange?.(false);
    }
  };

  private clearResetConfirm(): void {
    this.resetConfirming = false;
    if (this.resetConfirmTimer !== null) {
      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = null;
    }
  }

  private selectPlayers(count: PlayerCount): void {
    this.playerCount = count;
    foleyAudio.playWoodKnock(count - 1);
    this.render();
  }

  private launchFlow(): void {
    foleyAudio.playBoardThud();
    this.clearResetConfirm();
    this.settingsOpen = false;
    this.callbacks.onPlay(this.playerCount);
  }

  private toggleSound(): void {
    foleyAudio.toggleMute();
    this.render();
  }

  private selectVolume(step: VolumeStep): void {
    if (foleyAudio.isMuted()) {
      foleyAudio.setMuted(false);
    }
    foleyAudio.setVolumeStep(step);
    foleyAudio.playRatchetTick(step);
    this.render();
  }

  private toggleFullscreen(): void {
    foleyAudio.playPegClick();
    fullscreenController.togglePreference();
    this.render();
  }

  private toggleSettings(): void {
    foleyAudio.playPegClick();
    this.clearResetConfirm();
    this.settingsOpen = !this.settingsOpen;
    this.callbacks.onSettingsOpenChange?.(this.settingsOpen);
    this.render();
  }

  private cycleHeats(): void {
    const idx = HEAT_CYCLE.indexOf(this.settings.heatsTotal);
    const next = HEAT_CYCLE[(idx + 1) % HEAT_CYCLE.length]!;
    this.settings = { ...this.settings, heatsTotal: next };
    foleyAudio.playRatchetTick(next === 1 ? 1 : next === 3 ? 3 : 5);
    this.callbacks.onUpdateSettings(this.settings);
    this.render();
  }

  private toggleFillBots(): void {
    this.settings = { ...this.settings, fillBots: !this.settings.fillBots };
    foleyAudio.playPegClick();
    this.callbacks.onUpdateSettings(this.settings);
    this.render();
  }

  private toggleChaos(): void {
    const next =
      this.settings.chaosMode === 'normal'
        ? 'wild'
        : this.settings.chaosMode === 'wild'
          ? 'hyper'
          : 'normal';
    this.settings = {
      ...this.settings,
      chaosMode: next,
    };
    foleyAudio.playWoodKnock(next === 'hyper' ? 4 : next === 'wild' ? 2 : 0);
    this.callbacks.onUpdateSettings(this.settings);
    this.render();
  }

  private toggleCooldown(): void {
    this.settings = {
      ...this.settings,
      cooldownEnabled: !this.settings.cooldownEnabled,
    };
    foleyAudio.playPegClick();
    this.callbacks.onUpdateSettings(this.settings);
    this.render();
  }

  private handleResetClick(): void {
    if (!this.resetConfirming) {
      this.resetConfirming = true;
      foleyAudio.playWoodKnock(2);
      this.resetConfirmTimer = window.setTimeout(() => {
        this.resetConfirming = false;
        this.resetConfirmTimer = null;
        if (this.settingsOpen) this.render();
      }, 3000);
      this.render();
      return;
    }

    this.clearResetConfirm();
    this.playerCount = 2;
    foleyAudio.setMuted(false);
    foleyAudio.setVolumeStep(4);
    fullscreenController.setAutoEnabled(true);
    this.settings = { ...this.callbacks.onResetAll() };
    foleyAudio.playBoardThud();
    this.render();
  }

  private render(): void {
    const muted = foleyAudio.isMuted();
    const volStep = foleyAudio.getVolumeStep();
    const fullscreenOn = fullscreenController.isAutoEnabled();
    const { heatsTotal, fillBots, chaosMode, cooldownEnabled } = this.settings;

    const playerButtonsHtml = PLAYER_OPTIONS.map((opt) => {
      const selected = this.playerCount === opt.count;
      return `
        <button
          type="button"
          id="btn-players-${opt.count}"
          class="plank-btn plank-btn--player plank-btn--${opt.variant}${selected ? ' is-selected' : ''}"
          data-players="${opt.count}"
          aria-pressed="${selected ? 'true' : 'false'}"
          aria-label="${opt.count} ${opt.count === 1 ? 'Player' : 'Players'}"
        >
          ${renderWoodenPlankSvg(opt.label, opt.variant, selected)}
          <span class="sr-only">${opt.label}</span>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <header class="corner-pegs" aria-label="Controls">
        <button
          type="button"
          id="btn-sound"
          class="wood-peg-btn${muted ? ' is-muted' : ''}"
          aria-pressed="${muted ? 'true' : 'false'}"
          aria-label="${muted ? 'Sound Off' : 'Sound On'}"
          title="${muted ? 'Sound Off' : 'Sound On'}"
        >
          ${renderPixelIconSvg(muted ? 'sound-off' : 'sound-on', 28)}
        </button>
        <button
          type="button"
          id="btn-settings"
          class="wood-peg-btn${this.settingsOpen ? ' is-active' : ''}"
          aria-expanded="${this.settingsOpen ? 'true' : 'false'}"
          aria-label="Settings"
          title="Settings"
        >
          ${renderPixelIconSvg('settings', 28)}
        </button>
      </header>

      <nav class="signpost-zone" aria-label="Player Count and Play">
        <div class="signpost-frame">
          <div class="signpost-post signpost-post--main" aria-hidden="true"></div>
          <div class="signpost-post signpost-post--left" aria-hidden="true"></div>
          <div class="signpost-post signpost-post--right" aria-hidden="true"></div>

          <div class="signpost-players" role="group" aria-label="Players">
            ${playerButtonsHtml}
          </div>

          <div class="signpost-play-row">
            <button
              type="button"
              id="btn-play"
              class="plank-btn plank-btn--play"
              aria-label="Play"
            >
              ${renderWoodenPlankSvg('PLAY', 'play', true)}
              <span class="sr-only">PLAY</span>
            </button>
          </div>
        </div>
      </nav>

      ${
        this.settingsOpen
          ? `
        <div class="wood-overlay" id="settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
          <div class="wood-board wood-board--settings">
            <span class="nail nail--tl" aria-hidden="true"></span>
            <span class="nail nail--tr" aria-hidden="true"></span>
            <span class="nail nail--bl" aria-hidden="true"></span>
            <span class="nail nail--br" aria-hidden="true"></span>

            <div class="board-header">
              <h2 class="board-title">
                ${renderPixelTextSvg('SETTINGS', { fill: PALETTE.creamLight, scale: 2, letterSpacing: 2 })}
                <span class="sr-only">SETTINGS</span>
              </h2>
              <button type="button" id="btn-settings-close" class="wood-peg-btn wood-peg-btn--sm" aria-label="Close">
                ${renderPixelIconSvg('close', 24)}
              </button>
            </div>

            <div class="settings-rows settings-rows--grid">
              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('SOUND', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">SOUND</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-sound"
                  class="wood-chip-btn${muted ? ' is-off' : ' is-on'}"
                  aria-pressed="${!muted ? 'true' : 'false'}"
                >
                  ${renderPixelTextSvg(muted ? 'OFF' : 'ON', {
                    fill: muted ? PALETTE.creamDark : PALETTE.creamLight,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${muted ? 'OFF' : 'ON'}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('FULLSCREEN', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">FULLSCREEN</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-fullscreen"
                  class="wood-chip-btn${fullscreenOn ? ' is-on' : ' is-off'}"
                  aria-pressed="${fullscreenOn ? 'true' : 'false'}"
                >
                  ${renderPixelTextSvg(fullscreenOn ? 'ON' : 'OFF', {
                    fill: fullscreenOn ? PALETTE.creamLight : PALETTE.creamDark,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${fullscreenOn ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div class="settings-row settings-row--vol">
                <span class="settings-label">
                  ${renderPixelTextSvg('VOL', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">VOL ${volStep * 25}%</span>
                </span>
                <div class="vol-steps" role="group" aria-label="Volume">
                  ${VOLUME_STEPS.map((step) => {
                    const pct = step * 25;
                    const filled = !muted && volStep >= step;
                    const current = !muted && volStep === step;
                    return `
                      <button
                        type="button"
                        id="btn-vol-${step}"
                        class="vol-step-btn${filled ? ' is-filled' : ''}${current ? ' is-current' : ''}"
                        data-vol="${step}"
                        aria-pressed="${current ? 'true' : 'false'}"
                        aria-label="Volume ${pct}%"
                      >
                        <span class="vol-peg-bar vol-peg-bar--${step}" aria-hidden="true"></span>
                        ${renderPixelTextSvg(`${pct}%`, {
                          fill: filled ? PALETTE.creamLight : PALETTE.creamDark,
                          scale: 1,
                          letterSpacing: 1,
                        })}
                        <span class="sr-only">${pct}%</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('HEATS', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">HEATS</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-heats"
                  class="wood-chip-btn wood-chip-btn--amber"
                  aria-label="Heats ${heatsTotal}"
                >
                  ${renderPixelTextSvg(String(heatsTotal), {
                    fill: PALETTE.creamLight,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${heatsTotal}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('BOTS', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">BOTS</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-bots"
                  class="wood-chip-btn${fillBots ? ' is-on' : ' is-off'}"
                  aria-pressed="${fillBots ? 'true' : 'false'}"
                >
                  ${renderPixelTextSvg(fillBots ? 'FILL 4' : 'OFF', {
                    fill: fillBots ? PALETTE.creamLight : PALETTE.creamDark,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${fillBots ? 'FILL 4' : 'OFF'}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('CHAOS', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">CHAOS</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-chaos"
                  class="wood-chip-btn${chaosMode === 'hyper' ? ' wood-chip-btn--danger is-confirming' : chaosMode === 'wild' ? ' wood-chip-btn--danger' : ' wood-chip-btn--amber'}"
                >
                  ${renderPixelTextSvg(
                    chaosMode === 'hyper' ? 'HYPER' : chaosMode === 'wild' ? 'WILD' : 'NORMAL',
                    {
                      fill: chaosMode === 'hyper' ? PALETTE.bootYellowLight : PALETTE.creamLight,
                      scale: 2,
                      letterSpacing: 1,
                    },
                  )}
                  <span class="sr-only">${chaosMode.toUpperCase()}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('COOLDOWN', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">COOLDOWN</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-cooldown"
                  class="wood-chip-btn${cooldownEnabled ? ' is-on' : ' is-off'}"
                  aria-pressed="${cooldownEnabled ? 'true' : 'false'}"
                >
                  ${renderPixelTextSvg(cooldownEnabled ? 'ON' : 'OFF', {
                    fill: cooldownEnabled ? PALETTE.creamLight : PALETTE.creamDark,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${cooldownEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div class="settings-row settings-row--reset">
                <span class="settings-label">
                  ${renderPixelTextSvg('RESET', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 1 })}
                  <span class="sr-only">RESET</span>
                </span>
                <button
                  type="button"
                  id="btn-settings-reset"
                  class="wood-chip-btn wood-chip-btn--danger${this.resetConfirming ? ' is-confirming' : ''}"
                  aria-label="${this.resetConfirming ? 'Confirm Reset' : 'Reset'}"
                >
                  ${renderPixelTextSvg(this.resetConfirming ? 'SURE?' : 'RESET', {
                    fill: this.resetConfirming ? PALETTE.bootYellowLight : PALETTE.creamLight,
                    scale: 2,
                    letterSpacing: 1,
                  })}
                  <span class="sr-only">${this.resetConfirming ? 'SURE?' : 'RESET'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `
          : ''
      }

      ${
        this.backToastVisible
          ? `
        <div class="back-exit-toast" id="back-exit-toast" role="status" aria-live="polite">
          ${renderPixelTextSvg('BACK AGAIN', { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 1 })}
        </div>
      `
          : ''
      }
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector('#btn-sound')?.addEventListener('click', () => this.toggleSound());
    this.root.querySelector('#btn-settings')?.addEventListener('click', () => this.toggleSettings());
    this.root.querySelector('#btn-play')?.addEventListener('click', () => this.launchFlow());

    this.root.querySelectorAll<HTMLButtonElement>('[data-players]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.players) as PlayerCount;
        if (val >= 1 && val <= 4) {
          this.selectPlayers(val);
        }
      });
    });

    this.root.querySelector('#btn-settings-close')?.addEventListener('click', () => this.toggleSettings());
    this.root.querySelector('#btn-settings-sound')?.addEventListener('click', () => this.toggleSound());
    this.root.querySelector('#btn-settings-fullscreen')?.addEventListener('click', () => this.toggleFullscreen());
    this.root.querySelectorAll<HTMLButtonElement>('[data-vol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = Number(btn.dataset.vol) as VolumeStep;
        if (step === 1 || step === 2 || step === 3 || step === 4) {
          this.selectVolume(step);
        }
      });
    });
    this.root.querySelector('#btn-settings-heats')?.addEventListener('click', () => this.cycleHeats());
    this.root.querySelector('#btn-settings-bots')?.addEventListener('click', () => this.toggleFillBots());
    this.root.querySelector('#btn-settings-chaos')?.addEventListener('click', () => this.toggleChaos());
    this.root.querySelector('#btn-settings-cooldown')?.addEventListener('click', () => this.toggleCooldown());
    this.root.querySelector('#btn-settings-reset')?.addEventListener('click', () => this.handleResetClick());

    this.root.querySelector('#settings-overlay')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.toggleSettings();
      }
    });
  }

  public destroy(): void {
    this.clearResetConfirm();
    if (this.backToastTimer !== null) {
      window.clearTimeout(this.backToastTimer);
      this.backToastTimer = null;
    }
    this.unsubFullscreen?.();
    this.unsubFullscreen = null;
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.innerHTML = '';
  }
}
