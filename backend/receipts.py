"""Canonical JSON receipt generation with SHA-256 chaining."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any


RECEIPT_VERSION = "reality-firewall-v0.1"


def canonical_json(obj: dict[str, Any]) -> str:
    """Deterministic JSON: sorted keys, no extra whitespace."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_receipt_hash(receipt_body: dict[str, Any]) -> str:
    body = {k: v for k, v in receipt_body.items() if k != "receipt_hash"}
    return hashlib.sha256(canonical_json(body).encode("utf-8")).hexdigest()


def build_receipt(
    *,
    mode: str,
    model_variant: str,
    frame_id: int,
    detections: list[dict[str, Any]],
    policy_pack: str,
    rule_id: str,
    decision: str,
    message: str,
    previous_receipt_hash: str | None = None,
) -> dict[str, Any]:
    receipt: dict[str, Any] = {
        "receipt_version": RECEIPT_VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "mode": mode,
        "model": "YOLO26 MLX",
        "model_variant": model_variant,
        "frame_id": frame_id,
        "detections": detections,
        "policy_pack": policy_pack,
        "rule_id": rule_id,
        "decision": decision,
        "message": message,
        "local_only": True,
        "cloud_used": False,
    }
    if previous_receipt_hash:
        receipt["previous_receipt_hash"] = previous_receipt_hash
    receipt["receipt_hash"] = compute_receipt_hash(receipt)
    return receipt
