import { StarCardViewer, StarCardFront } from "./StarCard.jsx";
import { useState } from "react";
import { Modal } from "./ui.jsx";
import { Sparkles, Stars } from "lucide-react";

export default function ConstellationGuide({ memberId, constellation, stars, busy, onClose, onExchange }) {
  const [selectedId, setSelected] = useState(null);
  const [working, setWorking] = useState(null);
  const [message, setMessage] = useState("");
  const dust = constellation?.dust || 0;
  const exchange = async (id) => {
    if (busy || working) return;
    setWorking(id);
    setMessage("");
    const result = await onExchange({ mode: "fragment", constellationId: id });
    if (result) setMessage(`${result.summary}${result.bonusStars ? ` · 回饋 ${result.bonusStars} 顆星星` : ""}`);
    setWorking(null);
  };
  if (!constellation) return null;
  const selected = constellation.entries.find(entry => entry.id === selectedId);
  return (
    <>
    <Modal title="星座圖鑑" className="constellation-guide" onClose={onClose}>
      <div className="constellation-guide-stats">
        <span><Stars size={14} /> 已點亮 <strong>{constellation.litCount} / {constellation.total}</strong> 座</span>
        <span><Sparkles size={14} /> 星塵 <strong>{dust}</strong></span>
        <span>星星 <strong>{stars}</strong></span>
      </div>
      {message && <p className="constellation-message" role="status">{message}</p>}
      <p className="muted">
        每次抽到或兌換都會隨機拼上一塊，集滿即可查看完整卡面並翻轉。集滿後再抽到，可獲得 {constellation.duplicateDust} 星塵。每次兌換可獲得指定星卡的 1 個碎片，首次集滿回饋 {constellation.completeBonus} 顆星星。
      </p>
      <div className="constellation-groups">
        {(constellation.tiers || []).map((tier) => (
          <section key={tier.id} className={`constellation-group tier-${tier.id}`}>
            <h3>{tier.name} · 需 {tier.need} 碎片 · 權重 {tier.rate}%</h3>
            <div className="constellation-grid">
              {constellation.entries.filter((entry) => entry.tier === tier.id).map((entry) => (
                <article key={entry.id} className={`constellation-entry${entry.lit ? " is-lit" : ""}`}
                  style={{ "--star-ink": entry.color }}>
                  <button className="star-card-open" type="button" aria-label={`查看${entry.name}星卡`} onClick={() => setSelected(entry.id)}>
                    <StarCardFront entry={entry} memberId={memberId} thumbnail />
                  </button>
                  <strong>{entry.name}</strong>
                  <small>{entry.lit ? "已點亮" : `${entry.fragments} / ${entry.need} 碎片`}</small>
                  <div className="constellation-pips" aria-hidden="true">
                    {Array.from({ length: entry.need }, (_, i) => <i key={i} className={i < entry.fragments ? "on" : ""} />)}
                  </div>
                  {entry.tier === "ancient" && <small>限抽卡蒐集</small>}
                  {!entry.lit && entry.tier !== "ancient" && (
                    <div className="constellation-entry-actions">
                      <button
                        type="button"
                        disabled={busy || !!working || !tier.fragmentDust || dust < tier.fragmentDust}
                        onClick={() => exchange(entry.id)}
                      >
                        換 1 個碎片 · {tier.fragmentDust} 星塵
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
    {selected && <StarCardViewer memberId={memberId} entry={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
