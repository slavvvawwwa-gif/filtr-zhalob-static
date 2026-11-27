/* Context corrections and explicit review priorities (answers 1–87). Corrections affect their own evidence;
 * ordinary observations use the general clinical scorer. Explicit priorities route evidence for physician review;
 * they never establish a diagnosis or a statutory fitness category. V1 does not load this module. */
(function(root){
'use strict';
var markerSpecs=typeof module!=='undefined'&&module.exports?require('./agreed-markers'):root.AgreedMarkers;
var questionTemplate=typeof module!=='undefined'&&module.exports?require('./data/questionnaire'):root.QuestionnaireSchema;
var questionLabels=(questionTemplate||[]).map(function(r){return norm(r.label);}).filter(function(t,i,a){return t.length>=7&&a.indexOf(t)===i;});
var originals=[],copies=[];
// Explicit units take precedence over legacy magnitude-based unit guessing.
function measurementUnit(m,seg){
 var after=seg.slice(m.index+m[0].length),before=m[0].slice(0,m[0].length-String(m[1]).length);
 var unit=/^\s*(ммоль\s*\/\s*л|mmol\s*\/\s*l|мг\s*\/\s*дл|mg\s*\/\s*dl|г\s*\/\s*дл|g\s*\/\s*dl|г\s*\/\s*л|g\s*\/\s*l)(?![а-яёa-z])/i.exec(after);
 if(!unit)unit=/(ммоль\s*\/\s*л|mmol\s*\/\s*l|мг\s*\/\s*дл|mg\s*\/\s*dl|г\s*\/\s*дл|g\s*\/\s*dl|г\s*\/\s*л|g\s*\/\s*l)\s*$/i.exec(before);
 return unit?norm(unit[1]).replace(/\s/g,''):null;
}
function explicitUnitSpec(s){
 if(s.id!=='num_glu'&&s.id!=='num_hb')return s;
 var original=s.num;
 return Object.assign({},s,{num:function(m,seg){
  var unit=measurementUnit(m,seg),v=parseFloat(String(m[1]).replace(',','.'));
  if(s.id==='num_hb'&&/^(?:г|g)\/(?:дл|dl|л|l)$/.test(unit||'')){
   if(/дл|dl/.test(unit))v*=10;
   return v<90?'dx':v<130?'susp':v<=200?'norm':null;
  }
  if(s.id==='num_glu'&&/^(?:ммоль\/л|mmol\/l|мг\/дл|mg\/dl)$/.test(unit||'')){
   if(/мг|mg/.test(unit))v/=18;
   var fast=/натощак|утром\s+до\s+еды|с\s+утра\s+на\s+голодн/i.test(seg);
   if(/(выше|более|больше|свыше|превыша[а-яё]*|>)\s*$/i.test(m[0].slice(0,m[0].length-String(m[1]).length).replace(/[^а-яё>\s]+$/i,'')))v+=0.1;
   return v>=11.1||fast&&v>=7?'dx':v>=5.6?'susp':v>=2.5?'norm':null;
  }
  return original(m,seg);
 }});
}
function exactDiagnosisSpec(s){
 if(s.id==='dx_heart')return Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|бикуспидальн[а-яё]*\\s+аортальн[а-яё]*\\s+клапан[а-яё]*|аортальн[а-яё]*\\s+клапан[а-яё]*\\s+бикуспидальн[а-яё]*','i')});
 if(s.id==='dxn65'){
  var src=s.re.source.replace(/(фибром|лейомиом|остеом|хондром|гемангиом|лимфангиом)\[а-яё\]\*/g,function(_,root){return root+'(?:а|ы|е|у|ой|ою|ам|ами|ах|н[а-яё]*|атоз[а-яё]*)?(?![а-яё])';});
  return Object.assign({},s,{re:new RegExp(src,s.re.flags)});
 }
 if(s.id==='dxn1')return Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|(^|[^а-яё])(?:наджелудочков[а-яё]*|суправентрикулярн[а-яё]*|желудочков[а-яё]*)\\s+тахикарди[а-яё]*',s.re.flags)});
 return s;
}
function diagnosisStatus(text,spec){
 var t=norm(text),scope=t;
 if(spec&&spec.re){var own=new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,''));var parts=t.split(/[.;·]/);var selected=parts.filter(function(p){return own.test(p)||/диагноз|подтвержд|установлен/.test(p);});if(selected.length)scope=selected.join(' · ');}
 if(/не\s+подтвержд|не\s+подтверд|нет\s+подтвержд|не\s+установлен|исключ[её]н|исключили|сняли\s+диагноз|диагноз\s+снят/.test(scope))return 'unconfirmed-in-text';
 return /установлен|подтвержден|по\s+анализ|в\s+документ|(?:установил|подтвердил|поставил)[а-я]*\s+врач|врач[^.;]{0,45}(?:установил|подтвердил|поставил|диагноз|диагностировал)/.test(t)?'confirmed-in-text':'reported';
}
function norm(s){return String(s||'').toLowerCase().replace(/ё/g,'е');}
function childhood(t){var age=/в\s+(?:возрасте\s+)?(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*лет/.exec(t);return /в\s+детстве/.test(t)||!!(age&&Number(age[2]||age[1])<18);}
function home(id){return {urin:'urol',maxfac:'dent'}[id]||id;}
function decision(id,dir,tier,why,question){return {id:id,direction:dir,tier:tier,why:why,question:question||null,exclusive:true,basis:'agreed-physician-review'};}
var enzyme='(?:алт|аст|alt|ast)',enzymeEdge='(?![а-яёa-z0-9])';
var transaminaseElevation=new RegExp('(?:^|[^а-яёa-z0-9])(?:повыш[а-яё]*|увеличен[а-яё]*|высок[а-яё]*)\\s+(?:(?:уровень|показател[а-яё]*|значени[а-яё]*|активност[а-яё]*|фермент[а-яё]*)\\s+){0,2}'+enzyme+enzymeEdge+'|(?:^|[^а-яёa-z0-9])'+enzyme+'(?:\\s*(?:и|/|,)\\s*'+enzyme+')?\\s*(?:[-—:=]\\s*)?(?:повыш[а-яё]*|увеличен[а-яё]*|выше\\s+нормы)','i');
function specifiedBiochemistry(t){return /(?:^|[^а-яёa-z0-9])(?:алт|аст|alt|ast)(?![а-яёa-z0-9])|билирубин/.test(t)&&!/эритроцит|тромбоцит|лейкоцит|лимфоцит|нейтрофил|моноцит|монцит|гемоглобин|цитопени|если\s+(?:будет|окажется|станет)/.test(t);}
function bloodQuestionSource(it,source,text){
 // Recover the answer's own inferred question span when recognizing its detail
 // has split it from the generic parent. Never search beyond a new option or line.
 var unit=(it.units||[]).filter(function(u){return u.t.join(' · ')===source&&u.question&&u.question.questionId;})[0];
 if(!unit)return source;
 var label=norm(unit.question.label),lower=norm(text),start=lower.indexOf(label);
 if(start<0||lower.indexOf(label,start+label.length)>=0)return source;
 var from=start+label.length,end=text.indexOf('\n',from);if(end<0)end=text.length;
 questionLabels.forEach(function(next){var at=lower.indexOf(next,from);if(at>=from&&at<end)end=at;});
 return text.slice(start,end);
}
// Keep diagnosis qualifiers attached to their own assertion. Original quotes
// remain unchanged; this view is consumed only by context decisions.
function diagnosisAssertion(it,source,env){
 if(!env.KB||!(it.spec.dx||it.spec.noso)||!/подозр|не\s+обслед|не\s+сдавал|не\s+подтвер|исключ|не\s+установ/.test(norm(source)))return source;
 var parts=source.split(new RegExp("(?<!\\d)[,;·](?!\\d)|(?<!\\d)\\.(?!\\d)|\\s+(?:и|а|но)\\s+(?=(?:у\\s+(?:меня|мам|отц|пап|брат|сестр))|на\\s+)", "i")).filter(function(p){return p.trim();});
 if(parts.length<2)return source;
 var own=new RegExp(it.spec.re.source,it.spec.re.flags.replace(/[gy]/g,''));
 var matches=parts.map(function(p){return own.test(env.KB.normalizeLay(p));});
 if(!matches.some(Boolean))return source;
 function other(i){
  if(matches[i])return false;
  var p=parts[i],key=p;if(env.diagnosisCache[key]!==undefined)return env.diagnosisCache[key];
  var value=env.KB.normalizeLay(p),found=/подозр[а-яё]*\s+на\s+\S+/i.test(p)||env.diagnosisSpecs.some(function(s){return s.re.test(value);});
  env.diagnosisCache[key]=found;return found;
 }
 if(!parts.some(function(_,i){return other(i);}))return source;
 var selected={};matches.forEach(function(found,i){if(!found)return;selected[i]=true;for(var j=i-1;j>=0&&!other(j)&&!matches[j];j--)selected[j]=true;for(var k=i+1;k<parts.length&&!other(k)&&!matches[k];k++)selected[k]=true;});
 return parts.filter(function(_,i){return selected[i];}).join(' · ');
}
function replacementContext(it,source,env){
 var replace=['paresis','speech','n_absence'].indexOf(it.id)>=0,qualify=['bone_limb','fever_hx','fever_now'].indexOf(it.id)>=0;
 if(!replace&&!qualify)return source;
 var unit=(it.units||[]).filter(function(u){return u.question&&u.question.questionId&&u.t.join(' · ')===source;})[0];
 if(!unit)return source;
 var first=unit.t[0],start=env.text.indexOf(first);
 if(start<0||env.text.indexOf(first,start+first.length)>=0)return source;
 var end=start+first.length,next=null;
 (env.all||[]).forEach(function(other){if(other.family||other.block!==it.block)return;(other.units||[]).forEach(function(u){if(u===unit)return;var at=env.text.indexOf(u.t[0],end);if(at>=end&&(!next||at<next.at))next={at:at,unit:u};});});
 (env.unknown||[]).forEach(function(u){if(u.block!==it.block)return;var at=env.text.indexOf(u.text,end);if(at>=end&&(!next||at<next.at))next={at:at,unit:{t:[u.text]},unknown:true};});
 if(!next||next.unit.question||!/^[\s.;·]*$/.test(env.text.slice(end,next.at)))return source;
 if(!replace){var comment=next.unit.t.join(' · ');if(!next.unknown)return source;
  var strength=/^(?:небольш[а-яё]*|выраженн[а-яё]*|сильн[а-яё]*)(?=\s*(?:[,.;]|$|во\s+время|при\s+обострен))|^особо\s+явно/i;
  var timing=/^(?:изредка|редко|длится|примерно|около|два|2)(?![а-яё])/i;
  if(!(it.id==='bone_limb'?strength:timing).test(comment.trim()))return source;
 }
 return source+' · '+next.unit.t.join(' · ');
}
function recentAllergyEpisode(source){
 if(!/детств/i.test(source)||!/недавно|сейчас|теперь/i.test(source))return null;
 var parts=source.split(/[,;]?\s+(?:и|а|но)\s+(?=недавно|сейчас|теперь|в\s+детстве)/i);
 if(parts.length<2)return null;
 var recent=parts.filter(function(p){return /недавно|сейчас|теперь/i.test(p)&&!/детств/i.test(p);})[0];
 if(!recent)return null;
 recent=recent.slice(recent.search(/недавно|сейчас|теперь/i)).trim();
 if(/у\s+(?:мам|отц|пап|брат|сестр|родствен|друг|жен|муж|ребен)|возможно|подозре|не\s+увер|не\s+знаю|если|не\s+подтверд|исключ/i.test(recent))return null;
 if(/(?:реакци[а-яё]*|аллерги[а-яё]*)[^.;]{0,20}(?:не\s+было|нет|отрица)|(?:не\s+было|нет)\s+(?:реакци|аллерги)|не\s+(?:реагир|возник|повторил)/i.test(recent))return null;
 return recent;
}
function sourceSections(it){return (it.units||[]).map(function(u){return u.sourceSection||u.answer&&u.answer.sourceSection;}).filter(Boolean);}
function sleepTriggeredSyncope(it){
 if(it.id!=='syncope'||it.family)return false;
 return (it.units||[]).some(function(u){var t=u.t.join(' · ');return /(?:терял|теряю|потер[яи]|потеря|обморок|синкоп)[^.;]{0,65}(?:сознани[ея][^.;]{0,30})?после\s+(?:плох[а-яё]*\s+сна|недосып[а-яё]*)/i.test(t)&&!/(?:не\s+(?:терял|теряю|потерял)|после\s+(?:плох[а-яё]*\s+сна|недосып[а-яё]*)[^.;]{0,25}(?:не\s+было|нет|не\s+терял))/i.test(t);});
}
function classify(it,source,env){
 source=diagnosisAssertion(it,source,env);
 var t=norm(source),id=it.id,dir=home(it.spec.home),p=norm(replacementContext(it,source,env));
 if(/^env_/.test(id)){
  var residual=/последств|сохраня|стойк|не\s+прош|до\s+сих\s+пор/.test(t)&&!/без\s+последств|последствий\s+нет|не\s+сохраня/.test(t);
  var past=/давно|ранее|в\s+детстве|раньше|был[аио]?\s|перенес/.test(t),disease=id==='env_radiation'&&/лучев[а-яё]*\s+болезн/.test(t);
  if(!residual&&(past||!disease&&id!=='env_chemical_burn'&&!/сейчас|беспокоит/.test(t)))return decision('physical-exposure-history',dir,null,'Указано физическое воздействие в анамнезе, а не диагноз токсических последствий');
  var route=disease?'hemat':id==='env_cold'||id==='env_chemical_burn'?'surg':'neuro';
  if(/глаз|зрени|роговиц/.test(t))route='ophth';else if(/ух[ао]|уш[а-яё]*|слух|барабан|пазух/.test(t))route='ent';else if(/пищевод|желуд|глот/.test(t))route='gastro';else if(/л[её]гк|пневмоторакс/.test(t))route='pulmo';
  return decision('physical-injury-review',route,2,'Физическое повреждение требует оценки по поражённому органу; токсическое отравление не установлено','Уточнить локализацию, заключение врача и сохраняющиеся последствия воздействия');
 }
 if((id==='poison'||id==='dxn127')&&/давно|ранее|в\s+детстве|раньше|перенес/.test(t)&&/без\s+последств|последствий\s+нет|полностью\s+восстанов|вс[её]\s+прошло/.test(t))return decision('resolved-poisoning-history','tox',null,'Перенесённое отравление без сохраняющихся последствий: анамнез, а не активное токсикологическое направление');

 if(/ревматоидн[а-я]*\s+артрит/.test(t)&&/у\s+(?:мам|отц|родствен)|семейн/.test(t)&&/не\s+факт|не\s+увер|наверно|не\s+знаю/.test(t)){var fr=decision('7-12-uncertain-family','rheum',2,'Неуверенный семейный анамнез, не диагноз клиента','Уточнить семейный диагноз');fr.familyReview=true;return fr;}
 // Explicit owner policy: own thrombophilia is prospective; family history is doubtful.
 // This narrow predicate does not apply to every concept bundled into dxn82.
 if(id==='dxn82'&&/тромбофили/.test(t)){
  if(/^(?:на\s+тромбофили[а-я]*\s+не\s+(?:обслед|сдавал)|(?:я\s+)?(?:планир[а-я]*\s+обслед|не\s+обслед[а-я]*\s+на\s+тромбофили|назнач[а-я]*[^.;]{0,30}(?:анализ|обслед)))/.test(t)||/^если[^.;]{0,65}(?:обнаружат|будет|найдут)[^.;]{0,35}тромбофили/.test(t))return decision('thrombophilia-no-result','hemat',null,'Упомянуто только обследование, собственного или семейного диагноза нет');
  if(!it.family&&/^(?:возможно[, ]|может\s+быть)/.test(t))return decision('thrombophilia-uncertain','hemat',2,'Предположение о тромбофилии не является названным установленным диагнозом','Уточнить заключение по предполагаемой тромбофилии');
  if(!/подозр|предварительн|не\s+подтверж|исключ/.test(t)){
   var tp=decision(it.family?'thrombophilia-family':'thrombophilia-own','hemat',it.family?2:1,it.family?'Тромбофилия у родственника: сомнительный семейный вклад, не диагноз клиента':'Тромбофилия со слов клиента: перспективное гематологическое основание');
   if(it.family)tp.familyReview=true;return tp;
  }
 }
 if(it.family)return null;
 if(id==='dxn107')return decision('nasal-allergy-context','allergy',2,'Аллергический ринит / аллергический отёк носа: изолированно не выше сомнительного, независимые аллергологические основания учитываются отдельно');
 if(id==='hemarthrosis'&&/спонтанн|самопроизвольн|без\s+(?:(?:какой[- ]?либо|предшествующей)\s+)?травм|не\s+было\s+травм/.test(t)&&!/не\s+(?:спонтанн|самопроизвольн)/.test(t))return decision('spontaneous-hemarthrosis','hemat',1,'Сообщается о спонтанном гемартрозе: значим даже однократно в детстве');
 if(id==='lab_transaminases_up')return decision('transaminase-elevation-gastro','gastro',1,'Со слов клиента повышены АЛТ и/или АСТ: перспективное гастроэнтерологическое основание для оценки поражения печени');
 if(id==='lab_any'&&specifiedBiochemistry(norm(bloodQuestionSource(it,source,env.text)))){var refined=decision('specified-biochemistry','hemat',null,'Общее изменение анализа уточнено биохимическими показателями; это не отдельное изменение клеточного состава крови');refined.absorbedBy='specified-biochemistry';refined.refinementQuote=bloodQuestionSource(it,source,env.text);return refined;}
 if(it.spec.reviewOnly){var review=decision('unmapped-complaint-review',dir,null,'Жалоба распознана, подходящее клиническое правило пока не определено',it.spec.reviewQuestion||'Уточнить характер жалобы «'+it.spec.label+'»');review.reviewOnly=true;return review;}
 if(/^ag_unknown_dx_/.test(id))return decision('unknown-diagnosis-history',dir,2,'Сообщается о ранее названном диагнозе без названия; конкретное заболевание не установлено','Уточнить название диагноза и заключение по нему');
 if((it.spec.dx||it.spec.noso)&&/подозре|подозрен|предварительн[а-я]*\s+диагноз/.test(t)&&!/вич|гепатит/.test(t))return decision('2-9-suspected-diagnosis',dir,2,'Названо подозрение на диагноз, не подтверждённое заболевание','Уточнить заключение по предполагаемому диагнозу');
 if(id==='ag_suspected_joint')return decision('2-9-suspected-diagnosis','ortho',2,'Подозрение на артроз не подтвердилось; учитывать независимые жалобы','Уточнить заключение по диагнозу');
 if(id==='phobia'&&/высот/.test(t)&&!/мешает|не\s+могу|избега[а-я]*\s+работ/.test(t))return decision('52-ordinary-height-fear','psych',null,'Описан обычный страх высоты; шкалы оцениваются отдельно');
 if((/гепатит|вич/.test(t)&&/не\s+обследовал|не\s+сдавал/.test(t))&&!/подозре|подозрен/.test(t))return decision('18-not-tested',dir,null,'Факт отсутствия обследования не является диагнозом');
 if(it.spec.marker){
  var m=it.spec.re.exec(source),before=m?norm(source.slice(Math.max(0,m.index-50),m.index)).split(/[,;·]/).pop():'',after=m?norm(source.slice(m.index+m[0].length)).split(/[,;·]|\s+(?:но|однако)\s+/)[0]:'';
  if(markerSpecs.some(function(s){return s.id!==it.id&&s.re.test(before);}))before='';
  var window=before+' '+after,doctor=(it.notes||[]).slice(-1).join(' ');
  if(/ложнополож/.test(window+' '+doctor)||/ложнополож/.test(t)&&!markerSpecs.some(function(s){return s.id!==it.id&&s.re.test(source);}))return decision('39-false-positive',dir,2,'Результат признан ложноположительным; уточнить сведения','Уточнить заключение и результат повторного обследования');
  if(/у\s+(?:мам|отц|пап|бабуш|дедуш|сестр|брат)|назнач|сдать|не\s+сдавал|не\s+обследовал/.test(window))return decision('marker-not-patient-result',dir,null,'Нет собственного результата анализа');
  var positive=/(?:полож|повыш|обнаруж|погранич|сомнитель|слабополож|плюс)|(?:^|[\s[(])\+(?:[+\s)\]]|$)/.test(after+' '+before),number=/^\s*[:=—-]?\s*\d+(?:[.,:]\d+)?/.test(after);
  if(/был[^.;]{0,20}полож|ранее[^.;]{0,20}полож/.test(window))positive=true;
  if(!positive&&!number||/^(?:\s*[:=—-]?\s*)(?:отриц|не\s+обнаруж|в\s+норме)/.test(after)&&!/был[^.;]{0,20}полож|ранее[^.;]{0,20}полож/.test(window))return decision('marker-without-positive-result',dir,null,'Положительный или неопределённый результат не указан');
  return decision('34-38-autoimmune-marker',dir,1,'Маркер '+it.spec.label.replace(' (результат анализа)','')+': приоритет врачебной проработки, не установленный диагноз',it.id==='ag_marker_panel'?'Уточнить состав панели и результаты':number||/погранич|сомнитель/.test(t)?'Уточнить результат, референсы лаборатории и клиническую значимость':null);
 }
 if(id==='ag_viral_igg')return decision('22-26-infectious-igg','infect',2,'Сообщается об инфекционных IgG; активное заболевание по одному маркеру не подтверждено','Уточнить вид антител, результат и текущие жалобы');
 if(id==='ag_unknown_hepatitis')return decision('17-unknown-hepatitis','infect',2,'Тип гепатита не указан','Уточнить тип гепатита и обследования');
 if(id==='ag_bruising')return decision('61-bruising','hemat',1,'Сообщается о гематомах мягких тканей','Уточнить обстоятельства появления гематом');
 if(id==='ag_urine_function')return decision('55-urination-function','urol',1,'Явно описанное затруднение мочеиспускания после полового акта');
 if(id==='ag_gum_bleeding')return decision('54-gum-bleeding','hemat',2,'Десневое кровотечение при чистке зубов');
 if(id==='ag_fever_episode')return decision('13-unknown-fever','infect',2,'Эпизод повышения температуры с неизвестными причиной и исходом','Уточнить время эпизода, установленную причину и сохраняющиеся жалобы');
 if(id==='ag_post_dental')return decision('60-dental-bleeding','hemat',1,'Кровоточивость в течение трёх дней после удаления зубов — основание проработки');
 if(id==='ag_lupus_anticoagulant'){
  if(/полож|повыш|обнаруж/.test(t)&&!/не\s+обнаруж|отриц/.test(t))return decision('37-lupus-anticoagulant','rheum',1,'Положительный волчаночный антикоагулянт; оценить значимость, диагноз АФС не установлен');
  return decision('37-test-only','rheum',null,'Название обследования без положительного результата');
 }
 if(id==='paresis'&&/слабость\s+в\s+одной\s+руке/.test(t)&&/пальц[^.\n]{0,140}неме|неме[^.\n]{0,140}пальц/.test(p)&&/телефон|лежу/.test(p)&&!/не\s+мог|не\s+могу|не\s+сжима|не\s+подним|паралич/.test(t))return decision('78-replaced-weakness','neuro',null,'Ответ уточнён как позиционное онемение пальцев, слабость отдельно не описана');
 if(id==='numb'&&/пальц/.test(t)&&/телефон/.test(t)&&/лежу|лежа|положени/.test(t))return decision('78-positional-numbness','neuro',null,'Онемение пальцев описано только в указанной позе с телефоном');
 if(['dxn60','dxn43','eczema'].indexOf(id)>=0&&/атопическ[^.;]{0,30}дерматит/.test(t)&&env.infantDerm&&!env.currentDerm&&!/сейчас|до\s+сих\s+пор|беспоко/.test(t))return decision('82-infant-dermatitis','derm',2,'Уточнённый анамнез: атопический дерматит только в младенчестве');
 if(['dxn60','dxn43','eczema','skin_irrit'].indexOf(id)>=0&&/атопическ[^.;]{0,30}дерматит/.test(t)&&/до\s+(?:года|1\s*года)|младенчеств|возрасте\s+до\s+года/.test(t)&&!/сейчас\s+(?:есть|сохраня|беспоко)|до\s+сих\s+пор/.test(t))return decision('82-infant-dermatitis','derm',2,'Атопический дерматит в младенчестве, текущие проявления не указаны');
 if((dir==='ophth')&&/отслойк[^.;]{0,40}сетчатк|сетчатк[^.;]{0,40}отслойк/.test(t)&&/операци|оперир/.test(t))return decision('81-retinal-operation','ophth',2,'Вид операции требует уточнения','Уточнить, была ли операция по поводу отслойки сетчатки или коррекция зрения');
 if((id==='dxn35'||id==='op_eye')&&/коррекци|лазерн/.test(t)&&/миоп|астигмат|коррекци[а-я]*\s+зрени/.test(t))return decision('51-refractive-correction','ophth',2,'Нарушение рефракции после коррекции зрения');
 if(id==='hearing'&&/восстановил|восстановлен|прошл|прошел|стало\s+нормаль/.test(t)&&!/все\s+равно|по-прежнему|остал|сохраня/.test(t))return decision('31-resolved-hearing','ent',/серн[^.;]{0,20}проб/.test(t)?null:2,'Снижение слуха прошло; учитывать согласованный анамнез');
 if(id==='hearing'&&/серн[^.;]{0,20}проб/.test(t)&&!/все\s+равно|по-прежнему|остал|сохраня/.test(t))return decision('27-wax-only','ent',null,'Снижение слуха объяснено серными пробками');
 if(id==='hearing'&&it.hasCx)return decision('20-hearing','ent',1,'Сообщение о снижении слуха — основание врачебной проработки');
 if(id==='allergy'){
  var recent=recentAllergyEpisode(source);
  if(recent){var separate=classify(it,'Аллергическая реакция '+recent,env);if(separate){separate.scopedEpisode={quote:recent,time:'recent',inheritedConcept:'allergy'};separate.routeOnly=true;return separate;}}
  var past=/детств|раньше|ранее|анамнез|была?\s+аллерг/.test(t),current=/сейчас\s+(?:есть|беспоко)|до\s+сих\s+пор|сохраня/.test(t),food=/молочн|смес|пищев|продукт/.test(t),nonfood=/кош|собак|шерст|пыл|цветен|пыльц|поллиноз/.test(t);
  if(past&&!current&&food&&!nonfood)return decision('77-food-history','allergy',null,'Пищевая аллергия только в детстве без текущих проявлений');
  if(past&&!current&&nonfood)return decision('77-nonfood-history','allergy',env.respiratory?1:2,env.respiratory?'Непищевая аллергия в анамнезе и текущие профильные жалобы':'Непищевая аллергия в анамнезе без текущих профильных жалоб');
  if(nonfood||/цитрус/.test(t)||!past&&/(?:аллерги[а-я]*|реакци[а-я]*)[^.;]{0,35}на\s+(?!что|неизвест|не\s+знаю)[а-я]/.test(t))return decision('53-named-allergy','allergy',1,'Клиент сообщает об аллергических реакциях на конкретные аллергены');
 }
 if(/подозре|подозрен/.test(t)&&/вич|гепатит/.test(t))return decision('18-suspected-infection','infect',/исключ|не\s+подтверд/.test(t)?null:2,'Сообщается о подозрении, а не установленном диагнозе','Уточнить обследование и заключение врача');
 if(id==='dx_hep'&&/тип\s+неизвестен/.test(t))return decision('17-unknown-hepatitis','infect',2,'Тип гепатита не указан');
 if((it.spec.dx||it.spec.noso)&&/цирроз|печени/.test(norm(it.spec.label))&&/цирроз/.test(t)&&!/(?:нет|не\s+было|исключен)\s+цирроз|цирроз[^.;]{0,15}(?:не\s+подтвер|исключ|отрица)/.test(t))return decision('21-cirrhosis','gastro',1,'Цирроз — самостоятельное основание, независимо от лечения гепатита C');
 if(/гепатит/.test(t)&&/гепатит|поражени.*печен/.test(norm(it.spec.label))){
  if(/аутоиммун/.test(t))return decision('17-autoimmune-hepatitis','gastro',1,'Назван аутоиммунный гепатит');
  if(/лекарствен|токсическ/.test(t))return decision('17-drug-hepatitis','gastro',2,'Лекарственное поражение печени требует профильной оценки');
  if(!/гепатит[а-я]*\s*[abcdeабвсде](?![а-яa-z])|\bh(?:bv|cv|dv|ev)\b/.test(t))return decision('17-unknown-hepatitis','infect',2,'Гепатит со слов клиента, тип не указан','Уточнить тип гепатита');
  if(/гепатит[а-я]*\s*[cс](?![а-яa-z])|\bhcv\b/.test(t)){
   var tc=norm((it.notes||[]).slice(-1).join(' '));if(!/леч|вирус|рнк|пцр/.test(tc))tc=/лечени|лечил|пролеч|лечусь|лечен/.test(t)?t:env.hcvTreatment||t;
   var treated=/лечени|лечил|пролеч|лечусь|лечен/.test(tc),failed=/(?:лечени[ея]\s+)?не\s+помог|неэффектив|без\s+эффект/.test(tc),noTreatment=/не\s+(?:проходил|получал|проводил)[а-я]*\s+лечени|не\s+лечил|без\s+лечени/.test(tc);
   var hcv=decision(failed?'16-hcv-failure':treated&&!noTreatment?'16-hcv-treated':'25-hcv-priority','infect',failed||!treated||noTreatment?1:2,failed?'Сообщается о неэффективности лечения HCV':treated&&!noTreatment?'Гепатит C в контексте лечения; оценить исход':'Гепатит C со слов клиента: приоритет врачебной проработки; активная инфекция по антителам не подтверждается');
   hcv.laboratoryOnly=/антител|anti[- ]?hcv/.test(t)&&!/рнк[^.;]{0,25}полож|пцр[^.;]{0,25}полож/.test(t);
   if(!hcv.laboratoryOnly&&hcv.id==='25-hcv-priority')hcv.why='Гепатит C со слов клиента: приоритет врачебной проработки';
   return hcv;
  }
 }
 if(id==='gastric_polyps'&&childhood(t)&&!/сейчас|сохраня|рецидив|вновь|повторно/.test(t))return decision('84-child-gastric-history','gastro',null,'Полипы желудка только в детском анамнезе; остальные жалобы оцениваются независимо');
 if(id==='skin_irrit'&&/только\s+в\s+месте/.test(t)&&/укус|насеком/.test(t)&&!/по\s+всему\s+телу|вне\s+места|не\s+только|также\s+на/.test(t))return decision('86-local-bite-reaction','derm',null,'Только местная реакция на укус, без самостоятельного дерматологического основания');
 if(id==='pustules')return decision('62-pustules','derm',2,'Повторяющиеся гнойничковые заболевания кожи; учитывать независимые жалобы');
 // An unspecified blood result remains context, not an automatic prospective indication.
 if(id==='nosebleed'&&/менее\s*(?:10|десяти)|изредка/.test(t))return decision('54-small-nosebleed','hemat',2,'Редкие небольшие носовые кровотечения');
 if(id==='bruising'&&/гематом|синяк|кровоподтек/.test(t))return decision('61-bruising','hemat',1,'Сообщается о гематомах мягких тканей','Уточнить спонтанность, частоту и обстоятельства появления гематом');
 if(id==='pallor'&&/сам\s+по\s+себе|мало\s+меланина|всегда\s+(?:был|была)|довольно\s+светл|в\s+принципе\s+бледн/.test(t))return decision('63-constitutional-pallor','hemat',null,'Описание привычного цвета кожи, не отдельной патологической бледности');
 if(id==='dark_urine'){
  var urine=decision('68-dark-urine','urol',2,'Тёмная моча: урологическая проработка без предположения о крови в моче','Уточнить характер и обстоятельства изменения цвета мочи');
  var scopes=sourceSections(it),hepatic=env.all.some(function(other){return !other.family&&['jaundice','rh_pain','dx_hep','ag_cirrhosis'].indexOf(other.id)>=0&&sourceSections(other).some(function(scope){return scopes.indexOf(scope)>=0;});});
  urine.routeOnly=!hepatic;return urine;
 }
 if(id==='upper_vein_prominence')return decision('upper-vein-location','vasc',2,'Описаны вены верхних конечностей; варикоз ног не установлен','Уточнить постоянство изменений, наличие боли, отёка или асимметрии рук');
 if((id==='weak_stream'||id==='dysuria')&&/после\s+полового\s+акта/.test(t))return decision('55-urination-function','urol',1,'Затруднение или боль при мочеиспускании в указанном контексте');
 if((id==='speech'||id==='n_absence'&&/несвязан[^.;]{0,15}реч/.test(t))&&/плохая\s+дикция|плохую\s+дикци/.test(p)&&!/внезап|не\s+мог|перестал\s+говор/.test(t))return decision('76-diction-replacement','neuro',null,'Уточнение заменяет несвязанную речь на плохую дикцию');
 if(id==='n_absence'){
  if(/не\s+замечаю|не\s+помню/.test(p))return decision('43-unnoticed-episodes','neuro',2,'Эпизоды замечают окружающие, клиент не замечает','Уточнить характер и длительность эпизодов');
  if(/летаю\s+в\s+облаках|задумываюсь|ухожу\s+в\s+себя|кручу\s+свои\s+мысли|отвлекаюсь/.test(p))return decision('43-distraction','neuro',null,'Уточнение описывает обычную отвлечённость');
 }
 if(id==='bone_limb'&&env.readContext){var f=env.readContext({id:id,spec:it.spec,text:source,hasCx:it.hasCx,hasHx:it.hasHx});if(f.resolved||f.functionalFlag)return null;}
 if(id==='bone_limb'&&/хром/.test(t)&&!/прошл|прошел|перестал|не\s+хром|хромоты\s+нет|сейчас\s+(?:все\s+)?нормаль|хожу\s+нормаль/.test(t))return decision('11-limp','ortho',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?1:2,'Хромота: учитывать выраженность и нарушение функции',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?null:'Уточнить частоту, выраженность хромоты и ограничение ходьбы');
 if((id==='fever_hx'||id==='fever_now')&&/2\s*час|два\s*час/.test(p)&&/изредка|редко/.test(p))return decision('58-short-fever','rheum',2,'Редкие двухчасовые эпизоды температуры, не длительная непрерывная лихорадка');
 if(dir==='allergy'||dir==='derm'){if(/крапив[а-я]*(?![а-я])/.test(t)&&/контакт|месте/.test(t))return decision('57-nettle-contact',dir,null,'Описана локальная контактная реакция на крапиву');}
 if(id==='weight_gain' &&/питани/.test(t)&&/тем\s+же|прежн|не\s+менял/.test(t)&&/14\s*кг|14\s*килограмм/.test(t))return decision('75-weight-gain','endo',1,'Значимая прибавка веса при прежнем питании по сообщению клиента');
 if((id==='dxn77'||id==='scrotal')&&/варикоцел/.test(t))return decision('48-varicocele','urol',1,'Названо варикоцеле, независимо от раздела анкеты');
 if(id==='dysphagia')return decision('45-dysphagia','gastro',1,'Сообщается о затруднении глотания, включая периодическое');
 if(id==='freq_inf'||id==='infections_freq')return decision('67-frequent-infections','hemat',2,'Частые инфекции без уточнённого самостоятельного основания; учитывать общую картину');
 return null;
}
function apply(KB){
 var at=originals.indexOf(KB);if(at>=0)return copies[at];
 var copy={};Object.keys(KB).forEach(function(k){if(k.charAt(0)!=='_')copy[k]=KB[k];});copy.SPECS=KB.SPECS.slice().concat(markerSpecs);copy.contextualSkinGate=true;
 copy.additiveRecognition=true;
 copy.SPECS.push({id:'upper_vein_prominence',label:'Выступающие вены верхних конечностей',home:'cardio',sig:'unexpl',additive:true,supersedes:['varicose'],
  segNot:/(?:^|[^а-яё])ног[а-яё]*|нижн[а-яё]*\s+конечност|голен|бедр|ступн|стоп[а-яё]*/i,
  re:/(?:в\s+душе\s+)?(?:(?:выступа|набуха|взду|выпира|видн|расширен)[а-яё]*\s+вен[а-яё]*|вен[а-яё]*\s+(?:выступа|набуха|взду|выпира|видн|расширен)[а-яё]*)\s+(?:на|в\s+области)\s+(?:ладон[а-яё]*|кист[а-яё]*|рук[а-яё]*)/i});

 copy.additiveCommentPairs={dysp_insp:['chest_pain'],floaters:['photopsia'],stool_loose:['heartburn'],clicks:['tbi']};
 // Reviewed spelling corrections feed the existing corrector; fuzzy tolerances stay unchanged.
 copy.spellingRules=[[new RegExp("(?<![а-яё])немогу(?![а-яё])", "gi"),'не могу'],[new RegExp("(?<![а-яё])вжохнуьь(?![а-яё])", "gi"),'вдохнуть'],[new RegExp("(?<![а-яё])олергическ", "gi"),'аллергическ']];
 var addedWording={
  dysp_insp:/(?:дышать\s+не\s+(?:могу|мог|могла|получается)|не\s+(?:могу|мог|могла)\s+дышать)\s+полной\s+грудью/i,
  floaters:/мушки\s+(?:появля[а-яё]*(?:ся|сь)|возника[а-яё]*)/i,
  clicks:/челюст[а-яё]*[^.;\n]{0,35}(?:она\s+)?хрустит|хруст[а-яё]*\s+(?:в\s+)?(?:сустав[а-яё]*\s+)?челюст[а-яё]*/i
 };
 copy.SPECS=copy.SPECS.map(function(s){
  if(['stool_loose','dysp_insp','floaters','clicks'].indexOf(s.id)<0)return s;
  var out=Object.assign({},s,{additive:true});
  if(s.id==='clicks')out.additiveWhen=/челюст|рот|рта|жеван|открыв|прикус/i;
  if(s.id==='floaters')out.additiveWhen=/мушк|мошк|занавес|плавающ/i;
  if(addedWording[s.id])out.re=new RegExp('(?:'+s.re.source+')|(?:'+addedWording[s.id].source+')',s.re.flags);
  return out;
 });
 var nasalEdema=/(?:^|[^а-яё])(?:нос[а-яё]*|ноздр[а-яё]*)[^.;\n]{0,70}[ао]л{1,2}ергическ[а-яё]*\s+от[её](?:к|чност)[а-яё]*|[ао]л{1,2}ергическ[а-яё]*\s+от[её](?:к|чност)[а-яё]*[^.;\n]{0,30}(?:нос[а-яё]*|ноздр[а-яё]*)/i;
 copy.SPECS=copy.SPECS.map(function(s){
  if(s.id==='dxn107')return Object.assign({},s,{sig:'unexpl',capTier:2,capSolo:true,additive:true,label:'Аллергический ринит / аллергический отёк носа',re:new RegExp('(?:'+s.re.source+')|(?:'+nasalEdema.source+')','i')});
  if(s.id==='edema'||s.id==='allergy')return Object.assign({},s,{segNot:new RegExp('(?:'+(s.segNot?s.segNot.source:'(?!)')+')|(?:'+nasalEdema.source+')','i')});
  return s;
 });
 copy.SPECS.push({id:'lab_transaminases_up',label:'Повышение АЛТ и/или АСТ (со слов клиента)',home:'gastro',sig:'unexpl',re:transaminaseElevation,notBefore:/если\s*(?:(?:будет|окажется|станет)\s+)?$/i});

 // A shared predicate applies to both coordinated respiratory phases. The original
 // inspiratory fact remains available; the expiratory fact uses ordinary scoring.
 var coordinatedExpiration=/(?:тяжело|трудно|тяжелее|труднее|не\s+могу|не\s+получается)\s+(?:полностью\s+)?вдох(?:нуть)?\s+и\s+выдох(?:нуть)?/i;
 copy.SPECS=copy.SPECS.map(function(s){return s.id==='dysp_exp'?Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|(?:'+coordinatedExpiration.source+')','i'),multiWhen:coordinatedExpiration}):s;});
 // Typed uncertain history from a positive answer to a diagnosis-list question.
 // The profile is explicit; examples in the original question are never diagnoses.
 KB.BLOCKS.filter(function(b){return b.id!=='general';}).forEach(function(b){
  copy.SPECS.push({id:'ag_unknown_dx_'+b.id,label:'Ранее назван диагноз, название не уточнено',home:b.id,sig:'unexpl',re:new RegExp('Ранее\\s+был\\s+неуточн[её]нный\\s+диагноз\\s+по\\s+профилю\\s+'+b.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')});
 });
 copy.SPECS=copy.SPECS.map(function(s){return s.id==='ag_unknown_dx_gastro'?Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|постав[а-яё]*\\s+(?:какой[- ]?то\\s+)?предъ?язвен[а-яё]*\\s+диагноз','i')}):s;});
 copy.SPECS.push({id:'ag_unmapped_food_preference',label:'Извращение пищевых предпочтений',home:'gastro',sig:'unexpl',reviewOnly:true,re:/извращени[а-яё]*\s+вкусов[а-яё]*\s+предпочтени|желани[а-яё]*\s+есть\s+несъедобн/i});
 copy.SPECS.push({id:'presyncope',label:'Предобморочное состояние без полной потери сознания',home:'cardio',sig:'unexpl',reviewOnly:true,reviewQuestion:'Предобморочное состояние описано. Уточнить медицинское заключение по эпизоду и оценить его значимость',re:/предобморочн[а-яё]*\s+состояни|до\s+конца\s+сознани[ея]\s+не\s+потерял/i});
 copy.SPECS.push({id:'ag_unmapped_voice',label:'Гнусавость голоса',home:'ent',sig:'unexpl',reviewOnly:true,re:/гнусавост[ьи]\s+голос[а-яё]*|гнусав[а-яё]*\s+голос[а-яё]*|голос[а-яё]*\s+гнусав[а-яё]*/i});
 copy.SPECS.push({id:'ag_unmapped_eye_tension',label:'Чувство напряжения в глазу',home:'ophth',sig:'unexpl',reviewOnly:true,re:/(?:чувство\s+)?напряжени[ея]\s+в\s+глаз[ау]|напряжени[ея]\s+в\s+глазах/i});
 // Complaint-bound testing cannot disappear when a different disease profile wins.
 copy.LISTS=Object.assign({},KB.LISTS);copy.LISTS.complaintTests=Object.assign({},KB.LISTS.complaintTests);copy.LISTS.scopedOnceUnless=true;
 copy.LISTS.complaintTestsByDirection=Object.assign({},KB.LISTS.complaintTestsByDirection||{});
 copy.LISTS.complaintTestsByDirection.cardio=Object.assign({},copy.LISTS.complaintTestsByDirection.cardio||{},{syncope:['ЭКГ в 12 отведениях','активная ортостатическая проба']});
 copy.LISTS.complaintTestsByDirection.urol=Object.assign({},copy.LISTS.complaintTestsByDirection.urol||{},{dark_urine:['ОАМ']});
 copy.LISTS.complaintTestsByDirection.ortho=Object.assign({},copy.LISTS.complaintTestsByDirection.ortho||{},{joints:['рентгенография суставов']});
 copy.LISTS.complaintTestsByDirection.rheum=Object.assign({},copy.LISTS.complaintTestsByDirection.rheum||{},{raynaud:['капилляроскопия ногтевого ложа','осмотр ревматолога']});
 copy.SPECS.push({id:'cold_fingers',label:'Необычная чувствительность пальцев к холоду',home:'rheum',sig:'context',re:/чувствительност[а-яё]*\s+пальц[а-яё]*\s+к\s+холод/i});
 ['palp','palp_attack','palp_irreg'].forEach(function(id){copy.LISTS.complaintTests[id]=(copy.LISTS.complaintTests[id]||[]).concat(['Холтер-ЭКГ']);});

 function protect(fn){return function(t){return fn(String(t).replace(/hla[- ]?b27/gi,'__hla_marker__')).replace(/__hla_marker__/g,'HLA-B27');};}
 copy.icdExpand=protect(KB.icdExpand);copy.normalizeLay=protect(KB.normalizeLay);
 // Ordinary observations: no direct priority. They enter the same scorer as existing complaints.
 copy.SPECS.push({id:'lab_plt_up',label:'Повышены тромбоциты (со слов клиента)',home:'hemat',sig:'unexpl',wide:1,
  re:/(?:повыш[а-яё]*|высок[а-яё]*|увелич[а-яё]*)\s+(?:уровень\s+|количество\s+)?тромбоцит[а-яё]*|тромбоцит[а-яё]*\s+(?:повыш[а-яё]*|высок[а-яё]*|выше\s+нормы|увелич[а-яё]*)|тромбоцитоз/i});
 copy.SPECS.push({id:'gastric_polyps',label:'Полипы желудка (со слов клиента)',home:'gastro',sig:'unexpl',
  re:/полип[а-яё]*\s+(?:в\s+)?желудк[а-яё]*|полип[а-яё]*\s+желудочн[а-яё]*|желудочн[а-яё]*\s+полип[а-яё]*/i});
 copy.SPECS=copy.SPECS.map(function(spec){if(spec.id!=='freq_inf')return spec;return Object.assign({},spec,{re:new RegExp('(?:'+spec.re.source+')|длительн[а-яё]*[^.;\\n]{0,60}(?:респираторн[а-яё]*\\s+заболеван[а-яё]*|орви)[^.;\\n]{0,70}антибиотик','i')});});
 // An untyped laboratory change is not a diagnosis of cytopenia or a blood cancer.
 // Its screening picture reuses the existing hematology complaint vocabulary and general TIER_RULES.
 var bloodName='изменения клеточного состава крови (причина требует уточнения)', bloodIds=[];
 KB.COMPLEXES.filter(function(cx){return cx.dir==='hemat';}).forEach(function(cx){cx.hyp.forEach(function(h){var n=KB.NOSO[h]||{};(n.typical||[]).concat(n.specific||[]).forEach(function(id){if(bloodIds.indexOf(id)<0)bloodIds.push(id);});});});
 bloodIds.push('lab_plt_up');
 copy.NOSO=Object.assign({},KB.NOSO);copy.NOSO[bloodName]={typical:bloodIds,specific:[],atypical:[],verified:[],tests:['ОАК с лейкоцитарной формулой и тромбоцитами'],tests2:[],screening:true};
 ['нейроциркуляторная астения','вегетативно-сосудистая дистония с частыми кризами и обмороками'].forEach(function(name){if(copy.NOSO[name])copy.NOSO[name]=Object.assign({},copy.NOSO[name],{capTier:2,capWhy:'ВСД и нейроциркуляторная астения: самостоятельный вклад не выше сомнительного'});});
 copy.RBMAP=Object.assign({},KB.RBMAP);copy.RBMAP[bloodName]=[[11,'аб']];
 copy.COMPLEXES=KB.COMPLEXES.slice().concat([{id:'H_blood_changes',dir:'hemat',title:'Изменения состава крови — уточнить причину',task:'уточнить изменение анализа крови, не устанавливая диагноз по отдельному показателю',members:bloodIds.map(function(id){return id==='lab_plt_up'?{id:id,core:1,solo:1}:{id:id};}),hyp:[bloodName],core0:['lab_plt_up'],q:['Какие значения тромбоцитов, референсы и результаты повторного ОАК?']}]);

 [{id:'ag_post_dental',label:'Кровоточивость после удаления зубов (со слов)',home:'hemat',re:/после\s+удалени[а-яё]*\s+зуб[^.;\n]{0,90}(?:3|три)\s+дн[яей][^.;\n]{0,35}кровоточ/i},
 {id:'ag_cirrhosis',label:'Цирроз печени (со слов клиента)',home:'gastro',dx:true,re:/цирроз[а-яё]*(?:\s+печени)?/i},
 {id:'ag_suspected_joint',label:'Не подтвердившееся подозрение на артроз',home:'ortho',re:/подозр[а-яё]*[^.;\n]{0,35}артроз[^.;\n]{0,45}не\s+подтверд/i},
 {id:'ag_fever_episode',label:'Эпизод высокой температуры неясной причины',home:'infect',re:/недел[яюи][^.;\n]{0,35}37\s*[-–]\s*38[^.;\n]{0,45}недел[яюи][^.;\n]{0,25}39\s*[-–]\s*40/i},
 {id:'ag_bruising',label:'Гематомы мягких тканей (со слов)',home:'hemat',re:/(?:спонтанн[а-яё]*|посттравматическ[а-яё]*)[^.;\n]{0,55}гематом[а-яё]*/i},
 {id:'ag_urine_function',label:'Затруднение мочеиспускания после полового акта',home:'urin',re:/после\s+полового\s+акта[^.;\n]{0,85}не\s+мог[^.;\n]{0,35}(?:сходить\s+в\s+туалет|помочиться)/i},
 {id:'ag_viral_igg',label:'Инфекционные IgG (со слов)',home:'infect',re:/(?:igg|иммуноглобулин[а-яё]*\s*g)[^.;\n]{0,40}(?:эпштейн|цитомегал|токсоплазм)/i},
 {id:'ag_unknown_hepatitis',label:'Гепатит неуточнённого типа (со слов)',home:'infect',re:/гепатит[^.;\n]{0,20}тип\s+неизвестен/i},
 {id:'ag_gum_bleeding',label:'Кровоточивость десен при чистке зубов',home:'hemat',re:/деснев[а-яё]*\s+кровотечени[^.;\n]{0,40}чист[а-яё]*\s+зуб|ни\s+одн[а-яё]*\s+чист[а-яё]*\s+зуб[а-яё]*[^.;\n]{0,30}без\s+кров/i},
 {id:'ag_lupus_anticoagulant',label:'Волчаночный антикоагулянт (результат анализа)',home:'rheum',re:/волчаночн[а-яё]*\s+антикоагулянт/i}].forEach(function(s){s.sig='unexpl';copy.SPECS.push(s);});
 copy.SPECS=copy.SPECS.map(explicitUnitSpec).map(exactDiagnosisSpec);
 copy.strictFormAssertions=true;copy.preserveNamedCaps=true;
 Object.keys(copy.NOSO).forEach(function(name){var n=copy.NOSO[name];if(!n.forms)return;copy.NOSO[name]=Object.assign({},n,{forms:n.forms.map(function(f){return ['желудочковая тахикардия','содружественное косоглазие'].indexOf(f.name)>=0?Object.assign({},f,{wordBoundary:true}):f;})});});
 Object.keys(copy.NOSO).forEach(function(name){var n=copy.NOSO[name];if(!n.forms)return;copy.NOSO[name]=Object.assign({},n,{forms:n.forms.map(function(f){return /двустворчатый аортальный клапан/.test(f.name)?Object.assign({},f,{term:new RegExp('(?:'+f.term.source+')|бикуспидальн[а-яё]*\\s+аортальн[а-яё]*\\s+клапан[а-яё]*|аортальн[а-яё]*\\s+клапан[а-яё]*\\s+бикуспидальн[а-яё]*','i')}):f;})});});
 var allergyN='лекарственная или пищевая аллергия';
 if(copy.NOSO[allergyN])copy.NOSO[allergyN]=Object.assign({},copy.NOSO[allergyN],{forms:(copy.NOSO[allergyN].forms||[]).map(function(f){return f.name==='лекарственная аллергия'?Object.assign({},f,{term:new RegExp('(?:'+f.term.source+')|нпвс','i'),tests2:[]}):f;})});
 if(copy.NOSO['артроз']){copy.NOSO['артроз']=Object.assign({},copy.NOSO['артроз'],{forms:(copy.NOSO['артроз'].forms||[]).map(function(f){return f.name==='гонартроз'?Object.assign({},f,{term:/гонартроз|(?:остео)?артроз[^.;]{0,35}колен|колен[^.;]{0,35}(?:остео)?артроз/i}):f;})});}
 originals.push(KB);copies.push(copy);return copy;
}
function painLimitedInspiration(KB,all,Core){
 var active=all.filter(function(i){if(i.family||i.agreed&&i.agreed.tier===null)return false;var s=Core.evidenceState(i);return s.s1.keep&&s.s2.keep;});
 function units(i){return (i.units||[{t:[i.text]}]).map(function(u){return norm(u.t.join(' · '));});}
 function bound(t){return /боль(?!ш)|болев|болит|болят|колет|колющ/.test(t)&&/вз?дох|полной\s+грудью/.test(t);}
 var breath=active.filter(function(i){return i.id==='dysp_insp';}),pain=active.filter(function(i){return i.id==='chest_pain';});
 if(!breath.length||!pain.length||!breath.every(function(i){return units(i).every(bound);})||!pain.every(function(i){return /колющ/.test(norm(i.text))&&units(i).every(bound);}))return;
 var signals={dysp_insp:true};KB.COMPLEXES.filter(function(c){return c.dir==='pulmo';}).forEach(function(c){c.members.forEach(function(m){if(['chest_pain','smoking','occup','lab_rbc_up'].indexOf(m.id)<0)signals[m.id]=true;});});
 var independent=active.some(function(i){if(i.id==='dysp_insp'||i.id==='chest_pain')return false;return signals[i.id]||i.spec.home==='pulmo'&&(i.spec.dx||i.spec.op||/^op_/.test(i.id)||i.spec.sig==='flag'||i.spec.sig==='unexpl');});
 if(independent)return;
 KB.directionItemAllowed=function(i,dir){return !(dir==='pulmo'&&(i.id==='chest_pain'||i.id==='dysp_insp'));};
 KB.agreedGlobal.push('pain-limited-inspiration-review-only');
}
// Evidence qualifies the TB-specific protocol; nonspecific symptoms still have a doubtful profile.
function tuberculosisPolicy(KB,all,Core){
 var active=all.filter(function(i){if(i.family)return false;var e=Core.evidenceState(i);return e.s1.keep&&e.s2.keep;});
 var diagnosis=active.some(function(i){return i.id==='dx_tb'&&Core.readContext(i).namedEligible;});
 var contact=active.some(function(i){return i.id==='tb_contact';});
 var positiveTest=active.some(function(i){return i.id==='syn_dx_tb'&&/вираж|гиперерг|положительн/i.test(i.text);});
 var longCough=active.some(function(i){
  if(i.id!=='cough')return false;var f=Core.readContext(i);if(!f.current||f.resolved)return false;
  var re=/(\d+)\s*(?:-?х\s*)?(дн[яей]*|недел[а-яё]*|месяц[а-яё]*)/gi,m;
  while((m=re.exec(i.text))){var n=Number(m[1]);if(/^дн/i.test(m[2])&&n>=21||/^нед/i.test(m[2])&&n>=3||/^мес/i.test(m[2])&&n>=1)return true;}
  return /три\s+недели|четыре\s+недели|более\s+месяца|больше\s+месяца|месяцами/i.test(i.text);
 });
 var systemic=active.some(function(i){return ['night_sweat','fever_now','weightloss','hemoptysis'].indexOf(i.id)>=0;});
 var strong=diagnosis||contact||positiveTest||longCough&&systemic;
 var extra='туберкулёз внелёгочной локализации (кости, суставы, мочеполовые органы)';
 var local=active.some(function(i){return i.id==='dx_tb'&&Core.readContext(i).namedEligible&&(KB.NOSO[extra].dxTerm||/a^/).test(i.text)||i.id==='fistula'&&/кост|сустав|позвоноч/i.test(i.text);});
 if(!strong){
  var name='перенесённая инфекция неясной природы (в т.ч. туберкулёз)',n=KB.NOSO[name],specific=/Диаскин|IGRA|T-SPOT|квантифер|МБТ/i;
  KB.NOSO=Object.assign({},KB.NOSO);KB.NOSO[name]=Object.assign({},n,{capTier:2,capWhy:'Только неспецифические признаки: не выше сомнительного, без автоматического специфичного обследования',tests:(n.tests||[]).filter(function(t){return !specific.test(t);}),tests2:(n.tests2||[]).filter(function(t){return !specific.test(t);})});
 }
 return {strong:strong,local:local};
}
function prepare(text,KB,prepared,Core){
 var all=[].concat.apply([],prepared.blocks.map(function(b){return b.items;})),env={text:text,KB:KB,all:all,diagnosisCache:Object.create(null),diagnosisSpecs:KB.SPECS.filter(function(s){return s.dx||s.noso;}),readContext:Core&&Core.readContext,respiratory:all.some(function(it){if(it.family||['dyspnea','dysp_exp','dysp_insp','wheeze','cough'].indexOf(it.id)<0||!it.hasCx)return false;var state=Core&&Core.evidenceState?Core.evidenceState(it):null;return state?state.s1.keep&&state.s2.keep&&state.current:!/жалоб\s+нет|не\s+беспоко/.test(it.text);})};
 env.unknown=[].concat.apply([],prepared.blocks.map(function(b){return (b.unknown||[]).map(function(t){return {block:b.id,text:t};});}));
 env.infantDerm=all.some(function(i){return !i.family&&/атопическ[^.;]{0,30}дерматит/.test(norm(i.text))&&/до\s+(?:года|1\s*года)|младенчеств/.test(norm(i.text));});
 env.currentDerm=all.some(function(i){var t=norm(i.text);return !i.family&&i.hasCx&&(/высыпан|сыпь|зуд|пятн/.test(t)||/сейчас[^.;]{0,25}(?:дерматит|экзем)/.test(t))&&!/высыпаний\s+нет|нет\s+высып|до\s+года|младенчеств/.test(t);});
 env.hcvTreatment=all.filter(function(i){return !i.family&&/гепатит[а-я]*\s*[cс](?![а-яa-z])|\bhcv\b/.test(norm(i.text))&&/лечени|лечил|пролеч|лечусь|лечен/.test(norm(i.text));}).map(function(i){return norm(i.text);}).join(' · ');
 var ids={};all.forEach(function(i){if(!i.family)ids[i.id]=true;});
 KB.agreedGlobal=[];if(ids.lab_plt_up)KB.agreedGlobal.push('83-blood-observations-general-scoring');
 if(ids.dysp_exp&&/(?:тяжело|трудно|тяжелее|труднее|не\s+могу|не\s+получается)\s+(?:полностью\s+)?вдох(?:нуть)?\s+и\s+выдох/i.test(text))KB.agreedGlobal.push('coordinated-respiratory-phases');
 if(ids.palp||ids.palp_attack||ids.palp_irreg)KB.agreedGlobal.push('palpitation-complaint-holter');
 if(Object.keys(ids).some(function(id){return /^num_(?:spin|gad|hads_[ad])_(?:dx|susp|norm)$/.test(id);}))KB.agreedGlobal.push('evaluate-existing-screening-scores');
 if(ids.bone_limb&&ids.joints&&ids.bone_pain){KB.NOSO=Object.assign({},KB.NOSO);Object.keys(KB.NOSO).forEach(function(name){if(/туберкул[её]з.*внел[её]гочн/.test(name)){KB.NOSO[name]=Object.assign({},KB.NOSO[name]);KB.NOSO[name].typical=(KB.NOSO[name].typical||[]).filter(function(id){return ['bone_limb','bone_pain','joints'].indexOf(id)<0;});}});KB.agreedGlobal.push('4-nonspecific-bone-joint-limp');}
 all.forEach(function(it){
  var units=it.units||[{t:it.texts||[it.text]}];
  if(it.spec.dx||it.spec.noso)it.assertionTexts=units.map(function(u){return diagnosisAssertion(it,u.t.join(' · '),env);});
  var choices=units.map(function(u){return classify(it,u.t.join(' · '),env);});
  // Location and trigger answers describe the same local reaction; they are not new rash episodes.
  if(it.id==='skin_irrit'&&units.every(function(u){return /насеком|месте\s+(?:укуса|контакта)/i.test(u.t.join(' '));})){
   var reaction=classify(it,units.map(function(u){return u.t.join(' ');}).join(' · '),env);
   if(reaction&&reaction.id==='86-local-bite-reaction')choices=[reaction];
  }
  if(it.notes&&it.notes.length){var base=(it.texts||[it.text]).filter(function(t){return !/^Уточнение врача:/.test(t);}).join(' · '),latest=classify(it,base+' · Уточнение врача: '+it.notes[it.notes.length-1],env);if(latest)choices=[latest];}
  if(!choices.length)return;
  if(choices.some(function(c){return !c;})){if(it.id==='hemarthrosis')choices=choices.filter(function(c){return c&&c.id==='spontaneous-hemarthrosis';});else if(it.id==='allergy')choices=choices.filter(function(c){return c&&c.tier===1;});else return;if(!choices.length)return;}
  if((it.notes||[]).some(function(n){return /ошибочн|ошибка/.test(norm(n))||['dysphagia','numb','paresis','bone_limb','speech','n_absence','chest_pain'].indexOf(it.id)>=0&&/не\s+беспоко|жалоб\s+(?:сейчас\s+)?нет|хожу\s+нормаль/.test(norm(n));})){it.agreed=decision('doctor-closed',home(it.spec.home),null,'Уточнение врача: исходная жалоба снята');return;}
  var best=choices.slice().sort(function(a,b){return (a.tier===null?9:a.tier)-(b.tier===null?9:b.tier);})[0];best.exclusive=best.tier===null||!!best.laboratoryOnly||!!it.spec.marker||(best.direction!==home(it.spec.home)&&best.id!=='54-small-nosebleed')||!!best.familyReview;
  if(best.tier===2&&!best.exclusive){it.spec=Object.assign({},it.spec,{capTier:2,capSolo:it.spec.capSolo||['67-frequent-infections','54-small-nosebleed'].indexOf(best.id)>=0,capWhy:best.why,sig:'unexpl'});}
  if(best.id==='54-small-nosebleed')best.routeOnly=true;
  it.agreed=best;it.agreedMentions=choices;
 });
 all.forEach(function(it){if(sleepTriggeredSyncope(it)&&!it.family){
  it.agreed=decision('sleep-triggered-consciousness','neuro',2,'Потеря сознания после плохого сна / недосыпания: самостоятельное основание неврологического обследования');it.agreed.exclusive=false;
 }});
 painLimitedInspiration(KB,all,Core);
 // Only the specifically discussed smoking/prolonged productive-cough context changes routing.
 var pulmonaryRoute=/курю|курени/.test(norm(text))&&/кашель[^.\n]{0,55}(?:полгода|месяц)|кашель\s+по\s+полгода/.test(norm(text))&&/хрип|свист/.test(norm(text));
 var establishedInfection=all.some(function(i){return !i.family&&i.spec.home==='infect'&&(i.spec.dx||i.spec.noso||/^ag_viral/.test(i.id));});
 if(pulmonaryRoute&&!establishedInfection)KB.agreedGlobal.push('49-pulmonary-routing');
 var tbPolicy=tuberculosisPolicy(KB,all,Core);
 KB.agreedNoso=function(name,direction){if(name==='туберкулёз внелёгочной локализации (кости, суставы, мочеполовые органы)'&&!tbPolicy.local)return false;if(name==='изменения клеточного состава крови (причина требует уточнения)'&&!ids.lab_plt_up)return false;return !(pulmonaryRoute&&!establishedInfection&&direction==='infect'&&!/диагноз[^.;\n]{0,45}(?:туберкул|вич|гепатит)|у\s+меня\s+(?:вич|гепатит|туберкул)/i.test(text));};
 KB.agreedDirections=function(dirs,blocks,clist){return directions(KB,dirs,blocks,clist,Core);};
 KB.agreedQuestions=function(blocks){var qs=[];blocks.forEach(function(b){b.items.forEach(function(it){if(it.agreed&&it.agreed.question)qs.push({type:'Уточнение',key:'agreed|'+b.id+'|'+it.id,ref:{block:b.id,item:it.id},text:it.agreed.question+'. Уточнить у клиента и оценить значимость.'});});});return qs;};
}
function directions(KB,dirs,blocks,clist,Core){
 var addedMembers=[];
 blocks.forEach(function(b){b.items.forEach(function(it){var p=it.agreed;if(!p||p.tier===null||it.family&&!p.familyReview||!it.s1.keep||!it.s2||!it.s2.keep)return;
  var d=dirs.filter(function(d){return d.id===p.direction;})[0];if(!d){d={id:p.direction,title:KB.DIRECTIONS[p.direction],tier:p.tier,score:0,tierWhy:p.why,complexes:[],members:[],role:new Map(),rbProfile:[],tests:[],named:[]};dirs.push(d);}
  if(p.tier<d.tier){d.tier=p.tier;d.tierWhy=p.why;}d.agreedBasis=(d.agreedBasis||[]).concat({ruleId:p.id,text:it.text,why:p.why,tier:p.tier,subject:it.family||p.familyReview?'relative':'patient'});
  var mm={it:it,block:b.title,atyp:false,support:false,family:false,locus:false};d.members=d.members||[];if(!d.members.some(function(m){return m.it===it;})){d.members.push(mm);addedMembers.push({direction:d.id,it:it});}if(d.role)d.role.set(it,'typ');
  var cx={def:{id:'agreed-'+p.id,dir:p.direction,title:'Основание врачебной проработки',q:p.question||''},members:[mm],hyp:[],rbCheck:[],hypDropped:[],xref:[],rb:true,tier:p.tier,tierScore:0,tierWhy:p.why,tests:[],tests2:[],blocks:[b.title],agreed:true};d.complexes.push(cx);clist.push(cx);it.s4={keep:true,why:p.why};
 });});
 // Agreed contributions may create a direction after the core study pass.
 // Apply the same configured symptom minimum to those directions as well.
 dirs.forEach(function(d){var scoped=((KB.LISTS||{}).complaintTestsByDirection||{})[d.id]||{};
  addedMembers.filter(function(member){return member.direction===d.id;}).forEach(function(mm){var it=mm.it,studies=scoped[it.id];if(!studies||it.family)return;
   var state=Core.evidenceState(it);if(!state.current||!state.s1.keep||!state.s2.keep)return;
   var assigned=(d.tests||[]).concat([].concat.apply([],(d.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));
   var missing=studies.filter(function(study){return Core.nosoTests(assigned.concat([study])).length>Core.nosoTests(assigned).length;});
   if(missing.length){d.tests=Core.nosoTests((d.tests||[]).concat(missing));d.testLines=true;addStudyReason(d,[it],missing,1,it.spec.label);}
  });
 });
 if(dirs.some(function(d){return (d.rbProfile||[]).some(function(x){return ['нейроциркуляторная астения','вегетативно-сосудистая дистония с частыми кризами и обмороками'].indexOf(x.name)>=0;});}))KB.agreedGlobal.push('vsd-nca-contribution-cap');
 return dirs.sort(function(a,b){return a.tier-b.tier||b.score-a.score;});
}
function existingScales(result,KB){
 var definitions={num_spin:{name:'SPIN',normal:18,max:68},num_gad:{name:'GAD-7',normal:4,max:21},
  num_hads_a:{name:'HADS (тревога)',normal:7,max:21},num_hads_d:{name:'HADS (депрессия)',normal:7,max:21}};
 var scores=[],items=[];
 result.blocks.forEach(function(b){b.items.forEach(function(it){
  var key=it.spec.numOf,def=definitions[key];
  if(!def||it.family||!it.s1||!it.s1.keep)return;
  var parent=KB.SPECS.filter(function(s){return s.id===key;})[0];if(!parent)return;
  (it.texts||[it.text]).forEach(function(text){
   var m=new RegExp(parent.re.source,parent.re.flags.replace(/[gy]/g,'')).exec(text);if(!m)return;
   var value=Number(m[1]);if(value<0||value>def.max)return;
   if(!scores.some(function(s){return s.scale===key&&s.value===value;}))scores.push({scale:key,name:def.name,value:value,normalMax:def.normal,max:def.max,elevated:value>def.normal});
  });
  items.push(it);
 });});
 if(!scores.length)return;
 var elevated=scores.filter(function(s){return s.elevated;}),selected=elevated.length?elevated:scores;
 var values=selected.map(function(s){return s.name.replace(/HADS \(([^)]+)\)/,'HADS-$1')+' '+s.value+' баллов';}).join('; ');
 var advice=elevated.length?'Консультация психиатра ('+values+' — выше нормы)':'Оценка в динамике ('+values+' — в пределах нормы)';
 result.psychiatricScreening={results:scores,kind:elevated.length?'consultation':'monitoring',recommendation:advice};
 function adjust(list){return (list||[]).filter(function(t){
  // Scores already supplied: act on them instead of ordering another screening battery.
  if(/^шкал[аы]\s+|^Оценка имеющихся результатов\s+/i.test(t))return false;
  return !(elevated.length&&/^(?:осмотр|консультаци[яи])\s+психиатра(?:$|\s*[(])/i.test(t));
 });}
 var psych=result.directions.filter(function(d){return d.id==='psych';})[0];
 if(!psych||psych.tier===3){result.screeningFollowup=advice;return;}
 (psych.studyRules||[]).forEach(function(rule){rule.studies=adjust(rule.studies);});
 psych.tests=adjust(psych.tests).concat(advice);psych.tests2=adjust(psych.tests2);
 (psych.named||[]).forEach(function(n){n.tests1=adjust(n.tests1);n.tests2=adjust(n.tests2);});
 addStudyReason(psych,items,[advice],1,'Действие по имеющимся баллам психиатрических шкал');
}

function addStudyReason(direction, items, studies, line, reason) {
 (direction.studyRules || (direction.studyRules=[])).push({studies:studies.slice(), line:line, reason:reason,
  profile:null, points:[], records:items.map(function(it){return it.recordId;}).filter(Boolean)});
}
function examinationRouting(result,Core,KB){
 var sleepItems=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(it){return sleepTriggeredSyncope(it)&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var neuro=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if(neuro&&sleepItems.length){var eeg='ЭЭГ с депривацией сна';neuro.tests=Core.nosoTests((neuro.tests||[]).concat(eeg));neuro.testLines=true;addStudyReason(neuro,sleepItems,[eeg],1,'Потеря сознания после плохого сна / недосыпания — согласованное показание');}

 var allergy=result.directions.filter(function(d){return d.id==='allergy';})[0];
 if(allergy&&allergy.tier===1&&((allergy.agreedBasis||[]).some(function(b){return b.ruleId==='53-named-allergy';})||(allergy.named||[]).some(function(n){return (n.forms||[]).indexOf('лекарственная аллергия')>=0;}))){
  var existing=(allergy.tests||[]).concat(allergy.tests2||[],[].concat.apply([],(allergy.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);}))); 
  var drug=result.blocks.some(function(b){return b.items.some(function(i){return !i.family&&i.id==='allergy'&&i.s1&&i.s1.keep&&/лекарств|медикамент|антибиотик|препарат|нпвс/i.test(i.text);});})||(allergy.named||[]).some(function(n){return (n.forms||[]).indexOf('лекарственная аллергия')>=0;});
  var otherAllergy=result.blocks.some(function(b){return b.items.some(function(i){return !i.family&&!i.dupOf&&i.s1&&i.s1.keep&&['allergy','dxn107','dxn108','dxn95'].indexOf(i.id)>=0&&!/лекарств|медикамент|антибиотик|препарат|нпвс/i.test(i.text);});});
  if(drug&&!otherAllergy)allergy.tests=(allergy.tests||[]).filter(function(t){return !/IgE|кожн[а-яё]*\s+проб|аллергопробы/i.test(t);});
  if(!existing.length||drug){
   var first=(allergy.tests||[]).concat([].concat.apply([],(allergy.named||[]).map(function(n){return n.tests1||[];})));
   if(!first.some(function(t){return /^осмотр аллерголога/i.test(t);}))allergy.tests=(allergy.tests||[]).concat('осмотр аллерголога');
   addStudyReason(allergy,(allergy.members||[]).map(function(m){return m.it;}).filter(function(it){return it.id==='allergy'||it.agreed&&it.agreed.id==='53-named-allergy';}),['осмотр аллерголога'],1,'Аллергологический минимум');
   allergy.testLines=true;
  }
  if(!existing.length||drug){
   result.questions.push({type:'Уточнение',key:'allergy-reaction-details',text:'Уточнить препарат или иной предполагаемый аллерген, проявления, время появления и тяжесть реакции. Конкретные кожные и лабораторные пробы — по решению аллерголога. Уточнить у клиента и оценить значимость.'});
  }
 }
 var active=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return !i.family&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep&&!(i.agreed&&(i.agreed.absorbedBy||i.agreed.reviewOnly));});
 var palp=active.some(function(i){return ['palp','palp_irreg','palp_attack'].indexOf(i.id)>=0;});
 var cardio=result.directions.filter(function(d){return d.id==='cardio';})[0];
 if(palp&&cardio)result.directions.forEach(function(d){if(d.id==='cardio')return;
  // Move only the complaint-bound addition. Other disease-specific Holter indications stay intact.
  if((d.tests||[]).indexOf('Холтер-ЭКГ')<0)return;
  d.tests=d.tests.filter(function(t){return t!=='Холтер-ЭКГ';});
  d.testRefs=(d.testRefs||[]).concat({direction:'cardio',test:'Холтер-ЭКГ',title:'Кардиология'});
 });
 var skin=result.directions.filter(function(d){return d.id==='derm'&&d.tier<3;})[0];
 if(skin&&active.some(function(i){return i.id==='skin_irrit';})){
  var skinFirst=((KB.NOSO||{})['хронический дерматит']||{}).tests||[];
  skin.tests=(skin.tests||[]).concat(skinFirst);
  if(Core)skin.tests=Core.nosoTests(skin.tests);
  addStudyReason(skin,active.filter(function(i){return i.id==='skin_irrit';}),skinFirst,1,'Минимум осмотра кожного проявления');
 }
 var h=result.directions.filter(function(d){return d.id==='hemat';})[0];
 if(h&&h.tier<3&&active.some(function(i){return i.agreed&&i.agreed.id==='67-frequent-infections';})){
  h.tests=(h.tests||[]).concat('ОАК');
  if(Core)h.tests=Core.nosoTests(h.tests);
  addStudyReason(h,active.filter(function(i){return i.agreed&&i.agreed.id==='67-frequent-infections';}),['ОАК'],1,'Минимум при гематологической проработке частых инфекций');
 }
 var thrombophilia=[].concat.apply([],result.blocks.map(function(b){return b.items;})).some(function(i){return i.agreed&&/^thrombophilia-(?:own|family)$/.test(i.agreed.id)&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep;});
 if(h&&thrombophilia){addStudyReason(h,[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return i.agreed&&/^thrombophilia-(?:own|family)$/.test(i.agreed.id);}),['Анализ крови при тромбофилии','коагулограмма: АЧТВ, ПВ (МНО), фибриноген'],1,'Тромбофилия');h.tests=(h.tests||[]).concat('Анализ крови при тромбофилии','коагулограмма: АЧТВ, ПВ (МНО), фибриноген');if(Core)h.tests=Core.nosoTests(h.tests);h.testLines=true;}
 var bruising=active.some(function(i){return i.id==='bruising'||i.id==='ag_bruising';});
 var hemarthrosis=active.some(function(i){if(i.id!=='hemarthrosis')return false;return (i.units||[{t:[i.text]}]).some(function(u){var t=(u.t||[]).join(' · '),exclude=KB&&KB.LISTS&&KB.LISTS.onceUnless&&KB.LISTS.onceUnless.hemarthrosis;return (!exclude||!exclude.test(t))&&!/^(?:возможно|подозрение\s+на)\s+гемартроз/i.test(t.trim());});});
 if(h&&(bruising||hemarthrosis)){
  var namedFirst=[].concat.apply([],(h.named||[]).map(function(n){return n.tests1||[];}));
  var minimum=['коагулограмма: АЧТВ, ПВ (МНО), фибриноген','агрегатограмма','ОАК'];
  addStudyReason(h,active.filter(function(i){return ['bruising','ag_bruising','hemarthrosis'].indexOf(i.id)>=0;}),minimum,1,'Гематологический минимум');
  minimum.forEach(function(t){if(!Core||Core.nosoTests(namedFirst.concat([t])).length>Core.nosoTests(namedFirst).length)h.tests=(h.tests||[]).concat(t);});
  h.tests=Core?Core.nosoTests(h.tests):h.tests;h.testLines=true;
  if(hemarthrosis){
   var second=['активность факторов свёртывания VIII, IX','протеины C и S','исследование на болезнь Виллебранда (фактор Виллебранда: антиген и активность)'];
   addStudyReason(h,active.filter(function(i){return i.id==='hemarthrosis';}),second,2,'Гемартроз');
   var assigned=(h.tests||[]).concat(namedFirst, [].concat.apply([],(h.named||[]).map(function(n){return n.tests2||[];})));
   h.tests2=(h.tests2||[]).concat(second.filter(function(t){return !Core||Core.nosoTests(assigned.concat([t])).length>Core.nosoTests(assigned).length;}));
   if(Core)h.tests2=Core.nosoTests(h.tests2);
  }
 }
 if(h&&h.tier===1&&active.some(function(i){return i.id==='lab_any';})){
  addStudyReason(h,active.filter(function(i){return i.id==='lab_any';}),['ОАК с лейкоцитарной формулой и тромбоцитами'],1,'Уточнение изменения анализа крови');
  var all=(h.tests||[]).concat.apply(h.tests||[],(h.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);}));
  if(!all.some(function(t){return /ОАК.*формул.*тромбоцит/i.test(t);})){h.tests=(h.tests||[]).filter(function(t){return !/^ОАК$/i.test(t);}).concat('ОАК с лейкоцитарной формулой и тромбоцитами');}
 }
 if(active.some(function(i){return i.id==='lab_any';})){
  if(!result.questions.some(function(q){return q.key==='hemat-previous-blood-results';}))result.questions.push({type:'Уточнение',key:'hemat-previous-blood-results',text:'Уточнить прежние результаты анализа крови: какие показатели изменены, значения, референсы и даты. Уточнить у клиента и оценить значимость.'});
 }
}
function specialtyStudyRouting(result,Core){
 var cardiac=result.directions.filter(function(d){return d.id==='cardio';})[0];if(!cardiac)return;
 function belongs(study){return /холтер|(?:^|[^а-яё])экг|ортостатическ|тилт-тест/i.test(study);}
 result.directions.forEach(function(d){if(d===cardiac)return;var first=[],second=[];
  function move(list,line){return (list||[]).filter(function(study){if(!belongs(study))return true;(line===1?first:second).push(study);return false;});}
  d.tests=move(d.tests,1);if(d.tests2)d.tests2=move(d.tests2,2);
  (d.named||[]).forEach(function(n){n.tests1=move(n.tests1,1);n.tests2=move(n.tests2,2);});
  if(!first.length&&!second.length)return;
  (d.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(function(study){return !belongs(study);});});
  var items=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return ['syncope','n_seiz','n_absence','presyncope'].indexOf(it.id)>=0;});
  var namedFirst=[].concat.apply([],(cardiac.named||[]).map(function(n){return n.tests1||[];}));
  first=first.filter(function(study){return Core.nosoTests(namedFirst.concat([study])).length>Core.nosoTests(namedFirst).length;});
  cardiac.tests=Core.nosoTests((cardiac.tests||[]).concat(first));
  var assigned=cardiac.tests.concat(namedFirst,[].concat.apply([],(cardiac.named||[]).map(function(n){return n.tests2||[];})));
  second=second.filter(function(study){return Core.nosoTests(assigned.concat([study])).length>Core.nosoTests(assigned).length;});
  cardiac.tests2=Core.nosoTests((cardiac.tests2||[]).concat(second));cardiac.testLines=true;
  if(first.length)addStudyReason(cardiac,items,first,1,'Кардиологическая оценка при дифференциальной диагностике потери сознания / приступов');
  if(second.length)addStudyReason(cardiac,items,second,2,'Дополнительная кардиологическая оценка потери сознания / приступов');
 });
}
function neurologicalStudyRouting(result,Core){
 var neuro=result.directions.filter(function(d){return d.id==='neuro';})[0];if(!neuro)return;
 var assigned=(neuro.tests||[]).concat([].concat.apply([],(neuro.named||[]).map(function(n){return n.tests1||[];})));
 function belongs(study){return /^(?:ЭНМГ|ЭМГ|осмотр\s+невролога)(?:$|\s|\()/i.test(study)||/^МРТ.*позвоночник/i.test(study)&&Core.nosoTests(assigned.concat([study])).length===Core.nosoTests(assigned).length;}
 result.directions.forEach(function(d){if(d===neuro)return;var first=[],second=[];
  function move(list,line){return (list||[]).filter(function(study){if(!belongs(study))return true;(line===1?first:second).push(study);return false;});}
  d.tests=move(d.tests,1);if(d.tests2)d.tests2=move(d.tests2,2);(d.named||[]).forEach(function(n){n.tests1=move(n.tests1,1);n.tests2=move(n.tests2,2);});
  if(!first.length&&!second.length)return;
  (d.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(function(study){return !belongs(study);});});
  neuro.tests=Core.nosoTests((neuro.tests||[]).concat(first));neuro.tests2=Core.nosoTests((neuro.tests2||[]).concat(second));neuro.testLines=true;
  var items=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return ['dx_disc','lbp','neck_pain','numb','paresis','weak_muscle'].indexOf(it.id)>=0;});
  if(first.length)addStudyReason(neuro,items,first,1,'Неврологическое обследование корешковых / нервно-мышечных жалоб');if(second.length)addStudyReason(neuro,items,second,2,'Дополнительное неврологическое обследование');
 });
}
function recommendationPolicy(result,Core){
 var forbidden=/химико[-\s]?токсиколог|(?:^|[^а-яё])хти(?:$|[^а-яё])|ларингоскоп|(?:^|[^a-zа-яё])ipss(?![a-zа-яё])|пикфлоу|peak[-\s]*flow/i;
 function allowed(list){return (list||[]).filter(function(study){return !forbidden.test(study);});}
 (result.complexes||[]).forEach(function(c){c.tests=allowed(c.tests);if(c.tests2)c.tests2=allowed(c.tests2);if(c.def)c.def=Object.assign({},c.def,{tests:allowed(c.def.tests),tests2:allowed(c.def.tests2)});});
 result.directions.forEach(function(d){d.tests=allowed(d.tests);if(d.tests2)d.tests2=allowed(d.tests2);(d.named||[]).forEach(function(n){n.tests1=allowed(n.tests1);n.tests2=allowed(n.tests2);});(d.studyRules||[]).forEach(function(rule){rule.studies=allowed(rule.studies);});});
 var related=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(it){return !it.family&&it.id==='substance'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var psych=result.directions.filter(function(d){return d.id==='psych';})[0];
 if(psych&&related.length){var named=[].concat.apply([],(psych.named||[]).map(function(n){return n.tests1||[];})),visit='осмотр нарколога';if(Core.nosoTests(named.concat([visit])).length>Core.nosoTests(named).length)psych.tests=Core.nosoTests((psych.tests||[]).concat(visit));addStudyReason(psych,related,[visit],1,'Указано употребление психоактивных веществ / зависимость');}
}
function enrich(result,Core,KB){existingScales(result,KB);examinationRouting(result,Core,KB);specialtyStudyRouting(result,Core);neurologicalStudyRouting(result,Core);recommendationPolicy(result,Core);
 result.blocks.forEach(function(b){var photo=b.items.filter(function(i){return i.id==='photopsia'&&!i.family;})[0],mushki=b.items.filter(function(i){return i.id==='floaters'&&!i.family;})[0];if(!photo||!mushki||!(mushki.texts||[]).some(function(t){return /мушк|мошк/i.test(t)&&(photo.texts||[]).indexOf(t)>=0;}))return;result.questions.push({type:'Уточнение',key:'visual-phenomena|'+b.id,ref:{block:b.id,item:mushki.id},text:'Уточнить характер зрительных явлений: вспышки света, плавающие мушки или оба проявления. Уточнить у клиента и оценить значимость.'});});
 result.blocks.forEach(function(b){b.items.forEach(function(i){if(i.id!=='dysp_insp'||i.family||!/боль|болев/i.test(i.text))return;var key='inspiration-with-pain|'+b.id+'|'+i.id;if(!result.questions.some(function(q){return q.key===key;}))result.questions.push({type:'Уточнение',key:key,ref:{block:b.id,item:i.id},text:'Уточнить характер затруднения вдоха, его повторяемость и связь с болью в груди. Уточнить у клиента и оценить значимость.'});});});
 (result.structured&&result.structured.records||[]).forEach(function(r){var item;result.blocks.some(function(b){return b.items.some(function(i){if(i.recordId===r.id){item=i;return true;}});});
  if(!item)return;
  if(item.spec.dx||item.spec.noso)r.diagnosisStatus={status:diagnosisStatus(item.assertionTexts?item.assertionTexts.join(' · '):r.original,item.spec),note:'Статус по тексту клиента, без независимой проверки документов'};
  if(item.agreed){r.reviewPriority=item.agreed;r.reviewPriority.evidence=r.source;
   if(item.agreed.familyReview)r.subject='relative';
   if(item.agreed.laboratoryOnly){r.label='Гепатит C со слов клиента';r.diagnosisStatus={status:'reported-from-marker',note:'Указан результат анализа; активная инфекция отдельно не подтверждена'};}
   else if(!item.spec.dx&&!item.spec.noso)r.diagnosisStatus={status:'laboratory-or-symptom-reported',note:'Статус по тексту, без независимой проверки документов'};
  }
 });
 (result.structured&&result.structured.records||[]).forEach(function(r){
  if(r.conceptId==='joints'&&(r.units||[]).some(function(u){return /горяч[\s\S]{0,90}бывало|бывало[\s\S]{0,90}горяч/i.test(u.text);})){r.context.frequency='recurring';r.context.facts.recurring=true;r.context.facts.many=true;}
  if(['joints','bone_pain','bone_limb'].indexOf(r.conceptId)<0)return;
  var facts=[];(r.units||[]).forEach(function(u){var t=norm(u.text),src=[].concat.apply([],u.source||[]);['колено','плечо'].forEach(function(site){var re=site==='колено'?/колен/:/плеч/;if(!re.test(t))return;if(/бол/.test(t))facts.push({site:site,feature:'боль',source:src});if(/отек|припух/.test(t))facts.push({site:site,feature:'припухлость',source:src});});});
  if(facts.length)r.localizedFacts=facts;
 });
}
var api={apply:apply,prepare:prepare,enrich:enrich,classify:classify};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AgreedRules=api;
})(typeof window!=='undefined'?window:globalThis);
