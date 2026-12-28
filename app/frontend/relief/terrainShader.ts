// The GLSL shared by what lies flat on the relief (the terrain, its blocks,
// the roads): the overlays laid over its own colour.

// The overlays of the terrain (sun, water, contours, axes and features), read
// at grid coordinates.
export const OVERLAY_DECLARATIONS = `uniform float uContour;
uniform sampler2D uOverlay;
uniform sampler2D uWater;
uniform sampler2D uSun;
uniform sampler2D uCold;
uniform sampler2D uShade;
varying float vElevation;
varying vec2 vGridUv;
float contourLine(float value, float width) {
  float f = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
  return 1.0 - min(f / width, 1.0);
}`
export const OVERLAY_MIX = `float openToSun = 1.0 - texture2D(uShade, vGridUv).r;
vec4 sunTint = texture2D(uSun, vGridUv);
diffuseColor.rgb = mix(diffuseColor.rgb, sunTint.rgb, sunTint.a);
vec4 frost = texture2D(uCold, vGridUv);
diffuseColor.rgb = mix(diffuseColor.rgb, frost.rgb, frost.a);
vec4 water = texture2D(uWater, vGridUv);
diffuseColor.rgb = mix(diffuseColor.rgb, water.rgb, water.a);
if (uContour > 0.0) {
  float minor = contourLine(vElevation / uContour, 0.9);
  float major = contourLine(vElevation / (uContour * 5.0), 1.6);
  float line = max(minor * 0.35, major * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.2, 0.12), line);
}
vec4 overlay = texture2D(uOverlay, vGridUv);
diffuseColor.rgb = mix(diffuseColor.rgb, overlay.rgb, overlay.a);`

// The drone view over the aerial photo: the whole of it, then the detail near
// the eye, whose border melts into the whole. `uv` is the grid's (v northwards).
export const DRONE_DECLARATIONS = `uniform sampler2D uDroneWhole;
uniform sampler2D uDroneNear;
uniform vec4 uDroneWholePlace;
uniform vec4 uDroneNearPlace;
vec3 withDrone(vec3 ground, vec2 uv) {
  vec2 whole = (uv - uDroneWholePlace.xy) / uDroneWholePlace.zw;
  vec4 view = texture2D(uDroneWhole, whole);
  vec2 inWhole = step(vec2(0.0), whole) * step(whole, vec2(1.0));
  vec3 color = mix(ground, view.rgb, view.a * inWhole.x * inWhole.y);
  vec2 near = (uv - uDroneNearPlace.xy) / uDroneNearPlace.zw;
  vec4 detail = texture2D(uDroneNear, near);
  vec2 inNear = smoothstep(vec2(0.0), vec2(0.06), near) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - near);
  return mix(color, detail.rgb, detail.a * inNear.x * inNear.y);
}`
export const DRONE_MIX = `diffuseColor.rgb = withDrone(diffuseColor.rgb, vMapUv);`
