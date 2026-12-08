import { checkExercise } from './lib/exercises.mjs';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { databaseUrl, ensureProfile, getLearnerState, initDb, saveLearnerState } from './lib/db.mjs';
import { labs, tracks } from './lib/labs.mjs';
import { gradeRecall, recall } from './lib/recall.mjs';
import { checkLab, environment, kubeContext } from './lib/checks.mjs';
import { listFiles, loadFile, maxFileBytes, prepare, RequestError, resetWorkspace, saveFile, syncWorkspace, yamlDiagnostics } from './lib/workspace.mjs';

const port = Number(process.env.PORT || 4173);
const host = '127.0.0.1';
const windows = process.platform === 'win32';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
try {
  await initDb();
} catch (error) {
  const target = new URL(databaseUrl);
  console.error(`PostgreSQL is not reachable at ${target.host}${target.pathname}.`);
  console.error('Start it with: docker compose up -d postgres');
  console.error(error.message);
  process.exit(1);
}
const allowedHosts = new Set([`${host}:${port}`, `localhost:${port}`]);
const originFor = req => `http://${req.headers.host}`;
const isLocal = req => allowedHosts.has(req.headers.host);
const profileCookie = 'stacklab_profile';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return ''; }
  }
  return '';
}
function setProfileCookie(res, profileId) {
  res.setHeader('Set-Cookie', `${profileCookie}=${profileId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
}
async function profileFor(req, res) {
  const existing = readCookie(req, profileCookie);
  const profileId = uuidPattern.test(existing) ? existing : randomUUID();
  await ensureProfile(profileId);
  if (profileId !== existing) setProfileCookie(res, profileId);
  return profileId;
}
function normalizeState(body) {
  const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
  const list = (value, limit) => Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, limit) : [];
  const number = (value, max) => Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
  const flag = value => value === true;
  const key = value => typeof value === 'string' ? value.slice(0, 180) : '';
  const map = (value, limit, normalize) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).slice(0, limit)
      .filter(([name]) => key(name) === name && name.length > 0)
      .map(([name, entry]) => [name, normalize(entry && typeof entry === 'object' ? entry : {})]));
  };
  const records = map(body?.records, 1100, entry => ({
    attempts: number(entry.attempts, 10000),
    hints: number(entry.hints, 10000),
    answers: number(entry.answers, 10000),
    firstTry: flag(entry.firstTry),
    strong: flag(entry.strong),
    passedAt: number(entry.passedAt, Number.MAX_SAFE_INTEGER),
  }));
  const reviews = map(body?.reviews, 1100, entry => ({
    due: number(entry.due, Number.MAX_SAFE_INTEGER),
    stage: number(entry.stage, 5),
    last: number(entry.last, Number.MAX_SAFE_INTEGER),
  }));
  const activity = Array.isArray(body?.activity)
    ? body.activity.filter(entry => entry && typeof entry === 'object' &&
        typeof entry.action === 'string' && typeof entry.id === 'string' && typeof entry.title === 'string')
      .slice(0, 300)
      .map(entry => ({
        action: text(entry.action, 120),
        id: text(entry.id, 180),
        title: text(entry.title, 300),
        at: Number.isFinite(entry.at) ? entry.at : Date.now(),
      }))
    : [];
  const appearance = {};
  for (const key of ['mode', 'accent', 'terminal']) {
    if (typeof body?.appearance?.[key] === 'string') appearance[key] = text(body.appearance[key], 40);
  }
  return {
    completed: list(body?.completed, 5000),
    appearance,
    activity,
    memorized: list(body?.memorized, 2000),
    records,
    reviews,
  };
}
const token = randomBytes(32).toString('hex');
const bridge = fileURLToPath(new URL('./lib/terminal_bridge.py', import.meta.url));
const windowsBridge = fileURLToPath(new URL('./lib/terminal_bridge.mjs', import.meta.url));
const rcFile = fileURLToPath(new URL('./lib/bashrc', import.meta.url));
const server = createServer(handle);
const wss = new WebSocketServer({ noServer: true, maxPayload: 160 * 1024, perMessageDeflate: false });
const staticFiles = new Map([
  ['/study.js', ['public/study.js', 'text/javascript; charset=utf-8']],
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/icons.js', ['public/icons.js', 'text/javascript; charset=utf-8']],
  ['/errors.js', ['public/errors.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['public/styles.css', 'text/css; charset=utf-8']],
  ['/vendor/xterm.js', ['node_modules/@xterm/xterm/lib/xterm.js', 'text/javascript; charset=utf-8']],
  ['/vendor/xterm.css', ['node_modules/@xterm/xterm/css/xterm.css', 'text/css; charset=utf-8']],
  ['/vendor/fit.js', ['node_modules/@xterm/addon-fit/lib/addon-fit.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['public/favicon.svg', 'image/svg+xml']],
]);
const catalog = tracks.map(track => ({
  ...track,
  labs: track.labs.map(({ files, sample, solution, ...lab }) => ({
    ...lab,
    sample: Boolean(sample),
    recall: Object.hasOwn(recall, lab.id),
  })),
}));

function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function requestBody(req) {
  const limit = maxFileBytes * 6 + 4096;
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413, 'Request is too large.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new RequestError(400, 'Invalid request data.');
  }
}

async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' ws:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  try {
    if (!isLocal(req) || (req.headers.origin && req.headers.origin !== originFor(req))) {
      return reply(res, 403, { error: 'Open Stacklab from its local address.' });
    }
    const url = new URL(req.url, originFor(req));
    const route = req.method + ' ' + url.pathname;
    const asset = staticFiles.get(url.pathname);
    if (req.method === 'GET' && asset) {
      const body = await readFile(new URL(asset[0], import.meta.url));
      res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store' });
      return res.end(body);
    }
    if (route === 'GET /api/session') {
      const profileId = await profileFor(req, res);
      return reply(res, 200, { token, tracks: catalog, profileId });
    }
    if (req.headers['x-stacklab-token'] !== token) throw new RequestError(403, 'Reload the workspace to reconnect.');
    const profileId = await profileFor(req, res);
    if (route === 'GET /api/state') return reply(res, 200, await getLearnerState(profileId));
    if (route === 'PUT /api/state') {
      const state = normalizeState(await requestBody(req));
      await saveLearnerState(profileId, state);
      return reply(res, 200, state);
    }
    if (route === 'GET /api/environment') return reply(res, 200, await environment());
    if (route === 'GET /api/recall') {
      return reply(res, 200, Object.entries(recall)
        .filter(([id]) => labs.has(id))
        .map(([id, question]) => ({ id, title: labs.get(id).title, question: question.question })));
    }
    if (route === 'POST /api/recall/check') {
      const body = await requestBody(req);
      if (typeof body?.lab !== 'string' || typeof body?.answer !== 'string' || Buffer.byteLength(body.answer) > 4000) {
        throw new RequestError(400, 'Enter a short answer before checking your recall.');
      }
      return reply(res, 200, gradeRecall(body.lab, body.answer));
    }
    const lab = labs.get(url.searchParams.get('lab'));
    if (!lab) throw new RequestError(404, 'Choose a lab first.');
    if (route === 'POST /api/reset') {
      await resetWorkspace(lab, profileId);
      return reply(res, 200, { reset: true });
    }
    const directory = await prepare(lab, profileId);
    if (route === 'GET /api/files') return reply(res, 200, { files: await listFiles(directory) });
    if (route === 'GET /api/file') return reply(res, 200, await loadFile(directory, url.searchParams.get('name')));
    if (route === 'PUT /api/file') {
      const result = await saveFile(directory, await requestBody(req));
      await syncWorkspace(profileId, lab.id, directory);
      return reply(res, 200, result);
    }
    if (route === 'POST /api/validate') {
      const { content } = await requestBody(req);
      if (typeof content !== 'string' || Buffer.byteLength(content) > maxFileBytes) throw new RequestError(400, 'Enter a YAML file under 256 KB.');
      return reply(res, 200, yamlDiagnostics(content));
    }
    if (route === 'POST /api/check') {
      const result = await (lab.solution ? checkExercise(lab.solution, directory) : checkLab(lab.id, directory));
      await syncWorkspace(profileId, lab.id, directory).catch(error => console.error('Could not save lab workspace:', error.message));
      return reply(res, 200, result);
    }
    throw new RequestError(404, 'This route does not exist.');
  } catch (error) {
    if (res.writableEnded || res.destroyed) return;
    if (error.code === 'ENOENT') return reply(res, 404, { error: 'This file is missing.' });
    if (!error.status) console.error(error);
    return reply(res, error.status || 500, { error: error.status ? error.message : 'Stacklab could not complete that action.' });
  }
}

server.on('upgrade', async (req, socket, head) => {
  if (!isLocal(req) || req.headers.origin !== originFor(req)) return socket.destroy();
  let url;
  try {
    url = new URL(req.url, originFor(req));
  } catch {
    return socket.destroy();
  }
  const lab = labs.get(url.searchParams.get('lab'));
  const profileId = readCookie(req, profileCookie);
  if (url.pathname !== '/terminal' || url.searchParams.get('token') !== token || !lab ||
    !uuidPattern.test(profileId) || wss.clients.size >= 12) {
    return socket.destroy();
  }
  try {
    await ensureProfile(profileId);
    wss.handleUpgrade(req, socket, head, ws => attachTerminal(ws, lab, url.searchParams, profileId));
  } catch {
    socket.destroy();
  }
});

function size(value, fallback, max) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? Math.min(number, max) : fallback;
}

async function attachTerminal(ws, lab, params, profileId) {
  const notify = (data) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
  };
  let terminal;
  let containerName;
  let directory;
  let syncTimer;
  let stopping = false;

  function stop() {
    if (syncTimer) clearInterval(syncTimer);
    if (!terminal || stopping) return;
    stopping = true;
    terminal.stdin.end();
    terminal.kill('SIGTERM');
    const timeout = setTimeout(() => terminal.kill('SIGKILL'), 1600);
    timeout.unref();
  }

  ws.on('close', stop);
  ws.on('error', stop);

  try {
    const cwd = await prepare(lab, profileId);
    directory = cwd;
    const mode = params.get('mode') === 'container' ? 'container' : 'host';
    let program = windows
      ? ['powershell.exe', '-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass']
      : ['bash', '--noprofile', '--rcfile', rcFile, '-i'];
    const demo = lab.sample && params.get('sample') === '1' ? '1' : '0';
    if (mode === 'container') {
      const runtime = await environment();
      if (!runtime.container || lab.track !== 'linux') throw new Error('A local Docker engine is required for the Linux container shell.');
      containerName = 'stacklab-shell-' + randomUUID().slice(0, 12);
      program = ['docker', 'run', '--rm', '-it', '--init', '--name', containerName,
        '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '128', '--memory', '512m',
        ...(process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : []), '--env', 'HOME=/tmp', '--env', 'TERM=xterm-256color',
        '--env', 'STACKLAB_DEMO=' + demo,
        '--mount', `type=bind,source=${cwd},target=/workspace`,
        '--mount', `type=bind,source=${rcFile},target=/opt/stacklab/bashrc,readonly`,
        '-w', '/workspace', 'ubuntu:24.04', 'bash', '--noprofile', '--rcfile', '/opt/stacklab/bashrc', '-i'];
    }
    if (ws.readyState !== WebSocket.OPEN) return;
    const transport = windows ? process.execPath : 'python3';
    const transportArgs = windows
      ? [windowsBridge, String(size(params.get('cols'), 80, 500)), String(size(params.get('rows'), 24, 200)), ...program]
      : ['-u', bridge, String(size(params.get('cols'), 80, 500)), String(size(params.get('rows'), 24, 200)), ...program];
    terminal = spawn(transport, transportArgs,
      { cwd, env: { ...process.env, BASH_ENV: '', ENV: '', TERM: 'xterm-256color', COLORTERM: 'truecolor', STACKLAB_DEMO: demo, BASH_SILENCE_DEPRECATION_WARNING: '1', STACKLAB_KUBE_CONTEXT: kubeContext } });
    terminal.stdin.on('error', () => stop());
    terminal.stdout.on('data', chunk => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 4 * 1024 * 1024) return ws.close(1009, 'Terminal output exceeded the buffer.');
      ws.send(chunk, { binary: true }, error => { if (error) stop(); });
    });
    terminal.stderr.on('data', chunk => notify({ type: 'notice', message: chunk.toString() }));
    terminal.on('error', error => {
      notify({ type: 'notice', message: error.code === 'ENOENT'
        ? (windows ? 'PowerShell is required for the Windows terminal.' : 'Python 3 is required for the terminal.')
        : error.message });
      ws.close(1011);
    });
    terminal.once('close', code => {
      if (syncTimer) clearInterval(syncTimer);
      if (containerName) {
        const cleanup = spawn('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
        cleanup.on('error', () => {});
      }
      if (directory) {
        syncWorkspace(profileId, lab.id, directory).catch(error => console.error('Could not save lab workspace:', error.message));
      }
      notify({ type: 'exit', code });
      ws.close();
    });
    syncTimer = setInterval(() => {
      if (!directory || stopping || ws.readyState !== WebSocket.OPEN) return;
      syncWorkspace(profileId, lab.id, directory).catch(error => console.error('Could not save lab workspace:', error.message));
    }, 5000);
    syncTimer.unref();
    ws.on('message', (raw, binary) => {
      if (binary || stopping || !terminal.stdin.writable) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'input' && typeof msg.data === 'string' && Buffer.byteLength(msg.data) <= 128 * 1024) {
          msg.data = Buffer.from(msg.data, 'utf8').toString('base64');
        } else if (msg.type === 'resize') {
          msg.cols = size(msg.cols, 80, 500);
          msg.rows = size(msg.rows, 24, 200);
        } else return;
        if (terminal.stdin.writableLength > 1024 * 1024) return ws.close(1009, 'Terminal input exceeded the buffer.');
        terminal.stdin.write(JSON.stringify(msg) + '\n');
      } catch {
        ws.close(1003, 'Invalid terminal message.');
      }
    });
    notify({ type: 'ready', mode });
  } catch (error) {
    notify({ type: 'notice', message: error.message });
    ws.close(1011);
  }
}

server.listen(port, host, () => console.log(`Stacklab is ready at http://${host}:${port}`));
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Start with a different PORT.` : error.message);
  process.exitCode = 1;
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    for (const ws of wss.clients) ws.terminate();
    server.closeAllConnections();
    server.close();
  });
}
