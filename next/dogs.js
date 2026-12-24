// SLOP CITY dogs: a streak reward. The pack hunts real players first, then the crowd.
// Every player sees the pack, only the phone of its owner deals the bites.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

const PACK = 6, MAX = 24, LIFE = 25, SPEED = 9.5, BITE = 1.5;
const COAT = 0x1d1713, TAN = 0x7a5230;

export function createDogs(G) {
  // ---------- one dog, nose to +z: body and leg are two instanced meshes ----------
  const tint = (g, hex) => {
    g = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  };
  const ball = (x, y, z, w, h, d, hex) => tint(new THREE.SphereGeometry(1, 10, 7).scale(w, h, d).translate(x, y, z), hex);
  const rod = (r1, r2, len, tilt, x, y, z, hex) => tint(new THREE.CylinderGeometry(r1, r2, len, 7).rotateX(tilt).translate(x, y, z), hex);
  const body = mergeGeometries([
    ball(0, 0.55, 0.2, 0.125, 0.17, 0.26, COAT), ball(0, 0.56, -0.1, 0.115, 0.135, 0.3, COAT), ball(0, 0.54, -0.32, 0.12, 0.15, 0.17, COAT), ball(0, 0.47, 0.17, 0.1, 0.12, 0.2, TAN),
    rod(0.075, 0.11, 0.3, 0.75, 0, 0.7, 0.42, COAT), ball(0, 0.81, 0.55, 0.085, 0.085, 0.11, COAT), rod(0.034, 0.055, 0.17, Math.PI / 2, 0, 0.785, 0.7, TAN), ball(0, 0.795, 0.785, 0.024, 0.02, 0.02, 0x050505),
    rod(0.004, 0.036, 0.12, -0.1, -0.055, 0.92, 0.52, COAT), rod(0.004, 0.036, 0.12, -0.1, 0.055, 0.92, 0.52, COAT), rod(0.045, 0.016, 0.42, 0.85, 0, 0.45, -0.6, COAT),
    ball(-0.045, 0.835, 0.63, 0.012, 0.012, 0.012, 0xffc070), ball(0.045, 0.835, 0.63, 0.012, 0.012, 0.012, 0xffc070), rod(0.1, 0.112, 0.045, 0.75, 0, 0.655, 0.38, 0x7a1c16), // eyes, collar
  ]);
  const leg = mergeGeometries([rod(0.055, 0.03, 0.28, 0.12, 0, -0.13, 0, COAT), rod(0.028, 0.022, 0.24, -0.12, 0, -0.37, 0, TAN), ball(0, -0.485, 0.03, 0.032, 0.022, 0.05, TAN)]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const mesh = (geo, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(m); return m; };
  const bodies = mesh(body, MAX), legs = mesh(leg, MAX * 4);

  const pack = [], root = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const self = { me: true, pos: G.player.pos };
  // owner: id of the player who released a pack from the network, null for your own pack
  function release(x, z, owner = null) {
    for (let i = 0; i < PACK && pack.length < MAX; i++) {
      const a = i / PACK * Math.PI * 2;
      pack.push({ pos: new THREE.Vector3(x + Math.sin(a) * 2.5, 0, z + Math.cos(a) * 2.5), h: a, v: 0, owner, prey: null, preyId: null, think: Math.random() * 0.3, bite: 0, detour: 0, side: i & 1 ? 1 : -1, phase: Math.random() * 6, life: LIFE + Math.random() * 2 });
    }
    G.audio?.play?.('bark', 1, Math.hypot(x - G.player.pos.x, z - G.player.pos.z));
  }
  const alive = t => t.me ? !G.player.dead && !G.player.car : 'inCar' in t ? t.hp > 0 && !t.safe && !t.inCar : !t.dead;
  function choose(d) { // nearest real player on foot within 90 m, else the nearest of the crowd
    let best = null, bestId = null, near = 90;
    const look = (t, id = null) => { if (!alive(t)) return; const r = Math.hypot(t.pos.x - d.pos.x, t.pos.z - d.pos.z); if (r < near) { near = r; best = t; bestId = id; } };
    G.remotes.forEach((r, id) => { if (id !== d.owner) look(r, id); });
    if (d.owner !== null) look(self);
    if (!best) { near = 45; G.people?.list?.forEach(look); }
    d.prey = best; d.preyId = bestId; // a remote player is not in the crowd list: the hit must go over the wire
  }
  function bite(d) {
    d.bite = 0.7;
    G.audio?.play?.('bark', 0.8, Math.hypot(d.pos.x - G.player.pos.x, d.pos.z - G.player.pos.z));
    if (d.owner !== null) return; // the owner's phone counts
    const t = d.prey;
    if (d.preyId !== null) G.hitRemote?.(d.preyId, 'inCar' in t && t.inCar ? 12 : 25);
    else G.asReward(() => G.people?.hit?.(t, 25, true));
  }
  function update(dt) {
    for (let i = pack.length - 1; i >= 0; i--) {
      const d = pack[i];
      if ((d.life -= dt) <= 0) { pack.splice(i, 1); continue; }
      d.bite -= dt; d.detour -= dt;
      if ((d.think -= dt) <= 0 || (d.prey && !alive(d.prey))) { d.think = 0.5; choose(d); }
      let want = 0;
      if (d.prey) {
        const dx = d.prey.pos.x - d.pos.x, dz = d.prey.pos.z - d.pos.z, r = Math.hypot(dx, dz);
        const to = Math.atan2(dx, dz) + (d.detour > 0 ? d.side * 1.5 : 0), turn = Math.atan2(Math.sin(to - d.h), Math.cos(to - d.h));
        d.h += Math.max(-7 * dt, Math.min(7 * dt, turn));
        want = r > BITE * 0.7 ? SPEED : 0;
        if (r < BITE && d.bite <= 0 && (d.prey.pos.y || 0) < 1.2) bite(d);
      }
      d.v += (want - d.v) * Math.min(1, 5 * dt);
      const x = d.pos.x, z = d.pos.z;
      d.pos.x += Math.sin(d.h) * d.v * dt; d.pos.z += Math.cos(d.h) * d.v * dt;
      G.world?.collide?.(d.pos, 0.35, false); // dogs stay outside: a room is a safe place
      if (d.detour <= 0 && d.v > 5 && Math.hypot(d.pos.x - x, d.pos.z - z) < d.v * dt * 0.4) { d.detour = 1.2; if (Math.random() < 0.3) d.side = -d.side; } // along the wall, round the corner
      d.phase += d.v * dt * 2.1;
    }
    let n = 0;
    for (const d of pack) {
      const run = Math.min(1, d.v / 6), hop = Math.sin(d.phase);
      e.set(-hop * 0.13 * run, d.h, 0);
      root.compose(at.set(d.pos.x, Math.max(0, hop) * 0.09 * run - Math.max(0, 0.5 - d.life), d.pos.z), q.setFromEuler(e), ONE); // sinks away at the end
      bodies.setMatrixAt(n, root);
      for (let k = 0; k < 4; k++) { // gallop: front pair against back pair
        const front = k < 2, swing = Math.sin(d.phase + (front ? 0 : 2.4) + (k & 1) * 0.5) * 0.85 * run;
        part.makeRotationX(swing).setPosition(k & 1 ? 0.075 : -0.075, 0.5, front ? 0.26 : -0.34).premultiply(root);
        legs.setMatrixAt(n * 4 + k, part);
      }
      n++;
    }
    bodies.count = n; legs.count = n * 4; bodies.visible = legs.visible = n > 0;
    if (n) bodies.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true;
  }
  return { release, update };
}
