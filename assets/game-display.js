(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  const host = params.get('gameShell') === '1' && parent !== window
    ? parent.LittleBreakGameShell : null;
  const pages = ['start', 'map', 'classroom', 'subway'];

  function go(destination) {
    if (!host) return false;
    return host.navigate(window, new URL(destination, location.href).href);
  }

  // Keep the canvas and its touch coordinate system in sync during a turn.
  function watchResize(apply, { touch = () => true, release, target } = {}) {
    let frame = 0, timer = 0, settling = false;
    const geometry = () => {
      const width = target?.clientWidth || document.documentElement.clientWidth;
      const height = target?.clientHeight || Math.round(window.visualViewport?.height || innerHeight);
      return { width, height, portrait: height > width };
    };
    let previous = geometry();

    function commit() {
      frame = 0;
      const next = geometry();
      if (settling || next.width !== previous.width || next.height !== previous.height) apply();
      previous = next;
      settling = false;
    }

    function schedule(event) {
      const next = geometry();
      if (touch() && (settling || next.portrait !== previous.portrait ||
          event?.type === 'change' || event?.type === 'orientationchange')) {
        if (!settling) release?.();
        settling = true;
        cancelAnimationFrame(frame);
        frame = 0;
        clearTimeout(timer);
        timer = setTimeout(() => { frame = requestAnimationFrame(commit); }, 120);
      } else if (!frame && (next.width !== previous.width || next.height !== previous.height)) {
        frame = requestAnimationFrame(commit);
      }
    }

    addEventListener('resize', schedule);
    if (touch()) {
      addEventListener('orientationchange', schedule);
      screen.orientation?.addEventListener?.('change', schedule);
    }
    window.visualViewport?.addEventListener('resize', schedule);
    document.addEventListener('fullscreenchange', schedule);
    document.addEventListener('webkitfullscreenchange', schedule);
    if (target) new ResizeObserver(schedule).observe(target);
  }

  if (host) {
    addEventListener('DOMContentLoaded', () => {
      const pause = document.getElementById('pauseMenu');
      if (!pause) return;
      const exit = document.createElement('button');
      exit.type = 'button';
      exit.className = 'menu-option';
      exit.onclick = () => host.exit(window);
      pause.append(exit);
      const update = () => {
        const label = host.exitLabel?.() || (host.isFullscreen?.() ? '退出全屏' : '');
        exit.textContent = label;
        exit.hidden = !label;
      };
      addEventListener('game-display-fullscreen', update);
      update();
    }, { once:true });
    document.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.hasAttribute('download') || link.target === '_blank') return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      if (go(href)) event.preventDefault();
    });
  }

  window.GameDisplay = {
    hosted: Boolean(host), go, watchResize, pages,
    showMap: () => host?.showMap(window)
  };
})();
