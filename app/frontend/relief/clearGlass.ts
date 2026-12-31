import type * as THREE from 'three'

/**
 * One part of a mesh is glass: it writes nothing in the shadow map. three.js
 * casts every part of a mesh that casts, the see-through ones too.
 */
export function letSunThrough(mesh: THREE.Mesh, pane: number) {
  const cast = (depth: THREE.Material, on: boolean) => { depth.depthWrite = on; depth.colorWrite = on }
  // The last argument is the part being cast (geometry.groups), or null for a mesh of one piece.
  mesh.onBeforeShadow = (_renderer, _mesh, _eye, _sun, _geometry, depth, part) => cast(depth, (part as unknown as { materialIndex?: number } | null)?.materialIndex !== pane)
  mesh.onAfterShadow = (_renderer, _mesh, _eye, _sun, _geometry, depth) => cast(depth, true)
}
