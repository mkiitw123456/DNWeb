import { StarCardViewer } from "./StarCard.jsx";
import { useState } from "react";
import { Button, Modal } from "./ui.jsx";
import { Sparkles, Stars } from "lucide-react";

export default function ConstellationGuide({ constellation, stars, busy, onClose, onExchange }) {
  const [selected, setSelected] = useState(null);
  const [working, setWorking] = useState(null);
  const [message, setMessage] = useState("");
  const dust = constellation?.dust || 0;
  const exchange = async (mode, id) => {
    if (busy || working) return;
    setWorking(`${mode}:${id}`);
    setMessage("");
    const result = await onExchange({ mode, constellationId: id });
    if (result) setMessage(`${result.summary}${result.bonusStars ? ` · 回饋 ${result.bonusStars} 顆星星` : ""}`);
    setWorking(null);
  };
  if (!constellation) return null;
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
        抽到重複碎片會化成 {constellation.duplicateDust} 星塵；{constellation.fragmentDust} 星塵可指定兌換一片，{constellation.lightDust} 星塵可直接點亮一座。首次點亮回饋 {constellation.completeBonus} 顆星星。
      </p>
      <div className="constellation-groups">
        {(constellation.tiers || []).map((tier) => (
          <section key={tier.id} className={`constellation-group tier-${tier.id}`}>
            <h3>{tier.name} · 需 {tier.need} 碎片 · 權重 {tier.rate}%</h3>
            <div className="constellation-grid">
              {constellation.entries.filter((entry) => entry.tier === tier.id).map((entry) => (
                <article key={entry.id} className={`constellation-entry${entry.lit ? " is-lit" : ""}`}
                  style={{ "--star-ink": entry.color }}>
                  <button className="star-card-open" type="button" aria-label={`查看${entry.name}星卡`} onClick={() => setSelected(entry)}>
                    <img className="constellation-art" src={`/constellations/${entry.id}.webp`} alt="" loading="lazy" />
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
                        disabled={busy || !!working || dust < constellation.fragmentDust}
                        onClick={() => exchange("fragment", entry.id)}
                      >
                        碎片 · {constellation.fragmentDust}
                      </button>
                      <button
                        type="button"
                        disabled={busy || !!working || dust < constellation.lightDust}
                        onClick={() => exchange("light", entry.id)}
                      >
                        點亮 · {constellation.lightDust}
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
    {selected && <StarCardViewer entry={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
