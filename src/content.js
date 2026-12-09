// Content script for the Base Camp dashboard. Adds the companion panel above
// the stock "Paths & Learning" view. Fails open: on any problem it draws
// nothing and stock Base Camp is untouched.
(function () {
  'use strict';

  const HOST_ID = 'bcc-host';
  const DEFAULTS = { enabled: true, showHome: true, focusPathId: null, hideNotStarted: false, hideStock: true, showLevel: true, showRequests: true, showShortcuts: true, band: 'blue', compact: false, view: 'simple' };
  const HIDE_STYLE_ID = 'bcc-hide-cards';
  let showStockNow = false; // the panel's own show/hide button, for this page load
  const HOME_ROUTES = [/^\/dashboard\/?$/, /^\/dashboard\/path-learning\/?$/];

  let settings = Object.assign({}, DEFAULTS);
  const CACHE_KEY = 'bcc-home-v4';
  const CACHE_MS = 10 * 60 * 1000;
  const cached = readCache(); // shown at once; refreshed in the background
  let paths = cached ? cached.paths : null;
  let extras = cached ? cached.extras : null; // raw requests, role log, other courses
  let fresh = false;
  let loading = false;
  let partial = false; // only the focus path is loaded so far
  let lastFocusId = null; // remembered between visits, to draw the focus path first

  // Cached in this tab's sessionStorage only, so the panel appears without
  // waiting for about twenty requests. Cleared when the tab closes.
  function readCache() {
    try {
      const hit = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      return hit && Date.now() - hit.t < CACHE_MS && Array.isArray(hit.paths) ? hit : null;
    } catch (err) {
      return null;
    }
  }
  function writeCache(value) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(Object.assign({ t: Date.now() }, value)));
    } catch (err) {
      /* storage full or blocked: carry on without a cache */
    }
  }

  const onHome = () => HOME_ROUTES.some((re) => re.test(location.pathname));

  function ensureHost() {
    // Base Camp's <main> has a fixed height and hides overflow; the page scrolls
    // inside #scrollableDiv. Mount there so the panel scrolls with the page and
    // never pushes stock content out of reach. No scroller, no panel (fail open).
    const scroller = document.getElementById('scrollableDiv');
    if (!scroller) return null;
    const main = belowTabs(scroller) || scroller;
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      const shadow = host.attachShadow({ mode: 'open' });
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = chrome.runtime.getURL('src/home.css');
      const mount = document.createElement('div');
      mount.className = 'bcc';
      shadow.append(css, mount);
    }
    // The dashboard is a React app and may re-render <main>; keep the host first.
    if (host.parentElement !== main || main.firstElementChild !== host) main.prepend(host);
    return host.shadowRoot.querySelector('.bcc');
  }

  // Prefer the content area under Base Camp's tab bar, so the tabs stay at the
  // top of the page. That area is the tab bar's next sibling, and the tab bar
  // is the ancestor of the tab list that sits beside the "Welcome" heading.
  function belowTabs(scroller) {
    let node = scroller.querySelector('[role="tablist"]');
    while (node && node !== scroller) {
      const parent = node.parentElement;
      const besideHeading = parent && [...parent.children].some((c) => c !== node && c.id !== HOST_ID && c.querySelector('h1'));
      if (besideHeading) return node.nextElementSibling && node.nextElementSibling.id !== HOST_ID ? node.nextElementSibling : null;
      node = parent;
    }
    return null;
  }

  function removeHost() {
    const host = document.getElementById(HOST_ID);
    if (host) host.remove();
    hideStockCards(false);
  }

  // Base Camp's "Welcome" heading and its "Active" card grid repeat what the
  // panel shows. Hide them with an attribute (never remove them), and only
  // when the page has the exact shape we expect; otherwise leave it alone.
  function stockBlocks() {
    const scroller = document.getElementById('scrollableDiv');
    if (!scroller) return [];
    const mine = (node) => node.closest('#' + HOST_ID);
    const blocks = [];
    const h2 = [...scroller.querySelectorAll('h2')].find((h) => !mine(h) && h.textContent.trim() === 'Active');
    const section = h2 && h2.parentElement && h2.parentElement.parentElement;
    if (section && section.children.length === 2 && section.querySelectorAll('h2').length === 1) blocks.push(section);
    const h1 = [...scroller.querySelectorAll('h1')].find((h) => !mine(h) && /^Welcome\s+to\s+Base\s+Camp/i.test(h.textContent.trim()));
    if (h1 && h1.parentElement && h1.parentElement.children.length === 1) blocks.push(h1.parentElement);
    return blocks;
  }

  function hideStockCards(hide) {
    if (!document.getElementById(HIDE_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = HIDE_STYLE_ID;
      style.textContent = '[data-bcc-hidden] { display: none !important; }';
      (document.head || document.documentElement).appendChild(style);
    }
    const want = hide ? stockBlocks() : [];
    for (const node of document.querySelectorAll('[data-bcc-hidden]')) if (!want.includes(node)) node.removeAttribute('data-bcc-hidden');
    for (const node of want) if (!node.hasAttribute('data-bcc-hidden')) node.setAttribute('data-bcc-hidden', '');
    return want.length > 0;
  }

  const courseId = (enrollment) => (enrollment.course || {}).id || (enrollment.course || {}).course_id;

  async function loadOne(enrollment) {
    const id = courseId(enrollment);
    const [progress, outline] = await Promise.all([BCCApi.progress(id), BCCApi.outline(id)]);
    return BCCModel.pathModel(enrollment, progress, outline);
  }

  async function loadPaths(active, focusId, focusP) {
    if (!Array.isArray(active)) return null;
    const rows = await Promise.all(
      active.map(async (enrollment) => {
        const id = courseId(enrollment);
        if (!id) return null;
        if (focusP && id === focusId) {
          const known = await focusP; // already being fetched; do not ask twice
          if (known) return known;
        }
        const [progress, outline] = await Promise.all([BCCApi.progress(id), BCCApi.outline(id)]);
        return BCCModel.pathModel(enrollment, progress, outline);
      })
    );
    return rows.filter(Boolean);
  }

  // Second pass, after the panel is on screen: for paths in progress only,
  // the level checklist and the next project's downloads (two requests each).
  async function enrich(list) {
    await Promise.all(
      list.filter((p) => p.pct > 0 && p.pct < 100 && !p.enriched).map(async (p) => {
        p.enriched = true;
        const [checklist, resources] = await Promise.all([
          p.intro ? BCCApi.checklist(p.intro.stepId).catch(() => null) : null,
          p.next && p.next.step.kind === 'project' ? BCCApi.projectResources(p.next.step.id).catch(() => []) : [],
        ]);
        p.checklist = checklist;
        p.resources = resources;
      })
    );
  }

  async function loadExtras() {
    const [requests, roleLogs, completed, suggested] = await Promise.all([
      BCCApi.requests(), BCCApi.roleLogs(), BCCApi.completedPaths(), BCCApi.suggestedPaths(),
    ]);
    // Keep only what the panel shows; nothing about other members is cached.
    // These two endpoints are paginated ({ results: [...] }); accept a bare array too.
    const rows = (list) => (Array.isArray(list) ? list : list && Array.isArray(list.results) ? list.results : []);
    const slim = (list) => rows(list).map((e) => ({ course: { id: (e.course || {}).id, name: (e.course || {}).name } }));
    return {
      requests: requests
        ? {
            count: requests.count,
            pending_request_count: requests.pending_request_count,
            results: (requests.results || []).slice(0, 1).map((r) => ({ request_type: r.request_type, status: r.status, created: r.created })),
          }
        : null,
      roleLogs: Array.isArray(roleLogs) ? roleLogs.map(() => ({})) : null,
      completed: slim(completed),
      suggested: slim(suggested),
    };
  }

  function draw() {
    if (!settings.enabled || !settings.showHome || !onHome()) return removeHost();
    if (!paths) {
      // First visit in this tab: show a placeholder at once and hide the stock
      // cards from the start, so the page does not flip when the data arrives.
      if (!loading) return removeHost(); // loading failed: stock Base Camp
      const wait = ensureHost();
      if (!wait) return;
      hideStockCards(settings.hideStock && !showStockNow);
      if (wait.dataset.drawn !== 'loading') {
        BCCView.renderLoading(wait);
        wait.dataset.drawn = 'loading';
      }
      return;
    }
    const mount = ensureHost();
    if (!mount) return;
    // Base Camp may draw its cards after us, so apply the hiding on every pass.
    const hidden = hideStockCards(settings.hideStock && !showStockNow);
    const stamp = JSON.stringify([settings, paths, extras, hidden, partial]);
    if (mount.dataset.drawn === stamp) return;
    mount.className = 'bcc' + (settings.band === 'maroon' ? ' bcc--maroon' : '') + (settings.compact ? ' bcc--compact' : '');
    const model = BCCModel.homeModel(paths, settings);
    model.extras = BCCModel.extrasModel(extras, model.focus);
    model.stockHidden = hidden;
    model.partial = partial;
    BCCView.render(mount, model, settings, {
      onPin: (id) => chrome.storage.sync.set({ focusPathId: id }),
      onToggleStock: () => {
        if (hidden) showStockNow = true;
        else if (settings.hideStock) showStockNow = false;
        else chrome.storage.sync.set({ hideStock: true });
        draw();
      },
    });
    mount.dataset.drawn = stamp;
  }

  async function refresh() {
    try {
      if (!settings.enabled || !settings.showHome) return removeHost();
      // Load on any dashboard route, so the panel is ready when Home is opened.
      if (!fresh && !loading) {
        loading = true;
        draw();
        // Base Camp answers each request in about two seconds, so everything
        // that can start now does: the path list, the side-column data and,
        // when we know which path is the focus, that path's own data.
        const wanted = paths ? null : settings.focusPathId || lastFocusId;
        const activeP = BCCApi.activePaths();
        const extrasP = loadExtras().catch(() => null);
        const focusDataP = wanted ? Promise.all([BCCApi.progress(wanted), BCCApi.outline(wanted)]).catch(() => null) : null;
        const active = await activeP;
        const first = focusDataP && Array.isArray(active) ? active.find((e) => courseId(e) === wanted) : null;
        // Draw the focus path alone as soon as it is in, without holding up the rest.
        let focusDetails = null;
        const knownP = first
          ? focusDataP.then((pair) => {
              if (!pair) return null;
              const known = BCCModel.pathModel(first, pair[0], pair[1]);
              if (!paths) {
                paths = [known];
                partial = true;
                draw();
                focusDetails = enrich([known]).then(draw).catch(() => null);
              }
              return known;
            })
          : null;
        const loaded = await loadPaths(active, wanted, knownP);
        partial = false;
        if (loaded) {
          // Keep what the cache already knew, so the panel does not flicker.
          for (const p of loaded) {
            const old = (paths || []).find((o) => o.id === p.id);
            if (old && old !== p) Object.assign(p, { checklist: old.checklist || null, resources: old.resources || [] });
          }
          paths = loaded;
          draw(); // the panel is usable now; details follow
          const focus = BCCModel.pickFocus(loaded, settings.focusPathId);
          if (focus) chrome.storage.local.set({ bccLastFocus: focus.id });
          const [more] = await Promise.all([extrasP, enrich(loaded).catch(() => null), focusDetails]);
          extras = more;
          writeCache({ paths: loaded, extras: more });
        }
        loading = false;
        fresh = true;
      }
      draw();
    } catch (err) {
      loading = false;
      partial = false;
      fresh = true; // do not retry on every page change; a reload tries again
      removeHost(); // fail open
    }
  }

  chrome.storage.sync.get(DEFAULTS, (stored) => {
    settings = Object.assign({}, DEFAULTS, stored);
    chrome.storage.local.get({ bccLastFocus: null }, (local) => {
      lastFocusId = local.bccLastFocus;
      refresh();
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue;
    refresh();
  });

  // The dashboard is a single-page app: watch for route changes and re-renders.
  let scheduled = false;
  const observer = new MutationObserver(() => {
    // Hide Base Camp's cards the moment they appear, not a quarter-second later.
    if (settings.enabled && settings.showHome && settings.hideStock && !showStockNow && onHome() && (paths || loading)) hideStockCards(true);
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      refresh();
    }, 250);
  });
  // The script starts before the page has a body, so the data can load early.
  const watch = () => observer.observe(document.body, { childList: true, subtree: true });
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', () => { watch(); refresh(); });
})();
