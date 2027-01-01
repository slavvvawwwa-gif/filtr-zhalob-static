(function () {
  var APP_BUILD = 'v4-release-62';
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
  var selectedStudies = Object.create(null), customStudies = Object.create(null);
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
  function selectedDirections(result){
    return result.directions.filter(function(d){return d.tier<3;});
  }
  function dirSummary(d) {
    var s = dirParts(d);
    s.id = d.id;
    s.preparation = preparationComplaints(d);
    if(d.id==='psych'){
      s.scoreLabels=(d.members||[]).filter(function(m){return isPsychScore(m.it);}).map(function(m){return m.it.spec.label;});
    }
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
  function testsOf(c, d) {
    var out = (c.hypDropped || []).map(function (x) { return x.name; }), tf = c.def.testFor || {}, ti = c.def.testIf || {};
    // A test tied to a disease profile is shown only when that profile survived admission;
    // an unconsidered profile is not a reason to expose its whole panel.
    var bans=(d&&d.testBan)||[];
    return (c.def.tests || []).filter(function (t) { return !bans.some(function (re) { return re.test(t); }) && (!tf[t] || (out.indexOf(tf[t]) < 0 && (c.hyp || []).indexOf(tf[t]) >= 0)) && (!ti[t] || c.members.some(function (m) { return ti[t].indexOf(m.it.id) >= 0; })); });
  }
  function dirParts(d) {
    return {
      title: d.title,
      basis: d.agreedBasis || [],
      probs: d.complexes.map(function (c) {
        return { title: c.def.title, hyp: c.hyp, tests: testsOf(c, d), q: c.def.q,
          complaints: c.members.filter(function (m) { return m.it.spec.sig !== 'context' || m.it.fromNote || m.it.spec.dx || m.it.spec.isNum || m.it.spec.op; }).map(function (m) { return m.it.spec.label; }),
          context: c.members.filter(function (m) { return m.it.spec.sig === 'context' && !m.it.fromNote && !m.it.spec.dx; }).map(function (m) { return m.it.spec.label; }),
          notes: c.members.filter(function (m) { return m.it.notes && m.it.notes.length; }).map(function (m) { return [m.it.spec.label, m.it.notes]; }),
          atyp: c.members.filter(function (m) { return m.atyp; }).map(function (m) { return m.it.spec.label; }) };
      }),
      excl: uniq([].concat.apply([], d.complexes.map(function (c) { return c.hyp; }))),
      // Обследования всех комплексов направления — без повторов (одинаковые с разными уточнениями сливаются).
      tests: Engine.dedupeTests([].concat.apply([], d.complexes.map(function (c) {
        return testsOf(c, d);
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
  function medHint(terms) {
    if (!terms || !terms.length) return '';
    var main=terms.filter(function(t){return t.kind!=='а';});
    if(!main.length)main=terms;
    return ' <span class="medt">· термин: '+main.slice(0,4).map(function(t){
      return esc(t.term)+' → '+esc(lower(KB.DIRECTIONS[t.sec]||t.sec));
    }).join('; ')+'</span>';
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

    var TIER = { 1: 'Перспективное', 2: 'Сомнительно-перспективное', 3: 'Неперспективное' };
    var cards = r.directions.map(function (d, i) {
      var s = dirSummary(d);
      return { kind: 'dir', tier: d.tier, title: s.title, s: s, why: d.tierWhy,
        html: '<div class="tierline t' + d.tier + '"><b>' + TIER[d.tier] + '</b></div>' + cardBody(r, s),
        text: function (n) { return dirText(s, n, selectedStudies); } };
    });
    (r.removed || []).forEach(function (g) {
      cards.push({ kind: 'removed', tier: 3, title: g.title,
        html: '<div class="tierline t3"><b>Неперспективное</b> · жалобы отсеяны фильтрами</div><ul class="rmv">' + g.items.map(function (it) {
          return '<li><span class="nm">' + esc(it.text || it.label) + '</span><span class="g1">' + esc(it.stage) + '</span><span class="why">' + esc(it.why) + '</span></li>'; }).join('') + '</ul>',
        text: function () { return copyGrammarText(clean(['НЕПЕРСПЕКТИВНО: ' + g.title.toUpperCase()].concat(g.items.map(function (it) { return '   - ' + (it.text || lowerFirst(it.label)) + ' (' + it.why + ')'; })).join('\n'))); },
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

    out.innerHTML = selectionPanel(r) + funnel + V2UI.render(r) +
      (r.screeningFollowup ? '<section class="sec"><div class="sec-hd"><h2>Рекомендация по шкалам</h2></div><p>'+esc(r.screeningFollowup)+'</p></section>' : '') +
      '<details class="sec secd" id="clarify"><summary class="sec-hd"><h2>Требует уточнения</h2><span class="note">' + plural(general.length, 'вопрос', 'вопроса', 'вопросов') + '</span></summary>' + qhtml + '</details>' +
      '<section class="sec final"><div class="sec-hd"><h2>Итог: направления и исследования</h2><div class="actions"><button class="btn" type="button" id="show-sum">Показать итог</button><button class="btn primary" type="button" id="copy">Скопировать итог</button>' +
        '</div></div>' + graphsNote() + finals +
        '<div class="decision"><b>Решение о выборе направлений</b> из предоставленного перечня принимает ведущий врач.</div></section>';

    V2UI.bind(out, function(){return Engine.compare(src.value.trim(),KB,activeNotes());});
    clearEditHistory();
    editedSummary = null;
    hideSummary();
    bindSelectionPanel();
    $('copy').addEventListener('click', function () { copyText(currentSummary(), $('copy'), 'Скопировать итог'); });
    $('show-sum').addEventListener('click', function(){openSummary(true);});
    if ($('revise')) $('revise').addEventListener('click', revise);
    [].forEach.call(out.querySelectorAll('.tile'), function (t) { t.addEventListener('click', function () { toggleModal(+t.dataset.i); }); });
  }

  // Содержимое блока направления (в окне поверх страницы и при печати).
  // Окно направления (упрощено по решению эксперта 10.10.2026): оценка, жалобы, обследования, нозологии для исключения.
  function studyItem(test, line, evidence) {
    var entry = (evidence || []).filter(function(row){return row.study===test && row.line===line;})[0];
    if (!entry || !entry.reasons.length) return '<li>'+esc(StudyNames.capitalize(test))+'</li>';
    var labels=uniq(entry.reasons.map(function(rule){
      var claims=(last && last.structured && last.structured.records)||[];
      var facts=claims.filter(function(c){return rule.records.indexOf(c.id)>=0;}).map(function(c){return c.label;});
      return (rule.profile || rule.reason)+(rule.points.length?' (ст. '+rule.points.join(', ')+')':'')+
        (facts.length?' — '+uniq(facts).join(', '):'');
    }));
    return '<li><details><summary>'+esc(StudyNames.capitalize(test))+'</summary>'+esc(labels.join('; '))+'</details></li>';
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
          return '<li><span class="nm">' + esc(nosoName(KB.nosoDisplayName(x.name, s.signIds || [], x.texts || []))) + '</span>' + (t ? ' <span class="mt"><b class="' + (t === 1 ? 'ok' : t === 3 ? 'no' : '') + '">' + TW[t] + '</b></span>' : '') +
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
        '<div class="nb-row"><span class="nb-k">Оценка</span>' + esc(namedReason(n)) + '</div>' +
        '<div class="nb-tests"><div><div class="lbl">Первая линия</div><ul class="tests">' + n.tests1.map(function (t) { return studyItem(t,1,n.studyEvidence); }).join('') + '</ul></div>' +
        '<div><div class="lbl">Вторая линия</div><ul class="tests">' + (n.tests2.length ? n.tests2.map(function (t) { return studyItem(t,2,n.studyEvidence); }).join('') : '<li class="none">' + (n.tier === 1 ? 'не предусмотрена' : 'только если диагноз перспективен в перспективном направлении') + '</li>') + '</ul></div></div>' +
        (s.id==='rheum'&&rheumatologyStudyReason({id:s.id,named:[n]})?'<p class="note">'+esc(rheumatologyStudyReason({id:s.id,named:[n]}))+'</p>':'')+
        '</section>';
    }).join('');
  }

  // Название блока названного диагноза: болезнь внутри записи (forms), иначе запись базы.
  function namedTitle(n) { var forms=n.forms||[],source=(n.texts||[]).join(' ');if(forms.indexOf('хронический панкреатит')>=0&&!/хроническ[а-яё]*\s+панкреатит/i.test(source)){forms=forms.filter(function(f){return f!=='хронический панкреатит';});if(forms.indexOf('панкреатит')<0)forms.push('панкреатит');}if(forms.indexOf('системная склеродермия')>=0||forms.indexOf('склеротрофический лихен')>=0&&/склеродерми[яи]\s*[-—–:]\s*склеротрофическ/i.test(source))forms=forms.filter(function(f){return f!=='склеродермия';});return (forms.length ? forms : (n.names || [n.name]).map(nosoName)).join('; '); }
  function namedReason(n) { var why=String(n.why).replace(/;\s*типичных:\s*\d+$/, '');if(!n.forms||!n.forms.length)return why;return why.split(n.name).join(namedTitle(n)).replace(/назван диагноз\s*\([^)]*\)/i,'назван диагноз ('+namedTitle(n)+')'); }

  function studySchedule(s) {
    var points=[],seen=new Set();
    s.named.concat(s.rbOk).forEach(function(profile){
      (profile.points||[]).forEach(function(p){
        var key=JSON.stringify([p.art,p.l,p.c[0]]);
        if(seen.has(key))return;
        seen.add(key);
        points.push(p);
      });
    });
    if(!points.length)return '';
    return '<p class="study-schedule">Расписание болезней · '+esc(fmtPts(points,0))+'</p>';
  }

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
  // Positions are recorded during generation, before the doctor edits any text.
  // A direction can occupy two different positions even when complaints coincide.
  var editedSummary=null, summaryRanges=[], generatedExtras='';
  function currentSummary(){return editedSummary===null?'':editedSummary;}
  function replacePart(text,start,end,value,owner){
    var delta=value.length-(end-start);
    summaryRanges=summaryRanges.filter(function(part){
      if(part===owner)part.end+=delta;
      else if(part.start>=end){part.start+=delta;part.end+=delta;}
      else if(part.end>start)return false; // A whole section was removed by hand.
      return true;
    });
    return text.slice(0,start)+value+text.slice(end);
  }
  function changeComplaint(source,value){
    var shift=0;
    summaryRanges.filter(function(part){return part.id===source.id&&part.kind!=='studies';}).forEach(function(part){
      if(part!==source&&part.start<source.start)shift+=value.length-(part.end-part.start);
      editedSummary=replacePart(editedSummary,part.start,part.end,value,part);
    });
    return shift;
  }
  function updateEditedStudies(){
    var fresh=[],next=summaryText(last,selectedStudies,fresh);
    summaryRanges.filter(function(part){return part.kind==='studies';}).forEach(function(part){
      var match=fresh.find(function(item){return item.kind==='studies'&&item.id===part.id;});
      if(!match)return;
      var list=next.slice(match.start,match.end);
      if(part.original===list)return;
      if(editedSummary.slice(part.start,part.end)===part.original){
        editedSummary=replacePart(editedSummary,part.start,part.end,list,part);
      }
      part.original=list;
    });
    var at=next.indexOf('\n\n'+psychHeading);
    var extras=at<0?'':next.slice(at);
    if(generatedExtras===extras)return;
    var old=editedSummary.lastIndexOf(generatedExtras);
    if(generatedExtras&&old>=0){
      editedSummary=replacePart(editedSummary,old,old+generatedExtras.length,extras,null);
    }else if(!editedSummary.includes(psychHeading))editedSummary+=extras;
    generatedExtras=extras;
  }
  function sizeComplaint(box){
    if(!box.getClientRects().length)return;
    var scroll=box.scrollTop;
    box.style.height='auto';
    box.style.height=(box.scrollHeight+box.offsetHeight-box.clientHeight)+'px';
    box.scrollTop=scroll;
  }
  function updateCards(){
    out.querySelectorAll('textarea.study-complaints').forEach(function(box){
      var range=summaryRanges.find(function(part){return part.kind==='complaint'&&part.id===box.dataset.complaint;});
      if(!range)return;
      var value=editedSummary.slice(range.start,range.end);
      if(box.value!==value)box.value=value;
      sizeComplaint(box);
    });
  }
  function syncEditors(source,caret){
    var rich=$('v4-text'),plain=$('summary-text');
    if(rich!==source||rich.innerText!==editedSummary){
      var scroll=rich.scrollTop;
      setRichSummary(rich,editedSummary);
      if(rich===source&&caret!=null){
        // summaryHtml renders one sibling per line, separated by a single BR.
        var lines=editedSummary.slice(0,caret).split('\n');
        var node=rich.firstChild,row=lines.length-1;
        while(node&&row){
          if(node.nodeName==='BR')row--;
          node=node.nextSibling;
        }
        var offset=lines[lines.length-1].length;
        if(node&&node.nodeName==='STRONG')node=node.firstChild;
        if(node&&node.nodeType===3)window.getSelection().collapse(node,Math.min(offset,node.length));
        else window.getSelection().collapse(rich,node?Array.prototype.indexOf.call(rich.childNodes,node):rich.childNodes.length);
      }
      rich.scrollTop=scroll;
    }
    if(plain!==source)plain.value=editedSummary;
    else if(plain.value!==editedSummary){plain.value=editedSummary;plain.setSelectionRange(caret,caret);}
    updateCards();
  }
  function editorCaret(field){
    if(field===$('summary-text'))return field.selectionEnd;
    var selection=window.getSelection();
    if(!selection.rangeCount||!field.contains(selection.focusNode))return null;
    var prefix=document.createRange();
    prefix.selectNodeContents(field);
    prefix.setEnd(selection.focusNode,selection.focusOffset);
    var fragment=prefix.cloneContents();
    // Enter sometimes inserts a DIV. In that case the rendered newline count
    // is more reliable than the number of BRs in the browser's markup.
    if(fragment.querySelector('div,p'))return null;
    return fragment.textContent.length+fragment.querySelectorAll('br').length;
  }
  function editReport(field,value){
    var before=editedSummary;
    if(before===value)return;
    var start=0,end=before.length,tail=value.length;
    var caret=editorCaret(field);
    // Newlines typed at the end of a complaint belong to it, before the blank separator.
    while(end>0&&tail>0&&before[end-1]===value[tail-1]){end--;tail--;}
    // Keep the actual insertion point even if punctuation matches the suffix.
    while(start<end&&start<tail&&before[start]===value[start])start++;
    var part=summaryRanges.find(function(item){
      if(item.end<end)return false;
      if(item.start<=start)return true;
      // Selecting a whole complaint line may include its indentation.
      return item.kind==='complaint'&&end>=item.start&&/^ *$/.test(before.slice(start,item.start));
    });
    var shift=0;
    if(part&&start<part.start){shift=part.start-start;start=part.start;}
    if(part&&part.kind!=='studies'){
      var complaint=before.slice(part.start,start)+value.slice(start,tail)+before.slice(end,part.end);
      shift+=changeComplaint(part,complaint);
    }else{
      editedSummary=replacePart(before,start,end,value.slice(start,tail),part);
    }
    if(field!==$('v4-text')||editedSummary!==value)syncEditors(field,(caret===null?tail:caret)+shift);
    else if(!$('summary-panel').hidden)$('summary-text').value=value;
    rememberEdit(false);
  }
  function hideSummary() {
    $('summary-panel').hidden = true;
    document.body.classList.remove('has-summary');
  }
  function resetSummary() { clearEditHistory(); hideSummary(); editedSummary = null; $('summary-text').value = ''; }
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
  $('summary-text').addEventListener('input', function(){editReport(this,this.value);});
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
  function testReferenceText(ref) { return StudyNames.explain(ref.test); }
  function complaintText(text) {
    // Форматируем только вывод. Числа, время и регистр сокращений сохраняем.
    var t = copyGrammarText(String(text))
      .replace(/\s+/g, ' ').replace(/\s+([,;:.!?])/g, '$1')
      .replace(/(\d):\s*(?=\d)/g, '$1:')
      .replace(/([,.:])(?=[^\s\d.,!?])/g, '$1 ')
      .replace(/(?:,\s*){2,}/g, ', ')
      .replace(/^[\s,;:.·•]+|[\s,;:·•]+$/g, '');
    if (!t) return '';
    return t.split(/\s*(?:[;·•]+|:(?!\d))\s*/).filter(Boolean).map(function(part) {
      var sentence = part.replace(/(^|[.!?]+\s+)([«"“(]*)([а-яёa-z])/gi, function(match, boundary, quote, letter, index) {
        if (boundary && /(?:^|\s)(?:т|г|ул|ст|им|см|мм|рт|мин|ч|напр)$/i.test(part.slice(0,index))) return match;
        return boundary + quote + letter.toUpperCase();
      });
      return /[.!?]$/.test(sentence) ? sentence : sentence + '.';
    }).join(' ');
  }
  function complaintParagraph(entries) {
    return uniq((entries || []).map(complaintText).filter(Boolean)).join(' ');
  }
  function preparationText(s) {
    if (s.preparation.length) return s.preparation.join(' ');
    if ((s.named||[]).length) return complaintParagraph(s.named.map(namedTitle));
    return '';
  }
  // Не переносим результаты скрининга в редактируемые жалобы и итог.
  function isPsychScore(item) {
    return /^num_(?:spin|gad|hads_[ad])$/.test(item.spec.numOf || '');
  }
  function psychComplaint(text) {
    // В одной строке могут быть и жалоба с длительностью, и результат шкалы.
    return text.replace(/(?:^|[\s,;.(])(?:шкала\s+)?(?:spin|gad\s*-?\s*7|hads\s*(?:\(\s*[тд]\s*\)|[- ]\s*(?:тревога|депрессия)))\s*[:–-]?\s*\d{1,2}(?!\d)(?:\s*балл(?:а|ов)?)?\)?/gi,' ')
      .replace(/^\s*[,;:.]+\s*|\s*[,;:]+\s*$/g,'').trim();
  }
  function preparationComplaints(direction) {
    var items = [], texts = [];
    var members = direction.members || [].concat.apply([], direction.complexes.map(function(c) { return c.members; }));
    members.forEach(function(member) {
      var item = member.it;
      if(direction.id==='psych' && isPsychScore(item))return;
      if(direction.id==='ortho'&&last&&last.directions.some(function(d){return d.id==='neuro'&&d.tier<3;})&&['numb','paresis','weak_muscle','headache','dizzy','tremor','tics','diplopia','vision'].indexOf(item.id)>=0)return;
      var profiles=(direction.rbProfile||[]).filter(function(profile){return profile.dirTier===direction.tier||profile.named&&profile.dirTier<3;});
      var typical = profiles.length ? profiles.some(function(profile){return (profile.typItems||[]).some(function(mm){return mm.it===item;});}) : direction.role ? direction.role.get(item) === 'typ' : !member.atyp && !member.support;
      if(item.agreed&&item.agreed.direction===direction.id&&item.agreed.tier!==null)typical=true;
      if((item.units||[]).some(function(unit){return (unit.contextDetails||[]).some(function(detail){return detail.direction===direction.id&&profiles.some(function(profile){return (profile.typItems||[]).some(function(mm){return mm.it.id===detail.concept;});});});}))typical=true;
      var background=member.support || item.spec.sig==='context' && !item.spec.dx && !item.spec.noso;
      // Уточнение о длительности приступа может изменить профиль, но самостоятельная
      // жалоба на головную боль остаётся у невролога при наличии в его карточке.
      if(direction.id==='neuro' && item.id==='headache' && item.s1 && item.s1.keep && !member.support)typical=true;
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
    return uniq(texts.map(function(entry) { return complaintText(direction.id==='psych' ? psychComplaint(entry.text) : entry.text); }).filter(Boolean));
  }
  var copySpecialties = {
    cardio:'Кардиолог', neuro:'Невролог', pulmo:'Пульмонолог',
    gastro:'Гастроэнтеролог', surg:'Хирург', endo:'Эндокринолог',
    ent:'Оториноларинголог', ophth:'Офтальмолог', ortho:'Травматолог-ортопед',
    derm:'Дерматолог', infect:'Инфекционист', urol:'Уролог / нефролог',
    rheum:'Ревматолог', allergy:'Аллерголог', dent:'Стоматолог',
    vasc:'Сосудистый хирург', psych:'Психиатр', hemat:'Гематолог',
    onco:'Онколог'
  };
  var copyReferralTo = {
    cardio:'кардиологу', neuro:'неврологу', pulmo:'пульмонологу',
    gastro:'гастроэнтерологу', surg:'хирургу', endo:'эндокринологу',
    ent:'оториноларингологу', ophth:'офтальмологу', ortho:'травматологу-ортопеду',
    derm:'дерматологу', infect:'инфекционисту', urol:'урологу или нефрологу',
    rheum:'ревматологу', allergy:'аллергологу', dent:'стоматологу',
    vasc:'сосудистому хирургу', psych:'психиатру', hemat:'гематологу',
    onco:'онкологу'
  };
  var copyDoctors = {
    cardio:'кардиолога', neuro:'невролога', pulmo:'пульмонолога', gastro:'гастроэнтеролога',
    surg:'хирурга', endo:'эндокринолога', ent:'оториноларинголога', ophth:'офтальмолога',
    ortho:'травматолога-ортопеда', derm:'дерматолога', infect:'инфекциониста',
    urol:'уролога или нефролога', rheum:'ревматолога', allergy:'аллерголога',
    dent:'стоматолога', vasc:'сосудистого хирурга', psych:'психиатра',
    hemat:'гематолога', onco:'онколога'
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
  function appointmentStudyLine(summary,study,line) {
    if(line!==1)return line;
    if(/(?:^|[^a-z])NT[-\s]?proBNP(?![a-z])|N[-\s]?концевой\s+фрагмент\s+предшественника\s+натрийуретического\s+пептида/i.test(study))return 2;
    if(/активн[а-яё]*\s+ортостатическ[а-яё]*\s+проб/i.test(study))return 2;
    if(summary.id!=='cardio')return line;
    if(/^(?:ОАМ(?=$|[\s(:])|общий\s+анализ\s+мочи|(?:расч[её]т(?:ная)?\s+)?СКФ(?=$|[\s(:])|скорость\s+клубочковой\s+фильтрации|креатинин(?=$|[\s(:]))/i.test(study))return 2;
    var secondary='симптоматическая (вторичная) гипертензия';
    var evidence=(summary.studyEvidence||[]).slice();
    (summary.named||[]).forEach(function(n){evidence=evidence.concat(n.studyEvidence||[]);});
    function matches(list){return normalizedAppointmentStudies(list).some(function(part){return Engine.dedupeTests([part,study]).length===1;});}
    var reasons=[];
    evidence.filter(function(row){return row.line===1&&matches([row.study]);}).forEach(function(row){reasons=reasons.concat((row.reasons||[]).filter(function(reason){return matches(reason.studies||[row.study]);}));});
    var fromSecondary=reasons.some(function(r){return r.profile===secondary;});
    var independentlyPrimary=reasons.some(function(r){return r.profile!==secondary;});
    return fromSecondary&&!independentlyPrimary?2:line;
  }
  function laboratoryStudy(study) {
    if(/^(?:узи|уздс|уздг|мрт|кт|рентген|эгдс|фгдс|экг|ээг|энмг|осмотр|спирометр|пикфлоу|дерматоскоп)/i.test(study))return false;
    return /(?:^|[\s(,])(?:оак|оам|соэ|срб|ттг|алт|аст|пса|лг|фсг|актг|скф|ачтв|мно|ig[ae gm]|hba1c|hiv|ige|iga|igg|igm)(?=$|[\s),])|hla[- ]?b27|аццп|асл-о|анти-mcv|антинуклеар|анализ|биохими|крови|мочи|антител|антиген|иммуноглоб|пцр|посев|мазок|соскоб|коагул|агрегат|протеинури|альбумин|глюкоз|гемоглоб|ферритин|железо|витамин|липид|холестерин|билирубин|креатинин|мочевин|пролактин|ренин|кортизол|тестостерон|альдостерон|натрий|калий|кальций|свободный т[34]|фактор.*св[её]рт|иммунограмм/i.test(study);
  }
  var copyPlanResult=null,copyPlan={};
  function appointmentStudyPlan(result) {
    if(result===copyPlanResult)return copyPlan;
    copyPlanResult=result;
    copyPlan={};
    result.directions.filter(function(d){return d.tier<3;}).forEach(function(d){
      var summary=dirSummary(d),plan={primary:[],additional:[]};
      [1,2].forEach(function(line){
        var entries=(line===1?summary.tests:summary.tests2).slice();
        summary.named.forEach(function(n){entries=entries.concat((line===1?n.tests1:n.tests2)||[]);});
        entries.forEach(function(entry){
          normalizedAppointmentStudies([entry]).forEach(function(study){
            if(!Engine.studyBelongs(d.id,study))return;
            var target=appointmentStudyLine(summary,study,line)===1?'primary':'additional';
            plan[target].push(study);
          });
        });
      });
      if(d.id==='psych'){
        plan.primary=psychStudyList(plan.primary);
        plan.additional=psychStudyList(plan.additional);
        if(result.psychiatricScreening&&result.psychiatricScreening.kind==='consultation'){
          plan.primary.push(psychiatristVisit);
        }
      }
      copyPlan[d.id]=plan;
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
  function directionComplaint(s){
    var complaints=s.complaints;
    if(s.id==='psych'){
      complaints=complaints.filter(function(label){return s.scoreLabels.indexOf(label)<0;});
    }
    return preparationText(s)||complaintParagraph(complaints)||'Жалобы не указаны.';
  }
  function dirText(s,n,selection,extras,track) {
    var copySymptoms=copyGrammarText(clean(directionComplaint(s)));
    var prefix=n+'. '+(copySpecialties[s.id]||s.title)+'\nЖалобы для подготовки к приему:\n   ';
    var middle='\n\nВыбранные исследования\n';
    var L=[];
    var plan=last?(selection?selectableStudyPlan(last):appointmentStudyPlan(last))[s.id]:null;
    plan=plan||{primary:appointmentStudies(s,1),additional:appointmentStudies(s,2)};
    var selected=selection?selectedForDirection(s.id,plan,selection):plan;
    var written=0;
    ['primary','additional'].forEach(function(line){
      var studies=selected[line];
      if(s.id==='psych' && extras){
        studies=studies.filter(function(study){
          if(studyGroupType(study,'psych')!=='Другие исследования')return true;
          extras.push(study);
          return false;
        });
      }
      if(line==='additional'&&studies.length)L.push('','Вторая линия:');
      studyCopyLines(studies,s.id).forEach(function(study){
        L.push('   - '+StudyNames.explain(study));
        written++;
      });
    });
    if(!written)L.push('   Не выбраны.');
    if(selected.additional.length&&rheumatologyStudyReason(s))L.push(rheumatologyStudyReason(s));
    var studiesText=copyGrammarText(clean(L.join('\n')));
    if(track){
      var end=prefix.length+copySymptoms.length;
      track('complaint',s.id,prefix.length,end);
      track('studies',s.id,end+middle.length,end+middle.length+studiesText.length);
    }else{
      var part=summaryRanges.find(function(item){return item.kind==='complaint'&&item.id===s.id;});
      if(part)copySymptoms=editedSummary.slice(part.start,part.end);
    }
    return prefix+copySymptoms+middle+studiesText;
  }
  function factorNumber(study) {
    var match=/^активность фактора св[её]ртывания\s+([IVX]+)$/i.exec(study);
    return match?match[1].toUpperCase():null;
  }
  var factorOrder=['I','II','V','VII','VIII','IX','X','XI','XII','XIII'];
  function sortFactors(a,b){return factorOrder.indexOf(a)-factorOrder.indexOf(b);}
  function studyCopyLines(studies,id) {
    var factors=studies.map(factorNumber).filter(Boolean).sort(sortFactors),written=false,lines=[];
    var ordered=[];
    orderedStudyTypes(studies.map(function(study){return {study:study};}),id).forEach(function(section){
      section.families.forEach(function(family){
        family.forEach(function(item){ordered.push(item.study);});
      });
    });
    ordered.forEach(function(study){
      if(!factorNumber(study)){lines.push(study);return;}
      if(written)return;
      written=true;
      lines.push('Активность '+(factors.length===1?'фактора':'факторов')+' свёртывания '+factors.join(', '));
    });
    return lines;
  }
  function clean(t) { return t.replace(/\u2192/g, '-').replace(/[\u2014\u2013]/g, '-'); }
  function copyGrammarText(text) {
    return String(text)
      .replace(/[ \t]+,/g, ',').replace(/,[ \t]*([,;:.!?])/g, '$1')
      .replace(/они заметят\s+что,\s*я/gi, 'они заметят, что я')
      .replace(/запоры\s+сменяются,\s*поносами/gi, 'запоры сменяются поносами')
      .replace(/(боль усиливается при наклонах,\s*поворотах),\s*тела/gi, '$1 тела')
      .replace(/(увеличение интенсивности боли в суставах),\s*во время физической нагрузки/gi, '$1 во время физической нагрузки')
      .replace(/(увеличение интенсивности боли в стопах),\s*в положении стоя/gi, '$1 в положении стоя')
      .replace(/по позвоночнику,\s*при наклоне головы вперед/gi, 'по позвоночнику при наклоне головы вперед')
      .replace(/избегание выступления на публике,\s*общение с новыми людьми/gi, 'избегание выступления на публике и общения с новыми людьми')
      .replace(/связанны с пугающими мыслями/gi, 'связаны с пугающими мыслями')
      .replace(/несекомых/gi, 'насекомых')
      .replace(/местках/gi, 'местах')
      .replace(/чем\s*-\s*то/gi, 'чем-то')
      .replace(/что\s+то(?=\s+(?:ужасное|похожее|мешает|не так))/gi, 'что-то')
      .replace(/(быстро бьется сердце\s*-\s*у меня сердечный приступ),\s*у меня/gi, '$1; у меня')
      .replace(/ничего не получается хорошо,\s*в конце концов/gi, 'ничего не получается хорошо; в конце концов')
      .replace(/проявления спонтанны,\s*нет привязки к триггеру/gi, 'проявления спонтанны; нет привязки к триггеру')
      .replace(/(усиливается в положении лежа),\s*или при наклонах/gi, '$1 или при наклонах')
      .replace(/повторяющиеся мысли о собственном страдании,\s*я/gi, 'повторяющиеся мысли о собственном страдании: я')
      .replace(/(я что-то не сделал),\s*я чем-то заражусь,\s*я сделаю ошибку,\s*у меня есть/gi, '$1; я чем-то заражусь; я сделаю ошибку; у меня есть')
      .replace(/и т\.п\.?/gi, 'и т. п.');
  }
  var chemistryTitle='Биохимический анализ крови';
  var chemistryGroups=[
    ['Белки и обмен веществ',['Общий белок','Альбумин','Глюкоза','Мочевая кислота','Креатинин','Мочевина','Цистатин C']],
    ['Печень и поджелудочная железа',['АЛТ','АСТ','ГГТ','Щелочная фосфатаза','Билирубин общий','Билирубин прямой','Билирубин непрямой','Жёлчные кислоты','Амилаза общая','Амилаза панкреатическая','Липаза']],
    ['Липидный обмен',['Холестерин общий','Холестерин ЛПНП','Холестерин ЛПВП','Триглицериды','Аполипопротеин A1','Аполипопротеин B','Липопротеин (а)']],
    ['Обмен железа',['Железо сыворотки','Ферритин','Трансферрин','ОЖСС','Насыщение трансферрина железом']],
    ['Другие показатели',['С-реактивный белок','ЛДГ','Креатинкиназа','Холинэстераза','Церулоплазмин','Гомоцистеин']]
  ];
  var electrolyteTitle='Электролиты крови';
  var electrolyteGroups=[
    ['Электролиты',['Натрий','Калий','Хлориды','Бикарбонат']],
    ['Минеральный обмен',['Магний','Кальций общий','Кальций ионизированный','Фосфор неорганический']]
  ];
  var labProfiles=new Set(['gastro','urol','cardio','endo','rheum','hemat','infect','onco','derm']);
  var labAliases={
    'натрий сыворотки':'Натрий','калий сыворотки':'Калий','хлор':'Хлориды','хлор крови':'Хлориды',
    'фосфор крови':'Фосфор неорганический','фосфаты':'Фосфор неорганический','магний сыворотки':'Магний',
    'общий кальций':'Кальций общий','ионизированный кальций':'Кальций ионизированный',
    'мочевая кислота крови':'Мочевая кислота',
    'alt':'АЛТ','ast':'АСТ','фосфор':'Фосфор неорганический','альбумин крови':'Альбумин','магний крови':'Магний',
    'калий крови':'Калий','натрий крови':'Натрий','кальций крови':'Кальций общий',
    'кальций':'Кальций общий','глюкоза крови':'Глюкоза','билирубин':'Билирубин общий',
    'амилаза':'Амилаза общая','щф':'Щелочная фосфатаза','сывороточное железо':'Железо сыворотки',
    'срб':'С-реактивный белок','креатинкиназа (кфк)':'Креатинкиназа',
    'кальций общий и ионизированный':'Кальций общий и ионизированный',
    'билирубин с фракциями':'Билирубин с фракциями','билирубин общий и непрямой':'Билирубин общий и непрямой',
    'глюкоза плазмы натощак':'Глюкоза плазмы натощак','липидный профиль':'Липидный профиль',
    'ионизированный кальций (фактор iv)':'Ионизированный кальций (фактор IV)'
  };
  chemistryGroups.concat(electrolyteGroups).forEach(function(group){
    group[1].forEach(function(label){labAliases[label.toLowerCase()]=label;});
  });
  // Match whole names only: urine, CSF, calculated GFR and specialised tests stay separate.
  function labName(name){
    var key=name.trim().toLowerCase().replace(/ё/g,'е')
      .replace(/^анализ крови на /,'')
      .replace(/^(натрий|калий|магний|кальций|фосфор|хлориды|хлор|кальций общий|кальций ионизированный|фосфор неорганический) (?:крови|в крови|в сыворотке крови|в плазме крови|сыворотки)$/,'$1');
    if(/^(биохимия крови|биохимический анализ крови)$/.test(key))return chemistryTitle;
    if(/^(электролиты( крови)?|анализ крови на электролиты)$/.test(key))return electrolyteTitle;
    return Object.prototype.hasOwnProperty.call(labAliases,key)?labAliases[key]:null;
  }
  var labPanels=[
    {title:chemistryTitle,groups:chemistryGroups},
    {title:electrolyteTitle,groups:electrolyteGroups}
  ];
  function labPanelFor(name){
    if(!name)return null;
    if(name===electrolyteTitle||/^(?:Кальций |Ионизированный кальций)/.test(name))return labPanels[1];
    if(electrolyteGroups.some(function(group){return group[1].includes(name);}))return labPanels[1];
    return labPanels[0];
  }
  // Extra profiles get an unchecked panel. Only original orders are preselected.
  // Older catalogues store some electrolyte selections as one comma-separated label.
  function labMembers(study){
    var name=labName(study);
    if(name==='Кальций общий и ионизированный')return ['Кальций общий','Кальций ионизированный'];
    if(name==='Билирубин общий и непрямой')return ['Билирубин общий','Билирубин непрямой'];
    if(name)return [name];
    var parts=study.split(/,\s*| и /i).map(labName);
    if(parts.length>1&&parts.every(function(n){return labPanelFor(n)===labPanels[1];}))return parts;
    return [];
  }
  function groupLabStudies(id,plan,assigned,panel){
    var choices=[],extra=[],lines=Object.create(null),defaultLine=null;
    var offered=labProfiles.has(id),title=panel.title;
    ['primary','additional'].forEach(function(line){
      plan[line]=plan[line].filter(function(study){
        var names=labMembers(study);
        if(!names.length||labPanelFor(names[0])!==panel)return true;
        offered=true;
        names.forEach(function(label){
          if(label!==title&&!panel.groups.some(function(g){return g[1].includes(label);}))extra.push(label);
        });
        if(assigned[line].includes(study)){
          if(!defaultLine)defaultLine=line;
          names.forEach(function(label){
            if(label!==title&&!choices.includes(label)){choices.push(label);lines[label]=line;}
          });
        }
        return false;
      });
    });
    if(!offered)return;
    var line=defaultLine||'primary',key=studyKey(id,line,title);
    plan[line].push(title);
    selectedStudies[key]=!!defaultLine;
    selectedStudies.panels[key]={panel:panel,choices:choices,extra:Array.from(new Set(extra)),lines:lines};
  }
  function labPanelControl(key){
    var state=selectedStudies.panels[key],choices=state.choices;
    var sections=state.panel.groups.slice();
    if(state.extra.length)sections.unshift(['Из перечня направления',state.extra]);
    var rows=sections.map(function(group){
      return '<fieldset><legend>'+esc(group[0])+'</legend>'+group[1].map(function(name){
        return '<label class="study-option"><input type="checkbox" value="'+esc(name)+'"'+
          (choices.includes(name)?' checked':'')+'><span>'+esc(name)+'</span></label>';
      }).join('')+'</fieldset>';
    }).join('');
    var title=esc(state.panel.title);
    return '<div class="lab-panel"><input type="checkbox" aria-label="'+title+'" data-study="'+esc(key)+'"'+
      (selectedStudies[key]?' checked':'')+'>'+
      '<button class="lab-toggle" type="button" aria-expanded="false"><span>'+title+'</span>'+
      '<span class="lab-count"></span></button>'+
      '<div class="lab-list" popover="auto" role="group" aria-label="'+title+'">'+
      '<div class="lab-head"><strong>'+title+'</strong><button class="btn sm lab-done" type="button">Готово</button></div>'+
      rows+'</div></div>';
  }
  function placeLabList(list,button){
    // Screen density changes the CSS zoom, while client rects use viewport pixels.
    var scale=list.currentCSSZoom||list.getBoundingClientRect().width/list.offsetWidth||1;
    var rect=button.getBoundingClientRect(),margin=8;
    var width=Math.min(390*scale,document.documentElement.clientWidth-2*margin);
    var below=window.innerHeight-rect.bottom-margin,above=rect.top-margin;
    list.style.width=width/scale+'px';
    var up=below<Math.min(320,list.scrollHeight*scale)&&above>below;
    list.style.maxHeight=Math.min(350,Math.max(80,(up?above:below)-5)/scale)+'px';
    var left=Math.max(margin,Math.min(rect.left,document.documentElement.clientWidth-width-margin));
    var top=up?rect.top-list.getBoundingClientRect().height-4:rect.bottom+4;
    list.style.left=left/scale+'px';
    list.style.top=Math.max(margin,top)/scale+'px';
  }
  function bindLabPanel(panel,index,refresh){
    var master=panel.querySelector('[data-study]'),list=panel.querySelector('.lab-list');
    var button=panel.querySelector('.lab-toggle'),count=panel.querySelector('.lab-count');
    var state=selectedStudies.panels[master.dataset.study];
    if(!list.showPopover)list.hidden=true;
    list.id='lab-options-'+index;
    button.setAttribute('aria-controls',list.id);

    function close(){if(list.hidePopover)list.hidePopover();else {list.hidden=true;button.setAttribute('aria-expanded','false');}}
    function reposition(event){
      if(list.contains(event.target))return;
      var rect=button.getBoundingClientRect();
      if(!rect.width||rect.bottom<0||rect.top>window.innerHeight)close();
      else placeLabList(list,button);
    }
    function open(){
      if(!list.showPopover){list.hidden=false;button.setAttribute('aria-expanded','true');return;}
      list.showPopover();
      placeLabList(list,button);
      list.scrollTop=0;
    }
    list.addEventListener('beforetoggle',function(event){
      var visible=event.newState==='open';
      button.setAttribute('aria-expanded',String(visible));
      if(visible){
        document.addEventListener('scroll',reposition,true);
        window.addEventListener('resize',reposition);
      }else{
        document.removeEventListener('scroll',reposition,true);
        window.removeEventListener('resize',reposition);
      }
    });
    // Use the native invoker so a second click closes the same list.
    if(list.showPopover)button.popoverTargetElement=list;
    button.addEventListener('click',function(event){
      event.preventDefault();
      if(!master.checked)master.click();
      else if(button.getAttribute('aria-expanded')==='true')close();
      else open();
    });
    list.querySelector('.lab-done').addEventListener('click',function(){close();button.focus({preventScroll:true});});
    master.addEventListener('change',function(){
      if(master.checked)open();
      else close();
    });
    list.addEventListener('change',function(){
      state.choices=Array.from(list.querySelectorAll('input:checked'),function(box){return box.value;});
      count.textContent=state.choices.length?String(state.choices.length):'';
      refresh();
    });
  }
  function selectedForDirection(id,plan,selection){
    var options=withCustomStudies(id,plan);
    var panels=[];
    function chosen(line){
      var picked=[];
      options[line].forEach(function(t){
        var key=studyKey(id,line,t);
        if(!selection[key])return;
        if(selection.panels&&selection.panels[key]){
          panels.push({line:line,state:selection.panels[key]});
        }else picked.push(selection.variants && selection.variants[key] || t);
      });
      return picked;
    }
    var result={primary:chosen('primary'),additional:chosen('additional')};
    // A single control can contain tests from both original lines.
    panels.forEach(function(panel){
      var state=panel.state;
      if(!state.choices.length)result[panel.line].push(state.panel.title);
      ['primary','additional'].forEach(function(line){
        var names=state.choices.filter(function(name){return (state.lines[name]||panel.line)===line;});
        if(names.length)result[line].push(state.panel.title+' ('+names.join(', ')+')');
      });
    });
    return result;
  }
  var summaryHeading='НАПРАВЛЕНИЯ ДЛЯ ОБСЛЕДОВАНИЯ';
  var referralHeading='ПОДГОТОВКА К ПРИЕМУ ТЕРАПЕВТА ДЛЯ НАПРАВЛЕНИЯ К СПЕЦИАЛИСТАМ';
  var referralDivider='┄'.repeat(28);
  var psychHeading='По результатам разбора психиатрического направления дополнительно рекомендуется пройти:';
  function summaryText(r,selection,ranges) {
    // Offsets refer to generated blocks, never to a search through the edited report.
    function appendBlock(dir,number){
      var offset=L.join('\n').length+2;
      var text=dirText(dirSummary(dir),number,selection,extras,function(kind,id,start,end){
        ranges.push({kind:kind,id:id,start:offset+start,end:offset+end});
      });
      L.push('',text);
    }
    var extras=[];
    var d = new Date();
    var date = ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear();
    var L = [summaryHeading, 'Дата: ' + date];
    if (!r.directions.length && !unassignedGroups(r).length && !(r.contextReview||[]).length && !r.screeningFollowup) L.push('', 'Направления и обследования автоматически не выбраны.');
    // Разбиение по перспективности: каждая группа с заголовком и своей нумерацией.
    [[1, 'ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ'], [2, 'СОМНИТЕЛЬНО-ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ']].forEach(function (g) {
      var list = r.directions.filter(function (d) { return d.tier === g[0]; });
      if (!list.length) return;
      L.push('', g[1]);
      list.forEach(function (dir, i) {
        appendBlock(dir,i+1);
      });
    });
    var referrals=selectedDirections(r).filter(function(dir){
      return copyReferralTo[dir.id]&&preparationText(dirSummary(dir));
    });
    if(referrals.length){
      L.push('',referralDivider,referralHeading);
      referrals.forEach(function(dir,i){
        if(i)L.push('');
        var start=L.join('\n').length+3;
        var complaints=copyGrammarText(clean(directionComplaint(dirSummary(dir))));
        ranges.push({kind:'referral',id:dir.id,start:start,end:start+complaints.length});
        L.push('- '+complaints+' Рекомендовано получить направление к '+copyReferralTo[dir.id]+'.');
      });
      L.push(referralDivider);
    }
    if(r.screeningFollowup){
      var screening=r.psychiatricScreening;
      L.push('', 'РЕКОМЕНДАЦИЯ ПО ШКАЛАМ', screening
        ? (screening.kind==='consultation' ? psychiatristVisit : 'Оценка в динамике')
        : r.screeningFollowup);
    }
    if(extras.length){
      L.push('',psychHeading);
      studyCopyLines(Array.from(new Set(extras)),'psych').forEach(function(study){L.push('   - '+StudyNames.explain(study));});
    }
    var result=copyGrammarText(clean(L.join('\n')));
    ranges.forEach(function(part){
      if(part.kind==='studies')part.original=result.slice(part.start,part.end);
    });
    return result;
  }

  // Списки сохраняются отдельно для каждого направления и исходной линии.
  var selectablePlanResult=null, selectablePlan={};
  var vesselStudies=[];
  ['УЗДС','МР-ангиография','КТ-ангиография'].forEach(function(method){
    ['артерий','вен'].forEach(function(vessels){
      ['верхних','нижних'].forEach(function(region){
        vesselStudies.push([method,vessels,region,'конечностей'].join(' '));
      });
    });
  });
  var clottingTests=['РФМК','D-димер'];
  var studyCatalogAdditions={
    gastro:['Антитела к глиадину','Антитела к эндомизию','Антитела к деамидированным пептидам глиадина',
      'Антимитохондриальные антитела (AMA)','Антитела к цитоплазме нейтрофилов (ANCA)',
      'Антитела к сахаромицетам (ASCA)','Ирригография','ФГДС с залуковичной биопсией двенадцатиперстной кишки'],
    vasc:vesselStudies.concat(clottingTests),
    onco:['МРТ сустава без контрастирования','МРТ сустава с контрастированием','КТ сустава без контрастирования','КТ сустава с контрастированием',
      'ТАБ щитовидной железы','Кальцитонин крови','Белок S100 в сыворотке крови',
      'МРТ головного мозга с контрастированием','МРТ органов грудной клетки с контрастированием',
      'МРТ органов брюшной полости с контрастированием','КТ органов грудной клетки с контрастированием',
      'КТ органов брюшной полости с контрастированием','Сцинтиграфия','ПЭТ-КТ'],
    infect:['Антитела к эхинококку'],
    dent:['Определение сагиттальной щели','Определение жевательной эффективности по Агапову'],
    urol:['МР-урография','Проба Зимницкого','КТ-ангиография сосудов почек','МР-ангиография сосудов почек','Ренин крови'],

    neuro:['МРТ грудного отдела позвоночника','МРТ пояснично-крестцового отдела позвоночника',
      'Рентгенография шейного отдела позвоночника','Рентгенография грудного отдела позвоночника',
      'Рентгенография пояснично-крестцового отдела позвоночника','Рентгенография позвоночника стоя и лёжа при сколиозе',
      'ЭЭГ с депривацией сна','Игольчатая ЭНМГ','ЭМГ'],
    endo:['Иммуноглобулин A в крови','Большая дексаметазоновая проба','Тестостерон свободный','ГСПГ','Ренин крови'],
    allergy:['спирометрия без проб','спирометрия (с бронходилатационной пробой)','спирометрия (с провокационными пробами)'],
    pulmo:['Общий анализ мокроты','Посев мокроты на микобактерии туберкулёза',
      'ПЦР мокроты на микобактерии туберкулёза','КТ органов грудной клетки с контрастированием'],
    cardio:['Альбумин-креатининовое отношение в моче','КТ-ангиопульмонография','Натрий крови','Кальций крови',
      'Ренин крови','Альдостерон-рениновое соотношение','Альдостерон крови','ТТГ','Свободный Т4',
      'Кортизол крови утром','Свободный кортизол в суточной моче','Кортизол в слюне в 23:00',
      'АКТГ крови','Метанефрины и норметанефрины (суточная моча или плазма)'].concat(clottingTests),
    rheum:['МРТ плечевого сустава','Рентгенография плечевого сустава','Рентгенография кистей',
      'УЗИ суставов кистей','УЗИ суставов стоп','Иммуноблот антинуклеарных антител','Развёрнутая диагностика склеродермии IgG'],
    ortho:['Панорамная рентгенография нижних конечностей','МРТ грудного отдела позвоночника','МРТ шейного отдела позвоночника','МРТ плечевого сустава','Рентгенография плечевого сустава'],
    ent:['МРТ улитки высокого разрешения','Посев отделяемого из полости носа на грибы'],
    hemat:['I','II','V','VII','VIII','IX','X','XI','XII','XIII'].map(function(n){
      return 'Активность фактора свёртывания '+n;
    }).concat([
      'Тканевой фактор (фактор III)','Ионизированный кальций (фактор IV)',
      'Исследование мутаций гена JAK2 в 12-м экзоне','Исследование мутации JAK2 V617F в 14-м экзоне',
      'Витамин K','ЛЖСС','Эритропоэтин в крови','Проточная цитометрия','М-градиент плазмы крови','М-градиент мочи'
    ]).concat(clottingTests)
  };
  // Apply exclusions and replacements to individual orders after splitting panels.
  var excludedStudies={
    allergy:/^(?:ТТГ|антитела к ТПО)$/i,
    gastro:/^(?:диагностическая лапароскопия|ТТГ|свободный [ТT]4)$/i,
    neuro:/^(?:суточное мониторирование ЭКГ.*Холтер.*|Холтер(?:-ЭКГ)?|ЭхоКГ|тональная пороговая аудиометрия)$/i,
    dent:/^глюкоза плазмы натощак$/i,
    psych:/^(?:свободный [ТT][34]|ТТГ|ГГТ|CDT(?:$|[ (])|ХТИ$)/i,
    urol:/^(?:МРТ пояснично-крестцового отдела позвоночника|ПТГ|фосфор|[СC][34] (?:компонент )?комплемента)$/i
  };
  var psychiatristVisit='Консультация психиатра', addictionVisit='Консультация нарколога';
  function psychVisit(name){
    if(!/^(?:осмотр|консультаци[яи]|при[её]м)\s+/i.test(name))return null;
    if(/психиатра(?:$|[ (])/i.test(name))return psychiatristVisit;
    if(/нарколога(?:$|[ (])/i.test(name))return addictionVisit;
    return null;
  }
  function psychStudyList(items){
    return items.filter(function(name){
      return !excludedFromPsychiatry(name)&&studyGroupType(name,'psych')!=='Осмотры специалистов';
    });
  }
  function excludedFromPsychiatry(name){
    var category=studyGroupType(name,'psych');
    if(/(?:МРТ|магнитно-резонансная томография)\s+(?:головного мозга|головы|ГМ(?:$|\s))/i.test(name))return true;
    if(category==='Осмотры специалистов'&&!psychVisit(name))return true;
    return category==='Анализы'||category==='Функциональная диагностика'||excludedStudies.psych.test(name);
  }
  function directionOptions(id,options){
    var labels=options.map(function(t){
      if(!Engine.studyBelongs(id,t))return null;
      if(/^(?:ДНК-диагностика|генетическое исследование)$/i.test(t)){
        if(id==='cardio')return 'Генетическое исследование (кардиологическая панель)';
        if(id==='neuro')return 'Генетическое исследование (неврологическая панель)';
        return 'Генетическое исследование';
      }
      if(id==='ortho'&&/^рентгенография (?:коленного сустава|коленных суставов)(?: стоя| \(стоя\))?$/i.test(t))return 'Рентгенография коленных суставов';
      if(id==='rheum'&&/^УЗИ (?:коленного сустава|коленных суставов|суставов коленей)$/i.test(t))return 'УЗИ коленных суставов';
      if(id==='psych'&&excludedFromPsychiatry(t))return null;
      if(id==='hemat'&&studyGroupType(t,id)==='Эндоскопия')return null;
      if(excludedStudies[id]&&excludedStudies[id].test(t))return null;
      if(id==='gastro'&&/^рентгеноскопия (?:желудка|пищевода|пищевода и желудка) (?:с барием|\(с барием\))$/i.test(t))
        return 'Рентгеноскопия желудка и пищевода с барием';
      if(id==='ent'&&/^речевая аудиометрия$/i.test(t))return 'Исследование шёпотной и разговорной речи';
      if(id==='ophth'&&/^определение угла косоглазия$/i.test(t))return 'Определение угла косоглазия по Гиршбергу';
      if(id==='vasc'&&/^КТ-ангиография аорты$/i.test(t))return null;
      if(id==='onco'&&/^(?:КТ|МРТ) сустава$/i.test(t))return t+' без контрастирования';
      if(id==='onco'&&/^УЗИ (?:регионарных )?лимфоузлов$/i.test(t))return 'УЗИ лимфоузлов';
      if(id==='neuro'&&/^рентгенография позвоночника$/i.test(t))return null;
      if(id==='urol'&&/^УЗИ мошонки$/i.test(t))return 'УЗИ мошонки с допплерографией';
      return t;
    }).filter(Boolean);
    return StudyOptions.unique(labels);
  }
  function directionStudyLabel(id,study) {
    if(id==='dent'&&/^КЛКТ(?:$| \(планирование протезирования)/i.test(study))return 'КЛКТ челюстей';
    if(id==='derm'&&/^биопсия (?:с гистологией|\(с гистологией\))$/i.test(study))return 'Биопсия кожи с гистологией';
    if(id==='neuro'&&/МРТ.*3D\s*CISS\/FIESTA/i.test(study))return null;
    if(id==='ent'&&/^МРТ внутренних слуховых проходов/i.test(study))return 'МРТ улитки высокого разрешения';
    return study;
  }
  function directionStudies(id,list){
    return (list||[]).map(function(t){return directionStudyLabel(id,t);}).filter(Boolean);
  }
  function selectableOptions(list){
    // Normalize each source entry separately. The clinical planner combines
    // indications and qualifiers, which must not become extra checkbox names.
    var normalized=[];
    (list||[]).forEach(function(study){
      normalized=normalized.concat(normalizedAppointmentStudies([study]));
    });
    return StudyOptions.unique(normalized);
  }
  function directionStudyCatalog(id) {
    var primary=[],additional=[];
    KB.COMPLEXES.filter(function(c){return c.dir===id;}).forEach(function(c){
      primary=primary.concat(c.tests||[]);
      additional=additional.concat(c.tests2||[]);
      (c.hyp||[]).forEach(function(name){
        var n=KB.NOSO[name];
        if(!n)return;
        [n].concat(n.forms||[]).forEach(function(profile){
          primary=primary.concat(profile.tests||[]);
          additional=additional.concat(profile.tests2||[]);
        });
      });
    });
    additional=additional.concat(studyCatalogAdditions[id]||[]);
    function catalogLine(list){
      return directionOptions(id,selectableOptions(directionStudies(id,list)));
    }
    return {primary:catalogLine(primary),additional:catalogLine(additional)};
  }
  function selectableStudyPlan(result) {
    if(result===selectablePlanResult)return selectablePlan;
    var plan = {}, automatic=selectionAutomaticPlan(result);
    if(!selectedStudies.panels)selectedStudies.panels=Object.create(null);
    result.directions.filter(function(d){return d.tier < 3;}).forEach(function(d) {
      var s=dirSummary(d), first=(s.tests||[]).slice(), second=(s.tests2||[]).slice();
      (s.named||[]).forEach(function(n) {
        first=first.concat(n.tests1||[]);
        second=second.concat(n.tests2||[]);
      });
      var catalog=directionStudyCatalog(d.id);
      var available={
        primary:directionOptions(d.id,selectableOptions(directionStudies(d.id,first))).concat(catalog.primary),
        additional:directionOptions(d.id,selectableOptions(directionStudies(d.id,second))).concat(catalog.additional)
      };
      if(d.id==='psych'){
        available.primary=psychStudyList(available.primary).concat([psychiatristVisit,addictionVisit]);
        available.additional=psychStudyList(available.additional);
      }
      var assigned=automatic[d.id]||{primary:[],additional:[]};
      var assignedAll=assigned.primary.concat(assigned.additional);
      var allOptions=assignedAll.concat(available.primary,available.additional);
      var seen=Object.create(null);
      assignedAll.forEach(function(t){seen[StudyOptions.procedureKey(t,d.id)]=true;});
      function availableOnly(t){
        var key=StudyOptions.procedureKey(t,d.id);
        if(StudyOptions.unresolved(t)||seen[key]||StudyOptions.genericCovered(t,allOptions))return false;
        seen[key]=true;return true;
      }
      function defaultOption(t){
        if(labMembers(t).length)return t;
        return StudyOptions.panelFor(t,d.id)||StudyOptions.optionsFor(t)[0];
      }
      plan[d.id]={
        primary:assigned.primary.concat(available.primary.filter(availableOnly).map(defaultOption)),
        additional:assigned.additional.concat(available.additional.filter(availableOnly).map(defaultOption))
      };
      labPanels.forEach(function(panel){groupLabStudies(d.id,plan[d.id],assigned,panel);});
    });
    selectablePlanResult=result; selectablePlan=plan;
    return plan;
  }
  var automaticPlanResult=null,automaticPlan=null;
  function selectionAutomaticPlan(result) {
    if(result===automaticPlanResult)return automaticPlan;
    var source=appointmentStudyPlan(result),out={};
    Object.keys(source).forEach(function(id){
      var primary=directionOptions(id,StudyOptions.automatic(directionStudies(id,source[id].primary)));
      var additional=directionOptions(id,StudyOptions.automatic(directionStudies(id,source[id].additional)));
      var merged=StudyOptions.byProcedure(primary.concat(additional),id);
      var seen=Object.create(null);
      primary.forEach(function(t){seen[StudyOptions.procedureKey(t,id)]=true;});
      out[id]={primary:[],additional:[]};
      merged.forEach(function(t){out[id][seen[StudyOptions.procedureKey(t,id)]?'primary':'additional'].push(t);});
    });
    automaticPlanResult=result;automaticPlan=out;
    return out;
  }
  function withCustomStudies(id,plan) {
    var extra=customStudies[id]||{primary:[],additional:[]};
    return {primary:plan.primary.concat(extra.primary),additional:plan.additional.concat(extra.additional)};
  }
  function studyKey(id, line, study) { return JSON.stringify([id,line,study]); }
  function studyGroupType(study,id) {
    if(study.startsWith(chemistryTitle)||study.startsWith(electrolyteTitle))return 'Анализы';
    var t=String(study).trim();
    if(id==='rheum'&&/^капилляроскопи/i.test(t))return 'УЗИ и допплерография';
    if(/^(?:УЗИ|УЗДС|УЗДГ|ТРУЗИ|трансректальное УЗИ|транскраниальная сонография|эластография печени|ультразвуков)/i.test(t))return 'УЗИ и допплерография';
    if(/^(?:МРТ|МРХПГ|МР-урограф|МР-(?:энтеро|артро)граф|фазово-контрастная МРТ|МР[- ]ангиограф|магнитно-резонанс)/i.test(t))return 'МРТ';
    if(/^(?:КТ|КЛКТ|компьютерн[а-яё]* томограф)/i.test(t))return 'КТ';
    if(/^(?:(?:обзорная|панорамная) рентгенография|телерентгенография|прицельная внутриротовая рентгенография|ирригограф|ирригоскоп|рентгенограф|рентгеноскоп|флюорограф|маммограф|ОПТГ)/i.test(t))return 'Рентген и снимки';
    if(/^(?:осмотр|консультаци|при[её]м)/i.test(t))return 'Осмотры специалистов';
    if(/^(?:Чреспищеводн[а-яё]* (?:ЭхоКГ|ЭФИ)|Внутрисердечное ЭФИ|ЛПИ$|бодиплетизмография|диффузионная способность л[её]гких|пульсоксиметрия|тональная пороговая аудиометрия|тимпанометрия|видеонистагмография|Исследование ш[её]потной|ЭКГ|ЭхоКГ|ЭЭГ|видео[- ]?ЭЭГ|ЭНМГ|ЭМГ|Игольчатая ЭМГ|КСВП|спирометр|пикфлоуметр|вестибулометр|суточн[а-яё]* мониторирован|нагрузочн|стресс-|холтер|СМАД)/i.test(t))return 'Функциональная диагностика';
    if(/^(?:аноскопия|уретроскопия|уретроцистоскопия|цистоскопия|видеоларингоскопия|ларингоскопия|ФГДС|ЭГДС|ФКС|колоноскоп|илеоколоноскоп|ректороманоскоп|бронхоскоп|эндоскоп|гастроскоп)/i.test(t))return 'Эндоскопия';
    if(/^(?:Сцинтиграфия|ПЭТ-КТ|динамическая нефросцинтиграфия)(?:$| )/i.test(t))return 'Радионуклидная диагностика';
    if(/^(?:М-градиент |Проточная цитометрия$)/i.test(t))return 'Другие исследования';
    if(/^(?:NT-proBNP|креатинкиназа|генетическое исследование|ДНК-диагностика|анализ ликвора|исследование ликвора|кал на |фекальн|копрограмма|амилаза|липаза|ЩФ$|ГГТ$|ЛДГ$|анти-|HBsAg|IgG4|общий белок|фосфор|ПТГ$|эстрадиол|ХГЧ$|ПГТТ$|С-пептид|индекс HOMA|метанефрины|спермограмма|ИФА |РМП |РПГА|серология|иммунный блоттинг|CD4-|квантифероновый|T-SPOT|ревматоидный фактор|АНФ$|время кровотечения|антитромбин |протеины |гомоцистеин|фолиевая кислота|фактор Виллебранда|[СC]1-ингибитор)/i.test(t))return 'Анализы';
    if(/^(?:РФМК$|D-димер$|Проба по Зимницкому|Генетические исследования при тромбофилии|[СC][34] компонент комплемента|КФК-М[ВB]|Иммуноблот антинуклеарных|Развёрнутая диагностика склеродермии|ГСПГ|ОЖСС|ЛЖСС|Ферритин|Исследование мутаци.+JAK2)/i.test(t)||laboratoryStudy(t))return 'Анализы';
    return 'Другие исследования';
  }
  var studyGroupOrder=['УЗИ и допплерография','МРТ','КТ','Рентген и снимки','Радионуклидная диагностика','Анализы','Функциональная диагностика','Эндоскопия','Осмотры специалистов','Другие исследования'];
  var directionGroupOrder=(function(){
    var ultrasound='УЗИ и допплерография',mri='МРТ',ct='КТ',xray='Рентген и снимки';
    var nuclear='Радионуклидная диагностика',labs='Анализы',functional='Функциональная диагностика';
    var endoscopy='Эндоскопия',specialists='Осмотры специалистов',other='Другие исследования';
    return {
      pulmo:[functional,labs,xray,ct,endoscopy,other],
      gastro:[endoscopy,ultrasound,labs,xray,ct,mri,other],
      rheum:[labs,xray,mri,ultrasound,ct,functional,other],
      cardio:[functional,ultrasound,labs,ct,mri,xray,other],
      ent:[functional,other,ct,xray,mri,endoscopy,labs],
      ophth:[other,ultrasound,ct,mri,labs,functional,xray],
      onco:[mri,ct,ultrasound,xray,labs,nuclear,other],
      derm:[other,labs,ct,ultrasound,xray],
      endo:[ultrasound,labs,other,mri,ct,nuclear],
      ortho:[xray,mri,ct,ultrasound,labs,functional,other],
      hemat:[labs,other,ultrasound],
      infect:[labs,other,ultrasound,mri,ct,xray],
      allergy:[functional,labs,other],
      neuro:[mri,ct,xray,ultrasound,labs,functional,other,specialists,nuclear],
      dent:[ct,xray,mri,ultrasound,other,labs],
      urol:[ultrasound,labs,ct,mri,endoscopy,other,nuclear]
    };
  })();
  function orderedStudyTypes(items,id) {
    var byType=Object.create(null);
    items.forEach(function(item){
      var type=studyGroupType(item.study,id);
      (byType[type]||(byType[type]=[])).push(item);
    });
    // Keep unlisted groups available for manual entries and future catalogue additions.
    var preferred=directionGroupOrder[id]||[];
    var order=preferred.concat(studyGroupOrder.filter(function(type){return preferred.indexOf(type)<0;}));
    return order.filter(function(type){return byType[type];}).map(function(type){
      return {type:type,items:byType[type],families:StudyOptions.relatedGroups(byType[type],type)};
    });
  }
  function selectionPanel(r) {
    var plan = selectableStudyPlan(r), automatic=selectionAutomaticPlan(r);
    var groups = selectedDirections(r).map(function(d) {
      var s=dirSummary(d), studies=withCustomStudies(d.id,plan[d.id] || {primary:[],additional:[]});
      var complaints=copyGrammarText(clean(directionComplaint(s)));
      var items=[];
      ['primary','additional'].forEach(function(line){
        studies[line].forEach(function(study){items.push({study:study,line:line});});
      });
      var rows=orderedStudyTypes(items,d.id).map(function(section){
        var type=section.type;
        var factors=section.items.filter(function(item){return factorNumber(item.study);}).sort(function(a,b){
          return sortFactors(factorNumber(a.study),factorNumber(b.study));
        }),factorShown=false;
        function checkbox(item,label){
          var study=item.study,line=item.line,key=studyKey(d.id,line,study);
          if (!(key in selectedStudies)) selectedStudies[key]=
            !!(automatic[d.id] && automatic[d.id][line].indexOf(study)!==-1);
          if(selectedStudies.panels[key])return labPanelControl(key);
          var variants=StudyOptions.optionsFor(study);
          var current=selectedStudies.variants&&selectedStudies.variants[key]||study;
          if(d.id!=='gastro'&&variants[0]==='ФГДС'&&current!==variants[2])variants=variants.slice(0,2);
          var panel=StudyOptions.panelFor(study,d.id);
          if(panel)variants=current===panel?[panel]:[current,panel];
          var control='<label class="study-option"><input type="checkbox" data-study="'+esc(key)+'" aria-label="'+esc(StudyNames.explain(current))+'"'+
            (selectedStudies[key]?' checked':'')+'><span>'+esc(panel&&variants.length>1?StudyOptions.panelTitle(panel):variants.length>1?StudyNames.explain(variants[0]):label)+'</span></label>';
          if(variants.length===1)return control;
          return '<div class="study-variant">'+control+'<select aria-label="Вариант исследования '+esc(StudyNames.capitalize(variants[0]))+'" data-variant="'+esc(key)+'">'+variants.map(function(v){
            return '<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(v==='ЛПИ'?'С расчётом индекса':StudyNames.capitalize(v))+'</option>';
          }).join('')+'</select></div>';
        }
        function renderStudy(item){
          if(!factorNumber(item.study))return checkbox(item,StudyNames.explain(item.study));
          if(factorShown)return '';
          factorShown=true;
          return '<div class="study-factors"><span>Активность факторов свёртывания</span>'+
            factors.map(function(f){return checkbox(f,factorNumber(f.study));}).join('<span aria-hidden="true">,</span>')+'</div>';
        }
        var options=section.families.map(function(family){
          var html=family.map(renderStudy).join('');
          return family.length>1&&family.length<=4?'<div class="study-family">'+html+'</div>':html;
        }).join('');
        return '<section class="study-type"><h4>'+esc(type)+'</h4><div class="study-type-options">'+options+'</div></section>';
      }).join('');
      var specialty=esc(copySpecialties[d.id]||s.title);
      return '<details class="study-group" open><summary><span>'+specialty+'</span>'+
        '<button type="button" class="btn study-clear" aria-label="Снять галочки: '+specialty+'">Снять галочки</button></summary>'+
        '<label class="complaint-label">Жалобы<textarea rows="2" class="study-complaints" data-complaint="'+esc(d.id)+'" aria-label="Жалобы: '+specialty+'" placeholder="Введите жалобы">'+esc(complaints)+'</textarea></label>'+studySchedule(s)+(rows||'<p>Исследования не предложены.</p>')+
        '<div class="study-add" data-direction="'+esc(d.id)+'"><label>Своё исследование<input type="text" class="study-name" placeholder="Введите название исследования"></label>'+
        '<label>Линия<select class="study-line-choice"><option value="primary">Первая</option><option value="additional">Вторая</option></select></label>'+
        '<button class="btn study-add-button" type="button">Добавить в итог</button><span class="study-add-status" role="status"></span></div></details>';
    }).join('');
    return '<section class="v4-panel" aria-labelledby="v4-heading"><div class="v4-panel-head"><div><span class="v4-kicker">Рабочий итог</span>'+
      '<h2 id="v4-heading">Результат для копирования</h2></div><button class="btn primary" id="v4-copy" type="button">Скопировать итог</button></div>'+
      '<p class="v4-hint">По умолчанию отмечены только назначения разборщика. Остальные исследования можно выбрать вручную. Правки жалоб синхронизируются с общим итогом и разделом терапевта.</p>'+
      '<div class="v4-label" id="v4-text-label">Текст для копирования</div><div id="v4-text" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="v4-text-label" spellcheck="false"></div>'+
      '<div class="v4-label">Выбор исследований врачом</div><div class="study-groups">'+(groups||'<p>Нет направлений с предложенными исследованиями.</p>')+'</div></section>';
  }
  function summaryHtml(text) {
    return String(text).split('\n').map(function(line) {
      var safe=esc(line);
      return line===summaryHeading || line===referralHeading || line===psychHeading || /^\d+\.\s/.test(line) || /^(?:ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ|СОМНИТЕЛЬНО-ПЕРСПЕКТИВНЫЕ НАПРАВЛЕНИЯ)$/.test(line)
        ? '<strong>'+safe+'</strong>' : safe;
    }).join('<br>');
  }
  function setRichSummary(field,text) { if(field) field.innerHTML=summaryHtml(text); }
  // Text edits share a snapshot of the last selection. Keep questionnaire data in this tab only.
  var editHistory={past:[],future:[],current:null};
  function clearEditHistory(){
    editHistory={past:[],future:[],current:null};
    summaryRanges=[];
    generatedExtras='';
  }
  function rememberEdit(studiesChanged){
    var previous=editHistory.current;
    if(previous&&!studiesChanged&&previous.text===editedSummary)return;
    if(previous){
      editHistory.past.push(previous);
      if(editHistory.past.length>80)editHistory.past.shift();
    }
    editHistory.future.length=0;
    editHistory.current={
      text:editedSummary,ranges:structuredClone(summaryRanges),extras:generatedExtras,
      orders:studiesChanged?structuredClone({selected:selectedStudies,custom:customStudies}):previous.orders
    };
  }
  function rebuildStudyControls(){
    var panel=out.querySelector('.v4-panel');
    var active=panel.dataset.activeDoctor,scroll=panel.querySelector('.study-groups').scrollTop;
    panel.outerHTML=selectionPanel(last);
    var next=out.querySelector('.v4-panel');
    next.dataset.activeDoctor=active||'';
    bindSelectionPanel();
    next.querySelector('.study-groups').scrollTop=scroll;
    if(!$('summary-panel').hidden)$('summary-text').value=currentSummary();
  }
  function stepHistory(redo){
    var from=redo?editHistory.future:editHistory.past;
    var to=redo?editHistory.past:editHistory.future;
    if(!from.length)return;
    var prev=editHistory.current,entry=from.pop();
    to.push(prev);
    editHistory.current=entry;
    editedSummary=entry.text;
    summaryRanges=structuredClone(entry.ranges);
    generatedExtras=entry.extras;
    if(prev.orders!==entry.orders){
      var orders=structuredClone(entry.orders);
      selectedStudies=orders.selected;
      customStudies=orders.custom;
      rebuildStudyControls();
    }else{
      syncEditors();
    }
  }
  function handlesSummaryHistory(target){
    if(!editHistory.current||!$('v4-text')||!last||!target.closest)return false;
    if(target===$('summary-text')||$('v4-text').contains(target)||target.matches('textarea.study-complaints'))return true;
    if(target.closest('textarea,input:not([type=checkbox]),[contenteditable=true]'))return false;
    return target===document.body||!!target.closest('.v4-panel,#summary-panel');
  }
  document.addEventListener('keydown',function(event){
    if(event.altKey||!(event.ctrlKey||event.metaKey)||event.isComposing)return;
    var key=event.code||event.key.toLowerCase();
    if(!['KeyZ','KeyY','z','y','я','н'].includes(key))return;
    if(!handlesSummaryHistory(event.target))return;
    event.preventDefault();
    stepHistory(['KeyY','y','н'].includes(key)||event.shiftKey);
  });
  document.addEventListener('beforeinput',function(event){
    if(!['historyUndo','historyRedo'].includes(event.inputType)||!handlesSummaryHistory(event.target))return;
    event.preventDefault();
    stepHistory(event.inputType==='historyRedo');
  });
  function bindSelectionPanel() {
    var field=$('v4-text');
    if (!field) return;
    if(editedSummary===null){
      editedSummary=summaryText(last,selectedStudies,summaryRanges);
      var at=editedSummary.indexOf('\n\n'+psychHeading);
      generatedExtras=at<0?'':editedSummary.slice(at);
    }
    setRichSummary(field,currentSummary());
    if(!editHistory.current)rememberEdit(true);
    field.addEventListener('input',function(){editReport(this,this.innerText);});
    var doctors=window.DoctorsView.mount(out);
    var panel=out.querySelector('.v4-panel');
    panel.querySelectorAll('textarea.study-complaints').forEach(function(box){
      box.addEventListener('input',function(){
        var part=summaryRanges.find(function(p){return p.kind==='complaint'&&p.id===box.dataset.complaint;});
        if(!part)return;
        changeComplaint(part,box.value);
        syncEditors(box);
        rememberEdit(false);
      });
    });
    updateCards();
    panel.querySelector('.doctor-nav').addEventListener('click',updateCards);
    $('v4-copy').addEventListener('click',function(){copyText(currentSummary(),this,'Скопировать итог');});
    function rebuildPanel(){
      updateEditedStudies();
      rebuildStudyControls();
      rememberEdit(true);
    }
    out.querySelectorAll('.study-add-button').forEach(function(button) {
      button.addEventListener('click',function() {
        var group=this.closest('.study-add'),id=group.dataset.direction,field=group.querySelector('.study-name');
        var name=field.value.trim(),line=group.querySelector('select').value,status=group.querySelector('.study-add-status');
        if(!name){status.textContent='Введите название.';field.focus();return;}
        var base=withCustomStudies(id,selectableStudyPlan(last)[id]||{primary:[],additional:[]});
        var lines=['primary','additional'],existing=base.primary.concat(base.additional);
        var displayMatch=existing.find(function(t){return StudyOptions.key(StudyNames.explain(t))===StudyOptions.key(name);});
        var choices=displayMatch?[displayMatch]:directionOptions(id,selectableOptions(directionStudies(id,[name])));
        if(id==='psych'&&psychVisit(name))choices=[psychVisit(name)];
        var entered=Engine.dedupeTests([name],KB.TEST_CANON).concat(name);
        if(entered.concat(StudyOptions.automatic(entered)).some(function(t){return !Engine.studyBelongs(id,t);})){
          status.textContent='Это исследование относится к другому направлению.';
          field.focus();return;
        }
        if(id==='psych'&&(!choices.length||choices.some(excludedFromPsychiatry)||excludedFromPsychiatry(name))){
          status.textContent='В психиатрии доступны консультации психиатра и нарколога. МРТ головного мозга, анализы и функциональные исследования исключены.';
          field.focus();return;
        }
        if(!choices.length||!choices.every(function(choice){
          return existing.some(function(t){return StudyOptions.procedureKey(t,id)===StudyOptions.procedureKey(choice,id);});
        }))choices=StudyOptions.unique([name]);
        if(!customStudies[id])customStudies[id]={primary:[],additional:[]};
        choices.forEach(function(choice){
          var marker=labName(choice),panel=labPanelFor(marker);
          var panelKey=panel&&lines.map(function(source){return studyKey(id,source,panel.title);})
            .find(function(key){return selectedStudies.panels[key];});
          if(marker&&panelKey){
            var state=selectedStudies.panels[panelKey];
            if(marker!==panel.title&&!state.choices.includes(marker)){
              state.choices.push(marker);
              state.lines[marker]=line;
              if(!panel.groups.some(function(g){return g[1].includes(marker);})&&!state.extra.includes(marker))state.extra.push(marker);
            }
            selectedStudies[panelKey]=true;
            return;
          }
          var matched=false;
          lines.forEach(function(source){
            var original=base[source].find(function(t){return StudyOptions.procedureKey(t,id)===StudyOptions.procedureKey(choice,id);});
            if(original){
              var originalKey=studyKey(id,source,original);
              if(StudyOptions.panelFor(original,id)||StudyOptions.optionsFor(original).length>1){
                if(!selectedStudies.variants)selectedStudies.variants=Object.create(null);
                var previous=selectedStudies.variants[originalKey]||original;
                selectedStudies.variants[originalKey]=selectedStudies[originalKey]?StudyOptions.combine(previous,choice):choice;
              }
              selectedStudies[originalKey]=true;matched=true;
            }
          });
          if(!matched){
            customStudies[id][line].push(choice);
            selectedStudies[studyKey(id,line,choice)]=true;
          }
        });
        rebuildPanel();
      });
    });
    out.querySelectorAll('[data-variant]').forEach(function(menu){
      menu.addEventListener('change',function(){
        if(!selectedStudies.variants)selectedStudies.variants=Object.create(null);
        selectedStudies.variants[menu.dataset.variant]=menu.value;
        var box=menu.closest('.study-variant').querySelector('[data-study]');
        box.setAttribute('aria-label',StudyNames.explain(menu.value));
        box.checked=true;
        box.dispatchEvent(new Event('change',{bubbles:true}));
      });
    });
    out.querySelectorAll('.lab-panel').forEach(function(panel,index){
      bindLabPanel(panel,index,refreshStudySummary);
    });
    function refreshStudySummary(){
      doctors.update();
      updateEditedStudies();
      rememberEdit(true);
      var text=currentSummary();
      setRichSummary(field,text);
      if (!$('summary-panel').hidden) $('summary-text').value=text;
    }
    // Keep keys rather than DOM nodes: adding a custom study rebuilds the panel.
    // Include individually unchecked orders in the next direction-wide restore.
    var removed=selectedStudies.removed||(selectedStudies.removed=new Map());
    var cleared=selectedStudies.cleared||(selectedStudies.cleared=new Map());
    out.querySelectorAll('.study-group').forEach(function(group){
      var clear=group.querySelector('.study-clear');
      var id=group.querySelector('.study-add').dataset.direction;
      var specialty=group.querySelector('summary span').textContent;
      var unchecked=removed.get(id)||new Set();
      removed.set(id,unchecked);
      function updateClearButton(){
        group.querySelectorAll('.lab-panel').forEach(function(panel){
          var box=panel.querySelector('[data-study]'),state=selectedStudies.panels[box.dataset.study];
          panel.querySelector('.lab-count').textContent=box.checked&&state.choices.length?String(state.choices.length):'';
          if(!box.checked){
            var popup=panel.querySelector('.lab-list');
            if(popup.hidePopover)popup.hidePopover();else popup.hidden=true;
          }
        });
        var hasChoice=!!group.querySelector('[data-study]:checked');
        if(hasChoice)cleared.delete(id);
        else if(unchecked.size)cleared.set(id,new Set(unchecked));
        var caption=cleared.has(id)?'Вернуть галочки':'Снять галочки';
        clear.classList.toggle('restore',cleared.has(id));
        clear.textContent=caption;
        clear.setAttribute('aria-label',caption+': '+specialty);
        clear.disabled=!hasChoice&&!cleared.has(id);
      }
      group.querySelectorAll('[data-study]').forEach(function(box){
        box.addEventListener('change',function(){
          var key=this.dataset.study;
          if(this.checked)unchecked.delete(key);
          else unchecked.add(key);
          selectedStudies[key]=this.checked;
          updateClearButton();
          refreshStudySummary();
        });
      });
      clear.addEventListener('click',function(event){
        event.preventDefault();
        var saved=cleared.get(id);
        if(saved){
          group.querySelectorAll('[data-study]').forEach(function(box){
            box.checked=saved.has(box.dataset.study);
            selectedStudies[box.dataset.study]=box.checked;
          });
          cleared.delete(id);
          unchecked.clear();
        }else{
          var previous=new Set(unchecked);
          group.querySelectorAll('[data-study]:checked').forEach(function(box){
            previous.add(box.dataset.study);
            box.checked=false;
            selectedStudies[box.dataset.study]=false;
          });
          unchecked.clear();
          if(previous.size)cleared.set(id,previous);
        }
        updateClearButton();
        refreshStudySummary();
      });
      updateClearButton();
    });
  }

  function copyText(t, btn, label) {
    function done(ok) { btn.textContent = ok ? 'Скопировано' : 'Не удалось скопировать'; setTimeout(function () { btn.textContent = label; }, 1800); }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); done(ok);
    }
    if (navigator.clipboard && window.ClipboardItem) {
      var item=new ClipboardItem({'text/plain':new Blob([t],{type:'text/plain'}),'text/html':new Blob(['<div>'+summaryHtml(t)+'</div>'],{type:'text/html'})});
      navigator.clipboard.write([item]).then(function(){done(true);},function(){navigator.clipboard.writeText(t).then(function(){done(true);},fallback);});
    }
    else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, fallback);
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

  // Hash locally. Neither the counter script nor the network API needs the source text.
  async function recordFingerprint(text){
    try{
      var normalized=text.replace(/\r\n?/g,'\n').normalize('NFC').trim();
      var digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized));
      var hash=Array.from(new Uint8Array(digest),function(b){return b.toString(16).padStart(2,'0');}).join('');
      window.dispatchEvent(new CustomEvent('analysis-fingerprint',{detail:hash}));
    }catch(e){ /* A missing crypto API must not block local analysis. */ }
  }
  function analyze(options) {
    options = options || {};
    notes = {}; lastChanges = null; selectedStudies = Object.create(null); customStudies = Object.create(null);
    var text = src.value.trim();
    if (!text) { resetSummary(); setStatus('Вставьте текст анкеты в поле', true); collapse(false); src.focus(); return; }
    try {
      var r = Engine.run(text, KB);
      last = r;
      if (!r.funnel.recognized) { resetSummary(); out.innerHTML = V2UI.render(r); V2UI.bind(out,function(){return Engine.compare(src.value.trim(),KB,activeNotes());}); setStatus('Активные жалобы не распознаны. Проверьте текст анкеты.', true); collapse(false); return; }
      render(r);
      if (!options.builtInSample) recordFingerprint(text);
      setStatus('Разобрано: ' + plural(r.funnel.input, 'запись', 'записи', 'записей') + ', ' + plural(r.blocks.length, 'блок', 'блока', 'блоков'));
      if (!r.directions.length) out.querySelectorAll('details.blk').forEach(function (d) { d.open = true; });
      collapse(true);
      out.scrollIntoView({ block: 'start' });
    } catch (e) { resetSummary(); setStatus('Ошибка разбора: ' + e.message, true); collapse(false); }
  }

  function wipe() { closeModal(); resetSummary(); src.value = ''; out.innerHTML = ''; last = null; lastCards = []; notes = {}; lastChanges = null; selectedStudies = Object.create(null); customStudies = Object.create(null); }

  $('go').addEventListener('click', analyze);
  toggle.addEventListener('click', function () { collapse(false); src.focus(); window.scrollTo({ top: 0 }); });
  $('sample').addEventListener('click', function () {
    var button = $('sample'); button.disabled = true;
    window.ComplaintBoot.load('sample').then(function () {
      if (src.value && !window.confirm('Заменить введённую анкету встроенным примером?')) return;
      src.value = window.SAMPLE_ANKETA; analyze({ builtInSample: true }); setStatus('Разобран пример — тестовая анкета');
    }).catch(function (e) { setStatus(e.message, true); }).then(function () { button.disabled = false; });
  });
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
  var initialSource = src.value;
  wipe();
  src.value = initialSource;
  var backToTop = $('back-to-top');
  function updateBackToTop() {
    backToTop.hidden = window.scrollY < 200;
  }
  window.addEventListener('scroll', updateBackToTop, {passive:true});
  window.addEventListener('pageshow', updateBackToTop);
  updateBackToTop();
  backToTop.addEventListener('click', function () {
    $('page-heading').focus({preventScroll:true});
    window.scrollTo({top:0, behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });
  window.ComplaintBoot.ready(APP_BUILD);
})();
