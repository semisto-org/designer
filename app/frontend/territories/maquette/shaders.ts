/**
 * How the houses and trees of the maquette are drawn. Measured: footprints,
 * roof slopes, waters, heights, places of the trees and colours seen from the sky.
 * Invented, so a wall reads as a house and a crown as leaves: the windows,
 * the doors, the grain of the bricks, the shape of the branches.
 *
 * Coordinates: x east and y south in metres from the tile's corner, z up in
 * metres as drawn (the relief times `relief`, what stands on it times
 * `volume`). The sun stands where it was when the photo was taken, about
 * noon in summer, so walls agree with the shadows lying on the ground.
 */
const COMMON = `#version 300 es
precision highp float;
uniform mat4 matrix;
uniform float side;     // the tile's side, metres
uniform float level;    // the land's middle height, where stretching turns
uniform float relief;
uniform float volume;
uniform vec3 eye;
uniform vec2 reach;     // from here to there, volumes sink into the photo
uniform float quiet;    // from their own colours (0) to paper (1)
uniform float age;      // years since the trees were planted; 0: as they were measured
const vec3 SUN = vec3(0.25, 0.62, 0.745);
const vec3 HAZE = vec3(0.922, 0.898, 0.847);
`
const LIGHT = `
in float away;
out vec4 colour;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// A warm sun, a blue sky above, the land's own light below.
vec3 lit(vec3 base, vec3 n, float open) {
  float sun = max(dot(n, SUN), 0.0);
  vec3 sky = mix(vec3(0.50, 0.47, 0.42), vec3(0.64, 0.67, 0.71), n.z * 0.5 + 0.5);
  return base * (sky * open * 0.86 + vec3(0.60, 0.565, 0.50) * sun);
}
void finish(vec3 c) {
  float haze = 1.0 - exp(-pow(away / 9000.0, 1.6));
  c = mix(c, mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), HAZE, 0.30), quiet);
  colour = vec4(mix(c, HAZE, haze), 1.0);
}
`

export const BUILDING_VERTEX = `${COMMON}
layout(location = 0) in vec4 place;   // x, y in the tile, height, ground
layout(location = 1) in vec4 wall;
layout(location = 2) in vec3 normal;
layout(location = 3) in vec4 tint;
out vec3 n; out vec4 w; out vec3 base; flat out float what; out vec3 at; out float away;
void main() {
  vec2 xy = place.xy * side;
  float land = (place.w - level) * relief;
  float far = distance(eye, vec3(xy, land));
  float up = 1.0 - smoothstep(reach.x, reach.y, far);
  vec3 p = vec3(xy, land + place.z * volume * up - (1.0 - up) * 2.0);
  n = normal; w = wall; base = tint.rgb; what = floor(tint.a * 255.0 + 0.5); at = p;
  away = distance(eye, p);
  gl_Position = matrix * vec4(place.xy, p.z, 1.0);
}`

export const BUILDING_FRAGMENT = `${COMMON}
in vec3 n; in vec4 w; in vec3 base; flat in float what; in vec3 at;
${LIGHT}
float box(vec2 p, vec2 low, vec2 high, vec2 soft) {
  vec2 e = smoothstep(low - soft, low + soft, p) * (1.0 - smoothstep(high - soft, high + soft, p));
  return e.x * e.y;
}
float ripple(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 normal = normalize(n);
  if (dot(normal, eye - at) < 0.0) normal = -normal;
  float fine = max(fwidth(w.x), fwidth(w.y));
  if (what < 0.5) {
    // A roof: rows of tiles that follow the slope, a pale ridge, darker towards the gutter.
    vec3 c = base;
    float rows = abs(fract(w.y / 0.38) - 0.5) * 2.0;
    float joints = abs(fract(w.x / 0.3 + floor(w.y / 0.38) * 0.5) - 0.5) * 2.0;
    float near = 1.0 - smoothstep(0.08, 0.3, fine);
    float slope = step(normal.z, 0.985);
    c *= mix(1.0, 0.80 + 0.26 * rows - 0.06 * step(0.86, joints), near * slope);
    c *= 0.95 + 0.10 * hash(floor(vec2(w.x / 0.3, w.y / 0.38))) * near;
    c *= 1.0 + 0.10 * slope * (1.0 - smoothstep(0.1, 0.35, w.w));
    finish(lit(c, normal, 1.0));
    return;
  }
  if (what > 2.5) {
    // Water: its own colour looked at from above, the sky as the eye comes
    // down, broken by small waves and by the sun.
    vec3 look = normalize(eye - at);
    float calm = 1.0 - smoothstep(0.15, 1.2, fine);
    vec2 wave = vec2(ripple(w.xy * 0.9) - ripple(w.xy * 0.9 + vec2(0.35, 0.0)), ripple(w.xy * 0.9 + 40.0) - ripple(w.xy * 0.9 + vec2(40.0, 40.35)));
    vec3 skin = normalize(vec3(wave * 0.30 * calm, 1.0));
    float mirror = 0.03 + 0.97 * pow(1.0 - max(dot(skin, look), 0.0), 4.0);
    vec3 back = reflect(-look, skin);
    vec3 sky = mix(vec3(0.86, 0.88, 0.88), vec3(0.42, 0.56, 0.72), smoothstep(0.0, 0.75, back.z));
    float glint = pow(max(dot(back, SUN), 0.0), 220.0) * 0.9;
    finish(mix(base * vec3(0.66, 0.74, 0.76), sky, clamp(mirror * 1.15 + 0.06, 0.0, 0.9)) + glint);
    return;
  }
  float u = w.x; float v = w.y; float width = w.z; float eaves = w.w;
  vec3 c = base;
  float brick = step(base.b + 0.12, base.r);
  vec2 course = vec2(u / 0.22 + floor(v / 0.075) * 0.5, v / 0.075);
  float close = 1.0 - smoothstep(0.012, 0.05, fine);
  float joint = max(step(0.9, fract(course.x)), step(0.82, fract(course.y)));
  c *= 1.0 + close * brick * (0.12 * (hash(floor(course)) - 0.5) - 0.10 * joint) ;
  c *= 0.97 + 0.06 * hash(floor(vec2(u, v) * 0.8));
  bool hall = eaves > 4.5 && width > 26.0;
  float show = 1.0 - smoothstep(0.35, 1.1, fine);
  if (hall) {
    // Sheds and halls: ribbed cladding, no windows.
    c = mix(c, vec3(dot(c, vec3(0.333))) * vec3(0.98, 1.0, 1.02), 0.65);
    c *= 1.0 - 0.10 * step(0.7, fract(u / 0.9)) * (1.0 - smoothstep(0.15, 0.5, fine));
  } else if (width > 2.6 && eaves > 2.2) {
    float columns = max(1.0, floor(width / 2.3));
    float step_ = width / columns;
    vec2 cell = vec2(floor(u / step_), floor(v / 2.75));
    vec2 q = vec2(u - (cell.x + 0.5) * step_, v - cell.y * 2.75);
    float chance = hash(cell + floor(base.rg * 97.0) + floor(width * 3.0));
    vec2 soft = vec2(max(fine * 0.6, 0.015));
    float fits = step(0.0, v) * step((cell.y + 1.0) * 2.75 - 0.55, eaves);
    bool door = cell.y < 0.5 && chance > 0.72 && what < 1.5;
    vec2 low = door ? vec2(-0.5, 0.0) : vec2(-0.58, 0.85);
    vec2 high = door ? vec2(0.5, 2.12) : vec2(0.58, 2.2);
    float there = fits * show * step(what < 1.5 ? 0.10 : 0.62, chance);
    float frame = box(q, low - 0.08, high + 0.08, soft);
    float pane = box(q, low + 0.05, high - 0.05, soft);
    float bar = door ? 0.0 : 1.0 - smoothstep(0.02, 0.03 + fine, abs(q.x));
    vec3 glass = mix(vec3(0.16, 0.19, 0.23), vec3(0.46, 0.55, 0.62), 0.25 + 0.5 * hash(cell.yx + 3.1) * (q.y / 2.2));
    vec3 leaf = mix(vec3(0.24, 0.30, 0.25), vec3(0.36, 0.22, 0.16), hash(cell + 9.0));
    c = mix(c, vec3(0.90, 0.88, 0.84), frame * there);
    c = mix(c, door ? leaf : mix(glass, vec3(0.88), bar * 0.8), pane * there);
    // The lintel's own shade.
    c *= 1.0 - 0.35 * there * box(q, vec2(low.x, high.y - 0.2), vec2(high.x, high.y - 0.02), soft);
  }
  // Under the eaves and at the foot of the wall, less sky.
  float open = 1.0 - 0.38 * smoothstep(eaves - 0.7, eaves, v) - 0.30 * (1.0 - smoothstep(0.0, 1.4, v));
  finish(lit(c, normal, open));
}`

export const TREE_VERTEX = `${COMMON}
layout(location = 0) in vec4 corner;  // direction from the crown's middle; w 1: the trunk, 2: a spray of leaves, 3: the crown behind sprays
layout(location = 1) in vec3 place;   // x, y in the tile, ground
layout(location = 2) in vec3 size;    // height, radius, chance
layout(location = 3) in vec4 tint;    // colour; needles
layout(location = 4) in vec3 spray;   // a spray's corner from there, in shares of the crown's radius
layout(location = 5) in vec2 flat_;   // and on the spray itself, -1 to 1
out vec3 n; out vec3 leaf; out vec3 card; out vec3 base; flat out vec3 kind; out vec3 at; out float rise; out float away;
float swell(vec3 d, float seed) {
  return sin(d.x * 3.1 + seed * 41.0) * sin(d.y * 2.7 + seed * 23.0) + 0.6 * sin(d.z * 5.3 + d.x * 4.1 + seed * 67.0);
}
void main() {
  vec2 xy = place.xy * side;
  float needles = step(0.5, tint.a * 255.0);
  // A shrub is soon as tall as it gets, a tree takes a generation: the
  // whole of its height at 30 years, a third of it at 5 for a tall one.
  float slow = 1.5 + 0.9 * size.x;
  float aged = age > 0.0 ? min((1.0 - exp(-age / slow)) / (1.0 - exp(-30.0 / slow)), 1.0) : 1.0;
  float height = size.x * aged; float radius = size.y * aged; float chance = size.z;
  float land = (place.z - level) * relief;
  float far = distance(eye, vec3(xy, land));
  float grown = 1.0 - smoothstep(reach.x, reach.y, far);
  vec3 d = corner.xyz;
  // Seen from afar the trunk is lost in the shade: the crown comes down to the grass.
  float low = height < 5.0 ? 0.02 : corner.w < 0.5 ? 0.04 : mix(0.17, 0.07, needles);
  vec3 p;
  card = vec3(0.0);
  if (corner.w > 0.5 && corner.w < 1.5) {
    p = vec3(d.xy * max(0.12, radius * 0.07), mix(-0.8, height * 0.55, d.z));
    n = vec3(d.xy, 0.0);
    rise = 0.0;
  } else {
    // Sprays start from the crown's own surface.
    float t = d.z * 0.5 + 0.5;
    float tiers = 0.80 + 0.20 * (1.0 - fract(t * 6.0 + chance));
    float bulge = 1.0 + (corner.w < 0.5 ? 0.24 : 0.16) * swell(d, chance);
    // A broad crown is widest under its middle; a pointed one at its foot.
    float broad = length(d.xy) * bulge * (1.0 + 0.16 * (0.4 - t));
    float pointed = pow(max(1.0 - t, 0.0), 0.8) * smoothstep(0.0, 0.10, t) * tiers * 1.1;
    vec2 way = d.xy / max(length(d.xy), 1e-4);
    p = vec3(way * mix(broad, pointed, needles) * radius, height * mix(low, mix(1.0 + 0.05 * (bulge - 1.0), 1.0, needles), t));
    n = normalize(mix(vec3(d.xy, d.z * 0.9 + 0.12), vec3(way, 0.45), needles));
    rise = t;
    if (corner.w > 1.5 && corner.w < 2.5) {
      float large = mix(1.0, 0.62, needles) * min(1.0, 3.2 / radius + 0.35);
      p += spray * vec3(radius, radius, min(radius, height * 0.4)) * large;
      card = vec3(flat_, 1.0 + fract(dot(d, vec3(17.3, 31.7, 11.9)) + chance));
    }
    if (corner.w > 2.5) {
      // Behind the leaves, the shade of the crown.
      p.xy *= 0.80; p.z = mix(height * (low + 1.0) * 0.5, p.z, 0.86);
    }
  }
  leaf = p + chance * 190.0;
  p.xy += xy;
  p.xy = mix(xy, p.xy, grown);
  p.z = land + p.z * volume * grown - (1.0 - grown);
  base = tint.rgb; kind = vec3(corner.w, needles, radius); at = p;
  away = distance(eye, p);
  gl_Position = matrix * vec4(p.xy / side, p.z, 1.0);
}`

export const TREE_FRAGMENT = `${COMMON}
in vec3 n; in vec3 leaf; in vec3 card; in vec3 base; flat in vec3 kind; in vec3 at; in float rise;
${LIGHT}
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  if (kind.x > 0.5 && kind.x < 1.5) { finish(lit(vec3(0.36, 0.30, 0.24), normalize(n), 0.6)); return; }
  vec3 normal = normalize(n);
  vec3 look = normalize(eye - at);
  float fine = length(fwidth(leaf));
  // Boughs, then leaves while they are bigger than a pixel.
  float boughs = 1.0 - smoothstep(0.35, 1.5, fine);
  float leaves = 1.0 - smoothstep(0.12, 0.5, fine);
  float scale = kind.y > 0.5 ? 1.1 : 0.8;
  // From farther still, only the large masses of the crown.
  float masses = (1.0 - boughs) * (1.0 - smoothstep(1.6, 5.0, fine));
  float a = noise(leaf * scale);
  float b = leaves > 0.0 ? noise(leaf * 4.2) : 0.5;
  // Leaves do not end on a clean line.
  float edge = dot(normal, look);
  float shade = 1.0;
  if (card.z > 0.5) {
    // One leaf, or a tuft of them, in each square of the spray.
    vec2 grid = card.xy * 3.0 + card.z * 7.0;
    vec2 square = floor(grid);
    vec2 inside = fract(grid) - 0.5 - (vec2(hash(square), hash(square + 5.0)) - 0.5) * 0.35;
    float turn = hash(square + 2.0) * 6.283;
    inside = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * inside;
    float round_ = length(card.xy);
    float blade = length(inside * vec2(1.35, 2.3 - 0.5 * card.y));
    if (round_ > 0.72 + 0.28 * hash(square + 8.0) || blade > mix(0.95, 0.62, leaves)) discard;
    shade = 0.80 + 0.45 * hash(square + 1.0);
    if (!gl_FrontFacing) shade *= 0.88;
  } else if (edge < (0.42 * a * boughs + 0.36 * b * leaves) * 0.9 - 0.02) discard;
  if (boughs > 0.0) {
    vec3 slope = vec3(noise(leaf * scale + vec3(0.5, 0, 0)), noise(leaf * scale + vec3(0, 0.5, 0)), noise(leaf * scale + vec3(0, 0, 0.5))) - a;
    normal = normalize(normal - slope * 1.6 * boughs);
  }
  if (masses > 0.0) {
    vec3 far = leaf * 0.36;
    float whole = noise(far);
    vec3 slope = vec3(noise(far + vec3(0.5, 0, 0)), noise(far + vec3(0, 0.5, 0)), noise(far + vec3(0, 0, 0.5))) - whole;
    normal = normalize(normal - slope * 1.5 * masses);
    shade *= mix(1.0, 0.60 + 0.80 * whole, masses);
  }
  float deep = shade * mix(1.0, 0.62 + 0.62 * a, boughs) * mix(1.0, 0.72 + 0.56 * b, leaves);
  float open = (0.50 + 0.55 * rise) * deep * (kind.x > 2.5 ? 0.55 : 1.0);
  vec3 c = base * mix(vec3(1.06, 1.08, 0.94), vec3(0.88, 0.96, 0.98), kind.y);
  // The sun through the leaves, on the side turned to it.
  float through = pow(max(dot(-look, SUN), 0.0), 3.0) * 0.25;
  finish(lit(c * (0.80 + 0.30 * deep), normal, open) + c * vec3(0.9, 1.0, 0.4) * through);
}`
