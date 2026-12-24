import test from 'node:test';
import assert from 'node:assert/strict';
import { createClockState, stepClock } from '../js/clock.js';
import { CircularTwirlDetector } from '../js/gestureMath.js';

test('clock advances worldTime without building when idle at start', () => {
  const s = createClockState(16);
  stepClock(s, 0.05, { isTwirling: false, isOpenPalm: false });
  assert.ok(s.worldTime > 0);
  assert.equal(s.buildTime, 0);
  assert.equal(s.sparkleBoost, 0);
});

test('clock clamps large background-tab dt to <= 0.1s', () => {
  const s = createClockState(16);
  stepClock(s, 12.0, { isTwirling: true, isOpenPalm: true });
  assert.ok(s.worldTime <= 0.1001);
  assert.ok(s.buildTime <= 0.15);
});

test('clock pauses buildTime after ~280ms grace decay and resumes from exact spot', () => {
  const s = createClockState(16);
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: true, isOpenPalm: false });
  const builtWhileSpinning = s.buildTime;
  assert.ok(builtWhileSpinning > 0.7);
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: false, isOpenPalm: false });
  const pausedAt = s.buildTime;
  for (let i = 0; i < 60; i++) stepClock(s, 1 / 60, { isTwirling: false, isOpenPalm: false });
  assert.equal(s.buildTime, pausedAt); // stays frozen while worldTime kept running
  stepClock(s, 0.05, { isTwirling: true, isOpenPalm: false });
  assert.ok(s.buildTime > pausedAt);
});

test('continuing to twirl at 100% triggers sparkleBoost and stopping decays it', () => {
  const s = createClockState(2.0);
  for (let i = 0; i < 200; i++) stepClock(s, 0.02, { isTwirling: true, isOpenPalm: false });
  assert.equal(s.buildTime, 2.0);
  assert.equal(s.isComplete, true);
  assert.ok(s.sparkleBoost > 0.8);
  for (let i = 0; i < 150; i++) stepClock(s, 0.02, { isTwirling: false, isOpenPalm: false });
  assert.ok(s.sparkleBoost < 0.05);
});

test('detector with twirlGraceMs=0 plus stepClock freezes promptly without double-stacked lag', () => {
  const det = new CircularTwirlDetector({ twirlGraceMs: 0 });
  const clock = createClockState(16);
  let tMs = 0;
  for (let i = 0; i < 20; i++) {
    tMs += 50;
    const a = (i / 10) * Math.PI * 1.4;
    const res = det.pushSample(0.5 + Math.cos(a) * 0.06, 0.4 + Math.sin(a) * 0.06, 0.18, tMs);
    stepClock(clock, 0.05, { isTwirling: res.isTwirling, twirlSpeed: res.speed, isOpenPalm: false });
  }
  assert.ok(clock.buildRate > 0.5);
  // Advance 450ms with no new circle samples: single 280ms grace + tail decay must hit 0
  for (let i = 0; i < 9; i++) {
    tMs += 50;
    const res = det.decay(tMs);
    stepClock(clock, 0.05, { isTwirling: res.isTwirling, twirlSpeed: res.speed, isOpenPalm: false });
  }
  assert.equal(clock.buildRate, 0, `expected buildRate to freeze within 450ms, got ${clock.buildRate}`);
});

test('clock completes faster timeline (7.5s) and freezes rotationTime on fist', () => {
  const s = createClockState(7.5);
  for (let i = 0; i < 160; i++) {
    stepClock(s, 0.05, { isTwirling: true, twirlSpeed: 1.0, isOpenPalm: false, isFist: false });
  }
  assert.equal(s.isComplete, true);
  assert.equal(s.buildTime, 7.5);
  assert.ok(s.rotationTime > 0);

  const frozenRot = s.rotationTime;
  const worldBefore = s.worldTime;
  for (let i = 0; i < 30; i++) {
    stepClock(s, 0.05, { isTwirling: true, twirlSpeed: 1.0, isOpenPalm: false, isFist: true });
  }
  assert.equal(s.isFrozen, true);
  assert.equal(s.rotationTime, frozenRot);
  assert.ok(s.worldTime > worldBefore + 1.0);
  assert.ok(s.freezeFactor > 0.9);

  for (let i = 0; i < 40; i++) {
    stepClock(s, 0.05, { isTwirling: false, isOpenPalm: false, isFist: false });
  }
  assert.equal(s.isFrozen, false);
  assert.ok(s.rotationTime > frozenRot);
  assert.ok(s.freezeFactor < 0.05);
});
