import Phaser from "phaser";
import { route } from "../shared/plaza.js";
import { canWalk, spot, validSpot, size } from "../shared/estate.js";
import { backdrop } from "./rooms.js";
import { avatar, prop } from "./estateArt.js";

export function startTown(el, people, self, move, ready, state) {
  const sprites = new Map();
  let surface,
    map,
    key,
    alive = true,
    marker,
    hover;
  function create() {
    surface = this.textures.createCanvas("scene", 480, 270);
    this.add.image(0, 0, "scene").setOrigin(0);
    map = document.createElement("canvas");
    map.width = 480;
    map.height = 270;
    this.input.on("pointermove", (p) => {
      hover = [p.x, p.y];
    });
    this.input.on("pointerdown", (p) => {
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
          .filter((v) => v.room === room && v.id !== u.id)
          .map((v) => 480 * v.y + v.x),
      );
      const path = route(u.x, u.y, p.x, p.y, occupied, (x, y) =>
        canWalk(house, room, x, y),
      );
      if (path.length && move(...path.at(-1)))
        marker = { p: path.at(-1), at: this.time.now };
    });
    ready();
  }
  function update(t, dt) {
    if (!alive || !surface) return;
    const { room, house, picking, target, flip, trial, offset } = state.current;
    if (!house) return;
    const level = house.levels[room],
      { w, h } = size(level),
      now = Date.now() + offset;
    if (key !== room + level) {
      backdrop(map.getContext("2d"), room, level);
      key = room + level;
      hover = null;
    }
    const c = surface.context;
    c.drawImage(map, 0, 0);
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
        obj.sku === "rug" ? 0 : obj.y,
        () => prop(c, obj.sku, obj.x, obj.y, obj.flip, obj.crop, now),
      ]);
    }
    for (const [id, s] of sprites)
      if (people.get(id)?.room !== room) {
        s.tag.remove();
        sprites.delete(id);
      }
    for (const u of people.values()) {
      if (u.room !== room) continue;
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
      if (s.path.length) {
        const [a, b] = s.path[0],
          dx = a - s.x,
          dy = b - s.y,
          d = Math.hypot(dx, dy),
          step = Math.min(dt, 65) * 0.085;
        if (dx) s.dir = Math.sign(dx);
        if (d <= step) {
          s.x = a;
          s.y = b;
          s.path.shift();
        } else {
          s.x += (dx / d) * step;
          s.y += (dy / d) * step;
        }
      }
      const frame = s.path.length ? 1 + (Math.floor(t / 135) % 2) : 0;
      layers.push([
        s.y,
        () => {
          c.save();
          c.translate(Math.round(s.x) - 20, Math.round(s.y) - 42);
          c.fillStyle = "#301e3955";
          c.fillRect(10, 40, 20, 4);
          if (frame === 1) c.translate(0, -1);
          avatar(
            c,
            u.id === self.current && trial ? trial : u.wear,
            frame,
            s.dir,
          );
          c.restore();
        },
      ]);
      s.tag.style.left = Math.max(9, Math.min(91, s.x / 4.8)) + "%";
      s.tag.style.top = (s.y - 43) / 2.7 + "%";
      s.bubble.hidden = !(u.until > Date.now());
      if (!s.bubble.hidden && s.last !== u.until) {
        s.last = u.until;
        s.bubble.textContent = u.text;
      }
      s.tag.classList.toggle("below", s.y < 123 && !s.bubble.hidden);
    }
    layers.sort((a, b) => a[0] - b[0]).forEach((l) => l[1]());
    for (let i = 0; i < 32; i++) {
      c.fillStyle =
        "rgba(255,235,155," + (0.42 + 0.4 * Math.sin(t / 420 + i)) + ")";
      c.fillRect(
        Math.floor((i * 71 + t * 0.004) % 480),
        Math.floor(20 + ((i * 41) % 230) + 6 * Math.sin(i + t * 0.001)),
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
    surface.refresh();
  }
  const game = new Phaser.Game({
    parent: el,
    type: Phaser.CANVAS,
    width: 480,
    height: 270,
    pixelArt: true,
    audio: { noAudio: true },
    banner: false,
    fps: { target: 30, forceSetTimeOut: true },
    scene: { create, update },
  });
  return () => {
    alive = false;
    for (const s of sprites.values()) s.tag.remove();
    game.destroy(true);
  };
}
