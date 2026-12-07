import { createHash, randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, readdir, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import { deleteWorkspace, loadWorkspaceFiles, replaceWorkspaceFiles, workspaceInitialized } from './db.mjs';

const dataDirectory = process.env.STACKLAB_DATA_DIR;
export const workRoot = dataDirectory ? resolve(dataDirectory, 'profiles') : fileURLToPath(new URL('../.stacklab/profiles/', import.meta.url));
export const maxFileBytes = 256 * 1024;
const maxWorkspaceFiles = 4_000;
const maxWorkspaceBytes = 32 * 1024 * 1024;
const preparation = new Map();
const fileWrites = new Map();
const syncs = new Map();

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function prepare(lab, profileId) {
  if (!profileId) throw new RequestError(400, 'A browser profile is required.');
  const key = profileId + ':' + lab.id;
  if (!preparation.has(key)) {
    const work = initialize(lab, profileId);
    preparation.set(key, work);
    work.catch(() => preparation.delete(key));
  }
  return preparation.get(key);
}

export async function resetWorkspace(lab, profileId) {
  const key = profileId + ':' + lab.id;
  const directory = join(workRoot, profileId, lab.id);
  preparation.delete(key);
  await Promise.all([
    rm(directory, { recursive: true, force: true }),
    deleteWorkspace(profileId, lab.id),
  ]);
  return prepare(lab, profileId);
}

async function initialize(lab, profileId) {
  const directory = join(workRoot, profileId, lab.id);
  if (await workspaceInitialized(profileId, lab.id)) {
    await materialize(profileId, lab.id, directory);
    return directory;
  }
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  for (const [name, content] of Object.entries(lab.files)) {
    const parts = editablePath(name);
    const path = join(directory, ...parts);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx' }).catch(error => {
      if (error.code !== 'EEXIST') throw error;
    });
  }
  await syncWorkspace(profileId, lab.id, directory);
  return directory;
}

async function materialize(profileId, labId, directory) {
  const entries = await loadWorkspaceFiles(profileId, labId);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });

  const directories = entries.filter(entry => entry.kind === 'dir')
    .sort((left, right) => left.path.split('/').length - right.path.split('/').length);
  for (const entry of directories) {
    const parts = safeParts(entry.path);
    await mkdir(join(directory, ...parts), { recursive: true });
    if (entry.mode) await chmod(join(directory, ...parts), entry.mode & 0o777).catch(() => {});
  }

  for (const entry of entries.filter(entry => entry.kind === 'file')) {
    const parts = safeParts(entry.path);
    const path = join(directory, ...parts);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, entry.content ? Buffer.from(entry.content) : Buffer.alloc(0));
    if (entry.mode) await chmod(path, entry.mode & 0o777).catch(() => {});
  }

  for (const entry of entries.filter(entry => entry.kind === 'symlink')) {
    const target = safeLink(entry.link_target);
    if (!target) continue;
    const parts = safeParts(entry.path);
    const path = join(directory, ...parts);
    await mkdir(dirname(path), { recursive: true });
    await symlink(target, path).catch(error => {
      if (error.code !== 'EEXIST') throw error;
    });
  }
}

function safeParts(path) {
  const parts = typeof path === 'string' ? path.split('/') : [];
  if (!parts.length || path.includes('\\') || parts.some(part => !part || part === '.' || part === '..' || part.includes('\0'))) {
    throw new RequestError(500, 'The saved workspace contains an invalid path.');
  }
  return parts;
}

function safeLink(target) {
  if (typeof target !== 'string' || !target || target.length > 1024 || target.includes('\\') || isAbsolute(target) || target.split('/').includes('..')) return null;
  return target;
}

export function syncWorkspace(profileId, labId, directory) {
  const key = profileId + ':' + labId;
  const previous = syncs.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(() => snapshotWorkspace(profileId, labId, directory));
  syncs.set(key, run);
  run.then(
    () => { if (syncs.get(key) === run) syncs.delete(key); },
    () => { if (syncs.get(key) === run) syncs.delete(key); },
  );
  return run;
}

async function snapshotWorkspace(profileId, labId, directory) {
  const entries = [];
  let totalBytes = 0;

  async function walk(folder, prefix = '') {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name === '.stacklab-initialized' || entry.name === '.DS_Store') continue;
      if (entries.length >= maxWorkspaceFiles) throw new RequestError(413, 'This workspace has too many files to store.');
      const path = prefix + entry.name;
      const absolute = join(folder, entry.name);
      if (entry.isSymbolicLink()) {
        entries.push({ path, kind: 'symlink', linkTarget: await readlink(absolute) });
      } else if (entry.isDirectory()) {
        const info = await lstat(absolute);
        entries.push({ path, kind: 'dir', mode: info.mode & 0o777 });
        await walk(absolute, path + '/');
      } else if (entry.isFile()) {
        const info = await lstat(absolute);
        totalBytes += info.size;
        if (totalBytes > maxWorkspaceBytes) throw new RequestError(413, 'This workspace is too large to store.');
        entries.push({ path, kind: 'file', content: await readFile(absolute), mode: info.mode & 0o777 });
      }
    }
  }

  await walk(directory);
  await replaceWorkspaceFiles(profileId, labId, entries);
}

async function exists(path) {
  return lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
}

export function validateWorkspacePath(name) {
  if (typeof name !== 'string' || name.length > 180 || name.includes('\\')) throw new RequestError(400, 'Enter a workspace file path using forward slashes.');
  const parts = name.split('/');
  const folders = parts.slice(0, -1);
  if (parts.length > 9 || folders.some((part, i) => !(i === 0 && part === '.github') && !/^[a-z0-9_][a-z0-9_.-]*$/i.test(part)) ||
    !/^(Dockerfile(?:\.[a-z0-9_-]+)?|CODEOWNERS|\.(gitignore|gitattributes|gitmessage|dockerignore)|[a-z0-9_][a-z0-9_.-]*\.(ya?ml|sh|md|txt|log|json|html|css|js|mjs|py|toml|ini|conf|sql|csv))$/i.test(parts.at(-1))) {
    throw new RequestError(400, 'Use a relative workspace path with a supported text file extension, such as manifest.yaml.');
  }
  return parts;
}

const editablePath = validateWorkspacePath;

async function resolveFile(directory, parts, { createParents = false } = {}) {
  let current = directory;
  for (const folder of parts.slice(0, -1)) {
    current = join(current, folder);
    const entry = await exists(current);
    if (!entry && createParents) await mkdir(current, { recursive: true });
    if (entry && !entry.isDirectory()) throw new RequestError(400, 'Editor paths must use workspace folders.');
  }
  const path = join(current, parts.at(-1));
  const entry = await exists(path);
  if (entry && !entry.isFile()) throw new RequestError(400, 'The editor can open regular workspace files only.');
  if (entry?.size > maxFileBytes) throw new RequestError(413, 'This file is too large for the editor.');
  return path;
}

export async function listFiles(directory) {
  const result = [];
  async function walk(folder, prefix = '', depth = 0) {
    if (depth > 8 || result.length >= 150) return;
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (result.length >= 150) break;
      const visibleDotfiles = new Set(['.github', '.gitignore', '.gitattributes', '.gitmessage', '.dockerignore']);
      if (entry.name.startsWith('.') && (prefix || !visibleDotfiles.has(entry.name))) continue;
      const name = prefix + entry.name;
      if (entry.isDirectory() && !['node_modules', 'vendor'].includes(entry.name)) {
        await walk(join(folder, entry.name), name + '/', depth + 1).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      } else if (entry.isFile()) {
        try {
          editablePath(name);
          result.push(name);
        } catch (error) {
          if (!(error instanceof RequestError)) throw error;
        }
      }
    }
  }
  await walk(directory);
  return result.sort();
}

function revision(content) {
  return createHash('sha256').update(content).digest('hex');
}

export async function loadFile(directory, name) {
  const path = await resolveFile(directory, editablePath(name));
  const content = await readFile(path, 'utf8');
  return { name, content, revision: revision(content) };
}

export async function saveFile(directory, data) {
  if (!data || typeof data !== 'object') throw new RequestError(400, 'Enter a file name and contents.');
  const parts = editablePath(data.name);
  const key = join(directory, ...parts);
  const previous = fileWrites.get(key) || Promise.resolve();
  const write = previous.catch(() => {}).then(() => persistFile(directory, parts, data));
  fileWrites.set(key, write);
  try {
    return await write;
  } finally {
    if (fileWrites.get(key) === write) fileWrites.delete(key);
  }
}

async function persistFile(directory, parts, { name, content, base }) {
  if (typeof content !== 'string' || Buffer.byteLength(content) > maxFileBytes) {
    throw new RequestError(413, 'Use fewer than 256 KB of text.');
  }
  const path = await resolveFile(directory, parts, { createParents: true });
  if (base === null) {
    await writeFile(path, content, { flag: 'wx' }).catch(error => {
      if (error.code === 'EEXIST') throw new RequestError(409, 'That file already exists. Open it from the file list.');
      throw error;
    });
  } else {
    const current = await readFile(path, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (current === null || revision(current) !== base) {
      throw new RequestError(409, 'This file changed on disk. Reload it from the file list before saving.');
    }
    const tmp = path + '.stacklab-' + randomUUID();
    try {
      const { mode } = await lstat(path);
      await writeFile(tmp, content, { flag: 'wx', mode });
      await rename(tmp, path);
    } finally {
      await rm(tmp, { force: true });
    }
  }
  return { name, revision: revision(content) };
}

export function yamlDiagnostics(content) {
  const documents = parseAllDocuments(content, { prettyErrors: true, uniqueKeys: true });
  const issues = documents.flatMap(document => [...document.errors, ...document.warnings].map(issue => ({
    message: issue.message.split('\n')[0],
    line: issue.linePos?.[0]?.line ?? 1,
    column: issue.linePos?.[0]?.col ?? 1,
    warning: issue.name === 'YAMLWarning',
  })));
  if (!content.trim() || !documents.length) {
    issues.push({ message: 'This YAML contains no document.', line: 1, column: 1, warning: false });
  }
  return { documents: documents.length, issues, valid: !issues.some(issue => !issue.warning) };
}
