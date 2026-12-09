// Registers the bundled open-licence fonts (Montserrat and Source Sans 3, SIL
// Open Font License) with the page, so the panels do not depend on what the
// member has installed. @font-face must live in the document, not in a shadow
// root. If the page refuses the fonts, the panels fall back to Lato.
(function () {
  'use strict';
  const ID = 'bcc-fonts';
  if (document.getElementById(ID)) return;
  const faces = [
    ['Montserrat', 500, 'montserrat-latin-500-normal.woff2'],
    ['Montserrat', 700, 'montserrat-latin-700-normal.woff2'],
    ['Source Sans 3', 400, 'source-sans-3-latin-400-normal.woff2'],
    ['Source Sans 3', 600, 'source-sans-3-latin-600-normal.woff2'],
  ];
  const style = document.createElement('style');
  style.id = ID;
  style.textContent = faces
    .map(([family, weight, file]) =>
      '@font-face { font-family: "' + family + '"; font-style: normal; font-weight: ' + weight + '; font-display: swap; src: url("' + chrome.runtime.getURL('fonts/' + file) + '") format("woff2"); }'
    )
    .join('\n');
  // Switched off means the page is left exactly as Base Camp serves it.
  const add = () => { if (!document.getElementById(ID)) (document.head || document.documentElement).appendChild(style); };
  chrome.storage.sync.get({ enabled: true }, (settings) => { if (settings.enabled !== false) add(); });
  // Switched back on while the page is open: register the fonts then.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.enabled && changes.enabled.newValue !== false) add();
  });
})();
