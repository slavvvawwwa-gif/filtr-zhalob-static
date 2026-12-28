/* V3: diagnostic evidence, not urgency. Original concepts and source quotes stay intact. */
(function(root){
  var Bindings=typeof module!=='undefined'&&module.exports?require('./episode-bindings'):root.EpisodeBindings;
  // These descriptions can support a picture, but cannot establish its diagnostic core alone.
  var SUPPORT='salt thirst chest_pain back_inflam dysp_insp dysp_exp dyspnea cardialgia palp palp_attack palp_irreg memory weak_muscle tics skin_irrit allergy lymph lump joint_stiff back_night back_ex_relief'.split(' ');
  var MEANINGS={
    polyuria:{name:'увеличенный объём мочи',fallback:'частые мочеиспускания, объём не установлен',re:/полиури|обильн[а-яё]*\s+моч|больш[а-яё]*\s+(объ[её]м|количеств)[^.;·]{0,25}моч|моч[^.;·]{0,30}(более|свыше|больше)\s*3\s*л/i},
    steator:{name:'признаки жирного стула',fallback:'плохое смывание, стеаторея не установлена',re:/стеатор|жирн[а-яё]*\s+(стул|кал)|маслянист[а-яё]*\s+(стул|кал)|жиров[а-яё]*\s+(капл|пл[её]нк)/i},
    dysphagia:{name:'нарушение прохождения пищи или жидкости',fallback:'ком/слизь или неуточнённое ощущение в горле',re:/дисфаг|трудн[а-яё]*\s+(глотать|проглотить)|затрудн[а-яё]*\s+глотан|пищ[а-яё]*[^.;·]{0,30}(застрева|не\s+проход)|не\s+могу\s+(про)?глот/i},
    orthopnea:{name:'одышка в положении лёжа',fallback:'отёки или общее упоминание без ортопноэ',re:/ортопно|одыш[^.;·]{0,35}(л[её]жа|горизонтальн)|л[её]жа[^.;·]{0,35}(задыха|не\s+хватает\s+воздуха)|сплю\s+сидя[^.;·]{0,30}(дыш|одыш)/i},
    joints:{name:'воспалительные изменения сустава',fallback:'боль в суставах без установленного воспаления',re:/синовит|припух[а-яё]*\s+сустав|сустав[а-яё]*[^.;·]{0,25}(припух|опух|горяч|покрасн)|от[её]к[^.;·]{0,15}сустав/i},
    n_absence:{name:'стереотипное прерывание активности с потерей контакта',fallback:'зависание/отвлечение без описания потери контакта',re:/(не\s+реагиру|не\s+отвеча|теря[а-яё]*\s+контакт|выключа[а-яё]*\s+сознани)/i},
    bone_limb:{name:'свищ или описанное нарушение опоры',fallback:'боль в кости или конечности',re:/свищ|не\s+могу\s+наступ|хромот/i},
    floaters:{name:'внезапный зрительный феномен',fallback:'мушки без описания нового выпадения зрения',re:/занавес|штор[а-яё]*\s+перед\s+глаз|внезапн[^.;·]{0,30}(вспыш|муш|зрени)/i}
  };
  function localTexts(it,direction){
    var notes=it.notes&&it.notes.length?it.notes:null;
    if(notes)return notes;
    if(it.units&&it.units.length)return it.units.map(function(u){return direction?Bindings.unitTexts(u,direction).join(' · '):(u.t||[]).join(' · ');}).filter(Boolean);
    return [it.text||''];
  }
  // A negative or hypothetical qualifier cannot promote a weak description. Keep each episode local.
  function positive(re,text){
    var parts=String(text).split(/[.;·\n]+/);
    return parts.some(function(part){var m=re.exec(part);if(!m)return false;var before=part.slice(Math.max(0,m.index-55),m.index);return !/(?:не|нет|без|отрицаю|отсутствует|не\s+было|не\s+выявлен[аоы]?|не\s+подтвержд[её]н[аоы]?)\s+(?:[а-яё]+\s+){0,3}$/i.test(before);});
  }
  function describe(it,direction){
    var rule=MEANINGS[it.id],texts=localTexts(it,direction),qualified=rule&&texts.some(function(t){if(it.id==='joints'&&/(?:нет|без)\s+(?:припух|от[её]к)|сустав[а-яё]*[^.;·]{0,12}не\s+(?:опух|отека|припух)/i.test(t))return false;return positive(rule.re,t);});
    return {concept:it.id,meaning:rule?(qualified?rule.name:rule.fallback):it.spec.label,anchor:rule?!!qualified:SUPPORT.indexOf(it.id)<0,reason:rule&&!qualified?'Исходное описание не устанавливает более сильный медицинский феномен':SUPPORT.indexOf(it.id)>=0?'Поддерживающая неспецифическая жалоба; нужна самостоятельная опора заболевания':'Сохранено действующее значение признака'};
  }
  function anchor(it,direction,name){
    if(it.family||it.strengthNegated)return false;
    if(it.id==='raynaud'&&name==='системные заболевания соединительной ткани, васкулиты')return false;
    if(it.id==='joints'&&name==='ревматоидный артрит')return describe(it,direction).anchor&&localTexts(it,direction).some(function(t){return /симметр|пястно|проксимальн[а-яё]*\s+межфалангов|мелк[а-яё]*\s+сустав[^.;·]{0,15}кист/i.test(t);});
    return describe(it,direction).anchor;
  }
  function flag(it){return !it.strengthNegated&&describe(it).anchor;}
  function functional(text){
    // Pain with a movement is not itself proof that the movement is mechanically
    // limited. The client's clarification must describe inability, reduced range,
    // or a task they cannot perform before it can act as a functional red flag.
    var painOnly=/ограничени[а-яё]*\s+движен|ограничени[а-яё]*\s+подвижн/i.test(text)&&/(?:больно|болит|болью|из-за\s+боли)[^.;\n]{0,110}(?:держать|сгиб|разгиб|движен|ходить|нагрузк)|(?:держать|сгиб|разгиб|движен|ходить|нагрузк)[^.;\n]{0,110}(?:больно|болит|болью|из-за\s+боли)/i.test(text)&&!/(?:не\s+(?:могу|может|получается|уда[её]тся|сгибается|разгибается)|невозможно\s+(?:согнуть|разогнуть|двигать)|объ[её]м\s+движени[яй]\s+(?:снижен|ограничен)|не\s+может\s+ходить)/i.test(text);
    if(painOnly)return false;
    return positive(/не\s+(?:до\s+конца\s+|полностью\s+)?(?:разгиба|сгиба|поднима|поворачива|двига|сжима|разжима|вращ|наступ)|(?:ограничени[а-яё]*|нарушени[а-яё]*)\s+(?:движени|подвижн|функци)|не\s+(?:могу|может|в\s+состоянии)\s+(?:самостоятельно\s+)?(?:ходить|стоять|сидеть|поднять|повернуть|разогнуть|согнуть|наступить|держать|читать|глотать|дышать)/i,text);
  }
  function annotate(blocks){blocks.forEach(function(b){b.items.forEach(function(it){it.clinicalEvidence=describe(it);});});}
  function screen(name,own,direction){
    // Preserve the existing simple glycaemic screen, without treating thirst/frequency as diagnosed diabetes.
    if(name!=='сахарный диабет')return null;
    var symptoms=own.filter(function(mm){return !mm.support&&['thirst','polyuria'].indexOf(mm.it.id)>=0;});
    var objective=own.some(function(mm){return ['hyperglyc','num_hba1c_dx','num_glu_dx'].indexOf(mm.it.id)>=0;});
    return symptoms.length&&!objective?{items:symptoms.map(function(mm){return mm.it;}),maxTier:2,reason:'Жажда/частые мочеиспускания: первичная проверка гликемии, без сильного основания диабета'}:null;
  }
  var api={describe:describe,anchor:anchor,flag:flag,functional:functional,annotate:annotate,screen:screen};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.EvidenceStrength=api;
})(typeof window!=='undefined'?window:globalThis);
