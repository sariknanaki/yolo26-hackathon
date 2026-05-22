import { useEffect, useRef } from "react";

interface Props {
  latestHash: string | null;
  previousHash?: string | null;
  totalReceipts: number;
  /** Oldest → newest receipt hashes for the block strip */
  chainHashes?: string[];
}

function truncate(h: string | null | undefined): string {
  if (!h) return "—";
  if (h.length <= 16) return h;
  return `${h.slice(0, 8)}…${h.slice(-5)}`;
}

/** Compact hash for inside small blocks */
function miniHash(h: string): string {
  if (h.length <= 10) return h;
  return `${h.slice(0, 4)}…${h.slice(-3)}`;
}

export default function ReceiptPanel({
  latestHash,
  previousHash,
  totalReceipts,
  chainHashes = [],
}: Props) {
  const healthy = !!latestHash;
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || chainHashes.length === 0) return;
    el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
  }, [chainHashes.length, latestHash]);

  return (
    <div className="panel receipt-card">
      <div className="receipt-head">
        <div className="receipt-title-block">
          <span className="receipt-title">Receipt Chain</span>
          <span className="receipt-sub">SHA-256 canonical · local audit</span>
        </div>
        <span className="chain-status">
          <span className="pill-dot" />
          {healthy ? "CHAIN ACTIVE" : "READY"}
        </span>
      </div>

      <div className="chain-row">
        <div className="chain-cell">
          <span className="chain-cell-label">Previous</span>
          <span className={`chain-cell-hash ${previousHash ? "" : "empty"}`}>
            {truncate(previousHash)}
          </span>
        </div>
        <span className="chain-arrow">→</span>
        <div className="chain-cell">
          <span className="chain-cell-label">Latest</span>
          <span className={`chain-cell-hash ${latestHash ? "" : "empty"}`}>
            {truncate(latestHash)}
          </span>
        </div>
      </div>

      <div className="chain-blocks-section">
        <span className="chain-blocks-label">Linked blocks</span>
        <div className="chain-blocks-wrap" ref={trackRef}>
          <div className="chain-blocks-track">
            {chainHashes.length === 0 ? (
              <div className="chain-block chain-block-empty">
                <span className="chain-block-hash">awaiting receipt</span>
              </div>
            ) : (
              chainHashes.map((hash, i) => {
                const isLatest = i === chainHashes.length - 1;
                const isFirst = i === 0;
                return (
                  <div key={`${hash}-${i}`} className="chain-block-unit">
                    {!isFirst && <span className="chain-block-connector" aria-hidden />}
                    <div
                      className={`chain-block ${isLatest ? "latest" : ""} ${isFirst ? "genesis" : ""}`}
                      title={hash}
                    >
                      <span className="chain-block-idx">
                        {isFirst ? "GEN" : String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="chain-block-hash">{miniHash(hash)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="chain-meta-row">
        <span className="pill pill-local">
          <span className="pill-dot" />
          LOCAL ONLY
        </span>
        <span className="pill pill-nocloud">CLOUD_USED · FALSE</span>
        <span className="pill">
          {totalReceipts} RECEIPT{totalReceipts === 1 ? "" : "S"}
        </span>
      </div>
    </div>
  );
}
