# Stacklab

Stacklab is a local DevOps trainer. Its browser terminal uses a native pseudoterminal on macOS/Linux and a Windows-compatible PowerShell pipe transport on Windows. The editor saves files in the same directory the shell starts in. Select terminal output to get an explanation and a troubleshooting step when Stacklab recognizes the message.

## Open Stacklab

**On macOS, double-click `Stacklab.command` in Finder.** Stacklab opens in your default browser. The launcher reuses a running copy on port 4175 or starts one. When it starts the server, keep its Terminal window open and press Ctrl+C there when you finish.

From a terminal in this project folder, use the same launcher:

```sh
./stacklab
```

macOS and Linux need Node.js 20+, npm, Python 3.9+, Bash, and PostgreSQL. The launcher installs project packages when missing and can start the bundled PostgreSQL container when Docker is already running. Linux users can use `./stacklab`; to select a different port, use `PORT=4180 ./stacklab`.

### Windows setup

Windows needs Node.js 20+, npm, PowerShell 5.1 or newer, and PostgreSQL. Docker Desktop is the recommended way to provide PostgreSQL and the optional Ubuntu container shell. For Linux-oriented exercises that require Bash utilities, file permissions, or Bash scripts, install and enable **WSL 2** with an Ubuntu distribution as well. WSL 2 is not required for the PowerShell host shell, but it provides the most compatible Linux command-line environment.

From PowerShell in the Stacklab project folder:

```powershell
# Start through the Windows batch launcher
.\stacklab.cmd

# Or start directly from PowerShell
.\stacklab.ps1

# Use another port
$env:PORT = 4180
.\stacklab.ps1
```

If PowerShell blocks scripts because of the local execution policy, use `stacklab.cmd`, or run the script for the current PowerShell session with `Set-ExecutionPolicy -Scope Process Bypass`. The launcher installs project packages when missing and starts PostgreSQL through Docker Desktop when needed. Keep the PowerShell window open while practicing and press Ctrl+C there when finished.

The Environment dialog includes a Mac / Linux / Windows setup-view filter. Selecting a platform shows only that platform’s setup guidance; it does not emulate or switch the operating system. The detected host remains shown separately. On Windows, use Docker Desktop for container-backed labs and WSL 2 when a lab specifically needs Linux tooling.

For a server-only start, use `npm ci` once, start the database with `docker compose up -d postgres`, then run `npm start`. This entry point defaults to port 4173.

## State storage

Stacklab keeps each browser profile in PostgreSQL: completed labs, appearance settings, activity, memorized commands, and every lab workspace file. The browser receives an HttpOnly profile cookie; no account or login is required. Different browsers keep separate profiles, and reloading or restarting the app restores the same state.

Start the database once per session:

```sh
docker compose up -d postgres
```

Stop it with `docker compose down`. The container stores data in the `stacklab-postgres` Docker volume, so state survives restarts. To use an existing PostgreSQL server instead, set `DATABASE_URL`, for example:

```sh
DATABASE_URL=postgres://user:password@127.0.0.1:5432/stacklab ./stacklab
```

The database tables are created automatically on first start.

## Your first exercise

1. Open **View instructions**. Each step shows exactly what to do and why it matters. **Insert** puts an example command at the terminal prompt. Press Enter to execute it.
2. Select an error message, then open **Inspect an error** to see an explanation. For configuration tasks, open **Editor**, choose a file, and **Save** your changes.
3. Choose **Check lab** to verify your work. After a pass, use **Continue** to move to another exercise. Opening the app again returns you to your most recent exercise in that browser.

## Find practice and review your work

Use **Exercise library** to search by topic, level, or progress. **Ready on this machine** filters out labs with missing runtimes. On a small screen, open the learning tracks menu for the **Command bank** and **Activity tracker**. In the command bank, reveal a command, copy it, or open its related exercise. The tracker lets you revisit recent work and practice delayed recall: completed labs with a recall prompt come back after one day and then at longer intervals, and a wrong answer resets the schedule. Progress also counts labs solved without revealing a hint or answer. **Appearance** controls display mode, interface accents, and terminal colors.

Drag the edge of the left learning-tracks sidebar, the left edge of the lab guide on wide screens, or the bottom edge of the terminal to resize the panes. Pane sizes are remembered in this browser.

## Practice environments

- **Linux Essentials** covers file paths, pipelines, redirection, and permissions. By default these commands run in your host shell. With Docker Engine, Docker Desktop, or another supported local Docker context available, open **Environment** and choose **Use Ubuntu shell** to run Linux labs in Ubuntu with the lab directory mounted at `/workspace`. The first start may pull the Ubuntu image.
- **Docker** covers running containers, building an image, and defining services in Compose. Start a [local Docker engine](https://docs.docker.com/get-started/get-docker/) and select a suitable local context. Compose labs require the Docker Compose plugin.
- **Kubernetes** covers Deployments, Services, and ConfigMaps. Install `kubectl` and start a dedicated [kind](https://kind.sigs.k8s.io/docs/user/quick-start/) practice cluster, for example `kind create cluster --name stacklab`. The labs default to context `kind-stacklab`. To use a different practice cluster, start with `STACKLAB_KUBE_CONTEXT=your-context npm start`. All examples address that context explicitly and use a `stacklab` namespace. Use a cluster you own for training.
- **CI/CD Pipelines** covers GitHub Actions YAML, failing tests, and artifacts. Run test and build scripts locally, deploy and roll back a release with HTTP smoke tests, and run a job in Docker using [act](https://nektosact.com/installation/index.html).
- **Git & Automation** covers working trees, commits, branching, and how shell exit codes gate later steps.
- **Real-World Projects** contains longer capstones: a production-ready Compose stack, a checkout incident game day, a merge-conflict release, a PostgreSQL backup-and-restore drill, an Nginx TLS cutover, a Prometheus metrics scrape, a local port recovery, a Stacklab state backup, a loopback-bound Compose conversion with restart/health/log controls, and day-two Compose operations (`up -d`, `ps`, `logs`, `exec`, `down`). These labs check live container, Git, database, TLS, monitoring, or handoff state rather than a single copied command.

The library also includes Cloud & Infrastructure, Observability & SRE, Networking & Recovery, Databases, and Ubuntu VPS Operations. VPS scenarios use local files, captured guest output, and a loopback HTTP probe.

The core catalog is intentionally curated: 100 scenario and project labs. The previous generated configuration and reporting drills remain available under **Practice Drills** for repetition, but they are excluded from the core progress count and are not part of the recommended path. See `CURRICULUM.md` for the design principles and the lab map.

**Check lab** examines the file, repository, or runtime state produced by your commands. Progress, appearance, activity, and lab workspace files are stored in PostgreSQL for the current browser profile. Stacklab materializes the active lab’s working copy under `.stacklab/profiles` so commands and checks use real files. A lab’s terminal starts in its own folder, and changing labs starts a new shell. Use the editor’s refresh button to reload files changed in the terminal. YAML validation checks syntax. Use the appropriate CLI to validate a tool’s configuration schema.

This app listens only on `127.0.0.1`. Host-shell commands run with your user permissions. The Ubuntu mode mounts the active lab directory. Keep the app local and use the cleanup commands in the Docker and Kubernetes lab guides when you finish.
