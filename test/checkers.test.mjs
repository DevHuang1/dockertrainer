import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkExercise } from '../lib/exercises.mjs';
import { labs } from '../lib/labs.mjs';

test('diagnostic checks accept any fix that resolves the symptom', async () => {
  const lab = labs.get('specialist-read-only-root');
  const [config, diagnosis] = lab.solution;
  const directory = await mkdtemp(join(tmpdir(), 'stacklab-diagnostic-'));
  await writeFile(join(directory, config.name), `services:
  web:
    image: nginx:1.27-alpine
    ports: ["127.0.0.1:8080:80"]
    read_only: true
    user: "2000:2000"
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
`);
  await writeFile(join(directory, diagnosis.name), diagnosis.expected);
  const result = await checkExercise(lab.solution, directory);
  assert.equal(result.passed, true, result.message);
});

test('diagnostic checks reject the broken starter and a shallow diagnosis', async () => {
  const lab = labs.get('specialist-read-only-root');
  const [config, diagnosis] = lab.solution;
  const directory = await mkdtemp(join(tmpdir(), 'stacklab-diagnostic-'));
  await writeFile(join(directory, config.name), lab.files['compose.yaml']);
  await writeFile(join(directory, diagnosis.name), 'It was broken.');
  const result = await checkExercise(lab.solution, directory);
  assert.equal(result.passed, false);
  assert.match(result.message, /read-only|root filesystem|privilege|diagnosis|idea/i);
});
