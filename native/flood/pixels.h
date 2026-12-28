// The sheets the map shows: where each of their pixels, straight on the map
// (Web Mercator), falls on the grid of the land.
//
// places.txt: across, down (nodes), every (pixels), then the column and row of
// the land's grid at each node.
#ifndef FLOOD_PIXELS_H
#define FLOOD_PIXELS_H
#include "common.h"

static int nodes_across, nodes_down, node_every;
static float *nodes;

static void load_places(void) {
  FILE *file = fopen("places.txt", "r");
  if (!file || fscanf(file, "%d %d %d", &nodes_across, &nodes_down, &node_every) != 3) die("cannot read", "places.txt");
  nodes = need((size_t)nodes_across * nodes_down * 8);
  for (int i = 0; i < nodes_across * nodes_down * 2; i++) if (fscanf(file, "%f", nodes + i) != 1) die("cannot read", "places.txt");
  fclose(file);
}

// The column and row of a pixel's middle, counted from the middle of the first cell.
static inline void place_of(int x, int y, float at[2]) {
  const int a = least(x / node_every, nodes_across - 2), b = least(y / node_every, nodes_down - 2);
  const float u = (float)(x - a * node_every) / node_every, v = (float)(y - b * node_every) / node_every;
  for (int k = 0; k < 2; k++) {
    #define NODE(i, j) nodes[((size_t)(j) * nodes_across + (i)) * 2 + k]
    at[k] = (1 - v) * ((1 - u) * NODE(a, b) + u * NODE(a + 1, b)) + v * ((1 - u) * NODE(a, b + 1) + u * NODE(a + 1, b + 1)) - 0.5f;
    #undef NODE
  }
}
#endif
