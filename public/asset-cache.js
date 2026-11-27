/* Only public, content-addressed JavaScript. Never cache HTML, forms or medical data. */
'use strict';
var CACHE = 'complaint-public-assets-v1';
var INITIAL = [{"file":"assets/theme.aa196e63620a0662.js","integrity":"sha256-qhluY2IKBmIw2Fp2K7qAaInfn1QgZpFmI5r43F+WSOE="},{"file":"assets/lexicon.3c0c3fa1c163f675.js","integrity":"sha256-PAw/ocFj9nXVVLAexp8Av/v+G01/9Qe4ujBPYwtVUdA="},{"file":"assets/clinical.a15210b915737e32.js","integrity":"sha256-oVIQuRVzfjLX2wd7GhzWRq5Gu8Yem7r2oqMBrHrvC4E="},{"file":"assets/icd.38f60e5e60aec312.js","integrity":"sha256-OPYOXmCuwxLknDlCN0cYUJVeQOb9B7rREuCg5h4s6Sk="},{"file":"assets/knowledge.151a99d67467cc77.js","integrity":"sha256-FRqZ1nRnzHfiRiQKVEYqXwqV0bgER2RjV3Io4dHzlvQ="},{"file":"assets/analyzer.5495aa3794875092.js","integrity":"sha256-VJWqN5SHUJI62HBAAB6fQDdl7beAM9lRSHNMzuT9xR0="}];
var RETAIN = ["assets/theme.aa196e63620a0662.js","assets/lexicon.3c0c3fa1c163f675.js","assets/clinical.a15210b915737e32.js","assets/icd.38f60e5e60aec312.js","assets/knowledge.151a99d67467cc77.js","assets/analyzer.5495aa3794875092.js","assets/legacy.d85bba2de53acb0f.js","assets/sample.706d44d608c06bcc.js","assets/knowledge.fa06e0361b520cb2.js"];
function asset(url) { return url.origin === self.location.origin && /^\/assets\/[a-z]+\.[a-f0-9]{16}\.js$/.test(url.pathname) && !url.search; }
self.addEventListener('install', function(event) {
  event.waitUntil(caches.open(CACHE).then(function(cache) {
    return Promise.all(INITIAL.map(function(item) {
      return cache.match(item.file).then(function(found) {
        if (found) return;
        return fetch(new Request(item.file, {cache: 'force-cache', integrity: item.integrity})).then(function(response) {
          if (response.ok) return cache.put(item.file, response);
        });
      }).catch(function() { /* A cache failure never prevents ordinary loading. */ });
    }));
  }).catch(function() {}).then(function() { return self.skipWaiting(); }));
});
self.addEventListener('activate', function(event) {
  event.waitUntil(caches.open(CACHE).then(function(cache) {
    return cache.keys().then(function(keys) {
      return Promise.all(keys.filter(function(request) { return RETAIN.indexOf(new URL(request.url).pathname.slice(1)) < 0; }).map(function(request) { return cache.delete(request); }));
    });
  }).catch(function() {}).then(function() { return self.clients.claim(); }));
});
self.addEventListener('fetch', function(event) {
  var request = event.request;
  if (request.method !== 'GET' || request.destination !== 'script' || !asset(new URL(request.url))) return;
  event.respondWith(caches.open(CACHE).then(function(cache) {
    return cache.match(request).then(function(cached) {
      if (cached) return cached;
      return fetch(request).then(function(response) {
        if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(function() {}));
        return response;
      });
    });
  }).catch(function() { return fetch(request); }));
});
