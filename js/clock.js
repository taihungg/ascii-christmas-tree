import { CONFIG } from './config.js';
import { clamp, damp } from './utils.js';

export function createClockState(completeTime = CONFIG.timeline.complete) {
  return {
    worldTime: 0,
    rotationTime: 0,
    buildTime: 0,
    buildRate: 0,
    twirlGraceLeft: 0,
    sparkleBoost: 0,
    stormIntensity: 0,
    isFrozen: false,
    freezeFactor: 0,
    justCompleted: false,
    celebrationTime: -1,
    completeTime,
    isComplete: false,
  };
}

export function stepClock(
  state,
  rawDt,
  { isTwirling = false, twirlSpeed = 1, isOpenPalm = false, isFist = false } = {}
) {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.1);
  state.worldTime += dt;
  state.isFrozen = Boolean(isFist);

  if (!state.isFrozen) {
    state.rotationTime += dt;
  }

  const freezeTarget = state.isFrozen ? 1 : 0;
  const freezeK = freezeTarget > state.freezeFactor ? 10 : 8;
  state.freezeFactor += (freezeTarget - state.freezeFactor) * damp(freezeK, dt);
  if (freezeTarget === 0 && state.freezeFactor < 0.002) state.freezeFactor = 0;

  const graceSec = CONFIG.gestures.twirlGraceMs / 1000;
  if (isTwirling && !state.isFrozen) {
    state.twirlGraceLeft = graceSec;
    const targetRate = clamp(twirlSpeed, 1.0, 1.45);
    state.buildRate += (targetRate - state.buildRate) * damp(14, dt);
  } else {
    state.twirlGraceLeft = Math.max(0, state.twirlGraceLeft - dt);
    const decayK = state.twirlGraceLeft > 0 && !state.isFrozen ? 8 : 24;
    state.buildRate += (0 - state.buildRate) * damp(decayK, dt);
    if ((state.isFrozen || state.twirlGraceLeft === 0) && state.buildRate < 0.005) {
      state.buildRate = 0;
    }
  }

  const wasComplete = state.isComplete;
  if (!state.isFrozen && state.buildRate > 0 && state.buildTime < state.completeTime) {
    state.buildTime = Math.min(state.completeTime, state.buildTime + state.buildRate * dt);
  }
  state.isComplete = state.buildTime >= state.completeTime;
  state.justCompleted = !wasComplete && state.isComplete;
  if (state.justCompleted) {
    state.celebrationTime = 0;
  } else if (state.celebrationTime >= 0) {
    state.celebrationTime += dt;
    if (state.celebrationTime > 2.2) state.celebrationTime = -1;
  }

  const targetSparkle = state.isComplete && isTwirling && !state.isFrozen ? 1 : 0;
  const sparkleK = targetSparkle > state.sparkleBoost ? 4.5 : 3.5;
  state.sparkleBoost += (targetSparkle - state.sparkleBoost) * damp(sparkleK, dt);
  if (targetSparkle === 0 && state.sparkleBoost < 0.002) state.sparkleBoost = 0;

  const targetStorm = isOpenPalm && !state.isFrozen ? 1 : 0;
  const stormK = targetStorm > state.stormIntensity ? 4.0 : 2.5;
  state.stormIntensity += (targetStorm - state.stormIntensity) * damp(stormK, dt);
  if (targetStorm === 0 && state.stormIntensity < 0.002) state.stormIntensity = 0;

  return state;
}
