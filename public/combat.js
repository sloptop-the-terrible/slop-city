// SLOP CITY - weapons, effects, crates and all synthesised audio.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ------------------------------------------------------------------ audio */
function createAudio() {
  let ctx = null, master, music, echo, noiseBuf, eng = null, engLast = -1;
  const last = {};

  function tone(type, f0, f1, dur, vol, when = 0, dest = master, attack = 0.004) {
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, type, f0, f1, when = 0, dest = master, q = 0.8) {
    const t = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  const S = {
    shot: v => { tone('square', 920, 170, 0.11, 0.16 * v); noise(0.07, 0.25 * v, 'highpass', 2400, 900); },
    spam: v => { tone('square', rnd(520, 640), 210, 0.06, 0.1 * v); noise(0.04, 0.16 * v, 'bandpass', 3000, 1200); },
    swing: v => noise(0.18, 0.3 * v, 'bandpass', 500, 1900, 0, master, 2),
    flame: v => noise(0.22, 0.2 * v, 'lowpass', 1100, 350),
    empty: v => tone('square', 180, 120, 0.05, 0.1 * v),
    throw: v => tone('triangle', 260, 620, 0.16, 0.2 * v),
    boom: v => { noise(0.9, 0.8 * v, 'lowpass', 1400, 50); tone('sine', 130, 32, 0.6, 0.7 * v); },
    hit: v => { tone('triangle', 340, 90, 0.09, 0.3 * v); noise(0.05, 0.2 * v, 'bandpass', 1800, 700); },
    horn: v => { tone('sawtooth', 311, 311, 0.42, 0.09 * v, 0, master, 0.02); tone('sawtooth', 392, 392, 0.42, 0.09 * v, 0, master, 0.02); },
    pickup: v => { [659, 831, 1109].forEach((f, i) => tone('sine', f, f, 0.18, 0.2 * v, i * 0.07)); },
    door: v => { noise(0.09, 0.4 * v, 'lowpass', 700, 120); tone('square', 95, 60, 0.07, 0.16 * v, 0.05); },
    siren: v => { tone('triangle', 540, 860, 0.3, 0.13 * v, 0, master, 0.05); tone('triangle', 860, 540, 0.3, 0.13 * v, 0.3, master, 0.05); },
    splat: v => { noise(0.16, 0.4 * v, 'bandpass', 900, 220); tone('sine', 210, 55, 0.14, 0.3 * v); },
    step: v => noise(0.06, 0.09 * v, 'bandpass', rnd(1100, 1600), 600),
    ban: v => { [392, 311, 233, 147].forEach((f, i) => tone('sawtooth', f, f * 0.94, 0.34, 0.14 * v, i * 0.2)); noise(1, 0.12 * v, 'lowpass', 600, 60, 0.6); },
  };
  const gap = { siren: 0.55, horn: 0.2, boom: 0.06, flame: 0.12, ban: 1, step: 0.1 };

  /* Generative night loop: random minor-key walk, mutating arp motif, soft bass, bells. */
  const beat = 60 / 84 / 4, WALK = { 0: [-4, 3, 5], [-4]: [-2, 3, -5], 3: [-2, 5, -4], 5: [-5, -4, 0], [-2]: [0, -4, -5], [-5]: [0, -4] };
  const hz = n => 110 * Math.pow(2, n / 12);
  const motif = Array.from({ length: 16 }, () => (Math.random() < 0.45 ? (Math.random() * 6) | 0 : -1));
  let step = 0, nextT = 0, root = 0;
  const chord = [0, 3, 7, 12, 15, 19];
  function playStep(w) {
    const s = step % 16, bar = (step / 16) | 0;
    if (s === 0) {
      if (bar) { const o = WALK[root]; root = bar % 4 ? o[(Math.random() * o.length) | 0] : 0; }
      const third = root === 0 || root === 5 || root === -5 ? 3 : 4;
      chord[1] = third; chord[4] = 12 + third;
      for (let i = 0; i < 3; i++) {
        const f = hz(root + 12 + chord[i]);
        tone('sawtooth', f * 1.003, f * 1.003, beat * 17, 0.07, w, music, beat * 5);
        tone('triangle', f * 0.997, f * 0.997, beat * 17, 0.12, w, music, beat * 5);
      }
      if (bar % 2 === 1) for (let i = 0; i < 3; i++) motif[(Math.random() * 16) | 0] = Math.random() < 0.5 ? (Math.random() * 6) | 0 : -1;
    }
    if (s === 0 || s === 6 || s === 10) tone('triangle', hz(root - 12), hz(root - 12), beat * 3.2, 0.42, w, music, 0.02);
    if (motif[s] >= 0) { const f = hz(root + 24 + chord[motif[s]]); tone('square', f, f, beat * 1.6, 0.05, w, echo); }
    if (s % 4 === 2 && Math.random() < 0.22) { const f = hz(root + 36 + chord[(Math.random() * 4) | 0]); tone('sine', f, f, 1.1, 0.12, w, echo); }
    if (bar > 1) {
      if (s % 8 === 0) tone('sine', 105, 42, 0.2, 0.4, w, music);
      if (s % 4 === 2) noise(0.04, 0.08, 'highpass', 6500, 5000, w, music);
    }
    step++;
  }
  function pump() {
    if (!ctx || ctx.state !== 'running') return;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.5) { playStep(nextT - ctx.currentTime); nextT += beat; }
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain(); master.gain.value = 0.7;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const bus = ctx.createGain(), lp = ctx.createBiquadFilter();
    bus.gain.value = 0.22; lp.type = 'lowpass'; lp.frequency.value = 1900;
    music = lp; lp.connect(bus); bus.connect(master);
    echo = ctx.createGain();
    const dl = ctx.createDelay(1), fb = ctx.createGain();
    dl.delayTime.value = beat * 3; fb.gain.value = 0.38;
    echo.connect(lp); echo.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(lp);

    const a = ctx.createOscillator(), b = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    a.type = 'triangle'; b.type = 'sine'; f.type = 'lowpass'; f.frequency.value = 240; g.gain.value = 0;
    a.frequency.value = 55; b.frequency.value = 82;
    a.connect(f); b.connect(f); f.connect(g); g.connect(master); a.start(); b.start();
    eng = { a, b, f, g };

    setInterval(pump, 150);
    document.addEventListener('visibilitychange', () => { (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); });
  }

  return {
    resume() { if (!ctx) init(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    play(name, vol = 1) {
      if (!ctx || ctx.state !== 'running' || !S[name] || vol < 0.02) return;
      const t = ctx.currentTime;
      if (t - (last[name] ?? -9) < (gap[name] || 0.035)) return;
      last[name] = t;
      S[name](Math.min(1.5, vol));
    },
    engine(speed) {
      if (!eng) return;
      const s = speed == null ? -1 : Math.min(1, Math.abs(speed));
      if (s === engLast || (s >= 0 && engLast >= 0 && Math.abs(s - engLast) < 0.015)) return;
      engLast = s;
      const t = ctx.currentTime;
      eng.g.gain.setTargetAtTime(s < 0 ? 0 : 0.1 + s * 0.07, t, 0.12);
      if (s < 0) return;
      eng.a.frequency.setTargetAtTime(52 + s * 88, t, 0.1);
      eng.b.frequency.setTargetAtTime(78.5 + s * 132, t, 0.1);
      eng.f.frequency.setTargetAtTime(220 + s * 520, t, 0.1);
    },
  };
}

/* ----------------------------------------------------------------- combat */
export function createCombat(G) {
  const audio = G.audio = createAudio();
  const col = new THREE.Color(), dummy = new THREE.Object3D();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  const weapons = [
    { name: 'BAN HAMMER', icon: '🔨', ammo: Infinity, max: Infinity },
    { name: 'PACKET PISTOL', icon: '🔫', ammo: Infinity, max: Infinity },
    { name: 'SPAM CANNON', icon: '📨', ammo: 180, max: 400 },
    { name: 'FORK BOMB', icon: '💣', ammo: 6, max: 15 },
    { name: 'FIREWALL', icon: '🔥', ammo: 150, max: 300 },
  ];

  /* --- effect pools --- */
  const glow = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  function pool(geo, mat, n) {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) { mesh.setMatrixAt(i, HIDE); mesh.setColorAt(i, col.set(0xffffff)); }
    mesh.count = 0;
    G.scene.add(mesh);
    const items = Array.from({ length: n }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, x2: 0, y2: 0, z2: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, r: 1, g: 1, b: 1, gen: 0 }));
    let cur = 0;
    return { mesh, items, next() { const it = items[cur]; cur = (cur + 1) % n; return it; } };
  }
  const tracers = pool(new THREE.BoxGeometry(1, 1, 1), glow(), 48);
  const puffs = pool(new THREE.IcosahedronGeometry(1, 1), glow(), 110);
  const rings = pool(new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), glow(), 10);
  const bombs = pool(new THREE.DodecahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial(), 24);

  function trace(x1, y1, z1, x2, y2, z2, color, w) {
    const t = tracers.next();
    t.x = x1; t.y = y1; t.z = z1; t.x2 = x2; t.y2 = y2; t.z2 = z2; t.s0 = w; t.life = t.max = 0.11;
    col.set(color); t.r = col.r; t.g = col.g; t.b = col.b;
  }
  function puff(x, y, z, vx, vy, vz, s0, s1, life, color) {
    const p = puffs.next();
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.life = p.max = life;
    col.set(color); p.r = col.r; p.g = col.g; p.b = col.b;
  }
  function ring(x, z, r, color) {
    const p = rings.next();
    p.x = x; p.y = 0.15; p.z = z; p.vx = p.vy = p.vz = 0; p.s0 = 0.5; p.s1 = r; p.life = p.max = 0.45;
    col.set(color); p.r = col.r; p.g = col.g; p.b = col.b;
  }

  const NS = 420, sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 3), sv = new Float32Array(NS * 3), sb = new Float32Array(NS * 3), sl = new Float32Array(NS);
  sp.fill(-99);
  let sCur = 0, sparksLive = false;
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  { const c = dot.getContext('2d'), g = c.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(0.4, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3).setUsage(THREE.DynamicDrawUsage));
  const sPts = new THREE.Points(sGeo, new THREE.PointsMaterial({ size: 0.34, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sPts.frustumCulled = false; sPts.visible = false;
  G.scene.add(sPts);

  function sparkAt(x, y, z, color, n, power = 5) {
    col.set(color);
    for (let i = 0; i < n; i++) {
      const k = sCur * 3, a = Math.random() * 6.283, v = rnd(0.3, 1) * power;
      sp[k] = x; sp[k + 1] = y; sp[k + 2] = z;
      sv[k] = Math.sin(a) * v; sv[k + 1] = rnd(0.2, 1.2) * power; sv[k + 2] = Math.cos(a) * v;
      sb[k] = col.r; sb[k + 1] = col.g; sb[k + 2] = col.b;
      sl[sCur] = rnd(0.35, 0.8);
      sCur = (sCur + 1) % NS;
    }
    sparksLive = true;
  }
  const sparks = (pos, color = 0xffc860, n = 8) => sparkAt(pos.x, pos.y, pos.z, color, n);

  /* --- targeting --- */
  const tgt = { type: null, ref: null, id: null, x: 0, y: 0, z: 0, d: 0, score: 9 };
  let scanRange = 0, scanHalf = 0, scanYaw = 0;
  function consider(type, ref, id, y, radius, bias) {
    const p = G.player.pos, dx = ref.pos.x - p.x, dz = ref.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d - radius > scanRange || d < 0.01) return;
    const ang = Math.max(0, Math.abs(wrap(Math.atan2(dx, dz) - scanYaw)) - Math.atan2(radius, d));
    if (ang > scanHalf) return;
    const score = ang + (d / scanRange) * 0.35 + bias;
    if (score >= tgt.score || G.world?.lineBlocked(p.x, p.z, ref.pos.x, ref.pos.z)) return;
    tgt.type = type; tgt.ref = ref; tgt.id = id; tgt.score = score; tgt.d = d;
    tgt.x = ref.pos.x; tgt.y = (ref.pos.y || 0) + y; tgt.z = ref.pos.z;
  }
  const considerRemote = (r, id) => { if (r?.pos && !(r.hp <= 0)) consider('r', r, id, 1, 0.5, 0); };
  function findTarget(range, half = 0.44) {
    tgt.type = null; tgt.score = 9;
    scanRange = range; scanHalf = half; scanYaw = G.aim.yaw;
    const hot = G.player.heat > 0.5, ps = G.people?.list, vs = G.vehicles?.list;
    if (ps) for (let i = 0; i < ps.length; i++) { const q = ps[i]; if (q && !q.dead) consider('p', q, null, 1, 0.45, q.kind === 'mod' ? -0.15 : hot ? 0.2 : 0); }
    if (vs) for (let i = 0; i < vs.length; i++) { const v = vs[i]; if (v && !v.dead && v !== G.player.car) consider('v', v, null, 0.8, v.radius || 2, v.driver === 'mod' ? -0.05 : 0.3); }
    G.remotes?.forEach(considerRemote);
    return tgt.type !== null;
  }
  function damage(type, ref, id, dmg) {
    if (type === 'p') G.people?.hit(ref, dmg, true);
    else if (type === 'v') G.vehicles?.hit(ref, dmg, true);
    else G.hitRemote?.(id, dmg * 0.5);
  }

  /* Hit everything in a cone from the player; returns the number of hits. */
  let cYaw = 0, cHalf = 0, cRange = 0, cDmg = 0, cHits = 0, cColor = 0;
  function coneOne(type, ref, id, radius) {
    const p = G.player.pos, dx = ref.pos.x - p.x, dz = ref.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d - radius > cRange) return;
    if (d > radius + 0.6 && Math.abs(wrap(Math.atan2(dx, dz) - cYaw)) - Math.atan2(radius, d) > cHalf) return;
    if (G.world?.lineBlocked(p.x, p.z, ref.pos.x, ref.pos.z)) return;
    const x = ref.pos.x, z = ref.pos.z;
    cHits++;
    damage(type, ref, id, cDmg);
    sparkAt(x, 1, z, cColor, 4);
  }
  const coneRemote = (r, id) => { if (r?.pos && !(r.hp <= 0)) coneOne('r', r, id, 0.5); };
  function cone(yaw, half, range, dmg, color) {
    cYaw = yaw; cHalf = half; cRange = range; cDmg = dmg; cHits = 0; cColor = color;
    const ps = G.people?.list, vs = G.vehicles?.list;
    if (ps) for (let i = ps.length - 1; i >= 0; i--) { const q = ps[i]; if (q && !q.dead) coneOne('p', q, null, 0.45); }
    if (vs) for (let i = vs.length - 1; i >= 0; i--) { const v = vs[i]; if (v && !v.dead && v !== G.player.car) coneOne('v', v, null, v.radius || 2); }
    G.remotes?.forEach(coneRemote);
    return cHits;
  }

  /* --- explosions --- */
  let depth = 0, bX = 0, bZ = 0, bR = 0, bDmg = 0;
  const fall = (x, z, extra) => { const d = Math.hypot(x - bX, z - bZ) - extra; return d > bR ? 0 : 1 - 0.65 * Math.max(0, d) / bR; };
  const blastRemote = (r, id) => { if (r?.pos && !(r.hp <= 0)) { const k = fall(r.pos.x, r.pos.z, 0.5); if (k) G.hitRemote?.(id, bDmg * k * 0.5); } };
  function blast(x, y, z, r, dmg, byPlayer) {
    if (depth > 3) return; // stops endless car chain reactions in one frame
    depth++;
    puff(x, y + 0.6, z, 0, 1, 0, r * 0.2, r * 0.62, 0.28, 0xffe9b0);
    for (let i = 0; i < 7; i++) puff(x + rnd(-1, 1), y + rnd(0.3, 1.4), z + rnd(-1, 1), rnd(-4, 4), rnd(2, 7), rnd(-4, 4), r * 0.1, r * rnd(0.22, 0.4), rnd(0.35, 0.7), i % 3 ? 0xff7a1c : 0xff2f8a);
    ring(x, z, r * 1.25, 0x5ff5ff);
    sparkAt(x, y + 0.5, z, 0xffc04a, 22, 9);
    const pl = G.player, pd = Math.hypot(pl.pos.x - x, pl.pos.z - z);
    audio.play('boom', 1.1 / (1 + pd / 28));
    G.shake = (G.shake || 0) + Math.max(0, 0.9 - pd / 45);
    G.people?.scare(x, z, r * 5);

    // Nested blasts overwrite the shared numbers, so they are set again before each use.
    const ps = G.people?.list, vs = G.vehicles?.list;
    const use = () => { bX = x; bZ = z; bR = r; bDmg = dmg; };
    if (ps) for (let i = ps.length - 1; i >= 0; i--) { const q = ps[i]; if (!q || q.dead) continue; use(); const k = fall(q.pos.x, q.pos.z, 0.45); if (k) G.people.hit(q, dmg * k, byPlayer); }
    if (vs) for (let i = vs.length - 1; i >= 0; i--) { const v = vs[i]; if (!v || v.dead) continue; use(); const k = fall(v.pos.x, v.pos.z, (v.radius || 2) * 0.7); if (k) G.vehicles.hit(v, dmg * k, byPlayer); }
    use();
    if (byPlayer) G.remotes?.forEach(blastRemote);
    if (!pl.dead && !pl.car) { const k = fall(pl.pos.x, pl.pos.z, 0.5); if (k) G.hurtPlayer?.(dmg * k * (byPlayer ? 0.35 : 0.7), 'exit code 137: exploded'); }
    depth--;
  }

  function throwBomb(x, y, z, vx, vy, vz, gen) {
    const b = bombs.next();
    b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz; b.gen = gen; b.life = 5;
    col.set(gen ? 0x35f0e0 : 0xff3fa4); b.r = col.r; b.g = col.g; b.b = col.b;
  }
  const GRAV = 18;

  /* --- firing --- */
  let cool = 0, noisy = 0, heatT = 0, flashT = 0;
  function gunNoise(r) {
    const p = G.player.pos;
    if (noisy <= 0) { noisy = 0.4; G.people?.scare(p.x, p.z, r); }
    if (heatT > 0) return;
    const ps = G.people?.list;
    if (ps) for (let i = 0; i < ps.length; i++) {
      const q = ps[i];
      if (q && !q.dead && Math.abs(q.pos.x - p.x) < 25 && Math.abs(q.pos.z - p.z) < 25) { heatT = 0.8; G.addHeat?.(0.06); return; }
    }
  }
  function shoot(range, dmg, color, spread, width) {
    const p = G.player, has = findTarget(range);
    const yaw = (has ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw) + (has ? 0 : rnd(-spread, spread));
    if (!p.car) p.h = yaw;
    const s = Math.sin(yaw), c = Math.cos(yaw), f = p.car ? 1.6 : 0.95, side = p.car ? 0 : 0.42;
    const mx = p.pos.x + s * f - c * side, my = p.pos.y + (p.car ? 1.35 : 1), mz = p.pos.z + c * f + s * side;
    if (flashT <= 0) { flashT = 0.05; puff(mx, my, mz, s * 3, 0, c * 3, 0.32, 0.08, 0.07, color); }
    let ex, ey, ez;
    if (has) {
      ex = tgt.x + rnd(-spread, spread) * 3; ey = tgt.y + rnd(-0.2, 0.2); ez = tgt.z + rnd(-spread, spread) * 3;
      damage(tgt.type, tgt.ref, tgt.id, dmg);
      audio.play('hit', 0.5);
    } else {
      let lo = 0, hi = range; // a longer line contains the shorter one, so bisect to the wall
      if (G.world?.lineBlocked(p.pos.x, p.pos.z, p.pos.x + s * hi, p.pos.z + c * hi)) {
        for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (G.world.lineBlocked(p.pos.x, p.pos.z, p.pos.x + s * m, p.pos.z + c * m)) hi = m; else lo = m; }
      } else lo = range;
      ex = p.pos.x + s * lo; ey = my; ez = p.pos.z + c * lo;
    }
    trace(mx, my, mz, ex, ey, ez, color, width);
    if (has || Math.hypot(ex - mx, ez - mz) < range - 3) sparkAt(ex, ey, ez, color, 5, 4);
  }

  function fire() {
    const p = G.player;
    if (p.dead || cool > 0) return;
    const w = weapons[p.weapon] || weapons[0];
    if (w.ammo < 1) {
      cool = 0.4; audio.play('empty');
      G.toast?.(w.name + ': out of memory');
      p.weapon = 1;
      return;
    }
    if (p.car && (p.weapon === 0 || p.weapon === 4)) { cool = 0.6; audio.play('empty', 0.6); return; }
    w.ammo--;
    if (p.weapon === 0) {
      cool = 0.42;
      const yaw = findTarget(4, 0.9) ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw;
      p.h = yaw;
      audio.play('swing');
      if (cone(yaw, 1, 2.6, 45, 0xff3fa4)) { audio.play('hit', 1.3); G.shake = (G.shake || 0) + 0.18; }
    } else if (p.weapon === 1) {
      cool = 0.27;
      shoot(55, 24, 0x35f0e0, 0.015, 0.07); audio.play('shot'); gunNoise(24);
    } else if (p.weapon === 2) {
      cool = 0.075;
      shoot(45, 9, 0xffb52e, 0.05, 0.05); audio.play('spam'); gunNoise(28);
      G.shake = (G.shake || 0) + 0.02;
    } else if (p.weapon === 3) {
      cool = 0.85;
      const has = findTarget(38), yaw = has ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw;
      const d = has ? tgt.d : 18, T = 0.5 + d / 42;
      if (!p.car) p.h = yaw;
      const y0 = p.pos.y + 1.5;
      throwBomb(p.pos.x, y0, p.pos.z, Math.sin(yaw) * d / T, (0.3 - y0) / T + 0.5 * GRAV * T, Math.cos(yaw) * d / T, 0);
      audio.play('throw'); gunNoise(15);
    } else {
      cool = 0.07;
      const yaw = findTarget(9, 0.5) ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw;
      p.h = yaw;
      const s = Math.sin(yaw), c = Math.cos(yaw), x = p.pos.x + s - c * 0.42, y = p.pos.y + 0.95, z = p.pos.z + c + s * 0.42;
      for (let i = 0; i < 3; i++) {
        const a = yaw + rnd(-0.28, 0.28), v = rnd(13, 19);
        puff(x, y, z, Math.sin(a) * v, rnd(-0.5, 2), Math.cos(a) * v, 0.14, rnd(0.6, 1.1), rnd(0.3, 0.46), i ? 0xff6a1f : 0xffc23a);
      }
      cone(yaw, 0.36, 7.5, 5, 0xff8a2a);
      audio.play('flame'); gunNoise(18);
    }
  }

  function enemyShot(from, to, dmg) {
    const p = G.player, pd = Math.hypot(from.x - p.pos.x, from.z - p.pos.z);
    audio.play('shot', 0.8 / (1 + pd / 18));
    const aimed = Math.hypot(to.x - p.pos.x, to.z - p.pos.z) < 1.2 && !p.dead; // people.js already rolled hit or miss
    const hit = aimed && !G.world?.lineBlocked(from.x, from.z, p.pos.x, p.pos.z);
    const m = hit ? 0.15 : 1.5, y = to.y < 0.6 ? to.y + 1 : to.y;
    const ex = to.x + rnd(-m, m), ey = Math.max(0.1, y + rnd(-m, m) * 0.4), ez = to.z + rnd(-m, m);
    trace(from.x, from.y < 0.6 ? from.y + 1.1 : from.y, from.z, ex, ey, ez, 0xb678ff, 0.06);
    sparkAt(ex, ey, ez, 0xb678ff, 4, 3);
    if (!hit) return;
    audio.play('hit', 0.8);
    if (p.car) G.vehicles?.hit(p.car, dmg, false);
    else { G.hurtPlayer?.(dmg, 'banned by a moderator'); G.shake = (G.shake || 0) + 0.12; }
  }
  const tracer = (a, b, color = 0x35f0e0) => trace(a.x, a.y, a.z, b.x, b.y, b.z, color, 0.06);

  /* --- crates --- */
  const crateTex = (bg, fg, sym) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(5, 5, 54, 54);
    x.fillStyle = fg; x.font = 'bold 44px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sym, 32, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const PER = 14, crateGeo = new THREE.BoxGeometry(0.85, 0.85, 0.85);
  const kinds = [['#0c4a3a', '#7dffc4', '+'], ['#5a3c06', '#ffd45e', '$'], ['#4a1048', '#ff8ae0', '!']].map(k => {
    const mesh = new THREE.InstancedMesh(crateGeo, new THREE.MeshBasicMaterial({ map: crateTex(k[0], k[1], k[2]) }), PER);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
    G.scene.add(mesh);
    return { mesh, color: k[1], items: Array.from({ length: PER }, () => ({ x: 0, z: 0, wait: 0 })) };
  });
  let placed = false;
  function place(c) {
    const s = G.world.sidewalkPoint?.();
    if (s) { c.x = s.x; c.z = s.z; }
    else { const h = (G.world.half || 300) * 0.8; for (let i = 0; i < 12; i++) { c.x = rnd(-h, h); c.z = rnd(-h, h); if (!G.world.blocked(c.x, c.z, 1)) break; } }
    c.wait = 0;
  }
  function take(kind) {
    const p = G.player;
    if (kind === 0) {
      if (p.hp >= 100) return false;
      p.hp = Math.min(100, p.hp + 40); G.toast?.('Hotfix applied. +40 health');
    } else if (kind === 1) {
      const n = 25 * ((rnd(2, 9)) | 0); G.addCash?.(n); G.toast?.('Found $' + n + ' in /dev/null');
    } else {
      weapons[2].ammo = Math.min(weapons[2].max, weapons[2].ammo + 90);
      weapons[3].ammo = Math.min(weapons[3].max, weapons[3].ammo + 3);
      weapons[4].ammo = Math.min(weapons[4].max, weapons[4].ammo + 80);
      G.toast?.('Ammo installed. 0 vulnerabilities found');
    }
    audio.play('pickup');
    return true;
  }
  function updateCrates(dt) {
    if (!G.world) return;
    if (!placed) { placed = true; for (const k of kinds) k.items.forEach(place); }
    const p = G.player, reach = p.car ? 3.2 : 1.7, t = G.time || 0;
    for (let k = 0; k < 3; k++) {
      const K = kinds[k];
      let n = 0;
      for (let i = 0; i < PER; i++) {
        const c = K.items[i];
        if (c.wait > 0) { c.wait -= dt; if (c.wait <= 0) place(c); continue; }
        const dx = c.x - p.pos.x, dz = c.z - p.pos.z;
        if (!p.dead && dx * dx + dz * dz < reach * reach && take(k)) { c.wait = 45; sparkAt(c.x, 1, c.z, K.color, 14); continue; }
        dummy.position.set(c.x, 0.95 + Math.sin(t * 2.4 + i) * 0.16, c.z);
        dummy.rotation.set(0, t * 1.3 + i, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        K.mesh.setMatrixAt(n++, dummy.matrix);
      }
      K.mesh.count = n; K.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* --- per-frame --- */
  function commit(P, n) {
    P.mesh.count = n;
    if (n) { P.mesh.instanceMatrix.needsUpdate = true; P.mesh.instanceColor.needsUpdate = true; }
  }
  function growing(P, dt, flat) {
    let n = 0;
    for (let i = 0; i < P.items.length; i++) {
      const q = P.items[i];
      if (q.life <= 0) continue;
      q.life -= dt;
      if (q.life <= 0) continue;
      const k = q.life / q.max, s = q.s0 + (q.s1 - q.s0) * (1 - k * k);
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(0, flat ? 0 : i + q.life * 3, 0);
      dummy.scale.set(s, flat ? 1 : s, s); dummy.updateMatrix();
      P.mesh.setMatrixAt(n, dummy.matrix); P.mesh.setColorAt(n++, col.setRGB(q.r * k, q.g * k, q.b * k));
    }
    commit(P, n);
  }

  function update(dt) {
    cool -= dt; noisy -= dt; heatT -= dt; flashT -= dt;

    const t = G.time || 0;

    // tracers: the tail catches up with the head
    let n = 0;
    for (let i = 0; i < tracers.items.length; i++) {
      const q = tracers.items[i];
      if (q.life <= 0) continue;
      q.life -= dt;
      const k = Math.max(0, q.life / q.max), e = 1 - k;
      const x = q.x + (q.x2 - q.x) * e, y = q.y + (q.y2 - q.y) * e, z = q.z + (q.z2 - q.z) * e;
      const len = Math.hypot(q.x2 - x, q.y2 - y, q.z2 - z);
      if (k <= 0 || len < 0.05) continue;
      dummy.position.set((x + q.x2) / 2, (y + q.y2) / 2, (z + q.z2) / 2);
      dummy.lookAt(q.x2, q.y2, q.z2);
      dummy.scale.set(q.s0, q.s0, len); dummy.updateMatrix();
      tracers.mesh.setMatrixAt(n, dummy.matrix); tracers.mesh.setColorAt(n++, col.setRGB(q.r, q.g, q.b));
    }
    commit(tracers, n);

    // fork bombs
    n = 0;
    for (let i = 0; i < bombs.items.length; i++) {
      const b = bombs.items[i];
      if (b.life <= 0) continue;
      b.life -= dt; b.vy -= GRAV * dt;
      const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt, wall = G.world?.blocked(nx, nz, 0.2);
      b.y += b.vy * dt;
      if (!wall) { b.x = nx; b.z = nz; }
      if (wall || b.y <= 0.2 || b.life <= 0) {
        b.life = 0;
        const { x, z, gen } = b, y = Math.max(0.2, b.y);
        if (gen === 0) for (let j = 0, a = Math.random() * 6.28; j < 3; j++, a += 2.094) throwBomb(x, y + 0.3, z, Math.sin(a) * 5, 7.5, Math.cos(a) * 5, 1);
        blast(x, y, z, gen ? 5 : 5.5, gen ? 55 : 65, true);
        continue;
      }
      dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(t * 9, t * 7, 0);
      dummy.scale.setScalar(b.gen ? 0.8 : 1.25); dummy.updateMatrix();
      bombs.mesh.setMatrixAt(n, dummy.matrix); bombs.mesh.setColorAt(n++, col.setRGB(b.r, b.g, b.b));
    }
    commit(bombs, n);

    growing(puffs, dt, false);
    growing(rings, dt, true);

    // sparks
    if (sparksLive) {
      sparksLive = false;
      for (let i = 0; i < NS; i++) {
        if (sl[i] <= 0) continue;
        const k = i * 3;
        sl[i] -= dt;
        if (sl[i] <= 0) { sp[k + 1] = -99; sc[k] = sc[k + 1] = sc[k + 2] = 0; continue; }
        sparksLive = true;
        sv[k + 1] -= 16 * dt;
        sp[k] += sv[k] * dt; sp[k + 1] += sv[k + 1] * dt; sp[k + 2] += sv[k + 2] * dt;
        if (sp[k + 1] < 0.05) { sp[k + 1] = 0.05; sv[k + 1] *= -0.4; sv[k] *= 0.6; sv[k + 2] *= 0.6; }
        const f = Math.min(1, sl[i] * 2.5);
        sc[k] = sb[k] * f; sc[k + 1] = sb[k + 1] * f; sc[k + 2] = sb[k + 2] * f;
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.attributes.color.needsUpdate = true;
      sPts.visible = sparksLive;
    }

    updateCrates(dt);
  }

  return { weapons, fire, blast, sparks, enemyShot, tracer, update };
}
