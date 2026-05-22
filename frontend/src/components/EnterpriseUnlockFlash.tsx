interface Props {
  show: boolean;
  title: string;
  subtitle: string;
}

export default function EnterpriseUnlockFlash({ show, title, subtitle }: Props) {
  if (!show) return null;
  const [prefix, suffix] = subtitle.includes(":")
    ? subtitle.split(/:(.+)/).map((s) => s.trim())
    : ["", subtitle];

  return (
    <div className="enterprise-unlock-flash" role="alert" aria-live="assertive">
      <div className="flash-card">
        <div className="flash-icon">◇ ◆ ◇</div>
        <div className="flash-eyebrow">Reality Passphrase Accepted</div>
        <h2 className="flash-title">{title}</h2>
        <p className="flash-sub">
          {prefix && <span style={{ opacity: 0.7 }}>{prefix}: </span>}
          <strong>{suffix}</strong>
        </p>
      </div>
    </div>
  );
}
