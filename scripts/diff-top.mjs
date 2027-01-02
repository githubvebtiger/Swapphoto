// Сравнивает top-level statements старого page.js (до разбивки)
// с конкатенацией новых модулей. Ищет потерянные вызовы.
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
const ROOT = 'C:/Users/fkcai/Documents/Strata/Workspace/Swapphoto';
const oldPage = execSync(`git -C ${ROOT} show 41196d1:vk-photo-swap-extension/page.js`, { maxBuffer: 10 * 1024 * 1024 }).toString();
const order = ['state', 'ui', 'hook', 'flow', 'viewer', 'everywhere', 'boot'];
const now = order.map(m => readFileSync(`${ROOT}/vk-photo-swap-extension/${m}.js`, 'utf8')).join('\n');

function topStmts(src) {
  // строки уровня IIFE: ровно 2 пробела, не пустые, не комментарии/закрывающие скобки
  const out = [];
  let inBlock = false;
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; continue; }
    if (/^\/\*/.test(t)) { if (!t.includes('*/')) inBlock = true; continue; }
    if (!/^ {2}\S/.test(line)) continue;
    if (/^(const|let|var|function|class)\b/.test(t)) continue; // объявления уже сверены отдельно
    if (/^[)\]}]+;?$/.test(t)) continue;
    out.push(t);
  }
  return out;
}

const norm = s => s.replace(/\s+/g, ' ').trim();
const nowNorm = norm(now);
const missing = [];
for (const st of topStmts(oldPage)) {
  // многострочные top-level вызовы в старом файле могли обрезаться — берём начало до ; и ищем префикс
  const probe = norm(st).replace(/;$/, '');
  const head = probe.length > 80 ? probe.slice(0, 80) : probe;
  if (!nowNorm.includes(head)) missing.push(st.slice(0, 120));
}
console.log('missing top-level statements (' + missing.length + '):');
for (const m of missing) console.log('  - ' + m);