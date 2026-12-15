import { drawMotion, drawClock, drawCue } from "./drawMotion.js";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createReelPainter } from "./ten-reel-canvas.js";
import "./ten-reels.css";

export default function StarTenReveal({ result, onDone, onRepeat, canRepeat, repeatCost }) {
  const [mode] = useState(drawMotion);
  const dialog = useRef(null);
  const canvas = useRef(null);
  const audio = useRef(null);
  const state = useRef({ cards: null, skip: false, redraw: null });
  const [skipped, setSkipped] = useState(false);
  const [opened, setOpened] = useState(0);
  const [done, setDone] = useState(false);
  useLayoutEffect(() => {
    state.current.cards = result?.cards?.length === 10 ? result.cards : null;
    state.current.redraw?.();
  }, [result]);
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    const surface = canvas.current;
    const paint = createReelPainter(surface.getContext("2d"));
    const pictures = new Map();
    const controller = new AbortController();
    audio.current = controller;
    const cue = kind => drawCue(kind, controller.signal);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const clock = drawClock();
    let idleTimer, settled = false;
    let stop,
      lastCount = 0,
      active = true;
    function schedule() {
      clearTimeout(idleTimer);
      if (active) clock.schedule(draw);
    }
    function draw(now) {
      const seconds = clock.elapsed(now) / 1000;
      const { cards, skip } = state.current;
      if (cards && !stop) {
        // Beyond peak speed, coast by whole slots so the winning card lands exactly in the center.
        const extraSlots = Math.max(0, Math.ceil((seconds - 2.425) * 6.4));
        stop = { extension: extraSlots / 6.4, landing: 12 + extraSlots };
        for (const card of cards) {
          if (pictures.has(card.constellationId)) continue;
          const image = new Image();
          pictures.set(card.constellationId, image);
          image.onload = schedule;
          image.src = "/constellations/" + card.constellationId + ".webp";
        }
      }
      const reduce = mode !== "full" && reduced.matches;
      const instant = reduce || skip;
      const end = 11.5 + (stop?.extension || 0);
      const t = instant || settled ? (cards ? end : 0) : seconds;
      const portrait = surface.clientWidth < surface.clientHeight;
      const width = portrait ? 516 : 1280,
        height = portrait ? 1540 : 720;
      const scale =
        Math.min(surface.clientWidth / width, surface.clientHeight / height) *
        Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale));
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
      }
      const count = paint(
        t,
        stop ?? { extension: Infinity, landing: Infinity },
        cards,
        pictures,
        portrait,
        instant || settled ? undefined : cue,
        reduce ? 0 : seconds,
      );
      if (count !== lastCount) {
        lastCount = count;
        setOpened(count);
      }
      if (cards && t >= end) {
        if (!settled) {
          settled = true;
          setDone(true);
        }
        if (!reduce) idleTimer = setTimeout(schedule, 50);
      } else if (!instant) schedule();
    }
    state.current.redraw = schedule;
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    schedule();
    return () => {
      clock.dispose();
      controller.abort();
      active = false;
      state.current.redraw = null;
      clearTimeout(idleTimer);
      document.removeEventListener("visibilitychange", schedule);
      observer.disconnect();
      reduced.removeEventListener("change", schedule);
      for (const image of pictures.values()) image.onload = null;
      modal.close();
    };
  }, [mode]);
  function advance() {
    if (done) return onDone();
    audio.current?.abort();
    state.current.skip = true;
    setSkipped(true);
    state.current.redraw?.();
  }
  return (
    <dialog
      ref={dialog}
      className="sky-ten"
      aria-label="星卡十連抽"
      onCancel={(e) => {
        e.preventDefault();
        advance();
      }}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <footer>
        <span role="status">{done ? result?.summary : ""}</span>
        <button
          className="star-draw-action"
          type="button"
          disabled={skipped && !done}
          onClick={advance}
        >
          {done ? "收下星光" : skipped ? "抽取中…" : "略過動畫"}
        </button>
        {done && onRepeat && <button className="star-draw-action" type="button" disabled={!canRepeat} onClick={onRepeat}>再抽一次 · {repeatCost} 星</button>}
      </footer>
      <div className="reel-accessible">
        <output>{opened} / 10</output>
        {done &&
          result?.cards?.map((card, i) => (
            <span key={i}>
              {card.constellationName} · {card.tierName}{" "}
            </span>
          ))}
      </div>
    </dialog>
  );
}
