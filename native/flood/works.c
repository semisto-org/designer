// works: where hedges on banks and small storage ponds would go if a whole
// commune planted, and the water each keeps back.
//
// Hedges follow the contour lines of the farmland, one every `hedge_fall`
// metres of height: close together where it is steep, far apart where it is
// not. Ponds stand in the dry valleys, wherever `pond_ha` more hectares of
// land drain to one place, and at the last field before a stream.
//
// With the parameters of a regenerated land, the fields and meadows also get
// living soils, and the farmland low beside a brook goes back to it as a wet
// wood, with dead wood left in the brook itself.
//
// Reads   ground.raw bed.raw pipe.raw canal.raw (channels.c) cover.raw
//         inside.raw   1 where the works may go
//         params.txt   farm_a farm_b     the classes of farmland
//                      house_class, hard (a bit for each class the works stay clear of)
//                      wood_class        what the ground of a hedge becomes
//                      hedge_fall, hedge_m3 (kept by a metre of hedge)
//                      pond_ha, pond_m3 (kept for each hectare drained)
//                      living_a, living_b  what farm_a and farm_b become (optional)
//                      bank_rise, bank_reach, bank_class  the farmland no more
//                      than so high over a brook and so far from it (m), and
//                      what it becomes (optional)
//                      brook_width       a stream no wider is a brook (m)
// Writes  hold.raw     32-bit mm each cell keeps before any of it runs
//         works.raw    8 bits a cell: 1 a hedge, 2 a pond, 3 a wet wood, 4 a
//                      brook that runs through one
//         cover.raw    again, with the ground of the works
//         ponds.txt    cell, hectares drained, m³ for each pond
//         hedges.raw   for each cell of hedge, 32-bit: where the contour line
//                      runs (metres from the north-west corner), the way it
//                      goes (east, south), the land there, metres of hedge
// Prints  the metres of hedge, the ponds and the water both can keep, the
//         hectares of wet wood and the metres of brook in it
#include "common.h"

// Farmland flatter or steeper than this gets no bank (rise over run), and a
// line shorter than this many cells is left out.
#define FLAT 0.01f
#define STEEP 0.2f
// The share of roofs around that makes a place a village.
#define BUILT 0.02f
enum { SHORT = 6, HEDGE = 1, POND = 2, BANK = 3, BROOK = 4 };

static int cols, rows;
static float cell;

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
static Place *heap;
static int heaped;
static void push(float level, int at) {
  int k = heaped++;
  for (; k && heap[(k - 1) / 2].level > level; k = (k - 1) / 2) heap[k] = heap[(k - 1) / 2];
  heap[k] = (Place){ level, at };
}
static Place pull(void) {
  Place first = heap[0], last = heap[--heaped];
  int k = 0;
  for (int child; (child = 2 * k + 1) < heaped; k = child) {
    if (child + 1 < heaped && heap[child + 1].level < heap[child].level) child++;
    if (heap[child].level >= last.level) break;
    heap[k] = heap[child];
  }
  heap[k] = last;
  return first;
}

int main(void) {
  cols = parameter("cols", NAN); rows = parameter("rows", NAN); cell = parameter("cell", NAN);
  const int cells = cols * rows;
  const uint8_t farm_a = parameter("farm_a", NAN), farm_b = parameter("farm_b", NAN), wood = parameter("wood_class", NAN), house = parameter("house_class", NAN);
  const unsigned hard = parameter("hard", NAN);
  const float fall = parameter("hedge_fall", NAN), hedge_m3 = parameter("hedge_m3", NAN), pond_ha = parameter("pond_ha", NAN), pond_m3 = parameter("pond_m3", NAN);
  const int living_a = parameter("living_a", -1), living_b = parameter("living_b", -1);
  const float bank_rise = parameter("bank_rise", 0), bank_reach = parameter("bank_reach", 0), bank_class = parameter("bank_class", -1), brook_width = parameter("brook_width", 0);
  const float area = cell * cell, hectares = area / 1e4f;
  float *ground = load("ground.raw", (size_t)cells * 4), *bed = load("bed.raw", (size_t)cells * 4), *pipe = load("pipe.raw", (size_t)cells * 4), *width = load("width.raw", (size_t)cells * 4);
  uint8_t *cover = load("cover.raw", cells), *inside = load("inside.raw", cells), *canal = load("canal.raw", cells);
  uint8_t *works = need(cells), *open = need(cells);
  float *hold = need((size_t)cells * 4);

  // How built the land around each cell is (gardens are not farmland).
  float *built = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) built[i] = ground[i] > 0 ? 1 + (cover[i] == house) : 0;
  built = smooth(built, 5);

  #define FARM(i) (cover[i] == farm_a || cover[i] == farm_b)
  double farm = 0;
  for (int i = 0; i < cells; i++) farm += inside[i] && ground[i] > 0 && FARM(i) ? hectares : 0;

  // Farmland, a cell away from streams, houses, roads and water.
  for (int y = 1; y < rows - 1; y++)
    for (int x = 1; x < cols - 1; x++) {
      int i = y * cols + x, free_ = inside[i] && ground[i] > 0 && FARM(i) && built[i] < 1 + BUILT;
      for (int k = 0; free_ && k < 9; k++) {
        int j = i + (k / 3 - 1) * cols + k % 3 - 1;
        // A wood beside it is no obstacle; a road, a house or water is.
        if (bed[j] < NOWHERE || canal[j] || ground[j] <= 0 || (k % 2 && hard >> cover[j] & 1)) free_ = 0;
      }
      open[i] = free_;
    }

  // --- Down the slopes, from the ways out, hollows filled. ---
  heap = need((size_t)(cells + 1) * sizeof(Place));
  int *down = need((size_t)cells * 4), *order = need((size_t)cells * 4), placed = 0;
  uint8_t *seen = need(cells);
  for (int i = 0; i < cells; i++) {
    int x = i % cols, y = i / cols;
    down[i] = -1;
    if (ground[i] <= 0) { seen[i] = 1; continue; }
    int edge = !x || !y || x == cols - 1 || y == rows - 1 || ground[i - 1] <= 0 || ground[i + 1] <= 0 || ground[i - cols] <= 0 || ground[i + cols] <= 0;
    if (edge || bed[i] < NOWHERE || canal[i]) { seen[i] = 1; push(ground[i], i); }
  }
  while (heaped) {
    Place low = pull();
    order[placed++] = low.at;
    for (int n = 0; n < 9; n++) {
      int x = low.at % cols + n % 3 - 1, y = low.at / cols + n / 3 - 1, j = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows || seen[j]) continue;
      seen[j] = 1;
      down[j] = low.at;
      push(fmaxf(ground[j], low.level + 1e-4f), j);
    }
  }

  // --- The wet woods: farmland low beside a brook, and the brook itself. ---
  double banks = 0, brooks = 0;
  if (bank_class >= 0) {
    int *root = need((size_t)cells * 4);
    float *run = need((size_t)cells * 4);
    for (int k = 0; k < placed; k++) {
      int i = order[k], next = down[i];
      int brook = bed[i] < NOWHERE && pipe[i] >= NOWHERE && !canal[i] && width[i] <= brook_width;
      root[i] = brook ? i : next < 0 || bed[i] < NOWHERE ? -1 : root[next];
      run[i] = brook || next < 0 ? 0 : run[next] + hypotf(i % cols - next % cols, i / cols - next / cols) * cell;
      if (root[i] < 0 || !inside[i] || !FARM(i) || built[i] >= 1 + BUILT || run[i] > bank_reach || ground[i] - ground[root[i]] > bank_rise) continue;
      works[i] = brook ? BROOK : BANK;
    }
    // A brook runs through a wood where there is one beside it.
    for (int i = 0; i < cells; i++) {
      if (works[i] != BROOK) continue;
      int beside = 0;
      for (int n = 0; n < 9; n++) beside |= works[i + (n / 3 - 1) * cols + n % 3 - 1] == BANK;
      if (beside) brooks += cell; else works[i] = 0;
    }
    for (int i = 0; i < cells; i++) if (works[i]) { cover[i] = bank_class; open[i] = 0; banks += works[i] == BANK ? hectares : 0; }
    free(root); free(run);
  }

  // --- The hedges: the higher side of each contour line. ---
  float *land = smooth(ground, 3), *metres = need((size_t)cells * 4);
  for (int y = 1; y < rows - 1; y++)
    for (int x = 1; x < cols - 1; x++) {
      int i = y * cols + x, band = floorf(land[i] / fall), sides[4] = { i - 1, i + 1, i - cols, i + cols };
      if (!open[i]) continue;
      float east = (land[i + 1] - land[i - 1]) / (2 * cell), south = (land[i + cols] - land[i - cols]) / (2 * cell), slope = hypotf(east, south);
      if (slope < FLAT || slope > STEEP) continue;
      for (int k = 0; k < 4; k++) if (land[sides[k]] > 0 && floorf(land[sides[k]] / fall) < band) { works[i] = HEDGE; metres[i] = cell * slope / fmaxf(fabsf(east), fabsf(south)); }
    }
  // Short bits go.
  int *queue = need((size_t)cells * 4);
  memset(seen, 0, cells);
  double hedges = 0;
  FILE *lines = fopen("hedges.raw", "wb");
  if (!lines) die("cannot write", "hedges.raw");
  for (int start = 0; start < cells; start++) {
    if (works[start] != HEDGE || seen[start]) continue;
    int size = 0;
    queue[size++] = start; seen[start] = 1;
    for (int k = 0; k < size; k++)
      for (int n = 0; n < 9; n++) {
        int j = queue[k] + (n / 3 - 1) * cols + n % 3 - 1;
        if (works[j] == HEDGE && !seen[j]) { seen[j] = 1; queue[size++] = j; }
      }
    for (int k = 0; k < size; k++)
      if (size < SHORT) works[queue[k]] = 0;
      else {
        const int i = queue[k];
        hedges += metres[i]; hold[i] = metres[i] * hedge_m3 / area * 1e3f; cover[i] = wood;
        // Down the slope from the middle of the cell, to the height of the line.
        const float east = (land[i + 1] - land[i - 1]) / (2 * cell), south = (land[i + cols] - land[i - cols]) / (2 * cell), slope = hypotf(east, south);
        const float away = fminf((land[i] - floorf(land[i] / fall) * fall) / slope, cell);
        const float row[6] = { (i % cols + 0.5f) * cell - away * east / slope, (i / cols + 0.5f) * cell - away * south / slope, -south / slope, east / slope, ground[i], metres[i] };
        if (fwrite(row, 4, 6, lines) != 6) die("cannot write", "hedges.raw");
      }
  }
  fclose(lines);

  // --- The ponds ---
  float *drained = need((size_t)cells * 4);
  FILE *list = fopen("ponds.txt", "w");
  if (!list) die("cannot write", "ponds.txt");
  int ponds = 0;
  double stored = 0;
  for (int k = placed - 1; k >= 0; k--) {
    int i = order[k], next = down[i];
    drained[i] += hectares;
    int last = next >= 0 && open[i] && !open[next];
    if (open[i] && (drained[i] >= pond_ha || (last && drained[i] >= pond_ha / 3))) {
      double volume = drained[i] * pond_m3;
      int around[9], count = 0;
      for (int n = 0; n < 9; n++) { int j = i + (n / 3 - 1) * cols + n % 3 - 1; if (open[j]) around[count++] = j; }
      for (int n = 0; n < count; n++) { works[around[n]] = POND; hold[around[n]] += volume / count / area * 1e3; }
      fprintf(list, "%d %.1f %.0f\n", i, drained[i], volume);
      ponds++; stored += volume;
      drained[i] = 0;
    }
    if (next >= 0) drained[next] += drained[i];
  }
  fclose(list);

  for (int i = 0; i < cells; i++) {
    if (!inside[i]) continue;
    if (cover[i] == farm_a && living_a >= 0) cover[i] = living_a;
    else if (cover[i] == farm_b && living_b >= 0) cover[i] = living_b;
  }
  save("hold.raw", hold, (size_t)cells * 4);
  save("works.raw", works, cells);
  save("cover.raw", cover, cells);
  printf("{\"hedge_m\":%.0f,\"hedge_m3\":%.0f,\"ponds\":%d,\"pond_m3\":%.0f,\"farm_ha\":%.0f,\"bank_ha\":%.0f,\"brook_m\":%.0f}\n", hedges, hedges * hedge_m3, ponds, stored, farm, banks, brooks);
  return 0;
}
