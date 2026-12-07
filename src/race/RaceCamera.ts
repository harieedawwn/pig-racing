import { sampleHeightAt, type TrackData } from './TrackGenerator.ts';
import type { PigSimState } from './RaceSimulation.ts';

export type CameraFocusMode = 'pack' | 0 | 1 | 2 | 3;

export interface CameraViewState {
  /** World-space center X currently framed */
  readonly x: number;
  /** World-space center Y currently framed */
  readonly y: number;
  /** Dynamic zoom scale (clamped so pigs stay crisp & readable) */
  readonly zoom: number;
  readonly mode: CameraFocusMode;
}

/**
 * Smart dynamic side-scrolling race camera:
 * - Tracks the active racing pack weighted toward the front contested cluster
 * - Leads smoothly ahead in movement direction so players see hills, mud, & ramps coming
 * - Subtle zoom-out when pigs spread apart (clamped so pigs never become tiny specks)
 * - Supports cycling focus between PACK and individual pigs 1–4
 */
export class RaceCamera {
  public x: number;
  public y: number;
  public zoom = 1.0;
  public mode: CameraFocusMode = 'pack';

  private readonly track: TrackData;

  constructor(track: TrackData) {
    this.track = track;
    this.x = track.gateX + 40;
    this.y = sampleHeightAt(track.samples, track.sampleStep, this.x) - 34;
  }

  public setMode(mode: CameraFocusMode): void {
    this.mode = mode;
  }

  public cycleMode(pigCount = 4): CameraFocusMode {
    const maxIdx = Math.max(0, Math.min(3, pigCount - 1));
    if (this.mode === 'pack') {
      this.mode = 0;
    } else if (this.mode < maxIdx) {
      this.mode = (this.mode + 1) as 1 | 2 | 3;
    } else {
      this.mode = 'pack';
    }
    return this.mode;
  }

  public update(
    dtSec: number,
    pigs: readonly PigSimState[],
    logicalViewW: number,
    logicalViewH: number,
    isPortrait: boolean,
  ): CameraViewState {
    if (pigs.length === 0) {
      return { x: this.x, y: this.y, zoom: this.zoom, mode: this.mode };
    }

    let targetX = this.x;
    let targetY = this.y;
    let targetZoom = isPortrait ? 0.94 : 1.0;

    if (this.mode !== 'pack') {
      const pig = pigs[this.mode] ?? pigs[0]!;
      targetZoom = isPortrait ? 0.96 : 1.04;
      const visibleW = logicalViewW / targetZoom;
      // Place focused pig comfortably around ~35%-42% from left edge (so ~58%-65% ahead is visible!)
      const desiredLead = visibleW * (isPortrait ? 0.08 : 0.13);
      const speedExtra = Math.max(0, Math.min(visibleW * 0.05, pig.body.velocity.x * 3.5));
      const maxSafeLead = visibleW * 0.18;
      const lead = Math.min(maxSafeLead, desiredLead + speedExtra);
      targetX = pig.body.position.x + lead;
      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, pig.body.position.x + 28);
      targetY = pig.body.position.y * 0.5 + (groundY - 34) * 0.5;
    } else {
      // Focus on active racing pack (prefer unfinished pigs while race is running)
      const active = pigs.filter((p) => !p.finished);
      const pool = active.length > 0 ? active : [...pigs];
      const byLead = [...pool].sort((a, b) => b.body.position.x - a.body.position.x);

      // Weight strongly toward the front/contested cluster
      const weights = [0.46, 0.30, 0.16, 0.08];
      let wSum = 0;
      let weightedX = 0;
      let weightedY = 0;
      let weightedVx = 0;

      for (let i = 0; i < byLead.length; i++) {
        const pig = byLead[i]!;
        const w = weights[i] ?? 0.08;
        weightedX += pig.body.position.x * w;
        weightedY += pig.body.position.y * w;
        weightedVx += Math.max(0, pig.body.velocity.x) * w;
        wSum += w;
      }

      const packX = weightedX / Math.max(0.001, wSum);
      const packY = weightedY / Math.max(0.001, wSum);
      const packVx = weightedVx / Math.max(0.001, wSum);

      // Smooth velocity lookahead so upcoming jumps & mud pits are clearly visible
      const leadScale = isPortrait ? 14 : 24;
      const lead = Math.max(26, Math.min(isPortrait ? 64 : 96, packVx * leadScale + 22));
      targetX = packX + lead;

      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, targetX);
      targetY = packY * 0.42 + (groundY - 36) * 0.58;

      // Subtle dynamic zoom-out based on top-3 pack spread (clamped to stay crisp & readable!)
      const frontX = byLead[0]!.body.position.x;
      const clusterBack = byLead[Math.min(2, byLead.length - 1)]!.body.position.x;
      const spreadX = Math.max(0, frontX - clusterBack);
      const maxZoom = isPortrait ? 0.96 : 1.0;
      const minZoom = isPortrait ? 0.72 : 0.76;
      const desiredSpreadZoom = (logicalViewW * 0.58) / Math.max(120, spreadX + 160);
      targetZoom = Math.max(minZoom, Math.min(maxZoom, desiredSpreadZoom));

      // Keep the leading pig comfortably inside the right edge even during breakaways on portrait phones
      const halfVisW = (logicalViewW * 0.5) / targetZoom;
      const leaderRightMargin = isPortrait ? 52 : 76;
      const minTargetForLeader = frontX - Math.max(24, halfVisW - leaderRightMargin);
      if (targetX < minTargetForLeader) {
        targetX = minTargetForLeader;
      }
    }

    // Clamp zoom & horizontal bounds cleanly inside extended [-512, worldEndX + 512] terrain
    // so NO viewport (Desktop, Portrait, Landscape, or ultra-wide) ever reveals an exposed cliff edge!
    const halfVisibleW = (logicalViewW * 0.5) / targetZoom;
    const terrainLeftEdge = -440;
    const terrainRightEdge = this.track.worldEndX + 440;
    const minCamX = Math.max(40, terrainLeftEdge + halfVisibleW);
    const maxCamX = Math.max(minCamX, terrainRightEdge - halfVisibleW);
    targetX = Math.max(minCamX, Math.min(maxCamX, targetX));

    // Keep terrain cleanly framed slightly below vertical center (giving sky & HUD breathing room)
    const verticalBias = isPortrait ? -18 : -10;
    targetY += verticalBias;

    const minCamY = this.track.minY - logicalViewH * 0.35;
    const maxCamY = this.track.maxY + 20;
    targetY = Math.max(minCamY, Math.min(maxCamY, targetY));

    // Frame-rate independent exponential damping (zero jitter)
    const posLerp = 1 - Math.exp(-5.8 * dtSec);
    const zoomLerp = 1 - Math.exp(-3.2 * dtSec);

    this.x += (targetX - this.x) * posLerp;
    this.y += (targetY - this.y) * posLerp;
    this.zoom += (targetZoom - this.zoom) * zoomLerp;

    return {
      x: this.x,
      y: this.y,
      zoom: this.zoom,
      mode: this.mode,
    };
  }
}
