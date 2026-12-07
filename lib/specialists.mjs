import { stringify } from 'yaml';

const step = (title, detail, command, why) => ({ title, detail, command, why });

function setValue(doc, path, value) {
  let parent = doc;
  for (const key of path.split('.').slice(0, -1)) parent = parent[key] ??= {};
  parent[path.split('.').at(-1)] = value;
}

function yamlLab({ track, id, title, level = 'Intermediate', minutes = 8, topic, description, file, initial, changes, why }) {
  const expected = structuredClone(initial);
  for (const [path, value] of changes) setValue(expected, path, value);
  const requirement = changes.map(([path, value]) => `${path} = ${JSON.stringify(value)}`).join('; ') + '.';
  return {
    track, id: 'specialist-' + id, title, topic, level, minutes, description, openFile: file,
    files: { [file]: stringify(initial) },
    steps: [
      step('Inspect the current configuration', `Open ${file} and read the current production settings before editing.`, `cat ${file}`, 'A review starts from the exact current state, not from an assumed default.'),
      step('Apply the production hardening', `In ${file}, ${requirement} Preserve unrelated settings, ordering, and types; save when the change set is complete.`, undefined, why),
      step('Verify the saved configuration', `Save ${file}, then choose Check lab. The checker parses the full file and compares it with the expected production state.`, undefined, 'A partial change that breaks another setting is not a safe production review.'),
    ],
    solution: { name: file, format: 'yaml', expected },
  };
}

function jsonLab({ track, id, title, level = 'Intermediate', minutes = 8, topic, description, file, initial, changes, why }) {
  const expected = structuredClone(initial);
  for (const [path, value] of changes) setValue(expected, path, value);
  const requirement = changes.map(([path, value]) => `${path} = ${JSON.stringify(value)}`).join('; ') + '.';
  return {
    track, id: 'specialist-' + id, title, topic, level, minutes, description, openFile: file,
    files: { [file]: JSON.stringify(initial, null, 2) + '\n' },
    steps: [
      step('Inspect the current configuration', `Open ${file} and read the current production settings before editing.`, `cat ${file}`, 'A review starts from the exact current state, not from an assumed default.'),
      step('Apply the production hardening', `In ${file}, ${requirement} Preserve unrelated settings, ordering, and types; save when the change set is complete.`, undefined, why),
      step('Verify the saved configuration', `Save ${file}, then choose Check lab. The checker parses the full file and compares it with the expected production state.`, undefined, 'A partial change that breaks another setting is not a safe production review.'),
    ],
    solution: { name: file, format: 'json', expected },
  };
}

function textLab({ track, id, title, level = 'Intermediate', minutes = 8, topic, description, file, initial, expected, requirement, why }) {
  return {
    track, id: 'specialist-' + id, title, topic, level, minutes, description, openFile: file,
    files: { [file]: initial },
    steps: [
      step('Inspect the current configuration', `Open ${file} and read the current production settings before editing.`, `cat ${file}`, 'A review starts from the exact current state, not from an assumed default.'),
      step('Apply the production hardening', `In ${file}, ${requirement} Preserve unrelated settings and valid syntax; save when the change set is complete.`, undefined, why),
      step('Verify the saved configuration', `Save ${file}, then choose Check lab. The checker compares the saved file with the expected production state.`, undefined, 'A partial change that breaks another setting is not a safe production review.'),
    ],
    solution: { name: file, format: 'text', expected },
  };
}

const composeBase = {
  services: {
    web: {
      image: 'nginx:1.27-alpine',
      ports: ['127.0.0.1:8080:80'],
    },
  },
};

const deployment = {
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: { name: 'checkout', namespace: 'shop' },
  spec: {
    replicas: 2,
    selector: { matchLabels: { app: 'checkout' } },
    template: {
      metadata: { labels: { app: 'checkout' } },
      spec: {
        containers: [{ name: 'checkout', image: 'checkout:2.4.1', ports: [{ containerPort: 8080 }] }],
      },
    },
  },
};

const workflow = {
  name: 'ci',
  on: ['push'],
  permissions: { contents: 'read' },
  jobs: {
    test: {
      'runs-on': 'ubuntu-latest',
      steps: [
        { uses: 'actions/checkout@v4' },
        { run: 'npm test' },
      ],
    },
  },
};

const terraform = {
  terraform: { required_providers: { aws: { source: 'hashicorp/aws', version: '~> 5.0' } } },
  variable: {
    environment: { type: 'string' },
  },
  output: {
    bucket_name: { value: '${aws_s3_bucket.archive.bucket}' },
  },
};

const ansibleInventory = {
  all: {
    hosts: { web1: { ansible_host: '192.0.2.10' } },
  },
};

const ansiblePlaybook = {
  name: 'Deploy checkout',
  hosts: 'all',
  tasks: [{ name: 'Run migrations', command: 'python manage.py migrate' }],
};

const cloudformation = {
  Resources: {
    Archive: {
      Type: 'AWS::S3::Bucket',
      Properties: { Tags: [{ Key: 'Service', Value: 'checkout' }] },
    },
  },
};

const prometheus = {
  groups: [{ name: 'checkout', rules: [{ alert: 'CheckoutErrors', expr: 'rate(http_errors_total[5m]) > 0.05' }] }],
};

const grafana = {
  title: 'Checkout overview',
  panels: [{ title: 'Error rate', targets: [{ expr: 'rate(http_errors_total[5m])' }] }],
};

const networkPolicy = {
  apiVersion: 'networking.k8s.io/v1',
  kind: 'NetworkPolicy',
  metadata: { name: 'checkout-allow', namespace: 'shop' },
  spec: {
    podSelector: { matchLabels: { app: 'checkout' } },
    policyTypes: ['Ingress'],
    ingress: [{ from: [{ podSelector: { matchLabels: { app: 'frontend' } } }] }],
  },
};

const stateful = {
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: { name: 'checkout', namespace: 'shop' },
  spec: {
    replicas: 2,
    selector: { matchLabels: { app: 'checkout' } },
    template: {
      metadata: { labels: { app: 'checkout' } },
      spec: { containers: [{ name: 'checkout', image: 'checkout:2.4.1' }] },
    },
  },
};

export const databasesTrack = { id: 'databases', title: 'Databases', icon: 'server', color: 'blue', labs: [] };

export const specialists = [
  // Docker and Compose
  yamlLab({ track: 'docker', id: 'read-only-root', title: 'Harden a Compose service root filesystem', topic: 'Compose hardening', description: 'A web container can still write to its root filesystem. Apply a read-only root, a non-root user, no new privileges, and dropped capabilities.', file: 'compose.yaml', initial: composeBase, changes: [['services.web.read_only', true], ['services.web.user', '101:101'], ['services.web.cap_drop', ['ALL']], ['services.web.security_opt', ['no-new-privileges:true']]], why: 'A writable root filesystem turns a small application bug into a host-level persistence opportunity.' }),
  yamlLab({ track: 'docker', id: 'resource-limits', title: 'Bound a Compose service with CPU and memory limits', topic: 'Compose hardening', description: 'A noisy worker can starve the host. Add CPU and memory limits plus reservations to the production Compose service.', file: 'compose.yaml', initial: { services: { worker: { image: 'worker:1.8', deploy: { replicas: 1 } } } }, changes: [['services.worker.deploy.resources.limits.cpus', '0.50'], ['services.worker.deploy.resources.limits.memory', '512M'], ['services.worker.deploy.resources.reservations.cpus', '0.25'], ['services.worker.deploy.resources.reservations.memory', '256M']], why: 'Limits protect the host; reservations tell the scheduler what the service needs.' }),
  yamlLab({ track: 'docker', id: 'healthcheck', title: 'Add a real health check to a web container', topic: 'Compose hardening', description: 'The container can be running while the process is dead. Add an HTTP health check with a start period to the web service.', file: 'compose.yaml', initial: composeBase, changes: [['services.web.healthcheck.test', ['CMD', 'wget', '-qO-', 'http://127.0.0.1/health']], ['services.web.healthcheck.interval', '10s'], ['services.web.healthcheck.timeout', '3s'], ['services.web.healthcheck.retries', 5], ['services.web.healthcheck.start_period', '20s']], why: 'Docker can only restart or replace an unhealthy service if it has a meaningful health signal.' }),
  yamlLab({ track: 'docker', id: 'log-rotation', title: 'Stop container logs from filling the disk', topic: 'Compose hardening', description: 'An unconfigured json-file log driver grows without limit. Add rotation for the web service.', file: 'compose.yaml', initial: composeBase, changes: [['services.web.logging.driver', 'json-file'], ['services.web.logging.options.max-size', '10m'], ['services.web.logging.options.max-file', '3']], why: 'Log rotation is a disk-capacity control, not just a logging preference.' }),
  yamlLab({ track: 'docker', id: 'named-network', title: 'Separate a Compose stack with a named network', topic: 'Compose hardening', description: 'The database should not share the default network with every service. Create a named backend network for web and db.', file: 'compose.yaml', initial: { services: { web: { image: 'app:1.2' }, db: { image: 'postgres:17-alpine' } } }, changes: [['services.web.networks', ['frontend', 'backend']], ['services.db.networks', ['backend']], ['networks.frontend.driver', 'bridge'], ['networks.backend.driver', 'bridge'], ['networks.backend.internal', true]], why: 'Network segmentation reduces which service can reach the database.' }),
  yamlLab({ track: 'docker', id: 'compose-secret', title: 'Move a database password out of Compose environment', topic: 'Compose hardening', description: 'The password is visible in the Compose file. Replace it with a file-backed secret.', file: 'compose.yaml', initial: { services: { db: { image: 'postgres:17-alpine', environment: { POSTGRES_PASSWORD: 'change-me' } } } }, changes: [['services.db.environment.POSTGRES_PASSWORD', null], ['services.db.secrets', ['db_password']], ['secrets.db_password.file', './secrets/db_password']], why: 'Compose secrets keep values out of the rendered service environment and image.' }),
  yamlLab({ track: 'docker', id: 'tmpfs-grace', title: 'Give a container safe temporary storage and shutdown', topic: 'Compose hardening', description: 'A worker needs scratch space but should not write to the image, and it needs time to drain on stop.', file: 'compose.yaml', initial: { services: { worker: { image: 'worker:1.8' } } }, changes: [['services.worker.tmpfs', ['/tmp:size=64m']], ['services.worker.stop_grace_period', '30s']], why: 'A bounded tmpfs limits scratch growth, and a graceful stop protects in-flight work.' }),
  yamlLab({ track: 'docker', id: 'build-args', title: 'Pin a build argument for a production image', topic: 'Compose hardening', description: 'The build silently uses an unpinned mode. Add a production build argument and a labeled image tag.', file: 'compose.yaml', initial: { services: { web: { build: { context: '.' }, image: 'web:latest' } } }, changes: [['services.web.build.args.NODE_ENV', 'production'], ['services.web.image', 'web:1.4.0']], why: 'A production build argument and an immutable tag make the deployed image predictable.' }),

  // Kubernetes
  yamlLab({ track: 'kubernetes', id: 'probes', title: 'Add readiness, liveness, and startup probes', topic: 'Kubernetes reliability', description: 'The checkout Deployment has no probes. Add an HTTP readiness probe, a liveness probe, and a startup probe on port 8080.', file: 'deployment.yaml', initial: deployment, changes: [['spec.template.spec.containers.0.readinessProbe.httpGet.path', '/health'], ['spec.template.spec.containers.0.readinessProbe.httpGet.port', 8080], ['spec.template.spec.containers.0.readinessProbe.initialDelaySeconds', 5], ['spec.template.spec.containers.0.livenessProbe.httpGet.path', '/health'], ['spec.template.spec.containers.0.livenessProbe.httpGet.port', 8080], ['spec.template.spec.containers.0.livenessProbe.periodSeconds', 10], ['spec.template.spec.containers.0.startupProbe.httpGet.path', '/health'], ['spec.template.spec.containers.0.startupProbe.failureThreshold', 30]], why: 'Probes distinguish a starting process, a live process, and a process ready for traffic.' }),
  yamlLab({ track: 'kubernetes', id: 'resources', title: 'Right-size checkout requests and limits', topic: 'Kubernetes reliability', description: 'The Deployment has no resource contract. Add CPU and memory requests and limits that fit the checkout service.', file: 'deployment.yaml', initial: deployment, changes: [['spec.template.spec.containers.0.resources.requests.cpu', '100m'], ['spec.template.spec.containers.0.resources.requests.memory', '128Mi'], ['spec.template.spec.containers.0.resources.limits.cpu', '500m'], ['spec.template.spec.containers.0.resources.limits.memory', '512Mi']], why: 'Requests make scheduling honest; limits bound the blast radius of a runaway process.' }),
  yamlLab({ track: 'kubernetes', id: 'pod-security', title: 'Apply a restrictive pod security context', topic: 'Kubernetes security', description: 'The checkout pod runs as root and can write to its image. Add a non-root user, read-only root filesystem, no privilege escalation, and drop all capabilities.', file: 'deployment.yaml', initial: deployment, changes: [['spec.template.spec.securityContext.runAsNonRoot', true], ['spec.template.spec.securityContext.runAsUser', 10001], ['spec.template.spec.containers.0.securityContext.readOnlyRootFilesystem', true], ['spec.template.spec.containers.0.securityContext.allowPrivilegeEscalation', false], ['spec.template.spec.containers.0.securityContext.capabilities.drop', ['ALL']]], why: 'A restrictive pod context limits what an exploited process can do inside the node.' }),
  yamlLab({ track: 'kubernetes', id: 'pdb', title: 'Protect the checkout availability budget', topic: 'Kubernetes reliability', description: 'A voluntary disruption can take both checkout pods down. Add a PodDisruptionBudget that keeps two available.', file: 'pdb.yaml', initial: { apiVersion: 'policy/v1', kind: 'PodDisruptionBudget', metadata: { name: 'checkout', namespace: 'shop' }, spec: { minAvailable: 0, selector: { matchLabels: { app: 'checkout' } } } }, changes: [['spec.minAvailable', 2]], why: 'A PDB makes drains and upgrades respect the availability target.' }),
  yamlLab({ track: 'kubernetes', id: 'network-policy', title: 'Restrict checkout ingress to the frontend', topic: 'Kubernetes security', description: 'Every namespace can reach checkout. Allow ingress only from pods labeled app=frontend on port 8080.', file: 'networkpolicy.yaml', initial: networkPolicy, changes: [['spec.ingress.0.ports', [{ protocol: 'TCP', port: 8080 }]]], why: 'A default-allow cluster needs explicit ingress policy to protect the service.' }),
  yamlLab({ track: 'kubernetes', id: 'hpa', title: 'Add an HPA for checkout traffic', topic: 'Kubernetes scaling', description: 'Checkout has fixed replicas. Add a HorizontalPodAutoscaler from 2 to 10 replicas targeting 70% CPU.', file: 'hpa.yaml', initial: { apiVersion: 'autoscaling/v2', kind: 'HorizontalPodAutoscaler', metadata: { name: 'checkout', namespace: 'shop' }, spec: { scaleTargetRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: 'checkout' }, minReplicas: 1, maxReplicas: 3, metrics: [{ type: 'Resource', resource: { name: 'cpu', target: { type: 'Utilization', averageUtilization: 50 } } }] } }, changes: [['spec.minReplicas', 2], ['spec.maxReplicas', 10], ['spec.metrics.0.resource.target.averageUtilization', 70]], why: 'Autoscaling needs a floor, a ceiling, and a target that matches the service budget.' }),
  yamlLab({ track: 'kubernetes', id: 'ingress', title: 'Publish checkout through an Ingress', topic: 'Kubernetes networking', description: 'The Service is internal. Add an Ingress for status.example.com with a TLS secret and a Prefix path.', file: 'ingress.yaml', initial: { apiVersion: 'networking.k8s.io/v1', kind: 'Ingress', metadata: { name: 'checkout', namespace: 'shop' }, spec: { rules: [{ host: 'example.com', http: { paths: [{ path: '/', pathType: 'Prefix', backend: { service: { name: 'checkout', port: { number: 80 } } } }] } }] } }, changes: [['spec.rules.0.host', 'status.example.com'], ['spec.tls', [{ hosts: ['status.example.com'], secretName: 'status-tls' }]]], why: 'The host, path type, and TLS secret are the public contract for the service.' }),
  yamlLab({ track: 'kubernetes', id: 'cronjob', title: 'Make a cleanup CronJob safe to retry', topic: 'Kubernetes batch', description: 'The cleanup job can overlap with itself. Set a Forbid concurrency policy, bounded history, and an hourly schedule.', file: 'cronjob.yaml', initial: { apiVersion: 'batch/v1', kind: 'CronJob', metadata: { name: 'cleanup', namespace: 'shop' }, spec: { schedule: '* * * * *', concurrencyPolicy: 'Allow', successfulJobsHistoryLimit: 10, failedJobsHistoryLimit: 10, jobTemplate: { spec: { template: { spec: { restartPolicy: 'Never', containers: [{ name: 'cleanup', image: 'busybox:1.36', command: ['sh', '-c', 'echo cleanup'] }] } } } } } }, changes: [['spec.schedule', '0 * * * *'], ['spec.concurrencyPolicy', 'Forbid'], ['spec.successfulJobsHistoryLimit', 3], ['spec.failedJobsHistoryLimit', 1]], why: 'Overlapping cleanup jobs can delete the same data twice; history limits keep the namespace clean.' }),
  yamlLab({ track: 'kubernetes', id: 'service-account', title: 'Disable unused service-account tokens', topic: 'Kubernetes security', description: 'The checkout pod does not call the Kubernetes API but mounts a token. Disable automounting and use the checkout service account.', file: 'deployment.yaml', initial: deployment, changes: [['spec.template.spec.automountServiceAccountToken', false], ['spec.template.spec.serviceAccountName', 'checkout']], why: 'A mounted token is a credential; workloads that do not need it should not receive one.' }),
  yamlLab({ track: 'kubernetes', id: 'init-container', title: 'Wait for the database before starting checkout', topic: 'Kubernetes reliability', description: 'Checkout starts before the database is ready. Add an init container that waits for db:5432 and keep the app container unchanged.', file: 'deployment.yaml', initial: deployment, changes: [['spec.template.spec.initContainers', [{ name: 'wait-for-db', image: 'busybox:1.36', command: ['sh', '-c', 'until nc -z db 5432; do sleep 1; done'] }]]], why: 'An init container turns a race into an explicit startup dependency.' }),

  // CI/CD
  yamlLab({ track: 'ci', id: 'permissions', title: 'Reduce workflow token permissions', topic: 'GitHub Actions security', description: 'The workflow inherits broad token permissions. Set contents to read and actions to read at the workflow level.', file: 'workflow.yaml', initial: workflow, changes: [['permissions.contents', 'read'], ['permissions.actions', 'read']], why: 'A compromised job should not be able to write code or change repository settings.' }),
  yamlLab({ track: 'ci', id: 'concurrency', title: 'Cancel superseded builds', topic: 'GitHub Actions efficiency', description: 'Every push starts a full build. Add a concurrency group by workflow and ref, and cancel superseded runs.', file: 'workflow.yaml', initial: workflow, changes: [['concurrency.group', '${{ github.workflow }}-${{ github.ref }}'], ['concurrency.cancel-in-progress', true]], why: 'Superseded builds waste runner minutes and delay the build that matters.' }),
  yamlLab({ track: 'ci', id: 'matrix', title: 'Test the supported Node versions', topic: 'GitHub Actions coverage', description: 'The test job runs one Node version. Add a non-failing matrix for Node 20 and 22 and wire it into setup-node.', file: 'workflow.yaml', initial: workflow, changes: [['jobs.test.strategy.matrix.node', [20, 22]], ['jobs.test.strategy.fail-fast', false], ['jobs.test.steps.0.uses', 'actions/checkout@v4'], ['jobs.test.steps.1.uses', 'actions/setup-node@v4'], ['jobs.test.steps.1.with.node-version', '${{ matrix.node }}'], ['jobs.test.steps.2.run', 'npm ci && npm test']], why: 'A matrix catches version-specific failures without hiding the other results.' }),
  yamlLab({ track: 'ci', id: 'cache', title: 'Cache npm downloads in CI', topic: 'GitHub Actions performance', description: 'The test job reinstalls dependencies every run. Add actions/cache for the npm cache and make the test step use npm ci.', file: 'workflow.yaml', initial: workflow, changes: [['jobs.test.steps.1.uses', 'actions/cache@v4'], ['jobs.test.steps.1.with.path', '~/.npm'], ['jobs.test.steps.1.with.key', '${{ runner.os }}-npm-${{ hashFiles(\'**/package-lock.json\') }}'], ['jobs.test.steps.2.run', 'npm ci && npm test']], why: 'A cache keyed by the lockfile removes repeated downloads without hiding dependency changes.' }),
  yamlLab({ track: 'ci', id: 'artifacts', title: 'Publish the build artifact with retention', topic: 'GitHub Actions delivery', description: 'The build output disappears with the runner. Upload dist as an artifact named release and retain it for 7 days.', file: 'workflow.yaml', initial: workflow, changes: [['jobs.test.steps.2.uses', 'actions/upload-artifact@v4'], ['jobs.test.steps.2.with.name', 'release'], ['jobs.test.steps.2.with.path', 'dist/'], ['jobs.test.steps.2.with.retention-days', 7]], why: 'Artifacts are the handoff between jobs and the audit trail for a release.' }),
  yamlLab({ track: 'ci', id: 'environment', title: 'Gate a deployment behind an environment', topic: 'GitHub Actions delivery', description: 'The deploy job runs without review or a timeout. Add a production environment, require the test job, and set a 15-minute timeout.', file: 'workflow.yaml', initial: { name: 'deploy', on: ['push'], jobs: { test: { 'runs-on': 'ubuntu-latest', steps: [{ uses: 'actions/checkout@v4' }] }, deploy: { 'runs-on': 'ubuntu-latest', steps: [{ run: './deploy.sh' }] } } }, changes: [['jobs.deploy.environment', 'production'], ['jobs.deploy.needs', 'test'], ['jobs.deploy.timeout-minutes', 15]], why: 'An environment gate makes production access and approval explicit.' }),
  yamlLab({ track: 'ci', id: 'security', title: 'Add a dependency audit gate', topic: 'GitHub Actions security', description: 'The pipeline never checks dependencies. Add a security job with read-only permissions and a high-severity npm audit gate.', file: 'workflow.yaml', initial: workflow, changes: [['jobs.security.runs-on', 'ubuntu-latest'], ['jobs.security.permissions.contents', 'read'], ['jobs.security.steps', [{ uses: 'actions/checkout@v4' }, { run: 'npm audit --audit-level=high' }]]], why: 'A failing audit gate prevents known vulnerable dependencies from shipping silently.' }),
  yamlLab({ track: 'ci', id: 'release', title: 'Create a tag-only release job', topic: 'GitHub Actions delivery', description: 'A release job should run only for version tags and wait for tests. Add the tag condition, need edge, and download the release artifact.', file: 'workflow.yaml', initial: workflow, changes: [['jobs.release.needs', 'test'], ['jobs.release.if', "startsWith(github.ref, 'refs/tags/')"], ['jobs.release.runs-on', 'ubuntu-latest'], ['jobs.release.steps', [{ uses: 'actions/download-artifact@v4', with: { name: 'release' } }, { run: 'gh release create "$GITHUB_REF_NAME" dist/*' }]]], why: 'Tag-only releases keep ordinary pushes from creating production records.' }),

  // Git and repository hygiene
  textLab({ track: 'git', id: 'gitignore', title: 'Keep secrets and build output out of Git', topic: 'Repository hygiene', description: 'The repository currently tracks local build output and would accept an environment file. Harden .gitignore with the required entries.', file: '.gitignore', initial: 'node_modules/\n', expected: 'node_modules/\ndist/\n.env\n*.log\n', requirement: 'add dist/, .env, and *.log so build output, environment files, and logs are ignored; keep node_modules/.', why: 'Ignoring generated and secret files at the repository boundary prevents accidental commits.' }),
  textLab({ track: 'git', id: 'gitattributes', title: 'Normalize line endings across platforms', topic: 'Repository hygiene', description: 'Shell scripts and images need explicit Git attributes for a cross-platform team.', file: '.gitattributes', initial: '* text=auto\n', expected: '* text=auto eol=lf\n*.sh text eol=lf\n*.png binary\n*.jpg binary\n', requirement: 'set * to text=auto eol=lf, *.sh to text eol=lf, and *.png and *.jpg to binary; keep the existing automatic text handling.', why: 'Explicit attributes stop line-ending churn and binary corruption across Windows, macOS, and Linux.' }),
  textLab({ track: 'git', id: 'commit-template', title: 'Add a useful commit message template', topic: 'Collaboration', description: 'The repository needs a commit template that asks for a summary and a reason.', file: '.gitmessage', initial: '# Commit message\n', expected: '# Commit message\n\n<summary>\n\nWhy this change is needed:\n', requirement: 'include a summary line and a Why this change is needed section, while keeping the comment header.', why: 'A template makes the purpose of a change reviewable without opening the diff first.' }),
  textLab({ track: 'git', id: 'codeowners', title: 'Assign code ownership for reviews', topic: 'Collaboration', description: 'Changes currently have no required reviewer. Add owners for the repository, infrastructure, and documentation.', file: 'CODEOWNERS', initial: '# Owners\n', expected: '# Owners\n* @platform-team\n/infra/ @sre-team\n/docs/ @docs-team\n', requirement: 'set the default owner to @platform-team, /infra/ to @sre-team, and /docs/ to @docs-team.', why: 'Code owners turn implicit expertise into a review routing rule.' }),
  textLab({ track: 'git', id: 'pre-commit', title: 'Make the pre-commit hook fail closed', topic: 'Automation', description: 'The hook runs neither tests nor lint and can exit successfully after a failure. Make it strict.', file: 'scripts/pre-commit.sh', initial: '#!/usr/bin/env bash\nnpm test\nnpm run lint\n', expected: '#!/usr/bin/env bash\nset -euo pipefail\nnpm test\nnpm run lint\n', requirement: 'add set -euo pipefail at the top so the hook aborts on the first failing command, and keep both validation commands.', why: 'A pre-commit hook that continues after an error gives false confidence.' }),
  yamlLab({ track: 'git', id: 'branch-protection', title: 'Document a protected main branch policy', topic: 'Collaboration', description: 'The team needs an explicit main-branch policy. Require two approvals, the ci and security checks, and no force pushes.', file: 'branch-protection.yaml', initial: { branch: 'main', required_approvals: 0, required_checks: [], enforce_admins: false, allow_force_pushes: true }, changes: [['required_approvals', 2], ['required_checks', ['ci', 'security']], ['enforce_admins', true], ['allow_force_pushes', false]], why: 'A protected main branch makes review and CI gates non-optional.' }),

  // Cloud and infrastructure
  jsonLab({ track: 'infra', id: 's3-backend', title: 'Move Terraform state to an encrypted S3 backend', topic: 'Terraform state', description: 'Terraform state is local and unencrypted. Configure the S3 backend with the platform state bucket, key, region, and encryption.', file: 'backend.tf.json', initial: { terraform: { backend: {} } }, changes: [['terraform.backend.s3.bucket', 'platform-terraform-state'], ['terraform.backend.s3.key', 'stacklab/checkout/terraform.tfstate'], ['terraform.backend.s3.region', 'us-east-1'], ['terraform.backend.s3.encrypt', true]], why: 'Remote encrypted state enables safe collaboration and prevents local state loss.' }),
  jsonLab({ track: 'infra', id: 'provider-pin', title: 'Pin the Terraform AWS provider', topic: 'Terraform providers', description: 'The provider has no version constraint. Pin it to the supported 5.x line and keep the source.', file: 'providers.tf.json', initial: terraform, changes: [['terraform.required_providers.aws.version', '~> 5.0']], why: 'A version constraint prevents an unreviewed provider upgrade during apply.' }),
  jsonLab({ track: 'infra', id: 'variable-validation', title: 'Reject unsupported environment values', topic: 'Terraform inputs', description: 'The environment variable accepts anything. Add validation for dev, staging, and prod.', file: 'variables.tf.json', initial: terraform, changes: [['variable.environment.description', 'Deployment environment'], ['variable.environment.validation.condition', 'contains(["dev", "staging", "prod"], var.environment)'], ['variable.environment.validation.error_message', 'Environment must be dev, staging, or prod.']], why: 'Validation turns a late apply failure into a clear input error.' }),
  jsonLab({ track: 'infra', id: 'module-version', title: 'Pin the network module version', topic: 'Terraform modules', description: 'The network module points at an unversioned local path. Use the approved registry source and version.', file: 'main.tf.json', initial: { module: { network: { source: './modules/network' } } }, changes: [['module.network.source', 'terraform-aws-modules/vpc/aws'], ['module.network.version', '5.8.1']], why: 'Pinned modules make plans reproducible across workstations and CI.' }),
  jsonLab({ track: 'infra', id: 'sensitive-output', title: 'Mark the database password output sensitive', topic: 'Terraform security', description: 'A database password is exposed as a normal output. Mark the output sensitive without removing it.', file: 'outputs.tf.json', initial: { output: { db_password: { value: '${var.db_password}' } } }, changes: [['output.db_password.sensitive', true]], why: 'Sensitive outputs are redacted from plan and apply logs.' }),
  yamlLab({ track: 'infra', id: 'ansible-inventory', title: 'Harden the Ansible inventory connection', topic: 'Ansible inventory', description: 'The inventory uses an implicit local connection. Set the production user, key file, and strict host-key checking.', file: 'inventory.yaml', initial: ansibleInventory, changes: [['all.vars.ansible_user', 'deploy'], ['all.vars.ansible_ssh_private_key_file', '~/.ssh/stacklab_deploy'], ['all.vars.ansible_python_interpreter', '/usr/bin/python3'], ['all.vars.host_key_checking', true]], why: 'An explicit identity and host-key check make remote execution auditable.' }),
  yamlLab({ track: 'infra', id: 'ansible-playbook', title: 'Serialize a database migration playbook', topic: 'Ansible execution', description: 'The migration can run on every host at once. Enable become, serialize to one host, and hide secret output.', file: 'playbook.yaml', initial: ansiblePlaybook, changes: [['become', true], ['serial', 1], ['tasks.0.no_log', true]], why: 'Serial execution and no_log protect a migration and its secret input.' }),
  yamlLab({ track: 'infra', id: 'cloudformation-s3', title: 'Harden a CloudFormation S3 bucket', topic: 'CloudFormation storage', description: 'The archive bucket has no encryption, versioning, or public-access block. Add all three controls.', file: 'template.yaml', initial: cloudformation, changes: [['Resources.Archive.Properties.BucketEncryption.ServerSideEncryptionConfiguration', [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }]], ['Resources.Archive.Properties.VersioningConfiguration.Status', 'Enabled'], ['Resources.Archive.Properties.PublicAccessBlockConfiguration', { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true }]], why: 'Encryption, versioning, and public-access blocks cover the common S3 data-loss and exposure paths.' }),
  yamlLab({ track: 'infra', id: 'cloudformation-iam', title: 'Apply least privilege to a CloudFormation role', topic: 'CloudFormation security', description: 'The application role can manage every S3 object. Restrict it to GetObject and PutObject on the archive prefix.', file: 'template.yaml', initial: { Resources: { AppRole: { Type: 'AWS::IAM::Role', Properties: { AssumeRolePolicyDocument: {}, Policies: [{ PolicyName: 'archive', PolicyDocument: { Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] } }] } } } }, changes: [['Resources.AppRole.Properties.Policies.0.PolicyDocument.Statement.0.Action', ['s3:GetObject', 's3:PutObject']], ['Resources.AppRole.Properties.Policies.0.PolicyDocument.Statement.0.Resource', 'arn:aws:s3:::archive/*']], why: 'Specific actions and resources keep a compromised role from reaching unrelated data.' }),
  textLab({ track: 'infra', id: 'ansible-cfg', title: 'Make Ansible output and retries production-safe', topic: 'Ansible configuration', description: 'The repository has no ansible.cfg. Add strict host-key checking, disable retry files, and use the YAML callback.', file: 'ansible.cfg', initial: '[defaults]\n', expected: '[defaults]\nhost_key_checking = True\nretry_files_enabled = False\nstdout_callback = yaml\n', requirement: 'add host_key_checking = True, retry_files_enabled = False, and stdout_callback = yaml under [defaults].', why: 'Strict host checking protects credentials, and clean output makes automation reviews readable.' }),

  // Observability
  yamlLab({ track: 'observe', id: 'error-alert', title: 'Alert on checkout error rate', topic: 'Prometheus alerting', description: 'No alert fires when checkout errors rise. Add a HighErrorRate alert for a 5% rate over 5 minutes with critical severity.', file: 'rules.yaml', initial: prometheus, changes: [['groups.0.rules.0.alert', 'HighErrorRate'], ['groups.0.rules.0.expr', 'rate(http_errors_total[5m]) / rate(http_requests_total[5m]) > 0.05'], ['groups.0.rules.0.for', '5m'], ['groups.0.rules.0.labels.severity', 'critical']], why: 'An alert needs a ratio, a duration, and a severity to be actionable.' }),
  yamlLab({ track: 'observe', id: 'recording-rule', title: 'Record a reusable error-rate series', topic: 'Prometheus recording', description: 'The same error-rate expression is copied into dashboards. Add a recording rule named job:http_errors:rate5m.', file: 'rules.yaml', initial: prometheus, changes: [['groups.0.name', 'recording'], ['groups.0.rules.0.record', 'job:http_errors:rate5m'], ['groups.0.rules.0.expr', 'rate(http_errors_total[5m])']], why: 'A recording rule centralizes a calculation and keeps dashboards consistent.' }),
  yamlLab({ track: 'observe', id: 'relabel', title: 'Attach the service label during scrape', topic: 'Prometheus discovery', description: 'Scraped metrics lack a stable service label. Relabel the service target from the job name.', file: 'prometheus.yaml', initial: { scrape_configs: [{ job_name: 'checkout', static_configs: [{ targets: ['checkout:8080'] }] }] }, changes: [['scrape_configs.0.relabel_configs', [{ source_labels: ['job'], target_label: 'service' }]]], why: 'A consistent service label is what dashboards and alerts use to group the right series.' }),
  yamlLab({ track: 'observe', id: 'alert-route', title: 'Route critical alerts to the pager', topic: 'Alertmanager', description: 'All alerts currently go to the default receiver. Add a critical route to the pager with a 1h repeat interval.', file: 'alertmanager.yaml', initial: { route: { receiver: 'default', routes: [] } }, changes: [['route.routes', [{ match: { severity: 'critical' }, receiver: 'pager', repeat_interval: '1h' }]]], why: 'Routing critical pages separately prevents noisy alerts from delaying response.' }),
  jsonLab({ track: 'observe', id: 'grafana-panel', title: 'Fix the checkout error-rate dashboard query', topic: 'Grafana', description: 'The dashboard panel divides two raw counters instead of rates. Set the panel title and query to the 5-minute error ratio.', file: 'dashboard.json', initial: grafana, changes: [['panels.0.title', 'Checkout error rate'], ['panels.0.targets.0.expr', 'rate(http_errors_total[5m]) / rate(http_requests_total[5m])']], why: 'Dashboard queries must reflect rates, not counter totals, to guide an on-call response.' }),
  yamlLab({ track: 'observe', id: 'promtail', title: 'Ship logs with an explicit Promtail job', topic: 'Log collection', description: 'Promtail has no server port or client. Add the listen port, Loki URL, and the application job.', file: 'promtail.yaml', initial: { server: {}, clients: [], scrape_configs: [] }, changes: [['server.http_listen_port', 9080], ['clients', [{ url: 'http://loki:3100/loki/api/v1/push' }]], ['scrape_configs', [{ job_name: 'checkout', static_configs: [{ targets: ['localhost'], labels: { service: 'checkout' } }] }]]], why: 'A log pipeline needs a destination, a port, and a labeled source to be searchable.' }),
  yamlLab({ track: 'observe', id: 'otel-collector', title: 'Configure an OpenTelemetry collector pipeline', topic: 'Tracing', description: 'The collector has no exporter. Add OTLP receivers, a logging exporter, and a traces pipeline.', file: 'otel.yaml', initial: { receivers: {}, processors: {}, exporters: {}, service: { pipelines: {} } }, changes: [['receivers.otlp.protocols.grpc', {}], ['exporters.logging.verbosity', 'normal'], ['service.pipelines.traces.receivers', ['otlp']], ['service.pipelines.traces.exporters', ['logging']]], why: 'A collector without a pipeline silently drops traces.' }),
  yamlLab({ track: 'observe', id: 'slo', title: 'Define a 30-day checkout SLO', topic: 'SRE', description: 'The team needs an explicit availability objective. Set the target, window, and fast-burn threshold.', file: 'slo.yaml', initial: { service: 'checkout', objective: 0, window: '7d', fast_burn: 0 }, changes: [['objective', '99.9'], ['window', '30d'], ['fast_burn', 14.4]], why: 'An SLO needs a target, a measurement window, and a burn-rate response threshold.' }),

  // Networking and security
  textLab({ track: 'network', id: 'nginx-tls', title: 'Terminate TLS at Nginx', topic: 'Nginx TLS', description: 'The status page is HTTP-only. Add a redirect and a TLS server with certificate paths and a health endpoint.', file: 'nginx.conf', initial: 'server {\n    listen 80;\n    root /usr/share/nginx/html;\n}\n', expected: 'server {\n    listen 80;\n    return 301 https://$host$request_uri;\n}\nserver {\n    listen 443 ssl;\n    ssl_certificate /etc/nginx/certs/tls.crt;\n    ssl_certificate_key /etc/nginx/certs/tls.key;\n    root /usr/share/nginx/html;\n    location /health { return 200 "ok\\n"; }\n}\n', requirement: 'make port 80 redirect to HTTPS, add a 443 ssl server with /etc/nginx/certs/tls.crt and tls.key, and keep a /health response of ok.', why: 'A redirect and a TLS listener must be configured together for a complete cutover.' }),
  textLab({ track: 'network', id: 'nginx-rate-limit', title: 'Rate-limit the public API at Nginx', topic: 'Nginx protection', description: 'The API has no request-rate guard. Add a 10r/s per-IP zone and apply it with a 20-request burst.', file: 'nginx.conf', initial: 'http {\n    server {\n        listen 80;\n        location /api/ { proxy_pass http://api:8080; }\n    }\n}\n', expected: 'http {\n    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;\n    server {\n        listen 80;\n        location /api/ { limit_req zone=api burst=20 nodelay; proxy_pass http://api:8080; }\n    }\n}\n', requirement: 'add limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s, then apply limit_req zone=api burst=20 nodelay in the /api/ location.', why: 'A modest per-IP limit absorbs bursts while bounding abusive clients.' }),
  yamlLab({ track: 'network', id: 'ufw-policy', title: 'Audit a UFW default-deny policy', topic: 'Host firewall', description: 'The host firewall currently allows everything. Set default deny incoming, allow 22, 80, and 443, and enable UFW.', file: 'ufw.yaml', initial: { enabled: false, default_incoming: 'allow', default_outgoing: 'allow', allow_ports: [] }, changes: [['enabled', true], ['default_incoming', 'deny'], ['default_outgoing', 'allow'], ['allow_ports', ['22/tcp', '80/tcp', '443/tcp']]], why: 'Default deny plus the three public service ports is the minimum host baseline.' }),
  textLab({ track: 'network', id: 'ssh-hardening', title: 'Harden SSH for a public VPS', topic: 'SSH security', description: 'The SSH daemon still permits root and password login. Disable both and require keys.', file: 'sshd.conf', initial: 'PermitRootLogin yes\nPasswordAuthentication yes\nPubkeyAuthentication yes\nMaxAuthTries 6\n', expected: 'PermitRootLogin no\nPasswordAuthentication no\nPubkeyAuthentication yes\nMaxAuthTries 3\n', requirement: 'set PermitRootLogin to no, PasswordAuthentication to no, keep PubkeyAuthentication yes, and lower MaxAuthTries to 3.', why: 'Key-only, non-root SSH removes the two most common credential attacks.' }),
  textLab({ track: 'network', id: 'haproxy-backend', title: 'Add a health-checked HAProxy backend', topic: 'Load balancing', description: 'The proxy has a frontend but no backend. Add the app backend at 127.0.0.1:8080 with an HTTP check.', file: 'haproxy.conf', initial: 'frontend http\n    bind *:80\n    default_backend app\n', expected: 'frontend http\n    bind *:80\n    default_backend app\n\nbackend app\n    server app1 127.0.0.1:8080 check\n', requirement: 'add a backend app with server app1 127.0.0.1:8080 check.', why: 'A backend without a health check can keep routing traffic to a dead process.' }),
  textLab({ track: 'network', id: 'dns-record', title: 'Publish the status host in DNS', topic: 'DNS', description: 'The status page has no DNS record. Add an A record for status.example.com and a short TTL.', file: 'zone.db', initial: '$TTL 3600\n@ IN SOA ns1.example.com. admin.example.com. (\n  2026120801 3600 900 604800 300 )\n', expected: '$TTL 3600\n@ IN SOA ns1.example.com. admin.example.com. (\n  2026120801 3600 900 604800 300 )\nstatus 300 IN A 192.0.2.40\n', requirement: 'add a status A record pointing to 192.0.2.40 with TTL 300.', why: 'A short TTL lets the team move the status host during an incident without waiting an hour.' }),
  textLab({ track: 'network', id: 'nftables', title: 'Write a default-drop nftables policy', topic: 'Packet filtering', description: 'The host has no nftables policy. Add a filter table with a default-drop input chain that accepts established traffic, SSH, and HTTPS.', file: 'firewall.nft', initial: 'table inet filter {\n}\n', expected: 'table inet filter {\n    chain input {\n        type filter hook input priority 0; policy drop;\n        ct state established,related accept\n        tcp dport 22 accept\n        tcp dport 443 accept\n    }\n}\n', requirement: 'add an input chain with policy drop that accepts established/related traffic, TCP 22, and TCP 443.', why: 'An explicit default-drop policy is safer than relying on an implicit allow.' }),

  // Databases
  textLab({ track: 'databases', id: 'postgres-memory', title: 'Right-size PostgreSQL memory settings', topic: 'PostgreSQL configuration', description: 'The checkout database uses tiny defaults. Set shared_buffers, work_mem, max_connections, and slow-query logging.', file: 'postgresql.conf', initial: 'shared_buffers = 128MB\nwork_mem = 4MB\nmax_connections = 500\nlog_min_duration_statement = -1\n', expected: 'shared_buffers = 256MB\nwork_mem = 16MB\nmax_connections = 100\nlog_min_duration_statement = 500ms\n', requirement: 'set shared_buffers = 256MB, work_mem = 16MB, max_connections = 100, and log_min_duration_statement = 500ms.', why: 'Memory settings and a lower connection ceiling protect the database from its own traffic.' }),
  textLab({ track: 'databases', id: 'pg-hba', title: 'Restrict PostgreSQL host authentication', topic: 'PostgreSQL access', description: 'The database accepts password auth from anywhere. Require peer locally, TLS plus scram for the private network, and reject public hosts.', file: 'pg_hba.conf', initial: 'local all all trust\nhost all all 0.0.0.0/0 md5\n', expected: 'local all all peer\nhostssl all all 10.0.0.0/8 scram-sha-256\nhost all all 0.0.0.0/0 reject\n', requirement: 'set local connections to peer, allow hostssl from 10.0.0.0/8 with scram-sha-256, and reject host connections from 0.0.0.0/0.', why: 'The authentication file is the database network boundary; trust and public md5 entries undermine it.' }),
  textLab({ track: 'databases', id: 'index-plan', title: 'Add a non-blocking index for order lookups', topic: 'PostgreSQL performance', description: 'Order lookups scan the table because customer_id is unindexed. Add a concurrent index without locking writes.', file: 'indexes.sql', initial: '-- indexes\n', expected: 'CREATE INDEX CONCURRENTLY idx_orders_customer_id ON orders (customer_id);\n', requirement: 'add CREATE INDEX CONCURRENTLY idx_orders_customer_id ON orders (customer_id);.', why: 'CONCURRENTLY avoids a write lock on a production orders table.' }),
  yamlLab({ track: 'databases', id: 'backup-policy', title: 'Define a verified PostgreSQL backup policy', topic: 'Database recovery', description: 'The policy has no schedule, retention, encryption, or restore check. Add all four controls.', file: 'backup-policy.yaml', initial: { schedule: '', retention_days: 0, encryption: '', verify_restore: false }, changes: [['schedule', '0 2 * * *'], ['retention_days', 30], ['encryption', 'aes-256'], ['verify_restore', true]], why: 'An unverified backup is only a hope; the policy must schedule, encrypt, retain, and verify.' }),
];
