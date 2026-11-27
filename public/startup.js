/* Inlined in index.html with a CSP hash: the monitor survives a failed JS download.
   Regenerate the inline copy/hash with tools/prepare-startup.js after editing. */
(function (root) {
  var BUILD = '20261119-v3-syncope-breast1', fatal = false, ready = false, slow = false, message = '', timer;
  var doc = root.document, shellReady = false, extraLoads = {};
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
    if (retry) retry.hidden = ready || !fatal && !slow;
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
      var source = doc.getElementById('src');
      if (source && source.value && !root.confirm('После перезагрузки текст анкеты будет очищен. Скопируйте его перед продолжением. Перезагрузить страницу?')) return;
      root.location.replace(root.location.pathname + '?reload=' + new Date().getTime());
    }
  });
  doc.addEventListener('DOMContentLoaded', shell);
  timer = root.setTimeout(function () {
    if (ready || fatal) return;
    slow = true; message = 'Загрузка приложения занимает слишком много времени. Проверьте соединение и разрешение JavaScript для сайта. Можно перезагрузить страницу; если файлы загрузятся, приложение включится автоматически.'; paint();
  }, 20000);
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
