// SLOP CITY pizza stand: a free slice when you are hurt, delivery jobs against the clock.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

// The park is block [3,3], its centre is 0,0. Its grass ends at 26, the sidewalk is 26 to 29, the near lane is at 32.5.
// The stand covers x 10.7..14.1, z 23..25.6: grass on the south edge. The park trees next to it stand at most at
// (10.2, 22.4) and (15..17.6, 20.5); lamps, benches, bins and shelters all stand at z 26.9 or more, the crowd walks at 27.5.
const X = 12.4, Z = 24.3, FRONT = Z + 2;
const HEAL_WAIT = 20, STAY = 1.5, TOSS = 2.6, FLY = 0.9, HP = Math.PI / 2;
const WOOD = 0x6b4426, DARK = 0x3a2415, CREAM = 0xe6d8bc, RED = 0x8c2a22, STONE = 0x8a7a6a, SHIRT = 0xe8e4da, VEST = 0x4a1a24, CLOTH = 0x24242b, SKIN = 0xbf8763, HAIR = 0x8f8c88, GOLD = 0xc09a4a;
const SLICE = ['One slice. It repairs people, not code.', 'Please eat. Your health bar looks hungry.', 'A fresh build from the oven. All tests passed.', 'Sit, breathe, eat. The bugs can wait.'];
const LATE = ['Timeout. The customer ate cereal.', 'Too late. The pizza is now a cold plate.', 'Error 408: the pizza took too long.'];
const pick = a => a[Math.floor(Math.random() * a.length)];

export function createPizza(G) {
  // ---------- shapes: every part is indexed and vertex-coloured, so all of them merge ----------
  const paint = (g, hex, k = 1) => {
    const c = new THREE.Color(hex).multiplyScalar(k), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  const box = (w, h, d, x, y, z, hex, rx = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
  const ball = (x, y, z, w, h, d, hex, rz = 0, n = 12) => paint(new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(w, h, d).rotateZ(rz).translate(x, y, z), hex);
  const tube = (r1, r2, h, x, y, z, hex, sz = 1) => paint(new THREE.CylinderGeometry(r1, r2, h, 14).scale(1, 1, sz).translate(x, y, z), hex);
  const UP = new THREE.Vector3(0, 1, 0);
  const limb = (a, b, r1, r2, hex) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    return paint(new THREE.CylinderGeometry(r2, r1, len, 9).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), hex);
  };
  const half = (r, len, from, x, y, z, hex) => paint(new THREE.CylinderGeometry(r, r, len, 12, 1, false, from, Math.PI).rotateX(HP).translate(x, y, z), hex); // half a disc that faces +z

  // ---------- the stand, front to +z ----------
  const parts = [box(3.3, 0.92, 0.6, 0, 0.46, 0.95, WOOD), box(3.44, 0.06, 0.76, 0, 0.95, 0.95, 0x8a5f38), box(3.32, 0.1, 0.62, 0, 0.05, 0.95, DARK), box(3.3, 0.03, 2.5, 0, 0.015, 0, DARK)];
  for (let i = 0; i < 10; i++) parts.push(box(0.025, 0.78, 0.02, -1.44 + i * 0.32, 0.5, 1.255, DARK));
  for (const s of [-1, 1]) parts.push(box(0.08, 0.95, 1.9, s * 1.62, 0.475, -0.28, WOOD), box(0.1, 2.52, 0.1, s * 1.62, 1.26, 1.2, DARK), box(0.1, 2.9, 0.1, s * 1.62, 1.45, -1.2, DARK), box(0.06, 0.4, 0.05, s * 1.2, 2.62, 1.47, DARK));
  for (let i = 0; i < 10; i++) { // awning: 2.95 high at the back, 2.45 at the front
    const x = -1.62 + i * 0.36, hex = i & 1 ? CREAM : RED;
    parts.push(box(0.36, 0.035, 3.24, x, 2.7, 0.25, hex, 0.155), half(0.18, 0.025, -HP, x, 2.44, 1.85, hex));
  }
  parts.push(box(3.14, 0.78, 0.05, 0, 3.02, 1.5, DARK));
  parts.push(paint(new THREE.SphereGeometry(1, 14, 4, 0, HP * 4, 0, HP).scale(1.72, 0.13, 1.25).rotateX(0.155).translate(0, 2.74, 0), 0xb4bcc8)); // snow on the roof, upper half only
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(box(0.1, 0.78, 0.025, s * 1.62, 0.5, -0.98 + i * 0.35, DARK)); // gaps between the side boards
  // oven: stone foot, brick dome, arch, chimney through the roof
  parts.push(box(1.3, 0.94, 1, -0.85, 0.47, -0.6, STONE), box(1.36, 0.06, 1.06, -0.85, 0.95, -0.6, DARK), ball(-0.85, 0.97, -0.62, 0.6, 0.56, 0.5, 0x9a5638, 0, 18), half(0.36, 0.3, HP, -0.85, 0.98, -0.18, 0x7a4430),
    tube(0.1, 0.12, 2.3, -0.85, 2.45, -0.8, 0x4a4d52), tube(0.17, 0.17, 0.05, -0.85, 3.62, -0.8, 0x4a4d52));
  for (let i = 0; i < 4; i++) parts.push(limb([-1.35 + i * 0.1, 0.1, 0], [-1.35 + i * 0.1, 0.1, 0.4], 0.05, 0.05, i & 1 ? WOOD : 0x7d5836)); // fire wood
  // on the counter: a pizza, take-away boxes, oil, a pot of basil
  parts.push(tube(0.24, 0.22, 0.03, -0.75, 0.995, 0.98, 0xb8813f), tube(0.2, 0.2, 0.012, -0.75, 1.014, 0.98, 0xd9a441));
  for (let i = 0; i < 6; i++) parts.push(tube(0.035, 0.035, 0.012, -0.75 + Math.sin(i * 2.4) * (0.06 + i * 0.015), 1.022, 0.98 + Math.cos(i * 2.4) * (0.06 + i * 0.015), i % 3 ? 0x8f2a1c : 0x3f6a30));
  for (let i = 0; i < 4; i++) parts.push(box(0.42, 0.045, 0.42, 1.24 + (i & 1) * 0.02, 1.003 + i * 0.048, 0.93, i & 1 ? 0xbfa57c : 0xcdb48c));
  parts.push(tube(0.035, 0.04, 0.2, -0.3, 1.08, 1.12, 0x5a6a24), tube(0.012, 0.018, 0.08, -0.3, 1.22, 1.12, 0x5a6a24), tube(0.07, 0.05, 0.11, -1.35, 1.035, 1.05, 0x9a5638), ball(-1.35, 1.14, 1.05, 0.1, 0.08, 0.1, 0x3f6a30, 0, 8));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: 0x140b05 }); // a little warm light of its own
  const root = new THREE.Group();
  root.position.set(X, 0, Z);
  const stand = new THREE.Mesh(mergeGeometries(parts), mat);
  stand.castShadow = true;
  root.add(stand);

  // ---------- sign, fire and bulbs are one unlit mesh: the lowest strip of the texture is white ----------
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#2a150d'; g.fillRect(0, 0, 512, 112);
  g.strokeStyle = '#d9a441'; g.lineWidth = 3; g.strokeRect(6, 6, 500, 100);
  g.fillStyle = '#d9a441'; g.beginPath(); g.moveTo(22, 26); g.lineTo(86, 38); g.lineTo(38, 94); g.closePath(); g.fill(); // a slice
  g.fillStyle = '#a83524'; for (const [x, y] of [[40, 42], [62, 45], [44, 66]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f3e3c8'; g.font = 'italic 700 54px Georgia, serif'; g.fillText('FORNO LOOP', 294, 46, 390);
  g.fillStyle = '#d9a441'; g.font = '19px monospace'; g.fillText('for (slice of pizza) eat(slice)', 294, 87, 390);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const lit = (geo, hex, k) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.05); return paint(geo, hex, k); };
  const board = new THREE.PlaneGeometry(3, 0.656).translate(0, 3.02, 1.53);
  for (let i = 0, uv = board.attributes.uv; i < uv.count; i++) uv.setY(i, 0.125 + 0.875 * uv.getY(i));
  const lights = [paint(board, 0xffffff, 0.9),
    lit(new THREE.CircleGeometry(0.27, 16, 0, Math.PI).translate(-0.85, 0.985, -0.022), 0xff4a10, 1.6),
    lit(new THREE.CircleGeometry(0.17, 12, 0, Math.PI).translate(-0.85, 0.985, -0.016), 0xffa838, 2.6)];
  for (let i = 0; i < 8; i++) lights.push(lit(new THREE.SphereGeometry(0.035, 8, 6).translate(-1.44 + i * 0.411, 2.2 - (i & 1) * 0.04, 1.72), 0xffc27a, 3));
  const glow = new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ map: tex, vertexColors: true }));
  root.add(glow);

  // ---------- Arturo, the cook: 1.78 m, feet at 0, he looks to +z ----------
  const man = new THREE.Group();
  man.position.set(0.45, 0, 0.05);
  man.rotation.order = 'YXZ';
  const him = [
    ball(-0.09, 0.05, 0.04, 0.05, 0.05, 0.12, 0x15110f), ball(0.09, 0.05, 0.04, 0.05, 0.05, 0.12, 0x15110f), tube(0.085, 0.062, 0.8, -0.09, 0.45, 0, CLOTH), tube(0.085, 0.062, 0.8, 0.09, 0.45, 0, CLOTH), tube(0.17, 0.155, 0.18, 0, 0.87, 0, CLOTH, 0.68),
    tube(0.19, 0.165, 0.46, 0, 1.17, 0, SHIRT, 0.6), tube(0.2, 0.176, 0.44, 0, 1.14, 0, VEST, 0.64), ball(0, 1.375, 0, 0.215, 0.075, 0.115, SHIRT), ball(0, 1.29, 0.1, 0.048, 0.12, 0.035, SHIRT), // shirt and waistcoat
    ball(0, 1.12, 0.122, 0.009, 0.009, 0.008, GOLD, 0, 6), ball(0, 1.05, 0.119, 0.009, 0.009, 0.008, GOLD, 0, 6),
    paint(new THREE.CylinderGeometry(0.182, 0.205, 0.5, 14, 1, true, -HP, Math.PI).scale(1, 1, 0.72).translate(0, 0.73, 0), CREAM), tube(0.186, 0.186, 0.04, 0, 0.975, 0, 0xc9b894, 0.7), // apron
    tube(0.05, 0.056, 0.14, 0, 1.47, 0, SKIN), tube(0.063, 0.068, 0.035, 0, 1.435, 0, SHIRT), ball(-0.028, 1.425, 0.085, 0.03, 0.018, 0.014, 0x1d1d22, -0.2, 8), ball(0.028, 1.425, 0.085, 0.03, 0.018, 0.014, 0x1d1d22, 0.2, 8), // bow tie
    ball(0, 1.62, 0, 0.095, 0.125, 0.11, SKIN, 0, 18), ball(0, 1.64, -0.02, 0.1, 0.11, 0.106, HAIR, 0, 14), ball(-0.1, 1.62, 0, 0.014, 0.028, 0.02, SKIN, 0, 8), ball(0.1, 1.62, 0, 0.014, 0.028, 0.02, SKIN, 0, 8),
    ball(0, 1.615, 0.115, 0.014, 0.024, 0.02, 0xb87d5a, 0, 8), ball(0, 1.553, 0.092, 0.02, 0.006, 0.01, 0x8a4538, 0, 8),
  ];
  for (const s of [-1, 1]) him.push(ball(s * 0.036, 1.645, 0.095, 0.011, 0.011, 0.01, 0x1c120c, 0, 8), ball(s * 0.038, 1.673, 0.092, 0.022, 0.006, 0.01, HAIR, s * -0.12, 8),
    ball(s * 0.03, 1.582, 0.103, 0.034, 0.013, 0.016, 0x5c5854, s * -0.22, 10), ball(s * 0.066, 1.584, 0.084, 0.013, 0.008, 0.01, 0x5c5854, s * 0.8, 8)); // eyes, brows, moustache with raised tips
  him.push(tube(0.108, 0.103, 0.1, 0, 1.745, 0, 0xf0ede4), ball(0, 1.86, 0, 0.135, 0.09, 0.135, 0xf0ede4));
  for (let i = 0; i < 5; i++) him.push(ball(Math.sin(i * 1.257) * 0.08, 1.85, Math.cos(i * 1.257) * 0.08, 0.075, 0.07, 0.075, 0xf0ede4, 0, 8));
  const arms = new THREE.Mesh(mergeGeometries([-1, 1].flatMap(s => [
    limb([s * 0.2, 0, 0], [s * 0.245, -0.27, 0.05], 0.056, 0.047, SHIRT), ball(s * 0.245, -0.27, 0.05, 0.048, 0.048, 0.048, SHIRT, 0, 8),
    limb([s * 0.245, -0.27, 0.05], [s * 0.2, -0.25, 0.15], 0.048, 0.046, SHIRT), limb([s * 0.2, -0.25, 0.15], [s * 0.11, -0.21, 0.3], 0.036, 0.028, SKIN), ball(s * 0.1, -0.2, 0.33, 0.036, 0.024, 0.045, SKIN, 0, 8),
  ])), mat);
  arms.position.y = 1.38;
  const dough = new THREE.Mesh(mergeGeometries([ball(0, 0, 0, 0.18, 0.014, 0.17, 0xe2c898, 0, 14), paint(new THREE.TorusGeometry(0.165, 0.016, 6, 16).rotateX(HP), 0xd6b880)]), mat);
  dough.position.z = 0.33;
  man.add(new THREE.Mesh(mergeGeometries(him), mat), arms, dough);
  root.add(man);
  G.scene.add(root);
  G.world?.solid?.(X, Z, 3.4, 2.6);
  G.markers?.set?.('pizzeria', { x: X, z: Z, color: '#ffd9a0' });

  // ---------- the light over the customer; drawn once on the title screen too, so the first job does not wait for its shader ----------
  const beam = new THREE.CylinderGeometry(1.5, 1.5, 90, 20, 6, true).translate(0, 45, 0), bp = beam.attributes.position, bc = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) { const k = 0.6 * (1 - bp.getY(i) / 90) ** 1.6; bc.set([k, k * 0.42, k * 0.12], i * 3); }
  beam.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const pillar = new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  pillar.frustumCulled = false;
  pillar.scale.setScalar(0.001);
  G.scene.add(pillar);

  // ---------- countdown. Tall screens: the gap between small map and cash, under the gear. Short wide screens: right of the toasts, under the cash ----------
  const hud = document.createElement('div'), short = matchMedia('(max-height:480px) and (min-width:560px)');
  const place = () => {
    hud.style.cssText = 'position:absolute;width:54px;padding:3px 0;text-align:center;pointer-events:none;white-space:pre;font-size:11px;line-height:14px;color:#ffd9a0;background:#0b0e13b8;border-radius:6px;'
      + (short.matches ? 'right:calc(160px + env(safe-area-inset-right,0px));top:calc(110px + env(safe-area-inset-top,0px));'
        : 'left:calc(50% - 61px + (env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)) / 2);top:calc(52px + env(safe-area-inset-top,0px));')
      + 'display:' + (job ? 'block' : 'none');
  };
  let job = null, streak = 0, heal = 0, stay = 0, pause = 0, tick = 0, bow = 0, shown = '';
  short.addEventListener?.('change', place);
  place();
  (document.getElementById('hud') || document.body).appendChild(hud);

  const say = t => G.toast?.('Arturo: "' + t + '"');
  function start(car) {
    pause = 3; // also the wait before the next try when no good address is found
    for (let i = 0; i < 12; i++) {
      const s = G.world?.sidewalkPoint?.({ x: X, z: Z }, 60, 200);
      if (!s) return;
      const d = Math.hypot(s.x - X, s.z - Z);
      if (!(d >= 60 && d <= 200) || G.world.blocked?.(s.x, s.z, 0.6)) continue;
      const road = Math.abs(s.x - X) + Math.abs(s.z - Z); // streets have right angles; a sprint is 6.6 m/s
      job = { x: s.x, z: s.z, pay: Math.round(20 + d / 2), left: Math.ceil(car ? 10 + road / 7 : 10 + road / 4.5) };
      pillar.position.set(s.x, 0, s.z);
      G.markers?.set?.('pizza', { x: s.x, z: s.z, color: '#ff8a3c' });
      hud.style.display = 'block';
      tick = 0; bow = 1;
      say('Bring this pizza to the orange light, please. $' + job.pay + ' and a tip if you are fast.');
      G.audio?.play?.('pickup', 0.8);
      return;
    }
  }
  function end() {
    job = null; pause = 4; stay = 0;
    hud.style.display = 'none';
    G.markers?.delete?.('pizza');
  }
  function fail(text) { end(); streak = 0; G.toast?.(text); G.audio?.play?.('thud', 0.8); }
  function deliver() {
    const tip = Math.floor(job.left * 2), extra = Math.min(250, streak * 25), pay = job.pay;
    end(); streak++;
    G.addCash?.(pay + tip + extra);
    G.toast?.('Pizza delivered. $' + pay + ' + $' + tip + ' tip' + (extra ? ' + $' + extra + ' for ' + streak + ' in a row' : ''));
    G.audio?.play?.('pickup', 1);
  }

  function animate(dt, P) {
    const cam = G.camera?.position;
    if (cam && Math.hypot(cam.x - X, cam.z - Z) > 70) return;
    const t = G.time % TOSS, u = (t - TOSS + FLY) / FLY, fly = Math.max(0, u), arc = Math.sin(Math.PI * fly);
    const dip = 0.12 * (u < 0 ? Math.max(0, 1 + u * 3) : 1 - u); // the hands go down a little before the throw
    arms.rotation.x = dip - 0.6 * arc;
    dough.position.y = 1.21 - 0.32 * dip + 3.8 * fly * (1 - fly);
    dough.rotation.set(0.35 * Math.sin(fly * Math.PI * 2), G.time * 5, 0);
    dough.scale.setScalar(1 + 0.3 * arc);
    glow.material.color.setScalar(0.97 + 0.05 * Math.sin(G.time * 9) * Math.sin(G.time * 5.3));
    // he turns to a guest and bows when he hands something over
    const dx = P.pos.x - X - 0.45, dz = P.pos.z - Z, near = dz > 0 && dx * dx + dz * dz < 80;
    const want = near ? Math.max(-0.7, Math.min(0.7, Math.atan2(dx, dz))) : Math.sin(G.time * 0.4) * 0.2;
    man.rotation.y += (want - man.rotation.y) * Math.min(1, 4 * dt);
    bow = Math.max(0, bow - dt);
    man.rotation.x = 0.16 * Math.sin(bow * Math.PI);
  }

  function update(dt) {
    const P = G.player;
    if (!P) return;
    pillar.visible = !!job || !G.running;
    animate(dt, P);
    if (!G.running) return;
    heal -= dt; pause -= dt;
    if (P.dead) { stay = 0; if (job) fail('Delivery failed. The driver crashed. The pizza is fine.'); return; }

    const r = Math.hypot(P.pos.x - X, P.pos.z - FRONT), car = P.car;
    if (!car && r < 2 && P.hp < 100 && heal <= 0) {
      P.hp = 100; heal = HEAL_WAIT; bow = 1;
      say(pick(SLICE));
      G.audio?.play?.('pickup', 0.7);
    }
    if (!job) {
      stay = (car ? r < 7 && Math.abs(car.speed || 0) < 1 : r < 2) ? stay + dt : 0;
      if (stay > (car ? 0.5 : STAY) && pause <= 0) start(!!car);
      return;
    }
    job.left -= dt;
    const w = 1 + 0.08 * Math.sin(G.time * 4);
    pillar.scale.set(w, 1, w);
    const d = Math.hypot(P.pos.x - job.x, P.pos.z - job.z);
    if (d < (car ? 7 : 3.5) && (!car || Math.abs(car.speed || 0) < 5)) return deliver();
    if (job.left <= 0) return fail(pick(LATE));
    if ((tick -= dt) > 0) return;
    tick = 0.2;
    const s = Math.ceil(job.left), text = 'PIZZA\n' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '\n' + (car && d < 15 ? 'STOP' : Math.round(d) + ' m');
    if (text !== shown) { shown = text; hud.textContent = text; hud.style.color = s <= 10 ? '#ff7a6a' : '#ffd9a0'; }
  }
  return { update };
}
