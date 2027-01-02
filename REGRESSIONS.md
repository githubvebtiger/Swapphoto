# REGRESSIONS.md — журнал регрессий Swapphoto

Правило: **каждый найденный баг — строка здесь + тест в `tests/`**, который его
держит. Новый баг без теста — не закрыт, а отложен.

| # | Версия | Симптом | Причина | Фикс | Тест |
|---|--------|---------|---------|------|------|
| 1 | 0.9.0 | Аватар ломался (ERR_FILE_NOT_FOUND) у всех после подмены | `saveOwnerPhoto` + `userPhotos.save` без проверки: saveOwnerPhoto всегда создаёт копию фото | Цветовой diff photo_50 vs новое фото: свежий — не трогаем, устаревший — fallback | — |
| 2 | 0.9.0 | Битый avatar при пустом `profile_photo_hash` | Валидация `avatarStale` на домене `.com`, а хосты `.ru` | Хост-параметризованная проверка (lib.avatarStaleValid) | lib.test.js |
| 3 | 0.9.1 | Битый avatar при `server: 500` после upload | Проверка только `error_code` | Проверять и `server` (lib.parseUploadResponse) | lib.test.js |
| 4 | 0.9.1 | «Перетягивание» другого фото в просмотрщик | Guard подменял все крупные img в документe | `guardImg` с owner-проверкой | — |
| 5 | 0.9.2 | Подмена фото-профиля ломала аватарку | `avatarStale` сравнивал цвет аватара с другим фото | `isProfilePhoto`-гейт + сравнение с тем же фото | lib.test.js |
| 6 | 0.9.3 | Пресет-заглушка у других пользователей | savePhotoEditor не всегда пересобирает пресет | Второй шаг: аватар-проверка + saveOwnerPhoto fallback | — |
| 7 | 0.9.4 | Аватар не обновлялся после правок avatarStale | `profile_photo_reupload` не валидировался | `avatarStaleValid` расширена | lib.test.js |
| 8 | 0.9.5 | Кнопка не появлялась на новых редизайнах | Жёсткая привязка к селекторам | `findPhotoBoxes` — эвристическая сетка + MutationObserver | — |
| 9 | 0.9.6 | Ложные срабатывания на аватарках в комментариях | Любой img ≥120px считался фото | owner-fallback в `guardImg` | — |
| 10 | 0.9.7 | Битый avatar после `saveOwnerPhoto` | `photo_recorder.saveOwnerPhoto` не отдавал hash | `ensureFresh` (publishUrls) после аватар-шага | — |
| 11 | 0.9.8 | Галерейная миниатюра оставалась старой / дубли | Guard не покрывал сетку «Мои фотографии» | `showEverywhere` по owner-классификации | — |
| 12 | 0.9.9 | Аватар ломался при подмене фото-профиля | Hook `img.src` прилеплял blob к аватарке до `saveOwnerPhoto` | `imgSwapBlocked` для profile-фото + guard-avatar по id | — |
| 13 | 0.9.10 | Соседнее фото в сетке показывало подменённое | `showEverywhere` ставил blob на любую картинку при `owner=0` | Owner-fallback только если единственный свой кандидат + точное совпадение id | — |
| 14 | 0.9.11 | То же при закрытом просмотрщике | Fallback «два самых больших img» = тайлы сетки | Fallback только при открытом просмотрщике | — |
| 15 | 0.9.12 | «Проскакивала замена других фото» на сетке | Основной селектор `[class*="MediaView"]` матчит тайлы сетки и без просмотрщика | `mainViewerImgs/Bgs` ищутся только внутри `viewerRoot` | — |
| 16 | 0.9.13 | (регрессия аватарки после 0.9.12 — в диагностике) | Гипотеза: `isProfilePhoto` count:10 / тихий false на ошибке API | count:50 + логи + users.get-retry, fallback при нечитаемом аватаре | — |
| 17 | 0.9.14 | Крякозябры в popup/manifest | Version-bump под Windows PowerShell 5.1: Get-Content читал UTF-8 как cp1251 | Обратное преобразование; bump'ы только через `[IO.File]`+UTF8 | verify.ps1 (версия) |
| 18 | 0.9.16 | Проскакивала замена других фото (остаток) | Guard решал «главное фото» размером/близостью, а не целью | Целевой guard: `LB.stampTarget` (exact/avatar) во всех местах штампов | lib.test.js (5 кейсов) |
| 19 | 0.9.17 | После разбивки на модули расширение глохло на VK | В Chrome у content scripts top-level `const`/`let` живут в лексическом скоупе своего скрипта и не видны соседям (в отличие от `var`/`function`) | Все top-level объявления → `var` | verify.ps1 (regex-проверка) |
| 20 | 0.9.18 | VK сама падала: `window.vkApi.setApiConfig is not a function`, «модули ВК не грузятся» | В старом page.js `function api` жила в IIFE; при разбивке её переименовали в `vkApi` — top-level функция легла на window и затёрла глобал `window.vkApi` самой ВК (VK core_spa ждала свой объект) | `vkApi` → `vkRpc` в flow.js | verify.ps1 (blocklist VK-глобалов) |
| 21 | 0.9.19 | Заглушка аватарки не ушла: после подмены фото-аватарки guard минутами писал `showEverywhere: 0/0 (owner=0)` — ноль целей | Современные avatar-пресеты живут в `s/v1/if1/<hash>.jpg?size=…` — в URL нет ни `photo<id>_<id>`, ни `/u123/`, поэтому `ownerOf`/`stampTarget` их не распознавали и свежий blob никуда не прилипал | `avatarPaths`: аватар-шаг запоминает origin+pathname пресетов (photo_50 из users.get и из ответа saveOwnerPhoto); `stampTarget`/`classifyPhoto`/hook сверяют по списку; лог showEverywhere приторможен | lib.test.js (3 кейса) |
| 22 | 0.9.20 | 0.9.19 не помогла: новый лог — `savePhotoEditor` прошёл, но `isProfilePhoto 1123182412_456239019 -> false | ids: 456239017,456239019`, «avatar case? false», шаг `saveOwnerPhoto` пропущен → заглушка осталась; avatarPaths не заполнились → guard снова `0/3` | `photos.get(album_id='profile')` в этом ответе отдаёт id **без owner-префикса** (`456239019`), а `inPhotoList` сравнивал строго с полным `1123182412_456239019` | `inPhotoList` сверяет полный id и хвост фото-id (с обеих сторон); заодно restoreSwapped больше не спамит `0/0` каждый кадр | lib.test.js (bare/full, обратный случай) |
| 23 | 0.9.21 | После 0.9.20 аватар-шаг включился, но вместо пересборки `saveOwnerPhoto` создавал **копию** фото и делал её аватаром (в альбоме появлялось новое фото) | `avatarStale` сравнивал отпечаток **всего кадра** загруженного фото со средним цвета `photo_50` — а пресет это центральный квадратный кроп: у неквадратного фото diff оставался > 40 всегда → ложный «stale» → копия. Раньше ветку маскировал баг #22 (шаг не доходил) | `colorFingerprint(jpeg, true)` — центральный кроп перед отпечатком; попыток 8 с растущей паузой (~35 c) | лог: `avatar check … diff` должен падать ниже 40 после пересборки |
| 24 | 0.9.22 | 0.9.21 не helped: лог — `avatar check fetch TypeError: 'no-vkStore' is not a valid enum value of RequestCache` на каждой попытке → break → «stale» → копия фото через `saveOwnerPhoto` | В старом page.js было `cache: 'no-store'`; при разбивке/фикс-скриптах значение помяли в `'no-vkStore'`. Fetch падал до первого сравнения цветов, «8 попыток» были фикцией (break на первой) | `cache: 'no-store'` + в verify.ps1 постоянная проверка всех `cache: '…'` по валидным RequestCache | verify.ps1 (request-cache enum check) |
| 25 | 0.9.23 | (а) Подмена **обычного** фото запускала аватар-шаг («хочет подменить аватарку»); (б) зависание на «обновляю аватар…» | (а) `saveOwnerPhoto` навсегда оставляет копию в альбоме `profile`; за несколько итераций там стопка копий, и хвост-матч `inPhotoList` ловил старый id → ложный avatar-case; (б) fetch в `avatarStale` без таймаута — медленный CDN вешал этап на минуты | (а) `LB.isCurrentProfilePhoto`: совпадение + самый свежий (наибольший численный id) элемент списка; (б) `AbortController` 5 с на попытку; 0 успешных проверок → «свежий» (без копии), а не «stale» | lib.test.js (2 кейса) |

## Процесс

- Перед коммитом: `.\verify.ps1` (синтаксис + тесты + версия).
- На GitHub: workflow `tests` гоняет то же на каждый push.
- Лог отладки пользователя: `debug-avatar.txt` / консоль `[VKPS]`.