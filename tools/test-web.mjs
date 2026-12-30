// End-to-end test of dist/web in a headless Chrome: node tools/test-web.mjs
// To test a published copy instead: SITE=https://... node tools/test-web.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect } from './cdp.mjs';

const root = path.resolve('dist/web'), shots = path.resolve('build/shots'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fo-web-'));
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');

const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${tmp}/profile`, '--no-first-run', '--hide-scrollbars', '--blink-settings=primaryPointerType=4,availablePointerTypes=4', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise(ok => chrome.stderr.on('data', d => { const m = String(d).match(/127\.0\.0\.1:(\d+)/); if (m) ok(m[1]); }));
const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
const page = await connect(target.webSocketDebuggerUrl);

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const T = i => page.run(`T[${i}]`);
const url = process.env.SITE || `http://127.0.0.1:${server.address().port}/`;

try {
  /* ---- desktop, with the keyboard ---- */
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 860, deviceScaleFactor: 1, mobile: false });
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: tmp });
  await page.send('Page.navigate', { url });
  await page.sleep(1500);
  await page.run('localStorage.clear()');
  await page.shot(`${shots}/web-intro.png`);
  await page.hold('Enter', 1200);
  await page.sleep(4000);
  check(await page.run('V.screen') === 'drive', 'holding Enter starts the engine');
  const idle = await T(0);
  check(idle > 400 && idle < 1300, `idles at ${idle.toFixed(0)} rpm`);
  const loud = await page.run('Math.max(...Sound.wave().map(Math.abs))');
  check(loud > 0.01, `the engine is making sound (peak ${loud.toFixed(3)})`);
  await page.hold('w', 1500);
  await page.sleep(100);
  const revved = await T(0);
  check(revved > 2500, `W revs to ${revved.toFixed(0)} rpm`);
  await page.sleep(2500);
  await page.tap('x');
  await page.sleep(600);
  check(await T(11) === 1, 'X selects first gear');
  await page.hold('w', 2500);
  await page.sleep(100);
  const speed = await T(6);
  check(speed > 25, `drives at ${speed.toFixed(0)} km/h`);
  check(await page.run(`$('.sidelist').offsetParent !== null && $('#scope').offsetParent !== null && $('.side').offsetParent === null`), 'desktop shows the engine list and waveform, no touch pedals');
  await page.shot(`${shots}/web-drive.png`);
  const linkShown = `(() => { const a = document.querySelector('.hints a.dl'), r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`;
  check(await page.run(linkShown), 'the Android download link is fully visible');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 760, deviceScaleFactor: 1, mobile: false });
  await page.sleep(300);
  check(await page.run(linkShown), 'and still visible in a narrower window');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 860, deviceScaleFactor: 1, mobile: false });
  check(await page.run(`typeof groupEngines === 'function' && groupEngines(E.concat([{ n: 'Brand New Engine' }])).some(([title, ids]) => title === 'Other' && ids.includes(E.length))`), 'an engine added later is listed under "Other"');
  await page.hold('s', 3000);
  await page.tap('ArrowRight');
  await page.sleep(3500);
  check(await T(23) === 1 && (await T(12) & 1) === 1, 'the right arrow loads the next engine and it runs');
  await page.tap('r');
  await page.sleep(1500);
  await page.tap('r');
  await page.sleep(1200);
  const wav = fs.readdirSync(tmp).find(f => f.endsWith('.wav'));
  const bytes = wav ? fs.readFileSync(path.join(tmp, wav)) : Buffer.alloc(0);
  check(bytes.length > 100000 && bytes.toString('ascii', 0, 4) === 'RIFF', `R records a WAV file (${(bytes.length / 1024).toFixed(0)} KB)`);
  console.log(`     engine load on this computer: ${(await page.run('Sound.cpu()') * 100).toFixed(0)}%`);
  await page.tap('m');
  await page.sleep(500);
  check(await page.run('document.body.classList.contains("term")'), 'M switches to the retro look');
  await page.shot(`${shots}/web-retro.png`);
  await page.run(`document.querySelector('.term-main [data-go=setup]').click()`);
  for (const cat of ['Sound', 'Controller', 'About', 'Driving']) {
    await page.run(`document.querySelector('[data-cat=${cat}]').click()`);
    await page.sleep(150);
    if (cat === 'Controller') await page.shot(`${shots}/web-controller.png`);
  }
  await page.run(`document.querySelector('[data-key=automatic] [data-i="1"]').click()`);
  await page.send('Page.reload');
  await page.sleep(1500);
  check(await page.run('S.automatic === true && S.look === "term" && S.engine === 1'), 'settings survive a reload');

  /* ---- phone, with fingers ---- */
  await page.run('localStorage.clear()');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.send('Page.reload');
  await page.sleep(1500);
  const start = await page.centre('#start');
  await page.touch('touchStart', [start]);
  await page.sleep(1100);
  await page.touch('touchEnd', []);
  await page.sleep(4000);
  check(await page.run('V.screen') === 'drive' && await T(0) > 400, 'press and hold START works with a finger');
  const gear = await T(11), gas = await page.centre('.pedal[data-p=gas]'), brake = await page.centre('.pedal[data-p=brake]'), up = await page.centre('.shiftbtn[data-shift="1"]');
  await page.touch('touchStart', [gas, brake]);
  await page.sleep(800);
  check(await T(1) > 0.4 && await T(2) > 0.9, `two thumbs: gas ${(await T(1)).toFixed(2)} and brake ${(await T(2)).toFixed(2)} together`);
  await page.shot(`${shots}/web-phone.png`);
  await page.touch('touchEnd', []);
  await page.sleep(1500);
  await page.touch('touchStart', [gas]);
  await page.sleep(200);
  await page.touch('touchStart', [gas, up]);
  await page.sleep(150);
  await page.sleep(600);
  check(await T(11) === gear + 1, `gear up while holding the gas (gear ${gear} to ${await T(11)})`);
  await page.touch('touchEnd', []);

  /* ---- the clutch pedal can be hidden ---- */
  const brakeHeight = `document.querySelector('.pedal[data-p=brake]').getBoundingClientRect().height`;
  const clutchShown = `document.querySelector('.pedal[data-p=clutch]').offsetParent !== null`;
  const tall = await page.run(brakeHeight);
  const pickClutch = i => page.run(`show('setup'); document.querySelector('[data-cat=Driving]').click(); document.querySelector('[data-key=showClutch] [data-i="${i}"]')?.click(); show('back')`);
  await pickClutch(1); await page.sleep(300);
  check(!(await page.run(clutchShown)) && await page.run(brakeHeight) > tall + 20, 'Hide removes the clutch pedal and the brake grows');
  const held = page.hold('v', 700);
  await page.sleep(500);
  const pressed = await T(3);
  await held;
  check(pressed > 0.9, `V still works the hidden clutch (${pressed.toFixed(2)})`);
  check(await page.run(`JSON.parse(localStorage.getItem('firing-order') || '{}').showClutch === false`), 'the clutch choice is saved');
  await pickClutch(0); await page.sleep(300);
  check(await page.run(clutchShown), 'Show brings the clutch pedal back');

  /* ---- launch control: one button, three states ---- */
  for (let i = 0; i < 3; i++) await page.tap('z');                 // down to neutral
  await page.hold('s', 5000);                                       // and stopped
  const launch = () => page.run(`document.querySelector('.acts [data-do=launch]').click()`);
  const shows = () => page.run(`document.querySelector('.acts [data-do=launch]').textContent.trim() + ' | ' + document.querySelector('#msg').textContent`);
  await launch(); await page.sleep(1200);
  let seen = await shows();
  check(seen === 'GO | Launch control: press GO, or brake to cancel', `first press holds: ${seen}`);
  await launch(); await page.sleep(1500);
  seen = await shows();
  check(seen === 'STOP | Full gas held: tap brake to stop' && await T(1) > 0.5, `second press goes: ${seen}`);
  await page.shot(`${shots}/web-launch.png`);
  await launch(); await page.sleep(1000);
  seen = await shows();
  const gasNow = await T(1);
  check(seen.startsWith('LAUNCH |') && gasNow < 0.15, `third press stops: ${seen}, gas ${gasNow.toFixed(2)}`);

  /* ---- the engine list on a phone: every engine must be reachable ---- */
  await page.run(`show('engines')`);
  await page.sleep(300);
  const reachable = `(() => { const b = [...document.querySelectorAll('#elist button')].pop().getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1; })()`;
  for (let swipe = 0; swipe < 4; swipe++) {                    // drag a finger up the list
    await page.touch('touchStart', [[300, 340]]);
    for (let y = 320; y >= 80; y -= 20) { await page.touch('touchMove', [[300, y]]); await page.sleep(16); }
    await page.touch('touchEnd', []);
    await page.sleep(400);
  }
  check(await page.run(reachable), 'swiping up reaches the last engine');
  const bar = await page.run(`(() => { const t = document.querySelector('#engines .sbar i'); if (!t || !t.offsetHeight) return null; const r = t.parentElement.getBoundingClientRect(); return [r.x + r.width / 2, r.top + 8, r.bottom - 8]; })()`);
  check(bar !== null, 'the list has a scroll bar');
  if (bar) {
    await page.touch('touchStart', [[bar[0], bar[2]]]); await page.touch('touchMove', [[bar[0], bar[1]]]); await page.touch('touchEnd', []);
    await page.sleep(300);
    check(await page.run(`document.querySelector('#elist').scrollTop`) === 0, 'dragging the bar to the top returns to the first engine');
    await page.touch('touchStart', [[bar[0], bar[1]]]); await page.touch('touchMove', [[bar[0], bar[2]]]); await page.touch('touchEnd', []);
    await page.sleep(300);
    check(await page.run(reachable), 'dragging the bar to the bottom reaches the last engine');
  }
  await page.shot(`${shots}/web-engines.png`);

  check(page.errors.length === 0, `no errors in the console ${page.errors.slice(0, 3).join(' | ')}`);
} finally {
  page.close(); chrome.kill(); server.close();
  await new Promise(r => setTimeout(r, 500));
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
