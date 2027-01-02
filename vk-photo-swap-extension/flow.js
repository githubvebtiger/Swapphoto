'use strict';
// flow.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  function sniffRequest(url, body) {
    if (!isApi(url)) return;
    let p = null;
    if (typeof body === 'string') p = new URLSearchParams(body);
    else if (body instanceof URLSearchParams || body instanceof FormData) p = body;
    if (!p) return;
    const { token, photoId } = LB.sniffParams(p);
    if (token) TOKEN = token;
    if (photoId) lastPhoto = photoId;
  }

  // ---------- ответы сайта: карта url -> photo id ----------

  function extractPhotos(obj, depth) { LB.extractPhotos(obj, urlToPhoto, depth); }

  function sniffResponse(json) {
    const { token, userId } = LB.sniffResponse(json);
    if (token) TOKEN = token;
    if (userId) USER_ID = userId;
    extractPhotos(json, 0);
  }

  async function ensureToken() {
    if (TOKEN && USER_ID) return TOKEN;
    const urls = ['https://login.vk.ru/?act=web_token'];
    for (const url of urls) {
      try {
        const r = await origFetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'version=1&app_id=6287487',
        });
        const j = await r.json();
        const t = j && j.data && j.data.access_token;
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
    const url = typeof input === 'string' ? input : input && input.url;
    sniffRequest(url, init && init.body);
    const p = origFetch.apply(this, arguments);
    if (isApi(url) || isTokenUrl(url)) {
      p.then(res => {
        try {
          const clone = res.clone();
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
      });
    }
    return origSend.apply(this, arguments);
  };

  // ---------- API ----------

  async function vkRpc(method, params) {
    const body = new URLSearchParams({ ...params, access_token: TOKEN });
    const r = await origFetch(`${API_BASE}${method}?${API_QS}`, {
      method: 'POST',
      body,
      credentials: 'include',
    });
    const j = await r.json();
    if (j.error) throw new Error(`${method}: ${j.error.error_code} ${j.error.error_msg}`);
    return j.response;
  }

  async function getUploadUrl(photoId) {
    let r;
    try {
      r = await vkRpc('photos.getPhotoEditorUploadServer', {});
    } catch (e) {
      r = await vkRpc('photos.getPhotoEditorUploadServer', { photo: photoId });
    }
    const url = r.upload_url || r.url ||
      Object.values(r).find(v => typeof v === 'string' && v.startsWith('https://'));
    if (!url) throw new Error('Не нашёл upload_url в ответе: ' + JSON.stringify(r));
    return url;
  }

  // любой файл -> JPEG (сервер ждёт image/jpeg, лимит сторон 1..8192)
  // mode: fill (заполнить кадр, обрезка краёв), blur (вписать + размытый фон),
  //       fit (вписать, белые поля)

  async function toJpeg(file, box, mode) {
    const bmp = await createImageBitmap(file);
    let w;
    let h;
    if (box && box.w > 1 && box.h > 1) {
      const cap = 8192;
      const k = Math.min(1, cap / box.w, cap / box.h);
      w = Math.max(1, Math.round(box.w * k));
      h = Math.max(1, Math.round(box.h * k));
    } else {
      const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      w = Math.max(1, Math.round(bmp.width * k));
      h = Math.max(1, Math.round(bmp.height * k));
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const sCover = Math.max(w / bmp.width, h / bmp.height);
    if (mode === 'blur') {
      // Фон: то же фото, растянутое на весь кадр с запасом и размытое
      const sb = sCover * 1.12;
      ctx.filter = 'blur(48px) brightness(.88)';
      ctx.drawImage(bmp, (w - bmp.width * sb) / 2, (h - bmp.height * sb) / 2,
        bmp.width * sb, bmp.height * sb);
      ctx.filter = 'none';
      const s = Math.min(w / bmp.width, h / bmp.height);
      ctx.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2,
        bmp.width * s, bmp.height * s);
    } else if (mode === 'fill') {
      // Заполняем кадр целиком, excess обрезается по центру (как в редакторе VK)
      ctx.drawImage(bmp, (w - bmp.width * sCover) / 2, (h - bmp.height * sCover) / 2,
        bmp.width * sCover, bmp.height * sCover);
    } else {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      const s = Math.min(w / bmp.width, h / bmp.height);
      ctx.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2,
        bmp.width * s, bmp.height * s);
    }
    if (bmp.close) bmp.close();
    return await new Promise((res, rej) =>
      c.toBlob(b => (b ? res(b) : rej(new Error('toBlob вернул null'))), 'image/jpeg', 0.95));
  }

  function collectUrls(obj, out, depth) { LB.collectUrls(obj, out, depth); }

  function publishUrls(obj) {
    const urls = [];
    collectUrls(obj, urls, 0);
    if (!urls.length) return;
    window.postMessage({ source: 'vkps-page', type: 'bust', urls }, '*');
  }

  async function uploadBody(file, box, mode) {
    const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name || '');
    if (!box && jpeg) {
      try {
        const bmp = await createImageBitmap(file);
        const ok = bmp.width > 0 && bmp.height > 0 && bmp.width <= maxSide && bmp.height <= maxSide;
        if (bmp.close) bmp.close();
        if (ok) return new File([file], 'photo.jpg', { type: 'image/jpeg' });
      } catch (_) { /* fall through */ }
    }
    const blob = await toJpeg(file, box, mode);
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }

  // Средний цвет картинки, уменьшенной до 8×8 — грубый «отпечаток» для
  // сравнения аватара с новым фото. При cropSquare — сначала центральный
  // квадратный кроп: avatar-пресет (photo_50 и другие) — это кроп КАДРА, а
  // не весь кадр. Без кропа среднее цветного прямоугольника сравнивалось со
  // средним квадрата, diff оставался большим всегда → «stale» → saveOwnerPhoto
  // создавал копию фото вместо пересборки (регрессия 0.9.21).
  async function colorFingerprint(file, cropSquare) {
    const bmp = await createImageBitmap(file);
    let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
    if (cropSquare && bmp.width !== bmp.height) {
      const side = Math.min(bmp.width, bmp.height);
      sx = (bmp.width - side) / 2;
      sy = (bmp.height - side) / 2;
      sw = sh = side;
    }
    const c = new OffscreenCanvas(8, 8);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, 8, 8);
    bmp.close();
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return [r / n, g / n, b / n];
  }

  // Avатар устарел? Тянем photo_50 и сверяем цвет с новым фото (центральным
  // кропом). До 8 попыток с растущей паузой — пересборка пресета на сервере
  // занимает время. Возвращает: false — свежий (или аватара нет вообще),
  // true — устарел.

  async function avatarStale(jpeg) {
    let avUrl = null;
    let getErr = null;
    for (let i = 0; i < 2 && avUrl === null && !getErr; i++) {
      try {
        const u = await vkRpc('users.get', { user_ids: myId(), fields: 'photo_50' });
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
    // Путь пресета запоминаем: в s/v1/...-URL нет ни id, ни /u123/, и guard
    // иначе не находит аватарку на странице (0 целей).
    noteAvatarUrl(avUrl);
    let avHost = '';
    try { avHost = new URL(avUrl).host; } catch (_) { /* ignore */ }
    let target;
    try { target = await colorFingerprint(jpeg, true); } catch (e) { LOG('avatar check: fingerprint', e); return true; }
    let checked = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        const bust = avUrl + (avUrl.includes('?') ? '&' : '?') + 'vkps=' + Date.now();
        // 'no-store' — единственное валидное значение RequestCache здесь.
        // ('no-vkStore' после разбивки → TypeError на каждой попытке →
        // catch/break → ложный 'stale' → копия фото. Регрессия 0.9.22.)
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), 5000);
        let r;
        try { r = await origFetch(bust, { cache: 'no-store', signal: ctl.signal }); }
        finally { clearTimeout(to); }
        const cur = await colorFingerprint(await r.blob());
        checked++;
        const diff = Math.hypot(target[0] - cur[0], target[1] - cur[1], target[2] - cur[2]);
        LOG('avatar check', attempt, 'host', avHost, 'diff', Math.round(diff));
        if (diff < 40) return false;
      } catch (e) {
        LOG('avatar check attempt', attempt, 'не удалась:', (e && e.message) || e);
      }
      // Растущая пауза: 2,3,4,5,6,7,8 c — до ~35 c. Пересборка пресета на
      // сервере иногда занимает дольше 12 c, а ложный 'stale' стоит копии
      // фото в альбоме.
      await new Promise(res => setTimeout(res, 1000 * (attempt + 2)));
    }
    if (checked === 0) {
      // Ни одной успешной проверки — сравнивать было нечем. Раньше это
      // означало «stale → копия»; теперь считаем свежим: savePhotoEditor
      // пресет пересобирает сам, а лишняя копия хуже заглушки (0.9.23).
      LOG('avatar check: 0 успешных проверок -> считаем свежим (без копии)');
      return false;
    }
    LOG('avatar check: 8 попыток, diff остался большим -> stale');
    return true;
  }

  // Подменённое фото — это фото профиля (аватар)? Ищем его id в системном
  // альбоме «profile» И требуем, чтобы это был самый свежий элемент: старые
  // копии от прошлых saveOwnerPhoto оседают в альбоме, и обычный хвост-матч
  // ловил не тот фото (регрессия 0.9.23). Иначе swap обычного фото (из
  // сообщений, альбома) запускал бы saveOwnerPhoto и превращал любое фото
  // в аватарку.

  async function isProfilePhoto(photoId) {
    try {
      const r = await vkRpc('photos.get', { owner_id: myId(), album_id: 'profile', count: 50 });
      const items = (r && r.items) || [];
      const found = LB.isCurrentProfilePhoto(items, photoId);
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
    const uploadUrl = await getUploadUrl(photoId);
    const jpeg = await uploadBody(file, box, mode);
    let text = '';
    let parsed = null;
    for (const field of ['file', 'file1']) {
      const fd = new FormData();
      fd.append(field, jpeg);
      const up = await origFetch(uploadUrl, { method: 'POST', body: fd, credentials: 'include' });
      text = await up.text();
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      LOG('upload', field, text.slice(0, 200));
      if (parsed && !parsed.error_code && (parsed.hash || parsed.server || parsed.files)) break;
    }
    if (!parsed || parsed.error_code || !parsed.hash) {
      throw new Error('Странный ответ upload: ' + text.slice(0, 300));
    }

    setStatus('сохраняю на сервере…');
    const res = await vkRpc('photos.savePhotoEditor', { response_json: text, photo: photoId });
    LOG('savePhotoEditor ->', res);
    publishUrls(res);

    // Второй шаг: убеждаемся, что аватар-пресет пересобран. savePhotoEditor
    // обычно сам запускает пересборку, но иногда пресет зависает — тогда у
    // всех видна заглушка. Сравниваем цвет текущего photo_50 с новым фото:
    // совпал — всё обновилось само, не совпал — принудительно зовём
    // saveOwnerPhoto (он создаёт копию фото, поэтому это только запасной путь).
    try {
      const isAv = await isProfilePhoto(photoId);
      swapIsAvatar = isAv;
      LOG('avatar case?', isAv);
      if (!isAv) LOG('avatar step пропущен: фото не из профиля');
      if (isAv) {
      setStatus('обновляю аватар…');
      const stale = await avatarStale(jpeg);
      LOG('avatar stale?', stale);
      if (!stale) {
        vkToast('Аватар обновлён ✓');
        return res;
      }
      setStatus('пересобираю аватар…');
      const avRes = await vkRpc('photos.getOwnerPhotoUploadServer', {});
      LOG('getOwnerPhotoUploadServer ->', JSON.stringify(avRes).slice(0, 300));
      // VK может вернуть vk.com/userapi.com — зеркалируем на .ru-домены,
      // которые покрыты host_permissions расширения.
      const avUrl = avRes.upload_url.replace(
        /^https:\/\/((?:[\w-]+\.)*)(vk|userapi)\.com\//i,
        (_m, sub, dom) => 'https://' + sub + dom + '.ru/'
      );
      if (!avUrl) throw new Error('no upload_url: ' + JSON.stringify(avRes).slice(0, 200));
      // Прямой fetch из MAIN world падает в CORS (fail to fetch) — аватар-сервер
      // VK не отдаёт CORS-заголовки. Шлём файл через bridge -> background.
      const avDataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('FileReader error'));
        fr.readAsDataURL(jpeg);
      });
      const avReply = await new Promise((resolve) => {
        const requestId = 'av-' + Date.now() + '-' + Math.random().toString(36).slice(2);
        const onMsg = (e) => {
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
      });
      const avText = avReply.text || '';
      let avParsed = null;
      try { avParsed = JSON.parse(avText); } catch (_) { /* ignore */ }
      LOG('avatar upload ->', avText.slice(0, 300));
      if (avParsed && avParsed.photo && avParsed.hash && avParsed.server) {
        const avSave = await vkRpc('photos.saveOwnerPhoto', {
          photo: avParsed.photo, server: avParsed.server, hash: avParsed.hash
        });
        LOG('saveOwnerPhoto ->', JSON.stringify(avSave).slice(0, 300));
        // Пресеты нового аватара: запоминаем пути (для guard) и bust'им кэш.
        if (avSave) {
          for (const k of Object.keys(avSave)) {
            if (k.startsWith('photo_') && typeof avSave[k] === 'string') noteAvatarUrl(avSave[k]);
          }
          publishUrls(avSave);
        }
        vkToast('Аватар пересобран ✓');
      } else {
        let avHost = avUrl;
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
      const id = window.vk && window.vk.id;
      if (id) return USER_ID = Number(id);
    } catch (_) { /* ignore */ }
    return null;
  }

  // Своё — только если владелец открытого фото равен аккаунту, под которым залогинены.
  // Отрицательный owner_id — это сообщество, его не считаем своим.

  function isOwn(photoId) { return LB.isOwn(photoId, myId()); }

  function getPhotoIdFromVisibleImage() {
    const imgs = Array.from(document.querySelectorAll('img'))
      .filter(img => img.src && (img.naturalWidth > 150 || img.width > 150))
      .sort((a, b) => (b.naturalWidth * b.naturalHeight || b.width * b.height) - (a.naturalWidth * a.naturalHeight || a.width * a.height));

    for (const img of imgs.slice(0, 8)) {
      try {
        const path = new URL(img.src).pathname;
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
    const r = await origFetch(url, { cache: 'reload', credentials: 'omit' });
    if (!r.ok) throw new Error(String(r.status));
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) throw new Error('empty');
    let hash = String(buf.byteLength);
    try {
      const d = await crypto.subtle.digest('SHA-256', buf);
      hash = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (_) { /* ignore */ }
    const blob = new Blob([buf], { type: 'image/jpeg' });
    return { hash, blob, url: URL.createObjectURL(blob) };
  }

  async function photoRemoteUrl(photoId, saveRes) {
    let url = findPhotoUrl(saveRes, 0);
    if (url) return url;
    const r = await vkRpc('photos.getById', { photos: photoId, photo_sizes: 1 });
    publishUrls(r);
    const photo = Array.isArray(r) ? r[0] : (r && (r.items ? r.items[0] : r));
    return bestSizeUrl(photo) || findPhotoUrl(r, 0);
  }

  async function serverPreview(photoId, saveRes, avoidHash) {
    const tries = avoidHash ? 6 : 1;
    for (let i = 0; i < tries; i++) {
      let remote = null;
      try {
        remote = await photoRemoteUrl(photoId, i ? null : saveRes);
      } catch (e) {
        LOG('getById', e);
      }
      if (!remote) return null;
      try {
        const got = await vkLoadPhoto(remote);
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
    const gen = ++holdGen;
    holdFor = id;
    setFreshBlob(null);
    // Перезагрузка страницы: путей avatar-пресетов в памяти может уже не быть
    // (или страница открывает их заново) — освежаем photo_50 владельца, чтобы
    // guard снова видел аватарку.
    if (!saveRes && (USER_ID || myId())) {
      vkRpc('users.get', { user_ids: myId(), fields: 'photo_50' })
        .then(u => { if (u && u[0] && u[0].photo_50) { swapIsAvatar = true; noteAvatarUrl(u[0].photo_50); } })
        .catch(() => { /* ignore */ });
    }
    const release = setTimeout(() => {
      if (gen === holdGen) holdOff();
    }, 6000);
    let src = null;
    try {
      if (!TOKEN || !USER_ID) await ensureToken();
      if (gen !== holdGen) return false;
      // Быстрый путь: новый blob из IndexedDB — показ без сети
      if (!saveRes) {
        const cached = await idbGet('fresh:' + id);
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
    let ok = false;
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
    const id = getPhotoIdFromUrl();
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
      const r = await vkRpc('photos.getById', { photos: photoId, photo_sizes: 1 });
      publishUrls(r);
      const photo = Array.isArray(r) ? r[0] : (r && (r.items ? r.items[0] : r));
      if (photo && photo.orig_photo && photo.orig_photo.width && photo.orig_photo.height) {
        return { w: Number(photo.orig_photo.width), h: Number(photo.orig_photo.height) };
      }
      let best = null;
      for (const s of (photo && photo.sizes) || []) {
        const w = Number(s.width) || 0;
        const h = Number(s.height) || 0;
        if (w && h && (!best || w * h > best.w * best.h)) best = { w, h };
      }
      if (best) return best;
    } catch (e) {
      LOG('size', e);
    }
    return oldPhotoSize();
  }

  async function currentHash() {
    const img = mainViewerImgs()[0];
    const url = img && (img.currentSrc || img.src);
    if (!url) return null;
    try {
      const got = await vkLoadPhoto(url);
      URL.revokeObjectURL(got.url);
      return { hash: got.hash, blob: got.blob };
    } catch (_) { return null; }
  }
