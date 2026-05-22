interface Props {
  policyPack: string;
  modelVariant: string;
  mode: string;
  activeViolations: number;
  totalEvents: number;
  demoReplay?: boolean;
}

const PACK_LABELS: Record<string, string> = {
  "home.json": "Founder Desk",
  "enterprise.json": "Warehouse Safety",
};

export default function PolicyPanel({
  policyPack,
  modelVariant,
  mode,
  activeViolations,
  totalEvents,
  demoReplay = false,
}: Props) {
  const profile = PACK_LABELS[policyPack] || policyPack.replace(".json", "");
  const status = activeViolations > 0 ? "deny" : totalEvents > 0 ? "warn" : "ok";

  return (
    <div className="panel policy-card">
      <div className="panel-header">
        <span className="section-title">Policy Profile</span>
        <span className="section-meta">{mode === "enterprise" ? "ENTERPRISE" : "HOME"}</span>
      </div>

      <div className="profile-row">
        <span className="policy-name">{profile}</span>
        <span className="policy-mode-tag">{policyPack}</span>
      </div>

      <div className="policy-meta">
        Engine: YOLO26 MLX <span style={{ opacity: 0.6 }}>· {modelVariant}</span>{" "}
        {demoReplay ? "· demo replay" : "· live camera"}
      </div>

      <div className="policy-stats">
        <div className="stat">
          <div className="stat-label">Active</div>
          <div className={`stat-value ${activeViolations > 0 ? "deny" : "ok"}`}>
            {activeViolations}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Events</div>
          <div className="stat-value">{totalEvents}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Chain</div>
          <div className={`stat-value ${status === "ok" ? "ok" : ""}`}>OK</div>
        </div>
      </div>
    </div>
  );
}
