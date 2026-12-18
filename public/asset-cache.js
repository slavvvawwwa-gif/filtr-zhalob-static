/* Cache only the immutable public application shell and scripts. No questionnaire data. */
'use strict';
var INITIAL = [{"file":"assets/theme.aa196e63620a0662.js","integrity":"sha256-qhluY2IKBmIw2Fp2K7qAaInfn1QgZpFmI5r43F+WSOE=","label":"оформление"},{"file":"assets/lexicon.16902b79661e96e1.js","integrity":"sha256-FpAreWYeluGPIoYZJdBPEw33RFG+vlefOeXaX3Noq4w=","label":"словари"},{"file":"assets/clinical.1f5a974f981f74c7.js","integrity":"sha256-H1qXT5gfdMfnnyC5L8nsAFOJVCVmnLi+L04uLV8TFZM=","label":"клинические правила"},{"file":"assets/icd.38f60e5e60aec312.js","integrity":"sha256-OPYOXmCuwxLknDlCN0cYUJVeQOb9B7rREuCg5h4s6Sk=","label":"справочник диагнозов"},{"file":"assets/knowledge.ba1c7ffd4fd72911.js","integrity":"sha256-uhx//U/XKRF5MiBWePHRoTEQpbq5UxNDEhC95N8co+o=","label":"база признаков"},{"file":"assets/analyzer.66648959d4dc63ef.js","integrity":"sha256-ZmSJWdTcY+9pKg8pu6aj5iWL60i8RsHgUXFSu1dtk/k=","label":"разборщик"}];
var RETAIN = ["assets/theme.aa196e63620a0662.js","assets/lexicon.16902b79661e96e1.js","assets/clinical.1f5a974f981f74c7.js","assets/icd.38f60e5e60aec312.js","assets/knowledge.ba1c7ffd4fd72911.js","assets/analyzer.66648959d4dc63ef.js","assets/legacy.d85bba2de53acb0f.js","assets/sample.706d44d608c06bcc.js","assets/lexicon.3c0c3fa1c163f675.js","assets/clinical.c85d4bd20db1bab2.js","assets/knowledge.151a99d67467cc77.js","assets/analyzer.57a12d38047d0ebe.js"];
var SHELL = {"file":"offline-shell.c37f3156b25247e7.html","integrity":"sha256-w38xVrJSR+f0AHvvTlK9bmkwupd+VtTrDQPOod/W19k=","cache":"complaint-offline-c37f3156b25247e7"};
var PREVIOUS_CACHE = "complaint-offline-c0b31110966ab9ed";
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
