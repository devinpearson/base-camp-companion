'use strict';
// Toolbar popup: one switch for the whole extension.
const box = document.getElementById('enabled');
const state = document.getElementById('state');

function describe(on) {
  state.textContent = on
    ? 'On. Open Base Camp tabs update straight away.'
    : 'Off. Base Camp shows as Toastmasters built it, and the companion reads nothing.';
}

chrome.storage.sync.get({ enabled: true }, (settings) => {
  box.checked = settings.enabled !== false;
  describe(box.checked);
});

box.addEventListener('change', () => {
  chrome.storage.sync.set({ enabled: box.checked });
  describe(box.checked);
});

document.getElementById('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
