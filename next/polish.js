// SLOP CITY scenery without a job: the other side of the bay, mountains, lighthouse, ships, gulls and the glare of the sun.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export function createPolish(G) {
  const X = G.scene, U = G.world.sky.material.uniforms, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
  let seed = 77;
  const r = (a = 0, b = 1) => a + (seed = seed * 16807 % 2147483647) / 2147483647 * (b - a);

  // ---------- city and mountains on the horizon ----------
  // kind: 0 mountain, 1 house. Haze takes most of the colour, so they look far away. Nothing here is lit or in the fog.
  const pos = [], uv = [], kind = [], idx = [];
  const quad = (a, b, c, d, w, h, k) => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); uv.push(0, 0, w, 0, w, h, 0, h); kind.push(k, k, k, k); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const ridge = (R, base, amp, f) => {
    const n = 200, H = i => { const a = (i % n) / n * 6.2832; return base + amp * (0.5 + 0.28 * Math.sin(a * f) + 0.2 * Math.sin(a * f * 2.7 + 1) + 0.13 * Math.sin(a * f * 6.1 + 2) + 0.07 * Math.sin(a * f * 15 + 4)); };
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; quad([Math.sin(a) * R, -2, Math.cos(a) * R], [Math.sin(b) * R, -2, Math.cos(b) * R], [Math.sin(b) * R, H(i + 1), Math.cos(b) * R], [Math.sin(a) * R, H(i), Math.cos(a) * R], R / 1000, 1, 0); }
  };
  ridge(1150, 20, 190, 5); ridge(880, 4, 105, 7);
  for (let i = 0; i < 230; i++) {
    const a = r(0, 6.2832), R = r(470, 640), core = Math.max(0, Math.cos(a * 2 - 1)) ** 3, w = r(12, 30), h = r(9, 30) + core * r(20, 105), sa = Math.sin(a), ca = Math.cos(a), x = sa * R, z = ca * R;
    quad([x + ca * w / 2, -2, z - sa * w / 2], [x - ca * w / 2, -2, z + sa * w / 2], [x - ca * w / 2, h, z + sa * w / 2], [x + ca * w / 2, h, z - sa * w / 2], w, h, 1 + r(0, 0.9));
  }
  const geo = new THREE.BufferGeometry(); geo.setIndex(idx);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  const far = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { hz: U.hz, uDay: U.uDay, uGold: U.uGold, uN: U.uN, t: U.t },
    vertexShader: 'attribute float kind; varying vec2 q; varying vec3 w; flat varying float k; void main(){ q = uv; k = kind; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 q; varying vec3 w; flat varying float k; uniform vec3 hz; uniform float uDay, uGold, t; uniform sampler2D uN;
      float h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
      void main(){
        vec3 c; float a = atan(w.x, w.z);
        if (k < .5) { // rock and snow
          float n = texture2D(uN, vec2(a * 2.2, w.y * .004)).b, m = texture2D(uN, vec2(a * 9., w.y * .016)).b, snow = smoothstep(.4, .62, n * .5 + m * .35 + w.y * .0016);
          c = mix(vec3(.20, .24, .32), vec3(.86, .90, .97), snow) * (.75 + .4 * m); c = mix(c, vec3(1., .62, .44) * (.35 + .65 * snow), uGold * .55);
          c = mix(vec3(.012, .015, .024) * (1. + snow), c, max(uDay, uGold * .35));
          c = mix(c, hz, mix(.5, .62, uDay) * (1. - smoothstep(0., 190., w.y) * .55));
        } else { // houses with windows
          vec2 g = q / vec2(2.1, 3.1), id = floor(g), f = fract(g); float s = fract(k) * 97., pane = step(.22, f.x) * step(f.x, .78) * step(.25, f.y) * step(f.y, .72), on = step(.56, h2(id + s));
          c = mix(vec3(.30, .33, .39), vec3(.52, .49, .46), fract(k * 7.3)) * (1. - pane * .3); c = mix(c, vec3(.95, .55, .36), uGold * .35);
          c = mix(vec3(.010, .012, .017), c, max(uDay, uGold * .3));
          c = mix(c, hz, mix(.35, .6, uDay));
          c += mix(vec3(1., .66, .34), vec3(.75, .88, 1.), step(.8, h2(id.yx + s))) * pane * on * (1. - uDay) * .75;
        }
        gl_FragColor = vec4(c, 1.);${TAIL}
      }` }));
  far.frustumCulled = false; far.renderOrder = -29; X.add(far);

  // ---------- lighthouse and two ships ----------
  const paint = (g, hex, k = 1) => { const c = new THREE.Color(hex).multiplyScalar(k), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); return g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
  const tube = (a, b, h, x, y, z, hex, n = 14) => paint(new THREE.CylinderGeometry(a, b, h, n).translate(x, y + h / 2, z), hex), box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), lit = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const LX = 178, LZ = 150, tower = [paint(new THREE.IcosahedronGeometry(11, 1).scale(1.3, 0.35, 1).toNonIndexed().translate(LX, -1.4, LZ), 0x50545a)];
  tower[0].setIndex(Array.from({ length: tower[0].attributes.position.count }, (_, i) => i)); tower[0].computeVertexNormals();
  for (let i = 0; i < 5; i++) tower.push(tube(2.5 - i * 0.24, 2.74 - i * 0.24, 4, LX, 2 + i * 4, LZ, i & 1 ? 0xb8302c : 0xe8e6e0));
  tower.push(tube(2.3, 2.3, 0.4, LX, 22, LZ, 0x26282e), tube(1.7, 1.7, 0.4, LX, 24.8, LZ, 0x26282e), paint(new THREE.ConeGeometry(1.8, 1.6, 14).translate(LX, 26, LZ), 0xb8302c), box(5, 3.4, 4, LX - 5.5, 1.8, LZ + 1, 0xe8e6e0), box(5.6, 0.5, 4.6, LX - 5.5, 5.2, LZ + 1, 0xc8d0da));
  X.add(new THREE.Mesh(mergeGeometries(tower), cloth));
  const lamp = new THREE.Mesh(paint(new THREE.CylinderGeometry(1.2, 1.2, 2.3, 10).translate(LX, 23.6, LZ), 0xfff0c8, 3), lit); X.add(lamp);
  const beamGeo = new THREE.CylinderGeometry(0.7, 11, 150, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 75);
  { const p = beamGeo.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a.fill(p.getZ(i) > 75 ? 0 : 0.15, i * 3, i * 3 + 3); beamGeo.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffe9c0, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.set(LX, 23.6, LZ); X.add(beam);
  const ships = [[0x7a2a24, 260, 0.004, 1], [0x24405e, 330, -0.003, 3.4]].map(([hull, R, v, a0]) => {
    const p = [box(9, 5, 62, 0, -1.6, 0, hull), box(9.1, 0.6, 62.1, 0, 3.4, 0, 0xd8d6d0), box(8, 10, 8, 0, 3.4, -25, 0xe8e6e0), box(10, 1.4, 5, 0, 12.4, -23.6, 0x30343c), tube(1.1, 1.3, 5, 0, 13, -27, 0xc87a2a)], l = [];
    for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) p.push(box(7.6, 2.5 * (1 + (r() * 3 | 0)), 5.6, 0, 4, -17 + i * 6, [0x9a3a2a, 0x2a5a8a, 0xb0802a, 0x3a7a5a, 0x7a7e84][r() * 5 | 0]));
    for (let i = 0; i < 5; i++) l.push(paint(new THREE.BoxGeometry(1, 0.8, 0.1).translate(-3 + i * 1.5, 13.1, -21.05), 0xffd9a0, 2.5));
    l.push(paint(new THREE.SphereGeometry(0.4, 8, 6).translate(0, 17, 29), 0xffffff, 4));
    const s = new THREE.Group(); s.add(new THREE.Mesh(mergeGeometries(p), cloth), new THREE.Mesh(mergeGeometries(l), lit)); X.add(s);
    return { s, R, v, a0 };
  });

  // ---------- gulls: two wings, the height of the tips is the beat ----------
  const N = 26, wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.26, 0, 0, -0.2, 0.34, 0.5, 0.02, 0.34, 0.5, 0.02, 0, 0, -0.2, 0.8, 0.7, -0.22, 0, 0, 0.26, -0.34, 0.5, 0.02, 0, 0, -0.2, -0.34, 0.5, 0.02, -0.8, 0.7, -0.22, 0, 0, -0.2, 0, 0.04, 0.42, 0.06, 0, -0.1, -0.06, 0, -0.1, 0, 0, -0.1, 0.1, 0, -0.42, -0.1, 0, -0.42], 3));
  const gulls = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: 0xf0f2f4, side: THREE.DoubleSide }), N), flock = Array.from({ length: N }, (_, i) => ({ g: i % 3, a: r(-0.35, 0.35), d: r(-5, 5), y: r(-3, 3), p: r(0, 6), f: r(7, 10) }));
  gulls.frustumCulled = false; X.add(gulls);

  // ---------- glare round the sun; houses hide it ----------
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64); grad.addColorStop(0, '#fff'); grad.addColorStop(0.08, '#ffeccc'); grad.addColorStop(0.25, '#7a5a38'); grad.addColorStop(0.55, '#22170c'); grad.addColorStop(1, '#000'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  sun.renderOrder = 5; X.add(sun);

  function update() {
    const t = Date.now() / 1000 % 86400, day = G.dayK || 0, gold = U.uGold.value;
    lit.color.setScalar(1 - 0.6 * day);
    beam.rotation.y = t * 0.5 % 6.2832; beam.material.opacity = 1 - Math.min(1, day * 1.4); beam.visible = day < 0.7;
    for (const { s, R, v, a0 } of ships) { const a = a0 + t * v; s.position.set(Math.sin(a) * R, Math.sin(t * 0.7 + a0) * 0.25, Math.cos(a) * R); s.rotation.y = a + (v > 0 ? 1 : -1) * Math.PI / 2; }
    gulls.visible = day > 0.15;
    if (gulls.visible) {
      for (let i = 0; i < N; i++) {
        const b = flock[i], w = [0.11, -0.09, 0.07][b.g], a = t * w + b.g * 2.1 + b.a, R = [38, 62, 96][b.g] + b.d + Math.sin(t * 0.3 + b.p) * 3, beat = Math.sin(t * b.f + b.p) * (Math.sin(t * 0.35 + b.p) > -0.2 ? 1 : 0.12) + 0.25; // some of the time they glide
        Q.setFromEuler(E.set(0, a + (w > 0 ? 1 : -1) * Math.PI / 2, w > 0 ? -0.25 : 0.25, 'YXZ'));
        gulls.setMatrixAt(i, M.compose(V.set(Math.sin(a) * R, [27, 19, 33][b.g] + b.y + Math.sin(t * 0.5 + b.p) * 1.5, Math.cos(a) * R + [0, 40, 60][b.g]), Q, S.set(1, beat, 1)));
      }
      gulls.instanceMatrix.needsUpdate = true;
    }
    const s = U.uSun.value; sun.position.copy(G.camera.position).addScaledVector(s, 260);
    sun.visible = day > 0.02; sun.scale.setScalar(150 + 90 * gold); sun.material.opacity = Math.min(1, day * 1.5) * 0.85;
    sun.material.color.setRGB(1, 0.94 - 0.3 * gold, 0.82 - 0.5 * gold);
  }
  update();
  return { update };
}
