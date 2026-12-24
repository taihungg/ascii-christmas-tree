# 🎄 Gesture-Controlled 3D ASCII Christmas Tree

Real-time 3D rotating ASCII Christmas tree rendered live in HTML5 Canvas 2D and controlled touchlessly via webcam hand gestures.

> **Status:** Design & implementation plan finalized — ready to implement in the next session.

## Highlights

- **100% Live Code Rendering (Canvas 2D + TypedArray 3D Engine + Glyph Atlas):** Renders a rotating Z-buffered 3D point-cloud ASCII Christmas tree layer by layer (branches, dark occluding core, trunk, spiral gold tinsel garland, baubles, 170 twinkling fairy lights, 3D base gifts, 5-pointed flashing star with 8 rays, and shimmering greeting banner) — no pre-rendered video.
- **Responsive Centered Framing:** Starry sky, perspective snow ground, snowfall, and gift rain span `100vw × 100dvh`, while the entire tree stays centered and unclipped on both landscape laptops and portrait smartphones.
- **2 Webcam Hand Gestures (MediaPipe `HandLandmarker`):**
  - **☝️ Point index finger up & draw small circles facing the camera (frontal X-Y plane):** Builds the tree live; stopping pauses construction while already-built parts continue rotating and twinkling; resuming continues from the exact progress; continuing to circle after 100% adds an extra golden sparkle effect.
  - **🖐️ Open palm (all 5 fingers spread):** Unleashes an intensified snow blizzard and colorful falling ASCII gift rain with ground sparkle bursts.
- **1-Tap Camera + Music Unlock:** Opens on a calm starry Christmas backdrop; clicking **Bắt đầu** synchronously starts background music (built-in Web Audio API *Last Christmas* synth by default, or your own `./audio/bgm.mp3` if present) and requests front-camera permission.
- **Zero-Build Static App:** Pure Vanilla ES Modules + CDN `importmap`. No bundler or framework required.

## Controls & URL Parameters

- **Restart:** Reload the browser page (intentionally no replay/restart button).
- **Camera Fallback (no webcam / permission denied):** Circle-drag with mouse/touch to build & sparkle; hold `Space` (or fallback button) for snow & gift rain.
- **Hotkeys:** `D` toggle gesture debug ratios · `H` hide/show all UI · `Escape` close Help modal.
- **URL Parameters:**
  - `?quality=high|medium|low` — override auto-detected device quality tier.
  - `?msg=YOUR+MESSAGE` — customize the greeting banner (default: `MERRY CHRISTMAS 2026`).

## Optional Real MP3 Audio

By default, the app plays a built-in Web Audio API *Last Christmas* music-box/synth arrangement with zero audio files required. To use your own recorded MP3 instead, drop it at:

```text
audio/bgm.mp3
```

The page detects it automatically on load and fades it in when you click **Bắt đầu**.

## Running Locally (Once Implemented)

ES Modules and webcam access require `http://localhost` or HTTPS (do not open `index.html` directly via `file://`):

```bash
cd /Users/tai_hungg/coding/christmas/ascii-christmas-tree
python3 -m http.server 8000
# Open http://localhost:8000
```

Run unit tests (zero dependencies, Node 18+):

```bash
npm test
```

## Project Documentation

- **Design Specification:** [docs/superpowers/specs/2026-12-24-ascii-christmas-tree-design.md](docs/superpowers/specs/2026-12-24-ascii-christmas-tree-design.md)
- **Implementation Plan:** [docs/superpowers/plans/2026-12-24-ascii-christmas-tree.md](docs/superpowers/plans/2026-12-24-ascii-christmas-tree.md)
- **Next-Session Handoff Guide:** [docs/HANDOFF.md](docs/HANDOFF.md)
