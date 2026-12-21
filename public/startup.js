/* Inlined in index.html with a CSP hash: the monitor survives a failed JS download.
   Regenerate the inline copy/hash with tools/prepare-startup.js after editing. */
(function (root) {
  var BUILD = '20261221-counter-status1', fatal = false, ready = false, slow = false, message = '', timer;
  var doc = root.document, shellReady = false, extraLoads = {}, downloads = [], nextScript = 0, started = false;
  var activeParts = 0, maxActiveParts = 2, partQueue = [];
  function shell() {
    if (shellReady || !doc.getElementById('src')) return;
    shellReady = true;
    doc.getElementById('clear').addEventListener('click', function () {
      if (ready) return;
      var field = doc.getElementById('src'); field.value = ''; field.focus();
    });
    root.addEventListener('pagehide', function () { doc.getElementById('src').value = ''; });
    paint();
  }
  doc.addEventListener('readystatechange', function () { if (doc.readyState === 'interactive') shell(); });
  function controls(disabled) {
    var all = doc.querySelectorAll('[data-app-control]');
    for (var i = 0; i < all.length; i++) all[i].disabled = (all[i].id === 'src' || all[i].id === 'clear') && shellReady ? false : disabled;
  }
  function paint() {
    doc.documentElement.setAttribute('data-app-state', ready ? 'ready' : fatal ? 'error' : slow ? 'slow' : 'loading');
    var box = doc.getElementById('startup-notice'), text = doc.getElementById('startup-message'), retry = doc.getElementById('startup-retry');
    if (box) { box.hidden = ready; box.setAttribute('role', fatal ? 'alert' : 'status'); }
    if (text) text.textContent = message || 'Можно вставить анкету. Разбор станет доступен после загрузки приложения.';
    if (retry) { retry.hidden = ready || !fatal && !slow; retry.textContent = started && !fatal ? 'Повторить загрузку' : 'Перезагрузить страницу'; }
    controls(!ready);
  }
  function fail(reason) {
    if (ready || fatal) return;
    fatal = true; message = reason; root.clearTimeout(timer); paint();
  }
  function filename(url) { return String(url || '').split('?')[0].split('/').pop() || 'скрипт приложения'; }
  function ownScript(url) {
    var clean=String(url||'').split('?')[0], scripts=doc.querySelectorAll('script[data-app-script]');
    if(clean===root.location.href.split('?')[0])return true;
    for(var i=0;i<scripts.length;i++)if(scripts[i].src.split('?')[0]===clean)return true;
    return false;
  }
  root.addEventListener('error', function (event) {
    if (ready) return;
    var target = event.target;
    if (target && target.tagName === 'SCRIPT' && target.hasAttribute('data-app-script')) fail('Не удалось загрузить файл ' + filename(target.src) + '. Проверьте подключение или блокировку сайта защитой браузера и повторите загрузку.');
    else if (event.message && ownScript(event.filename)) fail('Ошибка запуска приложения (' + filename(event.filename) + '): ' + String(event.message).slice(0, 180) + '. Перезагрузите страницу.');
  }, true);
  root.addEventListener('unhandledrejection', function () { fail('Не удалось завершить запуск приложения. Перезагрузите страницу.'); });
  doc.addEventListener('click', function (event) {
    if (event.target && event.target.id === 'startup-retry') {
      if (started && !fatal) { retryDownloads(); return; }
      var source = doc.getElementById('src');
      if (source && source.value && !root.confirm('После перезагрузки текст анкеты будет очищен. Скопируйте его перед продолжением. Перезагрузить страницу?')) return;
      root.location.replace(root.location.pathname + '?reload=' + new Date().getTime());
    }
  });
  doc.addEventListener('DOMContentLoaded', function () { shell(); startDownloads(); });
  timer = root.setTimeout(function () {
    if (ready || fatal) return;
    slow = true; message = 'Загрузка задерживается. Введённая анкета остаётся в этой вкладке. Можно повторить загрузку недоступных компонентов.'; paint();
  }, 20000);
  function showProgress() {
    if (ready || fatal) return;
    var loaded = downloads.filter(function (item) { return item.text !== null || item.executed; }).length;
    var pending = downloads.filter(function (item) { return item.text === null && !item.executed; });
    message = 'Загружено ' + loaded + ' из ' + downloads.length + ' компонентов.';
    if (pending.length) message += ' Ожидаются: ' + pending.map(function (item) {
      var done = item.parts.filter(function (part) { return part.buffer !== null || part.text !== null; }).length;
      return item.label + (item.parts.length > 1 ? ' (' + done + '/' + item.parts.length + ' частей)' : '');
    }).join(', ') + '.';
    if (slow) message += ' Анкета сохранена в открытой вкладке. Можно повторить загрузку.';
    paint();
  }
  function executeAvailable() {
    while (!fatal && nextScript < downloads.length && downloads[nextScript].text !== null) {
      var item = downloads[nextScript], script = doc.createElement('script');
      script.setAttribute('data-app-script', '');
      // Exact downloaded bytes are authorised by their build-time CSP hashes.
      script.textContent = item.text;
      doc.head.appendChild(script);
      item.executed = true;
      item.text = null;
      nextScript++;
    }
  }
  function enqueuePart(item, part) {
    if (fatal || item.executed || item.text !== null || part.buffer !== null || part.text !== null || part.loading || part.queued || part.failed) return;
    part.queued = true;
    partQueue.push({item: item, part: part});
  }
  function bytesToBase64(bytes) {
    var binary = '', step = 16384;
    for (var i = 0; i < bytes.length; i += step) binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)));
    return root.btoa(binary);
  }
  function verifyBytes(item, bytes) {
    if (!item.integrity || !root.crypto || !root.crypto.subtle) return Promise.resolve(true);
    return root.crypto.subtle.digest('SHA-256', bytes).then(function (digest) {
      return item.integrity === 'sha256-' + bytesToBase64(new Uint8Array(digest));
    });
  }
  function assemble(item) {
    if (item.text !== null || item.executed || item.parts.some(function (part) { return part.buffer === null && part.text === null; })) return;
    if (item.raw) {
      item.text = item.parts[0].text;
      executeAvailable(); showProgress(); return;
    }
    var size = item.parts.reduce(function (total, part) { return total + part.buffer.byteLength; }, 0);
    var compressed = new Uint8Array(size), offset = 0;
    item.parts.forEach(function (part) { compressed.set(new Uint8Array(part.buffer), offset); offset += part.buffer.byteLength; });
    try {
      var stream = new Blob([compressed]).stream().pipeThrough(new root.DecompressionStream('gzip'));
      new Response(stream).arrayBuffer().then(function (bytes) {
        return verifyBytes(item, bytes).then(function (valid) {
          if (!valid) throw new Error('integrity');
          item.text = new root.TextDecoder().decode(bytes);
          executeAvailable(); showProgress();
        });
      }).catch(function () { fail('Не удалось проверить или распаковать компонент «' + item.label + '». Перезагрузите страницу.'); });
    } catch (_) { fail('Браузер не смог распаковать компонент «' + item.label + '». Обновите браузер и повторите загрузку.'); }
  }
  function loadPart(item, part) {
    part.queued = false; part.loading = true; part.attempts++;
    activeParts++;
    var controller = new AbortController();
    var timeout = root.setTimeout(function () { controller.abort(); }, 30000);
    fetch(part.file, {integrity: part.integrity, signal: controller.signal, credentials: 'omit', cache: 'default'})
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return part.raw ? response.text() : response.arrayBuffer();
      })
      .then(function (value) {
        root.clearTimeout(timeout); part.loading = false; activeParts--;
        if (part.raw) part.text = value; else part.buffer = value;
        assemble(item); showProgress(); pumpParts();
      }, function () {
        root.clearTimeout(timeout); part.loading = false; activeParts--;
        slow = true;
        if (part.attempts < 3) {
          part.retryTimer = root.setTimeout(function () { part.retryTimer = null; enqueuePart(item, part); pumpParts(); }, part.attempts * 1500);
        } else part.failed = true;
        showProgress(); pumpParts();
      });
  }
  function pumpParts() {
    while (!fatal && activeParts < maxActiveParts && partQueue.length) {
      var job = partQueue.shift();
      if (!job.part.queued || job.part.loading || job.part.buffer !== null || job.part.text !== null || job.item.executed) continue;
      loadPart(job.item, job.part);
    }
  }
  function queueInitialParts() {
    var ordered = downloads.slice().sort(function (a, b) { return a.gzip - b.gzip; });
    var longest = ordered.reduce(function (count, item) { return Math.max(count, item.parts.length); }, 0);
    for (var index = 0; index < longest; index++) ordered.forEach(function (item) { if (item.parts[index]) enqueuePart(item, item.parts[index]); });
    pumpParts();
  }
  function retryDownloads() {
    downloads.forEach(function (item) {
      if (item.executed || item.text !== null) return;
      item.parts.forEach(function (part) {
        if (part.retryTimer) root.clearTimeout(part.retryTimer);
        part.retryTimer = null;
        if (part.failed) { part.failed = false; part.attempts = 0; }
        enqueuePart(item, part);
      });
    });
    pumpParts();
  }
  function startDownloads() {
    var manifest = doc.getElementById('startup-assets');
    if (!manifest || started) return;
    started = true;
    if (!root.fetch || !root.AbortController || !root.Promise) {
      fail('Для загрузки приложения обновите браузер. Введённую анкету можно скопировать.');
      return;
    }
    try {
      var canDecompress = typeof root.DecompressionStream === 'function' && typeof root.TextDecoder === 'function' && typeof root.Response === 'function' && typeof root.Blob === 'function' && typeof root.Blob.prototype.stream === 'function' && root.crypto && root.crypto.subtle && typeof root.btoa === 'function';
      downloads = JSON.parse(manifest.textContent).map(function (item) {
        var raw = !canDecompress || !item.chunks || !item.chunks.length;
        var parts = raw ? [{file:item.file,integrity:item.integrity,raw:true}] : item.chunks;
        return {file: item.file, integrity: item.integrity, label: item.label, gzip: item.gzip || item.bytes || 0, raw:raw,
          parts:parts.map(function (part) { return {file:part.file,integrity:part.integrity,buffer:null,text:null,raw:!!part.raw,loading:false,queued:false,failed:false,attempts:0,retryTimer:null}; }),
          text: null, executed: false};
      });
    } catch (error) { fail('Не удалось прочитать список компонентов. Перезагрузите страницу.'); return; }
    showProgress();
    queueInitialParts();
  }
  root.addEventListener('online', function () { if (started && !ready && !fatal) retryDownloads(); });
  root.ComplaintBoot = {
    build: BUILD,
    load: function (name) {
      if (extraLoads[name]) return extraLoads[name];
      var url = doc.documentElement.getAttribute('data-extra-' + name);
      if (!url) return Promise.reject(new Error('Не найден дополнительный компонент. Обновите страницу.'));
      extraLoads[name] = new Promise(function (resolve, reject) {
        var script = doc.createElement('script'), finished = false;
        function failLoad() {
          if (finished) return; finished = true; root.clearTimeout(timeout);
          script.removeAttribute('src'); if (script.parentNode) script.parentNode.removeChild(script);
          delete extraLoads[name]; reject(new Error('Не удалось загрузить дополнительный компонент. Повторите попытку.'));
        }
        var timeout = root.setTimeout(failLoad, 20000);
        script.src = url; script.async = true;
        var integrity = doc.documentElement.getAttribute('data-extra-' + name + '-integrity');
        if (integrity) script.integrity = integrity;
        script.onload = function () { if (finished) return; finished = true; root.clearTimeout(timeout); resolve(); };
        script.onerror = failLoad; doc.head.appendChild(script);
      });
      return extraLoads[name];
    },
    check: function (build) {
      if (fatal) return false;
      if (build !== BUILD || doc.documentElement.getAttribute('data-app-build') !== BUILD) { fail('Обнаружены файлы разных версий приложения. Перезагрузите страницу для обновления.'); return false; }
      var ids = ['src','out','status','inp','toggle','modal','m-body','m-title','m-close','m-copy','summary-panel','summary-text','summary-copy','summary-hide','go','sample','clear'];
      for (var i = 0; i < ids.length; i++) if (!doc.getElementById(ids[i])) { fail('Не удалось запустить интерфейс: отсутствует элемент ' + ids[i] + '. Перезагрузите страницу для обновления.'); return false; }
      var names = ['KB','RulesEngine','EvidenceStrength','TemporalContext','EpisodeBindings','AnswerContext','Language','V2UI','FormAliases','ComplaintContext','AgreedMarkers','AgreedRules','StudyAnatomy','StudyNames','Engine'];
      for (var n = 0; n < names.length; n++) if (!root[names[n]]) { fail('Не загрузился компонент ' + names[n] + '. Перезагрузите страницу.'); return false; }
      if (typeof root.Engine.run !== 'function' || typeof root.Engine.compare !== 'function' || typeof root.EpisodeBindings.unitTexts !== 'function' || typeof root.StudyNames.explain !== 'function' || !root.KB.SPECS || !root.KB.SPECS.length) { fail('Компоненты приложения загрузились не полностью или имеют разные версии. Перезагрузите страницу.'); return false; }
      if (!root.Promise || !root.Map || !root.Set || !Object.assign || !Array.from || !Array.prototype.find || !root.NodeList || !root.NodeList.prototype.forEach) { fail('Браузер не поддерживает необходимые функции приложения. Обновите браузер и повторите загрузку.'); return false; }
      return true;
    },
    ready: function (build) { if (this.check(build)) { ready = true; root.clearTimeout(timer); message = ''; paint();
      if (root.navigator.serviceWorker && doc.documentElement.hasAttribute('data-asset-cache')) {
        root.navigator.serviceWorker.register('asset-cache.js', {updateViaCache: 'none'}).catch(function () { /* HTTP loading remains available. */ });
      } } }
  };
  paint();
})(window);
