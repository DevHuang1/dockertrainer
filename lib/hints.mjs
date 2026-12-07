// Optional small hints and full answers for the core labs.
// Indexes are zero-based step indexes. Missing entries fall back to the step command/detail.
export const hints = {
  'vps-console-acceptance': [
    { hint: 'Read the ticket first, then the captured console. The ticket is the contract.', answer: 'OS, vCPU, and root size pass. cloud-init is still running, so acceptance must wait.' },
    { hint: 'Use the Size column from df -h / (38G), not Avail. Only one ticket value is a status.', answer: 'blocker.txt:\ncloud_init' },
    { hint: 'Acceptance requires all four checks to pass.', answer: 'decision.txt:\nhold' },
  ],
  'project-compose-stack': [
    { hint: 'Find where the visit counter is written in app.py.', answer: 'The counter is written to /data/counter. The starter has no volume for /data.' },
    { hint: 'Keep the existing build, ports, and cache entries. Add restart, a health check, and a named volume at /data.', answer: 'services:\n  web:\n    build: .\n    restart: unless-stopped\n    ports:\n      - "127.0.0.1:8080:8080"\n    healthcheck:\n      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen(\'http://127.0.0.1:8080/health\')"]\n      interval: 5s\n      timeout: 2s\n      retries: 5\n    volumes:\n      - appdata:/data\n  cache:\n    image: redis:alpine\n\nvolumes:\n  appdata:' },
    { hint: 'Build and start the project, then wait for web to be healthy.', answer: 'docker compose -p stacklab-proj-compose up -d --build' },
    { hint: 'Visit, restart web, wait for healthy, then visit again. The count must not reset.', answer: 'curl -fsS http://127.0.0.1:8080/visit\ndocker compose -p stacklab-proj-compose restart web\nsleep 3\ncurl -fsS http://127.0.0.1:8080/visit' },
    { hint: 'Check the running container, not just the YAML.', answer: 'Choose Check lab after web is healthy and the counter exists.' },
  ],
  'project-incident-game-day': [
    { hint: 'Start at 18:02 and end at the rollback. Use the alert, deploy, and pool timestamps.', answer: '18:02 deploy v2.14.0 and DB_POOL_SIZE 20 -> 5; 18:07 p99 alert; 18:10 pool saturated; rollback.' },
    { hint: 'Total 15,000 requests, 600 failures. The peak p99 is 2,500 ms.', answer: 'error_rate=4.00%\np99_ms=2500' },
    { hint: 'This is a configuration regression; the fastest safe action is a rollback.', answer: 'rollback' },
    { hint: 'Use the template and name the pool-size change as the root cause.', answer: 'Postmortem must include Summary, Impact, Root cause, Detection, Response, Action items; name DB_POOL_SIZE and connection pool saturation.' },
    { hint: 'Submit the four evidence files.', answer: 'Choose Check lab.' },
  ],
  'project-git-merge-release': [
    { hint: 'Run setup first; it resets the repository and creates both branches.', answer: 'bash scripts/setup.sh' },
    { hint: 'Resolve config.txt to timeout=30 and retry=3, then commit the merge.', answer: 'git switch main\ngit merge feature/checkout\n# edit app/config.txt to timeout=30 and retry=3\ngit add app/config.txt\ngit commit -m "Merge checkout retry settings"' },
    { hint: 'Run the release test before tagging.', answer: 'bash scripts/test.sh' },
    { hint: 'Use an annotated tag on the merge commit.', answer: 'git tag -a v1.0.0 -m "Checkout release"' },
    { hint: 'Check history, content, test, and tag together.', answer: 'Choose Check lab.' },
  ],
  'project-postgres-backup': [
    { hint: 'Use port 55432 and a separate named volume. Do not touch port 5432.', answer: 'docker run -d --name stacklab-pg -e POSTGRES_PASSWORD=stacklab -e POSTGRES_DB=shop -p 127.0.0.1:55432:5432 -v stacklab-pgdata:/var/lib/postgresql/data postgres:17-alpine' },
    { hint: 'Wait for pg_isready before loading the schema.', answer: 'until docker exec stacklab-pg pg_isready -U postgres -d shop; do sleep 1; done' },
    { hint: 'Load schema, then seed. Expected counts are 3 and 5.', answer: 'docker exec -i stacklab-pg psql -U postgres -d shop < schema.sql\ndocker exec -i stacklab-pg psql -U postgres -d shop < seed.sql' },
    { hint: 'Use --clean --if-exists so the dump can replay into the same database.', answer: 'docker exec stacklab-pg pg_dump --clean --if-exists -U postgres -d shop > backup.sql' },
    { hint: 'Truncate both tables and confirm zero rows before restoring.', answer: 'docker exec stacklab-pg psql -U postgres -d shop -c "TRUNCATE orders, customers;"' },
    { hint: 'Restore, verify 3 and 5, then write the exact receipt.', answer: 'customers=3 orders=5 restored=true' },
    { hint: 'Check the running database and the receipt.', answer: 'Choose Check lab.' },
  ],
  'project-nginx-tls': [
    { hint: 'Generate the certificate before starting the TLS listener.', answer: 'bash scripts/make-cert.sh' },
    { hint: 'Keep the 8080 mapping and add 8443 plus the certs mount. The 80 server should redirect to 8443.', answer: 'compose.yaml:\n    ports:\n      - "127.0.0.1:8080:80"\n      - "127.0.0.1:8443:443"\n    volumes:\n      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro\n      - ./site:/usr/share/nginx/html:ro\n      - ./certs:/etc/nginx/certs:ro\n\nnginx.conf:\nserver {\n    listen 80;\n    return 301 https://$host:8443$request_uri;\n}\nserver {\n    listen 443 ssl;\n    ssl_certificate /etc/nginx/certs/cert.pem;\n    ssl_certificate_key /etc/nginx/certs/key.pem;\n    root /usr/share/nginx/html;\n    index index.html;\n    location /health { return 200 "ok\\n"; }\n}' },
    { hint: 'Start the project, then check the HTTP redirect and HTTPS health endpoint.', answer: 'docker compose -p stacklab-nginx-tls up -d' },
    { hint: 'Check the live redirect, TLS response, health body, and config.', answer: 'Choose Check lab.' },
  ],
  'project-prometheus-observability': [
    { hint: 'The app is on 8090; Prometheus is on 9090 and has no scrape job.', answer: 'Add a checkout job targeting app:8090/metrics.' },
    { hint: 'Targets must use the Compose service name, not localhost.', answer: 'scrape_configs:\n  - job_name: checkout\n    metrics_path: /metrics\n    static_configs:\n      - targets: ["app:8090"]' },
    { hint: 'Build and start both services.', answer: 'docker compose -p stacklab-observability up -d --build' },
    { hint: 'Send five requests, then query the target and the metric.', answer: 'for i in $(seq 1 5); do curl -fsS http://127.0.0.1:8090/checkout >/dev/null; done\ncurl -fsS "http://127.0.0.1:9090/api/v1/query?query=checkout_requests_total"' },
    { hint: 'The receipt must contain exactly two lines.', answer: 'target=up\nmetric=checkout_requests_total' },
    { hint: 'Check the running target, the positive metric, and the receipt.', answer: 'Choose Check lab.' },
  ],
  'project-local-port-recovery': [
    { hint: 'Start the service in the background and keep its PID.', answer: 'bash scripts/serve.sh > server-8095.log 2>&1 & echo $! > server-8095.pid' },
    { hint: 'The second process should fail with Address already in use.', answer: 'bash scripts/serve.sh > conflict.log 2>&1 & echo $! > conflict.pid; cat conflict.log' },
    { hint: 'Use lsof to find the listener, then kill the PID from server-8095.pid.', answer: 'lsof -nP -iTCP:8095 -sTCP:LISTEN\nkill "$(cat server-8095.pid)"' },
    { hint: 'Move the service using the PORT environment variable.', answer: 'PORT=8096 bash scripts/serve.sh > server-8096.log 2>&1 & echo $! > server-8096.pid' },
    { hint: 'The receipt contains one line.', answer: 'port=8096' },
  ],
  'project-stacklab-state-backup': [
    { hint: 'Discover the container publishing 5432; do not guess the name.', answer: 'PG=$(docker ps --filter publish=5432 --format "{{.Names}}" | head -1); echo "$PG"' },
    { hint: 'Use pg_dump with --clean --if-exists.', answer: 'docker exec "$PG" pg_dump --clean --if-exists -U stacklab -d stacklab > stacklab-state.sql' },
    { hint: 'Use a separate container and port 55433.', answer: 'docker run -d --name stacklab-state-restore -e POSTGRES_USER=stacklab -e POSTGRES_PASSWORD=stacklab -e POSTGRES_DB=stacklab_restore -p 127.0.0.1:55433:5432 postgres:17-alpine' },
    { hint: 'Wait for pg_isready, then pipe the dump into psql.', answer: 'until docker exec stacklab-state-restore pg_isready -U stacklab -d stacklab_restore; do sleep 1; done\ndocker exec -i stacklab-state-restore psql -U stacklab -d stacklab_restore < stacklab-state.sql' },
    { hint: 'Compare the same three counts in both databases.', answer: 'profiles=<source>\nlearner_state=<source>\nlab_files=<source>' },
    { hint: 'Check the source, restore, dump, and receipt together.', answer: 'Choose Check lab.' },
  ],
  'incident-worker-capacity': [
    { hint: 'Highest arrival is 1010. Add 20%, then divide by 240 and round up.', answer: '6 workers; 6 x 200m = 1200m.' },
    { hint: 'Set spec.replicas to the rounded worker count.', answer: 'spec.replicas: 6' },
    { hint: 'Multiply the final worker count by 200m.', answer: '1200' },
  ],
  'incident-slo': [
    { hint: 'Sum requests and failures before dividing.', answer: '10,000 requests, 30 failures -> 99.70% availability.' },
    { hint: 'Compare failure rates, not raw failure counts.', answer: 'west' },
    { hint: 'Use two decimals and a percent sign; escalate below 99.90%.', answer: 'availability.txt:\n99.70%\ndecision.txt:\nescalate' },
  ],
  'incident-restore': [
    { hint: 'The bad write was at 03:10. Take the newest verified snapshot before that.', answer: 'b.txt' },
    { hint: 'Copy the snapshot contents exactly, including both SKU lines.', answer: 'restored/inventory.txt:\nSKU-18 26\nSKU-42 18' },
    { hint: 'Write the source filename only.', answer: 'b.txt' },
  ],
  'incident-release': [
    { hint: 'Before 16:00, tests passed, approval approved.', answer: 'r149' },
    { hint: 'Rollback is the currently active build.', answer: 'candidate: r149\nrollback: r147' },
    { hint: 'List newer ineligible builds in time order with a reason.', answer: 'r150 failed-tests\nr151 pending-approval\nr152 after-freeze' },
  ],
  'incident-docker-oom': [
    { hint: 'Highest working set is 380 MiB. Add 25%, then round up to 64 MiB.', answer: '380 x 1.25 = 475 -> 512m' },
    { hint: 'Set memory to 512m and restart to unless-stopped.', answer: 'memory: 512m\nrestart: unless-stopped' },
    { hint: 'The OOM kill exit code is in the die event.', answer: '137' },
  ],
  'incident-disk-pressure': [
    { hint: 'Find the largest deleted open file in lsof-deleted.log.', answer: 'PID 4812, /var/log/api/access.log.1' },
    { hint: 'Write the PID and path separately.', answer: 'pid.txt:\n4812\npath.txt:\n/var/log/api/access.log.1' },
    { hint: 'Reload or restart the process to release the descriptor.', answer: 'reload-or-restart' },
  ],
  'incident-hotfix-bisect': [
    { hint: 'The first failing commit is the regression; the newest pass before it is last good.', answer: 'revert c4f9a21; last good 8b2e104' },
    { hint: 'Set both hashes in hotfix.yaml.', answer: 'revert_commit: c4f9a21\nlast_good_commit: 8b2e104' },
    { hint: 'List failing commits oldest first.', answer: 'c4f9a21\ne91c402' },
  ],
  'incident-terraform-drift': [
    { hint: 'Only CHG-904 is approved: port 443 from 10.20.0.0/16.', answer: 'Remove the 5432 0.0.0.0/0 temp-debug rule.' },
    { hint: 'Keep the approved 443 rule and remove the other ingress object.', answer: 'Remove the temp-debug ingress object from security-group.json.' },
    { hint: 'Use CIDR:PORT.', answer: '0.0.0.0/0:5432' },
  ],
  'vps-firewall-audit': [
    { hint: 'The baseline allows 22, 80, and 443. 3306 is extra.', answer: 'Set default_incoming to deny and remove 3306/tcp.' },
    { hint: 'Keep the three approved ports.', answer: 'default_incoming: deny\ndefault_outgoing: allow\nallow_ports:\n  - 22/tcp\n  - 80/tcp\n  - 443/tcp' },
    { hint: 'Write the unauthorized port/protocol.', answer: '3306/tcp' },
  ],
  'vps-nginx-upstream': [
    { hint: 'The error says 8081, but the Node process listens on 8080.', answer: 'upstream_port = 8080' },
    { hint: 'Update upstream_port and keep the health path.', answer: 'upstream_port = 8080\nhealth_path = /health' },
    { hint: 'Write the old upstream port.', answer: '8081' },
  ],
  'vps-netplan-review': [
    { hint: 'The ticket prefix is /27 and the gateway ends in .1, not .33.', answer: 'addresses: [192.0.2.18/27]\nvia: 192.0.2.1' },
    { hint: 'Match every ticket field; keep dhcp4 false and ens3.', answer: 'network:\n  version: 2\n  ethernets:\n    ens3:\n      dhcp4: false\n      addresses: [192.0.2.18/27]\n      routes: [{to: default, via: 192.0.2.1}]\n      nameservers: {addresses: [192.0.2.2]}' },
    { hint: 'Validate YAML, then use Check lab.', answer: 'Choose Check lab.' },
  ],
  'vps-health-probe': [
    { hint: 'The previous release serves "billing draining".', answer: 'The probe should fail until root points at release.' },
    { hint: 'release/health.txt contains "billing ready".', answer: 'root = release' },
    { hint: 'Capture stdout only after a successful probe.', answer: 'python3 smoke.py > receipt.txt\nreceipt.txt: 200 billing ready' },
  ],
  'vps-journal-triage': [
    { hint: 'Look for the first CHDIR failure line.', answer: '200/CHDIR' },
    { hint: 'Use the active release path from inventory.txt.', answer: 'WorkingDirectory=/srv/billing/releases/42' },
    { hint: 'Write the exact status token.', answer: '200/CHDIR' },
  ],
  'vps-restore-check': [
    { hint: 'Only one backup matches the manifest digest.', answer: 'backup-b.conf' },
    { hint: 'Copy the matching backup to restored.conf.', answer: 'cp backup-b.conf restored.conf' },
    { hint: 'The verification line must say OK.', answer: 'restored.conf: OK' },
  ],
  'missing-file': [
    { hint: 'Use pwd and ls -la to see where the shell starts.', answer: 'pwd && ls -la' },
    { hint: 'The error is the clue: the file does not exist.', answer: 'cat notes.txt' },
    { hint: 'Write one line to notes.txt, then cat it back.', answer: "printf 'Hello, Stacklab!\\n' > notes.txt && cat notes.txt" },
  ],
  'permissions': [
    { hint: 'Look at the fourth character of the mode string.', answer: 'ls -l hello.sh' },
    { hint: 'The owner execute bit is missing.', answer: './hello.sh' },
    { hint: 'Add execute for the owner only, then run it.', answer: 'chmod u+x hello.sh && ./hello.sh' },
  ],
  'build-image': [
    { hint: 'Put the COPY line after FROM.', answer: 'COPY index.html /usr/share/nginx/html/index.html' },
    { hint: 'Tag the image and use . as the context.', answer: 'docker build -t stacklab-site:local .' },
    { hint: 'Read the file from inside the image.', answer: 'docker run --rm stacklab-site:local cat /usr/share/nginx/html/index.html' },
  ],
  'compose': [
    { hint: 'Add cache as a sibling of web.', answer: 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "127.0.0.1::80"\n  cache:\n    image: redis:alpine' },
    { hint: 'Resolve the project before starting it.', answer: 'docker compose -p stacklab-compose config' },
    { hint: 'Start both services and inspect their state.', answer: 'docker compose -p stacklab-compose up -d && docker compose -p stacklab-compose ps' },
  ],
  'deployment': [
    { hint: 'Confirm the context before applying YAML.', answer: 'kubectl --context "$STACKLAB_KUBE_CONTEXT" cluster-info' },
    { hint: 'Apply the manifest.', answer: 'kubectl --context "$STACKLAB_KUBE_CONTEXT" apply -f deployment.yaml' },
    { hint: 'Set replicas to 2, reapply, and wait for the rollout.', answer: 'spec.replicas: 2' },
  ],
  'service': [
    { hint: 'The starter selector points at the wrong label.', answer: 'The Service has no endpoints until the selector matches.' },
    { hint: 'Change app to stacklab-service-web.', answer: 'spec.selector.app: stacklab-service-web' },
    { hint: 'Reapply and describe the Service.', answer: 'kubectl --context "$STACKLAB_KUBE_CONTEXT" apply -f service.yaml && kubectl --context "$STACKLAB_KUBE_CONTEXT" -n stacklab describe service stacklab-web' },
  ],
  'configmap': [
    { hint: 'Create the initial ConfigMap.', answer: 'kubectl --context "$STACKLAB_KUBE_CONTEXT" apply -f configmap.yaml' },
    { hint: 'Change only LOG_LEVEL to debug.', answer: 'data.LOG_LEVEL: debug' },
    { hint: 'Apply and read the value with JSONPath.', answer: "kubectl --context \"$STACKLAB_KUBE_CONTEXT\" apply -f configmap.yaml && kubectl --context \"$STACKLAB_KUBE_CONTEXT\" -n stacklab get configmap stacklab-settings -o jsonpath='{.data.LOG_LEVEL}'" },
  ],
  'pipeline-test': [
    { hint: 'Read the run field in the verify job.', answer: 'bash scripts/test.sh' },
    { hint: 'The fixture says draft; the test expects ready.', answer: 'bash scripts/test.sh' },
    { hint: 'Write ready and rerun the test.', answer: "printf 'ready\\n' > release.txt && bash scripts/test.sh" },
  ],
  'pipeline-build': [
    { hint: 'Replace the placeholder run value with the build script.', answer: 'run: bash scripts/build.sh' },
    { hint: 'Run the build locally.', answer: 'bash scripts/build.sh' },
    { hint: 'List the archive without extracting it.', answer: 'tar -tzf dist/site.tar.gz' },
  ],
  'local-delivery': [
    { hint: 'Publish v1 and run the smoke test.', answer: 'python3 scripts/deploy.py publish v1 && python3 scripts/smoke.py' },
    { hint: 'Change the h1 in site/index.html to Release 2.', answer: '<h1>Release 2</h1>' },
    { hint: 'Publish v2 and smoke-test it.', answer: 'python3 scripts/deploy.py publish v2 && python3 scripts/smoke.py' },
    { hint: 'Activate v1 to roll back.', answer: 'python3 scripts/deploy.py activate v1 && python3 scripts/smoke.py' },
  ],
};
