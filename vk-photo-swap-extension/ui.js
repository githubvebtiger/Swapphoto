'use strict';
// ui.js — Swapphoto, этап модульной разбивки.
// Загружается в MAIN world до остальных модулей расширения.

  function vkToast(msg, ms) {
    const old = document.getElementById('vkps-vkToast');
    if (old) old.remove();
    const t = document.createElement('div');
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
    const s = document.getElementById('vkps-shield');
    if (s) s.remove();
    for (const img of document.querySelectorAll('img[data-vkps-stale]')) {
      img.style.removeProperty('visibility');
      img.removeAttribute('data-vkps-stale');
    }
  }

  const BTN_ID = 'vkps-swap';

  function setStatus(s) {
    const b = document.getElementById(BTN_ID);
    if (!b) return;
    const label = s ? `Подменить — ${s}` : 'Подменить';
    // Длинные статусы («Подменить — загружаю фото…») не должны переноситься
    // на два ряда в узкой кнопке VK и дёргать её ширину.
    b.style.setProperty('white-space', 'nowrap', 'important');
    const leaves = [...b.querySelectorAll('span')].filter(el => !el.children.length);
    if (!leaves.length) {
      b.textContent = label;
      return;
    }
    for (const el of leaves) {
      el.style.setProperty('white-space', 'nowrap', 'important');
      if (!el.textContent || el.textContent.includes('Подменить')) el.textContent = label;
    }
    const titled = b.querySelector('[title]');
    if (titled) titled.setAttribute('title', label);
  }

  function rgbOf(c) { return LB.rgbOf(c); }

  function luminance(rgb) { return LB.luminance(rgb); }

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

  // Поиск панели без единой подписи и знакомого класса: берём само фото,
  // поднимаемся до контейнера просмотрщика и ищем в нём низкую полосу
  // с 2+ видимыми кнопками. Работает при любом редизайне VK.

  function findActionBarStructural() {
    const img = mainViewerImgs()[0];
    if (!img) return null;
    let viewer = img.parentElement;
    for (let i = 0; i < 15 && viewer && viewer !== document.body; i++) {
      const r = viewer.getBoundingClientRect();
      if (r.width >= innerWidth * 0.6 && r.height >= innerHeight * 0.6) break;
      viewer = viewer.parentElement;
    }
    if (!viewer || viewer === document.body) return null;
    const candidates = [];
    for (const el of viewer.querySelectorAll('div, header, footer, nav')) {
      if (el.contains(img)) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || r.height > 160 || r.width < 120) continue;
      const btns = [...el.querySelectorAll('button, a, [role="button"]')].filter(isVisible);
      if (btns.length < 2) continue;
      candidates.push({ el, btns: btns.length, area: r.width * r.height });
    }
    if (!candidates.length) return null;
    // Самая внутренняя (меньшая по площади) полоса с минимальным числом кнопок
    candidates.sort((a, b) => a.btns - b.btns || a.area - b.area);
    return candidates[0].el;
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

    const structural = findActionBarStructural();
    if (structural) return structural;

    // Русские и английские подписи кнопок панели действий
    const labels = ['Поделиться', 'Share', 'Удалить', 'Delete', 'Ещё', 'More'];
    const hits = [];
    for (const el of document.querySelectorAll('a, button, span, div')) {
      if (el.childElementCount > 3) continue;
      const text = el.textContent.replace(/\s+/g, '');
      const hit = labels.find(l => text === l || text === l + l);
      if (hit && isVisible(el)) hits.push(el);
    }
    const share = hits.find(el => /Поделиться|Share/i.test(el.textContent));
    if (!share) return null;
    let node = share;
    for (let i = 0; i < 10 && node.parentElement; i++) {
      node = node.parentElement;
      const text = node.textContent;
      const hasDel = text.includes('Удалить') || text.includes('Delete');
      const hasMore = text.includes('Ещё') || text.includes('ещё') || text.includes('More');
      if (hasDel && hasMore && node.getBoundingClientRect().height < 160) return node;
    }
    return null;
  }

  function findVkuiBar() {
    let best = null;
    let bestArea = Infinity;
    for (const share of document.querySelectorAll('[title="Поделиться"], [title="Share"]')) {
      if (!isVisible(share)) continue;
      let node = share.parentElement;
      for (let i = 0; i < 10 && node && node !== document.body; i++, node = node.parentElement) {
        const titles = [...node.querySelectorAll('[title]')].map(el => el.getAttribute('title') || '');
        const hasDel = titles.some(t => /Удалить|Delete/i.test(t));
        const hasMore = titles.some(t => /Ещё|ещё|More/i.test(t));
        if (!hasDel || !hasMore) continue;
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
    const titles = [...bar.querySelectorAll('[title="Удалить"], [title="Delete"]')].filter(isVisible);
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
    const sample = [...bar.querySelectorAll('a, button, span, div')].find(el => {
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      return t.length < 20 && /Поделиться|Share|Удалить|Delete|Ещё|More/i.test(t);
    }) || bar.querySelector('a, button');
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
      vkRun();
    });
    const more = bar.querySelector('[data-testid="photo_viewer_more"], .MediaViewHeader__more');
    if (more) bar.insertBefore(a, more);
    else bar.appendChild(a);
  }

  // Последний рубеж: если панель действий не найдена вовсе,
  // кнопка живёт отдельной пилюлей в углу экрана.

  function attachFloating() {
    const a = document.createElement('a');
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
    });
    document.documentElement.appendChild(a);
  }

  let askedId = false;

  function syncButton() {
    const bar = findActionBar();
    const existing = document.getElementById(BTN_ID);
    const openId = getPhotoIdFromUrl();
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
        vkRun();
      }
    });
  }


  // Клик по «Выбрать фото» открывает системный диалог СРАЗУ (синхронно),
  // а не после возврата из askOptions — иначе теряется user-activation
  // и Chrome не даёт открыть выбор файла.

  function pickFileSync() {
    if (pendingPick) pendingPick.remove();
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    document.documentElement.appendChild(inp);
    pendingPick = inp;
    return new Promise(resolve => {
      const done = f => { pendingPick = null; inp.remove(); resolve(f || null); };
      inp.onchange = () => done(inp.files[0]);
      inp.oncancel = () => done(null);
      inp.click();
    });
  }

  function oldPhotoSize() {
    const img = mainViewerImgs()[0];
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    return { w: img.naturalWidth, h: img.naturalHeight };
  }

  function askOptions(size, hasOrig) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.id = 'vkps-dialog';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
      const box = document.createElement('div');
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
      let settled = false;
      const close = (v) => { if (settled) return; settled = true; wrap.remove(); resolve(v); };
      wrap.addEventListener('click', e => { if (e.target === wrap) close(null); });
      box.querySelector('#vkps-cancel').onclick = () => close(null);
      const restore = box.querySelector('#vkps-restore');
      if (restore) restore.onclick = () => close({ restore: true, size });
      // Открываем выбор файла синхронно из клика, потом закрываем диалог
      box.querySelector('#vkps-go').onclick = () => {
        const scale = box.querySelector('#vkps-scale').value || 'none';
        const maxSide = Number(box.querySelector('#vkps-maxside').value) || 2560;
        settled = true;
        wrap.remove();
        pickFileSync().then(file => resolve(file ? { file, scale, size, maxSide } : null));
      };
      // Две сворачиваемые настройки: ссылка показывает текущее значение
      const frameNames = { none: 'как есть', fill: 'растянуть', blur: 'размытый фон', fit: 'белые поля' };
      const qNames = { 2560: 'обычное', 3840: 'хорошее', 8192: 'максимальное' };
      const collapsible = (linkId, boxId, title, names, selId) => {
        const link = box.querySelector(linkId);
        const panel = box.querySelector(boxId);
        const sel = box.querySelector('#' + selId);   // '#' обязателен: иначе ищем по тегу
        const label = () => {
          const raw = sel.value;
          const v = selId === 'vkps-maxside' ? Number(raw) : raw;
          return names[v] || Object.values(names)[0];
        };
        const refresh = () => {
          const open = panel.style.display !== 'none';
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
    });
  }
