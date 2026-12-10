import { execFile } from 'node:child_process';
import { readFile, readlink, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { parse } from 'yaml';

const run = promisify(execFile);
export const kubeContext = process.env.STACKLAB_KUBE_CONTEXT || 'kind-stacklab';

async function probe(command, args, cwd, timeout = 3500) {
  try {
    const { stdout } = await run(command, args, { cwd, timeout, maxBuffer: 512 * 1024, env: process.env });
    return { ready: true, output: stdout.trim() };
  } catch (error) {
    const message = error.code === 'ENOENT'
      ? `${command} is unavailable on PATH.`
      : String(error.stderr || error.message).trim().split('\n').filter(Boolean).slice(0, 2).join(' ');
    return { ready: false, message };
  }
}

async function probeFirst(candidates, cwd) {
  const results = [];
  for (const [command, args] of candidates) {
    const result = await probe(command, args, cwd);
    results.push(result);
    if (result.ready) return { ...result, command };
  }
  return { ...(results.at(-1) || { ready: false, message: 'No compatible command was found.' }), command: candidates.at(-1)?.[0] };
}

export async function environment() {
  const windows = process.platform === 'win32';
  const [shell, python, docker, compose, kubeCli, git, act, dockerHost] = await Promise.all([
    probeFirst(windows ? [['powershell.exe', ['-NoLogo', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']], ['pwsh.exe', ['--version']]] : [['bash', ['--version']]]),
    probeFirst(windows ? [['py.exe', ['-3', '--version']], ['python.exe', ['--version']]] : [['python3', ['--version']], ['python', ['--version']]]),
    probe('docker', ['version', '--format', '{{.Server.Version}}']),
    probe('docker', ['compose', 'version']),
    probe('kubectl', ['version', '--client=true']),
    probe('git', ['--version']),
    probe('act', ['--version']),
    probe('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']),
  ]);
  const kube = kubeCli.ready ? await probe('kubectl', ['--context', kubeContext, '--request-timeout=3s', 'get', '--raw=/readyz']) : kubeCli;
  const activeHost = process.env.DOCKER_HOST || dockerHost.output;
  const container = docker.ready && (windows || !activeHost || activeHost.startsWith('unix://'));
  return {
    platform: process.platform,
    shell: { ready: shell.ready && python.ready, label: windows ? 'PowerShell' : 'Bash', command: shell.command, message: shell.ready ? (python.message || '') : shell.message },
    docker, compose: docker.ready ? compose : docker, git, kube, kubeContext,
    act: docker.ready ? act : docker,
    container,
  };
}

const read = (cwd, file) => readFile(join(cwd, file), 'utf8');
const verify = (passed, pass, fail) => ({ passed: Boolean(passed), message: passed ? pass : fail });

async function commandCheck(command, args, cwd, predicate, pass, fail) {
  const result = await probe(command, args, cwd, 10_000);
  return verify(result.ready && predicate(result.output), pass, result.message ? fail + ' ' + result.message : fail);
}

function kubeCheck(args, cwd, predicate, pass, fail) {
  return commandCheck('kubectl', ['--context', kubeContext, '--request-timeout=6s', '-n', 'stacklab', ...args], cwd, predicate, pass, fail);
}

async function containsWorkflowCommand(cwd, filename, command) {
  const doc = parse(await read(cwd, filename));
  return Object.values(doc?.jobs || {}).some(job => Array.isArray(job?.steps) &&
    job.steps.some(step => typeof step?.run === 'string' && step.run.trim() === command));
}

export async function checkLab(id, cwd) {
  try {
    switch (id) {
      case 'missing-file':
        return verify((await read(cwd, 'notes.txt')).trim(), 'notes.txt exists and contains text.', 'Create notes.txt with at least one line of text.');
      case 'search-logs': {
        const expected = (await read(cwd, 'app.log')).split('\n').filter(line => line.includes('ERROR')).join('\n');
        const actual = (await read(cwd, 'errors.log')).trim();
        return verify(expected && actual === expected, 'errors.log contains exactly the matching error lines.', 'Redirect the ERROR lines from app.log into errors.log.');
      }
      case 'permissions':
        return verify((await stat(join(cwd, 'hello.sh'))).mode & 0o100, 'hello.sh has owner execute permission.', 'Add owner execute permission to hello.sh.');
      case 'first-container':
        return commandCheck('docker', ['inspect', '--type', 'container', '--format', '{{.State.Running}} {{.Config.Image}} {{json .NetworkSettings.Ports}}', 'stacklab-web'], cwd,
          output => output.startsWith('true nginx:alpine ') && output.includes('"HostIp":"127.0.0.1"'), 'The Nginx container is running with a local port.', 'Start stacklab-web and publish its port to localhost.');
      case 'build-image': {
        const recipe = await read(cwd, 'Dockerfile');
        if (!/^\s*COPY\s+(?:\.\/)?index\.html\s+\/usr\/share\/nginx\/html\/(?:index\.html)?\s*$/im.test(recipe)) {
          return verify(false, '', 'Add the COPY instruction for index.html to /usr/share/nginx/html/index.html in Dockerfile.');
        }
        return commandCheck('docker', ['image', 'inspect', '--format', '{{json .RootFS.Layers}}', 'stacklab-site:local'], cwd,
          output => JSON.parse(output).length > 0, 'The Dockerfile contains the COPY instruction and stacklab-site:local exists.', 'Build the stacklab-site:local image.');
      }
      case 'compose':
        return commandCheck('docker', ['compose', '-p', 'stacklab-compose', 'ps', '--status', 'running', '--services'], cwd,
          output => ['web', 'cache'].every(service => output.split(/\s+/).includes(service)), 'The web and cache services are both running.', 'Start web and cache in the stacklab-compose project.');
      case 'deployment':
        return kubeCheck(['get', 'deployment', 'stacklab-demo', '-o', 'json'], cwd, output => {
          const deployment = JSON.parse(output);
          return deployment.spec?.replicas === 2 && deployment.status?.availableReplicas === 2;
        }, 'The Deployment has two available replicas.', 'Apply the change to two replicas and wait for the rollout.');
      case 'service':
        return kubeCheck(['get', 'endpointslices', '-l', 'kubernetes.io/service-name=stacklab-web', '-o', 'json'], cwd,
          output => JSON.parse(output).items.some(slice => slice.endpoints?.some(endpoint => endpoint.conditions?.ready)), 'The Service has a ready endpoint.', 'Fix the Service selector and wait for a ready pod.');
      case 'configmap':
        return kubeCheck(['get', 'configmap', 'stacklab-settings', '-o', 'jsonpath={.data.LOG_LEVEL}'], cwd,
          output => output === 'debug', 'LOG_LEVEL is debug in the cluster.', 'Apply the manifest with LOG_LEVEL set to debug.');
      case 'pipeline-test':
        return verify((await read(cwd, 'release.txt')).trim() === 'ready' &&
          await containsWorkflowCommand(cwd, '.github/workflows/ci.yml', 'bash scripts/test.sh'),
        'The release fixture is ready and CI points to the test command.', 'Fix release.txt and keep the test command in ci.yml.');
      case 'pipeline-build':
        if (!await containsWorkflowCommand(cwd, '.github/workflows/build.yml', 'bash scripts/build.sh')) {
          return verify(false, '', 'Set the build step to bash scripts/build.sh in build.yml.');
        }
        return commandCheck('tar', ['-tzf', 'dist/site.tar.gz'], cwd,
          output => output.split('\n').some(line => line.trim() === 'index.html' || line.trim() === './index.html'), 'The workflow calls the build script and the archive contains index.html.', 'Run the build script to create the release archive.');
      case 'local-delivery': {
        const [first, second, active] = await Promise.all([
          read(cwd, 'releases/v1/index.html'),
          read(cwd, 'releases/v2/index.html'),
          readlink(join(cwd, 'live')),
        ]);
        return verify(first.includes('<h1>Release 1</h1>') && second.includes('<h1>Release 2</h1>') && active.replace(/\/+$/, '') === 'releases/v1',
          'Both releases exist and v1 is active after rollback.', 'Publish both versions and roll back to v1.');
      }
      case 'act-run':
        return verify((await read(cwd, '.pipeline-result')).trim() === 'passed',
          'The local job recorded a successful run.', 'Run the verify job and record its success.');
      case 'git-commit':
        return commandCheck('git', ['show', 'HEAD:README.md'], cwd,
          Boolean, 'README.md is committed to local Git history.', 'Commit README.md in this lab’s repository.');
      case 'git-branch': {
        const [main, feature] = await Promise.all([
          probe('git', ['rev-parse', '--verify', 'refs/heads/main'], cwd),
          probe('git', ['rev-parse', '--verify', 'refs/heads/feature/readme'], cwd),
        ]);
        return verify(main.ready && feature.ready && main.output !== feature.output,
          'The feature branch and main point at different commits.', 'Commit a change on feature/readme while keeping the base commit on main.');
      }
      case 'shell-guard':
        return verify((await read(cwd, 'deploy.ready')).trim() === 'ready',
          'The deployment check recorded readiness.', 'Run the check with APP_ENV and write deploy.ready when it succeeds.');
      case 'project-compose-stack': {
        const project = 'stacklab-proj-compose';
        const services = await probe('docker', ['compose', '-p', project, 'ps', '--status', 'running', '--services'], cwd, 10_000);
        if (!services.ready) return verify(false, '', 'Start the stack with docker compose -p stacklab-proj-compose up -d --build.');
        const running = services.output.split(/\s+/).filter(Boolean);
        if (!['web', 'cache'].every(service => running.includes(service))) {
          return verify(false, '', 'Both web and cache must be running. Start the project and wait for web to become healthy.');
        }
        const id = await probe('docker', ['compose', '-p', project, 'ps', '-q', 'web'], cwd, 10_000);
        if (!id.ready || !id.output.trim()) return verify(false, '', 'The web service is not running.');
        const inspect = await probe('docker', ['inspect', id.output.trim()], cwd, 10_000);
        if (!inspect.ready) return verify(false, '', 'Inspect the running web container and fix the Compose project.');
        let container;
        try { [container] = JSON.parse(inspect.output); } catch { return verify(false, '', 'The web container could not be inspected.'); }
        if (!container.State?.Running) return verify(false, '', 'The web container is not running.');
        if (container.State?.Health?.Status !== 'healthy') {
          return verify(false, '', 'Add a health check and wait until docker compose ps reports web as healthy.');
        }
        if (container.HostConfig?.RestartPolicy?.Name !== 'unless-stopped') {
          return verify(false, '', 'Set the web restart policy to unless-stopped.');
        }
        if (!container.Mounts?.some(mount => mount.Type === 'volume' && mount.Destination === '/data')) {
          return verify(false, '', 'Mount a named volume at /data so the visit counter survives container replacement.');
        }
        const binding = container.HostConfig?.PortBindings?.['8080/tcp']?.[0];
        if (!binding || binding.HostIp !== '127.0.0.1' || binding.HostPort !== '8080') {
          return verify(false, '', 'Keep the web port bound to 127.0.0.1:8080.');
        }
        const health = await probe('curl', ['-fsS', 'http://127.0.0.1:8080/health'], cwd, 5_000);
        if (!health.ready || !health.output.includes('ok')) return verify(false, '', 'The web health endpoint must return ok on 127.0.0.1:8080.');
        const counter = await probe('docker', ['compose', '-p', project, 'exec', '-T', 'web', 'cat', '/data/counter'], cwd, 10_000);
        if (!counter.ready || !/^\d+$/.test(counter.output.trim())) {
          return verify(false, '', 'Visit /visit at least once so the volume contains a persisted counter.');
        }
        return verify(true, 'The stack is healthy, loopback-only, restartable, and the counter persists in a named volume.', '');
      }
      case 'project-incident-game-day': {
        const [impact, decision, timeline, postmortem] = await Promise.all([
          read(cwd, 'impact.txt'), read(cwd, 'decision.txt'), read(cwd, 'timeline.md'), read(cwd, 'postmortem.md'),
        ]);
        if (!/^error_rate=4\.00%$/m.test(impact) || !/^p99_ms=2500$/m.test(impact)) {
          return verify(false, '', 'impact.txt must contain error_rate=4.00% and p99_ms=2500 on separate lines.');
        }
        if (decision.trim() !== 'rollback') return verify(false, '', 'decision.txt must contain exactly rollback.');
        if (!timeline.includes('18:02') || !timeline.includes('18:07')) {
          return verify(false, '', 'timeline.md must include the 18:02 deploy and the 18:07 alert.');
        }
        const sections = ['summary', 'impact', 'root cause', 'detection', 'response', 'action items'];
        const missing = sections.filter(name => !new RegExp('^#{1,3}\\s*' + name + '\\b', 'im').test(postmortem));
        if (missing.length) return verify(false, '', 'postmortem.md is missing sections: ' + missing.join(', ') + '.');
        const lower = postmortem.toLowerCase();
        if (!lower.includes('db_pool_size') || !lower.includes('connection pool') || !lower.includes('rollback')) {
          return verify(false, '', 'The postmortem must explain DB_POOL_SIZE, connection pool saturation, and the rollback.');
        }
        const actionBlock = postmortem.split(/^#{1,3}\s*action items\s*$/im)[1] || '';
        if (actionBlock.split('\n').filter(line => /^\s*-\s+\S/.test(line)).length < 2) {
          return verify(false, '', 'Add at least two concrete action items to the postmortem.');
        }
        return verify(true, 'The incident record quantifies impact, chooses rollback, and includes a complete postmortem with action items.', '');
      }
      case 'project-git-merge-release': {
        const status = await probe('git', ['status', '--porcelain'], cwd, 5_000);
        if (!status.ready || status.output.trim()) return verify(false, '', 'Commit or discard every change before releasing; git status must be clean.');
        const tag = await probe('git', ['cat-file', '-t', 'refs/tags/v1.0.0'], cwd, 5_000);
        if (!tag.ready || tag.output.trim() !== 'tag') return verify(false, '', 'Create an annotated tag named v1.0.0.');
        const merges = await probe('git', ['log', '--merges', '--oneline'], cwd, 5_000);
        if (!merges.ready || !merges.output.trim()) return verify(false, '', 'Merge feature/checkout into main; the history must contain a merge commit.');
        const ancestor = await probe('git', ['merge-base', '--is-ancestor', 'feature/checkout', 'main'], cwd, 5_000);
        if (!ancestor.ready) return verify(false, '', 'feature/checkout must be merged into main.');
        const config = await read(cwd, 'app/config.txt');
        if (!/^timeout=30$/m.test(config) || !/^retry=3$/m.test(config) || /^timeout=60$/m.test(config) || /^retry=5$/m.test(config)) {
          return verify(false, '', 'Resolve app/config.txt to exactly timeout=30 and retry=3.');
        }
        const test = await probe('bash', ['scripts/test.sh'], cwd, 10_000);
        if (!test.ready || !test.output.includes('PASS: checkout configuration')) {
          return verify(false, '', 'Run bash scripts/test.sh and make it pass before tagging.');
        }
        return verify(true, 'The merge is clean, the release config is correct, the test passes, and v1.0.0 is annotated.', '');
      }
      case 'project-nginx-tls': {
        const project = 'stacklab-nginx-tls';
        const services = await probe('docker', ['compose', '-p', project, 'ps', '--status', 'running', '--services'], cwd, 10_000);
        if (!services.ready || !services.output.split(/\s+/).includes('web')) return verify(false, '', 'Start the nginx project with docker compose -p stacklab-nginx-tls up -d.');
        const http = await probe('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code} %{redirect_url}', 'http://127.0.0.1:8080/'], cwd, 5_000);
        if (!http.ready || !http.output.startsWith('301 ') || !http.output.includes('https://') || !http.output.includes('8443')) {
          return verify(false, '', 'Port 8080 must return a 301 redirect to the HTTPS URL on port 8443.');
        }
        const tls = await probe('curl', ['-k', '-s', '-o', '/dev/null', '-w', '%{http_code}', 'https://127.0.0.1:8443/'], cwd, 5_000);
        if (!tls.ready || tls.output.trim() !== '200') return verify(false, '', 'The TLS site must return HTTP 200 on https://127.0.0.1:8443/.');
        const health = await probe('curl', ['-k', '-s', 'https://127.0.0.1:8443/health'], cwd, 5_000);
        if (!health.ready || health.output.trim() !== 'ok') return verify(false, '', 'The HTTPS /health endpoint must return exactly ok.');
        const conf = await read(cwd, 'nginx.conf');
        if (!/listen\s+443\s+ssl/i.test(conf) || !/ssl_certificate\s+\/etc\/nginx\/certs\/cert\.pem/i.test(conf)) {
          return verify(false, '', 'Add a listen 443 ssl server and point ssl_certificate at /etc/nginx/certs/cert.pem.');
        }
        return verify(true, 'HTTP redirects to HTTPS on 8443, the TLS site and health endpoint respond, and nginx.conf contains the TLS listener.', '');
      }
      case 'project-prometheus-observability': {
        const project = 'stacklab-observability';
        const services = await probe('docker', ['compose', '-p', project, 'ps', '--status', 'running', '--services'], cwd, 10_000);
        if (!services.ready) return verify(false, '', 'Start the stack with docker compose -p stacklab-observability up -d --build.');
        const running = services.output.split(/\s+/).filter(Boolean);
        if (!['app', 'prometheus'].every(service => running.includes(service))) {
          return verify(false, '', 'Both app and prometheus must be running.');
        }
        const targetsResult = await probe('curl', ['-fsS', 'http://127.0.0.1:9090/api/v1/targets'], cwd, 5_000);
        let targets;
        try { targets = JSON.parse(targetsResult.output); } catch { return verify(false, '', 'Prometheus did not return valid target JSON.'); }
        const target = targets.data?.activeTargets?.find(item => item.health === 'up' && String(item.scrapeUrl).includes('app:8090/metrics'));
        if (!target) return verify(false, '', 'Add a checkout scrape job for app:8090/metrics and wait for the target to be up.');
        const queryResult = await probe('curl', ['-fsS', 'http://127.0.0.1:9090/api/v1/query?query=checkout_requests_total'], cwd, 5_000);
        let query;
        try { query = JSON.parse(queryResult.output); } catch { return verify(false, '', 'Prometheus did not return valid query JSON.'); }
        const sample = Number(query.data?.result?.[0]?.value?.[1]);
        if (!Number.isFinite(sample) || sample <= 0) return verify(false, '', 'Generate checkout traffic so checkout_requests_total has a sample greater than zero.');
        const report = await read(cwd, 'observability-report.txt');
        if (report.trim() !== 'target=up\nmetric=checkout_requests_total') {
          return verify(false, '', 'observability-report.txt must contain target=up and metric=checkout_requests_total.');
        }
        return verify(true, 'Prometheus reports the app target up, the checkout counter has a positive sample, and the handoff receipt is complete.', '');
      }
      case 'project-local-port-recovery': {
        const freed = await probe('lsof', ['-nP', '-iTCP:8095', '-sTCP:LISTEN'], cwd, 5_000);
        if (freed.ready) return verify(false, '', 'Stop the process still listening on port 8095.');
        const moved = await probe('lsof', ['-nP', '-iTCP:8096', '-sTCP:LISTEN'], cwd, 5_000);
        if (!moved.ready) return verify(false, '', 'Start the service on port 8096 and keep it running.');
        const response = await probe('curl', ['-fsS', 'http://127.0.0.1:8096/'], cwd, 5_000);
        if (!response.ready) return verify(false, '', 'The service on 127.0.0.1:8096 is not answering HTTP requests.');
        const report = await read(cwd, 'port-report.txt');
        if (report.trim() !== 'port=8096') return verify(false, '', 'port-report.txt must contain exactly port=8096.');
        return verify(true, 'The old listener is gone, the service answers on 8096, and the recovery receipt is correct.', '');
      }
      case 'project-stacklab-state-backup': {
        const sourceResult = await probe('docker', ['ps', '--filter', 'publish=5432', '--format', '{{.Names}}'], cwd, 10_000);
        const source = sourceResult.ready ? sourceResult.output.split(/\s+/).filter(Boolean)[0] : '';
        if (!source) return verify(false, '', 'Start the Stacklab PostgreSQL container and make sure port 5432 is published.');
        const restore = await probe('docker', ['inspect', '--format', '{{.State.Running}}', 'stacklab-state-restore'], cwd, 10_000);
        if (!restore.ready || restore.output.trim() !== 'true') {
          return verify(false, '', 'Start the disposable stacklab-state-restore container on port 55433.');
        }
        const countSql = 'select count(*) from profiles; select count(*) from learner_state; select count(*) from lab_files;';
        const sourceCounts = await probe('docker', ['exec', source, 'psql', '-U', 'stacklab', '-d', 'stacklab', '-tAc', countSql], cwd, 10_000);
        const restoreCounts = await probe('docker', ['exec', 'stacklab-state-restore', 'psql', '-U', 'stacklab', '-d', 'stacklab_restore', '-tAc', countSql], cwd, 10_000);
        if (!sourceCounts.ready || !restoreCounts.ready) return verify(false, '', 'Query the source and restore databases to compare their table counts.');
        const sourceValues = sourceCounts.output.trim().split(/\s+/).map(Number);
        const restoreValues = restoreCounts.output.trim().split(/\s+/).map(Number);
        if (sourceValues.length !== 3 || restoreValues.length !== 3 || sourceValues.some((value, index) => value !== restoreValues[index])) {
          return verify(false, '', 'The restored profiles, learner_state, and lab_files counts must match the source database.');
        }
        const backup = await stat(join(cwd, 'stacklab-state.sql'));
        if (!backup.size) return verify(false, '', 'stacklab-state.sql is empty. Take a fresh pg_dump.');
        const dump = await readFile(join(cwd, 'stacklab-state.sql'), 'utf8');
        if (!/create table/i.test(dump) || !/lab_files/i.test(dump)) return verify(false, '', 'The dump does not contain the Stacklab tables. Recreate it.');
        const report = await read(cwd, 'state-report.txt');
        const parsed = Object.fromEntries([...report.matchAll(/^(profiles|learner_state|lab_files)=(\d+)$/gm)].map(match => [match[1], Number(match[2])]));
        if (parsed.profiles !== sourceValues[0] || parsed.learner_state !== sourceValues[1] || parsed.lab_files !== sourceValues[2]) {
          return verify(false, '', 'state-report.txt must record the source counts for profiles, learner_state, and lab_files.');
        }
        return verify(true, 'The live state was backed up, restored into a disposable database, and all three table counts match.', '');
      }
      case 'project-postgres-backup': {
        const running = await probe('docker', ['inspect', '--format', '{{.State.Running}}', 'stacklab-pg'], cwd, 10_000);
        if (!running.ready || running.output.trim() !== 'true') {
          return verify(false, '', 'Start the stacklab-pg container on port 55432 before checking.');
        }
        const counts = await probe('docker', ['exec', 'stacklab-pg', 'psql', '-U', 'postgres', '-d', 'shop', '-tAc', 'select count(*) from customers; select count(*) from orders;'], cwd, 10_000);
        if (!counts.ready || counts.output.trim().split(/\s+/).join(',') !== '3,5') {
          return verify(false, '', 'Restore the backup and confirm customers=3 and orders=5.');
        }
        const backup = await stat(join(cwd, 'backup.sql'));
        if (!backup.size) return verify(false, '', 'backup.sql is empty. Take a fresh pg_dump before restoring.');
        const dump = await readFile(join(cwd, 'backup.sql'), 'utf8');
        if (!/create table/i.test(dump)) return verify(false, '', 'backup.sql does not contain the schema. Recreate the dump.');
        const report = await read(cwd, 'restore-report.txt');
        if (report.trim() !== 'customers=3 orders=5 restored=true') {
          return verify(false, '', 'restore-report.txt must contain exactly customers=3 orders=5 restored=true.');
        }
        return verify(true, 'The backup contains the schema, the restore recovered both tables, and the receipt records the verified counts.', '');
      }
      case 'project-compose-localhost': {
        const project = 'stacklab-roadmap';
        let doc;
        try { doc = parse(await read(cwd, 'compose.yaml')); } catch { return verify(false, '', 'compose.yaml could not be parsed. Fix the YAML and save it.'); }
        const web = doc?.services?.web;
        if (!web) return verify(false, '', 'compose.yaml must define a web service.');
        if (!Array.isArray(web.ports) || !web.ports.map(String).includes('127.0.0.1:18080:80')) return verify(false, '', 'Bind web to 127.0.0.1:18080:80 so only the proxy can reach it.');
        if (web.restart !== 'unless-stopped') return verify(false, '', 'Set restart: unless-stopped on the web service.');
        if (!web.healthcheck?.test) return verify(false, '', 'Add an HTTP health check to the web service.');
        if (String(web.logging?.options?.['max-size'] || '') !== '10m') return verify(false, '', 'Add json-file log rotation with max-size 10m.');
        const services = await probe('docker', ['compose', '-p', project, 'ps', '--status', 'running', '--services'], cwd, 10_000);
        if (!services.ready || !services.output.split(/\s+/).includes('web')) return verify(false, '', 'Start the stack with docker compose -p stacklab-roadmap up -d and wait for web to be healthy.');
        const id = await probe('docker', ['compose', '-p', project, 'ps', '-q', 'web'], cwd, 10_000);
        if (!id.ready || !id.output.trim()) return verify(false, '', 'The web service is not running.');
        const inspect = await probe('docker', ['inspect', id.output.trim()], cwd, 10_000);
        if (!inspect.ready) return verify(false, '', 'Inspect the running web container and fix the Compose project.');
        let container;
        try { [container] = JSON.parse(inspect.output); } catch { return verify(false, '', 'The web container could not be inspected.'); }
        if (!container.State?.Running) return verify(false, '', 'The web container is not running.');
        if (container.State?.Health?.Status !== 'healthy') return verify(false, '', 'Wait until docker compose ps reports web as healthy, then check the health check command.');
        if (container.HostConfig?.RestartPolicy?.Name !== 'unless-stopped') return verify(false, '', 'The running container must use the unless-stopped restart policy.');
        const binding = container.HostConfig?.PortBindings?.['80/tcp']?.[0];
        if (!binding || binding.HostIp !== '127.0.0.1' || binding.HostPort !== '18080') return verify(false, '', 'The published port must be 127.0.0.1:18080.');
        const response = await probe('curl', ['-fsS', 'http://127.0.0.1:18080/'], cwd, 5_000);
        if (!response.ready) return verify(false, '', 'curl http://127.0.0.1:18080/ must succeed.');
        const report = await read(cwd, 'compose-report.txt');
        if (report.trim() !== 'port=18080\nrestart=unless-stopped\nhealth=healthy') return verify(false, '', 'compose-report.txt must contain port=18080, restart=unless-stopped, and health=healthy on separate lines.');
        return verify(true, 'The service is healthy on the loopback port with the restart policy and log rotation in place.', '');
      }
      case 'project-compose-daytwo': {
        const project = 'stacklab-daytwo';
        let doc;
        try { doc = parse(await read(cwd, 'compose.yaml')); } catch { return verify(false, '', 'compose.yaml could not be parsed.'); }
        const ports = doc?.services?.web?.ports;
        if (!Array.isArray(ports) || !ports.map(String).includes('127.0.0.1:18081:80')) return verify(false, '', 'Keep web bound to 127.0.0.1:18081:80.');
        const report = await read(cwd, 'daytwo-report.txt');
        if (report.trim() !== 'started=true\nlogs=checked\nexec=ok\nstopped=true') return verify(false, '', 'daytwo-report.txt must record started=true, logs=checked, exec=ok, and stopped=true, then choose Check lab.');
        const running = await probe('docker', ['compose', '-p', project, 'ps', '--status', 'running', '--services'], cwd, 10_000);
        if (running.ready && running.output.trim()) return verify(false, '', 'Run docker compose -p stacklab-daytwo down so the stack is stopped before checking.');
        return verify(true, 'The stack was started, inspected, used via exec, and removed cleanly.', '');
      }
      default:
        return verify(false, '', 'No check is available for this lab.');
    }
  } catch (error) {
    if (error.code === 'ENOENT') {
      const file = error.path?.split('/').at(-1) || 'The required file';
      return verify(false, '', `${file} is missing. Complete the lab steps and check again.`);
    }
    if (error.name === 'YAMLParseError') return verify(false, '', 'The workflow YAML could not be read. Use Validate YAML in the editor.');
    throw error;
  }
}
