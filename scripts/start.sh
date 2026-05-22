#!/usr/bin/env bash
# Print run instructions (setup must be done first)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ ! -f "$ROOT/yolo-mlx/models/yolo26n.npz" ]]; then
  echo "Run ./scripts/setup.sh first."
  exit 1
fi

echo "Reality Firewall is ready."
echo ""
echo "  Terminal 1:  $ROOT/scripts/run_backend.sh"
echo "  Terminal 2:  $ROOT/scripts/run_frontend.sh"
echo ""
echo "  Then open http://127.0.0.1:5173"
echo ""
