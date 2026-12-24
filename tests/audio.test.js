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

test('unlockAudio starts synchronously in synth mode by default even when MP3 exists, and switches to mp3', async () => {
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
  const mp3Ctrl = createAudioController({
    mp3Url: './audio/bgm.mp3',
    fetchFn: async () => ({ ok: true }),
    AudioCtor: FakeAudio,
    AudioContextCtor: FakeAudioCtx,
  });
  assert.equal(await mp3Ctrl.probeMp3(), true);
  const r1 = mp3Ctrl.unlockAudio();
  assert.equal(r1.mode, 'synth');
  assert.equal(resumedSync, true);
  assert.equal(playedSync, false);
  assert.equal(mp3Ctrl.switchMode(), 'mp3');
  assert.equal(playedSync, true);

  resumedSync = false;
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

test('synth scheduler resyncs cleanly after long background tab suspension without oscillator burst', async () => {
  let oscCount = 0;
  let fakeCtx = null;
  let intervalCb = null;
  const origSetInterval = globalThis.setInterval;
  const origClearInterval = globalThis.clearInterval;
  globalThis.setInterval = (fn) => {
    intervalCb = fn;
    return { unref() {} };
  };
  globalThis.clearInterval = () => {};

  class JumpingAudioCtx {
    constructor() {
      this.currentTime = 0;
      this.destination = {};
      fakeCtx = this;
    }
    resume() {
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
      return { type: 'lowpass', frequency: { value: 2000 }, connect() {} };
    }
    createOscillator() {
      oscCount += 1;
      return {
        type: 'sine',
        frequency: { value: 440, setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    }
  }

  try {
    const ctrl = createAudioController({
      fetchFn: async () => ({ ok: false }),
      AudioContextCtor: JumpingAudioCtx,
    });
    await ctrl.probeMp3();
    ctrl.unlockAudio();
    const afterStartCount = oscCount;
    // Simulate 60-second background tab suspension
    fakeCtx.currentTime = 60;
    intervalCb();
    const burst = oscCount - afterStartCount;
    assert.ok(burst <= 12, `expected no oscillator burst after tab resume, got ${burst} new oscillators`);
  } finally {
    globalThis.setInterval = origSetInterval;
    globalThis.clearInterval = origClearInterval;
  }
});

test('audio controller probes primary then fallback MP3 and switches cleanly between mp3 and synth', async () => {
  const checkedUrls = [];
  let mp3Paused = 0;
  let mp3Played = 0;
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.loop = false;
      this.volume = 1;
      this.muted = false;
    }
    play() {
      mp3Played += 1;
      return Promise.resolve();
    }
    pause() {
      mp3Paused += 1;
    }
  }
  class FakeAudioCtx {
    constructor() {
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {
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
      return { type: 'lowpass', frequency: { value: 2000 }, connect() {} };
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

  const ctrl = createAudioController({
    mp3Url: './audio/Last-Christmas.mp3',
    fallbackMp3Url: './audio/bgm.mp3',
    fetchFn: async (url) => {
      checkedUrls.push(url);
      return { ok: url === './audio/bgm.mp3' };
    },
    AudioCtor: FakeAudio,
    AudioContextCtor: FakeAudioCtx,
  });

  assert.equal(await ctrl.probeMp3(), true);
  assert.deepEqual(checkedUrls, ['./audio/Last-Christmas.mp3', './audio/bgm.mp3']);
  assert.equal(ctrl.hasMp3Track(), true);
  assert.equal(ctrl.unlockAudio().mode, 'synth');
  assert.equal(mp3Played, 0);

  ctrl.toggleMute();
  assert.equal(ctrl.isMuted(), true);
  assert.equal(ctrl.switchMode(), 'mp3');
  assert.equal(mp3Played, 1);
  assert.equal(ctrl.isMuted(), true);
  assert.equal(ctrl.switchMode(), 'synth');
  assert.equal(mp3Paused, 1);
  assert.equal(ctrl.isMuted(), true);
});
