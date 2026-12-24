// World coordinates follow the tank. The front of a carved ornament is slightly
// turned towards the initial camera. Both faces and the edges remain solid on orbit.
const tau = Math.PI * 2;
const { cos, sin } = Math;
const gold = 0xffbd45,
  cream = 0xffedb9,
  white = 0xfffaf0,
  ruby = 0xdc2c46,
  jade = 0x238578,
  brass = 0x9e5932,
  ink = 0x272037,
  pink = 0xff85af,
  sky = 0x65d7ff,
  leaf = 0x57ac55;
const heart = [
  [0, 6],
  [5, 10],
  [10, 9],
  [13, 5],
  [12, 0],
  [0, -12],
  [-12, 0],
  [-13, 5],
  [-10, 9],
  [-5, 10],
];
const star = (n, r, inner = 0.48) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n,
      h = r * (i % 2 ? inner : 1);
    return [sin(a) * h, cos(a) * h];
  });
const scale = (path, k) => path.map(([x, y]) => [k * x, k * y]);
const front = (x, y, z, u, v, d = 0) => [x + 0.9165 * u - 0.4 * d, y + v, z + 0.4 * u + 0.9165 * d];

export function makeTankSeason({ id, primary, secondary }, { face, line, branch, rng }) {
  const key = parseInt(primary.slice(1), 16),
    fill = parseInt(secondary.slice(1), 16);
  const lights = [];
  const halo = (x, y, z, radius, rgb = gold) => lights.push({ at: [x, y, z], radius, rgb });

  // Rings are shared between neighbouring facets. Each row specifies height,
  // radius and colour, with optional raised corners for curved roof tiles.
  function lathe(x, z, profile, n = 10, aspect = 1) {
    let prev;
    for (const [y, r, c, up = 0] of profile) {
      const ring =
        r === 0
          ? Array(n).fill([x, y, z])
          : Array.from({ length: n }, (_, i) => {
              const a = (i * tau) / n;
              return [x + cos(a) * r, y + (i % 2 === 0 ? up : 0), z + sin(a) * r * aspect];
            });
      if (prev)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const vertices =
            r === 0
              ? [prev[i], prev[j], ring[j]]
              : prev[i] === prev[j]
                ? [prev[i], ring[j], ring[i]]
                : [prev[i], prev[j], ring[j], ring[i]];
          face(c, vertices, 0.87 + 0.22 * sin(((i + 0.5) * tau) / n - 0.78));
        }
      prev = ring;
    }
  }
  function gem(x, y, z, r, c, h = r, n = 8) {
    lathe(
      x,
      z,
      [
        [y - h, 0],
        [y - h * 0.53, r * 0.84, c],
        [y, r, c],
        [y + h * 0.56, r * 0.84, c],
        [y + h, 0, c],
      ],
      n,
    );
  }
  function block(x, y, z, w, h, d, c) {
    const points = (v) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => [x + (a * w) / 2, v, z + (b * d) / 2]);
    const base = points(y),
      top = points(y + h);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(c, [base[i], base[j], top[j], top[i]], [0.63, 0.72, 1, 0.78][i]);
    }
    face(c, top, 1.19);
    face(c, base, 0.6);
  }
  function carve(x, y, z, path, c, depth = 2) {
    const rim = (d) => path.map(([u, v]) => front(x, y, z, u, v, d));
    const back = rim(-depth),
      top = rim(depth);
    const center = front(x, y, z, 0, 0, depth * 1.55),
      reverse = front(x, y, z, 0, 0, -depth * 1.2);
    for (let i = 0; i < path.length; i++) {
      const j = (i + 1) % path.length;
      face(c, [back[i], back[j], top[j], top[i]], 0.54);
      face(c, [center, top[i], top[j]], 1 + 0.14 * cos((i * tau) / path.length));
      face(c, [reverse, back[i], back[j]], 0.83);
    }
  }
  function flower(x, y, z, r, c) {
    for (let i = 0; i < 7; i++) {
      const a = (tau * i) / 7,
        p = front(x, y, z, sin(a) * r * 0.65, cos(a) * r * 0.65);
      gem(...p, r * 0.42, c, r * 0.46, 5);
    }
    gem(...front(x, y, z, 0, 0, r * 0.27), r * 0.44, gold);
  }
  function tree(x, z, s, palette) {
    const p = (u, y, d) => [x + s * u, y * s, z + d * s];
    const fork = p(-5, 31, 0);
    branch(p(10, 1, 2), fork, 8 * s, 5 * s);
    for (const [u, h, d] of [
      [31, 51, 0],
      [-31, 45, 1],
      [-20, 67, -4],
      [8, 76, 1],
      [-1, 53, 11],
      [22, 63, -7],
    ]) {
      const joint = p(u * 0.76, h - 8, d);
      branch(fork, joint, 4 * s, 2 * s);
      for (let j = 0; j < 6; j++) {
        const tip = p(u + (rng() - 0.5) * 25, h + (rng() - 0.44) * 17, d + (rng() - 0.5) * 19);
        branch(joint, tip, 1.6 * s, 0.6 * s);
        const radius = (6 + 6 * rng()) * s;
        gem(...tip, radius, palette[(j + 1) % palette.length], radius * 0.74, 6);
      }
    }
    for (let i = 0; i < 32; i++) {
      const u = x + (rng() - 0.5) * 99 * s;
      gem(u, 2 + rng() * 2, rng() * 70 - 35, 1.5 + rng() * 2, palette[i % palette.length], 1, 5);
    }
  }
  function bridge(x, z, size, c, trim) {
    const steps = 20;
    const p = (i, y, side) => [x + (i / steps - 0.5) * size, 6 + y + sin((i * Math.PI) / steps) * size * 0.29, z + side * 9];
    for (let i = 0; i < steps; i++) {
      face(cream, [p(i, 0, -1), p(i + 1, 0, -1), p(i + 1, 0, 1), p(i, 0, 1)], i % 2 ? 0.95 : 0.78);
      for (const s of [-1, 1]) {
        face(c, [p(i, 0, s), p(i + 1, 0, s), p(i + 1, -6, s), p(i, -6, s)], i % 2 ? 0.88 : 1);
        face(trim, [p(i, 9, s), p(i + 1, 9, s), p(i + 1, 7, s), p(i, 7, s)]);
        line(trim, p(i, 3, s), p(i + 1, 3, s));
      }
    }
    for (const s of [-1, 1])
      for (let i = 0; i <= steps; i += 2) {
        const [u, v, d] = p(i, 0, s);
        block(u, v, d, 2.5, 11, 2.5, c);
        gem(u, v + 11, d, 2, gold, 2, 5);
      }
  }
  function lantern(x, y, z, r, c = ruby) {
    const profile = [
      [1.16, 0.43],
      [0.9, 0.43, gold],
      [0.7, 0.8, c],
      [0.36, 1, c],
      [-0.36, 1, c],
      [-0.7, 0.8, c],
      [-0.9, 0.43, c],
      [-1.16, 0.43, gold],
    ];
    lathe(
      x,
      z,
      profile.map(([dy, w, rgb]) => [y + dy * r, w * r, rgb]),
      10,
    );
    for (let i = 0; i < 5; i++) {
      const a = (tau * i) / 5;
      const p = (w, h) => [x + r * w * cos(a), y + r * h, z + r * w * sin(a)];
      line(cream, p(0.8, 0.7), p(1, 0.36));
      line(gold, p(1, 0.36), p(1, -0.36));
      line(gold, p(1, -0.36), p(0.8, -0.7));
    }
    for (const side of [-1, 1]) line(gold, [x, y - r, z], [x + side * 0.17 * r, y - 2.2 * r, z]);
    line(ruby, [x, y - r, z], [x, y - 2.35 * r, z]);
    halo(x, y, z, r * 2.15, c);
  }
  function lotus(x, y, z, s, c) {
    lathe(
      x,
      z,
      [
        [y - 3 * s, 4 * s],
        [y, 11 * s, jade],
        [y, 0, 0x5fb777],
      ],
      8,
    );
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12;
      const p = (r, h, t = 0) => [x + s * (cos(a) * r + sin(a) * t), y + s * h, z + s * (sin(a) * r - cos(a) * t)];
      const tip = p(i % 2 ? 14 : 9, i % 2 ? 8 : 12);
      for (const d of [-1, 1]) face(c, [p(0, 0), p(9, 2, d * 3.8), tip, p(6, 5)], d > 0 ? 1.1 : 0.72);
    }
    lathe(
      x,
      z,
      [
        [y, 4 * s],
        [y + 10 * s, 3.4 * s, cream],
        [y + 10 * s, 0, white],
      ],
      7,
    );
    gem(x, y + 13 * s, z, 2 * s, 0xffb326, 5 * s, 5);
    halo(x, y + 14 * s, z, 12 * s, 0xffa63e);
  }
  function rabbit(x, y, z, s) {
    const p = (u, v, d) => front(x, y, z, u * s, v * s, d * s);
    gem(...p(0, 11, 0), 12 * s, white, 14 * s);
    gem(...p(0, 26, 1), 12 * s, white, 11 * s);
    for (const side of [-1, 1]) {
      gem(...p(6 * side, 41, 0), 4.3 * s, white, 14 * s);
      gem(...p(6 * side, 42, 2.2), 2.5 * s, pink, 9 * s);
      gem(...p(5 * side, 27, 11), 1.65 * s, ink);
      gem(...p(7 * side, 23, 10), 2 * s, pink, 1 * s);
      gem(...p(7 * side, 4, 8), 5 * s, cream, 3.3 * s);
    }
    gem(...p(0, 24, 12), 1.4 * s, ruby);
    gem(...p(11, 8, -4), 5 * s, white);
  }
  function pumpkin(x, y, z, s, jack = false) {
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9;
      gem(x + s * 12 * cos(a), y, z + s * 12 * sin(a), 11 * s, i % 2 ? 0xef641a : 0xff8521, 19 * s);
    }
    branch([x, y + 13 * s, z], [x + s * 3, y + s * 25, z], 4 * s, 2 * s);
    if (!jack) return;
    for (const sign of [-1, 1]) {
      const p = front(x, y, z, 9 * sign * s, 6 * s, 21.5 * s);
      carve(
        ...p,
        scale(
          [
            [-4, -3],
            [5 * sign, 5],
            [4, -3],
          ],
          s,
        ),
        ink,
        1.5 * s,
      );
      gem(...front(...p, 0, 0, 2 * s), 2 * s, 0xffdf56);
    }
    const mouth = front(x, y, z, 0, -6 * s, 22 * s);
    carve(
      ...mouth,
      scale(
        [
          [-13, 3],
          [-5, 1],
          [-5, -1],
          [-2, -1],
          [-2, 1],
          [13, 3],
          [7, -4],
          [2, -5],
          [2, -3],
          [-1, -3],
          [-1, -5],
          [-8, -4],
        ],
        s,
      ),
      ink,
      1.1 * s,
    );
  }
  function banner(x, y, z, width, c) {
    block(x, 2, z, 1.5, y - 2, 1.5, cream);
    gem(x, y + 1, z, 2, gold);
    for (let i = 0; i < 6; i++) {
      const p = (j, h) => [x + (width * j) / 6, y + h + sin(j) * 1.3, z + sin(j) * 3];
      face(c, [p(i, 0), p(i + 1, 0), p(i + 1, -width * 0.55), p(i, -width * 0.55)], 0.88 + 0.15 * sin(i));
    }
  }
  function balloons(x, z) {
    for (const [u, v, c] of [
      [-16, 68, sky],
      [4, 78, gold],
      [22, 59, pink],
      [0, 52, 0x9ad448],
    ]) {
      line(white, [x, 5, z], [x + u, v, z]);
      gem(x + u, v, z, 11, c, 14);
      gem(...front(x + u, v, z, -4, 5, 8), 2, white, 3);
    }
  }
  function firework(x, y, z, r, c) {
    for (let i = 0; i < 16; i++) {
      const a = (i * tau) / 16;
      const p = (t) => front(x, y, z, r * cos(a) * t, r * sin(a) * t, cos(a * 3) * r * 0.15 * t);
      const len = i % 2 ? 0.77 : 1;
      line(c, p(0.28), p(len * 0.84));
      gem(...p(len), 1.6, i % 2 ? cream : c, 1.8, 4);
    }
    halo(x, y, z, r * 0.84, c);
  }

  function pagoda() {
    const mix = (a, b, t) => a + (b - a) * t;
    // A pavilion in two storeys with upturned corners and overhanging eaves.
    const x = -111,
      z = -2;
    lathe(x, z, [
      [1, 36],
      [6, 35, 0x595668],
      [8, 35, gold],
      [9, 28, brass],
      [11, 27, 0x752a29],
      [11, 0, 0xee9247],
    ]);
    for (const [base, r, h] of [
      [11, 21, 27],
      [51, 13, 16],
    ]) {
      const y = base + h;
      lathe(
        x,
        z,
        [
          [base, r * 0.77],
          [y, r * 0.77, 0xffcd75],
        ],
        6,
      );
      for (const hh of [base + 4, y - 6]) {
        lathe(
          x,
          z,
          [
            [hh, r * 0.81],
            [hh + 1.15, r * 0.81, 0x982725],
          ],
          6,
        );
      }
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6,
          bx = x + Math.cos(a) * r,
          bz = z + Math.sin(a) * r;
        lathe(
          bx,
          bz,
          [
            [base, 2.6],
            [base + 3, 2.4, gold],
            [y - 3, 1.9, ruby],
            [y, 3, gold],
          ],
          6,
        );
        for (let j = 1; j <= 3; j++) {
          const b = ((i + 1) * tau) / 6;
          const p = [x + r * mix(Math.cos(a), Math.cos(b), j / 4), base, z + r * mix(Math.sin(a), Math.sin(b), j / 4)];
          line(0x803326, p, [p[0], y, p[2]]);
        }
        if (r > 15) lantern(x + Math.cos(a) * 32, y - 4, z + Math.sin(a) * 32, 4.5);
      }
      const width = r + 11;
      lathe(
        x,
        z,
        [
          [y - 2, r + 2],
          [y, r + 3, 0x971d25],
          [y, width + 1, 0xc68c35, 6],
          [y + 2, width + 1, gold, 6],
          [y + 4, width * 0.7, jade, 3],
          [y + 8, width * 0.44, 0x206f77, 2],
          [r > 15 ? y + 12 : y + 16, r > 15 ? 13 : 2, 0x193c54],
          [r > 15 ? y + 13 : y + 17, r > 15 ? 17 : 2, gold],
          [r > 15 ? y + 13 : y + 17, 0, ruby],
        ],
        12,
      );
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6;
        const at = (w, h) => [x + w * Math.cos(a), y + h, z + w * Math.sin(a)];
        line(gold, at(width + 1, 8), at(width * 0.58, 7));
        line(0xfcbe52, at(width * 0.58, 7), at(r > 15 ? 13 : 2, r > 15 ? 12 : 16));
      }
    }
    lathe(x, z, [
      [83, 3],
      [85, 4, gold],
      [87, 2, brass],
      [90, 3, gold],
      [94, 0, 0xffeca4],
    ]);
  }
  function lighthouse() {
    const x = -116,
      z = 0;
    lathe(
      x,
      z,
      [
        [1, 27],
        [8, 25, 0x34566c],
        [10, 24, white],
        [10, 17, ink],
        [22, 15, ruby],
        [35, 13, white],
        [49, 12, ruby],
        [61, 11, white],
        [62, 17, ink],
        [66, 17, 0x28557a],
        [66, 10, white],
        [79, 10, 0xffdd57],
        [80, 15, 0x284268],
        [90, 2, ruby],
        [92, 0, gold],
      ],
      12,
    );
    for (let i = 0; i < 8; i++) {
      const p = (r, h, k = i) => [x + r * cos((k * tau) / 8), h, z + r * sin((k * tau) / 8)];
      line(ink, p(16, 66), p(16, 73));
      line(ink, p(16, 73), p(16, 73, i + 1));
      block(x + 10 * cos((tau * i) / 8), 66, z + 10 * sin((tau * i) / 8), 1.7, 14, 1.7, ink);
      if (i % 2 === 1)
        for (const [r, y] of [
          [16, 21],
          [12, 45],
        ]) {
          const [u, , d] = p(r, y);
          block(u, y, d, 4.5, 7, 4.5, 0x184b6e);
        }
    }
    halo(x, 72, z, 22, 0xffcf60);
    // Striped beach parasol, sand and a life ring.
    lathe(
      131,
      9,
      [
        [1, 39],
        [8, 28, 0xd89b5b],
        [11, 0, cream],
      ],
      12,
      0.76,
    );
    block(132, 8, 8, 3, 45, 3, cream);
    for (let i = 0; i < 12; i++) {
      const p = (j, r, h) => [132 + r * cos((j * tau) / 12), h, 8 + r * sin((j * tau) / 12)];
      const c = i % 2 ? 0xff8628 : white;
      face(c, [p(i, 33, 46), p(i + 1, 33, 46), p(i, 0, 60)]);
      face(c, [p(i, 33, 46), p(i + 1, 33, 46), p(i + 0.5, 32, 40)], 0.8);
    }
    for (let i = 0; i < 16; i++) {
      const p = (j, r, h) => [165 + r * cos((j * tau) / 16), h, 16 + r * sin((j * tau) / 16)];
      const c = i % 4 < 2 ? white : ruby;
      face(c, [p(i, 18, 19), p(i + 1, 18, 19), p(i + 1, 11, 20), p(i, 11, 20)]);
      face(c, [p(i, 18, 19), p(i + 1, 18, 19), p(i + 1, 18, 13), p(i, 18, 13)], 0.77);
    }
    banner(-184, 82, 0, 28, sky);
  }
  function snowman() {
    const p = (u, v, d) => front(-118, 0, 4, u, v, d);
    gem(...p(0, 24, 0), 24, 0xd7efff, 23, 12);
    gem(...p(0, 56, 0), 17, white, 17, 12);
    lathe(
      -118,
      4,
      [
        [38, 16],
        [40, 20, ruby],
        [46, 19, ruby],
        [47, 13, 0xff6341],
      ],
      12,
    );
    lathe(
      -118,
      4,
      [
        [68, 22],
        [71, 22, ink],
        [71, 14, 0x494662],
        [76, 14, ruby],
        [88, 15, ink],
        [89, 0, 0x454766],
      ],
      12,
    );
    for (const sign of [-1, 1]) {
      gem(...p(6 * sign, 58, 15), 2.1, ink);
      gem(...p(10 * sign, 53, 13), 2.8, pink, 1.5);
      branch(p(17 * sign, 28, 2), p(36 * sign, 49, 1), 2.5, 1.1);
      branch(p(29 * sign, 41, 2), p(30 * sign, 53, 1), 1.7, 0.6);
    }
    for (const y of [15, 23, 31]) gem(...p(0, y, 22), 2.2, ink);
    carve(
      ...p(-10, 33, 22),
      [
        [-6, -11],
        [3, -11],
        [5, 10],
        [-3, 10],
      ],
      ruby,
    );
    carve(
      ...p(2, 54, 17),
      [
        [-4, 2],
        [11, -2],
        [-4, -3],
      ],
      0xff8715,
    );
    for (const [u, v, s] of [
      [98, 0, 0.56],
      [144, 1, 1],
      [186, 7, 0.72],
    ]) {
      for (let j = 0; j < 3; j++) {
        const y = (11 + j * 19) * s,
          r = (30 - j * 5) * s;
        lathe(
          u,
          v,
          [
            [y, r],
            [y + 7 * s, r * 0.84, 0x24606e],
            [y + 11 * s, r * 0.76, 0xccf3ff],
            [y + 39 * s, 0, white],
          ],
          10,
        );
      }
    }
  }
  function midnight() {
    const x = -115,
      z = -4;
    block(x, 1, z, 46, 9, 30, brass);
    block(x, 10, z, 38, 45, 25, 0x464277);
    for (let i = -1; i <= 1; i++) {
      block(x + 12 * i, 16, z + 13, 7, 17, 1, gold);
      block(x + 12 * i, 20, z + 14, 7, 2, 1, brass);
    }
    lathe(
      x,
      z,
      [
        [56, 30],
        [62, 29, brass],
        [75, 19, ink],
        [86, 9, 0x60599d],
        [89, 0, gold],
      ],
      12,
      0.57,
    );
    carve(x, 89, z, star(5, 10), gold);
    const p = (u, v, d) => front(x, 55, z, u, v, d);
    for (const [r, d, c] of [
      [28, 14, 0x463044],
      [26, 17, gold],
      [23, 20, cream],
      [21, 22, ink],
    ])
      carve(...p(0, 0, d), star(12, r, 1), c, 2);
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12;
      line(gold, p(sin(a) * 15, cos(a) * 15, 26), p(sin(a) * 20, cos(a) * 20, 26));
    }
    gem(...p(0, 0, 27), 2.5, gold);
    for (const [u, y, z, r, c] of [
      [121, 61, -4, 31, gold],
      [171, 70, 8, 22, fill],
      [73, 74, -22, 17, pink],
      [-183, 67, -1, 21, key],
    ])
      firework(u, y, z, r, c);
  }
  function lanternFair() {
    lathe(
      -119,
      5,
      [
        [1, 32],
        [9, 29, ruby],
        [13, 31, gold],
        [17, 27, 0xc2394a],
        [17, 0, cream],
      ],
      10,
    );
    rabbit(-119, 17, 5, 1.3);
    for (const side of [-1, 1]) {
      block(139 + side * 39, 1, 4, 4, 85, 4, ruby);
      lantern(-119 + side * 43, 55, 7, 9, side === 1 ? gold : ruby);
      line(brass, [-119 + side * 43, 64, 7], [-119 + side * 43, 99, 7]);
    }
    block(139, 85, 4, 96, 4, 6, gold);
    block(139, 89, 4, 90, 3, 7, jade);
    for (let i = -2; i <= 2; i++) {
      const x = 139 + i * 15,
        y = 42 + Math.abs(i) * 12;
      line(gold, [x, y, 5], [x, 86, 5]);
      lantern(x, y, 5, i === 0 ? 12 : 7, [pink, gold, ruby, gold, pink][i + 2]);
    }
    lotus(-77, 12, 22, 0.9, pink);
    lotus(182, 16, 23, 1, 0xff8328);
  }
  function bouquet(x, z, s) {
    const p = (u, h, d) => front(x, 0, z, s * u, h * s, d * s);
    lathe(x, z, [
      [2, 17 * s],
      [6 * s, 20 * s, ruby],
      [28 * s, 26 * s, 0xe64b75],
      [31 * s, 22 * s, cream],
      [36 * s, 17 * s, pink],
      [36 * s, 0, ruby],
    ]);
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.4,
        r = 29 * Math.sqrt((i + 0.3) / 16);
      const end = p(cos(angle) * r, 57 + 0.72 * r * sin(angle), 7 + i * 0.6);
      branch(p(0, 27, 0), end, 2 * s, 1 * s);
      flower(...end, (9 + (i % 4)) * s, [0xec2753, 0xff739a, cream, pink][i % 4]);
    }
    for (const side of [-1, 1])
      carve(
        ...p(9 * side, 26, 20),
        scale(
          [
            [-9 * side, 0],
            [7 * side, 9],
            [12 * side, 2],
            [7 * side, -6],
          ],
          s,
        ),
        cream,
        3 * s,
      );
    gem(...p(0, 26, 21), 4 * s, gold);
  }
  function castle() {
    const x = -119;
    block(x, 1, 0, 69, 29, 22, gold);
    for (const side of [-1, 0, 1]) {
      const u = x + side * 30,
        h = side === 0 ? 61 : 44;
      lathe(
        u,
        0,
        [
          [4, 13],
          [h - 6, 13, side === 0 ? 0xee6389 : 0x55b7eb],
          [h - 4, 15, white],
          [h, 15, gold],
          [h + 21, 0, side === 0 ? 0x28aeca : 0xee3757],
        ],
        8,
      );
      for (const sign of [-1, 1]) block(u + 5 * sign, h - 18, 11, 4, 8, 3, 0x39366c);
    }
    banner(x, 93, 0, 17, 0xff4822);
    block(x, 4, 13, 15, 16, 3, 0x603b75);
    gem(x, 20, 14, 7.5, 0x603b75, 6);
    for (const [u, v, c] of [
      [-171, 17, ruby],
      [-149, 23, 0x5ac963],
      [-168, 17, gold],
    ]) {
      const y = c === gold ? 19 : 2;
      block(u, y, v, 17, 17, 17, c);
      carve(u, y + 9, v + 9, star(5, 6), white, 1);
    }
    balloons(123, 0);
    balloons(190, -6);
  }
  function willow() {
    const base = [-143, 1, 1],
      fork = [-126, 43, 6];
    branch(base, fork, 9, 5);
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8,
        tip = [-126 + cos(a) * 35, 66 + sin(2 * a) * 9, 4 + sin(a) * 16];
      branch(fork, tip, 4, 1.7);
      for (let j = 0; j < 5; j++) {
        const [u, h, d] = tip;
        const top = [u + 19 * (rng() - 0.5), h + 18 * rng(), d + 13 * (rng() - 0.5)];
        line(brass, tip, top);
        const length = 14 + rng() * 38;
        let last = top;
        for (let k = 1; k < 10; k++) {
          const end = [top[0] + k * 0.8 + sin(k * 0.6), top[1] - (length * k) / 10, top[2] + cos(k * 0.4) * 3];
          line(jade, last, end);
          face(k % 2 ? 0x97d868 : 0x5eac5e, [last, [end[0] + (k % 2 ? 3 : -3), end[1] - 2, end[2] + 2], end]);
          last = end;
        }
      }
    }
    bridge(136, 5, 113, 0xb2c4bd, 0xe4d7ab);
    const x = 80,
      y = 73;
    carve(
      x,
      y,
      0,
      [
        [0, 14],
        [12, 3],
        [0, -17],
        [-12, 3],
      ],
      0xf9bf63,
    );
    for (const sign of [-1, 1]) {
      face(jade, [
        [x, y, 4],
        [x + sign * 10, y + 3, 3],
        [x, y + 13 * sign, 4],
      ]);
      line(cream, [x, y - 16, 0], [x + sign * 6, y - 28, 0]);
    }
  }

  function fathers() {
    const x = -118,
      z = 2,
      p = (u, h, d) => front(x, 0, z, u, h, d);
    lathe(
      x,
      z,
      [
        [1, 32],
        [7, 34, ink],
        [9, 34, gold],
        [25, 31, 0x3273a6],
        [34, 23, 0x4885b9],
        [34, 0, cream],
      ],
      12,
    );
    gem(x, 47, z, 22, 0xffc389, 20, 12);
    lathe(
      x,
      z,
      [
        [59, 33],
        [63, 33, ink],
        [63, 21, 0x423e5d],
        [70, 21, 0x3870ad],
        [86, 24, ink],
        [88, 0, 0x514961],
      ],
      12,
    );
    for (const s of [-1, 1]) {
      gem(...p(8 * s, 51, 20), 2.4, ink);
      carve(
        ...p(9 * s, 41, 20),
        [
          [-9 * s, 0],
          [-6 * s, 4],
          [0, 5],
          [8 * s, 1],
          [12 * s, 4],
          [10 * s, -2],
          [4 * s, -5],
          [0, -5],
        ],
        ink,
        2.3,
      );
      carve(
        ...p(10 * s, 24, 29),
        [
          [-10 * s, 0],
          [9 * s, 10],
          [11 * s, -10],
        ],
        ruby,
        3.6,
      );
    }
    gem(...p(0, 24, 31), 5, gold, 4.5);
    gem(...p(0, 45, 22), 3.5, 0xe89369);
    // A toy sailboat with a pennant.
    lathe(
      127,
      9,
      [
        [6, 25],
        [25, 45, 0x925337],
        [28, 49, cream],
        [32, 49, 0x2e5db8],
        [33, 0, brass],
      ],
      10,
      0.36,
    );
    banner(125, 86, 10, 23, ruby);
    face(white, [
      [88, 36, 10],
      [122, 40, 10],
      [122, 81, 10],
    ]);
    face(sky, [
      [128, 72, 10],
      [130, 38, 10],
      [165, 39, 10],
    ]);
  }
  function dragon() {
    const x = -129;
    lathe(
      x,
      4,
      [
        [4, 35],
        [9, 49, ruby],
        [26, 63, 0x139385],
        [29, 64, gold],
        [32, 62, ruby],
        [32, 0, brass],
      ],
      14,
      0.29,
    );
    for (let i = 0; i < 7; i++) {
      const u = x + (i - 3) * 13;
      gem(u, 21, 18, 5, i % 2 === 1 ? gold : leaf, 5.8, 6);
      line(cream, [u, 38, 11], [u - 13, 3, 31]);
      carve(
        u - 12,
        9,
        29,
        [
          [-2, 7],
          [4, 4],
          [2, -6],
          [-5, -6],
        ],
        ruby,
      );
    }
    // Curled tail, drum, pennants and a horned dragon prow.
    carve(
      -183,
      36,
      1,
      [
        [10, -15],
        [-10, -5],
        [-19, 21],
        [-5, 10],
        [-4, 17],
      ],
      0x2eb684,
      6,
    );
    banner(-135, 79, -3, 28, ruby);
    carve(-120, 71, 2, star(5, 6), gold, 1);
    lathe(
      -107,
      2,
      [
        [32, 12],
        [35, 13, gold],
        [48, 14, ruby],
        [51, 13, gold],
        [51, 0, cream],
      ],
      10,
    );
    for (let i = 0; i < 5; i++) {
      gem(-77 + i * 2, 24 + i * 8, 5, 12, 0x239f78);
      carve(
        -90 + i,
        26 + i * 9,
        4,
        [
          [-14, 7],
          [9, 4],
          [5, -7],
        ],
        i % 2 ? gold : ruby,
        4,
      );
    }
    for (const s of [-1, 1]) {
      branch([-73, 60, 5 + s * 6], [-82, 83, 5 + s * 12], 3, 1);
      branch([-79, 74, 5 + s * 11], [-90, 78, 5 + s * 14], 2, 1);
    }
    gem(-68, 61, 4, 16, 0x44c18c, 13);
    gem(-55, 46, 4, 13, 0xef4137, 4);
    gem(-53, 55, 4, 15, 0xf4c137, 5);
    for (const s of [-1, 1]) {
      gem(-66, 64, 4 + 13 * s, 5, white);
      gem(-64, 64, 4 + 17 * s, 3, ink);
      gem(-47, 59, 4 + 5 * s, 2.7, brass);
      line(gold, [-56, 53, 4 + 10 * s], [-39, 39, 4 + 18 * s]);
      line(gold, [-39, 39, 4 + 18 * s], [-30, 43, 4 + 25 * s]);
    }
    for (const [u, v, s] of [
      [129, 0, 1.2],
      [158, 18, 0.74],
      [97, 21, 0.66],
    ]) {
      const tip = [u, 52 * s, v];
      const p = (a, d) => [u + 22 * a * s, 7, v + 18 * d * s];
      for (let i = 0; i < 4; i++) {
        const base = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
        const a = base[i],
          b = base[(i + 1) % 4];
        face([jade, leaf, 0x86b94d, 0x449251][i], [a, b, tip]);
        line(cream, [(a[0] + b[0]) / 2, 7, (a[2] + b[2]) / 2], tip);
        const mid = (p) => [(p[0] + u) / 2, (7 + 52 * s) / 2, (p[2] + v) / 2];
        line(gold, mid(a), mid(b));
      }
    }
  }
  function magpies() {
    bridge(-114, 7, 147, 0x6655a9, 0xdaddff);
    for (const [u, h, d, dir] of [
      [-152, 72, -9, 1],
      [-80, 77, -9, -1],
      [110, 60, 11, -1],
      [158, 75, 2, 1],
    ]) {
      gem(u, h, d, 8, ink, 6);
      gem(u, h - 2, d + 4, 6, white, 4);
      gem(u + dir * 7, h + 4, d, 5, ink);
      gem(u + dir * 8, h + 5, d + 4, 1, white);
      carve(
        u + dir * 12,
        h + 4,
        d,
        [
          [-2 * dir, 3],
          [6 * dir, -1],
          [-2 * dir, -2],
        ],
        gold,
      );
      carve(
        u - dir * 8,
        h - 2,
        d,
        [
          [-11 * dir, -9],
          [12 * dir, 3],
          [0, 5],
        ],
        0x4266c2,
        2,
      );
      carve(
        u - dir * 3,
        h + 7,
        d + 5,
        [
          [-12 * dir, 12],
          [3 * dir, -8],
          [8 * dir, -4],
        ],
        0x234079,
        3,
      );
    }
    carve(-115, 77, 5, scale(heart, 0.78), pink);
    for (const [x, h, s, c] of [
      [87, 81, 9, gold],
      [134, 57, 18, pink],
      [190, 75, 12, sky],
    ]) {
      line(cream, [x, h, 6], [x, 99, 6]);
      carve(x, h, 6, star(5, s), c, 4);
      halo(x, h, 6, 20, c);
    }
  }
  function waterLanterns() {
    for (const [x, y, z, s, c] of [
      [-120, 36, 0, 2.5, pink],
      [-177, 16, 7, 1.25, cream],
      [-66, 12, 18, 1.3, 0xff7f75],
      [99, 12, 20, 1.1, 0xff8fb5],
      [137, 35, 7, 1.8, cream],
      [178, 18, 18, 1.3, pink],
      [210, 7, -5, 0.87, 0xffad64],
    ]) {
      lathe(
        x,
        z,
        [
          [1, 10 * s],
          [y - 7 * s, 5 * s, 0x275858],
          [y - 5 * s, 7 * s, gold],
          [y - 3 * s, 8 * s, jade],
        ],
        8,
      );
      lotus(x, y, z, s, c);
    }
    for (const [x, y, z] of [
      [-202, 72, -4],
      [-162, 55, -19],
      [-67, 69, -17],
      [79, 67, -7],
      [182, 76, 2],
    ]) {
      lathe(
        x,
        z,
        [
          [y - 7, 4],
          [y - 5, 5, ruby],
          [y + 4, 8, 0xffa554],
          [y + 7, 6, cream],
          [y + 7, 0, white],
        ],
        6,
      );
      halo(x, y, z, 19, 0xffa453);
    }
  }
  function moonFestival() {
    gem(-119, 56, -7, 35, 0xffda78, 35, 20);
    halo(-119, 56, -7, 49, gold);
    for (const [u, h, r] of [
      [-16, 14, 7],
      [-8, 23, 3],
      [17, -8, 6],
      [19, -17, 3],
      [-21, -5, 3],
    ]) {
      gem(...front(-119, 56, -7, u, h, Math.sqrt(35 * 35 - u * u - h * h)), r, 0xeab762, r * 0.92);
    }
    rabbit(-107, 7, 26, 1.04);
    for (const [x, y, z, r] of [
      [121, 3, 4, 30],
      [121, 19, 4, 28],
      [168, 5, 16, 23],
    ]) {
      lathe(
        x,
        z,
        [
          [y, r],
          [y + 13, r, 0xc57632],
          [y + 16, r - 2, gold],
          [y + 16, 0, 0xe49d3e],
        ],
        12,
      );
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        lathe(
          x + r * 0.91 * cos(a),
          z + r * 0.91 * sin(a),
          [
            [y, 4],
            [y + 14, 4, 0xe59a45],
            [y + 16, 0, gold],
          ],
          6,
        );
        gem(x + 0.56 * r * cos(a), y + 16, z + 0.56 * r * sin(a), 3, brass, 2, 5);
      }
      gem(x, y + 16, z, r * 0.28, brass, 2.5);
    }
    for (const x of [-177, 172, 200])
      for (let i = 0; i < 7; i++) {
        const tip = [x + rng() * 34 - 17, 44 + rng() * 27, -7 + rng() * 12];
        line(gold, [x, 1, -6], tip);
        gem(...tip, 2.1, cream, 9, 5);
      }
  }
  function skyline() {
    const x = -117;
    for (const [u, h] of [
      [-166, 34],
      [-146, 22],
      [-84, 38],
      [-65, 24],
    ]) {
      block(u, 1, 0, 17, h, 21, 0x3b5580);
      for (let j = 7; j < h; j += 7) for (const side of [-1, 1]) block(u + 4 * side, j, 11, 3, 3, 1, gold);
    }
    block(x, 1, 3, 37, 17, 28, 0x4d8893);
    for (let i = 0; i < 8; i++) {
      const h = i * 8 + 18;
      lathe(
        x,
        3,
        [
          [h, 17],
          [h + 7, 22, 0x56aab4],
          [h + 8, 22, 0xb7eff5],
          [h + 8, 17, 0x233956],
        ],
        4,
      );
      for (let j = 0; j < 4; j++) {
        const p = (r, y) => [x + cos((j * tau) / 4) * r, y, 3 + sin((j * tau) / 4) * r];
        line(cream, p(17, h), p(22, h + 8));
      }
    }
    block(x, 82, 3, 12, 6, 12, 0xe8edcb);
    block(x, 88, 3, 2, 9, 2, white);
    gem(x, 97, 3, 2, ruby);
    firework(85, 66, -9, 25, sky);
    firework(186, 64, -7, 28, ruby);
    firework(-173, 69, 2, 19, cream);
    block(105, 1, 8, 3, 83, 3, white);
    gem(105, 85, 8, 3, gold);
    block(135, 42, 8, 60, 40, 1.5, 0xea2436);
    for (const s of [-1, 1]) {
      block(120, 62, 8 + s, 30, 20, 1, 0x123d9e);
      const p = (a, r) => [120 + cos(a) * r, 72 + sin(a) * r, 8 + s * 2];
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        face(white, [p(a - 0.22, 4.7), p(a, 8.6), p(a + 0.22, 4.7)]);
        face(white, [[120, 72, 8 + s * 2], p(a, 4), p(a + tau / 12, 4)]);
      }
    }
  }
  function halloween() {
    pumpkin(-117, 31, 0, 1.35, true);
    lathe(
      -117,
      0,
      [
        [52, 37],
        [56, 36, 0x4a3069],
        [56, 22, 0x725d94],
        [62, 20, 0x9938b8],
        [65, 18, gold],
        [88, 4, 0x47346b],
        [92, 0, 0x755089],
      ],
      12,
    );
    carve(-119, 61, 21, star(5, 6), gold);
    for (const [x, y, z, r] of [
      [-168, 16, 14, 0.7],
      [-71, 18, 4, 0.8],
      [108, 20, 14, 1],
      [146, 16, 15, 0.7],
      [176, 26, 1, 1.1],
    ])
      pumpkin(x, y, z, r, true);
    for (const [u, h, d, r] of [
      [81, 68, 0, 0.68],
      [133, 76, 6, 1],
      [182, 62, 0, 0.74],
      [-180, 68, 0, 0.78],
    ]) {
      for (const s of [-1, 1]) {
        carve(
          u + s * 10 * r,
          h,
          d,
          scale(
            [
              [-11 * s, 0],
              [s, 9],
              [17 * s, 11],
              [11 * s, -2],
              [4 * s, -1],
              [0, -7],
            ],
            r,
          ),
          0x322443,
        );
        gem(u + 2 * s, h, d + 5, 1.3, gold);
      }
      gem(u, h, d, 5, ink, 7);
    }
  }
  function harvest() {
    const x = -120;
    for (let i = -4; i <= 4; i++) {
      const angle = i * 0.35;
      const p = (t, v = 0, relief = 0) =>
        front(x, 24, -10, t * sin(angle) + v * cos(angle), t * cos(angle) - v * sin(angle), relief - Math.abs(i) * 1.7);
      const c = [0xf49a24, 0xa93032, 0xf9ca61][(i + 6) % 3];
      for (const s of [-1, 1]) {
        face(c, [p(0), p(39, s * 11), p(56, s * 9), p(65)], s > 0 ? 1.04 : 0.8);
        face(0xe55125, [p(40, 0, 0.7), p(53, s * 9, 0.7), p(63, 0, 0.7)], 0.94);
      }
      line(cream, p(0, 0, 1), p(49, 0, 1));
    }
    gem(x, 27, 8, 23, 0x8f482f, 24);
    gem(x, 51, 15, 14, 0x286e88);
    for (const s of [-1, 1]) gem(x + s * 5, 53, 27, 2.4, ink);
    carve(
      x,
      48,
      30,
      [
        [-7, 2],
        [7, 2],
        [0, -6],
      ],
      gold,
      4,
    );
    gem(x + 4, 40, 28, 3.8, ruby, 8);
    for (const [u, h, d, r] of [
      [-175, 19, 14, 0.88],
      [-65, 14, 7, 0.6],
      [104, 17, 18, 0.73],
      [151, 24, 7, 1.2],
      [196, 17, 12, 0.8],
    ])
      pumpkin(u, h, d, r);
    for (const u of [96, 189]) {
      for (let i = 0; i < 5; i++) {
        const tip = [u + 10 * i - 19, 55 + (i % 3) * 9, 2];
        line(gold, [u, 1, 3], tip);
        for (let j = 0; j < 7; j++) gem(tip[0] + (j % 2 ? 2 : -2), tip[1] - j * 3, 2, 2.5, 0xefad48, 4, 5);
      }
    }
  }
  function dumplings(x, z, s) {
    const p = (u, h, d) => [x + u * s, h * s, z + d * s];
    lathe(
      x,
      z,
      [
        [1, 16],
        [6, 16, 0x386594],
        [9, 22, white],
        [29, 37, 0xe5f5f9],
        [33, 38, 0x2c6bc3],
        [35, 38, white],
        [36, 34, gold],
        [34, 33, ruby],
        [34, 0, 0x793936],
      ].map(([h, r, c]) => [h * s, r * s, c]),
      16,
    );
    for (let i = 0; i < 10; i++) {
      const a = (tau * i) / 10;
      gem(...p(30 * cos(a), 21, 30 * sin(a)), 4 * s, 0x3969be, 4 * s, 6);
    }
    for (let i = 0; i < 7; i++) {
      const a = (tau * i) / 6;
      const center = i === 6 ? p(0, 45, 0) : p(22 * cos(a), 36, 22 * sin(a));
      gem(...center, 10 * s, [pink, white, 0xabdd98, 0xffc6ae, white, pink, white][i], 10 * s, 10);
      gem(...front(...center, -3 * s, 6 * s, 7 * s), 2.3 * s, white);
    }
    for (let i = 0; i < 2; i++) branch(p(14 + i * 7, 31, -13), p(41 + i * 11, 86, -17), 1.4 * s, 2.2 * s);
  }

  switch (id) {
    case "spring":
      tree(-125, 0, 1, [0xffb0d7, 0xffd2e2, 0xee6e99, 0xff97c0]);
      bridge(142, 7, 118, 0xeb4854, 0xffce8f);
      for (const x of [-171, -82, 84, 194]) flower(x, 15, 24, 8, pink);
      break;
    case "summer":
      lighthouse();
      break;
    case "autumn":
      tree(-115, 0, 1, [0xff922e, 0xffbf38, 0xd54622, 0xf66329]);
      tree(134, 4, 0.86, [0xe54a28, 0xff7928, 0xf4b638]);
      for (const x of [-179, -81, 102, 173]) pumpkin(x, 13, 15, 0.64);
      break;
    case "winter":
      snowman();
      break;
    case "newyear":
      midnight();
      break;
    case "lunar":
      pagoda();
      tree(127, 5, 0.76, [0xff5778, 0xf95652, 0xffbbac, 0xf8908a]);
      for (const side of [-1, 1]) {
        for (const [x, y, z, r] of [
          [206, 74, -29, 8],
          [183, 67, 17, 7],
          [170, 84, -28, 5.8],
        ]) {
          line(gold, [x * side, y, z], [x * side, 99, z]);
          lantern(x * side, y, z, r);
        }
        for (let i = 0; i < 19; i++) {
          const u = side * (56 + rng() * 140),
            d = rng() * 50 - 21;
          lathe(
            u,
            d,
            [
              [2, 4],
              [5, 4, brass],
              [6, 0, gold],
            ],
            6,
          );
        }
      }
      break;
    case "lantern":
      lanternFair();
      break;
    case "valentine":
      lathe(-119, 1, [
        [1, 31],
        [5, 31, brass],
        [8, 31, gold],
        [15, 22, 0xc84063],
        [17, 22, cream],
        [17, 0, gold],
      ]);
      carve(-119, 55, 0, scale(heart, 3), 0xf32c66, 13);
      carve(-132, 62, 12, scale(heart, 1.5), 0xff578e, 8);
      carve(-145, 68, 16, star(4, 7, 0.3), cream, 1);
      for (const [u, v, r] of [
        [-178, 61, 0.83],
        [-64, 73, 0.64],
        [92, 50, 1],
        [174, 72, 0.9],
      ]) {
        carve(u, v, 0, scale(heart, r), pink, 4);
        line(cream, [u, v - 10 * r, 0], [u - 4, 6, 0]);
      }
      bouquet(134, 3, 0.75);
      break;
    case "children":
      castle();
      break;
    case "qingming":
      willow();
      break;
    case "mothers":
      bouquet(-119, 1, 1.03);
      for (const [x, y, z, c] of [
        [106, 38, 4, ruby],
        [144, 65, 1, pink],
        [177, 48, 4, cream],
      ]) {
        branch([x - 4, 3, z], [x, y, z], 2, 1);
        for (const s of [-1, 1])
          carve(
            x + 6 * s,
            y * 0.48,
            z,
            [
              [-7 * s, -6],
              [2 * s, 4],
              [11 * s, 8],
              [8 * s, 1],
            ],
            leaf,
          );
        flower(x, y, z, 17, c);
      }
      break;
    case "fathers":
      fathers();
      break;
    case "dragonboat":
      dragon();
      break;
    case "qixi":
      magpies();
      break;
    case "ghost":
      waterLanterns();
      break;
    case "midautumn":
      moonFestival();
      break;
    case "national":
      skyline();
      break;
    case "halloween":
      halloween();
      break;
    case "thanksgiving":
      harvest();
      break;
    case "solstice":
      dumplings(-118, 0, 1);
      dumplings(133, 0, 0.84);
      for (const x of [-191, 88, 187]) {
        line(gold, [x, 71, 2], [x, 99, 2]);
        lantern(x, 71, 2, 9, x === 88 ? pink : ruby);
      }
      break;
    case "christmas":
      halo(-113, 83, 5, 17, cream);
      for (const x of [105, 137, 168]) {
        line(gold, [x, 70, 9], [x, 99, 9]);
        carve(x, x === 137 ? 64 : 74, 9, star(5, x === 137 ? 14 : 9), gold, 3);
      }
      break;
  }
  return { id, primary: key, secondary: fill, lights };
}

// Small two-colour sprites are stamped into the existing sample buffer. They
// stay legible when viewed edge-on and disappear behind solid ornaments.
const motes = {
  petal: ["..2..2.", ".222111", ".211111", ".11111.", "..111..", "....1..", "......."],
  bubble: ["..222..", ".2...1.", "2.2...1", "2.....1", "1.....1", ".1...2.", "..122.."],
  heart: [".22.11.", "2211111", "2111111", ".11111.", "..111..", "...1...", "......."],
  lantern: [".22222.", ".12221.", ".12221.", ".12221.", "..121..", "..111..", "...2..."],
  star: ["...2...", "...2...", "2222222", ".22111.", "..111..", ".11.11.", ".1...1."],
  ember: ["....1..", "...11..", "..111..", ".11211.", ".12221.", ".12221.", "..121.."],
  leaf: ["...2...", ".1.2.1.", ".11211.", "1112111", ".11211.", "...2...", "....2.."],
};
const moteColors = {
  petal: [pink, white],
  bubble: [0x8ddbff, white],
  heart: [pink, white],
  lantern: [0xff712e, cream],
  star: [gold, white],
  ember: [0xff712e, cream],
  leaf: [0xff852f, gold],
};

function stamp(frame, point, rows, radius, alpha, base, bright) {
  const [x, y, depth] = point;
  const { width, height } = frame.image;
  const lo = Math.max(0, Math.ceil(x - radius)),
    hi = Math.min(width - 1, Math.ceil(x + radius) - 1);
  const bottom = Math.min(height - 1, Math.ceil(y + radius) - 1),
    step = 3.5 / radius;
  for (let v = Math.max(0, Math.ceil(y - radius)); v <= bottom; v++) {
    const row = rows[Math.floor((v - y) * step + 3.5)];
    for (let u = lo; u <= hi; u++) {
      const i = v * width + u;
      if (frame.depth[i] >= depth) continue;
      const pixel = row?.[Math.floor((u - x) * step + 3.5)];
      if (!pixel || pixel === ".") continue;
      const src = pixel === "1" ? base : bright,
        dest = frame.pixels[i];
      const r = (src >> 16) * alpha + (dest & 255) * (1 - alpha);
      const g = ((src >> 8) & 255) * alpha + ((dest >> 8) & 255) * (1 - alpha);
      const b = (src & 255) * alpha + ((dest >> 16) & 255) * (1 - alpha);
      frame.pixels[i] = (dest & 0xff000000) | (b << 16) | (g << 8) | r;
    }
  }
}

// Only these few lights and small moving details are redrawn between camera
// changes. They use the tank's own simulation clock and its depth buffer.
export function paintSeasonLights(frame, options, seconds, glint, line, project) {
  const { id, primary, secondary } = frame.season;
  const { motion = "full", particles = true, ambient, weather } = options ?? {};
  const soft = motion === "soft",
    paused = motion === "off";
  const t = paused ? 0 : seconds * (soft ? 0.48 : 1);
  const size = frame.camera.scale;
  const glow = (p, r, c, alpha, star = false) => glint(frame, p, size * r, c, alpha, star);
  if (id === "newyear") {
    const anchor = front(-115, 55, -4, 0, 0, 27);
    for (const [radius, a] of [
      [17, t * 0.74],
      [11, -0.5 + t * 0.0617],
    ]) {
      line(frame, white, anchor, front(...anchor, sin(a) * radius, cos(a) * radius));
    }
  }
  if (paused) return;
  // Small moving caustics at the water line remain when particles are hidden.
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.4 + t * 0.75;
    glow([i * 54 - 189 + sin(angle) * 19, 94, cos(angle) * 35], 1.9, secondary, 0.32 + 0.22 * sin(2 * angle), true);
  }
  if (id === "summer") {
    const a = t * 1.5;
    glow([-116 + cos(a) * 13, 73, sin(a) * 13], 11, cream, 0.7);
  }
  if (!particles) return;
  const kind = ambient && ambient !== "auto" ? ambient : weather;
  if ((!kind || kind === "spark") && (id === "newyear" || id === "national")) {
    for (let k = 0; k < (soft ? 1 : 3); k++) {
      const phase = (t * 0.41 + k * 0.37) % 1;
      const u = [-53, 42, 171][k],
        h = [72, 67, 70][k];
      const r = 4 + Math.sqrt(phase) * 19;
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        glow(front(u, h, -12, r * cos(a), r * sin(a) - phase * phase * 17), 1.8, i % 2 ? gold : secondary, 1 - phase, true);
      }
    }
  }
  if (id === "solstice" && (!kind || kind === "snow")) {
    for (const x of [-118, 133])
      for (let i = 0; i < 10; i++) {
        const p = (i / 10 + t * 0.23) % 1;
        glow([x - 5 + sin(7 * p) * 5, 50 + p * 39, 0], 2 + p * 2.6, white, 0.52 * sin(Math.PI * p));
      }
  }
  const snow = kind === "snow",
    rain = kind === "rain",
    rows = motes[kind];
  const fall = snow || rain || kind === "petal" || kind === "leaf";
  const count = rows ? (soft ? 10 : 23) : soft ? 16 : 42;
  const warm = kind === "ember" || kind === "lantern";
  const colors = moteColors[kind];
  const point = [];
  for (let i = 0; i < count; i++) {
    const p = (t * (rain ? 0.32 : 0.057 + 0.01 * (i % 5)) + i * 0.618) % 1;
    const x = ((i * 137) % 425) - 211 + sin(p * tau + i) * 6,
      z = ((i * 29) % 69) - 34;
    const y = (fall ? 1 - p : p) * 88 + 4;
    const strength = sin(Math.PI * p) * (0.77 + 0.22 * sin(t * 1.9 + i));
    if (rain) {
      line(frame, 0x85b3b7, [x, y, z], [x - 1, y - 4, z]);
    } else if (rows) {
      const radius = (kind === "lantern" ? 4.5 : 3.4) * (1 + 0.2 * sin(i + t * 2));
      // Restrict the soft bloom to nearby lights, even at maximum zoom.
      if (warm && z > 0) glint(frame, [x, y, z], Math.min(13, size * radius * 1.6), gold, strength * 0.38, false);
      project(frame.camera, x, y, z, point);
      stamp(frame, point, rows, Math.max(2, size * radius), strength, colors[0], colors[1]);
    } else {
      const c = snow ? white : i % 3 === 0 ? primary : i % 3 === 1 ? secondary : cream;
      glow([x, y, z], (i % 3) * 0.36 + 1.12, c, strength, !snow || i % 4 === 1);
    }
  }
}
