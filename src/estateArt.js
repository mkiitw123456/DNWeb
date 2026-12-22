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
    case "bench":
      for (const i of [-12, 9]) {
        b(i, -19, 4, 22, "#405464");
        r(i - 1, 1, 6, 2, dark);
      }
      for (const j of [-19, -14, -8, -5]) {
        b(-15, j, 30, 4, wood);
        r(-14, j + 1, 28, 1, light);
        for (const i of [-11, 10]) r(i, j + 2, 1, 1, gold);
      }
      for (const i of [-15, 11]) b(i, -11, 5, 6, "#53777b");
      break;
    case "rocker":
      b(-10, -22, 5, 19, wood);
      b(-8, -9, 19, 6, "#64908e");
      b(-9, -15, 7, 10, "#a4ddd3");
      for (let i = -14; i < 15; i++)
        r(i, 2 - Math.floor((i * i) / 46), 1, 2, wood);
      for (const i of [-8, 7]) r(i, -4, 3, 7, dark);
      break;
    case "clock":
      b(-8, -30, 16, 33, wood);
      b(-10, -3, 20, 6, dark);
      b(-5, -14, 10, 11, dark);
      r(0, -14, 1, 8, gold);
      o(0, -7, 3, 3, gold);
      o(0, -23, 10, 10, dark);
      o(0, -23, 8, 8, light);
      o(0, -23, 7, 7, "#fff6cb");
      r(0, -29, 1, 7, dark);
      r(0, -23, 4, 1, dark);
      break;
    case "aquila":
      table();
      b(-12, -15, 14, 8, "#fff4cd");
      b(6, -17, 6, 8, "#283052");
      for (let j = 0; j < 12; j++)
        r(8 - j / 2, -16 - j, j < 9 ? 4 : 2, 1, "#97dbff");
      break;
    case "loom":
      legs();
      b(-12, -25, 24, 21, wood);
      b(-10, -23, 20, 17, dark);
      for (let i = -9; i < 10; i += 2) r(i, -22, 1, 15, light);
      for (let i = 0; i < 10; i++)
        r(-9, -14 + i, 19, 1, [red, gold, "#52939e"][i % 3]);
      break;
    case "baker":
      b(-12, -23, 7, 25, dark);
      o(0, -11, 14, 13, "#ac5142");
      b(-14, -12, 28, 14, wood);
      o(0, -11, 10, 8, dark);
      o(0, -9, 8, 4, "#fa5336");
      o(0, -8, 5, 3, gold);
      b(-15, -6, 30, 4, light);
      break;
    case "harp":
      b(-11, -2, 22, 5, wood);
      b(6, -27, 5, 26, gold);
      for (let i = 0; i < 19; i++) {
        const h = 22 + Math.round(3 * Math.cos(i / 4));
        if (i % 3 === 0) r(i - 11, -h, 1, h - 2, light);
        r(i - 11, -h, 1, 3, gold);
        r(i - 12, -22 + i, 4, 2, wood);
      }
      s(8, -26, gold);
      break;
    case "portrait":
      legs();
      b(-2, -30, 5, 27, wood);
      b(-13, -26, 26, 21, light);
      r(-11, -24, 22, 17, "#9dd2ee");
      o(5, -20, 3, 3, gold);
      for (let i = -11; i < 11; i++) {
        const h = Math.round(6 + 4 * Math.cos(i / 2));
        r(i, -7 - h, 1, h, i < 0 ? leaf : mint);
      }
      break;
    case "teaCart":
    case "cart":
      for (const i of [-10, 10]) {
        o(i, -2, 5, 5, dark);
        o(i, -2, 3, 3, light);
        r(i, -3, 1, 3, wood);
      }
      b(-13, -13, 26, 9, wood);
      r(-12, -12, 24, 2, light);
      if (sku === "cart")
        for (let i = -10; i <= 10; i += 4) {
          r(i, -18, 2, 6, leaf);
          bloom(i, -16 - (i % 3), i % 8 === 2 ? red : "#fff4cc");
        }
      else {
        b(-10, -18, 7, 6, "white");
        o(5, -16, 6, 5, "#84c9d4");
        r(0, -21, 10, 2, gold);
        r(10, -19, 4, 3, "#c4fafa");
      }
      break;
    case "swing":
      for (let i of [-13, 11]) b(i, -29, 4, 32, wood);
      b(-15, -30, 31, 5, wood);
      for (let i of [-8, 8]) r(i, -25, 1, 18, light);
      b(-10, -9, 21, 4, wood);
      for (let i = -13; i < 15; i += 5) {
        o(i, -30, 5, 4, leaf);
        bloom(i, -29 + (i % 3), "#f68eab");
      }
      break;
    case "hive":
      legs();
      for (let i = 0; i < 4; i++) b(-11, -10 - 5 * i, 22, 6, gold);
      b(-13, -27, 26, 5, wood);
      b(-5, -10, 10, 4, dark);
      for (let i of [-13, 12]) {
        o(i, -16, 2, 1, gold);
        r(i, -18, 2, 1, "white");
      }
      break;
    case "mill":
      b(-8, -25, 16, 27, "#fff1c9");
      b(-3, -7, 6, 9, wood);
      o(0, -23, 10, 6, red);
      for (let i = -12; i <= 12; i++) {
        r(i, -19 + i, 3, 3, dark);
        r(i, -19 - i, 3, 3, dark);
        if (Math.abs(i) > 4) {
          r(i, -19 + i, 2, 2, light);
          r(i, -19 - i, 2, 2, light);
        }
      }
      o(1, -18, 3, 3, gold);
      break;
    case "fountain":
      for (let i = 0; i < 2; i++) {
        let j = -3 - i * 12;
        o(0, j, 15 - i * 6, 6, "#8992ab");
        o(0, j - 2, 15 - i * 6, 5, "#fff0dc");
        o(0, j - 2, 13 - i * 6, 3, "#4bbcca");
        b(-3, j - 12, 6, 11, "#ded9c4");
      }
      for (let i of [-7, 6]) r(i, -17, 2, 11, "#affaff");
      s(0, -28, "white");
      break;
    case "tent":
      for (let i = -15; i <= 15; i++) {
        const h = 24 - Math.abs(i) * 1.5;
        r(i, -h, 1, h, i < 0 ? red : "#eb8454");
        if (Math.abs(i) < 6)
          r(i, Math.abs(i) * 2 - 13, 1, 13 - Math.abs(i) * 2, dark);
      }
      r(0, -31, 1, 10, wood);
      r(1, -31, 8, 5, gold);
      break;
    case "mail":
    case "sign":
      b(-2, -27, 5, 30, wood);
      if (sku === "mail") {
        b(-10, -25, 21, 14, red);
        r(-7, -21, 15, 2, dark);
        r(6, -31, 2, 13, light);
        r(7, -31, 7, 5, gold);
      } else {
        b(-13, -24, 23, 7, light);
        b(-8, -16, 22, 7, wood);
        r(-12, -22, 10, 1, wood);
        r(0, -14, 10, 1, light);
      }
      break;
    case "cactus":
      b(-4, -27, 9, 24, leaf);
      for (let i of [-10, 7]) {
        b(i, -18 + (i % 5), 5, 9, mint);
        r(i < 0 ? -7 : 3, -12 + (i % 5), 6, 3, mint);
      }
      bloom(1, -27, red);
      b(-8, -7, 17, 10, wood);
      b(-9, -8, 19, 4, light);
      break;
    case "lantern":
      b(-9, -3, 19, 6, "#6b7584");
      b(-4, -14, 9, 13, "#96a4ab");
      b(-8, -24, 17, 14, gold);
      r(0, -24, 2, 14, dark);
      for (let i = 0; i < 7; i++)
        r(i * 2 - 13, -24 - i, 27 - i * 4, 2, "#455466");
      o(0, -32, 2, 3, "#96a4ab");
      break;
    case "sofa":
    case "chair": {
      const w = sku === "chair" ? 8 : 15,
        color = red;
      b(-w + 2, -20, 2 * w - 4, 18, color);
      r(-w + 4, -18, w * 2 - 8, 2, light);
      for (let i = -w + 5; i < w - 3; i += 5) r(i, -14, 1, 2, gold);
      b(-w, -9, w * 2, 10, color);
      r(-w + 2, -8, w * 2 - 4, 4, "#f68a85");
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
export function avatar(c, wear = {}, frame = 0, dir = 1, time = 0) {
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
    const boot = itemFor(wear.boots)?.color || "#874333",
      tall = ["boots3", "boots5"].includes(wear.boots);
    b(i * 4 - 3, -11 + step, 6, 10, itemFor(wear.pants)?.color || "#43486a");
    if (wear.pants === "pants1") r(i * 4 - 2, -6 + step, 4, 2, skin);
    if (wear.pants === "pants5") r(i * 5 - 2, -8 + step, 4, 2, gold);
    const h = tall ? 7 : 5;
    b(i * 4 - 3, 1 - h + step, 7, h, boot);
    r(
      i * 4 - 2,
      step - h + 2,
      5,
      1,
      wear.boots === "boots1" ? "#ccc4cd" : "#fff4cf",
    );
    if (wear.boots === "boots4") r(i * 4, -4 + step, 1, 3, ink);
  }
  const female = wear.body === "female",
    phase = time / 510;
  if (!frame && Math.sin(phase) > 0.14) c.translate(0, -1);
  const accent = itemFor(wear.accessory)?.color || gold;
  if (wear.accessory === "solar") {
    c.strokeStyle = accent;
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, -23, 15, 0, Math.PI * 2);
    c.stroke();
    for (const i of [-1, 1]) s(i * 14, -30, gold);
  }
  if (["wings", "bat", "fairy"].includes(wear.accessory))
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.translate(0, Math.round(Math.sin(phase * 2)));
      if (wear.accessory === "fairy") {
        o(14, -18, 5, 8, "#357fa0");
        o(14, -18, 4, 7, accent);
        o(13, -8, 4, 4, "#4291a9");
        o(13, -8, 3, 3, accent);
        s(15, -21, "white");
      } else
        for (let i = 0; i < 11; i++) {
          const bat = wear.accessory === "bat",
            y = bat ? -18 - Math.min(i, 9 - i) : -15 - i,
            h = bat ? 9 + (i % 4) : 14 - (i % 4) * 2;
          r(9 + i, y, 1, h + 1, bat ? ink : "#6099cc");
          r(9 + i, y + 1, 1, h - 2, accent);
          if (i % 3 === 1)
            r(9 + i, y + 2, 1, h - 5, bat ? "#663786" : "#c1e7ff");
        }
      c.restore();
    }
  if (wear.accessory === "orbit")
    for (let i = 0; i < 5; i++)
      s(
        Math.round(16 * Math.cos(phase + i * 1.257)),
        Math.round(-15 + 10 * Math.sin(phase + i * 1.257)),
        accent,
      );
  if (female)
    for (let side of [-1, 1]) {
      o(9 * side, -20, 5, 9, ink);
      o(9 * side, -20, 4, 8, hair);
      o(11 * side, -13, 3, 5, hair);
      r(10 * side, -18, 2, 2, "#f485a2");
      r(11 * side, -24, 1, 5, "#fff6df88");
    }
  if (["mage", "king", "ranger"].includes(wear.outfit)) {
    for (let i of [-10, 7])
      b(i, -16, 4, 14, wear.outfit === "king" ? "#a52146" : coat);
  }
  b(-7, -16, 14, 8, coat);
  for (const i of [-10, 6]) {
    b(i, -15, 5, 7, coat);
    b(
      i,
      -10,
      5,
      wear.gloves === "gloves2" ? 7 : 5,
      itemFor(wear.gloves)?.color || skin,
    );
    if (wear.gloves) r(i, -10, 5, 1, wear.gloves === "gloves5" ? ink : gold);
    if (wear.gloves === "gloves4") s(i + 2, -8, "white");
  }
  r(-5, -15, 10, 2, "#fff0dc");
  r(-1, -13, 2, 4, "#623952");
  r(-2, -11, 4, 2, gold);
  if (wear.outfit === "stripe")
    for (let i of [-13, -10]) r(-6, i, 12, 1, "white");
  if (wear.outfit === "hood") {
    o(0, -11, 3, 3, "#ffcc83");
    r(-2, -12, 1, 1, ink);
    r(1, -12, 1, 1, ink);
  }
  if (wear.outfit === "blazer")
    for (let i of [-4, 2]) r(i, -14, 2, 5, "#8897b9");
  if (wear.outfit === "apron") r(-4, -13, 8, 5, "#fff0dc");
  if (wear.outfit === "knight")
    for (let i of [-10, 5]) b(i, -16, 6, 5, "#becfea");
  if (wear.outfit === "sailor") r(-7, -14, 14, 3, "#2676a9");
  if (wear.outfit === "ranger") r(-6, -14, 12, 3, "#be532d");
  if (wear.outfit === "rose" || wear.outfit === "mage")
    r(-6, -10, 12, 2, "#ffe2c0");
  if (wear.pants === "pants3")
    for (let i of [-4, 3]) r(i, -14, 2, 7, "#499971");
  if (["pants2", "pants4"].includes(wear.pants) || (!wear.pants && female)) {
    const h = wear.pants === "pants4" ? 7 : 5;
    for (let i = 0; i < h; i++)
      r(-6 - i / 2, -9 + i, 12 + i, 1, itemFor(wear.pants)?.color || "#344766");
    for (let i of [-5, -2, 1, 4]) r(i, -8, 1, h - 2, "#361e4555");
    r(-8, -10 + h, 16, 1, "#ffdfaf");
  }
  b(-10, -28, 20, 13, ink);
  b(-8, -25, 16, 11, skin);
  for (let i of [-5, 3]) {
    if (time && time % 4280 < 145) {
      r(i, -20, 3, 1, ink);
      continue;
    }
    if (female) r(i - 1, -22, 5, 1, ink);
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
    case "bow":
      for (let i of [-12, -5]) {
        b(i, -34, 7, 7, "#ea4570");
        r(i + 1, -33, 4, 1, "#ffa481");
      }
      o(-5, -30, 2, 2, gold);
      break;
    case "frog":
      o(0, -29, 11, 5, "#73b55c");
      for (let i of [-6, 6]) {
        o(i, -34, 3, 3, "white");
        o(i, -34, 1, 2, ink);
      }
      break;
    case "straw":
      o(0, -30, 9, 5, "#f6cb73");
      r(-9, -31, 18, 2, "#ba433d");
      o(0, -28, 15, 2, "#ffda86");
      break;
    case "beret":
      o(-2, -31, 11, 5, "#af2d4a");
      r(-3, -37, 3, 3, ink);
      s(5, -31, gold);
      break;
    case "halo":
      o(0, -35, 10, 3, gold);
      o(0, -35, 8, 2, "#614665");
      break;
  }
  if (wear.accessory === "halo") {
    c.strokeStyle = gold;
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, -40, 10, 2, 0, 0, 2 * Math.PI);
    c.stroke();
    s(8, -41, "white");
  }
  c.restore();
}
