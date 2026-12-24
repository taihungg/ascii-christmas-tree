export function createUIController({
  onStart = () => {},
  onToggleMute = () => false,
  onSwitchAudio = () => 'synth',
  onFallbackRainChange = () => {},
  onFallbackFreezeChange = () => {},
} = {}) {
  const onboardingEl = document.getElementById('onboarding');
  const startBtn = document.getElementById('start-btn');
  const topControlsEl = document.getElementById('top-controls');
  const audioSwitchBtn = document.getElementById('audio-switch-btn');
  const muteBtn = document.getElementById('mute-btn');
  const helpBtn = document.getElementById('help-btn');
  const helpModal = document.getElementById('help-modal');
  const webcamWrapper = document.getElementById('webcam-wrapper');
  const statusEl = document.getElementById('status-info');
  const debugEl = document.getElementById('debug-info');
  const fallbackBar = document.getElementById('fallback-bar');
  const rainHoldBtn = document.getElementById('rain-hold-btn');
  const freezeHoldBtn = document.getElementById('freeze-hold-btn');

  let started = false;
  let rainHeldByPointer = false;
  let rainHeldBySpace = false;
  let freezeHeldByPointer = false;
  let freezeHeldByKey = false;

  function emitRain() {
    const active = rainHeldByPointer || rainHeldBySpace;
    onFallbackRainChange(active);
    rainHoldBtn?.classList.toggle('is-active', active);
  }

  function emitFreeze() {
    const active = freezeHeldByPointer || freezeHeldByKey;
    onFallbackFreezeChange(active);
    freezeHoldBtn?.classList.toggle('is-active', active);
  }

  function setMuted(muted) {
    if (!muteBtn) return;
    muteBtn.textContent = muted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-label', muted ? 'Bật nhạc' : 'Tắt nhạc');
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function setAudioMode(mode, canSwitch = false) {
    if (!audioSwitchBtn) return;
    audioSwitchBtn.hidden = !canSwitch;
    const isMp3 = mode === 'mp3';
    audioSwitchBtn.textContent = isMp3 ? '♪ Last Xmas' : '♪ Hộp nhạc';
    audioSwitchBtn.setAttribute(
      'aria-label',
      isMp3 ? 'Đang phát Last Christmas MP3 — bấm để đổi sang hộp nhạc' : 'Đang phát hộp nhạc — bấm để đổi sang Last Christmas MP3'
    );
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function setDebug(text) {
    if (debugEl) debugEl.textContent = text;
  }

  function setCameraVisible(visible) {
    if (webcamWrapper) webcamWrapper.hidden = !visible;
  }

  function setFallbackVisible(visible) {
    if (fallbackBar) fallbackBar.hidden = !visible;
  }

  // Native <dialog closedby="any"> fallback for browsers without closedBy (e.g. Safari)
  if (helpModal && !('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e) => {
      const r = helpModal.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    helpModal.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    helpModal.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) helpModal.close();
      pressedOutside = false;
    });
  }

  helpModal?.addEventListener('close', () => {
    helpModal.returnValue = '';
  });

  startBtn?.addEventListener('click', () => {
    if (started) return;
    started = true;
    // Call onStart synchronously FIRST so Safari preserves user activation for audio unlock
    onStart();
    startBtn.blur();
    if (topControlsEl) topControlsEl.hidden = false;
    if (onboardingEl) {
      onboardingEl.classList.add('is-leaving');
      setTimeout(() => {
        onboardingEl.hidden = true;
      }, 600);
    }
  });

  audioSwitchBtn?.addEventListener('click', () => {
    onSwitchAudio();
  });

  muteBtn?.addEventListener('click', () => {
    setMuted(Boolean(onToggleMute()));
  });

  helpBtn?.addEventListener('click', () => {
    if (helpModal && !helpModal.open) {
      helpModal.showModal();
    }
  });

  if (rainHoldBtn) {
    const startRain = (e) => {
      e.preventDefault();
      rainHeldByPointer = true;
      emitRain();
    };
    const stopRain = () => {
      if (!rainHeldByPointer) return;
      rainHeldByPointer = false;
      emitRain();
    };
    rainHoldBtn.addEventListener('pointerdown', startRain);
    rainHoldBtn.addEventListener('pointerup', stopRain);
    rainHoldBtn.addEventListener('pointercancel', stopRain);
    rainHoldBtn.addEventListener('pointerleave', stopRain);
  }

  if (freezeHoldBtn) {
    const startFreeze = (e) => {
      e.preventDefault();
      freezeHeldByPointer = true;
      emitFreeze();
    };
    const stopFreeze = () => {
      if (!freezeHeldByPointer) return;
      freezeHeldByPointer = false;
      emitFreeze();
    };
    freezeHoldBtn.addEventListener('pointerdown', startFreeze);
    freezeHoldBtn.addEventListener('pointerup', stopFreeze);
    freezeHoldBtn.addEventListener('pointercancel', stopFreeze);
    freezeHoldBtn.addEventListener('pointerleave', stopFreeze);
  }

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target?.isContentEditable
    ) {
      return;
    }

    if (e.key === ' ' && started && !helpModal?.open) {
      if (!(target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (!rainHeldBySpace) {
          rainHeldBySpace = true;
          emitRain();
        }
      }
      return;
    }

    const lower = e.key.toLowerCase();
    // Intentionally do NOT bind 'r' (reloading the page is the sole way to start over)
    if (lower === 'f' && started && !helpModal?.open) {
      if (!freezeHeldByKey) {
        freezeHeldByKey = true;
        emitFreeze();
      }
    } else if (lower === 'd') {
      document.body.classList.toggle('debug-visible');
    } else if (lower === 'h') {
      document.body.classList.toggle('ui-hidden-all');
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && rainHeldBySpace) {
      rainHeldBySpace = false;
      emitRain();
    } else if (e.key.toLowerCase() === 'f' && freezeHeldByKey) {
      freezeHeldByKey = false;
      emitFreeze();
    }
  });

  window.addEventListener('blur', () => {
    if (rainHeldByPointer || rainHeldBySpace) {
      rainHeldByPointer = false;
      rainHeldBySpace = false;
      emitRain();
    }
    if (freezeHeldByPointer || freezeHeldByKey) {
      freezeHeldByPointer = false;
      freezeHeldByKey = false;
      emitFreeze();
    }
  });

  return {
    setStatus,
    setDebug,
    setCameraVisible,
    setFallbackVisible,
    setMuted,
    setAudioMode,
  };
}
