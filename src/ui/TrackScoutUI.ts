import { PixelBuffer } from '../art/pixelBuffer';
import { foleyAudio } from '../audio/foley';
import type { CupRacerState, CustomMapPrefs } from '../game/matchState';
import { PALETTE } from '../palette';
import {
  ALL_MIDDLE_ZONES,
  buildPresetSegments,
  buildRandomSegments,
  getZoneAccentHex,
  getZoneHint,
  getZoneShortLabel,
  MAP_PRESETS,
  sampleHeightAt,
  TRACK_LENGTH_OPTIONS,
  TRACK_SHAPE_OPTIONS,
  type MapPresetId,
  type TerrainZoneKind,
  type TrackData,
  type TrackLengthOption,
  type TrackMode,
  type TrackShape,
} from '../race/TrackGenerator';
import { getZoneIconId, renderBarnIconSvg } from './barnIcons';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  renderWoodenPlankSvg,
} from './pixelSvg';

export interface TrackScoutCallbacks {
  readonly onBack: () => void;
  readonly onBuild: () => void;
  readonly onRerollRandom: () => TrackData;
  readonly onUpdateCustomMap: (next: CustomMapPrefs) => TrackData;
}

/**
 * Renders a crisp 1:1 square-pixel mini-elevation strip of the upcoming track
 * with subtle vertical pixel-dashed segment dividers and an active segment highlight.
 */
function renderElevationStripToCanvas(
  canvas: HTMLCanvasElement,
  track: TrackData,
  activeMiddleIdx: number,
): void {
  const H = 64;
  const rectW = canvas.clientWidth;
  const rectH = canvas.clientHeight;
  const aspect = rectW > 0 && rectH > 0 ? rectW / rectH : 320 / H;
  const W = Math.max(120, Math.min(420, Math.round(H * aspect)));
  canvas.width = W;
  canvas.height = H;

  const buf = new PixelBuffer(W, H);

  // Clean banded dusk sky backdrop inside elevation frame
  buf.fillRect(0, 0, W, 14, PALETTE.skyBand1);
  buf.fillRect(0, 14, W, 12, PALETTE.skyBand3);
  buf.fillRect(0, 26, W, 14, PALETTE.skyBand5);
  buf.fillRect(0, 40, W, H - 40, PALETTE.skyHorizon);

  const spanX = Math.max(1, track.worldEndX);
  const spanY = Math.max(40, track.maxY - track.minY);
  const toGy = (wy: number): number => Math.round(18 + ((wy - track.minY) / spanY) * 28);

  const middleZones = track.zones.filter((z) => getZoneIconId(z.kind) !== null);

  // Subtle sky tint highlight for the currently inspected segment slice
  const activeZone = middleZones[activeMiddleIdx];
  if (activeZone) {
    const ax0 = Math.max(0, Math.round((activeZone.startX / spanX) * (W - 1)));
    const ax1 = Math.min(W - 1, Math.round((activeZone.endX / spanX) * (W - 1)));
    buf.fillRect(ax0, 0, Math.max(2, ax1 - ax0), H, PALETTE.bootYellowLight, 48);
    buf.fillRect(ax0, 0, Math.max(2, ax1 - ax0), 2, PALETTE.bootYellowLight, 230);
  }

  // Wind zone upper-air gusts in sky
  for (const wz of track.windZones) {
    const x0 = Math.round((wz.startX / spanX) * (W - 1));
    const x1 = Math.round((wz.endX / spanX) * (W - 1));
    for (let gx = x0 + 2; gx < x1 - 4; gx += 10) {
      buf.fillRect(gx, 10, 6, 1, PALETTE.creamLight);
      buf.fillRect(gx + 3, 15, 5, 1, PALETTE.puddleLight);
    }
  }

  // Ground terrain profile
  for (let px = 0; px < W; px++) {
    const wx = (px / (W - 1)) * spanX;
    const wy = sampleHeightAt(track.samples, track.sampleStep, wx);
    const idx = Math.max(0, Math.min(track.samples.length - 1, Math.floor(wx / track.sampleStep)));
    const surf = track.samples[idx]!.surface;

    const gy = toGy(wy);

    for (let py = gy; py < H; py++) {
      const depth = py - gy;
      if (depth === 0) {
        buf.set(px, py, PALETTE.outline);
      } else if (depth <= 4) {
        const crust =
          surf === 'grass'
            ? PALETTE.grassBright
            : surf === 'mud'
              ? PALETTE.mudDeep
              : surf === 'wood_ramp'
                ? PALETTE.woodHighlight
                : surf === 'cobble'
                  ? PALETTE.hayLight
                  : surf === 'oil'
                    ? '#4B6885'
                    : surf === 'stream'
                      ? PALETTE.goggleBlueLight
                      : PALETTE.mudLight;
        buf.set(px, py, crust);
      } else {
        buf.set(px, py, depth < 12 ? PALETTE.mudMid : PALETTE.woodDark);
      }
    }
  }

  // Draw crisp red barn-roof Overpass beams hovering above their segments
  for (const op of track.overpasses) {
    const x0 = Math.round((op.startX / spanX) * (W - 1));
    const x1 = Math.round((op.endX / spanX) * (W - 1));
    const gy = toGy(op.groundY);
    const roofY = Math.max(6, gy - 11);
    buf.fillRect(x0, roofY, Math.max(4, x1 - x0), 4, PALETTE.outline);
    buf.fillRect(x0 + 1, roofY + 1, Math.max(2, x1 - x0 - 2), 2, PALETTE.barnRedLight);
  }

  // Crisp subtle vertical dashed pixel divider lines connecting numbered segment badges down into the terrain
  for (let i = 0; i < middleZones.length; i++) {
    const z = middleZones[i]!;
    const divX = Math.max(1, Math.min(W - 2, Math.round((z.startX / spanX) * (W - 1))));
    const isActiveEdge = i === activeMiddleIdx || i - 1 === activeMiddleIdx;
    const dashColor = isActiveEdge ? PALETTE.bootYellowLight : PALETTE.creamLight;
    const dashAlpha = isActiveEdge ? 200 : 105;
    for (let py = 2; py < H - 2; py += 4) {
      buf.fillRect(divX, py, 1, 2, dashColor, dashAlpha);
    }
  }
  const lastMiddle = middleZones[middleZones.length - 1];
  if (lastMiddle) {
    const endDivX = Math.max(1, Math.min(W - 2, Math.round((lastMiddle.endX / spanX) * (W - 1))));
    const isActiveEnd = activeMiddleIdx === middleZones.length - 1;
    const dashColor = isActiveEnd ? PALETTE.bootYellowLight : PALETTE.creamLight;
    const dashAlpha = isActiveEnd ? 200 : 105;
    for (let py = 2; py < H - 2; py += 4) {
      buf.fillRect(endDivX, py, 1, 2, dashColor, dashAlpha);
    }
  }

  // Start line & finish line vertical wooden post ticks
  const startPx = Math.round((track.gateX / spanX) * (W - 1));
  const finishPx = Math.round((track.finishX / spanX) * (W - 1));
  buf.fillRect(startPx, 6, 2, H - 6, PALETTE.barnRedLight);
  buf.fillRect(finishPx, 6, 2, H - 6, PALETTE.creamLight);

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), W, H), 0, 0);
  }
}

/**
 * TRACK_SCOUT — Shared Screen before passing the device:
 * - RANDOM vs CUSTOM mode switch
 * - Instant-read cross-section with vertical dashed dividers + clickable numbered segment badges
 * - Plain-English 1-line terrain info strip
 * - Full Custom Map Builder (6/10/15/20 lengths, NORMAL/STEEP/CRAZY shapes, 5 presets, fast brush painter)
 */
export class TrackScoutUI {
  private readonly root: HTMLElement;
  private track: TrackData;
  private readonly heatIndex: number;
  private readonly heatsTotal: number;
  private readonly roster: readonly CupRacerState[];
  private customMap: CustomMapPrefs;
  private readonly callbacks: TrackScoutCallbacks;

  private activeMiddleIdx = 0;
  private activeBrush: TerrainZoneKind = 'mud_pit';
  private resizeObserver: ResizeObserver | null = null;
  private painting = false;
  private lastPaintedIdx = -1;
  private readonly onWindowPointerUp = (): void => {
    this.painting = false;
    this.lastPaintedIdx = -1;
  };

  constructor(
    root: HTMLElement,
    track: TrackData,
    heatIndex: number,
    heatsTotal: number,
    roster: readonly CupRacerState[],
    initialCustomMap: CustomMapPrefs,
    callbacks: TrackScoutCallbacks,
  ) {
    this.root = root;
    this.track = track;
    this.heatIndex = heatIndex;
    this.heatsTotal = heatsTotal;
    this.roster = roster;
    this.customMap = {
      ...initialCustomMap,
      segments: [...initialCustomMap.segments],
    };
    this.callbacks = callbacks;
    this.render();
  }

  private getMiddleZones() {
    return this.track.zones.filter((z) => getZoneIconId(z.kind) !== null);
  }

  private commitCustomMap(next: CustomMapPrefs): void {
    this.customMap = {
      ...next,
      segments: [...next.segments],
    };
    this.track = this.callbacks.onUpdateCustomMap(this.customMap);
    const middle = this.getMiddleZones();
    if (this.activeMiddleIdx >= middle.length) {
      this.activeMiddleIdx = Math.max(0, middle.length - 1);
    }
  }

  private setMode(mode: TrackMode): void {
    if (this.customMap.mode === mode) return;
    foleyAudio.playWoodKnock(mode === 'custom' ? 2 : 0);
    this.commitCustomMap({ ...this.customMap, mode });
    this.render();
  }

  private setLength(length: TrackLengthOption): void {
    if (this.customMap.length === length) return;
    foleyAudio.playRatchetTick(length === 6 ? 1 : length === 10 ? 2 : length === 15 ? 4 : 5);
    const prev = this.customMap.segments;
    const nextSegs: TerrainZoneKind[] = [];
    for (let i = 0; i < length; i++) {
      nextSegs.push(prev[i] ?? prev[i % Math.max(1, prev.length)] ?? 'rolling_hills');
    }
    this.commitCustomMap({ ...this.customMap, length, segments: nextSegs });
    this.render();
  }

  private setShape(shape: TrackShape): void {
    if (this.customMap.shape === shape) return;
    foleyAudio.playWoodKnock(shape === 'crazy' ? 4 : shape === 'steep' ? 2 : 0);
    this.commitCustomMap({ ...this.customMap, shape });
    this.render();
  }

  private applyPreset(presetId: MapPresetId): void {
    foleyAudio.playCardSlide();
    const segs = buildPresetSegments(presetId, this.customMap.length);
    this.commitCustomMap({ ...this.customMap, mode: 'custom', segments: segs });
    this.activeMiddleIdx = 0;
    this.render();
  }

  private fillAllWithBrush(): void {
    foleyAudio.playBoardThud();
    const segs = Array.from({ length: this.customMap.length }, () => this.activeBrush);
    this.commitCustomMap({ ...this.customMap, mode: 'custom', segments: segs });
    this.render();
  }

  private shuffleCustomSegments(): void {
    foleyAudio.playDiceRoll();
    const seed = (Date.now() ^ Math.floor(Math.random() * 100000)) >>> 0;
    const segs = buildRandomSegments(seed, this.customMap.length);
    this.commitCustomMap({ ...this.customMap, mode: 'custom', segments: segs });
    this.render();
  }

  private paintSegmentInPlace(segIdx: number): void {
    if (segIdx < 0 || segIdx >= this.customMap.segments.length) return;
    if (this.lastPaintedIdx === segIdx && this.customMap.segments[segIdx] === this.activeBrush) {
      return;
    }
    this.lastPaintedIdx = segIdx;
    this.activeMiddleIdx = segIdx;

    const changed = this.customMap.segments[segIdx] !== this.activeBrush;
    if (changed) {
      const nextSegs = [...this.customMap.segments];
      nextSegs[segIdx] = this.activeBrush;
      this.commitCustomMap({ ...this.customMap, mode: 'custom', segments: nextSegs });
      foleyAudio.playPegClick();
    }

    // Update the painted segment tile, top badge, canvas, and info strip cleanly in-place!
    const tile = this.root.querySelector<HTMLElement>(`.custom-seg-tile[data-paint-idx="${segIdx}"]`);
    if (tile) {
      const iconId = getZoneIconId(this.activeBrush)!;
      const label = getZoneShortLabel(this.activeBrush) ?? '';
      const accent = getZoneAccentHex(this.activeBrush);
      tile.style.setProperty('--seg-accent', accent);
      tile.setAttribute('aria-label', `Segment ${segIdx + 1} ${label}`);
      tile.innerHTML = `
        <span class="custom-seg-num">${segIdx + 1}</span>
        ${renderBarnIconSvg(iconId, 16)}
        <span class="custom-seg-lbl">${label}</span>
      `;
    }

    const pin = this.root.querySelector<HTMLElement>(`.scout-zone-pin[data-scout-seg="${segIdx}"]`);
    if (pin) {
      const iconId = getZoneIconId(this.activeBrush)!;
      const accent = getZoneAccentHex(this.activeBrush);
      pin.style.setProperty('--seg-accent', accent);
      pin.innerHTML = `
        <span class="scout-pin-num">${segIdx + 1}</span>
        ${this.customMap.length <= 10 ? renderBarnIconSvg(iconId, 14) : ''}
      `;
    }

    this.syncActiveSegmentHighlight();
  }

  private syncActiveSegmentHighlight(): void {
    const middleZones = this.getMiddleZones();
    const clampedIdx = Math.max(0, Math.min(middleZones.length - 1, this.activeMiddleIdx));
    this.activeMiddleIdx = clampedIdx;
    const activeZone = middleZones[clampedIdx];

    this.root.querySelectorAll<HTMLElement>('[data-scout-seg]').forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.scoutSeg) === clampedIdx);
    });
    this.root.querySelectorAll<HTMLElement>('[data-paint-idx]').forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.paintIdx) === clampedIdx);
    });

    const infoEl = this.root.querySelector<HTMLElement>('#scout-info-text');
    if (infoEl && activeZone) {
      infoEl.textContent = `#${clampedIdx + 1} ${getZoneHint(activeZone.kind)}`;
    }

    const canvas = this.root.querySelector<HTMLCanvasElement>('#scout-elevation-canvas');
    if (canvas) {
      renderElevationStripToCanvas(canvas, this.track, clampedIdx);
    }
  }

  private render(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const middleZones = this.getMiddleZones();
    const clampedIdx = Math.max(0, Math.min(middleZones.length - 1, this.activeMiddleIdx));
    this.activeMiddleIdx = clampedIdx;
    const activeZone = middleZones[clampedIdx];
    const isCustom = this.customMap.mode === 'custom';
    const compactPins = middleZones.length > 10;

    const spanX = Math.max(1, this.track.worldEndX);
    const markersHtml = middleZones
      .map((zone, idx) => {
        const iconId = getZoneIconId(zone.kind);
        if (!iconId) return '';
        const midX = (zone.startX + zone.endX) * 0.5;
        const pct = Math.max(3, Math.min(97, (midX / spanX) * 100));
        const accent = getZoneAccentHex(zone.kind);
        const shortLabel = getZoneShortLabel(zone.kind) ?? '';
        return `
          <button
            type="button"
            class="scout-zone-pin${compactPins ? ' is-compact' : ''}${idx === clampedIdx ? ' is-active' : ''}"
            style="left: ${pct.toFixed(2)}%; --seg-accent: ${accent};"
            data-scout-seg="${idx}"
            title="${idx + 1}. ${getZoneHint(zone.kind)}"
            aria-label="Segment ${idx + 1} ${shortLabel}"
          >
            <span class="scout-pin-num">${idx + 1}</span>
            ${compactPins ? '' : renderBarnIconSvg(iconId, 14)}
          </button>
        `;
      })
      .join('');

    const counts = new Map<TerrainZoneKind, number>();
    for (const z of middleZones) {
      counts.set(z.kind, (counts.get(z.kind) ?? 0) + 1);
    }

    const legendHtml = ALL_MIDDLE_ZONES.filter((k) => (counts.get(k) ?? 0) > 0)
      .map((k) => {
        const icon = getZoneIconId(k)!;
        const label = getZoneShortLabel(k) ?? '';
        const count = counts.get(k) ?? 0;
        const accent = getZoneAccentHex(k);
        return `
          <button
            type="button"
            class="scout-legend-chip"
            style="--seg-accent: ${accent};"
            data-legend-zone="${k}"
            title="${getZoneHint(k)}"
          >
            ${renderBarnIconSvg(icon, 16)}
            ${renderPixelTextSvg(`${label} ${count}`, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
          </button>
        `;
      })
      .join('');

    const customBuilderHtml = isCustom
      ? `
        <div class="custom-builder" id="custom-map-builder" aria-label="Custom Map Builder">
          <div class="builder-controls-row">
            <div class="builder-group" role="group" aria-label="Track Length">
              <span class="builder-group-lbl">LENGTH</span>
              <div class="builder-pill-row">
                ${TRACK_LENGTH_OPTIONS.map(
                  (len) => `
                  <button
                    type="button"
                    class="builder-mini-btn${this.customMap.length === len ? ' is-selected' : ''}"
                    data-map-len="${len}"
                    aria-pressed="${this.customMap.length === len ? 'true' : 'false'}"
                  >${len}</button>
                `,
                ).join('')}
              </div>
            </div>

            <div class="builder-group" role="group" aria-label="Track Shape">
              <span class="builder-group-lbl">SHAPE</span>
              <div class="builder-pill-row">
                ${TRACK_SHAPE_OPTIONS.map(
                  (sh) => `
                  <button
                    type="button"
                    class="builder-mini-btn${sh === 'crazy' ? ' is-crazy' : ''}${this.customMap.shape === sh ? ' is-selected' : ''}"
                    data-map-shape="${sh}"
                    aria-pressed="${this.customMap.shape === sh ? 'true' : 'false'}"
                  >${sh.toUpperCase()}</button>
                `,
                ).join('')}
              </div>
            </div>
          </div>

          <div class="builder-presets-row" role="group" aria-label="Map Presets">
            ${MAP_PRESETS.map(
              (preset) => `
              <button
                type="button"
                class="builder-preset-btn"
                data-map-preset="${preset.id}"
              >${preset.label}</button>
            `,
            ).join('')}
          </div>

          <div class="builder-brush-row" role="group" aria-label="Terrain Brushes">
            ${ALL_MIDDLE_ZONES.map((zone) => {
              const iconId = getZoneIconId(zone)!;
              const label = getZoneShortLabel(zone) ?? '';
              const accent = getZoneAccentHex(zone);
              const selected = this.activeBrush === zone;
              return `
                <button
                  type="button"
                  class="brush-btn${selected ? ' is-selected' : ''}"
                  style="--seg-accent: ${accent};"
                  data-brush-zone="${zone}"
                  aria-pressed="${selected ? 'true' : 'false'}"
                  title="${getZoneHint(zone)}"
                >
                  ${renderBarnIconSvg(iconId, 16)}
                  <span class="brush-btn-lbl">${label}</span>
                </button>
              `;
            }).join('')}
            <button type="button" id="btn-map-fill" class="builder-action-btn" title="Fill all segments with selected brush">FILL ALL</button>
            <button type="button" id="btn-map-shuffle" class="builder-action-btn" title="Shuffle segments">SHUFFLE</button>
          </div>

          <div class="custom-seg-grid-scroll">
            <div class="custom-seg-grid" id="custom-seg-grid" style="--seg-count: ${this.customMap.length};">
              ${this.customMap.segments
                .map((zone, idx) => {
                  const iconId = getZoneIconId(zone)!;
                  const label = getZoneShortLabel(zone) ?? '';
                  const accent = getZoneAccentHex(zone);
                  return `
                    <button
                      type="button"
                      class="custom-seg-tile${idx === clampedIdx ? ' is-active' : ''}"
                      style="--seg-accent: ${accent};"
                      data-paint-idx="${idx}"
                      aria-label="Segment ${idx + 1} ${label}"
                    >
                      <span class="custom-seg-num">${idx + 1}</span>
                      ${renderBarnIconSvg(iconId, 16)}
                      <span class="custom-seg-lbl">${label}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `
      : `
        <div class="scout-legend">
          ${legendHtml}
        </div>
      `;

    const standingsHtml =
      this.heatIndex > 1
        ? `
          <div class="scout-standings" aria-label="Cup Standings">
            ${[...this.roster]
              .sort((a, b) => b.points - a.points || b.wins - a.wins)
              .map(
                (r) => `
                <span class="standing-pill">
                  <span class="roster-swatch" style="background-color: ${r.accentHex};"></span>
                  ${renderPixelTextSvg(`${r.name} ${r.points}`, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
                </span>
              `,
              )
              .join('')}
          </div>
        `
        : '';

    const backLabel = this.heatIndex === 1 ? 'BACK' : 'MENU';

    this.root.innerHTML = `
      <div class="wood-overlay wood-overlay--screen" id="track-scout-screen" role="region" aria-label="Track Scout">
        <div class="wood-board wood-board--scout${isCustom ? ' is-custom-open' : ''}">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="screen-header screen-header--scout">
            <div class="scout-title-cluster">
              <span class="header-icon">${renderPixelIconSvg('barn', 22)}</span>
              <h1 class="screen-title">
                ${renderPixelTextSvg(`HEAT ${this.heatIndex}/${this.heatsTotal}`, {
                  fill: PALETTE.bootYellowLight,
                  scale: 2,
                  letterSpacing: 2,
                })}
                <span class="sr-only">HEAT ${this.heatIndex} OF ${this.heatsTotal}</span>
              </h1>
            </div>

            <div class="scout-mode-bar" role="group" aria-label="Track Mode">
              <button
                type="button"
                id="btn-mode-random"
                class="scout-mode-btn${!isCustom ? ' is-selected' : ''}"
                aria-pressed="${!isCustom ? 'true' : 'false'}"
              >RANDOM</button>
              <button
                type="button"
                id="btn-mode-custom"
                class="scout-mode-btn${isCustom ? ' is-selected' : ''}"
                aria-pressed="${isCustom ? 'true' : 'false'}"
              >CUSTOM</button>
              ${
                !isCustom
                  ? `
                <button
                  type="button"
                  id="btn-scout-reroll"
                  class="scout-reroll-btn"
                  title="Roll a new random track"
                  aria-label="Reroll Random Track"
                >
                  ${renderBarnIconSvg('dice', 18)}
                  <span>REROLL</span>
                </button>
              `
                  : ''
              }
            </div>
          </div>

          <div class="scout-strip-frame">
            <div class="scout-zone-pins">${markersHtml}</div>
            <canvas id="scout-elevation-canvas" class="scout-elevation-canvas" aria-label="Track Elevation Profile"></canvas>
          </div>

          <div class="scout-info-strip" role="status" aria-live="polite">
            <span id="scout-info-text" class="scout-info-text">
              ${activeZone ? `#${clampedIdx + 1} ${getZoneHint(activeZone.kind)}` : ''}
            </span>
          </div>

          ${customBuilderHtml}

          ${standingsHtml}

          <div class="screen-actions">
            <button type="button" id="btn-scout-back" class="plank-btn plank-btn--nav" aria-label="${backLabel}">
              ${renderWoodenPlankSvg(backLabel, 'left', false)}
              <span class="sr-only">${backLabel}</span>
            </button>
            <button type="button" id="btn-scout-build" class="plank-btn plank-btn--nav" aria-label="Build">
              ${renderWoodenPlankSvg('BUILD', 'play', true)}
              <span class="sr-only">BUILD</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const canvas = this.root.querySelector<HTMLCanvasElement>('#scout-elevation-canvas');
    if (canvas) {
      renderElevationStripToCanvas(canvas, this.track, this.activeMiddleIdx);
      this.resizeObserver = new ResizeObserver(() => {
        renderElevationStripToCanvas(canvas, this.track, this.activeMiddleIdx);
      });
      this.resizeObserver.observe(canvas);

      const inspectCanvasPoint = (clientX: number, playClick: boolean): void => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0) return;
        const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const wx = frac * this.track.worldEndX;
        const mZones = this.getMiddleZones();
        let foundIdx = -1;
        for (let i = 0; i < mZones.length; i++) {
          const z = mZones[i]!;
          if (wx >= z.startX && wx <= z.endX) {
            foundIdx = i;
            break;
          }
        }
        if (foundIdx >= 0 && foundIdx !== this.activeMiddleIdx) {
          this.activeMiddleIdx = foundIdx;
          this.syncActiveSegmentHighlight();
          if (playClick) foleyAudio.playPegClick();
        }
      };

      canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') inspectCanvasPoint(e.clientX, false);
      });
      canvas.addEventListener('click', (e) => {
        inspectCanvasPoint(e.clientX, true);
      });
    }

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector('#btn-mode-random')?.addEventListener('click', () => {
      this.setMode('random');
    });
    this.root.querySelector('#btn-mode-custom')?.addEventListener('click', () => {
      this.setMode('custom');
    });
    this.root.querySelector('#btn-scout-reroll')?.addEventListener('click', () => {
      foleyAudio.playDiceRoll();
      this.track = this.callbacks.onRerollRandom();
      this.activeMiddleIdx = 0;
      this.render();
    });

    // Numbered segment badges above cross-section
    this.root.querySelectorAll<HTMLButtonElement>('[data-scout-seg]').forEach((btn) => {
      const idx = Number(btn.dataset.scoutSeg);
      btn.addEventListener('pointerenter', () => {
        if (idx !== this.activeMiddleIdx) {
          this.activeMiddleIdx = idx;
          this.syncActiveSegmentHighlight();
        }
      });
      btn.addEventListener('click', () => {
        this.activeMiddleIdx = idx;
        this.syncActiveSegmentHighlight();
        foleyAudio.playPegClick();
      });
    });

    // Random legend chips jump to first matching segment
    this.root.querySelectorAll<HTMLButtonElement>('[data-legend-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zoneKind = btn.dataset.legendZone as TerrainZoneKind;
        const mZones = this.getMiddleZones();
        const found = mZones.findIndex((z) => z.kind === zoneKind);
        if (found >= 0) {
          this.activeMiddleIdx = found;
          this.syncActiveSegmentHighlight();
          foleyAudio.playPegClick();
        }
      });
    });

    // Custom Builder Controls
    this.root.querySelectorAll<HTMLButtonElement>('[data-map-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const len = Number(btn.dataset.mapLen) as TrackLengthOption;
        this.setLength(len);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-map-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const shape = btn.dataset.mapShape as TrackShape;
        this.setShape(shape);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-map-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.mapPreset as MapPresetId;
        this.applyPreset(presetId);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-brush-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zone = btn.dataset.brushZone as TerrainZoneKind;
        this.activeBrush = zone;
        foleyAudio.playPegClick();
        this.root.querySelectorAll<HTMLButtonElement>('[data-brush-zone]').forEach((b) => {
          const sel = b.dataset.brushZone === zone;
          b.classList.toggle('is-selected', sel);
          b.setAttribute('aria-pressed', sel ? 'true' : 'false');
        });
        const infoEl = this.root.querySelector<HTMLElement>('#scout-info-text');
        if (infoEl) {
          infoEl.textContent = `BRUSH: ${getZoneHint(zone)}`;
        }
      });
    });

    this.root.querySelector('#btn-map-fill')?.addEventListener('click', () => {
      this.fillAllWithBrush();
    });
    this.root.querySelector('#btn-map-shuffle')?.addEventListener('click', () => {
      this.shuffleCustomSegments();
    });

    // Fast tap & drag brush-painting on segment tiles
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    const segGrid = this.root.querySelector<HTMLElement>('#custom-seg-grid');
    if (segGrid) {
      segGrid.addEventListener('pointerdown', (e) => {
        const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-paint-idx]');
        if (!target) return;
        this.painting = true;
        this.lastPaintedIdx = -1;
        this.paintSegmentInPlace(Number(target.dataset.paintIdx));
      });

      segGrid.addEventListener('pointermove', (e) => {
        if (!this.painting) return;
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const tile = el?.closest<HTMLElement>('[data-paint-idx]');
        if (tile) {
          this.paintSegmentInPlace(Number(tile.dataset.paintIdx));
        }
      });

      window.addEventListener('pointerup', this.onWindowPointerUp);
      segGrid.addEventListener('pointercancel', this.onWindowPointerUp);
    }

    this.root.querySelector('#btn-scout-back')?.addEventListener('click', () => {
      foleyAudio.playCardSlide();
      this.callbacks.onBack();
    });
    this.root.querySelector('#btn-scout-build')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onBuild();
    });
  }

  public destroy(): void {
    this.painting = false;
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.root.innerHTML = '';
  }
}
