#!/usr/bin/env bash
# Quick smoke test after setup
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source .venv/bin/activate

export YOLO_MODEL="${YOLO_MODEL:-$ROOT/yolo-mlx/models/yolo26n.npz}"
FAIL=0

check() {
  if "$@"; then echo "  OK: $*"
  else echo "  FAIL: $*"; FAIL=1; fi
}

echo "==> Reality Firewall setup verification"
echo ""

check test -f "$YOLO_MODEL"
check test -f "$ROOT/yolo-mlx/models/hand_landmarker.task"
check python -c "from yolo26mlx import YOLO; YOLO('$YOLO_MODEL')"
check python -c "import cv2, fastapi, mlx, mediapipe"
check test -f "$ROOT/demo/replay_home.json"
check test -d "$ROOT/frontend/node_modules"

cd "$ROOT/backend"
check python -c "
from pathlib import Path
from yolo_runtime import YoloRuntime
from policy_engine import PolicyEngine
r = YoloRuntime(replay_path=Path('../demo/replay_home.json'))
pe = PolicyEngine(Path('policies'))
f = r.read_frame()
assert f['detections']
print('policy+replay ok')
"

if [[ $FAIL -eq 0 ]]; then
  echo ""
  echo "All checks passed. Ready to run."
else
  echo ""
  echo "Some checks failed. Re-run: ./scripts/setup.sh"
  exit 1
fi
