/* =====================================================================
 * sw.js — オフライン対応とアプリ化（PWA）のための裏方プログラム
 * ネットに繋がっているときは最新版を読み込み、繋がらないときは
 * 保存しておいたファイルからゲームを起動できるようにします。
 * ===================================================================== */

const CACHE_NAME = 'my-game-arcade-v51';

// アプリ起動時にあらかじめ保存しておくファイルの一覧
const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './block-breaker/index.html',
  './beat-gravity/index.html',
  './beat-gravity/main.js',
  './beat-gravity/audio.js',
  './beat-gravity/score.js',
  './tactics-of-ogre/index.html',
  './tactics-of-ogre/manifest.webmanifest',
  './tactics-of-ogre/style.css',
  './tactics-of-ogre/data.js',
  './tactics-of-ogre/symphonic-engine.js',
  './tactics-of-ogre/audio.js',
  './tactics-of-ogre/engine.js',
  './tactics-of-ogre/renderer.js',
  './tactics-of-ogre/main.js',
  './tactics-of-ogre/assets/bg-grassland.jpg',
  './tactics-of-ogre/assets/bg-mountain.jpg',
  './tactics-of-ogre/assets/bg-seaside.jpg',
  './tactics-of-ogre/assets/bg-town.jpg',
  './tactics-of-ogre/assets/bg-castle.jpg',
  './tactics-of-ogre/assets/char-paladin.png',
  './tactics-of-ogre/assets/char-knight.png',
  './tactics-of-ogre/assets/char-blader.png',
  './tactics-of-ogre/assets/char-priest.png',
  './tactics-of-ogre/assets/char-archer.png',
  './tactics-of-ogre/assets/char-wizard.png',
  './tactics-of-ogre/assets/mon-01.png',
  './tactics-of-ogre/assets/mon-02.png',
  './tactics-of-ogre/assets/mon-03.png',
  './tactics-of-ogre/assets/mon-04.png',
  './tactics-of-ogre/assets/mon-05.png',
  './tactics-of-ogre/assets/mon-06.png',
  './tactics-of-ogre/assets/mon-07.png',
  './tactics-of-ogre/assets/mon-08.png',
  './tactics-of-ogre/assets/mon-09.png',
  './tactics-of-ogre/assets/mon-10.png',
  './tactics-of-ogre/assets/mon-11.png',
  './tactics-of-ogre/assets/mon-12.png',
  './tactics-of-ogre/assets/mon-13.png',
  './tactics-of-ogre/assets/mon-14.png',
  './tactics-of-ogre/assets/mon-15.png',
  './tactics-of-ogre/assets/mon-16.png',
  './tactics-of-ogre/assets/mon-17.png',
  './tactics-of-ogre/assets/mon-18.png',
  './tactics-of-ogre/assets/mon-19.png',
  './tactics-of-ogre/assets/mon-20.png'
];

// インストール時：必要なファイルをキャッシュ（一時保存）する
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES))
  );
  // 新しいバージョンがあれば待たずにすぐ有効にする
  self.skipWaiting();
});

// 有効化時：古いバージョンのキャッシュがあればお掃除する
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// 通信時：まず最新データを取得し、オフラインなら保存済みデータを返す
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // 正常に取得できたらキャッシュも最新に更新しておく
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
