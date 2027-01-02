// Загружается в MAIN world до остальных модулей расширения.
§ API_BASE = 'https://web.api.vk.ru/method/';
§ API_QS = 'v=5.291&client_id=6287487&vk_platform=web2';
§ maxSide = 2560;
§ DEBUG = false;
§ vkEnabled = true;
try {
DEBUG = localStorage.getItem('vkps-debug') === '1';
vkEnabled = localStorage.getItem('vkps-vkEnabled') !== '0';
} catch (_) { /* ignore */ }
§ LOG = (...a) => { if (DEBUG) console.log('[VK Photo Swap]', ...a); };
// Чистое ядро (lib.js грузится перед нами в том же MAIN-мире)
§ LB = window.VKPS_LIB;
// Свой localStorage-адаптер для lib (в браузере это просто localStorage)
§ vkStore = {
getItem: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* ignore */ } },
};
function readSwapped() { return LB.readSwapped(vkStore); }
function rememberSwap(id) { LB.rememberSwap(vkStore, id); }
function wasSwapped(id) { return LB.wasSwapped(vkStore, id); }
// ---------- IndexedDB: свежие и оригинальные картинки ----------
// fresh:<id>  — новое фото (мгновенный показ при перезагрузке),
// orig:<id>   — оригинал до первой подмены (кнопка «Вернуть оригинал»).
function idbOpen() {
return new Promise((resolve, reject) => {
§ rq = indexedDB.open('vkps', 1);
rq.onupgradeneeded = () => rq.result.createObjectStore('blobs');
rq.onsuccess = () => resolve(rq.result);
rq.onerror = () => reject(rq.error);
}
async function idbGet(key) {
try {
§ db = await idbOpen();
return await new Promise((resolve, reject) => {
§ rq = db.transaction('blobs', 'readonly').objectStore('blobs').get(key);
rq.onsuccess = () => { db.close(); resolve(rq.result || null); };
rq.onerror = () => { db.close(); reject(rq.error); };
} catch (_) { return null; }
}
async function idbSet(key, blob) {
try {
§ db = await idbOpen();
await new Promise((resolve, reject) => {
§ tx = db.transaction('blobs', 'readwrite');
tx.objectStore('blobs').put(blob, key);
tx.oncomplete = () => { db.close(); resolve(); };
tx.onerror = () => { db.close(); reject(tx.error); };
} catch (_) { /* ignore */ }
}
// Нетблокирующий тост вместо alert()
§ swapOwner = null; // owner_id фото, которое сейчас подменено (для hookMedia)
// Подменённое фото — само фото профиля? Только тогда bySwap в hookMedia
// имеет право подменять любой userapi img (аватар на новой странице).
// Иначе подмена фото из диалога прилёпала бы к аватарке в профиле.
§ swapIsAvatar = false;
function vkBlocking() {
return document.documentElement.classList.contains('vkps-hold') || Date.now() < guardUntil;
}
§ freshBlob = null;
// Что было у элемента до подмены на blob. При отзыве blob'а возвращаем
// исходный src/фон — иначе аватар/миниатюра остаются с мёртвой ссылкой
// (битая картинка или плейсхолдер) до F5. Обычная Map (не WeakMap —
// WeakMap не итерируется), чистится при каждом восстановлении.
function setFreshBlob(b) {
if (freshBlob && freshBlob !== b) {
§ old = freshBlob;
restoreSwapped();
// Откладываем revoke — VK/React может асинхронно вернуть blob в src
clearTimeout(revokeTimer);
revokeTimer = setTimeout(() => { URL.revokeObjectURL(old); revokeTimer = null; }, 3000);
}
freshBlob = b;
}
§ prevSrc = new Map();
§ revokeTimer = null;
§ guardSrc = null;
§ guardId = null;
§ guardUntil = 0;
§ guardLoop = false;
// Держит свежий blob на месте несколько кадров: и в просмотрщике, и в
// галерее/профиле, куда VK мог отрисовать <img> со старым src.
§ origFetch = window.fetch;
§ origOpen = XMLHttpRequest.prototype.open;
§ origSend = XMLHttpRequest.prototype.send;
§ isApi = url => LB.isApi(url);
// ---------- запросы сайта: токен и id ----------
§ isTokenUrl = url => !!url && /login\.vk\.ru/.test(url) && /act=web_token/.test(url);
§ urlToPhoto = new Map();      // pathname картинки -> "owner_id_id"
§ TOKEN = null;
§ USER_ID = null;
§ lastPhoto = null;              // id из запросов (например, getEditor)
§ holdFor = null;
§ holdGen = 0;
§ shownFor = null;
§ pendingPick = null;
function isPhotoUrl(v) { return LB.isPhotoUrl(v); }
// Загружается в MAIN world до остальных модулей расширения.
function vkToast(msg, ms) {
§ old = document.getElementById('vkps-vkToast');
if (old) old.remove();
§ t = document.createElement('div');
t.id = 'vkps-vkToast';
t.textContent = msg;
t.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;' +
'background:rgba(0,0,0,.85);color:#fff;padding:10px 16px;border-radius:10px;' +
'font:14px/1.4 -apple-system,Segoe UI,sans-serif;max-width:80vw;text-align:center;';
document.documentElement.appendChild(t);
setTimeout(() => t.remove(), ms || 4500);
}
function installHoldCss() {
if (document.getElementById('vkps-hold-style')) return;
§ style = document.createElement('style');
style.id = 'vkps-hold-style';
style.textContent = [
'html.vkps-hold img.vkuiImageBase__img,',
'html.vkps-hold img#pv_photo,',
'html.vkps-hold #pv_box img,',
'html.vkps-hold .pv_photo_wrap img,',
'html.vkps-hold [class*="MediaView"] img,',
'html.vkps-hold [class*="PhotoView"] img,',
'html.vkps-hold [class*="photoview"] img,',
'html.vkps-hold img[src*="userapi"],',
'html.vkps-hold img[src*="vkuserphoto"],',
'html.vkps-hold img[src*="userphoto"]{visibility:hidden!important}',
'html.vkps-hold [style*="userapi"],',
'html.vkps-hold [style*="vkuserphoto"],',
'html.vkps-hold [style*="userphoto"]{background-image:none!important}',
].join('');
(document.head || document.documentElement).appendChild(style);
}
function holdOn() {
installHoldCss();
document.documentElement.classList.add('vkps-hold');
if (!holdOn.loop) {
holdOn.loop = true;
§ step = () => {
if (!vkBlocking()) {
holdOn.loop = false;
return;
}
suppressStale();
requestAnimationFrame(step);
};
requestAnimationFrame(step);
}
}
function holdOff() {
document.documentElement.classList.remove('vkps-hold');
§ s = document.getElementById('vkps-shield');
if (s) s.remove();
for (const img of document.querySelectorAll('img[data-vkps-stale]')) {
img.style.removeProperty('visibility');
img.removeAttribute('data-vkps-stale');
}
}
§ BTN_ID = 'vkps-swap';
function setStatus(s) {
§ b = document.getElementById(BTN_ID);
if (!b) return;
§ label = s ? `Подменить — ${s}` : 'Подменить';
// Длинные статусы («Подменить — загружаю фото…») не должны переноситься
// на два ряда в узкой кнопке VK и дёргать её ширину.
b.style.setProperty('white-space', 'nowrap', 'important');
§ leaves = [...b.querySelectorAll('span')].filter(el => !el.children.length);
if (!leaves.length) {
b.textContent = label;
return;
}
for (const el of leaves) {
el.style.setProperty('white-space', 'nowrap', 'important');
if (!el.textContent || el.textContent.includes('Подменить')) el.textContent = label;
}
§ titled = b.querySelector('[title]');
if (titled) titled.setAttribute('title', label);
}
function rgbOf(c) { return LB.rgbOf(c); }
function luminance(rgb) { return LB.luminance(rgb); }
function paintButton(el, bar, sample) {
§ color = '#fff';
§ source = sample && (sample.querySelector('span, div') || sample);
§ sampleRgb = source && rgbOf(getComputedStyle(source).color);
§ bg = null;
§ node = bar;
for (let i = 0; i < 6 && node; i++) {
bg = rgbOf(getComputedStyle(node).backgroundColor);
if (bg) break;
node = node.parentElement;
}
§ darkBg = !bg || luminance(bg) < 0.45;
if (sampleRgb && (!darkBg || luminance(sampleRgb) > 0.45)) color = `rgb(${sampleRgb.join(',')})`;
else if (!darkBg) color = '#2c2d2e';
el.style.setProperty('color', color, 'important');
if (source) {
§ cs = getComputedStyle(source);
el.style.font = cs.font;
el.style.fontSize = cs.fontSize;
el.style.lineHeight = cs.lineHeight;
}
}
function isVisible(el) {
if (!el) return false;
§ r = el.getBoundingClientRect();
return r.width > 0 && r.height > 0;
}
function isMobileBar(bar) {
return bar.getAttribute('data-testid') === 'photo_viewer_mobile_header' || bar.classList.contains('MediaViewHeader');
}
// Поиск панели без единой подписи и знакомого класса: берём само фото,
// поднимаемся до контейнера просмотрщика и ищем в нём низкую полосу
// с 2+ видимыми кнопками. Работает при любом редизайне VK.
function findActionBarStructural() {
§ img = mainViewerImgs()[0];
if (!img) return null;
§ viewer = img.parentElement;
for (let i = 0; i < 15 && viewer && viewer !== document.body; i++) {
§ r = viewer.getBoundingClientRect();
if (r.width >= innerWidth * 0.6 && r.height >= innerHeight * 0.6) break;
viewer = viewer.parentElement;
}
if (!viewer || viewer === document.body) return null;
§ candidates = [];
for (const el of viewer.querySelectorAll('div, header, footer, nav')) {
if (el.contains(img)) continue;
§ r = el.getBoundingClientRect();
if (r.height <= 0 || r.height > 160 || r.width < 120) continue;
§ btns = [...el.querySelectorAll('button, a, [role="button"]')].filter(isVisible);
if (btns.length < 2) continue;
candidates.push({ el, btns: btns.length, area: r.width * r.height });
}
if (!candidates.length) return null;
// Самая внутренняя (меньшая по площади) полоса с минимальным числом кнопок
candidates.sort((a, b) => a.btns - b.btns || a.area - b.area);
return candidates[0].el;
}
function findActionBar() {
§ media = document.querySelector('header.MediaViewHeader');
if (isVisible(media)) return media;
§ mobile = document.querySelector('[data-testid="photo_viewer_mobile_header"]');
if (isVisible(mobile)) return mobile;
§ vkui = findVkuiBar();
if (vkui) return vkui;
§ old = document.querySelector(
'.pv_bottom_actions, #pv_bottom_actions, .pv_actions, [class*="pv_bottom_actions"]'
);
if (isVisible(old)) return old;
§ structural = findActionBarStructural();
if (structural) return structural;
// Русские и английские подписи кнопок панели действий
§ labels = ['Поделиться', 'Share', 'Удалить', 'Delete', 'Ещё', 'More'];
§ hits = [];
for (const el of document.querySelectorAll('a, button, span, div')) {
if (el.childElementCount > 3) continue;
§ text = el.textContent.replace(/\s+/g, '');
§ hit = labels.find(l => text === l || text === l + l);
if (hit && isVisible(el)) hits.push(el);
}
§ share = hits.find(el => /Поделиться|Share/i.test(el.textContent));
if (!share) return null;
§ node = share;
for (let i = 0; i < 10 && node.parentElement; i++) {
node = node.parentElement;
§ text = node.textContent;
§ hasDel = text.includes('Удалить') || text.includes('Delete');
§ hasMore = text.includes('Ещё') || text.includes('ещё') || text.includes('More');
if (hasDel && hasMore && node.getBoundingClientRect().height < 160) return node;
}
return null;
}
function findVkuiBar() {
§ best = null;
§ bestArea = Infinity;
for (const share of document.querySelectorAll('[title="Поделиться"], [title="Share"]')) {
if (!isVisible(share)) continue;
§ node = share.parentElement;
for (let i = 0; i < 10 && node && node !== document.body; i++, node = node.parentElement) {
§ titles = [...node.querySelectorAll('[title]')].map(el => el.getAttribute('title') || '');
§ hasDel = titles.some(t => /Удалить|Delete/i.test(t));
§ hasMore = titles.some(t => /Ещё|ещё|More/i.test(t));
if (!hasDel || !hasMore) continue;
§ r = node.getBoundingClientRect();
if (r.width < 40 || r.height < 8) continue;
§ area = r.width * r.height;
if (area < bestArea) {
best = node;
bestArea = area;
}
break;
}
}
return best;
}
function attachVkui(bar) {
§ titles = [...bar.querySelectorAll('[title="Удалить"], [title="Delete"]')].filter(isVisible);
§ titleEl = titles.find(el => {
§ btn = el.closest('button');
return btn && !btn.querySelector('svg');
}) || titles[0];
if (!titleEl) return false;
§ del = titleEl.closest('button');
if (!del || !bar.contains(del)) return false;
§ wrap = del;
while (wrap.parentElement && wrap.parentElement !== bar) wrap = wrap.parentElement;
§ clone = wrap.cloneNode(true);
§ btn = clone.querySelector('button') || clone;
btn.id = BTN_ID;
btn.type = 'button';
btn.removeAttribute('aria-expanded');
clone.querySelectorAll('svg, .vkuiButton__after').forEach(el => el.remove());
§ content = btn.querySelector('.vkuiButton__content') || btn;
content.textContent = 'Подменить';
btn.style.setProperty('white-space', 'nowrap', 'important');
content.style.setProperty('white-space', 'nowrap', 'important');
btn.addEventListener('click', e => {
e.preventDefault();
e.stopPropagation();
vkRun();
}, true);
bar.appendChild(clone);
return true;
}
function attachButton(bar) {
if (attachVkui(bar)) return;
§ sample = [...bar.querySelectorAll('a, button, span, div')].find(el => {
§ t = el.textContent.replace(/\s+/g, ' ').trim();
return t.length < 20 && /Поделиться|Share|Удалить|Delete|Ещё|More/i.test(t);
}) || bar.querySelector('a, button');
§ a = document.createElement('a');
a.id = BTN_ID;
a.href = '#';
a.textContent = 'Подменить';
a.title = 'Подменить это фото (Alt+Shift+P)';
paintButton(a, bar, sample);
if (isMobileBar(bar)) {
a.style.setProperty('color', '#fff', 'important');
a.style.fontSize = '14px';
a.style.padding = '0 6px';
a.style.flex = '0 0 auto';
}
a.style.marginLeft = '12px';
a.style.cursor = 'pointer';
a.style.textDecoration = 'none';
a.style.whiteSpace = 'nowrap';
a.addEventListener('click', e => {
e.preventDefault();
e.stopPropagation();
vkRun();
§ more = bar.querySelector('[data-testid="photo_viewer_more"], .MediaViewHeader__more');
if (more) bar.insertBefore(a, more);
else bar.appendChild(a);
}
// Последний рубеж: если панель действий не найдена вовсе,
// кнопка живёт отдельной пилюлей в углу экрана.
function attachFloating() {
§ a = document.createElement('a');
a.id = BTN_ID;
a.href = '#';
a.textContent = 'Подменить фото';
a.title = 'Заменить это фото другим (Alt+Shift+P)';
a.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:2147483646;' +
'padding:10px 18px;border-radius:22px;background:#447bba;color:#fff;' +
'font:600 14px/1 -apple-system,Segoe UI,sans-serif;text-decoration:none;' +
'cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35);';
a.addEventListener('click', e => {
e.preventDefault();
e.stopPropagation();
vkRun();
document.documentElement.appendChild(a);
}
§ askedId = false;
function syncButton() {
§ bar = findActionBar();
§ existing = document.getElementById(BTN_ID);
§ openId = getPhotoIdFromUrl();
if (!vkEnabled) {
if (existing) existing.remove();
return;
}
if (!myId() && openId && !askedId) {
askedId = true;
ensureToken().then(syncButton);
}
if (!isOwn(openId)) {
if (existing) existing.remove();
return;
}
if (existing && bar && bar.contains(existing)) return;
if (existing) existing.remove();
if (bar) attachButton(bar);
else attachFloating();
}
function vkMountUI() {
§ tick = () => {
syncButton();
armFresh();
suppressStale();
};
tick();
§ scheduled = false;
new MutationObserver(() => {
if (scheduled) return;
scheduled = true;
requestAnimationFrame(() => {
scheduled = false;
tick();
}).observe(document.documentElement, { childList: true, subtree: true });
for (const name of ['pushState', 'replaceState']) {
§ orig = history[name];
history[name] = function () {
§ r = orig.apply(this, arguments);
tick();
return r;
};
}
window.addEventListener('popstate', tick);
window.addEventListener('hashchange', tick);
document.addEventListener('keydown', e => {
if (e.altKey && e.shiftKey && e.code === 'KeyP') {
e.preventDefault();
vkRun();
}
}
// Клик по «Выбрать фото» открывает системный диалог СРАЗУ (синхронно),
// а не после возврата из askOptions — иначе теряется user-activation
// и Chrome не даёт открыть выбор файла.
function pickFileSync() {
if (pendingPick) pendingPick.remove();
§ inp = document.createElement('input');
inp.type = 'file';
inp.accept = 'image/*';
document.documentElement.appendChild(inp);
pendingPick = inp;
return new Promise(resolve => {
§ done = f => { pendingPick = null; inp.remove(); resolve(f || null); };
inp.onchange = () => done(inp.files[0]);
inp.oncancel = () => done(null);
inp.click();
}
function oldPhotoSize() {
§ img = mainViewerImgs()[0];
if (!img || !img.naturalWidth || !img.naturalHeight) return null;
return { w: img.naturalWidth, h: img.naturalHeight };
}
function askOptions(size, hasOrig) {
return new Promise(resolve => {
§ wrap = document.createElement('div');
wrap.id = 'vkps-dialog';
wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
§ box = document.createElement('div');
box.style.cssText = 'background:#fff;color:#000;border-radius:12px;padding:20px;width:440px;max-width:92vw;font:14px/1.4 -apple-system,Segoe UI,sans-serif;';
box.innerHTML = ''
+ '<div style="font-size:18px;font-weight:700;text-align:center;margin-bottom:4px;">Подменить фотографию</div>'
+ '<div style="text-align:center;color:#626d7a;margin-bottom:18px;">Новое фото заменит это. Лайки и комментарии останутся.</div>'
+ '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">'
+ '<button type="button" id="vkps-cancel" style="padding:8px 16px;border:0;border-radius:8px;background:#e7e8ec;color:#000;cursor:pointer;">Отмена</button>'
+ (hasOrig ? '<button type="button" id="vkps-restore" style="padding:8px 16px;border:0;border-radius:8px;background:#e7e8ec;color:#000;cursor:pointer;">Вернуть первое фото</button>' : '')
+ '<button type="button" id="vkps-go" style="padding:8px 16px;border:0;border-radius:8px;background:#447bba;color:#fff;cursor:pointer;">Выбрать фото</button>'
+ '</div>'
+ '<div style="display:flex;gap:16px;justify-content:center;margin-top:12px;font-size:12px;">'
+ '<a id="vkps-frame-link" href="#" style="color:#818c99;text-decoration:none;cursor:pointer;">Форма кадра: как есть ▾</a>'
+ '<a id="vkps-q-link" href="#" style="color:#818c99;text-decoration:none;cursor:pointer;">Качество: обычное ▾</a>'
+ '</div>'
+ '<div id="vkps-frame-box" style="display:none;margin-top:8px;background:#f0f2f5;border-radius:10px;padding:10px 12px;">'
+ '<select id="vkps-scale" style="width:100%;padding:7px 9px;border-radius:8px;border:1px solid #d3d9de;font:inherit;">'
+ '<option value="none" selected>Как есть — форма как у нового фото</option>'
+ '<option value="fill">Растянуть на старый размер (края обрежутся)</option>'
+ '<option value="blur">Вписать + размытый фон по бокам</option>'
+ '<option value="fit">Вписать + белые поля по бокам</option>'
+ '</select>'
+ '<div style="color:#626d7a;font-size:12px;margin-top:6px;">«Как есть» — фото выглядит как обычно загруженное. Остальные режимы подгоняют под размер старого кадра.</div>'
+ '</div>'
+ '<div id="vkps-q-box" style="display:none;margin-top:8px;background:#f0f2f5;border-radius:10px;padding:10px 12px;">'
+ '<select id="vkps-maxside" style="width:100%;padding:7px 9px;border-radius:8px;border:1px solid #d3d9de;font:inherit;">'
+ '<option value="2560" selected>Обычное — грузится быстро</option>'
+ '<option value="3840">Хорошее</option>'
+ '<option value="8192">Максимальное — как с хорошей камеры</option>'
+ '</select>'
+ '<div style="color:#626d7a;font-size:12px;margin-top:6px;">Сколько пикселей оставить по длинной стороне. Больше — резче при увеличении, но дольше грузится.</div>'
+ '</div>';
wrap.appendChild(box);
document.documentElement.appendChild(wrap);
§ settled = false;
§ close = (v) => { if (settled) return; settled = true; wrap.remove(); resolve(v); };
wrap.addEventListener('click', e => { if (e.target === wrap) close(null); });
box.querySelector('#vkps-cancel').onclick = () => close(null);
§ restore = box.querySelector('#vkps-restore');
if (restore) restore.onclick = () => close({ restore: true, size });
// Открываем выбор файла синхронно из клика, потом закрываем диалог
box.querySelector('#vkps-go').onclick = () => {
§ scale = box.querySelector('#vkps-scale').value || 'none';
§ maxSide = Number(box.querySelector('#vkps-maxside').value) || 2560;
settled = true;
wrap.remove();
pickFileSync().then(file => resolve(file ? { file, scale, size, maxSide } : null));
};
// Две сворачиваемые настройки: ссылка показывает текущее значение
§ frameNames = { none: 'как есть', fill: 'растянуть', blur: 'размытый фон', fit: 'белые поля' };
§ qNames = { 2560: 'обычное', 3840: 'хорошее', 8192: 'максимальное' };
§ collapsible = (linkId, boxId, title, names, selId) => {
§ link = box.querySelector(linkId);
§ panel = box.querySelector(boxId);
§ sel = box.querySelector('#' + selId);   // '#' обязателен: иначе ищем по тегу
§ label = () => {
§ raw = sel.value;
§ v = selId === 'vkps-maxside' ? Number(raw) : raw;
return names[v] || Object.values(names)[0];
};
§ refresh = () => {
§ open = panel.style.display !== 'none';
link.textContent = title + ': ' + label() + (open ? ' ▴' : ' ▾');
};
link.onclick = e => {
e.preventDefault();
panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
refresh();
};
sel.onchange = refresh;
refresh();
};
collapsible('#vkps-frame-link', '#vkps-frame-box', 'Форма кадра', frameNames, 'vkps-scale');
collapsible('#vkps-q-link', '#vkps-q-box', 'Качество', qNames, 'vkps-maxside');
}
// Загружается в MAIN world до остальных модулей расширения.
function restoreSwapped() {
§ n = 0;
§ total = prevSrc.size;
for (const [el, prev] of prevSrc) {
if (el.tagName === 'IMG') {
if (el.src.startsWith('blob:') && prev.img) { el.src = prev.img; n++; }
} else {
if (el.style.backgroundImage.indexOf('blob:') !== -1 && prev.bg != null) {
el.style.backgroundImage = prev.bg;
n++;
}
}
el.dataset.vkpsSrc = '';
}
prevSrc.clear();
console.log('[VKPS] restoreSwapped: ' + n + '/' + total);
}
function startGuard(src, id, ms) {
guardSrc = src;
guardId = id;
guardUntil = Date.now() + ms;
if (guardLoop) return;
guardLoop = true;
§ step = () => {
if (!guardSrc || Date.now() >= guardUntil) { guardLoop = false; return; }
showOnViewer(guardSrc);
showEverywhere(guardId, guardSrc);
suppressStale();
requestAnimationFrame(step);
};
requestAnimationFrame(step);
}
function hookMedia() {
if (hookMedia.done) return;
hookMedia.done = true;
§ srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
Object.defineProperty(HTMLImageElement.prototype, 'src', {
configurable: true,
enumerable: srcDesc.enumerable,
get() { return srcDesc.get.call(this); },
set(v) {
§ sv = String(v);
if (!isPhotoUrl(sv)) { srcDesc.set.call(this, v); return; }
§ inView = vkBlocking() && inViewer(this);
// Guard-окно после подмены: blob получают только ЦЕЛЕВЫЕ url — само
// подменённое фото (exact) или пресет его аватара (avatar). Любая
// прочая photo-картинка страницы остаётся своей (этап 4).
§ bySwap = LB.bySwapActive({
swapOwner, isAvatarCase: swapIsAvatar, hasBlob: !!freshBlob,
now: Date.now(), guardUntil
§ hit = LB.stampTarget({ url: sv, id: guardId, isAvatarCase: swapIsAvatar });
if (inView || (bySwap && (hit === 'exact' || hit === 'avatar'))) {
this.style.setProperty('visibility', 'hidden', 'important');
if (freshBlob) {
§ cur = srcDesc.get.call(this);
if (!cur.startsWith('blob:') && !prevSrc.has(this)) {
prevSrc.set(this, { img: cur });
}
srcDesc.set.call(this, freshBlob);
this.style.removeProperty('visibility');
return;
}
if (inView) this.dataset.vkpsStale = '1';
}
srcDesc.set.call(this, v);
},
§ origSet = Element.prototype.setAttribute;
Element.prototype.setAttribute = function (name, value) {
if (this instanceof HTMLImageElement && isPhotoUrl(String(value))) {
§ n = String(name).toLowerCase();
§ inView = vkBlocking() && inViewer(this);
§ bySwap = LB.bySwapActive({
swapOwner, isAvatarCase: swapIsAvatar, hasBlob: !!freshBlob,
now: Date.now(), guardUntil
§ hit = LB.stampTarget({ url: String(value), id: guardId, isAvatarCase: swapIsAvatar });
if (inView || (bySwap && (hit === 'exact' || hit === 'avatar'))) {
if (n === 'srcset') return;
if (n === 'src') {
this.style.setProperty('visibility', 'hidden', 'important');
if (freshBlob) {
§ cur = srcDesc.get.call(this);
if (!cur.startsWith('blob:') && !prevSrc.has(this)) {
prevSrc.set(this, { img: cur });
}
return origSet.call(this, 'src', freshBlob);
}
if (inView) this.dataset.vkpsStale = '1';
}
}
}
return origSet.call(this, name, value);
};
}
hookMedia();
// Загружается в MAIN world до остальных модулей расширения.
function sniffRequest(url, body) {
if (!isApi(url)) return;
§ p = null;
if (typeof body === 'string') p = new URLSearchParams(body);
else if (body instanceof URLSearchParams || body instanceof FormData) p = body;
if (!p) return;
§ { token, photoId } = LB.sniffParams(p);
if (token) TOKEN = token;
if (photoId) lastPhoto = photoId;
}
// ---------- ответы сайта: карта url -> photo id ----------
function extractPhotos(obj, depth) { LB.extractPhotos(obj, urlToPhoto, depth); }
function sniffResponse(json) {
§ { token, userId } = LB.sniffResponse(json);
if (token) TOKEN = token;
if (userId) USER_ID = userId;
extractPhotos(json, 0);
}
async function ensureToken() {
if (TOKEN && USER_ID) return TOKEN;
§ urls = ['https://login.vk.ru/?act=web_token'];
for (const url of urls) {
try {
§ r = await origFetch(url, {
method: 'POST',
credentials: 'include',
headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
body: 'version=1&app_id=6287487',
§ j = await r.json();
§ t = j && j.data && j.data.access_token;
if (j && j.data && j.data.user_id) USER_ID = Number(j.data.user_id);
if (typeof t === 'string' && t) {
TOKEN = t;
LOG('token ok');
return TOKEN;
}
LOG('web_token', url, j && (j.type || j));
} catch (e) {
LOG('web_token fail', url, e);
}
}
return TOKEN;
}
// ---------- перехват fetch ----------
window.fetch = function (input, init) {
§ url = typeof input === 'string' ? input : input && input.url;
sniffRequest(url, init && init.body);
§ p = origFetch.apply(this, arguments);
if (isApi(url) || isTokenUrl(url)) {
p.then(res => {
try {
§ clone = res.clone();
clone.json().then(sniffResponse).catch(() => {});
} catch (_) { /* ignore */ }
}).catch(() => {});
}
return p;
};
// ---------- перехват XHR ----------
XMLHttpRequest.prototype.open = function (method, url) {
this.__vkps_url = url;
return origOpen.apply(this, arguments);
};
XMLHttpRequest.prototype.send = function (body) {
sniffRequest(this.__vkps_url, body);
if (isApi(this.__vkps_url) || isTokenUrl(this.__vkps_url)) {
this.addEventListener('load', function () {
try { sniffResponse(JSON.parse(this.responseText)); } catch (_) { /* ignore */ }
}
return origSend.apply(this, arguments);
};
// ---------- API ----------
async function vkApi(method, params) {
§ body = new URLSearchParams({ ...params, access_token: TOKEN });
§ r = await origFetch(`${API_BASE}${method}?${API_QS}`, {
method: 'POST',
body,
credentials: 'include',
§ j = await r.json();
if (j.error) throw new Error(`${method}: ${j.error.error_code} ${j.error.error_msg}`);
return j.response;
}
async function getUploadUrl(photoId) {
§ r;
try {
r = await vkApi('photos.getPhotoEditorUploadServer', {});
} catch (e) {
r = await vkApi('photos.getPhotoEditorUploadServer', { photo: photoId });
}
§ url = r.upload_url || r.url ||
Object.values(r).find(v => typeof v === 'string' && v.startsWith('https://'));
if (!url) throw new Error('Не нашёл upload_url в ответе: ' + JSON.stringify(r));
return url;
}
// любой файл -> JPEG (сервер ждёт image/jpeg, лимит сторон 1..8192)
// mode: fill (заполнить кадр, обрезка краёв), blur (вписать + размытый фон),
//       fit (вписать, белые поля)
async function toJpeg(file, box, mode) {
§ bmp = await createImageBitmap(file);
§ w;
§ h;
if (box && box.w > 1 && box.h > 1) {
§ cap = 8192;
§ k = Math.min(1, cap / box.w, cap / box.h);
w = Math.max(1, Math.round(box.w * k));
h = Math.max(1, Math.round(box.h * k));
} else {
§ k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
w = Math.max(1, Math.round(bmp.width * k));
h = Math.max(1, Math.round(bmp.height * k));
}
§ c = document.createElement('canvas');
c.width = w; c.height = h;
§ ctx = c.getContext('2d');
§ sCover = Math.max(w / bmp.width, h / bmp.height);
if (mode === 'blur') {
// Фон: то же фото, растянутое на весь кадр с запасом и размытое
§ sb = sCover * 1.12;
ctx.filter = 'blur(48px) brightness(.88)';
ctx.drawImage(bmp, (w - bmp.width * sb) / 2, (h - bmp.height * sb) / 2,
bmp.width * sb, bmp.height * sb);
ctx.filter = 'none';
§ s = Math.min(w / bmp.width, h / bmp.height);
ctx.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2,
bmp.width * s, bmp.height * s);
} else if (mode === 'fill') {
// Заполняем кадр целиком, excess обрезается по центру (как в редакторе VK)
ctx.drawImage(bmp, (w - bmp.width * sCover) / 2, (h - bmp.height * sCover) / 2,
bmp.width * sCover, bmp.height * sCover);
} else {
ctx.fillStyle = '#fff';
ctx.fillRect(0, 0, w, h);
§ s = Math.min(w / bmp.width, h / bmp.height);
ctx.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2,
bmp.width * s, bmp.height * s);
}
if (bmp.close) bmp.close();
return await new Promise((res, rej) =>
c.toBlob(b => (b ? res(b) : rej(new Error('toBlob вернул null'))), 'image/jpeg', 0.95));
}
function collectUrls(obj, out, depth) { LB.collectUrls(obj, out, depth); }
function publishUrls(obj) {
§ urls = [];
collectUrls(obj, urls, 0);
if (!urls.length) return;
window.postMessage({ source: 'vkps-page', type: 'bust', urls }, '*');
}
async function uploadBody(file, box, mode) {
§ jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name || '');
if (!box && jpeg) {
try {
§ bmp = await createImageBitmap(file);
§ ok = bmp.width > 0 && bmp.height > 0 && bmp.width <= maxSide && bmp.height <= maxSide;
if (bmp.close) bmp.close();
if (ok) return new File([file], 'photo.jpg', { type: 'image/jpeg' });
} catch (_) { /* fall through */ }
}
§ blob = await toJpeg(file, box, mode);
return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}
// Средний цвет картинки, уменьшенной до 8×8 — грубый «отпечаток» для
// сравнения аватара с новым фото.
async function colorFingerprint(file) {
§ bmp = await createImageBitmap(file);
§ c = new OffscreenCanvas(8, 8);
§ ctx = c.getContext('2d');
ctx.drawImage(bmp, 0, 0, 8, 8);
bmp.close();
§ d = ctx.getImageData(0, 0, 8, 8).data;
§ r = 0, g = 0, b = 0;
for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
§ n = d.length / 4;
return [r / n, g / n, b / n];
}
// Avатар устарел? Тянем photo_50 и сверяем цвет с новым фото. До 6 попыток
// с паузами — пересборка пресета на сервере занимает время.
// Возвращает: false — свежий (или аватара нет вообще), true — устарел.
async function avatarStale(jpeg) {
§ avUrl = null;
§ getErr = null;
for (let i = 0; i < 2 && avUrl === null && !getErr; i++) {
try {
§ u = await vkApi('users.get', { user_ids: myId(), fields: 'photo_50' });
avUrl = (u && u[0] && u[0].photo_50) || '';
} catch (e) { getErr = e; LOG('avatar check: users.get попытка', i, e); }
}
if (getErr) {
// Аватар не прочитали — проверить нечем. Считаем устаревшим: лучше
// лишний saveOwnerPhoto, чем заглушка у всех.
LOG('avatar check: users.get не удался -> fallback');
return true;
}
if (!avUrl) {
LOG('avatar check: photo_50 пуст (аватара нет) -> не трогаем');
return false;
}
§ avHost = '';
try { avHost = new URL(avUrl).host; } catch (_) { /* ignore */ }
§ target;
try { target = await colorFingerprint(jpeg); } catch (e) { LOG('avatar check: fingerprint', e); return true; }
for (let attempt = 0; attempt < 6; attempt++) {
try {
§ bust = avUrl + (avUrl.includes('?') ? '&' : '?') + 'vkps=' + Date.now();
§ r = await origFetch(bust, { cache: 'no-vkStore' });
§ cur = await colorFingerprint(await r.blob());
§ diff = Math.hypot(target[0] - cur[0], target[1] - cur[1], target[2] - cur[2]);
LOG('avatar check', attempt, 'host', avHost, 'diff', Math.round(diff));
if (diff < 40) return false;
} catch (e) { LOG('avatar check fetch', e); break; }
await new Promise(res => setTimeout(res, 2000));
}
LOG('avatar check: 6 попыток, diff остался большим -> stale');
return true;
}
// Подменённое фото — это фото профиля (аватар)? Ищем его id в системном
// альбоме «profile». Иначе swap обычного фото (из сообщений, альбома)
// запускал бы saveOwnerPhoto и превращал любое фото в аватарку.
async function isProfilePhoto(photoId) {
try {
§ r = await vkApi('photos.get', { owner_id: myId(), album_id: 'profile', count: 50 });
§ items = (r && r.items) || [];
§ found = LB.inPhotoList(items, photoId);
LOG('isProfilePhoto', photoId, '->', found,
'| ids:', items.map(p => p && p.id).join(','));
return found;
} catch (e) {
LOG('isProfilePhoto: ошибка API -> считаем НЕ аватаром', e);
return false;
}
}
async function vkSwap(photoId, file, box, mode) {
setStatus('загружаю фото…');
§ uploadUrl = await getUploadUrl(photoId);
§ jpeg = await uploadBody(file, box, mode);
§ text = '';
§ parsed = null;
for (const field of ['file', 'file1']) {
§ fd = new FormData();
fd.append(field, jpeg);
§ up = await origFetch(uploadUrl, { method: 'POST', body: fd, credentials: 'include' });
text = await up.text();
try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
LOG('upload', field, text.slice(0, 200));
if (parsed && !parsed.error_code && (parsed.hash || parsed.server || parsed.files)) break;
}
if (!parsed || parsed.error_code || !parsed.hash) {
throw new Error('Странный ответ upload: ' + text.slice(0, 300));
}
setStatus('сохраняю на сервере…');
§ res = await vkApi('photos.savePhotoEditor', { response_json: text, photo: photoId });
LOG('savePhotoEditor ->', res);
publishUrls(res);
// Второй шаг: убеждаемся, что аватар-пресет пересобран. savePhotoEditor
// обычно сам запускает пересборку, но иногда пресет зависает — тогда у
// всех видна заглушка. Сравниваем цвет текущего photo_50 с новым фото:
// совпал — всё обновилось само, не совпал — принудительно зовём
// saveOwnerPhoto (он создаёт копию фото, поэтому это только запасной путь).
try {
§ isAv = await isProfilePhoto(photoId);
swapIsAvatar = isAv;
LOG('avatar case?', isAv);
if (!isAv) LOG('avatar step пропущен: фото не из профиля');
if (isAv) {
setStatus('обновляю аватар…');
§ stale = await avatarStale(jpeg);
LOG('avatar stale?', stale);
if (!stale) {
vkToast('Аватар обновлён ✓');
return res;
}
setStatus('пересобираю аватар…');
§ avRes = await vkApi('photos.getOwnerPhotoUploadServer', {});
LOG('getOwnerPhotoUploadServer ->', JSON.stringify(avRes).slice(0, 300));
// VK может вернуть vk.com/userapi.com — зеркалируем на .ru-домены,
// которые покрыты host_permissions расширения.
§ avUrl = avRes.upload_url.replace(
/^https:\/\/((?:[\w-]+\.)*)(vk|userapi)\.com\//i,
(_m, sub, dom) => 'https://' + sub + dom + '.ru/'
);
if (!avUrl) throw new Error('no upload_url: ' + JSON.stringify(avRes).slice(0, 200));
// Прямой fetch из MAIN world падает в CORS (fail to fetch) — аватар-сервер
// VK не отдаёт CORS-заголовки. Шлём файл через bridge -> background.
§ avDataUrl = await new Promise((resolve, reject) => {
§ fr = new FileReader();
fr.onload = () => resolve(fr.result);
fr.onerror = () => reject(new Error('FileReader error'));
fr.readAsDataURL(jpeg);
§ avReply = await new Promise((resolve) => {
§ requestId = 'av-' + Date.now() + '-' + Math.random().toString(36).slice(2);
§ onMsg = (e) => {
if (e.source !== window || !e.data) return;
if (e.data.source !== 'vkps-bridge' || e.data.type !== 'avatar-upload-reply') return;
if (e.data.requestId !== requestId) return;
window.removeEventListener('message', onMsg);
resolve(e.data);
};
window.addEventListener('message', onMsg);
window.postMessage({
source: 'vkps-page', type: 'avatar-upload',
requestId, url: avUrl, dataUrl: avDataUrl, mime: jpeg.type || 'image/jpeg'
}, '*');
setTimeout(() => { window.removeEventListener('message', onMsg); resolve({ ok: false, text: 'timeout' }); }, 30000);
§ avText = avReply.text || '';
§ avParsed = null;
try { avParsed = JSON.parse(avText); } catch (_) { /* ignore */ }
LOG('avatar upload ->', avText.slice(0, 300));
if (avParsed && avParsed.photo && avParsed.hash && avParsed.server) {
§ avSave = await vkApi('photos.saveOwnerPhoto', {
photo: avParsed.photo, server: avParsed.server, hash: avParsed.hash
LOG('saveOwnerPhoto ->', JSON.stringify(avSave).slice(0, 300));
vkToast('Аватар пересобран ✓');
} else {
§ avHost = avUrl;
try { avHost = new URL(avUrl).host; } catch (_) { /* ignore */ }
vkToast('Аватар: нет photo/hash/server\n' + avHost + '\n' + avText.slice(0, 150));
}
}
} catch (e) {
LOG('avatar refresh error', e);
vkToast('Аватар ошибка: ' + (e.message || e).toString().slice(0, 100));
}
return res;
}
// ---------- определение текущего фото ----------
function getPhotoIdFromUrl() { return LB.getPhotoIdFromUrl(location.href); }
function myId() {
if (USER_ID) return USER_ID;
try {
§ id = window.vk && window.vk.id;
if (id) return USER_ID = Number(id);
} catch (_) { /* ignore */ }
return null;
}
// Своё — только если владелец открытого фото равен аккаунту, под которым залогинены.
// Отрицательный owner_id — это сообщество, его не считаем своим.
function isOwn(photoId) { return LB.isOwn(photoId, myId()); }
function getPhotoIdFromVisibleImage() {
§ imgs = Array.from(document.querySelectorAll('img'))
.filter(img => img.src && (img.naturalWidth > 150 || img.width > 150))
.sort((a, b) => (b.naturalWidth * b.naturalHeight || b.width * b.height) - (a.naturalWidth * a.naturalHeight || a.width * a.height));
for (const img of imgs.slice(0, 8)) {
try {
§ path = new URL(img.src).pathname;
if (urlToPhoto.has(path)) return urlToPhoto.get(path);
} catch (_) { /* ignore */ }
}
return null;
}
function detectPhotoId() {
return getPhotoIdFromUrl() || getPhotoIdFromVisibleImage() || lastPhoto || null;
}
// ---------- UI ----------
async function vkLoadPhoto(url) {
§ r = await origFetch(url, { cache: 'reload', credentials: 'omit' });
if (!r.ok) throw new Error(String(r.status));
§ buf = await r.arrayBuffer();
if (!buf.byteLength) throw new Error('empty');
§ hash = String(buf.byteLength);
try {
§ d = await crypto.subtle.digest('SHA-256', buf);
hash = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
} catch (_) { /* ignore */ }
§ blob = new Blob([buf], { type: 'image/jpeg' });
return { hash, blob, url: URL.createObjectURL(blob) };
}
async function photoRemoteUrl(photoId, saveRes) {
§ url = findPhotoUrl(saveRes, 0);
if (url) return url;
§ r = await vkApi('photos.getById', { photos: photoId, photo_sizes: 1 });
publishUrls(r);
§ photo = Array.isArray(r) ? r[0] : (r && (r.items ? r.items[0] : r));
return bestSizeUrl(photo) || findPhotoUrl(r, 0);
}
async function serverPreview(photoId, saveRes, avoidHash) {
§ tries = avoidHash ? 6 : 1;
for (let i = 0; i < tries; i++) {
§ remote = null;
try {
remote = await photoRemoteUrl(photoId, i ? null : saveRes);
} catch (e) {
LOG('getById', e);
}
if (!remote) return null;
try {
§ got = await vkLoadPhoto(remote);
if (!avoidHash || got.hash !== avoidHash) return got.url;
URL.revokeObjectURL(got.url);
LOG('cdn ещё старый', i);
} catch (e) {
LOG('server preview', e);
return null;
}
await new Promise(res => setTimeout(res, 450));
}
return null;
}
async function ensureFresh(id, saveRes, avoidHash) {
if (saveRes) shownFor = null;
if (!wasSwapped(id)) {
setFreshBlob(null);
shownFor = null;
swapOwner = null;
swapIsAvatar = false;
holdOff();
holdFor = null;
return false;
}
if (shownFor === id && !saveRes) return true;
if (holdFor === id && !saveRes) return true;
§ gen = ++holdGen;
holdFor = id;
setFreshBlob(null);
§ release = setTimeout(() => {
if (gen === holdGen) holdOff();
}, 6000);
§ src = null;
try {
if (!TOKEN || !USER_ID) await ensureToken();
if (gen !== holdGen) return false;
// Быстрый путь: новый blob из IndexedDB — показ без сети
if (!saveRes) {
§ cached = await idbGet('fresh:' + id);
if (cached) src = URL.createObjectURL(cached);
}
if (!src) src = await serverPreview(id, saveRes || null, avoidHash || null);
// После успешной подмены сохраняем свежий blob для будущих перезагрузок
if (src && saveRes) {
try { idbSet('fresh:' + id, await (await fetch(src)).blob()); } catch (_) { /* ignore */ }
}
} catch (e) {
LOG('fresh', e);
}
if (gen !== holdGen) return false;
§ ok = false;
if (src) {
setFreshBlob(src);
ok = showOnViewer(src);
suppressStale();
for (let i = 0; i < 4; i++) {
// По подмене прямо с сетки (без просмотрщика) ok может нести
// только showEverywhere — иначе всегда вылезало бы «нужен F5».
ok = showOnViewer(src) || showEverywhere(id, src) > 0 || ok;
if (gen !== holdGen) return false;
await new Promise(r => setTimeout(r, 200));
}
}
clearTimeout(release);
if (src) startGuard(src, id, 6000);
if (gen === holdGen) {
shownFor = id;
swapOwner = String(Math.abs(Number(String(id).split('_')[0])));
holdOff();
}
return ok;
}
function armFresh() {
§ id = getPhotoIdFromUrl();
if (wasSwapped(id)) {
if (shownFor === id) {
// Уже подменено. Если вернулись из просмотрщика в галерею/профиль,
// отрисованные там <img> со старым src надо переназначить на свежий
// blob — иначе видно старое фото до F5.
if (freshBlob) {
showEverywhere(id, freshBlob);
startGuard(freshBlob, id, 4000);
}
return;
}
ensureFresh(id);
} else if (holdFor || shownFor) {
// Пользователь ушёл на страницу без фото в URL (профиль, диалог и т.д.).
// Blob НЕ отзываем. Перезапускаем guard — hookMedia подхватит аватар
// при рендере новой страницы VK.
holdFor = null;
shownFor = null;
holdGen++;
holdOff();
if (freshBlob && swapOwner) {
guardUntil = Date.now() + 4000;
} else {
guardSrc = null;
guardUntil = 0;
}
}
}
async function originalSize(photoId) {
try {
§ r = await vkApi('photos.getById', { photos: photoId, photo_sizes: 1 });
publishUrls(r);
§ photo = Array.isArray(r) ? r[0] : (r && (r.items ? r.items[0] : r));
if (photo && photo.orig_photo && photo.orig_photo.width && photo.orig_photo.height) {
return { w: Number(photo.orig_photo.width), h: Number(photo.orig_photo.height) };
}
§ best = null;
for (const s of (photo && photo.sizes) || []) {
§ w = Number(s.width) || 0;
§ h = Number(s.height) || 0;
if (w && h && (!best || w * h > best.w * best.h)) best = { w, h };
}
if (best) return best;
} catch (e) {
LOG('size', e);
}
return oldPhotoSize();
}
async function currentHash() {
§ img = mainViewerImgs()[0];
§ url = img && (img.currentSrc || img.src);
if (!url) return null;
try {
§ got = await vkLoadPhoto(url);
URL.revokeObjectURL(got.url);
return { hash: got.hash, blob: got.blob };
} catch (_) { return null; }
}
// Загружается в MAIN world до остальных модулей расширения.
function bestSizeUrl(photo) { return LB.bestSizeUrl(photo); }
// Всё ищется ВНУТРИ корня просмотрщика. Document-wide варианты ловушка:
// сетка «Мои фотографии» построена на MediaView-компонентах, и
// [class*="MediaView"] img матчит её тайлы даже с закрытым просмотрщиком —
// guard прилепливал бы blob подменённого фото на соседние фото сетки.
// Все три функции ниже — ЦЕЛЕВЫЕ (этап 4): в просмотрщике много больших
// img (лента миниатюр, соседние фото при прокрутке), и «самый большой»
// больше не аргумент «это оно». Кандидатом считается элемент, чей текущий
// URL по LB.stampTarget — exact (само подменённое фото) или avatar.
function viewerTargets() {
return {
url: el => (el.tagName === 'IMG'
? (el.currentSrc || el.src)
: ((getComputedStyle(el).backgroundImage || '').match(/url\(["']?(.*?)["']?\)/) || [])[1]),
is: url => {
§ hit = LB.stampTarget({ url: url || '', id: guardId, isAvatarCase: swapIsAvatar });
return hit === 'exact' || hit === 'avatar';
},
};
}
function mainViewerImgs() {
§ root = viewerRoot();
if (!root) return [];
§ T = viewerTargets();
§ marked = [...root.querySelectorAll('img.vkuiImageBase__img, img#pv_photo, header.MediaViewHeader ~ * img, [class*="MediaView"] img')].filter(img => {
if (!isVisible(img)) return false;
if (!T.is(T.url(img))) return false;
§ r = img.getBoundingClientRect();
return r.width > 180 && r.height > 120;
return marked.slice(0, 2);
}
function mainViewerBgs() {
§ out = [];
§ root = viewerRoot();
if (!root) return out;
§ T = viewerTargets();
for (const el of root.querySelectorAll('div')) {
§ url = T.url(el);
if (!url || !isPhotoUrl(url) || !T.is(url)) continue;
§ r = el.getBoundingClientRect();
if (r.width > 180 && r.height > 180 && r.top < innerHeight && r.bottom > 0) out.push(el);
}
out.sort((a, b) => {
§ A = a.getBoundingClientRect();
§ B = b.getBoundingClientRect();
return (B.width * B.height) - (A.width * A.height);
return out.slice(0, 2);
}
function findPhotoUrl(obj, depth) { return LB.findPhotoUrl(obj, depth); }
function inViewer(el) {
§ root = viewerRoot();
return !!(root && el && root.contains(el));
}
function viewerRoot() {
§ h = document.querySelector('header.MediaViewHeader, [data-testid="photo_viewer_mobile_header"], #pv_box, .pv_box');
if (!h) return null;
§ n = h.parentElement;
for (let i = 0; i < 5 && n && n !== document.body; i++) {
§ r = n.getBoundingClientRect();
if (r.width > 220 && r.height > 220) return n;
n = n.parentElement;
}
return h.parentElement;
}
function shieldAt(rect) {
if (!rect || rect.width < 40 || rect.height < 40) return;
§ s = document.getElementById('vkps-shield');
if (!s) {
s = document.createElement('div');
s.id = 'vkps-shield';
s.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;background:#000;';
document.documentElement.appendChild(s);
}
s.style.display = 'block';
s.style.left = rect.left + 'px';
s.style.top = rect.top + 'px';
s.style.width = rect.width + 'px';
s.style.height = rect.height + 'px';
}
function suppressStale() {
if (!freshBlob || !vkBlocking()) return;
§ root = viewerRoot();
if (!root) return;
§ T = viewerTargets();
for (const img of root.querySelectorAll('img')) {
§ r = img.getBoundingClientRect();
if (r.width < 120 || r.height < 80) continue;
// Целевой: либо помечен перехватом как устаревший, либо его URL —
// само подменённое фото. Прочие (миниатюры, соседние) не трогаем.
§ marked = img.dataset.vkpsStale === '1';
§ cur = T.url(img);
if (!marked && !T.is(cur)) continue;
img.removeAttribute('srcset');
if (img.src !== freshBlob) {
if (!prevSrc.has(img)) prevSrc.set(img, { img: img.src });
img.src = freshBlob;
}
delete img.dataset.vkpsStale;
img.style.removeProperty('visibility');
}
for (const el of root.querySelectorAll('div')) {
§ url = T.url(el);
if (!url || !isPhotoUrl(url) || !T.is(url)) continue;
§ r = el.getBoundingClientRect();
if (r.width < 80 || r.height < 80) continue;
if (!prevSrc.has(el)) prevSrc.set(el, { bg: el.style.backgroundImage });
el.dataset.vkpsSrc = freshBlob;
el.style.setProperty('background-image', 'url("' + freshBlob + '")', 'important');
}
}
function showOnViewer(src) {
setFreshBlob(src);
§ imgs = mainViewerImgs();
for (const img of imgs) {
if (img.src !== src) {
if (!prevSrc.has(img)) prevSrc.set(img, { img: img.src });
img.removeAttribute('srcset');
img.src = src;
}
img.style.removeProperty('visibility');
}
§ backs = 0;
// Только внутри просмотрщика и только ЦЕЛЕВЫЕ фоны (exact/avatar):
// document-wide он красил бы любой userapi-фон, включая тайлы сетки.
if (viewerRoot()) {
§ T = viewerTargets();
for (const el of document.querySelectorAll('[style*="userapi"], [style*="vkuserphoto"], [style*="userphoto"]')) {
§ r = el.getBoundingClientRect();
if (r.width < 80 || r.height < 80) continue;
if (!T.is(el.style.backgroundImage)) continue;
if (el.dataset.vkpsSrc === src) continue;
if (!prevSrc.has(el)) prevSrc.set(el, { bg: el.style.backgroundImage });
el.dataset.vkpsSrc = src;
el.style.backgroundImage = `url("${src}")`;
el.style.backgroundSize = el.style.backgroundSize || 'cover';
el.style.backgroundPosition = el.style.backgroundPosition || 'center';
backs++;
}
}
§ bgs = imgs.length ? [] : mainViewerBgs();
for (const el of bgs) {
el.style.backgroundImage = `url("${src}")`;
el.style.backgroundSize = 'contain';
el.style.backgroundRepeat = 'no-repeat';
el.style.backgroundPosition = 'center';
backs++;
}
LOG('refreshed', imgs.length, backs);
return imgs.length + backs > 0;
}
// Живая замена фото везде на странице (галерея, профиль), а не только в
// просмотрщике. DNR-правило ломает только НОВЫЕ запросы, а уже отрисованные
// <img> с готовым src не перезапрашиваются — поэтому подменяем их вручную
// свежим blob'ом.
//
// Два уровня совпадения:
//   - точный: из URL достаётся полный id фото (photo<id> или ?z=photo<id>) —
//     сверяем его с id подмены;
//   - по владельцу: id не извлечь (чистая CDN-ссылка), совпадает owner. Это
//     опасно в сетке (у всех твоих фото один owner), поэтому владельца
//     применяем только если совпал РОВНО ОДИН элемент.
// Загружается в MAIN world до остальных модулей расширения.
function ownerAbs(src) {
§ o = LB.ownerOf(src);
return o ? String(Math.abs(Number(o))) : null;
}
function classifyPhoto(src, id) {
if (!src) return null;
§ pid = LB.getPhotoIdFromUrl(src);
if (pid) return pid === id ? 'exact' : 'other';
§ meAbs = String(Math.abs(Number(String(id).split('_')[0])));
return ownerAbs(src) === meAbs ? 'owner' : null;
}
function showEverywhere(id, src) {
if (!src || !id) return 0;
§ targets = [];
for (const img of document.querySelectorAll('img')) {
§ cur = img.currentSrc || img.src;
if (!cur || cur === src || !isPhotoUrl(cur)) continue;
§ c = classifyPhoto(cur, id);
if (c) targets.push({ el: img, kind: c });
}
for (const el of document.querySelectorAll('[style*="background-image"],[style*="userapi"],[style*="vkuserphoto"],[style*="vkusercdn"],[style*="userphoto"]')) {
§ bg = el.style.backgroundImage;
if (!bg || bg === 'none') continue;
§ c = classifyPhoto(bg, id);
if (c) targets.push({ el, kind: c });
}
// Считаем «неизвестных» по владельцу: если их больше одного — это сетка
// разных твоих фото, подменяем только точные совпадения. Fallback
// разрешён только когда подменено фото профиля (swapIsAvatar): иначе
// аватарка — единственная «твоя» картинка на странице — получала бы
// blob чужого (например, диалогового) фото.
§ ownerHits = targets.filter(t => t.kind === 'owner').length;
§ allowOwnerFallback = LB.ownerFallbackAllowed(ownerHits, swapIsAvatar);
§ n = 0;
for (const t of targets) {
if (t.kind === 'owner' && !allowOwnerFallback) continue;
§ r = t.el.getBoundingClientRect();
if (r.width < 60 || r.height < 60) continue;
if (t.el.tagName === 'IMG') {
if (t.el.src !== src) {
if (!prevSrc.has(t.el)) prevSrc.set(t.el, { img: t.el.src });
t.el.removeAttribute('srcset');
t.el.src = src;
n++;
}
} else {
if (t.el.dataset.vkpsSrc === src) continue;
if (!prevSrc.has(t.el)) prevSrc.set(t.el, { bg: t.el.style.backgroundImage });
t.el.dataset.vkpsSrc = src;
t.el.style.backgroundImage = 'url("' + src + '")';
n++;
}
}
console.log('[VKPS] showEverywhere: ' + n + '/' + targets.length + ' подменено (owner=' + ownerHits + ', allow=' + allowOwnerFallback + ')');
return n;
}
// Загружается в MAIN world до остальных модулей расширения.
async function vkRun() {
if (!vkEnabled) {
try { vkEnabled = localStorage.getItem('vkps-vkEnabled') !== '0'; } catch (_) {}
if (!vkEnabled) return;
}
if (!await ensureToken()) {
setStatus('');
vkToast('VK не выдал ключ для загрузки. Обнови страницу (нужно быть залогиненным) и попробуй снова.', 6000);
return;
}
§ id = detectPhotoId();
if (!id) {
vkToast('Не понял, какое это фото. Открой его в просмотрщике (щёлкни по фото) и попробуй снова.', 6000);
return;
}
if (!isOwn(id)) {
LOG('чужое фото, пропуск', id, 'мой id', myId());
setStatus('');
return;
}
LOG('detected photo id:', id);
§ size = await originalSize(id);
§ savedOrig = await idbGet('orig:' + id);
§ opts = await askOptions(size, !!savedOrig);
if (!opts) return;
§ file;
if (opts.restore) {
file = new File([savedOrig], 'original.jpg', { type: 'image/jpeg' });
} else {
// opts.file уже выбран в askOptions (синхронный клик по «Выбрать фото»)
maxSide = opts.maxSide || 2560;
file = opts.file;
if (!file) return;
}
§ old = await currentHash();
try {
// Сохраняем оригинал до первой подмены, чтобы потом можно было вернуть
if (!opts.restore && old && old.blob && !savedOrig) idbSet('orig:' + id, old.blob);
// scale 'none' -> грузим в родных пропорциях (только downscale под 8192):
// именно так хранятся фото, реально загруженные через редактор VK
§ fitBox = (opts.restore || !opts.scale || opts.scale === 'none') ? null : opts.size;
§ saved = await vkSwap(id, file, fitBox, opts.scale || 'none');
rememberSwap(id);
holdFor = null;
§ shown = await ensureFresh(id, saved, old && old.hash);
if (!shown) {
setStatus('');
vkToast('Фото уже заменено на сервере, но ВК ещё показывает старое. Обнови страницу (F5) — появится новое.', 6000);
return;
}
setStatus('готово');
vkToast(opts.restore ? 'Первое фото вернулось на место' : 'Готово — фото заменено');
} catch (e) {
console.error('[VK Photo Swap]', e);
vkToast('Ошибка: ' + e.message, 6000);
} finally {
setTimeout(() => setStatus(''), 3000);
}
}
// ---------- сообщения от моста (popup: вкл/выкл, отладка, список) ----------
window.addEventListener('message', e => {
if (e.source !== window || !e.data || e.data.source !== 'vkps-bridge') return;
if (e.data.type === 'vkEnabled') {
vkEnabled = !!e.data.value;
try { localStorage.setItem('vkps-vkEnabled', vkEnabled ? '1' : '0'); } catch (_) { /* ignore */ }
if (!vkEnabled) {
holdFor = null;
shownFor = null;
swapOwner = null;
holdGen++;
setFreshBlob(null);
guardSrc = null;
guardUntil = 0;
swapIsAvatar = false;
holdOff();
§ b = document.getElementById(BTN_ID);
if (b) b.remove();
} else {
syncButton();
}
} else if (e.data.type === 'debug') {
DEBUG = !!e.data.value;
try { localStorage.setItem('vkps-debug', DEBUG ? '1' : '0'); } catch (_) { /* ignore */ }
} else if (e.data.type === 'get-swapped') {
window.postMessage({
source: 'vkps-page', type: 'swapped-reply',
requestId: e.data.requestId, ids: readSwapped(),
}, '*');
} else if (e.data.type === 'clear-swapped') {
try { localStorage.removeItem(LB.SWAPPED_KEY); } catch (_) { /* ignore */ }
holdFor = null;
shownFor = null;
swapOwner = null;
holdGen++;
setFreshBlob(null);
guardSrc = null;
guardUntil = 0;
swapIsAvatar = false;
holdOff();
§ b = document.getElementById(BTN_ID);
if (b) b.remove();
}
installHoldCss();
// Ранний hold: если фото открыто уже подменённое — прячем старое сразу,
// до того как VK его отрисует (иначе мигалка при каждой перезагрузке).
if (vkEnabled && wasSwapped(getPhotoIdFromUrl())) holdOn();
if (document.body) vkMountUI();
else document.addEventListener('DOMContentLoaded', vkMountUI);