'use strict';
// everywhere.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  function ownerAbs(src) {
    const o = LB.ownerOf(src);
    return o ? String(Math.abs(Number(o))) : null;
  }

  function classifyPhoto(src, id) {
    if (!src) return null;
    // Запомненный avatar-пресет (s/v1/... без id и /u123/ в URL) — цель
    // всегда: список заполняется только в аватар-кейсе.
    if (swapIsAvatar && avatarPaths.length) {
      const key = LB.avatarKey(src);
      if (key && avatarPaths.indexOf(key) !== -1) return 'avatar';
    }
    const pid = LB.getPhotoIdFromUrl(src);
    if (pid) return pid === id ? 'exact' : 'other';
    const meAbs = String(Math.abs(Number(String(id).split('_')[0])));
    return ownerAbs(src) === meAbs ? 'owner' : null;
  }

  var seLogTick = 0;

  function showEverywhere(id, src) {
    if (!src || !id) return 0;
    const targets = [];
    for (const img of document.querySelectorAll('img')) {
      const cur = img.currentSrc || img.src;
      if (!cur || cur === src || !isPhotoUrl(cur)) continue;
      const c = classifyPhoto(cur, id);
      if (c) targets.push({ el: img, kind: c });
    }
    for (const el of document.querySelectorAll('[style*="background-image"],[style*="userapi"],[style*="vkuserphoto"],[style*="vkusercdn"],[style*="userphoto"]')) {
      const bg = el.style.backgroundImage;
      if (!bg || bg === 'none') continue;
      const c = classifyPhoto(bg, id);
      if (c) targets.push({ el, kind: c });
    }
    // Считаем «неизвестных» по владельцу: если их больше одного — это сетка
    // разных твоих фото, подменяем только точные совпадения. Fallback
    // разрешён только когда подменено фото профиля (swapIsAvatar): иначе
    // аватарка — единственная «твоя» картинка на странице — получала бы
    // blob чужого (например, диалогового) фото.
    const ownerHits = targets.filter(t => t.kind === 'owner').length;
    const allowOwnerFallback = LB.ownerFallbackAllowed(ownerHits, swapIsAvatar);
    let n = 0;
    for (const t of targets) {
      if (t.kind === 'owner' && !allowOwnerFallback) continue;
      const r = t.el.getBoundingClientRect();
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
    // В guard-окне это вызывается каждый кадр — логируем только результат,
    // иначе консоль забивается сотнями строк '0/0'.
    if (n || targets.length || (seLogTick++ % 120) === 0) {
      console.log('[VKPS] showEverywhere: ' + n + '/' + targets.length + ' подменено (owner=' + ownerHits + ', allow=' + allowOwnerFallback + ')');
    }
    return n;
  }
