// Загружает lib.js + 7 модулей в jsdom-окно по порядку, ловит ошибки выполнения.
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';
const ROOT = 'C:/Users/fkcai/Documents/Strata/Workspace/Swapphoto/vk-photo-swap-extension';
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
  url: 'https://vk.ru/album-123',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const w = dom.window;
// чего в jsdom нет, но у content script есть
if (!w.URL.createObjectURL) w.URL.createObjectURL = () => 'blob:x';
if (!w.URL.revokeObjectURL) w.URL.revokeObjectURL = () => {};
w.chrome = { runtime: { id: 'test', sendMessage: (m, cb) => { if (cb) cb({}); }, getURL: p => 'chrome-extension://test/' + p } };
w.fetch = w.fetch || (() => Promise.resolve(new w.Response('{}')));
const order = ['lib.js', 'state.js', 'ui.js', 'hook.js', 'flow.js', 'viewer.js', 'everywhere.js', 'boot.js'];
for (const f of order) {
  const src = readFileSync(`${ROOT}/${f}`, 'utf8');
  // настоящий <script> верхнего уровня (strict не запечатывает var/function в глобал),
  // а не eval — иначе ложные ReferenceError между модулями
  const s = w.document.createElement('script');
  s.textContent = src;
  s.dataset.mod = f;
  try {
    w.document.body.appendChild(s);
    console.log('OK   ' + f);
  } catch (e) {
    console.log('FAIL ' + f + ' -> ' + e.constructor.name + ': ' + e.message);
  }
}
w.addEventListener('error', e => console.log('WINERR ' + e.message));
// отложенные ошибки: события + таймеры
await new Promise(r => setTimeout(r, 150));
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
w.document.dispatchEvent(new w.Event('visibilitychange'));
await new Promise(r => setTimeout(r, 150));
console.log('harness done');