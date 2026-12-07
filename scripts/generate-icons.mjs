import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUTPUT_DIR = path.resolve(process.cwd(), 'public');

const PALETTE = {
  '.': [42, 30, 24, 255],      // #2A1E18 deep wood bg
  'O': [36, 23, 18, 255],      // #241712 crisp dark outline
  'W': [140, 90, 60, 255],     // #8C5A3C weathered wood light
  'w': [115, 72, 46, 255],     // #73482E weathered wood mid
  'd': [92, 56, 36, 255],      // #5C3824 weathered wood shadow
  'D': [59, 35, 22, 255],      // #3B2316 dark plank groove
  'N': [140, 145, 153, 255],   // #8C9199 iron nail highlight
  'n': [58, 61, 66, 255],      // #3A3D42 iron nail dark
  'R': [158, 59, 51, 255],     // #9E3B33 barn red frame accent
  'r': [110, 36, 31, 255],     // #6E241F dark barn red
  'P': [232, 155, 147, 255],   // #E89B93 pig pink main
  'L': [245, 187, 178, 255],   // #F5BBB2 pig highlight
  'S': [196, 113, 107, 255],   // #C4716B pig shadow
  'K': [162, 82, 78, 255],     // #A2524E inner ear / deep pink
  'U': [240, 168, 158, 255],   // #F0A89E snout light
  'u': [176, 98, 92, 255],     // #B0625C snout bottom
  'E': [36, 23, 18, 255],      // #241712 pig eye
  'H': [250, 238, 222, 255],   // #FAEEDE eye specular
  'G': [217, 167, 56, 255],    // #D9A738 goggles / brass rim
  'g': [145, 104, 34, 255],    // #916822 brass dark
  'T': [118, 152, 142, 255],   // #76988E glass lens
};

// 32x32 hand-crafted pixel pig head on weathered nailed wooden plaque
const ART_32 = [
  'OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO',
  'OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWdO',
  'OWwWwwwwwwwwwwwwwwwwwwwwwwwwdwdO',
  'OWwNOwwwwwwwwwwwwwwwwwwwwwwNOwdO',
  'OWwnOwwwwwWWWWWWWWWWWWwwwwwnOwdO',
  'ODDDDDDDDDDDDDDDDDDDDDDDDDDDDDDO',
  'OWwwwwwwwwwwwwwwwwwwwwwwwwwwwwdO',
  'OWwwwwwOOOOOwwwwwwwwOOOOOwwwwwdO',
  'OWwwwwOPLLPPOwwwwwwOPPLLPOwwwwdO',
  'OWwwwOPLKPPPOOwwwwOOPPKLPPOwwwdO',
  'OWwwwOPKPPPOOOOOOOOOOPPPKPOwwwdO',
  'OWwwwOPKPOPLLLLLLLLLLPOPKPOwwwdO',
  'OWwwwOSSOOOGGGGOOGGGGOOOSPOwwwdO',
  'OWwwwwOOOGGTTTTGGTTTTGGOOOwwwwdO',
  'OWwwwwwwOGGTTHTGGTTHTGGOWwwwwwdO',
  'ODDDDDDDOPGGGGGOOGGGGGPODDDDDDDO',
  'OWwwwwwwOPPPPPPPPPPPPPPOWwwwwwdO',
  'OWwwwwwOPPPPHOPPPPHOPPPPPOwwwwdO',
  'OWwwwwwOPPPPOOPPPPOOPPPPPOwwwwdO',
  'OWwwwwwOPPPPPOOOOOOPPPPPPOwwwwdO',
  'OWwwwwwOPPPPOUUUUUUOPPPPPOwwwwdO',
  'OWwwwwwOPPPPOUOUUOUOPPPPPOwwwwdO',
  'OWwwwwwOSPPPOUOUUOUOPPPPSOwwwwdO',
  'OWwwwwwwOSSPOuuuuuuOPSSSOwwwwwdO',
  'OWwwwwwwwOSSPOOOOOOPSSSOwwwwwwdO',
  'ODDDDDDDDDOSPPPPPPPPPSSODDDDDDDO',
  'OWwwwwwwwwwOSSSSSSSSSSOwwwwwwwdO',
  'OWwNOwwwwwwwOOOOOOOOOOwwwwwNOwdO',
  'OWwnOwwwwwwwwwwwwwwwwwwwwwwnOwdO',
  'OWddddddddddddddddddddddddddddDO',
  'ODDDDDDDDDDDDDDDDDDDDDDDDDDDDDDO',
  'OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO',
];

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderScaledNearest(size) {
  const srcSize = ART_32.length;
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const sy = Math.floor((y * srcSize) / size);
    const row = ART_32[sy];
    for (let x = 0; x < size; x++) {
      const sx = Math.floor((x * srcSize) / size);
      const ch = row[sx] ?? '.';
      const [r, g, b, a] = PALETTE[ch] ?? PALETTE['.'];
      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
  return encodePNG(size, size, rgba);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const targets = [
  { file: 'favicon.png', size: 32 },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'pwa-192x192.png', size: 192 },
  { file: 'pwa-512x512.png', size: 512 },
];

for (const { file, size } of targets) {
  const png = renderScaledNearest(size);
  const fullPath = path.join(OUTPUT_DIR, file);
  fs.writeFileSync(fullPath, png);
  console.log(`Generated ${file} (${size}x${size}, ${png.length} bytes)`);
}
