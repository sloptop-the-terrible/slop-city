// Realistic street people, built in code. One SkinnedMesh and one shared material per person = one draw call.
// Facing +z, left is +x, right hand is at -x. All bones have identity rest rotation.
import * as THREE from 'three';

const { sin, cos, abs, min, max, PI, exp, floor, round, hypot } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gs = (d, s) => exp(-d * d / (2 * s * s));
const rngOf = seed => { let s = (seed * 2654435761 + 1013904223) >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// ---------- noise ----------
const RND = (() => { const r = rngOf(7), a = new Float32Array(65536); for (let i = 0; i < 65536; i++) a[i] = r(); return a; })();
// value noise, repeating every px / py cells
function vn(x, y, px, py) {
  const xi = floor(x), yi = floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = RND[(y0 * 251 + x0) & 65535], b = RND[(y0 * 251 + x1) & 65535], c = RND[(y1 * 251 + x0) & 65535], d = RND[(y1 * 251 + x1) & 65535];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// ---------- texture layers: rgb = colour detail multiplied by the vertex colour, a = height ----------
const WOVEN = 0, DENIM = 1, KNIT = 2, SKIN = 3, FACE = 4, STUBBLE = 5, HAIR = 6, LEATHER = 7, NYLON = 8, PLAIN = 9, RAINBOW = 10, LAYERS = 11;
const TILE = [0.12, 0.13, 0.12, 0.12, 1, 1, 0.14, 0.2, 0.16, 0.3, 0.36]; // metres covered by one repeat
const BUMP = [0.0007, 0.0006, 0.0022, 0.0004, 0.0005, 0.0006, 0.0022, 0.0011, 0.0009, 0.0003, 0.0024]; // metres of relief
const STRIPES = [[150, 38, 36], [176, 92, 34], [178, 148, 52], [54, 112, 66], [44, 82, 142], [98, 58, 124]];
const FACE_TOP = 1.80, FACE_H = 0.28, FACE_ARC = 1.2 * PI;

function knit(u, v, cols, rows) {
  const c = u * cols, x = (c - floor(c)) * 2 - 1, r = v * rows + abs(x) * 0.75, f = (r - floor(r)) * 2 - 1;
  return clamp((1 - f * f * 0.8) * (1 - (abs(x) - 0.5) ** 2 * 3.2), 0, 1);
}
function faceTexel(u, v, stubble, out) {
  const ang = (u - 0.5) * FACE_ARC, x = sin(clamp(ang, -PI / 2, PI / 2)) * 0.0745, ax = abs(x), y = FACE_TOP - v * FACE_H, front = ss(1.7, 1.2, abs(ang));
  const pore = vn(u * 170, v * 170, 170, 170), blot = vn(u * 9, v * 9, 9, 9);
  let l = 0.86 + pore * 0.06 + blot * 0.06, r = 1, g = 1, b = 1, h = 0.45 + pore * 0.3;
  // cold cheeks, nose and ears
  const red = front * (gs(ax - 0.042, 0.016) * gs(y - 1.632, 0.016) + gs(ax, 0.012) * gs(y - 1.632, 0.01) * 0.9) * 0.8;
  g -= red * 0.17; b -= red * 0.14;
  // eye area and lash lines
  const ex = (ax - 0.032) / 0.0135, lidTop = 1.667 + 0.0062 * (1 - ex * ex), lidLow = 1.667 - 0.005 * (1 - ex * ex);
  l -= front * 0.16 * gs(ax - 0.03, 0.014) * gs(y - 1.664, 0.012);
  if (abs(ex) < 1.12 && front > 0) { l -= 0.55 * gs(y - lidTop, 0.0013) + 0.2 * gs(y - lidLow, 0.001); l -= 0.14 * gs(y - lidTop - 0.0055, 0.001); }
  // brows
  const bt = (ax - 0.014) / 0.036;
  if (bt > -0.1 && bt < 1.1) {
    const by = 1.6835 + 0.0055 * sin(clamp(bt, 0, 1) * 2.2), hair = 0.6 + 0.4 * vn(u * 230 + v * 90, v * 110, 230, 110);
    l -= front * 0.62 * hair * gs(y - by, 0.0032 * (1.15 - bt * 0.6)) * ss(-0.1, 0.12, bt) * ss(1.1, 0.75, bt);
  }
  // lips
  const lw = ax / 0.025;
  if (lw < 1) {
    const lip = ss(0.0085 * (1 - lw * lw) + 0.001, 0.004 * (1 - lw * lw), abs(y - 1.5945)) * front;
    g -= lip * 0.26; b -= lip * 0.2; l -= lip * 0.1 + front * 0.45 * gs(y - 1.5952, 0.0011);
  }
  l -= front * 0.5 * gs(ax - 0.0065, 0.0026) * gs(y - 1.6225, 0.0018); // nostrils
  l -= 0.07 * front * gs(ax - 0.027 - (1.625 - y) * 0.3, 0.0022) * ss(1.594, 1.605, y) * ss(1.632, 1.622, y);
  if (stubble) {
    const jaw = ss(1.632, 1.603, y - ss(0.02, 0.07, ax) * 0.03) * ss(1.532, 1.55, y) * ss(2, 1.6, abs(ang));
    const d = jaw * (1 - 0.7 * gs(ax, 0.02) * gs(y - 1.594, 0.006)) * (0.25 + 0.5 * vn(u * 256, v * 256, 256, 256));
    l -= d * 0.62; h += d * 0.3;
  }
  out[0] = l * r; out[1] = l * g; out[2] = l * b; out[3] = h;
}
function texel(k, u, v, o) {
  let l = 0.85, h = 0.5;
  const n1 = vn(u * 8, v * 8, 8, 8), n2 = vn(u * 64, v * 64, 64, 64);
  if (k === FACE || k === STUBBLE) return faceTexel(u, v, k === STUBBLE, o);
  if (k === WOVEN) { const a = sin(u * PI * 80), b = sin(v * PI * 80); h = 0.5 + 0.5 * (a * b > 0 ? abs(a) : -abs(b)) * 0.8; l = 0.74 + h * 0.14 + n2 * 0.1 + n1 * 0.05; }
  else if (k === DENIM) { const t = (u + v) * 44, f = t - floor(t); h = 1 - abs(f * 2 - 1); const fl = vn(u * 200, v * 40, 200, 40); l = 0.58 + h * 0.18 + fl * 0.22 + n1 * 0.08; }
  else if (k === KNIT) { h = knit(u, v, 14, 18); l = 0.5 + h * 0.4 + n2 * 0.1; }
  else if (k === SKIN) { h = vn(u * 120, v * 120, 120, 120); l = 0.84 + h * 0.07 + n1 * 0.08; o[0] = l; o[1] = l * (0.97 + n1 * 0.03); o[2] = l * 0.97; o[3] = h; return; }
  else if (k === HAIR) { h = vn(u * 128 + sin(v * 2 * PI) * 2, v * 3, 128, 3) * 0.6 + vn(u * 40 + sin(v * 2 * PI), v * 2, 40, 2) * 0.4; l = 0.35 + h * 0.65; }
  else if (k === LEATHER) { const a = 1 - abs(vn(u * 34, v * 34, 34, 34) * 2 - 1), b = 1 - abs(vn(u * 11 + 3, v * 11, 11, 11) * 2 - 1); h = 0.62 + 0.3 * vn(u * 100, v * 100, 100, 100) - 0.1 * a ** 6 - 0.2 * b ** 12; l = 0.7 + h * 0.14 + n1 * 0.14; }
  else if (k === NYLON) { const g = max(gs((u * 26) % 1 - 0.5, 0.06), gs((v * 26) % 1 - 0.5, 0.06)); h = 0.3 * g + 0.7 * vn(u * 7, v * 12, 7, 12); l = 0.82 + n2 * 0.05 + g * 0.05 + h * 0.06; }
  else if (k === PLAIN) { h = n2; l = 0.82 + n1 * 0.12 + n2 * 0.06; }
  else { // rainbow wool
    h = knit(u, v, 42, 54);
    const s = STRIPES[min(5, floor(v * 6))], q = 0.55 + h * 0.45 + n2 * 0.08;
    o[0] = s[0] / 200 * q; o[1] = s[1] / 200 * q; o[2] = s[2] / 200 * q; o[3] = h; return;
  }
  o[0] = o[1] = o[2] = l; o[3] = h;
}
function makeMaterial(S) {
  const data = new Uint8Array(S * S * 4 * LAYERS), o = [0, 0, 0, 0];
  let p = 0;
  for (let k = 0; k < LAYERS; k++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    texel(k, (x + 0.5) / S, (y + 0.5) / S, o);
    for (let i = 0; i < 4; i++) data[p++] = clamp(o[i], 0, 1) * 255;
  }
  const tex = new THREE.DataArrayTexture(data, S, S, LAYERS);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  // DoubleSide: hems, cuffs and hoods show their inside, and mirrored parts need no index flip.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uLay = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;\nvarying vec2 vTuv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat; vTuv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uLay;\nvarying vec4 vMat;\nvarying vec2 vTuv;\nvec4 layTex;\nfloat layH(vec2 p) { return texture(uLay, vec3(p, floor(vMat.x + 0.5))).a; }')
      .replace('#include <color_fragment>', '#include <color_fragment>\nlayTex = texture(uLay, vec3(vTuv, floor(vMat.x + 0.5)));\ndiffuseColor.rgb *= layTex.rgb * layTex.rgb * 1.3;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vMat.y * (1.12 - 0.24 * layTex.a), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMat.z;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec2 dh = vec2(layH(vTuv + dFdx(vTuv)), layH(vTuv + dFdy(vTuv))) - layTex.a;
  dh *= vMat.w;
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 bent = abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2);
  if (dot(bent, bent) > 1e-20) normal = normalize(bent);
}`);
  };
  mat.customProgramCacheKey = () => 'slop-human-1';
  return mat;
}

// The same people for the crowd: many bodies in one draw call. The vertex shader bends shoulders, elbows, hips and knees,
// aLegs = hip and knee left, hip and knee right, aArms = shoulder and elbow left, shoulder and elbow right (radians, forward is plus).
function makeCrowdMaterial(base) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    base.onBeforeCompile(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 skinIndex, skinWeight, aLegs, aArms;
vec3 rotX(vec3 v, float a) { float s = sin(a), c = cos(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 joint(float id, vec3 v, float w) { // w = 1 for a point, 0 for a direction
  float right = step(12.5, id), j = id - 8. * right, m = 1. - 2. * right;
  if (j < 5.5) return v;
  if (j < 8.5) {
    vec2 a = right > .5 ? aArms.zw : aArms.xy; vec3 s = vec3(.185 * m, 1.445, -.015) * w, e = vec3(.225 * m, 1.165, -.02) * w;
    if (j > 6.5) v = rotX(v - e, -a.y) + e;
    v -= s; v.xy = vec2(v.x - v.y * .1 * m, v.y + v.x * .1 * m);
    return rotX(v, -a.x) + s;
  }
  vec2 a = right > .5 ? aLegs.zw : aLegs.xy; vec3 h = vec3(.095 * m, .93, 0.) * w, k = vec3(.1 * m, .5, .005) * w, f = vec3(.1 * m, .085, -.02) * w;
  if (j > 10.5) v = rotX(v - f, (a.x - a.y) * .8) + f;
  if (j > 9.5) v = rotX(v - k, a.y) + k;
  return rotX(v - h, -a.x) + h;
}
vec3 posed(vec3 v, float w) {
  vec3 o = joint(skinIndex.x, v, w) * skinWeight.x;
  if (skinWeight.y > .01) o += joint(skinIndex.y, v, w) * skinWeight.y;
  if (skinWeight.z > .01) o += joint(skinIndex.z, v, w) * skinWeight.z;
  if (skinWeight.w > .01) o += joint(skinIndex.w, v, w) * skinWeight.w;
  return o;
}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = posed(objectNormal, 0.);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = posed(transformed, 1.);');
  };
  mat.customProgramCacheKey = () => 'slop-crowd-1';
  return mat;
}

// ---------- skeleton: [name, parent, x, y, z] in rest position ----------
const arm = (S, k) => [['clav' + S, 2, 0.03 * k, 1.44, -0.01], ['upperArm' + S, S === 'L' ? 5 : 13, 0.185 * k, 1.445, -0.015], ['foreArm' + S, S === 'L' ? 6 : 14, 0.225 * k, 1.165, -0.02], ['hand' + S, S === 'L' ? 7 : 15, 0.245 * k, 0.915, 0.008]];
const leg = (S, k) => [['thigh' + S, 0, 0.095 * k, 0.93, 0], ['shin' + S, S === 'L' ? 9 : 17, 0.1 * k, 0.5, 0.005], ['foot' + S, S === 'L' ? 10 : 18, 0.1 * k, 0.085, -0.02], ['toe' + S, S === 'L' ? 11 : 19, 0.105 * k, 0.03, 0.11]];
const BONES = [['hips', -1, 0, 0.97, 0], ['spine', 0, 0, 1.08, -0.005], ['chest', 1, 0, 1.24, -0.012], ['neck', 2, 0, 1.49, -0.018], ['head', 3, 0, 1.57, -0.008], ...arm('L', 1), ...leg('L', 1), ...arm('R', -1), ...leg('R', -1)];
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, CLAV = 5, UARM = 6, FARM = 7, HAND = 8, THIGH = 9, SHIN = 10, FOOT = 11, TOE = 12, RIGHT = 8; // + RIGHT = same bone on the right side
const INVERSES = BONES.map(b => new THREE.Matrix4().makeTranslation(-b[2], -b[3], -b[4]));

// ---------- skin weights: each function adds into acc for a rest position ----------
const acc = new Float32Array(BONES.length);
function wArm(x, y) { const e = ss(1.225, 1.105, y), w = ss(0.94, 0.89, y); acc[UARM] += 1 - e; acc[FARM] += e * (1 - w); acc[HAND] += e * w; }
function wLeg(x, y) { const h = ss(0.84, 1.0, y) * 0.65, k = ss(0.57, 0.43, y), f = ss(0.12, 0.06, y); acc[HIPS] += h; acc[THIGH] += (1 - h) * (1 - k); acc[SHIN] += (1 - h) * k * (1 - f); acc[FOOT] += (1 - h) * k * f; }
function wFoot(x, y, z) { const t = ss(0.085, 0.135, z), s = ss(0.08, 0.16, y) * (1 - t); acc[TOE] += t; acc[SHIN] += s; acc[FOOT] += 1 - t - s; }
function wTorso(x, y) {
  const a = ss(1.02, 1.14, y), b = ss(1.16, 1.32, y), n = ss(1.46, 1.53, y) * 0.8;
  const t = ss(0.98, 0.66, y) * 0.95, l = ss(-0.07, 0.07, x);
  const s = ss(0.09, 0.19, abs(x)) * ss(1.28, 1.42, y) * 0.45;
  acc[HIPS] += (1 - a) * (1 - t); acc[THIGH] += t * l; acc[THIGH + RIGHT] += t * (1 - l);
  acc[SPINE] += a * (1 - b); acc[CHEST] += b * (1 - n) * (1 - s); acc[NECK] += b * n; acc[x > 0 ? UARM : UARM + RIGHT] += b * (1 - n) * s;
}
function wHead(x, y) { const h = ss(1.52, 1.575, y), c = ss(1.51, 1.45, y); acc[HEAD] += h; acc[NECK] += (1 - h) * (1 - c); acc[CHEST] += (1 - h) * c; }
const wSkull = () => { acc[HEAD] += 1; };
const wHand = () => { acc[HAND] += 1; };

// ---------- surfaces: keys [y, half width, front, back, cx, cz], top to bottom ----------
const K = new Float32Array(6);
function key(keys, y) {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && y < keys[i + 1][0]) i++;
  const a = keys[max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[min(n - 1, i + 2)];
  const L = c[0] - b[0], t = clamp((y - b[0]) / L, 0, 1), t2 = t * t, t3 = t2 * t;
  for (let k = 1; k < 6; k++) {
    const bv = b[k] || 0, cv = c[k] || 0;
    const m0 = (cv - (a[k] || 0)) / (c[0] - a[0]) * L, m1 = ((d[k] || 0) - bv) / (d[0] - b[0]) * L;
    const v = (2 * t3 - 3 * t2 + 1) * bv + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * cv + (t3 - t2) * m1;
    K[k] = k < 4 ? max(0.0005, v) : v;
  }
}
const P = new Float32Array(3);
// a = 0 is the back, PI/2 is +x, PI is the front
function surface(keys, { e = 1, fold = 0, quilt = 0, seed = 0, creases = [], shape = null } = {}) {
  return (a, y, off) => {
    key(keys, y);
    const s = sin(a), c = -cos(a);
    let x = K[1] * Math.sign(s) * abs(s) ** e, z = (c > 0 ? K[2] : K[3]) * Math.sign(c) * abs(c) ** e;
    if (fold) { // cloth creases, deeper around elbows, knees and waist
      let amp = fold;
      for (const cy of creases) amp += fold * 2.2 * gs(y - cy, 0.05);
      const u = a / (2 * PI), r1 = 1 - abs(vn(u * 5 + y * 3, y * 17 + seed, 5, 97) * 2 - 1), r2 = 1 - abs(vn(u * 9 - y * 4, y * 31 + seed * 3, 9, 193) * 2 - 1);
      off += amp * (r1 * r1 * 1.3 + r2 * 0.5 - 0.7);
    }
    if (quilt) off += quilt * (abs(sin(y * PI / 0.085)) ** 0.55 - 0.4);
    if (off) { const l = hypot(x, z) || 1; x += x / l * off; z += z / l * off; }
    P[0] = K[4] + x; P[1] = y; P[2] = K[5] + z;
    shape?.(a, y);
  };
}

// ---------- geometry builder ----------
class Builder {
  constructor(q) { this.q = q; this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.si = []; this.sw = []; this.idx = []; }
  rows(y0, y1, n) { n = max(2, round(n * this.q)); return Array.from({ length: n + 1 }, (_, i) => y0 + (y1 - y0) * i / n); }
  // Skin a grid over a surface. xf rotates the part so its own y axis points to world +z, then moves it.
  loft(s, y, o) {
    const { a0 = 0, a1 = 2 * PI, off = 0, layer = WOVEN, color = 0x808080, rough = 0.85, metal = 0, w, shade, mirror = false, xf = null, front = 1, tuck = 0, faceUV = false, tint = null } = o;
    const full = a1 - a0 > 6.28, n = max(full ? 6 : 1, round(o.n * this.q)), base = this.pos.length / 3, c = new THREE.Color(color), c2 = new THREE.Color();
    const rows = tuck ? [...y, y[y.length - 1]] : y, tile = o.tile || TILE[layer], bump = o.bump ?? BUMP[layer];
    key(o.keys, y[floor(y.length / 2)]);
    const reps = full ? max(1, round((K[1] * 2 + K[2] + K[3]) * 1.57 / tile)) : (a1 - a0) * (K[1] + K[2]) / 2 / tile;
    for (let i = 0; i < rows.length; i++) for (let j = 0; j <= n; j++) {
      let t = j / n;
      if (front !== 1) { const u = t * 2 - 1; t = 0.5 + 0.5 * Math.sign(u) * abs(u) ** front; } // more columns at the front
      const a = a0 + (a1 - a0) * t, v = rows[i], d = (typeof off === 'function' ? off(a, v) : off) - (tuck && i === rows.length - 1 ? tuck : 0);
      s(a, v, d);
      let [x, yy, z] = P;
      if (xf) { const cy = yy; yy = -z + xf[1]; z = cy + xf[2]; x += xf[0]; }
      acc.fill(0); w(x, yy, z);
      if (mirror) x = -x;
      this.pos.push(x, yy, z);
      this.uv.push(faceUV ? clamp(0.5 + (a - PI) / FACE_ARC, 0.01, 0.99) : t * reps, faceUV ? (FACE_TOP - yy) / FACE_H : -v / tile);
      const k = (shade ? shade(a, v) : 1) * (tuck && i === rows.length - 1 ? 0.25 : 1), cc = tint ? c2.set(tint(i, v)) : c;
      this.col.push(cc.r * k, cc.g * k, cc.b * k);
      this.mat.push(layer, rough, metal, bump);
      let sum = 0;
      const bi = [0, 0, 0, 0], bw = [0, 0, 0, 0];
      for (let m = 0; m < 4; m++) {
        let best = 0;
        for (let b = 1; b < acc.length; b++) if (acc[b] > acc[best]) best = b;
        if (acc[best] <= 0) break;
        bw[m] = acc[best]; sum += acc[best]; acc[best] = 0;
        bi[m] = mirror && best >= CLAV ? (best < CLAV + RIGHT ? best + RIGHT : best - RIGHT) : best;
      }
      this.si.push(...bi); this.sw.push(...bw.map(q => q / (sum || 1)));
    }
    const W = n + 1, i0 = this.idx.length;
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) {
      const p = base + i * W + j;
      this.idx.push(p, p + 1, p + W, p + 1, p + W + 1, p + W);
    }
    this.normals(base, i0, full ? W : 0);
  }
  normals(base, i0, W) {
    const { pos, idx, nor } = this;
    nor.length = pos.length; nor.fill(0, base * 3);
    for (let i = i0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
    }
    if (W) for (let r = base; r + W <= pos.length / 3; r += W) for (let k = 0; k < 3; k++) { // close the seam
      const p = r * 3 + k, q = (r + W - 1) * 3 + k;
      nor[p] = nor[q] = nor[p] + nor[q];
    }
    for (let p = base * 3; p < nor.length; p += 3) { const l = hypot(nor[p], nor[p + 1], nor[p + 2]) || 1; nor[p] /= l; nor[p + 1] /= l; nor[p + 2] /= l; }
  }
  done() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2); f('color', this.col, 3); f('aMat', this.mat, 4); f('skinWeight', this.sw, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setIndex(this.idx);
    return g;
  }
}

// ---------- body measurements in metres, 1.78 m adult ----------
const TORSO = [[1.51, 0.064, 0.05, 0.068, 0, -0.015], [1.488, 0.1, 0.058, 0.08, 0, -0.012], [1.47, 0.142, 0.068, 0.09, 0, -0.006], [1.45, 0.17, 0.078, 0.098], [1.415, 0.176, 0.094, 0.108], [1.35, 0.182, 0.114, 0.116], [1.27, 0.175, 0.121, 0.112], [1.17, 0.158, 0.113, 0.1], [1.08, 0.151, 0.11, 0.1], [1.0, 0.163, 0.112, 0.112], [0.93, 0.174, 0.112, 0.122], [0.86, 0.176, 0.108, 0.118], [0.7, 0.186, 0.122, 0.128], [0.5, 0.2, 0.14, 0.145]];
const ARM = [[1.462, 0.004, 0.004, 0.004, 0.155, -0.013], [1.456, 0.028, 0.03, 0.03, 0.159, -0.013], [1.442, 0.044, 0.049, 0.049, 0.169, -0.014], [1.415, 0.055, 0.06, 0.06, 0.184, -0.015], [1.36, 0.053, 0.06, 0.059, 0.199, -0.016], [1.26, 0.046, 0.052, 0.052, 0.212, -0.018], [1.165, 0.042, 0.045, 0.047, 0.225, -0.02], [1.08, 0.043, 0.046, 0.043, 0.232, -0.014], [0.99, 0.036, 0.037, 0.036, 0.239, -0.003], [0.9, 0.031, 0.03, 0.03, 0.246, 0.009]];
const LEG = [[1.0, 0.078, 0.088, 0.1, 0.082, 0], [0.9, 0.09, 0.094, 0.106, 0.09, 0], [0.8, 0.087, 0.092, 0.093, 0.096, 0], [0.65, 0.073, 0.079, 0.077, 0.1, 0.003], [0.52, 0.061, 0.067, 0.063, 0.1, 0.006], [0.46, 0.059, 0.062, 0.065, 0.1, 0.002], [0.35, 0.058, 0.055, 0.072, 0.1, -0.007], [0.24, 0.054, 0.052, 0.061, 0.1, -0.012], [0.13, 0.056, 0.058, 0.06, 0.1, -0.014], [0.06, 0.058, 0.066, 0.06, 0.1, -0.012]];
// along the foot: [z, half width, down, up], centre 45 mm above the ground
const SHOE = [[0.193, 0.004, 0.012, 0.002], [0.185, 0.026, 0.032, 0.013], [0.16, 0.043, 0.041, 0.028], [0.115, 0.05, 0.042, 0.037], [0.06, 0.046, 0.042, 0.055], [0.01, 0.041, 0.042, 0.078], [-0.04, 0.039, 0.042, 0.085], [-0.072, 0.035, 0.042, 0.066], [-0.088, 0.006, 0.02, 0.02]];
const HEADK = [[1.787, 0.002, 0.003, 0.003, 0, -0.012], [1.78, 0.03, 0.036, 0.04, 0, -0.011], [1.765, 0.05, 0.06, 0.068, 0, -0.008], [1.74, 0.066, 0.078, 0.088, 0, -0.004], [1.705, 0.0745, 0.088, 0.098], [1.667, 0.0745, 0.089, 0.099], [1.635, 0.071, 0.088, 0.091], [1.61, 0.066, 0.087, 0.077], [1.585, 0.059, 0.086, 0.064], [1.566, 0.05, 0.081, 0.057], [1.553, 0.045, 0.066, 0.056, 0, -0.003], [1.54, 0.051, 0.046, 0.06, 0, -0.009], [1.5, 0.056, 0.047, 0.062, 0, -0.016], [1.44, 0.068, 0.052, 0.07, 0, -0.018]];
const PALM = [[0.93, 0.024, 0.028, 0.028, 0.245, 0.009], [0.905, 0.017, 0.031, 0.029, 0.246, 0.011], [0.87, 0.0155, 0.042, 0.038, 0.247, 0.013], [0.835, 0.013, 0.042, 0.038, 0.245, 0.013], [0.82, 0.008, 0.036, 0.034, 0.243, 0.013]];

function faceShape(r, female) { // relief of the face, pushed along z on the front half
  const nose = 0.0195 + r() * 0.006, wide = 0.0095 + r() * 0.003, brow = female ? 0.002 : 0.0045 + r() * 0.002, chin = 0.003 + r() * 0.005, cheek = 0.002 + r() * 0.004, lips = 0.0035 + r() * 0.0025, jaw = female ? -0.003 : r() * 0.004;
  return (a, y) => {
    const f = ss(0.15, 0.5, -cos(a));
    P[0] += Math.sign(P[0]) * jaw * gs(y - 1.585, 0.018) * ss(0.02, 0.05, abs(P[0]));
    if (f <= 0) return;
    const x = P[0], ax = abs(x);
    const t = clamp((1.678 - y) / 0.046, 0, 1), under = ss(1.6175, 1.6265, y) * ss(1.69, 1.672, y);
    let d = nose * (0.22 + 0.78 * t) * gs(ax, 0.0055 + (wide - 0.0045) * t) * under;
    d += 0.0065 * gs(ax - 0.0115, 0.0042) * gs(y - 1.6275, 0.0048);
    d += brow * gs(y - 1.687, 0.007) * ss(0.056, 0.04, ax);
    d -= 0.011 * gs(ax - 0.032, 0.0135) * gs(y - 1.667, 0.0072);
    d -= 0.004 * gs(ax - 0.017, 0.006) * gs(y - 1.668, 0.009);
    d += cheek * gs(ax - 0.046, 0.013) * gs(y - 1.645, 0.011);
    d += lips * gs(ax, 0.015) * (gs(y - 1.5995, 0.0036) + 1.1 * gs(y - 1.5895, 0.004)) - 0.0022 * gs(ax, 0.02) * gs(y - 1.595, 0.0018);
    d -= 0.003 * gs(ax, 0.018) * gs(y - 1.579, 0.004);
    d += chin * gs(ax, 0.015) * gs(y - 1.565, 0.008);
    P[2] += d * f;
  };
}

// ---------- one dressed person ----------
const ORB = [[1, 0.02, 0.02, 0.02], [0.93, 0.37, 0.37, 0.37], [0.7, 0.714, 0.714, 0.714], [0, 1, 1, 1], [-0.7, 0.714, 0.714, 0.714], [-1, 0.02, 0.02, 0.02]];
const scaled = (keys, k) => keys.map(r => r.map(v => v * k));

function buildPerson(o, lod) {
  const q = [0.28, 0.5, 0.85][lod], B = new Builder(q), r = rngOf(o.seed), near = lod === 2, f = !!o.female;
  const skin = o.skin, t = o.top, sd = 3 + o.seed % 17;
  const torso = TORSO.map(([y, a, b, c, x = 0, z = 0]) => f
    ? [y, a * (y > 1.38 ? 0.92 : y > 1.12 ? 0.9 : y < 1.03 ? 1.03 : 0.93), b * (y > 1.12 && y < 1.2 ? 0.92 : 1) + 0.02 * gs(y - 1.31, 0.045), c, x, z] : [y, a, b, c, x, z]);

  // head, neck, eyes, ears
  const face = surface(HEADK, { shape: faceShape(r, f) }), skull = surface(HEADK), skinO = { layer: o.stubble ? STUBBLE : FACE, color: skin, rough: 0.56, keys: HEADK };
  B.loft(face, [...B.rows(1.787, 1.715, 9), ...B.rows(1.71, 1.548, 40), ...B.rows(1.54, 1.44, 6)], { ...skinO, n: 46, front: 1.35, w: wHead, faceUV: true, shade: (a, y) => 1 - 0.45 * ss(1.56, 1.535, y) * ss(-0.4, 0.4, -cos(a)) });
  for (const mirror of [false, true]) {
    const ek = scaled(ORB, 0.0119), er = [1, 0.985, 0.93, 0.9, 0.86, 0.6, 0.2, -0.4].map(v => v * 0.0119);
    B.loft(surface(ek), er, { keys: ek, n: lod ? 16 : 24, w: wSkull, xf: [0.0318, 1.667, 0.0632], mirror, layer: PLAIN, bump: 0, rough: 0.09, color: 0xffffff, tint: i => i < 2 ? 0x050505 : i < 4 ? o.eyes : 0xb9b0a8, shade: a => 1 - 0.35 * ss(0.2, 1, cos(a)) });
    if (!lod) continue; // no ears in the crowd
    const hk = [[1.683, 0.002, 0.004, 0.004, 0.077, -0.012], [1.678, 0.007, 0.012, 0.014, 0.078, -0.012], [1.662, 0.009, 0.014, 0.018, 0.079, -0.01], [1.645, 0.007, 0.01, 0.012, 0.076, -0.005], [1.632, 0.005, 0.006, 0.006, 0.073, -0.001], [1.627, 0.001, 0.002, 0.002, 0.072, 0]];
    B.loft(surface(hk), B.rows(1.683, 1.627, 9), { keys: hk, n: 12, w: wSkull, mirror, layer: SKIN, color: skin, rough: 0.55, shade: a => 0.95 - 0.35 * gs(a - 2.1, 0.5) });
  }

  // hair: the same skull pushed outwards inside the hairline and under the skin outside of it
  const side = a => ss(0.15, 0.75, -cos(a)); // 0 back and sides, 1 front
  if (o.hair !== 'bald') {
    const long = o.hair === 'long', len = long ? 1.45 : 1.575, thick = (long ? 0.015 : 0.009 + r() * 0.007) * (o.hat ? 0.45 : 1);
    const line = a => { const fr = side(a), sb = gs(abs(a - PI) - 1.45, 0.2); return (1 - fr) * (long ? len : 1.6 + 0.045 * ss(-0.5, 0.2, -cos(a))) + fr * 1.728 - (long ? 0 : sb * 0.012); };
    const hk = HEADK.map(k => long && k[0] < 1.62 ? [k[0], 0.07, 0.03, 0.09, 0, -0.012] : k);
    const cover = (a, y) => { const m = ss(line(a) - 0.008, line(a) + 0.01, y); const under = -0.007 - 0.02 * side(a); return under + m * (thick - under) + m * 0.006 * (vn(a / (2 * PI) * 14, y * 40, 14, 97) - 0.5) + m * thick * 0.7 * ss(1.72, 1.77, y); };
    B.loft(surface(hk), B.rows(1.7865, len, 26), { keys: hk, n: 36, front: 1.2, off: cover, w: long ? wHead : wSkull, layer: HAIR, color: o.hairColor, rough: 0.5 });
  }

  // headwear
  const hat = o.hat;
  if (hat) {
    const edge = a => hat.cap ? 1.705 : 1.677 + 0.03 * side(a);
    const hatO = { keys: HEADK, w: wSkull, layer: hat.layer ?? KNIT, color: hat.color, rough: 0.92 };
    B.loft(skull, B.rows(1.787, hat.cap ? 1.7 : 1.67, 16), { ...hatO, n: 32, off: (a, y) => { const m = ss(edge(a) - 0.004, edge(a) + 0.004, y); return m * (0.017 + 0.012 * ss(1.72, 1.785, y) + 0.003 * vn(a / (2 * PI) * 7, y * 30, 7, 97)) - (1 - m) * (0.006 + 0.02 * side(a)); } });
    if (hat.cap) {
      const vk = [[1.727, 0.082, 0.1, 0.1], [1.72, 0.086, 0.135, 0.1], [1.706, 0.08, 0.168, 0.1]];
      B.loft(surface(vk), B.rows(1.727, 1.706, 4), { ...hatO, keys: vk, n: 14, a0: PI - 1.05, a1: PI + 1.05, tuck: 0.004 });
      B.loft(skull, B.rows(1.733, 1.703, 2), { ...hatO, n: 32, off: 0.0205, color: hat.band ?? hat.color, layer: PLAIN, rough: 0.5 });
    } else B.loft((a, y, d) => skull(a, y + 0.028 * side(a), d), B.rows(1.712, 1.674, 6), { ...hatO, n: 32, off: (a, y) => 0.021 + 0.005 * sin(clamp((1.712 - y) / 0.038, 0, 1) * PI), tuck: 0.012 });
  }

  // hands
  const glove = o.gloves, handO = { w: wHand, layer: glove ? (o.gloveKnit ? KNIT : LEATHER) : SKIN, color: glove || skin, rough: glove ? 0.8 : 0.58 };
  const hg = glove ? 0.0025 : 0;
  for (const mirror of [false, true]) {
    B.loft(surface(PALM), B.rows(0.93, 0.82, 7), { ...handO, w: wArm, keys: PALM, n: 14, off: hg, mirror });
    if (near) {
      for (let i = 0; i < 4; i++) { // index finger first, curled a little more towards the small finger
        const z = 0.044 - i * 0.0205, L = [0.07, 0.078, 0.073, 0.058][i], y = 0.838, cu = 0.016 + i * 0.005, R = i === 3 ? 0.0072 : 0.0085;
        const k = [[y, R, R, R, 0.245, z], [y - L * 0.35, R, R, R, 0.243 - cu * 0.25, z], [y - L * 0.7, R * 0.9, R * 0.9, R * 0.9, 0.243 - cu, z], [y - L * 0.93, R * 0.75, R * 0.75, R * 0.75, 0.24 - cu * 1.7, z], [y - L, 0.001, 0.001, 0.001, 0.239 - cu * 1.9, z]];
        B.loft(surface(k), B.rows(y, y - L, 7), { ...handO, keys: k, n: 8, off: hg, mirror });
      }
      const k = [[0.9, 0.011, 0.013, 0.013, 0.24, 0.032], [0.87, 0.011, 0.012, 0.012, 0.234, 0.05], [0.845, 0.0095, 0.0095, 0.0095, 0.229, 0.06], [0.822, 0.007, 0.007, 0.007, 0.225, 0.064], [0.815, 0.001, 0.001, 0.001, 0.224, 0.064]];
      B.loft(surface(k), B.rows(0.9, 0.815, 7), { ...handO, keys: k, n: 8, off: hg, mirror });
    } else {
      const k = [[0.835, 0.012, 0.04, 0.036, 0.245, 0.013], [0.79, 0.013, 0.038, 0.034, 0.236, 0.013], [0.76, 0.009, 0.026, 0.026, 0.226, 0.012], [0.752, 0.001, 0.002, 0.002, 0.223, 0.012]];
      B.loft(surface(k), B.rows(0.835, 0.752, 4), { ...handO, keys: k, n: 10, mirror });
    }
  }

  // trousers
  const p = o.pants, fit = p.fit ?? 0.008, pantO = { layer: p.layer, color: p.color, rough: p.rough ?? 0.9 };
  const pelvis = surface(torso, { fold: 0.002, seed: sd });
  B.loft(pelvis, B.rows(1.06, 0.87, 7), { ...pantO, keys: torso, n: 26, off: 0.004, w: wTorso, shade: () => 0.8 });
  for (const mirror of [false, true]) {
    const s = surface(LEG, { fold: 0.0032, seed: sd + (mirror ? 9 : 0), creases: [0.5, 0.14, 0.86] });
    B.loft(s, B.rows(1.0, o.boots.high ? 0.17 : 0.075, 34), { ...pantO, keys: LEG, n: 22, off: (a, y) => fit * (1 + ss(0.5, 0.1, y) * 0.7) - 0.014 * ss(0.85, 0.92, y), w: wLeg, mirror, tuck: 0.012, shade: (a, y) => (0.72 + 0.28 * ss(0.9, 0.7, y)) * (1 - 0.4 * ss(0.26, 0.08, y)) }); // wet slush line at the bottom
    const bo = { w: wFoot, xf: [0.1, 0, 0], mirror, keys: SHOE };
    const lift = SHOE.map(k => [k[0], k[1], k[2], k[3], 0.0045 * ss(0, 0.15, k[0]), -0.045]);
    const shoe = surface(lift, { e: 0.8, fold: 0.0008, seed: sd });
    B.loft(shoe, B.rows(0.193, -0.088, 18), { ...bo, n: 20, layer: LEATHER, color: o.boots.color, rough: 0.55 });
    B.loft(shoe, B.rows(0.193, -0.088, 14), { ...bo, n: 8, a0: PI - 1.15, a1: PI + 1.15, off: 0.005, layer: PLAIN, color: o.boots.sole ?? 0x1b1a19, rough: 0.8 });
    if (near) for (let i = 0; i < 5; i++) B.loft(shoe, B.rows(0.088 - i * 0.017, 0.082 - i * 0.017, 2), { ...bo, n: 4, a0: -0.55, a1: 0.55, off: 0.0025, layer: WOVEN, color: 0x2a2622 });
    const sk = [[0.25, 0.052, 0.052, 0.062, 0.1, -0.014], [0.17, 0.045, 0.048, 0.053, 0.1, -0.016], [0.09, 0.043, 0.056, 0.05, 0.1, -0.018]];
    B.loft(surface(sk, { fold: 0.0015, seed: sd }), B.rows(o.boots.high ? 0.25 : 0.17, 0.09, 5), { layer: LEATHER, color: o.boots.color, rough: 0.55, keys: sk, n: 16, off: o.boots.high ? 0.012 : 0, w: wLeg, mirror });
  }

  // jacket or sweater
  const cut = t.cut ?? 0.02, hem = t.hem ?? 0.88, quilt = t.quilt || 0, topO = { layer: t.layer, color: t.color, rough: t.rough ?? 0.88, metal: t.metal ?? 0 };
  const coatK = torso.map(k => t.boxy && k[0] < 1.3 && k[0] > 0.9 ? [k[0], max(k[1], 0.168), max(k[2], 0.117), max(k[3], 0.112), k[4], k[5]] : k);
  const coat = surface(coatK, { fold: quilt ? 0.0015 : t.fold ?? 0.0035, quilt, seed: sd + 4, creases: [1.08] });
  const ease = (a, y) => cut * (0.35 + 0.65 * ss(1.5, 1.4, y)) + 0.02 * gs(y - 1.425, 0.035) * abs(sin(a)) ** 3 + 0.012 * ss(1, 0.9, y) + 0.045 * ss(0.9, 0.68, y); // the hem clears the hips, long coats flare, so a running leg stays inside
  const over = d => (a, y) => ease(a, y) + d;
  const coatShade = (a, y) => 1 - 0.3 * gs(abs(abs(a - PI) - PI / 2), 0.35) * ss(1.42, 1.3, y) * ss(0.85, 1.0, y);
  B.loft(coat, B.rows(1.507, hem, round((1.507 - hem) * 72)), { ...topO, keys: coatK, n: 40, off: ease, w: wTorso, tuck: 0.014, shade: coatShade });
  for (const mirror of [false, true]) {
    const sl = surface(ARM, { fold: quilt ? 0.0012 : t.fold ?? 0.0032, quilt: quilt * 0.8, seed: sd + (mirror ? 21 : 12), creases: [1.165, 0.95] });
    const so = (a, y) => cut * 0.62 * ss(1.462, 1.34, y) + 0.003;
    B.loft(sl, B.rows(1.462, 0.905, 42), { ...topO, color: t.sleeve ?? t.color, layer: t.sleeveLayer ?? t.layer, keys: ARM, n: 22, off: so, w: wArm, mirror, tuck: 0.012, shade: a => 1 - 0.22 * gs(a - 1.5 * PI, 0.8) });
    if (t.rib) B.loft(sl, B.rows(0.935, 0.895, 3), { layer: KNIT, color: t.rib, rough: 0.95, keys: ARM, n: 18, off: 0.006, w: wArm, mirror, tuck: 0.008 });
    if (t.armBand) B.loft(sl, B.rows(1.315, 1.27, 3), { layer: PLAIN, color: t.armBand, rough: 0.35, keys: ARM, n: 22, off: (a, y) => so(a, y) + 0.004, w: wArm, mirror });
    if (near && t.pockets) B.loft(coat, B.rows(1.02, 0.995, 2), { ...topO, keys: coatK, n: 6, a0: PI + 0.38, a1: PI + 0.95, off: over(0.006), w: wTorso, mirror, tuck: 0.006, shade: () => 0.8 });
  }
  if (t.rib) B.loft(coat, B.rows(hem + 0.05, hem - 0.006, 4), { layer: KNIT, color: t.rib, rough: 0.95, keys: coatK, n: 36, off: over(0.0035), w: wTorso, tuck: 0.02 });
  if (t.zip && lod) {
    B.loft(coat, B.rows(1.48, hem + 0.01, 34), { ...topO, keys: coatK, n: 4, a0: PI - 0.17, a1: PI + 0.17, off: over(0.0035), w: wTorso, shade: () => 0.86 });
    B.loft(coat, B.rows(1.49, hem + 0.01, 34), { layer: PLAIN, color: t.zip, metal: 0.8, rough: 0.35, keys: coatK, n: 2, a0: PI - 0.035, a1: PI + 0.035, off: over(0.0055), w: wTorso });
  }
  for (const [y0, y1, color, rough = 0.4] of t.bands || []) B.loft(coat, B.rows(y0, y1, 4), { layer: PLAIN, color, rough, keys: coatK, n: 40, off: over(0.0085), w: wTorso });
  if (t.vest) B.loft(coat, B.rows(1.488, 0.9, 40), { layer: NYLON, color: t.vest, rough: 0.7, keys: coatK, n: 40, off: (a, y) => ease(a, y) + 0.006 - 0.03 * ss(0.115, 0.16, abs(sin(a)) * 0.17) * ss(1.36, 1.42, y), w: wTorso, tuck: 0.01 });
  if (t.straps && lod) for (const mirror of [false, true]) B.loft(coat, B.rows(1.47, 1.0, 26), { layer: WOVEN, color: t.straps, rough: 0.8, keys: coatK, n: 2, a0: PI + 0.5, a1: PI + 0.68, off: over(0.006), w: wTorso, mirror });
  if (t.belt) {
    B.loft(coat, B.rows(1.035, 0.99, 3), { layer: LEATHER, color: 0x141414, rough: 0.5, keys: coatK, n: 36, off: over(0.009), w: wTorso, tuck: 0.008 });
    if (lod) for (const [a, d] of [[PI + 1.1, 0.035], [PI - 0.95, 0.028], [PI - 1.6, 0.03], [0.6, 0.03]]) B.loft(coat, [1.04, 1.035, 0.95, 0.945], { layer: LEATHER, color: 0x181818, rough: 0.55, keys: coatK, n: 6, a0: a - 0.17, a1: a + 0.17, off: (x, y) => ease(x, y) + (y > 1.037 || y < 0.947 || abs(x - a) > 0.15 ? 0.006 : d), w: wTorso });
  }

  // collar, scarf, hood
  const neckO = { w: wHead, rough: 0.93 };
  if (t.collar) {
    const k = [[1.565, 0.08, 0.075, 0.08, 0, -0.006], [1.53, 0.078, 0.07, 0.082, 0, -0.012], [1.47, 0.1, 0.072, 0.092, 0, -0.012]];
    B.loft(surface(k, { fold: 0.002, seed: sd, quilt: quilt * 0.6 }), B.rows(1.56, 1.47, 8), { ...topO, ...neckO, rough: topO.rough, keys: k, n: 30, a0: -PI + 0.24, a1: PI - 0.24, tint: t.collarColor ? () => t.collarColor : null });
  }
  if (o.scarf) {
    const k = [[1.572, 0.07, 0.066, 0.074, 0, -0.008], [1.557, 0.09, 0.09, 0.092, 0, -0.008], [1.53, 0.097, 0.1, 0.098, 0, -0.008], [1.508, 0.093, 0.094, 0.096, 0, -0.008], [1.485, 0.112, 0.108, 0.108, 0, -0.008], [1.455, 0.11, 0.1, 0.106, 0, -0.008], [1.44, 0.09, 0.08, 0.09, 0, -0.008]];
    B.loft(surface(k, { fold: 0.005, seed: sd }), B.rows(1.572, 1.44, 16), { ...neckO, keys: k, n: 32, layer: KNIT, color: o.scarf });
    B.loft(coat, B.rows(1.47, 1.12, 18), { ...neckO, w: wTorso, keys: coatK, n: 5, a0: PI + 0.12, a1: PI + 0.5, off: over(0.014), layer: KNIT, color: o.scarf, tuck: 0.012 });
  }
  if (o.hood) {
    const hc = o.hoodColor ?? t.color, hl = o.hoodLayer ?? t.layer, ho = { ...topO, ...neckO, rough: topO.rough, layer: hl, color: hc };
    if (o.hood === 'up') { // open at the face, resting on the shoulders
      const k = [[1.818, 0.004, 0.012, 0.03, 0, -0.045], [1.808, 0.046, 0.05, 0.075, 0, -0.038], [1.78, 0.08, 0.092, 0.108, 0, -0.024], [1.73, 0.102, 0.11, 0.134, 0, -0.012], [1.66, 0.106, 0.108, 0.138, 0, -0.01], [1.6, 0.098, 0.102, 0.118, 0, -0.01], [1.55, 0.094, 0.09, 0.106, 0, -0.012], [1.5, 0.122, 0.094, 0.118, 0, -0.012], [1.46, 0.162, 0.1, 0.128, 0, -0.01], [1.435, 0.18, 0.108, 0.132, 0, -0.008]];
      const hs = surface(k, { fold: 0.006, seed: sd, creases: [1.55] });
      const open = y => 0.9 * ss(1.79, 1.74, y) * ss(1.5, 1.58, y) + 0.02;
      B.loft((a, y, d) => hs(PI + (a - PI) * (PI - open(y)) / PI + Math.sign(a - PI) * open(y), y, d), B.rows(1.818, 1.435, 30), { ...ho, keys: k, n: 36, a0: PI + 0.0001, a1: 3 * PI - 0.0001, shade: () => 0.95 });
      if (lod) for (const mirror of [false, true]) B.loft((a, y, d) => hs(PI + open(y) + a, y, d), B.rows(1.79, 1.48, 24), { ...ho, keys: k, n: 3, a0: -0.02, a1: o.fur ? 0.3 : 0.12, off: o.fur ? (a, y) => 0.016 + 0.012 * vn(a * 40, y * 90, 97, 193) : 0.005, mirror, layer: o.fur ? HAIR : hl, color: o.fur || hc, rough: 0.95 });
    } else { // folded down on the back
      const k = [[1.555, 0.074, 0.05, 0.1, 0, -0.012], [1.54, 0.095, 0.068, 0.128, 0, -0.014], [1.5, 0.112, 0.082, 0.146, 0, -0.014], [1.45, 0.118, 0.08, 0.148, 0, -0.012], [1.4, 0.1, 0.07, 0.132, 0, -0.008]];
      B.loft(surface(k, { fold: 0.006, seed: sd }), B.rows(1.555, 1.4, 14), { ...ho, w: (x, y) => { acc[CHEST] += 0.75; acc[NECK] += 0.25; }, keys: k, n: 30, a0: -PI + 0.32, a1: PI - 0.32, tuck: 0.02 });
    }
  }
  return B.done();
}

// ---------- wardrobe ----------
const TONES = [0xd9a889, 0xc98f6d, 0xe0b498, 0xa8714e, 0x7a4c33, 0x553424, 0xcf9a78, 0x8b5a3c, 0x6b3f2a, 0x3d2416], HAIRS = [0x1a1310, 0x33211a, 0x4f3524, 0x7a5a38, 0x0f0d0d, 0x67605a], EYES = [0x3b2414, 0x4a5d66, 0x47502f, 0x2a1a10];
// Fixed tone per civilian look, so the street is an even mix: 6 light-to-medium, 8 brown to deep brown out of the 14.
const SKINS = [0xd9a889, 0x7a4c33, 0xe0b498, 0x553424, 0xa8714e, 0x6b3f2a, 0xcf9a78, 0x3d2416, 0xc98f6d, 0x7a4c33, 0x8b5a3c, 0x553424, 0xd9a889, 0x6b3f2a];
const JEANS = { layer: DENIM, color: 0x2f3e55 }, DARKJ = { layer: DENIM, color: 0x1e232c }, WORK = { layer: WOVEN, color: 0x33342f, fit: 0.013 }, BLACK = { layer: WOVEN, color: 0x17181a };
const base = { eyes: EYES[0], hairColor: HAIRS[1], skin: TONES[1], hair: 'short', boots: { color: 0x2b2019 } };
const LOOKS = [
  ['STREET ORANGE', 0x9c4a1d, { stubble: 1, hat: { color: 0x2b2d30 }, hood: 'down', hoodColor: 0x55585b, pants: DARKJ, boots: { color: 0x5b3b22, high: 1 }, top: { layer: WOVEN, color: 0x9c4a1d, rib: 0x24201e, zip: 0x9a9a9a, boxy: 1, pockets: 1 } }],
  ['HAZARD VEST', 0x9aa320, { skin: TONES[3], stubble: 1, hairColor: HAIRS[0], hat: { color: 0x25304a }, pants: WORK, gloves: 0x5b4a35, boots: { color: 0x4a3420, high: 1 }, top: { layer: WOVEN, color: 0x1f2838, collar: 1, boxy: 1, vest: 0xa4b01c, bands: [[1.2, 1.15, 0xc4c8cc], [1.06, 1.01, 0xc4c8cc]], armBand: 0xc4c8cc } }],
  ['SILVER PUFFER', 0x8b9198, { female: 1, skin: TONES[0], hair: 'long', hairColor: HAIRS[2], eyes: EYES[1], pants: BLACK, boots: { color: 0x151515 }, top: { layer: NYLON, color: 0x9298a0, rough: 0.36, metal: 0.35, quilt: 0.013, cut: 0.036, collar: 1, zip: 0x55585c, boxy: 1 } }],
  ['ICE PARKA', 0x7f97a3, { skin: TONES[2], hairColor: HAIRS[3], eyes: EYES[1], hood: 'up', fur: 0x9a8a76, pants: DARKJ, gloves: 0x20242a, boots: { color: 0x3a2c20, high: 1 }, top: { layer: WOVEN, color: 0x7f97a3, hem: 0.66, cut: 0.034, zip: 0x3c4146, pockets: 1, boxy: 1, rough: 0.8 } }],
  ['BLUE HOODIE', 0x23407a, { skin: TONES[4], hairColor: HAIRS[4], hood: 'up', pants: { layer: WOVEN, color: 0x3a3c40, fit: 0.014 }, boots: { color: 0x8a8a86, sole: 0xa9a9a4 }, top: { layer: WOVEN, color: 0x23407a, rib: 0x1d3566, fold: 0.0045, boxy: 1 } }],
  ['OLD LEATHER', 0x4a2d1c, { stubble: 1, hairColor: HAIRS[5], eyes: EYES[2], scarf: 0x3b3f3a, pants: JEANS, boots: { color: 0x261a13, high: 1 }, top: { layer: LEATHER, color: 0x4f301d, rough: 0.5, collar: 1, zip: 0x8f877a, pockets: 1, fold: 0.0045 } }],
  ['WOKE MODE', 0x8a4a6a, { female: 1, skin: TONES[6], hair: 'long', hairColor: 0x5c3a4c, eyes: EYES[2], pants: JEANS, scarf: 0xa39a8c, boots: { color: 0x5a2f24, high: 1 }, top: { layer: RAINBOW, color: 0xffffff, rib: 0x4a3a5a, cut: 0.024, boxy: 1, rough: 0.96 } }],
  ['ALL BLACK', 0x1b1c1f, { skin: TONES[5], hairColor: HAIRS[4], hat: { color: 0x141416 }, gloves: 0x121212, pants: BLACK, boots: { color: 0x101010, high: 1 }, scarf: 0x1d1d20, top: { layer: WOVEN, color: 0x1a1b1e, hem: 0.6, cut: 0.026, collar: 1, zip: 0x2a2a2a, pockets: 1 } }],
  ['GOLD JACKET', 0x8c6d2f, { skin: TONES[5], hairColor: HAIRS[4], pants: BLACK, boots: { color: 0x9c9a94, sole: 0xb4b2ac }, top: { layer: NYLON, color: 0xa07a30, rough: 0.33, metal: 0.55, rib: 0x1b1916, zip: 0xb09a60, boxy: 1, fold: 0.005 } }],
  ['ROOT ACCESS', 0x2c4030, { stubble: 1, eyes: EYES[2], hood: 'up', gloves: 0x181a18, pants: { layer: NYLON, color: 0x1d211f, fit: 0.016 }, boots: { color: 0x161716, high: 1 }, top: { layer: NYLON, color: 0x2c4030, rough: 0.55, hem: 0.8, cut: 0.028, zip: 0x5fae74, straps: 0x121412, pockets: 1 } }],
  ['SANTA CEO', 0x1b2a5c, { stubble: 1, hairColor: 0xd8d8d4, hat: { color: 0xa81c2a }, scarf: 0xb3202e, gloves: 0x141414, pants: BLACK, boots: { color: 0x101010 }, top: { layer: WOVEN, color: 0x1b2542, hem: 0.6, cut: 0.026, collar: 1, zip: 0x2a2826, pockets: 1 } }],
].map(([name, body, look], i) => ({ name, body, look: { ...base, ...look, seed: 101 + i } }));

const COATS = [0x2a2e36, 0x3d332b, 0x4a4f52, 0x5a2a28, 0x2c3b33, 0x6d6152, 0x24324a, 0x1c1c1f, 0x74706a, 0x4f3f55];
function civLook(i) {
  const r = rngOf(500 + i), pick = a => a[floor(r() * a.length)], female = i % 2, kind = i % 5, color = COATS[(i * 3) % COATS.length], hat = r() < 0.45, hood = kind === 3 ? (r() < 0.4 ? 'up' : 'down') : null;
  const top = kind === 0 ? { layer: WOVEN, color, hem: 0.55 + r() * 0.15, cut: 0.024, collar: 1, zip: 0x2a2826, pockets: 1 }
    : kind === 1 ? { layer: NYLON, color, rough: 0.5, quilt: 0.012, cut: 0.034, collar: 1, zip: 0x3a3a3a, boxy: 1, hem: r() < 0.4 ? 0.62 : 0.88 }
    : kind === 2 ? { layer: LEATHER, color: pick([0x1a1816, 0x3f281b]), rough: 0.5, collar: 1, zip: 0x8a8a88, pockets: 1 }
    : kind === 3 ? { layer: WOVEN, color, cut: 0.028, zip: 0x55534e, pockets: 1, boxy: 1, hem: 0.8 }
    : { layer: WOVEN, color, rib: 0x202022, zip: 0x777777, boxy: 1, collar: 1 };
  const tone = pick(TONES), skin = SKINS[i % SKINS.length]; // the roll is still burned so the rest of the look keeps its sequence
  return { ...base, seed: 500 + i, female, skin, hair: female ? (r(), 'long') : r() < 0.12 ? 'bald' : 'short', hairColor: pick(HAIRS), eyes: pick(EYES), stubble: !female && r() < 0.55, hood,
    hat: hat && hood !== 'up' ? { color: pick(COATS) } : null, scarf: hood !== 'up' && r() < 0.5 ? pick([0x6b2c2a, 0x7b7468, 0x2f3d52, 0x4d5a44, 0x8a7440]) : 0, gloves: r() < 0.5 ? pick([0x18181a, 0x3a2c22, 0x43474c]) : 0, gloveKnit: r() < 0.5,
    fur: hood === 'up' && r() < 0.6 ? 0x7d6e5c : 0, pants: pick([JEANS, DARKJ, BLACK, WORK]), boots: { color: pick([0x2b2019, 0x141414, 0x4e3521, 0x77756f]), high: r() < 0.5 }, top };
}
const VIOLET = 0x7a4fd0;
const modLook = i => ({ ...base, seed: 900 + i, female: i === 2, hair: 'short', skin: TONES[[1, 4, 0][i]], hairColor: HAIRS[[1, 4, 2][i]], stubble: i === 0, gloves: 0x101012, pants: { layer: WOVEN, color: 0x16181d, fit: 0.012 }, boots: { color: 0x0f0f10, high: 1 },
  hat: i === 1 ? { color: 0x15171c } : { cap: 1, layer: WOVEN, color: 0x15171c, band: VIOLET }, top: { layer: WOVEN, color: 0x1b1e25, rough: 0.75, collar: 1, zip: 0x3a3c42, boxy: 1, belt: 1, pockets: 1, cut: 0.026, bands: [[1.255, 1.205, VIOLET, 0.32]], armBand: VIOLET } });

const CIVS = 14, MODS = 3;
const geoCache = new Map();
let MAT = null;
function geometry(kind, i, lod) {
  const id = kind + i + ':' + lod;
  let g = geoCache.get(id);
  if (!g) geoCache.set(id, g = buildPerson(kind === 'player' ? LOOKS[i].look : kind === 'mod' ? modLook(i) : civLook(i), lod));
  return g;
}

// ---------- animation ----------
const L1 = 0.43, L2 = 0.415, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const vP = V(), vT = V(), vU = V(), vF = V(), vPole = V(), qA = Q(), qI = Q(), qU = Q(), qF = Q();
const REST_U = [1, -1].map(k => new THREE.Vector3(0.04 * k, -0.28, -0.005).normalize()), REST_F = [1, -1].map(k => new THREE.Vector3(0.02 * k, -0.25, 0.028).normalize());
const LU = hypot(0.04, 0.28, 0.005), LF = hypot(0.02, 0.25, 0.028);
const wrap = x => x - 2 * PI * round(x / (2 * PI));

// Two-bone arm IK. (x, y, z) is the wrist target in body space, w blends over the current pose.
function reach(b, right, x, y, z, w) {
  const o = right ? RIGHT : 0, k = right ? 1 : 0;
  vP.copy(b[HIPS].position); qA.copy(b[HIPS].quaternion);
  for (const i of [SPINE, CHEST, CLAV + o]) { vP.add(vU.copy(b[i].position).applyQuaternion(qA)); qA.multiply(b[i].quaternion); }
  vP.add(vU.copy(b[UARM + o].position).applyQuaternion(qA));
  qI.copy(qA).invert();
  vT.set(x, y, z).sub(vP).applyQuaternion(qI);
  const d = clamp(vT.length(), 0.12, (LU + LF) * 0.995);
  vT.normalize();
  vPole.set(right ? -0.55 : 0.55, -1, -0.15).applyQuaternion(qI);
  vPole.addScaledVector(vT, -vPole.dot(vT)).normalize();
  const c = clamp((LU * LU + d * d - LF * LF) / (2 * LU * d), -1, 1), s = Math.sqrt(1 - c * c);
  vU.copy(vT).multiplyScalar(c).addScaledVector(vPole, s);
  vF.copy(vT).multiplyScalar(d).addScaledVector(vU, -LU).normalize();
  qU.setFromUnitVectors(REST_U[k], vU);
  qF.setFromUnitVectors(REST_F[k], vF).premultiply(qI.copy(qU).invert());
  b[UARM + o].quaternion.slerp(qU, w);
  b[FARM + o].quaternion.slerp(qF, w);
}

function makeHuman(opts = {}) {
  const raw = abs(Number(opts.seed) || 0), seed = floor(raw % 1 ? raw * 9973 : raw), kind = opts.kind === 'mod' ? 'mod' : opts.kind === 'player' || opts.outfit != null ? 'player' : 'civ';
  const index = kind === 'player' ? clamp(floor(Number(opts.outfit) || 0), 0, LOOKS.length - 1) : seed % (kind === 'mod' ? MODS : CIVS);
  const look = kind === 'player' ? LOOKS[index].look : kind === 'mod' ? modLook(index) : civLook(index), r = rngOf(seed + 77);
  const root = new THREE.Group(), mesh = new THREE.SkinnedMesh(geometry(kind, index, 1), MAT);
  const b = BONES.map(([name, parent, x, y, z]) => {
    const bone = new THREE.Bone(), p = BONES[parent];
    bone.name = name;
    bone.position.set(x - (p ? p[2] : 0), y - (p ? p[3] : 0), z - (p ? p[4] : 0));
    return bone;
  });
  BONES.forEach(([, parent], i) => (parent < 0 ? mesh : b[parent]).add(b[i]));
  const skeleton = new THREE.Skeleton(b, INVERSES);
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.scale.setScalar((look.female ? 0.94 : 1) * (0.965 + r() * 0.07));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7); // fixed, so three never walks the vertices
  mesh.castShadow = kind === 'player';
  root.add(mesh);

  const back = r() < 0.5 ? -1 : 1, lazy = r() * 10, swagger = 0.85 + r() * 0.35, arms = look.top.quilt ? 0.17 : 0.09;
  let ph = r() * 6.28, time = r() * 50, move = 0, run = 0, aim = 0, air = 0, fall = 0, land = 0, trip = 0, wasAir = false, swing = 0, accel = 0;
  const drops = [0, 0];

  function update(dt, s = {}) {
    const speed = max(0, s.speed || 0), ez = k => 1 - exp(-k * dt), dead = !!s.dead, pitch = clamp(s.aimPitch || 0, -1.2, 1.2), weapon = s.weapon | 0;
    time += dt;
    move += ((dead ? 0 : min(1, speed / 1.1)) - move) * ez(9);
    run += (ss(2.3, 4.6, speed) - run) * ez(7);
    accel += (clamp(s.accel || 0, -6, 6) - accel) * ez(7); // push-off lean when the legs speed up, brake lean when they stop
    aim += ((s.firing && !dead ? 1 : 0) - aim) * ez(s.firing ? 16 : 5);
    air += ((s.air && !dead ? 1 : 0) - air) * ez(11);
    if (wasAir && !s.air) land = 1;
    wasAir = !!s.air;
    land *= exp(-6 * dt); trip *= exp(-3.2 * dt);
    fall = dead ? min(1, fall + dt / 0.95) : max(0, fall - dt * 3);
    swing = s.firing ? swing + dt * 11 : 0;
    ph = (ph + dt * 2 * PI * speed / (0.72 + 0.45 * min(speed, 7))) % (2 * PI);

    const buckle = ss(0, 0.45, fall) * (1 - 0.7 * ss(0.5, 1, fall)), lie = ss(0.18, 0.95, fall), live = 1 - ss(0, 0.5, fall), g = move * (1 - air) * live;
    const S = sin(ph), C = cos(ph), breath = sin(time * 1.6 + lazy), shift = sin(time * 0.37 + lazy) * (1 - move) * live;
    const lurch = trip * sin(trip * 9);

    // pelvis and spine
    const hr = b[HIPS].rotation, lean = (0.025 + 0.05 * move + 0.17 * run + 0.016 * accel) * live + land * 0.2 + trip * 0.35;
    hr.set(lean * 0.35 + lie * back * PI / 2, -0.09 * S * g * swagger - aim * 0.12, -0.05 * C * g + shift * 0.035 + lie * 0.12);
    b[SPINE].rotation.set(lean * 0.45 + buckle * 0.35 - aim * pitch * 0.15, 0.1 * S * g, 0.05 * C * g - shift * 0.045 + lurch * 0.15);
    b[CHEST].rotation.set(lean * 0.3 + breath * 0.012 - aim * pitch * 0.25 - 0.03, (0.13 + 0.08 * run) * S * g + aim * 0.12, 0.015 * C * g - shift * 0.02);
    const look1 = sin(time * 0.23 + lazy * 3) * sin(time * 0.61 + lazy);
    b[NECK].rotation.set(-lean * 0.4 + lie * back * -0.2, -0.05 * S * g + look1 * 0.2 * (1 - aim) * live, 0);
    b[HEAD].rotation.set(-lean * 0.55 + 0.05 + breath * 0.008 - aim * pitch * 0.4 + buckle * 0.4, -0.05 * S * g + look1 * 0.35 * (1 - aim) * live + lie * 0.5, -0.01 * C * g + aim * -0.06);

    // legs
    for (let k = 0; k < 2; k++) {
      const o = k * RIGHT, m = k ? -1 : 1, p = wrap(ph + k * PI), sp = sin(p);
      const swingKnee = max(0, cos(p + 0.45)) ** 1.5, strike = gs(wrap(p - PI / 2 - 0.55), 0.5), push = gs(wrap(p + PI / 2 + 0.15), 0.5), heel = gs(wrap(p - PI / 2), 0.4);
      let hip = g * ((0.4 + 0.36 * run) * sp + 0.05 + 0.18 * run), knee = 0.05 + g * ((0.98 + 0.75 * run) * swingKnee + (0.16 + 0.22 * run) * strike + 0.1 * run);
      const bent = max(0, shift * m) * 0.18; // the resting leg relaxes
      hip += bent * 0.6 + land * 0.55 + air * (k ? 0.25 : 0.85) + (buckle * (k ? 0.55 : 0.8) + lie * (k ? 0.05 : 0.3)) * (back < 0 ? 1 : 1 - lie); // face down: no hip bend into the ground
      knee += bent * 1.2 + land * 1.05 + air * (k ? 0.75 : 1.15) + buckle * (k ? 1.35 : 1.6) + lie * (k ? 0.1 : 0.6) + trip * 0.4 * (k ? 1 : 0);
      const D = g * ((0.62 + 0.25 * run) * push - 0.3 * heel * (1 - 0.6 * run)) + air * 0.45 + lie * 0.35;
      const splay = 0.03 + lie * 0.16 + (1 - move) * 0.035;
      b[THIGH + o].rotation.set(-hip - hr.x * (1 - lie), m * (0.06 + lie * 0.25), m * splay - hr.z * (1 - lie));
      b[SHIN + o].rotation.x = knee;
      b[FOOT + o].rotation.x = clamp(D + (hip - knee) * (1 - lie), -0.75, 0.95);
      b[TOE + o].rotation.x = -0.75 * g * push * (1 - air);
      drops[k] = 0.04 + L1 * cos(hip) + L2 * cos(hip - knee) + 0.085 * cos(D) + (D > 0 ? 0.1 : -0.065) * sin(D);
    }
    // the pelvis height always comes from the lower foot, so feet stay on the ground
    const stand = max(drops[0], drops[1]) + 0.05 * run * g * S * S;
    b[HIPS].position.set(-0.022 * C * g + shift * 0.022, (stand * (1 - air) + 0.97 * air) * (1 - lie) + 0.135 * lie, lie * back * 0.25);

    // arms
    for (let k = 0; k < 2; k++) {
      const o = k * RIGHT, m = k ? -1 : 1, sp = k ? -S : S;
      const fwd = -g * (0.34 + 0.42 * run) * sp * swagger + air * 0.35 - g * run * 0.15 + buckle * 0.5 + trip * 0.9;
      const bend = 0.16 + g * (0.12 + 1.3 * run + 0.18 * max(0, -sp)) + air * 0.7 + land * 0.3 + buckle * 0.6 + trip * 0.8 + lie * 0.35;
      b[CLAV + o].rotation.set(0, 0.06 * sp * g * m, m * (0.012 * breath + air * 0.1));
      b[UARM + o].rotation.set(-fwd - lean * 0.6 * live, m * (-0.12 - 0.25 * run * g), m * (arms + air * 0.6 + lie * (k ? 0.75 : 1.05) + trip * 0.5 - 0.03 * run));
      b[FARM + o].rotation.set(-bend, m * -0.15 * move, 0);
      b[HAND + o].rotation.set(0, 0, m * -0.06);
    }

    if (aim > 0.02) {
      const cp = cos(pitch), sp = sin(pitch), y = b[HIPS].position.y + 0.45, jolt = weapon === 1 || weapon === 2 ? max(0, sin(swing * 4)) * 0.012 : 0;
      if (weapon === 0 || weapon === 3 || weapon === 5) { // overhead swing or throw
        const a = 0.55 + 1.15 * cos(swing), R = 0.47; // 1.7 = raised behind the head, -0.6 = low in front
        reach(b, true, -0.17 + 0.1 * cos(swing), y + R * sin(a), R * cos(a) + 0.04, aim);
        if (weapon === 0) reach(b, false, 0.02, y - 0.12 + 0.25 * sin(a), 0.3 * max(0.35, cos(a)) + 0.05, aim * 0.8);
      } else if (weapon === 1) { // pistol, both hands
        reach(b, true, -0.045, y + 0.02 + 0.44 * sp + jolt, 0.45 * cp - jolt, aim);
        reach(b, false, 0.02, y - 0.015 + 0.43 * sp + jolt, 0.44 * cp - jolt, aim);
      } else { // two-handed tool held against the shoulder
        reach(b, true, -0.13, y - 0.1 + 0.27 * sp + jolt, 0.29 * cp - jolt, aim);
        reach(b, false, -0.06, y - 0.08 + 0.48 * sp + jolt, 0.48 * cp - jolt, aim);
      }
    }
  }
  update(0);

  return {
    root, mesh, hand: b[HAND + RIGHT], update,
    stumble() { trip = 1; }, // optional: call when the person is hit
    setDetail(d) {
      const lod = clamp(d | 0, 0, 2);
      mesh.geometry = geometry(kind, index, lod);
      mesh.castShadow = lod === 2 || (lod === 1 && kind === 'player');
    },
    dispose() { root.removeFromParent(); skeleton.dispose(); }, // geometry and material are shared
  };
}

export async function loadHumans(G) {
  MAT ??= makeMaterial(G.quality === 2 ? 512 : 256);
  const tick = () => new Promise(done => setTimeout(done));
  for (const [kind, n] of [['civ', CIVS], ['mod', MODS]]) for (let i = 0; i < n; i++) { // build crowd meshes before play, near ones on demand
    geometry(kind, i, 1); geometry(kind, i, 0);
    if (i % 4 === 3) await tick();
  }
  G.humans = { make: makeHuman, crowd: { material: makeCrowdMaterial(MAT), geometry: i => geometry('civ', i, 0) }, CIVS: Array.from({ length: CIVS }, (_, i) => { const l = civLook(i); return { female: !!l.female, hair: l.hairColor }; }), OUTFITS: LOOKS.map(({ name, body }) => ({ name, body })) };
  return G.humans;
}
