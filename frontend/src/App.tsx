import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ActiveDecision from "./components/ActiveDecision";
import CameraView from "./components/CameraView";
import EnterpriseUnlockFlash from "./components/EnterpriseUnlockFlash";
import EventTimeline from "./components/EventTimeline";
import ModeBadge from "./components/ModeBadge";
import PolicyPanel from "./components/PolicyPanel";
import ReceiptPanel from "./components/ReceiptPanel";
import { normalizeUnlockClass } from "./hooks/useFingertipDwell";
import type { AppState, Detection, Fingertip, PolicyEvent } from "./types";

const WS_URL = import.meta.env.VITE_WS_URL || "ws://127.0.0.1:8000/ws";
const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

type ConnStatus = "connecting" | "connected" | "error" | "closed";

const DEFAULT_STATE: AppState = {
  mode: "home",
  enterprise_unlocked: false,
  unlock_progress: 0,
  unlock_sequence: ["cup", "tv", "dog"],
  unlock_buffer: [],
  active_policy_pack: "home.json",
  current_decision: null,
  current_message: null,
  after_hours: false,
  restricted_zone: { x: 0.55, y: 0.15, w: 0.35, h: 0.55 },
  demo_replay: false,
  model_variant: "yolo26n",
  detections: [],
  events: [],
};

interface ExtendedAppState extends AppState {
  active_violations?: number;
  current_rule_id?: string | null;
  fingertip?: Fingertip | null;
  hand_tracking_available?: boolean;
}

export default function App() {
  const [state, setState] = useState<ExtendedAppState>(DEFAULT_STATE);
  const [events, setEvents] = useState<PolicyEvent[]>([]);
  const [flashUnlock, setFlashUnlock] = useState(false);
  const [flashTitle, setFlashTitle] = useState("ENTERPRISE MODE UNLOCKED");
  const [flashSubtitle, setFlashSubtitle] = useState("Policy Profile: Warehouse Safety");
  const [connStatus, setConnStatus] = useState<ConnStatus>("connecting");
  const [connError, setConnError] = useState<string | null>(null);
  const [presentation, setPresentation] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(
    (type: string, payload: Record<string, unknown> = {}): boolean => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type, payload }));
        return true;
      }
      console.warn(
        "[ws] dropped",
        type,
        "readyState=",
        ws?.readyState ?? "null"
      );
      setConnError(
        "Lost connection — message dropped. Reconnecting…"
      );
      return false;
    },
    []
  );

  const mergeNewEvents = (incoming: PolicyEvent[]) => {
    setEvents((prev) => {
      const seen = new Set(prev.map((e) => e.receipt_hash));
      const added = incoming.filter((e) => !seen.has(e.receipt_hash));
      return [...added, ...prev].slice(0, 200);
    });
  };

  const applyUnlockPayload = useCallback(
    (data: Record<string, unknown>) => {
      if (data.type === "unlocked") {
        setFlashTitle(
          (data.flash_title as string) || "ENTERPRISE MODE UNLOCKED"
        );
        setFlashSubtitle(
          (data.flash_subtitle as string) || "Policy Profile: Warehouse Safety"
        );
        setFlashUnlock(true);
        setTimeout(() => setFlashUnlock(false), 4200);
        setState((prev) => ({ ...prev, ...data }));
        if (data.event) {
          mergeNewEvents([data.event as PolicyEvent]);
        }
        return;
      }
      if (data.type === "selection") {
        setState((prev) => {
          const serverProgress =
            typeof data.unlock_progress === "number"
              ? data.unlock_progress
              : prev.unlock_progress;
          const progress = Math.max(prev.unlock_progress, serverProgress);
          const trustServer = serverProgress >= prev.unlock_progress;
          return {
            ...prev,
            unlock_progress: progress,
            unlock_buffer: trustServer
              ? ((data.unlock_buffer as string[]) ?? prev.unlock_buffer)
              : prev.unlock_buffer,
            unlock_sequence:
              (data.unlock_sequence as string[]) ?? prev.unlock_sequence,
            enterprise_unlocked:
              (data.enterprise_unlocked as boolean) ?? prev.enterprise_unlocked,
            mode: (data.mode as string) ?? prev.mode,
          };
        });
      }
    },
    []
  );

  const advanceUnlockOptimistic = useCallback((canonical: string) => {
    setState((prev) => {
      if (prev.enterprise_unlocked || prev.mode !== "home") return prev;
      const expected = prev.unlock_sequence[prev.unlock_progress];
      if (!expected || canonical !== expected) return prev;
      return {
        ...prev,
        unlock_progress: prev.unlock_progress + 1,
        unlock_buffer: [...prev.unlock_buffer, expected],
      };
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setConnStatus("connecting");
      setConnError(null);
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnStatus("connected");
        setConnError(null);
      };

      ws.onerror = () => {
        setConnStatus("error");
        setConnError(
          "Cannot reach backend at ws://127.0.0.1:8000 — start it with ./scripts/run_backend.sh"
        );
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (cancelled) return;
        setConnStatus("closed");
        setConnError("Backend disconnected. Reconnecting…");
        reconnectRef.current = setTimeout(connect, 1200);
      };

      ws.onmessage = (ev) => {
        const data = JSON.parse(ev.data);
        if (data.type === "connected" || data.type === "frame") {
          setConnStatus("connected");
        }

        if (data.type === "frame") {
          // Vision frames must not overwrite unlock sequence state (high rate + ordering).
          setState((prev) => ({
            ...prev,
            detections: data.detections || [],
            image_b64: data.image_b64 ?? prev.image_b64,
            frame_id: data.frame_id ?? prev.frame_id,
            demo_replay: data.demo_replay ?? prev.demo_replay,
            model_variant: data.model_variant ?? prev.model_variant,
            fingertip: data.fingertip ?? prev.fingertip,
            hand_tracking_available:
              data.hand_tracking_available ?? prev.hand_tracking_available,
            active_violations: data.active_violations ?? prev.active_violations,
            current_decision: data.current_decision ?? prev.current_decision,
            current_message: data.current_message ?? prev.current_message,
            active_policy_pack: data.active_policy_pack ?? prev.active_policy_pack,
          }));
          if (data.new_events?.length) {
            mergeNewEvents(data.new_events as PolicyEvent[]);
          }
        } else if (data.type === "selection" || data.type === "unlocked") {
          applyUnlockPayload(data);
        } else if (data.type === "connected") {
          setState((prev) => ({
            ...prev,
            unlock_sequence:
              data.unlock_sequence ?? prev.unlock_sequence,
            demo_replay: data.demo_replay ?? prev.demo_replay,
            model_variant: data.model_variant ?? prev.model_variant,
            hand_tracking_available:
              data.hand_tracking_available ?? prev.hand_tracking_available,
          }));
        } else if (data.type === "reset") {
          setState((prev) => ({ ...prev, ...data }));
        } else {
          setState((prev) => ({ ...prev, ...data }));
          if (data.new_events?.length) {
            mergeNewEvents(data.new_events as PolicyEvent[]);
          }
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      wsRef.current?.close();
    };
  }, []);

  const onSelectDetection = (d: Detection): boolean => {
    const canonical = normalizeUnlockClass(d.class_name);
    advanceUnlockOptimistic(canonical);

    void fetch(`${API_URL}/api/select-detection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ class_name: canonical, id: d.id }),
    })
      .then(async (res) => {
        if (!res.ok) {
          console.warn("[unlock] HTTP failed", res.status);
          return;
        }
        const data = (await res.json()) as Record<string, unknown>;
        console.log("[unlock] HTTP ok", data.type, data.unlock_progress);
        applyUnlockPayload(data);
      })
      .catch((err) => console.warn("[unlock] HTTP error", err));

    send("select_detection", { class_name: canonical, id: d.id });
    return true;
  };

  const togglePresentation = () => setPresentation((v) => !v);

  // Receipt chain references (events stored newest-first)
  const latestHash = events[0]?.receipt_hash ?? null;
  const previousHash = events[1]?.receipt_hash ?? null;
  const chainHashes = useMemo(
    () =>
      [...events]
        .reverse()
        .map((e) => e.receipt_hash)
        .filter(Boolean),
    [events]
  );

  // Active rule id for decision card (best-effort: pull rule_id from latest non-resolved)
  const lastTriggered = useMemo(
    () => events.find((e) => e.event_type !== "resolved") || null,
    [events]
  );
  const ruleIdForDecision =
    state.current_decision && lastTriggered ? lastTriggered.rule_id : null;

  return (
    <div className={`app ${presentation ? "presentation" : ""}`}>
      <EnterpriseUnlockFlash
        show={flashUnlock}
        title={flashTitle}
        subtitle={flashSubtitle}
      />

      <header className="header">
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            ▣
          </div>
          <div className="brand-text">
            <h1>Reality Firewall</h1>
            <p className="tagline">
              On-device vision for physical-world policy enforcement.
            </p>
          </div>
        </div>

        <div className="header-status">
          <div className="status-pills">
            {state.demo_replay ? (
              <span className="pill pill-replay">
                <span className="pill-dot" />
                REPLAY
              </span>
            ) : (
              <span className="pill pill-live">
                <span className="pill-dot" />
                LIVE
              </span>
            )}
            <span className="pill pill-local">
              <span className="pill-dot" />
              LOCAL
            </span>
            <span className="pill pill-nocloud">NO CLOUD</span>
            <span className="pill pill-model">YOLO26 · {state.model_variant}</span>
          </div>
          <ModeBadge
            mode={state.mode}
            enterpriseUnlocked={state.enterprise_unlocked}
          />
        </div>
      </header>

      <div className="layout">
        <div className="main-col">
          <CameraView
            imageB64={state.image_b64}
            detections={state.detections || []}
            connStatus={connStatus}
            connError={connError}
            demoReplay={state.demo_replay}
            mode={state.mode}
            enterpriseUnlocked={state.enterprise_unlocked}
            restrictedZone={state.restricted_zone}
            zoneViolated={(state.active_violations || 0) > 0 && state.mode === "enterprise"}
            unlockSequence={state.unlock_sequence}
            unlockProgress={state.unlock_progress}
            modelVariant={state.model_variant}
            fingertip={state.fingertip ?? null}
            handTrackingAvailable={!!state.hand_tracking_available}
            connected={connStatus === "connected"}
            presentation={presentation}
            onSelectDetection={onSelectDetection}
          />

          <div className="controls">
            <span className="controls-label">Demo Controls</span>
            <div className="controls-group">
              <button
                type="button"
                className="primary"
                onClick={() => send("reset_demo")}
              >
                Reset Demo
              </button>
              <button
                type="button"
                onClick={() => send("set_mode", { mode: "home" })}
              >
                Home Mode
              </button>
              <button
                type="button"
                disabled={!state.enterprise_unlocked}
                onClick={() => send("set_mode", { mode: "enterprise" })}
                className={state.enterprise_unlocked ? "success" : ""}
              >
                {state.enterprise_unlocked
                  ? "Enterprise Mode"
                  : "Enterprise (locked)"}
              </button>
              <button
                type="button"
                onClick={togglePresentation}
                className={presentation ? "success" : ""}
              >
                Presentation: {presentation ? "ON" : "OFF"}
              </button>
            </div>

            <div className="controls-group controls-secondary">
              <button
                type="button"
                className="subtle"
                onClick={() => send("toggle_after_hours")}
              >
                After Hours · {state.after_hours ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                className="subtle"
                onClick={() => send("clear_events")}
              >
                Clear Events
              </button>
              <button
                type="button"
                className="subtle"
                onClick={() =>
                  window.open("/api/export-receipts", "_blank")
                }
              >
                Export Receipts
              </button>
              <button
                type="button"
                className="subtle"
                onClick={() =>
                  send("load_replay", { file: "replay_home.json" })
                }
              >
                Replay: Home Scenario
              </button>
              <button
                type="button"
                className="subtle"
                onClick={() =>
                  send("load_replay", { file: "replay_enterprise.json" })
                }
              >
                Replay: Enterprise Scenario
              </button>
            </div>
          </div>
        </div>

        <div className="sidebar">
          <ActiveDecision
            decision={state.current_decision}
            message={state.current_message}
            ruleId={ruleIdForDecision}
            policyPack={state.active_policy_pack}
            activeViolations={state.active_violations || 0}
          />

          <EventTimeline events={events} />

          <PolicyPanel
            policyPack={state.active_policy_pack}
            modelVariant={state.model_variant}
            mode={state.mode}
            activeViolations={state.active_violations || 0}
            totalEvents={events.length}
            demoReplay={state.demo_replay}
          />

          <ReceiptPanel
            latestHash={latestHash}
            previousHash={previousHash}
            totalReceipts={events.length}
            chainHashes={chainHashes}
          />
        </div>
      </div>
    </div>
  );
}
