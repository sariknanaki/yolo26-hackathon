import { useEffect, useRef, useState } from "react";
import type { Detection, Fingertip } from "../types";

export const DWELL_MS_DEFAULT = 600;
export const RETRIGGER_LOCKOUT_MS = 1800;
/** How long a missing/flickering detection of the expected class is forgiven
 *  before we reset accumulated dwell. Tuned for ~12fps backend frames. */
export const DETECTION_GRACE_MS = 350;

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
  bbox: [number, number, number, number]
) {
  const [bx, by, bw, bh] = bbox;
  return p.x >= bx && p.x <= bx + bw && p.y >= by && p.y <= by + bh;
}

interface Args {
  fingertip: Fingertip | null;
  detections: Detection[];
  expectedClass: string | null;
  enabled: boolean;
  onConfirm: (det: Detection) => void;
  dwellMs?: number;
  cooldownMs?: number;
  graceMs?: number;
  minBoxArea?: number;
}

export function useFingertipDwell({
  fingertip,
  detections,
  expectedClass,
  enabled,
  onConfirm,
  dwellMs = DWELL_MS_DEFAULT,
  cooldownMs = RETRIGGER_LOCKOUT_MS,
  graceMs = DETECTION_GRACE_MS,
  minBoxArea = 0.005,
}: Args): DwellState {
  const [state, setState] = useState<DwellState>(INITIAL);

  const fingertipRef = useRef<Fingertip | null>(null);
  const detectionsRef = useRef<Detection[]>([]);
  const expectedRef = useRef<string | null>(null);
  const enabledRef = useRef(false);
  const onConfirmRef = useRef(onConfirm);

  // Dwell accumulator (class-locked, not id-locked, because backend regenerates
  // detection ids each frame).
  const accumMsRef = useRef(0);
  const lockedClassRef = useRef<string | null>(null);
  const lastSeenAtRef = useRef(0);
  const lastTickAtRef = useRef(0);
  const recentConfirmRef = useRef<Map<string, number>>(new Map());

  fingertipRef.current = fingertip;
  detectionsRef.current = detections;
  expectedRef.current = expectedClass;
  enabledRef.current = enabled;
  onConfirmRef.current = onConfirm;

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

      // Collect every detection under the fingertip, then pick the most
      // relevant one:
      //   1. If any of them matches the expected unlock class, prefer the
      //      smallest such match (works when target is nested inside a
      //      larger object like a laptop).
      //   2. Otherwise pick the smallest hovered box overall — small boxes
      //      are usually the more precise pointer target.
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
        if (expected && d.class_name === expected && area < expectedArea) {
          expectedHit = d;
          expectedArea = area;
        }
      }
      if (expectedHit) {
        hovered = expectedHit;
      }

      const matchedExpected =
        !!hovered && !!expected && hovered.class_name === expected;

      // Per-class re-trigger lockout (prevents a single steady hand from
      // re-confirming the same class after success).
      const lockoutKey = expected ?? "";
      const lastConfirmAt = recentConfirmRef.current.get(lockoutKey) ?? 0;
      const inCooldown =
        expected != null && Date.now() - lastConfirmAt < cooldownMs;

      if (inCooldown) {
        resetDwell();
        setState({
          hoveredId: hovered?.id ?? null,
          hoveredClass: hovered?.class_name ?? null,
          targetId: null,
          progress: 0,
          status: hovered ? "hover" : "idle",
        });
        return;
      }

      if (matchedExpected) {
        // Lock onto expected class; reset accumulator only if we just switched
        // expected class (e.g., user advanced one step).
        if (lockedClassRef.current !== expected) {
          lockedClassRef.current = expected;
          accumMsRef.current = 0;
        }
        accumMsRef.current += dt;
        lastSeenAtRef.current = now;
      } else {
        // Grace: keep accumulator alive for a short window so flickering
        // detections / off-frame YOLO drops don't reset progress.
        const inGrace =
          lockedClassRef.current === expected &&
          expected != null &&
          accumMsRef.current > 0 &&
          now - lastSeenAtRef.current < graceMs;
        if (!inGrace) {
          resetDwell();
        }
        // else: hold progress steady (don't add dt, don't reset)
      }

      const progress = Math.min(1, accumMsRef.current / dwellMs);

      // Confirm: only fire when expected detection is actually visible.
      if (progress >= 1 && matchedExpected && hovered) {
        recentConfirmRef.current.set(lockoutKey, Date.now());
        const det = hovered;
        accumMsRef.current = 0;
        lockedClassRef.current = null;
        setState({
          hoveredId: det.id,
          hoveredClass: det.class_name,
          targetId: det.id,
          progress: 1,
          status: "confirm",
        });
        try {
          onConfirmRef.current(det);
        } catch {
          /* noop */
        }
        return;
      }

      // Status selection
      let status: DwellStatus;
      if (matchedExpected) {
        status = progress > 0 ? "dwell" : "hover";
      } else if (lockedClassRef.current === expected && progress > 0) {
        // In grace window — looks like dwelling even though detection blinked.
        status = "dwell";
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
  }, [dwellMs, cooldownMs, graceMs, minBoxArea]);

  return state;
}
