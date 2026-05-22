# Reality Firewall

**Local vision. Local policies. Reality now has guardrails.**

Reality Firewall is a [#YOLOMLX](https://github.com/thewebAI/yolo-mlx) Build Challenge project: an on-device physical-world policy engine for Apple Silicon powered by **YOLO26 MLX**.

## What it does

A webcam watches your desk or workspace. **YOLO26 MLX** detects objects every frame. A local policy engine evaluates detections and emits decisions — `ALLOW`, `WARN`, `DENY`, `APPROVAL_REQUIRED`, `UNLOCKED` — with **SHA-256 chained audit receipts**. No cloud. No paid APIs.

| Mode | Behavior |
|------|----------|
| **Home** | Founder desk rules: liquid near laptop, phone during focus, banana gag, dog morale, laptop missing |
| **Reality Passphrase** | Point at **cup → tv/monitor → dog** (index-fingertip dwell) to unlock Enterprise |
| **Enterprise** | Warehouse-style rules: restricted zone, liquid hazards, inventory mismatch (laptop), PPE proxy, after-hours |

## YOLO26 MLX integration

- Loads **`yolo26n.npz`** via `from yolo26mlx import YOLO`
- Live webcam → `model.predict(frame, conf=0.25)` on Metal
- Normalized bounding boxes streamed over WebSocket to the React UI
- Clone/install from [sariknanaki/yolo-mlx](https://github.com/sariknanaki/yolo-mlx) (fork of [thewebAI/yolo-mlx](https://github.com/thewebAI/yolo-mlx))

## Hardware

- **Apple Silicon** Mac (M1–M4), macOS 14+
- Built-in or USB webcam
- **Demo props:** cup, TV/monitor on screen, dog (optional: backpack, bottle, laptop for policy triggers)

## Model

**`yolo26n`** (default) — fast real-time inference. Override:

```bash
export YOLO_MODEL=/path/to/yolo26s.npz
```

Hand pointing uses **MediaPipe HandLandmarker** (downloaded by `setup.sh`, local only).

## Quick start

**Requirements:** Python 3.10+ (3.11 recommended), Node 18+, ~2GB disk, camera permission.

```bash
chmod +x scripts/*.sh
./scripts/setup.sh          # clones yolo-mlx, installs deps, downloads yolo26n + hand model
./scripts/verify_setup.sh   # optional smoke test
```

### Run (two terminals)

```bash
./scripts/run_backend.sh    # http://127.0.0.1:8000
./scripts/run_frontend.sh   # http://127.0.0.1:5173
```

Grant **Camera** to Terminal/Cursor: **System Settings → Privacy & Security → Camera**.

If the camera or model is unavailable, the app falls back to **DEMO REPLAY** (or use Replay buttons in the UI).

### Demo replay (no camera)

```bash
cd backend
DEMO_REPLAY=../demo/replay_home.json python main.py
```

## Features

- Real-time YOLO26 MLX detection + corner-bracket overlays
- **Point-to-unlock** Reality Passphrase (600ms fingertip dwell; click fallback)
- Home & Enterprise JSON policy packs with transition-based events (no spam)
- Active decision card, pulsing event stream, linked receipt block chain
- Restricted zone overlay (shifts lower after Enterprise unlock)
- Canonical JSON receipts + JSONL export
- Presentation mode, after-hours toggle, demo replay scenarios

## Reality Passphrase

1. Stay in **Home Mode**.
2. Point your **index finger** at each target in order: **cup** → **tv / monitor** → **dog**.
3. Hold ~600ms on each box until the ring completes.
4. **ENTERPRISE MODE UNLOCKED** — policy pack switches to Warehouse Safety.

## Policy engine

Rules in `backend/policies/*.json`. Condition types include `liquid_near_laptop`, `overlap_zone`, `inventory_mismatch`, `ppe_style_proxy`, `after_hours_person`, `dog_morale`, and stability debounce (`stable_seconds` / `clear_seconds`).

## Receipts

Each event produces a chained SHA-256 receipt (`receipt_version: reality-firewall-v0.1`). Export via **Export Receipts** → `backend/data/exports/receipts.jsonl`.

## Project layout

```
backend/           FastAPI + WebSocket + policy engine + hand tracking
frontend/          React/Vite audit console
demo/              Replay JSON fallbacks
scripts/           setup.sh, run_backend.sh, run_frontend.sh
```

`yolo-mlx/` is cloned by `setup.sh` (not vendored in this repo).

## Known limitations

- PPE is **simulated** (person + bottle/phone proxies), not OSHA-grade.
- Detection quality depends on lighting and COCO classes.
- Apple Silicon only (MLX).
- AGPL applies to YOLO26 MLX for hosted/network deployments.

## License

Reality Firewall application code: **MIT** (hackathon submission).  
[YOLO26 MLX](https://github.com/thewebAI/yolo-mlx): **AGPL-3.0**.

## Links

- [YOLO26 MLX (upstream)](https://github.com/thewebAI/yolo-mlx)
- [YOLO26 MLX (fork used in setup)](https://github.com/sariknanaki/yolo-mlx)
- **#YOLOMLX** · **@webAI**
