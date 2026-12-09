// Read-only access to Base Camp's own JSON endpoints, using the member's
// existing session. GET only: this file must never POST, PUT, PATCH or DELETE.
// Endpoints are undocumented and may change; every caller must cope with null.
(function (root) {
  'use strict';

  const LMS = 'https://basecamp.toastmasters.org';

  async function get(path) {
    try {
      const res = await fetch(LMS + path, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      return null;
    }
  }

  const enc = encodeURIComponent;

  function lessonHtml(unitId) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'bcc-lesson-html', unitId }, (reply) => {
          resolve(chrome.runtime.lastError || !reply ? null : reply.html);
        });
      } catch (err) {
        resolve(null);
      }
    });
  }

  // The member's own level checklist: the tick-boxes on the "Checklist and
  // Completion" page of a level's intro. Read from the page's HTML, parsed
  // inertly (DOMParser runs no scripts). Returns null when there is none.
  async function checklist(introSequenceId) {
    const seq = await get('/api/courseware/sequence/' + enc(introSequenceId));
    const unit = seq && (seq.items || []).find((it) => /checklist/i.test(it.page_title || ''));
    if (!unit) return null;
    const html = await lessonHtml(unit.id);
    if (!html) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const block = doc.querySelector('[data-block-type="checklist_xblock"]');
    if (!block) return null;
    const items = [...block.querySelectorAll('input[type="checkbox"]')]
      .map((box) => ({
        label: ((box.closest('label') || box.parentElement).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
        checked: box.hasAttribute('checked'),
      }))
      .filter((it) => it.label);
    return items.length ? { unitId: unit.id, items } : null;
  }

  // A project's own downloads (evaluation form, project checklist, printable
  // project, speech profile): the links on the project's first page. Only
  // links to Base Camp's own asset viewer are kept.
  const ASSET = /^\/api\/asset_management\/assets\/[\w-]+\/view\/?$/;
  async function projectResources(sequenceId) {
    const seq = await get('/api/courseware/sequence/' + enc(sequenceId));
    const first = seq && (seq.items || [])[0];
    if (!first) return [];
    const html = await lessonHtml(first.id);
    if (!html) return [];
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(a.getAttribute('href'), LMS); } catch (err) { continue; }
      if (url.origin !== LMS || !ASSET.test(url.pathname)) continue;
      const label = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (label) out.push({ label, url: url.origin + url.pathname });
    }
    return out;
  }

  root.BCCApi = {
    activePaths: () => get('/active_enrolled_courses'),
    progress: (courseId) => get('/api/ti/courses/' + enc(courseId) + '/progress/'),
    outline: (courseId) => get('/api/course_home/outline/' + enc(courseId)),
    requests: () => get('/api/evaluation_forms/requests/?page=1'),
    roleLogs: () => get('/api/ti/profile/meeting/logs/'),
    completedPaths: () => get('/completed_enrolled_courses'),
    suggestedPaths: () => get('/suggested_courses'),
    checklist,
    projectResources,
    metadata: (courseId) => get('/api/course_home/course_metadata/' + enc(courseId)),
    sequence: (sequenceId) => get('/api/courseware/sequence/' + enc(sequenceId)),
  };
})(self);
