/* VK Photo Swap — чистое ядро без DOM/chrome.
 *
 * Всё здесь тестируемо (см. tests/lib.test.mjs) и переиспользуется page.js,
 * который оборачивает эти функции тонкими браузерными обёртками (location,
 * localStorage, myId, urlToPhoto). Экспорт двойной: в MAIN-мире страница
 * берёт window.VKPS_LIB, в Node тесты — require/module.exports.
 */
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  root.VKPS_LIB = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SWAPPED_KEY = 'vkps-swapped-v1';
  const SWAPPED_LIMIT = 40;
  const URLMAP_LIMIT = 500;
  const EXTRACT_DEPTH = 6;

  // ---------- распознавание строк ----------

  // Ссылка на фото VK (для hold/подмены в просмотрщике)
  function isPhotoUrl(v) {
    return typeof v === 'string' && /userapi|vkuserphoto|userphoto|sun\d/i.test(v);
  }

  // Запрос к web-API VK (для перехвата токена и id)
  function isApi(url) {
    return !!url && /web\.api\.vk\.ru\/method\//.test(url);
  }

  // ---------- список подменённых фото (поверх localStorage) ----------

  function readSwapped(storage) {
    try {
      const raw = storage && storage.getItem(SWAPPED_KEY);
      const list = JSON.parse(raw || '[]');
      return Array.isArray(list) ? list : [];
    } catch (_) { return []; }
  }

  function rememberSwap(storage, id) {
    if (!id) return;
    const list = readSwapped(storage).filter(x => x !== id);
    list.push(id);
    try { storage.setItem(SWAPPED_KEY, JSON.stringify(list.slice(-SWAPPED_LIMIT))); }
    catch (_) { /* ignore */ }
  }

  function wasSwapped(storage, id) {
    return !!id && readSwapped(storage).includes(id);
  }

  // ---------- цвет ----------

  // "rgb(1, 2, 3)" / "rgba(1, 2, 3, .5)" -> [1, 2, 3]; прозрачный -> null
  function rgbOf(c) {
    const m = String(c || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    if (m[4] !== undefined && Number(m[4]) === 0) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }

  function luminance(rgb) {
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  // ---------- определение фото ----------

  // id из URL: ?z=photo-1_2 или /photo-1_2. Принимает href целиком.
  function getPhotoIdFromUrl(href) {
    const z = String(href || '').match(/[?&]z=photo(-?\d+_\d+)/);
    if (z) return z[1];
    const path = String(href || '').match(/\/photo(-?\d+_\d+)/);
    if (path) return path[1];
    return null;
  }

  // owner_id из любой формы ссылки на фото VK: ?z=photo-2_456, /photo123_456,
  // CDN-путь .../u123456/... или .../-6/u.../. Возвращает owner со знаком там,
  // где он есть в URL (для чистых ссылок — без знака), иначе null.
  function ownerOf(src) {
    const s = String(src || '');
    const z = s.match(/[?&]z=photo(-?\d+)_/);
    if (z) return z[1];
    const p = s.match(/\/photo(-?\d+)_/);
    if (p) return p[1];
    // Сначала вариант со знаком (/–6/u.../), иначе -6 не поймаем: у /u.../
    // число user-id совпало бы раньше.
    const d = s.match(/\/(-\d+)\/u\d+\//);
    if (d) return d[1];
    const u = s.match(/(?:^|[\/\-])u(\d{2,})\//);
    if (u) return u[1];
    return null;
  }

  // owner_id открытого фото совпадает с id залогиненного аккаунта.
  // Отрицательный owner (сообщество) не считается своим.
  function isOwn(photoId, me) {
    if (!photoId || !me) return false;
    const owner = Number(String(photoId).split('_')[0]);
    if (!Number.isFinite(owner)) return false;
    return owner === Number(me);
  }

  // ---------- решения «/avatar case/» (регрессии 0.9.8–0.9.10) ----------

  // Подменённое фото есть в списке фото профиля (системный альбом 'profile')?
  // Только avatar-case даёт(extension) право трогать чужой рендер: аватарку
  // на новой странице и owner-fallback в showEverywhere.
  // photos.get в algunos ответах отдаёт id БЕЗ owner-префикса (лог 0.9.20:
  // подменено '1123182412_456239019', в списке '456239019') — поэтому
  // сверяем и полный id, и хвост. Альбом свой, ложных пар практически нет.
  function inPhotoList(items, photoId) {
    const pid = String(photoId);
    const tail = pid.indexOf('_') !== -1 ? pid.split('_')[1] : pid;
    return (Array.isArray(items) ? items : []).some(p => {
      if (!p) return false;
      const id = String(p.id);
      return id === pid || id === tail
        || id.split('_').pop() === tail; // обе стороны могут быть bare/full
    });
  }

  // …и это ТЕКУЩИЙ аватар, а не одна из старых копий? saveOwnerPhoto оставляет
  // копию в альбоме profile навсегда; за несколько итераций там оседает
  // стопка копий, и хвост-матч ловил «обычное» фото (регрессия 0.9.23:
  // подмена обычного фото запускала аватар-шаг). Текущий аватар — самый
  // свежий (наибольший численный id) элемент списка.
  function isCurrentProfilePhoto(items, photoId) {
    if (!Array.isArray(items) || !items.length) return false;
    const pid = String(photoId);
    const tail = pid.indexOf('_') !== -1 ? pid.split('_')[1] : pid;
    let matched = null;
    let maxVal = -1;
    for (const p of items) {
      if (!p) continue;
      const id = String(p.id);
      const t = id.split('_').pop();
      const v = Number(t);
      if (!isNaN(v) && v > maxVal) maxVal = v;
      if (matched === null && (id === pid || id === tail || t === tail)) matched = t;
    }
    return matched !== null && Number(matched) === maxVal;
  }

  // Можно ли hookMedia (перехват img.src) отдавать свежий blob ЛЮБОЙ photo-url
  // в guard-окне? Требует: есть подмена, она же фото профиля, есть blob,
  // окно не истекло. Иначе подменённое фото из диалога прилипало бы к
  // аватарке в профиле (регрессия 0.9.9).
  function bySwapActive(s) {
    s = s || {};
    return !!(s.swapOwner && s.isAvatarCase && s.hasBlob && s.now < s.guardUntil);
  }

  // Разрешён ли owner-fallback в showEverywhere (замена «неизвестной» картинки
  // того же владельца)? Ровно одна такая + avatar-case. Без avatar-case
  // единственная «своя» картинка на профиле (аватарка) получала бы blob
  // чужого фото (регрессия 0.9.10).
  function ownerFallbackAllowed(ownerHits, isAvatarCase) {
    return ownerHits <= 1 && !!isAvatarCase;
  }

  // ---------- целевой guard (этап 4) ----------
  // Кому можно прилепить свежий blob? Ответ на вопрос «это ТА photo?»:
  //   'exact'  — URL указывает ровно на подменённое фото;
  //   'avatar' — avatar-case и URL ведёт на пресет аватара того же владельца;
  //   null     — чужое фото (сосед в сетке/ленте/диалоге) -> не трогаем.
  // Время-окно guard'а остаётся, но «кому» больше не решается размером
  // элемента или proximity к просмотрщику.
  function avatarPresetUrl(src) {
    const s = String(src || '');
    return /(?:^|[\/\-])photo\d+_/.test(s) || /\/u\d{2,}\//.test(s) || /avatar/i.test(s);
  }

  // Ключ «пресета» картинки: origin+pathname без query. У avatar-пресетов
  // (s/v1/if1/...) все размеры делят один путь, а в самом URL нет ни photo-id,
  // ни /u123/ — ownerOf их не видит. Поэтому аватар-шаг запоминает пути
  // пресетов, а stampTarget сверяет по этому списку.
  function avatarKey(src) {
    try {
      const u = new URL(String(src || ''));
      if (!/^https?:$/.test(u.protocol)) return null;
      return u.origin + u.pathname;
    } catch (_) { return null; }
  }

  function stampTarget(s) {
    s = s || {};
    const url = String(s.url || '');
    if (!url) return null;
    // Запомненные avatar-пресеты того же владельца (аватар-кейс): путь
    // совпал — это аватарка, штампуем независимо от формы URL.
    if (s.isAvatarCase && s.avatarPaths && s.avatarPaths.length) {
      const key = avatarKey(url);
      if (key && s.avatarPaths.indexOf(key) !== -1) return 'avatar';
    }
    const pid = getPhotoIdFromUrl(url);
    if (pid) {
      if (String(s.id) === pid) return 'exact';
      // photo456_9 (владелец положительный, без дефиса) — форма аватар-пресета,
      // а не «другое фото альбома»: у альбомных фото owner отрицательный.
      if (s.isAvatarCase && !pid.includes('-') && avatarPresetUrl(url)) return 'avatar';
      return null;
    }
    if (s.isAvatarCase) {
      const owner = ownerOf(url);
      const meAbs = String(Math.abs(Number(String(s.id || '').split('_')[0])));
      if (owner != null && String(Math.abs(Number(owner))) === meAbs && avatarPresetUrl(url)) return 'avatar';
    }
    return null;
  }

  // ---------- карта url -> "owner_id_id" ----------

  // Ищет объекты фото в произвольном JSON и кладёт пути их картинок в map.
  // map — отдельный аргумент, чтобы функция была чистой.
  function extractPhotos(obj, map, depth) {
    if (!obj || typeof obj !== 'object' || (depth || 0) > EXTRACT_DEPTH) return map;
    if (typeof obj.id === 'number' && typeof obj.owner_id === 'number' &&
        (Array.isArray(obj.sizes) || obj.url || Object.keys(obj).some(k => k.startsWith('photo_')))) {
      const photoId = `${obj.owner_id}_${obj.id}`;
      const urls = [];
      if (Array.isArray(obj.sizes)) {
        for (const s of obj.sizes) if (s && s.url) urls.push(s.url);
      }
      if (obj.url) urls.push(obj.url);
      for (const k of Object.keys(obj)) {
        if (k.startsWith('photo_') && typeof obj[k] === 'string' && obj[k].includes('http')) urls.push(obj[k]);
      }
      for (const u of urls) {
        try {
          const path = new URL(u).pathname;
          if (map.size >= URLMAP_LIMIT) map.delete(map.keys().next().value);
          map.set(path, photoId);
        } catch (_) { /* битый url — пропускаем */ }
      }
    }
    if (Array.isArray(obj)) {
      for (const item of obj) extractPhotos(item, map, (depth || 0) + 1);
    } else {
      for (const v of Object.values(obj)) extractPhotos(v, map, (depth || 0) + 1);
    }
    return map;
  }

  // ---------- выбор лучшего URL картинки ----------

  function bestSizeUrl(photo) {
    const sizes = [];
    if (photo && Array.isArray(photo.sizes)) sizes.push(...photo.sizes);
    if (photo && photo.orig_photo) sizes.push(photo.orig_photo);
    let best = null;
    for (const s of sizes) {
      const u = s && (s.url || s.src);
      if (!u) continue;
      const w = Number(s.width) || 0;
      if (!best || w >= best.w) best = { w, u };
    }
    return best && best.u;
  }

  // Первый URL фото, встречающийся в произвольном ответе API (глубина <= 6)
  function findPhotoUrl(obj, depth) {
    if (!obj || typeof obj !== 'object' || depth > EXTRACT_DEPTH) return null;
    const direct = bestSizeUrl(obj);
    if (direct) return direct;
    const list = Array.isArray(obj) ? obj : Object.values(obj);
    for (const v of list) {
      if (v && typeof v === 'object') {
        const u = findPhotoUrl(v, depth + 1);
        if (u) return u;
      }
    }
    return null;
  }

  // ---------- сбор url для сброса кэша ----------

  function collectUrls(obj, out, depth) {
    if (!obj || depth > 8) return out;
    if (typeof obj === 'string') {
      if (/^https?:/i.test(obj) && isPhotoUrl(obj)) out.push(obj);
      return out;
    }
    if (typeof obj !== 'object') return out;
    const list = Array.isArray(obj) ? obj : Object.values(obj);
    for (const v of list) collectUrls(v, out, depth + 1);
    return out;
  }

  // ---------- токен из параметров запроса ----------

  // Достаёт access_token и photo из тела запроса (URLSearchParams-подобного).
  // Возвращает { token, photoId } — page.js решает, что с ними делать.
  function sniffParams(params) {
    let token = null;
    let photoId = null;
    try {
      const t = params && params.get('access_token');
      if (t) token = String(t);
      for (const k of ['photo', 'photo_id', 'photos']) {
        const v = params && params.get(k);
        const m = v && String(v).match(/-?\d+_\d+/);
        if (m) { photoId = m[0]; break; }
      }
    } catch (_) { /* ignore */ }
    return { token, photoId };
  }

  // ---------- токен из JSON-ответа ----------

  function sniffResponse(json) {
    const d = json && json.data;
    const token = d && typeof d.access_token === 'string' && d.access_token.length > 20
      ? d.access_token : null;
    const userId = d && d.user_id ? Number(d.user_id) : null;
    return { token, userId };
  }

  return {
    SWAPPED_KEY,
    SWAPPED_LIMIT,
    URLMAP_LIMIT,
    EXTRACT_DEPTH,
    isPhotoUrl,
    isApi,
    readSwapped,
    rememberSwap,
    wasSwapped,
    rgbOf,
    luminance,
    getPhotoIdFromUrl,
    ownerOf,
    isOwn,
    inPhotoList,
    isCurrentProfilePhoto,
    bySwapActive,
    ownerFallbackAllowed,
    avatarPresetUrl,
    avatarKey,
    stampTarget,
    extractPhotos,
    bestSizeUrl,
    findPhotoUrl,
    collectUrls,
    sniffParams,
    sniffResponse,
  };
});