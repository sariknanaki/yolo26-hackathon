"""Pydantic schemas for Reality Firewall API."""

from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class AppMode(str, Enum):
    HOME = "home"
    ENTERPRISE = "enterprise"


class Decision(str, Enum):
    ALLOW = "ALLOW"
    WARN = "WARN"
    DENY = "DENY"
    APPROVAL_REQUIRED = "APPROVAL_REQUIRED"
    UNLOCKED = "UNLOCKED"
    RECEIPT_GENERATED = "RECEIPT_GENERATED"


class BBox(BaseModel):
    x: float
    y: float
    w: float
    h: float


class Detection(BaseModel):
    id: str
    class_name: str
    confidence: float
    bbox: list[float]  # [x, y, w, h] normalized 0-1


class RestrictedZone(BaseModel):
    x: float = 0.55
    y: float = 0.15
    w: float = 0.35
    h: float = 0.55


# Shift restricted zone down ~100px on a 480px-tall reference frame when Enterprise unlocks.
RESTRICTED_ZONE_ENTERPRISE_Y_SHIFT = 100 / 480


def restricted_zone_for_enterprise(base: RestrictedZone | None = None) -> dict[str, float]:
    z = (base or RestrictedZone()).model_dump()
    z["y"] = min(z["y"] + RESTRICTED_ZONE_ENTERPRISE_Y_SHIFT, 1.0 - z["h"])
    return z


class PolicyEvent(BaseModel):
    rule_id: str
    decision: str
    message: str
    policy_pack: str
    timestamp: str
    receipt_hash: str
    receipt: dict[str, Any] = Field(default_factory=dict)


class ClientMessage(BaseModel):
    type: str
    payload: dict[str, Any] = Field(default_factory=dict)


class ServerState(BaseModel):
    mode: str = "home"
    enterprise_unlocked: bool = False
    unlock_progress: int = 0
    unlock_sequence: list[str] = Field(
        default_factory=lambda: ["cup", "tv", "dog"]
    )
    unlock_buffer: list[str] = Field(default_factory=list)
    active_policy_pack: str = "home.json"
    current_decision: str | None = None
    current_message: str | None = None
    after_hours: bool = False
    restricted_zone: RestrictedZone = Field(default_factory=RestrictedZone)
    demo_replay: bool = False
    model_variant: str = "yolo26n"
    frame_id: int = 0
