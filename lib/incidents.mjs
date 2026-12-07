const text = (name, expected) => ({ name, format: 'text', expected });
const step = (title, detail, command, why) => ({ title, detail, command, why });

export const incidents = [
  {
    id: 'incident-worker-capacity', track: 'kubernetes', title: 'Recover a backlogged worker pool',
    description: 'Orders are arriving faster than the workers can drain them. Prepare a capacity change for review before the evening peak.',
    files: {
      'capacity.log': 'time   incoming_per_min   sustained_per_worker_per_min\n17:50  880                240\n17:55  990                240\n18:00  1010               240\n',
      'policy.md': 'Plan for the highest observed arrival rate plus 20% headroom. Round workers up. The platform reserves 200m CPU per worker. Record total reserved millicores as a single integer in cpu-budget.txt.\n',
      'scale.yaml': 'apiVersion: autoscaling/v1\nkind: Scale\nmetadata:\n  name: orders-worker\nspec:\n  replicas: 3\n',
    },
    openFile: 'scale.yaml',
    steps: [step('Read the handoff','Open capacity.log and policy.md. Note the highest `incoming_per_min` (the last row), the 20% headroom rule, and the 240 requests per worker per minute and 200m CPU per worker figures.', 'cat capacity.log policy.md', 'The logs give both the arrival rate and the per-worker capacity you need to size the pool.'), step('Size the worker pool','Compute `ceil(highest_incoming × 1.20 ÷ 240)` and round workers up. Open scale.yaml, set `spec.replicas` to that integer, and save; do not change apiVersion, kind, metadata.name, or any other field.', undefined, 'The replica count must follow the headroom policy, not a guess.'), step('Submit the resource budget','Multiply the final replica count by 200m CPU and write the total as a single integer number of millicores (digits only, no `m`, units, or labels) to cpu-budget.txt.', undefined, 'The CPU budget tells the platform team whether the proposed pool fits.')],
    solution: [{ name:'scale.yaml',format:'yaml',expected:{apiVersion:'autoscaling/v1',kind:'Scale',metadata:{name:'orders-worker'},spec:{replicas:6}} },text('cpu-budget.txt','1200')],
  },
  {
    id:'incident-slo',track:'observe',title:'Triage a checkout availability breach',
    description:'Support reports intermittent checkout failures. Determine whether the regional aggregate breached its availability objective and identify where to investigate first.',
    files:{'requests.log':'region interval requests failures\neast 09:00 4000 3\nwest 09:00 500 15\neast 09:05 4500 2\nwest 09:05 1000 10\n','slo.md':'Availability = 100 × (requests − failures) / requests. The objective is 99.90%. Escalate if the aggregate falls below it. Rank regions by failure rate across both intervals.\n'},
    steps:[step('Aggregate the intervals','Read requests.log and slo.md. Sum requests and failures across both intervals first, then compute availability as `100 × (total_requests − total_failures) / total_requests`.', 'cat requests.log slo.md', 'Weighting by requests is the only way to compare a small region with a large one fairly.'),step('Identify the affected region','For each region, sum requests and failures across both intervals and compute its failure rate. Write the region with the higher rate, in lowercase and alone, to region.txt.', undefined, 'Ranking by failure rate focuses the investigation where the problem is worst.'),step('Hand off the incident','Write the aggregate availability to availability.txt with exactly two decimal places and a `%` sign, with no spaces or labels. Write `escalate` if it is below 99.90%, otherwise `monitor`, alone to decision.txt.', undefined, 'The aggregate availability and decision are what the incident lead needs to act.')],
    solution:[text('region.txt','west'),text('availability.txt','99.70%'),text('decision.txt','escalate')],
  },
  {
    id:'incident-restore',track:'network',title:'Restore the last consistent inventory snapshot',
    description:'A bad write reached inventory at 03:10 UTC. Recover the newest verified snapshot before that point and prepare a restore receipt.',
    files:{'backups.log':'timestamp_utc filename verification\n02:20 a.txt passed\n02:55 b.txt passed\n03:05 c.txt failed\n03:15 d.txt passed\n','snapshots/a.txt':'SKU-18 30\nSKU-42 13\n','snapshots/b.txt':'SKU-18 26\nSKU-42 18\n','snapshots/c.txt':'SKU-18 26\n','snapshots/d.txt':'SKU-18 0\nSKU-42 0\n'},
    steps:[step('Establish the recovery point','Read backups.log. The bad write reached inventory at 03:10 UTC, so only snapshots with a timestamp before 03:10 and verification `passed` qualify; choose the newest of those.', 'cat backups.log', 'Verification status rules out corrupt snapshots before you restore one.'),step('Restore the inventory','Create restored/ and copy the qualifying snapshot\'s contents exactly to restored/inventory.txt. Keep both SKU lines, their values, their order, and the trailing newline.', undefined, 'Copying the newest verified snapshot minimizes data loss.'),step('Record provenance','Write only the qualifying snapshot\'s filename, such as `b.txt` without the snapshots/ path, to receipt.txt so the next shift can trace the restore.', undefined, 'The receipt lets the next shift trace exactly which backup was restored.')],
    solution:[text('restored/inventory.txt','SKU-18 26\nSKU-42 18'),text('receipt.txt','b.txt')],
  },
  {
    id:'incident-release',track:'ci',title:'Recover a stalled production promotion',
    description:'A release freeze starts at 16:00 UTC. Choose the newest eligible build and prepare its promotion record and rollback target.',
    files:{'releases.log':'time build tests approval\n15:20 r148 passed approved\n15:40 r149 passed approved\n15:50 r150 failed approved\n15:58 r151 passed pending\n16:02 r152 passed approved\n','production.yaml':'service: billing\nactive: r147\nregion: west\n','promotion.yaml':'service: billing\nregion: west\ncandidate: pending\nrollback: pending\n'},
    openFile:'promotion.yaml',
    steps:[step('Reconstruct release eligibility','Read releases.log and production.yaml. A candidate must be before 16:00 UTC, have `tests passed`, and have `approval approved`; also note the currently active build for the rollback target.', 'cat releases.log production.yaml', 'The freeze time, test result, and approval all constrain which build can ship.'),step('Prepare the promotion','Open promotion.yaml and set `candidate` to the newest eligible build ID and `rollback` to the active build in production.yaml. Keep `service` and `region` unchanged, then save.', undefined, 'The rollback target must be the currently active build, not the newest candidate.'),step('Document the exclusions','For every newer build that is not eligible, write one line `BUILD REASON` to exclusions.txt in time order, using exactly `failed-tests`, `pending-approval`, or `after-freeze` as the reason.', undefined, 'Listing why each newer build was rejected explains the gap to auditors.')],
    solution:[{name:'promotion.yaml',format:'yaml',expected:{service:'billing',region:'west',candidate:'r149',rollback:'r147'}},text('exclusions.txt','r150 failed-tests\nr151 pending-approval\nr152 after-freeze')],
  },
  {
    id:'incident-docker-oom',track:'docker',title:'Triage a container OOMKill in Compose',
    description:'The payments worker keeps restarting under peak load. Inspect the captured engine events and memory stats, then update the Compose memory limit and restart policy.',
    files:{
      'docker-events.log':'14:12:04 container start payments-worker (image=payments:2.4.1)\n14:18:31 container oom payments-worker\n14:18:31 container die payments-worker (exitCode=137, oomKilled=true)\n14:18:32 container start payments-worker (image=payments:2.4.1)\n',
      'memory-stats.log':'time   container         working_set_mib   limit_mib\n14:15  payments-worker   210               256\n14:17  payments-worker   340               256\n14:18  payments-worker   380               256\n',
      'policy.md':'Set the container memory limit to the highest observed working set plus 25% headroom, rounded up to the next 64 MiB increment (formatted with a trailing m, such as 512m). Production workers must also use restart: unless-stopped. Record the container exit code alone in exit-code.txt.\n',
      'compose.yaml':'services:\n  payments-worker:\n    image: payments:2.4.1\n    restart: on-failure\n    deploy:\n      resources:\n        limits:\n          memory: 256m\n',
    },
    openFile:'compose.yaml',
    steps:[
      step('Inspect the failure evidence','Read all three logs: find the OOM kill event and its exit code, the highest `working_set_mib`, and the policy rules for headroom, 64 MiB rounding, and restart behavior.', 'cat docker-events.log memory-stats.log policy.md', 'The events, memory growth, and policy together show the cause and the required size.'),
      step('Update Compose limits and restart policy','Compute the highest working set × 1.25, round up to the next 64 MiB, and format it with a trailing `m`. In compose.yaml set `services.payments-worker.deploy.resources.limits.memory` to that value and `restart` to `unless-stopped`; keep the image and all other keys unchanged, then save.', undefined, 'Raising the limit without the policy math would just move the OOM kill later.'),
      step('Record the exit code','Write only the numeric exit code from the `container die ... exitCode=137` OOMKilled event to exit-code.txt, with no units or labels.', undefined, 'Exit 137 confirms the OOM kill and is the evidence the incident report needs.'),
    ],
    solution:[
      {name:'compose.yaml',format:'yaml',expected:{services:{'payments-worker':{image:'payments:2.4.1',restart:'unless-stopped',deploy:{resources:{limits:{memory:'512m'}}}}}}},
      text('exit-code.txt','137'),
    ],
  },
  {
    id:'incident-disk-pressure',track:'linux',title:'Reclaim space from a deleted open log file',
    description:'An API server alerted at 98% root disk usage, but du only accounts for a fraction of the disk. Trace the hidden consumer from captured host diagnostics.',
    files:{
      'df.log':'Filesystem      Size  Used Avail Use% Mounted on\n/dev/vda1        50G   49G    1G  98% /\n',
      'du.log':'4.0G    /var/log/api\n2.1G    /var/lib/docker\n1.8G    /usr\n',
      'lsof-deleted.log':'COMMAND    PID USER   FD   TYPE DEVICE    SIZE/OFF    NODE NAME\nnginx      912 www    5w   REG  252,1       12288  401122 /var/log/nginx/tmp.log (deleted)\napi-server 4812 app   7w   REG  252,1 45097156608  512904 /var/log/api/access.log.1 (deleted)\n',
      'policy.md':'When df reports a full filesystem that du cannot explain, inspect unlinked files held open by running processes. For the largest deleted open file, write its PID to pid.txt, its path without the "(deleted)" suffix to path.txt, and write reload-or-restart to action.txt to release the descriptor safely.\n',
    },
    steps:[
      step('Compare disk usage views','Read df.log, du.log, lsof-deleted.log, and policy.md. df shows the filesystem is full while du totals far less; lsof identifies unlinked files still held open by running processes.', 'cat df.log du.log lsof-deleted.log policy.md', 'df, du, and lsof answer different questions; the gap between them reveals hidden usage.'),
      step('Identify the holding process and path','Find the deleted open file with the largest SIZE/OFF value. Write its PID alone to pid.txt and its path without the ` (deleted)` suffix, including the leading slash, to path.txt.', undefined, 'The PID and path tell the on-call exactly which handle to release.'),
      step('Document the safe remediation','Write exactly `reload-or-restart` to action.txt so the on-call releases the descriptor by reloading or restarting the owning process, without deleting the file or killing the process abruptly.', undefined, 'Reloading or restarting releases the descriptor without risking data loss.'),
    ],
    solution:[text('pid.txt','4812'),text('path.txt','/var/log/api/access.log.1'),text('action.txt','reload-or-restart')],
  },
  {
    id:'incident-hotfix-bisect',track:'git',title:'Isolate a regression commit for a hotfix',
    description:'Checkout began failing after a batch of commits landed on main. Use the commit log and per-commit test results to prepare the hotfix revert manifest.',
    files:{
      'git-log.txt':'e91c402 (HEAD -> main) Add metrics tag to checkout response\nc4f9a21 Switch currency rounding to integer division\n8b2e104 Cache tax rate lookups for 5 minutes\n5a1d990 Update checkout retry backoff\n',
      'test-runs.log':'commit   checkout_tests   notes\n5a1d990  passed           baseline\n8b2e104  passed           tax cache ok\nc4f9a21  failed           total mismatch on fractional cents\ne91c402  failed           total mismatch on fractional cents\n',
      'hotfix.yaml':'branch: main\nrevert_commit: pending\nlast_good_commit: pending\n',
    },
    openFile:'hotfix.yaml',
    steps:[
      step('Trace the regression','Read the commit list in git-log.txt newest-first and the per-commit results in test-runs.log. The first failing commit is the regression; the newest passing commit before it is the last good state.', 'cat git-log.txt test-runs.log', 'Comparing commits with test results isolates the first bad change.'),
      step('Fill in the hotfix manifest','Open hotfix.yaml and set `revert_commit` to the first failing commit hash and `last_good_commit` to the newest passing hash. Keep `branch: main`, then save.', undefined, 'The revert commit and last good commit are the hotfix recipe.'),
      step('List affected commits','Write every failing commit hash to affected.txt in chronological order (oldest first), one hash per line, with no blank lines or extra text.', undefined, 'Chronological order shows everything that must be reverted or retested.'),
    ],
    solution:[
      {name:'hotfix.yaml',format:'yaml',expected:{branch:'main',revert_commit:'c4f9a21',last_good_commit:'8b2e104'}},
      text('affected.txt','c4f9a21\ne91c402'),
    ],
  },
  {
    id:'incident-terraform-drift',track:'infra',title:'Reconcile production security group drift',
    description:'A scheduled drift check found two manual ingress rules on the production security group. Keep the approved rule and remove the unapproved exposure.',
    files:{
      'terraform-plan.log':'# aws_security_group.app_ingress drifted outside Terraform:\n+ ingress { port = 443, cidr = "10.20.0.0/16", description = "internal-alb" }\n+ ingress { port = 5432, cidr = "0.0.0.0/0", description = "temp-debug" }\n',
      'change-tickets.log':'ticket   status    port   cidr           description\nCHG-904  approved  443    10.20.0.0/16   internal-alb\n',
      'security-group.json':'{\n  "name": "app-ingress",\n  "ingress": [\n    {\n      "port": 443,\n      "cidr": "10.20.0.0/16",\n      "description": "internal-alb"\n    },\n    {\n      "port": 5432,\n      "cidr": "0.0.0.0/0",\n      "description": "temp-debug"\n    }\n  ]\n}\n',
    },
    openFile:'security-group.json',
    steps:[
      step('Audit the drift against change tickets','Compare each ingress rule in terraform-plan.log with change-tickets.log. A rule is approved only when its port, CIDR, and description match a ticket whose status is `approved`.', 'cat terraform-plan.log change-tickets.log', 'The ticket is the approval record; anything without one is unapproved exposure.'),
      step('Remove the unapproved rule','Open security-group.json and delete only the unapproved ingress object, keeping the approved 443 rule. Preserve valid JSON and the top-level `name`, then save.', undefined, 'Deleting the rule from code keeps the next apply from recreating it.'),
      step('Log the revoked exposure','Write the removed rule as `CIDR:PORT` exactly (for example `0.0.0.0/0:5432`) to revoked.txt, with no description, arrow, or extra text.', undefined, 'The CIDR:PORT record is the audit trail for the closed exposure.'),
    ],
    solution:[
      {name:'security-group.json',format:'json',expected:{name:'app-ingress',ingress:[{port:443,cidr:'10.20.0.0/16',description:'internal-alb'}]}},
      text('revoked.txt','0.0.0.0/0:5432'),
    ],
  },
  {
    id:'vps-firewall-audit',track:'ubuntu-vps',title:'Audit UFW firewall rules before launch',
    description:'Before opening a new Ubuntu VPS to public traffic, audit its captured UFW status against the security baseline and clean up the staged firewall policy.',
    files:{
      'security-policy.md':'Production Ubuntu VPS hosts must set default_incoming to deny, default_outgoing to allow, and permit only 22/tcp, 80/tcp, and 443/tcp from Anywhere in UFW.\n',
      'ufw-status.log':'Status: active\nDefault: allow (incoming), allow (outgoing), disabled (routed)\n\nTo                         Action      From\n--                         ------      ----\n22/tcp                     ALLOW       Anywhere\n80/tcp                     ALLOW       Anywhere\n443/tcp                    ALLOW       Anywhere\n3306/tcp                   ALLOW       Anywhere\n',
      'firewall.yaml':'default_incoming: allow\ndefault_outgoing: allow\nallow_ports:\n  - 22/tcp\n  - 80/tcp\n  - 443/tcp\n  - 3306/tcp\n',
    },
    openFile:'firewall.yaml',
    steps:[
      step('Review the baseline and UFW capture','Read security-policy.md, ufw-status.log, and firewall.yaml. The baseline allows only 22/tcp, 80/tcp, and 443/tcp with default incoming `deny`; identify every rule or port that violates that set.', 'cat security-policy.md ufw-status.log firewall.yaml', 'The policy defines the allowed set, so compare before changing anything.'),
      step('Align the staged firewall policy','In firewall.yaml set `default_incoming: deny`, keep `default_outgoing: allow`, and remove the unauthorized port from `allow_ports`. Keep the three approved ports in their existing order, then save.', undefined, 'Default deny plus a minimal allow list is the baseline the host must match.'),
      step('Flag the exposed port','Write the unauthorized port/protocol exactly as it appears in the UFW capture, such as `3306/tcp`, alone to close-port.txt.', undefined, 'The unauthorized port is the evidence the security review needs.'),
    ],
    solution:[
      {name:'firewall.yaml',format:'yaml',expected:{default_incoming:'deny',default_outgoing:'allow',allow_ports:['22/tcp','80/tcp','443/tcp']}},
      text('close-port.txt','3306/tcp'),
    ],
  },
  {
    id:'vps-nginx-upstream',track:'ubuntu-vps',title:'Fix a 502 Bad Gateway on a reverse proxy',
    description:'Nginx is returning 502 Bad Gateway because its upstream port no longer matches the backend process. Reconcile the staged proxy config with the listening socket capture.',
    files:{
      'nginx-error.log':'09:14:02 [error] upstream connection refused for GET /health on target port 8081\n',
      'ss-listen.log':'State  Local Address:Port  Process\nLISTEN 127.0.0.1:8080      node (pid 2104)\nLISTEN 0.0.0.0:80          nginx (pid 1124)\n',
      'proxy.conf':'[proxy]\nupstream_port = 8081\nhealth_path = /health\n',
    },
    openFile:'proxy.conf',
    steps:[
      step('Inspect the 502 error and listening sockets','Read nginx-error.log and ss-listen.log. The error names the failing upstream port; the listening sockets show which port the Node process actually owns and which process owns port 80.', 'cat nginx-error.log ss-listen.log', 'The error names the port and the socket capture shows the real one, so together they locate the mismatch.'),
      step('Fix the upstream port','Open proxy.conf and set `upstream_port` to the port the Node process listens on in ss-listen.log. Keep the `[proxy]` section and `health_path` unchanged, then save.', undefined, 'Changing the config is safe only after you know which port the backend actually listens on.'),
      step('Record the failing port','Write the old, misconfigured upstream port number alone (digits only, no colon or label) to broken-port.txt.', undefined, 'The old port documents what was broken for the change record.'),
    ],
    solution:[
      {name:'proxy.conf',format:'proxy-ini',expected:{upstream_port:'8080',health_path:'/health'}},
      text('broken-port.txt','8081'),
    ],
  },
].map(lab=>({...lab,topic:'Workplace incidents',level:'Advanced',minutes:20}));
