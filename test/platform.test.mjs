import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkspacePath, RequestError } from '../lib/workspace.mjs';

test('workspace paths use portable slash-separated names', () => {
  assert.deepEqual(validateWorkspacePath('manifests/app.yaml'), ['manifests', 'app.yaml']);
  assert.throws(() => validateWorkspacePath('..\\outside.txt'), RequestError);
  assert.throws(() => validateWorkspacePath('folder\\file.txt'), RequestError);
  assert.throws(() => validateWorkspacePath('../outside.txt'), RequestError);
  assert.throws(() => validateWorkspacePath('/absolute.txt'), RequestError);
});

test('workspace validator allows supported nested dot folders', () => {
  assert.deepEqual(validateWorkspacePath('.github/workflows/ci.yml'), ['.github', 'workflows', 'ci.yml']);
  assert.throws(() => validateWorkspacePath('.git/config.ini'), RequestError);
});

test('runtime platform exposes a recognized Node platform value', () => {
  assert.ok(['darwin', 'linux', 'win32'].includes(process.platform));
});
