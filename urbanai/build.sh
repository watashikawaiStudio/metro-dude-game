#!/bin/sh
set -eu
cd "$(dirname "$0")"
CXX=${CXX:-/tmp/wasi/bin/clang++}
mkdir -p obj
for f in core/src/*.cpp web.cpp; do
 [ "$f" != core/src/urbanai_c_api.cpp ] || continue
 o=obj/$(basename "$f").o
 if [ ! -f "$o" ] || [ "$f" -nt "$o" ] || [ -n "$(find core/include -newer "$o" -print -quit)" ]; then
 "$CXX" -std=c++20 -O2 -fno-exceptions -Icore/include -c "$f" -o "$o"
 fi
done
"$CXX" -mexec-model=reactor -Wl,-z,stack-size=1048576 -Wl,--strip-all obj/*.o -o urban.wasm
