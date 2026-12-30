#!/usr/bin/env bash
# dist/web/firing-order.wasm, using only the Android NDK's compiler (no Emscripten).
set -euo pipefail
cd "$(dirname "$0")/.."
NDK="${ANDROID_NDK_HOME:-$HOME/Android/Sdk/ndk/28.2.13676358}"
TC="$NDK/toolchains/llvm/prebuilt/linux-x86_64"
INC="$TC/sysroot/usr/include"
mkdir -p build/gen dist/web
# Sections 1-7 of the original (simulation and auto-driver); the rest needs files and a terminal.
awk '/^\/\/  8\. WAV FILES/{exit} {print}' vendor/firing-order/firing-order.cpp | head -n -1 > build/gen/engine.gen.h
exports=()
for f in __wasm_call_ctors cs_init cs_load cs_block cs_out cs_fields cs_pedals cs_command cs_engine_count; do
    exports+=("-Wl,--export=$f")
done
# The NDK's headers are used as if for a 32-bit ARM phone; nothing from Android is linked.
"$TC/bin/clang++" --target=wasm32-unknown-unknown -std=c++17 -O3 -fno-exceptions -fno-rtti -fno-math-errno \
    -fno-threadsafe-statics -fno-builtin-malloc -mbulk-memory -msign-ext -mnontrapping-fptoint -msimd128 \
    -nostdlib -nostdinc++ -w -D__ANDROID__ -D__ANDROID_API__=24 -D__BIONIC__ -D_LIBCPP_HAS_THREAD_API_PTHREAD \
    -D__arm__ -D__ARM_ARCH=7 -D_GNU_SOURCE -D_LIBCPP_DISABLE_AVAILABILITY \
    -isystem "$INC/c++/v1" -isystem "$INC" -isystem "$INC/arm-linux-androideabi" \
    -Icore -Ibuild/gen '-DCS_ENGINE_SOURCE="engine.gen.h"' \
    core/wasm.cpp core/wasm_rt.cpp -o dist/web/firing-order.wasm \
    -Wl,--no-entry,--allow-undefined,-z,stack-size=1048576 "${exports[@]}"
