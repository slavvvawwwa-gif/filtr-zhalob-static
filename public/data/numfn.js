/* Числовые критерии: функции, определяющие уровень значения (dx / susp / norm). */
(function (root) {
  var DATA = root.KB_DATA = root.KB_DATA || {};
  function NUM(x) { return parseFloat(String(x).replace(',', '.')); }
  function DEG(x) {
    if (!x) return null;
    x = String(x).toLowerCase();
    var m = { i: 1, ii: 2, iii: 3, iv: 4, 'перв': 1, 'втор': 2, 'трет': 3, 'четв': 4 };
    if (/^\d$/.test(x)) return +x;
    if (m[x]) return m[x];
    for (var k in m) if (x.indexOf(k) === 0 && k.length > 2) return m[k];
    return null;
  }
  var D = '(\\d|iv|iii|ii|i|перв[а-яё]*|втор[а-яё]*|трет[а-яё]*|четв[её]рт[а-яё]*)';
  DATA.NUM_FN = {
    num_myopw: function () { return 'dx'; },
    num_teeth: function (m) { var v = +m[1]; return (m[2] && v >= 8) || v >= 10 ? 'dx' : v >= 1 ? 'susp' : null; },
    num_hr: function (m) {
        var a = +m[2], b = m[3] ? +m[3] : null, op = (m[1] || '').toLowerCase();
        if (b != null) return a >= 50 && b <= 100 ? 'norm' : 'susp';
        if (/более|свыше|больше|>/.test(op)) return a >= 100 ? 'susp' : 'norm';
        if (/менее|меньше|</.test(op)) return a <= 50 ? 'susp' : 'norm';
        return a > 100 || a < 50 ? 'susp' : 'norm';
      },
    num_spin: function (m) { var v = +m[1]; if(v<0||v>68)return null; return v >= 31 ? 'dx' : v >= 19 ? 'susp' : 'norm'; },
    num_gad: function (m) { var v = +m[1]; if(v<0||v>21)return null; return v >= 10 ? 'dx' : v >= 5 ? 'susp' : 'norm'; },
    num_hads_d: function (m) { var v = +m[1]; if(v<0||v>21)return null; return v >= 11 ? 'dx' : v >= 8 ? 'susp' : 'norm'; },
    num_hads_a: function (m) { var v = +m[1]; if(v<0||v>21)return null; return v >= 11 ? 'dx' : v >= 8 ? 'susp' : 'norm'; },
    num_sarc: function (m) { var g = DEG(m[1] || m[2]); return g >= 3 ? 'dx' : g === 2 ? 'susp' : g === 1 ? 'norm' : null; },
    num_iop: function (m) { var v = +m[1]; return v >= 22 ? 'susp' : v >= 8 ? 'norm' : null; },
    num_tsh: function (m) { var v = NUM(m[1]); return v > 10 ? 'dx' : v > 4 ? 'susp' : v < 0.1 ? 'under' : 'norm'; },
    num_leg: function (m) { var v = NUM(m[1]) / (/мм/i.test(m[2]) ? 10 : 1); return v >= 2 ? 'dx' : 'susp'; },
    num_hemor: function (m) { var g = DEG(m[1] || m[2]); return g >= 2 ? 'dx' : g ? 'susp' : null; },
    num_varico: function (m) { var g = DEG(m[1] || m[2]); return g >= 3 ? 'dx' : g ? 'susp' : null; },
    num_stone: function (m, seg) {
        if (/желчн|холецист|пузыр[а-яё]*\s+(?!мочев)/i.test(seg) && !/почк|мочеточ|мочев/i.test(seg)) return null;
        var before = seg.slice(0, m.index), after = seg.slice(m.index + m[0].length);
        var exclusion = /(?:^|\s)(?:не\s+(?:выявлен|обнаружен|найден|подтвержд[её]н|визуализируется)|исключ[её]н|вышел|удал[её]н)[а-яё]*$/i;
        if (exclusion.test(before.trim()) || exclusion.test((after.match(/^[\s—,:-]*((?:не\s+)?[а-яё]+)/i) || [])[1] || '')) return null;
        var v = NUM(m[1]) * (/см/i.test(m[2]) ? 10 : 1);
        return v >= 5 ? 'dx' : 'susp';
      },
    num_hb: function (m, seg) {
        if (/гликир|a1c/i.test(seg)) return null;
        var v = NUM(m[1]); if (v < 25) v = v * 10;
        return v < 90 ? 'dx' : v < 130 ? 'susp' : v <= 200 ? 'norm' : null;
      },
    num_weight: function (m) {
        var v = NUM(m[1]), h = /^рост/i.test(m[0]) || /см|сант|^м|метр/i.test(m[2] || '');
        if (h && v < 3) v = v * 100;
        if (h) return v >= 100 && v < 150 ? 'dx' : v >= 150 && v < 230 ? 'norm' : null;
        return v >= 25 && v < 45 ? 'dx' : v >= 45 && v < 250 ? 'norm' : null;
      },
    num_bmi: function (m) { var v = NUM(m[1]); return v >= 40 ? 'dx' : v >= 30 ? 'susp' : v > 17 ? 'norm' : v >= 10 ? 'under' : null; },
    num_db: function (m) { var v = +m[1]; return v >= 41 ? 'dx' : v >= 26 ? 'susp' : 'norm'; },
    num_whisper: function (m) { var v = NUM(m[1]); return v <= 2 ? 'dx' : v <= 5 ? 'susp' : 'norm'; },
    num_acuity: function (m, seg) {
        var a = NUM(m[1]), b = m[2] ? NUM(m[2]) : null, lo = b == null ? a : Math.min(a, b), hi = b == null ? a : Math.max(a, b);
        var corr = /коррекци|корриг|в\s+очках|с\s+очками|в\s+линзах/i.test(seg);
        if (lo <= 0.09 || corr && b != null && hi <= 0.4) return 'dx';
        return lo < 1 ? 'susp' : 'norm';
      },
    num_astig: function (m) { var v = NUM(m[1]); return v > 4 ? 'dx' : v > 0 ? 'susp' : null; },
    num_hyper: function (m) { var v = NUM(m[1] || m[2]); return v > 8 ? 'dx' : v > 0 ? 'susp' : null; },
    num_myop: function (m) { var v = NUM(m[1] || m[2] || m[3]); return v > 6 ? 'dx' : v > 0 ? 'susp' : null; },
    num_flat: function (m, seg) {
        if (m[1]) { var a = +m[1]; return a > 155 ? 'dx' : a > 130 ? 'susp' : a >= 100 ? 'norm' : null; }
        var g = DEG(m[3] || m[4]); if (!g) return null;
        var trans = !!(m[2] || m[5]) || /поперечн/i.test(seg) && !/продольн/i.test(seg);
        return g >= 3 ? 'dx' : 'susp';
      },
    num_scol: function (m) {
        var a = m[1] || m[3], g = DEG(m[2] || m[4]);
        if (a) { a = +a; return a >= 18 ? 'dx' : a >= 1 ? 'susp' : null; }
        return g >= 3 ? 'dx' : g ? 'susp' : null;
      },
    num_bp: function (m, seg) {
        if (/глазн|вгд|черепн|ликвор|в\s+ушах|в\s+голове|в\s+груди/i.test(seg)) return null;
        var s = +m[1], d = m[2] ? +m[2] : 0;
        if (s < 70 || s > 260) return null;
        if (/низк|понижен|менее|ниже|меньше/i.test(seg) && s <= 100) return null;
        return s >= 160 || d >= 100 ? 'dx' : s >= 140 || d >= 90 ? 'susp' : 'norm';
      },
    num_glu: function (m, seg) {
        if (/гликир|hba1c|a1c|гликогемогл/i.test(seg)) return null;
        var v = NUM(m[1]); if (v >= 40) v = v / 18;
        var fast = /натощак|утром\s+до\s+еды|с\s+утра\s+на\s+голодн/i.test(seg);
        if (/(выше|более|больше|свыше|превыша[а-яё]*|>)\s*$/i.test(m[0].slice(0, m[0].length - m[1].length).replace(/[^а-яё>\s]+$/i, ''))) v += 0.1;
        if (v >= 11.1 || fast && v >= 7) return 'dx';
        if (v >= 5.6 && v < 40) return 'susp';
        return v >= 2.5 ? 'norm' : null;
      },
    num_hba1c: function (m) { var v = NUM(m[1]); return v >= 6.5 ? 'dx' : v >= 5.7 ? 'susp' : v >= 3 ? 'norm' : null; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : this);
