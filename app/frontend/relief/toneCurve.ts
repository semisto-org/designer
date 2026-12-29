// The tone curve of the 3D view. The ground wears an aerial photograph and
// the analyses their legend's colours, so everything up to a bright surface
// comes out exactly as lit; only what is brighter (a pale roof facing the
// sun, the glow around it) bends towards white instead of clipping. A film
// curve would darken and saturate the photograph.
//
// Installed as three.js's own « custom » curve, so the materials drawn
// straight to the screen and the contact shade's last pass share it. An image
// kept in 8 bits is bent as it is drawn, and unbent where its light is wanted
// again (`unbend`, the way back).

import * as THREE from 'three'

/** Where the bend starts, in linear light. */
export const SHOULDER = 0.72

const PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }'
const CURVE = `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max(color.r, max(color.g, color.b));
  if (peak <= ${SHOULDER}) return color;
  float room = 1.0 - ${SHOULDER};
  float bent = 1.0 - room * room / (peak + room - ${SHOULDER});
  color *= bent / peak;
  return mix(vec3(bent), color, 1.0 / (0.15 * (peak - bent) + 1.0));
}`

/** The light a colour was before the curve. */
export const UNBEND = `vec3 unbend( vec3 color ) {
  float bent = min(max(color.r, max(color.g, color.b)), 0.998);
  if (bent <= ${SHOULDER}) return color;
  float room = 1.0 - ${SHOULDER};
  float peak = room * room / (1.0 - bent) - room + ${SHOULDER};
  float kept = 1.0 / (0.15 * (peak - bent) + 1.0);
  return max((color - bent * (1.0 - kept)) / kept, 0.0) * peak / bent;
}`

export function installToneCurve(renderer: THREE.WebGLRenderer) {
  const chunk = THREE.ShaderChunk as Record<string, string>
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(PLACEHOLDER, CURVE)
  renderer.toneMapping = THREE.CustomToneMapping
  renderer.toneMappingExposure = 1
}

/** Whether three.js still has the place this curve goes to (checked by a test after an upgrade). */
export function toneCurveFits(): boolean {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment
  return chunk.includes(PLACEHOLDER) || chunk.includes(CURVE)
}
