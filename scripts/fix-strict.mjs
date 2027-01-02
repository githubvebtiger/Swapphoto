// use strict-пролог всем модулям + concat-проверка.
import { readFileSync, writeFileSync } from 'fs';
import { execSync } from 'child_process';
const ROOT = 'C:/Users/fkcai/Documents/Strata/Workspace/Swapphoto';
const order = ['state', 'ui', 'hook', 'flow', 'viewer', 'everywhere', 'boot'];
for (const m of order) {
  const p = `${ROOT}/vk-photo-swap-extension/${m}.js`;
  let t = readFileSync(p, 'utf8');
  if (!t.startsWith("'use strict'")) {
    t = "'use strict';\n" + t;
    writeFileSync(p, t, 'utf8');
    console.log('strict ->', m);
  }
}
const all = order.map(m => readFileSync(`${ROOT}/vk-photo-swap-extension/${m}.js`, 'utf8')).join('\n;\n');
writeFileSync(`${ROOT}/scripts/.cc.js`, all, 'utf8');
execSync(`node --check ${ROOT}/scripts/.cc.js`, { stdio: 'inherit' });
console.log('concat check: OK');