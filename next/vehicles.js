// SLOP CITY vehicles: traffic, player driving, MODERATOR patrol cars.
// Every kind is one lofted body plus one glass shell, drawn instanced; far cars use a simple shell.
// Paint, lamps, dents, dirt and burns are per-instance attributes read by one patched physical material.
import * as THREE from 'three';
import { toCreasedNormals } from './BufferGeometryUtils.js';

const LANE = 3.5, FAR = 150, MAXCARS = 480, NEARMAX = 20;
const RUSH = [80, 125, 170]; // AI cars in RUSH HOUR (G.crowd 5): busy, but the junctions still flow
const TRAFFIC = [30, 50, 70], DETAIL = [16, 26, 34]; // by G.quality: AI cars, full model distance
const WINTER = { truck: 0.45, plough: 0.85 }; // share of the grip loss in snow that heavy cars do not feel
const WARM = 0xffe6bd, RED = 0xff1a14, AMB = 0xffa040, VIO = 0x8a4dff;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };

// ---------- surface types: c colour, p takes the paint colour, r roughness, m metalness, e lamp code ----------
// lamp codes: 1 head, 2 tail, 3 amber beacon, 4 violet bar, 5 white bar, 6 always lit, 9 only shown with a driver
const mt = (c, r, m = 0, p = 0, e = 0) => ({ c: new THREE.Color(c), r, m, p, e });
const PT = mt(0xffffff, 0.4, 0.3, 1), BLACK = mt(0x0b0c0d, 0.75), RUB = mt(0x111213, 0.92), TRIM = mt(0x17191b, 0.5), GLOSS = mt(0x07090b, 0.08),
  CHR = mt(0xb9bdc2, 0.22, 1), STEEL = mt(0x6d7276, 0.5, 0.8), ALLOY = mt(0x9da2a8, 0.35, 0.9), SEAT = mt(0x1c1d20, 0.9), HIVIS = mt(0xc65a12, 0.7),
  HEAD = mt(0xdfe6ea, 0.2, 0, 0, 1), TAIL = mt(0x5a0806, 0.25, 0, 0, 2), BEACON = mt(0xb05a08, 0.3, 0, 0, 3), VBAR = mt(0x3d1c86, 0.25, 0, 0, 4), WBAR = mt(0xb8bcc4, 0.25, 0, 0, 5),
  LIT = mt(0xffd9a0, 0.6, 0, 0, 6), VBAND = mt(0x4a2394, 0.4), SKIN = mt(0x8a6450, 0.8, 0, 0, 9), COAT = mt(0x23262c, 0.9, 0, 0, 9), WOOD = mt(0x6b4a30, 0.8), GLASS = { glass: true };

// smooth table lookup, rows are [z, a, b, ...] sorted by z
function at(T, z) {
  const n = T.length; if (z <= T[0][0]) return T[0]; if (z >= T[n - 1][0]) return T[n - 1];
  let i = 0; while (T[i + 1][0] < z) i++;
  const A = T[i], B = T[i + 1], P = T[i - 1], N = T[i + 2], h = B[0] - A[0], u = (z - A[0]) / h, out = [z];
  for (let k = 1; k < A.length; k++) {
    const d = (B[k] - A[k]) / h, p = P ? (A[k] - P[k]) / (A[0] - P[0]) : d, q = N ? (N[k] - B[k]) / (N[0] - B[0]) : d;
    const t0 = p * d > 0 ? 2 * p * d / (p + d) : 0, t1 = q * d > 0 ? 2 * q * d / (q + d) : 0;
    out.push(A[k] + (B[k] - A[k]) * (3 - 2 * u) * u * u + h * (t0 * u * (1 - u) * (1 - u) - t1 * u * u * (1 - u)));
  }
  return out;
}

class Builder {
  constructor(far) { this.far = far; this.p = []; this.c = []; this.a = []; this.g = []; }
  tri(a, b, c, m) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) < 1e-7) return;
    if (m.glass) { if (!this.far) { this.g.push(...a, ...b, ...c); return; } m = GLOSS; }
    this.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.c.push(m.c.r, m.c.g, m.c.b); this.a.push(m.p, m.r, m.m, m.e); }
  }
  quad(a, b, c, d, m) { this.tri(a, b, c, m); this.tri(a, c, d, m); }
  sym(a, b, c, d, m) { const f = v => [-v[0], v[1], v[2]]; this.quad(a, b, c, d, m); this.quad(f(a), f(d), f(c), f(b), m); }
  // box, y = bottom; ti side inset, f front inset, b back inset at the top
  box(x, y, z, w, h, l, m, o = {}) {
    const X = w / 2, Z = l / 2, ti = o.ti || 0, f = o.f || 0, b = o.b || 0, T = y + h;
    const b0 = [x - X, y, z - Z], b1 = [x + X, y, z - Z], b2 = [x + X, y, z + Z], b3 = [x - X, y, z + Z];
    const t0 = [x - X + ti, T, z - Z + b], t1 = [x + X - ti, T, z - Z + b], t2 = [x + X - ti, T, z + Z - f], t3 = [x - X + ti, T, z + Z - f];
    this.quad(t0, t3, t2, t1, m); this.quad(b0, b1, b2, b3, m); this.quad(b3, b2, t2, t3, m);
    this.quad(b1, b0, t0, t1, m); this.quad(b2, b1, t1, t2, m); this.quad(b0, b3, t3, t0, m);
    return this;
  }
  ball(x, y, z, rx, ry, rz, m) {
    const P = (i, j) => { const f = (i / 5 - 0.5) * Math.PI, l = j / 8 * Math.PI * 2; return [x + rx * Math.cos(f) * Math.sin(l), y + ry * Math.sin(f), z + rz * Math.cos(f) * Math.cos(l)]; };
    for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) this.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), m);
    return this;
  }
  // framed recess facing dir (0 front, 1 +x, 2 back, 3 -x): u across, n outwards, d depth, sk pulls the outer edge back
  recess(dir, u, y, n, w, h, d, frame, panel, sk = 0) {
    const C = [1, 0, -1, 0][dir], Sn = [0, 1, 0, -1][dir], U = w / 2, H = h / 2, sg = Math.sign(sk) || 1, e = Math.min(0.025, w * 0.1, h * 0.2);
    const pt = (a, b, back) => { const Z = n - back - Math.abs(sk) * (sg * a / U + 1) / 2, X = u + a; return [X * C + Z * Sn, y + b, -X * Sn + Z * C]; };
    const ring = (i, back) => [pt(-U + i, -H + i, back), pt(U - i, -H + i, back), pt(U - i, H - i, back), pt(-U + i, H - i, back)];
    if (this.far) { const f = ring(0, 0); this.quad(f[0], f[1], f[2], f[3], panel); return this; }
    const o = ring(0, 0), b = ring(0, d + 0.12), i = ring(e, 0.004), k = ring(e * 1.6, d);
    for (let q = 0; q < 4; q++) { const r = (q + 1) % 4; this.quad(b[q], b[r], o[r], o[q], frame); this.quad(o[q], o[r], i[r], i[q], frame); this.quad(i[q], i[r], k[r], k[q], CHR); }
    this.quad(k[0], k[1], k[2], k[3], panel);
    return this;
  }
  // half cross-section from the floor centre over the flank to the top centre
  section(o, z, noArch) {
    const [, w, yT, yS, yB] = at(o.st, z); let yA = yB, lip = 0;
    if (!this.far && !noArch) for (const q of o.wz) { const d = Math.abs(z - q); if (d <= o.R) { yA = Math.max(yB, Math.min(o.wy + Math.sqrt(o.R * o.R - d * d), yS - 0.07)); lip = 0.014; } }
    const s = yS - yA, t = yT - yS;
    return [[0, yB, z], [w * 0.66, yB, z], [w * 0.66, yA, z], [w * 0.955 + lip, yA, z], [w * 0.985 + lip, yA + s * 0.24, z], [w, yA + s * 0.55, z], [w * 0.988, yA + s * 0.86, z],
      [w * 0.955, yS, z], [w * 0.86, yS + t * 0.55, z], [w * 0.5, yS + t * 0.92, z], [0, yT, z]];
  }
  zs(a, b, n, extra) {
    const s = extra.filter(z => z >= a && z <= b);
    for (let i = 0; i <= n; i++) { const z = a + (b - a) * i / n; if (i === 0 || i === n || !s.some(q => Math.abs(q - z) < 0.04)) s.push(z); }
    return s.sort((x, y) => x - y).filter((z, i, r) => !i || z - r[i - 1] > 0.002);
  }
  hull(o) {
    const st = o.st, z0 = st[0][0], z1 = st[st.length - 1][0], ex = [...o.inside];
    if (!this.far) for (const q of o.wz) for (const k of [-1, -0.94, -0.75, -0.42, 0, 0.42, 0.75, 0.94, 1]) { ex.push(q + k * o.R * 0.999); if (Math.abs(k) === 1) ex.push(q + k * (o.R + 0.005)); }
    const Z = this.zs(z0, z1, this.far ? 6 : 24, ex), S = Z.map(z => this.section(o, z));
    for (let i = 0; i + 1 < S.length; i++) {
      const zm = (Z[i] + Z[i + 1]) / 2, deck = zm > o.inside[0] && zm < o.inside[1];
      for (let j = this.far ? 3 : 0; j < 10; j++) this.sym(S[i][j], S[i][j + 1], S[i + 1][j + 1], S[i + 1][j], j < 3 ? BLACK : j === 3 ? TRIM : j > 7 && deck ? BLACK : j === 5 && o.band ? VBAND : PT);
    }
    const A = S[0], B = S[S.length - 1], mid = v => [0, v[1], v[2]];
    for (let j = 1; j < 10; j++) { const m = j < 5 ? TRIM : PT; this.sym(B[j], B[j + 1], mid(B[j + 1]), mid(B[j]), m); this.sym(mid(A[j]), mid(A[j + 1]), A[j + 1], A[j], m); }
    // shut lines: thin dark strips just proud of the skin
    if (!this.far) for (const z of o.shut || []) {
      const a = this.section(o, z - 0.006), b = this.section(o, z + 0.006), off = v => [v[0] + 0.004, v[1], v[2]];
      for (let j = 3; j < 7; j++) this.sym(off(a[j]), off(a[j + 1]), off(b[j + 1]), off(b[j]), BLACK);
    }
    if (!this.far) for (const z of o.lids || []) {
      const a = this.section(o, z - 0.006), b = this.section(o, z + 0.006), up = v => [v[0], v[1] + 0.004, v[2]];
      for (let j = 7; j < 10; j++) this.sym(up(a[j]), up(a[j + 1]), up(b[j + 1]), up(b[j]), BLACK);
    }
    for (const z of o.handles || []) if (!this.far) { const s = this.section(o, z, true); for (const e of [-1, 1]) this.box(e * (s[6][0] + 0.012), s[6][1] - 0.02, z, 0.035, 0.03, 0.17, TRIM); }
    return this;
  }
  // greenhouse: roof line table, tumblehome, glass ranges
  cabin(o) {
    const T = o.roof, z0 = T[0][0], z1 = T[T.length - 1][0], cr = o.crown ?? 0.05;
    const Z = this.zs(z0, z1, this.far ? 5 : 12, [...T.map(r => r[0]), o.front, o.rear, ...o.side.flat()]);
    const S = Z.map(z => {
      const yr = at(T, z)[1], b = at(o.st, z), y = b[3] - 0.012, h = Math.max(0.002, yr - y), w = Math.min(o.wB, b[1] * 0.94), x = q => w - o.tum * h * q, k = cr * Math.min(1, h / 0.3), t = x(1) - Math.min(0.03, h * 0.1);
      return [[w, y, z], [x(0.07), y + h * 0.07, z], [x(0.5) + h * 0.02, y + h * 0.5, z], [x(0.86) + h * 0.01, y + h * 0.86, z], [t, y + h * 0.965, z], [t * 0.87, yr + k * 0.4, z], [t * 0.45, yr + k * 0.85, z], [0, yr + k, z]];
    });
    for (let i = 0; i + 1 < S.length; i++) {
      const zm = (Z[i] + Z[i + 1]) / 2, side = o.side.some(r => zm > r[0] && zm < r[1]), pane = zm > o.front || zm < o.rear;
      for (let j = 0; j < 7; j++) this.sym(S[i][j], S[i][j + 1], S[i + 1][j + 1], S[i + 1][j], j === 0 ? TRIM : j < 3 ? (side ? GLASS : PT) : j < 5 ? PT : pane ? GLASS : PT);
    }
    return this;
  }
  // seats, wheel and a driver, sitting on the left; y = seat cushion height
  inside(y, z, x = 0.36, driver = true) {
    this.seat = [x, y, z];
    if (this.far) return this;
    for (const e of [-1, 1]) this.box(e * x, y, z - 0.28, 0.46, 0.56, 0.14, SEAT, { ti: 0.05, b: -0.1, f: 0.12 }).box(e * x, y + 0.58, z - 0.38, 0.24, 0.15, 0.08, SEAT, { ti: 0.03 });
    this.box(0, y + 0.14, z + 0.6, x * 3.2, 0.14, 0.3, BLACK, { b: 0.1 });
    if (driver) this.box(x, y + 0.02, z - 0.12, 0.42, 0.48, 0.24, COAT, { ti: 0.08, f: 0.04, b: 0.04 }).ball(x, y + 0.63, z - 0.1, 0.095, 0.13, 0.115, SKIN).ball(x, y + 0.69, z - 0.12, 0.11, 0.09, 0.125, COAT)
      .box(x + 0.17, y + 0.2, z + 0.12, 0.08, 0.08, 0.46, COAT).box(x - 0.17, y + 0.2, z + 0.12, 0.08, 0.08, 0.46, COAT);
    return this;
  }
  mirrors(x, y, z, s = 1) { this.mir = [x + 0.12 * s, y + 0.05 * s, z, s]; if (!this.far) for (const e of [-1, 1]) this.box(e * (x + 0.02), y - 0.01, z, 0.12, 0.03, 0.05, TRIM).ball(e * (x + 0.12 * s), y + 0.05 * s, z, 0.1 * s, 0.07 * s, 0.06, PT).recess(2, -e * (x + 0.12 * s), y + 0.05 * s, 0.056 - z, 0.13 * s, 0.09 * s, 0.004, TRIM, GLOSS); return this; }
  lamps(H, T) { // [u, y, n, w, h, skew]
    for (const e of [-1, 1]) {
      this.recess(0, e * H[0], H[1], H[2], H[3], H[4], 0.05, TRIM, HEAD, e * H[5]);
      this.recess(2, e * T[0], T[1], T[2], T[3], T[4], 0.03, TRIM, TAIL, e * T[5]);
    }
    return this;
  }
  grille(y, n, w, h, bars) { this.recess(0, 0, y, n, w, h, 0.05, TRIM, BLACK); if (!this.far) for (let i = 1; i <= bars; i++) this.box(0, y - h / 2 + h * i / (bars + 1) - 0.006, n - 0.03, w * 0.95, 0.012, 0.03, STEEL); return this; }
  discs(s) { for (const [x, z] of s.wheels) { const X = Math.sign(x) * (s.hw * 0.99), P = i => [X, s.r + s.r * Math.cos(i * 0.7854), z + s.r * Math.sin(i * 0.7854) * Math.sign(x)]; for (let i = 0; i < 8; i++) this.tri([X, s.r, z], P(i), P(i + 1), RUB); } return this; }
  wheel() { // axis x, radius 1, outer face at +x
    const N = 16, L = [[-0.32, 0.6], [-0.35, 0.8], [-0.3, 0.95], [-0.2, 1], [0.2, 1], [0.3, 0.95], [0.35, 0.8], [0.32, 0.66], [0.33, 0.63], [0.28, 0.59], [0.08, 0.55]];
    const P = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r], W = Math.PI * 2 / N;
    for (let i = 0; i < N; i++) {
      for (let k = 0; k + 1 < L.length; k++) this.quad(P(...L[k], i * W), P(...L[k], (i + 1) * W), P(...L[k + 1], (i + 1) * W), P(...L[k + 1], i * W), k < 7 ? RUB : ALLOY);
      this.tri([0.08, 0, 0], P(0.08, 0.55, i * W), P(0.08, 0.55, (i + 1) * W), i % 8 < 5 ? STEEL : BLACK);
    }
    for (let i = 0; i < 5; i++) for (const s of [-0.16, 0.16]) {
      const t = i * Math.PI * 0.4 + s, A = P(0.27, 0.1, t - 0.35), B = P(0.25, 0.6, t - 0.075), C = P(0.25, 0.6, t + 0.075), D = P(0.27, 0.1, t + 0.35), lo = v => [0.1, v[1], v[2]];
      this.quad(A, B, C, D, ALLOY); this.quad(D, C, lo(C), lo(D), ALLOY); this.quad(B, A, lo(A), lo(B), ALLOY);
    }
    return this.ball(0.26, 0, 0, 0.05, 0.13, 0.13, TRIM);
  }
  done() {
    const mk = (p, full) => {
      if (!p.length) return null;
      let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      if (full) { g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.a, 4)); }
      return toCreasedNormals(g, 0.62);
    };
    return { body: mk(this.p, true), glass: mk(this.g, false) };
  }
}

const four = (x, f, b) => [[x, f], [-x, f], [x, b], [-x, b]];
// st rows: z, half width, top, shoulder, floor. mu = tyre grip in m/s2, turn = yaw rate, mass and tough drive crashes
const KINDS = {
  compact: { name: 'Nibble 4-bit', hw: 0.88, hl: 2.0, max: 29, acc: 9.5, turn: 2.4, mu: 16, mass: 1.1, tough: 0.9, hp: 80, r: 0.32, wheels: four(0.76, 1.24, -1.24), beam: 0.66, tail: 0.82, lx: 0.62, plate: [0.46, -2.05],
    st: [[-2.0, 0.72, 0.84, 0.79, 0.34], [-1.9, 0.82, 0.94, 0.88, 0.24], [-1.4, 0.88, 0.97, 0.92, 0.2], [-0.3, 0.88, 0.95, 0.91, 0.19], [0.7, 0.88, 0.96, 0.9, 0.19], [1.3, 0.87, 0.92, 0.84, 0.2], [1.8, 0.8, 0.8, 0.72, 0.22], [1.98, 0.66, 0.66, 0.6, 0.3]],
    roof: [[-1.92, 0.9], [-1.62, 1.36], [-1.3, 1.47], [-0.4, 1.5], [0.15, 1.43], [0.98, 0.92]], front: 0.13, rear: -1.42, side: [[-1.2, -0.43], [-0.35, 0.72]], tum: 0.27, wB: 0.8, inside: [-1.7, 0.86], shut: [-1.05, -0.38, 0.78], lids: [1.0], handles: [-0.85, -0.12],
    build: b => b.inside(0.62, -0.05).lamps([0.6, 0.66, 1.98, 0.36, 0.15, 0.2], [0.66, 0.83, 2.03, 0.22, 0.28, 0.1]).grille(0.42, 2.0, 0.95, 0.16, 3).mirrors(0.84, 0.98, 0.62).box(0, 1.47, -1.5, 1.0, 0.03, 0.3, PT, { b: 0.08 }).box(0, 0.27, -1.97, 1.35, 0.16, 0.14, TRIM) },
  van: { name: 'Memory Leak LWB', hw: 0.98, hl: 2.6, max: 26, acc: 7.5, turn: 2, mu: 13.5, mass: 1.9, tough: 1.3, hp: 120, r: 0.36, wheels: four(0.85, 1.62, -1.5), beam: 0.74, tail: 1.1, lx: 0.68, plate: [0.52, -2.6],
    st: [[-2.55, 0.93, 1.1, 1.04, 0.36], [-2.45, 0.97, 1.12, 1.06, 0.3], [1.0, 0.98, 1.12, 1.06, 0.28], [1.7, 0.97, 1.1, 1.02, 0.28], [2.2, 0.93, 0.98, 0.9, 0.28], [2.45, 0.85, 0.82, 0.75, 0.3], [2.56, 0.74, 0.7, 0.64, 0.34]],
    roof: [[-2.54, 1.05], [-2.49, 1.95], [-2.3, 2.1], [0.6, 2.12], [1.0, 2.02], [1.95, 1.04]], front: 0.98, rear: -9, side: [[0.35, 1.55]], tum: 0.1, wB: 0.94, inside: [0.1, 1.9], shut: [-2.3, -0.75, 0.28, 1.45], lids: [2.0], handles: [-0.6, 0.45],
    build: b => b.inside(0.95, 0.75, 0.42).lamps([0.68, 0.76, 2.54, 0.34, 0.22, 0.2], [0.84, 1.15, 2.6, 0.12, 0.5, 0.02]).grille(0.5, 2.62, 1.0, 0.2, 3).mirrors(0.95, 1.2, 1.4, 1.35).box(0, 0.3, -2.54, 1.8, 0.16, 0.14, TRIM).box(0, 1.05, -2.56, 0.014, 0.95, 0.02, BLACK)
      .box(0.93, 1.42, -0.95, 0.03, 0.03, 2.6, TRIM).box(-0.93, 1.42, -0.95, 0.03, 0.03, 2.6, TRIM) },
  sports: { name: 'Segfault GT', hw: 0.94, hl: 2.2, max: 42, acc: 15, turn: 2.5, mu: 19.5, mass: 1.3, tough: 0.8, hp: 90, r: 0.34, wheels: four(0.81, 1.36, -1.3), beam: 0.55, tail: 0.68, lx: 0.66, plate: [0.42, -2.23],
    st: [[-2.2, 0.76, 0.8, 0.76, 0.34], [-2.05, 0.9, 0.87, 0.81, 0.22], [-1.4, 0.94, 0.89, 0.84, 0.16], [-0.3, 0.91, 0.82, 0.77, 0.15], [0.6, 0.91, 0.82, 0.77, 0.15], [1.36, 0.94, 0.82, 0.79, 0.15], [1.95, 0.84, 0.62, 0.58, 0.17], [2.18, 0.62, 0.48, 0.45, 0.2]],
    roof: [[-1.8, 0.85], [-1.1, 1.12], [-0.45, 1.24], [0, 1.23], [0.35, 1.11], [1.02, 0.79]], front: 0.06, rear: -0.62, side: [[-0.85, 0.6]], tum: 0.36, wB: 0.8, inside: [-1.2, 0.86], shut: [-0.62, 0.72], lids: [1.02, -1.75], handles: [-0.42],
    build: b => b.inside(0.38, -0.1, 0.34).lamps([0.62, 0.57, 2.1, 0.36, 0.09, 0.24], [0.6, 0.7, 2.22, 0.5, 0.07, 0.1]).grille(0.3, 2.2, 1.1, 0.14, 2).mirrors(0.86, 0.84, 0.52, 0.9).box(0, 0.88, -2.08, 1.5, 0.035, 0.22, PT, { f: 0.06 }).box(0, 0.2, -2.12, 1.4, 0.16, 0.18, BLACK).box(0, 0.16, 2.12, 1.3, 0.03, 0.2, TRIM)
      .recess(2, 0.45, 0.28, 2.24, 0.16, 0.08, 0.05, CHR, BLACK).recess(2, -0.45, 0.28, 2.24, 0.16, 0.08, 0.05, CHR, BLACK) },
  truck: { name: 'Stack Overflow Snacks', hw: 1.12, hl: 3.12, max: 22, acc: 6.5, turn: 1.75, mu: 11.5, mass: 3.2, tough: 1.6, hp: 150, r: 0.42, wheels: four(0.95, 2.1, -1.9), beam: 0.78, tail: 0.8, lx: 0.78, plate: [0.62, -3.15],
    st: [[-3.1, 1.06, 1.12, 1.06, 0.5], [-3.0, 1.11, 1.14, 1.08, 0.45], [2.3, 1.12, 1.14, 1.08, 0.42], [2.75, 1.08, 1.1, 1.03, 0.42], [3.0, 0.98, 0.95, 0.88, 0.42], [3.09, 0.86, 0.86, 0.8, 0.46]],
    roof: [[-3.08, 1.08], [-3.04, 2.45], [-2.9, 2.6], [1.9, 2.62], [2.2, 2.5], [2.88, 1.06]], front: 2.16, rear: -9, side: [[1.5, 2.6]], tum: 0.04, wB: 1.09, inside: [1.0, 2.84], shut: [1.42, 2.55], handles: [1.55],
    build: b => { b.inside(1.05, 1.85, 0.46).lamps([0.78, 0.78, 3.12, 0.28, 0.24, 0.12], [0.92, 0.85, 3.14, 0.14, 0.3, 0.02]).grille(0.64, 3.13, 1.0, 0.26, 4).mirrors(1.08, 1.4, 2.4, 1.5).box(0, 0.4, -3.1, 2.0, 0.16, 0.14, TRIM)
      .recess(3, -0.8, 1.78, 1.13, 2.7, 0.86, 0.16, STEEL, LIT).box(-1.27, 1.26, -0.8, 0.36, 0.05, 2.8, WOOD).box(-1.4, 2.26, -0.8, 0.72, 0.05, 2.8, HIVIS, { ti: 0 }); // serving hatch, counter, awning
      if (!b.far) { for (let i = 0; i < 5; i++) b.box(-1.16, 1.32, -1.8 + i * 0.5, 0.08, 0.18 + (i % 3) * 0.05, 0.09, i % 2 ? STEEL : WOOD); b.box(0.3, 2.64, -1.6, 0.6, 0.22, 0.6, STEEL, { ti: 0.05 }).box(-0.4, 2.64, -2.3, 0.18, 0.42, 0.18, STEEL).box(-0.4, 3.04, -2.3, 0.3, 0.05, 0.3, STEEL); } return b; } },
  plough: { name: 'Garbage Collector', hw: 1.3, hl: 3.55, max: 20, acc: 7, turn: 1.7, mu: 13, mass: 7, tough: 3, hp: 260, r: 0.54, wheels: [...four(1.0, 1.7, -1.2), [1.0, -2.45], [-1.0, -2.45]], beam: 1.35, tail: 0.95, lx: 0.8, plate: [0.78, -3.56],
    st: [[0.7, 1.12, 1.62, 1.56, 0.75], [2.2, 1.13, 1.62, 1.55, 0.7], [2.55, 1.06, 1.5, 1.42, 0.7], [2.65, 0.95, 1.36, 1.28, 0.72]], arch: 0.63,
    roof: [[0.72, 1.56], [0.76, 2.6], [1.0, 2.75], [1.9, 2.75], [2.15, 2.62], [2.46, 1.52]], front: 2.12, rear: -9, side: [[1.1, 2.3]], tum: 0.07, wB: 1.07, inside: [0.8, 2.42], shut: [1.0, 2.3], handles: [1.15],
    build: b => { b.inside(1.45, 1.55, 0.48).box(0, 0.62, -1.35, 0.95, 0.26, 4.3, BLACK).box(0, 1.0, -1.45, 1.6, 1.3, 3.9, PT, { ti: -0.42, b: -0.12, f: -0.12 }).box(0, 2.24, -1.45, 2.1, 0.22, 3.7, mt(0x9a9285, 0.95), { ti: 0.5, f: 0.5, b: 0.5 })
      .lamps([0.8, 1.36, 2.68, 0.26, 0.2, 0.06], [0.7, 0.96, 3.52, 0.26, 0.14, 0.02]).grille(1.02, 2.68, 1.2, 0.4, 5).mirrors(1.1, 1.85, 2.2, 1.7).box(0, 0.8, -3.42, 1.9, 0.3, 0.12, STEEL).box(0, 0.45, 2.8, 0.7, 0.3, 0.8, STEEL)
      .box(0.7, 2.79, 1.2, 0.24, 0.15, 0.24, BEACON, { ti: 0.03 }).box(-0.7, 2.79, 1.2, 0.24, 0.15, 0.24, BEACON, { ti: 0.03 });
      if (!b.far) for (const e of [-1, 1]) for (const z of [-1.2, -2.45]) b.box(e * 1.0, 1.12, z, 0.5, 0.04, 1.15, BLACK);
      const n = b.far ? 2 : 7, Y = i => 0.1 + 1.15 * i / n, Zb = i => 3.2 + 0.32 * (2 * i / n - 1) ** 2;
      for (let i = 0; i < n; i++) { const m = i ? HIVIS : STEEL, f = 0.04, q = (x, k, d) => [x, Y(k), Zb(k) - d]; b.quad(q(-1.3, i, 0), q(1.3, i, 0), q(1.3, i + 1, 0), q(-1.3, i + 1, 0), m); b.quad(q(1.3, i, f), q(-1.3, i, f), q(-1.3, i + 1, f), q(1.3, i + 1, f), STEEL); }
      return b; } },
  mod: { name: 'MODERATOR Patrol', hw: 0.92, hl: 2.35, max: 34, acc: 13, turn: 2.5, mu: 19, mass: 1.7, tough: 1.4, hp: 130, r: 0.34, wheels: four(0.8, 1.42, -1.4), beam: 0.68, tail: 0.84, lx: 0.66, plate: [0.5, -2.39], band: true,
    st: [[-2.35, 0.76, 0.87, 0.82, 0.36], [-2.2, 0.88, 0.96, 0.91, 0.24], [-1.4, 0.92, 0.99, 0.93, 0.2], [0, 0.92, 0.96, 0.91, 0.19], [0.8, 0.92, 0.96, 0.9, 0.19], [1.5, 0.91, 0.92, 0.85, 0.2], [2.1, 0.84, 0.8, 0.73, 0.22], [2.33, 0.7, 0.66, 0.6, 0.3]],
    roof: [[-1.8, 0.92], [-1.05, 1.38], [-0.4, 1.47], [0.1, 1.45], [1.05, 0.92]], front: 0.09, rear: -0.98, side: [[-1.15, -0.43], [-0.35, 0.8]], tum: 0.27, wB: 0.83, inside: [-1.45, 0.94], shut: [-1.12, -0.39, 0.86], lids: [1.1, -1.78], handles: [-0.92, -0.18],
    build: b => b.inside(0.62, -0.05).lamps([0.62, 0.68, 2.32, 0.38, 0.13, 0.2], [0.64, 0.85, 2.38, 0.36, 0.13, 0.12]).grille(0.46, 2.36, 1.0, 0.2, 3).mirrors(0.87, 0.98, 0.7).box(0, 0.26, -2.32, 1.45, 0.16, 0.14, TRIM).box(0, 0.32, 2.38, 0.9, 0.3, 0.05, TRIM)
      .box(0, 1.51, -0.3, 1.16, 0.03, 0.2, BLACK).box(0.34, 1.54, -0.3, 0.46, 0.1, 0.26, VBAR, { f: 0.05, b: 0.05, ti: 0.02 }).box(-0.34, 1.54, -0.3, 0.46, 0.1, 0.26, WBAR, { f: 0.05, b: 0.05, ti: 0.02 }).box(0, 1.54, -0.3, 0.2, 0.09, 0.24, BLACK) },
};
const CAR = [0xd9dbdc, 0x9ea3a7, 0x4a4e52, 0x16181a, 0x1c2c48, 0x5a1214, 0x24382c, 0x8c8371, 0x4c5c6c], WORK = [0xd6d7d4, 0xc9c6bb, 0x7f868b, 0x26364a];
const PAINT = { compact: CAR, sports: [0x16181a, 0x9ea3a7, 0x5a1214, 0x1c2c48, 0x7a4a14, 0xd9dbdc], van: WORK, truck: [0xc9c0a6, 0x2f4a4a, 0x5c1e18], plough: [0xb5570d], mod: [0x15181d] };
const MIX = ['compact', 'compact', 'compact', 'compact', 'van', 'van', 'sports', 'compact', 'truck', 'sports', 'van', 'plough'];
// text panels on bodies: atlas row, x, y, z, turn, w, h, brightness
const SIGNS = {
  truck: [[0, 1.14, 1.9, -0.8, 1, 3.4, 0.43, 0.8], [0, 0, 2.79, 1.98, 0, 1.9, 0.24, 1.5], [3, -1.15, 2.42, -0.8, -1, 2.4, 0.3, 1.2]],
  van: [[1, 0.955, 1.62, -0.95, 1, 2.5, 0.31, 0.45], [1, -0.955, 1.62, -0.95, -1, 2.5, 0.31, 0.45]],
  mod: [[2, 0.935, 0.5, 0.2, 1, 1.1, 0.14, 0.6], [2, -0.935, 0.5, 0.2, -1, 1.1, 0.14, 0.6]], plough: [[4, 1.12, 1.75, -1.45, 1, 2.6, 0.32, 0.45], [4, -1.12, 1.75, -1.45, -1, 2.6, 0.32, 0.45]],
};
const PLATES = ['SL0P 404', 'NUL 000', 'OOM 137', 'BUG 1ST', 'RM RF 1', 'SEG 11', 'TMP 777', 'NAN 0.1', 'EOF 26', 'LAG 999', 'BIT 8', 'SUDO 1', 'PING 64', 'FORK 2', 'CRON 5', 'DEV 0'];

// ---------- shaders ----------
const VERT_HEAD = `
attribute vec4 iPaint; attribute vec4 iState; attribute vec4 iDentA; attribute vec4 iDentB;
varying vec3 vLoc; varying vec4 vCar;
vec3 dentAt(vec4 d, vec3 p, float n) { float k = smoothstep(0.95, 0.0, distance(p, d.xyz)) * d.w; return -normalize(vec3(d.x * 1.8, 0.35, d.z) + 1e-4) * k * (0.55 + 0.75 * n); }
`;
const VERT_DENT = `
float crumple = fract(sin(dot(floor(position * 7.0 + 0.01), vec3(12.99, 78.23, 37.72))) * 4375.85);
vec3 dent = iDentA.w + iDentB.w > 0.001 ? dentAt(iDentA, position, crumple) + dentAt(iDentB, position, crumple) : vec3(0.0);
objectNormal = normalize(objectNormal + (vec3(crumple, fract(crumple * 7.3), fract(crumple * 13.7)) - 0.5) * min(1.2, length(dent) * 7.0));
`;
const carShader = body => s => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT_HEAD + (body ? 'attribute vec4 aMat; varying vec4 vMat; varying vec3 vEmi;' : ''))
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + VERT_DENT)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += dent; vLoc = position; vCar = vec4(normal.y, iPaint.w, iState.z, 0.0);` + (body ? `
      vMat = aMat; vColor.rgb *= mix(vec3(1.0), iPaint.rgb, aMat.x); vEmi = vec3(0.0);
      float code = aMat.w, lit = step(0.5, iState.w), bit = position.z > 0.0 ? (position.x > 0.0 ? 1.0 : 2.0) : (position.x > 0.0 ? 4.0 : 8.0);
      float whole = 1.0 - mod(floor(iState.y / bit + 0.01), 2.0);
      if (code > 8.5) transformed = lit > 0.5 ? transformed : vec3(0.0);
      else if (code > 5.5) vEmi = vec3(1.0, 0.72, 0.42) * 1.1 * (1.0 - iState.z);
      else if (code > 4.5) vEmi = vec3(0.9, 0.95, 1.0) * (iState.w > 2.5 ? 7.0 : 0.06);
      else if (code > 3.5) vEmi = vec3(0.32, 0.08, 1.0) * (iState.w > 1.5 && iState.w < 2.5 ? 9.0 : 0.12);
      else if (code > 2.5) vEmi = vec3(1.0, 0.4, 0.04) * lit * 4.0;
      else if (code > 1.5) vEmi = vec3(1.0, 0.03, 0.02) * lit * whole * (0.7 + iState.x * 4.5);
      else if (code > 0.5) vEmi = vec3(1.0, 0.92, 0.78) * lit * whole * 5.5;` : ''));
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vLoc; varying vec4 vCar;${body ? ' varying vec4 vMat; varying vec3 vEmi;' : ''}
    float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.55); }
    float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }`);
  if (!body) return;
  s.fragmentShader = s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      float seed = max(vCar.y, 0.0), dirtOn = step(0.0, vCar.y), cover = 0.0;
      float grain = n2(vec2(vLoc.z * 5.0 + seed * 40.0, (vLoc.y + vLoc.x) * 7.0)) * 0.65 + n2(vec2(vLoc.z * 21.0, (vLoc.y - vLoc.x) * 25.0)) * 0.35;
      float dirt = smoothstep(0.95, 0.15, vLoc.y + grain * 0.4) * (0.35 + 0.6 * seed) * dirtOn;
      float snow = smoothstep(0.6, 0.96, vCar.x) * smoothstep(0.5, 0.72, grain + seed * 0.3 - 0.1) * vMat.x * dirtOn * (1.0 - vCar.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.12, 0.11), dirt * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.74, 0.8), snow * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.015, 0.013) + grain * 0.02, vCar.z);
      cover = clamp(max(max(dirt, snow), vCar.z), 0.0, 1.0);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(vMat.y, 0.92, cover);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMat.z * (1.0 - cover);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmi;')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= vMat.x * (1.0 - cover);\n#endif');
};

export function createVehicles(G) {
  const scene = G.scene, list = [], shapes = new Map();
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.06 });
  mat.onBeforeCompile = carShader(true); mat.customProgramCacheKey = () => 'slop-car';
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x06090b, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.62, depthWrite: false });
  glassMat.onBeforeCompile = carShader(false); glassMat.customProgramCacheKey = () => 'slop-glass';
  const shape = (kind, far) => {
    const k = kind + (far ? '-far' : ''); let g = shapes.get(k);
    if (!g) {
      const b = new Builder(far);
      if (kind === 'wheel') b.wheel();
      else { const s = KINDS[kind], o = { ...s, wz: [...new Set(s.wheels.map(w => w[1]))], wy: s.r, R: s.arch || s.r + 0.065 }; b.hull(o).cabin(o); s.build(b); s.seat = b.seat; s.mir = b.mir; if (far) b.discs(s); }
      shapes.set(k, g = b.done());
    }
    return g;
  };
  // one instanced body (plus glass) with its own per-car attributes
  function pool(kind, far, n) {
    const src = shape(kind, far), at4 = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    const A = { iPaint: at4(), iState: at4(), iDentA: at4(), iDentB: at4() };
    const make = (geo, m) => {
      const g = new THREE.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
      for (const k in A) g.setAttribute(k, A[k]);
      const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; i.visible = false; return i;
    };
    const body = make(src.body, mat), glass = src.glass ? make(src.glass, glassMat) : null;
    body.castShadow = !far; body.receiveShadow = !far;
    if (glass) { glass.instanceMatrix = body.instanceMatrix; glass.renderOrder = 1; }
    return { n, k: 0, body, glass, A, all: [body.instanceMatrix, ...Object.values(A)] };
  }
  function put(p, M, paint, seed, v, on, wreckOnly) {
    if (p.k >= p.n) return; const i = p.k++, a = v?.dentA, b = v?.dentB;
    p.body.setMatrixAt(i, M); p.A.iPaint.setXYZW(i, paint.r, paint.g, paint.b, seed);
    p.A.iState.setXYZW(i, v ? v.brk : 0, v ? v.broken : 0, v?.dead ? 0.92 : v?.burn ? 0.45 : 0, on);
    if (a && !wreckOnly) { p.A.iDentA.setXYZW(i, a[0], a[1], a[2], a[3]); p.A.iDentB.setXYZW(i, b[0], b[1], b[2], b[3]); }
  }
  function flush(p) {
    p.body.count = p.k; p.body.visible = p.k > 0; if (p.glass) { p.glass.count = p.k; p.glass.visible = p.k > 0; }
    if (p.k) for (const a of p.all) a.needsUpdate = true;
    p.k = 0;
  }
  const pools = {}, all = [];
  for (const kind in KINDS) {
    const c = kind === 'compact' ? 1 : kind === 'van' || kind === 'sports' ? 0.8 : 0.5, m = kind === 'mod';
    const p = pools[kind] = { near: pool(kind, false, m ? 8 : NEARMAX * c | 0), far: pool(kind, true, m ? 24 : MAXCARS) };
    for (const q of [p.near, p.far]) { all.push(q); scene.add(q.body); if (q.glass) scene.add(q.glass); }
  }
  const wheels = pool('wheel', false, NEARMAX * 6); all.push(wheels); scene.add(wheels.body);

  // ---------- instanced helpers ----------
  const inst = (geo, m, n) => { const i = new THREE.InstancedMesh(geo, m, n); i.frustumCulled = false; i.count = 0; scene.add(i); return i; };
  const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const soft = canvas(64, 64, x => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.42)'); g.addColorStop(0.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const add = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const GN = MAXCARS * 6, glows = inst(new THREE.PlaneGeometry(1, 1), add(soft), GN);
  // light on the road in front of the car, canvas top = bumper
  const beamMap = canvas(64, 64, x => {
    const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,236,205,.025)'); g.addColorStop(0.25, 'rgba(255,236,205,.06)'); g.addColorStop(1, 'rgba(255,236,205,0)'); x.fillStyle = g;
    for (let i = 0; i < 9; i++) { const a = 5 + i * 1.2, b = 10 + i * 2.6; x.beginPath(); x.moveTo(32 - a, 0); x.lineTo(32 + a, 0); x.lineTo(32 + b, 64); x.lineTo(32 - b, 64); x.fill(); }
  });
  const beams = inst(new THREE.PlaneGeometry(6.5, 14).rotateX(-Math.PI / 2), add(beamMap), MAXCARS);
  // light shafts in the snowy air: an additive cone that fades with length and towards its edge
  const shafts = inst(new THREE.CylinderGeometry(0.08, 1.25, 7, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 3.5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vF;
      void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -p.xyz; vF = uv.y; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vF;
      void main() { float e = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * pow(vF, 1.8) * e * e * 0.085, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }), NEARMAX * 2);
  const contact = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.8, depthWrite: false, map: canvas(64, 64, x => {
    x.fillStyle = 'rgba(255,255,255,.17)'; for (let i = 0; i < 12; i++) x.fillRect(3 + i * 1.3, 3 + i * 1.3, 58 - i * 2.6, 58 - i * 2.6);
  }) }), MAXCARS); contact.renderOrder = -1;
  // plates and lettering from one atlas, uv window per instance
  const DN = 120, uvWin = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4), decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.setAttribute('iUV', uvWin);
  const signMap = canvas(512, 512, x => {
    x.textAlign = 'center'; x.textBaseline = 'middle';
    PLATES.forEach((t, i) => { const X = i % 4 * 128, Y = (i >> 2) * 32; x.fillStyle = '#0c0d0e'; x.fillRect(X, Y, 128, 32); x.fillStyle = '#cfd2cf'; x.fillRect(X + 2, Y + 2, 124, 28); x.fillStyle = '#4a2394'; x.fillRect(X + 2, Y + 2, 13, 28); x.fillStyle = '#15171a'; x.font = 'bold 22px monospace'; x.fillText(t, X + 71, Y + 17, 106); });
    const row = (n, t, font, col, bg) => { const Y = 128 + n * 64; if (bg) { x.fillStyle = bg; x.fillRect(0, Y, 512, 64); } x.fillStyle = col; x.font = font; x.fillText(t, 256, Y + 33, 496); };
    row(0, 'STACK OVERFLOW SNACKS', 'bold 36px Georgia,serif', '#f3e4c4', '#3a1512'); row(1, 'Memory Leak Logistics · we never let go', 'bold 25px sans-serif', '#23282e');
    row(2, 'MODERATORS', 'bold 52px sans-serif', '#d5d8de'); row(3, 'NOODLES 0x08   DUMPLINGS 0x06   REGRET free', 'bold 20px monospace', '#e8d6ad', '#15120f'); row(4, 'CITY GARBAGE COLLECTOR · stop the world', 'bold 25px sans-serif', '#1b1b1b');
  }); signMap.anisotropy = 4;
  const decalMat = new THREE.MeshBasicMaterial({ map: signMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  decalMat.onBeforeCompile = s => { s.vertexShader = 'attribute vec4 iUV;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = iUV.xy + uv * iUV.zw;'); };
  decalMat.customProgramCacheKey = () => 'slop-decal';
  const decals = inst(decalGeo, decalMat, DN);
  const local4 = (x, y, z, ry, w, h) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(w, h, 1));
  for (const k in KINDS) {
    const s = KINDS[k], p = s.plate;
    s.signs = (SIGNS[k] || []).map(q => ({ m: local4(q[1], q[2], q[3], q[4] * Math.PI / 2, q[5], q[6]), uv: [0, 1 - (192 + q[0] * 64) / 512, 1, 0.125], k: q[7] }));
    s.plateM = local4(0, p[0], p[1], Math.PI, 0.5, 0.125);
    s.inertia = (s.hw * s.hw + s.hl * s.hl) / 3;
  }
  // skid marks multiply the road colour, so white = gone and each mark can fade alone
  const SK = 260, skidLife = new Float32Array(SK), skids = inst(new THREE.PlaneGeometry(0.24, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, depthWrite: false, fog: false, toneMapped: false }), SK);
  const PN = 160, puffs = inst(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0.6, depthWrite: false }), PN), pd = new Float32Array(PN * 8);
  puffs.count = PN; puffs.renderOrder = 2;
  const M = new THREE.Matrix4(), BM = new THREE.Matrix4(), DM = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new THREE.Vector3(), V = new THREE.Vector3(), COL = new THREE.Color(), camDir = new THREE.Vector3(0, 0, 1);
  M.makeScale(0, 0, 0); for (let i = 0; i < PN; i++) { puffs.setMatrixAt(i, M); puffs.setColorAt(i, COL); }
  for (let i = 0; i < SK; i++) skids.setColorAt(i, COL);
  for (let i = 0; i < GN; i++) glows.setColorAt(i, COL);
  for (let i = 0; i < DN; i++) decals.setColorAt(i, COL);
  let pi = 0, si = 0, popT = 0, modT = 0, fieldT = 0, sirenT = 0, hornT = 0, first = true, queue = null, modN = 0, lastQ = -1;
  const fields = [null, null]; // steps to the player, steps to where the player is going
  let dT = 0, dM = 0, dEnd = 0, topT = 0, driftCd = 0, missCd = 0, topCd = 0, missAt = 0; // driving rewards
  let LF = 0, LS = 0, DIFF = 0, thr = 0, st = 0;
  let wGrip = 1, wSnow = 0, wSpray = 0; // weather of this frame
  const pace = v => 0.4 + 0.6 * v.grip; // AI drivers slow down with the grip
  const rush = () => G.crowd === 5, cap = () => (rush() ? RUSH : TRAFFIC)[G.quality ?? 1] ?? 50;

  // full standalone model for remote players, same shader, one instance each
  const NONE = new THREE.Color();
  function makeMesh(kind, color) {
    if (!KINDS[kind]) kind = 'compact';
    const s = KINDS[kind], g = new THREE.Group(), p = pool(kind, false, 1), w = pool('wheel', false, s.wheels.length);
    M.identity(); put(p, M, COL.set(color ?? PAINT[kind][0]), 0.4, null, 1); flush(p);
    for (const [x, z] of s.wheels) { Q.setFromEuler(E.set(0, x > 0 ? 0 : Math.PI, 0)); put(w, M.compose(V.set(x, s.r, z), Q, S.setScalar(s.r)), NONE, -1, null, 0); }
    flush(w); g.add(p.body, w.body); if (p.glass) g.add(p.glass);
    g.userData.body = p.body;
    return g;
  }
  function spawn(kind, x, z, h = 0) {
    if (!KINDS[kind]) kind = 'compact';
    const s = KINDS[kind], paint = PAINT[kind];
    const v = { pos: new THREE.Vector3(x, 0, z), h, speed: 0, hp: s.hp, kind, name: s.name, mesh: new THREE.Object3D(), driver: null, radius: (s.hw + s.hl) / 2, halfW: s.hw, halfL: s.hl, dead: false, maxSpeed: s.max,
      spec: s, paint: new THREE.Color(paint[Math.random() * paint.length | 0]), seed: Math.random(), plate: Math.random() * 16 | 0, dentA: [0, 0, 0, 0], dentB: [0, 0, 0, 0], broken: 0, gear: 0, shift: 0, rev: 0, ax: 0, yawR: 0, sf: 0, sfV: 0, sr: 0, srV: 0,
      hold: -1, holdT: 0, src: -1, turnTo: 0, yielding: false, yieldT: 0,
      vx: 0, vz: 0, steer: 0, spin: 0, roll: 0, pitch: 0, rollV: 0, by: 0, drift: 0, slip: 0, loose: 0, boost: 0, nos: 1, nosOn: false, nosOff: false, brk: 0, scrT: 0, wait: 0, jam: 0, dodge: 0, tries: 0, ahead: null, role: 0, wheelA: 0, burn: 0, deadT: 0, byPlayer: false, puffT: 0, skidT: 0, hitT: 0,
      from: 0, to: 0, next: -1, gap: 99, think: Math.random() * 0.12, stuck: 0, ignore: 0, back: 0, panic: 0, direct: false, deployed: false, cruise: 9 + Math.random() * 4, grip: 1, wallT: 0, sprayT: 0 };
    v.mesh.position.copy(v.pos); v.mesh.rotation.y = h; list.push(v);
    return v;
  }
  function removeAt(i) { list.splice(i, 1); }

  // ---------- effects ----------
  function puff(x, y, z, vy, life, size, hex) {
    const o = pi * 8; pd[o] = x; pd[o + 1] = y; pd[o + 2] = z; pd[o + 3] = (Math.random() - 0.5) * 1.2 + 0.5; pd[o + 4] = vy; pd[o + 5] = life; pd[o + 6] = life; pd[o + 7] = size;
    puffs.setColorAt(pi, COL.set(hex)); puffs.instanceColor.needsUpdate = true; pi = (pi + 1) % PN;
  }
  function updatePuffs(dt) {
    Q.copy(G.camera.quaternion);
    for (let i = 0; i < PN; i++) {
      const o = i * 8; if (pd[o + 5] <= 0) continue;
      pd[o + 5] -= dt; pd[o] += pd[o + 3] * dt; pd[o + 1] += pd[o + 4] * dt;
      const k = Math.max(0, pd[o + 5] / pd[o + 6]);
      puffs.setMatrixAt(i, M.compose(V.set(pd[o], pd[o + 1], pd[o + 2]), Q, S.setScalar(pd[o + 7] * Math.min(1, k * 1.8) * (2 - 1.3 * k))));
    }
    puffs.instanceMatrix.needsUpdate = true;
  }
  function skid(v) {
    const f = Math.sin(v.h), c = Math.cos(v.h), b = v.halfL * 0.62;
    Q.setFromEuler(E.set(0, Math.atan2(v.vx, v.vz), 0)); S.set(1, 1, 1);
    for (let s = -1; s < 2; s += 2) {
      skidLife[si] = 7; V.set(v.pos.x - f * b + c * s * v.halfW * 0.85, 0.07, v.pos.z - c * b - f * s * v.halfW * 0.85);
      skids.setMatrixAt(si, M.compose(V, Q, S)); si = (si + 1) % SK; skids.count = Math.max(skids.count, si || SK);
      if (Math.random() < 0.7) puff(V.x, 0.3, V.z, 1 + Math.random(), 0.55 + Math.random() * 0.4, 0.5 + Math.min(0.8, Math.abs(v.slip) * 0.06), 0x9aa3ad);
    }
    skids.instanceMatrix.needsUpdate = true;
  }
  function fadeSkids(dt) {
    const col = skids.instanceColor.array; let live = false;
    for (let i = 0; i < skids.count; i++) {
      if (skidLife[i] <= 0) continue;
      skidLife[i] -= dt; live = true;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1 - 0.72 * clamp(skidLife[i] / 4, 0, 1);
    }
    if (live) skids.instanceColor.needsUpdate = true;
  }
  function glow(n, x, y, z, size, hex, k) {
    if (n >= GN) return n;
    glows.setMatrixAt(n, M.compose(V.set(x, y, z), Q, S.setScalar(size))); glows.setColorAt(n, COL.set(hex).multiplyScalar(k));
    return n + 1;
  }
  const near = v => Math.hypot(v.pos.x - G.player.pos.x, v.pos.z - G.player.pos.z);
  const seen = (x, z) => { const dx = x - G.camera.position.x, dz = z - G.camera.position.z; return (dx * camDir.x + dz * camDir.z) / (Math.hypot(dx, dz) || 1) > 0.35; };
  // position in car space: LF forward, LS to the right
  function local(v, x, z) { const f = Math.sin(v.h), c = Math.cos(v.h), dx = x - v.pos.x, dz = z - v.pos.z; LF = dx * f + dz * c; LS = -dx * c + dz * f; }
  // ---------- damage ----------
  function hit(v, dmg, byPlayer) {
    if (!v || v.dead || !(dmg > 0)) return;
    v.hp -= dmg * (v.driver === 'player' ? 0.35 : 0.7); if (byPlayer) { v.byPlayer = true; v.panic = 6; }
    if (v.hp <= 0 && !v.burn) {
      v.hp = 0; v.burn = 3.6;
      if (v.driver === 'player') G.toast?.('ENGINE ON FIRE. Get out before exit code 137.');
    }
  }
  function explode(v) {
    v.dead = true; v.hp = 0; v.deadT = 0; v.vx = v.vz = 0; v.spin = Math.random() * 6 - 3; v.broken = 15; v.hold = -1;
    v.dentA = [v.halfW * 0.6, 0.9, v.halfL * 0.7, 0.3]; v.dentB = [-v.halfW * 0.5, 1.2, -v.halfL * 0.4, 0.3];
    const mine = G.player.car === v; v.driver = null;
    G.combat?.blast?.(v.pos.x, 1, v.pos.z, 7, 85, v.byPlayer);
    if (v.byPlayer) G.addHeat?.(v.kind === 'mod' ? 0.7 : 0.35);
    if (mine) { G.audio?.engine?.(null); if (!G.player.dead) G.hurtPlayer?.(100, 'The OOM killer picked your car'); }
  }
  function crash(v, imp, byPlayer, x, z) { // x, z = contact point
    if (imp < 3) return;
    local(v, x, z); const lx = clamp(-LS, -v.halfW, v.halfW), lz = clamp(LF, -v.halfL, v.halfL), end = lz / v.halfL;
    v.sfV += Math.min(2.2, imp * 0.12) * (0.6 + end * 0.4); v.srV += Math.min(2.2, imp * 0.12) * (0.6 - end * 0.4); v.rollV += (Math.random() - 0.5) * Math.min(4, imp * 0.24);
    if (v.driver === 'player') G.shake = Math.min(1.3, (G.shake || 0) + imp * 0.03);
    if (imp < 6) return;
    // bend the panel at the contact: deepen a near dent, else replace the shallower one
    const D = [v.dentA, v.dentB], deep = Math.min(0.12, (imp - 4) * 0.011) / Math.sqrt(v.spec.tough);
    const d = D.find(q => q[3] && Math.hypot(q[0] - lx, q[2] - lz) < 0.7) || (D[0][3] <= D[1][3] ? D[0] : D[1]), same = d[3] && Math.hypot(d[0] - lx, d[2] - lz) < 0.7;
    if (!same) { d[0] = lx; d[1] = 0.62; d[2] = lz; } d[3] = Math.min(0.34, same ? d[3] + deep : deep);
    if (Math.abs(end) > 0.72 && imp > 8) { const base = end > 0 ? 1 : 4; if (lx > -0.35) v.broken |= base; if (lx < 0.35) v.broken |= base * 2; }
    hit(v, (imp - 6) * 2.2 / v.spec.tough, byPlayer);
    if (v.driver === 'player' && imp > 20) G.hurtPlayer?.((imp - 20) * 0.9, 'Kernel panic at high speed');
    if (near(v) < 45) { G.audio?.play?.('hit', clamp(imp / 26, 0.15, 1)); G.combat?.sparks?.(V.set(x, 0.7, z), AMB, Math.min(18, 4 + imp | 0)); }
  }

  // ---------- one physics step shared by every driver ----------
  const GEAR_TOP = [0.22, 0.4, 0.6, 0.8, 1.02], GEAR_PULL = [1.5, 1.2, 0.95, 0.78, 0.66];
  // drive force of the player engine: torque curve peaks at 60% revs, short torque cut while shifting
  function engine(v, vf, top, throttle, dt) {
    const g = v.gear, x = clamp(Math.abs(vf) / (top * GEAR_TOP[g]), 0, 1.1); v.shift -= dt;
    if (v.shift <= 0) {
      if (x > 0.95 && g < 4 && throttle > 0) { v.gear++; v.shift = 0.16; }
      else if (g && Math.abs(vf) < top * GEAR_TOP[g - 1] * 0.62) { v.gear--; v.shift = 0.08; }
    }
    const want = clamp(Math.max(x, throttle > 0.2 ? 0.28 : 0.08) * 0.85 + Math.max(0, throttle) * 0.12, 0, 1);
    v.rev += (want - v.rev) * Math.min(1, dt * (v.shift > 0 ? 20 : 11));
    const torque = 0.62 + 1.24 * x - 1.02 * x * x;
    return v.spec.acc * GEAR_PULL[v.gear] * torque * (v.shift > 0 ? 0.25 : 1);
  }
  function drive(v, throttle, steer, hand, dt) {
    const s = v.spec, g = v.grip, mine = v.driver === 'player', slide = v.loose > 0;
    const max = v.maxSpeed * (1 - 0.25 * clamp((wSnow - 0.4) / 0.6, 0, 1) * (1 - (WINTER[v.kind] || 0))); // deep snow slows the wheels
    v.loose -= dt; v.boost -= dt;
    v.steer += (steer - v.steer) * Math.min(1, dt * 13); // the wheel answers the thumb sooner
    let f = Math.sin(v.h), c = Math.cos(v.h), vf = v.vx * f + v.vz * c, vl = -v.vx * c + v.vz * f;
    const a = Math.abs(vf), sp = Math.hypot(vf, vl);
    // the handbrake opens a slide; after release the rear tyres bite again over half a second
    v.drift = hand && sp > 7 && Math.abs(steer) > 0.25 ? 1 : Math.max(0, v.drift - dt * (hand ? 0.8 : 2.2 * g));
    const deep = v.drift > 0 ? clamp((-v.steer * vl / Math.max(sp, 1) - 0.55) / 0.35, 0, 1) : 0; // holds the angle, no spin-outs
    const load = 1 + clamp(-v.ax * 0.009, -0.08, 0.14); // braking loads the front axle: sharper turn-in, squat washes wide
    let yaw = -v.steer * s.turn * Math.min(1, (v.drift > 0 ? sp : a) / 2.6) * (1 - 0.22 * Math.min(1, sp / max)) * (1 + 0.55 * v.drift) * (1 - deep) * (vf < 0 && !v.drift ? -1 : 1) * load;
    if (mine) {
      const lim = s.mu * g * 1.35 * load / Math.max(a, 3.2) * (1 + 1.6 * v.drift); yaw = clamp(yaw, -lim, lim); // front tyres can not hold more than this
      v.yawR += (yaw - v.yawR) * Math.min(1, dt * 16 / Math.sqrt(s.mass));
    } else { const lim = g < 1 ? s.mu * g * 1.6 / Math.max(a, 4) : 99; v.yawR = clamp(yaw, -lim, lim); }
    v.h = wrap(v.h + (v.yawR + v.spin) * dt); v.spin *= Math.exp(-(slide ? 1.8 : 2 + 2 * g) * dt);
    f = Math.sin(v.h); c = Math.cos(v.h); vf = v.vx * f + v.vz * c; vl = -v.vx * c + v.vz * f;
    const was = vf, top = max * (v.nosOn ? 1.45 : v.boost > 0 ? 1.12 : 1), r = clamp(vf / top, 0, 1);
    const pull = mine ? engine(v, vf, top, throttle, dt) : s.acc * (v.driver === 'ai' ? 1 - r : 1.25 * (1 - r * r));
    if (throttle > 0) vf += (vf < -0.5 ? 20 * g : pull * (g + (1 - g) * r) * (v.nosOn ? 2.2 : v.boost > 0 ? 1.5 : 1) * (hand ? 0.45 : 1)) * throttle * dt; // slippery: the wheels spin at low speed
    else if (throttle < 0) {
      if (vf > 0.6) vf = Math.max(0, vf + (mine ? 19 : 26) * g * throttle * dt);
      else if (v.driver === 'ai' && v.back <= 0) vf *= Math.exp(-8 * dt);
      else vf = Math.max(-10, vf + s.acc * 0.8 * g * throttle * dt);
    } else vf *= Math.exp(-(v.driver ? 0.3 : 1.6) * dt);
    if (mine && vf > 0) vf -= s.acc * 0.52 * r * r * dt; // air drag
    if (vf > top) vf -= (vf - top) * 1.5 * dt;
    if (hand) { const d = (2 + 11 * (1 - Math.min(1, Math.abs(steer) * 2.5)) * (1 - 0.8 * v.drift)) * g * dt; vf -= clamp(vf, -d, d); }
    if (mine && !v.dead) { // side force from slip angle: rises, peaks near 14 degrees, then falls away on the wet road
      const beta = Math.atan2(Math.abs(vl), Math.max(a, 2)), curve = Math.sin(1.4 * Math.atan(9 * beta)), bite = Math.abs(vl) * (1 - Math.exp(-(slide || v.drift > 0.1 ? 0.3 : 2.6) * g * dt));
      const cut = Math.min(Math.abs(vl), s.mu * g * (slide ? 0.3 : 1 - 0.55 * v.drift) * curve * dt + bite);
      if (vf > 2 && vf < top) vf += cut * 0.1; // corners do not eat all the speed
      vl -= Math.sign(vl) * cut;
    } else vl *= Math.exp(-(v.dead ? 3 : slide ? 1.3 : v.driver === 'ai' ? 3 + 3 * g : 6 * g) * dt);
    v.slip = vl; v.vx = f * vf - c * vl; v.vz = c * vf + f * vl; v.speed = vf;
    v.pos.x += v.vx * dt; v.pos.z += v.vz * dt;
    // weight transfer into one spring per axle, body roll, brake lamps, wheel spin
    v.ax += (clamp((vf - was) / Math.max(dt, 0.001), -30, 30) - v.ax) * Math.min(1, dt * 10);
    const lift = clamp(v.ax * 0.0048, -0.075, 0.06), rough = Math.min(0.016, a * 0.0007), wave = (v.pos.x + v.pos.z) * 1.3;
    v.sfV += ((lift + Math.sin(wave) * rough - v.sf) * 110 - v.sfV * 9) * dt; v.sf = clamp(v.sf + v.sfV * dt, -0.12, 0.26);
    v.srV += ((-lift + Math.sin(wave - v.halfL * 1.7) * rough - v.sr) * 110 - v.srV * 9) * dt; v.sr = clamp(v.sr + v.srV * dt, -0.12, 0.26);
    v.by = (v.sf + v.sr) / 2; v.pitch = (v.sr - v.sf) / (v.halfL * 1.25);
    v.rollV += ((clamp(v.yawR * vf * 0.0042, -0.085, 0.085) - v.roll) * 80 - v.rollV * 8) * dt; v.roll = clamp(v.roll + v.rollV * dt, -0.2, 0.2);
    v.brk += ((hand || (throttle < -0.05 && was > 0.6) || (v.driver === 'ai' && a < 0.6) ? 1 : 0) - v.brk) * Math.min(1, dt * 14);
    const launch = mine && throttle > 0.85 && vf >= 0 && vf < 4 + (1 - g) * 14;
    v.wheelA = (v.wheelA + (hand ? vf * 0.15 : vf + (launch ? 12 : 0)) / s.r * dt) % 6.28319;
    if ((mine || slide) && !v.dead && (Math.abs(vl) > 3.6 || (hand && a > 6) || launch) && (v.skidT -= dt * (sp + 4)) <= 0) { v.skidT = 0.9; skid(v); }
  }
  // impulse at a point (rx, rz from the car centre) along n, with spin
  function push(v, nx, nz, rx, rz, j) {
    const m = v.spec.mass; v.vx += nx * j / m; v.vz += nz * j / m;
    v.spin = clamp(v.spin + (rz * nx - rx * nz) * j / (m * v.spec.inertia) * 0.55, -4, 4);
  }
  // tells the world about a hard hit, once per crash; x, z = point on the wall, n = outward normal of the face
  function smash(v, x, z, nx, nz, imp) {
    if (!G.world.damage || G.time < v.wallT || (v.driver !== 'player' && v.driver !== 'mod' && near(v) > 60)) return;
    v.wallT = G.time + 0.8;
    const flat = Math.abs(nx) > Math.abs(nz);
    try { G.world.damage(x, z, flat ? Math.sign(nx) : 0, flat ? 0 : Math.sign(nz), imp); } catch (e) { console.error('world.damage', e); }
  }
  function walls(v) {
    const w = G.world; if (!w?.collide) return;
    const off = v.halfL - v.halfW;
    for (let e = 1; e > -2; e -= 2) {
      const ox = Math.sin(v.h) * off * e, oz = Math.cos(v.h) * off * e, px = v.pos.x + ox, pz = v.pos.z + oz;
      V.set(px, 0, pz); if (!w.collide(V, v.halfW, false, true)) continue; // cars meet the thin walls, so a hole is a way in
      let nx = V.x - px, nz = V.z - pz; const d = Math.hypot(nx, nz); if (d < 1e-4) continue;
      nx /= d; nz /= d;
      const wx = V.x - nx * v.halfW, wz = V.z - nz * v.halfW; // contact on the wall
      const vn = v.vx * nx + v.vz * nz;
      if (vn < -9.2 && w.damage) { // fast enough into a house: the wall breaks and the car goes in through the hole
        const force = 9 + (Math.min(2, v.halfW + 0.9) - .75) / .06; // a hole wide enough for this car
        let broke = false;
        try { broke = w.damage(wx, wz, nx, nz, force); } catch (err) { console.error('world.damage', err); }
        if (broke) { v.vx *= .74; v.vz *= .74; crash(v, -vn, false, wx, wz); if (v.driver === 'player') { G.shake = Math.min(1.3, (G.shake || 0) + 0.22); G.audio?.play?.('boom', .45); } return; }
      }
      v.pos.x += nx * d; v.pos.z += nz * d;
      if (vn < 0) {
        const rx = ox - nx * v.halfW, rz = oz - nz * v.halfW, cr = rz * nx - rx * nz, m = v.spec.mass, hard = vn < -7, sp = Math.hypot(v.vx, v.vz);
        push(v, nx, nz, rx, rz, -vn * (hard ? 1 : 1.2) * m / (1 + cr * cr / v.spec.inertia * 0.3));
        const left = v.vx * nx + v.vz * nz; if (left < 0) { v.vx -= nx * left; v.vz -= nz * left; }
        if (hard) { const keep = 1 + 0.8 * vn / sp; v.vx *= keep; v.vz *= keep; smash(v, wx, wz, nx, nz, -vn); } // the wall gives way and eats the speed, no bounce
        crash(v, -vn, false, wx, wz);
      }
      if (v.driver === 'player' && Math.abs(v.speed) > 9 && G.time > v.scrT) { v.scrT = G.time + 0.07; G.combat?.sparks?.(V.set(px - nx * v.halfW, 0.6, pz - nz * v.halfW), AMB, 3); }
    }
  }
  function pair(a, b) {
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R = a.halfL + b.halfL + 0.4;
    if (dx * dx + dz * dz > R * R) return;
    const oa = a.halfL - a.halfW, ob = b.halfL - b.halfW, r = a.halfW + b.halfW;
    let best = 0, nx = 0, nz = 0, ea = 0, eb = 0;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const x = dx + Math.sin(b.h) * ob * j - Math.sin(a.h) * oa * i, z = dz + Math.cos(b.h) * ob * j - Math.cos(a.h) * oa * i, d = Math.hypot(x, z) || 0.01;
      if (r - d > best) { best = r - d; nx = x / d; nz = z / d; ea = i; eb = j; }
    }
    if (!best) return;
    const mine = a.driver === 'player' || b.driver === 'player', ma = a.spec.mass, mb = b.spec.mass, t = ma + mb;
    // a slow player on the throttle pushes light traffic and wrecks aside: he counts as heavier, they roll freely for a moment
    const me = a.driver === 'player' ? a : b, it = me === a ? b : a, easy = mine && it.driver !== 'mod' && it.spec.mass < 2 && Math.abs(G.input?.my || 0) > 0.15 && Math.abs(me.speed) < 9 && Math.abs(it.speed) < 6;
    const ka = easy && me === a ? 2.5 : 1, kb = easy && me === b ? 2.5 : 1, Ma = ma * ka, Mb = mb * kb, T = Ma + Mb;
    a.pos.x -= nx * best * Mb / T; a.pos.z -= nz * best * Mb / T; b.pos.x += nx * best * Ma / T; b.pos.z += nz * best * Ma / T;
    if (mine) { missAt = 0; missCd = Math.max(missCd, G.time + 1); }
    const ax = Math.sin(a.h) * oa * ea + nx * a.halfW, az = Math.cos(a.h) * oa * ea + nz * a.halfW, bx = Math.sin(b.h) * ob * eb - nx * b.halfW, bz = Math.cos(b.h) * ob * eb - nz * b.halfW;
    const ca = az * nx - ax * nz, cb = bz * nx - bx * nz, rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz + a.spin * ca - b.spin * cb; if (rel <= 0) return;
    const j = rel * (mine ? 1.4 : 1.2) / (1 / Ma + 1 / Mb + ca * ca / (Ma * a.spec.inertia) + cb * cb / (Mb * b.spec.inertia));
    push(a, nx, nz, ax, az, -j / ka); push(b, nx, nz, bx, bz, j / kb);
    const hx = a.pos.x + ax, hz = a.pos.z + az;
    const soft = o => mine && o === me && it.driver === 'mod' ? 0.45 : 1; // police rams bend your car, they do not finish it
    crash(a, rel * 1.4 * mb / t * soft(a) + 1, b.driver === 'player', hx, hz); crash(b, rel * 1.4 * ma / t * soft(b) + 1, a.driver === 'player', hx, hz);
    if (!mine) { // a pushed car hands the free roll on to the car it touches, weaker each time
      const k = Math.min(0.3, Math.max(a.loose, b.loose)) - 0.08;
      if (k > 0 && a.driver !== 'mod' && b.driver !== 'mod') { a.loose = Math.max(a.loose, k); b.loose = Math.max(b.loose, k); }
      return;
    }
    const o = it, mod = o.driver === 'mod';
    if (rel > 5) { o.loose = Math.min(1.1, rel * 0.055) * (mod ? 0.5 : 1); if (!mod) o.panic = 4; } // tyres let go: it slides and spins away
    if (easy) {
      o.loose = Math.max(o.loose, 0.3); local(me, o.pos.x, o.pos.z);
      const k = (LS < -0.1 ? -1 : 1) * rel * 0.35; o.vx -= Math.cos(me.h) * k; o.vz += Math.sin(me.h) * k; // to its side of the road, the kerb when in doubt
    }
    if (mod && rel > (o.role % 4 ? 8 : 4)) o.back = o.role % 4 ? 0.5 : 1.3 + Math.random() * 0.6; // the rammer drops back and comes again, flankers stay close
    if (rel > 9 && !o.dead && o.driver) G.addHeat?.(mod ? 0.12 : 0.07);
  }
  function bodies(v) {
    const a = Math.abs(v.speed), P = G.player, ppl = G.people?.list, mine = v.driver === 'player';
    if (ppl && a <= (mine ? 0.8 : 5) && near(v) < 45) for (let i = 0; i < ppl.length; i++) { // people.js handles faster impacts
      const p = ppl[i]; if (!p || p.dead) continue;
      const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z; if (dx * dx + dz * dz > 20) continue;
      local(v, p.pos.x, p.pos.z);
      if (Math.abs(LF) > v.halfL + 0.4 || Math.abs(LS) > v.halfW + 0.4) continue;
      shove(v, p.pos, 0.4);
    }
    if (!P.car && !P.dead) {
      local(v, P.pos.x, P.pos.z);
      if (Math.abs(LF) < v.halfL + 0.5 && Math.abs(LS) < v.halfW + 0.5 && P.pos.y < 1.6) {
        if (v.kind === 'mod') { // a push, not a death sentence, and only one police car at a time
          if (a > 5 && G.time > bumpT) { bumpT = G.time + 3; P.vel.x += v.vx * 0.4; P.vel.z += v.vz * 0.4; G.hurtPlayer?.(Math.min(6, a * 0.3), 'Moderated by a bumper'); }
        } else if (a > 5 && G.time > v.hitT) { v.hitT = G.time + 0.8; P.vel.x += v.vx * 0.7; P.vel.z += v.vz * 0.7; G.hurtPlayer?.(a * 2, 'Hit by traffic. Packet lost.'); }
        local(v, P.pos.x, P.pos.z); shove(v, P.pos, 0.5);
      }
    }
    if (mine && G.remotes) for (const [id, r] of G.remotes) {
      if (!r?.pos) continue;
      const q = r.inCar ? 1.5 : 0.5; local(v, r.pos.x, r.pos.z);
      if (Math.abs(LF) > v.halfL + q || Math.abs(LS) > v.halfW + q) continue;
      if (a > 4 && G.time > v.hitT) { v.hitT = G.time + 0.6; G.hitRemote?.(id, r.inCar ? a * 0.8 : a * 2.5, 'car'); G.audio?.play?.('hit', 0.7); }
      if (r.inCar) { const dx = v.pos.x - r.pos.x, dz = v.pos.z - r.pos.z, d = Math.hypot(dx, dz) || 1; v.pos.x += dx / d * 0.25; v.pos.z += dz / d * 0.25; v.vx = v.vx * 0.7 + dx / d * 2; v.vz = v.vz * 0.7 + dz / d * 2; }
    }
  }
  let bumpT = 0;
  // push a point out of the car box by its shortest side (uses LF/LS from local())
  function shove(v, pos, r) {
    const f = Math.sin(v.h), c = Math.cos(v.h), of = v.halfL + r - Math.abs(LF), os = v.halfW + r - Math.abs(LS);
    if (os < of) { const s = LS < 0 ? -os : os; pos.x -= c * s; pos.z += f * s; } else { const s = LF < 0 ? -of : of; pos.x += f * s; pos.z += c * s; }
  }

  // ---------- drivers ----------
  function pick(from, at) {
    const L = G.world.nodes[at].links; if (!L.length) return from;
    let n = L[Math.random() * L.length | 0];
    if (n === from && L.length > 1) n = L[(L.indexOf(n) + 1 + (Math.random() * (L.length - 1) | 0)) % L.length];
    return n;
  }
  function lane(v, a, b) { v.from = a; v.to = b; v.next = pick(a, b); }
  function steerTo(v, x, z) { DIFF = wrap(Math.atan2(x - v.pos.x, z - v.pos.z) - v.h); st = clamp(-DIFF * 2.2, -1, 1); }
  // may v enter the junction v.to? One stream at a time, oncoming cars together unless one turns left, and only if the exit is free
  function clear(v) {
    const N = G.world.nodes, n = N[v.to], a = N[v.from];
    for (const o of list) {
      if (o === v || o.dead || !o.driver) continue;
      if (o.driver === 'ai' && o.from === v.to && o.to === v.next && Math.abs(o.speed) < 2 && Math.hypot(o.pos.x - n.x, o.pos.z - n.z) < 13 + v.halfL * 2) return false;
      if (o.hold !== v.to || o.driver !== 'ai' || o.burn || o.holdT > 8 || o.src === v.from) continue;
      const s = N[o.src]; if (s && Math.abs(s.x + a.x - 2 * n.x) + Math.abs(s.z + a.z - 2 * n.z) < 4 && o.turnTo >= 0 && v.turnTo >= 0) continue;
      return false;
    }
    return true;
  }
  function follow(v, target) {
    const N = G.world.nodes, a = N[v.from], b = N[v.to], n = N[v.next];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
    const t = (v.pos.x - a.x) * ux + (v.pos.z - a.z) * uz, rem = len - t, look = 5 + Math.abs(v.speed) * 0.45, off = v.dodge > 0 ? 0.2 : LANE;
    const ex = n.x - b.x, ez = n.z - b.z, side = (-ex * uz + ez * ux) / (Math.hypot(ex, ez) || 1); // >0 = right turn next
    steerTo(v, a.x + ux * (t + look) - uz * off, a.z + uz * (t + look) + ux * off);
    if (rem < 19 && Math.abs(side) > 0.4) target = Math.min(target, 6.5 * pace(v));
    if (Math.abs(DIFF) > 0.5) target = Math.min(target, 6 * pace(v));
    const stop = 9.5 + v.halfL; v.yielding = false;
    if (v.hold === v.from && t > stop + 2) v.hold = -1;
    if (v.hold !== v.to && v.panic <= 0 && rem < 28) {
      if (rem < stop - 3 || v.yieldT > 14 || (rem < stop + 7 && ((v.turnTo = side > 0.4 ? 1 : side < -0.4 ? -1 : 0), clear(v)))) { v.hold = v.to; v.src = v.from; v.holdT = 0; v.yieldT = 0; }
      else { target = Math.min(target, Math.max(0, (rem - stop) * 0.9)); v.yielding = rem < stop + 7; }
    }
    if (rem < (side > 0.4 ? 9 : 3.5)) lane(v, v.to, v.next);
    return target;
  }
  function scan(v) { // free distance ahead
    const reach = Math.abs(v.speed) * 1.7 + 8; v.gap = 99; v.ahead = null;
    const test = (x, z, r) => { if (Math.abs(x - v.pos.x) > reach + 12 || Math.abs(z - v.pos.z) > reach + 12) return; local(v, x, z); const g = LF - v.halfL - r; if (LF > 0 && g < reach && Math.abs(LS) < v.halfW + r + 0.35 && g < v.gap) v.gap = g; };
    if (!G.player.car) test(G.player.pos.x, G.player.pos.z, 0.5);
    if (v.ignore <= 0) for (const o of list) if (o !== v) {
      const g = v.gap, along = Math.abs(Math.cos(o.h - v.h)) > 0.7;
      if (along) { test(o.pos.x, o.pos.z, o.halfL * 0.9); }
      else { // crossing or oncoming: the whole flank of it is in the way
        const hx = Math.sin(o.h) * o.halfL * 0.8, hz = Math.cos(o.h) * o.halfL * 0.8;
        test(o.pos.x - hx, o.pos.z - hz, o.halfW + 0.25); test(o.pos.x + hx, o.pos.z + hz, o.halfW + 0.25); test(o.pos.x, o.pos.z, o.halfW + 0.3);
      }
      if (v.gap < g) v.ahead = o;
    }
    const ppl = G.people?.list; if (ppl) for (let i = 0; i < ppl.length; i++) if (!ppl[i].dead) test(ppl[i].pos.x, ppl[i].pos.z, 0.45);
    if (G.remotes) for (const r of G.remotes.values()) if (r?.pos) test(r.pos.x, r.pos.z, r.inCar ? 1.5 : 0.5);
  }
  function speedTo(v, target) { thr = clamp((target - v.speed) * 0.6, -1, 1); }
  function unstick(v, dt, wants) {
    v.stuck = wants && Math.abs(v.speed) < 0.9 ? v.stuck + dt : 0;
    if (v.stuck <= 1.6) return false;
    v.stuck = 0; v.back = 1.2; return true;
  }
  function civ(v, dt) {
    if ((v.think -= dt) <= 0) { v.think = near(v) > 60 ? 0.35 : 0.12; scan(v); }
    v.ignore -= dt; v.panic -= dt; v.dodge -= dt; v.holdT += dt; v.yieldT = v.yielding ? v.yieldT + dt : 0;
    v.jam = Math.abs(v.speed) < 1 && !v.yielding ? v.jam + dt : Math.max(0, v.jam - dt * 3); // populate() recycles jammed cars out of view
    let target = follow(v, (v.panic > 0 ? 19 : v.cruise) * pace(v)); if (v.dodge > 0) target = Math.min(target, 6);
    const free = Math.max(0, (v.gap - 2 - (1 - v.grip) * 3) * (0.65 + 0.65 * v.grip)), held = free < 1;
    if (v.panic <= 0) target = Math.min(target, free);
    speedTo(v, target);
    if (held && v.panic <= 0) {
      v.wait += dt;
      if (v.wait > 1.8 && hornT <= 0 && near(v) < 35) { hornT = 4 + Math.random() * 5; G.audio?.play?.('horn', 0.25); }
      const o = v.ahead, wreck = o && (o.dead || !o.driver || o.burn);
      if (wreck && v.wait > 1.2 + v.cruise * 0.2) { v.wait = 0; v.back = 0.7; v.dodge = 4.5; v.ignore = 1.2; } // a wreck: back up, then drive around it
      else if (v.wait > 16) { v.wait = 0; v.ignore = 1; } // behind people and other drivers they simply wait
    } else v.wait = 0;
    if (unstick(v, dt, (!held && !v.yielding) || v.panic > 0) && ++v.tries % 2 === 0) calm(v); // second try: take another road
  }
  function buildField(k, x, z) { // steps from every node to x, z, shared by all patrol cars
    const N = G.world.nodes; if (!fields[k] || fields[k].length !== N.length) { fields[k] = new Int16Array(N.length); queue = new Int16Array(N.length); }
    const field = fields[k].fill(999), s = G.world.nearestNode(x, z); let h = 0, t = 0;
    if (!(s >= 0)) return; field[s] = 0; queue[t++] = s;
    while (h < t) { const i = queue[h++], L = N[i].links; for (let n = 0; n < L.length; n++) if (field[L[n]] === 999) { field[L[n]] = field[i] + 1; queue[t++] = L[n]; } }
  }
  // roles: 1 = left door, 2 = right door, 3 = overtake and brake in front (role 0 rams from behind)
  function boxIn(v, car, role, d) {
    const f = Math.sin(car.h), c = Math.cos(car.h), ps = car.speed; local(car, v.pos.x, v.pos.z);
    const passing = role === 3 && LF < car.halfL + 1, swipe = (G.time + v.role * 1.7) % 4 < 0.8, wide = car.halfW + v.halfW;
    const side = role === 3 ? (passing ? (LS < 0 ? -1 : 1) * (wide + 1) : 0) : (role === 1 ? -1 : 1) * (wide + (swipe ? -0.7 : 0.7));
    const fwd = role === 3 ? car.halfL + v.halfL + 2.5 + Math.max(0, ps) * 0.25 : 1.2, along = fwd - LF;
    let x = car.pos.x + f * fwd - c * side, z = car.pos.z + c * fwd + f * side;
    if (G.world.blocked?.(x, z, 1)) { x = car.pos.x; z = car.pos.z; }
    const look = d < 16 && along < 8 ? 4 + Math.max(0, ps) * 0.45 : 0; // alongside: hold the same heading
    steerTo(v, x + f * look, z + c * look);
    return clamp(ps + along * 1.3, role === 3 && !passing ? Math.max(0, ps * 0.5) : 0, v.maxSpeed);
  }
  function law(v, dt) {
    const P = G.player, N = G.world.nodes, d = near(v), role = v.role % 4, field = fields[role > 1 ? 1 : 0]; // roles 2 and 3 cut the player off
    if ((v.think -= dt) <= 0) { v.think = 0.3; v.direct = d < 60 && !G.world.lineBlocked?.(v.pos.x, v.pos.z, P.pos.x, P.pos.z); if (!v.chasing) { v.chasing = true; v.to = G.world.nearestNode(v.pos.x, v.pos.z); } }
    let target = v.maxSpeed;
    if (v.direct) {
      const lead = P.car ? Math.min(0.7, d / 40) : 0; steerTo(v, P.pos.x + P.vel.x * lead, P.pos.z + P.vel.z * lead);
      v.to = G.world.nearestNode(v.pos.x, v.pos.z);
      if (!P.car && P.heat < 4) { // on foot: park and send one officer out
        target = clamp((d - 10) * 1.2, 0, 24);
        if (d < 15 && Math.abs(v.speed) < 3 && !v.deployed) { v.deployed = true; G.people?.spawn?.(v.pos.x + Math.cos(v.h) * (v.halfW + 1), v.pos.z - Math.sin(v.h) * (v.halfW + 1), 'mod'); G.audio?.play?.('door', 0.4); }
      } else if (P.car && role && d < 45) target = boxIn(v, P.car, role, d);
      else if (P.car) target = Math.min(target, Math.max(9, Math.abs(P.car.speed) + 5 + d * 0.5));
      else target = Math.min(target, 8 + d * 0.5); // someone on foot: they brake
    } else if (field && N[v.to]) {
      const n = N[v.to], nd = Math.hypot(n.x - v.pos.x, n.z - v.pos.z);
      if ((nd < 9 || d < 25) && field[v.to] === 0) steerTo(v, P.pos.x, P.pos.z); else steerTo(v, n.x, n.z);
      if (nd < 32) target = 13 * pace(v);
      if (nd < 9) { const L = n.links; for (let k = 0; k < L.length; k++) if (field[L[k]] < field[v.to]) { v.to = L[k]; break; } }
    }
    if (Math.abs(DIFF) > 0.9) target = Math.min(target, 9 * pace(v));
    speedTo(v, target); unstick(v, dt, target > 3);
  }
  function calm(v) { const n = G.world.nearestNode(v.pos.x, v.pos.z); lane(v, n, pick(-1, n)); v.chasing = false; v.hold = -1; }

  // ---------- population ----------
  function roadSpot(kind, minD, maxD, hidden) {
    const N = G.world?.nodes; if (!N?.length || list.length >= MAXCARS) return null;
    for (let tries = 0; tries < 16; tries++) {
      const a = Math.random() * N.length | 0, L = N[a].links; if (!L.length) continue;
      const b = L[Math.random() * L.length | 0], dx = N[b].x - N[a].x, dz = N[b].z - N[a].z, len = Math.hypot(dx, dz) || 1, t = rush() ? 0.14 + Math.random() * 0.66 : 0.2 + Math.random() * 0.5;
      const x = N[a].x + dx * t - dz / len * LANE, z = N[a].z + dz * t + dx / len * LANE, d = Math.hypot(x - G.player.pos.x, z - G.player.pos.z);
      if (d < minD || d > maxD || (hidden && d < 125 && seen(x, z)) || list.some(o => Math.abs(o.pos.x - x) + Math.abs(o.pos.z - z) < (rush() ? 9 : 13))) continue;
      const v = spawn(kind, x, z, Math.atan2(dx, dz)); lane(v, a, b);
      return v;
    }
    return null;
  }
  function populate() {
    let ai = 0, mods = 0; const heat = G.player.heat || 0, want = cap(); let extra = -want;
    for (const v of list) if (v.driver === 'ai') extra++;
    for (let i = list.length - 1; i >= 0; i--) {
      const v = list[i], d = near(v), hid = !seen(v.pos.x, v.pos.z);
      const gone = (d > FAR && hid) || d > 210 || (v.dead && (v.deadT > 25 || (v.deadT > 9 && hid))) || (v.driver === 'mod' && heat < 2 && hid && d > 45) || (v.driver === 'ai' && hid && d > 22 && (v.jam > 6 || (extra > 0 && d > 40)));
      if (v.driver !== 'player' && G.player.car !== v && gone) { if (v.driver === 'ai') extra--; removeAt(i); continue; }
      if (v.driver === 'ai') ai++; else if (v.driver === 'mod' && !v.burn) mods++;
    }
    for (let n = first ? want : rush() ? 12 : 3; n > 0 && ai < want; n--) {
      const v = roadSpot(MIX[Math.random() * MIX.length | 0], first ? 18 : 60, FAR - 5, !first);
      if (v) { v.driver = 'ai'; v.vx = Math.sin(v.h) * 8; v.vz = Math.cos(v.h) * 8; ai++; }
    }
    first = false;
    const law3 = heat >= 3 && !G.player.dead ? Math.min(2, Math.floor(heat) - 2) : 0; // one car from BAN LEVEL 3, two from 4
    if (mods < law3 && modT <= 0) { const v = roadSpot('mod', 50, 130, true); if (v) { v.driver = 'mod'; modT = 2.2; } }
  }

  // ---------- small rewards for good driving ----------
  function score(v, dt) {
    const T = G.time, a = Math.abs(v.speed);
    if (v.drift > 0.25 && Math.abs(v.slip) > 3.5) { dT += dt; dM += Math.hypot(v.vx, v.vz) * dt; dEnd = T + 0.3; }
    else if (dT && T > dEnd) {
      if (dT > 1.1) {
        v.boost = 0.7; // a long drift ends with a kick
        if (T > driftCd) { driftCd = T + 5; const n = Math.min(60, 5 + dM * 0.5 | 0); G.addCash?.(n); G.toast?.('Drift ' + (dM | 0) + ' m. Traction not found. +$' + n); }
      }
      dT = dM = 0;
    }
    if (missAt) { if (T > missAt) { missAt = 0; missCd = T + 5; const n = 8 + a * 0.4 | 0; G.addCash?.(n); G.toast?.('Near miss. Collision check skipped. +$' + n); } }
    else if (a > 15 && T > missCd) for (let i = 0; i < list.length; i++) {
      const o = list[i]; if (o === v || !o.driver || o.dead) continue;
      local(v, o.pos.x, o.pos.z); const g = Math.abs(LS) - v.halfW - o.halfW;
      if (Math.abs(LF) < 2.5 && g > 0.05 && g < 1) { missAt = T + 0.3; break; }
    }
    topT = v.speed > v.maxSpeed * 0.94 ? topT + dt : 0;
    if (topT > 1 && T > topCd) { topCd = T + 45; G.addCash?.(20); G.toast?.('Top speed: ' + (a * 3.6 | 0) + ' km/h. Overclocked. +$20'); }
  }

  // ---------- public actions ----------
  function nearest(pos, maxD = 4) {
    let best = null, bd = maxD;
    for (const v of list) {
      if (v.dead || v.burn || v.driver === 'player') continue;
      local(v, pos.x, pos.z);
      const d = Math.hypot(Math.max(0, Math.abs(LF) - v.halfL), Math.max(0, Math.abs(LS) - v.halfW));
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  function takeOver(v) {
    if (!v || v.dead) return;
    if (v.driver === 'ai' || v.driver === 'mod') {
      const o = v.halfW + 0.9;
      G.people?.spawn?.(v.pos.x + Math.cos(v.h) * o, v.pos.z - Math.sin(v.h) * o, v.driver === 'mod' ? 'mod' : 'civ');
      G.addHeat?.(0.6);
    }
    v.driver = 'player'; v.hold = -1; v.gear = 0; v.back = v.stuck = v.loose = v.drift = v.boost = v.dodge = v.jam = 0; dT = dM = topT = missAt = 0; G.player.car = v; G.audio?.play?.('door', 0.8);
  }
  function release(v) {
    if (!v) return;
    if (v.driver === 'player') v.driver = null;
    v.steer = 0; G.audio?.engine?.(null); G.audio?.play?.('door', 0.6);
  }

  function drawCars() {
    const P = G.player, heat = P.heat || 0, q = clamp(G.quality ?? 1, 0, 2), flash = (G.time * 6 | 0) & 1, full = DETAIL[q], cam = G.camera.position;
    if (q !== lastQ) { lastQ = q; mat.clearcoat = q ? 1 : 0; }
    beams.material.opacity = 1 - 0.85 * (G.dayK || 0); // headlights hardly show on a road in daylight
    let b = 0, n = 0, k = 0, sh = 0, dn = 0, models = 0;
    for (let i = 0; i < list.length; i++) {
      const v = list[i], s = v.spec, f = Math.sin(v.h), c = Math.cos(v.h), cd = Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z);
      v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.h;
      const behind = cd > 16 && !seen(v.pos.x, v.pos.z); if (behind && cd > full) continue;
      const on = v.driver && !v.burn, law = v.driver === 'mod' && heat >= 2, p = pools[v.kind];
      BM.compose(V.set(v.pos.x, v.dead ? -0.08 : v.by, v.pos.z), Q.setFromEuler(E.set(v.pitch, v.h, v.roll)), S.set(1, 1, 1));
      const model = v === P.car || (cd < full && models < NEARMAX && p.near.k < p.near.n);
      put(model ? p.near : p.far, BM, v.paint, v.seed, v, on ? (law ? 2 + flash : 1) : 0);
      if (k < MAXCARS) contact.setMatrixAt(k++, M.compose(V.set(v.pos.x, 0.055, v.pos.z), Q.setFromEuler(E.set(0, v.h, 0)), S.set(v.halfW * 3, 1, v.halfL * 2.6)));
      if (model) {
        models++;
        for (const [x, z] of s.wheels) {
          const left = x < 0; Q.setFromEuler(E.set(left ? -v.wheelA : v.wheelA, v.h - (z > 0 ? v.steer * 0.42 : 0) + (left ? Math.PI : 0), 0));
          put(wheels, M.compose(V.set(v.pos.x + c * x + f * z, s.r * (v.dead ? 0.86 : 1), v.pos.z - f * x + c * z), Q, S.setScalar(s.r)), NONE, -1, v, 0, true);
        }
        if (dn < DN) dn = decal(dn, s.plateM, v.plate % 4 * 0.25, 1 - ((v.plate >> 2) + 1) * 0.0625, 0.25, 0.0625, on ? 0.5 : 0.18);
        if (!v.dead) for (const g of s.signs) if (dn < DN) dn = decal(dn, g.m, g.uv[0], g.uv[1], g.uv[2], g.uv[3], g.k);
      }
      if (!on || cd > 130) continue;
      const o = v.halfL + 6.6, whole = !(v.broken & 1) + !(v.broken & 2), bl = v.broken;
      if (whole && b < MAXCARS) beams.setMatrixAt(b++, M.compose(V.set(v.pos.x + f * o, 0.085, v.pos.z + c * o), Q.setFromEuler(E.set(0, v.h, 0)), S.set(0.5 + whole * 0.25, 1, 1)));
      const zf = v.halfL + 0.1;
      for (let e = -1; e < 2; e += 2) {
        if (!(bl & (e > 0 ? 1 : 2))) {
          const x = v.pos.x + f * zf + c * s.lx * e, z = v.pos.z + c * zf - f * s.lx * e;
          Q.setFromEuler(E.set(0, v.h, 0)); n = glow(n, x, s.beam + v.by, z, 1.1, WARM, 0.55);
          if (model && q && sh < NEARMAX * 2) shafts.setMatrixAt(sh++, M.compose(V.set(x, s.beam + v.by, z), Q.setFromEuler(E.set(0.06 + v.pitch, v.h, 0)), S.set(1, 1, 1)));
        }
        if (!(bl & (e > 0 ? 4 : 8))) { Q.setFromEuler(E.set(0, v.h + Math.PI, 0)); n = glow(n, v.pos.x - f * zf + c * s.lx * e, s.tail + v.by, v.pos.z - c * zf - f * s.lx * e, 0.55 + v.brk * 0.8, RED, 0.3 + v.brk * 0.7); }
      }
      Q.setFromEuler(E.set(-Math.PI / 2, 0, 0));
      if (v.brk > 0.1 && (bl & 12) !== 12) n = glow(n, v.pos.x - f * (zf + 1), 0.09, v.pos.z - c * (zf + 1), 4.5, RED, v.brk * 0.3);
      if (law) n = glow(n, v.pos.x, 0.1, v.pos.z, 10, flash ? 0xe8ecff : VIO, flash ? 0.22 : 0.6);
    }
    for (const p of all) flush(p);
    contact.count = k; beams.count = b; shafts.count = sh; glows.count = n; decals.count = dn;
    for (const m of [contact, beams, shafts, glows, decals]) m.instanceMatrix.needsUpdate = true;
    glows.instanceColor.needsUpdate = decals.instanceColor.needsUpdate = uvWin.needsUpdate = true;
  }
  function decal(i, m, u, w, su, sv, k) { decals.setMatrixAt(i, DM.multiplyMatrices(BM, m)); uvWin.setXYZW(i, u, w, su, sv); decals.setColorAt(i, COL.setScalar(k)); return i + 1; }

  function update(dt) {
    if (!(dt > 0)) return;
    const P = G.player, I = G.input, ready = !!G.world?.nodes?.length, heat = P.heat || 0;
    G.camera.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
    popT -= dt; modT -= dt; fieldT -= dt; sirenT -= dt; hornT -= dt;
    if (ready && popT <= 0) { popT = 0.3; populate(); }
    if (ready && heat >= 2 && fieldT <= 0) { fieldT = 0.6; buildField(0, P.pos.x, P.pos.z); buildField(1, P.pos.x + P.vel.x * 3, P.pos.z + P.vel.z * 3); }
    let siren = 999; modN = 0;
    const W = G.weather; wGrip = clamp(W?.grip ?? 1, 0.3, 1); wSnow = W?.snow || 0; wSpray = Math.max(wSnow, W?.wet || 0);
    for (let i = 0; i < list.length; i++) {
      const v = list[i]; thr = 0; st = 0; let hand = false;
      v.grip = 1 - (1 - wGrip) * (1 - (WINTER[v.kind] || 0) * Math.min(1, wSnow * 2.5));
      if (v.driver === 'mod' && !v.burn) v.role = modN++;
      if (v.driver === 'player') {
        if (P.car !== v) v.driver = null; // main dropped the car without release()
        else if (!P.dead) { const my = I.my || 0, mx = clamp(I.mx || 0, -1, 1); thr = Math.abs(my) < 0.15 ? 0 : clamp(my * 1.4, -1, 1); st = mx * (0.65 + 0.35 * Math.abs(mx)); hand = !!I.brake; if (I.horn) { G.audio?.play?.('horn', 0.8); G.people?.scare?.(v.pos.x, v.pos.z, 9); } }
      } else if (ready && v.driver && !v.burn && v.loose <= 0) {
        if (v.back > 0) { v.back -= dt; if (v.driver === 'mod') steerTo(v, P.pos.x, P.pos.z); else follow(v, 5); thr = -1; st = Math.abs(DIFF) < 0.3 ? (i & 1 ? 0.6 : -0.6) : -st; }
        else if (v.driver === 'mod' && heat >= 2 && !P.dead) { law(v, dt); siren = Math.min(siren, near(v)); }
        else { if (v.chasing) calm(v); civ(v, dt); }
      }
      if (v.driver === 'player') { // nitro: 2.5 s from a full bottle, 9 s to fill it again; an empty bottle needs a fifth first
        v.nosOff = v.nos <= 0 || (v.nosOff && v.nos < 0.2);
        v.nosOn = !!I.nitro && !v.nosOff && !v.dead && !P.dead;
        v.nos = clamp(v.nos + (v.nosOn ? -dt / 2.5 : dt / 9), 0, 1);
        if (v.nosOn) {
          thr = 1; G.audio?.play?.('flame', 0.9); G.shake = Math.max(G.shake || 0, 0.12);
          const e = -v.halfL * 1.03, w = (Math.random() < 0.5 ? -0.5 : 0.5) * v.halfW, f = Math.sin(v.h), c = Math.cos(v.h);
          puff(v.pos.x + f * e + c * w, 0.35, v.pos.z + c * e - f * w, 0.4, 0.22, 0.5, Math.random() < 0.5 ? 0x4aa0ff : 0xff7a1a);
        }
      } else v.nosOn = false;
      drive(v, thr, st, hand, dt); walls(v); if (near(v) < 90) bodies(v);
      // spray behind the wheels: one puff per few metres, the other cars only near the player and above the lowest quality
      const a = Math.abs(v.speed);
      if (wSpray > 0.25 && a > 6 && (v.sprayT -= a * dt) <= 0) {
        const mine = v.driver === 'player'; v.sprayT = mine ? 1.3 : 4;
        if (mine || (G.quality && near(v) < 40)) {
          const e = -v.halfL * 0.9, w = (Math.random() < 0.5 ? -0.75 : 0.75) * v.halfW, f = Math.sin(v.h), c = Math.cos(v.h);
          puff(v.pos.x + f * e + c * w, 0.35, v.pos.z + c * e - f * w, 0.9, 0.5, Math.min(1, 0.4 + a * 0.022), wSnow > 0.25 ? 0x89919b : 0x5a626c);
        }
      }
      // damage states: steam from the grille first, then fire
      if (v.dead) v.deadT += dt;
      else if (v.burn) { v.burn -= dt; if (v.burn <= 0) { v.burn = 0; explode(v); } }
      if ((v.burn || (v.dead ? v.deadT < 8 : v.hp < v.spec.hp * 0.45)) && (v.puffT -= dt) <= 0 && near(v) < 90) {
        v.puffT = v.burn ? 0.05 : 0.12; const e = v.halfL * 0.72, r = Math.random(), hot = v.burn || v.dead, w = (r - 0.5) * v.halfW;
        puff(v.pos.x + Math.sin(v.h) * e + Math.cos(v.h) * w, 0.85, v.pos.z + Math.cos(v.h) * e - Math.sin(v.h) * w, 1.7 + r, hot ? 1 : 1.3, hot && r < 0.6 ? 0.75 : 1.1, hot ? (r < 0.35 ? 0xff6a14 : r < 0.6 ? 0xffb347 : 0x17161a) : 0x8d939b);
      }
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) pair(list[i], list[j]);
    if (P.car && P.car.driver === 'player' && !P.dead) score(P.car, dt);
    if (siren < 120 && sirenT <= 0) { sirenT = 1.6; G.audio?.play?.('siren', clamp(1 - siren / 120, 0.08, 0.6)); }
    drawCars(); updatePuffs(dt); fadeSkids(dt); // after all pushes
    const mine = P.car;
    if (mine && mine.driver === 'player') {
      P.pos.copy(mine.pos); P.h = mine.h; P.vel?.set(mine.vx, 0, mine.vz);
      G.audio?.engine?.(mine.rev);
    }
  }
  return { list, spawn, nearest, hit, takeOver, release, makeMesh, update };
}
