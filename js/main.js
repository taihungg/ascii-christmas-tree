import { createAudioController } from './audio.js';
import { createClockState, stepClock } from './clock.js';
import { resolveBannerMessage, resolveQualityTier } from './config.js';
import { CircularTwirlDetector } from './gestureMath.js';
import { createGestureController } from './gestures.js';
import { updateRain, createRainSystem } from './rain.js';
import { createAsciiRenderer } from './renderer.js';
import { buildTreeData } from './treeData.js';
import { createUIController } from './ui.js';

const env = {
  isTouch: Boolean(window.matchMedia?.('(pointer: coarse)').matches),
  cores: navigator.hardwareConcurrency || 4,
  minDimension: Math.min(window.innerWidth, window.innerHeight),
};

const { preset } = resolveQualityTier(location.search, env);
const bannerMessage = resolveBannerMessage(location.search);

const canvas = document.getElementById('ascii-canvas');
const videoEl = document.getElementById('webcam');
const overlayCanvasEl = document.getElementById('webcam-overlay');

const treeData = buildTreeData(preset.pointScale, 7);
const rainState = createRainSystem({ maxSnow: preset.maxSnow, maxGifts: preset.maxGifts });
const clockState = createClockState();
const renderer = createAsciiRenderer(canvas, {
  pixelRatio: preset.pixelRatio,
  bannerMessage,
});

const audio = createAudioController();
const pointerTwirl = new CircularTwirlDetector({
  twirlGraceMs: 0,
  minTwirlRadius: 0.08,
  maxTwirlRadius: 1.65,
  minSweptAngle: 1.35,
  minConsistency: 0.56,
});

let gestureState = {
  isTwirling: false,
  twirlSpeed: 0,
  isOpenPalm: false,
  handDetected: false,
  activeLabel: 'idle',
};
let pointerDragging = false;
let pointerTwirlState = { isTwirling: false, speed: 0 };
let fallbackRainActive = false;
let fallbackVisible = false;
let hasStarted = false;

let ui;

const gestures = createGestureController({
  videoEl,
  overlayCanvasEl,
  onGestureUpdate(update) {
    gestureState = update;
  },
  onStatusChange(text) {
    ui.setStatus(text);
  },
  onDebugChange(text) {
    ui.setDebug(text);
  },
  onFatalError() {
    ui.setCameraVisible(false);
    fallbackVisible = true;
    ui.setFallbackVisible(true);
    handleResize();
  },
});

function handleResize() {
  renderer.resize(window.innerWidth, window.innerHeight, {
    top: 14,
    bottom: fallbackVisible ? 72 : 20,
    left: 8,
    right: 8,
  });
}

ui = createUIController({
  onStart() {
    hasStarted = true;
    // 1. Synchronously unlock audio before any async camera call (iOS Safari safe)
    audio.unlockAudio();
    ui.setMuted(audio.isMuted());

    // 2. Asynchronously request front camera and attach hand tracking
    gestures.startCamera().then((ok) => {
      ui.setCameraVisible(ok);
      fallbackVisible = !ok;
      ui.setFallbackVisible(fallbackVisible);
      handleResize();
    });
  },
  onToggleMute() {
    return audio.toggleMute();
  },
  onFallbackRainChange(active) {
    fallbackRainActive = active;
  },
});

// Kick off non-blocking background preloads while user reads the welcome card
audio.probeMp3();
gestures.preloadModel();

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', handleResize);
handleResize();

// Pointer / touch circular twirl fallback on canvas
function pointerScale() {
  return Math.max(80, Math.min(window.innerWidth, window.innerHeight) * 0.2);
}

canvas.addEventListener('pointerdown', (e) => {
  if (!hasStarted || e.button > 0) return;
  pointerDragging = true;
  canvas.setPointerCapture?.(e.pointerId);
  pointerTwirlState = pointerTwirl.pushSample(
    e.clientX,
    e.clientY,
    pointerScale(),
    performance.now()
  );
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointerDragging || !hasStarted) return;
  pointerTwirlState = pointerTwirl.pushSample(
    e.clientX,
    e.clientY,
    pointerScale(),
    performance.now()
  );
});

function endPointerDrag(e) {
  if (!pointerDragging) return;
  pointerDragging = false;
  if (e && canvas.hasPointerCapture?.(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
}
canvas.addEventListener('pointerup', endPointerDrag);
canvas.addEventListener('pointercancel', endPointerDrag);
window.addEventListener('blur', () => {
  pointerDragging = false;
  pointerTwirl.reset();
  pointerTwirlState = { isTwirling: false, speed: 0 };
});

function updateStatusLabel(isTwirling, isOpenPalm) {
  if (!gestures.isActive()) return;
  const pct = Math.min(100, Math.round((clockState.buildTime / clockState.completeTime) * 100));
  if (isOpenPalm) {
    ui.setStatus('🖐️ Mưa tuyết & quà!');
  } else if (clockState.isComplete && isTwirling) {
    ui.setStatus('✨ Đang lấp lánh!');
  } else if (isTwirling) {
    ui.setStatus(`☝️ Đang xoay xây cây · ${pct}%`);
  } else if (clockState.isComplete) {
    ui.setStatus('🎄 Xoay tiếp để lấp lánh · Xòe tay mưa quà');
  } else if (gestureState.handDetected) {
    ui.setStatus(`☝️ Xoay vòng trước camera · ${pct}%`);
  } else {
    ui.setStatus('Giơ ngón trỏ xoay vòng hoặc xòe tay');
  }
}

let lastFrameMs = performance.now();
let lastStatusMs = 0;

function tick(nowMs) {
  requestAnimationFrame(tick);

  const rawDt = (nowMs - lastFrameMs) / 1000;
  lastFrameMs = nowMs;

  if (!pointerDragging) {
    pointerTwirlState = pointerTwirl.decay(nowMs);
  }

  const useCamera = gestures.isActive() && gestureState.handDetected;
  const isTwirling = useCamera
    ? gestureState.isTwirling
    : gestureState.isTwirling || pointerTwirlState.isTwirling;
  const twirlSpeed = useCamera
    ? gestureState.twirlSpeed
    : Math.max(gestureState.twirlSpeed || 0, pointerTwirlState.speed || 0) || 1;
  const isOpenPalm = gestureState.isOpenPalm || fallbackRainActive;

  stepClock(clockState, rawDt, { isTwirling, twirlSpeed, isOpenPalm });
  updateRain(rainState, rawDt, clockState.worldTime, renderer.getLayout(), {
    stormIntensity: clockState.stormIntensity,
    isOpenPalm,
    sparkleBoost: clockState.sparkleBoost,
    isComplete: clockState.isComplete,
  });

  renderer.renderFrame({ clockState, treeData, rainState });

  if (nowMs - lastStatusMs > 120) {
    lastStatusMs = nowMs;
    updateStatusLabel(isTwirling, isOpenPalm);
  }
}

requestAnimationFrame(tick);
