import { clamp } from './utils.js';

export const TREE_WORLD_BOUNDS = {
  groundY: -1.12,
  treeY0: -0.96,
  treeY1: 1.04,
  starY: 1.13,
  maxRadius: 1.28,
  camZ: 4.15,
  camY: -0.02,
};

export const STAR_SIZE_FACTOR = 0.038;
export const STAR_RAY_MAX_MULT = 3.9;

export function computeGridLayout(viewportW, viewportH, safeInsets = {}) {
  const safeW = Math.max(300, Math.floor(viewportW || 1280));
  const safeH = Math.max(300, Math.floor(viewportH || 720));

  let ch = clamp(Math.floor(safeH / 64), 8, 18);
  let cw = Math.max(5, Math.round(ch * 0.60));
  while (Math.floor(safeW / cw) < 58 && ch > 8) {
    ch -= 1;
    cw = Math.max(5, Math.round(ch * 0.60));
  }

  const fontPx = ch;
  const aspect = cw / ch;
  const cols = Math.max(52, Math.floor(safeW / cw));
  const rows = Math.max(40, Math.floor(safeH / ch));

  const padTop = Math.max(2, Math.ceil((safeInsets.top || 0) / ch) + 1);
  const padBottom = Math.max(4, Math.ceil((safeInsets.bottom || 0) / ch) + 4);
  const padX = Math.max(2, Math.ceil(Math.max(safeInsets.left || 0, safeInsets.right || 0) / cw) + 1);

  const { starY, groundY, maxRadius, camZ, camY } = TREE_WORLD_BOUNDS;
  const starRayReserve = STAR_SIZE_FACTOR * 1.06 * STAR_RAY_MAX_MULT + 0.015;
  const topUnits = (starY - camY) / camZ + starRayReserve;
  const botUnits = (camY - groundY) / (camZ - maxRadius);
  const maxHorizRatio = maxRadius / Math.sqrt(camZ * camZ - maxRadius * maxRadius);

  const usableRows = Math.max(10, rows - padTop - padBottom);
  const usableHalfCols = Math.max(10, (cols - 2 * padX) * 0.5);
  const projScale = Math.min(
    usableRows / (topUnits + botUnits),
    (usableHalfCols * aspect) / maxHorizRatio
  );

  const totalTreeRows = (topUnits + botUnits) * projScale;
  const centerCol = cols * 0.5;
  const centerRow = padTop + topUnits * projScale + (usableRows - totalTreeRows) * 0.5;

  const baseBottomRow = Math.ceil(centerRow + botUnits * projScale);
  const bannerRow = Math.min(rows - 2, baseBottomRow + 2);
  const groundHorizonRow = Math.round(centerRow + 0.04 * projScale);
  const groundBottomRow = rows - 1;

  return {
    cols,
    rows,
    cw,
    ch,
    fontPx,
    centerCol,
    centerRow,
    projScale,
    aspect,
    bannerRow,
    groundHorizonRow,
    groundBottomRow,
  };
}

export function projectPoint(x, y, z, cosA, sinA, layout) {
  const rx = x * cosA - z * sinA;
  const rz = x * sinA + z * cosA;
  const depth = Math.max(0.25, TREE_WORLD_BOUNDS.camZ - rz);
  const f = layout.projScale / depth;
  const col = layout.centerCol + (rx * f) / layout.aspect;
  const row = layout.centerRow - (y - TREE_WORLD_BOUNDS.camY) * f;
  return { col, row, depth, rx, rz };
}
