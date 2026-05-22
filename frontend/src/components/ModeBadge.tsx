interface Props {
  mode: string;
  enterpriseUnlocked: boolean;
}

export default function ModeBadge({ mode, enterpriseUnlocked }: Props) {
  if (mode === "enterprise") {
    return (
      <span className="mode-badge enterprise" title="Enterprise Mode active">
        <span className="dot" />
        ENTERPRISE MODE ACTIVE
      </span>
    );
  }
  return (
    <span className="mode-badge home">
      <span className="dot" />
      HOME MODE
      <span className="sub">
        {enterpriseUnlocked ? "· ENTERPRISE READY" : "· ENTERPRISE LOCKED"}
      </span>
    </span>
  );
}
