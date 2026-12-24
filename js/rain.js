import { clamp, createRng } from './utils.js';

export const GIFT_SPRITES = [
  {
    width: 5,
    height: 4,
    rows: [' ^v^ ', '[#+#]', '[===]', '[#+#]'],
    roles: [
      ['empty', 'bow', 'bow', 'bow', 'empty'],
      ['box', 'box', 'ribbon', 'box', 'box'],
      ['box', 'ribbon', 'ribbon', 'ribbon', 'box'],
      ['box', 'box', 'ribbon', 'box', 'box'],
    ],
  },
  {
    width: 3,
    height: 3,
    rows: ['~o~', '[+]', '[=]'],
    roles: [
      ['bow', 'bow', 'bow'],
      ['box', 'ribbon', 'box'],
      ['box', 'ribbon', 'box'],
    ],
  },
];

export const GIFT_PALETTES = [
  { box: [235, 58, 62], ribbon: [255, 214, 84], bow: [255, 232, 140] },
  { box: [42, 168, 92], ribbon: [238, 64, 68], bow: [255, 118, 118] },
  { box: [62, 126, 240], ribbon: [255, 214, 84], bow: [255, 234, 150] },
  { box: [248, 198, 62], ribbon: [228, 48, 52], bow: [255, 108, 108] },
  { box: [238, 244, 255], ribbon: [235, 58, 62], bow: [255, 118, 118] },
];

const SNOW_CHARS = [42, 43, 111, 46]; // '*', '+', 'o', '.'
const BURST_CHARS = [42, 43, 46]; // '*', '+', '.'

export function createRainSystem({ maxSnow = 200, maxGifts = 24, seed = 1337 } = {}) {
  const rng = createRng(seed);
  const snowX = new Float32Array(maxSnow);
  const snowY = new Float32Array(maxSnow);
  const snowLayer = new Uint8Array(maxSnow);
  const snowSpeed = new Float32Array(maxSnow);
  const snowPhase = new Float32Array(maxSnow);
  const snowChar = new Uint8Array(maxSnow);

  for (let i = 0; i < maxSnow; i++) {
    const layer = i % 3; // 0 = far, 1 = mid, 2 = near
    snowX[i] = rng();
    snowY[i] = rng();
    snowLayer[i] = layer;
    snowSpeed[i] = 0.048 + layer * 0.04 + rng() * 0.032;
    snowPhase[i] = rng() * Math.PI * 2;
    snowChar[i] =
      layer === 2
        ? rng() < 0.65
          ? SNOW_CHARS[0]
          : SNOW_CHARS[1]
        : layer === 1
          ? rng() < 0.55
            ? SNOW_CHARS[1]
            : SNOW_CHARS[2]
          : SNOW_CHARS[3];
  }

  return {
    rng,
    maxSnow,
    maxGifts,
    snow: {
      x: snowX,
      y: snowY,
      layer: snowLayer,
      speed: snowSpeed,
      phase: snowPhase,
      charCode: snowChar,
    },
    activeSnowCount: maxSnow,
    gifts: [],
    bursts: [],
    sparkles: [],
    giftSpawnTimer: 0,
    sparkleSpawnTimer: 0,
  };
}

export function updateRain(
  state,
  dt,
  worldTime,
  layout,
  {
    isOpenPalm = false,
    sparkleBoost = 0,
    isComplete = false,
    isFrozen = false,
    buildRate = 0,
    buildProgress = 0,
    justCompleted = false,
  } = {}
) {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  const rng = state.rng;

  // 1. Thick constant default snow; freezes completely mid-air on FIST
  state.activeSnowCount = state.maxSnow;
  if (!isFrozen) {
    const { x, y, layer, speed, phase } = state.snow;
    for (let i = 0; i < state.activeSnowCount; i++) {
      y[i] += speed[i] * safeDt;
      x[i] += Math.sin(worldTime * (0.85 + layer[i] * 0.3) + phase[i]) * 0.018 * safeDt;
      if (y[i] >= 1) {
        y[i] -= 1;
        x[i] = rng();
      }
      if (x[i] < 0) x[i] += 1;
      else if (x[i] >= 1) x[i] -= 1;
    }
  }

  // 2. Open palm spawns ONLY colorful falling ASCII gifts (no extra snow storm)
  if (isOpenPalm && !isFrozen) {
    state.giftSpawnTimer -= safeDt;
    while (state.giftSpawnTimer <= 0) {
      state.giftSpawnTimer += 0.11 + rng() * 0.08;
      if (state.gifts.length < state.maxGifts) {
        const spriteIdx = rng() < 0.55 ? 0 : 1;
        const sprite = GIFT_SPRITES[spriteIdx];
        const paletteIdx = Math.floor(rng() * GIFT_PALETTES.length);
        const minLand = Math.min(layout.groundBottomRow, layout.groundHorizonRow + 2);
        const maxLand = Math.max(minLand, layout.groundBottomRow);
        const landingRow = minLand + rng() * (maxLand - minLand);
        const minCol = 2;
        const maxCol = Math.max(minCol + 1, layout.cols - sprite.width - 2);
        const colNorm = (minCol + rng() * (maxCol - minCol)) / Math.max(1, layout.cols);
        state.gifts.push({
          xNorm: colNorm,
          yRow: -sprite.height,
          vy: 14 + rng() * 14,
          swayAmp: 0.8 + rng() * 1.4,
          swayPhase: rng() * Math.PI * 2,
          spriteIdx,
          paletteIdx,
          landingRow,
        });
      }
    }
  } else {
    state.giftSpawnTimer = 0;
  }

  // 3. Advance falling gifts & burst into ASCII sparkles upon landing
  for (let i = state.gifts.length - 1; i >= 0; i--) {
    const g = state.gifts[i];
    const sprite = GIFT_SPRITES[g.spriteIdx];
    if (!isFrozen) {
      g.yRow += g.vy * safeDt;
    }
    if (g.yRow + sprite.height >= g.landingRow) {
      const palette = GIFT_PALETTES[g.paletteIdx];
      const cx = g.xNorm * layout.cols + sprite.width * 0.5;
      const cy = g.landingRow - 0.5;
      const count = 6 + Math.floor(rng() * 3);
      for (let b = 0; b < count; b++) {
        const ang = (Math.PI * (b + 0.25 + rng() * 0.5)) / count;
        const spd = 4 + rng() * 7;
        const col = b % 2 === 0 ? palette.ribbon : b % 3 === 0 ? palette.box : [255, 248, 224];
        state.bursts.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd * (rng() < 0.5 ? -1 : 1),
          vy: -Math.abs(Math.sin(ang) * spd * 0.75) - 1.5,
          life: 0,
          maxLife: 0.45 + rng() * 0.25,
          charCode: BURST_CHARS[b % BURST_CHARS.length],
          r: col[0],
          g: col[1],
          b: col[2],
        });
      }
      state.gifts.splice(i, 1);
    }
  }

  // 4. Advance ground landing bursts
  for (let i = state.bursts.length - 1; i >= 0; i--) {
    const b = state.bursts[i];
    b.life += safeDt;
    if (b.life >= b.maxLife) {
      state.bursts.splice(i, 1);
      continue;
    }
    b.x += b.vx * safeDt;
    b.y += b.vy * safeDt;
    b.vy += 12 * safeDt;
  }

  // 5a. Celebratory burst when tree reaches 100%
  if (justCompleted) {
    const ySpan = Math.max(8, layout.bannerRow - 6);
    const centerRow = layout.centerRow;
    for (let i = 0; i < 28 && state.sparkles.length < 90; i++) {
      state.sparkles.push({
        angle: (i / 28) * Math.PI * 2,
        angSpeed: (i % 2 === 0 ? 1 : -1) * (1.8 + rng() * 1.4),
        radiusCols: Math.max(6, layout.cols * (0.08 + rng() * 0.16)),
        row: centerRow + (rng() - 0.55) * ySpan * 0.75,
        vy: -(7 + rng() * 9),
        life: 0,
        maxLife: 1.0 + rng() * 0.65,
        charCode: BURST_CHARS[i % BURST_CHARS.length],
        warm: i % 3 !== 0,
      });
    }
  }

  // 5b. Rising magic sparks while actively building OR extra sparkles after 100%
  const buildingSparks = !isComplete && buildRate > 0.08 && !isFrozen;
  const completeSparks = isComplete && sparkleBoost > 0.05 && !isFrozen;
  if (buildingSparks || completeSparks) {
    const intensity = buildingSparks ? clamp(buildRate, 0.5, 1.3) : clamp(sparkleBoost, 0.25, 1);
    const interval = (buildingSparks ? 0.045 : 0.075) / intensity;
    state.sparkleSpawnTimer -= safeDt;
    while (state.sparkleSpawnTimer <= 0) {
      state.sparkleSpawnTimer += interval;
      if (state.sparkles.length < 84) {
        const ySpan = Math.max(8, layout.bannerRow - 4);
        const p = buildingSparks ? clamp(buildProgress, 0, 1) : rng() * 0.65;
        const startRow = layout.bannerRow - 4 - p * (ySpan * 0.78);
        const hNorm = clamp((layout.bannerRow - startRow) / ySpan, 0, 1);
        const coneCols = Math.max(5, layout.cols * 0.22 * (1 - hNorm * 0.62));
        state.sparkles.push({
          angle: rng() * Math.PI * 2,
          angSpeed: (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 1.6),
          radiusCols: coneCols * (0.65 + rng() * 0.6),
          row: startRow,
          vy: -(7 + rng() * 8),
          life: 0,
          maxLife: 0.8 + rng() * 0.55,
          charCode: BURST_CHARS[Math.floor(rng() * BURST_CHARS.length)],
          warm: rng() < 0.72,
        });
      }
    }
  } else {
    state.sparkleSpawnTimer = 0;
  }

  for (let i = state.sparkles.length - 1; i >= 0; i--) {
    const sp = state.sparkles[i];
    sp.life += safeDt;
    if (sp.life >= sp.maxLife || sp.row < 1) {
      state.sparkles.splice(i, 1);
      continue;
    }
    sp.angle += sp.angSpeed * safeDt;
    sp.row += sp.vy * safeDt;
  }
}
