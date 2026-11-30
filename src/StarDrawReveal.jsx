import { useEffect, useRef, useState } from "react";
import PixelConstellation from "./PixelConstellation.jsx";

// Deterministic motes: no Math.random so the animation is reproducible and
// hydration-safe. 16 elements is enough for a dense shimmer without layout cost.
const MOTES = Array.from({ length: 16 }, (_, i) => {
  const seeded = (n) => {
    const v = Math.sin((i + 1) * n) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    angle: Math.round(seeded(12.9898) * 360),
    radius: 88 + Math.round(seeded(78.233) * 108),
    size: 2 + Math.round(seeded(39.425) * 3),
    delay: Math.round(seeded(93.119) * 240),
  };
});

const SIGIL_TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return {
    x1: 100 + Math.cos(a) * 72,
    y1: 100 + Math.sin(a) * 72,
    x2: 100 + Math.cos(a) * 86,
    y2: 100 + Math.sin(a) * 86,
  };
});

export default function StarDrawReveal({ result, entry, onDone }) {
  const [phase, setPhase] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase(3);
      return undefined;
    }
    const timers = [
      window.setTimeout(() => setPhase(1), 680),
      window.setTimeout(() => setPhase(2), 1380),
      window.setTimeout(() => setPhase(3), 1760),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => done.current?.(), phase >= 3 ? 4400 : 5400);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const advance = () => {
    if (phase < 3) setPhase(3);
    else done.current?.();
  };

  const legend = result.tier === "legend";
  return (
    <div
      className={`star-reveal tier-${result.tier} phase-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="觀星結果"
      onClick={advance}
    >
      <div className="star-reveal-sky" aria-hidden="true">
        {MOTES.map((mote, i) => (
          <i
            key={i}
            className="star-reveal-mote"
            style={{
              "--angle": `${mote.angle}deg`,
              "--radius": `${mote.radius}px`,
              "--mote-size": `${mote.size}px`,
              "--mote-delay": `${mote.delay}ms`,
            }}
          />
        ))}
      </div>
      <div className="star-reveal-sigil" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="86" />
          <circle cx="100" cy="100" r="62" />
          <circle cx="100" cy="100" r="30" />
          {SIGIL_TICKS.map((tick, i) => <line key={i} {...tick} />)}
          <path d="M100 62 L138 100 L100 138 L62 100 Z" />
        </svg>
      </div>
      <div className="star-reveal-beam" aria-hidden="true" />
      <div className="star-reveal-flash" aria-hidden="true" />
      <div className="star-reveal-card">
        {entry && <PixelConstellation entry={{ ...entry, lit: true }} />}
        <span className="star-reveal-tier">{legend ? "傳說 · 降臨" : result.tierName}</span>
        <strong className="star-reveal-name">{result.constellationName}</strong>
        <span className="star-reveal-note">{result.summary}</span>
        {result.forced && <span className="star-reveal-pity">保底觸發</span>}
        <button
          type="button"
          className="star-reveal-close"
          onClick={(event) => { event.stopPropagation(); done.current?.(); }}
        >
          收下星光
        </button>
      </div>
    </div>
  );
}
