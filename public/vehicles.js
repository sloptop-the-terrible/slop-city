// SLOP CITY vehicles: traffic, player driving, MODERATOR patrol cars.
// Each car body is one baked-shade mesh (1 draw call); wheels, head-lights, smoke and skids are instanced.
import * as THREE from 'three';

const LANE = 3.5, FAR = 150, MAXCARS = 700;
const DENSITY = [50, 200, 300, 460, 600]; // AI cars by G.crowd: CALM, BUSY, INSANE, MELTDOWN, KERNEL PANIC
const GLASS = 0x16243f, DARK = 0x1b1d2b, SNOW = 0xe8f2ff, WARM = 0xffe2a0, RED = 0xff2a3c,
  TEAL = 0x27f5dd, MAG = 0xff3fc0, AMB = 0xffa928, VIO = 0x9a4dff;
const PAINT = [0x1fa79b, 0xd8443c, 0xe9a21f, 0x4a63d8, 0xc93a92, 0x8d9ab5, 0x5fae3b];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };

// ---------- geometry baking ----------
class Baker {
  constructor() { this.p = []; this.c = []; this.col = new THREE.Color(); }
  quad(a, b, c, d, color, glow) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const s = glow ? 1 : 0.4 + 0.6 * Math.max(0, nx * 0.25 + ny * 0.85 + nz * 0.45);
    const k = this.col.set(color);
    // faint neon rim: magenta from one side, teal from the other
    const r = k.r * s + (glow ? 0 : Math.max(0, nx) * 0.05), g = k.g * s + (glow ? 0 : Math.max(0, -nx) * 0.05), bl = k.b * s + (glow ? 0 : Math.abs(nx) * 0.05);
    for (const v of [a, b, c, a, c, d]) { this.p.push(v[0], v[1], v[2]); this.c.push(r, g, bl); }
  }
  // box with y = bottom; o: ti side inset, f front inset, b back inset at the top; g = glowing
  box(x, y, z, w, h, l, color, o = {}) {
    const X = w / 2, Z = l / 2, ti = o.ti || 0, f = o.f || 0, b = o.b || 0, T = y + h;
    const b0 = [x - X, y, z - Z], b1 = [x + X, y, z - Z], b2 = [x + X, y, z + Z], b3 = [x - X, y, z + Z];
    const t0 = [x - X + ti, T, z - Z + b], t1 = [x + X - ti, T, z - Z + b], t2 = [x + X - ti, T, z + Z - f], t3 = [x - X + ti, T, z + Z - f];
    this.quad(t0, t3, t2, t1, color, o.g); this.quad(b0, b1, b2, b3, color, o.g);
    this.quad(b3, b2, t2, t3, color, o.g); this.quad(b1, b0, t0, t1, color, o.g);
    this.quad(b2, b1, t1, t2, color, o.g); this.quad(b0, b3, t3, t0, color, o.g);
    return this;
  }
  lights(w, zf, zb, y) {
    for (const s of [-1, 1]) {
      this.box(s * (w / 2 - 0.27), y, zf, 0.36, 0.17, 0.08, WARM, { g: 1 });
      this.box(s * (w / 2 - 0.25), y + 0.04, zb, 0.32, 0.14, 0.08, RED, { g: 1 });
    }
    return this;
  }
  wheel() {
    const N = 10, X = 0.36, P = (x, i, r) => [x, Math.cos(i / N * 6.28319) * r, Math.sin(i / N * 6.28319) * r];
    for (let i = 0; i < N; i++) {
      const j = i + 1, hub = i % 5 === 0 ? 0xc9d4e8 : 0x4a5068;
      this.quad(P(X, i, 1), P(-X, i, 1), P(-X, j, 1), P(X, j, 1), 0x14151f, 1);
      this.quad([X, 0, 0], P(X, i, 1), P(X, j, 1), P(X, j, 1), 0x10111a, 1);
      this.quad([-X, 0, 0], P(-X, j, 1), P(-X, i, 1), P(-X, i, 1), 0x10111a, 1);
      this.quad([X + 0.03, 0, 0], P(X + 0.03, i, 0.6), P(X + 0.03, j, 0.6), P(X + 0.03, j, 0.6), hub, 1);
      this.quad([-X - 0.03, 0, 0], P(-X - 0.03, j, 0.6), P(-X - 0.03, i, 0.6), P(-X - 0.03, i, 0.6), hub, 1);
    }
    return this;
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const four = (x, f, b) => [[x, f], [-x, f], [x, b], [-x, b]];
// turn = yaw rate rad/s, grip = sideways grip, mass and tough drive crashes
const KINDS = {
  compact: { name: 'Nibble 4-bit', hw: 0.85, hl: 1.7, max: 28, acc: 13, turn: 2.5, grip: 6, mass: 1, tough: 0.9, hp: 80, r: 0.33, wheels: four(0.76, 1.05, -1.05),
    build: (b, C) => b.box(0, 0.34, 0, 1.7, 0.55, 3.4, C, { ti: 0.05, f: 0.12, b: 0.06 }).box(0, 0.89, -0.15, 1.56, 0.62, 2.2, GLASS, { ti: 0.17, f: 0.5, b: 0.28 })
      .box(0, 1.51, -0.26, 1.24, 0.08, 1.45, C).box(0, 1.59, -0.26, 1.08, 0.1, 1.25, SNOW, { ti: 0.1, f: 0.1, b: 0.1 })
      .box(0, 0.3, 1.7, 1.5, 0.2, 0.14, DARK).box(0, 0.3, -1.7, 1.5, 0.2, 0.14, DARK).box(0.3, 1.69, -0.3, 0.05, 0.55, 0.05, TEAL, { g: 1 }).lights(1.7, 1.67, -1.69, 0.6) },
  van: { name: 'Memory Leak LWB', hw: 0.98, hl: 2.45, max: 25, acc: 10, turn: 2, grip: 5, mass: 1.7, tough: 1.3, hp: 120, r: 0.38, wheels: four(0.88, 1.6, -1.55),
    build: (b, C) => b.box(0, 0.4, -0.5, 1.96, 1.75, 3.9, C, { ti: 0.09, f: 0.1, b: 0.04 }).box(0, 0.4, 1.92, 1.9, 0.72, 1.0, C, { f: 0.22, ti: 0.05 })
      .box(0, 1.12, 1.5, 1.78, 0.85, 0.75, GLASS, { f: 0.62, ti: 0.1 }).box(0, 1.15, -0.5, 1.99, 0.16, 3.4, MAG, { g: 1 })
      .box(0, 2.15, -0.6, 1.5, 0.12, 3.1, SNOW, { ti: 0.12, f: 0.2, b: 0.2 }).box(0.45, 2.2, 0.9, 0.12, 0.12, 1.1, DARK).box(-0.45, 2.2, 0.9, 0.12, 0.12, 1.1, DARK)
      .box(0, 0.32, 2.42, 1.8, 0.2, 0.12, DARK).lights(1.9, 2.36, -2.46, 0.68) },
  sports: { name: 'Segfault GT', hw: 0.96, hl: 2.15, max: 41, acc: 20, turn: 2.6, grip: 5.4, mass: 1.1, tough: 0.8, hp: 90, r: 0.35, wheels: four(0.86, 1.35, -1.3),
    build: (b, C) => b.box(0, 0.24, 0, 1.92, 0.42, 4.3, C, { ti: 0.06, f: 0.25 }).box(0, 0.66, 1.0, 1.76, 0.17, 1.9, C, { f: 1.4, ti: 0.12 })
      .box(0, 0.66, -0.45, 1.6, 0.48, 2.3, GLASS, { f: 1.05, b: 0.65, ti: 0.24 }).box(0, 1.14, -0.24, 1.08, 0.05, 0.6, C).box(0, 0.83, 1.05, 0.22, 0.03, 1.0, DARK)
      .box(0.65, 0.66, -1.95, 0.08, 0.38, 0.22, DARK).box(-0.65, 0.66, -1.95, 0.08, 0.38, 0.22, DARK).box(0, 1.04, -1.98, 1.86, 0.06, 0.42, C)
      .box(0.94, 0.2, 0, 0.06, 0.06, 2.2, TEAL, { g: 1 }).box(-0.94, 0.2, 0, 0.06, 0.06, 2.2, TEAL, { g: 1 }).box(0, 0.5, -2.16, 1.6, 0.08, 0.05, RED, { g: 1 }).lights(1.9, 2.04, -2.13, 0.46) },
  truck: { name: 'Stack Overflow Snacks', hw: 1.15, hl: 3.0, max: 22, acc: 8.5, turn: 1.75, grip: 4.6, mass: 2.4, tough: 1.6, hp: 150, r: 0.44, wheels: four(1.02, 2.0, -1.8),
    build: (b, C) => b.box(0, 0.5, -0.75, 2.3, 2.1, 4.5, C).box(0, 0.5, 2.2, 2.15, 1.75, 1.5, 0xe8dcc4, { f: 0.5, ti: 0.08 }).box(0, 1.3, 2.62, 1.86, 0.7, 0.55, GLASS, { f: 0.3 })
      .box(-1.16, 1.35, -0.8, 0.06, 0.85, 2.6, AMB, { g: 1 }).box(-1.35, 1.2, -0.8, 0.45, 0.08, 2.8, 0x8a5a33).box(1.16, 1.2, -0.75, 0.05, 0.7, 3.2, TEAL, { g: 1 })
      .box(-1.45, 2.25, -1.75, 0.7, 0.08, 0.6, RED).box(-1.45, 2.25, -1.15, 0.7, 0.08, 0.6, SNOW).box(-1.45, 2.25, -0.55, 0.7, 0.08, 0.6, RED).box(-1.45, 2.25, 0.05, 0.7, 0.08, 0.6, SNOW)
      .box(0, 2.6, -0.75, 2.1, 0.12, 4.2, SNOW, { ti: 0.1, f: 0.2, b: 0.2 }) // roof sign: a noodle bowl with chopsticks
      .box(0, 2.72, 0.2, 0.8, 0.6, 0.8, MAG, { g: 1, ti: -0.35, f: -0.35, b: -0.35 }).box(0, 3.32, 0.2, 1.3, 0.14, 1.3, WARM, { g: 1, ti: 0.2, f: 0.2, b: 0.2 })
      .box(0.2, 3.4, 0.2, 0.07, 0.9, 0.07, 0xb98350).box(0.4, 3.4, 0.1, 0.07, 0.8, 0.07, 0xb98350).box(0, 0.36, 2.97, 2.1, 0.26, 0.12, DARK).lights(2.1, 2.95, -3.02, 0.74) },
  plough: { name: 'Garbage Collector', hw: 1.3, hl: 3.4, max: 20, acc: 9, turn: 1.7, grip: 6.5, mass: 5, tough: 3, hp: 260, r: 0.58, wheels: [...four(1.08, 1.5, -1.3), [1.08, -2.4], [-1.08, -2.4]],
    build: (b, C) => b.box(0, 0.55, -0.4, 1.7, 0.35, 5.4, DARK).box(0, 0.9, 1.35, 2.2, 1.0, 1.9, AMB, { f: 0.15 }).box(0, 1.9, 1.05, 2.1, 0.95, 1.3, GLASS, { f: 0.25, ti: 0.1 }).box(0, 2.85, 0.98, 1.95, 0.12, 1.2, AMB)
      .box(0, 1.0, -1.65, 1.7, 1.25, 3.1, C, { ti: -0.4, b: -0.15, f: -0.15 }).box(0, 2.2, -1.65, 2.2, 0.3, 2.9, SNOW, { ti: 0.5, f: 0.6, b: 0.6 })
      .box(0, 0.12, 3.05, 2.9, 1.15, 0.5, 0x7c8aa8, { f: 0.42, b: -0.32 }).box(0, 0.1, 3.3, 2.9, 0.12, 0.12, AMB, { g: 1 }).box(0, 0.5, 2.5, 0.8, 0.25, 0.7, DARK)
      .box(0.7, 2.97, 1, 0.26, 0.26, 0.26, AMB, { g: 1 }).box(-0.7, 2.97, 1, 0.26, 0.26, 0.26, AMB, { g: 1 }).lights(2.1, 2.3, -3.24, 1.35) },
  mod: { name: 'MODERATOR Hover Unit', hw: 0.98, hl: 2.3, max: 33, acc: 17, turn: 2.6, grip: 6.5, mass: 1.6, tough: 1.4, hp: 130, r: 0.4, wheels: [], // hovers on lit pads
    build: b => b.box(0, 0.42, 0, 1.96, 0.5, 4.6, 0xeef0ff, { ti: 0.08, f: 0.4, b: 0.15 }).box(0, 0.62, 0, 2.0, 0.14, 3.9, VIO, { g: 1 }).box(0, 0.92, -0.3, 1.66, 0.56, 2.5, 0x120d26, { ti: 0.2, f: 0.8, b: 0.45 })
      .box(0, 1.48, -0.47, 1.24, 0.07, 1.2, 0xeef0ff).box(0, 0.92, 1.35, 0.5, 0.05, 0.9, VIO)
      .box(0.7, 0.24, 1.35, 0.5, 0.16, 0.9, VIO, { g: 1 }).box(-0.7, 0.24, 1.35, 0.5, 0.16, 0.9, VIO, { g: 1 }).box(0.7, 0.24, -1.4, 0.5, 0.16, 0.9, VIO, { g: 1 }).box(-0.7, 0.24, -1.4, 0.5, 0.16, 0.9, VIO, { g: 1 })
      .lights(1.9, 2.16, -2.27, 0.62) },
};
// lamp height per kind, for the glow sprites
const LAMP = { compact: 0.69, van: 0.77, sports: 0.55, truck: 0.83, plough: 1.44, mod: 0.71 };
const MIX = ['compact', 'compact', 'compact', 'van', 'van', 'sports', 'sports', 'truck', 'plough'];

export function createVehicles(G) {
  const scene = G.scene, list = [], geos = new Map();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const wreckMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x2a2624 });
  const bars = [0, 1].map(f => new Baker().box(0.38, 1.55, -0.45, 0.68, 0.17, 0.3, f ? 0xffffff : VIO, { g: 1 })
    .box(-0.38, 1.55, -0.45, 0.68, 0.17, 0.3, f ? VIO : 0xffffff, { g: 1 }).done());
  const wheelGeo = new Baker().wheel().done();
  // instanced helpers
  const inst = (geo, m, n) => { const i = new THREE.InstancedMesh(geo, m, n); i.frustumCulled = false; i.count = 0; scene.add(i); return i; };
  const wheels = inst(wheelGeo, mat, MAXCARS * 6);
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 36, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const add = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const GN = MAXCARS * 6, glows = inst(new THREE.PlaneGeometry(1, 1), add(new THREE.CanvasTexture(cv)), GN);
  // headlight cone, canvas top = bumper; nested wedges give it soft edges
  const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 64;
  const c2 = cv2.getContext('2d'), lg = c2.createLinearGradient(0, 0, 0, 64);
  lg.addColorStop(0, 'rgba(255,226,160,.17)'); lg.addColorStop(0.35, 'rgba(255,226,160,.1)'); lg.addColorStop(1, 'rgba(255,226,160,0)'); c2.fillStyle = lg;
  for (let i = 0; i < 7; i++) { const a = 6 + i * 1.3, b = 12 + i * 3; c2.beginPath(); c2.moveTo(32 - a, 0); c2.lineTo(32 + a, 0); c2.lineTo(32 + b, 64); c2.lineTo(32 - b, 64); c2.fill(); }
  const beams = inst(new THREE.PlaneGeometry(6, 12).rotateX(-Math.PI / 2), add(new THREE.CanvasTexture(cv2)), MAXCARS);
  // skid marks multiply the road colour, so white = gone and each mark can fade alone
  const SK = 260, skidLife = new Float32Array(SK), skids = inst(new THREE.PlaneGeometry(0.3, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, depthWrite: false, fog: false, toneMapped: false }), SK);
  const PN = 160, puffs = inst(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false }), PN), pd = new Float32Array(PN * 8);
  puffs.count = PN;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new THREE.Vector3(), V = new THREE.Vector3(), COL = new THREE.Color(), camDir = new THREE.Vector3(0, 0, 1);
  M.makeScale(0, 0, 0); for (let i = 0; i < PN; i++) { puffs.setMatrixAt(i, M); puffs.setColorAt(i, COL); }
  for (let i = 0; i < SK; i++) skids.setColorAt(i, COL);
  for (let i = 0; i < GN; i++) glows.setColorAt(i, COL);
  let pi = 0, si = 0, popT = 0, modT = 0, fieldT = 0, sirenT = 0, hornT = 0, first = true, queue = null, modN = 0;
  const fields = [null, null]; // steps to the player, steps to where the player is going
  let dT = 0, dM = 0, dEnd = 0, topT = 0, driftCd = 0, missCd = 0, topCd = 0, missAt = 0; // driving rewards
  let LF = 0, LS = 0, DIFF = 0, thr = 0, st = 0;

  const geoFor = (kind, color) => {
    const k = kind + color; let g = geos.get(k);
    if (!g) { const b = new Baker(); KINDS[kind].build(b, color); geos.set(k, g = b.done()); }
    return g;
  };
  function shell(kind, color) {
    const g = new THREE.Group(), body = new THREE.Mesh(geoFor(kind, color), mat);
    g.add(body); g.userData.body = body;
    if (kind === 'mod') { const bar = new THREE.Mesh(bars[0], mat); body.add(bar); g.userData.bar = bar; }
    return g;
  }
  // full standalone model (remote players); own cars use instanced wheels instead
  function makeMesh(kind, color = PAINT[0]) {
    if (!KINDS[kind]) kind = 'compact';
    const s = KINDS[kind], g = shell(kind, color);
    for (const w of s.wheels) { const m = new THREE.Mesh(wheelGeo, mat); m.position.set(w[0], s.r, w[1]); m.scale.setScalar(s.r); g.add(m); }
    return g;
  }
  function spawn(kind, x, z, h = 0) {
    if (!KINDS[kind]) kind = 'compact';
    const s = KINDS[kind], mesh = shell(kind, PAINT[Math.random() * PAINT.length | 0]);
    const v = { pos: new THREE.Vector3(x, 0, z), h, speed: 0, hp: s.hp, kind, name: s.name, mesh, driver: null, radius: (s.hw + s.hl) / 2, halfW: s.hw, halfL: s.hl, dead: false, maxSpeed: s.max,
      spec: s, vx: 0, vz: 0, steer: 0, spin: 0, roll: 0, pitch: 0, rollV: 0, pitchV: 0, by: 0, byV: 0, drift: 0, slip: 0, loose: 0, boost: 0, brk: 0, scrT: 0, wait: 0, jam: 0, dodge: 0, tries: 0, ahead: null, role: 0, wheelA: 0, burn: 0, deadT: 0, byPlayer: false, puffT: 0, skidT: 0, hitT: 0,
      from: 0, to: 0, next: -1, gap: 99, think: Math.random() * 0.12, stuck: 0, ignore: 0, back: 0, panic: 0, direct: false, deployed: false, cruise: 9 + Math.random() * 4 };
    mesh.position.copy(v.pos); mesh.rotation.y = h; scene.add(mesh); list.push(v);
    return v;
  }
  function removeAt(i) { scene.remove(list[i].mesh); list.splice(i, 1); }

  // ---------- effects ----------
  function puff(x, y, z, vy, life, size, hex) {
    const o = pi * 8; pd[o] = x; pd[o + 1] = y; pd[o + 2] = z; pd[o + 3] = (Math.random() - 0.5) * 1.6; pd[o + 4] = vy; pd[o + 5] = life; pd[o + 6] = life; pd[o + 7] = size;
    puffs.setColorAt(pi, COL.set(hex)); puffs.instanceColor.needsUpdate = true; pi = (pi + 1) % PN;
  }
  function updatePuffs(dt) {
    Q.identity();
    for (let i = 0; i < PN; i++) {
      const o = i * 8; if (pd[o + 5] <= 0) continue;
      pd[o + 5] -= dt; pd[o] += pd[o + 3] * dt; pd[o + 1] += pd[o + 4] * dt;
      const k = Math.max(0, pd[o + 5] / pd[o + 6]);
      M.compose(V.set(pd[o], pd[o + 1], pd[o + 2]), Q, S.setScalar(pd[o + 7] * Math.min(1, k * 1.6) * (1.6 - k)));
      puffs.setMatrixAt(i, M);
    }
    puffs.instanceMatrix.needsUpdate = true;
  }
  function skid(v) {
    const f = Math.sin(v.h), c = Math.cos(v.h), b = v.halfL * 0.62;
    Q.setFromEuler(E.set(0, Math.atan2(v.vx, v.vz), 0)); S.set(1, 1, 1);
    for (let s = -1; s < 2; s += 2) {
      skidLife[si] = 7; V.set(v.pos.x - f * b + c * s * v.halfW * 0.85, 0.07, v.pos.z - c * b - f * s * v.halfW * 0.85);
      skids.setMatrixAt(si, M.compose(V, Q, S)); si = (si + 1) % SK; skids.count = Math.max(skids.count, si || SK);
      if (Math.random() < 0.7) puff(V.x, 0.3, V.z, 1 + Math.random(), 0.55 + Math.random() * 0.4, 0.7 + Math.min(1, Math.abs(v.slip) * 0.07), 0xcfe0f5);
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
    v.hp -= dmg; if (byPlayer) { v.byPlayer = true; v.panic = 6; }
    if (v.hp <= 0 && !v.burn) {
      v.hp = 0; v.burn = 3.6;
      if (v.driver === 'player') G.toast?.('ENGINE ON FIRE. Get out before exit code 137.');
    }
  }
  function explode(v) {
    v.dead = true; v.hp = 0; v.deadT = 0; v.vx = v.vz = 0; v.spin = Math.random() * 6 - 3;
    v.mesh.userData.body.material = wreckMat; if (v.mesh.userData.bar) v.mesh.userData.bar.visible = false;
    const mine = G.player.car === v; v.driver = null;
    G.combat?.blast?.(v.pos.x, 1, v.pos.z, 7, 85, v.byPlayer);
    if (v.byPlayer) G.addHeat?.(v.kind === 'mod' ? 0.7 : 0.35);
    if (mine) { G.audio?.engine?.(null); if (!G.player.dead) G.hurtPlayer?.(100, 'The OOM killer picked your car'); }
  }
  function crash(v, imp, byPlayer, x, z) { // x, z = contact point
    if (imp < 3) return;
    v.byV += Math.min(2.4, imp * 0.13); v.rollV += (Math.random() - 0.5) * Math.min(5, imp * 0.3); v.pitchV += Math.min(1.6, imp * 0.07);
    if (v.driver === 'player') G.shake = Math.min(1.3, (G.shake || 0) + imp * 0.03);
    if (imp < 6) return;
    hit(v, (imp - 6) * 2.2 / v.spec.tough, byPlayer);
    if (v.driver === 'player' && imp > 20) G.hurtPlayer?.((imp - 20) * 0.9, 'Kernel panic at high speed');
    if (near(v) < 45) { G.audio?.play?.('hit', clamp(imp / 26, 0.15, 1)); G.combat?.sparks?.(V.set(x, 0.7, z), AMB, Math.min(18, 4 + imp | 0)); }
  }

  // ---------- one physics step shared by every driver ----------
  function drive(v, throttle, steer, hand, dt) {
    const s = v.spec, max = v.maxSpeed, mine = v.driver === 'player', slide = v.loose > 0;
    v.loose -= dt; v.boost -= dt;
    v.steer += (steer - v.steer) * Math.min(1, dt * (mine ? 12 : 9));
    let f = Math.sin(v.h), c = Math.cos(v.h), vf = v.vx * f + v.vz * c, vl = -v.vx * c + v.vz * f;
    const a = Math.abs(vf), sp = Math.hypot(vf, vl);
    // the handbrake opens a drift; after release the tyres bite again over half a second
    v.drift = hand && sp > 7 && Math.abs(steer) > 0.25 ? 1 : Math.max(0, v.drift - dt * (hand ? 0.8 : 2.2));
    const deep = v.drift > 0 ? clamp((-v.steer * vl / Math.max(sp, 1) - 0.55) / 0.35, 0, 1) : 0; // holds the angle, no spin-outs
    const yaw = -v.steer * s.turn * Math.min(1, (v.drift > 0 ? sp : a) / 6) * (1 - (mine ? 0.58 : 0.5) * Math.min(1, sp / max))
      * (1 + 0.55 * v.drift) * (1 - deep) * (vf < 0 && !v.drift ? -1 : 1);
    v.h = wrap(v.h + (yaw + v.spin) * dt); v.spin *= Math.exp(-(slide ? 1.8 : 4) * dt);
    f = Math.sin(v.h); c = Math.cos(v.h); vf = v.vx * f + v.vz * c; vl = -v.vx * c + v.vz * f;
    const was = vf, top = max * (v.boost > 0 ? 1.15 : 1), r = clamp(vf / top, 0, 1);
    if (throttle > 0) vf += (vf < -0.5 ? 28 : s.acc * (v.driver === 'ai' ? 1 - r : 1.25 * (1 - r * r)) * (v.boost > 0 ? 1.6 : 1) * (hand ? 0.45 : 1)) * throttle * dt;
    else if (throttle < 0) {
      if (vf > 0.6) vf = Math.max(0, vf + 29 * throttle * dt);
      else if (v.driver === 'ai' && v.back <= 0) vf *= Math.exp(-8 * dt);
      else vf = Math.max(-11, vf + s.acc * 0.8 * throttle * dt);
    } else vf *= Math.exp(-(v.driver ? 0.45 : 1.6) * dt);
    if (vf > top) vf -= (vf - top) * 1.5 * dt;
    if (hand) { const d = (2 + 14 * (1 - Math.min(1, Math.abs(steer) * 2.5)) * (1 - 0.8 * v.drift)) * dt; vf -= clamp(vf, -d, d); }
    const grip = v.dead ? 3 : slide ? 1.3 : s.grip * (mine ? 1.5 : 1) * (1 - v.drift) + 1.25 * v.drift, keep = Math.exp(-grip * dt);
    if (mine && vf > 2 && vf < top) vf += Math.abs(vl) * (1 - keep) * 0.1; // corners do not eat all the speed
    vl *= keep; v.slip = vl;
    v.vx = f * vf - c * vl; v.vz = c * vf + f * vl; v.speed = vf;
    v.pos.x += v.vx * dt; v.pos.z += v.vz * dt;
    // looks: springs for lean, squat, dive and bounce, brake lamps, wheel spin
    v.rollV += ((clamp(yaw * vf * 0.0058, -0.17, 0.17) - v.roll) * 95 - v.rollV * 8) * dt; v.roll = clamp(v.roll + v.rollV * dt, -0.3, 0.3);
    v.pitchV += ((clamp(-(vf - was) / Math.max(dt, 0.001) * 0.004, -0.09, 0.11) - v.pitch) * 95 - v.pitchV * 8) * dt; v.pitch = clamp(v.pitch + v.pitchV * dt, -0.18, 0.18);
    v.byV += (-v.by * 150 - v.byV * 7) * dt; v.by = clamp(v.by + v.byV * dt, -0.1, 0.3);
    v.brk += ((hand || (throttle < -0.05 && was > 0.6) || (v.driver === 'ai' && a < 0.6) ? 1 : 0) - v.brk) * Math.min(1, dt * 14);
    const launch = mine && throttle > 0.85 && vf >= 0 && vf < 6;
    v.wheelA = (v.wheelA + (hand ? vf * 0.15 : vf + (launch ? 16 : 0)) / s.r * dt) % 6.28319;
    if ((mine || slide) && !v.dead && s.wheels.length && (Math.abs(vl) > 4.6 || (hand && a > 6) || launch) && (v.skidT -= dt * (sp + 4)) <= 0) { v.skidT = 0.9; skid(v); }
  }
  function walls(v) {
    const w = G.world; if (!w?.collide) return;
    const off = v.halfL - v.halfW;
    for (let e = 1; e > -2; e -= 2) {
      const px = v.pos.x + Math.sin(v.h) * off * e, pz = v.pos.z + Math.cos(v.h) * off * e;
      V.set(px, 0, pz); if (!w.collide(V, v.halfW)) continue;
      let nx = V.x - px, nz = V.z - pz; const d = Math.hypot(nx, nz); if (d < 1e-4) continue;
      v.pos.x += nx; v.pos.z += nz; nx /= d; nz /= d;
      const vn = v.vx * nx + v.vz * nz;
      if (vn < 0) {
        v.vx -= nx * vn * 1.25; v.vz -= nz * vn * 1.25;
        v.spin = clamp(v.spin + e * (nx * Math.cos(v.h) - nz * Math.sin(v.h)) * -vn * 0.12, -2.5, 2.5);
        crash(v, -vn, false, px - nx * v.halfW, pz - nz * v.halfW);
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
    const mine = a.driver === 'player' || b.driver === 'player';
    const ma = a.spec.mass * (a.driver === 'player' ? 1.35 : 1), mb = b.spec.mass * (b.driver === 'player' ? 1.35 : 1), t = ma + mb;
    a.pos.x -= nx * best * mb / t; a.pos.z -= nz * best * mb / t; b.pos.x += nx * best * ma / t; b.pos.z += nz * best * ma / t;
    if (mine) { missAt = 0; missCd = Math.max(missCd, G.time + 1); }
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (rel <= 0) return;
    const j = rel * (mine ? 1.55 : 1.3), sk = mine ? 0.24 : 0.16;
    a.vx -= nx * j * mb / t; a.vz -= nz * j * mb / t; b.vx += nx * j * ma / t; b.vz += nz * j * ma / t;
    a.spin = clamp(a.spin - ea * (nx * Math.cos(a.h) - nz * Math.sin(a.h)) * j * sk * mb / t, -5, 5);
    b.spin = clamp(b.spin + eb * (nx * Math.cos(b.h) - nz * Math.sin(b.h)) * j * sk * ma / t, -5, 5);
    const hx = a.pos.x + Math.sin(a.h) * oa * ea + nx * a.halfW, hz = a.pos.z + Math.cos(a.h) * oa * ea + nz * a.halfW;
    crash(a, rel * 1.4 * mb / t + 1, b.driver === 'player', hx, hz); crash(b, rel * 1.4 * ma / t + 1, a.driver === 'player', hx, hz);
    if (!mine) return;
    const o = a.driver === 'player' ? b : a, mod = o.driver === 'mod';
    if (rel > 5) { o.loose = Math.min(1.1, rel * 0.055) * (mod ? 0.5 : 1); if (!mod) o.panic = 4; } // tyres let go: it slides and spins away
    if (mod && rel > (o.role % 4 ? 8 : 4)) o.back = o.role % 4 ? 0.5 : 1.3 + Math.random() * 0.6; // the rammer drops back and comes again, flankers stay close
    if (rel > 9 && !o.dead && o.driver) G.addHeat?.(mod ? 0.12 : 0.07);
  }
  function bodies(v) {
    const a = Math.abs(v.speed), P = G.player, ppl = G.people?.list, mine = v.driver === 'player';
    if (ppl) for (let i = 0; i < ppl.length; i++) {
      const p = ppl[i]; if (!p || p.dead) continue;
      const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z; if (dx * dx + dz * dz > 20) continue;
      local(v, p.pos.x, p.pos.z);
      if (Math.abs(LF) > v.halfL + 0.4 || Math.abs(LS) > v.halfW + 0.4) continue;
      if (a <= 5) shove(v, p.pos, 0.4); // people.js handles faster impacts
    }
    if (!P.car && !P.dead) {
      local(v, P.pos.x, P.pos.z);
      if (Math.abs(LF) < v.halfL + 0.5 && Math.abs(LS) < v.halfW + 0.5 && P.pos.y < 1.6) {
        if (a > 5 && G.time > v.hitT) { v.hitT = G.time + 0.8; P.vel.x += v.vx * 0.7; P.vel.z += v.vz * 0.7; G.hurtPlayer?.(a * 2, v.kind === 'mod' ? 'Moderated by a bumper' : 'Hit by traffic. Packet lost.'); }
        local(v, P.pos.x, P.pos.z); shove(v, P.pos, 0.5);
      }
    }
    if (mine && G.remotes) for (const [id, r] of G.remotes) {
      if (!r?.pos) continue;
      const q = r.inCar ? 1.5 : 0.5; local(v, r.pos.x, r.pos.z);
      if (Math.abs(LF) > v.halfL + q || Math.abs(LS) > v.halfW + q) continue;
      if (a > 4 && G.time > v.hitT) { v.hitT = G.time + 0.6; G.hitRemote?.(id, r.inCar ? a * 0.8 : a * 2.5); G.audio?.play?.('hit', 0.7); }
      if (r.inCar) { const dx = v.pos.x - r.pos.x, dz = v.pos.z - r.pos.z, d = Math.hypot(dx, dz) || 1; v.pos.x += dx / d * 0.25; v.pos.z += dz / d * 0.25; v.vx = v.vx * 0.7 + dx / d * 2; v.vz = v.vz * 0.7 + dz / d * 2; }
    }
  }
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
  function follow(v, target) {
    const N = G.world.nodes, a = N[v.from], b = N[v.to], n = N[v.next];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
    const t = (v.pos.x - a.x) * ux + (v.pos.z - a.z) * uz, rem = len - t, look = 5 + Math.abs(v.speed) * 0.45, off = v.dodge > 0 ? 0.2 : LANE;
    const ex = n.x - b.x, ez = n.z - b.z, side = (-ex * uz + ez * ux) / (Math.hypot(ex, ez) || 1); // >0 = right turn next
    steerTo(v, a.x + ux * (t + look) - uz * off, a.z + uz * (t + look) + ux * off);
    if (rem < 19 && Math.abs(side) > 0.4) target = Math.min(target, 7);
    if (Math.abs(DIFF) > 0.5) target = Math.min(target, 6);
    if (rem < (side > 0.4 ? 9 : 3.5)) lane(v, v.to, v.next);
    return target;
  }
  function scan(v) { // free distance ahead
    const reach = Math.abs(v.speed) * 1.1 + 7; v.gap = 99; v.ahead = null;
    const test = (x, z, r) => { local(v, x, z); const g = LF - v.halfL - r; if (LF > 0 && g < reach && Math.abs(LS) < v.halfW + r + 0.35 && g < v.gap) v.gap = g; };
    if (!G.player.car) test(G.player.pos.x, G.player.pos.z, 0.5);
    if (v.ignore <= 0) for (const o of list) if (o !== v && (Math.cos(o.h - v.h) > -0.4 || Math.abs(o.speed) < 1)) { const g = v.gap; test(o.pos.x, o.pos.z, Math.abs(Math.cos(o.h - v.h)) > 0.7 ? o.halfL * 0.85 : o.halfW); if (v.gap < g) v.ahead = o; }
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
    if ((v.think -= dt) <= 0) { v.think = 0.12; scan(v); }
    v.ignore -= dt; v.panic -= dt; v.dodge -= dt;
    v.jam = Math.abs(v.speed) < 1 ? v.jam + dt : Math.max(0, v.jam - dt * 3); // populate() recycles jammed cars out of view
    let target = follow(v, v.panic > 0 ? 19 : v.cruise); if (v.dodge > 0) target = Math.min(target, 6);
    const free = Math.max(0, (v.gap - 2) * 1.3), held = free < 1;
    if (v.panic <= 0) target = Math.min(target, free);
    speedTo(v, target);
    if (held && v.panic <= 0) {
      v.wait += dt;
      if (v.wait > 1.8 && hornT <= 0 && near(v) < 35) { hornT = 4 + Math.random() * 5; G.audio?.play?.('horn', 0.25); }
      const o = v.ahead, queued = o && o.driver === 'ai' && o.wait > 0.3 && Math.cos(o.h - v.h) > 0.7;
      if (!queued && v.wait > 1.2 + v.cruise * 0.2) { v.wait = 0; v.back = 0.7; v.dodge = 4.5; v.ignore = 1.2; } // blocked: back up, then drive around it
      else if (v.wait > 9) { v.wait = 0; v.ignore = 2; }
    } else v.wait = 0;
    if (unstick(v, dt, !held || v.panic > 0) && ++v.tries % 2 === 0) calm(v); // second try: take another road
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
    } else if (field && N[v.to]) {
      const n = N[v.to], nd = Math.hypot(n.x - v.pos.x, n.z - v.pos.z);
      if ((nd < 9 || d < 25) && field[v.to] === 0) steerTo(v, P.pos.x, P.pos.z); else steerTo(v, n.x, n.z);
      if (nd < 32) target = 13;
      if (nd < 9) { const L = n.links; for (let k = 0; k < L.length; k++) if (field[L[k]] < field[v.to]) { v.to = L[k]; break; } }
    }
    if (Math.abs(DIFF) > 0.9) target = Math.min(target, 9);
    speedTo(v, target); unstick(v, dt, target > 3);
  }
  function calm(v) { const n = G.world.nearestNode(v.pos.x, v.pos.z); lane(v, n, pick(-1, n)); v.chasing = false; }

  // ---------- population ----------
  function roadSpot(kind, minD, maxD, hidden) {
    const N = G.world?.nodes; if (!N?.length || list.length >= MAXCARS) return null;
    for (let tries = 0; tries < 14; tries++) {
      const a = Math.random() * N.length | 0, L = N[a].links; if (!L.length) continue;
      const b = L[Math.random() * L.length | 0], dx = N[b].x - N[a].x, dz = N[b].z - N[a].z, len = Math.hypot(dx, dz) || 1, t = 0.2 + Math.random() * 0.5;
      const x = N[a].x + dx * t - dz / len * LANE, z = N[a].z + dz * t + dx / len * LANE, d = Math.hypot(x - G.player.pos.x, z - G.player.pos.z);
      if (d < minD || d > maxD || (hidden && seen(x, z)) || list.some(o => Math.abs(o.pos.x - x) + Math.abs(o.pos.z - z) < 12)) continue;
      const v = spawn(kind, x, z, Math.atan2(dx, dz)); lane(v, a, b);
      return v;
    }
    return null;
  }
  function populate() {
    let ai = 0, mods = 0; const heat = G.player.heat || 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const v = list[i], d = near(v), hid = !seen(v.pos.x, v.pos.z);
      if (v.driver !== 'player' && G.player.car !== v && ((d > FAR && hid) || d > 230 || (v.dead && (v.deadT > 25 || (v.deadT > 9 && hid))) || (v.driver === 'mod' && heat < 2 && hid && d > 45) || (v.driver === 'ai' && v.jam > 6 && hid && d > 22))) { removeAt(i); continue; }
      if (v.driver === 'ai') ai++; else if (v.driver === 'mod' && !v.burn) mods++;
    }
    const TRAFFIC = DENSITY[G.crowd ?? 4];
    for (let i = list.length - 1; i >= 0 && ai > TRAFFIC; i--) {
      const v = list[i];
      if (v.driver === 'ai' && (!G.running || !seen(v.pos.x, v.pos.z))) { removeAt(i); ai--; }
    }
    for (let n = first ? TRAFFIC : 8; n > 0 && ai < TRAFFIC; n--) {
      const v = roadSpot(MIX[Math.random() * MIX.length | 0], first ? 18 : 60, FAR - 10, !first);
      if (v) { v.driver = 'ai'; v.vx = Math.sin(v.h) * 8; v.vz = Math.cos(v.h) * 8; ai++; }
    }
    first = false;
    const want = heat >= 2 && !G.player.dead ? Math.min(3, Math.floor(heat) - 1) : 0;
    if (mods < want && modT <= 0) { const v = roadSpot('mod', 50, 130, true); if (v) { v.driver = 'mod'; modT = 2.2; } }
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
    v.driver = 'player'; v.back = v.stuck = v.loose = v.drift = v.boost = v.dodge = v.jam = 0; dT = dM = topT = missAt = 0; G.player.car = v; G.audio?.play?.('door', 0.8);
  }
  function release(v) {
    if (!v) return;
    if (v.driver === 'player') v.driver = null;
    v.steer = 0; G.audio?.engine?.(null); G.audio?.play?.('door', 0.6);
  }

  function update(dt) {
    if (!(dt > 0)) return;
    const P = G.player, I = G.input, ready = !!G.world?.nodes?.length, heat = P.heat || 0;
    G.camera.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
    popT -= dt; modT -= dt; fieldT -= dt; sirenT -= dt; hornT -= dt;
    if (ready && popT <= 0) { popT = 0.3; populate(); }
    if (ready && heat >= 2 && fieldT <= 0) { fieldT = 0.6; buildField(0, P.pos.x, P.pos.z); buildField(1, P.pos.x + P.vel.x * 3, P.pos.z + P.vel.z * 3); }
    let siren = 999; modN = 0;
    for (let i = 0; i < list.length; i++) {
      const v = list[i]; thr = 0; st = 0; let hand = false;
      if (v.driver === 'mod' && !v.burn) v.role = modN++;
      if (v.driver === 'player') {
        if (P.car !== v) v.driver = null; // main dropped the car without release()
        else if (!P.dead) { const my = I.my || 0, mx = clamp(I.mx || 0, -1, 1); thr = Math.abs(my) < 0.15 ? 0 : clamp(my * 1.4, -1, 1); st = mx * (0.65 + 0.35 * Math.abs(mx)); hand = !!I.brake; if (I.horn) { G.audio?.play?.('horn', 0.8); G.people?.scare?.(v.pos.x, v.pos.z, 9); } }
      } else if (ready && v.driver && !v.burn && v.loose <= 0) {
        if (v.back > 0) { v.back -= dt; if (v.driver === 'mod') steerTo(v, P.pos.x, P.pos.z); else follow(v, 5); thr = -1; st = Math.abs(DIFF) < 0.3 ? (i & 1 ? 0.6 : -0.6) : -st; }
        else if (v.driver === 'mod' && heat >= 2 && !P.dead) { law(v, dt); siren = Math.min(siren, near(v)); }
        else { if (v.chasing) calm(v); civ(v, dt); }
      }
      drive(v, thr, st, hand, dt); walls(v); bodies(v);
      // damage states
      if (v.dead) v.deadT += dt;
      else if (v.burn) { v.burn -= dt; if (v.burn <= 0) { v.burn = 0; explode(v); } }
      if ((v.burn || (v.dead ? v.deadT < 8 : v.hp < v.spec.hp * 0.4)) && (v.puffT -= dt) <= 0 && near(v) < 90) {
        v.puffT = v.burn ? 0.05 : 0.14; const e = v.halfL * 0.65, r = Math.random();
        puff(v.pos.x + Math.sin(v.h) * e, 1, v.pos.z + Math.cos(v.h) * e, 2.2 + r, 0.9, 0.9, v.burn || v.dead ? (r < 0.4 ? 0xff7a1f : r < 0.7 ? 0xffc83a : 0x2c2a33) : 0x565a6b);
      }
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) pair(list[i], list[j]);
    if (P.car && P.car.driver === 'player' && !P.dead) score(P.car, dt);
    if (siren < 120 && sirenT <= 0) { sirenT = 1.6; G.audio?.play?.('siren', clamp(1 - siren / 120, 0.08, 0.6)); }
    // sync visuals after all pushes
    const flash = (G.time * 6 | 0) & 1; let w = 0, b = 0, n = 0;
    for (let i = 0; i < list.length; i++) {
      const v = list[i], m = v.mesh, body = m.userData.body, s = v.spec, f = Math.sin(v.h), c = Math.cos(v.h);
      m.position.copy(v.pos); m.rotation.y = v.h;
      body.rotation.set(v.pitch, 0, v.roll); body.position.y = v.dead ? -0.16 : v.by + (s.wheels.length ? Math.sin((v.pos.x + v.pos.z) * 1.3) * Math.min(0.022, Math.abs(v.speed) * 0.0008) : 0.08 + Math.sin(G.time * 4 + i) * 0.05);
      if (m.userData.bar) m.userData.bar.geometry = bars[v.driver === 'mod' && heat >= 2 ? flash : 0];
      if (!m.visible) continue;
      S.setScalar(s.r);
      for (let k = 0; k < s.wheels.length && w < MAXCARS * 6; k++) {
        const x = s.wheels[k][0], z = s.wheels[k][1];
        Q.setFromEuler(E.set(v.wheelA, v.h - (z > 0 ? v.steer * 0.45 : 0), 0));
        wheels.setMatrixAt(w++, M.compose(V.set(v.pos.x + c * x + f * z, s.r, v.pos.z - f * x + c * z), Q, S));
      }
      if (v.driver && !v.burn && b < MAXCARS) {
        const o = v.halfL + 5.4; Q.setFromEuler(E.set(0, v.h, 0));
        beams.setMatrixAt(b++, M.compose(V.set(v.pos.x + f * o, 0.09, v.pos.z + c * o), Q, S.set(1, 1, 1)));
        if (near(v) < 120) {
          const y = LAMP[v.kind] + v.by, lx = Math.min(v.halfW, 1.05) - 0.27, zf = v.halfL + 0.12, kb = v.brk;
          for (let e = -1; e < 2; e += 2) n = glow(n, v.pos.x + f * zf + c * lx * e, y, v.pos.z + c * zf - f * lx * e, 1.5, WARM, 0.8);
          Q.setFromEuler(E.set(0, v.h + Math.PI, 0));
          for (let e = -1; e < 2; e += 2) n = glow(n, v.pos.x - f * zf + c * lx * e, y, v.pos.z - c * zf - f * lx * e, 0.8 + kb * 1.1, RED, 0.45 + kb * 0.9);
          Q.setFromEuler(E.set(-Math.PI / 2, 0, 0));
          if (kb > 0.1) n = glow(n, v.pos.x - f * (zf + 1), 0.1, v.pos.z - c * (zf + 1), 5, RED, kb * 0.5);
          if (v.driver === 'mod' && heat >= 2) n = glow(n, v.pos.x, 0.11, v.pos.z, 9, flash ? VIO : 0xffffff, flash ? 0.9 : 0.35);
        }
      }
    }
    wheels.count = w; beams.count = b; wheels.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    glows.count = n; glows.instanceMatrix.needsUpdate = glows.instanceColor.needsUpdate = true;
    updatePuffs(dt); fadeSkids(dt);
    const mine = P.car;
    if (mine && mine.driver === 'player') {
      P.pos.copy(mine.pos); P.h = mine.h; P.vel?.set(mine.vx, 0, mine.vz);
      G.audio?.engine?.(clamp(Math.abs(mine.speed) / mine.maxSpeed, 0, 1));
    }
  }
  return { list, spawn, nearest, hit, takeOver, release, makeMesh, update };
}
