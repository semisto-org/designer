#!/bin/sh
# Compiles the flood programs into native/flood/bin (Flood::Engine runs them).
set -e
cd "$(dirname "$0")"
mkdir -p bin
flags="-O3 -Wall -Wextra"
for program in channels works plan sheets change pilots; do
  cc $flags -o "bin/$program" "$program.c" -lm
done
# Speed comes from working on many cells at once: twice as many where the
# processor can (AVX2), which is chosen when it runs.
fast="$flags -ffast-math -fopenmp"
if [ "$(uname -m)" = x86_64 ]; then
  cc $fast -march=x86-64-v3 -o bin/storm-avx2 storm.c -lm
fi
cc $fast -o bin/storm.new storm.c -lm
mv bin/storm.new bin/storm
