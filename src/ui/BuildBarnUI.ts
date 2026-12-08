import { PixelBuffer } from '../art/pixelBuffer';
import { RACE_PIG_FRAME_COUNT, renderPigLoadoutBuffer } from '../art/racePigSprites';
import { foleyAudio } from '../audio/foley';
import { ensureUnlockedLoadout, type CupRacerState } from '../game/matchState';
import { PALETTE } from '../palette';
import {
  getSynergyBonus,
  ITEM_BY_ID,
  ITEM_SPECS,
  MOVE_BY_ID,
  MOVE_SPECS,
  type ItemId,
  type MoveId,
  type PigLoadout,
  type TuneLevel,
} from '../race/loadouts';
import {
  getZoneAccentHex,
  getZoneHint,
  getZoneShortLabel,
  type TrackData,
} from '../race/TrackGenerator';
import {
  getItemIconId,
  getMoveIconId,
  getZoneIconId,
  renderBarnIconSvg,
} from './barnIcons';
import {
  renderPixelTextSvg,
  renderWoodenPlankSvg,
} from './pixelSvg';

export interface BuildBarnCallbacks {
  readonly onLockIn: (loadout: PigLoadout) => void;
}

type BarnTab = 'move' | 'item';

/**
 * BUILD_BARN — Blind Build & Tune Workshop (Milestone 4):
 * - Pinned ordered 10-segment Track Mini-Map (1..10) visible on all 3 viewports
 * - Live 1:1 square-pixel animated pig stall preview wearing exact Move + Item gear
 * - 8 Tunable Moves + 12 Tunable Items with mechanical 5-notch Tune levers
 * - Ultra-compact 1-line wooden plaque micro-hints for part effect & tune trade-off
 * - Heat Cooldown nailed wooden slat locks on prior-heat parts
 */
export class BuildBarnUI {
  private readonly root: HTMLElement;
  private readonly racer: CupRacerState;
  private readonly track: TrackData;
  private readonly heatIndex: number;
  private readonly heatsTotal: number;
  private readonly cooldownActive: boolean;
  private readonly callbacks: BuildBarnCallbacks;

  private loadout: PigLoadout;
  private activeTab: BarnTab = 'move';
  private inspectedSegIdx = 0;
  private previewCanvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private animClock = 0;
  private excitedTimer = 0;

  constructor(
    root: HTMLElement,
    racer: CupRacerState,
    track: TrackData,
    heatIndex: number,
    heatsTotal: number,
    cooldownActive: boolean,
    callbacks: BuildBarnCallbacks,
  ) {
    this.root = root;
    this.racer = racer;
    this.track = track;
    this.heatIndex = heatIndex;
    this.heatsTotal = heatsTotal;
    this.cooldownActive = cooldownActive;
    this.callbacks = callbacks;

    const lockedMove = cooldownActive ? racer.lockedMoveId : null;
    const lockedItem = cooldownActive ? racer.lockedItemId : null;
    this.loadout = ensureUnlockedLoadout(racer.loadout, lockedMove, lockedItem);

    this.render();
    this.startPreviewLoop();
  }

  private getLockedMove(): MoveId | null {
    return this.cooldownActive ? this.racer.lockedMoveId : null;
  }

  private getLockedItem(): ItemId | null {
    return this.cooldownActive ? this.racer.lockedItemId : null;
  }

  private startPreviewLoop(): void {
    let lastTs = performance.now();
    const loop = (now: number): void => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      this.animClock += dt;
      this.excitedTimer = Math.max(0, this.excitedTimer - dt);
      this.drawPreviewFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private drawPreviewFrame(): void {
    const canvas = this.previewCanvas;
    if (!canvas) return;

    const H = 56;
    const rectW = canvas.clientWidth;
    const rectH = canvas.clientHeight;
    const aspect = rectW > 0 && rectH > 0 ? rectW / rectH : 72 / H;
    const W = Math.max(68, Math.min(180, Math.round(H * aspect)));

    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }

    const buf = new PixelBuffer(W, H);

    buf.fillRect(0, 0, W, 38, PALETTE.woodDeep);
    for (let x = 6; x < W; x += 12) {
      buf.drawLine(x, 0, x, 38, PALETTE.outline);
      buf.drawLine(x + 1, 0, x + 1, 38, PALETTE.woodDark);
    }

    const winX = Math.max(40, W - 26);
    buf.fillRect(winX, 5, 18, 14, PALETTE.outline);
    buf.fillRect(winX + 1, 6, 16, 12, PALETTE.skyBand4);
    buf.fillRect(winX + 1, 12, 16, 6, PALETTE.skyBand5);
    buf.fillRect(winX + 8, 6, 2, 12, PALETTE.woodDark);
    buf.fillRect(winX + 1, 11, 16, 2, PALETTE.woodDark);

    buf.fillRect(0, 38, W, 2, PALETTE.outline);
    buf.fillRect(0, 40, W, 3, PALETTE.woodHighlight);
    buf.fillRect(0, 43, W, 13, PALETTE.woodMid);
    buf.fillRect(0, 49, W, 1, PALETTE.woodDark);

    const centerX = Math.floor(W / 2);
    buf.fillEllipse(centerX, 44, 14, 3, PALETTE.outline, 110);

    const cycleRate = this.excitedTimer > 0 ? 17 : 13.5;
    const frameIdx = Math.floor(this.animClock * cycleRate) % RACE_PIG_FRAME_COUNT;
    const leaping =
      ((this.loadout.moveId === 'spring' || this.loadout.moveId === 'flap') &&
        (frameIdx === 2 || frameIdx === 3)) ||
      this.excitedTimer > 0.14;
    const gliderOpen =
      this.loadout.itemId === 'glider' &&
      (this.excitedTimer > 0 || Math.floor(this.animClock * 1.4) % 2 === 0);
    const coilSnapping =
      this.loadout.itemId === 'coil' && (this.excitedTimer > 0 || frameIdx === 4 || frameIdx === 5);
    const burrowing = this.loadout.moveId === 'burrow' && frameIdx >= 4 && frameIdx <= 6;

    const pigBuf = renderPigLoadoutBuffer({
      moveId: this.loadout.moveId,
      itemId: this.loadout.itemId,
      accentHex: this.racer.accentHex,
      accentLightHex: this.racer.accentLightHex,
      accentDarkHex: this.racer.accentDarkHex,
      frameIdx,
      pose: burrowing ? 'burrow' : leaping ? 'air_rise' : this.excitedTimer > 0 ? 'gallop' : 'trot',
      leaping,
      gliderOpen,
      coilSnapping,
      balloonActive: this.loadout.itemId === 'balloon',
      burrowing,
    });

    const bounceY = leaping ? -3 : this.excitedTimer > 0 ? -1 : 0;
    const destX = Math.floor((W - pigBuf.width) / 2);
    const destY = 8 + bounceY;

    for (let y = 0; y < pigBuf.height; y++) {
      for (let x = 0; x < pigBuf.width; x++) {
        const srcIdx = (y * pigBuf.width + x) * 4;
        const a = pigBuf.data[srcIdx + 3] ?? 0;
        if (a < 128) continue;
        buf.setRgb(
          destX + x,
          destY + y,
          [pigBuf.data[srcIdx]!, pigBuf.data[srcIdx + 1]!, pigBuf.data[srcIdx + 2]!],
          255,
        );
      }
    }

    if (
      (this.loadout.moveId === 'rocket' || this.loadout.itemId === 'chili') &&
      (frameIdx % 4 === 1 || this.excitedTimer > 0)
    ) {
      buf.fillRect(destX + 4, destY + 14, 6, 3, PALETTE.flameOrange);
      buf.fillRect(destX + 6, destY + 15, 4, 1, PALETTE.flameYellow);
    }
    if (this.loadout.itemId === 'flame' && frameIdx % 2 === 0) {
      buf.fillRect(destX + 3, destY + 21, 3, 4, PALETTE.flameYellow);
      buf.fillRect(destX + 4, destY + 17, 2, 3, PALETTE.flameOrange);
    }

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), W, H), 0, 0);
    }
  }

  private renderTrackStrip(): string {
    const orderedZones = this.track.zones.filter((z) => getZoneIconId(z.kind) !== null);
    const activeIdx = Math.max(0, Math.min(orderedZones.length - 1, this.inspectedSegIdx));
    const activeZone = orderedZones[activeIdx];
    const activeHint = activeZone ? getZoneHint(activeZone.kind) : '';

    const segsHtml = orderedZones
      .map((zone, idx) => {
        const iconId = getZoneIconId(zone.kind)!;
        const shortLabel = getZoneShortLabel(zone.kind) ?? '';
        const hint = getZoneHint(zone.kind);
        const accentHex = getZoneAccentHex(zone.kind);
        const selected = idx === activeIdx;
        return `
          <div
            class="track-seg${selected ? ' is-active' : ''}"
            role="button"
            tabindex="0"
            style="--seg-accent: ${accentHex};"
            data-seg-idx="${idx}"
            data-seg-label="${shortLabel}"
            data-seg-hint="${hint}"
            title="${idx + 1}. ${hint}"
            aria-label="Segment ${idx + 1} ${shortLabel}"
          >
            <span class="track-seg-num">${idx + 1}</span>
            ${renderBarnIconSvg(iconId, 16)}
            <span class="track-seg-label">${shortLabel}</span>
          </div>
        `;
      })
      .join('');

    return `
      <div class="barn-track-strip" aria-label="${orderedZones.length}-Segment Track Map">
        <div class="barn-track-segs-scroll">
          <div class="barn-track-segs" style="--seg-count: ${orderedZones.length};">${segsHtml}</div>
        </div>
        <div class="barn-track-callout" id="barn-seg-callout">
          ${activeZone ? `#${activeIdx + 1} ${activeHint}` : ''}
        </div>
      </div>
    `;
  }

  private renderTuneLever(
    group: 'move' | 'item',
    value: TuneLevel,
    leftLabel: string,
    rightLabel: string,
    leftIcon: string,
    rightIcon: string,
  ): string {
    const fillPct = ((value - 1) / 4) * 100;
    const notchesHtml = ([1, 2, 3, 4, 5] as const)
      .map((n) => {
        const active = n === value;
        return `
          <button
            type="button"
            id="btn-tune-${group}-${n}"
            class="tune-notch-btn${active ? ' is-selected' : ''}"
            data-tune-group="${group}"
            data-tune-val="${n}"
            tabindex="-1"
            aria-pressed="${active ? 'true' : 'false'}"
            aria-label="${group} tune ${n} of 5"
          >
            <span class="tune-peg${active ? ' is-selected' : ''}"></span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="tune-lever" data-tune-lever="${group}" role="group" aria-label="${group} Tune">
        <div class="tune-end tune-end--left">
          ${renderBarnIconSvg(leftIcon, 16)}
          ${renderPixelTextSvg(leftLabel, { fill: PALETTE.creamMid, scale: 1, letterSpacing: 1 })}
        </div>

        <div
          id="tune-rail-${group}"
          class="tune-rail"
          data-tune-rail="${group}"
          role="slider"
          tabindex="0"
          aria-label="${group} Tune Slider"
          aria-valuemin="1"
          aria-valuemax="5"
          aria-valuenow="${value}"
        >
          <div class="tune-rail-slot" aria-hidden="true">
            <div class="tune-rail-fill" style="width: ${fillPct}%;"></div>
          </div>
          ${notchesHtml}
        </div>

        <div class="tune-end tune-end--right">
          ${renderPixelTextSvg(rightLabel, { fill: PALETTE.creamMid, scale: 1, letterSpacing: 1 })}
          ${renderBarnIconSvg(rightIcon, 16)}
        </div>
      </div>
    `;
  }

  private render(): void {
    const moveSpec = MOVE_BY_ID[this.loadout.moveId];
    const itemSpec = ITEM_BY_ID[this.loadout.itemId];
    const lockedMove = this.getLockedMove();
    const lockedItem = this.getLockedItem();
    const synergy = getSynergyBonus(this.loadout.moveId, this.loadout.itemId);

    const moveTilesHtml = MOVE_SPECS.map((m) => {
      const selected = this.loadout.moveId === m.id;
      const locked = lockedMove === m.id;
      return `
        <button
          type="button"
          id="btn-move-${m.id}"
          class="barn-tile${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}"
          data-move="${m.id}"
          ${locked ? 'disabled aria-disabled="true"' : ''}
          aria-pressed="${selected ? 'true' : 'false'}"
          aria-label="${m.label}${locked ? ' Cooldown Locked' : ''}"
        >
          ${renderBarnIconSvg(getMoveIconId(m.id), 22)}
          ${renderPixelTextSvg(m.label, {
            fill: locked ? PALETTE.creamDark : selected ? PALETTE.bootYellowLight : PALETTE.creamLight,
            scale: 1,
            letterSpacing: 1,
          })}
          ${locked ? `<span class="tile-slat-lock" aria-hidden="true">${renderBarnIconSvg('lock', 16)}</span>` : ''}
          <span class="sr-only">${m.label}</span>
        </button>
      `;
    }).join('');

    const itemTilesHtml = ITEM_SPECS.map((it) => {
      const selected = this.loadout.itemId === it.id;
      const locked = lockedItem === it.id;
      return `
        <button
          type="button"
          id="btn-item-${it.id}"
          class="barn-tile${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}"
          data-item="${it.id}"
          ${locked ? 'disabled aria-disabled="true"' : ''}
          aria-pressed="${selected ? 'true' : 'false'}"
          aria-label="${it.label}${locked ? ' Cooldown Locked' : ''}"
        >
          ${renderBarnIconSvg(getItemIconId(it.id), 22)}
          ${renderPixelTextSvg(it.label, {
            fill: locked ? PALETTE.creamDark : selected ? PALETTE.bootYellowLight : PALETTE.creamLight,
            scale: 1,
            letterSpacing: 1,
          })}
          ${locked ? `<span class="tile-slat-lock" aria-hidden="true">${renderBarnIconSvg('lock', 16)}</span>` : ''}
          <span class="sr-only">${it.label}</span>
        </button>
      `;
    }).join('');

    const moveTuneHtml = this.renderTuneLever(
      'move',
      this.loadout.moveTune,
      moveSpec.tuneLeftLabel,
      moveSpec.tuneRightLabel,
      moveSpec.tuneLeftIcon,
      moveSpec.tuneRightIcon,
    );

    const itemTuneHtml = this.renderTuneLever(
      'item',
      this.loadout.itemTune,
      itemSpec.tuneLeftLabel,
      itemSpec.tuneRightLabel,
      itemSpec.tuneLeftIcon,
      itemSpec.tuneRightIcon,
    );

    const trackStripHtml = this.renderTrackStrip();

    this.root.innerHTML = `
      <div class="wood-overlay wood-overlay--barn" id="build-barn-screen" role="region" aria-label="Build and Tune Barn">
        <div class="barn-layout" data-active-tab="${this.activeTab}">
          <!-- Left / Top Stage Bay -->
          <section class="wood-board barn-preview-bay" aria-label="Pig Preview">
            <span class="nail nail--tl" aria-hidden="true"></span>
            <span class="nail nail--tr" aria-hidden="true"></span>
            <span class="nail nail--bl" aria-hidden="true"></span>
            <span class="nail nail--br" aria-hidden="true"></span>

            <div class="barn-player-bar">
              <span class="barn-color-dot" style="background-color: ${this.racer.accentHex};"></span>
              <h1 class="barn-player-title">
                ${renderPixelTextSvg(this.racer.name, { fill: PALETTE.bootYellowLight, scale: 2, letterSpacing: 1 })}
                <span class="sr-only">${this.racer.name}</span>
              </h1>
              ${
                synergy
                  ? `<span class="barn-synergy-badge" title="Synergy: ${synergy}" aria-label="Synergy ${synergy}">${renderBarnIconSvg('spark', 16)}</span>`
                  : ''
              }
              <span class="barn-heat-tag">
                ${renderPixelTextSvg(`${this.heatIndex}/${this.heatsTotal}`, { fill: PALETTE.creamMid, scale: 1, letterSpacing: 1 })}
              </span>
            </div>

            <div class="barn-preview-window">
              <canvas id="barn-pig-preview" class="barn-pig-canvas" aria-label="Live Pig Preview"></canvas>
            </div>

            <div class="barn-summary-row">
              <span class="barn-summary-chip">
                ${renderBarnIconSvg(getMoveIconId(this.loadout.moveId), 16)}
                ${renderPixelTextSvg(moveSpec.label, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
              </span>
              <span class="barn-summary-chip">
                ${renderBarnIconSvg(getItemIconId(this.loadout.itemId), 16)}
                ${renderPixelTextSvg(itemSpec.label, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
              </span>
            </div>

            <div class="barn-track-portrait">
              ${trackStripHtml}
            </div>

            <div class="barn-lock-desktop">
              <button type="button" id="btn-barn-lock" class="plank-btn plank-btn--lock" aria-label="Lock In">
                ${renderWoodenPlankSvg('LOCK IN', 'play', true)}
                <span class="sr-only">LOCK IN</span>
              </button>
            </div>
          </section>

          <!-- Right / Bottom Workbench -->
          <section class="wood-board barn-workbench" aria-label="Gear Workbench">
            <span class="nail nail--tl" aria-hidden="true"></span>
            <span class="nail nail--tr" aria-hidden="true"></span>
            <span class="nail nail--bl" aria-hidden="true"></span>
            <span class="nail nail--br" aria-hidden="true"></span>

            <div class="barn-track-wide">
              ${trackStripHtml}
            </div>

            <div class="barn-tabs" role="tablist" aria-label="Gear Category">
              <button
                type="button"
                role="tab"
                id="tab-barn-move"
                class="barn-tab-btn${this.activeTab === 'move' ? ' is-active' : ''}"
                data-barn-tab="move"
                aria-selected="${this.activeTab === 'move' ? 'true' : 'false'}"
              >
                ${renderBarnIconSvg(getMoveIconId(this.loadout.moveId), 18)}
                ${renderPixelTextSvg('MOVE', {
                  fill: this.activeTab === 'move' ? PALETTE.bootYellowLight : PALETTE.creamMid,
                  scale: 2,
                  letterSpacing: 1,
                })}
              </button>
              <button
                type="button"
                role="tab"
                id="tab-barn-item"
                class="barn-tab-btn${this.activeTab === 'item' ? ' is-active' : ''}"
                data-barn-tab="item"
                aria-selected="${this.activeTab === 'item' ? 'true' : 'false'}"
              >
                ${renderBarnIconSvg(getItemIconId(this.loadout.itemId), 18)}
                ${renderPixelTextSvg('ITEM', {
                  fill: this.activeTab === 'item' ? PALETTE.bootYellowLight : PALETTE.creamMid,
                  scale: 2,
                  letterSpacing: 1,
                })}
              </button>
            </div>

            <div class="barn-section barn-section--move${this.activeTab === 'move' ? ' is-tab-visible' : ''}">
              <div class="barn-section-head">
                ${renderPixelTextSvg('MOVE', { fill: PALETTE.creamMid, scale: 1, letterSpacing: 2 })}
              </div>
              <div class="barn-tile-grid barn-tile-grid--move">
                ${moveTilesHtml}
              </div>
              ${moveTuneHtml}
              <div class="barn-micro-hint" id="hint-move">
                <span class="micro-hint-effect">${moveSpec.effectHint}</span>
                <span class="micro-hint-tune">${moveSpec.tuneHint}</span>
              </div>
            </div>

            <div class="barn-section barn-section--item${this.activeTab === 'item' ? ' is-tab-visible' : ''}">
              <div class="barn-section-head">
                ${renderPixelTextSvg('ITEM', { fill: PALETTE.creamMid, scale: 1, letterSpacing: 2 })}
              </div>
              <div class="barn-tile-grid barn-tile-grid--item">
                ${itemTilesHtml}
              </div>
              ${itemTuneHtml}
              <div class="barn-micro-hint" id="hint-item">
                <span class="micro-hint-effect">${itemSpec.effectHint}</span>
                <span class="micro-hint-tune">${itemSpec.tuneHint}</span>
              </div>
            </div>

            <div class="barn-lock-mobile">
              <button type="button" id="btn-barn-lock-mobile" class="plank-btn plank-btn--lock-mobile" aria-label="Lock In">
                ${renderWoodenPlankSvg('LOCK IN', 'play', true)}
                <span class="sr-only">LOCK IN</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    `;

    this.previewCanvas = this.root.querySelector<HTMLCanvasElement>('#barn-pig-preview');
    this.drawPreviewFrame();
    this.bindEvents();
  }

  private bindEvents(): void {
    // Pinned track mini-map hover/tap inspection
    this.root.querySelectorAll<HTMLElement>('[data-seg-idx]').forEach((seg) => {
      const selectSeg = (): void => {
        const idx = Number(seg.dataset.segIdx);
        const hint = seg.dataset.segHint ?? seg.dataset.segLabel ?? '';
        this.inspectedSegIdx = idx;
        this.root.querySelectorAll<HTMLElement>('[data-seg-idx]').forEach((el) => {
          el.classList.toggle('is-active', Number(el.dataset.segIdx) === idx);
        });
        this.root.querySelectorAll<HTMLElement>('.barn-track-callout').forEach((c) => {
          c.textContent = `#${idx + 1} ${hint}`;
        });
      };
      seg.addEventListener('pointerenter', selectSeg);
      seg.addEventListener('click', () => {
        selectSeg();
        foleyAudio.playPegClick();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-barn-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.barnTab as BarnTab;
        if (next === this.activeTab) return;
        this.activeTab = next;
        foleyAudio.playCardSlide();
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const moveId = btn.dataset.move as MoveId;
        if (moveId === this.getLockedMove()) return;
        this.loadout = { ...this.loadout, moveId };
        this.excitedTimer = 0.45;
        foleyAudio.playWoodKnock(MOVE_SPECS.findIndex((m) => m.id === moveId));
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.item as ItemId;
        if (itemId === this.getLockedItem()) return;
        this.loadout = { ...this.loadout, itemId };
        this.excitedTimer = 0.55;
        foleyAudio.playWoodKnock(ITEM_SPECS.findIndex((i) => i.id === itemId));
        this.render();
      });
    });

    const resolveNotchFromClientX = (rail: HTMLElement, clientX: number): TuneLevel => {
      const firstBtn = rail.querySelector<HTMLElement>('[data-tune-val="1"]');
      const lastBtn = rail.querySelector<HTMLElement>('[data-tune-val="5"]');
      let startX: number;
      let endX: number;
      if (firstBtn && lastBtn) {
        const r1 = firstBtn.getBoundingClientRect();
        const r5 = lastBtn.getBoundingClientRect();
        startX = r1.left + r1.width * 0.5;
        endX = r5.left + r5.width * 0.5;
      } else {
        const r = rail.getBoundingClientRect();
        const pad = Math.min(24, r.width * 0.12);
        startX = r.left + pad;
        endX = r.right - pad;
      }
      const span = Math.max(1, endX - startX);
      const ratio = Math.max(0, Math.min(1, (clientX - startX) / span));
      return (Math.round(ratio * 4) + 1) as TuneLevel;
    };

    const applyTuneValue = (rail: HTMLElement, group: 'move' | 'item', val: TuneLevel): void => {
      const prevVal = group === 'move' ? this.loadout.moveTune : this.loadout.itemTune;
      if (val === prevVal) return;

      if (group === 'move') {
        this.loadout = { ...this.loadout, moveTune: val };
      } else {
        this.loadout = { ...this.loadout, itemTune: val };
      }
      this.excitedTimer = 0.28;
      foleyAudio.playRatchetTick(val);

      // Update slider rail in-place so active pointer capture is never interrupted mid-drag!
      rail.setAttribute('aria-valuenow', String(val));
      const fill = rail.querySelector<HTMLElement>('.tune-rail-fill');
      if (fill) {
        fill.style.width = `${((val - 1) / 4) * 100}%`;
      }
      rail.querySelectorAll<HTMLButtonElement>('.tune-notch-btn').forEach((btn) => {
        const n = Number(btn.dataset.tuneVal);
        const selected = n === val;
        btn.classList.toggle('is-selected', selected);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        const peg = btn.querySelector<HTMLElement>('.tune-peg');
        peg?.classList.toggle('is-selected', selected);
      });
    };

    this.root.querySelectorAll<HTMLElement>('[data-tune-rail]').forEach((rail) => {
      const group = rail.dataset.tuneRail as 'move' | 'item';
      const lever = rail.closest<HTMLElement>('.tune-lever');
      let dragging = false;
      let activePointerId: number | null = null;

      const setDraggingVisual = (on: boolean): void => {
        rail.classList.toggle('is-dragging', on);
        lever?.classList.toggle('is-dragging', on);
      };

      rail.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        dragging = true;
        activePointerId = e.pointerId;
        setDraggingVisual(true);
        try {
          rail.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events without active pointerId still drag cleanly
        }
        applyTuneValue(rail, group, resolveNotchFromClientX(rail, e.clientX));
      });

      rail.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        applyTuneValue(rail, group, resolveNotchFromClientX(rail, e.clientX));
      });

      const endDrag = (e: PointerEvent): void => {
        if (!dragging) return;
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        dragging = false;
        const pid = activePointerId;
        activePointerId = null;
        setDraggingVisual(false);
        if (pid !== null) {
          try {
            if (rail.hasPointerCapture(pid)) {
              rail.releasePointerCapture(pid);
            }
          } catch {
            // Ignore capture release errors
          }
        }
      };

      rail.addEventListener('pointerup', endDrag);
      rail.addEventListener('pointercancel', endDrag);
      rail.addEventListener('lostpointercapture', () => {
        dragging = false;
        activePointerId = null;
        setDraggingVisual(false);
      });

      // Keyboard arrow support on focused wooden slider rail
      rail.addEventListener('keydown', (e) => {
        const cur = group === 'move' ? this.loadout.moveTune : this.loadout.itemTune;
        let next: number | null = null;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(1, cur - 1);
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, cur + 1);
        else if (e.key === 'Home') next = 1;
        else if (e.key === 'End') next = 5;
        if (next !== null) {
          e.preventDefault();
          applyTuneValue(rail, group, next as TuneLevel);
        }
      });

      // Fallback for synthetic button clicks bypassing pointerdown
      rail.querySelectorAll<HTMLButtonElement>('[data-tune-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.tuneVal) as TuneLevel;
          applyTuneValue(rail, group, val);
        });
      });
    });

    const lockIn = (): void => {
      foleyAudio.playBoardThud();
      this.callbacks.onLockIn({ ...this.loadout });
    };
    this.root.querySelector('#btn-barn-lock')?.addEventListener('click', lockIn);
    this.root.querySelector('#btn-barn-lock-mobile')?.addEventListener('click', lockIn);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.root.innerHTML = '';
  }
}
