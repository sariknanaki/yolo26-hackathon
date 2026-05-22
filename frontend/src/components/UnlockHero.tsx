import type { DwellStatus } from "../hooks/useFingertipDwell";

/** Friendly labels for passphrase steps (canonical class names in sequence). */
const STEP_LABELS: Record<string, string> = {
  cup: "cup",
  tv: "tv / monitor",
  dog: "dog",
};

function stepLabel(item: string) {
  return STEP_LABELS[item] ?? item;
}

interface Props {
  sequence: string[];
  progress: number;
  dwellStatus?: DwellStatus;
  dwellProgress?: number;
  hoveredClass?: string | null;
  handTrackingAvailable?: boolean;
  handPresent?: boolean;
}

function statusCopy(args: {
  status?: DwellStatus;
  hovered: string | null;
  expected: string | null;
  done: boolean;
  handAvailable: boolean;
  handPresent: boolean;
}) {
  const { status, hovered, expected, done, handAvailable, handPresent } = args;
  if (done) {
    return {
      label: "SEQUENCE COMPLETE",
      detail: "Unlocking enterprise policy pack…",
      tone: "confirm" as const,
    };
  }
  if (!handAvailable) {
    return {
      label: "POINTING UNAVAILABLE",
      detail: "Click each bounding box in order to unlock.",
      tone: "muted" as const,
    };
  }
  if (!handPresent) {
    return {
      label: "POINT TO SELECT",
        detail: expected
          ? `Hold your fingertip over the ${stepLabel(expected)} to authenticate.`
          : "Hold your fingertip over the next target to authenticate.",
      tone: "idle" as const,
    };
  }
  switch (status) {
    case "dwell":
      return {
        label: "AUTHENTICATING…",
        detail: `Hold on ${expected ? stepLabel(expected) : "TARGET"} to confirm.`,
        tone: "dwell" as const,
      };
    case "confirm":
      return {
        label: `${stepLabel(hovered ?? expected ?? "target").toUpperCase()} CONFIRMED`,
        detail: "Advancing sequence…",
        tone: "confirm" as const,
      };
    case "hover":
      return {
        label: "TARGET ACQUIRED",
        detail: "Hold to confirm.",
        tone: "hover" as const,
      };
    case "wrong-target":
      return {
        label: `NOT THIS ONE`,
        detail: expected
          ? `Sequence expects ${stepLabel(expected)} next.`
          : "Sequence already complete.",
        tone: "warn" as const,
      };
    default:
      return {
        label: "POINT TO SELECT",
        detail: expected
          ? `Aim at the ${stepLabel(expected)} to begin.`
          : "Aim at the next target to begin.",
        tone: "idle" as const,
      };
  }
}

export default function UnlockHero({
  sequence,
  progress,
  dwellStatus,
  dwellProgress = 0,
  hoveredClass,
  handTrackingAvailable = false,
  handPresent = false,
}: Props) {
  const pct = Math.round((progress / sequence.length) * 100);
  const expected =
    progress < sequence.length ? sequence[progress] : null;
  const done = progress >= sequence.length;
  const copy = statusCopy({
    status: dwellStatus,
    hovered: hoveredClass ?? null,
    expected,
    done,
    handAvailable: handTrackingAvailable,
    handPresent,
  });

  return (
    <div className="unlock-hero" role="region" aria-label="Reality Passphrase">
      <div className="unlock-hero-head">
        <div>
          <span className="unlock-hero-label">◇ Reality Passphrase</span>
          <span className="unlock-hero-sub">
            Point in order: cup → tv / monitor → dog
          </span>
        </div>
        <span className="unlock-hero-fraction">
          <span className="num-current">{progress}</span>
          <span style={{ opacity: 0.5 }}>/{sequence.length}</span>
        </span>
      </div>

      <div className="unlock-hero-seq">
        {sequence.map((item, i) => {
          const isDone = i < progress;
          const isCurrent = i === progress;
          const stepClass = isDone ? "done" : isCurrent ? "current" : "";
          const isDwellingHere =
            isCurrent &&
            (dwellStatus === "dwell" || dwellStatus === "confirm") &&
            hoveredClass === item;
          return (
            <span key={item} className="unlock-step-wrap">
              <span className={`unlock-step ${stepClass}`}>
                <span className="step-index">0{i + 1}</span>
                <span className="step-name">{stepLabel(item)}</span>
                <span className="step-check">
                  {isDone ? "✓" : isCurrent ? "→" : "·"}
                </span>
                {isDwellingHere && (
                  <span
                    className="step-dwell"
                    style={{ width: `${Math.round(dwellProgress * 100)}%` }}
                  />
                )}
              </span>
              {i < sequence.length - 1 && (
                <span
                  className={`unlock-arrow ${i < progress - 1 ? "passed" : ""}`}
                >
                  →
                </span>
              )}
            </span>
          );
        })}
      </div>

      <div className="unlock-bar-track">
        <div className="unlock-bar-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className={`unlock-status unlock-tone-${copy.tone}`}>
        <span className="unlock-status-label">{copy.label}</span>
        <span className="unlock-status-detail">{copy.detail}</span>
      </div>

      <p className="unlock-hint">
        {handTrackingAvailable
          ? "Hold your fingertip over each target to authenticate."
          : "Click each bounding box in order to unlock Enterprise Mode."}
      </p>
    </div>
  );
}
