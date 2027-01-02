// The scene kept as an image while only the cars move. Two cars on a road
// used to have every tree, wall and shadow drawn again thirty times a second
// on a view nobody was touching. Here the scene is drawn once without them,
// its light and its depth are kept, and each new image is that one with the
// cars put back in: in front of the hedge they pass, behind the next one.
//
// Where the image is made off screen, only the patch around each car is drawn
// again (passingPatch.ts), shade included: the picture at rest is kept as it
// was shown, and a car far away costs what it covers, not a whole screen.
//
// The result is the image a full drawing gives: the cars go in at the same
// stage as they would have, before the contact shade where there is one
// (off screen), straight on the screen otherwise.
//
// It weighs as much as the screen, so it lasts no longer than what passes:
// given back a moment after the last car.

import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { ContactShade, developedTarget } from './contactShade.ts'
import { patchesFor, RIM, type Patch } from './passingPatch.ts'

/** Kept this long after its last use (ms): between two cars that follow each other, not until the next one. */
const KEPT_MS = 2000

const COVER = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const COPY = `uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec4 uPart;
varying vec2 vUv;
void main() {
  vec2 at = uPart.xy + vUv * uPart.zw;
  gl_FragColor = texture2D(tColor, at);
  gl_FragDepth = texture2D(tDepth, at).x;
}`

/** The picture at rest, put back on the screen as it was. */
const SHOW = `uniform sampler2D tColor;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tColor, vUv).rgb, 1.0);
  #include <colorspace_fragment>
}`

export class StillImage {
  /** The scene without the cars: its colour before the contact shade, and its depth. */
  private kept: THREE.WebGLRenderTarget | null = null
  /** Off screen: the same once finished, as the screen shows it, and what the patches are drawn in. */
  private finished: THREE.WebGLRenderTarget | null = null
  private patch: ContactShade | null = null
  /** Without contact shade: the colours as they were on the screen. */
  private screen: THREE.FramebufferTexture | null = null
  private valid = false
  private leaving: ReturnType<typeof setTimeout> | null = null
  private copy = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null }, uPart: { value: new THREE.Vector4(0, 0, 1, 1) } },
    vertexShader: COVER, fragmentShader: COPY,
    depthFunc: THREE.AlwaysDepth, toneMapped: false, blending: THREE.NoBlending, fog: false,
  })
  private quad = new FullScreenQuad(this.copy)
  private show = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null } }, vertexShader: COVER, fragmentShader: SHOW,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, fog: false,
  })
  private shown = new FullScreenQuad(this.show)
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

  /** An image where only `passing` (a child of the scene) moved since the last one, within `around` (what it changes, in the scene's metres). */
  pass(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, passing: THREE.Object3D, shade: ContactShade | null, around: THREE.Sphere[]) {
    if (!this.valid) this.keep(renderer, scene, camera, passing, shade)
    // The lights stay: they colour the cars, and another set of lights would have every material compiled again.
    const aside = scene.children.filter((child) => child !== passing && child.visible && !(child as THREE.Light).isLight)
    const { background } = scene
    for (const child of aside) child.visible = false
    scene.background = null
    scene.add(this.backdrop)
    const size = renderer.getDrawingBufferSize(new THREE.Vector2())
    const patches = shade && patchesFor(around, camera, size.x, size.y, this.patch?.size ? { width: this.patch.size.x, height: this.patch.size.y } : undefined)
    if (patches) this.patchUp(renderer, scene, camera, shade.shaded, patches, size)
    else if (shade) shade.render(renderer, scene, camera)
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

  /** The picture at rest on the screen, and over it each patch where something passes. */
  private patchUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, shaded: boolean, patches: Patch[], size: THREE.Vector2) {
    renderer.setRenderTarget(null)
    this.shown.render(renderer)
    if (!patches.length) return
    this.patch ??= new ContactShade()
    this.patch.shaded = shaded
    const { width, height } = patches[0]
    this.patch.size = new THREE.Vector2(width, height)
    const ratio = renderer.getPixelRatio()
    const viewport = renderer.getViewport(new THREE.Vector4())
    const scissor = renderer.getScissor(new THREE.Vector4())
    const cut = renderer.getScissorTest()
    // The picture may already be a part of a wider one (`setLift`).
    const lifted = camera.view?.enabled ? { ...camera.view } : null
    const scale = lifted ? size.x / lifted.width : 1
    const part = this.copy.uniforms.uPart.value as THREE.Vector4
    for (const { x, y } of patches) {
      part.set(x / size.x, y / size.y, width / size.x, height / size.y)
      camera.setViewOffset(lifted ? lifted.fullWidth * scale : size.x, lifted ? lifted.fullHeight * scale : size.y,
        (lifted ? lifted.offsetX * scale : 0) + x, (lifted ? lifted.offsetY * scale : 0) + size.y - y - height, width, height)
      this.patch.expose(renderer, scene, camera)
      renderer.setViewport(x / ratio, y / ratio, width / ratio, height / ratio)
      renderer.setScissor((x + RIM) / ratio, (y + RIM) / ratio, (width - 2 * RIM) / ratio, (height - 2 * RIM) / ratio)
      renderer.setScissorTest(true)
      this.patch.finish(renderer, camera)
      renderer.setViewport(viewport)
      renderer.setScissor(scissor)
      renderer.setScissorTest(cut)
    }
    if (lifted) camera.setViewOffset(lifted.fullWidth, lifted.fullHeight, lifted.offsetX, lifted.offsetY, lifted.width, lifted.height)
    else camera.clearViewOffset()
    part.set(0, 0, 1, 1)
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
      this.finished ??= developedTarget()
      this.finished.setSize(width, height)
      shade.finish(renderer, camera, this.finished)
      this.show.uniforms.tColor.value = this.finished.texture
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
    this.finished?.depthTexture?.dispose()
    this.finished?.dispose()
    this.patch?.dispose()
    this.screen?.dispose()
    this.kept = null
    this.finished = null
    this.patch = null
    this.show.uniforms.tColor.value = null
    this.screen = null
    this.copy.uniforms.tColor.value = null
    this.copy.uniforms.tDepth.value = null
    this.valid = false
  }

  dispose() {
    this.release()
    this.quad.dispose()
    this.shown.dispose()
    this.show.dispose()
    this.backdrop.geometry.dispose()
    this.copy.dispose()
  }
}
