import { CONFIG } from './config.js';
import { clamp, dist2 } from './utils.js';

const DEFAULT_CFG = CONFIG.gestures;

export function evaluateHandPose(landmarks, cfg = DEFAULT_CFG) {
  if (!landmarks || landmarks.length < 21) {
    return {
      valid: false,
      handSize: 0,
      isPointingUp: false,
      isOpenPalm: false,
      isFist: false,
      fingertip: { x: 0.5, y: 0.5 },
      avgExtRatio: 0,
    };
  }

  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const handSize = dist2(wrist.x, wrist.y, middleMcp.x, middleMcp.y);
  if (handSize < cfg.minHandSize) {
    return {
      valid: false,
      handSize,
      isPointingUp: false,
      isOpenPalm: false,
      isFist: false,
      fingertip: { x: 1 - landmarks[8].x, y: landmarks[8].y },
      avgExtRatio: 0,
    };
  }

  const dTip = (idx) => dist2(landmarks[idx].x, landmarks[idx].y, wrist.x, wrist.y);
  const indexTipD = dTip(8);
  const indexPipD = dTip(6);
  const midTipD = dTip(12);
  const midPipD = dTip(10);
  const ringTipD = dTip(16);
  const ringPipD = dTip(14);
  const pinkyTipD = dTip(20);
  const pinkyPipD = dTip(18);

  const avgExtRatio = (indexTipD + midTipD + ringTipD + pinkyTipD) / (4 * handSize);

  const indexExtended =
    indexTipD / handSize > cfg.indexUpDistRatio && indexTipD > indexPipD * cfg.indexExtRatio;
  const indexPointingUp = indexExtended && landmarks[8].y < landmarks[6].y;

  const isCurled = (tipD, pipD) =>
    tipD < pipD * cfg.curledExtRatio || tipD / handSize < cfg.curledDistRatio;

  const isPointingUp =
    indexPointingUp &&
    isCurled(midTipD, midPipD) &&
    isCurled(ringTipD, ringPipD) &&
    isCurled(pinkyTipD, pinkyPipD);

  const thumbSpread =
    dist2(landmarks[4].x, landmarks[4].y, landmarks[5].x, landmarks[5].y) / handSize;

  const isOpenPalm =
    indexTipD > indexPipD * cfg.curledExtRatio &&
    midTipD > midPipD * cfg.curledExtRatio &&
    ringTipD > ringPipD * cfg.curledExtRatio &&
    pinkyTipD > pinkyPipD * cfg.curledExtRatio &&
    avgExtRatio > cfg.openPalmExtRatio &&
    thumbSpread > cfg.thumbSpreadRatio;

  const isFist =
    !isPointingUp &&
    !isOpenPalm &&
    isCurled(indexTipD, indexPipD) &&
    isCurled(midTipD, midPipD) &&
    isCurled(ringTipD, ringPipD) &&
    isCurled(pinkyTipD, pinkyPipD) &&
    avgExtRatio < cfg.fistExtRatio;

  return {
    valid: true,
    handSize,
    isPointingUp,
    isOpenPalm,
    isFist,
    fingertip: { x: 1 - landmarks[8].x, y: landmarks[8].y },
    avgExtRatio,
  };
}

export class CircularTwirlDetector {
  constructor(cfg = DEFAULT_CFG) {
    this.cfg = { ...DEFAULT_CFG, ...cfg };
    this.samples = [];
    this.smoothX = null;
    this.smoothY = null;
    this.smoothScale = null;
    this.lastActiveMs = -Infinity;
    this.lastSampleMs = -Infinity;
    this.lastSpeed = 1.0;
    this.lastMetrics = { signedAngle: 0, radius: 0, consistency: 0 };
  }

  reset() {
    this.samples = [];
    this.smoothX = null;
    this.smoothY = null;
    this.smoothScale = null;
    this.lastActiveMs = -Infinity;
    this.lastSampleMs = -Infinity;
    this.lastSpeed = 1.0;
    this.lastMetrics = { signedAngle: 0, radius: 0, consistency: 0 };
  }

  pushSample(x, y, scale, nowMs) {
    const safeScale = Math.max(scale || 0, 1e-4);

    if (this.lastSampleMs > -Infinity && nowMs - this.lastSampleMs > this.cfg.poseBreakMs) {
      this.samples = [];
      this.smoothX = null;
      this.smoothY = null;
      this.smoothScale = null;
    }

    const alpha = 0.5;
    if (this.smoothX === null) {
      this.smoothX = x;
      this.smoothY = y;
      this.smoothScale = safeScale;
    } else {
      this.smoothX = this.smoothX * (1 - alpha) + x * alpha;
      this.smoothY = this.smoothY * (1 - alpha) + y * alpha;
      this.smoothScale = this.smoothScale * (1 - alpha) + safeScale * alpha;
    }

    this.lastSampleMs = nowMs;
    this.samples.push({ x: this.smoothX, y: this.smoothY, scale: this.smoothScale, t: nowMs });

    const cutoff = nowMs - this.cfg.twirlWindowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }

    const m = this._analyze();
    this.lastMetrics = m;

    const matched =
      this.samples.length >= 4 &&
      m.radius >= this.cfg.minTwirlRadius &&
      m.radius <= this.cfg.maxTwirlRadius &&
      Math.abs(m.signedAngle) >= this.cfg.minSweptAngle &&
      m.consistency >= this.cfg.minConsistency &&
      m.aspectRatio >= 0.08;

    if (matched) {
      this.lastActiveMs = nowMs;
      const spanSec = Math.max(0.15, (this.samples[this.samples.length - 1].t - this.samples[0].t) / 1000);
      const angVel = Math.abs(m.signedAngle) / spanSec;
      this.lastSpeed = clamp(angVel / 3.4, 1.0, 1.45);
      return {
        isTwirling: true,
        speed: this.lastSpeed,
        signedAngle: m.signedAngle,
        radius: m.radius,
        consistency: m.consistency,
      };
    }

    return this._graceResult(nowMs);
  }

  decay(nowMs) {
    if (this.lastSampleMs > -Infinity && nowMs - this.lastSampleMs > this.cfg.poseBreakMs) {
      this.samples = [];
      this.smoothX = null;
      this.smoothY = null;
      this.smoothScale = null;
    }
    return this._graceResult(nowMs);
  }

  _graceResult(nowMs) {
    const withinGrace =
      this.lastActiveMs > -Infinity && nowMs - this.lastActiveMs <= this.cfg.twirlGraceMs;
    return {
      isTwirling: withinGrace,
      speed: withinGrace ? this.lastSpeed : 0,
      signedAngle: this.lastMetrics.signedAngle,
      radius: this.lastMetrics.radius,
      consistency: this.lastMetrics.consistency,
    };
  }

  _analyze() {
    const n = this.samples.length;
    if (n < 3) return { signedAngle: 0, radius: 0, consistency: 0, aspectRatio: 0 };

    let cx = 0;
    let cy = 0;
    let scaleSum = 0;
    for (let i = 0; i < n; i++) {
      cx += this.samples[i].x;
      cy += this.samples[i].y;
      scaleSum += this.samples[i].scale;
    }
    cx /= n;
    cy /= n;
    const avgScale = Math.max(scaleSum / n, 1e-4);

    let rSum = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = (this.samples[i].x - cx) / avgScale;
      const dy = (this.samples[i].y - cy) / avgScale;
      rSum += Math.hypot(dx, dy);
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    const radius = rSum / n;

    // Covariance eigenvalue ratio rejects flat side-to-side shaking while accepting ovals/circles
    const trace = sxx + syy;
    const disc = Math.sqrt(Math.max(0, (sxx - syy) * (sxx - syy) + 4 * sxy * sxy));
    const lambdaMax = (trace + disc) * 0.5;
    const lambdaMin = Math.max(0, (trace - disc) * 0.5);
    const aspectRatio = lambdaMax > 1e-9 ? lambdaMin / lambdaMax : 0;

    let signedAngle = 0;
    let absAngle = 0;
    let prevDx = (this.samples[0].x - cx) / avgScale;
    let prevDy = (this.samples[0].y - cy) / avgScale;
    let prevLen = Math.hypot(prevDx, prevDy);

    for (let i = 1; i < n; i++) {
      const dx = (this.samples[i].x - cx) / avgScale;
      const dy = (this.samples[i].y - cy) / avgScale;
      const len = Math.hypot(dx, dy);
      if (prevLen > 1e-5 && len > 1e-5) {
        const cross = prevDx * dy - prevDy * dx;
        const dot = prevDx * dx + prevDy * dy;
        const delta = Math.atan2(cross, dot);
        signedAngle += delta;
        absAngle += Math.abs(delta);
      }
      prevDx = dx;
      prevDy = dy;
      prevLen = len;
    }

    const consistency = absAngle > 1e-5 ? Math.abs(signedAngle) / absAngle : 0;
    return { signedAngle, radius, consistency, aspectRatio };
  }
}

export class PoseDebouncer {
  constructor(debounceMs = DEFAULT_CFG.openPalmDebounceMs) {
    this.debounceMs = debounceMs;
    this.sinceMs = null;
    this.active = false;
  }

  update(rawActive, nowMs) {
    if (!rawActive) {
      this.sinceMs = null;
      this.active = false;
      return false;
    }
    if (this.sinceMs === null) {
      this.sinceMs = nowMs;
    }
    this.active = nowMs - this.sinceMs >= this.debounceMs;
    return this.active;
  }
}

export class OpenPalmDebouncer extends PoseDebouncer {}
