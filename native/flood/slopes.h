// What the programs that place works share (works.c, plan.c): how the water
// goes down the land, the land seen from a little farther, and lines of works.
#ifndef FLOOD_SLOPES_H
#define FLOOD_SLOPES_H
#include "common.h"

static int cols, rows;
static float cell;

#define NEXT_TO(i, n) ((i) + ((n) / 3 - 1) * cols + (n) % 3 - 1)

// The mean of the land known around each cell, twice over a window of 2r+1.
static float *smooth(const float *ground, int r) {
  float *from = need((size_t)cols * rows * 4), *to = need((size_t)cols * rows * 4);
  memcpy(from, ground, (size_t)cols * rows * 4);
  for (int turn = 0; turn < 4; turn++) {
    int next = turn % 2 ? cols : 1;
    for (int y = 0; y < rows; y++)
      for (int x = 0; x < cols; x++) {
        int i = y * cols + x, at = turn % 2 ? y : x, end = turn % 2 ? rows : cols, known = 0;
        float sum = 0;
        if (ground[i] <= 0) continue;
        for (int k = most(-r, -at); k <= least(r, end - 1 - at); k++) if (from[i + k * next] > 0) { sum += from[i + k * next]; known++; }
        to[i] = sum / known;
      }
    float *swap = from; from = to; to = swap;
  }
  free(to);
  return from;
}

// A heap of cells, the lowest first.
typedef struct { float level; int at; } Place;
typedef struct { Place *places; int count, room; } Heap;
static void push(Heap *heap, float level, int at) {
  if (heap->count == heap->room) {
    heap->room = heap->room ? heap->room * 2 : 4096;
    heap->places = realloc(heap->places, heap->room * sizeof(Place));
    if (!heap->places) die("no memory", "");
  }
  int k = heap->count++;
  for (; k && heap->places[(k - 1) / 2].level > level; k = (k - 1) / 2) heap->places[k] = heap->places[(k - 1) / 2];
  heap->places[k] = (Place){ level, at };
}
static Place pull(Heap *heap) {
  Place first = heap->places[0], last = heap->places[--heap->count];
  int k = 0;
  for (int child; (child = 2 * k + 1) < heap->count; k = child) {
    if (child + 1 < heap->count && heap->places[child + 1].level < heap->places[child].level) child++;
    if (heap->places[child].level >= last.level) break;
    heap->places[k] = heap->places[child];
  }
  heap->places[k] = last;
  return first;
}

// Farmland flatter or steeper than this gets no bank (rise over run).
#define FLAT 0.01f
#define STEEP 0.2f
// The share of roofs around that makes a place a village.
#define BUILT 0.02f

// The share of the land around each cell that `is` takes (0 to 1 a cell),
// within about `r` cells: 1, and that share; 0 where the land is not known.
static inline float *share_around(const float *ground, const float *is, int r) {
  float *with = need((size_t)cols * rows * 4), *around;
  for (int i = 0; i < cols * rows; i++) with[i] = ground[i] > 0 ? 1 + is[i] : 0;
  around = smooth(with, r);
  free(with);
  return around;
}

// How built it is: gardens are not farmland.
static inline float *built_around(const float *ground, const uint8_t *cover, uint8_t house, int r) {
  float *is = need((size_t)cols * rows * 4), *around;
  for (int i = 0; i < cols * rows; i++) is[i] = cover[i] == house;
  around = share_around(ground, is, r);
  free(is);
  return around;
}

// Where works may go: the farmland `inside`, away from villages, a cell away
// from streams, houses, roads and water. A wood beside it is no obstacle.
static inline uint8_t *free_land(const float *ground, const float *bed, const uint8_t *canal, const uint8_t *cover, const uint8_t *inside, const float *built, uint8_t farm_a, uint8_t farm_b, unsigned hard) {
  uint8_t *open = need((size_t)cols * rows);
  for (int y = 1; y < rows - 1; y++)
    for (int x = 1; x < cols - 1; x++) {
      int i = y * cols + x, free_ = inside[i] && ground[i] > 0 && (cover[i] == farm_a || cover[i] == farm_b) && built[i] < 1 + BUILT;
      for (int n = 0; free_ && n < 9; n++) {
        int j = NEXT_TO(i, n);
        if (bed[j] < NOWHERE || canal[j] || ground[j] <= 0 || (n % 2 && hard >> cover[j] & 1)) free_ = 0;
      }
      open[i] = free_;
    }
  return open;
}

// Whether a contour line, one every `fall` metres, runs along a cell, on its
// higher side: how many metres of it (0: none).
static inline float contour(const float *land, int i, float fall) {
  const int sides[4] = { i - 1, i + 1, i - cols, i + cols };
  const float band = floorf(land[i] / fall), east = (land[i + 1] - land[i - 1]) / (2 * cell), south = (land[i + cols] - land[i - cols]) / (2 * cell), slope = hypotf(east, south);
  if (slope < FLAT || slope > STEEP) return 0;
  for (int k = 0; k < 4; k++) if (land[sides[k]] > 0 && floorf(land[sides[k]] / fall) < band) return cell * slope / fmaxf(fabsf(east), fabsf(south));
  return 0;
}

// Down the slopes, from the ways out (streams, canals, the edge of what is
// known), hollows filled: where each cell's water goes next (-1: out), and
// the cells in that order, the ways out first.
static int route(const float *ground, const float *bed, const uint8_t *canal, int *down, int *order) {
  const int cells = cols * rows;
  Heap heap = { 0 };
  uint8_t *seen = need(cells);
  int placed = 0;
  for (int i = 0; i < cells; i++) {
    int x = i % cols, y = i / cols;
    down[i] = -1;
    if (ground[i] <= 0) { seen[i] = 1; continue; }
    int edge = !x || !y || x == cols - 1 || y == rows - 1 || ground[i - 1] <= 0 || ground[i + 1] <= 0 || ground[i - cols] <= 0 || ground[i + cols] <= 0;
    if (edge || bed[i] < NOWHERE || canal[i]) { seen[i] = 1; push(&heap, ground[i], i); }
  }
  while (heap.count) {
    Place low = pull(&heap);
    order[placed++] = low.at;
    for (int n = 0; n < 9; n++) {
      int x = low.at % cols + n % 3 - 1, y = low.at / cols + n / 3 - 1, j = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows || seen[j]) continue;
      seen[j] = 1;
      down[j] = low.at;
      push(&heap, fmaxf(ground[j], low.level + 1e-4f), j);
    }
  }
  free(seen);
  free(heap.places);
  return placed;
}

// Down the streams too, each cell to the one channels.c found below it
// (below.raw, -1: none). Then the whole land is a tree, numbered so that all that
// drains to a cell lies between `into` and `leaves` of it. `way_up`: the cells
// in that order, each after the one it leads to.
static inline void lead(const float *ground, int *down, int *into, int *leaves, int *way_up) {
  const int cells = cols * rows;
  int *below = load("below.raw", (size_t)cells * 4);
  for (int i = 0; i < cells; i++) if (below[i] >= 0 && ground[i] > 0 && ground[below[i]] > 0) down[i] = below[i];
  free(below);
  int *first = need((size_t)cells * 4), *next = need((size_t)cells * 4), *stack = need((size_t)cells * 4), number = 0;
  for (int i = 0; i < cells; i++) first[i] = -1;
  for (int i = 0; i < cells; i++) if (down[i] >= 0) { next[i] = first[down[i]]; first[down[i]] = i; }
  for (int root = 0; root < cells; root++) {
    if (down[root] >= 0 || ground[root] <= 0) continue;
    int size = 0;
    stack[size++] = root;
    way_up[number] = root;
    into[root] = number++;
    while (size) {
      const int i = stack[size - 1], child = first[i];
      if (child < 0) { leaves[i] = number; size--; continue; }
      first[i] = next[child];
      way_up[number] = child;
      into[child] = number++;
      stack[size++] = child;
    }
  }
  free(first); free(next); free(stack);
}

// The lines of works of one kind: bits shorter than `shortest` cells go, and
// each cell that stays is written to `lines` (32-bit: where the line runs,
// metres from the north-west corner, the way it goes, east and south, the land there,
// metres of it, its kind). `fall`: the line is a contour line of `land`, one
// every so many metres (0: it runs through the middle of its cells).
static inline double draw_lines(FILE *lines, uint8_t *works, int kind, int shortest, const float *ground, const float *land, float *metres, float fall) {
  const int cells = cols * rows;
  uint8_t *seen = need(cells);
  int *queue = need((size_t)cells * 4);
  double sum = 0;
  for (int start = 0; start < cells; start++) {
    if (works[start] != kind || seen[start]) continue;
    int size = 0;
    queue[size++] = start; seen[start] = 1;
    for (int k = 0; k < size; k++)
      for (int n = 0; n < 9; n++) {
        int j = NEXT_TO(queue[k], n);
        if (works[j] == kind && !seen[j]) { seen[j] = 1; queue[size++] = j; }
      }
    for (int k = 0; k < size; k++) {
      const int i = queue[k];
      if (size < shortest) { works[i] = 0; metres[i] = 0; continue; }
      sum += metres[i];
      const float east = (land[i + 1] - land[i - 1]) / (2 * cell), south = (land[i + cols] - land[i - cols]) / (2 * cell), slope = fmaxf(hypotf(east, south), 1e-5f);
      // Down the slope from the middle of the cell, to the height of the line.
      const float away = fall > 0 ? fminf((land[i] - floorf(land[i] / fall) * fall) / slope, cell) : 0;
      const float row[7] = { (i % cols + 0.5f) * cell - away * east / slope, (i / cols + 0.5f) * cell - away * south / slope, -south / slope, east / slope, ground[i], metres[i], kind };
      if (fwrite(row, 4, 7, lines) != 7) die("cannot write", "hedges.raw");
    }
  }
  free(seen);
  free(queue);
  return sum;
}

// Ponds in the dry valleys of the land that is `open`, wherever `every`
// hectares more drain to one place, and at the last field before a
// stream: what each keeps goes to `hold` (mm). Prints them to `list`.
static inline int dig_ponds(FILE *list, uint8_t *works, int kind, const uint8_t *open, const int *down, const int *order, int placed, float every, float m3_per_ha, float *hold, double *stored) {
  const float area = cell * cell, hectares = area / 1e4f;
  float *drained = need((size_t)cols * rows * 4);
  int ponds = 0;
  for (int k = placed - 1; k >= 0; k--) {
    int i = order[k], next = down[i];
    drained[i] += hectares;
    int last = next >= 0 && open[i] && !open[next];
    if (open[i] && (drained[i] >= every || (last && drained[i] >= every / 3))) {
      double volume = drained[i] * m3_per_ha;
      int around[9], count = 0;
      for (int n = 0; n < 9; n++) { int j = NEXT_TO(i, n); if (open[j]) around[count++] = j; }
      for (int n = 0; n < count; n++) { works[around[n]] = kind; hold[around[n]] += volume / count / area * 1e3; }
      fprintf(list, "%d %.1f %.0f\n", i, drained[i], volume);
      ponds++; *stored += volume;
      drained[i] = 0;
    }
    if (next >= 0) drained[next] += drained[i];
  }
  free(drained);
  return ponds;
}
#endif
