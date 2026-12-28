(function () {
  var build = 'v4-release-51b';
  window.ComplaintBoot = {
    check: function (id) {
      return id === build && document.documentElement.dataset.appBuild === build &&
        !!(window.Engine && window.KB && window.StudyNames && window.V2UI);
    },
    ready: function (id) {
      if (!this.check(id)) return;
      document.documentElement.dataset.appState = 'ready';
      document.getElementById('startup-notice').hidden = true;
      document.querySelectorAll('[data-app-control]').forEach(function (el) { el.disabled = false; });
    },
    load: function (name) {
      if (name !== 'sample' && name !== 'legacy') return Promise.reject(new Error('Неизвестный компонент'));
      if ((name === 'sample' && window.SAMPLE_ANKETA) || (name === 'legacy' && window.LegacyEngine)) return Promise.resolve();
      return new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = name === 'sample' ? 'sample.js' : 'engine-v1.js';
        script.onload = resolve;
        script.onerror = function () { reject(new Error('Не удалось загрузить пример')); };
        document.head.appendChild(script);
      });
    }
  };
})();
