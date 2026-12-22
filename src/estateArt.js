import { size, crops, itemFor } from "../shared/estate.js";
function brushes(c) {
  const r = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  function oval(x, y, w, h, color) {
    for (let i = -h; i <= h; i++) {
      const a = Math.round(w * Math.sqrt(1 - (i / h) ** 2));
      r(x - a, y + i, a * 2 + 1, 1, color);
    }
  }
  const box = (x, y, w, h, fill, edge = "#412637") => {
    r(x, y, w, h, edge);
    r(x + 1, y + 1, w - 2, h - 2, fill);
  };
  const star = (x, y, color) => {
    r(x - 2, y, 5, 1, color);
    r(x, y - 3, 1, 7, color);
    r(x - 1, y - 1, 3, 3, color);
  };
  return { r, oval, box, star };
}
export function prop(
  c,
  sku,
  x,
  y,
  flip = false,
  crop = null,
  now = Date.now(),
) {
  c.save();
  c.translate(x, y);
  if (flip) c.scale(-1, 1);
  const { r, oval: o, box: b, star: s } = brushes(c);
  const wood = "#a85b3b",
    light = "#ffc284",
    gold = "#ffda6d",
    dark = "#49283a",
    red = "#bd4058",
    leaf = "#38774c",
    mint = "#8bcf63";
  const legs = () => {
    for (const a of [-11, 8]) b(a, -6, 4, 9, wood);
  };
  const table = () => {
    legs();
    b(-14, -12, 28, 10, wood);
    r(-12, -11, 24, 5, light);
    r(-12, -6, 24, 1, "#d58051");
  };
  const bloom = (a, h, color) => {
    o(a, h, 3, 2, color);
    o(a, h, 2, 3, color);
    r(a - 1, h - 1, 2, 2, gold);
  };
  if (sku !== "rug") o(0, 1, 14, 4, "#2d192c44");
  switch (sku) {
    case "sofa":
    case "chair":
    case "bench": {
      const w = sku === "chair" ? 8 : 15,
        color = sku === "bench" ? wood : red;
      b(-w + 2, -20, 2 * w - 4, 18, color);
      r(-w + 4, -18, w * 2 - 8, 2, light);
      for (let i = -w + 5; i < w - 3; i += 5) r(i, -14, 1, 2, gold);
      b(-w, -9, w * 2, 10, color);
      r(-w + 2, -8, w * 2 - 4, 4, sku === "bench" ? light : "#f68a85");
      for (let i of [-w, w - 5]) {
        b(i, -12, 5, 11, color);
        r(i + 1, -11, 3, 2, light);
        r(i + 1, 0, 3, 3, dark);
      }
      break;
    }
    case "table":
      table();
      o(3, -9, 4, 2, "#fff4db");
      r(1, -14, 4, 4, "#ffeacc");
      r(2, -14, 2, 1, wood);
      break;
    case "cake":
      table();
      o(0, -11, 9, 4, "#fff2c8");
      b(-7, -18, 14, 7, "#e77f76");
      o(0, -18, 7, 3, "#fff7d1");
      for (let i of [-4, 1, 4]) o(i, -20 + (i % 3), 2, 2, red);
      break;
    case "shelf":
      b(-13, -31, 26, 33, wood);
      for (let j = 0; j < 3; j++) {
        b(-11, -28 + 10 * j, 22, 9, dark);
        for (let i = 0; i < 6; i++) {
          let a = -10 + i * 3,
            h = -26 + 10 * j + (i % 2);
          r(
            a,
            h,
            2,
            6 - (i % 2),
            [red, "#4bad99", light, "#7181bd"][(i + j) % 4],
          );
          r(a, h + 2, 2, 1, gold);
        }
      }
      r(-14, -32, 28, 2, light);
      break;
    case "lamp":
    case "globe":
      o(0, 0, 7, 2, dark);
      r(-2, -21, 4, 21, wood);
      r(-1, -21, 1, 21, gold);
      if (sku === "lamp") {
        for (let i = 0; i < 11; i++)
          r(
            -5 - Math.floor(i / 2),
            -28 + i,
            11 + 2 * Math.floor(i / 2),
            1,
            i === 10 ? wood : "#ffe88e",
          );
      } else {
        o(0, -18, 10, 10, dark);
        o(0, -18, 9, 9, "#7852c6");
        o(-1, -20, 7, 6, "#ad8bf9");
        s(0, -18, "#fffac1");
        r(-6, -23, 3, 2, "white");
      }
      break;
    case "bed":
      b(-11, -24, 22, 26, wood);
      b(-10, -20, 20, 20, "#55539c");
      r(-8, -19, 16, 6, "#fff4cd");
      r(-9, -12, 18, 2, "#a497df");
      s(0, -7, gold);
      break;
    case "piano":
      legs();
      b(-14, -24, 28, 21, "#43354f");
      r(-12, -23, 24, 2, "#816481");
      r(-12, -13, 24, 7, "#fff7dd");
      for (let i = -11; i < 11; i += 3) r(i, -13, 2, 4, dark);
      b(-6, -22, 12, 8, "#ffedbd");
      r(-1, -21, 1, 6, wood);
      break;
    case "chest":
      b(-12, -15, 24, 16, wood);
      r(-10, -13, 20, 3, light);
      r(-11, -8, 22, 2, gold);
      for (let i of [-9, 7]) r(i, -14, 2, 14, gold);
      b(-3, -9, 6, 6, gold);
      break;
    case "fish":
      b(-14, -20, 28, 22, wood);
      b(-13, -19, 26, 16, "#3396b3");
      r(-12, -17, 24, 2, "#82dce7");
      for (let i of [-6, 5]) {
        o(i, -10 + (i % 3), 3, 2, "#f9974d");
        r(i - 5, -11 + (i % 3), 2, 3, gold);
        r(i + 1, -11 + (i % 3), 1, 1, dark);
      }
      break;
    case "rug":
      b(-15, -10, 30, 20, red);
      b(-13, -8, 26, 16, "#842c55", gold);
      s(0, 0, gold);
      break;
    case "pot":
    case "roses":
      b(-10, -9, 20, 11, wood);
      r(-11, -9, 22, 3, light);
      for (let i = -2; i <= 2; i++) {
        const h = -17 + Math.abs(i) * 3;
        o(i * 5, h, 4, 6, leaf);
        o(i * 5 - 1, h - 2, 3, 4, mint);
        if (sku === "roses") bloom(i * 5, h, i % 2 ? "#ff7992" : red);
      }
      break;
    case "tree":
      r(-3, -25, 6, 27, dark);
      r(-2, -18, 3, 16, wood);
      for (let j of [0, -7])
        for (let i = -1; i <= 1; i++) {
          const h = -21 + j + Math.abs(i) * 4;
          o(i * 8, h, 8, 8, "#ba5078");
          o(i * 8, h - 3, 8, 7, "#f789ab");
          o(i * 8 - 1, h - 6, 6, 4, "#ffbfd3");
          r(i * 8 - 3, h - 6, 3, 2, "white");
        }
      break;
    case "bunny":
      o(0, -6, 8, 7, "#dad2e6");
      for (let i of [-4, 4]) {
        o(i, -22, 3, 8, "#fffbe7");
        r(i - 1, -27, 2, 9, "#f3a0a6");
      }
      o(0, -13, 9, 8, "#fffbe7");
      for (let i of [-4, 4]) r(i, -14, 2, 3, dark);
      r(-1, -11, 3, 1, red);
      break;
    case "fire":
      for (let i = 0; i < 8; i++)
        o(10 * Math.cos(i * 0.79), 4 * Math.sin(i * 0.79), 4, 3, "#756984");
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 14 - j * 3; i++)
          r(
            -7 + i / 2 + j * 2,
            -2 - i,
            14 - i - 4 * j,
            1,
            ["#ef5629", "#ff9f35", "#fffa94"][j],
          );
      break;
    case "well":
      b(-11, -12, 22, 14, "#998797");
      o(0, -12, 11, 4, "#e2cfb4");
      o(0, -12, 8, 3, "#3a6586");
      for (let i of [-10, 8]) r(i, -28, 3, 20, wood);
      for (let i = 0; i < 11; i++)
        r(-14 + i, -23 - i, 29 - 2 * i, 1, i % 3 ? red : dark);
      break;
    case "arch":
      for (let i of [-14, 11]) b(i, -28, 4, 30, wood);
      r(-15, -30, 30, 5, leaf);
      for (let i = -12; i <= 12; i += 4) {
        r(i, -28, 3, 7 + (i % 5), "#8e5dc2");
        r(i, -28, 2, 4, "#e7b4fa");
      }
      break;
    case "pond":
      o(0, -2, 15, 9, "#c4baa2");
      o(0, -2, 13, 7, "#35869b");
      o(-4, -3, 5, 3, mint);
      bloom(-4, -5, "#ffa9c9");
      r(3, 0, 7, 1, "#9ff5ff");
      break;
    case "mushroom":
      b(-4, -15, 9, 17, "#fff2c1");
      o(0, -15, 11, 7, red);
      for (let i of [-6, 0, 6]) o(i, -18 + Math.abs(i / 2), 2, 2, "#fff5d3");
      break;
    case "plot":
      b(-15, -11, 30, 22, "#854829", "#603328");
      for (let i = -8; i < 10; i += 6) r(-13, i, 26, 2, "#c88045");
      if (crop) {
        const plant = crops.find((p) => p.id === crop.id),
          stage = Math.min(1, (now - crop.start) / (crop.end - crop.start));
        for (let a of [-9, 0, 9])
          for (let j of [-5, 5]) {
            const h = Math.floor(4 + stage * 7);
            r(a, j - h, 2, h, leaf);
            o(a - 2, j - h, 3, 2, mint);
            o(a + 2, j - h - 2, 2, 2, leaf);
            if (stage > 0.45) o(a, j - h, 3, 3, plant.color);
          }
        if (stage === 1) s(0, -24, gold);
      }
      break;
  }
  c.restore();
}
export function avatar(c, wear = {}, frame = 0, dir = 1) {
  const { r, oval: o, box: b, star: s } = brushes(c),
    ink = "#2a203b",
    skin = "#ffca91",
    hair = itemFor(wear.hair)?.color || "#925338",
    coat = itemFor(wear.outfit)?.color || "#4a92ae",
    gold = "#ffdb67";
  c.save();
  c.translate(20, 42);
  c.scale(dir, 1);
  for (const i of [-1, 1]) {
    const step = (frame === 1 && i < 0) || (frame === 2 && i > 0) ? -2 : 0;
    b(i * 4 - 3, -6 + step, 6, 7, ink);
    r(i * 4 - 2, -5 + step, 4, 2, "#975341");
  }
  if (["mage", "king", "ranger"].includes(wear.outfit)) {
    b(-10, -15, 20, 13, wear.outfit === "king" ? "#a52146" : coat);
    r(-9, -4, 18, 1, gold);
  }
  b(-7, -15, 14, 12, coat);
  for (const i of [-9, 5]) {
    b(i, -14, 5, 9, coat);
    r(i + 1, -9, 3, 3, skin);
  }
  r(-5, -15, 10, 4, "#fff0dc");
  r(-1, -12, 2, 8, "#623952");
  r(-2, -9, 4, 2, gold);
  if (wear.outfit === "rose" || wear.outfit === "mage") {
    r(-9, -7, 18, 4, coat);
    r(-9, -4, 18, 1, "#ffe2c0");
  }
  if (wear.outfit === "knight")
    for (let i of [-10, 5]) b(i, -15, 6, 5, "#becfea");
  if (wear.outfit === "sailor") r(-7, -14, 14, 3, "#2676a9");
  if (wear.outfit === "ranger") r(-6, -14, 12, 3, "#be532d");
  b(-10, -28, 20, 13, ink);
  b(-8, -25, 16, 11, skin);
  for (let i of [-5, 3]) {
    r(i, -22, 3, 5, ink);
    r(i, -22, 2, 1, "white");
    r(i, -17, 3, 1, "#ef887a");
  }
  r(-8, -30, 16, 7, ink);
  r(-9, -27, 18, 4, hair);
  r(-7, -29, 14, 4, hair);
  for (let i of [-9, -7, -3, 2, 6, 8])
    r(i, -25, 2, i === -9 || i === 8 ? 6 : 3, hair);
  r(-6, -28, 6, 1, "#fff6da88");
  r(-1, -17, 2, 1, "#ae5541");
  switch (wear.hat) {
    case "cat":
      for (let i of [-9, 4]) {
        b(i, -35, 6, 8, ink);
        r(i + 2, -33, 2, 4, "#e685a1");
      }
      break;
    case "crown":
      b(-8, -34, 16, 6, gold);
      for (let i of [-7, -1, 5]) r(i, -37, 2, 5, gold);
      r(-1, -33, 3, 3, "#e33f58");
      break;
    case "wizard":
      for (let i = 0; i < 12; i++) r(-9 + i, -29 - i, 19 - i, 1, "#593468");
      r(-13, -30, 26, 3, "#a25ea8");
      s(1, -34, gold);
      break;
    case "rabbit":
      for (let i of [-6, 3]) {
        b(i, -41, 5, 13, "#fff5d7");
        r(i + 2, -39, 1, 9, "#f2a0ac");
      }
      break;
    case "flower":
      o(-8, -26, 4, 4, "#ff7199");
      o(-8, -26, 2, 2, gold);
      break;
    case "halo":
      o(0, -35, 10, 3, gold);
      o(0, -35, 8, 2, "#614665");
      break;
  }
  c.restore();
}
