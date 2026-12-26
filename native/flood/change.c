// change: what a scenario changes to the highest water of a storm, point by
// point, and where that water comes from: on the land its works stand on, or from farther.
//
// Reads   before.raw   the highest water without the works: the last sheet of
//                      sheets.c for the land as it was
//         sheets.raw   the scenario's own (sheets.c)
//         ground.raw bed.raw upstream.raw canal.raw below.raw (channels.c), cover.raw,
//         inside.raw (1 where the works may go), works.raw, places.txt
//         basins.raw, walls.txt  the dry basins and their dams, where there are some (plan.c)
//         commune.raw  1 in the commune, which the figures are about
//         params.txt   cols, rows, cell, hours, wide, high; `welcome`: a bit
//                      for each kind of work that holds water back, `built`: one for
//                      each cover that is streets or houses, `lake`: the cover of open water
// Writes  change.raw   three planes of 8 bits a pixel: the change (0: no water
//                      before or after, else 128 and the cm more or less); the depth before (2 cm);
//                      the share of what drains there that fell where the works may go
//                      (hundredths), and 128 more where the water is let in on purpose:
//                      in a basin, beside a work that holds it back, or in the water
//                      that rises behind it, streets and houses apart; that
//                      third plane goes a little farther than the water
// Prints  hectares: under water before and after, lower, freed, higher, let in
//         on purpose; and the share of the land under water before where most
//         of the water comes from farther
#include "pixels.h"
#include "slopes.h"

// Less water than this is no flood (m), nor is what stands in a lake or a canal, as for the storm's own hectares
// (Flood::Check); a smaller change than this is none (cm).
#define FLOODED 0.1f
enum { TOLD = 3 };
// The water a work holds back stands on it and this near (cells), and as far as this where it rises without a gap.
enum { BESIDE = 2, BEHIND = 6 };
// The bottom of a valley: what lies this near its stream (m), and this little over it.
#define VALLEY_AWAY 300
#define VALLEY_RISE 3

int main(void) {
  cols = parameter("cols", NAN); rows = parameter("rows", NAN); cell = parameter("cell", NAN);
  const int hours = parameter("hours", NAN), wide = parameter("wide", NAN), high = parameter("high", NAN), cells = cols * rows;
  const unsigned welcome = parameter("welcome", 0), built_covers = parameter("built", 0);
  const int lake = parameter("lake", 255);
  const size_t pixels = (size_t)wide * high;
  float *ground = load("ground.raw", (size_t)cells * 4), *bed = load("bed.raw", (size_t)cells * 4), *upstream = load("upstream.raw", (size_t)cells * 4);
  uint8_t *canal = load("canal.raw", cells), *inside = load("inside.raw", cells), *works = load("works.raw", cells), *commune = load("commune.raw", cells), *cover = load("cover.raw", cells);

  // --- Where the water of each place fell ---
  int *down = need((size_t)cells * 4), *order = need((size_t)cells * 4), *into = need((size_t)cells * 4), *leaves = need((size_t)cells * 4), *way_up = need((size_t)cells * 4), *root = need((size_t)cells * 4);
  const int placed = route(ground, bed, canal, down, order);
  lead(ground, down, into, leaves, way_up);
  float *ours = need((size_t)cells * 4), *all = need((size_t)cells * 4), *share = need((size_t)cells * 4), *run = need((size_t)cells * 4);
  for (int k = placed - 1; k >= 0; k--) {
    const int i = way_up[k], next = down[i];
    ours[i] += inside[i]; all[i] += 1;
    if (next >= 0) { ours[next] += ours[i]; all[next] += all[i]; }
  }
  for (int k = 0; k < placed; k++) {
    const int i = way_up[k], next = down[i], stream = bed[i] < NOWHERE;
    const float drains = stream ? fmaxf(upstream[i] * 1e6f / (cell * cell), all[i]) : all[i];
    share[i] = ours[i] / drains;
    root[i] = stream ? i : next < 0 ? -1 : root[next];
    run[i] = stream || next < 0 ? 0 : run[next] + cell;
    if (!stream && root[i] >= 0 && run[i] <= VALLEY_AWAY && ground[i] - ground[root[i]] < VALLEY_RISE) share[i] = share[root[i]];
  }

  // The land without the dams, which the water of before stood on.
  float *bare = need((size_t)cells * 4);
  memcpy(bare, ground, (size_t)cells * 4);
  FILE *walls = fopen("walls.txt", "r");
  if (walls) {
    int basin, at;
    float was, top;
    while (fscanf(walls, "%d %d %f %f", &basin, &at, &was, &top) == 4) bare[at] = was;
    fclose(walls);
  }

  uint16_t *basins = NULL;
  FILE *full = fopen("basins.raw", "rb");
  if (full) { fclose(full); basins = load("basins.raw", (size_t)cells * 2); }

  uint8_t *held = need(cells);
  #define BUILT_ON(j) (cover[j] < 32 && built_covers >> cover[j] & 1)
  for (int i = 0; i < cells; i++) {
    if (basins && basins[i]) held[i] = 1;
    if (!works[i] || !(welcome >> works[i] & 1)) continue;
    const int x = i % cols, y = i / cols;
    for (int b = (int)most(y - BESIDE, 0); b <= least(y + BESIDE, rows - 1); b++)
      for (int a = (int)most(x - BESIDE, 0); a <= least(x + BESIDE, cols - 1); a++) {
        const int j = b * cols + a;
        if (!BUILT_ON(j)) held[j] = 1;
      }
  }

  // --- The two sheets, one over the other ---
  load_places();
  uint16_t *before = load("before.raw", pixels * 3), *after = need(pixels * 2);
  FILE *sheets = fopen("sheets.raw", "rb");
  if (!sheets || fseek(sheets, (long)(pixels * 3 * hours), SEEK_SET) || fread(after, 2, pixels, sheets) != pixels) die("cannot read", "sheets.raw");
  fclose(sheets);
  uint8_t *change = need(pixels * 3);
  enum { BEFORE, AFTER, LOWER, FREED, HIGHER, LET_IN, FARTHER, SUMS };
  double sum[SUMS] = { 0 };
  float middle[2], beside[2], below[2];
  place_of(wide / 2, high / 2, middle); place_of(wide / 2 + 1, high / 2, beside); place_of(wide / 2, high / 2 + 1, below);
  const double hectares = fabs((beside[0] - middle[0]) * (below[1] - middle[1]) - (beside[1] - middle[1]) * (below[0] - middle[0])) * cell * cell / 1e4;
  int *under = need(pixels * 4);
  uint8_t *rises = need(cells);
  for (int y = 0; y < high; y++)
    for (int x = 0; x < wide; x++) {
      const size_t p = (size_t)y * wide + x;
      if (!before[p] && !after[p]) continue;
      float at[2];
      place_of(x, y, at);
      const int c = floorf(at[0]), r = floorf(at[1]);
      if (c < 0 || r < 0 || c >= cols - 1 || r >= rows - 1) continue;
      const float fx = at[0] - c, fy = at[1] - r;
      float land = 0, built = 0;
      int known = 1;
      for (int k = 0; k < 4; k++) {
        const int j = (r + (k >> 1)) * cols + c + (k & 1);
        const float w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
        known &= ground[j] > 0;
        land += w * bare[j]; built += w * ground[j];
      }
      if (!known) continue;
      const float was = before[p] ? fmaxf(before[p] * 0.01f - land, 0) : 0, is = after[p] ? fmaxf(after[p] * 0.01f - built, 0) : 0;
      const int i = (int)lroundf(at[1]) * cols + (int)lroundf(at[0]);
      if ((was < FLOODED && is < FLOODED) || canal[i] || cover[i] == lake) continue;
      const int more = (int)lroundf((is - was) * 100);
      change[p] = 128 + most(least(more, 127), -127);
      change[p + pixels] = least((int)lroundf(was * 50), 255);
      under[p] = i;
      if (more >= TOLD) rises[i] = 1;
      if (!commune[i]) continue;
      sum[BEFORE] += was >= FLOODED; sum[AFTER] += is >= FLOODED;
      sum[FREED] += was >= FLOODED && is < FLOODED;
      sum[LOWER] += was >= FLOODED && is >= FLOODED && more <= -TOLD;
      sum[FARTHER] += was >= FLOODED && share[i] < 0.5f;
    }

  // The water that rises behind a work, from what stands beside it, a cell farther each time.
  for (int step = 1; step <= BEHIND; step++)
    for (int i = cols + 1; i < cells - cols - 1; i++) {
      if (held[i] || !rises[i] || BUILT_ON(i)) continue;
      for (int n = 0; n < 9 && !held[i]; n++) if (held[NEXT_TO(i, n)] && held[NEXT_TO(i, n)] <= step) held[i] = step + 1;
    }

  for (size_t p = 0; p < pixels; p++) {
    if (!change[p]) continue;
    const int i = under[p], more = change[p] - 128;
    change[p + pixels * 2] = (uint8_t)lroundf(fminf(share[i], 1) * 100) + (held[i] ? 128 : 0);
    if (commune[i] && more >= TOLD) sum[held[i] ? LET_IN : HIGHER] += 1;
  }
  // The map draws the water finer than these points: its rim, too shallow to count, is told as what it borders.
  uint8_t *told = change + pixels * 2;
  for (int step = 0; step < 2; step++) {
    uint8_t *rim = need(pixels);
    for (int y = 1; y < high - 1; y++)
      for (int x = 1; x < wide - 1; x++) {
        const size_t p = (size_t)y * wide + x;
        if (told[p] || change[p]) continue;
        for (int n = 0; n < 9; n++) rim[p] = most(rim[p], told[p + (size_t)(n / 3) * wide - wide + n % 3 - 1]);
      }
    for (size_t p = 0; p < pixels; p++) told[p] = most(told[p], rim[p]);
    free(rim);
  }
  save("change.raw", change, pixels * 3);
  printf("{\"before_ha\":%.1f,\"after_ha\":%.1f,\"lower_ha\":%.1f,\"freed_ha\":%.1f,\"higher_ha\":%.1f,\"let_in_ha\":%.1f,\"farther\":%.3f}\n",
         sum[BEFORE] * hectares, sum[AFTER] * hectares, sum[LOWER] * hectares, sum[FREED] * hectares, sum[HIGHER] * hectares, sum[LET_IN] * hectares, sum[FARTHER] / fmax(sum[BEFORE], 1));
  return 0;
}
