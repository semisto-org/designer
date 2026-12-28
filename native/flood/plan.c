// plan: what a team that brings landscapes back to life would do with a
// commune, each work where the land asks for it: water first (the valleys,
// the dry basins above the houses, the slopes), then the links between the woods,
// then the food around the villages.
//
// It reads the land as such a team does: the slope, the soil map, the real
// fields and their crops, the hedges and woods that stand. In this order:
//   basins   low green dams across the valleys, above the houses that lie low
//            beside a stream; each lets the usual flow through and holds back
//            the peak. Chosen one by one: the most houses for the least earth.
//   valleys  the wet soils beside the brooks go back to them as wet woods and
//            meadows; the brook's bed comes up, with dead wood in it
//   ways     the bottoms of the dry valleys stay under grass
//   villages around each, the nearest fields: gardens on the flattest arable
//            land, forest gardens on the rest, standard orchards on meadows
//   slopes   the steepest arable fields become forest gardens of nut trees
//   rows     arable fields planted in straight rows across the slope, one
//            kind a row, with grass lanes a machine drives through: those whose rain
//            counts most for the houses below, once the basins are there
//   links    the woods are joined by strips of trees, by the way that crosses the
//            least farmland; around each, an edge of shrubs
//   hedges   at the foot of each field, where its water leaves; and in the
//            large ones, rows of trees along the contour lines
//   ponds    in the dry valleys (slopes.h)
//   streets  yards and roofs keep the first millimetres of a rain
// Nothing brings water to a door: a basin that is full stays well under the
// buildings around it, and beside low houses, and some way down from them, the
// valley keeps its bed and its room.
//
// Reads   ground.raw bed.raw width.raw pipe.raw canal.raw upstream.raw
//         below.raw (channels.c), cover.raw
//         inside.raw   1 where the works may go
//         fields.raw   32-bit: the field each cell belongs to (0: none)
//         arable.raw   8 bits: 1 where the field is ploughed
//         soils.raw    8 bits: 1 the soil of a valley's bottom, 2 a wet one
//         standing.raw 8 bits: 1 where a hedge or a row of trees stands
//         homes.raw    8 bits: 1 where a building stands
//         doors.raw    8 bits: how many houses to protect in the cell: those the
//                      storm reached (Flood::Plan)
//         params.txt   see main()
// Writes  works.raw    8 bits a cell, the kinds below
//         basins.raw   16-bit: the basin each cell belongs to when it is full,
//                      and 32768 more on its dam
//         basins.txt   see lay_basins(); ponds.txt, hedges.raw (slopes.h)
//         chosen.txt   field, kind, hectares, slope, metres from the village:
//                      the fields that change as a whole, and which way they fall (east, south)
//         walls.txt    a dam's cells: its basin, the cell, the land there before, its top
//         visits.txt   places worth a visit: kind (0: the heart of the town), cell, hectares (or
//                      hectares drained, or paved around the heart), slope, metres from
//                      the village; for the heart, the m³ kept there
//         feet.txt     the hedges at the foot of most land: cell, hectares drained, slope, metres long
//         hold.raw, and again cover.raw ground.raw bed.raw width.raw pipe.raw
// Prints  what it made: metres, hectares, m³
#include "slopes.h"

enum { HEDGE = 1, POND = 2, WET = 3, BROOK = 4, DAM = 5, ROW = 6, WAY = 7, LINK = 8, EDGE = 9, ORCHARD = 10, FOREST = 11, GARDEN = 12, ALLEY = 13 };
enum { VALLEY = 1, DAMP = 2 };
enum { FOOT_HA = 2 };  // the least land (ha) at whose foot a hedge is told of
enum { AROUND_HEART = 250 };  // metres around the heart of the town where its roofs and streets are counted
// Where a building beside a stream lies low: this near it, and this little over its bank (m).
static float low_away, low_rise;
// How far under the buildings around it a full basin stays (m).
#define UNDER_DOORS 0.3f
// Down from a low house, its brook is left as it is until it has gone down this much (m), or this far (m).
#define SPARED_FALL 1
enum { SPARED_AWAY = 400 };
// On a plain the water stands level from one stream to the next: nothing slows
// it this near (m) a building that is no more than this over it, or under it.
enum { PLAIN_AWAY = 500 };
#define PLAIN_OVER 1.0f
#define PLAIN_UNDER 0.3f
// A brook's bed comes up by no more (m); one this deep under the land runs under a road or a bank.
#define BED_UP 0.5f
#define TOO_DEEP 2.5f
enum { SHORT = 6, POOL = 6000, BASINS = 200, HEIGHTS = 5 };

static float *ground, *bed, *width, *pipe_, *upstream;
static uint8_t *cover, *inside, *canal, *arable, *soils, *standing, *homes_at, *doors, *works;
static float *sill;  // the lowest ground of the buildings within 20 m of a cell (m), NOWHERE without
static int32_t *fields;
static int cells, *down, *order, placed, *into, *leaves, *way_up;
static float hectares;

#define STREAM(i) (bed[i] < NOWHERE)
#define DRAINS_TO(i, j) (into[i] >= into[j] && into[i] < leaves[j])

// The stream each cell drains to (-1: none), and metres to it.
static int *root;
static float *run;
static void find_roots(void) {
  root = need((size_t)cells * 4); run = need((size_t)cells * 4);
  for (int k = 0; k < placed; k++) {
    const int i = order[k], next = down[i];
    root[i] = STREAM(i) ? i : next < 0 ? -1 : root[next];
    run[i] = STREAM(i) || next < 0 ? 0 : run[next] + hypotf(i % cols - next % cols, i / cols - next / cols) * cell;
  }
}
#define LIES_LOW(i) (root[i] >= 0 && run[i] <= low_away && ground[i] - ground[root[i]] < low_rise)

// The houses to protect beside each stream.
static float *low_houses(void) {
  float *low = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) if (doors[i] && LIES_LOW(i)) low[root[i]] += doors[i];
  return low;
}

// The streams nothing slows, because a low building stands beside them or a little higher up.
static uint8_t *spared_streams(void) {
  uint8_t *spared = need(cells);
  for (int i = 0; i < cells; i++) {
    if (!homes_at[i] || !LIES_LOW(i)) continue;
    float away = 0;
    for (int j = root[i]; j >= 0 && away <= SPARED_AWAY && bed[root[i]] - bed[j] < SPARED_FALL; j = down[j], away += cell) spared[j] = 1;
  }
  return spared;
}

// The land where water held back would rise against a building.
static uint8_t *level_with_homes(void) {
  uint8_t *level = need(cells);
  const int reach = PLAIN_AWAY / cell;
  for (int i = 0; i < cells; i++) {
    if (!homes_at[i] || !LIES_LOW(i)) continue;
    for (int b = -reach; b <= reach; b++)
      for (int a = -reach; a <= reach; a++) {
        const int x = i % cols + a, y = i / cols + b, j = y * cols + x;
        if (x < 0 || y < 0 || x >= cols || y >= rows || level[j] || a * a + b * b > reach * reach) continue;
        const float over = ground[i] - ground[j];
        level[j] = over >= -PLAIN_UNDER && over <= PLAIN_OVER;
      }
  }
  return level;
}

static float *lowest_sill(void) {
  float *lowest = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) lowest[i] = NOWHERE;
  for (int i = 0; i < cells; i++) {
    if (!homes_at[i] || ground[i] <= 0) continue;
    for (int r = -2; r <= 2; r++)
      for (int c = -2; c <= 2; c++) {
        const int x = i % cols + c, y = i / cols + r;
        if (x >= 0 && y >= 0 && x < cols && y < rows) lowest[y * cols + x] = fminf(lowest[y * cols + x], ground[i]);
      }
  }
  return lowest;
}

// How much the rain of each place counts for the houses below it: each low
// one beside the streams it goes down, and each one it crosses on its way there,
// for what a km² here is of all that comes to it. A basin in between keeps most of it.
static float *threat_of(const float *low, const float *drained) {
  float *threat = need((size_t)cells * 4);
  for (int k = 0; k < placed; k++) {
    const int i = way_up[k], next = down[i];
    threat[i] = next < 0 ? 0 : threat[next] * (works[next] == DAM ? 0.3f : 1);
    if (STREAM(i)) threat[i] += low[i] / fmaxf(upstream[i], 0.1f);
    else if (doors[i] && drained[i] >= 1) threat[i] += doors[i] / fmaxf(drained[i] / 100, 0.1f);
  }
  return threat;
}

// --- The basins ---
typedef struct { int at, cells, wall; float high, area, volume, earth, open, houses, below, flow; } Basin;
static int *pool, *wall, *mark, turn;

// The basin a dam `high` metres over the bank would fill at a stream's cell:
// 0 where it would reach a road, a house, or what another one fills.
static int fill(Basin *basin, const uint8_t *taken, unsigned hard) {
  const int at = basin->at;
  const float top = ground[at] + basin->high;
  int size = 0, across = 1;
  double volume = 0, earth = basin->high * (3 + 3 * basin->high) * cell;
  turn++;
  mark[at] = turn;
  wall[0] = at;
  #define VISIT(i) for (int n = 0; n < 9; n++) { \
    const int j = NEXT_TO(i, n); \
    if (mark[j] == turn) continue; \
    if (sill[j] < top + UNDER_DOORS) return 0; \
    if (ground[j] >= top) continue; \
    mark[j] = turn; \
    if (ground[j] <= 0 || taken[j] || !inside[j] || canal[j] || hard >> cover[j] & 1) return 0; \
    if (DRAINS_TO(j, at)) { if (size == POOL) return 0; pool[size++] = j; volume += (top - ground[j]) * cell * cell; } \
    else { if (across == POOL) return 0; const float tall = top - ground[j]; wall[across++] = j; earth += tall * (3 + 3 * tall) * cell; } \
  }
  VISIT(at)
  // What lies beside the dam without draining to it belongs to the dam; the rest fills.
  for (int k = 0; k < size; k++) VISIT(pool[k])
  basin->cells = size; basin->wall = across; basin->volume = volume; basin->earth = earth;
  return size > 0;
}

// Chooses the dams and builds them into the land: basins.txt has, for each,
// its cell, the km² it holds back, m³, metres high, metres long, hectares
// when full, the low houses it helps (each counted for the share of its
// water that is held), m³ of earth, the opening (m wide, m high), and how many
// low houses stand beside the water on its way down.
static int lay_basins(const float *low, unsigned hard, uint16_t *basins, double *stored) {
  const float least_km2 = parameter("basin_km2_min", 0.4), most_km2 = parameter("basin_km2_max", 25), wanted = parameter("basin_m3_ha", NAN), released = parameter("basin_release", NAN);
  const float tallest = parameter("basin_high", NAN), longest = parameter("basin_long", 250), reach = parameter("basin_reach", 6000), opening = parameter("basin_opening", 0.5);
  const float peak = parameter("basin_peak", NAN), flood = parameter("basin_flood", NAN);
  // The fewest houses worth a dam, each for the share of its water that is held.
  const float worth_it = parameter("basin_houses", 1);
  const int number = parameter("basins", 0);
  float *held = need((size_t)cells * 4);
  int *sites = need((size_t)cells * 4), count = 0, chosen = 0;
  for (int i = 0; i < cells; i++)
    if (STREAM(i) && inside[i] && !canal[i] && pipe_[i] >= NOWHERE && upstream[i] >= least_km2 && upstream[i] <= most_km2 && !(hard >> cover[i] & 1) && down[i] >= 0) sites[count++] = i;
  Basin *best = need((size_t)count * sizeof(Basin)), *made = need(BASINS * sizeof(Basin));
  uint8_t *taken = need(cells);
  pool = need(POOL * 4); wall = need(POOL * 4); mark = need((size_t)cells * 4);
  FILE *list = fopen("basins.txt", "w"), *walls = fopen("walls.txt", "w");
  if (!list || !walls) die("cannot write", "basins.txt");
  while (chosen < least(number, BASINS)) {
    Basin pick = { 0 };
    float worth = 0;
    for (int k = 0; k < count; k++) {
      const int i = sites[k];
      if (taken[i]) continue;
      // What it would hold back that no dam above does, and how much that counts for the low houses below.
      float loose = upstream[i], helps = 0, below = 0, away = 0;
      for (int b = 0; b < chosen; b++) if (DRAINS_TO(made[b].at, i)) loose -= held[made[b].at];
      if (loose < least_km2 / 2) continue;
      int guarded = 0, beside = 0;
      for (int j = down[i]; j >= 0 && away < reach; j = down[j]) {
        away += cell;
        // A river this near would fill it before its own brook does.
        if (away <= 200 && upstream[j] > 5 && upstream[j] > 5 * upstream[i] && ground[i] - ground[j] < 2) beside = 1;
        if (taken[j]) guarded = 1;
        helps += low[j] * loose / upstream[j] * (guarded ? 0.3f : 1);
        below += low[j];
      }
      if (beside || helps < worth_it) continue;
      for (int h = 1; h <= HEIGHTS; h++) {
        Basin try = { .at = i, .high = tallest * h / HEIGHTS, .area = upstream[i] };
        if (!fill(&try, taken, hard)) break;
        if (try.wall * cell > longest) break;
        const float share = fminf(try.volume / (loose * 100 * wanted), 1), value = helps * share / powf(1000 + try.earth, parameter("basin_thrift", 0.5));
        if (try.volume < 1500 || share < 0.15f || value <= worth) continue;
        worth = value; pick = try; pick.houses = helps * share; pick.below = below;
        best[0] = try;
      }
    }
    if (!worth || pick.houses < worth_it) break;
    fill(&pick, taken, hard);
    const float top = ground[pick.at] + pick.high;
    chosen++;
    for (int k = 0; k < pick.cells; k++) { taken[pool[k]] = 1; basins[pool[k]] = chosen; }
    for (int k = 0; k < pick.wall; k++) { taken[wall[k]] = 1; works[wall[k]] = DAM; basins[wall[k]] = chosen + 32768; }
    float before = 0, from = 0;
    for (int b = 0; b < chosen - 1; b++) if (DRAINS_TO(made[b].at, pick.at)) { before += held[made[b].at]; from += made[b].flow; }
    // The opening lets the usual flow through. Its height and width set how much at most: what
    // fills the basin just as its brook's flood is over, neither too soon nor for nothing. That
    // flood is taken as a triangle: `basin_peak` at its highest (less on more land), `basin_flood` in all.
    const float alone = fmaxf(pick.area - before, 0.01f), most = peak / sqrtf(fmaxf(alone, 1));
    pick.flow = from + alone * fmaxf(fminf(most * (1 - sqrtf(fminf(pick.volume / (alone * 100 * flood), 1))), released), released / 20);
    float tall = opening, broad = pick.flow / (tall * sqrtf(GRAVITY * tall));
    if (broad > width[pick.at]) { broad = width[pick.at]; tall = powf(pick.flow / (broad * sqrtf(GRAVITY)), 2.f / 3); }
    held[pick.at] = alone * fminf(pick.volume / (alone * 100 * wanted), 1);
    pick.open = top;
    made[chosen - 1] = pick;
    fprintf(list, "%d %.3f %.0f %.2f %.0f %.2f %.1f %.0f %.2f %.2f %.0f\n", pick.at, pick.area, pick.volume, pick.high, pick.wall * cell, pick.cells * hectares, pick.houses, pick.earth, broad, tall, pick.below);
    *stored += pick.volume;
    width[pick.at] = broad; pipe_[pick.at] = tall;
  }
  if (fclose(list)) die("cannot write", "basins.txt");
  // Once all are chosen, the land rises to the top of each.
  for (int b = 0; b < chosen; b++) {
    Basin one = made[b];
    memset(taken, 0, cells);
    fill(&one, taken, 0);
    for (int k = 0; k < one.wall; k++) {
      const int i = wall[k];
      if (works[i] != DAM) continue;
      fprintf(walls, "%d %d %.2f %.2f\n", b + 1, i, ground[i], one.open);
      ground[i] = fmaxf(ground[i], one.open);
    }
  }
  if (fclose(walls)) die("cannot write", "walls.txt");
  free(held); free(sites); free(best); free(made); free(taken);
  return chosen;
}

// --- The links between the woods ---
static int *parent;
static int own(int k) { while (parent[k] != k) k = parent[k] = parent[parent[k]]; return k; }
typedef struct { float cost; int a, b; } Pass;
static int by_cost(const void *a, const void *b) { const float x = ((const Pass *)a)->cost, y = ((const Pass *)b)->cost; return (x > y) - (x < y); }

// The patches of what `is` marks, of so many cells at least: their number, from 1, for each cell.
static int patches(const uint8_t *is, int smallest, int32_t *patch) {
  int *queue = need((size_t)cells * 4), count = 0;
  memset(patch, 0, (size_t)cells * 4);
  for (int start = 0; start < cells; start++) {
    if (!is[start] || patch[start]) continue;
    int size = 0;
    queue[size++] = start; patch[start] = count + 1;
    for (int k = 0; k < size; k++)
      for (int n = 0; n < 9; n++) {
        const int j = NEXT_TO(queue[k], n);
        if (j >= 0 && j < cells && is[j] && !patch[j]) { patch[j] = count + 1; queue[size++] = j; }
      }
    if (size >= smallest) count++; else for (int k = 0; k < size; k++) patch[queue[k]] = -1;
  }
  for (int i = 0; i < cells; i++) if (patch[i] < 0) patch[i] = 0;
  free(queue);
  return count;
}

// Joins the woods two by two, the easiest first, by the way that asks the
// least farmland; marks the cells of these ways.
static int join(const uint8_t *woods, int smallest, float farthest, const float *toll, const uint8_t *bare, uint8_t *way) {
  int32_t *patch = need((size_t)cells * 4);
  const int count = patches(woods, smallest, patch);
  float *cost = need((size_t)cells * 4);
  int *from = need((size_t)cells * 4), passes = 0, room = 1 << 16, joined = 0;
  Pass *list = need((size_t)room * sizeof(Pass));
  Heap heap = { 0 };
  for (int i = 0; i < cells; i++) { cost[i] = patch[i] ? 0 : 1e9f; from[i] = -1; if (patch[i]) push(&heap, 0, i); }
  while (heap.count) {
    const Place near = pull(&heap);
    if (near.level > cost[near.at] || near.level > farthest) continue;
    for (int n = 0; n < 9; n++) {
      const int x = near.at % cols + n % 3 - 1, y = near.at / cols + n / 3 - 1, j = y * cols + x;
      if (n == 4 || x < 1 || y < 1 || x >= cols - 1 || y >= rows - 1 || toll[j] >= 1e6f) continue;
      const float there = near.level + (toll[near.at] + toll[j]) / 2 * cell * (n % 2 ? 1 : 1.414f);
      if (there < cost[j]) { cost[j] = there; from[j] = near.at; patch[j] = patch[near.at]; push(&heap, there, j); }
    }
  }
  for (int y = 1; y < rows - 1; y++)
    for (int x = 1; x < cols - 1; x++) {
      const int i = y * cols + x, beside[2] = { i + 1, i + cols };
      for (int k = 0; k < 2; k++) {
        const int j = beside[k];
        if (!patch[i] || !patch[j] || patch[i] == patch[j] || cost[i] + cost[j] > farthest) continue;
        if (passes == room && !(list = realloc(list, (size_t)(room *= 2) * sizeof(Pass)))) die("no memory", "");
        list[passes++] = (Pass){ cost[i] + cost[j], i, j };
      }
    }
  qsort(list, passes, sizeof(Pass), by_cost);
  parent = need((size_t)(count + 1) * 4);
  for (int k = 0; k <= count; k++) parent[k] = k;
  for (int k = 0; k < passes; k++) {
    const int a = own(patch[list[k].a]), b = own(patch[list[k].b]);
    if (a == b) continue;
    parent[a] = b;
    // Counted where something is planted: elsewhere the neighbours', or trees that stand already.
    int planted = 0;
    for (int side = 0; side < 2; side++) for (int i = side ? list[k].b : list[k].a; i >= 0; i = from[i]) { way[i] = 1; planted += bare[i]; }
    joined += planted > 1;
  }
  free(patch); free(cost); free(from); free(list); free(heap.places); free(parent);
  return joined;
}

// Metres from each cell to the nearest of those `is` marks, by the crow.
static float *away_from(const uint8_t *is, float farthest) {
  float *away = need((size_t)cells * 4);
  Heap heap = { 0 };
  for (int i = 0; i < cells; i++) { away[i] = is[i] ? 0 : 1e9f; if (is[i]) push(&heap, 0, i); }
  while (heap.count) {
    const Place near = pull(&heap);
    if (near.level > away[near.at] || near.level > farthest) continue;
    for (int n = 0; n < 9; n++) {
      const int x = near.at % cols + n % 3 - 1, y = near.at / cols + n / 3 - 1, j = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const float there = near.level + cell * (n % 2 ? 1 : 1.414f);
      if (there < away[j]) { away[j] = there; push(&heap, there, j); }
    }
  }
  free(heap.places);
  return away;
}

// The cell of a patch (or a field) nearest to its middle: where to stand and look.
static int middle(const int32_t *patch, int of) {
  double x = 0, y = 0;
  int count = 0, best = -1;
  for (int i = 0; i < cells; i++) if (patch[i] == of) { x += i % cols; y += i / cols; count++; }
  float away, nearest = 1e9f;
  for (int i = 0; i < cells; i++) if (patch[i] == of && (away = hypotf(i % cols - x / count, i / cols - y / count)) < nearest) { nearest = away; best = i; }
  return best;
}

// The largest patch of one kind of work, across what it lies along: a place to visit, and its hectares.
static void visit_largest(FILE *list, int kind, int along) {
  uint8_t *is = need(cells);
  int32_t *patch = need((size_t)cells * 4);
  for (int i = 0; i < cells; i++) is[i] = works[i] == kind || works[i] == along;
  const int count = patches(is, 5, patch);
  int *size = need((size_t)(count + 1) * 4), best = 0;
  for (int i = 0; i < cells; i++) if (patch[i]) size[patch[i]] += works[i] == kind;
  for (int k = 1; k <= count; k++) if (size[k] > size[best]) best = k;
  if (best) fprintf(list, "%d %d %.2f\n", kind, middle(patch, best), size[best] * hectares);
  free(is); free(patch); free(size);
}

// Where wild life finds a home all year: the share of each cell that is one, with what is placed or without.
static float home(int i, unsigned wooded, int placed_too) {
  const float now = ground[i] <= 0 ? 0 : wooded >> cover[i] & 1 ? 1 : standing[i] ? 0.4f : 0;
  const float then[] = { 0, 0.5f, 1, 1, 1, 0.5f, 0.5f, 0.5f, 1, 1, 0.5f, 1, 0, 0.5f };
  return placed_too ? fmaxf(now, then[works[i]]) : now;
}

// The share of the farmland that has `enough` of such homes within about
// 500 m, and the hectares of the largest network of them (a gap of one cell is crossed).
static void homes(unsigned wooded, int placed_too, const uint8_t *farmland, float enough, double *served, double *network) {
  float *is = need((size_t)cells * 4);
  uint8_t *linked = need(cells);
  int32_t *patch = need((size_t)cells * 4);
  double farm = 0;
  for (int i = 0; i < cells; i++) is[i] = home(i, wooded, placed_too);
  float *around = share_around(ground, is, 25);
  *served = 0;
  for (int i = 0; i < cells; i++) if (farmland[i]) { farm++; *served += around[i] >= 1 + enough; }
  *served /= fmax(farm, 1);
  for (int i = 0; i < cells; i++) if (is[i] > 0) for (int n = 0; n < 9; n++) { const int j = NEXT_TO(i, n); if ((n == 4 || n % 2) && j >= 0 && j < cells) linked[j] = 1; }
  const int count = patches(linked, 1, patch);
  double *size = need((size_t)(count + 1) * 8);
  for (int i = 0; i < cells; i++) if (inside[i]) size[patch[i]] += is[i] * hectares;
  *network = 0;
  for (int k = 1; k <= count; k++) *network = fmax(*network, size[k]);
  free(is); free(linked); free(patch); free(around); free(size);
}

// A field whose sides fall so differently that together they fall less than this share of its slope is folded.
#define FOLDED 0.6f
typedef struct { int at, cells, free, ploughed, ours; float slope, away, damp, threat, east, south; } Field;
static int by_threat(const void *a, const void *b) { const float x = ((const Field *)a)->threat, y = ((const Field *)b)->threat; return (x < y) - (x > y); }
static int by_distance(const void *a, const void *b) { const float x = ((const Field *)a)->away, y = ((const Field *)b)->away; return (x > y) - (x < y); }

int main(void) {
  cols = parameter("cols", NAN); rows = parameter("rows", NAN); cell = parameter("cell", NAN);
  cells = cols * rows;
  const float area = cell * cell;
  hectares = area / 1e4f;
  const uint8_t farm_a = parameter("farm_a", NAN), farm_b = parameter("farm_b", NAN), house = parameter("house_class", NAN);
  const unsigned hard = parameter("hard", NAN), wooded = parameter("woods", NAN), paved = parameter("paved", NAN);
  #define FARM(i) (cover[i] == farm_a || cover[i] == farm_b)
  #define WOOD(i) (wooded >> cover[i] & 1)
  ground = load("ground.raw", (size_t)cells * 4); bed = load("bed.raw", (size_t)cells * 4); width = load("width.raw", (size_t)cells * 4);
  pipe_ = load("pipe.raw", (size_t)cells * 4); upstream = load("upstream.raw", (size_t)cells * 4); fields = load("fields.raw", (size_t)cells * 4);
  cover = load("cover.raw", cells); inside = load("inside.raw", cells); canal = load("canal.raw", cells);
  arable = load("arable.raw", cells); soils = load("soils.raw", cells); standing = load("standing.raw", cells); homes_at = load("homes.raw", cells); doors = load("doors.raw", cells);
  works = need(cells);
  // Nothing on the outermost cells: every cell of a work has its eight neighbours.
  for (int i = 0; i < cells; i++) if (i % cols < 2 || i % cols >= cols - 2 || i / cols < 2 || i / cols >= rows - 2) inside[i] = 0;
  down = need((size_t)cells * 4); order = need((size_t)cells * 4); into = need((size_t)cells * 4); leaves = need((size_t)cells * 4); way_up = need((size_t)cells * 4);
  placed = route(ground, bed, canal, down, order);
  lead(ground, down, into, leaves, way_up);
  find_roots();
  low_away = parameter("low_away", 80); low_rise = parameter("low_rise", 1.5);
  sill = lowest_sill();
  uint8_t *spared = spared_streams(), *level = level_with_homes();
  // Lawns and verges are green too: where the fields are known, only they are farmed.
  int known = 0;
  for (int i = 0; i < cells && !known; i++) known = fields[i] > 0;
  #define FARMED(i) (FARM(i) && (fields[i] || !known))
  double farm = 0;
  for (int i = 0; i < cells; i++) if (inside[i] && ground[i] > 0 && FARMED(i)) farm += hectares;
  float *built = built_around(ground, cover, house, 5), *land = smooth(ground, 3), *slope = need((size_t)cells * 4);
  uint8_t *open = free_land(ground, bed, canal, cover, inside, built, farm_a, farm_b, hard);
  for (int i = 0; i < cells; i++) {
    if (!inside[i] || land[i - 1] <= 0 || land[i + 1] <= 0 || land[i - cols] <= 0 || land[i + cols] <= 0) continue;
    slope[i] = hypotf(land[i + 1] - land[i - 1], land[i + cols] - land[i - cols]) / (2 * cell);
  }

  // --- The basins ---
  uint8_t *is = need(cells);
  uint16_t *basins = need((size_t)cells * 2);
  float *low = low_houses();
  double kept_by_basins = 0;
  const int dams = lay_basins(low, hard, basins, &kept_by_basins);

  // --- The valleys ---
  const float bank_reach = parameter("bank_reach", NAN), bank_rise = parameter("bank_rise", NAN), bank_least = parameter("bank_least", NAN), brook_width = parameter("brook_width", NAN), brook_up = parameter("brook_up", 0);
  // What drains to a stream nothing slows, beside it: the room its floods need.
  #define ROOM(i) (root[i] >= 0 && (spared[root[i]] || level[i]) && run[i] <= bank_reach && ground[i] - ground[root[i]] <= bank_rise)
  #define BROOK_AT(i) (STREAM(i) && pipe_[i] >= NOWHERE && !canal[i] && width[i] <= brook_width && !spared[i] && !level[i])
  for (int i = 0; i < cells; i++) {
    if (root[i] < 0 || root[i] == i || !BROOK_AT(root[i]) || level[i] || works[i] || !inside[i] || !FARM(i) || built[i] >= 1 + BUILT || sill[i] < NOWHERE) continue;
    const float over = ground[i] - ground[root[i]];
    if ((soils[i] & DAMP && soils[i] & VALLEY && run[i] <= bank_reach && over <= bank_rise) || run[i] <= bank_least) works[i] = WET;
  }
  // The brook itself, where a wood or a wet meadow lies beside it and no house does; not where it goes under a road.
  for (int i = 0; i < cells; i++) {
    if (!inside[i] || works[i] || !BROOK_AT(i) || built[i] >= 1 + BUILT || sill[i] < NOWHERE || ground[i] - bed[i] > TOO_DEEP) continue;
    int beside = 0, crossed = 0;
    for (int n = 0; n < 9; n++) { const int j = NEXT_TO(i, n); beside += works[j] == WET || WOOD(j); crossed |= hard >> cover[j] & 1; }
    if (beside >= 2 && !crossed) { works[i] = BROOK; bed[i] += fminf(brook_up * (ground[i] - bed[i]), BED_UP); }
  }

  // --- The ways of the water over the fields ---
  float *drained = need((size_t)cells * 4);
  const float way_ha = parameter("way_ha", NAN);
  for (int k = placed - 1; k >= 0; k--) { drained[order[k]] += hectares; if (down[order[k]] >= 0) drained[down[order[k]]] += drained[order[k]]; }
  for (int i = 0; i < cells; i++) {
    if (!open[i] || !arable[i] || !(soils[i] & VALLEY) || drained[i] < way_ha) continue;
    for (int n = 0; n < 9; n++) { const int j = NEXT_TO(i, n); if ((n == 4 || n % 2) && open[j] && arable[j] && !works[j]) works[j] = WAY; }
  }

  float *threat = threat_of(low, drained);
  free(low);

  // --- Around the villages, the steepest fields, and those planted in rows ---
  int last = 0;
  for (int i = 0; i < cells; i++) last = most(last, fields[i]);
  Field *all = need((size_t)(last + 1) * sizeof(Field));
  uint8_t *choice = need(last + 1);
  // The field of each kind to go and see: the largest close to a village; the largest and steepest forest garden.
  const Field *seen[ALLEY + 1] = { 0 };
  {
    float *around = built_around(ground, cover, house, 10);
    const float village = parameter("village", 0.08);
    int32_t *patch = need((size_t)cells * 4);
    for (int i = 0; i < cells; i++) is[i] = around[i] >= 1 + village;
    patches(is, parameter("village_ha", 6) / hectares, patch);
    for (int i = 0; i < cells; i++) is[i] = patch[i] > 0;
    const float belt = parameter("belt", NAN);
    float *away = away_from(is, belt * 2);
    for (int i = 0; i < cells; i++) {
      Field *field = &all[fields[i]];
      field->at = fields[i]; field->cells++;
      field->slope += slope[i]; field->away += fminf(away[i], belt * 4); field->ploughed += arable[i]; field->ours += inside[i]; field->damp += (soils[i] & DAMP) > 0;
      field->free += open[i] && !works[i]; field->threat += threat[i];
      if (slope[i] > 0) { field->east -= (land[i + 1] - land[i - 1]) / (2 * cell); field->south -= (land[i + cols] - land[i - cols]) / (2 * cell); }
    }
    double left[3] = { parameter("garden_share", 0) * farm, parameter("forest_share", 0) * farm, parameter("orchard_share", 0) * farm };
    all[0].cells = 0;
    for (int k = 1; k <= last; k++) if (all[k].cells) { all[k].slope /= all[k].cells; all[k].away /= all[k].cells; all[k].threat /= all[k].cells; all[k].east /= all[k].cells; all[k].south /= all[k].cells; }
    double rows_left = parameter("alley_share", 0) * farm;
    const float alley_least = parameter("alley_ha_min", 1), alley_most = parameter("alley_ha_max", 12), flat = parameter("alley_flat", 0.015);
    qsort(all, last + 1, sizeof(Field), by_distance);
    const float largest = parameter("belt_field_ha", 5), steep = parameter("steep", NAN);
    #define FITS(one) ((one)->at && (one)->ours * 2 >= (one)->cells && (one)->free * 2 >= (one)->cells && (one)->damp * 2 <= (one)->cells)
    for (int k = 0; k <= last; k++) {
      const Field *one = &all[k];
      const float size = one->cells * hectares;
      if (!FITS(one)) continue;
      const int ploughed = one->ploughed * 2 > one->cells;
      int kind = 0;
      if (one->away <= belt && size <= largest && size >= 0.2f) {
        if (ploughed && one->slope < 0.05f && left[0] > 0) { kind = GARDEN; left[0] -= size; }
        else if (ploughed && left[1] > 0) { kind = FOREST; left[1] -= size; }
        else if (!ploughed && left[2] > 0) { kind = ORCHARD; left[2] -= size; }
      }
      if (!kind && ploughed && one->slope >= steep && size <= largest * 2) kind = FOREST;
      choice[one->at] = kind;
      #define DRAWS(f) (kind == FOREST ? (f)->slope * sqrtf((f)->cells) : (f)->cells / (100 + (f)->away))
      if (kind && size >= 1 && (!seen[kind] || DRAWS(one) > DRAWS(seen[kind]))) seen[kind] = one;
    }
    // Wide enough for a machine and its lanes, not so steep that it needs trees all over.
    Field *next = need((size_t)(last + 1) * sizeof(Field));
    memcpy(next, all, (size_t)(last + 1) * sizeof(Field));
    qsort(next, last + 1, sizeof(Field), by_threat);
    for (int k = 0; k <= last && rows_left > 0; k++) {
      const Field *one = &next[k];
      const float size = one->cells * hectares;
      if (!FITS(one) || choice[one->at] || one->threat <= 0 || one->ploughed * 2 <= one->cells || size < alley_least || size > alley_most || one->slope >= steep) continue;
      // Folded around a dry valley, its two sides fall towards each other: no straight row lies across both.
      if (one->slope >= flat && hypotf(one->east, one->south) < FOLDED * one->slope) continue;
      choice[one->at] = ALLEY;
      rows_left -= size;
      if (!seen[ALLEY] || one->threat * one->cells > seen[ALLEY]->threat * seen[ALLEY]->cells) seen[ALLEY] = one;
    }
    free(around); free(patch); free(away); free(threat);
  }
  FILE *list = fopen("chosen.txt", "w");
  if (!list) die("cannot write", "chosen.txt");
  for (int k = 0; k <= last; k++) if (choice[all[k].at]) fprintf(list, "%d %d %.2f %.3f %.0f %.4f %.4f\n", all[k].at, choice[all[k].at], all[k].cells * hectares, all[k].slope, all[k].away, all[k].east, all[k].south);
  if (fclose(list)) die("cannot write", "chosen.txt");
  for (int i = 0; i < cells; i++) if (choice[fields[i]] && inside[i] && FARM(i) && !works[i]) works[i] = choice[fields[i]];

  // --- The links, and the edges of the woods ---
  const int wood_cells = parameter("wood_ha", NAN) / hectares;
  int joined;
  {
    float *toll = need((size_t)cells * 4);
    for (int i = 0; i < cells; i++) {
      const int k = works[i];
      is[i] = ground[i] > 0 && WOOD(i);
      toll[i] = ground[i] <= 0 || canal[i] ? 1e6f : WOOD(i) ? 0.2f : k == WET || k == BROOK || k == FOREST || k == ALLEY ? 0.3f : STREAM(i) ? 0.6f : standing[i] ? 0.5f : k == WAY || k == ORCHARD ? 0.7f
        : cover[i] == house || built[i] >= 1 + 2 * BUILT ? 40 : hard >> cover[i] & 1 ? 6 : !inside[i] || ROOM(i) || sill[i] < NOWHERE ? 3 : arable[i] ? 1.6f : FARM(i) ? 1.3f : 2;
      // Along the side of a field rather than through it.
      if (toll[i] >= 1.2f && toll[i] <= 1.6f && inside[i] && (fields[i + 1] != fields[i] || fields[i + cols] != fields[i])) toll[i] = 0.8f;
    }
    uint8_t *way = need(cells), *bare = need(cells);
    for (int i = 0; i < cells; i++) bare[i] = inside[i] && FARM(i) && built[i] < 1 + 2 * BUILT && sill[i] >= NOWHERE && !STREAM(i) && !ROOM(i) && (!works[i] || works[i] == WAY || works[i] == ORCHARD || works[i] == GARDEN);
    joined = join(is, wood_cells, parameter("link", NAN), toll, bare, way);
    for (int i = 0; i < cells; i++) {
      if (!way[i] || !inside[i]) continue;
      for (int n = 0; n < 9; n++) { const int j = NEXT_TO(i, n); if ((n == 4 || n % 2) && bare[j]) works[j] = LINK; }
    }
    int32_t *patch = need((size_t)cells * 4);
    patches(is, wood_cells, patch);
    for (int i = 0; i < cells; i++) is[i] = patch[i] > 0;
    float *away = away_from(is, 40);
    const float edge = parameter("edge", 0);
    for (int i = 0; i < cells; i++) if (open[i] && !works[i] && !ROOM(i) && away[i] <= edge) works[i] = EDGE;
    free(toll); free(way); free(bare); free(patch); free(away);
  }

  // --- The hedges at the foot of the fields, the rows inside the large ones ---
  float *metres = need((size_t)cells * 4), *hold = need((size_t)cells * 4);
  const float fall = parameter("hedge_fall", NAN), hedge_m3 = parameter("hedge_m3", NAN);
  #define PLAIN(i) (open[i] && (!works[i] || works[i] >= ORCHARD))
  for (int i = 0; i < cells; i++) {
    if (!PLAIN(i) || slope[i] < FLAT || !fields[i] || standing[i]) continue;
    // The side of the field here: away from its own cells, towards the others.
    float east = 0, south = 0;
    for (int r = -2; r <= 2; r++)
      for (int c = -2; c <= 2; c++) {
        const int j = i + r * cols + c;
        if (fields[j] != fields[i]) { east += c; south += r; }
      }
    const float side = hypotf(east, south), falls_east = -(land[i + 1] - land[i - 1]) / (2 * cell), falls_south = -(land[i + cols] - land[i - cols]) / (2 * cell);
    if (side < 1 || (east * falls_east + south * falls_south) / side < 0.7f * slope[i]) continue;
    const int last_ = (fabsf(east) >= fabsf(south) && fields[i + (east > 0 ? 1 : -1)] != fields[i]) || (fabsf(south) >= fabsf(east) && fields[i + (south > 0 ? cols : -cols)] != fields[i]);
    if (last_) { is[i] = 2; metres[i] = cell * side / fmaxf(fabsf(east), fabsf(south)); }
  }
  const float row_ha = parameter("row_ha", NAN);
  int *size_of = need((size_t)(last + 1) * 4);
  for (int k = 0; k <= last; k++) size_of[all[k].at] = all[k].cells;
  for (int i = 0; i < cells; i++) {
    if (is[i] == 2 && metres[i] > 0) { works[i] = HEDGE; continue; }
    if (!open[i] || works[i] || !arable[i] || size_of[fields[i]] * hectares < row_ha) continue;
    int near = 0;
    for (int r = -2; r <= 2 && !near; r++) for (int c = -2; c <= 2; c++) near |= is[i + r * cols + c] == 2 && metres[i + r * cols + c] > 0;
    if (!near && (metres[i] = contour(land, i, fall)) > 0) works[i] = ROW;
  }
  FILE *lines = fopen("hedges.raw", "wb");
  if (!lines) die("cannot write", "hedges.raw");
  const double hedges = draw_lines(lines, works, HEDGE, SHORT, ground, land, metres, 0), in_rows = draw_lines(lines, works, ROW, SHORT, ground, land, metres, fall);
  if (fclose(lines)) die("cannot write", "hedges.raw");
  for (int i = 0; i < cells; i++) {
    if (works[i] == HEDGE || works[i] == ROW) hold[i] = metres[i] * hedge_m3 / area * 1e3f;
    // A short bit of hedge gives its place back to the field's own kind.
    else if (!works[i] && choice[fields[i]] && inside[i] && FARM(i)) works[i] = choice[fields[i]];
  }

  // --- The ponds ---
  for (int i = 0; i < cells; i++) open[i] = open[i] && sill[i] >= NOWHERE && (!works[i] || works[i] == HEDGE || works[i] == ROW || works[i] == WAY);
  double kept_by_ponds = 0;
  if (!(list = fopen("ponds.txt", "w"))) die("cannot write", "ponds.txt");
  const int ponds = dig_ponds(list, works, POND, open, down, order, placed, parameter("pond_ha", NAN), parameter("pond_m3", NAN), hold, &kept_by_ponds);
  if (fclose(list)) die("cannot write", "ponds.txt");

  // --- Where to go and see, and what it gives to wild life ---
  FILE *visits = fopen("visits.txt", "w");
  if (!visits) die("cannot write", "visits.txt");
  visit_largest(visits, WET, BROOK);
  // The hedges, each with the most land that drains to a point of it.
  {
    int32_t *line = need((size_t)cells * 4);
    for (int i = 0; i < cells; i++) is[i] = works[i] == HEDGE;
    const int count = patches(is, SHORT, line);
    int *foot = need((size_t)(count + 1) * 4);
    double *long_ = need((size_t)(count + 1) * 8);
    for (int i = 0; i < cells; i++) if (line[i]) { const int k = line[i]; long_[k] += metres[i]; if (!foot[k] || drained[i] > drained[foot[k]]) foot[k] = i; }
    FILE *feet = fopen("feet.txt", "w");
    if (!feet) die("cannot write", "feet.txt");
    for (int k = 1; k <= count; k++) if (drained[foot[k]] >= FOOT_HA) fprintf(feet, "%d %.1f %.3f %.0f\n", foot[k], drained[foot[k]], slope[foot[k]], long_[k]);
    if (fclose(feet)) die("cannot write", "feet.txt");
    free(line); free(foot); free(long_);
  }
  int foot = -1;
  for (int i = 0; i < cells; i++) if (works[i] == HEDGE && arable[i] && (foot < 0 || drained[i] > drained[foot])) foot = i;
  if (foot >= 0) fprintf(visits, "%d %d %.2f %.3f\n", HEDGE, foot, drained[foot], slope[foot]);
  for (int kind = ORCHARD; kind <= ALLEY; kind++)
    if (seen[kind]) fprintf(visits, "%d %d %.2f %.3f %.0f\n", kind, middle(fields, seen[kind]->at), seen[kind]->cells * hectares, seen[kind]->slope, seen[kind]->away);
  visit_largest(visits, LINK, LINK);
  const float town_mm = parameter("town_mm", 0);
  // Where most houses stand together, not the largest roof.
  const int reach = AROUND_HEART / cell;
  float *homes_near = built_around(ground, cover, house, reach);
  int heart = -1;
  for (int i = 0; i < cells; i++) if (inside[i] && cover[i] == house && (heart < 0 || homes_near[i] > homes_near[heart])) heart = i;
  if (heart >= 0) {
    double near = 0;
    for (int y = -reach; y <= reach; y++)
      for (int x = -reach; x <= reach; x++) {
        const int ax = heart % cols + x, ay = heart / cols + y;
        if (ax >= 0 && ay >= 0 && ax < cols && ay < rows && x * x + y * y <= reach * reach && paved >> cover[ay * cols + ax] & 1) near += hectares;
      }
    fprintf(visits, "0 %d %.2f %.0f\n", heart, near, near * town_mm * 10);
  }
  free(homes_near);
  if (fclose(visits)) die("cannot write", "visits.txt");
  uint8_t *farmland = need(cells);
  for (int i = 0; i < cells; i++) farmland[i] = inside[i] && FARMED(i);
  const float enough = parameter("homes_enough", 0.2);
  double served[2], network[2];
  for (int then = 0; then < 2; then++) homes(wooded, then, farmland, enough, served + then, network + then);

  // --- The streets, and the ground of it all ---
  const int wet_class = parameter("wet_class", NAN), wood_class = parameter("wood_class", NAN), strip_class = parameter("strip_class", NAN), living_a = parameter("living_a", NAN), living_b = parameter("living_b", NAN);
  double kinds[16] = { 0 }, town = 0, kept_by_town = 0, brooks = 0;
  for (int i = 0; i < cells; i++) {
    if (!inside[i] || ground[i] <= 0) continue;
    if (paved >> cover[i] & 1) { hold[i] = town_mm; town += hectares; kept_by_town += town_mm * 1e-3 * area; }
    const int kind = works[i];
    kinds[kind] += hectares;
    if (kind == BROOK) brooks += cell;
    if (kind == WET) cover[i] = wet_class;
    else if (kind == HEDGE || kind == ROW || kind == ALLEY) cover[i] = strip_class;
    else if (kind == LINK || kind == EDGE || kind == FOREST) cover[i] = wood_class;
    else if (kind == GARDEN) cover[i] = living_a;
    else if (kind == WAY || kind == ORCHARD || kind == DAM) cover[i] = living_b;
    else if (FARMED(i)) cover[i] = cover[i] == farm_a ? living_a : living_b;
  }
  save("works.raw", works, cells); save("basins.raw", basins, (size_t)cells * 2); save("hold.raw", hold, (size_t)cells * 4); save("cover.raw", cover, cells);
  save("ground.raw", ground, (size_t)cells * 4); save("bed.raw", bed, (size_t)cells * 4); save("width.raw", width, (size_t)cells * 4); save("pipe.raw", pipe_, (size_t)cells * 4);
  printf("{\"farm_ha\":%.0f,\"basins\":%d,\"basin_m3\":%.0f,\"bank_ha\":%.0f,\"brook_m\":%.0f,\"way_ha\":%.0f,\"garden_ha\":%.0f,\"forest_ha\":%.0f,\"orchard_ha\":%.0f,\"alley_ha\":%.0f,\"links\":%d,\"link_ha\":%.0f,\"edge_ha\":%.0f,"
         "\"hedge_m\":%.0f,\"row_m\":%.0f,\"hedge_m3\":%.0f,\"ponds\":%d,\"pond_m3\":%.0f,\"town_ha\":%.0f,\"town_m3\":%.0f,"
         "\"homes_share\":[%.3f,%.3f],\"network_ha\":[%.0f,%.0f]}\n",
         farm, dams, kept_by_basins, kinds[WET], brooks, kinds[WAY], kinds[GARDEN], kinds[FOREST], kinds[ORCHARD], kinds[ALLEY], joined, kinds[LINK], kinds[EDGE], hedges, in_rows, (hedges + in_rows) * hedge_m3, ponds, kept_by_ponds, town, kept_by_town, served[0], served[1], network[0], network[1]);
  return 0;
}
