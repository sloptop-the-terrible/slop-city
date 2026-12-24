// SLOP CITY weather: one shared forecast for every player, falling rain and thick snow, fog mood.
import * as THREE from 'three';

const PERIOD = 240000, BLEND = 20000; // ms
// grip, wet (0-1, rain drawn), snow (0-1, extra flakes drawn), wind in m/s along +x, fog reach, fog colour r g b
const TABLE = [
  ['clear', [1, 0, 0, 1, 1, 1, 1, 1], 'Weather: clear. The sky has no open tickets.'],
  ['light snow', [0.85, 0, 0.4, 1.5, 0.9, 1.06, 1.07, 1.09], 'Light snow. Grip is at 85 percent. Your driving is still in beta.'],
  ['heavy snow', [0.6, 0, 1, 5, 0.6, 1.3, 1.33, 1.38], 'Heavy snow. Top speed was lowered by nature, not by the moderators.'],
  ['rain', [0.75, 1, 0, 2.5, 0.8, 0.85, 0.9, 1], 'Rain. The city was never tested with water.'],
  ['freezing rain', [0.45, 0.7, 0, 3.5, 0.7, 0.95, 1.06, 1.18], 'Freezing rain. Your brakes now return a promise.'],
];
// One entry per period, repeated for ever. Neighbours always differ, also from the last entry to the first.
const ORDER = [0, 1, 2, 1, 3, 0, 3, 4, 1, 0, 1, 2, 0, 3, 4, 2, 1];
const DROPS = [350, 800, 1500], FLAKES = [250, 600, 1100]; // by G.quality

const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
// Soft glow of the street lamps, which repeat with the 72 m block plan of world.js.
const HEAD = `
attribute vec4 a; uniform vec3 uMove, uStreak; uniform float uT, uPx; uniform vec4 uBox; varying vec4 vC; varying vec3 vQ;
float lampNear(vec2 l, vec2 c, float y){ vec3 v = vec3(l.x - c.x, 5.6 - y, l.y - c.y); return 1. / (1. + dot(v, v)); }
vec3 lamps(vec3 p){
  vec2 c = abs(mod(p.xz + 252., 72.) - 36.);
  float e = lampNear(vec2(30.1, 14.), c, p.y) + lampNear(vec2(14., 30.1), c, p.y) + lampNear(vec2(41.9, 14.), c, p.y) + lampNear(vec2(14., 41.9), c, p.y);
  return min(e * 3., 1.2) * vec3(1., .62, .34);
}
`;
// Drops are thin quads along their path, seen from the camera. Three of ten draw a splash ring on the street instead.
const RAIN_VERT = HEAD + `
void main(){
  vec3 b = vec3(26., 14., 26.), p, o = cameraPosition - b * .5; vec4 m;
  vQ = vec3(position.xy * 2., 0.);
  if (a.w < .3) {
    float n = uT * (2. + a.w * 3.) + a.w * 37., life = fract(n); n = floor(n);
    p = vec3(mod(fract(a.x + n * .618) * b.x - o.x, b.x) + o.x, .09, mod(fract(a.z + n * .383) * b.z - o.z, b.z) + o.z);
    vQ.z = 1.; vC = vec4(vec3(.16, .18, .21) + lamps(p) * .8, .55 * (1. - life));
    p.xz += position.xy * (.07 + .32 * life);
    m = viewMatrix * vec4(p, 1.);
  } else {
    p = a.xyz * b; p.x += uMove.x; p.y -= uMove.y * (.85 + .3 * a.w);
    p = mod(p - o, b) + o;
    m = viewMatrix * vec4(p, 1.);
    vec3 d = mat3(viewMatrix) * uStreak, s = cross(d, m.xyz);
    float w = max(.012, 2.6 * max(-m.z, 0.) / (projectionMatrix[1][1] * uPx));
    vC = vec4(vec3(.15, .17, .20) + lamps(p), .5 * min(1., .02 / w) * step(.05, p.y));
    m.xyz += d * position.y + s / (length(s) + 1e-4) * position.x * w;
  }
  vC.a *= smoothstep(.6, 2.5, -m.z) * (1. - smoothstep(10., 13., -m.z));
  vC.a *= 1. - step(uBox.x, p.x) * step(uBox.y, p.z) * step(p.x, uBox.z) * step(p.z, uBox.w); // dry inside the open house
  gl_Position = projectionMatrix * m;
}`;
const RAIN_FRAG = `varying vec4 vC; varying vec3 vQ;
void main(){
  float r = length(vQ.xy), k = vQ.z > .5 ? smoothstep(.5, .8, r) * (1. - smoothstep(.8, 1., r)) : (1. - vQ.x * vQ.x) * (1. - abs(vQ.y));
  gl_FragColor = vec4(vC.rgb, vC.a * k);${TAIL}}`;
const SNOW_VERT = HEAD + `
void main(){
  vec3 b = vec3(24., 14., 24.), p = a.xyz * b, o = cameraPosition - b * .5;
  vQ = vec3(position.xy * 2., 0.);
  p.x += uMove.x * (.8 + .4 * a.w) + sin(uT * .9 + a.w * 40.) * .4; p.y -= uMove.y * (.7 + .6 * a.w); p.z += cos(uT * .7 + a.w * 70.) * .4;
  p = mod(p - o, b) + o;
  vec4 m = viewMatrix * vec4(p, 1.);
  float d = max(-m.z, .1), size = .016 + .03 * a.w;
  vC = vec4(vec3(.13, .145, .17) + lamps(p), .85 * smoothstep(.6, 2.2, d) * (1. - smoothstep(9., 12., d)) * step(.05, p.y) * min(1., size * projectionMatrix[1][1] * uPx * .5 / d));
  m.xy += vQ.xy * size;
  vC.a *= 1. - step(uBox.x, p.x) * step(uBox.y, p.z) * step(p.x, uBox.z) * step(p.z, uBox.w); // dry inside the open house
  gl_Position = projectionMatrix * m;
}`;
const SNOW_FRAG = `varying vec4 vC; varying vec3 vQ;
void main(){ gl_FragColor = vec4(vC.rgb, vC.a * (1. - smoothstep(.3, 1., length(vQ.xy))));${TAIL}}`;

export function createWeather(G) {
  const scene = G.scene, now = TABLE[0][1].slice();
  const uT = { value: 0 }, uPx = { value: 700 };

  const quad = new THREE.PlaneGeometry(1, 1), seeds = new Float32Array(DROPS[2] * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const seedAttr = new THREE.InstancedBufferAttribute(seeds, 4);
  function layer(vertexShader, fragmentShader) {
    const g = new THREE.InstancedBufferGeometry(), uMove = { value: new THREE.Vector3() }, uStreak = { value: new THREE.Vector3(0, -0.5, 0) };
    g.setIndex(quad.index); g.setAttribute('position', quad.attributes.position); g.setAttribute('a', seedAttr); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT, uPx, uMove, uStreak, uBox: G.world?.shelter || { value: new THREE.Vector4(9e4, 9e4, -9e4, -9e4) } }, vertexShader, fragmentShader }));
    mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; scene.add(mesh);
    return { mesh, move: uMove.value, streak: uStreak.value };
  }
  const rain = layer(RAIN_VERT, RAIN_FRAG), flakes = layer(SNOW_VERT, SNOW_FRAG);
  function fall(l, count, wind, speed, dt) {
    l.mesh.geometry.instanceCount = count | 0; l.mesh.visible = count >= 1;
    l.move.x = (l.move.x + wind * dt) % 20000; l.move.y = (l.move.y + speed * dt) % 20000; // wrapped to keep float precision in the shader
  }

  // The fog is tinted only while the scene is drawn. world.js always finds its own values untouched.
  const clean = new THREE.Color(); let near = 0, far = 0, tinted = false;
  function untint() {
    if (!tinted) return;
    tinted = false; scene.fog.color.copy(clean); scene.fog.near = near; scene.fog.far = far;
  }
  scene.onBeforeRender = () => {
    untint(); const fog = scene.fog; if (!fog) return;
    clean.copy(fog.color); near = fog.near; far = fog.far; tinted = true;
    fog.color.r *= now[5]; fog.color.g *= now[6]; fog.color.b *= now[7]; fog.near *= now[4]; fog.far *= now[4];
  };
  scene.onAfterRender = untint;

  let told = '';
  const W = { kind: 'clear', wet: 0, snow: 0, grip: 1, wind: 1, update };
  function update(dt) {
    const clock = Date.now(), slot = Math.floor(clock / PERIOD), n = ORDER.length;
    const B = TABLE[ORDER[slot % n]], from = TABLE[ORDER[(slot + n - 1) % n]][1], to = B[1];
    let k = Math.min(1, clock % PERIOD / BLEND); k *= k * (3 - 2 * k);
    for (let i = 0; i < now.length; i++) now[i] = from[i] + (to[i] - from[i]) * k;
    W.kind = B[0]; W.grip = now[0]; W.wet = now[1]; W.snow = now[2]; W.wind = now[3];
    if (G.running && told !== W.kind) { told = W.kind; G.toast?.(B[2]); }

    const q = G.quality ?? 1, v = G.player.vel;
    uT.value = G.time; uPx.value = G.renderer?.domElement?.height || 700;
    fall(rain, DROPS[q] * W.wet, W.wind, 18, dt);
    fall(flakes, FLAKES[q] * W.snow, W.wind, 1.6 + W.snow * 1.4, dt);
    rain.streak.set(W.wind - v.x, -18, -v.z).multiplyScalar(0.03); // 1/30 s of the path as seen by the moving player
  }
  update(0);
  return W;
}
