# Next-Session Implementation Handoff

Use this guide when starting a fresh session with workspace opened at `/Users/tai_hungg/coding/christmas` (so terminal commands, `node --test`, and `python3 -m http.server` work cleanly).

## Reference Files to Read First

1. **Approved Design Spec:** [docs/superpowers/specs/2026-12-24-ascii-christmas-tree-design.md](superpowers/specs/2026-12-24-ascii-christmas-tree-design.md)
2. **Task-by-Task Implementation Plan:** [docs/superpowers/plans/2026-12-24-ascii-christmas-tree.md](superpowers/plans/2026-12-24-ascii-christmas-tree.md)
3. **Visual Reference Video (3D ASCII tree & `christmas_tree.py` math/colors):** `../ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4`
4. **Gesture & Architecture Reference Repo:** `../gesture-Christmas_tree-3d_with_photo/` (especially `js/gestures.js`, `js/config.js`, `js/ui.js`, `css/style.css`, `index.html`)

## Locked User Decisions (Do Not Drift)

- **Location:** `/Users/tai_hungg/coding/christmas/ascii-christmas-tree/` (never alter `../ref/` or `../gesture-Christmas_tree-3d_with_photo/`).
- **Approach:** Approach 1 — Pure Vanilla ES Modules + HTML5 Canvas 2D + `TypedArray` 3D point cloud + pre-rendered ASCII Glyph Atlas (zero build step).
- **No bottom scrolling code panel** — tree stays centered in full view on both landscape laptops and portrait phones.
- **No replay/restart button and no `R` shortcut** — reload the page to start over.
- **Entry flow:** Opens on starry/snowy Christmas backdrop (`buildTime = 0`) behind welcome overlay; clicking **Bắt đầu** synchronously unlocks music (MP3 at `./audio/bgm.mp3` if present, else built-in Web Audio API *Last Christmas* synth) **before** requesting camera access.
- **Gesture 1 (`INDEX_TWIRL`):** Index finger pointing up tracing small **frontal X-Y circles facing the camera** (CW or CCW) → builds tree progressively; stop circling → pause build while already-built tree keeps rotating & twinkling; resume circling → continue build; after 100%, continued circling triggers extra sparkle/shimmer effect.
- **Gesture 2 (`OPEN_PALM`):** Spread all 5 fingers → intensified snow blizzard + colorful falling ASCII gift boxes with ground bursts.

## Suggested Starter Prompt for the Next Session

Copy and paste this into your new session opened in `/Users/tai_hungg/coding/christmas`:

> Hãy đọc tài liệu thiết kế tại `ascii-christmas-tree/docs/superpowers/specs/2026-12-24-ascii-christmas-tree-design.md` và kế hoạch triển khai tại `ascii-christmas-tree/docs/superpowers/plans/2026-12-24-ascii-christmas-tree.md` (cũng có thể tham khảo video `ref/3352b7b131ae4895aa22e0f6a9f5c35f.MP4` và repo `gesture-Christmas_tree-3d_with_photo/`). Hãy triển khai từng task theo đúng kế hoạch, chạy đầy đủ unit test (`npm test`) và kiểm tra hiển thị trực tiếp trên trình duyệt cho cả laptop lẫn mobile.
