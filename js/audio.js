import { CONFIG } from './config.js';
import { LAST_CHRISTMAS_SCORE, collectEventsInWindow, midiToFreq } from './audioData.js';

export function createAudioController({
  mp3Url = CONFIG.audio.mp3Url,
  fallbackMp3Url = CONFIG.audio.fallbackMp3Url,
  fetchFn = typeof fetch === 'function' ? fetch : null,
  AudioCtor = typeof Audio === 'function' ? Audio : null,
  AudioContextCtor =
    typeof globalThis !== 'undefined'
      ? globalThis.AudioContext || globalThis.webkitAudioContext || null
      : null,
} = {}) {
  let hasMp3 = false;
  let resolvedMp3Url = mp3Url;
  let mode = 'none';
  let muted = false;
  let bgmAudio = null;
  let fadeTimer = null;
  let audioCtx = null;
  let masterGain = null;
  let scheduleTimer = null;
  let nextBeat = 0;
  let lastScheduleTime = 0;

  async function probeUrl(url) {
    if (!fetchFn || !url) return false;
    try {
      const res = await fetchFn(url, { method: 'HEAD' });
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  async function probeMp3() {
    if (await probeUrl(mp3Url)) {
      resolvedMp3Url = mp3Url;
      hasMp3 = true;
      return true;
    }
    if (fallbackMp3Url && fallbackMp3Url !== mp3Url && (await probeUrl(fallbackMp3Url))) {
      resolvedMp3Url = fallbackMp3Url;
      hasMp3 = true;
      return true;
    }
    hasMp3 = false;
    return false;
  }

  function clearFade() {
    if (fadeTimer !== null) {
      clearInterval(fadeTimer);
      fadeTimer = null;
    }
  }

  function clearScheduler() {
    if (scheduleTimer !== null) {
      clearInterval(scheduleTimer);
      scheduleTimer = null;
    }
  }

  function scheduleLeadNote(ctx, dest, when, durSec, midi, vel) {
    const freq = midiToFreq(midi);
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    overtone.type = 'sine';
    osc.frequency.setValueAtTime(freq, when);
    overtone.frequency.setValueAtTime(freq * 2, when);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.18, when);

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vel * 0.42, when + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.12, durSec * 1.15));

    osc.connect(env);
    overtone.connect(overGain);
    overGain.connect(env);
    env.connect(dest);

    osc.start(when);
    overtone.start(when);
    const stopAt = when + Math.max(0.15, durSec * 1.2);
    osc.stop(stopAt);
    overtone.stop(stopAt);
  }

  function schedulePadChord(ctx, dest, when, durSec, midis, vel) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vel * 0.32, when + 0.28);
    env.gain.linearRampToValueAtTime(vel * 0.22, when + Math.max(0.4, durSec - 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, when + durSec + 0.08);
    filter.connect(env);
    env.connect(dest);

    for (let i = 0; i < midis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midis[i]), when);
      osc.connect(filter);
      osc.start(when);
      osc.stop(when + durSec + 0.12);
    }
  }

  function scheduleBassNote(ctx, dest, when, durSec, midi, vel) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), when);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vel * 0.45, when + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.15, durSec));
    osc.connect(env);
    env.connect(dest);
    osc.start(when);
    osc.stop(when + Math.max(0.2, durSec + 0.05));
  }

  function pumpSynth() {
    if (!audioCtx || !masterGain) return;
    const { bpm, loopBeats, lead, pad, bass } = LAST_CHRISTMAS_SCORE;
    const secPerBeat = 60 / bpm;
    const now = audioCtx.currentTime;
    // Guard against background tab suspension: resync instead of firing a burst of stale oscillators
    if (now - lastScheduleTime > 0.5) {
      nextBeat = (nextBeat + (now - lastScheduleTime) / secPerBeat) % loopBeats;
      lastScheduleTime = now + 0.02;
      return;
    }
    const horizon = now + CONFIG.audio.lookaheadSec;
    const elapsedSec = Math.max(0, horizon - lastScheduleTime);
    if (elapsedSec <= 0) return;

    const fromBeat = nextBeat;
    const toBeat = fromBeat + elapsedSec / secPerBeat;
    const windowStartTime = lastScheduleTime;

    for (const { event, beatOffset } of collectEventsInWindow(lead, loopBeats, fromBeat, toBeat)) {
      scheduleLeadNote(
        audioCtx,
        masterGain,
        windowStartTime + beatOffset * secPerBeat,
        event.dur * secPerBeat,
        event.midi,
        event.vel
      );
    }
    for (const { event, beatOffset } of collectEventsInWindow(pad, loopBeats, fromBeat, toBeat)) {
      schedulePadChord(
        audioCtx,
        masterGain,
        windowStartTime + beatOffset * secPerBeat,
        event.dur * secPerBeat,
        event.midis,
        event.vel
      );
    }
    for (const { event, beatOffset } of collectEventsInWindow(bass, loopBeats, fromBeat, toBeat)) {
      scheduleBassNote(
        audioCtx,
        masterGain,
        windowStartTime + beatOffset * secPerBeat,
        event.dur * secPerBeat,
        event.midi,
        event.vel
      );
    }

    nextBeat = toBeat % loopBeats;
    lastScheduleTime = horizon;
  }

  function stopSynth() {
    clearScheduler();
    if (masterGain && audioCtx) {
      masterGain.gain.cancelScheduledValues?.(audioCtx.currentTime);
      masterGain.gain.setValueAtTime(
        Math.max(0.0001, masterGain.gain.value || 0.0001),
        audioCtx.currentTime
      );
      masterGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.08);
    }
  }

  function stopMp3() {
    clearFade();
    bgmAudio?.pause?.();
  }

  function startSynthSync() {
    if (!AudioContextCtor) {
      mode = 'none';
      return { mode };
    }
    try {
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
        masterGain = audioCtx.createGain();
        masterGain.connect(audioCtx.destination);
      }
      audioCtx.resume?.();
      const targetGain = muted ? 0.0001 : CONFIG.audio.masterGain;
      masterGain.gain.cancelScheduledValues?.(audioCtx.currentTime);
      masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      masterGain.gain.linearRampToValueAtTime(
        Math.max(0.0001, targetGain),
        audioCtx.currentTime + CONFIG.audio.fadeInSec * 0.6
      );
      mode = 'synth';
      lastScheduleTime = audioCtx.currentTime + 0.02;
      pumpSynth();
      clearScheduler();
      scheduleTimer = setInterval(pumpSynth, CONFIG.audio.scheduleIntervalMs);
      if (scheduleTimer && typeof scheduleTimer.unref === 'function') {
        scheduleTimer.unref();
      }
      return { mode };
    } catch {
      mode = 'none';
      return { mode };
    }
  }

  function startMp3Sync() {
    try {
      if (!bgmAudio) {
        bgmAudio = new AudioCtor(resolvedMp3Url);
        bgmAudio.loop = true;
      }
      bgmAudio.volume = 0;
      bgmAudio.muted = muted;
      const playPromise = bgmAudio.play();
      mode = 'mp3';

      const targetVol = CONFIG.audio.masterGain;
      const steps = Math.max(1, Math.round((CONFIG.audio.fadeInSec * 1000) / 50));
      let step = 0;
      clearFade();
      fadeTimer = setInterval(() => {
        step += 1;
        if (!bgmAudio) {
          clearFade();
          return;
        }
        bgmAudio.volume = Math.min(targetVol, (step / steps) * targetVol);
        if (step >= steps) clearFade();
      }, 50);
      if (fadeTimer && typeof fadeTimer.unref === 'function') {
        fadeTimer.unref();
      }

      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          clearFade();
          bgmAudio = null;
          startSynthSync();
        });
      }
      return { mode };
    } catch {
      clearFade();
      bgmAudio = null;
      return startSynthSync();
    }
  }

  function unlockAudio() {
    if (mode !== 'none') return { mode };
    if (AudioContextCtor) {
      return startSynthSync();
    }
    if (hasMp3 && AudioCtor) {
      return startMp3Sync();
    }
    return { mode: 'none' };
  }

  function setMode(targetMode) {
    if (targetMode === 'mp3' && hasMp3 && AudioCtor) {
      stopSynth();
      return startMp3Sync().mode;
    }
    if (targetMode === 'synth') {
      stopMp3();
      return startSynthSync().mode;
    }
    return mode;
  }

  function switchMode() {
    if (!hasMp3 || !AudioCtor) return mode;
    return mode === 'mp3' ? setMode('synth') : setMode('mp3');
  }

  function toggleMute() {
    muted = !muted;
    if (bgmAudio) {
      bgmAudio.muted = muted;
    }
    if (masterGain && audioCtx && mode === 'synth') {
      const target = muted ? 0.0001 : CONFIG.audio.masterGain;
      masterGain.gain.cancelScheduledValues?.(audioCtx.currentTime);
      masterGain.gain.setValueAtTime(
        Math.max(0.0001, masterGain.gain.value || target),
        audioCtx.currentTime
      );
      masterGain.gain.linearRampToValueAtTime(target, audioCtx.currentTime + 0.08);
    }
    return muted;
  }

  return {
    probeMp3,
    unlockAudio,
    setMode,
    switchMode,
    toggleMute,
    hasMp3Track: () => hasMp3,
    isMuted: () => muted,
    getMode: () => mode,
  };
}
