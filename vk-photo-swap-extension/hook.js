'use strict';
// hook.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  function restoreSwapped() {
    let n = 0;
    const total = prevSrc.size;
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
    // В guard-окне вызывается каждый кадр с пустой картой — не спамим '0/0'.
    if (n || total || (rsLogTick++ % 120) === 0) {
      console.log('[VKPS] restoreSwapped: ' + n + '/' + total);
    }
  }

  var rsLogTick = 0;

  function startGuard(src, id, ms) {
    guardSrc = src;
    guardId = id;
    guardUntil = Date.now() + ms;
    if (guardLoop) return;
    guardLoop = true;
    const step = () => {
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
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get() { return srcDesc.get.call(this); },
      set(v) {
        const sv = String(v);
        if (!isPhotoUrl(sv)) { srcDesc.set.call(this, v); return; }
        const inView = vkBlocking() && inViewer(this);
        // Guard-окно после подмены: blob получают только ЦЕЛЕВЫЕ url — само
        // подменённое фото (exact) или пресет его аватара (avatar). Любая
        // прочая photo-картинка страницы остаётся своей (этап 4).
        const bySwap = LB.bySwapActive({
          swapOwner, isAvatarCase: swapIsAvatar, hasBlob: !!freshBlob,
          now: Date.now(), guardUntil
        });
        const hit = LB.stampTarget({ url: sv, id: guardId, isAvatarCase: swapIsAvatar, avatarPaths });
        if (inView || (bySwap && (hit === 'exact' || hit === 'avatar'))) {
          this.style.setProperty('visibility', 'hidden', 'important');
          if (freshBlob) {
            const cur = srcDesc.get.call(this);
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
    });
    const origSet = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (this instanceof HTMLImageElement && isPhotoUrl(String(value))) {
        const n = String(name).toLowerCase();
        const inView = vkBlocking() && inViewer(this);
        const bySwap = LB.bySwapActive({
          swapOwner, isAvatarCase: swapIsAvatar, hasBlob: !!freshBlob,
          now: Date.now(), guardUntil
        });
        const hit = LB.stampTarget({ url: String(value), id: guardId, isAvatarCase: swapIsAvatar, avatarPaths });
        if (inView || (bySwap && (hit === 'exact' || hit === 'avatar'))) {
          if (n === 'srcset') return;
          if (n === 'src') {
            this.style.setProperty('visibility', 'hidden', 'important');
            if (freshBlob) {
              const cur = srcDesc.get.call(this);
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
