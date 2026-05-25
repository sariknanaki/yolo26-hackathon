import { useFingertipDwell } from "../hooks/useFingertipDwell";
import type { Detection, Fingertip, RestrictedZone } from "../types";
import DetectionOverlay from "./DetectionOverlay";
import UnlockHero from "./UnlockHero";

type ConnStatus = "connecting" | "connected" | "error" | "closed";

interface Props {
  imageB64?: string;
  detections: Detection[];
  connStatus?: ConnStatus;
  connError?: string | null;
  demoReplay: boolean;
  mode: string;
  enterpriseUnlocked: boolean;
  restrictedZone: RestrictedZone;
  zoneViolated?: boolean;
  unlockSequence: string[];
  unlockProgress: number;
  modelVariant: string;
  fingertip?: Fingertip | null;
  handTrackingAvailable?: boolean;
  connected?: boolean;
  presentation?: boolean;
  onSelectDetection: (d: Detection) => boolean;
}

export default function CameraView({
  imageB64,
  detections,
  connStatus = "connecting",
  connError,
  demoReplay,
  mode,
  enterpriseUnlocked,
  restrictedZone,
  zoneViolated = false,
  unlockSequence,
  unlockProgress,
  modelVariant,
  fingertip,
  handTrackingAvailable = false,
  connected = false,
  presentation = false,
  onSelectDetection,
}: Props) {
  const src = imageB64 ? `data:image/jpeg;base64,${imageB64}` : undefined;
  const showPassphrase = mode === "home" && !enterpriseUnlocked;
  const expectedClass =
    showPassphrase && unlockProgress < unlockSequence.length
      ? unlockSequence[unlockProgress]
      : null;

  const dwell = useFingertipDwell({
    fingertip: fingertip ?? null,
    detections,
    expectedClass,
    unlockProgress,
    enabled: showPassphrase && handTrackingAvailable && connected,
    onConfirm: (det) => onSelectDetection(det),
  });

  const pointingActive =
    showPassphrase && handTrackingAvailable && fingertip != null;

  return (
    <div className="panel camera-panel">
      <div className={`camera-wrap ${mode === "enterprise" ? "enterprise" : ""}`}>
        <div className="cam-hud tl">
          {demoReplay ? (
            <span className="cam-chip cam-chip-replay">
              <span className="cam-chip-dot" />
              REPLAY
            </span>
          ) : (
            <span className="cam-chip cam-chip-live">
              <span className="cam-chip-dot" />
              LIVE
            </span>
          )}
          <span className="cam-chip cam-chip-local">LOCAL</span>
          {showPassphrase && (
            <span
              className={`cam-chip cam-chip-point ${
                handTrackingAvailable ? "" : "cam-chip-muted"
              }`}
              title={
                handTrackingAvailable
                  ? "Hand tracking active"
                  : "Hand tracking unavailable — falling back to click"
              }
            >
              <span className="cam-chip-dot" />
              {handTrackingAvailable
                ? fingertip
                  ? "POINTING"
                  : "POINT TO SELECT"
                : "POINT (UNAVAILABLE)"}
            </span>
          )}
        </div>

        <div className="cam-hud tr">
          <span className="cam-chip cam-chip-model">YOLO26 MLX · {modelVariant}</span>
        </div>

        <div className="cam-hud bl">
          <span className="cam-chip">
            {detections.length} OBJECT{detections.length === 1 ? "" : "S"}
          </span>
        </div>

        {/* Debug overlay (hidden in presentation mode) */}
        {!presentation && showPassphrase && handTrackingAvailable && (
          <div className="cam-hud br cam-debug">
            <span className="cam-chip cam-chip-debug">
              {fingertip
                ? `tip ${fingertip.x.toFixed(2)},${fingertip.y.toFixed(2)}`
                : "tip —"}
            </span>
            <span className="cam-chip cam-chip-debug">
              dwell {Math.round((dwell?.progress ?? 0) * 100)}%
            </span>
            <span className="cam-chip cam-chip-debug">
              {dwell?.status ?? "idle"}
            </span>
          </div>
        )}

        {src ? (
          <img src={src} alt="Live vision feed" />
        ) : (
          <div className="connect-placeholder">
            <span
              className={`connect-status ${
                connStatus === "error" || connStatus === "closed" ? "error" : ""
              }`}
            >
              {connStatus === "error" || connStatus === "closed"
                ? "BACKEND OFFLINE"
                : "CONNECTING TO YOLO26 MLX"}
            </span>
            {connError && <span className="connect-error">{connError}</span>}
            {(connStatus === "error" || connStatus === "closed") && (
              <code className="connect-cmd">./scripts/run_backend.sh</code>
            )}
          </div>
        )}

        <DetectionOverlay
          detections={detections}
          restrictedZone={restrictedZone}
          showZone={mode === "enterprise"}
          zoneViolated={zoneViolated}
          onSelect={onSelectDetection}
          unlockSequence={unlockSequence}
          unlockProgress={unlockProgress}
          fingertip={fingertip}
          dwell={dwell}
          pointingEnabled={pointingActive}
        />
      </div>

      {showPassphrase && (
        <UnlockHero
          sequence={unlockSequence}
          progress={unlockProgress}
          dwellStatus={dwell?.status}
          dwellProgress={dwell?.progress ?? 0}
          hoveredClass={dwell?.hoveredClass ?? null}
          handTrackingAvailable={handTrackingAvailable}
          handPresent={!!fingertip}
        />
      )}

      {!showPassphrase && (
        <div className="camera-foot">
          <span className="cam-foot-label">Enterprise mode active.</span>
          <span className="cam-foot-meta">
            Restricted zone visible · Policy violations enforced
          </span>
        </div>
      )}
    </div>
  );
}
