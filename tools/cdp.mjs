// A tiny client for Chrome's DevTools protocol, so tests need no packages.
export async function connect(webSocketUrl) {
  const ws = new WebSocket(webSocketUrl), waiting = new Map(), errors = [];
  let id = 0;
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('cannot connect to the browser')); });
  ws.onclose = () => { for (const w of waiting.values()) w.bad(new Error('the page connection closed')); waiting.clear(); };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.bad(new Error(m.error.message)) : w.ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
  };
  const send = (method, params = {}) => new Promise((ok, bad) => { waiting.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  await send('Log.enable');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const run = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const key = (type, k) => {
    const named = { Enter: 13, ArrowRight: 39, ArrowLeft: 37, Escape: 27, ' ': 32 };
    const code = named[k] ?? k.toUpperCase().charCodeAt(0);
    return send('Input.dispatchKeyEvent', { type, key: k, windowsVirtualKeyCode: code, text: type === 'keyDown' && k.length === 1 ? k : undefined });
  };
  return {
    send, run, sleep, errors,
    async hold(k, ms) { await key('keyDown', k); await sleep(ms); await key('keyUp', k); },
    async tap(k) { await key('keyDown', k); await sleep(40); await key('keyUp', k); },
    touch: (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) }),
    centre: selector => run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`),
    async shot(path) { const { data } = await send('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(path, Buffer.from(data, 'base64')); },
    close: () => ws.close(),
  };
}
