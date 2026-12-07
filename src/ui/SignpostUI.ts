import { foleyAudio } from '../audio/foley';
import { PALETTE } from '../palette';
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

export interface SignpostUICallbacks {
  readonly onPlay: (playerCount: PlayerCount) => void;
}

/**
 * Diegetic Wooden Signpost UI overlay for Swine Speedway.
 * - Zero emojis, zero CSS gradients, zero SaaS cards.
 * - All interactive touch targets >= 48x48px with safe-area awareness.
 */
export class SignpostUI {
  private root: HTMLElement;
  private callbacks: SignpostUICallbacks;
  private playerCount: PlayerCount = 2;
  private settingsOpen = false;

  constructor(root: HTMLElement, callbacks: SignpostUICallbacks, initialPlayerCount: PlayerCount = 2) {
    this.root = root;
    this.callbacks = callbacks;
    this.playerCount = initialPlayerCount;
    this.render();
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.settingsOpen) {
      foleyAudio.playPegClick();
      this.settingsOpen = false;
      this.render();
    }
  };

  private selectPlayers(count: PlayerCount): void {
    this.playerCount = count;
    foleyAudio.playWoodKnock(count - 1);
    this.render();
  }

  private launchRace(): void {
    foleyAudio.playBoardThud();
    this.settingsOpen = false;
    this.callbacks.onPlay(this.playerCount);
  }

  private toggleSound(): void {
    foleyAudio.toggleMute();
    this.render();
  }

  private toggleSettings(): void {
    foleyAudio.playPegClick();
    this.settingsOpen = !this.settingsOpen;
    this.render();
  }

  private resetPreferences(): void {
    this.playerCount = 2;
    foleyAudio.setMuted(false);
    foleyAudio.playBoardThud();
    this.render();
  }

  private render(): void {
    const muted = foleyAudio.isMuted();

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

            <div class="settings-rows">
              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('SOUND', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 2 })}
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
                    letterSpacing: 2,
                  })}
                  <span class="sr-only">${muted ? 'OFF' : 'ON'}</span>
                </button>
              </div>

              <div class="settings-row">
                <span class="settings-label">
                  ${renderPixelTextSvg('RESET', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 2 })}
                  <span class="sr-only">RESET</span>
                </span>
                <button type="button" id="btn-settings-reset" class="wood-chip-btn wood-chip-btn--danger">
                  ${renderPixelTextSvg('RESET', { fill: PALETTE.creamLight, scale: 2, letterSpacing: 2 })}
                  <span class="sr-only">RESET</span>
                </button>
              </div>
            </div>
          </div>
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
    this.root.querySelector('#btn-play')?.addEventListener('click', () => this.launchRace());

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
    this.root.querySelector('#btn-settings-reset')?.addEventListener('click', () => this.resetPreferences());

    this.root.querySelector('#settings-overlay')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.toggleSettings();
      }
    });
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.innerHTML = '';
  }
}
