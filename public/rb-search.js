(function () {
  var q = document.getElementById('q'), arts = [].slice.call(document.querySelectorAll('.ra')), secs = [].slice.call(document.querySelectorAll('.rs'));
  q.addEventListener('input', function () {
    var v = q.value.trim().toLowerCase().replace(/^ст\.?\s*/, '');
    arts.forEach(function (a) { a.hidden = !!v && a.textContent.toLowerCase().indexOf(v) < 0 && a.id !== 'st' + v; });
    secs.forEach(function (s) { s.hidden = !s.querySelector('.ra:not([hidden])'); });
  });
})();
