import * as THREE from 'three'

/**
 * three.js's lighting for the terrain, where the sun's light (the only directional one) is
 * also stopped by the shade computed on the grid (`setShade`): a cell in a
 * hill's shadow looks exactly like one in a tree's projected shadow, and a
 * cell in both is not darkened twice.
 */
export const SUN_LIGHT = 'getDirectionalLightInfo( directionalLight, directLight );'
export const SHADED_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(SUN_LIGHT, `${SUN_LIGHT}\n\t\tdirectLight.color *= openToSun;`)
