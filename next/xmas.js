// SLOP CITY christmas: a big tree on the frozen lake, lights over the streets, snowmen, presents and a sleigh without a driver.
// Everything here is local to one phone. The winter market has its own tree and is not touched.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

// Street plan of world.js: block centres at -72, 0, 72, roads 14 m wide on -108, -36, 36, 108, curb 29 m from a block centre.
// LANE: 26.7 m from the block centre is the inner strip of the pavement. Houses end at 25.2, market blocks at 26.2, and
// lamps, benches, bins and bikes start at 26.8 or later. Only a bus shelter (2.4 to 6.6 m from the middle of a side) reaches in.
const PITCH = 72, LANE = 26.7, HP = Math.PI / 2, TAU = Math.PI * 2;
const GROUND = 10, DROPS = 3, SKY = 56, SPEED = 28, EVERY = 90; // houses end at 46 m, and the sleigh stays above a road anyway
// [block x, block z, side, metres along the side]; sides count as in world.js, 0 is +z, 1 is +x
const MEN = [[-1, -1, 0, 12], [-1, -1, 1, -21], [0, -1, 0, -11], [0, -1, 3, 12], [1, -1, 0, 21], [1, -1, 3, -12], [-1, 0, 1, 12], [-1, 0, 0, -21], [1, 0, 3, 11], [1, 0, 2, -22]];
// Park: between the trees (23.5 at the paths) and the pavement at 26. Three stand beside a path end (path 1.8 m to each side). The +z path has
// a fir on both sides, so that one stands at -13, where the next trunks are at most at (-10.3, 22.4) and (-17.7, 20.4).
const PARK_MEN = [[-13, 24.9, 0], [2.4, -24.9, Math.PI], [24.9, 2.4, HP], [-24.9, -2.4, -HP]];

const pick = a => a[Math.floor(Math.random() * a.length)];
const shelterAt = o => Math.abs(o) > 1.8 && Math.abs(o) < 7.2;

export function createXmas(G) {
  const P = G.player, scene = G.scene, dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), quat = new THREE.Quaternion(), col = new THREE.Color();

  // ---------- geometry helpers: everything ends up without index and with vertex colours ----------
  function tint(g, c, k = 1) { // c: hex, or a function (x, y, z, colour)
    g = g.index ? g.toNonIndexed() : g;
    const p = g.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      if (typeof c === 'function') c(p.getX(i), p.getY(i), p.getZ(i), col); else col.set(c).multiplyScalar(k);
      col.toArray(a, i * 3);
    }
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  const box = (x, y, z, w, h, d, c, k) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c, k);
  const ball = (x, y, z, w, h, d, c, k) => tint(new THREE.SphereGeometry(1, w < 0.1 ? 5 : 10, w < 0.1 ? 4 : 7).scale(w, h, d).translate(x, y, z), c, k);
  function rod(ax, ay, az, bx, by, bz, r, c, r2 = r, n = 4) {
    dir.set(bx - ax, by - ay, bz - az);
    const len = dir.length();
    quat.setFromUnitVectors(up, dir.divideScalar(len));
    return tint(new THREE.CylinderGeometry(r2, r, len, n).applyQuaternion(quat).translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), c);
  }

  // ---------- all small lights: same look as the bulbs of world.js, plus a twinkle ----------
  const time = { value: 0 }, px = { value: 700 };
  const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const lightMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, uniforms: { t: time, px },
    vertexShader: `attribute float s; attribute float f; uniform float t, px; varying vec3 c;
      void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); float d = max(-m.z, .3), z = s * px * projectionMatrix[1][1] * .5 / d;
        c = color.rgb * (.62 + .38 * sin(t * (1.3 + fract(f * 7.) * 2.4) + f * 6.283)) * exp(-d / 170.) * min(1., z / 1.6) * smoothstep(.4, 4., d + 2. * step(s, 1.));
        gl_PointSize = clamp(z, 1.6, 200.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(c * (exp(-r * r * 40.) * 1.6 + exp(-r * 4.) * .3 * (1. - r)), 1.);${TAIL}}`,
  });
  function lightSet() {
    const p = [], c = [], s = [], f = [];
    return {
      add(x, y, z, hex, k, size) { col.set(hex).multiplyScalar(k); p.push(x, y, z); c.push(col.r, col.g, col.b); s.push(size); f.push(Math.random()); },
      points() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1)); g.setAttribute('f', new THREE.Float32BufferAttribute(f, 1));
        const m = new THREE.Points(g, lightMat); m.renderOrder = 2;
        return m;
      },
    };
  }
  const BULBS = [0xff3a24, 0xffb040, 0x34d860, 0x4a86ff, 0xff5aa0], WARM = 0xffc27a;
  const parts = [], boughs = [], lights = lightSet(), firCell = G.world?.firCell || [0, 0, 1, 1];

  // ---------- the tree: middle of the park block (0, 0), on the ice. The rink is empty and the four paths lead to it ----------
  const TIERS = 9, RIDGES = 14, uvRow = q => q < 0.1 ? 0 : q < 0.55 ? 0.5 : 1;
  parts.push(box(0, 0.35, 0, 2.6, 0.7, 2.6, 0x6e6a64), box(0, 0.73, 0, 2.7, 0.08, 2.7, 0xb8c0cc), rod(0, 0.7, 0, 0, 13, 0, 0.3, 0x2f2822, 0.04, 7));
  for (let i = 0; i < TIERS; i++) {
    const R = 4.4 * (1 - i / 9.6), H = 3 - i * 0.17, y0 = 2.7 + i * 1.2, turn = i * 0.37, n = RIDGES * 2;
    const g = new THREE.ConeGeometry(R, H, n, 2, true).toNonIndexed(), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) { // every second rib is pulled in, the tips hang down
      const x = p.getX(v), z = p.getZ(v), q = Math.hypot(x, z) / R, odd = q > 0.01 && Math.round((Math.atan2(x, z) / TAU + 1) * n) & 1, k = odd ? 0.72 : 1;
      p.setXYZ(v, x * k, p.getY(v) + H / 2 - 0.18 * R * q * q + (odd ? 0.1 * H * q : 0), z * k);
    }
    g.computeVertexNormals();
    const uv = g.attributes.uv, [u0, v0, u1, v1] = firCell; // tip of a bough = right edge of the picture, bottom = ragged edge
    for (let v = 0; v < p.count; v++) { const x = p.getX(v), z = p.getZ(v), q = Math.hypot(x, z) / R; uv.setXY(v, q > 0.01 && Math.round((Math.atan2(x, z) / TAU + 1) * n) & 1 ? u0 : u1, v1 - (v1 - v0) * uvRow(q)); }
    boughs.push(tint(g, (x, y, z, c) => c.setScalar(0.35 + 0.65 * Math.min(1, Math.hypot(x, z) / R))).rotateY(turn).translate(0, y0, 0));
    for (let k = 0; k < RIDGES; k++) {
      const a = k / RIDGES * TAU + turn, s = Math.sin(a), c = Math.cos(a);
      if (k % 2 === 0) parts.push(tint(new THREE.IcosahedronGeometry(0.19 - i * 0.008, 1).translate(s * R * 0.97, y0 - 0.18 * R - 0.17, c * R * 0.97), [0xb02418, 0xc89030, 0xb8c4d0, 0x2850a0][(k / 2 + i) % 4]));
      if (i > 5 && k % 2) continue;
      for (const q of [0.68, 0.84, 0.99]) {
        const plain = (k + i + Math.round(q * 9)) % 4;
        lights.add(s * (R * q + 0.07), y0 + H * (1 - q) - 0.18 * R * q * q + 0.05, c * (R * q + 0.07), plain ? WARM : BULBS[(k + i) % 5], plain ? 2.2 : 3, 0.46);
      }
    }
  }
  lights.add(0, 14.3, 0, 0xffc060, 1.2, 6);
  for (let k = 0; k < 4; k++) lights.add(Math.sin(k * HP + 0.8) * 3, 2, Math.cos(k * HP + 0.8) * 3, 0xffa050, 0.35, 5); // warm air under the branches
  try { G.world?.solid?.(0, 0, 2.6, 2.6); } catch { /* then people walk through the plinth */ }

  // ---------- lights over the streets: from lamp post to lamp post ----------
  // Posts stand 28.3 m from the block centre at +14 and -14 along a side. world.js hangs its plain cables on -14, so these use +14.
  // A thin mast lifts the ends to 6.9 m. The lowest bulb hangs at 6.1 m.
  function string(ax, az, bx, bz, first) {
    const y = t => 6.9 - 2.8 * t * (1 - t), n = 22;
    parts.push(rod(ax, 5.7, az, ax, 6.95, az, 0.04, 0x2c3034), rod(bx, 5.7, bz, bx, 6.95, bz, 0.04, 0x2c3034));
    for (let k = 0; k < 8; k++) { const t = k / 8, u = (k + 1) / 8; parts.push(rod(ax + (bx - ax) * t, y(t), az + (bz - az) * t, ax + (bx - ax) * u, y(u), az + (bz - az) * u, 0.014, 0x14161a, 0.014, 3)); }
    for (let k = 1; k < n; k++) { const t = k / n; lights.add(ax + (bx - ax) * t, y(t) - 0.08, az + (bz - az) * t, BULBS[(k + first) % 5], 3, 0.5); }
  }
  for (const a of [-PITCH, 0, PITCH]) for (const b of [-PITCH, 0]) { // b: the block before the road, 43.7 = 72 - 28.3
    string(a + 14, b + 28.3, a + 14, b + 43.7, a + 72);
    string(b + 28.3, a - 14, b + 43.7, a - 14, a + 73);
  }

  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(mergeGeometries(parts), solidMat), new THREE.Mesh(mergeGeometries(boughs), G.world?.firMat || new THREE.MeshStandardMaterial({ color: 0x1c3a24, side: THREE.DoubleSide })), lights.points());

  // ---------- star and the warm light on the ice: one additive mesh, no lamp ----------
  const glow = [tint(new THREE.RingGeometry(1.2, 13, 40, 7).rotateX(-HP).translate(0, 0.04, 0), (x, y, z, c) => { const k = Math.max(0, 1 - Math.hypot(x, z) / 13); c.setRGB(0.15 * k * k, 0.075 * k * k, 0.026 * k * k); })];
  for (let k = 0; k < 10; k++) glow.push(tint(new THREE.ConeGeometry(0.2, 0.75, 4).translate(0, 0.42, 0).scale(1, 1, 0.5).rotateZ(k * TAU / 5).rotateY(k < 5 ? 0 : HP).translate(0, 14.3, 0), 0xffc050, 2.6));
  const glowMesh = new THREE.Mesh(mergeGeometries(glow), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glowMesh.renderOrder = 1; scene.add(glowMesh);

  // ---------- snowmen, nose to +z (own copy of the material: one material on two kinds of mesh swaps programs every frame) ----------
  const SNOW = 0xc0c9d6, COAL = 0x0a0a0c;
  const manGeo = mergeGeometries([
    ball(0, 0.42, 0, 0.5, 0.46, 0.5, SNOW), ball(0, 1.02, 0, 0.36, 0.34, 0.36, SNOW), ball(0, 1.48, 0, 0.25, 0.25, 0.25, SNOW),
    rod(0, 1.47, 0.22, 0, 1.44, 0.52, 0.045, 0xd8641c, 0.004, 5), ball(-0.09, 1.55, 0.22, 0.03, 0.03, 0.02, COAL), ball(0.09, 1.55, 0.22, 0.03, 0.03, 0.02, COAL),
    ball(0, 1.12, 0.345, 0.03, 0.03, 0.02, COAL), ball(0, 0.96, 0.355, 0.03, 0.03, 0.02, COAL),
    tint(new THREE.TorusGeometry(0.23, 0.06, 5, 12).rotateX(HP).translate(0, 1.29, 0), 0x9a2018), box(0.13, 1.1, 0.33, 0.1, 0.34, 0.05, 0x9a2018),
    rod(0, 1.67, 0, 0, 1.7, 0, 0.29, 0x16161a, 0.29, 10), rod(0, 1.7, 0, 0, 1.97, 0, 0.18, 0x16161a, 0.19, 10),
    rod(0.3, 1.1, 0, 0.78, 1.35, 0.1, 0.025, 0x2f2218, 0.012), rod(-0.3, 1.1, 0, -0.78, 1.28, 0.12, 0.025, 0x2f2218, 0.012),
  ]);
  const men = [];
  function addMan(x, z, h) { if (!G.world?.blocked?.(x, z, 0.4)) men.push({ x, z, h, wait: 0 }); }
  for (const [i, j, k, o] of MEN) { const a = k * HP, s = Math.sin(a), c = Math.cos(a); addMan(i * PITCH + s * LANE + c * o, j * PITCH + c * LANE - s * o, a); }
  for (const [x, z, h] of PARK_MEN) addMan(x, z, h);
  const manMesh = new THREE.InstancedMesh(manGeo, solidMat.clone(), Math.max(1, men.length));
  manMesh.count = men.length; manMesh.castShadow = true; manMesh.frustumCulled = false; scene.add(manMesh);
  let menDirty = true, carWait = 0;

  // one burst at a time, a new one replaces the old one
  const age = { value: 9 }, bp = [], bv = [], FLAKES = 80;
  for (let k = 0; k < FLAKES; k++) {
    const a = Math.random() * TAU, r = Math.random() * 0.4, v = 0.8 + Math.random() * 3.4;
    bp.push(Math.sin(a) * r, 0.2 + Math.random() * 1.4, Math.cos(a) * r); bv.push(Math.sin(a) * v, 1 + Math.random() * 4, Math.cos(a) * v);
  }
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); burstGeo.setAttribute('v', new THREE.Float32BufferAttribute(bv, 3));
  const burst = new THREE.Points(burstGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { age, px },
    vertexShader: `attribute vec3 v; uniform float age, px; varying float o;
      void main(){ vec3 p = position + v * age; p.y = max(.04, p.y - 4.9 * age * age); vec4 m = modelViewMatrix * vec4(p, 1.);
        o = 1. - smoothstep(.9, 1.6, age); gl_PointSize = clamp((.1 + .12 * fract(v.x * 9.)) * px * projectionMatrix[1][1] * .5 / max(-m.z, .3), 1.5, 60.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying float o; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(vec3(.42, .46, .53), o * (1. - r * r));${TAIL}}`,
  }));
  burst.frustumCulled = false; burst.visible = false; burst.renderOrder = 3; scene.add(burst);

  const CRASH = ['+$15. The snowman had no insurance.', '+$15. One snowman was deleted. He is in the backup.', '+$15. The snowman did not see you. He had stones for eyes.'];
  const WALK = ['You walked into a snowman. The snowman lost.', 'Snowman closed. He opens again in 60 seconds.'];
  function smash(m, by) { // by: 'car', 'foot' or null for the traffic
    m.wait = 60; menDirty = true;
    burst.position.set(m.x, 0, m.z); burst.visible = true; age.value = 0;
    const d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z);
    if (G.running) G.audio?.play?.('splat', 0.8, d);
    if (by === 'car') { G.addCash?.(15); G.toast?.(pick(CRASH)); } else if (by) G.toast?.(pick(WALK));
  }
  function runsOver(v, m) {
    const dx = m.x - v.pos.x, dz = m.z - v.pos.z;
    if (dx * dx + dz * dz > 64 || Math.abs(v.speed || 0) < 1) return false;
    const s = Math.sin(v.h), c = Math.cos(v.h);
    return Math.abs(dx * s + dz * c) < (v.halfL || 2.2) + 0.4 && Math.abs(dx * c - dz * s) < (v.halfW || 1) + 0.4;
  }
  function updateMen(dt) {
    carWait -= dt;
    const others = carWait <= 0 ? G.vehicles?.list : null;
    if (others) carWait = 0.1;
    for (let i = 0; i < men.length; i++) {
      const m = men[i], dx = m.x - P.pos.x, dz = m.z - P.pos.z, d2 = dx * dx + dz * dz;
      if (m.wait > 0) {
        const was = m.wait; m.wait -= dt;
        if (was > 1 && m.wait <= 1 && d2 < 49) m.wait = 4; // not under the feet of the player
        if (m.wait < 1) menDirty = true; // grows back during the last second
        continue;
      }
      if (G.running && !P.dead) {
        if (P.car ? runsOver(P.car, m) : d2 < 0.8 && P.pos.y < 1.5) { smash(m, P.car ? 'car' : 'foot'); continue; }
      }
      if (others) for (let k = 0; k < others.length; k++) if (others[k] !== P.car && runsOver(others[k], m)) { smash(m, null); break; }
    }
    if (menDirty) {
      menDirty = false;
      for (let i = 0; i < men.length; i++) {
        const m = men[i];
        dummy.position.set(m.x, 0, m.z); dummy.rotation.set(0, m.h, 0); dummy.scale.setScalar(Math.max(0.0001, Math.min(1, 1 - m.wait))); dummy.updateMatrix();
        manMesh.setMatrixAt(i, dummy.matrix);
      }
      manMesh.instanceMatrix.needsUpdate = true;
    }
    if (burst.visible && (age.value += dt) > 1.6) burst.visible = false;
  }

  // ---------- presents: unlit with baked shade, so they are easy to see at night ----------
  const plain = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const shade = k => (x, y, z, c) => c.setScalar(k * (y > 0.26 ? 1 : 0.55 + 0.25 * (y + 0.3)));
  const giftGeo = mergeGeometries([
    box(0, 0, 0, 0.56, 0.5, 0.56, shade(0.5)), box(0, 0.2, 0, 0.62, 0.13, 0.62, shade(0.62)), box(0, 0.01, 0, 0.12, 0.54, 0.64, shade(2.4)), box(0, 0.01, 0, 0.64, 0.54, 0.12, shade(2.4)),
    tint(new THREE.TorusGeometry(0.1, 0.03, 4, 8).rotateY(0.6).translate(0.09, 0.36, 0), shade(2.4)), tint(new THREE.TorusGeometry(0.1, 0.03, 4, 8).rotateY(-0.6).translate(-0.09, 0.36, 0), shade(2.4)),
  ]);
  const gifts = [], giftMesh = new THREE.InstancedMesh(giftGeo, plain, GROUND + DROPS);
  for (let i = 0; i < GROUND + DROPS; i++) { // the last three belong to the sleigh; wait = Infinity: not in the world
    gifts.push({ x: 0, y: 0, z: 0, wait: i < GROUND ? 0 : Infinity, fall: false, x0: 0, z0: 0, tx: 0, tz: 0, phase: i * 1.7, mark: 'xmas-drop' + (i - GROUND) });
    giftMesh.setColorAt(i, col.set([0xd8483a, 0x3fae62, 0x4f7fe0, 0xe0a63c, 0xa860d0][i % 5]));
  }
  giftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); giftMesh.frustumCulled = false; scene.add(giftMesh);
  const cloth = (x, y, z, c) => c.set(Math.floor((Math.atan2(x, z) / TAU + 1) * 8 + 0.01) & 1 ? 0xc03028 : 0xd8d4cc).multiplyScalar(0.55 + 0.2 * y);
  const lines = [0, 1, 2, 3].map(k => rod(0, 0.3, 0, Math.sin(k * HP + 0.4) * 1.05, 1.6, Math.cos(k * HP + 0.4) * 1.05, 0.012, 0xb0aca0, 0.012, 3));
  const chuteMesh = new THREE.InstancedMesh(mergeGeometries([tint(new THREE.SphereGeometry(1.1, 16, 4, 0, TAU, 0, HP), cloth).translate(0, 1.6, 0), ...lines]), plain.clone(), DROPS);
  chuteMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); chuteMesh.frustumCulled = false; chuteMesh.visible = false; scene.add(chuteMesh);

  const ORIGIN = { x: 0, z: 0 };
  function place(p) { // a sidewalk point, moved from the middle of the pavement to its free inner strip
    for (let n = 0; n < 12; n++) {
      const s = G.world?.sidewalkPoint?.(ORIGIN, 0, 112);
      if (!s) { p.wait = 40; return; }
      const cx = Math.round(s.x / PITCH) * PITCH, cz = Math.round(s.z / PITCH) * PITCH;
      let ox = s.x - cx, oz = s.z - cz, along;
      if (Math.abs(ox) > Math.abs(oz)) { ox = Math.sign(ox) * LANE; along = oz; } else { oz = Math.sign(oz) * LANE; along = ox; }
      p.x = cx + ox; p.z = cz + oz; p.y = 0;
      if (shelterAt(along) || G.world.blocked?.(p.x, p.z, 0.3) || Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 14 || men.some(m => Math.hypot(m.x - p.x, m.z - p.z) < 1.5)) continue;
      p.wait = 0; return;
    }
    p.wait = 5; // no luck, try again soon
  }
  for (let i = 0; i < GROUND; i++) place(gifts[i]);

  const CASH = ['The gift card says: no refunds.', 'Somebody did not know your size.', 'It was addressed to root. You are root now.'];
  function open(p, i) {
    if (i < GROUND) p.wait = 40; else { p.wait = Infinity; p.fall = false; G.markers?.delete?.(p.mark); }
    G.audio?.play?.('pickup', 1);
    const w = G.combat?.weapons?.[P.weapon], r = Math.random();
    if (r < 0.3 && P.hp < 100) { P.hp = 100; G.toast?.(pick(['Present: hot soup. Full health.', 'Present: warm socks. Full health. Doctors are confused.'])); return; }
    if (r > 0.65 && w && Number.isFinite(w.max) && w.ammo < w.max) { w.ammo = w.max; G.toast?.('Present: full ammo for ' + w.name + '. Peace on earth starts later.'); return; }
    const n = 25 + Math.floor(Math.random() * 126);
    G.addCash?.(n); G.toast?.('Present: $' + n + '. ' + pick(CASH));
  }
  function updateGifts(dt) {
    const reach = P.car ? 2.8 : 1.3, t = G.time || 0, ready = G.running && !P.dead;
    let chutes = 0;
    for (let i = 0; i < gifts.length; i++) {
      const p = gifts[i];
      if (p.wait > 0) { p.wait -= dt; if (p.wait <= 0) place(p); }
      if (p.fall) { // drifts from the road to the pavement, there are no houses in between
        p.y -= 5.5 * dt;
        const k = Math.max(0, p.y / SKY), e = k * k * k;
        p.x = p.tx + (p.x0 - p.tx) * e; p.z = p.tz + (p.z0 - p.tz) * e;
        if (p.y <= 0) { p.y = 0; p.fall = false; G.audio?.play?.('thud', 0.8, Math.hypot(p.x - P.pos.x, p.z - P.pos.z)); }
      }
      const here = !(p.wait > 0), dx = p.x - P.pos.x, dz = p.z - P.pos.z;
      if (here && ready && dx * dx + dz * dz < reach * reach && Math.abs(p.y - (P.pos.y || 0)) < 2) { open(p, i); dummy.scale.setScalar(0.0001); } else dummy.scale.setScalar(here ? 1 : 0.0001);
      const sway = p.fall ? Math.sin(t * 1.6 + p.phase) * 0.16 : 0;
      dummy.position.set(p.x, p.y + 0.42 + Math.sin(t * 2 + p.phase) * 0.07, p.z); dummy.rotation.set(sway, t * 0.7 + p.phase, sway * 0.6); dummy.updateMatrix();
      giftMesh.setMatrixAt(i, dummy.matrix);
      if (p.fall) chuteMesh.setMatrixAt(chutes++, dummy.matrix);
    }
    giftMesh.instanceMatrix.needsUpdate = true;
    chuteMesh.visible = chutes > 0; chuteMesh.count = chutes;
    if (chutes) chuteMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- sleigh, forward is +z ----------
  const FUR = 0x5c4330, HORN = 0x8a7256, RED = 0x8a2018, GOLD = 0xb88430, fly = [];
  for (const [n, z] of [2.6, 5, 7.4].entries()) for (const x of [-0.75, 0.75]) {
    const g = (n + (x > 0 ? 1 : 0)) & 1 ? 0.35 : -0.15; // half of them reach out, half of them push off
    fly.push(ball(x, 1.1, z, 0.24, 0.28, 0.62, FUR), rod(x, 1.2, z + 0.45, x, 1.75, z + 0.8, 0.13, FUR, 0.09, 6), ball(x, 1.82, z + 0.95, 0.11, 0.12, 0.24, FUR),
      ball(x, 1.82, z + 1.19, 0.05, 0.05, 0.05, n === 2 ? 0xff2a14 : COAL, n === 2 ? 5 : 1));
    for (const e of [-1, 1]) {
      fly.push(rod(x + e * 0.05, 1.9, z + 0.85, x + e * 0.3, 2.4, z + 0.7, 0.025, HORN, 0.015), rod(x + e * 0.19, 2.18, z + 0.76, x + e * 0.2, 2.45, z + 1, 0.018, HORN, 0.01),
        rod(x + e * 0.12, 0.95, z + 0.42, x + e * 0.12, 0.5, z + 0.7 + g, 0.055, FUR, 0.03), rod(x + e * 0.12, 0.95, z - 0.42, x + e * 0.12, 0.45, z - 0.75 - g, 0.055, FUR, 0.03));
    }
  }
  for (const x of [-0.62, 0.62]) {
    fly.push(rod(x, 0.15, -1.7, x, 0.15, 0.9, 0.05, GOLD), rod(x, 0.15, 0.9, x, 0.65, 1.35, 0.05, GOLD), rod(x, 0.15, -1, x, 0.6, -1, 0.04, GOLD), rod(x, 0.15, 0.5, x, 0.6, 0.5, 0.04, GOLD),
      rod(x * 0.6, 0.9, 0.9, x * 0.5, 1.15, 7.6, 0.015, HORN, 0.015, 3));
  }
  fly.push(box(0, 0.75, -0.35, 1.3, 0.4, 2.2, RED), box(0, 1.25, -1.4, 1.3, 1, 0.16, RED), box(0, 1.05, 0.72, 1.3, 0.45, 0.14, RED), box(0, 0.96, -0.35, 1.36, 0.06, 2.24, GOLD),
    ball(0, 1.35, -0.75, 0.55, 0.6, 0.5, 0x6a4c30), box(0.3, 1.15, 0.2, 0.35, 0.35, 0.35, 0x3f8a52), box(-0.25, 1.12, 0.25, 0.4, 0.3, 0.3, 0x4a6cb0));
  const sleigh = new THREE.Group(), trail = lightSet();
  for (let k = 0; k < 110; k++) { const f = k / 110, w = 0.25 + f * 1.3; trail.add((Math.random() - 0.5) * 2 * w, 0.5 + (Math.random() - 0.5) * w * 1.6, -1.8 - f * 34, k % 5 ? 0xffc060 : 0xbfe0ff, 3.4 * (1 - f) * (1 - f) + 0.1, 1.5 - f * 0.6); }
  trail.add(0, 1.4, 0, 0xffa850, 0.6, 9); trail.add(0, 1.8, 9, 0xff3a20, 1.2, 3);
  sleigh.add(new THREE.Mesh(mergeGeometries(fly), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })), trail.points());
  sleigh.scale.setScalar(1.7); sleigh.visible = false; scene.add(sleigh);

  // It follows a road from sea to sea. road: x (or z) of that road, u: the way along it, aim: where the presents go, as [u] on the inner pavement.
  let next = 25, alongX = false, road = 36, way = 1, u = 0, dropped = 0;
  const aim = [0, 0, 0], inner = () => road - Math.sign(road) * (PITCH / 2 - LANE); // 9.3 m from the middle of the road, on the side of the island
  const nearestRoad = v => Math.max(-108, Math.min(108, Math.round((v - 36) / PITCH) * PITCH + 36));
  function start() {
    alongX = Math.random() < 0.5; way = Math.random() < 0.5 ? 1 : -1;
    road = nearestRoad(alongX ? P.pos.z : P.pos.x); u = -270 * way; dropped = 0;
    const mid = Math.max(-66, Math.min(66, alongX ? P.pos.x : P.pos.z)), side = inner();
    for (let k = 0; k < DROPS; k++) {
      const want = mid + (k - 1) * 28 * way, b = Math.max(-1, Math.min(1, Math.round(want / PITCH))) * PITCH;
      let o = Math.max(-23, Math.min(23, want - b)), free = false;
      if (shelterAt(o)) o = Math.sign(o) * 9;
      for (let n = 0; n < 5 && !free; n++) { free = !G.world?.blocked?.(alongX ? b + o : side, alongX ? side : b + o, 0.3); if (!free) o += o > 0 ? -2 : 2; }
      aim[k] = free ? b + o : NaN;
    }
    sleigh.rotation.set(0, alongX ? way * HP : way > 0 ? 0 : Math.PI, 0);
    sleigh.visible = true;
    if (G.running) G.toast?.(pick(['A sleigh is over the city. It has reindeer and no driver.', 'Air delivery. Look up. Three presents, no tracking number.']));
  }
  function drop(k) {
    const p = gifts[GROUND + k];
    if (!G.running || Number.isNaN(aim[k])) return;
    p.x0 = p.x = sleigh.position.x; p.z0 = p.z = sleigh.position.z; p.y = SKY;
    p.tx = alongX ? aim[k] : inner(); p.tz = alongX ? inner() : aim[k];
    p.wait = 0; p.fall = true;
    G.markers?.set?.(p.mark, { x: p.tx, z: p.tz, color: '#ffd24a' });
  }
  function updateSleigh(dt) {
    next -= dt;
    if (!sleigh.visible) { if (next <= 0) { next = EVERY; start(); } else return; }
    u += way * SPEED * dt;
    const t = G.time || 0, y = SKY + Math.sin(t * 0.9) * 1.2;
    sleigh.position.set(alongX ? u : road, y, alongX ? road : u);
    while (dropped < DROPS && (Number.isNaN(aim[dropped]) || (u - aim[dropped]) * way >= 0)) drop(dropped++);
    if (u * way > 310) sleigh.visible = false; // the trail is 60 m long
  }

  let marked = false;
  function update(dt) {
    time.value = (G.time || 0) % 3600; px.value = G.renderer?.domElement?.height || 700;
    if (!marked && G.markers) { marked = true; G.markers.set('xmas-tree', { x: 0, z: 0, color: '#46c46a' }); }
    updateMen(dt); updateSleigh(dt); updateGifts(dt);
  }
  return { update };
}
