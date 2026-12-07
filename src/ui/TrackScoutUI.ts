import { PixelBuffer } from '../art/pixelBuffer';
import { foleyAudio } from '../audio/foley';
import type { CupRacerState } from '../game/matchState';
import { PALETTE } from '../palette';
import { sampleHeightAt, type TrackData } from '../race/TrackGenerator';
import { getZoneIconId, renderBarnIconSvg } from './barnIcons';
import {
  renderPixelIconSvg,
  renderPixelTextSvg,
  renderWoodenPlankSvg,
} from './pixelSvg';

export interface TrackScoutCallbacks {
  readonly onBack: () => void;
  readonly onBuild: () => void;
}

/**
 * Renders a crisp pixel mini-elevation strip of the upcoming seeded track
 * onto an integer-grid PixelBuffer so all players can scout hills, mud, ramps, hay, and oil together.
 */
function renderElevationStripToCanvas(canvas: HTMLCanvasElement, track: TrackData): void {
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

  for (let px = 0; px < W; px++) {
    const wx = (px / (W - 1)) * spanX;
    const wy = sampleHeightAt(track.samples, track.sampleStep, wx);
    const idx = Math.max(0, Math.min(track.samples.length - 1, Math.floor(wx / track.sampleStep)));
    const surf = track.samples[idx]!.surface;

    // Map elevation cleanly into middle-lower strip [20..46]
    const normY = (wy - track.minY) / spanY;
    const gy = Math.round(20 + normY * 26);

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
                  ? PALETTE.ironLight
                  : surf === 'oil'
                    ? PALETTE.oilDark
                    : PALETTE.mudLight;
        buf.set(px, py, crust);
      } else {
        buf.set(px, py, depth < 12 ? PALETTE.mudMid : PALETTE.woodDark);
      }
    }
  }

  // Start line & finish line vertical wooden post ticks
  const startPx = Math.round((track.gateX / spanX) * (W - 1));
  const finishPx = Math.round((track.finishX / spanX) * (W - 1));
  buf.fillRect(startPx, 8, 2, H - 8, PALETTE.barnRedLight);
  buf.fillRect(finishPx, 8, 2, H - 8, PALETTE.creamLight);

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), W, H), 0, 0);
  }
}

/**
 * TRACK_SCOUT — Shared Screen before passing the device:
 * Shows HEAT X/Y, crisp pixel mini-elevation strip with zone marker icons,
 * cumulative standings on Heat 2+, and the BUILD plank button.
 */
export class TrackScoutUI {
  private readonly root: HTMLElement;
  private readonly track: TrackData;
  private readonly heatIndex: number;
  private readonly heatsTotal: number;
  private readonly roster: readonly CupRacerState[];
  private readonly callbacks: TrackScoutCallbacks;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    root: HTMLElement,
    track: TrackData,
    heatIndex: number,
    heatsTotal: number,
    roster: readonly CupRacerState[],
    callbacks: TrackScoutCallbacks,
  ) {
    this.root = root;
    this.track = track;
    this.heatIndex = heatIndex;
    this.heatsTotal = heatsTotal;
    this.roster = roster;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    // Build iconic zone markers along the elevation strip (up to 8 evenly spaced key zones)
    const middleZones = this.track.zones.filter((z) => getZoneIconId(z.kind) !== null);
    const markersHtml = middleZones
      .map((zone) => {
        const iconId = getZoneIconId(zone.kind);
        if (!iconId) return '';
        const midX = (zone.startX + zone.endX) * 0.5;
        const pct = Math.max(6, Math.min(94, (midX / Math.max(1, this.track.worldEndX)) * 100));
        return `
          <span class="scout-zone-pin" style="left: ${pct.toFixed(1)}%;" aria-hidden="true">
            ${renderBarnIconSvg(iconId, 18)}
          </span>
        `;
      })
      .join('');

    // Summarize distinct zone counts cleanly with crisp 1-word labels + icons
    const counts = {
      rolling_hills: 0,
      mud_pit: 0,
      jump_ramp: 0,
      cobble_hay: 0,
      oil_slope: 0,
    };
    for (const z of middleZones) {
      if (z.kind in counts) {
        counts[z.kind as keyof typeof counts] += 1;
      }
    }

    const legendEntries: ReadonlyArray<{ icon: string; label: string; count: number }> = [
      { icon: 'zone-hill', label: 'HILL', count: counts.rolling_hills },
      { icon: 'zone-mud', label: 'MUD', count: counts.mud_pit },
      { icon: 'zone-ramp', label: 'RAMP', count: counts.jump_ramp },
      { icon: 'zone-hay', label: 'HAY', count: counts.cobble_hay },
      { icon: 'zone-oil', label: 'OIL', count: counts.oil_slope },
    ];

    const legendHtml = legendEntries
      .map(
        (e) => `
        <span class="scout-legend-chip">
          ${renderBarnIconSvg(e.icon, 18)}
          ${renderPixelTextSvg(`${e.label} ${e.count}`, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
        </span>
      `,
      )
      .join('');

    const standingsHtml =
      this.heatIndex > 1
        ? `
          <div class="scout-standings" aria-label="Cup Standings">
            ${[...this.roster]
              .sort((a, b) => b.points - a.points)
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
        <div class="wood-board wood-board--scout">
          <span class="nail nail--tl" aria-hidden="true"></span>
          <span class="nail nail--tr" aria-hidden="true"></span>
          <span class="nail nail--bl" aria-hidden="true"></span>
          <span class="nail nail--br" aria-hidden="true"></span>

          <div class="screen-header screen-header--scout">
            <span class="header-icon">${renderPixelIconSvg('barn', 24)}</span>
            <h1 class="screen-title">
              ${renderPixelTextSvg(`HEAT ${this.heatIndex}/${this.heatsTotal}`, {
                fill: PALETTE.bootYellowLight,
                scale: 2,
                letterSpacing: 2,
              })}
              <span class="sr-only">HEAT ${this.heatIndex} OF ${this.heatsTotal}</span>
            </h1>
            <span class="header-icon">${renderPixelIconSvg('flag', 24)}</span>
          </div>

          <div class="scout-strip-frame">
            <div class="scout-zone-pins">${markersHtml}</div>
            <canvas id="scout-elevation-canvas" class="scout-elevation-canvas" aria-label="Track Elevation Profile"></canvas>
          </div>

          <div class="scout-legend">
            ${legendHtml}
          </div>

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
      renderElevationStripToCanvas(canvas, this.track);
      this.resizeObserver = new ResizeObserver(() => {
        renderElevationStripToCanvas(canvas, this.track);
      });
      this.resizeObserver.observe(canvas);
    }

    this.root.querySelector('#btn-scout-back')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onBack();
    });
    this.root.querySelector('#btn-scout-build')?.addEventListener('click', () => {
      foleyAudio.playBoardThud();
      this.callbacks.onBuild();
    });
  }

  public destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.root.innerHTML = '';
  }
}
