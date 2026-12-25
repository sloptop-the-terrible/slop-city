// SLOP CITY cockpit: the driver's seat in first person view. Hood, seats and arms belong to the car itself;
// this file adds what is only visible from inside: dashboard, pillars, roof, doors, a steering wheel and working mirrors.
import * as THREE from 'three';
import { mergeGeometries } from './BufferGeometryUtils.js';

// value k of a table with rows [z, a, b, ...] sorted by z
const lin = (T, z, k) => {
  let i = 0; while (i < T.length - 2 && T[i + 1][0] < z) i++;
  const A = T[i], B = T[i + 1], u = Math.max(0, Math.min(1, (z - A[0]) / (B[0] - A[0])));
  return A[k] + (B[k] - A[k]) * u;
};
const paint = (g, hex) => {
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
const box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const UP = new THREE.Vector3(0, 1, 0);

export function createCockpit(G) {
  const rig = new THREE.Group(), cars = new Map(), eye = new THREE.Vector3();
  rig.rotation.order = 'YXZ'; rig.visible = false; G.scene.add(rig);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const dial = new THREE.MeshBasicMaterial({ color: 0xc8ccd0 }), red = new THREE.MeshBasicMaterial({ color: 0xff4a1c });
  // One wide camera looks out of the back. Each mirror shows its part of that picture, left and right swapped.
  const rt = new THREE.WebGLRenderTarget(512, 160, { type: THREE.HalfFloatType });
  const rear = new THREE.PerspectiveCamera(30, 3.2, 0.3, 160), glass = new THREE.MeshBasicMaterial({ map: rt.texture, fog: false });
  const pane = (w, h, u0, u1, x, y, z) => {
    const g = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(x, y, z), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + (u1 - u0) * uv.getX(i));
    return g;
  };

  function make(s) {
    const [x, y, z] = s.seat, R = s.roof, [zT, yT] = R[R.length - 2], [zB, yB] = R[R.length - 1]; // top and foot of the windscreen
    const wB = s.wB, wT = wB - s.tum * (yT - yB), roof = Math.max(...R.map(r => r[1])), belt = lin(s.st, z, 3);
    const top = Math.max(yB - 0.01, y + 0.3), zD = Math.min(zB - 0.03, zB + (top - yB) * (zB - zT) / (yB - yT)), z0 = Math.min(z + 0.44, zD - 0.15), back = z - 0.75;
    const parts = [
      box(wB * 1.94, 0.16, zD - z0, 0, top - 0.08, (z0 + zD) / 2, 0x17181b), box(wB * 1.94, top + 0.2 - y, 0.1, 0, (top + y - 0.5) / 2, z0 + 0.15, 0x0e0f11), // dashboard, knee panel
      box(0.32, 0.075, 0.12, x, top + 0.02, z0 + 0.1, 0x0c0d0f), box(0.22, 0.12, 0.02, 0, top - 0.08, z0 - 0.006, 0x26282c), // hood of the dial, radio
      box(wT * 2, roof + 0.05 - yT, 0.08, 0, (roof + yT - 0.03) / 2, zT - 0.02, 0x2a2927), box(wT * 2, 0.04, 1.5, 0, roof + 0.01, zT - 0.75, 0x4a4843), // edge above the screen, roof
      box(wB * 2, 0.04, zB - back, 0, y - 0.36, (zB + back) / 2, 0x101113), // floor
    ];
    for (const e of [-1, 1]) {
      const foot = new THREE.Vector3(e * wB * 0.97, yB - 0.03, zB), dir = new THREE.Vector3(e * wT * 0.97, yT + 0.02, zT).sub(foot), len = dir.length();
      parts.push(
        paint(new THREE.BoxGeometry(0.06, len, 0.07).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())).translate(foot.x + dir.x / 2, foot.y + dir.y / 2, foot.z + dir.z / 2), 0x232326),
        box(0.05, belt - y + 0.35, zB - back, e * wB, (belt + y - 0.35) / 2, (zB + back) / 2, 0x1d1e21), box(0.05, 0.1, 1.5, e * wT, roof - 0.04, zT - 0.75, 0x2a2927), // door, rail
        box(0.05, roof - belt, 0.11, e * (wB + wT) / 2, (roof + belt) / 2, z - 0.4, 0x232326),
      );
    }
    const mx = x - 0.16, mz = z + 0.36, my = Math.min(y + 0.8, (mz > zT ? yT + (yB - yT) * (mz - zT) / (zB - zT) : roof) - 0.05);
    parts.push(box(0.23, 0.076, 0.02, mx, my, mz, 0x0c0d0f));
    const panes = [pane(0.21, 0.064, 1, 0, mx, my, mz - 0.012)];
    if (s.mir) { const [sx, sy, sz, k] = s.mir; panes.push(pane(0.15 * k, 0.1 * k, 1, 0.53, sx, sy, sz - 0.064), pane(0.15 * k, 0.1 * k, 0.47, 0, -sx, sy, sz - 0.064)); }
    const shell = new THREE.Mesh(mergeGeometries(parts), mat); shell.receiveShadow = true;

    const ring = [paint(new THREE.TorusGeometry(0.18, 0.016, 8, 28), 0x0b0b0c), box(0.34, 0.03, 0.018, 0, 0, 0, 0x141518), box(0.03, 0.17, 0.018, 0, -0.09, 0, 0x141518), paint(new THREE.SphereGeometry(1, 12, 8).scale(0.055, 0.05, 0.022), 0x1a1b1e)];
    for (const e of [-1, 1]) ring.push(paint(new THREE.SphereGeometry(1, 10, 8).scale(0.032, 0.046, 0.036).translate(e * 0.178, 0.02, -0.008), 0x8a6450)); // hands
    const wheel = new THREE.Mesh(mergeGeometries(ring), mat); wheel.position.set(x, y + 0.3, z + 0.34); wheel.rotation.x = 0.42;
    const ticks = []; // 0 to 180 km/h, clockwise for the driver
    for (let i = 0; i <= 9; i++) { const a = -2.2 + i * 4.4 / 9; ticks.push(new THREE.PlaneGeometry(0.003, 0.009).rotateY(Math.PI).translate(0, 0.031, 0).rotateZ(a)); }
    const face = new THREE.Mesh(mergeGeometries(ticks), dial), needle = new THREE.Mesh(new THREE.PlaneGeometry(0.003, 0.03).rotateY(Math.PI).translate(0, 0.013, -0.001), red);
    face.position.set(x, top + 0.02, z0 + 0.038); needle.position.copy(face.position);
    return { parts: [shell, new THREE.Mesh(mergeGeometries(panes), glass), wheel, face, needle], wheel, needle, eye: new THREE.Vector3(x, y + 0.65, z - 0.06), rear: new THREE.Vector3(0, belt + 0.3, -s.hl - 0.15) };
  }

  let kind = '', c = null, n = 0, ready = 0; // ready: 0 not asked, 1 shaders on the way, 2 go
  return {
    seat(v, out) { // puts the eyes of the player behind the wheel; false when this car has no seat
      if (!v.spec?.seat) return false;
      if (kind !== v.kind) {
        kind = v.kind; c = cars.get(kind);
        if (!c) cars.set(kind, c = make(v.spec));
        rig.clear(); rig.add(...c.parts);
      }
      rig.visible = true;
      rig.position.set(v.pos.x, v.dead ? -0.08 : v.by, v.pos.z); rig.rotation.set(v.pitch, v.h, v.roll); rig.updateMatrixWorld();
      c.wheel.rotation.z = v.steer * 1.9;
      c.needle.rotation.z = -2.2 + Math.min(1, Math.abs(v.speed) * 3.6 / 180) * 4.4;
      out.copy(eye.copy(c.eye).applyMatrix4(rig.matrixWorld));
      rear.position.copy(c.rear).applyMatrix4(rig.matrixWorld); rear.quaternion.copy(rig.quaternion); // a camera looks along its own -z, so this one looks back
      return true;
    },
    leave() { rig.visible = false; },
    mirrors(renderer) { // the street behind, drawn again: every second frame, every fourth on weak phones
      if (!rig.visible) return;
      if (!ready) { // the shaders for this picture are built in the background, the game does not stop for them
        ready = 1; renderer.setRenderTarget(rt);
        try { renderer.compileAsync(G.scene, rear).then(() => { ready = 2; }, () => { ready = 2; }); } catch { ready = 2; }
        renderer.setRenderTarget(null);
      }
      if (ready < 2 || ++n % (G.quality ? 2 : 4)) return;
      const map = renderer.shadowMap, auto = map.autoUpdate, due = map.needsUpdate;
      rig.visible = map.autoUpdate = map.needsUpdate = false;
      try { renderer.setRenderTarget(rt); renderer.render(G.scene, rear); }
      finally { renderer.setRenderTarget(null); rig.visible = true; map.autoUpdate = auto; map.needsUpdate = due; }
    },
  };
}
