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

  function stepNote(s, pagesNote, idle) {
    return s.current
      ? 'You are here' + (pagesNote ? ' · ' + pagesNote : '')
      : s.next && !s.complete ? 'Next step'
      : s.complete ? 'Done' : idle;
  }

  // A project: the only kind of step that gets a progress circle.
  function stepItem(s, go, pagesNote) {
    return el('li', { class: 'step' + (s.current ? ' step--here' : '') }, [
      mark(s.complete, s.current),
      el('div', { class: 'step__text' }, [
        link('step__title', s.url, s.title, go, s.current ? { 'aria-current': 'step' } : null),
        el('span', { class: 'caption', text: stepNote(s, pagesNote, 'To do') }),
      ]),
    ]);
  }

  // The electives chooser sits among the projects but is not one: no circle.
  function chooserItem(s, go) {
    return el('li', { class: 'step step--plain' + (s.current ? ' step--here' : '') }, [
      el('div', { class: 'step__text' }, [
        link('step__title', s.url, s.title, go, s.current ? { 'aria-current': 'step' } : null),
        el('span', { class: 'caption', text: s.current ? 'You are here' : s.next && !s.complete ? 'Next step · choose your electives' : 'Where electives are chosen' }),
      ]),
    ]);
  }

  // One level, drawn as what it is: the level's own page as the heading, its
  // projects as the list, and the completion request as a closing step.
  // `heading` is false inside a collapsed level, whose summary already names it.
  function levelNodes(level, go, pagesNote, heading) {
    const intro = level.steps.find((s) => s.kind === 'intro');
    const finish = level.steps.filter((s) => s.kind === 'completion');
    const body = level.steps.filter((s) => s !== intro && s.kind !== 'completion');
    const count = level.total ? level.done + ' of ' + level.total : '';
    const nodes = [];
    if (intro) {
      nodes.push(el('div', { class: 'lvl' + (intro.current ? ' lvl--here' : '') }, [
        heading ? link('lvl__title', intro.url, intro.title, go, intro.current ? { 'aria-current': 'step' } : null) : null,
        heading
          ? el('span', { class: 'caption', text: intro.current ? 'You are here · level requirements and checklist' : 'Level requirements and checklist' })
          : link('caption lvl__link', intro.url, intro.current ? 'Level requirements and checklist · you are here' : 'Level requirements and checklist', go, intro.current ? { 'aria-current': 'step' } : null),
      ]));
    } else if (heading) {
      nodes.push(el('div', { class: 'lvl' }, [el('span', { class: 'lvl__title', text: level.title })]));
    }
    if (body.length) {
      if (heading) nodes.push(el('span', { class: 'eyebrow eyebrow--maroon', text: 'Projects' + (count ? ' · ' + count + ' done' : '') }));
      nodes.push(el('ol', { class: 'steps', 'aria-label': 'Projects' }, body.map((s) => (s.kind === 'electives' ? chooserItem(s, go) : stepItem(s, go, pagesNote)))));
    }
    for (const s of finish) {
      const idle = level.total > 1 ? 'Ask for approval once all ' + level.total + ' projects are done' : 'Ask for approval when the level is done';
      nodes.push(el('div', { class: 'finish' + (s.current ? ' finish--here' : '') }, [
        el('span', { class: 'eyebrow eyebrow--maroon', text: 'To finish the level' }),
        el('div', { class: 'finish__row' }, [
          el('span', { class: 'mark mark--finish' + (s.complete ? ' mark--done' : '') + (s.current ? ' mark--here' : ''), 'aria-hidden': 'true', text: s.complete ? '✓' : '' }),
          el('div', { class: 'step__text' }, [
            link('step__title', s.url, s.title, go, s.current ? { 'aria-current': 'step' } : null),
            el('span', { class: 'caption', text: s.complete ? 'Approved' : stepNote(s, '', idle) }),
          ]),
        ]),
      ]));
    }
    return nodes;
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
      for (const node of levelNodes(m.level, go, pagesNote, true)) nodes.push(node);
    }
    const others = m.levels.filter((l) => l !== m.level);
    if (others.length) {
      const levels = others.map((l) =>
        el('details', { class: 'level', 'data-key': 'level-' + l.id }, [
          el('summary', { text: l.title + (l.total ? ' · ' + l.done + ' of ' + l.total : '') }),
        ].concat(levelNodes(l, go, '', false)))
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

  // Simple view: the project's parts as stops on a line, always visible, so
  // "where am I in this project" does not need the menu opened.
  function partsTrack(p, go) {
    if (p.parts.length < 2) return null;
    const here = p.parts.findIndex((x) => x.current);
    const stops = p.parts.map((part, i) => {
      const inPart = part.current && part.pages.length > 1 && p.page ? part.pages.indexOf(p.page) + 1 : 0;
      const note = part.current ? 'You are here' + (inPart ? ' · page ' + inPart + ' of ' + part.pages.length : '') : part.done ? 'Done' : '';
      const cls = 'stop' + (part.current ? ' stop--here' : part.done ? ' stop--done' : '') + (here >= 0 && i <= here ? ' stop--in' : '') + (here >= 0 && i < here ? ' stop--out' : '');
      const a = link('stop__link', part.url, '', go, part.current ? { 'aria-current': 'step' } : null);
      a.append(
        el('span', { class: 'stop__dot', 'aria-hidden': 'true', text: part.done && !part.current ? '✓' : '' }),
        el('span', { class: 'stop__label', text: part.label }),
        el('span', { class: 'stop__title', text: part.title }),
        note ? el('span', { class: 'stop__note', text: note }) : ''
      );
      return el('li', { class: cls }, [a]);
    });
    return el('nav', { class: 'track', 'aria-label': 'Parts of this project' }, [el('ol', { class: 'track__stops' }, stops)]);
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
    const track = partsTrack(p, go);
    if (track) mount.appendChild(track);
    const menu = [pageButtons(p, go)];
    const others = m.resources.filter((r) => r !== form);
    if (others.length) {
      menu.push(el('ul', { class: 'res res--project' }, [el('li', { class: 'eyebrow eyebrow--maroon', text: 'Downloads' })].concat(
        others.map((r) => el('li', {}, [el('a', { class: 'strong', href: r.url, target: '_blank', rel: 'noopener', text: r.label })]))
      )));
    }
    menu.push(el('ul', { class: 'kit__list' }, kitItems(p, go)));
    mount.appendChild(el('details', { class: 'kit kit--menu', 'data-key': 'project-menu' }, [
      el('summary', { class: 'eyebrow eyebrow--maroon', text: 'Project menu · ' + (track ? '' : 'parts, ') + 'pages, downloads, completion pages' }),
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
