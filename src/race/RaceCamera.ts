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
      const leader = byLead[0]!;
      const frontX = leader.body.position.x;

      // Weight firmly around the leading group (1st-2nd or tight front battle cluster).
      // Never drift backward to chase a lagging straggler far behind the leader!
      const baseWeights = [0.64, 0.26, 0.10, 0.0];
      const maxClusterGap = isPortrait ? 135 : 195;
      let wSum = 0;
      let weightedX = 0;
      let weightedY = 0;
      let weightedVx = 0;
      let clusterBackX = frontX;

      for (let i = 0; i < byLead.length; i++) {
        const pig = byLead[i]!;
        const baseW = baseWeights[i] ?? 0;
        if (baseW <= 0) continue;
        const behind = Math.max(0, frontX - pig.body.position.x);
        const proximity = i === 0 ? 1 : Math.max(0, 1 - behind / maxClusterGap);
        const w = baseW * proximity;
        if (w <= 0.001) continue;
        weightedX += pig.body.position.x * w;
        weightedY += pig.body.position.y * w;
        weightedVx += Math.max(0, pig.body.velocity.x) * w;
        wSum += w;
        if (pig.body.position.x < clusterBackX) {
          clusterBackX = pig.body.position.x;
        }
      }

      const packX = weightedX / Math.max(0.001, wSum);
      const packY = weightedY / Math.max(0.001, wSum);
      const packVx = weightedVx / Math.max(0.001, wSum);

      // Subtle dynamic zoom-out based ONLY on the active front battle cluster
      const spreadX = Math.max(0, frontX - clusterBackX);
      const maxZoom = isPortrait ? 0.96 : 1.0;
      const minZoom = isPortrait ? 0.76 : 0.80;
      const desiredSpreadZoom = (logicalViewW * 0.56) / Math.max(120, spreadX + 155);
      targetZoom = Math.max(minZoom, Math.min(maxZoom, desiredSpreadZoom));

      // Smooth velocity lookahead so upcoming hills, mud & ramps are clearly visible
      const visibleW = logicalViewW / targetZoom;
      const leadScale = isPortrait ? 14 : 22;
      const lead = Math.max(24, Math.min(visibleW * 0.18, packVx * leadScale + 20));
      targetX = packX + lead;

      // Hard framing clamp: keep the leader cleanly inside 25%-55% of screen width!
      // screenFrac = 0.5 + (frontX - targetX) / visibleW
      // <= 0.55 => targetX >= frontX - 0.05 * visibleW
      // >= 0.25 => targetX <= frontX + 0.25 * visibleW
      const minTargetX = frontX - visibleW * 0.05;
      const maxTargetX = frontX + visibleW * 0.25;
      targetX = Math.max(minTargetX, Math.min(maxTargetX, targetX));

      const groundY = sampleHeightAt(this.track.samples, this.track.sampleStep, targetX);
      targetY = packY * 0.42 + (groundY - 36) * 0.58;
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
