// Delayed-recall prompts for the labs worth revisiting. Terms are graded on the
// server so the answer key is not shipped to the browser.
export const recall = {
  'missing-file': {
    question: 'A command failed because a file was absent. How did you locate the expected path and repair it?',
    terms: ['find', 'create'],
  },
  'project-compose-stack': {
    question: 'Why did the visit counter reset when the web container restarted, and what change fixed it?',
    terms: ['volume', 'persist', '/data'],
  },
  'project-incident-game-day': {
    question: 'Which configuration change caused the checkout incident, and what was the safest immediate response?',
    terms: ['pool', 'rollback'],
  },
  'project-postgres-backup': {
    question: 'Which dump options made the backup replayable, and how did you prove the restore worked?',
    terms: ['clean', 'counts'],
  },
  'project-nginx-tls': {
    question: 'What did the HTTP listener do after the TLS cutover, and which endpoint confirmed the listener was healthy?',
    terms: ['redirect', 'health'],
  },
  'project-prometheus-observability': {
    question: 'How did Prometheus find the application, and how did you confirm the metric was being collected?',
    terms: ['target', 'query'],
  },
  'project-local-port-recovery': {
    question: 'How did you identify the process holding port 8095, and where did the service end up?',
    terms: ['lsof', '8096'],
  },
  'project-stacklab-state-backup': {
    question: 'Which three tables did you compare to prove the restored Stacklab state matched the source?',
    terms: ['profiles', 'learner_state', 'lab_files'],
  },
  'specialist-read-only-root': {
    question: 'Why is a writable root filesystem dangerous for a container, and what controls remove that path?',
    terms: ['writable', 'root', 'privilege'],
  },
  'specialist-resource-limits': {
    question: 'What happens when a worker has no resource contract, and what did you add to bound it?',
    terms: ['unbounded', 'exhaust', 'host'],
  },
  'specialist-probes': {
    question: 'What went wrong during the rollout without probes, and which two probe types address those failures?',
    terms: ['readiness', 'liveness', 'traffic'],
  },
  'specialist-permissions': {
    question: 'Why are broad workflow token permissions a problem, and what principle should the fix follow?',
    terms: ['token', 'least privilege', 'write'],
  },
  'specialist-s3-backend': {
    question: 'What broke when two engineers used local Terraform state, and which backend property protects the values?',
    terms: ['local state', 'encrypted', 'collaboration'],
  },
  'specialist-error-alert': {
    question: 'Why did a five percent failure rate not page anyone, and what should the alert expression compare?',
    terms: ['error rate', 'ratio', 'threshold'],
  },
  'specialist-ufw-policy': {
    question: 'What did a default allow policy expose, and what is the safe host baseline?',
    terms: ['default allow', 'exposed', 'incoming'],
  },
  'specialist-backup-policy': {
    question: 'Why is an unverified backup not a recovery plan, and which control closes that gap?',
    terms: ['unverified', 'restore', 'retention'],
  },
  'project-compose-localhost': {
    question: 'Why bind a site container to 127.0.0.1 instead of publishing its port publicly, and which three controls did you add?',
    terms: ['loopback', 'restart', 'health'],
  },
  'project-compose-daytwo': {
    question: 'Name the four day-two Compose commands you used and what down removes.',
    terms: ['logs', 'exec', 'down'],
  },
  'specialist-public-port': {
    question: 'Why was the site publicly reachable, and what should own the public interface?',
    terms: ['public', 'loopback', 'proxy'],
  },
  'specialist-compose-from-run': {
    question: 'What did the docker run command map to in Compose, and which part must not be copied?',
    terms: ['restart', 'unless-stopped', '127.0.0.1'],
  },
  'vps-key-access': {
    question: 'Which two login paths did you disable on the VPS, and who did you allow instead?',
    terms: ['password', 'root', 'deploy'],
  },
  'vps-systemd-unit': {
    question: 'What failed first in the journal, and which exact token records that failure?',
    terms: ['203/EXEC', 'execstart', 'deploy'],
  },
  'vps-unattended-updates': {
    question: 'Why must automatic reboot stay off even when updates run automatically?',
    terms: ['reboot', 'security', 'mail'],
  },
  'vps-dns-cutover': {
    question: 'Which record did you publish for the status host, and why keep its TTL short?',
    terms: ['a record', '300', 'ttl'],
  },
};

export const recallIntervals = [24, 72, 168, 336, 720].map(hours => hours * 60 * 60 * 1000);

export function gradeRecall(id, answer) {
  const question = recall[id];
  if (!question) return { passed: false, message: 'No recall question is available for that lab.' };
  const text = String(answer || '').toLowerCase().replace(/\s+/g, ' ');
  const missing = question.terms.filter(term => !text.includes(term.toLowerCase()));
  if (missing.length) return { passed: false, message: `Almost. Your answer should also cover: ${missing.join(', ')}.` };
  return { passed: true, message: 'Recalled correctly. The next review has been scheduled further out.' };
}
