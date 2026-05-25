import { useEffect, useRef, useState } from "react";
import type { Detection, Fingertip } from "../types";

export const DWELL_MS_DEFAULT = 600;
/** Forgiving window when YOLO drops the expected class for a frame (~12fps). */
export const DETECTION_GRACE_MS = 700;
/** Fire before 100% so a single missed frame at the end does not block confirm. */
export const CONFIRM_PROGRESS = 0.88;
const PENDING_ACK_MS = 1500;

export const UNLOCK_ALIASES: Record<string, string> = {
  mug: "cup",
  "coffee cup": "cup",
  "wine glass": "cup",
  monitor: "tv",
  tvmonitor: "tv",
  "tv monitor": "tv",
  television: "tv",
  screen: "tv",
  puppy: "dog",
};

export function normalizeUnlockClass(name: string): string {
  const n = name.trim().toLowerCase();
  return UNLOCK_ALIASES[n] ?? n;
}

export type DwellStatus =
  | "idle"
  | "no-hand"
  | "hover"
  | "dwell"
  | "confirm"
  | "wrong-target";

export interface DwellState {
  hoveredId: string | null;
  hoveredClass: string | null;
  targetId: string | null;
  progress: number;
  status: DwellStatus;
}

const INITIAL: DwellState = {
  hoveredId: null,
  hoveredClass: null,
  targetId: null,
  progress: 0,
  status: "idle",
};

export function pointInBox(
  p: { x: number; y: number },
  bbox: [number, number, number, number],
  pad = 0.04
) {
  const [bx, by, bw, bh] = bbox;
  return (
    p.x >= bx - pad &&
    p.x <= bx + bw + pad &&
    p.y >= by - pad &&
    p.y <= by + bh + pad
  );
}

function detectionForConfirm(
  dets: Detection[],
  expected: string,
  hovered: Detection | null
): Detection {
  if (hovered && normalizeUnlockClass(hovered.class_name) === expected) {
    return { ...hovered, class_name: expected };
  }
  const any = dets.find(
    (d) => normalizeUnlockClass(d.class_name) === expected
  );
  if (any) return { ...any, class_name: expected };
  return {
    id: `dwell-${expected}`,
    class_name: expected,
    confidence: 1,
    bbox: hovered?.bbox ?? [0, 0, 0, 0],
  };
}

interface Args {
  fingertip: Fingertip | null;
  detections: Detection[];
  expectedClass: string | null;
  unlockProgress: number;
  enabled: boolean;
  onConfirm: (det: Detection) => boolean | void;
  dwellMs?: number;
  graceMs?: number;
  minBoxArea?: number;
}

export function useFingertipDwell({
  fingertip,
  detections,
  expectedClass,
  unlockProgress,
  enabled,
  onConfirm,
  dwellMs = DWELL_MS_DEFAULT,
  graceMs = DETECTION_GRACE_MS,
  minBoxArea = 0.003,
}: Args): DwellState {
  const [state, setState] = useState<DwellState>(INITIAL);

  const fingertipRef = useRef<Fingertip | null>(null);
  const detectionsRef = useRef<Detection[]>([]);
  const expectedRef = useRef<string | null>(null);
  const enabledRef = useRef(false);
  const onConfirmRef = useRef(onConfirm);

  const accumMsRef = useRef(0);
  const lockedClassRef = useRef<string | null>(null);
  const lastSeenAtRef = useRef(0);
  const lastTickAtRef = useRef(0);
  const pendingStepRef = useRef<string | null>(null);
  const pendingSinceRef = useRef(0);
  const lastServerProgressRef = useRef(unlockProgress);
  const unlockProgressRef = useRef(unlockProgress);
  /** Step index (0=cup) we already sent confirm for — stops ring loop on same step. */
  const confirmedThroughRef = useRef(0);

  fingertipRef.current = fingertip;
  detectionsRef.current = detections;
  expectedRef.current = expectedClass;
  enabledRef.current = enabled;
  onConfirmRef.current = onConfirm;

  unlockProgressRef.current = unlockProgress;

  useEffect(() => {
    if (unlockProgress > lastServerProgressRef.current) {
      lastServerProgressRef.current = unlockProgress;
      confirmedThroughRef.current = unlockProgress;
      pendingStepRef.current = null;
      accumMsRef.current = 0;
      lockedClassRef.current = null;
    }
  }, [unlockProgress]);

  useEffect(() => {
    let raf = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);

      const now = performance.now();
      const dt = lastTickAtRef.current
        ? Math.min(120, now - lastTickAtRef.current)
        : 0;
      lastTickAtRef.current = now;

      const resetDwell = () => {
        accumMsRef.current = 0;
        lockedClassRef.current = null;
      };

      if (!enabledRef.current) {
        resetDwell();
        setState((s) => (s.status === "idle" ? s : INITIAL));
        return;
      }

      const tip = fingertipRef.current;
      const dets = detectionsRef.current;
      const expected = expectedRef.current;

      if (!tip) {
        resetDwell();
        setState((s) =>
          s.status === "no-hand" ? s : { ...INITIAL, status: "no-hand" }
        );
        return;
      }

      let hovered: Detection | null = null;
      let hoveredArea = Number.POSITIVE_INFINITY;
      let expectedHit: Detection | null = null;
      let expectedArea = Number.POSITIVE_INFINITY;

      for (const d of dets) {
        const [, , w, h] = d.bbox;
        const area = w * h;
        if (area < minBoxArea) continue;
        if (!pointInBox(tip, d.bbox)) continue;
        if (area < hoveredArea) {
          hovered = d;
          hoveredArea = area;
        }
        if (
          expected &&
          normalizeUnlockClass(d.class_name) === expected &&
          area < expectedArea
        ) {
          expectedHit = d;
          expectedArea = area;
        }
      }
      if (expectedHit) {
        hovered = expectedHit;
      }

      const matchedExpected =
        !!hovered &&
        !!expected &&
        normalizeUnlockClass(hovered.class_name) === expected;

      const expectedVisible = expected
        ? dets.some((d) => normalizeUnlockClass(d.class_name) === expected)
        : false;

      if (
        pendingStepRef.current &&
        now - pendingSinceRef.current > PENDING_ACK_MS
      ) {
        pendingStepRef.current = null;
      }

      const stepIndex = unlockProgressRef.current;
      const stepAlreadyConfirmed = stepIndex < confirmedThroughRef.current;

      // Step completed (optimistic or server) — idle until user moves to next target.
      if (stepAlreadyConfirmed) {
        setState({
          hoveredId: hovered?.id ?? null,
          hoveredClass: expected,
          targetId: null,
          progress: 0,
          status: "idle",
        });
        return;
      }

      // Waiting for HTTP/WS ack — hold full ring, do not re-accumulate.
      if (pendingStepRef.current === expected) {
        setState({
          hoveredId: hovered?.id ?? null,
          hoveredClass: expected,
          targetId: hovered?.id ?? null,
          progress: 1,
          status: "confirm",
        });
        return;
      }

      if (matchedExpected) {
        if (lockedClassRef.current !== expected) {
          lockedClassRef.current = expected;
          accumMsRef.current = 0;
        }
        accumMsRef.current += dt;
        lastSeenAtRef.current = now;
      } else {
        const inGrace =
          lockedClassRef.current === expected &&
          expected != null &&
          accumMsRef.current > 0 &&
          now - lastSeenAtRef.current < graceMs &&
          expectedVisible;
        if (!inGrace) {
          resetDwell();
        }
      }

      const progress = Math.min(1, accumMsRef.current / dwellMs);
      const readyToConfirm =
        progress >= CONFIRM_PROGRESS &&
        expected != null &&
        lockedClassRef.current === expected &&
        pendingStepRef.current !== expected &&
        stepIndex >= confirmedThroughRef.current;

      if (readyToConfirm) {
        const det = detectionForConfirm(dets, expected, hovered);
        pendingStepRef.current = expected;
        pendingSinceRef.current = now;
        confirmedThroughRef.current = stepIndex + 1;
        accumMsRef.current = 0;
        lockedClassRef.current = null;

        setState({
          hoveredId: det.id,
          hoveredClass: expected,
          targetId: det.id,
          progress: 1,
          status: "confirm",
        });

        try {
          const ok = onConfirmRef.current(det);
          if (ok === false) {
            pendingStepRef.current = null;
            confirmedThroughRef.current = stepIndex;
          }
        } catch {
          pendingStepRef.current = null;
          confirmedThroughRef.current = stepIndex;
        }
        return;
      }

      let status: DwellStatus;
      if (matchedExpected || (lockedClassRef.current === expected && progress > 0)) {
        status = progress > 0 ? "dwell" : "hover";
      } else if (hovered) {
        status = "wrong-target";
      } else {
        status = "idle";
      }

      setState({
        hoveredId: hovered?.id ?? null,
        hoveredClass: matchedExpected
          ? expected
          : hovered?.class_name ?? null,
        targetId: matchedExpected ? hovered!.id : null,
        progress,
        status,
      });
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dwellMs, graceMs, minBoxArea]);

  return state;
}
