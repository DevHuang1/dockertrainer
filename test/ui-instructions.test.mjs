import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tracks } from '../lib/labs.mjs';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
const labs = tracks.flatMap(track => track.labs);
const steps = labs.flatMap(lab => lab.steps);

 test('every catalog step is covered by the instruction renderer', () => {
  assert.ok(labs.length > 0);
  assert.ok(steps.length > 0);
  assert.ok(steps.every(step => typeof step.title === 'string' && step.title && typeof step.detail === 'string' && step.detail));
  assert.match(app, /lab\.steps\.map\(\(step, index\) =>/);
  assert.match(app, /Output to expect/);
  assert.match(app, /outputHint\(step\)/);
  assert.match(app, /class="step-result"/);
});

test('every command-bearing step has a syntax-highlighted command contract', () => {
  const commandSteps = steps.filter(step => typeof step.command === 'string' && step.command.trim());
  assert.ok(commandSteps.length > 0);
  assert.match(app, /function highlightCommand\(value\)/);
  assert.match(app, /class="command-code"/);
  assert.match(app, /highlightCommand\(step\.command\)/);
  assert.match(app, /token-\$\{kind\}/);
  assert.match(css, /\.command-code \.token-command/);
  assert.match(css, /\.command-code \.token-flag/);
  assert.match(css, /\.command-code \.token-string/);
});

test('verification panels use a distinct green accessible style', () => {
  assert.match(css, /\.step-result\s*\{/);
  assert.match(css, /\.step-result[^}]*background:\s*#f3fbf6/);
  assert.match(css, /\.step-result[^}]*color:\s*#35634d/);
  assert.match(css, /\.step-result \.step-label[^}]*background:\s*#e0f3e8/);
});
