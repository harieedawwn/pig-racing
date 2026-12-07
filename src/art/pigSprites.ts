import { Texture } from 'pixi.js';
import { PALETTE } from '../palette';
import { PixelBuffer } from './pixelBuffer';

export type PigGearType = 'rocket' | 'boots' | 'goggles' | 'bandana';

export interface PigSpriteSet {
  frames: Record<PigGearType, Texture[]>;
  mudParticle: Texture;
  dustParticle: Texture;
  sparkParticle: Texture;
}

function makeTex(buf: PixelBuffer): Texture {
  const tex = Texture.from(buf.toCanvas());
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Generates one 32x32 pixel-art pig frame facing RIGHT.
 * Flipping scale.x = -1 cleanly faces the pig LEFT.
 */
function buildPigFrame(gear: PigGearType, frameIdx: number): Texture {
  const buf = new PixelBuffer(32, 32);

  // Subtle vertical trot bob (0 or -1px)
  const bob = frameIdx === 1 || frameIdx === 3 ? -1 : 0;
  const earTwitch = frameIdx === 2 ? -1 : 0;
  const tailUp = frameIdx === 0 || frameIdx === 3 ? 0 : 1;

  // Ground shadow directly beneath hooves (rendered cleanly inside sprite)
  buf.fillEllipse(15, 29, 9, 2, PALETTE.outline, 105);

  // 1) Legs (trot cycle: front & back alternating stride)
  const strideA = frameIdx === 0 ? -1 : frameIdx === 2 ? 1 : 0;
  const strideB = -strideA;

  const legPositions: ReadonlyArray<{ x: number; y: number; back: boolean }> = [
    { x: 9 + strideB, y: 23, back: true },
    { x: 12 + strideA, y: 24, back: false },
    { x: 18 + strideB, y: 23, back: true },
    { x: 21 + strideA, y: 24, back: false },
  ];

  for (const leg of legPositions) {
    const lx = leg.x;
    const ly = leg.y + bob;
    if (gear === 'boots') {
      // Iconic bright yellow rain boots!
      buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      buf.fillRect(lx, ly + 3, 4, 2, leg.back ? PALETTE.bootYellowDark : PALETTE.bootYellow);
      if (!leg.back) {
        buf.set(lx, ly, PALETTE.bootYellowLight);
        buf.set(lx + 1, ly + 3, PALETTE.bootYellowLight);
      }
    } else {
      buf.fillRect(lx, ly, 3, 4, leg.back ? PALETTE.pigDeep : PALETTE.pigShadow);
      // Little dark hoof
      buf.fillRect(lx, ly + 3, 3, 2, PALETTE.woodDeep);
    }
  }

  // 2) Curly pig tail on rear-left
  buf.set(6, 17 + bob + tailUp, PALETTE.pigShadow);
  buf.set(5, 16 + bob + tailUp, PALETTE.pigPink);
  buf.set(6, 15 + bob + tailUp, PALETTE.pigHighlight);
  buf.set(7, 16 + bob + tailUp, PALETTE.pigPink);

  // 3) Plump pig torso & head
  buf.fillEllipse(14, 19 + bob, 8, 6, PALETTE.pigPink);
  buf.fillEllipse(21, 17 + bob, 5, 5, PALETTE.pigPink);

  // Top warm highlight along back & forehead
  buf.fillEllipse(14, 15 + bob, 6, 2, PALETTE.pigHighlight);
  buf.fillEllipse(20, 14 + bob, 3, 2, PALETTE.pigHighlight);

  // Belly & under-jaw shading
  buf.fillEllipse(14, 23 + bob, 7, 2, PALETTE.pigShadow);
  buf.fillEllipse(20, 21 + bob, 4, 2, PALETTE.pigShadow);
  buf.fillRect(10, 23 + bob, 8, 1, PALETTE.pigDeep);

  // 4) Snout on right
  buf.fillRect(25, 16 + bob, 4, 4, PALETTE.pigPink);
  buf.fillRect(25, 16 + bob, 3, 1, PALETTE.pigHighlight);
  buf.fillRect(25, 19 + bob, 4, 1, PALETTE.pigShadow);
  // Nostrils (drawn after outline pass so they stay crisp)

  // 5) Ears (perky & wiggling slightly on frame 2)
  buf.fillRect(17, 11 + bob + earTwitch, 3, 3, PALETTE.pigPink);
  buf.set(18, 12 + bob + earTwitch, PALETTE.pigDeep);
  buf.fillRect(21, 11 + bob, 3, 3, PALETTE.pigHighlight);
  buf.set(22, 12 + bob, PALETTE.pigShadow);

  // 6) Gear bolted onto the pig's back / head
  if (gear === 'rocket') {
    // Leather straps around belly
    buf.fillRect(12, 14 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(17, 14 + bob, 2, 10, PALETTE.woodDark);
    // Strapped tin & barn-red rocket angled slightly up-right
    buf.fillRect(8, 9 + bob, 11, 5, PALETTE.rocketWhite);
    buf.fillRect(8, 12 + bob, 11, 2, PALETTE.rocketGrey);
    // Red nosecone
    buf.fillRect(19, 9 + bob, 3, 5, PALETTE.barnRed);
    buf.fillRect(22, 10 + bob, 2, 3, PALETTE.barnRedLight);
    buf.set(24, 11 + bob, PALETTE.barnRed);
    // Red tail fins
    buf.fillRect(7, 7 + bob, 3, 2, PALETTE.barnRed);
    buf.fillRect(7, 14 + bob, 3, 2, PALETTE.barnRedDark);
    // Exhaust nozzle + animated flickering pixel flame
    buf.fillRect(6, 10 + bob, 2, 3, PALETTE.ironDark);
    const flameLen = frameIdx % 2 === 0 ? 4 : 3;
    buf.fillRect(6 - flameLen, 10 + bob, flameLen, 3, PALETTE.flameOrange);
    buf.fillRect(7 - flameLen, 11 + bob, Math.max(1, flameLen - 1), 1, PALETTE.flameYellow);
  } else if (gear === 'goggles') {
    // Coiled iron/wood spring backpack
    buf.fillRect(12, 14 + bob, 2, 10, PALETTE.woodDark);
    buf.fillRect(10, 10 + bob, 7, 5, PALETTE.ironMid);
    buf.fillRect(11, 10 + bob, 5, 2, PALETTE.ironLight);
    buf.fillRect(10, 13 + bob, 7, 1, PALETTE.ironDark);
    // Brass spring coils peeking on top
    buf.set(11, 9 + bob, PALETTE.goggleRim);
    buf.set(13, 8 + bob, PALETTE.goggleRim);
    buf.set(15, 9 + bob, PALETTE.goggleRim);
  } else if (gear === 'bandana') {
    // Forest-green knotted farm bandana over shoulders + rustic saddle pad
    buf.fillRect(15, 13 + bob, 5, 5, PALETTE.grassLight);
    buf.fillRect(16, 13 + bob, 3, 2, PALETTE.grassBright);
    buf.fillRect(15, 17 + bob, 5, 2, PALETTE.grassDark);
    // Fluttering bandana tail
    const flutter = frameIdx % 2 === 0 ? 0 : 1;
    buf.fillRect(12, 12 + bob + flutter, 3, 2, PALETTE.grassLight);
    buf.set(11, 13 + bob + flutter, PALETTE.grassDark);
    // Small wooden pack strap
    buf.fillRect(11, 15 + bob, 4, 6, PALETTE.woodLight);
    buf.fillRect(12, 16 + bob, 2, 4, PALETTE.woodDark);
  }

  // Apply crisp 1px Style A dark outline around the entire pig & gear
  buf.applyOutline(PALETTE.outline);

  // Draw crisp face details on top of outline pass
  // Nostrils
  buf.set(26, 17 + bob, PALETTE.outline);
  buf.set(28, 17 + bob, PALETTE.outline);

  if (gear === 'goggles') {
    // Aviator brass goggles with teal lenses over eyes
    buf.fillRect(21, 14 + bob, 5, 4, PALETTE.outline);
    buf.fillRect(22, 15 + bob, 3, 2, PALETTE.goggleLens);
    buf.set(22, 15 + bob, PALETTE.creamLight);
    buf.set(21, 15 + bob, PALETTE.goggleRim);
    buf.set(25, 15 + bob, PALETTE.goggleRim);
    // Goggle strap
    buf.fillRect(17, 15 + bob, 4, 1, PALETTE.woodDeep);
  } else {
    // Friendly dark eye with tiny cream specular
    buf.fillRect(23, 15 + bob, 2, 2, PALETTE.outline);
    buf.set(23, 15 + bob, PALETTE.creamLight);
  }

  // Little cheeky smile pixel
  buf.set(25, 20 + bob, PALETTE.outline);

  return makeTex(buf);
}

function buildParticleTexture(mainHex: string, rimHex: string): Texture {
  const buf = new PixelBuffer(4, 4);
  buf.fillRect(1, 1, 2, 2, mainHex);
  buf.set(1, 0, rimHex);
  buf.set(2, 3, rimHex);
  return makeTex(buf);
}

export function createPigSpriteSet(): PigSpriteSet {
  const gears: readonly PigGearType[] = ['rocket', 'boots', 'goggles', 'bandana'];
  const frames = {} as Record<PigGearType, Texture[]>;

  for (const gear of gears) {
    frames[gear] = [0, 1, 2, 3].map((idx) => buildPigFrame(gear, idx));
  }

  return {
    frames,
    mudParticle: buildParticleTexture(PALETTE.mudDark, PALETTE.outline),
    dustParticle: buildParticleTexture(PALETTE.creamDark, PALETTE.roofMid),
    sparkParticle: buildParticleTexture(PALETTE.flameYellow, PALETTE.flameOrange),
  };
}
