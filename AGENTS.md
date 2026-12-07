# Swine Speedway — Permanent Project Rules (`AGENTS.md`)

All contributors and coding agents working on **Swine Speedway** MUST follow these non-negotiable engineering, visual, audio, and quality rules on every milestone.

---

## 1. Language & Copy
- **100% English UI.** Never mix languages in UI, assets, or prompts.
- **Ultra-short labels only (1–2 words max):** e.g., `1P`, `2P`, `3P`, `4P`, `PLAY`, `BACK`, `Oil`, `Spring`, `Rocket`, `SOUND`, `RESET`.
- **Icons over prose:** Replace text with custom `16x16` or `24x24` pixel-art icons wherever possible.
- **Zero flavor paragraphs** anywhere in the UI.
- **Zero pop-up text callouts during races.** Communicate events visually through sprite animation, mud splashes, sparks, and physical foley audio.

---

## 2. Visual Direction — Style A (Rustic 16-bit Hillside Farm, "+25% Clarity")
- **Logical Pixel Resolution:** Base scene canvas is `480x270` (16:9). Pigs are `32x32` px sprites; UI icons are `16x16` or `24x24` px crisp pixel grids.
- **Pixel Integrity:**
  - Always use PixiJS nearest-neighbor rendering (`scaleMode: 'nearest'`, `roundPixels: true`, `antialias: false`) and CSS `image-rendering: pixelated`.
  - **Never stretch pixels asymmetrically.** Maintain 1:1 square pixels across all aspect ratios by expanding viewport margins seamlessly into the extended hillside scene.
- **Earthy Matte Daylight/Dusk Palette:**
  - Barn Red: `#9E3B33` / `#6E241F`
  - Weathered Wood: `#8C5A3C` / `#5C3824` / `#3B2316`
  - Hillside Grass: `#5C7A3B` / `#3E5927`
  - Muddy Track: `#6E4B32` / `#4A301F`
  - Warm Sky Dusk: `#5D6E82`, `#9E7B6B`, `#D9A773` (banded pixel sky — **NO smooth CSS gradients**)
  - Pig Pink: `#E89B93` / `#C4716B`
  - Crisp Dark Outline: `#241712`
- **Strict Visual Bans:**
  - **ZERO emojis** anywhere in code, UI, icons, canvas, or copy.
  - **ZERO CSS gradients**, neon glows, soft blur drop shadows, or radial blur blobs.
  - **ZERO generic dashboard layouts** (no topbar + sidebar + boxed SaaS cards).
  - All UI elements must feel **diegetic and physical**: carved wooden planks, hammered iron nails, painted barn boards, rough stitched cloth/iron tags with hard stepped pixel shadows.
- **Responsive & Touch Ergonomics:**
  - Respect `env(safe-area-inset-*)` on notched mobile devices.
  - All interactive touch targets must be at least `48x48px`.
  - **Desktop (`1280x720`) & Mobile Landscape (`844x390`):** Barn & muddy track framed left/center; wooden signpost anchored naturally on the right.
  - **Mobile Portrait (`390x844`):** Barn & animated muddy track framed in the upper half; sturdy wooden signpost grid cleanly anchored in the lower thumb zone with zero clipping or text overflow.

---

## 3. Audio Direction (Physical Foley Only)
- **ZERO 8-bit, chiptune, arcade bleeps, square waves, or shrill (`>900Hz`) sounds.**
- Synthesize all audio via the Web Audio API routed through a master `BiquadFilterNode` low-pass filter (`< 600Hz`, target `~500–540Hz`):
  - Warm wooden signpost knocks
  - Damped board thuds
  - Soft mud squelches
  - Heavy paper/wood tile slides
- Unlock audio cleanly on the first pointer/keyboard gesture.
- Always provide an accessible, persistent mute toggle.

---

## 4. Physics & Determinism
- Use **Matter.js** with a **fixed 60Hz timestep** (`1000 / 60` ms accumulator) for all race physics simulations so 60Hz mobile screens and 144Hz desktop monitors produce identical deterministic behavior.

---

## 5. Build, PWA & Deployment
- Keep `base: process.env.VITE_BASE_PATH || './'` in `vite.config.ts` for seamless local development and GitHub Pages deployment.
- Keep `vite-plugin-pwa` configured with custom pixel-art PNG icons (`192x192`, `512x512`, `apple-touch-icon.png`) — no blurry vector icons or emoji icons.

---

## 6. Definition of Done
Before committing or pushing any milestone:
1. `npm run typecheck` passes with zero errors.
2. `npm run build` succeeds with zero errors or broken assets.
3. Capture and visually inspect screenshots across all 3 mandatory viewports:
   - Desktop: `1280x720`
   - Mobile Portrait: `390x844`
   - Mobile Landscape: `844x390`
4. Verify pixel crispness, zero clipping, zero text overflow, zero emojis/gradients, and cohesive Style A rustic farm atmosphere.
