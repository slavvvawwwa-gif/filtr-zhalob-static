/* Движок фильтра жалоб: разбор анкеты → 5 этапов → экспертный маршрут.
 * Работает полностью локально, без сети. Экспортирует run(text, KB).
 */
(function (root) {
  var Strength=typeof module!=='undefined'&&module.exports?require('./evidence-strength'):root.EvidenceStrength;
  var Temporal=typeof module!=='undefined'&&module.exports?require('./temporal'):root.TemporalContext;
  var Answers=typeof module!=='undefined'&&module.exports?require('./answer-context'):root.AnswerContext;
  var Bindings=typeof module!=='undefined'&&module.exports?require('./episode-bindings'):root.EpisodeBindings;
  var PAST = /(^|\s)(ранее|раньше|отмечал(?!ю)|был(?:а|о|и)?|было|были|болел|в детстве|давно|в\s+\d+(\s*[-–]\s*\d+)?\s+(год|лет)|в\s+(19|20)\d\d(?!\d)(\s*(г|года?)(?![а-яё]))?|в\s+(подростковом|юношеском|школьном)\s+возрасте|в\s+юности|в\s+молодости|в\s+школе)/i; // «в 2021 г» — прошлое; «с 2021» — нет
  var CURRENT = /(отмечаю|беспоко(?:ит|ят)|бывает|часто|постоянно|иногда|недел[юи]\s+назад|последний|сейчас|в настоящее время|усилил|за последнее время|испытываю|присутству|стал\s)/i;
  var VERY_RARE = /крайне\s+редко/i;
  // Повторяемость в ответах анкеты: отменяет вывод «однократно».
  var REPEAT = /(^|[^а-яё])(часто|иногда|редко|изредка|регулярн[а-яё]*|постоянн[а-яё]*|всегда|ежедневн[а-яё]*|периодическ[а-яё]*|бывает|бывают|пару\s+раз|несколько\s+раз|неоднократн[а-яё]*)(?![а-яё])|(^|[^0-9])([2-9]|\d{2,})\s*-?х?\s*раз|(?:примерно|около)\s*(?:[2-9]|\d{2,})(?=\s*(?:[,.;]|$))/i;
  // Значимы даже однократно (решение эксперта 11.10.2026): синдром Рейно, онемение / слабость половины тела, кровотечения, обмороки.
  var CUR_TEXT = '', KB_LISTS = null, ACTIVE_KB = null, ICD_EXPAND = null, QUESTIONNAIRE_SCHEMA = [], ALL_ITEMS = []; // ALL_ITEMS — все проявления анкеты (жалоба из картины может уйти в другое направление)
  // Текст жалобы для правил — с расшифровкой кодов МКБ-10 (KB.icdExpand): код оценивается как его название словами.
  // Показывается врачу по-прежнему дословный текст анкеты (it.texts).
  function icdX(t) { return ICD_EXPAND ? ICD_EXPAND(t) : t; } // текст анкеты текущего разбора — для условий «значимо однократно, если нет объяснения»
  var ONCE_SIGNIFICANT = ['raynaud', 'numb', 'paresis', 'hemorrhoids', 'hematuria', 'hemoptysis', 'gi_blood', 'syncope']; // по умолчанию; рабочее значение — из данных (KB.LISTS, data/misc.js)
  // Low-frequency wording used by clients is broader than the literal «редко».
  // Remove explicit negation and let explicit frequent/persistent wording win
  // when both descriptions occur in the same answer.
  var RARE = /(^|\s)редко|изредка|не\s+(?:очень\s+)?часто|нечасто|от\s+случая\s+к\s+случаю|время\s+от\s+времени|раз\s+в\s+(?:несколько|[2-9]\d*(?:\s*[-–—]\s*\d+)?)\s+месяц[а-яё]*/i;
  var FREQUENT = /(?:^|\s)(?:часто|постоянн[а-яё]*|ежедневн[а-яё]*|всегда|кажд[а-яё]*\s+(?:день|недел|месяц))(?:$|\s)/i;
  function rareFrequency(text) {
    var t=String(text||'').toLowerCase().replace(/ё/g,'е').replace(/не\s+редко|не\s+(?:очень\s+)?часто|нечасто/gi,' ');
    return RARE.test(t)&&!FREQUENT.test(t);
  }
  var DYSFUNCTION = /месяц|госпитал|лежал|ограничени|нарушени|держалась/i;
  // Однократность, разрешение, объяснимая причина, отрицание.
  // «Больше не повторялось» — пациент сам закрывает эпизод: красный флаг не выше сомнительного (решение эксперта 11.10.2026).
  var NO_RECUR = /больше\s+не\s+(повтор|было|возника|случал)|не\s+повтор(ял|ял[ао]сь|яется)/i;
  // Однократный эпизод год назад и раньше (решение эксперта 13.10.2026): красный флаг не выше сомнительного.
  function longAgo(t) {
    if (/\d+\s*(года?|лет)\s+назад|(^|[^а-яё])(год|полгода)\s+назад|давно|в\s+детстве|в\s+(подростковом|юношеском|школьном)\s+возрасте|в\s+юности|в\s+молодости|в\s+школе/i.test(t)) return true;
    var m, re = /(^|[^0-9])в\s+((19|20)?\d\d)\s*(г|год)/gi, now = new Date().getFullYear();
    while ((m = re.exec(t))) { var y = +m[2]; if (y < 100) y += 2000; if (y < now) return true; }
    return false;
  }
  var ONCE = /больше\s+не\s+(повтор|было|возника|случал)|не\s+повтор(ял|ял[ао]сь|яется)|однократн|единичн|однажды|разов(о|ый|ая|ое)|(^|[^а-яё0-9])(один|1)\s+раз(?![а-яё])(?!\s+в\s)/i;
  // Прошло или не беспокоит: в том числе «ничего не болит», «никак не мешает», «срослось без последствий».
  var RESOLVED = /(сейчас|уже|больше)\s+(этого|такого)\s+(нет|не\s+бывает)|(сейчас|больше|давно|уже)\s+не\s+(беспоко|болит|болят|отмеча|наблюда|появля|возника|повторя|обостря)|(?:обострени|рецидив|проявлен)[а-яё]*\s+не\s+было|прош(ло|ла|ли)(\s+(сам|после|без|бесследно)|\s*$|[,.;])|вылечил|излечен|ничего\s+не\s+(болит|беспоко)|никак\s+не\s+(мешает|беспоко|ограничива)|ничем\s+не\s+(мешает|беспоко)|без\s+(каких[\s-]*(либо|то)\s+)?последстви|(зажил|сросл)[а-яё]*\s+(без\s+последствий|нормально|хорошо|правильно)|жалоб\s+(сейчас\s+)?нет|(сейчас|в\s+настоящее\s+время|на\s+данный\s+момент)\s+(нет|отсутству)/i;
  // Последний эпизод год и более назад (риск 4, 12.10.2026): «последний раз 3 года назад», «последний раз в 2022 году», «в 22 году».
  var LAST_LONG = /последн[а-яё]*\s+(раз|эпизод|приступ|обострени)[а-яё]*\s+(был[аио]?\s+)?((\d+|два|три|четыре|пять|несколько|пару|много)\s*(года?|лет)|полгода|год)\s+назад|последн[а-яё]*\s+(раз|эпизод|приступ|обострени)[а-яё]*\s+(был[аио]?\s+)?в\s+((19|20)?\d\d)\s*(г|год)/i;
  RESOLVED = anyOf(RESOLVED, { test: function (t) {
    var m = LAST_LONG.exec(t); if (!m) return false;
    if (!m[8]) return true;
    var y = +m[8], now = new Date().getFullYear(); if (y < 100) y += 2000;
    return y < now;
  } });
  var EXPLAINED = /(^|[^а-яё])(дтп|авари[ия]|аварии|сотрясени[а-яё]*)(?![а-яё])|(после|почле|посе|посл|псле)\s+(дтп|авари[а-яё]*|травм[а-яё]*|удара|падени[а-яё]*|операци[а-яё]*|наркоза|отравлени[а-яё]*|алкогол[а-яё]*|прививк[а-яё]*|бессонной\s+ночи)|на\s+фоне\s+(высокой\s+)?(температур[а-яё]*|орви|гриппа|простуд[а-яё]*|отравлени[а-яё]*|алкогол[а-яё]*|стресса|ангины)|при\s+(высокой\s+)?температур[а-яё]*|во\s+время\s+(гриппа|орви|простуд[а-яё]*|болезни|ангины)|в\s+результате\s+(травм[а-яё]*|дтп|авари[а-яё]*)|(при|на\s+фоне)\s+(отмен[а-яё]*|абстинен[а-яё]*)|фебрильн|похмел/i;
  // Сохраняющиеся последствия: однократное событие нельзя закрыть, если остался след.
  var RESIDUAL = /(^|\s)стал[аи]?\s|с\s+тех\s+пор|остал[аиоя]?с[ья]|дефект|вмятин|деформаци|рубец|шрам|до\s+сих\s+пор|сохраня[ею]тся|не\s+прош(ло|ла|ли)|хромот|ограничени/i;
  RESIDUAL = anyOf(RESIDUAL, notAfter(/последстви/i, /без\s(?:каких[\s-]*(?:либо|то)\s)?$/i)); // «без последствий» — не след (без lookbehind, дефект D3)
  var RECUR = /несколько\s+раз|неоднократн|регулярн|(^|\s)часто|постоянно|раз\s+в\s+(день|недел|месяц|год)|\d+\s*[-–]\s*\d+\s+раз|(?:примерно|около)\s*(?:[2-9]|\d{2,})(?=\s*(?:[,.;]|$))/i;
  RECUR = anyOf(RECUR, notAfter(/(^|[^а-яё])повтор(яется|яются|ялось|ялись|ялся|ялась|яющ)/i, /не\s$/i, 1)); // «не повторялось» — не повторяемость
  var NEG_BEFORE = /(^|[\s,(])(не|нет|ни|без|отрица[а-яё]*|отсутству[а-яё]*)[\s:«"“]+([а-яё]+[\s«"“]+){0,2}$/i;
  var NEG_AFTER = /^[а-яё]*[\s»"”]*(?:без\s+(?:причин[аы]?|повод[аы]?)[\s»"”]*)?[-–—:]?\s*(?:(?:сердц[а-яё]*|в\s+работе\s+сердц[а-яё]*)\s+)?(нет|не\s+(беспоко[а-яё]*|отмеча[а-яё]*|было|наблюда[а-яё]*|падал|терял|случал|возника|замеча|видел|быва|встреча|появля|испытыва|страда|болел|диагностир|выявля|обнаружива)|отсутству|отрица)/i;
  // Фразы о течении, частоте и давности, относящиеся к предыдущей жалобе.
  var ATTACH_ANY = /повтор|регулярн|постоянн|периодическ|часто|редко|раз\s+в\s|с\s+тех\s+пор|до\s+сих\s+пор|больше\s+не|сейчас|прош(ло|ла|ли)|беспоко|причин|после\s+этого|с\s+того/i;
  // Решение эксперта 12.10.2026: нераспознанная фраза с частотой, длительностью, повторяемостью, количеством или давностью
  // («За последний год было несколько раз») — контекст предыдущей фразы, а не новая жалоба: прикрепляется к ней.
  var CTX_ATTACH = /(^|[^а-яё])(раз[а]?|разу)([^а-яё]|$)|однажды|единожды|впервые|несколько|многократн|не\s*однократн|пару|пульсир|где-то\s+на\s+(?:\d+|шест[а-яё]*|сем[а-яё]*|восем[а-яё]*|девят[а-яё]*)\s+из\s+(?:10|десяти)|\d+\s*(раз|р\.|дн|сут|час|мин|недел|месяц|мес\.|год|лет|г\.)|(^|[^а-яё])(за|в\s+течени[ея]|на\s+протяжении|последн[а-яё]*|прошл[а-яё]*|кажды[а-яё]*|ежедневн|еженедельн|ежемесячн|ежегодн|около|примерно|почти|уже|давно|недавно|с\s+детства|с\s+\d{4}|в\s+\d{4}|до\s+\d+|по\s+(утрам|вечерам|ночам|выходным))([^а-яё]|$)|(^|[^а-яё])(год[а-яё]*|лет|месяц[а-яё]*|недел[ьиюя][а-яё]*|дн[яеи][а-яё]*|сутк[а-яё]*|час[а-яё]*|минут[а-яё]*|ночь[юи]?|ночам|утр[оа]м?|вечер[а-яё]*)([^а-яё]|$)|длит|длил|продолжа|сезонн|весн|осен|летом|зимой/i;
  var RELATIVE_ONLY = /^(у\s+)?(пра)?(бабушк[аеи]|дедушк[аеи]|дед[а]?|бабул[яи]|тет[яи]|тёт[яи]|дяд[яи]|мам[аеы]|пап[аеы]|отец|отц[аеу]|мать|матер[иь]|брат[а]?|сестр[аы]|родител[иья]|двоюродн[а-яё]*\s+[а-яё]+)([,\s]+(и\s+)?(пра)?(бабушк[аеи]|дедушк[аеи]|тет[яи]|дяд[яи]|мам[аеы]|пап[аеы]|отец|мать|брат[а]?|сестр[аы]))*[.,!]?$/i;
  var ANSWER_ONLY = /^(было\s+(\d+|пару|несколько|один|много)\s+раз[а]?|(\d+|пару|несколько)\s+раз[а]?\s+было|часто|чато|иногда|иногдв|иногдп|редко|очень\s+редко|всегда|почти\s+всегда|да|было|возможно|присутствует|один\s+раз|1\s+раз|пару\s+раз(\s+было)?|\d+\s+раз[а]?(\s+было)?|раз\s+в\s+(день|неделю|месяц|год)|ежедневно|постоянно|периодически|время\s+от\s+времени)[.,!]?$/i;
  var ATTACH_START = /^(нет\s+в\s|перед\s|связываю|связан[оа]?\s+с|скорее\s+всего|видимо|наверное|очень\s|вс[её]\s+чаще|пару\s+раз|да,?\s|меньше\s+\d|больше\s+\d|нет\s+обострен|(январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*\s+\d{4}|цитрус|кофе|жирн|остр[а-яё]+\s+(пищ|ед)|дома\s|стал[аио]?\s|был[аио]?\s|может\s+быть|проявлени|когда\s|изредка|вроде|не\s+совсем|тогда\s|(месяц|недел|год|день|дня|дней)[а-яё]*\s+назад|иногда|часто|редко|крайне|постоянно|внезапн|жгуч|после|при\s|в\s|во\s|на\s|до\s|если|чаще|обычно|раз\s|длительн|ощущени|не\s|две|три|один|одна|\d|(боль\s+)?(усилива|ослабева|уменьша|проходит|возника|появля|провоцир|отда[её]т|иррадиир|сопровожда|длится|бывает|случается|время\s+от\s+времени)|отравлени|на\s+фоне|за\s+грудиной|с\s+(левой|правой)\s+сторон|слева|справа|колющ|давящ|ноющ|тупая|острая|сжимающ)/i;

  function lowerFirst(s) { return /^[А-ЯЁA-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); }
  function uniqArr(a) { var o = []; a.forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }

  // Проверки «перед совпадением» без lookbehind (дефект D3: Safari до 16.4 lookbehind не поддерживает).
  // notAfter(re, before, grp): есть совпадение re, перед которым текст НЕ оканчивается на before; grp — номер группы-границы в начале re.
  function notAfter(re, before, grp) {
    var g = new RegExp(re.source, re.flags.indexOf('g') < 0 ? re.flags + 'g' : re.flags);
    return { test: function (s) {
      g.lastIndex = 0; var m;
      while ((m = g.exec(s))) { var p = m.index + (grp && m[grp] ? m[grp].length : 0); if (!before.test(s.slice(0, p))) return true; if (!m[0]) g.lastIndex++; }
      return false;
    } };
  }
  function anyOf() { var a = arguments; return { test: function (s) { for (var i = 0; i < a.length; i++) if (a[i].test(s)) return true; return false; } }; }
  // Именные болезни и устойчивые сочетания: после них заглавная буква — не начало новой фразы («болезнь Бехтерева»).
  var EPON_END = /(?:[Бб]олезн[а-яё]*|[Сс]индром[а-яё]*|[Аа]номали[а-яё]*|[Оо]перац[а-яё]*|[Гг]рыж[а-яё]*|[Пп]учк[а-яё]*|[Нн]ожк[а-яё]*|[Сс]имптом[а-яё]*|[Пп]роб[а-яё]*|[Тт]риад[а-яё]*|[Тт]етрад[а-яё]*|[Кк]лассификаци[а-яё]*|[Шш]кал[а-яё]*|[Мм]етод[а-яё]*|[Рр]ефлекс[а-яё]*|[Фф]еномен[а-яё]*|[Пп]ереломо?[а-яё]*|[Кк]ист[а-яё]*|[Оо]пухол[а-яё]*|[Мм]альформаци[а-яё]*|[Ии]нфекци[а-яё]*|[Кк]лапан[а-яё]*|по|д-р|[Дд]октор[а-яё]*)$/;

  function norm(s) { return s.replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim(); }

  // Разбивает поток ответов анкеты на фразы: новая фраза начинается с заглавной буквы перед строчной.
  function segment(content, free) {
    var t = norm(content), quotedAbsence = [];
    var protectedEponyms=[];
    t=t.replace(/м[эе]лл?ори\s*[-–—]\s*вейс[с]?[а-яё]*/gi,function(value){protectedEponyms.push(value);return '__clinical_eponym_'+(protectedEponyms.length-1)+'__';});
    // Не разрываем «перечень жалоб» внутри явно отрицаемой цитаты: отрицание стоит после её закрытия.
    t = t.replace(/«[^»]*»(?=\s*(отсутству|нет|не\s+беспоко))|“[^”]*”(?=\s*(отсутству|нет|не\s+беспоко))|"[^"]*"(?=\s*(отсутству|нет|не\s+беспоко))/gi, function(q) {
      quotedAbsence.push(q); return '__quoted_absence_' + (quotedAbsence.length - 1) + '__';
    });
    // A semicolon marks a clause boundary in checkbox comments too; otherwise
    // unrelated past facts in one answer inherit each other's symptoms and timing.
    t = t.replace(/;\s*/g, '\n');
    // После отрицания потери сознания следующий рассказ может описывать другой эпизод.
    t = t.replace(/(сознание[^.!?\n]{0,28}не\s+теря[а-яё]*[.!?])\s+(?=(?:а\s+)?(?:один|два|три|четыре|\d+)\s+раз)/gi,'$1\n');
    // Сокращение из заглавных букв также начинает новый ответ после точки.
    t = t.replace(/([.!?])[^\S\n]+(?=[А-ЯЁ]{2,9}(?:[-–— ]+\d+)?\s*(?:[-–—:,]|(?:да|нет)(?![а-яё])|$))/g,'$1\n');
    // QuestionStar flattens an answer and its free-text comment with a middle dot
    // (for example, "Задержка яичек · в 6 лет ..."). Keep that structural
    // boundary in every block; answer ownership still links the fragments.
    t = t.replace(/\s*[·•]\s*/g, '\n');
    // Числовой хвост после запятой («плохое зрение, где-то -7», «сахар, примерно 14») остаётся в той же фразе.
    if (free) t = t.replace(/[.;!?]+(\s+|$)|\s*[•·▪–—-]\s+(?!\d)|,\s+(?!(?:(?:где-то|где\s+то|примерно|около|почти|порядка|до|по|приблизительно|вроде)\s+)?(?:[-−–+]\s*)?\d|(?:где-то|примерно|около|почти)?\s*(?:минус|плюс)\s)|\s+и\s+(?=[а-яё]+\s)/g, '\n');
    // Однословная самостоятельная жалоба после «и» — отдельная единица, как после запятой.
    if (free) t = t.replace(/\s+и\s+(?=(?:изжога|охриплость|рвота|тошнота|одышка|кашель|запор|понос|головокружение|сердцебиение|жажда|бессонница|слабость|утомляемость|онемение|потливость|зябкость)(?:$|[\s,.;!?]))/gi, '\n');
    return t
      .split(/\n+/).reduce(function (acc, line) {
        // Th12 / Th 12 is a vertebral level, not a new capitalized sentence.
        // Новая фраза — заглавная буква после пробела, кроме именных сочетаний (EPON_END) — без lookbehind (дефект D3).
        line.split(/\s+(?![Tt][Hh]\s*\d)(?=[А-ЯЁA-Z][а-яёa-z])/).forEach(function (part, k) {
          if (k > 0 && acc.length && (EPON_END.test(acc[acc.length - 1]) || /(?:Ig[AGM]|антител[а-яё]*)\s+к$/i.test(acc[acc.length - 1]))) acc[acc.length - 1] += ' ' + part; else acc.push(part);
        });
        return acc;
      }, [])
      .map(function (s) { return s.replace(/__quoted_absence_(\d+)__/g, function(m,n){return quotedAbsence[+n];}).replace(/__clinical_eponym_(\d+)__/g,function(m,n){return protectedEponyms[+n];}).replace(/^[\s,.;:–-]+|[\s,;:]+$/g, '').trim(); })
      .filter(Boolean);
  }

  function findBlockDef(KB, name) {
    for (var i = 0; i < KB.BLOCKS.length; i++) if (KB.BLOCKS[i].re.test(name)) return KB.BLOCKS[i];
    return null;
  }

  // Разбор текста анкеты на разделы «Анамнез» / «Жалобы» и блоки систем.
  // Строки объективного осмотра (измерения).
  var MEASURE = /^(рост|вес|масса\s+тела|имт|индекс\s+массы\s+тела|ад|артериальное\s+давление|пульс|чсс|сатурация|spo2|температура|окружность\s+талии)\s*:/i;
  function parse(text, KB) {
    var lines = text.split('\n'), nextOffset = 0;
    var section = 'cx', blocks = {}, order = [], cur = null, sawSection = false;
    function get(def, rawName) {
      var id = def ? def.id : 'x_' + rawName.toLowerCase().replace(/[^а-яёa-z0-9]+/gi, '_');
      if (!blocks[id]) { blocks[id] = { id: id, title: def ? def.title : rawName, hx: [], cx: [], free: !def || def.id === 'general' }; order.push(id); }
      return blocks[id];
    }
    lines.forEach(function (raw) {
      var start = nextOffset;
      nextOffset += raw.length + 1;
      var line = norm(raw.replace(/\r/g, ''));
      function append(content) {
        var b = cur.block, section = cur.section;
        if (!b.ranges) b.ranges = { hx: [], cx: [] };
        b.ranges[section].push({ start: start, end: start + raw.length, sectionKey: cur.sourceSection || cur.block.id });
        b[section].push(content);
      }
      if (!line) return;
      if (/^анамнез\s*:?\s*$/i.test(line)) { section = 'hx'; sawSection = true; cur = null; return; }
      if (/^жалобы\s*:?\s*$/i.test(line)) { section = 'cx'; sawSection = true; cur = null; return; }
      if (/^медицинский протокол/i.test(line)) return;
      // Раздел «Объективные данные»: строки «Рост: …», «ИМТ: …», «АД: …» — измерения, а не блоки систем;
      // строка остаётся целиком («ИМТ: 32»), чтобы показатель распознавался вместе с названием.
      if (/^объективные\s+данные\s*:?\s*$/i.test(line)) { cur = { block: get(null, 'Объективные данные'), section: 'cx', obj: true }; return; }
      if (MEASURE.test(line)) { cur = { block: get(null, 'Объективные данные'), section: 'cx', obj: true }; append(line.replace(/:\s*(\S)/, function (m, c) { return ': ' + c.toLowerCase(); })); return; }
      var m = line.match(/^([^:]{2,60}):\s*(.*)$/);
      // Отрицание перед двоеточием — часть высказывания, а не название системы.
      if (m && (/^(отрица[а-яё]*|отсутству[а-яё]*|не\s+беспокоит)$/i.test(m[1].trim()) || /^у\s+/i.test(m[1].trim()) && FAMILY.test(m[1]))) m = null;
      // Перенос строки внутри фразы (анкета из PDF): строка со строчной буквы без заголовка продолжает предыдущую.
      if (!m && cur && !cur.obj && /^[а-яё]/.test(line)) {
        var arr = cur.block[cur.section];
        if (arr.length && !/[.!?;]$/.test(arr[arr.length - 1])) { arr[arr.length - 1] += ' ' + line; cur.block.ranges[cur.section][arr.length-1].end = start + raw.length; return; }
      }
      if (m) {
        var def = findBlockDef(KB, m[1].trim());
        if (def || (/^[А-ЯЁ]/.test(m[1]) && m[1].trim().split(/\s+/).length <= 4)) {
          cur = { block: get(def, m[1].trim()), section: section, sourceSection: section+'|'+start };
          if (m[2]) append(m[2]);
          return;
        }
      }
      // Строка без заголовка системы: свободный текст, проявления будут распределены по системам автоматически.
      if (!cur) cur = { block: get(findBlockDef(KB, 'Общие жалобы'), 'Общие жалобы'), section: section };
      append(line);
    });
    return { blocks: order.map(function (id) { return blocks[id]; }), sawSection: sawSection };
  }

  // Опечатки и ошибки в словах: слово, не совпадающее ни с одной основой словаря, сравнивается с основами
  // по расстоянию Дамерау–Левенштейна (пропуск, лишняя, заменённая или переставленная буква):
  // до 2 правок для слов до 8 букв, 3 — для 9–12 букв, 4 — от 13 букв. Первая буква должна совпадать.
  // Словарь и кэш исправлений хранятся при базе правил (KB), а не глобально.
  function lexicon(KB) {
    if (KB._lex) return KB._lex;
    var LEX;
    var set = {};
    var known = {};
    function words(re) { return (re.source.replace(/\[[^\]]*\]/g, ' ').replace(/\(\?<?[!=][^)]*\)/g, ' ').match(/[а-яё]{4,}/gi) || []).map(function (w) { return w.toLowerCase(); }); }
    KB.SPECS.forEach(function (s) {
      words(s.re0 || s.re).forEach(function (w) { set[w] = 1; known[w] = 1; });
      // Основы из расширенного шаблона: слово в другой форме («смывался») уже знакомо и не исправляется.
      words(s.re).forEach(function (w) { known[w] = 1; });
    });
    // Правильно написанные обычные слова (тексты Расписания, пример анкеты, частые слова анкет) не исправляются.
    var plain = {};
    var texts = [KB.COMMON_WORDS || '', KB.RU_WORDS || ''];
    if (KB.RB && KB.RB.sections) KB.RB.sections.forEach(function (sec) { sec.articles.forEach(function (a) { texts.push(a.title); a.items.forEach(function (it) { texts.push(it.t); }); }); });
    if (KB.PLAIN_TEXT) texts.push(KB.PLAIN_TEXT);
    texts.join(' ').toLowerCase().replace(/[а-яё]{5,}/g, function (w) { plain[w] = 1; return w; });
    LEX = { list: Object.keys(set), byFirst: {}, known: {}, plain: plain };
    LEX.list.forEach(function (w) { (LEX.byFirst[w[0]] = LEX.byFirst[w[0]] || []).push(w); });
    Object.keys(known).forEach(function (w) { (LEX.known[w[0]] = LEX.known[w[0]] || []).push(w); });
    LEX.cache = {};
    KB._lex = LEX;
    return LEX;
  }
  // Цена замены буквы. Настоящая опечатка — перепутанные гласные, парные согласные (д/т, г/к…), соседние клавиши;
  // замена непохожей согласной стоит как две правки, чтобы правильное слово не «исправлялось» в другое
  // («невролог» → «невроз», «отрывками» → «отрыжками», «торца» → «тоска»).
  var VOWELS = 'аеёиоуыэюя';
  var PAIRS = ['бп', 'вф', 'гк', 'дт', 'жш', 'зс', 'гх', 'кх', 'цс', 'чщ', 'шщ', 'ьъ', 'ий', 'йи', 'ее', 'её'];
  var KBD = ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
  var KPOS = {}; KBD.forEach(function (row, r) { for (var i = 0; i < row.length; i++) KPOS[row[i]] = [r, i + r * 0.5]; });
  var SUB_COST = {};
  function subCost(a, b) {
    var key = a + b; if (SUB_COST[key] !== undefined) return SUB_COST[key];
    var c = 2;
    if (VOWELS.indexOf(a) >= 0 && VOWELS.indexOf(b) >= 0) c = 1;
    else if (PAIRS.some(function (p) { return p.indexOf(a) >= 0 && p.indexOf(b) >= 0; })) c = 1;
    else if (KPOS[a] && KPOS[b] && Math.abs(KPOS[a][0] - KPOS[b][0]) <= 1 && Math.abs(KPOS[a][1] - KPOS[b][1]) <= 1) c = 1;
    return (SUB_COST[key] = c);
  }
  // Минимальное расстояние между основой и началом слова (основа + любое окончание).
  function prefixDist(stem, w, k) {
    var n = stem.length, m = w.length, prev2 = null, prev = [], cur, i, j;
    for (j = 0; j <= m; j++) prev[j] = j;
    for (i = 1; i <= n; i++) {
      cur = [i];
      var rowMin = cur[0];
      for (j = 1; j <= m; j++) {
        var c = stem[i - 1] === w[j - 1] ? 0 : subCost(stem[i - 1], w[j - 1]);
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
        if (i > 1 && j > 1 && stem[i - 1] === w[j - 2] && stem[i - 2] === w[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v; if (v < rowMin) rowMin = v;
      }
      if (rowMin > k) return { d: k + 1 };
      prev2 = prev; prev = cur;
    }
    var best = { d: k + 1, len: 0 };
    for (j = Math.max(1, n - k); j <= Math.min(m, n + k); j++) if (prev[j] <= k && (best.len === 0 || prev[j] + 0.6 * (m - j) < best.d + 0.6 * (m - best.len))) best = { d: prev[j], len: j };
    return best;
  }
  function fixWord(KB, w) {
    var lw = w.toLowerCase();
    if (lw.length < 5 || !/^[а-яё]+$/.test(lw)) return w;
    var L = lexicon(KB), FIX_CACHE = L.cache, cands = L.byFirst[lw[0]] || [];
    if (FIX_CACHE[lw] !== undefined) return FIX_CACHE[lw] || w;
    // Слово уже совпадает с основой словаря — не трогаем.
    if (L.plain[lw] || (KB.MED && KB.MED.isTerm(lw))) { FIX_CACHE[lw] = ''; return w; }
    var kn = L.known[lw[0]] || [], knownLen = 0;
    for (var i = 0; i < kn.length; i++) {
      if (kn[i].indexOf(lw) === 0 || lw === kn[i]) { FIX_CACHE[lw] = ''; return w; }
      if (lw.indexOf(kn[i]) === 0 && kn[i].length > knownLen) knownLen = kn[i].length;
    }
    var best = null;
    cands.forEach(function (st) {
      if (st.length < 5 || Math.abs(st.length - lw.length) > lw.length) return;
      // Допуск правок: до 8 букв — 2, 9–12 букв — 3, от 13 букв — 4.
      var ml = Math.min(st.length, lw.length), k = ml >= 13 ? 4 : ml >= 9 ? 3 : 2;
      // Не больше одной правки на 4 буквы основы: короткая основа после двух правок — уже другое слово
      // («отрыв|ками» ≠ «отрыг», «торца» ≠ «тоска»). У основы из 5 букв первые три буквы совпадают («миопея» → «миопия»).
      k = Math.min(k, Math.max(1, Math.floor(st.length / 4)));
      if (st.length === 5 && st.slice(0, 3) !== lw.slice(0, 3)) return;
      var r = prefixDist(st, lw, k);
      // Последняя буква основы совпадает или отличается как типичная опечатка («гастрид» → «гастрит»):
      // нельзя «дописать» основу внутри другого слова («невро|лог» → «невроз»).
      var lc = st[st.length - 1], wc = lw[r.len - 1];
      if (r.len && lc !== wc && subCost(lc, wc) !== 1) return;
      // При двух и более правках первые две буквы должны совпадать.
      if (r.d >= 2 && st.slice(0, 2) !== lw.slice(0, 2)) return;
      // Остаток после основы — только окончание (до 3 букв): «геморой» = «геморо(й)», а не «меди|цинский».
      // Лучший вариант — меньше правок и меньше непокрытый остаток слова.
      var rest = lw.length - r.len, cost = r.d + 0.6 * rest;
      if (r.d <= k && rest <= (st.length >= 8 ? 4 : 3) && (!best || cost < best.cost || cost === best.cost && st.length > best.st.length)) best = { d: r.d, st: st, len: r.len, cost: cost };
    });
    // Слово начинается со знакомой основы: исправляем, только если одна правка покрывает слово заметно дальше
    // («бронх|ыт» → «бронхит»), иначе это обычная форма слова («смыв|ался»).
    if (best && knownLen && !(best.d === 1 && best.len >= knownLen + 2)) best = null;
    var fixed = best ? best.st + lw.slice(best.len) : '';
    FIX_CACHE[lw] = fixed;
    return fixed || w;
  }
  function fixTypos(KB, seg) {
    (KB.spellingRules || []).forEach(function (r) { seg = seg.replace(r[0], r[1]); });
    return seg.replace(/[А-Яа-яЁё]+/g, function (w) {
      // «Радикулярный» is a valid odontological adjective (e.g. radicular
      // cyst). The approximate spell-corrector otherwise rewrites it as
      // «радикулитный», creating a false spinal diagnosis/profile.
      if (/^радикулярн[а-яё]*$/i.test(w)) return w;
      return fixWord(KB, w);
    });
  }

  // Наследственный анамнез: заболевание или жалоба относятся к родственнику, а не к пациенту.
  // Проверяется только фрагмент фразы (между знаками препинания), где найдено проявление.
  var FAMILY = /(^|[^а-яё])у\s+(?:(?:близк|ближайш|кровн|родн|многих|некотор|обоих|всех|одн)[а-яё]*\s+)?(мам|матер|отц|пап|брат|сестр|прабабушк|прадедушк|бабушк|бабул|дедушк|деда|деду|родител|родн[ыо]|родственник|дяд|тёт|тет|сын|доч|двоюродн)[а-яё]*|(^|[^а-яё])(мама|мать|отец|папа|брат|сестра|бабушка|дедушка|дед|родители|родственники|дядя|тётя|тетя)\s+(\S+\s+){0,2}(болел|болеет|болеют|страдал|страдает|страдают|умер|скончал|перен[её]с|лечил|лечит|лечатся|состоит\s+на\s+учёте|состоит\s+на\s+учете)[а-яё]*|наследствен|(^|[^а-яё])в\s+(семье|роду)|по\s+(материнской|отцовской|маминой|папиной)\s+линии|по\s+линии\s+(матери|отца|мамы|папы)|семейн[а-яё]*\s+(анамнез|предрасположен)/i;
  function clauseAt(seg, idx, len) {
    var st = Math.max(seg.lastIndexOf(',', idx), seg.lastIndexOf(';', idx), seg.lastIndexOf('.', idx), seg.lastIndexOf('·', idx)) + 1;
    var ends = [',', ';', '.', '·'].map(function (c) { var k = seg.indexOf(c, idx + len); return k < 0 ? seg.length : k; });
    var en = Math.min.apply(null, ends);
    // Ответы анкеты склеиваются без точки: «Ранее было искривление позвоночника У родственников …» — новое предложение
    // начинается с заглавной буквы после строчной, и родственник из него не относится к предыдущему.
    var re = /[а-яё)]\s+(?=[А-ЯЁ](?:[а-яё]|\s))/g, m;
    // Именные болезни («болезнь Бехтерева», «синдром Иценко–Кушинга») — не начало нового предложения.
    var EPON = /(болезн|синдром|паралич|тетрад|мальформац|аномали|феномен|отек|отёк|опухол|язв|контрактур|перелом|тирео?идит|зоб|пузыр|кист)[а-яё]*$/i;
    while ((m = re.exec(seg))) { if (EPON.test(seg.slice(0, m.index + 1))) continue; var b = m.index + m[0].length; if (b <= idx) st = Math.max(st, b); else if (b >= idx + len) { en = Math.min(en, m.index + 1); break; } }
    return seg.slice(st, en);
  }
  // Родственник: в той же части фразы («у мамы диабет») или перед ней через запятую («У ближайших родственников, была подагра»).
  // «У меня и у мамы …» — заболевание и у пациента.
  var FAM_LEAD = /у\s+(?:\S+\s+)?(родственник|мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител)[а-яё]*\s*[,:\-–]\s*((был|есть|стоял|выставл)[а-яё]*\s+)?$/i;
  var FAM_TOO = /(мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител|родственник)[а-яё]*\s+(тоже|также)|(тоже|также)\s+(есть\s+)?у\s+(мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител|родственник)/i;
  var ME_TOO = /у\s+меня\s+(тоже|также|то\s+же\s+самое|аналогично)|и\s+у\s+меня(?![а-яё])|у\s+меня\s+и\s+у/i;
  var OTHER_PERSON = /(^|[^а-яё])у\s+(?:\S+\s+)?(жен[аыеу]|муж[аеу]?|супруг[аиуе]?|друг[аеу]?|друзей|подруг[аиеу]|знаком[а-яё]*|коллег[аиеу]?|сосед[а-яё]*|ребён[а-яё]*|ребен[а-яё]*|дет[еяй][а-яё]*|сын[ау]?|дочер[иь]|дочк[аиеу])([^а-яё]|$)|(?:^|[^а-яё])(?:этот|тот)\s+человек[а-яё]*|(?:^|[^а-яё])у\s+(?:него|неё|не[её]|них)(?=$|[^а-яё])/i;
  // Страхи в свободных ответах часто разделены несколькими словами: «переживаю,
  // что меня внезапно может схватить инсульт». Короткое окно в 3 слова теряло
  // модальность, и страх превращался в названный диагноз.
  var FEAR_BEFORE = /((боюсь|опасаюсь|страшусь|переживаю|беспокоюсь)(?:\s*[,—:]?\s*(за|что|из-за|по\s+поводу))?|(хочу|хотел[аи]?\s+бы|нужно|надо)\s+(проверить|исключить|обследоваться)(\s+на)?)\s+(\S+\s+){0,8}$/i;
  var NEG_RESULT = /^[\sA-Za-z0-9.]{0,6}[\s—:–-]*((антител[а-яё]*|анализ[а-яё]*|тест[а-яё]*|маркер[а-яё]*|пцр|результат[а-яё]*)\s*[—:–-]?\s*)?(отрицательн|не\s+обнаружен|не\s+выявлен)/i;
  function notMe(s, seg, mi, me, before, after) {
    // Explicit lifetime absence can follow the whole noun phrase, not just the matched root.
    if (/^[а-яё]*(?:\s+[а-яё-]+){0,3}\s+никогда\s+не\s+(?:было|бывало|возникало|наблюдалось)(?=$|[\s.!?])/i.test(after)) return 'признак прямо отрицается';
    if (OTHER_PERSON.test(clauseAt(seg, mi, me - mi)) && !ME_TOO.test(seg)) return 'о другом человеке';
    var clause = (s.dx || s.noso) ? clauseAt(seg, mi, me - mi) : '';
    var explicitDiagnosis = /(?:диагноз|диагностир|(?:врач|мне)\s+(?:поставил|установил|подтвердил)|подтвержд[её]н[а-яё]*|по\s+анализам|в\s+документ[а-яё]*)/i.test(clause);
    if ((s.dx || s.noso) && !explicitDiagnosis && FEAR_BEFORE.test(before)) return 'опасение, не диагноз';
    if ((s.dx || s.noso) && NEG_RESULT.test(after)) return 'отрицательный результат обследования';
    return null;
  }
  function isFamilyAt(seg, idx, len) {
    var cl = clauseAt(seg, idx, len);
    // «Гипертония, мама тоже» — болезнь у пациента (и у родственника).
    if (FAM_TOO.test(seg.slice(idx, idx + len + 40))) return false;
    if (/у\s+меня\s+(и|тоже)/i.test(cl)) return false;
    // Ответ анкеты «Подагра · У двоюродного дяди»: короткое уточнение о родственнике сразу после названия.
    var tail = seg.slice(idx + len, idx + len + 60);
    // Ответ анкеты — родственник одним словом сразу после болезни: «Системная красная волчанка · Прабабушка», «Подагра Дедушка».
    if (/^[\s,.:·-]*(пра)?(бабушк[аеи]|дедушк[аеи]|дед|бабул[яи]|тет[яи]|тёт[яи]|дяд[яи]|мам[аеы]|пап[аеы]|отец|отц[аеу]|мать|матер[иь]|брат[а]?|сестр[аы]|родител[иья]|двоюродн[а-яё]*\s+\S+)(?![а-яё])/i.test(tail)) return true;
    var ft = /^[\s,.:·-]*(\S+\s+){0,2}?у\s+(?:\S+\s+)?(родственник|мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител)[а-яё]*(\s+\S+)?\s*([.,;·]|$)/i.exec(tail);
    // …но не «У ближайших родственников, была подагра»: там уточнение относится к следующему названию.
    if (ft && !/у\s+меня/i.test(ft[0]) && !/^\s*(был|есть|стоял|выставл|диагноз|болел)/i.test(tail.slice(ft[0].length))) return true;
    // Ответ анкеты сразу после родственника без знака препинания: «заболевания крови у отца Гепатит-С».
    if (/у\s+(?:\S+\s+)?(родственник|мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител)[а-яё]*\s+$/i.test(seg.slice(Math.max(0, idx - 40), idx))) return true;
    return FAMILY.test(cl) || FAM_LEAD.test(seg.slice(Math.max(0, idx - 60), idx));
  }
  function famSpec(KB, s) {
    KB._fam = KB._fam || {};
    if (!KB._fam[s.id]) KB._fam[s.id] = Object.assign({}, s, { sig: 'context', dx: 0, hx: undefined, noso: undefined, family: true,
      label: 'Наследственность: ' + (function (l) { return /^[А-ЯЁA-Z]{2}/.test(l) ? l : lowerFirst(l); })(s.label.replace(/^Диагноз:\s*/, '')) });
    return KB._fam[s.id];
  }
  // Быстрый отбор шаблонов (дефект D10). Шаблоны собраны из сотен словоформ, и основное время разбора уходило на компиляцию
  // и прогон регулярных выражений по каждой фразе. Шаблон делится на ветви верхнего уровня («А|Б|В»); для каждой ветви
  // из её текста выводятся наборы строк, каждый из которых обязательно представлен во фразе хотя бы одной строкой.
  // Фраза, где какого-то набора нет, ветвь не проверяет; ветвь компилируется только при первой нужной проверке.
  // Результат совпадает с проверкой целого шаблона: берётся самое левое совпадение, при равенстве — ветвь, стоящая раньше.
  var GATE_MAX = 64;
  function topBranches(src) {
    var out = [], depth = 0, inCls = false, st = 0;
    for (var i = 0; i < src.length; i++) {
      var c = src.charAt(i);
      if (c === '\\') { i++; continue; }
      if (inCls) { if (c === ']') inCls = false; continue; }
      if (c === '[') inCls = true;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === '|' && depth === 0) { out.push(src.slice(st, i)); st = i + 1; }
    }
    out.push(src.slice(st));
    // Ветвь целиком в скобках («(А|Б)») делится дальше: для положения и текста совпадения скобки ничего не меняют.
    return [].concat.apply([], out.map(function (b) { var g = wholeGroup(b); return g !== null ? topBranches(g) : [b]; }));
  }
  function wholeGroup(b) {
    if (b.charAt(0) !== '(' || b.charAt(b.length - 1) !== ')' || /^\(\?[=!<]/.test(b)) return null;
    var depth = 0, inCls = false;
    for (var i = 0; i < b.length; i++) {
      var c = b.charAt(i);
      if (c === '\\') { i++; continue; }
      if (inCls) { if (c === ']') inCls = false; continue; }
      if (c === '[') inCls = true;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0 && i < b.length - 1) return null;
    }
    return b.slice(b.charAt(1) === '?' ? 3 : 1, -1);
  }
  // Обязательные строки для текста шаблона — в виде «или из и»: [[[«а»,«б»],[«в»]], [[«г»]]] означает
  // («а» или «б») и «в» — либо «г». null — ограничение не выводится, ветвь проверяется всегда.
  var DNF_MAX = 16;
  function gateOf(src) {
    var i = 0;
    if (src === '(?!)') return [];
    function cross(a, b) { if (a.length * b.length > GATE_MAX) return null; var o = []; a.forEach(function (x) { b.forEach(function (y) { if (o.indexOf(x + y) < 0) o.push(x + y); }); }); return o; }
    function score(r) { if (!r) return -1; var m = Infinity; r.forEach(function (x) { if (x.length < m) m = x.length; }); return m * 1000 - r.length; }
    function good(r) { return r && r.indexOf('') < 0 && score(r) >= 1500 ? r : null; }
    // Слишком длинное «или» сводится к одному набору: из каждого варианта берётся его самый сильный набор.
    function collapse(d) {
      if (d.length <= DNF_MAX) return d;
      var or = [];
      for (var k = 0; k < d.length; k++) {
        var b = null; d[k].forEach(function (r) { if (score(r) > score(b)) b = r; });
        if (!b) return [[]];
        b.forEach(function (x) { if (or.indexOf(x) < 0) or.push(x); });
      }
      return [good(or) ? [or] : []];
    }
    function withSet(d, r) { return r ? d.map(function (c) { return c.concat([r]); }) : d; }
    var ANY = { ex: null, dnf: [[]] }, EMPTY = { ex: [''], dnf: [[]] };
    function lit(ch) { return { ex: [ch.toLowerCase()], dnf: [[]] }; }
    function cls() {
      var neg = src.charAt(i) === '^', set = [], wide = neg; if (neg) i++;
      while (i < src.length && src.charAt(i) !== ']') {
        var c = src.charAt(i++);
        if (c === '\\') { var e = src.charAt(i++); if (/[sSdDwWbB]/.test(e)) { wide = true; continue; } c = e === 'n' ? '\n' : e === 't' ? '\t' : e; }
        if (src.charAt(i) === '-' && i + 1 < src.length && src.charAt(i + 1) !== ']') {
          var hi = src.charAt(i + 1); i += 2; if (hi === '\\') hi = src.charAt(i++);
          if (hi.charCodeAt(0) - c.charCodeAt(0) > 12) { wide = true; continue; }
          for (var k = c.charCodeAt(0); k <= hi.charCodeAt(0); k++) set.push(String.fromCharCode(k));
          continue;
        }
        set.push(c);
      }
      i++;
      if (wide || set.length > 12) return ANY;
      var lc = []; set.forEach(function (x) { x = x.toLowerCase(); if (lc.indexOf(x) < 0) lc.push(x); });
      return { ex: lc, dnf: [[]] };
    }
    function atom() {
      var c = src.charAt(i++);
      if (c === '(') {
        var look = false;
        if (src.charAt(i) === '?') {
          var n = src.charAt(i + 1);
          if (n === ':') i += 2;
          else if (n === '=' || n === '!') { i += 2; look = true; }
          else if (n === '<' && (src.charAt(i + 2) === '=' || src.charAt(i + 2) === '!')) { i += 3; look = true; }
          else if (n === '<') i = src.indexOf('>', i) + 1;
          else throw 0;
        }
        var r = alt(); if (src.charAt(i) !== ')') throw 0; i++;
        return look ? EMPTY : r;
      }
      if (c === '[') return cls();
      if (c === '.') return ANY;
      if (c === '^' || c === '$') return EMPTY;
      if (c === '\\') {
        var e = src.charAt(i++);
        if (e === 'b' || e === 'B') return EMPTY;
        if (/[sSdDwW0-9]/.test(e)) return ANY;
        if (e === 'u' || e === 'x') { var len = e === 'u' ? 4 : 2, code = parseInt(src.substr(i, len), 16); i += len; if (isNaN(code)) throw 0; return lit(String.fromCharCode(code)); }
        return lit(e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e);
      }
      if (c === '*' || c === '+' || c === '?') throw 0;
      return lit(c);
    }
    function quant(a) {
      var c = src.charAt(i), min, max, m;
      if (c === '*') { min = 0; max = Infinity; i++; }
      else if (c === '+') { min = 1; max = Infinity; i++; }
      else if (c === '?') { min = 0; max = 1; i++; }
      else if (c === '{' && (m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i)))) { i += m[0].length; min = +m[1]; max = m[2] ? (m[3] ? +m[3] : Infinity) : min; }
      else return a;
      if (src.charAt(i) === '?') i++;
      if (min === 0) return max === 1 && a.ex && a.ex.length < GATE_MAX ? { ex: a.ex.indexOf('') < 0 ? a.ex.concat(['']) : a.ex, dnf: [[]] } : ANY;
      return { ex: min === 1 && max === 1 ? a.ex : null, dnf: withSet(a.dnf, good(a.ex)) };
    }
    function seq() {
      var cur = [''], dnf = [[]], whole = true;
      while (i < src.length && src.charAt(i) !== '|' && src.charAt(i) !== ')') {
        var a = quant(atom()), x = a.ex ? cross(cur, a.ex) : null;
        // Точный набор строк атома уже учтён в cur; его собственные ограничения нужны, только если атом в cur не вошёл.
        if (x) { cur = x; continue; }
        whole = false; dnf = withSet(dnf, good(cur));
        var ad = a.ex && a.ex.length <= GATE_MAX ? [[]] : a.dnf, o = [];
        dnf.forEach(function (c1) { ad.forEach(function (c2) { o.push(c1.concat(c2)); }); });
        dnf = collapse(o);
        cur = a.ex && a.ex.length <= GATE_MAX ? a.ex : [''];
      }
      return { ex: whole ? cur : null, dnf: withSet(dnf, good(cur)) };
    }
    function alt() {
      var parts = [seq()];
      while (src.charAt(i) === '|') { i++; parts.push(seq()); }
      if (parts.length === 1) return parts[0];
      var ex = [], dnf = [];
      parts.forEach(function (p) {
        if (ex) { if (!p.ex) ex = null; else p.ex.forEach(function (x) { if (ex.indexOf(x) < 0) ex.push(x); }); if (ex && ex.length > GATE_MAX) ex = null; }
        dnf = dnf.concat(p.dnf);
      });
      return { ex: ex, dnf: collapse(dnf) };
    }
    try {
      var r = alt(); if (i < src.length) return null;
      var d = r.ex ? (good(r.ex) ? [[r.ex]] : [[]]) : r.dnf;
      return d.some(function (c) { return !c.length; }) ? null : d;
    } catch (e) { return null; }
  }
  function gatePass(g, lc) {
    if (!g) return true;
    for (var c = 0; c < g.length; c++) {
      var conj = g[c], ok = true;
      for (var k = 0; k < conj.length && ok; k++) { var r = conj[k], hit = false; for (var j = 0; j < r.length && !hit; j++) hit = lc.indexOf(r[j]) >= 0; ok = hit; }
      if (ok) return true;
    }
    return false;
  }
  function splitOf(KB, i) {
    var s = KB.SPECS[i], C = KB._split || (KB._split = []);
    if (!C[i]) {
      var br = topBranches(s.re.source);
      C[i] = br.map(function (x) { return { src: x, gate: gateOf(x), re: br.length === 1 ? s.re : null }; });
    }
    return C[i];
  }
  // Совпадение шаблона KB.SPECS[i] во фразе seg (lc — та же фраза строчными) — как s.re.exec(seg).
  function specExec(KB, i, seg, lc) {
    var s = KB.SPECS[i], br = splitOf(KB, i), m = null, any = false;
    for (var k = 0; k < br.length; k++) {
      var b = br[k];
      if (!gatePass(b.gate, lc)) continue;
      any = true;
      // Числовой шаблон читает группы совпадения — для него проверяется целый шаблон.
      if (s.num) break;
      if (!b.re) b.re = new RegExp(b.src, s.re.flags);
      var x = b.re.exec(seg);
      if (x && (!m || x.index < m.index)) m = x;
    }
    if (s.num && any) m = s.re.exec(seg);
    if (KB._gateCheck) { var f = s.re.exec(seg); if (!f !== !m || f && (f.index !== m.index || f[0] !== m[0])) KB._gateCheck.push(s.id + ' ‹' + seg + '›'); }
    return m;
  }
  function explicitDenial(before) {
    return /^(я\s+)?отрица[а-яё]*\s*:?\s*[^,;.!?]*$/i.test(before.trim()) &&
      !/(^|\s)(но|зато|однако|а)\s/i.test(before);
  }
  function negatedListBefore(before) {
    var clause = before.split(/[.!?;:]/).pop();
    if (/(^|\s)(но|однако|зато|сейчас|теперь|потом)\s/i.test(clause)) return false;
    var m = /(?:^|[\s,(])(?:не\s+(?:был[оаи]?|наблюдал[а-яё]*|замечал[а-яё]*|отмечал[а-яё]*|испытывал[а-яё]*|беспокоил[а-яё]*)|нет|отсутству[а-яё]*|отрица[а-яё]*)\s+([^.!?;:]*)$/i.exec(clause);
    if (!m || !/[а-яё]/i.test(m[1]) || /(^|\s)(но|однако|зато|сейчас|теперь|потом)\s/i.test(m[1])) return false;
    return /^[\s,()«»"“”а-яё-]+$/i.test(m[1]);
  }
  function negatedListAfter(after) {
    var clause = after.split(/[.!?;:]/)[0];
    if (/(^|\s)(но|однако|зато|сейчас|теперь|потом)\s/i.test(clause)) return false;
    var m = /[,\s]+(?:и\s+)?(?:нет|не\s+было|отсутству[а-яё]*|отрица[а-яё]*)\s*$/i.exec(clause);
    if (!m || m.index > 70) return false;
    var list = clause.slice(0, m.index);
    if (!list || /(?:но|однако|зато|сейчас|теперь|потом)\s/i.test(list)) return false;
    return /^[\s,()«»"“”а-яё-]+$/i.test(list);
  }
  function negatedQuotedPhrase(before, after) {
    var close = before.lastIndexOf('«') > before.lastIndexOf('»') ? '»' :
      before.lastIndexOf('“') > before.lastIndexOf('”') ? '”' :
      (before.match(/"/g) || []).length % 2 ? '"' : null;
    if (!close) return false;
    var end = after.indexOf(close);
    return end >= 0 && NEG_AFTER.test(after.slice(end + 1));
  }
  function scanSpecs(KB, seg, section, multi) {
    var out = [], lc = seg.toLowerCase(), stopped = false;
    for (var i = 0; i < KB.SPECS.length; i++) {
      var s = KB.SPECS[i];
      // A first complaint does not hide an explicitly enabled independent one.
      // Keep legacy precedence for every other concept and the v1 comparator.
      if (stopped && (!s.additive || s.additiveWhen && !s.additiveWhen.test(seg))) continue;
      if (s.only && s.only !== section) continue;
      // Запрещающий контекст самой фразы (segNot): слово есть, но во фразе означает другое («замирания в сердце» — не абсансы,
      // «отёк дёсен» — не сердечные отёки, «боль усиливается при кашле» — не жалоба на кашель); проверяется следующий шаблон.
      if (s.segNot && s.segNot.test(seg)) continue;
      var m = specExec(KB, i, seg, lc);
      // Числовой критерий: уровень значения определяет, какое проявление распознано (достоверный признак, подозрение, норма).
      if (m && s.num) { var g = s.num(m, seg); if (!g || !s.grades[g]) continue; s = s.grades[g]; }
      if (m) {
        // Начало совпадения — с первой буквы: «начало слова» в шаблоне и в режиме старого браузера захватывает предшествующий
        // пробел или знак, и проверки «перед совпадением» (отрицание, родственник) видели бы обрезанный текст (дефект D3).
        var mi = m.index, me = m.index + m[0].length;
        while (mi < me && !/[а-яёa-z0-9]/i.test(seg.charAt(mi))) mi++;
        var before = seg.slice(0, mi), after = seg.slice(me);
        // Исключение перед совпадением (spec.notBefore): «куриная слепота», «межпозвонковая грыжа», «жажда, пью много».
        if (s.notBefore && s.notBefore.test(before)) continue;
        // «Диагноз у меня не нашли» — отрицательный результат, даже если между ними есть местоимение.
        var negativeResult = s.dx && /^\s*(?:у\s+меня|мне)?\s*не\s+(?:нашли|обнаружили|выявили|подтвердили|ставили|диагностировали)(?![а-яё])/i.test(after);
        // Орган после «темнело в глазах» относится к симптому, не к удалённому объекту.
        if (s.id==='op_eye' && /(?:по)?темнел[а-яё]*\s+в\s+глаз|потемнени[а-яё]*\s+в\s+глаз|мутнел[а-яё]*\s+в\s+глаз/i.test(m[0])) continue;
        // Страх будущего эпизода не доказывает, что эпизод уже был.
        var anticipated = s.id === 'syncope' &&
          /(?:а\s+вдруг|боюсь,?\s+что|опасаюсь,?\s+что|страх,?\s+что)\s+(?:я\s+)?(?:упаду\s+в|потеряю|будет|случится)\s*$/i.test(before);
        var spasmOnly = s.id==='n_seiz' && /судорог[а-яё]*[^.;!?]{0,44}(?:икрах|икре|икроножных\s+мышцах)[^.;!?]{0,48}сознание\s+(?:при\s+этом\s+)?не\s+теряю/i.test(seg);
        var negativeAnswer = /^\s*[-–—:]\s*(?:нет|отрицаю)\s*(?=$|[,.!?;])/i.test(after);
        if (negativeResult || negativeAnswer || anticipated || spasmOnly || NEG_BEFORE.test(before) || NEG_AFTER.test(after) || negatedQuotedPhrase(before, after) || explicitDenial(before) || negatedListBefore(before) || negatedListAfter(after)) { out.negated = (out.negated || []).concat(s); if (!multi) { if (!KB.additiveRecognition) break; stopped = true; } continue; }
        // Не о пациенте (ложные срабатывания, 12.10.2026): другой человек («у жены», «у друга», «у ребёнка»), опасение или желание
        // проверить («боюсь инсульта»), отрицательный результат анализа («гепатит B — антитела отрицательные»).
        var nm = notMe(s, seg, mi, me, before, after);
        if (nm) { out.negated = (out.negated || []).concat(Object.assign({}, s, { negWhy: nm })); if (!multi) { if (!KB.additiveRecognition) break; stopped = true; } continue; }
        if (isFamilyAt(seg, mi, me - mi)) {
          out.push(famSpec(KB, s));
          // «У мамы гипертония, у меня тоже» — и наследственность, и болезнь пациента (риск 5, 12.10.2026).
          if (ME_TOO.test(seg)) out.push(s);
          if (!multi && !s.dx && !(s.multiWhen && s.multiWhen.test(seg))) { if (!KB.additiveRecognition) break; stopped = true; } continue;
        }
        out.push(s);
        // Названный диагноз не мешает распознать симптом в той же фразе.
        if (!multi && !s.dx && !s.isNum && !(s.multiWhen && s.multiWhen.test(seg))) { if (!KB.additiveRecognition) break; stopped = true; }
      }
    }
    return out;
  }
  // Исправление опечаток только добавляет распознанное: исходный текст разбирается как есть,
  // исправленный — лишь дополняет тем, чего в исходном не нашлось.
  // Кэш распознавания: проверка «изменит ли ответ итог» перезапускает разбор анкеты для каждой сомнительной жалобы,
  // и без кэша длинная анкета разбиралась десятки секунд. Результат зависит только от фразы, раздела, режима и контекста.
  function matchSpecs(KB, seg, section, multi, ctx) {
    var C = KB._mcache || (KB._mcache = { n: 0, m: {} });
    var key = section + '|' + (multi ? 1 : 0) + '|' + seg + '|' + (ctx || '');
    var hit = C.m[key];
    if (hit) { var cp = hit.slice(); cp.negated = hit.negated; return cp; }
    var res = matchSpecs0(KB, seg, section, multi);
    res = ctx ? withContext(KB, res, seg, ctx, section) : res;
    if (C.n > 20000) { C.m = {}; C.n = 0; }
    C.m[key] = res; C.n++;
    var out = res.slice(); out.negated = res.negated; return out;
  }
  // Контекст фразы: соседние куски той же строки анкеты. Шаблоны с wide ищутся во всём окне
  // («перелом с пластиной, функция не нарушена»); шаблон с ctxNot отменяется противоречащим соседом («жажда, пью много»).
  function withContext(KB, res, seg, ctx, section) {
    var out = res.filter(function (s) { return !(s.ctxNot && s.ctxNot.test(ctx)); }).map(function (s) {
      // Общее проявление уточняется контекстом соседних кусков (одышка + «тяжелее выдохнуть» → экспираторная одышка).
      var sw = (s.ctxSwap || []).filter(function (r) { return r[0].test(ctx); })[0];
      return sw ? KB.SPECS.filter(function (x) { return x.id === sw[1]; })[0] || s : s;
    });
    out.negated = res.negated;
    // Иносказания переводятся один раз на фразу, а не для каждого шаблона (иначе разбор длинной анкеты занимал десятки секунд).
    var base = null, lcB, lcC = ctx.toLowerCase();
    if (ctx !== seg) KB.SPECS.forEach(function (s, i) {
      if (!s.wide || (s.only && s.only !== section) || out.some(function (x) { return x.id === s.id; })) return;
      if (base === null) { base = KB.normalizeLay ? KB.normalizeLay(ctx) : ctx; lcB = base.toLowerCase(); }
      if (specExec(KB, i, base, lcB) || specExec(KB, i, ctx, lcC)) out.push(s);
    });
    return out;
  }
  function matchSpecs0(KB, seg, section, multi) {
    // Код МКБ-10 сразу заменяется расшифровкой (с кодом): дальше фраза разбирается как написанная словами, в том числе опечатки.
    seg = icdX(seg);
    // Иносказательное выражение переводится в медицинское и становится основным прочтением фразы
    // («больно ходить по маленькому» → «больно мочеиспускание», а не боль в стопах при ходьбе).
    var base = KB.normalizeLay ? KB.normalizeLay(seg) : seg;
    var a = scanSpecs(KB, base, section, multi);
    // Перевод иносказания ничего не дал — исходная фраза разбирается как есть.
    if (base !== seg && !a.length && !(a.negated && a.negated.length)) a = scanSpecs(KB, seg, section, multi);
    // Дополнительные прочтения: с исправленными опечатками (и их переводом).
    var fixed = fixTypos(KB, seg);
    var alt = [fixed];
    // Усилители мешают точному сопоставлению, но исходный текст остаётся для оценки частоты и функции.
    // «Не сильно» не превращаем в «не»: это слабая выраженность, а не отсутствие жалобы.
    var unpadded = seg.replace(/(^|\s)(сильно|очень|жутко|прямо|прям|аж)(?=\s)/gi, function(m, space, word, offset) {
      return /(^|[^а-яё])не\s+$/i.test(seg.slice(0, offset + space.length)) ? m : space;
    }).replace(/\s{2,}/g, ' ');
    if (unpadded !== seg && !a.length && !(a.negated && a.negated.length)) alt.push(KB.normalizeLay ? KB.normalizeLay(unpadded) : unpadded);
    if (KB.normalizeLay) { var n2 = KB.normalizeLay(fixed); if (n2 !== fixed) alt.push(n2); }
    alt = alt.filter(function (x) { return x !== seg && x !== base; });
    if (!alt.length) return a;
    var b = [];
    alt.forEach(function (x) { var r = scanSpecs(KB, x, section, true); r.forEach(function (s) { if (!b.some(function (y) { return y.id === s.id; })) b.push(s); }); if (r.negated) b.negated = (b.negated || []).concat(r.negated); });
    var has = function (arr, s) { return arr.some(function (x) { return x.id === s.id; }); };
    var neg = (a.negated || []).concat((b.negated || []).filter(function (s) { return !has(a.negated || [], s); }));
    var out;
    if (!a.some(function (s) { return !s.dx; }) || multi) out = a.concat(b.filter(function (s) { return !has(a, s) && !has(neg, s); }));
    else out = a.concat(b.filter(function (s) { return !has(a, s) && (s.dx || s.additive && (!s.additiveWhen || s.additiveWhen.test(seg)) && !has(neg, s)); }));
    if (neg.length) out.negated = neg;
    return out;
  }

  // Распознаёт проявления внутри одного блока.
  // Ссылка на медицинский документ или врача (дата, справка, выписка, заключение, протокол, приём, «врач …»); отметки об отсутствии
  // («не обследовался», «по врачам не ходил», «мед документов нет») — не ссылки.
  var DOC_REF = /^(?![^]*(не\s+обследова|не\s+ходил|(документ|выписк|справк)[а-яё]*\s+(не|нет)(?![а-яё])|(нет|без)\s+(мед[а-яё.]*\s+)?(документ|выписок|справок)))[^]*(\d{1,2}\.\d{1,2}\.\d{2,4}|справк|выписк|заключени|протокол|документ|при[её]м[а-яё]*\s+(врача|у\s+врача)|консультаци|(^|[^а-яё])врач)/i;
  function extract(KB, block, input) {
    var currentSource = null, currentBinding = null, owners = {};
    var familyPrefix = /^у\s+(?:(?:ближайших|близких|кровных)\s+)?родственников\s*:/i;
    var items = [], unknown = [], negated = [], supportingInfo = [], saidNo = false, last = null, lastSet = [];
    // Единица жалобы — вопрос анкеты (фраза) со своими ответами; ответы прикрепляются к последней единице (дефект D1).
    function remember(unit, seg) {
      if (currentSource) {
        unit.sourceSection=currentSource.sourceSection;
        if(currentBinding)unit.answer=currentBinding;
      }
      if (currentSource) (unit.spans || (unit.spans = [])).push({ text: seg, source: currentSource });
    }
    function toUnit(it, seg) {
      var u = it.units[it.units.length - 1];
      if (currentBinding) {
        var own=it.units.filter(function(unit){return unit.answer && unit.answer.id===currentBinding.id;});
        if(own.length)u=own[own.length-1];
        else if(currentSource && currentSource.start<currentBinding.labelEnd){
          u={t:[],s:it.hasCx?'cx':'hx'};it.units.push(u);
        }
      }
      if (!u) { u = { t: [], s: 'cx' }; it.units.push(u); }
      u.t.push(seg); remember(u, seg);
      if(currentBinding && currentSource && currentSource.start<currentBinding.labelEnd){
        var answerOwners=owners[currentBinding.id]||(owners[currentBinding.id]=[]);
        if(answerOwners.indexOf(it)<0)answerOwners.push(it);
      }
    }
    function byId(id, fam) { for (var i = items.length - 1; i >= 0; i--) if (items[i].id === id && !!items[i].family === !!fam) return items[i]; return null; }
    function addRaw(spec, seg, section) {
      var it = byId(spec.id, spec.family);
      if (it) { it.texts.push(seg); it.units.push({ t: [seg], s: section }); if (section === 'hx') it.hasHx = true; else it.hasCx = true; }
      else { it = { id: spec.id, spec: spec, texts: [seg], units: [{ t: [seg], s: section }], hasHx: section === 'hx', hasCx: section === 'cx', block: block.id, family: !!spec.family }; items.push(it); }
      return it;
    }
    function add(spec, seg, section, sourceHint) {
      var context = KB.contextGate ? KB.contextGate(spec, seg, section, block.id, sourceHint) : null;
      if(context&&context.replacementSpec)spec=context.replacementSpec;
      var fragments = context ? context.fragments : [seg], result = null;
      fragments.forEach(function(fragment){
        // A removed assertion can change multi-match priority. Recognize the accepted
        // assertion again so a discarded question cannot add generic duplicate signs.
        if(context && context.filtered){
          var accepted=matchSpecs(KB,fragment,section,block.free||/[,;]\s*[а-яё]/i.test(fragment));
          if(!accepted.some(function(s){return s.id===spec.id && !!s.family===!!spec.family;}))return;
        }
        result = addRaw(spec, fragment, section);
        remember(result.units[result.units.length - 1], fragment);
        if(context&&context.question){var unit=result.units[result.units.length-1];if(unit)unit.question=context.question;}
        if(context){
          result.contextMentions=(result.contextMentions||[]).concat(context.mentions);
          result.contextRelations=(result.contextRelations||[]).concat(context.relations||[]);
          var boundUnit=result.units[result.units.length-1];if(boundUnit)boundUnit.contextRelations=context.relations||[];
        }
      });
      return result;
    }
    ['hx', 'cx'].forEach(function (section) {
      var segs = [], segLine = [], segDenied = [], segHints = [];
      block[section].forEach(function (c, li) {
        var denied = /^\s*(я\s+)?отрица[а-яё]*\s*:/i.test(c), cursor = 0, occurrence = Object.create(null);
        var range = block.ranges && block.ranges[section][li];
        var raw = range ? input.slice(range.start, range.end) : '';
        var row = range && (KB.questionRanges||[]).find(function(q){return q.start>=range.start && q.start<range.end;});
        var within = raw.indexOf(c), rawCursor = within < 0 ? 0 : within;
        segment(c, block.free).forEach(function (x, j) {
          var pos = c.indexOf(x, cursor);
          if (j && (pos < 0 || /[.!?;]/.test(c.slice(cursor, pos)))) denied = false;
          if (/^(но|зато|однако|а)\s/i.test(x)) denied = false;
          segs.push(x); segLine.push(li); segDenied.push(denied);
          var rawPos = raw.indexOf(x, rawCursor), source = null, conflict = null;
          if (rawPos >= 0) {
            rawCursor = rawPos + x.length;
            source = { start: range.start + rawPos, end: range.start + rawCursor, quote: x, origin: 'questionnaire', sourceSection:range.sectionKey };
            if(row && source.start>=row.start && source.end<=row.end){source.questionId=row.row.question_id;source.questionPrompt=row.row.questionText||'';}
            // Keep a small window from the same answer/line so certainty or negation in
            // the adjacent sentence is not lost when recognition splits it into claims.
            var answerText=row&&source.start>=row.start&&source.end<=row.end?row.row.text:raw;
            var answerBase=row&&source.start>=row.start&&source.end<=row.end?row.start:range.start;
            var answerStart=source.start-answerBase, answerEnd=source.end-answerBase;
            if(answerStart>=0&&answerEnd<=answerText.length) source.nearbyText=answerText.slice(Math.max(0,answerStart-140),Math.min(answerText.length,answerEnd+140));
            if(row && source.start>=row.start && source.end<=row.end){
              var part=(row.row.parts||[]).find(function(part){
                return source.start>=row.start+part.start && source.end<=row.start+part.end;
              });
              if(part){source.optionId=part.optionId;source.role=part.role;source.column=part.column;
                if(part.role==='option' && part.optionId){
                  var denial=row.row.parts.find(function(other){
                    return other.role==='comment' && other.optionId===part.optionId &&
                      /^нет[.!]?$/i.test(row.row.text.slice(other.start,other.end).trim());
                  });
                  if(denial)conflict={start:row.start+denial.start,end:row.start+denial.end,quote:row.row.text.slice(denial.start,denial.end),origin:'questionnaire',questionId:source.questionId,optionId:part.optionId,role:'comment',column:denial.column};
                }
              }
            }
          }
          segHints.push({content:c,source:source,answer:source && Answers.at(block.answerScopes,source.start),conflict:conflict,familyAnswer:familyPrefix.test(raw.trim()) && !/(?:^|[^а-яё])(?:у меня|мне поставили|я болею)(?![а-яё])/i.test(x),occurrence:occurrence[x]||0});occurrence[x]=(occurrence[x]||0)+1;
          if (pos >= 0) cursor = pos + x.length;
        });
      });
      last = null; lastSet = []; var uOpen = -1;
      segs.forEach(function (seg, idx) {
        currentSource = segHints[idx].source;
        currentBinding = segHints[idx].answer;
        var previousSource=idx>0 && segHints[idx-1].source;
        if(currentSource && previousSource && currentSource.sourceSection!==previousSource.sourceSection){
          last=null;lastSet=[];uOpen=-1;
        }
        var owned=currentBinding && owners[currentBinding.id];
        var isComment=!!(currentSource && currentBinding && currentSource.start>=currentBinding.labelEnd);
        if(isComment && !owned){last=null;lastSet=[];}
        if(isComment && owned){lastSet=owned.slice();last=lastSet[lastSet.length-1];}
        if(!currentBinding && idx>0 && segHints[idx-1].answer){last=null;lastSet=[];}

        if(isComment && owned && /^(?:не\s+(?:знаю|помню|могу\s+(?:сказать|оценить))|сложно\s+(?:сказать|оценить))[^.!?]*[.!?]?$/i.test(seg) && !/[,;]\s*но\s/i.test(seg)){
          owned.forEach(function(it){
            var unit=it.units.filter(function(u){return u.answer && u.answer.id===currentBinding.id;}).slice(-1)[0];
            if(unit)(unit.uncertainComments||(unit.uncertainComments=[])).push({text:seg,source:currentSource});
          });
          supportingInfo.push({type:'uncertain-comment',text:seg,label:'Неопределённое пояснение к ответу'});
          return;
        }
        if(isComment && owned && /^нет[.!]?\s*·?$/i.test(seg.trim())){
          owned.forEach(function(it){
            it.texts.push(seg);toUnit(it,seg);
            // In flattened multi-option answers, an explicit “Нет” can be
            // attached to the option owner but land in a separate unit. Keep
            // that unit negative too; otherwise the bare answer is re-read as
            // a positive current assertion during stage 1.
            (it.units||[]).filter(function(unit){return unit.answer&&unit.answer.id===currentBinding.id;})
              .forEach(function(unit){unit.questionnaireAnswer='negative';});
          });
          return;
        }
        if (/^нет$/i.test(seg)) { if (section === 'cx' && segs.length > 1) saidNo = true; return; }
        // Служебная отметка анкеты («мед. документов нет») — не жалоба и не «не распознано».
        // Ссылка на документ или врача не выбрасывается (решение эксперта 12.10.2026): пациенты пишут «врач такой-то, диагноз такой-то»
        // («Справка после приема, 13.04.2024, врач кардиолог, эссенциальная гипертензия») — фраза разбирается как обычная.
        if (KB.SERVICE && KB.SERVICE.test(seg) && !DOC_REF.test(seg)) return;
        var det = null;
        for (var d = 0; d < KB.DETAILS.length; d++) if (KB.DETAILS[d].re.test(seg)) { det = KB.DETAILS[d]; break; }
        if (det) {
          var target = byId(det.to);
          if (target) { target.texts.push(seg); target.units.push({ t: [seg], s: section }); remember(target.units[target.units.length-1], seg); last = target; lastSet = [target]; uOpen = -1; return; }
        }
        var ctx = [idx - 1, idx, idx + 1].filter(function (j) { return j >= 0 && j < segs.length && segLine[j] === segLine[idx]; }).map(function (j) { return segs[j]; }).join(', ');
        // Перечень через запятую в одной фразе («боль в груди при нагрузке, одышка при подъёме») — распознаются все пункты.
        // Ответ анкеты — родственник отдельной фразой после болезни («Подагра · Дедушка», «Системная красная волчанка · Прабабушка»):
        // распознанное в предыдущей фразе относится к родственнику.
        if (last && RELATIVE_ONLY.test(seg)) {
          // Если родственник уже назван в предыдущей фразе («У близких родственников был диабет · Папа»), это уточнение — пациентское не трогаем.
          var prevFam = idx > 0 && FAMILY.test(segs[idx - 1]);
          lastSet.forEach(function (it) { if (!prevFam && !it.family && it.texts.length === 1) { it.spec = famSpec(KB, it.spec); it.family = true; } it.texts.push(seg); toUnit(it, seg); });
          return;
        }
        // Короткий ответ анкеты («Часто», «Редко», «Один раз») признаков не содержит — шаблоны не проверяются, ответ прикрепляется как обычно.
        var matchingSeg = segDenied[idx] && !/^\s*(я\s+)?отрица/i.test(seg) ? 'Отрицаю: ' + seg : seg;
        var specs = last && ANSWER_ONLY.test(seg) ? [] : matchSpecs(KB, matchingSeg, section, block.free || /[,;]\s*[а-яё]/i.test(seg), segDenied[idx] ? null : ctx);
        if (specs.negated) specs.negated.forEach(function (s) { negated.push({ label: s.label, home: s.home, text: seg, why: s.negWhy }); });
        // Отрицательная отметка — самостоятельный ответ, а не комментарий к предыдущей жалобе.
        if (!specs.length && (specs.negated || /^[^,;.!?]{1,90}\s*[-–—:]\s*(?:нет|отрицаю)\s*(?:[,;.!?]|$)/i.test(seg))) {
          last=null;lastSet=[];uOpen=-1;return;
        }
        if (specs.length) {
          // Более точное проявление вытесняет общее (например, «потеря сознания с судорогами» и «обмороки»).
          var sup = [].concat.apply([], specs.map(function (s) { return s.supersedes || []; }));
          // Значение ниже порога установления диагноза вытесняет и само название нозологии («сколиоз 1 степени» — не подтверждённый сколиоз категории «В»).
          var supNoso = [].concat.apply([], specs.map(function (s) { return s.supNoso || []; }));
          specs = specs.filter(function (s) { return sup.indexOf(s.id) < 0 && !supNoso.some(function (n) { return s.noso === n || ((KB.NOSO[n] || {}).verified || []).indexOf(s.id) >= 0; }); });
          // Название нозологии не дублирует уже распознанный в той же фразе анамнез той же системы («отит в анамнезе», «сколиоз»).
          // Названный диагноз важнее записи «… в анамнезе»: запись без диагноза отсеялась бы как фактор риска («у меня сколиоз»).
          specs = specs.filter(function (o) { return o.noso || o.dx || o.consequence || o.hx !== 'verified' || !specs.some(function (s) { return s !== o && s.noso && (o.home === s.home || ((KB.NOSO[s.noso] || {}).verified || []).indexOf(o.id) >= 0); }); });
          // Предыдущий фрагмент той же строки заканчивается родственником («…заболевания крови у отца · Гепатит-С») — ответ о нём.
          if (idx > 0 && segLine[idx - 1] === segLine[idx] && /у\s+(?:\S+\s+)?(родственник|мам|матер|отц|пап|брат|сестр|бабушк|дедушк|деда|дяд|тёт|тет|родител)[а-яё]*\s*$/i.test(segs[idx - 1]))
            specs = specs.map(function (s) { return s.family ? s : famSpec(KB, s); });
          if (segHints[idx].familyAnswer) specs=specs.map(function(s){return s.family?s:famSpec(KB,s);});
          var previousSet=lastSet.slice();
          lastSet = specs.map(function (s) { return add(s, seg, section, segHints[idx]); }).filter(Boolean);
          if(isComment && owned){
            owned.forEach(function(parent){
              var unit=parent.units.filter(function(u){return u.answer && u.answer.id===currentBinding.id;}).slice(-1)[0];
              if(unit)(unit.commentFacts||(unit.commentFacts=[])).push({
                text:seg,source:currentSource,concepts:lastSet.filter(function(it){return it!==parent;}).map(function(it){return it.id;})
              });
            });
          }
          if(currentBinding && currentSource && currentSource.start<currentBinding.labelEnd){
            owners[currentBinding.id]=(owners[currentBinding.id]||[]).concat(lastSet.filter(function(it){return (owners[currentBinding.id]||[]).indexOf(it)<0;}));
          }
          if(uOpen>=0 && !currentBinding){var leading=Bindings.leadingCommentOwner(lastSet,unknown[uOpen]);if(leading){var quote=unknown[uOpen];leading.texts.splice(leading.texts.length-1,0,quote);var leadingUnit=leading.units[leading.units.length-1];if(leadingUnit)leadingUnit.t.unshift(quote);unknown.splice(uOpen,1);uOpen=-1;}}
          // A newly recognized complaint inside a comment does not close the
          // questionnaire question that owns that comment. Its following answers
          // must remain attached to that question as well as the added complaint.
          var isAdditiveComment=KB.additiveRecognition&&lastSet.some(function(it){return it.spec.additive;})&&lastSet.every(function(it){var u=it.units[it.units.length-1];return !it.family&&u&&!u.question;});
          if(isAdditiveComment)previousSet.forEach(function(it){var u=it.units[it.units.length-1],compatible=lastSet.some(function(added){return ((KB.additiveCommentPairs||{})[added.id]||[]).indexOf(it.id)>=0;});if(compatible&&!it.family&&u&&u.question&&lastSet.indexOf(it)<0){it.texts.push(seg);toUnit(it,seg);lastSet.push(it);}});
          last = lastSet[lastSet.length - 1] || null; uOpen = -1;
          return;
        }
        if(isComment && owned && owned.length){
          owned.forEach(function(it){it.texts.push(seg);toUnit(it,seg);});
          lastSet=owned.slice();last=lastSet[lastSet.length-1];uOpen=-1;return;
        }
        var words = seg.split(/\s+/).length;
        var episodeTarget=KB.contextComment&&KB.contextComment(seg,segHints[idx]),episodeItem=episodeTarget&&byId(episodeTarget,false);
        if(episodeItem){episodeItem.texts.push(seg);toUnit(episodeItem,seg);last=episodeItem;lastSet=[episodeItem];uOpen=-1;return;}
        var linkedComment=Bindings.commentOwner(lastSet,seg);
        if(linkedComment){linkedComment.texts.push(seg);toUnit(linkedComment,seg);last=linkedComment;lastSet=[linkedComment];uOpen=-1;return;}
        var support=Bindings.supportingInfo(seg);
        if(support){support.text=seg;supportingInfo.push(support);return;}
        if (last && (words <= 4 || ATTACH_START.test(seg) || ATTACH_ANY.test(seg) || CTX_ATTACH.test(seg))) {
          var pref = null;
          for (var i = items.length - 1; i >= 0; i--) if (items[i].spec.accepts && items[i].spec.accepts.test(seg)) { pref = items[i]; break; }
          if (pref) { pref.texts.push(seg); toUnit(pref, seg); }
          else lastSet.forEach(function (it) { it.texts.push(seg); toUnit(it, seg); });
          return;
        }
        // Ответ на нераспознанный вопрос анкеты («… · Часто») остаётся при этом вопросе, а не приклеивается к предыдущей жалобе (D1/D2).
        if (!last && uOpen >= 0 && (ANSWER_ONLY.test(seg) || words <= 3 || CTX_ATTACH.test(seg))) { unknown[uOpen] += ' · ' + seg; return; }
        unknown.push(seg); uOpen = unknown.length - 1; last = null; lastSet = [];
      });
    });
    items.forEach(function (it) { it.text = icdX(it.texts.join(' · ')); });
    return { items: items, unknown: unknown, negated: negated, supportingInfo: supportingInfo, saidNo: saidNo };
  }

  // Уточнение врача приоритетнее текста анкеты: если оно однозначно решает этап, решение берётся по нему.
  function byNote(fn, it, vague) {
    if (!it.notes || !it.notes.length) return null;
    var r = fn({ id: it.id, spec: it.spec, text: it.notes.join(' · '), texts: it.notes, hasCx: true, originalText:it.text, s1: it.s1 }, true);
    if (!r || vague(r)) return null;
    r.why = 'по уточнению врача: ' + r.why; r.byNote = true;
    return r;
  }

  // One context extraction boundary. Predicates are frozen to v1 semantics during migration.
  function readContext(it) {
    var t = it.text, functionalText=Bindings.functionalText(it), pastT = it.hasCx && !it.hasHx ? t.replace(/(^|\s)отмечал[аи]?(?=\s)/gi,' ') : t;
    var past = PAST.test(pastT);
    // В анамнезе результат последнего исследования может описывать текущую находку.
    var latestFinding = it.spec.numOf === 'num_stone' && !past &&
      /(?:на|по)\s+последн(?:ем|ему)\s+(?:узи|кт|мрт|исследовани[ию])(?=$|[\s,:.])/i.test(t);
    var facts = Temporal.apply(it,{dysfunction:DYSFUNCTION.test(t),past:past,current:CURRENT.test(t)||latestFinding||(it.hasCx&&!past),
      many:REPEAT.test(t)||RECUR.test(t),once:ONCE.test(t)&&!REPEAT.test(t),resolved:RESOLVED.test(t),
      explained:t.match(EXPLAINED),residual:RESIDUAL.test(t),recurring:RECUR.test(t),rare:rareFrequency(t),veryRare:VERY_RARE.test(t),functionalFlag:Strength.functional(functionalText),persistentFlag:PERSIST_RE.test(t),dailyFrequency:/ежедневн|кажд[а-яё]*\s+(день|ночь)/i.test(t),namedEligible:namedEvidence(it)},{residual:RESIDUAL,dysfunction:DYSFUNCTION,resolved:RESOLVED});
    facts.latestFinding = latestFinding;
    if(it.sectionContext)Object.keys(it.sectionContext).forEach(function(key){facts[key]=it.sectionContext[key];});
    if(it.agreed&&it.agreed.id==='remote-syncope-not-current'){
      facts.current=false;facts.past=true;facts.resolved=true;
      facts.temporal={status:'resolved',function:'unspecified',evidence:[{quote:t,ruleId:'remote-syncope-last-episode-years-ago'}],events:[]};
    }
    // The existing local-note precedence must also be visible to temporal consumers,
    // not only to stage1. Never close a note that explicitly retains a consequence.
    if(it.notes && it.notes.length){
      var nt=it.notes.join(' · '),nf=readContext({id:it.id,spec:it.spec,text:nt,hasCx:true,originalText:it.text,family:it.family});
      if((nf.resolved||NO_RECUR.test(nt))&&!nf.many&&!nf.recurring&&!nf.residual&&!nf.dysfunction){
        facts.current=false;facts.past=true;facts.resolved=true;facts.residual=false;
        facts.temporal={status:'resolved',function:'unspecified',evidence:[{quote:nt,ruleId:'explicit-local-note-resolution'}],events:[]};
      }
    }
    return facts;
  }

  // Этап 1. Актуальность.
  function stage1(it, inner) {
    // Pseudotuberculosis is an intestinal infection, not a TB diagnosis. The
    // overlapping word stem must not create an uncertain TB record or TB workup.
    if (it.id === 'dx_tb' && /псевдо[\s-]*туберкул[а-яё]*/i.test(it.text || '')) return { keep: false, why: 'Псевдотуберкулёз — отдельная перенесённая инфекция и не подтверждает туберкулёз' };
    // A client may select a symptom but explicitly say they are unsure whether
    // the sensation is really that symptom. Preserve it for clarification,
    // while preventing it from counting as firm clinical evidence.
    if (inner === 'unit' && it.uncertainComments && it.uncertainComments.length) return { keep: true, kind: 'сомнение', doubt: true, why: 'сам клиент сомневается, является ли ощущение этой жалобой; уточнить' };
    // В проекции QuestionStar каждая опция может иметь собственный ответ. Явное «нет»
    // и «не знаю/не помню» не являются положительным свидетельством по этой единице.
    if (inner === 'unit' && it.questionnaireAnswer === 'negative') return { keep: false, why: 'на этот пункт анкеты дан ответ «нет»' };
    if (inner === 'unit' && it.questionnaireAnswer === 'uncertain') return { keep: false, why: 'ответ по этому пункту неизвестен и требует уточнения' };
    // Согласованные правила и последующие профили не должны повторно активировать
    // концепт, если все исходные ответы отрицательные или неопределённые.
    if (!inner && it.units && it.units.length && it.units.every(function (unit) { return unit.questionnaireAnswer === 'negative' || unit.questionnaireAnswer === 'uncertain'; })) return { keep: false, why: 'нет положительных ответов: по всем пунктам указано «нет» или «не знаю / не помню»' };
    if(it.agreed){
      if(it.agreed.tier===null)return {keep:false,why:it.agreed.why};
      var ordinary=Object.assign({},it);delete ordinary.agreed;var original=stage1(ordinary,inner);
      return {keep:true,kind:original.keep?original.kind:(it.agreed.tier===2?'сомнение':'актуально'),why:it.agreed.why};
    }
    if (!inner) {
      // Снять жалобу уточнение может только явным указанием (не беспокоит, не повторялось, однократно); «в детстве» и т. п. может относиться к диагнозу, а не к симптому.
      var nt = (it.notes || []).join(' · ');
      var noteResolved=nt&&readContext({id:it.id,spec:it.spec,text:nt,originalText:it.text,hasCx:true}).resolved;
      var nr = byNote(stage1, it, function (r) { return r.code === 'unclear' || it.spec.hx && r.keep || !r.keep && !(noteResolved || ONCE.test(nt) || VERY_RARE.test(nt)); });
      if (nr) return nr;
      // Решение 11.10.2026 (D1): каждая единица «вопрос + ответы» оценивается отдельно, жалоба берёт самую значимую оценку —
      // частота и давность одного вопроса не переносятся на другой.
      if (it.units && (it.units.length > 1 || it.units.some(function(u){return u.questionnaireAnswer==='negative'||u.questionnaireAnswer==='uncertain'||u.uncertainComments&&u.uncertainComments.length;}))) {
        var best = null, rank = function (r) { return !r.keep ? 0 : r.doubt ? 1 : 2; };
        var activeUnits=it.units.filter(function(u){return u.questionnaireAnswer!=='negative'&&u.questionnaireAnswer!=='uncertain';});
        if(!activeUnits.length)return {keep:false,why:'нет положительных ответов по пункту анкеты'};
        activeUnits.forEach(function (u) {
          var r = stage1({ id: it.id, spec: it.spec, text: icdX(u.t.join(' · ')), texts: u.t.map(icdX), hasCx: u.s === 'cx', hasHx: u.s === 'hx', family: it.family, contextFacts:u.contextFacts, sectionContext:u.sectionContext, contextRelations:u.contextRelations, questionnaireAnswer:u.questionnaireAnswer, uncertainComments:u.uncertainComments }, 'unit');
          if (!best || rank(r) > rank(best)) best = r;
        });
        return best;
      }
    }
    if (inner === 'unit') inner = false;
    var s = it.spec, t = it.text;
    if(it.agreed&&it.agreed.id==='tick-borne-encephalitis-vaccination-not-history')return {keep:false,why:'Указана вакцинация, а не заболевание'};
    if (s.sig === 'noise') return { keep: false, why: s.why };
    // Решение эксперта 12.10.2026: «диагноз исключён / не подтвердился» — не названный диагноз, а сомнение.
    if (RULED_OUT.test(it.assertionTexts?it.assertionTexts.join(' · '):t)) return { keep: true, kind: 'сомнение', doubt: true, why: 'диагноз исключён или не подтвердился — уточнить' };
    // Маркер hx описывает тип сущности, но не подтверждает уверенность пациента.
    // Диагностические признаки проходят тот же общий фильтр, что и named/profile logic.
    if (s.hx === 'verified') {
      if (s.dx && !namedEvidence(it)) return { keep: true, kind: 'сомнение', doubt: true, why: 'диагноз назван неуверенно или точный диагноз не запомнил — уточнить' };
      return { keep: true, kind: 'заболевание', why: 'верифицированное заболевание в анамнезе' };
    }
    if (s.hx === 'doubt') return { keep: true, kind: 'сомнение', doubt: true, why: 'эпизод в прошлом, данных о диагнозе нет' };
    if (s.family) return { keep: true, kind: 'фактор', why: 'наследственный анамнез: заболевание у родственника — фактор риска, не жалоба пациента' };
    if (s.sig === 'context') return { keep: true, kind: 'фактор', why: 'фактор риска' };
    // Размер и достоверность находки оцениваются независимо.
    if (s.numOf === 'num_stone' && /(?:подозрение\s+на|возможн[а-яё]*|предположительно|под\s+вопросом)\s+(?:камень|камн|конкремент)|(?:камень|камн|конкремент)[^.;]{0,55}(?:под\s+вопросом|(?:мм|см)\s*\?)/i.test(t))
      return { keep: true, kind: 'сомнение', doubt: true, why: 'наличие камня требует подтверждения' };
    // В разделе жалоб отметка анкеты «Отмечал ложные позывы…» — текущая жалоба, а не прошлое (в анамнезе «отмечал» — прошлое).
    var facts = it.contextFacts || readContext(it);
    var dys = facts.dysfunction, past = facts.past, cur = facts.current;
    // Решение эксперта 11.10.2026: было неоднократно — не ниже сомнительного (не отсеивается на этапе актуальности).
    var many = !inner && facts.many;
    if (facts.veryRare && !dys) return many ? { keep: true, kind: 'сомнение', doubt: true, code: Temporal.state(facts).current ? 'rare-recurring' : 'rare-history', why: Temporal.state(facts).current ? 'крайне редко, но повторяется' : 'крайне редко, но повторялось — уточнить' } : { keep: false, why: 'крайне редко, функцию не нарушает' };
    // Решение эксперта 11.10.2026: ответы анкеты склеиваются в одну жалобу — «1 раз» рядом с «Часто», «Иногда», «3 раза» не делает её однократной.
    var once = facts.once, resolved = facts.resolved, expl = facts.explained;
    var unless = KB_LISTS && KB_LISTS.onceUnless && KB_LISTS.onceUnless[s.id];
    var sigOnce = (s.sig === 'flag' || ONCE_SIGNIFICANT.indexOf(s.id) >= 0) && !(unless && unless.test(KB_LISTS&&KB_LISTS.scopedOnceUnless?t:(CUR_TEXT||t)));
    if ((once || resolved) && facts.residual) return { keep: true, kind: 'последствия', why: 'однократный эпизод, но сохраняются последствия' };
    if ((once || resolved) && !dys) {
      var w = (once ? 'однократный эпизод, больше не повторялся' : 'сейчас не беспокоит') + (expl ? ', объяснимая причина (' + expl[0].trim().toLowerCase() + ')' : '');
      if (many) return { keep: true, kind: 'сомнение', doubt: true, why: (resolved ? 'сейчас не беспокоит' : 'эпизоды') + ', но повторялось — уточнить' };
      if (!sigOnce || inner) return { keep: false, why: w }; // уточнение врача снять флаг может
      // Красный флаг и значимые однократно признаки (кровохарканье, Рейно…) не снимаются ни объяснением, ни «больше не повторялось».
      return { keep: true, kind: 'сомнение', doubt: true, explFlag: !!(expl || resolved || NO_RECUR.test(t) || longAgo(t)), why: (once ? 'однократный эпизод' : 'сейчас не беспокоит') + (expl ? ' (' + expl[0].trim().toLowerCase() + ')' : '') + (s.sig === 'flag' ? ', но это красный флаг — уточнить' : ', но значимо даже однократно — уточнить') };
    }
    if (cur) {
      if (facts.rare && !facts.episodeFunction) return { keep: true, kind: 'сомнение', doubt: true, code: 'rare-recurring', why: 'редко, но повторяется' };
      return { keep: true, kind: 'актуально', why: facts.latestFinding ? 'камень описан по результатам последнего исследования' : 'беспокоит сейчас / повторяется' };
    }
    if (past) {
      if (dys) return { keep: true, kind: 'нарушало функцию', why: 'в прошлом нарушало функцию' };
      // Решение эксперта 11.10.2026: вывод «функцию не нарушало» без слов пациента не делается — прошлое (травмы, переломы,
      // аллергоанамнез) остаётся сомнительным до уточнения; отсеивается только бывшее в детстве без травм и операций.
      if (/в\s+детстве|в\s+(подростковом|юношеском|школьном)\s+возрасте|в\s+юности|в\s+школе/i.test(t) && !many && !/травм|перелом|вывих|операц|ушиб|сотрясен/i.test(t)) return { keep: false, why: 'было в детстве или юности, сейчас не беспокоит' };
      return { keep: true, kind: 'сомнение', doubt: true, why: 'было в прошлом; сохранность функции не указана — уточнить' };
    }
    return { keep: true, kind: 'сомнение', doubt: true, code: 'unclear', why: 'актуальность не ясна' };
  }

  // V3: only an explicitly described activity/function limit; generic difficulty is insufficient.
  // Решение эксперта 09.10.2026: отметка анкеты («Отмечаю у себя снижение остроты зрения») сама по себе не красный флаг;
  // нарушение функции — только когда оно прямо описано («не могу…», «ограничение движений», «нарушение функции»).
  function isFunc(it) { return flagEligible(it) && (it.contextFacts || readContext(it)).functionalFlag; }
  // Красный флаг: любая жалоба, указывающая на стойкость проявлений.
  var PERSIST_RE = /постоянн|стойк|не\s+проход|не\s+прекраща|сохраня|вс[её]\s+время|ежедневн|каждый\s+день|каждую\s+ночь|хроническ|годами|месяцами|неделями|(несколько|много|пару)\s+(недел|месяц|лет)|по\s+\d+(\s*-\s*\d+)?\s*(литр|л(?![а-яё]))[^.;]{0,10}(в\s+(день|сутки))/i;
  // Длительность числом («2 года», «3 месяца») — стойкость; не «в возрасте 5 лет», не «3-5 лет», не «3 года назад».
  // Год или возраст события — не длительность (риск 1, 12.10.2026): «в 2020 году», «в 23 году», «в 23 года», «травма 2019 года»;
  // «с 2019 года» — длительность.
  var PERSIST_NUM = /(^|[^0-9])(\d+)\s*(-?х\s*)?(мес|год|лет|недел)(?![а-яё]*\s+назад)/gi;
  PERSIST_RE = anyOf(PERSIST_RE, { test: function (t) {
    PERSIST_NUM.lastIndex = 0; var m;
    while ((m = PERSIST_NUM.exec(t))) {
      var before = t.slice(0, m.index + m[1].length);
      if (/(возраст[а-яё]{0,2}\s(\d+\s*[-–]\s*)?|[-–]\s?)$/i.test(before)) continue;
      if (/(^|[^а-яё])во?\s+$/i.test(before)) continue;
      if (/^(19|20)\d\d$/.test(m[2]) && !/(^|[^а-яё])с\s+$/i.test(before)) continue;
      return true;
    }
    return false;
  } });
  function flagEligible(it) { return it.spec.sig === 'unexpl' && it.s1 && FLAG_ELIGIBLE_KINDS.indexOf(it.s1.kind) >= 0; }
  // Флаг по варианту проявления в карточке (spec.flagRe): «геморрой» с кровотечением — красный флаг (решение эксперта 10.10.2026).
  function isSpecFlag(it) { return !!it.spec.flagRe && flagEligible(it) && it.spec.flagRe.test(it.text); }
  function flagWhy(it) { return it.spec.sig === 'flag' ? 'красный флаг' : isSpecFlag(it) ? 'красный флаг: ' + (it.spec.flagWhy || 'тяжёлое проявление') : it.spec.numGrade === 'dx' ? 'красный флаг: показатель на уровне диагностического критерия' : isFunc(it) ? 'красный флаг: нарушение функции' : 'красный флаг: нарушение функции'; }
  // Флаг проверяется для каждой нозологии направления — результат запоминается, пока не изменились текст и итог этапа 1.
  var FLAG_MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  function isFlag(it) {
    var c = FLAG_MEMO && FLAG_MEMO.get(it);
    if (c && c.s1 === it.s1 && c.t === it.text && c.spec === it.spec) return c.v;
    var v = (it.spec.sig === 'flag' && Strength.flag(it)) || isSpecFlag(it) || it.spec.numGrade === 'dx' && flagEligible(it) || isFunc(it);
    if (FLAG_MEMO) FLAG_MEMO.set(it, { s1: it.s1, t: it.text, spec: it.spec, v: v });
    return v;
  }

  // Этап 2. Клиническая значимость (достаточно одного признака).
  function stage2(it, inner) {
    if(it.agreed){var ordinary=Object.assign({},it);delete ordinary.agreed;var original=stage2(ordinary,inner);return {keep:it.agreed.tier!==null,kind:original.keep?original.kind:'согласованное основание',why:it.agreed.why};}
    if (!inner && it.notes && it.notes.length) { var nr = byNote(stage2, it, function (r) { return !r.keep && !/объяснимая|однократн|не\s+повтор/.test(r.why); }); if (nr) return nr; }
    if (!inner && !(it.notes && it.notes.length) && it.units && it.units.length>1) {
      var states=it.units.map(function(u){return u.contextFacts && Temporal.state(u.contextFacts).state;});
      if (states.indexOf('current')>=0 && states.some(function(state){return state==='past'||state==='resolved';})) {
        var decisions=[];
        it.units.forEach(function(u,index){
          var local=Object.assign({},it,{units:[u],texts:u.t,text:icdX(u.t.join(' · ')),hasHx:u.s==='hx',hasCx:u.s==='cx',contextFacts:u.contextFacts,contextRelations:u.contextRelations});
          local.s1=stage1(local,'unit');
          if(local.s1.keep)decisions.push({unit:index,result:stage2(local,true)});
        });
        var choice=decisions.filter(function(d){return d.result.keep;})[0] || decisions[0];
        if(choice)return Object.assign({},choice.result,{unit:choice.unit});
      }
    }
    var s = it.spec, t = it.text;
    // Острое заболевание без стойких последствий (пневмония, гепатит A, сотрясение…) отсеивается всегда.
    if (s.acute) return { keep: false, why: s.why };
    if (s.sig === 'flag' && Strength.flag(it)) return { keep: true, kind: 'красный флаг', why: 'красный флаг' };
    if (s.sig !== 'context' && isFlag(it)) return { keep: true, kind: 'красный флаг', why: flagWhy(it) };
    if (s.sig === 'context') return { keep: true, kind: 'фактор', why: it.s1.why };
    var susp = (s.susp || []).filter(function (x) { return x.re.test(t); });
    if (susp.length) return { keep: true, kind: susp[0].kind, why: susp.map(function (x) { return x.why; }).join('; ') };
    // Последствия травм и отравлений — суть жалобы, причина их не «объясняет».
    var context = it.contextFacts || readContext(it);
    var ex2 = s.consequence ? null : context.explained;
    if (ex2 && context.recurring) return { keep: true, kind: 'течение', why: 'повторяется, несмотря на объяснимую причину (' + ex2[0].trim().toLowerCase() + ')' };
    if (ex2 && context.residual) return { keep: true, kind: 'последствия', why: 'стойкое последствие (' + ex2[0].trim().toLowerCase() + ')' };
    // Текущая жалоба после операции или травмы — её последствие, а не случайная объяснимая причина («после операции на лёгком одышка»).
    if (ex2 && /операци|травм|дтп|авари|удар|падени|сотрясени|ранени/i.test(ex2[0]) && it.s1 && it.s1.kind === 'актуально') return { keep: true, kind: 'последствия', why: 'сохраняется после ' + ex2[0].trim().toLowerCase().replace(/^после\s+/, '') };
    if (ex2) return { keep: false, why: 'объяснимая причина (' + ex2[0].trim().toLowerCase() + '), повторений нет, признаков значимости нет' };
    if (s.benignIf && s.benignIf.test(t) && !(s.benignNot && s.benignNot.test(t))) return { keep: false, why: s.why };
    if (s.sig === 'benign') return { keep: false, why: s.why };
    if (s.sig === 'secondary') return { keep: true, kind: 'второстепенное', secondary: true, why: 'второстепенное, оценивается в составе комплекса' };
    if (it.s1.doubt) return { keep: true, kind: 'сомнение', why: 'сохранено по сомнению' };
    return { keep: true, kind: 'нет объяснения', why: 'нет объяснения' };
  }

  var RULED_OUT = /исключ[её]н[аоы]?(?![а-яё])|исключили|не\s+подтверд(ил[аио]?сь|ил[аио]?|ился|ён|ен[аоы]?)(?![а-яё])|не\s+подтвержд[её]н|диагноз\s+(был\s+)?снят|сняли\s+диагноз|(?:диагноз|синдром|заболеван[а-яё]*|болезн[а-яё]*)[^.!?;]{0,80}(?:(?:позже|затем|впоследствии)\s+)?сня[лт][а-яё]*/i;
  var VD = /^[ВД](?![а-яё])/;
  function rbArticle(KB, n) {
    if (!KB.RB) return null;
    for (var i = 0; i < KB.RB.sections.length; i++) for (var j = 0; j < KB.RB.sections[i].articles.length; j++) if (KB.RB.sections[i].articles[j].n === n) return KB.RB.sections[i].articles[j];
    return null;
  }
  // Статья по основному заболеванию (решение эксперта 12.10.2026, пояснения к ст. 43): если в той же фразе, что и диагноз,
  // названа причина (N.rbCause: [регулярное выражение, болезнь-причина]), берутся пункты Расписания этой болезни.
  function rbCauseOf(KB, name, text) {
    var N = (KB.NOSO || {})[name];
    if (!N || !N.rbCause || !text || !N.dxTerm) return null;
    var segs = text.split(/[\n.;·]+/).filter(function (seg) { return reI(N.dxTerm).test(seg); });
    for (var i = 0; i < N.rbCause.length; i++) for (var j = 0; j < segs.length; j++) if (reI(N.rbCause[i][0]).test(segs[j])) return N.rbCause[i][1];
    return null;
  }
  function rbCheck(KB, name, text) {
    var cause = rbCauseOf(KB, name, text);
    var map = (KB.RBMAP || {})[cause || name];
    if (!map || !KB.RB) return { name: name, ok: true, points: [], all: [], unmapped: true };
    var all = [];
    map.forEach(function (pair) {
      var art = rbArticle(KB, pair[0]);
      if (!art) return;
      art.items.forEach(function (it) { if (pair[1].indexOf(it.l) >= 0) all.push({ art: art.n, title: art.title, l: it.l, t: it.t, c: it.c }); });
    });
    var points = all.filter(function (p) { return VD.test(p.c[0]); });
    return { name: name, ok: points.length > 0, points: points, all: all, cause: cause || undefined };
  }

  // Ранжирование направлений (по правилам эксперта):
  //   доля нетипичных (атипичных и не относящихся к картине) жалоб комплекса: ≤ 30 % — перспективное, 30–50 % — сомнительно-перспективное, > 50 % — неперспективное;
  //   красный флаг, являющийся типичным проявлением, — перспективное; флаг вне типичной картины — сомнительно-перспективное (приоритет над процентами);
  //   подтверждённый / прямо названный диагноз — перспективное; типичные проявления только в прошлом — не выше сомнительно-перспективного.
  // Significance policy for automatic flags; this is not a temporal classification.
  var FLAG_ELIGIBLE_KINDS = ['актуально', 'последствия'];
  var TIER_NAME = { 1: 'перспективное', 2: 'сомнительно-перспективное', 3: 'неперспективное' };
  // Симптом вошёл в комплекс по области поражения и относится к картине этой нозологии.
  function locusFor(mm, name) { return mm.locus === true || Array.isArray(mm.locus) && mm.locus.indexOf(name) >= 0; }
  var RESIDUAL_NOW = /хрома|одышк|задыха|бол[ия]т|бол[ьи]\b|ноет|ноют|ограничен|хромо|не\s+могу|не\s+разгиба|не\s+сгиба|отека|немеет|мешает/i;
  var RESOLVED_PAST = /сейчас\s+не\s+беспоко|больше\s+не\s+(было|повтор|беспоко)|не\s+беспокоит|в\s+прошлом|ранее|раньше|был[аио]?\s+в\s+\d{4}|в\s+детстве/i;
  var SAME_SYM = { dysp_insp: 'dyspnea', dysp_exp: 'dyspnea', orthopnea: 'dyspnea', cardialgia: 'chest_pain', chest_tight: 'chest_pain',
    fatigue: 'weakness', blind: 'vision', stool_dis: 'stool_alt', l_deephead: 'headache', icp: 'headache', belch: 'regurg', tics: 'tremor', sweat: 'tremor', palp_irreg: 'palp', palp_attack: 'palp' }; // по умолчанию; рабочее значение — из данных (KB.LISTS, data/misc.js)
  // Класс названного диагноза: по названию внутри нозологии, по указанной степени, иначе по нозологии; без класса — П.
  function namedClass(KB, noso, ver, all) {
    var N = (KB.NOSO || {})[noso] || {}, txt = ver.map(function (it) { return it.text; }).join(' · ');
    // unlessIds: правило не действует, если у пациента есть текущая жалоба из указанных (картина последствий).
    var t = (KB.NAMED_TERM || []).filter(function (r) {
      return r.noso === noso && r.re.test(txt) && !(r.unlessIds && ALL_ITEMS.concat(all).some(function (it) { return !it.family && r.unlessIds.indexOf(it.id) >= 0 && isCurItem(it); }));
    })[0];
    if (t) return { cls: t.cls, why: t.why };
    var num = (KB.NAMED_NUM || {})[noso];
    if (num) {
      if (all.some(function (it) { return it.spec.numOf === num && it.spec.numGrade === 'dx'; })) return { cls: 'П', why: 'степень на уровне категории «В»' };
      return { cls: 'С', why: 'степень не указана или ниже границы «В»' };
    }
    return { cls: N.namedClass || 'П', why: '' };
  }
  // ---- Ранжирование: таблица правил ----
  // Для каждой нозологии комплекса, прошедшей сверку с Расписанием, собирается контекст (жалобы, типичные, нетипичные, флаги,
  // названный диагноз), затем: 1) первое сработавшее правило из TIER_RULES задаёт уровень; 2) ограничения TIER_LIMITS по порядку
  // могут его понизить. Комплекс получает лучший уровень среди своих нозологий.
  var SUPPORT_IDS = ['weakness', 'fatigue']; // по умолчанию; рабочее значение — из данных (KB.LISTS, data/misc.js) // общий фон: немотивированная слабость, утомляемость
  // Фон нозологии: общий фон (слабость, утомляемость) и нейтральные для неё проявления (N.neutral — «нарушение стула» при болезнях ЖКТ)
  // не подтверждают и не опровергают картину, в доле не учитываются.
  function isBg(c, it) { return SUPPORT_IDS.indexOf(it.id) >= 0 || (c.N.neutral || []).indexOf(it.id) >= 0; }
  function labels(list) { return list.map(function (it) { return lowerFirst(it.spec.label); }).join(', '); }
  function symKey(it) { return SAME_SYM[it.id] || it.id.replace(/_(dx|susp)$/, ''); }
  // Решение эксперта 11.10.2026: при нарушениях ритма учащённое сердцебиение, приступы сердцебиения и перебои — разные типичные жалобы (N.distinct).
  function nKey(N, it) { return N && (N.distinct || []).indexOf(it.id) >= 0 ? it.id : symKey(it); }

  // Названный диагноз (решение эксперта 10.10.2026): нозологическая формулировка самого пациента (признак dx), не родственника,
  // без «подозреваю» / «под вопросом»; при общем признаке на несколько нозологий — термин именно этой нозологии (N.dxTerm).
  var RE_I = {};
  function reI(re) { return RE_I[re.source] || (RE_I[re.source] = new RegExp(re.source, 'i')); }
  function assertionEvidenceText(it) {
    var t=it.assertionTexts?it.assertionTexts.join(' · '):(it.text||''),nearby=[];
    (it.units||[]).forEach(function(unit){(unit.spans||[]).forEach(function(span){var context=span.source&&span.source.nearbyText;if(context&&nearby.indexOf(context)<0)nearby.push(context);});});
    if(nearby.length)t+=' · '+nearby.join(' · ');
    // Normalize only after attaching the local answer context: that context may contain
    // the diagnosis assertion omitted from a shortened imported answer cell.
    if(ACTIVE_KB){t=fixTypos(ACTIVE_KB,t);if(ACTIVE_KB.normalizeLay)t=ACTIVE_KB.normalizeLay(t);}
    return t;
  }
  function namedEvidence(it) {
    if (!it.spec || !it.spec.dx || it.family) return false;
    var t = assertionEvidenceText(it), prompts=[];
    // A past pseudotuberculosis is a different disease from tuberculosis. The
    // shared stem must not turn the colloquial name into a named TB diagnosis.
    if (it.id === 'dx_tb' && /псевдо[\s-]*туберкул[а-яё]*/i.test(t) && !/(?:активн[а-яё]*|перенес[её]нн[а-яё]*|лечен[а-яё]*|диагноз[а-яё]*|туберкул[а-яё]*\s+(?:л[её]гк|кост|сустав|орган))/i.test(t.replace(/псевдо[\s-]*туберкул[а-яё]*/ig, ''))) return false;
    // An atrial septal aneurysm is a cardiac septal finding, not an aneurysm of
    // the aorta or a systemic artery; let its cardiac context retain it.
    if (it.id === 'dx_aneur' && /аневризм[а-яё]*[^.;·\n]{0,35}(?:мпп|межпредсердн[а-яё]*\s+перегородк)|(?:мпп|межпредсердн[а-яё]*\s+перегородк)[^.;·\n]{0,35}аневризм[а-яё]*/i.test(t)) return false;
    // “Tendency to an anxiety disorder” describes a possible risk/feature, not
    // an established psychiatric diagnosis. Keep the symptoms and scales for
    // their ordinary independent evaluation.
    if (it.id === 'dxn61' && /наклонност(?:ь|ью)\s+к\s+(?:развитию\s+)?тревожн[а-яё]*\s+расстройств/i.test(t)) return false;
    (it.units||[]).forEach(function(unit){(unit.spans||[]).forEach(function(span){var prompt=span.source&&span.source.questionPrompt;if(prompt&&prompts.indexOf(prompt)<0)prompts.push(prompt);});});
    var m = it.spec.re ? reI(it.spec.re).exec(t) : null;
    // Diagnosis-shaped checkbox labels can occur in symptom questions. A selection under
    // «Характерны ли для Вас следующие состояния?» is evidence of a reported feature,
    // not by itself a patient-stated diagnosis. Explicit diagnostic wording still qualifies.
    var symptomQuestion=function(prompt){return /^(?:характерн[а-яё]*\s+ли\s+для\s+вас\s+следующ[а-яё]*\s+состояни|беспоко[а-яё]*\s+ли\s+вас|отмеча[а-яё]*\s+ли\s+вы|испытыва[а-яё]*\s+ли\s+вы)/i.test(String(prompt||'').trim());};
    var symptomPrompt=prompts.some(symptomQuestion)||QUESTIONNAIRE_SCHEMA.some(function(row){return symptomQuestion(row.question)&&row.label&&t.toLowerCase().indexOf(String(row.label).toLowerCase())>=0;});
    var mi = m ? m.index : 0;
    var assertionStart=0,assertionEnd=t.length,boundaryText=t.replace(/т\.\s*к\./gi,function(abbreviation){return abbreviation.replace(/\./g,':');});
    if(m){var nearestLeft=-1,nearestRight=t.length;['.','!','?',';','·','\n'].forEach(function(mark){var left=boundaryText.lastIndexOf(mark,mi-1),right=boundaryText.indexOf(mark,mi+m[0].length);if(left>nearestLeft)nearestLeft=left;if(right>=0&&right<nearestRight)nearestRight=right;});assertionStart=nearestLeft+1;assertionEnd=nearestRight;}
    var localAssertion=t.slice(assertionStart,assertionEnd);
    var beforeDiagnosis=m?t.slice(Math.max(0,mi-65),mi):t;
    var explicitDiagnosis=/(?:диагноз|диагностир|мне\s+(?:поставил|установил)|врач\s+(?:поставил|установил)|у\s+меня\s+(?:есть\s+)?(?:подтвержденн[а-яё]*\s+)?(?:диагноз|болезнь)|болею\s+(?:этим|этой\s+болезн)|у\s+меня\s+(?:(?:бывает|был|есть)\s+)?(?:инфекционн[а-яё]*\s+)?артрит)/i.test(t)||/(?:у\s+меня|мне\s+(?:поставил|установил)|врач\s+(?:поставил|установил)|диагноз)\b[^.;\n]{0,55}$/i.test(beforeDiagnosis);
    if(symptomPrompt&&!explicitDiagnosis)return false;
    // Symptom wording such as “вспышки психоза” is not itself a patient's
    // assertion that a psychotic disorder was diagnosed. Keep the complaint for
    // ordinary symptom/scales evaluation; only explicit diagnostic wording can
    // open the named-diagnosis profile.
    if(it.id==='dx_psychosis'&&!explicitDiagnosis&&/вспышк[а-яё]*[^.;!?\n]{0,55}психоз/i.test(localAssertion))return false;
    // A negative workup mention is not a patient-stated diagnosis. Keep this local to
    // the matched disease term so a separate confirmed diagnosis elsewhere in the
    // answer cannot be cancelled by an unrelated normal test.
    if(m&&!explicitDiagnosis){
      var workupWindow=t.slice(Math.max(assertionStart,m.index-120),Math.min(assertionEnd,m.index+m[0].length+220));
      var workupAction=/(?:обследован|проверял|проверил|исследован|анализ[а-яё]*|сдавал[а-яё]*\s+(?:кровь|тест)|тестирован|фвд|спирометр|флюорограф)/i.test(workupWindow);
      var negativeOutcome=/(?:не\s+(?:выявил[а-яё]*|обнаружил[а-яё]*|подтвердил[а-яё]*|нашл[а-яё]*)|отрицательн[а-яё]*|все\s+чисто|всё\s+чисто|(?:везде\s+)?показал[а-яё]*[^.;!?]{0,80}нормальн[а-яё]*|не\s+из-за\s+(?:проблем\s+)?с\s+легк)/i.test(workupWindow);
      var explicitlyExcluded=/(?:не\s+(?:выявил[а-яё]*|обнаружил[а-яё]*|подтвердил[а-яё]*)|исключил[а-яё]*|отрицательн[а-яё]*)/i.test(workupWindow);
      if(explicitlyExcluded||workupAction&&negativeOutcome)return false;
    }
    // Сомнение пациента прямо перед названием («подозреваю геморрой», «могу ошибаться, но вроде астигматизм») — не диагноз.
    var mi = m ? m.index : 0; while (m && mi < m.index + m[0].length && !/[а-яёa-z0-9]/i.test(t.charAt(mi))) mi++;
    var before = m ? t.slice(Math.max(0, mi - 45), mi).split(/[.;·]|[а-яё)]\s+(?=[А-ЯЁ])/).pop() : t;
    // Uncertainty must stay inside the same assertion; the answer separator `·`
    // must not let “не помню” from the date/comment invalidate the neighbouring diagnosis.
    var rememberedAsUnknown=/не\s+помн[юи][^.;·\n]{0,55}(?:какой\s+)?(?:диагноз|заключени)|(?:диагноз|заключени)[а-яё]*[^.;·\n]{0,55}не\s+помн[юи]/ig, forgottenDiagnosis=false, forgottenMatch;
    while((forgottenMatch=rememberedAsUnknown.exec(t))){if(!/дат[а-яё]*/i.test(forgottenMatch[0])){forgottenDiagnosis=true;break;}}
    var immediateUnknown=!!(m&&/^\s*[·,:;-]\s*(?:не\s+знаю|не\s+помню|не\s+уверен[а]?)\s*(?:[·.;!?]|$)/i.test(t.slice(m.index+m[0].length)));
    if (/подозр|под\s+вопрос|вроде|кажется|возможно|похож[а-яё]*\s+на|точно\s+не\s+знаю|не\s+знаю[^.;\n]{0,35}(?:похож|возможн|предполож)|может\s+быть|могу\s+ошиб|не\s+уверен|думаю|предполага|якобы|(?:посоветовал|рекомендовал|направил|предложил)[а-яё]*[^.;\n]{0,70}(?:обследова|провер|исследован|сдать\s+анализ)[а-яё]*\s+(?:на|по\s+поводу)/i.test(before) || forgottenDiagnosis || immediateUnknown || /под\s+вопрос|\?/.test(localAssertion)) return false;
    if (RULED_OUT.test(localAssertion) || /нет\s+(?:документально\s+)?подтвержд[её]нн[а-яё]*\s+диагноз/i.test(localAssertion)) return false;
    return true;
  }

  function isNamedFor(N,it,nosoName) {
    var diagnosisText=assertionEvidenceText(it);
    var excludedNoso=it.agreed&&Array.isArray(it.agreed.excludedNoso)&&((nosoName&&it.agreed.excludedNoso.indexOf(nosoName)>=0)||Object.keys(KB.NOSO||{}).some(function(name){return KB.NOSO[name]===N&&it.agreed.excludedNoso.indexOf(name)>=0;}));
    // Diagnosis admission and ranking must share the same assertion check;
    // otherwise tentative or anatomically mismatched mentions can still open
    // a named-diagnosis profile after namedEvidence has rejected them.
    if (it.agreed&&it.agreed.profileExcluded || excludedNoso || !(it.contextFacts || readContext(it)).namedEligible || !namedEvidence(it) || N.dxTerm && !N.dxTerm.test(diagnosisText)) return false;
    var text=it.assertionTexts?it.assertionTexts.join(' · '):it.text;
    var forms=(N.forms||[]).filter(function(form){return assertedForm(form,text);});
    return !forms.length || forms.some(function(form){return form.named!==false;});
  }

  // Admission is a clinical-evidence decision, separate from ranking and study selection.
  // A broad specialty/complex can route a complaint without admitting every disease in it.
  function profileAdmission(KB, name, members, direction, sources) {
    var N=(KB.NOSO||{})[name], result={allowed:false,reason:'Недостаточно собственных оснований нозологии',records:[],concepts:[],complexes:[]};
    if(!N)return result;
    if(N.onlyDirections&&N.onlyDirections.indexOf(direction)<0){result.reason='Нозология относится к другому направлению';return result;}
    var own=(members||[]).filter(function(mm){return !mm.it.family&&!(mm.it.agreed&&mm.it.agreed.profileExcluded)&&!(mm.it.agreed&&Array.isArray(mm.it.agreed.excludedNoso)&&mm.it.agreed.excludedNoso.indexOf(name)>=0)&&Bindings.directionAllowed(mm.it,direction)&&(!KB.directionItemAllowed||KB.directionItemAllowed(mm.it,direction))&&!(mm.it.agreed&&mm.it.agreed.routeOnly&&mm.it.agreed.direction!==direction);});
    if(name==='хирургические болезни костей (остеомиелит, асептический некроз, кисты костей)'){
      var directBoneEvidence=own.some(function(mm){var it=mm.it,t=it.text||'';var lesion=it.id==='bone_limb'&&/(?:свищ|кост[а-яё]*[^.;·\n]{0,45}(?:бол[ьи]|болит|болезненн)|(?:бол[ьи]|болит|болезненн)[^.;·\n]{0,45}кост[а-яё]*|незаживающ[а-яё]*\s+язв[а-яё]*[^.;·\n]{0,45}(?:ног|рук|голен))/i.test(t);return lesion||!!(it.spec&&(it.spec.dx||it.spec.noso)&&isNamedFor(N,it));});
      if(!directBoneEvidence){result.reason='Хромота сама по себе не подтверждает хирургическое заболевание кости: не описаны локальная боль в кости, свищ/костное поражение или названный диагноз';return result;}
    }
    if(/^(?:преходящие нарушения мозгового кровообращения|последствия инсульта)$/.test(name)){
      // A one-limb weakness item may combine several episodes. Do not use it as
      // a central vascular anchor when every described episode is explicitly
      // explained by a local injury or a spinal condition in that same episode.
      function explainedWeakness(unit){
        var t=Bindings.unitTexts(unit,direction).join(' · '),hasWeakness=/(?:слабост[а-яё]*|работает\s+хуже|не\s+могу\s+(?:поднят|двиг)|быстро\s+уста[её]т)/i.test(t);
        if(!hasWeakness)return false;
        var localInjury=/(?:вывих|перелом|травм|поврежден[а-яё]*\s+нерв|операци)[^.;·\n]{0,100}(?:слабост|работает\s+хуже|не\s+могу|уста[её]т)|(?:слабост|работает\s+хуже|не\s+могу|уста[её]т)[^.;·\n]{0,100}(?:после|из-за|вследстви[ея])\s*(?:вывих|перелом|травм|поврежден[а-яё]*\s+нерв|операци)/i.test(t);
        var spinalCause=/(?:слабост|работает\s+хуже|не\s+могу|уста[её]т)[^.;·\n]{0,140}(?:из-за|связан[а-яё]*\s+с|думаю\s*,?\s*что\s+из-за)\s*(?:сколиоз|спин|позвоноч|межпозвон)|(?:сколиоз|спин[а-яё]*|позвоноч[а-яё]*)[^.;·\n]{0,140}(?:слабост|работает\s+хуже|не\s+могу|уста[её]т)/i.test(t);
        return localInjury||spinalCause;
      }
      own=own.filter(function(mm){
        var it=mm.it,units=it.units||[];
        return !(it.id==='paresis'&&units.length&&units.every(explainedWeakness));
      });
    }
    if(name==='хроническая рецидивирующая пиодермия'&&own.some(function(mm){var it=mm.it,t=it.text||'';return it.id==='pustules'&&/(?:обращал[а-яё]*\s+к\s+хирург|операци[а-яё]*|вскрыт[а-яё]*)[^.;]{0,80}(?:гнойнич|абсцесс|фурункул)/i.test(t)&&/только\s+угри[^.;]{0,45}лиц[^.;]{0,50}(?:больше\s+ничего|ничего\s+больше)/i.test(t);})){result.reason='Вскрытие гнойников относится к прошлому; текущие проявления прямо ограничены отдельными угрями на лице, хроническая рецидивирующая пиодермия не подтверждена';return result;}
    if(['остеохондроз с корешковым синдромом','радикулопатия'].indexOf(name)>=0){
      var radicularText=own.map(function(mm){return mm.it.text||'';}).join(' · ');
      var explicitRoot=own.some(function(mm){var it=mm.it,t=it.text||'';return it.id==='dx_disc'&&/(?:корешков[а-яё]*\s+синдром|радикулопати)/i.test(t);});
      // The symptom and its anatomical link may be separate questionnaire answers.
      // Join only evidence already admitted to this same profile, and require the
      // radiation phrase to name the spine source and a limb destination together.
      var hasRadiation=function(it){var t=assertionEvidenceText(it),explicitlyDeniesBackOrigin=/(?:за\s+болью\s+(?:конкретно\s+)?в\s+спине\s+я\s+не\s+наблюдаю|(?:спин[а-яё]*\s+)?не\s+болит[^.;]{0,35}(?:спин|поясниц)|нет\s+(?:боли|болей)\s+в\s+(?:спин|поясниц))/i.test(t),correctedDestination=/не\s+(?:в|к)\s+(?:ног|рук|стоп|кист)[а-яё]*[^.;·]{0,20},?\s+а\s+(?:в|к)\s+(?:голов|груд|живот)[а-яё]*/i.test(t),deniedRadiation=/(?:^|[^а-яё])без\s+(?:распростран[а-яё]*|иррадиац[а-яё]*|отдач[а-яё]*)(?:\s+(?:в|по))?\s*(?:ног[а-яё]*|рук[а-яё]*|стоп[а-яё]*|кист[а-яё]*)?|(?:^|[^а-яё])не\s+(?:распространя[а-яё]*|иррадиир[а-яё]*|отда[а-яё]*|уход[а-яё]*)[^.;·\n]{0,35}(?:ног[а-яё]*|рук[а-яё]*|стоп[а-яё]*|кист[а-яё]*)/i.test(t),limbDestination=/(?:^|[^а-яё])(?:ног|рук|стоп|кист)[а-яё]*(?:$|[^а-яё])/i.test(t);return !it.family&&!explicitlyDeniesBackOrigin&&!correctedDestination&&!deniedRadiation&&['lbp','neck_pain','syn_dx_disc'].indexOf(it.id)>=0&&/(?:распростран[а-яё]*|иррадиир|отда(?:ет|ёт|ют|вала|вало|вали|вало)(?:ся)?)/i.test(t)&&limbDestination;};
      var linkedRadiation=own.some(function(mm){return hasRadiation(mm.it);})||/(?:по\s+ходу\s+(?:нерва|корешка))/i.test(radicularText);
      var linkedOtherBlock=ALL_ITEMS.some(function(it){return isCurItem(it)&&hasRadiation(it);});
      var focalDeficit=own.some(function(mm){var it=mm.it,t=it.text||'';return ['numb','paresis','weak_muscle','atrophy'].indexOf(it.id)>=0&&/(?:(?:грыж|протрузи|остеохондроз|позвоноч[а-яё]*\s+(?:диск|корешк|отдел))[^.;·\n]{0,65}(?:сдав|защем|корешк|вызыва[а-яё]*\s+(?:онем|слабост|боль))|(?:онем|слабост|боль)[^.;·\n]{0,65}(?:корешк|защем|сдавл|грыж|протрузи|позвоноч[а-яё]*\s+(?:диск|отдел)))/i.test(t);});
      if(!explicitRoot&&!linkedRadiation&&!linkedOtherBlock&&!focalDeficit){result.reason='Боль описана локально/механически; нет связанного с позвоночником распространения по конечности, очагового корешкового признака или прямо названного корешкового синдрома';return result;}
    }
    if(name==='полинейропатия'&&!own.some(function(mm){var it=mm.it,t=it.text||'';return it.id==='dxn8'&&isNamedFor(N,it)||/(?:симметричн[а-яё]*|одинаков[а-яё]*\s+(?:в\s+)?(?:обеих\s+)?(?:стоп|кист|ног|рук)|обеих\s+(?:стоп|кист|ног|рук)|перчатк[а-яё]*|носочк[а-яё]*|стоп[а-яё]*\s+и\s+кист[а-яё]*)/i.test(t)&&/(?:онем|покалыв|мураш|слабост)/i.test(t);})){result.reason='Не описан симметричный дистальный паттерн чувствительных нарушений или установленный диагноз полинейропатии';return result;}
    if(name==='конвульсивный обморок (синкопе с судорогами)'&&own.some(function(mm){return mm.it.id==='dx_epi'&&/(?:обморок[а-яё]*|потер[а-яё]*\s+сознани[ея])[^.;]{0,80}(?:из-за|во\s+время|на\s+фоне)[^.;]{0,40}эпилепс|эпилепс[^.;]{0,80}(?:обморок[а-яё]*|потер[а-яё]*\s+сознани[ея])/i.test(mm.it.text);})){result.reason='Эпизоды в этой анкете прямо отнесены к подтверждённой эпилепсии; отдельный профиль конвульсивного обморока не допускается';return result;}
    if(name==='посттравматические эпилептические приступы'&&!own.some(function(mm){var it=mm.it;return ['tbi','skull_def','op_head'].indexOf(it.id)>=0||it.id==='fracture'&&/(череп|голов[а-яё]*\s+мозг|чмт)/i.test(it.text);})){result.reason='Для посттравматического профиля не указана черепно-мозговая травма или её последствие';return result;}
    if(name==='демиелинизирующие и воспалительные заболевания ЦНС (рассеянный склероз, последствия энцефалита, менингита)'&&!own.some(function(mm){var it=mm.it;return it.id==='dx_cns'&&isNamedFor(N,it)||['paresis','diplopia','gait','incont'].indexOf(it.id)>=0&&isCurItem(it);})){result.reason='Неспецифические онемение, снижение зрения или головная боль без подтверждённого диагноза либо очаговых неврологических признаков не образуют самостоятельный демиелинизирующий профиль';return result;}
    if(!Bindings.eventContextAllowed(N.eventContext,own)){result.reason='Не установлена связь текущих проявлений с событием';return result;}
    function finish(reason,items,complexes){result.allowed=true;if(N.independentFirstLine)result.independentStudies=true;result.reason=reason;items.forEach(function(it){if(result.concepts.indexOf(it.id)<0)result.concepts.push(it.id);if(it.recordId&&result.records.indexOf(it.recordId)<0)result.records.push(it.recordId);});result.complexes=complexes||[];return result;}
    var verified=own.filter(function(mm){return (N.verified||[]).indexOf(mm.it.id)>=0&&isNamedFor(N,mm.it);});
    if(verified.length)return finish('Прямо названный диагноз',verified.map(function(mm){return mm.it;}));
    if(name==='последствия переломов костей'){
      // A past fracture and a current joint complaint are not one clinical
      // episode merely because both enter the same broad orthopedic complex.
      // When both locations are explicit, require anatomical compatibility.
      function injuryRegion(text){var t=String(text||'').toLowerCase().replace(/ё/g,'е');if(/череп|голов[а-яё]*\s+мозг|челюст|нос[а-яё]*|лиц[а-яё]*/.test(t))return 'craniofacial';if(/позвон|позвоноч|поясниц|спин[а-яё]*|ше[еяй]/.test(t))return 'spine';if(/плеч|ключиц|лопатк|рук[а-яё]*|локт|запяст|кист|пальц/.test(t))return 'upper-limb';if(/таз|бедр|колен|голеностоп|голен[а-яё]*|стоп|пятк/.test(t))return 'lower-limb';return null;}
      var fractureSites=own.filter(function(mm){return mm.it.id==='fracture';}).map(function(mm){return injuryRegion(mm.it.text);}).filter(Boolean);
      var currentInjurySymptoms=own.filter(function(mm){return ['joints','rom','spine_inj','lbp'].indexOf(mm.it.id)>=0&&isCurItem(mm.it);}).map(function(mm){return injuryRegion(mm.it.text);}).filter(Boolean);
      if(fractureSites.length&&currentInjurySymptoms.length&&!currentInjurySymptoms.some(function(site){return fractureSites.indexOf(site)>=0;})){result.reason='Текущая суставная/двигательная жалоба относится к явно иной анатомической области, чем перелом в анамнезе; профиль последствий этого перелома не подтверждён';return result;}
    }
    if(name==='перенесённая инфекция неясной природы (в т.ч. туберкулёз)'){
      // Для этой гипотезы недостаточно любого текущего кашля: он часто относится к
      // самостоятельному лёгочному/ЛОР-профилю. Нужен опорный инфекционный признак
      // либо клинически конкретизированный кашель, а не только давняя лихорадка,
      // потливость в душном помещении и неуточнённый эпизодический кашель.
      var infectionAnchor=own.some(function(mm){var it=mm.it;if(!isCurItem(it))return false;if(it.id==='weightloss')return !(it.agreed&&it.agreed.id==='unquantified-weight-loss-endo');return ['hemoptysis','fever_now','tb_contact','dx_tb','syn_dx_tb'].indexOf(it.id)>=0;});
      var significantCough=own.some(function(mm){var it=mm.it,t=it.text||'';if(it.id!=='cough'||!isCurItem(it))return false;return /(?:дольше|более|свыше|на\s+протяжении)\s*(?:3|тр[её]х)\s*недел|(?:месяц|месяца|месяцев|неделями)|(?:обильн|гнойн|зловон|вонюч)[а-яё]*\s+(?:мокрот)|мокрот[а-яё]*[^.;]{0,40}(?:обильн|гнойн|зловон|вонюч)|дырк[а-яё]*[^.;]{0,25}л[её]гк/i.test(t);});
      var phthisiatricianFollowup=ALL_ITEMS.some(function(it){return it.id==='infect_hosp'&&/фтизиатр/i.test(it.text||'');});
      var sweatWithTBFollowup=phthisiatricianFollowup&&own.some(function(mm){return mm.it.id==='night_sweat'&&isCurItem(mm.it);});
      if(!infectionAnchor&&!significantCough&&!sweatWithTBFollowup){result.reason='Нет текущего опорного инфекционного признака, конкретизированного длительного/патологического кашля или потливости с обращением к фтизиатру; неспецифические и давние симптомы оцениваются отдельно';return result;}
    }
    if(N.anchor&&!own.some(function(mm){return N.anchor.indexOf(mm.it.id)>=0;})){result.reason='Отсутствует обязательный опорный признак';return result;}
    function lists(cx){return [].concat(cx.hyp||[],(cx.hypIf||[]).map(function(h){return h.add;}));}
    var definitions=KB.COMPLEXES.filter(function(cx){return cx.dir===direction&&lists(cx).indexOf(name)>=0;});
    var sourceIds=(sources||[]).map(function(cx){return cx.id;});
    var active=definitions.filter(function(cx){return sourceIds.indexOf(cx.id)>=0;});
    if(!active.length){result.reason='Не выполнены условия собственного симптомокомплекса';return result;}
    var picture=[].concat(N.typical||[],N.specific||[],N.verified||[]);
    function matches(rule,it){
      if(rule.id!==it.id)return false;
      var units=it.units||[];
      function matchesText(t){return !!t&&!(rule.excludeWhen&&reI(rule.excludeWhen).test(t))&&(!rule.when||reI(rule.when).test(t));}
      return units.length?units.some(function(unit){return matchesText(Bindings.unitTexts(unit,direction).join(' · '));}):matchesText(Bindings.directionText(it,direction));
    }
    // A qualified anatomical/causal meaning cannot become unqualified via a generic fallback complex.
    function qualified(it){
      var rules=[];definitions.forEach(function(cx){cx.members.forEach(function(rule){if(rule.id===it.id&&rule.when&&Array.isArray(rule.locus)&&rule.locus.indexOf(name)>=0)rules.push(rule);});});
      return !rules.length||rules.some(function(rule){return matches(rule,it);});
    }
    function anchored(items){return items.some(function(it){return Strength.anchor(it,direction,name);});}
    var screening=Strength.screen(name,own,direction);
    if(screening){result.maxTier=screening.maxTier;return finish(screening.reason,screening.items,sourceIds);}
    var evidence=own.filter(function(mm){return !mm.support&&mm.it.spec.sig!=='noise'&&(picture.indexOf(mm.it.id)>=0||definitions.some(function(cx){return cx.members.some(function(rule){return rule.id===mm.it.id&&rule.pairFor===name;});}))&&(!mm.it.spec.dx||isNamedFor(N,mm.it))&&qualified(mm.it);});
    function inComplex(cx,mm){return cx.members.some(function(rule){return !rule.support&&matches(rule,mm.it);});}
    for(var i=0;i<active.length;i++){
      var cx=active[i],local=evidence.filter(function(mm){return inComplex(cx,mm);}),directCore={};
      local.forEach(function(mm){if(cx.members.some(function(rule){return rule.core&&matches(rule,mm.it);}))directCore[mm.it.id]=1;});
      // A declared clinical combination can be informative even when none of its parts is a solo anchor.
      // Match its own active source recipe and current patient facts; never count arbitrary complaints.
      var patterns=(N.admissionPatterns||[]).filter(function(pattern){
        var required=pattern.all||[];
        return required.length>=2&&uniqArr(required).length===required.length&&required.every(function(id){return local.some(function(mm){return mm.it.id===id&&isCurItem(mm.it);});});
      });
      if(patterns.length){
        var pattern=patterns[0],witnesses=local.filter(function(mm){return pattern.all.indexOf(mm.it.id)>=0&&isCurItem(mm.it);}).map(function(mm){return mm.it;});
        result.pattern=pattern.id;result.maxTier=pattern.maxTier||2;result.independentStudies=!!pattern.independentStudies;
        return finish(pattern.why||'Заданное клиническое сочетание признаков',witnesses,[cx.id]);
      }
      var directMinimum=Object.keys(directCore).length>=(cx.min||1);
      var risk=own.filter(function(mm){return (N.riskOnly3||[]).indexOf(mm.it.id)>=0&&inComplex(cx,mm);});
      var withRisk=local.filter(function(mm){return (N.typical||[]).indexOf(mm.it.id)>=0&&mm.it.spec.sig!=='context';});
      var specific=local.filter(function(mm){return (N.specific||[]).indexOf(mm.it.id)>=0&&cx.members.some(function(rule){return !rule.pairFor&&!rule.support&&(rule.core||rule.solo||(cx.core0||[]).indexOf(rule.id)>=0)&&matches(rule,mm.it);});});
      if(['остеохондроз с корешковым синдромом','радикулопатия'].indexOf(name)>=0&&!explicitRoot&&!linkedRadiation&&!linkedOtherBlock&&!focalDeficit){result.reason='Онемение само по себе не подтверждает корешковый синдром: нет установленного корешкового диагноза, распространения боли из позвоночника или связанного очагового дефицита';return result;}
      if(specific.length&&directMinimum&&anchored(specific.map(function(mm){return mm.it;})))return finish('Собственный специфический признак',specific.map(function(mm){return mm.it;}),[cx.id]);
      var solo=local.filter(function(mm){return cx.members.some(function(rule){return (rule.solo===name||rule.solo===1||rule.solo===true)&&matches(rule,mm.it);});});
      if(solo.length&&anchored(solo.map(function(mm){return mm.it;})))return finish('Разрешённое самостоятельное основание',solo.map(function(mm){return mm.it;}),[cx.id]);
      var contextual=local.filter(function(mm){return cx.members.some(function(rule){return rule.core&&rule.when&&Array.isArray(rule.locus)&&rule.locus.indexOf(name)>=0&&matches(rule,mm.it);});});
      if(contextual.length&&directMinimum&&anchored(contextual.map(function(mm){return mm.it;})))return finish('Собственный контекстный признак',contextual.map(function(mm){return mm.it;}),[cx.id]);
      var pair=local.filter(function(mm){return cx.members.some(function(rule){return rule.pairFor===name&&matches(rule,mm.it);});}),ids={};
      pair.forEach(function(mm){ids[nKey(N,mm.it)]=1;});
      var pairAnchor=pair.some(function(mm){return Strength.anchor(mm.it,direction,name)&&((N.specific||[]).indexOf(mm.it.id)>=0||(cx.core0||[]).indexOf(mm.it.id)>=0);});
      var gate=N.pairGate, gateOpen=!gate;
      if(gate){
        gateOpen=(gate.anyIds||[]).some(function(id){return local.some(function(mm){return mm.it.id===id;});});
        if(!gateOpen&&gate.text)gateOpen=local.some(function(mm){return mm.it.id===gate.text.id&&gate.text.re.test(mm.it.text||'');});
      }
      if(Object.keys(ids).length>=2&&pairAnchor&&gateOpen)return finish('Заданное сочетание собственных признаков',pair.map(function(mm){return mm.it;}),[cx.id]);
      var combos=(cx.combos||[]).filter(function(combo){return combo.noso===name&&combo.ids.every(function(id){return local.some(function(mm){return mm.it.id===id;});});});
      if(combos.length&&anchored(local.filter(function(mm){return combos.some(function(combo){return combo.ids.indexOf(mm.it.id)>=0;});}).map(function(mm){return mm.it;})))return finish('Заданная комбинация признаков',local.filter(function(mm){return combos.some(function(combo){return combo.ids.indexOf(mm.it.id)>=0;});}).map(function(mm){return mm.it;}),[cx.id]);
      if(risk.length&&withRisk.length){result.maxTier=2;return finish('Заданный фактор риска и собственное проявление: уточнение, без специфической опоры',risk.concat(withRisk).map(function(mm){return mm.it;}),[cx.id]);}
      // Preserve explicit single-disease routes when no more specific admission rule is defined.
      var hasOwnRecipe=definitions.some(function(def){return def.members.some(function(rule){return rule.pairFor===name||rule.solo===name;});});
      if(!(N.specific||[]).length&&!hasOwnRecipe&&lists(cx).length===1){
        var core=local.filter(function(mm){return cx.members.some(function(rule){return rule.core&&matches(rule,mm.it);});}),coreIds={};core.forEach(function(mm){coreIds[mm.it.id]=1;});
        if(Object.keys(coreIds).length>=(cx.min||1)&&anchored(core.map(function(mm){return mm.it;})))return finish('Опора единственного профиля комплекса',core.map(function(mm){return mm.it;}),[cx.id]);
      }
    }
    // Сопоставляем текущие признаки самого пациента, в том числе из разных разделов.
    // Связь с холодом/нагрузкой относится к кашлю, а не к любой соседней жалобе.
    if(direction==='pulmo'&&name==='бронхиальная астма'){
      var coughItems=own.map(function(mm){return mm.it;}).filter(function(it){
        if(it.id!=='cough'||!isCurItem(it))return false;
        return (it.units||[]).some(function(unit){
          var fragment=Bindings.unitTexts(unit,'pulmo').join(' ');
          if(!/каш[её]?л/.test(fragment.toLowerCase())||/(?:только|лишь)\s+(?:когда болел|при (?:орви|простуд)|после еды)|(?:сейчас|теперь)\s+(?:уже\s+)?(?:не кашляю|кашля нет)/i.test(fragment))return false;
          return /^(?:беспокоит\s+|отмечаю\s+)?кашель[.!]?\s*$|на\s+холод|холодн[а-яё]*\s+воздух|при\s+(?:беге|нагрузке|контакте)|по\s+ночам|ночной\s+кашель|вне\s+простуд|в\s+сезон|весной|пыльц|цветени|приступ[а-яё]*\s+кашл|(?:часто|регулярно|периодически)\s+кашл/i.test(fragment);
        });
      });
      var allergyItems=uniqArr([].concat.apply([],coughItems.map(function(it){return it.airborneContext||[];}))).filter(function(it){
        return isCurItem(it)&&it.s1.keep&&it.s2&&it.s2.keep&&!it.family;
      });
      if(coughItems.length&&allergyItems.length&&!own.some(function(m){return ['dx_asthma','syn_dx_asthma'].indexOf(m.it.id)>=0;})){
        result.pattern='recurrent-cough-inhalant-allergy';result.maxTier=2;
        return finish('Кашель вне простуды или при нагрузке на фоне аллергии: уточнить вариабельность дыхательных симптомов',coughItems.concat(allergyItems),['P_obstr']);
      }
    }
    result.reason='Поддерживающих жалоб недостаточно для самостоятельного основания заболевания';
    return result;
  }

  function tierContext(KB, m, x, complaints, all) {
    var N = (KB.NOSO || {})[x.name] || { typical: [] };
    var typ = (N.typical || []).concat(N.specific || []), atyp = N.atypical || [];
    var locusIt = m.members.filter(function (mm) { return locusFor(mm, x.name); }).map(function (mm) { return mm.it; });
    var matchedMentions = complaints.filter(function (it) { return !it.family && !(it.agreed&&it.agreed.id==='remote-syncope-not-current') && !(it.agreed&&it.agreed.profileExcluded) && (typ.indexOf(it.id) >= 0 || locusIt.indexOf(it) >= 0); }),matched=[],matchedKeys={};
    // Multiple questionnaire sections can mention the same clinical feature.
    // Keep every source record in the evidence graph, but count one feature per
    // disease profile; episode frequency and timing stay on its context facts.
    matchedMentions.forEach(function(it){var key=nKey(N,it);if(!matchedKeys[key]){matchedKeys[key]=1;matched.push(it);}});
    // Названный диагноз — только нозологическая формулировка (признак dx); синдромы, симптомы и «выставляли аритмию» диагнозом не считаются (решение эксперта 10.10.2026).
    var ver = all.filter(function (it) { return (N.verified || []).indexOf(it.id) >= 0 && isNamedFor(N, it, x.name); });
    // Названный пациентом диагноз (решение эксперта 10.10.2026): класс по вероятности стойких последствий.
    var cl = ver.length ? namedClass(KB, x.name, ver, all) : null;
    var c = {
      N: N, name:x.name, typ: typ, atyp: atyp, locusIt: locusIt, complaints: complaints, all: all, matched: matched,
      cur: matched.filter(isCurItem),
      atypM: complaints.filter(function (it) { return it.family || (typ.indexOf(it.id) < 0 && locusIt.indexOf(it) < 0); }), // атипичные и не относящиеся к картине
      // GI bleeding remains a GI red flag. It can support a hematology profile
      // alongside independent mucosal/hematologic findings, but by itself it
      // must not force a prospective coagulopathy grade.
      // A high SPIN score is supporting evidence of social anxiety, but does not
      // independently act as a red flag that makes the anxiety profile P1.
      flags: complaints.filter(function(it){return !(x.name==='коагулопатия'&&it.id==='gi_blood')&&!(x.name==='невротическое / тревожное расстройство'&&it.id==='num_spin_dx')&&isFlag(it);}),
      cls: cl ? cl.cls : null, clsWhy: cl ? cl.why : '',
      verNames: ver.map(function (it) { return lowerFirst(it.spec.label.replace(/^Диагноз:\s*/, '')); }).join(', '),
      numS: all.filter(function (it) { return it.spec.numSusp; }),
      tier: 0, rule: ''
    };
    c.ver = c.cls === 'Н' ? [] : ver; // диагноз класса Н ничего не добавляет
    c.share = complaints.length ? c.atypM.length / complaints.length : 0;
    return c;
  }
  function temporalState(it) { return Temporal.state(it.contextFacts || readContext(it)); }
  // Неопределённое/опровергнутое утверждение остаётся видимым для уточнения,
  // но не должно само запускать текущую клиническую картину или красный флаг.
  function isCurItem(it) { return !!(it.s1 && it.s1.keep && !it.s1.doubt && temporalState(it).current); }
  function temporalTrace(items) {
    var trace={source:'context-facts',current:[],past:[],resolved:[],unspecified:[]};
    items.forEach(function(it){var time=temporalState(it);trace[time.state].push({recordId:it.recordId||null,conceptId:it.id});});
    return trace;
  }

  // Правила уровня — проверяются по порядку, первое сработавшее задаёт уровень и объяснение.
  var TIER_RULES = [
    { name: 'подтверждённый гастрит с актуальными жалобами',
      test: function (c) { return c.name === 'хронический гастрит' && c.ver.some(function (it) { return /(?:ФГДС|гастроскоп|эндоскопическ[а-яё]*s+исследован|результат[а-яё]*s+ФГДС)/i.test(assertionEvidenceText(it)); }) && c.complaints.some(isCurItem); },
      apply: function (c) { c.tier = 1; c.rule = 'гастрит подтверждён ФГДС, есть актуальные жалобы — перспективное направление'; } },
    { name: 'тяжёлый мигренеподобный приступ с временной слабостью конечности',
      test: function (c) {
        if(c.name!=='мигрень')return false;
        var severeHeadache=c.complaints.filter(function(it){return it.id==='headache'&&isCurItem(it)&&/(?:6\s*[-–]\s*10|7\s*[-–]\s*10|8\s*[-–]\s*10|9\s*[-–]\s*10|10\s*балл)/i.test(it.text||'')&&/(?:свыше|более|дольше)\s*3\s*(?:х|[-– ]?ё?)?\s*час|3\s*час[а-яё]*/i.test(it.text||'')&&/пульсир/i.test(it.text||'')&&/усилива[а-яё]*[^.;·]{0,55}(?:физическ[а-яё]*\s+)?нагрузк/i.test(it.text||'');});
        var recurrentHeadache=severeHeadache.some(function(it){return /(?:часто|повтор|ежедневн|кажд[а-яё]*\s+день|\d+\s*[-–]\s*\d+\s*(?:раз[а-яё]*\s+)?в\s+месяц|(?:два|2)[-– ]?(?:три|3)\s+раз[а-яё]*\s+в\s+месяц|раз[а-яё]*\s+в\s+недел)/i.test(it.text||'');});
        var transientLimbWeakness=ALL_ITEMS.some(function(it){var t=it.text||'';return !it.family&&it.id==='paresis'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&/(?:времен|преходящ|эпизодическ)/i.test(t)&&/(?:рук|ног|конечност)/i.test(t)&&!/(?:в\s+детств|давно|годы?\s+назад|несколько\s+лет\s+назад|сейчас\s+(?:нет|не\s+было))/i.test(t);});
        var weaknessLinkedToHeadache=transientLimbWeakness&&ALL_ITEMS.some(function(it){var t=it.text||'';return !it.family&&it.id==='paresis'&&/(?:во\s+время|при|на\s+фоне|перед|вместе\s+с)[^.;·\n]{0,60}(?:головн[а-яё]*\s+бол|мигрен|аур)|(?:головн[а-яё]*\s+бол|мигрен|аур)[^.;·\n]{0,60}(?:слабост|парез|онем)/i.test(t);});
        return severeHeadache.length>0&&(recurrentHeadache||weaknessLinkedToHeadache);
      },
      apply: function (c) { c.tier = 1; c.rule = 'Выраженный мигренеподобный приступ с длительностью более 3 часов, пульсацией, усилением при нагрузке и временной слабостью конечности требует перспективной неврологической оценки'; } },
    { name: 'названный диагноз класса Н без жалоб',
      test: function (c) { return c.cls === 'Н' && !c.complaints.length; },
      apply: function (c) { c.tier = 3; c.rule = 'назван диагноз (' + c.verNames + ') — перенесённое заболевание без стойких последствий'; } },
    { name: 'только анамнез или показатель ниже порога',
      test: function (c) { return !c.ver.length && !c.complaints.length; },
      apply: function (c) {
        c.tier = 2;
        c.rule = c.numS.length ? (c.numS.every(function (it) { return /порога установления диагноза/.test(it.spec.label); }) ? labels(c.numS) : 'показатель ниже порога установления диагноза (' + labels(c.numS) + ')')
          : 'только анамнез (' + labels(c.all.filter(function (it) { return it.spec.sig === 'context'; })) + '), текущих проявлений нет — уточнить последствия';
      } },
    { name: 'названный диагноз класса П',
      test: function (c) { return c.cls === 'П'; },
      apply: function (c) { c.tier = 1; c.rule = 'назван диагноз (' + c.verNames + ') — стойкие последствия вероятны' + (c.clsWhy ? ' (' + c.clsWhy + ')' : ''); } },
    { name: 'названный диагноз класса С',
      // Перспективное, если текущих жалоб из картины болезни (типичных или атипичных) две и более и они — не меньше половины жалоб.
      test: function (c) { return c.cls === 'С'; },
      apply: function (c) {
        var picK = {}, othK = {};
        c.complaints.forEach(function (it) {
          if (it.family || it.spec.numSusp || isBg(c, it)) return;
          var k = symKey(it), inPic = c.typ.indexOf(it.id) >= 0 || c.atyp.indexOf(it.id) >= 0 || c.locusIt.indexOf(it) >= 0;
          if (inPic && isCurItem(it)) picK[k] = 1; else if (!inPic) othK[k] = 1;
        });
        var nP = Object.keys(picK).length, nO = Object.keys(othK).filter(function (k) { return !picK[k]; }).length;
        // Красный флаг из картины болезни переводит в перспективное (решение эксперта 10.10.2026: «геморрой + кровь из заднего прохода»).
        var flagPic = c.flags.filter(function (f) { return isCurItem(f) && (c.typ.indexOf(f.id) >= 0 || c.atyp.indexOf(f.id) >= 0 || c.locusIt.indexOf(f) >= 0); });
        var ok = flagPic.length > 0 || nP >= 2 && nP / (nP + nO) >= 0.5;
        c.tier = ok ? 1 : 2;
        c.rule = 'назван диагноз (' + c.verNames + ') — последствия возможны' + (c.clsWhy ? ' (' + c.clsWhy + ')' : '') + (flagPic.length ? '; красный флаг из картины болезни (' + labels(flagPic) + ')' : '; текущих жалоб из картины болезни ' + nP + ' из ' + (nP + nO)) + (ok ? ' — перспективное' : '');
      } },
    { name: 'высокий SPIN без клинически подтверждённой тяжести',
      // SPIN is interpreted together with the reported symptoms. A high score
      // with only social hesitation/avoidance and mild nonspecific complaints
      // stays P2 unless another scale, diagnosis, or stronger symptom supports P1.
      test: function (c) {
        if(c.name!=='невротическое / тревожное расстройство'||c.ver.length)return false;
        var highSpin=c.all.some(function(it){return it.id==='num_spin_dx'&&isCurItem(it);});
        var otherScaleOrDiagnosis=c.all.some(function(it){return ['num_gad_dx','num_hads_a_dx','num_hads_d_dx','dxn61','dxn62'].indexOf(it.id)>=0&&isCurItem(it);});
        var mildOnly=c.matched.length>0&&c.matched.every(function(it){return ['social_anx','phobia','low_mood','irrit','fatigue','weakness','num_spin_dx'].indexOf(it.id)>=0;});
        return highSpin&&!otherScaleOrDiagnosis&&mildOnly;
      },
      apply: function (c) { c.tier=2;c.rule='Высокий SPIN сочетается только с социальным волнением/избеганием и лёгкими неспецифическими жалобами; оценивать вместе с остальными шкалами, до клинического подтверждения оставить сомнительное направление'; } },
    { name: 'красный флаг — типичное проявление', flag: true,
      test: function (c) { return c.flags.some(function (f) { return isCurItem(f) && c.matched.indexOf(f) >= 0; }); },
      apply: function (c) { c.tier = 1; c.rule = 'красный флаг — типичное проявление (' + labels(c.flags.filter(function (f) { return c.matched.indexOf(f) >= 0; })) + ')'; } },
    { name: 'красный флаг вне типичной картины', flag: true,
      test: function (c) { return c.flags.some(isCurItem); },
      // Решение эксперта 10.10.2026: флаг вне картины делает нозологию не ниже сомнительной, но сильную картину не понижает
      // (тревожное расстройство с пятью типичными жалобами и «постоянной тошнотой» — перспективное).
      apply: function (c) {
        var share = TIER_RULES.filter(function (r) { return r.name === 'доля нетипичных жалоб'; })[0];
        share.apply(c);
        if (c.tier === 1) c.rule += '; красный флаг вне типичной картины (' + labels(c.flags) + ') оценку не снижает';
        else { c.tier = 2; c.rule = 'красный флаг вне типичной картины (' + labels(c.flags) + ')'; }
      } },
    { name: 'доля нетипичных жалоб',
      // ≤30 % — перспективное, 30–50 % — сомнительно-перспективное, > 50 % — неперспективное (решение эксперта).
      // Жалобы считаются по разным проявлениям; показатель ниже порога и общий фон не учитываются; наследственность — нетипичный участник.
      test: function () { return true; },
      apply: function (c) {
        // Решение эксперта 10.10.2026: атипичные проявления (входят в картину болезни) — вес ½;
        // нетипичные (к картине не относятся) и наследственность — вес 0, против нозологии не считаются.
        // Симптомная степень отражает актуальную клиническую картину: старые эпизоды
        // остаются видимыми для анамнеза/уточнения, но не усиливают её за счёт другого
        // текущего симптома. Подтверждённые диагнозы оцениваются отдельно через c.ver.
        var activeMatched = c.matched.filter(isCurItem);
        var activeAtypM = c.atypM.filter(function (it) { return it.family || isCurItem(it); });
        var typKeys = {}, nonKeys = {};
        activeMatched.forEach(function (it) { if (!it.spec.numSusp && !isBg(c, it)) typKeys[nKey(c.N, it)] = 1; });
        activeAtypM.forEach(function (it) {
          if (it.spec.numSusp || isBg(c, it) || it.family || c.atyp.indexOf(it.id) < 0) return;
          var k = nKey(c.N, it);
          if (!typKeys[k]) nonKeys[k] = 1;
        });
        var nT = Object.keys(typKeys).length, nN = Object.keys(nonKeys).length * 0.5;
        // За две типичные считаются: последствие травмы / операции с сохраняющейся жалобой («перелом, болит при ходьбе»).
        var nTyp = nT + activeMatched.filter(function (it) { return (it.spec.consequence || it.spec.op) && RESIDUAL_NOW.test(it.text); }).length
          + (activeMatched.length && c.all.some(function (it) { return it.spec.op && !it.family; }) ? 1 : 0);
        if (!nT && !nN) { c.tier = activeMatched.length || c.ver.length ? 2 : c.matched.length ? 2 : 3; c.rule = activeMatched.length ? 'только показатели ниже порога установления диагноза / общие жалобы' : c.matched.length ? 'только проявления в прошлом или разрешённые эпизоды' : 'нет жалоб'; }
        else {
          c.share = nN / (nT + nN);
          c.tier = c.share > 0.5 ? 3 : c.share > 0.3 ? 2 : 1;
          c.rule = 'типичных ' + nT + ', атипичных ' + (nN * 2) + ' (вес ½) — ' + Math.round(c.share * 100) + '%';
          // Три и более разные типичные жалобы — перспективное и при доле до 50 % (решение эксперта 10.10.2026).
          if (c.tier === 2 && nT >= 3) { c.tier = 1; c.rule += ', типичных жалоб ' + nT; }
          // Одна типичная жалоба — сомнительно (решение эксперта 09.10.2026).
          if (c.tier === 1 && nTyp < 2) { c.tier = 2; c.rule += ', типичная жалоба одна'; }
          // Две типичные жалобы — перспективно, только если одна из них ключевая (специфичный признак нозологии,
          // последствие травмы / операции или названный диагноз); три и более — перспективно (решение эксперта 10.10.2026).
          var keyIt = activeMatched.filter(function (it) { return (((c.N.specific || []).indexOf(it.id) >= 0 && Strength.anchor(it,null,c.name)) || it.spec.consequence || it.spec.op || it.spec.dx); });
          if (c.tier === 1 && nT < 3 && !keyIt.length && !c.ver.length) { c.tier = 2; c.rule += ', две типичные без ключевого признака'; }
        }
        if (c.tier === 1 && c.matched.length && !c.cur.length) {
          c.tier = 2;
          var pastOnly=c.matched.every(function(it){var state=temporalState(it).state;return state==='past'||state==='resolved';});
          c.rule += pastOnly ? ', типичные — только в прошлом' : ', актуальность типичных проявлений не уточнена';
        }
      } }
  ];

  // Ограничения — применяются по порядку после правила уровня и могут только понизить его.
  var TIER_LIMITS = [
    { name: 'миопия корректируется очками',
      // Решение эксперта 12.12.2026: при подтверждённой слабой миопии, которая корректируется очками, вклад диагноза не выше P2.
      apply: function (c) {
        if (c.name !== 'миопия и другие нарушения рефракции' || c.tier !== 1) return;
        var glasses = c.all.some(function (it) { return it.id === 'vision' && /(?:нош[уа]|использу[а-яё]*|приобр[её]л[а-яё]*)[^.;·]{0,40}(?:очк|линз)/i.test(assertionEvidenceText(it)); });
        var low = c.all.some(function (it) { return it.id === 'dxn35' && /слаб[а-яё]*\s+степен[а-яё]*[^.;·]{0,30}миоп|миоп[^.;·]{0,30}слаб[а-яё]*\s+степен/i.test(assertionEvidenceText(it)); }) || c.all.some(function (it) { return it.id === 'num_myop_susp' && /[-−]\s*[0-3](?:[.,]\d+)?/.test(assertionEvidenceText(it)); });
        var correctionSurgery = c.all.some(function (it) { return it.id === 'dxn35' && /операци[а-яё]*[^.;·]{0,55}коррекци[а-яё]*[^.;·]{0,45}(?:миоп|астигмат|зрени)/i.test(assertionEvidenceText(it)); });
        var quantifiedRefraction = c.all.some(function (it) { return ['num_myop_dx','num_myop_susp','num_myopw_dx','num_astig_dx','num_astig_susp','num_hyper_dx','num_hyper_susp'].indexOf(it.id) >= 0 && /\d/.test(assertionEvidenceText(it)); });
        // Owner decision 17.12.2026: after refractive-correction surgery, a bare
        // refractive label without measured severity is at most P2. Keep the cap
        // on this refractive profile only; distinct ocular profiles are evaluated
        // independently and may still determine the direction's final tier.
        if (correctionSurgery && !quantifiedRefraction || glasses && low) { c.tier = 2; c.rule = correctionSurgery ? 'Нарушение рефракции после коррекции без измеренной степени; вклад этого профиля не выше сомнительного' : 'Слабая миопия корректируется очками; вклад диагноза не выше сомнительного'; }
      } },
    { name: 'неспецифическая картина саркоидоза лёгких',
      // Owner decision 17.12.2026: generic cough, dyspnoea and chest discomfort
      // without a named diagnosis or specific marker do not raise sarcoidosis above P2.
      apply: function (c) {
        if (c.name !== 'саркоидоз лёгких' || c.tier !== 1 || c.ver.length) return;
        var objectiveMarker = c.all.some(function (it) { return ['num_sarc_dx','syn_dx_sarc','dx_sarc'].indexOf(it.id) >= 0 && isNamedFor(c.N,it); });
        var nonspecificOnly = c.matched.length > 0 && c.matched.every(function (it) { return ['cough','dyspnea','chest_pain'].indexOf(it.id) >= 0; });
        if (!objectiveMarker && nonspecificOnly) { c.tier = 2; c.rule = 'Только неспецифические кашель, одышка и дискомфорт в груди без названного диагноза или специфического маркера; не выше сомнительного'; }
      } },
    { name: 'красный флаг объяснён пациентом',
      // Решение эксперта 11.10.2026: красный флаг, который пациент сам объясняет («после ДТП», «на фоне простуды») или
      // «больше не повторялся», — не выше сомнительного; без объяснения — по общим правилам.
      apply: function (c) {
        var fl = c.flags.filter(function (f) { return !f.family; });
        if (c.tier === 1 && !c.ver.length && c.ruleFlag && fl.length && fl.every(function (f) { return f.s1 && f.s1.explFlag; })) { c.tier = 2; c.rule = 'красный флаг объяснён пациентом / больше не повторялся; ' + c.rule; }
      } },
    { name: 'только показатели ниже порога',
      apply: function (c) { if (c.tier === 1 && !c.ver.length && c.matched.length && c.matched.every(function (it) { return it.spec.numSusp; })) { c.tier = 2; c.rule = labels(c.matched); } } },
    { name: 'ограничение нозологии (гастрит)',
      // Подтверждённый диагноз вместе с актуальными профильными жалобами — отдельное основание;
      // ограничение по статье 59 относится к диагнозу без клинической картины.
      apply: function (c) { var confirmedWithCurrentComplaints=c.name==='хронический гастрит'&&c.ver.length>0&&c.complaints.some(isCurItem); if (c.N.capTier && !confirmedWithCurrentComplaints && c.tier < c.N.capTier) { c.tier = c.N.capTier; c.rule = c.N.capWhy + '; ' + c.rule; } } },
    { name: 'подтверждённое заболевание ЖКТ с текущей картиной',
      // Owner decision: a named, confirmed Article 59 diagnosis plus a current
      // symptom from that disease profile is prospective. The schedule-class
      // score must not keep this already-worked-up clinical direction at P2.
      apply: function (c) {
        // NOSO entries do not carry the RB article number here; use their
        // disease-picture anchors to scope this rule to GI profiles.
        var giProfile=c.typ.indexOf('g_pain')>=0||c.typ.indexOf('steator')>=0;
        var currentProfileComplaint=c.complaints.some(function(it){return isCurItem(it)&&(c.typ.indexOf(it.id)>=0||(c.N.specific||[]).indexOf(it.id)>=0);});
        if(giProfile&&c.ver.length>0&&currentProfileComplaint&&c.tier===2){c.tier=1;c.rule='названный диагноз подтверждён и есть текущая жалоба из его клинической картины; перспективное; '+c.rule;}
      } },
    { name: 'нужен анамнез (прочие инфекции)',
      // Решение эксперта 10.10.2026: бруцеллёз, токсоплазмоз, описторхоз, глубокие микозы, сифилис без анамнеза (диагноз,
      // эпидемиологические данные, госпитализация в инфекционное отделение) маловероятны — неперспективно. Туберкулёз, гепатиты, ВИЧ — по общим правилам.
      apply: function (c) {
        if (!c.N.needHx) return;
        var ids = c.N.needHx.concat(c.N.verified || []);
        if (!c.all.some(function (it) { return !it.family && ids.indexOf(it.id) >= 0; })) { c.tier = 3; c.rule = 'без анамнеза (диагноз, эпидемиологические данные) инфекция маловероятна; ' + c.rule; }
      } },
    { name: 'только фактор риска (ВИЧ)',
      // Решение эксперта 10.10.2026: незащищённые контакты без жалоб и без диагноза — неперспективно.
      apply: function (c) {
        if (!c.N.riskOnly3 || c.ver.length || c.complaints.some(function (it) { return !it.family; })) return;
        if (c.all.some(function (it) { return !it.family && c.N.riskOnly3.indexOf(it.id) >= 0; })) { c.tier = 3; c.rule = 'только фактор риска (' + labels(c.all.filter(function (it) { return c.N.riskOnly3.indexOf(it.id) >= 0; })) + '), жалоб нет'; }
      } },
    { name: 'нужна степень (сколиоз)',
      // Решение эксперта 10.10.2026: сколиоз без явного указания степени или градусов — не выше сомнительно-перспективного.
      apply: function (c) { if (c.N.capUnless && c.tier === 1 && !c.all.some(function (it) { return c.N.capUnless.indexOf(it.id) >= 0; })) { c.tier = 2; c.rule = c.N.capUnlessWhy + '; ' + c.rule; } } },
    { name: 'ограничение проявления (снижение клеток крови без проявлений)',
      apply: function (c) {
        // A cap on an isolated observation is not a cap on its combination with another complaint.
        function capped(it) { return it.spec.capTier && !(it.spec.capSolo && c.matched.some(function(other){return !other.family&&!other.spec.numSusp&&!other.spec.isNum&&symKey(other)!==symKey(it);})); }
        var capIt = c.matched.some(function (it) { return !capped(it) && !it.spec.numSusp && !it.spec.isNum; }) ? null : c.all.filter(function (it) { return capped(it) && c.tier < it.spec.capTier; })[0];
        if (capIt) { c.tier = capIt.spec.capTier; c.rule = capIt.spec.capWhy + '; ' + c.rule; }
      } },
    { name: 'нужны текущие проявления (нестабильность суставов)',
      apply: function (c) {
        if (c.N.needCurrent && c.tier === 1 && !c.all.some(function (it) { return isCurItem(it) && (c.typ.indexOf(it.id) >= 0 || (c.N.verified || []).indexOf(it.id) >= 0) && !RESOLVED_PAST.test(it.text); })) { c.tier = 2; c.rule = c.N.needCurrentWhy + '; ' + c.rule; }
      } },
    { name: 'явно не мешает жизни при умеренных психометрических значениях',
      apply: function (c) {
        var text=c.all.map(function(it){return norm(it.text||'');}).join(' · ');
        var anxietyProfile=/^невротическое\s*\/\s*тревожное\s+расстройство$/i.test(c.name||'');
        var noInterference=/(?:в\s+жизни\s+)?не\s+мешает/i.test(text)&&/(?:не\s+по\s+мог[а-яё]*\s+раз|не\s+так\s+часто|редко)/i.test(text);
        var diagnosticScale=c.all.some(function(it){return /^num_(?:spin|gad|hads_[ad])_dx$/.test(it.id);});
        var redFlag=c.flags.some(function(it){return !it.spec.numSusp;});
        if(c.tier===1&&anxietyProfile&&!c.ver.length&&noInterference&&!diagnosticScale&&!redFlag){c.tier=2;c.rule='Клиент уточняет, что проверки редкие и не мешают жизни; имеющиеся баллы ниже порогов выраженной тревожности, поэтому профиль до уточнения не выше сомнительного; '+c.rule;}
      } }
  ];

  function tierOf(KB, m) {
    // Наследственность (заболевание у родственника) считается нетипичным участником: не подтверждает и не поддерживает нозологию.
    var complaints = m.members.filter(function (x) { return x.it.spec.sig !== 'context' || x.it.family; }).map(function (x) { return x.it; });
    var all = m.members.filter(function (x) { return !x.it.family; }).map(function (x) { return x.it; });
    var best = null;
    (m.rbCheck || []).filter(function (x) { return x.ok; }).forEach(function (x) {
      var c = tierContext(KB, m, x, complaints, all);
      for (var i = 0; i < TIER_RULES.length; i++) if (TIER_RULES[i].test(c)) { TIER_RULES[i].apply(c); c.ruleName = TIER_RULES[i].name; c.ruleFlag = !!TIER_RULES[i].flag; break; }
      TIER_LIMITS.forEach(function (l) { l.apply(c); });
      if(c.tier===1&&!c.ver.length&&c.matched.length&&!c.matched.some(function(it){return Strength.anchor(it,null,x.name);})) { c.tier=2;c.rule='Только поддерживающие жалобы без самостоятельной диагностической опоры; '+c.rule; }
      if(x.admission&&x.admission.maxTier&&c.tier<x.admission.maxTier){c.tier=x.admission.maxTier;c.rule=x.admission.reason+'; '+c.rule;}
      // Шкалы (HADS, GAD-7, SPIN) — в первую очередь (решение эксперта 10.10.2026): балл на уровне диагноза — перспективное
      // (красный флаг — типичное проявление), балл ниже порога — не ниже сомнительного.
      if (c.tier === 3 && !c.N.needHx && c.matched.some(function (it) { return /^num_(hads|gad|spin)_susp$/.test(it.id); })) { c.tier = 2; c.rule = 'балл по шкале ниже порога установления диагноза — не ниже сомнительного; ' + c.rule; }
      var why = c.rule + '; типичных: ' + c.matched.length;
      x.match = { tier: c.tier, ratio: c.share, matched: c.matched.map(function (it) { return it.spec.label; }), atypical: c.atypM.filter(function (it) { return !it.family && c.atyp.indexOf(it.id) >= 0; }).map(function (it) { return it.spec.label; }), total: complaints.length, why: why, ruleName: c.ruleName };
      x.match.temporal = temporalTrace(c.matched);
      var score = (4 - c.tier) * 10 + (c.ver.length ? 3 : 0) + (c.flags.length ? 2 : 0) + c.matched.length / Math.max(1, complaints.length) - c.share;
      if (!best || score > best.score) best = { tier: c.tier, score: score, why: x.name + ' — ' + why };
    });
    m.tier = best ? best.tier : 3;
    m.tierScore = best ? best.score : 0;
    m.tierWhy = best ? best.why : 'нет нозологий, прошедших сверку';
  }


  var POSTOP_NOSO = /операц|резекц|спаечн|демпинг/i;
  var OPERATED = /оперир|операци|хирург|резекци|удалял|удалил|удален|ушива|ушил|зашива|зашил|наложил[иа]?\s+шв|(^|[^а-яё])(раз|вы)?резал|разрез|лапароскоп|лапаротом|\S*эктоми|грыжесеч|шунтир|стентир|трансплант|протезир/i;
  var INJURED = /травм|сотрясен|контузи|(^|[^а-яё])чмт|вмятин|ранени|ранен[аоы]?(\s|$)|ножев|огнестрел|ДТП|авари|падени|удар/i;

  // Уточнения врача: каждое присоединяется к своей жалобе (или к блоку) и учитывается при повторном разборе.
  // Пояснение к жалобе: время, частота, течение, диагноз, лечение, документы.
  var NOTE_QUAL = /\d|раз|год|лет|месяц|недел|дн[ейя]|сутк|детств|юност|школ|арми|ставил|выставл|диагноз|установ|подтвержд|прош|постоянн|иногда|редко|часто|ежедневн|давно|недавно|сейчас|после|при\s|во\s+время|нагрузк|покое|ночью|утром|вечером|документ|выписк|справк|лечил|лечени|наблюда|учёт|учет|госпитал|стационар|операц|приним|таблетк|препарат|связан|из-за|вследствие|на\s+фоне|не\s+наруш|наруша|меша|огранич|не\s+мешает|проходит|усилива|уменьша|в\s+норме|нормальн|не\s+было|не\s+обследова|не\s+обращал/i;
  function applyNotes(KB, blocks, notes) {
    (notes || []).forEach(function (n) {
      var t = String(n.text || '').trim();
      if (!t) return;
      var b = blocks.filter(function (x) { return x.id === n.block; })[0] || blocks.filter(function (x) { return x.id === 'general'; })[0] || blocks[0];
      if (!b) return;
      var target = null;
      if (n.item) [b].concat(blocks).forEach(function (x) { if (!target) target = x.items.filter(function (it) { return it.id === n.item; })[0] || null; });
      if (target) { target.texts.push('Уточнение врача: ' + t); (target.units = target.units || []).push({ t: ['Уточнение врача: ' + t], s: 'cx' }); target.text = icdX(target.texts.join(' · ')); target.amended = true; (target.notes = target.notes || []).push(t); }
      // Новые проявления, названные в уточнении, добавляются в блок.
      var found = 0, lost = [];
      segment(t, true).forEach(function (seg) {
        var sps = matchSpecs(KB, seg, 'cx', true);
        // Часть уточнения без распознанных проявлений: пояснение к жалобе (время, частота, диагноз, лечение) прикрепляется к ней,
        // а остальное показывается врачу как нераспознанное, а не теряется молча.
        if (!sps.length && !NOTE_QUAL.test(seg) && !(KB.SERVICE && KB.SERVICE.test(seg))) lost.push(seg);
        sps.forEach(function (sp) {
          found++;
          if (target && sp.id === target.id) return;
          var host = blocks.filter(function (x) { return x.items.some(function (it) { return it.id === sp.id; }); })[0];
          if (host) { var it0 = host.items.filter(function (it) { return it.id === sp.id; })[0]; it0.texts.push('Уточнение врача: ' + seg); (it0.units = it0.units || []).push({ t: ['Уточнение врача: ' + seg], s: 'cx' }); it0.text = icdX(it0.texts.join(' · ')); it0.amended = true; (it0.notes = it0.notes || []).push(seg); return; }
          var home = blocks.filter(function (x) { return x.id === sp.home; })[0] || b;
          var it = { id: sp.id, spec: sp, texts: ['Уточнение врача: ' + seg], hasHx: false, hasCx: true, block: home.id, amended: true, fromNote: true, notes: [seg] };
          it.text = it.texts[0]; home.items.push(it);
        });
      });
      // Уточнение к блоку без известных базе проявлений не теряется: попадает в «не распознано» для ручного просмотра.
      if (!target && !found) b.unknown.push('Уточнение врача: ' + t);
      else lost.forEach(function (seg) { b.unknown.push('Уточнение врача (не распознано): ' + seg); });
    });
  }

  // ---- Разбор анкеты: этапы ----
  // 1. Распознавание: блоки анкеты → проявления; общие жалобы распределяются по системам; этапы 1–2 (актуальность, значимость).
  function prepareRecognition(KB, text, notes) {
    var parsed = parse(text, KB);
    Answers.index(text, parsed.blocks);
    var blocks = parsed.blocks.map(function (b) {
      var ex = extract(KB, b, text);
      return { id: b.id, title: b.title, free: b.free, items: ex.items, unknown: ex.unknown, negated: ex.negated, supportingInfo: ex.supportingInfo, saidNo: ex.saidNo };
    });

    // Общие жалобы и свободный текст распределяются по системам: если проявление уже есть в каком-то блоке — это дубль.
    var general = null;
    blocks.filter(function (b) { return b.free; }).forEach(function (fb) {
      if (fb.id === 'general') general = fb;
      fb.items.forEach(function (it) {
        var home = blocks.filter(function (b) { return b.id === it.spec.home; })[0];
        var host = blocks.filter(function (b) {
          return !b.free && b.items.some(function (x) { return x.id === it.id && !!x.family === !!it.family; });
        })[0] || home;
        if (!host) {
          var def = KB.BLOCKS.filter(function (d) { return d.id === it.spec.home; })[0];
          host = { id: it.spec.home, title: def ? def.title : it.spec.home, items: [], unknown: [], saidNo: false };
          blocks.push(host);
        }
        var same = host.items.filter(function (x) {
          if (x.id !== it.id || !!x.family !== !!it.family) return false;
          return it.units.every(function(unit){
            return x.units.some(function(other){
              return unit.s===other.s && unit.t.length===other.t.length &&
                unit.t.every(function(fragment,i){return fragment===other.t[i];});
            });
          });
        })[0];
        if (same) {
          // One concept in the profile; preserve every occurrence and its own episode context.
          same.units = same.units.concat(it.units);
          same.texts = uniqArr(same.texts.concat(it.texts));
          same.text = icdX(same.texts.join(' · '));
          same.hasCx = same.hasCx || it.hasCx; same.hasHx = same.hasHx || it.hasHx;
          same.contextRelations = (same.contextRelations || []).concat(it.contextRelations || []);
          same.contextMentions = (same.contextMentions || []).concat(it.contextMentions || []);
        } else {
          it.fromGeneral = fb.id === 'general'; it.fromFree = !it.fromGeneral;
          it.block = host.id; host.items.push(it);
        }
      });
      fb.items = [];
      (fb.negated || []).forEach(function (n) {
        var home = blocks.filter(function (b) { return b.id === n.home; })[0];
        if (home) { home.negated = (home.negated || []).concat(n); } else { fb.keepNeg = true; }
      });
      if (!fb.keepNeg) fb.negated = [];
    });

    Bindings.refineAnswers(blocks,KB);
    blocks.forEach(function(block){block.items.forEach(Bindings.annotateClinicalContext);});
    Answers.resolve(blocks, readContext);
    applyNotes(KB, blocks, notes);
    var prepared={parsed:parsed,blocks:blocks,general:general};
    if(KB.agreedPrepare)KB.agreedPrepare(prepared);
    Strength.annotate(blocks);
    return prepared;
  }
  function stageRecognize(KB, text, notes, prepared) {
    var recognition = prepared || prepareRecognition(KB, text, notes);
    var parsed = recognition.parsed, blocks = recognition.blocks, general = recognition.general;
    blocks.forEach(function (b) {
      b.items.forEach(function (it) {
        it.s1 = stage1(it);
        if (it.s1.keep) it.s2 = stage2(it);
      });
      b.after1 = b.items.filter(function (it) { return it.s1.keep; });
      b.after2 = b.after1.filter(function (it) { return it.s2.keep; });
    });

    return { parsed: parsed, blocks: blocks, general: general };
  }

  // 2. Синтез (этапы 3–4): симптомокомплексы из проявлений всех блоков, возврат сопутствующих, итог синтеза по каждому проявлению.
  function stageComplexes(KB, blocks) {
    // Этапы 3–4. Синтез по всей анкете: комплекс собирается из проявлений любых блоков,
    // поэтому учитываются общие симптомы и жалобы смежных систем.
    var byId = {};
    blocks.forEach(function (b) { byId[b.id] = b; });
    var pool = [], removed2 = [];
    blocks.forEach(function (b) {
      b.after2.forEach(function (it) { if (!it.dupOf && !(it.agreed&&it.agreed.exclusive)) pool.push(it); });
      b.after1.forEach(function (it) { if (!it.s2.keep && !it.dupOf && !it.agreed) removed2.push(it); });
      b.items.forEach(function (it) { if (!it.s1.keep && !it.dupOf && !it.agreed && it.spec.sig !== 'noise') removed2.push(it); });
    });
    var dermDef=KB.COMPLEXES.filter(function(cx){return cx.id==='D_derm';})[0], skinIds=dermDef?dermDef.core0:[];
    // A skin description may be attached to an allergy answer before it has its own vocabulary concept.
    function describesSkin(it){var t=it.text||'';return /высыпан|сыпь|зуд\s+кож|крапивниц/i.test(t)||/(?:кож|кист[ьи]|пальц|ладон)[^.;]{0,70}(?:сохн|сух|шелуш|шероховат|треск|трещин|ранк)/i.test(t)||/(?:сух|шелуш|треск|трещин|ранк)[^.;]{0,50}(?:кож|кист[ьи]|пальц|ладон)/i.test(t);}
    var skinComplaint=pool.some(function(it){return !it.family&&(skinIds.indexOf(it.id)>=0||it.spec.home==='derm'&&it.spec.sig!=='context'||describesSkin(it));});
    if(KB.contextualSkinGate&&!skinComplaint&&pool.some(function(it){return it.id==='allergy'&&!it.family;})&&KB.agreedGlobal.indexOf('56-skin-direction-needs-skin-evidence')<0)KB.agreedGlobal.push('56-skin-direction-needs-skin-evidence');
    function fits(m, it, direction) { return it.id === m.id && !(it.agreed&&it.agreed.profileExcluded) && Bindings.directionAllowed(it,direction) && (!KB.directionItemAllowed||KB.directionItemAllowed(it,direction)) && !(KB.contextualSkinGate&&direction==='derm'&&it.id==='allergy'&&!skinComplaint) && !(it.agreed&&it.agreed.routeOnly&&direction!==it.agreed.direction) && (!m.when || m.when.test(Bindings.directionText(it,direction))); }
    // Проявления по коду: участник комплекса сверяется только с проявлениями своего кода (порядок анкеты сохраняется).
    function index(list) { var o = {}; list.forEach(function (it) { (o[it.id] = o[it.id] || []).push(it); }); return o; }
    var poolBy = index(pool), allBy = index(removed2.concat(pool)), poolIds = {};
    pool.forEach(function (it) { if (!it.family) poolIds[it.id] = 1; });
    function of(by, m) { return by[m.id] || []; }

    var formed = [];
    KB.COMPLEXES.forEach(function (cx) {
      var used = {};
      if (cx.fallback) formed.forEach(function (c) { c.present.forEach(function (p) { used[p.it.id] = 1; }); });
      var present = [], coreIds = {};
      cx.members.forEach(function (m) {
        if (m.support) return;
        of(poolBy, m).forEach(function (it) {
          if (used[it.id] || !fits(m, it, cx.dir)) return;
          // Наследственность не формирует комплекс, а входит в него как нетипичный участник (фактор риска).
          if (it.family) { present.push({ it: it, core: false, atyp: true, family: true }); return; }
          if (m.pairFor) return;
          present.push({ it: it, core: !!m.core, locus: m.locus || false, solo: !!m.solo });
          if (m.core) coreIds[it.id] = 1;
        });
      });
      var scopedHypotheses=(cx.hyp||[]).filter(function(name){return (KB.NOSO[name]||{}).eventContext;});
      if(scopedHypotheses.length&&(cx.hyp||[]).length===scopedHypotheses.length&&!scopedHypotheses.some(function(name){return Bindings.eventContextAllowed(KB.NOSO[name].eventContext,present);}))return;
      // Прямо названный диагноз достаточен для формирования комплекса.
      // Сам код диагноза может быть найден в сомнительном рассказе; открывает комплекс
      // только если формулировка прошла ту же проверку уверенности, что named-профили.
      var hasDx = present.some(function (p) { return p.it.spec.dx && namedEvidence(p.it); });
      // Специфичный для нозологии симптом запускает комплекс сам; неспецифичный — в паре с другим типичным симптомом той же нозологии.
      var solo = present.some(function (p) { return p.solo; });
      var pairOk = cx.members.some(function (m) {
        if (!m.pairFor) return false;
        var N = (KB.NOSO || {})[m.pairFor] || {}, typ = (N.typical || []).concat(N.specific || []), ids = {};
        typ.forEach(function (id) { if (poolIds[id]) ids[id] = 1; });
        // Пара должна включать хотя бы один специфичный или ключевой признак, иначе два неспецифичных симптома
        // (боль в пояснице + боль в животе) открывали бы маловероятные нозологии.
        var anchor = Object.keys(ids).some(function (id) { return (N.specific || []).indexOf(id) >= 0 || (cx.core0 || []).indexOf(id) >= 0; });
        // Одна пара «кашель + мокрота» не подтверждает хронический лёгочный профиль;
        // нужны длительность симптома или другой самостоятельный респираторный признак.
        var gate=N.pairGate, gateOpen=!gate;
        if(gate){
          gateOpen=(gate.anyIds||[]).some(function(id){return !!poolIds[id];});
          if(!gateOpen&&gate.text){
            var sourceItems=poolBy[gate.text.id]||[];
            gateOpen=sourceItems.some(function(it){return gate.text.re.test(it.text||'');});
          }
        }
        return Object.keys(ids).length >= 2 && anchor && gateOpen;
      });
      if (pairOk) cx.members.forEach(function (m) {
        if (!m.pairFor) return;
        of(poolBy, m).forEach(function (it) { if (fits(m, it, cx.dir) && !it.family && !present.some(function (p) { return p.it === it; })) { present.push({ it: it, core: true }); coreIds[it.id] = 1; } });
      });
      // Типичное сочетание признаков: все признаки сочетания есть у пациента — комплекс формируется, признаки типичны для нозологии сочетания.
      var comboOk = false;
      (cx.combos || []).forEach(function (r) {
        var its = r.ids.map(function (id) { return (poolBy[id] || []).filter(function (it) { return !it.family; })[0]; });
        if (its.some(function (x) { return !x; })) return;
        comboOk = true;
        its.forEach(function (it) {
          var p0 = present.filter(function (p) { return p.it === it; })[0];
          if (p0) { p0.core = true; p0.locus = [].concat(Array.isArray(p0.locus) ? p0.locus : [], r.noso); }
          else present.push({ it: it, core: true, locus: [r.noso] });
          coreIds[it.id] = 1;
        });
      });
      if (Object.keys(coreIds).length < (cx.min || 1) && !hasDx && !solo && !pairOk && !comboOk) return;
      if (!present.some(function (p) { return !p.it.family; })) return;
      // Общие и сопутствующие симптомы, отсеянные поодиночке, возвращаются, если складываются в проблему с жалобами других блоков.
      cx.members.forEach(function (m) {
        if (!m.support) return;
        of(allBy, m).forEach(function (it) {
          if (!fits(m, it, cx.dir) || present.some(function (p) { return p.it === it; })) return;
          present.push({ it: it, core: false, support: true });
        });
      });
      // Атипичные проявления нозологий комплекса (из любых блоков) присоединяются как сопутствующие.
      // Решение эксперта 10.10.2026: только к нозологии, у которой в комплексе уже есть две и более типичные жалобы.
      var atypIds = [];
      cx.hyp.forEach(function (h) {
        var N = (KB.NOSO || {})[h]; if (!N) return;
        var typ = (N.typical || []).concat(N.specific || []), nT = {};
        present.forEach(function (p) { if (!p.it.family && typ.indexOf(p.it.id) >= 0) nT[p.it.id] = 1; });
        if (Object.keys(nT).length < 2) return;
        (N.atypical || []).forEach(function (id) { if (atypIds.indexOf(id) < 0) atypIds.push(id); });
      });
      pool.forEach(function (it) {
        // Atypical manifestations still belong to their own mention and source context.
        // Do not bypass specialty compatibility gates merely because another profile
        // lists the same concept as atypical (e.g. allergy-related cough -> GERD).
        if (atypIds.indexOf(it.id) < 0 || !Bindings.directionAllowed(it,cx.dir) || KB.directionItemAllowed && !KB.directionItemAllowed(it,cx.dir) || present.some(function (p) { return p.it === it || p.it.id === it.id; })) return;
        present.push({ it: it, core: false, atyp: true });
      });
      formed.push({ def: cx, present: present });
    });

    // Возврат отсеянных на этапе 2 симптомов, которые вошли в сочетание.
    formed.forEach(function (c) {
      var anchors = c.present.filter(function (p) { return p.core; }).map(function (p) { return lowerFirst(p.it.spec.label) + (byId[p.it.block] ? ' — ' + byId[p.it.block].title : ''); });
      c.present.forEach(function (p) {
        if (!p.support || (p.it.s1.keep && p.it.s2 && p.it.s2.keep)) return;
        var b = byId[p.it.block];
        if (!p.it.s1.keep) {
          p.it.s1 = { keep: true, kind: 'контекст', why: 'само по себе закрыто бы (' + p.it.s1.why + '), но связано с: ' + uniqArr(anchors).join('; ') };
          if (b && b.after1.indexOf(p.it) < 0) b.after1.push(p.it);
        }
        p.it.s2 = { keep: true, kind: 'сочетание', why: 'рассматривается вместе с: ' + uniqArr(anchors).join('; ') };
        if (b && b.after2.indexOf(p.it) < 0) b.after2.push(p.it);
      });
    });

    var inCx = new Map(), cxOf = new Map(), cxBlocks = [];
    formed.forEach(function (c) {
      var bl = {}; cxBlocks.push(bl);
      c.present.forEach(function (p) {
        inCx.set(p.it, (inCx.get(p.it) || 0) + 1); bl[p.it.block] = 1;
        var l = cxOf.get(p.it); if (!l) cxOf.set(p.it, l = []); if (l.indexOf(c) < 0) l.push(c);
      });
    });
    blocks.forEach(function (b) {
      b.complexes = formed.filter(function (c, k) { return cxBlocks[k][b.id]; });
      b.after2.forEach(function (it) {
        it.inCx = inCx.get(it) || 0;
        if (it.dupOf) it.s4 = { keep: false, why: 'дубль: уже учтено в блоке «' + it.dupOf + '»' };
        else if (it.inCx) {
          var other = (cxOf.get(it) || [])
            .map(function (c) { return uniqArr(c.present.filter(function (p) { return p.it.block !== it.block; }).map(function (p) { return byId[p.it.block] ? byId[p.it.block].title : ''; })); });
          var ext = uniqArr([].concat.apply([], other)).filter(Boolean);
          it.s4 = { keep: true, multi: it.inCx > 1, why: ext.length ? 'синтез с жалобами блоков: ' + ext.join(', ') : '' };
        }
        else if (it.s2.secondary) it.s4 = { keep: false, why: 'второстепенное, не входит ни в один комплекс' };
        else if (it.spec.sig === 'context') it.s4 = { keep: false, why: 'фактор риска без связанной проблемы' };
        else it.s4 = { keep: false, orphan: true, why: 'значимо, но база правил не относит к комплексу — уточнить у клиента и оценить значимость' };
      });
    });

    return { byId: byId, formed: formed };
  }

  // 3. Сверка с Расписанием (этап 5) и ранжирование каждого комплекса.
  function stageSchedule(KB, text, blocks, byId, formed) {
    var allIds = {}; blocks.forEach(function (b) { b.items.forEach(function (it) { if (!it.family && it.s1 && it.s1.keep !== false) allIds[it.id] = 1; }); });
    var clist = formed.map(function (c) {
      var m = { def: c.def, members: [], blocks: [], ids: {} };
      c.present.forEach(function (p) {
        var bt = byId[p.it.block] ? byId[p.it.block].title : '';
        if (bt && m.blocks.indexOf(bt) < 0) m.blocks.push(bt);
        // A concept may have independent source episodes. Only the same item is a duplicate;
        // counts still use concept IDs, while every episode retains its own context.
        var previous = m.members.filter(function (mm) { return mm.it === p.it; })[0];
        if (previous) { if (p.locus) previous.locus = (p.locus === true || previous.locus === true) ? true : [].concat(previous.locus || [], p.locus); return; }
        if (!p.it.family) m.ids[p.it.id] = true;
        m.members.push({ it: p.it, block: bt, support: !!p.support, atyp: !!p.atyp, family: !!p.it.family, locus: p.locus || false });
      });
      var hyp = c.def.hyp.slice();
      (c.def.hypIf || []).forEach(function (h) { if (m.ids[h.id] && hyp.indexOf(h.add) < 0) hyp.push(h.add); });
      // Ссылки пояснений на другие статьи: при условии из пояснения добавляется нозология статьи-ссылки.
      // Условие ссылки проверяется по всей анкете: признак из пояснения мог попасть в другой комплекс.
      var mt = m.members.map(function (mm) { return mm.it.text || ''; }).join(' · ');
      m.xref = (KB.XREF || []).filter(function (r) {
        if (r.from && !r.from.some(function (n) { return hyp.indexOf(n) >= 0; })) return false;
        if (!r.ids && !r.re) return true;
        // Без статьи-источника правило относится только к комплексу, где есть сам признак.
        var has = function (id) { return m.ids[id] || r.from && allIds[id]; };
        return r.ids && r.ids.some(has) || r.re && r.re.test(r.from ? mt + ' · ' + text : mt);
      });
      m.xrefAdded = {};
      m.xref.forEach(function (r) { if (hyp.indexOf(r.to) < 0) { hyp.push(r.to); m.xrefAdded[r.to] = r.ref; } });
      // Этап 5: сверка каждой нозологии со статьёй и пунктом Расписания болезней.
      // Учитываются только пункты с категорией «В» или «Д» в графе I; графы II и III — справочно.
      if(KB.agreedNoso)hyp=hyp.filter(function(h){return KB.agreedNoso(h,c.def.dir);});
      m.rbCheck = hyp.map(function (h) { return rbCheck(KB, h, text); });
      // Нозология рассматривается, только если хотя бы одна жалоба комплекса входит в её клиническую картину.
      m.rbCheck.forEach(function (x) {
        var N = (KB.NOSO || {})[x.name];
        if (!N) return;
        if (m.xrefAdded[x.name]) { x.xref = m.xrefAdded[x.name]; return; }
        // Для нозологии без описанной клинической картины (известно только название) правило не применяется.
        if (!(N.typical || []).length && !(N.specific || []).length && !(N.atypical || []).length) return;
        var ids = [].concat(N.typical || [], N.specific || [], N.verified || [], N.atypical || []);
        // Симптом, вошедший в комплекс по области поражения, относится к картине его нозологий.
        if (!ids.some(function (id) { return m.ids[id]; }) && !m.members.some(function (mm) { return locusFor(mm, x.name); })) { x.ok = false; x.irrelevant = true; }
        // Последствия операций — только если в анкете явно упомянуто хирургическое вмешательство.
        if (POSTOP_NOSO.test(x.name) && !(OPERATED.test(text) || /травм/i.test(x.name) && INJURED.test(text))) { x.ok = false; x.irrelevant = true; }
      });
      var scheduleEligible=m.rbCheck.some(function(x){return x.ok;}), admissionMembers=m.members.slice();
      // Resolve the declared source recipe on typed facts, including pair/risk witnesses.
      // A witness can be in another source section, but its own comment/context remains local.
      blocks.forEach(function(block){(block.after2||[]).forEach(function(it){
        if(admissionMembers.some(function(mm){return mm.it===it;})||it.family||!Bindings.directionAllowed(it,c.def.dir)||KB.directionItemAllowed&&!KB.directionItemAllowed(it,c.def.dir))return;
        if(c.def.members.some(function(rule){return rule.id===it.id&&!rule.support&&(!rule.when||reI(rule.when).test(Bindings.directionText(it,c.def.dir)));}))admissionMembers.push({it:it,block:block.title,support:false,atyp:false,family:false,locus:false});
      });});
      m.rbCheck.forEach(function(x){
        x.admission=profileAdmission(KB,x.name,admissionMembers,c.def.dir,[c.def]);
        if(x.ok&&!x.admission.allowed){x.ok=false;x.irrelevant=true;x.admissionRejected=true;}
        if(x.ok)admissionMembers.forEach(function(mm){if(x.admission.records.indexOf(mm.it.recordId)>=0&&!m.members.some(function(existing){return existing.it===mm.it;})){m.members.push(mm);m.ids[mm.it.id]=true;}});
      });
      m.hyp = m.rbCheck.filter(function (x) { return x.ok; }).map(function (x) { return x.name; });
      m.hypDropped = m.rbCheck.filter(function (x) { return !x.ok && !x.irrelevant; });
      var rejectedInfectiousFeverOnly=c.def.dir==='infect'&&m.def&&m.def.id==='I_fever'&&!m.hyp.length&&m.rbCheck.some(function(x){return x.admissionRejected&&x.name==='перенесённая инфекция неясной природы (в т.ч. туберкулёз)';});
      m.routingOnly=scheduleEligible&&!m.hyp.length&&!rejectedInfectiousFeverOnly&&c.present.some(function(p){return p.core&&!p.it.family&&p.it.spec.sig!=='context';});
      m.rb = m.hyp.length > 0||m.routingOnly;
      tierOf(KB, m);
      if(m.routingOnly){m.tier=2;m.tierScore=20;m.tierWhy='Жалоба определяет направление; собственных оснований конкретной нозологии недостаточно';}
      return m;
    });
    var dirOrder = Object.keys(KB.DIRECTIONS);
    clist.sort(function (a, b) { return dirOrder.indexOf(a.def.dir) - dirOrder.indexOf(b.def.dir); });

    return clist;
  }

  // 4. Вопросы врачу: только те, без которых нельзя определить направление.
  function stageQuestions(KB, text, notes, opts, blocks, clist) {
    // Принадлежность проявления к нескольким направлениям.
    var itemDirs = {};
    clist.forEach(function (m) { m.members.forEach(function (x) { var k = x.it.id; (itemDirs[k] = itemDirs[k] || { it: x.it, dirs: [] }); if (itemDirs[k].dirs.indexOf(m.def.dir) < 0) itemDirs[k].dirs.push(m.def.dir); }); });

    // Вопросы, требующие уточнения. Врачу выносится только то, без чего нельзя определить направление:
    // всё, что анкета позволяет решить сопоставлением жалоб между собой, решается автоматически.
    // «Нет» в начале блока с последующими жалобами — ответ на вопрос блока анкеты, а не противоречие: жалобы учитываются.
    var questions = [];
    var dirTier = function (list) { var o = {}; list.forEach(function (x) { o[x.dir] = Math.min(o[x.dir] || 9, x.tier); }); return Object.keys(o).sort().map(function (k) { return k + ':' + o[k]; }).join(' '); };
    var curSig = dirTier(clist.filter(function (m) { return m.rb; }).map(function (m) { return { dir: m.def.dir, tier: m.tier }; }));
    // Актуальность: вопрос задаётся, только если ответ меняет итог (направления или их перспективность).
    blocks.forEach(function (b) {
      b.after1.forEach(function (it) {
        if(!it.family&&!it.dupOf&&it.spec.clinicalQuestion){
          questions.push({type:'Клиническое уточнение',key:'clinical|'+b.id+'|'+it.id,ref:{block:b.id,item:it.id},text:it.spec.clinicalQuestion});
          return;
        }
        if (it.agreed) return;
        // Неуверенно названный диагноз должен оставаться видимым для уточнения,
        // даже если сам по себе не открыл клинический комплекс и направление.
        if(it.spec.dx&&it.s1.doubt){
          questions.push({type:'Диагноз',key:'dx-uncertain|'+b.id+'|'+it.id,ref:{block:b.id,item:it.id},text:'«'+it.spec.label+'» упомянут неуверенно или без точного заключения. Уточнить, был ли диагноз установлен, исключён или остался предположением.'});
          return;
        }
        if (!it.s1.doubt) return;
        // Current recurrence is already known. Rarity still affects significance,
        // but is not itself a missing answer about actuality.
        // `rare-recurring` deliberately has s1.doubt=true so the item can be
        // assessed at the lower significance tier. Checking isCurItem() here
        // is self-defeating (it requires !s1.doubt) and asks for frequency the
        // questionnaire already supplied. Keep the significance downgrade,
        // but don't request a redundant actuality clarification.
        if(it.s1.code==='rare-recurring'&&temporalState(it).current)return;
        // Жалоба вне комплексов на итог не влияет — перезапуск разбора не нужен, вопроса нет.
        if (!itemDirs[it.id]) return;
        if (!(opts && opts.noQ)) {
          var alt = run(text, KB, (notes || []).concat({ block: b.id, item: it.id, text: 'было однократно, прошло, сейчас не беспокоит' }), { noQ: true, tierOnly: true });
          if (dirTier(alt.directions.map(function (d) { return { dir: d.id, tier: d.tier }; })) === curSig) return;
        }
        questions.push({ type: 'Актуальность', block: b.title, key: 'act|' + b.id + '|' + it.id, ref: { block: b.id, item: it.id }, text: '«' + it.spec.label + '»: ' + it.s1.why + '. От ответа зависит направление: когда было последний раз, нарушало ли функцию, устанавливался ли диагноз?' });
      });
    });
    // Направление: жалоба, входящая в комплексы нескольких направлений, распределяется по всем им автоматически.
    // Вопрос — только если она единственное основание двух и более направлений (другие жалобы не подсказывают, куда её отнести).
    Object.keys(itemDirs).forEach(function (k) {
      var x = itemDirs[k];
      if (x.dirs.length < 2) return;
      var lone = x.dirs.filter(function (d) {
        var cs = clist.filter(function (m) { return m.rb && m.def.dir === d; });
        return cs.length && cs.every(function (m) { return !m.members.some(function (mm) { return mm.it !== x.it && !mm.family && !mm.support; }); });
      });
      if (lone.length < 2) return;
      questions.push({ type: 'Направление', key: 'dir|' + x.it.id, ref: { block: x.it.block, item: x.it.id }, text: '«' + x.it.spec.label + '» — единственная жалоба направлений: ' + lone.map(function (d) { return KB.DIRECTIONS[d].toLowerCase(); }).join(', ') + '. Уточнить характер жалобы, чтобы определить направление.' });
    });
    // Ссылки пояснений на другие статьи определяют статью Расписания — показываются в карточке направления.
    clist.forEach(function (m) {
      if (!m.rb) return;
      var seenX = {};
      (m.xref || []).forEach(function (r) { if (seenX[r.q]) return; seenX[r.q] = 1; questions.push({ type: m.def.title + ' · ' + r.ref, dir: m.def.dir, text: r.q }); });
    });
    blocks.forEach(function (b) {
      b.after2.forEach(function (it) { if (!it.agreed && it.s4 && it.s4.orphan) questions.push({ type: 'Без комплекса', block: b.title, key: 'orph|' + b.id + '|' + it.id, ref: { block: b.id, item: it.id }, text: '«' + it.spec.label + '» сохранено как значимое, но не отнесено к комплексу. Уточнить у клиента и оценить значимость.' }); });
    });
    var unknownTotal = blocks.reduce(function (n, b) { return n + b.unknown.length; }, 0);
    if (unknownTotal) questions.push({ type: 'Не распознано', key: 'unk', ref: { block: 'general' }, text: 'Не распознаны базой правил (' + unknownTotal + '), просмотреть вручную:', list: [].concat.apply([], blocks.map(function (b) { return b.unknown.map(function (u) { return { block: b.title, text: u }; }); })) });

    return { itemDirs: itemDirs, questions: questions, unknownTotal: unknownTotal };
  }

  // 5. Направления: комплексы группируются по направлениям, уровень направления — лучший из его комплексов.
  // Перечень болезней профиля направления: все нозологии комплексов этого направления (и добавленные ссылками между статьями),
  // прошедшие сверку с Расписанием, у которых среди жалоб направления есть признак из их картины.
  // Жалобы направления — участники его комплексов и значимые жалобы раздела, не вошедшие ни в один комплекс.
  // Направления, к которым нозология отнесена в комплексах (гипотезы и условные гипотезы).
  function nosoHome(KB, n) {
    if (!KB._home) { KB._home = {}; KB.COMPLEXES.forEach(function (c) { [].concat(c.hyp || [], (c.hypIf || []).map(function (h) { return h.add; })).forEach(function (x) { var a = KB._home[x] = KB._home[x] || []; if (a.indexOf(c.dir) < 0) a.push(c.dir); }); }); }
    return KB._home[n] || [];
  }

  function directionProfile(KB, d, blocks, text) {
    var HOME_DIR = { urin: 'urol', maxfac: 'dent' };
    var members = [], seen = new Map(), xrefNames = {};
    d.complexes.forEach(function (m) {
      Object.keys(m.xrefAdded || {}).forEach(function (n) { xrefNames[n] = 1; });
      m.members.forEach(function (mm) {
        // Локус комплекса («уплотнение» в комплексе зоба) относится только к нозологиям этого комплекса, а не ко всему профилю.
        var loc = mm.locus === true ? m.hyp.slice() : Array.isArray(mm.locus) ? mm.locus : null;
        var ex = seen.get(mm.it);
        if (!ex) { ex = {}; Object.keys(mm).forEach(function (k) { ex[k] = mm[k]; }); ex.locus = loc || false; seen.set(mm.it, ex); members.push(ex); }
        else {
          ex.support=!!ex.support&&!!mm.support;ex.atyp=!!ex.atyp&&!!mm.atyp;
          if (loc) ex.locus = [].concat(ex.locus || [], loc);
        }
      });
    });
    blocks.forEach(function (b) {
      (b.after2 || []).forEach(function (it) {
        if (it.agreed&&it.agreed.exclusive || it.dupOf || it.family || seen.has(it) || !(it.s4 && it.s4.orphan)) return;
        if ((HOME_DIR[it.spec.home] || it.spec.home) !== d.id) return;
        var mm = { it: it, block: b.title, support: false, atyp: false, family: false, locus: false, orphan: true };
        seen.set(it, mm); members.push(mm);
      });
    });
    members = members.filter(function(member){return Bindings.directionAllowed(member.it,d.id);});
    var ids = {};
    members.forEach(function (mm) { if (!mm.it.family) ids[mm.it.id] = 1; });
    var names = [];
    KB.COMPLEXES.forEach(function (cx) { if (cx.dir === d.id) cx.hyp.forEach(function (n) { if ((!KB.agreedNoso||KB.agreedNoso(n,d.id))&&names.indexOf(n) < 0) names.push(n); }); });
    d.complexes.forEach(function (m) { m.hyp.forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); }); });
    var admissionTrace=[];
    var entries = names.map(function (n) { return rbCheck(KB, n, text); }).filter(function (x) {
      if (!x.ok) return false;
      x.admission=profileAdmission(KB,x.name,members,d.id,d.complexes.map(function(m){return m.def;}));
      admissionTrace.push({name:x.name,decision:x.admission});
      if(!x.admission.allowed)return false;
      var N = (KB.NOSO || {})[x.name];
      if (!N) return false;
      if(!Bindings.eventContextAllowed(N.eventContext,members))return false;
      if(N.onlyDirections&&N.onlyDirections.indexOf(d.id)<0)return false;
      var pic = [].concat(N.typical || [], N.specific || [], N.verified || [], N.atypical || []);
      if (!pic.some(function (id) { return ids[id]; }) && !members.some(function (mm) { return locusFor(mm, x.name); })) return false;
      if (POSTOP_NOSO.test(x.name) && !(OPERATED.test(text) || /травм/i.test(x.name) && INJURED.test(text))) return false;
      return true;
    });
    // Решение эксперта 10.10.2026: жалобы направления складываются в комплексы болезней профиля.
    //  1) Опора: нозология, у которой есть хотя бы одна типичная жалоба (или названный диагноз).
    //  2) Опорные нозологии по убыванию числа типичных совпадений забирают свои типичные жалобы (общие — каждая)
    //     и свои атипичные, ещё не забранные другими и не типичные для другой опорной болезни.
    //  3) Остальные жалобы — нетипичные: в оценке не участвуют (вес 0) и не показываются.
    var pics = entries.map(function (x) {
      var N = (KB.NOSO || {})[x.name] || {};
      var core = {}, atyp = {};
      [].concat(N.typical || [], N.specific || [], N.verified || []).forEach(function (id) { core[id] = 1; });
      (N.atypical || []).forEach(function (id) { if (!core[id]) atyp[id] = 1; });
      return { core: core, atyp: atyp };
    });
    // Жалоба раздела вне комплексов учитывается, только если она входит в картину хотя бы одной болезни профиля.
    members = members.filter(function (mm) { return !mm.orphan || pics.some(function (p) { return p.core[mm.it.id] || p.atyp[mm.it.id]; }); });
    var isComplaint = function (mm) { return !mm.it.family && !mm.support && SUPPORT_IDS.indexOf(mm.it.id) < 0 && mm.it.spec.sig !== 'context' || mm.it.spec.dx; };
    entries.forEach(function (x, i) {
      x.typItems = members.filter(function (mm) { return !mm.it.family && (pics[i].core[mm.it.id] || locusFor(mm, x.name)); });
      var keys = {};
      x.typItems.forEach(function (mm) { if (!mm.it.spec.numSusp && !mm.it.spec.dx && mm.it.spec.sig !== 'context' && SUPPORT_IDS.indexOf(mm.it.id) < 0) keys[nKey((KB.NOSO || {})[x.name], mm.it)] = 1; });
      x.nTyp = Object.keys(keys).length;
      x.typKeys = keys;
    });
    // Обязательный опорный признак (N.anchor): без него нозология основой комплекса не становится
    // (феохромоцитома — только при кризах или повышении АД; сердцебиение, потливость, головная боль сами по себе её не задают).
    var anchorOk = function (x) { var A = ((KB.NOSO || {})[x.name] || {}).anchor; return !A || x.typItems.some(function (mm) { return A.indexOf(mm.it.id) >= 0; }); };
    var anchored = entries.filter(function (x) { return x.typItems.length > 0 && anchorOk(x); })
      .sort(function (a, b) { return b.nTyp - a.nTyp || b.typItems.length - a.typItems.length; });
    var typicalAny = new Set(), claimed = new Set();
    anchored.forEach(function (x) { x.typItems.forEach(function (mm) { typicalAny.add(mm.it); }); });
    var role = new Map();
    anchored.forEach(function (x) {
      var i = entries.indexOf(x);
      x.atypItems = members.filter(function (mm) {
        if (mm.it.family || !pics[i].atyp[mm.it.id] || typicalAny.has(mm.it) || claimed.has(mm.it)) return false;
        claimed.add(mm.it); return true;
      });
      x.typItems.forEach(function (mm) { role.set(mm.it, 'typ'); });
      x.atypItems.forEach(function (mm) { if (!role.has(mm.it)) role.set(mm.it, 'atyp'); });
    });
    var bgItems = members.filter(function (mm) { return mm.support || SUPPORT_IDS.indexOf(mm.it.id) >= 0 || mm.it.spec.sig === 'context' && !mm.it.family; });
    var best = null;
    entries.forEach(function (x, i) {
      // Неопорная нозология оценивается по своим атипичным жалобам (обычно — неперспективна).
      var own = anchored.indexOf(x) >= 0 ? x.typItems.concat(x.atypItems)
        : members.filter(function (mm) { return !mm.it.family && pics[i].atyp[mm.it.id] && !typicalAny.has(mm.it); });
      own = own.concat(bgItems.filter(function (mm) { return own.indexOf(mm) < 0; }));
      var one = { members: own, rbCheck: [x] };
      tierOf(KB, one);
      x.dirTier = one.tier; x.dirScore = one.tierScore + x.nTyp; x.dirWhy = one.tierWhy;
      x.anchored = anchored.indexOf(x) >= 0;
      // Решение эксперта 10.10.2026: обследования второго уровня — только при прямо названном пациентом диагнозе.
      var NN = (KB.NOSO || {})[x.name] || {};
      x.named = members.some(function (mm) { return (NN.verified || []).indexOf(mm.it.id) >= 0 && isNamedFor(NN, mm.it, x.name); });
      if (!best || one.tier < best.tier || one.tier === best.tier && x.dirScore > best.score) best = { tier: one.tier, score: x.dirScore, why: one.tierWhy };
    });
    var pm = { members: members, rbCheck: entries, role: role, admissions:admissionTrace };
    if (best) { pm.tier = best.tier; pm.tierScore = best.score; pm.tierWhy = best.why; }
    return pm;
  }

  // Disease forms are assertions too: substrings inside another medical word
  // and explicit negations must not select an incompatible examination branch.
  function assertedForm(form,text) {
    var re=new RegExp(form.term.source,form.term.flags.replace(/[gy]/g,'')+'g'),m;
    while((m=re.exec(text))){
      var start=m.index,end=start+m[0].length;
      while(start<end&&!/[а-яёa-z0-9]/i.test(text[start]))start++;
      if(form.wordBoundary&&start>0&&/[а-яёa-z0-9]/i.test(text[start-1]))continue;
      var before=text.slice(0,start),after=text.slice(end),negativeAfter=new RegExp(NEG_AFTER.source.replace('(нет|','(нет(?![а-яё])|'),'i');
      if(NEG_BEFORE.test(before)||negativeAfter.test(after)||negatedQuotedPhrase(before,after)||explicitDenial(before))continue;
      return true;
    }
    return false;
  }

  // Compare first-line plans locally before adopting a new indication.
  // Disjoint current anchors identify candidates for review, not confirmed diseases.
  function compareStudyPlans(direction, profileTests, allowed, namedTests) {
    var profiles = direction.rbProfile;
    var strongerItems = new Set();
    profiles.filter(function (profile) { return profile.dirTier === direction.tier; })
      .forEach(function (profile) {
        profile.typItems.forEach(function (member) { strongerItems.add(member.it); });
      });
    var existing = direction.tests.concat(namedTests);
    var problems = [];
    profiles.forEach(function (profile) {
      if (!profile.points.length || profile.named || profile.dirTier !== 2 || direction.tier !== 1) return;
      var anchors = profile.typItems.filter(function (member) {
        return !member.support && member.it.s2 && member.it.s2.keep && isCurItem(member.it);
      });
      if (!anchors.length || profile.typItems.some(function (member) { return strongerItems.has(member.it); })) return;
      var tests = profileTests(profile).filter(allowed);
      problems.push({
        profile: profile.name,
        direction: direction.id,
        schedulePoints: profile.points.map(function (point) {
          return { article: point.art, paragraph: point.l, categoryI: point.c[0] };
        }),
        tier: profile.dirTier,
        reason: profile.dirWhy,
        evidence: anchors.map(function (member) {
          return { conceptId: member.it.id, recordId: member.it.recordId || null };
        }),
        studies: tests
      });

    });
    var groups = new Map();
    problems.forEach(function (problem) {
      var key = JSON.stringify(problem.evidence.map(function (item) {
        return [item.recordId, item.conceptId];
      }).sort());
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(problem);
    });
    var comparisons = [];
    groups.forEach(function (alternatives) {
      // Compare exact indications before merging display labels and qualifiers.
      var shared = alternatives[0].studies.filter(function (study) {
        return alternatives.every(function (alternative) { return alternative.studies.indexOf(study) >= 0; });
      });
      comparisons.push({ evidence: alternatives[0].evidence, alternatives: alternatives, shared: shared });
    });
    return { groups: comparisons, original: nosoTests(existing) };
  }

  function stageDirections(KB, clist, blocks, text, opts) {
    // Направления.
    var dirs = [];
    clist.filter(function (m) { return m.rb; }).forEach(function (m) {
      var d = dirs.filter(function (x) { return x.id === m.def.dir; })[0];
      if (!d) { d = { id: m.def.dir, title: KB.DIRECTIONS[m.def.dir], complexes: [] }; dirs.push(d); }
      d.complexes.push(m);
    });
    dirs.forEach(function (d) {
      d.complexes.sort(function (a, b) { return b.tierScore - a.tierScore; });
      // Решение эксперта 10.10.2026: направление оценивается по всему перечню болезней профиля — жалобы направления
      // сравниваются с картиной каждой нозологии, итог — по наибольшему совпадению.
      var pm = directionProfile(KB, d, blocks, text);
      d.profileAdmissions=pm.admissions;
      if (pm.rbCheck.length) {
        d.tier = pm.tier; d.score = pm.tierScore; d.tierWhy = pm.tierWhy;
        d.profile = pm.rbCheck.map(function (x) {
          var N = KB.NOSO[x.name] || {};
          return { name: x.name, tier: x.dirTier, score: x.dirScore, why: x.dirWhy, typical: (x.match && x.match.matched) || [], typIds: [].concat(N.typical || [], N.specific || [], N.verified || []) };
        }).sort(function (a, b) { return a.tier - b.tier || b.score - a.score; });
        d.members = pm.members;
        d.role = pm.role;
        // Перечень болезней профиля для окна направления: от наиболее совпадающей к наименее.
        d.rbProfile = pm.rbCheck.filter(function (x) { return x.anchored; }).sort(function (a, b) { return a.dirTier - b.dirTier || b.dirScore - a.dirScore; });
      } else {
        d.rbProfile=[];d.profile=[];d.members=pm.members;
        d.routingOnly=true;
        d.tier = Math.min.apply(null, d.complexes.map(function (m) { return m.tier; }));
        d.score = d.complexes[0].tierScore;
        d.tierWhy = d.complexes[0].tierWhy;
      }
    });
    // Обследования направления (решения эксперта 10–11.10.2026): первый уровень всех нозологий «Исключить»; второй — только
    // по нозологии с прямо названным диагнозом, перспективной в перспективном направлении. Без повторов и смысловых дублей.
    if (!(opts && opts.tierOnly)) dirs.forEach(function (d) {
      if (!d.rbProfile) return;
      // Решение эксперта 11.10.2026 (D9): обследования — только по нозологиям «Исключить», определившим степень направления
      // (в перспективном — перспективные; в сомнительном — сомнительные).
      // Решение эксперта 11.10.2026 (D6): по прямо названному диагнозу последствия оцениваются обследованиями —
      // его первый уровень выдаётся всегда, даже если сама нозология не определила степень направления.
      // Решение эксперта 12.10.2026: прямо названный диагноз (словами или кодом МКБ-10) с категорией «В» или «Д» по графе I
      // не исключается — он показывается отдельным блоком над остальными: как записан, пункты Расписания, класс последствий,
      // обследования первой и второй линии. Неперспективный названный (ЖКБ, хронический ларингит, класс «Н») не выделяется.
      // Второй уровень — по прежнему правилу: нозология перспективна в перспективном направлении.
      // Решение эксперта 11.10.2026 (KB.LISTS.nativeFirst): метод выбора — нативная МРТ головного мозга, контрастирование
      // и ангиография — при её результативности; сразу с контрастом или ангиографией — только по прямо названному диагнозу.
      var NF = (KB.LISTS || {}).nativeFirst, nf = NF && NF.dirs.indexOf(d.id) >= 0;
      var nosoOf = function (x) { return (KB.NOSO || {})[x.name] || {}; };
      var native = function (list, named) { return !nf || named ? list : list.map(function (t) { return NF.re.test(t) ? NF.to : t; }); };
      d.studyRules = [];
      function contribution(studies, line, reason, profile, items) {
        if (studies.length) d.studyRules.push({
          studies: studies.slice(), line: line, reason: reason, profile: profile && profile.name,
          points: profile ? profile.points.map(function(p){return p.art + p.l;}) : [],
          records: uniqArr(items.map(function(it){return it.recordId;}).filter(Boolean)),
          admission: profile ? profile.admission : null
        });
        return studies;
      }
      var namedX = d.rbProfile.filter(function (x) { return x.admission&&x.admission.allowed&&x.named && x.dirTier < 3; });
      d.named = namedX.map(function (x) {
        var N = nosoOf(x), its = (d.members || []).filter(function (mm) { return !mm.it.family && (N.verified || []).indexOf(mm.it.id) >= 0 && isNamedFor(N, mm.it, x.name); }).map(function (mm) { return mm.it; });
        var src = uniqArr([].concat.apply([], its.map(function (it) { return it.texts || [it.text]; })));
        var codes = [];
        src.forEach(function (t) { var e = icdX(t), re = /([A-ZА-Я]\d{2}(?:[.,]\d{1,2})?) \(([^)]+)\)/g, m; while ((m = re.exec(e))) if (codes.indexOf(m[1] + ' — ' + m[2]) < 0) codes.push(m[1] + ' — ' + m[2]); });
        // Болезнь внутри записи (N.forms, решение эксперта 12.10.2026): по словам пациента или расшифровке кода МКБ-10 —
        // её обследования; болезнь не определилась — общие обследования записи.
        var txt = src.map(icdX).join(' · '), forms = (N.forms || []).filter(function (f) { return f.named!==false && (KB.strictFormAssertions?assertedForm(f,txt):f.term.test(txt)); });
        var t1 = forms.length ? [].concat.apply([], forms.map(function (f) { return f.tests || []; })) : N.tests || [];
        var t2 = forms.length ? [].concat.apply([], forms.map(function (f) { return f.tests2 || []; })) : N.tests2 || [];
        contribution(t1, 1, 'Названный диагноз', x, its);
        if (x.dirTier === 1 && d.tier === 1) contribution(t2, 2, 'Названный диагноз', x, its);
        return { name: x.name, forms: forms.map(function (f) { return f.name; }), tier: x.dirTier, why: x.dirWhy, points: x.points, texts: src, codes: codes,
          tests1: nosoTests(t1), tests2: x.dirTier === 1 && d.tier === 1 ? nosoTests(t2) : [] };
      });
      // Одна и та же запись пациента подходит к нескольким нозологиям («порок сердца» — пороки сердца и структурная патология):
      // один блок с общими пунктами Расписания и обследованиями.
      d.named = d.named.reduce(function (acc, n) {
        var capped=function(record){return (record.names||[record.name]).some(function(name){return !!((KB.NOSO||{})[name]||{}).capTier;});};
        var same = acc.filter(function (a) { return a.texts.join('|') === n.texts.join('|')&&(!KB.preserveNamedCaps||a.tier===n.tier||!capped(a)&&!capped(n)); })[0];
        if (!same) { n.names = [n.name]; acc.push(n); return acc; }
        same.names.push(n.name); same.tier = Math.min(same.tier, n.tier);
        n.points.forEach(function (p) { if (!same.points.some(function (q) { return q.art === p.art && q.l === p.l; })) same.points.push(p); });
        // Если болезнь определилась в одной из записей, берутся только её обследования, а не общие другой записи.
        if (n.forms.length && !same.forms.length) { same.tests1 = n.tests1; same.tests2 = n.tests2; }
        else if (n.forms.length || !same.forms.length) { same.tests1 = nosoTests(same.tests1.concat(n.tests1)); same.tests2 = nosoTests(same.tests2.concat(n.tests2)); }
        same.forms = uniqArr(same.forms.concat(n.forms));
        return acc;
      }, []);
      // Вторая линия не повторяет первую.
      var tkey = function (t) { return t.toLowerCase().replace(/ё/g, 'е').replace(/\s*\([^)]*\)/g, '').trim(); };
      d.named.forEach(function (n) { var k1 = n.tests1.map(tkey); n.tests2 = n.tests2.filter(function (t) { return k1.indexOf(tkey(t)) < 0; }); });
      // Каждый активный профиль специалиста сохраняет собственную первую линию;
      // общий рейтинг направления не должен вытеснять план другого допущенного профиля.
      var applicableProfileTests=function(x,tests){var N=nosoOf(x),basis=(x.typItems||[]).concat(x.atypItems||[]).map(function(m){return m.it;}),rules=N.testIf||{};return native(tests||[],false).filter(function(test){var ids=rules[test];return !ids||ids.some(function(id){return basis.some(function(it){return it.id===id;});});});};
      d.tests = nosoTests([].concat.apply([], d.rbProfile.filter(function (x) { return x.admission&&x.admission.allowed&&namedX.indexOf(x)<0&&x.dirTier<3; }).map(function (x) { return contribution(applicableProfileTests(x,nosoOf(x).tests), 1, x.admission.independentStudies?'Самостоятельный план обследования клинической проблемы':'Первая линия активного профиля направления', x,
        x.typItems.concat(x.atypItems || []).map(function(m){return m.it;})); })));
      // Some clinical complexes define a baseline first-line panel that is not owned by one diagnosis profile.
      // Include only that explicitly marked panel, and only when its formed complex has current admitted evidence.
      var complexMinimum=[];
      (d.complexes||[]).forEach(function(source){
        if(source.def.dir!==d.id||source.tier>2)return;
        var basis=(source.members||[]).filter(function(p){return !p.family&&p.it.s2&&p.it.s2.keep&&isCurItem(p.it);}).map(function(p){return p.it;});
        if(!basis.length)return;
        var tests=(source.def.tests||[]).concat(source.def.testsAlways||[]).filter(function(test){
          var needs=(source.def.testIf||{})[test],hypothesis=(source.def.testFor||{})[test];
          if(needs&&!needs.some(function(id){return basis.some(function(it){return it.id===id;});}))return false;
          if(hypothesis&&source.hyp.indexOf(hypothesis)<0)return false;
          return true;
        });
        if(tests.length)complexMinimum=complexMinimum.concat(contribution(native(tests,false),1,'Первая линия активного комплекса «'+source.def.title+'»',null,basis));
      });
      if(complexMinimum.length){d.tests=nosoTests(d.tests.concat(complexMinimum));d.testLines=true;}
      // Решение эксперта 11.10.2026: обследование по самой жалобе (KB.LISTS.complaintTests) выдаётся всегда, какой бы ни была
      // степень её нозологии: «повышение АД до 140/90 мм рт. ст. и более» — СМАД.
      var CT = (KB.LISTS || {}).complaintTests || {}, extra = [];
      (d.members || []).forEach(function (mm) { var it = mm.it; if (CT[it.id] && it.spec && it.spec.home===d.id && !it.family && !(it.agreed&&it.agreed.id==='single-elevated-bp-needs-confirmation') && it.s1 && it.s1.keep && it.s2 && it.s2.keep) extra = extra.concat(contribution(CT[it.id], 1, it.spec.label, null, [it])); });
      // A symptom-bound minimum belongs to its specialty and is not discarded by
      // a different problem having the best grade in that same specialty.
      var scopedCT=((KB.LISTS||{}).complaintTestsByDirection||{})[d.id]||{};
      (d.members||[]).forEach(function(mm){var it=mm.it;if(scopedCT[it.id]&&!it.family&&isCurItem(it)&&it.s2&&it.s2.keep&&!(it.agreed&&it.agreed.noComplaintTests)){extra=extra.concat(contribution(scopedCT[it.id], 1, it.spec.label, null, [it]));d.testLines=true;}});
      if (extra.length) d.tests = nosoTests(d.tests.concat(extra));
      // Обследование только при своём основании в анкете (KB.LISTS.testNeeds): видео-ЭЭГ-мониторинг — при жалобе
      // «терял сознание с судорогами», прямо названной эпилепсии / эписиндроме или снохождении (решение эксперта 11.10.2026).
      d.testBan = testBans(KB, blocks);
      var allowed = function (t) { return !d.testBan.some(function (r) { return r.test(t); }); };
      d.tests = d.tests.filter(allowed);
      d.named.forEach(function (n) { n.tests1 = n.tests1.filter(allowed); n.tests2 = n.tests2.filter(allowed); });
      // Обследование, нужное и для названного диагноза, и для исключения, показывается только в блоке названного (решение эксперта 12.10.2026).
      var nt = [].concat.apply([], d.named.map(function (n) { return n.tests1.concat(n.tests2); }));
      if (nt.length) { var base = nosoTests(nt).length; d.tests = d.tests.filter(function (t) { return nosoTests(nt.concat([t])).length > base; }); }
      if (opts && opts.compareStudyDirection === d.id) {
        d.studyComparison = compareStudyPlans(d, function (profile) {
          return applicableProfileTests(profile,nosoOf(profile).tests);
        }, allowed, nt);
      }
    });
    dirs.sort(function (a, b) { return a.tier - b.tier || b.score - a.score; });

    return dirs;
  }

  // Обследования, для которых в анкете нет основания: признак из списка (ids), при необходимости с формулировкой (re),
  // либо прямо названный пациентом диагноз (named — признак названного диагноза, проверка isNamedFor).
  function testBans(KB, blocks) {
    var rules = (KB.LISTS || {}).testNeeds || [], all = [];
    blocks.forEach(function (b) { b.items.forEach(function (it) { if (!it.family) all.push(it); }); });
    return rules.filter(function (r) {
      return !all.some(function (it) {
        var idEvidence=(r.ids||[]).some(function(x){
          if(x.id!==it.id)return false;
          if(x.unitScoped){
            var units=(it.units||[]).map(function(unit){return (unit.t||[]).join(' ');});
            if(!units.length)units=[it.text||''];
            return units.some(function(text){
              var historical=!!(x.historicalOnly&&x.historicalOnly.test(text));
              var explicitlyCurrent=/(?:сейчас|в\s+настоящее\s+время|до\s+сих\s+пор|продолжа[а-яё]*|по\s+сей\s+день|последн[а-яё]*\s+раз[^.;·]{0,30}(?:сегодня|вчера|дн[яей]|недел|месяц|в\s+этом\s+году))/i.test(text);
              return (!x.re||x.re.test(text))&&(!historical||explicitlyCurrent);
            });
          }
          return !x.re||x.re.test(it.text||'');
        });
        return idEvidence||(r.named||[]).indexOf(it.id)>=0&&isNamedFor({},it);
      });
    }).map(function (r) { return r.test; });
  }

  // 6. Неперспективное: отсеянные жалобы и комплексы по направлениям.
  function stageRemoved(KB, blocks, clist, dirs) {
    // Неперспективное: жалобы, отсеянные фильтрами, по направлениям (системам), а не по блокам анкеты:
    // «частые ангины» из блока «Ортопедия» показываются в оториноларингологическом.
    var removed = [], remBy = {}, HOME_DIR = { urin: 'urol', maxfac: 'dent' };
    function remTo(dir, item) {
      var title = (KB.DIRECTIONS || {})[dir] || dir;
      if (!remBy[title]) { remBy[title] = { title: title, items: [] }; removed.push(remBy[title]); }
      if (!remBy[title].items.some(function (x) { return x.label === item.label && x.stage === item.stage; })) remBy[title].items.push(item);
    }
    blocks.forEach(function (b) {
      b.items.filter(function (it) { return !it.dupOf && it.spec.sig !== 'noise' && !(it.agreed && (it.agreed.reviewOnly || it.agreed.absorbedBy)); }).forEach(function (it) {
        var dir = HOME_DIR[it.spec.home] || it.spec.home, r = null;
        if (!it.s1.keep) r = { label: it.spec.label, stage: 'этап 1 · актуальность', why: it.s1.why };
        else if (!it.s2 || !it.s2.keep) r = { label: it.spec.label, stage: 'этап 2 · значимость', why: it.s2 ? it.s2.why : '' };
        else if (it.s4 && !it.s4.keep && !it.s4.orphan) r = { label: it.spec.label, stage: 'этап 4 · синтез', why: it.s4.why };
        // Формулировка пациента дословно (решение эксперта 11.10.2026): в итоге показывается она, а не название признака.
        if (r) { r.text = (it.texts || [it.text]).filter(Boolean).join(', '); remTo(dir, r); }
      });
      clist.filter(function (m) { return !m.rb && m.members.some(function (x) { return x.it.block === b.id; }); }).forEach(function (m) {
        remTo(m.def.dir, { label: m.def.title, text: m.members.filter(function (x) { return !x.it.family; }).map(function (x) { return (x.it.texts || [x.it.text]).join(', '); }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }).join('; ') || m.def.title, stage: 'этап 5 · Расписание болезней', why: 'нет нозологий с категорией «В» или «Д» по графе I' });
      });
    });
    // Решение эксперта 11.10.2026: ничего не исчезает молча. Жалоба прошла фильтры, вошла в комплекс, но не учтена
    // ни в одном направлении (её нозологии не прошли сверку с Расписанием или не сложились) — показывается здесь с причиной.
    var usedIds = {}, nonRb = {};
    (dirs || []).forEach(function (d) { (d.members || []).forEach(function (m) { if (!d.role || d.role.get(m.it)) usedIds[m.it.id] = 1; }); });
    clist.forEach(function (m) { if (!m.rb) m.members.forEach(function (x) { nonRb[x.it.id] = 1; }); });
    blocks.forEach(function (b) {
      b.items.forEach(function (it) {
        if (it.dupOf || it.family || !it.s1.keep || !it.s2 || !it.s2.keep || (it.s4 && (!it.s4.keep || it.s4.orphan))) return;
        if (usedIds[it.id] || nonRb[it.id] || ['noise', 'context', 'benign'].indexOf(it.spec.sig) >= 0) return;
        var cx = clist.filter(function (m) { return m.members.some(function (x) { return x.it.id === it.id; }); });
        var dropped = [].concat.apply([], cx.map(function (m) { return (m.hypDropped || []).map(function (h) { return nosoName0(h.name); }); }));
        remTo(HOME_DIR[it.spec.home] || it.spec.home, { label: it.spec.label, text: (it.texts || [it.text]).filter(Boolean).join(', '), stage: 'этап 5 · Расписание болезней',
          why: dropped.length ? 'нозологии не проходят по графе I (' + uniqArr(dropped).join(', ') + ')' : 'не сложилась ни одна нозология направления' });
      });
    });

    return removed;
  }
  function nosoName0(n) { return String(n).replace(/\s*\([^)]*\)/g, '').trim(); }

  function initializeContext(text, KB) {
    ACTIVE_KB = KB; KB_LISTS = KB.LISTS || null; ICD_EXPAND = KB.icdExpand || null; QUESTIONNAIRE_SCHEMA = KB.questionnaireSchema || [];
    // Правила по всему тексту анкеты (операции, травмы, объяснения) видят коды МКБ-10 с расшифровкой.
    var textX = icdX(text); CUR_TEXT = textX;
    if (KB.LISTS) { ONCE_SIGNIFICANT = KB.LISTS.onceSignificant || ONCE_SIGNIFICANT; SUPPORT_IDS = KB.LISTS.supportIds || SUPPORT_IDS; SAME_SYM = KB.LISTS.sameSym || SAME_SYM; }
  }
  function prepare(text, KB, notes) {
    initializeContext(text, KB);
    return prepareRecognition(KB, text, notes);
  }
  function run(text, KB, notes, opts) {
    // Клинические списки — в данных (дефект D15): что значимо однократно, что считается нарушением функции, фоновые жалобы, синонимы.
    initializeContext(text, KB);
    var textX = icdX(text);
    var r1 = stageRecognize(KB, text, notes, opts && opts.prepared), parsed = r1.parsed, blocks = r1.blocks, general = r1.general;
    ALL_ITEMS = [].concat.apply([], blocks.map(function (b) { return b.items.filter(function(it){return !(it.agreed&&it.agreed.exclusive);}); }));
    var r2 = stageComplexes(KB, blocks);
    var clist = stageSchedule(KB, textX, blocks, r2.byId, r2.formed);
    var r4 = stageQuestions(KB, text, notes, opts, blocks, clist), itemDirs = r4.itemDirs, questions = r4.questions, unknownTotal = r4.unknownTotal;
    var dirs = stageDirections(KB, clist, blocks, textX, opts);
    if(KB.agreedDirections)dirs=KB.agreedDirections(dirs,blocks,clist);
    if(KB.agreedQuestions)questions=questions.concat(KB.agreedQuestions(blocks));
    var questionResolution=Answers.questions(questions,blocks);
    questions=questionResolution.questions;
    // Different profiles can request the same missing fact (for example corrected
    // visual acuity). Show one question and retain all source references.
    var questionByText={};
    questions=questions.filter(function(q){var key=String(q.text||'').toLowerCase().replace(/\s+/g,' ').trim();if(!questionByText[key]){questionByText[key]=q;q.refs=q.refs||[];q.types=q.types||[q.type].filter(Boolean);if(q.ref)q.refs.push(q.ref);return true;}var kept=questionByText[key];if(q.type&&kept.types.indexOf(q.type)<0)kept.types.push(q.type);if(q.ref&&!(kept.refs||[]).some(function(ref){return ref.block===q.ref.block&&ref.item===q.ref.item;})){kept.refs=kept.refs||[];kept.refs.push(q.ref);}return false;});
    // Проверка «изменит ли ответ итог» сравнивает только направления и их степени — остальное не считается.
    if (opts && opts.tierOnly) return { directions: dirs };
    var removed = stageRemoved(KB, blocks, clist, dirs);
    var total = blocks.reduce(function (n, b) { return n + b.items.length; }, 0);
    var funnel = {
      input: total + unknownTotal,
      recognized: total,
      s1: blocks.reduce(function (n, b) { return n + b.after1.length; }, 0),
      s2: blocks.reduce(function (n, b) { return n + b.after2.length; }, 0),
      complexes: clist.length,
      route: clist.filter(function (m) { return m.rb; }).length,
      directions: dirs.length
    };

    var shared = {};
    Object.keys(itemDirs).forEach(function (k) { if (itemDirs[k].dirs.length > 1) shared[itemDirs[k].it.spec.label] = itemDirs[k].dirs.map(function (d) { return KB.DIRECTIONS[d]; }); });
    // Медицинский словарь: в нераспознанных фразах отмечаются термины и вероятный раздел (подсказка врачу, направлений не создаёт).
    blocks.forEach(function (b) { b.unknownMed = KB.MED ? b.unknown.map(function (u) { return KB.MED.find(u); }) : []; });
    return { questionResolution:questionResolution.decisions, removed: removed, shared: shared, blocks: blocks.filter(function (b) { return !b.free || b.unknown.length || (b.negated && b.negated.length); }), general: general, complexes: clist, directions: dirs, questions: questions, funnel: funnel, unknownTotal: unknownTotal, sawSection: parsed.sawSection };
  }

  // Перечень обследований направления без повторов. Обследования из разных комплексов записаны по-разному
  // («ЭЭГ (в т.ч. с депривацией сна)» и «ЭЭГ — при наличии приступов», «ЭГДС» и «ФГДС по показаниям»):
  // перечни через запятую разбиваются, у каждого обследования выделяется основа (без уточнений, с учётом синонимов),
  // одинаковые основы сливаются в одну строку, уточнения сохраняются в скобках.
  var TEST_SYN = [[/(?<![а-яё])фгдс(?![а-яё])/i, 'ЭГДС'], [/(?<![а-яё])экг\s+в\s+12\s+отведениях/i, 'ЭКГ (в 12 отведениях)'], [/биохимическ[а-яё]*\s+анализ\s+крови/i, 'биохимия крови'], [/холтеровск[а-яё]*\s+мониторировани[а-яё]*(\s+экг)?/i, 'суточное мониторирование ЭКГ (Холтер)']];
  function splitTop(t, sep) {
    var out = [], d = 0, cur = '', colon = false;
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c === '(') d++; else if (c === ')') d--;
      if (c === ':' && !d) colon = true;
      if (!d && !colon && t.substr(i, sep.length) === sep) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
      cur += c;
    }
    out.push(cur);
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  }
  var TEST_START = /^(холтер|суточн|эхокг|экг|ээг|смад|узи|удс|уздс|мрт|кт|рентген|осмотр|посев|эгдс|колоноскоп|спирометр|аудиометр|тимпаномет)/i;
  function testParts(t) {
    var parts = [];
    // Оборот после запятой уточняет условия исследования, а не задаёт новый тест.
    var compound = /^(?:измерение глюкозы крови во время эпизода|рентгенография [^,]+,\s*угол кифоза)/i.test(t);
    (compound ? [t] : splitTop(t, ', ')).forEach(function (p) {
      // «ЭКГ и холтеровское мониторирование …» — два обследования; «осмотр оториноларинголога и невролога» — одно.
      var sub = splitTop(p, ' и ');
      // «осмотр оториноларинголога и невролога» — два осмотра.
      var exam = p.match(/^осмотр\s+(.+)$/i);
      if (exam && / и /.test(exam[1]) && !/[(:]/.test(exam[1])) { exam[1].split(/\s+и\s+/).forEach(function (x) { parts.push('осмотр ' + x.trim()); }); return; }
      if (sub.length > 1 && sub.slice(1).every(function (x) { return TEST_START.test(x); })) parts = parts.concat(sub); else parts.push(p);
    });
    return parts.map(function (p) {
      TEST_SYN.forEach(function (r) { p = p.replace(r[0], r[1]); });
      return /^глюкоза(?:\s+(?:плазмы|крови))?\s+натощак$/i.test(p.trim()) ? 'глюкоза плазмы натощак' : p;
    });
  }
  function imagingTest(t) { return /^(?:МРТ|КТ|УЗИ|рентгенография)(?:$|\s)/i.test(String(t)); }
  function testBase(p) {
    p=p.replace(/^(МРТ|КТ|рентгенография)\s+(пораж[её]нн(?:ого|ых)\s+отдел(?:а|ов))\s+позвоночника/i,'$1 позвоночника ($2)');
    var q = [], base = p;
    base = base.replace(/\s*\(([^)]*)\)/g, function (m, x) { q.push(x.trim()); return ''; });
    base = base.replace(/\s*[—–]\s*(.+)$/, function (m, x) { q.push(x.trim()); return ''; });
    base = base.replace(/:\s*(.+)$/, function (m, x) { q.push(x.trim()); return ''; });
    var ind = /по\s+показаниям/i.test(base), cond = ind || q.some(function (x) { return /^при\s/i.test(x); });
    base = base.replace(/\s+((с|для|при|по)\s+.+)$/i, function (m, x) { if (/^при\s/i.test(x)) cond = true; if (!/^по\s+показаниям$/i.test(x)) q.push(x.trim()); return ''; });
    base = base.replace(/\s+по\s+показаниям$/i, '');
    return { key: base.trim().toLowerCase().replace(/ё/g, 'е'), base: base.trim(), q: q, cond: cond, ind: ind };
  }
  // Перед слиянием формулировки раскладываются по таблице синонимов (KB.TEST_CANON): «мониторирование ЭКГ и АД» → Холтер + СМАД.
  function dedupeTests(list, canon) {
    if (canon) list = [].concat.apply([], list.map(function (t) { return canon[t] || [t]; }));
    var order = [], map = {};
    (list || []).forEach(function (t) {
      testParts(String(t)).forEach(function (p) {
        var b = imagingTest(p) ? {key:'imaging:'+p.toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim(),base:p,q:[],cond:false,ind:false} : testBase(p);
        if (!b.key) return;
        var e = map[b.key];
        if (!e) { e = map[b.key] = { base: b.base, q: [], uncond: false }; order.push(b.key); }
        // Хотя бы в одном комплексе обследование обязательное — условия «при …» снимаются.
        if (!b.cond) e.uncond = true;
        if (b.ind) e.ind = true;
        // Уточнения сливаются без повторов: перечни показателей («АЛТ, АСТ, билирубин») — поштучно.
        b.q.forEach(function (x) {
          var have = [].concat.apply([], e.q.map(function (y) { return y.toLowerCase().replace(/ё/g,'е').split(/\s*[,;]\s*/); }));
          var rest = x.split(/\s*[,;]\s*/).filter(function (a) { return a && have.indexOf(a.toLowerCase().replace(/ё/g,'е')) < 0; });
          if (rest.length) e.q.push(rest.join(', '));
        });
      });
    });
    // «осмотр невролога / нейрохирурга» не нужен, если уже есть «осмотр невролога» (или «осмотр нейрохирурга»).
    order = order.filter(function (k) {
      var m = k.match(/^осмотр\s+(.+)$/);
      if (!m || m[1].indexOf(' / ') < 0) return true;
      return !m[1].split(' / ').some(function (x) { return map['осмотр ' + x.trim()]; });
    });
    return order.map(function (k) {
      var e = map[k], q = e.uncond ? e.q.filter(function (x) { return !/^при\s/i.test(x); }) : e.q;
      return e.base + (!e.uncond && e.ind ? ' по показаниям' : '') + (q.length ? ' (' + q.join('; ') + ')' : '');
    });
  }

  // Обследования нозологий без повторов (перенесено из app.js, дефект D13): одинаковые — один раз; входящее целиком в более полное («ТТГ, свободный Т4» ⊂
  // «ТТГ, свободный Т4, свободный Т3») не повторяется — остаётся более полное на месте первого упоминания.
  function nosoTests(list) {
    var norm = function (t) { return String(t).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); };
    // Сравнение по словам: все слова одного обследования входят в другое — это то же обследование, остаётся более полное.
    var parts = function (t) { return norm(t).replace(/[(),:;«»]|-/g, ' ').split(/\s+/).filter(Boolean); };
    var out = [];
    list.forEach(function (t) {
      var p = parts(t);
      if (out.some(function (o) { var q = parts(o); return imagingTest(t)||imagingTest(o) ? norm(t)===norm(o) : p.every(function (x) { return q.indexOf(x) >= 0; }); })) return;
      var i = -1;
      out.forEach(function (o, j) { var q = parts(o); if (i < 0 && !imagingTest(t) && !imagingTest(o) && q.every(function (x) { return p.indexOf(x) >= 0; })) i = j; });
      if (i >= 0) { out[i] = t; out = out.filter(function (o, j) { if (j === i) return true; var q = parts(o); return !q.every(function (x) { return p.indexOf(x) >= 0; }); }); }
      else out.push(t);
    });
    // Одно обследование с разными уточнениями в скобках — одной строкой: «МРТ головного мозга (эпилептический протокол; с ангиорежимом)».
    var merged = [], at = {};
    out.forEach(function (t) {
      var m = String(t).match(/^(.*?)\s*\((.*)\)\s*$/), base = imagingTest(t)?norm(t):norm(m ? m[1] : t), q = m ? m[2] : '';
      if (at[base] === undefined) { at[base] = merged.length; merged.push({ base: m ? m[1] : t, q: q ? [q] : [] }); }
      else if (q && merged[at[base]].q.indexOf(q) < 0) merged[at[base]].q.push(q);
    });
    merged = merged.map(function (x) { return x.base + (x.q.length ? ' (' + x.q.join('; ') + ')' : ''); });
    // Перечни с одинаковым первым пунктом — одной строкой: «ТТГ, свободный Т4» + «ТТГ, антитела к ТПО» → «ТТГ, свободный Т4, антитела к ТПО».
    var res = [], head = {};
    merged.forEach(function (t) {
      var items = imagingTest(t)||/\(/.test(t) ? [t] : t.split(/,\s*/), h = norm(items[0]);
      if (items.length > 1 && head[h] !== undefined) {
        var cur = res[head[h]].split(/,\s*/);
        items.slice(1).forEach(function (it) { if (cur.map(norm).indexOf(norm(it)) < 0) cur.push(it); });
        res[head[h]] = cur.join(', ');
      } else { if (items.length > 1) head[h] = res.length; res.push(t); }
    });
    return res;
  }
  function evidenceState(it){var probe=Object.assign({},it);delete probe.agreed;probe.s1=stage1(probe);var s2=probe.s1.keep?stage2(probe):{keep:false};var facts=probe.contextFacts||readContext(probe);return {s1:probe.s1,s2:s2,current:!!facts.current&&!facts.resolved};}
  var Engine = { profileAdmission:profileAdmission, prepare:prepare, readContext:readContext, evidenceState:evidenceState, run: run, parse: parse, segment: segment, fixTypos: fixTypos, dedupeTests: dedupeTests, nosoTests: nosoTests };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine; else root.RulesEngine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
