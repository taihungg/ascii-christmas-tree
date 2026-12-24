# Gesture-Controlled 3D ASCII Christmas Tree Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-build, real-time Canvas 2D 3D ASCII Christmas tree web experience controlled by two webcam hand gestures (frontal X-Y index-finger circle to build & sparkle; open palm for snow blizzard & ASCII gift rain) with 1-tap Safari-safe camera + music unlock.

**Architecture:** Pure static ES Modules with CDN `importmap` for `@mediapipe/tasks-vision`, decoupling pure math/simulation modules (`config.js`, `utils.js`, `clock.js`, `layout.js`, `treeData.js`, `rain.js`, `gestureMath.js`, `audioData.js`) from browser I/O modules (`renderer.js`, `gestures.js`, `audio.js`, `ui.js`, `main.js`). Pure modules are TDD-verified via Node's built-in `node --test` (zero npm packages), while rendering, camera/audio unlock, and responsive desktop/mobile framing are verified in a live browser over `http://localhost`.

**Tech Stack:** Vanilla ES Modules (HTML5 Canvas 2D, `TypedArray`, `ImageData` Glyph Atlas, Web Audio API), `@mediapipe/tasks-vision` (`HandLandmarker` via jsDelivr `importmap`), Node built-in `node --test` for unit tests.

**Spec:** `docs/superpowers/specs/2026-12-24-ascii-christmas-tree-design.md`  
**Visual Reference:** `../ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4`  
**Gesture & Architecture Reference:** `../gesture-Christmas_tree-3d_with_photo/`

---

## Global Constraints

- All project files live inside `/Users/tai_hungg/coding/christmas/ascii-christmas-tree/`; never modify `../ref/` or `../gesture-Christmas_tree-3d_with_photo/`.
- Zero bundler, zero framework, zero npm runtime dependencies (`package.json` contains only `"type": "module"`, `"private": true`, and `"scripts": { "test": "node --test tests/*.test.js" }`).
- Rendering uses **Approach 1**: Canvas 2D + flat `TypedArray` 3D point-cloud rasterizer + pre-rendered monospace ASCII Glyph Atlas (zero per-frame object allocations in render hot loops).
- Full-viewport responsive canvas (`100vw × 100dvh`, `devicePixelRatio` capped by quality tier): ambient sky, perspective ground, snowstorm, and falling ASCII gifts cover 100% of the screen, while the 3D tree + topper star rays + base presents + greeting banner stay centered and completely visible on both landscape laptops and portrait phones.
- **No scrolling code panel** beneath the tree.
- **No replay / restart button and no restart keyboard shortcut (`R`)** — reloading the browser page is the sole way to start over.
- Entry state starts at `buildTime = 0` (Christmas winter backdrop only) behind a translucent welcome card (always shown on fresh page load, never suppressed by `localStorage`) with 1-tap `Bắt đầu` button that synchronously unlocks music **before** awaiting `getUserMedia`.
- Gesture 1 (`INDEX_TWIRL`): Upward-pointing index finger tracing small **frontal X-Y circles facing the camera** (clockwise or counter-clockwise) advances `buildTime` (`0 → 16.0s`); stopping pauses `buildTime` while `worldTime` keeps rotating/twinkling already-built parts; after `16.0s`, continued circling smoothly engages `sparkleBoost` (`0 → 1`).
- Gesture 2 (`OPEN_PALM`): Spreading all 5 fingers (debounced ~160 ms) unleashes intensified snowstorm + colorful falling ASCII gift boxes with ground landing bursts at any build stage; releasing stops new gift spawns while in-flight gifts finish landing.
- Audio: Pre-probes `./audio/bgm.mp3` quietly at page load; plays MP3 with 1.5s fade-in if present, otherwise plays the built-in Web Audio API *Last Christmas* synth/music-box loop synchronously on Start.
- Graceful degradation: If webcam is denied/missing or MediaPipe CDN fails, scene & music continue cleanly with PiP hidden and pointer/touch circular twirl + `Space`/pill gift-rain fallback.
- Hotkeys: `D` toggles gesture debug overlay, `H` toggles hiding all UI (with immediate `pointer-events: none`), `Escape` closes Help modal; ignore modified shortcuts (`metaKey`/`ctrlKey`/`altKey`).

---

## Review Focus

1. **Viewport clipping on narrow/landscape extremes (`375×667`, `667×375`, `1920×1080`):** Every projected tree extreme (topper star ray apex, widest base gift box, and greeting banner row) must fit strictly inside `[0, cols)` × `[0, rows)` without clipping or colliding with safe-area insets. *(Pinned in Task 2: `tests/layout-tree.test.js`)*
2. **Frontal X-Y circle false positives & distance invariance:** Side-to-side finger waving and stationary tremor must NOT trigger `INDEX_TWIRL`, whereas small CW and CCW frontal circles at both close (`handSize = 0.28`) and far (`handSize = 0.08`) hand distances MUST trigger reliably and decay smoothly over a ~280 ms grace window without single-frame stutter. *(Pinned in Task 4: `tests/gestureMath.test.js`)*
3. **Hostile or blank URL query parameters (`?quality=toString`, `?msg=` empty or 120 chars):** Prototype-property `?quality` values must fall back safely to auto-detected quality via `Object.prototype.hasOwnProperty.call`, and empty/oversized `?msg` strings must sanitize/clamp cleanly so the banner never overflows or crashes rendering. *(Pinned in Task 1: `tests/config-utils.test.js`)*
4. **Background tab suspension & mixed refresh rates (`dt = 12.0s`, 60Hz vs 144Hz):** Clamping `dt <= 0.1` and using `damp(k, dt)` must prevent `buildTime` from teleporting on tab return and keep smoothing consistent across refresh rates. *(Pinned in Task 1: `tests/clock.test.js`)*
5. **Safari synchronous audio unlock & no-camera / no-restart invariants:** `unlockAudio()` must start playback synchronously using pre-probed MP3 status (zero `await` before audio start); rejecting camera permission must hide PiP, keep music/canvas alive, enable pointer/Space fallback, and expose zero restart buttons or `R` shortcuts. *(Pinned in Task 5: `tests/audio.test.js` and Task 8 browser verification)*

---

## File Structure

```text
ascii-christmas-tree/
├── package.json              # Zero-dep ESM manifest + node --test script
├── .gitignore                # Ignore .DS_Store, audio/bgm.mp3
├── index.html                # Importmap, full-viewport canvas, welcome overlay, PiP + trail canvas, micro controls
├── css/
│   └── style.css             # Midnight-blue + champagne-gold UI, animated X-Y circle icon, responsive PiP, .ui-hidden-all, .debug-visible
├── audio/
│   └── .gitkeep              # Optional drop-in folder for bgm.mp3
├── js/
│   ├── config.js             # Central CONFIG, quality tiers, query parsing (?quality, ?msg)
│   ├── utils.js              # damp, clamp, smoothstep, createRng (Mulberry32), dist2
│   ├── clock.js              # Decoupled worldTime / buildTime / sparkleBoost / stormIntensity state machine
│   ├── layout.js             # Pure responsive ASCII grid & centered 3D projection geometry calculator
│   ├── treeData.js           # Seeded procedural 3D point cloud generator (flat TypedArrays)
│   ├── rain.js               # Ambient snow, open-palm snowstorm, falling ASCII gift sprites, landing bursts, sparkle motes
│   ├── gestureMath.js        # Pure HandLandmarker relative-ratio pose checks, 2D frontal CircularTwirlDetector, OpenPalmDebouncer
│   ├── audioData.js          # Last Christmas synth/music-box note/chord/bass pattern & scheduler helpers
│   ├── audio.js              # Background MP3 pre-probe, synchronous Safari-safe unlock, Web Audio lookahead engine, mute toggle
│   ├── renderer.js           # Pre-rendered ASCII Glyph Atlas + Z-buffered Canvas 2D software rasterizer
│   ├── gestures.js           # MediaPipe HandLandmarker preload (GPU→CPU fallback), throttled VIDEO loop, PiP trail canvas
│   ├── ui.js                 # Welcome card, 1-tap Start orchestration, Mute & Help controls, PiP status/debug, fallback pill, D/H/Esc keys
│   └── main.js               # Non-blocking boot, 60 FPS rAF loop, pointer/touch CircularTwirlDetector fallback, resize handling
└── tests/
    ├── config-utils.test.js
    ├── clock.test.js
    ├── layout-tree.test.js
    ├── rain.test.js
    ├── gestureMath.test.js
    └── audio.test.js
```

---

### Task 1: Project Scaffolding, Core Config, Utils, and Decoupled Clock State Machine

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `audio/.gitkeep`
- Create: `js/config.js`
- Create: `js/utils.js`
- Create: `js/clock.js`
- Test: `tests/config-utils.test.js`
- Test: `tests/clock.test.js`

**Interfaces:**
- Consumes: none (foundation modules)
- Produces:
  - `js/config.js`:
    - `CONFIG` (colors, `timeline`: `{ growStart: 0.2, growEnd: 5.2, garlandStart: 5.0, garlandEnd: 7.4, baublesStart: 7.2, baublesEnd: 9.0, lightsStart: 8.0, lightsEnd: 11.2, giftsStart: 9.6, giftsEnd: 11.8, starStart: 11.8, starFlashDuration: 1.0, msgStart: 12.8, complete: 16.0 }`, `quality`: `{ high, medium, low }`, `gestures`, `audio`, `defaultMessage: 'MERRY CHRISTMAS 2026'`, `maxMessageLength: 36`)
    - `detectQualityTier({ isTouch, cores, minDimension }) -> 'high' | 'medium' | 'low'`
    - `resolveQualityTier(search, env) -> { tier: 'high' | 'medium' | 'low', preset: { pointScale: number, maxSnow: number, maxGifts: number, pixelRatio: number } }`
    - `resolveBannerMessage(search, fallback?) -> string`
  - `js/utils.js`:
    - `damp(k: number, dt: number) -> number`
    - `clamp(v: number, lo: number, hi: number) -> number`
    - `smoothstep(edge0: number, edge1: number, x: number) -> number`
    - `createRng(seed: number) -> () => number` (deterministic `[0, 1)`)
    - `dist2(ax: number, ay: number, bx: number, by: number) -> number`
  - `js/clock.js`:
    - `createClockState(completeTime?: number) -> { worldTime, buildTime, buildRate, twirlGraceLeft, sparkleBoost, stormIntensity, completeTime, isComplete }`
    - `stepClock(state, rawDt, { isTwirling, twirlSpeed?, isOpenPalm }) -> state` (mutates & returns state; clamps `dt <= 0.1`; advances `worldTime` always; advances `buildTime` only while twirling or in 280ms grace decay; never resets `buildTime`; ramps `sparkleBoost` only when `isComplete && isTwirling`)

- [ ] **Step 1: Create minimal project scaffolding files**

Create `package.json` with `{ "type": "module", "private": true, "scripts": { "test": "node --test tests/*.test.js" } }`, `.gitignore` ignoring `.DS_Store`, `Thumbs.db`, `node_modules/`, and `audio/bgm.mp3`, and empty `audio/.gitkeep`.

- [ ] **Step 2: Write failing tests in `tests/config-utils.test.js` and `tests/clock.test.js`**

```js
// tests/config-utils.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, resolveQualityTier, resolveBannerMessage } from '../js/config.js';
import { damp, clamp, smoothstep, createRng } from '../js/utils.js';

test('resolveQualityTier ignores prototype keys like ?quality=toString', () => {
  const res = resolveQualityTier('?quality=toString', { isTouch: false, cores: 8, minDimension: 900 });
  assert.equal(res.tier, 'high');
  assert.equal(res.preset.pixelRatio, CONFIG.quality.high.pixelRatio);
});

test('resolveQualityTier auto-selects low on narrow touch devices and honors valid ?quality=low', () => {
  assert.equal(resolveQualityTier('', { isTouch: true, cores: 4, minDimension: 375 }).tier, 'low');
  assert.equal(resolveQualityTier('?quality=medium', { isTouch: false, cores: 12, minDimension: 1080 }).tier, 'medium');
});

test('resolveBannerMessage sanitizes empty, control-char, and oversized ?msg= values', () => {
  assert.equal(resolveBannerMessage(''), 'MERRY CHRISTMAS 2026');
  assert.equal(resolveBannerMessage('?msg=%20%20'), 'MERRY CHRISTMAS 2026');
  const longMsg = resolveBannerMessage('?msg=' + 'A'.repeat(100));
  assert.equal(longMsg.length, CONFIG.maxMessageLength);
  assert.equal(resolveBannerMessage('?msg=Happy%20Holidays!'), 'HAPPY HOLIDAYS!');
});

test('damp is frame-rate independent and createRng is deterministic', () => {
  const oneStep = 1 - damp(6, 1 / 30);
  const twoSteps = Math.pow(1 - damp(6, 1 / 60), 2);
  assert.ok(Math.abs(oneStep - twoSteps) < 1e-9);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  const a = createRng(7), b = createRng(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
```

```js
// tests/clock.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClockState, stepClock } from '../js/clock.js';

test('clock advances worldTime without building when idle at start', () => {
  const s = createClockState(16);
  stepClock(s, 0.05, { isTwirling: false, isOpenPalm: false });
  assert.ok(s.worldTime > 0);
  assert.equal(s.buildTime, 0);
  assert.equal(s.sparkleBoost, 0);
});

test('clock clamps large background-tab dt to <= 0.1s', () => {
  const s = createClockState(16);
  stepClock(s, 12.0, { isTwirling: true, isOpenPalm: true });
  assert.ok(s.worldTime <= 0.1001);
  assert.ok(s.buildTime <= 0.15);
});

test('clock pauses buildTime after ~280ms grace decay and resumes from exact spot', () => {
  const s = createClockState(16);
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: true, isOpenPalm: false });
  const builtWhileSpinning = s.buildTime;
  assert.ok(builtWhileSpinning > 0.7);
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: false, isOpenPalm: false });
  const pausedAt = s.buildTime;
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: false, isOpenPalm: false });
  assert.equal(s.buildTime, pausedAt); // stays frozen while worldTime kept running
  stepClock(s, 0.05, { isTwirling: true, isOpenPalm: false });
  assert.ok(s.buildTime > pausedAt);
});

test('continuing to twirl at 100% triggers sparkleBoost and stopping decays it', () => {
  const s = createClockState(2.0);
  for (let i = 0; i < 200; i++) stepClock(s, 0.02, { isTwirling: true, isOpenPalm: false });
  assert.equal(s.buildTime, 2.0);
  assert.equal(s.isComplete, true);
  assert.ok(s.sparkleBoost > 0.8);
  for (let i = 0; i < 150; i++) stepClock(s, 0.02, { isTwirling: false, isOpenPalm: false });
  assert.ok(s.sparkleBoost < 0.05);
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `node --test tests/config-utils.test.js tests/clock.test.js`  
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `config.js`, `utils.js`, `clock.js`).

- [ ] **Step 4: Implement `js/config.js`, `js/utils.js`, and `js/clock.js`**

- In `js/config.js`: export `CONFIG`, `detectQualityTier`, `resolveQualityTier` (using `Object.prototype.hasOwnProperty.call(CONFIG.quality, forced)`), and `resolveBannerMessage` (stripping non-printable ASCII, collapsing whitespace, uppercasing, slicing to `CONFIG.maxMessageLength`, defaulting to `CONFIG.defaultMessage`).
  - Quality presets:
    - `high`: `{ pointScale: 1.0, maxSnow: 260, maxGifts: 32, pixelRatio: 2 }`
    - `medium`: `{ pointScale: 0.68, maxSnow: 180, maxGifts: 24, pixelRatio: 1.5 }`
    - `low`: `{ pointScale: 0.45, maxSnow: 120, maxGifts: 16, pixelRatio: 1 }`
  - Gesture defaults: `minHandSize: 0.04`, `twirlWindowMs: 520`, `twirlGraceMs: 280`, `minTwirlRadius: 0.08`, `maxTwirlRadius: 1.45`, `minSweptAngle: 1.45`, `minConsistency: 0.60`, `openPalmExtRatio: 1.70`, `openPalmDebounceMs: 160`.
- In `js/utils.js`: export `damp`, `clamp`, `smoothstep`, `createRng` (Mulberry32 32-bit PRNG), and `dist2`.
- In `js/clock.js`: export `createClockState` and `stepClock` with `dt = Math.min(Math.max(rawDt, 0), 0.1)`, grace window `0.28s`, smooth `buildRate` ramp/decay (snapping to `0` below `0.005` once grace expires so `buildTime` becomes strictly constant), `sparkleBoost` ramp only after `isComplete`, and `stormIntensity` smooth ramp/decay for `isOpenPalm`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/config-utils.test.js tests/clock.test.js`  
Expected: PASS (all assertions green).

- [ ] **Step 6: Commit**

```bash
git add package.json .gitignore audio/.gitkeep js/config.js js/utils.js js/clock.js tests/config-utils.test.js tests/clock.test.js
git commit -m "feat: scaffold project config, math utils, and decoupled clock state"
```

---

### Task 2: Responsive Full-Viewport ASCII Layout & Procedural 3D Tree Point Cloud

**Files:**
- Create: `js/layout.js`
- Create: `js/treeData.js`
- Test: `tests/layout-tree.test.js`

**Interfaces:**
- Consumes: `CONFIG` from `js/config.js`, `createRng`, `clamp` from `js/utils.js`
- Produces:
  - `js/layout.js`:
    - `TREE_WORLD_BOUNDS`: `{ groundY: -1.12, treeY0: -0.96, treeY1: 1.04, starY: 1.13, maxRadius: 1.28, camZ: 4.15, camY: -0.02 }`
    - `computeGridLayout(viewportW, viewportH, safeInsets?) -> { cols, rows, cw, ch, fontPx, centerCol, centerRow, projScale, aspect, bannerRow, groundHorizonRow, groundBottomRow }`
    - `projectPoint(x, y, z, cosA, sinA, layout) -> { col, row, depth, rx, rz }` (perspective projection using `TREE_WORLD_BOUNDS` and `layout`)
  - `js/treeData.js`:
    - `PART_KIND`: `{ NEEDLE: 0, SNOW_NEEDLE: 1, INNER: 2, TRUNK: 3, GARLAND: 4, BAUBLE: 5, LIGHT: 6, GIFT: 7 }`
    - `buildTreeData(pointScale?: number, seed?: number) -> { count, x, y, z, nx, ny, nz, r, g, b, kind, growTime, phase, pop, lightCount }` (all flat `Float32Array` / `Uint8Array` buffers; deterministic for same seed)

- [ ] **Step 1: Write failing tests in `tests/layout-tree.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGridLayout, projectPoint, TREE_WORLD_BOUNDS } from '../js/layout.js';
import { buildTreeData, PART_KIND } from '../js/treeData.js';

const VIEWPORTS = [
  { name: 'iPhone SE portrait', w: 375, h: 667 },
  { name: 'iPhone 14 portrait', w: 390, h: 844 },
  { name: 'Mobile landscape', w: 667, h: 375 },
  { name: 'Laptop 720p', w: 1280, h: 720 },
  { name: 'Laptop 1080p', w: 1920, h: 1080 },
];

test('full tree bounds (star ray apex, widest gifts, banner) stay strictly inside viewport on laptop & mobile', () => {
  for (const vp of VIEWPORTS) {
    const layout = computeGridLayout(vp.w, vp.h);
    assert.ok(layout.cols >= 52 && layout.rows >= 40, `${vp.name} grid too small`);
    // Star apex + ray margin above starY
    const starTop = projectPoint(0, TREE_WORLD_BOUNDS.starY + 0.14, 0, 1, 0, layout);
    // Widest rotating base gift box corners
    const leftEdge = projectPoint(-TREE_WORLD_BOUNDS.maxRadius, TREE_WORLD_BOUNDS.groundY, 0, 1, 0, layout);
    const rightEdge = projectPoint(TREE_WORLD_BOUNDS.maxRadius, TREE_WORLD_BOUNDS.groundY, 0, 1, 0, layout);
    const baseBottom = projectPoint(0, TREE_WORLD_BOUNDS.groundY, TREE_WORLD_BOUNDS.maxRadius, 1, 0, layout);

    assert.ok(starTop.row >= 1, `${vp.name}: star clipped top (${starTop.row})`);
    assert.ok(leftEdge.col >= 1, `${vp.name}: left gift clipped (${leftEdge.col})`);
    assert.ok(rightEdge.col <= layout.cols - 2, `${vp.name}: right gift clipped (${rightEdge.col}/${layout.cols})`);
    assert.ok(layout.bannerRow > baseBottom.row, `${vp.name}: banner overlaps tree base`);
    assert.ok(layout.bannerRow <= layout.rows - 2, `${vp.name}: banner clipped bottom`);
  }
});

test('buildTreeData produces valid, deterministic, quality-scaled TypedArray buffers covering all 8 parts', () => {
  const high = buildTreeData(1.0, 7);
  const highRepeat = buildTreeData(1.0, 7);
  const low = buildTreeData(0.45, 7);

  assert.ok(high.count >= 35000 && high.count <= 55000);
  assert.ok(low.count < high.count * 0.65);
  assert.equal(high.x[100], highRepeat.x[100]);

  const seenKinds = new Set();
  for (let i = 0; i < high.count; i++) {
    assert.ok(Number.isFinite(high.x[i]) && Number.isFinite(high.y[i]) && Number.isFinite(high.z[i]));
    assert.ok(high.growTime[i] >= 0 && high.growTime[i] <= 12.2);
    seenKinds.add(high.kind[i]);
  }
  assert.equal(seenKinds.size, Object.keys(PART_KIND).length);
  assert.ok(high.lightCount >= 140 && high.lightCount <= 180);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/layout-tree.test.js`  
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `js/layout.js`**

Compute monospace cell dimensions `(cw, ch, fontPx)` from `(viewportW, viewportH)` with glyph aspect ratio `~0.60`, targeting ~68–76 rows on desktop and ensuring at least ~66 columns on narrow portrait phones (`fontPx` clamped sensibly, e.g. `8..18`). Compute full-viewport `(cols, rows)`, center `(centerCol = cols * 0.5, centerRow = rows * 0.49)`, and derive `projScale` analytically from `TREE_WORLD_BOUNDS` so `starY + 0.14`, `±maxRadius` at `groundY`, and `bannerRow` (placed cleanly below projected base gifts with margin) are guaranteed inside `[1, cols - 2]` × `[1, rows - 2]` across all aspect ratios including landscape mobile.

- [ ] **Step 4: Implement `js/treeData.js`**

Port the exact procedural 3D point cloud from `christmas_tree.py` (observed in `ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4`) using `createRng(seed)` and `pointScale`:
- Cone envelope profile `envelope(y)` tapering smoothly from wide base to narrow tip.
- **Needles & snow-dusted branch tips:** 24 vertical whorls of drooping parabolic branches (`y + 0.06*sL - 0.20*sL^2`), surface normals + ambient occlusion + snow tips, `growTime` rising smoothly bottom-to-top (`0.2s → 5.2s`), recording branch tip positions for fairy lights.
- **Dark inner cone:** depth-occluding dark evergreen core (`growTime` matched to height) so background stars never bleed through gaps.
- **Trunk:** cylindrical textured brown bark from `groundY` up into lower cone.
- **Gold tinsel garland:** `3.6` spiral turns wrapping bottom-to-top with scalloped downward swags (`-0.07 * Math.abs(Math.sin(...))`), `growTime` `5.0s → 7.4s`.
- **34 Baubles:** Fibonacci-sphere clusters (mostly red, plus gold and silver/white) popping in (`pop = 1`) during `7.2s → 9.0s`.
- **170 Fairy Lights:** sampled without replacement from branch tips (warm amber-gold + warm white), `growTime` `8.0s → 11.2s`, randomized twinkle `phase`.
- **6–7 3D Base Presents:** positioned around base (`groundY`) with varied sizes/rotations and crossed ribbons + top bows (red/gold, gold/red, green/red, blue/gold), popping in during `9.6s → 11.8s`.
- Pack all points tightly into flat `Float32Array` / `Uint8Array` buffers (zero object-per-point overhead).

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/layout-tree.test.js`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add js/layout.js js/treeData.js tests/layout-tree.test.js
git commit -m "feat: add responsive centered ASCII layout and 3D tree point-cloud generator"
```

---

### Task 3: Snow Blizzard, Falling ASCII Gift Sprites, Landing Bursts & Sparkle Motes

**Files:**
- Create: `js/rain.js`
- Test: `tests/rain.test.js`

**Interfaces:**
- Consumes: `createRng`, `clamp` from `js/utils.js`
- Produces:
  - `js/rain.js`:
    - `GIFT_SPRITES`: predefined multi-char colorful ASCII gift templates (`5×4` and `3×3`, each with character rows and cell role `'bow' | 'ribbon' | 'box' | 'empty'`) + festive color palettes (red/gold, emerald/red, royal-blue/gold, gold/red, white/red)
    - `createRainSystem({ maxSnow, maxGifts, seed? }) -> RainState` where `RainState = { snow: { x, y, layer, speed, phase, charCode }, activeSnowCount, gifts, bursts, sparkles }`
    - `updateRain(state, dt, worldTime, layout, { stormIntensity, isOpenPalm, sparkleBoost, isComplete }) -> void`
      - Ambient snow always runs (~20% of `maxSnow`); as `stormIntensity` ramps `0 → 1`, active snow smoothly scales up to 100% of `maxSnow` across full `layout.cols × layout.rows`.
      - While `isOpenPalm` is true, spawns colorful falling ASCII gift sprites across `[2, layout.cols - 6]` up to `maxGifts`; when `isOpenPalm` becomes false, stops spawning new gifts while existing gifts continue falling until landing at `groundBottomRow` and triggering a brief ASCII sparkle burst (`*`, `+`, `.`).
      - When `isComplete && sparkleBoost > 0.05`, emits rising golden/warm-white ASCII sparkle motes spiraling around the centered tree silhouette.

- [ ] **Step 1: Write failing tests in `tests/rain.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRainSystem, updateRain, GIFT_SPRITES } from '../js/rain.js';
import { computeGridLayout } from '../js/layout.js';

const layout = computeGridLayout(1280, 720);

test('GIFT_SPRITES defines both 5x4 and 3x3 colorful ASCII templates', () => {
  assert.ok(GIFT_SPRITES.some((s) => s.height === 4 && s.width === 5));
  assert.ok(GIFT_SPRITES.some((s) => s.height === 3 && s.width === 3));
});

test('open palm ramps active snow count and spawns falling gifts that burst on landing', () => {
  const rain = createRainSystem({ maxSnow: 200, maxGifts: 20, seed: 42 });
  updateRain(rain, 0.05, 1.0, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 0, isComplete: false });
  assert.equal(rain.gifts.length, 0);
  const ambientCount = rain.activeSnowCount;

  for (let i = 0; i < 40; i++) {
    updateRain(rain, 0.05, 1.0 + i * 0.05, layout, { stormIntensity: 1, isOpenPalm: true, sparkleBoost: 0, isComplete: false });
  }
  assert.ok(rain.activeSnowCount >= ambientCount * 3);
  assert.ok(rain.gifts.length > 0 && rain.gifts.length <= 20);

  // Release open palm: no new gifts spawn; existing ones eventually land, burst, and clear
  const peakGifts = rain.gifts.length;
  let sawBurst = false;
  for (let i = 0; i < 300; i++) {
    updateRain(rain, 0.05, 3.0 + i * 0.05, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 0, isComplete: false });
    assert.ok(rain.gifts.length <= peakGifts);
    if (rain.bursts.length > 0) sawBurst = true;
  }
  assert.equal(sawBurst, true);
  assert.equal(rain.gifts.length, 0);
});

test('post-completion sparkleBoost spawns rising sparkle motes around centered tree', () => {
  const rain = createRainSystem({ maxSnow: 120, maxGifts: 12, seed: 9 });
  for (let i = 0; i < 30; i++) {
    updateRain(rain, 0.05, i * 0.05, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 1, isComplete: true });
  }
  assert.ok(rain.sparkles.length > 5);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/rain.test.js`  
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `js/rain.js`**

Implement `GIFT_SPRITES`, `createRainSystem`, and `updateRain`:
- Pre-allocate snow particle arrays (position normalized `0..1` in X/Y so viewport resizes never break snow distribution, depth layer `0..2`, fall speed, wind phase, char `*` / `+` / `o` / `.`).
- Falling gifts track `(xNorm, yRow, vy, swayAmp, swayPhase, spriteIdx, paletteIdx)`, falling down to a randomized landing row inside `[layout.groundHorizonRow + 2, layout.groundBottomRow]`, then removing the gift and pushing 6–8 short-lived sparkle burst motes (`*`, `+`, `.` in box/ribbon gold & white, lifetime `~0.55s`).
- Rising sparkle motes spawn around the centered tree cone whenever `isComplete && sparkleBoost > 0.05`, drifting upward with gentle spiral offset and fading out cleanly.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/rain.test.js`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add js/rain.js tests/rain.test.js
git commit -m "feat: add snowstorm, falling ASCII gift rain, bursts, and sparkle motes"
```

---

### Task 4: Pure Scale-Invariant Hand Gesture & Frontal X-Y Circular Twirl Math

**Files:**
- Create: `js/gestureMath.js`
- Test: `tests/gestureMath.test.js`

**Interfaces:**
- Consumes: `CONFIG.gestures` from `js/config.js`, `dist2` from `js/utils.js`
- Produces:
  - `js/gestureMath.js`:
    - `evaluateHandPose(landmarks, cfg?) -> { valid, handSize, isPointingUp, isOpenPalm, fingertip: { x, y }, avgExtRatio }`
      - Mirrors X (`mx = 1 - lm.x`), computes `handSize = dist(lm[0], lm[9])`, rejects if `handSize < cfg.minHandSize`.
      - `isPointingUp`: index `#8` extended upward (`lm[8].y < lm[6].y`, `dist(8,0)/handSize > 1.42`, `dist(8,0) > dist(6,0) * 1.15`) AND middle/ring/pinky curled (`dist(tip,0) < dist(pip,0) * 1.12 || dist(tip,0)/handSize < 1.38`).
      - `isOpenPalm`: all 4 fingers individually extended (`dist(tip,0) > dist(pip,0) * 1.12`), `avgExtRatio > cfg.openPalmExtRatio`, AND thumb spread (`dist(4,5)/handSize > 0.45`).
    - `CircularTwirlDetector`:
      - `constructor(cfg?)`
      - `pushSample(x, y, scale, nowMs) -> { isTwirling, speed, signedAngle, radius, consistency }` (also reusable directly by mouse/touch fallback with `scale = minViewport * 0.25`)
      - `decay(nowMs) -> { isTwirling, speed, signedAngle, radius, consistency }` (applies `twirlGraceMs` grace decay and clears buffer once pose breaks > `250ms`)
      - `reset() -> void`
    - `OpenPalmDebouncer`:
      - `constructor(debounceMs?)`
      - `update(rawOpenPalm, nowMs) -> boolean`

- [ ] **Step 1: Write failing tests in `tests/gestureMath.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHandPose, CircularTwirlDetector, OpenPalmDebouncer } from '../js/gestureMath.js';

function makeHand({ scale = 0.2, indexUp = false, openAll = false, tipOffset = { x: 0, y: 0 } }) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7, z: 0 }));
  lm[0] = { x: 0.5, y: 0.7, z: 0 };
  lm[9] = { x: 0.5, y: 0.7 - scale, z: 0 };
  lm[5] = { x: 0.5 - 0.25 * scale, y: 0.7 - 0.9 * scale, z: 0 };
  lm[6] = { x: 0.5 - 0.25 * scale, y: 0.7 - 1.35 * scale, z: 0 };
  lm[8] = {
    x: 0.5 - 0.25 * scale + tipOffset.x,
    y: 0.7 - (indexUp || openAll ? 1.85 : 1.0) * scale + tipOffset.y,
    z: 0,
  };
  const others = [[10, 12, 0], [14, 16, 0.2], [18, 20, 0.4]];
  for (const [pip, tip, dx] of others) {
    lm[pip] = { x: 0.5 + dx * scale, y: 0.7 - 1.25 * scale, z: 0 };
    lm[tip] = { x: 0.5 + dx * scale, y: 0.7 - (openAll ? 1.9 : 0.95) * scale, z: 0 };
  }
  lm[4] = { x: 0.5 - (openAll ? 0.9 : 0.2) * scale, y: 0.7 - 0.8 * scale, z: 0 };
  return lm;
}

test('evaluateHandPose distinguishes pointing-up vs open-palm and rejects tiny/far hands', () => {
  assert.equal(evaluateHandPose(makeHand({ scale: 0.01, indexUp: true })).valid, false);
  const p = evaluateHandPose(makeHand({ scale: 0.18, indexUp: true }));
  assert.equal(p.valid, true);
  assert.equal(p.isPointingUp, true);
  assert.equal(p.isOpenPalm, false);

  const o = evaluateHandPose(makeHand({ scale: 0.18, openAll: true }));
  assert.equal(o.valid, true);
  assert.equal(o.isOpenPalm, true);
  assert.equal(o.isPointingUp, false);
});

test('CircularTwirlDetector detects CW & CCW frontal circles at close and far scales', () => {
  for (const [dir, handSize] of [[1, 0.28], [-1, 0.08]]) {
    const det = new CircularTwirlDetector();
    let res;
    for (let i = 0; i < 12; i++) {
      const a = dir * (i / 10) * Math.PI * 1.4;
      const r = 0.35 * handSize;
      res = det.pushSample(0.5 + Math.cos(a) * r, 0.4 + Math.sin(a) * r, handSize, i * 50);
    }
    assert.equal(res.isTwirling, true, `Failed for dir=${dir}, handSize=${handSize}`);
  }
});

test('CircularTwirlDetector rejects side-to-side shaking and stationary jitter', () => {
  const shake = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const x = 0.5 + Math.sin(i * 1.1) * 0.08;
    const res = shake.pushSample(x, 0.4, 0.18, i * 50);
    assert.equal(res.isTwirling, false);
  }
  const still = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const jitter = (i % 2 ? 1 : -1) * 0.002;
    const res = still.pushSample(0.5 + jitter, 0.4 - jitter, 0.18, i * 50);
    assert.equal(res.isTwirling, false);
  }
});

test('CircularTwirlDetector holds briefly during 280ms grace decay then stops cleanly', () => {
  const det = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const a = (i / 10) * Math.PI * 1.4;
    det.pushSample(0.5 + Math.cos(a) * 0.06, 0.4 + Math.sin(a) * 0.06, 0.18, i * 50);
  }
  assert.equal(det.decay(550 + 100).isTwirling, true);
  assert.equal(det.decay(550 + 350).isTwirling, false);
});

test('OpenPalmDebouncer requires ~160ms steady hold before firing', () => {
  const db = new OpenPalmDebouncer(160);
  assert.equal(db.update(true, 0), false);
  assert.equal(db.update(true, 100), false);
  assert.equal(db.update(true, 170), true);
  assert.equal(db.update(false, 220), false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/gestureMath.test.js`  
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `js/gestureMath.js`**

Implement `evaluateHandPose`, `CircularTwirlDetector` (EMA smoothing `alpha = 0.5` on normalized `(x / scale, y / scale)`, sliding window pruning samples older than `twirlWindowMs`, local centroid `C`, mean radius `rMean`, signed swept angle `Σ atan2(cross, dot)` and directional consistency `|signedAngle| / Σ|Δθ|`, checking `[minTwirlRadius, maxTwirlRadius]`, `|signedAngle| >= minSweptAngle`, `consistency >= minConsistency`, plus grace hold timer `twirlGraceMs`), and `OpenPalmDebouncer`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/gestureMath.test.js`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add js/gestureMath.js tests/gestureMath.test.js
git commit -m "feat: add scale-invariant hand pose and frontal X-Y circular twirl math"
```

---

### Task 5: Hybrid Audio Engine (MP3 Pre-Probe + Synchronous Safari-Safe Web Audio *Last Christmas* Synth)

**Files:**
- Create: `js/audioData.js`
- Create: `js/audio.js`
- Test: `tests/audio.test.js`

**Interfaces:**
- Consumes: `CONFIG.audio` from `js/config.js`
- Produces:
  - `js/audioData.js`:
    - `LAST_CHRISTMAS_SCORE`: `{ bpm, loopBeats, lead: Array<{ beat, dur, midi, vel }>, pad: Array<{ beat, dur, midis, vel }>, bass: Array<{ beat, dur, midi, vel }> }`
    - `midiToFreq(midi: number) -> number`
    - `collectEventsInWindow(events, loopBeats, fromBeat, toBeat) -> Array<{ event, beatOffset }>` (handles seamless wrap-around at `loopBeats`)
  - `js/audio.js`:
    - `createAudioController({ mp3Url?, fetchFn?, AudioCtor?, AudioContextCtor? }) -> { probeMp3(): Promise<boolean>, unlockAudio(): { mode: 'mp3' | 'synth' | 'none' }, toggleMute(): boolean, isMuted(): boolean, getMode(): string }`
      - `probeMp3()` runs quietly during page load (sets internal `hasMp3 = true/false`).
      - `unlockAudio()` executes **100% synchronously** (zero `await` before calling `bgmAudio.play()` or `audioCtx.resume()` + starting lookahead scheduler) so iOS Safari never revokes user activation. If `hasMp3` is true, starts looped MP3 with 1.5s fade-in (falling back to synth if `play()` rejects); otherwise starts the built-in Web Audio *Last Christmas* celesta/pad/bass synth immediately.

- [ ] **Step 1: Write failing tests in `tests/audio.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAST_CHRISTMAS_SCORE, midiToFreq, collectEventsInWindow } from '../js/audioData.js';
import { createAudioController } from '../js/audio.js';

test('LAST_CHRISTMAS_SCORE has valid frequencies and seamless loop-wrap scheduling', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(LAST_CHRISTMAS_SCORE.loopBeats >= 32);
  assert.ok(LAST_CHRISTMAS_SCORE.lead.length >= 24);
  const wrapped = collectEventsInWindow(
    [{ beat: 0, dur: 1, midi: 69, vel: 0.8 }],
    32,
    31.5,
    32.25
  );
  assert.equal(wrapped.length, 1);
  assert.ok(Math.abs(wrapped[0].beatOffset - 0.5) < 1e-6);
});

test('unlockAudio starts synchronously in mp3 mode when pre-probe found bgm.mp3, else synth mode', async () => {
  let playedSync = false;
  class FakeAudio {
    constructor(src) { this.src = src; this.loop = false; this.volume = 1; }
    play() { playedSync = true; return Promise.resolve(); }
  }
  const mp3Ctrl = createAudioController({
    mp3Url: './audio/bgm.mp3',
    fetchFn: async () => ({ ok: true }),
    AudioCtor: FakeAudio,
  });
  assert.equal(await mp3Ctrl.probeMp3(), true);
  const r1 = mp3Ctrl.unlockAudio();
  assert.equal(r1.mode, 'mp3');
  assert.equal(playedSync, true);

  let resumedSync = false;
  class FakeAudioCtx {
    constructor() { this.currentTime = 0; this.destination = {}; }
    resume() { resumedSync = true; return Promise.resolve(); }
    createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    createBiquadFilter() { return { type: 'lowpass', frequency: { value: 2000 }, connect() {} }; }
    createOscillator() { return { type: 'sine', frequency: { value: 440, setValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  }
  const synthCtrl = createAudioController({
    mp3Url: './audio/bgm.mp3',
    fetchFn: async () => ({ ok: false }),
    AudioContextCtor: FakeAudioCtx,
  });
  assert.equal(await synthCtrl.probeMp3(), false);
  const r2 = synthCtrl.unlockAudio();
  assert.equal(r2.mode, 'synth');
  assert.equal(resumedSync, true);
  assert.equal(synthCtrl.toggleMute(), true);
  assert.equal(synthCtrl.isMuted(), true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/audio.test.js`  
Expected: FAIL (`ERR_MODULE_NOT_FOUND`).

- [ ] **Step 3: Implement `js/audioData.js` and `js/audio.js`**

- In `js/audioData.js`: encode a warm, recognizable 80s music-box/celesta arrangement of the *Last Christmas* progression (D major — D → Bm → Em → A7 — with chorus & verse lead melody, sustained soft pad chords, and gentle octave bass pulse over 32–64 beats at `bpm: 108`), plus `midiToFreq` and `collectEventsInWindow`.
- In `js/audio.js`: implement `createAudioController` with `probeMp3()` (1 quiet `HEAD` request catching network errors cleanly), synchronous `unlockAudio()` (1.5s fade-in gain ramp, Web Audio `setInterval` lookahead scheduler scheduling `AudioContext.currentTime + 0.15s` ahead using triangle/sine celesta overtones + lowpass pad + bass), `toggleMute()`, `isMuted()`, and `getMode()`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/audio.test.js`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add js/audioData.js js/audio.js tests/audio.test.js
git commit -m "feat: add Safari-safe hybrid audio engine with Web Audio Last Christmas synth"
```

---

### Task 6: Canvas 2D ASCII Glyph Atlas & Z-Buffered 3D Software Rasterizer

**Files:**
- Create: `js/renderer.js`

**Interfaces:**
- Consumes:
  - `CONFIG` from `js/config.js`
  - `clamp`, `smoothstep`, `createRng` from `js/utils.js`
  - `computeGridLayout`, `projectPoint`, `TREE_WORLD_BOUNDS` from `js/layout.js`
  - `PART_KIND` from `js/treeData.js`
  - `GIFT_SPRITES` from `js/rain.js`
- Produces:
  - `js/renderer.js`:
    - `createAsciiRenderer(canvas, { pixelRatio, bannerMessage }) -> { resize(viewportW, viewportH, safeInsets?), getLayout(), renderFrame({ clockState, treeData, rainState }) }`

- [ ] **Step 1: Implement Glyph Atlas & TypedArray Framebuffer in `js/renderer.js`**

- Build a pre-rendered monospace ASCII alpha-mask atlas for codes `32..126` (`Uint8Array` per glyph at `(cw * dpr, ch * dpr)`) whenever grid metrics change.
- Pre-allocate flat grid buffers (`charBuf: Uint8Array`, `rBuf/gBuf/bBuf: Uint8Array`, `zBuf: Float32Array`) and one reusable `ImageData` (`Uint32Array` pixel view) so `renderFrame()` allocates zero objects per frame.
- Draw layers in exact order each frame:
  1. **Ambient Background:** deep winter midnight fill (`#08090f`) with subtle starry night sky (`+`, `.`, `*` twinkling by `worldTime`) and perspective snowy ground plane (`-`, `=`, `.` receding toward `layout.groundHorizonRow`).
  2. **Z-Buffered 3D Tree (`buildTime > 0`):** iterate `treeData` flat arrays; skip points where `buildTime < growTime`; apply Y-axis rotation (`worldTime * 0.34`), perspective projection via `projectPoint()`, and Z-buffer test; compute directional lighting + ambient occlusion + snowy leading-edge growth glow (`buildTime - growTime < 0.22`) + fairy-light twinkle + post-100% `sparkleBoost` golden vertical shimmer wave and boosted luminance; pick per-part ASCII glyph ramps (`NEEDLE`: `.v%x&#W`, `GARLAND`: `~=#*`, `BAUBLE`: `o%#@`, `LIGHT`: `*o@#`, `GIFT`: `=#%@`, `TRUNK`: `|:H#`, `INNER`: dark occluder).
  3. **Topper 5-Pointed Golden Star (`buildTime >= starStart`):** white-gold initial flash burst + 8 animated ASCII light rays (`|`, `/`, `-`, `\`) radiating around projected `(0, starY, 0)` (longer and brighter when `sparkleBoost > 0`), plus 5-point star core (`@`, `#`, `*`).
  4. **Typewriter Greeting Banner (`buildTime >= msgStart`):** spaced `bannerMessage` centered on `layout.bannerRow` over a cleared dark band, revealing char-by-char with cycling red/gold/green shimmer wave.
  5. **Foreground Rain & Sparkle Motes:** composite ambient/storm snow (`*`, `+`, `o`, `.`), colorful falling ASCII gift sprites from `rainState.gifts` (`GIFT_SPRITES` bow/ribbon/box color roles), landing bursts from `rainState.bursts`, and rising golden sparkle motes from `rainState.sparkles`.
  6. Blit occupied cells from Glyph Atlas into the `Uint32Array` pixel buffer and call `ctx.putImageData(imageData, 0, 0)` once per frame.

- [ ] **Step 2: Smoke-check syntax and imports via Node**

Run: `node --check js/renderer.js`  
Expected: exit code `0` with no syntax errors.

- [ ] **Step 3: Commit**

```bash
git add js/renderer.js
git commit -m "feat: implement Canvas 2D ASCII glyph atlas and Z-buffered 3D renderer"
```

---

### Task 7: MediaPipe Webcam Gesture Controller & Mirrored PiP Trail

**Files:**
- Create: `js/gestures.js`

**Interfaces:**
- Consumes:
  - `@mediapipe/tasks-vision` (`FilesetResolver`, `HandLandmarker`) via CDN `importmap`
  - `CONFIG` from `js/config.js`
  - `evaluateHandPose`, `CircularTwirlDetector`, `OpenPalmDebouncer` from `js/gestureMath.js`
- Produces:
  - `js/gestures.js`:
    - `createGestureController({ videoEl, overlayCanvasEl, onGestureUpdate, onStatusChange, onDebugChange }) -> { preloadModel(): Promise<boolean>, startCamera(): Promise<boolean>, isActive(): boolean }`
      - `preloadModel()` downloads MediaPipe WASM + `hand_landmarker.task` in the background immediately at page boot (trying `delegate: 'GPU'`, falling back to `delegate: 'CPU'`).
      - `startCamera()` requests `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } })`, awaits `preloadModel()` if still in flight, starts the throttled (~20 FPS, `>= 50ms` interval) `predictWebcam()` rAF loop with `requestAnimationFrame` scheduled first and `ERROR_LIMIT = 30` resilience.
      - Draws a faint, glowing gold circular trail behind the mirrored index fingertip (and subtle palm ring when `OPEN_PALM` is active) on `overlayCanvasEl` atop the mirrored webcam preview.

- [ ] **Step 1: Implement `js/gestures.js`**

- Follow `gesture-Christmas_tree-3d_with_photo/js/gestures.js` reliability patterns with matching CDN assets: `WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm'` and `MODEL_PATH = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'`.
- Never throw unhandled rejections if CDN is offline, `getUserMedia` is missing, or user denies permission — return `false` and notify `onStatusChange`.
- Feed `HandLandmarker.detectForVideo(videoEl, now)` results into `evaluateHandPose`, `OpenPalmDebouncer`, and `CircularTwirlDetector` (enforcing mutual exclusion: when `OPEN_PALM` is active, call `twirlDetector.reset()`).
- Emit `{ isTwirling, twirlSpeed, isOpenPalm, handDetected, activeLabel }` via `onGestureUpdate` and live raw metrics (`size ... · ext ... · ang ... · rad ... · cons ...`) via `onDebugChange`.

- [ ] **Step 2: Smoke-check syntax via Node**

Run: `node --check js/gestures.js`  
Expected: exit code `0`.

- [ ] **Step 3: Commit**

```bash
git add js/gestures.js
git commit -m "feat: add MediaPipe HandLandmarker webcam tracking and PiP trail"
```

---

### Task 8: Entry Page, Midnight-Gold Styling, Minimal UI, Pointer/Space Fallback & Full Verification

**Files:**
- Create: `index.html`
- Create: `css/style.css`
- Create: `js/ui.js`
- Create: `js/main.js`

**Interfaces:**
- Consumes: all modules from Tasks 1–7 (`config.js`, `clock.js`, `treeData.js`, `rain.js`, `gestureMath.js`, `audio.js`, `renderer.js`, `gestures.js`)
- Produces:
  - `js/ui.js`: `createUIController({ onStart, onToggleMute, onFallbackRainChange }) -> { setStatus(text), setDebug(text), setCameraVisible(visible), setFallbackVisible(visible), setMuted(muted) }`
  - Complete runnable web application at `index.html` (no build step; zero replay/restart buttons or `R` shortcuts).

- [ ] **Step 1: Create `index.html`**

Include:
- `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">` and `<meta name="theme-color" content="#08090f">`.
- `<script type="importmap">` pinning `@mediapipe/tasks-vision` to `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm` (matching `WASM_PATH` in `js/gestures.js`).
- Full-viewport `<canvas id="ascii-canvas">`.
- Translucent welcome/entry overlay `#onboarding` (visible by default on every fresh load) displaying the two gestures:
  1. Animated SVG circular-arrow + `☝️` icon: **Giơ ngón trỏ lên & xoay vòng tròn trước camera** *(như vẽ chữ O nhỏ trước gương)* — Xây cây thông từng tầng; dừng xoay sẽ dừng xây; cây xong xoay tiếp để thêm lấp lánh.
  2. `🖐️` **Xòe rộng bàn tay** — Gọi mưa tuyết & mưa quà rơi.
  - Primary CTA button `#start-btn`: **Bắt đầu** (with brief note: bật camera & nhạc Giáng sinh; vẫn dùng được bằng chuột/chạm nếu không bật camera).
- Minimal top-right controls `#top-controls` (hidden until after Start): **Mute/Unmute button** (`#mute-btn`) and **Help `?` button** (`#help-btn`). Explicitly **NO restart/replay button**.
- Help reference modal `#help-modal` (re-shows gesture hints without resetting state).
- Mirrored webcam PiP `#webcam-wrapper` (hidden until camera starts): `<video id="webcam" autoplay playsinline muted>`, `<canvas id="webcam-overlay">`, `#debug-info`, `#status-info`.
- Unobtrusive fallback pill `#fallback-bar` (shown **only** if camera fails/is denied): brief hint `"Kéo xoay vòng để xây cây"` + holdable button `#rain-hold-btn` (`🖐️ Giữ mưa tuyết & quà`).

- [ ] **Step 2: Create `css/style.css`**

Style with the midnight-blue (`#08090f`) & champagne-gold (`#d4af37` / `#fceea7`) palette inspired by `gesture-Christmas_tree-3d_with_photo/css/style.css`:
- `html, body { margin: 0; width: 100%; height: 100dvh; overflow: hidden; background: #08090f; touch-action: none; }`.
- Animated CSS/SVG circular ring on Gesture 1 icon in `#onboarding` (respecting `@media (prefers-reduced-motion: reduce)`).
- Responsive PiP: desktop `200×150px` bottom-left; mobile (`max-width: 720px`) `108×81px` top-left with `env(safe-area-inset-*)` margins so it never obscures the centered tree.
- `.ui-hidden-all` with immediate `pointer-events: none` + `visibility: hidden` fade-out, and `.debug-visible #debug-info { display: block; }`.

- [ ] **Step 3: Implement `js/ui.js` and `js/main.js`**

- `js/ui.js`:
  - Wire `#start-btn` click to invoke `onStart()` synchronously first (so `audio.unlockAudio()` runs before any `await`!), fade out `#onboarding`, show `#top-controls`, then trigger camera startup.
  - Wire `#mute-btn`, `#help-btn`, `#help-close`, `#rain-hold-btn` (pointerdown/pointerup/pointercancel).
  - Keyboard listener: `D` toggles `.debug-visible`, `H` toggles `.ui-hidden-all`, `Escape` closes `#help-modal`, `Space` (keydown/keyup) triggers fallback snow/gift rain when camera is inactive. Ignore `e.metaKey || e.ctrlKey || e.altKey`. Explicitly **do not bind `R` or any restart action**.
- `js/main.js`:
  - Non-blocking boot:
    1. Resolve quality tier (`resolveQualityTier`) & banner message (`resolveBannerMessage`).
    2. Build `treeData`, `rainState`, `clockState`, `renderer`, `audio`, `gestures`.
    3. Immediately start `requestAnimationFrame` loop rendering the ambient Christmas backdrop (`buildTime = 0`) and kick off background `audio.probeMp3()` + `gestures.preloadModel()` in parallel!
  - Pointer/touch circular twirl fallback on `#ascii-canvas`: when dragging pointer/finger on canvas (active when camera isn't actively driving a gesture), feed pointer coordinates into `CircularTwirlDetector` so users without a webcam can circle-drag to build & sparkle identically!
  - Resize & orientationchange handler updates `renderer.resize(window.innerWidth, window.innerHeight)` cleanly.

- [ ] **Step 4: Run full unit test suite**

Run: `npm test` (executes `node --test tests/*.test.js`)  
Expected: ALL unit tests PASS with 0 failures.

- [ ] **Step 5: Run live browser verification across Desktop & Mobile viewports**

Start local server from `ascii-christmas-tree/`:
```bash
python3 -m http.server 8000
```
Verify at `http://localhost:8000` (check both `1440×900` desktop and `390×844` / `375×667` mobile emulation in DevTools, plus real webcam test):
1. **Initial load:** Only starry night sky, perspective snowy ground, and light ambient snow appear behind the welcome card (`buildTime = 0`); zero console errors.
2. **1-tap Start:** Clicking **Bắt đầu** immediately starts *Last Christmas* synth music (or `./audio/bgm.mp3` if placed) AND prompts camera permission; welcome card fades away; no replay/restart button exists anywhere.
3. **Gesture 1 (Frontal X-Y circle):** Holding index finger straight up and drawing small circles facing the camera smoothly grows the tree layer by layer (needles → dark cone → trunk → gold garland → baubles → 170 lights → base gifts → flashing star with 8 rays → `MERRY CHRISTMAS 2026`); stopping circling pauses construction immediately while already-built parts keep rotating & twinkling; resuming circling continues from the exact spot; continuing to circle at 100% triggers extra golden sparkle & rising ASCII motes.
4. **Gesture 2 (Open Palm):** Spreading all 5 fingers unleashes dense snowfall + colorful falling ASCII gift boxes that burst on landing; lowering/closing hand tapers snow back and lets in-flight gifts land smoothly. Works at 0%, mid-build, and 100%.
5. **Responsive framing:** Entire tree (star rays, widest base presents, and `MERRY CHRISTMAS 2026` banner) is centered and completely unclipped on `1440×900`, `1280×720`, `390×844`, and `375×667`.
6. **Fallback & utilities:** Denying camera hides PiP, keeps music & canvas alive, and allows circling with mouse/touch + holding `Space` / fallback button for gift rain; `D` toggles debug ratios; `H` hides/restores UI; reloading the page resets to the welcome backdrop.

- [ ] **Step 6: Final commit**

```bash
git add index.html css/style.css js/ui.js js/main.js
git commit -m "feat: wire entry UI, 1-tap camera+audio unlock, and main render loop"
```
