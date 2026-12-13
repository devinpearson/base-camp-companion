// Attaches the extension's styles in a way the page cannot refuse.
//
// A <link> to chrome-extension://... or a <style> tag in the page can be
// blocked by Base Camp's own Content Security Policy, which leaves the panels
// drawn but unstyled. Constructable stylesheets (adoptedStyleSheets) are not
// governed by CSP, so the same CSS is also adopted that way. The <link> and
// <style> stay as a fallback for browsers without adoptedStyleSheets; the two
// carry identical rules, so applying both is harmless.
(function () {
  'use strict';

  const texts = new Map(); // file -> Promise<string|null>, fetched once per page

  function text(file) {
    if (!texts.has(file)) {
      texts.set(
        file,
        fetch(chrome.runtime.getURL(file))
          .then((res) => (res.ok ? res.text() : null))
          .catch(() => null)
      );
    }
    return texts.get(file);
  }

  function canAdopt(root) {
    try {
      return typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype && 'adoptedStyleSheets' in root;
    } catch (err) {
      return false;
    }
  }

  function sheetFrom(css) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
  }

  // Shadow root of a panel: link the files at once, then adopt them.
  function attach(root, files) {
    for (const file of files) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = chrome.runtime.getURL(file);
      root.appendChild(link);
    }
    if (!canAdopt(root)) return;
    Promise.all(files.map(text))
      .then((list) => {
        const sheets = list.filter(Boolean).map(sheetFrom);
        if (sheets.length) root.adoptedStyleSheets = [...root.adoptedStyleSheets, ...sheets];
      })
      .catch(() => {
        /* fall back to the <link> alone */
      });
  }

  // Page-level rules (hiding Base Camp's own blocks): a <style> tag with this
  // id, plus the same rules adopted by the document. Added once per id.
  const pageSheets = new Map();
  function page(id, css) {
    if (!document.getElementById(id)) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = css;
      (document.head || document.documentElement).appendChild(style);
    }
    if (pageSheets.has(id) || !canAdopt(document)) return;
    try {
      const sheet = sheetFrom(css);
      pageSheets.set(id, sheet);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } catch (err) {
      /* the <style> tag alone */
    }
  }

  globalThis.BCCStyles = { attach, page };
})();
