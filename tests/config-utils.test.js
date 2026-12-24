import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, resolveQualityTier, resolveBannerMessage } from '../js/config.js';
import { damp, clamp, smoothstep, createRng } from '../js/utils.js';

test('resolveQualityTier ignores prototype keys like ?quality=toString', () => {
  const res = resolveQualityTier('?quality=toString', { isTouch: false, cores: 8, minDimension: 900 });
  assert.equal(res.tier, 'high');
  assert.equal(res.preset.pixelRatio, CONFIG.quality.high.pixelRatio);
});

test('resolveQualityTier auto-selects low on narrow touch devices and honors valid ?quality=low', () => {
  assert.equal(resolveQualityTier('', { isTouch: true, cores: 4, minDimension: 375 }).tier, 'low');
  assert.equal(resolveQualityTier('?quality=medium', { isTouch: false, cores: 12, minDimension: 1080 }).tier, 'medium');
});

test('resolveBannerMessage sanitizes empty, control-char, and oversized ?msg= values', () => {
  assert.equal(resolveBannerMessage(''), 'MERRY CHRISTMAS 2026');
  assert.equal(resolveBannerMessage('?msg=%20%20'), 'MERRY CHRISTMAS 2026');
  const longMsg = resolveBannerMessage('?msg=' + 'A'.repeat(100));
  assert.equal(longMsg.length, CONFIG.maxMessageLength);
  assert.equal(resolveBannerMessage('?msg=Happy%20Holidays!'), 'HAPPY HOLIDAYS!');
  assert.equal(resolveBannerMessage('?msg=Merry%0A%00Xmas'), 'MERRY XMAS');
});

test('damp is frame-rate independent and createRng is deterministic', () => {
  const oneStep = 1 - damp(6, 1 / 30);
  const twoSteps = Math.pow(1 - damp(6, 1 / 60), 2);
  assert.ok(Math.abs(oneStep - twoSteps) < 1e-9);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  const a = createRng(7), b = createRng(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('CONFIG defines faster 7.5s build timeline, Last-Christmas.mp3, and fist banner message', () => {
  assert.equal(CONFIG.timeline.complete, 7.5);
  assert.equal(CONFIG.audio.mp3Url, './audio/Last-Christmas.mp3');
  assert.equal(CONFIG.audio.fallbackMp3Url, './audio/bgm.mp3');
  assert.equal(CONFIG.fistMessage, 'GIANG SINH VUI VE NHE');
});
