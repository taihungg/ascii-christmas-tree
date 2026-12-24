import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG } from './config.js';
import {
  CircularTwirlDetector,
  OpenPalmDebouncer,
  PoseDebouncer,
  evaluateHandPose,
} from './gestureMath.js';

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const ERROR_LIMIT = 30;
const TRAIL_MAX_POINTS = 18;
const TRAIL_MAX_AGE_MS = 560;

export function createGestureController({
  videoEl,
  overlayCanvasEl,
  onGestureUpdate = () => {},
  onStatusChange = () => {},
  onDebugChange = () => {},
  onFatalError = () => {},
} = {}) {
  // Grace window is owned solely by stepClock() to avoid double-stacked pause lag
  const twirlDetector = new CircularTwirlDetector({ ...CONFIG.gestures, twirlGraceMs: 0 });
  const openPalmDebouncer = new OpenPalmDebouncer(CONFIG.gestures.openPalmDebounceMs);
  const fistDebouncer = new PoseDebouncer(CONFIG.gestures.fistDebounceMs);
  const overlayCtx = overlayCanvasEl ? overlayCanvasEl.getContext('2d') : null;

  let handLandmarker = null;
  let preloadPromise = null;
  let active = false;
  let running = false;
  let lastVideoTime = -1;
  let lastInferenceMs = 0;
  let consecutiveErrors = 0;
  const trail = [];

  function preloadModel() {
    if (preloadPromise) return preloadPromise;
    preloadPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        try {
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 1,
          });
        } catch {
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 1,
          });
        }
        return true;
      } catch (err) {
        console.warn('[ascii-tree] MediaPipe model load failed; fallback active.', err);
        handLandmarker = null;
        return false;
      }
    })();
    return preloadPromise;
  }

  function resizeOverlay() {
    if (!overlayCanvasEl) return;
    const rect = overlayCanvasEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || overlayCanvasEl.clientWidth || 200));
    const h = Math.max(1, Math.round(rect.height || overlayCanvasEl.clientHeight || 150));
    if (overlayCanvasEl.width !== w || overlayCanvasEl.height !== h) {
      overlayCanvasEl.width = w;
      overlayCanvasEl.height = h;
    }
  }

  function drawOverlay(nowMs, { isPointingUp, isTwirling, isOpenPalm, isFist, palmCenter }) {
    if (!overlayCtx || !overlayCanvasEl) return;
    resizeOverlay();
    const w = overlayCanvasEl.width;
    const h = overlayCanvasEl.height;
    overlayCtx.clearRect(0, 0, w, h);

    while (trail.length > 0 && nowMs - trail[0].t > TRAIL_MAX_AGE_MS) {
      trail.shift();
    }

    if (isFist && palmCenter) {
      const px = palmCenter.x * w;
      const py = palmCenter.y * h;
      overlayCtx.save();
      overlayCtx.strokeStyle = 'rgba(180, 236, 255, 0.9)';
      overlayCtx.lineWidth = 2.5;
      overlayCtx.setLineDash([4, 3]);
      overlayCtx.beginPath();
      overlayCtx.arc(px, py, Math.min(w, h) * 0.16, 0, Math.PI * 2);
      overlayCtx.stroke();
      overlayCtx.restore();
      return;
    }

    if (isOpenPalm && palmCenter) {
      const px = palmCenter.x * w;
      const py = palmCenter.y * h;
      const pulse = 0.9 + 0.14 * Math.sin(nowMs * 0.012);
      overlayCtx.save();
      overlayCtx.strokeStyle = 'rgba(252, 238, 167, 0.85)';
      overlayCtx.lineWidth = 2;
      overlayCtx.beginPath();
      overlayCtx.arc(px, py, Math.min(w, h) * 0.18 * pulse, 0, Math.PI * 2);
      overlayCtx.stroke();
      overlayCtx.restore();
      return;
    }

    if (trail.length >= 2) {
      overlayCtx.save();
      overlayCtx.lineCap = 'round';
      overlayCtx.lineJoin = 'round';
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        const ageRatio = Math.max(0, 1 - (nowMs - b.t) / TRAIL_MAX_AGE_MS);
        overlayCtx.strokeStyle = isTwirling
          ? `rgba(255, 224, 112, ${(ageRatio * 0.92).toFixed(3)})`
          : `rgba(212, 175, 55, ${(ageRatio * 0.52).toFixed(3)})`;
        overlayCtx.lineWidth = isTwirling ? 1.5 + ageRatio * 2.5 : 1 + ageRatio * 1.6;
        overlayCtx.beginPath();
        overlayCtx.moveTo(a.x * w, a.y * h);
        overlayCtx.lineTo(b.x * w, b.y * h);
        overlayCtx.stroke();
      }
      if (isPointingUp) {
        const last = trail[trail.length - 1];
        overlayCtx.fillStyle = isTwirling ? '#fff4c2' : '#d4af37';
        overlayCtx.beginPath();
        overlayCtx.arc(last.x * w, last.y * h, isTwirling ? 4.5 : 3.2, 0, Math.PI * 2);
        overlayCtx.fill();
      }
      overlayCtx.restore();
    }
  }

  function processResult(result, nowMs) {
    if (!result.landmarks || result.landmarks.length === 0) {
      const dec = twirlDetector.decay(nowMs);
      openPalmDebouncer.update(false, nowMs);
      fistDebouncer.update(false, nowMs);
      drawOverlay(nowMs, {
        isPointingUp: false,
        isTwirling: dec.isTwirling,
        isOpenPalm: false,
        isFist: false,
        palmCenter: null,
      });
      onGestureUpdate({
        isTwirling: dec.isTwirling,
        twirlSpeed: dec.speed,
        isOpenPalm: false,
        isFist: false,
        handDetected: false,
        activeLabel: 'idle',
      });
      onDebugChange('no hand');
      return;
    }

    const lm = result.landmarks[0];
    const pose = evaluateHandPose(lm, CONFIG.gestures);
    if (!pose.valid) {
      const dec = twirlDetector.decay(nowMs);
      openPalmDebouncer.update(false, nowMs);
      fistDebouncer.update(false, nowMs);
      drawOverlay(nowMs, {
        isPointingUp: false,
        isTwirling: dec.isTwirling,
        isOpenPalm: false,
        isFist: false,
        palmCenter: null,
      });
      onGestureUpdate({
        isTwirling: dec.isTwirling,
        twirlSpeed: dec.speed,
        isOpenPalm: false,
        isFist: false,
        handDetected: false,
        activeLabel: 'too-far',
      });
      onDebugChange(`size ${pose.handSize.toFixed(3)} (too small)`);
      return;
    }

    const palmActive = openPalmDebouncer.update(pose.isOpenPalm, nowMs);
    const fistActive = !palmActive && fistDebouncer.update(pose.isFist, nowMs);
    let twirlState;
    if (palmActive || fistActive) {
      // Mutual exclusion: open palm or fist cleanly resets twirl winding history
      twirlDetector.reset();
      trail.length = 0;
      twirlState = { isTwirling: false, speed: 0, signedAngle: 0, radius: 0, consistency: 0 };
    } else if (pose.isPointingUp) {
      trail.push({ x: pose.fingertip.x, y: pose.fingertip.y, t: nowMs });
      if (trail.length > TRAIL_MAX_POINTS) trail.shift();
      twirlState = twirlDetector.pushSample(
        pose.fingertip.x,
        pose.fingertip.y,
        pose.handSize,
        nowMs
      );
    } else {
      twirlState = twirlDetector.decay(nowMs);
    }

    const palmCenter = { x: 1 - lm[9].x, y: lm[9].y };
    drawOverlay(nowMs, {
      isPointingUp: pose.isPointingUp,
      isTwirling: twirlState.isTwirling,
      isOpenPalm: palmActive,
      isFist: fistActive,
      palmCenter,
    });

    const activeLabel = fistActive
      ? 'fist'
      : palmActive
        ? 'open-palm'
        : twirlState.isTwirling
          ? 'twirling'
          : pose.isPointingUp
            ? 'pointing'
            : 'hand';

    onGestureUpdate({
      isTwirling: twirlState.isTwirling,
      twirlSpeed: twirlState.speed,
      isOpenPalm: palmActive,
      isFist: fistActive,
      handDetected: true,
      activeLabel,
    });

    onDebugChange(
      `size ${pose.handSize.toFixed(3)} · ext ${pose.avgExtRatio.toFixed(2)} · ang ${twirlState.signedAngle.toFixed(2)} · rad ${twirlState.radius.toFixed(2)} · fist ${fistActive ? 1 : 0} · ${activeLabel}`
    );
  }

  function predictWebcam() {
    if (!running) return;
    // Schedule rAF first so a transient inference error never silently kills tracking
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || !videoEl) return;
    const nowMs = performance.now();
    if (nowMs - lastInferenceMs < CONFIG.gestures.inferenceIntervalMs) return;
    if (videoEl.readyState < 2 || videoEl.currentTime === lastVideoTime) return;

    lastInferenceMs = nowMs;
    lastVideoTime = videoEl.currentTime;

    try {
      const result = handLandmarker.detectForVideo(videoEl, nowMs);
      processResult(result, nowMs);
      consecutiveErrors = 0;
    } catch (err) {
      consecutiveErrors += 1;
      if (consecutiveErrors === ERROR_LIMIT) {
        console.warn(`[ascii-tree] Gesture detection failed ${ERROR_LIMIT} frames in a row.`, err);
        active = false;
        running = false;
        const stream = videoEl?.srcObject;
        if (stream && typeof stream.getTracks === 'function') {
          stream.getTracks().forEach((t) => t.stop());
        }
        if (videoEl) videoEl.srcObject = null;
        onGestureUpdate({
          isTwirling: false,
          twirlSpeed: 0,
          isOpenPalm: false,
          isFist: false,
          handDetected: false,
          activeLabel: 'error',
        });
        onStatusChange('Nhận diện tay lỗi · Dùng chuột/chạm');
        onFatalError();
      }
    }
  }

  async function startCamera() {
    if (!videoEl || !navigator.mediaDevices?.getUserMedia) {
      onStatusChange('Không hỗ trợ camera · Dùng chuột/chạm');
      return false;
    }

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
    } catch (err) {
      console.warn('[ascii-tree] Camera access denied or unavailable.', err);
      onStatusChange('Camera chưa bật · Dùng chuột/chạm');
      return false;
    }

    const modelReady = await preloadModel();
    if (!modelReady || !handLandmarker) {
      stream.getTracks().forEach((t) => t.stop());
      onStatusChange('Không tải được AI · Dùng chuột/chạm');
      return false;
    }

    try {
      videoEl.srcObject = stream;
      await videoEl.play?.().catch(() => {});
      active = true;
      running = true;
      onStatusChange('Giơ ngón trỏ xoay vòng hoặc xòe tay');
      if (videoEl.readyState >= 2) {
        predictWebcam();
      } else {
        videoEl.addEventListener('loadeddata', predictWebcam, { once: true });
      }
      return true;
    } catch (err) {
      console.warn('[ascii-tree] Video start failed.', err);
      stream.getTracks().forEach((t) => t.stop());
      onStatusChange('Camera lỗi · Dùng chuột/chạm');
      return false;
    }
  }

  return {
    preloadModel,
    startCamera,
    isActive: () => active,
  };
}
