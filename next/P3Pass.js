// Final wide-gamut step: OutputPass has tone mapped and encoded to sRGB; this moves the encoded
// pixels into Display P3 primaries so the canvas can be presented wide-gamut (drawingBufferColorSpace).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from './Pass.js';

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
varying vec2 vUv;

vec3 toLin(vec3 c) {
  return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(vec3(.04045), c));
}
vec3 toEnc(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c));
}

void main() {
  vec3 c = toLin(clamp(texture2D(tDiffuse, vUv).rgb, 0., 1.));
  // linear sRGB -> linear Display P3
  vec3 p = vec3(
    dot(c, vec3(.8224621, .1775380, 0.)),
    dot(c, vec3(.0331941, .9668058, 0.)),
    dot(c, vec3(.0170827, .0723974, .9105497))
  );
  gl_FragColor = vec4(toEnc(clamp(p, 0., 1.)), 1.);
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

export class P3Pass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.uniforms = { tDiffuse: { value: null } };
    this.material = new THREE.RawShaderMaterial({
      name: 'P3Pass',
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
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}

export default P3Pass;
