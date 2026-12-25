// SLOP CITY - weapons, effects, supply cases and all synthesised audio.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ------------------------------------------------------------------ audio */
// Browsers reject or throw here when there is no audio device or no user gesture. The game then stays silent.
function quiet(fn) { try { fn()?.catch?.(() => {}); } catch { /* silent */ } }

function createAudio(G) {
  let ctx = null, failed = false, master, wet, music, musicBus, echo, noiseBuf, amb = null, eng = null;
  let out = null, at = 0; // target and travel delay of the sound being started
  const last = {};

  function tone(type, f0, f1, dur, vol, when = 0, dest = out, attack = 0.003) {
    const t = ctx.currentTime + when + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(16, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, type, f0, f1, when = 0, dest = out, q = 0.8) {
    const t = ctx.currentTime + when + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.9); s.stop(t + dur + 0.02);
  }

  // A gunshot is a crack, a chest thump, the action cycling and a long rolling tail.
  const gun = (v, low, tail) => {
    noise(0.014, 0.9 * v, 'highpass', rnd(2600, 3200), 1800);
    noise(0.1, 0.75 * v, 'lowpass', rnd(2300, 2900), 260);
    tone('sine', low * rnd(0.95, 1.05), 44, 0.11, 0.7 * v);
    noise(0.016, 0.12 * v, 'bandpass', 3800, 3000, 0.045, out, 3);
    noise(tail, 0.15 * v, 'lowpass', 950, 110, 0.03);
  };
  const S = {
    shot: v => gun(v, 175, 0.6),
    eshot: v => gun(v, 160, 0.7),
    spam: v => gun(v * 0.7, 205, 0.24),
    brass: v => [0, rnd(0.12, 0.17), rnd(0.22, 0.27)].forEach((w, i) => tone('sine', rnd(4300, 5600), 4200, 0.05, 0.09 * v / (i + 1), w)),
    swing: v => noise(0.24, 0.35 * v, 'bandpass', 260, 1100, 0, out, 1.4),
    flame: v => { noise(0.3, 0.4 * v, 'lowpass', 750, 260); noise(0.2, 0.08 * v, 'bandpass', 2600, 1300); },
    empty: v => { noise(0.012, 0.35 * v, 'bandpass', 3200, 2600, 0, out, 4); noise(0.014, 0.2 * v, 'bandpass', 1900, 1500, 0.05, out, 4); },
    throw: v => { noise(0.02, 0.25 * v, 'bandpass', 4200, 3600, 0, out, 5); noise(0.2, 0.22 * v, 'bandpass', 420, 900, 0.06); },
    boom: v => {
      noise(0.03, 1.1 * v, 'highpass', 1500, 700);
      noise(0.7, 1.1 * v, 'lowpass', 2400, 70);
      noise(2.4, 0.45 * v, 'lowpass', 420, 45, 0.08);
      tone('sine', 92, 23, 1.2, 1.1 * v);
      for (let i = 0; i < 9; i++) noise(rnd(0.02, 0.05), rnd(0.04, 0.12) * v, 'bandpass', rnd(1200, 4200), 900, rnd(0.35, 1.6), out, 3); // debris landing
    },
    hit: v => { tone('sine', 150, 52, 0.11, 0.5 * v); noise(0.07, 0.35 * v, 'lowpass', 1500, 280); },
    metal: v => { noise(0.03, 0.4 * v, 'bandpass', 3300, 2200, 0, out, 2); [1, 1.47, 2.09].forEach((k, i) => tone('sine', rnd(780, 1050) * k, 720 * k, 0.16 - i * 0.03, 0.1 * v)); },
    chip: v => { noise(0.05, 0.35 * v, 'bandpass', rnd(1600, 2500), 700, 0, out, 1.2); if (Math.random() < 0.18) tone('sine', rnd(2600, 3300), 900, 0.32, 0.045 * v, 0.02); },
    thud: v => noise(0.08, 0.35 * v, 'lowpass', 900, 160),
    horn: v => [408, 512].forEach(f => { tone('sawtooth', f, f, 0.44, 0.09 * v, 0, out, 0.02); tone('square', f / 2, f / 2, 0.44, 0.03 * v, 0, out, 0.02); }),
    multi: v => { tone('sine', 82, 41, 0.5, 0.7 * v); [0, 0.09, 0.18].forEach((w, i) => { const f = 392 * v * [1, 1.26, 1.5][i] * 1.6; tone('sawtooth', f, f, 0.3, 0.07 * v, w); tone('square', f / 2, f / 2, 0.3, 0.03 * v, w); }); }, // louder means higher too
    bark: v => [0, rnd(0.2, 0.28)].forEach(w => { tone('sawtooth', rnd(420, 520), 170, 0.11, 0.3 * v, w); noise(0.1, 0.5 * v, 'bandpass', 1100, 480, w, out, 1.6); }),
    pickup: v => { [0, 0.07].forEach(w => noise(0.018, 0.4 * v, 'bandpass', 2700, 1900, w, out, 4)); noise(0.12, 0.2 * v, 'lowpass', 800, 200, 0.1); tone('sine', 587, 587, 0.5, 0.07 * v, 0.14); tone('sine', 880, 880, 0.6, 0.05 * v, 0.22); },
    door: v => { noise(0.02, 0.3 * v, 'bandpass', 2400, 1500, 0, out, 3); noise(0.13, 0.6 * v, 'lowpass', 620, 90, 0.03); tone('sine', 88, 48, 0.13, 0.5 * v, 0.03); },
    siren: v => { tone('triangle', 610, 1180, 0.76, 0.15 * v, 0, out, 0.08); tone('triangle', 1180, 610, 0.78, 0.15 * v, 0.72, out, 0.08); },
    splat: v => { tone('sine', 105, 40, 0.18, 0.6 * v); noise(0.2, 0.35 * v, 'lowpass', 700, 150); noise(0.16, 0.1 * v, 'bandpass', 2400, 1300, 0.03); },
    step: v => { tone('sine', 95, 55, 0.05, 0.22 * v); for (let i = 0; i < 4; i++) noise(0.035, rnd(0.2, 0.42) * v, 'bandpass', rnd(1500, 3400), 1200, i * rnd(0.014, 0.022), out, 1.1); },
    ban: v => { tone('sine', 74, 33, 1.5, 0.6 * v); [98, 103.8, 146.8].forEach(f => tone('sawtooth', f, f * 0.985, 1.7, 0.06 * v, 0, out, 0.12)); noise(1.3, 0.2 * v, 'lowpass', 500, 60); },
  };
  const gap = { bark: 0.25, siren: 1.2, horn: 0.2, boom: 0.06, flame: 0.12, ban: 1, step: 0.1, brass: 0.05, chip: 0.05, metal: 0.05 };
  const ROOM = { shot: 0.5, eshot: 0.6, spam: 0.3, boom: 0.6, horn: 0.3, siren: 0.45 }; // how much the streets answer

  function start(name, vol, dist) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), send = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = Math.max(320, 19000 * Math.exp(-dist / 38)); // air eats the highs
    send.gain.value = (ROOM[name] || 0.08) + Math.min(0.5, dist / 130);
    g.connect(lp); lp.connect(master); lp.connect(send); send.connect(wet);
    out = g; at = Math.min(0.8, dist / 343);
    try { S[name](vol); } finally { at = 0; out = master; }
  }
  function play(name, vol = 1, dist = 0) {
    if (!ctx || ctx.state !== 'running' || !S[name]) return;
    vol = Math.min(1.5, vol / (1 + dist / 22));
    const t = ctx.currentTime;
    if (!(vol >= 0.02) || t - (last[name] ?? -9) < (gap[name] || 0.035)) return;
    last[name] = t;
    quiet(() => { start(name, vol, dist); });
  }

  /* Original score: a slow minor drone with a few lonely notes. Heat adds a pulse, a heartbeat, then tension. */
  const beat = 60 / 76 / 4, WALK = { 0: [-4, 3, 5], [-4]: [-2, 3, -5], 3: [-2, 5, -4], 5: [-5, -4, 0], [-2]: [0, -4, -5], [-5]: [0, -4] };
  const hz = n => 110 * Math.pow(2, n / 12);
  let step = 0, nextT = 0, root = 0, mood = 0, third = 3;
  function playStep(w) {
    const s = step % 16, bar = (step / 16) | 0;
    if (s === 0 && bar % 2 === 0) {
      if (bar) { const o = WALK[root]; root = bar % 8 ? o[(Math.random() * o.length) | 0] : 0; }
      third = root === 0 || root === 5 || root === -5 ? 3 : 4;
      const len = beat * 35;
      for (const n of [0, third, 7]) {
        tone('sawtooth', hz(root + n) * 1.003, hz(root + n) * 1.003, len, 0.06, w, music, beat * 9);
        tone('sawtooth', hz(root + n) * 0.997, hz(root + n) * 0.997, len, 0.06, w, music, beat * 9);
      }
      tone('sine', hz(root - 12), hz(root - 12), len, 0.3, w, music, beat * 4);
      if (mood > 3.6) tone('sawtooth', hz(root + 13), hz(root + 13), len, 0.035, w, music, beat * 14);
    }
    if (s % 4 === 0 && Math.random() < 0.15) {
      const f = hz(root + 24 + [0, third, 7, 12][(Math.random() * 4) | 0]);
      tone('sine', f, f, 2.4, 0.16, w, echo); tone('sine', f * 2, f * 2, 0.9, 0.035, w, echo);
    }
    if (mood > 0.8 && s % 2 === 0) tone('sawtooth', hz(root - 12), hz(root - 12), beat * 1.5, (s % 6 ? 0.1 : 0.2) + mood * 0.02, w, music, 0.008);
    if (mood > 1.8 && (s === 0 || s === 3 || (mood > 3.6 && s === 8))) tone('sine', 84, 36, 0.24, 0.6, w, musicBus);
    if (mood > 2.8 && s % 4 === 2) noise(0.05, 0.1, 'highpass', 6000, 4800, w, musicBus);
    step++;
  }

  let farIn = 9;
  function pump() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    mood += ((G.running ? G.player.heat || 0 : 0) - mood) * 0.05;
    music.frequency.setTargetAtTime(520 + mood * 300, now, 0.6);
    musicBus.gain.setTargetAtTime((0.15 + mood * 0.025) * (G.radioOn ? 0.1 : 1), now, 0.6);
    if (nextT < now) nextT = now + 0.05;
    while (nextT < now + 0.6) { playStep(nextT - now); nextT += beat; }
    if (Math.random() < 0.1) { // gusts
      amb.wind.g.gain.setTargetAtTime(rnd(0.02, 0.085), now, 1.8);
      amb.wind.f.frequency.setTargetAtTime(rnd(250, 620), now, 2.2);
    }
    farIn -= 0.2;
    if (farIn < 0) { farIn = rnd(12, 34); if (G.running) play(Math.random() < 0.7 ? 'horn' : 'siren', 1.1, rnd(150, 240)); }
  }

  function loop(type, freq, q, vol) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master); s.start(0, Math.random() * 1.9);
    return { f, g };
  }
  // Reverb of a street canyon: a few slaps from the facades, then a dark tail.
  function street() {
    const sr = ctx.sampleRate, n = (sr * 1.9) | 0, b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), slaps = [0.061, 0.118, 0.197, 0.33].map(t => t * rnd(0.9, 1.1));
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let a = Math.exp(-t * 3.3) * Math.min(1, t * 40);
        for (const s of slaps) if (t > s && t < s + 0.03) a += 1.6 * Math.exp(-(t - s) * 130 - s * 3);
        y += (Math.random() * 2 - 1 - y) * (0.5 * Math.exp(-t * 2.2) + 0.05);
        d[i] = y * a;
      }
    }
    return b;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { failed = true; return; }
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper();
    clip.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.6) / Math.tanh(1.6)); // soft clip, no digital crackle
    master = out = ctx.createGain(); master.gain.value = 0.6;
    master.connect(clip); clip.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const verb = ctx.createConvolver(); verb.buffer = street();
    wet = ctx.createGain(); wet.connect(verb); verb.connect(master);

    musicBus = ctx.createGain(); musicBus.gain.value = 0.15; musicBus.connect(master);
    music = ctx.createBiquadFilter(); music.type = 'lowpass'; music.frequency.value = 520; music.connect(musicBus);
    echo = ctx.createGain();
    const dl = ctx.createDelay(2), fb = ctx.createGain();
    dl.delayTime.value = beat * 6; fb.gain.value = 0.42;
    echo.connect(musicBus); echo.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(musicBus);

    amb = { city: loop('lowpass', 115, 0.5, 0.2), hiss: loop('bandpass', 1500, 0.4, 0.006), wind: loop('bandpass', 380, 0.8, 0.04) };

    const osc = [['sawtooth', 0.5], ['sawtooth', 0.6], ['square', 0.35]].map(([type, vol]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = 40; g.gain.value = vol; o.connect(g); o.start();
      return { o, g };
    });
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 1.5; g.gain.value = 0;
    osc.forEach(v => v.g.connect(f)); f.connect(g); g.connect(master);
    eng = { osc, f, g, road: loop('bandpass', 620, 0.6, 0), air: loop('bandpass', 420, 0.5, 0), sq1: loop('bandpass', 980, 11, 0), sq2: loop('bandpass', 1610, 13, 0) };

    setInterval(() => quiet(pump), 200);
    document.addEventListener('visibilitychange', () => quiet(() => (document.hidden ? ctx.suspend() : ctx.resume())));
  }

  let rev = null, wait = 0, silent = true, voice = null, voiceNo = 0;
  const voices = {};
  return {
    resume() {
      if (!ctx && !failed) { try { init(); } catch { failed = true; ctx = null; } }
      if (ctx && ctx.state !== 'running') quiet(() => ctx.resume());
    },
    play,
    get ctx() { return ctx; }, get out() { return master || null; }, // for the car radio
    // Announcer: one recorded file per title, say_<title>.mp3. A new line cuts off the old one.
    say(title) {
      if (!ctx || ctx.state !== 'running') return;
      const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      voices[id] ??= fetch('./say_' + id + '.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
      const mine = ++voiceNo;
      voices[id].then(b => {
        if (mine !== voiceNo) return;
        try { voice?.stop(); } catch { /* already over */ }
        voice = ctx.createBufferSource(); voice.buffer = b; voice.connect(master); voice.start();
      }).catch(() => { delete voices[id]; });
    },
    // Several modules may call this in one frame. The last value wins and frame() applies it.
    engine(r) { rev = r == null ? null : clamp(Math.abs(r) || 0, 0, 1); },
    frame(dt, speed, slip) {
      if (!eng || ctx?.state !== 'running' || (wait -= dt) > 0) return;
      wait = 0.05;
      if (rev === null && silent) return;
      silent = rev === null;
      quiet(() => {
        const t = ctx.currentTime, r = rev || 0, k = Math.min(1.2, speed / 34), set = (p, v, c = 0.07) => { p.setTargetAtTime(v, t, c); };
        const f0 = 30 + r * 92 + rnd(-0.5, 0.5);
        set(eng.osc[0].o.frequency, f0 * 2); set(eng.osc[1].o.frequency, f0 * 1.005); set(eng.osc[2].o.frequency, f0 * 0.5);
        set(eng.f.frequency, 230 + r * 1250);
        set(eng.g.gain, silent ? 0 : 0.085 + r * 0.075, 0.1);
        set(eng.road.g.gain, silent ? 0 : k * 0.14); set(eng.road.f.frequency, 420 + k * 600);
        set(eng.air.g.gain, silent ? 0 : k * k * 0.12); set(eng.air.f.frequency, 350 + k * 550);
        const q = silent || speed < 4 ? 0 : clamp((slip - 3) / 7, 0, 1);
        set(eng.sq1.g.gain, q * 0.55, 0.05); set(eng.sq2.g.gain, q * 0.3, 0.05);
        set(eng.sq1.f.frequency, 900 + q * 160 + rnd(-30, 30));
      });
    },
  };
}

/* ---------------------------------------------------------------- sprites */
// 4 x 2 atlas made of noise: 0-2 smoke, 3-4 fire, 5 muzzle star, 6 glow, 7 pressure ring. Red = density, green = inner detail.
function makeAtlas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(512, 256), d = img.data;
  const lat = Float32Array.from({ length: 4096 }, Math.random);
  const vn = (px, py) => {
    const i = Math.floor(px), j = Math.floor(py), u = px - i, v = py - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const r0 = (j & 63) << 6, r1 = ((j + 1) & 63) << 6, i0 = i & 63, i1 = (i + 1) & 63;
    const top = lat[r0 | i0] + (lat[r0 | i1] - lat[r0 | i0]) * a, low = lat[r1 | i0] + (lat[r1 | i1] - lat[r1 | i0]) * a;
    return top + (low - top) * b;
  };
  const fbm = (px, py) => vn(px, py) * 0.5 + vn(px * 2 + 17, py * 2 + 5) * 0.27 + vn(px * 4 + 31, py * 4 + 11) * 0.15 + vn(px * 8 + 3, py * 8 + 41) * 0.08;
  for (let f = 0; f < 8; f++) for (let py = 0; py < 128; py++) for (let px = 0; px < 128; px++) {
    const u = (px + 0.5) / 64 - 1, v = (py + 0.5) / 64 - 1, r = Math.hypot(u, v), edge = 1 - THREE.MathUtils.smoothstep(r, 0.62, 0.96);
    let m, g = 1;
    if (f < 3) {
      m = clamp(1.15 - r * 1.1 + (fbm(u * 2.6 + f * 13 + 20, v * 2.6 + 20) - 0.5) * 2, 0, 1) * edge;
      g = fbm(u * 4 + f * 9 + 40, v * 4 + 7);
    } else if (f < 5) {
      const n = fbm(u * 2.4 + f * 11 + 20, v * 2.4 + 33), ridge = 1 - Math.abs(2 * n - 1) * 1.6;
      m = clamp((1.3 - r * 1.2) * (0.3 + ridge), 0, 1) * edge;
      g = clamp(ridge, 0, 1) ** 2;
    } else if (f === 5) {
      const ray = Math.abs(Math.cos(Math.atan2(v, u) * 2.5 + 0.6)) ** 7;
      m = clamp(Math.exp(-r * 8) * 1.5 + Math.exp(-r * 3) * ray * (0.35 + fbm(u * 5 + 9, v * 5 + 9)), 0, 1) * edge;
    } else if (f === 6) m = Math.exp(-r * r * 7) * edge;
    else m = Math.exp(-(((r - 0.78) / 0.05) ** 2)) * (1 - THREE.MathUtils.smoothstep(r, 0.84, 0.98));
    const o = (((f >> 2) * 128 + py) * 512 + (f & 3) * 128 + px) * 4;
    d[o] = m * 255; d[o + 1] = g * 255; d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

// Smoke, fire, flashes and small lights share one draw call: premultiplied alpha lets each sprite choose between covering and adding.
const SPRITE_VERT = `
attribute vec4 iA, iB, iC; // xyz size | rotation frame alpha add | rgb erode
uniform vec4 uGlow; uniform vec3 uGlowCol;
varying vec2 vUv; varying vec4 vCol; varying vec4 vI; varying float vFogD;
void main() {
  float c = cos(iB.x), s = sin(iB.x);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  vec4 mv = viewMatrix * vec4(iA.xyz, 1.0);
  mv.xy += q * iA.w;
  gl_Position = projectionMatrix * mv;
  float col = mod(iB.y, 4.0), row = floor(iB.y / 4.0 + 0.01);
  vUv = (uv + vec2(col, 1.0 - row)) / vec2(4.0, 2.0);
  vec3 gd = iA.xyz - uGlow.xyz;
  vCol = vec4(iC.rgb + (1.0 - iB.w) * uGlowCol * uGlow.w / (1.0 + dot(gd, gd) * 0.5), iB.z * smoothstep(0.2, 1.0, -mv.z));
  float wy = iA.y + (viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y) * iA.w;
  vI = vec4(iB.w, iC.w, q.y + 0.5, wy / (0.22 * iA.w + 0.01));
  vFogD = -mv.z;
}`;
const SPRITE_FRAG = `
uniform sampler2D map; uniform vec3 fogColor; uniform float fogNear, fogFar;
varying vec2 vUv; varying vec4 vCol; varying vec4 vI; varying float vFogD;
void main() {
  vec2 t = texture2D(map, vUv).rg;
  bool plain = vI.y < 0.0;
  float a = plain ? t.r : smoothstep(vI.y, vI.y + 0.42, t.r) * smoothstep(0.0, 1.0, vI.w); // thin parts dissolve first, no hard line on the ground
  a *= vCol.a;
  if (a < 0.004) discard;
  vec3 c = vCol.rgb;
  if (!plain) c *= mix((0.45 + 0.75 * vI.z) * (0.55 + 0.9 * t.g), 0.15 + 1.7 * t.g, vI.x);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // three hands over fogColor in output space, so fog comes after the conversion like in its own shaders
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 - vI.x), smoothstep(fogNear, fogFar, vFogD));
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vI.x));
}`;

/* ----------------------------------------------------------------- combat */
export function createCombat(G) {
  const audio = G.audio = createAudio(G);
  const col = new THREE.Color(), dummy = new THREE.Object3D();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
  const rich = () => (G.quality === 0 ? 0.45 : G.quality === 1 ? 0.75 : 1); // particle count factor
  const far = (x, z) => Math.hypot(x - G.player.pos.x, z - G.player.pos.z);

  const weapons = [
    { name: 'BAN HAMMER', icon: '🔨', ammo: Infinity, max: Infinity, desc: 'Melee swing. 4 m reach.' },
    { name: 'PACKET PISTOL', icon: '🔫', ammo: Infinity, max: Infinity, desc: 'Single shots, fast and accurate.' },
    { name: 'SPAM CANNON', icon: '📨', ammo: 600, max: 600, desc: 'Automatic. 600 packets, gone in seconds.' },
    { name: 'FORK BOMB', icon: '💣', ammo: 20, max: 20, desc: 'Lobbed, explodes on landing.' },
    { name: 'FIREWALL', icon: '🔥', ammo: 400, max: 400, desc: 'Short range flames. Not in a car.' },
    { name: 'GALAXY BRICK 7', icon: '📱', ammo: 7, max: 7, desc: 'Thrown phone. Charges, then blows.' },
    { name: 'COAL MORTAR', icon: '🧨', ammo: 12, max: 12, desc: 'Lobbed coal. Larger blast, slower reload.' },
    { name: 'CANDY CANE RIFLE', icon: '🦯', ammo: 24, max: 24, desc: 'Slow, heavy round. Hits hard.' },
    { name: 'SEGFAULT SHOTGUN', icon: '💥', ammo: 40, max: 40, desc: '6 pellets, best up close.' },
    { name: 'LATENCY RIFLE', icon: '🎯', ammo: 20, max: 20, desc: 'Damage 90, zooms in. Slow reload.' },
    { name: 'FORCE PUSH LAUNCHER', icon: '🚀', ammo: 8, max: 8, desc: 'Flies straight, big explosion.' },
  ];

  /* --- light: one lamp for every flash, the strongest wins. It is never removed, a new light count would recompile all shaders --- */
  const light = new THREE.PointLight(0xffa050, 0, 45, 2);
  light.position.set(0, -50, 0);
  G.scene.add(light);
  let lightFade = 10;
  function flash(x, y, z, color, power, fade) {
    if (power < light.intensity) return;
    light.position.set(x, y, z); light.color.set(color); light.intensity = power; lightFade = fade;
  }

  /* --- sprites --- */
  const NP = 340, NMAX = NP + 80;
  const quad = new THREE.PlaneGeometry(1, 1), sGeo = new THREE.InstancedBufferGeometry();
  sGeo.setIndex(quad.index); sGeo.setAttribute('position', quad.attributes.position); sGeo.setAttribute('uv', quad.attributes.uv);
  const [iA, iB, iC] = ['iA', 'iB', 'iC'].map(n => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(NMAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    sGeo.setAttribute(n, a);
    return a;
  });
  const uGlow = new THREE.Vector4(0, -50, 0, 0);
  const sMesh = new THREE.Mesh(sGeo, new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: makeAtlas() }, uGlow: { value: uGlow }, uGlowCol: { value: light.color } },
    vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG, fog: true, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  sMesh.frustumCulled = false; sMesh.renderOrder = 3; sMesh.visible = false;
  G.scene.add(sMesh);

  const SMOKE = 0, FIRE = 3, STAR = 5, GLOW = 6, RING = 7;
  const parts = Array.from({ length: NP }, () => ({ life: 0, max: 1, frame: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, a: 1, r: 1, g: 1, b: 1, drag: 0, lift: 0, rot: 0, spin: 0, fresh: false }));
  let pCur = 0;
  function spr(frame, x, y, z, vx, vy, vz, s0, s1, life, a, r, g, b, drag = 0, lift = 0) {
    const p = parts[pCur]; pCur = (pCur + 1) % NP;
    p.frame = frame === SMOKE ? (Math.random() * 3) | 0 : frame === FIRE ? 3 + ((Math.random() * 2) | 0) : frame;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.life = p.max = life; p.a = a;
    p.r = r; p.g = g; p.b = b; p.drag = drag; p.lift = lift;
    p.rot = Math.random() * 6.283; p.spin = frame < STAR ? rnd(-0.7, 0.7) : 0; p.fresh = true;
  }
  let sN = 0;
  function put(x, y, z, size, rot, frame, alpha, add, r, g, b, erode) {
    if (sN >= NMAX) return;
    const o = sN++ * 4, A = iA.array, B = iB.array, C = iC.array;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = size;
    B[o] = rot; B[o + 1] = frame; B[o + 2] = alpha; B[o + 3] = add;
    C[o] = r; C[o + 1] = g; C[o + 2] = b; C[o + 3] = erode;
  }
  function drawParts(dt) {
    for (const p of parts) { // smoke first, so light always lies on top of it
      if (p.life <= 0) continue;
      if (p.fresh) p.fresh = false; // a 45 ms flash must survive a slow frame
      else {
        p.life -= dt;
        if (p.life <= 0) continue;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy = p.vy * d + p.lift * dt; p.vz *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      }
      if (p.frame >= FIRE) continue;
      const k = p.life / p.max, e = 1 - k;
      put(p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * (1 - k * k), p.rot, p.frame, p.a * Math.min(1, e * 9 + 0.15) * Math.min(1, k * 1.6), 0, p.r, p.g, p.b, 0.03 + e * 0.5);
    }
    for (const p of parts) {
      if (p.life <= 0 || p.frame < FIRE) continue;
      const k = p.life / p.max, e = 1 - k, size = p.s0 + (p.s1 - p.s0) * (1 - k * k);
      if (p.frame >= STAR) put(p.x, p.y, p.z, size, p.rot, p.frame, p.a * k, 1, p.r, p.g, p.b, -1);
      else put(p.x, p.y, p.z, size, p.rot, p.frame, p.a * Math.min(1, k * 2.5), 0.85, p.r * (0.2 + 0.8 * k), p.g * (0.06 + 0.94 * k * k), p.b * k * k * k, 0.02 + e * e * 0.6); // cools from yellow to dark red
    }
  }

  /* --- solid pools --- */
  function pool(geo, mat, n) {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.visible = false;
    for (let i = 0; i < n; i++) { mesh.setMatrixAt(i, HIDE); mesh.setColorAt(i, col.set(0xffffff)); }
    G.scene.add(mesh);
    const items = Array.from({ length: n }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, x2: 0, y2: 0, z2: 0, vx: 0, vy: 0, vz: 0, s0: 1, rot: 0, spin: 0, r: 1, g: 1, b: 1, gen: 0, t: 0 }));
    let cur = 0;
    return { mesh, items, next() { const it = items[cur]; cur = (cur + 1) % n; return it; } };
  }
  function commit(P, n) {
    P.mesh.count = n; P.mesh.visible = n > 0;
    if (n) { P.mesh.instanceMatrix.needsUpdate = true; P.mesh.instanceColor.needsUpdate = true; }
  }
  const tracers = pool(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 40);
  const chips = pool(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92 }), 110);
  const brass = pool(new THREE.CylinderGeometry(0.0062, 0.0068, 0.028, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc09a52, metalness: 1, roughness: 0.28 }), 40);
  const bombs = pool(mergeGeometries([new THREE.CylinderGeometry(0.04, 0.04, 0.14, 14), new THREE.CylinderGeometry(0.043, 0.043, 0.012, 14).translate(0, 0.06, 0), new THREE.CylinderGeometry(0.043, 0.043, 0.012, 14).translate(0, -0.06, 0), new THREE.CylinderGeometry(0.016, 0.019, 0.045, 10).translate(0, 0.09, 0)]),
    new THREE.MeshStandardMaterial({ metalness: 0.45, roughness: 0.45 }), 24);

  // A bullet is a short hot streak that flies the line, not a beam.
  function trace(x1, y1, z1, x2, y2, z2, color) {
    const t = tracers.next(), d = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    if (d < 1) return;
    t.x = x1; t.y = y1; t.z = z1; t.x2 = (x2 - x1) / d; t.y2 = (y2 - y1) / d; t.z2 = (z2 - z1) / d; t.max = d; t.t = rnd(0, 3); t.life = 1;
    col.set(color); t.r = col.r * 3; t.g = col.g * 3; t.b = col.b * 3;
  }
  function drawTracers(dt) {
    const cam = G.camera.position;
    let n = 0;
    for (const q of tracers.items) {
      if (q.life <= 0) continue;
      const head = Math.min(q.max, q.t + 5), mid = (q.t + head) / 2;
      if (q.t >= q.max) { q.life = 0; continue; }
      dummy.position.set(q.x + q.x2 * mid, q.y + q.y2 * mid, q.z + q.z2 * mid);
      const w = Math.max(0.009, dummy.position.distanceTo(cam) * 0.0011); // never thinner than about a pixel
      dummy.lookAt(dummy.position.x + q.x2, dummy.position.y + q.y2, dummy.position.z + q.z2);
      dummy.scale.set(w, w, head - q.t); dummy.updateMatrix();
      tracers.mesh.setMatrixAt(n, dummy.matrix); tracers.mesh.setColorAt(n++, col.setRGB(q.r, q.g, q.b));
      q.t += 230 * dt;
    }
    commit(tracers, n);
  }

  const STONE = [0x6e3f30, 0x7c4a38, 0x77716a, 0x55514c], SNOW = [0xdfe6ee, 0xcfd8e2], SCRAP = [0x1b1b1d, 0x3a3936, 0x4a2a1c];
  function chip(x, y, z, vx, vy, vz, size, set) {
    const c = chips.next();
    c.x = x; c.y = y; c.z = z; c.vx = vx; c.vy = vy; c.vz = vz; c.s0 = size; c.life = rnd(1.6, 4); c.rot = rnd(0, 6); c.spin = rnd(-16, 16);
    col.set(set[(Math.random() * set.length) | 0]); c.r = col.r; c.g = col.g; c.b = col.b; c.gen = 0;
  }
  function casing(x, y, z, s, c) { // thrown out to the right
    const b = brass.next(), v = rnd(1.4, 2.4);
    b.x = x; b.y = y; b.z = z; b.vx = -c * v + s * rnd(-0.5, 0.3) + G.player.vel.x; b.vy = rnd(1.4, 2.4); b.vz = s * v + c * rnd(-0.5, 0.3) + G.player.vel.z;
    b.s0 = 1; b.life = 7; b.rot = rnd(0, 6); b.spin = rnd(18, 34); b.r = b.g = b.b = 1; b.gen = 1;
  }
  function drawSolids(P, dt, floor) {
    let n = 0;
    for (let i = 0; i < P.items.length; i++) {
      const q = P.items[i];
      if (q.life <= 0) continue;
      q.life -= dt;
      if (q.life <= 0) continue;
      const rest = floor * q.s0;
      if (q.y > rest || q.vy > 0) {
        q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.spin * dt;
        if (q.y <= rest) {
          q.y = rest;
          if (q.gen) { q.gen = 0; audio.play('brass', 0.8, far(q.x, q.z)); }
          if (q.vy < -1.2) { q.vy *= -0.32; q.vx *= 0.55; q.vz *= 0.55; q.spin *= 0.5; } else { q.vy = q.rot = 0; }
        }
      }
      const s = q.s0 * Math.min(1, q.life * 3);
      dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(0, i * 2.4, q.rot);
      dummy.scale.set(s, P === chips ? s * 0.6 : s, s); dummy.updateMatrix();
      P.mesh.setMatrixAt(n, dummy.matrix); P.mesh.setColorAt(n++, col.setRGB(q.r, q.g, q.b));
    }
    commit(P, n);
  }

  /* --- sparks: short glowing streaks along their own speed --- */
  const NS = 260, lp = new Float32Array(NS * 6).fill(-99), lc = new Float32Array(NS * 6);
  const sparkItems = Array.from({ length: NS }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, b: 0 }));
  let sCur = 0, sparksLive = false;
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage));
  lGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  lines.frustumCulled = false; lines.visible = false;
  G.scene.add(lines);
  function sparkAt(x, y, z, n, power = 5, color = 0xffa850) {
    col.set(color);
    for (let i = 0; i < n; i++) {
      const q = sparkItems[sCur], a = Math.random() * 6.283, v = rnd(0.2, 1) * power;
      sCur = (sCur + 1) % NS;
      q.x = x; q.y = y; q.z = z; q.vx = Math.sin(a) * v; q.vy = rnd(-0.1, 1.1) * power * 0.8; q.vz = Math.cos(a) * v;
      q.r = col.r * 4; q.g = col.g * 4; q.b = col.b * 4; q.life = rnd(0.15, 0.7);
    }
    sparksLive = true;
  }
  function drawSparks(dt) {
    if (!sparksLive) return;
    sparksLive = false;
    for (let i = 0; i < NS; i++) {
      const q = sparkItems[i], k = i * 6;
      if (q.life <= 0) continue;
      q.life -= dt;
      if (q.life <= 0) { lp.fill(-99, k, k + 6); continue; }
      sparksLive = true;
      q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.02) { q.y = 0.02; q.vy *= -0.4; q.vx *= 0.6; q.vz *= 0.6; }
      const f = Math.min(1, q.life * 4);
      lp[k] = q.x; lp[k + 1] = q.y; lp[k + 2] = q.z;
      lp[k + 3] = q.x - q.vx * 0.024; lp[k + 4] = q.y - q.vy * 0.024; lp[k + 5] = q.z - q.vz * 0.024;
      lc[k] = q.r * f; lc[k + 1] = q.g * f * f; lc[k + 2] = q.b * f * f; lc[k + 3] = q.r * f * 0.15; lc[k + 4] = lc[k + 5] = 0;
    }
    lGeo.attributes.position.needsUpdate = lGeo.attributes.color.needsUpdate = true;
    lines.visible = sparksLive;
  }

  /* --- impacts by surface; (nx, nz) points back to the shooter --- */
  function impact(kind, x, y, z, nx, nz) {
    const q = rich(), d = far(x, z);
    if (d > 110) return;
    if (kind === 'metal') {
      sparkAt(x, y, z, Math.ceil(9 * q), 5);
      spr(GLOW, x, y, z, 0, 0, 0, 0.35, 0.2, 0.07, 1, 5, 2.6, 1);
      spr(SMOKE, x, y, z, nx * 0.6, 0.5, nz * 0.6, 0.08, 0.45, 0.6, 0.25, 0.1, 0.1, 0.1, 2);
      audio.play('metal', 0.6, d);
    } else if (kind === 'wall') {
      for (let i = 0; i < 3 * q; i++) spr(SMOKE, x, y, z, nx * rnd(0.6, 2.2) + rnd(-0.4, 0.4), rnd(-0.2, 0.9), nz * rnd(0.6, 2.2) + rnd(-0.4, 0.4), 0.1, rnd(0.5, 0.95), rnd(0.6, 1.3), 0.5, 0.15, 0.125, 0.105, 2.4, -0.3);
      for (let i = 0; i < 7 * q; i++) chip(x + nx * 0.04, y, z + nz * 0.04, nx * rnd(0.6, 3.4) + rnd(-1.4, 1.4), rnd(-0.3, 2.6), nz * rnd(0.6, 3.4) + rnd(-1.4, 1.4), rnd(0.008, 0.03), STONE);
      if (Math.random() < 0.3) sparkAt(x, y, z, 3, 3);
      audio.play('chip', 0.6, d);
    } else if (kind === 'snow') {
      for (let i = 0; i < 3 * q; i++) spr(SMOKE, x, y + 0.06, z, rnd(-0.5, 0.5), rnd(0.9, 2.4), rnd(-0.5, 0.5), 0.1, rnd(0.45, 0.85), rnd(0.45, 0.9), 0.6, 0.24, 0.26, 0.3, 2, -2.2);
      for (let i = 0; i < 6 * q; i++) chip(x, y + 0.04, z, rnd(-1.3, 1.3) + nx, rnd(1.2, 3.4), rnd(-1.3, 1.3) + nz, rnd(0.008, 0.026), SNOW);
      audio.play('thud', 0.5, d);
    } else { // clothing: a puff of snow and fibres, no gore
      for (let i = 0; i < 2; i++) spr(SMOKE, x, y, z, nx * rnd(0.3, 1.2) + rnd(-0.4, 0.4), rnd(0, 0.7), nz * rnd(0.3, 1.2) + rnd(-0.4, 0.4), 0.1, rnd(0.35, 0.6), rnd(0.35, 0.6), 0.4, 0.17, 0.17, 0.18, 3, -0.8);
      audio.play('hit', 0.5, d);
    }
  }
  // Warm colours are metal on metal. Pale or violet ones come from people.js and mean a body was hit.
  function sparks(pos, color = 0xffa850, n = 8) {
    col.set(color);
    if (col.b > col.r) impact('body', pos.x, pos.y, pos.z, 0, 0);
    else sparkAt(pos.x, pos.y, pos.z, Math.ceil(n * 1.4 * rich()), 5);
  }
  function muzzle(x, y, z, s, up, c, size) {
    spr(STAR, x, y, z, 0, 0, 0, 0.42 * size, 0.3 * size, 0.045, 1, 9, 5.2, 2.2);
    spr(GLOW, x, y, z, 0, 0, 0, 1.1 * size, 0.8 * size, 0.06, 0.4, 3, 1.5, 0.6);
    for (let i = 1; i < 3; i++) spr(FIRE, x + s * 0.09 * i * size, y + up * 0.09 * i * size, z + c * 0.09 * i * size, s * 3, up * 3, c * 3, 0.2 * size / i, 0.1, 0.05, 1, 8, 4.4, 1.6);
    spr(SMOKE, x + s * 0.1, y, z + c * 0.1, s * rnd(0.8, 1.8), 0.35, c * rnd(0.8, 1.8), 0.06, rnd(0.4, 0.7), rnd(0.5, 1), 0.16, 0.1, 0.1, 0.11, 2.6, 0.35);
    flash(x + s * 0.2, y + 0.1, z + c * 0.2, 0xffa552, 55 * size, 34);
  }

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
  let cYaw = 0, cHalf = 0, cRange = 0, cDmg = 0, cHits = 0, cFx = false;
  function coneOne(type, ref, id, radius) {
    const p = G.player.pos, dx = ref.pos.x - p.x, dz = ref.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d - radius > cRange) return;
    if (d > radius + 0.6 && Math.abs(wrap(Math.atan2(dx, dz) - cYaw)) - Math.atan2(radius, d) > cHalf) return;
    if (G.world?.lineBlocked(p.x, p.z, ref.pos.x, ref.pos.z)) return;
    const x = ref.pos.x, z = ref.pos.z;
    cHits++;
    damage(type, ref, id, cDmg);
    if (!cFx) return; // the hammer lands, the flame only burns
    const k = 1 / Math.max(0.1, d), nx = (p.x - x) * k, nz = (p.z - z) * k;
    impact(type === 'v' ? 'metal' : 'body', x + nx * radius * 0.8, 1.1, z + nz * radius * 0.8, nx, nz);
  }
  const coneRemote = (r, id) => { if (r?.pos && !(r.hp <= 0)) coneOne('r', r, id, 0.5); };
  function cone(yaw, half, range, dmg, fx) {
    cYaw = yaw; cHalf = half; cRange = range; cDmg = dmg; cHits = 0; cFx = fx;
    const ps = G.people?.list, vs = G.vehicles?.list;
    if (ps) for (let i = ps.length - 1; i >= 0; i--) { const q = ps[i]; if (q && !q.dead) coneOne('p', q, null, 0.45); }
    if (vs) for (let i = vs.length - 1; i >= 0; i--) { const v = vs[i]; if (v && !v.dead && v !== G.player.car) coneOne('v', v, null, v.radius || 2); }
    G.remotes?.forEach(coneRemote);
    return cHits;
  }

  /* --- explosions --- */
  // Burning ground after a blast. Each entry feeds flames, smoke and flicker until its time is up.
  const fires = Array.from({ length: 6 }, () => ({ t: 0, x: 0, y: 0, z: 0, r: 1, next: 0 }));
  let fCur = 0;
  function burn(x, y, z, r, time) { const f = fires[fCur]; fCur = (fCur + 1) % fires.length; f.x = x; f.y = y; f.z = z; f.r = r; f.t = time; f.next = 0; }
  function updateFires(dt) {
    for (const f of fires) {
      if (f.t <= 0) continue;
      f.t -= dt; f.next -= dt;
      const d = far(f.x, f.z), k = Math.min(1, f.t / 1.5);
      if (d > 120) continue;
      if (d < 60) flash(f.x, f.y + 0.9, f.z, 0xff8838, rnd(45, 85) * k * f.r, 9);
      if (f.next > 0) continue;
      f.next = 0.075 / rich();
      const a = Math.random() * 6.283, o = Math.random() * f.r * 0.6;
      spr(FIRE, f.x + Math.sin(a) * o, f.y + 0.1, f.z + Math.cos(a) * o, rnd(-0.2, 0.2), rnd(1, 2), rnd(-0.2, 0.2), f.r * 0.5 * k + 0.1, f.r * 0.2, rnd(0.4, 0.75), 0.9, 4.2, 1.9, 0.6, 0.5, 1);
      if (Math.random() < 0.4) spr(SMOKE, f.x, f.y + f.r * 0.9, f.z, rnd(-0.3, 0.5), rnd(1.2, 2), rnd(-0.3, 0.3), f.r * 0.4, f.r * 1.9, rnd(1.8, 3), 0.42 * k, 0.03, 0.029, 0.03, 0.4, 0.2);
      if (Math.random() < 0.2) sparkAt(f.x, f.y + 0.4, f.z, 1, 2.5, 0xff8a3a);
    }
  }
  function blastFx(x, y, z, r) {
    const q = rich(), d = far(x, z);
    audio.play('boom', 1.35, d);
    G.shake = (G.shake || 0) + Math.max(0, 1 - d / 45);
    if (d > 170) return;
    const dim = Math.min(1, Math.max(0.15, d / 16)), hot = 0.4 + 0.6 * dim; // a blast at your feet must not turn the screen white
    flash(x, y + 1.6, z, 0xffb060, 1500 * dim, 7);
    spr(GLOW, x, y + 0.7, z, 0, 0, 0, r * 2.4 * hot, r * 1.5 * hot, 0.13, dim, 9 * dim, 5.5 * dim, 2.6 * dim);
    spr(RING, x, y + 0.7, z, 0, 0, 0, r * 0.4, r * 3, 0.2, 0.16, 1.2, 1.1, 1); // pressure wave
    for (let i = 0; i < 12 * q; i++) { // rolling fireball
      const a = Math.random() * 6.283, v = rnd(1, 6.5);
      spr(FIRE, x + rnd(-0.5, 0.5), y + rnd(0.2, 0.9), z + rnd(-0.5, 0.5), Math.sin(a) * v, rnd(1.5, 6.5), Math.cos(a) * v, r * 0.16, r * rnd(0.34, 0.56), rnd(0.35, 0.95), 1, 7 * hot, 3.3 * hot, 1.1 * hot, 3, 1.5);
    }
    for (let i = 0; i < 11 * q; i++) { // the smoke outlives the fire and climbs
      const a = Math.random() * 6.283, v = rnd(0.5, 4), g = rnd(0.022, 0.05);
      spr(SMOKE, x + rnd(-0.7, 0.7), y + rnd(0.4, 1.5), z + rnd(-0.7, 0.7), Math.sin(a) * v, rnd(2, 5.5), Math.cos(a) * v, r * 0.2, r * rnd(0.55, 0.85), rnd(1.9, 3.8), 0.72, g, g * 0.97, g, 1.7, 0.8);
    }
    for (let i = 0, n = Math.ceil(14 * q); i < n; i++) { // snow and grit racing along the ground
      const a = (i / n) * 6.283 + rnd(-0.2, 0.2), s = Math.sin(a), c = Math.cos(a), v = r * rnd(1.9, 2.9);
      spr(SMOKE, x + s * 0.6, 0.3, z + c * 0.6, s * v, rnd(0.2, 0.8), c * v, 0.5, r * rnd(0.3, 0.45), rnd(0.7, 1.5), 0.5, 0.17, 0.175, 0.19, 2.8);
    }
    for (let i = 0; i < 26 * q; i++) {
      const a = Math.random() * 6.283, v = rnd(2, 10);
      chip(x, y + 0.3, z, Math.sin(a) * v, rnd(3, 10), Math.cos(a) * v, rnd(0.015, 0.075), i % 3 ? SCRAP : SNOW);
    }
    sparkAt(x, y + 0.4, z, Math.ceil(48 * q), 13);
    burn(x, 0.05, z, r > 6 ? 1.5 : 0.6, r > 6 ? 9 : 2.2);
  }

  let depth = 0, bX = 0, bZ = 0, bR = 0, bDmg = 0;
  const fall = (x, z, extra) => { const d = Math.hypot(x - bX, z - bZ) - extra; return d > bR ? 0 : 1 - 0.65 * Math.max(0, d) / bR; };
  const blastRemote = (r, id) => { if (r?.pos && !(r.hp <= 0)) { const k = fall(r.pos.x, r.pos.z, 0.5); if (k) G.hitRemote?.(id, bDmg * k * 0.5); } };
  // One hole in the nearest wall. Only the phone of the thrower decides, the others get it through sendDamage.
  function breach(x, z, r) {
    G.blasting = true;
    try {
      for (let s = 0; s <= r * 0.6; s++) for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) if (G.world?.damage?.(x - nx * s, z - nz * s, nx, nz, r * 4)) return;
    } finally { G.blasting = false; }
  }
  function blast(x, y, z, r, dmg, byPlayer) {
    if (depth > 3) return; // stops endless car chain reactions in one frame
    depth++;
    blastFx(x, y, z, r);
    const pl = G.player;
    G.people?.scare(x, z, r * 5);

    // Nested blasts overwrite the shared numbers, so they are set again before each use.
    const ps = G.people?.list, vs = G.vehicles?.list;
    const use = () => { bX = x; bZ = z; bR = r; bDmg = dmg; };
    if (ps) for (let i = ps.length - 1; i >= 0; i--) { const q = ps[i]; if (!q || q.dead) continue; use(); const k = fall(q.pos.x, q.pos.z, 0.45); if (k) G.people.hit(q, dmg * k, byPlayer); }
    if (vs) for (let i = vs.length - 1; i >= 0; i--) { const v = vs[i]; if (!v || v.dead) continue; use(); const k = fall(v.pos.x, v.pos.z, (v.radius || 2) * 0.7); if (k) G.vehicles.hit(v, dmg * k, byPlayer); }
    use();
    if (byPlayer) { G.remotes?.forEach(blastRemote); if (y < 4) breach(x, z, r); }
    if (!pl.dead && !pl.car) { const k = fall(pl.pos.x, pl.pos.z, 0.5); if (k) G.hurtPlayer?.(dmg * k * (byPlayer ? 0.35 : 0.7), 'exit code 137: exploded'); }
    depth--;
  }

  function throwBomb(x, y, z, vx, vy, vz, gen) {
    const b = bombs.next();
    b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz; b.gen = gen; b.life = gen === 3 ? 2 : 5; b.t = 0;
    col.set(gen === 2 ? 0x1c2a4a : gen ? 0x3a3d42 : 0x5b211a); b.r = col.r; b.g = col.g; b.b = col.b;
    return b;
  }
  const GRAV = 18;
  function updateBombs(dt) {
    const t = G.time || 0;
    let n = 0;
    for (const b of bombs.items) {
      if (b.life <= 0) continue;
      b.life -= dt; if (b.gen !== 3) b.vy -= GRAV * dt; // a rocket (3) flies straight
      const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt, wall = G.world?.blocked(nx, nz, 0.2) || (b.gen === 3 && G.world?.lineBlocked(b.x, b.z, nx, nz)); // a rocket moves further in one frame than a wall is thick
      b.y += b.vy * dt;
      if (!wall) { b.x = nx; b.z = nz; }
      if (b.gen === 2 && b.life > 0) { // the phone lies where it lands, charges and smokes, then its battery goes
        if (wall) { b.vx *= -0.3; b.vz *= -0.3; }
        if (b.y <= 0.1) {
          b.y = 0.1;
          if (b.vy < -GRAV * dt * 1.5) { b.life = 1.6; G.toast?.('Charging: 100%'); }
          b.vx = b.vy = b.vz = 0;
          if (Math.random() < 0.5) spr(FIRE, b.x, 0.15, b.z, rnd(-0.4, 0.4), rnd(0.8, 2), rnd(-0.4, 0.4), 0.08, 0.35, 0.3, 0.8, 5, 2.3, 0.75);
        }
      } else if (wall || b.y <= 0.2 || b.life <= 0) {
        b.life = 0;
        const { x, z, gen } = b, y = Math.max(0.2, b.y);
        if (gen === 0) for (let j = 0, a = Math.random() * 6.28; j < 3; j++, a += 2.094) throwBomb(x, y + 0.3, z, Math.sin(a) * 5, 7.5, Math.cos(a) * 5, 1);
        if (gen === 2) blast(x, y, z, 8.5, 130, true); else if (gen === 3) blast(x, y, z, 6.5, 110, true); else if (gen === 1) blast(x, y, z, 6.5, 85, true); else blast(x, y, z, 5.5, 65, true);
        continue;
      }
      if ((b.t -= dt) <= 0) { b.t = 0.035; spr(SMOKE, b.x, b.y, b.z, 0, 0.2, 0, 0.07, 0.32, 0.6, 0.22, 0.12, 0.12, 0.125, 1); }
      dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(t * 9, t * 7, 0);
      if (b.gen === 2) { // the same can pressed flat: a rounded phone
        if (b.y <= 0.1) dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.scale.set(1.3, 1.3, 0.22);
      } else dummy.scale.setScalar(b.gen ? 0.85 : 1.15);
      dummy.updateMatrix();
      bombs.mesh.setMatrixAt(n, dummy.matrix); bombs.mesh.setColorAt(n++, col.setRGB(b.r, b.g, b.b));
      if (Math.sin(t * 40) > 0) put(b.x, b.y + 0.08, b.z, 0.26, 0, GLOW, 1, 1, 5, 0.5, 0.2, -1); // fuse light
    }
    commit(bombs, n);
  }

  /* --- firing --- */
  let cool = 0, noisy = 0, heatT = 0, recP = 0, recY = 0;
  const calmView = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The barrel climbs, then most of the climb settles back by itself.
  function kick(pitch, yaw, shake) {
    if (calmView) return;
    const k = G.player.car ? 0.4 : 1, y = rnd(-yaw, yaw) * k;
    G.aim.pitch += pitch * k; G.aim.yaw += y; recP += pitch * k * 0.88; recY += y * 0.8;
    G.shake = (G.shake || 0) + shake;
  }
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
  function shoot(range, dmg, spread, size) {
    const p = G.player, has = findTarget(range), px = p.pos.x, pz = p.pos.z;
    const yaw = (has ? Math.atan2(tgt.x - px, tgt.z - pz) : G.aim.yaw) + (has ? 0 : rnd(-spread, spread));
    if (!p.car) p.h = yaw;
    const s = Math.sin(yaw), c = Math.cos(yaw), slope = Math.tan(G.aim.pitch) + (has ? 0 : rnd(-spread, spread) * 0.5);
    const f = p.car ? 1.5 : 0.82, side = p.car ? 0.7 : 0.2; // the right hand is at (-c, s)
    const mx = px + s * f - c * side, my = p.pos.y + (p.car ? 1.2 : 1.44), mz = pz + c * f + s * side;
    let ex, ey, ez, kind = null;
    if (has) {
      kind = tgt.type === 'v' ? 'metal' : 'body';
      const skin = tgt.type === 'v' ? (tgt.ref.halfW || 0.9) : 0.2; // stop at the surface, not in the middle
      ex = tgt.x - s * skin + rnd(-spread, spread) * 3; ey = tgt.y + rnd(-0.15, 0.25); ez = tgt.z - c * skin + rnd(-spread, spread) * 3;
    } else { // follow the middle of the picture until it meets a wall or the ground
      let lo = 0, hi = range; // a longer line contains the shorter one, so bisect to the wall
      if (G.world?.lineBlocked(px, pz, px + s * hi, pz + c * hi)) {
        for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (G.world.lineBlocked(px, pz, px + s * m, pz + c * m)) hi = m; else lo = m; }
        kind = 'wall';
      } else lo = range;
      const cam = G.camera.position, back = Math.hypot(cam.x - px, cam.z - pz);
      ey = cam.y + slope * (lo + back);
      if (ey < 0.03 && slope < 0) { lo = clamp(cam.y / -slope - back, 1.5, lo); ey = 0.03; kind = 'snow'; }
      if (ey > 25) kind = null; // over the roofs
      ex = px + s * lo; ez = pz + c * lo;
    }
    const d = Math.max(0.5, Math.hypot(ex - mx, ez - mz));
    muzzle(mx, my, mz, s, clamp((ey - my) / d, -1, 1), c, size);
    trace(mx, my, mz, ex, ey, ez, 0xffc27a);
    casing(px + s * 0.55 - c * 0.24, my + 0.03, pz + c * 0.55 + s * 0.24, s, c);
    if (kind) impact(kind, ex, ey, ez, -s, -c);
    if (has) damage(tgt.type, tgt.ref, tgt.id, dmg);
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
      if (cone(yaw, 1, 2.6, 45, true)) { audio.play('splat', 1); kick(-0.014, 0.01, 0.25); }
    } else if (p.weapon === 1 || p.weapon === 7) {
      const rifle = p.weapon === 7;
      cool = rifle ? 0.62 : 0.27;
      audio.play('shot'); shoot(rifle ? 70 : 55, rifle ? 40 : 24, rifle ? 0.028 : 0.015, rifle ? 1.2 : 1); gunNoise(rifle ? 30 : 24);
      kick(rifle ? 0.032 : 0.017, rifle ? 0.012 : 0.006, rifle ? 0.2 : 0.1);
    } else if (p.weapon === 2) {
      cool = 0.075;
      audio.play('spam'); shoot(45, 9, 0.05, 0.85); gunNoise(28);
      kick(0.0065, 0.0065, 0.045);
    } else if (p.weapon === 3 || p.weapon === 5 || p.weapon === 6) {
      cool = p.weapon === 5 ? 1.3 : p.weapon === 6 ? 1.05 : 0.85;
      const has = findTarget(38), yaw = has ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw;
      const d = has ? tgt.d : 18, T = 0.5 + d / 42;
      if (!p.car) p.h = yaw;
      const y0 = p.pos.y + 1.5;
      throwBomb(p.pos.x, y0, p.pos.z, Math.sin(yaw) * d / T, (0.3 - y0) / T + 0.5 * GRAV * T, Math.cos(yaw) * d / T, p.weapon === 5 ? 2 : p.weapon === 6 ? 1 : 0);
      audio.play('throw'); gunNoise(15);
    } else if (p.weapon === 8) {
      cool = 0.85;
      audio.play('shot'); audio.play('eshot', 0.8);
      for (let i = 0; i < 6; i++) shoot(20, 12, 0.085, 1);
      gunNoise(30); kick(0.04, 0.012, 0.3);
    } else if (p.weapon === 9) {
      cool = 1.3;
      audio.play('shot'); audio.play('boom', 0.25);
      shoot(90, 90, 0.002, 1.3); gunNoise(40); kick(0.05, 0.008, 0.25);
    } else if (p.weapon === 10) {
      cool = 1.4;
      const has = findTarget(60), yaw = has ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw, y0 = p.pos.y + 1.45, V = 42;
      let o = p.car ? 2.8 : 0.9;
      if (G.world?.lineBlocked(p.pos.x, p.pos.z, p.pos.x + Math.sin(yaw) * o, p.pos.z + Math.cos(yaw) * o)) o = 0; // not through the wall in front of the nose
      if (!p.car) p.h = yaw;
      const x = p.pos.x + Math.sin(yaw) * o, z = p.pos.z + Math.cos(yaw) * o, d = has ? Math.max(1, Math.hypot(tgt.x - x, tgt.z - z)) : 0;
      const b = throwBomb(x, y0, z, Math.sin(yaw) * V, has ? (tgt.y - y0) * V / d : Math.tan(G.aim.pitch) * V, Math.cos(yaw) * V, 3);
      if (has) b.life = d / V; // goes off at the target, not behind it
      audio.play('throw'); audio.play('flame'); gunNoise(30); kick(0.03, 0.01, 0.3);
    } else {
      cool = 0.07;
      const yaw = findTarget(9, 0.5) ? Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) : G.aim.yaw;
      p.h = yaw;
      const s = Math.sin(yaw), c = Math.cos(yaw), x = p.pos.x + s * 1.1 - c * 0.2, y = p.pos.y + 1.38, z = p.pos.z + c * 1.1 + s * 0.2;
      for (let i = 0; i < 3; i++) {
        const a = yaw + rnd(-0.16, 0.16), v = rnd(12, 17);
        spr(FIRE, x, y, z, Math.sin(a) * v, rnd(-1.4, 0.8), Math.cos(a) * v, 0.12, rnd(0.8, 1.5), rnd(0.35, 0.6), 0.85, 5, 2.3, 0.75, 1.5, 2.5);
      }
      if (Math.random() < 0.5 * rich()) spr(SMOKE, x + s * 5, y + 0.4, z + c * 5, s * 2, 1.6, c * 2, 0.5, 1.9, rnd(1, 1.9), 0.35, 0.03, 0.029, 0.03, 0.8, 0.5);
      flash(x + s * 2.5, y + 0.2, z + c * 2.5, 0xff8a38, rnd(110, 170), 9);
      cone(yaw, 0.36, 7.5, 5, false);
      kick(0, 0, 0.03);
      audio.play('flame'); gunNoise(18);
    }
  }

  function enemyShot(from, to, dmg) {
    const p = G.player, pd = far(from.x, from.z), fy = from.y < 0.6 ? from.y + 1.4 : from.y;
    audio.play('eshot', 1, pd);
    const aimed = Math.hypot(to.x - p.pos.x, to.z - p.pos.z) < 1.2 && !p.dead; // people.js already rolled hit or miss
    const hit = aimed && !G.world?.lineBlocked(from.x, from.z, p.pos.x, p.pos.z);
    const m = hit ? 0.12 : 1.5, y = to.y < 0.6 ? to.y + 1 : to.y;
    const ex = to.x + rnd(-m, m), ey = hit ? y + rnd(-0.1, 0.1) : Math.random() < 0.5 ? 0.04 : Math.max(0.1, y + rnd(-0.6, 0.6)), ez = to.z + rnd(-m, m);
    const d = Math.max(0.5, Math.hypot(ex - from.x, ez - from.z)), s = (ex - from.x) / d, c = (ez - from.z) / d;
    if (pd < 90) muzzle(from.x, fy, from.z, s, (ey - fy) / d, c, 0.9);
    trace(from.x, fy, from.z, ex, ey, ez, 0xffc27a);
    if (hit) impact(p.car ? 'metal' : 'body', ex, ey, ez, -s, -c);
    else if (ey < 0.05) impact('snow', ex, ey, ez, -s, -c);
    if (!hit) return;
    if (p.car) G.vehicles?.hit(p.car, dmg, false);
    else { G.hurtPlayer?.(dmg, 'banned by a moderator'); G.shake = (G.shake || 0) + 0.15; }
  }
  const tracer = (a, b, color = 0xffc27a) => trace(a.x, a.y, a.z, b.x, b.y, b.z, color);

  /* --- supply cases: scuffed polymer, steel latches, a small status light --- */
  function caseTexture(paint, ink, big, small) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = paint; x.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) { // grain and scratches
      x.fillStyle = Math.random() < 0.6 ? 'rgba(0,0,0,.13)' : 'rgba(210,205,195,.07)';
      const l = Math.random() < 0.1 ? rnd(8, 40) : rnd(1, 4);
      x.fillRect(Math.random() * 512, Math.random() * 256, l, rnd(0.6, 2));
    }
    x.fillStyle = ink; x.globalAlpha = 0.82; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 92px sans-serif'; x.fillText(big, 384, 104, 220);
    x.font = 'bold 25px monospace'; x.fillText(small, 384, 186, 225);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-atop'; x.fillStyle = paint;
    for (let i = 0; i < 60; i++) x.fillRect(rnd(262, 506), rnd(50, 205), rnd(1, 9), rnd(0.6, 2)); // worn stencil
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function caseGeometry() {
    const box = (w, h, d, x, y, z) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setXY(i, 0.02 + u.getX(i) * 0.44, 0.05 + u.getY(i) * 0.9); // left half: bare paint
      return g;
    };
    const lid = box(0.66, 0.1, 0.44, 0, 0.29, 0), u = lid.attributes.uv;
    for (let i = 8; i < 12; i++) u.setXY(i, (u.getX(i) - 0.02) / 0.44 * 0.5 + 0.5, (u.getY(i) - 0.05) / 0.9); // top face: stencil
    const list = [box(0.63, 0.23, 0.41, 0, 0.12, 0), lid, box(0.2, 0.025, 0.03, 0, 0.2, 0.235), box(0.025, 0.05, 0.04, -0.1, 0.19, 0.22), box(0.025, 0.05, 0.04, 0.1, 0.19, 0.22)];
    for (const x of [-0.31, 0.31]) for (const z of [-0.2, 0.2]) list.push(box(0.05, 0.345, 0.05, x, 0.1725, z)); // corner posts
    for (const x of [-0.21, 0.21]) list.push(box(0.05, 0.09, 0.02, x, 0.235, 0.225)); // latches
    return mergeGeometries(list);
  }
  const PER = 14, caseGeo = caseGeometry();
  const kinds = [
    ['#26463a', '#dfe9e2', '+', 'HOTFIX 1.0', 0.25, 3, 1], ['#26282c', '#d8b765', '$', 'PETTY CACHE', 3.4, 1.9, 0.4], ['#3d402c', '#d9d4bd', 'AMMO', 'NPM INSTALL', 3.2, 0.5, 0.25],
  ].map(k => {
    const mesh = new THREE.InstancedMesh(caseGeo, new THREE.MeshStandardMaterial({ map: caseTexture(k[0], k[1], k[2], k[3]), roughness: 0.58, metalness: 0.15 }), PER);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true;
    G.scene.add(mesh);
    return { mesh, r: k[4], g: k[5], b: k[6], dirty: true, items: Array.from({ length: PER }, () => ({ x: 0, z: 0, h: 0, wait: 0 })) };
  });
  let placed = false;
  function place(c) {
    const s = G.world.sidewalkPoint?.({ x: 0, z: 0 }, 0, 112); // inside the arena of main.js
    if (s) { c.x = s.x; c.z = s.z; }
    else { const h = (G.world.half || 300) * 0.8; for (let i = 0; i < 12; i++) { c.x = rnd(-h, h); c.z = rnd(-h, h); if (!G.world.blocked(c.x, c.z, 1)) break; } }
    c.h = rnd(0, 6.283); c.wait = 0;
  }
  function take(kind) {
    const p = G.player;
    if (kind === 0) {
      if (p.hp >= 100) return false;
      p.hp = Math.min(100, p.hp + 40); G.toast?.('Hotfix applied. +40 health');
    } else if (kind === 1) {
      const n = 25 * ((rnd(2, 9)) | 0); G.addCash?.(n); G.toast?.('Found $' + n + ' in /dev/null');
    } else {
      weapons[2].ammo = Math.min(weapons[2].max, weapons[2].ammo + 300);
      weapons[3].ammo = Math.min(weapons[3].max, weapons[3].ammo + 10);
      weapons[4].ammo = Math.min(weapons[4].max, weapons[4].ammo + 200);
      weapons[5].ammo = Math.min(weapons[5].max, weapons[5].ammo + 3);
      weapons[6].ammo = Math.min(weapons[6].max, weapons[6].ammo + 4);
      weapons[7].ammo = Math.min(weapons[7].max, weapons[7].ammo + 8);
      for (const i of [8, 9, 10]) weapons[i].ammo = Math.min(weapons[i].max, weapons[i].ammo + weapons[i].max / 2);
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
      for (let i = 0; i < PER; i++) {
        const c = K.items[i];
        if (c.wait > 0) { c.wait -= dt; if (c.wait <= 0) { place(c); K.dirty = true; } continue; }
        const dx = c.x - p.pos.x, dz = c.z - p.pos.z, d2 = dx * dx + dz * dz;
        if (!p.dead && d2 < reach * reach && take(k)) { c.wait = 45; K.dirty = true; continue; }
        if (d2 > 6400) continue;
        // status light on the lid edge: small bright core, wide soft halo that breathes
        const s = Math.sin(c.h), o = Math.cos(c.h), x = c.x + o * 0.26 + s * 0.23, z = c.z - s * 0.26 + o * 0.23, a = 0.6 + 0.4 * Math.sin(t * 2.6 + i);
        put(x, 0.31, z, 0.09, 0, GLOW, 1, 1, K.r * 2, K.g * 2, K.b * 2, -1);
        put(x, 0.36, z, 1.1, 0, GLOW, 0.3 * a, 1, K.r, K.g, K.b, -1);
      }
      if (!K.dirty) continue;
      K.dirty = false;
      let n = 0;
      for (const c of K.items) {
        if (c.wait > 0) continue;
        dummy.position.set(c.x, 0, c.z); dummy.rotation.set(0, c.h, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        K.mesh.setMatrixAt(n++, dummy.matrix);
      }
      K.mesh.count = n; K.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /* --- per-frame --- */
  function update(dt) {
    cool -= dt; noisy -= dt; heatT -= dt;
    const back = 1 - Math.exp(-9 * dt), bp = recP * back, by = recY * back;
    recP -= bp; recY -= by; G.aim.pitch -= bp; G.aim.yaw -= by;

    light.intensity *= Math.exp(-lightFade * dt);
    if (light.intensity < 0.3) light.intensity = 0;

    sN = 0;
    updateBombs(dt);
    updateFires(dt);
    drawTracers(dt);
    drawSolids(chips, dt, 0.35);
    drawSolids(brass, dt, 0.0068);
    drawSparks(dt);
    drawParts(dt);
    updateCrates(dt);
    uGlow.set(light.position.x, light.position.y, light.position.z, Math.min(1.6, light.intensity * 0.0022));
    sMesh.visible = sN > 0; sGeo.instanceCount = sN;
    if (sN) iA.needsUpdate = iB.needsUpdate = iC.needsUpdate = true;

    const v = G.player.car;
    audio.frame(dt, v ? Math.abs(v.speed || 0) : 0, v ? Math.abs(v.slip || 0) : 0);
  }

  return { weapons, fire, blast, sparks, enemyShot, tracer, update };
}
