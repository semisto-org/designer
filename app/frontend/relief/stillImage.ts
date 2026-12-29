// The scene kept as an image while only the cars move. Two cars on a road
// used to have every tree, wall and shadow drawn again thirty times a second
// on a view nobody was touching. Here the scene is drawn once without them,
// its light and its depth are kept, and each new image is that one with the
// cars put back in: in front of the hedge they pass, behind the next one.
//
// The result is the image a full drawing gives: the cars go in at the same
// stage as they would have, before the contact shade where there is one
// (off screen), straight on the screen otherwise.
//
// It weighs as much as the screen, so it lasts no longer than what passes:
// given back a moment after the last car.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { developedTarget, type ContactShade } from './contactShade.ts'

/** Kept this long after its last use (ms): between two cars that follow each other, not until the next one. */
const KEPT_MS = 2000

const COVER = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const COPY = `uniform sampler2D tColor;
uniform highp sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tColor, vUv);
  gl_FragDepth = texture2D(tDepth, vUv).x;
}`

export class StillImage {
  /** The scene without the cars: its colour before the contact shade, and its depth. */
  private kept: THREE.WebGLRenderTarget | null = null
  /** Without contact shade: the colours as they were on the screen. */
  private screen: THREE.FramebufferTexture | null = null
  private valid = false
  private leaving: ReturnType<typeof setTimeout> | null = null
  private copy = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null } },
    vertexShader: COVER, fragmentShader: COPY,
    depthFunc: THREE.AlwaysDepth, toneMapped: false, blending: THREE.NoBlending, fog: false,
  })
  private quad = new FullScreenQuad(this.copy)
  /** The kept image, laid behind the cars (first drawn, at its own depth). */
  private backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copy)

  constructor() {
    this.backdrop.frustumCulled = false
    this.backdrop.renderOrder = -1000
  }

  /** The scene changed: the next image is a whole one. */
  forget() {
    this.valid = false
  }

  /** An image where only `passing` (a child of the scene) moved since the last one. */
  pass(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, passing: THREE.Object3D, shade: ContactShade | null) {
    if (!this.valid) this.keep(renderer, scene, camera, passing, shade)
    // The lights stay: they colour the cars, and another set of lights would have every material compiled again.
    const aside = scene.children.filter((child) => child !== passing && child.visible && !(child as THREE.Light).isLight)
    const { background } = scene
    for (const child of aside) child.visible = false
    scene.background = null
    scene.add(this.backdrop)
    if (shade) shade.render(renderer, scene, camera)
    else {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    }
    scene.remove(this.backdrop)
    scene.background = background
    for (const child of aside) child.visible = true
    if (this.leaving) clearTimeout(this.leaving)
    this.leaving = setTimeout(() => this.release(), KEPT_MS)
  }

  private keep(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, passing: THREE.Object3D, shade: ContactShade | null) {
    const { x: width, y: height } = renderer.getDrawingBufferSize(new THREE.Vector2())
    const { visible } = passing
    passing.visible = false
    if (this.kept && (this.kept.width !== width || this.kept.height !== height)) this.release()
    if (!this.kept) {
      this.kept = shade ? developedTarget() : new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) })
      this.kept.setSize(width, height)
    }
    if (shade) {
      const image = shade.expose(renderer, scene, camera)
      this.copy.uniforms.tColor.value = image.texture
      this.copy.uniforms.tDepth.value = image.depthTexture
      renderer.setRenderTarget(this.kept)
      this.quad.render(renderer)
      this.copy.uniforms.tColor.value = this.kept.texture
    } else {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      this.screen ??= new THREE.FramebufferTexture(width, height)
      renderer.copyFramebufferToTexture(this.screen)
      // The screen's depth cannot be read: drawn once more, for it alone.
      renderer.setRenderTarget(this.kept)
      renderer.render(scene, camera)
      this.copy.uniforms.tColor.value = this.screen
    }
    this.copy.uniforms.tDepth.value = this.kept.depthTexture
    renderer.setRenderTarget(null)
    passing.visible = visible
    this.valid = true
  }

  private release() {
    if (this.leaving) clearTimeout(this.leaving)
    this.leaving = null
    this.kept?.depthTexture?.dispose()
    this.kept?.dispose()
    this.screen?.dispose()
    this.kept = null
    this.screen = null
    this.copy.uniforms.tColor.value = null
    this.copy.uniforms.tDepth.value = null
    this.valid = false
  }

  dispose() {
    this.release()
    this.quad.dispose()
    this.backdrop.geometry.dispose()
    this.copy.dispose()
  }
}
