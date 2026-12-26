// storm: rain on the land, hour after hour. What the soil does not drink runs
// from cell to cell and down the streams.
//
// The water moves by the local inertial form of the shallow water equations
// (Bates, Horritt and Fewtrell, 2010) with friction by Manning, over the land
// and along the streams, which are narrower than a cell (Neal, Schumann and
// Bates, 2012). Every drop is counted: what fell and came in is what the soil
// drank, what left and what is there, and the difference is printed.
//
// Reads   ground.raw bed.raw width.raw pipe.raw upstream.raw below.raw links.raw (channels.c)
//         cover.raw    8 bits a cell: its class
//         canal.raw    1 where a canal runs (channels.c); with the water
//                      around it (class `water_class`), it takes all that comes
//         hold.raw     32-bit mm a cell keeps before any of it runs (optional), of
//                      which `hold_free` is still empty when the storm begins
//         works.raw    the brooks with dead wood in them (plan.c), read with
//                      the parameter `brook_roughness`
//         classes.txt  class, what its soil drinks (mm/h), what it can still
//                      hold (mm), its roughness (Manning), what it lets
//                      down once full (mm/h; else `percolation_mm_h`). Water thinner than
//                      `thin_m` goes through the grass, not over it: up to `thin_rougher` times as rough
//         rain.txt     gauges, hours; then x y (metres from the north-west
//                      corner) and mm for each hour
//         inflows.txt  entries, gauges, hours; cell, km², gauge for each
//                      entry; then m³/s for each km² and hour, by gauge
//         sites.txt    where the flow is measured (channels.c)
// Writes  levels.raw   each hour, the water of each cell: 16 bits, 0 = dry,
//                      else its level over the ground in mm + ZERO
//         deepest.raw  32-bit metres, the most each cell had over its ground
//         flows.txt    m³/s at each site, one line an hour (its mean)
//         peaks.txt    the most each site saw, a mean of ten minutes (m³/s): a brook's flood may
//                      be over within the hour
#include "common.h"
#include <omp.h>

// A cell that keeps more than this is a pond (mm).
#define SEEN 100
// A stream gives way to the water gathering behind it, and holds back from
// where it gathers ahead: without it false waves settle in a steep stream,
// one cell high, the next one low (de Almeida et al., 2012: this is their theta of 0.6).
#define EASED 0.2f
enum { BLOCK = 32, SINK = 255, ZERO = 10000, CANAL_REACH = 4, BROOK = 4 };
// Under this, water does not run (m).
#define FILM 1e-4f
// A quarry deeper than this changes nothing to how fast the rest runs (m).
#define DEEP 2.5f
// The slope of the streams and of the land where they leave the grid.
#define WAY_OUT 0.0015f
#define LAND_OUT 0.005f

static int cols, rows, blocks;
static float cell, thin = 0.1f, thinner = 0;

// Cube root, close enough and quick on many values at once.
static inline float root3(float x) {
  union { float f; uint32_t i; } u = { x };
  u.i = u.i / 3 + 709921077u;
  float y = u.f;
  y = y * (2.f / 3) + x / (3 * y * y);
  return y * (2.f / 3) + x / (3 * y * y);
}

// The flow through one side of a cell after `step` seconds (m² a second).
static inline float across(float flow, float ground_a, float ground_b, float depth_a, float depth_b, float rough, float step) {
  float a = ground_a + depth_a, b = ground_b + depth_b;
  float depth = fmaxf(a, b) - fmaxf(ground_a, ground_b);
  float wet = depth > FILM ? 1.f : 0.f;
  depth = depth > FILM ? fminf(depth, DEEP) : 1.f;
  float grass = 1 + thinner * fmaxf(0.f, 1 - depth / thin);
  rough *= grass * grass;
  float next = (flow - GRAVITY * depth * step * (b - a) / cell) / (1 + GRAVITY * step * rough * fabsf(flow) / (depth * depth * root3(depth)));
  float limit = depth * sqrtf(GRAVITY * depth);
  return fminf(fmaxf(next, -limit), limit) * wet;
}

// How much of what wants to leave each cell of a row is really there.
static void ration(int r, const uint8_t *awake, const float *east, const float *south, const float *depth, float *part, float share) {
  if (!r) return;
  const float *e = east + r * cols, *s = south + r * cols, *n = s - cols, *d = depth + r * cols;
  float *p = part + r * cols;
  for (int k = 0; k < blocks; k++) {
    if (!awake[r * blocks + k]) continue;
    #pragma omp simd
    for (int c = k * BLOCK; c < k * BLOCK + BLOCK; c++) {
      float leaving = (fmaxf(e[c], 0) + fmaxf(-e[c - 1], 0) + fmaxf(s[c], 0) + fmaxf(-n[c], 0)) * share;
      p[c] = leaving > d[c] ? d[c] / (leaving + 1e-12f) : 1.f;
    }
  }
}

static FILE *reading(const char *name) {
  FILE *file = fopen(name, "r");
  if (!file) die("cannot read", name);
  return file;
}
static double number(FILE *file, const char *name) {
  double value;
  if (fscanf(file, "%lf", &value) != 1) die("cannot read", name);
  return value;
}

int main(void) {
  cell = parameter("cell", 10);
  // Rows are worked 32 cells at a time: the last ones are padded.
  const int wide = parameter("cols", NAN);
  rows = parameter("rows", NAN);
  blocks = (wide + BLOCK - 1) / BLOCK;
  cols = blocks * BLOCK;
  const int cells = cols * rows, hours = parameter("hours", NAN);
  const float seep = parameter("percolation_mm_h", 0.5), stream_rough = parameter("stream_roughness", 0.04);
  omp_set_num_threads((int)parameter("threads", 2));
  thin = parameter("thin_m", 0.1); thinner = parameter("thin_rougher", 1) - 1;

  #define GRID(name, type, missing) ({ \
    type *small = load(name, (size_t)wide * rows * sizeof(type)), *large = need((size_t)cells * sizeof(type)); \
    for (int i = 0; i < cells; i++) large[i] = i % cols < wide ? small[i / cols * wide + i % cols] : (type)(missing); \
    free(small); large; })
  float *ground = GRID("ground.raw", float, 0), *bed = GRID("bed.raw", float, NOWHERE), *width = GRID("width.raw", float, 0), *pipe = GRID("pipe.raw", float, NOWHERE), *upstream = GRID("upstream.raw", float, 0);
  int *below = GRID("below.raw", int, -1);
  // Nothing is worked out on the outermost cells: they count as unknown.
  for (int i = 0; i < cells; i++) if (i % cols == 0 || i % cols >= wide - 1 || i / cols == 0 || i / cols == rows - 1) ground[i] = 0;
  uint8_t *cover = GRID("cover.raw", uint8_t, 0);
  uint8_t *canal = GRID("canal.raw", uint8_t, 0);
  const int water_class = parameter("water_class", -1);
  for (int i = 0; i < cells; i++) {
    if (!canal[i]) continue;
    for (int r = most(i / cols - CANAL_REACH, 0); r <= least(i / cols + CANAL_REACH, rows - 1); r++)
      for (int c = most(i % cols - CANAL_REACH, 0); c <= least(i % cols + CANAL_REACH, cols - 1); c++) {
        // Not the water of a stream that runs beside it, or under it.
        int own = 0;
        for (int b = most(r - 1, 0); b <= least(r + 1, rows - 1); b++)
          for (int a = most(c - 1, 0); a <= least(c + 1, cols - 1); a++) own |= bed[b * cols + a] < NOWHERE && (canal[r * cols + c] ? b == r && a == c : 1);
        if (!own && (canal[r * cols + c] || cover[r * cols + c] == water_class)) cover[r * cols + c] = SINK;
      }
  }
  #define PLACE(i) ((i) / wide * cols + (i) % wide)

  // --- The soils ---
  float rate[256] = { 0 }, room[256] = { 0 }, rough[256], deeper[256];
  for (int k = 0; k < 256; k++) { rough[k] = 0.05f; deeper[k] = seep; }
  FILE *file = reading("classes.txt");
  int class;
  char line[200];
  while (fgets(line, sizeof line, file)) {
    float drinks, holds, manning, lets = seep;
    if (sscanf(line, "%d %f %f %f %f", &class, &drinks, &holds, &manning, &lets) < 4) continue;
    class &= 255; rate[class] = drinks; room[class] = holds; rough[class] = manning; deeper[class] = lets;
  }
  fclose(file);
  // `room_`: what a cell that is a pond could keep at the start (m), so that it is seen filling.
  float *hold = NULL, *room_ = NULL;
  if ((file = fopen("hold.raw", "rb"))) {
    fclose(file);
    hold = GRID("hold.raw", float, 0);
    const float empty = fmaxf(parameter("hold_free", 1), 1e-3f);
    for (int i = 0; i < cells; i++) hold[i] *= empty;
    room_ = need((size_t)cells * 4);
    for (int i = 0; i < cells; i++) room_[i] = hold[i] > SEEN ? hold[i] * 1e-3f / empty : 0;
  }
  float *left = need((size_t)cells * 4), *friction = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) { left[i] = room[cover[i]]; friction[i] = rough[cover[i]] * rough[cover[i]] / 2; }

  // --- The rain: each cell hears the gauges by the square of their distance. ---
  file = reading("rain.txt");
  const int rain_gauges = number(file, "rain.txt"), rain_hours = number(file, "rain.txt");
  float *gauge_x = need(rain_gauges * 4), *gauge_y = need(rain_gauges * 4), *rain = need((size_t)rain_gauges * rain_hours * 4);
  for (int g = 0; g < rain_gauges; g++) {
    gauge_x[g] = number(file, "rain.txt");
    gauge_y[g] = number(file, "rain.txt");
    for (int h = 0; h < rain_hours; h++) rain[g * rain_hours + h] = number(file, "rain.txt");
  }
  fclose(file);
  // One weight a gauge for each block of cells of a row, every BLOCK rows.
  const int bands = rows / BLOCK + 1;
  float *weights = need((size_t)bands * blocks * rain_gauges * 4), *falling = need((size_t)bands * blocks * 4);
  for (int j = 0; j < bands * blocks; j++) {
    float x = (j % blocks + 0.5f) * BLOCK * cell, y = (j / blocks + 0.5f) * BLOCK * cell, sum = 0;
    for (int g = 0; g < rain_gauges; g++) sum += weights[j * rain_gauges + g] = 1 / ((x - gauge_x[g]) * (x - gauge_x[g]) + (y - gauge_y[g]) * (y - gauge_y[g]) + 1e4f);
    for (int g = 0; g < rain_gauges; g++) weights[j * rain_gauges + g] /= sum;
  }

  // --- What the streams bring from outside ---
  file = reading("inflows.txt");
  const int entries = number(file, "inflows.txt"), flow_gauges = number(file, "inflows.txt"), flow_hours = number(file, "inflows.txt");
  int *entry = need((size_t)entries * 4), *heard = need((size_t)entries * 4);
  float *drained = need((size_t)entries * 4), *flow = need((size_t)flow_gauges * flow_hours * 4);
  for (int k = 0; k < entries; k++) {
    int i = number(file, "inflows.txt");
    entry[k] = PLACE(i);
    drained[k] = number(file, "inflows.txt");
    heard[k] = number(file, "inflows.txt");
  }
  for (int k = 0; k < flow_gauges * flow_hours; k++) flow[k] = number(file, "inflows.txt");
  fclose(file);

  // --- The streams ---
  if (!(file = fopen("links.raw", "rb"))) die("cannot read", "links.raw");
  int links;
  if (fread(&links, 4, 1, file) != 1) die("cannot read", "links.raw");
  int *from = need((size_t)links * 4), *to = need((size_t)links * 4);
  float *length = need((size_t)links * 4);
  if (fread(from, 4, links, file) + fread(to, 4, links, file) + fread(length, 4, links, file) != (size_t)links * 3) die("cannot read", "links.raw");
  fclose(file);
  int *stream_of = need((size_t)cells * 4), *place = need((size_t)cells * 4), streams = 0;
  for (int i = 0; i < cells; i++) {
    stream_of[i] = -1;
    if (bed[i] < NOWHERE && ground[i] > 0) { place[streams] = i; stream_of[i] = streams++; }
  }
  // Dead wood in a brook slows it.
  const float wooded = parameter("brook_roughness", 0);
  uint8_t *works = wooded > 0 ? GRID("works.raw", uint8_t, 0) : NULL;
  // `share_`: the part of its cell a stream covers; `full`: the water it holds up to its banks, as metres over the cell.
  float *bottom = need(streams * 4), *bank = need(streams * 4), *wide_of = need(streams * 4), *share_ = need(streams * 4), *full = need(streams * 4);
  // `gathers`: what comes in by its links less what leaves by them (m³/s).
  float *inside = need(streams * 4), *surface = need(streams * 4), *water = need(streams * 4), *gathers = need(streams * 4);
  for (int k = 0; k < streams; k++) {
    int i = place[k];
    bottom[k] = bed[i]; bank[k] = ground[i]; wide_of[k] = width[i];
    share_[k] = width[i] / cell; full[k] = (bank[k] - bottom[k]) * share_[k];
  }
  float *sill = need((size_t)links * 4), *roof = need((size_t)links * 4), *narrow = need((size_t)links * 4), *along = need((size_t)links * 4), *moved = need((size_t)links * 4), *slowed = need((size_t)links * 4);
  int *touch = need((size_t)(streams + 2) * 4), *link_of = need((size_t)links * 8);
  int kept_links = 0;
  for (int k = 0; k < links; k++) {
    int a = PLACE(from[k]), b = PLACE(to[k]);
    if (stream_of[a] < 0 || stream_of[b] < 0) continue;
    from[kept_links] = a; to[kept_links] = b; length[kept_links++] = length[k];
  }
  links = kept_links;
  for (int k = 0; k < links; k++) {
    int a = from[k], b = to[k];
    roof[k] = fminf(pipe[a], pipe[b]);
    const float manning = works && (works[a] == BROOK || works[b] == BROOK) ? wooded : stream_rough;
    slowed[k] = manning * manning;
    a = from[k] = stream_of[a];
    b = to[k] = stream_of[b];
    sill[k] = fmaxf(bottom[a], bottom[b]);
    narrow[k] = fminf(wide_of[a], wide_of[b]);
    touch[a + 2]++;
    touch[b + 2]++;
  }
  for (int k = 0; k < streams; k++) touch[k + 2] += touch[k + 1];
  for (int k = 0; k < links; k++) { link_of[touch[from[k] + 1]++] = 2 * k; link_of[touch[to[k] + 1]++] = 2 * k + 1; }

  // What comes in by a cell left out comes in by the nearest stream.
  for (int k = 0; k < entries; k++) {
    if (stream_of[entry[k]] >= 0) continue;
    int nearest = -1;
    float best = 1e9;
    for (int j = 0; j < streams; j++) {
      float away = hypotf(place[j] % cols - entry[k] % cols, place[j] / cols - entry[k] / cols);
      if (away < best) { best = away; nearest = place[j]; }
    }
    if (best * cell <= 100) entry[k] = nearest;
    else drained[k] = 0;
  }

  // --- The ways out: the edge of the grid and of the survey, the canals,
  // whose level is held by their locks, and the streams that end in them. ---
  int *exit_ = need((size_t)cells * 4), exits = 0;
  uint8_t *kind = need(cells);
  enum { NONE, EDGE, CLOSED, CANAL, MOUTH };
  for (int i = 0; i < cells; i++) {
    if (ground[i] <= 0) continue;
    int c = i % cols, r = i / cols;
    int edge = ground[i - 1] <= 0 || ground[i + 1] <= 0 || ground[i - cols] <= 0 || ground[i + cols] <= 0;
    int own = stream_of[i], meets = own < 0 ? 0 : touch[own + 1] - touch[own], one = meets ? link_of[touch[own]] : -1;
    // One that only runs along the edge, or comes back beyond a gap, goes on.
    // A ditch that leads to a stream has no way out at its other end.
    int goes_on = meets > 1 || (own >= 0 && below[i] >= 0) || (one >= 0 && far(place[from[one >> 1]], place[to[one >> 1]], cols));
    if (own >= 0 && mouth(canal, i, meets, cols, rows) && bottom[one & 1 ? from[one >> 1] : to[one >> 1]] >= bottom[own]) kind[i] = MOUTH;
    else if (cover[i] == SINK) kind[i] = CANAL;
    else if (edge) {
      kind[i] = goes_on ? CLOSED : EDGE;
      // Where a stream comes in, it does not go back out.
      if (own >= 0)
        for (int k = 0; k < entries; k++) if (entrance(drained[k], hypotf(entry[k] % cols - c, entry[k] / cols - r) * cell, upstream[i])) kind[i] = CLOSED;
    }
    if (kind[i]) exit_[exits++] = i;
  }
  // No water goes where nothing is known.
  for (int i = 0; i < cells; i++) if (ground[i] <= 0) ground[i] = 9999;

  // --- Where the flow is measured: a line across the valley. ---
  enum { SITES = 32, SIDES = 1024 };
  static int side[SITES][SIDES], sides[SITES];
  static float sign[SITES][SIDES];
  double passed[SITES] = { 0 }, lately[SITES] = { 0 }, peak[SITES] = { 0 };
  int sites = 0, at;
  double land, dx, dy;
  const float reach = parameter("site_reach", 250);
  file = reading("sites.txt");
  while (sites < SITES && fscanf(file, "%d %lf %lf %lf", &at, &land, &dx, &dy) == 4) {
    int s = sites++;
    if (at < 0) continue;
    at = PLACE(at);
    #define AHEAD(i) ((((i) % cols - at % cols) * dx + ((i) / cols - at / cols) * dy) * cell)
    #define ASIDE(i) (fabs(((i) / cols - at / cols) * dx - ((i) % cols - at % cols) * dy) * cell)
    int span = reach / cell + 1;
    for (int r = most(at / cols - span, 0); r < least(at / cols + span, rows - 1); r++)
      for (int c = most(at % cols - span, 0); c < least(at % cols + span, cols - 1); c++) {
        int i = r * cols + c;
        if (ASIDE(i) > reach) continue;
        for (int south = 0; south < 2; south++) {
          int behind = AHEAD(i) < 0;
          if (behind == (AHEAD(south ? i + cols : i + 1) < 0) || sides[s] == SIDES) continue;
          side[s][sides[s]] = 2 * i + south;
          sign[s][sides[s]++] = behind ? 1 : -1;
        }
      }
    for (int k = 0; k < links; k++) {
      int a = place[from[k]], b = place[to[k]];
      if (ASIDE(a) > reach || fabs(AHEAD(a)) > 3 * cell || (AHEAD(a) < 0) == (AHEAD(b) < 0) || sides[s] == SIDES) continue;
      side[s][sides[s]] = -1 - k;
      sign[s][sides[s]++] = AHEAD(a) < 0 ? 1 : -1;
    }
  }
  fclose(file);

  // --- The storm ---
  float *depth = need((size_t)cells * 4), *east = need((size_t)cells * 4), *south = need((size_t)cells * 4), *part = need((size_t)cells * 4), *deepest = need((size_t)cells * 4);
  uint8_t *stirs = need((size_t)rows * blocks), *awake = need((size_t)rows * blocks);
  uint16_t *level = need((size_t)wide * rows * 2);
  for (int i = 0; i < cells; i++) part[i] = 1;
  FILE *levels = fopen("levels.raw", "wb"), *flows = fopen("flows.txt", "w");
  if (!levels || !flows) die("cannot write", "levels.raw");
  double time = 0, minute = 0, since = 0, fell = 0, came = 0, drank = 0, out = 0, held = 0;
  long steps = 0;
  float step = 1;
  const float metres = cell * cell;

  for (int hour = 1; hour <= hours; hour++) {
    while (time < hour * 3600.0) {
      int h = (int)(time / 3600);
      if (time >= minute) {
        // Every minute: the rain, and what the soil drinks of it.
        const float share = 60 / 3.6e6f;
        for (int j = 0; j < bands * blocks; j++) {
          falling[j] = 0;
          for (int g = 0; g < rain_gauges; g++) falling[j] += weights[j * rain_gauges + g] * rain[g * rain_hours + least(h, rain_hours - 1)] * share;
        }
        double rained = 0, soaked = 0, kept = 0;
        #pragma omp parallel for reduction(+ : rained, soaked, kept) schedule(static)
        for (int r = 0; r < rows; r++)
          for (int k = 0; k < blocks; k++) {
            const float drop = falling[r / BLOCK * blocks + k];
            float most_ = 0;
            for (int i = r * cols + k * BLOCK; i < r * cols + (k + 1) * BLOCK; i++) {
              if (ground[i] > 9000) continue;
              depth[i] += drop;
              rained += drop;
              if (stream_of[i] < 0 && cover[i] != SINK) {
                if (hold && hold[i] > 0) { float in = fminf(depth[i], hold[i] * 1e-3f); depth[i] -= in; hold[i] -= in * 1e3f; kept += in; }
                float in = fminf(depth[i], left[i] > 0 ? fminf(rate[cover[i]] * share, left[i] * 1e-3f) : rate[cover[i]] > 0 ? deeper[cover[i]] * share : 0);
                depth[i] -= in;
                left[i] = fmaxf(0, left[i] - in * 1e3f);
                soaked += in;
              }
              if (depth[i] > most_) most_ = depth[i];
            }
            stirs[r * blocks + k] = most_ > FILM;
          }
        fell += rained;
        drank += soaked;
        held += kept;
        minute += 60;
      }

      const float between = time / 3600 - h;
      for (int k = 0; k < entries; k++) {
        const float *series = flow + heard[k] * flow_hours;
        float more = (series[least(h, flow_hours - 1)] * (1 - between) + series[least(h + 1, flow_hours - 1)] * between) * drained[k] * step / metres;
        int stream = stream_of[entry[k]];
        if (stream >= 0) inside[stream] += more / share_[stream];
        else { depth[entry[k]] += more; stirs[entry[k] / cols * blocks + entry[k] % cols / BLOCK] = 1; }
        came += more;
      }

      // Over the land. Blocks where nothing moves, nor next to them, are left alone.
      const float share = step / cell;
      float highest = 0;
      #pragma omp parallel reduction(max : highest)
      {
        const int me = omp_get_thread_num(), all = omp_get_num_threads(), top = (int64_t)rows * me / all, end = (int64_t)rows * (me + 1) / all;
        for (int r = top; r < end; r++) {
          float *e = east + r * cols, *s = south + r * cols;
          const float *d = depth + r * cols, *g = ground + r * cols, *f = friction + r * cols;
          for (int k = 0; k < blocks; k++) {
            const int b = r * blocks + k, start = k * BLOCK, stop = start + BLOCK;
            if (!(stirs[b] || (k && stirs[b - 1]) || (k < blocks - 1 && stirs[b + 1]) || (r && stirs[b - blocks]) || (r < rows - 1 && stirs[b + blocks]))) {
              if (awake[b]) {
                memset(e + start, 0, BLOCK * 4);
                memset(s + start, 0, BLOCK * 4);
                for (int c = start; c < stop; c++) part[r * cols + c] = 1;
              }
              awake[b] = 0;
              continue;
            }
            awake[b] = 1;
            const int last = stop < cols ? stop : cols - 1;
            #pragma omp simd
            for (int c = start; c < last; c++) e[c] = across(e[c], g[c], g[c + 1], d[c], d[c + 1], f[c] + f[c + 1], step);
            if (r == rows - 1) continue;
            #pragma omp simd
            for (int c = start; c < stop; c++) s[c] = across(s[c], g[c], g[c + cols], d[c], d[c + cols], f[c] + f[c + cols], step);
          }
          if (r > top) ration(r, awake, east, south, depth, part, share);
        }
        #pragma omp barrier
        ration(top, awake, east, south, depth, part, share);
        #pragma omp barrier
        for (int r = most(top, 1); r < least(end, rows - 1); r++) {
          const float *e = east + r * cols, *s = south + r * cols, *p = part + r * cols;
          float *d = depth + r * cols;
          for (int k = 0; k < blocks; k++) {
            if (!awake[r * blocks + k]) continue;
            float high = 0, fast = 0;
            #pragma omp simd reduction(max : high, fast)
            for (int c = most(k * BLOCK, 1); c < least((k + 1) * BLOCK, cols - 1); c++) {
              float in = e[c - 1] * (e[c - 1] > 0 ? p[c - 1] : p[c]) + s[c - cols] * (s[c - cols] > 0 ? p[c - cols] : p[c]);
              float off = e[c] * (e[c] > 0 ? p[c] : p[c + 1]) + s[c] * (s[c] > 0 ? p[c] : p[c + cols]);
              float now = fmaxf(0, d[c] + (in - off) * share);
              d[c] = now;
              high = fmaxf(high, now);
              fast = fmaxf(fast, fmaxf(fabsf(e[c]), fabsf(s[c])));
            }
            // A still pool sleeps until rain or a neighbour wakes it.
            stirs[r * blocks + k] = high > FILM && fast > 2e-6f;
            highest = fmaxf(highest, high);
          }
        }
      }

      // Down the streams: each takes the water standing on its cell, leads
      // it, and gives back what goes over its banks.
      for (int k = 0; k < streams; k++) {
        water[k] = depth[place[k]] + inside[k] * share_[k];
        surface[k] = water[k] <= full[k] ? bottom[k] + water[k] / share_[k] : bank[k] + water[k] - full[k];
      }
      float running = 0;
      for (int k = 0; k < links; k++) running = fmaxf(running, fminf(fmaxf(surface[from[k]], surface[to[k]]) - sill[k], roof[k]));
      const int turns = most(1, (int)ceilf(step * sqrtf(GRAVITY * running) / (0.7f * cell)));
      const float turn = step / turns, rub = GRAVITY * turn;
      #pragma omp parallel
      for (int u = 0; u < turns; u++) {
        #pragma omp for simd schedule(static)
        for (int k = 0; k < links; k++) {
          float a = surface[from[k]], b = surface[to[k]], high = fmaxf(a, b) - sill[k], wet = high > 1e-3f ? 1.f : 0.f;
          high = fminf(high > 1e-3f ? high : 1.f, roof[k]);
          float radius = narrow[k] * high / (narrow[k] + 2 * high), limit = high * sqrtf(GRAVITY * high);
          float q = (along[k] + EASED * (gathers[from[k]] - gathers[to[k]]) / narrow[k] - GRAVITY * high * turn * (b - a) / length[k]) / (1 + rub * slowed[k] * fabsf(along[k]) / (high * radius * root3(radius)));
          q = fminf(fmaxf(q, -limit), limit) * wet;
          float goes = q * narrow[k] * turn / metres, there = (q > 0 ? water[from[k]] : water[to[k]]) * 0.45f;
          float some = fabsf(goes) > there ? there / (fabsf(goes) + 1e-20f) : 1.f;
          along[k] = q * some;
          moved[k] = goes * some;
        }
        #pragma omp for schedule(static)
        for (int k = 0; k < streams; k++) {
          float more = 0;
          for (int j = touch[k]; j < touch[k + 1]; j++) more += link_of[j] & 1 ? moved[link_of[j] >> 1] : -moved[link_of[j] >> 1];
          water[k] += more;
          gathers[k] = more * metres / turn;
          surface[k] = water[k] <= full[k] ? bottom[k] + water[k] / share_[k] : bank[k] + water[k] - full[k];
        }
      }
      for (int k = 0; k < streams; k++) {
        const int i = place[k];
        inside[k] = fminf(water[k], full[k]) / share_[k];
        depth[i] = fmaxf(0, water[k] - full[k]);
        if (depth[i] > FILM) stirs[i / cols * blocks + i % cols / BLOCK] = 1;
      }

      for (int k = 0; k < exits; k++) {
        const int i = exit_[k], stream = stream_of[i];
        if (kind[i] == CANAL) { out += depth[i]; depth[i] = 0; continue; }
        if (stream >= 0 && inside[stream] > 0 && (kind[i] == EDGE || kind[i] == MOUTH)) {
          float high = inside[stream] + depth[i], w = wide_of[stream], radius = w * high / (w + 2 * high);
          float goes = fminf(inside[stream] * share_[stream] / 2, high * w * cbrtf(radius * radius) * sqrtf(WAY_OUT) / stream_rough * step / metres);
          inside[stream] -= goes / share_[stream];
          out += goes;
        }
        if (depth[i] > 0) {
          float goes = fminf(depth[i] * 0.9f, depth[i] * cbrtf(depth[i] * depth[i]) * sqrtf(LAND_OUT) / rough[cover[i]] * step / cell);
          depth[i] -= goes;
          out += goes;
        }
      }

      for (int s = 0; s < sites; s++) {
        double q = 0;
        for (int k = 0; k < sides[s]; k++) {
          int j = side[s][k];
          q += sign[s][k] * (j < 0 ? along[-1 - j] * narrow[-1 - j] : (j & 1 ? south : east)[j >> 1] * cell);
        }
        passed[s] += q * step;
        lately[s] += q * step;
      }
      if (!(steps++ & 31)) {
        #pragma omp parallel for schedule(static)
        for (int i = 0; i < cells; i++) deepest[i] = fmaxf(deepest[i], depth[i]);
      }
      time += step;
      if (time - since >= 600) {
        for (int s = 0; s < sites; s++) { peak[s] = fmax(peak[s], lately[s] / (time - since)); lately[s] = 0; }
        since = time;
      }
      step = fminf(5, 0.7f * cell / sqrtf(GRAVITY * fminf(fmaxf(highest, 0.05f), DEEP)));
    }

    double there = 0;
    memset(level, 0, (size_t)wide * rows * 2);
    for (int i = 0; i < cells; i++) {
      if (ground[i] > 9000) continue;
      int stream = stream_of[i];
      float over = stream >= 0 && depth[i] <= 0 ? bottom[stream] + inside[stream] - bank[stream] : depth[i];
      there += depth[i] + (stream >= 0 ? inside[stream] * share_[stream] : 0);
      if (room_ && room_[i] > 0) { over += room_[i] - hold[i] * 1e-3f; deepest[i] = fmaxf(deepest[i], over); }
      if (stream >= 0 ? inside[stream] > 0.02f : over > 0.0005f) level[i / cols * wide + i % cols] = (uint16_t)fminf(fmaxf(ZERO + over * 1000, 1), 65535);
    }
    if (fwrite(level, 2, (size_t)wide * rows, levels) != (size_t)wide * rows) die("cannot write", "levels.raw");
    for (int s = 0; s < sites; s++) { fprintf(flows, "%.3f%c", passed[s] / 3600, s == sites - 1 ? '\n' : ' '); passed[s] = 0; }
    // Millions of m³, and how far the count is off.
    const double m = metres / 1e6;
    printf("{\"hour\":%d,\"steps\":%ld,\"rain\":%.4f,\"inflow\":%.4f,\"soil\":%.4f,\"held\":%.4f,\"out\":%.4f,\"there\":%.4f,\"off\":%.5f}\n", hour, steps, fell * m, came * m, drank * m, held * m, out * m, there * m,
           (fell + came - drank - held - out - there) * m);
    fflush(stdout);
    fflush(flows);
  }
  fclose(levels);
  fclose(flows);
  FILE *peaks = fopen("peaks.txt", "w");
  if (!peaks) die("cannot write", "peaks.txt");
  for (int s = 0; s < sites; s++) fprintf(peaks, "%.4f\n", peak[s]);
  fclose(peaks);
  float *result = need((size_t)wide * rows * 4);
  for (int i = 0; i < wide * rows; i++) result[i] = deepest[PLACE(i)];
  save("deepest.raw", result, (size_t)wide * rows * 4);
  return 0;
}
