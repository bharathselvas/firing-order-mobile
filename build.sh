#!/usr/bin/env bash
# ./build.sh test | web | android | all | serve | fonts
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"

data() {        # the engine list for the screens, straight from the original code
    mkdir -p build
    g++ -O1 -std=c++17 -Ivendor/firing-order tools/dump.cpp -o build/dump -pthread -ldl
    ./build/dump > build/engines.json
    python3 tools/assets.py
}
test_core() {   # our layer must play exactly what the original program plays
    mkdir -p build
    g++ -O2 -std=c++17 vendor/firing-order/firing-order.cpp -o build/fo-host -pthread -ldl
    g++ -O2 -std=c++17 -Icore core/test.cpp core/carsound.cpp -o build/test-core -pthread -ldl
    ./build/test-core ./build/fo-host
}
web() {
    data
    rm -rf dist/web     # start clean, so nothing from an old build gets published
    ./tools/build-wasm.sh
    cp ui/{index.html,style.css,draw.js,app.js,backend.js,worklet.js,data.js,fonts.css,icon.svg} dist/web/
    cp vendor/firing-order/LICENSE dist/web/LICENSE-firing-order.txt
    cp LICENSE dist/web/LICENSE.txt
    cp -r licenses dist/web/
    echo "website: dist/web/"
}
android() {
    data
    ./tools/build-apk.sh "$SDK"
    echo "app: dist/firing-order.apk"
}

case "${1:-all}" in
    test) test_core ;;
    web) web ;;
    android) android ;;
    all) test_core; android; web ;;
    fonts) data; python3 tools/assets.py --fonts ;;     # needs fonttools and the two fonts installed
    serve) exec python3 -m http.server 8731 --bind 127.0.0.1 --directory dist/web ;;
    *) echo "usage: ./build.sh test | web | android | all | serve | fonts"; exit 1 ;;
esac
