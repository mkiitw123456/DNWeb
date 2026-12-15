import { drawMotion, drawClock, drawCue } from "./drawMotion.js";
import { starImpact, inks } from "./star-impact.js";
import { SkyDial, DrawConstellation } from "./DrawSky.jsx";
import { StarCardBack } from "./StarCard.jsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { constellations, constellationById, constellationsByTier, tierFromRate } from "../shared/constellation-catalog.js";

const rankFor = tier => ["common","rare","legend","ancient"].indexOf(tier);
const rampMs = 1000;
const slotMs = 125;
const rampSlots = rampMs / (2 * slotMs);
const brakeSlots = 7;
const brakeMs = 2 * brakeSlots * slotMs;

export default function StarDrawReveal({ result, onDone, onRepeat, canRepeat, repeatCost }) {
  const [mode] = useState(drawMotion);
  const dialog = useRef(null);
  const title = useRef(null);
  const light = useRef(null);
  const track = useRef(null);
  const winnerFace = useRef(null);
  const confirmed = useRef(null);
  const skip = useRef(false);
  const [landing, setLanding] = useState(-1);
  const [upgraded, setUpgraded] = useState(false);
  const [finished, setFinished] = useState(false);
  const [deck] = useState(() => constellations.map(() => {
    const pool = constellationsByTier.get(tierFromRate(Math.random()).id);
    return pool[Math.floor(Math.random() * pool.length)];
  }));
  useLayoutEffect(() => { confirmed.current = result; }, [result]);

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    title.current.focus({preventScroll: true});
    const slots = Array.from(track.current.children);
    const count = slots.length;
    const lightCanvas = light.current;
    const ctx = lightCanvas.getContext("2d");
    let disclosed = false;
    const clock = drawClock();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let brakeAt, brakeSlot, winner, resultAt;
    let lastTick = 0, signaled = false;
    function paint(now) {
      const elapsed = clock.elapsed(now);
      const reduce = mode !== "full" && motion.matches;
      if (confirmed.current && brakeAt === undefined) {
        resultAt = elapsed;
        brakeAt = Math.max(3000, Math.ceil(elapsed / slotMs) * slotMs);
        brakeSlot = rampSlots + (brakeAt - rampMs) / slotMs;
        winner = (brakeSlot + brakeSlots) % count;
        setLanding(winner);
      }
      const fastFinish = confirmed.current && (skip.current || (reduce && elapsed - resultAt >= 900));
      const t = fastFinish ? 1 : reduce ? 0 : Math.min(1, Math.max(0, (elapsed - brakeAt) / brakeMs || 0));
      let position = 0;
      if (t > 0) position = brakeSlot + brakeSlots * (1 - (1 - t) ** 2);
      else if (!reduce) position = elapsed < rampMs
        ? rampSlots * (elapsed / rampMs) ** 2
        : rampSlots + (elapsed - rampMs) / slotMs;
      const crossed = Math.floor(position);
      if (crossed > lastTick && !fastFinish) drawCue("cardPass");
      lastTick = crossed;
      const changesTier = !!confirmed.current?.baseTier;
      const sinceStop = elapsed - brakeAt - brakeMs;
      if (changesTier && !signaled && (fastFinish || sinceStop >= 320)) {
        signaled = true;
        setUpgraded(true);
        if (!fastFinish) drawCue("coin");
      }
      const progress = fastFinish ? 1 : reduce ? 0 : Math.min(1, Math.max(0, (sinceStop - (changesTier ? 1100 : 0)) / 1500 || 0));
      const angle = 720 * (1 - (1 - progress) ** 2);
      slots.forEach((slot, index) => {
        const offset = ((index - position + count / 2) % count + count) % count - count / 2;
        const distance = Math.abs(offset);
        slot.hidden = distance >= 1.6;
        if (slot.hidden) return;
        const lift = index === winner ? Math.sin(progress * Math.PI) : 0;
        const spread = index === winner ? 0 : progress * 22;
        slot.style.transform = `translate(-50%,-50%) translateX(${offset * (114 + spread)}%) translateY(${-lift * 3}%) scale(${1 - Math.min(1, distance) * .12 + lift * .045}) rotateY(${-offset * 23 + (index === winner ? angle : 0)}deg)`;
        slot.style.opacity = String(Math.min(1, (1.6 - distance) * 2.5) * (index === winner ? 1 : 1 - progress * .86));
        slot.style.zIndex = String(10 - Math.round(distance * 4));
      });
      if (winnerFace.current) winnerFace.current.hidden = changesTier ? progress < 1 : angle < 630;
      const age = (sinceStop - (changesTier ? 2600 : 1500)) / 1000;
      if (fastFinish && ctx) ctx.clearRect(0,0,lightCanvas.width,lightCanvas.height);
      if (!fastFinish && age >= -0.85 && ctx) {
        const rank = rankFor(confirmed.current.tier);
        const source = rankFor(confirmed.current.baseTier || confirmed.current.tier);
        ctx.clearRect(0,0,lightCanvas.width,lightCanvas.height);
        ctx.save();
        ctx.translate(400,200);
        ctx.scale(1.85,1.85);
        starImpact(ctx,age,rank,inks[age < 0 ? source : rank]);
        ctx.restore();
      }
      if (!disclosed && progress === 1 && winnerFace.current) {
        disclosed = true;
        const tier = confirmed.current.tier;
        drawCue(["legend", "ancient"].includes(tier) ? "jackpot" : tier === "rare" ? "coin" : "steady");
        setFinished(true);
      }
      if (!disclosed || (!fastFinish && age < 1.75)) clock.schedule(paint);
    }
    paint(performance.now());
    return () => { clock.dispose(); modal.close(); };
  }, [mode]);

  function advance() {
    if (finished) onDone();
    else if (result) skip.current = true;
  }
  const winnerEntry = result && constellationById.get(result.constellationId);
  const sparks = result?.tier === "ancient" ? 38 : result?.tier === "legend" ? 30 : result?.tier === "rare" ? 18 : 8;
  return (
    <dialog data-draw-motion={mode} className={`star-draw celestial-draw reveal-${finished ? result.tier : (upgraded ? result?.baseTier : "pending")}`} ref={dialog} aria-label="觀星結果"
      onCancel={event => { event.preventDefault(); if (finished) onDone(); }}>
      <header className="atlas-header"><span aria-hidden="true">✧</span><strong ref={title} tabIndex={-1}>觀星</strong><span aria-hidden="true">✧</span></header>
      <div className={`star-draw-stage solo-sky${finished ? " illuminated" : ""}`}>
      <canvas ref={light} className="solo-impact" width="800" height="400" aria-hidden="true" />
      <SkyDial key={finished && result?.baseTier ? result.tier : "base"} />
      {finished && <DrawConstellation entry={winnerEntry} />}
      <div className="star-draw-track" ref={track} aria-hidden="true">
        {deck.map((decoy, index) => {
          const waitingUpgrade = index === landing && result?.baseTier && !finished;
          const entry = waitingUpgrade ? constellationsByTier.get(result.baseTier)[0] : index === landing ? winnerEntry : decoy;
          return <div key={index} className={`star-draw-slot back-${entry.tier}`} hidden>
            <span className={index === landing && upgraded && !finished ? "solo-tier-change" : undefined} style={{position:"absolute",inset:0}}><StarCardBack entry={entry} /></span>
            {index === landing && <img hidden ref={winnerFace} src={`/constellations/${winnerEntry.id}.webp`} alt="" />}
          </div>;
        })}
      </div>
      {finished && <div className="star-burst" aria-hidden="true">
        {Array.from({ length: sparks }, (_, i) => <i key={i} style={{"--direction": `${360*i/sparks}deg`, "--delay": `${i%3*55}ms`, "--reach": `${72 + i%5*16}px`}} />)}
      </div>}
      </div>
      <div className="star-draw-caption" aria-live="polite">
        {finished && result && <>
          <small>{result.tierName} · {result.free ? "免費觀星" : "星卡抽取"}</small>
          <h2>{result.constellationName}</h2>
          {result.duplicate && <p>{result.summary}</p>}
          {result.details && <p className="draw-lore">{result.details}</p>}
          <small>碎片 {result.fragments} / {result.need}{result.dustDelta > 0 && ` · +${result.dustDelta} 星塵`}{result.bonusStars > 0 && ` · 回饋 ${result.bonusStars} 顆星星`}</small>
        </>}
      </div>
      <button className="star-draw-action" type="button" disabled={!result} onClick={advance}>{finished ? "收下星光" : result ? "略過動畫" : "抽取中…"}</button>
      {finished && onRepeat && <button className="star-draw-action" type="button" disabled={!canRepeat} onClick={onRepeat}>再抽一次 · {repeatCost} 星</button>}
    </dialog>
  );
}
