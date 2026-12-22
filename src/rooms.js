import { prefs } from "./frameRate.js";
import { size } from "../shared/estate.js";
import { prop } from "./estateArt.js";
import { village } from "./plazaArt.js";
export function backdrop(c, room, level) {
  const { w, h } = size(level),
    x = 240 - w / 2,
    y = 170 - h / 2;
  const r = (x, y, w, h, t) => {
    c.fillStyle = t;
    c.fillRect(x, y, w, h);
  };
  let seed = 55;
  const n = (m) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * m);
  const line = (x, y, w, h, a, b) => {
    r(x, y, w, h, a);
    r(x + 1, y + 1, w - 2, h - 2, b);
  };
  if (room === "hall") {
    r(x - 180, y - 130, w + 360, h + 200, "#231c32");
    for (let j = y - 122; j < y + h + 60; j += 4)
      for (let i = x - 180; i < x + w + 180; i += 4)
        if (n(6) === 1) r(i, j, 2, 2, "#31233a");
    r(x - 8, y - 66, w + 16, h + 75, "#180f22");
    for (let i = x - 5; i < x + w + 5; i += 8) {
      r(i, y - 62, 8, 66, "#613541");
      r(i, y - 61, 7, 60, n(2) ? "#965442" : "#8a493d");
    }
    for (let j of [-62, -58, -14, -7, 0]) {
      r(x - 7, y + j, w + 14, 6, "#3f2635");
      r(x - 7, y + j, w + 14, 2, "#ba6944");
    }
    for (let i = x; i < x + w; i += 48) r(i, y - 55, 2, 42, "#74392d");
    for (let j = 0; j < h; j += 8) {
      r(x, y + j, w, 8, "#8b4837");
      for (let i = 0; i < w; i += 32) {
        r(
          x + i,
          y + j,
          31,
          7,
          ["#c67d52", "#d58e5a", "#c1784f", "#dc945e"][n(4)],
        );
        r(x + i, y + j, 31, 1, "#f3af73");
        r(x + i + n(11), y + j + 4, 14, 1, "#9b543644");
      }
    }
    for (let side of [-1, 1])
      for (
        let a = 240 + side * (w / 2 - 47);
        Math.abs(a - 240) > 72;
        a -= side * 90
      ) {
        line(a - 20, y - 53, 40, 45, "#372137", "#f8b855");
        line(a - 17, y - 50, 34, 39, "#f6cd82", "#627bad");
        for (let j = 0; j < 20; j++)
          r(a - 15 + n(30), y - 49 + n(31), 1, 1, "#fff7cf");
        r(a - 14, y - 30, 28, 13, "#464977");
        r(a - 1, y - 51, 3, 40, "#633336");
        r(a - 16, y - 34, 33, 3, "#613446");
        for (let k = 0; k < 42; k++)
          for (let side of [-1, 1])
            r(
              a + side * 18 - (side === 1 ? 9 : 0),
              y - 51 + k,
              5 + Math.floor(Math.abs(k - 23) / 5),
              1,
              side === 1 ? "#ac374e" : "#cc4253",
            );
        r(a - 22, y - 12, 44, 4, "#ffa553");
      }
    for (let a of [x + 8, x + w - 10, x + 90, x + w - 92]) {
      r(a - 4, y - 61, 9, 63, "#482537");
      r(a - 3, y - 59, 5, 56, "#784136");
      r(a - 2, y - 58, 1, 53, "#cf8751");
      line(a - 4, y - 35, 9, 14, "#392035", "#ffb53e");
      r(a - 2, y - 33, 5, 9, "#fff8b4");
    }
    for (let i of [x - 7, x + w]) {
      r(i, y - 1, 7, h + 8, "#55303b");
      r(i + 1, y, 2, h + 4, "#ad6244");
    }
    r(x - 7, y + h, w + 14, 6, "#794039");
    r(x - 7, y + h, w + 14, 2, "#f0ab68");
    line(207, y - 55, 66, 58, "#452739", "#65404a");
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 6; i++)
        r(
          208 + i * 11,
          y - 54 + j * 7,
          10,
          6,
          ["#965c50", "#af7260", "#86554f"][n(3)],
        );
    line(217, y - 30, 46, 31, "#4c303a", "#35182a");
    r(202, y - 37, 76, 6, "#673334");
    r(201, y - 39, 78, 3, "#ffc06c");
    line(228, y - 60, 24, 20, "#faba63", "#5c426d");
    r(238, y - 57, 4, 14, "#ffe692");
    r(233, y - 52, 14, 4, "#ffe692");
    r(211, y, 58, 4, "#5c3433");
    for (let i = 0; i < level; i++)
      for (let side of [-1, 1]) {
        const a = 240 + side * 48;
        for (const row of [130 - i * 24, 210 + i * 24]) {
          r(a - 6, row, 12, 2, "#ffce79");
          r(a - 1, row - 4, 2, 10, "#ffce79");
        }
      }
    line(180, 139, 120, 65, "#782342", "#cd5452");
    line(183, 142, 114, 59, "#ffbd74", "#a5324b");
    for (let i = 0; i < 27; i++) {
      const d = Math.abs(13 - i);
      r(220 + d, 158 + i, 41 - 2 * d, 1, "#d77155");
    }
    for (let i = -10; i <= 10; i++) {
      const a = 1 + Math.floor(10 / (1 + Math.abs(i)));
      r(240 - a, 171 + i, a * 2, 1, "#ffce79");
    }
    for (let i of [x + 17, x + w - 17]) prop(c, "pot", i, y - 2);
  } else {
    c.save();
    c.translate(0, y - 122);
    const pad = 40 * level;
    village(c, level);
    if (room === "garden") {
      r(-pad, 0, 480 + 2 * pad, 270 + 45 * level, "#23485964");
      for (let i = 0; i < 90; i++)
        r(
          -pad,
          i,
          480 + 2 * pad,
          1,
          ["#444b83", "#7073ae", "#aca3c5", "#f5b9ba", "#f7d3be"][
            Math.floor(i / 18)
          ],
        );
      for (let i = 0; i < 42; i++)
        r(n(480 + 2 * pad) - pad, n(40), n(4) + 1, 1, "#ffeec6");
      for (let i = -pad; i < 480 + pad; i += 12) {
        const j = 34 + n(19);
        r(i, j, 12, 60, "#235044");
        for (let k = 0; k < 7; k++) {
          const a = i + n(9),
            b = j + n(42);
          for (let dy = -6; dy <= 6; dy++) {
            const dx = Math.round(Math.sqrt(36 - dy * dy));
            r(
              a - dx,
              b + dy,
              dx * 2,
              1,
              dy < -3 ? "#80a95b" : dy < 0 ? "#49895a" : "#34644a",
            );
          }
        }
      }
      for (let i = -pad; i < 480 + pad; i += 36)
        prop(c, (i + pad) % 72 === 0 ? "tree" : "pot", i, 87 + n(14));
    }
    c.restore();
    for (let side of [-1, 1])
      for (let j = 0; j < level; j++) {
        const a = 240 + side * (w / 2 + 43);
        prop(
          c,
          room === "garden"
            ? ["hive", "cart", "mill"][j % 3]
            : ["tree", "lantern", "fountain"][j % 3],
          a,
          y + 45 + j * 49,
        );
      }
    r(x - 6, y - 6, w + 12, h + 12, "#52413a");
    r(x - 4, y - 4, w + 8, h + 8, "#f5c076");
    for (let j = 0; j < h; j += 6)
      for (let i = 0; i < w; i += 8) {
        if (room === "court") {
          r(x + i, y + j, 8, 6, "#b98169");
          r(x + i, y + j, 8, 5, ["#d99b75", "#e3aa80", "#eab17a"][n(3)]);
          if ((i / 8 + j / 6) % 2) r(x + i, y + j, 1, 5, "#ae765d");
        } else {
          r(x + i, y + j, 8, 6, ["#79af58", "#88b757", "#91bb5d"][n(3)]);
          r(x + i + n(5), y + j + n(5), 2, 1, "#bccc66");
        }
      }
    // The promenade and its medallion stay aligned to the gate at every tier.
    if (room === "court") {
      for (let d of [3, 6]) {
        const tint = d === 3 ? "#885846" : "#ffe09b";
        for (let side of [-1, 1]) {
          r(x + d, y + h / 2 + side * (h / 2 - d), w - 2 * d, 2, tint);
          r(240 + side * (w / 2 - d), y + d, 2, h - 2 * d, tint);
        }
      }
      for (let j = y; j < y + h; j += 6)
        for (let i = -2; i < 2; i++)
          r(240 + 12 * i, j, 11, 5, ["#fed196", "#f7c78c", "#f0bc85"][n(3)]);
      if (level > 0) {
        for (let i = -47; i <= 47; i++) {
          const a = Math.round(0.6 * (47 - Math.abs(i)));
          r(240 + i, 170 - a, 1, a * 2 + 1, "#96544a");
          if (a > 2) r(240 + i, 172 - a, 1, a * 2 - 3, "#ffda89");
          if (a > 5) r(240 + i, 175 - a, 1, a * 2 - 9, "#426775");
          const b = Math.floor(18 / (1 + Math.abs(i) * 0.35));
          if (Math.abs(i) < 30) r(240 + i, 170 - b, 1, b * 2 + 1, "#ffdf93");
        }
      }
    } else {
      for (let j = 0; j < h; j += 9)
        for (let a of [-11, 1]) {
          const u = 240 + a + n(3) - 1;
          r(u, y + j, 10, 7, "#6b9048");
          r(u, y + j, 10, 6, "#d3c28b");
          r(u + 1, y + j, 7, 1, "#ffe59a");
        }
      for (let i = 0; i < (w * h) / 800; i++) {
        const u = x + n(w - 6),
          v = y + n(h - 4);
        if (Math.abs(u - 240) < 19) continue;
        r(u, v + 1, 4, 2, "#59954a");
        r(u + 1, v, 2, 2, ["#ffe9a3", "#fff6db", "#ffb9c0"][n(3)]);
      }
    }
    for (let a of [x - 5, x + w + 4])
      for (let j = 0; j < h; j += 18) {
        r(a - 2, y + j, 5, 12, "#864a37");
        r(a - 3, y + j, 7, 3, "#ffd784");
      }
    for (let i = x; i < x + w; i += 16)
      if (Math.abs(i - 240) > 20) {
        line(i - 2, y - 14, 6, 15, "#664037", "#eeaa67");
        r(i - 5, y - 9, 16, 4, "#ae6c47");
      }
    for (let i of [x - 15, x + w + 15])
      for (let j = y + 24; j < y + h; j += 48)
        prop(c, room === "garden" ? "mushroom" : "roses", i, j);
  }

  if (prefs().christmas) {
    const hall = room === "hall";
    const lamps = ["#ffd467", "#fa646e", "#6ceaba", "#fff6ce"];
    if (hall) {
      for (const a of [215, 261]) {
        r(a - 2, y - 32, 6, 12, "#ba263c");
        r(a - 5, y - 24, 8, 5, "#ed5260");
        r(a - 3, y - 33, 8, 4, "#fff3d9");
      }
    } else {
      for (let i = x; i < x + w; i += 8)
        if (Math.abs(i - 240) > 20) r(i, y - 15, 8, 2 + n(3), "#e2f7ff");
      for (let i = x; i < x + w; i += 6) r(i, y + h, 6, 1 + n(4), "#eaf9ff");
    }
    for (let i = 0; i < w; i++) {
      const b =
        y -
        (hall ? 62 : 11) +
        Math.round(Math.sin((i * Math.PI) / 48) ** 2 * 6);
      if (!hall && Math.abs(x + i - 240) < 22) continue;
      r(x + i, b, 1, 2, "#194d40");
      if (i % 8 === 4) {
        r(x + i - 1, b + 2, 3, 3, lamps[Math.floor(i / 8) % 4]);
        r(x + i, b + 2, 1, 1, "white");
      }
    }
    for (const side of [-1, 1]) {
      const a = 240 + side * (w / 2 + 31),
        base = hall ? y + h - 4 : y + 9;
      r(a - 3, base - 15, 7, 16, "#733731");
      for (let j = 0; j < 3; j++) {
        const tip = base - 34 - 12 * j;
        for (let i = 0; i < 26; i++) {
          const span = Math.floor(i * (0.78 - 0.11 * j));
          r(
            a - span,
            tip + i,
            2 * span + 1,
            1,
            i < 6 && !hall
              ? "#e8fbff"
              : i > 22
                ? "#123e37"
                : i % 6 < 3
                  ? "#206f55"
                  : "#237f61",
          );
        }
        for (let k = -2; k <= 2; k++) {
          const b = tip + 18 - k * k;
          r(a + k * 5 - 1, b, 3, 3, lamps[(k + 2 + j) % 4]);
        }
      }
      r(a - 1, base - 65, 3, 11, "#ffcb50");
      r(a - 5, base - 61, 11, 3, "#ffed98");
      for (let k = 0; k < 2; k++) {
        const u = a - 15 + 21 * k;
        r(u, base - 8 + k, 12, 10, k ? "#3c8db4" : "#c03649");
        r(u + 5, base - 10 + k, 2, 12, "#ffdd7a");
        r(u - 1, base - 7 + k, 14, 2, "#ffe699");
      }
    }
  }
}
