import test from 'node:test';
import assert from 'node:assert/strict';
import { createRainSystem, updateRain, GIFT_SPRITES } from '../js/rain.js';
import { computeGridLayout } from '../js/layout.js';

const layout = computeGridLayout(1280, 720);

test('GIFT_SPRITES defines both 5x4 and 3x3 colorful ASCII templates', () => {
  assert.ok(GIFT_SPRITES.some((s) => s.height === 4 && s.width === 5));
  assert.ok(GIFT_SPRITES.some((s) => s.height === 3 && s.width === 3));
});

test('open palm ramps active snow count and spawns falling gifts that burst on landing', () => {
  const rain = createRainSystem({ maxSnow: 200, maxGifts: 20, seed: 42 });
  updateRain(rain, 0.05, 1.0, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 0, isComplete: false });
  assert.equal(rain.gifts.length, 0);
  const ambientCount = rain.activeSnowCount;

  for (let i = 0; i < 40; i++) {
    updateRain(rain, 0.05, 1.0 + i * 0.05, layout, { stormIntensity: 1, isOpenPalm: true, sparkleBoost: 0, isComplete: false });
  }
  assert.ok(rain.activeSnowCount >= ambientCount * 3);
  assert.ok(rain.gifts.length > 0 && rain.gifts.length <= 20);

  // Release open palm: no new gifts spawn; existing ones eventually land, burst, and clear
  const peakGifts = rain.gifts.length;
  let sawBurst = false;
  for (let i = 0; i < 300; i++) {
    updateRain(rain, 0.05, 3.0 + i * 0.05, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 0, isComplete: false });
    assert.ok(rain.gifts.length <= peakGifts);
    if (rain.bursts.length > 0) sawBurst = true;
  }
  assert.equal(sawBurst, true);
  assert.equal(rain.gifts.length, 0);
});

test('post-completion sparkleBoost spawns rising sparkle motes around centered tree', () => {
  const rain = createRainSystem({ maxSnow: 120, maxGifts: 12, seed: 9 });
  for (let i = 0; i < 30; i++) {
    updateRain(rain, 0.05, i * 0.05, layout, { stormIntensity: 0, isOpenPalm: false, sparkleBoost: 1, isComplete: true });
  }
  assert.ok(rain.sparkles.length > 5);
});
