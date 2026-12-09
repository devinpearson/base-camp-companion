// Content script for Base Camp's in-path pages (/learning/course/...).
// Replaces the flat path menu with a level/project rail and adds a project
// header above the lesson. The lesson itself, its Previous/Next buttons and
// every completion control are Base Camp's own and are not touched.
// Fails open: on any problem nothing is drawn and the stock menu stays.
(function () {
  'use strict';

  const RAIL_ID = 'bcc-rail';
  const TOP_ID = 'bcc-top';
  const STYLE_ID = 'bcc-hide-stock';
  const DEFAULTS = { enabled: true, inPath: true, band: 'blue', compact: false, view: 'simple' };

  let settings = Object.assign({}, DEFAULTS);
  let showStock = false; // "Show Base Camp's own menu", for this page load only
  let data = { courseId: null, sequenceId: null, outline: null, sequence: null, extra: null };
  let lastUrl = null;
  let busy = false;

  function makeHost(id) {
    const host = document.createElement('div');
    host.id = id;
    const shadow = host.attachShadow({ mode: 'open' });
    for (const file of ['src/home.css', 'src/path.css']) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = chrome.runtime.getURL(file);
      shadow.appendChild(css);
    }
    const mount = document.createElement('div');
    mount.className = 'bcc';
    shadow.appendChild(mount);
    return host;
  }

  // Keep our host as the first child of a container Base Camp may re-render.
  function mountIn(container, id) {
    if (!container) return null;
    const host = document.getElementById(id) || makeHost(id);
    if (host.parentElement !== container || container.firstElementChild !== host) container.prepend(host);
    return host.shadowRoot.querySelector('.bcc');
  }

  // The page has three .sidebarContainer elements (two are hidden mobile and
  // tab variants). The real one is the one that holds the stock <aside> menu.
  function sideContainer() {
    const aside = document.querySelector('.sidebarContainer > aside');
    if (aside) return aside.parentElement;
    // The path overview page has no <aside>; its side column is this one.
    const tabs = document.getElementById('courseTabsNavigation');
    return tabs && tabs.classList.contains('sidebarContainer') && tabs.querySelector(':scope > .nav-underline-tabs') ? tabs : null;
  }

  function hideStockMenu(hide) {
    const side = sideContainer();
    for (const other of document.querySelectorAll('.sidebarContainer[data-bcc-rail]')) {
      if (other !== side || !hide) other.removeAttribute('data-bcc-rail');
    }
    if (side && hide) side.setAttribute('data-bcc-rail', '');
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = '.sidebarContainer[data-bcc-rail] > aside, .sidebarContainer[data-bcc-rail] > .nav-underline-tabs { display: none !important; }' +
        // Simple view on the overview page: one "next step", not two.
        ' html[data-bcc-one-next] .overview-header { display: none !important; }';
      document.head.appendChild(style);
    }
  }

  function cleanup() {
    for (const id of [RAIL_ID, TOP_ID]) {
      const host = document.getElementById(id);
      if (host) host.remove();
    }
    hideStockMenu(false);
    document.documentElement.removeAttribute('data-bcc-one-next');
  }

  // Base Camp is a single-page app: change the URL and let its router load the
  // page, instead of a full reload.
  function go(url) {
    try {
      const target = new URL(url, location.href);
      if (target.origin !== location.origin || !target.pathname.startsWith('/learning/')) throw new Error('external');
      history.pushState({}, '', target.pathname + target.search);
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
      window.scrollTo(0, 0);
    } catch (err) {
      location.assign(url);
    }
  }

  async function load(ids) {
    const sameCourse = data.courseId === ids.courseId;
    const sameSequence = sameCourse && data.sequenceId === ids.sequenceId;
    // The outline carries project completion, so refetch it when the project
    // changes; the sequence carries page completion, so refetch it every time.
    const [outline, sequence, meta, progress, resources] = await Promise.all([
      sameSequence && data.outline ? data.outline : BCCApi.outline(ids.courseId),
      ids.sequenceId ? BCCApi.sequence(ids.sequenceId) : null,
      sameCourse && data.extra ? null : BCCApi.metadata(ids.courseId),
      BCCApi.progress(ids.courseId),
      // The project's downloads do not change from page to page.
      sameSequence && data.extra ? data.extra.resources : ids.sequenceId ? BCCApi.projectResources(ids.sequenceId).catch(() => []) : [],
    ]);
    let files = resources;
    if (!ids.sequenceId && outline && !(sameSequence && data.extra)) {
      // Overview page: the downloads shown are the next project's.
      const next = BCCModel.nextStep(BCCModel.levelsFromOutline(outline));
      files = next && next.step.kind === 'project' ? await BCCApi.projectResources(next.step.id).catch(() => []) : [];
    }
    const pathName = meta ? meta.title : data.extra && sameCourse ? data.extra.pathName : '';
    data = { courseId: ids.courseId, sequenceId: ids.sequenceId, outline, sequence, extra: { pathName, progress, resources: files } };
  }

  function draw(ids) {
    if (!data.outline) return cleanup();
    const overview = !ids.sequenceId;
    const model = overview
      ? BCCModel.overviewModel(data.outline, ids, data.extra)
      : BCCModel.projectModel(data.outline, data.sequence, ids, data.extra);
    if (!model.levels.length) return cleanup();
    const simple = settings.view !== 'full';
    const handlers = {
      simple,
      go,
      // Redraw at once from what is already loaded; no need to wait for data.
      onShowStock: () => {
        showStock = true;
        draw(ids);
      },
      onShowCompanion: () => {
        showStock = false;
        draw(ids);
      },
    };
    const look = 'bcc' + (settings.band === 'maroon' ? ' bcc--maroon' : '') + (settings.compact ? ' bcc--compact' : '');
    // Simple view keeps the overview page to the header and level cards: no rail there.
    const noRail = simple && overview;
    if (noRail) {
      const old = document.getElementById(RAIL_ID);
      if (old) old.remove();
    }
    const rail = noRail ? null : mountIn(sideContainer(), RAIL_ID);
    if (rail) rail.className = look;
    // Base Camp's "Pick up where you left off" bar competes with our next step.
    document.documentElement.toggleAttribute('data-bcc-one-next', simple && overview && Boolean(model.next));
    hideStockMenu(false); // makes sure the style rules exist
    if (rail && !showStock) {
      BCCPathView.renderRail(rail, model, handlers);
      hideStockMenu(true);
    } else {
      if (rail) BCCPathView.renderRailStub(rail, handlers); // one button above the stock menu
      hideStockMenu(false);
    }
    const top = mountIn(document.querySelector('.main-content-wrapper > div'), TOP_ID);
    if (top) {
      top.className = look;
      if (overview) BCCPathView.renderOverview(top, model, handlers);
      else BCCPathView.renderTop(top, model, handlers);
    }
  }

  async function refresh(force) {
    try {
      const ids = BCCModel.parseLearningUrl(location.pathname);
      if (!settings.enabled || !settings.inPath || !ids) return cleanup();
      const changed = location.href !== lastUrl;
      if (!changed && !force) {
        // Same page: only make sure our hosts survived a re-render.
        if (data.outline && (!document.getElementById(TOP_ID) || (!document.getElementById(RAIL_ID) && !(settings.view !== 'full' && !ids.sequenceId)))) draw(ids);
        return;
      }
      if (busy) return;
      busy = true;
      lastUrl = location.href;
      if (data.outline && data.courseId === ids.courseId && data.sequenceId === ids.sequenceId) draw(ids); // instant, from what we have
      await load(ids);
      busy = false;
      draw(BCCModel.parseLearningUrl(location.pathname) || ids);
    } catch (err) {
      busy = false;
      cleanup(); // fail open
    }
  }

  chrome.storage.sync.get(DEFAULTS, (stored) => {
    settings = Object.assign({}, DEFAULTS, stored);
    refresh(true);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue;
    refresh(true);
  });

  window.addEventListener('popstate', () => refresh(false));

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      refresh(false);
    }, 250);
  }).observe(document.body, { childList: true, subtree: true });
})();
