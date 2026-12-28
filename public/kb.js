/* База знаний фильтра жалоб: сборка из карточек (data/*.js).
   Карточки — данные: признаки (data/specs.js), нозологии (data/noso.js), симптомокомплексы (data/complexes.js),
   справочники (data/misc.js), функции числовых критериев (data/numfn.js). Здесь только сборка: формы слов
   добавляются к исходным шаблонам признаков (pat), ссылки по id заменяются объектами. Никаких поправок поверх данных. */
(function (root) {
  var D;
  if (typeof module !== 'undefined' && module.exports) {
    D = {};
    ['./data/specs.js', './data/noso.js', './data/complexes.js', './data/misc.js', './data/numfn.js', './data/icd.js', './data/colloquial.js'].forEach(function (f) {
      var x = require(f); Object.keys(x).forEach(function (k) { D[k] = x[k]; });
    });
  } else D = root.KB_DATA;

  // ---- Формы слов: основа + любое окончание («снижение» → «сниж…»), предлоги между словами словосочетания ----
  var VOW = /[аеёиоуыэюяьй]$/;
  var VERB_IT = /^(крутит|кровит|бурлит|говорит|свистит|хрустит|воротит|гудит|болит|звенит|саднит|ломит|давит|шумит|знобит|морозит|штормит|сводит|уводит|проходит|выходит|уходит|торчит|храпит|частит|мельтешит|стучит|трещит|першит|горчит|тошнит|кровоточит|держит|волочит|помочит|искрит|облазит|клинит|жужжит|хрипит|сушит|колотит|мутит|тянет|ноет)$/;
  function MED_IT(w) { return /ит$/.test(w) && w.length >= 4 && !VERB_IT.test(w) && /(р|х|ц|т|л|г|н|м|д|б|с|е)ит$/.test(w); }
  function stemOf(w, phrase) {
    var st = w;
    // Возвратные глаголы: основа + любое окончание + обязательное -ся/-сь («кружится» → «кружилась»),
    // поэтому «давлюсь» не совпадёт с «давление», а «беспокоюсь» — с «беспокоит».
    if (/(ся|сь)$/.test(st) && st.length > 5) {
      var r = st.slice(0, -2);
      if (/[аеиоуыюя]т$/.test(r)) r = r.slice(0, -1);
      var rmin = phrase ? 3 : 4;
      for (var j = 0; j < 2 && VOW.test(r) && r.length > rmin; j++) r = r.slice(0, -1);
      return r.length >= rmin ? { refl: r } : null;
    }
    // Названия болезней на -ит (гастрит, пиелонефрит, бронхит) — существительные: «т» не отрезаем, как у глаголов.
    if (/[аеиоуыюя]т$/.test(st) && st.length > 4 && !MED_IT(st)) st = st.slice(0, -1);
    // Одиночное слово держит основу не короче 5 букв («травят» ≠ «травма»), в словосочетании контекст задают соседние слова.
    var min = phrase || 5;
    for (var k = 0; k < 2 && VOW.test(st) && st.length - 1 >= min; k++) st = st.slice(0, -1);
    return st.length >= min ? st : null;
  }
  // Слово внутри группы (а|б|в), которая сама стоит в словосочетании: «(немеют|затекают)\s+пальц…».
  function inPhraseGroup(src, start, end) {
    var d = 0, k;
    for (k = end; k < src.length; k++) {
      var ch = src[k];
      if (ch === '\\') { k++; continue; }
      if (ch === '[') { while (k < src.length && src[k] !== ']') k++; continue; }
      if (ch === '(') d++;
      else if (ch === ')') { if (d === 0) { var after = src.slice(k + 1).replace(/^[?*+]|^\{\d*,?\d*\}/, ''); if (after.slice(0, 3) === '\\s+') return true; break; } d--; }
    }
    d = 0;
    for (k = start - 1; k >= 0; k--) {
      var c2 = src[k];
      if (c2 === ']') { while (k > 0 && src[k] !== '[') k--; continue; }
      if (c2 === ')') d++;
      else if (c2 === '(') { if (d === 0) { var before = src.slice(0, k).replace(/\(\?:$/, ''); if (/\\s\+$/.test(before)) return true; break; } d--; }
    }
    return false;
  }
  // Слово внутри группы окончаний, которая стоит сразу после букв («астм(а|ы|ой)»): это окончание, а не начало слова.
  function inSuffixGroup(src, start) {
    var d = 0;
    for (var k = start - 1; k >= 0; k--) {
      var c = src[k];
      if (c === ']') { while (k > 0 && src[k] !== '[') k--; continue; }
      if (c === ')' && src[k - 1] !== '\\') d++;
      else if (c === '(' && src[k - 1] !== '\\') {
        if (d > 0) { d--; continue; }
        var before = src.slice(0, k);
        return /[а-яё\]]$/i.test(before);
      }
    }
    return false;
  }
  // Начало слова: перед ним не буква, не класс/группа и не квантификатор (\S*эктоми), и слово не окончание в группе.
  function wordStartAt(src, start) { return !/[а-яё\])?*+}]/i.test(src[start - 1] || '') && !inSuffixGroup(src, start); }
  function inflect(src) {
    var out = '', i = 0, inClass = false;
    while (i < src.length) {
      var c = src[i];
      // Между словами словосочетания допускается короткий предлог: «затруднение глотания» / «затруднения при глотании».
      var gap = !inClass && (src.substr(i, 3) === '\\s+' ? 3 : src[i] === ' ' ? 1 : 0);
      if (gap && /[а-яё*]$/i.test(out) && /^[а-яё]{4}/i.test(src.slice(i + gap))) { out += '\\s+(?:(?:при|во?|на|со?|у|от|до|по|из|за|к|часто|иногда|постоянно|периодически|сильно|очень|редко|всегда|сейчас|снова|опять|тоже|также|уже|ещё|еще|бывает|стал[аио]?|до\\s+конца|полностью|совсем|толком|нормально|как\\s+раньше|как\\s+следует|до\\s+упора)\\s+){0,2}'; i += gap; continue; }
      if (c === '\\') { out += src.substr(i, 2); i += 2; continue; }
      if (inClass) { if (c === ']') inClass = false; out += c; i++; continue; }
      if (c === '[') { inClass = true; out += c; i++; continue; }
      var m = /^[а-яё]+/i.exec(src.slice(i));
      if (!m) { out += c; i++; continue; }
      var w = m[0], next = src[i + w.length] || '', prev2 = src.slice(Math.max(0, i - 2), i), next2 = src.substr(i + w.length, 2);
      i += w.length;
      // Окончание уже задано шаблоном ([…], (…), ?, *, +, {…}) — слово не трогаем.
      // Окончание задано списком гласных («повышени[ея]», «потер[яи]») — заменяется любым окончанием.
      var cls = next === '[' ? /^\[([аеёиоуыэюяьй]{1,4})\][?*+]?/.exec(src.slice(i)) : null;
      if (cls && w.length >= 4) {
        var ws = wordStartAt(src, i - w.length);
        out += (ws ? '(?<![а-яё])' : '') + w.replace(/ё/g, '[её]') + '[а-яё]*';
        i += cls[0].length; continue;
      }
      if (w.length < 4 || /[\[(?*+{]/.test(next)) { out += (w.length >= 2 && wordStartAt(src, i - w.length) ? '(?<![а-яё])' : '') + w.replace(/ё/g, '[её]'); continue; }
      var adj = prev2 === '\\s' || next2 === '\\s', grp = !adj && inPhraseGroup(src, i - w.length, i);
      var phrase = adj ? 3 : grp ? 4 : 0;
      var st = stemOf(w.toLowerCase(), phrase);
      var wordStart = wordStartAt(src, i - w.length);
      if (st && st.refl) { out += (wordStart ? '(?<![а-яё])' : '') + st.refl.replace(/ё/g, '[её]') + '[а-яё]*(?:ся|сь)'; continue; }
      // Укороченная основа не должна совпадать внутри другого слова («гастр…» ≠ «эпигастрий»).
      // Основа ищется только с начала слова («хандр…» не должна находиться внутри «остеахандрос»).
      var lb = st && wordStartAt(src, i - w.length) ? '(?<![а-яё])' : '';
      var lb0 = !st && w.length >= 4 && wordStartAt(src, i - w.length) ? '(?<![а-яё])' : '';
      out += (st ? lb + st.replace(/ё/g, '[её]') + '[а-яё]*' : lb0 + w.replace(/ё/g, '[её]'));
    }
    return out;
  }

  // Беглая гласная: «пятна» — «пятен» (основа «пятн» допускает «е»).
  function fleeting(src) { return src.replace(/пятн\[а-яё\]\*/g, 'пяте?н[а-яё]*'); }
  function joinRe(list) { return list.map(function (r) { return r.source; }).join('|'); }

  // ---- Признаки ----
  var SKIP = { pat: 1, post: 1, re: 1, re0: 1, compiled: 1, flags: 1, patFlags: 1, num: 1, grades: 1 };
  var SPECS = D.SPECS.map(function (c) {
    var s = {}, flags = c.flags !== undefined ? c.flags : 'i';
    Object.keys(c).forEach(function (k) { if (!SKIP[k]) s[k] = c[k]; });
    if (c.pat) {
      var raw = new RegExp(joinRe(c.pat), c.patFlags !== undefined ? c.patFlags : flags);
      s.re0 = raw;
      s.re = c.compiled || new RegExp(fleeting(inflect(raw.source)) + (c.post ? '|' + joinRe(c.post) : ''), flags);
    } else {
      s.re = new RegExp(joinRe(c.re), flags);
      if (c.re0 === 'same') s.re0 = s.re; else if (c.re0) s.re0 = c.re0;
    }
    if (c.num) s.num = D.NUM_FN[c.id];
    return s;
  });
  var byId = {};
  SPECS.forEach(function (s) { if (!byId[s.id]) byId[s.id] = s; });
  // Синдромный признак (syn_*) не срабатывает там, где сработал бы сам диагноз (с учётом исключений диагноза):
  // исключение собирается из текущих шаблонов диагноза, а не хранится копией (решение 11.10.2026, дефект D7).
  SPECS.forEach(function (s) {
    if (!s.synOf || !byId[s.synOf]) return;
    var dx = byId[s.synOf], raw = dx.re0 || dx.re;
    s.segNot = { test: function (seg) { return raw.test(seg) && !(dx.segNot && dx.segNot.test(seg)); } };
  });
  D.SPECS.forEach(function (c, i) {
    if (!c.grades) return;
    SPECS[i].grades = {};
    Object.keys(c.grades).forEach(function (g) { SPECS[i].grades[g] = byId[c.grades[g]]; });
  });

  // ---- Нозологии: пункты Расписания (RBMAP) и картина болезни (NOSO) ----
  var NOSO = {}, RBMAP = {};
  Object.keys(D.NOSO).forEach(function (n) {
    var c = D.NOSO[n];
    if (c.onlyRb) return;
    var x = {};
    Object.keys(c).forEach(function (k) { if (k !== 'rb') x[k] = c[k]; });
    NOSO[n] = x;
  });
  D.RB_ORDER.forEach(function (n) { RBMAP[n] = D.NOSO[n].rb; });

  var EUPH = (D.ABBR || []).concat(D.EUPH);
  // Сокращение с вариантами (r[2], дефект D16) расшифровывается по соседнему тексту; в старом браузере совпадение начинается
  // с захваченного знака перед сокращением — он сохраняется и в окно «перед» не входит.
  function expand(out, r) {
    if (!r[2]) return out.replace(r[0], r[1]);
    return out.replace(r[0], function (m) {
      var off = arguments[arguments.length - 2], s = arguments[arguments.length - 1], k = 0;
      while (k < m.length && !/[А-ЯЁа-яёA-Za-z]/.test(m.charAt(k))) k++;
      var b = s.slice(Math.max(0, off + k - 60), off + k), a = s.slice(off + m.length, off + m.length + 40);
      for (var i = 0; i < r[2].length; i++) {
        var c = r[2][i];
        if ((!c.before || c.before.test(b)) && (!c.after || c.after.test(a)) && (!c.near || c.near.test(b + ' ' + a))) return c.to === null ? m : m.slice(0, k) + c.to;
      }
      return m.slice(0, k) + r[1];
    });
  }
  // Коды МКБ-10 (data/icd.js — справочник Минздрава, решение эксперта 12.10.2026): к коду или подкоду в анкете добавляется его
  // официальное название («K29.5 (Хронический гастрит неуточненный)»), и диагноз распознаётся как написанный словами.
  // Подкода нет в справочнике — берётся рубрика. Кириллические буквы, похожие на латинские, и привычные замены (Д→D, Г→G, Ф→F, Л→L)
  // приводятся к латинским. Код пишется слитно: «С 15 лет» — не код; «Т37,5» без слов «код / МКБ / диагноз» рядом — температура.
  var ICD = D.ICD || {};
  var ICD_LAT = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K', 'М': 'M', 'О': 'O', 'Р': 'P', 'Т': 'T', 'Х': 'X', 'Д': 'D', 'Г': 'G', 'Ф': 'F', 'Л': 'L' };
  var ICD_RE = /(^|[^A-Za-zА-Яа-яЁё0-9])([A-Z]|[АВСЕНКМОРТХДГФЛ])(\d{2})(?:[.,](\d{1,2}))?(?![0-9]|[.,][0-9])/g;
  var ICD_CTX = /(код|мкб|диагноз|шифр|ds)[^.;]{0,30}$/i;
  function icdExpand(t) {
    return t.replace(ICD_RE, function (m, pre, l, n, d, off, str) {
      var L = ICD_LAT[l] || l, code = L + n, name = (d ? ICD[code + '.' + d] : null) || ICD[code];
      if (!name || str.substr(off + m.length, 2) === ' (') return m; // уже расшифрован
      if (L === 'T' && +n >= 34 && +n <= 42 && !ICD_CTX.test(str.slice(Math.max(0, off - 40), off + pre.length))) return m;
      return m + ' (' + name + ')';
    });
  }
  // Точные выражения с границами кириллических слов, без lookbehind (для старых браузеров).
  // Однопроходная замена: результаты не запускают следующие замены повторно.
  var colloquialMap = {}, colloquialPhrases = [];
  (D.COLLOQUIAL || []).forEach(function (r) { r.from.forEach(function (phrase) {
    var key = phrase.toLowerCase().replace(/\s+/g, ' ');
    if (colloquialMap[key] && colloquialMap[key].to !== r.to) throw new Error('Неоднозначная разговорная фраза: ' + phrase);
    if (!colloquialMap[key]) colloquialPhrases.push(key);
    colloquialMap[key] = r;
  }); });
  function quoteRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'); }
  var colloquialRE = colloquialPhrases.length ? new RegExp('(^|[^А-ЯЁа-яёA-Za-z0-9])(' + colloquialPhrases.sort(function(a,b){ return b.length-a.length; }).map(quoteRe).join('|') + ')(?=$|[^А-ЯЁа-яёA-Za-z0-9])', 'gi') : null;
  function explainColloquial(t) {
    var matches = [];
    var normalized = colloquialRE ? t.replace(colloquialRE, function(full, before, phrase, offset) {
      var rule = colloquialMap[phrase.toLowerCase().replace(/\s+/g, ' ')];
      matches.push({id:rule.id, original:phrase, canonical:rule.to, start:offset+before.length, end:offset+full.length});
      return before + rule.to;
    }) : t;
    return {text:t, normalized:normalized, matches:matches};
  }
  function normalizeColloquial(t) { return explainColloquial(t).normalized; }
  function normalizeLay(t) { var out = icdExpand(normalizeColloquial(t)); EUPH.forEach(function (r) { out = expand(out, r); }); return out; }
  // Презентация результата не меняет ключ нозологии, её критерии и обследования.
  function nosoDisplayName(name, ids, evidence) {
    var variants = (NOSO[name] || {}).displayBySigns || [];
    for (var i = 0; i < variants.length; i++) {
      var v = variants[i];
      if ((v.require || []).every(function(id){return ids.indexOf(id)>=0;}) &&
          !(v.exclude || []).some(function(id){return ids.indexOf(id)>=0;}) &&
          (!v.term || v.term.test((Array.isArray(evidence)?evidence:[evidence||'']).join(' · ')))) return v.name;
    }
    return name;
  }
  var KB = { nosoDisplayName: nosoDisplayName, NAMED_TERM: D.NAMED_TERM, NAMED_NUM: D.NAMED_NUM, SERVICE: D.SERVICE, PLAIN_TEXT: D.PLAIN_TEXT || '', LISTS: D.LISTS, XREF: D.XREF, EUPH: EUPH, normalizeColloquial: normalizeColloquial, explainColloquial: explainColloquial, normalizeLay: normalizeLay, icdExpand: icdExpand, COMMON_WORDS: D.COMMON_WORDS,
    BLOCKS: D.BLOCKS, DIRECTIONS: D.DIRECTIONS, DETAILS: D.DETAILS, SPECS: SPECS, COMPLEXES: D.COMPLEXES, RBMAP: RBMAP, NOSO: NOSO, TEST_CANON: D.TEST_CANON };
  KB.inflect = inflect; // для инструментов проверки карточек
  if (typeof module !== 'undefined' && module.exports) { try { KB.RB = require('./rb.js'); } catch (e) {} } else if (root.RB) KB.RB = root.RB;
  if (typeof module !== 'undefined' && module.exports) { try { KB.MED = require('./medterms.js'); } catch (e) {} } else if (root.MED_TERMS) KB.MED = root.MED_TERMS;
  if (typeof module !== 'undefined' && module.exports) { try { KB.RU_WORDS = require('./words.js'); } catch (e) {} } else if (root.RU_WORDS) KB.RU_WORDS = root.RU_WORDS;
  if (typeof module !== 'undefined' && module.exports) module.exports = KB; else root.KB = KB;
})(typeof window !== 'undefined' ? window : globalThis);
