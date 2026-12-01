import { SkyDial } from "./DrawSky.jsx";
import { useEffect, useRef, useState } from "react";
import { playSound } from "./sounds.js";

const dwellByTier = { common: 1250, rare: 1450, legend: 1650, ancient: 1850 };

export default function StarTenReveal({ result, onDone }) {
  const dialog = useRef(null);
  const title = useRef(null);
  const [shown, setShown] = useState(0);
  const [settled, setSettled] = useState(false);
  const [instant, setInstant] = useState(false);
  const cards = result?.cards;
  const total = cards?.length ?? 10;
  const latest = cards?.[shown - 1];
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    title.current.focus({preventScroll: true});
    return () => modal.close();
  }, []);
  useEffect(() => {
    if (!cards || settled) return;
    const delay = latest ? (dwellByTier[latest.tier] ?? dwellByTier.common) : 800;
    const next = cards[shown];
    const preview = next && new Image();
    if (preview) preview.src = `/constellations/${next.constellationId}.webp`;
    let timer;
    function cancelTimer() {
      clearTimeout(timer);
      if (preview) preview.onload = preview.onerror = null;
    }
    function reveal() {
      cancelTimer();
      if (document.hidden) return;
      if (!next) {
        setSettled(true);
        return;
      }
      playSound(["legend", "ancient"].includes(next.tier) ? "jackpot" : next.tier === "rare" ? "coin" : "cardPass");
      setShown(shown + 1);
    }
    function schedule() {
      cancelTimer();
      if (document.hidden) return;
      timer = setTimeout(() => {
        if (!preview || preview.complete) {
          reveal();
          return;
        }
        preview.onload = preview.onerror = reveal;
        timer = setTimeout(reveal, 900);
      }, delay);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      cancelTimer();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [cards, shown, latest, settled]);
  function advance() {
    if (settled) onDone();
    else if (result) { setInstant(true); setShown(total); setSettled(true); }
  }
  return <dialog ref={dialog} className={`star-draw ten-draw celestial-draw${instant ? " instant-deal" : ""}`} aria-label="星卡十連抽"
    onCancel={e => { e.preventDefault(); if (settled) onDone(); }}>
    <SkyDial />
    <header><strong ref={title} tabIndex={-1}>星卡十連抽</strong><span>{shown} / {total}</span></header>
    <div className="ten-progress" aria-hidden="true">{Array.from({length:total}, (_, i) => <i key={i} className={i < shown ? `turned tier-${cards[i].tier}` : ""} />)}</div>
    <div className="ten-grid">
      {Array.from({length:total}, (_, i) => {
        const card = cards?.[i];
        const open = i < shown;
        return <div key={i} className={'ten-slot ' + (open ? 'turned tier-' + card.tier : '')}
          aria-current={!settled && i === shown - 1 ? "step" : undefined} style={{'--deal-delay':i * 45 + 'ms'}}>
          <div className="ten-flip">
            <span className="ten-back" aria-hidden="true">✧</span>
            {open && <span className="ten-front">
              <img src={'/constellations/' + card.constellationId + '.webp'} alt=""/>
              <span>{card.constellationName}<small>{card.tierName}{card.duplicate ? ' · 星塵' : ' · 碎片'}</small></span>
            </span>}
          </div>
          {open && <span className="ten-foil" aria-hidden="true" />}
        </div>;
      })}
    </div>
    <p role="status">{settled ? result.summary : latest ? `第 ${shown} 張 · ${latest.constellationName} · ${latest.tierName}` : "正在匯聚星光…"}</p>
    <button type="button" className="star-draw-action" disabled={!result} onClick={advance}>
      {settled ? "收下星光" : "略過動畫"}</button>
  </dialog>;
}
