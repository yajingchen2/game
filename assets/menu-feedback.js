(() => {
  'use strict';

  const menuControl = [
    'button.menu-option', 'a.menu-option[href]',
    '#touchDestinations a[href]', '.scene-label[href]', '.map-backdrop[href]',
    'dialog button', '#pauseButton', '#skipIntro', '#introContinue',
    '#storyPlayback', '#board', '#lockerExit', '#skipBoarding',
    '.page :is(.back,.nav,.tab,.confirm,.retry)'
  ].join(',');
  const touchControl = 'button, a[href], [role="button"]';
  const coarseInput = matchMedia('(any-pointer:coarse)');

  function suppressTouchSelection(event) {
    if (!event.target.closest?.(touchControl)) return;
    if (event.pointerType === 'touch' || event.pointerType === 'pen' ||
        document.documentElement.hasAttribute('data-touch') || coarseInput.matches) {
      event.preventDefault();
    }
  }

  document.addEventListener('selectstart', suppressTouchSelection);
  document.addEventListener('contextmenu', suppressTouchSelection);
  const unavailable = ':disabled, [aria-disabled="true"], [inert]';
  let context;
  let clickBuffer;

  function buildClick(engine) {
    const rate = engine.sampleRate;
    const buffer = engine.createBuffer(1, Math.ceil(rate * 0.110), rate);
    const samples = buffer.getChannelData(0);
    const latchDelay = 0.039;
    const springDelay = 0.062;
    const tau = 2 * Math.PI;
    let seed = 1729;
    let low = 0;
    let mid = 0;
    const lowMix = 1 - Math.exp(-tau * 370 / rate);
    const midMix = 1 - Math.exp(-tau * 2450 / rate);

    for (let i = 0; i < samples.length; i++) {
      const time = i / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 0x80000000 - 1;
      low += lowMix * (noise - low);
      mid += midMix * (noise - mid);
      const friction = mid - low;

      const push = Math.min(1, time / .004) * Math.exp(-time * 105)
        * (0.56 * friction + 0.38 * Math.sin(tau * 236 * time)
          + 0.16 * Math.sin(tau * 487 * time));
      const latchTime = time - latchDelay;
      const latch = latchTime < 0 ? 0 : Math.min(1, latchTime / .0014)
        * Math.exp(-latchTime * 165)
        * (0.62 * friction + 0.32 * Math.sin(tau * 715 * latchTime)
          + 0.12 * Math.sin(tau * 1264 * latchTime));
      const springTime = time - springDelay;
      const spring = springTime < 0 ? 0 : Math.min(1, springTime / .002)
        * Math.exp(-springTime * 130)
        * (0.08 * friction + 0.10 * Math.sin(tau * 940 * springTime));
      samples[i] = (push + latch + spring) * Math.min(1, (0.110 - time) / .008);
    }
    return buffer;
  }

  function play() {
    let volume = 0.35;
    try {
      const settings = JSON.parse(localStorage.getItem('littleBreakStartPrefs') || '{}');
      if (settings?.sound === false) return;
      if (Number.isFinite(settings?.volume)) volume = Math.max(0, Math.min(100, settings.volume)) / 100;
    } catch {}
    if (!volume) return;

    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine) return;
    try {
      context ??= new AudioEngine();
      if (context.state !== 'running') context.resume().catch(() => {});
      clickBuffer ??= buildClick(context);
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = clickBuffer;
      gain.gain.value = 0.32 * volume;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start();
    } catch {
      // Menu actions also stay available when audio playback is blocked.
    }
  }

  function optionAt(target) {
    const option = target?.closest?.(menuControl);
    return option && !option.closest(unavailable) ? option : null;
  }

  document.addEventListener('click', event => {
    if (event.isTrusted && optionAt(event.target)) play();
  }, true);
  document.addEventListener('change', event => {
    // Start-page settings save in the input handler before this runs.
    if (event.isTrusted && event.target.matches('#settings input')) play();
  });

  let gesture = null;
  let highlighted = null;
  let clearTimer;
  function highlight(option) {
    if (highlighted === option) return;
    highlighted?.classList.remove('menu-touch-highlight');
    highlighted = option;
    highlighted?.classList.add('menu-touch-highlight');
  }
  function endGesture() {
    gesture = null;
    highlight(null);
  }
  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    clearTimeout(clearTimer);
    gesture = event.pointerId;
    highlight(optionAt(event.target));
  }, {passive:true});
  document.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture) return;
    highlight(optionAt(document.elementFromPoint(event.clientX, event.clientY)));
  }, {passive:true});
  window.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture) return;
    gesture = null;
    clearTimer = setTimeout(() => highlight(null), 150);
  }, {passive:true});
  window.addEventListener('pointercancel', event => {
    if (event.pointerId === gesture) endGesture();
  }, {passive:true});
  window.addEventListener('blur', endGesture);

  // The embedded island handles its click before it reaches the document.
  window.MenuFeedback = {play};
})();
