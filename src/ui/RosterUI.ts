import { foleyAudio } from '../audio/foley';
import {
  rollRandomFarmName,
  sanitizePigName,
  type CupRacerState,
} from '../game/matchState';
import { PALETTE } from '../palette';
import { getBotStyleIconId, renderBarnIconSvg } from './barnIcons';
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

export interface RosterUICallbacks {
  readonly onRenameHuman: (slotIndex: number, name: string) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
}

/**
 * ROSTER — Quick Player Setup wooden board:
 * - Human slots: tap wooden nameplate to type (max 8 uppercase chars) OR tap 16x16 Dice peg for instant farm names.
 * - Bot slots: display readable Bot Style icon + short label (BRUISER / FLYER / SLICK) so 1P players can counter-build.
 */
export class RosterUI {
  private readonly root: HTMLElement;
  private readonly roster: CupRacerState[];
  private readonly callbacks: RosterUICallbacks;

  constructor(root: HTMLElement, roster: CupRacerState[], callbacks: RosterUICallbacks) {
    this.root = root;
    this.roster = roster;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    const cardsHtml = this.roster
      .map((racer) => {
        const pigIcon = SLOT_PIG_ICONS[racer.slotIndex] ?? 'pig';

        if (racer.isHuman) {
          return `
            <div class="roster-card roster-card--human">
              <span class="roster-emblem" style="background-color: ${racer.accentHex};" aria-hidden="true">
                ${renderPixelIconSvg(pigIcon, 26)}
              </span>

              <span class="roster-slot-tag">
                ${renderPixelTextSvg(racer.tag, { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 1 })}
              </span>

              <input
                type="text"
                id="input-name-${racer.slotIndex}"
                class="wood-name-input"
                value="${racer.name}"
                maxlength="8"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                aria-label="Player ${racer.slotIndex + 1} Name"
                data-name-slot="${racer.slotIndex}"
              />

              <button
                type="button"
                id="btn-dice-${racer.slotIndex}"
                class="wood-peg-btn wood-peg-btn--dice"
                data-dice-slot="${racer.slotIndex}"
                aria-label="Roll Name for Player ${racer.slotIndex + 1}"
                title="Random Name"
              >
                ${renderBarnIconSvg('dice', 26)}
              </button>
            </div>
          `;
        }

        const style = racer.botStyle ?? 'bruiser';
        const styleLabel = style.toUpperCase();
        return `
          <div class="roster-card roster-card--bot">
            <span class="roster-emblem" style="background-color: ${racer.accentHex};" aria-hidden="true">
              ${renderPixelIconSvg(pigIcon, 26)}
            </span>

            <span class="roster-bot-name">
              ${renderPixelTextSvg(racer.name, { fill: PALETTE.creamLight, scale: 2, letterSpacing: 1 })}
            </span>

            <span class="bot-style-pill" aria-label="Bot Style ${styleLabel}">
              ${renderBarnIconSvg(getBotStyleIconId(style), 20)}
              ${renderPixelTextSvg(styleLabel, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
            </span>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="wood-overlay wood-overlay--screen" id="roster-screen" role="region" aria-label="Roster Setup">
        <div class="wood-board wood-board--roster">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="screen-header">
            <h1 class="screen-title">
              ${renderPixelTextSvg('RACERS', { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 2 })}
              <span class="sr-only">RACERS</span>
            </h1>
          </div>

          <div class="roster-grid">
            ${cardsHtml}
          </div>

          <div class="screen-actions">
            <button type="button" id="btn-roster-back" class="plank-btn plank-btn--nav" aria-label="Back">
              ${renderWoodenPlankSvg('BACK', 'left', false)}
              <span class="sr-only">BACK</span>
            </button>
            <button type="button" id="btn-roster-next" class="plank-btn plank-btn--nav" aria-label="Next">
              ${renderWoodenPlankSvg('NEXT', 'play', true)}
              <span class="sr-only">NEXT</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLInputElement>('[data-name-slot]').forEach((input) => {
      input.addEventListener('input', () => {
        const slot = Number(input.dataset.nameSlot);
        const upper = input.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8);
        if (input.value !== upper) {
          input.value = upper;
        }
        const racer = this.roster.find((r) => r.slotIndex === slot);
        if (racer && upper.trim().length > 0) {
          racer.name = upper.trim();
          this.callbacks.onRenameHuman(slot, racer.name);
        }
      });

      input.addEventListener('blur', () => {
        const slot = Number(input.dataset.nameSlot);
        const racer = this.roster.find((r) => r.slotIndex === slot);
        if (!racer) return;
        const clean = sanitizePigName(input.value, racer.name);
        input.value = clean;
        racer.name = clean;
        this.callbacks.onRenameHuman(slot, clean);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-dice-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.diceSlot);
        const racer = this.roster.find((r) => r.slotIndex === slot);
        if (!racer) return;
        const existingNames = this.roster.map((r) => r.name);
        const rolled = rollRandomFarmName(existingNames);
        racer.name = rolled;
        this.callbacks.onRenameHuman(slot, rolled);
        foleyAudio.playDiceRoll();
        const input = this.root.querySelector<HTMLInputElement>(`#input-name-${slot}`);
        if (input) input.value = rolled;
      });
    });

    this.root.querySelector('#btn-roster-back')?.addEventListener('click', () => {
      foleyAudio.playCardSlide();
      this.callbacks.onBack();
    });

    this.root.querySelector('#btn-roster-next')?.addEventListener('click', () => {
      foleyAudio.playCardSlide();
      this.callbacks.onNext();
    });
  }

  public destroy(): void {
    this.root.innerHTML = '';
  }
}
