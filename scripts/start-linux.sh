#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$REPO_ROOT/.run"
BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"
DAPHNE_BIN="$BACKEND_DIR/.venv/bin/daphne"
PYTHON_BIN="$BACKEND_DIR/.venv/bin/python"
BACKEND_ENV="$BACKEND_DIR/.env"
FRONTEND_MODULES="$FRONTEND_DIR/node_modules"

BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
SUPERVISOR_PID_FILE="$RUN_DIR/supervisor.pid"
STOP_SIGNAL_FILE="$RUN_DIR/stop.signal"
BE_FIFO="$RUN_DIR/backend.log.fifo"
FE_FIFO="$RUN_DIR/frontend.log.fifo"

if [ -t 1 ]; then
  C_SYS='\033[32m'
  C_BE='\033[36m'
  C_FE='\033[35m'
  C_WARN='\033[33m'
  C_ERR='\033[31m'
  C_RST='\033[0m'
else
  C_SYS=''
  C_BE=''
  C_FE=''
  C_WARN=''
  C_ERR=''
  C_RST=''
fi

log_line() {
  local prefix="$1"
  local color="$2"
  local msg="$3"
  printf '%b[%s]%b %s\n' "$color" "$prefix" "$C_RST" "$msg"
}

prefix_stream() {
  local prefix="$1"
  local color="$2"
  local line=""
  while IFS= read -r line || [ -n "$line" ]; do
    printf '%b[%s]%b %s\n' "$color" "$prefix" "$C_RST" "$line"
  done
}

# Preflight verification before launching services
if [ ! -x "$DAPHNE_BIN" ] || [ ! -x "$PYTHON_BIN" ]; then
  log_line "ERROR" "$C_ERR" "Backend virtual environment not initialized. Run ./scripts/setup-linux.sh first." >&2
  exit 1
fi
if [ ! -f "$BACKEND_ENV" ]; then
  log_line "ERROR" "$C_ERR" "Missing backend/.env. Run ./scripts/setup-linux.sh first." >&2
  exit 1
fi
if [ ! -d "$FRONTEND_MODULES" ]; then
  log_line "ERROR" "$C_ERR" "Frontend dependencies not installed. Run ./scripts/setup-linux.sh first." >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1 && ! command -v npm >/dev/null 2>&1; then
  log_line "ERROR" "$C_ERR" "Node.js/npm not found on PATH." >&2
  exit 1
fi

mkdir -p "$RUN_DIR"

is_owned_pid_alive() {
  local pid_file="$1"
  local hint="$2"
  if [ ! -f "$pid_file" ]; then
    return 1
  fi
  local pid
  pid="$(head -n 1 "$pid_file" 2>/dev/null | tr -d '[:space:]')"
  if [ -z "$pid" ] || ! [[ "$pid" =~ ^[0-9]+$ ]] || [ "$pid" -eq "$$" ]; then
    return 1
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    return 1
  fi
  local cmd
  cmd="$(ps -o args= -p "$pid" 2>/dev/null || true)"
  if [[ "$cmd" == *"$REPO_ROOT"* ]] && [[ "$cmd" == *"$hint"* ]]; then
    printf '%s' "$pid"
    return 0
  fi
  return 1
}

EXISTING_DESC=()
if pid="$(is_owned_pid_alive "$SUPERVISOR_PID_FILE" "start-linux.sh")"; then
  EXISTING_DESC+=("Supervisor PID $pid")
fi
if pid="$(is_owned_pid_alive "$BACKEND_PID_FILE" "config.asgi:application")"; then
  EXISTING_DESC+=("Backend PID $pid")
fi
if pid="$(is_owned_pid_alive "$FRONTEND_PID_FILE" "next")"; then
  EXISTING_DESC+=("Frontend PID $pid")
fi

if [ "${#EXISTING_DESC[@]}" -gt 0 ]; then
  log_line "ERROR" "$C_ERR" "InterviewX AI is already running (${EXISTING_DESC[*]}). Stop it first with ./scripts/stop-linux.sh." >&2
  exit 1
fi

BUSY_PORTS="$("$PYTHON_BIN" - <<'PY'
import socket
busy = []
for port in (8000, 3000):
    in_use = False
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family, socket.SOCK_STREAM) as s:
                s.settimeout(0.3)
                if s.connect_ex((host, port)) == 0:
                    in_use = True
                    break
        except OSError:
            pass
    if in_use:
        busy.append(str(port))
print(", ".join(busy))
PY
)"

if [ -n "$BUSY_PORTS" ]; then
  log_line "ERROR" "$C_ERR" "Port(s) $BUSY_PORTS already in use. Stop existing services before starting InterviewX AI." >&2
  exit 1
fi

rm -f "$BACKEND_PID_FILE" "$FRONTEND_PID_FILE" "$SUPERVISOR_PID_FILE" "$STOP_SIGNAL_FILE" "$BE_FIFO" "$FE_FIFO"

BACKEND_PID=""
FRONTEND_PID=""
BE_LOGGER_PID=""
FE_LOGGER_PID=""
CLEANED_UP=0

collect_repo_descendants() {
  local root_pid="$1"
  local queue="$root_pid"
  local result=""
  local all_procs
  all_procs="$(ps -eo pid=,ppid=,args= 2>/dev/null || true)"
  while [ -n "$queue" ]; do
    local next_queue=""
    local parent
    for parent in $queue; do
      while IFS= read -r row; do
        [ -n "$row" ] || continue
        local cpid cppid cargs
        cpid="$(printf '%s\n' "$row" | awk '{print $1}')"
        cppid="$(printf '%s\n' "$row" | awk '{print $2}')"
        cargs="${row#*"$cppid"}"
        if [ "$cppid" = "$parent" ]; then
          result="$result $cpid"
          next_queue="$next_queue $cpid"
        fi
      done <<< "$all_procs"
    done
    queue="$next_queue"
  done
  printf '%s' "$result"
}

stop_owned_tree() {
  local root_pid="$1"
  local label="$2"
  local hint="$3"
  [ -n "$root_pid" ] || return 0
  kill -0 "$root_pid" 2>/dev/null || return 0

  local cmd
  cmd="$(ps -o args= -p "$root_pid" 2>/dev/null || true)"
  if [[ "$cmd" != *"$REPO_ROOT"* ]] || [[ "$cmd" != *"$hint"* ]]; then
    return 0
  fi

  local children
  children="$(collect_repo_descendants "$root_pid")"

  kill -TERM "$root_pid" 2>/dev/null || true
  for cpid in $children; do
    kill -TERM "$cpid" 2>/dev/null || true
  done

  local i=0
  while [ "$i" -lt 20 ]; do
    if ! kill -0 "$root_pid" 2>/dev/null; then
      break
    fi
    sleep 0.1
    i=$((i + 1))
  done

  for cpid in $children; do
    if kill -0 "$cpid" 2>/dev/null; then
      kill -KILL "$cpid" 2>/dev/null || true
    fi
  done
  if kill -0 "$root_pid" 2>/dev/null; then
    kill -KILL "$root_pid" 2>/dev/null || true
  fi
  wait "$root_pid" 2>/dev/null || true
  log_line "SYSTEM" "$C_WARN" "Stopped $label (PID $root_pid)."
}

cleanup() {
  if [ "$CLEANED_UP" -eq 1 ]; then
    return 0
  fi
  CLEANED_UP=1

  stop_owned_tree "$BACKEND_PID" "Backend" "config.asgi:application"
  stop_owned_tree "$FRONTEND_PID" "Frontend" "next"

  for lpid in "$BE_LOGGER_PID" "$FE_LOGGER_PID"; do
    if [ -n "$lpid" ] && kill -0 "$lpid" 2>/dev/null; then
      wait "$lpid" 2>/dev/null || kill -TERM "$lpid" 2>/dev/null || true
    fi
  done

  rm -f "$BACKEND_PID_FILE" "$FRONTEND_PID_FILE" "$SUPERVISOR_PID_FILE" "$STOP_SIGNAL_FILE" "$BE_FIFO" "$FE_FIFO"
}

on_signal() {
  log_line "SYSTEM" "$C_WARN" "Interrupt received. Shutting down InterviewX AI..."
  cleanup
  exit 0
}

trap on_signal INT TERM
trap cleanup EXIT

mkfifo "$BE_FIFO" "$FE_FIFO"
printf '%s\n' "$$" > "$SUPERVISOR_PID_FILE"

log_line "SYSTEM" "$C_SYS" "Starting InterviewX AI (single-terminal mode)..."
log_line "SYSTEM" "$C_SYS" "Frontend: http://localhost:3000"
log_line "SYSTEM" "$C_SYS" "Backend:  http://localhost:8000 (API Docs: http://localhost:8000/api/v1/docs/)"
log_line "SYSTEM" "$C_SYS" "Press Ctrl+C in this terminal or run ./scripts/stop-linux.sh from another terminal to stop."
echo ""

prefix_stream "BACKEND" "$C_BE" < "$BE_FIFO" &
BE_LOGGER_PID=$!

prefix_stream "FRONTEND" "$C_FE" < "$FE_FIFO" &
FE_LOGGER_PID=$!

(
  cd "$BACKEND_DIR"
  exec env PYTHONUNBUFFERED=1 "$DAPHNE_BIN" -b 127.0.0.1 -p 8000 config.asgi:application
) > "$BE_FIFO" 2>&1 &
BACKEND_PID=$!
printf '%s\n' "$BACKEND_PID" > "$BACKEND_PID_FILE"

NEXT_BIN="$FRONTEND_MODULES/next/dist/bin/next"
(
  cd "$FRONTEND_DIR"
  if command -v node >/dev/null 2>&1 && [ -f "$NEXT_BIN" ]; then
    exec env NO_COLOR=1 FORCE_COLOR=0 node "$NEXT_BIN" dev -H 127.0.0.1 -p 3000
  else
    exec env NO_COLOR=1 FORCE_COLOR=0 npm run dev -- -H 127.0.0.1 -p 3000
  fi
) > "$FE_FIFO" 2>&1 &
FRONTEND_PID=$!
printf '%s\n' "$FRONTEND_PID" > "$FRONTEND_PID_FILE"

EXIT_CODE=0
while true; do
  if [ -f "$STOP_SIGNAL_FILE" ]; then
    log_line "SYSTEM" "$C_WARN" "Stop signal received. Shutting down InterviewX AI..."
    break
  fi

  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    sleep 0.2
    if [ -f "$STOP_SIGNAL_FILE" ]; then
      log_line "SYSTEM" "$C_WARN" "InterviewX AI stopped."
      break
    fi
    BE_RC=0
    wait "$BACKEND_PID" 2>/dev/null || BE_RC=$?
    log_line "SYSTEM" "$C_ERR" "Backend exited unexpectedly (exit code $BE_RC). Stopping remaining services..."
    EXIT_CODE=1
    break
  fi

  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    sleep 0.2
    if [ -f "$STOP_SIGNAL_FILE" ]; then
      log_line "SYSTEM" "$C_WARN" "InterviewX AI stopped."
      break
    fi
    FE_RC=0
    wait "$FRONTEND_PID" 2>/dev/null || FE_RC=$?
    log_line "SYSTEM" "$C_ERR" "Frontend exited unexpectedly (exit code $FE_RC). Stopping remaining services..."
    EXIT_CODE=1
    break
  fi

  sleep 0.25
done

cleanup
exit "$EXIT_CODE"
