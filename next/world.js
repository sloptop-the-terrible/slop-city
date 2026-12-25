import * as THREE from 'three';

// SLOP CITY map: a northern harbour city on a wet winter night.
// plan() replays the seeded layout draws one by one, so the collision never depends on how things look.
// Everything decorative uses the second generator r2. Static geometry is merged per material and region.
const HALF = 300, LIM = 120, B0 = 2, B1 = 4, PITCH = 72, N = 7, ROAD0 = -252, INNER = 26, PAD = 29, HP = Math.PI / 2, FLOOR = 3.2;
// The island is blocks B0 to B1 of the N x N plan with the coast road around them. LIM is the quay.
const PARK = [3, 3], TOWER = [3, 2], MARKET = [2, 4];
const EMPTY = [[2, 2], [4, 4], [3, 4]]; // fairground, container yard, fuel station: zones.js builds them
const ZONES = [['NULL POINTER FAIR', 'CACHE HEIGHTS', 'WINTER MARKET'], ['DATA CENTER', 'ROOT SQUARE', 'OVERCLOCK FUEL'], ['KERNEL HILL', 'NEON BYTES', 'STACK SIDING']]; // names of the blocks B0 to B1, [i][j]
const SIGNS = ['SEGFAULT CAFE', 'RAM SHACK', '404 TOYS', 'OOM KILLER GYM', 'EXIT 137 BAR', '/DEV/NULL STORAGE',
  'SUDO SUSHI', 'HALAL BUTCHER', 'COLD BOOT SHOES', 'THE DAILY PATCH', 'LATENCY LOUNGE', 'BIT ROT BAKERY',
  'KERNEL PANIC ROOM', 'AL-BARAKA HALAL', 'PING PALACE', 'STACK OF PANCAKES', 'CTRL+Z CLINIC', 'UPTIME HOTEL',
  'FORK BOMB GRILL', 'CACHE ONLY BANK', 'LOREM IPSUM LAW', 'ZOMBIE PROCESS SPA', 'DEADLOCK HAIR', 'HOT SWAP DINER',
  'DATA CENTER', 'WINTER MARKET', 'PORT 80 IS OPEN', 'PUSH, THEN PULL'];
const SIGN_ROWS = SIGNS.length / 2;
// Rooms: the kind behind each shop sign (see KINDS in interiors.js), wall thickness, half width and height of a doorway.
const ROOMS = 'cafe shop shop gym bar depot cafe shop shop books bar cafe bar shop gym cafe clinic lobby cafe lobby office clinic clinic cafe'.split(' ');
const WALL = .3, DOOR = .8, DOOR_H = 2.3;
const SIDE = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // outward normal of side k (direction k * HP); u runs along (nz, -nx)
function spot(h, k, u, q) { // point on side k of a house: u metres along the wall, q metres in from the facade
  const [nx, nz] = SIDE[k], r = (k & 1 ? h.w : h.d) / 2 - q;
  return [h.x + nx * r + nz * u, h.z + nz * r - nx * u];
}
const ADS = [
  ['ALMOST CHOCOLATE', '99% cocoa. Still loading.', '#2a1a12', '#6b4326'], ['CLOUD IN A CAN', 'Open outside. No servers inside.', '#14222e', '#54788e'],
  ['GRANDMA AS A SERVICE', '99.9% cookies. No cookie banner.', '#2c1c20', '#8a5a4c'], ['BUG SPRAY MAXIMUM', 'Kills bugs. Also kills features.', '#141f18', '#4c6a50'],
  ['HOT CHIP CANDLE', 'Smells like a melted budget.', '#22150e', '#9a5f34'], ['OFF, THE BUTTON', 'Did you try it? 4 easy payments.', '#17171c', '#5a5c68'],
  ['PRE-OWNED PASSWORDS', 'Used by only one other person.', '#201e14', '#7d7348'], ['BEHAVE, OR /DEV/NULL', 'A kind note from the MODERATORS.', '#17131f', '#574a72'],
];

const colors = new Map();
function C(hex, k = 1) { // k > 1 gives light sources brighter than white
  const key = hex + '*' + k;
  let c = colors.get(key);
  if (!c) colors.set(key, c = new THREE.Color(hex).multiplyScalar(k));
  return c;
}
function generator(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// uv is in metres. A plain batch stores roughness and metalness there instead (mr; roughness + 1 = snow never lies on it).
// A batch with F writes the extra vec4 aF used by the facade, shop and signal shaders.
class Batch {
  constructor(kind) {
    this.p = []; this.n = []; this.c = []; this.u = []; this.i = [];
    this.plain = kind === 'plain'; this.f = kind === 'extra' ? [] : null; this.F = [0, 0, 0, 0]; this.mr = [.8, 0];
  }
  look(rough, metal = 0) { this.mr = [rough, metal]; return this; }
  vert(x, y, z, nx, ny, nz, c, u, v) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b);
    if (this.plain) this.u.push(this.mr[0], this.mr[1]); else this.u.push(u, v);
    if (this.f) this.f.push(this.F[0], this.F[1], this.F[2], this.F[3]);
  }
  face(b) { this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  // Vertical quad. a = direction it faces, dist = distance from (cx,cz), off = shift along the wall.
  wall(a, cx, cz, dist, off, y0, y1, hw, c, uv) {
    const s = Math.sin(a), k = Math.cos(a), b = this.p.length / 3, [u0, v0, u1, v1] = uv || [0, y0, hw * 2, y1];
    const mx = cx + s * dist + k * off, mz = cz + k * dist - s * off;
    this.vert(mx - k * hw, y0, mz + s * hw, s, 0, k, c, u0, v0);
    this.vert(mx + k * hw, y0, mz - s * hw, s, 0, k, c, u1, v0);
    this.vert(mx + k * hw, y1, mz - s * hw, s, 0, k, c, u1, v1);
    this.vert(mx - k * hw, y1, mz + s * hw, s, 0, k, c, u0, v1);
    this.face(b);
  }
  top(cx, y, cz, w, d, c, yaw = 0, unit = false, ny = 1) {
    const s = Math.sin(yaw), k = Math.cos(yaw), b = this.p.length / 3;
    for (const [i, j] of [[-1, ny], [1, ny], [1, -ny], [-1, -ny]]) {
      const x = cx + k * i * w / 2 + s * j * d / 2, z = cz - s * i * w / 2 + k * j * d / 2;
      this.vert(x, y, z, 0, ny, 0, c, unit ? (i + 1) / 2 : x, unit ? (1 - j) / 2 : z);
    }
    this.face(b);
  }
  box(cx, y0, cz, w, h, d, c, yaw = 0) {
    for (let k = 0; k < 4; k++) this.wall(yaw + k * HP, cx, cz, (k & 1 ? w : d) / 2, 0, y0, y0 + h, (k & 1 ? d : w) / 2, c);
    this.top(cx, y0 + h, cz, w, d, c, yaw);
    if (y0 > .3) this.top(cx, y0, cz, w, d, c, yaw, false, -1);
  }
  // Box fixed on a wall: it sticks out by depth from dist.
  on(a, cx, cz, dist, off, y0, w, h, depth, c) {
    const s = Math.sin(a), k = Math.cos(a), o = dist + depth / 2;
    this.box(cx + s * o + k * off, y0, cz + k * o - s * off, w, h, depth, c, a);
  }
  sill(a, cx, cz, dist, off, y, hw, depth, th, c) { // only the three faces that can be seen
    const s = Math.sin(a), k = Math.cos(a), o = dist + depth / 2, x = cx + s * o + k * off, z = cz + k * o - s * off;
    this.wall(a, cx, cz, dist + depth, off, y, y + th, hw, c);
    this.top(x, y + th, z, hw * 2, depth, c, a); this.top(x, y, z, hw * 2, depth, c, a, false, -1);
  }
  quad(A, B, D, E, c, uv = [0, 0, 1, 1], n = null) { // counter-clockwise corners
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = E[0] - A[0], vy = E[1] - A[1], vz = E[2] - A[2];
    let q = n || [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(q[0], q[1], q[2]) || 1, b = this.p.length / 3; q = [q[0] / l, q[1] / l, q[2] / l];
    this.vert(...A, ...q, c, uv[0], uv[1]); this.vert(...B, ...q, c, uv[2], uv[1]);
    this.vert(...D, ...q, c, uv[2], uv[3]); this.vert(...E, ...q, c, uv[0], uv[3]);
    this.face(b);
  }
  tube(ax, ay, az, bx, by, bz, ra, rb, sides, c) { // tapered pipe without caps
    let dx = bx - ax, dy = by - ay, dz = bz - az; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux, uy, uz; // u is across d, w = d x u
    if (Math.abs(dy) > .9) { ux = 0; uy = dz; uz = -dy; } else { ux = dz; uy = 0; uz = -dx; }
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, b = this.p.length / 3;
    for (let i = 0; i <= sides; i++) {
      const t = i / sides * Math.PI * 2, s = Math.sin(t), k = Math.cos(t), nx = ux * k + wx * s, ny = uy * k + wy * s, nz = uz * k + wz * s;
      this.vert(ax + nx * ra, ay + ny * ra, az + nz * ra, nx, ny, nz, c, t * ra, 0);
      this.vert(bx + nx * rb, by + ny * rb, bz + nz * rb, nx, ny, nz, c, t * ra, l);
      if (i < sides) { const o = b + i * 2; this.i.push(o, o + 2, o + 3, o, o + 3, o + 1); }
    }
  }
  geo(g, x, y, z, sx, sy, sz, c, yaw = 0) {
    const P = g.attributes.position, M = g.attributes.normal, b = this.p.length / 3, s = Math.sin(yaw), k = Math.cos(yaw);
    for (let i = 0; i < P.count; i++) {
      const nx = M.getX(i) / sx, ny = M.getY(i) / sy, nz = M.getZ(i) / sz, l = Math.hypot(nx, ny, nz) || 1;
      const px = P.getX(i) * sx, pz = P.getZ(i) * sz, X = x + k * px + s * pz, Z = z - s * px + k * pz;
      this.vert(X, y + P.getY(i) * sy, Z, (k * nx + s * nz) / l, ny / l, (k * nz - s * nx) / l, c, X, Z);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(b + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.i.push(b + i);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), put = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    put('position', this.p, 3); put('normal', this.n, 3); put('color', this.c, 3); put('uv', this.u, 2);
    if (this.f) put('aF', this.f, 4);
    g.setIndex(this.i);
    return g;
  }
  mesh(scene, mat, order = 0, cast = false, receive = false) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.renderOrder = order; m.matrixAutoUpdate = false; m.castShadow = cast; m.receiveShadow = receive;
    scene.add(m);
    this.p = this.n = this.c = this.u = this.i = this.f = null;
    return m;
  }
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- shader parts ----------
// street(): light of the four nearest street lamps, worked out from the repeating block plan. It carries the
// whole city in the distance; close to the camera main.js has real lights on the same lamps, so it steps back there.
const STREET = `
float lampAt(vec3 L, vec3 p, vec3 n){ vec3 v = L - p; float d2 = dot(v, v) + .2; return max(dot(n, v), 0.) / (d2 * sqrt(d2)); }
vec3 street(vec3 P, vec3 n){
  vec2 c = mod(P.xz + 252., 72.) - 36., s = vec2(c.x < 0. ? -1. : 1., c.y < 0. ? -1. : 1.);
  vec3 p = vec3(abs(c.x), P.y, abs(c.y)), m = vec3(n.x * s.x, n.y, n.z * s.y);
  float e = lampAt(vec3(30.1, 5.6, 14.), p, m) + lampAt(vec3(14., 5.6, 30.1), p, m) + lampAt(vec3(41.9, 5.6, 14.), p, m) + lampAt(vec3(14., 5.6, 41.9), p, m);
  e *= (1. - .85 * smoothstep(5.5, 13., P.y)) * (1. - smoothstep(118., 128., max(abs(P.x), abs(P.z)))) * mix(.18, 1., smoothstep(14., 42., distance(P, cameraPosition)));
  float cool = step(P.z, -36.) * step(-36., P.x) * step(108., max(abs(P.x), abs(P.z)));
  return e * 48. * mix(vec3(1., .47, .17), vec3(.66, .82, 1.), cool);
}
`;
// cutAt(): below 1 inside an opening of the house next to the player, 1 at its edge, 9 far from it. uBox is the footprint of
// that house, uCa = centre x z, half width, height, uCb = outward normal, 1 for a jagged hole, seed. Everywhere else it costs one box test.
const CUT = `
uniform vec4 uBox, uCa[12], uCb[12]; uniform int uCn;
float hash2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
float cutAt(vec3 p){
  float e = 9.;
  if (p.y > 3.2 || any(lessThan(p.xz, uBox.xy - 1.)) || any(greaterThan(p.xz, uBox.zw + 1.))) return e;
  for (int i = 0; i < 12; i++) {
    if (i >= uCn) break;
    vec4 a = uCa[i], b = uCb[i]; vec2 d = p.xz - a.xy; float u = dot(d, vec2(b.y, -b.x));
    if (abs(dot(d, b.xy)) > .5) continue;
    if (b.z < .5) { if (abs(u) < a.z && p.y < a.w) return 0.; continue; }
    vec2 g = (floor(vec2(u, p.y) * vec2(4., 8.)) + .5) / vec2(4., 8.), k = g / a.zw; k *= k; // whole bricks break out
    e = min(e, sqrt(sqrt(dot(k, k))) * (.92 + .22 * hash2(g + b.w)));
  }
  return e;
}
`;
const BREAK = 'float brk = cutAt(vW); if (brk < 1.) discard; diffuseColor.rgb *= smoothstep(.9, 1.6, brk);\n';
const HEAD = `
varying vec3 vW, vN; uniform sampler2D uN; uniform float uT; uniform float uLamp;
${STREET}
float snowOn(){ return smoothstep(.5, .8, normalize(vN).y) * smoothstep(.18, .42, texture2D(uN, vW.xz * .21).b); }
${CUT}`;
const SNOW_COLOR = 'vec3(.56,.60,.67)';
const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// Windows with real depth: reveal, frame, glass, and a lit room behind it. aF = bay width, window width, height, seed (< 0: no windows at street level).
const FACADE = {
  color: `
  ${BREAK}  float gl = 0., fw = max(fwidth(vM.x), fwidth(vM.y)) + 1e-4, sn = snowOn(); vec3 room = vec3(0.), mirror = vec3(0.);
  diffuseColor.rgb *= mix(.55, 1., smoothstep(0., 2.6, vW.y)) * mix(.72, 1.1, texture2D(uN, vec2(vW.x + vW.z, vW.y * .35) * .045).b);
  if (vF.x > .1) {
    vec2 m = vM - vec2(0., .8), id = floor(m / vec2(vF.x, ${FLOOR})), q = m - (id + vec2(.5, 0.)) * vec2(vF.x, ${FLOOR});
    float lowY = vF.z > 2.5 ? .12 : .85, cy = lowY + vF.z * .5, sd = abs(vF.w);
    vec2 w = vec2(q.x, q.y - cy), hs = vF.yz * .5, o = 1. - smoothstep(hs - fw, hs + fw, abs(w));
    float opening = o.x * o.y * step(vF.w < 0. ? .5 : -.5, id.y);
    if (opening > .01) {
      vec3 V = normalize(vW - cameraPosition), nn = normalize(vN), d = vec3(dot(V, vec3(nn.z, 0., -nn.x)), V.y, max(-dot(V, nn), .05));
      d.xy += vec2(1e-4);
      vec2 r = w + clamp(d.xy / d.z, -6., 6.) * .16, e = hs - abs(r);
      float mul = vF.y > 1.9 ? abs(mod(r.x + hs.x, 1.3) - .65) - .62 : -abs(r.x);
      float bar = max(max(1. - smoothstep(.05, .05 + fw, min(e.x, e.y)), smoothstep(-.03 - fw, -.03, mul)), vF.z > 2.5 ? 0. : 1. - smoothstep(.022, .022 + fw, abs(r.y - hs.y * .4)));
      float ins = step(0., min(e.x, e.y)), h1 = hash2(id + sd * 3.7), h2 = hash2(id * 1.7 + sd + 9.), h3 = hash2(id + sd * 1.3 + 41.);
      float office = step(50., sd), lit = step(h1, office > .5 ? .5 : .4);
      vec3 b0 = vec3(-vF.x * .5, -cy, 0.), b1 = vec3(vF.x * .5, 2.75 - cy, 3.6), t3 = (mix(b0, b1, step(0., d)) - vec3(r, 0.)) / d;
      float t = min(min(t3.x, t3.y), t3.z); vec3 hp = vec3(r, 0.) + d * t, ld = hp - vec3((h2 - .5) * .8, 2.3 - cy, 1.7);
      vec3 paint = mix(vec3(.75, .66, .52), vec3(.55, .58, .56), h3);
      if (t3.y <= t && d.y < 0.) paint *= .35;                                   // floor
      if (t3.z <= t && hp.y < .3 - cy + h2 * 1.7 && fract(hp.x * .7 + h3) < .6) paint *= .22; // furniture on the back wall
      room = paint * (.25 + 1.5 / (.7 + dot(ld, ld)));
      if (office > .5 && t3.y <= t && d.y > 0.) room += vec3(1.4) * step(.72, fract(hp.z * .55)) * step(.25, fract(hp.x * .5)); // ceiling panels
      vec3 lampC = office > .5 ? mix(vec3(.85, .95, 1.), vec3(1., .84, .62), step(.7, h3)) : mix(vec3(1., .55, .24), vec3(1., .72, .44), h3);
      float cloth = max(step(hs.y * (1. - 2. * max(0., h2 - .45)), r.y), office > .5 ? 0. : step(hs.x * (.55 + .35 * h3), abs(r.x)));
      room = mix(room, paint * (.5 + .15 * sin(r.x * 60.) * step(fw, .03)), cloth * .85);
      room *= lampC * lit * (.18 + .75 * h2) * mix(.22, 1., uLamp); // by day the rooms look dark behind the glass
      if (lit < .5) room = mix(vec3(.006, .007, .009), vec3(.05, .08, .13) * (.6 + .4 * sin(uT * 5. + h2 * 40.)), step(.965, h1)); // somebody watches TV
      gl = opening * ins * (1. - bar);
      // the glass mirrors the sky and the row of houses on the other side; every pane hangs a little different
      vec3 mir = reflect(V, normalize(nn + (vec3(h1, h2, h3) - .5) * .035)); float up = mir.y + (hash2(floor(vec2(atan(mir.x, mir.z) * 9., 3.))) - .5) * .16;
      float cl = texture2D(uN, mir.xz / (max(mir.y, 0.) + .3) * .16).b;
      vec3 skyM = mix(fogColor * 1.05, mix(vec3(.24, .42, .72), vec3(.95, .97, 1.), smoothstep(.45, .68, cl)), smoothstep(.1, .5, mir.y));
      mirror = mix(vec3(.13, .12, .12), skyM, smoothstep(.10, .13, up)) * (1. - uLamp) * (.16 + .84 * pow(1. - d.z, 4.)) * (office > .5 ? 1.7 : 1.1);
      diffuseColor.rgb = mix(diffuseColor.rgb, ins < .5 ? diffuseColor.rgb * .5 : mix(vec3(.012), office > .5 ? vec3(.05) : vec3(.42, .40, .36), bar), opening);
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, sn);`,
  rough: 'roughnessFactor = mix(mix(roughnessFactor * .85, .9, sn), .07, gl);',
  norm: 'normal = normalize(mix(normal, nonPerturbedNormal, max(gl, sn * .7)));',
  emis: 'totalEmissiveRadiance += (room + mirror) * gl;',
};

// A shop seen through its window: box room, back wall and one layer of furniture from the atlas. aF = width, height, shop type, seed.
const SHOP = {
  head: 'uniform sampler2D uShop; vec4 cellAt(float id, vec2 q, float lod){ q = clamp(q, .012, .988); return textureLod(uShop, (vec2(mod(id, 4.), 3. - floor(id / 4.)) + q) / 4., lod); }',
  color: `
  ${BREAK}
  vec3 room; {
    vec3 V = normalize(vW - cameraPosition), nn = normalize(vN), d = vec3(dot(V, vec3(nn.z, 0., -nn.x)), V.y, max(-dot(V, nn), .06)); d.xy += vec2(1e-4);
    vec3 ro = vec3(vM.x - vF.x * .5, vM.y, 0.), b0 = vec3(-vF.x * .5 - .4, -.5, 0.), b1 = vec3(vF.x * .5 + .4, 2.7, 4.6), t3 = (mix(b0, b1, step(0., d)) - ro) / d;
    float t = min(min(t3.x, t3.y), t3.z), W = b1.x - b0.x, lod = clamp(log2((fwidth(vM.x) + fwidth(vM.y)) * 40. + 1e-4), 0., 4.);
    vec3 hp = ro + d * t; float rows = max(1., floor(W / 5. + .5));
    if (t3.z <= t) room = cellAt(vF.z, vec2(fract((hp.x - b0.x) / W * rows), (hp.y + .5) / 3.2), lod).rgb;
    else if (t3.x <= t) room = cellAt(vF.z, vec2(hp.z / 4.6, (hp.y + .5) / 3.2), lod).rgb * .8;
    else if (d.y < 0.) room = vec3(.20, .16, .12) * (.8 + .2 * step(.5, fract(hp.x * 1.6 + floor(hp.z * 6.) * .37)));
    else room = vec3(.42) + vec3(2.4) * (1. - smoothstep(.09, .16, length(fract(hp.xz * vec2(.8, .65)) - .5)));
    room *= .45 + 1.1 / (1. + .35 * dot(hp - vec3(0., 2.4, 2.2), hp - vec3(0., 2.4, 2.2)));
    vec3 mp = ro + d * (1.7 / d.z);
    if (mp.x > b0.x && mp.x < b1.x && mp.y > -.5 && mp.y < 2.7) { vec4 k = cellAt(vF.z + 8., vec2(fract((mp.x - b0.x) / W * rows), (mp.y + .5) / 3.2), lod); room = mix(room, k.rgb * .95, smoothstep(.3, .7, k.a)); }
    room *= mix(vec3(1., .74, .46), vec3(.92, .96, 1.), step(.72, fract(vF.w * .37))) * (.85 + .5 * fract(vF.w * .61));
    diffuseColor.rgb = vec3(.015);
  }`,
  rough: 'roughnessFactor = .06;', emis: 'totalEmissiveRadiance += room * mix(.55, 1., uLamp);',
};

const PLAIN = {
  color: `${BREAK}float sn = vM.x > 1. ? 0. : snowOn(); diffuseColor.rgb = mix(diffuseColor.rgb * mix(.8, 1.1, texture2D(uN, (vW.xz + vW.y) * .4).a), ${SNOW_COLOR}, sn);`,
  rough: 'roughnessFactor = mix(vM.x > 1. ? vM.x - 1. : vM.x, .9, sn);', metal: 'metalnessFactor = vM.y * (1. - sn);',
};

// The whole ground is one quad. The shader knows the street plan, so there are no layers that could flicker.
const block = ([i, j]) => `vec2(${i}., ${j}.)`;
const GROUND = {
  head: `uniform sampler2D uA, uAn, uP, uPn, uS, uSn;
  float line(float x, float h, float f){ return 1. - smoothstep(max(h - f, 0.), h + f, abs(x)); }`,
  color: `
  vec2 p = vW.xz, sg = mod(p + 288., 72.) - 36., g = abs(sg); float fw = fwidth(p.x) + fwidth(p.y) + 1e-4;
  float far1 = max(abs(p.x), abs(p.y)), rd = min(g.x, g.y), inC = step(far1, 259.);
  float road = inC * (1. - smoothstep(7. - fw, 7. + fw, rd)), walk = max(inC * (1. - road) * (1. - smoothstep(10. - fw, 10. + fw, rd)), step(259., far1) * step(far1, 262.));
  vec2 bk = floor((p + 252.) / 72.), q = p - (bk * 72. - 216.);
  float paved = inC * (1. - road) * max(step(length(bk - ${block(MARKET)}), .1), step(length(bk - ${block(TOWER)}), .1));
  float park = inC * step(length(bk - ${block(PARK)}), .1) * step(max(abs(q.x), abs(q.y)), 26.), dock = max(step(262., p.y), inC * step(max(abs(q.x), abs(q.y)), 26.) * max(max(step(length(bk - ${block(EMPTY[0])}), .1), step(length(bk - ${block(EMPTY[1])}), .1)), step(length(bk - ${block(EMPTY[2])}), .1)));
  vec4 n1 = texture2D(uN, p / 41.), n2 = texture2D(uN, p / 9.3 + .37);
  float big = n1.b, mid = n2.b, fine = n2.a;
  vec3 asp = texture2D(uA, p / 4.).rgb, pav = texture2D(uP, p / 2.).rgb, snw = texture2D(uS, p / 5.).rgb;
  float isPav = clamp(max(walk, paved), 0., 1.);
  // lane paint, worn down to the stones
  vec2 t = g.x < g.y ? g : g.yx; float side = sg.x * sg.y * (g.x < g.y ? 1. : -1.);
  float dash = line(t.x, .075, fw) * step(12.5, t.y) * step(mod(t.y, 6.), 3.), edge = line(t.x - 6.4, .06, fw) * step(11.5, t.y);
  float zebra = step(8., t.y) * step(t.y, 11.) * step(t.x, 6.1) * (1. - smoothstep(.25 - fw * .5, .25 + fw * .5, abs(mod(t.x, 1.) - .5)));
  float stopL = step(12., t.y) * step(t.y, 12.4) * step(0., side) * step(t.x, 6.3);
  float paint = road * max(max(dash, edge), max(zebra, stopL)) * smoothstep(.12, .42, mid * .7 + fine * .5 - (1. - step(11., t.y)) * .08);
  // water, slush between the wheel tracks, snow at the edges
  float pud = smoothstep(.57, .64, big * .72 + mid * .28) * max(road, isPav * .7) * (1. - park);
  float rut = smoothstep(.35, .75, abs(abs(t.x - 3.5) - .85)), slush = road * step(12., t.y) * rut * smoothstep(.5, .78, mid * .6 + fine * .45) * .55;
  slush = max(slush, road * smoothstep(5.7, 6.9, rd + (mid - .5) * 1.6) * .92 * smoothstep(7.5, 11., t.y));
  float edgeW = max(1. - smoothstep(7.2, 8.1, rd), smoothstep(9.1, 10., rd)) * step(rd, 10.2);
  float cover = max(slush, walk * smoothstep(.55, .85, mid * .5 + edgeW * .55 + (fine - .5) * .3));
  cover = max(cover, paved * smoothstep(.6, .8, mid * .7 + fine * .3));
  float path = park * (1. - smoothstep(1.5, 2.1, min(abs(q.x), abs(q.y)) + (mid + fine - 1.) * .7)), yard = (1. - road) * (1. - isPav) * (1. - dock);
  cover = max(cover, yard * mix(1., .35, path)); cover = max(cover, dock * smoothstep(.5, .7, big * .5 + mid * .5));
  float ie = length(q / vec2(16.5, 13.5)), ice = park * (1. - smoothstep(.99, 1.01, ie));
  cover = mix(cover, .35 * smoothstep(.55, .8, mid), ice); pud *= 1. - cover;
  float hole = road * step(0., side) * (1. - smoothstep(.33 - fw, .33 + fw, length(t - vec2(2.6, 21.))));
  vec3 base = mix(asp * .5, pav * .55, isPav); base = mix(base, asp * .8, dock);
  base = mix(base, vec3(.34, .34, .32) * (.7 + .3 * fine), paint * .85);
  base = mix(base, vec3(.045, .043, .04) * (.5 + step(.5, fract(t.x * 9.)) * step(.5, fract(t.y * 9.))), hole);
  base = mix(base * mix(.75, 1.1, big), vec3(.10, .15, .18) * (.8 + .5 * fine), ice);
  vec3 dirty = snw * mix(vec3(.55, .53, .50), vec3(1.25, 1.3, 1.38), clamp(yard + walk * .55 + dock * .5, 0., 1.)); // road slush is grey, fresh snow is not
  diffuseColor.rgb = mix(base * (1. - .45 * pud), dirty, cover);`,
  rough: 'roughnessFactor = mix(mix(mix(.58, .36, big), .5, max(paint, isPav * .5)), .045, pud); roughnessFactor = mix(mix(roughnessFactor, .13 + .2 * mid, ice), .82 - .25 * road, cover); roughnessFactor = mix(roughnessFactor, .4, hole);',
  norm: `
  #ifdef FINE
  { vec3 na = texture2D(uAn, p / 4.).xyz * 2. - 1., np = texture2D(uPn, p / 2.).xyz * 2. - 1., ns = texture2D(uSn, p / 5.).xyz * 2. - 1.;
    vec2 k = mix(mix(na.xy, np.xy, isPav) * .8, ns.xy * 1.3 + (n2.rg - .5) * 1.2, cover) * (1. - pud) * (1. - ice * .9) * (1. - hole);
    normal = normalize((viewMatrix * vec4(k.x, 1., k.y, 0.)).xyz); }
  #endif`,
  emis: `
  #ifdef FINE
  { vec3 toC = cameraPosition - vW; float dist = length(toC); // snow crystals that flash when you move
    if (dist < 22. && cover > .4) { vec2 sc = floor(p * 34.); float hs = hash2(sc), fl = fract(hs * 57. + dot(toC / dist, vec3(9., 5., 11.)));
      totalEmissiveRadiance += vec3(.9, .95, 1.) * step(.955, hs) * smoothstep(.93, 1., fl) * (1. - smoothstep(.1, .45, length(fract(p * 34.) - .5))) * (1. - dist / 22.) * mix(1.6, .5, uLamp) * cover; } }
  #endif`,
};

export function createWorld(G) {
  const scene = G.scene, FINE = G.quality !== 0;
  // Seeded, so every online player gets the same city.
  const rnd = generator(0x5109c17), r2 = generator(0x77a1);
  const R = (a, b) => a + rnd() * (b - a), pick = a => a[Math.floor(rnd() * a.length)], use = n => { while (n-- > 0) rnd(); };
  const Q = (a, b) => a + r2() * (b - a), any = a => a[Math.floor(r2() * a.length)];
  const center = i => ROAD0 + PITCH / 2 + PITCH * i;
  const is = (b, i, j) => b[0] === i && b[1] === j;

  // ---------- collision ----------
  const CELL = 12, CN = Math.ceil(2 * HALF / CELL), cells = Array.from({ length: CN * CN }, () => []), boxes = [];
  const ci = v => Math.max(0, Math.min(CN - 1, Math.floor((v + HALF) / CELL)));
  const isle = (x, z) => Math.abs(x) < LIM && Math.abs(z) < LIM;
  function solidBox(cx, cz, w, d) {
    const b = { x0: cx - w / 2, z0: cz - d / 2, x1: cx + w / 2, z1: cz + d / 2 };
    if (!isle(cx, cz)) return b;
    boxes.push(b);
    for (let i = ci(b.x0); i <= ci(b.x1); i++) for (let j = ci(b.z0); j <= ci(b.z1); j++) cells[i * CN + j].push(b);
    return b;
  }
  // A house is one box with thin walls (walls) and furniture (furn) inside. It stays one solid block for cars and for people
  // of the crowd, so nobody gets stuck in a doorway. Only the player on foot, shots, bombs and lines of sight use the inside.
  let rooms = null; // interiors.js; every house is solid until it is there
  const ON_FOOT = .62, dist2 = (b, x, z) => { const dx = x - Math.max(b.x0, Math.min(b.x1, x)), dz = z - Math.max(b.z0, Math.min(b.z1, z)); return dx * dx + dz * dz; };
  function touch(L, x, z, r) {
    for (let k = 0; k < L.length; k++) if (dist2(L[k], x, z) <= r * r) return true;
    return false;
  }
  // foot = true also lets a body (r up to 0.62) use doors and holes. Small things up to 0.3 always do.
  function blocked(x, z, r = 0, foot = false) {
    if (Math.abs(x) > LIM - r || Math.abs(z) > LIM - r) return true;
    for (let i = ci(x - r), i1 = ci(x + r); i <= i1; i++) for (let j = ci(z - r), j1 = ci(z + r); j <= j1; j++) {
      const L = cells[i * CN + j];
      for (let k = 0; k < L.length; k++) {
        const b = L[k];
        if (dist2(b, x, z) > r * r) continue;
        if (!b.walls || !rooms || r > (foot ? ON_FOOT : .3)) return true;
        if (touch(b.walls, x, z, r) || touch(b.furn, x, z, r)) return true;
      }
    }
    return false;
  }
  function pushBox(pos, r, b) {
    const dx = pos.x - Math.max(b.x0, Math.min(b.x1, pos.x)), dz = pos.z - Math.max(b.z0, Math.min(b.z1, pos.z));
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r && d2 > 0) return false;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), m = (r - d) / d;
      pos.x += dx * m; pos.z += dz * m;
    } else { // centre is inside: leave by the nearest wall
      const l = pos.x - b.x0, q = b.x1 - pos.x, n = pos.z - b.z0, f = b.z1 - pos.z, m = Math.min(l, q, n, f);
      if (m === l) pos.x = b.x0 - r; else if (m === q) pos.x = b.x1 + r;
      else if (m === n) pos.z = b.z0 - r; else pos.z = b.z1 + r;
    }
    return true;
  }
  function pushOut(pos, r, foot, car = false) {
    let hit = false;
    for (let i = ci(pos.x - r), i1 = ci(pos.x + r); i <= i1; i++) for (let j = ci(pos.z - r), j1 = ci(pos.z + r); j <= j1; j++) {
      const L = cells[i * CN + j];
      for (let k = 0; k < L.length; k++) {
        const b = L[k];
        if (!foot || !b.walls) { if (pushBox(pos, r, b)) hit = true; continue; }
        if (dist2(b, pos.x, pos.z) > r * r) continue;
        for (let n = 0; n < b.walls.length; n++) if (pushBox(pos, r, b.walls[n])) hit = true;
        if (!car) for (let n = 0; n < b.furn.length; n++) if (pushBox(pos, r, b.furn[n])) hit = true; // a car ploughs over the furniture
      }
    }
    return hit;
  }
  function collide(pos, r = 0.5, foot = pos === G.player?.pos, car = false) {
    foot = (foot && !!rooms && r <= ON_FOOT) || (car && !!rooms);
    let hit = pushOut(pos, r, foot, car);
    if (hit) pushOut(pos, r, foot, car);
    const m = LIM - r;
    if (pos.x > m) { pos.x = m; hit = true; } else if (pos.x < -m) { pos.x = -m; hit = true; }
    if (pos.z > m) { pos.z = m; hit = true; } else if (pos.z < -m) { pos.z = -m; hit = true; }
    return hit;
  }
  function crosses(b, x1, z1, dx, dz) { // segment against box
    let a = 0, e = 1;
    if (Math.abs(dx) < 1e-9) { if (x1 < b.x0 || x1 > b.x1) return false; }
    else { const p = (b.x0 - x1) / dx, q = (b.x1 - x1) / dx; a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q)); }
    if (Math.abs(dz) < 1e-9) { if (z1 < b.z0 || z1 > b.z1) return false; }
    else { const p = (b.z0 - z1) / dz, q = (b.z1 - z1) / dz; a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q)); }
    return a <= e;
  }
  // Lines pass through doors and holes and over low furniture.
  // ponytail: 1 m point sampling finds the boxes, can miss a corner clip under 1 m; use a slab test if that ever shows.
  function lineBlocked(x1, z1, x2, z2) {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1))), dx = x2 - x1, dz = z2 - z1;
    let open = null; // the house that was already tested and let the line through
    for (let s = 0; s <= n; s++) {
      const x = x1 + dx * s / n, z = z1 + dz * s / n, L = cells[ci(x) * CN + ci(z)];
      for (let k = 0; k < L.length; k++) {
        const b = L[k];
        if (b === open || !(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) continue;
        if (!b.walls || !rooms) return true;
        for (let q = 0; q < b.walls.length; q++) if (crosses(b.walls[q], x1, z1, dx, dz)) return true;
        for (let q = 0; q < b.furn.length; q++) if (b.furn[q].tall && crosses(b.furn[q], x1, z1, dx, dz)) return true;
        open = b;
      }
    }
    return false;
  }
  function houseAt(x, z) {
    const L = cells[ci(x) * CN + ci(z)];
    for (let k = 0; k < L.length; k++) { const b = L[k]; if (b.walls && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return b; }
    return null;
  }

  // ---------- road graph ----------
  const nodes = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const links = [];
    if (i >= B0 && i <= B1 + 1 && j >= B0 && j <= B1 + 1) { // crossings in the sea have no roads
      if (i > B0) links.push((i - 1) * (N + 1) + j);
      if (i <= B1) links.push((i + 1) * (N + 1) + j);
      if (j > B0) links.push(i * (N + 1) + j - 1);
      if (j <= B1) links.push(i * (N + 1) + j + 1);
    }
    nodes.push({ x: ROAD0 + PITCH * i, z: ROAD0 + PITCH * j, links });
  }
  const ni = v => Math.max(B0, Math.min(B1 + 1, Math.round((v - ROAD0) / PITCH)));
  const nearestNode = (x, z) => ni(x) * (N + 1) + ni(z);
  function roadPoint() { // right-hand lane, away from the crossings
    const at = () => B0 + Math.floor(Math.random() * (B1 - B0 + 2)), a = nodes[at() * (N + 1) + at()], b = nodes[a.links[Math.floor(Math.random() * a.links.length)]];
    const h = Math.atan2(b.x - a.x, b.z - a.z), t = 14 + Math.random() * (PITCH - 28), s = Math.sin(h), c = Math.cos(h);
    return { x: a.x + s * t - c * 3.5, z: a.z + c * t + s * 3.5, h };
  }
  const bi = v => Math.max(B0, Math.min(B1, Math.floor((v - ROAD0) / PITCH)));
  function sidewalkPoint(near, minD = 0, maxD = 80) {
    const w = PAD - 1.5;
    let x = 0, z = 0;
    for (let k = 0; k < 14; k++) {
      if (near) {
        const a = Math.random() * 6.283, d = minD + Math.random() * (maxD - minD);
        x = near.x + Math.sin(a) * d; z = near.z + Math.cos(a) * d;
      } else { x = (Math.random() - .5) * 2 * LIM; z = (Math.random() - .5) * 2 * LIM; }
      const cx = center(bi(x)), cz = center(bi(z));
      let ox = Math.max(-w, Math.min(w, x - cx)), oz = Math.max(-w, Math.min(w, z - cz));
      if (Math.abs(ox) > Math.abs(oz)) ox = ox < 0 ? -w : w; else oz = oz < 0 ? -w : w;
      x = cx + ox; z = cz + oz;
      if (!near) break;
      const d = Math.hypot(x - near.x, z - near.z);
      if (d >= minD && d <= maxD) break;
    }
    return { x, z };
  }
  const bay = v => Math.max(B0, Math.min(B1, Math.floor((v - ROAD0) / PITCH))), vacant = (x, z) => EMPTY.some(b => is(b, bay(x), bay(z)));
  const zone = (x, z) => ZONES[bay(x) - B0][bay(z) - B0]; // what the player reads; district() only shapes the houses
  function district(x, z) {
    if (z > 180) return 'PACKET DOCKS';
    if (Math.abs(x) < 108 && Math.abs(z) < 108) return 'ROOT SQUARE';
    if (z > 108) return x < -108 ? 'STACK SIDING' : 'MALLOC MALL';
    if (z < -108) return Math.abs(x) < 108 ? 'PAGE FAULT PLAINS' : x < 0 ? 'CACHE HEIGHTS' : 'KERNEL HILL';
    if (z < -36) return x < 0 ? 'CACHE HEIGHTS' : 'KERNEL HILL';
    if (x > 108 && z < 36) return 'THERMAL TERRACE';
    return x < 0 ? 'DEV/NULL FLATS' : 'OVERCLOCK ROW';
  }

  // ---------- layout: draws in a fixed order, do not add or remove a single rnd() here ----------
  const LOOK = {
    'PACKET DOCKS': { n: [1, 2], h: [7, 12], st: [3], shop: .4, ad: .3, edge: 0, fog: 0x1b2229, lamp: 0xffb46b },
    'ROOT SQUARE': { n: [2, 3], h: [20, 46], st: [0, 1, 2], shop: .9, ad: .5, edge: .35, fog: 0x231f1e, lamp: 0xffb46b },
    'CACHE HEIGHTS': { n: [3], h: [8, 17], st: [0], shop: .35, ad: 0, edge: 0, peak: true, fog: 0x231f1f, lamp: 0xffb46b },
    'KERNEL HILL': { n: [2], h: [32, 74], st: [1, 2], shop: .5, ad: 0, edge: .6, fog: 0x1a212b, lamp: 0xd4e6ff },
    'DEV/NULL FLATS': { n: [2, 3], h: [11, 24], st: [0, 3], shop: .5, ad: .35, edge: 0, fog: 0x1d2024, lamp: 0xffb46b },
    'OVERCLOCK ROW': { n: [2, 3], h: [13, 36], st: [0, 2], shop: 1, ad: .5, edge: .5, fog: 0x221f24, lamp: 0xffb46b },
    'STACK SIDING': { n: [1, 2], h: [5, 12], st: [3], shop: .3, ad: .15, edge: 0, fog: 0x1c2428, lamp: 0xffb46b },
    'MALLOC MALL': { n: [2, 3], h: [10, 22], st: [0, 2], shop: 1.25, ad: .9, edge: .3, fog: 0x231e1a, lamp: 0xffc27a },
    'PAGE FAULT PLAINS': { n: [2, 3], h: [5, 11], st: [0], shop: .35, ad: 0, edge: 0, peak: true, fog: 0x1e2430, lamp: 0xffb46b },
    'THERMAL TERRACE': { n: [2], h: [10, 26], st: [1, 3], shop: .2, ad: .1, edge: .1, fog: 0x1a2024, lamp: 0xbfe4ff },
  };
  let shopId = 0, adId = 0, tower = null;
  const steam = { p: [], s: [] }, plans = [], heaps = [], lots = [];
  for (let k = 0; k < 210; k++) {
    const r = ROAD0 + PITCH * Math.floor(rnd() * (N + 1)), q = ROAD0 + PITCH * Math.floor(rnd() * N) + R(16, 56), v = rnd() < .5;
    if (k < 180) { use(3); continue; }
    const o = pick([-5, 5]);
    const sx = v ? r + o : q, sz = v ? q : r + o;
    for (let n = 0; n < 9; n++) { const s = (n + rnd() * .6) / 9; if (isle(sx, sz)) { steam.p.push(sx, .05, sz); steam.s.push(s); } }
  }
  const roofDraws = y => { if (rnd() < .6) use(5); if (rnd() < .35) use(2); if (y > 24) use(1); };
  function plan(x, z, w, d, L, sides) {
    const h = R(L.h[0], L.h[1]), st = pick(L.st); use(1);
    const tiered = h > 26 && rnd() < .7, h1 = tiered ? h * R(.5, .75) : h;
    use(5);
    if (!L.peak) roofDraws(h1);
    if (h > 28 && rnd() < .55) use(2);
    if (h > 22 && rnd() < L.edge) use(1);
    const ad = h1 < 34 && sides.length > 0 && rnd() < L.ad;
    if (tiered) { use(5); roofDraws(h); }
    if (rnd() < L.shop * .55) use(1);
    const shops = sides.map(() => { if (rnd() > L.shop) return -1; use(2); return shopId++ % 24; });
    if (isle(x, z) && !vacant(x, z)) plans.push({ x, z, w, d, h, h1, st, tiered, ad, peak: L.peak, sides, shops, b: solidBox(x, z, w, d) });
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = center(i), z = center(j);
    for (let k = 0; k < 4; k++) for (const o of [-14, 14]) if (rnd() < .6) {
      const q = o + R(4, 9), s = Math.sin(k * HP), c = Math.cos(k * HP);
      heaps.push([x + s * 28.6 + c * q, z + c * 28.6 - s * q, R(.7, 1.6), R(.3, .7), R(.7, 1.6)]);
    }
    if (is(PARK, i, j)) { use(108); continue; }
    if (is(TOWER, i, j)) { use(23); tower = solidBox(x, z, 38, 38); continue; }
    if (is(MARKET, i, j)) {
      use(27); solidBox(x, z, 5, 5);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + .39; solidBox(Math.round(x + Math.sin(a) * 18.5), Math.round(z + Math.cos(a) * 18.5), 5, 3); if (k) shopId += 2; }
      continue;
    }
    const L = LOOK[district(x, z)], n = pick(L.n), cs = 2 * INNER / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const lx = x - INNER + cs * (a + .5), lz = z - INNER + cs * (b + .5), sides = [];
      if (b === n - 1) sides.push(0);
      if (a === n - 1) sides.push(1);
      if (b === 0) sides.push(2);
      if (a === 0) sides.push(3);
      if (!sides.length || rnd() < .07) { lots.push([lx, lz, R(1, 1.5)]); continue; }
      const w = cs - R(1.6, 4.5), d = cs - R(1.6, 4.5);
      plan(lx, lz, w, d, L, sides);
    }
  }
  for (const L of [heaps, lots]) L.splice(0, L.length, ...L.filter(([x, z]) => isle(x, z) && !(L === lots && vacant(x, z))));

  // ---------- houses: a door on every street side, thin walls with gaps for doors and holes ----------
  // House and room draws come from their own generators, never from rnd().
  const bayOf = p => p.h > 34 && p.st > 0 ? 1.7 : p.st === 1 || p.st === 2 ? 3.4 : p.st === 3 ? 3.6 : 2.6; // window grid of a facade
  let houseNo = 0;
  function wallUp(b) {
    b.walls = [];
    for (let k = 0; k < 4; k++) {
      const end = (k & 1 ? b.d : b.w) / 2, gaps = [...b.doors, ...b.holes].filter(o => o.k === k).sort((p, q) => p.u - p.hw - q.u + q.hw);
      const add = (u0, u1) => { const [ax, az] = spot(b, k, u0, 0), [bx, bz] = spot(b, k, u1, WALL); b.walls.push({ x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) }); };
      let at = -end;
      for (const o of gaps) { if (o.u - o.hw > at + .02) add(at, o.u - o.hw); at = Math.max(at, o.u + o.hw); }
      if (end > at + .02) add(at, end);
    }
  }
  function house(b, x, z, w, d, sides, place, kind, rub) { // place(k, i, random) = offset of the door on side k
    const seed = 0x2d00f + 7919 * houseNo++, r3 = generator(seed);
    Object.assign(b, { x, z, w, d, kind, seed, rub, holes: [], furn: [], doors: sides.map((k, i) => ({ k, u: place(k, i, r3), hw: DOOR, h: DOOR_H })) });
    wallUp(b);
  }
  for (const p of plans) {
    const shop = p.shops.find(id => id >= 0), docks = district(p.x, p.z) === 'PACKET DOCKS';
    house(p.b, p.x, p.z, p.w, p.d, p.sides, (k, i, r3) => {
      const len = k & 1 ? p.d : p.w, isShop = p.shops[i] >= 0, l = isShop ? len - 1.2 : len; // in the middle of a shop window or of a bay
      const n = isShop ? Math.max(2, Math.round(l / 2)) : Math.max(1, Math.round(l / bayOf(p))), q = isShop ? Math.floor(r3() * n) : Math.floor(n / 2);
      return (q - n / 2 + .5) * l / n;
    }, shop >= 0 ? ROOMS[shop] : docks ? 'depot' : p.st === 1 ? 'office' : p.st === 2 ? 'lobby' : 'flat', 0x6e6a64);
  }
  if (tower) house(tower, center(TOWER[0]), center(TOWER[1]), 38, 38, [0, 1, 2, 3], () => 0, 'servers', 0x7a8086);

  // ---------- noise: rg = normal, b = clouds, a = grain ----------
  const NS = 512, noise = new THREE.DataTexture(new Uint8Array(NS * NS * 4), NS, NS);
  {
    const layer = f => { const g = Float32Array.from({ length: f * f }, r2); return (x, y) => {
      const u = x / NS * f, v = y / NS * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
      const at = (p, q) => g[(q % f) * f + p % f];
      return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
    }; };
    const fbm = f => { const L = [0, 1, 2, 3].map(k => layer(f << k)), o = new Float32Array(NS * NS); let lo = 9, hi = -9;
      for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const v = L[0](x, y) + L[1](x, y) / 2 + L[2](x, y) / 4 + L[3](x, y) / 8; o[y * NS + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      return o.map(v => (v - lo) / (hi - lo)); };
    const big = fbm(8), grain = fbm(32), D = noise.image.data, byte = v => Math.max(0, Math.min(255, 127.5 + 380 * v)), M = NS - 1, at = (x, y) => grain[(y & M) * NS + (x & M)];
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const o = (y * NS + x) * 4;
      D[o] = byte(at(x - 1, y) - at(x + 1, y)); D[o + 1] = byte(at(x, y - 1) - at(x, y + 1));
      D[o + 2] = big[y * NS + x] * 255; D[o + 3] = grain[y * NS + x] * 255;
    }
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter;
    noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true;
  }

  // ---------- batches ----------
  // Regional batches are split in 3 x 3 parts of the city for culling, the others are one mesh.
  const KIND = { brick: 'extra', concrete: 'extra', plaster: 'extra', tiles: 'extra', shop: 'extra', signal: 'extra', solid: 'plain' };
  const WHOLE = new Set(['signal', 'glow', 'sign', 'ads', 'pool', 'wet', 'corr']), parts = new Map();
  let region = '';
  const go = (x, z) => { const f = v => Math.max(0, Math.min(2, Math.floor((v - ROAD0) / 168))); region = f(x) + ',' + f(z); };
  const b = name => {
    const key = WHOLE.has(name) ? name : name + ':' + region;
    let p = parts.get(key);
    if (!p) parts.set(key, p = new Batch(KIND[name]));
    return p;
  };
  // main.js puts equally strong lights on these; a dimmed colour stands for a small bulb close to things.
  const wire = [], halo = { p: [], c: [], s: [] }, lamps = [];
  const cone = new THREE.ConeGeometry(1, 1, 9), blob = new THREE.IcosahedronGeometry(1, 1), wheel = new THREE.TorusGeometry(.33, .022, 4, 14);
  const drift = new THREE.LatheGeometry([[1.12, 0], [.93, .3], [.66, .68], [.34, .92], [0, 1]].map(p => new THREE.Vector2(...p)), 10); // heap of snow with an uneven outline
  for (let i = 0, p = drift.attributes.position; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + .1 * Math.sin(a * 2 + 1) + .08 * Math.sin(a * 3); p.setXYZ(i, x * k, p.getY(i), z * k); }
  const STEEL = C(0x2c3034), GALV = C(0x6d7276), DARK = C(0x14161a), WOOD = C(0x4c3725), BARK = C(0x2f2822), STONE = C(0xb9bcc0), WHITE = C(0xffffff);
  const steel = (rough = .45) => b('solid').look(rough, .75), paint = (rough = .5) => b('solid').look(rough, .05), matte = () => b('solid').look(.85, 0);
  const cell = k => { const u = (k & 1) / 2, v = k >> 1 ? 0 : .5; return [u + .004, v + .004, u + .496, v + .496]; }; // cut-out atlas: 0 railing, 1 truss, 2 fir boughs, 3 grating
  const spark = (x, y, z, c, size) => { halo.p.push(x, y, z); halo.c.push(c.r, c.g, c.b); halo.s.push(size); };
  const pool = (x, z, w, d, c, yaw = 0) => b('pool').top(x, .025, z, w, d, c, yaw, true);
  function reflect(x, y, z, c, size) { // the wet road shader moves this quad to the mirror image of the light
    const w = b('wet'), o = w.p.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.vert(x, y, z, size, 0, 0, c, u, v);
    w.face(o);
  }
  function cable(ax, ay, az, bx, by, bz, sag, n = 8, bulbs = 0) {
    const at = t => [ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t];
    for (let k = 0; k < n; k++) wire.push(...at(k / n), ...at((k + 1) / n));
    for (let k = 1; k < bulbs; k++) { const [x, y, z] = at(k / bulbs); spark(x, y - .06, z, C(0xffc98a, 1.6), .32); }
  }

  // ---------- street furniture ----------
  function lamp(x, z, a, hex) { // a = direction to the road
    const s = Math.sin(a), k = Math.cos(a), hx = x + s * 1.8, hz = z + k * 1.8, m = steel(.5), cool = hex !== 0xffb46b;
    m.tube(x, 0, z, x, .9, z, .1, .09, 8, STEEL); m.tube(x, .9, z, x, 5.75, z, .065, .045, 7, STEEL);
    m.tube(x, 5.7, z, x + s * 1.35, 5.92, z + k * 1.35, .04, .035, 5, STEEL);
    m.box(hx - s * .1, 5.8, hz - k * .1, .28, .13, .8, STEEL, a);
    b('glow').top(hx, 5.79, hz, .2, .55, C(hex, 9), a, false, -1);
    b('glow').box(hx, 5.74, hz, .16, .05, .45, C(hex, 5), a);
    spark(hx, 5.66, hz, C(hex, .75), 3.4);
    reflect(hx, 5.6, hz, C(cool ? 0xbcd6ff : 0xffa850, .9), .75);
    lamps.push({ x: hx, y: 5.6, z: hz, color: hex });
  }
  function billboard(x, z, y, a, dist, hw, lift = 1.3) {
    const s = Math.sin(a), k = Math.cos(a), bx = x + s * dist, bz = z + k * dist, y0 = y + lift, id = adId++ % ADS.length;
    const m = steel(.55);
    m.box(bx, y0 - .15, bz, hw * 2 + .3, hw + .3, .28, STEEL, a);
    for (const o of [-hw * .7, hw * .7]) {
      m.tube(bx + k * o, y, bz - s * o, bx + k * o, y0, bz - s * o, .13, .13, 8, GALV);
      if (!y) solidBox(bx + k * o, bz - s * o, .6, .6);
    }
    for (const o of [-hw * .5, hw * .5]) { m.on(a, bx, bz, .14, o, y0 - .3, .3, .1, .9, DARK); b('glow').on(a, bx, bz, .85, o, y0 - .2, .22, .04, .14, C(0xffe6c8, 4)); }
    b('ads').wall(a, bx, bz, .15, 0, y0, y0 + hw, hw, WHITE, [0, 1 - (id + 1) / ADS.length, 1, 1 - id / ADS.length]);
    reflect(bx + s * .3, y0 + hw / 2, bz + k * .3, C(0x8a7f74), hw * .5);
  }
  function sign(a, x, z, dist, off, y, hw, id) {
    const c = id & 1, r = id >> 1;
    b('sign').wall(a, x, z, dist, off, y, y + hw * 2 / 6.5, hw, WHITE, [c / 2, 1 - (r + 1) / SIGN_ROWS, (c + 1) / 2, 1 - r / SIGN_ROWS]);
  }
  function bareTree(x, z, s) {
    const m = matte();
    const limb = (ax, ay, az, dx, dy, dz, len, r, lv) => {
      const l = Math.hypot(dx, dy, dz), bx = ax + dx / l * len, by = ay + dy / l * len, bz = az + dz / l * len;
      m.tube(ax, ay, az, bx, by, bz, r, r * (lv ? .4 : .55), [7, 4, 3, 3][lv], BARK);
      if (lv === 3) return;
      const n = [6, 4, 3][lv], turn = Q(0, 6.283);
      for (let q = 0; q < n; q++) {
        const t = (lv ? .3 : .42) + (1 - (lv ? .3 : .42)) * (q + .8) / n, w = turn + q * 2.4, out = lv ? .75 : .95;
        limb(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, dx / l * .7 + Math.sin(w) * out, dy / l * .7 + Q(.05, .5), dz / l * .7 + Math.cos(w) * out,
          len * Q(.42, .6) * (1.15 - t * .4), r * (1 - t * .5) * .5, lv + 1);
      }
    };
    limb(x, 0, z, Q(-.06, .06), 1, Q(-.06, .06), 4.6 * s, .17 * s, 0);
  }
  function fir(x, z, h, R0, n) { // skirts of needles over each other, every second rib is the tip of a bough; n = 2 random numbers each, the plan of the city counts on them
    const q = Array.from({ length: n * 2 }, r2), T = n > 99 ? 11 : 5, K = n > 99 ? 20 : 14, H = h * (.09 + .8 / T), m = b('cut'), [u0, v0, u1, v1] = cell(2);
    matte().tube(x, 0, z, x, h * .2, z, h * .018 + .05, h * .016 + .04, 5, BARK);
    for (let i = 0; i < T; i++) {
      const y = h * (.11 + .8 * i / T), R = R0 * (1 - i / T * .94), turn = q[i] * 6.283, o = m.p.length / 3;
      for (let k = 0; k <= K; k++) {
        const tip = k & 1, w = q[T + i * K + k % K], a = turn + (k + (w - .5) * .5) / K * 6.283, s = Math.sin(a), c = Math.cos(a), r = R * (tip ? .96 + .2 * w : .74 + .1 * w), u = tip ? u1 : u0;
        m.vert(x + s * r, y + R * (tip ? -.06 - .08 * w : .1), z + c * r, s, .6, c, C(0xffffff, tip ? 1 : .6), u, v0);
        m.vert(x + s * r * .58, y + H * .46, z + c * r * .58, s, .9, c, C(0xffffff, tip ? .85 : .6), u, (v0 + v1) / 2);
        m.vert(x, y + H, z, s, .9, c, C(0xffffff, i < T - 1 ? .3 : .9), u, v1);
        if (k < K) { const e = o + k * 3; m.i.push(e, e + 3, e + 4, e, e + 4, e + 1, e + 1, e + 4, e + 2); }
      }
    }
  }
  function bench(x, z, a) {
    const m = matte(), s = Math.sin(a), k = Math.cos(a), p = (o, d) => [x + k * o + s * d, z - s * o + k * d];
    for (const d of [-.16, 0, .16]) { const [px, pz] = p(0, d); m.box(px, .43, pz, 1.8, .04, .13, WOOD, a); }
    for (const y of [.62, .78]) { const [px, pz] = p(0, -.27); m.box(px, y, pz, 1.8, .11, .035, WOOD, a); }
    for (const o of [-.75, .75]) { const [px, pz] = p(o, 0), [qx, qz] = p(o, -.25); steel().box(px, 0, pz, .05, .43, .4, DARK, a); steel().box(qx, .4, qz, .05, .5, .04, DARK, a); }
  }
  function bin(x, z) { const m = steel(.5); m.tube(x, 0, z, x, .85, z, .23, .25, 10, STEEL); m.tube(x, .95, z, x, 1.05, z, .27, .2, 10, DARK); m.top(x, 1.05, z, .28, .28, DARK); m.tube(x, .8, z, x, 1, z, .03, .03, 4, DARK); }
  function bollard(x, z) { const m = steel(.5); m.tube(x, 0, z, x, .95, z, .07, .065, 8, DARK); m.top(x, .95, z, .1, .1, DARK); b('glow').on(0, x, z, -.075, 0, .8, .152, .035, .15, C(0xd8d8d0, .35)); }
  function bike(x, z, a, hex) {
    const s = Math.sin(a), k = Math.cos(a), m = steel(.4), p = f => [x + s * f, z + k * f], c = C(hex);
    const bar = (f0, y0, f1, y1, r = .017, cc = c) => { const A = p(f0), B = p(f1); m.tube(A[0], y0, A[1], B[0], y1, B[1], r, r, 4, cc); };
    for (const f of [-.52, .52]) { const [px, pz] = p(f); m.geo(wheel, px, .34, pz, 1, 1, 1, DARK, a + HP); }
    bar(-.52, .34, -.18, .8); bar(-.52, .34, -.1, .3); bar(-.1, .3, -.2, .88); bar(-.1, .3, .4, .78); bar(-.18, .78, .4, .82); bar(.52, .34, .38, .98);
    const [hx, hz] = p(.36); m.box(hx, .98, hz, .56, .025, .025, DARK, a); const [qx, qz] = p(-.21); m.box(qx, .88, qz, .14, .05, .25, DARK, a);
  }
  // ---------- autumn corner: charred hire scooters, a bin and plane trees on the park's east pavement ----------
  // Fixed layout, no rnd()/Q() calls: the rest of the city still grows exactly as before.
  const crowns = []; // x, y, z, radius of the leaf clouds, the mesh is made with the materials
  function autumnCorner(x, z) {
    const ASH = C(0x3b3632), RUST = C(0x6a4630), YEL = C(0x9a6c24), PAINT_W = C(0xd5d4cb), LANE = C(0x2f5f4a);
    const leaf = [C(0xc07a2a), C(0xd39a3c), C(0xa85c22), C(0xcf8426)];
    go(x + 27, z + 11);
    const m = paint(.75);
    // two burnt scooters, one collapsed
    function wreck(px, pz, a, hue, tipped) {
      const b = paint(.78), s = Math.sin(a), k = Math.cos(a), bar = (f0, y0, f1, y1, r, c) => b.tube(px + k * f0, y0, pz - s * f0, px + k * f1, y1, pz - s * f1, r, r, 5, c);
      const W = (f, d, y) => [px + k * f + s * d, y, pz - s * f + k * d];
      let p = W(0, 0, .15); b.box(p[0], .13, p[2], .7, .05, .2, hue, a);
      bar(.32, .17, .24, tipped ? .78 : 1.0, .032, ASH); // stem
      p = W(.24, 0, 0); b.box(p[0], tipped ? .76 : .98, p[2], .035, .035, .58, C(0x0d0c0b), a);
      for (const d of [-.27, .27]) { p = W(.24, d, 0); b.box(p[0], tipped ? .74 : .96, p[2], .09, .06, .16, YEL, a); }
      bar(.42, .16, .5, .2, .028, RUST); bar(-.1, .16, -.48, .16, .03, ASH);
      p = W(-.5, 0, 0); b.geo(wheel, p[0], .2, p[2], .62, .62, .62, C(0x0d0c0b), a + HP);
      p = W(.5, 0, 0); if (tipped) b.geo(wheel, p[0], .06, p[2], .62, .2, .62, C(0x0d0c0b), a + HP); else b.geo(wheel, p[0], .2, p[2], .62, .62, .62, ASH, a + HP);
      bar(-.42, .17, -.3, .62, .026, RUST); bar(-.44, .2, -.7, .5, .026, ASH); // melted rear fender and stand
    }
    // scorched pavement under the wreckage
    m.geo(blob, x + 26.9, .012, z + 11.7, 2.1, .025, 2.5, C(0x0a0908), .6);
    m.geo(blob, x + 26.1, .011, z + 10.2, 1.15, .02, 1.4, C(0x120f0d), -.3);
    paint(.8).top(x + 27.1, .031, z + 11.7, 2.6, 3.3, C(0x0f0e0c), .55);
    wreck(x + 26.7, z + 11.1, .4, C(0x7a5a20), false);
    wreck(x + 27.1, z + 12.7, 2.2, C(0x5c544c), true);
    // municipal bin and the white sack leaning on it
    paint(.65).box(x + 27.55, 0, z + 8.8, .72, 1.12, .86, C(0x5b646c), -.12);
    paint(.6).box(x + 27.55, 1.14, z + 8.8, .8, .16, .94, C(0x394755), -.12);
    steel(.5).tube(x + 27.22, 1.24, z + 8.44, x + 27.22, 1.42, z + 8.44, .03, .03, 5, C(0x1c2024));
    paint(.8).box(x + 26.72, 0, z + 9.52, .34, .56, .2, C(0xd8d5cc), .34);
    paint(.8).box(x + 26.63, .12, z + 9.39, .3, .2, .035, C(0x31517e), .34);
    // green cycle lane on the road beside the curb, with dirty white lines and NO painted on the tarmac
    paint(.62).top(x + 30.8, .03, z, 1.62, 54, LANE, 0);
    paint(.62).top(x + 29.98, .032, z, .12, 54, PAINT_W, 0);
    paint(.62).top(x + 31.66, .032, z, .12, 54, PAINT_W, 0);
    const mark = (bx, bz, w, d, a) => paint(.6).top(x + bx, .034, z + bz, w, d, PAINT_W, a);
    mark(34.2, 11.25, .16, 1.5, 0); mark(35.4, 11.25, .16, 1.5, 0); mark(34.8, 11.2, .16, 1.85, -.675);
    for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4; mark(36.9 + Math.cos(a) * .62, 11.25 + Math.sin(a) * .78, .15, .62, -a); }
    // plane trees in autumn colour along the park rail
    for (const [tx, tz, ts] of [[25.3, 4.6, 1.12], [25.5, 14.1, 1.24], [25.2, 22.6, 1.05]]) {
      const bark = matte();
      bark.tube(x + tx, 0, z + tz, x + tx + .12, 2.3 * ts, z + tz + .05, .25 * ts, .19 * ts, 8, C(0x574d40));
      bark.tube(x + tx + .12, 2.3 * ts, z + tz + .05, x + tx - .08, 4.2 * ts, z + tz - .1, .19 * ts, .11 * ts, 7, C(0x574d40));
      for (let q = 0; q < 5; q++) {
        const a = q * 1.2566 + tx, dx = Math.cos(a) * 1.9 * ts, dz = Math.sin(a) * 1.9 * ts, Y = (4.3 + (q % 2) * .8) * ts;
        bark.tube(x + tx - .08, 4.0 * ts, z + tz - .1, x + tx + dx, Y, z + tz + dz, .08 * ts, .045 * ts, 5, C(0x574d40));
        crowns.push([x + tx + dx * 1.05, Y + .5 * ts, z + tz + dz * 1.05, 1.5 * ts]);
      }
      crowns.push([x + tx - .1, 5.6 * ts, z + tz, 1.9 * ts]);
      paint(.7).top(x + tx, .032, z + tz, 1.5, 1.5, C(0x14110e), 0);
      for (let i = 0; i < 16; i++) { const a = i * 2.399, r = .5 + ((i * 37) % 17) * .12; paint(.85).top(x + tx + Math.cos(a) * r, .033, z + tz + Math.sin(a) * r, .26, .16, leaf[i & 3], i * 1.3); }
    }
    // loose leaves blown along the pavement
    for (let i = 0; i < 46; i++) {
      const lx = 24.2 + ((i * 53) % 47) * .1, lz = 1.5 + ((i * 29) % 89) * .23;
      paint(.85).top(x + lx, .033, z + lz, .26, .17, leaf[i & 3], i * .9);
    }
    go(x, z);
  }
  function shelter(x, z, a) {
    const s = Math.sin(a), k = Math.cos(a), m = steel(.4);
    for (const o of [-1.9, 1.9]) for (const d of [-.6, .5]) m.box(x + k * o + s * d, 0, z - s * o + k * d, .07, 2.4, .07, STEEL, a);
    m.box(x, 2.4, z, 4.2, .1, 1.6, STEEL, a); b('glow').top(x, 2.39, z, 3.4, .14, C(0xe6f0ff, 3.5), a, false, -1);
    m.on(a, x, z, -.64, 0, .3, 3.8, .05, .05, STEEL); m.on(a, x, z, -.64, 0, 2.1, 3.8, .05, .05, STEEL);
    const id = adId++ % ADS.length;
    b('ads').wall(a, x, z, -.58, .7, .7, 1.75, 1.05, WHITE, [0, 1 - (id + 1) / ADS.length, 1, 1 - id / ADS.length]);
    m.on(a, x, z, -.64, .7, .66, 2.2, 1.14, .05, DARK); bench(x - s * .3, z - k * .3, a); pool(x + s * .3, z + k * .3, 6, 4, C(0x39434c), a);
  }
  function furnish(x, z, i, j) { // sidewalks of one block; the curb is a low stone lip because the whole game stands on y = 0
    const hex = LOOK[district(x, z)].lamp;
    for (let k = 0; k < 4; k++) {
      const a = k * HP, s = Math.sin(a), c = Math.cos(a), at = (o, d) => [x + s * d + c * o, z + c * d - s * o];
      for (let o = -21; o <= 21; o += 6) { b('concrete').F = [0, 0, 0, 0]; b('concrete').on(a, x, z, 28.72, o, 0, 5.97, .1, .27, STONE); }
      for (const o of [-14, 14]) lamp(...at(o, 28.3), a, hex);
      if (r2() < .55) { const [px, pz] = at(Q(-10, 10), 27.6); bench(px, pz, a); }
      if (r2() < .7) bin(...at(Q(15.5, 18), 28)); if (r2() < .4) bin(...at(Q(-12, -9), 28));
      if (r2() < .5) for (let q = 0; q < 5; q++) bollard(...at(19.5 + q * 1.1, 28.4));
      if (r2() < .3) { const o = Q(-7, 3); for (let q = 0; q < 3; q++) bike(...at(o + q * .7, 27.7), a + Q(-.12, .12), any([0x5a1f1c, 0x1f3a4a, 0x33383c, 0x6b6a62, 0x24402f])); }
      if (r2() < .22) shelter(...at(4.5, 27.5), a);
      if (r2() < .35) { const [px, pz] = at(Q(-19, -16), 27.4); paint(.55).box(px, 0, pz, .9, 1.25, .45, C(0x4a5450), a); } // street cabinet
      if ((k === 0 ? j < N - 1 : k === 1 && i < N - 1) && r2() < .8) cable(...[at(-14, 28.3), at(-14, 43.7)].flatMap(([u, v]) => [u, 5.6, v]), .5, 8, i >= 2 && j <= 5 ? 14 : 0);
    }
  }

  // ---------- buildings ----------
  const WALLS = [
    ['brick', [0xffffff, 0xd8c8c0, 0xb8a8a4, 0xf0d8c0]], ['tiles', [0xe8e8f0, 0xb8bcc4, 0xd8d0c4]], ['concrete', [0xa8acb4, 0x8c8f96, 0xc0beb8]], ['plaster', [0xf4e8d4, 0xe0b88c, 0xc88c78, 0xa8b4ac, 0xd4d4cc]],
  ];
  function face(m, tint, a, x, z, dist, len, y0, top, bay, ww, wh, seed, v0 = 0) {
    const n = Math.max(1, Math.round(len / bay));
    m.F = [len / n, Math.min(ww, len / n - .25), wh, seed];
    m.wall(a, x, z, dist, 0, y0, top, len / 2, tint, [0, v0, len, v0 + top - y0]); m.F = [0, 0, 0, 0];
    return n;
  }
  // Glass double door with a lit header. The leaves lie inside the cut of the doorway, so they are gone while the house is open.
  function doorway(a, x, z, dist, o, c, id, y = DOOR_H + .14, out = .26) {
    const m = paint(.45), g = b('shop');
    g.F = [DOOR * 2, DOOR_H, 3, 1]; g.wall(a, x, z, dist + .17, o, .02, DOOR_H, DOOR, WHITE, [0, -.46, DOOR * 2, DOOR_H - .48]);
    for (const e of [-DOOR - .05, DOOR + .05]) m.on(a, x, z, dist, o + e, 0, .1, DOOR_H, .24, c);
    m.on(a, x, z, dist, o, DOOR_H, DOOR * 2 + .2, .12, .24, c); m.on(a, x, z, dist, o, 0, .07, DOOR_H - .01, .2, c);
    for (const e of [-.1, .1]) steel(.25).on(a, x, z, dist + .2, o + e, .85, .03, .5, .05, GALV);
    b('glow').on(a, x, z, dist + .24, o, DOOR_H + .03, 1.3, .05, .04, C(0xffc890, 5));
    if (id >= 0) sign(a, x, z, dist + out, o, y, .85, id);
  }
  function shopFront(p, k, id) {
    const a = k * HP, { x, z } = p, len = k & 1 ? p.d : p.w, dist = (k & 1 ? p.w : p.d) / 2, sw = len - 1.2, m = paint(.45), frame = C(any([0x16181b, 0x1f2a26, 0x2a1c18, 0x20242c, 0x35322c]));
    b('shop').F = [sw, 2.62, id % 8, r2() * 90 + 1];
    b('shop').wall(a, x, z, dist + .05, 0, .48, 3.1, sw / 2, WHITE, [0, 0, sw, 2.62]);
    m.on(a, x, z, dist, 0, 0, sw, .48, .16, frame); m.on(a, x, z, dist, 0, 3.1, sw + .3, .78, .24, frame);
    const n = Math.max(2, Math.round(sw / 2)), o = p.b.doors.find(q => q.k === k).u;
    r2(); // one unused draw, the rest of the city keeps its look
    for (let q = 0; q <= n; q++) m.on(a, x, z, dist, -sw / 2 + q * sw / n, .4, .08, 2.7, .15, frame);
    m.on(a, x, z, dist, 0, 2.42, sw, .06, .13, frame);
    doorway(a, x, z, dist, o, frame, -1);
    const hw = Math.min(2.2, sw * .42);
    sign(a, x, z, dist + .25, 0, 3.16, hw, id);
    for (const e of [-hw * .6, hw * .6]) { steel().on(a, x, z, dist + .2, e, 3.95, .03, .03, .45, DARK); b('glow').on(a, x, z, dist + .55, e, 3.9, .12, .05, .1, C(0xffd8a8, 5)); }
    if (r2() < .35) { // canvas awning
      const s = Math.sin(a), c = Math.cos(a), at = (u, y, d) => [x + s * d + c * u, y, z + c * d - s * u], h = sw / 2, t = C(any([0x4a2420, 0x24382e, 0x2a3040, 0x57503f]));
      matte().quad(at(-h, 2.6, dist + 1.4), at(h, 2.6, dist + 1.4), at(h, 3.12, dist + .2), at(-h, 3.12, dist + .2), t);
      matte().quad(at(h, 2.6, dist + 1.4), at(-h, 2.6, dist + 1.4), at(-h, 3.1, dist + .2), at(h, 3.1, dist + .2), t);
      matte().on(a, x, z, dist + 1.38, 0, 2.42, sw, .2, .03, t);
    }
    const s = Math.sin(a), c = Math.cos(a), warm = C(r2() < .7 ? 0xffb877 : 0xdfe8ff, .16);
    pool(x + s * (dist + 1.7), z + c * (dist + 1.7), sw + 2, 5.4, warm, a);
    if (r2() < .5) reflect(x + s * dist, 2, z + c * dist, C(0xc08850, .6), 1.6);
  }
  function rooftop(x, y, z, w, d) {
    const m = steel(.6);
    if (r2() < .7) { const px = x + Q(-.2, .2) * w, pz = z + Q(-.2, .2) * d; b('concrete').box(px, y, pz, 3, 2.5, 3.6, C(0x9a9c9e)); m.on(0, px, pz, 1.8, 0, y, .95, 2, .04, STEEL); }
    for (let k = 0; k < 3; k++) if (r2() < .6) { const px = x + Q(-.35, .35) * w, pz = z + Q(-.35, .35) * d; m.box(px, y + .25, pz, Q(1, 2), Q(.8, 1.3), Q(.9, 1.4), GALV, k * HP); m.tube(px, y + 1.2, pz, px, y + 1.75, pz, .3, .3, 9, STEEL); }
    if (r2() < .3) { // water tank on legs
      const px = x + Q(-.25, .25) * w, pz = z + Q(-.25, .25) * d;
      for (const [u, v] of [[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]]) m.box(px + u, y, pz + v, .12, 1.7, .12, STEEL);
      matte().tube(px, y + 1.7, pz, px, y + 4.2, pz, 1.25, 1.2, 14, WOOD); matte().geo(cone, px, y + 4.65, pz, 1.35, .9, 1.35, STEEL);
    }
    if (r2() < .5) { const px = x + w * .3, pz = z + d * .3; m.tube(px, y, pz, px, y + 5, pz, .04, .02, 5, GALV); for (const q of [3.4, 4, 4.5]) m.box(px, y + q, pz, .9, .02, .02, GALV); if (y > 30) { spark(px, y + 5.1, pz, C(0xff2a1c, 1.5), 1.6); b('glow').box(px, y + 5, pz, .12, .14, .12, C(0xff2a1c, 5)); } }
  }
  function building(p) {
    const { x, z, w, d, st, sides } = p, seed = r2() * 40 + 1, glassy = p.h > 34 && st > 0;
    const [mat, tints] = WALLS[st === 0 && r2() < .35 ? 3 : st === 3 && r2() < .4 ? 0 : st === 2 && r2() < .4 ? 1 : st], tint = C(any(tints), mat === 'plaster' ? 1.15 : 1);
    const m = b(mat), k0 = b('concrete'), office = st === 1 || st === 2, sd = seed + (office ? 50 : 0);
    p.b.rub = { brick: 0x74432f, tiles: 0x8a8c90, concrete: 0x74746f, plaster: 0x8a7c68 }[mat];
    const bay = bayOf(p), ww = glassy ? 1.5 : office ? 2.7 : st === 3 ? 2.1 : 1.15, wh = glassy ? 2.75 : office ? 1.7 : 1.6;
    const floors = h => Math.max(1, Math.round((h - .8) / FLOOR)), n = floors(p.h1), top = .8 + n * FLOOR;
    for (let k = 0; k < 4; k++) {
      const a = k * HP, len = k & 1 ? d : w, dist = (k & 1 ? w : d) / 2, si = sides.indexOf(k), shop = si >= 0 ? p.shops[si] : -1;
      const bays = face(m, tint, a, x, z, dist, len, 0, top, bay, ww, wh, shop >= 0 ? -sd : sd), bw = len / bays;
      if (si < 0) continue;
      if (shop >= 0) shopFront(p, k, shop);
      else { // front door of the flats
        const o = p.b.doors.find(q => q.k === k).u, s = Math.sin(a), c = Math.cos(a);
        doorway(a, x, z, dist, o, C(any([0x2c1d14, 0x1c2b26, 0x26282c, 0x3a1a17])), 26 + (k & 1), 2.76, .76);
        for (const e of [-DOOR - .22, DOOR + .22]) k0.on(a, x, z, dist, o + e, 0, .24, 2.6, .14, STONE);
        k0.on(a, x, z, dist, o, DOOR_H + .12, 2.3, .18, .14, STONE); k0.on(a, x, z, dist, o, 2.6, 2.4, .12, .75, STONE);
        b('glow').on(a, x, z, dist + .4, o, 2.54, .24, .06, .24, C(0xffc890, 6)); pool(x + s * (dist + 1) + c * o, z + c * (dist + 1) - s * o, 4, 4, C(0x4a3018), a);
      }
      k0.on(a, x, z, dist, 0, 3.9, len + .1, .16, .22, STONE); // band over the ground floor
      if (!glassy) for (let f = 1; f < Math.min(n, 8); f++) for (let q = 0; q < bays; q++) {
        const hw = Math.min(ww, bw - .25) / 2; k0.sill(a, x, z, dist, -len / 2 + (q + .5) * bw, f * FLOOR + 1.53, hw + .08, .13, .08, STONE);
      }
      else for (let q = 0; q <= bays; q += 2) steel(.4).on(a, x, z, dist, -len / 2 + q * bw, 4.2, .1, top - 4.2, .22, STEEL);
      const extra = r2();
      if (!office && extra < .35 && n > 2) for (let q = 1; q < bays; q += 3) for (let f = 1; f < Math.min(n, 8); f++) { // balconies
        const o = -len / 2 + (q + .5) * bw, y = f * FLOOR + .66, s = Math.sin(a), c = Math.cos(a);
        k0.on(a, x, z, dist, o, y, 2.2, .16, 1.15, STONE);
        b('cut').wall(a, x, z, dist + 1.1, o, y + .16, y + 1.2, 1.08, C(0x303438), cell(0));
        for (const e of [-1, 1]) b('cut').wall(a + e * HP, x + s * (dist + .56) + c * o, z + c * (dist + .56) - s * o, 1.08, 0, y + .16, y + 1.2, .55, C(0x303438), cell(0));
      } else if (st !== 1 && extra < .55 && n > 3 && len > 9) { // fire stairs
        const o = len / 2 - 2.6, s = Math.sin(a), c = Math.cos(a), e = steel(.65), at = (u, y, q) => [x + s * (dist + q) + c * (o + u), y, z + c * (dist + q) - s * (o + u)], iron = C(0x23211f);
        for (let f = 1; f < Math.min(n, 9); f++) {
          const y = f * FLOOR + .9, dir = f & 1 ? 1 : -1;
          e.on(a, x, z, dist, o, y, 3.6, .06, 1.2, iron);
          b('cut').wall(a, x, z, dist + 1.2, o, y, y + 1.05, 1.8, C(0x2c2a28), cell(0));
          if (f < Math.min(n, 9) - 1) { const A = at(-1.3 * dir, y, .5), B = at(-1.3 * dir, y, 1.1), D = at(1.3 * dir, y + FLOOR, 1.1), E = at(1.3 * dir, y + FLOOR, .5); b('cut').quad(A, B, D, E, C(0x3a3633), cell(3)); e.tube(...B, ...D, .04, .04, 4, iron); }
        }
      }
      const px = x + Math.sin(a) * (dist + .08) + Math.cos(a) * (len / 2 - .25), pz = z + Math.cos(a) * (dist + .08) - Math.sin(a) * (len / 2 - .25);
      steel(.6).tube(px, 0, pz, px, top, pz, .055, .055, 5, GALV); // drain pipe
      if (r2() < .4) for (let q = 0; q < 3; q++) steel(.5).on(a, x, z, dist, -len / 2 + (Math.floor(r2() * bays) + .5) * bw + ww * .5 + .5, FLOOR * (1 + Math.floor(r2() * Math.min(5, n - 1))) + 1, .7, .55, .32, GALV);
    }
    if (p.peak) { // hipped roof with a chimney
      const e = .35, y = top, r = Math.min(w, d) * .36, X = w / 2 + e, Z = d / 2 + e, rx = Math.max(0, w - d) / 2 + .3, rz = Math.max(0, d - w) / 2 + .3, sl = b('snow');
      k0.box(x, y, z, w + .7, .3, d + .7, STONE);
      const P = (u, v) => [x + u * X, y + .3, z + v * Z], T = (u, v) => [x + u * rx, y + .3 + r, z + v * rz], uv = [0, 0, w, r * 1.6];
      sl.quad(P(-1, 1), P(1, 1), T(1, 1), T(-1, 1), WHITE, uv); sl.quad(P(1, 1), P(1, -1), T(1, -1), T(1, 1), WHITE, uv);
      sl.quad(P(1, -1), P(-1, -1), T(-1, -1), T(1, -1), WHITE, uv); sl.quad(P(-1, -1), P(-1, 1), T(-1, 1), T(-1, -1), WHITE, uv); sl.quad(T(-1, 1), T(1, 1), T(1, -1), T(-1, -1), WHITE, uv);
      b('brick').box(x + w * .22, y, z + d * .12, .9, r + 1.4, .9, C(0xc8b8b0));
    } else {
      m.box(x, top, z, w, .95, d, tint); k0.box(x, top + .5, z, w + .56, .3, d + .56, STONE); rooftop(x, top + .95, z, w * .8, d * .8);
    }
    if (p.ad) { const k = sides[0]; billboard(x, z, top + .9, k * HP, (k & 1 ? w : d) / 2 - .6, Math.min(5, (k & 1 ? d : w) * .36)); }
    if (p.tiered) {
      const w2 = w * .66, d2 = d * .66, n2 = floors(p.h - p.h1), t2 = top + n2 * FLOOR;
      for (let k = 0; k < 4; k++) face(m, tint, k * HP, x, z, (k & 1 ? w2 : d2) / 2, k & 1 ? d2 : w2, top, t2, bay, ww, wh, sd + 5, .8);
      m.box(x, t2, z, w2, .95, d2, tint); k0.box(x, t2 + .5, z, w2 + .5, .3, d2 + .5, STONE); rooftop(x, t2 + .95, z, w2 * .8, d2 * .8);
    }
  }

  // ---------- fill the blocks ----------
  for (const p of plans) { go(p.x, p.z); building(p); }
  for (const [x, z, s] of lots) { go(x, z); bareTree(x, z, s * 1.1); bareTree(x + 4, z + 3, .8); bench(x - 2, z + 1, Q(0, 6)); }
  for (const [x, z, a, h, c] of heaps) { go(x, z); b('snow').geo(drift, x, -.06, z, a, h * .75, c * .7, WHITE); }
  for (let i = B0; i <= B1; i++) for (let j = B0; j <= B1; j++) { const x = center(i), z = center(j); go(x, z); furnish(x, z, i, j); }
  { // park with the frozen lake
    const x = center(PARK[0]), z = center(PARK[1]); go(x, z);
    for (let k = 0; k < 30; k++) { // low rail round the ice
      const a = k / 30 * 6.283, a2 = (k + 1) / 30 * 6.283, X = x + Math.cos(a) * 18.4, Z = z + Math.sin(a) * 15.4, X2 = x + Math.cos(a2) * 18.4, Z2 = z + Math.sin(a2) * 15.4;
      if (k % 15 < 2 || (k + 7) % 15 < 2) continue; // gates at the paths
      steel().tube(X, 0, Z, X, 1, Z, .035, .035, 5, STEEL); steel().tube(X, .97, Z, X2, .97, Z2, .025, .025, 4, STEEL);
      b('snow').geo(drift, X * .97 + x * .03, -.05, Z * .97 + z * .03, 1.6, .28, .9, WHITE, -a);
    }
    for (let k = 0; k < 22; k++) {
      const a = k / 22 * 6.283 + .14, r = Q(20, 23.5) / Math.sqrt(Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)))), X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r;
      if (k % 3) bareTree(X, Z, Q(.9, 1.4)); else fir(X, Z, Q(7, 10), 2.6, 60);
    }
    for (const [ox, oz, a] of [[-20, 4, HP], [20, -4, -HP], [4, 17.5, Math.PI], [-4, -17.5, 0]]) bench(x + ox, z + oz, a);
    for (const [ox, oz] of [[-2.6, 17], [2.6, -17], [-20.5, 2.6], [20.5, -2.6]]) { // park lanterns
      steel().tube(x + ox, 0, z + oz, x + ox, 3.4, z + oz, .06, .04, 7, DARK); b('glow').tube(x + ox, 3.4, z + oz, x + ox, 3.75, z + oz, .13, .17, 8, C(0xffc98a, 5)); steel().geo(cone, x + ox, 3.86, z + oz, .24, .2, .24, DARK);
      spark(x + ox, 3.6, z + oz, C(0xffb46b, .6), 2.2); lamps.push({ x: x + ox, y: 3.3, z: z + oz, color: C(0xffb46b, .3) }); pool(x + ox, z + oz, 11, 11, C(0x5a3a1c));
    }
  }
  autumnCorner(center(PARK[0]), center(PARK[1]));
  { // data centre: glass tower on a podium
    const x = center(TOWER[0]), z = center(TOWER[1]), t = C(0x8c949c); go(x, z); const g = b('tiles');
    for (const [w, y0, y1, v0] of [[38, 0, 10.4, 0], [22, 11.4, 94.6, .8], [13, 95.6, 111.6, .8]]) {
      for (let k = 0; k < 4; k++) {
        face(g, t, k * HP, x, z, w / 2, w, y0, y1, 1.72, 1.58, 2.95, 77, v0);
        for (let q = 0; q <= 22; q += 2) steel(.35).on(k * HP, x, z, w / 2, -w / 2 + q * w / 22, y0 + (y0 ? 0 : 4), .12, y1 - y0 - (y0 ? 0 : 4), .35, STEEL);
      }
      g.F = [0, 0, 0, 0]; g.box(x, y1, z, w + .5, 1, w + .5, C(0xa8adb2));
    }
    for (let k = 0; k < 4; k++) { sign(k * HP, x, z, 19.5, 0, 6.6, 5, 24); steel().on(k * HP, x, z, 19, 0, 6.5, 10.3, 1.75, .42, DARK); steel(.4).on(k * HP, x, z, 19, 0, 3.4, 8, .25, 2.6, STEEL); b('glow').on(k * HP, x, z, 19.4, 0, 3.36, 7, .04, 1.6, C(0xe6f0ff, 3)); doorway(k * HP, x, z, 19, 0, DARK, 26); pool(x + Math.sin(k * HP) * 21, z + Math.cos(k * HP) * 21, 12, 6, C(0x46505a), k * HP); }
    for (let q = 0; q < 6; q++) steel(.6).box(x + (q % 3 - 1) * 5.5 + (q > 2 ? 0 : .5), 11.4, z + (q > 2 ? 14.5 : -14.5), 4, 2.4, 3, GALV); // chillers
    steel(.5).tube(x, 112.6, z, x, 135, z, .4, .1, 8, GALV);
    for (const y of [96, 122, 135]) { const o = y === 96 ? 11 : 0; for (const e of o ? [-1, 1] : [0]) { b('glow').box(x + e * o, y, z + e * o, .4, .45, .4, C(0xff2a1c, 6)); spark(x + e * o, y + .2, z + e * o, C(0xff2a1c, 2), 4); } }
    for (const ox of [-22.5, 22.5]) for (const oz of [-22.5, 22.5]) bareTree(x + ox, z + oz, 1.1);
  }
  { // winter market
    const x = center(MARKET[0]), z = center(MARKET[1]); go(x, z);
    b('concrete').box(x, 0, z, 5, .75, 5, C(0xa8a6a0)); fir(x, z, 24, 6.3, 620);
    for (let k = 0; k < 520; k++) { // bulbs on the skirts of fir()
      const t = Math.pow(k / 520, .8), a = k * 2.39996 + .5, y = 2.7 + t * 20.4, e = (y / 24 - .11) / .8 * 11, i = Math.min(10, Math.floor(e)), r = 6.3 * (1 - i / 11 * .94) * (1 - (e - i) * .41) + .1; spark(x + Math.sin(a) * r, y, z + Math.cos(a) * r, C(0xffc27a, 2.2), .42); }
    b('glow').geo(blob, x, 24.3, z, .28, .28, .28, C(0xffd9a0, 6)); spark(x, 24.3, z, C(0xffc98a, 1), 4);
    pool(x, z, 34, 34, C(0x5c3d1e)); reflect(x, 9, z, C(0xffb868, .8), 2.6);
    for (const [ox, oz] of [[4.6, 4.6], [-4.6, 4.6], [4.6, -4.6], [-4.6, -4.6]]) lamps.push({ x: x + ox, y: 4.2, z: z + oz, color: C(0xffb46b, .45) });
    const cloth = [0x5c2622, 0x2c4236, 0x4f4636, 0x2d3646];
    let id = 0; // the shop numbers of the layout, for the stall signs
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 6.283 + .39, sx = Math.round(x + Math.sin(a) * 18.5), sz = Math.round(z + Math.cos(a) * 18.5), m = matte();
      m.box(sx, 0, sz, 5, .95, 3, WOOD); b('solid').look(1.7).box(sx, .95, sz, 5.1, .05, 3.1, C(0x6a4e34));
      for (const ox of [-2.4, 2.4]) for (const oz of [-1.4, 1.4]) matte().box(sx + ox, .95, sz + oz, .1, 1.75, .1, WOOD);
      const T = C(cloth[k % 4]), P = (u, y, v) => [sx + u, y, sz + v];
      for (const e of [1, -1]) { matte().quad(P(-2.8 * e, 2.6, 1.9 * e), P(2.8 * e, 2.6, 1.9 * e), P(2.8 * e, 3.35, 0), P(-2.8 * e, 3.35, 0), T); b('solid').look(1.8).quad(P(2.8 * e, 2.6, 1.9 * e), P(-2.8 * e, 2.6, 1.9 * e), P(-2.8 * e, 3.33, 0), P(2.8 * e, 3.33, 0), C(0x8a7a62)); matte().on(e > 0 ? 0 : Math.PI, sx, sz, 1.88, 0, 2.4, 5.6, .22, .03, T); }
      const goods = b('solid').look(1.6); // roughness over 1: dry, no snow under the roof
      for (let q = 0; q < 26; q++) goods.box(sx + Q(-2.2, 2.2), 1, sz + Q(-1.2, 1.2), Q(.15, .5), Q(.08, .34), Q(.15, .4), C(any([0x7a3a24, 0x8a6a34, 0x4a5a34, 0x9a8a70, 0x5a2a2a, 0x3c4a58])), Q(0, 1));
      for (const f of [0, 2]) { sign(f * HP, sx, sz, 1.93, 0, 2.66, 1.7, k === 0 ? 25 : (id++ * 5 + 3) % 24); }
      for (const ox of [-1.4, 0, 1.4]) { b('glow').geo(blob, sx + ox, 2.45, sz, .07, .09, .07, C(0xffc58a, 9)); spark(sx + ox, 2.45, sz, C(0xffb46b, .6), 1.3); }
      pool(sx, sz, 9.5, 8, C(0x7a4e24)); reflect(sx, 2.4, sz, C(0xffa850, .7), 1);
      lamps.push({ x: sx, y: 2.3, z: sz + (sz > z ? -2.2 : 2.2), color: C(0xffb46b, .12) });
      cable(sx, 3.3, sz, x, 12, z, 1.6, 14, 24);
    }
    // Anti-car blocks around the market: the 1.6 m gaps let people through, not cars.
    const edge = INNER - .6, count = Math.ceil(edge * 2 / 3.2);
    for (let k = 0; k <= count; k++) {
      const o = -edge + k * (edge * 2 / count);
      for (const [bx, bz] of [[o, -edge], [o, edge], [-edge, o], [edge, o]]) {
        const c = b('concrete'), t = C(any([0xb8bab8, 0xa4a6a4, 0xc4c2bc])), X = x + bx, Z = z + bz;
        c.box(X, 0, Z, 1.6, .62, 1.6, t); // cast block: straight foot, sloped shoulder, flat top
        for (let q = 0; q < 4; q++) { const s = Math.sin(q * HP), k2 = Math.cos(q * HP), at = (u, y, v) => [X + s * v + k2 * u, y, Z + k2 * v - s * u]; c.quad(at(-.8, .62, .8), at(.8, .62, .8), at(.66, .92, .66), at(-.66, .92, .66), t, [0, 0, 1.6, .33]); }
        c.top(X, .92, Z, 1.32, 1.32, t);
        steel(.7).box(X, .92, Z, .22, .05, .04, DARK, k * .7); // lifting eye
        for (let q = 0; q < 4; q++) b('glow').wall(q * HP, X, Z, .806, 0, .36, .46, .3, C(q & 1 ? 0x8a2018 : 0xb0aca0, .22)); // worn reflector strip
        solidBox(X, Z, 1.6, 1.6);
      }
    }
  }

  // Traffic lights: right side of every approach, 24 s cycle on the shared wall clock so all players see the same light.
  const shiftOf = (i, alongX) => (alongX ? 12 : 0) + ((Math.floor(i / (N + 1)) + i % (N + 1)) & 1 ? 6 : 0);
  const clock = () => (Date.now() / 1000) % 24;
  function signal(i, alongX) { const t = (clock() + shiftOf(i, alongX)) % 24; return t < 9 ? 2 : t < 11 ? 1 : 0; } // 2 go, 1 amber, 0 stop
  nodes.forEach((nd, i) => {
    go(nd.x, nd.z);
    for (const l of nd.links) {
      const from = nodes[l], h = Math.atan2(nd.x - from.x, nd.z - from.z), s = Math.sin(h), c = Math.cos(h), alongX = Math.abs(s) > .5;
      const x = nd.x - c * 7.7 - s * 11.6, z = nd.z + s * 7.7 - c * 11.6, a = h + Math.PI, m = steel(.5), g = b('signal'), shift = shiftOf(i, alongX);
      m.tube(x, 0, z, x, 3.5, z, .06, .05, 7, STEEL); m.on(a, x, z, .04, 0, 2.45, .3, .95, .2, DARK);
      [0xff2414, 0xffa21a, 0x1fe08a].forEach((hex, q) => { // red on top
        const y = 3.24 - q * .29; g.F = [shift, q, 0, 0];
        g.wall(a, x, z, .245, 0, y - .1, y + .1, .1, C(hex, 5), [0, 0, 1, 1]); m.on(a, x, z, .24, 0, y + .1, .24, .025, .16, DARK);
      });
    }
  });

  // ---------- shore and docks ----------
  for (const [ox, oz, w, d] of [[0, -1, LIM * 2, 1], [0, 1, LIM * 2, 1], [-1, 0, 1, LIM * 2], [1, 0, 1, LIM * 2]]) { go(ox * LIM, oz * LIM); b('concrete').box(ox * (LIM + .4), -1.4, oz * (LIM + .4), w, 1.95, d, C(0x9a9c9c)); }
  for (const x of [-80, 0, 72]) { // piers with moored fishing boats
    go(x, LIM - 2); b('concrete').box(x, -.5, LIM + 22, 5, .5, 44, C(0x8c8880));
    for (let q = 0; q < 8; q++) for (const e of [-1, 1]) matte().tube(x + e * 2.3, -2, LIM + 3 + q * 5.6, x + e * 2.3, .7, LIM + 3 + q * 5.6, .16, .16, 7, WOOD);
    const bx = x + 6.2, z0 = LIM + 8, L = 17, hull = C(any([0x1c2c3c, 0x4a1e1a, 0x22342c])), P = [];
    for (let q = 0; q <= 10; q++) { const t = q / 10, w = 2.4 * Math.pow(Math.min(1, (1 - t) * 2.6), .6) * (t < .1 ? .9 : 1) + .03; P.push([w, 1 + 1.3 * t * t, z0 + t * L]); }
    const m = paint(.4);
    for (let q = 0; q < 10; q++) { const [w, y, z] = P[q], [w2, y2, z2] = P[q + 1];
      m.quad([bx + w2 * .7, -1.4, z2], [bx + w * .7, -1.4, z], [bx + w, y, z], [bx + w2, y2, z2], hull, undefined, [1, .1, .25 * (1 - w2 / 2.4)]);
      m.quad([bx - w * .7, -1.4, z], [bx - w2 * .7, -1.4, z2], [bx - w2, y2, z2], [bx - w, y, z], hull, undefined, [-1, .1, .25 * (1 - w2 / 2.4)]);
      m.quad([bx - w2, y2 - .35, z2], [bx + w2, y2 - .35, z2], [bx + w, y - .35, z], [bx - w, y - .35, z], WOOD, undefined, [0, 1, 0]);
    }
    m.quad([bx + 1.5, -1.4, z0], [bx - 1.5, -1.4, z0], [bx - 2.2, 1, z0], [bx + 2.2, 1, z0], hull, undefined, [0, 0, -1]);
    m.box(bx, .7, z0 + 7, 3, 2.5, 4, C(0xa8aaa6)); m.box(bx, 3.2, z0 + 7, 3.4, .14, 4.5, C(0x8a8c8a)); m.box(bx, 3.3, z0 + 6.4, 1.6, .5, 1.6, C(0x8a8c8a));
    for (let k = 0; k < 4; k++) for (const o of [-.8, 0, .8]) b('glow').wall(k * HP, bx, z0 + 7, (k & 1 ? 1.5 : 2) + .02, o, 1.95, 2.75, .32, C(0xffc58a, .7));
    steel().tube(bx, 3.3, z0 + 8, bx, 9, z0 + 8, .09, .05, 6, GALV); cable(bx, 8.8, z0 + 8, bx, 2.3, z0 + L, .2, 6); cable(bx, 8.8, z0 + 8, bx, 1.2, z0, .2, 6); cable(bx - 2, 1.2, z0 + 1, x + 2.3, .6, z0, .3, 5);
    b('glow').box(bx, 9, z0 + 8, .12, .16, .12, C(0xfff4e0, 6)); spark(bx, 9.1, z0 + 8, C(0xfff0d8, .8), 2.4);
  }

  // ---------- painted textures ----------
  const sc = canvas(1024, 1024), sg = sc.getContext('2d'), rowH = 1024 / SIGN_ROWS;
  const FONTS = ['600 40px Georgia, serif', '700 38px "Helvetica Neue", Arial, sans-serif', '400 42px "Times New Roman", serif', '300 40px "Segoe UI", Roboto, sans-serif', 'italic 600 40px Georgia, serif'];
  const BOARD = ['#1b2420', '#231a17', '#181c24', '#2b2924', '#1d1d1f', '#2a1c1c'], INK = ['#f2e4c8', '#f4f1ea', '#e8cf9a', '#dfe8ee'];
  sg.textAlign = 'center'; sg.textBaseline = 'middle';
  SIGNS.forEach((s, id) => {
    const cx = (id & 1) * 512, cy = (id >> 1) * rowH;
    sg.fillStyle = BOARD[id % 6]; sg.fillRect(cx, cy, 512, rowH + 1);
    for (let k = 0; k < 40; k++) { sg.fillStyle = `rgba(${r2() < .5 ? '255,255,255' : '0,0,0'},.03)`; sg.fillRect(cx + r2() * 500, cy, Q(1, 12), rowH); } // brush marks and dirt
    sg.font = FONTS[id % 5]; sg.fillStyle = INK[id % 4]; sg.fillText(s, cx + 256, cy + rowH / 2 + 2, 450);
  });
  const signTex = texture(sc);

  const ac = canvas(512, 2048), ag = ac.getContext('2d');
  ag.textAlign = 'left'; ag.textBaseline = 'middle';
  ADS.forEach(([title, sub, dark, light], k) => {
    const y = k * 256, g = ag.createLinearGradient(0, y, 512, y + 256);
    g.addColorStop(0, dark); g.addColorStop(1, light);
    ag.save(); ag.beginPath(); ag.rect(0, y, 512, 256); ag.clip();
    ag.fillStyle = g; ag.fillRect(0, y, 512, 256);
    for (let q = 0; q < 16; q++) { // out-of-focus lights
      const px = Q(230, 530), py = y + Q(0, 256), r = Q(12, 60), f = ag.createRadialGradient(px, py, r * .7, px, py, r);
      f.addColorStop(0, 'rgba(255,226,186,.10)'); f.addColorStop(1, 'rgba(255,226,186,0)'); ag.fillStyle = f; ag.fillRect(px - r, py - r, r * 2, r * 2);
    }
    ag.fillStyle = '#f3efe8'; ag.font = '600 44px "Helvetica Neue", Arial, sans-serif'; ag.fillText(title, 30, y + 150, 450);
    ag.fillStyle = 'rgba(243,239,232,.8)'; ag.font = '400 24px "Helvetica Neue", Arial, sans-serif'; ag.fillText(sub, 32, y + 200, 440);
    ag.restore();
  });

  // Shop interiors: top half back walls, bottom half things that stand in the room (transparent). 1 cell = 5 m x 3.2 m.
  const pc = canvas(1024, 1024), pg = pc.getContext('2d');
  const GOODS = [['#7a4a2a', '#b98a54', '#d8c29a', '#4a2c1c'], ['#8a3a2c', '#c9a13c', '#4c6b3c', '#d9d2c0', '#35546e'], ['#5a3040', '#33424e', '#8b8577', '#1f2226', '#a39a8a'], ['#6a2a24', '#28405a', '#b9a27a', '#3f5a42', '#8a6a3a'],
    ['#3a5a34', '#8a5a1c', '#c8b070', '#23303a', '#6a2018'], ['#c08a48', '#e0b878', '#8a5426', '#f0dcb4'], ['#dfe4e4', '#7fa6a4', '#c4ccd0', '#4f7f8a'], ['#20242a', '#3a4048', '#7a8894', '#1a1c20']];
  const inCell = (id, draw) => { pg.save(); pg.translate((id & 3) * 256, (id >> 2) * 256); pg.beginPath(); pg.rect(0, 0, 256, 256); pg.clip(); draw(); pg.restore(); };
  const box2 = (x, y, w, h, c) => { pg.fillStyle = c; pg.fillRect(x, y, w, h); pg.fillStyle = 'rgba(0,0,0,.28)'; pg.fillRect(x + w * .72, y, w * .28, h); pg.fillStyle = 'rgba(255,255,255,.14)'; pg.fillRect(x, y, w * .2, h); };
  GOODS.forEach((set, id) => {
    inCell(id, () => {
      pg.fillStyle = ['#a08a6c', '#b4aa94', '#a8a298', '#6a4e38', '#3a2c24', '#b09468', '#c4cccc', '#5c6268'][id]; pg.fillRect(0, 0, 256, 256);
      const g = pg.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,240,210,.35)'); g.addColorStop(.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
      const x0 = id === 0 ? 120 : 8, rows = id === 2 ? 2 : 5;
      for (let r = 0; r < rows; r++) {
        const y = 250 - r * (rows === 2 ? 95 : 39), h = rows === 2 ? 80 : 33;
        pg.fillStyle = 'rgba(0,0,0,.45)'; pg.fillRect(x0, y - h, 248 - x0, h);
        for (let x = x0 + 2; x < 242;) { const w = Q(...[[6, 12], [7, 14], [5, 9], [3, 7], [5, 8], [12, 22], [6, 11], [18, 34]][id]), q = h * Q(.55, .95); box2(x, y - q, Math.min(w, 246 - x), q, any(set)); x += w + Q(.5, 2.5); }
        pg.fillStyle = '#2c221a'; pg.fillRect(x0 - 3, y, 254 - x0, 4);
      }
      if (id === 0) { pg.fillStyle = '#1c1f1d'; pg.fillRect(14, 60, 92, 74); pg.fillStyle = 'rgba(240,232,214,.75)'; for (let r = 0; r < 7; r++) pg.fillRect(22, 70 + r * 8, Q(30, 74), 2); }
      pg.fillStyle = g; pg.fillRect(0, 0, 256, 256);
    });
    inCell(id + 8, () => { // counter, tables, racks and people
      const person = (x, h, c) => { const s = h / 1.75, y = 256 - h * 80; pg.fillStyle = '#1c1e24'; pg.fillRect(x - 7 * s, 256 - 66 * s, 6 * s, 66 * s); pg.fillRect(x + 1 * s, 256 - 66 * s, 6 * s, 66 * s);
        pg.fillStyle = c; pg.beginPath(); pg.moveTo(x - 10 * s, y + 26 * s); pg.quadraticCurveTo(x, y + 14 * s, x + 10 * s, y + 26 * s); pg.lineTo(x + 9 * s, y + 80 * s); pg.lineTo(x - 9 * s, y + 80 * s); pg.fill();
        pg.fillStyle = '#b08868'; pg.beginPath(); pg.ellipse(x, y + 10 * s, 5 * s, 9 * s, 0, 0, 7); pg.fill(); pg.fillStyle = '#2a1e18'; pg.beginPath(); pg.ellipse(x, y + 5 * s, 5.6 * s, 6 * s, 0, Math.PI, 0); pg.fill(); };
      if (r2() < .8) person(Q(30, 90), Q(1.6, 1.85), any(['#33424e', '#5a2f2a', '#4a4a42', '#2c3430']));
      if (r2() < .5) person(Q(150, 225), Q(1.6, 1.85), any(['#6a5a44', '#28333c', '#39302e']));
      if (id === 0 || id === 4 || id === 5) for (let x = 24; x < 230; x += 72) { pg.fillStyle = '#3a281a'; pg.fillRect(x, 194, 44, 5); pg.fillRect(x + 20, 199, 4, 57); pg.fillRect(x - 12, 208, 14, 4); pg.fillRect(x - 12, 178, 3, 78); pg.fillRect(x + 52, 208, 14, 4); pg.fillRect(x + 63, 178, 3, 78); }
      else if (id === 2) for (const x of [20, 140]) { pg.fillStyle = '#8a8c8e'; pg.fillRect(x, 150, 92, 3); pg.fillRect(x + 4, 150, 3, 106); pg.fillRect(x + 86, 150, 3, 106); for (let q = 0; q < 13; q++) box2(x + 6 + q * 6.2, 154, 6, Q(50, 72), any(set)); }
      else { box2(110, 178, 130, 78, id === 6 ? '#c8d0d0' : '#5a4430'); pg.fillStyle = '#1c1e20'; pg.fillRect(106, 174, 138, 5); for (let q = 0; q < 6; q++) box2(116 + q * 20, 174 - Q(8, 22), Q(8, 15), 22, any(set)); }
    });
  });
  const shopTex = texture(pc);

  const cc = canvas(512, 512), cg = cc.getContext('2d');
  cg.fillStyle = '#fff'; cg.strokeStyle = '#fff';
  cg.fillRect(0, 0, 256, 14); cg.fillRect(0, 226, 256, 9); for (let x = 1; x < 256; x += 14) cg.fillRect(x, 0, 5, 256); // railing
  cg.lineWidth = 16; cg.beginPath(); cg.moveTo(264, 8); cg.lineTo(504, 248); cg.moveTo(504, 8); cg.lineTo(264, 248); cg.stroke(); cg.fillRect(256, 0, 256, 16); cg.fillRect(256, 0, 14, 256); cg.fillRect(498, 0, 14, 256); // truss
  for (let y = 256; y < 512; y += 16) cg.fillRect(256, y, 256, 9); cg.fillRect(256, 256, 12, 256); cg.fillRect(500, 256, 12, 256); // stair steps
  cg.lineCap = 'round';
  // fir boughs: rows of sprigs that hang down over each other with snow on top, the lowest row is the ragged edge
  const stroke = (x, y, a, l, w, c) => { cg.strokeStyle = c; cg.lineWidth = w; cg.beginPath(); cg.moveTo(x, y); cg.lineTo(x + Math.sin(a) * l, y + Math.cos(a) * l); cg.stroke(); };
  cg.save(); cg.beginPath(); cg.rect(0, 256, 256, 256); cg.clip(); cg.fillStyle = '#15241a'; cg.fillRect(0, 256, 256, 190); cg.scale(3, 1); // a skirt is much longer than one rib is wide
  for (let y = 424; y > 236; y -= 27) for (let x = Q(-6, 3); x < 90; x += Q(9, 15)) {
    const a = Q(-.35, .35), l = Q(52, 78), Y = y + Q(-8, 8), at = q => [x + Math.sin(a) * q, Y + Math.cos(a) * q];
    for (let q = 0; q < l; q += 3) for (const e of [-1, 1]) stroke(...at(q), a + e * Q(.45, .85), 15 * (1 - q / l * .55), 2, any(['#2a4529', '#38592f', '#1c3220', '#466a3c']));
    for (let q = 0; q < l * .72; q += 4) stroke(...at(q), a + Q(-1.4, 1.4), Q(3, 9) * (1 - q / l), 9 - q * .13, any(['#c3ccd8', '#d3dae3', '#aab5c4']));
  }
  cg.restore();
  const cutTex = texture(cc);

  const rc = canvas(64, 4), rg = rc.getContext('2d'); // corrugated steel as a normal map
  for (let x = 0; x < 64; x++) { rg.fillStyle = `rgb(${Math.round(128 + 105 * Math.sin(x / 64 * 6.283))},128,215)`; rg.fillRect(x, 0, 1, 4); }
  const corrTex = texture(rc, true); corrTex.colorSpace = THREE.NoColorSpace; corrTex.repeat.set(1 / .28, 1);

  // ---------- materials ----------
  const loader = new THREE.TextureLoader(), time = { value: 0 }, sigTime = { value: 0 }, uLamp = { value: 1 };
  const NOWHERE = [9e4, 9e4, -9e4, -9e4], vec4s = () => Array.from({ length: 12 }, () => new THREE.Vector4());
  const districtFog = new THREE.Color(0x171b24); // night fog tint of the street you are on, before the time of day paints it
  const cut = { uBox: { value: new THREE.Vector4(...NOWHERE) }, uCn: { value: 0 }, uCa: { value: vec4s() }, uCb: { value: vec4s() } }; // openings of the open house, see cutAt()
  const photo = (name, kind, size = 1) => {
    const t = loader.load(new URL(`./tex_${name}_${kind}.webp`, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.repeat.set(1 / size, 1 / size);
    if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // Adds the city shader parts to a normal three.js material. extra: the geometry has aF.
  function city(m, key, h, extra = false, uniforms = {}, lit = true) {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uN: { value: noise }, uT: time, uLamp }, cut, uniforms);
      const after = (src, name, code) => src.replace(`#include <${name}>`, () => `#include <${name}>\n${code || ''}`);
      const vary = `varying vec2 vM;${extra ? ' flat varying vec4 vF;' : ''}`;
      s.vertexShader = after(s.vertexShader, 'common', `varying vec3 vW, vN; ${vary}${extra ? ' attribute vec4 aF;' : ''}`);
      s.vertexShader = after(s.vertexShader, 'begin_vertex', `vW = position; vN = normal; vM = uv;${extra ? ' vF = aF;' : ''}`);
      let f = after(s.fragmentShader, 'common', HEAD + vary + '\n' + (h.head || ''));
      f = after(f, 'color_fragment', h.color); f = after(f, 'roughnessmap_fragment', h.rough); f = after(f, 'metalnessmap_fragment', h.metal);
      f = after(f, 'normal_fragment_maps', h.norm);
      s.fragmentShader = after(f, 'emissivemap_fragment', (h.emis || '') + (lit ? '\ntotalEmissiveRadiance += diffuseColor.rgb * street(vW, normalize((vec4(normal, 0.) * viewMatrix).xyz)) * uLamp;' : ''));
    };
    m.customProgramCacheKey = () => 'city-' + key;
    return m;
  }
  const std = o => new THREE.MeshStandardMaterial(o);
  const wallMat = (name, size, before = '') => city(std({ map: photo(name, 'diff', size), vertexColors: true, roughness: 1,
    ...(FINE ? { normalMap: photo(name, 'nor', size), roughnessMap: photo(name, 'rough', size) } : {}) }), 'wall-' + name, { ...FACADE, color: before + FACADE.color }, true);
  const snowHook = { color: 'diffuseColor.rgb *= vec3(1.25, 1.3, 1.38);' };
  const MAT = {
    brick: wallMat('brick', 1.05), tiles: wallMat('tiles', 1.5),
    concrete: wallMat('concrete', 3, 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.34))), .65);\n'),
    plaster: wallMat('plaster', 3, 'diffuseColor.rgb = mix(vec3(.27, .235, .18) * vColor.rgb, diffuseColor.rgb, .5);\n'), // calmer than the photo
    shop: city(std({ vertexColors: true }), 'shop', SHOP, true, { uShop: { value: shopTex } }, false),
    solid: city(std({ vertexColors: true }), 'solid', PLAIN),
    cut: city(std({ map: cutTex, vertexColors: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .75 }), 'cut', { color: `${BREAK}bool fir = max(vM.x, vM.y) < .5; float sn = fir ? 0. : snowOn() * .75; if (fir && !gl_FrontFacing) diffuseColor.rgb = vec3(.008, .013, .009); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, sn);` }),
    corr: city(std({ vertexColors: true, roughness: .55, metalness: .25, normalMap: corrTex }), 'corr', { color: PLAIN.color.replace('vM.x > 1. ? 0. : snowOn()', 'snowOn()'), rough: 'roughnessFactor = mix(roughnessFactor, .9, sn);', metal: 'metalnessFactor *= 1. - sn;' }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    signal: city(new THREE.MeshBasicMaterial({ vertexColors: true }), 'signal', { head: 'uniform float uC;', color: `
      float ph = mod(uC + vF.x, 24.), on = vF.y < .5 ? step(11., ph) : vF.y < 1.5 ? max(step(9., ph) * step(ph, 11.), step(23., ph)) : step(ph, 9.);
      if (length(vM - .5) > .5) discard;
      diffuseColor.rgb *= mix(.02, 1., on);` }, true, { uC: sigTime }),
    sign: std({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: .8, roughness: .5 }),
    ads: std({ map: texture(ac), roughness: .35, emissive: 0xffffff, emissiveIntensity: .75 }),
  };
  MAT.ads.emissiveMap = MAT.ads.map;
  const snowDiff = photo('snow', 'diff', 5), snowNor = FINE ? photo('snow', 'nor', 5) : null;
  MAT.snow = city(std({ map: snowDiff, roughness: .85, vertexColors: true, ...(FINE ? { normalMap: snowNor } : {}) }), 'snow', snowHook);

  // ---------- meshes ----------
  const groundMat = std({ roughness: 1 });
  if (FINE) groundMat.defines.FINE = '';
  const u = t => ({ value: t });
  city(groundMat, 'ground' + FINE, GROUND, false, { uA: u(photo('asphalt', 'diff')), uP: u(photo('paving', 'diff')), uS: u(snowDiff),
    ...(FINE ? { uAn: u(photo('asphalt', 'nor')), uPn: u(photo('paving', 'nor')), uSn: u(snowNor) } : {}) });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(LIM * 2, LIM * 2).rotateX(-HP), groundMat);
  ground.receiveShadow = true; scene.add(ground);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-HP).translate(0, -1.2, 0), city(std({ color: 0x06090c, roughness: .1 }), 'sea', {
    color: 'float ic = smoothstep(.6, .64, texture2D(uN, vW.xz / 95. + uT * .0006).b * .8 + texture2D(uN, vW.xz / 13.).b * .2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22, .25, .28), ic);',
    rough: 'roughnessFactor = mix(roughnessFactor, .7, ic);',
    norm: 'vec2 wv = (texture2D(uN, vW.xz / 23. + uT * .008).rg + texture2D(uN, vW.xz / 7. - uT * .013).rg - 1.) * .45 * (1. - ic); normal = normalize((viewMatrix * vec4(wv.x, 1., wv.y, 0.)).xyz);',
  }));
  scene.add(sea);

  { // autumn leaves: cards full of small leaves, scattered in the crowns and lit as if they were one round body
    const lc = canvas(256, 256), lg = lc.getContext('2d'), pos = [], nor = [], uv = [], col = [], idx = [], g = generator(0x1eaf);
    for (let i = 0; i < 230; i++) { // a card is round and has gaps, so no square shows
      const a = g() * 6.283, d = Math.sqrt(g()) * 108, s = 6 + g() * 7;
      lg.save(); lg.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); lg.rotate(g() * 6.283); lg.fillStyle = `hsl(${40 + g() * 14},${20 + g() * 25}%,${58 + g() * 36}%)`;
      lg.beginPath(); lg.moveTo(0, -s * 1.5); lg.quadraticCurveTo(s, -s * .3, 0, s * 1.4); lg.quadraticCurveTo(-s, -s * .3, 0, -s * 1.5); lg.fill(); lg.restore();
    }
    const HUES = [0xd08a30, 0xc06a22, 0xdca53e, 0xa84e1c, 0xb98a2c], V3 = () => new THREE.Vector3(), n = V3(), s1 = V3(), s2 = V3(), p = V3(), c = new THREE.Color();
    for (const [x, y, z, r] of crowns) for (let i = 0; i < 26; i++) {
      n.set(g() - .5, g() - .5, g() - .5).normalize(); const d = r * (.35 + .65 * Math.sqrt(g())), h = r * (.34 + g() * .2);
      p.set(x + n.x * d, y + n.y * d * .75, z + n.z * d); s1.set(g() - .5, g() - .5, g() - .5).cross(n).normalize(); s2.set(g() - .5, g() - .5, g() - .5).cross(s1).normalize();
      c.setHex(HUES[g() * 5 | 0]).multiplyScalar(.55 + .5 * d / r + .2 * n.y); const o = pos.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(p.x + (s1.x * u + s2.x * v) * h, p.y + (s1.y * u + s2.y * v) * h, p.z + (s1.z * u + s2.z * v) * h);
        nor.push(n.x, n.y * .7 + .5, n.z); uv.push(u * .5 + .5, v * .5 + .5); col.push(c.r, c.g, c.b);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setIndex(idx);
    for (const [k, a, w] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, w));
    const leaves = new THREE.Mesh(geo, std({ map: texture(lc), vertexColors: true, alphaTest: .45, side: THREE.DoubleSide, roughness: .8 }));
    leaves.castShadow = leaves.receiveShadow = true; scene.add(leaves);
  }

  const CAST = new Set(['brick', 'tiles', 'concrete', 'plaster', 'solid', 'cut', 'corr']);
  MAT.pool = new THREE.ShaderMaterial({ // soft light on the pavement
    uniforms: { uLamp }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 q; varying vec3 c; varying float f; void main(){ q = uv * 2. - 1.; c = color.rgb; vec4 m = modelViewMatrix * vec4(position, 1.); f = exp(m.z / 130.); gl_Position = projectionMatrix * m; }',
    fragmentShader: `uniform float uLamp; varying vec2 q; varying vec3 c; varying float f; void main(){ float r = max(0., 1. - dot(q, q)); gl_FragColor = vec4(c * r * r * f * .55 * uLamp, 1.);${TAIL}}`,
  });
  MAT.wet = new THREE.ShaderMaterial({ // long mirror streaks of the lights on wet asphalt
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true, uniforms: { t: time, uN: { value: noise }, uLamp },
    vertexShader: `varying vec2 q, w; varying vec3 c;
      void main(){
        vec2 cam = cameraPosition.xz, d = position.xz - cam, o = abs(d);
        float D = length(d) + .01, H = max(cameraPosition.y, .6), k = H / (H + position.y); d /= D;
        // only lights in the same street can be seen, the rest collapse to nothing
        float vis = (1. - smoothstep(18., 27., min(o.x, o.y))) * (1. - smoothstep(70., 190., D)) * smoothstep(2., 8., D);
        float L = min(clamp(D * .16, 1.2, 14.), D * k * .9), W = normal.x * (.4 + D * .01);
        w = cam + d * D * k + (d * uv.y * L + vec2(-d.y, d.x) * uv.x * W) * step(.01, vis);
        q = uv; c = color.rgb * vis;
        gl_Position = projectionMatrix * viewMatrix * vec4(w.x, .035, w.y, 1.);
      }`,
    fragmentShader: `varying vec2 q, w; varying vec3 c; uniform float t, uLamp; uniform sampler2D uN;
      void main(){
        vec2 r = abs(mod(w + 288., 72.) - 36.), e = 1. - q * q;
        float m = (1. - smoothstep(6.1, 6.9, min(r.x, r.y))) * step(max(abs(w.x), abs(w.y)), 119.);
        float big = texture2D(uN, w / 41.).b * .72 + texture2D(uN, w / 9.3 + .37).b * .28, grain = texture2D(uN, w / 1.7).a;
        float a = e.x * e.x * e.x * e.y * e.y * mix(.22 + .5 * smoothstep(.45, .8, grain), 1., smoothstep(.55, .65, big));
        gl_FragColor = vec4(c * a * m * .5 * uLamp, 1.);${TAIL}
      }` });
  for (const [key, part] of parts) {
    const name = key.split(':')[0];
    if (part.i.length) part.mesh(scene, MAT[name], name === 'pool' || name === 'wet' ? 1 : 0, CAST.has(name), name !== 'glow' && name !== 'signal' && name !== 'pool' && name !== 'wet' && name !== 'shop');
  }
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x08090b })));

  const px = { value: 700 }, haloGeo = new THREE.BufferGeometry(); // light bulbs and the glow of the lamps in the damp air
  haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(halo.p, 3));
  haloGeo.setAttribute('color', new THREE.Float32BufferAttribute(halo.c, 3));
  haloGeo.setAttribute('s', new THREE.Float32BufferAttribute(halo.s, 1));
  const halos = new THREE.Points(haloGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, uniforms: { px, uLamp },
    vertexShader: `attribute float s; uniform float px, uLamp; varying vec3 c;
      void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); float d = max(-m.z, .3), z = s * px * projectionMatrix[1][1] * .5 / d;
        c = color.rgb * (exp(-d / 150.) * min(1., z / 1.6) * smoothstep(.4, 4., d + 2. * step(s, 1.))) * mix(.35, 1., uLamp); gl_PointSize = clamp(z, 1.6, 260.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(c * (exp(-r * r * 40.) * 1.6 + exp(-r * 4.) * .3 * (1. - r)), 1.);${TAIL}}` }));
  halos.renderOrder = 2; scene.add(halos);

  // ---------- overcast sky ----------
  scene.fog ??= new THREE.Fog(0x171b24, 30, 340);
  scene.background = scene.fog.color; // one shared colour, tinted by district in update()
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { t: time, hz: { value: scene.fog.color }, uN: { value: noise }, uDay: { value: 0 }, uGold: { value: 0 }, uSun: { value: new THREE.Vector3(-.435, .829, .352) } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform float t; uniform vec3 hz; uniform sampler2D uN; uniform float uDay, uGold; uniform vec3 uSun;
      #define CLOUD(q) (texture2D(uN, q).b * .58 + texture2D(uN, (q) * 2.7 + .31).b * .27 + texture2D(uN, (q) * 7.1 + .63).b * .15)
      void main(){
        vec3 n = normalize(d); float e = max(n.y, 0.); vec2 p = n.xz / (e + .22);
        float a = texture2D(uN, p * .11 + t * .0011).b, b = texture2D(uN, p * .31 + vec2(t * .0024, .4)).b, k = smoothstep(.2, .85, a * .68 + b * .32);
        // night: city light on the cloud base
        vec3 c = mix(vec3(.034, .025, .018), vec3(.012, .014, .019), smoothstep(0., .7, e)) * (.35 + 1.1 * k);
        // day: blue gradient with white cloud tops
        vec3 day = mix(vec3(.50, .68, .90), vec3(.10, .27, .62), smoothstep(0., .75, e));
        vec2 cp = p * .13 + t * .0011, toSun = normalize(uSun.xz + 1e-3) * .035;
        float den = CLOUD(cp), lit = clamp(.5 + (den - CLOUD(cp + toSun)) * 3.2, 0., 1.), cov = smoothstep(.47, .66, den); // lit on the side of the sun, grey below
        vec3 cloud = mix(mix(vec3(.50, .56, .66), vec3(.98, .97, .95), lit), vec3(1., .66, .42) * (.45 + .75 * lit), uGold);
        day = mix(day, cloud, cov * .94);
        // dawn and dusk: warm horizon, cool violet above
        vec3 gold = mix(vec3(1.0, .52, .24), vec3(.26, .34, .62), smoothstep(0., .5, e));
        gold = mix(gold, cloud, cov * .7);
        c = mix(c, day, uDay);
        c = mix(c, gold, uGold * (1. - smoothstep(.02, .55, e)));
        // stars and northern lights where the night clouds are open
        float night = (1. - uDay) * (1. - uGold * .7) * smoothstep(.05, .3, e), open = 1. - smoothstep(.42, .62, a * .68 + b * .32);
        vec2 sp = n.xz / (e + .5) * 90., si = floor(sp), sf = fract(sp) - .5; float sh = fract(sin(dot(si, vec2(127.1, 311.7))) * 43758.5);
        c += vec3(.8, .88, 1.) * step(.965, sh) * (1. - smoothstep(.04, .16, length(sf))) * (.6 + .4 * sin(t * 3. + sh * 90.)) * night * open * .9;
        float wave = n.x * 1.6 + .35 * sin(n.z * 3. + t * .05) + (texture2D(uN, vec2(n.x * .35 + t * .002, n.z * .3)).b - .5) * 1.4;
        float band = exp(-pow((wave - .1) * 3.2, 2.)) + .6 * exp(-pow((wave + .75) * 4., 2.)), rays = .45 + .55 * texture2D(uN, vec2(n.x * 1.7 + n.z * .9, t * .004)).b * 1.6;
        c += mix(vec3(.05, .62, .34), vec3(.34, .14, .62), smoothstep(.25, .85, e + (rays - .8) * .3)) * band * rays * smoothstep(.08, .32, e) * (1. - smoothstep(.75, 1., e)) * night * (.35 + .65 * open) * .3;
        // the moon at night, the sun by day
        float s = max(dot(n, uSun), 0.);
        vec3 moon = vec3(.55, .62, .72) * (pow(s, 900.) * .5 + pow(s, 60.) * .09 + pow(s, 9.) * .018) * (1.25 - k);
        vec3 dash = vec3(1., .93, .8) * (pow(s, 1600.) * 3. + pow(s, 120.) * .35 + pow(s, 12.) * .07);
        c += mix(moon, dash, uDay);
        gl_FragColor = vec4(mix(hz, c, smoothstep(.0, .24 - .12 * uDay, e)), 1.);${TAIL}
      }` }));
  sky.renderOrder = -30; sky.frustumCulled = false; scene.add(sky);

  // ---------- snowfall and steam ----------
  const FLAKES = 2200, fp = [], fs = [];
  for (let k = 0; k < FLAKES; k++) { fp.push(r2() * 44, r2() * 24, r2() * 44); fs.push(r2()); }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  snowGeo.setAttribute('s', new THREE.Float32BufferAttribute(fs, 1));
  const snow = new THREE.Points(snowGeo, new THREE.ShaderMaterial({ // the GPU wraps flakes in a box around the camera, street lamps light them
    transparent: true, depthWrite: false, uniforms: { t: time, px, uBox: cut.uBox },
    vertexShader: `attribute float s; uniform float t, px; uniform vec4 uBox; varying vec4 c; ${STREET}
      void main(){
        vec3 b = vec3(44., 24., 44.), p = position;
        p.y -= t * (1.1 + s * 1.1); p.x += t * .55 + sin(t * .7 + s * 40.) * .5; p.z += cos(t * .55 + s * 70.) * .5;
        p = mod(p - cameraPosition + b * .5, b) + cameraPosition - b * .5;
        vec4 m = viewMatrix * vec4(p, 1.); float d = max(-m.z, .1), z = (.018 + .022 * s) * px * projectionMatrix[1][1] * .5 / d;
        c = vec4(vec3(.10, .115, .14) + min(street(p, vec3(0., 1., 0.)) * .35, vec3(1.4)), smoothstep(.6, 2.5, d) * (1. - smoothstep(16., 22., d)) * step(.02, p.y) * min(1., z / 1.4) * .85);
        c.a *= 1. - step(uBox.x, p.x) * step(uBox.y, p.z) * step(p.x, uBox.z) * step(p.z, uBox.w); // no snow in the open house
        gl_Position = projectionMatrix * m; gl_PointSize = clamp(z, 1.4, 14.);
      }`,
    fragmentShader: `varying vec4 c; void main(){ gl_FragColor = vec4(c.rgb, c.a * (1. - smoothstep(.15, .5, length(gl_PointCoord - .5))));${TAIL}}` }));
  snow.frustumCulled = false; snow.renderOrder = 5; scene.add(snow);

  const steamGeo = new THREE.BufferGeometry();
  steamGeo.setAttribute('position', new THREE.Float32BufferAttribute(steam.p, 3));
  steamGeo.setAttribute('s', new THREE.Float32BufferAttribute(steam.s, 1));
  const steamMesh = new THREE.Points(steamGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: time, px },
    vertexShader: `attribute float s; uniform float t, px; varying float o; varying vec3 c; ${STREET}
      void main(){
        float l = fract(t * .16 + s);
        vec3 p = position + vec3(sin(s * 50. + t * .8) * l * .6 + l * l * 1.8, l * 3.6, cos(s * 33. + t * .6) * l * .6);
        vec4 m = viewMatrix * vec4(p, 1.);
        o = smoothstep(0., .15, l) * (1. - l) * .13 * smoothstep(1., 6., -m.z) * (1. - smoothstep(50., 90., -m.z));
        c = vec3(.09, .095, .11) + min(street(p, vec3(0., 1., 0.)) * .5, vec3(.8));
        gl_Position = projectionMatrix * m;
        gl_PointSize = o > .002 ? min((.7 + l * 2.4) * px * projectionMatrix[1][1] * .5 / max(-m.z, 1.), 220.) : 0.;
      }`,
    fragmentShader: `varying float o; varying vec3 c; void main(){ gl_FragColor = vec4(c, o * (1. - smoothstep(.0, .5, length(gl_PointCoord - .5))));${TAIL}}` }));
  steamMesh.frustumCulled = false; steamMesh.renderOrder = 4; scene.add(steamMesh);

  // ---------- minimap ----------
  const tx = center(TOWER[0]), tz = center(TOWER[1]);
  const mapCanvas = canvas(512, 512), mg = mapCanvas.getContext('2d'), S = 512 / (2 * HALF);
  const mr = (x0, z0, x1, z1, c) => { mg.fillStyle = c; mg.fillRect((x0 + HALF) * S, (z0 + HALF) * S, (x1 - x0) * S, (z1 - z0) * S); };
  mr(-HALF, -HALF, HALF, HALF, '#16222c'); mr(-LIM, -LIM, LIM, LIM, '#c3c8cd');
  for (let i = B0; i <= B1; i++) for (let j = B0; j <= B1; j++) {
    const x = center(i), z = center(j);
    mr(x - PAD, z - PAD, x + PAD, z + PAD, is(PARK, i, j) ? '#46604f' : is(MARKET, i, j) ? '#75614c' : '#444b54');
  }
  for (const b of boxes) mr(b.x0, b.z0, b.x1, b.z1, '#262b32');
  for (const b of boxes) if (b.walls) for (const o of b.doors) { const [x, z] = spot(b, o.k, o.u, .6); mr(x - 1.2, z - 1.2, x + 1.2, z + 1.2, '#d79a55'); }
  mg.fillStyle = '#8fa9b8'; mg.beginPath(); mg.ellipse((center(PARK[0]) + HALF) * S, (center(PARK[1]) + HALF) * S, 16.5 * S, 13.5 * S, 0, 0, 7); mg.fill();
  mr(tx - 11, tz - 11, tx + 11, tz + 11, '#7d93a3');

  // ---------- broken walls ----------
  // The nearest house is "open": its doors and holes are cut out of the facade by the shaders and its room is shown behind them.
  // Holes in all other houses are dark shapes in front of the wall with the same broken rim.
  const HOLES = 40, PER_HOUSE = 8, REPAIR = 180, holes = []; // oldest first
  let open = null, inside = false, look = 0;
  let outdoors = lamps.length; // lamps after this index belong to the room the player is in
  const rim = new THREE.Mesh(new THREE.BufferGeometry(), std({ vertexColors: true, roughness: 1 }));
  const BRICKS = 14, rubble = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .62, .5), std({ roughness: .95 }), HOLES * BRICKS), stone = new THREE.Object3D(), tone = new THREE.Color();
  rubble.setColorAt(0, tone); rubble.count = 0;
  for (const o of [rim, rubble]) { o.frustumCulled = false; o.receiveShadow = true; scene.add(o); }

  function drawHoles() {
    const m = new Batch('plain'), n = 22; let count = 0;
    m.box(0, -9, 0, .01, .01, .01, DARK); // never empty
    for (const o of holes) {
      const h = o.b, a = o.k * HP, [nx, nz] = SIDE[o.k], rr = generator(o.seed), edge = [];
      for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, c = Math.cos(t); edge.push([o.hw * Math.sign(c) * Math.sqrt(Math.abs(c)), o.h * Math.sqrt(Math.max(0, Math.sin(t)))]); }
      if (h !== open) {
        const at = (u, y) => { const [x, z] = spot(h, o.k, o.u + u, -.27); m.vert(x, y, z, nx, 0, nz, C(0x050506), 0, 0); }, first = m.p.length / 3;
        at(0, .02); for (const [u, y] of edge) at(u, Math.max(.02, y));
        for (let i = 1; i <= n; i++) m.i.push(first, first + i, first + i + 1);
      }
      tone.set(h.rub);
      for (let i = 0; i < n; i++) { // broken bricks round the edge, through the whole wall
        const [u0, y0] = edge[i], [u1, y1] = edge[i + 1], w = Math.max(.16, Math.abs(u1 - u0) * 1.25) * (.8 + rr() * .5), t = Math.max(.14, Math.abs(y1 - y0) * 1.2), depth = .56 + rr() * .16;
        const [x, z] = spot(h, o.k, o.u + (u0 + u1) / 2, (rr() - .5) * .12), k = .18 + rr() * .4;
        m.box(x, Math.max(0, (y0 + y1) / 2 - t / 2), z, w, t, depth, { r: tone.r * k, g: tone.g * k, b: tone.b * k }, a);
      }
      for (let i = 0; i < BRICKS; i++) { // the same draws at every quality
        const u = (rr() - .5) * o.hw * 2.3, q = i % 5 ? -(.35 + rr() * rr() * 2.6) : .5 + rr() * 1.1, size = .14 + rr() * rr() * .42, r = rr(), turn = rr() * 6.283, k = .45 + rr() * .5;
        if (!G.quality && i & 1) continue;
        const [x, z] = spot(h, o.k, o.u + u, q);
        stone.position.set(x, size * .3, z); stone.rotation.set((r - .5) * .7, turn, (r * 7 % 1 - .5) * .7); stone.scale.setScalar(size); stone.updateMatrix();
        rubble.setMatrixAt(count, stone.matrix); rubble.setColorAt(count++, tone.set(h.rub).multiplyScalar(k));
      }
    }
    rim.geometry.dispose(); rim.geometry = m.geometry();
    rubble.count = count; rubble.instanceMatrix.needsUpdate = rubble.instanceColor.needsUpdate = true;
  }

  // Dust: the shader moves the puffs, an impact only writes their start.
  const DUST = 96, dustGeo = new THREE.BufferGeometry(), dustP = new Float32Array(DUST * 3), dustV = new Float32Array(DUST * 3), dustB = new Float32Array(DUST * 2).fill(-99);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustP, 3)); dustGeo.setAttribute('v', new THREE.BufferAttribute(dustV, 3)); dustGeo.setAttribute('b', new THREE.BufferAttribute(dustB, 2));
  const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: time, px },
    vertexShader: `attribute vec3 v; attribute vec2 b; uniform float t, px; varying float o; varying vec3 c; ${STREET}
      void main(){
        float l = (t - b.x) / (1.4 + b.y * 1.8);
        vec3 p = position + v * (1. - exp(-l * 3.)) + vec3(0., l * .5, 0.);
        vec4 m = viewMatrix * vec4(p, 1.);
        o = l < 0. || l > 1. ? 0. : (1. - l) * (1. - l) * .5 * smoothstep(.4, 2.5, -m.z);
        c = vec3(.10, .095, .085) + min(street(p, vec3(0., 1., 0.)) * .35, vec3(.6));
        gl_Position = projectionMatrix * m;
        gl_PointSize = o > .003 ? min((.5 + l * 2.4) * px * projectionMatrix[1][1] * .5 / max(-m.z, 1.), 220.) : 0.;
      }`,
    fragmentShader: `varying float o; varying vec3 c; void main(){ gl_FragColor = vec4(c, o * (1. - smoothstep(.0, .5, length(gl_PointCoord - .5))));${TAIL}}` }));
  dust.frustumCulled = false; dust.renderOrder = 4; scene.add(dust);
  let dustAt = 0;
  function puff(o) {
    const [nx, nz] = SIDE[o.k];
    for (let i = 0; i < 24; i++) {
      const j = dustAt++ % DUST, [x, z] = spot(o.b, o.k, o.u + (Math.random() - .5) * o.hw * 2, -.2), out = .5 + Math.random() * 2.6, side = (Math.random() - .5) * 2.4;
      dustP.set([x, Math.random() * o.h, z], j * 3); dustV.set([nx * out + nz * side, Math.random() * .9, nz * out - nx * side], j * 3); dustB.set([time.value, Math.random()], j * 2);
    }
    for (const k in dustGeo.attributes) dustGeo.attributes[k].needsUpdate = true;
  }

  // A fault in the rooms closes all houses again and the game goes on. The error still reaches the log of main.js.
  function fail(e) {
    if (rooms) try { rooms.show(null); rooms.shade(null, false); } catch { /* already broken */ }
    rooms = open = null; inside = false; lamps.length = outdoors;
    for (const b of boxes) if (b.walls) b.furn = [];
    cut.uBox.value.set(...NOWHERE); cut.uCn.value = 0;
    setTimeout(() => { throw e; });
  }
  // Loaded beside the game. When it is missing every house just stays shut.
  import('./interiors.js' + new URL(import.meta.url).search)
    .then(m => { rooms = m.createInteriors(G, { Batch, C, generator, SIDE, spot, WALL, CUT, cut }); }).catch(fail);

  function cutOut() { // openings of the open house for the shaders
    let n = 0;
    if (open) for (const L of [open.doors, open.holes]) for (const o of L) {
      if (n === 12) break;
      const [x, z] = spot(open, o.k, o.u, 0), [nx, nz] = SIDE[o.k];
      cut.uCa.value[n].set(x, z, o.hw, o.h); cut.uCb.value[n++].set(nx, nz, o.b ? 1 : 0, o.b ? o.seed % 97 : 0);
    }
    cut.uCn.value = n;
    if (open) cut.uBox.value.set(open.x0, open.z0, open.x1, open.z1); else cut.uBox.value.set(...NOWHERE);
  }
  let room = null;
  function setOpen(b) {
    if (b === open) return;
    open = b; room = rooms.show(b); cutOut();
    if (holes.length) drawHoles();
  }
  function changed(b) { // the holes of a house changed
    wallUp(b);
    if (rooms) { const r = rooms.renew(b); if (b === open) room = r; }
    if (b === open) cutOut();
    drawHoles();
  }
  function repair(o) {
    holes.splice(holes.indexOf(o), 1); o.b.holes.splice(o.b.holes.indexOf(o), 1);
    changed(o.b);
  }

  // Impact on a wall: x, z = point, nx, nz = outward normal of the wall, force = impact speed in m/s.
  // Breaks the facade from 9 m/s up and returns true when something new broke. quiet: came from the network, do not send it on.
  function damage(x, z, nx, nz, force, quiet = false) {
    const nl = Math.hypot(nx, nz);
    if (!(force >= 9) || !(nl > 1e-6) || !Number.isFinite(x + z + nl)) return false;
    let b = null, k = 0, u = 0, best = .2;
    for (let i = ci(x - 1), i1 = ci(x + 1); i <= i1; i++) for (let j = ci(z - 1), j1 = ci(z + 1); j <= j1; j++) for (const h of cells[i * CN + j]) {
      if (!h.walls) continue;
      for (let q = 0; q < 4; q++) {
        const [sx, sz] = SIDE[q], dx = x - h.x, dz = z - h.z, off = Math.abs(dx * sx + dz * sz - (q & 1 ? h.w : h.d) / 2), along = dx * sz - dz * sx;
        const score = Math.abs(nx * sx + nz * sz) / nl - off * .3; // from the street or from the room
        if (off < 1.2 && Math.abs(along) < (q & 1 ? h.d : h.w) / 2 + 1 && score > best) { best = score; b = h; k = q; u = along; }
      }
    }
    if (!b) return false;
    const now = G.time || 0, hw = Math.min(2, .75 + (Math.min(force, 40) - 9) * .06), tall = w => 2 + (w - .75) * .7;
    const place = (v, w) => { const lim = (k & 1 ? b.d : b.w) / 2 - w - .5; return Math.max(-lim, Math.min(lim, v)); }; // the corners of a house stay
    let o = b.holes.find(q => q.k === k && Math.abs(q.u - u) < q.hw + hw * .5);
    if (o) { // a second hit makes the hole wider
      const w = Math.min(2, o.hw + hw * .35);
      if (now - o.t < .4 || w - o.hw < .05) return false;
      o.u = place(o.u + (u - o.u) * .35, w); o.hw = w; o.h = tall(w); o.t = now;
      holes.push(holes.splice(holes.indexOf(o), 1)[0]);
    } else {
      if (b.holes.length >= PER_HOUSE) repair(holes.find(q => q.b === b));
      if (holes.length >= HOLES) repair(holes[0]);
      u = place(u, hw);
      o = { b, k, u, hw, h: tall(hw), t: now, seed: b.seed + k * 31 + Math.round(u * 2) };
      holes.push(o); b.holes.push(o);
    }
    try { changed(b); } catch (e) { fail(e); }
    puff(o); look = 0;
    const p = G.player?.pos;
    try { G.audio?.play?.('boom', .5, p ? Math.hypot(p.x - x, p.z - z) : 0); } catch { /* no sound */ }
    if (!quiet) G.sendDamage?.(x, z, nx, nz, force);
    return true;
  }

  // Every frame. Only a few cells round the player are searched, eight times a second.
  function live(dt) {
    if (holes.length && (G.time || 0) - holes[0].t > REPAIR) repair(holes[0]);
    const p = G.player?.pos;
    if (!rooms || !p || !G.running) return;
    if ((look -= dt) <= 0) {
      look = .12;
      let next = null, near = G.player.car ? 26 : 12;
      const far = b => Math.sqrt(dist2(b, p.x, p.z)) - (b === open ? .8 : 0); // the open house keeps a small lead, so two houses never flicker
      if (G.player.car) { for (const o of holes) { const d = far(o.b); if (d < near) { near = d; next = o.b; } } }
      else for (let i = ci(p.x - 12), i1 = ci(p.x + 12); i <= i1; i++) for (let j = ci(p.z - 12), j1 = ci(p.z + 12); j <= j1; j++) for (const b of cells[i * CN + j]) {
        if (!b.walls) continue;
        const d = far(b); if (d < near) { near = d; next = b; }
      }
      setOpen(next);
      const now = !!next && !G.player.car && houseAt(p.x, p.z) === next;
      if (now !== inside) {
        inside = now; lamps.length = outdoors; // main.js puts its street lights on the nearest entries of this list
        if (now) lamps.push(...room.lamps);
        G.audio?.play?.('door', .35);
      }
    }
    rooms.shade(p, inside && p.y < 1);
    const c = G.camera?.position;
    if (!inside || !c || !open || c.x < open.x0 - .5 || c.x > open.x1 + .5 || c.z < open.z0 - .5 || c.z > open.z1 + .5) return;
    c.y = Math.min(c.y, rooms.CEIL - .2); // the camera stays under the ceiling and out of the walls
    if (touch(open.walls, c.x, c.z, .16)) {
      const e = WALL + .17;
      c.x = Math.max(open.x0 + e, Math.min(open.x1 - e, c.x)); c.z = Math.max(open.z0 + e, Math.min(open.z1 - e, c.z));
    }
  }

  function update(dt) {
    time.value += dt; sigTime.value = clock();
    if (G.camera) sky.position.copy(G.camera.position);
    px.value = G.renderer?.domElement?.height || 700;
    const at = G.player?.pos;
    if (at) districtFog.lerp(C(LOOK[district(at.x, at.z)].fog), Math.min(1, dt * .7)); // main.js blends this with the time of day
    snowGeo.setDrawRange(0, [600, 1300, FLAKES][G.quality ?? 2]);
    try { live(dt); } catch (e) { fail(e); }
  }
  update(0);

  return { half: HALF, blocked, collide, lineBlocked, nodes, nearestNode, roadPoint, sidewalkPoint, district: zone, houses: plans, addLamp(l) { lamps.length = outdoors; lamps.push(l); outdoors++; }, mapCanvas, lamps, signal, damage, solid: solidBox, indoors: (x, z) => !!houseAt(x, z), shelter: cut.uBox, firMat: MAT.cut, firCell: cell(2), sky, uLamp, fog: districtFog, update };
}
