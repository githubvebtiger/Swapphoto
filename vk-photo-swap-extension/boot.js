'use strict';
// boot.js — Swapphoto, этап модульной разбивки.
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
    const id = detectPhotoId();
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
    const size = await originalSize(id);
    const savedOrig = await idbGet('orig:' + id);
    const opts = await askOptions(size, !!savedOrig);
    if (!opts) return;
    let file;
    if (opts.restore) {
      file = new File([savedOrig], 'original.jpg', { type: 'image/jpeg' });
    } else {
      // opts.file уже выбран в askOptions (синхронный клик по «Выбрать фото»)
      maxSide = opts.maxSide || 2560;
      file = opts.file;
      if (!file) return;
    }
    const old = await currentHash();
    try {
      // Сохраняем оригинал до первой подмены, чтобы потом можно было вернуть
      if (!opts.restore && old && old.blob && !savedOrig) idbSet('orig:' + id, old.blob);
      // scale 'none' -> грузим в родных пропорциях (только downscale под 8192):
      // именно так хранятся фото, реально загруженные через редактор VK
      const fitBox = (opts.restore || !opts.scale || opts.scale === 'none') ? null : opts.size;
      const saved = await vkSwap(id, file, fitBox, opts.scale || 'none');
      rememberSwap(id);
      holdFor = null;
      const shown = await ensureFresh(id, saved, old && old.hash);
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
        const b = document.getElementById(BTN_ID);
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
      const b = document.getElementById(BTN_ID);
      if (b) b.remove();
    }
  });

  installHoldCss();

  // Ранний hold: если фото открыто уже подменённое — прячем старое сразу,
  // до того как VK его отрисует (иначе мигалка при каждой перезагрузке).
  if (vkEnabled && wasSwapped(getPhotoIdFromUrl())) holdOn();

  if (document.body) vkMountUI();
  else document.addEventListener('DOMContentLoaded', vkMountUI);
