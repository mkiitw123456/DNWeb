import { frameGate, rendered, prefs } from "./frameRate.js";

import { route, positionKey } from "../shared/plaza.js";
import { canWalk, spot, validSpot, size } from "../shared/estate.js";
import { backdrop } from "./rooms.js";
import { avatar, prop } from "./estateArt.js";

export function startTown(el, people, self, move, ready, state) {
  const sprites = new Map();
  let left = 0,
    top = 0,
    scale = 1,
    key,
    visible = false,
    frameId,
    last,
    marker,
    hover;
  const due = frameGate(),
    map = document.createElement("canvas"),
    surface = document.createElement("canvas");
  const c = surface.getContext("2d", { alpha: false }),
    props = new Map();
  el.append(surface);
  function position(e) {
    const rect = surface.getBoundingClientRect();
    return {
      x: left + ((e.clientX - rect.left) * map.width) / rect.width,
      y: top + ((e.clientY - rect.top) * map.height) / rect.height,
    };
  }
  function onHover(e) {
    if (!state.current.picking) return;
    const p = position(e);
    hover = [p.x, p.y];
  }
  function onDown(e) {
    if (!e.isPrimary || e.button !== 0) return;
    const p = position(e);
    const { room, house, picking, select } = state.current;
    const u = people.get(self.current);
    if (!house || !u || u.room !== room) return;
    if (picking) {
      select(spot(p.x, p.y, house.levels[room]));
      return;
    }
    const obj = house.items
      .filter(
        (i) =>
          i.room === room &&
          Math.abs(i.x - p.x) < 16 &&
          p.y >= i.y - 24 &&
          p.y <= i.y + 9,
      )
      .sort((a, b) => b.y - a.y)[0];
    if (obj) {
      select(obj);
      return;
    }
    const occupied = new Set(
      [...people.values()]
        .filter((v) => !v.offline && v.room === room && v.id !== u.id)
        .map((v) => positionKey(v.x, v.y)),
    );
    const path = route(u.x, u.y, p.x, p.y, occupied, (x, y) =>
      canWalk(house, room, x, y),
    );
    if (path.length && move(...path.at(-1)))
      marker = { p: path.at(-1), at: performance.now() };
  }
  // Cache each static sprite once per orientation, retaining depth order.
  function furniture(obj, now) {
    if (obj.crop)
      return prop(c, obj.sku, obj.x, obj.y, obj.flip, obj.crop, now);
    const code = obj.sku + (obj.flip ? "-flip" : "");
    let tile = props.get(code);
    if (!tile) {
      tile = document.createElement("canvas");
      tile.width = 64;
      tile.height = 80;
      prop(tile.getContext("2d"), obj.sku, 32, 60, obj.flip);
      props.set(code, tile);
    }
    c.drawImage(tile, obj.x - 32, obj.y - 60);
  }
  function update(t, dt) {
    const { room, house, ghosts, picking, target, flip, trial, offset } =
      state.current;
    if (!house) return;
    const level = house.levels[room],
      { w, h } = size(level),
      now = Date.now() + offset;
    const sceneKey = room + level + prefs().christmas;
    if (key !== sceneKey) {
      left = -40 * level;
      top = -24 * level;
      map.width = 480 + 80 * level;
      map.height = 270 + 45 * level;
      scale = map.width <= 640 ? 2 : 1;
      surface.width = map.width * scale;
      surface.height = map.height * scale;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.imageSmoothingEnabled = false;
      const bg = map.getContext("2d");
      bg.translate(-left, -top);
      backdrop(bg, room, level);
      marker = null;
      key = sceneKey;
      hover = null;
    }

    c.drawImage(map, 0, 0);
    c.save();
    c.translate(-left, -top);
    if (room === "hall") {
      const y = 170 - h / 2;
      for (let i = 0; i < 12; i++) {
        const a = Math.floor(12 + 7 * Math.sin(i * 7 + t / 130));
        c.fillStyle = i % 2 ? "#f26632" : "#ff9131";
        c.fillRect(222 + 3 * i, y - a - 1, 3, a);
        c.fillStyle = "#ffdf58";
        c.fillRect(
          222 + 3 * i,
          y - 1 - Math.floor(a / 2),
          3,
          Math.floor(a / 2),
        );
      }
      const g = c.createRadialGradient(240, y - 8, 1, 240, y - 8, 50);
      g.addColorStop(0, "#ffb21c55");
      g.addColorStop(1, "#ff911000");
      c.fillStyle = g;
      c.fillRect(190, y - 58, 100, 100);
    }
    if (picking) {
      for (let a = 240 - w / 2; a < 240 + w / 2; a += 32)
        for (let b = 170 - h / 2; b < 170 + h / 2; b += 24) {
          c.fillStyle = validSpot(house, room, picking.id, a + 16, b + 12)
            ? "#c7ffdf46"
            : "#80002f70";
          c.fillRect(a, b, 31, 23);
        }
    }
    if (marker && t - marker.at < 600) {
      c.strokeStyle = "#ffecaf";
      c.beginPath();
      c.ellipse(...marker.p, 10, 4, 0, 0, Math.PI * 2);
      c.stroke();
    }
    const layers = [];
    for (const obj of house.items) {
      if (obj.room !== room || obj.id === picking?.id) continue;
      layers.push([
        obj.sku === "rug" ? -600 : obj.y,
        () => furniture(obj, now),
      ]);
    }
    for (const [id, s] of sprites)
      if (
        people.get(id)?.room !== room ||
        (!ghosts && people.get(id)?.offline)
      ) {
        s.tag.remove();
        sprites.delete(id);
      }
    for (const u of people.values()) {
      if (u.room !== room || (u.offline && !ghosts)) continue;
      let s = sprites.get(u.id);
      if (!s) {
        const tag = document.createElement("div"),
          label = document.createElement("span"),
          bubble = document.createElement("div");
        tag.className = "town-tag";
        label.textContent = u.name;
        if (u.id === self.current) label.className = "town-me";
        tag.append(bubble, label);
        el.append(tag);
        s = { tag, bubble, x: u.x, y: u.y, tx: u.x, ty: u.y, path: [], dir: 1 };
        sprites.set(u.id, s);
      }
      if (s.offline !== !!u.offline) {
        s.offline = !!u.offline;
        s.shadow = null;
        s.tag.classList.toggle("offline", s.offline);
        s.tag.lastChild.textContent = u.name + (s.offline ? " · 離線" : "");
        s.x = s.tx = u.x;
        s.y = s.ty = u.y;
        s.path = [];
      }
      if (s.tx !== u.x || s.ty !== u.y || s.rev !== house.version) {
        s.tx = u.x;
        s.ty = u.y;
        s.rev = house.version;
        const [a, b] = s.path[0] || [s.x, s.y];
        s.path = [
          ...s.path.slice(0, 1),
          ...route(a, b, u.x, u.y, new Set(), (x, y) =>
            canWalk(house, room, x, y),
          ),
        ];
      }
      let step = Math.min(dt, 100) * 0.085;
      while (s.path.length && step > 0) {
        const [a, b] = s.path[0],
          dx = a - s.x,
          dy = b - s.y,
          d = Math.hypot(dx, dy);
        if (dx) s.dir = Math.sign(dx);
        if (d <= step) {
          s.x = a;
          s.y = b;
          s.path.shift();
          step -= d;
        } else {
          s.x += (dx / d) * step;
          s.y += (dy / d) * step;
          break;
        }
      }
      const frame = s.path.length ? 1 + (Math.floor(t / 135) % 2) : 0;
      layers.push([
        u.offline ? -500 : s.y,
        () => {
          c.save();
          c.translate(
            Math.round(s.x * scale) / scale - 20,
            Math.round(s.y * scale) / scale - 42,
          );
          c.fillStyle = "#301e3955";
          c.fillRect(10, 40, 20, 4);
          if (frame === 1) c.translate(0, -1);
          if (u.offline) {
            if (!s.shadow) {
              s.shadow = document.createElement("canvas");
              s.shadow.width = 42;
              s.shadow.height = 48;
              const g = s.shadow.getContext("2d");
              g.translate(1, 4);
              avatar(g, u.wear, 0, s.dir);
              const image = g.getImageData(0, 0, 42, 48),
                pixels = image.data;
              for (let j = 0; j < pixels.length; j += 4)
                pixels[j] =
                  pixels[j + 1] =
                  pixels[j + 2] =
                    pixels[j] * 0.299 +
                    pixels[j + 1] * 0.587 +
                    pixels[j + 2] * 0.114;
              g.putImageData(image, 0, 0);
            }
            c.globalAlpha = 0.66;
            c.drawImage(s.shadow, -1, -4);
            c.restore();
            return;
          }
          avatar(
            c,
            u.id === self.current && trial ? trial : u.wear,
            frame,
            s.dir,
            t + String(u.id).charCodeAt(0) * 87 + String(u.id).length * 431,
          );
          c.restore();
        },
      ]);
      if (s.labelX !== s.x || s.labelY !== s.y || s.key !== key) {
        s.labelX = s.x;
        s.labelY = s.y;
        s.key = key;
        const x = Math.max(9, Math.min(91, (100 * (s.x - left)) / map.width));
        s.tag.style.translate =
          x + "cqw " + (100 * (s.y - top - 46)) / map.width + "cqw";
      }
      const hidden = !(u.until > now - offset);
      if (s.bubble.hidden !== hidden) s.bubble.hidden = hidden;
      if (!s.bubble.hidden && s.last !== u.until) {
        s.last = u.until;
        s.bubble.textContent = u.text;
      }
      const below = s.y - top < 123 && !hidden;
      if (s.below !== below) {
        s.below = below;
        s.tag.classList.toggle("below", below);
      }
    }
    layers.sort((a, b) => a[0] - b[0]).forEach((l) => l[1]());
    for (let i = 0; i < 32; i++) {
      c.fillStyle =
        "rgba(255,235,155," + (0.42 + 0.4 * Math.sin(t / 420 + i)) + ")";
      c.fillRect(
        Math.floor(((i * 71 + t * 0.004) % map.width) + left),
        Math.floor(
          top +
            20 +
            ((i * 41) % (map.height - 40)) +
            6 * Math.sin(i + t * 0.001),
        ),
        2,
        2,
      );
    }
    if (picking && (target || hover)) {
      const [x, y] = target || spot(...hover, level);
      c.fillStyle = validSpot(house, room, picking.id, x, y)
        ? "#43fa9da1"
        : "#ee3655ab";
      c.fillRect(x - 16, y - 12, 31, 23);
      c.globalAlpha = 0.86;
      prop(c, picking.sku, x, y, flip);
      c.globalAlpha = 1;
    }
    c.restore();
    rendered("宅邸");
  }
  function loop(t) {
    if (due(t, last === undefined)) {
      update(t, last === undefined ? 0 : t - last);
      last = t;
    }
    frameId = requestAnimationFrame(loop);
  }
  function sync() {
    cancelAnimationFrame(frameId);
    last = undefined;
    if (visible && !document.hidden) frameId = requestAnimationFrame(loop);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer.observe(el);
  document.addEventListener("visibilitychange", sync);
  surface.addEventListener("pointermove", onHover);
  surface.addEventListener("pointerdown", onDown);
  ready();
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", sync);
    cancelAnimationFrame(frameId);
    surface.removeEventListener("pointermove", onHover);
    surface.removeEventListener("pointerdown", onDown);
    surface.remove();
    for (const s of sprites.values()) s.tag.remove();
  };
}
