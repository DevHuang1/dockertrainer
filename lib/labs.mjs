import { vpsTrack } from './vps.mjs';
import { incidents } from './incidents.mjs';
import { projectsTrack } from './projects.mjs';
import { specialists, databasesTrack } from './specialists.mjs';
import { roadmapLabs, replacedLabIds } from './roadmap.mjs';
import { hints } from './hints.mjs';
import { buildExercises, extraTracks } from './exercises.mjs';
const page = '<!doctype html><title>Stacklab</title><h1>Hello from Stacklab</h1>\n';

const deploy = (name) => `apiVersion: v1
kind: Namespace
metadata:
  name: stacklab
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
  namespace: stacklab
spec:
  replicas: 1
  selector:
    matchLabels:
      app: ${name}
  template:
    metadata:
      labels:
        app: ${name}
    spec:
      containers:
        - name: web
          image: nginx:alpine
          ports:
            - containerPort: 80
`;

const workflow = (name, commands) => `name: ${name}

on: [push, pull_request]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
${commands.map(([title, run]) => `      - name: ${title}\n        run: ${run}\n`).join('')}`;

const publish = `from pathlib import Path
import shutil
import sys

if len(sys.argv) != 3 or sys.argv[1] not in ("publish", "activate") or sys.argv[2] not in ("v1", "v2"):
    raise SystemExit("Usage: deploy.py publish|activate v1|v2")

action, version = sys.argv[1:]
release = Path("releases") / version
if action == "publish":
    release.parent.mkdir(exist_ok=True)
    if release.exists():
        shutil.rmtree(release)
    shutil.copytree("site", release)

if not (release / "index.html").is_file():
    raise SystemExit(f"Release {version} has not been published.")

# Swap the link so a request sees either the previous or next release.
temporary = Path(".next-release")
temporary.unlink(missing_ok=True)
temporary.symlink_to(release, target_is_directory=True)
temporary.replace("live")
print(f"Active release: {version}")
`;

const smoke = `from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen

handler = partial(SimpleHTTPRequestHandler, directory="live")
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
    worker = Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        with urlopen(f"http://127.0.0.1:{server.server_port}/index.html", timeout=5) as result:
            print(f"Smoke test HTTP {result.status}")
            print(result.read().decode().strip())
    finally:
        server.shutdown()
        worker.join()
`;

const kube = 'kubectl --context "$STACKLAB_KUBE_CONTEXT"';
const step = (title, detail, command, why) => ({ title, detail, command, why });

export const tracks = [
  {
    id: 'linux', title: 'Linux Essentials', icon: 'terminal', color: 'indigo',
    labs: [
      {
        id: 'missing-file', title: 'Find and fix a missing file', level: 'Beginner', minutes: 5,
        description: 'Get comfortable with the shell by investigating a real file error and fixing it from the command line.',
        sample: ['pwd', 'ls', 'cat notes.txt'],
        files: { 'README.md': '# Linux workspace\n\nUse the terminal to create and read notes.txt.\n', 'scripts/welcome.sh': 'printf "Hello from Stacklab\\n"\n' },
        steps: [
          step('Explore your workspace', 'Run pwd to print the current lab directory, then ls -la to list every entry, including hidden files. Confirm you are inside the missing-file workspace before creating anything.', 'pwd && ls -la', 'Everything later is relative to this folder; knowing the path and files prevents editing the wrong copy.'),
          step('Inspect the error', 'Run cat notes.txt. It must fail because the file does not exist. Select the full `cat: notes.txt: No such file or directory` line in the terminal and open Inspect an error to see the cause and the suggested next step.', 'cat notes.txt', 'Reading the real error teaches you to diagnose a missing path instead of guessing at the cause.'),
          step('Create and read the file', 'Do not use nano for this browser lab; use the command below to create notes.txt non-interactively. It writes exactly one line, `Hello, Stacklab!`, then reads the file back. Confirm the output is that single line with no extra text. If an interactive command ever appears stuck, press Ctrl+C instead of restarting Bash.', "printf 'Hello, Stacklab!\\n' > notes.txt && cat notes.txt", 'A non-interactive command works in both the host and container shells, and writing then reading verifies the fix immediately.'),
        ],
      },
      {
        id: 'search-logs', title: 'Filter application logs', level: 'Beginner', minutes: 7,
        description: 'Use grep, pipes, and redirection to turn a noisy log into a short incident report.',
        files: { 'app.log': 'INFO service started\nWARN retrying request\nERROR database timeout\nINFO request finished\nERROR payment queue stalled\n' },
        steps: [
          step('Read the raw log', 'Run cat -n app.log to print all five log lines with 1-based line numbers. Identify every line that starts with ERROR and note its line number for the investigation.', 'cat -n app.log', 'Line numbers give you a shared reference for the rest of the investigation.'),
          step('Count errors with a pipe', 'Run grep ERROR app.log | wc -l. The result must be a single integer equal to the number of lines that begin with ERROR; do not count INFO or WARN lines.', 'grep ERROR app.log | wc -l', 'A count turns a noisy log into a measurable symptom before you filter further.'),
          step('Save the matches', 'Run grep ERROR app.log > errors.log, then cat errors.log. errors.log must contain only the two ERROR lines, in their original order, with no INFO or WARN lines.', 'grep ERROR app.log > errors.log && cat errors.log', 'A saved report is what the next person can read without rerunning your commands.'),
        ],
      },
      {
        id: 'permissions', title: 'Make a script executable', level: 'Beginner', minutes: 6,
        description: 'Read file permissions, reproduce a permission error, and grant execute access to the owner.',
        files: { 'hello.sh': '#!/usr/bin/env bash\nprintf "The script ran successfully.\\n"\n' },
        steps: [
          step('Check the file mode', 'Run ls -l hello.sh and read the ten-character mode string. The owner execute bit is the fourth character; it is currently `-`, so the owner cannot execute the script.', 'ls -l hello.sh', 'The mode string shows exactly which permission is missing before you change anything.'),
          step('Try running the script', 'Run ./hello.sh directly. Bash must report `Permission denied`; select that line and use Inspect an error to connect it to the missing execute bit.', './hello.sh', 'Reproducing the failure confirms the cause and gives you a before-and-after check.'),
          step('Grant execute permission', 'Run chmod u+x hello.sh to add execute permission for the owner only, then run ls -l hello.sh to confirm the owner bits become rwx. Finally run ./hello.sh; it must print `The script ran successfully.`', 'chmod u+x hello.sh && ./hello.sh', 'Only the owner needs execute here, so the smallest change fixes it without widening access.'),
        ],
      },
    ],
  },
  {
    id: 'docker', title: 'Docker', icon: 'box', color: 'blue',
    labs: [
      {
        id: 'first-container', title: 'Run your first container', level: 'Beginner', minutes: 8, runtime: 'docker',
        description: 'Run an Nginx container, read its logs, and use a published local port to reach it.',
        files: {},
        steps: [
          step('Check the daemon', 'Run docker version. Confirm both Client and Server sections appear and the Server section includes a Version; if the Server section is missing, start your Docker engine before continuing.', 'docker version', 'If the client cannot reach an engine, no container command will work, so this check comes first.'),
          step('Start the container', 'Run the inserted docker run command. It starts nginx:alpine detached, names the container stacklab-web, and publishes container port 80 on a random host port bound only to 127.0.0.1.', 'docker run -d --name stacklab-web -p 127.0.0.1::80 nginx:alpine', 'A named, local-only container is easy to inspect later and does not expose the port beyond your machine.'),
          step('Inspect the running service', 'Run docker logs stacklab-web to confirm Nginx started, then docker port stacklab-web 80 to read the assigned host port. The mapping must show 80/tcp on 127.0.0.1 with a nonzero port.', 'docker logs stacklab-web && docker port stacklab-web 80', 'Logs show whether the process started, and the port mapping tells you where to connect.'),
        ],
        cleanup: 'docker rm -f stacklab-web',
      },
      {
        id: 'build-image', title: 'Build a custom image', level: 'Beginner', minutes: 10, runtime: 'docker',
        description: 'Use a Dockerfile and its build context to package an HTML page into an image.',
        files: { 'Dockerfile': 'FROM nginx:alpine\n\n# Copy index.html to /usr/share/nginx/html/index.html\n', 'index.html': page },
        openFile: 'Dockerfile',
        steps: [
          step('Edit the Dockerfile', 'Open Dockerfile in the Editor and add exactly one instruction after the FROM line: `COPY index.html /usr/share/nginx/html/index.html`. Save the file; do not change the FROM line or add other instructions.', undefined, 'The Dockerfile is the build recipe; the COPY line is what puts your page into the image.'),
          step('Build the image', 'Run docker build -t stacklab-site:local . from the lab directory. The final period is the build context and must not be omitted; wait for the build to finish without errors.', 'docker build -t stacklab-site:local .', 'Tagging gives the image a stable name, and the context is the set of files the build can see.'),
          step('Read the result', 'Run docker run --rm stacklab-site:local cat /usr/share/nginx/html/index.html. The output must be the full contents of index.html, including `Hello from Stacklab`.', 'docker run --rm stacklab-site:local cat /usr/share/nginx/html/index.html', 'Running the image proves the file landed at the path Nginx serves, not just that the build succeeded.'),
        ],
        cleanup: 'docker image rm stacklab-site:local',
      },
      {
        id: 'compose', title: 'Bring up services with Compose', level: 'Intermediate', minutes: 12, runtime: 'compose',
        description: 'Write service definitions in YAML and use Compose to manage the application together.',
        files: { 'compose.yaml': 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "127.0.0.1::80"\n' },
        openFile: 'compose.yaml',
        steps: [
          step('Add a service', 'Open compose.yaml. Under the existing `services:` key, add a sibling `cache:` entry at the same indentation as `web:`, with `image: redis:alpine`. Do not remove, rename, or reindent the web service.', undefined, 'Compose treats each key under services as one container, so the cache service is defined the same way as web.'),
          step('Validate your YAML', 'Run docker compose -p stacklab-compose config. It must exit 0 and print the resolved project containing both web and cache services; fix any YAML or reference error before continuing.', 'docker compose -p stacklab-compose config', 'Compose validates the whole project before starting anything, catching YAML and reference mistakes early.'),
          step('Start and list the services', 'Run docker compose -p stacklab-compose up -d, then docker compose -p stacklab-compose ps. Both services must exist and show State `running` with a published port for web.', 'docker compose -p stacklab-compose up -d && docker compose -p stacklab-compose ps', 'Starting and then listing confirms both services run and their ports are assigned.'),
        ],
        cleanup: 'docker compose -p stacklab-compose down',
      },
    ],
  },
  {
    id: 'kubernetes', title: 'Kubernetes', icon: 'helm', color: 'violet',
    labs: [
      {
        id: 'deployment', title: 'Apply and scale a Deployment', level: 'Intermediate', minutes: 12, runtime: 'kube',
        description: 'Use a manifest to create a Deployment, then change the desired replica count and watch the rollout.',
        files: { 'deployment.yaml': deploy('stacklab-demo') }, openFile: 'deployment.yaml',
        steps: [
          step('Inspect the practice cluster', 'Run the inserted kubectl cluster-info command with STACKLAB_KUBE_CONTEXT. Confirm the server address belongs to your practice cluster and the command exits 0 before applying anything.', kube + ' cluster-info', 'Applying to the wrong cluster is hard to undo, so confirm the context before creating anything.'),
          step('Apply the manifest', 'Run kubectl apply -f deployment.yaml. It must report the stacklab namespace and deployment/stacklab-demo as created, or configured on a re-run, with no validation error.', kube + ' apply -f deployment.yaml', 'The manifest is declarative; kubectl creates the namespace and Deployment from the file.'),
          step('Scale from YAML', 'Open deployment.yaml, change `spec.replicas` from 1 to 2, and save. Reapply the file, then run rollout status for deployment/stacklab-demo and wait until it reports `successfully rolled out`.', kube + ' apply -f deployment.yaml && ' + kube + ' -n stacklab rollout status deployment/stacklab-demo --timeout=120s', 'Editing the source file and reapplying keeps the cluster and the manifest in sync.'),
        ],
        cleanup: kube + ' -n stacklab delete deployment stacklab-demo',
      },
      {
        id: 'service', title: 'Connect a Service to pods', level: 'Intermediate', minutes: 12, runtime: 'kube',
        description: 'Match a Service selector to a Deployment label, then check which pods receive traffic.',
        files: { 'service.yaml': deploy('stacklab-service-web') + '---\napiVersion: v1\nkind: Service\nmetadata:\n  name: stacklab-web\n  namespace: stacklab\nspec:\n  selector:\n    app: incorrect-label\n  ports:\n    - port: 80\n      targetPort: 80\n' },
        openFile: 'service.yaml',
        steps: [
          step('Apply and inspect the Service', 'Apply service.yaml, then describe service stacklab-web in namespace stacklab. The Endpoints line must be empty because the starter selector `app: incorrect-label` matches no pod.', kube + ' apply -f service.yaml && ' + kube + ' -n stacklab describe service stacklab-web', 'The empty endpoints show the selector mismatch, and you need that evidence before fixing it.'),
          step('Fix the selector', 'Open service.yaml and change only `spec.selector.app` from `incorrect-label` to `stacklab-service-web`. Keep the Service name, namespace, port, and targetPort unchanged, then save.', undefined, 'The selector is the only link between the Service and its pods; a wrong label sends traffic nowhere.'),
          step('Verify the endpoints', 'Reapply service.yaml, wait for the deployment rollout to finish, then describe the Service again. The Endpoints line must list a pod IP on port 80.', kube + ' apply -f service.yaml && ' + kube + ' -n stacklab rollout status deployment/stacklab-service-web --timeout=120s && ' + kube + ' -n stacklab describe service stacklab-web', 'Endpoints with addresses prove traffic can reach the pods.'),
        ],
        cleanup: kube + ' -n stacklab delete service stacklab-web && ' + kube + ' -n stacklab delete deployment stacklab-service-web',
      },
      {
        id: 'configmap', title: 'Manage a ConfigMap', level: 'Intermediate', minutes: 8, runtime: 'kube',
        description: 'Keep a runtime setting in Kubernetes and verify that an edit to the manifest reaches the cluster.',
        files: { 'configmap.yaml': 'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: stacklab\n---\napiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: stacklab-settings\n  namespace: stacklab\ndata:\n  LOG_LEVEL: info\n' },
        openFile: 'configmap.yaml',
        steps: [
          step('Apply the initial configuration', 'Run kubectl apply -f configmap.yaml. It must create the stacklab namespace and the stacklab-settings ConfigMap with `data.LOG_LEVEL: info` and no validation error.', kube + ' apply -f configmap.yaml', 'Creating the object first gives you a known value to compare after the edit.'),
          step('Change the configuration', 'Open configmap.yaml and change only the `data.LOG_LEVEL` value from `info` to `debug`. Keep the namespace, ConfigMap name, and data key unchanged, then save.', undefined, 'Editing the manifest keeps the desired state in version control instead of changing the cluster by hand.'),
          step('Read the cluster value', 'Reapply configmap.yaml, then run the inserted JSONPath command to print `.data.LOG_LEVEL`. The output must be exactly `debug` followed by a newline.', kube + " apply -f configmap.yaml && " + kube + " -n stacklab get configmap stacklab-settings -o jsonpath='{.data.LOG_LEVEL}' && printf '\\n'", 'Reading the value back proves the apply actually reached the cluster.'),
        ],
        cleanup: kube + ' -n stacklab delete configmap stacklab-settings',
      },
    ],
  },
  {
    id: 'ci', title: 'CI/CD Pipelines', icon: 'workflow', color: 'amber',
    labs: [
      {
        id: 'pipeline-test', title: 'Fix a failing CI test', level: 'Beginner', minutes: 9,
        description: 'Run the same Bash test a CI workflow runs, fix the failing fixture, and rerun the command.',
        files: { '.github/workflows/ci.yml': workflow('Stacklab CI', [['Run tests', 'bash scripts/test.sh']]), 'release.txt': 'draft\n', 'scripts/test.sh': '#!/usr/bin/env bash\nset -eu\nactual=$(cat release.txt)\nif [ "$actual" != "ready" ]; then\n  printf "FAIL: expected ready, received %s\\n" "$actual" >&2\n  exit 1\nfi\nprintf "PASS: release is ready\\n"\n' },
        openFile: '.github/workflows/ci.yml',
        steps: [
          step('Find the test command', 'Open `.github/workflows/ci.yml` and locate `jobs.verify.steps`. Read the step named `Run tests`; its `run` value is `bash scripts/test.sh`, which is the exact command CI executes.', undefined, 'The workflow tells you exactly what CI runs, so you can reproduce the same failure locally.'),
          step('Reproduce the failure', 'Run bash scripts/test.sh. It must exit non-zero and print `FAIL: expected ready, received draft`; that confirms the release.txt fixture, not the test logic, causes the failure.', 'bash scripts/test.sh', 'Running the same command separates a code problem from a CI environment problem.'),
          step('Fix the fixture and rerun', 'Write exactly `ready` followed by a newline to release.txt, then rerun bash scripts/test.sh. It must exit 0 and print `PASS: release is ready`.', "printf 'ready\\n' > release.txt && bash scripts/test.sh", 'Changing the fixture and rerunning proves the failure was the data, not the test logic.'),
        ],
      },
      {
        id: 'pipeline-build', title: 'Build a release artifact', level: 'Beginner', minutes: 10,
        description: 'Package a build output, wire the command into a workflow, and inspect the resulting archive.',
        files: { '.github/workflows/build.yml': workflow('Stacklab build', [['Build release', 'echo "Replace this with the build command"']]), 'index.html': page, 'scripts/build.sh': '#!/usr/bin/env bash\nset -eu\nmkdir -p dist\ntar -czf dist/site.tar.gz index.html\nprintf "Built dist/site.tar.gz\\n"\n' },
        openFile: '.github/workflows/build.yml',
        steps: [
          step('Set the workflow command', 'Open `.github/workflows/build.yml` and replace the `Build release` step\'s `run` value `echo "Replace this with the build command"` with `bash scripts/build.sh`. Save the file and confirm the Editor reports no YAML errors.', undefined, 'The workflow is the automation contract, and the run field is what CI will execute.'),
          step('Build the artifact', 'Run bash scripts/build.sh. It must create `dist/site.tar.gz` and print `Built dist/site.tar.gz`; confirm the file exists with ls -l dist/site.tar.gz.', 'bash scripts/build.sh', 'Running the same command locally catches script errors before CI does.'),
          step('Inspect the archive', 'Run tar -tzf dist/site.tar.gz to list the archive contents without unpacking it. The listing must include `index.html` and no unrelated files.', 'tar -tzf dist/site.tar.gz', 'Listing the archive verifies the expected file is inside without trusting the build log.'),
        ],
      },
      {
        id: 'local-delivery', title: 'Deploy and roll back a release', level: 'Intermediate', minutes: 12,
        description: 'Publish two versions locally, smoke-test them over HTTP, and roll back without rebuilding.',
        files: {
          'site/index.html': '<!doctype html><title>Stacklab release</title><h1>Release 1</h1>\n',
          'scripts/deploy.py': publish,
          'scripts/smoke.py': smoke,
        },
        openFile: 'site/index.html',
        steps: [
          step('Publish version one', 'Run `python3 scripts/deploy.py publish v1` to copy site/ into releases/v1 and point the live symlink at it, then run `python3 scripts/smoke.py`. It must report HTTP 200 and `Release 1`.', 'python3 scripts/deploy.py publish v1 && python3 scripts/smoke.py', 'A baseline release gives you something to roll back to and proves the deploy path works.'),
          step('Prepare version two', 'Open site/index.html and change the `<h1>` text from `Release 1` to `Release 2`, then save. Do not modify releases/v1, which must keep the original page for rollback.', undefined, 'Changing the source before publishing shows what a new release contains while v1 stays intact.'),
          step('Deploy the updated page', 'Run `python3 scripts/deploy.py publish v2`, then `python3 scripts/smoke.py`. The output must show HTTP 200 and `Release 2`.', 'python3 scripts/deploy.py publish v2 && python3 scripts/smoke.py', 'The smoke test proves the new version is actually served, not just published.'),
          step('Roll back to version one', 'Run `python3 scripts/deploy.py activate v1`, then `python3 scripts/smoke.py`. The live symlink must serve v1 again with HTTP 200 and `Release 1`, without rebuilding anything.', 'python3 scripts/deploy.py activate v1 && python3 scripts/smoke.py', 'Re-pointing the symlink restores service without rebuilding, which is the point of keeping releases.'),
        ],
      },
      {
        id: 'act-run', title: 'Run a workflow locally', level: 'Intermediate', minutes: 14, runtime: 'act',
        description: 'Use act to run a GitHub Actions job in Docker and stop the pipeline before packaging when a check fails.',
        files: { '.github/workflows/verify.yml': workflow('Stacklab verify', [['Run tests', 'bash scripts/test.sh'], ['Package', 'tar -czf /tmp/stacklab-site.tar.gz index.html']]), 'index.html': page, 'scripts/test.sh': '#!/usr/bin/env bash\nset -eu\ngrep -q "Hello from Stacklab" index.html\nprintf "PASS: page content\\n"\n' },
        openFile: '.github/workflows/verify.yml',
        steps: [
          step('Initialize the workspace as a repo', 'Run the inserted git init, git add, and git commit sequence in the lab directory. Confirm `git status --short` is empty and `git log --oneline` shows the commit `Add practice workflow`.', 'git init -b main && git add . && git -c user.name=Stacklab -c user.email=lab@localhost commit -m "Add practice workflow"', 'act reads Git metadata to decide which workflows and events to run.'),
          step('List the jobs', 'Run `act push -l`. It must parse `.github/workflows/verify.yml` and list the `verify` job for the push event without a workflow error.', 'act push -l', 'Listing jobs confirms the workflow parses and shows the job name to target.'),
          step('Run the verify job', 'Run `act push -j verify -P ubuntu-latest=catthehacker/ubuntu:act-latest`. Wait for act to exit with status 0; only then does the `&&` write `passed` to `.pipeline-result`. If the test fails, fix index.html and rerun.', "act push -j verify -P ubuntu-latest=catthehacker/ubuntu:act-latest && printf 'passed\\n' > .pipeline-result", 'Running in a container matches CI more closely, and the exit status tells you whether the gate passed.'),
        ],
        cleanup: 'rm -rf .git .pipeline-result',
      },
    ],
  },
  {
    id: 'git', title: 'Git & Automation', icon: 'branch', color: 'green',
    labs: [
      {
        id: 'git-commit', title: 'Make your first commit', level: 'Beginner', minutes: 7, runtime: 'git',
        description: 'Follow one file through the working tree, staging area, and local Git history.',
        files: { 'README.md': '# Stacklab Git practice\n' },
        steps: [
          step('Initialize the repository', 'Run `git init -b main`, then `git status --short`. The command must create `.git` and list README.md as an untracked file (`?? README.md`).', 'git init -b main && git status --short', 'git init creates the metadata that makes the folder a repository.'),
          step('Stage the README', 'Run `git add README.md`, then `git diff --cached`. The cached diff must show README.md as a new file with its heading line, and nothing else staged.', 'git add README.md && git diff --cached', 'Staging lets you review exactly what will go into the commit.'),
          step('Commit and inspect history', 'Run the inserted commit command with its one-command name and email, then `git log --oneline -1`. It must show exactly one commit with message `Add lab README`.', 'git -c user.name=Stacklab -c user.email=lab@localhost commit -m "Add lab README" && git log --oneline -1', 'The commit records the snapshot, and the log confirms the history.'),
        ],
        cleanup: 'rm -rf .git',
      },
      {
        id: 'git-branch', title: 'Work on a feature branch', level: 'Beginner', minutes: 9, runtime: 'git',
        description: 'Create a branch for a small change and verify that the original branch still points at the base commit.',
        files: { 'README.md': '# Stacklab branch practice\n' },
        steps: [
          step('Create a base commit', 'Initialize this lab\'s repo on main, stage README.md, and commit it with message `Base commit`. Confirm `git log --oneline` shows exactly one commit.', 'git init -b main && git add README.md && git -c user.name=Stacklab -c user.email=lab@localhost commit -m "Base commit"', 'A branch needs a starting commit to diverge from.'),
          step('Create a branch', 'Run `git switch -c feature/readme`, then append one line `Feature branch change.` to README.md. `git branch --show-current` must print `feature/readme`.', "git switch -c feature/readme && printf '\\nFeature branch change.\\n' >> README.md", 'Working on a branch keeps main unchanged while you experiment.'),
          step('Commit on the new branch', 'Stage and commit README.md with message `Update README`, then run `git log --oneline --decorate --all`. `main` must stay on the base commit while `feature/readme` points to the new commit.', 'git add README.md && git -c user.name=Stacklab -c user.email=lab@localhost commit -m "Update README" && git log --oneline --decorate --all', 'Comparing branch tips shows the feature advanced without moving main.'),
        ],
        cleanup: 'rm -rf .git',
      },
      {
        id: 'shell-guard', title: 'Automate a deployment check', level: 'Intermediate', minutes: 8,
        description: 'Use exit codes to keep an automation step from running with a missing setting.',
        files: { 'scripts/check.sh': '#!/usr/bin/env bash\nset -eu\n: "${APP_ENV:?APP_ENV is required}"\nprintf "Ready for %s\\n" "$APP_ENV"\n' },
        steps: [
          step('Run without a setting', 'Run `env -u APP_ENV bash scripts/check.sh`. Bash must exit non-zero with `APP_ENV is required` and must not print `Ready for ...`.', 'env -u APP_ENV bash scripts/check.sh', 'Seeing the real error shows how a missing variable stops the script before it runs.'),
          step('Set the variable for one command', 'Run `APP_ENV=staging bash scripts/check.sh`. It must print exactly `Ready for staging`; the variable applies only to this command and does not persist.', 'APP_ENV=staging bash scripts/check.sh', 'A one-command variable keeps the setting scoped and avoids leaking it into later commands.'),
          step('Gate the next step', 'Run the inserted `APP_ENV=staging bash scripts/check.sh && printf \'ready\\n\' > deploy.ready`. The check must succeed first; deploy.ready must then contain exactly `ready`.', "APP_ENV=staging bash scripts/check.sh && printf 'ready\\n' > deploy.ready", '&& only writes the marker when the check succeeds, which is how automation avoids false readiness.'),
        ],
      },
    ],
  },
];

const practiceTrack = {
  id: 'practice',
  title: 'Practice Drills',
  icon: 'terminal',
  color: 'green',
  core: false,
  labs: buildExercises(),
};

tracks.push(...extraTracks, databasesTrack, vpsTrack, projectsTrack, practiceTrack);
for (const exercise of [...incidents, ...specialists.filter(lab => !replacedLabIds.has(lab.id)), ...roadmapLabs]) tracks.find(track => track.id === exercise.track).labs.push(exercise);

const defaultHint = step => step.command
  ? 'Use the Command block, then compare the output with "Output to expect".'
  : 'Open the Editor, make the file change described above, and save it before checking.';

for (const track of tracks) {
  for (const lab of track.labs) {
    lab.steps = lab.steps.map((step, index) => {
      const extra = hints[lab.id]?.[index];
      return {
        ...step,
        hint: step.hint || extra?.hint || defaultHint(step),
        answer: step.answer || extra?.answer || step.command || step.detail,
      };
    });
  }
}

export const labs = new Map(tracks.flatMap(track => track.labs.map(lab => [lab.id, { ...lab, track: track.id }])));
