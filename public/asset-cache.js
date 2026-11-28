/* Cache only the immutable public application shell and scripts. No questionnaire data. */
'use strict';
var INITIAL = [{"file":"assets/theme.aa196e63620a0662.js","integrity":"sha256-qhluY2IKBmIw2Fp2K7qAaInfn1QgZpFmI5r43F+WSOE=","label":"оформление"},{"file":"assets/lexicon.3c0c3fa1c163f675.js","integrity":"sha256-PAw/ocFj9nXVVLAexp8Av/v+G01/9Qe4ujBPYwtVUdA=","label":"словари"},{"file":"assets/clinical.a15210b915737e32.js","integrity":"sha256-oVIQuRVzfjLX2wd7GhzWRq5Gu8Yem7r2oqMBrHrvC4E=","label":"клинические правила"},{"file":"assets/icd.38f60e5e60aec312.js","integrity":"sha256-OPYOXmCuwxLknDlCN0cYUJVeQOb9B7rREuCg5h4s6Sk=","label":"справочник диагнозов"},{"file":"assets/knowledge.151a99d67467cc77.js","integrity":"sha256-FRqZ1nRnzHfiRiQKVEYqXwqV0bgER2RjV3Io4dHzlvQ=","label":"база признаков"},{"file":"assets/analyzer.5495aa3794875092.js","integrity":"sha256-VJWqN5SHUJI62HBAAB6fQDdl7beAM9lRSHNMzuT9xR0=","label":"разборщик"}];
var RETAIN = ["assets/theme.aa196e63620a0662.js","assets/lexicon.3c0c3fa1c163f675.js","assets/clinical.a15210b915737e32.js","assets/icd.38f60e5e60aec312.js","assets/knowledge.151a99d67467cc77.js","assets/analyzer.5495aa3794875092.js","assets/legacy.d85bba2de53acb0f.js","assets/sample.706d44d608c06bcc.js"];
var SHELL = {"file":"offline-shell.2d71b64f8701330e.html","integrity":"sha256-LXG2T4cBMw6Ni9nMlZmZERRg47sMnmg3dFg3+eHtdaE=","cache":"complaint-offline-2d71b64f8701330e"};
var PREVIOUS_CACHE = null;
function asset(url) {
  return url.origin === self.location.origin && /^\/assets\/[a-z]+\.[a-f0-9]{16}\.js$/.test(url.pathname) && !url.search;
}
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(SHELL.cache).then(function (cache) {
    return Promise.all(INITIAL.concat([SHELL]).map(function (item) {
      return fetch(new Request(item.file, {cache: 'reload', integrity: item.integrity, credentials: 'omit'}))
        .then(function (response) {
          if (!response.ok) throw new Error('Incomplete offline application');
          return cache.put(item.file, response);
        });
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (name) {
      return name.indexOf('complaint-offline-') === 0 && name !== SHELL.cache && name !== PREVIOUS_CACHE;
    }).map(function (name) { return caches.delete(name); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (event) {
  var request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(caches.open(SHELL.cache).then(function (cache) {
      return cache.match(SHELL.file).then(function (fallback) {
        // Do not impose a timeout when no complete offline shell is available.
        if (!fallback) return fetch(request);
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 5000);
        return fetch(request, {signal: controller.signal}).then(function (response) {
          clearTimeout(timer);
          return response.ok ? response : fallback;
        }, function () { clearTimeout(timer); return fallback; });
      });
    }));
    return;
  }
  if (!asset(url)) return;
  event.respondWith(caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (response.ok && RETAIN.indexOf(url.pathname.slice(1)) >= 0) {
        event.waitUntil(caches.open(SHELL.cache).then(function (cache) {
          return cache.put(request, response.clone());
        }).catch(function () {}));
      }
      return response;
    });
  }));
});
