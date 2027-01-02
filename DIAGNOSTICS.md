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



[VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] upload file {"sha":"53ec39213b3d1d27a9867b4074d049c21d32bfa0fbf309c021b28cec","secret":"-8166588242608319044","meta":{"height":"1036","kid":"95e1431f553e09d5f6b95b4ac9ea2a29","thumbhash":"HQgKDQJ2h3x39lkmh4h4ls2Q
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] savePhotoEditor -> [{…}]
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/3 подменено (owner=0, allow=true)
31375.4adba19e.js:125 [VK Photo Swap] isProfilePhoto 1123182412_456239019 -> false | ids: 456239017,456239019
31375.4adba19e.js:125 [VK Photo Swap] avatar case? false
31375.4adba19e.js:125 [VK Photo Swap] avatar step пропущен: фото не из профиля
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
7331375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
1331375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
1231375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
1231375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
631375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
631375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] restoreSwapped: 0/0
11331375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
11931375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
12031375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
11831375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
12031375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=false)





[VK Photo Swap] detected photo id: 1123182412_456239028
31375.4adba19e.js:125 [VK Photo Swap] upload file {"sha":"e04da2b2b8c3397a61238e5b79f650664d60cc381d3ccd2309e8d4fd","secret":"-4153590393171851105","meta":{"height":"1036","kid":"9daa5384eeca39d57054aa571aea8846","thumbhash":"IAgKDQC1eb9SiFa2mnx3V6J/
31375.4adba19e.js:125 [VK Photo Swap] savePhotoEditor -> [{…}]
31375.4adba19e.js:125 [VK Photo Swap] isProfilePhoto 1123182412_456239028 -> true | ids: 456239017,456239026,456239028
31375.4adba19e.js:125 [VK Photo Swap] avatar case? true
31375.4adba19e.js:125 [VK Photo Swap] avatar check fetch TypeError: Failed to execute 'fetch' on 'Window': Failed to read the 'cache' property from 'RequestInit': The provided value 'no-vkStore' is not a valid enum value of type RequestCache.
    at avatarStale (flow.js:243:25)
    at async vkSwap (flow.js:312:21)
    at async vkRun (boot.js:46:21)
31375.4adba19e.js:125 [VK Photo Swap] avatar check: 8 попыток, diff остался большим -> stale
31375.4adba19e.js:125 [VK Photo Swap] avatar stale? true
31375.4adba19e.js:125 [VK Photo Swap] getOwnerPhotoUploadServer -> {"upload_url":"https://pu.vk.ru/c906028/ss2304/upload.php?_query=eyJhY3QiOiJvd25lcl9waG90byIsInNhdmUiOjEsImFwaV93cmFwIjp7InNlcnZlciI6OTk5LCJwaG90byI6IntyZXN1bHR9IiwibWlkIjoxMTIzMTgyNDEyLCJoYXNoIjoiNzQ0OGY5M2Y0MDVkZmQ1YzQ0NGY1ZDRhYWJiODQ5NDIiLCJtZXNzYWdlX2NvZGUiOjIsInByb2ZpbGVfYWlkIjotNn0sIm9pZCI6MTE
31375.4adba19e.js:125 [VK Photo Swap] avatar upload -> {"server":999,"photo":"eyJvaWQiOjExMjMxODI0MTIsInBob3RvIjp7Im1hcmtlcnNfcmVzdGFydGVkIjp0cnVlLCJwaG90byI6IjA2MjRkMDZhM2E6eiIsInNpemVzIjpbXSwibGF0aXR1ZGUiOjAsImxvbmdpdHVkZSI6MCwia2lkIjoiOWRhYTUzODRlZWNhMzFkNTcwNTRhYTU3M2FlYTg4NDYiLCJzaXplczIiOltbInMiLCI1ZDNkZTFkMzQ1ZWVmZjQwMmRiYjhlNDY5NDQ4ZGFlNDAwMWM3N
31375.4adba19e.js:125 [VK Photo Swap] saveOwnerPhoto -> {"photo_hash":"4f43bc261889ddc41d9187133d8c6f21","photo_src":"https://sun9-50.vkuserphoto.ru/245v-8upg2HZXPH5ghqwDB0QwCdqsXA5agi71w/FZLgHUbcNOk.jpg","photo_src_big":"https://sun9-85.vkuserphoto.ru/ctuPhoTbRsKDZJHCcJy25lLhi3mEDFjj0cKv9A/Zod-ZPvzgaE.jpg","photo_src_small":"https://sun9-67.vkuserphoto.
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=true)
331375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
11531375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=true)
11931375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=true)
12031375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
31375.4adba19e.js:125 [VKPS] showEverywhere: 0/0 подменено (owner=0, allow=true)
8231375.4adba19e.js:125 [VK Photo Swap] refreshed 0 0
