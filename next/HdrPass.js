// HDR10 output pass: linear scene light -> BT.2020 primaries -> PQ (ST 2084) for a rec2100-pq canvas.
// SDR white sits at 203 nits; bloom, lamps and the low sun keep their headroom above it.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from './Pass.js';

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform float exposure;
varying vec2 vUv;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.);
}
// linear sRGB-ish -> linear BT.2020
vec3 to2020(vec3 c) {
  return vec3(
    dot(c, vec3(0.6274, 0.3293, 0.0433)),
    dot(c, vec3(0.0691, 0.9195, 0.0114)),
    dot(c, vec3(0.0164, 0.0880, 0.8956))
  );
}
// ST 2084 PQ: L in nits -> signal in [0,1]
vec3 pq(vec3 nits) {
  const float m1 = 0.1593017578125, m2 = 78.84375;
  const float c1 = 0.8359375, c2 = 18.8515625, c3 = 18.6875;
  vec3 L = clamp(nits / 10000., 0., 1.);
  vec3 Lm = pow(L, vec3(m1));
  return pow((c1 + c2 * Lm) / (1. + c3 * Lm), vec3(m2));
}

void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
  float peak = max(max(c.r, c.g), c.b);
  // SDR tone map gives the known look, and the light above white is kept as extra nits: pure highlights go to ~1000 nits.
  vec3 mapped = aces(c);
  float over = max(0., peak - 1.);
  vec3 lin = mapped + vec3(over * over / (over + 2.)) * 2.5;
  vec3 nits = to2020(lin) * 203.;
  gl_FragColor = vec4(pq(nits), 1.);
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

export class HdrPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.uniforms = { tDiffuse: { value: null }, exposure: { value: 1 } };
    this.material = new THREE.RawShaderMaterial({
      name: 'HdrPass',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.exposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}

export default HdrPass;
