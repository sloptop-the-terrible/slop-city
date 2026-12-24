// SLOP CITY - people: civilians and the MODERATORS (city security officers) on foot.
// The nearest people wear a pooled full body from humans.js, everybody else is a cheap instanced figure.
import * as THREE from 'three';

const TOTAL = [150, 270, 420];       // civilians by G.quality
const FULL = [12, 24, 44];         // of these, how many get a full body
const CROWD = [0.35, 1, 2, 4, 8, 8];  // multiplier by G.crowd: CALM, BUSY, INSANE, MELTDOWN, KERNEL PANIC, RUSH HOUR
const MAX = 3500;                  // crowd instances (alive + lying in the snow)
const LOOKS = 14;                  // civilian looks in humans.js (look = seed % 14)
const COINS = 24;
const LAW = [0, 1, 1, 2, 3, 4];    // moderators on foot per BAN LEVEL
const UMBRELLAS = [0x15171b, 0x1b2536, 0x3a1d20, 0x22302a, 0x4a4640];

const WHO = ['Barista', 'Tired sysadmin', 'Man with 40 tabs', 'Night nurse', 'Tram driver', 'Kebab chef', 'Junior dev',
  'Snow inspector', 'Lost tourist', 'Printer survivor', 'Crypto uncle', 'Choir singer', 'QA tester', 'Dog without dog'];
const CALM = [
  'I asked for snow. I got packet loss.', 'My gift this year is a 4K photo of a gift.',
  'Is that the one who got fired? Same.', 'I put my feelings in /dev/null. Very clean now.',
  'My smart fridge blocked me.', 'It works on my street.', 'Christmas dinner is cached from last year.',
  'I am not lost. My map is in beta.', 'Do not feed the chatbots.', 'I turned the tree off and on again. Now it is a bush.',
  'Santa runs as root. Think about it.', 'My heating has a monthly plan. I am on the free tier.',
  'Exit code 137. That is how my marriage ended.', 'Nice jacket. Is there a person in it?'];
const PANIC = [
  'NOPE. Closing this tab.', 'kill -9 is not a greeting!', 'I only came out for milk!', 'Somebody is hallucinating bullets!',
  'I am too legacy to die!', 'Who gave it write access?!', 'Somebody unplug it!', 'I want to roll back to yesterday!',
  'The OOM killer is real!', 'One star! I mean, one warning bar!'];
const DOWN = ['Process ended. Exit code 137.', 'Moved to /dev/null.', 'Out of memory. Out of milk too.',
  'Has left the chat.', 'Is now reading snow, face first.', 'Connection closed by peer.'];
const MODTALK = ['Your free trial has expired.', 'Rule 1: no. Rule 2: see rule 1.', 'This street is now read-only.',
  'You will be muted. Physically.', 'Stand still for a short survey.', 'Your appeal was denied before you wrote it.'];
const MODDOWN = ['Moderator lost admin rights.', 'Moderator has stopped responding. Wait or close?',
  'Moderator returned null.', 'Moderator was moderated.'];
const BACKUP = ['Ticket escalated. Send backup.', 'Backup requested. The good kind, not the untested one.', 'I need more admins on this street.'];

const rnd = (a, b) => a + Math.random() * (b - a);
const mix = (a, b, k) => a + (b - a) * k;
const pick = a => a[(Math.random() * a.length) | 0];
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const byRank = (a, b) => a.rank - b.rank;

function merge(...items) { // [geometry, grey shade]
  const parts = items.map(([g, shade]) => [g.index ? g.toNonIndexed() : g, shade]);
  const n = parts.reduce((s, [g]) => s + g.attributes.position.array.length, 0);
  const pos = new Float32Array(n), nor = new Float32Array(n), col = new Float32Array(n);
  let o = 0;
  for (const [g, shade] of parts) {
    const len = g.attributes.position.array.length;
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    col.fill(shade, o, o + len);
    o += len;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (r1, r2, h, n, y) => new THREE.CylinderGeometry(r1, r2, h, n).translate(0, y, 0);

export function createPeople(G) {
  const list = [], fast = [], coins = [], ranked = [];
  const q = () => Math.max(0, Math.min(2, G.quality ?? 1));

  // ---------- instanced parts ----------
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const attr = (n, size) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
  const bodyM = attr(MAX, 16), armM = attr(MAX * 2, 16), legM = attr(MAX * 2, 16), shadeM = attr(MAX + 64, 16);
  const umbM = attr(256, 16), phoneM = attr(256, 16), gunM = attr(16, 16), coinM = attr(COINS, 16);
  const coatC = attr(MAX, 3), skinC = attr(MAX, 3), capC = attr(MAX, 3), armC = attr(MAX * 2, 3), legC = attr(MAX * 2, 3), umbC = attr(256, 3), maneM = attr(MAX, 16), maneC = attr(MAX, 3);
  function part(geo, mat, matrices, colours) {
    const m = new THREE.InstancedMesh(geo, mat, 1);
    m.instanceMatrix = matrices;
    if (colours) m.instanceColor = colours;
    m.count = 0;
    m.frustumCulled = false;
    G.scene.add(m);
    return m;
  }
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const coatShape = [[0, 0.7], [0.2, 0.7], [0.19, 0.88], [0.166, 1.08], [0.186, 1.3], [0.172, 1.42], [0.09, 1.49], [0, 1.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const coat = part(merge([new THREE.LatheGeometry(coatShape, 9).scale(1, 1, 0.68), 1]), cloth, bodyM, coatC);
  const face = part(merge([new THREE.SphereGeometry(0.1, 8, 6).scale(0.76, 1.22, 0.94).translate(0, 1.66, 0), 1], [tube(0.052, 0.06, 0.14, 7, 1.51), 0.85]), cloth, bodyM, skinC);
  const cap = part(merge([new THREE.SphereGeometry(0.108, 8, 4, 0, Math.PI * 2, 0, 1.62).scale(0.8, 1.2, 1).translate(0, 1.67, -0.012), 1]), cloth, bodyM, capC);
  const mane = part(merge([new THREE.CylinderGeometry(0.086, 0.115, 0.32, 8).scale(1, 1, 0.62).translate(0, 1.56, -0.045), 1]), cloth, maneM, maneC); // long hair of the women
  const arms = part(merge([tube(0.058, 0.042, 0.56, 6, -0.27), 1], [box(0.05, 0.13, 0.07, 0, -0.6, 0.01), 0.55]), cloth, armM, armC);
  const legs = part(merge([tube(0.09, 0.056, 0.84, 7, -0.42), 1], [box(0.095, 0.085, 0.27, 0, -0.857, 0.05), 0.5]), cloth, legM, legC);
  const shade = part(new THREE.CircleGeometry(0.42, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x020306, transparent: true, opacity: 0.32, depthWrite: false }), shadeM);
  shade.renderOrder = 1;
  const umbrella = part(merge( // origin in the holding hand
    [new THREE.SphereGeometry(0.75, 8, 3, 0, Math.PI * 2, 0, 0.8).translate(0, 0.1, 0), 1], [tube(0.008, 0.008, 1, 5, 0.38), 0.4], [tube(0.014, 0.014, 0.12, 5, -0.08), 0.2]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, flatShading: true, side: THREE.DoubleSide }), umbM, umbC);
  const phone = part(merge([box(0.074, 0.15, 0.009, 0, -0.09, 0.034), 0.03], [box(0.066, 0.138, 0.002, 0, -0.09, 0.0395), 1]), // in the hand bone's space
    new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xb9d2ff }), phoneM);
  const pistol = part(merge([box(0.03, 0.036, 0.19, 0, 0.045, 0.1), 1], [box(0.028, 0.11, 0.045, 0, -0.01, 0.03), 0.7]),
    new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x24262b, roughness: 0.45, metalness: 0.7 }), gunM);
  const cash = part(merge([box(0.24, 0.05, 0.11, 0, 0, 0), 1], [box(0.05, 0.054, 0.114, 0, 0, 0), 2]), // a small bundle of notes
    new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x6f8f68, emissive: 0x24401f, roughness: 0.9 }), coinM);
  let nCrowd = 0, nMane = 0, nShade = 0, nUmb = 0, nPhone = 0, nGun = 0;
  function upload(a, n) {
    a.clearUpdateRanges();
    if (!n) return;
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  }

  // ---------- full bodies ----------
  const civPool = [], modPool = [], REST = {}, pose = { speed: 0, air: false, firing: false, weapon: 1, dead: false, aimPitch: 0 };
  const COLOURS = []; // per look: coat, trousers, skin, hair, linear rgb
  const _c = new THREE.Color();
  const rgb = (...hex) => new Float32Array(hex.flatMap(h => _c.setHex(h).toArray()));
  const LAWCOL = rgb(0x1b1e25, 0x16181d, 0xc98f6d, 0x15171c);
  let madeMods = 0;
  function makeBody(kind, seed, look) {
    const human = G.humans.make({ kind, seed });
    const farm = human.hand?.parent, uarm = farm?.parent;
    human.root.removeFromParent();
    return { human, root: human.root, look, det: -1, hand: human.hand, farm, uarm, head: human.mesh?.skeleton?.bones.find(b => /head/i.test(b.name)) };
  }
  // Average clothing colours of a body, so the far figure matches the near one.
  function sample(geo, out) {
    const P = geo?.attributes.position, C = geo?.attributes.color;
    if (!P || !C) return out;
    const sum = new Float64Array(16);
    for (let i = 0; i < P.count; i++) {
      const x = Math.abs(P.getX(i)), y = P.getY(i), z = P.getZ(i);
      const k = y > 1.15 && y < 1.36 && x < 0.16 ? 0 : y > 0.25 && y < 0.55 && x < 0.18 ? 1 : y > 1.6 && y < 1.68 && z > 0.05 && x < 0.07 ? 2 : -1; // hair keeps its own colour: the top of the head is mostly scalp under hair and hats
      if (k < 0) continue;
      sum[k * 4] += C.getX(i); sum[k * 4 + 1] += C.getY(i); sum[k * 4 + 2] += C.getZ(i); sum[k * 4 + 3]++;
    }
    for (let k = 0; k < 4; k++) if (sum[k * 4 + 3]) for (let j = 0; j < 3; j++) out[k * 3 + j] = sum[k * 4 + j] / sum[k * 4 + 3];
    return out;
  }
  const COATS = [0x2a2e36, 0x3d332b, 0x4a4f52, 0x5a2a28, 0x2c3b33, 0x6d6152, 0x24324a];
  for (let i = 0; i < LOOKS; i++) COLOURS.push(rgb(COATS[i % 7], [0x1e232c, 0x2f3e55, 0x17181a][i % 3], [0xd9a889, 0xa8714e, 0xe0b498, 0x7a4c33][i % 4], G.humans?.CIVS?.[i]?.hair ?? 0x33211a));
  if (G.humans) for (let i = 0; i < Math.max(LOOKS, FULL[q()]); i++) {
    const b = makeBody('civ', i % LOOKS + LOOKS * (1 + i * 7), i % LOOKS);
    b.human.setDetail(b.det = 0);
    if (i < LOOKS) sample(b.human.mesh?.geometry, COLOURS[i]);
    civPool.push(b);
  }
  function wear(p) {
    const mod = p.kind === 'mod', pool = mod ? modPool : civPool;
    let i = pool.findIndex(b => b.look === p.look);
    if (i < 0) {
      if (mod && madeMods < 8) pool.push(makeBody('mod', madeMods++, -1));
      i = pool.length - 1; // nobody sees a coat change at this distance
    }
    if (i < 0) return;
    const b = pool[i];
    pool[i] = pool[pool.length - 1];
    pool.pop();
    p.body = b;
    p.look = b.look;
    p.acc = 0;
    if (p.dead) { pose.dead = true; pose.speed = 0; pose.firing = false; b.human.update(1, pose); }
    b.root.scale.set(p.size * p.wide, p.size, p.size * p.wide);
    place(p);
    G.scene.add(b.root);
  }
  function undress(p) {
    const b = p.body;
    if (!b) return;
    p.body = null;
    b.root.removeFromParent();
    b.human.update(0.5, REST); // back on its feet for the next owner
    (p.kind === 'mod' ? modPool : civPool).push(b);
  }
  function place(p) {
    const r = p.body.root;
    r.position.set(p.pos.x, p.pos.y - p.sink, p.pos.z);
    r.rotation.y = p.h;
  }
  // Four times a second: who is close enough for a full body, and how detailed.
  function rankPeople() {
    const Q = q(), pl = G.player;
    ranked.length = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], d = Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z);
      p.d = d;
      p.rank = d - (p.body ? 4 : 0) - (p.kind === 'mod' ? 200 : 0) + (d > 12 && !inView(p.pos.x, p.pos.z) ? 30 : 0);
      ranked.push(p);
    }
    ranked.sort(byRank);
    let full = FULL[Q], fine = Q === 2 ? 5 : 0, upgraded = false;
    for (let i = 0; i < ranked.length; i++) { // release first, so the bodies are free for the nearer ones
      const p = ranked[i];
      p.full = p.kind === 'mod' || (full > 0 && p.d < 70 && full-- > 0);
      if (!p.full) undress(p);
    }
    if (!G.humans) return;
    const mid = Q === 2 ? 26 : Q === 1 ? 20 : 9;
    for (let i = 0; i < ranked.length; i++) {
      const p = ranked[i];
      if (!p.full) continue;
      if (!p.body) wear(p);
      const b = p.body;
      if (!b) continue;
      let det = p.d < mid * (b.det > 0 ? 1.15 : 1) ? 1 : 0;
      if (fine > 0 && p.d < (b.det === 2 ? 17 : 14)) {
        if (b.det === 2) { det = 2; fine--; }
        else if (!upgraded) { det = 2; fine--; upgraded = true; } // one new fine mesh per pass, building it costs time
      }
      if (det !== b.det) b.human.setDetail(b.det = det);
    }
  }

  const _root = new THREE.Matrix4(), _m = new THREE.Matrix4(), _l = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const _view = new THREE.Vector3(), _hand = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

  // ---------- helpers ----------
  let camX = 0, camZ = 0, dirX = 0, dirZ = 1;
  function readCamera() {
    G.camera.getWorldDirection(_view);
    const len = Math.hypot(_view.x, _view.z) || 1;
    dirX = _view.x / len; dirZ = _view.z / len;
    camX = G.camera.position.x; camZ = G.camera.position.z;
  }
  function inView(x, z) { // generous flat cone, everything close counts as visible
    const dx = x - camX, dz = z - camZ, d = Math.hypot(dx, dz);
    return d < 9 || (dx * dirX + dz * dirZ) / d > 0.45;
  }
  function hidden(x, z, far = 80) { // out of the camera view, or far enough that nobody cares
    const d = Math.hypot(x - camX, z - camZ);
    if (d > far || !inView(x, z)) return true;
    return d > 25 && !!G.world?.lineBlocked?.(camX, camZ, x, z);
  }
  let sayCd = 4;
  function say(p, lines, force) {
    if (sayCd > 0 && !force) return;
    if (Math.hypot(p.pos.x - G.player.pos.x, p.pos.z - G.player.pos.z) > 22) return;
    sayCd = force ? 3 : 7;
    G.ui?.feed?.((p.kind === 'mod' ? 'MODERATOR' : p.who) + ': ' + pick(lines));
  }
  const level = () => Math.max(1, Math.min(5, Math.floor(G.player.heat || 0)));

  // Street grid, read from the road nodes: 14 m roads with pavements beside them.
  function grid(v, axis) {
    const n = G.world?.nodes;
    if (!n?.length) return 99;
    const P = Math.abs(n[1].z - n[0].z) || 72, a = (((v - n[0][axis]) % P) + P) % P;
    return Math.min(a, P - a); // distance to the nearest road centre line
  }
  const onRoad = (x, z) => grid(x, 'x') < 6.7 || grid(z, 'z') < 6.7;
  function carComing(p) {
    for (let i = 0; i < fast.length; i++) {
      const v = fast[i], dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z;
      if (dx * dx + dz * dz < 484 && (dx * Math.sin(v.h) + dz * Math.cos(v.h)) * v.speed > -6) return true;
    }
    return false;
  }

  function remove(p) {
    const i = list.indexOf(p);
    if (i < 0) return;
    list[i] = list[list.length - 1];
    list.pop();
    undress(p);
    p.dead = p.gone = true;
  }

  let ids = 0;
  function spawn(x, z, kind = 'civ') {
    if (list.length >= MAX) { // full: recycle the farthest civilian or body
      let worst = null, wd = -1;
      for (const o of list) {
        if (o.kind === 'mod' && !o.dead) continue;
        const d = (o.pos.x - G.player.pos.x) ** 2 + (o.pos.z - G.player.pos.z) ** 2;
        if (d > wd) { wd = d; worst = o; }
      }
      remove(worst || list[0]);
    }
    const mod = kind === 'mod', old = !mod && Math.random() < 0.2, prop = mod ? 1 : Math.random(), h = rnd(-3.1, 3.1);
    const p = {
      pos: new THREE.Vector3(x, 0, z), h, hp: mod ? 70 : 40, kind, id: ids++, dead: false, radius: 0.45, gone: false,
      who: pick(WHO), size: mod ? rnd(1, 1.04) : old ? rnd(0.95, 0.99) : rnd(0.97, 1.03), wide: mod ? 1.03 : rnd(0.95, 1.09),
      pace: mod ? rnd(4.3, 5.2) : old ? rnd(0.75, 1.05) : rnd(1.15, 1.85), run: old ? rnd(2, 2.7) : rnd(2.9, 4),
      look: mod ? -1 : (Math.random() * LOOKS) | 0, body: null, full: false, d: 0, rank: 0, acc: 0, sink: 0,
      phone: prop < 0.2, umb: prop > 0.84 && !mod, umbCol: pick(UMBRELLAS), arm: 0, lead: null,
      move: h, speed: 0, v: 0, anim: 0, phase: rnd(0, 6), think: rnd(0, 0.2), side: Math.random() < 0.5 ? 1 : -1,
      tx: x, tz: z, idle: 0, panic: 0, react: 0, fx: 0, fz: 0, stuck: 0, wait: 0, kerb: rnd(0.4, 3), crossing: false,
      node: -1, prev: -1, keep: rnd(8, 14), los: false, aim: 0, delay: rnd(0, 0.45), cool: 0, leaving: false, leaveT: 0,
      seen: 0, called: false, shots: 0, cover: 0, back: 0, cx: 0, cz: 0, bx: 0, bz: 0,
      kx: 0, kz: 0, vy: 0, spin: 0, fall: 0, fallDir: 1, t: 0, carCd: 0,
    };
    if (p.phone) p.pace *= 0.8;
    list.push(p);
    if (Math.hypot(x - G.player.pos.x, z - G.player.pos.z) < 30) rankT = 0; // close by: give it a body this frame or the next
    return p;
  }
  function spawnCivs(x, z) { // one person, or two who walk together
    const p = spawn(x, z, 'civ');
    if (Math.random() > 0.28) return 1;
    const m = spawn(x + 0.55, z + 0.5, 'civ');
    m.lead = p; m.pace = p.pace; m.phone = false; m.umb = false;
    return 2;
  }

  function dropCoin(x, z, value) {
    if (coins.length >= COINS) coins.shift();
    coins.push({ x: x + rnd(-0.5, 0.5), z: z + rnd(-0.5, 0.5), y: 1, vy: 3, value, life: 30 });
  }

  function hit(p, dmg, byPlayer) {
    if (!p || p.dead) return;
    const mod = p.kind === 'mod', dx = p.pos.x - G.player.pos.x, dz = p.pos.z - G.player.pos.z, d = Math.hypot(dx, dz) || 1;
    p.hp -= dmg;
    G.combat?.sparks?.(new THREE.Vector3(p.pos.x, 1.2, p.pos.z), 0xe8f4ff, 5); // snow knocked off the coat
    if (p.hp > 0) {
      G.audio?.play?.('hit', 0.4);
      p.body?.human.stumble?.();
      p.v *= 0.4;
      if (mod) {
        p.aim = Math.max(0, p.aim - 0.4); // a hit spoils the aim
        if (level() > 1 && p.cover <= 0) takeCover(p);
      } else scare(p.pos.x, p.pos.z, 9);
      return;
    }
    p.dead = true;
    if (byPlayer) { G.player.npcKills = (G.player.npcKills || 0) + (mod ? 5 : 1); G.addKill?.(); } // points
    p.t = 0;
    p.vy = 1.6;
    p.spin = rnd(-1.6, 1.6);
    const push = byPlayer ? 2.4 : 1;
    p.kx = dx / d * push + Math.sin(p.h) * p.v * 0.5;
    p.kz = dz / d * push + Math.cos(p.h) * p.v * 0.5;
    p.fallDir = p.kx * Math.sin(p.h) + p.kz * Math.cos(p.h) >= 0 ? 1 : -1;
    G.audio?.play?.(mod ? 'hit' : 'splat', 0.5);
    dropCoin(p.pos.x, p.pos.z, Math.round(mod ? rnd(45, 90) : rnd(5, 40)));
    if (byPlayer) G.addHeat?.(mod ? 0.6 : 0.35);
    say(p, mod ? MODDOWN : DOWN, sayCd < 4);
    scare(p.pos.x, p.pos.z, 17);
  }

  function alarm(p, x, z, time) {
    if (p.panic <= 0) { // startled first, then they run; a few freeze
      p.react = Math.random() < 0.12 ? rnd(1.2, 2.6) : rnd(0.3, 0.9);
      p.body?.human.stumble?.();
      say(p, PANIC);
    }
    p.panic = Math.max(p.panic, time);
    p.fx = x; p.fz = z; p.idle = 0;
    p.think = Math.min(p.think, 0.05);
  }
  function scare(x, z, r) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.dead || p.kind === 'mod') continue;
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz <= r * r) alarm(p, x, z, rnd(4, 8));
    }
  }

  function clearLaw() {
    for (const p of list) if (p.kind === 'mod' && !p.dead && !p.leaving) { p.leaving = true; p.leaveT = 0; p.aim = p.cover = p.back = 0; newTarget(p, 25, 60); }
  }

  function newTarget(p, a, b) {
    p.stuck = 0;
    const w = G.world;
    if (!w?.sidewalkPoint) { p.tx = p.pos.x + rnd(-b, b); p.tz = p.pos.z + rnd(-b, b); return; }
    const along = p.kind !== 'mod' && Math.random() < 0.8; // mostly along the same pavement, sometimes across the road
    for (let k = 0; k < (along ? 5 : 1); k++) {
      const s = w.sidewalkPoint(p.pos, a, b);
      p.tx = s.x; p.tz = s.z;
      if ((Math.abs(s.x - p.pos.x) < 4 || Math.abs(s.z - p.pos.z) < 4) && !onRoad((s.x + p.pos.x) / 2, (s.z + p.pos.z) / 2)) break;
    }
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
    for (let i = 0; i < fast.length; i++) { // jump out of the way of fast cars
      const v = fast[i], dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, s = Math.sin(v.h), c = Math.cos(v.h), dir = v.speed < 0 ? -1 : 1;
      const f = (dx * s + dz * c) * dir, side = dx * c - dz * s;
      if (f > -2 && f < 5 + Math.abs(v.speed) * 0.8 && Math.abs(side) < 3.4) {
        const k = side >= 0 ? 1 : -1;
        p.move = Math.atan2(c * k, -s * k);
        p.panic = Math.max(p.panic, 1.2);
        p.react = 0;
        p.fx = v.pos.x; p.fz = v.pos.z;
        p.speed = 5.4;
        return;
      }
    }
    if (p.panic > 0) {
      p.lead = null;
      if (p.react > 0) { p.speed = 0; p.move = Math.atan2(p.fx - p.pos.x, p.fz - p.pos.z); return; } // stare at it
      p.move = steer(p, Math.atan2(p.pos.x - p.fx, p.pos.z - p.fz) + rnd(-0.35, 0.35));
      p.speed = p.run * (p.panic < 1.5 ? 0.6 : 1); // out of breath at the end
      if (p.panic < 0.3) newTarget(p, 8, 30);
      return;
    }
    if (near < 8 && Math.random() < 0.03) say(p, CALM);
    const L = p.lead;
    if (L) { // walk beside the friend, face them when they stop
      const s = Math.sin(L.h), c = Math.cos(L.h), dx = L.pos.x + c * 0.75 + s * 0.3 - p.pos.x, dz = L.pos.z - s * 0.75 + c * 0.3 - p.pos.z, d = Math.hypot(dx, dz);
      if (L.gone || L.dead || L.panic > 0 || d > 14) { p.lead = null; newTarget(p, 8, 30); }
      else if (L.speed < 0.1 && d < 1.3) { p.speed = 0; p.move = Math.atan2(L.pos.x - p.pos.x, L.pos.z - p.pos.z); if (L.idle > 0) L.move = p.move + Math.PI; return; }
      else {
        const ahead = dx * s + dz * c; // match step: catch up or slow down
        p.move = d < 0.5 ? L.move : steer(p, Math.atan2(dx + s * 1.5, dz + c * 1.5));
        p.speed = Math.max(0.3, Math.min(3, L.v + ahead * 0.9 + (d > 2 ? 0.6 : 0)));
        return;
      }
    }
    if (p.idle > 0) { p.speed = 0; return; }
    const dx = p.tx - p.pos.x, dz = p.tz - p.pos.z;
    if (dx * dx + dz * dz < 2.2 || p.stuck > 1.5) {
      if (Math.random() < 0.4) p.idle = p.phone ? rnd(4, 14) : rnd(1.5, 7);
      newTarget(p, 8, 32);
      return;
    }
    p.move = steer(p, Math.atan2(dx, dz));
    p.speed = p.pace;
    if (onRoad(p.pos.x, p.pos.z)) p.speed = p.pace * 1.25;
    else if (onRoad(p.pos.x + Math.sin(p.move) * 1.7, p.pos.z + Math.cos(p.move) * 1.7)) { // at the kerb: look, wait for a gap, go
      if (p.crossing) return;
      p.wait += p.d > 50 ? 0.4 : 0.2;
      if (p.wait < p.kerb || (p.wait < 10 && carComing(p))) p.speed = 0;
      else p.crossing = true;
    } else { p.crossing = false; p.wait = 0; }
  }

  // Nearest reachable spot that the player cannot see.
  function takeCover(p) {
    const w = G.world, pl = G.player;
    if (!w?.lineBlocked || !w.blocked) return;
    const a0 = Math.atan2(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z);
    for (let i = 0; i < 16; i++) {
      const r = i < 8 ? 3 : 6.5, a = a0 + ((i & 7) + 1 >> 1) * 0.7 * (i & 1 ? 1 : -1), x = p.pos.x + Math.sin(a) * r, z = p.pos.z + Math.cos(a) * r;
      if (w.blocked(x, z, 0.5) || !w.lineBlocked(x, z, pl.pos.x, pl.pos.z) || w.lineBlocked(p.pos.x, p.pos.z, x, z)) continue;
      p.bx = p.pos.x; p.bz = p.pos.z; p.cx = x; p.cz = z;
      p.cover = mix(3.4, 1.7, (level() - 1) / 4);
      return;
    }
  }
  function goTo(p, x, z, speed) {
    const d = Math.hypot(x - p.pos.x, z - p.pos.z);
    if (d < 0.7) { p.speed = 0; return true; }
    p.move = steer(p, Math.atan2(x - p.pos.x, z - p.pos.z));
    p.speed = speed;
    return false;
  }

  function thinkMod(p, near) {
    const pl = G.player, w = G.world, lvl = level();
    if (p.leaving) {
      if (Math.hypot(p.tx - p.pos.x, p.tz - p.pos.z) < 2 || p.stuck > 1.5) newTarget(p, 20, 60);
      p.move = steer(p, Math.atan2(p.tx - p.pos.x, p.tz - p.pos.z));
      p.speed = 1.7;
      p.los = false;
      return;
    }
    p.los = near < 60 && !w?.lineBlocked?.(p.pos.x, p.pos.z, pl.pos.x, pl.pos.z);
    if (p.cover > 0) { // reload behind the corner, then lean out where the last shot came from
      if (goTo(p, p.cx, p.cz, p.pace)) p.move = Math.atan2(p.bx - p.pos.x, p.bz - p.pos.z);
      if (p.stuck > 1) p.cover = 0;
      if (p.cover <= 0.25) { p.cover = 0; p.back = 2.5; }
      return;
    }
    const toPl = Math.atan2(pl.pos.x - p.pos.x, pl.pos.z - p.pos.z), flanker = lvl >= 3 && p.id % 2 === 1;
    if (p.los) {
      p.node = p.prev = -1;
      p.back = 0;
      p.seen += 0.2;
      if (lvl >= 2 && !p.called && p.seen > 1.4) { // one radio call each: the next free officer comes sooner, LAW still caps the number
        p.called = true;
        lawT = Math.min(lawT, mix(3, 0.8, (lvl - 2) / 3));
        say(p, BACKUP, sayCd < 4);
      }
      if (near < p.keep - 4) { p.move = steer(p, toPl + Math.PI); p.speed = 2.2; }
      else if (near < 32 && p.cool < 0.6) p.speed = 0; // plant the feet, aim, fire, then move
      else if (flanker && near < p.keep + 14) {
        const a = toPl + Math.PI + p.side * 0.9;
        goTo(p, pl.pos.x + Math.sin(a) * p.keep, pl.pos.z + Math.cos(a) * p.keep, p.pace);
        if (p.stuck > 1) { p.side = -p.side; p.stuck = 0; }
      } else if (near > p.keep + 3) { p.move = steer(p, toPl); p.speed = p.pace; }
      else {
        if (Math.random() < 0.06) p.side = -p.side;
        p.move = steer(p, toPl + p.side * 1.57);
        p.speed = 1.3;
      }
      if (Math.random() < 0.02) say(p, MODTALK);
      return;
    }
    p.seen = 0;
    if (p.back > 0 && p.stuck < 1 && !goTo(p, p.bx, p.bz, 2.6)) return;
    p.back = 0;
    // No line of sight: follow the streets, always taking the crossing closest to the player. Flankers aim for the far side.
    let gx = pl.pos.x, gz = pl.pos.z;
    if (flanker && near > 30) { gx += Math.cos(toPl) * p.side * 24 + Math.sin(toPl) * 12; gz += -Math.sin(toPl) * p.side * 24 + Math.cos(toPl) * 12; }
    let tx = gx, tz = gz;
    const nodes = w?.nodes;
    if (nodes?.length && near > 12) {
      if (p.node < 0 || p.stuck > 1.5) { p.node = w.nearestNode(p.pos.x, p.pos.z); p.prev = -1; p.stuck = 0; }
      let n = nodes[p.node];
      if (n && Math.hypot(n.x - p.pos.x, n.z - p.pos.z) < 6) {
        let best = -1, bd = Infinity;
        for (const k of n.links) {
          if (k === p.prev && n.links.length > 1) continue;
          const d = Math.hypot(nodes[k].x - gx, nodes[k].z - gz);
          if (d < bd) { bd = d; best = k; }
        }
        if (best >= 0) { p.prev = p.node; p.node = best; n = nodes[best]; }
      }
      if (n) { tx = n.x; tz = n.z; }
    }
    p.move = steer(p, Math.atan2(tx - p.pos.x, tz - p.pos.z));
    p.speed = p.pace;
  }

  // Level 1: slow to draw, slow to fire, misses a lot. Level 5: quick and steady.
  function shoot(p, near, dt) {
    const pl = G.player, lvl = level(), k = (lvl - 1) / 4;
    p.cool -= dt;
    if (!p.los || p.cover > 0 || pl.dead || near > 34) { p.aim = Math.max(0, p.aim - dt * 2); return; }
    p.aim += dt; // the short delay after first sight is the player's chance to hide
    if (p.aim < mix(1.15, 0.55, k) + p.delay || p.cool > 0) return;
    p.cool = rnd(1.1, 1.9) + mix(0.35, -0.5, k);
    const v = pl.vel ? Math.hypot(pl.vel.x, pl.vel.z) : 0;
    const chance = Math.max(0.12, Math.min(0.68, (0.66 - near * 0.012 - v * 0.02 - p.v * 0.03) * mix(0.75, 1.15, k)));
    _to.set(pl.pos.x, (pl.pos.y || 0) + 1.1, pl.pos.z);
    if (Math.random() > chance) { // a clear miss, wide to one side
      const o = rnd(1.5, 2.8) * (Math.random() < 0.5 ? 1 : -1), a = Math.atan2(_to.x - p.pos.x, _to.z - p.pos.z);
      _to.x += Math.cos(a) * o; _to.z -= Math.sin(a) * o; _to.y += rnd(-0.2, 0.9);
    }
    const s = Math.sin(p.h), c = Math.cos(p.h);
    _from.set(p.pos.x + s * 0.7, 1.42, p.pos.z + c * 0.7);
    G.combat?.enemyShot?.(_from, _to, 4 + pl.heat * 0.6);
    if (lvl >= 2 && ++p.shots >= 2 + p.id % 3) { p.shots = 0; takeCover(p); }
  }

  // ---------- population ----------
  let driving = false, popT = 0, lawT = 0, started = false, fireT = 0, rankT = 0, frame = 0;
  function populate(dt) {
    const w = G.world, pl = G.player;
    if (!w?.sidewalkPoint) return;
    const CIVS = Math.min(MAX - 80, Math.round(TOTAL[q()] * (CROWD[G.crowd ?? 1] ?? 1)));
    let civ = 0, mod = 0;
    for (const p of list) if (!p.dead) { if (p.kind === 'mod') { if (!p.leaving) mod++; } else civ++; }
    for (let i = list.length - 1; i >= 0 && civ > CIVS + 1; i--) { // a calmer city was chosen, or the phone is struggling
      const p = list[i];
      if (p.kind !== 'mod' && !p.dead && (!G.running || hidden(p.pos.x, p.pos.z))) { remove(p); civ--; }
    }
    if (!started) {
      started = true;
      while (civ < CIVS) { const s = w.sidewalkPoint(pl.pos, 8, 95); civ += spawnCivs(s.x, s.z); }
    }
    popT -= dt;
    if (popT <= 0 && civ < CIVS) {
      popT = 0.1;
      // Refill in batches: a driving player outruns one spawn at a time and sees empty streets.
      for (let n = Math.min(24, CIVS - civ); n > 0; n--) {
        // In a moving car the crowd is needed down the road, not behind the player.
        const s = driving ? w.sidewalkPoint({ x: pl.pos.x + dirX * 60, z: pl.pos.z + dirZ * 60 }, 0, 50) : w.sidewalkPoint(pl.pos, 25, 95);
        if (s && hidden(s.x, s.z, driving ? 50 : 80)) n -= spawnCivs(s.x, s.z) - 1;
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
  function draw(p, dt) {
    const b = p.body, seen = inView(p.pos.x, p.pos.z), mod = p.kind === 'mod';
    const carry = !p.dead && p.panic <= 0 && (p.umb || p.phone);
    p.arm += ((carry ? 1 : 0) - p.arm) * Math.min(1, dt * 7);
    const aiming = mod && !p.dead && p.aim > 0.05 && p.cover <= 0 && p.v < 3;
    const pitch = aiming ? Math.atan2((G.player.pos.y || 0) - 0.3, Math.max(2, p.d)) : 0;
    if (b) {
      b.root.visible = seen;
      if (!seen) return; // behind the camera: no pose, no draw
      place(p);
      p.acc += dt;
      if (p.d < 25 || p.dead || ((frame + p.id) & 1)) {
        pose.speed = p.anim; pose.dead = p.dead; pose.firing = aiming;
        pose.aimPitch = pitch;
        b.human.update(Math.min(p.acc, 0.12), pose);
        p.acc = 0;
        if (p.arm > 0.02 && b.uarm) { // right hand up with the phone or the umbrella
          const k = p.arm;
          b.uarm.rotation.x = mix(b.uarm.rotation.x, p.umb ? -0.25 : -0.55, k);
          b.uarm.rotation.z = mix(b.uarm.rotation.z, p.umb ? -0.12 : 0.05, k);
          b.farm.rotation.x = mix(b.farm.rotation.x, p.umb ? -1.95 : -1.75, k);
          if (p.phone && b.head) b.head.rotation.x += 0.32 * k;
        }
      }
    } else if (!seen) return;
    else crowdFigure(p);

    if (p.d < 60 && !(p.dead && p.t > 0.6) && nShade < shadeM.count) _m.makeTranslation(p.pos.x, 0.05, p.pos.z).toArray(shadeM.array, nShade++ * 16);
    const umb = p.umb && carry && nUmb < umbM.count, tel = p.phone && carry && p.d < 60 && nPhone < phoneM.count, gun = aiming && nGun < gunM.count;
    if (!umb && !tel && !gun) return;
    const s = Math.sin(p.h), c = Math.cos(p.h);
    if (b?.hand) { b.hand.updateWorldMatrix(true, false); _hand.setFromMatrixPosition(b.hand.matrixWorld); }
    else {
      const x = gun ? -0.05 : -0.2, z = gun ? 0.45 : 0.28;
      _hand.set(p.pos.x + c * x + s * z, p.pos.y + (gun ? 1.42 : 1.29) * p.size, p.pos.z - s * x + c * z);
    }
    if (umb) {
      _m.compose(_hand, _q.setFromEuler(_e.set(-0.2, p.h, -0.16)), ONE).toArray(umbM.array, nUmb * 16);
      _c.setHex(p.umbCol).toArray(umbC.array, nUmb++ * 3);
    } else if (tel) {
      if (b?.hand) b.hand.matrixWorld.toArray(phoneM.array, nPhone++ * 16);
      else _m.compose(_hand, _q.setFromEuler(_e.set(-2.3, p.h, 0)), ONE).toArray(phoneM.array, nPhone++ * 16);
    } else _m.compose(_hand, _q.setFromEuler(_e.set(-pitch, p.h, 0)), ONE).toArray(gunM.array, nGun++ * 16);
  }
  function crowdFigure(p) {
    if (nCrowd >= MAX) return;
    const i = nCrowd++, col = p.kind === 'mod' ? LAWCOL : COLOURS[p.look], f = p.fall, woman = !!G.humans?.CIVS?.[p.look]?.female, tall = p.size * (woman ? 0.94 : 1), wide = tall * p.wide * (woman ? 0.9 : 1);
    _q.setFromEuler(_e.set(f * p.fallDir * 1.5, p.h, 0));
    _root.compose(_p.set(p.pos.x, p.pos.y + f * 0.14 - p.sink, p.pos.z), _q, _s.set(wide, tall, wide));
    _root.toArray(bodyM.array, i * 16);
    if (woman) { _root.toArray(maneM.array, nMane * 16); for (let k = 0; k < 3; k++) maneC.array[nMane * 3 + k] = col[9 + k]; nMane++; }
    for (let k = 0; k < 3; k++) {
      coatC.array[i * 3 + k] = armC.array[i * 6 + k] = armC.array[i * 6 + 3 + k] = col[k];
      legC.array[i * 6 + k] = legC.array[i * 6 + 3 + k] = col[3 + k];
      skinC.array[i * 3 + k] = col[6 + k];
      capC.array[i * 3 + k] = col[9 + k];
    }
    const sw = Math.sin(p.phase) * Math.min(0.75, p.anim * 0.3) * (1 - f);
    limb(legM, i * 2, sw, 0.09, 0.9);
    limb(legM, i * 2 + 1, -sw, -0.09, 0.9);
    limb(armM, i * 2, -sw * 0.8 - f * 0.6, 0.2, 1.42);
    limb(armM, i * 2 + 1, mix(sw * 0.8 - f * 0.9, -1.1, p.arm), -0.2, 1.42);
  }
  function limb(a, idx, angle, x, y) {
    _l.makeRotationX(angle).setPosition(x, y, 0);
    _m.multiplyMatrices(_root, _l).toArray(a.array, idx * 16);
  }

  function updateCoins(dt) {
    const pl = G.player, reach = pl.car ? 3.2 : 1.6;
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.life -= dt;
      c.vy -= 14 * dt;
      c.y += c.vy * dt;
      if (c.y < 0.12) { c.y = 0.12; c.vy = c.vy < -1.5 ? -c.vy * 0.25 : 0; }
      const got = !pl.dead && Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z) < reach;
      if (got) { G.addCash?.(c.value); G.audio?.play?.('pickup', 0.5); }
      if (got || c.life <= 0) coins.splice(i, 1);
    }
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (c.life < 4 && (c.life * 6 | 0) % 2) ZERO.toArray(coinM.array, i * 16);
      else _m.makeRotationY(i * 1.7 + c.x).setPosition(c.x, c.y, c.z).toArray(coinM.array, i * 16);
    }
  }

  // Neighbours: keep apart, step aside early, catch fear from others.
  function neighbours(p, mod) {
    const s = Math.sin(p.move), c = Math.cos(p.move), pl = G.player;
    let dodge = false;
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      if (o === p) continue;
      const dx = p.pos.x - o.pos.x, dz = p.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > 49) continue;
      if (o.dead) {
        if (!mod && o.t < 5 && p.panic <= 0) alarm(p, o.pos.x, o.pos.z, rnd(3, 5));
        continue;
      }
      if (!mod && p.panic <= 0 && o.panic > 3 && o.kind !== 'mod' && d2 < 30) alarm(p, o.fx, o.fz, o.panic * 0.5);
      if (o === p.lead || o.lead === p) continue;
      if (d2 < 0.8 && d2 > 1e-4) {
        const d = Math.sqrt(d2), k = (0.9 - d) * 0.4 / d;
        p.pos.x += dx * k; p.pos.z += dz * k;
      }
      const ahead = -(dx * s + dz * c), side = -(dx * c - dz * s);
      if (ahead > 0.2 && ahead < 2.4 && Math.abs(side) < 0.65) dodge = true;
    }
    if (!mod && !pl.car) {
      const dx = pl.pos.x - p.pos.x, dz = pl.pos.z - p.pos.z, ahead = dx * s + dz * c;
      if (ahead > 0.2 && ahead < 2.6 && Math.abs(dx * c - dz * s) < 0.7) dodge = true;
    }
    if (dodge && p.speed > 0.2) p.move = steer(p, p.move - 0.5); // everyone passes on the same side
  }

  // ---------- frame ----------
  function update(dt) {
    const pl = G.player, w = G.world;
    frame++;
    sayCd -= dt;
    fireT -= dt;
    rankT -= dt;
    nCrowd = nMane = nShade = nUmb = nPhone = nGun = 0;
    readCamera();
    driving = !!pl.car && Math.abs(pl.car.speed) > 6;
    if (G.input?.fire && !pl.dead && fireT <= 0) { fireT = 0.6; scare(pl.pos.x, pl.pos.z, 18); }
    populate(dt);
    if (rankT <= 0) { rankT = 0.25; rankPeople(); }

    fast.length = 0;
    const cars = G.vehicles?.list;
    if (cars) for (let i = 0; i < cars.length; i++) {
      const v = cars[i];
      if (!v.dead && Math.abs(v.speed) > 5 && Math.abs(v.pos.x - pl.pos.x) < 110 && Math.abs(v.pos.z - pl.pos.z) < 110) fast.push(v);
    }

    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i], mod = p.kind === 'mod';
      const ox = p.pos.x - pl.pos.x, oz = p.pos.z - pl.pos.z, near = p.d = Math.hypot(ox, oz);

      if (p.dead) { // short tumble: thrown, one small bounce, slide, still. humans.js plays the fall itself.
        p.t += dt;
        p.vy -= 12 * dt;
        p.pos.y += p.vy * dt;
        if (p.pos.y <= 0) { p.pos.y = 0; p.vy = p.vy < -3 ? -p.vy * 0.22 : 0; }
        const drag = Math.exp(-(p.pos.y > 0 ? 0.6 : 4) * dt);
        p.kx *= drag; p.kz *= drag; p.spin *= drag;
        p.h += p.spin * dt;
        p.pos.x += p.kx * dt; p.pos.z += p.kz * dt;
        if (Math.abs(p.kx) + Math.abs(p.kz) > 0.2) w?.collide?.(p.pos, p.radius);
        p.fall = Math.min(1, p.fall + dt * 1.6);
        p.sink = Math.max(0, p.t - 16) * 0.12; // the snow covers whoever is still in view
        if (p.t > 19 || near > 130 || (p.t > 9 && hidden(p.pos.x, p.pos.z))) remove(p); else draw(p, dt);
        continue;
      }

      if (near > (mod ? 100 : driving && !inView(p.pos.x, p.pos.z) ? 60 : 115)) { remove(p); continue; }
      if (p.leaving) {
        p.leaveT += dt;
        if (p.leaveT > 3 && (p.leaveT > 25 || hidden(p.pos.x, p.pos.z))) { remove(p); continue; }
      }
      p.panic -= dt; p.react -= dt; p.idle -= dt; p.carCd -= dt; p.cover -= dt; p.back -= dt; p.think -= dt;
      if (p.think <= 0) {
        const every = near > 50 ? 0.4 : 0.2;
        p.think = Math.max(p.think + every, every * 0.5);
        if (mod) thinkMod(p, near); else thinkCiv(p, near);
        neighbours(p, mod);
      }

      // walk: calm people go where they face, runners and officers can side-step
      const bx = p.pos.x, bz = p.pos.z, scared = p.panic > 0;
      p.v += (p.speed - p.v) * Math.min(1, dt * (mod || scared ? 9 : 4.5));
      if (p.v < 0.03) p.v = 0;
      const dir = mod || scared ? p.move : p.h;
      p.pos.x += Math.sin(dir) * p.v * dt;
      p.pos.z += Math.cos(dir) * p.v * dt;
      if (!pl.car && !pl.dead && near < 0.9 && near > 1e-3) { // the player has elbows
        const k = (0.95 - near) / near;
        p.pos.x += ox * k; p.pos.z += oz * k;
      }
      if (((frame + p.id) & 1) === 0 || near < 25) w?.collide?.(p.pos, p.radius);
      const went = Math.hypot(p.pos.x - bx, p.pos.z - bz);
      p.stuck = p.v > 0.5 && went < p.v * dt * 0.3 ? p.stuck + dt : Math.max(0, p.stuck - dt * 0.5);
      if (dt > 0) p.anim += (Math.min(p.v, went / dt) - p.anim) * Math.min(1, dt * 10); // legs follow the real speed
      p.phase += dt * 6.283 * p.anim / (0.72 + 0.45 * p.anim);

      const face = mod && p.los && p.cover <= 0 && p.v < 3 ? Math.atan2(-ox, -oz) : p.move;
      p.h += angDiff(face, p.h) * Math.min(1, dt * (mod || scared ? 9 : p.v > 0.2 ? 5 : 3));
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
            p.vy = 2 + Math.min(3.5, Math.abs(v.speed) * 0.16);
            p.spin = (side >= 0 ? 1 : -1) * Math.min(6, Math.abs(v.speed) * 0.3);
            p.fallDir = p.kx * Math.sin(p.h) + p.kz * Math.cos(p.h) >= 0 ? 1 : -1;
          }
        } else {
          const k = (hw - Math.abs(side)) * (side >= 0 ? 1 : -1);
          p.pos.x += c * k; p.pos.z -= s * k;
          if (!mod) { p.panic = 2; p.react = 0; p.fx = v.pos.x; p.fz = v.pos.z; p.body?.human.stumble?.(); }
        }
      }
      draw(p, dt);
    }
    updateCoins(dt);

    coat.count = face.count = cap.count = nCrowd; mane.count = nMane;
    arms.count = legs.count = nCrowd * 2;
    shade.count = nShade; umbrella.count = nUmb; phone.count = nPhone; pistol.count = nGun; cash.count = coins.length;
    upload(bodyM, nCrowd); upload(coatC, nCrowd); upload(skinC, nCrowd); upload(capC, nCrowd); upload(maneM, nMane); upload(maneC, nMane);
    upload(armM, nCrowd * 2); upload(armC, nCrowd * 2); upload(legM, nCrowd * 2); upload(legC, nCrowd * 2);
    upload(shadeM, nShade); upload(umbM, nUmb); upload(umbC, nUmb); upload(phoneM, nPhone); upload(gunM, nGun); upload(coinM, coins.length);
  }

  return { list, spawn, hit, scare, clearLaw, update };
}
