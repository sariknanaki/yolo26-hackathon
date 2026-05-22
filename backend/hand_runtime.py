"""MediaPipe HandLandmarker wrapper — index-fingertip pointing for Reality Firewall."""

from __future__ import annotations

import logging
import time
from pathlib import Path
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = ROOT / "yolo-mlx" / "models" / "hand_landmarker.task"

# MediaPipe landmark index for index fingertip
INDEX_FINGERTIP = 8


class HandRuntime:
    """Wraps MediaPipe HandLandmarker (Tasks API) with EMA fingertip smoothing.

    Designed to fail gracefully — if MediaPipe is missing or the model file is
    absent, `available=False` and `detect_fingertip` always returns None so the
    rest of the app continues working with click-to-select.
    """

    def __init__(
        self,
        model_path: Path | None = None,
        smoothing_alpha: float = 0.55,
        run_every_n_frames: int = 1,
    ):
        self.smoothing_alpha = smoothing_alpha
        self.run_every_n_frames = max(1, run_every_n_frames)
        self.available = False
        self.model_path = Path(model_path or DEFAULT_MODEL)
        self._detector = None
        self._mp = None
        self._smoothed: tuple[float, float] | None = None
        self._last_fingertip: dict[str, Any] | None = None
        self._frame_counter = 0
        self._init_detector()

    def _init_detector(self) -> None:
        if not self.model_path.exists():
            logger.warning(
                "Hand landmarker model not found at %s — pointing disabled.",
                self.model_path,
            )
            return
        try:
            import mediapipe as mp  # noqa: WPS433
            from mediapipe.tasks import python as mp_python  # noqa: WPS433
            from mediapipe.tasks.python import vision  # noqa: WPS433
        except ImportError as e:
            logger.warning("MediaPipe import failed (%s) — pointing disabled.", e)
            return

        try:
            options = vision.HandLandmarkerOptions(
                base_options=mp_python.BaseOptions(
                    model_asset_path=str(self.model_path)
                ),
                running_mode=vision.RunningMode.IMAGE,
                num_hands=1,
                min_hand_detection_confidence=0.5,
                min_hand_presence_confidence=0.5,
                min_tracking_confidence=0.5,
            )
            self._detector = vision.HandLandmarker.create_from_options(options)
            self._mp = mp
            self.available = True
            logger.info("HandLandmarker ready: %s", self.model_path)
        except Exception as e:
            logger.exception("HandLandmarker init failed: %s", e)
            self._detector = None
            self.available = False

    def close(self) -> None:
        if self._detector:
            try:
                self._detector.close()
            except Exception:
                pass
            self._detector = None

    def _smooth(self, x: float, y: float) -> tuple[float, float]:
        if self._smoothed is None:
            self._smoothed = (x, y)
            return self._smoothed
        a = self.smoothing_alpha
        sx = a * x + (1 - a) * self._smoothed[0]
        sy = a * y + (1 - a) * self._smoothed[1]
        self._smoothed = (sx, sy)
        return self._smoothed

    def detect_fingertip(self, frame_bgr: np.ndarray) -> dict[str, Any] | None:
        """Return normalized index-fingertip coords + landmarks, or None."""
        if not self.available or self._detector is None:
            return None

        self._frame_counter += 1
        if self._frame_counter % self.run_every_n_frames != 0:
            # Throttled — return last result so UI keeps a smooth reticle
            return self._last_fingertip

        try:
            # MediaPipe expects RGB
            rgb = frame_bgr[:, :, ::-1].copy()
            mp_image = self._mp.Image(
                image_format=self._mp.ImageFormat.SRGB,
                data=rgb,
            )
            result = self._detector.detect(mp_image)
        except Exception as e:
            logger.debug("Hand detect failed: %s", e)
            self._last_fingertip = None
            self._smoothed = None
            return None

        if not result.hand_landmarks:
            self._last_fingertip = None
            self._smoothed = None
            return None

        landmarks = result.hand_landmarks[0]
        if INDEX_FINGERTIP >= len(landmarks):
            self._last_fingertip = None
            return None

        tip = landmarks[INDEX_FINGERTIP]
        # Coords are already normalized 0..1 with origin at top-left.
        # Note: input frame is the live BGR from the camera (not flipped).
        # The frontend renders the same frame, so coords align.
        sx, sy = self._smooth(float(tip.x), float(tip.y))

        handedness = ""
        if result.handedness and result.handedness[0]:
            handedness = result.handedness[0][0].category_name

        # All landmarks (for optional debug rendering)
        all_landmarks = [
            {"x": float(lm.x), "y": float(lm.y)} for lm in landmarks
        ]

        self._last_fingertip = {
            "x": sx,
            "y": sy,
            "raw_x": float(tip.x),
            "raw_y": float(tip.y),
            "handedness": handedness,
            "landmarks": all_landmarks,
            "ts": time.time(),
        }
        return self._last_fingertip

    def reset_smoothing(self) -> None:
        self._smoothed = None
        self._last_fingertip = None
