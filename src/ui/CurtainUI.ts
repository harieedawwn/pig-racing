import { foleyAudio } from '../audio/foley';
import type { CupRacerState } from '../game/matchState';
import { PALETTE } from '../palette';
import { renderBarnIconSvg } from './barnIcons';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  type PixelIconName,
} from './pixelSvg';

const SLOT_PIG_ICONS: readonly PixelIconName[] = [
  'pig-trotter',
  'pig-rocket',
  'pig-hopper',
  'pig-roller',
];

export interface CurtainUICallbacks {
  readonly onOpen: () => void;
}

/**
 * CURTAIN — Pass-and-Play Blinder Screen (2P–4P only; skipped in 1P).
 * Completely conceals previous choices behind weathered red barn doors and requires
 * a deliberate HOLD (450ms) or 2-step TAP latch to prevent accidental peeks on handoff.
 */
export class CurtainUI {
  private readonly root: HTMLElement;
  private readonly racer: CupRacerState;
  private readonly callbacks: CurtainUICallbacks;

  private armed = false;
  private holding = false;
  private holdStartMs = 0;
  private rafId: number | null = null;
  private lastNotch = 0;
  private opened = false;

  constructor(root: HTMLElement, racer: CupRacerState, callbacks: CurtainUICallbacks) {
    this.root = root;
    this.racer = racer;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    const pigIcon = SLOT_PIG_ICONS[this.racer.slotIndex] ?? 'pig';
    const latchText = this.armed ? 'OPEN' : 'HOLD / TAP';

    this.root.innerHTML = `
      <div class="curtain-barn-doors" id="curtain-screen" role="dialog" aria-modal="true" aria-label="Pass to ${this.racer.name}">
        <div class="barn-door barn-door--left" aria-hidden="true"></div>
        <div class="barn-door barn-door--right" aria-hidden="true"></div>

        <div class="wood-board wood-board--curtain-blinder">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="curtain-emblem-row">
            <span class="curtain-emblem" style="background-color: ${this.racer.accentHex};" aria-hidden="true">
              ${renderPixelIconSvg(pigIcon, 42)}
            </span>
          </div>

          <div class="curtain-pass-label">
            ${renderPixelTextSvg('PASS TO', { fill: PALETTE.creamMid, scale: 2, letterSpacing: 2 })}
          </div>

          <h1 class="curtain-player-name">
            ${renderPixelTextSvg(this.racer.name, { fill: PALETTE.bootYellowLight, scale: 3, letterSpacing: 2 })}
            <span class="sr-only">PASS TO ${this.racer.name}</span>
          </h1>

          <div class="latch-meter" id="curtain-latch-meter" aria-hidden="true">
            ${[1, 2, 3, 4, 5]
              .map(
                (n) =>
                  `<span class="latch-notch${this.armed && n <= 2 ? ' is-lit' : ''}" data-notch="${n}"></span>`,
              )
              .join('')}
          </div>

          <button
            type="button"
            id="btn-curtain-latch"
            class="wood-latch-btn${this.armed ? ' is-armed' : ''}"
            aria-label="${this.armed ? 'Tap to Open Barn' : 'Hold or Tap to Open Barn'}"
          >
            ${renderBarnIconSvg('lock', 24)}
            ${renderPixelTextSvg(latchText, {
              fill: this.armed ? PALETTE.bootYellowLight : PALETTE.creamLight,
              scale: 2,
              letterSpacing: 2,
            })}
            <span class="sr-only">${latchText}</span>
          </button>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    const btn = this.root.querySelector<HTMLButtonElement>('#btn-curtain-latch');
    if (!btn) return;

    const HOLD_DURATION_MS = 440;

    const updateNotches = (count: number): void => {
      const notches = this.root.querySelectorAll<HTMLElement>('.latch-notch');
      notches.forEach((el) => {
        const n = Number(el.dataset.notch);
        el.classList.toggle('is-lit', n <= count);
      });
    };

    const tickHold = (): void => {
      if (!this.holding || this.opened) return;
      const elapsed = performance.now() - this.holdStartMs;
      const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
      const notch = Math.max(1, Math.min(5, Math.ceil(progress * 5)));
      if (notch !== this.lastNotch) {
        this.lastNotch = notch;
        foleyAudio.playRatchetTick(notch);
        updateNotches(notch);
      }
      if (progress >= 1) {
        this.unlockDoors();
        return;
      }
      this.rafId = requestAnimationFrame(tickHold);
    };

    const startHold = (e: PointerEvent): void => {
      if (this.opened) return;
      e.preventDefault();
      if (this.armed) {
        // Deliberate 2nd tap opens immediately!
        this.unlockDoors();
        return;
      }
      this.holding = true;
      this.holdStartMs = performance.now();
      this.lastNotch = 1;
      foleyAudio.playRatchetTick(1);
      updateNotches(1);
      this.rafId = requestAnimationFrame(tickHold);
    };

    const endHold = (): void => {
      if (!this.holding || this.opened) return;
      const elapsed = performance.now() - this.holdStartMs;
      this.holding = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (elapsed >= HOLD_DURATION_MS) {
        this.unlockDoors();
      } else {
        // Short first tap arms the wooden latch (deliberate 2-step tap protection against accidental handoff peeks)
        this.armed = true;
        foleyAudio.playWoodKnock(2);
        this.render();
      }
    };

    btn.addEventListener('pointerdown', startHold);
    btn.addEventListener('pointerup', endHold);
    btn.addEventListener('pointercancel', endHold);
    btn.addEventListener('pointerleave', () => {
      if (this.holding && !this.opened) {
        this.holding = false;
        if (this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        updateNotches(this.armed ? 2 : 0);
      }
    });

    // Keyboard accessibility (Enter/Space unlocks cleanly after arming or pressing twice)
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (this.armed) {
          this.unlockDoors();
        } else {
          this.armed = true;
          foleyAudio.playWoodKnock(2);
          this.render();
        }
      }
    });
  }

  private unlockDoors(): void {
    if (this.opened) return;
    this.opened = true;
    this.holding = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    foleyAudio.playLatchOpen();
    this.callbacks.onOpen();
  }

  public destroy(): void {
    this.holding = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.root.innerHTML = '';
  }
}
