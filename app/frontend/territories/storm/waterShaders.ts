/**
 * The storm's water over the maquette. The page has the land at 1.5 m and,
 * from the server, the height of the water's surface every 12 m: where the
 * land comes out of the water is found here, point by point.
 */
const SHARED = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
uniform sampler2D land;        // a relief tile (modelGround.ts reads the same): metres, and in 4 bits how much it counts
uniform usampler2D surfaces[2];
uniform sampler2D films[2];
uniform float blend;           // from the first hour to the next
uniform vec4 window;           // where the tile lies on the storm's grid: corner, size (points)
uniform float level; uniform float relief; uniform float side;
uniform vec3 eye;

const float SIZE = 512.0;
// Bits the relief spares, taken off its lowest colour.
vec2 decode(vec4 c) {
  vec3 b = floor(c.rgb * 255.0 + 0.5);
  float spare = mod(b.b, 16.0);
  return vec2(b.r * 256.0 + b.g + (b.b - spare) / 256.0 - 32768.0, spare / 15.0);
}
// Height and weight, smooth between the tile's points.
vec2 landAt(vec2 at) {
  vec2 p = clamp(at * SIZE - 0.5, vec2(0.0), vec2(SIZE - 1.001));
  ivec2 i = ivec2(p); vec2 f = p - vec2(i);
  vec2 a = decode(texelFetch(land, i, 0)), b = decode(texelFetch(land, i + ivec2(1, 0), 0));
  vec2 c = decode(texelFetch(land, i + ivec2(0, 1), 0)), d = decode(texelFetch(land, i + ivec2(1, 1), 0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// The water's surface: the mean of the points that have one. x: metres; y: how much of them.
vec2 surfaceAt(usampler2D sheet, vec2 at) {
  vec2 p = window.xy + at * window.zw - 0.5;
  ivec2 i = ivec2(floor(p)); vec2 f = p - floor(p); ivec2 last = textureSize(sheet, 0) - 1;
  float sum = 0.0, part = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 step_ = ivec2(k & 1, k >> 1);
    ivec2 j = i + step_;
    if (j.x < 0 || j.y < 0 || j.x > last.x || j.y > last.y) continue;
    float w = (step_.x == 1 ? f.x : 1.0 - f.x) * (step_.y == 1 ? f.y : 1.0 - f.y);
    uint cm = texelFetch(sheet, j, 0).r;
    if (cm > 0u) { sum += w * float(cm) * 0.01; part += w; }
  }
  return vec2(part > 0.0 ? sum / part : 0.0, part);
}
// Metres of standing water over a height; under 0 where the land is out of it.
float depthAt(usampler2D sheet, vec2 at, float ground) {
  vec2 s = surfaceAt(sheet, at);
  return s.y < 0.02 ? -0.4 : max(s.x - ground - (1.0 - min(1.0, s.y * 2.5)) * 0.4, -0.4);
}
`

export const WATER_VERTEX = `${SHARED}
layout(location = 0) in vec2 corner;
uniform mat4 matrix;
out vec2 at; out float away;
void main() {
  at = corner;
  float ground = landAt(corner).x;
  float deep = mix(depthAt(surfaces[0], corner, ground), depthAt(surfaces[1], corner, ground), blend);
  float up = (ground + max(deep, 0.0) - level) * relief;
  vec3 p = vec3(corner * side, up);
  away = distance(eye, p);
  // A little towards the eye, so that the relief, drawn in larger
  // triangles from afar, does not come through.
  p += (eye - p) / max(away, 1.0) * (0.6 + away * 0.0045);
  gl_Position = matrix * vec4(p.xy / side, p.z, 1.0);
}`

export const WATER_FRAGMENT = `${SHARED}
in vec2 at; in float away;
uniform float moment;          // seconds, still while the storm is
out vec4 colour;
const vec3 SHALLOW = vec3(0.50, 0.64, 0.68);
const vec3 DEEP = vec3(0.10, 0.27, 0.38);
const vec3 HAZE = vec3(0.92, 0.90, 0.85);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 here = landAt(at);
  if (here.y < 0.02) discard;
  float deep = mix(depthAt(surfaces[0], at, here.x), depthAt(surfaces[1], at, here.x), blend);
  vec2 place = (window.xy + at * window.zw) / vec2(textureSize(films[0], 0));
  // The square root of its depth in mm, a tenth of which shows.
  float film = mix(texture(films[0], place).r, texture(films[1], place).r, blend) * 255.0 / 8.0;

  float standing = smoothstep(0.0, 0.10, deep);
  float body = 1.0 - exp(-max(deep, 0.0) * 1.5);
  vec2 metres = at * side;
  // Pigment gathers where a wash ends, and the water's skin is never even.
  float edge = standing * (1.0 - smoothstep(0.08, 0.30, deep));
  float grain = noise(metres * 0.05 + moment * 0.05) * 0.6 + noise(metres * 0.21 - moment * 0.12) * 0.4;
  float close = 1.0 - smoothstep(1500.0, 6000.0, away);
  vec3 c = mix(SHALLOW, DEEP, body) * (1.0 - 0.10 * edge);
  c += (grain - 0.5) * 0.10 * close;
  float opacity = standing * (0.62 + 0.30 * body + 0.10 * edge);

  // Thin water follows the furrows: it shows where the land is hollow.
  if (film > 1.0 && standing < 1.0) {
    float reach = 5.0 / SIZE;
    float round_ = (landAt(at + vec2(reach, 0)).x + landAt(at - vec2(reach, 0)).x + landAt(at + vec2(0, reach)).x + landAt(at - vec2(0, reach)).x) * 0.25;
    float hollow = smoothstep(-0.12, 0.10, round_ - here.x);
    float runs = smoothstep(1.2, 6.0, film) * (0.25 + 0.75 * hollow) * 0.62;
    c = mix(mix(SHALLOW, vec3(0.80, 0.90, 0.93), 0.35), c, standing);
    opacity = max(opacity, runs);
  }
  opacity *= smoothstep(0.1, 0.9, here.y);
  if (opacity < 0.01) discard;
  c = mix(c, HAZE, 0.35 * smoothstep(7000.0, 26000.0, away));
  colour = vec4(c * opacity, opacity);
}`
