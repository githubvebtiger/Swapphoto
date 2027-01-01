(function () {
  let pending = null;

  // Прогон настроек из chrome.storage в страницу (MAIN world напрямую
  // chrome.storage не видит): дублируем в localStorage и шлём postMessage.
  function relay(key, value) {
    try { localStorage.setItem('vkps-' + key, value ? '1' : '0'); } catch (_) { /* ignore */ }
    window.postMessage({ source: 'vkps-bridge', type: key, value: !!value }, '*');
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.source === 'vkps-page' && e.data.type === 'bust') {
      chrome.runtime.sendMessage({ type: 'bust', urls: e.data.urls }).catch(() => {});
    }
    // Загрузка аватара через расширение: MAIN-world fetch упирается в CORS
    // (аватар-сервер VK не отдаёт Access-Control-Allow-Origin), а запросы
    // из extension-context с host_permissions CORS-свободны.
    if (e.data.source === 'vkps-page' && e.data.type === 'avatar-upload') {
      const { requestId, url, dataUrl, mime } = e.data;
      const reply = (r) => window.postMessage({
        source: 'vkps-bridge', type: 'avatar-upload-reply', requestId, ...r
      }, '*');
      (async () => {
        try {
          const r = await chrome.runtime.sendMessage({ type: 'avatar-upload', url, dataUrl, mime });
          reply(r || { ok: false, text: 'no reply' });
        } catch (err) {
          reply({ ok: false, text: 'bridge: ' + String(err) });
        }
      })();
    }
    if (e.data.source === 'vkps-page' && e.data.type === 'swapped-reply' && pending && e.data.requestId === pending.requestId) {
      const resolve = pending.resolve;
      pending = null;
      resolve(e.data.ids || []);
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'get-swapped') {
      const requestId = 'vkps-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      pending = { requestId, resolve: ids => sendResponse({ ids }) };
      window.postMessage({ source: 'vkps-bridge', type: 'get-swapped', requestId }, '*');
      setTimeout(() => {
        if (pending && pending.requestId === requestId) {
          const resolve = pending.resolve;
          pending = null;
          resolve(null);
        }
      }, 2000);
      return true;
    }
    if (msg && msg.type === 'clear-swapped') {
      window.postMessage({ source: 'vkps-bridge', type: 'clear-swapped' }, '*');
      chrome.runtime.sendMessage({ type: 'clear-paths' }).catch(() => {});
      sendResponse({ ok: true });
    }
  });

  chrome.storage.local.get(['enabled', 'debug']).then(d => {
    relay('enabled', d.enabled !== false);
    relay('debug', d.debug === true);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if ('enabled' in changes) relay('enabled', changes.enabled.newValue !== false);
    if ('debug' in changes) relay('debug', changes.debug.newValue === true);
  });
})();