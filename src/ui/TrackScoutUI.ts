import { PixelBuffer } from '../art/pixelBuffer';
import { foleyAudio } from '../audio/foley';
import type { CupRacerState } from '../game/matchState';
import { PALETTE } from '../palette';
import {
  getZoneShortLabel,
  sampleHeightAt,
  type TerrainZoneKind,
  type TrackData,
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
}

/**
 * Renders a crisp 1:1 square-pixel mini-elevation strip of the upcoming seeded track
 * including hills, mud, ramps, hay, oil, low overpass roofs, wind zones, and shallow streams.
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
  const toGy = (wy: number): number => Math.round(20 + ((wy - track.minY) / spanY) * 26);

  // Wind zone upper-air gusts in sky
  for (const wz of track.windZones) {
    const x0 = Math.round((wz.startX / spanX) * (W - 1));
    const x1 = Math.round((wz.endX / spanX) * (W - 1));
    for (let gx = x0 + 2; gx < x1 - 4; gx += 10) {
      buf.fillRect(gx, 10, 6, 1, PALETTE.creamLight);
      buf.fillRect(gx + 3, 15, 5, 1, PALETTE.puddleLight);
    }
  }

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
                  ? PALETTE.ironLight
                  : surf === 'oil'
                    ? PALETTE.oilDark
                    : surf === 'stream'
                      ? PALETTE.goggleBlueLight
                      : PALETTE.mudLight;
        buf.set(px, py, crust);
      } else {
        buf.set(px, py, depth < 12 ? PALETTE.mudMid : PALETTE.woodDark);
      }
    }
  }

  // Draw crisp red barn-roof Overpass beams hovering above their segments!
  for (const op of track.overpasses) {
    const x0 = Math.round((op.startX / spanX) * (W - 1));
    const x1 = Math.round((op.endX / spanX) * (W - 1));
    const gy = toGy(op.groundY);
    const roofY = Math.max(8, gy - 11);
    buf.fillRect(x0, roofY, Math.max(4, x1 - x0), 4, PALETTE.outline);
    buf.fillRect(x0 + 1, roofY + 1, Math.max(2, x1 - x0 - 2), 2, PALETTE.barnRedLight);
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
 * Shows HEAT X/Y, crisp 1:1 square-pixel mini-elevation strip with all 10 zone markers,
 * zone counts (including LOW, WIND, STREAM), cumulative standings on Heat 2+, and BUILD plank.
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
    const middleZones = this.track.zones.filter((z) => getZoneIconId(z.kind) !== null);
    const markersHtml = middleZones
      .map((zone) => {
        const iconId = getZoneIconId(zone.kind);
        if (!iconId) return '';
        const midX = (zone.startX + zone.endX) * 0.5;
        const pct = Math.max(5, Math.min(95, (midX / Math.max(1, this.track.worldEndX)) * 100));
        return `
          <span class="scout-zone-pin" style="left: ${pct.toFixed(1)}%;" aria-hidden="true">
            ${renderBarnIconSvg(iconId, 16)}
          </span>
        `;
      })
      .join('');

    const zoneTypes: readonly TerrainZoneKind[] = [
      'rolling_hills',
      'mud_pit',
      'jump_ramp',
      'cobble_hay',
      'oil_slope',
      'overpass',
      'wind',
      'stream',
    ];
    const counts = new Map<TerrainZoneKind, number>();
    for (const z of middleZones) {
      counts.set(z.kind, (counts.get(z.kind) ?? 0) + 1);
    }

    const legendHtml = zoneTypes
      .filter((k) => (counts.get(k) ?? 0) > 0)
      .map((k) => {
        const icon = getZoneIconId(k)!;
        const label = getZoneShortLabel(k) ?? '';
        const count = counts.get(k) ?? 0;
        return `
          <span class="scout-legend-chip">
            ${renderBarnIconSvg(icon, 16)}
            ${renderPixelTextSvg(`${label} ${count}`, { fill: PALETTE.creamLight, scale: 1, letterSpacing: 1 })}
          </span>
        `;
      })
      .join('');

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
      foleyAudio.playCardSlide();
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
