// sheets: the water of each hour as the map shows it, on a grid that lies
// straight on the map (Web Mercator).
//
// Water that stands is given by the height of its surface: the page has the
// land at 1.5 m and finds where the water's edge falls. Its surface goes on a
// little over the cells around, so that edge is not the one of the 10 m
// cells. The thin water that runs over the fields is given by its depth.
//
// Reads   levels.raw (storm.c), ground.raw (channels.c)
//         places.txt  across, down (nodes), every (pixels), then the column
//                     and row of the land's grid at each node
//         params.txt  cols, rows, hours, wide, high (pixels)
// Writes  sheets.raw  for each hour, then for the highest of all: a 16-bit
//                     surface for each pixel (cm above the sea, 0 = none),
//                     then 8 bits for each (0 = dry, else the square root of
//                     the thin water's depth, 1 mm = 8)
#include "common.h"

// Water deeper than this stands (m); under it, it runs.
#define STANDS 0.05f
enum { ZERO = 10000, REACH = 2 };

int main(void) {
  const int cols = parameter("cols", NAN), rows = parameter("rows", NAN), hours = parameter("hours", NAN), wide = parameter("wide", NAN), high = parameter("high", NAN);
  const size_t cells = (size_t)cols * rows, pixels = (size_t)wide * high;
  float *ground = load("ground.raw", cells * 4);
  int across, down, every;
  FILE *file = fopen("places.txt", "r");
  if (!file || fscanf(file, "%d %d %d", &across, &down, &every) != 3) die("cannot read", "places.txt");
  float *node = need((size_t)across * down * 8);
  for (int i = 0; i < across * down * 2; i++) if (fscanf(file, "%f", node + i) != 1) die("cannot read", "places.txt");
  fclose(file);

  uint16_t *level = need(cells * 2), *surface = need(pixels * 2);
  uint8_t *film = need(pixels);
  float *top = need(cells * 4), *spread = need(cells * 4), *best = need(cells * 4);
  FILE *levels = fopen("levels.raw", "rb"), *out = fopen("sheets.raw", "wb");
  if (!levels || !out) die("cannot open", "levels.raw or sheets.raw");
  for (size_t i = 0; i < cells; i++) best[i] = -1e9f;

  for (int hour = 0; hour <= hours; hour++) {
    if (hour < hours && fread(level, 2, cells, levels) != cells) die("too short", "levels.raw");
    // `top`: the water over the ground of each cell, or in its stream (m).
    for (size_t i = 0; i < cells; i++) {
      if (hour == hours) { top[i] = best[i]; continue; }
      top[i] = level[i] && ground[i] > 0 ? ((int)level[i] - ZERO) * 1e-3f : -1e9f;
      best[i] = fmaxf(best[i], top[i]);
    }
    // Water in a stream, under its banks, is there too: its surface is lower than the land.
    #define SHOWN(i) (top[i] > STANDS || (top[i] > -1e8f && top[i] < 0))
    for (int r = 0; r < rows; r++)
      for (int c = 0; c < cols; c++) {
        const size_t i = (size_t)r * cols + c;
        if (SHOWN(i)) { spread[i] = ground[i] + top[i]; continue; }
        spread[i] = 0;
        if (ground[i] <= 0) continue;
        // The surface of the standing water around, where the land is not far under it.
        float sum = 0, weight = 0;
        for (int y = most(r - REACH, 0); y <= least(r + REACH, rows - 1); y++)
          for (int x = most(c - REACH, 0); x <= least(c + REACH, cols - 1); x++) {
            const size_t j = (size_t)y * cols + x;
            if (!SHOWN(j) || ground[j] + top[j] < ground[i] - 0.3f) continue;
            const float near = 1.f / ((x - c) * (x - c) + (y - r) * (y - r));
            sum += near * (ground[j] + top[j]);
            weight += near;
          }
        if (weight > 0) spread[i] = fminf(sum / weight, ground[i] + STANDS);
      }

    for (int y = 0; y < high; y++)
      for (int x = 0; x < wide; x++) {
        const int a = least(x / every, across - 2), b = least(y / every, down - 2);
        const float u = (float)(x - a * every) / every, v = (float)(y - b * every) / every;
        float at[2];
        for (int k = 0; k < 2; k++) {
          #define NODE(i, j) node[((size_t)(j) * across + (i)) * 2 + k]
          at[k] = (1 - v) * ((1 - u) * NODE(a, b) + u * NODE(a + 1, b)) + v * ((1 - u) * NODE(a, b + 1) + u * NODE(a + 1, b + 1)) - 0.5f;
        }
        const size_t p = (size_t)y * wide + x;
        const int c = floorf(at[0]), r = floorf(at[1]);
        surface[p] = 0;
        film[p] = 0;
        if (c < 0 || r < 0 || c >= cols - 1 || r >= rows - 1) continue;
        const float fx = at[0] - c, fy = at[1] - r;
        float sum = 0, weight = 0, thin = 0;
        for (int k = 0; k < 4; k++) {
          const size_t j = (size_t)(r + (k >> 1)) * cols + c + (k & 1);
          const float w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
          if (spread[j] > 0) { sum += w * spread[j]; weight += w; }
          if (top[j] > 0) thin += w * fminf(top[j], STANDS);
        }
        if (weight > 0.25f) surface[p] = (uint16_t)fminf(sum / weight * 100 + 0.5f, 65535);
        film[p] = (uint8_t)fminf(8 * sqrtf(thin * 1000), 255);
      }
    if (fwrite(surface, 2, pixels, out) != pixels || fwrite(film, 1, pixels, out) != pixels) die("cannot write", "sheets.raw");
  }
  fclose(out);
  return 0;
}
