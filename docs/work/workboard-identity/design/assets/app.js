// Workboard design study. One in-memory state object, rendered to #app.
// Layout: state, helpers, views, updates, menus, search, events.

const state = {
  page: 'project',          // 'project' | 'projects'
  project: 'feed',          // current, or last visited, project
  view: 'list',             // shared by all projects
  theme: 'system',
  filter: { priority: [], who: [] },
  reply: null,              // issue number with an open reply field
  adding: false,            // the new project form is open
  addName: '',
  renaming: null,           // project id
};
const replies = {};         // unsent reply text, by issue key

const $ = (s, el = document) => el.querySelector(s);
const root = document.documentElement;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const project = (id = state.project) => PROJECTS.find(p => p.id === id);
const find = (n, p = project()) => p.issues.find(i => i.n === n);
const key = (i, p = project()) => `${p.key}-${i.n}`;
const plural = n => `${n} ${n === 1 ? 'issue' : 'issues'}`;
const face = who => who
  ? `<img class="face" src="assets/people/${who}.webp" alt="${esc(PEOPLE[who])}">`
  : '<span class="face none" role="img" aria-label="Unassigned"></span>';
const filtering = () => state.filter.priority.length + state.filter.who.length > 0;
const matches = i => (!state.filter.priority.length || state.filter.priority.includes(i.priority))
  && (!state.filter.who.length || state.filter.who.includes(i.who));
const drafting = (p = project()) => !!p.draft?.open;
// While the editor is open it is the one active item, so the selection rests as a flat row.
const isOpen = (i, p = project()) => p.sel === i.n && !drafting(p);

/* ---------- Views ---------- */

const vt = name => `data-vt style="--vt:${name}"`;

const row = (i, p) => `<li class="line" ${vt(`i-${p.id}-${i.n}`)}>
  <button class="row" data-do="open" data-n="${i.n}" data-k="issue-${i.n}" aria-expanded="false">
    ${statusIcon[i.status]}<span class="vh">${STATUS[i.status]}</span>
    <span class="num">${key(i, p)}</span><span class="tt">${esc(i.title)}</span>
    ${bars(i.priority)}<span class="vh">${PRIORITY[i.priority]}</span>${face(i.who)}
  </button></li>`;

const card = (i, p) => `<li ${vt(`i-${p.id}-${i.n}`)}>
  <button class="card" data-do="open" data-n="${i.n}" data-k="issue-${i.n}" aria-expanded="false">
    <span class="a"><span class="num">${key(i, p)}</span>${bars(i.priority)}<span class="vh">${PRIORITY[i.priority]}</span></span>
    <span class="tt">${esc(i.title)}</span>
    <span class="c"><span class="lab">${i.label ? icon.tag + esc(i.label) : ''}</span>${face(i.who)}</span>
  </button></li>`;

const priorityPick = (v, attrs, chevron = '') => `<button class="pick ${v ? '' : 'unset'}" aria-haspopup="menu" ${attrs}>
  <span class="${v === 3 ? 'hot' : ''}">${icon.chevrons}</span><span>${v ? PRIORITY[v] : 'Priority'}</span>${chevron}</button>`;
const whoPick = (v, attrs, chevron = '') => `<button class="pick who ${v ? '' : 'unset'}" aria-haspopup="menu" ${attrs}>
  ${v ? face(v).replace(/alt="[^"]*"/, 'alt=""') + `<b>${esc(PEOPLE[v])}</b>` : icon.person + '<span>Assign</span>'}${chevron}</button>`;

function sheet(i, p, board) {
  const at = f => `data-menu="${f}" data-n="${i.n}" data-k="${f}-${i.n}"`;
  const replying = state.reply === i.n;
  const canTalk = !board;
  const say = c => `<div class="say">${face(c.who).replace(/alt="[^"]*"/, 'alt=""')}<p><b>${esc(PEOPLE[c.who])}</b>${esc(c.text)}</p>`;
  const composer = `<div class="say">${face('you').replace(/alt="[^"]*"/, 'alt=""')}<form data-form="reply" data-n="${i.n}">
    <textarea rows="1" data-k="reply" aria-label="${i.comments.length ? 'Reply' : 'Add a comment'}" placeholder="${i.comments.length ? 'Reply…' : 'Add a comment…'}">${esc(replies[key(i, p)] || '')}</textarea>
    <button class="quiet">Send</button></form></div>`;
  const talk = i.comments.map((c, x) => say(c) + (canTalk && x === i.comments.length - 1 && !replying
    ? `<button class="ic" data-do="reply" data-n="${i.n}" data-k="reply-btn" aria-label="Reply">${icon.reply}</button>` : '') + '</div>').join('')
    + (canTalk && (replying || !i.comments.length) ? composer : '');
  return `<li class="open" ${vt(`i-${p.id}-${i.n}`)}><article class="sheet issue" aria-labelledby="t-${i.n}">
    <div class="head"><span class="num">${key(i, p)}</span>
      ${board ? bars(i.priority) : `<button class="pick" aria-haspopup="menu" ${at('status')}>${statusIcon[i.status]}<span>${STATUS[i.status]}</span></button><span style="flex:1"></span>`}
      <span class="acts" style="${board ? '' : 'display:contents'}">
      <button class="ic" aria-haspopup="menu" aria-label="More actions for ${key(i, p)}" ${at('more')}>${icon.dots}</button>
      <button class="ic" data-do="close" data-k="close-${i.n}" aria-label="Close ${key(i, p)}" aria-expanded="true">${icon.up}</button></span>
    </div>
    <h2 class="title" id="t-${i.n}">${esc(i.title)}</h2>
    ${i.desc ? `<p class="desc">${esc(i.desc)}</p>` : ''}
    <div class="meta">${whoPick(i.who, at('who'))}${priorityPick(i.priority, at('priority'))}
      <button class="pick ${i.label ? '' : 'unset'}" aria-haspopup="menu" ${at('label')}>${icon.tag}<span>${esc(i.label || 'Label')}</span></button></div>
    ${talk ? `<div class="talk">${talk}</div>` : ''}
  </article></li>`;
}

function editor(p) {
  const d = p.draft, at = f => `data-menu="${f}" data-n="draft" data-k="d-${f}" type="button"`;
  return `<li class="open new" ${vt('editor')}><form class="sheet editor" data-form="issue" aria-label="New issue" novalidate>
    <div class="kind">New issue<button type="button" class="ic" data-do="park" data-k="park" aria-label="Close and keep draft" title="Close and keep draft">${icon.close}</button></div>
    <textarea class="title" rows="1" data-k="d-title" data-draft="title" aria-label="Title" placeholder="Issue title" enterkeyhint="done" ${d.err ? 'aria-invalid="true" aria-describedby="d-err"' : ''}>${esc(d.title)}</textarea>
    <p class="err" id="d-err" role="alert">${d.err ? 'Give the issue a title first.' : ''}</p>
    <textarea class="desc" rows="1" data-k="d-desc" data-draft="desc" aria-label="Description" placeholder="Add a description…">${esc(d.desc)}</textarea>
    <div class="foot"><div class="meta">
      <button class="pick" aria-haspopup="menu" ${at('status')}>${statusIcon[d.status]}<span>${STATUS[d.status]}</span>${icon.down}</button>
      ${priorityPick(d.priority, at('priority'), icon.down)}${whoPick(d.who, at('who'), icon.down)}</div>
      <div class="end"><button type="button" class="quiet" data-do="discard">Cancel</button><button class="go">Create issue ${icon.enter}</button></div></div>
  </form></li>`;
}

function projectPage() {
  const p = project(), board = state.view === 'board', shown = p.issues.filter(matches);
  const seg = (v, label) => `<button data-do="view" data-v="${v}" data-k="view-${v}" aria-pressed="${state.view === v}" ${state.view === v ? vt('seg-on') : ''}>${icon[v]}${label}</button>`;
  const bar = `<div class="bar"><h1>${icon[p.icon]}<span>${esc(p.name)}</span></h1>
    <div class="seg" role="group" aria-label="View">${seg('list', 'List')}${seg('board', 'Board')}</div>
    ${p.issues.length ? `<button class="tool ${filtering() ? 'on' : ''}" data-menu="filter" data-k="filter" aria-haspopup="menu" aria-label="Filter${filtering() ? ', on' : ''}">${icon.filter}</button>` : ''}
    ${drafting(p) ? '' : `<button class="go" data-do="new" data-k="new">${icon.plus}New issue</button>`}</div>`;
  const note = filtering() && p.issues.length
    ? `<p class="note"><span>Showing ${shown.length} of ${plural(p.issues.length)}</span><button class="link" data-do="unfilter" data-k="unfilter">Clear filter</button></p>` : '';
  let body;
  if (board) {
    body = `<div class="board">${Object.entries(STATUS).map(([s, label]) => {
      const own = shown.filter(i => i.status === s);
      return `<section class="col" data-col="${s}" aria-label="${label}"><header>${statusIcon[s]}<h2>${label}</h2><span class="n">${own.length}</span>
        <button class="ic" data-do="new" data-s="${s}" data-k="new-${s}" aria-label="New issue in ${label}">${icon.plus}</button></header>
        <ul>${drafting(p) && p.draft.status === s ? editor(p) : ''}${own.map(i => isOpen(i, p) ? sheet(i, p, true) : card(i, p)).join('')}</ul></section>`;
    }).join('')}</div>`;
  } else {
    body = (drafting(p) ? `<ul class="list">${editor(p)}</ul>` : '')
      + (shown.length ? `<ul class="list">${shown.map(i => isOpen(i, p) ? sheet(i, p) : row(i, p)).join('')}</ul>` : '');
    if (!p.issues.length && !drafting(p)) body = '<div class="empty"><h2>No issues yet</h2><p>A title is enough to start.</p></div>';
    else if (!shown.length && !drafting(p)) body = '<div class="empty"><h2>Nothing matches</h2><p>No issue fits this filter.</p></div>';
  }
  return bar + note + body;
}

function projectsPage() {
  const nameField = p => `<form data-form="rename" data-p="${p.id}" style="flex:1;min-width:0"><input class="field" data-k="rename" value="${esc(p.name)}" aria-label="Project name" maxlength="80"></form>`;
  const more = p => `<button class="ic" data-menu="project" data-p="${p.id}" data-k="project-${p.id}" aria-haspopup="menu" aria-label="More actions for ${esc(p.name)}">${icon.dots}</button>`;
  const big = p => {
    const c = s => p.issues.filter(i => i.status === s).length, n = p.issues.length, [a, b] = [c('todo'), c('doing')];
    const nextUp = find(p.sel, p) || p.issues.find(i => i.status === 'doing') || p.issues.find(i => i.status === 'todo');
    return `<li class="open" ${vt(`p-${p.id}`)}><article class="sheet proj"><div class="head">${icon[p.icon]}
      ${state.renaming === p.id ? `<div class="title">${nameField(p)}</div>` : `<h2 class="title"><button data-do="go" data-p="${p.id}" data-k="go-${p.id}">${esc(p.name)}</button></h2>`}${more(p)}</div>
      <div class="in"><p class="count">${plural(n)}</p>
      <div class="meter" aria-hidden="true">${b ? `<i class="b" style="width:${(a + b) / n * 100}%"></i>` : ''}${a ? `<i class="a" style="width:${a / n * 100}%"></i>` : ''}</div>
      <ul class="tally">${Object.keys(STATUS).map(s => `<li>${statusIcon[s]}<em>${c(s)}</em>${STATUS[s]}</li>`).join('')}</ul></div>
      <button class="cont" data-do="go" data-p="${p.id}" ${nextUp ? `data-n="${nextUp.n}"` : ''}>${nextUp ? `<span class="num">${key(nextUp, p)}</span><span class="tt">${esc(nextUp.title)}</span>` : `<span class="tt">${n ? 'Everything is done' : 'No issues yet'}</span>`}
        <span class="r">${nextUp ? 'Continue' : 'Open'}${icon.arrow}</span></button></article></li>`;
  };
  const line = p => `<li class="line" ${vt(`p-${p.id}`)}><div class="pline">${icon[p.icon]}<div class="nm">
    ${state.renaming === p.id ? nameField(p) : `<button data-do="go" data-p="${p.id}" data-k="go-${p.id}">${esc(p.name)}</button>`}<p>${plural(p.issues.length)}</p></div>${more(p)}</div></li>`;
  const form = `<li class="open new" ${vt('adder')}><form class="sheet editor" data-form="project" aria-label="New project">
    <div class="kind">New project<button type="button" class="ic" data-do="unadd" aria-label="Close">${icon.close}</button></div>
    <input class="title field" data-k="add-name" aria-label="Project name" placeholder="Project name" maxlength="80" value="${esc(state.addName)}">
    <div class="foot" style="margin-top:2rem"><div class="end"><button type="button" class="quiet" data-do="unadd">Cancel</button><button class="go">Create project ${icon.enter}</button></div></div></form></li>`;
  return `<div class="projects"><div class="bar"><h1><span>Projects</span></h1>${state.adding ? '' : `<button class="go" data-do="add" data-k="add">${icon.plus}New project</button>`}</div>
    ${PROJECTS.length || state.adding ? `<ul class="shelf">${state.adding ? form : ''}${PROJECTS.map(p => p.id === state.project && !state.adding ? big(p) : line(p)).join('')}</ul>`
    : '<div class="empty"><h2>No projects yet</h2><p>Create one to start adding issues.</p></div>'}</div>`;
}

const shell = () => `<header class="top"><button class="brand" data-do="home" data-k="home" aria-label="Workboard, all projects">${icon.logo}<span>Workboard</span></button><span class="sp"></span>
  <button class="find" data-do="search" data-k="search" aria-label="Search" aria-keyshortcuts="Meta+K Control+K">${icon.search}<span>Search ${/Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</span></button>
  <button class="me" data-menu="theme" data-k="me" aria-haspopup="menu" aria-label="Appearance">${face('you').replace(/alt="[^"]*"/, 'alt=""')}</button></header>
  <main>${state.page === 'projects' ? projectsPage() : projectPage()}</main>
  <div class="fade" ${vt('fade')}></div>
  <nav class="dock" aria-label="Projects" ${vt('dock')}>${PROJECTS.length ? `<ul>${PROJECTS.map(p => {
    const on = state.page === 'project' && p.id === state.project;
    return `<li><button data-do="go" data-p="${p.id}" data-k="dock-${p.id}" title="${esc(p.name)}" ${on ? `aria-current="page" ${vt('dock-on')}` : ''}>${icon[p.icon]}<span>${esc(p.name)}</span></button></li>`;
  }).join('')}</ul>` : ''}<button class="add" data-do="add" data-k="dock-add" aria-label="New project" title="New project">${icon.plus}</button></nav>`;

/* ---------- Updates ---------- */

function grow(el) {
  if (CSS.supports('field-sizing', 'content')) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

// Rebuild the page, keeping focus, caret and sideways scroll where they were.
function render() {
  const a = document.activeElement, k = a?.dataset?.k, caret = k && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  const scroll = ['.board', '.dock ul'].map(s => [s, $(s)?.scrollLeft]);
  $('#app').innerHTML = shell();
  for (const [s, x] of scroll) if (x && $(s)) $(s).scrollLeft = x;
  document.querySelectorAll('textarea').forEach(grow);
  if (k) focusKey(k, caret);
  document.title = (state.page === 'projects' ? 'Projects' : project().name) + ' · Workboard';
}

function focusKey(k, caret) {
  const el = $(`[data-k="${k}"]`);
  if (!el) return false;
  el.focus({ preventScroll: true });
  if (caret) el.setSelectionRange(...caret);
  return true;
}

const reveal = sel => { const el = $(sel); el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };

let running;
// Apply a state change. With `after`, run focus or scroll work in the same frame as the new page.
function update(change, after, swap) {
  closeMenu(false);
  const apply = () => { change(); render(); after?.(); };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  root.classList.add('vt');
  root.classList.toggle('swap', !!swap);
  const t = running = document.startViewTransition(apply);
  t.ready.catch(() => {});
  t.finished.finally(() => { if (running === t) { running = null; root.classList.remove('vt', 'swap'); } });
}

let toastTimer;
function toast(text, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo) $('button', el).onclick = () => { el.classList.remove('on'); undo(); };
  el.classList.add('on');
  clearTimeout(toastTimer);
  const hide = () => { if (el.matches(':hover, :focus-within')) toastTimer = setTimeout(hide, 1500); else el.classList.remove('on'); };
  toastTimer = setTimeout(hide, undo ? 7000 : 3000);
}

function setTheme(t) {
  state.theme = t;
  root.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => state.theme === 'system' && setTheme('system'));

const showOpen = () => reveal('.open');
// On narrow screens the board scrolls sideways: bring the open issue's column in, or start at the first.
const showColumn = () => { const b = $('.board'); if (b) b.scrollLeft = $('.open', b)?.closest('.col').offsetLeft - parseFloat(getComputedStyle(b).paddingLeft) || 0; };
const clearFilter = () => { state.filter = { priority: [], who: [] }; };

function startDraft(status) {
  const p = project();
  update(() => {
    p.draft ??= { title: '', desc: '', status: status || 'todo', priority: 0, who: null };
    if (status) p.draft.status = status;
    p.draft.open = true; p.draft.err = false; state.reply = null;
  }, () => { focusKey('d-title'); const t = $('[data-k=d-title]'); t.setSelectionRange(t.value.length, t.value.length); showOpen(); });
}

function leaveDraft(discard) {
  const p = project();
  update(() => { if (discard || !(p.draft.title.trim() || p.draft.desc.trim())) p.draft = null; else p.draft.open = false; },
    () => { focusKey('new'); });
}

function createIssue() {
  const p = project(), d = p.draft, title = d.title.trim().replace(/\s+/g, ' ');
  if (!title) { d.err = true; render(); focusKey('d-title'); return; }
  const made = issue(p.next, title, d.status, d.priority, d.who, null, d.desc.trim());
  // The editor's shape becomes the new issue's sheet.
  const form = $('.open.new'); form?.style.setProperty('--vt', `i-${p.id}-${made.n}`);
  update(() => {
    p.next++; p.issues.push(made); p.sel = made.n; p.draft = null;
    if (!matches(made)) clearFilter();
  }, () => { focusKey(`close-${made.n}`); showOpen(); });
  toast(`${p.key}-${made.n} created`);
}

function removeIssue(n) {
  const p = project(), at = p.issues.findIndex(i => i.n === n), gone = p.issues[at], wasOpen = p.sel === n;
  update(() => { p.issues.splice(at, 1); if (wasOpen) p.sel = null; }, () => focusKey('new'));
  toast(`${key(gone, p)} deleted`, () => update(() => {
    p.issues.splice(at, 0, gone); if (wasOpen) p.sel = n;
    if (PROJECTS.includes(p)) { state.project = p.id; state.page = 'project'; }
  }, () => focusKey(wasOpen ? `close-${n}` : `issue-${n}`)));
}

function removeProject(id) {
  const at = PROJECTS.findIndex(p => p.id === id), gone = PROJECTS[at], was = state.project;
  update(() => { PROJECTS.splice(at, 1); if (was === id) state.project = PROJECTS[0]?.id; }, () => focusKey('add'));
  toast(`${gone.name} deleted`, () => update(() => { PROJECTS.splice(at, 0, gone); state.project = was; }, () => focusKey(`project-${id}`)));
}

function createProject() {
  const name = state.addName.trim();
  if (!name) return focusKey('add-name');
  const words = name.toUpperCase().match(/[\p{L}\p{N}]+/gu) || ['P'];
  const base = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2));
  let k = base, x = 2; while (PROJECTS.some(p => p.key === k)) k = base + x++;
  const made = { id: 'p' + Date.now(), key: k, name, icon: 'box', next: 1, sel: null, draft: null, issues: [] };
  update(() => { PROJECTS.push(made); state.project = made.id; state.page = 'project'; state.adding = false; state.addName = ''; clearFilter(); },
    () => { focusKey('new'); reveal('.dock [aria-current]'); });
}

function saveName(cancel) {
  const p = project(state.renaming), name = $('[data-k=rename]')?.value.trim();
  if (!p) return;
  update(() => { if (!cancel && name) p.name = name; state.renaming = null; }, () => focusKey(`project-${p.id}`));
}

const openProject = (id, n) => update(() => {
  if (id !== state.project) { clearFilter(); state.reply = null; }
  state.project = id; state.page = 'project'; state.adding = false; state.renaming = null;
  const p = project(id);
  if (n) { p.sel = n; if (p.draft) p.draft.open = false; if (!matches(find(n, p))) clearFilter(); }
}, () => { scrollTo(0, 0); showColumn(); if (n) { focusKey(`close-${n}`); showOpen(); } reveal('.dock [aria-current]'); });

const actions = {
  home: () => update(() => { state.page = 'projects'; state.adding = false; }, () => scrollTo(0, 0)),
  go: d => openProject(d.p, d.n && +d.n),
  view: d => d.v !== state.view && update(() => { state.view = d.v; }, () => { showColumn(); showOpen(); }, true),
  open: d => update(() => {
    const p = project();
    if (p.draft) p.draft.title.trim() || p.draft.desc.trim() ? p.draft.open = false : p.draft = null;
    p.sel = +d.n; state.reply = null;
  }, () => { focusKey(`close-${d.n}`); showOpen(); }),
  close: () => { const p = project(), n = p.sel; update(() => { p.sel = null; state.reply = null; }, () => { focusKey(`issue-${n}`); reveal(`[data-k=issue-${n}]`); }); },
  reply: d => update(() => { state.reply = +d.n; }, () => { focusKey('reply'); reveal('.say:last-child'); }),
  new: d => startDraft(d.s),
  park: () => leaveDraft(false),
  discard: () => leaveDraft(true),
  unfilter: () => update(clearFilter, () => focusKey('filter')),
  add: () => update(() => { state.page = 'projects'; state.adding = true; state.renaming = null; }, () => { scrollTo(0, 0); focusKey('add-name'); }),
  unadd: () => update(() => { state.adding = false; state.addName = ''; }, () => focusKey('add')),
  search: () => openSearch(),
};

const forms = {
  issue: createIssue,
  project: createProject,
  rename: () => saveName(),
  reply: f => {
    const i = find(+f.dataset.n), box = $('textarea', f), text = box.value.trim();
    if (!text) return box.focus();
    update(() => { i.comments.push({ who: 'you', text }); delete replies[key(i)]; state.reply = null; }, () => { focusKey('reply-btn'); reveal('.say:last-child'); });
  },
};

/* ---------- Menus ---------- */

const menu = $('#menu');
let invoker = null;

const option = (label, on, pick, lead = '', kind = 'radio') => ({ label, on, pick, lead, kind });

function menuFor(d) {
  const p = project(), target = d.n === 'draft' ? p.draft : d.n && find(+d.n);
  const set = (f, v) => () => update(() => { target[f] = v; }, () => { focusKey(d.k); showOpen(); });
  switch (d.menu) {
    case 'theme': return [{ head: 'Theme' }, ...[['light', 'Light'], ['dark', 'Dark'], ['system', 'Match system']].map(([v, l]) =>
      option(l, state.theme === v, () => update(() => setTheme(v), () => focusKey('me'))))];
    case 'status': return Object.entries(STATUS).map(([v, l]) => option(l, target.status === v, set('status', v), statusIcon[v]));
    case 'priority': return [3, 2, 1, 0].map(v => option(PRIORITY[v], target.priority === v, set('priority', v), bars(v)));
    case 'who': return [...Object.keys(PEOPLE).map(v => option(PEOPLE[v], target.who === v, set('who', v), face(v).replace(/alt="[^"]*"/, 'alt=""'))),
      option('Unassigned', !target.who, set('who', null), '<span class="face none"></span>')];
    case 'label': return [...LABELS.map(v => option(v, target.label === v, set('label', v))), option('No label', !target.label, set('label', null))];
    case 'more': return [
      ...(state.view === 'board' ? [{ head: 'Move to' }, ...Object.entries(STATUS).map(([v, l]) => option(l, target.status === v, set('status', v), statusIcon[v])), { rule: 1 }] : []),
      option('Delete issue', false, () => removeIssue(target.n), '', 'bad')];
    case 'project': return [
      option('Rename', false, () => update(() => { state.renaming = d.p; }, () => { focusKey('rename'); $('[data-k=rename]').select(); }), '', 'item'),
      option('Delete project', false, () => removeProject(d.p), '', 'bad')];
    case 'filter': {
      const flip = (f, v) => () => {
        const s = state.filter[f], x = s.indexOf(v); x < 0 ? s.push(v) : s.splice(x, 1);
        render(); invoker = $('[data-k=filter]'); invoker.setAttribute('aria-expanded', 'true');
      };
      const who = [...new Set(p.issues.map(i => i.who))].sort((a, b) => !a - !b);
      return [{ head: 'Priority' }, ...[3, 2, 1, 0].map(v => option(PRIORITY[v], state.filter.priority.includes(v), flip('priority', v), bars(v), 'checkbox')),
        { head: 'Assignee' }, ...who.map(v => option(v ? PEOPLE[v] : 'Unassigned', state.filter.who.includes(v), flip('who', v), v ? face(v).replace(/alt="[^"]*"/, 'alt=""') : '<span class="face none"></span>', 'checkbox'))];
    }
  }
}

function openMenu(btn, byKey) {
  invoker = btn;
  const items = menuFor(btn.dataset);
  menu.innerHTML = items.map((o, x) => o.head ? `<h3 role="presentation">${o.head}</h3>` : o.rule ? '<hr>'
    : `<button role="${{ radio: 'menuitemradio', checkbox: 'menuitemcheckbox' }[o.kind] || 'menuitem'}" tabindex="-1" data-x="${x}" class="${o.kind === 'bad' ? 'bad' : ''}" ${/radio|checkbox/.test(o.kind) ? `aria-checked="${o.on}"` : ''}>${o.lead}<span>${esc(o.label)}</span><span class="tick">${icon.check}</span></button>`).join('');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', btn.getAttribute('aria-label') || btn.textContent.trim());
  menu.onclick = e => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    const o = items[b.dataset.x];
    if (o.kind === 'checkbox') b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true');
    o.pick();
    if (o.kind === 'checkbox') b.focus();
  };
  menu.showPopover();
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect(), m = menu.getBoundingClientRect(), gap = 6;
  const below = innerHeight - r.bottom - gap - 12, above = r.top - gap - 12;
  const y = m.height <= below ? r.bottom + gap : m.height <= above ? r.top - gap - m.height : Math.max(12, innerHeight - 12 - m.height);
  const x = r.left + r.width / 2 > innerWidth / 2 ? r.right - m.width : r.left;
  menu.style.left = Math.max(12, Math.min(x, innerWidth - m.width - 12)) + 'px';
  menu.style.top = y + 'px';
  const list = [...menu.querySelectorAll('button')];
  (list.find(b => b.getAttribute('aria-checked') === 'true') || list[0]).focus({ focusVisible: !!byKey });
}

function closeMenu(refocus = true) {
  if (!menu.matches(':popover-open')) return;
  menu.hidePopover();
  invoker?.removeAttribute('aria-expanded');
  if (refocus) invoker?.focus({ preventScroll: true });
}

menu.addEventListener('keydown', e => {
  const list = [...menu.querySelectorAll('button')], at = list.indexOf(document.activeElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
  if (to !== undefined) { e.preventDefault(); list.at(to % list.length).focus(); }
  else if (e.key === 'Tab') { e.preventDefault(); closeMenu(); }
  else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey) {
    const order = [...list.slice(at + 1), ...list.slice(0, at + 1)];
    order.find(b => b.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()))?.focus();
  }
});
addEventListener('pointerdown', e => { if (menu.matches(':popover-open') && !menu.contains(e.target) && !invoker?.contains(e.target)) closeMenu(false); }, true);
addEventListener('resize', () => closeMenu(false));
addEventListener('scroll', e => { if (e.target === document) closeMenu(false); }, { passive: true });

/* ---------- Search ---------- */

const search = $('#search');
let hits = [], hit = 0;

function openSearch() {
  closeMenu(false);
  if (search.open) return;
  search.innerHTML = `<label>${icon.search}<input class="field" placeholder="Find an issue or project" role="combobox" aria-expanded="true" aria-controls="hits" aria-label="Find an issue or project" autocomplete="off" spellcheck="false"></label><ul id="hits" role="listbox" aria-label="Results"></ul>`;
  search.showModal();
  $('input', search).oninput = () => { hit = 0; results(); };
  hit = 0; results();
}

function results() {
  const q = $('input', search).value.trim().toLowerCase(), cur = project();
  const order = [...PROJECTS].sort((a, b) => (b === cur) - (a === cur));
  const ps = PROJECTS.filter(p => p.name.toLowerCase().includes(q)).map(p => ({ p }));
  const is = order.flatMap(p => p.issues.filter(i => `${key(i, p)} ${i.title}`.toLowerCase().includes(q)).map(i => ({ p, i })));
  hits = q ? [...is, ...ps] : [...ps, ...is];
  const list = $('#hits');
  list.innerHTML = hits.map(({ p, i }, x) => `<li role="option" id="hit-${x}" data-hit="${x}" aria-selected="${x === hit}">${i
    ? `${statusIcon[i.status]}<span class="num">${key(i, p)}</span><span class="tt">${esc(i.title)}</span>` : `${icon[p.icon]}<span class="tt">${esc(p.name)}</span><small>Project</small>`}</li>`).join('')
    || '<li class="nil" role="presentation">Nothing found.</li>';
  const on = $('[aria-selected=true]', list), input = $('input', search);
  on ? input.setAttribute('aria-activedescendant', on.id) : input.removeAttribute('aria-activedescendant');
  on?.scrollIntoView({ block: 'nearest' });
}

function takeHit(x) {
  const h = hits[x]; if (!h) return;
  search.close();
  openProject(h.p.id, h.i?.n);
}

search.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { hit = (hit + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; results(); } }
  else if (e.key === 'Enter') { e.preventDefault(); takeHit(hit); }
});
search.addEventListener('click', e => { const li = e.target.closest('[data-hit]'); if (li) takeHit(+li.dataset.hit); else if (e.target === search) search.close(); });

/* ---------- Events ---------- */

// While a view transition runs, the browser sends every click to <html>. Finish it and pass the click on.
document.addEventListener('click', async e => {
  if (e.target !== root || !running) return;
  const { clientX: x, clientY: y } = e, t = running;
  t.skipTransition();
  await t.finished;
  const el = document.elementFromPoint(x, y)?.closest('button, input, textarea');
  el?.matches('button') ? el.click() : el?.focus();
});

document.addEventListener('click', e => {
  const m = e.target.closest('#app [data-menu]');
  if (m) { const again = invoker === m && menu.matches(':popover-open'); closeMenu(again); if (!again) openMenu(m, e.detail === 0 && e.isTrusted); return; }
  const b = e.target.closest('#app [data-do]');
  if (b) actions[b.dataset.do](b.dataset);
});

document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form]?.(e.target); });

document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.draft) {
    const draft = project().draft;
    draft[d.draft] = t.value;
    if (draft.err && d.draft === 'title' && t.value.trim()) { draft.err = false; t.removeAttribute('aria-invalid'); $('#d-err').textContent = ''; }
  } else if (d.k === 'reply') replies[key(find(+t.form.dataset.n))] = t.value;
  else if (d.k === 'add-name') state.addName = t.value;
  if (t.tagName === 'TEXTAREA') grow(t);
});

document.addEventListener('focusout', e => { if (e.target.dataset?.k === 'rename' && e.relatedTarget && state.renaming) saveName(); });

document.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); search.open ? search.close() : openSearch(); return; }
  if (search.open) return;
  const k = e.target.dataset?.k;
  if (e.key === 'Enter' && !e.shiftKey && (k === 'd-title' || k === 'reply' || (k === 'd-desc' && (e.metaKey || e.ctrlKey)))) { e.preventDefault(); e.target.form.requestSubmit(); return; }
  if (e.key !== 'Escape') return;
  if (menu.matches(':popover-open')) closeMenu();
  else if (state.renaming) saveName(true);
  else if (state.adding && state.page === 'projects') actions.unadd();
  else if (state.page !== 'project') return;
  else if (drafting()) leaveDraft(false);
  else if (state.reply) update(() => { state.reply = null; }, () => focusKey('reply-btn'));
  else if (project().sel) actions.close();
});

render();
