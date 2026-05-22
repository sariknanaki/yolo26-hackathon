interface Props {
  decision: string | null;
  message: string | null;
  ruleId?: string | null;
  policyPack?: string;
  activeViolations?: number;
}

const ICONS: Record<string, string> = {
  DENY: "✕",
  WARN: "▲",
  APPROVAL_REQUIRED: "⚑",
  ALLOW: "✓",
  UNLOCKED: "◆",
  RESOLVED: "✓",
  INFO: "·",
};

const HEADLINES: Record<string, string> = {
  DENY: "DENY",
  WARN: "WARN",
  APPROVAL_REQUIRED: "APPROVAL REQUIRED",
  ALLOW: "ALLOW",
  UNLOCKED: "UNLOCKED",
  RESOLVED: "RESOLVED",
};

export default function ActiveDecision({
  decision,
  message,
  ruleId,
  policyPack,
  activeViolations = 0,
}: Props) {
  const cls = decision || "idle";
  const icon = decision ? ICONS[decision] ?? "·" : "·";
  const headline = decision ? HEADLINES[decision] ?? decision : "MONITORING";
  const sub = decision ? message : "Watching physical reality for policy violations.";

  return (
    <div className={`decision ${cls}`}>
      <div className="decision-strip" />
      <div className="decision-head">
        <span className="decision-eyebrow">Active Decision</span>
        {ruleId && <span className="decision-rule">rule · {ruleId}</span>}
      </div>
      <div className="decision-row">
        <div className="decision-icon">{icon}</div>
        <div className="decision-text">
          <div className="decision-headline">{headline}</div>
          <div className="decision-message">{sub}</div>
        </div>
      </div>
      <div className="decision-foot">
        <span>{policyPack ? `policy · ${policyPack}` : "no profile"}</span>
        <span>
          {activeViolations > 0
            ? `${activeViolations} active violation${activeViolations === 1 ? "" : "s"}`
            : "no active violations"}
        </span>
      </div>
    </div>
  );
}
