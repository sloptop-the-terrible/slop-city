// SLOP CITY random events. The clock decides, so all players get the same event at the same moment.
import * as THREE from 'three';

const EVERY = 120, LAST = 22, N = 10, COINS = 60; // seconds between events, seconds of one event, meteors in the air, coins
const KINDS = [
  ['meteor', 'METEOR SHOWER. The backup server is falling from the sky.'],
  ['coins', 'COIN RUSH. The bank has a memory leak. Take the money!'],
  ['moon', 'LOW GRAVITY. Somebody commented out the physics.'],
];
const rnd = (a, b) => a + Math.random() * (b - a);

export function createEvents(G) {
  const P = G.player, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const batch = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(m);
    return m;
  };
  const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const rock = batch(new THREE.IcosahedronGeometry(0.8, 1), new THREE.MeshBasicMaterial({ color: 0xffc070 }), N);
  const tail = batch(new THREE.ConeGeometry(0.75, 11, 10, 1, true).translate(0, 5.5, 0), glow(0xff6a1a, 0.5), N);
  const mark = batch(new THREE.RingGeometry(3.1, 3.6, 32).rotateX(-Math.PI / 2), glow(0xff4020, 0.8), N);
  const gold = batch(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffc830, emissive: 0x8a5a00, metalness: 0.6, roughness: 0.3 }), COINS);
  const met = Array.from({ length: N }, () => ({ t: 0, x: 0, z: 0 })), coin = Array.from({ length: COINS }, () => ({ on: false, x: 0, z: 0, y: 0 }));
  let kind = null, left = 0, slot = Math.floor(Date.now() / 1000 / EVERY), wait = 0, got = 0;

  function free(near, far) { // a free place outdoors round the player
    for (let k = 0; k < 12; k++) {
      const a = rnd(0, 6.283), d = rnd(near, far), x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d;
      if (Math.abs(x) < 104 && Math.abs(z) < 104 && !G.world?.blocked?.(x, z, 0.6) && !G.world?.indoors?.(x, z)) return V.set(x, 0, z);
    }
    return null;
  }
  function start(k) {
    kind = KINDS[k][0]; left = LAST; wait = 1.5; got = 0;
    G.toast?.(KINDS[k][1]); G.audio?.play?.('siren', 0.5);
    if (kind === 'coins') for (const c of coin) { const p = free(4, 45); c.on = !!p; if (p) { c.x = p.x; c.z = p.z; c.y = rnd(12, 40); } }
    if (kind === 'moon') G.grav = 0.22;
  }
  function stop() {
    if (kind === 'coins' && got) G.toast?.('COIN RUSH is over. You took ' + got + ' coins, $' + got * 25 + '.');
    if (kind === 'moon') G.toast?.('Gravity is back. Mind the step.');
    kind = null; G.grav = 1;
    for (const c of coin) c.on = false;
  }
  function update(dt) {
    const now = Math.floor(Date.now() / 1000 / EVERY);
    if (now !== slot) { slot = now; if (G.running) start(now % KINDS.length); }
    if (kind && (left -= dt) <= 0) stop();

    if (kind === 'meteor' && (wait -= dt) <= 0 && left > 2) {
      const m = met.find(q => q.t <= 0), p = m && free(5, 38);
      wait = rnd(0.25, 0.6);
      if (p) { m.x = p.x; m.z = p.z; m.t = 1.7; }
    }
    let n = 0;
    for (const m of met) {
      if (m.t <= 0) continue;
      if ((m.t -= dt) <= 0) { G.combat?.blast?.(m.x, 0.5, m.z, 5, 70, false); continue; }
      const up = m.t * 42; // it comes in at an angle, the ring shows where it lands
      Q.setFromEuler(E.set(0, 0, -0.42));
      V.set(m.x + up * 0.45, 0.6 + up, m.z);
      rock.setMatrixAt(n, M.compose(V, Q, S.set(1, 1, 1)));
      tail.setMatrixAt(n, M);
      mark.setMatrixAt(n++, M.makeScale(1.6 - m.t * 0.35, 1, 1.6 - m.t * 0.35).setPosition(m.x, 0.09, m.z));
    }
    for (const b of [rock, tail, mark]) { b.count = n; b.visible = n > 0; if (n) b.instanceMatrix.needsUpdate = true; }

    let g = 0;
    if (kind === 'coins') {
      const r = P.car ? 3 : 1.5;
      Q.setFromEuler(E.set(0, G.time * 3, 0));
      for (const c of coin) {
        if (!c.on) continue;
        c.y = Math.max(0.8, c.y - 22 * dt);
        if (!P.dead && c.y < 2.5 && Math.abs(c.x - P.pos.x) < r && Math.abs(c.z - P.pos.z) < r) { c.on = false; got++; G.addCash?.(25); G.audio?.play?.('pickup', 0.7); continue; }
        gold.setMatrixAt(g++, M.compose(V.set(c.x, c.y + Math.sin(G.time * 4 + c.x) * 0.1, c.z), Q, S.set(1, 1, 1)));
      }
    }
    gold.count = g; gold.visible = g > 0; if (g) gold.instanceMatrix.needsUpdate = true;
  }
  return { update, start };
}
