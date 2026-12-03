(() => {
  'use strict';
  const key = 'littleBreakSubwayCharacter';
  let saved;
  try { saved = Number(localStorage.getItem(key)); } catch {}
  const requested = Number(new URLSearchParams(location.search).get('character'));
  const valid = n => Number.isInteger(n) && n >= 1 && n <= 5;
  let character = valid(requested) ? requested : valid(saved) ? saved : 1;
  const menu = document.querySelector('#menu .menu-links');
  if (!menu) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'menu-option';
  button.id = 'subwayCharacterSelectButton';
  button.textContent = '选择角色';
  menu.insertBefore(button, menu.children[1]);

  const dialog = document.createElement('dialog');
  dialog.id = 'subwayCharacterPicker';
  dialog.setAttribute('aria-label', '选择你的角色');
  dialog.className = 'scene-character-picker';
  document.body.append(dialog);
  let frame;

  button.onclick = () => {
    if (dialog.open) return;
    const url = new URL('./subway-character-select.html', location.href);
    url.searchParams.set('selected', character);
    url.searchParams.set('layoutVersion', '7');
    frame = document.createElement('iframe');
    frame.title = '动态角色选择页';
    frame.src = url.href;
    dialog.append(frame);
    dialog.showModal();
    frame.focus();
  };

  function close() {
    if (!dialog.open) return;
    frame.remove();
    frame = null;
    dialog.close();
    button.focus();
  }

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  window.addEventListener('message', event => {
    if (!dialog.open || event.source !== frame?.contentWindow) return;
    if (location.protocol !== 'file:' && event.origin !== location.origin) return;
    const { type, character: choice } = event.data || {};
    if (type === 'little-break-subway-character-close') close();
    if (type === 'little-break-subway-character-selected' && valid(choice)) {
      character = choice;
      try { localStorage.setItem(key, String(choice)); } catch {}
      document.body.dataset.character = String(choice);
      close();
    }
  });
  document.body.dataset.character = String(character);
})();
