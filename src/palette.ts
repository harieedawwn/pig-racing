/**
 * Swine Speedway — Style A Palette ("Rustic 16-bit Hillside Farm, +25% Clarity")
 * Earthy matte daylight/dusk colors with crisp dark outlines.
 */
export const PALETTE = {
  // Outlines & deep shadow
  outline: '#241712',
  deepBg: '#2A1E18',

  // Barn Red
  barnRedLight: '#B4493E',
  barnRed: '#9E3B33',
  barnRedDark: '#6E241F',
  barnRedShadow: '#4B1815',

  // Weathered Wood
  woodHighlight: '#A8714C',
  woodLight: '#8C5A3C',
  woodMid: '#72472E',
  woodDark: '#5C3824',
  woodDeep: '#3B2316',

  // Barn Roof Shingles / Painted Trim
  roofLight: '#B89674',
  roofMid: '#946E4E',
  roofDark: '#6E4C34',
  roofShadow: '#4D3220',
  creamLight: '#F0DEC0',
  creamMid: '#D9C098',
  creamDark: '#A88E68',

  // Hillside Grass & Foliage
  grassBright: '#759448',
  grassLight: '#5C7A3B',
  grassMid: '#4C6830',
  grassDark: '#3E5927',
  grassDeep: '#2D421E',
  pineLight: '#3C5430',
  pineMid: '#2D4226',
  pineDark: '#1F301D',
  hillFar: '#6C735B',
  hillMid: '#586A42',

  // Muddy Track & Puddles
  mudLight: '#87603F',
  mudMid: '#6E4B32',
  mudDark: '#4A301F',
  mudDeep: '#362216',
  puddleLight: '#9FA7B0',
  puddleMid: '#798491',
  puddleDark: '#596370',

  // Warm Sky Dusk Bands (pixel-banded, NO CSS gradients)
  skyTop: '#4A5B70',
  skyBand1: '#5D6E82',
  skyBand2: '#787886',
  skyBand3: '#9E7B6B',
  skyBand4: '#C28E6C',
  skyBand5: '#D9A773',
  skyHorizon: '#E8C28B',
  cloudLight: '#E5C5A3',
  cloudMid: '#C29A84',
  cloudShadow: '#8B7477',

  // Pig Pink & Gear Accents
  pigHighlight: '#F5BBB2',
  pigPink: '#E89B93',
  pigShadow: '#C4716B',
  pigDeep: '#99504D',
  bootYellowLight: '#EBBE46',
  bootYellow: '#D49E2A',
  bootYellowDark: '#996D1B',
  goggleLens: '#7FA398',
  goggleRim: '#C99742',
  goggleBlueLight: '#76A4BD',
  goggleBlue: '#4F7E99',
  goggleBlueDark: '#33556B',
  helmetGreenLight: '#79994D',
  helmetGreen: '#557335',
  helmetGreenDark: '#374D23',
  oilLight: '#68707A',
  oilMid: '#3C414A',
  oilDark: '#262930',
  hayLight: '#E6C26E',
  hayMid: '#C79B44',
  hayDark: '#966F29',
  rocketWhite: '#E2D4C0',
  rocketGrey: '#A89B8C',
  flameYellow: '#E8B84B',
  flameOrange: '#C96234',

  // Iron Hardware & Wildflowers
  ironLight: '#8E949C',
  ironMid: '#585D66',
  ironDark: '#363940',
  flowerYellow: '#E8C868',
  flowerCream: '#EADCC2',
} as const;

export type RGB = readonly [number, number, number];

export function hexToRgb(hex: string): RGB {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255] as const;
}
