// End-to-end test of the Android app on a connected phone. Needs: DEBUGGABLE=1 ./build.sh android
//   node tools/test-app.mjs            functional checks, with real touches sent through adb
//   node tools/test-app.mjs soak 300   drive for 300 s and count audio dropouts
//   node tools/test-app.mjs switch     flick through 30 engines while driving and count dropouts
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { connect } from './cdp.mjs';

const ADB = `${process.env.ANDROID_HOME || process.env.HOME + '/Android/Sdk'}/platform-tools/adb`;
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const adbLater = (...a) => new Promise((ok, bad) => execFile(ADB, a, e => e ? bad(e) : ok()));
const APP = 'io.github.bharathselvas.firingorder', shots = 'build/shots';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = name => fs.writeFileSync(`${shots}/${name}.png`, execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const soak = process.argv[2] === 'soak' ? +process.argv[3] || 300 : 0, switching = process.argv[2] === 'switch';
let failures = 0, page, reconnects = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

async function open() {
  const list = await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(5000) })).json();
  page = await connect(list.find(t => t.type === 'page').webSocketDebuggerUrl);
}
// The developer-tools link to a phone sometimes goes quiet, so ask again on a new one.
// Only use this for questions and for actions that are safe to repeat.
async function retry(job) {
  for (let i = 0; ; i++) {
    let timer;
    try {
      return await Promise.race([job(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('no reply from the app')), 4000); })]);
    } catch (e) {
      if (i === 4) throw e;
      reconnects++; page.close(); await sleep(500); await open();
    } finally { clearTimeout(timer); }
  }
}
const run = expression => retry(() => page.run(expression));
const T = i => run(`T[${i}]`);
const at = async selector => {                              // the middle of an element, in screen pixels
  const [x, y, d] = await run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, devicePixelRatio]; })()`);
  return [Math.round(x * d), Math.round(y * d)];
};
const tap = ([x, y]) => adb('shell', 'input', 'tap', `${x}`, `${y}`);
const swipe = ([x1, y1], [x2, y2], ms) => adbLater('shell', 'input', 'swipe', `${x1}`, `${y1}`, `${x2}`, `${y2}`, `${ms}`);
const hold = (p, ms) => swipe(p, p, ms);

fs.mkdirSync(shots, { recursive: true });
adb('shell', 'am', 'force-stop', APP);
adb('logcat', '-c');
adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
await sleep(2500);
adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${adb('shell', 'pidof', APP).trim()}`);
await open();
try {
  await run('Object.assign(S, DEFAULTS, { map: {} }); save(); applyLook(); applySides(); choose(0, false)');
  check(await run('Sound.app === true'), 'the app uses the native engine');
  if (!soak) shot('app-intro');
  await hold(await at('#start'), 1400);
  await sleep(5000);
  check(await run('V.screen') === 'drive', 'press and hold START opens the drive screen');
  const idle = await T(0);
  check(idle > 400 && idle < 1300, `idles at ${idle.toFixed(0)} rpm`);

  if (switching) {
    await run(`if (!on(ON.AUTO)) act('auto')`); await sleep(5000);
    const before = await run('Sound.dropouts()');
    let worst = 0;
    for (let i = 1; i <= 30; i++) {
      await run(`if (S.engine !== ${i}) choose(${i}, false)`); await sleep(1500);
      await run(`if (!on(ON.AUTO)) act('auto')`); await sleep(500);
      worst = Math.max(worst, await run('Sound.cpu()'));
    }
    const [after, engine] = await run('[Sound.dropouts(), T[23]]');
    check(engine === 30, `reached engine ${engine + 1}`);
    check(after - before === 0, `${after - before} dropouts while switching through 30 engines, worst load ${(worst * 100).toFixed(0)}%`);
  } else if (soak) {
    await run(`if (!on(ON.AUTO)) act('auto')`);
    let worst = 0;
    const half = Math.floor(soak / 40) * 20;
    for (let s = 0; s < soak; s += 20) {
      if (s === half) { await run('if (S.engine !== 6) choose(6, false)'); await sleep(2000); await run(`if (!on(ON.AUTO)) act('auto')`); }   // the heaviest engine
      await sleep(Math.min(20, soak - s) * 1000);
      const [load, drops, where, engine, rpm] = await run('[Sound.cpu(), Sound.dropouts(), String(Sound.where()), S.engine, Math.round(T[0])]');
      worst = Math.max(worst, load);
      const mhz = Math.round(adb('shell', 'cat', `/sys/devices/system/cpu/cpu${where.split(',')[0]}/cpufreq/scaling_cur_freq`) / 1000);
      console.log(`     ${String(s + 20).padStart(4)} s  ${mhz} MHz  load ${(load * 100).toFixed(0)}%  dropouts ${drops}  core,buffer ${where}  engine ${engine}  rpm ${rpm}`);
    }
    const drops = await run('Sound.dropouts()');
    check(drops === 0, `${drops} audio dropouts in ${soak} s, worst load ${(worst * 100).toFixed(0)}% of one core`);
  } else {
    const gas = await at('.pedal[data-p=gas]'), brake = await at('.pedal[data-p=brake]'), up = await at('.shiftbtn[data-shift="1"]');
    let held = hold(gas, 2500);
    await sleep(1800);
    const revs = await T(0);
    check(revs > 2500, `the gas pedal revs to ${revs.toFixed(0)} rpm`);
    await held; await sleep(2500);
    tap(up); await sleep(800);
    check(await T(11) === 1, 'gear up selects first');
    held = hold(gas, 4000);
    await sleep(3000);
    shot('app-drive');
    const speed = await T(6);
    check(speed > 25, `drives at ${speed.toFixed(0)} km/h`);
    await held;
    const [d, gx, gy, bx, by] = await run(`(() => { const c = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; return [devicePixelRatio, ...c('.pedal[data-p=gas]'), ...c('.pedal[data-p=brake]')]; })()`);
    await retry(() => page.touch('touchStart', [[gx, gy], [bx, by]]));       // two fingers: adb cannot do this
    await sleep(700);
    const both = await run('[T[1], T[2]]');
    check(both[0] > 0.4 && both[1] > 0.9, `two thumbs: gas ${both[0].toFixed(2)} and brake ${both[1].toFixed(2)}`);
    await sleep(2500); await retry(() => page.touch('touchEnd', []));
    await run(`document.querySelector('.top [data-step="1"]').click()`); await sleep(3500);
    check(await T(23) === 1 && (await T(12) & 1) === 1, 'the next engine loads and runs');

    /* the clutch pedal can be hidden */
    await run(`setSetting('showClutch', false)`); await sleep(500);
    check(await run(`document.querySelector('.pedal[data-p=clutch]').offsetParent === null`), 'the clutch pedal can be hidden');
    await run(`setSetting('showClutch', true)`); await sleep(300);

    /* launch control: one button, three presses, from a standstill */
    for (let i = 0; i < 3; i++) await run(`shift(-1)`);
    await hold(brake, 5000);
    const button = await at('.acts [data-do=launch]');
    const label = () => run(`document.querySelector('.acts [data-do=launch]').textContent.trim()`);
    tap(button); await sleep(1500);
    check(await label() === 'GO', `LAUNCH holds the car and offers GO (shows ${await label()})`);
    tap(button); await sleep(1500);
    check(await label() === 'STOP' && await T(1) > 0.5, `GO releases with full gas and offers STOP (shows ${await label()})`);
    tap(button); await sleep(1000);
    check(await label() === 'LAUNCH' && await T(1) < 0.15, `STOP lets go of the gas (shows ${await label()}, gas ${(await T(1)).toFixed(2)})`);
    await run(`document.body.classList.remove('pad')`);

    /* every engine reachable in the list, with a finger and with the bar */
    await run(`show('engines')`); await sleep(500);
    const reachable = `(() => { const b = [...document.querySelectorAll('#elist button')].pop().getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1; })()`;
    for (let i = 0; i < 4; i++) { await swipe([300 * d, 320 * d], [300 * d, 90 * d], 250); await sleep(500); }
    check(await run(reachable), 'swiping up reaches the last engine');
    shot('app-engines');
    const [x, top, bottom] = await run(`(() => { const r = document.querySelector('#engines .sbar').getBoundingClientRect(); return [r.x + r.width / 2, r.top + 8, r.bottom - 8]; })()`);
    await swipe([x * d, bottom * d], [x * d, top * d], 600); await sleep(600);
    check(await run(`document.querySelector('#elist').scrollTop`) === 0, 'dragging the scroll bar up returns to the first engine');
    await swipe([x * d, top * d], [x * d, bottom * d], 600); await sleep(600);
    check(await run(reachable), 'dragging the scroll bar down reaches the last engine');
    await run(`show('back')`); await sleep(500);

    const gear = await T(11);
    adb('shell', 'input', 'gamepad', 'keyevent', 'KEYCODE_BUTTON_R1'); await sleep(900);
    const after = await T(11);
    check(after === gear + 1, `controller R1 shifts up (${gear} to ${after})`);
    check(await run(`document.body.classList.contains('pad')`), 'touch pedals hide while a controller is used');
    await run(`document.body.classList.remove('pad'); if (!V.rec) act('rec')`); await sleep(2000);
    await run(`if (V.rec) act('rec')`); await sleep(1000);
    const saved = await run('V.msg');
    check(/^Saved to Downloads: /.test(saved), saved);
    if (/^Saved to Downloads: /.test(saved)) {
      const file = `/sdcard/Download/${saved.split(': ')[1]}`, size = +adb('shell', `stat -c %s ${file}`).trim();
      check(size > 200000, `the recording is ${(size / 1024).toFixed(0)} KB`);
      adb('shell', 'rm', file);
    }
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(800);
    check(await run('V.screen') === 'intro', 'the back button returns to the start screen');
    const [load, drops, where] = await run('[Sound.cpu(), Sound.dropouts(), String(Sound.where())]');
    console.log(`     sound load ${(load * 100).toFixed(0)}% of one core, dropouts ${drops}, core,buffer ${where}`);
  }
  check(page.errors.length === 0, `no errors in the app ${page.errors.slice(0, 3).join(' | ')}`);
} finally {
  page.close();
  adb('forward', '--remove', 'tcp:9333');
  if (soak || switching) adb('shell', 'am', 'force-stop', APP);
}
const crash = adb('logcat', '-d', '-b', 'crash').trim();
check(!crash.includes(APP), 'the app did not crash' + (crash.includes(APP) ? '\n' + crash.slice(-2000) : ''));
if (reconnects) console.log(`     (the test link to the phone was reopened ${reconnects} times)`);
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
