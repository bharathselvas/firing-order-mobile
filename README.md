<a id="top"></a>
<div align="center">

<img src="ui/icon.svg" width="112" alt="Firing Order app icon">

# Firing Order

### 34 engines you can drive from your phone or your browser.

Every sound is simulated live, with no recordings. Hold the gas, shift up, hit the limiter.<br>
**No account. No ads. No tracking.**

<br>

<a href="https://github.com/bharathselvas/firing-order-mobile/releases/latest/download/firing-order.apk"><img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8E_Download_APK-Android_9%2B-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Download the Firing Order APK" height="44"></a>
&nbsp;
<a href="https://bharathselvas.github.io/firing-order-mobile/"><img src="https://img.shields.io/badge/%E2%96%B6%EF%B8%8E_Drive_it_in_your_browser-ff4d00?style=for-the-badge" alt="Drive it in your browser" height="44"></a>

<sub>Direct download of the latest version · <a href="https://github.com/bharathselvas/firing-order-mobile/releases/latest">release notes</a> · <a href="#get-the-app">install steps</a></sub>

<br>

[![Latest release](https://img.shields.io/github/v/release/bharathselvas/firing-order-mobile?label=release&color=ff4d00)](https://github.com/bharathselvas/firing-order-mobile/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/bharathselvas/firing-order-mobile/total?label=downloads&color=ff4d00)](https://github.com/bharathselvas/firing-order-mobile/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Android%20%7C%20Web-3ddc84)
![C++17](https://img.shields.io/badge/C%2B%2B-17-00599c)
![WebAssembly](https://img.shields.io/badge/WebAssembly-no%20Emscripten-654ff0)

</div>

> [!NOTE]
> **Unofficial.** The engine sound is [Firing Order](https://github.com/Meenic/firing-order) by
> **Meenic**: its C++ file is used unchanged, under its MIT licence. This project adds the screens, the
> website and the Android app around it. It is not made or endorsed by Meenic.

<br>

<p align="center">
  <img src="media/desktop.png" width="900" alt="The website on a computer: engine list, rev counter, gear, speed and a live trace of the sound">
</p>

<table align="center">
  <tr>
    <td align="center" width="50%"><img src="media/dash.png" alt="Dash: Shift lights, rev ramp, g-meter and 0–100 timer"><br><sub><b>Dash</b><br>Shift lights, rev ramp, g-meter and 0–100 timer</sub></td>
    <td align="center" width="50%"><img src="media/retro.png" alt="Retro: The terminal look of the original"><br><sub><b>Retro</b><br>The terminal look of the original</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="media/engine-card.png" alt="Firing order: When each cylinder fires, and on which side"><br><sub><b>Firing order</b><br>When each cylinder fires, and on which side</sub></td>
    <td align="center" width="50%"><img src="media/engines.png" alt="34 engines: V8s, V12s, bikes, a diesel truck, aircraft"><br><sub><b>34 engines</b><br>V8s, V12s, bikes, a diesel truck, aircraft</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="media/intro.png" alt="Start: Press and hold, like a real starter"><br><sub><b>Start</b><br>Press and hold, like a real starter</sub></td>
    <td align="center" width="50%"><img src="media/setup.png" alt="Setup: Gearbox, traction, microphone, pedals"><br><sub><b>Setup</b><br>Gearbox, traction, microphone, pedals</sub></td>
  </tr>
</table>

**Jump to:** [Get the app](#get-the-app) · [How to drive](#how-to-drive) · [Features](#features) ·
[FAQ](#faq) · [Known issues](#known-issues) · [For developers](#for-developers) · [Credits](#credits)

## Get the app

<p>
  <a href="https://github.com/bharathselvas/firing-order-mobile/releases/latest/download/firing-order.apk"><b>⬇︎ Download firing-order.apk</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/bharathselvas/firing-order-mobile/releases/latest">All releases</a>
</p>

1. On your Android phone, tap **Download firing-order.apk** above.
2. Open the downloaded file. If Android asks, allow your browser to install apps.
3. Open **Firing Order**, turn your volume up and hold **Start**.

It needs Android 9 or newer on a 64-bit phone. The app is under 1 MB.

<details>
<summary><b>Check the download is genuine (optional)</b></summary>

Compare your file with `SHA256SUMS.txt` on the release page:

```sh
sha256sum firing-order.apk
```

</details>

## How to drive

1. Hold **Start**. The starter cranks and the engine idles in neutral.
2. Tap **+** for first gear.
3. Hold **Gas**. Slide your thumb higher for more throttle.
4. Shift with **+** and **−**. Tap the engine's name to pick another of the 34.

| | Touch | Keyboard | Controller |
|---|---|---|---|
| Gas, brake | pedals | `W`, `S` or the arrows | triggers |
| Gears | **+** and **−** | `X` up, `Z` down | shoulder buttons |
| Clutch (optional) | **Clutch** | `V` | left stick down |
| Change engine | arrows, or its name | left and right arrows | D-pad |
| Launch control | **Launch**, **Go**, **Stop** | `B` | |

## Features

- **Live sound.** The original C++ simulates each cylinder, valve and exhaust pipe as you drive.
- **34 engines,** from a cross-plane V8 to a 4-rotor Wankel, a two-stroke and a fighter-plane V12.
- **A car around the engine:** manual or automatic gearbox, clutch, traction control, stalling.
- **Launch control, auto-drive, cold start** and three microphones: outside, engine bay, cabin.
- **Two looks:** a race-car dash and a retro terminal.
- **Game controllers** with analogue triggers, button remapping and rumble.
- **Record** what you hear to a WAV file.
- **Private.** The app has no internet permission at all.

## FAQ

<details>
<summary><b>Is this the official Firing Order?</b></summary>

No. [Meenic's original](https://github.com/Meenic/firing-order) is a terminal program for Windows,
macOS and Linux, and it is where the sound comes from. This is a separate project that puts it on
phones and the web.

</details>

<details>
<summary><b>Why does the sound crackle sometimes?</b></summary>

Two reasons. Some engines pop from the exhaust when you lift off, which is meant to happen. A warm
phone may also fall behind for a moment. Setup → About shows how many times that has happened.

</details>

<details>
<summary><b>Why does Android warn me about installing it?</b></summary>

Android warns about any app installed from outside the Play Store. This one is signed with a
development key, not a store key.

</details>

<details>
<summary><b>How do updates work?</b></summary>

Download the newer APK and install it over the old one. If a later version is signed with a different
key, Android will ask you to uninstall first; the release notes will say so.

</details>

<details>
<summary><b>Is there an iPhone version?</b></summary>

No app. The [website](https://bharathselvas.github.io/firing-order-mobile/) may work in Safari, but it has not been tried there.

</details>

## Known issues

- On a warm phone the sound can crackle for a moment.
- Game controllers have not been tried with real pads.
- The website has not been tried in phone browsers, where heavy engines may crackle. Use the app.

## For developers

<details>
<summary><b>Build, test and how it fits together</b></summary>

### Build

Needs `g++`, `python3`, Node 22, a JDK, and the Android SDK with build-tools 36.0.0, platform 36 and
NDK 28.2. Nothing else is downloaded: there is no Gradle and no Emscripten.

```sh
./build.sh test      # the engine layer must sound exactly like the original program
./build.sh web       # the website, in dist/web/
./build.sh android   # the app, in dist/firing-order.apk
./build.sh serve     # the website on http://localhost:8731
```

The website must be served over HTTPS (or from localhost): browsers only play live audio from a
secure page. The app is signed with your Android debug key unless `ANDROID_KEYSTORE` names your own.

### How it fits together

```
 touch / keys / controller ──► ui/ (screens) ──► core/ (C interface) ──► original engine ──► speaker
```

| Folder | What is in it |
|---|---|
| `vendor/firing-order/` | the original `firing-order.cpp` (commit `c189b53`) and its licence |
| `core/` | a small C interface around it, its tests, and what WebAssembly needs |
| `ui/` | the screens, shared by web and app |
| `android/` | a Java shell showing `ui/`, and the native audio output |
| `tools/` | build scripts, data generation, tests and README pictures |

`core/` follows the key handling of the original's interactive program, with two differences: a third
press of launch stops the held gas, and switching the ignition off drops it too. On the web the engine
runs as WebAssembly on the browser's audio thread. In the app it runs natively through AAudio, kept off
the slowest processor cores, where it cannot keep up.

To update the engines, replace `vendor/firing-order/firing-order.cpp` and build again. New engines
appear in the list under "Other".

### Tests

```sh
./build.sh test                       # byte-for-byte against the original
node tools/test-web.mjs               # the website in a headless Chrome, after ./build.sh web
DEBUGGABLE=1 ./build.sh android && adb install -r dist/firing-order.apk
node tools/test-app.mjs               # the app on a connected phone (it presses the screen)
node tools/test-app.mjs soak 300      # five minutes of driving, counting audio dropouts
node tools/screenshots.mjs            # the pictures in this README
```

</details>

## Credits

- [Firing Order](https://github.com/Meenic/firing-order) by Meenic: the engine simulation, under the
  [MIT licence](vendor/firing-order/LICENSE).
- [Inter](https://github.com/rsms/inter) and Adwaita Mono, the fonts, under the
  [SIL Open Font License](licenses/).

## License

Copyright © 2026 bharathselvas. This project's own code is under the [MIT licence](LICENSE).

<p align="right"><a href="#top">↑ Back to top</a></p>
