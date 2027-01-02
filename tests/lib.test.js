'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../vk-photo-swap-extension/lib.js');

// Простой localStorage-шим для тестов swapped-списка
function memStorage() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear(),
  };
}

// ---------- распознавание ссылок ----------

test('isPhotoUrl: узнаёт хосты VK', () => {
  assert.equal(L.isPhotoUrl('https://sun9-7.userapi.com/s/v1/abc.jpg'), true);
  assert.equal(L.isPhotoUrl('https://vkuserphoto.ru/-6/a.jpg'), true);
  assert.equal(L.isPhotoUrl('https://cs.myuserphoto.ru/x.jpg'), true);
});

test('isPhotoUrl: отсекает прочее и мусор', () => {
  assert.equal(L.isPhotoUrl('https://vk.ru/photo-1_2'), false);
  assert.equal(L.isPhotoUrl(''), false);
  assert.equal(L.isPhotoUrl(null), false);
  assert.equal(L.isPhotoUrl(undefined), false);
  assert.equal(L.isPhotoUrl(42), false);
  assert.equal(L.isPhotoUrl({}), false);
});

test('isApi: только web.api.vk.ru/method/', () => {
  assert.equal(L.isApi('https://web.api.vk.ru/method/photos.savePhotoEditor'), true);
  assert.equal(L.isApi('https://login.vk.ru/?act=web_token'), false);
  assert.equal(L.isApi('https://web.api.vk.ru/other/path'), false); // не method/
  assert.equal(L.isApi(''), false);
  assert.equal(L.isApi(null), false);
});

// ---------- список подменённых ----------

test('readSwapped: пустое/битое хранилище -> []', () => {
  assert.deepEqual(L.readSwapped(memStorage()), []);
  const bad = memStorage();
  bad.setItem(L.SWAPPED_KEY, 'не json');
  assert.deepEqual(L.readSwapped(bad), []);
  const obj = memStorage();
  obj.setItem(L.SWAPPED_KEY, '{"a":1}'); // json, но не массив
  assert.deepEqual(L.readSwapped(obj), []);
});

test('rememberSwap: добавляет и не дублирует', () => {
  const s = memStorage();
  L.rememberSwap(s, '1_2');
  L.rememberSwap(s, '1_3');
  L.rememberSwap(s, '1_2'); // дедуп: уходит в конец
  assert.deepEqual(L.readSwapped(s), ['1_3', '1_2']);
});

test('rememberSwap: пустой id игнорируется', () => {
  const s = memStorage();
  L.rememberSwap(s, '');
  L.rememberSwap(s, null);
  L.rememberSwap(s, undefined);
  assert.deepEqual(L.readSwapped(s), []);
});

test('rememberSwap: держит не больше SWAPPED_LIMIT', () => {
  const s = memStorage();
  for (let i = 0; i < L.SWAPPED_LIMIT + 10; i++) L.rememberSwap(s, '1_' + i);
  const list = L.readSwapped(s);
  assert.equal(list.length, L.SWAPPED_LIMIT);
  assert.equal(list[0], '1_10');          // самые старые отброшены
  assert.equal(list[list.length - 1], '1_' + (L.SWAPPED_LIMIT + 9));
});

test('wasSwapped: да/нет', () => {
  const s = memStorage();
  L.rememberSwap(s, '1_2');
  assert.equal(L.wasSwapped(s, '1_2'), true);
  assert.equal(L.wasSwapped(s, '1_3'), false);
  assert.equal(L.wasSwapped(s, ''), false);   // пустой id никогда
  assert.equal(L.wasSwapped(s, null), false);
});

// ---------- цвет ----------

test('rgbOf: разбирает rgb/rgba', () => {
  assert.deepEqual(L.rgbOf('rgb(10, 20, 30)'), [10, 20, 30]);
  assert.deepEqual(L.rgbOf('rgb(1,2,3)'), [1, 2, 3]);           // без пробелов
  assert.deepEqual(L.rgbOf('rgba(10, 20, 30, 0.5)'), [10, 20, 30]); // альфа > 0
});

test('rgbOf: прозрачный и мусор -> null', () => {
  assert.equal(L.rgbOf('rgba(10, 20, 30, 0)'), null); // alpha 0
  assert.equal(L.rgbOf('rgba(10, 20, 30, 0.0)'), null);
  assert.equal(L.rgbOf('transparent'), null);
  assert.equal(L.rgbOf(''), null);
  assert.equal(L.rgbOf(null), null);
});

test('luminance: чёрный/белый/серый', () => {
  assert.equal(L.luminance([0, 0, 0]), 0);
  assert.equal(L.luminance([255, 255, 255]), 1);
  const mid = L.luminance([128, 128, 128]);
  assert.ok(Math.abs(mid - 0.5) < 0.01); // 128/255 ≈ 0.502
});

test('luminance: вес каналов G > R > B (Rec.601)', () => {
  assert.ok(L.luminance([0, 255, 0]) > L.luminance([255, 0, 0])); // G ярче R
  assert.ok(L.luminance([255, 0, 0]) > L.luminance([0, 0, 255])); // R ярче B
});

// ---------- определение фото из URL ----------

test('getPhotoIdFromUrl: ?z=photo имеет приоритет над /photo', () => {
  // В z=... дефис — часть синтаксиса VK, группа его не съедает
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/photo111_222?z=photo123_458'), '123_458');
});

test('getPhotoIdFromUrl: /photo123_458', () => {
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/photo12345_678'), '12345_678');
});

test('getPhotoIdFromUrl: отрицательный owner (сообщество)', () => {
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/photo-123_45'), '-123_45');
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/feed?z=photo-123_45'), '-123_45');
});

test('getPhotoIdFromUrl: мусор -> null', () => {
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/feed'), null);
  assert.equal(L.getPhotoIdFromUrl('https://vk.ru/album1_2'), null); // album != photo
  assert.equal(L.getPhotoIdFromUrl(''), null);
  assert.equal(L.getPhotoIdFromUrl(null), null);
  assert.equal(L.getPhotoIdFromUrl(undefined), null);
});

// ---------- своё/чужое ----------

test('isOwn: владелец == аккаунт', () => {
  assert.equal(L.isOwn('1_2', 1), true);
  assert.equal(L.isOwn('1_2', '1'), true);   // строковый me
});

test('isOwn: чужое и сообщество', () => {
  assert.equal(L.isOwn('2_5', 1), false);   // чужой владелец
  assert.equal(L.isOwn('-1_5', 1), false);  // сообщество
});

test('isOwn: нет photoId или нет me', () => {
  assert.equal(L.isOwn(null, 1), false);
  assert.equal(L.isOwn('', 1), false);
  assert.equal(L.isOwn('1_2', null), false);
  assert.equal(L.isOwn('1_2', undefined), false);
});

// ---------- extractPhotos (url -> id) ----------

test('extractPhotos: объект фото с sizes и photo_* полями', () => {
  const map = new Map();
  L.extractPhotos({
    id: 456, owner_id: 100,
    sizes: [{ url: 'https://sun9-7.userapi.com/a.jpg', width: 100 }],
    photo_128: 'https://sun9-7.userapi.com/b.jpg',
  }, map, 0);
  assert.equal(map.get('/a.jpg'), '100_456');
  assert.equal(map.get('/b.jpg'), '100_456');
});

test('extractPhotos: вложенный массив (типа items)', () => {
  const map = new Map();
  L.extractPhotos({ items: [{ id: 1, owner_id: 5, url: 'https://sun9-7.userapi.com/deep.jpg' }] }, map, 0);
  assert.equal(map.get('/deep.jpg'), '5_1');
});

test('extractPhotos: объекты без признаков фото игнорируются', () => {
  const map = new Map();
  L.extractPhotos({ user: { name: 'x', id: 1 }, n: [1, 2, 3] }, map, 0);
  assert.equal(map.size, 0);
});

test('extractPhotos: битый url не роняет', () => {
  const map = new Map();
  L.extractPhotos({ id: 1, owner_id: 2, url: 'не-uRL' }, map, 0);
  // new URL бросит -> пропускается, без исключения
  assert.equal(map.size, 0);
});

test('extractPhotos: режет по глубине EXTRACT_DEPTH', () => {
  // Строим цепочку вложенности глубже лимита
  let obj = { id: 9, owner_id: 9, url: 'https://sun9-7.userapi.com/bottom.jpg' };
  for (let i = 0; i < L.EXTRACT_DEPTH + 3; i++) obj = { child: obj };
  const map = new Map();
  L.extractPhotos(obj, map, 0);
  assert.equal(map.size, 0); // самый глубокий ниже лимита — не достали
});

test('extractPhotos: держит карту <= URLMAP_LIMIT', () => {
  const map = new Map();
  // Один объект с 600 size-url
  const sizes = [];
  for (let i = 0; i < L.URLMAP_LIMIT + 100; i++) {
    sizes.push({ url: 'https://sun9-7.userapi.com/' + i + '.jpg' });
  }
  L.extractPhotos({ id: 1, owner_id: 1, sizes }, map, 0);
  assert.ok(map.size <= L.URLMAP_LIMIT, 'map.size=' + map.size);
});

// ---------- bestSizeUrl ----------

test('bestSizeUrl: выбирает самый большой', () => {
  const photo = {
    sizes: [
      { url: 'https://x/s.jpg', width: 75 },
      { url: 'https://x/m.jpg', width: 1280 },
      { url: 'https://x/sq.jpg', width: 200 },
    ],
  };
  assert.equal(L.bestSizeUrl(photo), 'https://x/m.jpg');
});

test('bestSizeUrl: учитывает orig_photo (полный размер)', () => {
  const photo = { sizes: [{ url: 'https://x/s.jpg', width: 75 }], orig_photo: { url: 'https://x/o.jpg', width: 1280 } };
  assert.equal(L.bestSizeUrl(photo), 'https://x/o.jpg');
});

test('bestSizeUrl: orig_photo без width проигрывает (width=0)', () => {
  // Фиксируем поведение: сравниваем по width, 0 < 75 -> остаётся sizes
  const photo = { sizes: [{ url: 'https://x/s.jpg', width: 75 }], orig_photo: { url: 'https://x/o.jpg' } };
  assert.equal(L.bestSizeUrl(photo), 'https://x/s.jpg');
});

test('bestSizeUrl: поле src вместо url', () => {
  assert.equal(L.bestSizeUrl({ sizes: [{ src: 'https://x/src.jpg', width: 10 }] }), 'https://x/src.jpg');
});

test('bestSizeUrl: мусор -> null/undefined', () => {
  assert.equal(L.bestSizeUrl(null), null);
  assert.equal(L.bestSizeUrl({}), null);
  assert.equal(L.bestSizeUrl({ sizes: [] }), null);
  assert.equal(L.bestSizeUrl({ sizes: [{ width: 5 }] }), null); // нет url
});

// ---------- findPhotoUrl ----------

test('findPhotoUrl: находит вложенный фото-объект', () => {
  const res = { data: { item: { sizes: [{ url: 'https://sun9-7.userapi.com/f.jpg', width: 10 }] } } };
  assert.equal(L.findPhotoUrl(res, 0), 'https://sun9-7.userapi.com/f.jpg');
});

test('findPhotoUrl: ничего -> null', () => {
  assert.equal(L.findPhotoUrl({}, 0), null);
  assert.equal(L.findPhotoUrl(null, 0), null);
  assert.equal(L.findPhotoUrl({ a: 1 }, 0), null);
});

// ---------- collectUrls ----------

test('collectUrls: собирает фото-ссылки из глубины', () => {
  const res = {
    data: {
      text: 'plain',
      a: 'https://sun9-7.userapi.com/one.jpg',
      b: 'https://vk.ru/photo',   // не фото-хост
      arr: ['https://sun9-7.userapi.com/two.jpg'],
    },
  };
  const out = [];
  L.collectUrls(res, out, 0);
  assert.deepEqual(out.sort(), ['https://sun9-7.userapi.com/one.jpg', 'https://sun9-7.userapi.com/two.jpg']);
});

test('collectUrls: режет по глубине 8', () => {
  let obj = 'https://sun9-7.userapi.com/deep.jpg';
  for (let i = 0; i < 12; i++) obj = { c: obj };
  const out = [];
  L.collectUrls(obj, out, 0);
  assert.deepEqual(out, []);
});

// ---------- sniffParams ----------

test('sniffParams: токен и id', () => {
  const p = new URLSearchParams('access_token=aaa.bbb.ccc&photo=1_2');
  assert.deepEqual(L.sniffParams(p), { token: 'aaa.bbb.ccc', photoId: '1_2' });
});

test('sniffParams: id из photo_id / photos', () => {
  assert.equal(L.sniffParams(new URLSearchParams('photo_id=-5_9')).photoId, '-5_9');
  assert.equal(L.sniffParams(new URLSearchParams('photos=1_2,1_3')).photoId, '1_2');
});

test('sniffParams: пусто', () => {
  const r = L.sniffParams(new URLSearchParams('foo=bar'));
  assert.equal(r.token, null);
  assert.equal(r.photoId, null);
  assert.deepEqual(L.sniffParams(null), { token: null, photoId: null });
});

// ---------- sniffResponse ----------

test('sniffResponse: токен и user_id', () => {
  const tok = 'x'.repeat(30);
  const r = L.sniffResponse({ data: { access_token: tok, user_id: '42' } });
  assert.equal(r.token, tok);
  assert.equal(r.userId, 42);
});

test('sniffResponse: короткий токен не берётся', () => {
  const r = L.sniffResponse({ data: { access_token: 'short', user_id: 7 } });
  assert.equal(r.token, null); // <= 20 символов
  assert.equal(r.userId, 7);
});

test('sniffResponse: мусор -> nulls', () => {
  const r = L.sniffResponse({});
  assert.equal(r.token, null);
  assert.equal(r.userId, null);
  assert.equal(L.sniffResponse(null).token, null);
});

// ---------- ownerOf: разбор owner_id из любой формы ссылки ----------

test('ownerOf: ?z=photo со знаком', () => {
  assert.equal(L.ownerOf('https://vk.ru/feat?z=photo-2_456'), '-2');
  assert.equal(L.ownerOf('https://x/?z=photo123_456'), '123');
});

test('ownerOf: путь /photo<id>', () => {
  assert.equal(L.ownerOf('https://x/photo-7_88'), '-7');
  assert.equal(L.ownerOf('https://x/photo123_456'), '123');
});

test('ownerOf: CDN-путь /u<id>/', () => {
  assert.equal(L.ownerOf('https://sun91-12.usercdn.com/u123456/a/b.jpg'), '123456');
});

test('ownerOf: CDN-путь /-6/u.../', () => {
  assert.equal(L.ownerOf('https://sun9-1.userapi.com/-6/u12345/x.jpg'), '-6');
});

test('ownerOf: мусор -> null', () => {
  assert.equal(L.ownerOf('https://vk.ru/'), null);
  assert.equal(L.ownerOf(''), null);
  assert.equal(L.ownerOf(null), null);
});
// ---------- avatar case: решения 0.9.8–0.9.10 ----------

test('inPhotoList: фото профиля находится (и не находится)', () => {
  const items = [{ id: 456 }, { id: 789 }];
  assert.equal(L.inPhotoList(items, '456'), true);
  assert.equal(L.inPhotoList(items, 456), true);          // число тоже
  assert.equal(L.inPhotoList(items, '111'), false);       // другое фото
  assert.equal(L.inPhotoList([], '456'), false);
  assert.equal(L.inPhotoList(null, '456'), false);
});

// ---------- регрессия 0.9.20: photos.get отдаёт id без owner-префикса ----------

test('inPhotoList: bare id в списке против полного id подмены', () => {
  // Лог 0.9.20: подменено '1123182412_456239019', альбом profile вернул
  // [{id:456239017},{id:456239019}] — хвост совпал, фото всё же из профиля.
  const items = [{ id: 456239017 }, { id: 456239019 }];
  assert.equal(L.inPhotoList(items, '1123182412_456239019'), true);
  // другой хвост — не аватар
  assert.equal(L.inPhotoList(items, '1123182412_999999999'), false);
  // обратное: id подмены bare, в списке полный
  assert.equal(L.inPhotoList([{ id: '1123182412_456239019' }], '456239019'), true);
});

// ---------- регрессия 0.9.23: старый аватар в альбоме ≠ текущий ----------

test('isCurrentProfilePhoto: текущий аватар (самый свежий id)', () => {
  const items = [{ id: 456239017 }, { id: 456239026 }, { id: 456239028 }];
  assert.equal(L.isCurrentProfilePhoto(items, '1123182412_456239028'), true);
});

test('isCurrentProfilePhoto: старая копия аватара — уже не аватар-шаг', () => {
  // saveOwnerPhoto оставляет копии в альбоме profile навсегда: подмена
  // старой копии не должна запускать saveOwnerPhoto снова.
  const items = [{ id: 456239017 }, { id: 456239026 }, { id: 456239028 }];
  assert.equal(L.isCurrentProfilePhoto(items, '1123182412_456239017'), false);
  assert.equal(L.isCurrentProfilePhoto(items, '1123182412_456239026'), false);
  // полное совпадение со старым — тоже false
  assert.equal(L.isCurrentProfilePhoto([{ id: '1123182412_111' }, { id: '1123182412_222' }], '1123182412_111'), false);
  // обычный фото вне списка
  assert.equal(L.isCurrentProfilePhoto(items, '1123182412_999999999'), false);
  // пустой список
  assert.equal(L.isCurrentProfilePhoto([], '1123182412_456239028'), false);
  assert.equal(L.isCurrentProfilePhoto(null, '1123182412_456239028'), false);
});

test('bySwapActive: полный набор условий включает подмену', () => {
  const base = { swapOwner: '456', isAvatarCase: true, hasBlob: true, now: 100, guardUntil: 500 };
  assert.equal(L.bySwapActive(base), true);
  assert.equal(L.bySwapActive({ ...base, swapOwner: null }), false);   // нет подмены
  assert.equal(L.bySwapActive({ ...base, isAvatarCase: false }), false); // фото из диалога
  assert.equal(L.bySwapActive({ ...base, hasBlob: false }), false);    // blob ещё не готов
  assert.equal(L.bySwapActive({ ...base, now: 500 }), false);          // окно истекло
  assert.equal(L.bySwapActive(null), false);
});

test('bySwapActive: регрессия 0.9.9 — диалоговое фото не трогает аватарку', () => {
  // Подменили фото в диалоге, пришли на профиль в guard-окне:
  // isAvatarCase=false -> bySwap выключен даже при живом guardUntil.
  const s = { swapOwner: '456', isAvatarCase: false, hasBlob: true, now: 100, guardUntil: 999999 };
  assert.equal(L.bySwapActive(s), false);
});

test('ownerFallbackAllowed: одна «своя» картинка — только с avatar-case', () => {
  assert.equal(L.ownerFallbackAllowed(0, true), true);
  assert.equal(L.ownerFallbackAllowed(1, true), true);   // аватарка в avatar-case
  assert.equal(L.ownerFallbackAllowed(1, false), false); // регрессия 0.9.10
  assert.equal(L.ownerFallbackAllowed(2, true), false);  // сетка разных фото
  assert.equal(L.ownerFallbackAllowed(5, false), false);
});

// ---------- этап 4: целевой guard (stampTarget) ----------

test('stampTarget: exact — то же фото (?z=photo и /photo)', () => {
  const s = { id: '-4_123456', isAvatarCase: false };
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-1.userapi.com/imcl/x/y.jpg?z=photo-4_123456' }), 'exact');
  assert.equal(L.stampTarget({ ...s, url: 'https://vk.com/photo-4_123456' }), 'exact');
});

test('stampTarget: соседнее фото → null (регрессии 0.9.11–0.9.12)', () => {
  const s = { id: '-4_123456', isAvatarCase: false };
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-1.userapi.com/x.jpg?z=photo-4_999' }), null);
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-1.userapi.com/u456/x.jpg' }), null); // свой CDN без id, не avatar-case
});

test('stampTarget: avatar — пресет аватара того же владельца только в avatar-case', () => {
  const on = { id: '456_123', isAvatarCase: true };
  assert.equal(L.stampTarget({ ...on, url: 'https://sun9-7.userapi.com/u456/abc.jpg' }), 'avatar');
  assert.equal(L.stampTarget({ ...on, url: 'https://sun9-7.userapi.com/photo456_9.jpg' }), 'avatar');
  const off = { id: '456_123', isAvatarCase: false };
  assert.equal(L.stampTarget({ ...off, url: 'https://sun9-7.userapi.com/u456/abc.jpg' }), null);
});

test('stampTarget: чужой аватар-владелец → null', () => {
  const s = { id: '456_123', isAvatarCase: true };
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-7.userapi.com/u789/abc.jpg' }), null);
});

test('stampTarget: мусор и пустота → null', () => {
  const s = { id: '456_123', isAvatarCase: true };
  assert.equal(L.stampTarget({ ...s, url: '' }), null);
  assert.equal(L.stampTarget(null), null);
  assert.equal(L.avatarPresetUrl('https://x/avatar_50.jpg'), true);
  assert.equal(L.avatarPresetUrl('https://x/imcl/abc.jpg'), false);
});

// ---------- регрессия 0.9.19: s/v1/ avatar-пресеты без id и /u123/ ----------

test('stampTarget: avatarPaths — s/v1/ пресет аватара распознаётся по пути', () => {
  const s = { id: '456_123', isAvatarCase: true, avatarPaths: ['https://sun9-7.userapi.com/s/v1/if1/abc.jpg'] };
  // тот же путь, другой размер (query) — всё ещё аватар
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-7.userapi.com/s/v1/if1/abc.jpg?size=50x50&quality=96' }), 'avatar');
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-7.userapi.com/s/v1/if1/abc.jpg?size=200x200' }), 'avatar');
  // другой путь — чужая картинка
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-7.userapi.com/s/v1/if1/other.jpg?size=50x50' }), null);
});

test('stampTarget: avatarPaths игнорируются вне avatar-case', () => {
  const s = { id: '456_123', isAvatarCase: false, avatarPaths: ['https://sun9-7.userapi.com/s/v1/if1/abc.jpg'] };
  assert.equal(L.stampTarget({ ...s, url: 'https://sun9-7.userapi.com/s/v1/if1/abc.jpg?size=50x50' }), null);
});

test('avatarKey: origin+pathname без query, blob rejects', () => {
  assert.equal(L.avatarKey('https://sun9-7.userapi.com/s/v1/if1/abc.jpg?size=50x50'),
    'https://sun9-7.userapi.com/s/v1/if1/abc.jpg');
  assert.equal(L.avatarKey('blob:https://vk.ru/uuid'), null);
  assert.equal(L.avatarKey(''), null);
});