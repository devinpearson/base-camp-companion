// Draws the in-path view: a left rail (levels and projects) and a project
// header above Base Camp's own lesson content. textContent only, never innerHTML.
(function (root) {
  'use strict';

  const { el, bar } = root.BCCView;

  function mark(done, current) {
    return el('span', { class: 'mark' + (done ? ' mark--done' : '') + (current ? ' mark--here' : ''), 'aria-hidden': 'true', text: done ? '✓' : '' });
  }

  function link(cls, href, text, go, attrs) {
    const a = el('a', Object.assign({ class: cls, href, text }, attrs || {}));
    if (go) {
      a.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(href);
      });
    }
    return a;
  }

  function stepItem(s, go, pagesNote) {
    const note = s.current
      ? 'You are here' + (pagesNote ? ' · ' + pagesNote : '')
      : s.next && !s.complete ? 'Next step'
      : s.complete ? 'Done' : s.kind === 'intro' ? 'Requirements and checklist' : s.kind === 'electives' ? 'Where electives are chosen' : s.kind === 'completion' ? 'Ask for approval when the level is done' : 'To do';
    return el('li', { class: 'step' + (s.current ? ' step--here' : '') }, [
      mark(s.complete, s.current),
      el('div', { class: 'step__text' }, [
        link('step__title', s.url, s.title, go, s.current ? { 'aria-current': 'step' } : null),
        el('span', { class: 'caption', text: note }),
      ]),
    ]);
  }

  function keepOpen(mount, draw) {
    const open = new Set([...mount.querySelectorAll('details[data-key]')].filter((d) => d.open).map((d) => d.dataset.key));
    draw();
    for (const d of mount.querySelectorAll('details[data-key]')) if (open.has(d.dataset.key)) d.open = true;
  }

  function renderRail(mount, m, handlers) {
    keepOpen(mount, () => drawRail(mount, m, handlers));
  }

  function drawRail(mount, m, handlers) {
    mount.replaceChildren();
    const simple = handlers.simple;
    const go = handlers.go;
    const pagesNote = m.project && m.project.pagesTotal ? m.project.pagesDone + ' of ' + m.project.pagesTotal + ' pages' : '';
    const nodes = [
      el('a', { class: 'back', href: 'https://apps.basecamp.toastmasters.org/dashboard', text: '‹ All paths (home)' }),
      link('h4 rail__path', m.overviewUrl, m.pathName || 'Path overview', go, m.isOverview ? { 'aria-current': 'page' } : null),
      m.isOverview ? el('span', { class: 'caption', text: 'Path overview · you are here' }) : null,
      el('div', { class: 'row' }, [bar(m.pct, 'Path progress ' + m.pct + ' percent', false), el('span', { class: 'caption strong', text: m.pct + '%' })]),
    ];
    if (m.level) {
      nodes.push(el('span', { class: 'eyebrow eyebrow--maroon', text: m.level.title + (m.level.total ? ' · ' + m.level.done + ' of ' + m.level.total + ' projects' : '') }));
      nodes.push(el('ol', { class: 'steps' }, m.level.steps.map((s) => stepItem(s, go, pagesNote))));
    }
    const others = m.levels.filter((l) => l !== m.level);
    if (others.length) {
      const levels = others.map((l) =>
        el('details', { class: 'level', 'data-key': 'level-' + l.id }, [
          el('summary', { text: l.title + (l.total ? ' · ' + l.done + ' of ' + l.total : '') }),
          el('ol', { class: 'steps' }, l.steps.map((s) => stepItem(s, go, ''))),
        ])
      );
      if (simple && m.level) {
        // Simple view: the other levels sit behind one row.
        nodes.push(el('details', { class: 'level level--group', 'data-key': 'other-levels' }, [el('summary', { text: 'Other levels (' + others.length + ')' })].concat(levels)));
      } else {
        nodes.push(el('span', { class: 'eyebrow eyebrow--maroon', text: m.level ? 'Other levels' : 'Levels' }));
        for (const node of levels) nodes.push(node);
      }
    }
    const toggle = el('button', { class: 'link', type: 'button', text: "Show Base Camp's own menu" });
    toggle.addEventListener('click', handlers.onShowStock);
    nodes.push(toggle);
    mount.appendChild(el('nav', { class: 'rail', 'aria-label': 'Path outline' }, nodes));
  }

  function partCard(part, go) {
    const pages = part.pages.length;
    const note = (pages === 1 ? '1 page' : pages + ' pages') + (part.current ? ' · you are here' : part.done ? ' · done' : '');
    return el('li', { class: 'part' + (part.current ? ' part--here' : '') }, [
      el('span', { class: 'eyebrow', text: part.label }),
      link('strong part__title', part.url, part.title, go, part.current ? { 'aria-current': 'step' } : null),
      el('span', { class: 'caption', text: note }),
    ]);
  }

  function renderTop(mount, m, handlers) {
    keepOpen(mount, () => (handlers.simple ? drawSlim(mount, m, handlers) : drawTop(mount, m, handlers)));
  }

  function partsStrip(p, go) {
    return p.parts.length > 1 ? el('ol', { class: 'parts' }, p.parts.map((part) => partCard(part, go))) : null;
  }

  function pageButtons(p, go) {
    if (!(p.part && p.page && p.part.pages.length > 1)) return null;
    return el('div', { class: 'here' }, [
      el('span', { class: 'eyebrow eyebrow--maroon', text: p.part.label + ' · Page ' + p.page.n + ' of ' + p.pagesTotal }),
      el('ol', { class: 'pages' }, p.part.pages.map((u) =>
        el('li', {}, [
          link('page' + (u.current ? ' page--here' : ''), u.url, (u.complete ? '✓ ' : '') + u.title + (u.video ? ' (video)' : ''), go, u.current ? { 'aria-current': 'page' } : null),
        ])
      )),
    ]);
  }

  function kitItems(p, go) {
    const kit = p.kit.map((k) => el('li', {}, [link('strong', k.url, k.label, go), el('span', { class: 'caption', text: ' ' + k.note })]));
    const D = 'https://apps.basecamp.toastmasters.org/dashboard/';
    kit.push(el('li', {}, [el('a', { class: 'strong', href: D + 'resources', text: 'Evaluation forms' }), el('span', { class: 'caption', text: ' in Resources' })]));
    kit.push(el('li', {}, [el('a', { class: 'strong', href: D + 'requests', text: 'Requests' }), el('span', { class: 'caption', text: ' evaluations and completions' })]));
    kit.push(el('li', {}, [el('a', { class: 'strong', href: D + 'achievements', text: 'Speech log' }), el('span', { class: 'caption', text: ' in Achievements' })]));
    return kit;
  }

  // Simple view: one line that says where you are, the evaluation form, and a
  // single "Project menu" row holding everything else. The lesson comes next.
  function drawSlim(mount, m, handlers) {
    mount.replaceChildren();
    const p = m.project;
    if (!p) return;
    const go = handlers.go;
    const numbered = p.parts.filter((x) => /^Part \d+$/.test(x.label));
    const where = [
      p.index ? 'Project ' + p.index + ' of ' + p.total : m.level ? m.level.title : '',
      p.part && numbered.length ? (numbered.includes(p.part) ? p.part.label + ' of ' + numbered.length : 'Overview') : '',
      p.page ? 'Page ' + p.page.n + ' of ' + p.pagesTotal : '',
    ].filter(Boolean).join(' · ');
    const form = m.resources.find((r) => r.label === 'Evaluation form');
    mount.appendChild(el('section', { class: 'band slim' }, [
      el('div', { class: 'slim__text' }, [
        el('span', { class: 'eyebrow', text: where }),
        el('h2', { class: 'slim__title', text: p.title }),
      ]),
      form ? el('a', { class: 'btn btn--onbrand', href: form.url, target: '_blank', rel: 'noopener', text: 'Evaluation form' }) : null,
    ]));
    const menu = [partsStrip(p, go), pageButtons(p, go)];
    const others = m.resources.filter((r) => r !== form);
    if (others.length) {
      menu.push(el('ul', { class: 'res res--project' }, [el('li', { class: 'eyebrow eyebrow--maroon', text: 'Downloads' })].concat(
        others.map((r) => el('li', {}, [el('a', { class: 'strong', href: r.url, target: '_blank', rel: 'noopener', text: r.label })]))
      )));
    }
    menu.push(el('ul', { class: 'kit__list' }, kitItems(p, go)));
    mount.appendChild(el('details', { class: 'kit kit--menu', 'data-key': 'project-menu' }, [
      el('summary', { class: 'eyebrow eyebrow--maroon', text: 'Project menu · parts, downloads, completion pages' }),
    ].concat(menu.filter(Boolean))));
  }

  function drawTop(mount, m, handlers) {
    mount.replaceChildren();
    const p = m.project;
    if (!p) return;
    const go = handlers.go;
    const eyebrow = (m.level ? m.level.title : '') + (p.index ? ' · Project ' + p.index + ' of ' + p.total : '');
    const nodes = [
      el('section', { class: 'band band--project' }, [
        el('span', { class: 'eyebrow', text: eyebrow }),
        el('h2', { class: 'h1', text: p.title }),
        el('div', { class: 'rule rule--yellow' }),
        p.pagesTotal
          ? el('div', { class: 'row row--wrap' }, [
              bar((100 * p.pagesDone) / p.pagesTotal, 'Project progress ' + p.pagesDone + ' of ' + p.pagesTotal + ' pages', true),
              el('span', { class: 'strong', text: p.pagesDone + ' of ' + p.pagesTotal + ' pages read' }),
            ])
          : null,
      ]),
    ];
    for (const node of [partsStrip(p, go), pageButtons(p, go)]) if (node) nodes.push(node);
    // The project's own downloads, always visible: the evaluation form first.
    if (m.resources.length) {
      nodes.push(el('ul', { class: 'res res--project' }, [el('li', { class: 'eyebrow eyebrow--maroon', text: 'For this project' })].concat(
        m.resources.map((r) => el('li', {}, [el('a', { class: 'strong', href: r.url, target: '_blank', rel: 'noopener', text: r.label })]))
      )));
    }
    const kit = kitItems(p, go);
    // Collapsed by default so the lesson starts higher up the page.
    nodes.push(el('details', { class: 'kit', 'data-key': 'kit' }, [el('summary', { class: 'eyebrow eyebrow--maroon', text: 'Project kit · forms, completion pages, requests' }), el('ul', { class: 'kit__list' }, kit)]));
    for (const n of nodes) mount.appendChild(n);
  }

  // The path overview page: progress, the next step with its downloads, and
  // every level as a card, above Base Camp's own level list.
  function renderOverview(mount, m, handlers) {
    mount.replaceChildren();
    const go = handlers.go;
    const nodes = [
      el('section', { class: 'band band--project' }, [
        el('span', { class: 'eyebrow', text: 'Path overview' }),
        el('h2', { class: 'h1', text: m.pathName || 'Your path' }),
        el('div', { class: 'rule rule--yellow' }),
        el('div', { class: 'row row--wrap' }, [
          bar(m.pct, 'Path progress ' + m.pct + ' percent', true),
          el('span', { class: 'strong', text: m.pct + '% of path' }),
        ]),
      ]),
    ];
    if (m.next) {
      nodes.push(el('section', { class: 'upnext' }, [
        el('div', { class: 'upnext__text' }, [
          el('span', { class: 'eyebrow eyebrow--maroon', text: 'Next step · ' + m.next.level + ' · ' + m.next.projectsDone + ' of ' + m.next.projectsTotal + ' projects done' }),
          el('h3', { class: 'h3', text: m.next.title }),
        ]),
        link('btn btn--primary', m.next.url, m.next.kind === 'project' ? 'Open project' : 'Open', go),
      ]));
      if (m.resources.length) {
        nodes.push(el('ul', { class: 'res res--project' }, [el('li', { class: 'eyebrow eyebrow--maroon', text: 'For this project' })].concat(
          m.resources.map((r) => el('li', {}, [el('a', { class: 'strong', href: r.url, target: '_blank', rel: 'noopener', text: r.label })]))
        )));
      }
    } else {
      nodes.push(el('p', { class: 'strong', text: 'Every step in this path is complete.' }));
    }
    nodes.push(el('ol', { class: 'parts' }, m.levels.map((l) =>
      el('li', { class: 'part' + (l.current ? ' part--here' : '') }, [
        el('span', { class: 'eyebrow', text: l.title }),
        l.url ? link('strong part__title', l.url, l.total ? l.done + ' of ' + l.total + ' projects' : 'Open', go) : el('span', { class: 'strong', text: l.done + ' of ' + l.total + ' projects' }),
        el('span', { class: 'caption', text: l.state + (l.current ? ' · you are here' : '') }),
      ])
    )));
    for (const n of nodes) mount.appendChild(n);
  }

  // Shown above Base Camp's own menu after "Show Base Camp's own menu".
  function renderRailStub(mount, handlers) {
    mount.replaceChildren();
    const back = el('button', { class: 'link', type: 'button', text: 'Use the companion menu' });
    back.addEventListener('click', handlers.onShowCompanion);
    mount.appendChild(el('nav', { class: 'rail rail--stub', 'aria-label': 'Companion menu switch' }, [back]));
  }

  root.BCCPathView = { renderRail, renderRailStub, renderTop, renderOverview };
})(self);
