import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHandPose,
  CircularTwirlDetector,
  OpenPalmDebouncer,
  PoseDebouncer,
} from '../js/gestureMath.js';

function makeHand({ scale = 0.2, indexUp = false, openAll = false, tipOffset = { x: 0, y: 0 } }) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7, z: 0 }));
  lm[0] = { x: 0.5, y: 0.7, z: 0 };
  lm[9] = { x: 0.5, y: 0.7 - scale, z: 0 };
  lm[5] = { x: 0.5 - 0.25 * scale, y: 0.7 - 0.9 * scale, z: 0 };
  lm[6] = { x: 0.5 - 0.25 * scale, y: 0.7 - 1.35 * scale, z: 0 };
  lm[8] = {
    x: 0.5 - 0.25 * scale + tipOffset.x,
    y: 0.7 - (indexUp || openAll ? 1.85 : 1.0) * scale + tipOffset.y,
    z: 0,
  };
  const others = [
    [10, 12, 0],
    [14, 16, 0.2],
    [18, 20, 0.4],
  ];
  for (const [pip, tip, dx] of others) {
    lm[pip] = { x: 0.5 + dx * scale, y: 0.7 - 1.25 * scale, z: 0 };
    lm[tip] = { x: 0.5 + dx * scale, y: 0.7 - (openAll ? 1.9 : 0.95) * scale, z: 0 };
  }
  lm[4] = { x: 0.5 - (openAll ? 0.9 : 0.2) * scale, y: 0.7 - 0.8 * scale, z: 0 };
  return lm;
}

test('evaluateHandPose distinguishes pointing-up vs open-palm and rejects tiny/far hands', () => {
  assert.equal(evaluateHandPose(makeHand({ scale: 0.01, indexUp: true })).valid, false);
  const p = evaluateHandPose(makeHand({ scale: 0.18, indexUp: true }));
  assert.equal(p.valid, true);
  assert.equal(p.isPointingUp, true);
  assert.equal(p.isOpenPalm, false);

  const o = evaluateHandPose(makeHand({ scale: 0.18, openAll: true }));
  assert.equal(o.valid, true);
  assert.equal(o.isOpenPalm, true);
  assert.equal(o.isPointingUp, false);
});

test('CircularTwirlDetector detects CW & CCW frontal circles at close and far scales', () => {
  for (const [dir, handSize] of [
    [1, 0.28],
    [-1, 0.08],
  ]) {
    const det = new CircularTwirlDetector();
    let res;
    for (let i = 0; i < 12; i++) {
      const a = dir * (i / 10) * Math.PI * 1.4;
      const r = 0.35 * handSize;
      res = det.pushSample(0.5 + Math.cos(a) * r, 0.4 + Math.sin(a) * r, handSize, i * 50);
    }
    assert.equal(res.isTwirling, true, `Failed for dir=${dir}, handSize=${handSize}`);
  }
});

test('CircularTwirlDetector rejects side-to-side shaking and stationary jitter', () => {
  const shake = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const x = 0.5 + Math.sin(i * 1.1) * 0.08;
    const res = shake.pushSample(x, 0.4, 0.18, i * 50);
    assert.equal(res.isTwirling, false);
  }
  const still = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const jitter = (i % 2 ? 1 : -1) * 0.002;
    const res = still.pushSample(0.5 + jitter, 0.4 - jitter, 0.18, i * 50);
    assert.equal(res.isTwirling, false);
  }
});

test('CircularTwirlDetector holds briefly during 280ms grace decay then stops cleanly', () => {
  const det = new CircularTwirlDetector();
  for (let i = 0; i < 12; i++) {
    const a = (i / 10) * Math.PI * 1.4;
    det.pushSample(0.5 + Math.cos(a) * 0.06, 0.4 + Math.sin(a) * 0.06, 0.18, i * 50);
  }
  assert.equal(det.decay(550 + 100).isTwirling, true);
  assert.equal(det.decay(550 + 350).isTwirling, false);
});

test('OpenPalmDebouncer requires ~160ms steady hold before firing', () => {
  const db = new OpenPalmDebouncer(160);
  assert.equal(db.update(true, 0), false);
  assert.equal(db.update(true, 100), false);
  assert.equal(db.update(true, 170), true);
  assert.equal(db.update(false, 220), false);
});

test('CircularTwirlDetector stays immune to +/-10% handSize jitter off-center', () => {
  const stationary = new CircularTwirlDetector();
  for (let i = 0; i < 20; i++) {
    const jitterScale = 0.08 * (1 + (i % 2 === 0 ? 0.1 : -0.1));
    const res = stationary.pushSample(0.85, 0.4, jitterScale, i * 50);
    assert.equal(res.isTwirling, false, `stationary off-center hand false-triggered at i=${i}`);
  }

  const smallCircle = new CircularTwirlDetector();
  let hits = 0;
  for (let i = 0; i < 20; i++) {
    const jitterScale = 0.08 * (1 + (i % 2 === 0 ? 0.1 : -0.1));
    const a = (i / 10) * Math.PI * 1.6;
    const r = 0.12 * 0.08;
    const res = smallCircle.pushSample(
      0.85 + Math.cos(a) * r,
      0.4 + Math.sin(a) * r,
      jitterScale,
      i * 50
    );
    if (res.isTwirling) hits += 1;
  }
  assert.ok(hits >= 6, `expected tiny off-center circle to detect reliably with scale jitter, got ${hits}/20`);
});

test('evaluateHandPose detects closed fist and PoseDebouncer debounces steady holds', () => {
  const fistHand = makeHand({ scale: 0.18, indexUp: false, openAll: false });
  const f = evaluateHandPose(fistHand);
  assert.equal(f.valid, true);
  assert.equal(f.isFist, true);
  assert.equal(f.isPointingUp, false);
  assert.equal(f.isOpenPalm, false);

  assert.equal(evaluateHandPose(makeHand({ scale: 0.18, indexUp: true })).isFist, false);
  assert.equal(evaluateHandPose(makeHand({ scale: 0.18, openAll: true })).isFist, false);

  const db = new PoseDebouncer(150);
  assert.equal(db.update(true, 0), false);
  assert.equal(db.update(true, 100), false);
  assert.equal(db.update(true, 150), true);
  assert.equal(db.update(false, 200), false);
});
