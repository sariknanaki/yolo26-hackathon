import type { Detection, Fingertip, RestrictedZone } from "../types";
import type { DwellState } from "../hooks/useFingertipDwell";

interface Props {
  detections: Detection[];
  restrictedZone?: RestrictedZone;
  showZone: boolean;
  zoneViolated?: boolean;
  selectedIds?: Set<string>;
  onSelect: (det: Detection) => void;
  unlockSequence: string[];
  unlockProgress: number;
  fingertip?: Fingertip | null;
  dwell?: DwellState;
  /** When true, render fingertip reticle/dwell ring */
  pointingEnabled?: boolean;
}

const STROKE_BASE = 0.0035;
const STROKE_HOT = 0.005;

const PALETTE = {
  base: "#88a7bb",
  unlock: "#45d6ff",
  unlockNext: "#00ffa8",
  done: "#00ffa8",
  reticle: "#00ffa8",
  reticleSoft: "rgba(0,255,168,0.4)",
};

function PolarRingArc({
  cx,
  cy,
  r,
  progress,
  stroke,
  width,
}: {
  cx: number;
  cy: number;
  r: number;
  progress: number;
  stroke: string;
  width: number;
}) {
  // Render a circle stroke-dashed to show fractional progress.
  const c = 2 * Math.PI * r;
  const dash = `${c * progress} ${c}`;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={r}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={dash}
      transform={`rotate(-90 ${cx} ${cy})`}
    />
  );
}

export default function DetectionOverlay({
  detections,
  restrictedZone,
  showZone,
  zoneViolated = false,
  selectedIds,
  onSelect,
  unlockSequence,
  unlockProgress,
  fingertip,
  dwell,
  pointingEnabled = false,
}: Props) {
  const nextUnlockClass = unlockSequence[unlockProgress];

  return (
    <svg
      className="detection-overlay"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
    >
      <defs>
        <pattern
          id="restricted-hatch"
          width="0.025"
          height="0.025"
          patternTransform="rotate(45)"
          patternUnits="userSpaceOnUse"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="0.025"
            stroke="#ff5f6d"
            strokeWidth="0.006"
            strokeOpacity="0.45"
          />
        </pattern>
        <radialGradient id="reticle-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor={PALETTE.reticle} stopOpacity="0.55" />
          <stop offset="60%" stopColor={PALETTE.reticle} stopOpacity="0.12" />
          <stop offset="100%" stopColor={PALETTE.reticle} stopOpacity="0" />
        </radialGradient>
      </defs>

      {showZone && restrictedZone && (
        <g className={`restricted-zone ${zoneViolated ? "violated" : ""}`}>
          <rect
            x={restrictedZone.x}
            y={restrictedZone.y}
            width={restrictedZone.w}
            height={restrictedZone.h}
            fill="url(#restricted-hatch)"
          />
          <rect
            x={restrictedZone.x}
            y={restrictedZone.y}
            width={restrictedZone.w}
            height={restrictedZone.h}
            fill="rgba(255,95,109,0.06)"
            stroke="#ff5f6d"
            strokeWidth={zoneViolated ? STROKE_HOT : STROKE_BASE}
            strokeDasharray="0.018 0.012"
            style={{ transition: "stroke-width 200ms" }}
          />
          {(() => {
            const len = 0.025;
            const sw = 0.005;
            const x = restrictedZone.x;
            const y = restrictedZone.y;
            const w = restrictedZone.w;
            const h = restrictedZone.h;
            const corners = [
              [x, y, x + len, y, x, y + len],
              [x + w, y, x + w - len, y, x + w, y + len],
              [x, y + h, x + len, y + h, x, y + h - len],
              [x + w, y + h, x + w - len, y + h, x + w, y + h - len],
            ];
            return corners.map((c, idx) => (
              <g key={idx} stroke="#ff5f6d" strokeWidth={sw} fill="none">
                <line x1={c[0]} y1={c[1]} x2={c[2]} y2={c[3]} />
                <line x1={c[0]} y1={c[1]} x2={c[4]} y2={c[5]} />
              </g>
            ));
          })()}
          <text
            x={restrictedZone.x + 0.008}
            y={restrictedZone.y + 0.025}
            fill="#ff5f6d"
            fontSize={0.022}
            fontFamily="JetBrains Mono, monospace"
            fontWeight={700}
            letterSpacing={0.002}
          >
            ⛔ RESTRICTED ZONE
          </text>
        </g>
      )}

      {detections.map((d) => {
        const [x, y, w, h] = d.bbox;
        const inSequence = unlockSequence.includes(d.class_name);
        const isNextUnlock = inSequence && d.class_name === nextUnlockClass;
        const isSelected = selectedIds?.has(d.id);
        const isDwellTarget = dwell?.targetId === d.id && dwell?.status === "dwell";
        const isConfirmFlash =
          dwell?.targetId === d.id && dwell?.status === "confirm";

        let stroke = PALETTE.base;
        let strokeWidth = STROKE_BASE;
        let labelColor = "#d9f3ff";
        if (inSequence) {
          stroke = PALETTE.unlock;
          labelColor = PALETTE.unlock;
        }
        if (isNextUnlock) {
          stroke = PALETTE.unlockNext;
          labelColor = PALETTE.unlockNext;
          strokeWidth = STROKE_HOT;
        }
        if (isDwellTarget || isConfirmFlash) {
          strokeWidth = STROKE_HOT * 1.3;
        }

        const fillBoost = isDwellTarget
          ? "rgba(0,255,168,0.10)"
          : isConfirmFlash
          ? "rgba(0,255,168,0.28)"
          : "rgba(69,214,255,0.04)";

        return (
          <g
            key={d.id}
            className={`${isNextUnlock ? "det-pulse" : ""} ${
              isConfirmFlash ? "det-confirm" : ""
            }`}
          >
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={fillBoost}
              style={{ pointerEvents: "auto", cursor: "pointer" }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(d);
              }}
            />
            {(() => {
              const blen = Math.min(w, h) * 0.24;
              return (
                <g stroke={stroke} strokeWidth={strokeWidth} fill="none">
                  <line x1={x} y1={y} x2={x + blen} y2={y} />
                  <line x1={x} y1={y} x2={x} y2={y + blen} />
                  <line x1={x + w} y1={y} x2={x + w - blen} y2={y} />
                  <line x1={x + w} y1={y} x2={x + w} y2={y + blen} />
                  <line x1={x} y1={y + h} x2={x + blen} y2={y + h} />
                  <line x1={x} y1={y + h} x2={x} y2={y + h - blen} />
                  <line x1={x + w} y1={y + h} x2={x + w - blen} y2={y + h} />
                  <line x1={x + w} y1={y + h} x2={x + w} y2={y + h - blen} />
                </g>
              );
            })()}
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill="none"
              stroke={stroke}
              strokeWidth={STROKE_BASE * 0.4}
              strokeOpacity={0.4}
              style={{ pointerEvents: "none" }}
            />
            {/* Dwell progress bar inside the box (top edge) */}
            {isDwellTarget && (
              <g style={{ pointerEvents: "none" }}>
                <rect
                  x={x}
                  y={y - 0.006}
                  width={w * dwell!.progress}
                  height={0.006}
                  fill={PALETTE.reticle}
                  opacity={0.85}
                />
              </g>
            )}
            <g style={{ pointerEvents: "none" }}>
              <rect
                x={x}
                y={Math.max(0, y - 0.034)}
                width={Math.min(0.32, 0.012 * (d.class_name.length + 6))}
                height={0.028}
                fill="rgba(6,16,26,0.85)"
                stroke={stroke}
                strokeWidth={0.0015}
                rx={0.004}
              />
              <text
                x={x + 0.006}
                y={Math.max(0.018, y - 0.012)}
                fill={labelColor}
                fontSize={0.018}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
                letterSpacing="0.001"
              >
                {d.class_name.toUpperCase()} · {(d.confidence * 100).toFixed(0)}%
              </text>
            </g>
            {isSelected && (
              <rect
                x={x - 0.005}
                y={y - 0.005}
                width={w + 0.01}
                height={h + 0.01}
                fill="none"
                stroke={PALETTE.done}
                strokeWidth={0.003}
                strokeOpacity={0.7}
              />
            )}
          </g>
        );
      })}

      {/* Fingertip reticle (rendered on top of detections) */}
      {pointingEnabled && fingertip && (
        <g style={{ pointerEvents: "none" }} className="fingertip-reticle">
          <circle
            cx={fingertip.x}
            cy={fingertip.y}
            r={0.07}
            fill="url(#reticle-glow)"
          />
          <circle
            cx={fingertip.x}
            cy={fingertip.y}
            r={0.022}
            fill="none"
            stroke={PALETTE.reticleSoft}
            strokeWidth={0.0025}
          />
          {dwell && (dwell.status === "dwell" || dwell.status === "confirm") && (
            <PolarRingArc
              cx={fingertip.x}
              cy={fingertip.y}
              r={0.03}
              progress={dwell.status === "confirm" ? 1 : dwell.progress}
              stroke={PALETTE.reticle}
              width={0.005}
            />
          )}
          <circle
            cx={fingertip.x}
            cy={fingertip.y}
            r={0.006}
            fill={PALETTE.reticle}
          />
        </g>
      )}
    </svg>
  );
}
