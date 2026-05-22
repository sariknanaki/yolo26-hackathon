"""YOLO26 MLX webcam runtime with demo replay fallback."""

from __future__ import annotations

import base64
import json
import logging
import os
import sys
import uuid
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from coco_names import resolve_class_name
from hand_runtime import HandRuntime
from sequence_unlock import normalize_class

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
YOLO_MLX_ROOT = ROOT / "yolo-mlx"
DEFAULT_MODEL = YOLO_MLX_ROOT / "models" / "yolo26n.npz"


def _ensure_yolo_path() -> None:
    src = YOLO_MLX_ROOT / "src"
    if src.exists() and str(src) not in sys.path:
        sys.path.insert(0, str(src))


class YoloRuntime:
    def __init__(
        self,
        model_path: str | Path | None = None,
        conf: float = 0.25,
        camera_index: int = 0,
        replay_path: Path | None = None,
        hand_runtime: HandRuntime | None = None,
    ):
        self.conf = conf
        self.camera_index = camera_index
        self.model_path = Path(model_path or os.environ.get("YOLO_MODEL", DEFAULT_MODEL))
        self.model_variant = self.model_path.stem
        self.demo_replay = False
        self.replay_frames: list[dict] = []
        self.replay_index = 0
        self.model = None
        self.model_names: dict | list | None = None
        self.cap = None
        self.frame_id = 0
        self._failed_reason: str | None = None
        self.hand = hand_runtime

        if replay_path and replay_path.exists():
            self._load_replay(replay_path)
            return

        try:
            self._init_yolo()
            self._init_camera()
        except Exception as e:
            logger.warning("YOLO/camera init failed: %s — enabling demo replay", e)
            self._failed_reason = str(e)
            self._init_replay_fallback()

    def _init_yolo(self) -> None:
        if not self.model_path.exists():
            raise FileNotFoundError(
                f"Model not found at {self.model_path}. "
                "Run: cd yolo-mlx && bash scripts/download_yolo26_models.sh "
                "&& yolo26 converters convert models/yolo26n.pt -o models/yolo26n.npz --verify"
            )
        _ensure_yolo_path()
        from yolo26mlx import YOLO  # noqa: WPS433

        self.model = YOLO(str(self.model_path))
        self.model_names = getattr(self.model, "names", None) or {}
        logger.info("Loaded YOLO26 MLX model: %s", self.model_path)

    def _init_camera(self) -> None:
        self.cap = cv2.VideoCapture(self.camera_index)
        if not self.cap.isOpened():
            raise RuntimeError(f"Cannot open camera index {self.camera_index}")
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    def _load_replay(self, path: Path) -> None:
        with path.open(encoding="utf-8") as f:
            data = json.load(f)
        self.replay_frames = data.get("frames", [])
        self.demo_replay = True
        logger.info("Demo replay loaded: %d frames from %s", len(self.replay_frames), path)

    def _init_replay_fallback(self) -> None:
        for name in ("replay_home.json", "replay_enterprise.json"):
            p = ROOT / "demo" / name
            if p.exists():
                self._load_replay(p)
                return
        # Minimal synthetic replay
        self.replay_frames = [
            {
                "detections": [
                    {"class_name": "cup", "confidence": 0.9, "bbox": [0.2, 0.5, 0.15, 0.2]},
                    {"class_name": "laptop", "confidence": 0.88, "bbox": [0.45, 0.4, 0.4, 0.35]},
                ]
            }
        ]
        self.demo_replay = True

    def close(self) -> None:
        if self.cap:
            self.cap.release()

    def _results_to_detections(self, result, fw: float, fh: float) -> list[dict]:
        detections = []
        if result.boxes is None or len(result.boxes) == 0:
            return detections
        names = result.names or self.model_names
        for i in range(len(result.boxes)):
            xyxy = result.boxes.xyxy[i]
            conf = float(result.boxes.conf[i])
            cls_id = int(result.boxes.cls[i])
            cls_name = resolve_class_name(
                cls_id, names=names, model_names=self.model_names
            )
            x1, y1, x2, y2 = xyxy
            detections.append(
                {
                    "id": str(uuid.uuid4())[:8],
                    "class_name": normalize_class(str(cls_name)),
                    "confidence": round(conf, 3),
                    "bbox": [
                        float(x1 / fw),
                        float(y1 / fh),
                        float((x2 - x1) / fw),
                        float((y2 - y1) / fh),
                    ],
                }
            )
        return detections

    def _encode_frame(self, frame: np.ndarray, max_width: int = 640) -> str:
        h, w = frame.shape[:2]
        if w > max_width:
            scale = max_width / w
            frame = cv2.resize(
                frame, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA
            )
        _, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 72])
        return base64.b64encode(buf).decode("ascii")

    def read_frame(self) -> dict[str, Any]:
        self.frame_id += 1
        if self.demo_replay:
            return self._read_replay_frame()
        return self._read_live_frame()

    def _read_replay_frame(self) -> dict[str, Any]:
        if not self.replay_frames:
            return {"frame_id": self.frame_id, "detections": [], "image_b64": "", "demo_replay": True}
        frame_data = self.replay_frames[self.replay_index % len(self.replay_frames)]
        self.replay_index += 1
        dets = frame_data.get("detections", [])
        for d in dets:
            d.setdefault("id", str(uuid.uuid4())[:8])
            d["class_name"] = normalize_class(d["class_name"])
        # Synthetic dark frame with label
        img = np.zeros((480, 640, 3), dtype=np.uint8)
        img[:] = (18, 22, 32)
        cv2.putText(
            img,
            "DEMO REPLAY — simulated detections",
            (20, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            (100, 200, 255),
            2,
        )
        for d in dets:
            x, y, w, h = d["bbox"]
            x1, y1 = int(x * 640), int(y * 480)
            x2, y2 = int((x + w) * 640), int((y + h) * 480)
            cv2.rectangle(img, (x1, y1), (x2, y2), (0, 255, 180), 2)
            cv2.putText(
                img,
                f"{d['class_name']} {d['confidence']:.0%}",
                (x1, max(y1 - 8, 20)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                (0, 255, 180),
                1,
            )
        return {
            "frame_id": self.frame_id,
            "detections": dets,
            "image_b64": self._encode_frame(img),
            "demo_replay": True,
            "width": 640,
            "height": 480,
            "fingertip": None,
            "hand_tracking_available": bool(self.hand and self.hand.available),
        }

    def _read_live_frame(self) -> dict[str, Any]:
        ret, frame = self.cap.read()
        if not ret:
            raise RuntimeError("Camera read failed")
        fh, fw = frame.shape[:2]
        results = self.model.predict(frame, conf=self.conf)
        result = results[0]
        detections = self._results_to_detections(result, fw, fh)
        fingertip = None
        if self.hand and self.hand.available:
            try:
                fingertip = self.hand.detect_fingertip(frame)
            except Exception as e:
                logger.debug("Hand detect error: %s", e)
                fingertip = None
        return {
            "frame_id": self.frame_id,
            "detections": detections,
            "image_b64": self._encode_frame(frame),
            "demo_replay": False,
            "width": fw,
            "height": fh,
            "fingertip": fingertip,
            "hand_tracking_available": bool(self.hand and self.hand.available),
        }

    def set_replay_file(self, path: Path) -> None:
        self._load_replay(path)
        if self.cap:
            self.cap.release()
            self.cap = None
