/* Совместимость со старыми браузерами (Safari до 16.4 и др.), где регулярные выражения не поддерживают
   проверку предыдущего символа (lookbehind). В таком браузере конструктор RegExp подменяется:
   «начало слова» (?<![…]) заменяется эквивалентной конструкцией (?:^|[^…]), остальные проверки снимаются.
   В современных браузерах файл ничего не делает. */
(function (root) {
  var ok = true;
  try { new RegExp('(?<!a)b'); } catch (e) { ok = false; }
  root.REGEX_COMPAT = !ok;
  if (ok) return;
  var NR = root.RegExp;
  // Перед позицией в шаблоне гарантированно стоит не-буква: пробел (\s, \s+, \s*), литеральный пробел или класс без букв;
  // закрывающие скобки и кванторы пропускаются, начало группы или ветви — смотрим, что стоит перед группой.
  function nonLetterBefore(p) {
    for (var guard = 0; guard < 50; guard++) {
      p = p.replace(/(\{\d*,?\d*\}|[*+?])+$/, '');
      if (/\\s$/.test(p) || / $/.test(p)) return true;
      if (/\(\?<!\[[^\]]*\]\)$/.test(p)) return true; // сразу за такой же проверкой — лишняя
      if (/(^|[^\\])[-,:;\/«»"'№]$/.test(p) || /\\[.\-\/,:;]$/.test(p)) return true; // литеральный знак препинания
      var cl = p.match(/\[([^\]]*)\]$/);
      // [^а-яё] — «не буква»; класс без букв — тоже не-буква
      if (cl) return cl[1].charAt(0) === '^' ? /а-я/.test(cl[1]) : !/[а-яёa-z]/i.test(cl[1].replace(/\\./g, ''));
      if (/\)$/.test(p)) { p = p.slice(0, -1); continue; }
      if (/\(\?:$/.test(p)) { p = p.slice(0, -3); continue; }
      if (/\($/.test(p) && !/\\\($/.test(p)) { p = p.slice(0, -1); continue; }
      if (/\|$/.test(p)) {
        // начало ветви: найти открывающую скобку группы и смотреть перед ней; на верхнем уровне — начало шаблона
        var d = 0, k = p.length - 2;
        for (; k >= 0; k--) { var ch = p.charAt(k); if (p.charAt(k - 1) === '\\') continue; if (ch === ')') d++; else if (ch === '(') { if (d === 0) break; d--; } }
        if (k < 0) return false;
        p = p.slice(0, k); continue;
      }
      return false;
    }
    return false;
  }
  function conv(src) {
    // «Начало слова» (?<![буквы]): если перед ним в шаблоне уже стоит пробел или другой не-буквенный символ, проверка заведомо
    // выполнена — снимается без замены. Иначе (начало шаблона или ветви) — (?:^|[^буквы]), которая занимает один символ.
    src = src.replace(/\(\?<!\[([^\]\\]*(?:\\.[^\]\\]*)*)\]\)/g, function (m, cls, pos, all) {
      if (cls.charAt(0) === '^' || nonLetterBefore(all.slice(0, pos))) return '';
      return '(?:^|[^' + cls + '])';
    });
    var out = '', i = 0;
    while (i < src.length) {
      var c = src.charAt(i);
      if (c === '\\') { out += src.substr(i, 2); i += 2; continue; }
      var four = src.substr(i, 4);
      if (four === '(?<!' || four === '(?<=') {
        var d = 0, j = i, inCls = false;
        for (; j < src.length; j++) {
          var ch = src.charAt(j);
          if (ch === '\\') { j++; continue; }
          if (inCls) { if (ch === ']') inCls = false; continue; }
          if (ch === '[') { inCls = true; continue; }
          if (ch === '(') d++;
          else if (ch === ')') { d--; if (d === 0) break; }
        }
        i = j + 1; continue;
      }
      out += c; i++;
    }
    return out;
  }
  function R(s, f) {
    if (s instanceof NR) { if (f === undefined) f = s.flags; s = s.source; }
    return new NR(conv(String(s)), f);
  }
  R.prototype = NR.prototype;
  root.RegExp = R;
})(this);
