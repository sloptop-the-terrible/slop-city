// SSAO for SLOP CITY's quality-2 pass chain: reads the resolved scene depth, multiplies a small
// hemisphere occlusion term into the linear HDR colour. No normal buffer: the normal is rebuilt
// from neighbouring depth samples, so it costs two extra depth taps and nothing else.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from './Pass.js';

const FRAG = /* glsl */`
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform mat4 proj, projInv;
uniform vec2 res;
uniform float radius, intensity, bias;
varying vec2 vUv;

vec3 viewAt(vec2 uv, float d) {
  vec4 p = projInv * vec4(uv * 2. - 1., d * 2. - 1., 1.);
  return p.xyz / p.w;
}
float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }

const int SAMPLES = 14;

void main() {
  vec4 col = texture2D(tDiffuse, vUv);
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.9999) { gl_FragColor = col; return; }

  vec3 p = viewAt(vUv, d);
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

  float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
  vec3 upv = abs(n.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
  vec3 t = normalize(cross(upv, n)), b = cross(n, t);
  float ca = cos(ang), sa = sin(ang);
  vec3 ta = t * ca + b * sa, ba = -t * sa + b * ca;

  float occ = 0.;
  for (int i = 0; i < SAMPLES; i++) {
    float fi = float(i), k = (fi + .5) / float(SAMPLES);
    float a = fi * 2.39996323, rr = sqrt(k);
    vec3 s = normalize(vec3(cos(a) * rr, sin(a) * rr, sqrt(max(0., 1. - k)))) * mix(.2, 1., k);
    vec3 sp = p + (ta * s.x + ba * s.y + n * s.z) * radius + n * bias;
    vec4 cp = proj * vec4(sp, 1.);
    if (cp.w <= 0.) continue;
    vec2 suv = cp.xy / cp.w * .5 + .5;
    if (any(lessThan(suv, vec2(.001))) || any(greaterThan(suv, vec2(.999)))) continue;
    float sd = depthAt(suv);
    if (sd >= 0.9999) continue;
    float dz = viewAt(suv, sd).z - sp.z;
    if (dz > 0. && dz < radius * 2.) occ += 1. - dz / (radius * 2.);
  }

  float ao = clamp(1. - occ / float(SAMPLES) * intensity, .0, 1.);
  gl_FragColor = vec4(col.rgb * ao, col.a);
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

export class SSAOPass extends Pass {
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
      res: { value: new THREE.Vector2(1, 1) },
      radius: { value: 0.55 },
      intensity: { value: 1.0 },
      bias: { value: 0.03 },
    };
    this.material = new THREE.RawShaderMaterial({
      name: 'SSAOPass',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera, u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    // The scene is drawn into readBuffer, so its resolved depth is the one to read.
    // Record it for the passes that run after this one swapped buffers.
    u.tDepth.value = readBuffer.depthTexture;
    if (readBuffer.depthTexture) this.fx.depth = readBuffer.depthTexture;
    u.proj.value.copy(cam.projectionMatrix);
    u.projInv.value.copy(cam.projectionMatrixInverse);
    u.res.value.set(readBuffer.width, readBuffer.height);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  setSize(width, height) { this.uniforms.res.value.set(width, height); }

  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}

export default SSAOPass;
