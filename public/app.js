import { commands } from './study.js';
import { icon } from './icons.js';
import { explain } from './errors.js';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const inline = value => escape(value).replace(/`([^`]+)`/g, '<code>$1</code>');
const commandWords = new Set(['awk', 'bash', 'cat', 'chmod', 'cp', 'curl', 'docker', 'echo', 'find', 'git', 'grep', 'head', 'kubectl', 'ls', 'mkdir', 'npm', 'printf', 'pwd', 'python', 'rm', 'sed', 'sh', 'sort', 'tar', 'terraform', 'wc']);
function highlightCommand(value) {
  return escape(value).replace(/('(?:\\.|[^'])*'|"(?:\\.|[^"])*"|\b[a-z][\w-]*\b|--?[a-zA-Z][\w-]*)/g, token => {
    const raw = token.toLowerCase();
    const kind = token.startsWith('--') || (token.startsWith('-') && token.length > 1) ? 'flag'
      : token.startsWith("'") || token.startsWith('"') ? 'string'
      : commandWords.has(raw) ? 'command' : null;
    return kind ? `<span class="token-${kind}">${token}</span>` : token;
  });
}
const item = (name, label, size = 16) => icon(name, size) + '<span>' + escape(label) + '</span>';
const count = (number, name) => number + ' ' + name + (number === 1 ? '' : 's');
const progressKey = 'stacklab.completed.v1';
const stateMarkerKey = 'stacklab.postgres.v1';
const platformViewKey = 'stacklab.platform-view.v1';
const supportedPlatforms = new Set(['darwin', 'linux', 'win32']);
function savedPlatformView() {
  try {
    const value = localStorage.getItem(platformViewKey);
    return supportedPlatforms.has(value) ? value : null;
  } catch { return null; }
}
let stateReady = false;
let stateTimer;
let stateSaving = false;
let statePending = false;
const state = {
  track: null, lab: null, tracks: [], token: '', profileId: '', tab: 'terminal',
  runtime: null, connection: 'idle', socket: null, linuxShell: 'host', platformView: savedPlatformView(),
  reconnectTimer: null, reconnectAttempt: 0,
  checked: null, checking: false, completed: new Set(), expandedTracks: new Set(),
  activity: [], memorized: new Set(), records: new Map(), reviews: new Map(),
  recallQuestions: [], recallActive: '',
  latest: '', selection: '', demoPlayed: false,
  file: null, files: [], drafts: new Map(), editorVersion: 0, saving: false,
};

const terminal = new window.Terminal({
  fontFamily: '"SF Mono", Menlo, Consolas, ui-monospace, monospace',
  fontSize: 13,
  lineHeight: 1.24,
  cursorBlink: true,
  cursorStyle: 'block',
  scrollback: 4000,
  allowProposedApi: false,
  theme: {
    background: '#141727', foreground: '#d8def3', cursor: '#c4b5ff', cursorAccent: '#141727',
    selectionBackground: '#6d5eb38c', selectionForeground: '#ffffff',
    black: '#222638', red: '#f28f9b', green: '#8edbb8', yellow: '#f3c688', blue: '#9cafff',
    magenta: '#d0a6ff', cyan: '#8cdaee', white: '#e1e6fa', brightBlack: '#919bb3', brightRed: '#ffabb4',
  },
});
const midnight = { ...terminal.options.theme };
const palettes = {
  midnight,
  forest: { ...midnight, background: '#101f1b', foreground: '#d6eee0', cursor: '#a9e6ba', green: '#90df9d', cyan: '#80d5bc', selectionBackground: '#477763aa' },
  amber: { ...midnight, background: '#241c14', foreground: '#f3dfb6', cursor: '#ffcd7d', yellow: '#ffcf7d', green: '#c4d793', selectionBackground: '#84653daa' },
  ocean: { ...midnight, background: '#0b2130', foreground: '#cfe9f5', cursor: '#87d9fa', blue: '#86bdff', cyan: '#80ddea', selectionBackground: '#396d89aa' },
};
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const appearanceKey = 'stacklab.appearance.v1';
const controls = { mode: $('appearance-mode'), accent: $('appearance-accent'), terminal: $('appearance-terminal') };
const themeToggle = $('theme-toggle');
function saveAppearance() {
  const settings = Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, control.value]));
  try { localStorage.setItem(appearanceKey, JSON.stringify(settings)); } catch {}
  queueStateSave();
}
function updateThemeToggle(dark) {
  themeToggle.setAttribute('aria-checked', String(dark));
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  themeToggle.querySelector('.theme-toggle-copy').textContent = dark ? 'Light mode' : 'Dark mode';
}
function applyAppearance() {
  const root = document.documentElement;
  const dark = controls.mode.value === 'dark' || (controls.mode.value === 'system' && systemDark.matches);
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.accent = controls.accent.value;
  const palette = palettes[controls.terminal.value];
  terminal.options.theme = { ...palette, cursorAccent: palette.background };
  root.style.setProperty('--terminal', palette.background);
  root.style.setProperty('--term-fg', palette.foreground);
  root.style.setProperty('--term-cursor', palette.cursor);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  updateThemeToggle(dark);
}
try {
  const saved = JSON.parse(localStorage.getItem(appearanceKey));
  for (const [name, control] of Object.entries(controls)) {
    if ([...control.options].some(option => option.value === saved?.[name])) control.value = saved[name];
  }
} catch {}
applyAppearance();
systemDark.addEventListener('change', applyAppearance);
$('appearance').addEventListener('change', () => {
  applyAppearance();
  saveAppearance();
});
$('appearance-open').onclick = () => $('appearance').showModal();
$('reset-layout').onclick = resetLayout;
themeToggle.addEventListener('click', () => {
  const dark = themeToggle.getAttribute('aria-checked') === 'true';
  controls.mode.value = dark ? 'light' : 'dark';
  applyAppearance();
  saveAppearance();
});
const fit = new window.FitAddon.FitAddon();
terminal.loadAddon(fit);
terminal.open($('terminal'));

const layoutKey = 'stacklab.layout.v1';
const appShell = document.querySelector('.app');
const layout = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey));
    return saved && typeof saved === 'object' ? saved : {};
  } catch { return {}; }
})();
const clampLayout = (value, min, max) => Math.min(max, Math.max(min, value));
function saveLayout() {
  try { localStorage.setItem(layoutKey, JSON.stringify(layout)); } catch {}
}
function updateSeparatorValues() {
  const sidebar = document.querySelector('.sidebar')?.getBoundingClientRect().width;
  const rail = document.querySelector('.lab-panels')?.getBoundingClientRect().width;
  const bench = document.querySelector('.workbench')?.getBoundingClientRect().height;
  if (sidebar) document.querySelector('[data-resize="sidebar"]')?.setAttribute('aria-valuenow', String(Math.round(sidebar)));
  if (rail) document.querySelector('[data-resize="rail"]')?.setAttribute('aria-valuenow', String(Math.round(rail)));
  if (bench) document.querySelector('[data-resize="bench"]')?.setAttribute('aria-valuenow', String(Math.round(bench)));
}
function sidebarLimit() { return Math.min(420, Math.max(180, innerWidth * 0.32)); }
function railLimit() { return Math.min(620, Math.max(280, innerWidth * 0.35)); }
function applyLayout() {
  if (Number.isFinite(Number(layout.sidebar))) appShell.style.setProperty('--sidebar-width', clampLayout(Number(layout.sidebar), 180, sidebarLimit()) + 'px');
  if (Number.isFinite(Number(layout.rail))) appShell.style.setProperty('--right-rail-width', clampLayout(Number(layout.rail), 280, railLimit()) + 'px');
  if (Number.isFinite(Number(layout.bench))) document.documentElement.style.setProperty('--bench-height', clampLayout(Number(layout.bench), 420, Math.max(500, innerHeight - 100)) + 'px');
  updateSeparatorValues();
}
function resetLayout() {
  for (const [key, property] of [['sidebar', '--sidebar-width'], ['rail', '--right-rail-width']]) {
    delete layout[key];
    appShell.style.removeProperty(property);
  }
  delete layout.bench;
  document.documentElement.style.removeProperty('--bench-height');
  try { localStorage.removeItem(layoutKey); } catch {}
  updateSeparatorValues();
  resize();
}
function setPaneSize(kind, delta) {
  if (kind === 'sidebar') {
    const current = document.querySelector('.sidebar')?.getBoundingClientRect().width || 256;
    const width = clampLayout(current + delta, 180, sidebarLimit());
    appShell.style.setProperty('--sidebar-width', width + 'px');
    layout.sidebar = width;
  } else if (kind === 'rail') {
    const current = document.querySelector('.lab-panels')?.getBoundingClientRect().width || 344;
    const width = clampLayout(current - delta, 280, railLimit());
    appShell.style.setProperty('--right-rail-width', width + 'px');
    layout.rail = width;
  } else {
    const current = document.querySelector('.workbench')?.getBoundingClientRect().height || 560;
    const height = clampLayout(current + delta, 420, Math.max(500, innerHeight - 100));
    document.documentElement.style.setProperty('--bench-height', height + 'px');
    layout.bench = height;
  }
  updateSeparatorValues();
  resize();
  saveLayout();
}

applyLayout();
window.addEventListener('resize', applyLayout);

for (const handle of document.querySelectorAll('[data-resize]')) {
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const kind = handle.dataset.resize;
    const startX = event.clientX;
    const startY = event.clientY;
    const sidebar = document.querySelector('.sidebar')?.getBoundingClientRect().width || 0;
    const rail = document.querySelector('.lab-panels')?.getBoundingClientRect().width || 0;
    const bench = document.querySelector('.workbench')?.getBoundingClientRect().height || 0;
    try { handle.setPointerCapture(event.pointerId); } catch {}
    handle.classList.add('is-dragging');
    document.body.classList.add(kind === 'bench' ? 'resizing-row' : 'resizing-col');
    const move = moveEvent => {
      if (kind === 'sidebar') {
        const width = clampLayout(sidebar + moveEvent.clientX - startX, 180, sidebarLimit());
        appShell.style.setProperty('--sidebar-width', width + 'px');
        layout.sidebar = width;
      } else if (kind === 'rail') {
        const width = clampLayout(rail - (moveEvent.clientX - startX), 280, railLimit());
        appShell.style.setProperty('--right-rail-width', width + 'px');
        layout.rail = width;
      } else {
        const height = clampLayout(bench + moveEvent.clientY - startY, 420, Math.max(500, innerHeight - 100));
        document.documentElement.style.setProperty('--bench-height', height + 'px');
        layout.bench = height;
      }
      updateSeparatorValues();
      resize();
    };
    const end = () => {
      handle.classList.remove('is-dragging');
      document.body.classList.remove('resizing-col', 'resizing-row');
      handle.removeEventListener('pointermove', move);
      saveLayout();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end, { once: true });
    handle.addEventListener('pointercancel', end, { once: true });
  });
  handle.addEventListener('keydown', event => {
    const kind = handle.dataset.resize;
    const horizontal = kind !== 'bench';
    const negative = horizontal ? 'ArrowLeft' : 'ArrowUp';
    const positive = horizontal ? 'ArrowRight' : 'ArrowDown';
    if (event.key !== negative && event.key !== positive) return;
    event.preventDefault();
    setPaneSize(kind, event.key === negative ? -(event.shiftKey ? 32 : 12) : (event.shiftKey ? 32 : 12));
  });
}

async function api(path, { lab, method = 'GET', data, name } = {}) {
  const url = new URL('/api/' + path, location.origin);
  if (lab) url.searchParams.set('lab', lab);
  if (name) url.searchParams.set('name', name);
  const response = await fetch(url, {
    method,
    headers: {
      ...(state.token && { 'X-Stacklab-Token': state.token }),
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request failed.');
  return result;
}

function snapshotState() {
  return {
    completed: [...state.completed],
    appearance: Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, control.value])),
    activity: state.activity.slice(0, 300),
    memorized: [...state.memorized],
    records: Object.fromEntries(state.records),
    reviews: Object.fromEntries(state.reviews),
  };
}

function queueStateSave() {
  if (!stateReady) return;
  clearTimeout(stateTimer);
  stateTimer = setTimeout(flushState, 250);
}

async function flushState() {
  if (!stateReady) return;
  if (stateSaving) {
    statePending = true;
    return;
  }
  stateSaving = true;
  try {
    await api('state', { method: 'PUT', data: snapshotState() });
  } catch (error) {
    console.error('Could not save Stacklab state:', error);
  } finally {
    stateSaving = false;
    if (statePending) {
      statePending = false;
      queueStateSave();
    }
  }
}

function readLegacyState() {
  const appearance = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(appearanceKey));
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch { return {}; }
  })();
  return {
    completed: storedList(progressKey),
    appearance,
    activity: storedList(activityKey).slice(0, 300),
    memorized: storedList(learnedKey),
    records: {},
    reviews: {},
  };
}

function applyLearnerState(saved) {
  state.completed = new Set(Array.isArray(saved.completed) ? saved.completed.filter(id => typeof id === 'string') : []);
  state.activity = Array.isArray(saved.activity) ? saved.activity.filter(entry => entry && typeof entry === 'object').slice(0, 300) : [];
  state.memorized = new Set(Array.isArray(saved.memorized) ? saved.memorized.filter(example => typeof example === 'string') : []);
  state.records = new Map(Object.entries(saved.records || {}).filter(([id]) => typeof id === 'string'));
  state.reviews = new Map(Object.entries(saved.reviews || {}).filter(([id]) => typeof id === 'string'));
  for (const [name, control] of Object.entries(controls)) {
    const value = saved.appearance?.[name];
    if ([...control.options].some(option => option.value === value)) control.value = value;
  }
  applyAppearance();
}

const blankRecord = () => ({ attempts: 0, hints: 0, answers: 0, firstTry: false, strong: false, passedAt: 0 });
function recordFor(id) {
  return { ...blankRecord(), ...(state.records.get(id) || {}) };
}
function noteHelp(kind, amount = 1) {
  const lab = state.lab;
  if (!lab) return;
  const record = recordFor(lab.id);
  record[kind] += amount;
  state.records.set(lab.id, record);
  queueStateSave();
}
function scheduleRecall(id) {
  if (!state.recallQuestions.some(question => question.id === id)) return;
  state.reviews.set(id, { due: Date.now() + 24 * 60 * 60 * 1000, stage: 0, last: 0 });
}

async function loadLearnerState(profileId) {
  let saved = await api('state');
  const legacy = readLegacyState();
  const legacyUsed = legacy.completed.length > 0 || Object.keys(legacy.appearance).length > 0 ||
    legacy.activity.length > 0 || legacy.memorized.length > 0;
  const serverUsed = saved.completed?.length > 0 || Object.keys(saved.appearance || {}).length > 0 ||
    saved.activity?.length > 0 || saved.memorized?.length > 0 ||
    Object.keys(saved.records || {}).length > 0 || Object.keys(saved.reviews || {}).length > 0;
  const migrated = !serverUsed && localStorage.getItem(stateMarkerKey) !== profileId && legacyUsed;
  if (migrated) saved = legacy;
  applyLearnerState(saved);
  localStorage.setItem(stateMarkerKey, profileId);
  stateReady = true;
  if (migrated) await flushState();
}

window.addEventListener('pagehide', () => {
  if (!stateReady || !state.token) return;
  clearTimeout(stateTimer);
  fetch('/api/state', {
    method: 'PUT',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', 'X-Stacklab-Token': state.token },
    body: JSON.stringify(snapshotState()),
  }).catch(() => {});
});

const levelRank = { Beginner: 0, Intermediate: 1, Advanced: 2 };
function visibleTrackLabs(track) {
  if (track.id !== 'practice') return track.labs;
  const seen = new Set();
  return track.labs
    .filter(lab => !state.completed.has(lab.id))
    .sort((left, right) => (levelRank[left.level] ?? 9) - (levelRank[right.level] ?? 9) ||
      (left.minutes || 0) - (right.minutes || 0) ||
      left.title.localeCompare(right.title))
    .filter(lab => {
      const key = lab.title.split(' · ')[0];
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}

function renderNavigation() {
  $('tracks').innerHTML = state.tracks.map(track => {
    const active = track === state.track;
    const expanded = state.expandedTracks.has(track.id);
    const shown = expanded ? visibleTrackLabs(track) : [];
    return `<div class="track-group">
      <button class="track" type="button" data-track="${track.id}" aria-expanded="${expanded}" aria-controls="track-${track.id}">
        <span class="track-icon ${track.color}">${icon(track.icon, 17)}</span>
        <span class="track-name">${escape(track.title)}</span>
        <span class="track-end">${icon(expanded ? 'down' : 'chevron', 14)}</span>
      </button>
      <div class="track-labs" id="track-${track.id}" ${expanded ? '' : 'hidden'}>
        ${track.id === 'practice' ? `<p class="track-note">${shown.length ? count(shown.length, 'easiest remaining drill') : 'All practice drills complete'}</p>` : ''}
        ${shown.map(lab => {
        const completed = state.completed.has(lab.id);
        const strong = Boolean(state.records.get(lab.id)?.strong);
        return `<button class="lab-link" type="button" data-lab="${lab.id}" ${lab === state.lab ? 'aria-current="page"' : ''}>
          ${completed ? `<span class="${strong ? 'strong-icon' : 'finished-icon'}" aria-label="${strong ? 'Solved without help' : 'Completed'}" title="${strong ? 'Solved without help' : 'Completed'}">` + icon('check', 12) + '</span>' : '<i class="lab-dot"></i>'}
          <span>${escape(lab.title)}${track.id === 'practice' && lab.topic ? `<small class="lab-sub">${escape(lab.level)} · ${escape(lab.topic)}</small>` : ''}</span></button>`;
      }).join('')}${active || track.id === 'practice' ? '<button class="browse-track" data-library="'+track.id+'">Browse '+track.labs.length+' exercises</button>' : ''}</div>
    </div>`;
  }).join('');
  const ids = state.tracks.filter(track => track.core !== false).flatMap(track => track.labs.map(lab => lab.id));
  const completed = ids.filter(id => state.completed.has(id)).length;
  $('progress-count').textContent = `${completed} / ${ids.length} core`;
  const strong = ids.filter(id => state.records.get(id)?.strong).length;
  $('progress-label').textContent = count(completed, 'core lab') + ' completed · ' + strong + ' without help';
  const progress = document.querySelector('.progress-meter');
  progress.setAttribute('aria-valuemax', ids.length);
  progress.setAttribute('aria-valuenow', completed);
  progress.firstElementChild.style.width = `${ids.length ? (completed / ids.length) * 100 : 0}%`;
}

function renderLab() {
  const { track, lab } = state;
  const index = track.labs.indexOf(lab) + 1;
  $('crumb-track').textContent = track.title;
  $('lab-number').textContent = lab.topic || `LAB ${String(index).padStart(2, '0')}`;
  $('lab-level').textContent = lab.level;
  $('lab-time').innerHTML = item('clock', lab.minutes + ' min', 15);
  $('lab-title').textContent = lab.title;
  $('lab-description').textContent = lab.description;
  $('guide-position').textContent = count(lab.steps.length, 'step');
  for (const button of document.querySelectorAll('[data-reveal]')) {
    button.setAttribute('aria-expanded', 'false');
    button.textContent = button.dataset.reveal === 'hints' ? 'Show all hints' : 'Show all answers';
  }
  const outputHint = step => {
    if (!step.command) return 'Complete the file described above, then choose Check lab to verify it.';
    const matches = String(step.detail || '').match(/(?:The output|It must|The result|The mapping|The final|Confirm|Finally|must print|must contain|should show|should be)[^.?!]*(?:[.?!]|$)/gi);
    return matches?.at(-1)?.trim() || 'The command should complete without an error. Compare its output with the requirement above.';
  };
  $('guide-steps').innerHTML = lab.steps.map((step, index) => `<li>
    <span class="step-number" aria-hidden="true">${index + 1}</span>
    <h3>${escape(step.title)}</h3>
    ${step.command
      ? `<button class="step-action" type="button" data-command="${index}" aria-label="Insert command for ${escape(step.title)}" title="Insert this command into the terminal">${icon('terminal', 14)} Insert</button>`
      : /choose Check lab/i.test(step.detail) ? '' : `<button class="step-action" type="button" data-edit aria-label="Open editor for ${escape(step.title)}" title="Open file in editor">${icon('file', 14)} Edit</button>`}
    <p class="step-do"><span class="step-label">Do this</span>${inline(step.detail)}</p>
    ${step.command ? `<div class="step-command"><span class="step-label">Command</span><code class="command-code">${highlightCommand(step.command)}</code></div>` : ''}
    <p class="step-result"><span class="step-label">Output to expect</span>${inline(outputHint(step))}</p>
    ${step.why ? `<p class="step-why"><span class="step-label">Why it matters</span>${inline(step.why)}</p>` : ''}
    ${(step.hint || step.answer) ? `<div class="step-reveals">
      ${step.hint ? `<button class="reveal-toggle" type="button" data-hint="${index}" aria-expanded="false" aria-controls="hint-${index}">Small hint</button>` : ''}
      ${step.answer ? `<button class="reveal-toggle" type="button" data-answer="${index}" aria-expanded="false" aria-controls="answer-${index}">Show answer</button>` : ''}
    </div>` : ''}
    ${step.hint ? `<p class="step-hint-text" id="hint-${index}" data-hint-panel="${index}" hidden><span class="step-label">Hint</span>${inline(step.hint)}</p>` : ''}
    ${step.answer ? `<div class="step-answer-box" id="answer-${index}" data-answer-panel="${index}" hidden><span class="step-label">Answer</span><pre>${escape(step.answer)}</pre></div>` : ''}
  </li>`).join('');
  renderCheck();
  renderRuntimeBanner();
  renderInspector();
}

const runtimeNames = {
  docker: 'Docker Engine', compose: 'Docker Compose', kube: 'Kubernetes practice cluster',
  git: 'Git', act: 'act with Docker',
};

function renderRuntimeBanner() {
  const key = state.lab?.runtime;
  const banner = $('runtime-banner');
  banner.hidden = !key || !state.runtime || Boolean(state.runtime[key]?.ready);
  if (!banner.hidden) {
    banner.innerHTML = `<span>${icon('alert', 16)} Connect ${escape(runtimeNames[key])} to run this lab.</span><button type="button" data-environment>View setup</button>`;
  }
}

function renderCheck() {
  const button = $('check-lab');
  const complete = state.completed.has(state.lab?.id);
  button.disabled = !state.lab || state.checking || Boolean(state.lab.runtime && !state.runtime?.[state.lab.runtime]?.ready);
  button.dataset.passed = String(complete);
  button.innerHTML = item('check', state.checking ? 'Checking lab…' : complete ? 'Lab complete · Check again' : 'Check lab', 16);
  const result = $('check-result');
  result.hidden = !state.checked;
  if (state.checked) {
    result.textContent = state.checked.message;
    result.dataset.passed = String(state.checked.passed);
  }
  const next = complete && state.track?.labs.find(candidate =>
    candidate !== state.lab && !state.completed.has(candidate.id) &&
    (!candidate.runtime || state.runtime?.[candidate.runtime]?.ready));
  $('next-exercise').hidden = !next;
  if (next) {
    $('next-exercise').textContent = 'Continue to ' + next.title;
    $('next-exercise').dataset.lab = next.id;
  }
  document.querySelector('.cleanup')?.remove();
  if (state.lab?.cleanup && complete) {
    const cleanup = document.createElement('button');
    cleanup.type = 'button';
    cleanup.className = 'button cleanup';
    cleanup.dataset.cleanup = '';
    cleanup.disabled = state.connection !== 'ready';
    cleanup.innerHTML = item('terminal', 'Insert cleanup command', 15);
    button.after(cleanup);
  }
}

function connection(stateName, text) {
  state.connection = stateName;
  $('connection').dataset.state = stateName;
  $('connection').lastElementChild.textContent = text;
  $('term-engine').dataset.state = stateName;
  $('reconnect').hidden = stateName !== 'closed';
  for (const button of document.querySelectorAll('[data-command], [data-cleanup]')) {
    button.disabled = stateName !== 'ready';
  }
}

const mode = () => state.track?.id === 'linux' ? state.linuxShell : 'host';

function send(message) {
  if (state.socket?.readyState === WebSocket.OPEN && state.connection === 'ready') {
    state.socket.send(JSON.stringify(message));
  }
}

function resize() {
  if (state.tab !== 'terminal' || !$('terminal').offsetWidth) return;
  fit.fit();
  $('term-size').textContent = terminal.cols + ' × ' + terminal.rows;
}

function openTerminal({ demonstrate = false, retry = false } = {}) {
  clearTimeout(state.reconnectTimer);
  state.reconnectTimer = null;
  if (!retry) state.reconnectAttempt = 0;
  const old = state.socket;
  state.socket = null;
  old?.close();
  terminal.reset();
  terminal.clear();
  state.latest = '';
  state.selection = '';
  renderInspector();
  resize();
  const shellMode = mode();
  $('term-mode').textContent = shellMode === 'container' ? 'Ubuntu container' : 'Host shell';
  connection('idle', shellMode === 'container' ? 'Starting Linux shell' : 'Connecting shell');
  const url = new URL('/terminal', location.origin);
  url.protocol = 'ws:';
  url.search = new URLSearchParams({
    lab: state.lab.id, token: state.token, sample: demonstrate ? '1' : '0',
    mode: shellMode, cols: terminal.cols, rows: terminal.rows,
  });
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  state.socket = socket;
  socket.addEventListener('message', event => {
    if (state.socket !== socket) return;
    if (typeof event.data !== 'string') {
      terminal.write(new Uint8Array(event.data));
      return;
    }
    const message = JSON.parse(event.data);
    if (message.type === 'ready') {
      state.reconnectAttempt = 0;
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
      connection('ready', 'Shell connected');
      send({ type: 'resize', cols: terminal.cols, rows: terminal.rows });
    } else if (message.type === 'notice') {
      terminal.writeln('\r\n' + message.message.trim());
    } else if (message.type === 'exit') {
      terminal.writeln(`\r\n[Shell exited${message.code === null ? '' : ' with status ' + message.code}.]`);
    }
  });
  socket.addEventListener('close', () => {
    if (state.socket !== socket) return;
    connection('closed', 'Shell disconnected');
    if (state.reconnectAttempt >= 5) return;
    const attempt = ++state.reconnectAttempt;
    const delay = Math.min(15000, 1000 * 2 ** (attempt - 1));
    connection('idle', `Reconnecting shell (${attempt}/5)…`);
    state.reconnectTimer = setTimeout(() => {
      if (state.socket === socket && state.lab) openTerminal({ retry: true });
    }, delay);
  });
}

function inspect(output) {
  state.selection = output.trim().slice(0, 1400);
  renderInspector();
}

function renderInspector() {
  const view = $('inspection');
  $('clear-inspection').hidden = !state.selection;
  if (!state.selection) {
    view.innerHTML = `<p>Select an error in the terminal to see what happened and what to try next.</p>
      ${state.latest ? '<button class="button inspect-latest" type="button" data-latest>' + item('inspect', 'Explain latest error', 14) + '</button>' : ''}`;
    return;
  }
  const diagnosis = explain(state.selection);
  view.innerHTML = `<h3>${escape(diagnosis?.title || 'Selected terminal output')}</h3>
    <pre class="inspection-output">${escape(state.selection)}</pre>
    <p>${escape(diagnosis?.why || 'This selection does not match a known error. Include the complete error line or check the output just above it.')}</p>
    ${diagnosis ? `<p class="next"><strong>Try this.</strong> ${escape(diagnosis.next)}</p>` : ''}`;
}

terminal.onData(data => send({ type: 'input', data }));
terminal.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }));
terminal.onSelectionChange(() => {
  const selected = terminal.getSelection().trim();
  if (selected) inspect(selected);
});
terminal.onWriteParsed(() => {
  const buffer = terminal.buffer.active;
  if (buffer.type !== 'normal') return;
  const last = Math.min(buffer.length - 1, buffer.baseY + buffer.cursorY);
  const first = Math.max(0, last - 24);
  for (let row = last; row >= first; row--) {
    if (buffer.getLine(row)?.isWrapped) continue;
    let end = row;
    while (end < last && buffer.getLine(end + 1)?.isWrapped) end++;
    const fragments = [];
    for (let i = row; i <= end; i++) {
      fragments.push(buffer.getLine(i)?.translateToString(i === end) || '');
    }
    const text = fragments.join('').trim();
    if (!text || text.startsWith('learner@stacklab:') || !explain(text)) continue;
    if (text !== state.latest) {
      state.latest = text;
      if (!state.selection) renderInspector();
    }
    break;
  }
});
new ResizeObserver(resize).observe($('terminal'));

function showTab(tab, focus = false) {
  state.tab = tab;
  for (const name of ['terminal', 'editor']) {
    const active = name === tab;
    $(name + '-tab').setAttribute('aria-selected', active);
    $(name + '-tab').tabIndex = active ? 0 : -1;
    $(name + '-panel').hidden = !active;
  }
  $('term-tools').hidden = tab !== 'terminal';
  $('workspace-tip').innerHTML = tab === 'terminal'
    ? item('info', 'Type a command or insert one from the guide. Press Enter to run it.', 16)
    : item('info', 'Saved files are available to commands in this lab’s working directory.', 16);
  renderEditorControls();
  if (tab === 'terminal') {
    resize();
    if (focus) terminal.focus();
  } else if (state.lab) {
    refreshFiles({ loadPreferred: true }).catch(error => editorMessage(error.message, 'error'));
  }
}

function insertCommand(command) {
  showTab('terminal', true);
  if (state.connection !== 'ready') return;
  terminal.paste(command);
  $('terminal-panel').scrollIntoView({block:'nearest'});
}

function chooseLab(id) {
  const track = state.tracks.find(track => track.labs.some(lab => lab.id === id));
  const lab = track?.labs.find(lab => lab.id === id);
  if (!lab || lab === state.lab) return;
  recordActivity('Opened exercise', lab);
  state.track = track;
  state.lab = lab;
  state.expandedTracks.add(track.id);
  state.checked = null;
  state.checking = false;
  state.selection = '';
  state.latest = '';
  state.files = [];
  state.file = null;
  state.editorVersion++;
  renderNavigation();
  renderLab();
  renderFiles();
  renderEditor();
  showTab('terminal');
  const demo = Boolean(lab.sample && !state.demoPlayed);
  if (demo) state.demoPlayed = true;
  openTerminal({ demonstrate: demo });
  closeSidebar();
  window.scrollTo(0, 0);
  document.title = lab.title + ' · Stacklab';
}

function selectLab(id) {
  if (state.lab?.id === id) return closeSidebar();
  history.pushState(null, '', '#' + id);
  chooseLab(id);
}

function closeSidebar() {
  const wasOpen = $('sidebar').dataset.open === 'true';
  $('sidebar').dataset.open = 'false';
  $('nav-toggle').setAttribute('aria-expanded', 'false');
  if (wasOpen && matchMedia('(max-width: 790px)').matches && $('sidebar').contains(document.activeElement)) {
    $('nav-toggle').focus();
  }
}

const setupLinks = {
  docker: ['Set up Docker', 'https://docs.docker.com/get-started/get-docker/'],
  kube: ['Create a cluster with kind', 'https://kind.sigs.k8s.io/docs/user/quick-start/'],
  git: ['Install Git', 'https://git-scm.com/install/'],
  act: ['Install act', 'https://nektosact.com/installation/index.html'],
};

function renderEnvironment() {
  const { runtime } = state;
  const details = $('environment-details');
  if (!runtime) {
    details.textContent = 'Checking installed tools…';
    return;
  }
  const platformNames = { darwin: 'Mac', linux: 'Linux', win32: 'Windows' };
  const platform = platformNames[runtime.platform] || runtime.platform;
  const selectedPlatform = state.platformView || runtime.platform;
  const selectedLabel = platformNames[selectedPlatform] || selectedPlatform;
  const platformGuidance = {
    darwin: 'Use Stacklab.command or ./stacklab. The host terminal uses Bash and Python through a native macOS pseudoterminal.',
    linux: 'Use ./stacklab from a terminal. The host terminal uses Bash and Python through a native Linux pseudoterminal.',
    win32: 'Use stacklab.cmd or stacklab.ps1 from PowerShell. The host terminal uses PowerShell; install WSL 2 with Ubuntu for Linux-oriented command-line work.',
  }[selectedPlatform] || 'Choose a platform to view its setup guidance.';
  const platformToggle = `<div class="platform-picker" role="group" aria-label="Platform setup view">
    ${Object.entries(platformNames).map(([key, label]) => `<button type="button" class="platform-choice" data-platform-view="${key}" aria-pressed="${key === selectedPlatform}">${label}</button>`).join('')}
  </div><p class="platform-note">Showing <strong>${escape(selectedLabel)}</strong> setup guidance. Detected host: <strong>${escape(platform)}</strong>.</p>
  <p class="platform-guidance">${escape(platformGuidance)}</p>`;
  const row = (key, label, detail) => {
    const status = runtime[key];
    const link = setupLinks[key];
    return `<div class="runtime-row"><strong>${escape(label)}</strong>
      <span class="runtime-tag" data-ready="${status.ready}">${status.ready ? 'Ready' : 'Unavailable'}</span>
      <p>${escape(detail || status.output || status.message || 'Local command available.')}</p>
      ${!status.ready && link ? `<a href="${link[1]}" target="_blank" rel="noreferrer">${link[0]}</a>` : ''}
    </div>`;
  };
  details.innerHTML = platformToggle + row('shell', runtime.shell.label || 'Host shell', runtime.shell.ready ? `Interactive ${runtime.shell.label || 'host'} terminal` : null) +
    row('docker', 'Docker Engine') + row('compose', 'Docker Compose') +
    row('kube', 'Kubernetes', 'Practice context ' + runtime.kubeContext + (runtime.kube.ready ? '' : ' · ' + runtime.kube.message)) +
    row('git', 'Git') + row('act', 'act with Docker', runtime.act.ready ? runtime.act.output : 'Install act and start Docker to run GitHub Actions jobs locally.') +
    `<div class="environment-switch"><strong>Linux container shell</strong>
      <p>${runtime.container
        ? 'Use an Ubuntu container for Linux labs. The lab files are mounted in /workspace. Switching restarts the current Linux shell.'
        : 'Start a local Docker engine to use an Ubuntu shell. Linux command basics can run in the host shell now.'}</p>
      <button class="button" id="switch-mode" type="button" ${runtime.container || state.linuxShell === 'container' ? '' : 'disabled'}>${state.linuxShell === 'container' ? 'Use host shell' : 'Use Ubuntu shell'}</button>
    </div>`;
}

async function refreshEnvironment() {
  $('refresh-environment').disabled = true;
  try {
    state.runtime = await api('environment');
    const platform = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }[state.runtime.platform] || state.runtime.platform;
    $('platform').textContent = platform + ' · Host shell';
    renderRuntimeBanner();
    renderCheck();
    renderEnvironment();
    if ($('library').open) renderLibrary();
  } catch (error) {
    $('platform').textContent = 'Connection check failed';
    $('environment-details').textContent = error.message;
  } finally {
    $('refresh-environment').disabled = false;
  }
}

function showEnvironment() {
  renderEnvironment();
  $('environment-dialog').showModal();
  if (!state.runtime && !$('refresh-environment').disabled) refreshEnvironment();
}

const editor = $('editor');
const yaml = name => /\.ya?ml$/i.test(name || '');
const fileKey = name => state.lab.id + '/' + name;
const activeDraft = () => state.lab && state.file ? state.drafts.get(fileKey(state.file)) : null;
const isDirty = draft => draft && draft.content !== draft.saved;

function renderFiles() {
  const files = $('files');
  const names = [...new Set([...state.files, ...(state.file ? [state.file] : [])])].sort();
  files.innerHTML = '<option value="">Choose a file</option>' + names.map(name => {
    const changed = isDirty(state.drafts.get(fileKey(name)));
    return `<option value="${escape(name)}">${escape(name)}${changed ? ' •' : ''}</option>`;
  }).join('');
  files.value = state.file || '';
}

function editorMessage(message, type = 'info', issues = []) {
  const feedback = $('editor-feedback');
  feedback.hidden = !message && !issues.length;
  feedback.dataset.state = type;
  feedback.innerHTML = (message ? '<div>' + escape(message) + '</div>' : '') + issues.map(issue =>
    `<button type="button" data-line="${issue.line}" data-column="${issue.column}">Line ${issue.line}, column ${issue.column} · ${escape(issue.message)}</button>`
  ).join('');
}

function styledLine(line, name) {
  if (/^\s*#/.test(line)) return '<span class="token-comment">' + escape(line) + '</span>';
  if (!yaml(name)) {
    if (/^Dockerfile/i.test(name)) return escape(line).replace(/^(\s*)([A-Z]+)\b/, '$1<span class="token-command">$2</span>');
    return escape(line);
  }
  const split = /^(\s*(?:-\s+)?)([^\s:#][^:#]*?)(:)(?=\s|$)(.*)$/.exec(line);
  if (!split) return escape(line);
  const [, indent, key, colon, raw] = split;
  const klass = /^\s*(?:true|false|null|\d+(?:\.\d+)?)\s*$/.test(raw) ? 'token-number' :
    /^\s*['"]/.test(raw) ? 'token-string' : null;
  return escape(indent) + '<span class="token-key">' + escape(key) + '</span>' + colon +
    (klass ? '<span class="' + klass + '">' + escape(raw) + '</span>' : escape(raw));
}

function syncScroll() {
  $('highlight').scrollTop = editor.scrollTop;
  $('highlight').scrollLeft = editor.scrollLeft;
  $('line-numbers').scrollTop = editor.scrollTop;
}

function highlight() {
  const lines = editor.value.split('\n');
  $('line-numbers').textContent = lines.map((_, index) => index + 1).join('\n') + '\n';
  $('highlight').innerHTML = lines.map(line => styledLine(line, state.file)).join('\n') + '\n';
  syncScroll();
}

function renderEditorControls() {
  const draft = activeDraft();
  $('save-file').disabled = !isDirty(draft) || state.saving;
  $('save-file').innerHTML = item('save', state.saving ? 'Saving…' : 'Save', 14);
  $('validate-file').hidden = !yaml(state.file);
  $('validate-file').disabled = !draft || !yaml(state.file);
  $('file-status').hidden = state.tab !== 'editor' || !draft;
  $('file-status').textContent = isDirty(draft) ? 'Unsaved changes' : 'Saved on disk';
  $('save-file').title = 'Save file (Ctrl+S or ⌘S)';
}

function renderEditor() {
  const draft = activeDraft();
  $('editor-surface').hidden = !draft;
  $('editor-empty').hidden = Boolean(draft);
  editor.value = draft?.content || '';
  editor.scrollTop = 0;
  editor.scrollLeft = 0;
  editorMessage('');
  highlight();
  renderEditorControls();
}

async function loadEditorFile(name, reload = false) {
  const version = ++state.editorVersion;
  const currentLab = state.lab.id;
  if (!name) {
    state.file = null;
    renderFiles();
    renderEditor();
    return;
  }
  const key = fileKey(name);
  let draft = state.drafts.get(key);
  try {
    if (!draft || reload || !isDirty(draft)) {
      const file = await api('file', { lab: currentLab, name });
      if (version !== state.editorVersion) return;
      draft = { ...file, saved: file.content };
      state.drafts.set(key, draft);
    }
    if (version !== state.editorVersion) return;
    state.file = name;
    renderFiles();
    renderEditor();
  } catch (error) {
    if (version !== state.editorVersion) return;
    if (error.message === 'This file is missing.') {
      state.drafts.delete(key);
      state.files = state.files.filter(file => file !== name);
      if (state.file === name) state.file = null;
      renderFiles();
      renderEditor();
      editorMessage('That file is no longer in this workspace. Choose another file.', 'info');
      return;
    }
    renderFiles();
    editorMessage(error.message, 'error');
  }
}

async function refreshFiles({ loadPreferred = false, reload = false } = {}) {
  const lab = state.lab;
  if (!lab) return;
  const { files } = await api('files', { lab: lab.id });
  if (lab !== state.lab) return;
  state.files = files;
  if (loadPreferred && !state.file) {
    const preferred = files.includes(lab.openFile) ? lab.openFile : files[0];
    if (preferred) return loadEditorFile(preferred);
  }
  if (reload && state.file && files.includes(state.file)) return loadEditorFile(state.file, true);
  if (reload && state.file && !files.includes(state.file)) {
    state.drafts.delete(fileKey(state.file));
    state.file = null;
    renderEditor();
    editorMessage('The selected file was removed on disk.', 'error');
  }
  renderFiles();
}

async function save() {
  const draft = activeDraft();
  if (!isDirty(draft) || state.saving) return;
  const lab = state.lab;
  const file = state.file;
  const content = draft.content;
  state.saving = true;
  renderEditorControls();
  try {
    const result = await api('file', { lab: lab.id, method: 'PUT', data: { name: file, content, base: draft.revision } });
    recordActivity('Saved a file', lab);
    draft.saved = content;
    draft.revision = result.revision;
    if (state.lab === lab && state.file === file) editorMessage('Saved to ' + file, 'success');
  } catch (error) {
    if (state.lab === lab && state.file === file) editorMessage(error.message, 'error');
  } finally {
    state.saving = false;
    renderEditorControls();
    renderFiles();
  }
}

async function validate() {
  const draft = activeDraft();
  if (!draft || !yaml(state.file)) return;
  const content = draft.content;
  $('validate-file').disabled = true;
  try {
    const result = await api('validate', { lab: state.lab.id, method: 'POST', data: { content } });
    if (activeDraft() !== draft || draft.content !== content) return;
    editorMessage(result.valid ? 'Valid YAML · ' + count(result.documents, 'document') : 'YAML syntax issues', result.valid ? 'success' : 'error', result.issues);
  } catch (error) {
    if (activeDraft() === draft) editorMessage(error.message, 'error');
  } finally {
    renderEditorControls();
  }
}

async function checkCurrentLab() {
  const lab = state.lab;
  if (!lab || state.checking) return;
  state.checking = true;
  state.checked = null;
  renderCheck();
  try {
    const result = await api('check', { lab: lab.id, method: 'POST' });
    const record = recordFor(lab.id);
    record.attempts += 1;
    const firstPass = result.passed && !record.passedAt;
    if (firstPass) {
      record.passedAt = Date.now();
      record.firstTry = record.attempts === 1 && record.hints === 0 && record.answers === 0;
      record.strong = record.firstTry;
      scheduleRecall(lab.id);
    }
    state.records.set(lab.id, record);
    recordActivity(result.passed ? (record.firstTry ? 'Passed check without help' : 'Passed check') : 'Attempted check', lab);
    if (result.passed) {
      state.completed.add(lab.id);
      queueStateSave();
      renderNavigation();
    }
    if (lab === state.lab) state.checked = result;
  } catch (error) {
    if (lab === state.lab) state.checked = { passed: false, message: error.message };
  } finally {
    if (lab === state.lab) {
      state.checking = false;
      renderCheck();
    }
  }
}

async function resetCurrentLab() {
  const lab = state.lab;
  if (!lab || state.saving) return;
  if (!window.confirm(`Reset “${lab.title}” to its starter files? Your completion history will be kept, but all lab workspace changes will be lost.`)) return;
  clearTimeout(state.reconnectTimer);
  state.reconnectTimer = null;
  state.socket?.close();
  state.socket = null;
  try {
    await api('reset', { lab: lab.id, method: 'POST', data: {} });
    state.checked = null;
    state.checking = false;
    state.files = [];
    state.file = null;
    for (const key of [...state.drafts.keys()]) if (key.startsWith(lab.id + '/')) state.drafts.delete(key);
    state.editorVersion++;
    renderLab();
    renderFiles();
    renderEditor();
    editorMessage('Lab reset to its starter files.', 'success');
    refreshFiles({ loadPreferred: state.tab === 'editor' }).catch(error => editorMessage(error.message, 'error'));
    openTerminal();
  } catch (error) {
    state.checked = { passed: false, message: error.message };
    renderCheck();
  }
}

function showFileDialog() {
  $('new-file-form').reset();
  $('new-file-error').hidden = true;
  $('file-dialog').showModal();
  $('new-file-name').focus();
}

function storedList(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
const activityKey = 'stacklab.activity.v1';
const learnedKey = 'stacklab.memorized.v1';
function recordActivity(action, lab) {
  const entry = { action, id: lab.id, title: lab.title, at: Date.now() };
  state.activity = [entry, ...state.activity].slice(0, 300);
  queueStateSave();
}

const recallHours = [24, 72, 168, 336, 720];
function recallPool() {
  return state.recallQuestions.filter(question => state.completed.has(question.id));
}
function activeRecall() {
  const pool = recallPool();
  const due = pool.find(question => (state.reviews.get(question.id)?.due || 0) <= Date.now());
  return pool.find(question => question.id === state.recallActive) || due || pool[0] || null;
}
function renderActivity() {
  const activity = state.activity;
  const today = new Date().toDateString();
  const todayCount = activity.filter(entry => new Date(entry.at).toDateString() === today).length;
  const pool = recallPool();
  const due = pool.filter(question => (state.reviews.get(question.id)?.due || 0) <= Date.now()).length;
  const question = activeRecall();
  const isDue = question && (state.reviews.get(question.id)?.due || 0) <= Date.now();
  const card = question ? `<section class="recall-card" aria-label="Delayed recall practice">
    <div class="recall-meta"><small>${isDue ? 'Due now' : 'Extra practice'} · ${escape(question.title)}</small><button class="button" type="button" data-recall-skip>Next question</button></div>
    <p>${escape(question.question)}</p>
    <textarea id="recall-answer" rows="3" aria-label="Your answer" placeholder="Explain it in your own words"></textarea>
    <div class="recall-actions"><button class="button primary-light" type="button" data-recall-check="${escape(question.id)}">Check recall</button><button class="button" type="button" data-recall-open="${escape(question.id)}">Open lab</button></div>
    <p id="recall-feedback" class="recall-feedback" hidden></p>
  </section>` : '<p class="study-summary">Complete a lab with a recall prompt to start spaced practice.</p>';
  $('study-content').innerHTML = `<div class="study-summary">${todayCount} actions today · ${state.completed.size} exercises completed · ${due} recall due</div>` +
    card + activity.map(entry => `<button class="exercise-row" data-resume="${escape(entry.id)}"><span><small>${escape(entry.action)} · ${escape(new Date(entry.at).toLocaleString())}</small><strong>${escape(entry.title)}</strong></span><span>Open</span></button>`).join('');
}
function openStudy(view) {
  closeSidebar();
  const bank = view === 'bank';
  $('study-title').textContent = bank ? 'Command bank' : 'Activity tracker';
  $('study-description').textContent = bank ? 'Recall the command, then reveal it and mark what you know.' : 'Recent actions and delayed recall practice.';
  $('bank-filters').hidden = !bank;
  if (bank) renderBank();
  else renderActivity();
  $('study').showModal();
}
function renderBank() {
  const learned = state.memorized;
  const query = $('bank-search').value.toLowerCase().trim();
  const filter = $('bank-filter').value;
  const rows = commands.map(([topic, prompt, example, note, practice], index) => {
    const known = learned.has(example);
    const kind = /&&|\|/.test(example) ? 'chain' : 'single';
    if ($('bank-kind').value && $('bank-kind').value !== kind) return '';
    if ((filter === 'learned' && !known) || (filter === 'practice' && known) ||
        ![topic,prompt,example,note].join(' ').toLowerCase().includes(query)) return '';
    return `<details class="command-card"><summary><small>${escape(topic)}${kind === 'chain' ? ' · Command chain' : ''}${known ? ' · Memorized' : ''}</small>${escape(prompt)}</summary>
      <code>${escape(example)}</code><p>${escape(note)}</p><button class="button" data-copy-command="${index}">Copy command</button> ${practice ? '<button class="button" data-resume="'+escape(practice)+'">Open related exercise</button> ' : ''}<button class="button" data-memorize="${index}">${known ? 'Practice again' : 'Mark memorized'}</button></details>`;
  }).join('');
  $('study-content').innerHTML = `<div class="study-summary">${learned.size} of ${commands.length} commands memorized</div>` + (rows || '<p class="study-summary">No commands match this filter.</p>');
}
$('bank-search').oninput = renderBank;
$('bank-filter').onchange = renderBank;
$('bank-kind').onchange = renderBank;
$('study-content').addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-copy-command')) {
    const example = commands[Number(button.dataset.copyCommand)][2];
    try {
      await navigator.clipboard.writeText(example);
      button.textContent = 'Copied';
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(button.closest('details').querySelector('code'));
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Selected · press Ctrl+C or ⌘C';
    }
  }
  if (button.hasAttribute('data-recall-check')) {
    const id = button.dataset.recallCheck;
    const answer = $('recall-answer')?.value || '';
    try {
      const result = await api('recall/check', { method: 'POST', data: { lab: id, answer } });
      const review = state.reviews.get(id) || { due: 0, stage: 0, last: 0 };
      review.stage = result.passed ? Math.min(review.stage + 1, recallHours.length - 1) : 0;
      review.due = Date.now() + recallHours[review.stage] * 60 * 60 * 1000;
      review.last = Date.now();
      state.reviews.set(id, review);
      const record = recordFor(id);
      record.strong = result.passed;
      state.records.set(id, record);
      queueStateSave();
      const feedback = $('recall-feedback');
      if (feedback) {
        feedback.hidden = false;
        feedback.dataset.passed = String(result.passed);
        feedback.textContent = result.passed
          ? `${result.message} Next review in ${recallHours[review.stage]} hours.`
          : `${result.message} Try again tomorrow.`;
      }
      renderNavigation();
    } catch (error) {
      const feedback = $('recall-feedback');
      if (feedback) { feedback.hidden = false; feedback.dataset.passed = 'false'; feedback.textContent = error.message; }
    }
    return;
  }
  if (button.hasAttribute('data-recall-skip')) {
    const pool = recallPool();
    const current = activeRecall()?.id;
    const index = pool.findIndex(question => question.id === current);
    state.recallActive = pool[(index + 1) % pool.length]?.id || '';
    renderActivity();
    return;
  }
  if (button.dataset.recallOpen) {
    $('study').close();
    selectLab(button.dataset.recallOpen);
    return;
  }
  if (button.dataset.resume) {
    $('study').close();
    selectLab(button.dataset.resume);
  }
  if (button.hasAttribute('data-memorize')) {
    const example = commands[Number(button.dataset.memorize)][2];
    if (state.memorized.has(example)) state.memorized.delete(example);
    else state.memorized.add(example);
    queueStateSave();
    renderBank();
  }
});

let libraryPage = 0;
const pageSize = 12;

function openLibrary(trackId = '') {
  $('lib-track').innerHTML = '<option value="">All tracks</option>' + state.tracks.map(track =>
    `<option value="${track.id}">${escape(track.title)}</option>`).join('');
  $('lib-track').value = trackId;
  $('lib-search').value = '';
  $('lib-status').value = '';
  $('lib-level').value = '';
  $('lib-ready').checked = false;
  libraryPage = 0;
  renderLibrary();
  $('library').showModal();
  $('lib-search').focus();
}

function renderLibrary() {
  const query = $('lib-search').value.trim().toLowerCase().split(/\s+/);
  const status = $('lib-status').value;
  const results = [];
  for (const track of state.tracks) {
    if ($('lib-track').value && track.id !== $('lib-track').value) continue;
    for (const lab of track.labs) {
      if ($('lib-level').value && $('lib-level').value !== lab.level) continue;
      if ($('lib-ready').checked && lab.runtime && !state.runtime?.[lab.runtime]?.ready) continue;
      const done = state.completed.has(lab.id);
      if (status === 'done' && !done || status === 'open' && done) continue;
      const text = [track.title, lab.topic, lab.title, lab.description].join(' ').toLowerCase();
      if (query.every(word => text.includes(word))) results.push({ track, lab, done });
    }
  }
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  libraryPage = Math.min(libraryPage, pages - 1);
  const start = libraryPage * pageSize;
  $('lib-count').textContent = results.length ? `Showing ${start+1}–${Math.min(start+pageSize,results.length)} of ${results.length.toLocaleString()} exercises` : 'No exercises match these filters.';
  $('lib-results').innerHTML = results.slice(start,start+pageSize).map(({ track, lab, done }) =>
    `<button class="exercise-row" data-exercise="${lab.id}"><span><small>${escape(track.title)} · ${escape(lab.topic || 'Guided lab')} · ${escape(lab.level)}</small><strong>${escape(lab.title)}</strong></span><span class="exercise-meta"><span class="runtime-chip" data-ready="${lab.runtime ? Boolean(state.runtime?.[lab.runtime]?.ready) : true}">${lab.runtime ? (state.runtime ? (state.runtime[lab.runtime]?.ready ? 'Ready' : 'Unavailable') : 'Checking') : 'Host ready'}</span><span>${done ? 'Completed' : lab.minutes+' min'}</span></span></button>`).join('');
  $('lib-results').scrollTop = 0;
  $('lib-page').textContent = `Page ${libraryPage+1} of ${pages}`;
  $('lib-prev').disabled = !libraryPage;
  $('lib-next').disabled = libraryPage >= pages-1;
}
for (const id of ['lib-search','lib-track','lib-status','lib-level','lib-ready']) {
  $(id).addEventListener('input', () => { libraryPage = 0; renderLibrary(); });
}
$('lib-reset').onclick = () => {
  for (const id of ['lib-search','lib-track','lib-status','lib-level']) $(id).value = '';
  $('lib-ready').checked = false;
  libraryPage = 0;
  renderLibrary();
  $('lib-search').focus();
};
$('lib-prev').onclick = () => { libraryPage--; renderLibrary(); };
$('lib-next').onclick = () => { libraryPage++; renderLibrary(); };

const staticIcons = {
  'progress-icon': ['layers', 15], 'local-icon': ['server', 16], 'local-chevron': ['chevron', 13],
  'crumb-sep': ['chevron', 13], 'nav-toggle': ['panel', 18], 'clear-term': ['trash', 16],
  'restart-term': ['refresh', 17], 'file-icon': ['file', 15], 'file-select-icon': ['down', 13],
  'reload-files': ['refresh', 15], 'new-file': ['plus', 18], 'editor-empty-icon': ['file', 31],
  'guide-icon': ['list', 17], 'inspect-icon': ['inspect', 17], 'clear-inspection': ['x', 15],
};
for (const [id, [name, size]] of Object.entries(staticIcons)) $(id).innerHTML = icon(name, size);
$('terminal-tab').innerHTML = item('terminal', 'Terminal', 17);
$('editor-tab').innerHTML = item('code', 'Editor', 16);
$('environment-button').innerHTML = item('settings', 'Environment', 17);
for (const button of document.querySelectorAll('.dialog-close.icon-button')) button.innerHTML = icon('x', 17);

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.study) openStudy(button.dataset.study);
  if (button.hasAttribute('data-library')) openLibrary(button.dataset.library);
  if (button.dataset.exercise) {
    $('library').close();
    selectLab(button.dataset.exercise);
  }
  if (button.hasAttribute('data-environment')) showEnvironment();
  if (button.dataset.platformView) {
    state.platformView = button.dataset.platformView;
    try { localStorage.setItem(platformViewKey, state.platformView); } catch {}
    renderEnvironment();
  }
  if (button.id === 'reset-lab') resetCurrentLab();
  if (button.dataset.track) {
    const track = state.tracks.find(track => track.id === button.dataset.track);
    if (state.track !== track) {
      const next = track.labs.find(lab => !state.completed.has(lab.id)) || track.labs[0];
      state.expandedTracks.add(track.id);
      selectLab(next.id);
    } else {
      const expanded = state.expandedTracks.has(track.id);
      if (expanded) state.expandedTracks.delete(track.id);
      else state.expandedTracks.add(track.id);
      renderNavigation();
    }
  }
  if (button.dataset.lab) selectLab(button.dataset.lab);
  if (button.dataset.reveal) {
    const kind = button.dataset.reveal;
    const open = button.getAttribute('aria-expanded') !== 'true';
    const panelAttribute = kind === 'hints' ? 'data-hint-panel' : 'data-answer-panel';
    const toggleAttribute = kind === 'hints' ? 'data-hint' : 'data-answer';
    const panels = document.querySelectorAll(`[${panelAttribute}]`);
    const revealed = open ? [...panels].filter(panel => panel.hidden).length : 0;
    panels.forEach(panel => { panel.hidden = !open; });
    document.querySelectorAll(`[${toggleAttribute}]`).forEach(toggle => {
      toggle.setAttribute('aria-expanded', String(open));
      if (kind === 'hints') toggle.textContent = open ? 'Hide hint' : 'Small hint';
      if (kind === 'answers') toggle.textContent = open ? 'Hide answer' : 'Show answer';
    });
    button.setAttribute('aria-expanded', String(open));
    button.textContent = kind === 'hints'
      ? (open ? 'Hide all hints' : 'Show all hints')
      : (open ? 'Hide all answers' : 'Show all answers');
    if (revealed) noteHelp(kind === 'hints' ? 'hints' : 'answers', revealed);
  }
  if (button.hasAttribute('data-hint')) {
    const panel = document.getElementById(`hint-${button.dataset.hint}`);
    if (panel) {
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.textContent = open ? 'Hide hint' : 'Small hint';
      if (open) noteHelp('hints');
    }
  }
  if (button.hasAttribute('data-answer')) {
    const panel = document.getElementById(`answer-${button.dataset.answer}`);
    if (panel) {
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.textContent = open ? 'Hide answer' : 'Show answer';
      if (open) noteHelp('answers');
    }
  }
  if (button.hasAttribute('data-command')) insertCommand(state.lab.steps[Number(button.dataset.command)].command);
  if (button.hasAttribute('data-edit')) {
    showTab('editor');
    $('editor-panel').scrollIntoView({block:'nearest'});
  }
  if (button.dataset.jump) {
    const heading = $(button.dataset.jump);
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'center'});
  }
  if (button.hasAttribute('data-latest')) inspect(state.latest);
  if (button.hasAttribute('data-cleanup')) insertCommand(state.lab.cleanup);
  if (button.classList.contains('dialog-close')) button.closest('dialog').close();
  if (button.id === 'switch-mode') {
    state.linuxShell = state.linuxShell === 'container' ? 'host' : 'container';
    if (state.track.id === 'linux') openTerminal();
    $('environment-dialog').close();
  }
  if (button.dataset.line) {
    const lines = editor.value.split('\n');
    const row = Math.min(lines.length - 1, Number(button.dataset.line) - 1);
    const start = lines.slice(0, row).reduce((length, line) => length + line.length + 1, 0);
    const column = Math.min(lines[row].length, Number(button.dataset.column) - 1);
    editor.focus();
    editor.setSelectionRange(start + column, start + column);
    editor.scrollTop = row * parseFloat(getComputedStyle(editor).lineHeight);
    syncScroll();
  }
});
$('nav-toggle').addEventListener('click', () => {
  const open = $('sidebar').dataset.open !== 'true';
  $('sidebar').dataset.open = String(open);
  $('nav-toggle').setAttribute('aria-expanded', String(open));
  if (open) $('sidebar').querySelector('a, button')?.focus();
});
$('main').addEventListener('click', closeSidebar);
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('sidebar').dataset.open === 'true') {
    event.preventDefault();
    closeSidebar();
  }
});
$('terminal-tab').addEventListener('click', () => showTab('terminal', true));
$('editor-tab').addEventListener('click', () => showTab('editor'));
document.querySelector('.work-tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const tab = event.key === 'Home' ? 'terminal' : event.key === 'End' ? 'editor' :
    state.tab === 'terminal' ? 'editor' : 'terminal';
  showTab(tab);
  $(tab + '-tab').focus();
});
$('expand-workspace').addEventListener('click', event => {
  const expanded = document.querySelector('.app').classList.toggle('expanded');
  const button = event.currentTarget;
  button.textContent = expanded ? 'Restore' : 'Expand';
  button.title = expanded ? 'Restore workspace layout' : 'Expand workspace';
  button.setAttribute('aria-pressed', String(expanded));
  resize();
});

$('clear-term').addEventListener('click', () => {
  terminal.clear();
  terminal.focus();
});
for (const id of ['restart-term', 'reconnect']) {
  $(id).addEventListener('click', () => {
    if (!state.lab) return;
    openTerminal();
    terminal.focus();
  });
}
$('clear-inspection').addEventListener('click', () => {
  terminal.clearSelection();
  state.selection = '';
  renderInspector();
});
$('check-lab').addEventListener('click', checkCurrentLab);
$('refresh-environment').addEventListener('click', refreshEnvironment);
$('files').addEventListener('change', event => loadEditorFile(event.target.value));
$('reload-files').addEventListener('click', () => {
  if (isDirty(activeDraft()) && !window.confirm('Discard unsaved changes to this file and reload it from disk?')) return;
  refreshFiles({ reload: true, loadPreferred: true }).catch(error => editorMessage(error.message, 'error'));
});
$('new-file').addEventListener('click', showFileDialog);
$('empty-new-file').addEventListener('click', showFileDialog);
$('new-file-form').addEventListener('submit', async event => {
  event.preventDefault();
  const lab = state.lab;
  const name = $('new-file-name').value.trim();
  const button = $('create-file');
  const feedback = $('new-file-error');
  button.disabled = true;
  feedback.hidden = true;
  try {
    const file = await api('file', { lab: lab.id, method: 'PUT', data: { name, content: '', base: null } });
    if (lab !== state.lab) return;
    state.drafts.set(fileKey(name), { ...file, content: '', saved: '' });
    state.file = name;
    state.files = [...new Set([...state.files, name])];
    $('file-dialog').close();
    renderFiles();
    renderEditor();
    editor.focus();
  } catch (error) {
    feedback.hidden = false;
    feedback.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
editor.addEventListener('input', () => {
  const draft = activeDraft();
  if (!draft) return;
  const wasDirty = isDirty(draft);
  draft.content = editor.value;
  if (wasDirty !== isDirty(draft)) renderFiles();
  editorMessage('');
  renderEditorControls();
  highlight();
});
editor.addEventListener('scroll', syncScroll);
editor.addEventListener('keydown', event => {
  if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
    editor.dispatchEvent(new Event('input'));
  }
  if (event.key === 'Escape') $('editor-tab').focus();
});
$('save-file').addEventListener('click', save);
$('validate-file').addEventListener('click', validate);
window.addEventListener('keydown', event => {
  if (state.tab === 'editor' && event.key.toLowerCase() === 's' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    save();
  }
});
window.addEventListener('beforeunload', event => {
  if ([...state.drafts.values()].some(isDirty)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener('hashchange', () => chooseLab(location.hash.slice(1) || 'missing-file'));

try {
  const session = await api('session');
  state.token = session.token;
  state.tracks = session.tracks;
  state.profileId = session.profileId;
  await loadLearnerState(session.profileId);
  state.recallQuestions = await api('recall');
  const recent = state.activity.find(entry => entry?.id);
  chooseLab(location.hash.slice(1) || recent?.id || 'missing-file');
  if (!state.lab) chooseLab('missing-file');
  refreshEnvironment();
} catch (error) {
  $('lab-title').textContent = 'Workspace unavailable';
  $('lab-description').textContent = error.message;
  connection('closed', 'Shell disconnected');
}
