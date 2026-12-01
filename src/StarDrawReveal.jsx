import { useEffect, useRef, useState } from "react";
import { constellations } from "../shared/constellation-catalog.js";

// Fifteen slots at five per second, then three more at a declining speed.
const landing = 18;
const slowStart = 3000;
const stop = 4200;
const spinDuration = 1500;

export default function StarDrawReveal({ result, onDone }) {
  const dialog = useRef(null);
  const track = useRef(null);
  const winnerFace = useRef(null);
  const [finished, setFinished] = useState(false);
  const winner = constellations.findIndex(entry => entry.id === result.constellationId);
  const count = constellations.length;

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  useEffect(() => {
    const slots = Array.from(track.current.children);
    const start = performance.now();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame;
    function paint(now) {
      const elapsed = finished || motion.matches ? stop + spinDuration : now - start;
      const t = Math.min(1, Math.max(0, (elapsed - slowStart) / (stop - slowStart)));
      const position = elapsed < slowStart ? elapsed / 200 : landing - 3 * (1 - t) ** 2;
      const progress = Math.min(1, Math.max(0, (elapsed - stop) / spinDuration));
      const angle = 720 * (1 - (1 - progress) ** 2);
      for (const [index, slot] of slots.entries()) {
        const offset = (index - position + count * 1.5) % count - count / 2;
        const distance = Math.abs(offset);
        slot.hidden = distance >= 1.6;
        if (slot.hidden) continue;
        const turn = index === landing ? angle : 0;
        slot.style.transform = `translate(-50%,-50%) translateX(${offset * 114}%) scale(${1 - Math.min(1, distance) * .12}) rotateY(${-offset * 23 + turn}deg)`;
        slot.style.opacity = String(Math.min(1, (1.6 - distance) * 2.5));
        slot.style.zIndex = String(10 - Math.round(distance * 4));
      }
      // Exchange surfaces edge-on during the final turn.
      winnerFace.current.hidden = angle < 630;
      if (progress < 1) frame = requestAnimationFrame(paint);
      else setFinished(true);
    }
    paint(start);
    return () => cancelAnimationFrame(frame);
  }, [count, finished]);

  function advance() {
    if (finished) onDone();
    else setFinished(true);
  }

  return (
    <dialog className="star-draw" ref={dialog} aria-label="觀星結果"
      onCancel={event => { event.preventDefault(); advance(); }}>
      <div className="star-draw-track" ref={track} aria-hidden="true">
        {constellations.map((_, index) => {
          const entry = constellations[(winner + index - landing + count) % count];
          const points = entry.starMap.map(([x, y]) => [x * 100, y * 100]);
          return <div key={entry.id} className={`star-draw-slot back-${entry.tier}`} hidden>
            <div className="star-draw-back">
              <svg viewBox="0 0 100 100" fill="currentColor">
                <polyline points={points.map(p => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.1" />
                {points.map(([x,y], i) => <circle key={i} cx={x} cy={y} r="2.6" />)}
              </svg>
            </div>
            {index === landing && <img hidden ref={winnerFace} src={`/constellations/${result.constellationId}.webp`} alt="" />}
          </div>;
        })}
      </div>
      <div className="star-draw-caption" aria-live="polite">
        {finished && <>
          <small>{result.tierName} · {result.free ? "免費觀星" : "星卡抽取"}{result.forced && " · 傳說保底"}</small>
          <h2>{result.constellationName}</h2>
          <p>{result.summary}</p>
          {result.details && <p>{result.details}</p>}
          <small>碎片 {result.fragments} / {result.need}{result.dustDelta > 0 && ` · +${result.dustDelta} 星塵`}{result.bonusStars > 0 && ` · 回饋 ${result.bonusStars} 顆星星`}</small>
        </>}
      </div>
      <button className="star-draw-action" type="button" onClick={advance}>{finished ? "收下星光" : "略過動畫"}</button>
    </dialog>
  );
}
