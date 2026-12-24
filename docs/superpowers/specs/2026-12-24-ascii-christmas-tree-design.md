# Design Document: Gesture-Controlled 3D ASCII Christmas Tree

**Date:** 2026-12-24  
**Project Directory:** `/Users/tai_hungg/coding/christmas/ascii-christmas-tree/`  
**Status:** Approved (ready for implementation in next session)

---

## 1. Intent & Why

Build a live-rendered, real-time web experience (code executing live in the browser — never a pre-rendered video) that fuses two inspirations:

1. **Visual & Choreography Inspiration ([ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4](file:///Users/tai_hungg/coding/christmas/ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4)):** A 3D rotating ASCII point-cloud Christmas tree that builds progressively from the ground up (branches → dark inner cone → trunk → spiral gold tinsel garland → colorful baubles → 170 twinkling fairy lights → 3D gift boxes around the base → flashing 5-pointed star with rays → shimmering `MERRY CHRISTMAS 2026` banner) over a starry night sky and perspective snowy ground plane.
2. **Interaction & Architecture Inspiration ([gesture-Christmas_tree-3d_with_photo](file:///Users/tai_hungg/coding/christmas/gesture-Christmas_tree-3d_with_photo)):** Zero-build Vanilla ES Modules, non-blocking boot with graceful fallback, scale-invariant webcam hand tracking via MediaPipe `HandLandmarker`, midnight-blue & champagne-gold minimalist overlay aesthetic, automatic quality tiers, and frame-rate-independent motion.

When a visitor opens the page, they first see only a calm Christmas winter backdrop (starry sky, perspective snow ground, light snow). A single tap on the welcome overlay smoothly unlocks **both** background music and webcam access without fighting browser autoplay policies. From there, two natural hand gestures bring the scene to life:
- **Pointing the index finger up and tracing small circles facing the camera (frontal X-Y plane, like drawing an "O" in the air)** builds the ASCII tree live like the video (pausing construction the moment the finger stops circling, resuming from the exact progress when circling resumes, and triggering an **extra sparkle boost** if the visitor keeps circling after 100% completion).
- **Opening the palm (spreading all 5 fingers)** unleashes an intense **snow blizzard and colorful falling ASCII gift rain** across the entire screen.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Real-time 3D ASCII rendering in Canvas 2D (Approach 1):** Match the crisp monospace character aesthetic, Z-buffered 3D rotation, per-part ASCII glyph density, colors, and bottom-to-top growth choreography of the reference video at smooth 60 FPS on desktop and mobile.
- **Full-tree centered responsive framing:** Keep the entire tree (from topper star rays down to base presents and greeting banner) cleanly centered and completely visible on both landscape laptops and portrait smartphones, while the starry sky, ground plane, snowfall, and gift rain fill 100% of the viewport.
- **Reliable two-gesture webcam control:** Accurately detect (1) upward index-finger small frontal circles facing the camera (X-Y plane, like tracing an "O" parallel to the screen) and (2) open-palm spread at varying hand distances from the camera, with smooth hysteresis so tracking never feels jittery.
- **Seamless 1-tap audio + camera unlock:** Work reliably on Chrome, Firefox, macOS Safari, and iOS Safari without autoplay failures.
- **Zero-dependency music that also supports real MP3:** Play a pleasant built-in Web Audio API *Last Christmas* synth/music-box arrangement out of the box, while automatically using `./audio/bgm.mp3` if the owner drops an MP3 file into the folder.
- **Graceful degradation:** If camera permission is denied, no webcam exists, or MediaPipe CDN is unreachable, keep the scene and music running with seamless pointer/touch/keyboard fallback interactions.

### Non-Goals
- **No scrolling code panel** beneath the tree (explicitly removed so the centered tree owns the full viewport).
- **No replay / restart button or restart shortcut** (explicitly excluded by the user — reloading the browser page is the sole way to start over).
- **No photo upload / Polaroid gallery** (not carried over from `gesture-Christmas_tree-3d_with_photo`; only the gesture architecture, visual polish, and engineering patterns are borrowed).
- **No build toolchain, framework, or backend server** (pure static HTML/CSS/ES Modules).

### Anti-Goals (Failure Conditions)
- **Clipped tree on mobile or laptop:** Cutting off the topper star, base presents, or greeting text on common phone (e.g., `375×667`, `390×844`) or laptop (`1280×720`, `1440×900`, `1920×1080`) viewports.
- **False gesture triggers:** Triggering tree growth when the user merely holds their hand still or waves side-to-side, or triggering snow/gift rain transiently while transitioning between poses.
- **Frozen/dead canvas when stopping twirl:** Pausing tree construction must freeze only `buildTime`, NEVER freeze 3D rotation, light twinkle, or ambient snowfall.
- **Blocked startup or silent crash:** Failing to render the Christmas backdrop if MediaPipe fails to download or the user declines camera access; or failing to start audio on iOS Safari due to calling `.play()` after an `await`.

---

## 3. Constraints

- **Runtime Context:** Static web app served over HTTPS or `http://localhost` (required by ES Modules and `navigator.mediaDevices.getUserMedia`).
- **Browser Compatibility:** Modern desktop Chrome/Safari/Firefox/Edge and mobile iOS Safari / Android Chrome.
- **Performance Budget:** 60 FPS canvas rendering; MediaPipe inference throttled to ~18–20 FPS so mobile devices do not overheat or drop animation frames; zero per-frame object allocations in render/rasterizer hot loops.
- **Project Isolation:** All new code lives in `/Users/tai_hungg/coding/christmas/ascii-christmas-tree/`, leaving `/Users/tai_hungg/coding/christmas/ref/` and `/Users/tai_hungg/coding/christmas/gesture-Christmas_tree-3d_with_photo/` untouched.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Canvas 2D + TypedArray 3D Engine + Glyph Atlas** | Port the 3D point-cloud + Z-buffer + per-part ASCII shading algorithm to flat `Float32Array`/`Uint8Array` buffers and blit pre-rendered ASCII glyphs onto a full-viewport `<canvas>`. | Faithful 1:1 per-part ASCII craft, ~25 KB JS, instant startup, rock-solid on mobile & WebViews. Real GPU bloom isn't native (simulated lightly if desired). | **Selected (User Pick)** |
| **2. Hybrid CPU Logic + WebGL2 Instanced Glyph Renderer** | Keep CPU 3D ASCII logic, render the character grid via WebGL2 instanced quads + bitmap font texture + bloom shader. | Native GPU bloom & 4K scaling, but higher shader/context complexity and still needs Canvas 2D fallback. | Not selected |
| **3. Three.js 3D Scene + ASCII Post-Processing Shader** | Build 3D meshes in Three.js and convert framebuffer luminance to ASCII via fragment shader. | Easy 3D camera expansion, but ~150 KB+ bundle and loses deliberate per-part ASCII character assignment (ground `-`, snow `+`, garland `~`, sharp banner text). | Not selected |

*Ruled out upfront:* DOM `<pre>`/`<span>` rendering (severe layout/paint jank updating thousands of colored nodes per frame) and Pyodide WebAssembly Python runtime (15–25 MB download, 5–15s cold start).

---

## 5. Architecture & Detailed Design

### 5.1 Directory & Module Structure (Zero-Build ES Modules)

```text
ascii-christmas-tree/
├── index.html          # Entry page, importmap (@mediapipe/tasks-vision), welcome overlay, PiP webcam, micro HUD
├── css/
│   └── style.css       # Full-viewport layout, midnight-blue/champagne-gold onboarding card, responsive PiP, debug/UI-hide states
├── audio/
│   └── .gitkeep        # Optional drop-in spot for bgm.mp3 (auto-detected; falls back to Web Audio synth)
├── js/
│   ├── main.js         # Non-blocking boot, decoupled clocks (worldTime / buildTime), main 60 FPS rAF loop, pointer/key fallback
│   ├── config.js       # Central tunables: colors, build timeline, gesture thresholds, quality tiers (high/medium/low), audio & URL params
│   ├── utils.js        # Frame-rate-independent damp(k, dt), deterministic PRNG (Mulberry32), math/smoothstep helpers
│   ├── treeData.js     # Procedural 3D point-cloud generator (needles, inner dark cone, trunk, tinsel garland, baubles, fairy lights, base gifts)
│   ├── renderer.js     # Responsive full-viewport ASCII grid layout, pre-rendered monospace Glyph Atlas, TypedArray Z-buffer rasterizer, star + banner + sparkle + snow/gift rain
│   ├── rain.js         # Ambient snow + Open-Palm intensified snowstorm + colorful multi-char falling ASCII gift sprites & landing bursts
│   ├── gestures.js     # MediaPipe HandLandmarker loader, throttled VIDEO loop, relative-ratio pose detection, circular twirl winding detector, PiP fingertip trail overlay
│   ├── audio.js        # Background MP3 pre-probe + synchronous Safari-safe unlock + Web Audio API Last Christmas synth/music-box fallback + mute toggle
│   └── ui.js           # Welcome/entry overlay, camera+audio 1-tap start handler, PiP status pill, Help modal, Mute toggle, D (debug) & H (hide UI) shortcuts
└── docs/
    └── superpowers/specs/2026-12-24-ascii-christmas-tree-design.md
```

### 5.2 Decoupled Clocks & State Machine

Two independent clocks keep the scene alive at all times:

- **`worldTime`** (advances continuously every frame with `dt = Math.min(rawDt, 0.1)`):
  - Drives starry night sky twinkle, ambient falling snow, continuous Y-axis tree rotation (`~18°–22°/s`), fairy-light sinusoidal flicker, star shimmer, banner color wave, sparkle-boost particles, and snow/gift rain physics.
- **`buildTime`** (`0.0` to `T_COMPLETE = 16.0` seconds):
  - Starts at `0.0` (only the Christmas backdrop is visible: starry night sky, perspective snow ground plane, gentle falling snow).
  - Advances **only** while the active twirl signal (`INDEX_TWIRL` from webcam or circular pointer/touch fallback) is true:
    - Target build rate `1.0` s/s while twirling (slightly responsive to twirl vigor, clamped `[0.85, 1.35]`).
    - When twirling stops, `buildRate` smoothly decays toward `0` over a ~280 ms grace window using `damp()` so transient camera blur does not cause jagged pauses; once decayed, `buildTime` holds completely steady while already-built parts continue rotating and twinkling via `worldTime`.
  - When `buildTime >= T_COMPLETE`:
    - `buildTime` stays pinned at `T_COMPLETE`.
    - Continuing to twirl smoothly drives `sparkleBoost` (`0 → 1` via `damp`), activating extra shimmer & rising ASCII sparkle particles; stopping twirl smoothly decays `sparkleBoost` back to `0`.

### 5.3 3D ASCII Tree Geometry & Build Choreography (`treeData.js` + `renderer.js`)

Ported faithfully from the procedural point-cloud architecture observed in the reference video:

- **Deterministic seeded PRNG** (so the tree silhouette is consistently lush and balanced across reloads).
- **Quality-tiered point budgets (`applyQuality()` in `config.js`, overrideable via `?quality=high|medium|low`):**
  - `high` (Desktop): ~40,000–45,000 total points, `pixelRatio <= 2`.
  - `medium` (Tablet / mid-tier): ~28,000 points, `pixelRatio <= 1.5`.
  - `low` (Mobile touch / narrow screen / `<= 4` cores): ~18,000 points, `pixelRatio = 1`.
- **Flat TypedArray point storage** (`x, y, z, nx, ny, nz, r, g, b, kind, growTime, phase, popFlag`) — zero GC pressure per frame.
- **Exact Build Timeline (`buildTime` `0s → 16s`):**
  1. `0.0s`: Ambient winter scene only — twinkling night stars (`+`, `.`, `*`), subtle 3D perspective ground plane (`-`, `=`, `.` receding toward horizon), gentle ambient snow.
  2. `0.2s – 5.2s`: **Needles & Drooping Branches** (24 vertical whorls with parabolic drooping arms, denser/wider near bottom, normal + ambient occlusion shading, snow-dusted tips, bright white leading growth rim as `buildTime` rises), **Dark Inner Cone** (depth occlusion blocking sky stars behind foliage), and **Tree Trunk** (textured brown cylinder at base).
  3. `5.0s – 7.4s`: **Gold Tinsel Garland** (3.6 spiral turns wrapping bottom-to-top with scalloped swags, shimmering gold `~`, `=`, `#`, `*`).
  4. `7.2s – 9.0s`: **34 Baubles** (Fibonacci-sphere clusters in red, gold, and silver/white popping into place with specular highlights `@`, `#`, `o`, `%`).
  5. `8.0s – 11.2s`: **170 Fairy Lights** (sampled from branch tips, warm amber-gold and warm-white lights activating progressively and flickering with independent sine phases).
  6. `9.6s – 11.8s`: **6–7 3D Base Presents** (boxes around the base in red/gold, gold/red, green/red, and blue/gold with crossed ribbons and top bows, rotating with the tree).
  7. `11.8s – 13.4s`: **5-Pointed Golden Topper Star** (initial bright white-gold flash + 8 animated ASCII light rays `|`, `/`, `-`, `\`, settling into a warm golden pulse).
  8. `12.8s – 15.8s`: **Greeting Banner** (typewriter reveal of spaced `M E R R Y   C H R I S T M A S   2 0 2 6` — overridable via `?msg=...` or `config.js` — on a subtle cleared dark band below the base gifts, with cycling red/gold/green shimmer).
- **Post-100% Extra Sparkle Boost (`sparkleBoost > 0`):**
  - Raises fairy-light peak luminance and twinkle cadence.
  - Sweeps a rising golden shimmer band vertically up the tree foliage and garland.
  - Extends and brightens the topper star's 8 rays.
  - Spawns golden/warm-white ASCII sparkle motes (`*`, `+`, `.`) spiraling gently upward around the tree silhouette.

### 5.4 Responsive Full-Viewport Centering (`renderer.js`)

- **Canvas sizing:** Fills `100vw × 100dvh` (`window.innerWidth × window.innerHeight`), resizing cleanly on window resize and mobile orientation change.
- **Cell & projection scaling:**
  - Define a fixed logical **Tree Safe Frame** aspect ratio (~`88 × 74` character proportions, roughly `0.78:1` width:height in pixels given monospace cell ratio `cw/ch ≈ 0.62`).
  - Given the current viewport pixel dimensions `(W, H)` minus safe padding (top/bottom margins for controls and safe-area insets):
    - Pick integer monospace glyph cell size `(cw, ch)` such that at least `~70` rows fit vertically on landscape screens and at least `~72` columns fit horizontally on narrow portrait phones (clamped to crisp readable bounds, e.g., `fontPx` between `9px` and `18px`).
    - Compute the full-viewport grid `(cols = floor(W / cw), rows = floor(H / ch))` so ambient stars, ground plane, and snow/gift rain cover 100% of the screen.
    - Project the 3D tree centered at `(cols / 2, rows * 0.50)` with projection scale derived from `min(usableCols / 88, usableRows / 74)` so the topper star rays, widest base presents, and bottom greeting banner **always** fit comfortably inside the screen on both laptops and phones.
- **Fast Glyph Atlas Rendering:**
  - Pre-render printable ASCII characters (`32..126`) into a compact offscreen alpha-mask atlas whenever `(cw, ch, dpr)` changes.
  - Each frame, clear the RGB/Z buffers, draw background stars/ground → Z-buffered 3D tree → topper star + banner → foreground snowstorm, falling ASCII gifts, and sparkle motes → composite into a single `ImageData` (or batched canvas blits) and push once to the visible `<canvas>`.

### 5.5 Hand Gesture Engine (`gestures.js`)

Inspired directly by `gesture-Christmas_tree-3d_with_photo/js/gestures.js`, adapted for our two specific gestures:

- **Model:** `@mediapipe/tasks-vision` `HandLandmarker` (`hand_landmarker/float16/1/hand_landmarker.task`, `runningMode: "VIDEO"`, `numHands: 1`). Try `delegate: "GPU"` first and transparently fall back to `delegate: "CPU"` if WebGL/GPU delegate creation throws.
- **Preloading:** Start loading the MediaPipe WASM fileset and `HandLandmarker` model **immediately at page boot** in the background (non-blocking) while the user sees the welcome card. Only call `getUserMedia` once the user taps Start.
- **Loop Hygiene:** Schedule `requestAnimationFrame` at the start of `predictWebcam()`, throttle inference to ~50 ms (~20 FPS), skip duplicate video frames (`video.currentTime === lastVideoTime`), and guard with `try/catch` + `ERROR_LIMIT = 30`.
- **Scale-Invariant Reference:**
  - `handSize = hypot(lm[9].x - lm[0].x, lm[9].y - lm[0].y)` (Wrist `#0` to Middle MCP `#9`). Ignore frames with `handSize < minHandSize` (`0.04`).
  - Mirror horizontal coordinates (`mx = 1 - lm.x`) to match the `scaleX(-1)` webcam preview.
- **Gesture 1 — Upward Index-Finger Frontal Circle (`INDEX_TWIRL`):**
  - *Physical motion:* User holds the index finger pointing upward and traces small circles in place **parallel to the screen / facing the camera** (frontal X-Y plane, like drawing a small "O" in front of a mirror), clockwise or counter-clockwise.
  - *Upward pointing pose:* Index finger extended upward (`lm[8].y < lm[6].y`, `dist(8, 0) / handSize > 1.42`, `dist(8, 0) > dist(6, 0) * 1.15`) AND Middle (`#12`), Ring (`#16`), Pinky (`#20`) curled (`dist(tip, 0) < dist(pip, 0) * 1.12` or `dist(tip, 0) / handSize < 1.38`).
  - *2D circular winding detector:* Record EMA-smoothed fingertip position `(mx8, my8)` normalized by `handSize` over a ~520 ms sliding ring buffer (resetting the buffer whenever the pointing pose breaks for > 250 ms).
    - Compute local centroid `C`, mean radius `rMean`, signed swept angle `signedAngle = Σ atan2(cross(v_{i-1}, v_i), dot(v_{i-1}, v_i))`, and consistency `|signedAngle| / Σ |Δθ_i|`.
    - Trigger `INDEX_TWIRL` when:
      - `rMean` is within `[0.08, 1.45]` (in `handSize` units — above noise, yet staying comfortably in place),
      - `|signedAngle| >= 1.45` rad (~83° accumulated in ~520 ms, clockwise or counter-clockwise),
      - Directional consistency `>= 0.60` (filters out side-to-side shaking or straight swipes).
  - *Visual feedback on PiP:* Draw a subtle glowing gold 2D circular trail behind the detected index fingertip on an overlay canvas atop the mirrored webcam preview so the user gets immediate visual confirmation of their circular motion.
- **Gesture 2 — Open Palm (`OPEN_PALM`):**
  - *Open-hand pose:* All four fingers (Index, Middle, Ring, Pinky) individually extended (`dist(tip, 0) > dist(pip, 0) * 1.12`) with average extension `avgTipDist / handSize > 1.70`, plus Thumb opened (`dist(4, 5) / handSize > 0.45`).
  - *Debounce:* Require ~160 ms (~3 consecutive inference frames) before engaging storm/gift rain so transient finger opening while transitioning poses never misfires.
  - *Priority:* `OPEN_PALM` and `INDEX_TWIRL` are mutually exclusive by finger count; if `OPEN_PALM` is active, twirl tracking resets cleanly.

### 5.6 Open-Palm Snow Blizzard & Falling ASCII Gift Rain (`rain.js`)

- Runs across the **entire viewport grid** and works in every phase (`buildTime = 0`, mid-build, or 100% complete).
- **Snow Blizzard:** Smoothly interpolates `stormIntensity` (`0 → 1` on open palm, `1 → 0` on release). Scales active snowfall count by 4×–5× with 3 depth layers (`*`, `+`, `o`, `.` in crisp white and pale ice-blue) and gentle sinusoidal wind drift.
- **Falling ASCII Gifts:**
  - While `OPEN_PALM` is active, spawn colorful ASCII present sprites at a lively cadence across the full screen width (capped for performance, e.g., up to 24–36 simultaneous falling gifts depending on quality tier).
  - Each gift is a small multi-colored ASCII art sprite (two sizes for depth: `5×4` and `3×3`, e.g., bow row `^v^` / `~o~`, box body `[#+#]` / `[===]` with distinct box color + contrasting ribbon color: red/gold, emerald/red, royal-blue/gold, gold/red, white/red).
  - Gifts fall with individualized gravity and gentle pendulum horizontal sway; when reaching the ground zone near the bottom of the screen, each gift dissolves into a brief burst of twinkling ASCII sparkles (`*`, `+`, `.`).
  - When the user lowers/closes their hand, spawning stops immediately while existing falling gifts finish drifting down and bursting naturally.

### 5.7 Onboarding, 1-Tap Audio + Camera Flow, and Minimal UI (`ui.js`, `audio.js`)

- **Opening State:** Live starry Christmas ambient canvas immediately fills the viewport behind a centered, translucent dark frosted onboarding card (`midnight blue + champagne gold` palette).
  - Clearly shows the 2 gestures with unmistakable visual cues (including a subtle animated circular-arrow icon next to Gesture 1 so users immediately perform a frontal X-Y circle facing the camera rather than a flat horizontal swirl):
    1. `☝️` + animated circular path icon: **Giơ ngón trỏ lên & xoay vòng tròn trước camera** *(như vẽ chữ O nhỏ trước gương)* — Xây cây thông (dừng xoay sẽ dừng xây; cây xong xoay tiếp sẽ thêm hiệu ứng lấp lánh).
    2. `🖐️` **Xòe rộng bàn tay** — Gọi mưa tuyết & mưa quà rơi.
  - One primary action button: **`Bắt đầu`** (with a short subtitle noting camera & music will turn on, and mouse/touch still works without camera).
  - Always shown on fresh page load (never skipped via `localStorage`), because every fresh load requires a user gesture to unlock audio and camera cleanly.
- **Synchronous Safari-Safe Audio + Camera Unlock:**
  - Right at page load (while the user reads the welcome card), `audio.js` performs a quiet background check (`HEAD ./audio/bgm.mp3`) to know in advance whether a local MP3 file exists.
  - Inside the `Bắt đầu` click handler, **before any `await`**:
    1. **Synchronously** start music (either `bgmAudio.play()` if `./audio/bgm.mp3` was detected, or create/resume `AudioContext` and start the built-in Web Audio API *Last Christmas* synth/music-box loop) with a smooth 1.5s volume fade-in.
    2. Fade out the welcome card.
    3. Asynchronously request `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })` and attach the live stream to the mirrored PiP preview.
- **Web Audio API *Last Christmas* Arrangement (Built-in Fallback):**
  - Clean step-sequencer scheduler (`AudioContext.currentTime` lookahead, immune to tab/frame jitter) synthesizing the iconic *Last Christmas* chorus + verse melody in a warm 80s celesta/music-box voice, supported by soft filtered triangle/sine pad chords and gentle bass pulse. Loops smoothly and responds cleanly to the mute toggle.
- **Minimal Post-Entry UI:**
  - **No replay / restart button and no restart shortcut** (reloading the page starts fresh).
  - **Top-right micro buttons:** Mute/Unmute icon (`🔊`/`🔇`) and Help icon (`?`, toggles gesture reference card without interrupting tree state).
  - **Webcam PiP (`#webcam-wrapper`):** Bottom-left on desktop, compact top-left on mobile, mirrored video + faint landmark/fingertip-trail overlay canvas + concise 1-line status pill (`☝️ Đang xoay xây cây · 58%`, `✨ Lấp lánh!`, `🖐️ Mưa tuyết & quà!`). Automatically hidden if camera is denied/unavailable.
  - **Fallback Controls (only surfaced cleanly if camera is unavailable/denied):** Small unobtrusive hint/pill (`Kéo xoay vòng để xây cây · Giữ Space / nút Mưa quà`) so touch/desktop users without webcams can experience 100% of the effects.
  - **Utility hotkeys (from gesture repo):** `D` toggles live gesture debug metrics (`size`, `angle`, `radius`, `ext`, `state`), `H` toggles hiding all UI overlays for clean viewing/recording, `Escape` closes the Help modal.

---

## 6. Decisions Made by User vs. Left to the Builder

### Decided by User
- Rendering approach: **Approach 1 (Canvas 2D + TypedArray 3D Engine + Glyph Atlas)**.
- Layout: Tree centered in the middle of the screen, framed in full on both laptop and mobile; **no scrolling code panel** beneath the tree.
- Entry flow: Opens on Christmas background only, smoothly prompts/unlocks both camera access and background music.
- Gesture 1: Point index finger up and trace small frontal circles facing the camera (X-Y plane, like drawing an "O") → builds tree progressively; stop circling → pause build; resume circling → continue build; after 100% completion, continued circling triggers extra sparkle effects.
- Gesture 2: Open palm → snow blizzard and falling gifts rain.
- Audio: Built-in *Last Christmas* via Web Audio API by default (no mandatory MP3), with automatic support if the user drops an MP3 file in later.
- Restart behavior: **No restart/replay button**; reload page to start over.
- Location: New project directory inside `/Users/tai_hungg/coding/christmas/`.

### Left to the Builder
- Exact color hex values, ASCII character ramp tuning, and branch-whorl point counts per quality tier so visual density closely matches the reference video.
- Exact musical voicing, ADSR envelopes, and chord voicing of the Web Audio API *Last Christmas* synth arrangement.
- Exact ASCII sprite patterns for the falling mini gift boxes and sparkle particles.
- Exact gesture numeric threshold calibration (all exposed in `js/config.js` and inspectable with `D` debug mode).
- Exact safe-area margins and PiP dimensions across breakpoints.
