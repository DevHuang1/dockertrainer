#!/bin/bash
# Double-click in Finder, or run ./stacklab from the project folder.
set -e
cd -- "$(dirname -- "$0")"

port=${PORT:-4175}
if ! [[ $port =~ ^[1-9][0-9]{0,4}$ ]] || (( port > 65535 )); then
  echo "Choose a PORT between 1 and 65535." >&2
  exit 1
fi
url="http://127.0.0.1:$port"
ready() {
  curl --noproxy '*' -fsS --max-time 1 "$url/favicon.svg" 2>/dev/null | cmp -s - public/favicon.svg
}
open_app() {
  echo "Open Stacklab at $url"
  case "$(uname -s)" in
    Darwin) open "$url" || echo "Paste the address above into your browser." ;;
    Linux) if command -v xdg-open >/dev/null && [[ -n ${DISPLAY:-}${WAYLAND_DISPLAY:-} ]]; then xdg-open "$url" >/dev/null 2>&1 || true; fi ;;
  esac
}
if ready; then open_app; exit 0; fi

# Finder can start Terminal with a smaller PATH than an interactive shell.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null && [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)'; then
  echo "Install Node.js 20 or newer from https://nodejs.org and reopen Stacklab." >&2
  exit 1
fi
if ! python3 -c 'import pty, sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then
  echo "Install Python 3.9 or newer from https://python.org and reopen Stacklab." >&2
  exit 1
fi
if ! node -e 'for (const name of Object.keys(require("./package.json").dependencies)) require.resolve(name)' 2>/dev/null; then
  echo "Installing the packages for your first launch…"
  npm ci --no-audit --no-fund
fi

if [[ -z ${DATABASE_URL:-} ]]; then
  db_ready() { (exec 3<>/dev/tcp/127.0.0.1/5432) >/dev/null 2>&1; }
  if ! db_ready; then
    if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
      echo "Starting the PostgreSQL container…"
      if ! docker compose up -d postgres >/dev/null; then
        echo "PostgreSQL could not start. Run: docker compose up -d postgres" >&2
        exit 1
      fi
      for ((attempt=0; attempt<60; attempt++)); do
        if db_ready; then break; fi
        sleep 0.5
      done
    fi
    if ! db_ready; then
      echo "PostgreSQL is not running. Start Docker Desktop, then run: docker compose up -d postgres" >&2
      exit 1
    fi
  fi
fi

echo "Starting Stacklab. Keep this window open while you practice. Press Ctrl+C here to stop."
PORT="$port" node server.mjs &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
trap 'exit 130' INT TERM HUP
for ((attempt=0; attempt<60; attempt++)); do
  if ready; then
    open_app
    wait "$server_pid"
    exit $?
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    if ready; then open_app; exit 0; fi
    echo "Startup failed. If the port is occupied, try PORT=4180 ./stacklab." >&2
    exit 1
  fi
  sleep 0.2
done
echo "Stacklab did not become ready at $url. See the server output above." >&2
exit 1
