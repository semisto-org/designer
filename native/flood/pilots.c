// pilots: the small valleys of a commune where a first team could start: big
// enough to change what comes out of them, small enough that all who farm
// there fit around one table.
//
// The land is cut where its water gathers: each valley ends at the last place
// that drains no more than `pilot_most` km², or where its water leaves the
// commune. Where it meets a larger stream, it ends some way up, above the
// floods of that one. They only depend on the land: a storm replayed with works
// or without finds the same ones, so what comes out of each can be compared.
//
// Reads   ground.raw bed.raw canal.raw below.raw entries.txt (channels.c)
//         commune.raw  8 bits: 1 in the commune
//         params.txt   pilot_least, pilot_most (km²), pilot_inside (the least
//                      share of it in the commune), pilot_rise (m above the larger
//                      stream), pilot_up (how far up that is looked for, m), pilot_foreign
//                      (the most water from outside the survey, for one of its own)
// Writes  pilots.raw   16-bit: the valley each cell belongs to (0: none)
//         pilots.txt   a line for each, the largest first: the cell its water leaves by, km²,
//                      the share in the commune, and the way the water goes there, east and south
#include "slopes.h"

// How many cells tell which way the water goes.
#define SEEN 6
// Going up a valley must leave this much of it.
#define KEPT 0.85

typedef struct { int cell, size; } Valley;
static int by_size(const void *a, const void *b) {
  const Valley *x = a, *y = b;
  return x->size == y->size ? x->cell - y->cell : y->size - x->size;
}

int main(void) {
  cols = parameter("cols", NAN);
  rows = parameter("rows", NAN);
  cell = parameter("cell", 10);
  const int cells = cols * rows;
  const double km2 = cell * cell / 1e6, inside = parameter("pilot_inside", 0.9), rise = parameter("pilot_rise", 2), far_up = parameter("pilot_up", 400), foreign_most = parameter("pilot_foreign", 0.1);
  const int least = parameter("pilot_least", 1) / km2, largest = parameter("pilot_most", 3) / km2;

  float *ground = load("ground.raw", (size_t)cells * 4), *bed = load("bed.raw", (size_t)cells * 4);
  uint8_t *canal = load("canal.raw", cells), *commune = load("commune.raw", cells);
  int *down = need((size_t)cells * 4), *order = need((size_t)cells * 4), *into = need((size_t)cells * 4), *leaves = need((size_t)cells * 4), *way_up = need((size_t)cells * 4);
  const int placed = route(ground, bed, canal, down, order);
  free(order);
  lead(ground, down, into, leaves, way_up);

  // What comes in from outside the survey, cell by cell (km²).
  float *foreign = need((size_t)cells * 4), brings;
  FILE *entries = fopen("entries.txt", "r");
  if (!entries) die("cannot read", "entries.txt");
  for (int at; fscanf(entries, "%d %f", &at, &brings) == 2;) foreign[at] += brings;
  fclose(entries);

  // How many cells of the commune, and how much of that, come before each in the order of the tree.
  int *ours = need((size_t)(placed + 1) * 4), *main_way = need((size_t)cells * 4);
  double *theirs = need((size_t)(placed + 1) * 8);
  for (int k = 0; k < placed; k++) { ours[k + 1] = ours[k] + commune[way_up[k]]; theirs[k + 1] = theirs[k] + foreign[way_up[k]]; }
  #define SIZE(i) (leaves[i] - into[i])
  #define LEVEL(i) fminf(ground[i], bed[i])
  for (int i = 0; i < cells; i++) main_way[i] = -1;
  for (int k = 0; k < placed; k++) {
    const int i = way_up[k], next = down[i];
    if (next >= 0 && (main_way[next] < 0 || SIZE(main_way[next]) < SIZE(i))) main_way[next] = i;
  }

  Valley *found = need((size_t)cells * sizeof(Valley));
  int count = 0;
  for (int i = 0; i < cells; i++) {
    if (ground[i] <= 0 || !commune[i] || SIZE(i) < least || SIZE(i) > largest) continue;
    const int next = down[i];
    if (next >= 0 && commune[next] && SIZE(next) <= largest) continue;
    int at = i;
    if (next >= 0 && SIZE(next) > 2 * SIZE(i))
      for (float gone = 0; LEVEL(at) - LEVEL(next) < rise && gone < far_up;) {
        const int up = main_way[at];
        if (up < 0 || SIZE(up) < least || SIZE(up) < KEPT * SIZE(i)) break;
        gone += cell * hypotf(up % cols - at % cols, up / cols - at / cols);
        at = up;
      }
    // Its figures would not be its own.
    if (theirs[leaves[at]] - theirs[into[at]] > foreign_most * SIZE(at) * km2) continue;
    if (ours[leaves[at]] - ours[into[at]] < inside * SIZE(at)) continue;
    found[count++] = (Valley){ at, SIZE(at) };
  }
  qsort(found, count, sizeof(Valley), by_size);

  uint16_t *of = need((size_t)cells * 2);
  FILE *list = fopen("pilots.txt", "w");
  if (!list) die("cannot write", "pilots.txt");
  int kept = 0;
  for (int v = 0; v < count; v++) {
    const int at = found[v].cell;
    // One that leaves the commune and comes back is told once, whole.
    if (of[at]) continue;
    kept++;
    for (int k = into[at]; k < leaves[at]; k++) of[way_up[k]] = kept;
    int up = at, on = at;
    for (int k = 0; k < SEEN; k++) {
      if (main_way[up] >= 0) up = main_way[up];
      if (down[on] >= 0) on = down[on];
    }
    const double dx = on % cols - up % cols, dy = on / cols - up / cols, away = hypot(dx, dy);
    fprintf(list, "%d %.3f %.3f %.4f %.4f\n", at, SIZE(at) * km2, (ours[leaves[at]] - ours[into[at]]) / (double)SIZE(at), away > 0 ? dx / away : 1, away > 0 ? dy / away : 0);
  }
  fclose(list);
  save("pilots.raw", of, (size_t)cells * 2);
  printf("{\"valleys\":%d}\n", kept);
  return 0;
}
