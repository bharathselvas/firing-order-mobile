"""Writes ui/data.js from the engine list. With --fonts, or if it is missing, also ui/fonts.css."""
import base64, json, pathlib, subprocess, sys, tempfile

here = pathlib.Path(__file__).parent.parent / "ui"
FONTS = {  # name in CSS -> installed font, all under the SIL Open Font License (see licenses/)
    "FO Mono": "/usr/share/fonts/adwaita-mono-fonts/AdwaitaMono-Regular.ttf",
    "FO Sans": "/usr/share/fonts/rsms-inter-fonts/InterDisplay-ExtraBold.ttf",
    "FO Display": "/usr/share/fonts/rsms-inter-fonts/InterDisplay-BlackItalic.ttf",
}

engines = json.loads((here.parent / "build/engines.json").read_text())
(here / "data.js").write_text("window.ENGINES=" + json.dumps(engines, separators=(",", ":")) + ";\n")
print(len(engines), "engines")

if "--fonts" in sys.argv or not (here / "fonts.css").exists():
    css = []
    with tempfile.TemporaryDirectory() as tmp:
        for name, src in FONTS.items():
            out = pathlib.Path(tmp) / "f.woff"
            subprocess.run(["pyftsubset", src, "--unicodes=U+20-7E,U+A0-FF,U+2013-2014,U+2022,U+2026,U+2039-203A,U+2190-2193,U+2212,U+2500-25FF",
                            "--layout-features=tnum,kern", "--flavor=woff", f"--output-file={out}"], check=True)
            css.append(f'@font-face{{font-family:"{name}";src:url(data:font/woff;base64,{base64.b64encode(out.read_bytes()).decode()}) format("woff")}}')
    (here / "fonts.css").write_text("\n".join(css) + "\n")
    print(sum(len(c) for c in css) // 1024, "KB of fonts")
