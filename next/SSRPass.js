// Screen-space reflections on upward-facing surfaces (wet roads, roofs, car paint) for the quality-2 chain.
// View-space ray march against the resolved scene depth, additive merge into the linear colour.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from './Pass.js';

const FRAG = /* glsl */`
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform mat4 proj, projInv, camWorld;
uniform vec2 res;
uniform float strength, time;
varying vec2 vUv;

vec3 viewAt(vec2 uv, float d) {
  vec4 p = projInv * vec4(uv * 2. - 1., d * 2. - 1., 1.);
  return p.xyz / p.w;
}
float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }

void main() {
  vec4 col = texture2D(tDiffuse, vUv);
  float d = depthAt(vUv);
  if (strength <= .001 || d >= .9999) { gl_FragColor = col; return; }

  vec3 p = viewAt(vUv, d);
  float dist0 = -p.z;
  if (dist0 > 110.) { gl_FragColor = col; return; }

  vec2 px = 1.5 / res;
  float dl = depthAt(vUv - vec2(px.x, 0.)), dr = depthAt(vUv + vec2(px.x, 0.));
  float dd = depthAt(vUv - vec2(0., px.y)), du = depthAt(vUv + vec2(0., px.y));
  if (dl >= .9999 || dr >= .9999 || dd >= .9999 || du >= .9999) { gl_FragColor = col; return; }
  vec3 n = cross(viewAt(vUv + vec2(px.x, 0.), dr) - viewAt(vUv - vec2(px.x, 0.), dl),
                 viewAt(vUv + vec2(0., px.y), du) - viewAt(vUv - vec2(0., px.y), dd));
  float nl = length(n);
  if (nl < 1e-9) { gl_FragColor = col; return; }
  n /= nl;
  if (n.z < 0.) n = -n;

  // only surfaces whose world normal points mostly up take reflections (roads, roofs, hoods)
  vec3 wn = normalize((camWorld * vec4(n, 0.)).xyz);
  float up = smoothstep(.6, .9, wn.y);
  if (up <= 0.) { gl_FragColor = col; return; }

  vec3 V = normalize(p);
  vec3 R = reflect(V, n);
  if (R.z > .02) { gl_FragColor = col; return; } // reflected back toward the eye: nothing on screen to sample

  vec3 rp = p + n * .05;
  float t = .3, hit = 0., hitT = 0.;
  vec2 huv = vec2(0.);
  for (int i = 0; i < 22; i++) {
    vec3 q = rp + R * t;
    vec4 cp = proj * vec4(q, 1.);
    if (cp.w <= 0.) break;
    vec2 suv = cp.xy / cp.w * .5 + .5;
    if (any(lessThan(suv, vec2(0.))) || any(greaterThan(suv, vec2(1.)))) break;
    float sd = depthAt(suv);
    if (sd < .9999) {
      float dz = viewAt(suv, sd).z - q.z; // > 0: geometry sits in front of the ray point
      float thick = .22 + .04 * t;
      if (dz > 0. && dz < thick) { hit = 1.; huv = suv; hitT = t; break; }
    }
    t *= 1.13;
    if (t > 90.) break;
  }

  if (hit > .5) {
    vec3 hc = texture2D(tDiffuse, huv).rgb;
    float edge = smoothstep(0., .09, huv.x) * smoothstep(1., .91, huv.x) * smoothstep(0., .09, huv.y) * smoothstep(1., .91, huv.y);
    float fade = (1. - smoothstep(25., 85., hitT)) * (1. - smoothstep(45., 110., dist0));
    float fres = pow(1. - clamp(dot(-V, n), 0., 1.), 4.);
    float w = strength * up * edge * fade * (.2 + .8 * fres);
    col.rgb += hc * w;
  }
  gl_FragColor = col;
}
`;

const VERT = /* glsl */`
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

export class SSRPass extends Pass {
  constructor(camera, fx) {
    super();
    this.camera = camera;
    this.fx = fx || {};
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      proj: { value: new THREE.Matrix4() },
      projInv: { value: new THREE.Matrix4() },
      camWorld: { value: new THREE.Matrix4() },
      res: { value: new THREE.Vector2(1, 1) },
      strength: { value: 0.5 },
      time: { value: 0 },
    };
    this.material = new THREE.RawShaderMaterial({
      name: 'SSRPass',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    const cam = this.camera, u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.fx.depth || null;
    if (!u.tDepth.value) { this.copy(renderer, writeBuffer, readBuffer); return; }
    u.proj.value.copy(cam.projectionMatrix);
    u.projInv.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld);
    u.res.value.set(readBuffer.width, readBuffer.height);
    u.time.value += deltaTime || 0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  copy(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  setSize(width, height) { this.uniforms.res.value.set(width, height); }

  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}

export default SSRPass;
