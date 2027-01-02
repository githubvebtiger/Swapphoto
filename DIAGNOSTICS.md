# Диагностика «ВК не грузит /扩展 не работает»

КогдаExtension ставится и ломает загрузку страницы VK (или наоборот — не появляется),
проверяем по четырём точкам. Всё в браузере пользователя.

## 1. Что реально установлено

`chrome://extensions` → VK Photo Swap:

- версия должна быть **0.9.17** (если 0.9.15/0.9.16 — установлен старый zip);
- горит ссылка **«Ошибки»**? Открыть и сохранить текст.

## 2. Консоль на VK

vk.ru с включённым расширением → F12 → **Console** → скриншот первых красных строк.

## 3. Console-проба

Вставить одной строкой в консоль vk.ru:

```js
console.log(JSON.stringify({
  lib: typeof VKPS_LIB,
  btn: !!document.getElementById('vkps-swap'),
  hold: document.documentElement.classList.contains('vkps-hold'),
  en: localStorage.getItem('vkps-enabled'),
  en2: localStorage.getItem('vkps-vkEnabled')
}))
```

Расшифровка:

| результат | вывод |
|---|---|
| `lib:"object", btn:true` | модули живы — ломает что-то другое (сеть/DNR/hold) |
| `lib:"undefined"` | MAIN-world скрипты не injection или упали на загрузке |
| `lib:"object", btn:false` | загрузились, но UI-монтировка упала/не пришла |
| `hold:true` на сломанной странице | страница под CSS-блокировкой `vkps-hold` |
| `en/en2` | состояние флага enabled (старый/новый ключ localStorage) |

## 4. Сеть

Вкладка **Network** → reload → фильтр по красным запросам: видно, какие именно
chunk'и/API/картинки валятся (свои или чужие).

---

## Локальные стенды (scripts/)

- **harness.mjs** — вкручивает lib.js + 7 модулей как top-level `<script>` в jsdom
  и падает на любой ошибке загрузки. Важна инъекция тегом, не `window.eval`:
  strict-eval запечатывает объявления и даёт ложные ReferenceError между модулями.
- **diff-top.mjs** — ни один top-level statement старого page.js (41196d1)
  не потерялся при разбивке.
- **full-diff.mjs** — нормализованный полный дифф старого page.js vs конкатенации
  модулей (`.old.js`/`.new.js` → `git diff --no-index`).
- **cdp-watch.mjs / cdp-probe.mjs / cdp-nav.mjs** — живой Chrome с расширением:
  запуск `chrome --remote-debugging-port=9222 --remote-allow-origins=*
  --load-extension=...\vk-photo-swap-extension`, коннект по CDP (нативный
  WebSocket в Node), reload страницы, перехват consoleAPICalled /
  exceptionThrown / Log.entryAdded + пробы `typeof VKPS_LIB`.
  Если системный DNS не резолвит vk.ru: `--host-resolver-rules` (осторожно с
  кавычками в Start-Process) или DoH в профиле (`Preferences`:
  `dns_over_https: {mode: "secure", templates: "https://cloudflare-dns.com/dns-query"}`).

## Известная ловушка DNS (2027-01)

vk.ru не резолвится системным DNS (SERVFAIL на 192.168.0.1), но резолвится
через 1.1.1.1/8.8.8.8 и DoH. Обычный профиль Chrome спасает secure DNS,
чистый профиль — нет: отсюда «ВК не открывается на этом ПК».



[VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
