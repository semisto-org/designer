// channels: from the land at 1 m and the map of the streams, the grid the
// storm runs on: the land of each cell, the streams dug into it, the land
// upstream of each point, and where water comes in from outside.
//
// Reads   land.raw    16-bit heights at 1 m, 2 cm a unit, 0 = no survey
//         wide.raw    32-bit heights of the wider surroundings
//         streams.txt one stream a line: width (m, 0 = not known), pipe (1 =
//                     underground), canal (0/1), points, then x y x y…
//         gauges.txt  the river gauges: x y catchment (km²)
// Writes  ground.raw bed.raw width.raw pipe.raw upstream.raw canal.raw below.raw links.raw entries.txt sites.txt
//         below.raw: the cell each stream cell runs to (32-bit, -1: none)
//
// Streams narrower than a cell keep their own width and bed inside it (Neal,
// Schumann and Bates, 2012). Their bed is the water's level the day the
// survey flew: the storm's water comes on top of the usual flow.
#include "common.h"

typedef struct { float level; int cell; } Step;
typedef struct { Step *steps; int count, room; } Heap;

static void push(Heap *heap, float level, int cell) {
  if (heap->count == heap->room) {
    heap->room = heap->room ? heap->room * 2 : 4096;
    heap->steps = realloc(heap->steps, heap->room * sizeof(Step));
    if (!heap->steps) die("no memory", "");
  }
  int k = heap->count++;
  while (k) {
    int up = (k - 1) / 2;
    if (heap->steps[up].level <= level) break;
    heap->steps[k] = heap->steps[up];
    k = up;
  }
  heap->steps[k] = (Step){ level, cell };
}

static Step pop(Heap *heap) {
  Step top = heap->steps[0], last = heap->steps[--heap->count];
  int k = 0;
  for (;;) {
    int low = 2 * k + 1;
    if (low >= heap->count) break;
    if (low + 1 < heap->count && heap->steps[low + 1].level < heap->steps[low].level) low++;
    if (heap->steps[low].level >= last.level) break;
    heap->steps[k] = heap->steps[low];
    k = low;
  }
  if (heap->count) heap->steps[k] = last;
  return top;
}

static float *order_by;
static int by_level(const void *a, const void *b) {
  float x = order_by[*(const int *)a], y = order_by[*(const int *)b];
  return (x > y) - (x < y);
}
static int by_key(const void *a, const void *b) {
  int64_t x = *(const int64_t *)a, y = *(const int64_t *)b;
  return (x > y) - (x < y);
}

// Where each stream cell leads: `next` from `first[i]` to `first[i + 1]`.
typedef struct { int *first, *next; } Ways;

static Ways lead_to(const int64_t *link, int links, int cells) {
  Ways ways = { need((size_t)(cells + 2) * 4), need((size_t)links * 8) };
  for (int k = 0; k < links; k++) { ways.first[link[k] / cells + 2]++; ways.first[link[k] % cells + 2]++; }
  for (int i = 0; i < cells; i++) ways.first[i + 2] += ways.first[i + 1];
  for (int k = 0; k < links; k++) {
    int a = (int)(link[k] / cells), b = (int)(link[k] % cells);
    ways.next[ways.first[a + 1]++] = b;
    ways.next[ways.first[b + 1]++] = a;
  }
  return ways;
}

// How deep a stream is dug into the coarse land, so that it leads its water.
#define CARVE 30
// How far a gauge or an entry may be from the stream it belongs to (cells).
#define NEAR 6
// A stream may be out of the survey for this long (m, as the crow flies).
#define BRIDGED 2500
// Ditches narrower than this on the map (m) may end anywhere.
#define BROOK 2
// How many cells of a stream tell which way it runs.
#define WALKED 100
// Land outside that sends less than this inside counts for nothing (km²).
#define SMALL 0.04

enum { STREAM = 1, KEPT_LEVEL };
enum { IN = 1, OUT };

int main(void) {
  const double west = parameter("west", NAN), north = parameter("north", NAN);
  const int fine_cols = parameter("fine_cols", NAN), fine_rows = parameter("fine_rows", NAN);
  const int cell = parameter("cell", 10), cols = fine_cols / cell, rows = fine_rows / cell, cells = cols * rows;
  const double wide_west = parameter("wide_west", NAN), wide_north = parameter("wide_north", NAN), wide_cell = parameter("wide_cell", NAN);
  const int wide_cols = parameter("wide_cols", NAN), wide_rows = parameter("wide_rows", NAN), wide_cells = wide_cols * wide_rows;

  uint16_t *fine = load("land.raw", (size_t)fine_cols * fine_rows * 2);
  float *wide = load("wide.raw", (size_t)wide_cells * 4);

  // --- The land: the mean of each cell, 0 without survey. ---
  float *ground = need((size_t)cells * 4);
  for (int r = 0; r < rows; r++)
    for (int c = 0; c < cols; c++) {
      double sum = 0;
      int known = 0;
      for (int b = 0; b < cell; b++)
        for (int a = 0; a < cell; a++) {
          uint16_t height = fine[(size_t)(r * cell + b) * fine_cols + c * cell + a];
          if (height) { sum += height; known++; }
        }
      if (known * 2 >= cell * cell) ground[r * cols + c] = (float)(sum / known * 0.02);
    }

  // A hole of the survey with land all around is still water (quarries,
  // ponds): it lies as low as the lowest of its rim.
  int *hole = need((size_t)cells * 4);
  uint8_t *outside = need(cells);
  int queue = 0;
  for (int pass = 0; pass < 2; pass++)
    for (int start = 0; start < cells; start++) {
      if (ground[start] > 0 || outside[start]) continue;
      if (!pass && start % cols && start / cols && start % cols < cols - 1 && start / cols < rows - 1) continue;
      float rim = NOWHERE;
      queue = 0;
      hole[queue++] = start;
      outside[start] = 1;
      for (int at = 0; at < queue; at++)
        for (int side = 0; side < 4; side++) {
          int c = hole[at] % cols + (side == 0) - (side == 1), r = hole[at] / cols + (side == 2) - (side == 3), j = r * cols + c;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          if (ground[j] > 0) rim = fminf(rim, ground[j]);
          else if (!outside[j]) { outside[j] = 1; hole[queue++] = j; }
        }
      if (pass) for (int at = 0; at < queue; at++) ground[hole[at]] = rim;
    }
  free(hole);
  free(outside);

  // --- The streams, walked metre by metre. ---
  float *bed = need((size_t)cells * 4), *width = need((size_t)cells * 4), *pipe = need((size_t)cells * 4);
  uint8_t *canal = need(cells), *lead = need(wide_cells);
  for (int i = 0; i < cells; i++) { bed[i] = NOWHERE; pipe[i] = NOWHERE; }
  int room = 1 << 16, links = 0;
  int64_t *link = need((size_t)room * 8);

  FILE *streams = fopen("streams.txt", "r");
  if (!streams) die("cannot read", "streams.txt");
  float wide_enough;
  int buried, is_canal, points;
  while (fscanf(streams, "%f %d %d %d", &wide_enough, &buried, &is_canal, &points) == 4) {
    double px = 0, py = 0;
    int before = -1;
    for (int k = 0; k < points; k++) {
      double x, y;
      if (fscanf(streams, "%lf %lf", &x, &y) != 2) die("cannot read", "streams.txt");
      if (k) {
        int paces = (int)ceil(hypot(x - px, y - py)) + 1;
        // Its last point too: the next stream starts there.
        for (int s = 0; s < paces + (k == points - 1); s++) {
          double at = (double)s / paces, qx = px + at * (x - px), qy = py + at * (y - py);
          int c = (int)floor((qx - wide_west) / wide_cell), r = (int)floor((wide_north - qy) / wide_cell);
          if (c >= 0 && r >= 0 && c < wide_cols && r < wide_rows && lead[r * wide_cols + c] != STREAM) lead[r * wide_cols + c] = is_canal ? KEPT_LEVEL : STREAM;
          int a0 = (int)floor(qx - west), b0 = (int)floor(north - qy);
          c = a0 < 0 ? -1 : a0 / cell;
          r = b0 < 0 ? -1 : b0 / cell;
          if (c < 0 || r < 0 || c >= cols || r >= rows) { before = -1; continue; }
          int i = r * cols + c;
          if (is_canal) { canal[i] = 1; continue; }
          // The lowest within 2 m: the water, beside a line drawn on its bank.
          uint16_t low = UINT16_MAX;
          for (int b = most(b0 - 2, 0); b <= least(b0 + 2, fine_rows - 1); b++)
            for (int a = most(a0 - 2, 0); a <= least(a0 + 2, fine_cols - 1); a++) {
              uint16_t height = fine[(size_t)b * fine_cols + a];
              if (height && height < low) low = height;
            }
          // Without survey, only the way it goes is kept, for BRIDGED.
          if (ground[i] > 0) {
            float level = low == UINT16_MAX ? ground[i] : low * 0.02f;
            if (level < bed[i]) bed[i] = level;
            if (wide_enough > width[i]) width[i] = wide_enough;
            if (buried) pipe[i] = 1;
          }
          if (before >= 0 && before != i) {
            if (links == room) { room *= 2; link = realloc(link, (size_t)room * 8); if (!link) die("no memory", ""); }
            link[links++] = (int64_t)least(before, i) * cells + most(before, i);
          }
          before = i;
        }
      }
      px = x;
      py = y;
    }
  }
  fclose(streams);

  // --- A stream that leaves the survey and comes back runs on under it: its
  // two ends are joined. One that does not come back leaves. ---
  int *tied = need((size_t)cells * 4), *tail = need((size_t)cells * 4);
  #define ROOT(i) ({ int root = i; while (tied[root] != root) root = tied[root] = tied[tied[root]]; root; })
  for (int i = 0; i < cells; i++) { tied[i] = i; tail[i] = -1; }
  for (int k = 0; k < links; k++) {
    int a = (int)(link[k] / cells), b = (int)(link[k] % cells);
    if (ground[a] <= 0 && ground[b] <= 0) tied[ROOT(a)] = ROOT(b);
  }
  for (int k = 0, before = links; k < before; k++) {
    int a = (int)(link[k] / cells), b = (int)(link[k] % cells);
    if ((ground[a] > 0) == (ground[b] > 0)) continue;
    int shore = ground[a] > 0 ? a : b, root = ROOT(ground[a] > 0 ? b : a), last = tail[root];
    tail[root] = shore;
    if (last < 0 || last == shore || cell * hypot(last % cols - shore % cols, last / cols - shore / cols) > BRIDGED) continue;
    if (links == room) { room *= 2; link = realloc(link, (size_t)room * 8); if (!link) die("no memory", ""); }
    link[links++] = (int64_t)least(last, shore) * cells + most(last, shore);
  }
  free(tied);
  free(tail);
  qsort(link, links, 8, by_key);
  int kept = 0;
  for (int k = 0; k < links; k++) {
    if (ground[link[k] / cells] <= 0 || ground[link[k] % cells] <= 0) continue;
    if (!kept || link[k] != link[kept - 1]) link[kept++] = link[k];
  }
  links = kept;

  #define RIM(i) (!((i) % cols) || !((i) / cols) || (i) % cols == cols - 1 || (i) / cols == rows - 1)
  #define EDGE(i) (RIM(i) || ground[(i) - 1] <= 0 || ground[(i) + 1] <= 0 || ground[(i) - cols] <= 0 || ground[(i) + cols] <= 0)
  #define WIDE_OF(x, y, c, r) int c = (int)floor(((x) - wide_west) / wide_cell), r = (int)floor((wide_north - (y)) / wide_cell)
  // --- The map of the streams may stop at a border, and a stream cross it
  // for a while: one that ends at the edge of the survey runs on into the
  // nearest one, lower, that begins there. ---
  Ways ways = lead_to(link, links, cells);
  int *border = need((size_t)cells * 4), *found = need((size_t)cells * 4), *paces = need((size_t)cells * 4), ends = 0;
  uint8_t *runs = need(cells);
  for (int i = 0; i < cells; i++) {
    // The rim of the grid is no border: what crosses it is gone.
    if (width[i] < BROOK || RIM(i) || !EDGE(i)) continue;
    int meets = 0;
    for (int k = ways.first[i]; k < ways.first[i + 1]; k++) meets += width[ways.next[k]] >= BROOK;
    if (meets != 1 || mouth(canal, i, meets, cols, rows)) continue;
    // Its water lies lower further along the map, or higher.
    float here = NOWHERE, further = NOWHERE;
    int queue = 0;
    found[queue++] = i;
    paces[i] = 1;
    for (int at = 0; at < queue; at++) {
      if (paces[found[at]] <= WALKED / 5) here = fminf(here, bed[found[at]]);
      if (paces[found[at]] > WALKED / 4) further = fminf(further, bed[found[at]]);
      for (int k = ways.first[found[at]]; k < ways.first[found[at] + 1] && paces[found[at]] <= WALKED; k++) {
        int j = ways.next[k];
        if (paces[j] || width[j] < BROOK) continue;
        paces[j] = paces[found[at]] + 1;
        found[queue++] = j;
      }
    }
    while (queue) paces[found[--queue]] = 0;
    runs[i] = further >= NOWHERE || fabsf(further - here) < 0.2f ? 0 : further < here ? IN : OUT;
    border[ends++] = i;
  }
  for (int k = 0; k < ends; k++) {
    const int end = border[k];
    int start = -1;
    double nearest = BRIDGED;
    if (runs[end] != OUT) continue;
    for (int o = 0; o < ends; o++) {
      const double away = cell * hypot(border[o] % cols - end % cols, border[o] / cols - end / cols);
      if (runs[border[o]] != IN || bed[border[o]] > bed[end] || away >= nearest) continue;
      nearest = away;
      start = border[o];
    }
    if (start < 0) continue;
    if (links == room) { room *= 2; link = realloc(link, (size_t)room * 8); if (!link) die("no memory", ""); }
    link[links++] = (int64_t)least(end, start) * cells + most(end, start);
    // The coarse land is led the same way.
    const int steps = (int)(2 * nearest / wide_cell) + 1;
    for (int s = 0; s <= steps; s++) {
      double x = end % cols + (double)s / steps * (start % cols - end % cols), y = end / cols + (double)s / steps * (start / cols - end / cols);
      WIDE_OF(west + (x + 0.5) * cell, north - (y + 0.5) * cell, c, r);
      if (c >= 0 && r >= 0 && c < wide_cols && r < wide_rows) lead[r * wide_cols + c] = STREAM;
    }
  }
  free(border);
  free(found);
  free(paces);
  free(ways.first);
  free(ways.next);
  qsort(link, links, 8, by_key);
  ways = lead_to(link, links, cells);
  int *from = need((size_t)links * 4), *to = need((size_t)links * 4), *first = ways.first, *next = ways.next;
  float *length = need((size_t)links * 4);
  for (int k = 0; k < links; k++) {
    from[k] = (int)(link[k] / cells);
    to[k] = (int)(link[k] % cells);
    length[k] = (float)(cell * hypot(from[k] % cols - to[k] % cols, from[k] / cols - to[k] / cols));
  }

  Heap heap = { 0 };
  // --- The land upstream, on the wide grid, led by the streams: every
  // hollow filled from the edges, each cell drains to the one that reached
  // it (Barnes, Lehman and Mulla, 2014). ---
  int *down = need((size_t)wide_cells * 4), *turn = need((size_t)wide_cells * 4), turned = 0;
  uint8_t *reached = need(wide_cells);
  double *upstream = need((size_t)wide_cells * 8), *fresh = need((size_t)wide_cells * 8);
  const double share = wide_cell * wide_cell / 1e6;
  for (int i = 0; i < wide_cells; i++) {
    int c = i % wide_cols, r = i / wide_cols;
    down[i] = -1;
    upstream[i] = share;
    if (lead[i] == STREAM) wide[i] -= CARVE;
    // What reaches a canal is gone; streams pass under it.
    if (lead[i] == KEPT_LEVEL || !c || !r || c == wide_cols - 1 || r == wide_rows - 1) { push(&heap, wide[i], i); reached[i] = 1; }
  }
  while (heap.count) {
    Step step = pop(&heap);
    int c = step.cell % wide_cols, r = step.cell / wide_cols;
    turn[turned++] = step.cell;
    for (int b = most(r - 1, 0); b <= least(r + 1, wide_rows - 1); b++)
      for (int a = most(c - 1, 0); a <= least(c + 1, wide_cols - 1); a++) {
        int up = b * wide_cols + a;
        if (reached[up]) continue;
        reached[up] = 1;
        down[up] = step.cell;
        push(&heap, fmaxf(step.level, wide[up]), up);
      }
  }
  for (int k = turned - 1; k >= 0; k--) if (down[turn[k]] >= 0) upstream[down[turn[k]]] += upstream[turn[k]];

  float *area = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) {
    if (bed[i] >= NOWHERE) continue;
    WIDE_OF(west + (i % cols + 0.5) * cell, north - (i / cols + 0.5) * cell, c, r);
    // A ditch beside a river does not drain the river's land.
    const int about = width[i] >= BROOK;
    for (int b = most(r - about, 0); b <= least(r + about, wide_rows - 1); b++)
      for (int a = most(c - about, 0); a <= least(c + about, wide_cols - 1); a++) {
        int j = b * wide_cols + a;
        if (lead[j] == STREAM && upstream[j] > area[i]) area[i] = (float)upstream[j];
      }
  }

  #define INSIDE_OF(i) ({ \
    int c = (int)floor((wide_west + ((i) % wide_cols + 0.5) * wide_cell - west) / cell); \
    int r = (int)floor((north - wide_north + ((i) / wide_cols + 0.5) * wide_cell) / cell); \
    c >= 0 && r >= 0 && c < cols && r < rows && ground[r * cols + c] > 0 ? r * cols + c : -1; })
  // --- Where water comes in: land outside whose way down goes inside. ---
  int *comes_at = need((size_t)wide_cells * 4), comers = 0;
  float *brings = need((size_t)wide_cells * 4);
  for (int k = turned - 1; k >= 0; k--) {
    int i = turn[k], inside[2];
    for (int side = 0; side < 2; side++) {
      int j = side ? down[i] : i;
      inside[side] = -1;
      if (j < 0) continue;
      inside[side] = INSIDE_OF(j);
    }
    if (inside[0] >= 0 || down[i] < 0) continue;
    fresh[i] += share;
    if (inside[1] < 0) { fresh[down[i]] += fresh[i]; continue; }
    if (fresh[i] < SMALL) continue;
    comes_at[comers] = inside[1];
    brings[comers++] = fresh[i];
  }

  // --- No bridge nor bank may dam a stream: from each way out upwards, a
  // bed is never higher than the one above it (Lehner's « carving »). Where
  // a stream comes in is no way out. The streams come first, then the
  // ditches that lead to them; only what remains has a way out of its own,
  // or drains to its lowest point. ---
  int *below = need((size_t)cells * 4), *order = need((size_t)cells * 4), ordered = 0;
  uint8_t *seen = need(cells);
  int *loose = need((size_t)cells * 4), streamed = 0, *way_out = need((size_t)cells * 4), ways_out = 0;
  float *risen = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) {
    below[i] = -1;
    if (bed[i] >= NOWHERE) continue;
    loose[streamed++] = i;
    // One that only runs along the edge goes on.
    int meets = first[i + 1] - first[i];
    if (meets > 1 || (meets == 1 && far(i, next[first[i]], cols)) || !(EDGE(i) || mouth(canal, i, meets, cols, rows))) continue;
    int comes_in = runs[i] == IN;
    for (int k = 0; k < comers && !comes_in; k++) comes_in = entrance(brings[k], hypot(comes_at[k] % cols - i % cols, comes_at[k] / cols - i / cols) * cell, area[i]);
    if (!comes_in) way_out[ways_out++] = i;
  }
  order_by = bed;
  qsort(loose, streamed, 4, by_level);
  enum { STREAMS, DITCHES, OTHERS, LOOSE };
  #define CLIMB(up, level) (seen[up] = 1, push(&heap, risen[up] = fmaxf(level, bed[up]), up))
  for (int turn = STREAMS, start = 0; start < streamed; turn == LOOSE ? start++ : turn++) {
    if (turn == STREAMS || turn == OTHERS) {
      for (int k = 0; k < ways_out; k++) if (!seen[way_out[k]] && (turn == OTHERS || width[way_out[k]] >= BROOK)) CLIMB(way_out[k], bed[way_out[k]]);
    } else if (turn == DITCHES) {
      for (int k = 0, before = ordered; k < before; k++)
        for (int n = first[order[k]]; n < first[order[k] + 1]; n++) if (!seen[next[n]]) { below[next[n]] = order[k]; CLIMB(next[n], risen[order[k]]); }
    } else if (!seen[loose[start]]) CLIMB(loose[start], bed[loose[start]]);
    while (heap.count) {
      Step step = pop(&heap);
      order[ordered++] = step.cell;
      for (int k = first[step.cell]; k < first[step.cell + 1]; k++) {
        int up = next[k];
        if (seen[up] || (turn == STREAMS && width[up] < BROOK)) continue;
        below[up] = step.cell;
        CLIMB(up, step.level);
      }
    }
  }
  for (int k = ordered - 1; k >= 0; k--) {
    int i = order[k];
    if (below[i] < 0) continue;
    const int from_ditch = width[i] < BROOK && width[below[i]] >= BROOK;
    // A ditch that lies lower than its stream takes water from it.
    if (bed[below[i]] > bed[i] && !from_ditch) bed[below[i]] = bed[i];
    // A stream drains at least what it drained higher up.
    if (area[below[i]] < area[i] && !from_ditch) area[below[i]] = area[i];
  }

  // --- The banks and the width of each stream. ---
  uint16_t heights[4096];
  for (int k = 0; k < ordered; k++) {
    int i = order[k], known = 0;
    // A stream widens with the land it drains; a map's class is a fallback.
    float natural = area[i] > 0 ? 1.3f * powf(area[i], 0.4f) : 0;
    width[i] = fminf(fmaxf(natural > 0 && width[i] < 6 ? natural : fmaxf(natural, width[i]), 0.6f), cell);
    // The land beside the water, not the mean of both: a cell can be nearly all water.
    float wet = width[i] / cell;
    for (int b = 0; b < cell; b++)
      for (int a = 0; a < cell; a++) {
        uint16_t height = fine[(size_t)(i / cols * cell + b) * fine_cols + i % cols * cell + a];
        if (!height) continue;
        int at = known++;
        while (at && heights[at - 1] > height) { heights[at] = heights[at - 1]; at--; }
        heights[at] = height;
      }
    if (known * 5 > cell * cell) ground[i] = heights[(int)((known - 1) * (wet + (1 - wet) * 0.6f))] * 0.02f;
    if (pipe[i] < NOWHERE) pipe[i] = fmaxf(1, 0.5f + 0.35f * width[i]);
    if (bed[i] > ground[i] - 0.3f) bed[i] = ground[i] - 0.3f;
  }

  // --- Each comes in by the stream that suits it, close by. ---
  FILE *entries = fopen("entries.txt", "w");
  if (!entries) die("cannot write", "entries.txt");
  for (int k = 0; k < comers; k++) {
    int best = comes_at[k];
    float score = -1;
    for (int b = -NEAR; b <= NEAR; b++)
      for (int a = -NEAR; a <= NEAR; a++) {
        int c = comes_at[k] % cols + a, r = comes_at[k] / cols + b;
        if (c < 0 || r < 0 || c >= cols || r >= rows || bed[r * cols + c] >= NOWHERE) continue;
        float mark = 10 * width[r * cols + c] - 0.3f * hypotf(a, b) + (area[r * cols + c] >= brings[k] * 0.8 ? 100 : 0);
        if (mark > score) { score = mark; best = r * cols + c; }
      }
    fprintf(entries, "%d %.3f\n", best, brings[k]);
  }
  fclose(entries);

  // --- The gauges on their stream: the cell whose land upstream is the
  // nearest to the one the network publishes. ---
  FILE *gauges = fopen("gauges.txt", "r"), *sites = fopen("sites.txt", "w");
  if (!gauges || !sites) die("cannot read", "gauges.txt");
  double x, y, published;
  while (fscanf(gauges, "%lf %lf %lf", &x, &y, &published) == 3) {
    int c = (int)floor((x - west) / cell), r = (int)floor((north - y) / cell), best = -1;
    double gap = NOWHERE;
    for (int b = -2 * NEAR; b <= 2 * NEAR; b++)
      for (int a = -2 * NEAR; a <= 2 * NEAR; a++) {
        if (c + a < 0 || r + b < 0 || c + a >= cols || r + b >= rows) continue;
        int i = (r + b) * cols + c + a;
        if (area[i] <= 0) continue;
        double off = fabs(log(area[i] / published)) + 0.01 * hypot(a, b);
        if (off < gap) { gap = off; best = i; }
      }
    // Which way the water goes there, seen over some hundred metres.
    int up = best, on = best;
    for (int k = 0; k < NEAR && best >= 0; k++) {
      if (below[on] >= 0) on = below[on];
      for (int q = first[up], high = up; q < first[high + 1]; q++) if (below[next[q]] == high && (up == high || area[next[q]] > area[up])) up = next[q];
    }
    double dx = best < 0 ? 0 : on % cols - up % cols, dy = best < 0 ? 0 : on / cols - up / cols, far = hypot(dx, dy);
    fprintf(sites, "%d %.3f %.4f %.4f\n", best, best < 0 ? 0 : area[best], far > 0 ? dx / far : 1, far > 0 ? dy / far : 0);
  }
  fclose(gauges);
  fclose(sites);

  save("ground.raw", ground, (size_t)cells * 4);
  save("bed.raw", bed, (size_t)cells * 4);
  save("width.raw", width, (size_t)cells * 4);
  save("pipe.raw", pipe, (size_t)cells * 4);
  save("upstream.raw", area, (size_t)cells * 4);
  save("canal.raw", canal, cells);
  save("below.raw", below, (size_t)cells * 4);
  FILE *out = fopen("links.raw", "wb");
  if (!out) die("cannot write", "links.raw");
  fwrite(&links, 4, 1, out);
  fwrite(from, 4, links, out);
  fwrite(to, 4, links, out);
  fwrite(length, 4, links, out);
  fclose(out);
  printf("{\"streams\":%d,\"links\":%d}\n", ordered, links);
  return 0;
}
