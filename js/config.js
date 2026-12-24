export const CONFIG = {
  colors: {
    bg: '#08090f',
    bgRgb: [8, 9, 15],
    champagneGold: '#d4af37',
    lightGold: '#fceea7',
    starGold: [255, 224, 96],
    warmLight: [255, 218, 108],
    warmWhite: [255, 242, 216],
    snowWhite: [245, 250, 255],
    red: [242, 42, 46],
    baubleGold: [255, 198, 56],
    silver: [235, 242, 255],
    greenBox: [34, 156, 78],
    blueBox: [52, 114, 232],
    dim: [96, 104, 122],
    accent: [255, 196, 90],
  },

  timeline: {
    growStart: 0.1,
    growEnd: 2.4,
    garlandStart: 2.2,
    garlandEnd: 3.4,
    baublesStart: 3.2,
    baublesEnd: 4.1,
    lightsStart: 3.7,
    lightsEnd: 5.0,
    giftsStart: 4.4,
    giftsEnd: 5.5,
    starStart: 5.4,
    starFlashDuration: 1.1,
    msgStart: 5.9,
    complete: 7.5,
  },

  quality: {
    high: { pointScale: 1.0, maxSnow: 210, maxGifts: 32, pixelRatio: 2 },
    medium: { pointScale: 0.68, maxSnow: 150, maxGifts: 24, pixelRatio: 1.5 },
    low: { pointScale: 0.45, maxSnow: 100, maxGifts: 16, pixelRatio: 1 },
  },

  gestures: {
    minHandSize: 0.04,
    twirlWindowMs: 520,
    twirlGraceMs: 280,
    poseBreakMs: 250,
    minTwirlRadius: 0.08,
    maxTwirlRadius: 1.45,
    minSweptAngle: 1.05,
    minConsistency: 0.58,
    openPalmExtRatio: 1.70,
    openPalmDebounceMs: 160,
    fistExtRatio: 1.42,
    fistDebounceMs: 150,
    indexUpDistRatio: 1.42,
    indexExtRatio: 1.15,
    curledExtRatio: 1.12,
    curledDistRatio: 1.38,
    thumbSpreadRatio: 0.45,
    inferenceIntervalMs: 50,
  },

  audio: {
    mp3Url: './audio/Last-Christmas.mp3',
    fallbackMp3Url: './audio/bgm.mp3',
    fadeInSec: 1.5,
    masterGain: 0.34,
    scheduleIntervalMs: 40,
    lookaheadSec: 0.15,
  },

  defaultMessage: 'MERRY CHRISTMAS 2026',
  fistMessage: 'GIANG SINH VUI VE NHE',
  maxMessageLength: 36,
};

export function detectQualityTier({ isTouch = false, cores = 4, minDimension = 900 } = {}) {
  const narrow = minDimension < 500;
  if (isTouch && (narrow || cores <= 4)) return 'low';
  if (isTouch || cores <= 4) return 'medium';
  return 'high';
}

export function resolveQualityTier(search = '', env = {}) {
  const params = new URLSearchParams(search || '');
  const forced = params.get('quality');
  const valid =
    forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
  const tier = valid ? forced : detectQualityTier(env);
  return { tier, preset: { ...CONFIG.quality[tier] } };
}

export function resolveBannerMessage(search = '', fallback = CONFIG.defaultMessage) {
  const params = new URLSearchParams(search || '');
  const raw = params.get('msg');
  if (raw === null) return fallback;
  const cleaned = raw
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, CONFIG.maxMessageLength);
  return cleaned.length > 0 ? cleaned : fallback;
}
