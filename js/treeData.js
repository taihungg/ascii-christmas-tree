import { CONFIG } from './config.js';
import { TREE_WORLD_BOUNDS } from './layout.js';
import { clamp, createRng } from './utils.js';

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export const PART_KIND = {
  NEEDLE: 0,
  SNOW_NEEDLE: 1,
  INNER: 2,
  TRUNK: 3,
  GARLAND: 4,
  BAUBLE: 5,
  LIGHT: 6,
  GIFT: 7,
};

function makeRandn(rng) {
  let spare = null;
  return function randn() {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    const mag = Math.sqrt(-2 * Math.log(u));
    spare = mag * Math.sin(TAU * v);
    return mag * Math.cos(TAU * v);
  };
}

function fibSphere(n) {
  const pts = new Array(n);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * i;
    pts[i] = [Math.cos(theta) * radius, y, Math.sin(theta) * radius];
  }
  return pts;
}

function norm3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function envelope(y) {
  const { treeY0, treeY1 } = TREE_WORLD_BOUNDS;
  const u = clamp((y - treeY0) / (treeY1 - treeY0), 0, 1);
  return 0.88 * Math.pow(1 - u, 0.85) * (0.94 + 0.06 * Math.sin(u * Math.PI * 10));
}

function growTimeAt(y) {
  const { groundY, treeY1 } = TREE_WORLD_BOUNDS;
  const { growStart, growEnd } = CONFIG.timeline;
  const u = clamp((y - groundY) / (treeY1 - groundY), 0, 1);
  return growStart + (growEnd - growStart) * u;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function buildTreeData(pointScale = 1.0, seed = 7) {
  const rng = createRng(seed);
  const randn = makeRandn(rng);
  const scale = clamp(pointScale, 0.25, 1.5);
  const { groundY, treeY0, treeY1 } = TREE_WORLD_BOUNDS;
  const tl = CONFIG.timeline;

  const xs = [];
  const ys = [];
  const zs = [];
  const nxs = [];
  const nys = [];
  const nzs = [];
  const rs = [];
  const gs = [];
  const bs = [];
  const kinds = [];
  const growTimes = [];
  const phases = [];
  const pops = [];
  const tips = [];

  function pushPoint(x, y, z, nx, ny, nz, r, g, b, kind, growTime, phase = 0, pop = 0) {
    xs.push(x);
    ys.push(y);
    zs.push(z);
    nxs.push(nx);
    nys.push(ny);
    nzs.push(nz);
    rs.push(clampByte(r));
    gs.push(clampByte(g));
    bs.push(clampByte(b));
    kinds.push(kind);
    growTimes.push(growTime);
    phases.push(phase);
    pops.push(pop);
  }

  // 1. Needles: 24 whorls of drooping branches, denser & longer toward the bottom
  const whorls = 24;
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1);
    const y = treeY0 + 0.02 + (treeY1 - 0.06 - (treeY0 + 0.02)) * t;
    const u = (y - treeY0) / (treeY1 - treeY0);
    const R = envelope(y) + 0.05;
    const nb = Math.floor(6 + 12 * (1 - u));
    const baseGrow = growTimeAt(y);

    for (let b = 0; b < nb; b++) {
      const a = (TAU * (b + 0.5 * rng())) / nb + i * 0.77;
      const L = R * (0.85 + 0.23 * rng());
      const n = Math.max(6, Math.floor((18 + 135 * L) * scale));
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const sx = -dz;
      const sz = dx;

      for (let j = 0; j < n; j++) {
        const s = Math.pow(rng(), 0.65);
        const spread = (0.025 + 0.09 * s) * randn();
        const sl = s * L;
        const px = dx * sl + sx * spread;
        const pz = dz * sl + sz * spread;
        const py = y + 0.06 * sl - 0.20 * sl * sl + 0.012 * randn();
        const [nx, ny, nz] = norm3(
          dx * 0.75 + 0.3 * randn(),
          0.55 + 0.3 * randn(),
          dz * 0.75 + 0.3 * randn()
        );
        const ao = (0.30 + 0.70 * Math.pow(s, 1.3)) * (0.75 + 0.35 * rng());
        const snow = s > 0.5 && rng() < 0.06 * s && ny > 0.5;
        if (snow) {
          pushPoint(
            px,
            py,
            pz,
            nx,
            ny,
            nz,
            CONFIG.colors.snowWhite[0],
            CONFIG.colors.snowWhite[1],
            CONFIG.colors.snowWhite[2],
            PART_KIND.SNOW_NEEDLE,
            baseGrow + 0.45 * s,
            0,
            0
          );
        } else {
          const shade = rng();
          const r = (0.10 + 0.12 * shade) * 255 * ao;
          const g = (0.48 + 0.38 * shade) * 255 * ao;
          const bl = (0.18 + 0.14 * shade) * 255 * ao;
          pushPoint(px, py, pz, nx, ny, nz, r, g, bl, PART_KIND.NEEDLE, baseGrow + 0.45 * s, 0, 0);
        }
      }

      const tipLen = 0.93 * L;
      tips.push([dx * tipLen, y + 0.06 * tipLen - 0.20 * tipLen * tipLen, dz * tipLen]);
    }
  }

  // 2. Dark inner cone so sky stars never bleed through foliage
  const innerCount = Math.floor(4200 * scale);
  for (let i = 0; i < innerCount; i++) {
    const y = treeY0 + (treeY1 - 0.1 - treeY0) * rng();
    const phi = rng() * TAU;
    const rad = 0.6 * envelope(y);
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const [nx, ny, nz] = norm3(cp, 0.3, sp);
    pushPoint(
      cp * rad,
      y,
      sp * rad,
      nx,
      ny,
      nz,
      19,
      80,
      30,
      PART_KIND.INNER,
      growTimeAt(y),
      0,
      0
    );
  }

  // 3. Textured brown bark trunk
  const trunkCount = Math.floor(1100 * scale);
  for (let i = 0; i < trunkCount; i++) {
    const y = groundY + (treeY0 + 0.1 - groundY) * rng();
    const phi = rng() * TAU;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const bark = 0.75 + 0.25 * Math.sign(Math.sin(phi * 30 + y * 5));
    pushPoint(
      cp * 0.08,
      y,
      sp * 0.08,
      cp,
      0,
      sp,
      107 * bark,
      61 * bark,
      31 * bark,
      PART_KIND.TRUNK,
      growTimeAt(y),
      0,
      0
    );
  }

  // 4. Gold tinsel garland spiraling in scalloped swags
  const garlandSteps = Math.floor(1350 * scale);
  const turns = 3.6;
  const strands = 3;
  for (let i = 0; i < garlandSteps; i++) {
    const u = i / Math.max(1, garlandSteps - 1);
    const yg = treeY0 + 0.15 + (treeY1 - treeY0 - 0.45) * u;
    const ag = TAU * turns * u + 0.9;
    const swag = -0.07 * Math.abs(Math.sin(ag * 2.5));
    const rg = envelope(yg) + 0.07;
    const ca = Math.cos(ag);
    const sa = Math.sin(ag);
    const growT = tl.garlandStart + u * (tl.garlandEnd - tl.garlandStart);
    for (let st = 0; st < strands; st++) {
      const [nx, ny, nz] = norm3(ca + 0.6 * randn(), 0.3 + 0.6 * randn(), sa + 0.6 * randn());
      pushPoint(
        ca * rg + 0.016 * randn(),
        yg + swag + 0.016 * randn(),
        sa * rg + 0.016 * randn(),
        nx,
        ny,
        nz,
        255,
        206,
        68,
        PART_KIND.GARLAND,
        growT,
        rng() * TAU,
        0
      );
    }
  }

  // 5. 34 Baubles (mostly red, plus gold and silver)
  const baubleSphere = fibSphere(Math.max(24, Math.round(72 * scale)));
  const baubleCount = 34;
  for (let k = 0; k < baubleCount; k++) {
    const u = (k + rng()) / baubleCount;
    const y = treeY0 + 0.08 + u * (treeY1 - treeY0 - 0.38);
    const a = k * 2.39996 + rng() * 0.4;
    const env = envelope(y);
    const cx = Math.cos(a) * env;
    const cy = y - 0.03;
    const cz = Math.sin(a) * env;
    const rad = 0.058 + 0.032 * (1 - u);
    const roll = rng();
    const col =
      roll < 0.50
        ? CONFIG.colors.red
        : roll < 0.85
          ? CONFIG.colors.baubleGold
          : CONFIG.colors.silver;
    const growT = tl.baublesStart + rng() * (tl.baublesEnd - tl.baublesStart);
    for (let j = 0; j < baubleSphere.length; j++) {
      const [sx, sy, sz] = baubleSphere[j];
      pushPoint(
        cx + sx * rad,
        cy + sy * rad,
        cz + sz * rad,
        sx,
        sy,
        sz,
        col[0],
        col[1],
        col[2],
        PART_KIND.BAUBLE,
        growT,
        0,
        1
      );
    }
  }

  // 6. Up to 170 Fairy Lights sampled without replacement from branch tips
  const tipIndices = tips.map((_, idx) => idx);
  for (let i = tipIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = tipIndices[i];
    tipIndices[i] = tipIndices[j];
    tipIndices[j] = tmp;
  }
  const lightCount = Math.min(170, tips.length);
  const bulbSphere = fibSphere(Math.max(6, Math.round(10 * scale)));
  for (let k = 0; k < lightCount; k++) {
    const [tx, ty, tz] = tips[tipIndices[k]];
    const growT = tl.lightsStart + rng() * (tl.lightsEnd - tl.lightsStart);
    const phase = rng() * TAU;
    const col = rng() < 0.8 ? CONFIG.colors.warmLight : CONFIG.colors.warmWhite;
    for (let j = 0; j < bulbSphere.length; j++) {
      const [bx, by, bz] = bulbSphere[j];
      pushPoint(
        tx + bx * 0.03,
        ty + by * 0.03,
        tz + bz * 0.03,
        bx,
        by,
        bz,
        col[0],
        col[1],
        col[2],
        PART_KIND.LIGHT,
        growT,
        phase,
        0
      );
    }
  }

  // 7. 6 3D Base Presents with crossed ribbons and top bows (dist <= 1.02 keeps corners <= maxRadius 1.28)
  const gifts = [
    [0.3, 0.94, 0.28, 0.24, 0.26, 0.4, CONFIG.colors.red, CONFIG.colors.baubleGold],
    [1.45, 0.99, 0.25, 0.28, 0.25, 0.1, CONFIG.colors.blueBox, CONFIG.colors.baubleGold],
    [2.55, 0.93, 0.32, 0.18, 0.24, 1.0, CONFIG.colors.baubleGold, CONFIG.colors.red],
    [3.65, 1.0, 0.23, 0.25, 0.23, 0.6, CONFIG.colors.red, CONFIG.colors.silver],
    [4.68, 0.95, 0.29, 0.22, 0.27, 0.1, CONFIG.colors.greenBox, CONFIG.colors.red],
    [5.62, 1.02, 0.24, 0.20, 0.24, 0.8, CONFIG.colors.red, CONFIG.colors.baubleGold],
  ];
  const bowLoop = fibSphere(Math.max(16, Math.round(48 * scale)));
  const faceNormals = [
    [0, 1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];

  for (let gi = 0; gi < gifts.length; gi++) {
    const [ang, dist, w, h, d, rot, bodyCol, ribCol] = gifts[gi];
    const gx = Math.cos(ang) * dist;
    const gz = Math.sin(ang) * dist;
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const growT = tl.giftsStart + (gi / Math.max(1, gifts.length - 1)) * (tl.giftsEnd - tl.giftsStart);

    const areas = [w * d, h * d, h * d, h * w, h * w];
    const areaSum = areas[0] + areas[1] + areas[2] + areas[3] + areas[4];
    const cdf = [];
    let acc = 0;
    for (let f = 0; f < 5; f++) {
      acc += areas[f] / areaSum;
      cdf.push(acc);
    }

    const pts = Math.max(80, Math.floor(2400 * areaSum * scale));
    for (let i = 0; i < pts; i++) {
      const pick = rng();
      let face = 4;
      for (let f = 0; f < 5; f++) {
        if (pick <= cdf[f]) {
          face = f;
          break;
        }
      }
      const fa = rng() - 0.5;
      const fb = rng() - 0.5;
      let lx;
      let ly;
      let lz;
      if (face === 0) {
        lx = fa * w;
        ly = h;
        lz = fb * d;
      } else if (face === 1) {
        lx = w * 0.5;
        ly = (fb + 0.5) * h;
        lz = fa * d;
      } else if (face === 2) {
        lx = -w * 0.5;
        ly = (fb + 0.5) * h;
        lz = fa * d;
      } else if (face === 3) {
        lx = fa * w;
        ly = (fb + 0.5) * h;
        lz = d * 0.5;
      } else {
        lx = fa * w;
        ly = (fb + 0.5) * h;
        lz = -d * 0.5;
      }

      const [fnx, fny, fnz] = faceNormals[face];
      const onX = Math.abs(lx) < 0.022;
      const onZ = Math.abs(lz) < 0.022;
      const isRibbon = face === 0 ? onX || onZ : face <= 2 ? onZ : onX;
      const col = isRibbon ? ribCol : bodyCol;

      const wx = gx + lx * cr - lz * sr;
      const wy = groundY + ly;
      const wz = gz + lx * sr + lz * cr;
      const wnx = fnx * cr - fnz * sr;
      const wnz = fnx * sr + fnz * cr;
      pushPoint(wx, wy, wz, wnx, fny, wnz, col[0], col[1], col[2], PART_KIND.GIFT, growT, 0, 1);
    }

    // Two-loop ribbon bow on top of the box
    for (const side of [-1, 1]) {
      for (let j = 0; j < bowLoop.length; j++) {
        const [bx, by, bz] = bowLoop[j];
        const lx = bx * 0.05 + side * 0.045;
        const ly = by * 0.03 + h + 0.025;
        const lz = bz * 0.025;
        const wx = gx + lx * cr - lz * sr;
        const wy = groundY + ly;
        const wz = gz + lx * sr + lz * cr;
        pushPoint(
          wx,
          wy,
          wz,
          bx * cr - bz * sr,
          by,
          bx * sr + bz * cr,
          ribCol[0],
          ribCol[1],
          ribCol[2],
          PART_KIND.GIFT,
          growT + 0.08,
          0,
          1
        );
      }
    }
  }

  const count = xs.length;
  return {
    count,
    lightCount,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    nx: Float32Array.from(nxs),
    ny: Float32Array.from(nys),
    nz: Float32Array.from(nzs),
    r: Uint8Array.from(rs),
    g: Uint8Array.from(gs),
    b: Uint8Array.from(bs),
    kind: Uint8Array.from(kinds),
    growTime: Float32Array.from(growTimes),
    phase: Float32Array.from(phases),
    pop: Uint8Array.from(pops),
  };
}
