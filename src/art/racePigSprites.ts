import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import type { PigArchetypeId } from '../race/archetypes';
import { PixelBuffer } from './pixelBuffer';

export interface RacePigSpriteSet {
  frames: Record<PigArchetypeId, Texture[]>;
  rocketFlameFrames: Texture[];
  hopperLeapFrame: Texture;
  particles: {
    mud: Texture;
    dust: Texture;
    spark: Texture;
    smoke: Texture;
    straw: Texture;
  };
}

function makeNearestTex(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Generates a crisp 32x32 side-view racing pig frame for each of the 4 Milestone 2 archetypes:
 * - trotter: Red Bandana
 * - rocket: Blue Goggles + Rear Rocket Pack
 * - hopper: Yellow Boots + Brass Spring Coils
 * - roller: Green Riveted Helmet + Compact Stocky Body
 */
function buildRacePigFrame(id: PigArchetypeId, frameIdx: number, leaping = false): Texture {
  const buf = new PixelBuffer(32, 32);

  const bob = leaping ? -2 : frameIdx === 1 || frameIdx === 3 ? -1 : 0;
  const strideA = leaping ? 2 : frameIdx === 0 ? -2 : frameIdx === 2 ? 2 : 0;
  const strideB = -strideA;
  const isRoller = id === 'roller';

  // 1) Legs / Hooves / Boots / Springs
  const legs: ReadonlyArray<{ x: number; y: number; back: boolean }> = isRoller
    ? [
        { x: 10 + Math.round(strideB * 0.5), y: 22, back: true },
        { x: 13 + Math.round(strideA * 0.5), y: 23, back: false },
        { x: 18 + Math.round(strideB * 0.5), y: 22, back: true },
        { x: 20 + Math.round(strideA * 0.5), y: 23, back: false },
      ]
    : [
        { x: 8 + strideB, y: 21, back: true },
        { x: 11 + strideA, y: 22, back: false },
        { x: 18 + strideB, y: 21, back: true },
        { x: 21 + strideA, y: 22, back: false },
      ];

  for (const leg of legs) {
    const lx = leg.x;
    const ly = leg.y + bob;
    if (id === 'hopper') {
      // Bright Yellow Boots + brass spring coils underneath!
      buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      buf.fillRect(lx, ly + 3, 4, 2, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      if (!leg.back) {
        buf.set(lx, ly, PALETTE.bootYellowLight);
        buf.set(lx + 1, ly + 3, PALETTE.bootYellowLight);
      }
      // Visible spring coil struts when leaping or crouched
      if (!leg.back) {
        const coilY = ly + 5;
        buf.fillRect(lx, coilY, 3, 1, PALETTE.goggleRim);
        if (leaping) {
          buf.set(lx + 1, coilY + 1, PALETTE.ironLight);
          buf.fillRect(lx, coilY + 2, 3, 1, PALETTE.goggleRim);
        }
      }
    } else {
      buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.pigDeep : PALETTE.pigShadow);
      buf.fillRect(lx, ly + 3, 3, 2, PALETTE.woodDeep);
    }
  }

  // 2) Curly pig tail
  const tailY = 16 + bob + (frameIdx % 2);
  buf.set(isRoller ? 6 : 5, tailY, PALETTE.pigShadow);
  buf.set(isRoller ? 5 : 4, tailY - 1, PALETTE.pigPink);
  buf.set(isRoller ? 6 : 5, tailY - 2, PALETTE.pigHighlight);
  buf.set(isRoller ? 7 : 6, tailY - 1, PALETTE.pigPink);

  // 3) Plump pig body & head
  if (isRoller) {
    // Stockier, rounder heavyweight roller pig
    buf.fillEllipse(15, 17 + bob, 8, 7, PALETTE.pigPink);
    buf.fillEllipse(20, 16 + bob, 5, 5, PALETTE.pigPink);
    buf.fillEllipse(15, 13 + bob, 6, 2, PALETTE.pigHighlight);
    buf.fillEllipse(15, 22 + bob, 7, 2, PALETTE.pigShadow);
  } else {
    buf.fillEllipse(14, 17 + bob, 8, 6, PALETTE.pigPink);
    buf.fillEllipse(21, 16 + bob, 5, 5, PALETTE.pigPink);
    buf.fillEllipse(14, 13 + bob, 6, 2, PALETTE.pigHighlight);
    buf.fillEllipse(20, 12 + bob, 3, 2, PALETTE.pigHighlight);
    buf.fillEllipse(14, 21 + bob, 7, 2, PALETTE.pigShadow);
    buf.fillEllipse(20, 20 + bob, 4, 2, PALETTE.pigShadow);
  }

  // 4) Snout on right
  const snoutX = isRoller ? 24 : 25;
  buf.fillRect(snoutX, 15 + bob, 4, 4, PALETTE.pigPink);
  buf.fillRect(snoutX, 15 + bob, 3, 1, PALETTE.pigHighlight);
  buf.fillRect(snoutX, 18 + bob, 4, 1, PALETTE.pigShadow);

  // 5) Ears (hidden beneath helmet on roller)
  if (!isRoller) {
    const earDip = frameIdx === 2 ? -1 : 0;
    buf.fillRect(17, 10 + bob + earDip, 3, 3, PALETTE.pigPink);
    buf.set(18, 11 + bob + earDip, PALETTE.pigDeep);
    buf.fillRect(21, 10 + bob, 3, 3, PALETTE.pigHighlight);
    buf.set(22, 11 + bob, PALETTE.pigShadow);
  }

  // 6) Signature Archetype Gear (distinct color & silhouette!)
  if (id === 'trotter') {
    // RED BANDANA around neck/shoulders + fluttering tails
    buf.fillRect(16, 12 + bob, 5, 7, PALETTE.barnRed);
    buf.fillRect(17, 12 + bob, 3, 2, PALETTE.barnRedLight);
    buf.fillRect(16, 18 + bob, 5, 2, PALETTE.barnRedDark);
    const flutter = frameIdx % 2;
    buf.fillRect(11, 12 + bob + flutter, 5, 2, PALETTE.barnRed);
    buf.fillRect(9, 13 + bob + flutter, 3, 2, PALETTE.barnRedLight);
    buf.fillRect(12, 14 + bob + flutter, 3, 1, PALETTE.barnRedDark);
  } else if (id === 'rocket') {
    // BLUE ROCKET PACK strapped to back + leather belly harness
    buf.fillRect(12, 13 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(17, 13 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(7, 8 + bob, 11, 5, PALETTE.rocketWhite);
    buf.fillRect(7, 11 + bob, 11, 2, PALETTE.rocketGrey);
    // Steel-blue nosecone & fins matching Blue Goggles color theme
    buf.fillRect(18, 8 + bob, 3, 5, PALETTE.goggleBlue);
    buf.fillRect(21, 9 + bob, 2, 3, PALETTE.goggleBlueLight);
    buf.fillRect(6, 6 + bob, 3, 2, PALETTE.goggleBlue);
    buf.fillRect(6, 13 + bob, 3, 2, PALETTE.goggleBlueDark);
    // Exhaust nozzle
    buf.fillRect(5, 9 + bob, 2, 3, PALETTE.ironDark);
  } else if (id === 'hopper') {
    // YELLOW BOOTS + compact yellow-trimmed spring saddle belt
    buf.fillRect(12, 12 + bob, 6, 9, PALETTE.bootYellow);
    buf.fillRect(13, 12 + bob, 4, 2, PALETTE.bootYellowLight);
    buf.fillRect(12, 19 + bob, 6, 2, PALETTE.bootYellowDark);
    buf.fillRect(14, 14 + bob, 2, 4, PALETTE.woodDark);
  } else if (id === 'roller') {
    // GREEN RIVETED HELMET crowning top/back of head & forehead
    buf.fillEllipse(18, 12 + bob, 7, 5, PALETTE.helmetGreen);
    buf.fillEllipse(18, 10 + bob, 5, 2, PALETTE.helmetGreenLight);
    buf.fillRect(12, 13 + bob, 13, 2, PALETTE.helmetGreenDark);
    // Helmet racing stripe & iron rivet dots
    buf.fillRect(16, 8 + bob, 3, 5, PALETTE.creamMid);
    buf.set(14, 12 + bob, PALETTE.ironLight);
    buf.set(22, 12 + bob, PALETTE.ironLight);
    // Chin strap
    buf.fillRect(19, 15 + bob, 1, 5, PALETTE.woodDeep);
  }

  // Crisp 1px Style A dark outline around the entire sprite
  buf.applyOutline(PALETTE.outline);

  // Face details drawn cleanly over outline
  buf.set(snoutX + 1, 16 + bob, PALETTE.outline);
  buf.set(snoutX + 3, 16 + bob, PALETTE.outline);

  if (id === 'rocket') {
    // Iconic BLUE AVIATOR GOGGLES over eyes
    buf.fillRect(20, 13 + bob, 6, 4, PALETTE.outline);
    buf.fillRect(21, 14 + bob, 4, 2, PALETTE.goggleBlueLight);
    buf.set(21, 14 + bob, PALETTE.creamLight);
    buf.set(24, 15 + bob, PALETTE.goggleBlueDark);
    buf.fillRect(16, 14 + bob, 4, 1, PALETTE.woodDeep);
  } else {
    const eyeX = isRoller ? 22 : 23;
    const eyeY = isRoller ? 15 : 14;
    buf.fillRect(eyeX, eyeY + bob, 2, 2, PALETTE.outline);
    buf.set(eyeX, eyeY + bob, PALETTE.creamLight);
  }

  // Determined little snout smile
  buf.set(snoutX, 19 + bob, PALETTE.outline);

  return makeNearestTex(buf);
}

function buildRocketFlameFrame(variant: number): Texture {
  const buf = new PixelBuffer(14, 10);
  const len = variant === 0 ? 11 : variant === 1 ? 8 : 13;
  const startX = 14 - len;
  // Outer orange flame
  buf.fillRect(startX + 1, 2, len - 1, 6, PALETTE.flameOrange);
  buf.fillRect(startX, 3, len, 4, PALETTE.flameOrange);
  // Inner bright yellow core
  buf.fillRect(startX + 3, 3, Math.max(2, len - 4), 4, PALETTE.flameYellow);
  buf.fillRect(startX + 5, 4, Math.max(2, len - 6), 2, PALETTE.creamLight);
  buf.applyOutline(PALETTE.outline);
  return makeNearestTex(buf);
}

function buildChunkyParticle(fillHex: string, lightHex: string, outlineHex: string, size = 5): Texture {
  const buf = new PixelBuffer(size, size);
  buf.fillRect(1, 1, size - 2, size - 2, fillHex);
  buf.set(1, 1, lightHex);
  buf.applyOutline(outlineHex);
  return makeNearestTex(buf);
}

export function createRacePigSpriteSet(): RacePigSpriteSet {
  const ids: readonly PigArchetypeId[] = ['trotter', 'rocket', 'hopper', 'roller'];
  const frames = {} as Record<PigArchetypeId, Texture[]>;

  for (const id of ids) {
    frames[id] = [0, 1, 2, 3].map((f) => buildRacePigFrame(id, f, false));
  }

  return {
    frames,
    rocketFlameFrames: [0, 1, 2].map((v) => buildRocketFlameFrame(v)),
    hopperLeapFrame: buildRacePigFrame('hopper', 1, true),
    particles: {
      mud: buildChunkyParticle(PALETTE.mudDark, PALETTE.mudLight, PALETTE.outline, 5),
      dust: buildChunkyParticle(PALETTE.creamDark, PALETTE.creamLight, PALETTE.woodDark, 4),
      spark: buildChunkyParticle(PALETTE.flameOrange, PALETTE.flameYellow, PALETTE.outline, 4),
      smoke: buildChunkyParticle(PALETTE.puddleMid, PALETTE.puddleLight, PALETTE.ironDark, 5),
      straw: buildChunkyParticle(PALETTE.hayMid, PALETTE.hayLight, PALETTE.woodDeep, 5),
    },
  };
}
