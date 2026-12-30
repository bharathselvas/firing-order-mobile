// Takes the README pictures from dist/web in a headless Chrome: ./build.sh web && node tools/screenshots.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect } from './cdp.mjs';

const root = path.resolve('dist/web'), out = path.resolve('media'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fo-shots-'));
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}`, '--no-first-run', '--hide-scrollbars',
  '--blink-settings=primaryPointerType=4,availablePointerTypes=4', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise(ok => chrome.stderr.on('data', d => { const m = String(d).match(/127\.0\.0\.1:(\d+)/); if (m) ok(m[1]); }));
const page = await connect((await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page').webSocketDebuggerUrl);
const url = `http://127.0.0.1:${server.address().port}/`;
const size = (width, height, scale, mobile) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
const shot = async name => { await page.shot(`${out}/${name}.png`); console.log('media/' + name + '.png'); };

try {
  /* phone */
  await size(844, 390, 2, true);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.send('Page.navigate', { url });
  await page.sleep(2500);
  await shot('intro');
  const start = await page.centre('#start');
  await page.touch('touchStart', [start]); await page.sleep(1100); await page.touch('touchEnd', []);
  await page.sleep(4500);
  const gas = await page.centre('.pedal[data-p=gas]');
  await page.run('shift(1)'); await page.sleep(600);
  await page.touch('touchStart', [gas]); await page.sleep(2600);
  await page.run('shift(1)'); await page.sleep(1300);
  await shot('dash');
  await page.run(`setSetting('look', 'term')`); await page.sleep(350);
  await shot('retro');
  await page.run(`setSetting('look', 'dash')`);
  await page.touch('touchEnd', []);
  await page.run('choose(0, true)'); await page.sleep(900);
  await shot('engine-card');
  await page.sleep(1600);
  await page.run(`show('engines')`); await page.sleep(500);
  await shot('engines');
  await page.run(`show('back'); show('setup')`); await page.sleep(500);
  await shot('setup');

  /* desktop */
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1440, 860, 1, false);
  await page.run('localStorage.clear()');
  await page.send('Page.reload');
  await page.sleep(1800);
  await page.hold('Enter', 1200);
  await page.sleep(4500);
  await page.tap('x'); await page.sleep(600);
  await page.tap('t');                                             // traction off, so the wheels can spin
  const w = page.hold('w', 3200);
  await page.sleep(2700);
  await shot('desktop');
  await w;
  if (page.errors.length) console.log('page errors:', page.errors.slice(0, 3));
} finally {
  page.close(); chrome.kill(); server.close();
  await new Promise(r => setTimeout(r, 500));
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
