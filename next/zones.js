// SLOP CITY zones: fairground, container yard, fuel station and the neon street. world.js leaves these blocks empty, see EMPTY there.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

const FAIR = [-72, -72], YARD = [72, 72], FUEL = [0, 72], NEON = [72, 0], HP = Math.PI / 2;
const SIDE = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const PINK = '#ff3d9a', CYAN = '#3fe6ff', LIME = '#7dff6a', GOLD = '#ffc83d', LILA = '#b07bff', RED = '#ff4a3a';
const SIGNS = [['NULL POINTER FAIR', GOLD], ['DROP TABLE DRINKS', PINK], ['HOT RELOAD', RED], ['ROOT ACCESS', LIME], ['24/7 UPTIME', CYAN], ['NOODLES 0x80', GOLD], ['PIXEL ARCADE', LILA], ['KARAOKE.EXE', PINK],
  ['OVERCLOCK FUEL', RED], ['1M TOKENS  $0.14', LIME], ['NO SMOKING. NO FORKING.', GOLD], ['STACK SIDING', CYAN], ['PACKET LINES', 0], ['NPM FREIGHT', 0], ['COLD STORAGE', 0], ['', 1]]; // 0 = plain letters without a board, 1 = white
const TUBES = [0xff2a8a, 0x20d8ff, 0x9a4bff, 0xffb020, 0x30ff80];
// x, z, turned, height of the stack; the lanes between them are wide enough for a car
const STACKS = [[-17, -20, 0, 2], [-9, -20, 0, 3], [10, -20, 0, 2], [19, -18, 1, 1], [-20, -9, 1, 2], [-8, -10, 0, 1], [4, -11, 1, 2], [14, -8, 0, 3], [-14, 0, 0, 2], [20, 3, 1, 2], [8, 1, 0, 1],
  [-20, 10, 1, 1], [-9, 9, 1, 3], [2, 10, 0, 2], [14, 12, 1, 2], [-17, 20, 0, 2], [-4, 20, 0, 1], [10, 20, 0, 3], [20, 19, 1, 1]];

export function createZones(G) {
  const W = G.world, X = G.scene;
  let seed = 7;
  const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, any = a => a[r() * a.length | 0]; // the same for every player

  // ---------- one texture for all signs ----------
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = 1024;
  SIGNS.forEach(([text, c], i) => {
    const x = (i & 1) * 512, y = (i >> 1) * 128;
    if (c === 1) { g.fillStyle = '#fff'; g.fillRect(x, y, 512, 128); return; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 62px "Arial Narrow", Arial, sans-serif';
    if (c) {
      g.fillStyle = '#0a0a10'; g.fillRect(x, y, 512, 128);
      g.strokeStyle = c; g.lineWidth = 5; g.strokeRect(x + 12, y + 12, 488, 104);
      g.shadowColor = c; g.shadowBlur = 22; g.fillStyle = c; g.fillText(text, x + 256, y + 68, 450); g.shadowBlur = 0;
      g.globalAlpha = 0.55; g.fillStyle = '#fff'; g.fillText(text, x + 256, y + 68, 450); g.globalAlpha = 1;
    } else { g.fillStyle = '#fff'; g.fillText(text, x + 256, y + 66, 480); }
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;

  // ---------- shapes ----------
  const col = new THREE.Color();
  const paint = (geo, hex, k = 1) => {
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
    col.set(hex).multiplyScalar(k);
    const n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    return geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  const box = (w, h, d, x, y, z, hex, yaw = 0, k = 1) => paint(new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z), hex, k); // y = middle
  const UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  const rod = (a, b, rad, hex, k = 1, n = 6) => {
    A.set(...a); B.set(...b); D.subVectors(B, A);
    const len = D.length();
    return paint(new THREE.CylinderGeometry(rad, rad, len, n).applyQuaternion(Q.setFromUnitVectors(UP, D.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex, k);
  };
  const plain = geo => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 0.06); return geo; }; // the white field
  const board = (id, w, h, x, y, z, yaw, k = 1.6, roll = 0) => {
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, ((id & 1) + uv.getX(i)) / 2, 1 - ((id >> 1) + 1 - uv.getY(i)) / 8);
    return paint(geo.rotateZ(roll).rotateY(yaw).translate(x, y, z), 0xffffff, k);
  };
  const solid = [], light = [], letters = [], floor = []; // painted things, things that shine, letters on containers, coloured light on the ground
  const mg = W.mapCanvas?.getContext('2d'), S = 512 / (2 * W.half);
  function block(x, z, w, d, hex = '#262b32') { // solid for everybody, and drawn on the small map
    W.solid(x, z, w, d);
    if (mg) { mg.fillStyle = hex; mg.fillRect((x - w / 2 + W.half) * S, (z - d / 2 + W.half) * S, w * S, d * S); }
  }
  const shine = (x, z, size, hex) => floor.push(paint(new THREE.PlaneGeometry(size, size).rotateX(-HP).translate(x, 0.05, z), hex));
  const lamp = (x, y, z, hex) => W.addLamp?.({ x, y, z, color: new THREE.Color(hex) });
  const bulb = (x, y, z, hex, size = 0.09, k = 3) => light.push(plain(paint(new THREE.OctahedronGeometry(size, 0), hex, k)));
  const bulbAt = (x, y, z, hex, size = 0.09, k = 3) => { bulb(0, 0, 0, hex, size, k); light[light.length - 1].translate(x, y, z); };
  const string = (a, b, sag, n) => { for (let i = 0; i <= n; i++) { const t = i / n; bulbAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t, TUBES[i % 5]); } };

  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  const neon = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true });
  const add = (parts, mat, parent = X, shadow = true) => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = m.receiveShadow = shadow; parent.add(m); return m; };

  // ---------- fairground ----------
  const [fx, fz] = FAIR, wheel = new THREE.Group(), hub = [fx - 5, 15.6, fz - 5], R = 13, N = 12;
  const frame = new THREE.Group(); frame.position.set(...hub); frame.rotation.y = Math.PI / 4; X.add(frame); frame.add(wheel);
  {
    const p = [], l = [];
    for (const e of [-1, 1]) {
      p.push(paint(new THREE.TorusGeometry(R, 0.14, 6, 48).translate(0, 0, e), 0xe8e4dc), paint(new THREE.TorusGeometry(R * 0.62, 0.08, 5, 36).translate(0, 0, e), 0xc8433a));
      for (let i = 0; i < N; i++) { const a = i / N * 6.283; p.push(rod([0, 0, e * 0.6], [Math.cos(a) * R, Math.sin(a) * R, e], 0.06, i & 1 ? 0xc8433a : 0xe8e4dc)); }
      for (let i = 0; i < 72; i++) { const a = i / 72 * 6.283; l.push(plain(paint(new THREE.OctahedronGeometry(0.2, 0).translate(Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1), e * 1.15), TUBES[(i / 6 | 0) % 5], 3))); }
      for (let i = 0; i < N; i++) for (let q = 2; q < 9; q++) { const a = i / N * 6.283; l.push(plain(paint(new THREE.OctahedronGeometry(0.12, 0).translate(Math.cos(a) * R * q / 9, Math.sin(a) * R * q / 9, e * 1.05), i & 1 ? 0xffd9a0 : 0xff5a8a, 2.4))); }
    }
    p.push(paint(new THREE.CylinderGeometry(0.9, 0.9, 2.6, 16).rotateX(HP), 0x30343c));
    for (let i = 0; i < N; i++) { const a = i / N * 6.283; p.push(rod([Math.cos(a) * R, Math.sin(a) * R, -1], [Math.cos(a) * R, Math.sin(a) * R, 1], 0.07, 0x30343c)); }
    add(p, cloth, wheel); add(l, neon, wheel, false);
    const legs = [];
    for (const e of [-1, 1]) for (const s of [-1, 1]) legs.push(rod([0, 0, e * 1.7], [s * 6.5, -hub[1], e * 2.6], 0.24, 0xd8d4cc, 1, 10));
    legs.push(rod([0, 0, -1.9], [0, 0, 1.9], 0.35, 0x30343c, 1, 12), box(15, 0.5, 6.4, 0, 0.25 - hub[1], 0, 0x5a4636));
    add(legs, cloth, frame);
    for (const s of [-1, 1]) for (const q of [-3, 0, 3]) block(hub[0] + s * 4.6 + q * 0.7, hub[2] - s * 4.6 + q * 0.7, 2.4, 2.4, '#8a5a3a');
  }
  const cabins = new THREE.InstancedMesh(mergeGeometries([ // 0,0,0 is where it hangs
    paint(new THREE.CylinderGeometry(0.95, 0.7, 0.85, 10, 1).translate(0, -1.65, 0), 0xffffff), paint(new THREE.ConeGeometry(1.15, 0.5, 10).translate(0, -0.05, 0), 0xffffff, 0.75),
    ...[0, 1, 2, 3].map(i => rod([Math.cos(i * HP) * 0.8, -1.3, Math.sin(i * HP) * 0.8], [Math.cos(i * HP) * 0.8, -0.2, Math.sin(i * HP) * 0.8], 0.035, 0x40444c))]), cloth, N);
  cabins.castShadow = true; cabins.frustumCulled = false; frame.add(cabins);
  for (let i = 0; i < N; i++) cabins.setColorAt(i, col.setHex([0xd83a4a, 0x2f9ad8, 0xe8b030, 0x3aa86a, 0x8a5ad0][i % 5]));

  const carousel = new THREE.Group(); carousel.position.set(fx + 14, 0, fz + 13); X.add(carousel);
  {
    const p = [paint(new THREE.CylinderGeometry(4.6, 4.8, 0.35, 28).translate(0, 0.18, 0), 0x8a3040), paint(new THREE.CylinderGeometry(0.9, 0.9, 3.6, 12).translate(0, 2, 0), 0xe8d9b0), paint(new THREE.CylinderGeometry(5, 5, 0.5, 28, 1, true).translate(0, 3.9, 0), 0xe8d9b0)], l = [];
    for (let i = 0; i < 14; i++) p.push(paint(new THREE.ConeGeometry(5.1, 1.7, 3, 1, true, i / 14 * 6.283, 6.283 / 14).translate(0, 5, 0), i & 1 ? 0xe8e0d0 : 0xb8303c));
    for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283; l.push(plain(paint(new THREE.OctahedronGeometry(0.1, 0).translate(Math.cos(a) * 5.05, 3.9, Math.sin(a) * 5.05), 0xffd080, 3))); }
    for (let i = 0; i < 10; i++) { // horses, more or less
      const a = i / 10 * 6.283, rr = i & 1 ? 2.6 : 3.8, y = 1.25 + (i % 3) * 0.16, c = [0xe8e4dc, 0x6a4630, 0x2a2a30, 0xc89050][i % 4], h = [];
      h.push(box(0.36, 0.42, 1.05, 0, 0, 0, c), box(0.22, 0.62, 0.28, 0, 0.38, 0.5, c), box(0.2, 0.24, 0.5, 0, 0.64, 0.7, c), box(0.08, 0.5, 0.2, 0, 0.45, 0.32, 0x2a1a14), box(0.42, 0.1, 0.42, 0, 0.25, -0.05, 0xc8303c), box(0.07, 0.5, 0.07, 0, -0.05, -0.6, 0x2a1a14));
      for (const s of [-1, 1]) h.push(rod([s * 0.13, -0.15, 0.4], [s * 0.13, -0.6, 0.62], 0.055, c), rod([s * 0.13, -0.15, -0.4], [s * 0.13, -0.6, -0.6], 0.055, c));
      for (const q of h) p.push(q.rotateY(-a).translate(Math.cos(a) * rr, y, Math.sin(a) * rr));
      p.push(rod([Math.cos(a) * rr, 0.3, Math.sin(a) * rr], [Math.cos(a) * rr, 3.8, Math.sin(a) * rr], 0.035, 0xd8b050));
    }
    add(p, cloth, carousel); add(l, neon, carousel, false);
    block(fx + 14, fz + 13, 7, 7, '#8a3a48');
  }
  [[-16, 16, 1], [-5, 19, 5], [17, -14, 6], [17, -4, 7]].forEach(([x, z, id], i) => { // stalls
    const px = fx + x, pz = fz + z, c = [0xb8303c, 0x2f6ab0, 0x2f8a58, 0xb07a20][i], a = i < 2 ? 0 : HP, s = Math.sin(a), k = Math.cos(a), at = (u, y, v) => [px + k * u + s * v, y, pz - s * u + k * v];
    solid.push(box(4.4, 1, 2.6, ...at(0, 0.5, 0), c, a), box(4.6, 0.08, 2.9, ...at(0, 1.03, 0.1), 0xe8dcc0, a), box(4.4, 2.6, 0.12, ...at(0, 1.6, -1.25), 0xe8dcc0, a));
    for (let q = 0; q < 8; q++) solid.push(box(0.6, 0.07, 3.6, ...at(-2.1 + q * 0.6, 3 - 0.02 * (q & 1), 0.2), q & 1 ? 0xe8e0d0 : c, a));
    for (const u of [-2.1, 2.1]) solid.push(rod(at(u, 0, 1.3), at(u, 3, 1.3), 0.05, 0x40444c));
    for (let q = 0; q < 14; q++) solid.push(paint(new THREE.IcosahedronGeometry(0.16 + r() * 0.12, 0).translate(...at(-1.9 + r() * 3.8, 1.25 + r() * 1.2, -0.95)), any([0xe85a7a, 0x5ab0e8, 0xf0c040, 0x7ad07a, 0xc08ae8]))); // prizes
    light.push(board(id, 4, 1, ...at(0, 3.65, 1.4), a));
    for (let q = 0; q < 9; q++) bulbAt(...at(-2.1 + q * 0.525, 2.9, 2), 0xffc880);
    block(px, pz, i < 2 ? 4.4 : 2.6, i < 2 ? 2.6 : 4.4, '#8a6a4a'); shine(...at(0, 0, 2.6).filter((_, q) => q !== 1), 9, 0x8a5a24); lamp(...at(0, 2.7, 1.8), 0x8a6030);
  });
  for (const u of [-5, 5]) { solid.push(box(0.7, 5.6, 0.7, fx + 24.4, 2.8, fz + 3 + u, 0xb8303c)); block(fx + 24.4, fz + 3 + u, 0.8, 0.8); for (let q = 0; q < 9; q++) bulbAt(fx + 24.8, 0.6 + q * 0.6, fz + 3 + u, 0xffd080); }
  light.push(board(0, 10.6, 2.4, fx + 24.8, 6, fz + 3, HP), board(0, 10.6, 2.4, fx + 24, 6, fz + 3, -HP)); solid.push(box(0.6, 2.5, 10.8, fx + 24.4, 6, fz + 3, 0x30343c));
  for (const [a, b] of [[[24, 6, -2], [15, 5.6, 13]], [[24, 6, 8], [15, 5.6, 13]], [[15, 5.6, 13], [-16, 4, 17]], [[17, 4, -14], [24, 6, -2]], [[-16, 4, 17], [-5, 4, 19]]]) string([fx + a[0], a[1], fz + a[2]], [fx + b[0], b[1], fz + b[2]], 0.9, 22);
  shine(hub[0] + 4, hub[2] + 4, 26, 0x6a2a5a); shine(fx + 14, fz + 13, 16, 0x8a6030); lamp(fx + 14, 3.6, fz + 13, 0xc08a48); lamp(hub[0] + 5, 5, hub[2] + 5, 0xb0508a);

  // ---------- container yard ----------
  const [yx, yz] = YARD, HUES = [0x9a3a2a, 0x2a5a8a, 0x3a7a5a, 0xb0802a, 0x6a6e74, 0x7a3a5a, 0xc8c4b8, 0x2f7a84];
  function container(x, y, z, turned, hex, out = solid, marks = letters) {
    const L = 6.06, H = 2.55, WD = 2.44, a = turned ? HP : 0, put = q => q.rotateY(a).translate(x, y, z), raw = (w, h, d, px, py, pz, k = 1) => out.push(put(box(w, h, d, px, py, pz, hex, 0, k)));
    raw(L - 0.12, H - 0.14, WD - 0.16, 0, H / 2, 0, 0.8);
    for (let i = 0; i < 17; i++) for (const e of [-1, 1]) raw(0.17, H - 0.3, 0.05, -2.75 + i * 0.344, H / 2, e * (WD / 2 - 0.055)); // ribs
    for (const e of [-1, 1]) { raw(L, 0.14, 0.14, 0, 0.07, e * (WD / 2 - 0.07), 0.7); raw(L, 0.12, 0.12, 0, H - 0.06, e * (WD / 2 - 0.06), 0.9); for (const q of [-1, 1]) raw(0.16, H, 0.16, q * (L / 2 - 0.08), H / 2, e * (WD / 2 - 0.08), 0.75); }
    for (const q of [-0.8, -0.3, 0.3, 0.8]) out.push(put(box(0.05, H - 0.4, 0.05, L / 2 - 0.03, H / 2, q, 0xb8bcc0))); // door bars
    const id = 12 + (r() * 3 | 0);
    for (const e of [0, Math.PI]) marks.push(put(board(id, 3.4, 0.85, 0, 1.55, 0, 0, 0.85).translate(0, 0, WD / 2 + 0.01).rotateY(e)));
  }
  for (const [x, z, t, n] of STACKS) {
    for (let i = 0; i < n; i++) container(yx + x + (i ? r() * 0.3 - 0.15 : 0), i * 2.57, yz + z, t, any(HUES));
    solid.push(box(t ? 2.2 : 5.8, 0.07, t ? 5.8 : 2.2, yx + x, n * 2.57 + 0.02, yz + z, 0xc8d0da)); // snow
    block(yx + x, yz + z, t ? 2.44 : 6.06, t ? 6.06 : 2.44, '#8a4a3a');
  }
  for (const e of [-1, 1]) { // gantry crane over the yard
    for (const q of [-1, 1]) { solid.push(rod([yx + e * 24, 0, yz - 4 + q * 3], [yx + e * 24, 14, yz - 4 + q * 1.2], 0.32, 0xd8a020, 1, 8)); block(yx + e * 24, yz - 4 + q * 3, 1, 1, '#d8a020'); }
    solid.push(box(0.5, 0.5, 6, yx + e * 24, 1.6, yz - 4, 0xd8a020));
    solid.push(box(50, 1.1, 0.5, yx, 14.4, yz - 4 + e * 1.2, 0xd8a020));
    for (let q = 0; q < 4; q++) bulbAt(yx - 22 + q * 14.7, 13.7, yz - 4 + e * 1.2, 0xe8f2ff, 0.2, 5);
  }
  light.push(board(11, 9, 2, yx, 14.5, yz - 5.5, Math.PI), board(11, 9, 2, yx, 14.5, yz - 2.5, 0));
  for (const [x, z] of [[-23, -24], [23, 24], [-23, 24]]) { solid.push(rod([yx + x, 0, yz + z], [yx + x, 9, yz + z], 0.12, 0x50565c), box(1.6, 0.5, 0.3, yx + x, 9, yz + z, 0x30343c, Math.atan2(-x, -z))); bulbAt(yx + x * 0.99, 8.9, yz + z * 0.99, 0xe8f2ff, 0.3, 6); lamp(yx + x * 0.8, 7, yz + z * 0.8, 0xcfe2ff); shine(yx + x * 0.72, yz + z * 0.72, 20, 0x3a4a5c); block(yx + x, yz + z, 0.5, 0.5); }
  const load = new THREE.Group(); X.add(load);
  { const p = [], m = []; container(0, -9.6, 0, 0, 0xc84a2a, p, m); for (const x of [-2.6, 2.6]) for (const z of [-0.9, 0.9]) p.push(rod([x, -7.05, z], [x * 0.3, 0, z * 0.6], 0.025, 0x202226)); p.push(box(2.6, 0.7, 2.6, 0, 0.35, 0, 0x30343c)); add(p, cloth, load); load.add(new THREE.Mesh(mergeGeometries(m), new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.5, roughness: 0.8 }))); }

  // ---------- fuel station ----------
  const [px, pz] = FUEL, pumps = [];
  solid.push(box(17, 0.8, 11, px, 5.4, pz + 6, 0xe8e6e0), box(17.1, 0.3, 11.1, px, 5.4, pz + 6, 0xc8302a), box(16.6, 0.08, 10.6, px, 5.85, pz + 6, 0xc8d0da));
  for (const x of [-6, 6]) for (const z of [2.6, 9.4]) { solid.push(box(0.45, 5, 0.45, px + x, 2.5, pz + z, 0xd8d6d0)); block(px + x, pz + z, 0.6, 0.6); }
  for (const x of [-5, 0, 5]) for (const z of [3.5, 8.5]) light.push(plain(box(1.5, 0.05, 0.7, px + x, 4.98, pz + z, 0xf0f6ff, 0, 3)));
  for (const z of [3.2, 8.8]) solid.push(box(8.6, 0.16, 1.3, px, 0.08, pz + z, 0xa8a8a4));
  light.push(board(8, 9, 1.0, px, 5.42, pz + 11.6, 0), board(8, 9, 1.0, px, 5.42, pz + 0.4, Math.PI), board(8, 7, 1.0, px + 8.62, 5.42, pz + 6, HP), board(8, 7, 1.0, px - 8.62, 5.42, pz + 6, -HP));
  shine(px, pz + 6, 24, 0x6a7078); lamp(px - 4, 4.8, pz + 6, 0xe8f0ff); lamp(px + 4, 4.8, pz + 6, 0xe8f0ff);
  solid.push(box(15, 4, 8, px, 2, pz - 13, 0xdad6cc), box(15.4, 0.5, 8.4, px, 4.1, pz - 13, 0xc8302a), box(14.8, 0.08, 7.8, px, 4.38, pz - 13, 0xc8d0da)); block(px, pz - 13, 15, 8); // kiosk
  for (let i = 0; i < 5; i++) { light.push(plain(box(2.3, 2.1, 0.06, px - 5.6 + i * 2.8, 1.75, pz - 8.98, i === 2 ? 0xffe8c0 : 0xffd9a0, 0, 0.75))); for (let q = 0; q < 6; q++) solid.push(box(0.3, 0.3 + r() * 0.5, 0.05, px - 6.4 + i * 2.8 + q * 0.32, 1.1 + (q & 1) * 0.8, pz - 8.93, any([0xb8303c, 0x2f6ab0, 0xe0b030, 0x3a8a58]))); }
  light.push(board(10, 8, 0.75, px, 3.45, pz - 8.94, 0)); shine(px, pz - 6.5, 14, 0x7a5a30); lamp(px, 3, pz - 7.6, 0xc09050);
  solid.push(box(0.5, 9, 0.5, px + 21.5, 4.5, pz + 21.5, 0x50565c), box(5.4, 4.4, 0.5, px + 21.5, 8.2, pz + 21.5, 0x202228, Math.PI / 4)); block(px + 21.5, pz + 21.5, 0.9, 0.9);
  for (const e of [0, Math.PI]) { const a = Math.PI / 4 + e, s = Math.sin(a) * 0.28, k = Math.cos(a) * 0.28; light.push(board(8, 5, 1.7, px + 21.5 + s, 9.2, pz + 21.5 + k, a), board(9, 5, 1.7, px + 21.5 + s, 7.2, pz + 21.5 + k, a)); }
  for (const [x, z, n] of [[10, -11, 5], [11.3, -11.4, 3], [10.6, -12.6, 4]]) for (let i = 0; i < n; i++) solid.push(paint(new THREE.TorusGeometry(0.42, 0.17, 6, 14).rotateX(HP).translate(px + x, 0.17 + i * 0.32, pz + z), 0x1c1d20));
  const pumpGeo = mergeGeometries([box(0.9, 1.7, 0.6, 0, 1.01, 0, 0xc8302a), box(0.92, 0.5, 0.62, 0, 1.55, 0, 0xe8e6e0), box(0.6, 0.3, 0.64, 0, 1.55, 0, 0x101418), box(0.12, 0.35, 0.2, 0.52, 1.2, 0, 0x202226), rod([0.52, 1.3, 0.1], [0.6, 0.4, 0.25], 0.03, 0x101214)]);
  for (const x of [-3, 3]) for (const z of [3.2, 8.8]) {
    const m = new THREE.Mesh(pumpGeo, cloth); m.position.set(px + x, 0, pz + z); m.castShadow = true; X.add(m); block(px + x, pz + z, 0.9, 0.7, '#c8302a');
    pumps.push({ m, x: px + x, z: pz + z, heat: 0, fuse: 0, off: 0 });
  }

  // ---------- neon street: signs on the houses that stand there ----------
  let n = 0;
  for (const h of W.houses || []) {
    if (Math.abs(h.x - NEON[0]) > 30 || Math.abs(h.z - NEON[1]) > 30) continue;
    for (const k of h.sides) {
      const [nx, nz] = SIDE[k], half = (k & 1 ? h.w : h.d) / 2, len = k & 1 ? h.d : h.w, a = k * HP, hex = TUBES[n % 5], at = (u, q) => [h.x + nx * (half + q) + nz * u, h.z + nz * (half + q) - nx * u];
      const top = Math.max(7.5, h.h1), u = len / 2 - 0.8, blades = Math.max(2, Math.round(len / 4.5));
      for (let q = 0; q < blades; q++) { // blade signs all along the wall, read from below
        const id = 1 + (n * 3 + q) % 7, big = 5.2 + (n + q) % 3 * 1.3, y = Math.min(top - big / 2, 4.6 + big / 2 + (n + q * 2) % 3 * 1.7), [bx, bz] = at(-u + 2 * u * q / (blades - 1), 1.1), c = TUBES[(n + q) % 5];
        solid.push(box(0.22, big + 0.15, big / 4 + 0.15, bx, y, bz, 0x14151a, a));
        for (const e of [-1, 1]) light.push(board(id, big, big / 4, bx + nz * e * 0.13, y, bz - nx * e * 0.13, a + e * HP, 2.2, HP));
        for (const e of [-1, 1]) light.push(plain(box(0.07, big + 0.3, 0.07, bx + nx * e * (big / 8 + 0.12), y, bz + nz * e * (big / 8 + 0.12), c, 0, 2.6)));
      }
      for (const [yy, q] of [[3.95, 0.5], [top * 0.55 + 2, 0.12], [top + 0.4, 0.42]]) { const [cx, cz] = at(0, q); light.push(plain(box(len - 0.4, 0.12, 0.12, cx, yy, cz, hex, a, 2.8))); }
      for (const e of [-1, 1]) { const [cx, cz] = at(e * (len / 2 - 0.1), 0.14); light.push(plain(box(0.12, top - 4, 0.12, cx, top / 2 + 2, cz, TUBES[(n + 2) % 5], 0, 2.4))); }
      if (len > 11) { const [cx, cz] = at(-u * 0.25, 0.3); light.push(board(1 + (n + 3) % 7, 9, 2.25, cx, Math.min(top - 1.6, 14.5), cz, a, 2.2)); }
      const [gx, gz] = at(0, 5); shine(gx, gz, 15, hex); const [lx, lz] = at(u, 2.4); lamp(lx, 5, lz, new THREE.Color(hex).multiplyScalar(0.7));
      n++;
    }
  }

  // ---------- put it together ----------
  add(solid, cloth); add(light, neon, X, false);
  add(letters, load.children[1].material, X, false);
  const gc = document.createElement('canvas'), gg = gc.getContext('2d'); gc.width = gc.height = 64;
  const grad = gg.createRadialGradient(32, 32, 0, 32, 32, 32); grad.addColorStop(0, '#fff'); grad.addColorStop(0.45, '#555'); grad.addColorStop(1, '#000'); gg.fillStyle = grad; gg.fillRect(0, 0, 64, 64);
  const glow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  add(floor, glow, X, false).renderOrder = 1;

  function boom(p) {
    p.m.visible = false; p.off = 25; p.heat = p.fuse = 0;
    G.combat?.blast?.(p.x, 0.8, p.z, 8, 110, true);
    for (const o of pumps) if (o.off <= 0 && !o.fuse && Math.hypot(o.x - p.x, o.z - p.z) < 9) o.fuse = 0.25 + Math.random() * 0.4; // the neighbours follow
  }
  function update(dt) {
    const day = G.dayK || 0, t = Date.now() / 1000, turn = t * 0.13 % 6.2832;
    neon.color.setScalar(1 - 0.35 * day); glow.opacity = 0.5 * (1 - 0.9 * day);
    wheel.rotation.z = turn; carousel.rotation.y = t * 0.5 % 6.2832; // the clock turns them, so all players see the same
    for (let i = 0; i < N; i++) { const a = turn + i / N * 6.283; cabins.setMatrixAt(i, M.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0)); }
    cabins.instanceMatrix.needsUpdate = true;
    const s = Math.sin(t * 0.09); load.position.set(yx + s * 15, 13.8, yz - 4); load.rotation.z = Math.cos(t * 0.09) * 0.03; load.rotation.y = Math.sin(t * 0.4) * 0.05;

    const P = G.player, v = P.car, near = Math.hypot(P.pos.x - px, P.pos.z - pz) < 60;
    for (const p of pumps) {
      if (p.off > 0) { if ((p.off -= dt) <= 0) p.m.visible = true; continue; }
      if (p.fuse > 0) { if ((p.fuse -= dt) <= 0) boom(p); continue; }
      if (!near || P.dead) continue;
      const dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
      if (v && Math.abs(v.speed) > 7 && d < v.halfL + 1.3) { boom(p); continue; }
      const fs = Math.sin(G.aim.yaw), fc = Math.cos(G.aim.yaw), along = dx * fs + dz * fc;
      const hit = G.input.fire && P.weapon > 0 && !v && along > 1 && d < 45 && Math.abs(dx * fc - dz * fs) < 0.6 && !W.lineBlocked(P.pos.x, P.pos.z, p.x - dx / d, p.z - dz / d);
      p.heat = hit ? p.heat + dt : Math.max(0, p.heat - dt);
      if (p.heat > 0.4) boom(p);
    }
  }
  update(0);
  return { update };
}
