// Contact shade (ambient occlusion): the ground darkens a little at the foot
// of a trunk or a wall, under a hedge, between two crowns, as the eye
// expects. Read from the depth of the image itself, so a leaf's cut-out
// shades as a leaf, not as the square card it is drawn on.
//
// The image is drawn off screen, and smoothed there and only there: the canvas
// it goes to has neither samples nor depth of its own. Its occlusion is
// computed at half the resolution and smoothed without crossing an edge, and
// both are put on screen in one pass.
//
// It is kept in the 8 bits of a screen, half the weight of the light itself:
// the tone curve bends each colour as it is drawn, so that nothing burns, and
// the last pass unbends it to lay the shade on the light (toneCurve.ts).

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { generateMagicSquareNoise, GTAOShader } from 'three/addons/shaders/GTAOShader.js'
import { UNBEND } from './toneCurve.ts'

/** Metres around each point: a shrub's foot, not a whole valley. */
const RADIUS_M = 2.5
/** How dark the shade gets, 1 being the whole occlusion. */
const STRENGTH = 0.75

const COVER = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const SMOOTH = `uniform sampler2D tShade;
uniform sampler2D tDepth;
uniform vec2 uStep;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
#include <packing>
float distanceAt(vec2 at) { return -perspectiveDepthToViewZ(texture2D(tDepth, at).x, uNear, uFar); }
void main() {
  float here = distanceAt(vUv);
  float sum = 0.0;
  float weights = 0.0;
  // The noise repeats every five pixels: five by five averages it out.
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 at = vUv + vec2(float(x), float(y)) * uStep;
    float w = max(0.02, 1.0 - abs(distanceAt(at) - here) / (0.6 + here * 0.012));
    sum += texture2D(tShade, at).r * w;
    weights += w;
  }
  gl_FragColor = vec4(vec3(sum / weights), 1.0);
}`

const DEVELOP = `uniform sampler2D tImage;
uniform sampler2D tShade;
uniform float uStrength;
varying vec2 vUv;
${UNBEND}
void main() {
  vec3 color = texture2D(tImage, vUv).rgb;
  float shade = uStrength > 0.0 ? mix(1.0, texture2D(tShade, vUv).r, uStrength) : 1.0;
  gl_FragColor = vec4(unbend(color) * shade, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/**
 * An image off screen that holds what a screen would, in linear light to the
 * shaders that write or read it: 8 bits spread as the eye sees (sRGB), and the
 * tone curve already in it. Three.js bends the colours only on the screen or
 * in a headset's image: this one says it is the latter.
 */
export function developedTarget(options: THREE.RenderTargetOptions = {}): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(1, 1, { ...options, colorSpace: THREE.LinearSRGBColorSpace, depthTexture: new THREE.DepthTexture(1, 1) })
  target.texture.internalFormat = 'SRGB8_ALPHA8'
  return Object.assign(target, { isXRRenderTarget: true })
}

export class ContactShade {
  private image: THREE.WebGLRenderTarget
  private raw: THREE.WebGLRenderTarget
  private soft: THREE.WebGLRenderTarget
  private noise = generateMagicSquareNoise()
  private occlusion: THREE.ShaderMaterial
  private smooth: THREE.ShaderMaterial
  private develop: THREE.ShaderMaterial
  private quad = new FullScreenQuad()

  /** Drawn at this size (px) instead of the canvas's: a part of the picture only (stillImage.ts). */
  size: THREE.Vector2 | null = null

  constructor() {
    this.image = developedTarget({ samples: 4 })
    this.raw = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, format: THREE.RedFormat })
    this.soft = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, format: THREE.RedFormat })
    const plain = { depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending }
    this.occlusion = new THREE.ShaderMaterial({
      ...plain,
      defines: { ...GTAOShader.defines, PERSPECTIVE_CAMERA: 1, NORMAL_VECTOR_TYPE: 0, DEPTH_SWIZZLING: 'x', SAMPLES: 12 },
      uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms),
      vertexShader: GTAOShader.vertexShader,
      fragmentShader: GTAOShader.fragmentShader,
    })
    const u = this.occlusion.uniforms
    u.tNoise.value = this.noise
    u.tDepth.value = this.image.depthTexture
    u.radius.value = RADIUS_M
    u.thickness.value = 2
    u.distanceExponent.value = 1.5
    this.smooth = new THREE.ShaderMaterial({
      ...plain,
      uniforms: {
        tShade: { value: this.raw.texture }, tDepth: { value: this.image.depthTexture },
        uStep: { value: new THREE.Vector2() }, uNear: { value: 1 }, uFar: { value: 1 },
      },
      vertexShader: COVER,
      fragmentShader: SMOOTH,
    })
    this.develop = new THREE.ShaderMaterial({
      ...plain,
      // The only pass on screen: the tone curve belongs here.
      toneMapped: true,
      uniforms: { tImage: { value: this.image.texture }, tShade: { value: this.soft.texture }, uStrength: { value: STRENGTH } },
      vertexShader: COVER,
      fragmentShader: DEVELOP,
    })
  }

  /** Without the shade, a slower machine still gets its image smoothed here: the canvas cannot. */
  set shaded(on: boolean) {
    this.develop.uniforms.uStrength.value = on ? STRENGTH : 0
    if (!on) for (const target of [this.raw, this.soft]) target.dispose()
  }

  get shaded(): boolean { return this.develop.uniforms.uStrength.value > 0 }

  /** Where the scene is drawn: shaders made for it in advance are the ones it will use. */
  get target(): THREE.WebGLRenderTarget { return this.image }

  /** `half`: the part of the canvas it goes to (CSS px), when two lands share it. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, half: { width: number; height: number } | null = null) {
    this.expose(renderer, scene, camera, half)
    this.finish(renderer, camera)
  }

  /** Draws the scene off screen: its light and its depth, before any shade. */
  expose(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, half: { width: number; height: number } | null = null): THREE.WebGLRenderTarget {
    this.fit(half ? new THREE.Vector2(half.width, half.height).multiplyScalar(renderer.getPixelRatio()).round() : renderer.getDrawingBufferSize(new THREE.Vector2()))
    renderer.setRenderTarget(this.image)
    renderer.render(scene, camera)
    return this.image
  }

  /** The shade of the image exposed, then both on screen, or in an image that holds what a screen would. */
  finish(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, into: THREE.WebGLRenderTarget | null = null) {
    if (this.shaded) this.shadeOf(renderer, camera)
    this.pass(renderer, this.develop, into)
  }

  private shadeOf(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    const u = this.occlusion.uniforms
    u.cameraNear.value = camera.near
    u.cameraFar.value = camera.far
    u.cameraProjectionMatrix.value.copy(camera.projectionMatrix)
    u.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse)
    u.cameraWorldMatrix.value.copy(camera.matrixWorld)
    this.smooth.uniforms.uNear.value = camera.near
    this.smooth.uniforms.uFar.value = camera.far
    // The sky has no depth and is skipped: it must read as unshaded.
    const clear = renderer.getClearColor(new THREE.Color())
    const alpha = renderer.getClearAlpha()
    renderer.setClearColor('#ffffff', 1)
    this.pass(renderer, this.occlusion, this.raw)
    this.pass(renderer, this.smooth, this.soft)
    renderer.setClearColor(clear, alpha)
  }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target)
    this.quad.material = material
    this.quad.render(renderer)
  }

  private fit(size: THREE.Vector2) {
    const width = Math.max(1, this.size?.x ?? size.x)
    const height = Math.max(1, this.size?.y ?? size.y)
    if (this.image.width === width && this.image.height === height) return
    this.image.setSize(width, height)
    const half = new THREE.Vector2(Math.ceil(width / 2), Math.ceil(height / 2))
    this.raw.setSize(half.x, half.y)
    this.soft.setSize(half.x, half.y)
    this.occlusion.uniforms.resolution.value.copy(half)
    this.smooth.uniforms.uStep.value.set(1 / half.x, 1 / half.y)
  }

  dispose() {
    this.image.depthTexture?.dispose()
    for (const target of [this.image, this.raw, this.soft]) target.dispose()
    for (const material of [this.occlusion, this.smooth, this.develop]) material.dispose()
    this.noise.dispose()
    this.quad.dispose()
  }
}
