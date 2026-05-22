"""JSON policy pack evaluator — active-state + edge-triggered events."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

LIQUID_CLASSES = {"cup", "bottle", "wine glass", "glass", "mug", "water bottle"}
TOOL_PROXY_CLASSES = {"scissors", "knife", "cell phone", "bottle"}

CLASS_ALIASES = {
    "cellphone": "cell phone",
    "mobile phone": "cell phone",
    "phone": "cell phone",
    "wineglass": "wine glass",
    "wine bottle": "bottle",
    "glass bottle": "bottle",
    "waterbottle": "bottle",
    "coffee cup": "cup",
    "puppy": "dog",
    "cat": "dog",
}

SEVERITY_RANK = {
    "DENY": 5,
    "APPROVAL_REQUIRED": 4,
    "WARN": 3,
    "INFO": 2,
    "ALLOW": 1,
    "UNLOCKED": 6,
    "RESOLVED": 0,
}


def normalize_class(name: str) -> str:
    n = name.strip().lower()
    return CLASS_ALIASES.get(n, n)


def detection_classes(detections: list[dict], min_confidence: float = 0.0) -> set[str]:
    return {
        normalize_class(d["class_name"])
        for d in detections
        if d.get("confidence", 0) >= min_confidence
    }


def severity_rank(decision: str) -> int:
    return SEVERITY_RANK.get(decision, 0)


def pick_strongest(violations: list[dict]) -> tuple[str | None, str | None]:
    if not violations:
        return None, None
    best = max(violations, key=lambda v: severity_rank(v.get("decision", "INFO")))
    return best.get("decision"), best.get("message")


def _bbox_center(bbox: list[float]) -> tuple[float, float]:
    x, y, w, h = bbox
    return x + w / 2, y + h / 2


def bboxes_near(
    bbox_a: list[float],
    bbox_b: list[float],
    max_center_dist: float = 0.55,
) -> bool:
    ax, ay = _bbox_center(bbox_a)
    bx, by = _bbox_center(bbox_b)
    dist = ((ax - bx) ** 2 + (ay - by) ** 2) ** 0.5
    return dist <= max_center_dist


def _liquid_near_laptop(
    detections: list[dict],
    min_confidence: float,
    require_near: bool,
    max_dist: float,
) -> bool:
    liquids = [
        d
        for d in detections
        if d.get("confidence", 0) >= min_confidence
        and normalize_class(d["class_name"]) in LIQUID_CLASSES
    ]
    laptops = [
        d
        for d in detections
        if d.get("confidence", 0) >= min_confidence
        and normalize_class(d["class_name"]) == "laptop"
    ]
    if not liquids or not laptops:
        return False
    if not require_near:
        return True
    return any(
        bboxes_near(liq["bbox"], lap["bbox"], max_dist) for liq in liquids for lap in laptops
    )


def bbox_overlap(det_bbox: list[float], zone: dict[str, float]) -> bool:
    dx, dy, dw, dh = det_bbox
    zx, zy, zw, zh = zone["x"], zone["y"], zone["w"], zone["h"]
    d_x2, d_y2 = dx + dw, dy + dh
    z_x2, z_y2 = zx + zw, zy + zh
    ix1 = max(dx, zx)
    iy1 = max(dy, zy)
    ix2 = min(d_x2, z_x2)
    iy2 = min(d_y2, z_y2)
    if ix2 <= ix1 or iy2 <= iy1:
        return False
    return True


class PolicyEngine:
    def __init__(self, policies_dir: Path):
        self.policies_dir = policies_dir
        self._packs: dict[str, dict] = {}
        self._last_seen: dict[str, float] = {}
        self._dog_seen = False
        self._dog_left_fired = False
        self._laptop_ever_seen = False
        self._active_rules: set[str] = set()
        self._active_meta: dict[str, dict] = {}
        self._last_activation: dict[str, float] = {}
        self._active_since: dict[str, float] = {}
        # Stability debounce: avoid flickering detections spamming events
        self._cond_true_since: dict[str, float] = {}
        self._cond_false_since: dict[str, float] = {}

    def load_pack(self, name: str) -> dict:
        if name not in self._packs:
            path = self.policies_dir / name
            with path.open(encoding="utf-8") as f:
                self._packs[name] = json.load(f)
        return self._packs[name]

    def pack_display_name(self, pack_name: str) -> str:
        pack = self.load_pack(pack_name)
        return pack.get("display_name") or pack.get("name", pack_name)

    def reset_state(self) -> None:
        self._last_seen.clear()
        self._dog_seen = False
        self._dog_left_fired = False
        self._laptop_ever_seen = False
        self._active_rules.clear()
        self._active_meta.clear()
        self._last_activation.clear()
        self._active_since.clear()
        self._cond_true_since.clear()
        self._cond_false_since.clear()

    def _update_last_seen(self, classes: set[str]) -> None:
        now = time.time()
        for c in classes:
            self._last_seen[c] = now
        if "laptop" in classes:
            self._laptop_ever_seen = True

    def _rule_triggered(
        self,
        rule: dict,
        *,
        classes: set[str],
        detections: list[dict],
        dets_filtered: list[dict],
        restricted_zone: dict[str, float],
        after_hours: bool,
        min_confidence: float,
        now: float,
    ) -> bool:
        cond = rule.get("condition", {})
        ctype = cond.get("type")
        rule_id = rule["id"]

        if ctype == "all_detected":
            want = set(cond.get("classes", []))
            alts = cond.get("alternatives", {})
            groups = cond.get("groups")
            if groups:
                return all(any(g in classes for g in group) for group in groups)
            for w in want:
                al = [w] + alts.get(w, [])
                if not any(normalize_class(a) in classes for a in al):
                    return False
            return bool(want)

        if ctype == "any_detected":
            want = cond.get("classes", [])
            return any(normalize_class(w) in classes for w in want)

        if ctype == "none_detected":
            want = cond.get("classes", [])
            return not any(normalize_class(w) in classes for w in want)

        if ctype == "disappeared_for_seconds":
            if rule_id == "laptop-missing" and not self._laptop_ever_seen:
                return False
            want = cond.get("classes", ["laptop"])
            sec = cond.get("seconds", 5)
            for w in want:
                wn = normalize_class(w)
                last = self._last_seen.get(wn, 0)
                if last > 0 and now - last >= sec and wn not in classes:
                    return True
            return False

        if ctype == "liquid_near_laptop":
            return _liquid_near_laptop(
                detections,
                min_confidence,
                require_near=cond.get("require_near", True),
                max_dist=cond.get("max_center_distance", 0.55),
            )

        if ctype == "overlap_zone":
            zone_classes = set(cond.get("classes", []))
            for d in dets_filtered:
                cn = normalize_class(d["class_name"])
                if cn in zone_classes and bbox_overlap(d["bbox"], restricted_zone):
                    return True
            return False

        if ctype == "ppe_style_proxy":
            has_person = "person" in classes
            has_tool = bool(classes & TOOL_PROXY_CLASSES)
            in_zone = any(
                normalize_class(d["class_name"]) in TOOL_PROXY_CLASSES
                and bbox_overlap(d["bbox"], restricted_zone)
                for d in dets_filtered
            )
            return has_person and (has_tool or in_zone)

        if ctype == "inventory_mismatch":
            expected = cond.get("expected", ["laptop"])
            sec = cond.get("seconds", 5)
            for w in expected:
                wn = normalize_class(w)
                last = self._last_seen.get(wn, 0)
                if wn not in classes and last > 0 and now - last >= sec:
                    return True
            return False

        if ctype == "after_hours_person":
            return after_hours and "person" in classes

        if ctype == "dog_morale":
            if "dog" in classes:
                self._dog_seen = True
                self._dog_left_fired = False
                return cond.get("on_present", True)
            if self._dog_seen and not self._dog_left_fired:
                self._dog_left_fired = True
                return cond.get("on_absent", True)
            return False

        return False

    def _is_stable_active(self, rule_id: str, raw_true: bool, stable_sec: float, clear_sec: float) -> bool:
        """Hysteresis: condition must hold stable_sec before on; clear_sec before off."""
        now = time.time()
        if raw_true:
            self._cond_false_since.pop(rule_id, None)
            if rule_id not in self._cond_true_since:
                self._cond_true_since[rule_id] = now
            return (now - self._cond_true_since[rule_id]) >= stable_sec

        # Raw false — grace period if we were recently true
        if rule_id in self._cond_true_since:
            if rule_id not in self._cond_false_since:
                self._cond_false_since[rule_id] = now
            if (now - self._cond_false_since[rule_id]) < clear_sec:
                return True
            self._cond_true_since.pop(rule_id, None)
            self._cond_false_since.pop(rule_id, None)
        return False

    def evaluate_active(
        self,
        pack_name: str,
        detections: list[dict],
        *,
        mode: str,
        restricted_zone: dict[str, float],
        after_hours: bool,
        min_confidence: float = 0.25,
    ) -> list[dict[str, Any]]:
        """Return rules whose conditions are stably true (debounced)."""
        pack = self.load_pack(pack_name)
        classes = detection_classes(detections, min_confidence)
        self._update_last_seen(classes)
        now = time.time()
        dets_filtered = [d for d in detections if d.get("confidence", 0) >= min_confidence]
        active: list[dict[str, Any]] = []

        for rule in pack.get("rules", []):
            if rule.get("mode") and rule["mode"] != mode:
                continue
            rule_id = rule["id"]
            raw = self._rule_triggered(
                rule,
                classes=classes,
                detections=detections,
                dets_filtered=dets_filtered,
                restricted_zone=restricted_zone,
                after_hours=after_hours,
                min_confidence=min_confidence,
                now=now,
            )
            stable_sec = rule.get("stable_seconds", 1.0)
            clear_sec = rule.get("clear_seconds", 1.0)
            if not self._is_stable_active(rule_id, raw, stable_sec, clear_sec):
                continue
            active.append(
                {
                    "rule_id": rule_id,
                    "decision": rule.get("decision", "WARN"),
                    "message": rule.get("message", ""),
                    "policy_pack": pack_name,
                    "cooldown_seconds": rule.get("cooldown_seconds", 6),
                    "emit_resolved": rule.get("emit_resolved", True),
                    "min_active_seconds": rule.get("min_active_seconds", 1.0),
                }
            )
        return active

    def process_transitions(
        self, active: list[dict[str, Any]]
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Edge-triggered: inactive→active fires once; active→resolved optional."""
        now = time.time()
        active_by_id = {a["rule_id"]: a for a in active}
        triggered: list[dict[str, Any]] = []
        resolved: list[dict[str, Any]] = []

        for rid, rule in active_by_id.items():
            if rid in self._active_rules:
                self._active_meta[rid] = rule
                continue
            cooldown = rule.get("cooldown_seconds", 6)
            last = self._last_activation.get(rid, 0.0)
            if now - last < cooldown:
                self._active_rules.add(rid)
                self._active_meta[rid] = rule
                self._active_since.setdefault(rid, now)
                continue
            self._active_rules.add(rid)
            self._active_meta[rid] = rule
            self._active_since[rid] = now
            self._last_activation[rid] = now
            triggered.append({**rule, "event_type": "triggered"})

        for rid in list(self._active_rules):
            if rid in active_by_id:
                continue
            meta = self._active_meta.pop(rid, {})
            self._active_rules.discard(rid)
            since = self._active_since.pop(rid, now)
            min_active = meta.get("min_active_seconds", 1.0)
            if not meta.get("emit_resolved", True):
                continue
            if (now - since) < min_active:
                continue
            resolved.append(
                    {
                        "rule_id": rid,
                        "decision": "RESOLVED",
                        "message": f"Cleared: {meta.get('message', rid)}",
                        "policy_pack": meta.get("policy_pack", ""),
                        "event_type": "resolved",
                        "prior_decision": meta.get("decision"),
                    }
                )

        return triggered, resolved

    def evaluate(
        self,
        pack_name: str,
        detections: list[dict],
        *,
        mode: str,
        restricted_zone: dict[str, float],
        after_hours: bool,
        min_confidence: float = 0.25,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
        """Returns (active, triggered_events, resolved_events)."""
        active = self.evaluate_active(
            pack_name,
            detections,
            mode=mode,
            restricted_zone=restricted_zone,
            after_hours=after_hours,
            min_confidence=min_confidence,
        )
        triggered, resolved = self.process_transitions(active)
        return active, triggered, resolved
