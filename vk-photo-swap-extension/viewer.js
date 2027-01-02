'use strict';
// viewer.js — Swapphoto, этап модульной разбивки.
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
        const hit = LB.stampTarget({ url: url || '', id: guardId, isAvatarCase: swapIsAvatar, avatarPaths });
        return hit === 'exact' || hit === 'avatar';
      },
    };
  }

  function mainViewerImgs() {
    const root = viewerRoot();
    if (!root) return [];
    const T = viewerTargets();
    const marked = [...root.querySelectorAll('img.vkuiImageBase__img, img#pv_photo, header.MediaViewHeader ~ * img, [class*="MediaView"] img')].filter(img => {
      if (!isVisible(img)) return false;
      if (!T.is(T.url(img))) return false;
      const r = img.getBoundingClientRect();
      return r.width > 180 && r.height > 120;
    });
    return marked.slice(0, 2);
  }

  function mainViewerBgs() {
    const out = [];
    const root = viewerRoot();
    if (!root) return out;
    const T = viewerTargets();
    for (const el of root.querySelectorAll('div')) {
      const url = T.url(el);
      if (!url || !isPhotoUrl(url) || !T.is(url)) continue;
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

  function findPhotoUrl(obj, depth) { return LB.findPhotoUrl(obj, depth); }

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
    if (!freshBlob || !vkBlocking()) return;
    const root = viewerRoot();
    if (!root) return;
    const T = viewerTargets();
    for (const img of root.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (r.width < 120 || r.height < 80) continue;
      // Целевой: либо помечен перехватом как устаревший, либо его URL —
      // само подменённое фото. Прочие (миниатюры, соседние) не трогаем.
      const marked = img.dataset.vkpsStale === '1';
      const cur = T.url(img);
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
      const url = T.url(el);
      if (!url || !isPhotoUrl(url) || !T.is(url)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) continue;
      if (!prevSrc.has(el)) prevSrc.set(el, { bg: el.style.backgroundImage });
      el.dataset.vkpsSrc = freshBlob;
      el.style.setProperty('background-image', 'url("' + freshBlob + '")', 'important');
    }
  }

  function showOnViewer(src) {
    setFreshBlob(src);
    const imgs = mainViewerImgs();
    for (const img of imgs) {
      if (img.src !== src) {
        if (!prevSrc.has(img)) prevSrc.set(img, { img: img.src });
        img.removeAttribute('srcset');
        img.src = src;
      }
      img.style.removeProperty('visibility');
    }
    let backs = 0;
    // Только внутри просмотрщика и только ЦЕЛЕВЫЕ фоны (exact/avatar):
    // document-wide он красил бы любой userapi-фон, включая тайлы сетки.
    if (viewerRoot()) {
      const T = viewerTargets();
      for (const el of document.querySelectorAll('[style*="userapi"], [style*="vkuserphoto"], [style*="userphoto"]')) {
        const r = el.getBoundingClientRect();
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
