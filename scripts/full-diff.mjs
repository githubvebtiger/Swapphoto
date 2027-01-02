// Полный дифф: старый page.js (41196d1) vs конкатенация 7 модулей.
// Нормализация: убрать обёртку IIFE/'use strict'/шапки модулей, отступы.
import { execSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const ROOT = 'C:/Users/fkcai/Documents/Strata/Workspace/Swapphoto';
const order = ['state', 'ui', 'hook', 'flow', 'viewer', 'everywhere', 'boot'];
const oldRaw = execSync(`git -C ${ROOT} show 41196d1:vk-photo-swap-extension/page.js`, { maxBuffer: 10 * 1024 * 1024 }).toString();
const newRaw = order.map(m => readFileSync(`${ROOT}/vk-photo-swap-extension/${m}.js`, 'utf8')).join('\n');
function norm(src) {
  const out = [];
  for (let line of src.split('\n')) {
    line = line.trim();
    if (!line) continue;
    if (line === "'use strict';") continue;
    if (/^\/\/ (ui|state|hook|flow|viewer|everywhere|boot|lib)\.js/.test(line)) continue;
    if (/^Loaded in MAIN world/.test(line)) continue;
    // строки обёртки IIFE
    if (line === '(function () {' || line === '})();' || line === '});' || line === '(function() {') continue;
    out.push(line.replace(/^var /, '§ ').replace(/^const /, '§ ').replace(/^let /, '§ '));
  }
  return out;
}
writeFileSync(`${ROOT}/scripts/.old.js`, norm(oldRaw).join('\n'));
writeFileSync(`${ROOT}/scripts/.new.js`, norm(newRaw).join('\n'));
console.log('old lines: ' + norm(oldRaw).length + '  new lines: ' + norm(newRaw).length);