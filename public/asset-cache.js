/* Cache only the immutable public application shell and scripts. No questionnaire data. */
'use strict';
var INITIAL = [{"file":"assets/theme.aa196e63620a0662.js","integrity":"sha256-qhluY2IKBmIw2Fp2K7qAaInfn1QgZpFmI5r43F+WSOE=","bytes":922,"gzip":475,"chunks":[{"file":"assets/theme.aa196e63620a0662.js.gz.000","integrity":"sha256-wqB4Yj4vJvh16kzKIXlj+9OQXPCI3YaoMLBNGTtUidI=","bytes":475}],"label":"оформление"},{"file":"assets/lexicon.16902b79661e96e1.js","integrity":"sha256-FpAreWYeluGPIoYZJdBPEw33RFG+vlefOeXaX3Noq4w=","bytes":869948,"gzip":176025,"chunks":[{"file":"assets/lexicon.16902b79661e96e1.js.gz.000","integrity":"sha256-gX1ncvoZbjtBBGql9AkPlqEqqRyxRm5win3vk4b1ZvE=","bytes":131072},{"file":"assets/lexicon.16902b79661e96e1.js.gz.001","integrity":"sha256-iR492EDPWfXeWDkX/3pLcGLVitCnEB6TbTU5ipB3HfA=","bytes":44953}],"label":"словари"},{"file":"assets/clinical.1f5a974f981f74c7.js","integrity":"sha256-H1qXT5gfdMfnnyC5L8nsAFOJVCVmnLi+L04uLV8TFZM=","bytes":766841,"gzip":157564,"chunks":[{"file":"assets/clinical.1f5a974f981f74c7.js.gz.000","integrity":"sha256-3R91HzZ0ns9iFJ3bTAwpb4VvvIi8RpKKQ6Yap+NSi7k=","bytes":131072},{"file":"assets/clinical.1f5a974f981f74c7.js.gz.001","integrity":"sha256-f5ZgkaNnEHM/4hGCv+tghmwwe75ZObQQJMmfcAdVpsY=","bytes":26492}],"label":"клинические правила"},{"file":"assets/icd.38f60e5e60aec312.js","integrity":"sha256-OPYOXmCuwxLknDlCN0cYUJVeQOb9B7rREuCg5h4s6Sk=","bytes":1874873,"gzip":192966,"chunks":[{"file":"assets/icd.38f60e5e60aec312.js.gz.000","integrity":"sha256-M4SmV0eMbvupVhtCwG0Q/duNEDOGnSGGsrkCsUVzR28=","bytes":131072},{"file":"assets/icd.38f60e5e60aec312.js.gz.001","integrity":"sha256-NInimb+AbYlzX1XIItWF5UHaBkJRAOpfQiK5e3GBBuA=","bytes":61894}],"label":"справочник диагнозов"},{"file":"assets/knowledge.ba1c7ffd4fd72911.js","integrity":"sha256-uhx//U/XKRF5MiBWePHRoTEQpbq5UxNDEhC95N8co+o=","bytes":19614,"gzip":6588,"chunks":[{"file":"assets/knowledge.ba1c7ffd4fd72911.js.gz.000","integrity":"sha256-9Zh+m7wKh+FTyeHTysuMSioJNkA3C07aZUbyzzSGcvw=","bytes":6588}],"label":"база признаков"},{"file":"assets/analyzer.86da0cee0c69f385.js","integrity":"sha256-htoM7gxp84X6HGDFG4G3ffwzPRnTofdZMBp4xL0rr80=","bytes":892574,"gzip":222607,"chunks":[{"file":"assets/analyzer.86da0cee0c69f385.js.gz.000","integrity":"sha256-x1Zh73oRN56kNEi3WhB5srKx7Mt2rh06gqrjD+BzJnM=","bytes":131072},{"file":"assets/analyzer.86da0cee0c69f385.js.gz.001","integrity":"sha256-gx3KarH4H9DN5nKL5NRJvnQ8N0mXSQSbe7/lnnOtjUU=","bytes":91535}],"label":"разборщик"}];
var RETAIN = ["assets/theme.aa196e63620a0662.js","assets/theme.aa196e63620a0662.js.gz.000","assets/lexicon.16902b79661e96e1.js","assets/lexicon.16902b79661e96e1.js.gz.000","assets/lexicon.16902b79661e96e1.js.gz.001","assets/clinical.1f5a974f981f74c7.js","assets/clinical.1f5a974f981f74c7.js.gz.000","assets/clinical.1f5a974f981f74c7.js.gz.001","assets/icd.38f60e5e60aec312.js","assets/icd.38f60e5e60aec312.js.gz.000","assets/icd.38f60e5e60aec312.js.gz.001","assets/knowledge.ba1c7ffd4fd72911.js","assets/knowledge.ba1c7ffd4fd72911.js.gz.000","assets/analyzer.86da0cee0c69f385.js","assets/analyzer.86da0cee0c69f385.js.gz.000","assets/analyzer.86da0cee0c69f385.js.gz.001","assets/legacy.d85bba2de53acb0f.js","assets/legacy.d85bba2de53acb0f.js.gz.000","assets/sample.706d44d608c06bcc.js","assets/sample.706d44d608c06bcc.js.gz.000","assets/analyzer.2b94b9afe91b9358.js","assets/analyzer.2b94b9afe91b9358.js.gz.000","assets/analyzer.2b94b9afe91b9358.js.gz.001"];
var SHELL = {"file":"offline-shell.65834480027ed5a8.html","integrity":"sha256-ZYNEgAJ+1aiZUp3R/iq1PqSnWfOJchrfCUPSO/HgYAA=","cache":"complaint-offline-65834480027ed5a8"};
var PREVIOUS_CACHE = "complaint-offline-edc001f3fd7986eb";
function asset(url) {
  return url.origin === self.location.origin && /^\/assets\/[a-z]+\.[a-f0-9]{16}\.js(?:\.gz\.\d{3})?$/.test(url.pathname) && !url.search;
}
function startupParts() {
  var result = [];
  INITIAL.forEach(function (item) {
    if (item.chunks && item.chunks.length) item.chunks.forEach(function (chunk) { result.push(chunk); });
    else result.push(item);
  });
  return result;
}
function cacheStartupParts(cache, parts, index) {
  if (index >= parts.length) return Promise.resolve();
  var item = parts[index];
  return fetch(new Request(item.file, {cache: 'reload', integrity: item.integrity, credentials: 'omit'}))
    .then(function (response) {
      if (!response.ok) throw new Error('Incomplete offline application');
      return cache.put(item.file, response);
    }).then(function () { return cacheStartupParts(cache, parts, index + 1); });
}
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(SHELL.cache).then(function (cache) {
    return cacheStartupParts(cache, startupParts(), 0).then(function () {
      return fetch(new Request(SHELL.file, {cache: 'reload', integrity: SHELL.integrity, credentials: 'omit'}))
        .then(function (response) { if (!response.ok) throw new Error('Incomplete offline application'); return cache.put(SHELL.file, response); });
    });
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
