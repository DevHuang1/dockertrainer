# Stacklab Curriculum

Stacklab's catalog is deliberately curated. The goal is depth and realistic decision-making, not a large number of near-identical configuration drills.

## Why the generated drills were removed

The previous catalog contained 1,031 labs, but 1,000 of them were generated clones:

- 500 single-field configuration edits across 10 service names.
- 500 reporting drills across the same 10 service names.
- Of 2,061 command steps, 1,516 used `cat` and 500 used `awk`.

They were useful for repetition, but they did not test project judgment, failure diagnosis, or end-to-end delivery. The generator remains in `lib/exercises.mjs` and is exposed as the optional **Practice Drills** track. That track is excluded from the core progress count and is not part of the recommended path.

## What makes a 10/10 lab here

1. **Real scenario** — a ticket, incident, release, or review, not a bare command.
2. **Decision density** — the learner chooses values, trade-offs, or a mitigation.
3. **Real tooling** — Docker, Compose, Git, PostgreSQL, a shell, or captured production evidence.
4. **Outcome-based checks** — verify live state, files, history, or data, not whether a command was typed.
5. **Actionable feedback** — a failed check says what state is missing and why it matters.
6. **Do this + Why** — every step has an explicit action and a reason.
7. **Focused scope** — 3–7 steps, one concept per step, completable in 5–30 minutes.
8. **Reversible work** — cleanup or rollback is provided.
9. **Honest prerequisites** — runtimes and missing tools are visible before starting.
10. **Handoff evidence** — incidents produce impact, timeline, decision, postmortem, or restore receipts.

## Lab map

The 100-lab core includes the original scenario labs, 8 Real-World Projects, and 61 production-readiness reviews across Docker, Kubernetes, CI/CD, Git, Cloud & Infrastructure, Observability, Networking, and Databases. Eight of those reviews are symptom-first diagnostics: they start with a reported failure, ask for a written diagnosis, and verify the outcome with checks that accept more than one safe fix.

## Learning loop

Progress distinguishes completion from retention. A lab counts as **without help** only when it passed on the first check with no hint or answer revealed. Completed labs with a recall prompt return in the Activity tracker after one day, then three, seven, fourteen, and thirty days. A wrong recall resets the interval and removes the without-help mark, so the progress line reflects what you can still explain, not just what you once finished.

### Linux Essentials (4)
- Find and fix a missing file
- Filter application logs
- Make a script executable
- Reclaim space from a deleted open log file

### Docker (4)
- Run your first container
- Build a custom image
- Bring up services with Compose
- Triage a container OOMKill in Compose

### Kubernetes (4)
- Apply and scale a Deployment
- Connect a Service to pods
- Manage a ConfigMap
- Recover a backlogged worker pool

### CI/CD Pipelines (5)
- Fix a failing CI test
- Build a release artifact
- Deploy and roll back a release
- Run a workflow locally
- Recover a stalled production promotion

### Git & Automation (4)
- Make your first commit
- Work on a feature branch
- Automate a deployment check
- Isolate a regression commit for a hotfix

### Domain incident labs (3)
- Reconcile production security group drift
- Triage a checkout availability breach
- Restore the last consistent inventory snapshot

### Ubuntu VPS Operations (7)
- Accept a newly provisioned Ubuntu VPS
- Review a static address before a maintenance window
- Rehearse a web health check before cutover
- Explain a service restart loop at handoff
- Verify a configuration backup before restoring it
- Audit UFW firewall rules before launch
- Fix a 502 Bad Gateway on a reverse proxy

### Real-World Projects (8)
- **Make a Compose stack production-ready** — named volume, health check, restart policy, live container inspection, persistence proof. Requires Docker Compose.
- **Run a checkout incident game day** — alert/log/metric correlation, error-rate calculation, mitigation choice, timeline, postmortem, action items.
- **Resolve a checkout merge conflict and tag a release** — real branches, conflict resolution, release test, annotated tag. Requires Git.
- **Restore a PostgreSQL database after data loss** — disposable container, schema/seed, `pg_dump`, truncate, restore, verified receipt. Requires Docker.
- **Cut a status page over to HTTPS** — Nginx TLS listener, HTTP redirect, health endpoint, live curl verification. Requires Docker Compose.
- **Wire a checkout metric into Prometheus** — scrape job, target health, counter query, handoff receipt. Requires Docker Compose.
- **Recover a stuck local service port** — address-in-use diagnosis, lsof ownership, process stop, port move, HTTP verification.
- **Back up and verify your Stacklab state** — discover the live PostgreSQL container, `pg_dump`, disposable restore, source/restore count comparison, receipt. Requires Docker.

## Research basis

The design follows common patterns from project-based DevOps courses, SRE incident practice, and hands-on lab authoring:

- Project-based courses put learners through a full delivery lifecycle with real repositories, pipelines, environments, and releases instead of isolated command quizzes.
- SRE and incident-response training uses realistic game days, clear hypotheses, mitigation under uncertainty, and a postmortem with action items.
- Kubernetes lab authoring guidance favors 3–6 focused steps, deterministic verification of real state, idempotent setup, and minimal copy-paste.
- Live-system courses show that monitoring, logging, and deployment failures are learned best by operating a running system, not only reading configuration.

References:

- [Learning DevOps with an Industrial Perspective](https://doi.org/10.36227/techrxiv.22096535)
- [Live Is Life: Teaching Software Engineering on Live Systems](https://doi.org/10.1109/ms.2023.3311376)
- [Google SRE: Accelerating SREs to On-Call](https://sre.google/sre-book/accelerating-sre-on-call/)
- [AWS: Learn from the Fault Injection Service team's game days](https://aws.amazon.com/blogs/mt/learn-from-aws-fault-injection-service-team-approach-to-game-days/)
- [kube-dojo lab authoring guidelines](https://github.com/kube-dojo/kubedojo-labs)
- [How to author a gHack](https://ghacks.dev/faq/howto-author-hack.html)

## Remaining roadmap

- Add Terraform + LocalStack, Ansible localhost, Prometheus/Grafana, and Nginx TLS capstones that execute the real tools.
- Add a Kubernetes incident project against a dedicated kind cluster: pending pods, selector mismatch, probe failure, image pull failure.
- Add hidden hints and a challenge mode for advanced labs so the answer is not one click away.
- Add randomized incident data and versioned scenario variants.
- Add team/game-day roles: incident commander, operator, scribe, and reviewer.
- Regenerate the Notion command transcript after the catalog stabilizes.
