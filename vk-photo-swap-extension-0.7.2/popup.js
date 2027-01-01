'use strict';

const $ = s => document.querySelector(s);
const isVk = url => !!url && /^https:\/\/(m\.)?vk\.(com|ru)\//.test(url);

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function loadList() {
  const box = $('#list');
  const tab = await activeTab();
  if (!tab || !isVk(tab.url)) {
    box.innerHTML = '<div class="note">Открой vk.com, чтобы увидеть список подменённых фото.</div>';
    return;
  }
  const r = await chrome.tabs.sendMessage(tab.id, { type: 'get-swapped' }).catch(() => null);
  const ids = (r && r.ids) || [];
  if (!ids.length) {
    box.innerHTML = '<div class="note">На этой вкладке пока ничего не подменено.</div>';
    return;
  }
  box.innerHTML = '';
  for (const id of ids.slice().reverse()) {
    const item = document.createElement('div');
    item.className = 'item';
    const a = document.createElement('a');
    a.href = 'https://vk.com/photo' + id;
    a.textContent = id;
    a.target = '_blank';
    a.rel = 'noopener';
    item.appendChild(a);
    box.appendChild(item);
  }
}

$('#enabled').addEventListener('change', e => {
  chrome.storage.local.set({ enabled: e.target.checked });
});

$('#debug').addEventListener('change', e => {
  chrome.storage.local.set({ debug: e.target.checked });
});

$('#refresh').addEventListener('click', loadList);

$('#clear').addEventListener('click', async () => {
  const tab = await activeTab();
  if (tab && isVk(tab.url)) {
    await chrome.tabs.sendMessage(tab.id, { type: 'clear-swapped' }).catch(() => {});
  }
  loadList();
});

(async () => {
  const d = await chrome.storage.local.get(['enabled', 'debug']);
  $('#enabled').checked = d.enabled !== false;
  $('#debug').checked = d.debug === true;
  loadList();
})();