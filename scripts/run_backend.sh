#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f "$ROOT/.venv/bin/activate" ]]; then
  # shellcheck disable=SC1091
  source "$ROOT/.venv/bin/activate"
fi

if [[ -f "$ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi
export YOLO_MODEL="${YOLO_MODEL:-$ROOT/yolo-mlx/models/yolo26n.npz}"
if [[ ! -f "$YOLO_MODEL" ]]; then
  echo "WARNING: $YOLO_MODEL not found — using demo replay."
  echo "Run ./scripts/setup.sh to download and convert the model."
  export DEMO_REPLAY="$ROOT/demo/replay_home.json"
fi
PORT="${PORT:-8000}"
if lsof -ti :"$PORT" >/dev/null 2>&1; then
  echo "ERROR: Port $PORT is already in use (likely a previous backend still running)."
  echo ""
  echo "  Stop it:  kill \$(lsof -ti :$PORT)"
  echo "  Or use:   PORT=8001 ./scripts/run_backend.sh"
  exit 1
fi
export PORT
export HOST="${HOST:-127.0.0.1}"
echo "Backend: http://${HOST}:${PORT}  WebSocket: ws://${HOST}:${PORT}/ws"
cd "$ROOT/backend"
exec python main.py
