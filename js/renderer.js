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
const BANNER_COLORS = [
  [248, 68, 72],
  [255, 214, 84],
  [66, 206, 112],
];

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
  { pixelRatio = 1, bannerMessage = CONFIG.defaultMessage } = {}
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
    const shown = Math.min(bannerText.length, Math.max(0, Math.floor((buildTime - tl.msgStart) * 14)));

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

  function renderFrame({ clockState, treeData, rainState }) {
    const { worldTime, buildTime, sparkleBoost } = clockState;
    const { cols, rows, centerCol, centerRow, projScale, aspect } = layout;
    const totalCells = cols * rows;

    charBuf.fill(0);
    zBuf.fill(1e9);

    // 1. Twinkling starry night sky + receding perspective snowy ground
    for (let i = 0; i < starCount; i++) {
      const twinkle = 0.45 + 0.55 * Math.sin(worldTime * 2.1 + starPhase[i]);
      const br = starShade[i] * twinkle * 225;
      putCell(starCol[i], starRow[i], starChar[i], br * 0.88, br * 0.92, br * 1.08);
    }
    for (let i = 0; i < groundCount; i++) {
      const br = groundShade[i] * 210;
      putCell(groundCol[i], groundRow[i], groundChar[i], br * 0.72, br * 0.78, br * 0.98);
    }

    // 2. Z-buffered 3D rotating ASCII Christmas tree (inlined hot loop — zero allocations)
    if (buildTime > 0 && treeData && treeData.count > 0) {
      const angle = worldTime * 0.34;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const camZ = TREE_WORLD_BOUNDS.camZ;
      const camY = TREE_WORLD_BOUNDS.camY;

      // Normalized warm key light direction (front-upper-right)
      const lx = 0.42;
      const ly = 0.62;
      const lz = 0.66;

      const waveY = -1.05 + ((worldTime * 0.92) % 2.45);
      const showGrowRim = buildTime < CONFIG.timeline.growEnd + 0.6;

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

        const px = xs[i];
        const py = ys[i];
        const pz = zs[i];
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

        const kind = kinds[i];
        const rnx = nxs[i] * cosA - nzs[i] * sinA;
        const rnz = nxs[i] * sinA + nzs[i] * cosA;
        const rny = nys[i];
        const ndotl = rnx * lx + rny * ly + rnz * lz;
        let light = ndotl > 0 ? 0.34 + 0.72 * ndotl : 0.34;

        let rr = rs[i];
        let gg = gs[i];
        let bb = bs[i];
        let ramp = RAMP_NEEDLE;

        const age = buildTime - gTime;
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
          light = 0.72 + 0.45 * Math.sin(worldTime * 3.8 + phases[i]);
        } else if (kind === PART_KIND.BAUBLE) {
          ramp = RAMP_BAUBLE;
          light = ndotl > 0 ? 0.45 + 0.85 * Math.pow(ndotl, 1.4) : 0.4;
        } else if (kind === PART_KIND.LIGHT) {
          ramp = RAMP_LIGHT;
          const tw = 0.5 + 0.5 * Math.sin(worldTime * (4.2 + 1.8 * sparkleBoost) + phases[i]);
          light = 0.42 + (0.85 + 0.42 * sparkleBoost) * tw;
        } else if (kind === PART_KIND.GIFT) {
          ramp = RAMP_GIFT;
          light = ndotl > 0 ? 0.42 + 0.78 * ndotl : 0.35;
        }

        // Bright snowy leading rim while the tree grows upward
        if (showGrowRim && age < 0.22 && kind <= PART_KIND.TRUNK) {
          const rim = 1 - age / 0.22;
          rr += (245 - rr) * rim;
          gg += (252 - gg) * rim;
          bb += (248 - bb) * rim;
          light = Math.max(light, 1.05);
        }

        // Pop-in flash for baubles and base presents
        if (pops[i] === 1 && age < 0.24) {
          light += 0.55 * (1 - age / 0.24);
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
  }

  return {
    resize,
    getLayout: () => layout,
    renderFrame,
  };
}
