// Cross sections run from tail to snout. The low-poly mesh and its markings are
// built once; the tank and the illustrated catalogue share these same vertices.
const shapes = {
  cory: [
    [-6, 0.35, 0.6, 0.4],
    [-3, 1.6, 2.1, 1.1],
    [1, 2.4, 3.4, 1.55],
    [4.7, 2.25, 2.2, 1.65],
    [7, 0.7, 0.1, 1.4],
  ],
  puffer: [
    [-4.5, 0.45, 0.65, 0.65],
    [-3, 2.7, 3.5, 3.3],
    [0.4, 3.9, 4.4, 4.6],
    [3.8, 2.9, 3.7, 3.3],
    [5.1, 1.2, 0.9, 1.1],
  ],
  clown: [
    [-5.4, 0.55, 0.8, 0.8],
    [-3.7, 1.25, 2.4, 2.1],
    [-0.8, 2.1, 3.8, 3.3],
    [2.2, 2.15, 3.7, 3.1],
    [4.6, 1.6, 2.5, 2],
    [6.2, 0.4, 0.5, 0.5],
  ],
  glider: [
    [-7.8, 0.35, 0.6, 0.5],
    [-3.8, 1.05, 1.45, 1.2],
    [2.1, 1.6, 1.95, 1.55],
    [6, 1.05, 1.35, 1],
    [8, 0.3, 0.2, 0.3],
  ],
  lionfish: [
    [-6, 0.4, 0.8, 0.7],
    [-3.4, 1.5, 2.6, 2.6],
    [0.7, 2.15, 3.7, 3.65],
    [4.4, 2.25, 3.1, 2.6],
    [6.7, 0.95, 1.25, 0.85],
  ],
  marlin: [
    [-8.1, 0.35, 0.5, 0.5],
    [-4.6, 1.1, 1.65, 1.15],
    [1, 1.95, 2.7, 2.05],
    [5.3, 1.4, 1.4, 1.1],
    [7.8, 0.4, 0.45, 0.3],
  ],
  angler: [
    [-6.7, 0.4, 0.8, 0.8],
    [-3.5, 1.9, 2.7, 2.7],
    [0.9, 3.05, 4.4, 3.9],
    [4.7, 2.85, 4, 3.3],
    [7.6, 1.8, 1.05, 1.75],
  ],
  whaleshark: [
    [-10, 0.35, 0.65, 0.65],
    [-5.8, 1.55, 1.9, 1.3],
    [-1.1, 2.85, 3.1, 2.05],
    [4.7, 3.6, 2.6, 2],
    [8.1, 3.3, 1.6, 1.3],
    [9.5, 2.3, 0.5, 0.6],
  ],
};

function buildModel(form, rings) {
  const faces = [];
  const lines = [];
  function face(ink, ...vertices) {
    const facet = { ink, vertices, diffuse: 1 };
    faces.push(facet);
    return facet;
  }
  const line = (ink, a, b) => lines.push({ ink, vertices: [a, b] });
  // Body, highlight, accent, shadow correspond to each species' catalogue palette.
  const body = 0,
    light = 1,
    accent = 2,
    dark = 3;
  function surface(u, h, side, lift = 0) {
    // h is a signed fraction of the local top / belly height.
    let i = 1;
    while (i < rings.length - 1 && u > rings[i][0]) i++;
    const a = rings[i - 1],
      b = rings[i];
    const p = (u - a[0]) / (b[0] - a[0]);
    const at = (j) => a[j] + (b[j] - a[j]) * p;
    const magnitude = Math.abs(h);
    const width =
      magnitude <= 0.58
        ? 1 - (0.2 * magnitude) / 0.58
        : (0.8 * (1 - magnitude)) / 0.42;
    return [u, h * at(h < 0 ? 3 : 2), side * (at(1) * width + lift)];
  }
  const tailRoot = [rings[0][0], 0, 0];
  const broadTail = form === "angler" || form === "clown" || form === "puffer";
  const tailHeight = form === "puffer" ? 2 : form === "whaleshark" ? 5.5 : 3.3;
  const tailLength = broadTail ? 3.1 : 4.3;
  const upper = [tailRoot[0] - tailLength, tailHeight, 0];
  const lower = [
    tailRoot[0] - tailLength - (form === "glider" ? 2 : 0),
    -tailHeight * 0.8,
    0,
  ];
  const notch = [tailRoot[0] - (broadTail ? tailLength + 0.8 : 1.5), 0, 0];
  face(body, tailRoot, upper, notch);
  face(broadTail ? body : dark, tailRoot, notch, lower);
  line(accent, upper, notch);
  line(accent, notch, lower);

  for (const side of [-1, 1]) {
    for (let i = 1; i < rings.length; i++) {
      const u0 = rings[i - 1][0],
        u1 = rings[i][0];
      for (const [top, bottom, ink, diffuse] of [
        [1, 0.58, body, 1.16],
        [0.58, 0, body, 1.04],
        [0, -0.58, form === "puffer" ? light : body, .92],
        [-0.58, -1, form === "whaleshark" || form === "puffer" ? light : dark, .88],
      ]) {
        face(
          ink,
          surface(u0, top, side),
          surface(u1, top, side),
          surface(u1, bottom, side),
          surface(u0, bottom, side),
        ).diffuse = diffuse;
      }
    }
    for (const end of [rings[0], rings[rings.length - 1]]) {
      const u = end[0];
      face(
        body,
        surface(u, 1, side),
        surface(u, 0.58, side),
        surface(u, 0, side),
        [u, 0, 0],
      );
      face(
        dark,
        [u, 0, 0],
        surface(u, 0, side),
        surface(u, -0.58, side),
        surface(u, -1, side),
      );
    }
    const patch = (ink, u, h, du, dh) => {
      const spot = (x, y) => surface(x, y, side, 0.09);
      face(
        ink,
        spot(u - du, h),
        spot(u, h + dh),
        spot(u + du, h),
        spot(u, h - dh),
      );
    };
    const stripe = (ink, u, width, drift) => {
      const heights = [0.99, 0.58, 0, -0.58, -0.9];
      for (let i = 1; i < heights.length; i++) {
        const point = (h, edge) => surface(u + drift * h + edge, h, side, 0.06);
        const a = heights[i - 1],
          b = heights[i];
        face(
          ink,
          point(a, -width),
          point(a, width),
          point(b, width),
          point(b, -width),
        );
      }
    };
    const flankFin = (base, rear, tip, ink = accent) => {
      const root = surface(base, -0.18, side, 0.09);
      face(
        ink,
        root,
        [tip[0], tip[1], tip[2] * side],
        surface(rear, -0.36, side, 0.09),
      );
    };
    switch (form) {
      case "cory":
        stripe(accent, 3.3, 0.55, -0.65);
        for (const u of [-2, -0.35, 1.25]) patch(accent, u, 0.56, 0.7, 0.22);
        for (let i = 0; i < 3; i++) {
          line(
            light,
            [6.5, -0.9, side * 0.8],
            [6.4 + i * 0.75, -2.7 + i * 0.3, side * (2.5 - i * 0.35)],
          );
        }
        flankFin(2, -0.2, [-1, -1.35, 4.1], body);
        break;
      case "puffer":
        for (const [u, h, du] of [
          [-2, 0.52, 0.65],
          [-0.1, 0.75, 0.62],
          [1.5, 0.4, 0.7],
          [-0.65, 0.22, 0.48],
          [2.6, 0.79, 0.4],
        ]) {
          patch(accent, u, h, du, 0.17);
        }
        flankFin(0.8, -0.5, [-1.6, 0.2, 4.9], light);
        break;
      case "clown":
        for (const [u, w, slant] of [
          [-3.8, 0.5, 0.26],
          [-0.45, 0.72, -0.5],
          [3.5, 0.55, 0.5],
        ]) {
          stripe(accent, u, w + 0.16, slant);
          stripe(light, u, w, slant);
        }
        flankFin(1.9, 0.3, [0.1, -1.5, 3.8], body);
        break;
      case "glider": {
        const wingRoot = surface(2.4, -0.1, side, 0.1),
          tip = [-6.2, 1, 8.7 * side];
        face(
          accent,
          wingRoot,
          tip,
          [-3.5, 0.4, 5.6 * side],
          surface(-1, -0.23, side),
        );
        line(light, wingRoot, tip);
        line(body, wingRoot, [-3.5, 0.45, 5.7 * side]);
        flankFin(-2.1, -3.8, [-5, -0.6, 3.7]);
        break;
      }
      case "lionfish": {
        for (const u of [-3.8, -1.45, 1.15, 3.8]) stripe(light, u, 0.38, -0.78);
        const root = surface(2.3, -0.12, side, 0.18);
        let last = surface(-1, -0.42, side);
        for (let i = 0; i < 5; i++) {
          const tip = [-5 + i * 0.82, -3 + i * 0.75, (4.2 + i * 0.73) * side];
          face(i % 2 ? accent : body, root, last, tip);
          line(light, root, tip);
          last = tip;
        }
        break;
      }
      case "marlin":
        for (const u of [-3.5, -1.7, 0.1, 1.9])
          patch(accent, u, 0.43, 0.32, 0.25);
        flankFin(2.1, -0.7, [-4.5, -1.1, 4.9], dark);
        break;
      case "angler":
        for (const u of [-2, -0.4, 1.35]) patch(accent, u, -0.22, 0.24, 0.11);
        line(
          dark,
          surface(3.8, -0.17, side, 0.13),
          surface(7.5, -0.45, side, 0.13),
        );
        for (const u of [4.6, 5.65, 6.55]) {
          face(
            light,
            surface(u, -0.14, side, 0.14),
            surface(u + 0.43, -0.18, side, 0.14),
            surface(u + 0.27, -0.52, side, 0.14),
          );
        }
        flankFin(0.3, -1.4, [-2.7, -2.9, 4.1], dark);
        break;
      case "whaleshark":
        for (let i = 0; i < 7; i++) {
          const u = -5.8 + 1.75 * i;
          patch(light, u, 0.71, 0.32, 0.11);
          patch(accent, u + 0.62, 0.4, 0.27, 0.1);
          if (i > 1) patch(light, u - 0.26, 0.12, 0.24, 0.075);
        }
        for (const u of [3.15, 3.72, 4.29])
          line(
            dark,
            surface(u, 0.28, side, 0.09),
            surface(u - 0.22, -0.18, side, 0.09),
          );
        flankFin(2, -1.4, [-3.4, -0.8, 6.25], body);
        line(
          dark,
          surface(8.15, -0.17, side, 0.07),
          surface(9.4, -0.17, side, 0.07),
        );
        break;
    }
    const eyeAt = {
      cory: 4.3,
      puffer: 3.1,
      clown: 4.7,
      glider: 5.8,
      lionfish: 4.5,
      marlin: 5,
      angler: 4.55,
      whaleshark: 7.05,
    }[form];
    const eyeWidth = form === "puffer" || form === "angler" ? 0.8 : 0.52;
    patch(light, eyeAt, 0.32, eyeWidth, 0.26);
    patch(0x192934, eyeAt + 0.08, 0.32, eyeWidth * 0.65, 0.19);
  }
  const dorsal = (u, h, length, rise, ink) =>
    face(
      ink,
      [u, h, 0],
      [u - length * 0.72, h + rise, 0],
      [u - length, h * 0.65, 0],
    );
  switch (form) {
    case "cory":
      dorsal(1, 3, 4, 2, accent);
      break;
    case "puffer":
      dorsal(-1.8, 3.5, 1.6, 1, accent);
      break;
    case "clown":
      dorsal(2, 3.4, 5, 1.25, body);
      break;
    case "lionfish":
      for (let i = 0; i < 7; i++) {
        const u = 3.4 - i * 1.1,
          h = surface(u, 1, 1)[1] - 0.15;
        const tip = [u - 1.05, h + 3.4 - i * 0.23, 0];
        face(accent, [u, h, 0], tip, [u - 0.78, h - 0.12, 0]);
        line(light, [u, h, 0], tip);
      }
      break;
    case "marlin":
      face(body, [7.2, 0.55, 0], [13, 0.65, 0], [7.2, -0.2, 0]);
      line(light, [7.25, 0.55, 0], [13, 0.65, 0]);
      face(dark, [3.3, 2.1, 0], [2.1, 6.3, 0], [-2, 5.5, 0], [-5.4, 1.1, 0]);
      for (let i = 0; i < 4; i++)
        line(accent, [1.6 - i * 1.3, 2.1, 0], [1.9 - i * 1.2, 6 - i * 0.35, 0]);
      break;
    case "angler": {
      const stem = [
        [2.4, 3.6, 0],
        [3, 6.6, 0],
        [5.3, 7.7, 0],
        [7, 7.1, 0],
        [7.45, 5.8, 0],
      ];
      for (let i = 1; i < stem.length; i++) line(accent, stem[i - 1], stem[i]);
      for (const side of [-1, 1]) {
        face(
          accent,
          [7.45, 6, 0],
          [8.45, 4.9, 0],
          [7.45, 3.95, 0],
          [7.45, 4.95, side * 0.95],
        );
        face(
          light,
          [7.45, 6, 0],
          [7.45, 4.95, side * 0.95],
          [7.45, 3.95, 0],
          [6.35, 4.9, 0],
        );
      }
      break;
    }
    case "whaleshark":
      dorsal(0.9, 2.9, 4.5, 3.2, body);
      dorsal(-5.4, 1.8, 2.2, 1.6, body);
      break;
  }
  const vertices = [], indices = new Map();
  function indexPoint(point) {
    const key = point.join(",");
    if (!indices.has(key)) {
      indices.set(key, vertices.length);
      vertices.push(point);
    }
    return indices.get(key);
  }
  for (const primitive of [...faces, ...lines]) {
    primitive.vertices = primitive.vertices.map(indexPoint);
  }
  return { faces, lines, vertices, tailX: tailRoot[0], mouthX: rings.at(-1)[0] };
}

export const fishModels = new Map(
  Object.entries(shapes).map(([form, rings]) => [
    form,
    buildModel(form, rings),
  ]),
);
