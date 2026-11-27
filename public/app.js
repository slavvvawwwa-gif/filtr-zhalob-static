(function () {
  var APP_BUILD = '20261117-startup1';
  if (!window.ComplaintBoot || typeof window.ComplaintBoot.check !== 'function') {
    var startupMessage = 'Не удалось запустить приложение: обновите страницу для загрузки согласованной версии файлов.';
    var startupStatus = document.getElementById('status');
    if (startupStatus) { startupStatus.textContent = startupMessage; startupStatus.className = 'st err'; }
    document.documentElement.setAttribute('data-app-state','error');
    var startupBox = document.getElementById('startup-notice');
    if (!startupBox) { startupBox=document.createElement('section');startupBox.id='startup-notice';startupBox.className='startup-notice';document.body.insertBefore(startupBox,document.body.firstChild); }
    startupBox.hidden=false;startupBox.setAttribute('role','alert');startupBox.textContent=startupMessage;
    var reloadButton=document.createElement('button');reloadButton.className='btn';reloadButton.type='button';reloadButton.textContent='Перезагрузить страницу';
    reloadButton.addEventListener('click',function(){var field=document.getElementById('src');if(field&&field.value&&!window.confirm('После перезагрузки текст анкеты будет очищен. Скопируйте его перед продолжением. Перезагрузить страницу?'))return;window.location.replace(window.location.pathname+'?reload='+new Date().getTime());});
    startupBox.appendChild(reloadButton);
    ['go','sample','clear','src'].forEach(function(id){var control=document.getElementById(id);if(control)control.disabled=true;});
    return;
  }
  if (!window.ComplaintBoot.check(APP_BUILD)) return;
  var $ = function (id) { return document.getElementById(id); };
  // Старый браузер без поддержки lookbehind в регулярных выражениях: разбор работает в упрощённом режиме (compat.js).
  if (window.REGEX_COMPAT) {
    var cn = document.createElement('div'); cn.className = 'compat-note'; cn.setAttribute('role', 'note');
    cn.textContent = 'Браузер устарел: разбор работает в упрощённом режиме, возможны лишние срабатывания. Для точного разбора обновите Safari до версии 16.4 или новее либо откройте сайт в Chrome, Firefox, Edge или Яндекс Браузере.';
    var inp = document.getElementById('inp'); if (inp && inp.parentNode) inp.parentNode.insertBefore(cn, inp);
  }
  var src = $('src'), out = $('out'), status = $('status'), inp = $('inp'), toggle = $('toggle');
  var last = null, lastCards = [];
  // Уточнения врача к жалобам: только в памяти вкладки, сбрасываются при новом разборе и уходе со страницы.
  var notes = {}, lastChanges = null;
  // Данные анкеты живут только в памяти вкладки: ничего не сохраняется и не отправляется.

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function setStatus(t, err) { status.textContent = t; status.className = 'st' + (err ? ' err' : ''); }
  function plural(n, a, b, c) { var m = n % 10, h = n % 100; return n + ' ' + (m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c); }
  // Обследования нозологий без повторов — в движке (Engine.nosoTests, дефект D13).
  var nosoTests = Engine.nosoTests;
  function uniq(arr) { var o = []; arr.forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }
  function lowerFirst(s) { return /^[А-ЯЁA-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); }
  // Название нозологии без пояснений в скобках (решение эксперта 10.10.2026).
  function nosoName(n) { return String(n).replace(/\s*\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim(); }
  function lower(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function collapse(on) { inp.classList.toggle('collapsed', on); toggle.hidden = !on; }

  // Синтез внутри направления: одна общая картина без разбивки на подпроблемы.
  function dirSummary(d) {
    var s = dirParts(d);
    s.id = d.id;
    s.preparation = preparationComplaints(d);
    s.atyp = []; s.notes = {};
    s.probs.forEach(function (p) { p.notes.forEach(function (n) { s.notes[n[0]] = uniq((s.notes[n[0]] || []).concat(n[1])); }); });
    s.probs.forEach(function (p) { s.complaints = uniq(s.complaints.concat(p.complaints)); s.context = uniq(s.context.concat(p.context)); s.atyp = uniq(s.atyp.concat(p.atyp)); });
    // Атипичным считается проявление, которое ни в одном комплексе направления не вошло как основное.
    s.atyp = s.atyp.filter(function (a) { return !d.complexes.some(function (c) { return c.members.some(function (m) { return m.it.spec.label === a && !m.atyp; }); }); });
    var seen = {};
    s.rbOk = s.rbOk.filter(function (x) { if (seen[x.name]) return false; seen[x.name] = 1; return true; });
    s.rbOut = s.rbOut.filter(function (x) { if (seen[x.name]) return false; seen[x.name] = 1; return true; });
    // Решение эксперта 10.10.2026: показываются только жалобы, сложившиеся в комплексы болезней профиля —
    // типичные (зелёные) и атипичные (серые); нетипичные (не относящиеся к картине) не показываются.
    if (d.rbProfile) { s.rbOk = d.rbProfile; s.rbOut = []; }
    // Второй уровень (N.tests2) — только при прямо названном диагнозе и перспективной нозологии в перспективном направлении.
    // Решение эксперта 10.10.2026: обследования направления — золотой стандарт и самые чувствительные / специфичные
    // методы для каждой нозологии из списка «Исключить», в порядке списка, без повторов.
    if (d.tests) s.tests = d.tests;
    s.studyEvidence = d.studyEvidence || [];
    // Решение эксперта 12.10.2026: прямо названный диагноз (словами или кодом МКБ-10) не исключается — у него свой блок
    // с обследованиями первой и второй линии; в «Исключить» и в общих обследованиях его нет.
    s.named = d.named || [];
    s.testRefs = d.testRefs || [];
    s.tests2 = d.tests2 || []; s.testLines = !!d.testLines;
    if (s.named.length) {
      s.tests = d.tests || [];
      var nn = [].concat.apply([], s.named.map(function (n) { return n.names || [n.name]; }));
      s.rbOk = s.rbOk.filter(function (x) { return nn.indexOf(x.name) < 0; });
    }
    // Обследования без основания в анкете (видео-ЭЭГ без судорожных приступов, эпилепсии, снохождения) не выдаются и из комплексов.
    if (d.testBan && d.testBan.length) s.tests = s.tests.filter(function (t) { return !d.testBan.some(function (r) { return r.test(t); }); });
    var typ = {};
    if (d.role) {
      var shown = [];
      (d.members || []).forEach(function (m) { var r0 = d.role.get(m.it); if (!r0 || m.it.family) return; shown.push(m.it.spec.label); if (r0 === 'typ') typ[m.it.spec.label] = 1; });
      s.complaints = uniq(shown);
    } else d.complexes.forEach(function (c) { c.members.forEach(function (m) { if (!m.atyp && !m.support) typ[m.it.spec.label] = 1; }); });
    s.typ = typ;
    // Формулировки пациента дословно (для копируемого итога): фрагменты анкеты по каждой показанной жалобе.
    var rawSeen = {}; s.raw = [];
    var rawItems = d.role ? (d.members || []).filter(function (m) { return d.role.get(m.it) && !m.it.family; }).map(function (m) { return m.it; })
      : [].concat.apply([], d.complexes.map(function (c) { return c.members.filter(function (m) { return !m.atyp && !m.support && !m.it.family; }).map(function (m) { return m.it; }); }));
    // Жалобы для плитки и окна направления — тоже дословно из анкеты (решение эксперта 11.10.2026): система ничего не дописывает,
    // названия признаков из базы не показываются. Фрагмент, общий для нескольких признаков, — одной строкой; типичная, если хоть один типичный.
    s.cl = []; var clAt = {};
    rawItems.forEach(function (it) {
      var all = (it.texts || [it.text]).filter(function (t) { return String(t).trim(); });
      var key = all.map(function (t) { return String(t).trim().toLowerCase(); }).join(' | ');
      var isTyp = d.role ? d.role.get(it) === 'typ' : true, note = s.notes[it.spec.label];
      if (clAt[key] !== undefined) { var e = s.cl[clAt[key]]; e.typ = e.typ || isTyp; if (note) e.note = uniq((e.note || []).concat(note)); }
      else if (all.length) { clAt[key] = s.cl.length; s.cl.push({ t: all.join(', '), typ: isTyp, note: note || null }); }
      var parts = all.filter(function (t) { var k = String(t).trim().toLowerCase(); if (!k || rawSeen[k]) return false; rawSeen[k] = 1; return true; });
      if (parts.length) s.raw.push(parts.join(', '));
    });
    // Анамнез — тоже дословно: фрагменты анкеты контекстных записей направления, которых нет среди жалоб.
    var inCl = {}; s.cl.forEach(function (c) { inCl[c.t.toLowerCase()] = 1; });
    s.ctxRaw = [];
    [].concat.apply([], d.complexes.map(function (c) { return c.members; })).forEach(function (m) {
      if (m.it.family || m.it.spec.sig !== 'context') return;
      var t = (m.it.texts || [m.it.text]).filter(Boolean).join(', ');
      if (t && !inCl[t.toLowerCase()] && s.ctxRaw.indexOf(t) < 0) s.ctxRaw.push(t);
    });
    s.cl.sort(function (a, b) { return (b.note ? 1 : 0) - (a.note ? 1 : 0) || (b.typ ? 1 : 0) - (a.typ ? 1 : 0); });
    // Уточнённые врачом жалобы — первыми, чтобы были видны и в плитке.
    s.complaints.sort(function (a, b) { return (s.notes[b] ? 1 : 0) - (s.notes[a] ? 1 : 0); });
    s.signIds = uniq([].concat.apply([], d.complexes.map(function(c){
      return c.members.filter(function(m){return !m.it.family && m.it.s1.keep && m.it.s2 && m.it.s2.keep;}).map(function(m){return m.it.id;});
    })));
    return s;
  }

  // «ст. 21 п. «а» (Д), «б» (В)» — пункты, сгруппированные по статьям; g — номер графы (0 = I).
  function fmtPts(points, g) {
    var by = {}, order = [];
    points.forEach(function (p) { if (!by[p.art]) { by[p.art] = []; order.push(p.art); } by[p.art].push('«' + p.l + '» ' + (g === 'all' ? p.c[1] + ' / ' + p.c[2] : p.c[g])); });
    return order.map(function (a) { return 'ст. ' + a + ' п. ' + by[a].join(', '); }).join('; ');
  }

  // Обследования комплекса: без отсеянных нозологий (testFor) и только при нужном проявлении (testIf: побеление пальцев — капилляроскопия).
  function testsOf(c) {
    var out = (c.hypDropped || []).map(function (x) { return x.name; }), tf = c.def.testFor || {}, ti = c.def.testIf || {};
    return (c.def.tests || []).filter(function (t) { return (!tf[t] || out.indexOf(tf[t]) < 0) && (!ti[t] || c.members.some(function (m) { return ti[t].indexOf(m.it.id) >= 0; })); });
  }
  function dirParts(d) {
    return {
      title: d.title,
      basis: d.agreedBasis || [],
      probs: d.complexes.map(function (c) {
        return { title: c.def.title, hyp: c.hyp, tests: testsOf(c), q: c.def.q,
          complaints: c.members.filter(function (m) { return m.it.spec.sig !== 'context' || m.it.fromNote || m.it.spec.dx || m.it.spec.isNum || m.it.spec.op; }).map(function (m) { return m.it.spec.label; }),
          context: c.members.filter(function (m) { return m.it.spec.sig === 'context' && !m.it.fromNote && !m.it.spec.dx; }).map(function (m) { return m.it.spec.label; }),
          notes: c.members.filter(function (m) { return m.it.notes && m.it.notes.length; }).map(function (m) { return [m.it.spec.label, m.it.notes]; }),
          atyp: c.members.filter(function (m) { return m.atyp; }).map(function (m) { return m.it.spec.label; }) };
      }),
      excl: uniq([].concat.apply([], d.complexes.map(function (c) { return c.hyp; }))),
      // Обследования всех комплексов направления — без повторов (одинаковые с разными уточнениями сливаются).
      tests: Engine.dedupeTests([].concat.apply([], d.complexes.map(function (c) {
        return testsOf(c);
      })), KB.TEST_CANON),
      qs: uniq([].concat.apply([], d.complexes.map(function (c) { return (c.xref || []).map(function (x) { return x.q + ' (' + x.ref + ')'; }); }))),
      complaints: [], context: [],
      rbOk: [].concat.apply([], d.complexes.map(function (c) { return (c.rbCheck || []).filter(function (x) { return x.ok; }); })),
      rbOut: [].concat.apply([], d.complexes.map(function (c) { return c.hypDropped || []; }))
    };
  }

  // Распознанные значимые жалобы без комплекса не должны исчезать из результата.
  function unassignedGroups(r) {
    var groups = {}, order = [], homes = {urin:'urol',maxfac:'dent'};
    r.blocks.forEach(function(b){ b.items.forEach(function(it){
      if(it.dupOf || it.family || !it.s1.keep || !it.s2 || !it.s2.keep || !it.s4 || !it.s4.orphan) return;
      var home = homes[it.spec.home] || it.spec.home;
      if(!groups[home]) { groups[home] = {title:KB.DIRECTIONS[home] || home,items:[]};order.push(home); }
      groups[home].items.push({text:(it.texts || [it.text]).filter(Boolean).join(', '),label:it.spec.label,stage:'требует оценки врача',why:it.s4.why});
    }); });
    return order.map(function(home){return groups[home];});
  }
  function render(r) {
    var f = r.funnel;
    var funnel = '<div class="funnel" aria-label="Фильтрация">' +
      '<span><b>' + f.input + '</b>записей</span><i>→</i><span><b>' + f.s1 + '</b>актуальных</span><i>→</i><span><b>' + f.s2 + '</b>значимых</span><i>→</i>' +
      '<span><b>' + f.complexes + '</b>' + plural(f.complexes, 'комплекс', 'комплекса', 'комплексов').replace(/^\d+ /, '') + '</span><i>→</i>' +
      '<span class="end"><b>' + f.directions + '</b>' + plural(f.directions, 'направление', 'направления', 'направлений').replace(/^\d+ /, '') + '</span>' + (f.contextReview ? '<span class="context-review-count"><b>'+f.contextReview+'</b>требуют уточнения</span>' : '') + '</div>';

    var tags = { 'Противоречие': 'противоречие', 'Актуальность': 'актуальность', 'Направление': 'направление', 'Без комплекса': 'оценить', 'Не распознано': 'не распознано' };
    var general = r.questions.filter(function (q) { return !q.dir; });
    function noteBox(key, ref, label) {
      var n = notes[key] || {};
      return '<details class="qa"' + (n.text ? ' open' : '') + '><summary>Уточнить</summary><div class="qa-body" data-k="' + esc(key) + '" data-ref="' + esc(JSON.stringify(ref || {})) + '" data-label="' + esc(label) + '">' +
        '<textarea rows="2" placeholder="Пояснение врача к жалобе: когда последний раз, как часто, нарушает ли функцию, диагноз…">' + esc(n.text || '') + '</textarea>' +
        '<label class="acc"><input type="checkbox"' + (n.accepted ? ' checked' : '') + '> Принять уточнение</label></div></details>';
    }
    var keys = {};
    var qitems = general.map(function (q) {
      if (q.key) keys[q.key] = 1;
      // Нераспознанные фразы перечисляются дословно, с блоком анкеты и подсказкой медицинского словаря.
      var list = q.list && q.list.length ? '<ul class="unk-list">' + q.list.map(function (u) {
        var b = r.blocks.filter(function (x) { return x.title === u.block; })[0], i = b ? b.unknown.indexOf(u.text) : -1;
        return '<li>«' + esc(u.text) + '» <span class="note">· ' + esc(u.block) + '</span>' + medHint(b && i >= 0 ? (b.unknownMed || [])[i] : null) + '</li>';
      }).join('') + '</ul>' : '';
      return '<li><span class="tag">' + esc(tags[q.type] || q.type) + '</span><div class="qt"><span>' + esc(q.text) + '</span>' + list + (q.key ? noteBox(q.key, q.ref, q.text) : '') + '</div></li>';
    });
    // Ранее принятые уточнения, вопрос по которым после пересмотра снят, остаются в силе и видны здесь.
    Object.keys(notes).forEach(function (k) {
      var n = notes[k]; if (keys[k] || !n.text) return;
      qitems.push('<li class="done"><span class="tag">учтено</span><div class="qt"><span>' + esc(n.label) + '</span>' + noteBox(k, n.ref, n.label) + '</div></li>');
    });
    var changes = lastChanges ? '<div class="revis"><b>Пересмотр выполнен</b> · ' + esc(plural(lastChanges.n, 'уточнение учтено', 'уточнения учтены', 'уточнений учтено')) + (lastChanges.list.length ? '<ul>' + lastChanges.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : ' · перспективность направлений не изменилась') + '</div>' : '';
    var qhtml = (qitems.length ? changes + '<ol class="qs">' + qitems.join('') + '</ol>' +
        '<div class="qa-actions"><span class="note">Учитываются только заполненные поля с отметкой «Принять уточнение»</span><button class="btn primary" type="button" id="revise">Дополнить и отправить на пересмотр</button></div>'
      : changes + '<p class="empty">Противоречий и сомнений нет. Вопросы по каждой проблеме — в итоге ниже.</p>');

    // Подсказка из медицинского словаря: термин и вероятный раздел (направление словарь не создаёт).
    function medHint(terms) {
      if (!terms || !terms.length) return '';
      var main = terms.filter(function (t) { return t.kind !== 'а'; }); if (!main.length) main = terms;
      return ' <span class="medt">· термин: ' + main.slice(0, 4).map(function (t) { return esc(t.term) + ' → ' + esc(lower((KB.DIRECTIONS[t.sec] || t.sec))); }).join('; ') + '</span>';
    }
    var blocks = r.blocks.filter(function (b) { return b.items.length || b.unknown.length || (b.negated && b.negated.length); }).map(function (b) {
      var rows = b.items.map(function (it) {
        var v, why;
        if (!it.s1.keep) { v = '<span class="vd x">убрано · этап 1</span>'; why = it.s1.why; }
        else if (!it.s2.keep) { v = '<span class="vd x">убрано · этап 2</span>'; why = it.s2.why; }
        else if (it.s4 && !it.s4.keep && !it.s4.orphan) { v = '<span class="vd x">убрано · синтез</span>'; why = it.s4.why; }
        else if (it.s4 && it.s4.orphan) { v = '<span class="vd q">оценить</span>'; why = it.s4.why; }
        else { v = '<span class="vd ' + (it.s1.doubt ? 'q' : 'k') + '">' + (it.s1.doubt ? 'оставлено · сомнение' : 'оставлено') + '</span>'; why = (it.s2.kind === 'фактор' ? it.s1.why : it.s2.why) + (it.s4 && it.s4.why ? '; ' + it.s4.why : ''); }
        if (it.notes && it.notes.length) why += ' · уточнение врача: «' + it.notes.join('; ') + '»';
        return '<div class="it"><span class="nm">' + esc(it.spec.label) + (it.amended ? ' <span class="amd">· уточнено врачом</span>' : '') + (it.fromGeneral ? ' <span style="color:var(--faint);font-weight:400">· из общих жалоб</span>' : it.fromFree ? ' <span style="color:var(--faint);font-weight:400">· из свободного текста</span>' : '') + '</span>' + v + '<span class="why">' + esc(why) + '</span></div>';
      }).join('');
      return '<details class="blk"><summary><span class="t">' + esc(b.title) + '</span><span class="flow">' + b.items.length + ' → ' + b.after1.length + ' → ' + b.after2.length + ' → ' + plural(b.complexes.length, 'комплекс', 'комплекса', 'комплексов') + '</span></summary><div class="blk-body">' + rows +
        ((b.negated || []).filter(function (n) { return !n.why; }).length ? '<div class="unk">Отрицает: ' + (b.negated || []).filter(function (n) { return !n.why; }).map(function (n) { return esc(lower(n.label)); }).join(', ') + '</div>' : '') +
        ((b.negated || []).filter(function (n) { return n.why; }).length ? '<div class="unk">Не о пациенте: ' + (b.negated || []).filter(function (n) { return n.why; }).map(function (n) { return '«' + esc(n.text) + '» (' + esc(n.why) + ')'; }).join(', ') + '</div>' : '') +
        (b.unknown.length ? '<div class="unk">Не распознано: ' + b.unknown.map(function (u, i) { return '«' + esc(u) + '»' + medHint((b.unknownMed || [])[i]); }).join(', ') + '</div>' : '') + '</div></details>';
    }).join('');

    var TIER = { 1: 'Перспективное', 2: 'Сомнительно-перспективное', 3: 'Неперспективное' };
    var cards = r.directions.map(function (d, i) {
      var s = dirSummary(d);
      return { kind: 'dir', tier: d.tier, title: s.title, s: s, why: d.tierWhy,
        html: '<div class="tierline t' + d.tier + '"><b>' + TIER[d.tier] + '</b></div>' + cardBody(r, s),
        text: function (n) { return dirText(s, n, TIER[d.tier]); } };
    });
    (r.removed || []).forEach(function (g) {
      cards.push({ kind: 'removed', tier: 3, title: g.title,
        html: '<div class="tierline t3"><b>Неперспективное</b> · жалобы отсеяны фильтрами</div><ul class="rmv">' + g.items.map(function (it) {
          return '<li><span class="nm">' + esc(it.text || it.label) + '</span><span class="g1">' + esc(it.stage) + '</span><span class="why">' + esc(it.why) + '</span></li>'; }).join('') + '</ul>',
        text: function () { return clean(['НЕПЕРСПЕКТИВНО: ' + g.title.toUpperCase()].concat(g.items.map(function (it) { return '   - ' + (it.text || lowerFirst(it.label)) + ' (' + it.why + ')'; })).join('\n')); },
        items: g.items });
    });
    lastCards = cards;
    function tile(c, i) {
      if (c.kind === 'removed') {
        var more = c.items.length - 3;
        return '<button type="button" class="tile t' + c.tier + '" data-i="' + i + '" aria-haspopup="dialog"><span class="tt">' + esc(c.title) + '</span>' +
          '<span class="tp">' + esc(c.items.slice(0, 3).map(function (x) { return x.text || lowerFirst(x.label); }).join('; ')) + (more > 0 ? ' и ещё ' + more : '') + '</span>' +
          '<span class="tm">' + plural(c.items.length, 'отсеянная жалоба', 'отсеянные жалобы', 'отсеянных жалоб') + '</span></button>';
      }
      var s = c.s, arts = artsOf(s), cl = s.cl || s.complaints.map(function (x) { return { t: x }; }), more2 = cl.length - 3;
      var nTests = (s.named || []).reduce(function (n, x) { return n + x.tests1.length + x.tests2.length; }, s.tests.length + (s.tests2||[]).length);
      return '<button type="button" class="tile t' + c.tier + '" data-i="' + i + '" aria-haspopup="dialog"><span class="tt">' + esc(s.title) + '</span>' +
        (s.named || []).map(function (n) { return '<span class="tn">Назван диагноз: ' + esc(namedTitle(n)) + (n.codes.length ? ' · ' + esc(n.codes.map(function (c) { return c.split(' — ')[0]; }).join(', ')) : '') + '</span>'; }).join('') +
        '<span class="tp">' + esc(cl.slice(0, 3).map(function (x) { return x.t; }).join('; ') || 'анамнез и факторы риска') + (more2 > 0 ? ' и ещё ' + more2 : '') + '</span>' +
        '<span class="tm">' + plural(nTests, 'обследование', 'обследования', 'обследований') + (arts.length ? ' · ст. ' + arts.join(', ') : '') + (Object.keys(s.notes).length ? ' · уточнено врачом' : '') + '</span></button>';
    }
    function tierNote(cs) {
      var dn = cs.filter(function (c) { return c.kind !== 'removed'; }).length;
      var rn = cs.reduce(function (n, c) { return n + (c.kind === 'removed' ? c.items.length : 0); }, 0);
      return [dn ? plural(dn, 'направление', 'направления', 'направлений') : '', rn ? plural(rn, 'жалоба', 'жалобы', 'жалоб') + ' отсеяно' : ''].filter(Boolean).join(' · ');
    }
    var finals = [1, 2, 3].map(function (t) {
      var idx = []; cards.forEach(function (c, i) { if (c.tier === t) idx.push(i); });
      if (!idx.length) return '';
      return '<div class="tier"><div class="tier-hd"><span class="tb t' + t + '">' + TIER[t] + '</span><span class="note">' +
        tierNote(idx.map(function (i) { return cards[i]; })) + '</span></div>' +
        '<div class="tiles">' + idx.map(function (i) { return tile(cards[i], i); }).join('') + '</div></div>';
    }).join('');
    finals += '<div class="print-all">' + cards.map(function (c) { return '<article class="dir"><h3>' + esc(c.title) + '</h3>' + c.html + '</article>'; }).join('') + '</div>';
    if (!r.directions.length && !unassignedGroups(r).length && !(r.contextReview||[]).length && !r.screeningFollowup) finals = '<div class="decision"><b>Все жалобы отсеяны фильтром.</b> Ни одна проблема не требует дальнейшей оценки, направления и исследования не назначаются.</div>' + finals;

    out.innerHTML = funnel + V2UI.render(r) +
      (r.screeningFollowup ? '<section class="sec"><div class="sec-hd"><h2>Рекомендация по шкалам</h2></div><p>'+esc(r.screeningFollowup)+'</p></section>' : '') +
      '<details class="sec secd" id="clarify"><summary class="sec-hd"><h2>Требует уточнения</h2><span class="note">' + plural(general.length, 'вопрос', 'вопроса', 'вопросов') + '</span></summary>' + qhtml + '</details>' +
      '<details class="sec secd" id="byblocks"><summary class="sec-hd"><h2>Разбор по блокам анкеты</h2><span class="note">записей → актуальных → значимых → комплексов</span></summary><div class="blocks">' + blocks + '</div></details>' +
      '<section class="sec final"><div class="sec-hd"><h2>Итог: направления и исследования</h2><div class="actions"><button class="btn" type="button" id="show-sum">Показать итог</button><button class="btn primary" type="button" id="copy">Скопировать итог</button>' +
        '</div></div>' + graphsNote() + finals +
        '<div class="decision"><b>Решение о выборе направлений</b> из предоставленного перечня принимает ведущий врач.</div></section>';

    V2UI.bind(out, function(){return Engine.compare(src.value.trim(),KB,activeNotes());});
    editedSummary = null;
    openSummary(false);
    $('copy').addEventListener('click', function () { copyText(currentSummary(), $('copy'), 'Скопировать итог'); });
    $('show-sum').addEventListener('click', function(){openSummary(true);});
    if ($('revise')) $('revise').addEventListener('click', revise);
    [].forEach.call(out.querySelectorAll('.tile'), function (t) { t.addEventListener('click', function () { toggleModal(+t.dataset.i); }); });
  }

  // Содержимое блока направления (в окне поверх страницы и при печати).
  // Окно направления (упрощено по решению эксперта 10.10.2026): оценка, жалобы, обследования, нозологии для исключения.
  function studyItem(test, line, evidence) {
    var entry = (evidence || []).filter(function(row){return row.study===test && row.line===line;})[0];
    if (!entry || !entry.reasons.length) return '<li>'+esc(test)+'</li>';
    var labels=uniq(entry.reasons.map(function(rule){
      var claims=(last && last.structured && last.structured.records)||[];
      var facts=claims.filter(function(c){return rule.records.indexOf(c.id)>=0;}).map(function(c){return c.label;});
      return (rule.profile || rule.reason)+(rule.points.length?' (ст. '+rule.points.join(', ')+')':'')+
        (facts.length?' — '+uniq(facts).join(', '):'');
    }));
    return '<li><details><summary>'+esc(test)+'</summary>'+esc(labels.join('; '))+'</details></li>';
  }
  function cardBody(r, s) {
    var TW = { 1: 'перспективно', 2: 'сомнительно', 3: 'неперспективно' };
    return '<div class="dir-hd"><h3>' + esc(s.title) + '</h3></div>' + namedBlocks(s, TW) +
      '<div class="cols"><div><div class="lbl">Жалобы <span class="lg"><i class="ty"></i>типичные · <i class="at"></i>атипичные</span></div><ul class="cl">' + (s.cl || []).map(function (c) { return '<li class="' + (c.typ ? 'ty' : 'at') + '"><span>' + esc(c.t) + (c.note ? '<span class="note-dr">уточнение врача: ' + esc(c.note.join('; ')) + '</span>' : '') + '</span></li>'; }).join('') + '</ul>' +
        (s.ctxRaw && s.ctxRaw.length ? '<div class="lbl" style="margin-top:12px">Анамнез</div><div class="pc">' + esc(s.ctxRaw.join('; ')) + '</div>' : '') + '</div>' +
      '<div><div class="lbl">' + (s.testLines ? 'Первая линия' : (s.named || []).length ? 'Обследования для исключения' : 'Обследования') + '</div><ul class="tests">' + (s.tests.length || (s.testRefs||[]).length ? '' : (s.named||[]).length?'<li class="none">см. блок названного диагноза</li>':'<li class="none">Определяются при врачебной оценке</li>') + s.tests.map(function (t) { return studyItem(t,1,s.studyEvidence); }).join('') + (s.testRefs||[]).map(function(ref){return '<li>'+esc(testReferenceText(ref))+'</li>';}).join('') + '</ul>' + ((s.tests2||[]).length ? '<div class="lbl">Вторая линия</div><ul class="tests">'+s.tests2.map(function(t){return studyItem(t,2,s.studyEvidence);}).join('')+'</ul>' : '') + '</div></div>' +
      '<div class="excl"><div class="lbl"><span class="xred">Исключить</span></div><ul class="rbl">' +
        s.rbOk.map(function (x) {
          var t = x.dirTier || (x.match && x.match.tier);
          return '<li><span class="nm">' + esc(nosoName(KB.nosoDisplayName(x.name, s.signIds || []))) + '</span>' + (t ? ' <span class="mt"><b class="' + (t === 1 ? 'ok' : t === 3 ? 'no' : '') + '">' + TW[t] + '</b></span>' : '') +
            (x.points.length ? '<span class="g1">' + esc(fmtPts(x.points, 0)) + '</span>' : '') + '</li>';
        }).join('') + '</ul></div>' +
      (s.qs.length ? '<details class="ask"><summary>Уточнить у пациента (' + s.qs.length + ')</summary><ol>' + s.qs.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol></details>' : '');
  }

  // Блок прямо названного диагноза (решение эксперта 12.10.2026): как записан в анкете, код МКБ-10, пункты Расписания с «В» / «Д»,
  // класс последствий, обследования первой и второй линии.
  function namedBlocks(s, TW) {
    return (s.named || []).map(function (n) {
      return '<section class="nb"><div class="nb-hd"><span class="nb-tag">Назван диагноз</span><span class="nb-nm">' + esc(namedTitle(n)) + '</span>' +
          '<span class="mt"><b class="' + (n.tier === 1 ? 'ok' : '') + '">' + TW[n.tier] + '</b></span></div>' +
        '<div class="nb-src">' + n.texts.map(function (t) { return '«' + esc(t) + '»'; }).join('<br>') + '</div>' +
        (n.codes.length ? '<div class="nb-row"><span class="nb-k">МКБ-10</span>' + esc(n.codes.join('; ')) + '</div>' : '') +
        (n.points.length ? '<div class="nb-row"><span class="nb-k">Расписание</span>' + esc(fmtPts(n.points, 0)) + '</div>' : '') +
        '<div class="nb-row"><span class="nb-k">Оценка</span>' + esc(String(n.why).replace(/;\s*типичных:\s*\d+$/, '')) + '</div>' +
        '<div class="nb-tests"><div><div class="lbl">Первая линия</div><ul class="tests">' + n.tests1.map(function (t) { return studyItem(t,1,n.studyEvidence); }).join('') + '</ul></div>' +
        '<div><div class="lbl">Вторая линия</div><ul class="tests">' + (n.tests2.length ? n.tests2.map(function (t) { return studyItem(t,2,n.studyEvidence); }).join('') : '<li class="none">' + (n.tier === 1 ? 'не предусмотрена' : 'только если диагноз перспективен в перспективном направлении') + '</li>') + '</ul></div></div>' +
        (s.id==='rheum'&&rheumatologyStudyReason({id:s.id,named:[n]})?'<p class="note">'+esc(rheumatologyStudyReason({id:s.id,named:[n]}))+'</p>':'')+
        '</section>';
    }).join('');
  }

  // Название блока названного диагноза: болезнь внутри записи (forms), иначе запись базы.
  function namedTitle(n) { return (n.forms && n.forms.length ? n.forms : (n.names || [n.name]).map(nosoName)).join('; '); }

  function artsOf(s) {
    var arts = [];
    (s.named || []).forEach(function (n) { n.points.forEach(function (p) { if (arts.indexOf(p.art) < 0) arts.push(p.art); }); });
    s.rbOk.forEach(function (x) { x.points.forEach(function (p) { if (arts.indexOf(p.art) < 0) arts.push(p.art); }); });
    return arts.sort(function (a, b) { return a - b; });
  }

  // Окно направления поверх страницы: закрывается повторным нажатием на заголовок, кликом по фону, крестиком или Esc.
  // Выделение текста окно не закрывает: клик по фону засчитывается, только если и нажатие, и отпускание были на фоне.
  var modal = $('modal'), mBody = $('m-body'), mTitle = $('m-title'), openIdx = -1, downOnBackdrop = false, lastFocus = null;
  function openModal(i) {
    var c = lastCards[i]; if (!c) return;
    openIdx = i; lastFocus = document.activeElement;
    mTitle.textContent = c.title;
    mBody.innerHTML = c.html;
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    $('m-copy').focus();
  }
  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true; openIdx = -1;
    document.documentElement.classList.remove('modal-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  // Одно редактируемое значение используется панелью и обеими кнопками копирования.
  var editedSummary = null;
  function currentSummary() { return editedSummary !== null ? editedSummary : (last ? summaryText(last) : ''); }
  function hideSummary() {
    $('summary-panel').hidden = true;
    document.body.classList.remove('has-summary');
  }
  function resetSummary() { hideSummary(); editedSummary = null; $('summary-text').value = ''; }
  function openSummary(focus) {
    if (!last) return;
    var ta = $('summary-text');
    if (ta.value !== currentSummary()) ta.value = currentSummary();
    $('summary-panel').hidden = false;
    document.body.classList.add('has-summary');
    if (focus) {
      ta.focus();
      if (window.innerWidth < 1100) $('summary-panel').scrollIntoView({block:'start'});
    }
  }
  $('summary-text').addEventListener('input', function(){editedSummary = this.value;});
  $('summary-copy').addEventListener('click', function(){copyText(currentSummary(), this, 'Скопировать итог');});
  $('summary-hide').addEventListener('click', function(){hideSummary();if ($('show-sum')) $('show-sum').focus();});
  function toggleModal(i) { if (openIdx === i) closeModal(); else openModal(i); }
  modal.addEventListener('mousedown', function (e) { downOnBackdrop = e.target === modal; });
  modal.addEventListener('click', function (e) {
    if (e.target === modal && downOnBackdrop && !String(window.getSelection() || '')) closeModal();
    downOnBackdrop = false;
  });
  mTitle.addEventListener('click', closeModal);
  $('m-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  $('m-copy').addEventListener('click', function () {
    if (openIdx >= 0) copyText(lastCards[openIdx].text(openIdx + 1), $('m-copy'), 'Скопировать');
  });

  // Итог как обычный текст для вставки в документ или мессенджер: нумерация, отступы, дефисы.
  function graphsNote() {
    var g = (window.RB && window.RB.graphs) || {};
    return '<details class="graphs"><summary>Графа I Расписания болезней: кого касается</summary><div class="gbody">' +
      '<p><span class="g1">Графа I</span> ' + esc(g.I || '') + ' <b>Фильтр учитывает только пункты с категорией «В» или «Д» в этой графе.</b></p>' +
      '<details class="g23d"><summary>Графы II и III</summary><p><span class="g1">Графа II</span> ' + esc(g.II || '') + '</p>' +
      '<p><span class="g1">Графа III</span> ' + esc(g.III || '') + '</p></details>' +
      '<p class="src">Источник: ПП РФ № 565, ред. от 24.03.2026. <a href="rb.html" target="_blank" rel="noopener">Открыть Расписание болезней</a></p></div></details>';
  }

  // Копируемый итог: только симптомы, нозологии для исключения, обследования и возможные статьи РБ.
  function artTitle(n) {
    var secs = (window.RB && window.RB.sections) || [];
    for (var i = 0; i < secs.length; i++) for (var j = 0; j < secs[i].articles.length; j++) if (secs[i].articles[j].n === n) {
      var t = secs[i].articles[j].title.replace(/\s*\(.*$/, '');
      if (t.length > 70) t = t.slice(0, 70).replace(/[\s,(]+[^\s,(]*$/, '') + '...';
      return t;
    }
    return '';
  }
  function testReferenceText(ref) { return ref.test+' (назначено также в разделе «'+ref.title+'»)'; }
  function complaintText(text) {
    return String(text).toLowerCase()
      .replace(/[;·•]+|[.!?]+(?=\s|$)/g, ', ')
      .replace(/\s+/g, ' ').replace(/(?:,\s*)+/g, ', ')
      .replace(/^[\s,]+|[\s,]+$/g, '');
  }
  function preparationComplaints(direction) {
    var items = [], texts = [];
    var members = direction.members || [].concat.apply([], direction.complexes.map(function(c) { return c.members; }));
    members.forEach(function(member) {
      var item = member.it;
      if(direction.id==='ortho'&&last&&last.directions.some(function(d){return d.id==='neuro'&&d.tier<3;})&&['numb','paresis','weak_muscle','headache','dizzy','tremor','tics','diplopia','vision'].indexOf(item.id)>=0)return;
      var profiles=(direction.rbProfile||[]).filter(function(profile){return profile.dirTier===direction.tier||profile.named&&profile.dirTier<3;});
      var typical = profiles.length ? profiles.some(function(profile){return (profile.typItems||[]).some(function(mm){return mm.it===item;});}) : direction.role ? direction.role.get(item) === 'typ' : !member.atyp && !member.support;
      if(item.agreed&&item.agreed.direction===direction.id&&item.agreed.tier!==null)typical=true;
      if((item.units||[]).some(function(unit){return (unit.contextDetails||[]).some(function(detail){return detail.direction===direction.id&&profiles.some(function(profile){return (profile.typItems||[]).some(function(mm){return mm.it.id===detail.concept;});});});}))typical=true;
      var background=member.support || item.spec.sig==='context' && !item.spec.dx && !item.spec.noso;
      if (typical && !background && !item.family && items.indexOf(item) < 0) items.push(item);
    });
    items.forEach(function(item) {
      var eligibleUnits=(item.units||[]).filter(function(unit){return (unit.contextExclusions||[]).indexOf(direction.id)<0&&(unit.copyExclusions||[]).indexOf(direction.id)<0&&(!unit.contextOnlyDirections||unit.contextOnlyDirections.indexOf(direction.id)>=0);});
      var eligibleTexts=eligibleUnits.length?[].concat.apply([],eligibleUnits.map(function(unit){return EpisodeBindings.unitTexts(unit,direction.id);})):(item.units||[]).length?[]:(item.texts||[item.text]);
      eligibleTexts.forEach(function(text) {
        var sources = [].concat.apply([], (item.units || []).map(function(unit) {
          return (unit.spans || []).filter(function(span) { return span.text === text; });
        }));
        var position = sources.length ? Math.min.apply(null, sources.map(function(span) { return span.source.start; })) : Infinity;
        texts.push({text:text, start:position});
      });
    });
    texts.sort(function(a,b) { return a.start - b.start; });
    return uniq(texts.map(function(entry) { return complaintText(entry.text); }).filter(Boolean));
  }
  var copySpecialties = {
    cardio:'Кардиология', neuro:'Неврология', pulmo:'Пульмонология',
    gastro:'Гастроэнтерология', surg:'Хирургия', endo:'Эндокринология',
    ent:'Оториноларингология', ophth:'Офтальмология', ortho:'Травматология и ортопедия',
    derm:'Дерматология', infect:'Инфекционные болезни', urol:'Урология и нефрология',
    rheum:'Ревматология', allergy:'Аллергология', dent:'Стоматология',
    vasc:'Сосудистая хирургия', psych:'Психиатрия', hemat:'Гематология',
    onco:'Онкология', tox:'Токсикология'
  };
  var copyDoctors = {
    cardio:'кардиолога', neuro:'невролога', pulmo:'пульмонолога', gastro:'гастроэнтеролога',
    surg:'хирурга', endo:'эндокринолога', ent:'оториноларинголога', ophth:'офтальмолога',
    ortho:'травматолога-ортопеда', derm:'дерматолога', infect:'инфекциониста',
    urol:'уролога или нефролога', rheum:'ревматолога', allergy:'аллерголога',
    dent:'стоматолога', vasc:'сосудистого хирурга', psych:'психиатра',
    hemat:'гематолога', onco:'онколога', tox:'токсиколога'
  };
  function appointmentStudies(s, line) {
    var studies = line===1 ? (s.tests||[]).slice() : (s.tests2||[]).slice();
    (s.named||[]).forEach(function(named){studies=studies.concat(line===1?named.tests1||[]:named.tests2||[]);});
    return normalizedAppointmentStudies(studies);
  }
  function normalizedAppointmentStudies(studies) {
    var list=Engine.dedupeTests(studies,KB.TEST_CANON).filter(function(study){
      return !/^(?:осмотр|консультаци[яи])\s/i.test(study.trim()) || /дерматоскоп/i.test(study) || /^(?:осмотр|консультаци[яи])\s+(?:психиатра|нарколога)(?:$|\s*[(])/i.test(study.trim());
    });
    return Engine.dedupeTests(list.map(function(study){
      return study.replace(/^холтер(?:[- ]экг)?(?=$|\s*[(:—–])/i,'суточное мониторирование ЭКГ (Холтер)');
    }));
  }
  function laboratoryStudy(study) {
    if(/^(?:узи|уздс|уздг|мрт|кт|рентген|эгдс|фгдс|экг|ээг|энмг|осмотр|спирометр|пикфлоу|дерматоскоп)/i.test(study))return false;
    return /(?:^|[\s(,])(?:оак|оам|соэ|срб|ттг|алт|аст|пса|лг|фсг|актг|скф|ачтв|мно|ig[ae gm]|hba1c|hiv|ige|iga|igg|igm)(?=$|[\s),])|hla[- ]?b27|аццп|асл-о|анти-mcv|антинуклеар|анализ|биохими|крови|мочи|антител|антиген|иммуноглоб|пцр|посев|мазок|соскоб|коагул|агрегат|протеинури|альбумин|глюкоз|гемоглоб|ферритин|железо|витамин|липид|холестерин|билирубин|креатинин|мочевин|пролактин|кортизол|тестостерон|альдостерон|натрий|калий|кальций|свободный т[34]|фактор.*св[её]рт|иммунограмм/i.test(study);
  }
  var copyPlanResult=null,copyPlan={};
  function appointmentStudyPlan(result) {
    if(result===copyPlanResult)return copyPlan;
    copyPlanResult=result;copyPlan={};var entries=[];
    result.directions.filter(function(direction){return direction.tier<3;}).forEach(function(direction){
      copyPlan[direction.id]={primary:[],additional:[]};
      var summary=dirSummary(direction);
      [1,2].forEach(function(line){appointmentStudies(summary,line).forEach(function(study){
        entries.push({direction:direction.id,line:line,study:study});
      });});
    });
    var merged=Engine.dedupeTests(entries.map(function(entry){return entry.study;}));
    merged.forEach(function(study){
      var candidates=entries.filter(function(entry){return Engine.dedupeTests([study,entry.study]).length===1;});
      if(!candidates.length)return;
      if(laboratoryStudy(study)){
        Object.keys(copyPlan).forEach(function(direction){
          var own=candidates.filter(function(entry){return entry.direction===direction;});
          if(!own.length)return;
          var primary=own.some(function(entry){return entry.line===1;});
          // Keep each specialty's own panel and conditions when repeating a laboratory test.
          var selected=own.filter(function(entry){return entry.line===(primary?1:2);});
          var labels=Engine.dedupeTests(selected.map(function(entry){return entry.study;}));
          copyPlan[direction][primary?'primary':'additional']=copyPlan[direction][primary?'primary':'additional'].concat(labels);
        });
        return;
      }
      var owner=/холтер|(?:^|[^а-яё])экг|ортостатическ|тилт-тест/i.test(study)?candidates.filter(function(entry){return entry.direction==='cardio';})[0]:null;
      if(!owner&&/^(?:ЭНМГ|ЭМГ|ЭЭГ)|^МРТ.*(?:головного мозга|позвоночник)|брахиоцефальн/i.test(study))owner=candidates.filter(function(entry){return entry.direction==='neuro';})[0];
      owner=owner||candidates[0];
      var primary=candidates.some(function(entry){return entry.line===1;});
      copyPlan[owner.direction][primary?'primary':'additional'].push(study);
    });
    return copyPlan;
  }
  function rheumatologyStudyReason(s) {
    if(s.id!=='rheum')return '';
    var records=(s.named||[]).filter(function(n){return (n.tests2||[]).length&&/системные заболевания соединительной ткани|васкулиты/.test((n.names||[n.name]).join(' '));});
    if(!records.length)return '';
    var sources=uniq([].concat.apply([],records.map(function(n){return n.texts||[];}))),studies=[].concat.apply([],records.map(function(n){return n.tests2||[];})).join(' '),purposes=[];
    if(/двуспиральной|анти-Sm/.test(studies))purposes.push('антитела к ДНК и анти-Sm - уточнение волчаночного профиля');
    if(/АНЦА/.test(studies))purposes.push('АНЦА - уточнение васкулитного профиля');
    if(/С3|С4/.test(studies))purposes.push('С3 и С4 - оценка системы комплемента');
    if(/капилляроскоп/.test(studies))purposes.push('капилляроскопия - оценка микроциркуляции');
    var general=records.some(function(n){return !(n.forms||[]).length;});
    return 'Основание дополнительных исследований: '+sources.map(function(t){return '«'+t+'»';}).join(', ')+'. '+(general?'Применён общий протокол системных заболеваний соединительной ткани и васкулитов. ':'')+(purposes.length?'Цель: '+purposes.join('; ')+'.':'');
  }
  function dirText(s,n) {
    var L=[n+'. '+(copySpecialties[s.id]||s.title),'Жалобы для подготовки к приему:',
      '   Симптомы: '+(s.preparation.join(', ')||'не указаны'),'','Перечень необходимых исследований'];
    var plan=last?appointmentStudyPlan(last)[s.id]:null;
    plan=plan||{primary:appointmentStudies(s,1),additional:appointmentStudies(s,2)};
    plan.primary.forEach(function(study){L.push('   - '+StudyNames.explain(study));});
    if(!plan.primary.length)L.push('   - приём и осмотр '+(copyDoctors[s.id]||'профильного врача'));
    if(plan.additional.length)L.push('   (дополнительно: '+plan.additional.map(StudyNames.explain).join('; ')+')');
    if(plan.additional.length&&rheumatologyStudyReason(s))L.push(rheumatologyStudyReason(s));
    return clean(L.join('\n'));
  }
  function clean(t) { return t.replace(/\u2192/g, '-').replace(/[\u2014\u2013]/g, '-'); }
  function summaryText(r) {
    var d = new Date();
    var date = ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear();
    var L = ['ПОДГОТОВКА К ПРИЕМУ', 'Дата: ' + date];
    if (!r.directions.length && !unassignedGroups(r).length && !(r.contextReview||[]).length && !r.screeningFollowup) L.push('', 'Все жалобы отсеяны фильтром: направления и обследования не назначаются.');
    // Разбиение по перспективности: каждая группа с заголовком и своей нумерацией.
    [[1, 'ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ'], [2, 'СОМНИТЕЛЬНО-ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ']].forEach(function (g) {
      var list = r.directions.filter(function (d) { return d.tier === g[0]; });
      if (!list.length) return;
      L.push('', g[1]);
      list.forEach(function (dir, i) { L.push('', dirText(dirSummary(dir), i + 1)); });
    });
    if(r.screeningFollowup)L.push('', 'РЕКОМЕНДАЦИЯ ПО ШКАЛАМ', r.screeningFollowup);
    return clean(L.join('\n'));
  }

  function copyText(t, btn, label) {
    function done(ok) { btn.textContent = ok ? 'Скопировано' : 'Не удалось скопировать'; setTimeout(function () { btn.textContent = label; }, 1800); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, fallback);
    else fallback();
  }

  function activeNotes() {
    return Object.keys(notes).filter(function (k) { return notes[k].accepted && notes[k].text; }).map(function (k) {
      return { block: notes[k].ref.block, item: notes[k].ref.item, text: notes[k].text };
    });
  }

  // Пересмотр той же анкеты с принятыми уточнениями врача: этапы 1–5 проходят заново.
  function revise() {
    [].forEach.call(out.querySelectorAll('#clarify .qa-body'), function (el) {
      var t = el.querySelector('textarea').value.trim(), ok = el.querySelector('input').checked;
      if (!t && !notes[el.dataset.k]) return;
      notes[el.dataset.k] = { text: t, accepted: ok, ref: JSON.parse(el.dataset.ref || '{}'), label: el.dataset.label };
    });
    var act = activeNotes(), prev = last;
    var r = Engine.run(src.value.trim(), KB, act);
    var TN = { 1: 'перспективное', 2: 'сомнительно-перспективное', 3: 'неперспективное' };
    var was = {}, now = {}, list = [];
    prev.directions.forEach(function (d) { was[d.title] = d.tier; });
    r.directions.forEach(function (d) { now[d.title] = d.tier; });
    r.directions.forEach(function (d) {
      if (!(d.title in was)) list.push(d.title + ': новое направление — ' + TN[d.tier]);
      else if (was[d.title] !== d.tier) list.push(d.title + ': ' + TN[was[d.title]] + ' → ' + TN[d.tier]);
    });
    prev.directions.forEach(function (d) { if (!(d.title in now)) list.push(d.title + ': жалобы отсеяны — направление снято'); });
    lastChanges = { n: act.length, list: list };
    last = r;
    render(r);
    lastChanges = null;
    setStatus('Пересмотр: ' + plural(act.length, 'уточнение учтено', 'уточнения учтены', 'уточнений учтено') + (list.length ? ', изменений перспективности: ' + list.length : ', перспективность не изменилась'));
    $('clarify').scrollIntoView({ block: 'start' });
  }

  function analyze() {
    notes = {}; lastChanges = null;
    var text = src.value.trim();
    if (!text) { resetSummary(); setStatus('Вставьте текст анкеты в поле', true); collapse(false); src.focus(); return; }
    try {
      var r = Engine.run(text, KB);
      last = r;
      if (!r.funnel.recognized) { resetSummary(); out.innerHTML = V2UI.render(r); V2UI.bind(out,function(){return Engine.compare(src.value.trim(),KB,activeNotes());}); setStatus('Активные жалобы не распознаны. Проверьте текст анкеты.', true); collapse(false); return; }
      render(r);
      setStatus('Разобрано: ' + plural(r.funnel.input, 'запись', 'записи', 'записей') + ', ' + plural(r.blocks.length, 'блок', 'блока', 'блоков'));
      if (!r.directions.length) out.querySelectorAll('details.blk').forEach(function (d) { d.open = true; });
      collapse(true);
      out.scrollIntoView({ block: 'start' });
    } catch (e) { resetSummary(); setStatus('Ошибка разбора: ' + e.message, true); collapse(false); }
  }

  function wipe() { closeModal(); resetSummary(); src.value = ''; out.innerHTML = ''; last = null; lastCards = []; notes = {}; lastChanges = null; }

  $('go').addEventListener('click', analyze);
  toggle.addEventListener('click', function () { collapse(false); src.focus(); window.scrollTo({ top: 0 }); });
  $('sample').addEventListener('click', function () { src.value = window.SAMPLE_ANKETA; analyze(); setStatus('Разобран пример — тестовая анкета'); });
  $('clear').addEventListener('click', function () { wipe(); collapse(false); setStatus('Вставьте текст протокола или жалобы в поле'); src.focus(); });
  src.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') analyze(); });
  // Файлы не принимаются; запрещаем также открытие перетащенного файла браузером.
  ['dragover', 'drop'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (e.dataTransfer && (e.dataTransfer.files.length || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0)) e.preventDefault();
    });
  });

  // Не даём браузеру восстановить введённый текст при возврате на страницу.
  window.addEventListener('pageshow', function (e) { if (e.persisted) { wipe(); collapse(false); } });
  window.addEventListener('pagehide', wipe);
  wipe();
  window.ComplaintBoot.ready(APP_BUILD);
})();
