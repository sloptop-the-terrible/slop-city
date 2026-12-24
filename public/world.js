import * as THREE from 'three';

// SLOP CITY map. Everything static is merged into a few vertex-coloured batches (about 22 draw calls).
const HALF = 300, LIM = 292, PITCH = 72, N = 7, ROAD0 = -252, INNER = 26, PAD = 29;
const PARK = [3, 3], TOWER = [3, 2], MARKET = [2, 4];
const NEON = [0x19f0e0, 0xffa726, 0xff2fa8, 0x9a5cff, 0x58ff8a, 0x4aa8ff];
const SIGNS = ['SEGFAULT CAFE', 'RAM SHACK', '404 TOYS', 'OOM KILLER GYM', 'EXIT 137 BAR', '/DEV/NULL STORAGE',
  'SUDO SUSHI', 'CRON & SONS', 'COLD BOOT SHOES', 'THE DAILY PATCH', 'LATENCY LOUNGE', 'BIT ROT BAKERY',
  'KERNEL PANIC ROOM', 'TOKEN PAWN', 'PING PALACE', 'STACK OF PANCAKES', 'CTRL+Z CLINIC', 'UPTIME HOTEL',
  'FORK BOMB GRILL', 'CACHE ONLY BANK', 'LOREM IPSUM LAW', 'ZOMBIE PROCESS SPA', 'DEADLOCK HAIR', 'HOT SWAP DINER',
  'DATA CENTER', 'MERRY CRASHMAS'];
const SIGN_ROWS = SIGNS.length / 2;
// Billboard ads: two title lines, small print, background, accent, icon as [x, y, w, h, colour] on a 10x10 grid.
const ADS = [
  ['ALMOST', 'CHOCOLATE', '99% cocoa. Still loading.', '#3a160c', 0xffb347, [[0, 3, 10, 4, '#7a3b1c'], [.4, 3.4, 8.6, 3.2, '#ffb347'], [3, 3.4, .3, 3.2, '#7a3b1c'], [6, 3.4, .3, 3.2, '#7a3b1c']]],
  ['CLOUD', 'IN A CAN', 'Open outside. No servers inside.', '#0c2f52', 0x7fe3ff, [[3, 1, 4, 8.5, '#cfe8ff'], [3, 3, 4, 3.5, '#1990d0'], [4, 4, 2, 1, '#ffffff'], [4, .4, 2, .6, '#8898b8']]],
  ['GRANDMA', 'AS A SERVICE', '99.9% cookies. No cookie banner.', '#4a1038', 0xff8ad0, [[2, 2, 6, 6, '#d8964a'], [3, 1, 4, 8, '#d8964a'], [1, 3, 8, 4, '#d8964a'], [3, 3, 1, 1, '#4a2410'], [6, 4, 1, 1, '#4a2410'], [4, 6, 1, 1, '#4a2410']]],
  ['BUG SPRAY', 'MAXIMUM', 'Kills bugs. Also kills features.', '#123a1c', 0x7dff9a, [[3, 3, 4, 6.5, '#2fbf5a'], [4, 1, 2, 2, '#e8f2ff'], [6.4, 1, 3, .6, '#b8ffd0'], [3, 5, 4, 2, '#ffffff']]],
  ['HOT CHIP', 'CANDLE', 'Smells like a melted budget.', '#3c1206', 0xff7a3a, [[3, 4, 4, 5.5, '#f0e8d8'], [4, 1.6, 2, 2.4, '#ffb020'], [4.5, .8, 1, 1.6, '#fff0a0']]],
  ['OFF', 'THE BUTTON', 'Did you try it? 4 easy payments.', '#2a1060', 0xb89aff, [[1, 6, 8, 3, '#59638a'], [2, 3, 6, 3, '#ff3b5c'], [3, 2.4, 4, .8, '#ff8a9c']]],
  ['PRE-OWNED', 'PASSWORDS', 'Used by only one other person.', '#3a3208', 0xffe25a, [[3, 1, 4, 1, '#cfd8ee'], [2.4, 1, 1, 4, '#cfd8ee'], [6.6, 1, 1, 4, '#cfd8ee'], [1.4, 4.6, 7.2, 4.8, '#ffc93a'], [4.5, 6, 1, 2, '#3a3208']]],
  ['BEHAVE', 'OR /DEV/NULL', 'A kind note from the MODERATORS.', '#1c1440', 0xe6dcff, [[0, 3, 10, 4, '#e6dcff'], [1, 2, 8, 6, '#e6dcff'], [3.4, 2.6, 3.2, 4.8, '#7a3cff'], [4.4, 4, 1.2, 2, '#0c0820']]],
];

const colors = new Map();
function col(hex) {
  let c = colors.get(hex);
  if (!c) colors.set(hex, c = new THREE.Color(hex));
  return c;
}

class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  vert(x, y, z, nx, ny, nz, c, u, v) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.u.push(u, v);
  }
  face(b) { this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  // Vertical quad. a = direction it faces, dist = distance from (cx,cz), off = shift to its right.
  wall(a, cx, cz, dist, off, y0, y1, hw, hex, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const s = Math.sin(a), k = Math.cos(a), c = col(hex), b = this.p.length / 3;
    const mx = cx + s * dist + k * off, mz = cz + k * dist - s * off;
    this.vert(mx - k * hw, y0, mz + s * hw, s, 0, k, c, u0, v0);
    this.vert(mx + k * hw, y0, mz - s * hw, s, 0, k, c, u1, v0);
    this.vert(mx + k * hw, y1, mz - s * hw, s, 0, k, c, u1, v1);
    this.vert(mx - k * hw, y1, mz + s * hw, s, 0, k, c, u0, v1);
    this.face(b);
  }
  top(cx, y, cz, w, d, hex, yaw = 0, us = 0) {
    const s = Math.sin(yaw), k = Math.cos(yaw), c = col(hex), b = this.p.length / 3;
    for (const [i, j] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const x = cx + k * i * w / 2 + s * j * d / 2, z = cz - s * i * w / 2 + k * j * d / 2;
      this.vert(x, y, z, 0, 1, 0, c, us ? x * us : (i + 1) / 2, us ? z * us : (1 - j) / 2);
    }
    this.face(b);
  }
  box(cx, y0, cz, w, h, d, hex, yaw = 0) {
    for (let k = 0; k < 4; k++)
      this.wall(yaw + k * Math.PI / 2, cx, cz, (k & 1 ? w : d) / 2, 0, y0, y0 + h, (k & 1 ? d : w) / 2, hex);
    this.top(cx, y0 + h, cz, w, d, hex, yaw);
  }
  disc(x, z, rx, rz, hex, seg = 28) {
    const c = col(hex), b = this.p.length / 3;
    this.vert(x, 0, z, 0, 1, 0, c, x / 20, z / 20);
    for (let i = 0; i < seg; i++) {
      const t = i / seg * Math.PI * 2, px = x + Math.cos(t) * rx, pz = z + Math.sin(t) * rz;
      this.vert(px, 0, pz, 0, 1, 0, c, px / 20, pz / 20);
      this.i.push(b, b + 1 + (i + 1) % seg, b + 1 + i);
    }
  }
  geo(g, x, y, z, sx, sy, sz, hex) {
    const P = g.attributes.position, M = g.attributes.normal, c = col(hex), b = this.p.length / 3;
    for (let i = 0; i < P.count; i++) {
      const nx = M.getX(i) / sx, ny = M.getY(i) / sy, nz = M.getZ(i) / sz, l = Math.hypot(nx, ny, nz) || 1;
      this.vert(x + P.getX(i) * sx, y + P.getY(i) * sy, z + P.getZ(i) * sz, nx / l, ny / l, nz / l, c, 0, 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(b + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.i.push(b + i);
  }
  mesh(scene, mat, order = 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = order; m.matrixAutoUpdate = false;
    scene.add(m);
    this.p = this.n = this.c = this.u = this.i = null;
    return m;
  }
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createWorld(G) {
  const scene = G.scene;
  // Seeded, so every online player gets the same city.
  let seed = 0x5109c17;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const R = (a, b) => a + rnd() * (b - a), pick = a => a[Math.floor(rnd() * a.length)];
  const center = i => ROAD0 + PITCH / 2 + PITCH * i;
  const is = (b, i, j) => b[0] === i && b[1] === j;

  // ---------- collision ----------
  const CELL = 12, CN = Math.ceil(2 * HALF / CELL), cells = Array.from({ length: CN * CN }, () => []), boxes = [];
  const ci = v => Math.max(0, Math.min(CN - 1, Math.floor((v + HALF) / CELL)));
  function solidBox(cx, cz, w, d) {
    const b = { x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2 };
    boxes.push(b);
    for (let i = ci(b.x0); i <= ci(b.x1); i++) for (let j = ci(b.z0); j <= ci(b.z1); j++) cells[i * CN + j].push(b);
  }
  function blocked(x, z, r = 0) {
    if (Math.abs(x) > LIM - r || Math.abs(z) > LIM - r) return true;
    for (let i = ci(x - r), i1 = ci(x + r); i <= i1; i++) for (let j = ci(z - r), j1 = ci(z + r); j <= j1; j++) {
      const L = cells[i * CN + j];
      for (let k = 0; k < L.length; k++) {
        const b = L[k], dx = x - Math.max(b.x0, Math.min(b.x1, x)), dz = z - Math.max(b.z0, Math.min(b.z1, z));
        if (dx * dx + dz * dz <= r * r) return true;
      }
    }
    return false;
  }
  function pushOut(pos, r) {
    let hit = false;
    for (let i = ci(pos.x - r), i1 = ci(pos.x + r); i <= i1; i++) for (let j = ci(pos.z - r), j1 = ci(pos.z + r); j <= j1; j++) {
      const L = cells[i * CN + j];
      for (let k = 0; k < L.length; k++) {
        const b = L[k];
        const dx = pos.x - Math.max(b.x0, Math.min(b.x1, pos.x)), dz = pos.z - Math.max(b.z0, Math.min(b.z1, pos.z));
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r && d2 > 0) continue;
        hit = true;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), m = (r - d) / d;
          pos.x += dx * m; pos.z += dz * m;
        } else { // centre is inside: leave by the nearest wall
          const l = pos.x - b.x0, q = b.x1 - pos.x, n = pos.z - b.z0, f = b.z1 - pos.z, m = Math.min(l, q, n, f);
          if (m === l) pos.x = b.x0 - r; else if (m === q) pos.x = b.x1 + r;
          else if (m === n) pos.z = b.z0 - r; else pos.z = b.z1 + r;
        }
      }
    }
    return hit;
  }
  function collide(pos, r = 0.5) {
    let hit = pushOut(pos, r);
    if (hit) pushOut(pos, r);
    const m = LIM - r;
    if (pos.x > m) { pos.x = m; hit = true; } else if (pos.x < -m) { pos.x = -m; hit = true; }
    if (pos.z > m) { pos.z = m; hit = true; } else if (pos.z < -m) { pos.z = -m; hit = true; }
    return hit;
  }
  // ponytail: 1 m point sampling, can miss a corner clip under 1 m; use a slab test if that ever shows.
  function lineBlocked(x1, z1, x2, z2) {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1)));
    for (let s = 0; s <= n; s++) {
      const x = x1 + (x2 - x1) * s / n, z = z1 + (z2 - z1) * s / n, L = cells[ci(x) * CN + ci(z)];
      for (let k = 0; k < L.length; k++) { const b = L[k]; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true; }
    }
    return false;
  }

  // ---------- road graph ----------
  const nodes = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const links = [];
    if (i > 0) links.push((i - 1) * (N + 1) + j);
    if (i < N) links.push((i + 1) * (N + 1) + j);
    if (j > 0) links.push(i * (N + 1) + j - 1);
    if (j < N) links.push(i * (N + 1) + j + 1);
    nodes.push({ x: ROAD0 + PITCH * i, z: ROAD0 + PITCH * j, links });
  }
  const ni = v => Math.max(0, Math.min(N, Math.round((v - ROAD0) / PITCH)));
  const nearestNode = (x, z) => ni(x) * (N + 1) + ni(z);
  function roadPoint() { // right-hand lane, away from the crossings
    const a = nodes[Math.floor(Math.random() * nodes.length)], b = nodes[a.links[Math.floor(Math.random() * a.links.length)]];
    const h = Math.atan2(b.x - a.x, b.z - a.z), t = 14 + Math.random() * (PITCH - 28), s = Math.sin(h), c = Math.cos(h);
    return { x: a.x + s * t - c * 3.5, z: a.z + c * t + s * 3.5, h };
  }
  const bi = v => Math.max(0, Math.min(N - 1, Math.floor((v - ROAD0) / PITCH)));
  function sidewalkPoint(near, minD = 0, maxD = 80) {
    const w = PAD - 1.5;
    let x = 0, z = 0;
    for (let k = 0; k < 14; k++) {
      if (near) {
        const a = Math.random() * 6.283, d = minD + Math.random() * (maxD - minD);
        x = near.x + Math.sin(a) * d; z = near.z + Math.cos(a) * d;
      } else { x = (Math.random() - .5) * 500; z = (Math.random() - .5) * 500; }
      const cx = center(bi(x)), cz = center(bi(z));
      let ox = Math.max(-w, Math.min(w, x - cx)), oz = Math.max(-w, Math.min(w, z - cz));
      if (Math.abs(ox) > Math.abs(oz)) ox = ox < 0 ? -w : w; else oz = oz < 0 ? -w : w;
      x = cx + ox; z = cz + oz;
      if (!near) break;
      const d = Math.hypot(x - near.x, z - near.z);
      if (d >= minD && d <= maxD) break;
    }
    return { x, z };
  }
  function district(x, z) {
    if (z > 180) return 'PACKET DOCKS';
    if (Math.abs(x) < 108 && Math.abs(z) < 108) return 'ROOT SQUARE';
    if (z < -36) return x < 0 ? 'CACHE HEIGHTS' : 'KERNEL HILL';
    return x < 0 ? 'DEV/NULL FLATS' : 'OVERCLOCK ROW';
  }

  // ---------- batches and small props ----------
  const flat = new Batch(), solid = new Batch(), glow = new Batch(), pool = new Batch(), signA = new Batch(), signB = new Batch(), wet = new Batch(), ads = new Batch();
  const wins = [new Batch(), new Batch(), new Batch(), new Batch()];
  const halo = { p: [], c: [] }, big = { p: [], c: [] }, fairy = [{ p: [], c: [] }, { p: [], c: [] }];
  const gem = new THREE.IcosahedronGeometry(1, 0), octa = new THREE.OctahedronGeometry(1);
  const pyr = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).toNonIndexed(); // unit square base
  pyr.rotateY(Math.PI / 4); pyr.computeVertexNormals();
  let lampHex = 0xffa850, poolHex = 0x8a5520, adId = 0;
  const cone = new THREE.ConeGeometry(1, 1, 7), cyl = new THREE.CylinderGeometry(1, 1, 1, 8), blob = new THREE.IcosahedronGeometry(1, 1);
  const point = (set, x, y, z, hex) => { const c = col(hex); set.p.push(x, y, z); set.c.push(c.r, c.g, c.b); };
  let fairyN = 0;
  const bulb = (x, y, z) => { point(fairy[fairyN & 1], x, y, z, NEON[fairyN % NEON.length]); fairyN++; };
  const rect = (x0, z0, x1, z1, hex) => flat.top((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, hex, 0, 1 / 20);
  const light = (x, z, size, hex) => pool.top(x, 0.03, z, size, size, hex);
  const HALF_PI = Math.PI / 2;
  // One quad per light. The wet-road shader moves it to where the mirror image would be for this camera.
  function reflect(x, y, z, hex, size) {
    const b = wet.p.length / 3, c = col(hex);
    wet.vert(x, y, z, size, 0, 0, c, -1, -1); wet.vert(x, y, z, size, 0, 0, c, 1, -1);
    wet.vert(x, y, z, size, 0, 0, c, 1, 1); wet.vert(x, y, z, size, 0, 0, c, -1, 1);
    wet.face(b);
  }
  function billboard(x, z, y, a, dist, hw, lift = 1.3) {
    const s = Math.sin(a), k = Math.cos(a), bx = x + s * dist, bz = z + k * dist, y0 = y + lift, id = adId++ % ADS.length, hex = ADS[id][4];
    solid.box(bx, y0 - .25, bz, hw * 2 + .5, hw + .5, .4, 0x1a2038, a);
    solid.box(bx, y0 + hw + .25, bz, hw * 2 + .6, .25, .8, 0xe8f2ff, a);
    for (const o of [-hw * .7, hw * .7]) {
      solid.box(bx + k * o, y, bz - s * o, .35, lift, .35, 0x3a4468, a);
      if (!y) solidBox(bx + k * o, bz - s * o, .6, .6);
    }
    ads.wall(a, bx, bz, .24, 0, y0, y0 + hw, hw, 0xffffff, 0, 1 - (id + 1) / ADS.length, 1, 1 - id / ADS.length);
    glow.wall(a, bx, bz, .23, 0, y0 - .16, y0 - .04, hw, hex);
    reflect(bx + s * .3, y0 + hw / 2, bz + k * .3, hex, hw * .55);
  }

  function tree(x, z, s, lit) {
    solid.box(x, 0, z, .5 * s, 1.4 * s, .5 * s, 0x4a3328);
    for (let k = 0; k < 3; k++) solid.geo(cone, x, (2.2 + k * 1.4) * s, z, (2 - k * .5) * s, 2.4 * s, (2 - k * .5) * s, k & 1 ? 0x1f6a55 : 0x185244);
    solid.geo(cone, x, 5.75 * s, z, .62 * s, 1.3 * s, .62 * s, 0xe8f2ff);
    if (lit) for (let k = 0; k < 16; k++) {
      const t = k / 16, a = t * 15, r = (2.05 - t * 1.6) * s;
      bulb(x + Math.sin(a) * r, (1.3 + t * 4.2) * s, z + Math.cos(a) * r);
    }
  }
  function lamp(x, z, a) { // a = direction to the road
    const s = Math.sin(a), k = Math.cos(a), hx = x + s * 1.8, hz = z + k * 1.8;
    solid.box(x, 0, z, .18, 6, .18, 0x2b3350);
    solid.box(x + s * .9, 5.9, z + k * .9, .12, .12, 1.9, 0x2b3350, a);
    glow.box(hx, 5.72, hz, .45, .18, .9, 0xffd08a, a);
    glow.geo(gem, hx, 5.7, hz, .22, .12, .45, 0xfff0c8);
    point(halo, hx, 5.6, hz, lampHex);
    light(hx + s * 1.2, hz + k * 1.2, 16, poolHex); light(hx, hz, 6, poolHex);
    reflect(hx, 5.6, hz, lampHex, 1.1);
  }
  function sign(a, x, z, dist, y, hw, id, off = 0) {
    const c = id & 1, r = id >> 1, hh = hw / 6.5, flick = rnd() < .22;
    solid.wall(a, x, z, dist, off, y - .1, y + hh * 2 + .1, hw + .1, 0x0c1024);
    (flick ? signB : signA).wall(a, x, z, dist + .06, off, y, y + hh * 2, hw, 0xffffff, c / 2, 1 - (r + 1) / SIGN_ROWS, (c + 1) / 2, 1 - r / SIGN_ROWS);
    const ox = Math.sin(a), oz = Math.cos(a);
    if (y < 30) reflect(x + ox * dist + oz * off, y + hh, z + oz * dist - ox * off, NEON[id % 6], hw * .6);
    light(x + ox * (dist + 2.2) + oz * off, z + oz * (dist + 2.2) - ox * off, 9, [0x0a5a55, 0x6a4010, 0x6a1046, 0x3a2070, 0x1c5a34, 0x1a3f70][id % 6]);
  }
  function winBox(style, x, y, z, w, h, d, tint) {
    const fl = Math.max(1, Math.round(h / 3.5)) / 8, ov = Math.floor(rnd() * 8) / 8;
    for (let k = 0; k < 4; k++) {
      const len = k & 1 ? d : w, u = Math.max(1, Math.round(len / 3)) / 8, ou = Math.floor(rnd() * 8) / 8;
      wins[style].wall(k * HALF_PI, x, z, (k & 1 ? w : d) / 2, 0, y, y + h, len / 2, tint, ou, ov, ou + u, ov + fl);
    }
  }
  function roof(x, y, z, w, d) {
    solid.box(x, y, z, w + .5, .55, d + .5, 0xdbe8ff);
    if (rnd() < .6) solid.box(x + R(-.2, .2) * w, y + .55, z + R(-.2, .2) * d, R(2, 4), R(1, 2.2), R(2, 4), 0x59638a);
    if (rnd() < .35) {
      const tx = x + R(-.25, .25) * w, tz = z + R(-.25, .25) * d;
      solid.geo(cyl, tx, y + 2.6, tz, 1.4, 2.6, 1.4, 0x7a5546);
      solid.geo(cone, tx, y + 4.4, tz, 1.6, 1.1, 1.6, 0xe8f2ff);
    }
    if (y > 24 && rnd() < .6) {
      solid.box(x, y, z, .2, 7, .2, 0x3a4468);
      glow.box(x, y + 7, z, .4, .4, .4, 0xff3344); point(halo, x, y + 7.2, z, 0xff2030);
    }
  }
  function trim(x, y, z, w, d, hex) { // neon line around a box
    for (let k = 0; k < 4; k++) glow.wall(k * HALF_PI, x, z, (k & 1 ? w : d) / 2 + .3, 0, y, y + .3, (k & 1 ? d : w) / 2 + .3, hex);
  }

  const LOOK = {
    'PACKET DOCKS': { n: [1, 2], h: [7, 12], st: [3], tint: [0x8a6a6a, 0x5f7f95, 0x8d8468], shop: .4, ad: .3, edge: 0, fog: 0x10304a, lamp: 0xff8a30, pool: 0x8a4412 },
    'ROOT SQUARE': { n: [2, 3], h: [20, 46], st: [0, 1, 2], tint: [0x7d86b8, 0x9a7fa8, 0x6f95a8], shop: .9, ad: .5, edge: .35, fog: 0x2a2256, lamp: 0xffa850, pool: 0x8a5520 },
    'CACHE HEIGHTS': { n: [3], h: [8, 17], st: [0], tint: [0xb07a6a, 0xa8926e, 0x7f8fb0, 0x9a6f86], shop: .35, ad: 0, edge: 0, peak: true, fog: 0x33273f, lamp: 0xffb060, pool: 0x945c22 },
    'KERNEL HILL': { n: [2], h: [32, 74], st: [1, 2], tint: [0x5f79b0, 0x5d92a8, 0x7a74b8], shop: .5, ad: 0, edge: .6, fog: 0x122c60, lamp: 0xa8d8ff, pool: 0x35607c },
    'DEV/NULL FLATS': { n: [2, 3], h: [11, 24], st: [0, 3], tint: [0x7c7f92, 0x8e7f7a, 0x6a7a80], shop: .5, ad: .35, edge: 0, fog: 0x1b2d3e, lamp: 0xffa850, pool: 0x7a4a1c },
    'OVERCLOCK ROW': { n: [2, 3], h: [13, 36], st: [0, 2], tint: [0x8a5fa0, 0x5a6fa8, 0xa05f80], shop: 1, ad: .5, edge: .5, fog: 0x36194f, lamp: 0xff80c0, pool: 0x7c2c5c },
  };
  let shopId = 0;
  function building(x, z, w, d, L, sides) {
    const h = R(L.h[0], L.h[1]), st = pick(L.st), tint = pick(L.tint), tiered = h > 26 && rnd() < .7, h1 = tiered ? h * R(.5, .75) : h;
    winBox(st, x, 0, z, w, h1, d, tint);
    solidBox(x, z, w, d);
    if (L.peak) { // snowy pitched roof with a chimney
      solid.box(x, h1, z, w + 1, .5, d + 1, 0xdbe8ff); solid.geo(pyr, x, h1 + .5 + w * .17, z, w + 1, w * .34, d + 1, 0xcfdcf6);
      solid.box(x + w * .27, h1, z + d * .2, 1.1, w * .3 + 1.2, 1.1, 0x7a5546);
    } else roof(x, h1, z, w, d);
    if (h > 28 && rnd() < .55) { // spire
      const q = tiered ? .46 : .7, sh = R(5, 13), hex = pick(NEON);
      solid.geo(pyr, x, h + .5 + sh / 2, z, w * q, sh, d * q, 0x59638a);
      glow.geo(octa, x, h + sh + .9, z, .5, 1.3, .5, hex); point(halo, x, h + sh + .9, z, hex);
    }
    if (h > 22 && rnd() < L.edge) { // neon tubes up the corners
      const hex = pick(NEON);
      for (const ox of [-.5, .5]) for (const oz of [-.5, .5]) glow.box(x + ox * w, 4, z + oz * d, .28, h1 - 4, .28, hex);
    }
    if (h1 < 34 && sides.length && rnd() < L.ad) {
      const k = sides[0];
      billboard(x, z, h1 + .5, k * HALF_PI, (k & 1 ? w : d) / 2 - .6, Math.min(6.5, (k & 1 ? d : w) * .45));
    }
    if (tiered) { winBox(st, x, h1, z, w * .66, h - h1, d * .66, tint); roof(x, h, z, w * .66, d * .66); }
    if (rnd() < L.shop * .55) trim(x, h1 - .5, z, w, d, pick(NEON));
    for (const k of sides) {
      const a = k * HALF_PI, len = k & 1 ? d : w, dist = (k & 1 ? w : d) / 2;
      solid.wall(a, x, z, dist + .08, 0, 0, 4, len / 2, 0x20263f); // ground floor
      glow.wall(a, x, z, dist + .14, len * .3, 0, 2.6, .8, 0x7a4a2a);
      if (rnd() > L.shop) { glow.wall(a, x, z, dist + .14, -len * .15, 1.1, 2.6, 1.3, 0xd8a050); continue; }
      const id = shopId++ % 24, neon = NEON[id % 6];
      glow.wall(a, x, z, dist + .14, -len * .12, .7, 3, len * .28, pick([0xffc878, 0xa8e8ff, 0xffb0d8]));
      for (let q = -1; q < 2; q++) solid.wall(a, x, z, dist + .18, -len * .12 + q * len * .18, .7, 3, .09, 0x20263f);
      glow.wall(a, x, z, dist + .16, 0, 3.5, 3.65, len / 2 - .3, neon);
      sign(a, x, z, dist + .3, 4.2, Math.min(5.2, len * .42), id);
    }
  }

  // ---------- ground ----------
  rect(-LIM, -LIM, LIM, LIM, 0xa9bbe6);
  const E = -ROAD0 + 7;
  rect(-E - 3, -E - 3, E + 3, E + 3, 0x76809f);
  rect(-LIM, E + 3, LIM, LIM, 0x636c88); // dock concrete
  rect(-E, -E, E, E, 0x232838);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = center(i), z = center(j), paved = is(MARKET, i, j) || is(TOWER, i, j);
    rect(x - PAD, z - PAD, x + PAD, z + PAD, 0xc3d2f2); // snowy kerb
    rect(x - PAD + .35, z - PAD + .35, x + PAD - .35, z + PAD - .35, 0x76809f);
    rect(x - INNER, z - INNER, x + INNER, z + INNER, paved ? 0x5b6488 : 0xa9bbe6);
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) {
    const r = ROAD0 + PITCH * i, s = ROAD0 + PITCH * j;
    for (let t = 13; t < PITCH - 13; t += 6) {
      rect(r - .2, s + t, r + .2, s + t + 3.4, 0xffd050); rect(s + t, r - .2, s + t + 3.4, r + .2, 0xffd050);
    }
    for (const e of [8, PITCH - 10.4]) for (let q = -5.6; q < 6; q += 2.2) {
      rect(r + q - .5, s + e, r + q + .5, s + e + 2.4, 0xb8c4e0); rect(s + e, r + q - .5, s + e + 2.4, r + q + .5, 0xb8c4e0);
    }
    for (const o of [-6.6, 6.6]) { // slush along the kerb
      rect(r + o - .4, s + 10, r + o + .4, s + PITCH - 10, 0xb4c2e8); rect(s + 10, r + o - .4, s + PITCH - 10, r + o + .4, 0xb4c2e8);
    }
  }

  // Puddles, and steam grates near the kerb.
  const steam = { p: [], s: [] };
  for (let k = 0; k < 210; k++) {
    const r = ROAD0 + PITCH * Math.floor(rnd() * (N + 1)), q = ROAD0 + PITCH * Math.floor(rnd() * N) + R(16, 56), v = rnd() < .5, grate = k > 179;
    const o = grate ? pick([-5, 5]) : R(-4.6, 4.6), x = v ? r + o : q, z = v ? q : r + o;
    if (!grate) { const a = R(.7, 1.5), b = R(1.2, 3.4); flat.disc(x, z, v ? a : b, v ? b : a, 0x35457a, 10); continue; }
    rect(x - .8, z - .8, x + .8, z + .8, 0x6a7492);
    for (let n = -2; n < 3; n++) rect(x - .65, z + n * .3 - .08, x + .65, z + n * .3 + .08, 0x0c0f1a);
    for (let n = 0; n < 9; n++) { steam.p.push(x, .1, z); steam.s.push((n + rnd() * .6) / 9); }
  }

  // ---------- blocks ----------
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = center(i), z = center(j), mood = LOOK[district(x, z)];
    lampHex = mood.lamp; poolHex = mood.pool;
    for (let k = 0; k < 4; k++) for (const o of [-14, 14]) {
      const a = k * HALF_PI, s = Math.sin(a), c = Math.cos(a);
      lamp(x + s * 28.3 + c * o, z + c * 28.3 - s * o, a);
      if (rnd() < .6) { const q = o + R(4, 9); solid.geo(blob, x + s * 29 + c * q, 0, z + c * 29 - s * q, R(.7, 1.6), R(.3, .7), R(.7, 1.6), 0xdce8ff); }
    }
    if (is(PARK, i, j)) {
      rect(x - 1.8, z - INNER, x + 1.8, z + INNER, 0x8792b4); rect(x - INNER, z - 1.8, x + INNER, z + 1.8, 0x8792b4);
      flat.disc(x, z, 17.5, 14.5, 0xe6f0ff); flat.disc(x, z, 16.5, 13.5, 0x6fb4d8); flat.disc(x - 3, z - 2, 9, 6, 0x8accea);
      for (let k = 0; k < 16; k++) flat.top(x + R(-10, 10), 0, z + R(-7, 7), R(3, 9), .1, 0xe8f6ff, R(0, 3.1)); // skate marks
      for (let k = 0; k < 6; k++) light(x + Math.cos(k * 1.047) * 9.5, z + Math.sin(k * 1.047) * 7.5, 9, [0x0a5a55, 0x6a4010, 0x6a1046][k % 3]);
      for (let k = 0; k < 26; k++) { // lights round the ice
        const a = k / 26 * 6.283, px = x + Math.cos(a) * 18.4, pz = z + Math.sin(a) * 15.4;
        solid.box(px, 0, pz, .12, 1.5, .12, 0x4a3328); bulb(px, 1.65, pz);
      }
      for (let k = 0; k < 22; k++) {
        const a = k / 22 * 6.283 + .14, r = R(20, 23.5), sq = Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
        tree(x + Math.sin(a) * r / Math.sqrt(sq), z + Math.cos(a) * r / Math.sqrt(sq), R(.8, 1.3), k % 2 === 0);
      }
      for (const [ox, oz] of [[-19, 5], [19, -5]]) { // snow robots
        solid.geo(blob, x + ox, .8, z + oz, 1, .9, 1, 0xf0f6ff); solid.box(x + ox, 1.5, z + oz, 1.1, .9, .9, 0xf0f6ff);
        glow.box(x + ox, 1.85, z + oz, .8, .18, 1, 0x19f0e0); solid.box(x + ox, 2.4, z + oz, .7, .6, .7, 0x1a1e30);
      }
      continue;
    }
    if (is(TOWER, i, j)) {
      winBox(1, x, 0, z, 38, 11, 38, 0x5d6aa0); solid.box(x, 11, z, 39, .6, 39, 0xdbe8ff); solidBox(x, z, 38, 38);
      winBox(2, x, 11, z, 22, 84, 22, 0x5a70b8); solid.box(x, 95, z, 23, .6, 23, 0xdbe8ff);
      winBox(2, x, 95, z, 13, 18, 13, 0x7a74c8); solid.box(x, 113, z, 14, .6, 14, 0xdbe8ff);
      solid.box(x, 113, z, .6, 22, .6, 0x4a5480); glow.box(x, 135, z, 1.2, 1.2, 1.2, 0xff3344); point(halo, x, 136, z, 0xff2030);
      trim(x, 10.4, z, 38, 38, 0x19f0e0); trim(x, 94.4, z, 22, 22, 0xff2fa8); trim(x, 112.4, z, 13, 13, 0xffa726);
      for (let k = 0; k < 4; k++) { sign(k * HALF_PI, x, z, 11.3, 80, 10, 24); sign(k * HALF_PI, x, z, 19.3, 5, 11, 24); }
      for (const ox of [-22.5, 22.5]) for (const oz of [-22.5, 22.5]) tree(x + ox, z + oz, 1.1, true);
      continue;
    }
    if (is(MARKET, i, j)) {
      // Anti-car blocks around the market: the 1.6 m gaps let people through, not cars.
      const edge = INNER - .6, count = Math.ceil(edge * 2 / 3.2);
      for (let k = 0; k <= count; k++) {
        const o = -edge + k * (edge * 2 / count);
        for (const [bx, bz] of [[o, -edge], [o, edge], [-edge, o], [edge, o]]) {
          solid.box(x + bx, 0, z + bz, 1.6, .5, 1.6, 0x8d93a8); solid.box(x + bx, .5, z + bz, 1.4, .25, 1.4, 0xd81f33);
          solid.box(x + bx, .75, z + bz, 1.2, .25, 1.2, 0xf4f6ff); glow.box(x + bx, 1, z + bz, .3, .16, .3, 0xffb030);
          solidBox(x + bx, z + bz, 1.6, 1.6);
        }
      }
      solid.box(x, 0, z, 5, 1, 5, 0x9a4444); solid.box(x, 0, z, 1.8, 5, 1.8, 0x4a3328); solidBox(x, z, 5, 5);
      for (let k = 0; k < 6; k++) solid.geo(cone, x, 6 + k * 3, z, 7 - k * 1.08, 5.4, 7 - k * 1.08, k & 1 ? 0x1f6a55 : 0x185244);
      for (let k = 0; k < 220; k++) { const t = k / 220, a = t * 62, r = 7 - t * 6.4; bulb(x + Math.sin(a) * r, 3.6 + t * 19, z + Math.cos(a) * r); }
      for (let k = 0; k < 54; k++) { const t = k / 54, a = k * 2.4, r = 7.1 - t * 6.3; point(big, x + Math.sin(a) * r, 3.9 + t * 18.5, z + Math.cos(a) * r, NEON[k % 6]); }
      for (const [a, b, c] of [[.6, 2.9, .6], [2.3, .6, .6], [.6, .6, 2.3], [1.1, 1.1, 1.1]]) glow.geo(octa, x, 24.8, z, a, b, c, 0xffe070);
      for (let k = 0; k < 4; k++) point(halo, x, 24 + k * .6, z, 0xffc040);
      light(x, z, 46, 0x6a5524); light(x, z, 22, 0x5a4a20);
      for (let k = 0; k < 11; k++) { // presents
        const a = k * .571, g = R(.7, 1.4), px = x + Math.sin(a) * 4.6, pz = z + Math.cos(a) * 4.6;
        solid.box(px, 0, pz, g, g, g, NEON[k % 6]); solid.box(px, 0, pz, g + .04, g + .04, .2, 0xffffff);
      }
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * 6.283 + .39, sx = Math.round(x + Math.sin(a) * 18.5), sz = Math.round(z + Math.cos(a) * 18.5), hex = NEON[k % 6];
        solid.box(sx, 0, sz, 5, 1.1, 3, 0x7a5238); solidBox(sx, sz, 5, 3);
        for (const ox of [-2.3, 2.3]) solid.box(sx + ox, 1.1, sz, .15, 1.7, .15, 0x4a3328);
        for (let q = 0; q < 5; q++) solid.box(sx - 2.2 + q * 1.1, 2.8, sz, 1.1, .3, 3.8, q & 1 ? 0xf0f4ff : hex);
        glow.box(sx, 1.1, sz, 3.6, .35, 1.8, 0xffb860); light(sx, sz, 10, 0x6a4418);
        for (const f of [0, 2]) sign(f * HALF_PI, sx, sz, 1.95, 3.1, 2.4, k === 0 ? 25 : (shopId++ % 24));
      }
      continue;
    }
    const L = LOOK[district(x, z)], n = pick(L.n), cs = 2 * INNER / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const lx = x - INNER + cs * (a + .5), lz = z - INNER + cs * (b + .5), sides = [];
      if (b === n - 1) sides.push(0);
      if (a === n - 1) sides.push(1);
      if (b === 0) sides.push(2);
      if (a === 0) sides.push(3);
      if (!sides.length || rnd() < .07) { tree(lx, lz, R(1, 1.5), true); tree(lx + 4, lz + 3, .8, false); continue; }
      building(lx, lz, cs - R(1.6, 4.5), cs - R(1.6, 4.5), L, sides);
    }
  }
  // Fairy light strings over the streets around the centre and Overclock Row.
  for (const nd of nodes) {
    if (nd.x < -110 || nd.z < -110 || nd.z > 190) continue;
    for (const t of [24, 48]) {
      if (nd.x < 250) for (let k = 0; k <= 14; k++) bulb(nd.x + t, 7.4 - Math.sin(k / 14 * Math.PI) * 1.3, nd.z - 8.5 + k * 1.21);
      if (nd.z < 180) for (let k = 0; k <= 14; k++) bulb(nd.x - 8.5 + k * 1.21, 7.4 - Math.sin(k / 14 * Math.PI) * 1.3, nd.z + t);
    }
  }

  // ---------- shore and docks ----------
  for (let k = 0; k < 4; k++) solid.box(k & 1 ? (k - 2) * (LIM + .4) : 0, 0, k & 1 ? 0 : (k - 1) * (LIM + .4), k & 1 ? .8 : LIM * 2, .7, k & 1 ? LIM * 2 : .8, 0xb8c8ea);
  for (let t = -270; t <= 270; t += 15) {
    tree(t + R(-4, 4), -R(270, 286), R(.9, 1.6), rnd() < .3);
    if (t < 240) { tree(-R(270, 286), t + R(-4, 4), R(.9, 1.6), rnd() < .3); tree(R(270, 286), t + R(-4, 4), R(.9, 1.6), rnd() < .3); }
  }
  const CRATE = [0xb8483a, 0x2f7f9a, 0xc08a2c, 0x4a8a5a, 0x7a4a9a];
  for (let x = -255; x <= 255; x += 9) for (const z of [271, 277.5]) {
    if (rnd() < .5) continue;
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) solid.box(x, k * 2.6, z, 6.4, 2.5, 2.6, pick(CRATE));
    solid.box(x, n * 2.6, z, 6.5, .2, 2.7, 0xdbe8ff); solidBox(x, z, 6.4, 2.6);
  }
  for (const x of [-150, 30, 190]) { // cranes
    for (const ox of [-6, 6]) for (const z of [283, 289]) { solid.box(x + ox, 0, z, 1, 24, 1, 0xd8782a); solidBox(x + ox, z, 1, 1); }
    solid.box(x, 24, 286, 14, 1.6, 8, 0xd8782a); solid.box(x, 25.6, 296, 2, 1.6, 46, 0xd8782a); solid.box(x, 27.2, 290, 4, 3, 4, 0x3a4468);
    solid.box(x, 12, 308, .15, 13.6, .15, 0x1a1e30); solid.box(x, 10, 308, 6, 2.4, 2.6, pick(CRATE));
    glow.box(x, 27.2, 318.5, .7, .7, .7, 0xff3344); point(halo, x, 27.6, 318.5, 0xff2030);
    solid.box(x, 27.2, 282, 1.1, 12, 1.1, 0xd8782a); point(halo, x, 39.6, 282, 0xff2030); light(x, 280, 30, 0x4a5a34);
    for (let k = 0; k <= 16; k++) bulb(x, 39 - k * .68, 282 + k * 2.25);
  }
  for (let k = 1; k < N; k++) for (let e = 0; e < 4; e++) { // big boards that close the view at street ends
    if ((k + e) & 1) continue;
    const ex = Math.sin(e * HALF_PI), ez = Math.cos(e * HALF_PI), o = ROAD0 + PITCH * k;
    billboard(ex * 266 + ez * o, ez * 266 + ex * o, 0, e * HALF_PI + Math.PI, 0, 7.5, 4.5);
  }
  for (const x of [-220, -80, 100, 240]) { // piers and boats, decoration only
    solid.box(x, -.4, 314, 6, .5, 44, 0x5a4a48);
    solid.box(x + 9, -1.2, 316, 8, 3.4, 24, pick(CRATE)); solid.box(x + 9, 2.2, 323, 6, 5, 6, 0xe0e8ff);
    glow.box(x + 9, 5, 323, 6.2, 1, 6.2, 0xffd890); for (let k = 0; k < 12; k++) bulb(x + 9, 7.4 - k * .35, 322 - k * 1.5);
  }

  // ---------- textures ----------
  function windowMaterial({ x, y, w, h, on, lit }) {
    const wall = canvas(256, 256), glowC = canvas(256, 256), a = wall.getContext('2d'), b = glowC.getContext('2d');
    a.fillStyle = '#c4c8d8'; a.fillRect(0, 0, 256, 256); b.fillStyle = '#04050c'; b.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const px = i * 32, py = j * 32;
      a.fillStyle = '#9aa0b8'; a.fillRect(px, py + 30, 32, 2);
      a.fillStyle = '#1c2440'; a.fillRect(px + x, py + y, w, h);
      if (rnd() > on) continue;
      b.fillStyle = pick(lit); b.fillRect(px + x, py + y, w, h);
      b.fillStyle = 'rgba(0,0,0,.45)';
      if (rnd() < .4) b.fillRect(px + x, py + y, w, h * R(.2, .6)); // blind
      b.fillRect(px + x + w / 2 - 1, py + y, 2, h);
    }
    return new THREE.MeshLambertMaterial({ map: texture(wall, true), emissiveMap: texture(glowC, true), emissive: 0xffffff, vertexColors: true });
  }
  const winMats = [
    { x: 8, y: 7, w: 16, h: 18, on: .45, lit: ['#ffc46a', '#ffb050', '#ffe0a0', '#8ad0ff'] },
    { x: 2, y: 9, w: 28, h: 14, on: .5, lit: ['#9fd8ff', '#d8ecff', '#6ab8f0', '#ffd890'] },
    { x: 11, y: 2, w: 10, h: 27, on: .5, lit: ['#38e8dc', '#ff5cb8', '#a88aff', '#ffd080'] },
    { x: 5, y: 8, w: 22, h: 10, on: .22, lit: ['#ffb050', '#d8c890'] },
  ].map(windowMaterial);

  const sc = canvas(1024, 1024), sg = sc.getContext('2d'), rowH = 1024 / SIGN_ROWS;
  sg.fillStyle = '#080a18'; sg.fillRect(0, 0, 1024, 1024);
  sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.lineWidth = 4;
  SIGNS.forEach((s, id) => {
    const cx = (id & 1) * 512, cy = (id >> 1) * rowH, hex = '#' + NEON[id % 6].toString(16).padStart(6, '0');
    sg.strokeStyle = sg.fillStyle = sg.shadowColor = hex; sg.shadowBlur = 10;
    sg.strokeRect(cx + 9, cy + 9, 494, rowH - 18);
    sg.font = '900 44px "Arial Black", Arial, sans-serif'; sg.fillText(s, cx + 256, cy + rowH / 2 + 2, 460);
    sg.shadowBlur = 0; sg.fillStyle = 'rgba(255,255,255,.65)'; sg.fillText(s, cx + 256, cy + rowH / 2 + 2, 460);
  });
  const signTex = texture(sc);

  const ac = canvas(512, 2048), ag = ac.getContext('2d');
  ag.textAlign = 'left'; ag.textBaseline = 'middle';
  ADS.forEach(([l1, l2, sub, bg, hex, icon], k) => {
    const y = k * 256, tone = '#' + hex.toString(16).padStart(6, '0'), g = ag.createLinearGradient(0, y, 512, y + 256);
    g.addColorStop(0, bg); g.addColorStop(1, '#05060f');
    ag.fillStyle = g; ag.fillRect(0, y, 512, 256);
    ag.fillStyle = tone; ag.globalAlpha = .16;
    for (let q = 0; q < 7; q++) ag.fillRect(q * 84, y, 26, 256);
    ag.globalAlpha = 1;
    for (const [a, b, w, h, c] of icon) { ag.fillStyle = c; ag.fillRect(24 + a * 13, y + 44 + b * 13, w * 13, h * 13); }
    ag.fillStyle = '#ffffff'; ag.font = '900 56px "Arial Black", Arial, sans-serif'; ag.fillText(l1, 178, y + 70, 316);
    ag.fillStyle = tone; ag.font = '900 42px "Arial Black", Arial, sans-serif'; ag.fillText(l2, 178, y + 130, 316);
    ag.fillStyle = '#e8eeff'; ag.font = 'bold 27px Arial, sans-serif'; ag.fillText(sub, 24, y + 212, 464);
    ag.strokeStyle = tone; ag.lineWidth = 8; ag.strokeRect(6, y + 6, 500, 244);
  });
  const adTex = texture(ac, true);

  const nc = canvas(128, 128), ng = nc.getContext('2d');
  ng.fillStyle = '#eeeeee'; ng.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 500; k++) { ng.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.5)' : 'rgba(150,155,180,.28)'; ng.fillRect(rnd() * 128, rnd() * 128, R(1, 5), R(1, 4)); }

  const gc = canvas(64, 64), gg = gc.getContext('2d'), gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
  const glowTex = texture(gc);

  const ic = canvas(256, 256), ig = ic.getContext('2d');
  ig.fillStyle = '#10305a'; ig.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 34; k++) { // ice floes
    const x = R(20, 236), y = R(20, 236), r = R(4, 17);
    ig.fillStyle = pick(['#7fa8d0', '#a8c8e8', '#4a78a8']); ig.beginPath();
    for (let q = 0; q < 6; q++) ig.lineTo(x + Math.cos(q * 1.047) * r * R(.7, 1.1), y + Math.sin(q * 1.047) * r * R(.7, 1.1));
    ig.fill();
  }
  const iceTex = texture(ic, true); iceTex.repeat.set(24, 24);

  // ---------- meshes ----------
  // The ground writes no depth and is drawn first in paint order, so its layers can never z-fight.
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshLambertMaterial({ map: iceTex, depthWrite: false }));
  sea.rotation.x = -HALF_PI; sea.position.y = -1.2; sea.renderOrder = -12; scene.add(sea);
  flat.mesh(scene, new THREE.MeshLambertMaterial({ map: texture(nc, true), vertexColors: true, depthWrite: false }), -10);
  solid.mesh(scene, new THREE.MeshLambertMaterial({ vertexColors: true }));
  glow.mesh(scene, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  wins.forEach((b, k) => b.mesh(scene, winMats[k]));
  signA.mesh(scene, new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  const flickMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
  signB.mesh(scene, flickMat);
  ads.mesh(scene, new THREE.MeshBasicMaterial({ map: adTex, toneMapped: false }));
  const add = { map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
  pool.mesh(scene, new THREE.MeshBasicMaterial(add), 1);
  function points(set, size, opacity) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(set.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(set.c, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ ...add, size, opacity }));
    m.renderOrder = 2; scene.add(m);
    return m.material;
  }
  points(halo, 6, .6);
  const ornaments = points(big, 2.4, 1);
  const twinkle = fairy.map(f => points(f, .9, 1));

  const tx = center(TOWER[0]), tz = center(TOWER[1]), RINGS = 6, dummy = new THREE.Object3D();
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(18, .4, 5, 44), new THREE.MeshBasicMaterial({ toneMapped: false }), RINGS);
  for (let k = 0; k < RINGS; k++) rings.setColorAt(k, col(NEON[k]));
  rings.frustumCulled = false; scene.add(rings);
  const beamGeo = new THREE.ConeGeometry(16, 170, 14, 1, true); beamGeo.translate(0, -85, 0); beamGeo.rotateX(Math.PI);
  const beams = new THREE.InstancedMesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0x5ad8ff, transparent: true, opacity: .07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), 2);
  beams.frustumCulled = false; beams.renderOrder = 3; scene.add(beams);

  // ---------- sky, light, snowfall ----------
  scene.fog = new THREE.Fog(0x1a2552, 50, 400);
  scene.background = scene.fog.color; // one shared colour, tinted by district in update()
  scene.add(new THREE.HemisphereLight(0x8aa4ff, 0x4a3a70, 2.3));
  const moonLight = new THREE.DirectionalLight(0xb8ccff, 1.8); moonLight.position.set(-120, 200, 90); scene.add(moonLight);
  const sky = new THREE.Group(), time = { value: 0 };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { t: time, hz: { value: scene.fog.color } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform float t; uniform vec3 hz;
      void main(){
        vec3 n = normalize(d); float e = n.y, a = atan(n.x, n.z);
        vec3 c = mix(linearToOutputTexel(vec4(hz, 1.)).rgb, vec3(.02,.03,.11), smoothstep(0., .6, e));
        c += vec3(.16,.06,.15) * exp(-max(e, 0.) * 9.);
        for (int k = 0; k < 2; k++) { // two aurora curtains: sharp lower edge, soft rays going up
          float f = float(k);
          float h = (e - .17 - f * .2 - .06 * sin(a * 3. + f * 2. + t * .1) - .03 * sin(a * 7. - t * .17 + f)) * 5.;
          float b = smoothstep(0., .14, h) * exp(-max(h, 0.) * 2.4) * max(0., .5 + .5 * sin(a * 2. + t * .07 + f * 2.6));
          b *= .7 + .3 * sin(a * 46. + 3. * sin(a * 9. + t * .3) + t * .6);
          c += b * mix(vec3(.05,.75,.5), vec3(.6,.12,.7), clamp(h * .9, 0., 1.)) * .6;
        }
        gl_FragColor = vec4(c, 1.);
      }` }));
  dome.renderOrder = -30; dome.frustumCulled = false; sky.add(dome);
  const sp = [];
  for (let k = 0; k < 500; k++) { const y = R(.06, 1), a = rnd() * 6.283, r = Math.sqrt(1 - y * y); sp.push(Math.sin(a) * r * 290, y * 290, Math.cos(a) * r * 290); }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 2, sizeAttenuation: false, fog: false, depthWrite: false, depthTest: false }));
  stars.renderOrder = -29; stars.frustumCulled = false; sky.add(stars);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(15, 28), new THREE.MeshBasicMaterial({ color: 0xf4f0dc, fog: false, depthWrite: false, depthTest: false, toneMapped: false }));
  moon.position.set(-140, 160, 105).setLength(280); moon.lookAt(0, 0, 0); moon.renderOrder = -28; sky.add(moon);
  scene.add(sky);

  const FLAKES = 900, fp = [], fs = [];
  for (let k = 0; k < FLAKES; k++) { fp.push(rnd() * 60, rnd() * 30, rnd() * 60); fs.push(rnd()); }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  snowGeo.setAttribute('s', new THREE.Float32BufferAttribute(fs, 1));
  const snow = new THREE.Points(snowGeo, new THREE.ShaderMaterial({ // the GPU wraps flakes in a box around the camera
    transparent: true, depthWrite: false, uniforms: { t: time },
    vertexShader: `attribute float s; uniform float t; varying float o;
      void main(){
        vec3 b = vec3(60., 30., 60.), p = position;
        p.y -= t * (1.6 + s * 1.8); p.x += t * .7 + sin(t * .8 + s * 40.) * .7; p.z += cos(t * .6 + s * 70.) * .6;
        p = mod(p - cameraPosition + b * .5, b) + cameraPosition - b * .5;
        vec4 m = viewMatrix * vec4(p, 1.);
        o = smoothstep(.5, 3., -m.z) * step(0., p.y) * .85;
        gl_Position = projectionMatrix * m;
        gl_PointSize = clamp((50. + s * 60.) / max(-m.z, .5), 1.5, 12.);
      }`,
    fragmentShader: 'varying float o; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(.93, .96, 1., o * (1. - smoothstep(.15, .5, r))); }' }));
  snow.frustumCulled = false; snow.renderOrder = 5; scene.add(snow);

  // ---------- wet road reflections and steam ----------
  wet.mesh(scene, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true, uniforms: { t: time },
    vertexShader: `varying vec2 q, w; varying vec3 c;
      void main(){
        vec2 cam = cameraPosition.xz, d = position.xz - cam, o = abs(d);
        float D = length(d) + .01, H = max(cameraPosition.y, .6), k = H / (H + position.y); d /= D;
        // only lights in the same street can be seen, the rest collapse to nothing
        float vis = (1. - smoothstep(18., 27., min(o.x, o.y))) * (1. - smoothstep(70., 190., D)) * smoothstep(2., 8., D);
        float L = min(clamp(D * .16, 1.2, 14.), D * k * .9), W = normal.x * (.5 + D * .012);
        w = cam + d * D * k + (d * uv.y * L + vec2(-d.y, d.x) * uv.x * W) * step(.01, vis);
        q = uv; c = sqrt(color) * vis;
        gl_Position = projectionMatrix * viewMatrix * vec4(w.x, .05, w.y, 1.);
      }`,
    fragmentShader: `varying vec2 q, w; varying vec3 c; uniform float t;
      void main(){
        vec2 r = abs(mod(w + ${(-ROAD0 + PITCH / 2).toFixed(1)}, ${PITCH.toFixed(1)}) - ${(PITCH / 2).toFixed(1)}), e = 1. - q * q;
        float m = (1. - smoothstep(6.1, 6.9, min(r.x, r.y))) * step(max(abs(w.x), abs(w.y)), ${E.toFixed(1)});
        float a = e.x * e.x * e.x * e.y * e.y * (.7 + .3 * sin(w.x * 2.3 + sin(w.y * 1.7 + t)) * sin(w.y * 2.9 - t * .7));
        gl_FragColor = vec4(c * a * m * .6, 1.);
      }` }), 1);
  const steamGeo = new THREE.BufferGeometry();
  steamGeo.setAttribute('position', new THREE.Float32BufferAttribute(steam.p, 3));
  steamGeo.setAttribute('s', new THREE.Float32BufferAttribute(steam.s, 1));
  const steamMesh = new THREE.Points(steamGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: time },
    vertexShader: `attribute float s; uniform float t; varying float o;
      void main(){
        float l = fract(t * .2 + s);
        vec3 p = position + vec3(sin(s * 50. + t * .8) * l * .8 + l * l * 1.6, l * 4.6, cos(s * 33. + t * .6) * l * .8);
        vec4 m = viewMatrix * vec4(p, 1.);
        o = smoothstep(0., .15, l) * (1. - l) * .26 * smoothstep(1., 5., -m.z) * (1. - smoothstep(60., 110., -m.z));
        gl_Position = projectionMatrix * m;
        gl_PointSize = o > .002 ? min((1. + l * 3.) * 420. / max(-m.z, 1.), 130.) : 0.;
      }`,
    fragmentShader: 'varying float o; void main(){ gl_FragColor = vec4(.72, .78, .95, o * (1. - smoothstep(.05, .5, length(gl_PointCoord - .5)))); }' }));
  steamMesh.frustumCulled = false; steamMesh.renderOrder = 4; scene.add(steamMesh);

  // ---------- minimap ----------
  const mapCanvas = canvas(512, 512), mg = mapCanvas.getContext('2d'), S = 512 / (2 * HALF);
  const mr = (x0, z0, x1, z1, c) => { mg.fillStyle = c; mg.fillRect((x0 + HALF) * S, (z0 + HALF) * S, (x1 - x0) * S, (z1 - z0) * S); };
  mr(-HALF, -HALF, HALF, HALF, '#0d2a52'); mr(-LIM, -LIM, LIM, LIM, '#5f6fa0'); mr(-E, -E, E, E, '#c8d4f4');
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = center(i), z = center(j);
    mr(x - PAD, z - PAD, x + PAD, z + PAD, is(PARK, i, j) ? '#2f7a62' : is(MARKET, i, j) ? '#8a5a3c' : '#3b4674');
  }
  for (const b of boxes) mr(b.x0, b.z0, b.x1, b.z1, '#232b50');
  mg.fillStyle = '#7fd0f0'; mg.beginPath(); mg.ellipse((center(PARK[0]) + HALF) * S, (center(PARK[1]) + HALF) * S, 16.5 * S, 13.5 * S, 0, 0, 7); mg.fill();
  mr(tx - 11, tz - 11, tx + 11, tz + 11, '#19f0e0');

  function update(dt) {
    const t = time.value += dt;
    if (G.camera) sky.position.copy(G.camera.position);
    const at = G.player?.pos;
    if (at) scene.fog.color.lerp(col(LOOK[district(at.x, at.z)].fog), Math.min(1, dt * .7));
    const slot = t / 7, step = Math.floor(slot), f = Math.max(0, (slot - step - .9) * 10); // boards hold, then roll to the next ad
    adTex.offset.y = (step % ADS.length + f * f * (3 - 2 * f)) / ADS.length;
    ornaments.opacity = .75 + .25 * Math.sin(t * 2.2);
    iceTex.offset.x = t * .0015; iceTex.offset.y = Math.sin(t * .1) * .01;
    twinkle[0].opacity = .6 + .4 * Math.sin(t * 3); twinkle[1].opacity = .6 - .4 * Math.sin(t * 3);
    flickMat.color.setScalar(Math.sin(t * 23) * Math.sin(t * 7.3) * Math.sin(t * 1.7) > .35 ? .25 : 1);
    for (let k = 0; k < RINGS; k++) {
      const y = (t * 7 + k * 14) % 84, s = 1 + .06 * Math.sin(t * 3 + k);
      dummy.position.set(tx, 12 + y, tz); dummy.rotation.set(HALF_PI, 0, 0);
      dummy.scale.setScalar(s * Math.min(1, (84 - y) / 6)); dummy.updateMatrix(); rings.setMatrixAt(k, dummy.matrix);
    }
    dummy.scale.setScalar(1);
    for (let k = 0; k < 2; k++) {
      dummy.position.set(tx, 114, tz); dummy.rotation.set(.75, t * .25 + k * Math.PI, 0, 'YXZ');
      dummy.updateMatrix(); beams.setMatrixAt(k, dummy.matrix);
    }
    rings.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  }
  update(0);

  return { half: HALF, blocked, collide, lineBlocked, nodes, nearestNode, roadPoint, sidewalkPoint, district, mapCanvas, update };
}
