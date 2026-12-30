#!/usr/bin/env bash
# dist/firing-order.apk with the Android SDK and NDK tools directly (no Gradle).
# DEBUGGABLE=1 lets Chrome's developer tools attach to the app, for testing.
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${1:-$HOME/Android/Sdk}"
NDK="${ANDROID_NDK_HOME:-$SDK/ndk/28.2.13676358}"
TOOLS="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-36/android.jar"
OUT=build/apk
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/lib/arm64-v8a" "$OUT/assets/www" dist

cp ui/{index.html,style.css,draw.js,app.js,backend.js,data.js,fonts.css,icon.svg} "$OUT/assets/www/"
cp vendor/firing-order/LICENSE "$OUT/assets/www/LICENSE-firing-order.txt"
cp LICENSE "$OUT/assets/www/LICENSE.txt"
cp -r licenses "$OUT/assets/www/"

"$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android28-clang++" -O2 -std=c++17 -shared -fPIC \
    -static-libstdc++ -Wall -Icore android/jni/native.cpp -o "$OUT/lib/arm64-v8a/libfiringorder.so" -laaudio -llog

"$TOOLS/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -o "$OUT/unsigned.apk" -I "$PLATFORM" --manifest android/AndroidManifest.xml -A "$OUT/assets" \
    ${DEBUGGABLE:+--debug-mode} "$OUT/res.zip"
javac --release 11 -classpath "$PLATFORM" -d "$OUT/classes" android/java/io/github/bharathselvas/firingorder/*.java
"$TOOLS/d8" --lib "$PLATFORM" --min-api 28 --output "$OUT/dex" "$OUT"/classes/io/github/bharathselvas/firingorder/*.class
(cd "$OUT/dex" && zip -q ../unsigned.apk classes.dex)
(cd "$OUT" && zip -q -r unsigned.apk lib)
"$TOOLS/zipalign" -P 16 -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

# Signed with this computer's Android debug key, unless ANDROID_KEYSTORE names your own key file.
# With your own key, apksigner asks for the password, or takes it from ANDROID_KEYSTORE_PASSWORD.
password=()
if [ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ]; then password=(--ks-pass env:ANDROID_KEYSTORE_PASSWORD)
elif [ -z "${ANDROID_KEYSTORE:-}" ]; then password=(--ks-pass pass:android)     # the debug key's public password
fi
"$TOOLS/apksigner" sign --ks "${ANDROID_KEYSTORE:-$HOME/.android/debug.keystore}" "${password[@]}" \
    --out dist/firing-order.apk "$OUT/aligned.apk"
rm -f dist/firing-order.apk.idsig
