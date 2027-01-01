function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function install(map) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map(r => r.id);
  const addRules = [];
  let id = 1;
  for (const [path, stamp] of Object.entries(map || {})) {
    if (!path || path.length < 8 || id > 80) continue;
    addRules.push({
      id: id++,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: {
              addOrReplaceParams: [{ key: 'vkps', value: String(stamp) }],
            },
          },
        },
      },
      condition: {
        regexFilter: '.*' + escapeRe(path) + '.*',
        resourceTypes: ['image', 'xmlhttprequest', 'media'],
      },
    });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
}

// Последовательная установка правил: два параллельных вызова больше не
// упираются в "duplicate rule id", т.к. второй ждёт первый.
let installQueue = Promise.resolve();
function queuedInstall(map) {
  installQueue = installQueue.then(() => install(map), () => install(map));
  return installQueue;
}

async function remember(urls) {
  const stamp = String(Date.now());
  const data = await chrome.storage.local.get('paths');
  const map = data.paths || {};
  for (const u of urls || []) {
    try {
      const path = new URL(u).pathname;
      // delete+set переносит обновлённый путь в конец, чтобы обрезка
      // до 40 выкидывала действительно старые записи.
      if (path && path.length > 8) { delete map[path]; map[path] = stamp; }
    } catch (_) { /* ignore */ }
  }
  const entries = Object.entries(map).slice(-40);
  const trimmed = Object.fromEntries(entries);
  await chrome.storage.local.set({ paths: trimmed });
  await queuedInstall(trimmed);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === 'bust') {
    remember(msg.urls).then(() => sendResponse({ ok: true })).catch(e => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg.type === 'avatar-upload') {
    // POST файла на getOwnerPhotoUploadServer. Из service worker запрос не
    // ограничен CORS страницей, поэтому upload-серверы userapi/vk проходят.
    (async () => {
      try {
        const b64 = msg.dataUrl.slice(msg.dataUrl.indexOf(',') + 1);
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const fd = new FormData();
        fd.append('file', new Blob([bytes], { type: msg.mime || 'image/jpeg' }), 'photo.jpg');
        const r = await fetch(msg.url, { method: 'POST', body: fd });
        sendResponse({ ok: r.ok, text: await r.text() });
      } catch (e) {
        sendResponse({ ok: false, text: 'bg: ' + String(e) });
      }
    })();
    return true;
  }
  if (msg.type === 'clear-paths') {
    chrome.storage.local.remove('paths')
      .then(() => queuedInstall({}))
      .then(() => sendResponse({ ok: true }))
      .catch(e => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get('paths').then(d => queuedInstall(d.paths || {})).catch(() => {});
});

chrome.storage.local.get('paths').then(d => queuedInstall(d.paths || {})).catch(() => {});
