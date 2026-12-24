import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGridLayout,
  projectPoint,
  TREE_WORLD_BOUNDS,
  STAR_SIZE_FACTOR,
  STAR_RAY_MAX_MULT,
} from '../js/layout.js';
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

test('banner and full sparkle star rays clear safeInsets (e.g. 72px fallback bar at bottom)', () => {
  for (const vp of VIEWPORTS) {
    for (const bottomInset of [20, 72]) {
      const layout = computeGridLayout(vp.w, vp.h, { top: 14, bottom: bottomInset, left: 8, right: 8 });
      const starPos = projectPoint(0, TREE_WORLD_BOUNDS.starY, 0, 1, 0, layout);
      const maxRayRows = Math.max(1.3, layout.projScale * STAR_SIZE_FACTOR) * 1.06 * STAR_RAY_MAX_MULT;
      const rayApexRow = starPos.row - maxRayRows;
      const baseBottom = projectPoint(0, TREE_WORLD_BOUNDS.groundY, TREE_WORLD_BOUNDS.maxRadius, 1, 0, layout);
      const bannerBottomPx = (layout.bannerRow + 1) * layout.ch;

      assert.ok(rayApexRow >= 1, `${vp.name} (bottom=${bottomInset}): star ray apex clipped top (${rayApexRow.toFixed(2)})`);
      assert.ok(layout.bannerRow > baseBottom.row, `${vp.name} (bottom=${bottomInset}): banner overlaps tree base`);
      assert.ok(
        bannerBottomPx <= vp.h - bottomInset,
        `${vp.name} (bottom=${bottomInset}): banner bottom (${bannerBottomPx}px) collides with inset`
      );
    }
  }
});

test('buildTreeData produces valid, deterministic, quality-scaled TypedArray buffers covering all 8 parts', () => {
  const high = buildTreeData(1.0, 7);
  const highRepeat = buildTreeData(1.0, 7);
  const low = buildTreeData(0.45, 7);

  assert.ok(high.count >= 35000 && high.count <= 55000, `Unexpected high count: ${high.count}`);
  assert.ok(low.count < high.count * 0.65);
  assert.equal(high.x[100], highRepeat.x[100]);

  const seenKinds = new Set();
  for (let i = 0; i < high.count; i++) {
    assert.ok(Number.isFinite(high.x[i]) && Number.isFinite(high.y[i]) && Number.isFinite(high.z[i]));
    assert.ok(high.growTime[i] >= 0 && high.growTime[i] <= 12.2);
    if (high.kind[i] === PART_KIND.GIFT) {
      const r = Math.hypot(high.x[i], high.z[i]);
      assert.ok(r <= TREE_WORLD_BOUNDS.maxRadius + 0.001, `gift radius ${r} exceeds maxRadius`);
    }
    seenKinds.add(high.kind[i]);
  }
  assert.equal(seenKinds.size, Object.keys(PART_KIND).length);
  assert.ok(high.lightCount >= 140 && high.lightCount <= 180);
});
