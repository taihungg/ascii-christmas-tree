import { CONFIG } from './config.js';
import { clamp, damp } from './utils.js';

export function createClockState(completeTime = CONFIG.timeline.complete) {
  return {
    worldTime: 0,
    buildTime: 0,
    buildRate: 0,
    twirlGraceLeft: 0,
    sparkleBoost: 0,
    stormIntensity: 0,
    completeTime,
    isComplete: false,
  };
}

export function stepClock(
  state,
  rawDt,
  { isTwirling = false, twirlSpeed = 1, isOpenPalm = false } = {}
) {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.1);
  state.worldTime += dt;

  const graceSec = CONFIG.gestures.twirlGraceMs / 1000;
  if (isTwirling) {
    state.twirlGraceLeft = graceSec;
    const targetRate = clamp(twirlSpeed, 0.85, 1.35);
    state.buildRate += (targetRate - state.buildRate) * damp(14, dt);
  } else {
    state.twirlGraceLeft = Math.max(0, state.twirlGraceLeft - dt);
    const decayK = state.twirlGraceLeft > 0 ? 8 : 24;
    state.buildRate += (0 - state.buildRate) * damp(decayK, dt);
    if (state.twirlGraceLeft === 0 && state.buildRate < 0.005) {
      state.buildRate = 0;
    }
  }

  if (state.buildRate > 0 && state.buildTime < state.completeTime) {
    state.buildTime = Math.min(state.completeTime, state.buildTime + state.buildRate * dt);
  }
  state.isComplete = state.buildTime >= state.completeTime;

  const targetSparkle = state.isComplete && isTwirling ? 1 : 0;
  const sparkleK = targetSparkle > state.sparkleBoost ? 4.5 : 3.5;
  state.sparkleBoost += (targetSparkle - state.sparkleBoost) * damp(sparkleK, dt);
  if (targetSparkle === 0 && state.sparkleBoost < 0.002) state.sparkleBoost = 0;

  const targetStorm = isOpenPalm ? 1 : 0;
  const stormK = targetStorm > state.stormIntensity ? 4.0 : 2.5;
  state.stormIntensity += (targetStorm - state.stormIntensity) * damp(stormK, dt);
  if (targetStorm === 0 && state.stormIntensity < 0.002) state.stormIntensity = 0;

  return state;
}
