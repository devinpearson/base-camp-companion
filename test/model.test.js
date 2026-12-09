// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/model.js');

// Shaped like /api/course_home/outline/{course}; titles from a real Level 1.
function outline(level1Complete) {
  const titles = [
    'Level 1: Mastering Fundamentals',
    'Ice Breaker',
    'Writing a Speech with Purpose',
    'Introduction to Vocal Variety and Body Language',
    'Evaluation and Feedback',
    'Level 1 Completion',
  ];
  const blocks = { course: { id: 'course', type: 'course', children: ['l1', 'l2'] } };
  blocks.l1 = { id: 'l1', type: 'chapter', display_name: 'Level 1', children: titles.map((_, i) => 's' + i) };
  titles.forEach((t, i) => {
    blocks['s' + i] = { id: 's' + i, type: 'sequential', display_name: t, complete: level1Complete[i] };
  });
  blocks.l2 = { id: 'l2', type: 'chapter', display_name: 'Level 2', children: ['t0', 't1'] };
  blocks.t0 = { id: 't0', type: 'sequential', display_name: 'Level 2: Learning Your Style', complete: false };
  blocks.t1 = { id: 't1', type: 'sequential', display_name: 'Understanding Your Leadership Style', complete: false };
  return { course_blocks: { blocks } };
}

test('next step skips the level intro even though it is incomplete', () => {
  const next = M.nextStep(M.levelsFromOutline(outline([false, true, true, false, false, false])));
  assert.equal(next.step.title, 'Introduction to Vocal Variety and Body Language');
  assert.equal(next.level, 'Level 1');
  assert.equal(next.projectsDone, 2);
  assert.equal(next.projectsTotal, 4);
  assert.equal(next.levelId, 'l1');
  assert.match(M.stepUrl('c1', next.levelId, next.step.id), /\/learning\/course\/c1\/l1\/s3$/);
});

test('when every project is done, the next step is the level completion', () => {
  const next = M.nextStep(M.levelsFromOutline(outline([false, true, true, true, true, false])));
  assert.equal(next.step.title, 'Level 1 Completion');
});

test('a completed level moves on to the next level', () => {
  const next = M.nextStep(M.levelsFromOutline(outline([true, true, true, true, true, true])));
  assert.equal(next.step.title, 'Understanding Your Leadership Style');
  assert.equal(next.level, 'Level 2');
});

test('a missing outline gives a usable path with no next step', () => {
  const p = M.pathModel({ course: { id: 'c1', name: 'Path' }, status: 'registered' }, null, null);
  assert.equal(p.next, null);
  assert.equal(p.pct, 0);
  assert.match(p.nextUrl, /\/learning\/course\/c1\/home$/);
});

test('focus is the pinned path, else the furthest-along started path', () => {
  const paths = [
    { id: 'a', pct: 8, status: 'in progress' },
    { id: 'b', pct: 68, status: 'in progress' },
    { id: 'c', pct: 0, status: 'registered' },
  ];
  assert.equal(M.pickFocus(paths, null).id, 'b');
  assert.equal(M.pickFocus(paths, 'a').id, 'a');
  assert.equal(M.pickFocus(paths, 'gone').id, 'b');
  const home = M.homeModel(paths, { focusPathId: null });
  assert.deepEqual(home.started.map((p) => p.id), ['a']);
  assert.deepEqual(home.notStarted.map((p) => p.id), ['c']);
});

test('learning URLs are parsed whatever segments are present', () => {
  const c = 'course-v1:TI+8704+x', ch = 'block-v1:TI+8704+x+type@chapter+block@aa', sq = 'block-v1:TI+8704+x+type@sequential+block@bb', un = 'block-v1:TI+8704+x+type@vertical+block@cc';
  assert.deepEqual(M.parseLearningUrl('/learning/course/' + c + '/' + ch + '/' + sq + '/' + un), { courseId: c, chapterId: ch, sequenceId: sq, unitId: un });
  assert.deepEqual(M.parseLearningUrl('/learning/course/' + c + '/home'), { courseId: c, chapterId: null, sequenceId: null, unitId: null });
  assert.equal(M.parseLearningUrl('/dashboard'), null);
});

test('fifteen flat pages group into an overview and five parts', () => {
  const titles = ['Introduction to Vocal Variety and Body Language', 'Part 1: Get Started', 'Introduction and Assignment', 'Learning in Introduction to Vocal Variety and Body Language', 'Part 2: Vocal Variety', 'Introduction to Vocal Variety', 'Part 3: Body Language', 'Introduction to Body Language', 'Part 4: Plan Your Presentation', 'About Your Evaluation', 'Review and Apply', 'Complete Your Assignment', 'Part 5: Reflect on Your Learning', 'Complete Your Project', 'Before You Move On'];
  const parts = M.groupParts(titles.map((title, i) => ({ id: 'u' + i, title })));
  assert.deepEqual(parts.map((p) => p.label), ['Start', 'Part 1', 'Part 2', 'Part 3', 'Part 4', 'Part 5']);
  assert.deepEqual(parts.map((p) => p.pages.length), [1, 3, 2, 2, 4, 3]);
  assert.equal(parts[4].title, 'Plan Your Presentation');
});

test('project model marks the current level, project, part and page', () => {
  const o = outline([false, true, true, false, false, false]);
  const sequence = { display_name: 'Introduction to Vocal Variety and Body Language', items: [
    { id: 'u0', page_title: 'Introduction', complete: true, type: 'other' },
    { id: 'u1', page_title: 'Part 1: Get Started', complete: false, type: 'other' },
    { id: 'u2', page_title: 'Complete Your Project', complete: false, type: 'other' },
  ] };
  const m = M.projectModel(o, sequence, { courseId: 'c1', chapterId: 'l1', sequenceId: 's3', unitId: 'u2' }, { pathName: 'P', progress: { progress: '7.69' } });
  assert.equal(m.level.title, 'Level 1');
  assert.equal(m.project.index, 3);
  assert.equal(m.project.total, 4);
  assert.equal(m.project.pagesDone, 1);
  assert.equal(m.project.part.label, 'Part 1');
  assert.equal(m.project.page.n, 3);
  assert.equal(m.project.kit[0].label, 'Complete Your Project');
  assert.match(m.project.page.url, /\/learning\/course\/c1\/l1\/s3\/u2$/);
  assert.equal(m.pct, 8);
});

test('a project model survives a missing sequence', () => {
  const m = M.projectModel(outline([false, true, true, false, false, false]), null, { courseId: 'c1', chapterId: 'l1', sequenceId: 's3', unitId: null }, null);
  assert.equal(m.project.pagesTotal, 0);
  assert.deepEqual(m.project.parts, []);
});

test('path model carries the current level steps and the Reflect link', () => {
  const p = M.pathModel({ course: { id: 'c1', name: 'Path' }, status: 'in progress' }, { progress: '7.69' }, outline([false, true, true, false, false, false]));
  assert.equal(p.levelSteps.length, 6);
  assert.equal(p.levelSteps[1].complete, true);
  assert.match(p.levelSteps[3].url, /\/c1\/l1\/s3$/);
  assert.equal(p.reflectUrl, null);
});

test('extras model counts pending requests and builds shortcuts', () => {
  const x = M.extrasModel({
    requests: { count: 1, pending_request_count: 0, results: [{ request_type: 'evaluation_request', status: 'Submitted', created: '2025-11-11T10:00:00Z' }] },
    roleLogs: [],
    completed: [{ course: { id: 'm1', name: 'Pathways Mentor Program' } }],
    suggested: [],
  }, { reflectUrl: 'https://x/reflect' });
  assert.equal(x.requests.pending, 0);
  assert.equal(x.requests.latest.evaluation, true);
  assert.deepEqual(x.shortcuts.map((s) => s.label), ['Evaluation forms', 'Speech log', 'Meeting roles log', 'Reflect on Your Path', 'Pathways Mentor Program']);
  assert.match(x.shortcuts[2].note, /^0 logged/);
});

test('extras model survives every endpoint failing', () => {
  const x = M.extrasModel(null, null);
  assert.equal(x.requests, null);
  assert.equal(x.shortcuts.length, 3);
});

// A legacy path as Base Camp really reports it: Level 3 approved, yet its
// "Electives" page still incomplete; Level 4 has one chosen elective to do.
function legacy(l4) {
  const blocks = { course: { id: 'course', type: 'course', children: ['l3', 'l4'] } };
  const add = (lid, title, complete, steps) => {
    blocks[lid] = { id: lid, type: 'chapter', display_name: title, complete, children: steps.map((_, i) => lid + i) };
    steps.forEach((st, i) => { blocks[lid + i] = { id: lid + i, type: 'sequential', display_name: st[0], complete: st[1] }; });
  };
  add('l3', 'Level 3', true, [['Reaching Consensus (Legacy)', true], ['Electives', false], ['Using Presentation Software (Legacy)', true], ['Connect with Storytelling (Legacy)', true], ['Level 3 Completion', true]]);
  add('l4', 'Level 4', false, l4);
  return { course_blocks: { blocks } };
}

test('an approved level is skipped even though its Electives page is incomplete', () => {
  const next = M.nextStep(M.levelsFromOutline(legacy([['Improvement Through Positive Coaching (Legacy)', true], ['Electives', false], ['Write a Compelling Blog (Legacy)', false], ['Level 4 Completion', false]])));
  assert.equal(next.level, 'Level 4');
  assert.equal(next.step.title, 'Write a Compelling Blog (Legacy)');
  assert.equal(next.projectsDone, 1);
  assert.equal(next.projectsTotal, 2);
});

test('with no elective chosen yet, the next step is the Electives page', () => {
  const next = M.nextStep(M.levelsFromOutline(legacy([['Improvement Through Positive Coaching (Legacy)', true], ['Electives', false], ['Level 4 Completion', false]])));
  assert.equal(next.step.title, 'Electives');
  assert.equal(next.projectsTotal, 2);
});

test('once the electives are done, the next step is the completion request', () => {
  const next = M.nextStep(M.levelsFromOutline(legacy([['Improvement Through Positive Coaching (Legacy)', true], ['Electives', false], ['Write a Compelling Blog (Legacy)', true], ['Level 4 Completion', false]])));
  assert.equal(next.step.title, 'Level 4 Completion');
});

test('the electives row knows when enough electives are already chosen', () => {
  const o = legacy([['Improvement Through Positive Coaching (Legacy)', true], ['Electives', false], ['Write a Compelling Blog (Legacy)', false], ['Level 4 Completion', false]]);
  const p = M.pathModel({ course: { id: 'c1', name: 'P' }, status: 'in progress' }, { progress: '68.18' }, o);
  assert.equal(p.levelSteps.find((s) => s.kind === 'electives').chosen, true);
  assert.equal(p.pct, 68);
});

test('checklist rows match projects, flag done-but-unticked, and keep role items', () => {
  const p = M.pathModel({ course: { id: 'c1', name: 'P' }, status: 'in progress' }, { progress: '7.69' }, outline([false, true, true, false, false, false]));
  assert.deepEqual(p.intro, { levelId: 'l1', stepId: 's0' });
  assert.equal(M.checklistRows(p), null);
  p.checklist = { unitId: 'u9', items: [
    { label: 'Participate as a Table Topics Speaker (before Ice Breaker)', checked: true },
    { label: 'Complete the Ice Breaker project', checked: true },
    { label: 'Complete the Writing a Speech with Purpose project', checked: false },
    { label: 'Complete the Evaluation and Feedback project', checked: false },
    { label: 'Serve as an Evaluator while completing the Evaluation and Feedback project', checked: false },
  ] };
  const list = M.checklistRows(p);
  assert.equal(list.ticked, 2);
  assert.equal(list.total, 5);
  assert.deepEqual(list.rows.map((r) => r.state), ['Ticked', 'Ticked', 'Done, not ticked', 'To do', 'To do']);
  assert.equal(list.rows[0].url, null);
  assert.match(list.rows[1].url, /\/c1\/l1\/s1$/);
  assert.match(list.url, /\/c1\/l1\/s0\/u9$/);
  assert.equal(list.completion.title, 'Level 1 Completion');
});

test('project downloads are ordered, renamed and de-duplicated', () => {
  const U = 'https://basecamp.toastmasters.org/api/asset_management/assets/';
  const links = M.resourceLinks([
    { label: 'Project Checklist', url: U + 'a/view' },
    { label: 'Evaluation Resource', url: U + 'b/view' },
    { label: 'Print the Introduction to Vocal Variety and Body Language Project', url: U + 'c/view' },
    { label: 'Speech Profile', url: U + 'd/view' },
    { label: 'Evaluation Resource', url: U + 'b/view' },
  ]);
  assert.deepEqual(links.map((l) => l.label), ['Evaluation form', 'Project Checklist', 'Print the project', 'Speech Profile']);
  assert.deepEqual(M.resourceLinks(null), []);
  const m = M.projectModel(outline([false, true, true, false, false, false]), null, { courseId: 'c1', chapterId: 'l1', sequenceId: 's3', unitId: null }, { resources: [{ label: 'Evaluation Resource', url: U + 'b/view' }] });
  assert.equal(m.resources[0].label, 'Evaluation form');
});

test('overview model summarises every level and points at the next step', () => {
  const o = legacy([['Improvement Through Positive Coaching (Legacy)', true], ['Electives', false], ['Write a Compelling Blog (Legacy)', false], ['Level 4 Completion', false]]);
  const m = M.overviewModel(o, { courseId: 'c1', chapterId: null, sequenceId: null, unitId: null }, { pathName: 'Effective Coaching', progress: { progress: '68.18' } });
  assert.equal(m.isOverview, true);
  assert.deepEqual(m.levels.map((l) => l.state), ['Approved', 'In progress']);
  assert.deepEqual(m.levels.map((l) => l.done + '/' + l.total), ['3/3', '1/2']);
  assert.equal(m.level.title, 'Level 4');
  assert.equal(m.next.title, 'Write a Compelling Blog (Legacy)');
  assert.match(m.next.url, /\/c1\/l4\/l42$/);
  assert.equal(m.level.steps.find((s) => s.next).title, 'Write a Compelling Blog (Legacy)');
  assert.equal(m.pct, 68);
});
