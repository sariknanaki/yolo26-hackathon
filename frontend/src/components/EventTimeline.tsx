import { useEffect, useRef } from "react";
import type { PolicyEvent } from "../types";

interface Props {
  events: PolicyEvent[];
}

function formatLogTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("en-US", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso.slice(11, 19) || iso;
  }
}

const HUMAN: Record<string, string> = {
  DENY: "DENY",
  WARN: "WARN",
  APPROVAL_REQUIRED: "APPROVAL",
  ALLOW: "ALLOW",
  UNLOCKED: "UNLOCKED",
  RESOLVED: "RESOLVED",
  INFO: "INFO",
};

export default function EventTimeline({ events }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevTopHash = useRef<string | null>(null);

  useEffect(() => {
    const newest = events[0]?.receipt_hash || null;
    if (newest && newest !== prevTopHash.current && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    prevTopHash.current = newest;
  }, [events]);

  return (
    <div className="panel panel-flush event-stream">
      <div className="event-stream-head">
        <span className="section-title">Event Stream</span>
        <span className="event-stream-meta">
          <span className="live-dot" />
          {events.length} EVENT{events.length === 1 ? "" : "S"}
        </span>
      </div>
      <div className="event-list" ref={scrollRef}>
        {events.length === 0 && (
          <p className="event-empty">Waiting for policy events…</p>
        )}
        {events.map((ev, i) => (
          <div
            key={`${ev.receipt_hash}-${i}`}
            className={`event-row ${i === 0 ? "is-latest" : ""} ${
              ev.event_type === "resolved" ? "resolved" : ""
            } sev-${ev.decision}`}
          >
            <span className="event-time">{formatLogTime(ev.timestamp)}</span>
            <span className={`severity-chip ${ev.decision}`}>
              <span className="chip-dot" />
              {HUMAN[ev.decision] || ev.decision}
            </span>
            <div className="event-body">
              <span className="event-rule">{ev.rule_id}</span>
              <span className="event-message">{ev.message}</span>
              {ev.receipt_hash && (
                <span className="event-hash">
                  ↳ {ev.receipt_hash.slice(0, 12)}…{ev.receipt_hash.slice(-6)}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
