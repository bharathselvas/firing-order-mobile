// Runs the C++ engine (as WebAssembly) on the browser's audio thread.
registerProcessor('firing-order', class extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { wasm, engine } = options.processorOptions;
    const module = new WebAssembly.Module(wasm), env = {};
    const extra = { fmod: (a, b) => a % b, round: x => Math.sign(x) * Math.round(Math.abs(x)) };   // C rounds halves away from zero
    for (const i of WebAssembly.Module.imports(module)) env[i.name] = extra[i.name] || Math[i.name];
    this.x = new WebAssembly.Instance(module, { env }).exports;
    this.x.__wasm_call_ctors();
    this.x.cs_init(engine);
    this.blocks = 0; this.busy = 0; this.since = Date.now(); this.load = 0;
    this.next = null; this.tape = null;
    this.port.onmessage = ({ data: [name, a, b, c] }) => {
      if (name === 'pedals') this.x.cs_pedals(a, b, c);
      else if (name === 'command') this.x.cs_command(a, b);
      else if (name === 'load') { this.next = { engine: a, faded: false }; this.x.cs_command(11, 1); }   // 11 = mute
      else if (name === 'record') {
        if (a) this.tape = [];
        else if (this.tape) { this.port.postMessage({ tape: this.tape }, this.tape.map(t => t.buffer)); this.tape = null; }
      }
    };
  }
  process(_, [out]) {
    const x = this.x;
    // Building an engine takes a moment, so do it only once the old one has faded to silence.
    if (this.next) {
      if (this.next.faded) { x.cs_load(this.next.engine); x.cs_command(11, 0); this.next = null; }
      else this.next.faded = true;
    }
    const t0 = Date.now();
    x.cs_block();
    this.busy += Date.now() - t0;
    const samples = new Float32Array(x.memory.buffer, x.cs_out(), 256), left = out[0], right = out[1] ?? out[0];
    for (let i = 0; i < 128; i++) { left[i] = samples[2 * i]; right[i] = samples[2 * i + 1]; }
    if (this.tape) this.tape.push(samples.slice());
    if (this.blocks++ % 6 === 0) {
      const now = Date.now();
      if (now - this.since > 1000) { this.load = this.busy / (now - this.since); this.busy = 0; this.since = now; }
      this.port.postMessage({ fields: new Float64Array(x.memory.buffer, x.cs_fields(), 24).slice(), load: this.load });
    }
    return true;
  }
});
