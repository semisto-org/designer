import { CHANGE_INKS, ORIGIN_INKS, shade } from '@/territories/change/inks'

/**
 * The storm's water over the maquette. The page has the land at 1.5 m and,
 * from the server, the height of the water's surface every 12 m: where the
 * land comes out of the water is found here, point by point. `kind`: the water
 * itself (0); what the works change to it (1: the surfaces are those without
 * and with them); where it fell (2); the highest it went without them (3) and
 * with them (4). But for the first, films[0] is not thin water but
 * the last plane of native/flood/change.c, and from afar the water is told by the
 * squares of change/far.ts, wide enough to be seen.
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
uniform int kind;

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
  float one = depthAt(surfaces[0], corner, ground), two = depthAt(surfaces[1], corner, ground);
  float deep = kind == 1 ? max(one, two) : mix(one, two, blend);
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
uniform mediump sampler2DArray far;
out vec4 colour;
const vec3 SHALLOW = vec3(0.36, 0.58, 0.70);
const vec3 DEEP = vec3(0.05, 0.20, 0.38);
const vec3 HAZE = vec3(0.92, 0.90, 0.85);
const vec3 SAME = ${shade(CHANGE_INKS.same)}, LOWER = ${shade(CHANGE_INKS.lower)}, FREED = ${shade(CHANGE_INKS.freed)}, WELCOME = ${shade(CHANGE_INKS.welcome)}, HIGHER = ${shade(CHANGE_INKS.higher)};
const vec3 HERE = ${shade(ORIGIN_INKS.here)}, FARTHER = ${shade(ORIGIN_INKS.farther)};
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// How much of a place's water fell where works may go, and whether they let it in on purpose.
vec2 toldAt(vec2 place) {
  ivec2 grid = textureSize(films[0], 0);
  float mark = floor(texelFetch(films[0], clamp(ivec2(place * vec2(grid)), ivec2(0), grid - 1), 0).r * 255.0 + 0.5);
  return mark >= 128.0 ? vec2((mark - 128.0) / 100.0, 1.0) : vec2(mark / 100.0, 0.0);
}
// Water that is meant to be there.
vec3 hatched() {
  float stroke = smoothstep(0.35, 0.5, abs(fract((gl_FragCoord.x + gl_FragCoord.y) / 14.0) - 0.5) * 2.0);
  return mix(WELCOME, vec3(0.86, 0.92, 0.97), stroke * 0.55);
}
// What one sees of it from afar: all that is wet around, in a ribbon as wide wherever one looks from.
vec4 fromAfar(vec2 place) {
  vec2 squares = vec2(textureSize(films[0], 0)) / 4.0;
  vec2 at_ = place * squares / vec2(textureSize(far, 0).xy);
  // Metres on the ground for a ribbon a few points wide, in squares.
  float reach = away * 0.0019 / (side / window.z * 4.0);
  vec4 changed = vec4(0.0), rest = vec4(0.0); float all = 0.0;
  for (int k = 0; k < 17; k++) {
    float ring = k == 0 ? 0.0 : k < 7 ? 0.5 : 1.0, turn = float(k) * (k < 7 ? 1.0472 : 0.6283), w = 1.0 - 0.45 * ring;
    vec2 near_ = at_ + vec2(cos(turn), sin(turn)) * ring * reach / vec2(textureSize(far, 0).xy);
    changed += w * texture(far, vec3(near_, 0.0)); rest += w * texture(far, vec3(near_, 1.0)); all += w;
  }
  changed /= all; rest /= all;
  // A puddle in a field is left to those who come near.
  if (kind > 2) return vec4(mix(SHALLOW, DEEP, 0.55), smoothstep(0.10, 0.18, kind == 3 ? rest.g : rest.a));
  if (kind == 2) return vec4(mix(FARTHER, HERE, smoothstep(0.25, 0.75, rest.b / max(rest.g, 0.001))), smoothstep(0.10, 0.18, rest.g));
  float lower = changed.r + changed.g, most = max(max(lower, changed.b), changed.a);
  vec3 c = most * 2.5 < rest.r ? SAME : lower >= most ? mix(LOWER, FREED, smoothstep(0.35, 0.65, changed.r / max(lower, 0.001))) : changed.b >= most ? hatched() : HIGHER;
  return vec4(c, smoothstep(0.10, 0.18, lower * 1.6 + changed.b + changed.a * 1.6 + rest.r));
}
// The highest water without the works and with them, told by its difference.
void tell(vec2 place, float without, float with_) {
  float was = max(without, 0.0), is = max(with_, 0.0), more = is - was;
  vec2 told = toldAt(place);
  vec3 c; float opacity;
  if (kind == 2) {
    c = mix(FARTHER, HERE, smoothstep(0.25, 0.75, told.x));
    opacity = smoothstep(0.0, 0.08, was) * 0.9;
  } else {
    float lower = smoothstep(0.02, 0.05, -more), higher = smoothstep(0.02, 0.05, more);
    vec3 less = is < 0.03 ? FREED : mix(LOWER, FREED, smoothstep(0.10, 0.60, -more) * 0.75);
    vec3 greater = told.y > 0.5 ? hatched() : HIGHER;
    c = mix(mix(SAME, less, lower), greater, higher);
    opacity = smoothstep(0.0, 0.06, max(was, is)) * mix(0.72, 0.95, max(lower, higher));
  }
  float distant = smoothstep(9000.0, 17000.0, away);
  if (distant > 0.0) { vec4 ribbon = fromAfar(place); c = mix(c, ribbon.rgb, distant); opacity = mix(opacity, ribbon.a * 0.95, distant); }
  opacity *= smoothstep(0.1, 0.9, landAt(at).y);
  if (opacity < 0.01) discard;
  colour = vec4(c * opacity, opacity);
}
void main() {
  vec2 here = landAt(at);
  if (here.y < 0.02) discard;
  float one = depthAt(surfaces[0], at, here.x), two = depthAt(surfaces[1], at, here.x);
  vec2 place = (window.xy + at * window.zw) / vec2(textureSize(films[0], 0));
  if (kind == 1 || kind == 2) { tell(place, one, two); return; }
  float deep = mix(one, two, blend);
  // The square root of its depth in mm, a tenth of which shows.
  float film = mix(kind > 2 ? texture(films[1], place).r : texture(films[0], place).r, texture(films[1], place).r, blend) * 255.0 / 8.0;

  float standing = smoothstep(0.0, 0.10, deep);
  float body = 1.0 - exp(-max(deep, 0.0) * 1.5);
  vec2 metres = at * side;
  // Pigment gathers where a wash ends, and the water's skin is never even.
  float edge = standing * (1.0 - smoothstep(0.08, 0.30, deep));
  float grain = noise(metres * 0.05 + moment * 0.05) * 0.6 + noise(metres * 0.21 - moment * 0.12) * 0.4;
  float close = 1.0 - smoothstep(1500.0, 6000.0, away);
  vec3 c = mix(SHALLOW, DEEP, body) * (1.0 - 0.10 * edge);
  c += (grain - 0.5) * 0.10 * close;
  float opacity = standing * (0.74 + 0.22 * body + 0.10 * edge);

  // Thin water follows the furrows: it shows where the land is hollow.
  if (film > 1.0 && standing < 1.0) {
    float reach = 5.0 / SIZE;
    float round_ = (landAt(at + vec2(reach, 0)).x + landAt(at - vec2(reach, 0)).x + landAt(at + vec2(0, reach)).x + landAt(at - vec2(0, reach)).x) * 0.25;
    float hollow = smoothstep(-0.12, 0.10, round_ - here.x);
    float runs = smoothstep(1.2, 6.0, film) * (0.25 + 0.75 * hollow) * 0.62;
    c = mix(mix(SHALLOW, vec3(0.80, 0.90, 0.93), 0.35), c, standing);
    opacity = max(opacity, runs);
  }
  float distant = kind > 2 ? smoothstep(9000.0, 17000.0, away) : 0.0;
  if (distant > 0.0) { vec4 ribbon = fromAfar(place); c = mix(c, ribbon.rgb, distant); opacity = mix(opacity, ribbon.a * 0.95, distant); }
  opacity *= smoothstep(0.1, 0.9, here.y);
  if (opacity < 0.01) discard;
  c = mix(c, HAZE, (1.0 - distant) * 0.35 * smoothstep(7000.0, 26000.0, away));
  colour = vec4(c * opacity, opacity);
}`
