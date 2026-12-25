// SLOP CITY main: rendering, quality, loop, player, camera, walking, cars in/out, death, heat, network.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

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
// Browsers reject resume() before the first tap or during a phone call. That is normal, never an error.
const Ctx = window.AudioContext || window.webkitAudioContext;
if (Ctx) for (const k of ['resume', 'suspend']) {
  const real = Ctx.prototype[k];
  if (real) Ctx.prototype[k] = function () { const p = real.call(this); p?.catch?.(() => {}); return p; };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const pick = a => a[Math.floor(Math.random() * a.length)];
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

// ---------- renderer, scene, camera ----------
// The knobs to turn when the picture is too dark, too bright or too slow.
const LOOK = { exposure: 1.25, env: 0.75, sun: 0.95, hemi: 0.75, lamp: 150, bloom: 0.28 };
// Quality ladder, walked down only: [G.quality, pixel ratio scale].
const LADDER = [[2, 1], [2, 0.8], [1, 1], [1, 0.8], [0, 1], [0, 0.75]];
const MAX_RATIO = [1.25, 1.5, 1.75];
const canvas = document.getElementById('game');
const coarse = matchMedia('(pointer:coarse)').matches;
const asked = new URL(location.href).searchParams.get('q'); // ?q=0|1|2 forces a start quality
let weakMode = false; // picked on the title screen, see ui.js
try { weakMode = localStorage.getItem('slopcity.mode') === 'oneui'; } catch { /* private tab */ }
const startQuality = /^[012]$/.test(asked || '') ? +asked : weakMode ? 0
  // Safari and Firefox report no memory and a made-up core count, so they start normally and the ladder judges them.
  : navigator.deviceMemory && (navigator.deviceMemory <= 3 || (navigator.hardwareConcurrency || 8) <= 4) ? 0 : coarse ? 1 : 2;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.debug.onShaderError = (gl, prog, vs, fs) => report('shader', new Error([gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(prog)].filter(Boolean).join(' | ').slice(0, 260)));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = LOOK.exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r188 removed PCFSoft, plain PCF is the soft one now
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x171b24, 30, 340);
scene.background = scene.fog.color;
const camera = new THREE.PerspectiveCamera(52, 1, 0.15, 1500);
camera.position.set(150, 70, 0);
scene.add(camera);

// Reflections and ambient light. k = 0: dark sky, warm city glow on the horizon, a few street light panels. k = 1: blue winter sky with bright clouds.
const skies = [];
function environment(k, pmrem) {
  const gold = 4 * k * (1 - k), rig = new THREE.Scene();
  const dome = new THREE.SphereGeometry(40, 24, 16), p = dome.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 40, glow = Math.exp(-Math.abs(y) * 7);
    const night = y < 0 ? [0.03 + glow * 0.08, 0.028 + glow * 0.05, 0.027 + glow * 0.03] : [0.018 + glow * 0.2, 0.025 + glow * 0.13, 0.045 + glow * 0.075];
    const cloud = 0.5 + 0.5 * Math.sin(p.getX(i) * 0.21 + 2 * Math.sin(p.getZ(i) * 0.17)), up = Math.max(y, 0);
    const day = y < 0 ? [0.3, 0.31, 0.33] : [0.72 - 0.5 * up + 0.35 * cloud, 0.82 - 0.38 * up + 0.28 * cloud, 0.98 - 0.12 * up + 0.12 * cloud];
    const warm = gold * Math.exp(-Math.abs(y) * 4);
    col.push(night[0] + (day[0] - night[0]) * k + warm * 0.55, night[1] + (day[1] - night[1]) * k + warm * 0.16, night[2] + (day[2] - night[2]) * k);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  rig.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));
  const panel = new THREE.PlaneGeometry(1, 1);
  for (const [w, h, x, y, z, r, g, b] of [
    [5, 2, -16, 13, 9, 9, 5.2, 2.2], [5, 2, 15, 12, -12, 9, 5.4, 2.4], [4, 2, 12, 15, 17, 6, 6.8, 7.6],
    [3, 9, -24, 4, -14, 1.6, 1.2, 0.8], [9, 4, 25, 3, 6, 1.1, 1.25, 1.5], [2, 6, 3, 5, -27, 2, 1.5, 0.9],
  ]) {
    const m = new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
    m.material.color.setRGB(r, g, b).multiplyScalar(1 - 0.9 * k);
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    rig.add(m);
  }
  skies.push(pmrem.fromScene(rig, 0.03).texture);
  rig.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
}
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  for (const k of [0, 0.25, 0.5, 0.75, 1]) environment(k, pmrem); // five steps, so the change at dusk does not show
  pmrem.dispose();
  scene.environment = skies[0]; scene.environmentIntensity = LOOK.env;
} catch (e) { report('environment', e); }

// The one shadow light. It follows the player and moves in whole shadow texels, so edges do not crawl.
let SHADOW_BOX = 60, SHADOW_MAP = 1280; // metres and texels, applyQuality() sets them
const sun = new THREE.DirectionalLight(0xb4c6e4, LOOK.sun);
const sunDir = new THREE.Vector3(-0.42, 0.8, 0.34).normalize();
const sunRight = new THREE.Vector3(0, 1, 0).cross(sunDir).normalize();
const sunUp = new THREE.Vector3().crossVectors(sunDir, sunRight);
sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 130 }).updateProjectionMatrix();
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 2.5;
const hemi = new THREE.HemisphereLight(0x67789a, 0x4a3828, LOOK.hemi);
scene.add(sun, sun.target, hemi);

const lampPool = [0, 1, 2, 3].map(() => {
  const l = new THREE.PointLight(0xffb46b, 0, 28, 2);
  l.userData = { lamp: null, level: 0 };
  scene.add(l);
  return l;
});
let lampWait = 0;
const nearLamps = [];
// The pool lights sit on the lamps nearest to the player. A light fades out before it moves, so nothing pops.
function updateLights(dt) {
  const fx = Math.sin(G.aim.yaw), fz = Math.cos(G.aim.yaw), cx = P.pos.x + fx * 8, cz = P.pos.z + fz * 8;
  const t = sun.target.position.set(cx, 0, cz), texel = SHADOW_BOX / SHADOW_MAP;
  const a = t.dot(sunRight), b = t.dot(sunUp);
  t.addScaledVector(sunRight, Math.round(a / texel) * texel - a).addScaledVector(sunUp, Math.round(b / texel) * texel - b);
  sun.position.copy(t).addScaledVector(sunDir, 70);

  const lamps = G.world?.lamps, count = G.quality ? 4 : 2;
  if (!lamps?.length) return;
  lampWait -= dt;
  if (lampWait <= 0) {
    lampWait = 0.25;
    nearLamps.length = 0;
    for (const l of lamps) {
      const d = (l.x - cx) ** 2 + (l.z - cz) ** 2;
      if (nearLamps.length === count && d >= nearLamps[count - 1].d) continue;
      let i = nearLamps.length;
      while (i > 0 && nearLamps[i - 1].d > d) i--;
      nearLamps.splice(i, 0, { l, d });
      if (nearLamps.length > count) nearLamps.pop();
    }
  }
  for (let i = 0; i < count; i++) {
    const p = lampPool[i], u = p.userData, keep = nearLamps.some(n => n.l === u.lamp);
    u.level = clamp(u.level + (keep ? 3 : -4) * dt, 0, 1);
    if (!keep && u.level === 0) {
      const next = nearLamps.find(n => !lampPool.some(q => q.userData.lamp === n.l));
      u.lamp = next ? next.l : null;
      if (next) { p.position.set(next.l.x, num(next.l.y, 6), next.l.z); p.color.set(next.l.color ?? 0xffb46b); }
    }
    p.intensity = LOOK.lamp * u.level * (1 - 0.95 * (G.dayK || 0));
  }
}

// Mid-range phones have many cores and enough memory, only the name of the graphics chip shows that they are slow.
// Galaxy A1x-A2x (Mali-G52, G57) and older chips start plain, A3x-A5x (G68, Xclipse 530, small Adreno) a bit less sharp.
function chipStart() {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const chip = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/Mali-(T|G3|G5)|Adreno \D*(3|4|5)\d\d\b|Adreno \D*6[01]\d\b|PowerVR/i.test(chip)) return 4;
  if (/Mali-G6\d\b|Xclipse 5\d\d|Adreno \D*(6[2-4]|7[01])\d\b/i.test(chip)) return 3;
  return 0;
}
let baseFov = 52, fovMul = 1, composer = null, ladder = LADDER.findIndex(s => s[0] === startQuality);
// HDR output needs three things: an HDR display, a browser that exposes the extended WebGL canvas
// (rec2100-pq drawing buffer, still behind a flag in some builds), and the float16 buffer below.
const HDR = { mode: '' };
try { // FOV slider: degrees for a landscape screen, the upright view scales with it
  const f = Number(localStorage.getItem('slopcity.fov'));
  if (f >= 40 && f <= 95) fovMul = f / 52;
} catch (e) { /* private tab */ }
if (!/^[012]$/.test(asked || '')) try { ladder = Math.max(ladder, chipStart()); } catch (e) { report('chip', e); }
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1;
  const ratio = Math.min(devicePixelRatio || 1, MAX_RATIO[LADDER[ladder][0]]) * LADDER[ladder][1];
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  applyHdrBuffer();
  if (composer) { composer.setPixelRatio(ratio); composer.setSize(w, h); }
  camera.aspect = w / h;
  baseFov = (w < h ? 66 : 52) * fovMul; // upright phones need the wider angle to see the street at all
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));

function applyQuality() {
  const q = G.quality = LADDER[ladder][0];
  sun.castShadow = q > 0;
  [SHADOW_BOX, SHADOW_MAP] = q === 2 ? [100, 2048] : [60, 1280];
  if (sun.shadow.mapSize.x !== SHADOW_MAP || sun.shadow.camera.right !== SHADOW_BOX / 2) {
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP); sun.shadow.map?.dispose(); sun.shadow.map = null;
    const e = SHADOW_BOX / 2; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e }).updateProjectionMatrix();
  }
  renderer.shadowMap.autoUpdate = q === 2; // on 1 the frame loop refreshes the map every second frame
  lampPool.forEach((l, i) => { l.visible = q > 0 || i < 2; });
  if (q < 2 && composer) {
    composer.passes.forEach(p => p.dispose?.());
    composer.dispose();
    composer = null;
    setGamut(false);
    hdrOff();
  }
  resize();
}

// Wide-gamut output for the last step of the chain. Only where the display says it is P3 and
// the canvas can be tagged; a wrong tag would shift every colour, so it stays sRGB everywhere else.
function wideGamut() {
  try {
    const gl = renderer.getContext();
    if (!gl || !('drawingBufferColorSpace' in gl)) return false;
    if (new URL(location.href).searchParams.get('hdr') === '0') return false;
    return matchMedia('(color-gamut: p3)').matches;
  } catch (e) { return false; }
}
function setGamut(on) {
  try {
    const gl = renderer.getContext();
    if (gl && 'drawingBufferColorSpace' in gl && HDR.mode !== 'pq') gl.drawingBufferColorSpace = on ? 'display-p3' : 'srgb';
    G.hdr = !!on;
  } catch (e) { /* older canvas */ }
}
// Float16 drawing buffer: the PQ canvas stores real nits, so the default RGBA8 buffer would crush it.
function applyHdrBuffer() {
  if (HDR.mode !== 'pq') return;
  try {
    const gl = renderer.getContext();
    gl.drawingBufferStorage(gl.RGBA16F, gl.drawingBufferWidth, gl.drawingBufferHeight);
  } catch (e) { HDR.mode = ''; report('hdr', e); }
}
function hdrSetup() {
  try {
    const p = new URL(location.href).searchParams;
    if (p.get('hdr') === '0') return;
    const gl = renderer.getContext();
    if (!gl || typeof gl.drawingBufferStorage !== 'function' || !('drawingBufferColorSpace' in gl)) return;
    if (!matchMedia('(dynamic-range: high)').matches && p.get('hdr') !== '1') return;
    try { gl.drawingBufferColorSpace = 'rec2100-pq'; } catch (e) { return; } // older browsers throw on the enum
    if (gl.drawingBufferColorSpace !== 'rec2100-pq') return;
    if (!gl.getExtension('EXT_color_buffer_float')) { try { gl.drawingBufferColorSpace = 'srgb'; } catch (e) { /* older canvas */ } return; }
    HDR.mode = 'pq';
    applyHdrBuffer();
  } catch (e) { HDR.mode = ''; report('hdr', e); }
}
function hdrOff() {
  if (HDR.mode !== 'pq') return;
  try { renderer.getContext().drawingBufferColorSpace = 'srgb'; } catch (e) { /* older canvas */ }
  HDR.mode = '';
}

// The bloom, SSAO, SSR, wide-gamut and HDR files are only downloaded where the effect chain is used.
async function startBloom() {
  if (G.quality !== 2) return;
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { SSAOPass }, { SSRPass }, { P3Pass }, { HdrPass }] = await Promise.all([
      import('./EffectComposer.js'), import('./RenderPass.js'), import('./UnrealBloomPass.js'), import('./OutputPass.js'),
      import('./SSAOPass.js'), import('./SSRPass.js'), import('./P3Pass.js'), import('./HdrPass.js'),
    ]);
    if (G.quality !== 2) return;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(4, 4);
    const fx = {};
    const c = new EffectComposer(renderer, rt);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new SSAOPass(camera, fx)); // ambient occlusion into the linear colour
    c.addPass(new SSRPass(camera, fx)); // wet-ground reflections on top of it
    const glow = new UnrealBloomPass(new THREE.Vector2(4, 4), LOOK.bloom, 0.55, 1); // its blur chain starts at half size
    c.addPass(glow); G.bloomPass = glow;
    if (HDR.mode === 'pq') c.addPass(new HdrPass());
    else {
      c.addPass(new OutputPass());
      if (wideGamut()) { c.addPass(new P3Pass()); setGamut(true); }
    }
    composer = c;
    resize();
  } catch (e) { report('bloom', e); }
}
hdrSetup();

let frames = 0, frameSum = 0, settle = 5;
// ponytail: a phone locked to 30 Hz by battery saver also walks down the ladder, compare with the display rate if that matters
function adaptQuality(raw) {
  if (raw > 0.25) return; // tab switch
  if (settle > 0) { settle -= raw; return; }
  frames++;
  frameSum += raw;
  if (frameSum < 2) return;
  const mean = frameSum / frames;
  frames = frameSum = 0;
  if (mean <= 0.0225) return;
  settle = 2;
  // Some sharpness goes first, then the crowd shrinks, and the plainest graphics come last. Two steps at once under 28 FPS.
  for (let n = mean > 0.035 ? 2 : 1; n--;) if (ladder < 3 || (!(G.crowd > 2) && ladder < LADDER.length - 1)) { ladder++; applyQuality(); }
  else if (G.crowd > 1) G.crowd--;
}

// ---------- shared object ----------
const G = {
  scene, camera, renderer, time: 0, running: false, shake: 0, online: 1, name: 'SL-0P',
  player: {
    pos: new THREE.Vector3(8, 0, 8), h: 0, vel: new THREE.Vector3(), hp: 100, cash: 0, heat: 0,
    car: null, weapon: 0, dead: false, radius: 0.5,
  },
  input: { mx: 0, my: 0, lookDX: 0, lookDY: 0, fire: false, brake: false, enter: false, jump: false, next: false, horn: false },
  aim: { yaw: 0, pitch: -0.1 },
  remotes: new Map(), markers: new Map(), // markers: name -> { x, z, color }, goals on the small map
  quality: LADDER[ladder][0], lampPool,
};
const P = G.player, I = G.input;
applyQuality();

// ---------- time of day ----------
// One game day is 8 minutes: a long night and a short winter day. The city loads at sunset and the sun is up after about 4 minutes.
const DAY_SECONDS = 480;
let tod = 0.70; // 16:48, the last warm light on the snow
const PAL = {
  fogN: new THREE.Color(0x171b24), fogD: new THREE.Color(0xa9c2dc), fogG: new THREE.Color(0x8a5548),
  sunN: new THREE.Color(0xb4c6e4), sunD: new THREE.Color(0xfff1dc), sunG: new THREE.Color(0xff9a52),
  hemiN: new THREE.Color(0x67789a), hemiD: new THREE.Color(0x9cc4f2), gndN: new THREE.Color(0x4a3828), gndD: new THREE.Color(0x7d6f5c),
};
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let todSlow = 0;
function updateTod(dt) {
  tod = (tod + dt / DAY_SECONDS) % 1;
  const a = (tod - 0.29167) * Math.PI * 2 * 1.2, sy = Math.sin(a), sx = Math.cos(a); // 7:00 sunrise, 12:00 noon, 17:00 sunset
  const day = sm(-0.16, 0.22, sy); // a slow dusk and dawn, about 25 seconds of colour each
  const gold = Math.max(0, 1 - Math.abs(sy) / 0.34); // low sun: dawn and dusk
  // The one shadow light: the sun by day, the moon at night, always above the roofs enough to cast.
  sunDir.set(sx * 0.8, 0.42 + Math.abs(sy) * 0.55, 0.34).normalize(); // the sun arcs east to west, never so low that shadows get cut by the box
  sunRight.set(0, 1, 0).cross(sunDir).normalize();
  sunUp.crossVectors(sunDir, sunRight);
  G.sunDir = sunDir;
  sun.color.copy(PAL.sunN).lerp(PAL.sunD, day).lerp(PAL.sunG, gold * 0.7);
  sun.intensity = 0.95 + 4.6 * day; // night matches the look the city launched with
  hemi.color.copy(PAL.hemiN).lerp(PAL.hemiD, day);
  hemi.groundColor.copy(PAL.gndN).lerp(PAL.gndD, day);
  hemi.intensity = 0.75 - 0.15 * day; // by day the sky map does this work
  scene.environment = skies[Math.round(day * (skies.length - 1))] || null;
  scene.environmentIntensity = 0.75 + 0.2 * day;
  renderer.toneMappingExposure = 1.25 - 0.24 * day + 0.04 * gold;
  scene.fog.color.copy(G.world?.fog || PAL.fogN).lerp(PAL.fogD, day).lerp(PAL.fogG, gold * 0.55);
  scene.fog.near = 30 + 40 * day;
  scene.fog.far = 340 + 220 * day;
  const u = G.world?.sky?.material?.uniforms;
  if (u) { u.uDay.value = day; u.uGold.value = gold * (1 - day * 0.45); u.uSun.value.copy(sunDir); }
  if (G.world?.uLamp) G.world.uLamp.value = 1 - day * 0.92;
  G.tod = tod; G.dayK = day;
  if ((todSlow -= dt) <= 0) { // the HUD clock only needs half a second
    todSlow = 0.5;
    const h = Math.floor(tod * 24), m = Math.floor((tod * 24 - h) * 60);
    G.clock = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    if (G.bloomPass) G.bloomPass.strength = LOOK.bloom * (1 - 0.6 * day); // a daylit street does not need neon glow
  }
}
updateTod(0);

function sound(name, vol) { try { G.audio?.play?.(name, vol); } catch (e) { report('audio', e); } }

G.toast = t => { try { G.ui?.toast?.(t); } catch (e) { report('ui.toast', e); } };
G.setFov = v => {
  fovMul = Math.max(40, Math.min(95, Number(v) || 52)) / 52;
  baseFov = ((innerWidth || 1) < (innerHeight || 1) ? 66 : 52) * fovMul;
  try { resize(); } catch (e) { report('fov', e); }
};

let calm = 99; // seconds since the last crime
G.addHeat = n => {
  if (!(n > 0) || !G.running || P.dead || striking) return; // streak rewards do not call the police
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
G.hitRemote = (id, dmg, how) => { // how: 'car' or 'dogs', else the weapon in the hand. ponytail: a bomb that lands after SWAP counts for the new weapon
  const r = G.remotes.get(id);
  dmg = num(dmg);
  if (!r || r.safe || dmg <= 0) return; // safe: just respawned
  r.hp = Math.max(0, r.hp - dmg); // guess now, the next snapshot corrects it
  send({ t: 'hit', id, d: Math.round(dmg * 10) / 10, w: how || (striking ? 'strike' : P.weapon) });
  G.addHeat(0.08);
};

// ---------- fallback body, used only when humans.js fails to load ----------
const matBody = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
// Merge boxes [w,h,d, x,y,z, color] into one vertex-coloured geometry.
function boxes(parts) {
  const col = [], c = new THREE.Color();
  const geos = parts.map(([w, h, d, x, y, z, color]) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    c.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    return g;
  });
  return mergeGeometries(geos).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
}
const DARK = 0x2a3048;
// Index = skin id on the wire (server.js allows 0-10, an unknown id is clamped to the last outfit).
const SKINS = [
  ['ORANGE', 0xa8551f], ['HAZARD', 0xa8902a], ['CHROME', 0x8f979f], ['FROSTBITE', 0x5f8ea3], ['BLUE SCREEN', 0x1f3a78],
  ['RUST BUCKET', 0x6e3a22], ['ROSE', 0x94506a], ['DARK THEME', 0x23263a], ['GOLD TIER', 0x967634], ['ROOT ACCESS', 0x1d4a2b],
].map(([name, body]) => ({ name, body }));
G.skins = SKINS;
G.skin = 0;

function makeRobot(skin) {
  const root = new THREE.Group(), geos = [];
  const add = (parts, x, y, z) => {
    const m = new THREE.Mesh(boxes(parts), matBody);
    geos.push(m.geometry);
    m.position.set(x, y, z);
    m.castShadow = true;
    root.add(m);
    return m;
  };
  add([[0.46, 0.6, 0.26, 0, 1.12, 0, skin.body], [0.24, 0.28, 0.24, 0, 1.58, 0, 0x9a7a66], [0.26, 0.1, 0.26, 0, 1.72, 0, DARK]], 0, 0, 0);
  const arm = [[0.13, 0.56, 0.15, 0, -0.28, 0, skin.body]], leg = [[0.17, 0.82, 0.18, 0, -0.41, 0, DARK]];
  const armL = add(arm, 0.3, 1.4, 0), armR = add(arm, -0.3, 1.4, 0); // facing +z, the right hand is at -x
  const legL = add(leg, 0.12, 0.82, 0), legR = add(leg, -0.12, 0.82, 0);
  const hand = new THREE.Object3D();
  hand.position.y = -0.58;
  armR.add(hand);
  let phase = 0, fall = 0;
  return {
    root, hand,
    update(dt, s) {
      phase += s.speed * dt * 2.1;
      const w = Math.sin(phase) * Math.min(1, s.speed / 5) * 0.9;
      legL.rotation.x = s.air ? 0.5 : w;
      legR.rotation.x = s.air ? -0.4 : -w;
      armL.rotation.x = -w;
      const right = s.firing ? (s.weapon === 0 ? -1.5 + Math.sin(G.time * 12) : -1.5) : w * 0.7 - 0.2;
      armR.rotation.x += (right - armR.rotation.x) * ease(14, dt);
      fall += ((s.dead ? 1 : 0) - fall) * ease(6, dt);
      root.rotation.x = -fall * 1.5;
      root.position.y = fall * 0.15;
    },
    dispose() { root.removeFromParent(); geos.forEach(g => g.dispose()); },
  };
}

// ---------- held weapons: real sizes in metres, grip at the origin, front is +z, top is +y ----------
const STEEL = new THREE.MeshStandardMaterial({ color: 0x4a4d52, metalness: 0.9, roughness: 0.36 });
const POLYMER = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0, roughness: 0.62 });
const WOOD = new THREE.MeshStandardMaterial({ color: 0x5c4028, metalness: 0, roughness: 0.72 });
const ENAMEL = new THREE.MeshStandardMaterial({ color: 0x5b211a, metalness: 0.35, roughness: 0.48 });
const EMBER = new THREE.MeshStandardMaterial({ color: 0x1c0d06, emissive: 0xff6a1e, emissiveIntensity: 2.2 });
const FWD = Math.PI / 2;

function placed(g, x, y, z, rx) {
  g = g.index ? g.toNonIndexed() : g;
  return g.rotateX(rx).translate(x, y, z);
}
// Block with chamfered long edges, so the edges catch light like machined parts.
function slab(w, h, d, x, y, z, rx = 0) {
  const b = Math.min(w, h, d) * 0.16, a = w / 2 - b, c = h / 2 - b;
  const outline = new THREE.Shape([[-a, -c], [a, -c], [a, c], [-a, c]].map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(outline, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  return placed(g.translate(0, 0, b - d / 2), x, y, z, rx);
}
const tube = (r1, r2, len, x, y, z, rx = FWD) => placed(new THREE.CylinderGeometry(r1, r2, len, 14), x, y, z, rx);

const WEAPONS = [
  [ // heavy hammer
    [WOOD, tube(0.016, 0.019, 0.86, 0, 0, 0.3)],
    [POLYMER, tube(0.021, 0.021, 0.22, 0, 0, 0)],
    [STEEL, slab(0.064, 0.15, 0.064, 0, 0, 0.7), tube(0.037, 0.034, 0.035, 0, 0.088, 0.7, 0), tube(0.034, 0.037, 0.035, 0, -0.088, 0.7, 0)],
  ],
  [ // compact pistol
    [STEEL, slab(0.026, 0.031, 0.185, 0, 0.046, 0.055), tube(0.0075, 0.0075, 0.02, 0, 0.046, 0.155), slab(0.004, 0.007, 0.008, 0, 0.064, 0.135), slab(0.016, 0.007, 0.008, 0, 0.064, -0.028)],
    [POLYMER, slab(0.025, 0.022, 0.165, 0, 0.021, 0.05), slab(0.028, 0.11, 0.046, 0, -0.035, -0.012, 0.2), slab(0.009, 0.005, 0.05, 0, -0.014, 0.045), slab(0.009, 0.026, 0.005, 0, -0.001, 0.069)],
  ],
  [ // short automatic
    [STEEL, slab(0.042, 0.055, 0.27, 0, 0.05, 0.07), slab(0.02, 0.01, 0.23, 0, 0.083, 0.07), slab(0.024, 0.19, 0.036, 0, -0.085, 0.105, -0.09),
      tube(0.018, 0.018, 0.13, 0, 0.05, 0.265), tube(0.011, 0.011, 0.05, 0, 0.05, 0.35), tube(0.005, 0.005, 0.17, 0.017, 0.05, -0.14), tube(0.005, 0.005, 0.17, -0.017, 0.05, -0.14)],
    [POLYMER, slab(0.04, 0.036, 0.21, 0, 0.008, 0.06), slab(0.032, 0.1, 0.042, 0, -0.045, -0.014, 0.25), slab(0.03, 0.078, 0.032, 0, -0.01, 0.215), slab(0.042, 0.11, 0.016, 0, 0.03, -0.225)],
  ],
  [ // canister grenade
    [ENAMEL, tube(0.029, 0.029, 0.112, 0, 0, 0.02, 0)],
    [STEEL, tube(0.0305, 0.0305, 0.008, 0, 0.048, 0.02, 0), tube(0.0305, 0.0305, 0.008, 0, -0.048, 0.02, 0), tube(0.012, 0.014, 0.03, 0, 0.07, 0.02, 0),
      slab(0.012, 0.1, 0.004, 0, 0.034, 0.054), placed(new THREE.TorusGeometry(0.012, 0.0018, 6, 14), 0.022, 0.076, 0.02, 0)],
  ],
  [ // flame tool
    [STEEL, tube(0.011, 0.011, 0.5, 0, 0.035, 0.28), tube(0.031, 0.021, 0.11, 0, 0.035, 0.57), tube(0.043, 0.043, 0.012, 0, -0.045, 0.235), tube(0.014, 0.014, 0.03, 0, -0.045, 0.27)],
    [ENAMEL, tube(0.042, 0.042, 0.2, 0, -0.045, 0.14)],
    [POLYMER, slab(0.03, 0.03, 0.17, 0, 0.03, 0.02), slab(0.03, 0.11, 0.042, 0, -0.035, -0.03, 0.22), slab(0.036, 0.05, 0.05, 0, 0.01, 0.13)],
    [EMBER, tube(0.02, 0.02, 0.006, 0, 0.035, 0.618)],
  ],
  [ // phone with a bad battery
    [POLYMER, slab(0.078, 0.158, 0.011, 0, 0.03, 0.03)],
    [EMBER, slab(0.05, 0.004, 0.012, 0, -0.03, 0.03)],
  ],
  [ // coal mortar: short wide tube on a wooden stock
    [STEEL, tube(0.05, 0.055, 0.42, 0, 0.05, 0.18), tube(0.064, 0.064, 0.05, 0, 0.05, 0.4), tube(0.03, 0.03, 0.03, 0, 0.05, 0.435)],
    [POLYMER, slab(0.06, 0.08, 0.16, 0, 0.02, -0.06), slab(0.05, 0.12, 0.05, 0, -0.05, -0.02, 0.22)],
    [EMBER, tube(0.045, 0.045, 0.004, 0, 0.05, 0.425)],
  ],
  [ // candy cane rifle: long barrel, red and white stripes on the shroud
    [STEEL, tube(0.012, 0.014, 0.62, 0, 0.05, 0.22), slab(0.035, 0.06, 0.3, 0, 0.04, 0.02), tube(0.02, 0.02, 0.05, 0, 0.05, 0.54)],
    [WOOD, slab(0.04, 0.11, 0.3, 0, -0.01, -0.16, 0.12), slab(0.04, 0.09, 0.06, 0, 0.02, 0.24)],
    [ENAMEL, slab(0.03, 0.03, 0.2, 0, 0.085, 0.06), tube(0.017, 0.017, 0.04, 0, 0.05, 0.35)],
  ],
  [ // pump shotgun
    [STEEL, tube(0.0125, 0.0125, 0.52, 0, 0.055, 0.33), tube(0.0105, 0.0105, 0.42, 0, 0.026, 0.28), slab(0.034, 0.062, 0.2, 0, 0.035, 0.0)],
    [WOOD, slab(0.036, 0.036, 0.16, 0, 0.022, 0.27), slab(0.03, 0.07, 0.2, 0, -0.005, -0.18, 0.18), slab(0.028, 0.09, 0.042, 0, -0.035, -0.06, 0.3)],
  ],
  [ // long rifle with a scope
    [STEEL, tube(0.0095, 0.0115, 0.62, 0, 0.05, 0.46), tube(0.017, 0.017, 0.07, 0, 0.05, 0.79), slab(0.036, 0.055, 0.28, 0, 0.042, 0.04), tube(0.019, 0.019, 0.2, 0, 0.108, 0.05), tube(0.026, 0.02, 0.05, 0, 0.108, 0.17), slab(0.012, 0.03, 0.02, 0, 0.082, 0.0), slab(0.012, 0.03, 0.02, 0, 0.082, 0.1)],
    [POLYMER, slab(0.034, 0.04, 0.26, 0, 0.022, 0.25), slab(0.03, 0.085, 0.24, 0, 0.01, -0.2, 0.08), slab(0.028, 0.1, 0.042, 0, -0.035, -0.04, 0.25), slab(0.024, 0.08, 0.05, 0, -0.02, 0.09)],
    [EMBER, tube(0.02, 0.02, 0.003, 0, 0.108, 0.196)],
  ],
  [ // rocket tube
    [ENAMEL, tube(0.05, 0.05, 0.78, 0, 0.09, 0.1), tube(0.066, 0.05, 0.09, 0, 0.09, 0.52)],
    [STEEL, tube(0.05, 0.068, 0.1, 0, 0.09, -0.33), tube(0.053, 0.053, 0.02, 0, 0.09, 0.28), tube(0.053, 0.053, 0.02, 0, 0.09, -0.1), slab(0.02, 0.05, 0.06, 0.06, 0.13, 0.12)],
    [POLYMER, slab(0.028, 0.1, 0.042, 0, -0.01, -0.01, 0.2), slab(0.028, 0.09, 0.038, 0, 0, 0.22, 0.05)],
    [EMBER, tube(0.004, 0.036, 0.1, 0, 0.09, 0.57)],
  ],
].map(parts => {
  const group = new THREE.Group();
  for (const [mat, ...geos] of parts) group.add(new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat));
  return group;
});

// Pictures for the weapon menu: every model is drawn once into a small image.
const weaponPics = [];
G.weaponPic = i => {
  if (weaponPics[i] || !WEAPONS[i]) return weaponPics[i];
  const W = 240, H = 130, rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), room = new THREE.Scene(), g = WEAPONS[i].clone(), key = new THREE.DirectionalLight(0xfff0dc, 4);
  key.position.set(-3, 4, 1);
  room.environment = scene.environment;
  room.add(g, key, new THREE.HemisphereLight(0xffffff, 0x505a68, 2.5));
  const box = new THREE.Box3().setFromObject(g), mid = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const half = Math.max(s.z * 0.56, s.y * 0.62 * W / H), cam = new THREE.OrthographicCamera(-half, half, half * H / W, -half * H / W, 0.01, 10);
  cam.position.set(mid.x - 3, mid.y + 0.7, mid.z + 0.6); cam.lookAt(mid); // muzzle to the right
  const alpha = renderer.getClearAlpha(), px = new Uint8Array(W * H * 4);
  try {
    renderer.setClearAlpha(0); renderer.setRenderTarget(rt); renderer.render(room, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  } finally { renderer.setRenderTarget(null); renderer.setClearAlpha(alpha); rt.dispose(); }
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'), out = x.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let q = 0; q < W * 4; q++) { // upside down and linear light
    const v = px[(H - 1 - y) * W * 4 + q];
    out.data[y * W * 4 + q] = q % 4 === 3 ? v : 255 * Math.pow(v / 255, 1 / 2.2);
  }
  x.putImageData(out, 0, 0);
  return weaponPics[i] = c.toDataURL();
};
G.selectWeapon = i => {
  const w = G.combat?.weapons?.[i];
  if (!w || P.dead) return;
  if (w.ammo < 1) return G.toast(w.name + ': no ammo');
  if (P.car && (i === 0 || i === 4)) return G.toast('Not in a car');
  P.weapon = i; if (P.car) G.toast(w.name); // on foot ui.js shows it
};

// ---------- bodies: one person plus the weapon in the right hand ----------
function findHand(human) {
  if (human.hand?.isObject3D) return human.hand;
  let hand = null;
  human.root.traverse(o => {
    if (!hand && /(righthand|handr|rhand|handright|rightwrist|wristr)$/.test(o.name.toLowerCase().replace(/[^a-z]/g, ''))) hand = o;
  });
  return hand;
}

function makeBody(outfit, seed) {
  let human = null;
  if (G.humans) { try { human = G.humans.make({ outfit, kind: 'player', seed }); } catch (e) { report('humans.make', e); } }
  if (!human?.root) human = makeRobot(SKINS[outfit] || SKINS[0]);
  const holder = new THREE.Group();
  holder.add(human.root);
  return { holder, human, hand: findHand(human), gun: null, gunId: -1, detail: -1 };
}
function dropBody(b) {
  b.holder.removeFromParent();
  b.human.root.removeFromParent();
  try { b.human.dispose?.(); } catch (e) { report('humans.dispose', e); }
}

const pose = { speed: 0, air: false, firing: false, weapon: 0, dead: false, aimPitch: 0 };
const vHand = new THREE.Vector3(), vArm = new THREE.Vector3(), vUp = new THREE.Vector3(), ORIGIN = new THREE.Vector3(), mLook = new THREE.Matrix4();

function animateBody(b, dt, detail) {
  if (b.detail !== detail) { b.detail = detail; b.human.setDetail?.(detail); }
  b.human.update(dt, pose);
  if (b.gunId !== pose.weapon) {
    b.gunId = pose.weapon;
    b.gun?.removeFromParent();
    b.gun = (WEAPONS[pose.weapon] || WEAPONS[0]).clone(); // geometry and materials stay shared
    b.gun.traverse(o => { o.castShadow = b === hero; });
    b.holder.add(b.gun);
  }
  b.gun.visible = detail > 0;
  if (!b.gun.visible) return;
  // The weapon follows the wrist and the forearm line, so it fits any skeleton whatever its bone axes are.
  if (b.hand?.parent) {
    b.holder.worldToLocal(b.hand.getWorldPosition(vHand));
    b.holder.worldToLocal(b.hand.parent.getWorldPosition(vArm));
    vArm.subVectors(vHand, vArm);
    if (vArm.lengthSq() < 1e-6) vArm.set(0, -1, 0);
    vArm.normalize();
  } else { vHand.set(-0.24, 1.1, 0.34); vArm.set(0, 0, 1); }
  b.gun.position.copy(vHand).addScaledVector(vArm, 0.07);
  if (pose.weapon === 0) { // the handle stands across the forearm
    const c = Math.cos(1.3), s = Math.sin(1.3);
    vArm.set(vArm.x, vArm.y * c + vArm.z * s, vArm.z * c - vArm.y * s);
  } else { // a raised arm points the weapon where the player aims
    const t = THREE.MathUtils.smoothstep(vArm.z, 0.3, 0.8);
    vArm.lerp(vUp.set(0, Math.sin(pose.aimPitch), Math.cos(pose.aimPitch)), t);
  }
  vUp.set(0, vArm.z, -vArm.y);
  b.gun.quaternion.setFromRotationMatrix(mLook.lookAt(vArm, ORIGIN, vUp));
}

let hero = null; // made by G.start with the chosen outfit

// ---------- player ----------
let wallTold = -9;
G.sendDamage = (x, z, nx, nz, f) => { // only walls this player broke; traffic is different on every phone
  if (!G.blasting && (!P.car || Math.hypot(x - P.pos.x, z - P.pos.z) > 8) || G.time - wallTold < 0.12) return;
  wallTold = G.time;
  send({ t: 'dmg', x: +x.toFixed(2), z: +z.toFixed(2), nx, nz, f: +f.toFixed(1) });
};
function placeOnSidewalk(near, minD, maxD) {
  let s = null;
  if (!near) { near = { x: 0, z: 0 }; minD = 0; maxD = 110; }
  try {
    s = G.world?.sidewalkPoint?.(near, minD, maxD);
  } catch (e) { report('world.sidewalkPoint', e); }
  P.pos.set(num(s?.x, 8), 0, num(s?.z, 8));
  P.vel.set(0, 0, 0);
}

// Getting in and out is only drawn: the car obeys at once, the body follows in car coordinates (side, forward).
const boarding = { t: 1, walk: 0.3, side: 0, fwd: 0, door: 1, out: 0 };
function board(v) {
  const dx = P.pos.x - v.pos.x, dz = P.pos.z - v.pos.z, s = Math.sin(v.h), c = Math.cos(v.h), b = boarding;
  b.side = dx * c - dz * s; b.fwd = dx * s + dz * c; b.door = b.side < 0 ? -1 : 1; b.t = 0;
  b.walk = clamp(Math.hypot(b.side - b.door * ((v.halfW || 1) + 0.3), b.fwd) / 7, 0.08, 0.5);
}
function drawBoarding(v, dt) {
  const b = boarding, W = (v.halfW || 1) + 0.3, s = Math.sin(v.h), c = Math.cos(v.h);
  b.t += dt;
  const a = clamp(b.t / b.walk, 0, 1), k = THREE.MathUtils.smoothstep(b.t - b.walk, 0, 0.35);
  const side = (b.side + (b.door * W - b.side) * a) * (1 - k) + b.door * 0.36 * k, fwd = b.fwd * (1 - a);
  hero.holder.position.set(v.pos.x + c * side + s * fwd, -0.45 * k, v.pos.z - s * side + c * fwd); // sinks into the seat
  const face = a < 1 ? Math.atan2(c * (b.door * W - b.side) - s * b.fwd, -s * (b.door * W - b.side) - c * b.fwd) : v.h;
  bodyH = wrap(bodyH + wrap(face - bodyH) * ease(16, dt));
  hero.holder.rotation.y = bodyH;
  hero.holder.visible = true;
  pose.speed = a < 1 ? 5 : 0.8; pose.air = pose.firing = pose.dead = false; pose.weapon = P.weapon; pose.aimPitch = 0;
  animateBody(hero, dt, G.quality ? 2 : 1);
}
function enterCar() {
  let v = null;
  try {
    v = G.vehicles?.nearest?.(P.pos, 4.5);
    if (!v || v.dead) return G.toast('No car in range. Legs still work.');
    G.vehicles.takeOver(v);
    board(v);
    P.car = v;
    P.vel.set(0, 0, 0);
    // Sit facing the bonnet: the head, the aim and the camera all follow the car.
    P.h = wrap(v.h);
    G.aim.yaw = wrap(v.h);
    if (G.firstPerson) G.aim.pitch = -0.07;
    carH = v.h;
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
  if (!P.dead && !v.dead) { boarding.out = 0.4; boarding.side = v.pos.x; boarding.fwd = v.pos.z; }
}

// Kill streaks: kills within 4 s of each other are one multikill, the streak ends when you die.
const MULTI = ['DOUBLE KILL', 'TRIPLE KILL', 'MULTI KILL', 'MEGA KILL', 'ULTRA KILL', 'MASS DELETE'];
const refill = () => { for (const w of G.combat?.weapons || []) w.ammo = w.max; };
const STREAKS = [ // kills without dying, title, reward
  [5, 'KILLING SPREE', '+$100', () => G.addCash(100)],
  [10, 'UNSTOPPABLE', 'Full health', () => { P.hp = 100; }],
  [15, 'AIR STRIKE', 'Look at the target', airStrike],
  [20, 'DOG PACK', 'Players first', () => { G.dogs?.release(P.pos.x, P.pos.z); send({ t: 'fx', k: 'dogs', x: round(P.pos.x), z: round(P.pos.z) }); }],
  [25, 'ROOT ACCESS', 'Full ammo', refill],
  [35, 'DRONE SWARM', '14 drones pick their own targets', droneSwarm],
  [50, 'KERNEL PANIC', '+$1000', () => G.addCash(1000)],
  [100, 'KILL -9 EVERYTHING', 'Full health, full ammo, +$5000', () => { P.hp = 100; refill(); G.addCash(5000); }],
];
// Strikes from above. Their kills give points but do not feed the streak, or one strike would pay for the next.
const strikes = []; // { at: game time, x, z, r, dmg } or { at, run }
let striking = false;
G.asReward = fn => { striking = true; try { fn(); } finally { striking = false; } };
const missile = (x, z) => G.combat?.tracer?.({ x: x - 9, y: 45, z: z - 9 }, { x, y: 0.2, z }, 0xff8a38);
function airStrike() {
  strikes.push({ at: G.time + 1.4, run() {
    const s = Math.sin(G.aim.yaw), c = Math.cos(G.aim.yaw);
    for (let i = 0; i < 8; i++) strikes.push({ at: G.time + 0.3 + i * 0.15, x: P.pos.x + s * (20 + i * 8) + Math.random() * 6 - 3, z: P.pos.z + c * (20 + i * 8) + Math.random() * 6 - 3, r: 7, dmg: 110 });
  } });
}
function droneSwarm() {
  for (let i = 0; i < 14; i++) strikes.push({ at: G.time + 1.2 + i * 0.7, run() {
    const near = o => { const d = Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z); return d > 9 && d < 50; }; // never on your own feet
    const rivals = [...G.remotes.values()].filter(r => r.hp > 0 && !r.safe && near(r));
    const all = rivals.length ? rivals : (G.people?.list || []).filter(p => !p.dead && near(p)), t = all.length && pick(all);
    if (t) strikes.push({ at: G.time, x: t.pos.x, z: t.pos.z, r: 4, dmg: 70 });
  } });
}
function updateStrikes() {
  for (let i = strikes.length - 1; i >= 0; i--) {
    const s = strikes[i];
    if (s.at > G.time) continue;
    strikes.splice(i, 1);
    if (s.run) { s.run(); continue; }
    missile(s.x, s.z);
    send({ t: 'fx', k: 'blast', x: round(s.x), z: round(s.z), r: s.r }); // the others see it too
    G.asReward(() => G.combat?.blast?.(s.x, 0.4, s.z, s.r, s.dmg, true));
  }
}
let streak = 0, multi = 0, multiAt = -9, shown = 0, victim = null;
G.addKill = name => {
  if (P.dead || striking) return;
  multi = G.time - multiAt < 4 ? multi + 1 : 1;
  multiAt = G.time;
  streak++;
  if (name) victim = name;
};
function showKills() { // once per frame, a bomb can kill twenty at the same moment
  if (streak === shown) return;
  const won = STREAKS.filter(s => s[0] > shown && s[0] <= streak), rank = won[won.length - 1], name = victim;
  shown = streak;
  victim = null;
  for (const s of won) s[3]();
  const title = rank ? rank[1] : multi > 1 ? MULTI[Math.min(multi, MULTI.length + 1) - 2] : name ? 'PLAYER DOWN' : null;
  if (!title) return;
  G.ui?.streak?.(title, [name, multi > 2 && multi + ' at once', rank?.[2], 'Streak ' + streak].filter(Boolean).join('  \u00b7  '), rank ? 3 : Math.min(3, multi - 1));
  sound('multi', 0.5 + Math.min(multi, 8) * 0.06);
}

const LAST_WORDS = [
  'Your process exited with code 137. The OOM killer says hi.',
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
  if (streak > 4) why = (why ? why + '\n' : '') + 'Streak lost: ' + streak;
  streak = multi = shown = 0;
  victim = null;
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
  P.npcKills = 0; // the score is per life
  regenWait = 0;
  lastBy = null;
  for (const w of G.combat?.weapons || []) w.ammo = w.max;
  const rivals = [...G.remotes.values()].filter(r => r.pos && r.hp > 0); // come back near a real player when there is one
  placeOnSidewalk(rivals.length ? pick(rivals).pos : P.pos, 30, 80);
  try { G.people?.clearLaw?.(); } catch (e) { report('people.clearLaw', e); }
  try { G.ui?.death?.(null); } catch (e) { report('ui.death', e); }
  G.toast(fee ? 'Restarted from backup. Backup fee: $' + fee : 'Restarted from backup. It was free, like you.');
}

function nextWeapon() {
  const list = G.combat?.weapons;
  if (!list?.length) return;
  for (let k = 1; k <= list.length; k++) {
    const i = (P.weapon + k) % list.length;
    if (list[i].ammo > 0 && !(P.car && (i === 0 || i === 4))) { P.weapon = i; break; } // no hammer and no flames in a car
  }
  if (P.car) G.toast(list[P.weapon].name);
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

let turning = false, stepPhase = 0, landDip = 0, bodyH = 0, aimHold = 0;
function walk(dt) {
  let mx = num(I.mx), my = num(I.my);
  const len = Math.min(1, Math.hypot(mx, my)), moving = len > 0.08;
  if (moving) { const l = Math.hypot(mx, my); mx /= l; my /= l; } else mx = my = 0;
  aimHold = I.fire ? 0.7 : Math.max(0, aimHold - dt);
  let top = len > 0.8 ? 6.6 : 1 + len * 2.6; // stick past 80% is a sprint
  if (aimHold > 0) top = Math.min(top, 4.4);
  const s = Math.sin(G.aim.yaw), c = Math.cos(G.aim.yaw);
  const ground = P.pos.y <= 0.001 && P.vel.y <= 0;
  const k = ease(ground ? (moving ? 5 : 8) : 1.2, dt);
  P.vel.x += ((s * my - c * mx) * top - P.vel.x) * k;
  P.vel.z += ((c * my + s * mx) * top - P.vel.z) * k;
  if (ground) {
    P.pos.y = 0;
    P.vel.y = I.jump ? 4.7 : 0;
  } else P.vel.y -= 15 * (G.grav || 1) * dt;
  const px = P.pos.x, pz = P.pos.z;
  P.pos.addScaledVector(P.vel, dt);
  if (P.pos.y < 0) { landDip = Math.min(0.14, -P.vel.y * 0.025); P.pos.y = 0; P.vel.y = 0; sound('step', 0.4); }
  pushOutOfCar();
  G.world?.collide?.(P.pos, P.radius);
  // A wall takes the speed away, so nobody sprints on the spot.
  if (dt > 0.001) {
    const ax = (P.pos.x - px) / dt, az = (P.pos.z - pz) / dt;
    if (Math.hypot(ax, az) < Math.hypot(P.vel.x, P.vel.z)) { P.vel.x = ax; P.vel.z = az; }
  }

  const speed = Math.hypot(P.vel.x, P.vel.z), off = wrap(G.aim.yaw - P.h);
  if (aimHold > 0) { turning = false; P.h += off * ease(14, dt); }
  else if (speed > 0.4) {
    turning = false;
    P.h += clamp(wrap(Math.atan2(P.vel.x, P.vel.z) - P.h) * ease(9, dt), -7 * dt, 7 * dt);
  } else { // standing: the feet follow only when the look goes far to the side
    if (Math.abs(off) > 1.15) turning = true; else if (Math.abs(off) < 0.08) turning = false;
    if (turning) P.h += clamp(off * ease(6, dt), -3.2 * dt, 3.2 * dt);
  }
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
  if (P.car) {
    const v = P.car;
    if (hero && boarding.t < boarding.walk + 0.35) return drawBoarding(v, dt);
    if (hero) hero.holder.visible = false;
    bodyH = v.h;
    return;
  }
  if (!hero) return;
  bodyH = wrap(bodyH + wrap(P.h - bodyH) * ease(18, dt)); // auto-aim snaps P.h, the body should not
  hero.holder.visible = camDist > 0.7; // the camera is inside the head when backed into a wall
  hero.holder.position.copy(P.pos);
  if (boarding.out > 0) { // climbs out from the seat
    boarding.out -= dt;
    const k = THREE.MathUtils.smoothstep(boarding.out, 0, 0.4);
    hero.holder.position.x += (boarding.side - P.pos.x) * k;
    hero.holder.position.z += (boarding.fwd - P.pos.z) * k;
    hero.holder.position.y -= 0.45 * k;
  }
  hero.holder.rotation.y = bodyH;
  const run = Math.hypot(P.vel.x, P.vel.z), air = P.pos.y > 0.05;
  const speed = P.dead ? 0 : turning ? Math.max(run, 0.7) : run;
  pose.speed = speed;
  pose.air = air;
  pose.firing = !P.dead && (P.weapon ? aimHold > 0 : I.fire); // a gun stays up between taps, the hammer swings only on the button
  pose.weapon = P.weapon;
  pose.dead = P.dead;
  pose.aimPitch = G.aim.pitch;
  animateBody(hero, dt, G.quality ? 2 : 1);
  if (air || speed < 0.3) return;
  const before = Math.floor(stepPhase);
  stepPhase += speed * dt / (0.5 + speed * 0.16); // longer strides when running
  if (Math.floor(stepPhase) !== before) sound('step', 0.07 + speed * 0.025);
}

// ---------- camera ----------
const lag = new THREE.Vector3(), camLast = new THREE.Vector3();
const sway = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
let carH = null, camDist = 3, camY = 0, shoulder = 0.5, bob = 0, lookIdle = 0;
// First person: the held weapon hangs on the camera.
let viewGun = null, viewId = -1;
scene.add(camera);
function drawViewGun(on) {
  if (on && viewId !== P.weapon) {
    viewGun?.removeFromParent();
    viewId = P.weapon;
    viewGun = (WEAPONS[viewId] || WEAPONS[0]).clone();
    viewGun.rotation.order = 'YXZ';
    camera.add(viewGun);
  }
  if (!viewGun) return;
  viewGun.visible = on;
  if (!on) return;
  const hammer = P.weapon === 0, wave = I.fire ? Math.sin(G.time * (hammer ? 12 : 40)) : 0;
  viewGun.position.set(0.17, -0.2 + Math.sin(stepPhase * Math.PI) * 0.008 * bob, hammer ? -0.42 : -0.4 + wave * 0.012);
  viewGun.rotation.set(hammer ? -0.95 + wave * 0.7 : 0, Math.PI, 0);
}
function updateCamera(dt) {
  const time = G.time;
  if (!G.running) {
    const a = time * 0.03;
    camera.position.set(Math.sin(a) * 150, 58 + Math.sin(time * 0.11) * 8, Math.cos(a) * 150);
    camera.lookAt(0, 16, 0);
    return;
  }
  const aim = G.aim, v = P.car, dx = num(I.lookDX), dy = num(I.lookDY);
  const speed = v ? Math.abs(num(v.speed)) : Math.hypot(P.vel.x, P.vel.z);
  const seated = !!v && !!G.firstPerson && !P.dead; // the head turns with the car
  if (seated && carH !== null) aim.yaw += wrap(v.h - carH);
  carH = seated ? v.h : null;
  aim.yaw -= dx * 0.0046;
  aim.pitch = clamp(aim.pitch - dy * 0.0036, -1.1, 0.6);
  lookIdle = dx || dy ? 0 : lookIdle + dt;
  if (!I.fire && !P.dead) {
    if (v && lookIdle > 0.4 && speed > 2) {
      const k = ease(7, dt); // the view turns with the car
      aim.yaw += wrap(v.h - aim.yaw) * k;
      aim.pitch += ((seated ? -0.07 : -0.17) - aim.pitch) * k * 0.6;
    } else if (!v && lookIdle > 0.6) aim.yaw -= num(I.mx) * 0.8 * dt;
  }
  aim.yaw = wrap(aim.yaw);

  // The camera trails the motion a little. Getting in or out of a car glides, a respawn cuts.
  camLast.subVectors(P.pos, camLast);
  const jump = camLast.length();
  if (jump > 9) { lag.set(0, 0, 0); camY = P.pos.y; } else if (jump > 2.5) lag.add(camLast);
  camLast.copy(P.pos);
  const follow = ease(5, dt), trail = v ? num(v.speed) * 0.045 : 0.06;
  lag.x += ((v ? Math.sin(v.h) : P.vel.x) * trail - lag.x) * follow;
  lag.z += ((v ? Math.cos(v.h) : P.vel.z) * trail - lag.z) * follow;
  camY += (P.pos.y - camY) * ease(9, dt);
  landDip *= Math.exp(-7 * dt);

  const cp = Math.cos(aim.pitch), fx = Math.sin(aim.yaw) * cp, fy = Math.sin(aim.pitch), fz = Math.cos(aim.yaw) * cp;
  const rx = -Math.cos(aim.yaw), rz = Math.sin(aim.yaw); // right hand side
  const upright = camera.aspect < 1;
  let side = v ? 0 : upright ? 0.32 : 0.52;
  let want = v ? 4.6 + (v.halfL || 2.2) * 0.8 : aimHold > 0 ? 2.3 : upright ? 3.4 : 2.9;
  const line = (r, d) => G.world?.lineBlocked?.(P.pos.x, P.pos.z, P.pos.x + rx * r - fx * d, P.pos.z + rz * r - fz * d);
  if (side && line(side + 0.25, 0)) side = 0;
  shoulder += (side - shoulder) * ease(side < shoulder ? 14 : 5, dt);
  const hit = line(shoulder, want + 0.35);
  if (hit) {
    let lo = 0.35, hi = want;
    for (let n = 0; n < 6; n++) { const mid = (lo + hi) / 2; if (line(shoulder, mid + 0.35)) hi = mid; else lo = mid; }
    want = lo;
  }
  camDist = hit && want < camDist ? want : camDist + (want - camDist) * ease(4, dt);
  const eyes = !!G.firstPerson && !P.dead; // first person; the death view stays outside
  if (eyes) { camDist = shoulder = 0; lag.set(0, 0, 0); }

  bob += ((v || P.pos.y > 0.05 || P.dead ? 0 : clamp(speed / 6, 0, 1)) - bob) * ease(6, dt);
  const stride = Math.sin(stepPhase * Math.PI), bobX = stride * 0.02 * bob * sway, bobY = (Math.abs(stride) - 0.5) * 0.045 * bob * sway;
  G.shake = Math.min(1.6, num(G.shake)) * Math.exp(-5 * dt);
  if (G.shake < 0.004) G.shake = 0;
  const q = G.shake * 0.22, tilt = shoulder + bobX;
  const height = (v ? 1.75 + (v.halfL || 2.2) * 0.12 : P.dead ? 1.1 : 1.6) + camY + bobY - landDip;
  camera.position.set(
    P.pos.x - lag.x + rx * tilt - fx * camDist + (Math.random() - 0.5) * q,
    Math.max(0.35, height - fy * camDist) + (Math.random() - 0.5) * q,
    P.pos.z - lag.z + rz * tilt - fz * camDist + (Math.random() - 0.5) * q,
  );
  if (seated) G.cockpit?.seat(v, camera.position); else G.cockpit?.leave();
  // Handheld: slow uneven drift, a bit stronger at speed.
  const hand = sway * (0.0016 + Math.min(0.0024, speed * 0.0002));
  const yaw = aim.yaw + (Math.sin(time * 0.83) + Math.sin(time * 2.17 + 1) * 0.45) * hand;
  const pitch = aim.pitch + (Math.sin(time * 1.07 + 2) + Math.sin(time * 2.6) * 0.4) * hand;
  const o = camera.position, pc = Math.cos(pitch);
  camera.lookAt(o.x + Math.sin(yaw) * pc, o.y + Math.sin(pitch), o.z + Math.cos(yaw) * pc);
  camera.rotateZ(Math.sin(time * 0.61) * hand * 1.4 + stride * 0.0025 * bob * sway + (Math.random() - 0.5) * q * 0.05);

  drawViewGun(eyes && !v);

  const fov = baseFov + (eyes ? 12 : 0) + (v ? Math.min(11, speed * 0.26) + (v.nosOn ? 9 : 0) : aimHold > 0 ? (P.weapon === 9 ? -26 : -4) : bob * 3);
  if (Math.abs(fov - camera.fov) > 0.05) {
    camera.fov += (fov - camera.fov) * ease(4, dt);
    camera.updateProjectionMatrix();
  }
}

// ---------- network ----------
let ws = null, myId = null, retry = 500, sendWait = 0, snapNo = 0, wish = '', heard = 0, lost = false, again = 0, tab = Math.random().toString(36).slice(2);
try { tab = sessionStorage['slopcity.tab'] ||= tab; } catch { /* a new key on every load */ } // tells the server that an old line belongs to this tab
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
const round = v => Math.round(num(v) * 100) / 100;

function connect() {
  let sock;
  try { sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
  catch (e) { report('net', e); return; } // bad origin (file://), stay offline
  ws = sock;
  heard = performance.now();
  wish ||= String(G.name || 'SL-0P').slice(0, 16); // the wanted name, also after the server gave out a number
  sock.onopen = () => {
    send({ t: 'join', name: wish, skin: G.skin, key: tab });
  };
  sock.onmessage = e => { heard = performance.now(); try { receive(JSON.parse(e.data)); } catch (err) { report('net', err); } };
  sock.onclose = () => {
    if (ws !== sock) return; // an old line that was already replaced
    ws = null;
    if (!lost) { lost = true; G.toast('Connection lost. Reconnecting...'); }
    myId = null;
    G.online = 1;
    for (const id of [...G.remotes.keys()]) dropRemote(id);
    again = setTimeout(connect, retry + Math.random() * 300);
    retry = Math.min(5000, retry * 1.6);
  };
}
// A phone that slept or changed from wifi to mobile keeps a dead line open: 6 s of silence means dial again.
function redial() {
  if (!G.running || document.hidden) return;
  const old = ws;
  if (old && performance.now() - heard < 6000) return;
  clearTimeout(again); retry = 500;
  if (old) { old.onclose(); clearTimeout(again); try { old.close(); } catch { /* already gone */ } }
  connect();
}
let tick = 0;
setInterval(() => {
  const now = performance.now();
  if (now - tick > 4000) heard = Math.max(heard, now - 3000); // this phone was busy or asleep, the waiting messages come first
  tick = now;
  if (ws) redial();
}, 2000);
addEventListener('online', redial);
addEventListener('pageshow', redial);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (ws) heard = Math.max(heard, performance.now() - 4500); redial(); } });
// The server was restarted, often for a new version: load it and go on at the same place. Once per version.
async function update() {
  try {
    const v = (await (await fetch('./', { cache: 'no-store' })).text()).match(/main\.js(\?v=\w+)/)?.[1];
    if (!v || !version || v === version || sessionStorage.getItem('slopcity.tried') === v) return;
    sessionStorage.setItem('slopcity.tried', v);
    sessionStorage.setItem('slopcity.back', JSON.stringify({ t: Date.now(), name: wish, skin: G.skin, cash: P.cash, x: P.pos.x, z: P.pos.z, yaw: G.aim.yaw, weapon: P.weapon }));
    location.reload();
  } catch { /* stay on this version */ }
}

function receive(m) {
  if (m.t === 'you') {
    myId = m.id;
    dropRemote(myId);
    retry = 500;
    if (lost) { lost = false; G.toast('Back online'); update(); }
    if (m.n && m.n !== G.name) {
      if (m.n !== wish) G.toast('That name is taken. You are ' + String(m.n).slice(0, 16) + ' now.');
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
    G.hurtPlayer(clamp(num(m.d), 0, 100), G.remotes.get(m.from)?.name || 'another player');
  } else if (m.t === 'kill') {
    const loot = clamp(num(m.cash), 0, 1000);
    G.addCash(loot);
    G.addKill(String(m.n).slice(0, 16));
    sound('pickup', 0.8);
    G.toast('You killed ' + String(m.n).slice(0, 16) + '. +$' + loot + (m.streak > 1 ? ', streak ' + num(m.streak) : ''));
  } else if (m.t === 'dmg') G.world?.damage?.(num(m.x), num(m.z), num(m.nx), num(m.nz), num(m.f), true);
  else if (m.t === 'fx' && m.id !== myId) { // a streak reward of somebody else, only the picture and the sound
    const x = num(m.x), z = num(m.z);
    if (m.k === 'dogs') G.dogs?.release(x, z, m.id);
    else { missile(x, z); G.combat?.blast?.(x, 0.4, z, clamp(num(m.r), 2, 8), 0, false); }
  }
  else if (m.t === 'board') G.board = Array.isArray(m.b) ? m.b : [];
  else if (m.t === 'feed') G.ui?.feed?.(String(m.m).slice(0, 140), typeof m.k === 'string' && typeof m.v === 'string' ? m : null);
  else if (m.t === 'left') dropRemote(m.id);
}

const PAINTS = [0x1b1d21, 0x8d9297, 0xd9dcde, 0x5b1216, 0x17263d, 0x35423a, 0x5f6468, 0x6e5a3c];
function hashOf(id) {
  let n = 7;
  for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return n;
}

function drawTag(r) {
  const g = r.tagCanvas.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.font = '600 28px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(8,10,14,.75)';
  g.strokeText(r.name, 128, 32, 240);
  g.fillStyle = '#e8ebef';
  g.fillText(r.name, 128, 32, 240);
  r.tag.material.map.needsUpdate = true;
}

function updateRemote(s) {
  let r = G.remotes.get(s.id);
  const x = num(s.x), y = num(s.y), z = num(s.z), h = num(s.h), name = String(s.n || 'nobody').slice(0, 16);
  if (!r) {
    const hash = hashOf(s.id), tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 64;
    const map = new THREE.CanvasTexture(tagCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    r = {
      name: '', pos: new THREE.Vector3(x, y, z), h, hp: 100, inCar: false, weapon: 0, cash: 0, seen: 0,
      from: new THREE.Vector3(x, y, z), to: new THREE.Vector3(x, y, z), fromH: h, toH: h, t: 0, speed: 0,
      kind: null, carMesh: null, tint: PAINTS[hash % PAINTS.length], tagCanvas, body: makeBody(clamp(num(s.k) | 0, 0, G.skins.length - 1), hash), root: new THREE.Group(),
      tag: new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })),
    };
    r.tag.scale.set(1.6, 0.4, 1);
    r.root.add(r.body.holder, r.tag);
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
    r.body.holder.visible = !r.carMesh;
    r.tag.position.y = r.carMesh ? 3 : 2.1;
  }
  if (!r.tag.position.y) r.tag.position.y = 2.1;
}

function dropRemote(id) {
  const r = G.remotes.get(id);
  if (!r) return;
  G.remotes.delete(id);
  r.root.removeFromParent();
  r.carMesh?.removeFromParent();
  dropBody(r.body);
  r.tag.material.map.dispose();
  r.tag.material.dispose();
}

function updateNet(dt) {
  for (const r of G.remotes.values()) {
    r.t = Math.min(1, r.t + dt * 10); // snapshots come every 100 ms
    r.pos.lerpVectors(r.from, r.to, r.t);
    r.h = r.fromH + wrap(r.toH - r.fromH) * r.t;
    r.root.position.copy(r.pos);
    r.root.rotation.y = r.h; // turns the car or the person, a sprite does not care
    const d = r.pos.distanceTo(camera.position);
    r.root.visible = d < 160;
    r.tag.visible = d < 60;
    if (r.carMesh || !r.root.visible) continue;
    r.pace = num(r.pace) + (r.speed - num(r.pace)) * ease(10, dt); // network speed is jumpy
    pose.speed = r.pace < 0.15 ? 0 : r.pace;
    pose.air = r.pos.y > 0.15;
    pose.firing = false;
    pose.weapon = r.weapon;
    pose.dead = r.hp <= 0;
    pose.aimPitch = 0;
    try { animateBody(r.body, dt, d < 18 && G.quality ? 2 : d < 45 ? 1 : 0); } catch (e) { report('humans.update', e); }
  }
  sendWait -= dt;
  if (sendWait > 0 || !G.running) return;
  sendWait = 0.1;
  send({
    t: 's', x: round(P.pos.x), y: round(P.pos.y), z: round(P.pos.z), h: round(P.h), hp: Math.round(P.hp),
    car: P.car ? P.car.kind : null, w: P.weapon, cash: P.cash, nk: P.npcKills || 0,
  });
}

// ---------- start (called by the PLAY button) ----------
function stayAwake() { if (G.running && !document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); } // the lock ends when the tab is hidden
document.addEventListener('visibilitychange', stayAwake);
G.start = () => {
  if (G.running) return;
  G.running = true;
  settle = 3; // the first seconds compile shaders, do not judge them
  stayAwake();
  hero = makeBody(G.skin, 1);
  scene.add(hero.holder);
  placeOnSidewalk();
  P.hp = 100;
  const b = G.comeBack; // set by ui.js after an update
  if (b) {
    P.cash = num(b.cash); P.weapon = G.combat?.weapons?.[b.weapon] ? b.weapon : 1; G.aim.yaw = num(b.yaw);
    if (!G.world?.blocked?.(num(b.x), num(b.z), 0.6)) P.pos.set(num(b.x), 0, num(b.z));
  }
  bodyH = P.h = G.aim.yaw;
  connect();
  G.toast('You are ' + String(G.name).slice(0, 16) + '. A script has your job now. Take the city.');
};

// ---------- boot ----------
const FACTORIES = [
  ['humans', 'loadHumans'], ['world', 'createWorld'], ['vehicles', 'createVehicles'], ['people', 'createPeople'],
  ['combat', 'createCombat'], ['ui', 'createUI'], ['weather', 'createWeather'], ['dogs', 'createDogs'], ['cockpit', 'createCockpit'],
  ['pizza', 'createPizza'], ['xmas', 'createXmas'], ['radio', 'createRadio'], ['events', 'createEvents'], ['zones', 'createZones'], ['polish', 'createPolish'],
];
const version = new URL(import.meta.url).search; // the ?v= of main.js also refreshes the siblings
const files = FACTORIES.map(([name]) => import('./' + name + '.js' + version)); // download together, start in order
files.forEach(f => f.catch(() => {}));
for (let i = 0; i < FACTORIES.length; i++) {
  const [name, factory] = FACTORIES[i];
  try {
    const made = await (await files[i])[factory](G);
    G[name] ??= made; // loadHumans sets G.humans itself
    if (name === 'humans' && G.humans?.OUTFITS?.length) G.skins = G.humans.OUTFITS.map(o => ({ body: 0x3b4048, ...o })); // body: swatch colour for the title screen
  } catch (e) { report(name, e); }
  if (name === 'world') {
    placeOnSidewalk();
    // Main light belongs to this file. A second sky light would wash the night out.
    const extra = [];
    scene.traverse(o => { if ((o.isDirectionalLight || o.isHemisphereLight || o.isAmbientLight) && o !== sun && o !== hemi) extra.push(o); });
    extra.forEach(o => o.removeFromParent());
  }
}
startBloom();
G.booted = true;

function step(name, fn, dt) { try { fn(dt); } catch (e) { report(name, e); } }
function stepModule(name, dt) { try { G[name]?.update?.(dt); } catch (e) { report(name + '.update', e); } }

let last = performance.now(), frameNo = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.max(0, (now - last) / 1000), dt = Math.min(raw, 0.05);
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
  step('tod', updateTod, dt);
  step('lights', updateLights, dt);
  stepModule('world', dt);
  stepModule('weather', dt);
  stepModule('dogs', dt);
  stepModule('pizza', dt);
  stepModule('xmas', dt);
  stepModule('radio', dt);
  stepModule('events', dt);
  stepModule('zones', dt);
  stepModule('polish', dt);
  stepModule('combat', dt);
  step('kills', showKills, dt);
  step('strikes', updateStrikes, dt);
  stepModule('ui', dt);
  if (G.quality === 1) renderer.shadowMap.needsUpdate = ++frameNo % 2 === 1;
  step('mirrors', () => G.cockpit?.mirrors(renderer), dt);
  try { if (composer) composer.render(dt); else renderer.render(scene, camera); } catch (e) { report('render', e); composer = null; }
  step('quality', adaptQuality, raw);
  I.enter = I.jump = I.next = I.horn = false;
  I.lookDX = I.lookDY = 0;
}
requestAnimationFrame(frame);
