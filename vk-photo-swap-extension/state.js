'use strict';
// state.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  var API_BASE = 'https://web.api.vk.ru/method/';

  var API_QS = 'v=5.291&client_id=6287487&vk_platform=web2';

  var maxSide = 2560;

  var DEBUG = false;

  var vkEnabled = true;
  try {
    DEBUG = localStorage.getItem('vkps-debug') === '1';
    vkEnabled = localStorage.getItem('vkps-vkEnabled') !== '0';
  } catch (_) { /* ignore */ }

  var LOG = (...a) => { if (DEBUG) console.log('[VK Photo Swap]', ...a); };

  // Чистое ядро (lib.js грузится перед нами в том же MAIN-мире)

  var LB = window.VKPS_LIB;
  // Свой localStorage-адаптер для lib (в браузере это просто localStorage)

  var vkStore = {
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

  var swapOwner = null; // owner_id фото, которое сейчас подменено (для hookMedia)
  // Подменённое фото — само фото профиля? Только тогда bySwap в hookMedia
  // имеет право подменять любой userapi img (аватар на новой странице).
  // Иначе подмена фото из диалога прилёпала бы к аватарке в профиле.

  var swapIsAvatar = false;

  // Пути (origin+pathname) avatar-пресетов текущего аватар-кейса: photo_50 из
  // users.get и пресеты из ответа saveOwnerPhoto. В этих URL нет ни photo-id,
  // ни /u123/ — ownerOf их не видит, поэтому сверяем по списку (регрессия
  // «заглушка аватарки не подменяется»: guard находил 0 целей на странице).
  var avatarPaths = [];
  try {
    const ap = JSON.parse(localStorage.getItem('vkps-avatarPaths') || '[]');
    if (Array.isArray(ap)) avatarPaths = ap.filter(x => typeof x === 'string');
  } catch (_) { /* ignore */ }

  function noteAvatarUrl(src) {
    const key = LB.avatarKey(src);
    if (!key || avatarPaths.indexOf(key) !== -1) return;
    avatarPaths.push(key);
    if (avatarPaths.length > 12) avatarPaths = avatarPaths.slice(-12);
    try { localStorage.setItem('vkps-avatarPaths', JSON.stringify(avatarPaths)); } catch (_) { /* ignore */ }
  }

  function vkBlocking() {
    return document.documentElement.classList.contains('vkps-hold') || Date.now() < guardUntil;
  }

  var freshBlob = null;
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

  var prevSrc = new Map();

  var revokeTimer = null;

  var guardSrc = null;

  var guardId = null;

  var guardUntil = 0;

  var guardLoop = false;

  // Держит свежий blob на месте несколько кадров: и в просмотрщике, и в
  // галерее/профиле, куда VK мог отрисовать <img> со старым src.

  var origFetch = window.fetch;

  var origOpen = XMLHttpRequest.prototype.open;

  var origSend = XMLHttpRequest.prototype.send;

  var isApi = url => LB.isApi(url);

  // ---------- запросы сайта: токен и id ----------

  var isTokenUrl = url => !!url && /login\.vk\.ru/.test(url) && /act=web_token/.test(url);

  var urlToPhoto = new Map();      // pathname картинки -> "owner_id_id"

  var TOKEN = null;

  var USER_ID = null;

  var lastPhoto = null;              // id из запросов (например, getEditor)

  var holdFor = null;

  var holdGen = 0;

  var shownFor = null;

  var pendingPick = null;

function isPhotoUrl(v) { return LB.isPhotoUrl(v); }
