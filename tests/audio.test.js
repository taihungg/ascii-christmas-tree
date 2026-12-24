import test from 'node:test';
import assert from 'node:assert/strict';
import { LAST_CHRISTMAS_SCORE, midiToFreq, collectEventsInWindow } from '../js/audioData.js';
import { createAudioController } from '../js/audio.js';

test('LAST_CHRISTMAS_SCORE has valid frequencies and seamless loop-wrap scheduling', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-6);
  assert.ok(LAST_CHRISTMAS_SCORE.loopBeats >= 32);
  assert.ok(LAST_CHRISTMAS_SCORE.lead.length >= 24);
  const wrapped = collectEventsInWindow(
    [{ beat: 0, dur: 1, midi: 69, vel: 0.8 }],
    32,
    31.5,
    32.25
  );
  assert.equal(wrapped.length, 1);
  assert.ok(Math.abs(wrapped[0].beatOffset - 0.5) < 1e-6);
});

test('unlockAudio starts synchronously in mp3 mode when pre-probe found bgm.mp3, else synth mode', async () => {
  let playedSync = false;
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.loop = false;
      this.volume = 1;
      this.muted = false;
    }
    play() {
      playedSync = true;
      return Promise.resolve();
    }
    pause() {}
  }
  const mp3Ctrl = createAudioController({
    mp3Url: './audio/bgm.mp3',
    fetchFn: async () => ({ ok: true }),
    AudioCtor: FakeAudio,
  });
  assert.equal(await mp3Ctrl.probeMp3(), true);
  const r1 = mp3Ctrl.unlockAudio();
  assert.equal(r1.mode, 'mp3');
  assert.equal(playedSync, true);

  let resumedSync = false;
  class FakeAudioCtx {
    constructor() {
      this.currentTime = 0;
      this.destination = {};
      this.state = 'suspended';
    }
    resume() {
      resumedSync = true;
      this.state = 'running';
      return Promise.resolve();
    }
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          cancelScheduledValues() {},
        },
        connect() {},
      };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { value: 2000 }, Q: { value: 1 }, connect() {} };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { value: 440, setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    }
  }
  const synthCtrl = createAudioController({
    mp3Url: './audio/bgm.mp3',
    fetchFn: async () => ({ ok: false }),
    AudioContextCtor: FakeAudioCtx,
  });
  assert.equal(await synthCtrl.probeMp3(), false);
  const r2 = synthCtrl.unlockAudio();
  assert.equal(r2.mode, 'synth');
  assert.equal(resumedSync, true);
  assert.equal(synthCtrl.toggleMute(), true);
  assert.equal(synthCtrl.isMuted(), true);
  assert.equal(synthCtrl.toggleMute(), false);
  assert.equal(synthCtrl.isMuted(), false);
});
