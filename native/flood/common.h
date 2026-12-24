// What the flood programs share: their parameters, raw grids and a few
// numbers. A run happens in one directory: `params.txt` (a name and its values
// per line), raw little-endian grids written by Flood::Build, results beside.
#ifndef FLOOD_COMMON_H
#define FLOOD_COMMON_H
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define GRAVITY 9.81f
// No channel here, and no survey here.
#define NOWHERE 1e9f

static void die(const char *what, const char *name) {
  fprintf(stderr, "flood: %s %s\n", what, name);
  exit(1);
}

static inline void *need(size_t bytes) {
  void *memory = calloc(bytes ? bytes : 1, 1);
  if (!memory) die("no memory", "");
  return memory;
}

static inline void *load(const char *name, size_t bytes) {
  void *values = need(bytes);
  FILE *file = fopen(name, "rb");
  if (!file || fread(values, 1, bytes, file) != bytes) die("cannot read", name);
  fclose(file);
  return values;
}

static inline void save(const char *name, const void *values, size_t bytes) {
  FILE *file = fopen(name, "wb");
  if (!file || fwrite(values, 1, bytes, file) != bytes) die("cannot write", name);
  fclose(file);
}

// The values of a parameter, as many as asked; the default when it is not there.
static inline double parameter(const char *name, double fallback) {
  FILE *file = fopen("params.txt", "r");
  if (!file) die("cannot read", "params.txt");
  char key[64];
  double value, found = fallback;
  int known = 0;
  while (fscanf(file, "%63s %lf", key, &value) == 2)
    if (!strcmp(key, name)) { found = value; known = 1; }
  fclose(file);
  if (!known && isnan(fallback)) die("missing parameter", name);
  return found;
}

// A stream that reaches the edge of the land known comes in there, rather than
// leaves, when what comes from outside close by is most of what it drains.
static inline int entrance(double brings, double away, double upstream) { return away < 200 && brings > upstream / 2; }

// A stream that ends beside a canal runs into it: this many links, `canal` near.
static inline int mouth(const uint8_t *canal, int i, int links, int cols, int rows) {
  if (links != 1) return 0;
  for (int r = i / cols - 2; r <= i / cols + 2; r++)
    for (int c = i % cols - 2; c <= i % cols + 2; c++)
      if (r >= 0 && c >= 0 && r < rows && c < cols && canal[r * cols + c]) return 1;
  return 0;
}

// Whether a link jumps over land without survey (channels.c).
static inline int far(int a, int b, int cols) { return abs(a % cols - b % cols) > 2 || abs(a / cols - b / cols) > 2; }

static inline int least(int a, int b) { return a < b ? a : b; }
static inline int most(int a, int b) { return a > b ? a : b; }
#endif
