// The sky around the 3D view: a wash of blue thinning to a pale horizon, a
// few soft clouds as watercolour leaves them, a glow around a low sun. Under
// the horizon it becomes the paper of the notebook: seen from above, the
// terrain is a model standing on a page. Nothing moves in it, so it never
// keeps the view awake (renderLoop.ts).

import * as THREE from 'three'
import type { SkyLight } from './atmosphere.ts'

const VERTEX = `varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAGMENT = `uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uPaper;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform float uGlow;
varying vec3 vDirection;

float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wash(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), u.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + vec2(1.0, 1.0)), u.x), u.y);
}
float washes(vec2 p) {
  float sum = 0.0;
  float weight = 0.5;
  for (int k = 0; k < 5; k++) {
    sum += wash(p) * weight;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    weight *= 0.5;
  }
  return sum;
}

void main() {
  vec3 d = normalize(vDirection);
  vec3 color;
  if (d.y >= 0.0) {
    color = mix(uHorizon, uZenith, 1.0 - pow(1.0 - d.y, 4.0));
    // Clouds on a ceiling: flat and close together far away, open overhead.
    vec2 ceiling = d.xz / (d.y + 0.16);
    float cloud = smoothstep(0.46, 0.78, washes(ceiling * vec2(0.9, 1.3) + 3.0));
    color = mix(color, mix(uHorizon, vec3(1.0), 0.55), cloud * 0.6 * smoothstep(0.0, 0.12, d.y));
    float facing = max(dot(d, uSun), 0.0);
    color += uSunColor * uGlow * (pow(facing, 10.0) * 0.22 + pow(facing, 300.0) * 0.6);
  } else {
    // The page, barely uneven like a sheet of paper.
    color = mix(uHorizon, uPaper, smoothstep(0.0, 0.22, -d.y));
    color *= 1.0 + 0.02 * (wash(d.xz / (0.2 - d.y) * 9.0) - 0.5);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class SkyDome {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>

  constructor() {
    const color = () => ({ value: new THREE.Color() })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      uniforms: {
        uZenith: color(), uHorizon: color(), uPaper: color(), uSunColor: color(),
        uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: 0 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    }))
    this.mesh.renderOrder = -1
    this.mesh.frustumCulled = false
  }

  paint(light: SkyLight, towardsSun: THREE.Vector3) {
    const u = this.mesh.material.uniforms
    for (const [uniform, rgb] of [[u.uZenith, light.zenith], [u.uHorizon, light.horizon], [u.uPaper, light.paper], [u.uSunColor, light.sun]] as const) {
      uniform.value.setRGB(...rgb, THREE.SRGBColorSpace)
    }
    u.uSun.value.copy(towardsSun).normalize()
    u.uGlow.value = light.glow
  }

  /** Around the eye, inside the far plane so that no part of it is clipped away. */
  follow(camera: THREE.PerspectiveCamera) {
    this.mesh.position.copy(camera.position)
    this.mesh.scale.setScalar(camera.far * 0.8)
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
