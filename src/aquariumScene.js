import { fishCatalog, fishById } from "../shared/fish-catalog.js";
import { fishModels } from "./aquariumFishModels.js";
import { makeTankSeason, paintSeasonLights } from "./aquariumSeason.js";
// The glass, scenery and swimming paths share a perspective camera.
export const tankWidth = 448;
export const tankHeight = 182;
const surface = 94;
const tau = Math.PI * 2;
const clamp = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a, b, t) => a + (b - a) * t;

function noise(seed) {
  let n = seed >>> 0;
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export const tankHalfLength = 230;
const layoutSpacing = tankHalfLength / 146;
const driftwoodOffset = -54;
const focalDistance = 900;

function viewPoint(camera, x, y, z, out = []) {
  const horizontal = camera.sy * x + camera.cy * z;
  const elevation = y - 62;
  const depth = camera.cp * horizontal + camera.sp * elevation;
  const perspective = focalDistance / (focalDistance - depth);
  out[0] = (camera.cy * x - camera.sy * z) * perspective;
  out[1] = (camera.sp * horizontal - camera.cp * elevation) * perspective;
  out[2] = depth * perspective;
  return out;
}

export function tankCamera(yaw = -0.53, pitch = 0.23, width = tankWidth, height = tankHeight,
  { zoom = 1, offsetX = 0, offsetY = 0 } = {}) {
  pitch = Math.max(0.015, Math.min(1.48, pitch));
  yaw %= tau;
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const camera = { yaw, pitch, cy, sy, cp, sp };
  // Fit the bounding box, including headroom for new fish, at each orbit angle.
  const corners = [];
  for (const x of [-tankHalfLength, tankHalfLength])
    for (const z of [-42, 42])
      for (const y of [-4, 135]) corners.push(viewPoint(camera, x, y, z));
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  const top = Math.min(...ys),
    bottom = Math.max(...ys);
  const scale = zoom * Math.min(
    (width * (1 - 16 / tankWidth)) / (right - left),
    (height * (1 - 10 / tankHeight)) / (bottom - top),
  );
  return {
    ...camera,
    width,
    height,
    strokeWidth: Math.max(1, 0.85 * width / tankWidth),
    zoom, offsetX, offsetY, scale,
    centerX: (left + right) / 2 - offsetX * width / scale,
    centerY: (top + bottom) / 2 - offsetY * height / scale,
  };
}

export function zoomTank(camera, factor, focusX = 0.5, focusY = 0.5) {
  const zoom = Math.min(3, Math.max(0.7, camera.zoom * factor));
  if (zoom === camera.zoom) return camera;
  // Keep the point under the cursor still when inspecting a detail. Centre the full-tank overview.
  const ratio = Math.max(1, zoom) / Math.max(1, camera.zoom);
  const offsetX = camera.offsetX * ratio + (clamp(focusX) - 0.5) * (1 - ratio);
  const offsetY = camera.offsetY * ratio + (clamp(focusY) - 0.5) * (1 - ratio);
  const limit = Math.max(0, (zoom - 1) / 2);
  const withinTank = offset => Math.max(-limit, Math.min(limit, offset));
  return tankCamera(camera.yaw, camera.pitch, camera.width, camera.height,
    { zoom, offsetX: withinTank(offsetX), offsetY: withinTank(offsetY) });
}

function projectInto(camera, x, y, z, out) {
  const p = viewPoint(camera, x, y, z, out);
  p[0] = (camera.width ?? tankWidth) / 2 + camera.scale * (p[0] - camera.centerX);
  p[1] = (camera.height ?? tankHeight) / 2 + camera.scale * (p[1] - camera.centerY);
  return p;
}

export function project(camera, [x, y, z]) {
  return projectInto(camera, x, y, z);
}

function surfaceBuffer(width = tankWidth, height = tankHeight) {
  const image = new ImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  const depth = new Float32Array(pixels.length);
  depth.fill(-Infinity);
  return { image, pixels, depth };
}

function color(rgb, light = 1) {
  const channel = (v) => Math.min(255, Math.round((v & 255) * light));
  return (
    (0xff000000 |
      (channel(rgb) << 16) |
      (channel(rgb >> 8) << 8) |
      channel(rgb >> 16)) >>>
    0
  );
}

// A small depth buffer lets a fish pass behind the wood, or through the foreground.
function triangle(buf, a, b, c, ink) {
  if (a[1] > b[1]) [a, b] = [b, a];
  if (b[1] > c[1]) [b, c] = [c, b];
  if (a[1] > b[1]) [a, b] = [b, a];
  const ax = b[0] - a[0], ay = b[1] - a[1];
  const bx = c[0] - a[0], by = c[1] - a[1];
  const det = ax * by - ay * bx;
  if (Math.abs(det) < 0.01) return;
  const az = b[2] - a[2], bz = c[2] - a[2];
  const dzdx = (az * by - bz * ay) / det, dzdy = (ax * bz - bx * az) / det;
  const longSlope = bx / by, upperSlope = ay ? ax / ay : 0;
  const lowerSlope = c[1] === b[1] ? 0 : (c[0] - b[0]) / (c[1] - b[1]);
  const { width, height } = buf.image;
  const lastRow = Math.min(height - 1, Math.floor(c[1]));
  // Only visit the covered span of each row. Thin, slanting panes otherwise scan most of the tank.
  for (let y = Math.max(0, Math.ceil(a[1])); y <= lastRow; y++) {
    const row = y - a[1];
    const x1 = a[0] + row * longSlope;
    const x2 = ay && y <= b[1] ? a[0] + row * upperSlope : b[0] + (y - b[1]) * lowerSlope;
    const left = Math.max(0, Math.ceil(Math.min(x1, x2)));
    const right = Math.min(width - 1, Math.floor(Math.max(x1, x2)));
    let z = a[2] + (left - a[0]) * dzdx + row * dzdy;
    const end = y * width + right;
    for (let index = y * width + left; index <= end; index++, z += dzdx) {
      if (z >= buf.depth[index]) {
        buf.depth[index] = z;
        buf.pixels[index] = ink;
        if (buf.fishIds) buf.fishIds[index] = buf.fishId;
      }
    }
  }
}

function rasterFace(buf, vertices, ink) {
  const points = vertices.map((p) => project(buf.camera, p));
  fillFace(buf, points, ink);
}

function fillFace(buf, points, ink) {
  for (let i = 2; i < points.length; i++)
    triangle(buf, points[0], points[i - 1], points[i], ink);
}

function rasterLine(buf, a, b, ink, depthBias = 0.3) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const steep = Math.abs(dy) > Math.abs(dx);
  const major = steep ? 1 : 0, minor = 1 - major;
  const span = b[major] - a[major];
  // Measure thickness perpendicular to the stroke so a sloping rim stays as visible as a vertical one.
  const halfSpan = 0.5 * buf.camera.strokeWidth * (span ? Math.hypot(dx, dy) / Math.abs(span) : 1);
  const { width, height } = buf.image;
  const first = Math.max(0, Math.round(Math.min(a[major], b[major])));
  const last = Math.min((steep ? height : width) - 1, Math.round(Math.max(a[major], b[major])));
  for (let i = first; i <= last; i++) {
    const t = span ? clamp((i - a[major]) / span) : 0;
    const center = mix(a[minor], b[minor], t);
    const z = mix(a[2], b[2], t) + depthBias;
    const end = Math.min((steep ? width : height) - 1, Math.floor(center + halfSpan));
    for (let j = Math.max(0, Math.ceil(center - halfSpan)); j <= end; j++) {
      const index = steep ? i * width + j : j * width + i;
      if (z >= buf.depth[index]) {
        buf.depth[index] = z;
        buf.pixels[index] = ink;
        if (buf.fishIds) buf.fishIds[index] = buf.fishId;
      }
    }
  }
}

function face(buf, rgb, vertices, light = 1) {
  const ink = color(rgb, light);
  if (buf.geometry) buf.geometry.push({ vertices, ink });
  else rasterFace(buf, vertices, ink);
}

function line(buf, rgb, from, to, depthBias = 0.3) {
  const ink = color(rgb);
  if (buf.geometry) buf.geometry.push({ vertices: [from, to], ink, depthBias });
  else rasterLine(buf, project(buf.camera, from), project(buf.camera, to), ink, depthBias);
}

function rock(buf, x, y, z, size, h, rgb, rng) {
  const base = [],
    rim = [];
  for (let i = 0; i < 7; i++) {
    const a = (i * tau) / 7,
      r = size * (0.77 + rng() * 0.25);
    base.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.78]);
    rim.push([
      x + Math.cos(a) * r * 0.73 - 1,
      y + h * (0.69 + rng() * 0.29),
      z + Math.sin(a) * r * 0.57,
    ]);
  }
  for (let i = 0; i < 7; i++) {
    const j = (i + 1) % 7;
    face(
      buf,
      rgb,
      [base[i], base[j], rim[j], rim[i]],
      0.53 + 0.3 * (1 - Math.cos((i * tau) / 7)),
    );
    face(buf, rgb, [rim[i], rim[j], [x - 1, y + h, z]], 1.12 + rng() * 0.21);
  }
}

function branch(buf, a, b, r1, r2) {
  const ring = (p, r, i) => [
    p[0] + Math.cos((i * tau) / 6) * r,
    p[1] - Math.cos((i * tau) / 6) * r * 0.22,
    p[2] + Math.sin((i * tau) / 6) * r,
  ];
  for (let i = 0; i < 6; i++)
    face(buf, [0x8a5838, 0x66432e, 0x503324, 0x34241e, 0x574033, 0x936343][i], [
      ring(a, r1, i),
      ring(a, r1, i + 1),
      ring(b, r2, i + 1),
      ring(b, r2, i),
    ]);
}

// Folded lance-shaped leaves have a bright upper plane and a darker underside.
function rosette(buf, x, y, z, size, rng, palette) {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + rng() * 0.5,
      length = size * (0.52 + 0.58 * rng()),
      c = Math.cos(a),
      s = Math.sin(a);
    const root = [x, y, z],
      tip = [
        x + c * length * 0.82,
        y + length * (0.62 + 0.38 * rng()),
        z + s * length * 0.82,
      ];
    const mid = [
        x + c * length * 0.39,
        y + length * 0.7,
        z + s * length * 0.39,
      ],
      w = length * 0.19;
    const left = [mid[0] - s * w, mid[1] - 2, mid[2] + c * w],
      right = [mid[0] + s * w, mid[1] - 2, mid[2] - c * w];
    face(buf, palette[0], [root, left, mid]);
    face(buf, palette[1], [mid, left, tip]);
    face(buf, palette[2], [root, mid, right]);
    face(buf, palette[0], [mid, tip, right]);
    if (length > 11) line(buf, palette[3], mid, tip);
  }
}

// Rows of paired leaves form soft silhouettes behind the angular foreground plants.
const greenStem = [0x355a47, 0x2c564b, 0x4c7359, 0x759169];
const copperStem = [0x634d42, 0x794f44, 0xa96550, 0xca8965];

function stemPlant(buf, x, z, height, rng, palette = greenStem) {
  const lean = (rng() - 0.5) * 14;
  const nodes = Math.round(height / 5);
  const point = (t) => [
    x + lean * t * t + Math.sin(t * 4) * 2,
    2 + height * t,
    z + t * 3,
  ];
  for (let i = 1; i <= nodes; i++) {
    const t = i / nodes,
      base = point(t);
    line(buf, palette[0], point((i - 1) / nodes), base);
    for (const side of [-1, 1]) {
      const w = side * (3 + 4 * Math.sin(Math.PI * t)) * (0.8 + 0.3 * rng());
      const [px, py, pz] = base;
      const tip = [px + w, py + 3.5, pz + side * 1.2];
      const fold = [px + w * 0.55, py + 2, pz + 1];
      face(buf, palette[1], [base, [px + w * 0.36, py + 4, pz], tip, fold]);
      face(buf, t > 0.7 ? palette[3] : palette[2], [
        base,
        fold,
        tip,
        [px + w * 0.6, py + 0.2, pz],
      ]);
    }
  }
}

function ribbonGrass(buf, x, z, height, rng) {
  for (let blade = 0; blade < 6; blade++) {
    const bend = (rng() - 0.5) * 22,
      sweep = rng() * tau;
    const h = height * (0.55 + 0.45 * rng());
    const bladeWidth = 1 + rng() * 1.25,
      start = x + (rng() - 0.5) * 7;
    const edge = (t, side) => [
      start +
        bend * t +
        Math.sin(t * 5 + sweep) * 4 * t +
        side * bladeWidth * (1 - t),
      2 + h * t,
      z + Math.sin(sweep) * 6 * t + side * 0.8 * (1 - t),
    ];
    for (let j = 0; j < 5; j++) {
      const a = j / 5,
        b = (j + 1) / 5;
      face(buf, blade % 2 ? 0x285947 : 0x33624f, [
        edge(a, -1),
        edge(a, 1),
        edge(b, 1),
        edge(b, -1),
      ]);
      line(buf, blade % 2 ? 0x406d57 : 0x4c8165, edge(a, 1), edge(b, 1));
    }
  }
}

// Broad, folded leaves on short stalks give the lower banks a different silhouette.
function anubias(buf, x, y, z, size, rng) {
  const turn = rng() * tau;
  for (let leaf = 0; leaf < 6; leaf++) {
    const angle = turn + leaf * 2.4, dx = Math.cos(angle), dz = Math.sin(angle);
    const length = size * (0.6 + rng() * 0.45);
    const leafPoint = (along, up, across = 0) => [
      x + length * (along * dx - across * dz),
      y + length * up,
      z + length * (along * dz + across * dx),
    ];
    const base = leafPoint(0.26, 0.49), ridge = leafPoint(0.61, 0.81), tip = leafPoint(0.98, 0.7);
    line(buf, 0x476447, [x, y, z], base);
    for (const side of [-1, 1]) {
      const shoulder = leafPoint(0.43, 0.58, side * 0.2);
      const edge = leafPoint(0.72, 0.67, side * 0.22);
      face(buf, side < 0 ? 0x3d7960 : 0x295a4b, [base, shoulder, ridge]);
      face(buf, side < 0 ? 0x60976a : 0x447953, [shoulder, edge, tip, ridge]);
    }
  }
}

// Joined wedge stones form an open tunnel, with a front, back and shaded underside.
function mossyArch(buf, x, z, rng) {
  const angle = -0.46, c = Math.cos(angle), s = Math.sin(angle);
  const place = (u, h, depth) => [x + c * u + s * depth, h, z - s * u + c * depth];
  for (const side of [-1, 1]) {
    const [px, , pz] = place(side * 25, 1, 0);
    rock(buf, px, 1, pz, 11, 10, 0x646a61, rng);
  }
  const stoneCount = 9;
  const rim = Array.from({length: stoneCount + 1}, (_, i) => {
    const a = Math.PI * i / stoneCount;
    const radius = 30 + rng() * 2;
    return { inner: [20 * Math.cos(a), 8 + 20 * Math.sin(a)],
      outer: [radius * Math.cos(a), 8 + (radius - 1) * Math.sin(a)] };
  });
  const stones = [0x879084, 0x747d75, 0x82877a, 0x949789];
  const moss = [0x536e40, 0x809753, 0x3a553b, 0xa4ad68];
  for (let i = 0; i < stoneCount; i++) {
    const a = rim[i], b = rim[i + 1], front = 6 + rng() * 1.5, back = -7 - rng() * 2;
    const stone = stones[i % stones.length];
    const outline = [a.inner, a.outer, b.outer, b.inner];
    face(buf, stone, outline.map(([u,h]) => place(u,h,back)), 0.71);
    face(buf, stone, outline.map(([u,h]) => place(u,h,front)), 0.92);
    face(buf, stone, [place(...a.outer,back), place(...b.outer,back), place(...b.outer,front), place(...a.outer,front)], 1.14);
    face(buf, stone, [place(...a.inner,back), place(...b.inner,back), place(...b.inner,front), place(...a.inner,front)], 0.49);
    for (const end of [a,b])
      face(buf, stone, [place(...end.inner,front), place(...end.outer,front), place(...end.outer,back), place(...end.inner,back)], 0.78);
    line(buf, 0x556057, place(...a.inner,front), place(...a.outer,front));
    if (i > 0 && i < 6) {
      const [mx, my, mz] = place((a.outer[0] + b.outer[0]) / 2, (a.outer[1] + b.outer[1]) / 2, 2);
      rock(buf, mx, my - 1.8, mz, 4 + rng() * 2, 2.6, 0x6c804c, rng);
      if (i % 2) rosette(buf, mx, my, mz, 4 + rng() * 2, rng, moss);
    }
    if (i === 2 || i === 6) {
      // Moss wraps over the lip in two patches, leaving the centre keystone visible.
      const u = (a.outer[0] + b.outer[0]) / 2, top = (a.outer[1] + b.outer[1]) / 2;
      for (let tuft = -2; tuft <= 2; tuft++) {
        const start = place(u + tuft * 1.6, top + 1 - Math.abs(tuft) * 0.7, front - 0.5);
        const fold = place(u + tuft * 1.7, start[1] - 2, front + 0.8);
        const tip = place(u + tuft * 1.8 - 0.8, fold[1] - (tuft % 2 ? 3 : 5), front + 1);
        face(buf, tuft % 2 ? 0x78905a : 0x557747, [start, [fold[0] + 1.6, fold[1], fold[2]], tip, fold]);
      }
    }
  }
  // A small scatter of worn stones leads out of the arch towards the front glass.
  for (let i = 0; i < 23; i++) {
    const t = rng(), depth = -18 + t * 52;
    const [px, , pz] = place(Math.sin(t * 4) * 5 + (rng() - 0.5) * 17, 0, depth);
    rock(buf, px, 1.3, pz, 1.2 + rng() * 2.4, 0.8 + rng() * 1.5, i % 3 ? 0x555b54 : 0x76796a, rng);
  }
}

// Sweep a rounded snow cap along the actual glass, including the short ends.
function snowRim(buf, length, side, end) {
  const steps = Math.ceil(length / 3);
  const phase = side * 2.3 + (end ? 1 : 0);
  const shades = [0x94b8d4, 0xc8e4fa, 0xf2fbff, 0xffffff, 0xe5f5ff, 0xbdddf5, 0x94b8d4];
  let last;
  for (let i = 0; i <= steps; i++) {
    const u = i * length / steps;
    const x = u - length / 2;
    const mound = 0.5 + 0.28 * Math.sin(u * .058 + phase)
      + .15 * Math.sin(u * .139) + .07 * Math.cos(u * .28 + phase);
    const h = 1.1 + mound ** 2 * 7;
    const lip = 1.3 + 2 * mound + 3 * Math.max(0, Math.sin(u * .16 + phase + Math.cos(u * .079))) ** 8;
    const r = 1.5 + 2.6 * mound;
    const row = [[-.5,-lip],[-1,-lip*.55],[-1,h*.38],[-.62,h*.86],
      [0,h],[.68,h*.81],[1,h*.17],[.75,-lip]].map(([offset, height]) =>
      end ? [side * (tankHalfLength + offset*r), 99 + height, x]
          : [x, 99 + height, side * (42 + offset*r)]);
    if (last) {
      for (let j = 0; j < shades.length; j++)
        face(buf, shades[j], [last[j], row[j], row[j+1], last[j+1]]);
    }
    last = row;
  }
}

// Overlapping drifts sink into the dark substrate at the edges of each patch.
function snowBed(buf) {
  const drifts = [
    [-182, -13, 63, 46, 6], [-128, 17, 70, 39, 5], [-93, 35, 62, 16, 4],
    [-45, -21, 54, 30, 4], [7, 29, 39, 16, 3], [64, -24, 48, 28, 4],
    [124, 22, 65, 28, 5], [182, 5, 53, 40, 7], [217, -31, 35, 30, 4],
  ];
  let last;
  for (let z = -42; z <= 42; z += 6) {
    const row = [];
    for (let x = -tankHalfLength; x <= tankHalfLength; x += 5) {
      let h = 0;
      for (const [cx, cz, w, d, peak] of drifts) {
        const distance = ((x-cx)/w)**2 + ((z-cz)/d)**2;
        h += peak * smooth(1 - distance);
      }
      const ripple = .4 * Math.sin(x*.14 + z*.16) + .3 * Math.cos(z*.25 - x*.21);
      const edge = Math.min(tankHalfLength - Math.abs(x), 42 - Math.abs(z));
      row.push([x, .24 + (h + ripple) * smooth(edge / 10), z]);
    }
    if (last) {
      for (let i = 1; i < row.length; i++) {
        const a = last[i-1], b = last[i], c = row[i], d = row[i-1];
        if (Math.max(a[1], b[1], c[1], d[1]) < 1) continue;
        const slope = (a[1] + b[1] - c[1] - d[1]) / 12;
        const light = Math.min(1, .89 + (a[1]+c[1])*.012 - slope*.32);
        face(buf, 0xe8f8ff, [a,b,c,d], light);
      }
    }
    last = row;
  }
}

function christmasTree(buf) {
  const x=-113,z=5
  branch(buf,[x,1,z],[x,22,z],4,3)
  const colors=[0xff5166,0xffd365,0x92e9ff,0xfff6cc]
  for(let layer=0;layer<4;layer++){
    const y=13+layer*14, radius=24-layer*4.4
    for(let j=0;j<12;j++){
      const at=(i,r,h)=>[x+r*Math.cos(tau*i/12),y+h,z+r*Math.sin(tau*i/12)]
      const a=at(j,radius,j%2*3),b=at(j+1,radius,(1-j%2)*3)
      const l=at(j,radius*.78,8+j%2*2),r=at(j+1,radius*.78,8+(1-j%2)*2)
      face(buf,[0x125748,0x18725a,0x249475][(j+layer)%3],[a,b,at(0,0,25)])
      face(buf,j%2?0xf5ffff:0xafd4ed,[a,b,r,l])
      if(j%2===layer%2){
        const p=at(j,radius*.74,10),ink=colors[(j/2+layer|0)%4]
        for(const dy of [2.7,-2.7])for(let k=0;k<4;k++){
          const tip=i=>[p[0]+2.35*Math.cos(i*tau/4),p[1],p[2]+2.35*Math.sin(i*tau/4)]
          face(buf,ink,[tip(k),tip(k+1),[p[0],p[1]+dy,p[2]]],dy>0?1:.8)
        }
      }
    }
  }
  for(let i=0;i<10;i++){
    const point=k=>{const a=k*tau/10,r=k%2?3.6:8;return [x+r*Math.sin(a),83+r*Math.cos(a),z]}
    face(buf,i%2?0xffb32e:0xfff0a1,[point(i),point(i+1),[x,83,z+2]])
  }
  for(const [u,v,h,ink] of [[-100,24,14,0xcd283b],[-119,26,10,0x2389ad],[-135,16,12,0xcc4068]]){
    const rect=(a,b,d,e,w)=>[[u+a,b,v+w],[u+d,b,v+w],[u+d,e,v+w],[u+a,e,v+w]]
    for(const side of [-1,1]){
      face(buf,ink,rect(-7,2,7,h,6*side))
      face(buf,0xffcf64,rect(-1,2,1,h,6.1*side))
      face(buf,ink,[[u+7*side,2,v-6],[u+7*side,h,v-6],[u+7*side,h,v+6],[u+7*side,2,v+6]],.7)
    }
    face(buf,ink,[[u-7,h,v-6],[u+7,h,v-6],[u+7,h,v+6],[u-7,h,v+6]],1.3)
    line(buf,0xffdf7d,[u,h,v-6],[u,h,v+6])
  }
}

export function makeSeabed(theme = false) {
  // Boolean calls retain the original plain and Christmas models.
  const id = theme === true ? "christmas" : theme?.id ?? "none";
  const decorated = id !== "none";
  const buf = { geometry: [] },
    rng = noise(845234);
  const plane = (y) => [
    [-tankHalfLength, y, -42],
    [tankHalfLength, y, -42],
    [tankHalfLength, y, 42],
    [-tankHalfLength, y, 42],
  ];
  const base = plane(-4),
    bed = plane(1);
  face(buf, 0x0c1014, base);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    face(buf, i % 2 ? 0x151a1d : 0x101316, [
      base[i],
      base[next],
      bed[next],
      bed[i],
    ]);
  }
  face(buf, 0x090b0c, bed);
  // Charcoal grains are sparse enough that the substrate reads as black.
  for (let i = 0; i < 1500; i++) {
    const x = (rng() - 0.5) * (2 * tankHalfLength - 4),
      z = (rng() - 0.5) * 82;
    const rgb = [0x101214, 0x181b1e, 0x070809, 0x141618][i % 4];
    line(buf, rgb, [x, 1.35, z], [x + rng() * 0.7, 1.35, z]);
  }
  for (let i = 0; i < 39; i++) {
    const side = i % 2 ? -1 : 1,
      x = side * (51 + rng() * 78) * layoutSpacing,
      z = (rng() - 0.5) * 60;
    rock(
      buf,
      x,
      1.3,
      z,
      4 + rng() * 14,
      3 + rng() * 10,
      [0x38474a, 0x475552, 0x42454a][i % 3],
      rng,
    );
  }
  const flora = noise(78621);
  for (const [x, z, h] of [
    [-129, -24, 50],
    [-113, -31, 64],
    [-95, -29, 42],
    [88, -32, 43],
    [106, -25, 61],
    [126, -27, 49],
  ]) {
    ribbonGrass(buf, x * layoutSpacing, z, h, flora);
  }
  for (let i = 0; i < 20; i++) {
    const x = i % 3 ? 73 + flora() * 61 : -132 + flora() * 65;
    const z = -36 + flora() * 19;
    stemPlant(buf, x * layoutSpacing, z, 19 + 37 * flora(), flora);
  }
  const limb = (points) => {
    if (decorated) return;
    for (const point of points) point[0] += driftwoodOffset;
    for (let i = 1; i < points.length; i++)
      branch(buf, points[i - 1], points[i], points[i - 1][3], points[i][3]);
  };
  limb([
    [-110, 2, 8, 12],
    [-95, 19, 6, 11],
    [-85, 37, 0, 7],
    [-69, 53, -4, 5],
    [-64, 68, -10, 3],
    [-54, 79, -14, 0.6],
  ]);
  limb([
    [-87, 34, 1, 7],
    [-66, 40, 7, 5],
    [-49, 39, 11, 3],
    [-34, 48, 15, 0.5],
  ]);
  limb([
    [-95, 17, 6, 8],
    [-115, 31, 0, 6],
    [-125, 46, -4, 3],
    [-123, 58, -7, 0.8],
  ]);
  limb([
    [-94, 17, 7, 9],
    [-78, 9, 17, 6],
    [-56, 4, 24, 4],
    [-37, 2, 30, 0.9],
  ]);
  const green = [0x397052, 0x63944f, 0x234d44, 0x86ae65],
    olive = [0x697840, 0x8f9a55, 0x445a37, 0xb3b666];
  for (const [x, y, z, h] of [
    ...(decorated ? [] : [
      [-85, 32, 1, 17],
      [-67, 51, -5, 13],
      [-116, 31, -2, 14],
    ]),
    [-82, 7, 18, 11],
    [-128, 5, 18, 20],
    [103, 4, -12, 32],
    [122, 7, 2, 22],
    [91, 6, 12, 17],
    [73, 8, 23, 10],
  ])
    rosette(
      buf,
      x < 0 ? x + driftwoodOffset : x * layoutSpacing,
      y,
      z,
      h,
      rng,
      x > 0 ? green : olive,
    );
  for (let i = 0; i < 38; i++) {
    const x = (i % 2 ? -1 : 1) * (45 + rng() * 91),
      z = (rng() - 0.5) * 72;
    rosette(
      buf,
      x * layoutSpacing,
      3,
      z,
      3 + rng() * 6,
      rng,
      i % 3 ? green : olive,
    );
  }
  const planting = noise(25468);
  // Plant in stands, with taller stems near the back and open water between the islands.
  for (const [x, z, height, count, palette] of [
    [-179, -28, 58, 6, greenStem], [-112, -30, 59, 8, copperStem],
    [-57, -29, 34, 5, greenStem], [98, -29, 48, 7, greenStem],
    [164, -27, 62, 7, copperStem], [199, -24, 45, 5, greenStem],
  ]) {
    if (decorated && x === -112) continue;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      stemPlant(buf, x + (t - 0.5) * 27, z + (planting() - 0.5) * 10,
        height * (0.48 + 0.4 * Math.sin(t * Math.PI) + planting() * 0.15), planting, palette);
    }
  }
  for (const [x, z, height] of [[-201, -15, 70], [-73, -32, 57], [75, -31, 46], [188, -21, 72]])
    ribbonGrass(buf, x, z, height, planting);
  mossyArch(buf, 39, -2, planting);
  const carpet = [0x426c44, 0x739b55, 0x31563f, 0x96ad66];
  for (const [x, z, size] of [[-184, 14, 19], [-153, 26, 14], [-88, 10, 20], [-46, 18, 12],
    [8, -8, 12], [72, 11, 17], [113, 16, 21], [175, 18, 17]]) {
    anubias(buf, x, 2, z, size, planting);
    anubias(buf, x + 8, 2, z - 9, size * 0.68, planting);
    for (let i = 0; i < 8; i++) {
      const px = x + (planting() - 0.5) * 33, pz = z + (planting() - 0.5) * 18;
      rosette(buf, px, 2, pz, 3.5 + planting() * 4.5, planting, carpet);
    }
  }
  if (id === "winter" || id === "christmas") {
    snowBed(buf);
    for (const side of [-1, 1]) {
      snowRim(buf, tankHalfLength * 2, side, false);
      snowRim(buf, 84, side, true);
    }
    if (id === "christmas") christmasTree(buf);
  }
  const season = decorated && theme !== true ? makeTankSeason(theme, {
    face: (rgb, vertices, light) => face(buf, rgb, vertices, light),
    line: (rgb, a, b) => line(buf, rgb, a, b),
    branch: (a, b, r1, r2) => branch(buf, a, b, r1, r2),
    rng: noise(2027),
  }) : null;
  // The depth buffer keeps the near and far glass edges at their proper depths.
  for (const [h, rgb] of [
    [surface, 0x213436],
    [99, season?.primary ?? 0x405858],
  ]) {
    const p = plane(h);
    for (let i = 0; i < 4; i++) line(buf, rgb, p[i], p[(i + 1) % 4]);
  }
  for (const [x, z] of [
    [-tankHalfLength, -42],
    [tankHalfLength, -42],
    [-tankHalfLength, 42],
    [tankHalfLength, 42],
  ])
    line(buf, 0x354949, [x, 1, z], [x, 99, z]);
  line(
    buf,
    0x91a79b,
    [1 - tankHalfLength, 99, 42],
    [26 - tankHalfLength, 99, 42],
    0.8,
  );
  line(
    buf,
    0x91a79b,
    [tankHalfLength - 23, 99, -42],
    [tankHalfLength - 1, 99, -42],
    0.8,
  );
  // Adjacent faces share corners. Link them to the same screen-space point
  // once. Pack [screenX, screenY, depth, worldX, worldY, worldZ] together
  // so camera changes need no intermediate arrays per vertex.
  const corners = new Map();
  for (const face of buf.geometry) {
    face.vertices = face.vertices.map(point => {
      let screen = corners.get(point);
      if (!screen) {
        screen = [0, 0, 0, point[0], point[1], point[2]];
        corners.set(point, screen);
      }
      return screen;
    });
  }
  return { corners: [...corners.values()], faces: buf.geometry, season };
}

export function renderSeabed(frame, geometry, camera, light = 0x8b7cf8) {
  frame.camera = camera;
  frame.season = geometry.season;
  if (frame.season) light = frame.season.primary;
  frame.pixels.fill(0); // Let the theme's pool of light show through around the glass.
  frame.depth.fill(-Infinity);
  // Tint only the two far panes so that even a rear view stays transparent.
  const wallX = camera.sy >= 0 ? -tankHalfLength : tankHalfLength;
  const wallZ = camera.cy >= 0 ? -42 : 42;
  const bands = 32;
  for (let band = 0; band < bands; band++) {
    const y = (surface * band) / bands,
      top = (surface * (band + 1)) / bands;
    const brightness = 0.09 + (band / bands) * 0.19;
    const water =
      (Math.round((light >> 16) * brightness + 4) << 16) |
      (Math.round(((light >> 8) & 255) * brightness + 9) << 8) |
      Math.round((light & 255) * brightness + 13);
    rasterFace(
      frame,
      [
        [-tankHalfLength, y, wallZ],
        [tankHalfLength, y, wallZ],
        [tankHalfLength, top, wallZ],
        [-tankHalfLength, top, wallZ],
      ],
      (color(water) & 0xffffff) | 0xdb000000,
    );
    rasterFace(
      frame,
      [
        [wallX, y, -42],
        [wallX, y, 42],
        [wallX, top, 42],
        [wallX, top, -42],
      ],
      (color(water, 0.74) & 0xffffff) | 0xe2000000,
    );
  }
  for (const p of geometry.corners) projectInto(camera, p[3], p[4], p[5], p);
  for (const { vertices, ink, depthBias } of geometry.faces) {
    if (vertices.length === 2) rasterLine(frame, vertices[0], vertices[1], ink, depthBias);
    else fillFace(frame, vertices, ink);
  }
  if (frame.season) {
    for (const {at, radius, rgb} of frame.season.lights)
      waterGlint(frame, at, radius * camera.scale, rgb, .36, false);
  }
}

export function makeSchool(total, day, capacity = total, species = []) {
  let seed = 13;
  for (const c of day) seed = Math.imul(seed, 31) + c.charCodeAt(0);
  return Array.from({ length: Math.min(total, capacity) }, (_, slot) => {
    const ordinal = slot + capacity * Math.floor((total - 1 - slot) / capacity);
    const rand = noise(seed ^ Math.imul(ordinal + 1, 0x9e3779b1));
    return {
      ordinal,
      species: fishById.get(species[slot]) ?? fishCatalog[ordinal % 4],
      phase: rand() * tau,
      speed: 0.13 + rand() * 0.09,
      range: (70 + rand() * 46) * layoutSpacing,
      y: 25 + rand() * 48,
      z: (rand() - 0.5) * 46,
      scale: 1.02 + rand() * 0.38,
    };
  });
}

const landing = 1.85,
  impact = 0.58;
// Lower dwellers remain over the substrate; gliders and marlin cruise the upper water.
const swimLanes = {
  cory: { speed: .75, height: .46, bob: 1 }, puffer: { speed: .64, height: .86, bob: 1.4 },
  clown: { speed: 1.1, height: .79, bob: 2.8 }, glider: { speed: .96, height: 1.14, bob: .7 },
  lionfish: { speed: .65, height: .79, bob: 1.9 }, marlin: { speed: 1.24, height: 1.04, bob: 1.6 },
  angler: { speed: .62, height: .56, bob: 1.2 }, whaleshark: { speed: .72, height: .92, bob: 1.6 },
};
export function fishPose(f, t, enteredAt) {
  const tier = f.species.tier,
    beat = t * 0.83 + f.phase;
  const lane = swimLanes[f.species.form];
  const surge = tier === 3 && !lane ? 0.1 * Math.sin(beat) : 0;
  const a = f.phase + f.speed * (lane?.speed ?? 1) * t + surge,
    x = f.range * Math.sin(a),
    y = f.y * (lane?.height ?? 1) + 2.2 * Math.sin(a * 3) + (lane?.bob ?? (tier >= 2 ? 5 : 0)) * Math.sin(beat),
    z = f.z + 7 * Math.cos(a),
    heading = Math.atan2(-7 * Math.sin(a), f.range * Math.cos(a));
  if (enteredAt == null || t - enteredAt >= landing)
    return { x, y, z, heading, tilt: tier >= 2 ? 0.13 * Math.cos(beat) : 0 };
  const age = t - enteredAt;
  const entryX = fishPose(f, enteredAt + landing).x;
  if (age < impact)
    return {
      x: entryX,
      y: surface + 35 * (1 - clamp(age / impact) ** 2),
      z,
      heading,
      tilt: -0.53,
    };
  const p = clamp((age - impact) / (landing - impact));
  return {
    x: mix(entryX, x, smooth(p)),
    y: mix(surface, y, 1 - (1 - p) ** 3) - 5 * Math.sin(Math.PI * p),
    z,
    heading,
    tilt: mix(-0.53, tier >= 2 ? 0.13 * Math.cos(beat) : 0, smooth(p)),
  };
}

// Build the cap in fish coordinates so it stays attached during dives and feeding.
const capHeight = {
  ray: 1.2, round: 3.1, sail: 3.7, glider: 1.3, puffer: 2.6,
  clown: 2.6, cory: 2, lionfish: 3, whaleshark: 2, angler: 3,
};
function santaCap(f, point, buf) {
  const base = capHeight[f.species.form] ?? 1.9;
  const cloth = f.ordinal % 2 ? 0x0ad26d : 0xff2037;
  const white = 0xfff9ed;
  const ring = (x, h, r) => [
    point([x+r, base+h, 0]), point([x, base+h, r]),
    point([x-r, base+h, 0]), point([x, base+h, -r]),
  ];
  const brim = ring(3, 0, 3.1), band = ring(3, 1.3, 3);
  const fold = ring(1.6, 5.2, 1.2), tip = point([-1.5, base+4, 0]);
  const ball = ring(-1.5, 3.9, 1.1);
  const top = point([-1.5, base+5.1, 0]), bottom = point([-1.5, base+2.7, 0]);
  for (let i = 0; i < 4; i++) {
    const j = (i+1)%4;
    face(buf, white, [brim[i], brim[j], band[j], band[i]]);
    face(buf, cloth, [band[i], band[j], fold[j], fold[i]], i%2 ? .78 : 1);
    face(buf, cloth, [fold[i], fold[j], tip]);
    face(buf, white, [ball[i], ball[j], top]);
    face(buf, white, [ball[i], ball[j], bottom]);
  }
}

function lunarCap(f, point, buf) {
  const h = capHeight[f.species.form] ?? 1.9;
  const ring = (dy, r) => Array.from({length: 6}, (_, i) =>
    point([3 + Math.cos(tau*i/6)*r, h+dy, Math.sin(tau*i/6)*r]));
  const base = ring(0,3.1), trim = ring(.98,3.2), dome = ring(3.2,1.65);
  const tip = point([3,h+4.8,0]);
  for (let i=0; i<6; i++) {
    const j = (i+1)%6;
    face(buf, 0xffc435, [base[i],base[j],trim[j],trim[i]]);
    face(buf, i%2 ? 0xf22224 : 0xb31231, [trim[i],trim[j],dome[j],dome[i]]);
    face(buf, 0xffdb5b, [dome[i],dome[j],tip]);
  }
}

function drawBody(buf, f, t, { x, y, z, heading, tilt }) {
  const {
    form,
    tier,
    palette: [body, shine, mark, shade],
  } = f.species;
  const wave = t * 3.4 + f.phase,
    pulse = Math.sin(wave);
  const model = fishModels.get(form);
  const length =
    form === "ribbon" ? 1.4 : form === "slim" || form === "koi" ? 1.16 : 1;
  const cos = Math.cos(heading),
    sin = Math.sin(heading),
    lean = Math.sin(tilt),
    level = Math.cos(tilt);
  const point = ([u, v, w]) => {
    if (form === "ribbon" && u < 0)
      w += Math.sin(wave + u * 0.23) * (-u * 0.19);
    if (model) {
      // Bend the tail from its root and paddle only the free edge of a fin.
      // The painted markings stay anchored to the body.
      const tailFlex = Math.max(0, model.tailX + 1 - u);
      w += tailFlex * .36 * Math.sin(wave + u * .13);
      const span = Math.abs(w);
      if (form === "puffer" && span > 4.2) v += .85 * Math.sin(t * 13 + f.phase);
      if (form === "glider" && span > 4.5) v += (span - 4.5) * .24 * Math.sin(wave * .68);
      if (form === "lionfish" && span > 4) v += (span - 4) * .25 * Math.sin(wave * .77 + u * .45);
      if (form === "angler" && v > 4.5) u += (v - 4.5) * .11 * pulse;
    }
    u *= f.scale * length;
    v *= f.scale;
    w *= f.scale;
    const dx = u * level - v * lean;
    return [
      x + cos * dx - sin * w,
      y + u * lean + v * level,
      z + sin * dx + cos * w,
    ];
  };
  if (buf.winter || buf.season?.id === "christmas") santaCap(f, point, buf);
  else if (buf.season?.id === "lunar") lunarCap(f, point, buf);
  const facet = (rgb, ...vertices) => face(buf, rgb, vertices.map(point));
  const stroke = (rgb, a, b) => line(buf, rgb, point(a), point(b));
  if (model) {
    const ink = index => f.species.palette[index] ?? index;
    const world = model.vertices.map(point);
    const screen = world.map(vertex => project(buf.camera, vertex));
    for (const { ink: index, vertices, diffuse } of model.faces) {
      const fill = color(ink(index), diffuse);
      for (let i = 2; i < vertices.length; i++) {
        triangle(buf, screen[vertices[0]], screen[vertices[i - 1]], screen[vertices[i]], fill);
      }
    }
    for (const { ink: index, vertices: [a, b] } of model.lines) {
      line(buf, ink(index), world[a], world[b]);
    }
  } else if (form === "ray") {
    const nose = [7.4, 0.1, 0],
      crown = [1, 2.5, 0],
      stern = [-6, -0.1, 0],
      belly = [0.4, -1.8, 0];
    const wingspan = tier === 3 ? 10.8 : 8.6;
    for (const side of [-1, 1]) {
      const wing = [-1, 2.7 * Math.sin(wave + side * 0.28), wingspan * side];
      const shoulder = [3.3, 1.3, 3.8 * side],
        hip = [-4, 0.7, 3.2 * side];
      facet(body, nose, shoulder, crown);
      facet(shine, nose, shoulder, wing);
      facet(body, crown, shoulder, wing, hip);
      facet(shade, crown, hip, stern);
      facet(mark, wing, hip, stern);
      facet(shade, nose, belly, wing, stern);
      for (let i = 0; i < 5; i++) {
        const u = (i % 3) * 1.8 - 2,
          w = (2.6 + Math.floor(i / 3) * 2.3) * side;
        const h = 2 - 0.12 * Math.abs(w) + wing[1] * 0.32;
        stroke(shine, [u, h, w], [u + 0.6, h, w + 0.3]);
      }
      stroke(shade, [4.3, 1.65, side * 1.3], [4.95, 1.4, side * 1.5]);
      if (tier === 3)
        stroke(
          shine,
          [0, wing[1] * 0.6 + 1, side * 5],
          [-2.7, wing[1] * 0.7 + 0.9, side * 6.2],
        );
    }
    let tail = stern;
    for (let i = 1; i <= 9; i++) {
      const next = [
        -6 - i * 1.4,
        Math.sin(wave * 0.8 - i * 0.3) * i * 0.17,
        Math.sin(wave - i * 0.4) * i * 0.34,
      ];
      stroke(i < 5 ? mark : shine, tail, next);
      if (i < 4)
        stroke(
          body,
          [tail[0], tail[1] + 0.55, tail[2]],
          [next[0], next[1] + 0.45, next[2]],
        );
      tail = next;
    }
  } else {
    const belly =
        form === "round" || form === "sail"
          ? -4.7
          : form === "ray"
            ? -1.25
            : -2.7,
      top =
        form === "round" ? 5 : form === "sail" ? 6 : form === "ray" ? 1.9 : 3,
      flap = 2 * Math.sin(t * 9 + f.phase);
    for (const side of [-1, 1]) {
      const cheek = [3, 0, 2.1 * side],
        hip = [-3, 0, 1.55 * side],
        head = [7, 0.25, 0],
        root = [-6, 0, 0],
        fin = [-11, 3.8, flap];
      facet(shade, root, fin, [-9, 0, flap]);
      facet(mark, root, [-9, 0, flap], [-11, -3.6, flap]);
      facet(body, head, [1, top, 0], cheek);
      facet(shine, [1, top, 0], [-3, top * 0.75, 0], hip, cheek);
      facet(body, root, hip, [-3, top * 0.75, 0]);
      facet(mark, root, [-1, belly, 0], hip);
      facet(shade, hip, [-1, belly, 0], cheek);
      facet(body, cheek, [-1, belly, 0], head);
      line(
        buf,
        shine,
        point([-4, 0.3, side * 1.6]),
        point([2, 0.6, side * 2.1]),
      );
      if (form === "round" || form === "sail" || form === "koi") {
        for (const u of [-2.8, 0.4]) {
          line(
            buf,
            shade,
            point([u, top * 0.67, side * 1.25]),
            point([u + 0.7, -0.2, side * 2.05]),
          );
        }
      }
      facet(
        shade,
        [1, -0.4, side * 2],
        [-1.5, -1.9 + (tier >= 1 ? Math.sin(wave + side) : 0), side * 3.2],
        [-1, -0.2, side * 2],
      );
      line(
        buf,
        0x161f25,
        point([4, 1, side * 1.85]),
        point([4.5, 1, side * 1.7]),
      );
      if (form === "koi") {
        facet(
          shine,
          [1.5, top * 0.9, side * 0.4],
          [2.5, 1, side * 2],
          [0.8, -0.4, side * 2],
          [-0.5, 1.2, side * 2],
        );
        stroke(
          mark,
          [6, -0.1, side * 0.5],
          [8, -1.7 + pulse * 0.35, side * 1.3],
        );
        if (tier === 3)
          stroke(
            shine,
            [7, -0.1, side * 0.6],
            [9.5, -2 + pulse * 0.7, side * 1.5],
          );
      }
    }
    facet(shade, [-2, top * 0.8, 0], [-3, top + 2, 0], [1, top, 0]);
    if (form === "veil" || form === "sail") {
      const tail = form === "veil";
      const root = tail ? [-5.6, 0, 0] : [1, top - 0.5, 0];
      const rays = tier >= 2 ? 10 : 5;
      let last = null;
      for (let i = 0; i <= rays; i++) {
        const p = i / rays,
          angle = (p - 0.5) * 2.35;
        const spread = 1 + 0.16 * Math.sin(wave * 0.8 + p * 2);
        const scallop = tier >= 2 && i % 2 === 0 ? 1.3 : 1;
        const tip = tail
          ? [
              -6 - 7.5 * Math.cos(angle) * scallop,
              7 * Math.sin(angle) * spread * scallop,
              1.4 * Math.sin(wave + p * 3),
            ]
          : [
              2 - 9 * p,
              top + 6.5 * (1 - p * 0.7) * spread,
              Math.sin(wave + p * 3),
            ];
        if (last) facet(i % 2 ? mark : body, root, last, tip);
        if (tier >= 2 && i % 2 === 0) line(buf, shine, point(root), point(tip));
        last = tip;
      }
    }
    if (form === "ribbon") {
      for (let i = -8; i < 4; i += 2) {
        const crest = (u) => [
          u - 1.3,
          3 + (2.9 + 1.7 * Math.sin(wave + u * 0.38)),
          0.4 * Math.sin(wave + u * 0.32),
        ];
        facet(i % 4 ? mark : shine, [i, 2, 0], crest(i), crest(i + 2), [
          i + 2,
          2,
          0,
        ]);
      }
    }
    if (tier >= 2) {
      for (const side of [-1, 1])
        for (let i = 0; i < 5; i++) {
          const u = -3 + i * 1.25;
          line(
            buf,
            i % 2 ? mark : shine,
            point([u, 1 + (i % 2) * 0.5, side * 1.9]),
            point([u + 0.4, 1.5, side * 1.9]),
          );
        }
    }
    if (tier === 3) {
      for (const side of [-1, 1]) {
        let last = [-5, 0, side];
        for (let i = 1; i <= 6; i++) {
          const next = [
            -5 - i * 1.85,
            side * (1 + i * 0.42) + Math.sin(wave - i * 0.5) * i * 0.44,
            side * 1.6,
          ];
          line(buf, i % 2 ? shine : mark, point(last), point(next));
          last = next;
        }
      }
    }
  }
  if (tier === 3) {
    for (let i = 0; i < 4; i++) {
      const drift = (t * 0.65 + i * 0.25 + f.phase) % 1;
      const u = -10 - 10 * drift,
        v = 2.8 * Math.sin(wave * 0.4 + i * 2.3);
      line(
        buf,
        drift < 0.5 ? shine : mark,
        point([u, v, 0]),
        point([u + 0.45, v + 0.35, 0]),
      );
    }
  }
}

// Translucent light in the water. Leave both depth and fish IDs untouched so a
// glint can neither hide a fish drawn later nor become a hover target itself.
function waterGlint(buf, at, radius, rgb, opacity, star) {
  const [cx, cy, depth] = project(buf.camera, at);
  const { width, height } = buf.image;
  const reach = (star ? 2.6 : 1.45) * radius;
  const left = Math.max(0, Math.ceil(cx - reach));
  const right = Math.min(width - 1, Math.floor(cx + reach));
  const top = Math.max(0, Math.ceil(cy - reach));
  const bottom = Math.min(height - 1, Math.floor(cy + reach));
  const red = rgb >> 16, green = (rgb >> 8) & 255, blue = rgb & 255;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const i = y * width + x;
      if (buf.depth[i] >= depth) continue;
      const dx = Math.abs(x - cx) / radius, dy = Math.abs(y - cy) / radius;
      let falloff = 1 - (dx * dx + dy * dy) * 0.5;
      if (star) falloff = Math.max(falloff, 1 - Math.max(dx, dy) / 2.6 - Math.min(dx, dy) * 1.7);
      if (falloff <= 0) continue;
      const alpha = opacity * falloff * falloff;
      const dest = buf.pixels[i];
      const under = (dest >>> 24) / 255 * (1 - alpha);
      const total = alpha + under;
      const r = Math.round((red * alpha + (dest & 255) * under) / total);
      const g = Math.round((green * alpha + ((dest >>> 8) & 255) * under) / total);
      const b = Math.round((blue * alpha + ((dest >>> 16) & 255) * under) / total);
      buf.pixels[i] = (Math.round(255 * total) << 24) | (b << 16) | (g << 8) | r;
    }
  }
}

const wakeMotes = [0, 2, 6, 10];

function drawRarityWake(buf, fish, t, pose) {
  const { tier, palette } = fish.species;
  if (tier === 0 || pose.y >= surface) return;
  const count = wakeMotes[tier];
  const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const scale = fish.scale;
  for (let i = 0; i < count; i++) {
    const phase = (t * 0.29 + fish.phase + i / count) % 1;
    const strength = Math.sin(Math.PI * phase);
    if (strength < 0.02) continue;
    const curl = phase * 5.2 + t * 1.15 + fish.phase + (i % 2) * Math.PI;
    const back = scale * (5 + phase * (tier === 3 ? 18 : 13));
    const side = scale * Math.cos(curl) * (2 + tier * 0.6);
    const lift = scale * (tier === 1 ? 2 + 4 * phase : Math.sin(curl) * (2 + 3.5 * phase));
    const point = [pose.x - back * cos - side * sin, pose.y + lift - back * Math.sin(pose.tilt),
      pose.z - back * sin + side * cos];
    const star = tier === 3 && i % 3 === 0;
    const radius = Math.max(0.82, Math.min(5.5, buf.camera.scale * scale * (star ? 1.35 : 0.85)));
    waterGlint(buf, point, radius, i % 3 === 1 ? palette[2] : palette[1],
      strength * (tier === 1 ? 0.68 : 0.87), star);
  }
}

const portraitElevations = { ray: 0.92, glider: 0.86, lionfish: 0.5, whaleshark: 0.42 };

// Catalogue illustrations and swimming fish use exactly the same model and fin motion.
export function paintFishPortrait(frame, species, seconds) {
  const width = frame.image.width,
    height = frame.image.height;
  const elevation = portraitElevations[species.form] ?? 0.18;
  frame.camera = {
    cy: 1,
    sy: 0,
    cp: Math.cos(elevation),
    sp: Math.sin(elevation),
    centerX: species.tier >= 2 ? -4.5 : -2,
    centerY: 0,
    width,
    height,
    strokeWidth: Math.max(1, width / 152),
    scale: Math.min(width / (species.tier >= 2 ? 41 : 36), height / 21),
  };
  frame.pixels.fill(0);
  frame.depth.fill(-Infinity);
  const specimen = { species, scale: 1, phase: 0 };
  const pose = {
    x: 0,
    y: 62 + Math.sin(seconds * 1.4) * 0.55,
    z: 0,
    heading: 0.23 * Math.sin(seconds * 0.7 + 0.5),
    tilt: species.tier >= 2 ? 0.1 * Math.cos(seconds * 1.3) : 0,
  };
  drawRarityWake(frame, specimen, seconds, pose);
  drawBody(frame, specimen, seconds, pose);
}

function drawFish(buf, f, t, enteredAt, fishId) {
  if (enteredAt != null && t < enteredAt) return;
  const pose = fishPose(f, t, enteredAt);
  drawRarityWake(buf, f, t, pose);
  buf.fishId = fishId;
  drawBody(buf, f, t, pose);
  buf.fishId = 0;
  const { z } = pose;
  const age = t - enteredAt - impact;
  if (enteredAt != null && age >= 0 && age < 0.92) {
    const radius = 1 + 15 * age;
    const cx = fishPose(f, enteredAt + landing).x;
    for (let i = 0; i < 18; i++) {
      const a = (tau * i) / 18,
        b = (tau * (i + 1)) / 18;
      if (age < 0.55 || i % 3)
        line(
          buf,
          age < 0.36 ? 0xb4f6e4 : 0x508e8f,
          [cx + radius * Math.cos(a), surface, z + radius * Math.sin(a)],
          [cx + radius * Math.cos(b), surface, z + radius * Math.sin(b)],
        );
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6,
        bx = cx + Math.cos(a) * age * 17,
        bz = z + Math.sin(a) * age * 17;
      const by = surface + Math.sin((Math.PI * age) / 0.92) * (5 + (i % 3));
      line(buf, 0xc9eee3, [bx, by, bz], [bx + 0.5, by + 1, bz]);
    }
  }
  // Tiny bubbles peel away from the fish on its first dive and rise to the surface.
  if (enteredAt != null && age >= 0 && age < 1.6) {
    for (let i = 0; i < 4; i++) {
      const released = 0.13 + i * 0.14,
        drift = age - released;
      if (drift < 0) continue;
      const origin = fishPose(f, enteredAt + impact + released, enteredAt);
      const by = origin.y + 2 + drift * 32;
      if (by >= surface) continue;
      const bx =
        origin.x - Math.cos(origin.heading) * 5 + Math.sin(drift * 7 + i) * 2;
      line(
        buf,
        0x95c8c2,
        [bx, by, origin.z + 2],
        [bx + 0.6, by + 1, origin.z + 2],
      );
    }
  }
}

export const feedDuration = 9.5;
const evolutionGlowStart = 4.5, evolutionChange = 5.2, evolutionEnd = 6.05;

// Composite the existing frame so the seabed does not need to be rasterized
// again for each frame of the close-up. Offsets are fractions of the canvas.
export function evolutionFocus(camera, feed, age) {
  if (!feed?.plans || age < 3.2 || age >= 6.85) return null;
  const plan = Array.from(feed.plans.values()).find(p => p.evolves);
  if (!plan) return null;
  const zoom = smooth((age-3.58)/.88) * smooth((6.85-age)/.8);
  const shake = age < 3.58 ? Math.sin((age-3.2)*Math.PI/.38) : 0;
  const target = plan.hold || plan.seat;
  const [x,y] = project(camera,[target.x,target.y,target.z]);
  const scale = 1 + zoom*.85;
  const shift = (p,size) => Math.max(-(scale-1)/2, Math.min((scale-1)/2, (.5-p/size)*scale))*zoom;
  return {scale, x:shift(x,camera.width)+shake*.006*Math.sin(age*91),
    y:shift(y,camera.height)+shake*.008*Math.cos(age*77)};
}

// Assign distinct feeding places in approach order so fish rarely need to cross.
function feedingPlaces(fish, start, arrivals) {
  const sorted = fish.map((f,i)=>({i,pose:fishPose(f,start,arrivals.get(i))})).sort((a,b)=>a.pose.x-b.pose.x);
  const columns = Math.ceil(sorted.length / 3);
  const places = [];
  sorted.forEach(({i,pose},rank) => {
    const row = rank % 3, col = Math.floor(rank/3);
    places[i] = {x:(col-(columns-1)/2)*24 + (row-1)*5,
      y:65+row*6, z:(row-1)*21, pose, bite:2.3+(1+Math.sin(fish[i].phase))*.45};
  });
  return places;
}

// Join two points with their swimming velocities, so crossing a bite or
// returning to the regular orbit preserves both speed and direction.
function swimCurve(from,to,v0,v1,fraction,duration) {
  const u=clamp(fraction), u2=u*u;
  const pose={};
  for(const axis of ["x","y","z"]) {
    pose[axis]=mix(from[axis],to[axis],u2*(3-2*u))+
      duration*(u*(1-u)**2*v0[axis]+u2*(u-1)*v1[axis]);
  }
  return pose;
}

function orbitVelocity(f,t,enteredAt) {
  const a=fishPose(f,t-.02,enteredAt), b=fishPose(f,t+.02,enteredAt);
  return {x:(b.x-a.x)/.04,y:(b.y-a.y)/.04,z:(b.z-a.z)/.04};
}

export function feedingPoses(fish,t,arrivals,feed) {
  const elapsed=t-feed.start;
  // Keep each fish's starting pose even if a landing animation expires mid-meal.
  const plans=feed.plans ??= new Map();
  const places=fish.some(f=>!plans.has(f.ordinal)) ? feedingPlaces(fish,feed.start,arrivals) : null;
  const frozen=[];
  const poses=fish.map((f,i)=>{
    let plan=plans.get(f.ordinal);
    if (!plan) {
      const seat=places[i], until=feed.start+feedDuration;
      const slotMatches=i<feed.result.before.length &&
        f.ordinal===i+fish.length*Math.floor((feed.result.totalCheckIns-1-i)/fish.length);
      const evolves=slotMatches && feed.result.before[i]!==feed.result.species[i];
      const original=evolves ? {...f,species:fishById.get(feed.result.before[i]) ?? f.species} : f;
      const entry=fishPose(original,feed.start,arrivals.get(i));
      const exit=fishPose(f,until,arrivals.get(i));
      const bearing=Math.atan2(seat.z-entry.z,seat.x-entry.x);
      // Carry ordinary fish through the food, banking to their own side.
      const outbound=Math.atan2(exit.z-seat.z,exit.x-seat.x);
      const turn=bearing+.65*Math.atan2(Math.sin(outbound-bearing),Math.cos(outbound-bearing));
      const biteSpeed=evolves ? 0 : 16;
      const biteVelocity={x:Math.cos(turn)*biteSpeed,y:0,z:Math.sin(turn)*biteSpeed};
      plan={seat,entry,exit,evolves,biteVelocity,outbound,
        v0:orbitVelocity(original,feed.start,arrivals.get(i)),v1:orbitVelocity(f,until,arrivals.get(i))};
      plans.set(f.ordinal,plan);
    }
    // A meal may already be in motion when its confirmed evolution arrives.
    if (!feed.pending && !plan.evolves && feed.result.before[i] !== feed.result.species[i] &&
        f.ordinal === i + fish.length * Math.floor((feed.result.totalCheckIns-1-i)/fish.length)) {
      plan.evolves = true;
      plan.confirmedAt = elapsed;
      const delay = feed.evolutionDelay || 0;
      if (delay && elapsed >= plan.seat.bite) {
        const here = elapsed >= feedDuration ? fishPose(f,t,arrivals.get(i)) : plan.previous;
        if (here) plan.hold = {...here};
      }
      const until = feed.start + feedDuration + delay;
      plan.exit = fishPose(f,until,arrivals.get(i));
      plan.v1 = orbitVelocity(f,until,arrivals.get(i));
    }
    const {seat,entry,exit,evolves,v0,v1}=plan;
    let biteVelocity = plan.biteVelocity;
    if (plan.confirmedAt != null) {
      const weight = 1-smooth((elapsed-plan.confirmedAt)/Math.max(.01,seat.bite-plan.confirmedAt));
      biteVelocity = {x:biteVelocity.x*weight,y:0,z:biteVelocity.z*weight};
    }
    if (!evolves && elapsed >= feedDuration) return fishPose(f,t,arrivals.get(i));
    const hold = plan.hold || seat;
    const delay = evolves ? feed.evolutionDelay || 0 : 0;
    const leave=evolves ? evolutionEnd + delay : seat.bite;
    frozen[i]=evolves && elapsed>=seat.bite && elapsed<=leave;
    let position;
    if(elapsed<seat.bite) position=swimCurve(entry,seat,v0,biteVelocity,elapsed/seat.bite,seat.bite);
    else if(frozen[i]) position={x:hold.x,y:hold.y,z:hold.z};
    else {
      const u=clamp((elapsed-leave)/(feedDuration+delay-leave));
      position=swimCurve(hold,exit,biteVelocity,v1,u,feedDuration+delay-leave);
      const arc=(Math.sin(f.phase)>=0 ? 1 : -1)*10*Math.sin(Math.PI*u)**2;
      position.x-=arc*Math.sin(plan.outbound);
      position.z+=arc*Math.cos(plan.outbound);
    }
    return {...position,heading:plan.previous?.heading ?? entry.heading,tilt:plan.previous?.tilt ?? entry.tilt};
  });
  const paths=poses.map(({x,y,z})=>({x,y,z}));
  // World-space separation accounts for the long body and the narrower height/depth.
  const strength=Math.min(smooth(elapsed/.35),smooth((feedDuration-elapsed)/.45));
  for(let pass=0;pass<4;pass++) for(let i=0;i<poses.length;i++) for(let j=i+1;j<poses.length;j++){
    const a=poses[i],b=poses[j];
    const dx=(a.x-b.x)/26,dy=(a.y-b.y)/13,dz=(a.z-b.z)/20;
    const distance=Math.hypot(dx,dy,dz);
    if(distance>=1) continue;
    const push=(1-distance)*.5*strength/(distance || 1);
    const wa=frozen[i]?0:frozen[j]?2:1, wb=frozen[j]?0:frozen[i]?2:1;
    a.x+=dx*push*26*wa; b.x-=dx*push*26*wb;
    a.y+=dy*push*13*wa; b.y-=dy*push*13*wb;
    a.z+=(distance?dz:1)*push*20*wa; b.z-=(distance?dz:1)*push*20*wb;
  }
  poses.forEach((pose,i)=>{
    const plan=plans.get(fish[i].ordinal), last=plan.previous;
    // Resolve crowding as a sustained steering offset. A tiny change in the
    // nearest neighbour must not instantly move a fish to the opposite side.
    const dt=last ? Math.max(0,t-last.time) : 0;
    const offset=plan.offset ??= {x:0,y:0,z:0};
    const path=paths[i];
    const correction=["x","y","z"].map(axis=>pose[axis]-path[axis]-offset[axis]);
    const length=Math.hypot(...correction);
    const gain=Math.min(1-Math.exp(-dt*6),length ? 16*dt/length : 0);
    const settle=plan.evolves ? Math.max(smooth((plan.seat.bite-elapsed)/.6),smooth((elapsed-evolutionEnd)/.6)) : 1;
    const weight=strength*settle;
    for(const [j,axis] of ["x","y","z"].entries()){
      offset[axis]+=gain*correction[j];
      pose[axis]=path[axis]+weight*offset[axis];
    }
    if(last && dt>0 && !frozen[i]){
      const dx=pose.x-last.x,dy=pose.y-last.y,dz=pose.z-last.z;
      const horizontal=Math.hypot(dx,dz);
      const join=smooth((elapsed-feedDuration+2.2)/1.15);
      const orbit=plan.exit;
      const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
      // Near a stop the finite-difference heading is dominated by noise.
      // Keep the last bearing until the fish has a meaningful swim velocity.
      const moving=smooth((horizontal/dt-1)/5);
      const bearing=last.heading+moving*wrap(Math.atan2(dz,dx)-last.heading);
      const goal=bearing+join*wrap(orbit.heading-bearing);
      const limit=3.3*dt;
      pose.heading=last.heading+Math.max(-limit,Math.min(limit,wrap(goal-last.heading)));
      const tilt=mix(Math.max(-.45,Math.min(.45,Math.atan2(dy,horizontal))),orbit.tilt,join);
      pose.tilt=mix(last.tilt,tilt,1-Math.exp(-dt*7));
    }
    plan.previous={...pose,time:t};
  });
  return poses;
}

function foodCan(buf,age) {
  if(age>=2.1) return;
  const tilt = smooth((age+.22)/.36)*(1-smooth((age-1.4)/.7))*2.2;
  const point=(x,y,z)=>[x*Math.cos(tilt)-y*Math.sin(tilt),surface+17+y*Math.cos(tilt)+x*Math.sin(tilt)+15*(1-smooth((age+.18)/.26)+smooth((age-1.6)/.5)),z];
  const ring=(h,r)=>Array.from({length:12},(_,i)=>point(r*Math.cos(tau*i/12),h,r*Math.sin(tau*i/12)));
  const layers=[[-9,6,0x47726b],[-6,6,0xe7be71],[1,6,0x478f86],[7,6,0xe3d7a5],[8,6.7,0x394d50]];
  let base=ring(-10,6);
  for(const [h,r,ink] of layers){
    const top=ring(h,r);
    top.forEach((v,i)=>{const j=(i+1)%12;face(buf,ink,[base[i],base[j],top[j],v],.8+.18*Math.cos(i*tau/12));});
    base=top;
  }
  face(buf,0x4b3929,base);
}

// Flecks strike the water at staggered times and leave low, spreading rings.
function foodRipples(buf, age) {
  for (let i = 0; i < 4; i++) {
    const t = age - .08 - i * .16;
    if (t < 0 || t > .92) continue;
    const x = -5 + Math.sin(i * 2.4) * 5, z = Math.cos(i * 2.4) * 4;
    if (t < .26) {
      const y = surface + 10 * (1 - (t / .26) ** 2);
      face(buf, 0xffdb91, [[x-1,y,z],[x,y+1.2,z+.3],[x+1,y,z],[x,y-1,z]]);
      continue;
    }
    const u = (t - .26) / .66, r = 1 + 9 * u;
    const ink = u < .35 ? 0x92ddd8 : 0x507e83;
    for (let j=0; j<15; j++) {
      if ((j + i) % 5 === 0 || (u>.65 && j%2)) continue;
      const a = tau*j/15, b = tau*(j+1)/15;
      line(buf,ink,[x+r*Math.cos(a),surface,z+r*Math.sin(a)],[x+r*Math.cos(b),surface,z+r*Math.sin(b)]);
    }
  }
}

// Two currents spiral toward the fish, seal it in a pearl and break into rising glints.
function pearlBloom(buf, pose, scale, age) {
  if (age < 3.6 || age > 6.9) return;
  const {x,y,z} = pose;
  if (age < evolutionChange) {
    const u = clamp((age-3.6)/1.6);
    const r = scale * (27-11*smooth(u));
    for (let side=0; side<2; side++) {
      const angle = side*Math.PI+u*tau*1.1;
      const point = a => [x+r*Math.cos(a), y+scale*(15*Math.sin(a*.95+side)-5+u*7), z+r*.8*Math.sin(a)];
      for (let k=0;k<8;k++) {
        const a=angle-k*.12;
        line(buf,k<3 ? 0xe2fff5 : 0x75cbc1,point(a),point(a-.12*Math.min(1,u*6)));
      }
    }
  }
  if (age > evolutionGlowStart && age < evolutionEnd) {
    const charge = smooth((age-evolutionGlowStart)/.52)*smooth((evolutionEnd-age)/.55);
    const radius=18*scale*charge;
    const ring=(lat,a)=>[x+radius*Math.cos(lat)*Math.cos(a),y+radius*Math.sin(lat),z+radius*Math.cos(lat)*Math.sin(a)];
    const gleam=[0x94c5d4,0xb6e0e7,0xd8eff0,0xf1fff6,0xfff9de,0xffffff];
    for(let j=0;j<6;j++) for(let i=0;i<12;i++){
      const a=(j/6-.5)*Math.PI,b=a+Math.PI/6,h=i*tau/12;
      face(buf,gleam[j],[ring(a,h),ring(a,h+tau/12),ring(b,h+tau/12),ring(b,h)],.96+.04*Math.cos(h+age));
    }
  }
  if (age < evolutionChange) return;
  const u = clamp((age-evolutionChange)/1.7);
  for (let k=0;k<14;k++) {
    const a=k*2.4, r=scale*(13+25*smooth(u))*(.7+.3*Math.cos(k*4));
    const cx=x+r*Math.cos(a), cz=z+r*Math.sin(a), cy=y+scale*(Math.sin(k*1.3)*12+15*u);
    const size=scale*(1.3+k%3)*Math.sin(Math.PI*u)**.7;
    if(size<.15) continue;
    const ink=k%3 ? 0xbaf9e8 : 0xffe6ac;
    line(buf,ink,[cx,cy-size,cz],[cx,cy+size,cz]);
    line(buf,ink,[cx-size*.63,cy,cz],[cx+size*.63,cy,cz]);
  }
}

// Light is composited on the presentation canvas after depth-tested opaque geometry.
export function paintPearlLight(ctx, camera, feed, age) {
  if (!ctx || age < 3.95 || age > 6.6) return;
  const strength = smooth((age-3.95)/1.15) * smooth((6.6-age)/1.25);
  const ratio = ctx.canvas.width / camera.width;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const plan of feed.plans.values()) {
    if (!plan.evolves || !plan.previous) continue;
    const {x,y,z} = plan.previous;
    const [px,py] = project(camera,[x,y,z]).map(v=>v*ratio);
    const radius = camera.scale*ratio*(25+23*strength);
    const gradient = ctx.createRadialGradient(px,py,0,px,py,radius);
    gradient.addColorStop(0,"rgba(255,255,236,.85)");
    gradient.addColorStop(.28,"rgba(225,255,245,.68)");
    gradient.addColorStop(.49,"rgba(131,235,225,.43)");
    gradient.addColorStop(1,"rgba(90,200,231,0)");
    ctx.globalAlpha = strength;
    ctx.fillStyle = gradient;
    ctx.fillRect(px-radius,py-radius,radius*2,radius*2);
    // A thin oblique band sweeps outwards like a water caustic.
    ctx.lineWidth = Math.max(.75, radius*.027);
    ctx.strokeStyle = "#b4ffed";
    for(let i=0;i<2;i++) {
      const phase = clamp((age-4.26-i*.53)/1.47);
      if(phase<=0 || phase>=1) continue;
      const r = radius*(.44+phase*.75);
      ctx.globalAlpha = Math.sin(phase*Math.PI)*.75;
      ctx.beginPath(); ctx.ellipse(px,py,r,r*.38,-.32+i*.57,.35,Math.PI*1.88);ctx.stroke();
    }
  }
  ctx.restore();
}

function feedingMeal(buf,fish,t,arrivals,feed) {
  const age=t-feed.start;
  const poses=feedingPoses(fish,t,arrivals,feed);
  foodCan(buf,age);
  foodRipples(buf, age);
  fish.forEach((f,i)=>{
    const {seat}=feed.plans.get(f.ordinal), pose=poses[i];
    const ownedSlot=f.ordinal===i+fish.length*Math.floor((feed.result.totalCheckIns-1-i)/fish.length);
    const old=fishById.get(feed.result.before[i]),next=fishById.get(feed.result.species[i]);
    const evolves=ownedSlot && old && next && old.id!==next.id;
    const evolutionAge = age - (feed.evolutionDelay || 0);
    const display=evolves ? {...f,species:evolutionAge<evolutionChange?old:next} : f;
    if (!evolves || age < seat.bite || evolutionAge > evolutionEnd) drawRarityWake(buf,display,t,pose);
    buf.fishId=i+1;
    drawBody(buf,display,evolves && evolutionAge>evolutionGlowStart && evolutionAge<evolutionEnd ? t-evolutionAge+evolutionGlowStart : t,pose);
    buf.fishId=0;
    for(let k=0;k<3;k++){
      const release=.10+(i%7)*.08+k*.13, end=seat.bite+k*.08;
      if(age<release || age>end) continue;
      const p=clamp((age-release)/(end-release));
      const form = display.species.form;
      const length = form === "ribbon" ? 1.4 : form === "slim" || form === "koi" ? 1.16 : 1;
      const snout = (fishModels.get(form)?.mouthX ?? (form === "ray" ? 7.4 : 7)) * length * display.scale;
      const reach = snout * Math.cos(pose.tilt);
      // Finish at the rendered snout, including banking and separation from other fish.
      const suction = smooth((age - end + .22) / .22);
      const x=mix(mix(-6,seat.x,p), pose.x+reach*Math.cos(pose.heading), suction);
      const y=mix(mix(surface+11,seat.y+1,p**.65),pose.y+snout*Math.sin(pose.tilt),suction);
      const z=mix(mix(0,seat.z,p),pose.z+reach*Math.sin(pose.heading),suction);
      face(buf,k===1?0xefbd73:0xb77c45,[[x-1.3,y,z],[x,y+1.6,z+.6],[x+1.5,y,z],[x,y-1,z-.7]]);
    }
    if (evolves) pearlBloom(buf, pose, display.scale, evolutionAge);

  });
}

export function paintTank(bed, frame, school, seconds, arrivals, feed, theme) {
  frame.camera = bed.camera;
  frame.season = bed.season;
  frame.pixels.set(bed.pixels);
  frame.depth.set(bed.depth);
  frame.fishIds?.fill(0);
  if (frame.season) paintSeasonLights(frame, theme, seconds, waterGlint, line, projectInto);
  if (feed && seconds-feed.start < feedDuration + (feed.evolutionDelay || 0)) {
    feedingMeal(frame,school,seconds,arrivals,feed);
  } else {
    for (let i = 0; i < school.length; i++) drawFish(frame, school[i], seconds, arrivals.get(i), i + 1);

  }
  for (let i = 0; i < 10; i++) {
    const h = (seconds * (8 + (i % 3)) + i * 13) % surface;
    const x = 113 * layoutSpacing + 3 * Math.sin(h * 0.14 + i),
      z = -17 + (i % 3) * 2;
    line(frame, 0x649b9d, [x, h, z], [x + 0.6, h + 1, z]);
  }
}
export const makeFrame = surfaceBuffer;

// First view is a snapshot. Later increments animate; failed optimistic writes
// remove their fish. At capacity new fish replace the oldest occupants in order.
export function reconcileSchool(
  previous,
  total,
  day,
  capacity,
  seconds,
  playing,
  species,
) {
  const fish = makeSchool(total, day, capacity, species),
    arrivals = new Map();
  if (previous?.day === day && playing) {
    for (const [index, start] of previous.arrivals)
      if (
        fish[index]?.ordinal === previous.fish[index].ordinal &&
        start + landing > seconds
      )
        arrivals.set(index, start);
    if (total > previous.total) {
      const first = Math.max(previous.total, total - capacity);
      for (let i = first; i < total; i++)
        arrivals.set(i % capacity, seconds + (i - first) * 0.18);
    }
  }
  return { fish, arrivals, total, day };
}
