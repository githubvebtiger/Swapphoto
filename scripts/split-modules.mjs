// Разбивка page.js на модули (одноразовый скрипт этапа 3).
// Каждый модуль — обычный classic-script в MAIN world; состояние и функции
// остаются верхнеуровневыми объявлениями, видимыми всем скриптам страницы.
// Рискованные для коллизий с глобалами VK имена переименовываются (vk-префикс).
import { readFileSync, writeFileSync, rmSync } from 'fs';
import { execSync } from 'child_process';
import { join } from 'path';

const ROOT = 'C:/Users/fkcai/Documents/Strata/Workspace/Swapphoto';
const EXT = join(ROOT, 'vk-photo-swap-extension');
const SRC = readFileSync(join(EXT, 'page.js'), 'utf8');
let lines = SRC.split('\n');

// Снимаем IIFE-обёртку.
const openIdx = lines.findIndex(l => l.trim() === '(function () {');
const closeIdx = lines.findLastIndex(l => /^\}\)\(\);?$/.test(l.trim()));
if (openIdx < 0 || closeIdx < 0) throw new Error('IIFE bounds not found');
const preamble = lines.slice(0, openIdx + 1);
const tail = lines.slice(closeIdx + 1);
lines = lines.slice(openIdx + 1, closeIdx);

const MEMBER = /^  (?:async )?(?:function|const|let|var)\s+(\w+)/;
const members = [];
let cur = null;
for (const line of lines) {
  const m = line.match(MEMBER);
  if (m) { cur = { name: m[1], text: [line] }; members.push(cur); }
  else if (cur) cur.text.push(line);
}
console.log('members:', members.map(m => m.name).join(', '));

const ASSIGN = {
  state: ['API_BASE','API_QS','maxSide','DEBUG','enabled','LOG','L','store','readSwapped','rememberSwap','wasSwapped','idbOpen','idbGet','idbSet','swapOwner','swapIsAvatar','blocking','freshBlob','setFreshBlob','prevSrc','revokeTimer','guardSrc','guardId','guardUntil','guardLoop','origFetch','origOpen','origSend','isApi','isTokenUrl','urlToPhoto','TOKEN','USER_ID','lastPhoto','holdFor','holdGen','shownFor','pendingPick'],
  ui: ['toast','installHoldCss','holdOn','holdOff','BTN_ID','setStatus','rgbOf','luminance','paintButton','isVisible','isMobileBar','findActionBarStructural','findActionBar','findVkuiBar','attachVkui','attachButton','attachFloating','askedId','syncButton','mountUI','pickFileSync','oldPhotoSize','askOptions'],
  hook: ['restoreSwapped','startGuard','hookMedia'],
  flow: ['sniffRequest','extractPhotos','sniffResponse','ensureToken','api','getUploadUrl','toJpeg','collectUrls','publishUrls','uploadBody','colorFingerprint','avatarStale','isProfilePhoto','swap','getPhotoIdFromUrl','myId','isOwn','getPhotoIdFromVisibleImage','detectPhotoId','loadPhoto','photoRemoteUrl','serverPreview','ensureFresh','armFresh','originalSize','currentHash'],
  viewer: ['bestSizeUrl','mainViewerImgs','mainViewerBgs','findPhotoUrl','inViewer','viewerRoot','shieldAt','suppressStale','showOnViewer'],
  everywhere: ['ownerAbs','classifyPhoto','showEverywhere'],
  boot: ['run'],
};
const ORDER = ['state', 'ui', 'hook', 'flow', 'viewer', 'everywhere', 'boot'];

// Проверка полноты покрытия.
const assigned = new Set(Object.values(ASSIGN).flat());
const found = new Set(members.map(m => m.name));
for (const n of assigned) if (!found.has(n)) console.log('!! назначен, но не найден:', n);
for (const n of found) if (!assigned.has(n)) console.log('!! не назначен:', n);
const dupes = members.map(m => m.name).filter((n, i, a) => a.indexOf(n) !== i);
if (dupes.length) throw new Error('дубли имён: ' + dupes);

// Риск-коллизии с глобалами страницы — переименования.
function renames(text) {
  return text
    .replace(/\bconst L\b/g, 'const LB')
    .replace(/\bL\./g, 'LB.')
    .replace(/\btoast\b/g, 'vkToast')
    .replace(/\bapi\s*\(/g, 'vkApi(')
    .replace(/\bswap\s*\(/g, 'vkSwap(')
    .replace(/\brun\s*\(/g, 'vkRun(')
    .replace(/\bstore\b/g, 'vkStore')
    .replace(/\benabled\b/g, 'vkEnabled')
    .replace(/\bblocking\b/g, 'vkBlocking')
    .replace(/\bloadPhoto\b/g, 'vkLoadPhoto')
    .replace(/\bmountUI\b/g, 'vkMountUI');
}

const byName = new Map(members.map(m => [m.name, m]));
// Удаление членов из page.js: от start-строки до start следующего - 1.
const startLines = [];
{
  let idx = 0;
  for (const line of lines) { startLines.push(idx); if (MEMBER.test(line)) idx++; }
}
// Проще: пересобрать page.js из non-member строк + строки unassigned-членов.
function removeMembers(names) {
  const set = new Set(names);
  const out = [];
  let skip = false;
  for (const line of lines) {
    const m = line.match(MEMBER);
    if (m) skip = set.has(m[1]);
    if (!skip) out.push(line);
  }
  lines = out;
}

const GIT = `git -C "${ROOT}"`;
const ID = `-c user.name="githubvebtiger" -c user.email="githubvebtiger@users.noreply.github.com"`;
function commit(msg) {
  execSync(`${GIT} add -A`, { stdio: 'pipe' });
  execSync(`${GIT} ${ID} commit -m "${msg.replace(/"/g, '\\"')}"`, { stdio: 'pipe' });
  console.log('commit:', msg.split('\n')[0]);
}

const written = [];
for (const mod of ORDER) {
  const names = ASSIGN[mod];
  const chunks = names.map(n => {
    const m = byName.get(n);
    if (!m) throw new Error('нет члена ' + n);
    return renames(m.text.join('\n')).replace(/\s+$/, '');
  });
  const header = `// ${mod}.js — Swapphoto, этап модульной разбивки.\n// Загружается в MAIN world до остальных модулей расширения.`;
  writeFileSync(join(EXT, `${mod}.js`), header + '\n\n' + chunks.join('\n\n') + '\n', 'utf8');
  execSync(`node --check "${join(EXT, mod + '.js')}"`, { stdio: 'pipe' });
  written.push(mod);
  removeMembers(names);
  commit(`${mod}.js: extract ${names.length} members from page.js`);
}

// page.js остаётся из преамбулы/хвоста — должны быть только комментарии.
const leftover = [...preamble, ...lines, ...tail].map(s => s.trim()).filter(Boolean);
console.log('page.js leftover:', JSON.stringify(leftover));
rmSync(join(EXT, 'page.js'));

// Финальный concat-чек: все модули парсятся вместе.
const concat = ORDER.map(m => readFileSync(join(EXT, m + '.js'), 'utf8')).join('\n;\n');
writeFileSync(join(ROOT, 'scripts', '.concat-check.js'), concat, 'utf8');
execSync(`node --check "${join(ROOT, 'scripts', '.concat-check.js')}"`, { stdio: 'pipe' });
rmSync(join(ROOT, 'scripts', '.concat-check.js'));
console.log('concat check: OK');

// Manifest: новый порядок загрузки.
const MAN = join(EXT, 'manifest.json');
let man = readFileSync(MAN, 'utf8');
const before = man;
man = man.replace('"js": ["lib.js", "page.js"]',
  '"js": [' + ['lib.js', ...ORDER.map(m => m + '.js')].map(f => `"${f}"`).join(', ') + ']');
if (man === before) throw new Error('manifest js list not replaced');
writeFileSync(MAN, man, 'utf8');
JSON.parse(man); // валидность
commit('manifest: load the seven modules instead of page.js');
execSync(`${GIT} push origin main`, { stdio: 'inherit' });
console.log('DONE');