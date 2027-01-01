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

async function remember(urls) {
  const stamp = String(Date.now());
  const data = await chrome.storage.local.get('paths');
  const map = data.paths || {};
  for (const u of urls || []) {
    try {
      const path = new URL(u).pathname;
      if (path && path.length > 8) map[path] = stamp;
    } catch (_) { /* ignore */ }
  }
  const entries = Object.entries(map).slice(-40);
  const trimmed = Object.fromEntries(entries);
  await chrome.storage.local.set({ paths: trimmed });
  await install(trimmed);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'bust') return;
  remember(msg.urls).then(() => sendResponse({ ok: true })).catch(e => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.storage.local.get('paths').then(d => install(d.paths || {})).catch(() => {});
