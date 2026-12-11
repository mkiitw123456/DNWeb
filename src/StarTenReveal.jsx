import { useEffect, useRef, useState } from "react";
import { createReelPainter, rankOf } from "./ten-reel-canvas.js";
import { playSound } from "./sounds.js";
import { constellationById } from "../shared/constellation-catalog.js";
import "./ten-reels.css";

// 开箱状态机阶段
const STAGE = {
  CHARGING: "charging",
  COVERED: "covered",
  REVEALING: "revealing",
  CLIMAX: "climax",
  SETTLE: "settle",
};

// 五段时长（毫秒），后续保底 / 限时卡池挂在这套流程上只改这里与数据
const TIMING = {
  charge: 600, // 酝酿：压暗 + 星点汇聚
  covered: 1000, // 盖卡预兆：浮入 + 稀有度微光
  climax: 1200, // 高潮特写：最高稀有卡定格
  settle: 1500, // 结算：汇总面板
};

// 翻牌间隔按稀有度分档：普通 / 稀有 / 傳說 / 上古，金红顿挫
const REVEAL_INTERVAL = [300, 550, 700, 850];

function enrich(result) {
  const cards = (result?.cards ?? []).map((c, i) => {
    const entry = constellationById.get(c.constellationId);
    const rank = rankOf(entry);
    return { ...c, entry, rank, index: i };
  });
  // 低稀有先翻，金红压后做高潮
  const order = cards.map((c) => c.index).sort((a, b) => cards[a].rank - cards[b].rank);
  const revealAt = new Array(cards.length).fill(0);
  let t = TIMING.charge + TIMING.covered;
  order.forEach((pos) => {
    revealAt[pos] = t;
    t += REVEAL_INTERVAL[cards[pos].rank];
  });
  cards.forEach((c, i) => { c.revealAt = revealAt[i]; });
  const climaxStart = t;
  const settleStart = climaxStart + TIMING.climax;
  const top = cards.reduce((m, c) => (c.rank > (m?.rank ?? -1) ? c : m), null);
  return { cards, order, revealAt, climaxStart, settleStart, top };
}

export default function StarTenReveal({ result, onDone, onRepeat, canRepeat, repeatCost }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const audio = useRef(null);
  const state = useRef({ skip: false, redraw: null });
  const [opened, setOpened] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  useEffect(() => {
    if (!result?.cards?.length) return;
    const surface = canvas.current;
    const paint = createReelPainter(surface.getContext("2d"));
    const pictures = new Map();
    const controller = new AbortController();
    audio.current = controller;
    const cue = (kind) => playSound(kind, controller.signal);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();

    let idleTimer, settled = false;
    let frame, lastCount = 0, active = true;
    let lastStage = "";

    const enriched = enrich(result);
    const { cards, revealAt, climaxStart, settleStart, top } = enriched;
    const topIndex = top ? top.index : -1;

    function schedule() {
      clearTimeout(idleTimer);
      if (active && !document.hidden && !frame) frame = requestAnimationFrame(draw);
    }

    function loadPictures() {
      for (const card of cards) {
        if (pictures.has(card.constellationId)) continue;
        const image = new Image();
        pictures.set(card.constellationId, image);
        image.onload = schedule;
        image.src = "/constellations/" + card.constellationId + ".webp";
      }
    }
    loadPictures();

    function stageAt(ms) {
      if (ms < TIMING.charge) return STAGE.CHARGING;
      if (ms < TIMING.charge + TIMING.covered) return STAGE.COVERED;
      if (ms < climaxStart) return STAGE.REVEALING;
      if (ms < settleStart) return STAGE.CLIMAX;
      return STAGE.SETTLE;
    }

    function phaseOf(ms, stageName) {
      switch (stageName) {
        case STAGE.CHARGING:
          return clip01(ms / TIMING.charge);
        case STAGE.COVERED:
          return clip01((ms - TIMING.charge) / TIMING.covered);
        case STAGE.CLIMAX:
          return clip01((ms - climaxStart) / TIMING.climax);
        case STAGE.SETTLE:
          return 1;
        default:
          return clip01((ms - TIMING.charge - TIMING.covered) / (climaxStart - TIMING.charge - TIMING.covered));
      }
    }

    function draw(now) {
      frame = 0;
      const seconds = (now - start) / 1000;
      const ms = seconds * 1000;
      const instant = reduced.matches || state.current.skip;
      const stageName = settled || instant ? STAGE.SETTLE : stageAt(ms);

      if (stageName !== lastStage) {
        lastStage = stageName;
        // 阶段进入音效：高潮特写按最高稀有度给排面
        if (stageName === STAGE.CLIMAX && top && top.rank >= 1) {
          cue(top.rank === 3 ? "reelAncient" : "jackpot");
        }
      }

      const portrait = surface.clientWidth < surface.clientHeight;
      const width = portrait ? 516 : 1280;
      const height = portrait ? 1540 : 720;
      const scale =
        Math.min(surface.clientWidth / width, surface.clientHeight / height) *
        Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      if (surface.width !== w || surface.height !== h) {
        surface.width = w;
        surface.height = h;
      }

      const revealCount = instant || settled
        ? cards.length
        : cards.filter((c) => ms >= revealAt[c.index]).length;

      const count = paint({
        stage: stageName,
        phase: phaseOf(ms, stageName),
        cards,
        pictures,
        portrait,
        cue,
        clock: seconds,
        revealCount,
        topIndex,
        revealed: settled || instant,
      });

      if (count !== lastCount) {
        lastCount = count;
        setOpened(count);
      }

      if (stageName === STAGE.SETTLE) {
        if (!settled) {
          settled = true;
          setDone(true);
        }
        if (!reduced.matches) idleTimer = setTimeout(schedule, 50);
      } else if (!instant) {
        schedule();
      }
    }

    state.current.redraw = schedule;
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    schedule();

    return () => {
      controller.abort();
      active = false;
      state.current.redraw = null;
      cancelAnimationFrame(frame);
      clearTimeout(idleTimer);
      document.removeEventListener("visibilitychange", schedule);
      observer.disconnect();
      reduced.removeEventListener("change", schedule);
      for (const image of pictures.values()) image.onload = null;
    };
  }, [result]);

  function advance() {
    if (done) return onDone();
    audio.current?.abort();
    state.current.skip = true;
    state.current.redraw?.();
  }

  const enriched = enrich(result);
  const newCount = enriched.cards.filter((c) => !c.duplicate && c.fragments === c.need).length;
  const dustDelta = result?.dustDelta ?? 0;
  const bonusStars = result?.bonusStars ?? 0;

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
      {!result && <div className="ten-waiting" aria-hidden="true">✧</div>}
      <footer>
        <span role="status">
          {!result ? "正在抽取星卡…" : done
            ? `${result?.summary ?? ""}${newCount ? ` · 新點亮 ${newCount} 座` : ""}${dustDelta ? ` · 星塵 ${dustDelta > 0 ? "+" : ""}${dustDelta}` : ""}${bonusStars ? ` · 回饋 ${bonusStars} 星` : ""}`
            : ""}
        </span>
        <button
          className="star-draw-action"
          type="button"
          disabled={!done && state.current.skip}
          onClick={advance}
        >
          {done ? "收下星光" : state.current.skip ? "抽取中…" : "略過動畫"}
        </button>
        {done && onRepeat && (
          <button className="star-draw-action" type="button" disabled={!canRepeat} onClick={onRepeat}>
            再抽一次 · {repeatCost} 星
          </button>
        )}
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

function clip01(v) {
  return Math.min(1, Math.max(0, v));
}
