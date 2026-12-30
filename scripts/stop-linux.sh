#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$REPO_ROOT/.run"
BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"

BACKEND_PID_FILE="$RUN_DIR/backend.pid"
FRONTEND_PID_FILE="$RUN_DIR/frontend.pid"
SUPERVISOR_PID_FILE="$RUN_DIR/supervisor.pid"
STOP_SIGNAL_FILE="$RUN_DIR/stop.signal"

STOPPED_ANY=0

if [ -f "$SUPERVISOR_PID_FILE" ]; then
  mkdir -p "$RUN_DIR"
  printf 'stop\n' > "$STOP_SIGNAL_FILE"
fi

is_owned_cmd() {
  local cmd="$1"
  shift
  if [[ "$cmd" != *"$REPO_ROOT"* ]]; then
    return 1
  fi
  local hint
  for hint in "$@"; do
    if [[ "$cmd" == *"$hint"* ]]; then
      return 0
    fi
  done
  return 1
}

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

stop_owned_pid() {
  local target_pid="$1"
  local label="$2"
  shift 2
  [ -n "$target_pid" ] && [[ "$target_pid" =~ ^[0-9]+$ ]] || return 1
  [ "$target_pid" -ne "$$" ] || return 1
  kill -0 "$target_pid" 2>/dev/null || return 1

  local cmd
  cmd="$(ps -o args= -p "$target_pid" 2>/dev/null || true)"
  if ! is_owned_cmd "$cmd" "$@"; then
    return 1
  fi

  local children
  children="$(collect_repo_descendants "$target_pid")"

  kill -TERM "$target_pid" 2>/dev/null || true
  for cpid in $children; do
    kill -TERM "$cpid" 2>/dev/null || true
  done

  local i=0
  while [ "$i" -lt 20 ]; do
    if ! kill -0 "$target_pid" 2>/dev/null; then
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
  if kill -0 "$target_pid" 2>/dev/null; then
    kill -KILL "$target_pid" 2>/dev/null || true
  fi

  echo "Stopped $label (PID $target_pid)."
  STOPPED_ANY=1
  return 0
}

if [ -f "$BACKEND_PID_FILE" ]; then
  BE_PID="$(head -n 1 "$BACKEND_PID_FILE" 2>/dev/null | tr -d '[:space:]')"
  rm -f "$BACKEND_PID_FILE"
  stop_owned_pid "$BE_PID" "backend" "daphne" "config.asgi:application" || true
fi

if [ -f "$FRONTEND_PID_FILE" ]; then
  FE_PID="$(head -n 1 "$FRONTEND_PID_FILE" 2>/dev/null | tr -d '[:space:]')"
  rm -f "$FRONTEND_PID_FILE"
  stop_owned_pid "$FE_PID" "frontend" "next" "npm" || true
fi

# Fallback sweep scoped strictly to processes referencing this repository path
while IFS= read -r row; do
  [ -n "$row" ] || continue
  cpid="$(printf '%s\n' "$row" | awk '{print $1}')"
  cargs="${row#*"$cpid"}"
  if [[ "$cargs" == *"$BACKEND_DIR"* ]] && { [[ "$cargs" == *"daphne"* ]] || [[ "$cargs" == *"config.asgi:application"* ]]; }; then
    stop_owned_pid "$cpid" "interviewx backend" "daphne" "config.asgi:application" || true
  elif [[ "$cargs" == *"$FRONTEND_DIR"* ]] && { [[ "$cargs" == *"next"* ]] || [[ "$cargs" == *"npm"* ]]; }; then
    stop_owned_pid "$cpid" "interviewx frontend" "next" "npm" || true
  fi
done <<< "$(ps -eo pid=,args= 2>/dev/null || true)"

# Wait briefly for foreground supervisor to notice stop.signal and clean up
if [ -f "$SUPERVISOR_PID_FILE" ]; then
  SUP_PID="$(head -n 1 "$SUPERVISOR_PID_FILE" 2>/dev/null | tr -d '[:space:]')"
  if [ -n "$SUP_PID" ] && [[ "$SUP_PID" =~ ^[0-9]+$ ]]; then
    i=0
    while [ "$i" -lt 15 ]; do
      kill -0 "$SUP_PID" 2>/dev/null || break
      sleep 0.1
      i=$((i + 1))
    done
    stop_owned_pid "$SUP_PID" "supervisor" "start-linux.sh" || true
  fi
  rm -f "$SUPERVISOR_PID_FILE"
fi

rm -f "$STOP_SIGNAL_FILE" "$RUN_DIR/backend.log.fifo" "$RUN_DIR/frontend.log.fifo"

if [ "$STOPPED_ANY" -eq 0 ]; then
  echo "No running InterviewX AI processes found."
fi
