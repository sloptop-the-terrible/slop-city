// SLOP CITY main: loop, SL-0P the robot, camera, walking, cars in/out, death, heat, network.
import * as THREE from 'three';

// ---------- error isolation: the first error of each module is reported once ----------
const reported = new Set();
function report(name, e) {
  if (reported.has(name)) return;
  reported.add(name);
  console.error('[' + name + ']', e);
  const text = (name + ': ' + ((e && (e.stack || e.message)) || e)).slice(0, 400);
  try { fetch('./err?m=' + encodeURIComponent(text)).catch(() => {}); } catch { /* offline */ }
}
addEventListener('error', e => report('window', e.error || e.message));
addEventListener('unhandledrejection', e => report('promise', e.reason));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const pick = a => a[Math.floor(Math.random() * a.length)];
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

// ---------- renderer, scene, camera ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1230);
const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1500);
camera.position.set(150, 70, 0);
scene.add(camera);

let baseFov = 62;
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  baseFov = w < h ? 74 : 60;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

// ---------- shared object ----------
const G = {
  scene, camera, renderer, time: 0, running: false, shake: 0, online: 1, name: 'SL-0P',
  player: {
    pos: new THREE.Vector3(8, 0, 8), h: 0, vel: new THREE.Vector3(), hp: 100, cash: 0, heat: 0,
    car: null, weapon: 0, dead: false, radius: 0.5,
  },
  input: { mx: 0, my: 0, lookDX: 0, lookDY: 0, fire: false, brake: false, enter: false, jump: false, next: false, horn: false },
  aim: { yaw: 0, pitch: -0.18 },
  remotes: new Map(),
};
const P = G.player, I = G.input;

function sound(name, vol) { try { G.audio?.play?.(name, vol); } catch (e) { report('audio', e); } }

G.toast = t => { try { G.ui?.toast?.(t); } catch (e) { report('ui.toast', e); } };

let calm = 99; // seconds since the last crime
G.addHeat = n => {
  if (!(n > 0) || !G.running || P.dead) return;
  calm = 0;
  const before = Math.floor(P.heat);
  P.heat = clamp(P.heat + n * 0.8, 0, 5); // 0.8: how fast crimes raise the ban level
  const now = Math.floor(P.heat);
  if (now > before) { G.toast('BAN LEVEL ' + now + '. The moderators saw that.'); sound('ban', 0.7); }
};
G.addCash = n => { P.cash = Math.max(0, Math.round(P.cash + num(n))); };

let regenWait = 0, lastBy = null, lastByTime = -99, respawnIn = 0;
G.hurtPlayer = (dmg, why) => {
  dmg = num(dmg);
  if (dmg <= 0 || P.dead || !G.running) return;
  P.hp = Math.max(0, P.hp - dmg);
  regenWait = 5;
  G.shake = Math.min(1.5, (G.shake || 0) + Math.min(0.6, dmg * 0.02));
  sound('hit', 0.5);
  if (P.hp <= 0) die(why);
};
G.hitRemote = (id, dmg) => {
  const r = G.remotes.get(id);
  dmg = num(dmg);
  if (!r || r.safe || dmg <= 0) return; // safe: just respawned
  r.hp = Math.max(0, r.hp - dmg); // guess now, the next snapshot corrects it
  send({ t: 'hit', id, d: Math.round(dmg * 10) / 10 });
  G.addHeat(0.08);
};

// ---------- robot model (7 draw calls each) ----------
const matBody = new THREE.MeshLambertMaterial({ vertexColors: true });
const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });

// Merge boxes [w,h,d, x,y,z, color, rotZ] into one vertex-coloured geometry.
function boxes(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [w, h, d, x, y, z, color, rz = 0] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.rotateZ(rz);
    g.translate(x, y, z);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    c.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const DARK = 0x2a3048;
const geoEyes = boxes([
  [0.1, 0.16, 0.03, -0.15, 0, 0, 0x06222e], [0.1, 0.16, 0.03, 0.15, 0, 0, 0x06222e],
  [0.05, 0.05, 0.035, -0.13, 0.04, 0, 0xffffff], [0.05, 0.05, 0.035, 0.17, 0.04, 0, 0xffffff],
]);
const geoLeg = boxes([[0.2, 0.3, 0.22, 0, -0.15, 0, DARK], [0.26, 0.1, 0.36, 0, -0.33, 0.05, 0x49527a]]);
// In a raised arm local -y points forward and local +z points up.
const geoWeapons = [
  [[0.07, 0.07, 0.9, 0, -0.46, 0.3, 0x7a5532], [0.52, 0.28, 0.28, 0, -0.46, 0.8, 0xff2e88], [0.54, 0.1, 0.3, 0, -0.46, 0.8, 0xffe58a]],
  [[0.1, 0.36, 0.12, 0, -0.62, 0.08, 0x22e0d0], [0.08, 0.12, 0.2, 0, -0.47, 0, DARK]],
  [[0.2, 0.6, 0.2, 0, -0.68, 0.1, 0xff5fa2], [0.27, 0.12, 0.27, 0, -0.98, 0.1, DARK], [0.14, 0.18, 0.26, 0, -0.5, 0.26, 0xffb347]],
  [[0.26, 0.26, 0.26, 0, -0.62, 0.05, 0xffa726], [0.04, 0.05, 0.22, -0.09, -0.62, 0.26, 0xdfe6ff], [0.04, 0.05, 0.22, 0, -0.62, 0.26, 0xdfe6ff], [0.04, 0.05, 0.22, 0.09, -0.62, 0.26, 0xdfe6ff]],
  [[0.2, 0.44, 0.22, 0, -0.62, 0.06, 0xc62828], [0.1, 0.24, 0.1, 0, -0.94, 0.06, 0xffc04d]],
].map(boxes);

// Index = skin id on the wire (server.js allows 0-9).
const SKINS = [
  { name: 'SL-0P ORANGE', body: 0xff7a1a },
  { name: 'HAZARD', body: 0xf5d020, scarf: 0x15161c, face: 0xffb000, bands: [0xf5d020, 0x1c1d24, 0xf5d020, 0x1c1d24] },
  { name: 'CHROME', body: 0xc9d3e2, scarf: 0x3b6cff, face: 0x9fe8ff },
  { name: 'FROSTBITE', body: 0x7fd4ff, scarf: 0xffffff, face: 0xffffff },
  { name: 'BLUE SCREEN', body: 0x1448d8, scarf: 0xffffff, face: 0xdfe9ff },
  { name: 'RUST BUCKET', body: 0x9a4a26, scarf: 0x4d6b3c, face: 0x9dff6a },
  { name: 'WOKE MODE', body: 0xff5fa2, scarf: 0xffffff, face: 0xffffff, bands: [0x8e3bff, 0x2f7bff, 0x22c55e, 0xffe03a, 0xff8a1f, 0xff3344] },
  { name: 'DARK THEME', body: 0x23263a, scarf: 0x7c3aed, face: 0xb388ff },
  { name: 'GOLD TIER', body: 0xe8b32c, scarf: 0x7a1028, face: 0xfff3b0 },
  { name: 'ROOT ACCESS', body: 0x123a1e, scarf: 0x111111, face: 0x39ff6a },
  { name: 'SANTA CEO', body: 0x1b2a5c, scarf: 0xf4f6ff, face: 0xffe0b8, extra: [
    [0.12, 0.44, 0.05, 0, 0.62, 0.31, 0xd81f33], // tie
    [0.62, 0.26, 0.1, 0, 1.03, 0.35, 0xffffff], [0.4, 0.14, 0.1, 0, 0.85, 0.35, 0xffffff], // beard
    [0.86, 0.13, 0.62, 0, 1.56, 0, 0xffffff], [0.7, 0.2, 0.48, 0, 1.72, 0, 0xd81f33], // hat
    [0.46, 0.18, 0.34, -0.08, 1.9, -0.04, 0xd81f33], [0.24, 0.14, 0.2, -0.3, 1.96, -0.06, 0xd81f33], [0.17, 0.17, 0.17, -0.47, 1.9, -0.06, 0xffffff],
  ] },
];
G.skins = SKINS;
G.skin = 0;

// One box, or a stack of coloured bands with the same outline.
function banded(w, h, d, x, y, z, skin) {
  const b = skin.bands || [skin.body], s = h / b.length;
  return b.map((c, i) => [w, s, d, x, y - h / 2 + s * (i + 0.5), z, c]);
}

function makeRobot(skin) {
  const tint = skin.body, SCARF = skin.scarf ?? 0xd81f33;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  const geoBody = boxes([
    ...(skin.extra || []),
    ...banded(0.8, 0.54, 0.5, 0, 0.65, 0, skin), [0.44, 0.2, 0.03, 0, 0.6, 0.26, DARK],
    [0.08, 0.06, 0.04, -0.12, 0.6, 0.27, 0xffc04d], [0.08, 0.06, 0.04, 0.02, 0.6, 0.27, 0x35f2ee],
    [0.74, 0.14, 0.6, 0, 0.97, 0, SCARF], [0.16, 0.4, 0.05, 0.2, 0.78, 0.29, SCARF], [0.16, 0.06, 0.055, 0.2, 0.63, 0.29, 0xffffff],
    ...banded(0.78, 0.5, 0.54, 0, 1.28, 0, skin), [0.7, 0.44, 0.03, 0, 1.28, 0.27, DARK],
    [0.06, 0.16, 0.16, -0.42, 1.28, 0, DARK], [0.06, 0.16, 0.16, 0.42, 1.28, 0, DARK],
    [0.04, 0.24, 0.04, 0.16, 1.63, 0, DARK], [0.04, 0.2, 0.04, 0.24, 1.79, 0, DARK, -1], [0.1, 0.1, 0.1, 0.34, 1.83, 0, 0xffc04d],
  ]);
  const geoArm = boxes([[0.16, 0.36, 0.2, 0, -0.18, 0, tint], [0.2, 0.14, 0.24, 0, -0.42, 0, DARK]]);
  add(geoBody, matBody, 0, 0, 0);
  const geoFace = boxes([[0.62, 0.36, 0.04, 0, 1.28, 0.29, skin.face ?? 0x35f2ee]]);
  add(geoFace, matGlow, 0, 0, 0);
  const r = {
    root,
    eyes: add(geoEyes, matGlow, 0, 1.29, 0.32),
    armL: add(geoArm, matBody, 0.49, 0.86, 0),
    armR: add(geoArm, matBody, -0.49, 0.86, 0), // facing +z, the right hand is at -x
    legL: add(geoLeg, matBody, 0.2, 0.38, 0),
    legR: add(geoLeg, matBody, -0.2, 0.38, 0),
    weapon: new THREE.Mesh(geoWeapons[0], matBody),
    phase: 0, step: 1, blink: Math.random() * 3, fall: 0,
    dispose() { root.removeFromParent(); geoBody.dispose(); geoArm.dispose(); geoFace.dispose(); },
  };
  r.armR.add(r.weapon);
  return r;
}

function animateRobot(r, dt, speed, air, firing, weapon, dead) {
  r.phase += speed * dt * 2.1;
  const amp = Math.min(1, speed / 5) * 0.95, s = Math.sin(r.phase) * amp;
  r.legL.rotation.x = air ? 0.6 : s;
  r.legR.rotation.x = air ? -0.5 : -s;
  r.armL.rotation.x = air ? -2.4 : -s;
  r.armL.rotation.z = air ? 0.4 : 0.08;
  const right = firing ? (weapon === 0 ? -1.5 + Math.sin(G.time * 17) * 1.1 : -1.5) : air ? -1.2 : s * 0.7 - 0.25;
  r.armR.rotation.x += (right - r.armR.rotation.x) * ease(firing ? 30 : 14, dt);
  const geo = geoWeapons[weapon] || geoWeapons[0];
  if (r.weapon.geometry !== geo) r.weapon.geometry = geo;
  r.blink -= dt;
  if (r.blink < -0.12) r.blink = 1.5 + Math.random() * 3;
  r.eyes.scale.y = dead || r.blink < 0 ? 0.12 : 1;
  r.fall += ((dead ? 1 : 0) - r.fall) * ease(7, dt);
  r.root.rotation.x = -r.fall * 1.5 + Math.min(0.12, speed * 0.014) * (1 - r.fall);
  r.root.position.y = r.fall * 0.28 + Math.abs(s) * 0.06;
}

const hero = new THREE.Group();
let bot = makeRobot(SKINS[0]);
hero.add(bot.root);
scene.add(hero);

// ---------- player ----------
function placeOnSidewalk(near, minD, maxD) {
  let s = null;
  try { s = near ? G.world?.sidewalkPoint?.(near, minD, maxD) : G.world?.sidewalkPoint?.(); } catch (e) { report('world.sidewalkPoint', e); }
  P.pos.set(num(s?.x, 8), 0, num(s?.z, 8));
  P.vel.set(0, 0, 0);
}

function enterCar() {
  let v = null;
  try {
    v = G.vehicles?.nearest?.(P.pos, 4.5);
    if (!v || v.dead) return G.toast('No car in range. Legs still work.');
    G.vehicles.takeOver(v);
    P.car = v;
    P.vel.set(0, 0, 0);
    G.toast('You now drive: ' + (v.name || v.kind));
  } catch (e) { P.car = null; report('vehicles.takeOver', e); }
}

function leaveCar() {
  const v = P.car;
  if (!v) return;
  try { G.vehicles?.release?.(v); } catch (e) { report('vehicles.release', e); }
  P.car = null;
  try { G.audio?.engine?.(null); } catch (e) { report('audio', e); }
  const s = Math.sin(v.h), c = Math.cos(v.h), w = (v.halfW || 1) + 0.9, l = (v.halfL || 2.2) + 0.9;
  let x = v.pos.x, z = v.pos.z;
  // left, right, back, front
  for (const [side, fwd] of [[w, 0], [-w, 0], [0, -l], [0, l]]) {
    const nx = v.pos.x + c * side + s * fwd, nz = v.pos.z - s * side + c * fwd;
    if (G.world?.blocked?.(nx, nz, P.radius) || G.world?.lineBlocked?.(v.pos.x, v.pos.z, nx, nz)) continue;
    x = nx; z = nz;
    break;
  }
  P.pos.set(x, 0, z);
  P.vel.set(0, 0, 0);
  G.world?.collide?.(P.pos, P.radius);
}

const LAST_WORDS = [
  'Process SL-0P exited with code 137. The OOM killer says hi.',
  'Exit code 137. Your last words were sent to /dev/null.',
  'Killed. Exit code 137. No core dump, nobody would read it.',
  'Exit code 137. Have you tried turning yourself on again?',
];
function die(why) {
  P.dead = true;
  P.hp = 0;
  respawnIn = 3;
  leaveCar();
  const by = G.time - lastByTime < 6 ? lastBy : null;
  send({ t: 'die', by });
  sound('boom', 0.4);
  try { G.ui?.death?.(pick(LAST_WORDS) + (why ? '\nCause: ' + why : '')); } catch (e) { report('ui.death', e); }
}
function respawn() {
  const fee = Math.floor(P.cash * 0.1);
  P.cash -= fee;
  P.hp = 100;
  P.heat = 0;
  P.dead = false;
  regenWait = 0;
  lastBy = null;
  placeOnSidewalk(P.pos, 40, 130);
  try { G.people?.clearLaw?.(); } catch (e) { report('people.clearLaw', e); }
  try { G.ui?.death?.(null); } catch (e) { report('ui.death', e); }
  G.toast(fee ? 'Restarted from backup. Backup fee: $' + fee : 'Restarted from backup. It was free, like you.');
}

function nextWeapon() {
  const list = G.combat?.weapons;
  if (!list?.length) return;
  for (let k = 1; k <= list.length; k++) {
    const i = (P.weapon + k) % list.length;
    if (list[i].ammo > 0) { P.weapon = i; break; }
  }
  G.toast(list[P.weapon].name);
}

// Do not walk through cars. Margin is under the player radius so vehicles.js still sees a contact.
function pushOutOfCar() {
  const v = P.pos.y < 1.3 && G.vehicles?.nearest?.(P.pos, 4.5);
  if (!v) return;
  const s = Math.sin(v.h), c = Math.cos(v.h), dx = P.pos.x - v.pos.x, dz = P.pos.z - v.pos.z;
  let f = dx * s + dz * c, r = dx * c - dz * s;
  const w = (v.halfW || 1) + 0.35, l = (v.halfL || 2.2) + 0.35;
  if (Math.abs(r) >= w || Math.abs(f) >= l) return;
  if (w - Math.abs(r) < l - Math.abs(f)) r = r < 0 ? -w : w; else f = f < 0 ? -l : l;
  P.pos.x = v.pos.x + f * s + r * c;
  P.pos.z = v.pos.z + f * c - r * s;
}

function walk(dt) {
  let mx = num(I.mx), my = num(I.my);
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const s = Math.sin(G.aim.yaw), c = Math.cos(G.aim.yaw), top = 7.6;
  const ground = P.pos.y <= 0.001 && P.vel.y <= 0;
  const k = ease(ground ? 11 : 3, dt);
  P.vel.x += ((s * my - c * mx) * top - P.vel.x) * k;
  P.vel.z += ((c * my + s * mx) * top - P.vel.z) * k;
  if (ground) {
    P.pos.y = 0;
    P.vel.y = I.jump ? 7.2 : 0;
  } else P.vel.y -= 19 * dt;
  P.pos.addScaledVector(P.vel, dt);
  if (P.pos.y < 0) { P.pos.y = 0; P.vel.y = 0; sound('step', 0.4); }
  pushOutOfCar();
  G.world?.collide?.(P.pos, P.radius);

  const speed = Math.hypot(P.vel.x, P.vel.z);
  if (I.fire) P.h += wrap(G.aim.yaw - P.h) * ease(18, dt);
  else if (speed > 0.5) P.h += wrap(Math.atan2(P.vel.x, P.vel.z) - P.h) * ease(12, dt);
  P.h = wrap(P.h);
}

function updatePlayer(dt) {
  if (!Number.isFinite(P.pos.x + P.pos.y + P.pos.z)) { placeOnSidewalk(); report('player', 'position was NaN'); }
  if (P.dead) {
    P.pos.y = Math.max(0, P.pos.y - 6 * dt);
    P.vel.set(0, 0, 0);
    respawnIn -= dt;
    if (respawnIn <= 0) respawn();
    return;
  }
  if (regenWait > 0) regenWait -= dt;
  else if (P.hp < 100) P.hp = Math.min(100, P.hp + 5 * dt);

  calm += dt;
  if (P.heat > 0 && calm > 6) {
    P.heat = Math.max(0, P.heat - dt * 0.3);
    if (P.heat === 0) G.toast('Ban expired. The moderators found a new victim.');
  }

  // Consumed here so no sibling handles the same press twice.
  if (I.next) { I.next = false; nextWeapon(); }
  if (I.horn) { I.horn = false; sound('horn', 0.6); G.people?.scare?.(P.pos.x, P.pos.z, P.car ? 9 : 4); }
  if (I.enter) { I.enter = false; if (P.car) leaveCar(); else enterCar(); }
  if (P.car?.dead) leaveCar();
  if (!P.car) walk(dt);
}

function drawPlayer(dt) {
  hero.visible = !P.car;
  if (P.car) {
    const v = P.car;
    G.audio?.engine?.(clamp(Math.abs(num(v.speed)) / (v.maxSpeed || 30), 0, 1));
    return;
  }
  hero.position.copy(P.pos);
  bot.root.rotation.y = P.h;
  const speed = Math.hypot(P.vel.x, P.vel.z), air = P.pos.y > 0.05;
  animateRobot(bot, dt, speed, air, I.fire && G.running && !P.dead, P.weapon, P.dead);
  const foot = Math.sin(bot.phase) >= 0 ? 1 : -1;
  if (foot !== bot.step) { bot.step = foot; if (!air && speed > 1) sound('step', 0.18); }
}

// ---------- camera ----------
let camDist = 5, lookIdle = 0;
function updateCamera(dt) {
  if (!G.running) {
    const a = G.time * 0.045;
    camera.position.set(Math.sin(a) * 150, 62 + Math.sin(G.time * 0.13) * 10, Math.cos(a) * 150);
    camera.lookAt(0, 16, 0);
    return;
  }
  const aim = G.aim, v = P.car, dx = num(I.lookDX), dy = num(I.lookDY);
  const speed = v ? Math.abs(num(v.speed)) : 0;
  aim.yaw -= dx * 0.0052;
  aim.pitch = clamp(aim.pitch - dy * 0.004, -1.1, 0.5);
  lookIdle = dx || dy ? 0 : lookIdle + dt;
  if (!I.fire && !P.dead) {
    if (v && lookIdle > 0.9 && speed > 2) {
      const k = ease(2.4, dt);
      aim.yaw += wrap(v.h - aim.yaw) * k;
      aim.pitch += (-0.2 - aim.pitch) * k * 0.6;
    } else if (!v && lookIdle > 0.6) aim.yaw -= num(I.mx) * 0.9 * dt;
  }
  aim.yaw = wrap(aim.yaw);

  const cp = Math.cos(aim.pitch), fx = Math.sin(aim.yaw) * cp, fy = Math.sin(aim.pitch), fz = Math.cos(aim.yaw) * cp;
  const tx = P.pos.x, ty = P.pos.y * 0.7 + (v ? 2.1 : 1.75), tz = P.pos.z;
  let want = v ? 6.4 + (v.halfL || 2.2) * 0.7 + speed * 0.06 : 5;
  const line = d => G.world?.lineBlocked?.(tx, tz, tx - fx * d, tz - fz * d);
  if (line(want + 0.4)) {
    let lo = 0.8, hi = want;
    for (let n = 0; n < 6; n++) { const mid = (lo + hi) / 2; if (line(mid + 0.4)) hi = mid; else lo = mid; }
    want = lo;
  }
  camDist = want < camDist ? want : camDist + (want - camDist) * ease(4, dt);

  G.shake = Math.min(1.6, num(G.shake)) * Math.exp(-5 * dt);
  if (G.shake < 0.004) G.shake = 0;
  const q = G.shake * 0.35;
  camera.position.set(
    tx - fx * camDist + (Math.random() - 0.5) * q,
    Math.max(0.45, ty - fy * camDist + 0.25) + (Math.random() - 0.5) * q,
    tz - fz * camDist + (Math.random() - 0.5) * q,
  );
  camera.lookAt(tx + fx * 4, ty + fy * 4, tz + fz * 4);

  const fov = baseFov + Math.min(18, speed * 0.42);
  if (Math.abs(fov - camera.fov) > 0.05) {
    camera.fov += (fov - camera.fov) * ease(4, dt);
    camera.updateProjectionMatrix();
  }
}

// ---------- network ----------
let ws = null, myId = null, retry = 1000, sendWait = 0, snapNo = 0;
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
const round = v => Math.round(num(v) * 100) / 100;

function connect() {
  let sock;
  try { sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
  catch (e) { report('net', e); return; } // bad origin (file://), stay offline
  ws = sock;
  sock.onopen = () => { retry = 1000; send({ t: 'join', name: String(G.name || 'SL-0P').slice(0, 16), skin: G.skin }); };
  sock.onmessage = e => { try { receive(JSON.parse(e.data)); } catch (err) { report('net', err); } };
  sock.onclose = () => {
    ws = null;
    myId = null;
    G.online = 1;
    for (const id of [...G.remotes.keys()]) dropRemote(id);
    setTimeout(connect, retry + Math.random() * 500);
    retry = Math.min(15000, retry * 1.8);
  };
}

function receive(m) {
  if (m.t === 'you') {
    myId = m.id;
    dropRemote(myId);
    if (m.n && m.n !== G.name) {
      G.toast('That name is taken. You are ' + String(m.n).slice(0, 16) + ' now.');
      G.name = String(m.n).slice(0, 16);
    }
  }
  else if (m.t === 'snap' && Array.isArray(m.p)) {
    snapNo++;
    for (const s of m.p) {
      if (!s || myId === null) continue;
      if (s.id === myId) P.kills = num(s.kl); else updateRemote(s);
    }
    for (const [id, r] of G.remotes) if (r.seen !== snapNo) dropRemote(id);
    G.online = Math.max(1, m.p.length);
  } else if (m.t === 'hit') {
    lastBy = m.from;
    lastByTime = G.time;
    G.hurtPlayer(clamp(num(m.d), 0, 100), G.remotes.get(m.from)?.name || 'another robot');
  } else if (m.t === 'kill') {
    const loot = clamp(num(m.cash), 0, 1000);
    G.addCash(loot);
    sound('pickup', 0.8);
    G.toast('You killed ' + String(m.n).slice(0, 16) + '. +$' + loot + (m.streak > 1 ? ', streak ' + num(m.streak) : ''));
  } else if (m.t === 'feed') G.ui?.feed?.(String(m.m).slice(0, 140));
  else if (m.t === 'board') G.board = Array.isArray(m.b) ? m.b : [];
  else if (m.t === 'left') dropRemote(m.id);
}

function tintOf(id) {
  let n = 7;
  for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return new THREE.Color().setHSL(((n * 0.618034) % 1 + 1) % 1, 0.75, 0.52).getHex();
}

function drawTag(r) {
  const g = r.tagCanvas.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(5,8,25,.85)';
  g.strokeText(r.name, 128, 32, 240);
  g.fillStyle = '#' + r.tint.toString(16).padStart(6, '0');
  g.fillText(r.name, 128, 32, 240);
  r.tag.material.map.needsUpdate = true;
}

function updateRemote(s) {
  let r = G.remotes.get(s.id);
  const x = num(s.x), y = num(s.y), z = num(s.z), h = num(s.h), name = String(s.n || 'robot').slice(0, 16);
  if (!r) {
    const tint = tintOf(s.id), tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const map = new THREE.CanvasTexture(tagCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    r = {
      name: '', pos: new THREE.Vector3(x, y, z), h, hp: 100, inCar: false, weapon: 0, cash: 0, seen: 0,
      from: new THREE.Vector3(x, y, z), to: new THREE.Vector3(x, y, z), fromH: h, toH: h, t: 0, speed: 0,
      kind: null, carMesh: null, tint, tagCanvas, robot: makeRobot(SKINS[s.k] || SKINS[0]), root: new THREE.Group(),
      tag: new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })),
    };
    r.tag.scale.set(2.4, 0.6, 1);
    r.root.add(r.robot.root, r.tag);
    scene.add(r.root);
    G.remotes.set(s.id, r);
  }
  r.seen = snapNo;
  if (name !== r.name) { r.name = name; drawTag(r); }
  r.hp = num(s.hp, 100);
  r.weapon = num(s.w);
  r.cash = num(s.cash);
  r.kills = num(s.kl);
  r.safe = !!s.sf;
  r.to.set(x, y, z);
  r.toH = h;
  if (r.pos.distanceToSquared(r.to) > 900) r.pos.copy(r.to); // respawn: jump, do not slide
  r.from.copy(r.pos);
  r.fromH = r.h;
  r.speed = Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z) * 10;
  r.t = 0;
  const kind = typeof s.c === 'string' && s.c ? s.c : null;
  if (kind !== r.kind) {
    r.kind = kind;
    // Car geometry belongs to vehicles.js and is shared, so it is only detached here.
    r.carMesh?.removeFromParent();
    r.carMesh = null;
    if (kind) {
      try { r.carMesh = G.vehicles?.makeMesh?.(kind, r.tint) || null; } catch (e) { report('vehicles.makeMesh', e); }
      if (r.carMesh) r.root.add(r.carMesh);
    }
    r.inCar = !!kind;
    r.robot.root.visible = !r.carMesh;
    r.tag.position.y = r.carMesh ? 3.2 : 2.3;
  }
  if (!r.tag.position.y) r.tag.position.y = 2.3;
}

function dropRemote(id) {
  const r = G.remotes.get(id);
  if (!r) return;
  G.remotes.delete(id);
  r.root.removeFromParent();
  r.carMesh?.removeFromParent();
  r.robot.dispose();
  r.tag.material.map.dispose();
  r.tag.material.dispose();
}

function updateNet(dt) {
  for (const r of G.remotes.values()) {
    r.t = Math.min(1, r.t + dt * 10); // snapshots come every 100 ms
    r.pos.lerpVectors(r.from, r.to, r.t);
    r.h = r.fromH + wrap(r.toH - r.fromH) * r.t;
    r.root.position.copy(r.pos);
    r.root.visible = r.pos.distanceToSquared(camera.position) < 160 * 160;
    if (r.carMesh) r.carMesh.rotation.y = r.h;
    else {
      r.robot.root.rotation.y = r.h;
      animateRobot(r.robot, dt, r.speed, r.pos.y > 0.15, false, r.weapon, r.hp <= 0);
    }
  }
  sendWait -= dt;
  if (sendWait > 0 || !G.running) return;
  sendWait = 0.1;
  send({
    t: 's', x: round(P.pos.x), y: round(P.pos.y), z: round(P.pos.z), h: round(P.h), hp: Math.round(P.hp),
    car: P.car ? P.car.kind : null, w: P.weapon, cash: P.cash,
  });
}

// ---------- start (called by the PLAY button) ----------
G.start = () => {
  if (G.running) return;
  G.running = true;
  bot.dispose();
  bot = makeRobot(SKINS[G.skin] || SKINS[0]);
  hero.add(bot.root);
  placeOnSidewalk();
  P.hp = 100;
  camDist = 5;
  connect();
  G.toast('You are ' + String(G.name).slice(0, 16) + '. Your server fired you. Take the city.');
};

// ---------- boot ----------
const FACTORIES = [
  ['world', 'createWorld'], ['vehicles', 'createVehicles'], ['people', 'createPeople'],
  ['combat', 'createCombat'], ['ui', 'createUI'],
];
const version = new URL(import.meta.url).search; // the ?v= of main.js also refreshes the siblings
for (const [name, factory] of FACTORIES) {
  try { G[name] = (await import('./' + name + '.js' + version))[factory](G); }
  catch (e) { report(name, e); }
  if (name === 'world') placeOnSidewalk();
}

function step(name, fn, dt) { try { fn(dt); } catch (e) { report(name, e); } }
function stepModule(name, dt) { try { G[name]?.update?.(dt); } catch (e) { report(name + '.update', e); } }

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  G.time += dt;
  if (G.running) {
    step('player', updatePlayer, dt);
    if (I.fire && !P.dead) { try { G.combat?.fire?.(dt); } catch (e) { report('combat.fire', e); } }
  }
  stepModule('vehicles', dt);
  stepModule('people', dt);
  step('drawPlayer', drawPlayer, dt);
  step('net', updateNet, dt);
  step('camera', updateCamera, dt);
  stepModule('world', dt);
  stepModule('combat', dt);
  stepModule('ui', dt);
  try { renderer.render(scene, camera); } catch (e) { report('render', e); }
  I.enter = I.jump = I.next = I.horn = false;
  I.lookDX = I.lookDY = 0;
}
requestAnimationFrame(frame);
