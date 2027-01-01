
(function () {
  'use strict';

  const API_BASE = 'https://web.api.vk.ru/method/';
  const API_QS = 'v=5.291&client_id=6287487&vk_platform=web2';
  const MAX_SIDE = 2560;
  const LOG = (...a) => console.log('[VK Photo Swap]', ...a);

  let TOKEN = null;
  let USER_ID = null;
  let lastPhoto = null;              // id из запросов (например, getEditor)
  const urlToPhoto = new Map();      // pathname картинки -> "owner_id_id"
  const SWAPPED_KEY = 'vkps-swapped-v1';

  function readSwapped() {
    try { return JSON.parse(localStorage.getItem(SWAPPED_KEY) || '[]'); }
    catch (_) { return []; }
  }

  function rememberSwap(id) {
    if (!id) return;
    const list = readSwapped().filter(x => x !== id);
    list.push(id);
    try { localStorage.setItem(SWAPPED_KEY, JSON.stringify(list.slice(-40))); } catch (_) { /* ignore */ }
  }

  function wasSwapped(id) {
    return !!id && readSwapped().includes(id);
  }

  function installHoldCss() {
    if (document.getElementById('vkps-hold-style')) return;
    const style = document.createElement('style');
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
      const step = () => {
        if (!blocking()) {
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
    const s = document.getElementById('vkps-shield');
    if (s) s.remove();
    for (const img of document.querySelectorAll('img[data-vkps-stale]')) {
      img.style.removeProperty('visibility');
      img.removeAttribute('data-vkps-stale');
    }
  }

  function isPhotoUrl(v) {
    return typeof v === 'string' && /userapi|vkuserphoto|userphoto|sun\d/i.test(v);
  }

  function blocking() {
    return document.documentElement.classList.contains('vkps-hold') || Date.now() < guardUntil;
  }

  let freshBlob = null;
  let guardSrc = null;
  let guardUntil = 0;
  let guardStarted = false;

  function hookMedia() {
    if (hookMedia.done) return;
    hookMedia.done = true;
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get() { return srcDesc.get.call(this); },
      set(v) {
        if (blocking() && inViewer(this) && isPhotoUrl(String(v))) {
          this.dataset.vkpsStale = '1';
          this.style.setProperty('visibility', 'hidden', 'important');
          if (freshBlob) {
            srcDesc.set.call(this, freshBlob);
            this.style.removeProperty('visibility');
            return;
          }
        }
        srcDesc.set.call(this, v);
      },
    });
    const origSet = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (this instanceof HTMLImageElement && blocking() && inViewer(this)) {
        const n = String(name).toLowerCase();
        if (n === 'srcset' && isPhotoUrl(String(value))) return;
        if (n === 'src' && isPhotoUrl(String(value))) {
          this.style.setProperty('visibility', 'hidden', 'important');
          if (freshBlob) return origSet.call(this, 'src', freshBlob);
        }
      }
      return origSet.call(this, name, value);
    };
  }

  hookMedia();

  const origFetch = window.fetch;
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  const isApi = url => !!url && /web\.api\.vk\.(ru|com)\/method\//.test(url);

  // ---------- запросы сайта: токен и id ----------
  function sniffRequest(url, body) {
    try {
      if (!isApi(url)) return;
      let p = null;
      if (typeof body === 'string') p = new URLSearchParams(body);
      else if (body instanceof URLSearchParams || body instanceof FormData) p = body;
      if (!p) return;
      const t = p.get('access_token');
      if (t) TOKEN = String(t);
      for (const k of ['photo', 'photo_id', 'photos']) {
        const v = p.get(k);
        const m = v && String(v).match(/-?\d+_\d+/);
        if (m) lastPhoto = m[0];
      }
    } catch (_) { /* ignore */ }
  }

  // ---------- ответы сайта: карта url -> photo id ----------
  function extractPhotos(obj) {
    if (!obj || typeof obj !== 'object') return;
    // типичный объект фото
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
          urlToPhoto.set(path, photoId);
        } catch (_) { /* ignore */ }
      }
    }
    if (Array.isArray(obj)) {
      for (const item of obj) extractPhotos(item);
    } else {
      for (const v of Object.values(obj)) extractPhotos(v);
    }
  }

  function sniffResponse(json) {
    try {
      const t = json && json.data && json.data.access_token;
      if (typeof t === 'string' && t.length > 20) TOKEN = t;
      const uid = json && json.data && json.data.user_id;
      if (uid) USER_ID = Number(uid);
      extractPhotos(json);
    } catch (_) { /* ignore */ }
  }

  const isTokenUrl = url => !!url && /login\.vk\.(ru|com)/.test(url) && /act=web_token/.test(url);

  async function ensureToken() {
    if (TOKEN && USER_ID) return TOKEN;
    const urls = ['https://login.vk.ru/?act=web_token', 'https://login.vk.com/?act=web_token'];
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
  async function api(method, params) {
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
      r = await api('photos.getPhotoEditorUploadServer', {});
    } catch (e) {
      r = await api('photos.getPhotoEditorUploadServer', { photo: photoId });
    }
    const url = r.upload_url || r.url ||
      Object.values(r).find(v => typeof v === 'string' && v.startsWith('https://'));
    if (!url) throw new Error('Не нашёл upload_url в ответе: ' + JSON.stringify(r));
    return url;
  }

  // любой файл -> JPEG (сервер ждёт image/jpeg, лимит сторон 1..8192)
  async function toJpeg(file, box) {
    const bmp = await createImageBitmap(file);
    let w;
    let h;
    if (box && box.w > 1 && box.h > 1) {
      const cap = 8192;
      const k = Math.min(1, cap / box.w, cap / box.h);
      w = Math.max(1, Math.round(box.w * k));
      h = Math.max(1, Math.round(box.h * k));
    } else {
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      w = Math.max(1, Math.round(bmp.width * k));
      h = Math.max(1, Math.round(bmp.height * k));
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return await new Promise((res, rej) =>
      c.toBlob(b => (b ? res(b) : rej(new Error('toBlob вернул null'))), 'image/jpeg', 0.95));
  }

  function collectUrls(obj, out, depth) {
    if (!obj || depth > 8) return;
    if (typeof obj === 'string') {
      if (/^https?:/i.test(obj) && /userapi|vkuserphoto|userphoto|sun\d/i.test(obj)) out.push(obj);
      return;
    }
    if (typeof obj !== 'object') return;
    const list = Array.isArray(obj) ? obj : Object.values(obj);
    for (const v of list) collectUrls(v, out, depth + 1);
  }

  function publishUrls(obj) {
    const urls = [];
    collectUrls(obj, urls, 0);
    if (!urls.length) return;
    window.postMessage({ source: 'vkps-page', type: 'bust', urls }, '*');
  }

  async function uploadBody(file, box) {
    const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name || '');
    if (!box && jpeg) {
      try {
        const bmp = await createImageBitmap(file);
        const ok = bmp.width > 0 && bmp.height > 0 && bmp.width <= MAX_SIDE && bmp.height <= MAX_SIDE;
        if (bmp.close) bmp.close();
        if (ok) return new File([file], 'photo.jpg', { type: 'image/jpeg' });
      } catch (_) { /* fall through */ }
    }
    const blob = await toJpeg(file, box);
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }

  async function swap(photoId, file, box) {
    setStatus('загрузка…');
    const uploadUrl = await getUploadUrl(photoId);
    const jpeg = await uploadBody(file, box);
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

    setStatus('сохранение…');
    const res = await api('photos.savePhotoEditor', { response_json: text, photo: photoId });
    LOG('savePhotoEditor ->', res);
    publishUrls(res);
    return res;
  }

  // ---------- определение текущего фото ----------
  function getPhotoIdFromUrl() {
    const z = location.href.match(/[?&]z=photo(-?\d+_\d+)/);
    if (z) return z[1];
    const path = location.pathname.match(/\/photo(-?\d+_\d+)/);
    if (path) return path[1];
    return null;
  }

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
  function isOwn(photoId) {
    const me = myId();
    if (!photoId || !me) return false;
    return Number(String(photoId).split('_')[0]) === me;
  }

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
  const BTN_ID = 'vkps-swap';

  function setStatus(s) {
    const b = document.getElementById(BTN_ID);
    if (!b) return;
    const label = s ? `Подменить: ${s}` : 'Подменить';
    const leaves = [...b.querySelectorAll('span')].filter(el => !el.children.length);
    if (!leaves.length) {
      b.textContent = label;
      return;
    }
    for (const el of leaves) {
      if (!el.textContent || el.textContent.includes('Подменить')) el.textContent = label;
    }
    const titled = b.querySelector('[title]');
    if (titled) titled.setAttribute('title', label);
  }

  function rgbOf(c) {
    const m = String(c || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    if (m[4] !== undefined && Number(m[4]) === 0) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }

  function luminance(rgb) {
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  }

  function paintButton(el, bar, sample) {
    let color = '#fff';
    const source = sample && (sample.querySelector('span, div') || sample);
    const sampleRgb = source && rgbOf(getComputedStyle(source).color);
    let bg = null;
    let node = bar;
    for (let i = 0; i < 6 && node; i++) {
      bg = rgbOf(getComputedStyle(node).backgroundColor);
      if (bg) break;
      node = node.parentElement;
    }
    const darkBg = !bg || luminance(bg) < 0.45;
    if (sampleRgb && (!darkBg || luminance(sampleRgb) > 0.45)) color = `rgb(${sampleRgb.join(',')})`;
    else if (!darkBg) color = '#2c2d2e';
    el.style.setProperty('color', color, 'important');
    if (source) {
      const cs = getComputedStyle(source);
      el.style.font = cs.font;
      el.style.fontSize = cs.fontSize;
      el.style.lineHeight = cs.lineHeight;
    }
  }
  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isMobileBar(bar) {
    return bar.getAttribute('data-testid') === 'photo_viewer_mobile_header' || bar.classList.contains('MediaViewHeader');
  }

  function findActionBar() {
    const media = document.querySelector('header.MediaViewHeader');
    if (isVisible(media)) return media;

    const mobile = document.querySelector('[data-testid="photo_viewer_mobile_header"]');
    if (isVisible(mobile)) return mobile;

    const vkui = findVkuiBar();
    if (vkui) return vkui;

    const old = document.querySelector(
      '.pv_bottom_actions, #pv_bottom_actions, .pv_actions, [class*="pv_bottom_actions"]'
    );
    if (isVisible(old)) return old;

    const labels = ['Поделиться', 'Удалить', 'Ещё'];
    const hits = [];
    for (const el of document.querySelectorAll('a, button, span, div')) {
      if (el.childElementCount > 3) continue;
      const text = el.textContent.replace(/\s+/g, '');
      const hit = labels.find(l => text === l || text === l + l);
      if (hit && isVisible(el)) hits.push(el);
    }
    const share = hits.find(el => el.textContent.includes('Поделиться'));
    if (!share) return null;
    let node = share;
    for (let i = 0; i < 10 && node.parentElement; i++) {
      node = node.parentElement;
      const text = node.textContent;
      if (labels.every(l => text.includes(l)) && node.getBoundingClientRect().height < 160) return node;
    }
    return null;
  }

  function findVkuiBar() {
    const need = ['Поделиться', 'Удалить', 'Ещё'];
    let best = null;
    let bestArea = Infinity;
    for (const share of document.querySelectorAll('[title="Поделиться"]')) {
      if (!isVisible(share)) continue;
      let node = share.parentElement;
      for (let i = 0; i < 10 && node && node !== document.body; i++, node = node.parentElement) {
        const titles = new Set([...node.querySelectorAll('[title]')].map(el => el.getAttribute('title')));
        if (!need.every(l => titles.has(l))) continue;
        const r = node.getBoundingClientRect();
        if (r.width < 40 || r.height < 8) continue;
        const area = r.width * r.height;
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
    const titles = [...bar.querySelectorAll('[title="Удалить"]')].filter(isVisible);
    const titleEl = titles.find(el => {
      const btn = el.closest('button');
      return btn && !btn.querySelector('svg');
    }) || titles[0];
    if (!titleEl) return false;
    const del = titleEl.closest('button');
    if (!del || !bar.contains(del)) return false;
    let wrap = del;
    while (wrap.parentElement && wrap.parentElement !== bar) wrap = wrap.parentElement;
    const clone = wrap.cloneNode(true);
    const btn = clone.querySelector('button') || clone;
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.removeAttribute('aria-expanded');
    clone.querySelectorAll('svg, .vkuiButton__after').forEach(el => el.remove());
    const content = btn.querySelector('.vkuiButton__content') || btn;
    content.textContent = 'Подменить';
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      run();
    }, true);
    bar.appendChild(clone);
    return true;
  }

  function attachButton(bar) {
    if (attachVkui(bar)) return;
    const sample = [...bar.querySelectorAll('a, button, span, div')].find(el =>
      ['Поделиться', 'Удалить', 'Ещё'].includes(el.textContent.replace(/\s+/g, ' ').trim())
    ) || bar.querySelector('a, button');
    const a = document.createElement('a');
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
      run();
    });
    const more = bar.querySelector('[data-testid="photo_viewer_more"], .MediaViewHeader__more');
    if (more) bar.insertBefore(a, more);
    else bar.appendChild(a);
  }

  let askedId = false;
  function syncButton() {
    const bar = findActionBar();
    const existing = document.getElementById(BTN_ID);
    const openId = getPhotoIdFromUrl();
    if (!myId() && openId && bar && !askedId) {
      askedId = true;
      ensureToken().then(syncButton);
    }
    if (!bar || !isOwn(openId)) {
      if (existing) existing.remove();
      return;
    }
    if (existing && bar.contains(existing)) return;
    if (existing) existing.remove();
    attachButton(bar);
    armFresh();
  }

  function mountUI() {
    const tick = () => {
      syncButton();
      armFresh();
      suppressStale();
    };
    tick();
    let scheduled = false;
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        tick();
      });
    }).observe(document.documentElement, { childList: true, subtree: true });

    for (const name of ['pushState', 'replaceState']) {
      const orig = history[name];
      history[name] = function () {
        const r = orig.apply(this, arguments);
        tick();
        return r;
      };
    }
    window.addEventListener('popstate', tick);
    window.addEventListener('hashchange', tick);

    document.addEventListener('keydown', e => {
      if (e.altKey && e.shiftKey && e.code === 'KeyP') {
        e.preventDefault();
        run();
      }
    });
  }

  function pickFile() {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.onchange = () => resolve(inp.files[0] || null);
      inp.click();
    });
  }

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

  function mainViewerImgs() {
    const marked = [...document.querySelectorAll('img.vkuiImageBase__img, img#pv_photo, header.MediaViewHeader ~ * img, [class*="MediaView"] img')].filter(img => {
      if (!isVisible(img)) return false;
      const r = img.getBoundingClientRect();
      return r.width > 180 && r.height > 120;
    });
    if (marked.length) return marked.slice(0, 2);
    return [...document.querySelectorAll('img')].filter(img => {
      const r = img.getBoundingClientRect();
      return r.width > 180 && r.height > 180 && r.bottom > 0 && r.right > 0 && r.top < innerHeight;
    }).sort((a, b) => {
      const A = a.getBoundingClientRect();
      const B = b.getBoundingClientRect();
      return (B.width * B.height) - (A.width * A.height);
    }).slice(0, 2);
  }

  function mainViewerBgs() {
    const out = [];
    for (const el of document.querySelectorAll('div')) {
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 180 && r.height > 180 && r.top < innerHeight && r.bottom > 0) out.push(el);
    }
    out.sort((a, b) => {
      const A = a.getBoundingClientRect();
      const B = b.getBoundingClientRect();
      return (B.width * B.height) - (A.width * A.height);
    });
    return out.slice(0, 2);
  }

  function findPhotoUrl(obj, depth) {
    if (!obj || typeof obj !== 'object' || depth > 6) return null;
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

  async function loadPhoto(url) {
    const r = await origFetch(url, { cache: 'reload', credentials: 'omit' });
    if (!r.ok) throw new Error(String(r.status));
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) throw new Error('empty');
    let hash = String(buf.byteLength);
    try {
      const d = await crypto.subtle.digest('SHA-256', buf);
      hash = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (_) { /* ignore */ }
    return { hash, url: URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })) };
  }

  async function photoRemoteUrl(photoId, saveRes) {
    let url = findPhotoUrl(saveRes, 0);
    if (url) return url;
    const r = await api('photos.getById', { photos: photoId, photo_sizes: 1 });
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
        const got = await loadPhoto(remote);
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

  function inViewer(el) {
    const root = viewerRoot();
    return !!(root && el && root.contains(el));
  }

  function viewerRoot() {
    const h = document.querySelector('header.MediaViewHeader, [data-testid="photo_viewer_mobile_header"], #pv_box, .pv_box');
    if (!h) return null;
    let n = h.parentElement;
    for (let i = 0; i < 5 && n && n !== document.body; i++) {
      const r = n.getBoundingClientRect();
      if (r.width > 220 && r.height > 220) return n;
      n = n.parentElement;
    }
    return h.parentElement;
  }

  function shieldAt(rect) {
    if (!rect || rect.width < 40 || rect.height < 40) return;
    let s = document.getElementById('vkps-shield');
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
    if (!freshBlob || !blocking()) return;
    const root = viewerRoot();
    if (!root) return;
    for (const img of root.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (r.width < 120 || r.height < 80) continue;
      if (img.src !== freshBlob) {
        img.removeAttribute('srcset');
        img.src = freshBlob;
      }
      img.style.removeProperty('visibility');
    }
    for (const el of root.querySelectorAll('div')) {
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none' || !isPhotoUrl(bg)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) continue;
      el.style.setProperty('background-image', 'url("' + freshBlob + '")', 'important');
    }
  }

  function showOnViewer(src) {
    freshBlob = src;
    const imgs = mainViewerImgs();
    for (const img of imgs) {
      img.removeAttribute('srcset');
      if (img.src !== src) img.src = src;
      img.style.removeProperty('visibility');
    }
    let backs = 0;
    for (const el of document.querySelectorAll('[style*="userapi"], [style*="vkuserphoto"], [style*="userphoto"]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) continue;
      if (el.dataset.vkpsSrc === src) continue;
      el.dataset.vkpsSrc = src;
      el.style.backgroundImage = `url("${src}")`;
      el.style.backgroundSize = el.style.backgroundSize || 'cover';
      el.style.backgroundPosition = el.style.backgroundPosition || 'center';
      backs++;
    }
    const bgs = imgs.length ? [] : mainViewerBgs();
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

  let holdFor = null;
  let holdGen = 0;
  let shownFor = null;

  async function ensureFresh(id, saveRes, avoidHash) {
    if (saveRes) shownFor = null;
    if (!wasSwapped(id)) {
      freshBlob = null;
      shownFor = null;
      holdOff();
      holdFor = null;
      return false;
    }
    if (shownFor === id && !saveRes) return true;
    if (holdFor === id && !saveRes) return true;
    const gen = ++holdGen;
    holdFor = id;
    freshBlob = null;
    const release = setTimeout(() => {
      if (gen === holdGen) holdOff();
    }, 6000);
    let src = null;
    try {
      if (!TOKEN || !USER_ID) await ensureToken();
      if (gen !== holdGen) return false;
      src = await serverPreview(id, saveRes || null, avoidHash || null);
    } catch (e) {
      LOG('fresh', e);
    }
    if (gen !== holdGen) return false;
    let ok = false;
    if (src) {
      freshBlob = src;
      ok = showOnViewer(src);
      suppressStale();
      for (let i = 0; i < 4; i++) {
        await new Promise(r => setTimeout(r, 200));
        if (gen !== holdGen) return false;
        ok = showOnViewer(src) || ok;
      }
    }
    clearTimeout(release);
    if (src) {
      guardSrc = src;
      guardUntil = Date.now() + 6000;
      if (!guardStarted) {
        guardStarted = true;
        const step = () => {
          if (guardSrc && Date.now() < guardUntil) {
            showOnViewer(guardSrc);
            suppressStale();
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
    if (gen === holdGen) {
      shownFor = id;
      holdOff();
    }
    return ok;
  }

  function armFresh() {
    const id = getPhotoIdFromUrl();
    if (wasSwapped(id)) {
      if (shownFor === id) return;
      ensureFresh(id);
    } else if (holdFor || shownFor) {
      holdFor = null;
      shownFor = null;
      holdGen++;
      freshBlob = null;
      guardSrc = null;
      guardUntil = 0;
      holdOff();
    }
  }

  function oldPhotoSize() {
    const img = mainViewerImgs()[0];
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    return { w: img.naturalWidth, h: img.naturalHeight };
  }

  function askOptions(size) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.id = 'vkps-dialog';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
      const box = document.createElement('div');
      box.style.cssText = 'background:#fff;color:#000;border-radius:12px;padding:20px;width:440px;max-width:92vw;font:14px/1.4 -apple-system,Segoe UI,sans-serif;';
      const sizeText = size ? (size.w + '×' + size.h) : 'не удалось прочитать';
      box.innerHTML = ''
        + '<div style="font-size:18px;font-weight:700;text-align:center;margin-bottom:14px;">Подменить фотографию</div>'
        + '<label style="display:flex;gap:12px;align-items:flex-start;background:#f0f2f5;border-radius:10px;padding:12px;cursor:pointer;">'
        + '<span style="flex:1"><b>Подогнать новое фото под размер старого</b><br><span style="color:#626d7a">Если пропорции сильно отличаются, картинка растянется.</span></span>'
        + '<input id="vkps-fit" type="checkbox" checked style="width:18px;height:18px;margin-top:2px;flex:0 0 auto;">'
        + '</label>'
        + '<div style="text-align:center;margin:14px 0;">Исходный размер: ' + sizeText + '</div>'
        + '<div style="display:flex;gap:8px;justify-content:center;">'
        + '<button type="button" id="vkps-cancel" style="padding:8px 16px;border:0;border-radius:8px;background:#e7e8ec;color:#000;cursor:pointer;">Отмена</button>'
        + '<button type="button" id="vkps-go" style="padding:8px 16px;border:0;border-radius:8px;background:#447bba;color:#fff;cursor:pointer;">Обзор</button>'
        + '</div>';
      wrap.appendChild(box);
      document.documentElement.appendChild(wrap);
      const close = (v) => { wrap.remove(); resolve(v); };
      wrap.addEventListener('click', e => { if (e.target === wrap) close(null); });
      box.querySelector('#vkps-cancel').onclick = () => close(null);
      box.querySelector('#vkps-go').onclick = () => close({
        fit: box.querySelector('#vkps-fit').checked,
        size,
      });
    });
  }

  async function originalSize(photoId) {
    try {
      const r = await api('photos.getById', { photos: photoId, photo_sizes: 1 });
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
      const got = await loadPhoto(url);
      URL.revokeObjectURL(got.url);
      return got.hash;
    } catch (_) { return null; }
  }

  async function run() {
    if (!await ensureToken()) {
      setStatus('');
      alert('Не удалось получить токен. Обнови страницу VK (нужно быть залогиненным) и попробуй снова.');
      return;
    }
    const id = detectPhotoId();
    if (!id) {
      alert('Не удалось автоматически определить ID фото.\nОткройте фото (просмотрщик или редактор) и попробуйте снова.');
      return;
    }
    if (!isOwn(id)) {
      LOG('чужое фото, пропуск', id, 'мой id', myId());
      setStatus('');
      return;
    }
    LOG('detected photo id:', id);
    const size = await originalSize(id);
    const opts = await askOptions(size);
    if (!opts) return;
    const file = await pickFile();
    if (!file) return;
    const oldHash = await currentHash();
    try {
      const saved = await swap(id, file, opts.fit ? opts.size : null);
      rememberSwap(id);
      holdFor = null;
      const shown = await ensureFresh(id, saved, oldHash);
      if (!shown) {
        setStatus('');
        alert('На сервере сохранено, но ВК ещё отдал старое превью. Обнови страницу.');
        return;
      }
      setStatus('готово');
    } catch (e) {
      console.error('[VK Photo Swap]', e);
      alert('Ошибка: ' + e.message);
    } finally {
      setTimeout(() => setStatus(''), 3000);
    }
  }

  installHoldCss();

  if (document.body) mountUI();
  else document.addEventListener('DOMContentLoaded', mountUI);
})();
