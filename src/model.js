// Pure logic: turns Base Camp API responses into the model the home view draws.
// No DOM, no network, so it can be tested with Node (see test/model.test.js).
(function (root) {
  'use strict';

  const APP = 'https://apps.basecamp.toastmasters.org';

  // A level's first item ("Level 1: Mastering Fundamentals") is its intro and
  // checklist, and its last ("Level 1 Completion") is the approval request.
  // Neither is the "next project", although Base Camp reports them as incomplete.
  // "Electives" is the page where electives are chosen, not a project: it stays
  // incomplete even after the level is approved. "Path Information" is the
  // intro of older (legacy) paths.
  const isLevelIntro = (title) => /^(Level \d+:|Path Information$)/i.test(title || '');
  const isElectives = (title) => /^Electives$/i.test(title || '');
  // Projects a level needs before its completion request: Level 3 takes two
  // electives, Levels 4 and 5 one each, on top of the required project.
  const projectsNeeded = (levelTitle) => (/^Level 3\b/i.test(levelTitle || '') ? 3 : /^Level [45]\b/i.test(levelTitle || '') ? 2 : 0);
  const isCompletion = (title) => /\bCompletion$/i.test(title || '');

  function levelsFromOutline(outline) {
    const blocks = (outline && outline.course_blocks && outline.course_blocks.blocks) || {};
    const course = Object.values(blocks).find((b) => b.type === 'course');
    if (!course) return [];
    return (course.children || [])
      .map((id) => blocks[id])
      .filter(Boolean)
      .map((chapter) => ({
        id: chapter.id,
        title: chapter.display_name,
        complete: Boolean(chapter.complete),
        steps: (chapter.children || [])
          .map((id) => blocks[id])
          .filter(Boolean)
          .map((s) => ({
            id: s.id,
            title: s.display_name,
            complete: Boolean(s.complete),
            kind: isLevelIntro(s.display_name) ? 'intro' : isCompletion(s.display_name) ? 'completion' : isElectives(s.display_name) ? 'electives' : 'project',
          })),
      }));
  }

  // The next thing to do, level by level:
  //   1. skip a level Base Camp marks complete, or whose completion is approved;
  //   2. the first incomplete project;
  //   3. the electives page, if the level still needs electives chosen;
  //   4. the level's completion request.
  function nextStep(levels) {
    for (const level of levels) {
      const completion = level.steps.find((s) => s.kind === 'completion');
      if (level.complete || (completion && completion.complete)) continue;
      const projects = level.steps.filter((s) => s.kind === 'project');
      const done = projects.filter((s) => s.complete).length;
      const found = (step) => ({ level: level.title, levelId: level.id, step, projectsDone: done, projectsTotal: Math.max(projects.length, projectsNeeded(level.title)) });
      const todo = projects.find((s) => !s.complete);
      if (todo) return found(todo);
      const electives = level.steps.find((s) => s.kind === 'electives' && !s.complete);
      if (electives && projects.length < projectsNeeded(level.title)) return found(electives);
      if (completion) return found(completion);
    }
    return null;
  }

  // Base Camp's own links carry the level (chapter) before the project; without
  // it the project still opens but the breadcrumb loses its level.
  function stepUrl(courseId, levelId, stepId) {
    return APP + '/learning/course/' + courseId + '/' + (levelId ? levelId + '/' : '') + stepId;
  }

  function pathModel(enrollment, progress, outline) {
    const course = enrollment.course || {};
    const id = course.id || course.course_id;
    const levels = levelsFromOutline(outline);
    const next = nextStep(levels);
    const pct = Math.round(parseFloat((progress && progress.progress) || '0')) || 0;
    // The level the next step is in, for the "this level at a glance" list.
    const level = next ? levels.find((l) => l.id === next.levelId) : null;
    let reflect = null;
    for (const l of levels) {
      const hit = l.steps.find((st) => /^Reflect on Your Path/i.test(st.title));
      if (hit) reflect = stepUrl(id, l.id, hit.id);
    }
    return {
      levelSteps: level
        ? level.steps.map((st) => ({
            title: st.title,
            complete: st.complete,
            kind: st.kind,
            url: stepUrl(id, level.id, st.id),
            // On the electives page: have enough electives been chosen already?
            chosen: st.kind === 'electives' && level.steps.filter((x) => x.kind === 'project').length >= projectsNeeded(level.title),
          }))
        : [],
      reflectUrl: reflect,
      // Where the current level's own checklist lives (newer paths only).
      intro: level && level.steps.find((st) => st.kind === 'intro')
        ? { levelId: level.id, stepId: level.steps.find((st) => st.kind === 'intro').id }
        : null,
      checklist: null,
      resources: [], // the next project's downloads, filled in after the first draw
      id,
      name: course.name || 'Untitled path',
      status: enrollment.status || '',
      pct,
      next,
      nextUrl: next ? stepUrl(id, next.levelId, next.step.id) : APP + '/learning/course/' + id + '/home',
      overviewUrl: APP + '/learning/course/' + id + '/home',
    };
  }

  // Focus = the path the member pinned; else the furthest-along unfinished
  // path that has been started; else the first one.
  function pickFocus(paths, pinnedId) {
    if (!paths.length) return null;
    const pinned = paths.find((p) => p.id === pinnedId);
    if (pinned) return pinned;
    const started = paths.filter((p) => p.pct > 0 && p.pct < 100).sort((a, b) => b.pct - a.pct);
    return started[0] || paths[0];
  }

  function homeModel(paths, settings) {
    const focus = pickFocus(paths, settings && settings.focusPathId);
    const others = paths.filter((p) => p !== focus);
    return {
      focus,
      started: others.filter((p) => p.pct > 0 || /progress/i.test(p.status)),
      notStarted: others.filter((p) => !(p.pct > 0 || /progress/i.test(p.status))),
    };
  }

  // A project's downloads in the order members reach for them, with the
  // evaluation form named the way members name it.
  function resourceLinks(raw) {
    const rank = (label) => (/evaluation/i.test(label) ? 0 : /checklist/i.test(label) ? 1 : /^print\b/i.test(label) ? 2 : 3);
    const seen = new Set();
    return (Array.isArray(raw) ? raw : [])
      .filter((r) => r && r.label && r.url && !seen.has(r.url) && seen.add(r.url))
      .map((r) => ({
        label: /^Evaluation Resource$/i.test(r.label) ? 'Evaluation form' : /^print\b/i.test(r.label) ? 'Print the project' : r.label,
        url: r.url,
        rank: rank(r.label),
      }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ label, url }) => ({ label, url }));
  }

  // Base Camp's own level checklist, lined up with what Base Camp reports.
  // A "Complete the X project" item is matched to project X, so the list can
  // link to it and flag a project that is complete but not ticked.
  function checklistRows(path) {
    const list = path && path.checklist;
    if (!list || !Array.isArray(list.items) || !list.items.length) return null;
    const projects = (path.levelSteps || []).filter((s) => s.kind === 'project');
    const rows = list.items.map((it) => {
      // Exact form only: role items also mention project names ("...before Ice
      // Breaker", "...while completing the Evaluation and Feedback project").
      const m = /^Complete the (.+?) project\.?$/i.exec(it.label);
      const step = m ? projects.find((s) => s.title.toLowerCase() === m[1].trim().toLowerCase()) : null;
      const state = it.checked ? 'Ticked' : step && step.complete ? 'Done, not ticked' : 'To do';
      return { label: it.label, checked: Boolean(it.checked), url: step ? step.url : null, state };
    });
    return {
      rows,
      ticked: rows.filter((r) => r.checked).length,
      total: rows.length,
      url: path.intro && list.unitId ? unitUrl(path.id, path.intro.levelId, path.intro.stepId, list.unitId) : null,
      completion: (path.levelSteps || []).find((s) => s.kind === 'completion') || null,
    };
  }

  // Requests, role log and shortcuts for the home side column. Every input may
  // be null (endpoint missing or changed); the result is always usable.
  function extrasModel(raw, focus) {
    const D = APP + '/dashboard/';
    const req = (raw && raw.requests) || {};
    const results = Array.isArray(req.results) ? req.results : [];
    const latest = results[0] || null;
    const logs = raw && Array.isArray(raw.roleLogs) ? raw.roleLogs : null;
    const find = (list, re) => (Array.isArray(list) ? list : []).find((e) => e && e.course && re.test(e.course.name || ''));
    const mentor = find(raw && raw.completed, /Mentor Program/i) || find(raw && raw.suggested, /Mentor Program/i);
    const shortcuts = [
      { label: 'Evaluation forms', note: 'in Resources', url: D + 'resources' },
      { label: 'Speech log', note: 'in Achievements', url: D + 'achievements' },
      { label: 'Meeting roles log', note: logs ? logs.length + ' logged, in Profile' : 'in Profile', url: D + 'profile/about' },
    ];
    if (focus && focus.reflectUrl) shortcuts.push({ label: 'Reflect on Your Path', note: 'under Path Completion', url: focus.reflectUrl });
    if (mentor) {
      const mid = mentor.course.id || mentor.course.course_id;
      shortcuts.push({ label: 'Pathways Mentor Program', note: '', url: APP + '/learning/course/' + mid + '/home' });
    }
    return {
      requests: raw && raw.requests
        ? {
            pending: Number(req.pending_request_count) || 0,
            total: Number(req.count) || results.length,
            latest: latest ? { evaluation: /eval/i.test(latest.request_type || ''), status: latest.status || '', created: latest.created || '' } : null,
            url: D + 'requests',
          }
        : null,
      rolesLogged: logs ? logs.length : null,
      shortcuts,
    };
  }

  // ---- In-path view -------------------------------------------------------

  // /learning/course/{course}/{chapter}/{sequence}/{unit}; later parts optional.
  function parseLearningUrl(pathname) {
    let path = pathname;
    try { path = decodeURIComponent(pathname); } catch (err) { /* keep raw */ }
    const m = path.match(/^\/learning\/course\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?/);
    if (!m) return null;
    const ids = { courseId: m[1], chapterId: null, sequenceId: null, unitId: null };
    for (const seg of m.slice(2)) {
      if (!seg) continue;
      if (/type@chapter/.test(seg)) ids.chapterId = seg;
      else if (/type@sequential/.test(seg)) ids.sequenceId = seg;
      else if (/type@vertical/.test(seg)) ids.unitId = seg;
    }
    return ids;
  }

  function unitUrl(courseId, levelId, stepId, unitId) {
    return stepUrl(courseId, levelId, stepId) + '/' + unitId;
  }

  // A project's pages arrive as one flat list in which "Part N: ..." pages are
  // headings. Group each heading with the pages that follow it.
  function groupParts(units) {
    const parts = [];
    for (const u of units) {
      const m = /^Part (\d+):\s*(.*)$/i.exec(u.title || '');
      if (m) parts.push({ label: 'Part ' + m[1], title: m[2] || u.title, pages: [u] });
      else if (!parts.length) parts.push({ label: 'Start', title: 'Overview', pages: [u] });
      else parts[parts.length - 1].pages.push(u);
    }
    return parts;
  }

  const KIT = [
    [/^About Your Evaluation/i, 'About your evaluation'],
    [/^Complete Your Assignment/i, 'Complete Your Assignment'],
    [/^Complete Your Project/i, 'Complete Your Project'],
    [/^Before You Move On/i, 'Before You Move On'],
  ];

  function projectModel(outline, sequence, ids, extra) {
    const levels = levelsFromOutline(outline).map((level) => {
      const projects = level.steps.filter((s) => s.kind === 'project');
      const current = level.steps.some((s) => s.id === ids.sequenceId) || level.id === ids.chapterId;
      return {
        id: level.id,
        title: level.title,
        current,
        done: projects.filter((s) => s.complete).length,
        total: projects.length,
        steps: level.steps.map((s) => Object.assign({}, s, {
          current: s.id === ids.sequenceId,
          url: stepUrl(ids.courseId, level.id, s.id),
        })),
      };
    });
    const level = levels.find((l) => l.current) || null;
    const step = level ? level.steps.find((s) => s.current) : null;
    const projects = level ? level.steps.filter((s) => s.kind === 'project') : [];
    const items = (sequence && sequence.items) || [];
    const levelId = level ? level.id : ids.chapterId;
    const units = items.map((it, i) => ({
      id: it.id,
      n: i + 1,
      title: it.page_title || 'Page ' + (i + 1),
      complete: Boolean(it.complete),
      video: it.type === 'video',
      current: it.id === ids.unitId,
      url: unitUrl(ids.courseId, levelId, ids.sequenceId, it.id),
    }));
    const parts = groupParts(units).map((part) => ({
      label: part.label,
      title: part.title,
      pages: part.pages,
      current: part.pages.some((u) => u.current),
      done: part.pages.every((u) => u.complete),
      url: part.pages[0].url,
    }));
    const page = units.find((u) => u.current) || null;
    const part = parts.find((p) => p.current) || null;
    const kit = [];
    for (const [re, label] of KIT) {
      const u = units.find((x) => re.test(x.title));
      if (u) kit.push({ label, note: 'Page ' + u.n + (u.complete ? ' · done' : ''), url: u.url, internal: true });
    }
    return {
      resources: resourceLinks(extra && extra.resources),
      pathName: (extra && extra.pathName) || '',
      pct: Math.round(parseFloat((extra && extra.progress && extra.progress.progress) || '0')) || 0,
      overviewUrl: APP + '/learning/course/' + ids.courseId + '/home',
      levels,
      level,
      project: step ? {
        title: (sequence && sequence.display_name) || step.title,
        kind: step.kind,
        index: step.kind === 'project' ? projects.findIndex((s) => s.id === step.id) + 1 : 0,
        total: projects.length,
        pagesDone: units.filter((u) => u.complete).length,
        pagesTotal: units.length,
        parts,
        part,
        page,
        kit,
      } : null,
    };
  }

  // The path overview page: every level at a glance, plus the next step.
  function overviewModel(outline, ids, extra) {
    const raw = levelsFromOutline(outline);
    const next = nextStep(raw);
    const levels = raw.map((level) => {
      const projects = level.steps.filter((s) => s.kind === 'project');
      const completion = level.steps.find((s) => s.kind === 'completion');
      const approved = level.complete || Boolean(completion && completion.complete);
      const done = projects.filter((s) => s.complete).length;
      const current = Boolean(next && next.levelId === level.id);
      const target = current ? next.step : level.steps.find((s) => !s.complete) || level.steps[0];
      return {
        id: level.id,
        title: level.title,
        current,
        approved,
        done,
        total: Math.max(projects.length, projectsNeeded(level.title)),
        state: approved ? 'Approved' : current || done > 0 ? 'In progress' : 'Not started',
        url: target ? stepUrl(ids.courseId, level.id, target.id) : null,
        steps: level.steps.map((s) => Object.assign({}, s, {
          current: false,
          next: Boolean(next && next.step.id === s.id),
          url: stepUrl(ids.courseId, level.id, s.id),
        })),
      };
    });
    return {
      isOverview: true,
      resources: resourceLinks(extra && extra.resources),
      pathName: (extra && extra.pathName) || '',
      pct: Math.round(parseFloat((extra && extra.progress && extra.progress.progress) || '0')) || 0,
      overviewUrl: APP + '/learning/course/' + ids.courseId + '/home',
      levels,
      level: levels.find((l) => l.current) || null,
      project: null,
      next: next
        ? {
            level: next.level,
            title: next.step.title,
            kind: next.step.kind,
            stepId: next.step.id,
            url: stepUrl(ids.courseId, next.levelId, next.step.id),
            projectsDone: next.projectsDone,
            projectsTotal: next.projectsTotal,
          }
        : null,
    };
  }

  const api = { overviewModel, resourceLinks, checklistRows, extrasModel, parseLearningUrl, unitUrl, groupParts, projectModel, levelsFromOutline, nextStep, pathModel, pickFocus, homeModel, stepUrl, isLevelIntro, isCompletion };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BCCModel = api;
})(typeof self !== 'undefined' ? self : globalThis);
