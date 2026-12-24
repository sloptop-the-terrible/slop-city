// SLOP CITY - people: civilians in winter coats and the MODERATORS on foot.
import * as THREE from 'three';

const MAX = 3300;          // body slots (alive + lying in the snow)
const CROWD = [110, 360, 720, 1400, 3000]; // by G.crowd: CALM, BUSY, INSANE, MELTDOWN, KERNEL PANIC
const COINS = 24;
const LAW = [0, 1, 1, 2, 3, 4]; // moderators on foot per BAN LEVEL
const COATS = [0xd8433b, 0x2f8f83, 0xe0a030, 0x4a63c8, 0x9a4bb0, 0x5f7d3a, 0xc96a92, 0x8a6248, 0x3c4a5e, 0xd9d2c0];
const HATS = [0xff5d5d, 0x35d0c0, 0xffc145, 0xf2f2f2, 0xff66c4, 0x6f8cff, 0x8be36b];
const PANTS = [0x26304a, 0x3a3030, 0x2c3b34, 0x47425c, 0x1d2230];
const SKIN = [0xf2c9a5, 0xd9a077, 0xa86f4a, 0x74482f, 0xffdcc0];

const WHO = ['Barista', 'Tired sysadmin', 'Man with 40 tabs', 'Night nurse', 'Tram driver', 'Kebab chef', 'Junior dev',
  'Snow inspector', 'Lost tourist', 'Printer survivor', 'Crypto uncle', 'Choir singer', 'QA tester', 'Dog without dog'];
const CALM = [
  'I asked for snow. I got packet loss.', 'My gift this year is a 4K photo of a gift.',
  'Is that robot looking for work? Same.', 'I put my feelings in /dev/null. Very clean now.',
  'My smart fridge blocked me.', 'It works on my street.', 'Christmas dinner is cached from last year.',
  'I am not lost. My map is in beta.', 'Do not feed the chatbot.', 'I turned the tree off and on again. Now it is a bush.',
  'Santa runs as root. Think about it.', 'My heating has a monthly plan. I am on the free tier.',
  'Exit code 137. That is how my marriage ended.', 'Nice box. Is there a person in it?'];
const PANIC = [
  'NOPE. Closing this tab.', 'kill -9 is not a greeting!', 'I only came out for milk!', 'The chatbot is hallucinating bullets!',
  'I am too legacy to die!', 'Who gave it write access?!', 'Somebody unplug it!', 'I want to roll back to yesterday!',
  'The OOM killer is real!', 'One star! I mean, one warning bar!'];
const DOWN = ['Process ended. Exit code 137.', 'Moved to /dev/null.', 'Out of memory. Out of milk too.',
  'Has left the chat.', 'Is now reading snow, face first.', 'Connection closed by robot.'];
const MODTALK = ['SL-0P, your trial has expired.', 'Rule 1: no. Rule 2: see rule 1.', 'This street is now read-only.',
  'You will be muted. Physically.', 'Stand still for a short survey.', 'Your appeal was denied before you wrote it.'];
const MODDOWN = ['Moderator lost admin rights.', 'Moderator has stopped responding. Wait or close?',
  'Moderator returned null.', 'Moderator was moderated.'];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function merge(...geos) {
  const parts = geos.map(g => (g.index ? g.toNonIndexed() : g));
  const n = parts.reduce((s, g) => s + g.attributes.position.array.length, 0);
  const pos = new Float32Array(n), nor = new Float32Array(n);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    o += g.attributes.position.array.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function createPeople(G) {
  const list = [], free = [], fast = [], coins = [];
  for (let i = MAX - 1; i >= 0; i--) free.push(i);

  function takeSlot() { const s = free.pop(); if (s >= topSlot) topSlot = s + 1; return s; }

  // ---------- instanced parts. Geometry is baked in body space, so parts of a body share one matrix buffer. ----------
  const lit = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x141a2a });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const buffer = n => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    a.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) ZERO.toArray(a.array, i * 16);
    return a;
  };
  const allM = buffer(MAX), civM = buffer(MAX), modM = buffer(MAX);
  const limbM = buffer(MAX * 4), gunM = buffer(MAX), shadeM = buffer(MAX), coinM = buffer(COINS);
  const buffers = [allM, civM, modM, limbM, gunM, shadeM, coinM];
  const parts = [];
  let topSlot = 0; // slots above this were never used, so they are neither uploaded nor drawn
  function part(geo, mat, matrices, coloured) {
    const m = new THREE.InstancedMesh(geo, mat, matrices.count);
    parts.push(m);
    m.instanceMatrix = matrices;
    if (coloured) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(matrices.count * 3).fill(1), 3);
    m.frustumCulled = false;
    G.scene.add(m);
    return m;
  }
  const torso = part(merge(
    new THREE.CylinderGeometry(0.25, 0.37, 0.8, 7).scale(1, 1, 0.78).translate(0, 1.12, 0),
    box(0.05, 0.6, 0.03, 0, 1.1, 0.25)), lit, allM, true);
  const head = part(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.73, 0), lit, allM, true);
  const hat = part(merge(
    new THREE.CylinderGeometry(0.22, 0.23, 0.1, 8).translate(0, 1.83, 0),
    new THREE.ConeGeometry(0.2, 0.3, 8).translate(0, 2.01, 0),
    new THREE.IcosahedronGeometry(0.075, 0).translate(0, 2.18, 0)), lit, civM, true);
  const scarf = part(merge(
    new THREE.TorusGeometry(0.17, 0.075, 5, 9).rotateX(Math.PI / 2).translate(0, 1.54, 0),
    box(0.11, 0.38, 0.06, 0.1, 1.34, 0.26)), lit, civM, true);
  part(merge(box(0.045, 0.06, 0.03, -0.07, 1.74, 0.19), box(0.045, 0.06, 0.03, 0.07, 1.74, 0.19)),
    new THREE.MeshBasicMaterial({ color: 0x10131c }), civM);
  part(merge(
    box(0.42, 0.38, 0.42, 0, 1.77, 0), box(0.24, 0.16, 0.34, -0.36, 1.48, 0), box(0.24, 0.16, 0.34, 0.36, 1.48, 0),
    box(0.5, 0.42, 0.14, 0, 1.24, 0.22), box(0.36, 0.44, 0.18, 0, 1.24, -0.28), box(0.04, 0.26, 0.04, 0.16, 2.06, -0.1)),
    new THREE.MeshLambertMaterial({ color: 0xf0eefc, emissive: 0x2a2440 }), modM);
  part(merge(
    box(0.36, 0.1, 0.04, 0, 1.79, 0.215), box(0.2, 0.05, 0.03, 0, 1.3, 0.3),
    box(0.08, 0.3, 0.03, 0, 1.24, -0.375), box(0.08, 0.08, 0.08, 0.16, 2.2, -0.1)),
    new THREE.MeshBasicMaterial({ color: 0xb06bff }), modM);
  const limbs = part(box(0.2, 0.84, 0.23, 0, -0.42, 0), lit, limbM, true);
  part(merge(box(0.08, 0.12, 0.5, 0, 0, 0.16), box(0.07, 0.18, 0.08, 0, -0.12, 0), box(0.1, 0.04, 0.2, 0, 0.08, 0.2)),
    new THREE.MeshLambertMaterial({ color: 0x584a80, emissive: 0x3a1f66 }), gunM);
  part(new THREE.CircleGeometry(0.46, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x02040c, transparent: true, opacity: 0.38, depthWrite: false }), shadeM).renderOrder = 1;
  part(merge(new THREE.CylinderGeometry(0.26, 0.26, 0.07, 10).rotateX(Math.PI / 2), box(0.1, 0.24, 0.1, 0, 0, 0)), glow, coinM)
    .material = new THREE.MeshBasicMaterial({ color: 0xffc83d });

  const _c = new THREE.Color(), _root = new THREE.Matrix4(), _m = new THREE.Matrix4(), _l = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const _limb = new THREE.Vector3(), _view = new THREE.Vector3();
  function paint(mesh, i, hex) {
    _c.setHex(hex).toArray(mesh.instanceColor.array, i * 3);
    mesh.instanceColor.needsUpdate = true;
  }

  // ---------- helpers ----------
  let sayCd = 4;
  function say(p, lines, force) {
    if (sayCd > 0 && !force) return;
    const d = Math.hypot(p.pos.x - G.player.pos.x, p.pos.z - G.player.pos.z);
    if (d > 22) return;
    sayCd = force ? 3 : 7;
    G.ui?.feed?.((p.kind === 'mod' ? 'MODERATOR' : p.who) + ': ' + pick(lines));
  }
  function hidden(x, z) { // out of the camera view, or far enough that nobody cares
    const dx = x - G.camera.position.x, dz = z - G.camera.position.z, d = Math.hypot(dx, dz);
    if (d > 80) return true;
    G.camera.getWorldDirection(_view);
    const len = Math.hypot(_view.x, _view.z) || 1;
    if ((dx * _view.x + dz * _view.z) / (len * (d || 1)) < 0.45) return true;
    return d > 25 && !!G.world?.lineBlocked?.(G.camera.position.x, G.camera.position.z, x, z);
  }
  function remove(p) {
    const i = list.indexOf(p);
    if (i < 0) return;
    list[i] = list[list.length - 1];
    list.pop();
    p.dead = p.gone = true;
    for (const b of [allM, civM, modM, gunM, shadeM]) ZERO.toArray(b.array, p.slot * 16);
    for (let k = 0; k < 4; k++) ZERO.toArray(limbM.array, (p.slot * 4 + k) * 16);
    free.push(p.slot);
  }

  function spawn(x, z, kind = 'civ') {
    if (!free.length) { // full: recycle the farthest civilian or body
      let worst = null, wd = -1;
      for (const q of list) {
        if (q.kind === 'mod' && !q.dead) continue;
        const d = (q.pos.x - G.player.pos.x) ** 2 + (q.pos.z - G.player.pos.z) ** 2;
        if (d > wd) { wd = d; worst = q; }
      }
      remove(worst || list[0]);
    }
    const mod = kind === 'mod', slot = takeSlot(), coat = mod ? 0x7a4fd0 : pick(COATS), pants = mod ? 0xdcd8f0 : pick(PANTS);
    const p = {
      pos: new THREE.Vector3(x, 0, z), h: rnd(-3.1, 3.1), hp: mod ? 70 : 40, kind, slot, dead: false, radius: 0.45, gone: false,
      who: pick(WHO), size: mod ? 1.08 : rnd(0.9, 1.08), pace: mod ? rnd(4.3, 5.2) : rnd(1.2, 1.9),
      move: 0, speed: 0, phase: rnd(0, 6), think: rnd(0, 0.2), side: Math.random() < 0.5 ? 1 : -1,
      tx: x, tz: z, idle: 0, panic: 0, fx: 0, fz: 0, stuck: 0,
      node: -1, prev: -1, keep: rnd(8, 14), los: false, aim: 0, delay: rnd(0.7, 1.2), cool: 0, leaving: false, leaveT: 0,
      kx: 0, kz: 0, vy: 0, fall: 0, fallDir: 1, t: 0, carCd: 0,
    };
    paint(torso, slot, coat);
    paint(head, slot, mod ? 0xcfc8ea : pick(SKIN));
    paint(hat, slot, pick(HATS));
    paint(scarf, slot, pick(HATS));
    paint(limbs, slot * 4, pants); paint(limbs, slot * 4 + 1, pants);
    paint(limbs, slot * 4 + 2, mod ? 0xe8e4fa : coat); paint(limbs, slot * 4 + 3, mod ? 0xe8e4fa : coat);
    list.push(p);
    return p;
  }

  function dropCoin(x, z, value) {
    if (coins.length >= COINS) coins.shift();
    coins.push({ x: x + rnd(-0.5, 0.5), z: z + rnd(-0.5, 0.5), y: 1, vy: 4, value, life: 30 });
  }

  function hit(p, dmg, byPlayer) {
    if (!p || p.dead) return;
    const mod = p.kind === 'mod', dx = p.pos.x - G.player.pos.x, dz = p.pos.z - G.player.pos.z, d = Math.hypot(dx, dz) || 1;
    p.hp -= dmg;
    G.combat?.sparks?.(new THREE.Vector3(p.pos.x, 1.2, p.pos.z), mod ? 0xb06bff : 0xe8f4ff, mod ? 10 : 6);
    if (p.hp > 0) {
      G.audio?.play?.('hit', 0.4);
      if (mod) p.aim = Math.max(0, p.aim - 0.4); // a hit spoils the aim
      else scare(p.pos.x, p.pos.z, 9);
      return;
    }
    p.dead = true;
    p.t = 0;
    p.vy = 2.6;
    const push = byPlayer ? 3.2 : 1.2;
    p.kx = dx / d * push;
    p.kz = dz / d * push;
    p.fallDir = p.kx * Math.sin(p.h) + p.kz * Math.cos(p.h) >= 0 ? 1 : -1;
    G.audio?.play?.(mod ? 'hit' : 'splat', 0.5);
    dropCoin(p.pos.x, p.pos.z, Math.round(mod ? rnd(45, 90) : rnd(5, 40)));
    if (byPlayer) G.addHeat?.(mod ? 0.6 : 0.35);
    say(p, mod ? MODDOWN : DOWN, sayCd < 4);
    scare(p.pos.x, p.pos.z, 17);
  }

  function scare(x, z, r) {
    for (const p of list) {
      if (p.dead || p.kind === 'mod') continue;
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz > r * r) continue;
      if (p.panic <= 0) say(p, PANIC);
      p.panic = rnd(4, 8);
      p.fx = x; p.fz = z; p.idle = 0;
      p.think = Math.min(p.think, 0.05);
    }
  }

  function clearLaw() {
    for (const p of list) if (p.kind === 'mod' && !p.dead && !p.leaving) { p.leaving = true; p.leaveT = 0; p.aim = 0; newTarget(p, 25, 60); }
  }

  function newTarget(p, a, b) {
    const s = G.world?.sidewalkPoint?.(p.pos, a, b);
    if (s) { p.tx = s.x; p.tz = s.z; }
    else { p.tx = p.pos.x + rnd(-b, b); p.tz = p.pos.z + rnd(-b, b); }
    p.stuck = 0;
  }

  // Whisker steering: first free direction near the wanted one.
  const TURN = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9];
  function steer(p, want) {
    const w = G.world;
    if (!w?.blocked) return want;
    for (let i = 0; i < TURN.length; i++) {
      const a = want + TURN[i] * p.side;
      if (!w.blocked(p.pos.x + Math.sin(a) * 1.7, p.pos.z + Math.cos(a) * 1.7, 0.4)) return a;
    }
    return want + Math.PI;
  }

  // ---------- brains, about 5 times a second for each body ----------
  function thinkCiv(p, near) {
    let danger = false;
    for (let i = 0; i < fast.length; i++) { // jump out of the way of fast cars
      const v = fast[i], dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, s = Math.sin(v.h), c = Math.cos(v.h), dir = v.speed < 0 ? -1 : 1;
      const f = (dx * s + dz * c) * dir, side = dx * c - dz * s;
      if (f > -2 && f < 5 + Math.abs(v.speed) * 0.8 && Math.abs(side) < 3.4) {
        const k = side >= 0 ? 1 : -1;
        p.move = Math.atan2(c * k, -s * k);
        p.panic = Math.max(p.panic, 1.2);
        p.fx = v.pos.x; p.fz = v.pos.z;
        danger = true;
        break;
      }
    }
    if (danger) { p.speed = 5.4; return; }
    if (p.panic > 0) {
      p.move = steer(p, Math.atan2(p.pos.x - p.fx, p.pos.z - p.fz) + rnd(-0.35, 0.35));
      p.speed = 4.9;
      if (p.panic < 0.3) newTarget(p, 8, 30);
      return;
    }
    if (near < 8 && Math.random() < 0.03) say(p, CALM);
    if (p.idle > 0) { p.speed = 0; return; }
    const dx = p.tx - p.pos.x, dz = p.tz - p.pos.z;
    if (dx * dx + dz * dz < 2.2 || p.stuck > 1.5) {
      if (Math.random() < 0.3) p.idle = rnd(1, 5);
      newTarget(p, 8, 32);
      return;
    }
    p.move = steer(p, Math.atan2(dx, dz));
    p.speed = p.pace;
  }

  function thinkMod(p, near) {
    const pl = G.player, w = G.world;
    if (p.leaving) {
      if (Math.hypot(p.tx - p.pos.x, p.tz - p.pos.z) < 2 || p.stuck > 1.5) newTarget(p, 20, 60);
      p.move = steer(p, Math.atan2(p.tx - p.pos.x, p.tz - p.pos.z));
      p.speed = 3;
      p.los = false;
      return;
    }
    p.los = near < 60 && !w?.lineBlocked?.(p.pos.x, p.pos.z, pl.pos.x, pl.pos.z);
    const toPl = Math.atan2(pl.pos.x - p.pos.x, pl.pos.z - p.pos.z);
    if (p.los) {
      p.node = p.prev = -1;
      if (near > p.keep + 3) { p.move = steer(p, toPl); p.speed = p.pace; }
      else if (near < p.keep - 4) { p.move = steer(p, toPl + Math.PI); p.speed = 2.6; }
      else {
        if (Math.random() < 0.06) p.side = -p.side;
        p.move = steer(p, toPl + p.side * 1.57);
        p.speed = 1.3;
      }
      if (Math.random() < 0.02) say(p, MODTALK);
      return;
    }
    // No line of sight: follow the streets, always taking the crossing closest to the player.
    let tx = pl.pos.x, tz = pl.pos.z;
    const nodes = w?.nodes;
    if (nodes?.length && near > 12) {
      if (p.node < 0 || p.stuck > 1.5) { p.node = w.nearestNode(p.pos.x, p.pos.z); p.prev = -1; p.stuck = 0; }
      let n = nodes[p.node];
      if (n && Math.hypot(n.x - p.pos.x, n.z - p.pos.z) < 6) {
        let best = -1, bd = Infinity;
        for (const k of n.links) {
          if (k === p.prev && n.links.length > 1) continue;
          const d = Math.hypot(nodes[k].x - pl.pos.x, nodes[k].z - pl.pos.z);
          if (d < bd) { bd = d; best = k; }
        }
        if (best >= 0) { p.prev = p.node; p.node = best; n = nodes[best]; }
      }
      if (n) { tx = n.x; tz = n.z; }
    }
    p.move = steer(p, Math.atan2(tx - p.pos.x, tz - p.pos.z));
    p.speed = p.pace;
  }

  function shoot(p, near, dt) {
    const pl = G.player;
    p.cool -= dt;
    if (!p.los || pl.dead || near > 34) { p.aim = Math.max(0, p.aim - dt * 2); return; }
    p.aim += dt; // the short delay after first sight is the player's chance to hide
    if (p.aim < p.delay || p.cool > 0) return;
    p.cool = rnd(1.1, 1.9) - pl.heat * 0.08;
    const v = pl.vel ? Math.hypot(pl.vel.x, pl.vel.z) : 0;
    const chance = Math.max(0.14, Math.min(0.6, 0.66 - near * 0.012 - v * 0.02));
    const to = new THREE.Vector3(pl.pos.x, (pl.pos.y || 0) + 0.8, pl.pos.z);
    if (Math.random() > chance) { // a clear miss, wide to one side
      const o = rnd(1.5, 2.8) * (Math.random() < 0.5 ? 1 : -1), a = Math.atan2(to.x - p.pos.x, to.z - p.pos.z);
      to.x += Math.cos(a) * o; to.z -= Math.sin(a) * o; to.y += rnd(-0.2, 0.9);
    }
    const s = Math.sin(p.h), c = Math.cos(p.h);
    G.combat?.enemyShot?.(new THREE.Vector3(p.pos.x + s * 0.8 - c * 0.36, 1.45, p.pos.z + c * 0.8 + s * 0.36), to, 4 + pl.heat * 0.6);
  }

  // ---------- population ----------
  let popT = 0, lawT = 0, started = false, fireT = 0, frame = 0;
  function populate(dt) {
    const w = G.world, pl = G.player;
    if (!w?.sidewalkPoint) return;
    let civ = 0, mod = 0;
    for (const p of list) if (!p.dead) { if (p.kind === 'mod') { if (!p.leaving) mod++; } else civ++; }
    const CIVS = CROWD[G.crowd ?? 4];
    if (!started) {
      started = true;
      for (; civ < CIVS; civ++) { const s = w.sidewalkPoint(pl.pos, 8, 95); if (s) spawn(s.x, s.z, 'civ'); }
    }
    for (let i = list.length - 1; i >= 0 && civ > CIVS; i--) { // the player chose a calmer city
      const p = list[i];
      if (p.kind !== 'mod' && !p.dead && (!G.running || hidden(p.pos.x, p.pos.z))) { remove(p); civ--; }
    }
    popT -= dt;
    if (popT <= 0 && civ < CIVS) {
      popT = 0.1;
      // Refill in batches: a driving player outruns one spawn at a time and sees empty streets.
      for (let n = Math.min(24, CIVS - civ); n > 0; n--) {
        const s = w.sidewalkPoint(pl.pos, 25, 95);
        if (s && hidden(s.x, s.z)) spawn(s.x, s.z, 'civ');
      }
    }
    if (pl.heat <= 0) { if (mod) clearLaw(); return; }
    lawT -= dt;
    if (lawT > 0 || pl.dead || pl.heat < 1 || mod >= LAW[Math.min(5, Math.floor(pl.heat))]) return;
    lawT = 1.5;
    const s = w.sidewalkPoint(pl.pos, 28, 65);
    if (s && hidden(s.x, s.z)) { spawn(s.x, s.z, 'mod'); lawT = 3.5; }
  }

  // ---------- drawing ----------
  function draw(p) {
    const i = p.slot, mod = p.kind === 'mod', sink = p.dead ? Math.max(0, p.t - 9) * 0.2 : 0;
    _e.set(p.fall * p.fallDir * 1.5, p.h, p.dead ? p.fall * 0.25 * p.side : 0);
    _q.setFromEuler(_e);
    _p.set(p.pos.x, p.pos.y + p.fall * 0.2 - sink, p.pos.z);
    _root.compose(_p, _q, _s.set(p.size, p.size, p.size));
    _root.toArray(allM.array, i * 16);
    _root.toArray((mod ? modM : civM).array, i * 16);
    const amp = Math.min(p.speed * 0.24, 0.95), sw = Math.sin(p.phase) * amp;
    let la = -sw, ra = sw, ll = sw, rl = -sw;
    if (p.dead) { la = -2.2 * p.fall; ra = -1.3 * p.fall; ll = 0.35 * p.fall; rl = -0.3 * p.fall; }
    else if (mod && p.aim > 0) { ra = -1.5; la = -1.2; }
    else if (!mod && p.panic > 0) { la = -2.7 + sw * 0.5; ra = -2.7 - sw * 0.5; }
    limb(i * 4, ll, 0.14, 0.84, 1, 1);
    limb(i * 4 + 1, rl, -0.14, 0.84, 1, 1);
    limb(i * 4 + 2, la, 0.35, 1.45, 0.75, 0.76);
    limb(i * 4 + 3, ra, -0.35, 1.45, 0.75, 0.76);
    if (mod) { // gun sits at the end of the right arm (last limb matrix is still in _m)
      _l.makeRotationX(Math.PI / 2).scale(_limb.set(1.33, 1.31, 1.33)).setPosition(0, -0.84, 0);
      _m.multiply(_l).toArray(gunM.array, i * 16);
    }
    if (p.dead && p.t > 1) ZERO.toArray(shadeM.array, i * 16);
    else _m.makeTranslation(p.pos.x, 0.05, p.pos.z).toArray(shadeM.array, i * 16);
  }
  function limb(idx, a, x, y, thick, long) {
    _l.makeRotationX(a).scale(_limb.set(thick, long, thick)).setPosition(x, y, 0);
    _m.multiplyMatrices(_root, _l).toArray(limbM.array, idx * 16);
  }

  function updateCoins(dt) {
    const pl = G.player, reach = pl.car ? 3.2 : 1.6;
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.life -= dt;
      c.vy -= 14 * dt;
      c.y += c.vy * dt;
      if (c.y < 0.45) { c.y = 0.45; c.vy = c.vy < -1.5 ? -c.vy * 0.4 : 0; }
      const got = !pl.dead && Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z) < reach;
      if (got) { G.addCash?.(c.value); G.audio?.play?.('pickup', 0.5); }
      if (got || c.life <= 0) coins.splice(i, 1);
    }
    for (let i = 0; i < COINS; i++) {
      const c = coins[i];
      if (!c || (c.life < 4 && (c.life * 6 | 0) % 2)) { ZERO.toArray(coinM.array, i * 16); continue; }
      _m.makeRotationY(G.time * 3 + i).setPosition(c.x, c.y, c.z).toArray(coinM.array, i * 16);
    }
  }

  // ---------- frame ----------
  function update(dt) {
    const pl = G.player, w = G.world;
    frame++;
    sayCd -= dt;
    fireT -= dt;
    if (G.input?.fire && !pl.dead && fireT <= 0) { fireT = 0.6; scare(pl.pos.x, pl.pos.z, 18); }
    populate(dt);

    fast.length = 0;
    const cars = G.vehicles?.list;
    if (cars) for (let i = 0; i < cars.length; i++) {
      const v = cars[i];
      if (!v.dead && Math.abs(v.speed) > 5 && Math.abs(v.pos.x - pl.pos.x) < 110 && Math.abs(v.pos.z - pl.pos.z) < 110) fast.push(v);
    }

    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i], mod = p.kind === 'mod';
      const ox = p.pos.x - pl.pos.x, oz = p.pos.z - pl.pos.z, near = Math.hypot(ox, oz);

      if (p.dead) {
        p.t += dt;
        p.vy -= 12 * dt;
        p.pos.y = Math.max(0, p.pos.y + p.vy * dt);
        const drag = Math.exp(-(p.pos.y > 0 ? 0.6 : 4) * dt);
        p.kx *= drag; p.kz *= drag;
        p.pos.x += p.kx * dt; p.pos.z += p.kz * dt;
        if (Math.abs(p.kx) + Math.abs(p.kz) > 0.2) w?.collide?.(p.pos, p.radius);
        p.fall = Math.min(1, p.fall + dt * 2.6);
        if (p.t > 12.5 || near > 130) remove(p); else draw(p);
        continue;
      }

      if (near > (mod ? 100 : 115)) { remove(p); continue; }
      if (p.leaving) {
        p.leaveT += dt;
        if (p.leaveT > 3 && (p.leaveT > 25 || hidden(p.pos.x, p.pos.z))) { remove(p); continue; }
      }
      p.panic -= dt; p.idle -= dt; p.carCd -= dt; p.think -= dt;
      if (p.think <= 0) {
        p.think += 0.2;
        if (p.think < 0) p.think = 0.2;
        if (mod) thinkMod(p, near); else thinkCiv(p, near);
        for (let j = 0; j < list.length; j++) { // personal space, and nobody likes a body on the pavement
          const q = list[j];
          if (q === p) continue;
          const dx = p.pos.x - q.pos.x, dz = p.pos.z - q.pos.z, d2 = dx * dx + dz * dz;
          if (q.dead) {
            if (!mod && q.t < 5 && d2 < 49 && p.panic <= 0) { p.panic = rnd(3, 5); p.fx = q.pos.x; p.fz = q.pos.z; say(p, PANIC); }
          } else if (d2 < 0.8 && d2 > 1e-4) {
            const d = Math.sqrt(d2), k = (0.9 - d) * 0.5 / d;
            p.pos.x += dx * k; p.pos.z += dz * k;
          }
        }
      }

      // walk
      const bx = p.pos.x, bz = p.pos.z;
      p.pos.x += Math.sin(p.move) * p.speed * dt;
      p.pos.z += Math.cos(p.move) * p.speed * dt;
      if (!pl.car && !pl.dead && near < 0.9 && near > 1e-3) { // the robot is small but it has elbows
        const k = (0.95 - near) / near;
        p.pos.x += ox * k; p.pos.z += oz * k;
      }
      if (((frame + p.slot) & 1) === 0 || near < 25) w?.collide?.(p.pos, p.radius);
      const went = Math.hypot(p.pos.x - bx, p.pos.z - bz);
      p.stuck = p.speed > 0.5 && went < p.speed * dt * 0.3 ? p.stuck + dt : Math.max(0, p.stuck - dt * 0.5);
      p.phase += p.speed * dt * (p.speed > 3 ? 2.3 : 3.6);

      const face = mod && p.los ? Math.atan2(-ox, -oz) : p.move;
      if (p.speed > 0.1 || mod) p.h += angDiff(face, p.h) * Math.min(1, dt * 9);
      if (mod && !p.leaving) shoot(p, near, dt);

      // cars: traffic only shoves people, the player and patrol cars really hit
      for (let j = 0; j < fast.length && p.carCd <= 0; j++) {
        const v = fast[j], dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, s = Math.sin(v.h), c = Math.cos(v.h);
        const f = dx * s + dz * c, side = dx * c - dz * s;
        const hw = (v.halfW || 1) + 0.4, hl = (v.halfL || 2.2) + 0.4;
        if (Math.abs(f) > hl || Math.abs(side) > hw) continue;
        p.carCd = 0.5;
        if (v.driver === 'player' || (v.driver === 'mod' && !mod)) {
          hit(p, Math.abs(v.speed) * 7, v.driver === 'player');
          if (p.dead) {
            p.kx = s * v.speed * 0.8; p.kz = c * v.speed * 0.8;
            p.vy = 3 + Math.min(4, Math.abs(v.speed) * 0.18);
            p.fallDir = p.kx * Math.sin(p.h) + p.kz * Math.cos(p.h) >= 0 ? 1 : -1;
          }
        } else {
          const k = (hw - Math.abs(side)) * (side >= 0 ? 1 : -1);
          p.pos.x += c * k; p.pos.z -= s * k;
          if (!mod) { p.panic = 2; p.fx = v.pos.x; p.fz = v.pos.z; }
        }
      }
      draw(p);
    }
    updateCoins(dt);
    for (let i = 0; i < buffers.length; i++) {
      const b = buffers[i];
      if (b !== coinM) { b.clearUpdateRanges(); b.addUpdateRange(0, topSlot * 16 * (b === limbM ? 4 : 1)); }
      b.needsUpdate = true;
    }
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i];
      if (m.instanceMatrix !== coinM) m.count = topSlot * (m.instanceMatrix === limbM ? 4 : 1);
    }
  }

  return { list, spawn, hit, scare, clearLaw, update };
}
