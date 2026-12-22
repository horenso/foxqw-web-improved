#!/bin/sh
# Run with Emscripten 3.1.74 on PATH.
set -eu
cd "$(dirname "$0")"
if [ -z "${RAYLIB_SRC:-}" ]; then
    cache=.build
    mkdir -p "$cache"
    curl -fsSL https://codeload.github.com/raysan5/raylib/tar.gz/refs/tags/5.5 -o "$cache/ray.tar.gz"
    echo "aea98ecf5bc5c5e0b789a76de0083a21a70457050ea4cc2aec7566935f5e258e  $cache/ray.tar.gz" | sha256sum -c -
    tar xzf "$cache/ray.tar.gz" -C "$cache"
    RAYLIB_SRC="$cache/raylib-5.5/src"
fi
make -C "$RAYLIB_SRC" PLATFORM=PLATFORM_WEB GRAPHICS=GRAPHICS_API_OPENGL_ES2
emcc board.c "$RAYLIB_SRC/libraylib.a" -I"$RAYLIB_SRC" -Os --no-entry \
    -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sENVIRONMENT=web \
    -sMODULARIZE -sEXPORT_ES6 -sEXPORTED_RUNTIME_METHODS=HEAP8 \
    -o board.js
sed -i 's/[[:blank:]]*$//' board.js
chmod -x board.wasm
