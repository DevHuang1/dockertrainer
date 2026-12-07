const step = (title, detail, command, why) => ({ title, detail, command, why });

const composeApp = `from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DATA = Path("/data")
DATA.mkdir(parents=True, exist_ok=True)
COUNTER = DATA / "counter"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            body, status = "ok", 200
        elif self.path == "/visit":
            count = int(COUNTER.read_text()) + 1 if COUNTER.exists() else 1
            COUNTER.write_text(str(count))
            body, status = f"visits={count}", 200
        else:
            body, status = "status page", 200
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
`;

const composeDockerfile = `FROM python:3.12-alpine

WORKDIR /app
COPY app.py .
EXPOSE 8080
CMD ["python", "app.py"]
`;

const composeStarter = `services:
  web:
    build: .
    ports:
      - "127.0.0.1:8080:8080"
  cache:
    image: redis:alpine
`;

const composeReadme = `# Production status stack

This Compose project is the practice environment for the "Make a Compose stack production-ready" project.

The starter works, but it is not ready for a restart or a host reboot:

- \`web\` has no restart policy.
- \`web\` has no health check.
- The visit counter is written inside the container, so it disappears when the container is recreated.
- Both services are started together, but only \`web\` is reachable from the host.

Read \`app.py\` and the Compose file before changing anything.
`;

const incidentAlerts = `18:07 ALERT CheckoutP99High p99=1.9s threshold=0.8s
18:09 ALERT CheckoutErrorRateHigh 5xx=4.0% threshold=0.1%
18:12 PAGE CheckoutSLOLow availability=99.2% target=99.9%
`;

const incidentRequests = `interval requests failures p99_ms
17:55 2000 5 410
18:00 2200 8 430
18:05 2400 90 1900
18:10 2600 180 2500
18:15 2800 160 2300
18:20 3000 157 2200
`;

const incidentMetrics = `time db_pool_active db_pool_max checkout_p99_ms
17:55 4 20 410
18:00 6 20 430
18:05 20 5 1900
18:10 5 5 2500
18:15 5 5 2300
18:20 5 5 2200
`;

const incidentDeploy = `18:02 deploy checkout-api v2.14.0 by release-bot
18:02 config DB_POOL_SIZE changed 20 -> 5
18:03 rollout complete
`;

const incidentRunbook = `# Checkout runbook

## Roll back the last deployment

\`\`\`sh
kubectl rollout undo deployment/checkout-api -n shop
kubectl rollout status deployment/checkout-api -n shop --timeout=120s
\`\`\`

## Check the database pool

The application reads \`DB_POOL_SIZE\` from its environment. The production value is 20.
A value of 5 exhausts the pool under normal checkout traffic.

## Confirm recovery

- p99 latency below 800 ms
- 5xx rate below 0.1%
- no sustained pool waits
`;

const incidentTemplate = `# Postmortem: checkout SLO breach

## Summary

_What happened, in two or three sentences._

## Impact

_How many requests failed, for how long, and which users were affected._

## Root cause

_The specific change or condition that caused the incident._

## Detection

_Which alert or signal detected it, and how long detection took._

## Response

_What the responder did, including the mitigation and verification._

## Action items

- _Prevent the same change from reaching production._
- _Detect pool saturation before customers see errors._
- _Add a test or review check for this class of configuration change._
`;

const gitSetup = `#!/usr/bin/env bash
set -eu

rm -rf .git
git init -b main
git config user.name Stacklab
git config user.email lab@localhost
printf '.stacklab_history\\n.stacklab-initialized\\n' > .gitignore
mkdir -p app
printf 'timeout=30\\n' > app/config.txt
git add .
git commit -m "Base checkout configuration"
git switch -c feature/checkout
printf 'timeout=60\\nretry=3\\n' > app/config.txt
git commit -am "Add retry budget to checkout"
git switch main
printf 'timeout=30\\nretry=5\\n' > app/config.txt
git commit -am "Tune checkout retry budget"
`;

const gitTest = `#!/usr/bin/env bash
set -eu

grep -q '^timeout=30$' app/config.txt
grep -q '^retry=3$' app/config.txt
printf 'PASS: checkout configuration\\n'
`;

const gitReadme = `# Checkout configuration merge

\`scripts/setup.sh\` builds a small repository with two branches that edit the same
\`app/config.txt\` file. Your job is to merge \`feature/checkout\` into \`main\`, resolve
the conflict so the release keeps the production timeout and the feature retry
budget, run the test, and tag the release.
`;

const databaseSchema = `create table if not exists customers (
  id integer primary key,
  name text not null
);

create table if not exists orders (
  id integer primary key,
  customer_id integer not null references customers(id),
  total_cents integer not null
);
`;

const databaseSeed = `insert into customers (id, name) values
  (1, 'Ada Lovelace'),
  (2, 'Grace Hopper'),
  (3, 'Katherine Johnson');

insert into orders (id, customer_id, total_cents) values
  (101, 1, 1299),
  (102, 1, 4500),
  (103, 2, 9900),
  (104, 3, 250),
  (105, 3, 7800);
`;

const databaseIncident = `# Database recovery drill

The \`shop\` database is the practice copy of the order service. A bad migration
is about to run in the change window. Before it does, prove that you can:

1. take a logical backup,
2. survive a destructive truncate,
3. restore the backup, and
4. produce a restore receipt with the verified row counts.

Use the disposable PostgreSQL container on port 55432. Do not use the Stacklab
state database on port 5432.
`;

const databaseReadme = `# PostgreSQL backup and restore

The schema creates \`customers\` and \`orders\`. The seed inserts 3 customers and
5 orders. Your restore receipt must prove both counts after the restore.
`;

const tlsPage = `<!doctype html>
<title>Stacklab secure status</title>
<h1>Secure status page</h1>
<p>The cutover is working.</p>
`;

const tlsNginx = `server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location /health {
        add_header Content-Type text/plain;
        return 200 "ok\\n";
    }
}
`;

const tlsCompose = `services:
  web:
    image: nginx:alpine
    ports:
      - "127.0.0.1:8080:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./site:/usr/share/nginx/html:ro
`;

const tlsCert = `#!/usr/bin/env bash
set -eu
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 2 \\
  -keyout certs/key.pem -out certs/cert.pem \\
  -subj "/CN=localhost"
`;

const tlsReadme = `# TLS cutover

The starter serves the status page over HTTP only. Before cutover, the host must:

1. redirect HTTP to HTTPS,
2. serve the page over TLS on port 8443, and
3. keep a plain-text \`/health\` endpoint available over HTTPS.

Generate a short-lived self-signed certificate for this rehearsal. Do not use it
for a real public host.
`;

const metricsApp = `from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REQUESTS = 0


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        global REQUESTS
        if self.path == "/checkout":
            REQUESTS += 1
            body = f"checked out {REQUESTS}\\n"
        elif self.path == "/metrics":
            body = (
                "# HELP checkout_requests_total Checkout requests handled.\\n"
                "# TYPE checkout_requests_total counter\\n"
                f"checkout_requests_total {REQUESTS}\\n"
            )
        elif self.path == "/health":
            body = "ok\\n"
        else:
            body = "status page\\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("0.0.0.0", 8090), Handler).serve_forever()
`;

const metricsDockerfile = `FROM python:3.12-alpine

WORKDIR /app
COPY app.py .
EXPOSE 8090
CMD ["python", "app.py"]
`;

const metricsPrometheus = `global:
  scrape_interval: 5s

scrape_configs: []
`;

const metricsCompose = `services:
  app:
    build: .
    ports:
      - "127.0.0.1:8090:8090"
  prometheus:
    image: prom/prometheus:v2.55.1
    ports:
      - "127.0.0.1:9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
`;

const metricsReadme = `# Checkout observability

The application exposes a Prometheus counter at \`/metrics\`. Prometheus is running
but has no scrape job. Add one targeting \`app:8090\`, generate checkout traffic,
and prove that the target is up and the counter has a sample.
`;

const portServe = `#!/usr/bin/env bash
set -eu
PORT=\${PORT:-8095}
exec python3 -m http.server "$PORT" --bind 127.0.0.1
`;

const portReadme = `# Local port recovery

A small status service is started with \`scripts/serve.sh\`. The script defaults to
port 8095. Two copies of the same service cannot listen on the same port, so this
exercise has you reproduce the conflict, identify the owner, release the port, and
move the service to 8096.

Use \`lsof -nP -iTCP:8095 -sTCP:LISTEN\` to inspect the listener. Keep the final
service on 127.0.0.1:8096 and write \`port=8096\` to port-report.txt.
`;

const stateBackupReadme = `# Stacklab state backup

Stacklab stores browser profiles, progress, and lab files in PostgreSQL. Before a
schema change, prove that you can take a logical backup of that live state and
restore it into a separate disposable database.

Find the running Stacklab PostgreSQL container with:

\`\`\`sh
docker ps --filter publish=5432 --format '{{.Names}}'
\`\`\`

Do not stop or alter the source database. The restore container is separate on
port 55433.
`;

export const projectsTrack = {
  id: 'projects', title: 'Real-World Projects', icon: 'layers', color: 'violet',
  labs: [
    {
      id: 'project-compose-stack', title: 'Make a Compose stack production-ready', level: 'Advanced', minutes: 25, runtime: 'compose',
      description: 'You inherit a working status-page stack that is not ready for restarts or a reboot. Add a named data volume, a health check, and a restart policy, then prove the visit counter survives a container restart.',
      files: {
        'compose.yaml': composeStarter,
        'Dockerfile': composeDockerfile,
        'app.py': composeApp,
        'README.md': composeReadme,
      },
      openFile: 'compose.yaml',
      steps: [
        step('Inspect the starter stack', 'Read compose.yaml, Dockerfile, app.py, and README.md. Identify which service owns the visit counter, what path it writes to, and which production settings are missing.', 'cat compose.yaml Dockerfile app.py README.md', 'You cannot make a stack reliable until you know where its state lives and what can restart it.'),
        step('Add durability and health', 'Edit compose.yaml without deleting the existing `build: .`, `ports`, or `cache` service. Add a named volume `appdata` mounted at `/data` on web, set `restart: unless-stopped`, and add a health check that runs `python -c "import urllib.request; urllib.request.urlopen(\'http://127.0.0.1:8080/health\')"`. Define the volume at the top level. Keep the loopback port binding unchanged.', undefined, 'Named volumes survive container replacement, and a health check plus restart policy lets Docker recover the service without a human.'),
        step('Build and start the stack', 'Run docker compose -p stacklab-proj-compose up -d --build. Wait until docker compose -p stacklab-proj-compose ps shows web as healthy and cache as running.', 'docker compose -p stacklab-proj-compose up -d --build', 'Compose only validates the real wiring when it builds the image, creates the volume, and starts the health check.'),
        step('Prove the counter survives a restart', 'Run curl -fsS http://127.0.0.1:8080/visit, restart web with docker compose -p stacklab-proj-compose restart web, wait for health, then run the same curl again. The visit count must continue from the previous value, not reset to 1.', 'curl -fsS http://127.0.0.1:8080/visit && docker compose -p stacklab-proj-compose restart web && sleep 3 && curl -fsS http://127.0.0.1:8080/visit', 'A volume is only proven by writing, replacing the container, and reading the same data back.'),
        step('Verify the production settings', 'Choose Check lab. The check inspects the running web container, its health, its restart policy, the named volume at /data, the loopback port, the HTTP health endpoint, and the persisted counter.', undefined, 'Production readiness is a property of the running system, not just the YAML file.'),
      ],
      cleanup: 'docker compose -p stacklab-proj-compose down -v',
    },
    {
      id: 'project-incident-game-day', title: 'Run a checkout incident game day', level: 'Advanced', minutes: 30,
      description: 'A deploy at 18:02 is followed by checkout latency and 5xx alerts. Reconstruct the incident from alerts, request logs, pool metrics, and release notes, choose the mitigation, and write the postmortem and action items.',
      files: {
        'alerts.log': incidentAlerts,
        'requests.log': incidentRequests,
        'metrics.log': incidentMetrics,
        'deploy.log': incidentDeploy,
        'runbook.md': incidentRunbook,
        'postmortem-template.md': incidentTemplate,
      },
      openFile: 'alerts.log',
      steps: [
        step('Reconstruct the timeline', 'Read alerts.log, deploy.log, runbook.md, requests.log, and metrics.log. Write timeline.md with the deploy time, the first customer-impact alert, the pool saturation evidence, and the mitigation decision time. Use one timestamped bullet per event.', 'cat alerts.log deploy.log runbook.md requests.log metrics.log', 'Incident response starts with a shared, evidence-backed timeline, not a guess about the root cause.'),
        step('Quantify customer impact', 'Calculate the checkout error rate across all request rows and find the peak p99 latency. Write impact.txt with exactly two lines: `error_rate=4.00%` and `p99_ms=2500`. Do not round differently.', undefined, 'An incident needs a precise impact statement before you can choose a mitigation or write an honest review.'),
        step('Choose the mitigation', 'Write decision.txt with exactly `rollback`. The deploy log and pool metrics show a configuration regression, so rolling back the release is the fastest safe mitigation.', undefined, 'The first mitigation should reduce customer impact, not wait for a perfect root-cause analysis.'),
        step('Write the postmortem', 'Create postmortem.md using the headings from postmortem-template.md. Explain that DB_POOL_SIZE changed from 20 to 5, that the connection pool saturated, and that the rollback restored service. Include at least two action items that prevent recurrence or improve detection.', undefined, 'A useful postmortem explains system behavior, not just which person ran the command.'),
        step('Submit the incident record', 'Choose Check lab. The check verifies impact.txt, decision.txt, timeline.md, and the required postmortem sections and evidence.', undefined, 'The handoff record must be complete enough for someone who was not on call to understand and act.'),
      ],
    },
    {
      id: 'project-git-merge-release', title: 'Resolve a checkout merge conflict and tag a release', level: 'Intermediate', minutes: 20, runtime: 'git',
      description: 'Two branches changed the same checkout configuration. Merge the feature into main, preserve the production timeout and the new retry budget, run the release test, and create an annotated v1.0.0 tag.',
      files: {
        'app/config.txt': 'timeout=30\n',
        'scripts/setup.sh': gitSetup,
        'scripts/test.sh': gitTest,
        'README.md': gitReadme,
      },
      openFile: 'app/config.txt',
      steps: [
        step('Create the branch history', 'Run `bash scripts/setup.sh` to build the repository, then inspect both branches with `git log --oneline --graph --all`. Confirm main and feature/checkout edit the same config line.', 'bash scripts/setup.sh && git log --oneline --graph --all', 'You need to see the divergence before merging so the conflict is expected, not a surprise.'),
        step('Merge and resolve the conflict', 'Run `git switch main && git merge feature/checkout`. Resolve app/config.txt to exactly `timeout=30` followed by `retry=3`. Stage the file and commit the merge with `git commit -m "Merge checkout retry settings"`.', 'git switch main && git merge feature/checkout', 'The production timeout must stay at 30, while the feature retry budget must be added; neither side wins by deleting the other.'),
        step('Run the release test', 'Run `bash scripts/test.sh`. It must print `PASS: checkout configuration` and exit zero before you tag the release.', 'bash scripts/test.sh', 'A merge is not complete until the release contract is verified.'),
        step('Tag the release', 'Create an annotated tag with `git tag -a v1.0.0 -m "Checkout release"`, then run `git log --oneline --graph --decorate --all` and confirm the tag points at the merge commit.', 'git tag -a v1.0.0 -m "Checkout release" && git log --oneline --graph --decorate --all', 'An annotated tag records who released what, unlike a lightweight pointer.'),
        step('Verify the release state', 'Choose Check lab. The check verifies a clean working tree, the merge commit, the resolved config, the passing test, and the annotated tag.', undefined, 'Release state is the combination of history, content, tests, and tag, not just the tag alone.'),
      ],
      cleanup: 'rm -rf .git',
    },
    {
      id: 'project-postgres-backup', title: 'Restore a PostgreSQL database after data loss', level: 'Advanced', minutes: 25, runtime: 'docker',
      description: 'A destructive change is about to hit the order database. Load the shop schema, take a logical backup, simulate data loss, restore the backup, and produce a receipt with the verified row counts.',
      files: {
        'schema.sql': databaseSchema,
        'seed.sql': databaseSeed,
        'incident.md': databaseIncident,
        'README.md': databaseReadme,
      },
      openFile: 'incident.md',
      steps: [
        step('Start the disposable database', 'Remove any previous practice container and volume, then start postgres:17-alpine as stacklab-pg on 127.0.0.1:55432 with database shop, password stacklab, and the named volume stacklab-pgdata at /var/lib/postgresql/data.', 'docker rm -f stacklab-pg 2>/dev/null || true\ndocker volume rm stacklab-pgdata 2>/dev/null || true\ndocker run -d --name stacklab-pg -e POSTGRES_PASSWORD=stacklab -e POSTGRES_DB=shop -p 127.0.0.1:55432:5432 -v stacklab-pgdata:/var/lib/postgresql/data postgres:17-alpine', 'The practice database must be isolated from the Stacklab state database on port 5432.'),
        step('Wait for readiness', 'Run `until docker exec stacklab-pg pg_isready -U postgres -d shop; do sleep 1; done`. Continue only when the server reports that it accepts connections.', 'until docker exec stacklab-pg pg_isready -U postgres -d shop; do sleep 1; done', 'Loading schema before the server accepts connections produces a misleading failure.'),
        step('Load schema and seed', 'Load schema.sql and seed.sql with `docker exec -i stacklab-pg psql -U postgres -d shop < schema.sql` and the same command for seed.sql. Verify the counts are customers=3 and orders=5.', 'docker exec -i stacklab-pg psql -U postgres -d shop < schema.sql\ndocker exec -i stacklab-pg psql -U postgres -d shop < seed.sql\ndocker exec stacklab-pg psql -U postgres -d shop -tAc "select count(*) from customers; select count(*) from orders;"', 'A backup is only meaningful when you know the exact state it is supposed to restore.'),
        step('Take the logical backup', 'Run `docker exec stacklab-pg pg_dump --clean --if-exists -U postgres -d shop > backup.sql`, then confirm backup.sql is non-empty and contains the table definition. The clean flags make the dump replayable into the same database.', 'docker exec stacklab-pg pg_dump --clean --if-exists -U postgres -d shop > backup.sql && wc -c backup.sql && grep -m1 "CREATE TABLE" backup.sql', 'A dump that is empty or truncated is worse than no backup because it looks successful.'),
        step('Simulate the data-loss event', 'Truncate both tables with `docker exec stacklab-pg psql -U postgres -d shop -c "TRUNCATE orders, customers;"`, then confirm both counts are zero.', 'docker exec stacklab-pg psql -U postgres -d shop -c "TRUNCATE orders, customers;"\ndocker exec stacklab-pg psql -U postgres -d shop -tAc "select count(*) from customers; select count(*) from orders;"', 'Restoring an untouched database does not prove the backup works.'),
        step('Restore and record the receipt', 'Restore with `docker exec -i stacklab-pg psql -U postgres -d shop < backup.sql`, verify customers=3 and orders=5, then write restore-report.txt with exactly `customers=3 orders=5 restored=true`.', 'docker exec -i stacklab-pg psql -U postgres -d shop < backup.sql\ndocker exec stacklab-pg psql -U postgres -d shop -tAc "select count(*) from customers; select count(*) from orders;"\nprintf "customers=3 orders=5 restored=true\\n" > restore-report.txt', 'The receipt is the audit trail that proves the restore, not the restore command itself.'),
        step('Verify the recovery', 'Choose Check lab. The check verifies the container is running, both row counts are restored, backup.sql contains a schema, and the receipt matches the expected counts.', undefined, 'Recovery is complete only when the data and the evidence agree.'),
      ],
      cleanup: 'docker rm -f stacklab-pg; docker volume rm stacklab-pgdata',
    },
    {
      id: 'project-nginx-tls', title: 'Cut a status page over to HTTPS', level: 'Advanced', minutes: 20, runtime: 'compose',
      description: 'A status page is still served over plain HTTP. Generate a rehearsal certificate, redirect HTTP to HTTPS on 8443, keep the health endpoint available, and verify the live cutover with curl.',
      files: {
        'site/index.html': tlsPage,
        'nginx.conf': tlsNginx,
        'compose.yaml': tlsCompose,
        'scripts/make-cert.sh': tlsCert,
        'README.md': tlsReadme,
      },
      openFile: 'nginx.conf',
      steps: [
        step('Generate the rehearsal certificate', 'Run `bash scripts/make-cert.sh`, then inspect the subject with `openssl x509 -in certs/cert.pem -noout -subject`. The certificate is self-signed and valid for this local rehearsal only.', 'bash scripts/make-cert.sh && openssl x509 -in certs/cert.pem -noout -subject', 'The TLS listener cannot start until the certificate and key exist at the configured paths.'),
        step('Add TLS and the redirect', 'Edit nginx.conf so port 80 returns a 301 redirect to `https://$host:8443$request_uri`, and add a `listen 443 ssl` server with `ssl_certificate /etc/nginx/certs/cert.pem`, `ssl_certificate_key /etc/nginx/certs/key.pem`, the site root, and the `/health` endpoint. In compose.yaml, add `"127.0.0.1:8443:443"` and mount `./certs:/etc/nginx/certs:ro`; keep the existing 8080 port and site mount.', undefined, 'The redirect and the TLS server are both required; a certificate without a listener does not complete the cutover.'),
        step('Start and test the cutover', 'Run `docker compose -p stacklab-nginx-tls up -d`, then verify `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" http://127.0.0.1:8080/`, `curl -k -s -o /dev/null -w "%{http_code}" https://127.0.0.1:8443/`, and `curl -k -s https://127.0.0.1:8443/health`. Expect 301 to the 8443 URL, 200 over TLS, and `ok` from health.', 'docker compose -p stacklab-nginx-tls up -d', 'The live listener, redirect, certificate, and health response must all agree before you call the cutover complete.'),
        step('Verify the production behavior', 'Choose Check lab. The check inspects the running container, the HTTP redirect, the TLS response, the health body, and the TLS directives in nginx.conf.', undefined, 'A page can look secure in a config file while the live endpoint still serves plain HTTP.'),
      ],
      cleanup: 'docker compose -p stacklab-nginx-tls down',
    },
    {
      id: 'project-prometheus-observability', title: 'Wire a checkout metric into Prometheus', level: 'Advanced', minutes: 20, runtime: 'compose',
      description: 'A checkout service exposes a Prometheus counter, but Prometheus has no scrape job. Add the target, generate traffic, and prove the target is up and the metric has a real sample.',
      files: {
        'app.py': metricsApp,
        'Dockerfile': metricsDockerfile,
        'prometheus.yml': metricsPrometheus,
        'compose.yaml': metricsCompose,
        'README.md': metricsReadme,
      },
      openFile: 'prometheus.yml',
      steps: [
        step('Inspect the metrics pipeline', 'Read app.py, prometheus.yml, compose.yaml, and README.md. Confirm that the app exposes `/metrics` on 8090 and that Prometheus is on 9090 but has an empty scrape configuration.', 'cat app.py prometheus.yml compose.yaml README.md', 'You need to know the metric name, the container target, and the port before adding a scrape job.'),
        step('Add the Prometheus scrape job', 'Edit prometheus.yml to add one job named `checkout` with `metrics_path: /metrics` and a static target of `app:8090`. Keep the 5s scrape interval. Use the container service name, not localhost, because Prometheus scrapes from inside its own container.', undefined, 'Prometheus resolves targets from its own network namespace; localhost would point at Prometheus itself.'),
        step('Start the stack', 'Run `docker compose -p stacklab-observability up -d --build`, then wait until both app and prometheus are running. Open the Prometheus targets page if you want to inspect the UI.', 'docker compose -p stacklab-observability up -d --build', 'The scrape job only proves itself after the app image, network, and Prometheus config are loaded together.'),
        step('Generate traffic and query the metric', 'Generate at least five checkout requests with `for i in $(seq 1 5); do curl -fsS http://127.0.0.1:8090/checkout >/dev/null; done`. Then query `http://127.0.0.1:9090/api/v1/targets` and `http://127.0.0.1:9090/api/v1/query?query=checkout_requests_total`. The target must be up and the query must return a sample greater than zero.', 'for i in $(seq 1 5); do curl -fsS http://127.0.0.1:8090/checkout >/dev/null; done\ncurl -fsS http://127.0.0.1:9090/api/v1/targets\ncurl -fsS "http://127.0.0.1:9090/api/v1/query?query=checkout_requests_total"', 'A configured target is not the same as a healthy scrape with a real metric value.'),
        step('Write the handoff receipt', 'Create observability-report.txt with exactly two lines: `target=up` and `metric=checkout_requests_total`. This is the evidence the platform team needs for the cutover.', 'printf "target=up\\nmetric=checkout_requests_total\\n" > observability-report.txt', 'The receipt makes the monitoring result reviewable without rerunning the queries.'),
        step('Verify the monitoring path', 'Choose Check lab. The check verifies the running services, the active Prometheus target, a positive checkout_requests_total sample, and the receipt.', undefined, 'Observability is complete only when the target, metric, and handoff evidence all agree.'),
      ],
      cleanup: 'docker compose -p stacklab-observability down',
    },
    {
      id: 'project-local-port-recovery', title: 'Recover a stuck local service port', level: 'Intermediate', minutes: 15,
      description: 'A local status service is bound to port 8095. Reproduce the address-in-use failure, find the owning process, release the port, and move the service to 8096.',
      files: {
        'scripts/serve.sh': portServe,
        'README.md': portReadme,
      },
      openFile: 'scripts/serve.sh',
      steps: [
        step('Start the baseline service', 'Run the inserted command to start the service on 8095 in the background, record its PID, and confirm it answers on http://127.0.0.1:8095/.', 'bash scripts/serve.sh > server-8095.log 2>&1 & echo $! > server-8095.pid; sleep 1; curl -fsS http://127.0.0.1:8095/ >/dev/null && echo ready', 'A known-good listener gives you a process to compare against when the port conflict appears.'),
        step('Reproduce the address-in-use failure', 'Start a second copy on the same port and read its log. Python should report that the address is already in use; that is expected.', 'bash scripts/serve.sh > conflict.log 2>&1 & echo $! > conflict.pid; sleep 1; cat conflict.log', 'The error names the exact problem, so you can move from a failed start to the owning process instead of guessing.'),
        step('Find and stop the owner', 'Run `lsof -nP -iTCP:8095 -sTCP:LISTEN`, confirm the PID is the one in server-8095.pid, then kill that process. Verify the port is free with lsof.', 'lsof -nP -iTCP:8095 -sTCP:LISTEN; kill "$(cat server-8095.pid)"; sleep 1; lsof -nP -iTCP:8095 -sTCP:LISTEN || true', 'You should stop the process that actually owns the socket, not the failed second copy.'),
        step('Restart on a free port', 'Start the service with `PORT=8096`, record the new PID, and confirm it answers on http://127.0.0.1:8096/.', 'PORT=8096 bash scripts/serve.sh > server-8096.log 2>&1 & echo $! > server-8096.pid; sleep 1; curl -fsS http://127.0.0.1:8096/ >/dev/null && echo ready', 'Moving the service to a free port restores availability without changing the application code.'),
        step('Record the recovery', 'Write port-report.txt with exactly `port=8096`. Then choose Check lab.', 'printf "port=8096\\n" > port-report.txt', 'The report gives the next operator the port that is actually serving traffic.'),
      ],
      cleanup: 'for f in server-8095.pid server-8096.pid conflict.pid; do [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null || true; done; rm -f server-8095.pid server-8096.pid conflict.pid server-8095.log server-8096.log conflict.log',
    },
    {
      id: 'project-stacklab-state-backup', title: 'Back up and verify your Stacklab state', level: 'Advanced', minutes: 20, runtime: 'docker',
      description: 'Your Stacklab progress and lab files live in PostgreSQL. Take a logical backup of the live state database, restore it into a separate disposable container, and prove the profile and lab-file counts match.',
      files: {
        'README.md': stateBackupReadme,
      },
      openFile: 'README.md',
      steps: [
        step('Find the live state database', 'Run `PG=$(docker ps --filter publish=5432 --format "{{.Names}}" | head -1)` and print the name. Confirm the Stacklab tables with `docker exec "$PG" psql -U stacklab -d stacklab -c "\\dt"`. Do not stop or alter this database.', 'PG=$(docker ps --filter publish=5432 --format "{{.Names}}" | head -1); test -n "$PG"; printf "source=%s\\n" "$PG"; docker exec "$PG" psql -U stacklab -d stacklab -c "\\dt"', 'You need to identify the exact source container before taking a backup; the practice restore must never replace live state.'),
        step('Take a logical backup', 'Run `docker exec "$PG" pg_dump --clean --if-exists -U stacklab -d stacklab > stacklab-state.sql`. Confirm the dump is non-empty and contains the Stacklab table declarations.', 'docker exec "$PG" pg_dump --clean --if-exists -U stacklab -d stacklab > stacklab-state.sql && wc -c stacklab-state.sql && grep -m1 "CREATE TABLE" stacklab-state.sql', 'The --clean flags make the dump replayable into a disposable database.'),
        step('Start the disposable restore database', 'Remove any old restore container, then start postgres:17-alpine as stacklab-state-restore with user stacklab, password stacklab, database stacklab_restore, and host port 55433. Do not change the source container.', 'docker rm -f stacklab-state-restore 2>/dev/null || true; docker run -d --name stacklab-state-restore -e POSTGRES_USER=stacklab -e POSTGRES_PASSWORD=stacklab -e POSTGRES_DB=stacklab_restore -p 127.0.0.1:55433:5432 postgres:17-alpine', 'A separate disposable database makes the restore safe to test without touching the live Stacklab profile.'),
        step('Wait and restore the dump', 'Wait until pg_isready accepts connections, then load stacklab-state.sql into the restore database. If the dump is rejected, read the first SQL error before retrying.', 'until docker exec stacklab-state-restore pg_isready -U stacklab -d stacklab_restore; do sleep 1; done; docker exec -i stacklab-state-restore psql -U stacklab -d stacklab_restore < stacklab-state.sql', 'A backup is only proven when it can be loaded by the same kind of database.'),
        step('Compare the state counts', 'Query profiles, learner_state, and lab_files in both databases. Write state-report.txt with the source values in exactly this format: `profiles=N`, `learner_state=N`, `lab_files=N`.', 'docker exec "$PG" psql -U stacklab -d stacklab -tAc "select count(*) from profiles; select count(*) from learner_state; select count(*) from lab_files;"\ndocker exec stacklab-state-restore psql -U stacklab -d stacklab_restore -tAc "select count(*) from profiles; select count(*) from learner_state; select count(*) from lab_files;"', 'Matching counts are the minimum evidence that the restored state is complete.'),
        step('Verify the recovery evidence', 'Choose Check lab. The check discovers the source container, verifies the restore container, compares all three table counts, inspects the dump, and validates state-report.txt.', undefined, 'The backup is not complete until the source, restore, and receipt agree.'),
      ],
      cleanup: 'docker rm -f stacklab-state-restore; rm -f stacklab-state.sql state-report.txt',
    },
  ],
};
