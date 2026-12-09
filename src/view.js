// Draws the home panel. All text goes in through textContent, never innerHTML,
// so nothing returned by Base Camp can be interpreted as markup.
(function (root) {
  'use strict';

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    }
    for (const child of [].concat(children || [])) if (child) node.appendChild(child);
    return node;
  }

  function bar(pct, label, onBrand) {
    const track = el('div', { class: 'bar' + (onBrand ? ' bar--brand' : ''), role: 'img', 'aria-label': label });
    const fill = el('div', { class: 'bar__fill' });
    fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    track.appendChild(fill);
    return track;
  }

  // Re-rendering rebuilds the panel; keep any section the member opened open.
  function keepOpen(mount, draw) {
    const open = new Set([...mount.querySelectorAll('details[data-key]')].filter((d) => d.open).map((d) => d.dataset.key));
    draw();
    for (const d of mount.querySelectorAll('details[data-key]')) if (open.has(d.dataset.key)) d.open = true;
  }

  function resourceRow(focus, simple) {
    let links = BCCModel.resourceLinks(focus.resources);
    // Simple view: only the one download members ask for most.
    if (simple) links = links.filter((r) => r.label === 'Evaluation form');
    if (!links.length) return null;
    return el('ul', { class: 'res' }, links.map((r) =>
      el('li', {}, [el('a', { href: r.url, target: '_blank', rel: 'noopener', text: r.label })])
    ));
  }

  function renderLoading(mount) {
    mount.replaceChildren(
      el('section', { class: 'band', 'aria-busy': 'true' }, [
        el('div', { class: 'band__inner' }, [
          el('div', { class: 'band__text' }, [
            el('span', { class: 'eyebrow', text: 'Base Camp Companion' }),
            el('p', { class: 'h1', role: 'status', text: 'Loading your paths…' }),
            el('div', { class: 'rule rule--yellow' }),
          ]),
        ]),
      ])
    );
  }

  function focusBand(focus, simple) {
    const next = focus.next;
    const summary = next
      ? next.projectsDone + ' of ' + next.projectsTotal + ' projects done in ' + next.level + '.'
      : 'Every step in this path is complete.';
    return el('section', { class: 'band' }, [
      el('div', { class: 'band__inner' }, [
        el('div', { class: 'band__text' }, [
          el('span', { class: 'eyebrow', text: 'Your current path' + (next ? ' · ' + next.level : '') }),
          el('h2', { class: 'h1', text: focus.name }),
          el('div', { class: 'rule rule--yellow' }),
          el('p', { class: 'lead', text: summary }),
          el('div', { class: 'row' }, [
            bar(focus.pct, 'Path progress ' + focus.pct + ' percent', true),
            el('span', { class: 'strong', text: focus.pct + '% of path' }),
          ]),
        ]),
        el('div', { class: 'next' }, [
          el('span', { class: 'eyebrow eyebrow--maroon', text: 'Next step' }),
          el('h3', { class: 'h3', text: next ? next.step.title : 'Path complete' }),
          el('div', { class: 'row row--wrap' }, [
            el('a', { class: 'btn btn--primary', href: focus.nextUrl, text: !next ? 'Open path' : next.step.kind === 'project' ? 'Open project' : 'Open' }),
            simple ? null : el('a', { class: 'btn btn--outline', href: focus.overviewUrl, text: 'Path overview' }),
          ]),
          resourceRow(focus, simple),
        ]),
      ]),
    ]);
  }

  function niceDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  // The focus path's current level: every step with its state.
  // Base Camp's own level checklist, when the path has one.
  function checklistList(focus, list) {
    const items = list.rows.map((r) =>
      el('li', { class: 'check' }, [
        el('span', { class: 'tick' + (r.checked ? ' tick--done' : ''), 'aria-hidden': 'true', text: r.checked ? '✓' : '' }),
        r.url ? el('a', { class: 'check__title', href: r.url, text: r.label }) : el('span', { class: 'check__title check__title--plain', text: r.label }),
        el('span', { class: 'caption strong check__state' + (r.state === 'Done, not ticked' ? ' check__state--flag' : ''), text: r.state }),
      ])
    );
    if (list.completion) {
      items.push(el('li', { class: 'check' }, [
        el('span', { class: 'tick' + (list.completion.complete ? ' tick--done' : ''), 'aria-hidden': 'true', text: list.completion.complete ? '✓' : '' }),
        el('a', { class: 'check__title', href: list.completion.url, text: list.completion.title }),
        el('span', { class: 'caption strong check__state', text: list.completion.complete ? 'Done' : 'Ask for approval' }),
      ]));
    }
    return el('section', { class: 'col col--main' }, [
      el('h2', { class: 'h2', text: focus.next.level + ' checklist' }),
      el('div', { class: 'rule' }),
      el('p', { text: list.ticked + ' of ' + list.total + ' ticked. This is your own checklist from Base Camp, projects and roles together.' }),
      el('ul', { class: 'checks' }, items),
      el('p', { class: 'caption' }, [
        el('span', { text: 'You tick these yourself; your club cannot see them. When everything is done, open the level completion to ask your club (usually the Vice President Education) to approve the level. ' }),
        list.url ? el('a', { href: list.url, text: 'Open the checklist in Base Camp' }) : null,
      ]),
    ]);
  }

  function levelList(focus) {
    if (!focus.next || !focus.levelSteps.length) return null;
    const list = BCCModel.checklistRows(focus);
    if (list) return checklistList(focus, list);
    const items = focus.levelSteps.map((st) => {
      const state = st.complete ? 'Done' : st.kind === 'intro' ? 'Checklist' : st.kind === 'completion' ? 'Ask for approval' : st.kind === 'electives' ? (st.chosen ? 'Elective choices' : 'Choose electives') : 'To do';
      return el('li', { class: 'check' }, [
        el('span', { class: 'tick' + (st.complete ? ' tick--done' : ''), 'aria-hidden': 'true', text: st.complete ? '✓' : '' }),
        el('a', { class: 'check__title', href: st.url, text: st.title }),
        el('span', { class: 'caption strong check__state', text: state }),
      ]);
    });
    return el('section', { class: 'col col--main' }, [
      el('h2', { class: 'h2', text: focus.next.level + ' at a glance' }),
      el('div', { class: 'rule' }),
      el('ul', { class: 'checks' }, items),
      el('p', { class: 'caption', text: 'When the projects are done, open the level completion to ask your club (usually the Vice President Education) to approve the level. Record meeting roles in your profile so your club can see them.' }),
    ]);
  }

  function sideColumn(extras) {
    if (!extras) return null;
    const cards = [];
    const r = extras.requests;
    if (r) {
      const latest = r.latest
        ? 'Latest: ' + (r.latest.evaluation ? 'evaluation request' : 'request') + (r.latest.status ? ', ' + r.latest.status.toLowerCase() : '') + (niceDate(r.latest.created) ? ', ' + niceDate(r.latest.created) : '') + '.'
        : 'No requests yet.';
      cards.push(el('div', { class: 'card' }, [
        el('span', { class: 'eyebrow eyebrow--maroon', text: 'Requests' }),
        el('h3', { class: 'h4', text: r.pending === 0 ? 'Nothing waiting' : r.pending === 1 ? '1 request waiting' : r.pending + ' requests waiting' }),
        el('p', { text: latest }),
        el('a', { href: r.url, text: 'View requests' }),
      ]));
    }
    if (extras.shortcuts.length) cards.push(el('div', { class: 'card' }, [
      el('span', { class: 'eyebrow eyebrow--maroon', text: 'Usually hard to find' }),
      el('h3', { class: 'h4', text: 'Shortcuts' }),
      el('ul', { class: 'shortcuts' }, extras.shortcuts.map((sc) =>
        el('li', {}, [el('a', { href: sc.url, text: sc.label }), sc.note ? el('span', { class: 'caption', text: sc.note }) : null])
      )),
    ]));
    return el('aside', { class: 'col col--side' }, cards);
  }

  function pathRow(p, onPin) {
    const pin = el('button', { class: 'link', type: 'button', text: 'Make current' });
    pin.addEventListener('click', () => onPin(p.id));
    return el('li', { class: 'path' }, [
      el('div', { class: 'path__name' }, [
        el('a', { class: 'strong', href: p.nextUrl, text: p.name }),
        el('span', { class: 'caption', text: p.next ? p.next.level + ' · Next: ' + p.next.step.title : 'Complete' }),
      ]),
      bar(p.pct, 'Progress ' + p.pct + ' percent', false),
      el('span', { class: 'strong path__pct', text: p.pct + '%' }),
      pin,
    ]);
  }

  function render(mount, model, settings, handlers) {
    keepOpen(mount, () => renderHome(mount, model, settings, handlers));
  }

  function renderHome(mount, model, settings, handlers) {
    mount.replaceChildren();
    // Home always shows everything: the simple view applies inside a path only.
    if (!model.focus) {
      mount.appendChild(el('p', { class: 'note', text: 'Base Camp Companion could not find any active paths.' }));
      return;
    }
    // With Base Camp's "Welcome" heading hidden, the page still needs one.
    if (model.stockHidden) mount.appendChild(el('h1', { class: 'sr-only', text: 'Your Pathways home' }));
    mount.appendChild(focusBand(model.focus, false));

    const body = el('div', { class: 'body' });
    const more = body;
    const main = settings.showLevel === false ? null : levelList(model.focus);
    const extras = model.extras && {
      requests: settings.showRequests === false ? null : model.extras.requests,
      shortcuts: settings.showShortcuts === false ? [] : model.extras.shortcuts,
    };
    const side = extras && (extras.requests || extras.shortcuts.length) ? sideColumn(extras) : null;
    if (main || side) more.appendChild(el('div', { class: 'cols' }, [main, side]));
    if (model.partial) more.appendChild(el('p', { class: 'note-inline', role: 'status', text: 'Loading your other paths…' }));
    if (model.started.length) {
      more.appendChild(el('h2', { class: 'h2', text: 'Your other paths' }));
      more.appendChild(el('div', { class: 'rule' }));
      more.appendChild(el('ul', { class: 'paths' }, model.started.map((p) => pathRow(p, handlers.onPin))));
    }
    if (model.notStarted.length && !settings.hideNotStarted) {
      const names = el('ul', { class: 'paths' }, model.notStarted.map((p) => pathRow(p, handlers.onPin)));
      more.appendChild(
        el('details', { class: 'panel', 'data-key': 'not-started' }, [
          el('summary', { class: 'h4', text: model.notStarted.length + ' paths not started' }),
          names,
        ])
      );
    }
    const toggle = el('button', {
      class: 'link',
      type: 'button',
      text: model.stockHidden ? "Show Base Camp's own path cards" : "Hide Base Camp's own path cards",
    });
    toggle.addEventListener('click', handlers.onToggleStock);
    body.appendChild(
      el('p', { class: 'caption' }, [
        el('span', {
          text:
            'Unofficial member-made companion, not produced or endorsed by Toastmasters International. ' +
            'It reads your Base Camp data in this browser only. ' +
            (model.stockHidden ? 'Suggested Learning and Completed continue below.' : 'Stock Base Camp continues below.'),
        }),
        toggle,
      ])
    );
    mount.appendChild(body);
  }

  root.BCCView = { render, renderLoading, el, bar };
})(self);
