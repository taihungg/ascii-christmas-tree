import { CONFIG } from './config.js';
import {
  STAR_RAY_MAX_MULT,
  STAR_SIZE_FACTOR,
  TREE_WORLD_BOUNDS,
  computeGridLayout,
  projectPoint,
} from './layout.js';
import { GIFT_PALETTES, GIFT_SPRITES } from './rain.js';
import { PART_KIND } from './treeData.js';
import { clamp, createRng, smoothstep } from './utils.js';

const TAU = Math.PI * 2;
const FIRST_CHAR = 32;
const CHAR_COUNT = 95; // ASCII 32..126

const RAMP_NEEDLE = toCodes('.v%x&#W');
const RAMP_SNOW = toCodes('.*+#');
const RAMP_INNER = toCodes('.:');
const RAMP_TRUNK = toCodes('|:H#');
const RAMP_GARLAND = toCodes('~=#*');
const RAMP_BAUBLE = toCodes('o%#@');
const RAMP_LIGHT = toCodes('*o@#');
const RAMP_GIFT = toCodes('=#%@');
const RAY_CHARS = toCodes('-\\|/');
const VORTEX_CHARS = toCodes('~*+@');
const BANNER_COLORS = [
  [248, 68, 72],
  [255, 214, 84],
  [66, 206, 112],
];
const BANNER_CSS_COLORS = ['#f84448', '#ffd654', '#42ce70'];

const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

function toCodes(str) {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i);
  return arr;
}

function packRgb(r, g, b) {
  if (IS_LITTLE_ENDIAN) {
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  return ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
}

function buildGlyphAtlas(gw, gh, fontPx) {
  const canvas = document.createElement('canvas');
  canvas.width = gw;
  canvas.height = gh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const atlas = new Uint8Array(CHAR_COUNT * gw * gh);
  const fontSpec = `600 ${Math.max(7, Math.round(fontPx))}px ui-monospace, "Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", "Courier New", monospace`;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontSpec;

  const halfW = gw * 0.5;
  const halfH = gh * 0.54;

  for (let i = 0; i < CHAR_COUNT; i++) {
    const ch = String.fromCharCode(FIRST_CHAR + i);
    ctx.clearRect(0, 0, gw, gh);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ch, halfW, halfH);
    const data = ctx.getImageData(0, 0, gw, gh).data;
    const baseOffset = i * gw * gh;
    for (let p = 0; p < gw * gh; p++) {
      atlas[baseOffset + p] = data[p * 4 + 3];
    }
  }
  return atlas;
}

function makeStarPolygon(outerR, innerR) {
  const verts = new Float32Array(20);
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    verts[i * 2] = Math.cos(ang) * r;
    verts[i * 2 + 1] = Math.sin(ang) * r;
  }
  return verts;
}

function pointInPoly(px, py, verts) {
  let inside = false;
  for (let i = 0, j = 9; i < 10; j = i++) {
    const xi = verts[i * 2];
    const yi = verts[i * 2 + 1];
    const xj = verts[j * 2];
    const yj = verts[j * 2 + 1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const STAR_POLY = makeStarPolygon(1.0, 0.42);

export function createAsciiRenderer(
  canvas,
  {
    pixelRatio = 1,
    bannerMessage = CONFIG.defaultMessage,
    fistMessage = CONFIG.fistMessage,
  } = {}
) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const bgRgb = CONFIG.colors.bgRgb;
  const bgPacked = packRgb(bgRgb[0], bgRgb[1], bgRgb[2]);

  let layout = computeGridLayout(1280, 720);
  let dpr = 1;
  let pxW = 1280;
  let pxH = 720;
  let gw = 8;
  let gh = 12;
  let offsetX = 0;
  let offsetY = 0;

  let atlas = null;
  let charBuf = null;
  let rBuf = null;
  let gBuf = null;
  let bBuf = null;
  let zBuf = null;
  let imageData = null;
  let pixels32 = null;

  // Seeded backdrop caches rebuilt only on resize
  let starCount = 0;
  let starCol = null;
  let starRow = null;
  let starPhase = null;
  let starChar = null;
  let starShade = null;

  let groundCount = 0;
  let groundCol = null;
  let groundRow = null;
  let groundChar = null;
  let groundShade = null;

  let bannerText = '';

  function rebuildBackdrop() {
    const rng = createRng(2026);
    const { cols, rows, groundHorizonRow } = layout;

    // Upper-sky twinkling stars
    const skyRows = Math.max(4, groundHorizonRow);
    starCount = Math.floor(cols * skyRows * 0.042);
    starCol = new Uint16Array(starCount);
    starRow = new Uint16Array(starCount);
    starPhase = new Float32Array(starCount);
    starChar = new Uint8Array(starCount);
    starShade = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      starCol[i] = Math.floor(rng() * cols);
      starRow[i] = Math.floor(rng() * skyRows);
      starPhase[i] = rng() * TAU;
      const roll = rng();
      starChar[i] = roll < 0.62 ? 46 : roll < 0.88 ? 43 : 42; // '.', '+', '*'
      starShade[i] = 0.38 + rng() * 0.56;
    }

    // Perspective lower snow ground plane
    const gStart = clamp(groundHorizonRow, 0, rows - 1);
    const gRows = Math.max(1, rows - gStart);
    const tempCol = [];
    const tempRow = [];
    const tempChar = [];
    const tempShade = [];
    for (let r = gStart; r < rows; r++) {
      const t = (r - gStart) / Math.max(1, gRows - 1);
      const density = 0.14 + 0.34 * t;
      for (let c = 0; c < cols; c++) {
        if (rng() < density) {
          tempCol.push(c);
          tempRow.push(r);
          const roll = rng();
          tempChar.push(t > 0.55 ? (roll < 0.55 ? 45 : roll < 0.85 ? 61 : 46) : roll < 0.72 ? 45 : 46);
          tempShade.push(0.24 + 0.42 * t * (0.65 + 0.35 * rng()));
        }
      }
    }
    groundCount = tempCol.length;
    groundCol = Uint16Array.from(tempCol);
    groundRow = Uint16Array.from(tempRow);
    groundChar = Uint8Array.from(tempChar);
    groundShade = Float32Array.from(tempShade);
  }

  function resize(viewportW, viewportH, safeInsets = {}) {
    const w = Math.max(300, Math.floor(viewportW || 1280));
    const h = Math.max(300, Math.floor(viewportH || 720));
    dpr = clamp(Math.min(window.devicePixelRatio || 1, pixelRatio), 1, 2);
    layout = computeGridLayout(w, h, safeInsets);

    pxW = Math.max(1, Math.round(w * dpr));
    pxH = Math.max(1, Math.round(h * dpr));
    canvas.width = pxW;
    canvas.height = pxH;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    gw = Math.max(4, Math.min(Math.round(layout.cw * dpr), Math.floor(pxW / layout.cols)));
    gh = Math.max(6, Math.min(Math.round(layout.ch * dpr), Math.floor(pxH / layout.rows)));
    offsetX = Math.max(0, Math.floor((pxW - layout.cols * gw) * 0.5));
    offsetY = Math.max(0, Math.floor((pxH - layout.rows * gh) * 0.5));

    const totalCells = layout.cols * layout.rows;
    charBuf = new Uint8Array(totalCells);
    rBuf = new Uint8Array(totalCells);
    gBuf = new Uint8Array(totalCells);
    bBuf = new Uint8Array(totalCells);
    zBuf = new Float32Array(totalCells);

    imageData = ctx.createImageData(pxW, pxH);
    pixels32 = new Uint32Array(imageData.data.buffer);
    atlas = buildGlyphAtlas(gw, gh, layout.fontPx * (gh / layout.ch));

    const spaced = bannerMessage.split('').join(' ');
    const maxLen = Math.max(8, layout.cols - 4);
    bannerText = spaced.length <= maxLen ? spaced : bannerMessage.slice(0, maxLen);

    rebuildBackdrop();
  }

  function putCell(col, row, chCode, r, g, b, depth) {
    if (col < 0 || col >= layout.cols || row < 0 || row >= layout.rows) return;
    const idx = row * layout.cols + col;
    if (depth !== undefined) {
      if (depth >= zBuf[idx]) return;
      zBuf[idx] = depth;
    }
    charBuf[idx] = chCode;
    rBuf[idx] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
    gBuf[idx] = g < 0 ? 0 : g > 255 ? 255 : g | 0;
    bBuf[idx] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  }

  function drawStar(buildTime, worldTime, sparkleBoost) {
    const tl = CONFIG.timeline;
    if (buildTime < tl.starStart) return;
    const age = buildTime - tl.starStart;
    const on = smoothstep(0, 0.32, age);
    const flash = Math.pow(clamp(1 - age / tl.starFlashDuration, 0, 1), 2);
    const starProj = projectPoint(0, TREE_WORLD_BOUNDS.starY, 0, 1, 0, layout);
    const cx = starProj.col;
    const cy = starProj.row;

    const sg = CONFIG.colors.starGold;
    const baseR = sg[0] + (255 - sg[0]) * flash;
    const baseG = sg[1] + (255 - sg[1]) * flash;
    const baseB = sg[2] + (255 - sg[2]) * flash;
    const power = (1 + 0.9 * flash + 0.45 * sparkleBoost) * (0.94 + 0.1 * Math.sin(worldTime * 4.5));
    const size = Math.max(1.3, layout.projScale * STAR_SIZE_FACTOR) * on * (1 + 0.06 * Math.sin(worldTime * 3.8));

    // Expanding circular supernova shockwave when the topper star ignites
    if (age < 1.15) {
      const shockT = age / 1.15;
      const shockR = size * (1.2 + shockT * 7.8);
      const fade = (1 - shockT) * 0.95;
      const steps = 40;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * TAU;
        const sc = Math.round(cx + (Math.cos(a) * shockR) / layout.aspect);
        const sr = Math.round(cy + Math.sin(a) * shockR);
        const ch = shockT < 0.35 ? 42 : shockT < 0.7 ? 43 : 46; // '*', '+', '.'
        putCell(sc, sr, ch, (220 + 35 * (1 - shockT)) * fade, 232 * fade, 255 * fade);
      }
    }

    // 8 animated light rays (skip rays pointing straight down into the tree)
    for (let k = 0; k < 8; k++) {
      const ang = (k * TAU) / 8 + 0.1 * Math.sin(worldTime * 0.7);
      const sa = Math.sin(ang);
      if (sa > 0.35) continue;
      const ca = Math.cos(ang);
      const evenScale = k % 2 === 0 ? 1.0 : 0.65;
      const rawReach =
        size *
        (2.4 + 0.65 * Math.sin(worldTime * 3.1 + k * 1.3) + 0.85 * sparkleBoost) *
        evenScale;
      const reach = Math.min(rawReach, size * STAR_RAY_MAX_MULT, Math.max(1.5, cy - 1));
      const deg = ((ang * 180) / Math.PI) % 180;
      const normDeg = deg < 0 ? deg + 180 : deg;
      const rayCode = RAY_CHARS[Math.round(normDeg / 45) % 4];
      for (let s = 1.0; s < reach; s += 0.55) {
        const col = Math.round(cx + (ca * s) / layout.aspect);
        const row = Math.round(cy + sa * s);
        const fade = power * 0.72 * (1 - s / reach);
        putCell(col, row, rayCode, baseR * fade, baseG * fade, baseB * fade);
      }
    }

    // Filled 5-pointed star core
    const radCols = Math.ceil((size * 1.2) / layout.aspect);
    const radRows = Math.ceil(size * 1.2);
    for (let dy = -radRows; dy <= radRows; dy++) {
      for (let dx = -radCols; dx <= radCols; dx++) {
        const nx = (dx * layout.aspect) / size;
        const ny = dy / size;
        if (pointInPoly(nx, ny, STAR_POLY)) {
          const dist = Math.hypot(nx, ny);
          const ch = dist < 0.38 ? 64 : dist < 0.72 ? 35 : 42; // '@', '#', '*'
          const shade = power * (1.0 - 0.18 * dist);
          putCell(Math.round(cx + dx), Math.round(cy + dy), ch, baseR * shade, baseG * shade, baseB * shade);
        }
      }
    }
  }

  function drawBanner(buildTime, worldTime) {
    const tl = CONFIG.timeline;
    if (buildTime < tl.msgStart || bannerText.length === 0) return;
    const row = layout.bannerRow;
    const x0 = Math.floor((layout.cols - bannerText.length) * 0.5);
    const shown = Math.min(bannerText.length, Math.max(0, Math.floor((buildTime - tl.msgStart) * 28)));

    // Clear a calm dark band behind the greeting text so ground lines never clash
    const clearLeft = Math.max(0, x0 - 2);
    const clearRight = Math.min(layout.cols - 1, x0 + shown + 2);
    for (let r = Math.max(0, row - 1); r <= Math.min(layout.rows - 1, row + 1); r++) {
      const rowBase = r * layout.cols;
      for (let c = clearLeft; c <= clearRight; c++) {
        charBuf[rowBase + c] = 0;
      }
    }

    for (let i = 0; i < shown; i++) {
      const code = bannerText.charCodeAt(i);
      if (code <= 32) continue;
      const tint = BANNER_COLORS[(Math.floor(i * 0.5) + Math.floor(worldTime * 1.5)) % 3];
      const pulse = 0.85 + 0.25 * Math.sin(worldTime * 5 + i * 0.45);
      putCell(x0 + i, row, code, tint[0] * pulse, tint[1] * pulse, tint[2] * pulse);
    }
  }

  function drawBuildVortex(buildTime, worldTime, cosA, sinA) {
    const tl = CONFIG.timeline;
    if (buildTime <= 0.05 || buildTime > tl.growEnd + 0.55) return;
    const progress = clamp((buildTime - tl.growStart) / Math.max(0.1, tl.growEnd - tl.growStart), 0, 1);
    const frontierY = TREE_WORLD_BOUNDS.groundY + progress * (TREE_WORLD_BOUNDS.treeY1 - TREE_WORLD_BOUNDS.groundY);
    const env = Math.max(0.18, 0.96 * Math.pow(1 - progress * 0.85, 0.82));
    const fade = buildTime > tl.growEnd ? clamp(1 - (buildTime - tl.growEnd) / 0.55, 0, 1) : 1;

    const ringCount = 34;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * TAU + worldTime * 4.2;
      const rad = env * (1.02 + 0.14 * Math.sin(worldTime * 7 + i * 0.9));
      const wx = Math.cos(a) * rad;
      const wz = Math.sin(a) * rad;
      const wy = frontierY + 0.04 * Math.sin(a * 3 + worldTime * 5);
      const p = projectPoint(wx, wy, wz, cosA, sinA, layout);
      const isLead = i % 5 === 0;
      const cr = (isLead ? 255 : 140) * fade;
      const cg = (isLead ? 236 : 252) * fade;
      const cb = (isLead ? 130 : 210) * fade;
      putCell(Math.round(p.col), Math.round(p.row), VORTEX_CHARS[i % VORTEX_CHARS.length], cr, cg, cb, p.depth - 0.12);
    }
  }

  function drawFistBanner(freezeFactor, worldTime) {
    if (freezeFactor <= 0.01 || !fistMessage) return;
    const starProj = projectPoint(0, TREE_WORLD_BOUNDS.starY, 0, 1, 0, layout);
    const spaced = fistMessage.split('').join(' ');
    const text = pxW >= 780 ? spaced : fistMessage;

    const basePx = Math.min(44 * dpr, Math.max(18 * dpr, layout.fontPx * dpr * 2.55));
    const fontFamily = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace';
    ctx.save();
    ctx.font = `800 ${Math.round(basePx)}px ${fontFamily}`;
    const isShortLandscape = pxH <= 460 * dpr;
    const maxTextW = isShortLandscape ? pxW * 0.62 : pxW * 0.92;
    const measuredW = ctx.measureText(text).width || 1;
    const scaleFit = measuredW > maxTextW ? maxTextW / measuredW : 1;
    const fontSize = Math.max(14 * dpr, Math.floor(basePx * scaleFit));
    ctx.font = `800 ${fontSize}px ${fontFamily}`;

    const totalW = ctx.measureText(text).width;
    const starPixelY = offsetY + starProj.row * gh;
    const minTopY = isShortLandscape ? 54 * dpr : fontSize * 0.85;
    const targetY = clamp(
      isShortLandscape ? starPixelY * 0.66 : starPixelY * 0.48,
      minTopY,
      Math.max(minTopY, pxH * 0.24)
    );
    const popScale = 0.92 + 0.08 * freezeFactor;

    ctx.translate(pxW * 0.5, targetY);
    ctx.scale(popScale, popScale);
    ctx.globalAlpha = clamp(freezeFactor, 0, 1);

    // Subtle dark halo behind the giant headline so stars/snow never clash with the letters
    const padX = fontSize * 0.55;
    const padY = fontSize * 0.36;
    ctx.fillStyle = 'rgba(6, 9, 18, 0.72)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-totalW * 0.5 - padX, -fontSize * 0.5 - padY * 0.5, totalW + padX * 2, fontSize + padY, fontSize * 0.35);
    } else {
      ctx.rect(-totalW * 0.5 - padX, -fontSize * 0.5 - padY * 0.5, totalW + padX * 2, fontSize + padY);
    }
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let cursorX = -totalW * 0.5;
    const colorShift = Math.floor(worldTime * 2.1);
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const cwPx = ctx.measureText(ch).width;
      if (ch !== ' ') {
        const col = BANNER_CSS_COLORS[(Math.floor(i * 0.5) + colorShift) % 3];
        const pulse = 0.84 + 0.22 * Math.sin(worldTime * 5.2 + i * 0.42);
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = Math.round(fontSize * 0.42 * pulse);
        ctx.fillText(ch, cursorX, 0);
      }
      cursorX += cwPx;
    }
    ctx.restore();
  }

  function renderFrame({ clockState, treeData, rainState }) {
    const { worldTime, buildTime, sparkleBoost, celebrationTime = -1, freezeFactor = 0 } = clockState;
    const rotTime = clockState.rotationTime !== undefined ? clockState.rotationTime : worldTime;
    const { cols, rows, centerCol, centerRow, projScale, aspect } = layout;

    charBuf.fill(0);
    zBuf.fill(1e9);

    // 1. Twinkling starry night sky + receding perspective snowy ground (warm reflection once tree grows)
    for (let i = 0; i < starCount; i++) {
      const twinkle = 0.45 + 0.55 * Math.sin(worldTime * 2.1 + starPhase[i]);
      const br = starShade[i] * twinkle * 225;
      putCell(starCol[i], starRow[i], starChar[i], br * 0.88, br * 0.92, br * 1.08);
    }
    const groundGlow = buildTime > 0.6 ? clamp((buildTime - 0.6) / 2.5, 0, 1) : 0;
    const glowRadCols = Math.max(8, projScale * 0.36);
    for (let i = 0; i < groundCount; i++) {
      const gc = groundCol[i];
      const gr = groundRow[i];
      const br = groundShade[i] * 210;
      let rr = br * 0.72;
      let gg = br * 0.78;
      let bb = br * 0.98;
      if (groundGlow > 0) {
        const dc = Math.abs(gc - centerCol);
        const dr = Math.abs(gr - (layout.bannerRow - 5));
        const dNorm = Math.hypot(dc / glowRadCols, dr / 10);
        if (dNorm < 1) {
          const gAmt = groundGlow * (1 - dNorm) * (0.45 + 0.15 * Math.sin(worldTime * 2.6));
          rr += (240 - rr) * gAmt * 0.45;
          gg += (208 - gg) * gAmt * 0.52;
          bb += (115 - bb) * gAmt * 0.25;
        }
      }
      putCell(gc, gr, groundChar[i], rr, gg, bb);
    }

    // 2. Z-buffered 3D rotating ASCII Christmas tree (inlined hot loop — zero allocations)
    if (buildTime > 0 && treeData && treeData.count > 0) {
      const angle = rotTime * 0.36;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const camZ = TREE_WORLD_BOUNDS.camZ;
      const camY = TREE_WORLD_BOUNDS.camY;

      // Normalized warm key light direction (front-upper-right)
      const lx = 0.42;
      const ly = 0.62;
      const lz = 0.66;

      const waveY = -1.05 + ((worldTime * 0.92) % 2.45);
      const celebWaveY = celebrationTime >= 0 ? -1.15 + (celebrationTime / 1.55) * 2.65 : -99;
      const showGrowRim = buildTime < CONFIG.timeline.growEnd + 0.6;
      const garlandHeadU = clamp(
        (buildTime - CONFIG.timeline.garlandStart) /
          Math.max(0.1, CONFIG.timeline.garlandEnd - CONFIG.timeline.garlandStart),
        0,
        1
      );
      const garlandHeadY =
        TREE_WORLD_BOUNDS.treeY0 + 0.15 + (TREE_WORLD_BOUNDS.treeY1 - TREE_WORLD_BOUNDS.treeY0 - 0.45) * garlandHeadU;

      const xs = treeData.x;
      const ys = treeData.y;
      const zs = treeData.z;
      const nxs = treeData.nx;
      const nys = treeData.ny;
      const nzs = treeData.nz;
      const rs = treeData.r;
      const gs = treeData.g;
      const bs = treeData.b;
      const kinds = treeData.kind;
      const growTimes = treeData.growTime;
      const phases = treeData.phase;
      const pops = treeData.pop;
      const n = treeData.count;

      for (let i = 0; i < n; i++) {
        const gTime = growTimes[i];
        if (buildTime < gTime) continue;

        const age = buildTime - gTime;
        const kind = kinds[i];

        // Radial unfurl entrance animation for dramatic bottom-to-top materialization
        let px = xs[i];
        const py = ys[i];
        let pz = zs[i];
        if (age < 0.30) {
          const tUnfurl = age / 0.30;
          const easeOut = 1 - (1 - tUnfurl) * (1 - tUnfurl);
          const radial = pops[i] === 1 ? 0.78 + 0.22 * easeOut : 0.86 + 0.14 * easeOut;
          px *= radial;
          pz *= radial;
        }

        const rz = px * sinA + pz * cosA;
        const depth = camZ - rz;
        if (depth < 0.25) continue;

        const rx = px * cosA - pz * sinA;
        const f = projScale / depth;
        const col = Math.round(centerCol + (rx * f) / aspect);
        const row = Math.round(centerRow - (py - camY) * f);
        if (col < 0 || col >= cols || row < 0 || row >= rows) continue;

        const cellIdx = row * cols + col;
        if (depth >= zBuf[cellIdx]) continue;
        zBuf[cellIdx] = depth;

        const rnx = nxs[i] * cosA - nzs[i] * sinA;
        const rnz = nxs[i] * sinA + nzs[i] * cosA;
        const rny = nys[i];
        const ndotl = rnx * lx + rny * ly + rnz * lz;
        let light = ndotl > 0 ? 0.34 + 0.72 * ndotl : 0.34;

        let rr = rs[i];
        let gg = gs[i];
        let bb = bs[i];
        let ramp = RAMP_NEEDLE;

        if (kind === PART_KIND.INNER) {
          ramp = RAMP_INNER;
          light = 0.22;
        } else if (kind === PART_KIND.SNOW_NEEDLE) {
          ramp = RAMP_SNOW;
          light = Math.max(0.72, light);
        } else if (kind === PART_KIND.TRUNK) {
          ramp = RAMP_TRUNK;
        } else if (kind === PART_KIND.GARLAND) {
          ramp = RAMP_GARLAND;
          light = 0.74 + 0.46 * Math.sin(worldTime * 3.8 + phases[i]);
          if (buildTime < CONFIG.timeline.garlandEnd + 0.2 && Math.abs(py - garlandHeadY) < 0.09) {
            rr = 255;
            gg = 248;
            bb = 190;
            light = 1.35;
          }
        } else if (kind === PART_KIND.BAUBLE) {
          ramp = RAMP_BAUBLE;
          light = ndotl > 0 ? 0.45 + 0.85 * Math.pow(ndotl, 1.4) : 0.4;
        } else if (kind === PART_KIND.LIGHT) {
          ramp = RAMP_LIGHT;
          const tw = 0.5 + 0.5 * Math.sin(worldTime * (4.2 + 1.8 * sparkleBoost) + phases[i]);
          light = 0.42 + (0.85 + 0.42 * sparkleBoost) * tw;
          if (age < 0.22) {
            light = 1.45;
            rr = 255;
            gg = 250;
            bb = 210;
          }
        } else if (kind === PART_KIND.GIFT) {
          ramp = RAMP_GIFT;
          light = ndotl > 0 ? 0.42 + 0.78 * ndotl : 0.35;
        }

        // Cyan-white -> champagne-gold -> pine-green leading growth rim
        if (showGrowRim && age < 0.30 && kind <= PART_KIND.TRUNK) {
          const rim = 1 - age / 0.30;
          const rimR = age < 0.14 ? 225 : 255;
          const rimG = age < 0.14 ? 255 : 226;
          const rimB = age < 0.14 ? 252 : 132;
          rr += (rimR - rr) * rim;
          gg += (rimG - gg) * rim;
          bb += (rimB - bb) * rim;
          light = Math.max(light, 1.18);
        }

        // Pop-in flash for baubles and base presents
        if (pops[i] === 1 && age < 0.28) {
          light += 0.68 * (1 - age / 0.28);
        }

        // 100% completion celebratory golden wave sweeping upward
        if (celebrationTime >= 0 && kind !== PART_KIND.INNER) {
          const dCeleb = Math.abs(py - celebWaveY);
          if (dCeleb < 0.28) {
            const cBoost = (1 - dCeleb / 0.28) * clamp(1 - celebrationTime / 2.2, 0, 1);
            rr += (255 - rr) * cBoost * 0.85;
            gg += (242 - gg) * cBoost * 0.85;
            bb += (175 - bb) * cBoost * 0.85;
            light += cBoost * 0.85;
          }
        }

        // Post-100% golden vertical shimmer wave
        if (sparkleBoost > 0.02 && kind !== PART_KIND.INNER) {
          const dWave = Math.abs(py - waveY);
          if (dWave < 0.22) {
            const boost = sparkleBoost * (1 - dWave / 0.22);
            rr += (255 - rr) * boost * 0.65;
            gg += (234 - gg) * boost * 0.65;
            bb += (140 - bb) * boost * 0.65;
            light += boost * 0.62;
          }
        }

        const cIdx = Math.min(ramp.length - 1, Math.max(0, Math.floor(light * (ramp.length - 0.01))));
        charBuf[cellIdx] = ramp[cIdx];
        const cr = rr * light;
        const cg = gg * light;
        const cb = bb * light;
        rBuf[cellIdx] = cr > 255 ? 255 : cr < 0 ? 0 : cr | 0;
        gBuf[cellIdx] = cg > 255 ? 255 : cg < 0 ? 0 : cg | 0;
        bBuf[cellIdx] = cb > 255 ? 255 : cb < 0 ? 0 : cb | 0;
      }

      // Orbiting magic vortex energy ring around the rising tree frontier
      drawBuildVortex(buildTime, worldTime, cosA, sinA);
    }

    // 3. Topper 5-pointed golden star & animated rays
    drawStar(buildTime, worldTime, sparkleBoost);

    // 4. Shimmering typewriter greeting banner
    drawBanner(buildTime, worldTime);

    // 5. Foreground snowfall, colorful ASCII gift rain, ground bursts & sparkle motes
    if (rainState) {
      const snow = rainState.snow;
      const sc = rainState.activeSnowCount;
      for (let i = 0; i < sc; i++) {
        const col = Math.floor(snow.x[i] * cols);
        const row = Math.floor(snow.y[i] * rows);
        const lyr = snow.layer[i];
        const br = lyr === 2 ? 245 : lyr === 1 ? 198 : 148;
        putCell(col, row, snow.charCode[i], br * 0.9, br * 0.95, Math.min(255, br * 1.06));
      }

      const gifts = rainState.gifts;
      for (let i = 0; i < gifts.length; i++) {
        const g = gifts[i];
        const sprite = GIFT_SPRITES[g.spriteIdx];
        const pal = GIFT_PALETTES[g.paletteIdx];
        const sway = Math.sin(worldTime * 2.6 + g.swayPhase) * g.swayAmp;
        const baseCol = Math.round(g.xNorm * cols + sway);
        const baseRow = Math.round(g.yRow);
        for (let sr = 0; sr < sprite.height; sr++) {
          const rowStr = sprite.rows[sr];
          const roleRow = sprite.roles[sr];
          for (let sc2 = 0; sc2 < sprite.width; sc2++) {
            const role = roleRow[sc2];
            if (role === 'empty') continue;
            const rgb = role === 'bow' ? pal.bow : role === 'ribbon' ? pal.ribbon : pal.box;
            putCell(baseCol + sc2, baseRow + sr, rowStr.charCodeAt(sc2), rgb[0], rgb[1], rgb[2]);
          }
        }
      }

      const bursts = rainState.bursts;
      for (let i = 0; i < bursts.length; i++) {
        const b = bursts[i];
        const fade = 1 - b.life / b.maxLife;
        putCell(Math.round(b.x), Math.round(b.y), b.charCode, b.r * fade, b.g * fade, b.b * fade);
      }

      const sparkles = rainState.sparkles;
      for (let i = 0; i < sparkles.length; i++) {
        const sp = sparkles[i];
        const lifeT = sp.life / sp.maxLife;
        const fade = Math.sin(lifeT * Math.PI);
        const col = Math.round(centerCol + Math.cos(sp.angle) * sp.radiusCols);
        const row = Math.round(sp.row);
        if (sp.warm) {
          putCell(col, row, sp.charCode, 255 * fade, 224 * fade, 118 * fade);
        } else {
          putCell(col, row, sp.charCode, 255 * fade, 250 * fade, 232 * fade);
        }
      }
    }

    // 6. Blit occupied ASCII glyphs from alpha-mask atlas into single reusable ImageData
    pixels32.fill(bgPacked);
    const glyphSize = gw * gh;
    const bgR = bgRgb[0];
    const bgG = bgRgb[1];
    const bgB = bgRgb[2];

    for (let r = 0; r < rows; r++) {
      const rowCellBase = r * cols;
      const pyBase = offsetY + r * gh;
      for (let c = 0; c < cols; c++) {
        const idx = rowCellBase + c;
        const code = charBuf[idx];
        if (code <= FIRST_CHAR || code >= FIRST_CHAR + CHAR_COUNT) continue;
        const atlasOffset = (code - FIRST_CHAR) * glyphSize;
        const fgR = rBuf[idx];
        const fgG = gBuf[idx];
        const fgB = bBuf[idx];
        const pxBase = offsetX + c * gw;

        for (let gy = 0; gy < gh; gy++) {
          let dst = (pyBase + gy) * pxW + pxBase;
          let src = atlasOffset + gy * gw;
          for (let gx = 0; gx < gw; gx++) {
            const a = atlas[src++];
            if (a !== 0) {
              const outR = (bgR + (((fgR - bgR) * a) >> 8)) & 255;
              const outG = (bgG + (((fgG - bgG) * a) >> 8)) & 255;
              const outB = (bgB + (((fgB - bgB) * a) >> 8)) & 255;
              pixels32[dst] = IS_LITTLE_ENDIAN
                ? ((255 << 24) | (outB << 16) | (outG << 8) | outR) >>> 0
                : ((outR << 24) | (outG << 16) | (outB << 8) | 255) >>> 0;
            }
            dst += 1;
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);

    // 7. Giant shimmering top banner shown when user holds a closed fist
    drawFistBanner(freezeFactor, worldTime);
  }

  return {
    resize,
    getLayout: () => layout,
    renderFrame,
  };
}
