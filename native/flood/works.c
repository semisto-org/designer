// works: where hedges on banks and small storage ponds would go if a whole
// commune planted, and the water each keeps back.
//
// Hedges follow the contour lines of the farmland, one every `hedge_fall`
// metres of height: close together where it is steep, far apart where it is
// not. Ponds stand in the dry valleys, wherever `pond_ha` more hectares of
// land drain to one place, and at the last field before a stream.
//
// Reads   ground.raw bed.raw canal.raw (channels.c) cover.raw
//         inside.raw   1 where the works may go
//         params.txt   farm_a farm_b     the classes of farmland
//                      house_class, hard (a bit for each class the works stay clear of)
//                      wood_class        what the ground of a hedge becomes
//                      hedge_fall, hedge_m3 (kept by a metre of hedge)
//                      pond_ha, pond_m3 (kept for each hectare drained)
// Writes  hold.raw     32-bit mm each cell keeps before any of it runs
//         works.raw    8 bits a cell: 1 a hedge, 2 a pond
//         cover.raw    again, with the ground of the hedges
//         ponds.txt    cell, hectares drained, m³ for each pond
//         hedges.raw   the lines of hedge (slopes.h)
// Prints  the metres of hedge, the ponds and the water both can keep
#include "slopes.h"

// A line shorter than this many cells is left out.
enum { SHORT = 6, HEDGE = 1, POND = 2 };

int main(void) {
  cols = parameter("cols", NAN); rows = parameter("rows", NAN); cell = parameter("cell", NAN);
  const int cells = cols * rows;
  const uint8_t farm_a = parameter("farm_a", NAN), farm_b = parameter("farm_b", NAN), wood = parameter("wood_class", NAN), house = parameter("house_class", NAN);
  const float fall = parameter("hedge_fall", NAN), hedge_m3 = parameter("hedge_m3", NAN), area = cell * cell;
  float *ground = load("ground.raw", (size_t)cells * 4), *bed = load("bed.raw", (size_t)cells * 4);
  uint8_t *cover = load("cover.raw", cells), *inside = load("inside.raw", cells), *canal = load("canal.raw", cells);
  uint8_t *works = need(cells), *open = free_land(ground, bed, canal, cover, inside, built_around(ground, cover, house, 5), farm_a, farm_b, parameter("hard", NAN));
  float *hold = need((size_t)cells * 4), *land = smooth(ground, 3), *metres = need((size_t)cells * 4);

  double farm = 0;
  for (int i = 0; i < cells; i++) {
    if (inside[i] && ground[i] > 0 && (cover[i] == farm_a || cover[i] == farm_b)) farm += area / 1e4;
    if (open[i] && (metres[i] = contour(land, i, fall)) > 0) works[i] = HEDGE;
  }
  FILE *lines = fopen("hedges.raw", "wb"), *list = fopen("ponds.txt", "w");
  if (!lines || !list) die("cannot write", "hedges.raw or ponds.txt");
  const double hedges = draw_lines(lines, works, HEDGE, SHORT, ground, land, metres, fall);
  for (int i = 0; i < cells; i++) if (works[i] == HEDGE) { hold[i] = metres[i] * hedge_m3 / area * 1e3f; cover[i] = wood; }

  int *down = need((size_t)cells * 4), *order = need((size_t)cells * 4), placed = route(ground, bed, canal, down, order);
  double stored = 0;
  const int ponds = dig_ponds(list, works, POND, open, down, order, placed, parameter("pond_ha", NAN), parameter("pond_m3", NAN), hold, &stored);
  if (fclose(lines) | fclose(list)) die("cannot write", "hedges.raw or ponds.txt");

  save("hold.raw", hold, (size_t)cells * 4);
  save("works.raw", works, cells);
  save("cover.raw", cover, cells);
  printf("{\"hedge_m\":%.0f,\"hedge_m3\":%.0f,\"ponds\":%d,\"pond_m3\":%.0f,\"farm_ha\":%.0f}\n", hedges, hedges * hedge_m3, ponds, stored, farm);
  return 0;
}
