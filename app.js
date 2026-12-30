/* Screens, settings, controls and drawing. The engine itself lives behind window.Sound (backend.js). */
'use strict';
const E = window.ENGINES, $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
/* these numbers mirror core/carsound.h */
const CS = { SHIFT: 0, IGNITION: 1, COLD: 2, AUTO: 3, LAUNCH: 4, BLIP: 5, AUTOMATIC: 6, TRACTION: 7, STALL: 8, MIC: 9, VOLUME: 10, MUTE: 11, CLEAR: 12 };
const F = { RPM: 0, GAS: 1, BRAKE: 2, CLUTCH: 3, MAP: 4, BOOST: 5, KMH: 6, KW: 7, NM: 8, SLIP: 9, G: 10, GEAR: 11, FLAGS: 12, RUN_NOW: 13, RUN_LAST: 14, RUN_BEST: 15, MPH_NOW: 16, MPH_LAST: 17, MPH_BEST: 18, PEAK_A: 19, PEAK_B: 20, EVENT: 21, SERIAL: 22, ENGINE: 23 };
const ON = { RUNNING: 1, STARTING: 2, LIMITER: 4, SHIFTING: 8, CLUTCH_SLIP: 16, TCS: 32, LAUNCH: 64, AUTOMATIC: 128, TCS_ON: 256, AUTO: 512, HOLDING: 1024, HELD: 2048 };
const EVENTS = ['', 'Too fast for that gear', 'Launch control needs a running engine', 'Launch control starts from a standstill'];
const GROUPS = [['V engines', ['Muscle V8', 'Supercharged V8', 'Flat-plane V8', 'Challenge V8', 'Exotic V10', 'Grand Prix V10', 'Grand Tourer V12', 'Aventador SVJ V12', 'Cosworth GMA V12', 'Nissan 350Z', 'VQ35 Trumpet V6']],
  ['Sixes, fives and fours', ['Turbo Straight-six', 'Air-cooled Flat-six', 'Rally Five-cylinder', 'Hot Hatch Four', 'Boxer Four Turbo', '2.0 TSI EA888', '2 AM Fart Can Civic', 'VW Type 1 Flat-four', '1.9 TDI']],
  ['Bikes and oddballs', ['Yamaha R1', 'Aprilia RSV4', 'Superbike Four', 'Street Triple', 'Ducati Monster 900', 'KTM 790 Duke', 'Cruiser V-twin', 'Two-stroke Dirt Bike', 'Twin-rotor Rotary', '4-Rotor Wankel', 'Fart Engine']],
  ['Heavy and airborne', ['Semi-truck Diesel', 'Radial Aircraft', 'Fighter-plane V12']]];
const PAD_ACTIONS = { up: ['Gear up', 5], down: ['Gear down', 4], cold: ['Cold start', 0], box: ['Automatic gearbox', 1], tc: ['Traction control', 2], auto: ['Auto-drive', 3], ign: ['Ignition, hold: setup', 9], mic: ['Microphone', 8], blip: ['Blip', 10], rec: ['Record', 11] };
const PAD_NAMES = { ps: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3'], xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS'] };

/* ---- settings, kept between visits ---- */
const DEFAULTS = { engine: 0, look: 'dash', mph: false, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, vib: true, volume: 80, mic: 0, automatic: false, traction: true, stall: false, paddle: false, swap: false, showClutch: true, awake: true, dead: 15, rumble: true, map: {} };
let stored = {};
try { stored = JSON.parse(localStorage.getItem('firing-order') || '{}'); } catch { /* start fresh */ }
const S = { ...DEFAULTS, ...stored, map: { ...stored.map } };
if (!(S.engine >= 0 && S.engine < E.length)) S.engine = 0;
const save = () => { try { localStorage.setItem('firing-order', JSON.stringify(S)); } catch { /* private window */ } };
const button = k => S.map[k] ?? PAD_ACTIONS[k][1];

/* ---- live state ---- */
const V = { screen: 'intro', back: 'intro', started: false, starting: false, pedal: { gas: 0, brake: 0, clutch: 0 }, key: { gas: 0, brake: 0, clutch: 0 }, pad: { gas: 0, brake: 0, clutch: 0 }, latch: 0,
  phase: 0, msg: '', msgT: 0, sweep: 0, gear: 0, serial: 0, limitT: 0, rec: false, padName: '', remap: null, sent: '', loading: null, cat: 'Driving', best: -1 };
let T = new Array(24).fill(0);
const on = f => (T[F.FLAGS] & f) !== 0;
const eng = () => E[S.engine];
const cycleOf = e => e.kind === 2 ? 1080 : e.kind === 1 ? 360 : 720;
const banked = e => Math.max(...e.bank) === 1;
const firing = e => [...e.deg.keys()].sort((a, b) => e.deg[a] - e.deg[b]).map(i => e.bank[i] ? 'R' : 'L').join(' ');
const say = m => { V.msg = m; V.msgT = 2.6; };
const buzz = ms => { if (S.vib) Sound.vibrate(ms); };

/* ---- screens ---- */
function show(name) {
  if (name === 'back') name = V.back;
  if ((name === 'setup' || name === 'engines') && (V.screen === 'intro' || V.screen === 'drive')) V.back = V.screen;
  V.screen = name;
  $$('.screen').forEach(e => e.classList.toggle('on', e.id === name));
  V.pedal = { gas: 0, brake: 0, clutch: 0 }; V.key = { gas: 0, brake: 0, clutch: 0 }; V.remap = null;
  if (name === 'setup') setup(V.cat);
  Sound.awake(S.awake && name === 'drive');
}
function applyLook() {
  document.body.classList.toggle('term', S.look === 'term');
  $('.leds').style.display = S.look === 'term' ? 'none' : 'grid';
}
function applySides() {
  document.body.classList.toggle('swap', S.swap);
  document.body.classList.toggle('noclutch', !S.showClutch);
  V.pedal.clutch = 0;                                          // never leave a hidden pedal pressed
  $$('.shiftbtn').forEach((x, i) => { const d = S.paddle === (i === 0) ? -1 : 1; x.dataset.shift = d; x.innerHTML = d > 0 ? '+<small>UP</small>' : '−<small>DOWN</small>'; });
}
function fullscreen() {
  const d = document.documentElement;
  if (!Sound.app && !document.fullscreenElement && d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

/* ---- engines ---- */
function card() {
  const e = eng(), c = $('#card');
  $('h2 small', c).textContent = String(S.engine + 1).padStart(2, '0') + ' / ' + E.length;
  $('h2 span', c).textContent = e.n;
  $('.spec', c).innerHTML = [['Displacement', e.l + ' L'], [e.kind === 2 ? 'Chambers' : 'Cylinders', e.deg.length], ['Redline', e.red.toLocaleString('en')], [e.boost ? 'Boost' : 'Idle', e.boost ? e.boost + ' bar' : e.idle]]
    .map(([a, b]) => `<div><span class="lab">${a}</span><b class="num">${b}</b></div>`).join('');
  $('#cardSeq').textContent = (banked(e) && e.deg.length > 2 ? 'Fires ' + firing(e) + '  ·  ' : '') + e.b;
  c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
  clearTimeout(card.t); card.t = setTimeout(() => c.classList.remove('on'), 2000);
}
function labels() {
  const e = eng(), n = S.engine + 1;
  $$('.ename').forEach(b => {
    if (b.closest('.sel')) b.textContent = `${n}  ${e.n}`;
    else if (b.closest('.top')) b.innerHTML = `<span>${String(n).padStart(2, '0')}</span>${e.n}`;
    else b.innerHTML = `${e.n}<small class="lab">${e.l} L · redline ${e.red.toLocaleString('en')}</small>`;
  });
  $('.facts').innerHTML = `<b class="num">${e.deg.length}</b><span class="lab">${e.kind === 2 ? 'rotor chambers' : e.deg.length > 1 ? 'cylinders' : 'cylinder'} · ${e.l} litres</span><span class="lab" style="color:var(--hot)">${banked(e) && e.deg.length > 2 ? firing(e) : 'redline ' + e.red.toLocaleString('en')}</span>`;
  $$('[data-v=blurb]').forEach(x => x.textContent = e.b);
  $$('[data-e]').forEach(b => b.classList.toggle('on-ink', +b.dataset.e === S.engine));
}
function choose(i, withCard) {
  S.engine = (i + E.length) % E.length;
  save(); labels();
  if (withCard) card();
  if (!V.started) return;
  clearTimeout(V.loading);                                    // several quick presses load only the last one
  V.loading = setTimeout(() => Sound.load(S.engine), 220);
}

/* ---- controls ---- */
function pushSettings() {
  Sound.command(CS.VOLUME, S.volume / 100); Sound.command(CS.MIC, S.mic);
  Sound.command(CS.AUTOMATIC, +S.automatic); Sound.command(CS.TRACTION, +S.traction); Sound.command(CS.STALL, +S.stall);
}
async function ignite() {
  press(false); V.hold = 0;
  if (V.started) return show('drive');
  if (V.starting) return;
  V.starting = true; $('#fault').textContent = 'Building the engine…';
  try {
    await Sound.start(S.engine);
    V.started = true; V.sweep = S.calm ? 0 : 1.3; V.sent = '';
    pushSettings();
    $('#fault').textContent = '';
    show('drive'); buzz([40, 30, 80]);
  } catch (err) { $('#fault').textContent = 'No sound: ' + err.message; }
  V.starting = false;
}
function shift(d) {
  if (!V.started) return;
  if (eng().prop) return say('No gearbox: it has a propeller');
  Sound.command(CS.SHIFT, d);
}
function setSetting(key, value) {
  S[key] = value; save();
  if (key === 'look') applyLook();
  if (key === 'swap' || key === 'paddle' || key === 'showClutch') applySides();
  if (key === 'awake') Sound.awake(value && V.screen === 'drive');
  if (V.started) pushSettings();
}
const toggles = { box: 'automatic', tc: 'traction', stall: 'stall' };
async function act(k) {
  if (k === 'look') return setSetting('look', S.look === 'term' ? 'dash' : 'term');
  if (k === 'mic') { setSetting('mic', (S.mic + 1) % 3); return say('Microphone: ' + ['outside', 'engine bay', 'cabin'][S.mic]); }
  if (k === 'units') return setSetting('mph', !S.mph);
  if (k === 'vol+' || k === 'vol-') { setSetting('volume', Math.max(0, Math.min(150, S.volume + (k === 'vol+' ? 10 : -10)))); return say('Volume ' + S.volume + '%'); }
  if (toggles[k]) { setSetting(toggles[k], !S[toggles[k]]); return say(`${{ box: 'Automatic gearbox', tc: 'Traction control', stall: 'Stalling' }[k]} ${S[toggles[k]] ? 'on' : 'off'}`); }
  if (!V.started) return;
  if (k === 'ign') return Sound.command(CS.IGNITION);
  if (k === 'cold') { say('Cold start: the engine stops first'); V.latch = 0; return Sound.command(CS.COLD); }
  if (k === 'auto') return Sound.command(CS.AUTO);
  if (k === 'launch') { V.latch = 0; return Sound.command(CS.LAUNCH); }
  if (k === 'blip') return Sound.command(CS.BLIP);
  if (k === 'clear') { say('Peaks and times cleared'); return Sound.command(CS.CLEAR); }
  if (k === 'rec') {
    V.rec = !V.rec;
    $('#rec').classList.toggle('on', V.rec);
    say(await Sound.record(V.rec));
  }
}

/* ---- setup ---- */
const SETUP = {
  Driving: [['automatic', 'Gearbox', ['Manual', 'Automatic'], [false, true]], ['traction', 'Traction control', ['On', 'Off'], [true, false]], ['stall', 'Stalling', ['Off', 'On'], [false, true]], ['paddle', 'Shift buttons', ['Thumb', 'Paddle'], [false, true]], ['swap', 'Pedal sides', ['Normal', 'Swapped'], [false, true]], ['showClutch', 'Clutch pedal', ['Show', 'Hide'], [true, false]]],
  Display: [['look', 'Look', ['Dash', 'Retro'], ['dash', 'term']], ['mph', 'Speed', ['km/h', 'mph'], [false, true]], ['calm', 'Reduce motion', ['Off', 'On'], [false, true]], ['awake', 'Keep screen on', ['On', 'Off'], [true, false]]],
  Sound: [['volume', 'Volume', 'range', 0, 150], ['mic', 'Microphone', ['Outside', 'Engine bay', 'Cabin'], [0, 1, 2]], ['vib', 'Vibration', ['On', 'Off'], [true, false]]],
  Controller: [['rumble', 'Controller rumble', ['On', 'Off'], [true, false]], ['dead', 'Stick dead zone', 'range', 0, 50]],
  About: [],
};
function row([key, label, options, a, b]) {
  if (options === 'range') return `<label class="opt"><span>${label}</span><input type="range" min="${a}" max="${b}" value="${S[key]}" data-key="${key}"></label>`;
  return `<div class="opt"><span>${label}</span><div class="seg" data-key="${key}">${options.map((o, i) => `<button class="${S[key] === a[i] ? 'on-ink' : ''}" data-i="${i}">${o}</button>`).join('')}</div></div>`;
}
const padStyle = () => /054c|dualsense|dualshock|playstation|wireless controller/i.test(V.padName) ? 'ps' : 'xbox';
function setup(cat) {
  V.cat = cat;
  $('#cats').innerHTML = Object.keys(SETUP).map(c => `<button class="${c === cat ? 'on-ink' : ''}" data-cat="${c}">${c}</button>`).join('');
  let html = SETUP[cat].map(row).join('');
  if (cat === 'Controller') {
    const names = PAD_NAMES[padStyle()];
    html = `<div class="note">${V.padName ? V.padName.replace(/[<>&]/g, '') : 'Connect a controller and press a button on it.'}<br>Triggers are gas and brake, left stick down is the clutch, the D-pad changes engine and volume. Choose an action below, then press the button you want for it.</div>
      <div class="maps">${Object.entries(PAD_ACTIONS).map(([k, [label]]) => `<button data-remap="${k}" class="${V.remap === k ? 'on-ink' : ''}">${label}<b>${V.remap === k ? 'press a button' : names[button(k)] ?? 'button ' + button(k)}</b></button>`).join('')}<button data-remap="reset">Reset buttons<b>defaults</b></button></div>` + html;
  }
  if (cat === 'About') {
    html = `<div class="note">An unofficial version of <b style="color:var(--ink)">Firing Order</b> by Meenic (github.com/Meenic/firing-order), MIT licence. The engine sound is the original C++ code, unchanged, simulated live. No recordings.<br>This app and website: github.com/bharathselvas/firing-order-mobile (MIT). Fonts: Inter and Adwaita Mono, SIL Open Font License.</div>
      <div class="note" id="stats"></div><div class="opt"><span>All settings</span><div class="seg"><button data-reset>Reset</button></div></div>`;
  }
  $('#opts').innerHTML = html;
}

/* ---- scroll bars ---- */
function scrollbar(box) {
  const bar = box.nextElementSibling, thumb = bar.firstElementChild;
  const sync = () => {
    const track = bar.clientHeight, share = box.clientHeight / (box.scrollHeight || 1), size = Math.max(40, track * Math.min(1, share));
    thumb.hidden = share >= 1;
    thumb.style.height = size + 'px';
    thumb.style.top = box.scrollTop / (box.scrollHeight - box.clientHeight || 1) * (track - size) + 'px';
  };
  const drag = e => {
    const r = bar.getBoundingClientRect(), size = thumb.offsetHeight;
    box.scrollTop = (e.clientY - r.top - size / 2) / (r.height - size) * (box.scrollHeight - box.clientHeight);
  };
  bar.onpointerdown = e => { bar.setPointerCapture(e.pointerId); drag(e); };
  bar.onpointermove = e => { if (bar.hasPointerCapture(e.pointerId)) drag(e); };
  box.addEventListener('scroll', sync);
  new ResizeObserver(sync).observe(box);                                    // also fires when its screen opens
  new MutationObserver(sync).observe(box, { childList: true, subtree: true });
}

/* ---- touch, mouse, keyboard ---- */
document.addEventListener('click', e => {
  if (e.target.closest('#rotate')) return fullscreen();
  if (e.target.closest('#card')) return $('#card').classList.remove('on');
  const b = e.target.closest('button');
  if (!b || b.id === 'start' || b.dataset.shift) return;
  if (b.dataset.go) return show(b.dataset.go);
  if (b.dataset.step) return choose(S.engine + +b.dataset.step, V.screen === 'drive');
  if (b.dataset.do) return act(b.dataset.do);
  if (b.dataset.cat) return setup(b.dataset.cat);
  if (b.dataset.e) { choose(+b.dataset.e, true); if (V.screen === 'engines') show('back'); return; }
  if (b.dataset.remap) {
    if (b.dataset.remap === 'reset') { S.map = {}; V.remap = null; save(); } else V.remap = b.dataset.remap;
    return setup('Controller');
  }
  if ('reset' in b.dataset) { Object.assign(S, DEFAULTS, { engine: S.engine, map: {} }); save(); applyLook(); applySides(); if (V.started) pushSettings(); return setup('About'); }
  const seg = b.closest('.seg[data-key]');
  if (seg) {
    const def = Object.values(SETUP).flat().find(d => d[0] === seg.dataset.key);
    setSetting(seg.dataset.key, def[3][+b.dataset.i]);
    $$('button', seg).forEach(x => x.classList.toggle('on-ink', x === b));
  }
});
document.addEventListener('input', e => { if (e.target.dataset.key) setSetting(e.target.dataset.key, +e.target.value); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerdown', () => document.body.classList.remove('pad'));
$$('.shiftbtn').forEach(b => {
  b.onpointerdown = () => shift(+b.dataset.shift);
  b.onclick = e => { if (!e.detail) shift(+b.dataset.shift); };
});
$$('.pedal').forEach(p => {
  const k = p.dataset.p;
  const at = e => { const r = p.getBoundingClientRect(); V.pedal[k] = k === 'gas' ? Math.max(.15, Math.min(1, 1.12 - (e.clientY - r.top) / r.height * 1.15)) : 1; V.latch = 0; };
  p.onpointerdown = e => { p.setPointerCapture(e.pointerId); at(e); };
  p.onpointermove = e => { if (p.hasPointerCapture(e.pointerId)) at(e); };
  p.onpointerup = p.onpointercancel = p.onlostpointercapture = () => V.pedal[k] = 0;
});

/* press and hold to start; browsers only allow sound once the finger lifts */
const startBtn = $('#start');
let holding = false, byTouch = false;
V.hold = 0;
function press(v) {
  holding = v;
  startBtn.classList.toggle('cranking', v && !S.calm);
  if (!v) $('#startHint').textContent = 'PRESS AND HOLD';
}
function release() {
  if (!holding) return;
  const full = V.hold >= 1;
  press(false);
  if (full) { Sound.unlock(); fullscreen(); ignite(); }
}
startBtn.onpointerdown = e => { startBtn.setPointerCapture(e.pointerId); byTouch = e.pointerType !== 'mouse'; if (!byTouch) Sound.unlock(); buzz(20); press(true); };
startBtn.onpointerup = release;
startBtn.onpointercancel = () => press(false);

const HOLD = { w: 'gas', arrowup: 'gas', s: 'brake', arrowdown: 'brake', v: 'clutch' };
const KEYS = { e: 'ign', a: 'auto', b: 'launch', k: 'cold', r: 'rec', g: 'box', t: 'tc', l: 'stall', m: 'look', c: 'mic', u: 'units', ' ': 'blip', backspace: 'clear', '+': 'vol+', '=': 'vol+', '-': 'vol-' };
addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (V.screen === 'intro' && (k === 'enter' || k === ' ')) { ev.preventDefault(); if (!ev.repeat) { byTouch = false; Sound.unlock(); press(true); } return; }
  if (k === 'escape') { $('#card').classList.remove('on'); if (V.screen === 'setup' || V.screen === 'engines') show('back'); return; }
  if (V.screen !== 'drive') return;
  if (HOLD[k]) { V.key[HOLD[k]] = 1; V.latch = 0; ev.preventDefault(); return; }
  if (KEYS[k] || k === ' ') ev.preventDefault();
  if (ev.repeat) return;
  if (k >= '0' && k <= '9') V.latch = +k / 9;
  else if (k === 'x') shift(1);
  else if (k === 'z') shift(-1);
  else if (k === 'arrowright' || k === 'n') choose(S.engine + 1, true);
  else if (k === 'arrowleft' || k === 'p') choose(S.engine - 1, true);
  else if (k === 'f') fullscreen();
  else if (KEYS[k]) act(KEYS[k]);
});
addEventListener('keyup', ev => {
  const k = ev.key.toLowerCase();
  if (HOLD[k]) V.key[HOLD[k]] = 0;
  if (k === 'enter' || k === ' ') release();
});
addEventListener('blur', () => { V.key = { gas: 0, brake: 0, clutch: 0 }; V.pedal = { gas: 0, brake: 0, clutch: 0 }; });
document.addEventListener('visibilitychange', () => { if (V.started) Sound.command(CS.MUTE, +document.hidden); });
document.addEventListener('soundfault', () => say('The engine stopped: reload the page'));

/* ---- game controllers ---- */
let was = [], startHeld = 0;
function moveFocus(dx, dy) {
  const all = $$('.screen.on button, .screen.on input').filter(b => b.offsetParent);
  const cur = document.activeElement;
  if (!all.includes(cur)) return all[0]?.focus();
  const r = cur.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  let best = null, score = 1e9;
  for (const b of all) {
    const q = b.getBoundingClientRect(), x = q.x + q.width / 2 - cx, y = q.y + q.height / 2 - cy, along = x * dx + y * dy;
    if (b === cur || along <= 4) continue;
    const d = along + 2.5 * Math.abs(x * dy - y * dx);
    if (d < score) { score = d; best = b; }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' });
}
function gamepad(dt) {
  const p = Sound.pad();
  if (!p) { if (V.padName) { V.padName = ''; document.body.classList.remove('pad'); } V.pad = { gas: 0, brake: 0, clutch: 0 }; return; }
  if (!V.padName) say('Controller connected');
  V.padName = p.name;
  const dead = S.dead / 100, stick = v => Math.abs(v) < dead ? 0 : v;
  const b = p.buttons.slice(), sx = stick(p.x), sy = stick(p.y);
  if (V.screen !== 'drive') { b[14] ||= sx < -.6; b[15] ||= sx > .6; b[12] ||= sy < -.6; b[13] ||= sy > .6; }
  const tap = i => b[i] && !was[i];
  const used = b.some((v, i) => v && !was[i]) || p.gas > .1 || p.brake > .1;
  if (used) document.body.classList.add('pad');
  V.pad = { gas: p.gas < .03 ? 0 : p.gas, brake: p.brake < .03 ? 0 : p.brake, clutch: V.screen === 'drive' ? Math.max(0, sy) : 0 };
  if (p.gas > .1 || p.brake > .1) V.latch = 0;
  if (V.remap) {
    const i = b.findIndex((v, n) => v && !was[n] && n !== 6 && n !== 7 && n < 12);
    if (i >= 0) { S.map[V.remap] = i; V.remap = null; save(); setup('Controller'); }
  } else if (V.screen === 'drive') {
    const hit = k => tap(button(k));
    if (hit('up')) shift(1);
    if (hit('down')) shift(-1);
    for (const k of ['cold', 'box', 'tc', 'auto', 'mic', 'blip', 'rec']) if (hit(k)) act(k);
    const ign = button('ign');
    if (b[ign]) { startHeld += dt; if (startHeld > .7 && startHeld - dt <= .7) show('setup'); }
    else if (was[ign] && startHeld <= .7) act('ign');
    if (!b[ign]) startHeld = 0;
    if (tap(15)) choose(S.engine + 1, true);
    if (tap(14)) choose(S.engine - 1, true);
    if (tap(12)) act('vol+');
    if (tap(13)) act('vol-');
  } else {
    startHeld = 0;
    if (tap(12)) moveFocus(0, -1);
    if (tap(13)) moveFocus(0, 1);
    if (tap(14)) moveFocus(-1, 0);
    if (tap(15)) moveFocus(1, 0);
    if (tap(1)) show(V.screen === 'intro' ? 'intro' : 'back');
    if (tap(0)) {
      const el = document.activeElement;
      if (V.screen === 'intro' && (!el?.matches('button') || el === startBtn)) { Sound.unlock(); ignite(); }
      else el?.click?.();
    }
  }
  was = b;
}

/* the Android back button: leave a menu, then the drive screen; false closes the app */
window.appBack = () => {
  if (V.screen === 'setup' || V.screen === 'engines') { show('back'); return true; }
  if (V.screen === 'drive') { show('intro'); return true; }
  return false;
};

/* ---- the frame loop ---- */
const fmt = v => v > 0 ? v.toFixed(2) : '–.––';
function put(values) {
  for (const k in values) $$(`[data-v="${k}"]`).forEach(x => { const s = String(values[k]); if (x.textContent !== s) x.textContent = s; });
}
function scope() {
  const c = $('#scope'), x = ctx(c);
  if (!x) return;
  const [g, w, h] = x, data = Sound.wave();
  g.strokeStyle = S.look === 'term' ? css('--yel') : css('--hot'); g.lineWidth = 1.5; g.beginPath();
  if (!data) { g.moveTo(0, h / 2); g.lineTo(w, h / 2); }
  else {
    let from = 0;                                             // start at a rising zero crossing so the trace holds still
    for (let i = 1; i < 900; i++) if (data[i - 1] < 0 && data[i] >= 0) { from = i; break; }
    const span = data.length - 900;
    for (let px = 0; px <= w; px += 2) { const y = h / 2 - data[from + Math.floor(px / w * span)] * h * .9; px ? g.lineTo(px, y) : g.moveTo(px, y); }
  }
  g.stroke();
}
function status() {
  if (Sound.needsTap) return 'Tap the screen to turn the sound on';
  if (V.msgT > 0) return V.msg;
  if (on(ON.HELD)) return 'Full gas held: tap brake to stop';
  if (on(ON.HOLDING)) return 'Launch control: press GO, or brake to cancel';
  if (on(ON.LAUNCH)) return 'Launch control';
  if (Math.abs(T[F.SLIP]) > .3 && T[F.KMH] > 1) return T[F.SLIP] > 0 ? 'Wheelspin' : 'Wheels locking';
  if (on(ON.TCS)) return 'Traction control';
  if (V.limitT > 0) return 'Limiter';
  if (on(ON.CLUTCH_SLIP)) return 'Clutch slipping';
  return on(ON.AUTO) ? 'Auto-drive' : '';
}

let last = performance.now(), introPhase = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - last < 15.5) return;                               // 60 a second is plenty; 120 Hz screens would double the heat
  const dt = Math.min(.05, (now - last) / 1000) || .016; last = now;
  gamepad(dt);
  if (holding) {
    V.hold = Math.min(1, V.hold + dt / .8);
    if (V.hold >= 1) { if (byTouch) $('#startHint').textContent = 'LIFT TO START'; else { fullscreen(); ignite(); } }
  } else V.hold = Math.max(0, V.hold - dt * 3);
  $('#start i').style.width = V.hold * 100 + '%';

  if (V.started) {
    const max = k => Math.max(V.pedal[k], V.key[k], V.pad[k]);
    const gas = Math.max(max('gas'), V.latch), brake = max('brake'), clutch = max('clutch');
    const key = gas.toFixed(3) + brake.toFixed(3) + clutch.toFixed(3);
    if (key !== V.sent) { V.sent = key; Sound.pedals(gas, brake, clutch); }
    T = Sound.read() || T;
  }
  const e = eng(), rpm = T[F.RPM], r = rpm / e.red, running = on(ON.RUNNING) || on(ON.STARTING);
  V.msgT = Math.max(0, V.msgT - dt);
  V.limitT = on(ON.LIMITER) ? .25 : Math.max(0, V.limitT - dt);
  if (T[F.SERIAL] !== V.serial) { V.serial = T[F.SERIAL]; if (V.serial) say(EVENTS[T[F.EVENT]]); }
  if (T[F.GEAR] !== V.gear) {
    V.gear = T[F.GEAR]; buzz(35);
    if (S.rumble) Sound.rumble(.7, 90);
    if (!S.calm) $('#gear').animate([{ transform: 'scale(1.22)', color: css('--hot') }, { transform: 'scale(1)' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  if (V.limitT > 0 && (now / 110 | 0) % 2 === 0 && V.limitTick !== (now / 110 | 0)) { V.limitTick = now / 110 | 0; buzz(12); if (S.rumble) Sound.rumble(.35, 60); }
  const best = S.mph ? T[F.MPH_LAST] : T[F.RUN_LAST];
  if (best > 0 && best !== V.best) { V.best = best; say(`${S.mph ? '0–60' : '0–100'} in ${best.toFixed(2)} s`); }

  V.phase += dt * (S.calm ? .15 : running ? .2 + r * 1.3 : .12);
  if (V.screen === 'intro') { introPhase += dt * (S.calm ? .2 : .35 + V.hold * 1.8); strip($('#introStrip'), introPhase, false); }
  if ($('#card').classList.contains('on')) { introPhase += dt * .6; strip($('#cardStrip'), introPhase, true); }
  if (V.screen === 'setup' && V.cat === 'About') {
    const s = $('#stats');
    if (s) s.textContent = V.started ? `Engine load: ${Math.round(Sound.cpu() * 100)}% of one processor core.${Sound.dropouts ? ' Audio dropouts: ' + Sound.dropouts() + '.' : ''}` : 'Start an engine to see how hard it works your device.';
  }
  if (V.screen === 'drive') {
    let shown = rpm;
    if (V.sweep > 0) { V.sweep -= dt; shown = Math.max(rpm, Math.sin(Math.PI * (1 - Math.max(0, V.sweep) / 1.3)) * e.red * 1.08); }
    const sr = shown / e.red, flash = !S.calm && r > .94 && (now / 60 | 0) % 2;
    $$('.leds i').forEach((l, i) => { const lit = (sr - .5) / .44 * 18 > i; l.style.background = flash ? css('--blu') : lit ? (i < 7 ? css('--grn') : i < 13 ? css('--yel') : css('--red')) : css('--off'); });
    $('#gear').classList.toggle('flash', !!flash);
    $('#drive').classList.toggle('hot', !S.calm && r > .95);
    const gear = e.prop ? 'P' : T[F.GEAR] || 'N', now0 = S.mph ? T[F.MPH_NOW] : T[F.RUN_NOW];
    const state = status();
    put({ rpm: Math.round(shown / 10) * 10, rpm4: String(Math.round(shown)).padStart(6), speed: Math.round(T[F.KMH] * (S.mph ? .621371 : 1)), unit: S.mph ? 'mph' : 'km/h', gear,
      nm: Math.round(T[F.NM]), kw: Math.round(T[F.KW]), bar: (T[F.MAP] * 1.013).toFixed(2), run: fmt(now0 > 0 ? now0 : best), best: fmt(S.mph ? T[F.MPH_BEST] : T[F.RUN_BEST]),
      g: (T[F.G] >= 0 ? '+' : '−') + Math.abs(T[F.G]).toFixed(2), msg: state, status: on(ON.STARTING) ? 'engine starting' : on(ON.RUNNING) ? 'engine running' : 'engine off' });
    $('#msg').textContent = state;
    $$('.term-main .lab0, .data .lab0').forEach(x => x.textContent = S.mph ? '0–60' : '0–100');
    const w = { rev: shown / (e.red * 1.08), gas: T[F.GAS], brake: T[F.BRAKE], clutch: T[F.CLUTCH] };
    for (const k in w) $$(`[data-w="${k}"]`).forEach(x => x.style.width = Math.max(0, Math.min(1, w[k])) * 100 + '%');
    $$('.pedal').forEach(x => { const v = Math.max(0, Math.min(1, T[{ gas: F.GAS, brake: F.BRAKE, clutch: F.CLUTCH }[x.dataset.p]])); x.firstElementChild.style.height = v * 100 + '%'; x.classList.toggle('full', v > .5); });
    const gb = $('#gbar i'), gx = Math.max(-1, Math.min(1, T[F.G] / 1.2)) * 50;
    gb.style.left = (gx < 0 ? 50 + gx : 50) + '%'; gb.style.width = Math.abs(gx) + '%'; gb.style.background = gx < 0 ? css('--red') : css('--grn');
    $$('[data-do=ign]').forEach(b => b.classList.toggle('on-ink', running));
    $$('[data-do=auto]').forEach(b => b.classList.toggle('on-ink', on(ON.AUTO)));
    const next = on(ON.HELD) ? 'STOP' : on(ON.HOLDING) ? 'GO' : 'LAUNCH';   // what a press does now
    put({ launch: next, launchWord: next.toLowerCase() });
    $$('[data-do=launch]').forEach(b => { b.classList.toggle('on-ink', on(ON.HOLDING)); b.classList.toggle('stop', on(ON.HELD)); });
    tach($('#tach'), shown); strip(S.look === 'term' ? $('#tstrip') : $('#strip'), V.phase, false); scope();
  }
}

/* the typed groups, as engine numbers; an engine added to the engine file later goes under Other */
function groupEngines(list) {
  const groups = GROUPS.map(([title, names]) => [title, names.map(n => list.findIndex(e => e.n === n)).filter(i => i >= 0).sort((a, b) => a - b)]);
  const listed = new Set(groups.flatMap(([, ids]) => ids));
  const other = list.map((_, i) => i).filter(i => !listed.has(i));
  if (other.length) groups.push(['Other', other]);
  return groups;
}

/* ---- build the lists, then begin ---- */
$('.leds').innerHTML = '<i></i>'.repeat(18);
$('.sidelist').innerHTML = E.map((e, i) => `<button data-e="${i}"><span>${String(i + 1).padStart(2, '0')}</span>${e.n}</button>`).join('');
$('.tlist').innerHTML = E.map((e, i) => `<button data-e="${i}">${String(i + 1).padStart(2)}  ${e.n.padEnd(20)} </button>`).join('');
$('#elist').innerHTML = '<div class="cols">' + groupEngines(E).map(([title, ids]) => `<h3 class="lab">${title}</h3>` + ids
  .map(i => `<button data-e="${i}"><span>${String(i + 1).padStart(2, '0')}</span><span>${E[i].n}</span><span>${E[i].l} L</span></button>`).join('')).join('') + '</div>';
$('#count').textContent = `${E.length}, all simulated live`;
$$('.scroller > :first-child').forEach(scrollbar);
applyLook(); applySides(); labels(); show('intro');
document.fonts.ready.then(() => requestAnimationFrame(frame));
