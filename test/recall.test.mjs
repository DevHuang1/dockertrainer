import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeRecall, recall } from '../lib/recall.mjs';
import { labs } from '../lib/labs.mjs';

test('every recall prompt belongs to a real lab', () => {
  const ids = Object.keys(recall);
  assert.ok(ids.length >= 12);
  for (const id of ids) {
    assert.ok(labs.has(id), `recall references unknown lab: ${id}`);
    assert.ok(recall[id].question.length > 20, `recall question is too short: ${id}`);
    assert.ok(recall[id].terms.length > 0, `recall has no key terms: ${id}`);
  }
});

test('recall grading requires the key ideas, not an exact sentence', () => {
  const id = 'project-local-port-recovery';
  const pass = gradeRecall(id, 'I ran lsof, stopped the owner, and moved the service onto port 8096.');
  assert.equal(pass.passed, true);
  const fail = gradeRecall(id, 'I restarted the computer and it worked.');
  assert.equal(fail.passed, false);
  assert.match(fail.message, /lsof/);
});
