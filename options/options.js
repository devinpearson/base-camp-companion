'use strict';
const DEFAULTS = { enabled: true, showHome: true, inPath: true, focusPathId: null, hideNotStarted: false, hideStock: true, showLevel: true, showRequests: true, showShortcuts: true, band: 'blue', compact: false, view: 'simple' };

chrome.storage.sync.get(DEFAULTS, (settings) => {
  for (const id of ['enabled', 'showHome', 'inPath', 'hideNotStarted', 'hideStock', 'showLevel', 'showRequests', 'showShortcuts', 'compact']) {
    const box = document.getElementById(id);
    box.checked = Boolean(settings[id]);
    box.addEventListener('change', () => chrome.storage.sync.set({ [id]: box.checked }));
  }
  // The toolbar switch can change this while the page is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.enabled) document.getElementById('enabled').checked = changes.enabled.newValue !== false;
  });
});

chrome.storage.sync.get(DEFAULTS, (settings) => {
  const band = document.getElementById('band');
  band.value = settings.band === 'maroon' ? 'maroon' : 'blue';
  band.addEventListener('change', () => chrome.storage.sync.set({ band: band.value }));
  const view = document.getElementById('view');
  view.value = settings.view === 'full' ? 'full' : 'simple';
  view.addEventListener('change', () => chrome.storage.sync.set({ view: view.value }));
});

document.getElementById('clearFocus').addEventListener('click', () => {
  chrome.storage.sync.set({ focusPathId: null });
});
