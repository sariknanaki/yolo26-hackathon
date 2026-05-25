"""
Reality Firewall — FastAPI backend with WebSocket vision stream.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from event_store import EventStore
from hand_runtime import HandRuntime
from policy_engine import PolicyEngine, pick_strongest
from receipts import build_receipt
from schemas import RestrictedZone, restricted_zone_for_enterprise
from sequence_unlock import SequenceUnlock, UNLOCK_SEQUENCE
from yolo_runtime import YoloRuntime

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent
POLICIES_DIR = ROOT / "policies"
EXPORT_DIR = ROOT / "data" / "exports"

app = FastAPI(title="Reality Firewall", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AppState:
    def __init__(self):
        self.mode = "home"
        self.enterprise_unlocked = False
        self.after_hours = False
        self.restricted_zone = RestrictedZone().model_dump()
        self.unlock = SequenceUnlock()
        self.policy = PolicyEngine(POLICIES_DIR)
        self.events = EventStore()
        self.runtime: YoloRuntime | None = None
        self.current_decision: str | None = None
        self.current_message: str | None = None

    @property
    def policy_pack(self) -> str:
        return "enterprise.json" if self.mode == "enterprise" else "home.json"

    def reset_demo(self) -> None:
        self.mode = "home"
        self.enterprise_unlocked = False
        self.after_hours = False
        self.restricted_zone = RestrictedZone().model_dump()
        self.unlock.reset()
        self.policy.reset_state()
        self.current_decision = None
        self.current_message = None

    def to_dict(self) -> dict:
        return {
            "mode": self.mode,
            "enterprise_unlocked": self.enterprise_unlocked,
            "unlock_progress": self.unlock.progress(),
            "unlock_sequence": UNLOCK_SEQUENCE,
            "unlock_buffer": self.unlock.buffer.copy(),
            "active_policy_pack": self.policy_pack,
            "current_decision": self.current_decision,
            "current_message": self.current_message,
            "after_hours": self.after_hours,
            "restricted_zone": self.restricted_zone,
            "demo_replay": self.runtime.demo_replay if self.runtime else False,
            "model_variant": self.runtime.model_variant if self.runtime else "yolo26n",
        }


state = AppState()


def _detections_for_receipt(detections: list[dict]) -> list[dict]:
    return [
        {
            "class": d["class_name"],
            "confidence": d["confidence"],
            "bbox": d["bbox"],
        }
        for d in detections
    ]


def _emit_event(
    rule_id: str,
    decision: str,
    message: str,
    detections: list[dict],
    frame_id: int,
    extra: dict | None = None,
) -> dict:
    receipt = build_receipt(
        mode=state.mode,
        model_variant=state.runtime.model_variant if state.runtime else "yolo26n",
        frame_id=frame_id,
        detections=_detections_for_receipt(detections),
        policy_pack=state.policy_pack,
        rule_id=rule_id,
        decision=decision,
        message=message,
        previous_receipt_hash=state.events.last_receipt_hash,
    )
    event = {
        "rule_id": rule_id,
        "decision": decision,
        "message": message,
        "policy_pack": state.policy_pack,
        "timestamp": receipt["timestamp"],
        "receipt_hash": receipt["receipt_hash"],
        "receipt": receipt,
    }
    if extra:
        event.update(extra)
    state.events.add(event)
    return event


def _update_current_decision(active: list[dict]) -> None:
    if not active:
        state.current_decision = None
        state.current_message = "Monitoring physical reality…"
        return
    decision, message = pick_strongest(active)
    state.current_decision = decision
    state.current_message = message or "Policy violation active."


@app.on_event("startup")
async def startup():
    replay = os.environ.get("DEMO_REPLAY")
    replay_path = Path(replay) if replay else None
    hand = HandRuntime()
    try:
        state.runtime = YoloRuntime(replay_path=replay_path, hand_runtime=hand)
    except Exception as e:
        logger.error("Runtime init: %s", e)
        state.runtime = YoloRuntime(
            replay_path=ROOT.parent / "demo" / "replay_home.json",
            hand_runtime=hand,
        )


@app.on_event("shutdown")
async def shutdown():
    if state.runtime:
        state.runtime.close()
        if state.runtime.hand:
            state.runtime.hand.close()


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "demo_replay": state.runtime.demo_replay if state.runtime else True,
        **state.to_dict(),
    }


@app.get("/api/events")
async def get_events():
    return {"events": state.events.events}


@app.get("/api/export-receipts")
async def export_receipts():
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    path = EXPORT_DIR / "receipts.jsonl"
    n = state.events.export_jsonl(path)
    return FileResponse(
        path,
        media_type="application/x-ndjson",
        filename="reality-firewall-receipts.jsonl",
        headers={"X-Event-Count": str(n)},
    )


@app.post("/api/clear-events")
async def clear_events():
    state.events.clear()
    return {"cleared": True}


class SelectDetectionIn(BaseModel):
    class_name: str
    id: str | None = None


def _apply_select_detection(class_name: str) -> dict:
    """Advance Reality Passphrase; returns JSON body for client (with ``type``)."""
    logger.info(
        "select_detection class=%r -> buffer_before=%s",
        class_name,
        state.unlock.buffer,
    )
    unlock_ev = state.unlock.confirm_selection(class_name)
    logger.info(
        "select_detection result class=%r unlock=%s buffer_after=%s progress=%d",
        class_name,
        bool(unlock_ev),
        state.unlock.buffer,
        state.unlock.progress(),
    )
    if unlock_ev:
        state.enterprise_unlocked = True
        state.mode = "enterprise"
        state.restricted_zone = restricted_zone_for_enterprise()
        state.policy.reset_state()
        pack_label = state.policy.pack_display_name("enterprise.json")
        ev = _emit_event(
            "enterprise-unlock",
            "UNLOCKED",
            unlock_ev["message"],
            [],
            state.runtime.frame_id if state.runtime else 0,
            extra={
                "sequence": unlock_ev["sequence"],
                "reason": unlock_ev["reason"],
                "event_type": "unlock",
            },
        )
        _update_current_decision([])
        return {
            "type": "unlocked",
            **unlock_ev,
            "event": ev,
            "flash_title": "ENTERPRISE MODE UNLOCKED",
            "flash_subtitle": f"Policy Pack: {pack_label}",
            **state.to_dict(),
        }
    return {"type": "selection", **state.to_dict()}


@app.post("/api/select-detection")
async def api_select_detection(body: SelectDetectionIn):
    """HTTP unlock — not blocked by YOLO inference on the WebSocket loop."""
    return _apply_select_detection(body.class_name)


async def _handle_client_message(ws: WebSocket, msg: dict) -> None:
    mtype = msg.get("type")
    payload = msg.get("payload", {})
    logger.info(
        "WS recv type=%r payload_keys=%s",
        mtype,
        list(payload.keys()) if isinstance(payload, dict) else type(payload).__name__,
    )

    if mtype == "select_detection":
        class_name = payload.get("class_name", "")
        data = _apply_select_detection(class_name)
        await ws.send_json(data)

    elif mtype == "set_restricted_zone":
        state.restricted_zone = payload
        await ws.send_json({"type": "zone_updated", **state.to_dict()})

    elif mtype == "toggle_after_hours":
        state.after_hours = not state.after_hours
        await ws.send_json({"type": "after_hours", **state.to_dict()})

    elif mtype == "reset_demo":
        state.reset_demo()
        await ws.send_json({"type": "reset", **state.to_dict()})

    elif mtype == "set_mode":
        target = payload.get("mode", "home")
        if target == "enterprise" and state.enterprise_unlocked:
            state.mode = "enterprise"
        elif target == "home":
            state.mode = "home"
        await ws.send_json({"type": "mode_changed", **state.to_dict()})

    elif mtype == "clear_events":
        state.events.clear()
        await ws.send_json({"type": "events_cleared", **state.to_dict()})

    elif mtype == "load_replay":
        name = payload.get("file", "replay_home.json")
        path = ROOT.parent / "demo" / name
        if path.exists():
            state.runtime.set_replay_file(path)
        await ws.send_json({"type": "replay_loaded", **state.to_dict()})


async def _process_frame(ws: WebSocket, frame_data: dict) -> None:
    detections = frame_data["detections"]
    frame_id = frame_data["frame_id"]

    active, triggered, resolved = state.policy.evaluate(
        state.policy_pack,
        detections,
        mode=state.mode,
        restricted_zone=state.restricted_zone,
        after_hours=state.after_hours,
        min_confidence=0.2,
    )
    _update_current_decision(active)

    new_events = []
    for pr in triggered + resolved:
        ev = _emit_event(
            pr["rule_id"],
            pr["decision"],
            pr["message"],
            detections,
            frame_id,
            extra={"event_type": pr.get("event_type", "triggered")},
        )
        new_events.append(ev)

    payload = {
        "type": "frame",
        **frame_data,
        **state.to_dict(),
        "active_violations": len(active),
        "events": state.events.events[:20],
        "new_events": new_events,
    }
    await ws.send_json(payload)


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    if not state.runtime:
        state.runtime = YoloRuntime()

    await ws.send_json({"type": "connected", **state.to_dict()})

    running = True
    msg_queue: asyncio.Queue = asyncio.Queue()

    async def reader() -> None:
        try:
            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError as e:
                    logger.warning("WS bad json: %s :: %r", e, raw[:200])
                    continue
                await msg_queue.put(msg)
        except WebSocketDisconnect:
            pass
        finally:
            await msg_queue.put(None)

    async def vision_loop() -> None:
        while running:
            while True:
                try:
                    msg = msg_queue.get_nowait()
                except asyncio.QueueEmpty:
                    break
                if msg is None:
                    return
                await _handle_client_message(ws, msg)

            try:
                frame_data = await asyncio.to_thread(state.runtime.read_frame)
                await _process_frame(ws, frame_data)
            except Exception as e:
                logger.exception("Vision loop error: %s", e)
                await ws.send_json({"type": "error", "message": str(e)})
            await asyncio.sleep(0.08)

    reader_task = asyncio.create_task(reader())
    loop_task = asyncio.create_task(vision_loop())

    try:
        await reader_task
    except WebSocketDisconnect:
        pass
    finally:
        running = False
        reader_task.cancel()
        loop_task.cancel()


if __name__ == "__main__":
    import os
    import uvicorn

    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("main:app", host=host, port=port, reload=False)
