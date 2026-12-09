// Service worker. Its only job: fetch one Base Camp lesson page as text, so the
// home panel can read the member's own level checklist. A content script cannot
// do this itself because the lesson lives on a different origin from the page.
// GET only, to basecamp.toastmasters.org only, for a validated block id only.
'use strict';

const LMS = 'https://basecamp.toastmasters.org';
const UNIT_ID = /^block-v1:[\w.+-]+\+type@vertical\+block@[\w-]+$/;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'bcc-lesson-html' || !UNIT_ID.test(message.unitId || '')) return false;
  fetch(LMS + '/xblock/' + encodeURIComponent(message.unitId) + '?show_title=0&show_bookmark_button=0', {
    method: 'GET',
    credentials: 'include',
  })
    .then((res) => (res.ok ? res.text() : null))
    .then((html) => sendResponse({ html }))
    .catch(() => sendResponse({ html: null }));
  return true; // answer asynchronously
});

// Show "OFF" on the toolbar icon while the companion is switched off.
function showState(on) {
  chrome.action.setBadgeBackgroundColor({ color: '#772432' });
  chrome.action.setBadgeText({ text: on ? '' : 'OFF' });
}
chrome.storage.sync.get({ enabled: true }, (settings) => showState(settings.enabled !== false));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.enabled) showState(changes.enabled.newValue !== false);
});
