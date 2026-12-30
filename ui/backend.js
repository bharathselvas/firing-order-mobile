/* One interface, two engines behind it: WebAssembly in a browser, native C++ in the Android app. */
'use strict';
window.Sound = window.Native ? androidSound(window.Native) : webSound();

function webSound() {
  let ctx, node, analyser, fields = null, load = 0, wake = null, onTape = null, wave = new Float32Array(2048);
  const post = (...m) => node?.port.postMessage(m);
  const resume = () => { if (ctx && ctx.state !== 'running') ctx.resume(); };
  addEventListener('pointerup', resume, true);
  addEventListener('keydown', resume, true);
  return {
    app: false,
    /* browsers only allow sound after a tap, click or key: call this from one */
    unlock() { ctx ??= new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); resume(); },
    async start(engine) {
      this.unlock();
      if (!ctx.audioWorklet) throw new Error('this browser needs HTTPS (or localhost) to play live sound');
      const [wasm] = await Promise.all([fetch('firing-order.wasm').then(r => { if (!r.ok) throw new Error('engine file missing'); return r.arrayBuffer(); }), ctx.audioWorklet.addModule('worklet.js')]);
      node = new AudioWorkletNode(ctx, 'firing-order', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { wasm, engine } });
      node.port.onmessage = ({ data }) => {
        if (data.tape) return onTape?.(data.tape);
        fields = data.fields; load = data.load;
      };
      node.onprocessorerror = () => { fields = null; document.dispatchEvent(new CustomEvent('soundfault')); };
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      node.connect(analyser).connect(ctx.destination);
    },
    get needsTap() { return !!ctx && ctx.state !== 'running'; },
    load: engine => post('load', engine),
    pedals: (g, b, c) => post('pedals', g, b, c),
    command: (id, value = 0) => post('command', id, value),
    read: () => fields,
    cpu: () => load,
    wave() { if (!analyser) return null; analyser.getFloatTimeDomainData(wave); return wave; },
    record(on) {
      if (!node) return Promise.resolve('Start the engine first');
      if (on) { post('record', true); return Promise.resolve('Recording'); }
      return new Promise(done => {
        onTape = chunks => { const name = 'firing-order-' + Date.now() + '.wav'; download(wavFile(chunks), name); done('Saved ' + name); };
        post('record', false);
      });
    },
    vibrate(ms) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); },
    rumble(strength, ms) {
      const p = navigator.getGamepads?.().find(Boolean);
      p?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength }).catch(() => {});
    },
    async awake(on) {
      try {
        if (on && !wake) { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => wake = null); }
        else if (!on) await wake?.release();
      } catch { wake = null; }
    },
    pad() {
      const p = navigator.getGamepads?.().find(Boolean);
      return p && { name: p.id, buttons: p.buttons.map(b => b.value > .5), gas: p.buttons[7]?.value || 0, brake: p.buttons[6]?.value || 0, x: p.axes[0] || 0, y: p.axes[1] || 0 };
    },
  };
}

function wavFile(chunks) {
  const samples = chunks.reduce((n, c) => n + c.length, 0), v = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 192000, true);
  v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples * 2, true);
  let at = 44;
  for (const c of chunks) for (const s of c) { v.setInt16(at, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true); at += 2; }
  return new Blob([v.buffer], { type: 'audio/wav' });
}

function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* The app's Java object. It only passes strings and numbers, so lists arrive comma-separated. */
function androidSound(native) {
  let fields = null, load = 0, xruns = 0, where = [];
  document.body.classList.add('app');
  return {
    app: true,
    needsTap: false,
    unlock() {},
    async start(engine) { if (!native.start(engine)) throw new Error('the phone would not open an audio stream'); },
    load: engine => native.load(engine),
    pedals: (g, b, c) => native.pedals(g, b, c),
    command: (id, value = 0) => native.command(id, value),
    read() {
      const s = native.read();
      if (s) { const n = s.split(',').map(Number); load = n[24]; xruns = n[25]; where = [n[26], n[27]]; fields = n; }
      return fields;
    },
    cpu: () => load,
    dropouts: () => xruns,
    where: () => where,          // [processor core, buffer length in frames]
    wave: () => null,
    record: on => Promise.resolve(native.record(on)),
    vibrate: ms => native.vibrate(typeof ms === 'number' ? ms : ms.reduce((a, b) => a + b, 0)),
    rumble: (strength, ms) => native.rumble(strength, ms),
    awake: on => native.awake(on),
    pad() {
      const s = native.pad();
      if (!s) return null;
      const [mask, gas, brake, x, y, ...name] = s.split(',');
      return { name: name.join(','), buttons: Array.from({ length: 17 }, (_, i) => !!(+mask & (1 << i))), gas: +gas, brake: +brake, x: +x, y: +y };
    },
  };
}
