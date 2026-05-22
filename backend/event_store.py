"""In-memory event store with JSONL export."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class EventStore:
    def __init__(self, max_events: int = 200):
        self.events: list[dict[str, Any]] = []
        self.max_events = max_events
        self.last_receipt_hash: str | None = None

    def add(self, event: dict[str, Any]) -> None:
        self.events.insert(0, event)
        if len(self.events) > self.max_events:
            self.events = self.events[: self.max_events]
        rh = event.get("receipt_hash")
        if rh:
            self.last_receipt_hash = rh

    def clear(self) -> None:
        self.events.clear()
        self.last_receipt_hash = None

    def export_jsonl(self, path: Path) -> int:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8") as f:
            for ev in reversed(self.events):
                f.write(json.dumps(ev, ensure_ascii=False) + "\n")
        return len(self.events)

    def all_receipts(self) -> list[dict[str, Any]]:
        return [e.get("receipt", e) for e in self.events if e.get("receipt")]
