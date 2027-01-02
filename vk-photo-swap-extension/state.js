'use strict';
// state.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  const API_BASE = 'https://web.api.vk.ru/method/';

  const API_QS = 'v=5.291&client_id=6287487&vk_platform=web2';

  let maxSide = 2560;

  let DEBUG = false;

  let vkEnabled = true;
  try {
    DEBUG = localStorage.getItem('vkps-debug') === '1';
    vkEnabled = localStorage.getItem('vkps-vkEnabled') !== '0';
  } catch (_) { /* ignore */ }

  const LOG = (...a) => { if (DEBUG) console.log('[VK Photo Swap]', ...a); };

  // Чистое ядро (lib.js грузится перед нами в том же MAIN-мире)

  const LB = window.VKPS_LIB;
  // Свой localStorage-адаптер для lib (в браузере это просто localStorage)

  const vkStore = {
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
      const rq = indexedDB.open('vkps', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('blobs');
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await idbOpen();
      return await new Promise((resolve, reject) => {
        const rq = db.transaction('blobs', 'readonly').objectStore('blobs').get(key);
        rq.onsuccess = () => { db.close(); resolve(rq.result || null); };
        rq.onerror = () => { db.close(); reject(rq.error); };
      });
    } catch (_) { return null; }
  }

  async function idbSet(key, blob) {
    try {
      const db = await idbOpen();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('blobs', 'readwrite');
        tx.objectStore('blobs').put(blob, key);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      });
    } catch (_) { /* ignore */ }
  }

  // Нетблокирующий тост вместо alert()

  let swapOwner = null; // owner_id фото, которое сейчас подменено (для hookMedia)
  // Подменённое фото — само фото профиля? Только тогда bySwap в hookMedia
  // имеет право подменять любой userapi img (аватар на новой странице).
  // Иначе подмена фото из диалога прилёпала бы к аватарке в профиле.

  let swapIsAvatar = false;

  function vkBlocking() {
    return document.documentElement.classList.contains('vkps-hold') || Date.now() < guardUntil;
  }

  let freshBlob = null;
  // Что было у элемента до подмены на blob. При отзыве blob'а возвращаем
  // исходный src/фон — иначе аватар/миниатюра остаются с мёртвой ссылкой
  // (битая картинка или плейсхолдер) до F5. Обычная Map (не WeakMap —
  // WeakMap не итерируется), чистится при каждом восстановлении.

  function setFreshBlob(b) {
    if (freshBlob && freshBlob !== b) {
      const old = freshBlob;
      restoreSwapped();
      // Откладываем revoke — VK/React может асинхронно вернуть blob в src
      clearTimeout(revokeTimer);
      revokeTimer = setTimeout(() => { URL.revokeObjectURL(old); revokeTimer = null; }, 3000);
    }
    freshBlob = b;
  }

  const prevSrc = new Map();

  let revokeTimer = null;

  let guardSrc = null;

  let guardId = null;

  let guardUntil = 0;

  let guardLoop = false;

  // Держит свежий blob на месте несколько кадров: и в просмотрщике, и в
  // галерее/профиле, куда VK мог отрисовать <img> со старым src.

  const origFetch = window.fetch;

  const origOpen = XMLHttpRequest.prototype.open;

  const origSend = XMLHttpRequest.prototype.send;

  const isApi = url => LB.isApi(url);

  // ---------- запросы сайта: токен и id ----------

  const isTokenUrl = url => !!url && /login\.vk\.ru/.test(url) && /act=web_token/.test(url);

  const urlToPhoto = new Map();      // pathname картинки -> "owner_id_id"

  let TOKEN = null;

  let USER_ID = null;

  let lastPhoto = null;              // id из запросов (например, getEditor)

  let holdFor = null;

  let holdGen = 0;

  let shownFor = null;

  let pendingPick = null;

function isPhotoUrl(v) { return LB.isPhotoUrl(v); }
