import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { labs, tracks } from '../lib/labs.mjs';
import { checkExercise } from '../lib/exercises.mjs';

const iniSections = { 'site-ini': 'site', 'service-ini': 'Service', 'proxy-ini': 'proxy' };

function solutionText(solution) {
  if (solution.format === 'text' || solution.format === 'bytes' || solution.format === 'contains' ||
    (solution.format === 'assertions' && solution.doc === 'text')) return String(solution.expected);
  if (iniSections[solution.format]) {
    return `[${iniSections[solution.format]}]\n` +
      Object.entries(solution.expected).map(([key, value]) => `${key} = ${value}`).join('\n') + '\n';
  }
  return JSON.stringify(solution.expected, null, 2) + '\n';
}

test('catalog has unique, complete exercise metadata', () => {
  const ids = new Set();
  let count = 0;
  for (const track of tracks) {
    assert.ok(track.id && track.title && Array.isArray(track.labs), `invalid track ${track.id}`);
    for (const lab of track.labs) {
      count++;
      assert.equal(ids.has(lab.id), false, `duplicate exercise id: ${lab.id}`);
      ids.add(lab.id);
      assert.ok(lab.title && lab.description && lab.level, `incomplete exercise: ${lab.id}`);
      assert.ok(Array.isArray(lab.steps) && lab.steps.length > 0, `exercise has no steps: ${lab.id}`);
    }
  }
  const coreCount = tracks.filter(track => track.core !== false)
    .flatMap(track => track.labs).length;
  assert.equal(coreCount, 100);
  assert.equal(count, 1100);
  assert.equal(labs.size, count);
});

test('every declared solution component passes its checker', async () => {
  let components = 0;
  for (const lab of labs.values()) {
    const solutions = Array.isArray(lab.solution) ? lab.solution : [lab.solution];
    for (const solution of solutions.filter(Boolean)) {
      components++;
      const directory = await mkdtemp(join(tmpdir(), 'stacklab-checker-'));
      const path = join(directory, solution.name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, solutionText(solution));
      const result = await checkExercise(solution, directory);
      assert.equal(result.passed, true, `${lab.id}/${solution.name}: ${result.message}`);
    }
  }
  assert.equal(components, 1102);
});
