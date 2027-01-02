// Явная навигация через CDP + состояние загрузки.
const list = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = list.find(t => t.type === 'page');
console.log('target:', page.url);
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pend = new Map(); const logs = [];
const send = (m, p = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const fmt = a => (a || []).map(x => x.value !== undefined ? String(x.value) : (x.description ? x.description.split('\n')[0] : (x.type || ''))).join(' ').slice(0, 250);
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ${fmt(m.params.args)}`);
  else if (m.method === 'Runtime.exceptionThrown') logs.push('[EXC] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  else if (m.method === 'Log.entryAdded') logs.push(`[log.${m.params.entry.level}/${m.params.entry.source}] ${m.params.entry.text.slice(0, 160)}`);
};
await new Promise(r => ws.onopen = r);
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
const ev = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
const ver = await ev('navigator.userAgent.slice(0,30)'); console.log('ua:', ver);
console.log('navigating to https://vk.ru ...');
await send('Page.navigate', { url: 'https://vk.ru/' });
await new Promise(r => setTimeout(r, 25000));
console.log('url:     ', await ev('location.href'));
console.log('title:   ', await ev('document.title'));
console.log('VKPS_LIB:', await ev('typeof window.VKPS_LIB'));
console.log('body len:', await ev('(document.body && document.body.innerText || "").length'));
console.log('body txt:', (await ev('(document.body && document.body.innerText || "").slice(0,300)')) || '(empty)');
console.log('== console (' + logs.length + ') ==');
const seen = new Map();
for (const l of logs) { const k = l.replace(/\d+/g, 'N'); seen.set(k, (seen.get(k) || 0) + 1); }
for (const [k, n] of [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 35)) console.log(`x${n}  ${k.slice(0, 260)}`);
ws.close();