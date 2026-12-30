# Firing Order for web and Android

**Unofficial.** The engine sound is [Firing Order](https://github.com/Meenic/firing-order) by Meenic:
its C++ file is used unchanged, under its MIT licence. This project adds screens, a website and an
Android app around it. It is not made or endorsed by Meenic.

- **In a browser:** https://bharathselvas.github.io/firing-order-mobile/
- **Android:** [download the APK](https://github.com/bharathselvas/firing-order-mobile/releases/latest/download/firing-order.apk) (Android 9 or newer, 64-bit)

34 engines, simulated live with no recordings. A race-dash look and a retro terminal look, touch
pedals, keyboard and game controller controls, launch control, auto-drive and WAV recording.

## Known issues

- On a warm phone the sound can crackle for a moment.
- Game controllers have not been tried with real pads.
- The website has not been tried in phone browsers, where heavy engines may crackle. Use the app.

## Controls

| | Keyboard | Controller |
|---|---|---|
| Gas, brake | `W`, `S` or the arrows | triggers |
| Gears | `X` up, `Z` down | shoulder buttons |
| Clutch | `V` | left stick down |
| Engine | left and right arrows | D-pad |
| Launch control | `B`: hold, go, stop | |

The clutch is optional: gear changes work it for you.

## Build

Needs `g++`, `python3`, Node 22, a JDK, and the Android SDK with build-tools 36.0.0, platform 36 and
NDK 28.2. Nothing else is downloaded; there is no Gradle or Emscripten.

```sh
./build.sh test      # the engine layer must sound exactly like the original program
./build.sh web       # the website, in dist/web/
./build.sh android   # the app, in dist/firing-order.apk
./build.sh serve     # the website on http://localhost:8731
```

The website must be served over HTTPS (or from localhost): browsers only play live audio from a
secure page. The app is signed with your Android debug key unless `ANDROID_KEYSTORE` names your own.

## How it fits together

```
 touch / keys / controller ──► ui/ (the screens) ──► core/ (C interface) ──► original engine ──► speaker
```

| Folder | What is in it |
|---|---|
| `vendor/firing-order/` | the original `firing-order.cpp` (commit `c189b53`) and its licence |
| `core/` | a small C interface around it, its tests, and what WebAssembly needs |
| `ui/` | the screens, shared by web and app |
| `android/` | a Java shell showing `ui/`, and the native audio output |
| `tools/` | build scripts, data generation and end-to-end tests |

`core/` follows the key handling of the original's interactive program, with two differences: a third
press of launch stops the held gas, and switching the ignition off drops it too. On the web the engine
runs as WebAssembly on the browser's audio thread; in the app it runs natively through AAudio, kept
off the slowest processor cores, where it cannot keep up.

To update the engines, replace `vendor/firing-order/firing-order.cpp` and build again. New engines
appear in the list under "Other".

## Tests

```sh
./build.sh test                       # byte-for-byte against the original
node tools/test-web.mjs               # the website in a headless Chrome, after ./build.sh web
DEBUGGABLE=1 ./build.sh android && adb install -r dist/firing-order.apk
node tools/test-app.mjs               # the app on a connected phone (it presses the screen)
node tools/test-app.mjs soak 300      # five minutes of driving, counting audio dropouts
```

## Licences

- This project's own code: MIT, see [LICENSE](LICENSE).
- The engine, `vendor/firing-order/`: MIT, copyright Meenic, see
  [its licence](vendor/firing-order/LICENSE).
- The fonts built into `ui/fonts.css`, Inter and Adwaita Mono: SIL Open Font License, see
  [licenses/](licenses/).
