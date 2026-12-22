// Pixel village painted once into a Phaser texture.
export function village(c) {
  let seed = 337;
  const rand = (n) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
  };
  function oval(x, y, w, h, color) {
    for (let i = -h; i <= h; i++) {
      const r = Math.round(w * Math.sqrt(1 - (i / h) ** 2));
      rect(x - r, y + i, r * 2 + 1, 1, color);
    }
  }
  const sky = ["#59629a", "#827eb7", "#c596b5", "#f3b699", "#ffd598"];
  sky.forEach((color, i) => rect(0, i * 12, 480, 15, color));
  oval(295, 34, 19, 19, "#fff0b0");
  for (let i = 0; i < 33; i++)
    rect(rand(480), rand(45), rand(33) + 3, 1, "#ffdeba99");
  for (let j = 0; j < 3; j++)
    for (let x = 0; x < 480; x += 2)
      rect(
        x,
        55 +
          j * 14 +
          Math.sin(x * 0.035 + j) * 11 +
          Math.sin(x * 0.081) * 5 -
          rand(6),
        60,
        90,
        ["#ad7392", "#745883", "#404570"][j],
      );
  rect(0, 103, 480, 170, "#467663");
  for (let y = 107; y < 270; y += 3)
    for (let x = 0; x < 480; x += 4)
      rect(
        x,
        y,
        rand(6) + 1,
        rand(3) + 1,
        ["#548c68", "#689956", "#3d6d5a", "#7caa60"][rand(4)],
      );
  for (let y = 104; y < 270; y += 6) {
    for (let x = rand(10) - 10; x < 480; x += 12) {
      if (
        ((x - 234) / 185) ** 2 + ((y - 177) / 61) ** 2 < 1 ||
        Math.abs(x - 238) < 35 ||
        Math.abs(y - 175) < 16
      ) {
        rect(x, y, 12, 6, "#987165");
        rect(
          x,
          y,
          11,
          5,
          ["#d7a97b", "#c69170", "#dfb788", "#c99970"][rand(4)],
        );
        rect(x + 1, y, 9, 1, "#edc18a");
      }
    }
  }
  function tree(x, y, h) {
    oval(x, y, 20, 5, "#25495c88");
    rect(x - 4, y - h, 8, h, "#432e42");
    rect(x - 2, y - h, 3, h, "#935646");
    for (let j = 0; j < 8; j++) {
      const a = x + rand(35) - 17,
        b = y - h + rand(25) - 22;
      oval(a, b, 18, 16, "#203951");
      oval(a, b - 4, 17, 14, "#306058");
      oval(a - 2, b - 8, 14, 11, "#43845e");
      oval(a - 5, b - 13, 9, 5, "#88ac60");
      for (let k = 0; k < 7; k++)
        rect(a + rand(20) - 10, b - rand(11) - 4, 3, 2, "#9ab659");
    }
  }
  for (let x = -8; x < 510; x += 29) tree(x, 113 + rand(9), 32 + rand(25));
  function window(x, y) {
    rect(x - 2, y - 2, 18, 23, "#442a3f");
    rect(x, y, 14, 18, "#ffab51");
    rect(x + 1, y + 2, 12, 14, "#ffe890");
    rect(x + 6, y, 2, 18, "#a04c38");
    rect(x, y + 8, 14, 2, "#a04c38");
    rect(x - 3, y + 19, 20, 3, "#c88251");
    rect(x - 2, y + 22, 18, 3, "#446046");
    for (let i = 0; i < 6; i++)
      rect(x + rand(17) - 2, y + rand(4) + 19, 2, 2, "#ff9492");
  }
  function house(x, y, w, h, roof) {
    oval(x, y, w / 2 + 9, 7, "#243b49a6");
    const a = x - w / 2,
      b = y - h;
    rect(a, b, w, h, "#633e46");
    rect(a + 4, b, w - 8, h - 6, "#cc895b");
    for (let i = b; i < y - 6; i += 6) rect(a + 4, i, w - 8, 1, "#ad674b");
    rect(a + w - 23, b - 34, 11, 32, "#693f48");
    rect(a + w - 25, b - 36, 15, 5, "#a46853");
    for (let i = 0; i < 32; i++) {
      let r = w / 2 + 7 - Math.floor(i * 0.63);
      rect(x - r, b - i, r * 2, 1, i % 6 === 0 ? "#633347" : roof);
      if (i % 6 === 1) rect(x - r, b - i, r * 2, 1, "#ffc47860");
    }
    rect(a - 9, b, w + 18, 4, "#492c40");
    rect(a - 8, b - 2, w + 16, 2, "#ffc073");
    for (let i = 0; i < 29; i++) {
      rect(x - 30 + i, b + 4 - i, 60 - 2 * i, 1, "#804148");
      rect(x - 30 + i, b + 3 - i, 3, 2, "#fcc477");
      rect(x + 27 - i, b + 3 - i, 3, 2, "#fcc477");
    }
    oval(x, b - 7, 8, 8, "#402942");
    oval(x, b - 7, 6, 6, "#f1a33f");
    rect(x - 1, b - 12, 3, 11, "#fff8bd");
    rect(x - 5, b - 8, 11, 3, "#fff8bd");
    rect(x - 12, y - 31, 24, 31, "#49293b");
    rect(x - 9, y - 28, 18, 28, "#87423e");
    for (let i = -7; i < 8; i += 4) rect(x + i, y - 26, 2, 25, "#b46143");
    rect(x - 5, y - 24, 10, 9, "#ffda75");
    rect(x + 5, y - 12, 3, 3, "#ffe98e");
    window(a + 9, y - 29);
    window(x + w / 2 - 23, y - 29);
    rect(x - 15, y - 1, 30, 4, "#925e53");
    rect(x - 18, y + 3, 36, 3, "#edb880");
  }
  house(105, 112, 92, 39, "#466291");
  house(382, 111, 98, 41, "#558689");
  house(240, 116, 132, 52, "#bd4a45");
  for (const x of [158, 322]) {
    rect(x, 71, 3, 51, "#624344");
    rect(x - 9, 76, 21, 3, "#ffcc72");
    rect(x - 7, 79, 16, 26, "#422e5e");
    rect(x - 5, 79, 12, 22, "#8865af");
    rect(x, 83, 2, 13, "#ffe58d");
    rect(x - 4, 88, 10, 2, "#ffe58d");
  }
  for (let i = 0; i < 360; i++) {
    const x = rand(480),
      y = 125 + rand(145);
    if (
      ((x - 235) / 196) ** 2 + ((y - 177) / 65) ** 2 < 1 ||
      Math.abs(x - 238) < 45 ||
      Math.abs(y - 175) < 19
    )
      continue;
    rect(x, y, 1, 4, "#26504b");
    rect(x - 1, y, 3, 2, ["#feab9b", "#ffe084", "#fff5cf", "#ad96e2"][rand(4)]);
  }
  for (let x of [0, 467]) for (let y of [130, 190, 262]) tree(x, y, 40);
  for (let i = 0; i < 4; i++)
    oval(
      36,
      256,
      85 - i * 3,
      55 - i * 3,
      ["#254c50", "#89ac82", "#244d65", "#388697"][i],
    );
  for (let i = 0; i < 48; i++)
    rect(rand(90), 222 + rand(48), rand(10) + 2, 1, "#78c6b8");
  for (const [x, y] of [
    [33, 234],
    [69, 249],
    [88, 243],
  ]) {
    oval(x, y, 7, 3, "#82ac57");
    rect(x - 2, y - 3, 4, 3, "#f990ae");
  }
  for (let x of [410, 442, 482]) tree(x, 268, 38);
  for (const x of [128, 350]) {
    rect(x, 196, 3, 39, "#503344");
    rect(x - 4, 232, 11, 4, "#443443");
    rect(x - 5, 188, 13, 16, "#502e43");
    rect(x - 3, 190, 9, 11, "#ffdb64");
    rect(x - 1, 191, 5, 8, "#fffabc");
    rect(x - 7, 186, 17, 3, "#392e43");
    for (let i = 0; i < 6; i++)
      rect(x - 5 + i, 185 - i, 13 - i * 2, 1, "#4c3650");
  }
  oval(240, 179, 39, 18, "#825852");
  oval(240, 175, 38, 17, "#667385");
  oval(240, 171, 38, 17, "#eed9ae");
  oval(240, 171, 33, 14, "#377987");
  oval(240, 173, 31, 11, "#59bcc0");
  for (let i = 0; i < 12; i++)
    rect(217 + rand(43), 167 + rand(12), 6, 1, "#adf2de");
  rect(234, 146, 12, 28, "#6b7486");
  rect(236, 146, 5, 28, "#ffe6b6");
  oval(240, 148, 20, 8, "#515578");
  oval(240, 145, 20, 7, "#ffe6b6");
  oval(240, 145, 17, 5, "#51bbca");
}
