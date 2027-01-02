// CDP: коннект к вкладке vk.ru, reload, ловим консоль + исключения 25с.
const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find(t => t.type === 'page' && t.url.includes('vk.ru'));
if (!page) { console.log('no vk.ru page'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pend = new Map();
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const logs = [];
const fmt = a => (a || []).map(x => x.value !== undefined ? x.value : (x.description || x.type || (x.preview ? 'obj' : ''))).join(' ').slice(0, 220);
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); return; }
  if (m.method === 'Runtime.consoleAPICalled') {
    const t = m.params.type;
    if (t === 'error' || t === 'warning' || fmt(m.params.args).includes('VKPS')) logs.push(`[${t}] ${fmt(m.params.args)}`);
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push('[EXCEPTION] ' + (d.exception?.description || d.text).split('\n')[0]);
  } else if (m.method === 'Log.entryAdded') {
    const e = m.params.entry;
    if (e.level === 'error' || e.level === 'warning') logs.push(`[log/${e.level}/${e.source}] ${e.text.slice(0, 200)}`);
  }
};
await new Promise(r => ws.onopen = r);
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.reload', { ignoreCache: false });
const t0 = Date.now();
while (Date.now() - t0 < 25000) await new Promise(r => setTimeout(r, 500));
console.log('captured: ' + logs.length);
const seen = new Map();
for (const l of logs) { const k = l.replace(/\d+/g, 'N'); seen.set(k, (seen.get(k) || 0) + 1); }
for (const [k, n] of [...seen.entries()].sort((a, b) => b[1] - a[1])) console.log(`x${n}  ${k.slice(0, 240)}`);
ws.close();