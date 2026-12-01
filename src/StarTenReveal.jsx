import { SkyDial } from "./DrawSky.jsx";
import { useEffect, useRef, useState } from "react";
import { playSound } from "./sounds.js";

export default function StarTenReveal({ result, onDone }) {
  const dialog = useRef(null);
  const [shown, setShown] = useState(0);
  const [settled, setSettled] = useState(false);
  const [instant, setInstant] = useState(false);
  const started = useRef(performance.now());
  const latest = result?.cards?.[shown - 1];
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    if (!result || settled) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setInstant(true); setShown(10); setSettled(true); return; }
    if (shown === 10) {
      const timer = setTimeout(() => setSettled(true), 520);
      return () => clearTimeout(timer);
    }
    const delay = shown === 0 ? Math.max(0, 950 - (performance.now() - started.current))
      : latest.tier === "ancient" ? 900 : latest.tier === "legend" ? 700 : latest.tier === "rare" ? 410 : 210;
    const timer = setTimeout(() => {
      const tier = result.cards[shown].tier;
      playSound(["legend", "ancient"].includes(tier) ? "jackpot" : tier === "rare" ? "coin" : "cardPass");
      setShown(shown + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [result, shown, latest, settled]);
  function advance() {
    if (settled) onDone();
    else if (result) { setInstant(true); setShown(10); setSettled(true); }
  }
  return <dialog ref={dialog} className={`star-draw ten-draw celestial-draw${instant ? " instant-deal" : ""}`} aria-label="星卡十連抽"
    onCancel={e => { e.preventDefault(); advance(); }}>
    <SkyDial />
    <header><strong>星卡十連抽</strong><span>{shown} / 10</span></header>
    <div className="ten-progress" aria-hidden="true">{Array.from({length:10}, (_, i) => <i key={i} className={i < shown ? `turned tier-${result.cards[i].tier}` : ""} />)}</div>
    <div className="ten-grid">
      {Array.from({length:10}, (_, i) => {
        const card = result?.cards[i];
        const open = i < shown;
        return <div key={i} className={'ten-slot ' + (open ? 'turned tier-' + card.tier : '')}
          style={{'--deal-delay':i * 45 + 'ms'}}>
          <div className="ten-flip">
            <span className="ten-back" aria-hidden="true">✧</span>
            {card && <span className="ten-front" aria-hidden={!open}>
              <img src={'/constellations/' + card.constellationId + '.webp'} alt=""/>
              <span>{card.constellationName}<small>{card.tierName}{card.duplicate ? ' · 星塵' : ' · 碎片'}</small></span>
            </span>}
          </div>
          {open && <span className="ten-foil" aria-hidden="true" />}
        </div>;
      })}
    </div>
    <p role="status">{settled ? result.summary : shown ? "正在揭曉星卡…" : "正在匯聚星光…"}</p>
    <button type="button" className="star-draw-action" disabled={!result} onClick={advance}>
      {settled ? "收下星光" : "略過動畫"}</button>
  </dialog>;
}
