import { stringify } from 'yaml';

const step = (title, detail, command, why) => ({ title, detail, command, why });
const rule = (label, path, op, value) => ({ label, path: path.split('.'), op, value });
const regex = (label, pattern) => rule(label, 'text', 'regex', pattern);

const site = { services: { web: { image: 'nginx:1.27-alpine', ports: ['8080:80'] } } };
const localSite = {
  services: {
    web: {
      image: 'nginx:1.27-alpine',
      ports: ['127.0.0.1:18080:80'],
      restart: 'unless-stopped',
      healthcheck: { test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1/'], interval: '10s', timeout: '3s', retries: 5 },
      logging: { driver: 'json-file', options: { 'max-size': '10m', 'max-file': '3' } },
    },
  },
};
const daytwo = { services: { web: { image: 'nginx:1.27-alpine', ports: ['127.0.0.1:18081:80'] } } };

export const roadmapLabs = [
  {
    track: 'projects', id: 'project-compose-localhost', title: 'Convert docker run into a production Compose service', level: 'Intermediate', minutes: 25,
    topic: 'Docker Compose', runtime: 'docker',
    description: 'Turn a docker run command into compose.yaml. Bind the service to 127.0.0.1:18080, add a restart policy, a health check, and log rotation, then start it and verify it is healthy.',
    files: {
      'run.txt': 'docker run -d --name site -p 8080:80 --restart unless-stopped nginx:1.27-alpine\n',
      'compose.yaml': stringify(site),
    },
    openFile: 'run.txt',
    steps: [
      step('Read the command and the starter', 'Compare run.txt with compose.yaml. The run command already has a restart policy and a port, but the Compose file publishes the port publicly and has no health check or log limits.', 'cat run.txt && cat compose.yaml', 'A conversion must preserve intent and add the production controls the command was missing.'),
      step('Bind the service to loopback', 'In compose.yaml change the port mapping to `127.0.0.1:18080:80`. The internet-facing proxy belongs in front of this service, not inside it.', undefined, 'A loopback bind keeps the container off the public interface while a reverse proxy terminates TLS on 80/443.'),
      step('Add production controls', 'Keep the pinned image and add `restart: unless-stopped`, an HTTP health check against `/`, and json-file log rotation with a 10m max size and 3 files.', undefined, 'Restart, health, and bounded logs are the three day-one controls for a service that must stay up.'),
      step('Start and inspect the stack', 'Run `docker compose -p stacklab-roadmap up -d`, then `docker compose -p stacklab-roadmap ps` and `docker compose -p stacklab-roadmap logs --tail=20`. Wait until the web service reports healthy.', 'docker compose -p stacklab-roadmap up -d && docker compose -p stacklab-roadmap ps && docker compose -p stacklab-roadmap logs --tail=20', 'Compose reports desired state, container state, and health together; the logs explain any failure to become healthy.'),
      step('Verify the loopback endpoint', 'Run `curl -fsS http://127.0.0.1:18080/ >/dev/null && echo ok`. Confirm the port is bound to 127.0.0.1, not 0.0.0.0, with `docker compose -p stacklab-roadmap port web 80`.', 'curl -fsS http://127.0.0.1:18080/ >/dev/null && echo ok && docker compose -p stacklab-roadmap port web 80', 'A healthy container is not enough; the published port must answer on the intended loopback address.'),
      step('Write the handoff receipt', 'Create compose-report.txt with exactly `port=18080`, `restart=unless-stopped`, and `health=healthy`, then choose Check lab.', undefined, 'The receipt records the deployed port and the controls the next operator must preserve.'),
    ],
    cleanup: 'docker compose -p stacklab-roadmap down',
  },
  {
    track: 'projects', id: 'project-compose-daytwo', title: 'Practice Compose day-two operations', level: 'Intermediate', minutes: 20,
    topic: 'Docker Compose', runtime: 'docker',
    description: 'Run the daily Compose commands against a small stack: up -d, ps, logs, exec, and down. Leave evidence that the container answered, accepted an exec, and was removed cleanly.',
    files: { 'compose.yaml': stringify(daytwo) },
    openFile: 'compose.yaml',
    steps: [
      step('Start the stack in the background', 'Run `docker compose -p stacklab-daytwo up -d`, then `docker compose -p stacklab-daytwo ps`. Confirm the web service is running.', 'docker compose -p stacklab-daytwo up -d && docker compose -p stacklab-daytwo ps', 'up -d is the deployment command; ps is the first check that the desired state was reached.'),
      step('Read the container logs', 'Run `docker compose -p stacklab-daytwo logs --tail=20`. Note whether the container started without errors.', 'docker compose -p stacklab-daytwo logs --tail=20', 'Logs are the fastest way to separate a bad image from a bad runtime configuration.'),
      step('Run a command inside the container', 'Use `docker compose -p stacklab-daytwo exec -T web sh -c "echo ok > /tmp/marker"` then read it back with the same exec form. Confirm the output is `ok`.', 'docker compose -p stacklab-daytwo exec -T web sh -c "echo ok > /tmp/marker" && docker compose -p stacklab-daytwo exec -T web cat /tmp/marker', 'exec is how you inspect or repair a running container without rebuilding the image.'),
      step('Stop and remove the stack', 'Run `docker compose -p stacklab-daytwo down` and confirm with `docker ps -a --filter name=stacklab-daytwo`.', 'docker compose -p stacklab-daytwo down && docker ps -a --filter name=stacklab-daytwo', 'down removes both the containers and the Compose network, so the next deploy starts from a clean state.'),
      step('Write the operations receipt', 'Create daytwo-report.txt with exactly `started=true`, `logs=checked`, `exec=ok`, and `stopped=true`, then choose Check lab.', undefined, 'The receipt turns four commands into an auditable handoff.'),
    ],
    cleanup: 'docker compose -p stacklab-daytwo down',
  },
  {
    track: 'docker', id: 'specialist-public-port', title: 'Diagnose a publicly exposed service port', level: 'Advanced', minutes: 10,
    topic: 'Incident diagnosis',
    description: 'A security scan found the static site reachable on the public interface. Diagnose why, explain the exposure, and move the service behind a loopback bind.',
    files: {
      'SYMPTOM.md': '# Symptom\n\nA port scan found the checkout static site reachable from the internet on port 8080. Only the reverse proxy should be public; the site container must listen on loopback so the proxy can terminate TLS in front of it.\n',
      'compose.yaml': stringify(site),
    },
    openFile: 'SYMPTOM.md',
    steps: [
      step('Read the reported symptom', 'Open SYMPTOM.md. The failure is exposure of the site container, not a broken application.', 'cat SYMPTOM.md', 'An incident starts with observed behaviour, not a list of fields to change.'),
      step('Inspect the port mapping', 'Open compose.yaml and find the port mapping. Compare what it binds now with what the symptom says it should bind.', 'cat compose.yaml', 'The mapping decides which interface owns the host port.'),
      step('Write the diagnosis', 'Create diagnosis.txt explaining that the site is publicly reachable because the mapping has no loopback address, and that the reverse proxy should own the public interface.', undefined, 'The diagnosis captures the network boundary before you change it.'),
      step('Fix the exposure', 'Change the port mapping so the container listens only on 127.0.0.1:18080. Keep the image and all other service settings.', undefined, 'A loopback bind removes the container from the public interface while keeping it reachable by the proxy.'),
      step('Verify the outcome', 'Save both files, then choose Check lab. The checker accepts any loopback bind that removes the public 8080 mapping.', undefined, 'Outcome checks accept any safe port choice, not one hard-coded value.'),
    ],
    solution: [
      {
        name: 'compose.yaml', format: 'assertions', doc: 'yaml', expected: localSite,
        rules: [
          rule('the site uses a loopback port binding', 'services.web.ports', 'contains', '127.0.0.1:18080:80'),
          rule('the public 8080 mapping is gone', 'services.web.ports', 'notContains', '8080:80'),
          rule('the image is still pinned', 'services.web.image', 'nonEmpty'),
        ],
      },
      { name: 'diagnosis.txt', format: 'contains', expected: 'The site is publicly reachable because the port mapping has no loopback address; the reverse proxy should own the public interface.', terms: ['public', 'loopback', 'proxy'] },
    ],
  },
  {
    track: 'docker', id: 'specialist-compose-from-run', title: 'Translate a docker run command into Compose', level: 'Intermediate', minutes: 12,
    topic: 'Docker Compose',
    description: 'You have a working docker run command for a static site. Write the equivalent compose.yaml with a loopback port, a restart policy, and a pinned image.',
    files: {
      'run.txt': 'docker run -d --name site -p 8080:80 --restart unless-stopped nginx:1.27-alpine\n',
      'compose.yaml': '# Write the Compose service here\n',
    },
    openFile: 'run.txt',
    steps: [
      step('Read the run command', 'Open run.txt. Identify the image, the published port, and the restart policy. The container name is managed by Compose and should not be copied.', 'cat run.txt', 'A translation preserves intent; Compose manages names and networks for you.'),
      step('Write the Compose service', 'In compose.yaml create `services.web` with the same pinned image, `restart: unless-stopped`, and a `127.0.0.1:18080:80` port mapping. The loopback bind is the new production rule.', undefined, 'The service keeps the original behaviour while removing public exposure.'),
      step('Verify the translation', 'Save compose.yaml, then choose Check lab. The checker parses YAML and accepts any pinned image tag and restart policy that matches the command.', undefined, 'Parsing the file catches indentation and type mistakes before deployment.'),
    ],
    solution: {
      name: 'compose.yaml', format: 'assertions', doc: 'yaml', expected: { services: { web: { image: 'nginx:1.27-alpine', restart: 'unless-stopped', ports: ['127.0.0.1:18080:80'] } } },
      rules: [
        rule('a web service exists', 'services.web', 'present'),
        rule('the image is pinned', 'services.web.image', 'nonEmpty'),
        rule('the service restarts unless stopped', 'services.web.restart', 'equals', 'unless-stopped'),
        rule('the port is bound to loopback', 'services.web.ports', 'contains', '127.0.0.1:18080:80'),
      ],
    },
  },
  {
    track: 'ubuntu-vps', id: 'vps-key-access', title: 'Harden remote access with keys and a sudo user', level: 'Intermediate', minutes: 15,
    topic: 'Linux & VPS',
    description: 'A new VPS still allows password and root login. Configure key-only access for a non-root admin with sudo, and record the required settings.',
    files: {
      'access-ticket.md': '# Access ticket\n\nCreate a non-root admin named deploy with sudo. Allow key authentication only. Deny root login and password authentication. Keep the default remote port.\n',
      'remote-access.conf': 'Port 22\nPermitRootLogin yes\nPasswordAuthentication yes\nPubkeyAuthentication yes\n',
      'sudoers.conf': '# sudo users\n',
    },
    openFile: 'access-ticket.md',
    steps: [
      step('Read the access ticket', 'Open access-ticket.md. The four requirements are: non-root admin, sudo, key authentication only, and no root or password login.', 'cat access-ticket.md', 'Access policy is a contract; changing one line without the others leaves a credential path open.'),
      step('Audit the current settings', 'Open remote-access.conf and sudoers.conf. Identify which settings still permit password or root login and which user has sudo.', 'cat remote-access.conf sudoers.conf', 'You need the current policy before you can prove the new one is complete.'),
      step('Disable password and root login', 'In remote-access.conf set `PermitRootLogin no` and `PasswordAuthentication no`, and keep `PubkeyAuthentication yes` and `Port 22`.', undefined, 'Key-only, non-root access removes the two most common credential attacks.'),
      step('Grant sudo to the admin user', 'In sudoers.conf add `deploy ALL=(ALL:ALL) ALL`. Do not grant passwordless sudo or give root a second login path.', undefined, 'A named sudo grant is auditable; broad or passwordless rules are not.'),
      step('Verify the access policy', 'Save both files, then choose Check lab. The checker requires both settings and the named sudo grant.', undefined, 'Access changes fail open if any one of the controls is missing.'),
    ],
    solution: [
      {
        name: 'remote-access.conf', format: 'assertions', doc: 'text', expected: 'Port 22\nPermitRootLogin no\nPasswordAuthentication no\nPubkeyAuthentication yes\n',
        rules: [
          regex('root login is denied', '^PermitRootLogin no$'),
          regex('password login is denied', '^PasswordAuthentication no$'),
          regex('key authentication stays enabled', '^PubkeyAuthentication yes$'),
        ],
      },
      { name: 'sudoers.conf', format: 'contains', expected: 'deploy ALL=(ALL:ALL) ALL\n', terms: ['deploy', 'ALL'] },
    ],
  },
  {
    track: 'ubuntu-vps', id: 'vps-systemd-unit', title: 'Repair a systemd unit for a static site', level: 'Advanced', minutes: 15,
    topic: 'Linux & VPS',
    description: 'A freshly installed service fails with status 203/EXEC. Use the captured journal and the deployment ticket to fix the unit, then record the first actionable error.',
    files: {
      'service-ticket.md': '# Service ticket\n\nUnit name: site.service. Run as user deploy from /srv/site. Start /usr/local/bin/serve. Restart on failure after 5 seconds. Start after the network is online and enable for multi-user.target.\n',
      'journal.txt': '08:10 systemd[1]: Started site.service\n08:10 site[803]: Failed at step EXEC spawning /usr/local/bin/server: No such file or directory\n08:10 systemd[1]: site.service: Main process exited, status=203/EXEC\n08:11 systemd[1]: site.service: Scheduled restart job\n',
      'site-service.conf': '[Unit]\nDescription=Static site\nAfter=network.target\n\n[Service]\nUser=root\nWorkingDirectory=/srv\nExecStart=/usr/local/bin/server\n\n[Install]\nWantedBy=multi-user.target\n',
    },
    openFile: 'journal.txt',
    steps: [
      step('Find the first actionable error', 'Read journal.txt. The first failure names a missing executable and a systemd status token. Ignore the later restart line until you know the cause.', 'cat journal.txt', 'The first failure line is the cause; the restart line is only a symptom.'),
      step('Compare the unit with the ticket', 'Read service-ticket.md and site-service.conf. Find the wrong user, working directory, executable path, and missing restart policy.', 'cat service-ticket.md site-service.conf', 'A unit file has no validation step at runtime; drift fails the service at start.'),
      step('Repair the unit', 'In site-service.conf set `User=deploy`, `WorkingDirectory=/srv/site`, `ExecStart=/usr/local/bin/serve`, `Restart=on-failure`, and `RestartSec=5`. Keep the [Unit] and [Install] sections.', undefined, 'The executable path and working directory must match the deployed release exactly.'),
      step('Record the root cause', 'Create cause.txt with exactly the status token from the first failure line, including the numeric part and slash.', undefined, 'The status token is the evidence the on-call engineer needs in the post-incident review.'),
      step('Verify the repair', 'Save both files, then choose Check lab. The checker reads the whole unit and the cause file.', undefined, 'A unit that starts with the wrong user or path is not a repair.'),
    ],
    solution: [
      {
        name: 'site-service.conf', format: 'assertions', doc: 'text', expected: '[Unit]\nDescription=Static site\nAfter=network.target\n\n[Service]\nUser=deploy\nWorkingDirectory=/srv/site\nExecStart=/usr/local/bin/serve\nRestart=on-failure\nRestartSec=5\n\n[Install]\nWantedBy=multi-user.target\n',
        rules: [
          regex('runs as the non-root deploy user', '^User=deploy$'),
          regex('uses the ticket working directory', '^WorkingDirectory=/srv/site$'),
          regex('starts the correct executable', '^ExecStart=/usr/local/bin/serve$'),
          regex('restarts only on failure', '^Restart=on-failure$'),
          regex('waits five seconds before restart', '^RestartSec=5$'),
          regex('is enabled for multi-user target', '^WantedBy=multi-user.target$'),
        ],
      },
      { name: 'cause.txt', format: 'text', expected: '203/EXEC' },
    ],
  },
  {
    track: 'ubuntu-vps', id: 'vps-unattended-updates', title: 'Set a safe unattended-upgrades policy', level: 'Intermediate', minutes: 12,
    topic: 'Linux & VPS',
    description: 'A small VPS needs automatic security updates but must not reboot itself. Configure the policy, the maintenance window, and the notification address.',
    files: {
      'patch-ticket.md': '# Patch ticket\n\nApply Ubuntu security updates daily. Do not reboot automatically. Email admin@example.com when upgrades run. Keep package lists updated daily.\n',
      'unattended-upgrades.conf': "Unattended-Upgrade::Allowed-Origins {\n};\nUnattended-Upgrade::Automatic-Reboot \"true\";\n",
    },
    openFile: 'patch-ticket.md',
    steps: [
      step('Read the patch ticket', 'Open patch-ticket.md. The requirements are daily security updates, no automatic reboot, daily package-list refresh, and an email notification.', 'cat patch-ticket.md', 'Automatic updates without a reboot policy can interrupt a service at the worst time.'),
      step('Audit the current policy', 'Open unattended-upgrades.conf. The allowed origins are empty and automatic reboot is enabled, so the host neither patches safely nor stays available.', 'cat unattended-upgrades.conf', 'Both gaps must be fixed together: one patches nothing, the other reboots unexpectedly.'),
      step('Configure the policy', 'Add the Ubuntu jammy-security origin, set `Unattended-Upgrade::Automatic-Reboot "false"`, set `Unattended-Upgrade::Mail "admin@example.com"`, and enable daily `APT::Periodic::Update-Package-Lists` and `APT::Periodic::Unattended-Upgrade` with value `1`.', undefined, 'Security-only updates, no reboot, and a notification make the automation reviewable.'),
      step('Verify the policy', 'Save the file, then choose Check lab. The checker reads the full file and accepts the required directives in any order.', undefined, 'A missing origin means no patches; a missing reboot setting means surprise downtime.'),
    ],
    solution: {
      name: 'unattended-upgrades.conf', format: 'assertions', doc: 'text',
      expected: 'Unattended-Upgrade::Allowed-Origins {\n    "o=Ubuntu,jammy-security";\n};\nUnattended-Upgrade::Automatic-Reboot "false";\nUnattended-Upgrade::Mail "admin@example.com";\nAPT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n',
      rules: [
        regex('security updates are allowed', '"o=Ubuntu,jammy-security"'),
        regex('automatic reboot is off', 'Automatic-Reboot "false"'),
        regex('notifications are configured', 'Mail "admin@example.com"'),
        regex('package lists refresh daily', 'Update-Package-Lists "1"'),
        regex('upgrades run daily', 'Unattended-Upgrade "1"'),
      ],
    },
  },
  {
    track: 'ubuntu-vps', id: 'vps-dns-cutover', title: 'Publish the status host in DNS', level: 'Beginner', minutes: 10,
    topic: 'Linux & VPS',
    description: 'The status page is deployed but unreachable by name. Add the A record from the allocation ticket and write a short cutover receipt.',
    files: {
      'ticket.md': '# DNS ticket\n\nHost: status.example.com\nAddress: 192.0.2.40\nTTL: 300 seconds\n',
      'zone.txt': '$TTL 3600\n@ IN SOA ns1.example.com. admin.example.com. (\n  2026121001 3600 900 604800 300 )\n',
    },
    openFile: 'ticket.md',
    steps: [
      step('Read the allocation ticket', 'Open ticket.md. The host name, address, and TTL are the only source of truth for the new record.', 'cat ticket.md', 'A DNS change with the wrong address sends users to the wrong host.'),
      step('Inspect the zone', 'Open zone.txt. It has only the SOA record; the status host has no A record yet.', 'cat zone.txt', 'You must not overwrite the SOA when appending the new record.'),
      step('Add the A record', 'In zone.txt append `status 300 IN A 192.0.2.40`. Keep the SOA record unchanged and keep the short TTL so the cutover can be reversed quickly.', undefined, 'A short TTL lets the team move the host during a bad deploy without waiting an hour.'),
      step('Write the cutover receipt', 'Create dns-report.txt with exactly `record=A` and `ttl=300`, then choose Check lab.', undefined, 'The receipt records what was published and the TTL the next operator must respect.'),
      step('Verify the change', 'Save both files, then choose Check lab. The checker reads the whole zone and the receipt.', undefined, 'A record with the wrong address is worse than no record.'),
    ],
    solution: [
      {
        name: 'zone.txt', format: 'assertions', doc: 'text',
        expected: '$TTL 3600\n@ IN SOA ns1.example.com. admin.example.com. (\n  2026121001 3600 900 604800 300 )\nstatus 300 IN A 192.0.2.40\n',
        rules: [
          regex('the status A record exists', 'status\\s+300\\s+IN\\s+A\\s+192\\.0\\.2\\.40'),
          regex('the SOA record is preserved', 'IN SOA ns1\\.example\\.com'),
        ],
      },
      { name: 'dns-report.txt', format: 'text', expected: 'record=A\nttl=300' },
    ],
  },
];

export const replacedLabIds = new Set([
  'specialist-healthcheck', 'specialist-log-rotation', 'specialist-named-network',
  'specialist-build-args', 'specialist-tmpfs-grace', 'specialist-compose-secret',
  'specialist-ssh-hardening', 'specialist-ansible-cfg',
]);
