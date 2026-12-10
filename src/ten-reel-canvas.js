import { constellationById } from "../shared/constellation-catalog.js";

// 稀有度排序：普通 0 / 稀有 1 / 傳說 2 / 上古 3
export const TIER_RANK = { common: 0, rare: 1, legend: 2, ancient: 3 };
const colors = ["#8bc7ff", "#f3cd83", "#ff878e", "#7ff5dd"];
const levels = ["藍卡", "金卡", "紅卡", "上古"];
const tiers = ["common", "rare", "legend", "ancient"];
const clip = (x) => Math.min(1, Math.max(0, x));

export function tierColor(tier) {
  return colors[TIER_RANK[tier] ?? 0];
}

export function rankOf(entry) {
  return TIER_RANK[entry?.tier] ?? 0;
}

export function createReelPainter(c) {
  // Engrave the dial once. Each card rotates the same geometry around itself.
  const dial = new Path2D();
  for (const radius of [86, 96, 100]) {
    dial.moveTo(radius, 0);
    dial.arc(0, 0, radius, 0, 2 * Math.PI);
  }
  for (let tick = 0; tick < 72; tick++) {
    const angle = (tick * Math.PI) / 36;
    const inner = tick % 6 === 0 ? 87 : 93;
    dial.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    dial.lineTo(Math.cos(angle) * 98, Math.sin(angle) * 98);
  }

  function illuminatedDial(clock, color, rank, active) {
    c.save();
    const glow = c.createRadialGradient(0, 0, 18, 0, 0, 151);
    glow.addColorStop(0, color + "78");
    glow.addColorStop(0.62, color + "56");
    glow.addColorStop(1, color + "00");
    c.globalAlpha = active ? 1 : 0.25;
    c.fillStyle = glow;
    c.fillRect(-114, -106, 228, 212);
    c.globalAlpha = active ? 0.88 : 0.34;
    c.strokeStyle = color;
    c.rotate(clock * 0.18);
    c.stroke(dial);
    if (active && rank >= 1) {
      c.rotate(-clock * 0.45);
      c.beginPath();
      c.ellipse(0, 0, 110, 68, -0.35, 0, Math.PI * 2);
      if (rank >= 2) c.ellipse(0, 0, 110, 68, 1.1, 0, Math.PI * 2);
      if (rank === 3) {
        for (let i = 0; i <= 6; i++) {
          const angle = (i * Math.PI) / 3;
          const x = 103 * Math.cos(angle), y = 103 * Math.sin(angle);
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
      }
      c.stroke();
    }
    c.restore();
  }

  function revealStars(age, rank, color) {
    const duration = 0.85 + rank * 0.16;
    if (age < 0 || age >= duration) return;
    const progress = age / duration;
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.globalAlpha = (1 - progress) ** 0.7;
    const count = 10 + rank * 8;
    for (let i = 0; i < count; i++) {
      const phase = clip((progress - (i % 3) * 0.055) / 0.89);
      if (!phase) continue;
      const a = i * 2.4;
      const reach = 70 + (i % 7) * 10;
      const radius = reach * (1 - (1 - phase) ** 2);
      const tail = reach * (1 - (1 - Math.max(0, phase - 0.1)) ** 2);
      c.beginPath();
      c.moveTo(Math.cos(a) * tail, Math.sin(a) * tail);
      c.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
      c.lineWidth = 1.4 + rank * 0.35;
      c.stroke();
      const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
      const r = (2 + (i % 3)) * (1 - progress * 0.55);
      c.beginPath();
      c.moveTo(x, y - r * 1.8);
      c.lineTo(x + r * 0.38, y - r * 0.32);
      c.lineTo(x + r, y);
      c.lineTo(x + r * 0.32, y + r * 0.32);
      c.lineTo(x, y + r * 1.8);
      c.lineTo(x - r * 0.32, y + r * 0.32);
      c.lineTo(x - r, y);
      c.lineTo(x - r * 0.32, y - r * 0.32);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  function rect(x, y, w, h, r, fill, stroke) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }

  function label(str, x, y, size, color, align = "left") {
    c.textAlign = align;
    c.fillStyle = color;
    c.font = size + 'px "Microsoft JhengHei", sans-serif';
    c.fillText(str, x, y);
  }

  function back(x, y, entry, rank) {
    const col = colors[rank];
    c.save();
    c.translate(x, y);
    const g = c.createLinearGradient(-65, -90, 65, 90);
    g.addColorStop(0, "#24334a");
    g.addColorStop(0.48, "#101a30");
    g.addColorStop(1, "#26364c");
    rect(-61, -83, 122, 166, 7, g, col);
    rect(-56, -78, 112, 156, 5, null, col + "88");
    c.strokeStyle = col + "80";
    c.beginPath();
    c.ellipse(0, 0, 43, 55, -0.28, 0, 2 * Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 38, 0, 2 * Math.PI);
    c.stroke();
    const pts = entry.starMap.map(([a, b]) => [(a - 0.5) * 78, (b - 0.5) * 88]);
    c.beginPath();
    pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.strokeStyle = col;
    c.stroke();
    for (const [px, py] of pts) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(px, py, 2.8, 0, 7);
      c.fill();
    }
    label("✦", 0, -60, 10, col, "center");
    label("✧", 0, 72, 12, col, "center");
    c.restore();
  }

  const previousTimes = [];
  const revealSounds = ["reelBlue", "reelGold", "reelRed", "reelAncient"];

  // 伪随机背景星点（固定种子，避免每帧跳动）
  const stars = Array.from({ length: 170 }, (_, k) => {
    const x = (k * 793) % 1280;
    const y = (k * k * 53) % 720;
    return [x, y, k % 5 ? "#899bb459" : "#d5dbfc9a"];
  });

  function drawBackground(clock, stage, phase) {
    const bg = c.createRadialGradient(630, 340, 20, 630, 340, 780);
    bg.addColorStop(0, "#1b3049");
    bg.addColorStop(1, "#080d1a");
    c.fillStyle = bg;
    c.fillRect(0, 0, 1280, 720);
    // 酝酿阶段：星点向中央汇聚；其余阶段保持散布
    const gather = stage === "charging" ? 1 - phase : 0;
    for (const [sx, sy, col] of stars) {
      const x = sx + (630 - sx) * gather;
      const y = sy + (340 - sy) * gather;
      c.fillStyle = col;
      c.fillRect(x, y, 1.4, 1.4);
    }
    // 酝酿压暗
    if (stage === "charging") {
      const dim = c.createLinearGradient(0, 0, 0, 720);
      dim.addColorStop(0, `rgba(4,8,16,${0.55 * phase})`);
      dim.addColorStop(1, `rgba(4,8,16,${0.75 * phase})`);
      c.fillStyle = dim;
      c.fillRect(0, 0, 1280, 720);
    }
  }

  function cardFrame(x, y, entry, rank, face, picture, clock, opts = {}) {
    const color = colors[rank];
    const { revealedAge, isNew, dimmed } = opts;
    c.save();
    if (dimmed) c.globalAlpha = 0.25;
    rect(x, y, 230, 258, 10, "#101c2ddf", face ? color + "82" : "#47546b88");
    c.save();
    c.beginPath();
    c.roundRect(x + 2, y + 2, 226, 212, 8);
    c.clip();
    c.translate(x + 115, y + 108);
    const bloom = face && revealedAge !== undefined ? 0.55 + 0.45 * clip(revealedAge / 0.4) : 1;
    c.scale(bloom, bloom);
    illuminatedDial(clock, color, rank, true);
    if (face && picture?.naturalWidth) {
      const sw = Math.min(picture.width, (picture.height * 122) / 172);
      const sh = (sw * 172) / 122;
      c.drawImage(
        picture,
        (picture.width - sw) / 2,
        (picture.height - sh) / 2,
        sw,
        sh,
        -61, -86, 122, 172,
      );
    } else {
      back(0, 0, entry, rank);
    }
    c.restore();
    // 名称 / 等级
    if (face) {
      label(entry.name, x + 14, y + 239, 18, "#f2f1ea");
      label(levels[rank], x + 215, y + 238, 13, color, "right");
      if (isNew) {
        rect(x + 150, y + 218, 66, 24, 6, "#c9a75c");
        label("NEW", x + 183, y + 235, 13, "#1a1405", "center");
      }
    } else {
      label("✧", x + 14, y + 239, 16, "#8190a8");
    }
    c.restore();
  }

  return function paint(frame) {
    const {
      stage, phase, cards, pictures, portrait, cue, clock, revealCount, topIndex, revealed,
    } = frame;
    const ms = clock * 1000; // revealAt / 阶段时长均为毫秒，这里统一换算
    const width = portrait ? 516 : 1280;
    const height = portrait ? 1540 : 720;
    c.save();
    c.scale(c.canvas.width / width, c.canvas.height / height);

    drawBackground(clock, stage, phase);
    label("DDStar  /  觀星台", 36, 37, 16, "#a8b8cf");
    label("星卡十連抽", 34, 80, 32, "#f2eee5");

    const columns = portrait ? 2 : 5;
    const stepX = portrait ? 244 : 244;
    const startX = portrait ? 21 : 36;
    const stepY = 279;

    // 音效跨帧检测：越过揭晓时刻即触发对应稀有度音
    if (cue) {
      cards.forEach((card, i) => {
        const prev = previousTimes[i] ?? -Infinity;
        previousTimes[i] = ms;
        if (prev < card.revealAt && ms >= card.revealAt) cue(revealSounds[card.rank]);
      });
    }

    let opened = 0;
    cards.forEach((card, i) => {
      const entry = card.entry || constellationById.get(card.constellationId);
      const rank = card.rank;
      const x = startX + (i % columns) * stepX;
      const y = 110 + Math.floor(i / columns) * stepY;
      const face = revealed || (stage === "revealing" || stage === "climax" || stage === "settle"
        ? ms >= card.revealAt
        : false);
      if (face) opened++;

      const picture = pictures.get(entry?.id);
      const revealedAge = face ? (revealed ? 1 : Math.max(0, (ms - card.revealAt) / 1000)) : undefined;
      const isNew = !card.duplicate && card.fragments === card.need;

      if (stage === "covered") {
        // 盖卡浮入 + 稀有度边框呼吸微光
        const lift = (1 - phase) * 18;
        c.save();
        c.globalAlpha = phase;
        c.translate(0, lift);
        const pulse = 0.35 + 0.3 * Math.sin(clock * 4 + i);
        rect(x, y, 230, 258, 10, "#101c2ddf", colors[rank] + Math.round(pulse * 255).toString(16).padStart(2, "0"));
        c.save();
        c.beginPath();
        c.roundRect(x + 2, y + 2, 226, 212, 8);
        c.clip();
        c.translate(x + 115, y + 108);
        illuminatedDial(clock, colors[rank], rank, true);
        back(0, 0, entry, rank);
        c.restore();
        label("✧", x + 14, y + 239, 16, "#8190a8");
        c.restore();
        return;
      }

      if (stage === "climax") {
        if (i === topIndex) {
          // 特写由下面单独绘制
          return;
        }
        cardFrame(x, y, entry, rank, face, picture, clock, { revealedAge, isNew, dimmed: true });
        return;
      }

      cardFrame(x, y, entry, rank, face, picture, clock, { revealedAge, isNew });
      if (face) revealStars(revealedAge, rank, colors[rank]);
    });

    // 高潮特写：最高稀有卡聚焦居中
    if (stage === "climax" && topIndex >= 0) {
      const top = cards[topIndex];
      const entry = top.entry;
      const rank = top.rank;
      const color = colors[rank];
      const picture = pictures.get(entry?.id);
      const shake = rank >= 2 ? Math.sin(clock * 26) * 5 * (rank - 1) : 0;
      c.save();
      c.translate(width / 2 + shake, height / 2 - 10);
      // 光柱
      const beam = c.createLinearGradient(0, -190, 0, 190);
      beam.addColorStop(0, color + "55");
      beam.addColorStop(1, color + "00");
      c.fillStyle = beam;
      c.fillRect(-46, -190, 92, 380);
      const scale = 1.32;
      c.scale(scale, scale);
      rect(-61, -83, 122, 166, 7, "#101c2ddf", color);
      c.save();
      c.beginPath();
      c.roundRect(-58, -80, 116, 160, 6);
      c.clip();
      illuminatedDial(clock, color, rank, true);
      if (picture?.naturalWidth) {
        const sw = Math.min(picture.width, (picture.height * 122) / 172);
        const sh = (sw * 172) / 122;
        c.drawImage(
          picture,
          (picture.width - sw) / 2,
          (picture.height - sh) / 2,
          sw, sh,
          -61, -86, 122, 172,
        );
      } else {
        back(0, 0, entry, rank);
      }
      c.restore();
      revealStars(Math.max(0, (ms - top.revealAt) / 1000), rank, color);
      label(entry.name, 0, 116, 24, "#f2f1ea", "center");
      label(levels[rank], 0, 144, 15, color, "center");
      if (!top.duplicate && top.fragments === top.need) {
        rect(-33, 156, 66, 24, 6, "#c9a75c");
        label("NEW", 0, 173, 13, "#1a1405", "center");
      }
      c.restore();
    }

    label(opened + "  /  10", width - 38, 71, 23, "#e2d5ad", "right");
    c.fillStyle = "#d6ba83";
    c.fillRect(36, height - 35, ((width - 72) * opened) / 10, 2);
    c.restore();
    return opened;
  };
}
