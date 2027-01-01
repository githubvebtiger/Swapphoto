window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || e.data.source !== 'vkps-page' || e.data.type !== 'bust') return;
  chrome.runtime.sendMessage({ type: 'bust', urls: e.data.urls }).catch(() => {});
});
