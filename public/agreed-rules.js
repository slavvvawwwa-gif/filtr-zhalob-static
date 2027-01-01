/* Context corrections and explicit review priorities (answers 1–87). Corrections affect their own evidence;
 * ordinary observations use the general clinical scorer. Explicit priorities route evidence for physician review;
 * they never establish a diagnosis or a statutory fitness category. V1 does not load this module. */
(function(root){
'use strict';
var episodeBindings=typeof module!=='undefined'&&module.exports?require('./episode-bindings'):root.EpisodeBindings;
var studyAnatomy=typeof module!=='undefined'&&module.exports?require('./study-anatomy'):root.StudyAnatomy;
var markerSpecs=typeof module!=='undefined'&&module.exports?require('./agreed-markers'):root.AgreedMarkers;
var questionTemplate=typeof module!=='undefined'&&module.exports?require('./data/questionnaire'):root.QuestionnaireSchema;
var questionLabels=(questionTemplate||[]).map(function(r){return norm(r.label);}).filter(function(t,i,a){return t.length>=7&&a.indexOf(t)===i;});
var originals=[],copies=[],baseNosologies=[];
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
 if(s.id==='dx_heart')return Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|бикуспидальн[а-яё]*\\s+аортальн[а-яё]*\\s+клапан[а-яё]*|аортальн[а-яё]*\\s+клапан[а-яё]*\\s+бикуспидальн[а-яё]*|порок[^.;·\\n]{0,45}(?:закрыл[а-яё]*|закрыт[а-яё]*)','i')});
 if(s.id==='dxn65'){
  var src=s.re.source.replace(/(фибром|лейомиом|остеом|хондром|гемангиом|лимфангиом)\[а-яё\]\*/g,function(_,root){return root+'(?:а|ы|е|у|ой|ою|ам|ами|ах|н[а-яё]*|атоз[а-яё]*)?(?![а-яё])';});
  return Object.assign({},s,{re:new RegExp(src,s.re.flags)});
 }
 if(s.id==='dxn1')return Object.assign({},s,{re:new RegExp('(?:'+s.re.source+')|(^|[^а-яё])(?:наджелудочков[а-яё]*|суправентрикулярн[а-яё]*|желудочков[а-яё]*)\\s+тахикарди[а-яё]*',s.re.flags)});
 return s;
}
function diagnosisStatus(text,spec){
 var t=norm(text),scope=t;
 if(spec&&spec.re){var own=new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,''));var parts=t.split(/[.;·]/);var selected=parts.filter(function(p){return own.test(p)||/диагноз|подтвержд|установлен/.test(p);});
  // QuestionStar sometimes exports a selected diagnosis and its standalone «Не помню» answer
  // as adjacent source rows, merged into one recognition unit. Keep that uncertainty attached
  // to the immediately preceding diagnosis option, without treating a later narrative «не помню дату» as negation.
  var adjacentUncertainty=parts.some(function(p,i){return own.test(p)&&i+1<parts.length&&/^\s*(?:не\s+знаю|не\s+помню|не\s+уверен[а]?)\s*$/.test(parts[i+1]);});
  if(adjacentUncertainty)return 'unconfirmed-in-text';
  if(selected.length)scope=selected.join(' · ');
 }
 if(/не\s+подтвержд|не\s+подтверд|нет\s+подтвержд|не\s+установлен|исключ[её]н|исключили|сняли\s+диагноз|диагноз\s+снят|(?:подозр|предполож|вроде|кажется|возможн|не\s+уверен|якобы|точно\s+не\s+знаю)|похож[а-яё]*\s+на\s+(?:себоре|дерматит|экзем|псориаз|диагноз)/.test(scope))return 'unconfirmed-in-text';
 return /установлен|подтвержден|по\s+анализ|в\s+документ|(?:установил|подтвердил|поставил)[а-я]*\s+врач|врач[^.;]{0,45}(?:установил|подтвердил|поставил|диагноз|диагностировал)/.test(t)?'confirmed-in-text':'reported';
}
function norm(s){return String(s||'').toLowerCase().replace(/ё/g,'е');}
// Keep the answer's own free-text continuation available to rules that disambiguate
// a selected questionnaire option. `nearbyText` is scoped to that source question,
// so it cannot borrow an explanation from a different answer.
function sourceAnswerContext(it){
 var seen={},out=[];
 (it&&it.units||[]).forEach(function(unit){(unit.spans||[]).forEach(function(span){
  var source=span&&span.source;while(Array.isArray(source)&&source.length)source=source[0];
  var value=source&&source.nearbyText;if(typeof value==='string'&&value.trim()&&!seen[value]){seen[value]=true;out.push(value);}
 });});
 return out.join(' · ');
}
function sourcePromptContext(it){
 var seen={},out=[];
 (it&&it.units||[]).forEach(function(unit){(unit.spans||[]).forEach(function(span){
  var source=span&&span.source;while(Array.isArray(source)&&source.length)source=source[0];
  var value=source&&source.questionPrompt;if(typeof value==='string'&&value.trim()&&!seen[value]){seen[value]=true;out.push(value);}
 });});
 return out.join(' · ');
}
// A pain symptom may be shared between Cardio and Pulmo, but pleuritic or
// movement-provoked pain alone is not an independent lower-airway complaint.
// Keep it in its home evaluation and request clarification of breathing linkage.
function chestPainNeedsPulmoClarification(it,all,readContext){
 if(!it||it.id!=='chest_pain')return false;
 var t=norm(it.text||'');
 var pleuriticOrMechanical=/(?:усилива[а-яё]*\s+при\s+(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*|движени[а-яё]*\s+туловищ)|(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)[^.;·\n]{0,45}усилива[а-яё]*)/i.test(t);
 if(!pleuriticOrMechanical||/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·\n]{0,45}(?:при\s+)?(?:физическ[а-яё]*\s+)?(?:нагрузк|ходьб|бег|лестниц)/i.test(t))return false;
 var hasIndependentAirway=(all||[]).some(function(other){
  if(other===it||other.family||['dyspnea','dysp_exp','wheeze','cough','sputum','hemoptysis','chest_tight','dx_asthma','dx_copd','dx_sarc'].indexOf(other.id)<0)return false;
  var facts=readContext?readContext(other):null;if(facts&&(!facts.current||facts.resolved))return false;
  return true;
 });
 return !hasIndependentAirway;
}
// Owner-defined contexts: current symmetric pitting leg edema improving overnight gets renal screening;
// face-and-leg edema also routes renal, and that combined pattern is not a vascular-only profile.
function currentEdemaItems(items,readContext){
 return (items||[]).filter(function(it){if(!it||it.family||it.id!=='edema')return false;var c=readContext&&readContext(it);return !c||typeof c.current!=='boolean'||c.current&&!c.resolved;});
}
function renalEdemaPattern(items){
 var texts=(items||[]).map(function(it){return norm((it.texts||[it.text||'']).join(' · '));});
 var legs=/(?:ног[а-яё]*|нижн[а-яё]*\s+конечн[а-яё]*|голен[а-яё]*|икр[а-яё]*)/i,face=/(?:лиц[а-яё]*|век[а-яё]*|под\s+глазами)/i,sym=/симметр/i,rapid=/быстро\s+(?:появ|возник|исчез|проход)[а-яё]*/i,overnight=/(?:уменьша[а-яё]*|проход[а-яё]*)[^.;·]{0,40}(?:за\s+ноч|к\s+утру)|по\s+утрам[^.;·]{0,40}(?:лиц|век)/i,pitting=/(?:сдавлив[а-яё]*[^.;·]{0,50}(?:смещ|ямк|вдавл)|ямк[а-яё]*\s+(?:при\s+)?надавлив)/i;
 var faceLegRenal=texts.some(function(t){return legs.test(t)&&face.test(t)&&(sym.test(t)||rapid.test(t)||/(?:утр[а-яё]*[^.;·]{0,50}вечер|вечер[^.;·]{0,50}утр)/i.test(t));}),faceLeg=texts.some(function(t){return legs.test(t)&&face.test(t);}),renal=faceLegRenal||texts.some(function(t){return legs.test(t)&&pitting.test(t)&&sym.test(t)&&overnight.test(t);});
 return {renal:renal,faceLeg:faceLeg};
}
function childhood(t){var age=/в\s+(?:возрасте\s+)?(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*лет/.exec(t);return /в\s+детстве/.test(t)||!!(age&&Number(age[2]||age[1])<18);}
function home(id){return {urin:'urol',maxfac:'dent'}[id]||id;}
function decision(id,dir,tier,why,question){return {id:id,direction:dir,tier:tier,why:why,question:question||null,exclusive:true,basis:'agreed-physician-review'};}
var enzyme='(?:алт|аст|alt|ast)',enzymeEdge='(?![а-яёa-z0-9])';
var urineFrequencyStatement=/^(?![\s\S]*(?:не\s+(?:10|более\s+10)|(?:7|6)\s*[-–]\s*8(?!\s*(?:лет|год|месяц))|(?:из-за|потому\s+что|когда)\s+[^.;·\n]{0,30}(?:много\s+пью|пью\s+много)))[\s\S]*(?:(?:мочеиспускан[а-яё]*|мочусь|писаю|хожу\s+(?:в\s+)?туалет|по\s+маленькому)[^.;·\n]{0,55}(?:(?:более|больше|свыше|>)\s*10|1[1-9]|[2-9]\d)\s*(?:раз|в\s+сут|в\s+день)|(?:более|больше|свыше|>)\s*10\s*(?:раз\s*)?(?:в\s+(?:сутки|день)\s*)?[^.;·\n]{0,35}(?:мочеиспуск|мочусь|писаю|туалет))/i;
var transaminaseElevation=new RegExp('(?:^|[^а-яёa-z0-9])(?:повыш[а-яё]*|увеличен[а-яё]*|высок[а-яё]*)\\s+(?:(?:уровень|показател[а-яё]*|значени[а-яё]*|активност[а-яё]*|фермент[а-яё]*)\\s+){0,2}'+enzyme+enzymeEdge+'|(?:^|[^а-яёa-z0-9])'+enzyme+'(?:\\s*(?:и|/|,)\\s*'+enzyme+')?\\s*(?:[-—:=]\\s*)?(?:повыш[а-яё]*|увеличен[а-яё]*|выше\\s+нормы)','i');
function specifiedBiochemistry(t){return /(?:^|[^а-яёa-z0-9])(?:алт|аст|alt|ast)(?![а-яёa-z0-9])|билирубин|х[оа]ле[сз][тси]?ерин/.test(t)&&!/эритроцит|тромбоцит|лейкоцит|лимфоцит|нейтрофил|моноцит|монцит|гемоглобин|цитопени|если\s+(?:будет|окажется|станет)/.test(t);}
function numericTransaminaseElevation(t){if(/(?:не\s+повыш|не\s+увелич|в\s+норме|нормальн[а-яё]*\s+(?:алт|аст|alt|ast))/.test(t))return false;var re=/(?:^|[^а-яёa-z0-9])(алт|аст|alt|ast)(?![а-яёa-z0-9])\s*(?:[-—:=]\s*)?(\d+(?:[.,]\d+)?)/gi,m;while((m=re.exec(t))){var value=Number(m[2].replace(',','.'));if((/^алт$|^alt$/i.test(m[1])&&value>60)||(/^аст$|^ast$/i.test(m[1])&&value>60))return true;}return false;}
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
 if(it.id==='dx_cns'&&/(?:за|для)\s+прививк[а-яё]*\s+от\s+клещев[а-яё]*\s+энцефалит/i.test(norm(source)))return '';
 // Exported questionnaires sometimes split a short assertion qualifier and
 // the diagnosis into adjacent recognized fragments. Carry only an immediately
 // preceding suspicion phrase from the same source span into this assertion.
 if(env.text&&it.units&&it.spec&&(it.spec.dx||it.spec.noso)&&!/(?:подозр|предполож|вроде|кажется|возможн|не\s+увер)/i.test(source)){
  var unit=it.units.filter(function(u){return u.t.join(' · ')===source;})[0],src=unit&&unit.spans&&unit.spans[0]&&unit.spans[0].source;
  while(Array.isArray(src)&&src.length)src=src[0];
  if(src&&typeof src.start==='number'){
   var before=env.text.slice(Math.max(0,src.start-100),src.start).split(/[\n.;·]/).pop();
   var qualifier=/(?:^|\s)((?:предполож[а-яё]*|подозр[а-яё]*|вроде|кажется|возможн[а-яё]*|не\s+уверен[а-яё]*)[^.;·\n]{0,35})\s*$/i.exec(before);
   if(qualifier)source=qualifier[1].trim()+' '+source.charAt(0).toLowerCase()+source.slice(1);
  }
 }
 if(!env.KB||!(it.spec.dx||it.spec.noso)||!/подозр|не\s+обслед|не\s+сдавал|не\s+подтвер|исключ|не\s+установ/.test(norm(source)))return source;
 var parts=source.split(/(?<!\d)[,;·](?!\d)|(?<!\d)\.(?!\d)|\s+(?:и|а|но)\s+(?=(?:у\s+(?:меня|мам|отц|пап|брат|сестр))|на\s+)/i).filter(function(p){return p.trim();});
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
function bloodPressureEvidence(it,env){var relevant=['bp','dx_htn','num_bp','num_bp_dx','num_bp_susp'],items=(env&&env.all||[]).filter(function(other){return !other.family&&relevant.indexOf(other.id)>=0;}),parts=[];if(it&&!items.some(function(other){return other===it;}))items.push(it);items.forEach(function(other){parts.push(other.text||'');(other.units||[]).forEach(function(u){parts.push((u.t||[]).join(' '));});});return norm(parts.join(' · '));}
function exactQuestionNo(answer){var value=norm(answer).replace(/[·•|]/g,' ').replace(/[,:;]+/g,' ').replace(/\s+/g,' ').trim();return /^(?:нет|нету|не\s+характерно|не\s+было|не\s+бывает|не\s+беспокоит|не\s+отмечаю)[.!?]*$/.test(value);}
function exactQuestionUncertain(answer){var value=norm(answer).replace(/[·•|]/g,' ').replace(/[,:;]+/g,' ').replace(/\s+/g,' ').trim();return /^(?:не\s+знаю|не\s+помню|не\s+уверен[а]?|затрудняюсь\s+ответить|не\s+могу\s+сказать)(?:[.!?]|\s|$)/.test(value);}
function adjacentQuestionState(raw,offset,quote){var tail=raw.slice(offset);if(/[·•|]\s*$/.test(quote||'')){tail=tail.replace(/^\s*/,'');}else{if(!/^\s*[·•|]/.test(tail))return null;tail=tail.replace(/^\s*[·•|]\s*/,'');}var answer=tail.split(/\s*[·•|]\s*/)[0];return exactQuestionNo(answer)?'negative':exactQuestionUncertain(answer)?'uncertain':null;}
function questionnaireUnitState(it,unit,KB){
 var relevant=[];if(!KB||!Array.isArray(KB.questionnaireSchema)||!Array.isArray(KB.questionRanges))return false;
 (unit.spans||[]).forEach(function(span){
  var src=span&&span.source;while(Array.isArray(src)&&src.length)src=src[0];if(!src||!src.questionId||typeof src.start!=='number'||typeof src.end!=='number')return;
  var range=KB.questionRanges.filter(function(r){return r.row&&r.row.question_id===src.questionId&&src.start>=r.start&&src.start<r.end;})[0];if(!range)return;
  var rows=KB.questionnaireSchema.filter(function(q){return q.questionId===src.questionId&&q.label;});if(!rows.length)return;
  var raw=range.row.text||'',normalized=KB.normalizeLay?KB.normalizeLay(raw):norm(raw),spec=it.spec&&it.spec.re;if(!spec)return;
  var occurrences=rows.map(function(q){var label=q.label,at=raw.indexOf(label);if(at<0){var nlabel=KB.normalizeLay?KB.normalizeLay(label):norm(label);at=normalized.indexOf(nlabel);}return {label:label,at:at,row:q};}).filter(function(x){return x.at>=0;});
  var overlaps=[];
  occurrences.forEach(function(option){
   var start=range.start+option.at,end=start+option.label.length;if(src.end<=start||src.start>=end)return;
   var next=raw.length;occurrences.forEach(function(other){if(other.at>option.at&&other.at<next)next=other.at;});
   var response=raw.slice(option.at+option.label.length,next);
   overlaps.push(exactQuestionNo(response)?'negative':exactQuestionUncertain(response)?'uncertain':null);
  });
  // Some questionnaire versions rename/remove an option while the recognizer still
  // correctly finds it (for example “Гемартрозы” vs “Кровоизлияние в полость сустава”).
  // If the current schema has no overlapping label, read only an explicit answer token
  // immediately following this source span in the same exported question row.
  if(!overlaps.length&&src.start>=range.start&&src.end<=range.end){var fallback=adjacentQuestionState(raw,src.end-range.start,src.quote||'');if(fallback)overlaps.push(fallback);}
  // One recognition unit can straddle two options in an exported row. Exclude it only
  // when every option it touches has an explicit “нет”; a neighboring unanswered option
  // must not inherit the previous option's answer.
  if(overlaps.length&&overlaps.every(function(state){return state===overlaps[0];}))relevant.push(overlaps[0]);
 });
 return relevant.length&&relevant.every(function(state){return state===relevant[0];})?relevant[0]:null;
}
function applyQuestionnaireNegations(all,KB){
 (all||[]).forEach(function(it){var units=it.units||[],changed=false;units.forEach(function(unit){var state=questionnaireUnitState(it,unit,KB);if(!state)return;unit.questionnaireAnswer=state;unit.questionnaireAnswerReason=state==='negative'?'В ответе именно к этому пункту указано «нет»':'Клиент не знает или не помнит ответ именно на этот пункт';changed=true;});if(!changed)return;
  it.questionnaireOriginalTexts=(it.texts||[it.text]).slice();var retained=units.filter(function(unit){return unit.questionnaireAnswer!=='negative'&&unit.questionnaireAnswer!=='uncertain';}).map(function(unit){return unit.t.join(' · ');}).filter(Boolean);it.questionnaireExcludedUnits=units.filter(function(unit){return unit.questionnaireAnswer==='negative';}).map(function(unit){return unit.t.join(' · ');});it.questionnaireUncertainUnits=units.filter(function(unit){return unit.questionnaireAnswer==='uncertain';}).map(function(unit){return unit.t.join(' · ');});it.texts=retained;it.text=retained.join(' · ');
 });
}
function sleepTriggeredSyncope(it){
 if(it.id!=='syncope'||it.family)return false;
 return (it.units||[]).some(function(u){var t=u.t.join(' · ');return /(?:терял|теряю|потер[яи]|потеря|обморок|синкоп)[^.;]{0,65}(?:сознани[ея][^.;]{0,30})?после\s+(?:плох[а-яё]*\s+сна|недосып[а-яё]*)/i.test(t)&&!/(?:не\s+(?:терял|теряю|потерял)|после\s+(?:плох[а-яё]*\s+сна|недосып[а-яё]*)[^.;]{0,25}(?:не\s+было|нет|не\s+терял))/i.test(t);});
}
function singleRemoteHeatSleepSyncope(it){
 if(!it||it.id!=='syncope'||it.family)return false;
 var t=norm(it.text||'');
 return /(?:1\s*раз|один\s+раз)/i.test(t)&&/(?:жар[а-яё]*\s+погод|жарк[а-яё]*\s+погод)/i.test(t)&&/(?:после\s+(?:плох[а-яё]*\s+сна|недосып[а-яё]*))/i.test(t)&&/(?:перед\s+потер[а-яё]*\s+сознани[ея][^.;·]{0,45}головокруж|головокружен[а-яё]*[^.;·]{0,45}перед\s+потер[а-яё]*\s+сознани)/i.test(t)&&/(?:до\s+18\s+лет|детств[а-яё]*|подростк[а-яё]*)/i.test(t);
}
function exertionalSyncope(it){
 if(!it||it.id!=='syncope'||it.family)return false;
 if(it.agreed&&['traumatic-loss-of-consciousness-not-exertional-syncope','single-remote-heat-sleep-syncope-cardiac-screen'].indexOf(it.agreed.id)>=0)return false;
 if(traumaticSyncopeOnly(it))return false;
 return (it.units||[]).some(function(u){var t=norm(u.t.join(' · ')+' · '+sourceAnswerContext(it));var exertion=/(?:во\s+время|при)\s+(?:физическ[а-яё]*\s+нагрузк|нагрузк|тренировк|бег|заняти[еяи]\s+(?:спорт|физическ)[а-яё]*)/i.test(t);var explicitDenial=/(?:обычно\s+)?не\s+(?:теряю|терял|терять|потеряю|потерял)\s+(?:сознани[ея]|сознание)[^.;\n]{0,70}(?:нагрузк|тренировк|бег|спорт)|(?:нагрузк|тренировк|бег|спорт)[^.;\n]{0,70}(?:обычно\s+)?не\s+(?:теряю|терял|терять|потеряю|потерял)\s+(?:сознани[ея]|сознание)/i.test(t);return !explicitDenial&&exertion&&/(?:обморок|потер[а-яё]*\s+сознани[ея]|теря[а-яё]*\s+сознани[ея])/i.test(t);});
}
function traumaticSyncopeOnly(it,all){
 if(!it||it.id!=='syncope'||it.family)return false;
 var t=norm(it.text||'');
 var history=(all||[]).some(function(other){return !other.family&&other.id==='ac_concuss'&&/сотряс/i.test(norm(other.text||''));});
 return history&&/(?:один\s+раз[^.;]{0,100}падени|при\s+падени[^.;]{0,100}сотряс|сотряс[^.;]{0,100}падени)/i.test(t)&&/(?:больше\s+нет|не\s+было\s+обморок|нет\s+обморок)/i.test(t);
}
function exertionalChestPain(it){
 if(!it||it.id!=='chest_pain'||it.family)return false;
 var t=norm([].concat.apply([], (it.units||[]).map(function(u){return u.t||[];})).join(' · '));
 var relief=/(?:ослабева[а-яё]*|проход[а-яё]*|прекраща[а-яё]*)[^.;·]{0,80}(?:после\s+)?(?:прекращени[яе]\s+(?:физическ[а-яё]*\s+)?нагрузк|отдых|остановк|(?:в\s+)?положени[еи]\s+сидя|сидя)/i.test(t)&&!/(?:не|нет)\s+(?:ослабева|проход|прекраща)/i.test(t);
 var exertion=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,40}(?:при\s+)?(?:физическ[а-яё]*\s+)?(?:нагрузк|ходьб|бег|подъ[её]м|лестниц)/i.test(t)&&!/(?:не|нет)\s+(?:усилива|возника)/i.test(t);
 var relief=/(?:ослабева[а-яё]*|проход[а-яё]*|прекраща[а-яё]*)[^.;·]{0,80}(?:после\s+)?(?:прекращени[яе]\s+(?:физическ[а-яё]*\s+)?нагрузк|отдых|остановк|(?:в\s+)?положени[еи]\s+сидя|сидя)/i.test(t)&&!/(?:не|нет)\s+(?:ослабева|проход|прекраща)/i.test(t);
 // Radiation to the arm/jaw/scapula plus relief when exertion stops is a
 // sufficiently specific exertional pattern even if the form omitted a direct
 // “worse with walking” answer.
 var classicRadiation=/(?:отда[её]т|распространя[её]тся|иррадиир[а-яё]*)[^.;·]{0,65}(?:лев[а-яё]*\s+рук|челюст|лопатк)|(?:лев[а-яё]*\s+рук|челюст|лопатк)[^.;·]{0,65}(?:отда[её]т|распространя[её]тся|иррадиир[а-яё]*)/i.test(t);
 exertion=exertion||classicRadiation&&relief;
 var competingPhenotype=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,45}(?:при\s+)?(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)|(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·]{0,55}(?:л[её]жа\s+на\s+живот[еа]|наклон[еа]\s+впер[её]д|поворот[еа])/i.test(t);
 var nonCoughCompeting=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,45}(?:при\s+)?(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)|(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·]{0,55}(?:л[её]жа\s+на\s+живот[еа]|наклон[еа]\s+впер[её]д|поворот[аеи])/i.test(t);
 return exertion&&relief&&(!competingPhenotype||classicRadiation&&!nonCoughCompeting);
}
function mixedExertionalChestPain(it){
 if(!it||it.id!=='chest_pain'||it.family)return false;
 var t=norm([].concat.apply([], (it.units||[]).map(function(u){return u.t||[];})).join(' · '));
 var exertion=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,40}(?:при\s+)?(?:физическ[а-яё]*\s+)?(?:нагрузк|ходьб|бег|подъ[её]м|лестниц)/i.test(t)&&!/(?:не|нет)\s+(?:усилива|возника)/i.test(t);
 var competing=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,45}(?:при\s+)?(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)|(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·]{0,55}(?:л[её]жа\s+на\s+живот[еа]|наклон[еа]\s+впер[её]д|поворот[аеи])/i.test(t);
 var classicRadiation=/(?:отда[её]т|распространя[аё]тся|иррадиир[а-яё]*)[^.;·]{0,65}(?:лев[а-яё]*\s+рук|челюст|лопатк)|(?:лев[а-яё]*\s+рук|челюст|лопатк)[^.;·]{0,65}(?:отда[её]т|распространя[аё]тся|иррадиир[а-яё]*)/i.test(t);
 var restRelief=/(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·]{0,80}(?:после\s+)?(?:прекращени[яе]\s+(?:физическ[а-яё]*\s+)?нагрузк|отдых|остановк)/i.test(t);
 var nonCoughCompeting=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·]{0,45}(?:при\s+)?(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)|(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·]{0,55}(?:л[её]жа\s+на\s+живот[еа]|наклон[еа]\s+впер[её]д|поворот[аеи])/i.test(t);
 return exertion&&competing&&!(classicRadiation&&restRelief&&!nonCoughCompeting);
}
function transientConcussionVision(it){
 if(!it||it.id!=='vision')return false;
 var facts=[].concat.apply([],(it.units||[]).map(function(u){return u.commentFacts||[];})).map(function(f){return norm(f.text||'');});
 return facts.length>0&&facts.every(function(t){return /(?:при|во\s+время|после)\s+сотрясени[а-яё]*[^.;]{0,100}(?:размы[а-яё]*|затуман[а-яё]*|неч[её]тк[а-яё]*)[^.;]{0,70}\d+\s*минут/i.test(t)||/(?:сотрясени[а-яё]*[^.;]{0,100}\d+\s*минут)/i.test(t);})&&!facts.some(function(t){return /(?:сейчас|до\s+сих\s+пор|сохраня[а-яё]*|постоянн[а-яё]*|после\s+сотрясени[а-яё]*[^.;]{0,50}(?:стало\s+хуже|не\s+прошл|остал[а-яё]*))/i.test(t);});
}
function detailedNonconvulsiveSyncope(text){
 var t=norm(text);
 return /(?:терял|потерял)\s+сознани[ея]|обморок/.test(t)&&/(?:положени[а-яё]*\s+стоя|перед\s+потерей|до\s+обморок|после\s+обморок|длительност[а-яё]*|секунд[а-яё]*)/.test(t)&&!/(?:судорог[а-яё]*\s+были|были\s+судорог|судорог[а-яё]*\s+начал|начал[а-яё]*\s+дерг|под[её]ргиван[а-яё]*\s+были|прикусил[а-яё]*\s+язык|закатил[а-яё]*\s+глаз)/.test(t);
}
function nonCardiacPleuriticPositionalPain(it){
 if(!it||it.id!=='chest_pain')return false;
 var t=norm(it.text||'');
 var respiratoryOrMovementTrigger=/(?:усилива[а-яё]*\s+при\s+(?:глубок[а-яё]*\s+)?(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*|движени[а-яё]*\s+туловищ)|(?:вдох[а-яё]*|дыхани[а-яё]*|кашл[а-яё]*|наклон[а-яё]*|поворот[а-яё]*)[^.;·\n]{0,45}усилива[а-яё]*)/i.test(t);
 var positionalRelief=/(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·\n]{0,60}(?:сидя|вертикальн[а-яё]*\s+положени|лежа\s+на\s+больн[а-яё]*\s+бок|наклон[а-яё]*\s+впер[её]д)|(?:сидя|вертикальн[а-яё]*\s+положени|лежа\s+на\s+больн[а-яё]*\s+бок)[^.;·\n]{0,45}(?:ослабева[а-яё]*|проход[а-яё]*)/i.test(t);
 var exertionalTrigger=/(?:усилива[а-яё]*|возника[а-яё]*)[^.;·\n]{0,45}(?:при\s+)?(?:физическ[а-яё]*\s+)?(?:нагрузк|ходьб|бег|подъ[её]м|лестниц)|(?:нагрузк|ходьб|бег|подъ[её]м|лестниц)[^.;·\n]{0,45}(?:усилива[а-яё]*|возника[а-яё]*)/i.test(t)&&!/(?:не|нет)\s+(?:усилива|возника)[^.;·\n]{0,35}(?:при\s+)?(?:нагрузк|ходьб|бег)/i.test(t);
 return respiratoryOrMovementTrigger&&positionalRelief&&!exertionalTrigger;
}
function sunlightVisualContext(env){
 var all=(env&&env.all)||[];
 var full=norm((env&&env.text)||'')+' '+all.map(function(it){return norm(it.text||'');}).join(' ');
 return /при\s+взгляде\s+на\s+солнц/i.test(full)&&/(?:на\s+зрение\s+жалоб[а-яё]*\s+нет|зрительн[а-яё]*\s+жалоб[а-яё]*\s+нет|вижу\s+хорошо\s+и\s+четк)/i.test(full);
}
// Уточнение действует на одну запись. Второе, независимое сообщение остаётся основанием.
function resolvedConductiveEpisode(text){
 var wax=/(?:серн[а-яё]*\s+)?пробк[а-яё]*/i.test(text);
 var restored=/(?:после\s+(?:е[её]\s+)?(?:удаления|промывания|очистки)|(?:сейчас|теперь|снова))[^;.!?]{0,45}(?:слыш[ау]\s+(?:одинаково|нормально|хорошо|как прежде|как раньше)|слух\s+(?:нормальн|восстановил)|снижения\s+слуха\s+нет)/i.test(text);
 var residual=/(?:[вс]се равно|по-прежнему|не восстановил|так и не|до сих пор|хуже|оста[её]тся|сохраняется|повторно снизил|снова снизил|подтверждена тугоухость)/i.test(text);
 return wax&&restored&&!residual;
}
function ulcerWorkupOnly(text){
 var parts=text.split(/[.;!?·\n]/);
 var mentions=parts.filter(function(part){return /(?:^|[^а-яё])язв(?:[а-яё]*)(?![а-яё])/i.test(part);});
 return mentions.length>0&&mentions.every(function(part){
  if(/(?:раньше|ранее|в анамнезе|поставили|диагноз|лечил[а-яё]*|был[аи]?|подтвержд[её]н[а-яё]*)\s+(?:\S+\s+){0,3}язв/i.test(part))return false;
  return /(?:чтобы|дабы|надо|нужно|необходимо|рекомендовано|для того чтобы)\s+исключить\s+(?:возможную\s+)?язв|(?:для|с целью)\s+исключения\s+язв|(?:направил[а-яё]*|направлен[а-яё]*)[^.;]{0,51}исключить\s+язв/i.test(part)||
   /(?:^|[^а-яё])язв[а-яё]*[^.;]{0,55}(?:не\s+(?:выяв|обнаруж|нашл|подтверд)|отсутству|исключен)|(?:^|\s)(?:без|нет)\s+язв/i.test(part);
 });
}
function classify(it,source,env){
 source=diagnosisAssertion(it,source,env);
 var t=norm(source),id=it.id,dir=home(it.spec.home),p=norm(replacementContext(it,source,env));
 if(id==='hearing'&&/(?:не\s+восстановил|вс[её]\s+равно\s+слыш[а-яё]*\s+хуже|по-прежнему\s+снижен|остал[а-яё]*\s+снижен|слышу\s+хуже\s+и\s+сейчас|(?:(?:сейчас|теперь)\s+[^.;]{0,27})?слыш[уа]\s+хуже\s+(?:после|и сейчас)|(?:после\s+удаления|сейчас|до сих пор)[^.;]{0,37}слыш[уа]\s+хуже)/.test(t))return decision('persistent-hearing-after-removal','ent',1,'Осталось самостоятельное снижение слуха после устранения причины');
 if(id==='hearing'&&resolvedConductiveEpisode(t))return decision('resolved-conductive-episode','ent',null,'После удаления пробки слух восстановился, отдельного снижения слуха в этом эпизоде нет');
 if(id==='dx_ulcer'&&ulcerWorkupOnly(t))return decision('ulcer-workup-not-diagnosis','gastro',null,'Язва указана как цель проверки или отрицательная находка');
 if(id==='thyroid_nodule')return decision('thyroid-ultrasound-finding','endo',2,'Описана находка щитовидной железы без уточнённого диагноза','Уточнить заключение УЗИ щитовидной железы и динамику узла.');
 // Checkbox wording can suggest motor paresis while the client's explanation
 // describes sleep paralysis or only sensory numbness on waking. Preserve the
 // source item for audit, but do not let either explanation act as a focal motor
 // deficit/red flag in vascular or demyelinating profiles.
 if(id==='paresis'&&/(?:сонн[а-яё]*\s+паралич|sleep\s+paralysis)/i.test(t)){
  var sleepParalysisNotParesis=decision('sleep-paralysis-not-focal-paresis','neuro',null,'Краткая неподвижность описана только как сонный паралич; без дневного очагового двигательного дефицита не учитывать её как парез или красный флаг демиелинизации');
  sleepParalysisNotParesis.profileExcluded=true;sleepParalysisNotParesis.exclusive=false;return sleepParalysisNotParesis;
 }
 if(id==='paresis'&&/(?:после\s+сна|проснувш[а-яё]*|при\s+пробуждени[ия])/i.test(t)&&/(?:неме|онем|покалыва|затек)/i.test(t)&&!/(?:слаб[а-яё]*|хуже\s+работ|не\s+слуша|не\s+двига|парализ|парез)/i.test(t)){
  var sleepParesthesiaNotParesis=decision('sleep-position-paresthesia-not-motor-deficit','neuro',null,'После сна описаны только онемение/покалывание без потери силы или движения; не считать это моторным парезом и красным флагом сосудистого/демиелинизирующего профиля');
  sleepParesthesiaNotParesis.profileExcluded=true;sleepParesthesiaNotParesis.exclusive=false;return sleepParesthesiaNotParesis;
 }
 // Bare “rheumatism” in a past-history answer is not specific evidence of
 // systemic connective-tissue disease or rheumatic heart disease. Preserve a
 // rheumatology review clue, while requiring explicit carditis/valvular
 // involvement before routing it into a structural cardiac diagnosis.
 var nonspecificPastRheumatism=/(?:ранее\s+был[а-яё]*|в\s+прошлом\s+был[а-яё]*|перенес[а-яё]*|диагностирова[а-яё]*)[^.;·\n]{0,40}(?<![а-яё])ревматизм(?![а-яё])/i.test(t)&&!/(?:ревматическ[а-яё]*[^.;·\n]{0,45}(?:сердц|кардит|клапан|порок)|ревматизм[^.;·\n]{0,45}(?:сердц|кардит|клапан|порок)|ревматическ[а-яё]*\s+болезн[а-яё]*\s+сердц)/i.test(t);
 if(id==='dxn98'&&nonspecificPastRheumatism){var nonspecificRheumHistory=decision('unspecified-rheumatism-history-not-systemic-ctd','rheum',2,'В анамнезе указано только общее слово «ревматизм» без формы заболевания и поражения органов; оставить сомнительное ревматологическое уточнение, не называть системное заболевание соединительной ткани','Уточнить, какой именно диагноз «ревматизм» был установлен, когда и какими документами подтверждён');nonspecificRheumHistory.excludedNoso=['системные заболевания соединительной ткани, васкулиты'];nonspecificRheumHistory.exclusive=false;return nonspecificRheumHistory;}
 if(id==='dx_heart'&&nonspecificPastRheumatism){var rheumatismNotCarditis=decision('rheumatism-history-not-cardiac-diagnosis',null,null,'Общее указание на перенесённый ревматизм не подтверждает ревматический порок, кардит или структурную патологию сердца; текущие сердечные симптомы оцениваются отдельно');rheumatismNotCarditis.excludedNoso=['пороки сердца, пролапс клапанов, кардиомиопатии, миокардитический кардиосклероз','структурная патология сердца'];rheumatismNotCarditis.exclusive=false;return rheumatismNotCarditis;}
 // A psych-section answer that links stumbling and loss of train of thought to
 // social/performance anxiety is not, by itself, a speech motor disorder.
 // Keep the anxiety item in psychiatry; suppress only this inferred stutter.
 var linkedQuestionText=(it.units||[]).map(function(unit){return unit.answer&&unit.answer.label||'';}).join(' ');
 var anxietyLinkedSpeech=/социофоб[а-яё]*[^.;\n]{0,90}(?:запина[а-яё]*|заика[а-яё]*|не\s+могу\s+выговорить)|(?:запина[а-яё]*|заика[а-яё]*|не\s+могу\s+выговорить)[^.;\n]{0,90}(?:из\s*[- ]?за|на\s+фоне|связан[а-яё]*\s+с|относит[а-яё]*\s+к)[^.;\n]{0,35}(?:социофоб[а-яё]*|тревог[а-яё]*|волнени[а-яё]*|страх[а-яё]*)/i.test(t);
 if(id==='stutter'&&it.block==='psych'&&/(?:запина[а-яё]*|не\s+могу\s+выговорить\s+начало\s+слов)/i.test(t)&&(anxietyLinkedSpeech||/(?:мысл[а-яё]*[^.;\n]{0,30}(?:теря|пута|пропада)|(?:теря|пута|пропада)[а-яё]*[^.;\n]{0,30}мысл)/i.test(t)&&/(?:общени[а-яё]*\s+с\s+нов[а-яё]*\s+люд|выступлени[а-яё]*\s+на\s+публик|сильн[а-яё]*\s+волнени|при\s+волнени)/i.test(norm(linkedQuestionText+' '+sourcePromptContext(it)+' '+sourceAnswerContext(it))))){
  var anxietyLinkedDysfluency=decision('anxiety-linked-loss-of-train-of-thought-not-stutter','neuro',null,'Запинки и потеря мыслей описаны только в психиатрическом ответе о волнении при общении/выступлении; без самостоятельного описания стойкого нарушения плавности речи это не отдельное неврологическое заикание','');
  anxietyLinkedDysfluency.profileExcluded=true;anxietyLinkedDysfluency.exclusive=false;return anxietyLinkedDysfluency;
 }
 if(id==='tremor'&&it.block==='psych'&&/(?:морал[а-яё]*\s+дав|нервнича|волнени|стресс|тревог)/i.test(norm(linkedQuestionText+' '+t+' '+sourcePromptContext(it)+' '+sourceAnswerContext(it)))){
  var anxietyLinkedTremor=decision('anxiety-linked-tremor-not-independent-neurologic-symptom','neuro',null,'Дрожь прямо связана с тревогой/моральным давлением и описана в психиатрическом ответе; сохранить её в психическом контексте, не создавать отдельный неврологический профиль без независимой двигательной жалобы');
  anxietyLinkedTremor.profileExcluded=true;anxietyLinkedTremor.exclusive=false;return anxietyLinkedTremor;
 }
 // A documented linear fissure is not evidence of a depressed fracture or a
 // current skull defect. Keep the reported checkbox as a review clue, but do
 // not let it create either a named depressed-defect diagnosis or epilepsy
 // without seizures; documented TBI and its current consequences are scored
 // independently and retain their own imaging plan.
 if((id==='skull_def'||id==='dxn124')&&(env.all||[]).some(function(other){var injury=norm(other.text||'');return other!==it&&other.id==='tbi'&&/(?:выписк[а-яё]*|эпикриз|заключени[а-яё]*|документ[а-яё]*)/i.test(injury)&&/(?:трещин[а-яё]*|линейн[а-яё]*\s+перелом)/i.test(injury)&&/(?:череп|теменн[а-яё]*\s+кост)/i.test(injury);})&&!/(?:вдавленн[а-яё]*\s+перелом|дефект\s+(?:костей\s+)?черепа[^.;·\n]{0,50}(?:сейчас|сохраняется|подтвержд[её]н|операци|пластин)|пластин[а-яё]*\s+черепа)/i.test(t)){
  var linearFractureNotDepressedDefect=decision('linear-fracture-does-not-confirm-depressed-skull-defect','neuro',null,'Документирована трещина/линейный перелом, но вдавленный перелом или сохраняющийся дефект отдельно не подтверждён; оставить нейровизуализацию по ЧМТ и текущим жалобам, не выводить эти диагнозы из соседней отметки','Уточнить, подтверждался ли отдельный вдавленный перелом или сохраняющийся дефект костей черепа');
  linearFractureNotDepressedDefect.excludedNoso=['вдавленный перелом / дефект костей свода черепа','посттравматические эпилептические приступы'];linearFractureNotDepressedDefect.exclusive=false;return linearFractureNotDepressedDefect;
 }
 // A documented concussion is an active neurological review basis when current
 // neurological symptoms remain. The generic acute-history filter otherwise
 // drops the injury before the sequelae profile can be considered.
 var fullConcussionRecord=norm(t+' '+(env&&env.text||''));
 if(id==='ac_concuss'&&/(?:карт[а-яё]*\s+вызов[а-яё]*\s+скор[а-яё]*|выписк[а-яё]*|заключени[а-яё]*|медицинск[а-яё]*\s+документ|запис[а-яё]*\s+в\s+(?:емиа|медицинск[а-яё]*\s+карт)|подтвержд[а-яё]*)/i.test(fullConcussionRecord)&&/(?:сотрясени[а-яё]*|чмт)/i.test(fullConcussionRecord)){
  var currentNeuroAfterConcussion=(env.all||[]).some(function(other){if(other===it||other.family||['headache','numb','weak_muscle','memory','n_seiz'].indexOf(other.id)<0)return false;var facts=env.readContext?env.readContext(other):Core.readContext(other),symptomText=norm(other.text||''),keptCurrentEvidence=other.s1&&other.s1.keep&&other.s2&&other.s2.keep&&['актуально','сомнение'].indexOf(other.s1.kind)>=0;if(other.id==='numb'&&/(?:долг[а-яё]*\s+(?:нахождени|сидени)|длительн[а-яё]*\s+(?:сидени|положени)|неудобн[а-яё]*\s+поз[а-яё]*|при\s+надавливани)/i.test(symptomText))return false;return !!((facts&&facts.current&&!facts.resolved)||keptCurrentEvidence);});
  if(currentNeuroAfterConcussion){var documentedConcussionSequela=decision('documented-concussion-with-current-neurological-symptoms','neuro',1,'Документированное сотрясение головного мозга и сохраняющиеся неврологические жалобы требуют перспективной неврологической проработки последствий ЧМТ');documentedConcussionSequela.exclusive=false;return documentedConcussionSequela;}
 }
 if(['substance','dxn70'].indexOf(id)>=0&&/(?:как\s+у\s+наркоман[а-яё]*|будто\s+наркоман[а-яё]*)/i.test(t)&&!/(?:употребля[а-яё]*|пробовал[а-яё]*\s+(?:наркот|спайс|соли)|зависимост[а-яё]*|синдром\s+отмены|наркотическ[а-яё]*\s+веществ)/i.test(t)){var substanceSimile=decision('substance-word-used-as-simile','psych',null,'Слово «наркоман» использовано как сравнение движений, а не как сообщение об употреблении или зависимости; убрать ложный диагноз и осмотр нарколога');substanceSimile.profileExcluded=true;return substanceSimile;}
 // Blood in sputum explicitly attributed to a concurrent nosebleed is not
 // independent hemoptysis. Preserve only clarification of pulmonary origin.
 if(id==='hemoptysis'&&/(?:кровотеч[а-яё]*\s+в\s+нос|носов[а-яё]*\s+кровотеч[а-яё]*|кров[а-яё]*\s+из\s+нос[а-яё]*)/i.test(t)){var bloodFromNose=decision('sputum-blood-attributed-to-nasal-bleeding',null,null,'Кровь в мокроте в этом эпизоде объяснена носовым кровотечением; не учитывать как самостоятельное кровохарканье','Уточнить, была ли кровь именно в мокроте независимо от носового кровотечения');bloodFromNose.profileExcluded=true;bloodFromNose.exclusive=false;return bloodFromNose;}
 // Mantoux-driven TB dispensary follow-up is not a personal TB diagnosis.
 // Keep the historical fact available for review, while preventing it from
 // opening a named TB profile or TB-specific investigations.
 if(id==='dx_tb'&&/(?:уч[её]т[ае]|наблюден|диспансерн[а-яё]*\s+наблюден)[^.;·\n]{0,100}(?:манту|туберкул[а-яё]*\s+диспансер)|(?:манту|туберкул[а-яё]*\s+диспансер)[^.;·\n]{0,100}(?:уч[её]т[ае]|наблюден)/i.test(t)&&/(?:манту|туберкул[а-яё]*\s+диспансер)/i.test(t)&&!/(?:диагноз[а-яё]*|установил[а-яё]*\s+врач|врач[а-яё]*\s+(?:наш[её]л|поставил|установил)|лечил[а-яё]*\s+туберкул)/i.test(t)){var mantouxFollowupOnly=decision('mantoux-followup-is-not-tb-diagnosis',null,null,'Учёт у фтизиатра объяснён реакцией Манту; установленный туберкулёз не назван. Оценивать другие инфекционные и лёгочные признаки отдельно','');mantouxFollowupOnly.profileExcluded=true;mantouxFollowupOnly.exclusive=false;return mantouxFollowupOnly;}
 // Symptom wording about episodes of psychosis is not a diagnosis and does
 // not need a diagnosis-confirmation question. Preserve it for general review.
 if(id==='dx_psychosis'&&/вспышк[а-яё]*[^.;!?\n]{0,55}психоз/i.test(t)&&!/(?:диагноз|диагностир|врач\s+(?:поставил|установил)|мне\s+(?:поставил|установил))/i.test(t)){var psychosisEpisodeDescription=decision('psychosis-expression-not-diagnosis','psych',2,'Фраза описывает эпизоды, но не сообщает об установленном психическом расстройстве; сохранить описание для общей оценки психиатрии','');psychosisEpisodeDescription.profileExcluded=true;psychosisEpisodeDescription.exclusive=false;return psychosisEpisodeDescription;}
 // A remote meningitis history is not itself an active demyelinating diagnosis
 // or evidence of sequelae. Keep a doubtful neurological review indication;
 // evaluate current focal symptoms independently in their own profiles.
 if(id==='dx_cns'&&/(?:в\s+прошлом\s+перенес[а-яё]*\s+менингит|в\s+прошлом\s+перенос[а-яё]*\s+менингит|перенес[а-яё]*\s+менингит\s+(?:в\s+детств|ранее|давно))/i.test(t)&&!/(?:последств[а-яё]*|осложнен[а-яё]*|сохранил[а-яё]*\s+после|после\s+менингит[а-яё]*[^.;·\n]{0,45}(?:слабост|парез|нарушен|дефицит))/i.test(t)){var remoteMeningitisReview=decision('remote-meningitis-neurological-review','neuro',2,'Менингит указан только как перенесённый эпизод, без описанных последствий; не трактовать его как активный демиелинизирующий диагноз, текущие жалобы оценивать независимо','');remoteMeningitisReview.profileExcluded=true;remoteMeningitisReview.exclusive=false;return remoteMeningitisReview;}
 // A clarification can negate only the checkbox symptom while replacing it
 // with a different, still-unclear observation (here, crusting rather than
 // ear discharge). Do not let the checkbox continue to activate a red flag.
 if(id==='ear_disch'&&/(?:выделени[а-яё]*\s+нет|отделяем[а-яё]*\s+нет|ничего\s+не\s+выделя[а-яё]*)/i.test(t)&&/(?:корк[а-яё]*|корочк[а-яё]*|сух[а-яё]*\s+нал[её]т)/i.test(t)){var earDischargeNegated=decision('ear-discharge-negated-crusting-clarification','ent',null,'Выделения из уха прямо отрицаются; корочка описана отдельно и не считается гнойным отделяемым','Уточнить, где образуется корочка, есть ли зуд, боль или снижение слуха');earDischargeNegated.profileExcluded=true;earDischargeNegated.exclusive=false;return earDischargeNegated;}
 // An old, undocumented self-report of MVP/chord without current cardiac
 // symptoms calls for confirmation, not automatic admission to the full
 // structural-disease panel. The ordinary ECG/Echo screen is added after
 // direction aggregation; current symptoms remain independently assessed.
 if(id==='dx_heart'&&/(?:пролапс\s+митральн[а-яё]*\s+клапан|хорд[а-яё]*\s+(?:в\s+)?сердц)/i.test(t)&&/(?:раньше|ранее|в\s+прошлом|в\s+20\d{2}|ставил[а-яё]*\s+при\s+узи|узи\s+сердц[а-яё]*)/i.test(t)&&!/(?:выписк[а-яё]*|заключени[а-яё]*\s+(?:эхо|эхокг)|эхокг[^.;·\n]{0,35}(?:протокол|результат)|сейчас\s+(?:подтвержден|наблюда[а-яё]*))/i.test(t)&&!(env.all||[]).some(function(other){if(other===it||other.family||['palp','palp_attack','palp_irreg','chest_pain','syncope','murmur','dyspnea','dysp_insp','dysp_exp'].indexOf(other.id)<0)return false;var state=Core.evidenceState(other);return state.current&&!state.resolved&&state.s1.keep&&state.s2.keep;})){var historicalStructuralFinding=decision('historical-unverified-mvp-needs-basic-review','cardio',2,'Пролапс митрального клапана/хорда сообщены как давняя находка по УЗИ без выписки и текущих симптомов; оставить базовую проверку и уточнить прежний протокол','Уточнить, сохранилась ли находка в заключении ЭхоКГ, когда проводилось последнее ЭхоКГ и есть ли выписка');historicalStructuralFinding.profileExcluded=true;historicalStructuralFinding.exclusive=false;return historicalStructuralFinding;}
 if(id==='dxn62'&&/(?:с\s+\d{1,2}[./]\d{4}\s+по\s+\d{1,2}[./]\d{4})/i.test(t)){var datedPsychRange=t.match(/\bпо\s+\d{1,2}[./](\d{4})/i),endedPsychYear=datedPsychRange?Number(datedPsychRange[1]):0,lowCurrentPsychScales=(env.all||[]).some(function(other){return ['num_hads_d_norm','num_gad_norm'].indexOf(other.id)>=0&&other.s1&&other.s1.keep;});if(endedPsychYear&&endedPsychYear<new Date().getFullYear()&&lowCurrentPsychScales){var endedPsychDiagnosis=decision('time-bounded-psychiatric-diagnosis-needs-remission-confirmation','psych',2,'Психиатрический диагноз указан за завершившийся период, а текущие HADS-D и GAD-7 ниже клинических порогов; до подтверждения ремиссии считать вклад сомнительным','Уточнить, сохраняются ли симптомы сейчас и подтверждал ли психиатр ремиссию после завершения лечения');endedPsychDiagnosis.exclusive=false;return endedPsychDiagnosis;}}
 // A selected radicular-pain option can be locally corrected by its free-text
 // answer. Keep the separately captured low-back pain, but do not retain the
 // checkbox's contradicted radiation as a second clinical fact.
 if(id==='syn_dx_disc'&&/(?:^|[^а-яё])без\s+(?:распростран[а-яё]*|иррадиац[а-яё]*|отдач[а-яё]*)(?:\s+(?:в|по))?\s*(?:ног[а-яё]*|рук[а-яё]*|стоп[а-яё]*|кист[а-яё]*)?|(?:^|[^а-яё])не\s+(?:распространя[а-яё]*|иррадиир[а-яё]*|отда[а-яё]*|уход[а-яё]*)[^.;·\n]{0,35}(?:ног[а-яё]*|рук[а-яё]*|стоп[а-яё]*|кист[а-яё]*)/i.test(norm(sourceAnswerContext(it)))){var correctedRadicularCheckbox=decision('radicular-checkbox-corrected-by-answer','ortho',null,'Ответ к выбранному пункту прямо отрицает распространение боли в конечность; не учитывать выбранную корешковую формулировку. Отдельно описанная локальная боль в пояснице сохраняется','');correctedRadicularCheckbox.profileExcluded=true;correctedRadicularCheckbox.exclusive=false;return correctedRadicularCheckbox;}
 var sexualHealthItems=(env.all||[]).filter(function(other){return !other.family&&other.id==='dx_hiv';}),negativeHivScreen=sexualHealthItems.some(function(other){return /(?:сдавал[а-яё]*\s+(?:кровь|анализ)|обследовал|проверял|тестирован)/i.test(norm(other.text||''))&&/(?:все\s+чисто|всё\s+чисто|отрицательн[а-яё]*|не\s+(?:выявил|обнаружил|подтвердил)[а-яё]*)/i.test(norm(other.text||''));}),explicitHivDiagnosis=sexualHealthItems.some(function(other){var text=norm(other.text||'');return /(?:диагноз|врач\s+(?:поставил|установил)|у\s+меня\s+(?:есть\s+)?вич|инфицирован[а-яё]*\s+вич)/i.test(text)||/(?:анализ|тест|антител[а-яё]*|антиген)[^.;·\n]{0,60}вич[^.;·\n]{0,60}положительн[а-яё]*|вич[^.;·\n]{0,60}положительн[а-яё]*/i.test(text);});
 if(negativeHivScreen&&!explicitHivDiagnosis&&['dx_hiv','unprotected'].indexOf(id)>=0){var negativeScreenNoInfection=decision('negative-hiv-sti-screen-no-contribution','infect',null,'Повторные отрицательные обследования на ВИЧ/ИППП в этом контексте исключают автоматический вклад старого сексуального риска и повторное назначение теста');negativeScreenNoInfection.profileExcluded=true;return negativeScreenNoInfection;}
 if(id==='photopsia'&&/(?:при|во\s+время)\s+резк[а-яё]*\s+переход[а-яё]*[^.;·\n]{0,55}положени[а-яё]*\s+стоя|(?:если|когда|при|во\s+время)\s+(?:я\s+)?резк[а-яё]*\s+(?:вста(?:ть|ю|[её]шь|[её]т|ют)?|вставан[а-яё]*|поднима(?:ться|юсь)\s+из\s+(?:положени[а-яё]*\s+)?(?:л[её]жа|сидя))/i.test(t)){var posturalPhotopsia=decision('postural-photopsia-needs-eye-assessment','ophth',2,'Вспышки описаны при резком переходе из положения лёжа в стоя; без независимого стойкого дефекта зрения не использовать этот эпизод как самостоятельный P1-профиль отслойки сетчатки','');posturalPhotopsia.profileExcluded=true;posturalPhotopsia.exclusive=false;return posturalPhotopsia;}
 // Brief photopsia only when falling asleep/with eyes closed was already
 // explicitly reviewed as an assessment-level finding, not a retinal P1.
 if(id==='photopsia'&&/(?:лож[а-яё]*\s+спать|засыпан[а-яё]*|перед\s+сном|при\s+закрыт[а-яё]*\s+глаз|с\s+закрыт[а-яё]*\s+глаз)/i.test(t)){var sleepOnsetPhotopsia=decision('sleep-onset-photopsia-needs-eye-assessment','ophth',2,'Вспышки возникают только перед сном или при закрытых глазах; без независимого стойкого зрительного дефицита не использовать этот эпизод как самостоятельный P1-профиль отслойки сетчатки','Уточнить, возникают ли вспышки также с открытыми глазами днём и сопровождаются ли стойким выпадением поля зрения или помутнениями');sleepOnsetPhotopsia.profileExcluded=true;sleepOnsetPhotopsia.exclusive=false;return sleepOnsetPhotopsia;}
 if(id==='dxn113'&&/ангиопат[а-яё]*\s+сетчатк/i.test(t)&&!/(?:катаракт|ретинопати|афаки|дистрофи[а-яё]*\s+сетчатк|атрофи[а-яё]*\s+зрительн|макулодистроф|абиотрофи)/i.test(t)){var retinalAngiopathy=decision('retinal-angiopathy-needs-assessment','ophth',2,'Ангиопатия сетчатки в выписке требует офтальмологической оценки, но сама по себе не подтверждает дистрофию сетчатки или атрофию зрительного нерва','Уточнить заключение офтальмолога и текущие зрительные жалобы');retinalAngiopathy.profileExcluded=true;retinalAngiopathy.exclusive=false;return retinalAngiopathy;}
 if(id==='dxn51'&&/(?:в\s+настоящее\s+время\s+нет|сейчас\s+нет|не\s+беспокоит)[^.;·\n]{0,55}(?:в\s+детств|ночн[а-яё]*\s+энурез)|(?:в\s+детств|ночн[а-яё]*\s+энурез)[^.;·\n]{0,55}(?:в\s+настоящее\s+время\s+нет|сейчас\s+нет|не\s+беспокоит)/i.test(t)){var resolvedChildhoodEnuresis=decision('resolved-childhood-enuresis-no-current-urology','urol',null,'Ночной энурез был только в детстве; клиент прямо указывает, что сейчас его нет');resolvedChildhoodEnuresis.profileExcluded=true;return resolvedChildhoodEnuresis;}
 var seizureSource=norm(t+' '+sourceAnswerContext(it));
 // The historical phrase "гидроцефалический гипертензионный синдром" (and
 // chart shorthand "гидроц. гипертенз. с-м") is intracranial terminology,
 // not systemic arterial hypertension. Keep it out of the cardio HTN profile.
 var pressureTerm=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 if(['dx_htn','bp'].indexOf(id)>=0&&/(?:гидроцефал[а-яё]*\s+гипертенз|гидроц\.?\s+гипертенз)/i.test(pressureTerm)&&!/(?:артериальн[а-яё]*\s+гипертенз|гипертоническ[а-яё]*\s+болезн|диагноз\s+гб\b)/i.test(pressureTerm)){var hydrocephalicHypertension=decision('hydrocephalic-hypertension-not-systemic-htn',null,null,'Гидроцефалическая гипертензия в исторической записи не является диагнозом системной артериальной гипертензии');hydrocephalicHypertension.profileExcluded=true;return hydrocephalicHypertension;}
 if(['dx_htn','bp'].indexOf(id)>=0&&/(?:внутричерепн[а-яё]*\s+гипертенз|интракраниальн[а-яё]*\s+гипертенз|нейроциркуляторн[а-яё]*\s+(?:дистони|астени)|\bвсд\b)/i.test(norm((it.text||'')+' '+source))&&/(?:гипертон[а-яё]*\s+тип|по\s+гипертон[а-яё]*\s+тип)/i.test(norm((it.text||'')+' '+source))&&!/(?:артериальн[а-яё]*\s+гипертенз|гипертоническ[а-яё]*\s+болезн|диагноз\s+гб\b)/i.test(norm((it.text||'')+' '+source))){var nonSystemicHypertensionTerm=decision('intracranial-or-ncd-hypertension-not-systemic-htn',null,null,'Внутричерепная гипертензия или гипертонический тип НЦД не являются диагнозом системной артериальной гипертензии');nonSystemicHypertensionTerm.profileExcluded=true;return nonSystemicHypertensionTerm;}
 if(id==='photophobia'){
  var eyePeers=(env.all||[]).filter(function(other){return !other.family&&other.block===it.block&&other.spec&&other.spec.home==='ophth';});
  var redEyeOnly=eyePeers.some(function(other){return other.id==='red_eye';});
  var eyePainPresent=eyePeers.some(function(other){return other.id==='eye_pain';});
  var documentedCurrentVisionDecline=eyePeers.some(function(other){return other.id==='vision'&&/(?:сниж[а-яё]*|ухудш[а-яё]*|пропада[а-яё]*|неs+вижу|нечетк|туннельн[а-яё]*|пятн[а-яё]*s+передs+глаз)/i.test(norm(other.text||''));});
  if(redEyeOnly&&!eyePainPresent&&!documentedCurrentVisionDecline){var redEyePhotophobiaReview=decision('red-eye-photophobia-needs-context','ophth',2,'Сочетание покраснения глаз и светобоязни без боли в глазу или описанного текущего ухудшения зрения само не подтверждает перспективный профиль увеита/кератита','Уточнить длительность и частоту покраснения и светобоязни, наличие боли или ухудшения зрения и связь с мигренью, светом или раздражением');redEyePhotophobiaReview.profileExcluded=true;return redEyePhotophobiaReview;}
 }
 if(id==='num_weight_dx'&&/рост/i.test(t)&&!/(?:масса\s+тела|вес)/i.test(t)){
  var shortStatureNeedsContext=decision('short-stature-needs-age-and-growth-context','endo',2,'Рост ниже 150 см без указания возраста и динамики роста сам по себе не устанавливает недостаточное физическое развитие; независимые эндокринные основания оцениваются отдельно','Уточнить возраст, когда сформировался текущий рост, динамику роста и наличие врачебной оценки');
  shortStatureNeedsContext.exclusive=false;return shortStatureNeedsContext;
 }
 if(id==='speech'&&/(?:перед\s+головной\s+болью|предвестник[а-яё]*\s+головн[а-яё]*\s+боли)/i.test(norm(sourcePromptContext(it)+' '+seizureSource))&&/(?:слеп[а-яё]*\s+пятн|блик[а-яё]*|зигзаг|калейдоскоп)/i.test(seizureSource)){
  var headacheAuraSpeech=decision('speech-as-headache-aura-not-stroke','neuro',2,'Нарушение речи выбрано как предвестник головной боли вместе со зрительной аурой; само по себе оно не подтверждает последствия инсульта или ТИА');
  headacheAuraSpeech.profileExcluded=true;headacheAuraSpeech.exclusive=false;return headacheAuraSpeech;
 }
 if(id==='n_seiz'&&/(?:сознани[а-яё]*|слзнани[а-яё]*)[^.;·\n]{0,35}не\s+терял|не\s+терял[^.;·\n]{0,35}(?:сознани[а-яё]*|слзнани[а-яё]*)/i.test(norm(seizureSource))){var convulsionsWithoutLoss=decision('convulsions-checkbox-corrected-no-loss-of-consciousness','neuro',null,'Комментарий к отмеченному эпизоду прямо отрицает потерю сознания; не считать его обмороком или подтверждённым эпилептическим приступом','Уточнить, какие именно судорожные движения были, как долго длились, повторялись ли и проводилось ли обследование');convulsionsWithoutLoss.profileExcluded=true;convulsionsWithoutLoss.exclusive=false;return convulsionsWithoutLoss;}
 if(id==='n_seiz'&&/судорог[а-яё]*[^.;·\n]{0,100}(?:ног|рук|мышц)[^.;·\n]{0,100}без\s+потери\s+сознани[яе]/i.test(seizureSource)){
  var convulsionsWithoutLOC=decision('convulsions-explicitly-without-loss-of-consciousness','neuro',null,'Комментарий уточняет, что судороги конечностей происходили без потери сознания; не считать галочку подтверждением обморока или эпилептического приступа','Уточнить, случалась ли отдельно потеря сознания и каковы частота, длительность и обстоятельства судорог ног');
  convulsionsWithoutLOC.profileExcluded=true;convulsionsWithoutLOC.exclusive=false;return convulsionsWithoutLOC;
 }
 var diagnosisFullText=norm([].concat(it.texts||[it.text||''],[source]).join(' · '));
 if((it.spec.dx||it.spec.noso||id==='bp')&&it.spec.re){var diagnosisPattern=new RegExp(it.spec.re.source,it.spec.re.flags.replace(/[gy]/g,'')),assertionParts=diagnosisFullText.split(/[.;·]/),uncertainDiagnosis=assertionParts.some(function(part,index){return diagnosisPattern.test(part)&&/(?:подозр|предполож|вроде|кажется|возможн|похож[а-яё]*\s+на|точно\s+не\s+знаю|не\s+уверен|что[-\s]?то\s+связан[а-яё]*\s+с)/i.test(part)||diagnosisPattern.test(part)&&index+1<assertionParts.length&&/^\s*(?:не\s+знаю|не\s+помню|не\s+уверен[а]?)\s*$/.test(assertionParts[index+1]);});if(uncertainDiagnosis){var uncertainClaim=decision('unconfirmed-diagnosis-assertion',dir,2,'Формулировка прямо выражает неуверенность в этом диагнозе; не использовать его как установленное основание, независимые жалобы остаются в оценке','Уточнить, был ли этот диагноз установлен врачом или это предположение клиента');uncertainClaim.profileExcluded=true;uncertainClaim.exclusive=false;return uncertainClaim;}}
 if(id==='vision'&&/(?:сниж[а-яё]*|ухудш[а-яё]*)[^.;·\n]{0,45}зрен/.test(t+' '+sourceAnswerContext(it))&&(/(?:из-за|от|когда)[^.;·\n]{0,80}(?:недосып|не\s+спать|переутом|устал|сбит[а-яё]*\s+режим)[^.;·\n]{0,100}(?:сниж[а-яё]*|ухудш[а-яё]*)[^.;·\n]{0,45}зрен/i.test(t+' '+sourceAnswerContext(it))||/(?:сниж[а-яё]*|ухудш[а-яё]*)[^.;\n]{0,55}зрен[^.;\n]{0,45}переутом|переутом[^.;\n]{0,55}(?:сниж[а-яё]*|ухудш[а-яё]*)[^.;\n]{0,45}зрен/i.test(t+' '+sourceAnswerContext(it)))&&!(env.all||[]).some(function(other){if(other===it||['photopsia','floaters','scotoma','red_eye','eye_pain','diplopia','nyctalopia'].indexOf(other.id)<0)return false;var state=env.readContext?env.readContext(other):other.contextFacts;return state&&state.current&&!state.resolved;})){var fatigueVision=decision('vision-decline-only-with-fatigue','ophth',2,'Снижение зрения в этом ответе прямо связано только с недосыпом/переутомлением; само по себе не поднимает рефракционный профиль до перспективного','Уточнить, сохраняется ли снижение зрения после сна и отдыха, и какова текущая острота зрения с коррекцией');fatigueVision.profileExcluded=true;return fatigueVision;}
 if(id==='eyelid'&&/веко[^.;·]{0,40}прикрыва[а-яё]*[^.;·]{0,40}трет[а-яё]*\s+зрачк[^.;·]{0,40}обоих\s+глаз/i.test(t+' '+p+' '+norm(env&&env.text||''))&&/(?:сниж[а-яё]*|ухудш[а-яё]*)\s+(?:острот[а-яё]*\s+)?зрен/i.test(norm(env&&env.text||'')))return decision('functional-ptosis-over-one-third','ophth',1,'Птоз закрывает более трети зрачка на обоих глазах и есть жалоба на снижение зрения — значимое функциональное нарушение');
 if(id==='hypogonad'&&/(?:раньше|прежде)[^.;·\n]{0,100}(?:сильн[а-яё]*|повышенн[а-яё]*)[^.;·\n]{0,45}либидо/i.test(t)&&/сейчас[^.;·\n]{0,100}(?:в\s+состояни[ея]\s+поко[яе]|не\s+(?:пропал[а-яё]*|исчез[а-яё]*)|есть\s+и\s+(?:оно\s+)?да[её]т\s+о\s+себе\s+знать)/i.test(t)){var baselineLibido=decision('libido-returned-to-baseline','endo',null,'Текст сравнивает текущее состояние с прежним повышенным либидо, но прямо сообщает, что либидо сохранено и сейчас находится в обычном состоянии; не считать это самостоятельным снижением');baselineLibido.profileExcluded=true;return baselineLibido;}
 if(id==='dx_hernia'&&/(?:пупочн[а-яё]*|пахов[а-яё]*|брюшн[а-яё]*\s+грыж)/i.test(t)&&/\b(?:19|20)\d{2}\b/.test(t)&&!/(?:сейчас|до\s+сих\s+пор|в\s+настоящее\s+время)[^.;·\n]{0,55}(?:выпяч|вылез|бол|беспок|грыж)|(?:выпяч|вылез|бол|беспок)[^.;·\n]{0,55}(?:сейчас|до\s+сих\s+пор|грыж)/i.test(t)){var datedHerniaHistory=decision('dated-abdominal-hernia-current-status-unclear','surg',2,'Грыжа передней брюшной стенки указана датированным прошлым диагнозом; текущие проявления не описаны, поэтому не считать её активным перспективным диагнозом без уточнения статуса','Уточнить, выполнялась ли операция по поводу грыжи, сохраняется ли сейчас выпячивание или боль и имеются ли актуальные документы');datedHerniaHistory.profileExcluded=true;return datedHerniaHistory;}
 if(id==='dx_hernia'&&/(?:в\s+школьн[а-яё]*\s+год[а-яё]*|в\s+детств[а-яё]*|в\s+возрасте\s+(?:до\s+\d{1,2}|(?:[0-9]|1[0-5])(?:\s+и\s+(?:[0-9]|1[0-5]))?)\s+лет)[^.;·\n]{0,100}(?:поставил[а-яё]*|диагностирова[а-яё]*|обнаружил[а-яё]*|грыж[а-яё]*)|(?:поставил[а-яё]*|диагностирова[а-яё]*|обнаружил[а-яё]*|грыж[а-яё]*)[^.;·\n]{0,100}(?:в\s+школьн[а-яё]*\s+год[а-яё]*|в\s+детств[а-яё]*|в\s+возрасте\s+(?:до\s+\d{1,2}|(?:[0-9]|1[0-5])(?:\s+и\s+(?:[0-9]|1[0-5]))?)\s+лет)/i.test(t)&&!/(?:сейчас|до\s+сих\s+пор|в\s+настоящее\s+время)[^.;·\n]{0,45}(?:выпяч|вылез|бол|беспок|грыж)|(?:выпяч|вылез|бол|беспок)[^.;·\n]{0,45}(?:сейчас|до\s+сих\s+пор|грыж)/i.test(t)){var childhoodAbdominalHernia=decision('childhood-abdominal-hernia-history-only','surg',null,'Пупочная грыжа указана как диагноз из школьного/детского возраста; текущие проявления не описаны, поэтому оставить только анамнез и уточнить текущий статус без степени направления','Уточнить, есть ли сейчас выпячивание или другие проявления грыжи, выполнялась ли операция и сохранились ли медицинские документы');childhoodAbdominalHernia.profileExcluded=true;return childhoodAbdominalHernia;}
 if(id==='dx_hernia'&&/(?:был[а-яё]*|имел[а-яё]*|лечил[а-яё]*)[^.;·\n]{0,45}(?:пупочн[а-яё]*|пахов[а-яё]*|брюшн[а-яё]*\s+грыж)|(?:пупочн[а-яё]*|пахов[а-яё]*|брюшн[а-яё]*\s+грыж)[^.;·\n]{0,45}(?:был[а-яё]*|в\s+детств|в\s+\d{1,2}\s*лет|раньше|ранее)/i.test(t)&&!/(?:сейчас|до\s+сих\s+пор|в\s+настоящее\s+время)[^.;·\n]{0,45}(?:выпяч|вылез|бол|беспок|грыж)|(?:выпяч|вылез|бол|беспок)[^.;·\n]{0,45}(?:сейчас|до\s+сих\s+пор|грыж)/i.test(t)){var pastAbdominalHernia=decision('past-abdominal-hernia-current-status-unclear','surg',2,'Грыжа передней брюшной стенки указана только в прошлом; без текущего выпячивания или симптомов оставить сомнительную хирургию до уточнения статуса','Уточнить, сохраняется ли сейчас грыжа/выпячивание, проводилась ли операция и есть ли текущая боль или другие проявления');pastAbdominalHernia.profileExcluded=true;return pastAbdominalHernia;}
 if(id==='bulge'&&/(?:раньше|ранее|в\s+прошлом)[^.;·\n]{0,70}(?:выпяч|грыж|такое\s+было)/i.test(t)&&/(?:сейчас[^.;·\n]{0,50}(?:нет|не\s+видно|не\s+прояв|меньше\s+(?:это\s+)?прояв)|(?:нет|не\s+видно)[^.;·\n]{0,35}сейчас)/i.test(t)){var resolvedHerniaBulge=decision('past-hernia-bulge-explicitly-not-current','surg',null,'Выпячивание описано как прежнее; клиент прямо уточняет, что сейчас оно отсутствует или выражено меньше, поэтому не считать его текущим признаком грыжи');resolvedHerniaBulge.profileExcluded=true;resolvedHerniaBulge.noComplaintTests=true;return resolvedHerniaBulge;}
 // Diagnosis routing may use the same reviewed spelling correction as recognition,
 // while the source quote and displayed patient wording remain untouched.
 var diagnosisText=norm(env&&env.correctEvidenceText?env.correctEvidenceText(t):t);
 if(id==='dxn77'&&/(?:балан[оа]постит|балонопостит)/.test(diagnosisText)){var reportedBalanoposthitis=decision('balanoposthitis-current-status','urol',2,'Хронический баланопостит назван как диагноз уролога; активность сейчас не описана, поэтому оставить сомнительную урологию без автоматической панели','Уточнить, есть ли проявления баланопостита сейчас, когда был последний эпизод и чем подтверждён диагноз');reportedBalanoposthitis.exclusive=false;return reportedBalanoposthitis;}
 if(id==='skin_irrit'&&/высыпания\s+расположены[\s·:]{0,12}обычно\s+их\s+нет/.test(t)){var deniedRash=decision('rash-explicitly-denied','derm',null,'В ответе на вопрос о высыпаниях указано, что обычно их нет; отрицательный ответ не считать активной кожной жалобой');deniedRash.profileExcluded=true;return deniedRash;}
 if(id==='ear_disch'&&/(?:ушн[а-яё]*\s+сер[а-яё]*|сер[а-яё]*\s+пробк[а-яё]*)/i.test(t)&&!/(?:гной|сукровиц|кров[ьи]|гнилостн[а-яё]*\s+выделен)/i.test(t)){var normalEarwax=decision('earwax-not-pathological-otorrhea','ent',null,'Выделения из уха пояснены ушной серой; не считать этот ответ признаком патологического отделяемого или среднего отита');normalEarwax.profileExcluded=true;normalEarwax.noComplaintTests=true;return normalEarwax;}
 if(['dxn60','psoriasis'].indexOf(id)>=0&&/псориаз/.test(t)&&/(?:в\s+детств|в\s+\d{1,2}\s*(?:-\s*\d{1,2}\s*)?класс|в\s+прошл)/.test(t)&&!/(?:сейчас\s+(?:есть|сохраня|обостр)|до\s+сих\s+пор|в\s+настоящее\s+время)/.test(t)&&!env.currentDerm){var childhoodPsoriasis=decision('past-psoriasis-current-status-unclear','derm',2,'Псориаз указан только в анамнезе детства, текущие проявления не описаны; оставить сомнительную оценку и уточнить, бывают ли проявления сейчас','Уточнить, бывают ли сейчас высыпания или другие проявления псориаза и когда они были в последний раз');childhoodPsoriasis.profileExcluded=true;return childhoodPsoriasis;}
 if(id==='heartburn'&&dir==='gastro'){
  var heartburnFacts=env&&env.readContext?env.readContext(it):it.contextFacts;
  if(heartburnFacts&&heartburnFacts.current&&(heartburnFacts.rare||heartburnFacts.veryRare)){
   var independentGI=['g_pain','nausea','vomit','regurg','choke','dysphagia','gi_blood','hemorrhoids','dxn53','anal','tenesmus','stool_alt','stool_dis','stool_hard','stool_loose','constipation','mucus_stool','stool_light','jaundice','rh_pain','bloating','stool_mucus','dx_ulcer','dx_gastritis','syn_dx_gastritis','dx_pancr','syn_dx_pancr','dxn11','dxn12','dxn13','dxn14','dxn15','dxn16','dxn17','dxn18','dxn92','dxn93','dxn117','dxn118','dxn119','dxn120'];
   var hasIndependentGI=(env.all||[]).some(function(other){
    if(other===it||other.family||!other.spec)return false;
    var state=env.readContext?env.readContext(other):other.contextFacts;if(!state||!state.current||state.resolved)return false;
    // Questionnaire items about nausea/vomiting during a headache are owned by
    // the headache episode even though the shared concept's home is GI. They
    // must not make rare reflux independently prospective. Keep a separately
    // described abdominal-pain vomiting episode as GI evidence.
    if(['nausea','vomit'].indexOf(other.id)>=0){var symptomEpisode=norm([other.text,sourceAnswerContext(other),sourcePromptContext(other)].join(' ')),headacheLinked=/(?:тошнот|рвот)[^.;\n]{0,120}(?:головн[а-яё]*\s+бол|мигрен)|(?:головн[а-яё]*\s+бол|мигрен)[^.;\n]{0,120}(?:тошнот|рвот)/i.test(symptomEpisode),abdominalLinked=/(?:тошнот|рвот)[^.;\n]{0,100}(?:бол[а-яё]*\s+в\s+живот|живот[а-яё]*\s+бол)|(?:бол[а-яё]*\s+в\s+живот|живот[а-яё]*\s+бол)[^.;\n]{0,100}(?:тошнот|рвот)/i.test(symptomEpisode);if(headacheLinked&&!abdominalLinked)return false;}
    if(independentGI.indexOf(other.id)>=0)return true;
    return other.id==='weightloss'&&/(?:\d+(?:[,.]\d+)?\s*(?:кг|килограмм)|\d+\s*(?:килограмм|кг))/i.test(norm(other.text||''));
   });
   if(!hasIndependentGI){var rareHeartburn=decision('rare-heartburn-without-independent-gi','gastro',2,'Редкая изжога без других значимых текущих желудочно-кишечных оснований не открывает перспективный профиль пищевода и желудка; остальные жалобы оцениваются отдельно');rareHeartburn.profileExcluded=true;return rareHeartburn;}
  }
 }
 if(id==='weightloss'&&/(?:плохо\s+питал[а-яё]*|плохо\s+ел[а-яё]*|почти\s+не\s+ел[а-яё]*)/.test(t)&&/(?:похуд[а-яё]*|сбросил[а-яё]*|потерял[а-яё]*\s+вес)[^.;·\n]{0,35}\d+\s*(?:[-–]\s*\d+\s*)?кг[^.;·\n]{0,35}за\s*\d+\s*(?:[-–]\s*\d+\s*)?\s*дн[яей]*/.test(t)){var acuteWeightLoss=decision('rapid-weight-loss-with-low-intake','endo',2,'Быстрое снижение веса на фоне недели плохого питания; не трактовать как необъяснённый red flag, уточнить динамику и питание','Уточнить исходный и текущий вес, сроки изменения массы тела и питание');acuteWeightLoss.profileExcluded=true;return acuteWeightLoss;}
 if(id==='weightloss'&&!/(?:\d+(?:[,.]\d+)?\s*(?:кг|килограмм)|(?:похуд|снизил[а-яё]*\s+вес)[^.;·\n]{0,35}\d+\s*(?:кг|килограмм))/i.test(norm((it.text||'')+' '+t))){var unquantifiedLoss=decision('unquantified-weight-loss-endo','endo',2,'Снижение массы тела отмечено без количества; требуется уточнить динамику и не считать эту отметку самостоятельным red flag для перспективного тиреоидного профиля','Уточнить исходный и текущий вес, количество потерянных килограммов и темп снижения массы тела');unquantifiedLoss.exclusive=false;return unquantifiedLoss;}
 var activeEdema=env?currentEdemaItems(env.all||[],env.readContext):[];
 if(id==='edema'&&renalEdemaPattern(activeEdema).renal&&activeEdema[0]===it){var renalEdema=decision('bilateral-edema-renal-assessment','urol',2,'Текущие симметричные периферические отёки с ямкой и ночным уменьшением либо сочетанием отёков лица и ног требуют проверки почечной причины');renalEdema.exclusive=false;return renalEdema;}
 if(id==='weak_stream'&&/затруднен[а-яё]*[^.;·\n]{0,40}мочеиспускан/i.test(norm((it.text||'')+' '+t))&&!/(?:слаб[а-яё]*\s+стру[яи]|натужива|остаточн[а-яё]*\s+моч|не\s+полностью\s+опорожн|ночн[а-яё]*\s+(?:встав|мочеисп)|(?:более|больше|свыше|>)\s*10\s*раз)/i.test(norm((it.text||'')+' '+t))&&!(env.all||[]).some(function(other){if(other===it||other.family||!other.spec||other.id==='weak_stream'||home(other.spec.home)!=='urol')return false;var facts=env.readContext&&env.readContext(other);return !facts||facts.current&&!facts.resolved;})){var unquantifiedHesitancy=decision('unquantified-urinary-hesitancy','urol',2,'Указано затруднение мочеиспускания без описания характера, частоты или выраженности; оставить сомнительное направление и уточнить проявления','Уточнить, как именно проявляется затруднение: слабая струя, натуживание, необходимость повторного мочеиспускания, частота и длительность симптома');unquantifiedHesitancy.profileExcluded=true;unquantifiedHesitancy.exclusive=false;return unquantifiedHesitancy;}
 if(id==='cough'&&/(?:из\s*[-–—]?\s*за|изза|потому\s+что|связан[а-яё]*\s+с|на\s+фоне)\s+(?:заложен[а-яё]*\s+)?(?:нос[а-яё]*|ринит[а-яё]*|пазух[а-яё]*)/i.test(t)&&(env.all||[]).some(function(other){
  if(other===it||other.family||!other.hasCx||['nose','nasal_disch','anosmia','ozena','sneeze'].indexOf(other.id)<0)return false;
  var facts=env.readContext&&env.readContext(other);return facts?facts.current&&!facts.resolved:true;
 })){var nasalAttributedCough=decision('cough-attributed-to-active-nasal-context','ent',null,'Кашель прямо связан клиентом с текущими носовыми симптомами; не использовать этот эпизод как самостоятельное основание пульмонологии','Уточнить, возникает ли кашель только вместе с носовыми симптомами или также независимо от них, и есть ли отдельные нижнедыхательные проявления');nasalAttributedCough.profileExcluded=true;nasalAttributedCough.routeOnly=true;return nasalAttributedCough;}
 if(['num_bp_susp','num_bp_dx'].indexOf(id)>=0&&/(?:один\s+раз|однократн[а-яё]*|разов[а-яё]*)/.test(t)&&/(?:повторно\s+не\s+(?:провер|измер)|не\s+(?:провер|измер)[а-яё]*\s+повторно|не\s+перепровер)/.test(t)){var singleUnrecheckedPressure=decision('single-elevated-bp-needs-confirmation','cardio',2,'Зафиксировано одно повышенное измерение давления, повторная проверка не проводилась; оставить сомнительную оценку без автоматического профиля гипертензии','Повторить измерение давления в разные дни и уточнить, есть ли заключение врача о гипертензии');singleUnrecheckedPressure.exclusive=false;singleUnrecheckedPressure.profileExcluded=true;return singleUnrecheckedPressure;}
 if(id==='gi_blood'&&/(?:кров[ьи]\s+и\s+ч[её]рн[а-яё]*\s+стул[^.;·\n]{0,40}не\s+видел|не\s+видел[^.;·\n]{0,40}(?:кров[ьи]|ч[её]рн[а-яё]*\s+стул))/i.test(t)&&(env.all||[]).some(function(other){var h=norm(other.text||'');return ['hemorrhoids','dxn53'].indexOf(other.id)>=0&&/(?:похоже\s+на|предположительно|возможно)[^.;·\n]{0,35}геморро/.test(h)&&/(?:один\s+раз|не\s+было\s+повтор|повтор[а-яё]*\s+не\s+было|не\s+повторял)/.test(h);})){var historicalHemorrhoidBlood=decision('no-current-gi-bleeding-after-single-suspected-hemorrhoid','gastro',null,'Кровь в стуле сейчас отрицается; был только единичный давний эпизод после твёрдого стула с неподтверждённым предположением о геморрое, повторов не было');historicalHemorrhoidBlood.profileExcluded=true;return historicalHemorrhoidBlood;}
 if(['hemorrhoids','dxn53'].indexOf(id)>=0&&/(?:геморро[а-яё]*|геморроид[а-яё]*)/.test(t)&&!/(?:похоже\s+на|предположительно|возможно|может\s+быть|подозревал[а-яё]*)[^.;·\n]{0,35}геморро/.test(t)){var reportedHemorrhoid=decision('reported-hemorrhoid-diagnosis-review','surg',1,'Клиент прямо сообщает о диагнозе геморроя; по принятому правилу названный диагноз сохраняет перспективное хирургическое направление и после лечения, даже если сейчас жалоб нет');reportedHemorrhoid.exclusive=false;return reportedHemorrhoid;}
 if(['hemorrhoids','dxn53'].indexOf(id)>=0&&/(?:похоже\s+на|предположительно|возможно)[^.;·\n]{0,35}геморро/.test(t)&&/(?:один\s+раз|не\s+было\s+повтор|повтор[а-яё]*\s+не\s+было|не\s+повторял)/.test(t)&&!/(?:диагноз[^.;·\n]{0,30}(?:установлен|подтвержден)|подтвержд[а-яё]*\s+геморро|установленн[а-яё]*\s+геморро)/.test(t)){var uncertainResolvedHemorrhoid=decision('single-resolved-suspected-hemorrhoid','gastro',2,'Один давний эпизод крови после твёрдого стула, врач предположил геморрой, повторов нет; не считать установленным хронический геморрой с частыми обострениями','Уточнить, подтверждался ли геморрой врачом и повторялись ли кровь или другие симптомы');uncertainResolvedHemorrhoid.profileExcluded=true;return uncertainResolvedHemorrhoid;}
 if(['blind','dxn79'].indexOf(id)>=0&&/цветов[а-яё]*\s+слепот/i.test(t)&&/(?:проводил[а-яё]*\s+провер[а-яё]*\s+зрен|таблиц[а-яё]*\s+сивцев|провер[а-яё]*\s+цветов[а-яё]*\s+зрен)/i.test(norm(env.text||''))&&!/(?:диагноз|диагностир|установлен|подтвержден)[^.;\n]{0,50}(?:цветов[а-яё]*\s+слепот|дальтонизм)/i.test(norm(env.text||''))){var colorVisionTest=decision('color-vision-check-not-blindness','ophth',null,'Упоминание проверки цветового зрения не является диагнозом слепоты или снижения зрения');colorVisionTest.profileExcluded=true;return colorVisionTest;}
 if(['halos','scotoma'].indexOf(id)>=0&&sunlightVisualContext(env)){var sunLimitedVisual=decision('sun-gaze-visual-phenomena-clarification','ophth',null,'Круги и пятно описаны только при взгляде на солнце, а клиент отдельно сообщает, что видит хорошо и зрительных жалоб нет; не повышать офтальмологию по этим пунктам',id==='scotoma'?'Уточнить, появляется ли пятно только при взгляде на солнце или бывает и в обычных условиях, и сохраняется ли после отвода взгляда':null);sunLimitedVisual.profileExcluded=true;return sunLimitedVisual;}
 if(id==='l_bridge'&&!(env.all||[]).some(function(other){return !other.family&&['nose','nasal_disch','anosmia','ozena','nosebleed','sneeze'].indexOf(other.id)>=0;})){var isolatedNasalBridgePain=decision('isolated-nasal-bridge-pain-needs-context','neuro',null,'Боль в области переносицы указана как локализация боли без других текущих носовых симптомов; не использовать её одну для перспективного профиля риносинусита','Уточнить, есть ли одновременно заложенность или выделения из носа, снижение обоняния и как долго это продолжается');isolatedNasalBridgePain.profileExcluded=true;isolatedNasalBridgePain.routeOnly=true;return isolatedNasalBridgePain;}
 if(id==='ozena'){
  var linkedPostCovidSmell=(env.all||[]).some(function(other){return !other.family&&other.id==='anosmia'&&/(?:после|после перенес[её]нн[а-яё]*|на фоне)[^.;·\n]{0,30}ковид|ковид[^.;·\n]{0,30}(?:сниж[а-яё]*\s+обонян|потер[а-яё]*\s+обонян|сниж[а-яё]*\s+вкус)/i.test(norm(other.text||''));});
  var shortRareNosebleed=(env.all||[]).some(function(other){return !other.family&&other.id==='nosebleed'&&/(?:редк|изредк|пару\s+раз)/i.test(norm(other.text||''))&&/(?:менее\s*(?:10|десяти)|до\s+10)\s*минут/i.test(norm(other.text||''));});
  var reducedSmellOrObstruction=(env.all||[]).some(function(other){return !other.family&&other.id==='anosmia'&&!/(?:не\s+(?:снижен|беспокоит)|нет\s+(?:снижен|обонян)|отриц)/i.test(norm(other.text||''));})||(env.all||[]).some(function(other){return !other.family&&other.id==='nose'&&!/(?:не\s+(?:затруднен|заложен)|нет\s+(?:затруднен|заложен)|отриц)/i.test(norm(other.text||''));});
  var foulNasalDischarge=(env.all||[]).some(function(other){return !other.family&&['nasal_disch','ozena'].indexOf(other.id)>=0&&/(?:зловон|вонюч|гнилостн[а-яё]*\s+запах)/i.test(norm(other.text||''));});
  if((linkedPostCovidSmell&&shortRareNosebleed||reducedSmellOrObstruction)&&!foulNasalDischarge){var limitedNasalProfile=decision('crusting-smell-without-foul-discharge','ent',2,'Регулярные корки в носу со снижением обоняния и/или затруднённым носовым дыханием, но без описания зловонных выделений, оставляют сомнительный ЛОР-профиль; оснований повышать озену до перспективной недостаточно');limitedNasalProfile.profileExcluded=true;return limitedNasalProfile;}
 }
 if(id==='hyperpig'&&(env.all||[]).some(function(other){return !other.family&&other.id==='ag_unmapped_acanthosis';})){var acanthosisPigmentation=decision('hyperpigmentation-linked-to-acanthosis-review','derm',null,'Галочка гиперпигментации связана с отдельно упомянутым возможным чёрным акантозом; направить кожное проявление на уточнение и не использовать его как самостоятельный эндокринный вклад','');acanthosisPigmentation.profileExcluded=true;return acanthosisPigmentation;}
 if(id==='hyperpig'){
  var independentEndocrinePigmentContext=(env.all||[]).some(function(other){return other!==it&&!other.family&&['striae','bp_crisis','hypokal','galactorrhea','acro','thyroid','weightloss','underweight','polyuria','polydipsia','num_glucose_high'].indexOf(other.id)>=0;});
  if(!independentEndocrinePigmentContext){var isolatedHyperpigmentation=decision('isolated-hyperpigmentation-not-adrenal-profile','derm',null,'Неуточнённая гиперпигментация без самостоятельных эндокринных признаков не создаёт профиль надпочечниковой недостаточности; кожные диагнозы, включая отдельно названное витилиго, оцениваются в дерматологии','');isolatedHyperpigmentation.profileExcluded=true;return isolatedHyperpigmentation;}
 }
 if(id==='ag_pancreas_thickening'){
  var independentGI=(env.all||[]).some(function(other){return other!==it&&!other.family&&other.id!=='ag_pancreas_thickening'&&other.spec&&other.spec.home==='gastro'&&other.hasCx&&!other.spec.reviewOnly&&other.spec.sig!=='noise';});
  var pancreasFinding=decision('pancreas-thickening-report-context-only','gastro',null,'Короткое описание утолщения поджелудочной железы без текста заключения не является названным диагнозом и само не повышает степень направления',independentGI?'Уточнить точную формулировку заключения УЗИ поджелудочной железы, дату исследования и рекомендации врача; не считать короткое описание самостоятельным диагнозом':null);
  pancreasFinding.profileExcluded=true;return pancreasFinding;
 }
 if(id==='thrombosis'&&it.family){var familyClotHistory=decision('family-thrombosis-history-needs-context','hemat',null,'Тромбоз у родственника без названной тромбофилии клиента остаётся семейным анамнезом; не повышать гематологию и не назначать тромбофилическую панель только по этому факту');familyClotHistory.profileExcluded=true;return familyClotHistory;}
 if(id==='weightloss'&&/вес[^.;\n]{0,90}(?:не\s+(?:изменчив|менял[сяась]*|меняется|снижался)|стабил)|(?:не\s+(?:изменчив|менял[сяась]*|меняется|снижался))[^.;\n]{0,70}вес/i.test(t)){var stableWeight=decision('weight-loss-checkbox-contradicted-by-stable-weight','gastro',null,'Комментарий прямо сообщает, что масса тела оставалась неизменной; не использовать выбранный пункт о снижении веса как активный признак');stableWeight.profileExcluded=true;return stableWeight;}
 if(id==='n_seiz'&&(env.all||[]).some(function(other){
  if(other.family||other.id!=='syncope')return false;
  var tSyn=norm(other.text||''),plain=/(?:просто\s+)?(?:терял|теряю|потерял)\s+(?:лишь\s+)?сознани[ея]|просто\s+обморок/i.test(tSyn);
  var detailed=detailedNonconvulsiveSyncope(tSyn);
  if(!plain&&!detailed)return false;
  var seizureAnswers=(it.units||[]).map(function(u){return u.answer&&u.answer.id;}).filter(Boolean);
  return plain&&seizureAnswers.length&&(other.units||[]).some(function(u){return u.answer&&seizureAnswers.indexOf(u.answer.id)>=0;})||detailed;
 })){var plainSyncopeComment=decision('convulsion-checkbox-reframed-as-ordinary-syncope','neuro',null,'Подробное описание потери сознания не подтверждает судорожный эпизод; оценивать его как обычный обморок по кардиологическим правилам');plainSyncopeComment.profileExcluded=true;return plainSyncopeComment;}
 if(id==='n_absence'&&/(?:несвязанн[а-яё]*\s+реч|нарушени[а-яё]*\s+реч)/i.test(t)&&/(?:быстро\s+говор|много\s+и\s+быстро\s+говор|не\s+успева[а-яё]*\s+за\s+(?:своими\s+)?мысля)/i.test(t)){var rapidSpeechExplanation=decision('rapid-speech-explains-incoherent-speech-checkbox','neuro',null,'Пояснение описывает быструю речь и то, что мысли опережают речь, а не эпизоды потери контакта или нарушения речи; не создавать пароксизмальный неврологический профиль');rapidSpeechExplanation.profileExcluded=true;rapidSpeechExplanation.exclusive=false;return rapidSpeechExplanation;}
 if(id==='dxn43'&&(/контактн[а-яё]*\s+дерматит/i.test(t)||/\bL23\.8\b/i.test(t))){var contactDermatitis=decision('contact-dermatitis-not-chronic-dermatosis','derm',2,'Контактный дерматит (L23.8) не приравнивать к хроническому распространённому дерматозу; оценивать его отдельно по актуальным кожным проявлениям');contactDermatitis.profileExcluded=true;contactDermatitis.exclusive=false;return contactDermatitis;}
 var blankingContext=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 if(id==='n_absence'&&/(?:родственник[а-яё]*|родител[а-яё]*|окружающ[а-яё]*|другие\s+замечали|мне\s+говорят|замеча[а-яё]*\s+что)/i.test(blankingContext)&&/(?:замира|завис|выпада[а-яё]*\s+из\s+разговор)/i.test(blankingContext)&&!/(?:задум|обдум|в\s+облаках|смотр[а-яё]*\s+в\s+точк[ау][^.;]{0,45}дум|думать|много\s+мысл|отвлека[а-яё]*|реша[а-яё]*\s+прямо\s+сейчас|дум[а-яё]*\s+о\s+(?:ч[её]м-то|посторонн[а-яё]*|сво[её]м)|к\s+разговору[^.;]{0,40}не\s+относ)/i.test(blankingContext)){return decision('observer-reported-blanking-needs-assessment','neuro',2,'Короткие эпизоды замирания замечают окружающие, но не уточнено, осознаёт ли их клиент; сохранить сомнительную неврологию до уточнения','Уточнить, замечает ли клиент эпизоды сам, может ли ответить во время них и помнит ли происходившее после эпизода');}
 if(id==='lab_rbc_up'&&!/(?:эритроцит[а-яё]*|гемоглобин)[^.;\n]{0,30}\d|\d[^.;\n]{0,25}(?:эритроцит[а-яё]*|гемоглобин)/i.test(t)){var rbcUnquantified=decision('unquantified-rbc-elevation','hemat',2,'Повышение эритроцитов/гемоглобина указано без значения и референса; требуется повторный общий анализ крови','Уточнить прежние значения, референсы и дату анализа');rbcUnquantified.profileExcluded=true;return rbcUnquantified;}
 if(id==='ag_suspected_cerebellar_mri')return decision('suspected-cerebellar-mri','neuro',2,'По словам клиента, после МРТ было подозрение на проблему с мозжечком; точная формулировка заключения не приведена','Уточнить точную формулировку МРТ, дату исследования и рекомендации невролога');
 if(['dysuria','weak_stream'].indexOf(id)>=0&&/(?:только|исключительно)[^.;\n]{0,55}(?:общественн[а-яё]*\s+(?:туалет|мест)|туалет[а-яё]*[^.;\n]{0,30}общественн)|(?:общественн[а-яё]*\s+(?:туалет|мест)|туалет[а-яё]*[^.;\n]{0,30}общественн)[^.;\n]{0,55}(?:только|исключительно)/i.test(t)){var situationalVoiding=decision('public-restroom-only-voiding','urol',null,'Затруднение мочеиспускания указано только в общественном туалете; иных урологических проявлений в этом ответе нет','Уточнить, бывает ли затруднение мочеиспускания дома или в других обстоятельствах');situationalVoiding.profileExcluded=true;return situationalVoiding;}
 if(id==='dxn111'&&/(?:у\s+(?:родственниц[а-яё]*|мам[а-яё]*|отц[а-яё]*|пап[а-яё]*|сестр[а-яё]*|брат[а-яё]*|бабушк[а-яё]*|дедушк[а-яё]*|родител[а-яё]*)|родственник[а-яё]*\s+выявил)/i.test(t)){
  var relativeImmuneDx=decision('relative-immunodeficiency-not-patient-diagnosis','hemat',2,'Первичный иммунодефицит явно отнесён к родственнику; не показывать его как диагноз клиента. Личные жалобы/частые инфекции оцениваются отдельно','Уточнить, выявлялся ли иммунодефицит у самого клиента или только у родственницы');
  relativeImmuneDx.familyReview=true;relativeImmuneDx.profileExcluded=true;return relativeImmuneDx;
 }
 if(/ответ\s*\(?\s*нет\s*\)?[^.;\n]{0,60}не\s+(?:выби|выбив|сним|снима)/i.test(t))return decision('questionnaire-negative-answer-stuck','neuro',null,'В экспорте отмечено, что выбран/не снимается ответ «нет»; подпись вопроса не считать подтверждением симптома');
 var focalFaceSpeechCluster=(env.all||[]).some(function(other){return !other.family&&other.id==='numb'&&/(?:одной\s+половин[а-яё]*\s+лиц|половин[а-яё]*\s+лиц[а-яё]*[^.;·\n]{0,45}(?:слабост|онем)|(?:слабост|онем)[^.;·\n]{0,45}половин[а-яё]*\s+лиц)/i.test(norm(other.text||''));})&&(env.all||[]).some(function(other){return !other.family&&other.id==='n_absence'&&/несвязанн[а-яё]*\s+реч/i.test(norm(other.text||''));});
 var migraineFaceSpeechContext=focalFaceSpeechCluster&&(env.all||[]).some(function(other){var h=norm(other.text||'');return !other.family&&other.id==='headache'&&other.block===it.block&&/(?:односторонн|пульсирующ)/i.test(h)&&/(?:свето|фотофоб|шумо|фонофоб)/i.test(h)&&/(?:физическ[а-яё]*\s+нагрузк|более\s+3\s*час|свыше\s+3)/i.test(h);});
 if(focalFaceSpeechCluster&&['numb','weakness','paresis','n_absence'].indexOf(id)>=0){var focalFaceSpeechReview=decision(migraineFaceSpeechContext?'migraine-context-face-weakness-speech-vascular-review':'focal-face-weakness-speech-needs-clarification','neuro',migraineFaceSpeechContext?1:null,migraineFaceSpeechContext?'Односторонняя слабость/онемение лица и замеченная окружающими несвязная речь сочетаются с выраженным мигренеподобным приступом; по решению владельца сосудистый профиль перспективный':'Есть слабость/онемение половины лица и сообщение окружающих о несвязной речи, но длительность, восстановление и актуальность эпизода не уточнены; до уточнения не присваивать этому кластеру степень направления','Уточнить эпизод слабости/онемения половины лица: когда и сколько длился, полностью ли восстановились сила и чувствительность, есть ли нарушения речи сейчас и что именно замечают окружающие');focalFaceSpeechReview.profileExcluded=true;if(migraineFaceSpeechContext)focalFaceSpeechReview.exclusive=false;return focalFaceSpeechReview;}
 var weaknessContext=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 if(id==='paresis'&&/одна\s+конечност[а-яё]*\s+работает\s+хуже\s+другой/i.test(weaknessContext)){
  var jointFunctionDifference=(env.all||[]).some(function(other){if(other===it||other.family||other.id!=='joints')return false;var text=norm(other.text||'');return /(?:колен[а-яё]*|голеностоп[а-яё]*|плечев[а-яё]*|локтев[а-яё]*|тазобедрен[а-яё]*|стоп[а-яё]*|кист[а-яё]*)/.test(text)&&/(?:хуже|слабее|не\s+справля[а-яё]*)/.test(text)&&/(?:нагрузк|ходьб|движени)/.test(text);});
  var matchingOrthopedicJoint=(env.all||[]).some(function(other){if(other===it||other.family||other.id!=='joints'||other.block!=='ortho')return false;var text=norm(other.text||'');return /(?:бол[ьи]|ограничен|нагрузк|хром|сустав)/.test(text)&&/(?:колен|голеностоп|плеч|локт|тазобедрен|стоп|кист)/.test(text);});
  if(jointFunctionDifference&&matchingOrthopedicJoint){var jointAsymmetry=decision('limb-asymmetry-explained-by-joint-function','neuro',null,'Асимметрия функции в комментарии относится к конкретному суставу с отдельной ортопедической жалобой; не считать её неврологической слабостью','Уточнить неврологическую слабость только при наличии отдельного от суставной боли/ограничения снижения мышечной силы');jointAsymmetry.profileExcluded=true;jointAsymmetry.absorbedBy='ortho';return jointAsymmetry;}
 }
 if(id==='paresis'&&/одна\s+конечност[а-яё]*\s+работает\s+хуже\s+другой/i.test(weaknessContext)&&/(?:из-за|из\s+за)[^.;·\n]{0,70}(?:гигром[а-яё]*|шишк[а-яё]*|кист[а-яё]*|суставн[а-яё]*\s+образовани[а-яё]*|локальн[а-яё]*\s+травм[а-яё]*)|(?:гигром[а-яё]*|шишк[а-яё]*|образовани[а-яё]*\s+в\s+сустав[а-яё]*)[^.;·\n]{0,70}(?:не\s+напряг|не\s+нагруж|из-за|из\s+за)/i.test(weaknessContext)&&!/(?:внезапн|резк[а-яё]*\s+начал|временн[а-яё]*\s+слаб|преходящ[а-яё]*\s+слаб|парез|паралич|не\s+может\s+(?:двигать|поднять)|не\s+двигается|сила\s+в\s+(?:руке|ноге)\s+сниз)/i.test(weaknessContext)){var localLimbCause=decision('limb-asymmetry-explained-by-local-orthopedic-cause','neuro',null,'Асимметрия работы конечности прямо объяснена локальным образованием/проблемой сустава и избеганием нагрузки; сама по себе она не подтверждает неврологический парез','Уточнить, есть ли отдельное снижение мышечной силы вне боли или ограничения из-за локальной проблемы');localLimbCause.profileExcluded=true;return localLimbCause;}
 if(id==='paresis'&&/одна\s+конечност[а-яё]*\s+работает\s+хуже\s+другой/i.test(weaknessContext)&&!/(?:внезапн|резк[а-яё]*\s+начал|временн[а-яё]*\s+слаб|преходящ[а-яё]*\s+слаб|парез|паралич|не\s+может\s+(?:двигать|поднять)|не\s+двигается|сила\s+в\s+(?:руке|ноге)\s+снизил)/i.test(weaknessContext)){
  var vagueLimbAsymmetry=decision('unverified-limb-asymmetry-needs-assessment','neuro',2,'Отмечено, что конечность работает хуже другой, но снижение силы, внезапное начало или стойкий дефицит не описаны; не повышать сосудистый профиль до выяснения','Уточнить, есть ли именно снижение мышечной силы, когда оно началось (внезапно или постепенно), постоянно ли сохраняется и какие движения ограничены');
  vagueLimbAsymmetry.exclusive=false;return vagueLimbAsymmetry;
 }
 if(id==='paresis'&&/(?:был[ао]?\s+)?(?:временн[а-яё]*|преходящ[а-яё]*)\s+слабост|слабост[а-яё]*[^.;\n]{0,35}(?:был[ао]?\s+)?(?:временн[а-яё]*|преходящ[а-яё]*)/i.test(weaknessContext)&&!/(?:сейчас|постоянн[а-яё]*|сохраняет[а-яё]*|стойк[а-яё]*|не\s+может\s+(?:двигать|ходить)|парез|не\s+двигается)[^.;\n]{0,50}слабост|слабост[^.;\n]{0,50}(?:сейчас|постоянн[а-яё]*|сохраняет[а-яё]*|стойк[а-яё]*|парез)/i.test(weaknessContext)){
  var transientWeakness=decision('transient-limb-weakness-needs-neuro-assessment','neuro',2,'Указан временный эпизод слабости без подтверждения текущего или стойкого двигательного дефицита; не повышать профиль инсульта/ТИА выше сомнительного, независимые симптомы учитывать отдельно','Уточнить, когда был эпизод, сколько длился, полностью ли восстановилась сила и есть ли слабость сейчас');
  transientWeakness.profileExcluded=true;return transientWeakness;
 }
 if(id==='paresis'&&/(?:с\s+детства|с\s+рождения|врожд[а-яё]*)/i.test(t)&&/(?:рук[а-яё]*|ног[а-яё]*|конечност[а-яё]*)/i.test(t)){
  var childhoodWeakness=decision('childhood-onset-limb-weakness','neuro',2,'Слабость конечности указана с детства/рождения; не считать её последствием инсульта без отдельного анамнеза приобретённого события','Уточнить, была ли причина слабости установлена в детстве и менялась ли функция конечности со временем');
  childhoodWeakness.profileExcluded=true;return childhoodWeakness;
 }
 if(id==='dxn112'&&it.spec.re&&!new RegExp(it.spec.re.source,it.spec.re.flags.replace(/[gy]/g,'')).test(env.KB.normalizeLay(source)))return decision('cns-tumor-not-explicitly-reported','neuro',null,'Не считать опухоль ЦНС названным диагнозом, если в источнике есть только неспецифические симптомы; профиль опухоли требует прямого упоминания заболевания');
 if(id==='raynaud'&&/(?:не\s+замечал[а-яё]*|не\s+обращал[а-яё]*\s+внимани[ея]|не\s+наблюдал[а-яё]*|не\s+знаю)/i.test(t)&&!/(?:белеют|синеют|краснеют|становятся\s+(?:бел|син|красн|фиолет)|пальц[а-яё]*\s+(?:бел|син|красн|фиолет))/i.test(t))return decision('raynaud-color-change-not-observed','rheum',null,'Клиент прямо указывает, что изменения цвета пальцев не замечал; не считать это положительным признаком Рейно');
 if(id==='raynaud'&&/(?:на\s+(?:левой|правой|этой|той)\s+ноге|на\s+ней|на\s+руке)[^.;·\n]{0,60}(?:сижу|сидел[а]?|сдавил[а]?|пережал[а]?|отлежал[а]?)|(?:сижу|сидел[а]?|сдавил[а]?|пережал[а]?|отлежал[а]?)[^.;·\n]{0,60}(?:ног[еуы]|рук[еуы]|на\s+ней)/i.test(t)){var positionalColorChange=decision('positional-color-change-not-raynaud','rheum',null,'Изменение цвета прямо связано с давлением/положением конечности при сидении или пережатии; не считать этот эпизод признаком Рейно');positionalColorChange.profileExcluded=true;return positionalColorChange;}
 if(id==='raynaud'&&/(?:постоянн[а-яё]*|всегда)[^.;·\n]{0,60}(?:сине|син[ие][а-яё]*|фиолет)/.test(t)&&!/(?:холод|приступ|эпизод|временами|периодически|меняет[а-яё]*\s+цвет)/.test(t)){var constantFingerColor=decision('persistent-finger-color-needs-context','rheum',2,'Описано постоянное изменение окраски пальцев; связь с холодом и приступообразное изменение цвета не установлены','Уточнить, меняется ли цвет на холоде или приступами, как давно окраска постоянная и есть ли боль');constantFingerColor.profileExcluded=true;constantFingerColor.noComplaintTests=true;return constantFingerColor;}
 if(id==='gyn_pain'&&/(?:анальн[а-яё]*\s+отверст|прям[а-яё]*\s+кишк|боль\s+при\s+дефекац|болезненн[а-яё]*\s+дефекац)/i.test(t)){
  var linkedAnorectalCause=norm([t,it.text||'',p].join(' · '));
  if(/(?:из-за|из\s+за|связан[а-яё]*\s+с|на\s+фоне)[^.;·\n]{0,55}гем+орр?[а-яё]*/i.test(linkedAnorectalCause)){var anorectalPainExplained=decision('perineal-pain-explained-by-hemorrhoid','urol',null,'Боль в анальном отверстии прямо объяснена внутренним геморроем; не считать её независимой урологической жалобой. Геморрой и остальные жалобы оцениваются отдельно');anorectalPainExplained.profileExcluded=true;return anorectalPainExplained;}
  var anorectal=decision('anorectal-pain-not-urogenital','gastro',2,'Боль прямо локализована в анальном отверстии / прямой кишке; не считать её симптомом мужских половых органов. Причину отдельно не устанавливать','Уточнить связь боли с дефекацией, кровью в стуле и ранее установленными аноректальными заболеваниями');
  anorectal.routeOnly=true;return anorectal;
 }
 if(['dxn76','underweight'].indexOf(id)>=0&&(env.all||[]).some(function(other){return other.id==='num_bmi_norm'&&!other.family;})){var bmiAboveThreshold=decision('bmi-above-underweight-threshold','endo',null,'ИМТ выше принятого владельцем порога недостаточной массы (17 и ниже); описание «дефицит массы тела» само по себе не создаёт эндокринологическое направление','');bmiAboveThreshold.profileExcluded=true;return bmiAboveThreshold;}
 if(['underweight','weightloss'].indexOf(id)>=0&&/тощ|худ[а-яё]*/.test(t)&&/(?:хотелось\s+бы|хочу|хотел[а-яё]*\s+бы)\s+(?:весить\s+больше|набрать\s+(?:массу|вес))/.test(t)&&/(?:не\s+могу\s+набрать|при\s+попытк[а-яё]*\s+набрать)/.test(t)&&!/(?:похудел[а-яё]*|потерял[а-яё]*\s+\d|сбросил[а-яё]*\s+\d|снизил[а-яё]*\s+вес|минус\s*\d+(?:[.,]\d+)?\s*кг)/.test(norm(env.text))&&(env.all||[]).some(function(other){return other.id==='num_bmi_norm'&&!other.family;})){var normalBmiBodyBuild=decision('normal-bmi-body-build','endo',null,'Клиент описывает худощавое телосложение и желание набрать вес, но объективный ИМТ в норме и фактического снижения массы не указано; не считать это недостаточной массой тела','');normalBmiBodyBuild.profileExcluded=true;return normalBmiBodyBuild;}
 if(id==='dxn96'&&/(?:предполож|подозр|вроде|кажется|возможн|не\s+увер)/.test(t)&&/ревматоидн[а-яё]*\s+артрит/.test(t)){var suspectedRA=decision('suspected-rheumatoid-arthritis','rheum',2,'Ревматоидный артрит указан как предположение; вклад этого диагноза не выше сомнительного, независимые суставные жалобы оцениваются отдельно','Уточнить, подтвердил ли врач диагноз ревматоидного артрита');suspectedRA.profileExcluded=true;return suspectedRA;}
 if((it.spec.dx||it.spec.noso)&&it.spec.re&&it.spec.re.test(env.KB.normalizeLay(source))&&/(?:диагноз[^.;·\n]{0,30}(?:исключ[а-яё]*|не\s+подтвердил[а-яё]*)|(?:исключил[а-яё]*|не\s+подтвердил[а-яё]*)[^.;·\n]{0,30}диагноз|подозр[а-яё]*[^.;·\n]{0,50}(?:не\s+подтвердил[а-яё]*|исключил[а-яё]*))/.test(t)&&!/(?:не|нельзя)\s+исключ/.test(t)){var excludedSuspectedDiagnosis=decision('suspected-diagnosis-excluded',dir,null,'Подозрение обследовали и диагноз исключили; вклад самого диагноза снять, самостоятельные жалобы оценивать отдельно','Уточнить, каким обследованием исключён диагноз и есть ли заключение');excludedSuspectedDiagnosis.profileExcluded=true;return excludedSuspectedDiagnosis;}
 if((it.spec.dx||it.spec.noso)&&it.spec.re&&/(?:подозр|предполож|вроде|кажется|возможн|не\s+увер|сомневаюсь)/.test(t)&&it.spec.re.test(env.KB.normalizeLay(source))){var suspectedDiagnosis=decision('suspected-diagnosis-doubt',dir,2,'Диагноз указан как предположение или клиент не уверен в его наличии; вклад самого диагноза сомнительный, самостоятельные жалобы учитываются отдельно','Уточнить, устанавливал ли врач диагноз и есть ли заключение/выписка');suspectedDiagnosis.profileExcluded=true;return suspectedDiagnosis;}
 if(id==='dx_hernia'&&/(?:грудн[а-яё]*\s+грыж|грыж[а-яё]*\s*\(?грудн[а-яё]*|сколиоз[^.;]{0,30}грыж|скалиоз[^.;]{0,30}грыж)/.test(t)&&!/(?:пупочн|пахов|белой\s+линии|брюшн|живот)/.test(t)&&(env.all||[]).some(function(other){return other.id==='dx_hernia'&&other!==it&&/грудн[а-яё]*\s+отдел[а-яё]*\s+позвоноч[^\n]{0,100}грыж/.test(norm(other.text||''));})){var thoracicHernia=decision('thoracic-spine-hernia-not-abdominal','ortho',null,'Грудная грыжа уточнена как расположенная в грудном отделе позвоночника; грыжа брюшной стенки этим не установлена');thoracicHernia.profileExcluded=true;thoracicHernia.routeOnly=true;return thoracicHernia;}
 if(id==='dx_hernia'&&!/(?:пупочн|пахов|белой\s+линии|передней\s+брюшной|живот)/.test(t)&&(env.all||[]).some(function(other){return other!==it&&other.id==='dx_disc'&&/(?:межпозвон|м\s*5[01][.]?1|радикулопат|диск[а-яё]*\s+l\d)/i.test(norm(other.text||''));})){var questionnaireSpinalHernia=decision('questionnaire-linked-spinal-hernia-not-abdominal','ortho',null,'В анкете отдельно приведён подтверждающий позвоночный диагноз межпозвонкового диска/радикулопатии; неуточнённое слово «грыжи» в другом разделе относится к этому контексту, если брюшная локализация не названа');questionnaireSpinalHernia.profileExcluded=true;questionnaireSpinalHernia.routeOnly=true;return questionnaireSpinalHernia;}
 if(id==='dx_hernia'&&/(?:протруз|межпозвон|позвон|диск[а-яё]*|поясниц|крестцов|спин[а-яё]*)/.test(norm(t+' '+sourceAnswerContext(it)))&&!/(?:пупочн|пахов|белой\s+линии|передней\s+брюшной|живот)/.test(t)){var spinalHerniaNotAbdominal=decision('spinal-disc-hernia-not-abdominal','ortho',null,'В контексте протрузии/позвоночника слово «грыжа» относится к межпозвонковой грыже, а не к грыже брюшной стенки');spinalHerniaNotAbdominal.profileExcluded=true;spinalHerniaNotAbdominal.routeOnly=true;return spinalHerniaNotAbdominal;}
 if(id==='dxn95'&&/(?:однажды|единственн[а-яё]*\s+случа|единичн[а-яё]*\s+случа|один\s+раз)/.test(t)&&/(?:крапивниц)/.test(t)&&!/(?:хроническ|рецидив|повторя|регулярн|кажд[а-яё]*\s+(?:день|месяц)|до\s+сих\s+пор)/.test(t)){var singleUrticaria=decision('single-urticaria-episode','derm',null,'Указан единичный эпизод крапивницы; хроническая крапивница или повторный ангиоотёк этим не установлены');singleUrticaria.profileExcluded=true;return singleUrticaria;}
 if(id==='dxn95'&&/(?:давно|в\s+прошлом|раньше|в\s+детстве)/.test(t)&&/крапивниц/.test(t)&&!/(?:хроническ|рецидив|повторя|регулярн|до\s+сих\s+пор|сейчас|постоянн)/.test(t)){var pastUrticaria=decision('past-urticaria-unknown-course','derm',2,'Крапивница указана в прошлом, но хроническое или повторное течение не описано','Уточнить длительность, повторяемость и наличие проявлений сейчас');pastUrticaria.profileExcluded=true;return pastUrticaria;}
 if(id==='dxn95'&&/(?:похож[а-яё]*\s+на|на\s*подоби[еи]|наподоби[еи])\s+крапивниц/.test(t)&&!/(?:диагноз|установил|подтвердил)/.test(t)){var urticariaComparison=decision('urticaria-like-description','derm',2,'Клиент сравнивает проявления с крапивницей; установленный хронический диагноз из сравнения не следует','Уточнить заключение врача и характер высыпаний');urticariaComparison.profileExcluded=true;return urticariaComparison;}
 if(id==='dxn26'&&/отит/.test(t)&&/(?:ранее\s+болел|в\s+детстве|в\s+\d+\s*(?:мес|лет)|в\s+раннем\s+возрасте)/.test(t)&&!/(?:хроническ|рецидивирующ|повторяющ|сейчас\s+(?:отит|гно)|текущ[а-яё]*\s+отит)/.test(t)){var oldOtitis=decision('past-otitis-course-unspecified','ent',2,'В прошлом указан отит; хроническое течение не установлено, текущие симптомы ушей учитываются отдельно');oldOtitis.profileExcluded=true;return oldOtitis;}
 var pigmentationText=norm((it.text||'')+' '+source);
 if(id==='hyperpig'&&/(?:кож[а-яё]*[^.;]{0,40}красн|красн[а-яё]*[^.;]{0,40}кож[а-яё]*|гиперпигментац[а-яё]*[^.;\n]{0,40}покраснен[а-яё]*|покраснен[а-яё]*[^.;\n]{0,40}гиперпигментац[а-яё]*)/.test(pigmentationText)&&!/(?:потемн|коричнев|тёмн|темн[её](?:т|ет|ла|ый|ая)|пигмент[а-яё]*\s+пятн)/.test(pigmentationText)){var rednessNotHyperpigmentation=decision('redness-not-hyperpigmentation','endo',null,'Пояснение описывает покраснение кожи, а не потемнение/гиперпигментацию');rednessNotHyperpigmentation.profileExcluded=true;return rednessNotHyperpigmentation;}
 var pustuleAnatomy=norm(source+' '+t+' '+sourceAnswerContext(it));
 if(id==='pustules'&&/(?:горл[а-яё]*|миндалин[а-яё]*|тонзиллит[а-яё]*|ангин[а-яё]*|гнойн[а-яё]*\s+комочк[а-яё]*|пробк[а-яё]*)/i.test(pustuleAnatomy)&&!/(?:кож[а-яё]*|кожн[а-яё]*|на\s+(?:лиц[а-яё]*|спин[а-яё]*|ног[а-яё]*|рук[а-яё]*|кист[а-яё]*|стоп[а-яё]*|ягодиц[а-яё]*|тел[а-яё]*))/i.test(pustuleAnatomy)){var tonsillarExudate=decision('tonsillar-exudate-not-skin-pustule','ent',null,'Гнойные комочки/налёт описаны в контексте горла или миндалин; не переносить их в кожную пиодермию','');tonsillarExudate.profileExcluded=true;tonsillarExudate.routeOnly=true;return tonsillarExudate;}
 var retinoidSkinContext=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 var resolvedRetinoidSkin=/(?:ретиноид|системн[а-яё]*\s+препарат)/.test(retinoidSkinContext)&&/(?:лечил[а-яё]*\s+акне|терапи[а-яё]*[^.;·\n]{0,40}акне)/.test(retinoidSkinContext)&&(/(?:дерматит|сып[а-яё]*)[^.;·\n]{0,90}(?:прош[её]л|исчез)|(?:по\s+окончани[ию]\s+курс[а-яё]*|после\s+окончани[яи]\s+курс[а-яё]*)[^.;·\n]{0,70}(?:прош[её]л|исчез)/.test(retinoidSkinContext))&&!/(?:сейчас|до\s+сих\s+пор)[^.;·\n]{0,45}(?:гнойник|угр|прыщ|сып|дерматит|зуд)/.test(retinoidSkinContext);
 if(id==='pustules'&&resolvedRetinoidSkin){var resolvedRetinoidSkinReaction=decision('resolved-retinoid-skin-reaction','derm',null,'Акне/дерматит указаны как причина прошлой терапии ретиноидами; реакция прошла и активных кожных проявлений сейчас нет');resolvedRetinoidSkinReaction.profileExcluded=true;return resolvedRetinoidSkinReaction;}
 if(id==='pustules'&&/(?:акне|угр[ие]|прыщ[а-яё]*)/.test(t)){var acneLikeLesions=decision('acne-like-lesions-not-pyoderma','derm',2,'Высыпания прямо описаны как угри/прыщи/акне; не считать это подтверждением хронической бактериальной пиодермии');acneLikeLesions.profileExcluded=true;return acneLikeLesions;}
 if(id==='num_teeth_dx'&&(env.all||[]).some(function(other){if(other.family||other.id!=='num_teeth_susp'||!/(?:отсутств|выпал)[а-яё]*\s+[1-7]\s+(?:коренн[а-яё]*\s+)?зуб/i.test(norm(other.text||'')))return false;var answerIds=(other.units||[]).map(function(u){return u.answer&&u.answer.id;}).filter(Boolean);return (it.units||[]).some(function(u){return u.answer&&answerIds.indexOf(u.answer.id)>=0;});})){var conflictingToothCounts=decision('same-answer-conflicting-tooth-count','dent',2,'Порог «8 и более коренных зубов» противоречит уточнению о меньшем числе отсутствующих зубов; высокий порог не подтверждён','Уточнить фактическое число отсутствующих коренных зубов и проверить, относится ли уточнение к этому пункту');conflictingToothCounts.profileExcluded=true;return conflictingToothCounts;}
 if(id==='n_seiz'&&(env.all||[]).some(function(other){if(other.family||other.id!=='syncope'||!/(?:без\s+судорог|безсудорож)/i.test(norm(other.text||'')))return false;var negativeSections=(other.units||[]).map(function(u){return u.sourceSection;}).filter(Boolean);return (it.units||[]).some(function(u){return u.sourceSection&&negativeSections.indexOf(u.sourceSection)>=0;});})){var conflictingSeizureAnswers=decision('same-question-conflicting-seizure-answers','neuro',2,'В одном вопросе выбраны одновременно варианты потери сознания с судорогами и без судорог; судорожный признак не подтверждён до уточнения','Уточнить, были ли разные эпизоды с судорогами и без них, и как выглядел каждый эпизод');conflictingSeizureAnswers.profileExcluded=true;return conflictingSeizureAnswers;}
 if(id==='dxn95'&&/(?:был[а-яё]*|раньше|в\s+детств[а-яё]*|в\s+прошл[а-яё]*)[^.;]{0,40}(?:от[её]к[а-яё]*\s+квинке|ангиоот[её]к)/i.test(t)&&!/(?:наследственн[а-яё]*|повтор[а-яё]*|рецидив[а-яё]*|неоднократн[а-яё]*|несколько\s+раз|часто|регулярн[а-яё]*|хроническ[а-яё]*|сейчас|в\s+настоящее\s+время)/i.test(t)){var remoteSingleAngio=decision('remote-single-angioedema-not-chronic-diagnosis','allergy',null,'Единичный отёк Квинке только в анамнезе не подтверждает хронический/рецидивирующий ангиоотёк');remoteSingleAngio.profileExcluded=true;return remoteSingleAngio;}
 if(id==='regurg'&&/(?:регургитац[а-яё]*[^.;]{0,50}(?:митральн|трикуспидальн|аортальн|клапан)|(?:митральн|трикуспидальн|аортальн)[а-яё]*\s+клапан[^.;]{0,50}регургитац)/i.test(t)){var valvularRegurg=decision('valvular-regurgitation-not-gi-symptom','cardio',null,'Регургитация клапана — кардиологический термин, не желудочно-пищеводная жалоба');valvularRegurg.profileExcluded=true;return valvularRegurg;}
 if(id==='hemarthrosis'){
  var allHem=(env.all||[]).filter(function(other){return !other.family&&other.id==='hemarthrosis';});
  var traumaHem=allHem.some(function(other){var z=norm(other.text||'');return /(?:гемартроз|кровоизлияни[а-яё]*[^.;]{0,40}полост[а-яё]*\s+сустав)/.test(z)&&/(?:после\s+(?:травм|вывих)|(?:вследствие|из-за)\s+(?:травм|вывих)|травматическ[а-яё]*\s+(?:гемартроз|кровоизлияни))/i.test(z);});
  var spontaneousHem=allHem.some(function(other){var z=norm(other.text||'');return /(?:спонтанн|самопроизвольн|без\s+(?:(?:какой-либо|предшествующей)\s+)?травм|не\s+было\s+травм)/.test(z);});
  if(traumaHem&&!spontaneousHem){var traumaticHem=decision('traumatic-hemarthrosis-not-coagulopathy','hemat',null,'Единственный гемартроз прямо объяснён вывихом/травмой; не использовать его как самостоятельный признак коагулопатии');traumaticHem.profileExcluded=true;return traumaticHem;}
 }
 if(id==='dx_tb'&&/(?:у\s+отц[а-яё]*|отец)[^.;·\n]{0,110}(?:такая\s+же\s+проблем|после\s+(?:прививк|вакцинац)|пятн[а-яё]*)/i.test(norm((it.text||'')+' '+source))&&/(?:фтизиатр|туберкул[а-яё]*\s+отделени)/i.test(norm((it.text||'')+' '+source))&&!/(?:у\s+меня|я\s+(?:болел|заболел|лечил|обследовал)|мне\s+(?:поставили|диагностировали|нашли))[^.;·\n]{0,70}туберкул/i.test(norm((it.text||'')+' '+source))){var tbFamilyVaccinationHistory=decision('tb-relative-vaccine-history-not-patient-diagnosis','infect',2,'Описаны реакция отца на прививку и неясное посещение фтизиатра в детстве; собственного диагноза/результата обследования клиента нет. Сохранить только сомнительную оценку и уточнить личный анамнез','Уточнить, обследовали ли самого клиента, какой диагноз или результат тогда указали и было ли лечение');tbFamilyVaccinationHistory.profileExcluded=true;tbFamilyVaccinationHistory.noSpecificStudies=true;return tbFamilyVaccinationHistory;}
 if(id==='dx_tb'&&/(?:фтизиатр[^.;·\n]{0,100}вакцин|вакцин[^.;·\n]{0,100}фтизиатр)/i.test(norm((it.text||'')+' '+source))&&/(?:вакцинац[а-яё]*|прививк[а-яё]*)[^.;·\n]{0,45}туберкул|туберкул[^.;·\n]{0,45}(?:вакцинац[а-яё]*|прививк[а-яё]*)/i.test(norm((it.text||'')+' '+source))){var tbVaccinationOnly=decision('tb-vaccination-not-disease-history',null,null,'Посещение фтизиатра указано только в связи с вакцинацией от туберкулёза; это не свидетельствует о перенесённом или установленном туберкулёзе','');tbVaccinationOnly.profileExcluded=true;return tbVaccinationOnly;}
 if(id==='dx_tb'&&/больн[а-яё]*\s+с\s+туберкул[а-яё]*[^.;]{0,70}(?:^|[^а-яё])я\s+врач/i.test(norm((it.text||'')+' '+source))){var tbExposure=decision('tb-patient-contact-not-client-diagnosis','infect',2,'Описан пациент с туберкулёзом в контексте работы клиента, не диагноз самого клиента','Уточнить факт и сроки контакта, обследование после контакта и наличие собственных симптомов');tbExposure.profileExcluded=true;return tbExposure;}
 if(id==='dxn67'&&/перинатальн[а-яё]*\s+энцефалопати/.test(norm((it.text||'')+' '+source))&&/(?:в\s+детств|с\s+детств|ранн[а-яё]*\s+детств|в\s+дал[её]к[а-яё]*\s+детств)/.test(norm((it.text||'')+' '+source))){var perinatalHistory=decision('perinatal-encephalopathy-not-psychiatric-diagnosis','neuro',null,'Перинатальная энцефалопатия из далёкого детства — неврологический анамнез, не подтверждение текущего органического психического расстройства');perinatalHistory.profileExcluded=true;return perinatalHistory;}
 if(id==='dx_cns'&&/(?:за|для)\s+прививк[а-яё]*\s+от\s+клещев[а-яё]*\s+энцефалит/i.test(norm((it.text||'')+' '+source))){var vaccination=decision('tick-borne-encephalitis-vaccination-not-history','neuro',null,'Указана вакцинация против клещевого энцефалита, а не перенесённый энцефалит или установленное заболевание ЦНС');vaccination.profileExcluded=true;return vaccination;}
 var gagReflexContext=(env.all||[]).some(function(other){var text=norm(other.text||'');return ['nausea','vomit'].indexOf(other.id)>=0&&/рвотн[а-яё]*\s+рефлекс/.test(text)&&/(?:чищ[а-яё]*\s+зуб|першит\s+горл|раздражен[а-яё]*\s+горл)/.test(text);});
 if(id==='heartburn'&&/(?:раз[а-яё]*\s+в\s+1\s*[-–]?\s*2\s+недел|один\s+раз\s+в\s+недел)/.test(norm((it.text||'')+' '+source))&&/на\s+фоне\s+голод/.test(norm((it.text||'')+' '+source))){var mildHeartburn=decision('infrequent-hunger-related-heartburn','gastro',2,'Изжога возникает примерно раз в одну-две недели на фоне голода; сохранить симптом и контекст, но не использовать его как самостоятельный критерий конкретной болезни');mildHeartburn.profileExcluded=true;return mildHeartburn;}
 if(id==='nausea'&&/(?:изредк|редк|раз\s+в\s+месяц(?:\s+или\s+в\s+два)?)/.test(t)&&/(?:после\s+(?:привычн|обычн)[а-яё]*\s+пищ|после\s+обычн[а-яё]*\s+ед)/.test(t)){var infrequentNausea=decision('infrequent-after-usual-food-nausea','gastro',2,'Редкая тошнота после привычной пищи сохраняется как жалоба, но без дополнительных признаков не подтверждает отдельный профиль болезни');infrequentNausea.profileExcluded=true;return infrequentNausea;}
 if(id==='stool_loose'&&/стул\s+6\s+тип[а-яё]*\s+по\s+бристольск/.test(t)&&!/(?:част|ежеднев|кажд[а-яё]*\s+день|нескольк|[3-9]\s+раз[а-яё]*\s+в\s+день|водян|многократ)/.test(t)){var stoolFrequency=decision('bristol-six-frequency-unclear','gastro',2,'Стул 6-го типа указан без частоты, длительности или описания устойчивой смены типов; не использовать одиночный выбор как достаточное основание кишечной болезни','Уточнить, как часто бывает стул 6-го типа, как долго это продолжается и чередуется ли он с другими типами');stoolFrequency.profileExcluded=true;return stoolFrequency;}
 if(id==='nausea'&&/рвотн[а-яё]*\s+рефлекс/.test(t)&&/(?:чищ[а-яё]*\s+зуб|першит\s+горл|раздражен[а-яё]*\s+горл)/.test(t))return decision('gag-reflex-provoked-nausea','gi',3,'Тошнота описана только как реакция выраженного рвотного рефлекса при чистке зубов/раздражении горла; не считать её самостоятельной тошнотой со стороны ЖКТ');
 if(id==='dysphagia'&&gagReflexContext&&!/(?:пищ[а-яё]*\s+застрев|тверд[а-яё]*\s+пищ|жидкост[а-яё]*\s+трудно|не\s+проходит|не\s+могу\s+проглот)/.test(t)){var swallowing=decision('gag-reflex-context-for-mild-swallowing','gi',2,'Есть сильный рвотный рефлекс при чистке зубов/раздражении горла, а затруднение глотания отмечено как небольшое без описания прохождения пищи; не использовать этот пункт как самостоятельный признак конкретной болезни пищевода');swallowing.profileExcluded=true;return swallowing;}
 var oldEyeTrauma=(env.all||[]).some(function(other){return other.id==='op_eye'&&/2014/.test(norm(other.text||''))&&/(?:контуз|травм|пул[а-яё]*)/.test(norm(other.text||''));});
 if(['red_eye','dxn57'].indexOf(id)>=0&&/(?:конъюнктивит|увеит|кератит)/.test(t)&&oldEyeTrauma){var oldEye=decision('historical-ocular-diagnosis-after-trauma','ophth',null,'Конъюнктивит/увеит указан рядом с травмой глаза 2014 года; без текущих признаков воспаления не считать старый диагноз активным. Текущее снижение зрения и слезотечение оцениваются отдельно');oldEye.profileExcluded=true;return oldEye;}
 if(id==='hemorrhoids'&&/(?:кров[ьи]\s+из\s+задн[а-яё]*\s+проход|кров[ьи]\s+при\s+дефекац|кров[ьи]\s+в\s+област[а-яё]*\s+анус)/.test(t)&&!/геморро[а-яё]*|геморроид[а-яё]*|трещин[а-яё]*|полип[а-яё]*|диагноз[а-яё]*\s+.{0,30}(?:прокт|анальн)/.test(t)){var rectal=decision('rectal-bleeding-source-unclear','gastro',2,'Сообщение о крови из прямой кишки не устанавливает геморрой; источник и частота не уточнены','Уточнить цвет и количество крови, частоту, связь с дефекацией, боль и результаты осмотра');rectal.profileExcluded=true;rectal.routeOnly=true;return rectal;}
 if(id==='skin_irrit'&&/алкогол[а-яё]*/.test(t)&&/мгновенн[а-яё]*|сильн[а-яё]*\s+реакц/.test(t)&&/(?:слаб[а-яё]*\s+алкогол|зависит\s+от\s+количеств)/.test(t)&&(env.all||[]).some(function(other){return other.id==='edema'&&/(?:отечн|покраснен|пятн)/.test(norm(other.text||''));})){var alcoholReaction=decision('alcohol-dose-dependent-allergic-reaction','allergy',1,'Описана одна дозозависимая реакция на алкоголь: быстрое покраснение/отёчность после крепкого напитка, слабее после меньшей дозы; не считать это широким пищевым аллергенным списком');alcoholReaction.routeOnly=true;return alcoholReaction;}
 if(id==='stool_light')return decision('light-stool-needs-context','gastro',2,'Светлый стул распознан как отдельное гастроэнтерологическое наблюдение; без частоты, длительности и сопутствующих признаков причину не выводить','Уточнить, как давно и часто стул светлый, есть ли желтизна кожи/глаз, тёмная моча, зуд или боль справа под рёбрами');
 if(id==='stool_loose'&&/ранее\s+была\s+диаре/.test(t)&&/при\s+пищев[а-яё]*\s+отравлен/.test(t)&&!/(?:сейчас|постоянн|длительн|хроническ|кажд[а-яё]*\s+день)/.test(t)){var pastFoodDiarrhea=decision('past-food-poisoning-diarrhea','gastro',2,'Диарея в прошлом уточнена как эпизод при пищевом отравлении; самостоятельные текущие изменения стула оцениваются отдельно');pastFoodDiarrhea.profileExcluded=true;return pastFoodDiarrhea;}
 if(id==='skin_irrit'&&/(?:нет(?:у)?\s+(?:у\s+меня\s+)?высыпани[йя]|высыпани[йя]\s+(?:у\s+меня\s+)?нет)/.test(t)&&!/(?:но|однако|зато)\s+(?:сейчас\s+)?(?:есть|появля|остал)/.test(t)){var deniedRash=decision('rash-explicitly-denied','derm',null,'Клиент прямо отрицает высыпания в этом ответе; другие независимые кожные проявления оцениваются отдельно');deniedRash.profileExcluded=true;return deniedRash;}
 if(id==='tenesmus'&&!/(?:редк|част|иногда|постоян|повтор|ежеднев|кажд[а-яё]*\s+день|несколько\s+раз)/.test(t)){var urgency=decision('tenesmus-frequency-unclear','gastro',2,'Ложные позывы отмечены без частоты и длительности; до уточнения не использовать одиночный пункт как достаточное основание конкретного воспалительного заболевания кишечника','Уточнить частоту и длительность ложных позывов, наличие боли, слизи или крови и связь с дефекацией');urgency.profileExcluded=true;return urgency;}
 if(id==='lab_any'&&/(?:сахар|глюкоз)/.test(t)&&/(?:менял|измен|повыш|сниж|скакал|колебал)/.test(t)){var glucose=decision('unknown-glucose-result','endo',2,'Названо неопределённое изменение сахара; это биохимический/эндокринологический контекст, а не изменение клеток крови, и само по себе не подтверждает диабет','Уточнить прежний показатель глюкозы: значение, дату, условия сдачи и референс лаборатории');glucose.routeOnly=true;glucose.profileExcluded=true;return glucose;}
 if(id==='bone_limb'&&/хром/.test(t)&&!/(?:прошл|прошел|перестал|не\s+хром|хромоты\s+нет|сейчас\s+(?:все\s+)?нормаль|хожу\s+нормаль)/.test(t)&&(env.all||[]).some(function(other){return other.id==='joints'&&/(?:голеностоп|стоп|лодыжк|ног[аеиу])/i.test(norm(other.text||''))&&/(?:трудно\s+вставать\s+на\s+носочк|почти\s+не\s+крут|не\s+полностью\s+функциониру|трудно\s+ход|ограничен[а-яё]*\s+движен)/.test(norm(other.text||''));}))return decision('11-limp','ortho',1,'Хромота сочетается с выраженным ограничением движений голеностопа и опоры на стопу; это значимое нарушение функции','Уточнить врачебное заключение и результаты визуализации голеностопа');
 if(id==='bone_limb'&&/хром/.test(t)&&!/(?:прошл|прошел|перестал|не\s+хром|хромоты\s+нет|сейчас\s+(?:все\s+)?нормаль|хожу\s+нормаль)/.test(t))return decision('11-limp','ortho',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?1:2,'Хромота: учитывать выраженность и нарушение функции',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?null:'Уточнить частоту, выраженность хромоты и ограничение ходьбы');
 var rashContext=norm(it.text||source);
 var pollenRhinitis=(env.all||[]).some(function(other){return other!==it&&['allergy','nasal_discharge','rhinitis'].indexOf(other.id)>=0&&/пыльц|цветен/.test(norm(other.text))&&/ринит|насморк/.test(norm(other.text));});
 if(id==='skin_irrit'&&/(?:цитрус|апельсин|мандарин|лимон)/.test(rashContext)&&/пыльц/.test(rashContext)&&/(?:вокруг\s+губ|над\s+губ|коже\s+вокруг\s+рта)/.test(rashContext)&&pollenRhinitis)return decision('separate-food-and-pollen-reactions','allergy',1,'Описаны два разных аллергических ответа: цитрусовые вызывают локальную сыпь вокруг рта, пыльца — ринит; не объединять их в одну дерматологическую сыпь');
 if(id==='dx_migraine'&&/(?:ставил[а-яё]*|предполагал[а-яё]*|подозревал[а-яё]*|возможн[а-яё]*)[^.;]{0,50}(?:мигрен|ретинальн[а-яё]*)/.test(t)&&/(?:не\s+(?:решил|решили|установил|подтвердил|подтвердили)|так\s+ничего\s+не\s+решили|неясн[а-яё]*)/.test(t))return decision('unresolved-suspected-migraine','neuro',null,'Ретинальная мигрень упомянута как предположение без итогового заключения; не считать её подтверждённым диагнозом, головную боль и другие жалобы оценивать отдельно','Уточнить заключение офтальмолога/невролога и результат обследования зрительных нарушений');
 if(id==='dx_anemia'&&/(?:скорее\s+всего|возможно|предположительно|подозрение\s+на|вроде\s+(?:есть|бывает))[^.;·\n]{0,55}анеми/.test(t)&&/(?:не\s+(?:выяснял|проверял|обследовал|подтверждал)|не\s+знаю|не\s+уверен)/.test(t)){var suspectedAnemia=decision('suspected-anemia-not-diagnosis','hemat',2,'Анемия обозначена клиентом как предположение без обследования; этот вклад только сомнительный, независимые гематологические жалобы и результаты анализов оцениваются отдельно','Уточнить, выявлялась ли анемия в анализах крови и какие были значения гемоглобина, эритроцитов и ферритина');suspectedAnemia.profileExcluded=true;return suspectedAnemia;}
 if((it.spec.dx||it.spec.noso)&&/якобы/.test(t)&&it.spec.re&&it.spec.re.test(KB.normalizeLay(source))){var uncertainReportedDiagnosis=decision('reported-diagnosis-uncertain',dir,2,'Диагноз передан как сомнительный («якобы»); его вклад не выше сомнительного, независимые жалобы оцениваются отдельно','Уточнить, подтверждался ли диагноз и есть ли медицинское заключение');uncertainReportedDiagnosis.profileExcluded=true;return uncertainReportedDiagnosis;}
 var syncopeContext=norm((it.text||'')+' · '+source);
 if(id==='syncope'&&singleRemoteHeatSleepSyncope(it)){var heatSleepSyncope=decision('single-remote-heat-sleep-syncope-cardiac-screen','cardio',2,'Один давний обморок до 18 лет был в жару после недосыпа с головокружением; сомнительный кардиологический скрининг сохраняется, но галочка о нагрузке без связи с тем эпизодом не повышает направление до P1','');heatSleepSyncope.exclusive=false;return heatSleepSyncope;}
 if(id==='syncope'&&traumaticSyncopeOnly(it,env.all)){var traumaticLoss=decision('traumatic-loss-of-consciousness-not-exertional-syncope','cardio',2,'Единственный описанный эпизод потери сознания связан с падением и сотрясением; противоречивые отметки о синкопе при нагрузке не считать подтверждением кардиогенного обморока, другие кардиальные жалобы оценивать отдельно','Уточнить, потеря сознания началась до падения или после удара, как долго длилась и были ли эпизоды без травмы');traumaticLoss.profileExcluded=true;return traumaticLoss;}
 // Duplicate checkbox answers can be current-looking labels even when the
 // patient's free-text history says the episodes were only remote. Carry that
 // explicit timing to duplicate syncope mentions unless a recent episode is stated.
 var remoteTimeRelative=/(?:\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:лет|года?)|\d+(?:[.,]\d+)?\s*(?:лет|года?))\s+назад/;
 function remoteSyncopeTime(text){var t=norm(text||'');if(remoteTimeRelative.test(t))return true;var years=t.match(/\b(?:19|20)\d{2}\b/g)||[],currentYear=new Date().getFullYear();return years.some(function(value){return currentYear-Number(value)>=3;});}
 var remoteSyncopeHistory=(env.all||[]).some(function(other){return other.id==='syncope'&&(/(?:последн[а-яё]*\s+раз[^.;]{0,45}давно|давно[^.;]{0,45}последн[а-яё]*\s+раз|(?:обморок[а-яё]*|теря[а-яё]*\s+сознани[ея]|потер[а-яё]*\s+сознани[ея])[^.;]{0,70}давно|давно[^.;]{0,70}(?:обморок[а-яё]*|теря[а-яё]*\s+сознани[ея]|потер[а-яё]*\s+сознани[ея]))/.test(norm(other.text||''))||remoteSyncopeTime(other.text||''));});
 var currentSyncopeHistory=(env.all||[]).some(function(other){return other.id==='syncope'&&/(?:сейчас|сегодня|вчера|недавно|на\s+этой\s+неделе|за\s+последн[а-яё]*\s+(?:дн|недел|месяц)|в\s+последн[а-яё]*\s+(?:дн|недел|месяц)|последн[а-яё]*\s+раз[^.;]{0,25}(?:дн[яей]|недел|месяц|в\s+этом\s+году))/.test(norm(other.text||''));});
 var remoteReflexTrigger=/(?:видел[а-яё]*\s+(?:свою\s+)?кров[ьи]|при\s+вид[еа]\s+кров[ьи]|истори[а-яё]*[^.;·\n]{0,35}(?:операци|хирургическ)|рассказ[а-яё]*[^.;·\n]{0,35}(?:операци|хирургическ))/i.test(syncopeContext),oldReflexEpisode=/(?:последн[а-яё]*[^.;·\n]{0,45}20\d{2}|до\s+\d{1,2}\s+лет)/i.test(syncopeContext);
 if(id==='syncope'&&remoteReflexTrigger&&oldReflexEpisode&&!currentSyncopeHistory){var remoteReflex=decision('remote-reflex-syncope','cardio',null,'Обмороки были только при виде крови или рассказах об операциях и давно прекратились; не использовать этот эпизод как текущий кардиальный красный флаг. Остальные жалобы оцениваются отдельно');remoteReflex.profileExcluded=true;return remoteReflex;}
 var singleRemoteSyncope=/(?:один\s+раз|однократн[а-яё]*|единственн[а-яё]*\s+раз)[^.;·\n]{0,65}(?:обморок|терял[а-яё]*\s+сознани[ея]|потер[яи][а-яё]*\s+сознани[ея]|\d{1,2}\s+лет)/i.test(syncopeContext)&&/(?:больше\s+(?:такого\s+)?не\s+(?:происходил|был)|с\s+тех\s+пор\s+не\s+был|не\s+повторял|последн[а-яё]*\s+раз[^.;·\n]{0,35}20\d{2}|\d{1,2}\s+лет\s+назад)/i.test(syncopeContext)&&!currentSyncopeHistory;
 if(id==='syncope'&&singleRemoteSyncope){var singlePastSyncope=decision('single-remote-syncope','cardio',2,'Описан один давний эпизод потери сознания без повторений; сохранить сомнительную кардиологическую оценку, но не использовать событие как активный профильный красный флаг','Уточнить дату и обстоятельства эпизода, какое обследование проводилось и были ли повторы');singlePastSyncope.profileExcluded=true;singlePastSyncope.exclusive=false;return singlePastSyncope;}
 if(id==='syncope'&&(it.units||[]).some(function(u){var text=norm((u.t||[]).join(' · '));return /(?:просто|только)\s+(?:было\s+)?ощущение\s*,?\s*что\s+потеряю\s+сознани[ея]|просто\s+темнело\s+в\s+глазах[^.;]{0,45}думал[а-яё]*\s*,?\s*что\s+сейчас\s+упаду/i.test(text);})&&!(it.units||[]).some(function(u){return (u.commentFacts||[]).some(function(f){return /(?:потерял[а-яё]*\s+сознани[ея]|упал[а-яё]*\s+в\s+обморок|отключил[а-яё]*)/i.test(norm(f.text||''))&&!/(?:не\s+(?:терял|потерял|отключил)|просто\s+ощущение)/i.test(norm(f.text||''));});})){var syncopeClarifiedAsPresyncope=decision('reported-syncope-clarified-as-presyncope','cardio',null,'Свободное описание уточняет, что был только предобморочный эпизод без полной потери сознания; не считать его синкопе. Отдельные текущие кардиологические жалобы оцениваются независимо');syncopeClarifiedAsPresyncope.profileExcluded=true;return syncopeClarifiedAsPresyncope;}
 if(['syncope','n_seiz'].indexOf(id)>=0&&remoteSyncopeHistory&&!currentSyncopeHistory)return decision('remote-syncope-not-current','cardio',2,'Свободное описание уточняет, что эпизоды потери сознания были в прошлом; дублирующие отметки о синкопе/судорогах не считать текущими красными флагами',remoteSyncopeTime(syncopeContext)?'Уточнить, проводилось ли обследование после этих эпизодов и были ли они позднее':'Уточнить даты и обстоятельства эпизодов, были ли они за последние годы и какое обследование проводилось');
 if(id==='syncope'&&/(?:обморок[а-яё]*|теря[а-яё]*\s+сознани[ея]|потер[а-яё]*\s+сознани[ея])[^.;]{0,90}(?:при\s+(?:сдаче|заборе|взятии)\s+крови|когда\s+берут\s+кровь|кров[ьи]\s+из\s+вен)|(?:при\s+(?:сдаче|заборе|взятии)\s+крови|когда\s+берут\s+кровь|кров[ьи]\s+из\s+вен)[^.;]{0,90}(?:обморок[а-яё]*|теря[а-яё]*\s+сознани[ея]|потер[а-яё]*\s+сознани[ея])/i.test(syncopeContext))return decision('syncope-at-blood-draw','cardio',null,'Обморок прямо связан со сдачей/забором крови и имеет процедурный триггер; не учитывать его как самостоятельный кардиальный красный флаг','Уточнить, бывали ли потери сознания вне забора крови и других медицинских процедур');
 if(id==='syncope'&&/(?:обморок[а-яё]*|потер[а-яё]*\s+сознани[ея])[^.;]{0,80}(?:из-за|во\s+время|на\s+фоне)[^.;]{0,40}(?:эпилепси|эпилептическ[а-яё]*\s+приступ)|(?:эпилепси|эпилептическ[а-яё]*\s+приступ)[^.;]{0,80}(?:обморок[а-яё]*|потер[а-яё]*\s+сознани[ея])/i.test(syncopeContext))return decision('syncope-explained-by-epilepsy','cardio',null,'Эпизоды потери сознания прямо связаны с подтверждёнными эпилептическими приступами; не учитывать их как отдельную кардиальную или конвульсивную синкопе');
 if(id==='syncope'&&remoteSyncopeTime(syncopeContext))return decision('remote-syncope-not-current','cardio',2,'Эпизоды потери сознания относятся к указанному периоду в прошлом; не считать их текущим красным флагом и не повышать степень только из-за давнего обстоятельства нагрузки','Уточнить, проводилось ли обследование после этих эпизодов и были ли они позднее');
 if(id==='phobia'&&/если\s+у\s+меня\s+есть\s+мысли\s+о\s+насилии\s*,?\s*значит\s+я\s+могу\s+его\s+совершить\.?[^\n]{0,100}\(?\s*нет\s+мыслей\s+о\s+насилии\s*\*?\s*\)?/i.test((it.text||'')+' · '+source))return decision('violence-thought-checkbox-negated-locally','psych',null,'Клиент прямо отрицает мысли о насилии; снять только этот пункт, сохранив отдельно описанные тревоги и навязчивые проверки');
 if(id==='skin_irrit'&&/(?:появля[а-яё]*\s+2\s+раз[а-яё]*\s+в\s+полгода|2\s+раз[а-яё]*\s+в\s+полгода)/.test(t)&&/(?:проход[а-яё]*\s+сам[а-яё]*|сам[а-яё]*\s+проход[а-яё]*)[^.;]{0,35}2\s*[-–]\s*4\s+дн/.test(t)){var rareRash=decision('rare-self-limited-rash','derm',2,'Кожные пятна возникают редко и проходят самостоятельно за несколько дней; сохранить как отдельный эпизод кожи, не использовать его как признак хронического ревматологического или гематологического заболевания');rareRash.profileExcluded=true;return rareRash;}
 var drugReactionHistory=(env.all||[]).some(function(other){return other.id==='allergy'&&/рингер/.test(norm(other.text))&&/в\s+детств|ранее|раньше/.test(norm(other.text));});
 if(['nausea','vomit','g_pain','diarrhea','stool_issue'].indexOf(id)>=0&&drugReactionHistory&&/(?:тогда|в\s+детств|раньше)[^.;]{0,50}(?:от\s+раствор|рингер)|(?:от\s+раствор|рингер)[^.;]{0,50}(?:плохо|реакци|чуть\s+не\s+умер)/.test(norm((it.text||'')+' · '+source)))return decision('historical-nonspecific-drug-reaction','allergy',null,'ЖКТ-симптомы указаны только в составе давней реакции на препарат; не считать их самостоятельными текущими жалобами и не выводить аллергический диагноз без уточнения','Уточнить название раствора/препарата, симптомы, время их появления, длительность и медицинскую оценку реакции');
 var heartHistoryText=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 var childhoodHeartClosed=id==='dx_heart'&&/(?:в\s+дет(?:ств|св)[еа]|в\s+раннем\s+возрасте|к\s*двум\s+годам|в\s+два\s+года)[^.;·\n]{0,65}(?:порок|дефект|врожд[её]нн[а-яё]*)[^.;·\n]{0,65}(?:закрыл[а-яё]*|закрыт[а-яё]*)|(?:порок|дефект)[^.;·\n]{0,55}(?:закрыл[а-яё]*|закрыт[а-яё]*)[^.;·\n]{0,65}(?:в\s+дет(?:ств|св)[еа]|в\s+раннем\s+возрасте|к\s*двум\s+годам|в\s+два\s+года)/i.test(heartHistoryText);
 var pendingHeartRecords=/(?:документ|выписк)[а-яё]*[^.;·\n]{0,50}(?:позже|потом|прилож|пришл|добав)|(?:позже|потом)[^.;·\n]{0,40}(?:документ|выписк)/i.test(heartHistoryText);
 if(childhoodHeartClosed&&pendingHeartRecords){var pendingChildHeart=decision('childhood-heart-defect-records-pending','cardio',2,'В детстве был назван врождённый порок, который, по словам клиента, закрылся; выписка ещё не предоставлена, поэтому сохранить сомнительное кардиологическое направление до уточнения статуса','Запросить выписку и уточнить вид порока и подтверждение закрытия; выполнить ЭхоКГ');pendingChildHeart.profileExcluded=true;pendingChildHeart.exclusive=false;return pendingChildHeart;}
 var resolvedHeartHistory=id==='dx_heart'&&(env.all||[]).some(function(other){return other.id==='nb_ooo'&&sourceSections(other).some(function(scope){return sourceSections(it).indexOf(scope)>=0;})&&/(?:с\s+рождени|при\s+рождени|врожд[её]нн[а-яё]*|дефект[а-яё]*\s+(?:межжелудочков|межпредсердн)|овальн[а-яё]*\s+окн)/.test(norm(other.text))&&/(?:к\s*двум\s+годам|в\s+два\s+года|закрыл[а-яё]*|закрыт[а-яё]*)/.test(norm(other.text));});
 if(id==='dx_heart'&&resolvedHeartHistory)return decision('closed-childhood-congenital-heart-defect','cardio',null,'Врождённый дефект описан как закрывшийся в раннем детстве; текущий статус по документам не требует отдельного направления, актуальные симптомы оцениваются отдельно','Сверить текущий статус по последнему заключению кардиолога/ЭхоКГ');
 if((it.spec.dx||it.spec.noso||id==='skull_def')&&/(?:не\s+знаю|не\s+уверен[а-яё]*|сомневаюсь)[^.;]{0,55}(?:есть\s+ли|имеет[а-яё]*\s+ли|был[а-яё]*\s+ли|подтвержд[её]н[а-яё]*\s+ли|у\s+меня\s+это)/.test(t))return decision('uncertain-presence-of-condition',dir,null,'Клиент не уверен, существует ли вообще указанный диагноз/признак; его вклад до подтверждения не учитывается','Уточнить, подтверждался ли диагноз или признак и имеются ли заключение/исследования');
 if(['dxn44','syn_dxn44','pustules'].indexOf(id)>=0&&/(?:фурункул|карбункул|пиодерм)/.test(t)&&/(?:в\s+детстве|ранее|раньше|с\s+возрастом[^.;]{0,45}(?:меньше|уменьш)|сейчас\s+нет)/.test(t)&&!/(?:сейчас|в\s+последнее\s+время)(?!\s*(?:нет|не\s+было|не\s+появля|не\s+беспокоит))[^.;]{0,45}(?:повтор|гнойник|фурункул|карбункул|пиодерм)|(?:повтор|гнойник|фурункул|карбункул|пиодерм)[^.;]{0,45}(?:сейчас|в\s+последнее\s+время)(?!\s*(?:нет|не\s+было|не\s+появля|не\s+беспокоит))/.test(t))return decision('historical-inactive-pyoderma','derm',2,'Фурункулы/карбункулы указаны как прежние и сейчас отсутствуют; текущие отдельные угри не подтверждают хроническую рецидивирующую пиодермию','Уточнить, возникали ли гнойники повторно или есть ли они сейчас');
 var painOnlyJointRestriction=id==='ankylosis'&&(env.all||[]).some(function(other){return other.id==='joints'&&!other.family&&sourceSections(it).some(function(scope){return sourceSections(other).indexOf(scope)>=0;})&&/(?:начинают\s+ныть|ноют|ноет)\s+колен/.test(norm(other.text))&&/с\s+другими\s+сустав[а-яё]*\s+ограничен[а-яё]*\s+не\s+замечал/.test(norm(other.text));});
 if(painOnlyJointRestriction)return decision('pain-only-joint-restriction','ortho',null,'В пояснении описана боль в коленях, а не механическое ограничение движений; другие суставы не ограничены','Уточнить, есть ли физическая невозможность согнуть/разогнуть сустав или движение ограничивает только боль');
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул/.test(t)&&/(?:возможно|может\s+быть|не\s+уверен[а-яё]*|не\s+помню|сомневаюсь)/.test(t))return decision('uncertain-black-stool','gastro',null,'Клиент не уверен, что стул действительно был чёрным; признак нельзя учитывать как кровь в ЖКТ','Уточнить цвет и консистенцию стула, был ли он дегтеобразным, повторялся ли эпизод и принимались ли железо/висмут');
 // Сообщение о цвете стула сохраняется для уточнения. Само по себе оно
 // не доказывает язву. Отдельная запись о кровотечении разбирается независимо.
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул[^.;·]{0,34}только\s+(?:на\s+фоне|при|после)[^.;·]{0,35}(?:желез[ао]|висмут)/.test(t)&&
    /сейчас\s+(?:стул\s+)?(?:обычн|нормальн)/.test(t)&&!/дегтеобразн|мелен|кров[ьа-яё]*\s+в\s+стул|кровав[а-яё]*\s+рвот/.test(t)){
  var stoolColor=decision('stool-colour-under-medication','gastro',2,'Уточнить эпизод изменения цвета стула на фоне препарата и наличие независимых признаков кровотечения.');
  stoolColor.routeOnly=true;stoolColor.profileExcluded=true;return stoolColor;
 }
 var blackStoolSourceContext=norm(sourceAnswerContext(it||{}));
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул/.test(t)&&/(?:после|сразу\s+после|на\s+фоне)[^.;·\n]{0,70}(?:самс|свекл|черник|ежевик|активированн[а-яё]*\s+уг|угл[яе]|желез|висмут|красящ[а-яё]*\s+продукт)/.test(blackStoolSourceContext)&&/(?:однажды|один\s+раз|разово|только\s+раз|единственн[а-яё]*\s+раз)/.test(blackStoolSourceContext)){
  var foodExplainedBlackStool=decision('one-time-food-explained-black-stool','gastro',null,'Однократный чёрный стул прямо связан с конкретной пищей/веществом в пояснении к тому же ответу; не использовать этот эпизод как признак желудочно-кишечного кровотечения или красный флаг','');
  foodExplainedBlackStool.profileExcluded=true;foodExplainedBlackStool.exclusive=false;return foodExplainedBlackStool;
 }
 if(id==='gi_blood'&&/(?:красн[а-яё]*\s+след[а-яё]*\s+на\s+туалетн[а-яё]*\s+бумаг|кров[а-яё]*\s+на\s+туалетн[а-яё]*\s+бумаг)/.test(t)&&(env.all||[]).some(function(other){return other!==it&&other.id==='stool_hard'&&/(?:след[а-яё]*\s+красн[а-яё]*\s+цвет[а-яё]*\s+на\s+туалетн[а-яё]*\s+бумаг|кров[а-яё]*\s+на\s+туалетн[а-яё]*\s+бумаг)[^.;\n]{0,60}после\s+тв[её]рд[а-яё]*\s+стул/.test(norm(other.text));})){
  var localPaperBlood=decision('anorectal-paper-blood','surg',2,'Кровь только на бумаге после твёрдого стула относится к локальному аноректальному эпизоду; этот факт не поддерживает профили язвы или ВЗК','Уточнить повторяемость и наличие самостоятельных симптомов кишечника');
  localPaperBlood.routeOnly=true;return localPaperBlood;
 }
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул/.test(t)&&(it.units||[]).some(function(unit){return (unit.spans||[]).some(function(span){var end=span.source&&span.source.end;if(end==null||!env.text)return false;var tail=norm(env.text.slice(end,end+100).split('\n')[0]);return /(?:когда|во\s+время|на\s+фоне|после|при\s+при[её]ме)[^.;]{0,65}(?:активированн[а-яё]*\s+уг|угл[яе])/.test(tail);});}))return decision('black-stool-during-charcoal-use','gastro',null,'Чёрный стул описан после употребления активированного угля; этот эпизод нельзя автоматически считать признаком кровотечения','Уточнить характер стула и повторялось ли потемнение без угля');
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул/.test(t)&&(it.units||[]).some(function(unit){return (unit.spans||[]).some(function(span){var end=span.source&&span.source.end;if(end==null||!env.text)return false;var tail=norm(env.text.slice(end,end+100).split('\n')[0]);return /(?:когда|во\s+время|на\s+фоне|после|при\s+при[её]ме)[^.;]{0,45}(?:желез|висмут)|(?:желез|висмут)[^.;]{0,45}(?:черн[а-яё]*\s+стул|стул[а-яё]*\s+черн)/.test(tail);});}))return decision('black-stool-during-iron-use','gastro',null,'Чёрный стул описан во время приёма железа; этот эпизод нельзя автоматически считать признаком желудочно-кишечного кровотечения','Уточнить, был ли стул дегтеобразным и липким, повторялся ли он и сохранялось ли потемнение после окончания железа');
 if(id==='gi_blood'&&/черн[а-яё]*\s+стул/.test(t)&&(it.units||[]).some(function(unit){return (unit.spans||[]).some(function(span){var end=span.source&&span.source.end;if(end==null||!env.text)return false;var tail=norm(env.text.slice(end,end+130).split('\n')[0]);return /(?:когда|после)[^.;]{0,45}(?:долго[^.;]{0,20})?(?:не\s+получается\s+сходить|не\s+могу\s+сходить|запор|не\s+было\s+стула)/.test(tail);});}))return decision('black-stool-with-constipation-context','gastro',null,'Чёрный стул указан при длительной задержке дефекации; характер и происхождение не установлены','Уточнить, был ли стул чёрным и дегтеобразным, повторялся ли эпизод и принимались ли препараты железа/висмута');
 if(id==='gum_bleed'&&/(?:вызван[а-яё]*|из-за|связан[а-яё]*\s+с)[^.;\n]{0,35}плох[а-яё]*\s+гигиен/.test(t))return decision('hygiene-related-gum-bleeding','hemat',null,'Кровоточивость дёсен объяснена плохой гигиеной полости рта; самостоятельный признак коагулопатии не установлен');
 if(id==='disloc'&&/вывих/.test(t)&&!/(?:повтор[а-яё]*|рецидив[а-яё]*|привычн[а-яё]*|нестабильн[а-яё]*|сейчас[^.;\n]{0,30}вывих|вывих[^.;\n]{0,30}сейчас|заs+годs+\d|несколькоs+раз)/.test(t)){var dislocQuestion=decision('unqualified-dislocation','ortho',null,'Повторяемость вывихов и текущая нестабильность не указаны','Уточнить, какой сустав вывихивался, сколько раз, вправляли ли его и сохраняется ли нестабильность');dislocQuestion.profileExcluded=true;return dislocQuestion;}
 if(id==='scotoma'&&/(?:сужени[а-яё]*\s+пол[а-яё]*\s+зрени|выпадени[а-яё]*\s+(?:участк[а-яё]*\s+)?(?:пол[а-яё]*\s+)?зрени)/.test(t)&&/(?:есть\s+ощущение\s+что|ощущение\s+что|кажется\s+что|как\s+будто)\s*$/.test(t))return decision('incomplete-visual-field-description','ophth',null,'Ответ о сужении поля зрения оборван; характер зрительного нарушения не описан','Уточнить, какие именно участки поля зрения выпадают или сужаются, постоянно ли это и когда началось');
 if(id==='jaundice'&&/(?:синдром[а-яё]*\s+жильбер|болезн[а-яё]*\s+жильбер)/.test(t)&&/(?:подтверд|установ|диагноз)/.test(t))return decision('gilbert-explains-jaundice','gastro',null,'Повышение билирубина и желтушность объяснены подтверждённым синдромом Жильбера, а не вирусным гепатитом');
 if(id==='jaundice'&&/(?:желтушн|желтух|пожелтен|желт[а-яё]*\s+(?:(?:оттенок\s+)?кож|склер|глаз)|пожелтел[а-яё]*\s+(?:кож|глаз)|желте[а-яё]*\s+кож)/.test(t)&&/(?:^|[\s·])нет(?:$|[\s·.!?])/.test(t))return decision('jaundice-explicitly-denied','gastro',null,'В той же записи пожелтение кожи/склер отмечено как отсутствующее; оно не подтверждает гепатит','Уточнить, было ли когда-либо реальное пожелтение кожи или склер, если клиент имел в виду прежний эпизод');
 if(id==='jaundice'&&/(?:в\s+младенчестве|при\s+рождении|в\s+раннем\s+детстве)/.test(t)&&/(?:была|был|перенес)[а-яё]*\s+желтух/.test(t)&&!/(?:сейчас|сохраня|повторя|вновь)/.test(t))return decision('resolved-neonatal-jaundice','gastro',null,'Указана только перенесённая желтуха младенческого периода');
 if((id==='dx_htn'||id==='bp')&&/(?:связывал|связываю|связал)[а-яё]*[^.;\n]{0,35}гипертензи|гипертензи[а-яё]*[^.;\n]{0,35}(?:сам|сама)\s+(?:связывал|связал)|(?:связывал|связываю|связал)[а-яё]*[^.;\n]{0,35}гипертони|гипертони[а-яё]*[^.;\n]{0,35}(?:сам|сама)\s+(?:связывал|связал)/.test(t)&&/(?:раньше|ранее|в\s+возрасте|в\s+\d{4}\s+году)/.test(t)&&!/(?:врач[^.;\n]{0,35}(?:диагностир|установил|подтвердил)|диагноз[^.;\n]{0,20}(?:гипертензи|гипертони)|по\s+заключению)/.test(t))return decision('past-self-attributed-hypertension','cardio',null,'Повышение давления в прошлом клиент связывает с гипертонией сам; установленный диагноз и текущее повышение не названы');
 if(id==='num_bp_susp'&&/(?:раньше|ранее|в\s+возрасте|было\s+в\s+\d{4})/.test(t)&&!/(?:сейчас|последн[а-яё]*\s+(?:дни|недел|месяц|измерен)|в\s+настоящее\s+время)[^.;\n]{0,45}(?:повышен|высок|140\s*[/\\]\s*90|гипертензи)/.test(t))return decision('historical-bp-only','cardio',null,'Указано только повышение давления в прошлом; сейчас стабильное давление не создаёт профиль гипертензии');
 if(['num_bp_susp','num_bp_dx'].indexOf(id)>=0&&!/(?:установлен[а-яё]*\s+гипертензи|диагноз[^.;\n]{0,30}гипертензи|гипертони[а-яё]*\s+(?:установ|подтверж)|повторн[а-яё]*[^.;\n]{0,40}(?:измерен|АД|давлен)|неоднократ[а-яё]*|(?:измерен|АД|давлен)[^.;\n]{0,40}повторн[а-яё]*|нескольк[а-яё]*\s+(?:измерен|раз)|в\s+разн[а-яё]*\s+дн[а-яё]*)/.test(bloodPressureEvidence(it,env))){var isolatedPressure=decision('single-elevated-bp-needs-confirmation','cardio',2,'Повышенное значение давления не подтверждено повторными измерениями или установленным диагнозом; оставить сомнительную оценку','Уточнить, повторялись ли повышенные измерения давления в разные дни и есть ли заключение врача о гипертензии');isolatedPressure.exclusive=false;isolatedPressure.profileExcluded=true;return isolatedPressure;}
 if(id==='arr_hx'&&/(?:не\s+могу\s+сказать\s+точно|не\s+помню|не\s+уверен)[^.;\n]{0,80}(?:нажал|отметил|выбрал)[^.;\n]{0,70}(?:из-за|потому\s+что)[^.;\n]{0,70}(?:помню|что-то\s+связан|аритми)/.test(t))return decision('uncertain-arrhythmia-history','cardio',null,'Клиент не подтверждает аритмию, а объясняет отметку неуверенным воспоминанием','Уточнить, была ли аритмия установлена врачом или отмечена только предположительно');
 if(id==='anal'&&/только\s+после\s+(?:подписания|вытирани[яе]|использования)[^.;\n]{0,45}(?:туалетн[а-яё]*\s+бумаг|бумаг[а-яё]*\s+туалет)|(?:туалетн[а-яё]*\s+бумаг|бумаг[а-яё]*\s+туалет)[^.;\n]{0,45}только\s+после/.test(t)&&/(?:частичк[а-яё]*\s+кал|остатк[а-яё]*\s+кал)/.test(t)&&!/(?:самопроизвольн|без\s+(?:ощущени|контрол)|не\s+замечая|подтек)/.test(t))return decision('residue-after-wiping','gastro',null,'Остатки кала описаны только после вытирания; самостоятельное недержание не сообщается');
 var thirstParts=[];(it.units||[]).forEach(function(unit){(unit.t||[]).forEach(function(part){var answerPart=norm(part).replace(/[·.]/g,'').trim(),questionLabel=norm(unit.question&&unit.question.label).replace(/[·.]/g,'').trim();if(!unit.question||answerPart!==questionLabel)thirstParts.push(part);});});
 var thirstContext=norm(thirstParts.join(' ')||source);
 if(id==='thirst'&&/(?:по\s+собственн(?:ому|ой)\s+решени|сам(?:а)?\s+решил[а-яё]*\s+(?:больше\s+)?пить|специально\s+стал[а-яё]*\s+пить|пью\s+больше\s+по\s+своей\s+инициативе)/i.test(thirstContext)&&!/(?:жажд|сухост[а-яё]*\s+во\s+рту|не\s+могу\s+напиться)/i.test(thirstContext)){var voluntaryFluidIntake=decision('voluntary-fluid-intake-not-thirst','endo',null,'Увеличение питья объяснено собственным решением; жажда или сухость во рту не описаны');voluntaryFluidIntake.profileExcluded=true;return voluntaryFluidIntake;}
 if(id==='thirst'&&/(?:всегда|давно|обычно)[^.;\n]{0,40}(?:пил|пью|употребля)[^.;\n]{0,35}(?:много|достаточно)|(?:много|достаточно)[^.;\n]{0,35}(?:вод|жидкост)[^.;\n]{0,35}(?:всегда|давно|обычно)/.test(thirstContext)&&!/(?:недавно|стало\s+больше|усилил|последн[а-яё]*\s+(?:дни|недел|месяц))[^.;\n]{0,45}(?:пить|жажд|жидкост|вод)/.test(thirstContext))return decision('baseline-fluid-intake','endo',null,'Клиент сообщает о привычном объёме питья, а не о новом усилении жажды');
 if(id==='joints'&&/(?:ломал[а-яё]*\s+(?:кости|кост[а-яё]*)|перелом[а-яё]*)/.test(t)&&/(?:операци|гипс|фиксирова[а-яё]*\s+перелом)/.test(t)&&!/(?:бол[а-яё]*\s+(?:в\s+)?сустав|сустав[а-яё]*[^.;\n]{0,25}(?:бол|отек|опух|скован|ограничен)|ограничен[а-яё]*\s+движен|утренн[а-яё]*\s+скован)/.test(t))return decision('fracture-history-not-joint-disease','rheum',null,'Упоминание сустава относится к локализации старого перелома/фиксации; текущие суставные жалобы не описаны');
 var jaundiceParts=[];(it.units||[]).forEach(function(unit){(unit.t||[]).forEach(function(part){var answerPart=norm(part).replace(/[·.]/g,'').trim(),questionLabel=norm(unit.question&&unit.question.label).replace(/[·.]/g,'').trim();if(!unit.question||answerPart!==questionLabel)jaundiceParts.push(part);});});
 var jaundiceDetail=norm(jaundiceParts.join(' ')||source);
 var gilbertInSameAnswer=!!(env.all||[]).some(function(other){return other.id==='dxn120'&&!other.family&&sourceSections(it).some(function(scope){return sourceSections(other).indexOf(scope)>=0;});});
 if(id==='jaundice'&&gilbertInSameAnswer&&/(?:раньше|ранее|в\s+техникуме|когда\s+учил|в\s+детстве)/.test(t))return decision('gilbert-explains-historical-jaundice','gastro',null,'Историческая желтушность в этом же ответе объяснена подтверждённым синдромом Жильбера');
 if(id==='jaundice'&&/(?:ж[её]лт|пожелт)[^.;\n]{0,60}подмыш[а-яё]*|подмыш[а-яё]*[^.;\n]{0,60}(?:ж[её]лт|пожелт)/.test(jaundiceDetail)&&!/(?:склер|белк[а-яё]*\s+глаз|глаз[а-яё]*)[^.;\n]{0,35}(?:ж[её]лт|пожелт)|(?:ж[её]лт|пожелт)[^.;\n]{0,35}(?:склер|белк[а-яё]*\s+глаз|глаз[а-яё]*)/.test(jaundiceDetail))return decision('localized-axillary-discoloration','gastro',null,'Жёлтый оттенок описан только в подмышечной области; желтуха и изменение склер не подтверждены','Уточнить, были ли пожелтение белков глаз или медицинское заключение о желтухе');
 if(/^env_/.test(id)){
  var residual=/последств|сохраня|стойк|не\s+прош|до\s+сих\s+пор/.test(t)&&!/без\s+последств|последствий\s+нет|не\s+сохраня/.test(t);
  var past=/давно|ранее|в\s+детстве|раньше|был[аио]?\s|перенес/.test(t),disease=id==='env_radiation'&&/лучев[а-яё]*\s+болезн/.test(t);
  if(!residual&&(past||!disease&&id!=='env_chemical_burn'&&!/сейчас|беспокоит/.test(t)))return decision('physical-exposure-history',dir,null,'Указано физическое воздействие в анамнезе, а не диагноз токсических последствий');
  var route=disease?'hemat':id==='env_cold'||id==='env_chemical_burn'?'surg':'neuro';
  if(/глаз|зрени|роговиц/.test(t))route='ophth';else if(/ух[ао]|уш[а-яё]*|слух|барабан|пазух/.test(t))route='ent';else if(/пищевод|желуд|глот/.test(t))route='gastro';else if(/л[её]гк|пневмоторакс/.test(t))route='pulmo';
  return decision('physical-injury-review',route,2,'Физическое повреждение требует оценки по поражённому органу; токсическое отравление не установлено','Уточнить локализацию, заключение врача и сохраняющиеся последствия воздействия');
 }
 if((id==='poison'||id==='dxn127')&&/давно|ранее|в\s+детстве|раньше|перенес/.test(t)&&/без\s+последств|последствий\s+нет|полностью\s+восстанов|вс[её]\s+прошло/.test(t))return decision('resolved-poisoning-history','neuro',null,'Перенесённое отравление без сохраняющихся последствий учтено в анамнезе');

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
 var explicitlyDeniedSeizure=id==='n_seiz'&&(it.units||[]).some(function(u){return u.answer&&norm((u.t||[]).slice(1).join(' '))==='нет';});
 if(explicitlyDeniedSeizure){var seizureDenied=decision('seizure-explicitly-denied','neuro',null,'На прямой вопрос о потере сознания с судорогами дан ответ «Нет»');seizureDenied.profileExcluded=true;return seizureDenied;}
 var chestPainContext=norm(it.text||'');
 if(id==='chest_pain'&&/(?:наклон|поворот)/.test(chestPainContext)&&/боль\s+усиливается\s+при\s+ходьб[^.;\n]{0,30}нет/.test(chestPainContext)&&!/(?:только\s+при\s+нагрузк|усиливается\s+при\s+(?:физическ[а-яё]*\s+)?нагрузк)/.test(chestPainContext)){var movementChestPain=decision('movement-provoked-chest-pain','neuro',2,'Боль провоцируется наклонами/поворотами, но клиент отрицает усиление при ходьбе; не считать её нагрузочной кардиальной болью');movementChestPain.profileExcluded=true;return movementChestPain;}
 var fractureEvidence=norm((it.text||'')+' '+source);
 if(id==='fracture'&&/(?:нижн[а-яё]*\s+челюст|челюст[а-яё]*)/.test(fractureEvidence)&&/(?:бол[а-яё]*|онеме|щелч|жеван)/.test(fractureEvidence))return decision('mandibular-fracture-current-symptoms','dent',2,'После перелома нижней челюсти сохраняются местные боль/онемение или симптомы при жевании');
 if(id==='stool_dis'&&/(?:раз\s+в\s+(?:2|две)\s+недел|2\s+раза?\s+в\s+месяц)/.test(t)&&(env.all||[]).some(function(other){return !other.family&&['g_pain','nausea'].indexOf(other.id)>=0;}))return decision('very-infrequent-stool-with-pain','gastro',1,'Стул примерно раз в две недели вместе с болью в животе или тошнотой — перспективное основание для обследования ЖКТ');
 if(id==='paresis'&&/одна\s+конечност[а-яё]*\s+работает\s+хуже/.test(t)&&/(?:рук[а-яё]*|ног[а-яё]*)\s+работает\s+лучше/.test(t)&&!/(?:внезапн|резк[а-яё]*\s+слабост|временн[а-яё]*\s+слабост|остр[а-яё]*\s+начал|парез|паралич|отнял[а-яё]*)/.test(t)){var uncertainLimbAsymmetry=decision('limb-asymmetry-needs-clarification','neuro',2,'Отмечена разница в работе конечностей, но внезапная или объективная потеря силы не описана','Уточнить, действительно ли есть снижение силы, когда оно началось и сохраняется ли сейчас');uncertainLimbAsymmetry.profileExcluded=true;return uncertainLimbAsymmetry;}
 if(['paresis','numb'].indexOf(id)>=0&&/(?:неме|онем|мураш|покалыв|зат(?:е|ё)к|затеч)/.test(t)&&/(?:неправильн[а-яё]*\s+поз|неудобн[а-яё]*\s+поз|поз[еы]\s+сидени|сидени[а-яё]*[^.;\n]{0,40}(?:неме|онем|зат(?:е|ё)к|затеч)|(?:неме|онем|зат(?:е|ё)к|затеч)[^.;\n]{0,40}сидени|(?:лежа|лежу|сидя|сижу)[^.;\n]{0,45}(?:неме|онем|зат(?:е|ё)к|затеч)|(?:неме|онем|зат(?:е|ё)к|затеч)[^.;\n]{0,45}(?:лежа|лежу|сидя|сижу))/.test(t)&&!/(?:слабост|парез|паралич|не\s+(?:двигается|поднимается|слушается|работает)|отнял[а-яё]*|волоч[а-яё]*\s+ног)/.test(t)){var posturalNumbness=decision('positional-numbness-no-paresis','neuro',null,'Парестезия прямо связана с неудобной позой/затеканием; отдельная моторная слабость не описана');posturalNumbness.profileExcluded=true;return posturalNumbness;}
 if(id==='nasal_shape')return decision('nasal-shape','ent',2,'Указана форма наружного носа. Уточнить жалобы на носовое дыхание у ЛОР-врача.');
 if(id==='dxn107')return decision('nasal-allergy-context','allergy',2,'Аллергический ринит / аллергический отёк носа: изолированно не выше сомнительного, независимые аллергологические основания учитываются отдельно');
 if(id==='hemarthrosis'&&/спонтанн|самопроизвольн|без\s+(?:(?:какой[- ]?либо|предшествующей)\s+)?травм|не\s+было\s+травм/.test(t)&&!/не\s+(?:спонтанн|самопроизвольн)/.test(t))return decision('spontaneous-hemarthrosis','hemat',1,'Сообщается о спонтанном гемартрозе: значим даже однократно в детстве');
 if(id==='lab_transaminases_up')return decision('transaminase-elevation-gastro','gastro',1,'Со слов клиента повышены АЛТ и/или АСТ: перспективное гастроэнтерологическое основание для оценки поражения печени');
 if(id==='lab_any'&&specifiedBiochemistry(norm(bloodQuestionSource(it,source,env.text)))){var bioSource=bloodQuestionSource(it,source,env.text),bioText=norm(bioSource);if(transaminaseElevation.test(bioText)||numericTransaminaseElevation(bioText))return decision('transaminase-elevation-gastro','gastro',1,'Повышение АЛТ/АСТ в биохимии относится к оценке поражения печени и даёт перспективное гастроэнтерологическое основание','Уточнить дату анализа и референсные интервалы АЛТ/АСТ');var refined=decision('specified-biochemistry','hemat',null,'Общее изменение анализа уточнено биохимическими показателями; это не отдельное изменение клеточного состава крови');refined.absorbedBy='specified-biochemistry';refined.refinementQuote=bioSource;return refined;}
 if(id==='breast_enlargement')return decision('breast-enlargement-review','endo',2,'Увеличение молочных желёз: первичная гормональная оценка, без установленного диагноза');
 if(id==='ag_unmapped_lvh'&&/(?:нет|не\s+выявлен[а-яё]*|исключен[а-яё]*|не\s+подтвержден[а-яё]*)[^.;·\n]{0,40}гипертрофи|гипертрофи[^.;·\n]{0,60}(?:не\s+выявлен[а-яё]*|исключен[а-яё]*|не\s+подтвержден[а-яё]*|нет)/.test(t))return decision('lvh-explicitly-excluded','cardio',null,'Гипертрофия левого желудочка прямо исключена в указанном заключении');
 if(it.spec.reviewOnly){var review=decision('unmapped-complaint-review',dir,null,'Жалоба распознана, подходящее клиническое правило пока не определено',it.spec.reviewQuestion||'Уточнить характер жалобы «'+it.spec.label+'»');review.reviewOnly=true;return review;}
 if(/^ag_unknown_dx_/.test(id))return decision('unknown-diagnosis-history',dir,2,'Сообщается о ранее названном диагнозе без названия; конкретное заболевание не установлено','Уточнить название диагноза и заключение по нему');
 if(id==='bp'&&/(?:давлен[а-яё]*\s+(?:повыша|раст|скач)|повыша[а-яё]*\s+давлен[а-яё]*)/i.test(t)&&!/(?:\d{2,3}\s*(?:\/|на)\s*\d{2,3}|\d{2,3}\s*мм)/i.test(t)){var unmeasuredBp=decision('unmeasured-bp-rise-needs-confirmation','cardio',2,'Повышение давления упомянуто без чисел и повторных измерений; не считать установленной гипертензией и не запускать профиль вторичной гипертензии до подтверждения','Уточнить, были ли неоднократные измерения давления и проводилось ли обследование на гипертонию; сообщить результаты');unmeasuredBp.profileExcluded=true;return unmeasuredBp;}
 if(((it.spec.dx||it.spec.noso)||id==='bp')&&/(?:посоветовал[а-яё]*|рекомендовал[а-яё]*|направил[а-яё]*|предложил[а-яё]*)[^.;\n]{0,90}(?:обследова|провер|исследован|сдать\s+анализ)[а-яё]*\s+(?:на|по\s+поводу)(?=$|[^а-яё])/i.test(t)&&!/(?:не\s+исключается|не\s+исключено|диагноз[^.;\n]{0,35}(?:установлен|подтвержд)|установил[^.;\n]{0,25}диагноз|подтвердил[^.;\n]{0,25}диагноз)/i.test(t)){var advisedWorkup=decision('recommended-workup-is-not-diagnosis',dir,2,'Врач рекомендовал обследоваться на заболевание, но диагноз в анкете не установлен; оставить сомнительное направление до уточнения результата','Уточнить, были ли неоднократные измерения давления и проводилось ли обследование на гипертонию; сообщить результаты');advisedWorkup.profileExcluded=true;return advisedWorkup;}
 if((it.spec.dx||it.spec.noso)&&/подозре|подозрен|предварительн[а-я]*\s+диагноз/.test(t)&&!/вич|гепатит/.test(t))return decision('2-9-suspected-diagnosis',dir,2,'Названо подозрение на диагноз, не подтверждённое заболевание','Уточнить заключение по предполагаемому диагнозу');
 if(id==='ag_suspected_joint')return decision('2-9-suspected-diagnosis','ortho',2,'Подозрение на артроз не подтвердилось; учитывать независимые жалобы','Уточнить заключение по диагнозу');
 if(id==='clicks'&&/(?:застр[а-яё]*|заклин[а-яё]*|не\s+(?:вста[её]т|вст[а-яё]*|разжимает[а-яё]*)[^.;\n]{0,40}(?:челюст|рот)|помочь\s+рукой\s+вставить\s+обратно|вправить\s+челюст)/i.test(norm((it.text||'')+' '+source))){var jawLocking=decision('jaw-locking-functional-p2','dent',2,'Описана блокировка/заклинивание челюсти с необходимостью самостоятельно возвращать её на место; считать функциональным симптомом для сомнительной челюстно-лицевой оценки');jawLocking.profileExcluded=true;return jawLocking;}
 if(id==='clicks'&&/(?:щелчк|щёлчк|щелка|щёлка|хруст)/.test(t)&&/(?:не\s+болит|без\s+боли|безболезнен)/.test(t)&&/(?:не\s+мешает|рот[^.;\n]{0,25}открыва[а-яё]*\s+нормаль|жевать[^.;\n]{0,25}не\s+мешает)/.test(t)&&!/(?:боль\s+при|болит\s+(?:челюсть|при)|сопровожда[а-яё]*\s+боль|ограничен[а-яё]*\s+открыва|не\s+может\s+открыть|заклин|застрева)/.test(t)){var benignJawClick=decision('painless-jaw-clicking','maxfac',null,'Щелчки при движении челюсти без боли и без ограничения открывания; самостоятельное направление не формируется');benignJawClick.profileExcluded=true;return benignJawClick;}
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
 var medicationDermContext=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it));
 if(['dxn60','dxn43','eczema'].indexOf(id)>=0&&/дерматит[^.;·\n]{0,90}(?:во\s+время|на\s+фоне)\s+(?:терапии|лечения)|(?:во\s+время|на\s+фоне)\s+(?:терапии|лечения)[^.;·\n]{0,90}дерматит/.test(medicationDermContext)&&/(?:по\s+окончани[ию]\s+курс[а-яё]*|после\s+окончани[яи]\s+курс[а-яё]*)[^.;·\n]{0,70}(?:прош[её]л|исчез|разрешил)|(?:дерматит|сып[а-яё]*)[^.;·\n]{0,90}(?:прош[её]л|исчез|разрешил)[^.;·\n]{0,70}(?:курс|терапи[а-яё]*|лечени[а-яё]*)/.test(medicationDermContext)&&!/(?:сейчас|до\s+сих\s+пор)[^.;·\n]{0,45}(?:сып|дерматит|зуд|кожн)/.test(medicationDermContext)){var resolvedDrugDermatitis=decision('resolved-drug-induced-dermatitis-history','derm',null,'Дерматит возник во время лекарственной терапии и прошёл после её окончания; текущих кожных проявлений не описано');resolvedDrugDermatitis.profileExcluded=true;return resolvedDrugDermatitis;}
 if(['dxn60','dxn43','eczema'].indexOf(id)>=0&&/атопическ[^.;]{0,30}дерматит/.test(t)&&/(?:в\s+детств|с\s+рождени[яа][^.;·\n]{0,50}до\s+\d{1,2}\s*[-–]?\s*\d{0,2}\s*лет)/.test(t)&&!/(?:сейчас|до\s+сих\s+пор)[^.;·\n]{0,45}атопическ[^.;·\n]{0,25}дерматит/.test(t)){var historicalAtopic=decision('82-atopic-history-separated-from-current-dermatitis','derm',2,'Атопический дерматит относится к детскому анамнезу; отдельное текущее заболевание кожи оценивается по собственным проявлениям');historicalAtopic.excludedNoso=['псориаз, экзема, атопический дерматит'];return historicalAtopic;}
 if(['dxn60','dxn43','eczema'].indexOf(id)>=0&&/атопическ[^.;]{0,30}дерматит/.test(t)&&env.infantDerm&&!/сейчас|до\s+сих\s+пор|беспоко/.test(t))return decision('82-infant-dermatitis','derm',2,'Уточнённый анамнез: атопический дерматит только в младенчестве');
 if(['dxn60','dxn43','eczema','skin_irrit'].indexOf(id)>=0&&/атопическ[^.;]{0,30}дерматит/.test(t)&&/до\s+(?:года|1\s*года)|младенчеств|возрасте\s+до\s+года/.test(t)&&!/сейчас\s+(?:есть|сохраня|беспоко)|до\s+сих\s+пор/.test(t))return decision('82-infant-dermatitis','derm',2,'Атопический дерматит в младенчестве, текущие проявления не указаны');
 if((dir==='ophth')&&/отслойк[^.;]{0,40}сетчатк|сетчатк[^.;]{0,40}отслойк/.test(t)&&/операци|оперир/.test(t))return decision('81-retinal-operation','ophth',2,'Вид операции требует уточнения','Уточнить, была ли операция по поводу отслойки сетчатки или коррекция зрения');
 if((id==='dxn35'||id==='op_eye')&&/коррекци|лазерн/.test(t)&&/миоп|астигмат|коррекци[а-я]*\s+зрени/.test(t))return decision('51-refractive-correction','ophth',2,'Нарушение рефракции после коррекции зрения');
 if(id==='vision'&&/^операци[а-яё]*\s+по\s+поводу\s+коррекци/.test(t)&&!/(?:сейчас|после\s+операци)[^.;·\n]{0,40}(?:сниж|ухудш|плохо\s+виж)/.test(t))return decision('refractive-surgery-not-current-vision-loss','ophth',null,'Отметка об операции сама по себе не является отдельной жалобой на текущее снижение зрения');
 if(id==='hearing'&&/(?:закладыва[а-яё]*\s+уш[а-яё]*|уш[а-яё]*\s+закладыва[а-яё]*|заложил[а-яё]*\s+уш[а-яё]*)/.test(t)&&/(?:самол[её]т|дорог[еа]|взл[её]т|посадк|спуск|перепад\s+давлен)/.test(t)&&/(?:отпуска[а-яё]*|проход[а-яё]*|быстро\s+становится\s+нормаль|на\s+земле\s+нормаль)/.test(t)&&!/(?:снижен[а-яё]*\s+слуха|хуже\s+слыш|плохо\s+слыш|переспрашива|оглох)/.test(t)){var travelEarPressure=decision('travel-ear-pressure-not-hearing-loss','ent',null,'Закладывание ушей возникает только при перепаде давления в самолёте/дороге и быстро проходит; это не подтверждает снижение слуха');travelEarPressure.profileExcluded=true;return travelEarPressure;}
 if(id==='hearing'&&!/не\s+восстановил/.test(t)&&/восстановил|восстановлен|прошл[аоие]?([ .,;]|$)|прошел|стало\s+нормаль/.test(t)&&!/все\s+равно|по-прежнему|остал|сохраня/.test(t))return decision('31-resolved-hearing','ent',/серн[^.;]{0,20}проб/.test(t)?null:2,'Снижение слуха прошло; учитывать согласованный анамнез');
 if(id==='hearing'&&/серн[^.;]{0,20}проб/.test(t)&&!/все\s+равно|по-прежнему|остал|сохраня/.test(t))return decision('27-wax-only','ent',null,'Снижение слуха объяснено серными пробками');
 if(id==='hearing'&&it.hasCx)return decision('20-hearing','ent',1,'Сообщение о снижении слуха — основание врачебной проработки');
 if(id==='eyelid'&&/(?:опущени[ея]\s+(?:верхн[а-яё]*\s+)?век|век[а-яё]*[^.;·\n]{0,30}(?:опущ|спущ|ниже))/.test(t)&&/(?:совсем\s+слаб|слегк|незначительн|немного|не\s+так\s+сильно)/.test(t)&&!/(?:меша[а-яё]*\s+(?:видеть|зрени)|закрыва[а-яё]*\s+(?:глаз|зрач)|сильно\s+огранич)/.test(t))return decision('mild-ptosis-review','ophth',2,'Описано слабое опущение века без указанного влияния на зрение; другие глазные жалобы оцениваются самостоятельно');
 var drugReactionText=id==='skin_irrit'?norm(it.text||source):t;
 if(id==='skin_irrit'&&/(?:высып|сып)[а-яё]*\s+провоцир[а-яё]*\s+при[её]м[а-яё]*\s+лекарственн[а-яё]*\s+препарат/.test(drugReactionText)&&/(?:от|после)\s+(?:при[её]м[а-яё]*\s+)?[а-яё0-9-]+[^.;·\n]{0,35}(?:сып[а-яё]*|крапивниц[а-яё]*|зуд[а-яё]*|от[её]к[а-яё]*)|(?:сып[а-яё]*|крапивниц[а-яё]*|зуд[а-яё]*|от[её]к[а-яё]*)[^.;·\n]{0,35}(?:от|после)\s+(?:при[её]м[а-яё]*\s+)?[а-яё0-9-]+/.test(drugReactionText)){var reportedDrugReaction=decision('53-named-allergy','allergy',1,'Клиент описывает конкретную кожную реакцию после приёма лекарства; требуется врачебная оценка лекарственной аллергии');return reportedDrugReaction;}
 if(id==='nosebleed'&&/(?:всё|все)\s+детств[а-яё]*[^.;·\n]{0,35}(?:постоянн|часто)|только\s+в\s+детств[а-яё]*/.test(t)&&!/(?:сейчас|до\s+сих\s+пор|в\s+настоящее\s+время|продолжа[а-яё]*|во\s+взросл[а-яё]*)/.test(t)){var childhoodNosebleed=decision('childhood-only-nosebleed','hemat',null,'Носовые кровотечения описаны только в детстве; текущие кровотечения не указаны');childhoodNosebleed.profileExcluded=true;return childhoodNosebleed;}
 var edemaContext=norm((it.text||'')+' '+source);
 if(id==='edema'&&/(?:нет|не\s+было|отрицаю)\s+(?:у\s+себя\s+)?от[её]к[а-яё]*/.test(edemaContext)&&/(?:ничего|ни\s+чего)\s+из\s+вышеперечисленн/.test(edemaContext)&&!/(?:раньше|ранее|до\s+этого)[^.;·\n]{0,40}от[её]к|от[её]к[^.;·\n]{0,40}(?:раньше|ранее|до\s+этого)/.test(edemaContext)){var deniedEdema=decision('edema-explicitly-denied','cardio',null,'Клиент прямо отрицает отёки и поясняет, что не может выбрать ни один вариант');deniedEdema.profileExcluded=true;return deniedEdema;}
 if(id==='edema'&&/(?:гной|опухл|от[её]к)[а-яё\s]{0,45}(?:в\s+)?(?:област[а-яё]*\s+)?(?:горл|гортан|глотк|ше[еи])/i.test(t)){var localizedThroatSwelling=decision('localized-throat-swelling','ent',2,'Описана припухлость в области горла/гортани, а не периферические отёки');localizedThroatSwelling.profileExcluded=true;return localizedThroatSwelling;}
 if(id==='allergy'){
  var allergyUncertaintyText=norm((it.text||'')+' '+source);
  if(/(?:не\s+уверен|не\s+уверена|не\s+уверен[а-яё]*|неточно|сомневаюсь|не\s+могу\s+точно\s+сказать)/.test(allergyUncertaintyText))return decision('allergy-explicitly-uncertain','allergy',2,'Аллерген или связь реакции с ним указаны неуверенно; оценивать профильные проявления отдельно','Уточнить у клиента и оценить значимость: какой именно аллерген вызывал реакцию и чем она проявлялась');
  var linkedAllergy=linkedAllergyEvidence(it,env.all,env.readContext);
  if(linkedAllergy.active)return decision('53-named-allergy','allergy',1,'В одном ответном блоке указаны конкретные провоцирующие аллергены и связанные с ними кожные, слизистые или дыхательные проявления');
  var recent=recentAllergyEpisode(source);
  if(recent){var separate=classify(it,'Аллергическая реакция '+recent,env);if(separate){separate.scopedEpisode={quote:recent,time:'recent',inheritedConcept:'allergy'};separate.routeOnly=true;return separate;}}
  var allergyHistoryText=norm((it.text||'')+' '+source+' '+sourceAnswerContext(it)),allergyFacts=env.readContext?env.readContext(it):it.contextFacts,past=/детств|раньше|ранее|анамнез|была?\s+аллерг/.test(allergyHistoryText),current=!!(allergyFacts&&allergyFacts.current&&!allergyFacts.resolved)||/(?:сейчас\s+(?:есть|беспоко)|до\s+сих\s+пор|сохраня)/.test(allergyHistoryText),food=/молочн|смес|пищев|продукт|сладк/.test(allergyHistoryText),nonfood=/кош|собак|шерст|пыл|цветен|пыльц|поллиноз/.test(allergyHistoryText);
  if(past&&!current&&food&&!nonfood)return decision('77-food-history','allergy',null,'Пищевая аллергия только в детстве без текущих проявлений');
  if(past&&!current&&nonfood)return decision('77-nonfood-history','allergy',env.respiratory?1:2,env.respiratory?'Непищевая аллергия в анамнезе и текущие профильные жалобы':'Непищевая аллергия в анамнезе без текущих профильных жалоб');
  if(nonfood||/цитрус/.test(t)||!past&&/(?:аллерги[а-я]*|реакци[а-я]*)[^.;]{0,35}на\s+(?!что|неизвест|не\s+знаю)[а-я]/.test(t))return decision('53-named-allergy','allergy',1,'Клиент сообщает об аллергических реакциях на конкретные аллергены');
 }
 if(/подозре|подозрен/.test(t)&&/вич|гепатит/.test(t))return decision('18-suspected-infection','infect',/исключ|не\s+подтверд/.test(t)?null:2,'Сообщается о подозрении, а не установленном диагнозе','Уточнить обследование и заключение врача');
 if(id==='dx_hep'&&/тип\s+неизвестен/.test(diagnosisText))return decision('17-unknown-hepatitis','infect',2,'Тип гепатита не указан');
 if((it.spec.dx||it.spec.noso)&&/цирроз|печени/.test(norm(it.spec.label))&&/цирроз/.test(t)&&!/(?:нет|не\s+было|исключен)\s+цирроз|цирроз[^.;]{0,15}(?:не\s+подтвер|исключ|отрица)/.test(t))return decision('21-cirrhosis','gastro',1,'Цирроз — самостоятельное основание, независимо от лечения гепатита C');
 if(/гепатит/.test(diagnosisText)&&/гепатит|поражени.*печен/.test(norm(it.spec.label))){
  if(/аутоиммун/.test(diagnosisText))return decision('17-autoimmune-hepatitis','gastro',1,'Назван аутоиммунный гепатит');
  if(/лекарствен|токсическ/.test(diagnosisText))return decision('17-drug-hepatitis','gastro',2,'Лекарственное поражение печени требует профильной оценки');
  if(!/гепатит[а-я]*\s*[abcdeабвсде](?![а-яa-z])|\bh(?:bv|cv|dv|ev)\b/.test(diagnosisText))return decision('17-unknown-hepatitis','infect',2,'Гепатит со слов клиента, тип не указан','Уточнить тип гепатита');
  if(/гепатит[а-я]*\s*[bбв](?![а-яa-z])|\bhbv\b/.test(diagnosisText))return decision('17-hepatitis-b','infect',1,'Назван гепатит B; учитывать как диагноз со слов клиента и направить в инфекционное направление');
  if(/гепатит[а-я]*\s*[aа](?![а-яa-z])|\bhav\b/.test(diagnosisText)&&/(?:выздоров|перен[её]с|вs+детств|раньше|ранее|пролеч)/.test(diagnosisText)){var resolvedHepatitisA=decision('17-resolved-hepatitis-a','infect',null,'Гепатит A описан как перенесённый и завершившийся; не считать активным инфекционным основанием');resolvedHepatitisA.profileExcluded=true;return resolvedHepatitisA;}
  if(/гепатит[а-я]*\s*[cс](?![а-яa-z])|\bhcv\b/.test(diagnosisText)){
   var tc=norm((it.notes||[]).slice(-1).join(' '));if(!/леч|вирус|рнк|пцр/.test(tc))tc=/лечени|лечил|пролеч|лечусь|лечен/.test(diagnosisText)?diagnosisText:env.hcvTreatment||diagnosisText;
   var treated=/лечени|лечил|пролеч|лечусь|лечен/.test(tc),failed=/(?:лечени[ея]\s+)?не\s+помог|неэффектив|без\s+эффект/.test(tc),noTreatment=/не\s+(?:проходил|получал|проводил)[а-я]*\s+лечени|не\s+лечил|без\s+лечени/.test(tc);
   var hcv=decision(failed?'16-hcv-failure':treated&&!noTreatment?'16-hcv-treated':'25-hcv-priority','infect',failed||!treated||noTreatment?1:2,failed?'Сообщается о неэффективности лечения HCV':treated&&!noTreatment?'Гепатит C в контексте лечения; оценить исход':'Гепатит C со слов клиента: приоритет врачебной проработки; активная инфекция по антителам не подтверждается');
   hcv.laboratoryOnly=/антител|anti[- ]?hcv/.test(t)&&!/рнк[^.;]{0,25}полож|пцр[^.;]{0,25}полож/.test(t);
   if(!hcv.laboratoryOnly&&hcv.id==='25-hcv-priority')hcv.why='Гепатит C со слов клиента: приоритет врачебной проработки';
   return hcv;
  }
 }
 if(id==='hyperglyc'&&/(?:сахар|глюкоз)[^.;]{0,45}(?:натощак|на\s+голодн[а-яё]*\s+желуд)/.test(t)&&/(?:нагрузк|капсул[а-яё]*\s+с\s+глюкоз|глюкоз[а-яё]*\s+толерантност)[^.;]{0,55}(?:нормаль|всё\s+нормально|все\s+нормально)/.test(t))return decision('mixed-glucose-results','endo',2,'Глюкоза натощак названа повышенной, нагрузочный тест — нормальным; смешанный результат сам по себе не подтверждает диабет','Уточнить значения и даты обоих анализов, референсные интервалы и был ли установлен врачом диагноз диабета');
 if(id==='gastric_polyps'&&childhood(t)&&!/сейчас|сохраня|рецидив|вновь|повторно/.test(t))return decision('84-child-gastric-history','gastro',null,'Полипы желудка только в детском анамнезе; остальные жалобы оцениваются независимо');
 if(id==='skin_irrit'&&/(?:укус|комар|москит|насеком|пчел|оса)/.test(t)&&(/только\s+в\s+месте|мест[оа]\s+укуса/.test(t)||/больше\s+нигде[^.;\n]{0,35}(?:сып|пятн|покраснен)/.test(t))&&/(?:больше\s+нигде|только\s+в\s+месте|только\s+на\s+месте)/.test(t)&&!/по\s+всему\s+телу|вне\s+места|не\s+только|также\s+на/.test(t)){var localBite=decision('86-local-bite-reaction','derm',null,'Реакция ограничена местом укуса; отдельного дерматологического основания по описанию нет');localBite.profileExcluded=true;return localBite;}
 var pustuleParts=[];(it.units||[]).forEach(function(unit){(unit.t||[]).forEach(function(part){var answerPart=norm(part).replace(/[·.]/g,'').trim(),questionLabel=norm(unit.question&&unit.question.label).replace(/[·.]/g,'').trim();if(!unit.question||answerPart!==questionLabel)pustuleParts.push(part);});});
 var pustuleContext=norm(pustuleParts.join(' ')||source);
 if(id==='pustules'&&/(?:раньше|ранее|в\s+возрасте\s+\d{1,2}\s*[-–]?\s*\d{0,2}\s*лет|в\s+подростковом\s+возрасте)/.test(pustuleContext)&&/(?:сейчас(?:\s+(?:они|их|его|меня))?\s+не\s+беспок|больше\s+не\s+беспок|сейчас\s+(?:их\s+)?нет|давно\s+не\s+появля)/.test(pustuleContext)&&!/(?:сейчас|в\s+последнее\s+время)[^.;\n]{0,40}(?:гнойник|фурунк|абсцесс|карбункул)|(?:гнойник|фурунк|абсцесс|карбункул)[^.;\n]{0,40}(?:сейчас|в\s+последнее\s+время)/.test(pustuleContext))return decision('resolved-pustules-history','derm',null,'Гнойничковые высыпания были только в прошлом и сейчас не беспокоят; это не активное дерматологическое основание');
 if(id==='pustules')return decision('62-pustules','derm',2,'Повторяющиеся гнойничковые заболевания кожи; учитывать независимые жалобы');
 // An unspecified blood result remains context, not an automatic prospective indication.
 if(id==='nosebleed'&&(/менее\s*(?:10|десяти)|изредка|раз\s+в\s+пару\s+месяц|раз\s+в\s+несколько\s+месяц/.test(t))&&(/минут|быстро\s+останавлива|быстро\s+проход/.test(t)||/изредка/.test(t)))return decision('54-small-nosebleed','hemat',2,'Редкие небольшие носовые кровотечения');
 if(id==='gum_bleed'&&/(?:только\s+если\s+сильно\s+давлю\s+щ[её]тк|только\s+при\s+чистк[а-яё]*\s+зуб|после\s+чистк[а-яё]*\s+зуб|при\s+чистк[а-яё]*\s+зуб[^.;·\n]{0,45}(?:всегда|кажд[а-яё]*\s+раз|постоянно))/.test(t)&&!/(?:самопроизвольн|без\s+причин|обильн|долго\s+не\s+останавлива)/.test(t)){var brushingGum=decision('brushing-related-gum-bleeding-p2','hemat',2,'Кровоточивость дёсен возникает при чистке зубов/сильном надавливании; сомнительный вклад без усиления до тяжёлого коагулопатического профиля');brushingGum.profileExcluded=true;return brushingGum;}
 if(id==='bruising'&&/гематом|синяк|кровоподтек/.test(t))return decision('61-bruising','hemat',1,'Сообщается о гематомах мягких тканей','Уточнить спонтанность, частоту и обстоятельства появления гематом');
 if(id==='pallor'&&/сам\s+по\s+себе|мало\s+меланина|всегда\s+(?:(?:был|была)\s+)?(?:бледн|светл)|довольно\s+светл|в\s+принципе\s+бледн|(?:бледн|светл)[а-яё]*[^.;\n]{0,60}(?:образ[а-яё]*\s+жизн|природн[а-яё]*)/.test(t)){var constitutionalPallor=decision('63-constitutional-pallor','hemat',null,'Привычный цвет кожи прямо объяснён образом жизни/конституцией; не использовать как ядро профиля анемии');constitutionalPallor.profileExcluded=true;return constitutionalPallor;}
 if(id==='dark_urine'){
  var urine=decision('68-dark-urine','urol',2,'Тёмная моча: урологическая проработка без предположения о крови в моче','Уточнить характер и обстоятельства изменения цвета мочи');
  var scopes=sourceSections(it),hepatic=env.all.some(function(other){return !other.family&&['jaundice','rh_pain','dx_hep','ag_cirrhosis'].indexOf(other.id)>=0&&sourceSections(other).some(function(scope){return scopes.indexOf(scope)>=0;});});
  urine.routeOnly=!hepatic;return urine;
 }
 if(id==='upper_vein_prominence')return decision('upper-vein-location','vasc',2,'Описаны вены верхних конечностей; варикоз ног не установлен','Уточнить постоянство изменений, наличие боли, отёка или асимметрии рук');
 if((id==='weak_stream'||id==='dysuria')&&/после\s+полового\s+акта/.test(t))return decision('55-urination-function','urol',1,'Затруднение или боль при мочеиспускании в указанном контексте');
 if((id==='speech'||id==='n_absence'&&/несвязан[^.;]{0,15}реч/.test(t))&&/плохая\s+дикция|плохую\s+дикци/.test(p)&&!/внезап|не\s+мог|перестал\s+говор/.test(t))return decision('76-diction-replacement','neuro',null,'Уточнение заменяет несвязанную речь на плохую дикцию');
 if(id==='n_seiz'&&/(?:не\s+знаю|не\s+помню|не\s+уверен[а-яё]*)[^.;]{0,30}судорог/.test(t)&&/(?:терял[а-яё]*|теряю|потер[яи])\s+сознани[яе]?/.test(t))return decision('uncertain-convulsion-at-syncope','cardio',2,'Потеря сознания сообщается, но наличие судорог не подтверждено; эпилептический профиль до уточнения не выводить','Запросить запись/выписку и уточнить, терял ли клиент сознание и были ли наблюдаемые судорожные движения');
 if(id==='n_absence'){
  if(/не\s+замечаю|не\s+помню/.test(p))return decision('43-unnoticed-episodes','neuro',2,'Эпизоды замечают окружающие, клиент не замечает','Уточнить характер и длительность эпизодов');
  if(/летаю\s+в\s+облаках|задумываюсь|ухожу\s+в\s+себя|кручу\s+свои\s+мысли|отвлекаюсь/.test(p))return decision('43-distraction','neuro',null,'Уточнение описывает обычную отвлечённость');
 }
 if(id==='bone_limb'&&env.readContext){var f=env.readContext({id:id,spec:it.spec,text:source,hasCx:it.hasCx,hasHx:it.hasHx});if(f.resolved||f.functionalFlag)return null;}
 if(id==='bone_limb'&&/хром/.test(t)&&!/прошл|прошел|перестал|не\s+хром|хромоты\s+нет|сейчас\s+(?:все\s+)?нормаль|хожу\s+нормаль/.test(t))return decision('11-limp','ortho',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?1:2,'Хромота: учитывать выраженность и нарушение функции',/особо\s+явно|выражен|не\s+могу\s+ход|ограничен/.test(p)?null:'Уточнить частоту, выраженность хромоты и ограничение ходьбы');
 if((id==='fever_hx'||id==='fever_now')&&/2\s*час|два\s*час/.test(p)&&/изредка|редко/.test(p))return decision('58-short-fever','rheum',2,'Редкие двухчасовые эпизоды температуры, не длительная непрерывная лихорадка');
 if(dir==='allergy'||dir==='derm'){if(/крапив[а-я]*(?![а-я])/.test(t)&&/контакт|месте/.test(t))return decision('57-nettle-contact',dir,null,'Описана локальная контактная реакция на крапиву');}
 if(id==='weight_gain' &&/питани/.test(t)&&/тем\s+же|прежн|не\s+менял/.test(t)&&/14\s*кг|14\s*килограмм/.test(t))return decision('75-weight-gain','endo',1,'Значимая прибавка веса при прежнем питании по сообщению клиента');
 if((['dxn77','scrotal','num_varico_dx','num_varico_susp'].indexOf(id)>=0)&&/варикоцел/.test(t))return decision('48-varicocele','urol',1,'Названо варикоцеле, независимо от раздела анкеты и степени');
 if((id==='dxn64'||id==='varicose')&&/варикоз/.test(t)&&/(?:мошонк|машонк|варикоцел)/.test(t)){var scrotalVaricocele=decision('48-varicocele','urol',1,'Варикозное расширение вен мошонки относится к варикоцеле и урологии');scrotalVaricocele.profileExcluded=true;return scrotalVaricocele;}
 if((id==='dxn64'||id==='varicose')&&/варикоз/.test(t)&&(env.all||[]).some(function(other){return !other.family&&other.id==='op_scrotal'&&/варикоцел[а-яё]*эктом/i.test(norm(other.text||''));})){var varicoceleShorthand=decision('varicocele-shorthand-after-surgery','urol',1,'Слово «варикозное» стоит в том же анамнестическом контексте с варикоцелэктомией; учитывать как мужскую урологическую патологию, а не варикоз вен ног');varicoceleShorthand.profileExcluded=true;return varicoceleShorthand;}
 if(id==='dysphagia')return decision('45-dysphagia','gastro',1,'Сообщается о затруднении глотания, включая периодическое');
 if(id==='freq_inf'||id==='infections_freq')return decision('67-frequent-infections','hemat',2,'Частые инфекции без уточнённого самостоятельного основания; учитывать общую картину');
 return null;
}
function apply(KB){
 var at=originals.indexOf(KB);if(at>=0)return copies[at];
 KB.LISTS=Object.assign({},KB.LISTS||{});KB.LISTS.complaintTestsByDirection=Object.assign({},KB.LISTS.complaintTestsByDirection||{});KB.LISTS.complaintTestsByDirection.urol=Object.assign({},KB.LISTS.complaintTestsByDirection.urol||{},{edema:['ОАМ','суточная протеинурия','креатинин крови, СКФ','УЗИ почек']});
 var copy={};Object.keys(KB).forEach(function(k){if(k.charAt(0)!=='_')copy[k]=KB[k];});copy.SPECS=KB.SPECS.slice().concat(markerSpecs);copy.contextualSkinGate=true;copy.LISTS=Object.assign({},KB.LISTS||{});
 copy.additiveRecognition=true;
 copy.SPECS.push({id:'thyroid_nodule',label:'Узел щитовидной железы по результату исследования',home:'endo',sig:'unexpl',
  re:/(?:щитовидн[а-яё]*\s+желез[а-яё]*|щитовидк[а-яё]*|(?:^|[^а-яё])щж(?![а-яё]))[^.;!?·\n]{0,55}(?:^|[^а-яё])(?:узел|узлы|узелок|узловое образование)(?![а-яё])/i,
  segNot:/(?:лимфоуз|лимфатическ[а-яё]*\s+уз|узл[а-яё]*\s+не\s+(?:выяв|обнаруж)|узл[а-яё]*\s+нет|без\s+узл|кож[а-яё]*\s+узел|узел\s+(?:кожи|на коже))/i});

 copy.SPECS.push({id:'upper_vein_prominence',label:'Выступающие вены верхних конечностей',home:'cardio',sig:'unexpl',additive:true,supersedes:['varicose'],
  segNot:/(?:^|[^а-яё])ног[а-яё]*|нижн[а-яё]*\s+конечност|голен|бедр|ступн|стоп[а-яё]*/i,
  re:/(?:в\s+душе\s+)?(?:(?:выступа|набуха|взду|выпира|видн|расширен)[а-яё]*\s+вен[а-яё]*|вен[а-яё]*\s+(?:выступа|набуха|взду|выпира|видн|расширен)[а-яё]*)\s+(?:на|в\s+области)\s+(?:ладон[а-яё]*|кист[а-яё]*|рук[а-яё]*)/i});

 copy.additiveCommentPairs={dysp_insp:['chest_pain'],floaters:['photopsia'],stool_loose:['heartburn'],clicks:['tbi']};
 // Reviewed spelling corrections feed the existing corrector; fuzzy tolerances stay unchanged.
 copy.spellingRules=[[/(?<![а-яё])немогу(?![а-яё])/gi,'не могу'],[/(?<![а-яё])вжохнуьь(?![а-яё])/gi,'вдохнуть'],[/(?<![а-яё])олергическ/gi,'аллергическ'],[/(?<![а-яё])слезят(?:ь)?(?![а-яё])/gi,'слезятся'],[/балонопостит/gi,'баланопостит']];
 var addedWording={
  dysp_insp:/(?:дышать\s+не\s+(?:могу|мог|могла|получается)|не\s+(?:могу|мог|могла)\s+дышать)\s+полной\s+грудью/i,
  floaters:/мушки\s+(?:появля[а-яё]*(?:ся|сь)|возника[а-яё]*)/i,
  clicks:/челюст[а-яё]*[^.;\n]{0,35}(?:она\s+)?хрустит|хруст[а-яё]*\s+(?:в\s+)?(?:сустав[а-яё]*\s+)?челюст[а-яё]*/i
 };
 copy.SPECS=copy.SPECS.map(function(s){
  if(['stool_loose','dysp_insp','floaters','clicks','vision'].indexOf(s.id)<0)return s;
  var out=Object.assign({},s,{additive:true});
  if(s.id==='clicks')out.additiveWhen=/челюст|рот|рта|жеван|открыв|прикус/i;
  if(s.id==='floaters')out.additiveWhen=/мушк|мошк|занавес|плавающ/i;
  if(s.id==='vision')out.additiveWhen=/(?:снижени|ухудшени)[а-яё]*\s+(?:острот[а-яё]*\s+)?зрени|зрени[а-яё]*\s+(?:снизил|ухудшил|стало\s+хуже)/i;
  if(addedWording[s.id])out.re=new RegExp('(?:'+s.re.source+')|(?:'+addedWording[s.id].source+')',s.re.flags);
  return out;
 });
 // Привязываем горбинку к носу в месте совпадения, сохраняя отдельную жалобу на спину.
 var nasalBefore=/(?:^|[^а-яё])(?:нос(?:а|у|ом|е)?|переносиц[аеы])(?:\s*[,.:–-]?\s*(?:кривой|искривл[её]нный|ж[её]сткий|с|со|большой|выраженной|заметной|небольшой)){0,3}\s*[:–-]?\s+/i;
 var nasalAfter=/\s+(?:(?:ж[её]стк|больш|выраженн|заметн|небольш)[а-яё]*\s+)?(?:на\s+(?:носу|спинке\s+носа|переносице)|носа)(?![а-яё])/i;
 var hump=/(?:горб|ворб)(?:инк[а-яё]*|ом|а|у)?(?![а-яё])/i;
 var nasalShape=new RegExp('(?:'+nasalBefore.source+')'+hump.source+'|'+hump.source+nasalAfter.source+
   '|(?:^|[^а-яё])(?:(?:кривой|искривл[её]нный)\\s+нос|нос\\s+(?:кривой|искривл[её]н))(?![а-яё])','i');
 copy.SPECS.push({id:'nasal_shape',label:'Искривление наружного носа, горбинка на носу',home:'ent',sig:'unexpl',re:nasalShape,additive:true});
 var nasalEdema=/(?:^|[^а-яё])(?:нос[а-яё]*|ноздр[а-яё]*)[^.;\n]{0,70}[ао]л{1,2}ергическ[а-яё]*\s+от[её](?:к|чност)[а-яё]*|[ао]л{1,2}ергическ[а-яё]*\s+от[её](?:к|чност)[а-яё]*[^.;\n]{0,30}(?:нос[а-яё]*|ноздр[а-яё]*)/i;
 copy.SPECS=copy.SPECS.map(function(s){
  if(s.id==='kyphosis'){
   var spineHump='(?<!'+nasalBefore.source+')горб(?![а-яё]*'+nasalAfter.source+')';
   return Object.assign({},s,{re:new RegExp(s.re.source.replace('горб',function(){return spineHump;}),s.re.flags)});
  }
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
 copy.SPECS.push({id:'presyncope',label:'Предобморочное состояние без полной потери сознания',home:'cardio',sig:'unexpl',reviewOnly:true,reviewQuestion:'Предобморочное состояние описано. Уточнить медицинское заключение по эпизоду и оценить его значимость',re:/предобморочн[а-яё]*\s+состояни|до\s+конца\s+сознани[ея]\s+не\s+потерял|(?:просто|только)\s+(?:было\s+)?ощущение\s*,?\s*что\s+потеряю\s+сознани[ея]|просто\s+темнело\s+в\s+глазах[^.;]{0,45}думал[а-яё]*\s*,?\s*что\s+сейчас\s+упаду/i});
 copy.SPECS.push({id:'ag_unmapped_voice',label:'Гнусавость голоса',home:'ent',sig:'unexpl',reviewOnly:true,re:/гнусавост[ьи]\s+голос[а-яё]*|гнусав[а-яё]*\s+голос[а-яё]*|голос[а-яё]*\s+гнусав[а-яё]*/i});
 copy.SPECS.push({id:'ag_unmapped_eye_tension',label:'Чувство напряжения в глазу',home:'ophth',sig:'unexpl',reviewOnly:true,re:/(?:чувство\s+)?напряжени[ея]\s+в\s+глаз[ау]|напряжени[ея]\s+в\s+глазах/i});
 copy.SPECS.push({id:'ag_suspected_cerebellar_mri',label:'Подозрение на изменение мозжечка по МРТ',home:'neuro',sig:'unexpl',re:/(?:мрт|магнитно[- ]резонансн[а-яё]*)[^.;\n]{0,100}(?:подозр[а-яё]*|проблем[а-яё]*)[^.;\n]{0,40}мозжеч|(?:подозр[а-яё]*|проблем[а-яё]*)[^.;\n]{0,50}мозжеч[^.;\n]{0,100}(?:мрт|магнитно[- ]резонансн[а-яё]*)/i});
 copy.SPECS.push({id:'ag_unmapped_water_skin_spots',label:'Пятна на коже после купания',home:'derm',sig:'unexpl',reviewOnly:true,reviewQuestion:'Уточнить, какие пятна появляются после купания, как долго держатся, есть ли зуд и где они расположены',re:/(?:пятн[а-яё]*|покраснен[а-яё]*)[^.\n]{0,80}(?:после\s+(?:купани|водоем|водоём)|купани[а-яё]*\s+в\s+(?:озер|озёр|рек|водоем|водоём))|(?:после\s+купан|купани[а-яё]*\s+в\s+(?:озер|озёр|рек|водоем|водоём))[^.\n]{0,80}(?:пятн[а-яё]*|покраснен[а-яё]*)/i});
 copy.SPECS.push({id:'ag_unmapped_ingrown_nail',label:'Врастание ногтя',home:'derm',sig:'unexpl',reviewOnly:true,reviewQuestion:'Уточнить, есть ли сейчас боль или воспаление при врастании ногтя',re:/(?:враста[а-яё]*|вросш[а-яё]*|вросл[а-яё]*)[^.;\n]{0,30}ног(?:оть|т)|ног(?:оть|т)[а-яё]*[^.;\n]{0,30}(?:враста[а-яё]*|вросш[а-яё]*|вросл[а-яё]*)/i});
 copy.SPECS.push({id:'ag_unmapped_dental_cyst_pain',label:'Киста зуба с болью',home:'dent',sig:'unexpl',reviewOnly:true,additive:true,reviewQuestion:'Уточнить заключение стоматолога по кисте зуба',re:/кист[а-яё]*[^.;\n]{0,40}зуб[а-яё]*[^.;\n]{0,90}бол[а-яё]*|зуб[а-яё]*[^.;\n]{0,35}кист[а-яё]*[^.;\n]{0,90}бол[а-яё]*/i});
 copy.SPECS.push({id:'ag_unmapped_bone_osteochondrosis',label:'Юношеский остеохондроз костей конечностей',home:'ortho',sig:'unexpl',reviewOnly:true,additive:true,reviewQuestion:'Уточнить заключение по юношескому остеохондрозу костей конечностей и его текущие последствия',re:/юношеск[а-яё]*\s+остеохондроз[^.;\n]{0,70}(?:берцов|бедрен|пяточн|плюснев)/i});
 copy.SPECS.push({id:'ag_unmapped_lvh',label:'Гипертрофия левого желудочка (со слов клиента)',home:'cardio',sig:'unexpl',reviewOnly:true,additive:true,reviewQuestion:'Оценить сообщённую гипертрофию левого желудочка в кардиологическом контексте',re:/гипертрофи[а-яё]*\s+лев[а-яё]*\s+желудочк|(?:^|[^а-яё])глж(?![а-яё])/i});
 copy.SPECS.push({id:'ag_unmapped_acanthosis',label:'Возможный чёрный акантоз',home:'derm',sig:'unexpl',reviewOnly:true,reviewQuestion:'Передать на дерматологическое уточнение: устанавливал ли врач чёрный акантоз, есть ли сейчас потемнение кожи и где оно расположено; эндокринные признаки оценить отдельно',re:/ч[её]рн[а-яё]*\s+акантоз|акантоз[а-яё]*/i});
 copy.SPECS.push({id:'ag_unmapped_mallory_weiss',label:'Синдром Мэллори — Вейсса (со слов клиента)',home:'gastro',sig:'unexpl',reviewOnly:true,additive:true,reviewQuestion:'Оценить сообщённый синдром Мэллори — Вейсса и его возможные текущие последствия',re:/м[эе]лл?ори\s*[-–—]\s*вейс[с]?[а-яё]*/i});
 copy.SPECS.push({id:'ag_pancreas_thickening',label:'Утолщение поджелудочной железы по описанию клиента',home:'gastro',sig:'unexpl',re:/(?:утолщен[а-яё]*[^.;\n]{0,50}поджелуд|поджелуд[^.;\n]{0,50}утолщен[а-яё]*)/i});
 // Complaint-bound testing cannot disappear when a different disease profile wins.
 copy.LISTS=Object.assign({},KB.LISTS);copy.LISTS.complaintTests=Object.assign({},KB.LISTS.complaintTests);copy.LISTS.scopedOnceUnless=true;
 copy.LISTS.complaintTestsByDirection=Object.assign({},KB.LISTS.complaintTestsByDirection||{});
 copy.LISTS.complaintTestsByDirection.cardio=Object.assign({},copy.LISTS.complaintTestsByDirection.cardio||{},{syncope:['ЭКГ в 12 отведениях']});
 copy.LISTS.complaintTestsByDirection.ent=Object.assign({},copy.LISTS.complaintTestsByDirection.ent||{},{ozena:['КТ околоносовых пазух']});
 copy.LISTS.complaintTestsByDirection.urol=Object.assign({},copy.LISTS.complaintTestsByDirection.urol||{},{dark_urine:['ОАМ'],hematuria:['ОАМ']});
 copy.LISTS.complaintTestsByDirection.ortho=Object.assign({},copy.LISTS.complaintTestsByDirection.ortho||{},{joints:['рентгенография суставов']});
 copy.LISTS.complaintTestsByDirection.rheum=Object.assign({},copy.LISTS.complaintTestsByDirection.rheum||{},{raynaud:['капилляроскопия ногтевого ложа','осмотр ревматолога']});
 // Owner rule 19 Nov: either symptom independently starts evaluation, without admitting a diagnosis.
 var axialPlan=(copy.NOSO['анкилозирующий спондилоартрит (болезнь Бехтерева)'].tests||[]).slice();
 ['back_night','back_ex_relief'].forEach(function(id){copy.LISTS.complaintTestsByDirection.rheum[id]=axialPlan.slice();});
 copy.SPECS.push({id:'cold_fingers',label:'Необычная чувствительность пальцев к холоду',home:'rheum',sig:'context',re:/чувствительност[а-яё]*\s+пальц[а-яё]*\s+к\s+холод/i});
 // Сердцебиение может входить в несколько направлений. Исследование ритма относится к кардиологии.
 ['palp','palp_attack','palp_irreg'].forEach(function(id){
  var cardiacTests=copy.LISTS.complaintTestsByDirection.cardio;
  cardiacTests[id]=(cardiacTests[id]||[]).concat(['Холтер-ЭКГ']);
 });

 function protect(fn){return function(t){return fn(String(t).replace(/hla[- ]?b27/gi,'__hla_marker__')).replace(/__hla_marker__/g,'HLA-B27');};}
 copy.icdExpand=protect(KB.icdExpand);copy.normalizeLay=protect(KB.normalizeLay);
 // Ordinary observations: no direct priority. They enter the same scorer as existing complaints.
 copy.SPECS.push({id:'breast_enlargement',label:'Увеличение молочных желёз',home:'endo',sig:'unexpl',re:/увеличени[а-яё]*\s+(?:обеих\s+)?молочн[а-яё]*\s+жел[её]з|молочн[а-яё]*\s+жел[её]з[а-яё]*\s+(?:увелич|набух|вырос)/i});
 copy.LISTS.complaintTestsByDirection.endo=Object.assign({},copy.LISTS.complaintTestsByDirection.endo||{},{breast_enlargement:['пролактин крови']});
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
 copy.NOSO=Object.assign({},KB.NOSO);
 ['рефлекторный обморок','аритмогенный обморок','кардиогенный обморок'].forEach(function(name){if(copy.NOSO[name])copy.NOSO[name]=Object.assign({},copy.NOSO[name],{independentFirstLine:true});});
copy.NOSO[bloodName]={typical:bloodIds,specific:[],atypical:[],verified:[],tests:['ОАК с лейкоцитарной формулой и тромбоцитами'],tests2:[],screening:true};
 ['нейроциркуляторная астения','вегетативно-сосудистая дистония с частыми кризами и обмороками'].forEach(function(name){if(copy.NOSO[name])copy.NOSO[name]=Object.assign({},copy.NOSO[name],{capTier:2,capWhy:'ВСД и нейроциркуляторная астения: самостоятельный вклад не выше сомнительного'});});
 if(copy.NOSO['хроническая рецидивирующая пиодермия'])copy.NOSO['хроническая рецидивирующая пиодермия']=Object.assign({},copy.NOSO['хроническая рецидивирующая пиодермия'],{capUnless:['dxn44'],capUnlessWhy:'Повторяющиеся гнойники без названного диагноза дают только сомнительное направление'});
 copy.RBMAP=Object.assign({},KB.RBMAP);copy.RBMAP[bloodName]=[[11,'аб']];
 copy.COMPLEXES=KB.COMPLEXES.slice().concat([{id:'H_blood_changes',dir:'hemat',title:'Изменения состава крови — уточнить причину',task:'уточнить изменение анализа крови, не устанавливая диагноз по отдельному показателю',members:bloodIds.map(function(id){return id==='lab_plt_up'?{id:id,core:1,solo:1}:{id:id};}),hyp:[bloodName],core0:['lab_plt_up'],q:['Какие значения тромбоцитов, референсы и результаты повторного ОАК?']}]);
 copy.COMPLEXES=copy.COMPLEXES.map(function(c){if(c.id!=='U_lower')return c;return Object.assign({},c,{members:c.members.concat([{id:'polyuria',core:1,when:urineFrequencyStatement},{id:'nocturia',core:1,when:urineFrequencyStatement}]),core0:(c.core0||[]).concat(['polyuria','nocturia'])});});

 [{id:'ag_post_dental',label:'Кровоточивость после удаления зубов (со слов)',home:'hemat',re:/(?:после|полсе)\s+(?:(?:удалени|удолени)[а-яё]*\s+зуб|операци[а-яё]*|хирургическ[а-яё]*\s+вмешательств[а-яё]*)[^.;\n]{0,180}(?:кров[^.;\n]{0,45}(?:не\s+)?(?:останавлива|останов|прекращ)|(?:необходим|пришлось|нужн[а-яё]*|повторн[а-яё]*)[^.;\n]{0,45}(?:зашив|ушив|медицинск[а-яё]*\s+помощ)|(?:3|три)\s+дн[яей][^.;\n]{0,35}кровоточ)/i},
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
 originals.push(KB);copies.push(copy);baseNosologies.push(copy.NOSO);return copy;
}
function painLimitedInspiration(KB,all,Core){
 var active=all.filter(function(i){if(i.family||i.agreed&&(i.agreed.tier===null||i.agreed.profileExcluded))return false;var s=Core.evidenceState(i);return s.s1.keep&&s.s2.keep;});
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
 var active=all.filter(function(i){if(i.family||i.agreed&&i.agreed.profileExcluded)return false;var e=Core.evidenceState(i);return e.s1.keep&&e.s2.keep;});
 // A TB dispensary registration prompted only by a large Mantoux is an
 // exposure/surveillance history, not a diagnosis. Keep explicit clinician-
 // diagnosed TB (including a disputed report of diagnosis) eligible.
 var diagnosis=active.some(function(i){
  if(i.id!=='dx_tb'||!Core.readContext(i).namedEligible)return false;
  var t=norm(i.text||'');
  var mantouxFollowup=/(?:уч[её]т[ае]|наблюден|диспансерн[а-яё]*\s+наблюден)[^.;\n]{0,100}(?:манту|туберкул[а-яё]*\s+диспансер)|(?:манту|туберкул[а-яё]*\s+диспансер)[^.;\n]{0,100}(?:уч[её]т[ае]|наблюден)/i.test(t);
  var explicitDiagnosis=/(?:диагноз[а-яё]*|установил[а-яё]*\s+врач|врач[а-яё]*\s+(?:наш[её]л|поставил|установил)|лечил[а-яё]*\s+туберкул|туберкул[а-яё]*\s+(?:л[её]гк|кост|сустав|орган))/i.test(t);
  return !(mantouxFollowup&&!explicitDiagnosis);
 });
 var positiveTest=active.some(function(i){return i.id==='syn_dx_tb'&&/вираж|гиперерг|положительн/i.test(i.text);});
 var longCough=active.some(function(i){
  if(i.id!=='cough')return false;var f=Core.readContext(i);if(!f.current||f.resolved)return false;
  // If a comment explains the selected duration as a shorter past illness,
  // measure the comment rather than treating the questionnaire label as fact.
  var units=i.units||[],groups={};units.forEach(function(u){var a=u.answer||{},key=a.id||('unit-'+Object.keys(groups).length),label=norm(a.label||'');(groups[key]||(groups[key]={labels:[],comments:[]}));(u.t||[]).forEach(function(value){var v=norm(value).replace(/[·\s]+$/g,'').trim();if(!v)return;if(label&&v===label)groups[key].labels.push(v);else groups[key].comments.push(v);});});
  var durationSources=[];Object.keys(groups).forEach(function(key){var g=groups[key];durationSources=durationSources.concat(g.comments.length?g.comments:g.labels);});
  var durationText=durationSources.join(' · ')||i.text||'';
  var re=/(\d+)\s*(?:-?х\s*)?(дн[яей]*|недел[а-яё]*|месяц[а-яё]*)/gi,m;
  while((m=re.exec(durationText))){var n=Number(m[1]),around=durationText.slice(Math.max(0,m.index-45),m.index+80);if(/(?:в\s+прошлом\s+году|год\s+назад|в\s+детств[а-яё]*|раньше|ранее|тогда\s+был)/i.test(around))continue;if(/^дн/i.test(m[2])&&n>=21||/^нед/i.test(m[2])&&n>=3||/^мес/i.test(m[2])&&n>=1)return true;}
  return /(?:три\s+недели|четыре\s+недели|более\s+месяца|больше\s+месяца|месяцами)/i.test(durationText)&&!/(?:в\s+прошлом\s+году|год\s+назад|в\s+детств[а-яё]*|раньше|ранее)/i.test(durationText);
 });
 var uriBoundHemoptysis=active.some(function(i){return i.id==='hemoptysis'&&/(?:во\s+время|на\s+фоне|при)\s+(?:орви|простуд[а-яё]*|респираторн[а-яё]*\s+инфекц)/i.test(norm(i.text||''));});
 // An unqualified duplicate answer is not proof of a separate non-URI episode.
 // Only explicit independence from colds may override a URI-bound answer.
 var nonUriHemoptysis=active.some(function(i){return i.id==='hemoptysis'&&/(?:вне\s+(?:орви|простуд[а-яё]*|болезн[а-яё]*)|не\s+связан[а-яё]*\s+с\s+(?:орви|простуд[а-яё]*)|без\s+(?:орви|простуд[а-яё]*))/i.test(norm(i.text||''));});
 var systemic=active.some(function(i){
  if(i.id==='night_sweat')return !/(?:при\s+простуд[а-яё]*|во\s+время\s+орви|на\s+фоне\s+орви)/i.test(norm(i.text||''));
  if(i.id==='weightloss')return !(i.agreed&&i.agreed.id==='unquantified-weight-loss-endo');
  if(i.id==='fever_now')return !Core.readContext(i).resolved;
  return i.id==='hemoptysis'&&nonUriHemoptysis;
 });
 // Contact alone, even with nonspecific cough/weight loss, keeps TB in the
 // doubtful differential but does not unlock TB-specific studies. Those need
 // a named diagnosis/positive test or prolonged cough together with systemic signs.
 // Prolonged cough and nonspecific constitutional symptoms may justify review,
 // but are not sufficient to unlock TB-specific tests without named disease
 // evidence or a positive TB-specific screening result.
 var strong=diagnosis||positiveTest;
 var pulmonary=active.some(function(i){return i.block==='pulmo'&&['cough','dyspnea','dysp_insp','dysp_exp','wheeze','sputum','hemoptysis'].indexOf(i.id)>=0&&Core.readContext(i).current;});
 var independentHemoptysis=active.some(function(i){return i.id==='hemoptysis'&&!(i.agreed&&i.agreed.id==='sputum-blood-attributed-to-nasal-bleeding');});
 var nonSpecificRespiratoryOnly=pulmonary&&!diagnosis&&!positiveTest&&!independentHemoptysis&&!active.some(function(i){return ['tb_contact','fistula','parasites'].indexOf(i.id)>=0;});
 var extra='туберкулёз внелёгочной локализации (кости, суставы, мочеполовые органы)';
 var local=active.some(function(i){return i.id==='dx_tb'&&Core.readContext(i).namedEligible&&(KB.NOSO[extra].dxTerm||/a^/).test(i.text)||i.id==='fistula'&&/кост|сустав|позвоноч/i.test(i.text);});
 if(!strong){
  var name='перенесённая инфекция неясной природы (в т.ч. туберкулёз)',n=KB.NOSO[name];
  KB.NOSO=Object.assign({},KB.NOSO);KB.NOSO[name]=Object.assign({},n,{capTier:2,capWhy:'Только неспецифические признаки: не выше сомнительного, без автоматического обследования по гипотезе туберкулёза',tests:[],tests2:[]});
 }
 return {strong:strong,local:local,uriBoundHemoptysis:uriBoundHemoptysis&&!nonUriHemoptysis,longCough:longCough,nonSpecificRespiratoryOnly:nonSpecificRespiratoryOnly};
}
// Квалификаторы из соседней строки действуют лишь на свой вариант ответа.
// Они не отменяют независимую жалобу из другого раздела или другого эпизода.
function reviewAnswerScope(it,units,env){
 if(it.family||!units.length)return null;
 function clarify(key,why,question){
  var rule=decision(key,null,null,why,question);
  rule.profileExcluded=true;
  rule.exclusive=false;
  return rule;
 }
 function everyAnswer(pattern){
  return units.every(function(u){return pattern.test(norm(u.t.join(' · ')));});
 }
 function localReply(u){
  if(!u.answer||u.answer.start==null||u.answer.end==null)return '';
  return norm(env.text.slice(u.answer.start,u.answer.end));
 }
 if(it.id==='syn_dxn65'){
  if(everyAnswer(/в челюсти|челюстн[а-я]* кист/))
   return clarify('jaw-cyst-reported','Указана киста с известной локализацией в челюсти','Уточнить заключение по снимку челюсти и наличие кисты на момент обращения');
  if(everyAnswer(/в м[ао]шонке|киста мошонки/))
   return clarify('scrotal-cyst-reported','Указана киста в области мошонки','Уточнить результаты осмотра уролога и УЗИ мошонки по поводу кисты');
 }
 if(it.id==='gyn_pain'&&everyAnswer(/(?:анальн[а-я]* отверст|задн[а-я]* проход)/)&&
    !/(?:мочеиспускан|яичк|мошонк|уретр|простат|полового члена)/.test(norm(it.text))&&
    env.all.some(function(x){return !x.family&&['anal','hemorrhoids'].indexOf(x.id)>=0&&/трещин|геморро/.test(norm(x.text));}))
  return clarify('perineal-site-needs-clarification','Указаны промежность и анальное отверстие, источник боли не определён','Уточнить, есть ли боль в промежности отдельно от анальных жалоб');
 if(it.id==='dx_hiv'&&everyAnswer(/^(?:я\s+)?(?:обследовал(?:ся|ась)|проверял(?:ся|ась)|сдавал[аи]?(?:\s+анализ[ыа]?)?)\s+(?:только\s+)?на\s+вич[.! ]*$/))
  return clarify('hiv-test-only','Указан объём обследования, результат не сообщён','Уточнить дату и результат исследования на ВИЧ, а также какие другие инфекции проверяли');
 if(it.id==='dx_ulcer'&&everyAnswer(/язвенн[а-я]* болезнь [^.;]{0,38}\(\s*в прошлом\s*\)/)&&!/рецидив|сейчас|подтверждена снова/.test(norm(it.text)))
  return clarify('historical-ulcer-only','Язвенная болезнь указана как перенесённая','Уточнить сведения о язве в прошлом и результаты последнего обследования желудка');
 if(it.id==='dx_pancr'&&everyAnswer(/(?:как\s+при|похож[а-я]*\s+на)\s+панкреатит[а-я]*(?![а-я])/)
    &&!/(?:установлен|подтвержден|диагноз|хроническ[а-я]*\s+панкреатит)/.test(norm(it.text)))
  return clarify('pancreatic-pain-comparison','Боль сравнивается с прошлым эпизодом','Уточнить, подтверждал ли врач панкреатит при повторных болях');
 if(it.id==='syncope'){
  var denied=units.some(function(u){return /(?:ранее\s+)?терял[а]?\s+сознание\s*·\s*не было[.! ]*$/i.test(u.t.join(' · '));});
  var independent=units.some(function(u){
   var answer=norm(u.t.join(' '));
   return /(?:[1-9]\d*\s+(?:обморок|эпизод)|в\s+20\d\d\s+году|был[ои]?\s+(?:один|два|три)\s+обморок|(?:потерял|терял)[а]?\s+сознание\s+(?:вчера|сегодня|недавно)|падал[а]?\s+в обморок\s+(?:на днях|вчера|в прошлом месяце))/.test(answer);
  });
  if(denied&&!independent)
   return clarify('conflicting-syncope-history','Отрицание потери сознания противоречит отмеченным характеристикам','Сопоставить ответ «Не было» с описанием эпизода и уточнить, была ли потеря сознания, в том числе при нагрузке');
 }
 if(it.id==='fever_hx'&&everyAnswer(/·\s*(?:только|лишь)\s+(?:при|во время|на фоне)\s+(?:орви|простуд[а-я]*)[.! ]*$/))
  return clarify('fever-only-during-uri','Температура отмечалась только при респираторной инфекции');
 if(it.id==='weight_gain'&&everyAnswer(/^(?:масса тела|вес)\s+не\s+(?:набирается|растет|увеличивается)[.! ]*$/))
  return clarify('no-weight-gain','Отсутствие прибавки веса не подтверждает его увеличение');
 if(it.id==='weightloss'&&/вес\s+не\s+(?:изменен|менялся|меняется|изменился)/.test(norm(it.text))&&
    everyAnswer(/вес\s+не\s+(?:изменен|менялся|меняется|изменился|набирается)|^(?:худел[а]?|похудел[а]?) без видимых причин$/)&&
    !/\d+\s*кг|за последн|в последнее время/.test(norm(it.text)))
  return clarify('stable-weight-history','В пояснении сообщается о стабильном весе','Уточнить, когда и на сколько снижалась масса тела, если сейчас вес стабилен');
 if(it.id==='hemoptysis'&&units.every(function(u){
  var local=localReply(u)||norm(u.t.join(' · '));
  if(/(?:также|бывает и|отдельно|помимо)|(?:независимо|вне|без)\s+(?:носов|кровотечен)/.test(local))return false;
  if(/после\s+(?:кровотеч[а-я]*\s+из носа|носов[а-я]*\s+кровотечени)/.test(local))return true;
  // Короткая отсылка допустима только при наличии полного пояснения в другой
  // строке про кровь в мокроте и отсутствии другого указанного источника.
  if(!/·\s*после\s+кровотечения[.! ]*$/.test(local.trim()))return false;
  return env.all.some(function(other){return other.id==='hemoptysis'&&!other.family&&
   (other.units||[]).some(function(v){return /после\s+кровотеч[а-я]*\s+из носа/.test(localReply(v));});});
 }))
  return clarify('blood-after-epistaxis','Сообщается о крови в мокроте после носового кровотечения. Источник крови требует уточнения','Уточнить, бывают ли прожилки крови в мокроте независимо от кровотечения из носа');
 if(['allergy','skin_irrit','dxn108'].indexOf(it.id)>=0&&it.block==='allergy'){
  var resolved=/(?:уже|сейчас|теперь|больше)\s+нету?\s+(?:никакой\s+)?аллергическ[а-я]*\s+реакци/;
  var foodOnly=/ранее были аллергические реакции|пищев[а-я]* аллерги[а-я]* был[аи]|высыпания провоцируются приемом пищи|уже нету? (?:никакой )?аллергическ/;
  var sameReaction=env.all.some(function(other){
   return other.block===it.block&&!other.family&&other.id==='skin_irrit'&&
    (other.units||[]).some(function(u){var t=norm(u.t.join(' '));return /высыпания провоцируются приемом пищи/.test(t)&&resolved.test(t);});
  });
  if(sameReaction&&everyAnswer(foodOnly)&&!/пыльц|лекарств|животн|сейчас\s+есть|по-прежнему/.test(norm(it.text)))
   return clarify('resolved-food-reaction','Реакция на пищу отмечалась раньше, сейчас её отрицают','Уточнить, когда была последняя реакция на пищу и были ли другие провоцирующие факторы');
 }
 return null;
}
function prepare(text,KB,prepared,Core){
 var kbIndex=copies.indexOf(KB);if(kbIndex>=0)KB.NOSO=Object.assign({},baseNosologies[kbIndex]);
 var all=[].concat.apply([],prepared.blocks.map(function(b){return b.items;}));applyQuestionnaireNegations(all,KB);var env={text:text,KB:KB,all:all,diagnosisCache:Object.create(null),diagnosisSpecs:KB.SPECS.filter(function(s){return s.dx||s.noso;}),readContext:Core&&Core.readContext,correctEvidenceText:function(value){var corrected=Core&&Core.fixTypos?Core.fixTypos(KB,String(value||'')):String(value||'');return KB.normalizeLay?KB.normalizeLay(corrected):corrected;},respiratory:all.some(function(it){if(it.family||['dyspnea','dysp_exp','dysp_insp','wheeze','cough'].indexOf(it.id)<0||!it.hasCx)return false;var state=Core&&Core.evidenceState?Core.evidenceState(it):null;return state?state.s1.keep&&state.s2.keep&&state.current:!/жалоб\s+нет|не\s+беспоко/.test(it.text);})};
 all.filter(function(it){return it.id==='chest_pain'&&it.block==='cardio'&&!it.family;}).forEach(function(it){
  var unit=(it.units||[]).filter(function(u){return u.answer&&/^отмечаю\s+боль\s+в\s+груди/i.test(u.answer.label||'')&&u.answer.start!=null;})[0];if(!unit)return;
  var start=unit.answer.start,section=text.slice(start),boundary=/\n(?=(?:[А-ЯЁ][А-ЯЁа-яё \t-]{1,55}:|(?:Отмечаю|Беспокоит|Бывают|Ранее|У родственников)\b))/.exec(section);if(boundary)section=section.slice(0,boundary.index);
  var re=/Боль\s+(?:усиливается\s+при\s+(?:ходьбе|физической\s+нагрузке|нагрузке|беге)|ослабевает\s+после\s+прекращения\s+(?:физической\s+)?нагрузки)/gi,m;
  while((m=re.exec(section))){if((it.text||'').toLowerCase().indexOf(m[0].toLowerCase())>=0)continue;var src={start:start+m.index,end:start+m.index+m[0].length,quote:m[0],origin:'questionnaire',sourceSection:unit.sourceSection};it.units.push({t:[m[0]],s:unit.s,sourceSection:unit.sourceSection,spans:[{text:m[0],source:src}]});(it.texts||(it.texts=[])).push(m[0]);it.text=it.texts.join(' · ');}
 });
 env.unknown=[].concat.apply([],prepared.blocks.map(function(b){return (b.unknown||[]).map(function(t){return {block:b.id,text:t};});}));
 env.infantDerm=all.some(function(i){return !i.family&&/атопическ[^.;]{0,30}дерматит/.test(norm(i.text))&&/до\s+(?:года|1\s*года)|младенчеств/.test(norm(i.text));});
 env.currentDerm=all.some(function(i){var t=norm(i.text);return !i.family&&i.hasCx&&(/высыпан|сыпь|зуд|пятн/.test(t)||/сейчас[^.;]{0,25}(?:дерматит|экзем)/.test(t))&&!/высыпаний\s+нет|нет\s+высып|до\s+года|младенчеств/.test(t);});
 env.hcvTreatment=all.filter(function(i){return !i.family&&/гепатит[а-я]*\s*[cс](?![а-яa-z])|\bhcv\b/.test(norm(i.text))&&/лечени|лечил|пролеч|лечусь|лечен/.test(norm(i.text));}).map(function(i){return norm(i.text);}).join(' · ');
 var ids={};all.forEach(function(i){var hasPositiveEvidence=!i.units||!i.units.length||i.units.some(function(u){return u.questionnaireAnswer!=='negative'&&u.questionnaireAnswer!=='uncertain';});if(!i.family&&hasPositiveEvidence)ids[i.id]=true;});
 KB.agreedGlobal=[];if(ids.lab_plt_up)KB.agreedGlobal.push('83-blood-observations-general-scoring');
 if(ids.dysp_exp&&/(?:тяжело|трудно|тяжелее|труднее|не\s+могу|не\s+получается)\s+(?:полностью\s+)?вдох(?:нуть)?\s+и\s+выдох/i.test(text))KB.agreedGlobal.push('coordinated-respiratory-phases');
 if(ids.palp||ids.palp_attack||ids.palp_irreg)KB.agreedGlobal.push('palpitation-complaint-holter');
 if(Object.keys(ids).some(function(id){return /^num_(?:spin|gad|hads_[ad])_(?:dx|susp|norm)$/.test(id);}))KB.agreedGlobal.push('evaluate-existing-screening-scores');
 if(ids.bone_limb&&ids.joints&&ids.bone_pain){KB.NOSO=Object.assign({},KB.NOSO);Object.keys(KB.NOSO).forEach(function(name){if(/туберкул[её]з.*внел[её]гочн/.test(name)){KB.NOSO[name]=Object.assign({},KB.NOSO[name]);KB.NOSO[name].typical=(KB.NOSO[name].typical||[]).filter(function(id){return ['bone_limb','bone_pain','joints'].indexOf(id)<0;});}});KB.agreedGlobal.push('4-nonspecific-bone-joint-limp');}
 // Preserve cross-section context on this encounter, even when allergy is
 // routed by a separate decision and excluded from the generic symptom pool.
 var airborne=all.filter(function(i){
  if(i.family||['allergy','dx_rhinitis_all','nasal_disch','edema','eyelid','nose'].indexOf(i.id)<0)return false;
  return (i.units||[]).some(function(u){
   if(['negative','uncertain'].indexOf(u.questionnaireAnswer)>=0)return false;
   var v=norm(u.t.join(' '));
   if(/(?:не\s+бывает|нет|отрицаю|нету)\s+аллерг|аллерги[а-яё]*\s*[-—:]?\s*нет|у\s+(?:матери|мамы|отца|брата|сестры)|только\s+в\s+детстве|больше\s+не\s+повторя/.test(v))return false;
   return /пыльц|цветени|берез|поллиноз|аллергическ[а-я]*\s+ринит|на\s+(?:шерсть|кошк|собак|домашнюю\s+пыль|пылев[а-я]*\s+клещ)|^аллерги[яию]\s*(?:[-—:]?\s*да)?[.!]?$/.test(v);
  });
 });
 all.forEach(function(it){
  if(it.id==='cough')it.airborneContext=airborne;

  // Сохранённые для аудита отрицательные ответы не могут быть основанием
  // для согласованных правил; учитываем только оставшиеся положительные единицы.
  var units=(it.units||[{t:it.texts||[it.text]}]).filter(function(unit){return unit.questionnaireAnswer!=='negative'&&unit.questionnaireAnswer!=='uncertain';});
  if(it.units&&it.units.length&&!units.length)return;
  var scoped=reviewAnswerScope(it,units,env);
  if(scoped&&!(it.notes||[]).length){it.agreed=scoped;return;}
  if(it.id==='skin_irrit'&&/зуд\s+(?:в\s+)?глаз|слезотечени|чешутся\s+глаза/i.test(it.text)&&units.every(function(u){
    var v=norm(u.t.join(' ')).replace(/без\s+сыпи,?\s+зуда\s+и\s+отеков/g,'');
    return (!/зуд|кож|высыпан|дерматит|сыпь|чеш|раздражени/.test(v)||/зуд\s+(?:в\s+)?глаз|слезотечени|чешутся\s+глаза/.test(v))&&!/(?:кож|высыпан|крапивниц|дерматит|сыпь(?![а-яё])|зуд\s+(?!в\s+глаз|глаз|и\s+отек))/i.test(v);
  })){
    it.agreed=decision('ocular-itch-not-skin-irritation','ophth',null,'Зуд глаз без самостоятельного описания кожной жалобы');return;
  }
  if(it.id==='edema'&&/(?:веки|век)(?![а-яё])/i.test(it.text)&&units.every(function(u){
    var v=norm(u.t.join(' '));
    if(/без\s+сыпи,?\s+зуда\s+и\s+отеков/.test(v)&&!/(?:отекаю|отекли|отек\s+)/.test(v))return true;
    return /отек[а-яё]*\s+(?:только\s+)?(?:век|веки|века)|отекают\s+веки/.test(v)&&
      /пыльц|цветени|берез|весной|аллерг/.test(v)&&!/(?:голен|лодыж|нижн[а-яё]*\s+конечност|отекают\s+ноги|отек[а-яё]*\s+ног)/.test(v);
  })){
    it.agreed=decision('seasonal-lid-edema','allergy',2,'Сезонная реакция с отёком только век');return;
  }
  var hematuriaResponses=units.filter(function(u){var t=norm(u.t.join(' · '));return /(?:наличи[ея]\s+примес[ьи]\s+кров[ьи]\s+в\s+моч[её]|кров[ьи]\s+в\s+моч[её]|моч[а-яё]*\s+красн[а-яё]*)/.test(t);});
  if(it.id==='hematuria'&&hematuriaResponses.length&&hematuriaResponses.every(function(u){return /(?:^|[^а-яё])нет(?:$|[^а-яё])/.test(norm(u.t.join(' · ')));})){it.agreed=decision('explicit-hematuria-denial','urin',null,'В уточняющем ответе кровь в моче или красная моча прямо отрицается');it.agreed.profileExcluded=true;it.agreedMentions=[it.agreed];return;}
  if(it.spec.dx||it.spec.noso)it.assertionTexts=units.map(function(u){return diagnosisAssertion(it,u.t.join(' · '),env);});
  var choices=units.map(function(u){var source=u.t.join(' · ');if(it.id==='stool_loose'&&u.question&&u.answer)source+=(u.commentFacts||[]).map(function(c){return ' · '+c.text;}).join('');if(it.id==='skin_irrit'&&u.question&&u.answer&&u.answer.start!=null&&u.answer.end!=null)source+=' · '+env.text.slice(u.answer.start,u.answer.end);if(it.id==='dxn26'&&u.answer&&/ранее\s+болел\s+отитом/i.test(u.answer.label||''))source=(u.answer.label||'')+' · '+source;return classify(it,source,env);});
  // Keep date ranges intact across parser-created units/line breaks. A dated
  // diagnosis is historical context; it must not be re-admitted as an active
  // named diagnosis when current screening scores are below threshold.
  var datedPsychDiagnosis=/тревожно[- ]депрессивн[а-яё]*\s+расстройств[а-яё]*[^.;]{0,70}с\s+\d{1,2}[./]\d{4}\s+по\s+\d{1,2}[./]\d{4}/i.test(norm(it.text||env.text||''));
  // At prepare time scale items have not yet passed S1/S2; the normalized IDs
  // already encode that these particular scores are below threshold.
  var lowPsychScales=all.some(function(other){return ['num_hads_d_norm','num_gad_norm'].indexOf(other.id)>=0;});
  if(datedPsychDiagnosis&&lowPsychScales&&it.id==='dxn62'){var datedPsychCap=decision('time-bounded-psychiatric-diagnosis-needs-remission-confirmation','psych',2,'Психиатрический диагноз указан за завершившийся период, а текущие HADS-D и GAD-7 ниже клинических порогов; до подтверждения ремиссии считать вклад сомнительным','Уточнить, сохраняются ли симптомы сейчас и подтверждал ли психиатр ремиссию после завершения лечения');datedPsychCap.exclusive=false;datedPsychCap.profileExcluded=true;choices=[datedPsychCap];}
  if(datedPsychDiagnosis&&lowPsychScales&&it.id==='anxiety'){var historicalDiagnosisSymptom=decision('dated-psychiatric-diagnosis-not-current-anxiety-symptom','psych',null,'Слова «тревожно-депрессивное расстройство» входят в датированную запись о прежнем диагнозе; текущие тревожные симптомы отдельно не описаны');historicalDiagnosisSymptom.profileExcluded=true;choices=[historicalDiagnosisSymptom];}
  if(it.id==='ozena'){var completeNasalContext=classify(it,it.text,env);if(completeNasalContext&&completeNasalContext.id==='crusting-smell-without-foul-discharge')choices=[completeNasalContext];}
  if(it.id==='tb_contact'){
   function current(id){return all.some(function(other){if(other.family||other.id!==id)return false;var state=Core.readContext(other);return state.current&&!state.resolved;});}
   var respiratory=current('cough')||current('sputum')||current('hemoptysis'),systemic=current('weightloss')||current('night_sweat')||current('fever_now')||current('fever_hx');
   if(respiratory&&systemic)choices=[decision('tb-contact-with-nonspecific-symptoms','infect',2,'Контакт с туберкулёзом сочетается с текущими респираторными и системными жалобами; оставить сомнительное инфекционное направление без автоматических специфичных исследований на ТБ')];
  }
  if(['freq_inf','infections_freq'].indexOf(it.id)>=0){var infectionHistory=norm(it.text||'');var activeInfectionFrequency=/(?:сейчас|в\s+настоящее\s+время|до\s+сих\s+пор|по\s+сей\s+день|последн[а-яё]*\s+(?:месяц|год)|во\s+взрослом\s+возрасте)[^.;·\n]{0,70}(?:часто\s+боле|част[а-яё]*\s+инфекц|орви|респираторн[а-яё]*|отит|синусит|пневмон)|(?:часто\s+боле|част[а-яё]*\s+инфекц|орви|респираторн[а-яё]*|отит|синусит|пневмон)[^.;·\n]{0,70}(?:сейчас|до\s+сих\s+пор|по\s+сей\s+день|во\s+взрослом\s+возрасте)/i.test(infectionHistory);if(/(?:в\s+детств[еа]|в\s+раннем\s+возрасте|до\s+\d{1,2}\s*лет)/i.test(infectionHistory)&&!activeInfectionFrequency){var pastInfections=decision('childhood-only-frequent-infections','hemat',null,'Частые инфекции явно отнесены только к детству; без описания текущих повторных инфекций это анамнез, не активный гематологический признак');pastInfections.profileExcluded=true;choices=[pastInfections];}}
  if(it.id==='dxn35'&&units.length>1){var refractiveQuestionIds=units.map(function(u){var found=[];(u.spans||[]).forEach(function(span){var source=span&&span.source;while(Array.isArray(source)&&source.length)source=source[0];if(source&&source.questionId&&found.indexOf(source.questionId)<0)found.push(source.questionId);});return found.length===1?found[0]:null;}),sameRefractiveAnswer=!!refractiveQuestionIds[0]&&refractiveQuestionIds.every(function(id){return id===refractiveQuestionIds[0];});if(sameRefractiveAnswer&&units.some(function(u){return /операци[а-яё]*\s+по\s+поводу\s+коррекци/i.test(u.t.join(' '));})&&!/после\s+(?:лазерн[а-яё]*\s+)?коррекци[^.;\n]{0,60}(?:миоп|астигмат|близорук)/i.test(it.text||'')){var refractiveContext=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);if(refractiveContext&&refractiveContext.id==='51-refractive-correction')choices=[refractiveContext];}}
  if(it.id==='dx_disc'&&units.length&&units.every(function(u){return u.sourceSection&&u.sourceSection===units[0].sourceSection;})&&/юношеск[а-яё]*\s+остеохондроз[^.;\n]{0,80}(?:берцов|бедрен|пяточн|плюснев)/i.test(it.text||'')&&!/остеохондроз[^.;\n]{0,50}(?:позвоноч|шейн[а-яё]*\s+отдел|поясничн[а-яё]*\s+отдел)/i.test(it.text||'')){var boneOsteochondrosis=decision('bone-osteochondrosis-not-spinal','ortho',null,'Юношеский остеохондроз указан в костях конечности; диагноз остеохондроза позвоночника этим не установлен');boneOsteochondrosis.profileExcluded=true;choices=[boneOsteochondrosis];}
  if(it.id==='skin_irrit'&&units.some(function(u){return /нет(?:у)?\s+(?:у\s+меня\s+)?высыпани[йя]|высыпани[йя]\s+(?:у\s+меня\s+)?нет|высыпания\s+расположены[\s·:]{0,12}обычно\s+их\s+нет/i.test(u.t.join(' '));})&&units.every(function(u){var v=u.t.join(' ');return /нет(?:у)?\s+(?:у\s+меня\s+)?высыпани[йя]|высыпани[йя]\s+(?:у\s+меня\s+)?нет|высыпания\s+расположены[\s·:]{0,12}обычно\s+их\s+нет/i.test(v)||/^высыпания\s+расположены\s*[·:]*\s*(?:на\s+)?(?:спин[аеиу]\s*)?родинк[а-яё]*\s*$/i.test(v.trim());})){var deniedWhole=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);if(deniedWhole&&deniedWhole.id==='rash-explicitly-denied')choices=[deniedWhole];}
  // Location and trigger answers describe the same local reaction; they are not new rash episodes.
  if(it.id==='skin_irrit'&&units.every(function(u){return /насеком|месте\s+(?:укуса|контакта)/i.test(u.t.join(' '));})){
   var reaction=classify(it,units.map(function(u){return u.t.join(' ');}).join(' · '),env);
   if(reaction&&reaction.id==='86-local-bite-reaction')choices=[reaction];
  }
  if(it.id==='joints'&&units.some(function(u){return /ломал[а-яё]*\s+(?:кости|кост[а-яё]*)|перелом[а-яё]*/i.test(u.t.join(' '));})){
   var fractureContext=classify(it,units.map(function(u){return u.t.join(' ');}).join(' · '),env);
   if(fractureContext&&fractureContext.id==='fracture-history-not-joint-disease')choices=[fractureContext];
  }
  if(it.id==='gum_bleed'&&units.some(function(u){return /плох[а-яё]*\s+гигиен/i.test(u.t.join(' '));})){
   var gumContext=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);
   if(gumContext&&gumContext.id==='hygiene-related-gum-bleeding')choices=[gumContext];
  }
  if(it.id==='nosebleed'&&units.some(function(u){return /(?:менее\s*(?:10|десяти)|изредка)/i.test(u.t.join(' '));})&&units.some(function(u){return /кров[ьи]|нос[а-яё]*\s+кровотеч/i.test(u.t.join(' '));})){
   var nosebleedContext=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);
   if(nosebleedContext&&nosebleedContext.id==='54-small-nosebleed')choices=[nosebleedContext];
  }
  if(it.id==='disloc'&&units.some(function(u){return /вывих/.test(norm(u.t.join(' ')));})){
   var dislocationContext=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);
   if(dislocationContext&&dislocationContext.id==='remote-single-childhood-dislocation')choices=[dislocationContext];
  }
  if(it.id==='jaundice'){
   var jaundiceContext=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);
   if(jaundiceContext&&['gilbert-explains-jaundice','gilbert-explains-historical-jaundice','resolved-neonatal-jaundice','localized-axillary-discoloration','jaundice-explicitly-denied'].indexOf(jaundiceContext.id)>=0)choices=[jaundiceContext];
  }
  if(it.id==='speech'){var auraSpeech=classify(it,units.map(function(u){return u.t.join(' · ');}).join(' · '),env);if(auraSpeech&&auraSpeech.id==='speech-as-headache-aura-not-stroke')choices=[auraSpeech];}
  if(it.id==='vision'&&transientConcussionVision(it)){var oldConcussionVision=decision('transient-concussion-visual-blur-history','ophth',null,'Затуманивание зрения описано только во время сотрясения и длилось около 30 минут; сохранить как перенесённый эпизод, не считать текущим снижением зрения');oldConcussionVision.profileExcluded=true;choices=[oldConcussionVision];}
  if(it.id==='skin_irrit'){var wholeSkin=classify(it,it.text,env);if(wholeSkin&&['separate-food-and-pollen-reactions','rare-self-limited-rash'].indexOf(wholeSkin.id)>=0)choices=[wholeSkin];}
  if(['dxn44','syn_dxn44','pustules'].indexOf(it.id)>=0&&units.some(function(u){return /фурункул|карбункул|пиодерм/i.test(u.t.join(' '));})&&units.some(function(u){return /сейчас\s+нет|больше\s+нет|давно\s+не\s+появля/i.test(u.t.join(' '));})){
   var pyodermaContext=classify(it,units.map(function(u){return u.t.join(' ');}).join(' · '),env);
   if(pyodermaContext&&pyodermaContext.id==='historical-inactive-pyoderma')choices=[pyodermaContext];
  }
  if(it.notes&&it.notes.length){var base=(it.texts||[it.text]).filter(function(t){return !/^Уточнение врача:/.test(t);}).join(' · '),latest=classify(it,base+' · Уточнение врача: '+it.notes[it.notes.length-1],env);if(latest)choices=[latest];}
  var multiSiteFunctionalJointP1=false;
  if(it.id==='joints'&&(!it.agreed||it.agreed.id==='knee-pain-orthopedics-p2')&&Core.evidenceState(it).current){var jointText=norm(it.text||''),jointSites=['колен','голеностоп','тазобедрен','плеч','локт','лучезапяст','кист','стоп'],siteCount=jointSites.filter(function(site){return jointText.indexOf(site)>=0;}).length,functionLimit=/(?:не\s+могу\s+(?:нормально\s+)?(?:поднимать|поднять|поднять\s+руку|ходить|согнуть|разогнуть|встать|вставать)|не\s+получается\s+(?:поднять|поднимать|согнуть|разогнуть)|ограничени[а-яё]*\s+движен)/i.test(jointText),recurrentInstability=/(?:вывих|вылетал|вылетает|повторн[а-яё]*\s+нестабил|нестабил[а-яё]*)/i.test(jointText);if(siteCount>=2&&functionLimit&&recurrentInstability){var multisiteFunctionalOrtho=decision('multi-site-joint-pain-with-functional-instability','ortho',1,'Несколько суставных зон сочетаются с повторной нестабильностью/вывихами и текущим конкретным ограничением функции; ортопедическое направление перспективно. Ревматологические признаки остаются независимыми');multisiteFunctionalOrtho.exclusive=false;choices=[multisiteFunctionalOrtho];multiSiteFunctionalJointP1=true;}}
  if(!multiSiteFunctionalJointP1&&it.id==='joints'&&(!it.agreed||it.agreed.id==='knee-pain-orthopedics-p2')&&Core.evidenceState(it).current&&/колен[а-яё]*/i.test(it.text||'')){var jointSites=['колен','голеностоп','тазобедрен','плеч','локт','лучезапяст','кист','стоп'],sameSite=function(a,b){var x=norm(a||''),y=norm(b||'');return jointSites.some(function(site){return x.indexOf(site)>=0&&y.indexOf(site)>=0;});},structuralKneeEvidence=/(?:артроз|остеоартрит|гонартроз|мениск|крестообразн[а-яё]*\s+связк|\bпкс\b)/i.test(it.text||'')||all.some(function(other){if(other===it||other.family||!other.spec||!other.s1||!other.s1.keep||!other.s2||!other.s2.keep||!sameSite(other.text,it.text))return false;var text=norm(other.text||''),noso=other.spec.noso&&KB.NOSO&&KB.NOSO[other.spec.noso];return other.spec.dx&&noso&&noso.onlyDirections&&noso.onlyDirections.indexOf('ortho')>=0||other.id==='op_joint'&&/(?:мениск|крестообразн[а-яё]*\s+связк|пкс|нестабильн[а-яё]*)/i.test(text);}),kneeFunctionLimit=/(?:не\s+могу\s+долго\s+ход|трудно\s+вставать|очень\s+больно\s+вставать|тяжело\s+вставать|хрома[а-яё]*)/i.test(it.text||'')&&/(?:ужасно|чудовищн|очень\s+больно|сильн[а-яё]*\s+боль)/i.test(it.text||''),kneeSupported=kneeFunctionLimit||structuralKneeEvidence,kneePainOrtho=decision(kneeSupported?'knee-pain-orthopedics-p1':'knee-pain-orthopedics-p2','ortho',kneeSupported?1:2,kneeFunctionLimit?'Текущая суставная боль сопровождается выраженной болью и конкретным ограничением вставания или ходьбы; ортопедическое направление перспективно':structuralKneeEvidence?'Текущая боль совпадает по локализации с названным ортопедическим диагнозом или документированным повреждением/операцией сустава; сохраняется ортопедическое направление':'Текущая боль в коленном суставе без описанного функционального ограничения формирует сомнительную ортопедическую оценку и рентгенографию; отдельные ревматологические основания сохраняются');kneePainOrtho.exclusive=false;choices=[kneePainOrtho];}
  // A merged refractive-diagnosis record can contain the operation answer plus an
  // unrelated refractive label (for example, astigmatism from a second form block).
  // Keep the directly supported correction review; an unclassified sibling unit
  // must not discard that scoped result.
  if(it.id==='dxn35'&&choices.some(function(c){return c&&c.id==='51-refractive-correction';}))choices=choices.filter(Boolean);
  // A merged complaint can collect unrelated answer units under one ID. Keep
  // an explicit anorectal routing decision when the other units do not contain
  // a separate urinary/genital pain complaint; an unrelated history answer
  // must not cancel the location-specific interpretation.
  if(it.id==='gyn_pain'&&choices.some(function(c){return c&&c.id==='anorectal-pain-not-urogenital';})){
   var hasSeparateGenitourinaryPain=units.some(function(u,index){if(choices[index])return false;var unitText=norm(u.t.join(' · '));return /(?:боль|болит|бол[ьи]|дискомфорт|тянет|ноет|колет|жж[её]т)[^.;·\n]{0,55}(?:мочеиспуск|уретр|яичк|мошонк|над\s+лобком|в\s+паху|промежност)|(?:мочеиспуск|уретр|яичк|мошонк|над\s+лобком|в\s+паху|промежност)[^.;·\n]{0,55}(?:боль|болит|бол[ьи]|дискомфорт|тянет|ноет|колет|жж[её]т)/i.test(unitText);});
   if(!hasSeparateGenitourinaryPain)choices=choices.filter(function(c){return c&&c.id==='anorectal-pain-not-urogenital';});
  }
  if(!choices.length)return;
  // A merged concept may include adjacent answers from the same form row that
  // do not describe this concept (for example, a bleeding answer next to a
  // bite-alignment checkbox). Such an off-topic null must not erase a scoped
  // interpretation; a null unit that itself matches the concept still blocks it.
  var onlyOffTopicNulls=choices.some(function(c){return !!c;})&&choices.every(function(c,index){
   if(c)return true;
   var unitText=norm((units[index]&&units[index].t||[]).join(' · ')),patterns=it.spec&&it.spec.pat||[];
   var mentions=patterns.some(function(pattern){var re=new RegExp(pattern.source,pattern.flags.replace(/[gy]/g,''));return re.test(unitText);});
   return !mentions;
  });
  if(onlyOffTopicNulls)choices=choices.filter(Boolean);
  if(choices.some(function(c){return !c;})){if(it.id==='hemarthrosis')choices=choices.filter(function(c){return c&&c.id==='spontaneous-hemarthrosis';});else if(it.id==='allergy')choices=choices.filter(function(c){return c&&c.tier===1;});else return;if(!choices.length)return;}
  if((it.notes||[]).some(function(n){return /ошибочн|ошибка/.test(norm(n))||['dysphagia','numb','paresis','bone_limb','speech','n_absence','chest_pain'].indexOf(it.id)>=0&&/не\s+беспоко|жалоб\s+(?:сейчас\s+)?нет|хожу\s+нормаль/.test(norm(n));})){it.agreed=decision('doctor-closed',home(it.spec.home),null,'Уточнение врача: исходная жалоба снята');return;}
  var best=choices.slice().sort(function(a,b){return (a.tier===null?9:a.tier)-(b.tier===null?9:b.tier);})[0];if(best.exclusive!==false)best.exclusive=best.tier===null||!!best.laboratoryOnly||!!it.spec.marker||(best.direction!==home(it.spec.home)&&best.id!=='54-small-nosebleed')||!!best.familyReview;
  if(best.tier===2&&!best.exclusive){it.spec=Object.assign({},it.spec,{capTier:2,capSolo:it.spec.capSolo||['67-frequent-infections','54-small-nosebleed'].indexOf(best.id)>=0,capWhy:best.why,sig:'unexpl'});}
  if(best.id==='54-small-nosebleed'||best.id==='separate-food-and-pollen-reactions')best.routeOnly=true;
  it.agreed=best;it.agreedMentions=choices;
  if(it.id==='phobia'&&best.id==='violence-thought-checkbox-negated-locally'){
   // The note explicitly negates only the violence item. Keep the raw source
   // in units for audit, but do not display the unchecked checkbox claim as a
   // positive symptom; the patient's other fear/obsession answers stay intact.
   it.originalTexts=(it.texts||[]).slice();
   it.texts=it.texts.map(function(v){return v.replace(/Если\s+у\s+меня\s+есть\s+мысли\s+о\s+насилии,?\s+значит\s+я\s+могу\s+его\s+совершить\.?/i,'').replace(/\s+·\s+·/g,' · ').trim();});
   it.text=it.texts.join(' · ');
  }
 });
 var priorEyeQuestionRoute=KB.directionItemAllowed;
 KB.directionItemAllowed=function(it,direction){
  if(it&&it.id==='eyelid'&&direction==='ophth'&&/слезотеч|слезит|слезят|сл[её]зы/i.test(it.text||'')&&!/птоз|опущени[ея]\s+(?:верхн[а-яё]*\s+)?век|(?:век[оаи]|веки)[^.;·\n]{0,40}(?:опущ|ниже|навис|падает|не\s+поднима)/i.test(it.text||'')){
   var prompts=[].concat.apply([], (it.units||[]).map(function(u){return (u.spans||[]).map(function(span){var source=span&&span.source;while(Array.isArray(source)&&source.length)source=source[0];return source&&source.questionPrompt||'';});})).join(' ');
   if(/аллергич/i.test(prompts))return false;
  }
  return !priorEyeQuestionRoute||priorEyeQuestionRoute(it,direction);
 };
 var priorPleuriticChestRoute=KB.directionItemAllowed;
 KB.directionItemAllowed=function(it,direction){if(direction==='cardio'&&nonCardiacPleuriticPositionalPain(it))return false;return !priorPleuriticChestRoute||priorPleuriticChestRoute(it,direction);};
 var priorArthrosisRoute=KB.directionItemAllowed;
 KB.directionItemAllowed=function(it,direction){if(it&&it.id==='joints'&&direction==='rheum'&&all.some(function(other){if(other===it||other.family||!other.spec||!other.spec.dx||!other.spec.noso||!other.s1||!other.s1.keep||!other.s2||!other.s2.keep)return false;var noso=KB.NOSO&&KB.NOSO[other.spec.noso];return noso&&noso.onlyDirections&&noso.onlyDirections.indexOf('ortho')>=0&&['колен','голеностоп','тазобедрен','плеч','локт','лучезапяст','кист','стоп'].some(function(site){return norm(it.text||'').indexOf(site)>=0&&norm(other.text||'').indexOf(site)>=0;});}))return false;return !priorArthrosisRoute||priorArthrosisRoute(it,direction);};
 var priorDirectionAllowed=KB.directionItemAllowed;
 KB.directionItemAllowed=function(it,direction){var scopedText=norm(it&&it.text||'');if(it&&direction==='cardio'&&it.id==='palp'&&/(?:во\s+время|при|на\s+фоне)\s+(?:сильного\s+)?(?:тревог[а-яё]*|волнени[а-яё]*)[^.;·\n]{0,100}сердцебиен[а-яё]*[^.;·\n]{0,70}(?:увелич|учащ|сильн|быстр)|(?:сердцебиен[а-яё]*|сердце[^.;·\n]{0,30}(?:бь[её]т|колот))[^.;·\n]{0,100}(?:тревог[а-яё]*|волнени[а-яё]*)/i.test(scopedText)&&!all.some(function(other){return other!==it&&!other.family&&['palp','palp_attack','palp_irreg','arr_hx'].indexOf(other.id)>=0&&Core.evidenceState(other).current&&!/(?:во\s+время|при|на\s+фоне)\s+(?:сильного\s+)?(?:тревог[а-яё]*|волнени[а-яё]*)/i.test(norm(other.text||''));}))return false;if(it&&direction==='cardio'&&it.id==='chest_pain'&&/(?:усилива[а-яё]*\s+при\s+(?:наклон[а-яё]*|поворот[а-яё]*|движени[а-яё]*\s+туловищ)|(?:наклон[а-яё]*|поворот[а-яё]*)[^.;·\n]{0,45}усилива[а-яё]*)/i.test(scopedText)&&/(?:ослабева[а-яё]*|проход[а-яё]*)[^.;·\n]{0,50}(?:сидя|вертикальн[а-яё]*\s+положени|лежа\s+на\s+больн[а-яё]*\s+бок)/i.test(scopedText)&&!/(?:усилива[а-яё]*\s+при\s+(?:ходьб[а-яё]*|физическ[а-яё]*\s+нагрузк[а-яё]*|бег[а-яё]*)|при\s+(?:ходьб[а-яё]*|бег[а-яё]*)[^.;·\n]{0,35}бол[а-яё]*)/i.test(scopedText))return false;if(it&&direction==='rheum'&&['joints','joint_stiff'].indexOf(it.id)>=0){var ownJointText=norm(it.text||'');var mechanicalKnee=/(?:колен[а-яё]*|надколенн[а-яё]*|супрапателлярн[а-яё]*)/.test(ownJointText)&&/(?:нестабил|вылетал|вывих|травм|операци|мениск|передн[а-яё]*\s+крестообразн|пкс|хондромн[а-яё]*\s+тел|дисплази[а-яё]*\s+блок)/.test(ownJointText);if(mechanicalKnee)return false;}if(it&&it.id==='cough'&&it.block==='gastro'&&direction==='pulmo'&&!all.some(function(other){if(other===it||other.family||['dyspnea','dysp_insp','dysp_exp','cough','sputum','hemoptysis','wheeze','chest_tight'].indexOf(other.id)<0)return false;var evidence=Core.evidenceState(other);return evidence.s1.keep&&evidence.s2.keep&&evidence.current;})&&/(?:после\s+отрыжк[а-яё]*[^.;\n]{0,80}(?:каш(?:е|ё)?л|подкашлив[а-яё]*)|(?:каш(?:е|ё)?л|подкашлив[а-яё]*)[^.;\n]{0,80}после\s+отрыжк[а-яё]*)/i.test(it.text||'')&&!/(?:кровохаркан|одышк|удуш|свист|хрип|каш(?:е|ё)?л[^.;\n]{0,45}(?:месяц|недел|полгода|ежедневн|постоянн))/i.test(it.text||''))return false;if(it&&direction==='surg'&&['hemorrhoids','dxn53'].indexOf(it.id)>=0&&it.agreed&&it.agreed.id==='single-resolved-suspected-hemorrhoid')return false;if(it&&it.id==='photophobia'&&direction==='ophth'&&all.some(function(other){return !other.family&&other.id==='headache'&&norm(other.text||'')===norm(it.text||'');}))return false;if(it&&it.id==='syncope'&&direction==='neuro'&&detailedNonconvulsiveSyncope(it.text||'')&&all.some(function(other){return !other.family&&other.id==='n_seiz';}))return false;if(it&&it.id==='dizzy'&&direction==='neuro'&&norm(it.text||'').trim()==='головокружение'&&all.some(function(other){return !other.family&&other.id==='syncope'&&/(?:перед\s+потерей\s+сознани[ея]|перед\s+обморок[а-яё]*)[^.;·]{0,60}головокруж/i.test(norm(other.text||''));}))return false;if(it&&it.id==='vision'&&direction==='ophth'&&transientConcussionVision(it))return false;if(it&&it.id==='hemoptysis'&&direction==='infect'&&/(?:во\s+время|на\s+фоне|при)\s+(?:орви|простуд[а-яё]*|респираторн[а-яё]*\s+инфекц)/i.test(norm(it.text||'')))return false;if(it&&it.id==='cough'&&direction==='infect'&&tbPolicy&&tbPolicy.uriBoundHemoptysis&&!tbPolicy.strong&&!tbPolicy.longCough)return false;if(it&&it.agreed&&it.agreed.id==='rare-self-limited-rash'&&(direction==='rheum'||direction==='hemat'))return false;if(it&&it.id==='steator'&&direction==='gastro'){var independentGI=all.some(function(other){return other!==it&&!other.family&&other.spec&&other.spec.home==='gastro'&&other.id!=='steator'&&other.s1&&other.s1.keep&&other.s2&&other.s2.keep&&Core.evidenceState(other).current;});if(!independentGI)return false;}if(it&&it.id==='gi_blood'&&direction==='hemat'&&/ч[её]рн[а-яё]*\s+стул/i.test(it.text||'')&&!/(?:кров|кровя|ал[а-яё]*\s+(?:примес|выдел)|прожилк|бордов)/i.test(it.text||''))return false;if(it&&it.id==='eyelid'&&direction==='neuro'&&/слезотеч|слезит|слезят|сл[её]зы/i.test(it.text||'')&&!/птоз|опущени[ея]\s+(?:верхн[а-яё]*\s+)?век|(?:век[оаи]|веки)[^.;·\n]{0,40}(?:опущ|ниже|навис|падает|не\s+поднима)/i.test(it.text||''))return false;return !priorDirectionAllowed||priorDirectionAllowed(it,direction);};
 var priorHeadacheCardioRouting=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){if(it&&it.id==='headache'&&direction==='cardio')return false;return !priorHeadacheCardioRouting||priorHeadacheCardioRouting(it,direction);};
 var priorDentalGumRouting=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){
  if(it&&it.id==='gum_bleed'&&it.block==='maxfac'&&direction==='hemat'&&!/(?:част|часто|регуляр|постоян|обиль|спонтан|длитель|дольше|не\s+останавли|после\s+удален|после\s+операц|самопроизвольн|кровоточ[а-яё]*\s+долго)/i.test(norm(it.text||'')))return false;
  return !priorDentalGumRouting||priorDentalGumRouting(it,direction);
 };
 var priorWeightLossDirectionAllowed=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){
  if(it&&direction==='endo'&&it.agreed&&it.agreed.id==='unquantified-weight-loss-endo'&&it.id==='weightloss')return false;
  if(it&&it.id==='tremor'&&direction==='endo'){
   var tremorText=norm([].concat.apply([], (it.units||[]).map(function(u){return u.t||[];})).join(' · '));
   if(/(?:начал[а-яё]*\s+(?:в\s+детств|с\s+детств|давно)|с\s+детств)/i.test(tremorText)&&/(?:связан[а-яё]*\s+с\s+(?:эмоциональн|волнени)|при\s+волнени|на\s+фоне\s+волнени)/i.test(tremorText))return false;
  }
  return !priorWeightLossDirectionAllowed||priorWeightLossDirectionAllowed(it,direction);
 };
 var priorEdemaDirectionAllowed=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){return !priorEdemaDirectionAllowed||priorEdemaDirectionAllowed(it,direction);};
 var priorRefluxAtypicalAllowed=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){
  if(it&&it.id==='cough'&&direction==='gastro'&&!/(?:после\s+(?:ед[ыи]|при[её]ма\s+пищи|отрыжк[а-яё]*|изжог[а-яё]*)|при\s+(?:изжог[её]|рефлюкс[еа]?|заброс[еа]?)|л[её]жа[^.;·\n]{0,40}(?:изжог|каш)|(?:изжог|рефлюкс)[^.;·\n]{0,40}каш)/i.test(norm(it.text||'')))return false;
  return !priorRefluxAtypicalAllowed||priorRefluxAtypicalAllowed(it,direction);
 };
 var priorOrdinaryThinkingRoute=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){
  var text=norm((it&&it.text||'')+' '+sourceAnswerContext(it||{}));
  if(it&&it.id==='n_absence'&&direction==='neuro'&&/(?:родственник[а-яё]*|родител[а-яё]*|окружающ[а-яё]*|другие\s+замечали|мне\s+говорят)/i.test(text)&&/(?:замира|завис|выпада[а-яё]*\s+из\s+разговор)/i.test(text)&&/(?:смотр[а-яё]*\s+в\s+точк[ау][^.;]{0,45}дум|задум[а-яё]*|обдум[а-яё]*)/i.test(text))return false;
  if(direction==='pulmo'&&chestPainNeedsPulmoClarification(it,all,Core.readContext))return false;
  return !priorOrdinaryThinkingRoute||priorOrdinaryThinkingRoute(it,direction);
 };
 var priorHeatContextRoute=KB.directionItemAllowed;KB.directionItemAllowed=function(it,direction){
  var text=norm((it&&it.text||'')+' '+sourceAnswerContext(it||{}));
  // “Worse in heat” inherits the symptom it qualifies. It is not endocrine heat
  // intolerance when the respondent explicitly says that only skin itch/rash worsens.
  if(it&&it.id==='heat_intol'&&direction==='endo'&&/(?:зуд|кожн[а-яё]*|высып|сып[ьи])/i.test(text)&&!/(?:слабост|головокруж|обморок|сердцеби|потлив|жажд|непереносимост[ьи]\s+жар)/i.test(text)){it._tierRecalcDirections=(it._tierRecalcDirections||[]).concat(direction);return false;}
  return !priorHeatContextRoute||priorHeatContextRoute(it,direction);
 };
 var plateletItems=all.filter(function(it){return it.id==='lab_plt'||it.id==='lab_plt_up';});
 var plateletText=norm(plateletItems.map(function(it){return (it.texts||[it.text]).join(' · ');}).join(' · '));
 var plateletLow=/(?:сниж[а-яё]*|понижен[а-яё]*|низк[а-яё]*)[^.;\n]{0,60}тромбоцит|тромбоцит[^.;\n]{0,60}(?:сниж[а-яё]*|понижен[а-яё]*|низк[а-яё]*)/.test(plateletText);
 var plateletHigh=/(?:повыш[а-яё]*|увеличен[а-яё]*|высок[а-яё]*)[^.;\n]{0,60}тромбоцит|тромбоцит[^.;\n]{0,60}(?:повыш[а-яё]*|увеличен[а-яё]*|высок[а-яё]*)/.test(plateletText);
 var plateletTimeline=/(?:сначала|потом|затем|раньше|ранее|после|до\s+этого|в\s+20\d{2}|в\s+прошлом|сейчас|ныне|последн[а-яё]*\s+анализ)/.test(plateletText);
 if(plateletLow&&plateletHigh&&!plateletTimeline){
  var plateletQuestionItem=plateletItems.filter(function(it){return it.id==='lab_plt';})[0]||plateletItems[0];
  plateletItems.forEach(function(it){
  it.agreed=decision('conflicting-platelet-directions','hemat',null,'В ответе без временной привязки указаны и сниженные, и повышенные тромбоциты',it===plateletQuestionItem?'Уточнить даты и значения анализов: в ответе указаны и сниженные, и повышенные тромбоциты':null);
  it.agreedMentions=[it.agreed];
  });
 }
 all.forEach(function(it){if(sleepTriggeredSyncope(it)&&!it.family&&!singleRemoteHeatSleepSyncope(it)){
  it.agreed=decision('sleep-triggered-consciousness','neuro',2,'Потеря сознания после плохого сна / недосыпания: самостоятельное основание неврологического обследования');it.agreed.exclusive=false;
 }});
 var exertionalInspiratoryDyspnea=all.filter(function(it){return !it.family&&it.id==='dysp_insp'&&it.block==='cardio'&&/вдох/i.test(it.text||'');}),exertionalDyspnea=all.some(function(it){return !it.family&&it.id==='dyspnea'&&it.block==='cardio'&&/нагрузк|ходьб|бег|лестниц/i.test(it.text||'')&&!it.agreed;}),chestPainInCase=all.some(function(it){return !it.family&&it.id==='chest_pain'&&it.s1&&it.s1.keep;});
 if(exertionalInspiratoryDyspnea.length&&exertionalDyspnea&&!chestPainInCase)exertionalInspiratoryDyspnea.forEach(function(it){it.agreed=decision('exertional-inspiratory-dyspnea-pulmonary','pulmo',2,'Нагрузочная одышка с затруднением вдоха без затруднения выдоха: сомнительная пульмонология с исследованием функции дыхания');it.agreed.exclusive=false;});
 painLimitedInspiration(KB,all,Core);
 // Only the specifically discussed smoking/prolonged productive-cough context changes routing.
 var pulmonaryRoute=/курю|курени/.test(norm(text))&&/кашель[^.\n]{0,55}(?:полгода|месяц)|кашель\s+по\s+полгода/.test(norm(text))&&/хрип|свист/.test(norm(text));
 var establishedInfection=all.some(function(i){return !i.family&&i.spec.home==='infect'&&(i.spec.dx||i.spec.noso||/^ag_viral/.test(i.id));});
 if(pulmonaryRoute&&!establishedInfection)KB.agreedGlobal.push('49-pulmonary-routing');
 var tbPolicy=tuberculosisPolicy(KB,all,Core);
 var herniaTexts=norm(text);
 var hiatalHernia=/(?:грыж[а-яё]*[^.;\n]{0,35}(?:пищевод|диафрагм)|(?:пищеводн|хиатальн|диафрагмальн)[а-яё]*\s+грыж)/.test(herniaTexts);
 var abdominalHernia=/(?:пупочн|пахов|брюшн[а-яё]*\s+стенк|бел[а-яё]*\s+лини|вентральн)[^.;\n]{0,25}грыж|грыж[а-яё]*[^.;\n]{0,35}(?:пупк|пах|брюшн[а-яё]*\s+стенк|бел[а-яё]*\s+лини)/.test(herniaTexts);
 KB.agreedNoso=function(name,direction){if(name==='туберкулёз внелёгочной локализации (кости, суставы, мочеполовые органы)'&&!tbPolicy.local)return false;if(name==='изменения клеточного состава крови (причина требует уточнения)'&&!ids.lab_plt_up)return false;if(name==='грыжа передней брюшной стенки (пупочная, белой линии живота, паховая)'&&direction==='surg'&&hiatalHernia&&!abdominalHernia)return false;return !(pulmonaryRoute&&!establishedInfection&&direction==='infect'&&!/диагноз[^.;\n]{0,45}(?:туберкул|вич|гепатит)|у\s+меня\s+(?:вич|гепатит|туберкул)/i.test(text));};
 KB.agreedDirections=function(dirs,blocks,clist){directions(KB,dirs,blocks,clist,Core);if(tbPolicy&&!tbPolicy.strong){var infectionEvidence=['fever_now','night_sweat','weightloss','fever_hx','dx_tb','tb_contact','syn_dx_tb','parasites','dxn110'];dirs=dirs.filter(function(d){if(d.id!=='infect'||!d.routingOnly)return true;if(tbPolicy.nonSpecificRespiratoryOnly&&!tbPolicy.local)return false;if(tbPolicy.uriBoundHemoptysis)return (d.members||[]).some(function(m){return infectionEvidence.indexOf(m.it.id)>=0&&m.it.id!=='hemoptysis';});return true;});}return dirs;};
 KB.agreedQuestions=function(blocks){var qs=[],seen={},uncertain={},items=[].concat.apply([],blocks.map(function(b){return b.items;}));blocks.forEach(function(b){b.items.forEach(function(it){if(it.questionnaireUncertainUnits&&it.questionnaireUncertainUnits.length){var source=(it.units||[]).filter(function(u){return u.questionnaireAnswer==='uncertain';}).map(function(u){return u.sourceSection;}).filter(Boolean)[0]||b.id,key=source+'|'+b.id;(uncertain[key]||(uncertain[key]={block:b,id:it.id,labels:[]})).labels.push(it.spec.label);}if(!it.agreed||!it.agreed.question)return;var text=it.agreed.question+'. Уточнить у клиента и оценить значимость.',key=(it.agreed.direction||home(it.spec.home))+'|'+norm(text);if(seen[key])return;seen[key]=true;qs.push({type:'Уточнение',key:'agreed|'+b.id+'|'+it.id,ref:{block:b.id,item:it.id},text:text});});});items.filter(function(it){return chestPainNeedsPulmoClarification(it,items,Core.readContext);}).forEach(function(it){qs.push({type:'Уточнение',key:'pulmonary-chest-pain-context',ref:{block:it.block,item:it.id},text:'Боль усиливается при дыхании/кашле или движениях без отдельной текущей дыхательной жалобы. Уточнить, есть ли самостоятельная одышка, кашель, хрипы или стеснение в груди; до уточнения не формировать пульмонологическое направление по одной боли.'});});Object.keys(uncertain).forEach(function(key){var x=uncertain[key],labels=Array.from(new Set(x.labels));qs.push({type:'Уточнение',key:'questionnaire-uncertain|'+key,ref:{block:x.block.id,item:x.id},text:'В ответах «Не знаю / не помню» отмечены пункты: '+labels.join(', ')+'. Уточнить у клиента, что именно подразумевалось в этих пунктах; до уточнения не считать соответствующие признаки подтверждёнными.'});});return qs;};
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
  addedMembers.filter(function(member){return member.direction===d.id;}).forEach(function(mm){var it=mm.it,studies=scoped[it.id];if(d.id==='ortho'&&it.id==='joints'&&/колен[а-яё]*/i.test(it.text||''))studies=['рентгенография коленных суставов'];if(!studies||it.family)return;
   var state=Core.evidenceState(it);if(!state.current||!state.s1.keep||!state.s2.keep)return;
   var assigned=(d.tests||[]).concat([].concat.apply([],(d.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));
   var missing=studies.filter(function(study){return Core.nosoTests(assigned.concat([study])).length>Core.nosoTests(assigned).length;});
   if(missing.length){d.tests=Core.nosoTests((d.tests||[]).concat(missing));d.testLines=true;addStudyReason(d,[it],missing,1,it.spec.label);}
  });
 });
 // Trigger-associated syncope still needs a cardiac screen when the owner set that
  // boundary: recurrent episodes after poor sleep, or loss of consciousness at a
  // blood draw. The questionnaire section does not change the specialty route.
 blocks.forEach(function(b){b.items.forEach(function(it){
  var syncopeText=norm(it.text||''),recurrentSyncope=it.id==='syncope'&&/(?:\b[2-9]\b|\d+\s*(?:раза|раз)|нескольк|повторн|пару\s+раз|дважды)/i.test(syncopeText),sleepTriggered=sleepTriggeredSyncope(it)&&recurrentSyncope;
  // The owner set a doubtful cardiac assessment even for one remote episode.
  // Frequency and trigger refine context; they do not erase the baseline screen.
  if(it.id!=='syncope'||it.family||it.agreed&&it.agreed.profileExcluded||!it.s1||!it.s1.keep||!it.s2||!it.s2.keep)return;
  var d=dirs.filter(function(x){return x.id==='cardio';})[0];
  var cardiacWhy=sleepTriggered?'Повторные обмороки после недосыпания требуют сомнительной кардиологической оценки':recurrentSyncope?'Повторные эпизоды потери сознания требуют сомнительной кардиологической оценки':'Сообщение о потере сознания требует сомнительной кардиологической оценки';
  if(!d){d={id:'cardio',title:KB.DIRECTIONS.cardio,tier:2,score:0,tierWhy:cardiacWhy,complexes:[],members:[],role:new Map(),rbProfile:[],tests:[],tests2:[],named:[]};dirs.push(d);}
  if(d.tier>2){d.tier=2;d.tierWhy=cardiacWhy;}
  d.members=d.members||[];if(!d.members.some(function(m){return m.it===it;}))d.members.push({it:it,block:b.title,atyp:false,support:false,family:false,locus:false});
  d.agreedBasis=(d.agreedBasis||[]).concat({ruleId:sleepTriggered?'recurrent-sleep-triggered-syncope-cardiac-screen':recurrentSyncope?'recurrent-syncope-cardiac-screen':'reported-syncope-cardiac-screen',text:it.text,why:cardiacWhy,tier:2,subject:'patient'});
  var syncopeStudies=['ЭКГ в 12 отведениях','суточное мониторирование ЭКГ (Холтер)','ЭхоКГ'];
  var missingSyncopeScreen=syncopeStudies.filter(function(test){return Core.nosoTests((d.tests||[]).concat([test])).length>(d.tests||[]).length;});
  if(missingSyncopeScreen.length){d.tests=Core.nosoTests((d.tests||[]).concat(missingSyncopeScreen));d.testLines=true;addStudyReason(d,[it],missingSyncopeScreen,1,cardiacWhy);}
 });});
 // Syncope during exercise is a high-risk circumstance in the cardiovascular
 // assessment pathway. Preserve the unknown cause, but do not leave the route
 // at a doubtful level or hide exercise testing in a later line.
 var exertionalItems=[];
 dirs.forEach(function(d){if(d.id!=='cardio')return;
  exertionalItems=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return exertionalSyncope(it)&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
  if(exertionalItems.length){
   d.tier=1;
   d.tierWhy='Потеря сознания во время физической нагрузки требует перспективной кардиологической оценки; причина не установлена';
   d.agreedBasis=(d.agreedBasis||[]).concat({ruleId:'exertional-syncope-cardiovascular-assessment',why:d.tierWhy,tier:1,subject:'patient'});
   var syncopeStudies=['ЭКГ в 12 отведениях','суточное мониторирование ЭКГ (Холтер)','ЭхоКГ','нагрузочная проба (тредмил-тест / велоэргометрия)'];
   var missingSyncopeStudies=syncopeStudies.filter(function(test){return Core.nosoTests((d.tests||[]).concat([test])).length>(d.tests||[]).length;});
   if(missingSyncopeStudies.length){d.tests=Core.nosoTests((d.tests||[]).concat(missingSyncopeStudies));d.testLines=true;addStudyReason(d,exertionalItems,missingSyncopeStudies,1,'Обморок во время физической нагрузки');}
  }
 });
 // Chest pain that is triggered by exertion and eases when exertion stops
 // must contribute to the cardiovascular route even when the descriptor is
 // not “pressing”. Keep the rule scoped to the same episode and retain a
 // first-line cardiac assessment plan.
 dirs.forEach(function(d){if(d.id!=='cardio')return;
  var mixedPain=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return mixedExertionalChestPain(it)&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
  if(mixedPain.length&&!((d.named||[]).some(function(n){return n.tier===1;}))){var key='mixed-exertional-pleuritic-chest-pain',question='Уточнить, усиливается ли именно этот приступ боли в груди при физической нагрузке или ходьбе, либо нагрузочная отметка относится к другому эпизоду. До прояснения не считать нагрузочный критерий подтверждённым.';if(!d.agreedBasis||!d.agreedBasis.some(function(b){return b.ruleId===key;})){d.agreedBasis=(d.agreedBasis||[]).concat({ruleId:key,why:'Признаки боли при нагрузке сочетаются с дыхательными или позиционными характеристиками; не повышать направление автоматически до выяснения, относятся ли они к одному эпизоду',tier:2,subject:'patient'});}if(d.tier===1){d.tier=2;d.tierWhy='Боль имеет смешанные нагрузочные и дыхательные/позиционные характеристики; до уточнения — сомнительный кардиологический вклад';(d.profile||[]).forEach(function(p){if(p.tier===1){p.tier=2;p.why=d.tierWhy;}});(d.rbProfile||[]).forEach(function(p){if(p.dirTier===1){p.dirTier=2;p.dirWhy=d.tierWhy;}});(d.complexes||[]).forEach(function(c){if(c.tier===1){c.tier=2;c.tierWhy=d.tierWhy;}});}if(!(d.tests||[]).some(function(s){return /ЭКГ\s+в\s+12\s+отведени/i.test(s);}))d.tests=Core.nosoTests((d.tests||[]).concat('ЭКГ в 12 отведениях'));d.testLines=true;addStudyReason(d,mixedPain,['ЭКГ в 12 отведениях'],1,'Первая линия при смешанной характеристике боли в груди');mixedPain.forEach(function(it){if(!it.agreed)it.agreed=decision(key,'cardio',null,'Смешанная нагрузочная и дыхательная/позиционная характеристика боли требует уточнить, относятся ли признаки к одному приступу',question);else if(!it.agreed.question)it.agreed.question=question;if(it.agreed)it.agreed.exclusive=false;});}
  var exertionalPain=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return exertionalChestPain(it)&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
  if(exertionalPain.length){
   d.tier=1;
   d.tierWhy='Боль в груди усиливается при физической нагрузке и ослабевает после её прекращения; требуется перспективная кардиологическая оценка';
   d.agreedBasis=(d.agreedBasis||[]).concat({ruleId:'exertional-chest-pain-cardiovascular-assessment',why:d.tierWhy,tier:1,subject:'patient'});
   var studies=['ЭКГ в 12 отведениях','ЭхоКГ','нагрузочный тест (ВЭМ / тредмил)'];
   var missing=studies.filter(function(test){return Core.nosoTests((d.tests||[]).concat([test])).length>(d.tests||[]).length;});
   if(missing.length){d.tests=Core.nosoTests((d.tests||[]).concat(missing));d.testLines=true;addStudyReason(d,exertionalPain,missing,1,'Боль в груди, связанная с физической нагрузкой');}
  }
 });
 var gut=dirs.filter(function(d){return d.id==='gastro';})[0];
 var activeBowelConcern=(blocks||[]).some(function(b){return b.items.some(function(it){return !it.family&&!(it.agreed&&it.agreed.profileExcluded)&&['diarrhea','stool_loose','tenesmus','stool_black','gi_blood','stool_mucus'].indexOf(it.id)>=0&&Core.evidenceState(it).current&&Core.evidenceState(it).s1.keep&&Core.evidenceState(it).s2.keep;});});
 var alarmBowelConcern=(blocks||[]).some(function(b){return b.items.some(function(it){return !it.family&&['gi_blood','stool_black','stool_mucus','weight_loss','vomit'].indexOf(it.id)>=0&&Core.evidenceState(it).current&&Core.evidenceState(it).s1.keep&&Core.evidenceState(it).s2.keep;});});
 if(gut&&!activeBowelConcern&&!alarmBowelConcern){var stoolTests=/фекальн[а-яё]*\s+кальпротектин|кал\s+на\s+скрытую\s+кровь/i;gut.tests=(gut.tests||[]).filter(function(t){return !stoolTests.test(t);});gut.tests2=(gut.tests2||[]).filter(function(t){return !stoolTests.test(t);});(gut.named||[]).forEach(function(n){n.tests1=(n.tests1||[]).filter(function(t){return !stoolTests.test(t);});n.tests2=(n.tests2||[]).filter(function(t){return !stoolTests.test(t);});});(gut.studyRules||[]).forEach(function(r){r.studies=(r.studies||[]).filter(function(t){return !stoolTests.test(t);});});}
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
 if(psych&&psych.tier===1&&!elevated.length&&scores.length>=3&&!(psych.named||[]).length&&(psych.complexes||[]).some(function(c){return c.def&&c.def.id==='P_neuro'&&c.tier===1;})&&!(psych.members||[]).some(function(m){return ['suicidal','psychosis','mania','self_harm'].indexOf(m.it.id)>=0;})){var weakScaleComplex=psych.complexes.filter(function(c){return c.def&&c.def.id==='P_neuro';})[0];weakScaleComplex.tier=2;psych.tier=2;psych.tierWhy='Соматические/ситуативные тревожные жалобы при шкалах в пределах нормы: сомнительная оценка, требуется осмотр и оценка имеющихся баллов';}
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
function applyCryptorchidismHistory(result,Core){
 var items=[].concat.apply([],result.blocks.map(function(block){return block.items;})).filter(function(item){
  if(item.family||item.id!=='dxn77'||!item.s1||!item.s1.keep||!item.s2||!item.s2.keep)return false;
  var text=norm((item.texts||[item.text||'']).join(' '));
  return /(?:крипторх|задержк[а-яё]*\s+яич|не\s+опущен[а-яё]*\s+(?:(?:одного|обоих|двух)\s+)?яич)/i.test(text)&&/(?:операц|оперир|орхипекс)/i.test(text);
 });
 var direction=result.directions.filter(function(d){return d.id==='urol';})[0];
 if(!items.length||!direction)return;
 var reason='Крипторхизм был оперирован в детстве; по принятому правилу урология перспективна, нужны осмотр уролога и УЗИ мошонки';
 var tests=['осмотр уролога','УЗИ мошонки'];
 direction.tier=1;direction.tierWhy=reason;
 (direction.named||[]).forEach(function(n){n.tier=1;n.why=reason;n.tests1=Core.nosoTests((n.tests1||[]).concat(tests));});
 (direction.profile||[]).forEach(function(p){if(/мужских половых органов/i.test(p.name||'')){p.tier=1;p.why=reason;}});
 (direction.rbProfile||[]).forEach(function(p){if(/мужских половых органов/i.test(p.name||'')){p.dirTier=1;p.dirWhy=reason;}});
 direction.tests=Core.nosoTests((direction.tests||[]).concat(tests));direction.testLines=true;
 addStudyReason(direction,items,tests,1,reason);
}
function hcvMarkerPlan(result,Core){
 var items=[].concat.apply([],result.blocks.map(function(block){return block.items;})).filter(function(item){
  return !item.family&&item.agreed&&item.agreed.id==='25-hcv-priority'&&item.agreed.laboratoryOnly&&item.s1&&item.s1.keep&&item.s2&&item.s2.keep;
 }),direction=result.directions.filter(function(d){return d.id==='infect';})[0];
 if(!items.length||!direction)return;
 var tests=['РНК HCV (ПЦР)','АЛТ, АСТ, билирубин, ЩФ, ГГТ'];
 direction.tests=Core.nosoTests((direction.tests||[]).concat(tests));direction.testLines=true;
 addStudyReason(direction,items,tests,1,'Уточнить активность HCV при сообщении о положительных антителах');
}
function ensureRefractionFirstLine(result,Core){
 (result.directions||[]).forEach(function(direction){
  if(direction.tier>2)return;
  var studies=[],basis=[];
  (result.complexes||[]).forEach(function(complex){
   // Keep this fallback scoped to the explicit reported gap. The general
   // scheduler has other evidence gates; bypassing them for every complex
   // caused unrelated second-line investigations to leak into active profiles.
   if(!complex.def||complex.def.id!=='O_refr'||complex.def.dir!==direction.id||complex.tier>2)return;
   var current=(complex.members||[]).filter(function(member){var item=member.it;return !member.family&&item&&!item.family&&item.s1&&item.s1.keep&&item.s2&&item.s2.keep&&Core.evidenceState(item).current;}).map(function(member){return member.it;});
   if(!current.length)return;
   var def=complex.def,tests=(def.tests||[]).concat(def.testsAlways||[]).filter(function(test){
    var needs=(def.testIf||{})[test],hypothesis=(def.testFor||{})[test];
    return (!needs||needs.some(function(id){return current.some(function(item){return item.id===id;});}))&&(!hypothesis||(complex.hyp||[]).indexOf(hypothesis)>=0);
   });
   if(!tests.length)return;
   complex.tests=Core.nosoTests((complex.tests||[]).concat(tests));
   studies=studies.concat(tests);basis=basis.concat(current);
  });
  studies=Core.nosoTests(studies);
  var missing=studies.filter(function(test){return (direction.tests||[]).indexOf(test)<0;});
  if(!missing.length)return;
  direction.tests=Core.nosoTests((direction.tests||[]).concat(missing));direction.testLines=true;
  addStudyReason(direction,basis,missing,1,'Базовая оценка активного профиля нарушения рефракции');
 });
}
function hasSpecificNonDrugAllergen(text){
 var t=norm(text||'');
 if(/(?:раннем\s+возрасте|в\s+детств[еа])[^.;·\n]{0,70}(?:прошл[а-яё]*|перерос|сейчас\s+нет)|(?:прошл[а-яё]*|перерос)[^.;·\n]{0,70}(?:сейчас\s+нет|в\s+детств[еа])/.test(t))return false;
 return /(?:аллерги[а-яё]*|реакци[а-яё]*|склон[а-яё]*\s+к\s+аллерги[а-яё]*)[^.;·\n]{0,90}(?:^|\s)на\s+(?:пыл[ьи]|шерст|кош|собак|цветен|пыльц|цитрус|орех|молочн|яйц|рыб|морепродукт|пищев|ингаляц|бытов|лекарственн|антибиотик)|(?:пыльца|шерсть\s+(?:кош|собак)|кошач[а-яё]*\s+(?:шерст|слюн)|пыль\s+и\s+(?:цветен|шерст)|цитрус[а-яё]*|высып[а-яё]*[^.;·\n]{0,80}провоцир[а-яё]*[^.;·\n]{0,50}(?:контакт[а-яё]*\s+с\s+(?:животн|растен|книг|пыл|пух|материал)|при[её]м[а-яё]*\s+пищ))/.test(t);
}
function sameQuestionnaireSection(a,b){
 var aa=(a&&a.units||[]).map(function(u){return u.sourceSection;}).filter(Boolean),bb=(b&&b.units||[]).map(function(u){return u.sourceSection;}).filter(Boolean);
 return aa.some(function(section){return bb.indexOf(section)>=0;});
}
function linkedAllergyEvidence(item,all,readContext){
 function activeNow(candidate){var facts=readContext?readContext(candidate):candidate&&candidate.contextFacts;return !facts||facts.current!==false&&!facts.resolved;}
 // The prompt may ask how an allergy manifests. Excluding the response because
 // that prompt mentions allergy discards the actual, separately parsed symptoms.
 function currentManifestation(candidate){return activeNow(candidate);}
 var peers=(all||[]).filter(function(other){return other!==item&&!other.family&&sameQuestionnaireSection(item,other);});
 var trigger=peers.some(function(other){return other.id==='skin_irrit'&&hasSpecificNonDrugAllergen(other.text);});
 var manifestation=peers.some(function(other){return currentManifestation(other)&&['chest_tight','nasal_disch','cough','dyspnea','edema','eye_tearing','eyelid','sneeze','itch'].indexOf(other.id)>=0;});
 return {trigger:trigger,manifestation:manifestation,active:trigger&&manifestation};
}
function examinationRouting(result,Core,KB){
 var allItems=[].concat.apply([],result.blocks.map(function(b){return b.items;}));
 var jawLockItems=allItems.filter(function(it){return !it.family&&it.id==='clicks'&&it.agreed&&it.agreed.id==='jaw-locking-functional-p2'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var jawLockDent=result.directions.filter(function(d){return d.id==='dent';})[0];
 if(jawLockDent&&jawLockItems.length){var jawLockStudies=['осмотр стоматолога','ортопантомография (ОПТГ)'];jawLockDent.tests=Core.nosoTests((jawLockDent.tests||[]).concat(jawLockStudies));jawLockDent.testLines=true;addStudyReason(jawLockDent,jawLockItems,jawLockStudies,1,'Блокировка челюсти с необходимостью самостоятельно возвращать её на место');}
 var mandibularFractureItems=allItems.filter(function(it){return !it.family&&it.id==='fracture'&&it.agreed&&it.agreed.id==='mandibular-fracture-current-symptoms'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var mandibularDent=result.directions.filter(function(d){return d.id==='dent';})[0];
 if(mandibularDent&&mandibularFractureItems.length){var mandibularStudies=['осмотр стоматолога','ортопантомография (ОПТГ)'];mandibularDent.tests=Core.nosoTests((mandibularDent.tests||[]).concat(mandibularStudies));mandibularDent.testLines=true;addStudyReason(mandibularDent,mandibularFractureItems,mandibularStudies,1,'Сохраняются симптомы в области перенесённого перелома нижней челюсти');}
 var headacheAuraSpeechItems=allItems.filter(function(it){return !it.family&&it.id==='speech'&&it.agreed&&it.agreed.id==='speech-as-headache-aura-not-stroke'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var headacheAuraNeuro=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if(headacheAuraNeuro&&headacheAuraSpeechItems.length){var headacheAuraStudies=['МРТ головного мозга','осмотр невролога'];headacheAuraNeuro.tests=Core.nosoTests((headacheAuraNeuro.tests||[]).concat(headacheAuraStudies));headacheAuraNeuro.testLines=true;addStudyReason(headacheAuraNeuro,headacheAuraSpeechItems,headacheAuraStudies,1,'Речевой эпизод перед головной болью требует неврологической оценки без автоматического профиля инсульта/ТИА');}
 var hungerEpisodeItems=allItems.filter(function(it){return !it.family&&it.id==='tremor'&&/(?:резк[а-яё]*\s+чувств[а-яё]*\s+голод|приступ[а-яё]*\s+голод|голод[а-яё]*)/i.test(norm(it.text||''))&&/(?:головокруж|дрож|тремор)/i.test(norm(it.text||''))&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var hungerEndocrine=result.directions.filter(function(d){return d.id==='endo';})[0];
 if(hungerEndocrine&&hungerEpisodeItems.length){var episodeGlucose='Измерение глюкозы крови во время эпизода голода, головокружения и дрожи';var alreadyAssignedGlucose=(hungerEndocrine.tests||[]).concat([].concat.apply([],(hungerEndocrine.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));if(Core.nosoTests(alreadyAssignedGlucose.concat([episodeGlucose])).length>Core.nosoTests(alreadyAssignedGlucose).length){hungerEndocrine.tests=Core.nosoTests((hungerEndocrine.tests||[]).concat([episodeGlucose]));hungerEndocrine.testLines=true;addStudyReason(hungerEndocrine,hungerEpisodeItems,[episodeGlucose],1,'Приступы резкого голода с головокружением и дрожью');}}
 var transientWeaknessItems=allItems.filter(function(it){return it.agreed&&it.agreed.id==='transient-limb-weakness-needs-neuro-assessment'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var transientWeaknessNeuro=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if(transientWeaknessNeuro&&transientWeaknessItems.length){var weaknessStudies=['МРТ головного мозга'];var alreadyAssigned=(transientWeaknessNeuro.tests||[]).concat([].concat.apply([],(transientWeaknessNeuro.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));var missingWeaknessStudies=weaknessStudies.filter(function(study){return Core.nosoTests(alreadyAssigned.concat([study])).length>Core.nosoTests(alreadyAssigned).length;});if(missingWeaknessStudies.length){transientWeaknessNeuro.tests=Core.nosoTests((transientWeaknessNeuro.tests||[]).concat(missingWeaknessStudies));transientWeaknessNeuro.testLines=true;addStudyReason(transientWeaknessNeuro,transientWeaknessItems,missingWeaknessStudies,1,'В анамнезе был временный очаговый эпизод слабости; уточнить по неврологическому обследованию');}}
 var unexplainedAsymmetryItems=allItems.filter(function(it){if(it.family||it.id!=='paresis'||!it.s1||!it.s1.keep||!it.s2||!it.s2.keep||!Core.evidenceState(it).current)return false;var text=norm(it.text||''),detail=text.split('·').slice(1).join(' ');return /(?:лева[а-яё]*\s+(?:рук|ног|конечност)[а-яё]*[^.;·\n]{0,90}(?:хуже|слаб|отста[её]т|не\s+слуша)|(?:хуже|слаб|отста[её]т)[^.;·\n]{0,75}(?:прав[а-яё]*|лев[а-яё]*|друг[а-яё]*))/i.test(detail)&&!/(?:после\s+(?:перелом|травм|операци)|поврежден[а-яё]*\s+нерв|отлежал[а-яё]*\s+рук)/i.test(text);});
 var unexplainedAsymmetryNeuro=result.directions.filter(function(d){return d.id==='neuro'&&d.tier<3;})[0];
 if(unexplainedAsymmetryNeuro&&unexplainedAsymmetryItems.length){var asymmetryStudies=['осмотр невролога с оценкой неврологического статуса','МРТ головного мозга'];var asymmetryExisting=(unexplainedAsymmetryNeuro.tests||[]).concat([].concat.apply([],(unexplainedAsymmetryNeuro.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));var missingAsymmetryStudies=asymmetryStudies.filter(function(study){return Core.nosoTests(asymmetryExisting.concat([study])).length>Core.nosoTests(asymmetryExisting).length;});if(missingAsymmetryStudies.length){unexplainedAsymmetryNeuro.tests=Core.nosoTests((unexplainedAsymmetryNeuro.tests||[]).concat(missingAsymmetryStudies));unexplainedAsymmetryNeuro.testLines=true;addStudyReason(unexplainedAsymmetryNeuro,unexplainedAsymmetryItems,missingAsymmetryStudies,1,'Асимметрия работы конечности без установленной причины: оценить неврологический статус и уточнить начало/стойкость проявления');}if(!result.questions.some(function(q){return q.key==='unexplained-limb-asymmetry-onset';}))result.questions.push({type:'Уточнение',key:'unexplained-limb-asymmetry-onset',ref:{item:'paresis'},text:'Уточнить, когда появилась разница в силе/управлении конечностями, сохраняется ли она сейчас и есть ли объективно подтверждённое снижение силы.'});}
 var sleepItems=allItems.filter(function(it){return sleepTriggeredSyncope(it)&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var neuro=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if(neuro&&sleepItems.length){var eeg='ЭЭГ с депривацией сна';neuro.tests=Core.nosoTests((neuro.tests||[]).concat(eeg));neuro.testLines=true;addStudyReason(neuro,sleepItems,[eeg],1,'Потеря сознания после плохого сна / недосыпания — согласованное показание');}

 var allergy=result.directions.filter(function(d){return d.id==='allergy';})[0];
 if(allergy&&allergy.tier===1&&((allergy.agreedBasis||[]).some(function(b){return b.ruleId==='53-named-allergy';})||(allergy.named||[]).some(function(n){return (n.forms||[]).indexOf('лекарственная аллергия')>=0;}))){
  var existing=(allergy.tests||[]).concat(allergy.tests2||[],[].concat.apply([],(allergy.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);}))); 
  var drug=result.blocks.some(function(b){return b.items.some(function(i){return !i.family&&i.id==='allergy'&&i.s1&&i.s1.keep&&/лекарств|медикамент|антибиотик|препарат|нпвс/i.test(i.text);});})||(allergy.named||[]).some(function(n){return (n.forms||[]).indexOf('лекарственная аллергия')>=0;});
  var otherAllergy=allItems.some(function(i){return !i.family&&!i.dupOf&&i.s1&&i.s1.keep&&['allergy','dxn107','dxn108','dxn95'].indexOf(i.id)>=0&&!/лекарств|медикамент|антибиотик|препарат|нпвс/i.test(i.text)&&hasSpecificNonDrugAllergen(i.text)||!i.family&&!i.dupOf&&i.s1&&i.s1.keep&&i.id==='allergy'&&linkedAllergyEvidence(i,allItems,Core.evidenceState).active;});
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
 if(allergy&&allergy.tier===1){var nonDrugAllergy=allergy.members.some(function(m){return !m.it.family&&m.it.id==='allergy'&&!/лекарств|медикамент|антибиотик|препарат|нпвс/i.test(m.it.text||'')&&(hasSpecificNonDrugAllergen(m.it.text)||linkedAllergyEvidence(m.it,allItems,Core.evidenceState).active);});if(nonDrugAllergy){var allergyMinimum=['осмотр аллерголога','кожные аллергопробы / специфические IgE'];allergy.tests=Core.nosoTests((allergy.tests||[]).concat(allergyMinimum));addStudyReason(allergy,allergy.members.filter(function(m){return m.it.id==='allergy';}).map(function(m){return m.it;}),allergyMinimum,1,'Профильная оценка аллергии');allergy.testLines=true;}}
 var active=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return !i.family&&!(i.agreed&&i.agreed.profileExcluded)&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep&&!(i.agreed&&(i.agreed.absorbedBy||i.agreed.reviewOnly));});
 var transientFacialEdema=active.filter(function(i){return i.id==='edema'&&/лиц[а-яё]*/i.test(i.text||'')&&/быстро\s+(?:появ|возник|исчез|проход)[а-яё]*/i.test(i.text||'')&&!/(?:ног[а-яё]*|голен|лодыж|стоп|нижн[а-яё]*\s+конечн)/i.test(i.text||'');});
 var renalEdemaAnchors=active.some(function(i){return ['proteinuria','hematuria','dark_urine','bp','oliguria','dxn54','op_kidney'].indexOf(i.id)>=0;});
 if(transientFacialEdema.length&&!renalEdemaAnchors&&!result.questions.some(function(q){return q.key==='transient-facial-edema-clarification';}))result.questions.push({type:'Уточнение',key:'transient-facial-edema-clarification',ref:{block:transientFacialEdema[0].block,item:transientFacialEdema[0].id},text:'Быстро проходящий отёк только лица сам по себе не формирует почечное направление. Уточнить, как часто и при каких обстоятельствах он появляется, бывают ли отёки ног или изменения мочи и есть ли результаты анализов.'});
 var unquantifiedRbc=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return !i.family&&i.agreed&&i.agreed.id==='unquantified-rbc-elevation'&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep;}),rbcHemat=result.directions.filter(function(d){return d.id==='hemat'&&d.tier<3;})[0];
 if(rbcHemat&&unquantifiedRbc.length){var rbcStudies=['ОАК'];rbcHemat.tests=Core.nosoTests((rbcHemat.tests||[]).concat(rbcStudies));addStudyReason(rbcHemat,unquantifiedRbc,rbcStudies,1,'Повторить общий анализ крови после сообщения о повышенных эритроцитах');rbcHemat.testLines=true;}
 var observedBlanking=active.filter(function(i){var t=norm(i.text||'');return i.agreed&&i.agreed.id==='observer-reported-blanking-needs-assessment'||i.id==='n_absence'&&/(?:родственник[а-яё]*|родител[а-яё]*|окружающ[а-яё]*|другие\s+замечали|мне\s+говорят|замеча[а-яё]*\s+что)/i.test(t)&&/(?:замира|завис|выпада[а-яё]*\s+из\s+разговор)/i.test(t)&&!/(?:задум|обдум|в\s+облаках|много\s+мысл|отвлека[а-яё]*|реша[а-яё]*\s+прямо\s+сейчас|дум[а-яё]*\s+о\s+(?:ч[её]м-то|посторонн[а-яё]*|сво[её]м)|к\s+разговору[^.;]{0,40}не\s+относ)/i.test(t);});
 observedBlanking=observedBlanking.filter(function(i){return !/(?:смотр[а-яё]*\s+в\s+точк[ау][^.;]{0,45}дум|задум[а-яё]*|обдум[а-яё]*)/i.test(norm((i.text||'')+' '+sourceAnswerContext(i)));});var blankingNeuro=result.directions.filter(function(d){return d.id==='neuro'&&d.tier<3;})[0];
 if(blankingNeuro&&observedBlanking.length){var blankingStudies=['ЭЭГ с функциональными пробами'];blankingNeuro.tests=Core.nosoTests((blankingNeuro.tests||[]).concat(blankingStudies));addStudyReason(blankingNeuro,observedBlanking,blankingStudies,1,'Оценить эпизоды кратковременного замирания, замечаемые окружающими');blankingNeuro.testLines=true;if(!result.questions.some(function(q){return q.key==='observer-blanking-awareness';}))result.questions.push({type:'Уточнение',key:'observer-blanking-awareness',ref:{block:observedBlanking[0].block,item:'n_absence'},text:'Уточнить, замечает ли клиент эпизоды сам, может ли ответить во время них и помнит ли происходящее. Уточнить у клиента и оценить значимость.'});}
 var cerebellarMriItems=active.filter(function(i){return i.id==='ag_suspected_cerebellar_mri';}),cerebellarNeuro=result.directions.filter(function(d){return d.id==='neuro'&&d.tier<3;})[0];
 if(cerebellarNeuro&&cerebellarMriItems.length){var cerebellarStudies=['осмотр невролога','МРТ головного мозга'];cerebellarNeuro.tests=Core.nosoTests((cerebellarNeuro.tests||[]).concat(cerebellarStudies));addStudyReason(cerebellarNeuro,cerebellarMriItems,cerebellarStudies,1,'Уточнить подозрение на изменение мозжечка по результатам МРТ');cerebellarNeuro.testLines=true;}
 var familyThromboses=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return i.family&&i.id==='thrombosis';});
 if(familyThromboses.length&&!result.questions.some(function(q){return q.key==='family-thrombosis-context';}))result.questions.push({type:'Уточнение',key:'family-thrombosis-context',text:'Уточнить, у каких родственников были тромбозы, в каком возрасте, были ли они повторными и установлена ли у кого-либо тромбофилия. Семейный анамнез сам по себе не повышает степень и не назначает панель автоматически.'});
 var testisRemoval=active.filter(function(i){return ['op_scrotal','nb_testis'].indexOf(i.id)>=0&&/(?:удалил[а-яё]*|удал[её]н[а-яё]*|удален[а-яё]*|удалили)[^.;\n]{0,40}яичк|яичк[а-яё]*[^.;\n]{0,40}(?:удалил[а-яё]*|удал[её]н[а-яё]*|удален[а-яё]*|удалили)/i.test(i.text||'');});
 var testisUrology=result.directions.filter(function(d){return d.id==='urol';})[0];
 if(testisUrology&&testisRemoval.length){testisUrology.tier=1;testisUrology.tierWhy='Удаление яичка в анамнезе: требуется профильная оценка';var testisStudies=['осмотр уролога','УЗИ органов мошонки / предстательной железы','тестостерон','ЛГ','ФСГ','пролактин'];testisUrology.tests=Core.nosoTests((testisUrology.tests||[]).concat(testisStudies));addStudyReason(testisUrology,testisRemoval,testisStudies,1,'Удаление яичка в анамнезе');testisUrology.testLines=true;}
 var gastroWeightLoss=result.directions.filter(function(d){return d.id==='gastro'&&d.tier===2;})[0],activeWeightLoss=active.filter(function(i){return i.id==='weightloss'&&!(i.agreed&&i.agreed.id==='unquantified-weight-loss-endo')&&Core.evidenceState(i).current;}),activeAppetiteLoss=active.filter(function(i){return i.id==='appetite_low'&&Core.evidenceState(i).current;});
 if(gastroWeightLoss&&activeWeightLoss.length&&activeAppetiteLoss.length){var weightLossStudies=['ОАК','СОЭ, СРБ','кал на скрытую кровь','фекальный кальпротектин'];gastroWeightLoss.tests=Core.nosoTests((gastroWeightLoss.tests||[]).concat(weightLossStudies));addStudyReason(gastroWeightLoss,activeWeightLoss.concat(activeAppetiteLoss),weightLossStudies,1,'Необъяснимое снижение веса и аппетита');gastroWeightLoss.testLines=true;}
 var rapidWeightGain=active.filter(function(i){return i.id==='weight_gain'&&/(?:20\s*кг|20\s*килограмм)/i.test(i.text||'');}),weightEndo=result.directions.filter(function(d){return d.id==='endo'&&d.tier===2;})[0];
 if(weightEndo&&rapidWeightGain.length){var weightGainStudies=['ТТГ, свободный Т4','глюкоза плазмы натощак','гликированный гемоглобин (HbA1c)'];weightEndo.tests=Core.nosoTests((weightEndo.tests||[]).concat(weightGainStudies));addStudyReason(weightEndo,rapidWeightGain,weightGainStudies,1,'Быстрый набор массы тела');weightEndo.testLines=true;}
 var dysuriaItems=active.filter(function(i){return i.id==='dysuria';}),urologyDirection=result.directions.filter(function(d){return d.id==='urol'&&d.tier===2;})[0];
 if(urologyDirection&&dysuriaItems.length){var urinalysis='ОАМ';urologyDirection.tests=Core.nosoTests((urologyDirection.tests||[]).concat([urinalysis]));addStudyReason(urologyDirection,dysuriaItems,[urinalysis],1,'Боль при мочеиспускании');urologyDirection.testLines=true;}
 var pulmonaryDirection=result.directions.filter(function(d){return d.id==='pulmo'&&d.tier<3;})[0];
 var phaseDyspnea=active.filter(function(i){return ['dysp_insp','dysp_exp'].indexOf(i.id)>=0&&Core.evidenceState(i).current;});
 if(pulmonaryDirection&&phaseDyspnea.length){var spirometry='спирометрия с бронходилатационной пробой';pulmonaryDirection.tests=Core.nosoTests((pulmonaryDirection.tests||[]).concat([spirometry]));addStudyReason(pulmonaryDirection,phaseDyspnea,[spirometry],1,'Одышка с затруднением вдоха/выдоха');pulmonaryDirection.testLines=true;}
 var pathologicalPalpitations=active.filter(function(i){return i.id==='palp'&&i.block==='cardio'&&Core.evidenceState(i).current;});
 var palpitationCardio=result.directions.filter(function(d){return d.id==='cardio'&&d.tier<3;})[0];
 if(palpitationCardio&&pathologicalPalpitations.length){var holter='суточное мониторирование ЭКГ (Холтер)';palpitationCardio.tests=Core.nosoTests((palpitationCardio.tests||[]).concat([holter]));addStudyReason(palpitationCardio,pathologicalPalpitations,[holter],1,'Патологическое сердцебиение');palpitationCardio.testLines=true;}
 var recurrentSyncopeWithFamilySuddenDeath=active.filter(function(i){var t=norm(i.text||'');return i.id==='syncope'&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep&&/(?:у\s+родственник|в\s+семье|семейн[а-яё]*\s+анамнез)[^.;\n]{0,100}(?:внезапн[а-яё]*\s+смерт|умер[а-яё]*\s+внезапн)|(?:внезапн[а-яё]*\s+смерт|умер[а-яё]*\s+внезапн)[^.;\n]{0,100}(?:у\s+родственник|в\s+семье|член[а-яё]*\s+семьи)/i.test(t)&&/(?:\b\d+\s+обморок|нескольк[а-яё]*\s+обморок|повторн[а-яё]*\s+обморок|многократн[а-яё]*\s+обморок|пару\s+раз|дважды|раза?\s+(?:два|три|четыре))/i.test(t);});
 if(palpitationCardio&&recurrentSyncopeWithFamilySuddenDeath.length){var familySyncopeStudies=['суточное мониторирование ЭКГ (Холтер)','ЭхоКГ'];palpitationCardio.tests=Core.nosoTests((palpitationCardio.tests||[]).concat(familySyncopeStudies));addStudyReason(palpitationCardio,recurrentSyncopeWithFamilySuddenDeath,familySyncopeStudies,1,'Повторные обмороки при семейном анамнезе внезапной смерти');palpitationCardio.testLines=true;}
 var conductionHistory=active.filter(function(i){return i.id==='arr_hx'&&/(?:экстрасистол|преждевременн[а-яё]*\s+деполяризац[а-яё]*\s+(?:желудочк|предсерди)[а-яё]*|(?:^|[^а-яё])(?:са|ав|сино[-\s·]*атриальн[а-яё]*|атрио[-\s·]*вентрикулярн[а-яё]*)[^.;\n]{0,80}блокад|блокад[^.;\n]{0,80}(?:са|ав|сино[-\s·]*атриальн|атрио[-\s·]*вентрикулярн))/i.test(i.text||'');});
 if(palpitationCardio&&conductionHistory.length){var rhythmHolter='суточное мониторирование ЭКГ (Холтер)';palpitationCardio.tests=Core.nosoTests((palpitationCardio.tests||[]).concat([rhythmHolter]));addStudyReason(palpitationCardio,conductionHistory,[rhythmHolter],1,'Указаны блокада проводимости или экстрасистолия');palpitationCardio.testLines=true;}
 var unclearBradyBlock=active.filter(function(i){var t=norm(i.text||'');return i.id==='arr_hx'&&/(?:брадикард[а-яё]*|пульс[^.;·\n]{0,30}менее\s*60)/i.test(t)&&/неполна[а-яё]*\s+блокад/i.test(t)&&!/(?:не\s+(?:выявлен[а-яё]*|подтвержден[а-яё]*)\s+[^.;·\n]{0,25}блокад|нет\s+[^.;·\n]{0,20}блокад|блокад[а-яё]*\s+(?:исключен[а-яё]*|не\s+подтвержден[а-яё]*))/i.test(t);});
 if(palpitationCardio&&unclearBradyBlock.length){var bradyBlockStudies=['ЭКГ в 12 отведениях','суточное мониторирование ЭКГ (Холтер)'];palpitationCardio.tests=Core.nosoTests((palpitationCardio.tests||[]).concat(bradyBlockStudies));addStudyReason(palpitationCardio,unclearBradyBlock,bradyBlockStudies,1,'Указаны брадикардия и неполная блокада без заключения ЭКГ');palpitationCardio.testLines=true;if(!result.questions.some(function(q){return q.key==='bradycardia-incomplete-block-review';}))result.questions.push({type:'Уточнение',key:'bradycardia-incomplete-block-review',ref:{block:unclearBradyBlock[0].block,item:'arr_hx'},text:'Уточнить заключение ЭКГ: какая именно блокада, её степень и когда она выявлена; запросить описание предыдущей ЭКГ. Уточнить у клиента и оценить значимость.'});}
 var activeMurmur=active.filter(function(i){return i.id==='murmur'&&i.block==='cardio';}),murmurCardio=result.directions.filter(function(d){return d.id==='cardio';})[0];
 if(activeMurmur.length){
  if(!murmurCardio){murmurCardio={id:'cardio',title:KB.DIRECTIONS.cardio,tier:2,score:0,tierWhy:'Шум в сердце в анамнезе требует сомнительной кардиологической оценки',complexes:[],members:[],role:new Map(),rbProfile:[],tests:[],tests2:[],named:[]};result.directions.push(murmurCardio);}
  else if(murmurCardio.tier>2){murmurCardio.tier=2;murmurCardio.tierWhy='Шум в сердце в анамнезе требует сомнительной кардиологической оценки';}
  var echo='ЭхоКГ';murmurCardio.tests=Core.nosoTests((murmurCardio.tests||[]).concat([echo]));addStudyReason(murmurCardio,activeMurmur,[echo],1,'Ранее выявляли шумы в сердце');murmurCardio.testLines=true;
  var rhythmAnchors=active.some(function(i){return ['palp','palp_irreg','palp_attack','syncope','arr_hx'].indexOf(i.id)>=0&&i.block==='cardio'&&Core.evidenceState(i).current;});
  if(!rhythmAnchors){murmurCardio.tests=Core.nosoTests((murmurCardio.tests||[]).filter(function(t){return !/холтер|мониторировани[ея]\s+ЭКГ/i.test(t);}));murmurCardio.tests2=Core.nosoTests((murmurCardio.tests2||[]).filter(function(t){return !/холтер|мониторировани[ея]\s+ЭКГ/i.test(t);}));}
 }
 var urineFrequencyItems=active.filter(function(i){return ['polyuria','nocturia'].indexOf(i.id)>=0&&urineFrequencyStatement.test(i.text||'');});
 var urolDirection=result.directions.filter(function(d){return d.id==='urol'&&d.tier<3;})[0];
 if(urolDirection&&urineFrequencyItems.length){var urineTests=['ОАМ'];urolDirection.tests=Core.nosoTests((urolDirection.tests||[]).concat(urineTests));addStudyReason(urolDirection,urineFrequencyItems,urineTests,1,'Частое мочеиспускание');urolDirection.testLines=true;}
 var orthoDirection=result.directions.filter(function(d){return d.id==='ortho'&&d.tier<3;})[0];
 var orthoJointEvidence=[];
 active.filter(function(i){return i.id==='joints'&&i.block==='ortho';}).forEach(function(it){
  var units=(it.units||[]).length?it.units:[{t:[it.text||'']}];
  units.forEach(function(unit){
   var text=episodeBindings.unitTexts(unit,'ortho').join(' · ');
   // Keep anatomy only when this same linked episode has a current complaint or
   // active joint diagnosis. Whole-answer text also contains old procedures and
   // their locations, which must not turn into current X-ray targets.
   if(!/(?:бол[ьяи]|болит|болят|ноет|ноют|припух|от[её]к|скован|ограничен[а-яё]*\s+движ|не\s+могу|артрит|артроз|синовит|остеомиелит)/i.test(text))return;
   if(!studyAnatomy.jointTargets([text]).length)return;
   orthoJointEvidence.push({it:it,text:text});
  });
 });
 if(orthoDirection&&orthoJointEvidence.length){
  var jointTexts=orthoJointEvidence.map(function(x){return x.text;}),jointTargets=studyAnatomy.jointTargets(jointTexts),jointStudies=[];
  jointTargets.forEach(function(target){if(/коленн/.test(target))jointStudies.push('рентгенография '+target);else if(/голеностопн/.test(target))jointStudies.push('рентгенография '+target);else if(/плечев/.test(target))jointStudies.push('рентгенография '+target);else if(/локтев/.test(target))jointStudies.push('рентгенография '+target);else if(/кистей|лучезапястн/.test(target))jointStudies.push('рентгенография '+target);else jointStudies.push('рентгенография '+target);});
  if(!jointStudies.length)jointStudies.push('рентгенография суставов');
  orthoDirection.tests=Core.nosoTests((orthoDirection.tests||[]).concat(jointStudies));
  addStudyReason(orthoDirection,orthoJointEvidence.map(function(x){return x.it;}),jointStudies,1,'Текущая боль или активная патология указанных суставов');
  orthoDirection.testLines=true;
 }
 var meniscalKneeHistory=active.filter(function(i){return i.id==='op_joint'&&/(?:мениск|крестообразн[а-яё]*\s+связк|\bпкс\b)/i.test(i.text||'');}),currentKneePain=active.filter(function(i){return i.id==='joints'&&i.block==='ortho'&&/колен[а-яё]*/i.test(i.text||'')&&Core.evidenceState(i).current;});
 if(orthoDirection&&meniscalKneeHistory.length&&currentKneePain.length){var meniscalMri='МРТ коленного сустава';orthoDirection.tests=Core.nosoTests((orthoDirection.tests||[]).concat([meniscalMri]));addStudyReason(orthoDirection,meniscalKneeHistory.concat(currentKneePain),[meniscalMri],1,'В анамнезе описано повреждение мениска/крестообразной связки, сохраняется боль в колене');orthoDirection.testLines=true;}
 var hearingItems=active.filter(function(i){return i.id==='hearing'&&i.agreed&&i.agreed.id==='20-hearing';});
 var entDirection=result.directions.filter(function(d){return d.id==='ent'&&d.tier<3;})[0];
 if(entDirection&&hearingItems.length){
  var hearingTests=['отоскопия (отомикроскопия)','тональная пороговая аудиометрия','акустическая импедансометрия (тимпанометрия)'];
  entDirection.tests=Core.nosoTests((entDirection.tests||[]).concat(hearingTests));
  entDirection.testLines=true;addStudyReason(entDirection,hearingItems,hearingTests,1,'Снижение слуха');
 }
 var mildPtosis=active.filter(function(i){return i.id==='eyelid'&&i.agreed&&i.agreed.id==='mild-ptosis-review';});
 var ophthDirection=result.directions.filter(function(d){return d.id==='ophth'&&d.tier<3;})[0];
 if(ophthDirection&&mildPtosis.length){var eyeVisit=['осмотр офтальмолога'];ophthDirection.tests=Core.nosoTests((ophthDirection.tests||[]).concat(eyeVisit));addStudyReason(ophthDirection,mildPtosis,eyeVisit,1,'Слабое опущение века');ophthDirection.testLines=true;}
 var prolongedCough=active.filter(function(i){if(i.id!=='cough')return false;return (i.units||[]).some(function(u){var text=(u.t||[]).join(' ');if(!/(?:3|тр[её]х|три)\s*(?:х\s*)?(?:месяц|мес)|(?:длительн|хроническ|многолетн)[а-яё]*\s+каш/i.test(text))return false;return (i.units||[]).some(function(v){return v.sourceSection===u.sourceSection&&/(?:по\s+сей\s+день|до\s+сих\s+пор|сейчас|постоянн|ежедневн|кажд[а-яё]*\s+день)/i.test((v.t||[]).join(' '));});});});
 var pulmoDirection=result.directions.filter(function(d){return d.id==='pulmo'&&d.tier<3;})[0];
 if(pulmoDirection&&prolongedCough.length){var coughTests=['рентгенография органов грудной клетки','спирометрия с бронходилатационной пробой'];pulmoDirection.tests=Core.nosoTests((pulmoDirection.tests||[]).concat(coughTests));addStudyReason(pulmoDirection,prolongedCough,coughTests,1,'Длительный кашель с сообщением о сохранении');pulmoDirection.testLines=true;}
 var holeWithFoulSputum=active.filter(function(i){return i.id==='sputum'&&/(?:дырк[а-яё]*|полост[а-яё]*|пустот[а-яё]*)[^.;\n]{0,40}(?:л[её]гк|груд)|(?:л[её]гк|груд)[^.;\n]{0,40}(?:дырк[а-яё]*|полост[а-яё]*|пустот[а-яё]*)/i.test((i.text||'')+' '+(i.source||''))&&/(?:неприятн[а-яё]*\s+запах|зловонн[а-яё]*|вонюч[а-яё]*)/i.test((i.text||'')+' '+(i.source||''));});
 if(pulmoDirection&&holeWithFoulSputum.length){var holeImaging=['КТ органов грудной клетки'];pulmoDirection.tests=Core.nosoTests((pulmoDirection.tests||[]).concat(holeImaging));addStudyReason(pulmoDirection,holeWithFoulSputum,holeImaging,1,'Уточнить описание «дырка в лёгких» на фоне кашля с мокротой с неприятным запахом');pulmoDirection.testLines=true;}
 var swallowing=active.filter(function(i){return i.id==='dysphagia'&&i.agreed&&i.agreed.id==='45-dysphagia';});
 var gastroDirection=result.directions.filter(function(d){return d.id==='gastro'&&d.tier<3;})[0];
 if(gastroDirection&&swallowing.length){var esophagusTests=((KB.NOSO||{})['болезни пищевода (ахалазия, стриктура, язва пищевода)']||{}).tests||[];var namedGastro=[].concat.apply([],(gastroDirection.named||[]).map(function(n){return n.tests1||[];}));var missingEsophagus=esophagusTests.filter(function(study){return Core.nosoTests(namedGastro.concat([study])).length>Core.nosoTests(namedGastro).length;});gastroDirection.tests=Core.nosoTests((gastroDirection.tests||[]).concat(missingEsophagus));addStudyReason(gastroDirection,swallowing,esophagusTests,1,'Затруднение глотания');gastroDirection.testLines=true;}
 var coffeeGroundEmesis=active.filter(function(i){return i.id==='gi_blood'&&/рвот[а-яё]*\s+(?:(?:цвета|цветом|вида|похож[а-яё]*\s+на)\s+)?кофейн[а-яё]*\s+гущ[а-яё]*/i.test(norm(i.text||''));});
 if(gastroDirection&&coffeeGroundEmesis.length){var upperGiBleedStudy=['ЭГДС с биопсией'];gastroDirection.tests=Core.nosoTests((gastroDirection.tests||[]).concat(upperGiBleedStudy));addStudyReason(gastroDirection,coffeeGroundEmesis,upperGiBleedStudy,1,'Рвота цвета кофейной гущи');gastroDirection.testLines=true;}
 var veryInfrequentStool=active.filter(function(i){return i.id==='stool_dis'&&/(?:раз\s+в\s+(?:2|две)\s+недел|2\s+раза?\s+в\s+месяц)/i.test(i.text||'');});
 var abdominalPainNausea=active.filter(function(i){return ['g_pain','nausea'].indexOf(i.id)>=0;});
 if(gastroDirection&&veryInfrequentStool.length&&abdominalPainNausea.length){var bowelTests=[].concat.apply([],KB.COMPLEXES.filter(function(c){return c.dir==='gastro'&&['G_bowel','G_pain'].indexOf(c.id)>=0;}).map(function(c){return c.tests||[];}));gastroDirection.tests=Core.nosoTests((gastroDirection.tests||[]).concat(bowelTests));gastroDirection.testLines=true;addStudyReason(gastroDirection,veryInfrequentStool.concat(abdominalPainNausea),bowelTests,1,'Стул примерно раз в две недели на фоне боли в животе/тошноты');}
 var postCholeDiarrhea=active.filter(function(i){return i.id==='stool_loose'&&/(?:удалял[а-яё]*\s+желчн|удален[а-яё]*\s+желчн|холецистэктом)/i.test(i.text||'')&&/(?:постоянн[а-яё]*\s+диаре|диаре[а-яё]*\s+постоянн|диаре[а-яё]*\s+более\s+месяц)/i.test(i.text||'');});
 var persistentLooseStool=active.some(function(i){return i.id==='stool_dis'&&/(?:более\s+1\s*го?\s+месяц|более\s+месяц|длится\s+более)/i.test(i.text||'');});
 var maldigestionSigns=active.some(function(i){return i.id==='steator';})&&active.some(function(i){return i.id==='stool_light';});
 if(gastroDirection&&postCholeDiarrhea.length&&persistentLooseStool&&maldigestionSigns){var chronicDiarrheaStudies=['ОАК','СОЭ, СРБ','фекальный кальпротектин'];gastroDirection.tests=Core.nosoTests((gastroDirection.tests||[]).concat(chronicDiarrheaStudies));gastroDirection.testLines=true;addStudyReason(gastroDirection,postCholeDiarrhea,chronicDiarrheaStudies,1,'Длительная диарея после холецистэктомии со светлым, плохо смываемым стулом');if(!result.questions.some(function(q){return q.key==='post-cholecystectomy-diarrhea-context';}))result.questions.push({type:'Уточнение',key:'post-cholecystectomy-diarrhea-context',text:'Уточнить частоту и длительность диареи, когда она началась относительно удаления желчного пузыря и какие обследования/заключения уже есть. Уточнить у клиента и оценить значимость.'});}
 var endoDirection=result.directions.filter(function(d){return d.id==='endo'&&d.tier===1&&(d.complexes||[]).some(function(c){return c.def&&c.def.id==='E_metab'&&c.tier<3;});})[0];
 var metabolicItems=endoDirection?(endoDirection.members||[]).map(function(m){return m.it;}).filter(function(i){return ['thirst','polyuria'].indexOf(i.id)>=0&&active.indexOf(i)>=0;}):[];
 if(endoDirection&&metabolicItems.length){var metabolicTests=((KB.NOSO||{})['сахарный диабет']||{}).tests||[];endoDirection.tests=Core.nosoTests((endoDirection.tests||[]).concat(metabolicTests));addStudyReason(endoDirection,metabolicItems,metabolicTests,1,'Жажда или частое мочеиспускание в оценённом комплексе обмена');endoDirection.testLines=true;}
 var episodicHypoglycemia=active.filter(function(i){return i.id==='dizzy'&&/(?:резк[а-яё]*\s+чувств[а-яё]*\s+голод|сильн[а-яё]*\s+голод)/i.test(i.text||'')&&/(?:головокруж|дрож|тремор)/i.test(i.text||'');});
 if(endoDirection&&episodicHypoglycemia.length){var episodeGlucose=['Измерение глюкозы во время эпизода симптомов'];endoDirection.tests2=Core.nosoTests((endoDirection.tests2||[]).concat(episodeGlucose));addStudyReason(endoDirection,episodicHypoglycemia,episodeGlucose,2,'Эпизоды резкого голода с головокружением и дрожью');endoDirection.testLines=true;}
 var significantHeadache=active.filter(function(i){return i.id==='headache'&&Core.evidenceState(i).current&&/(?:6\s*[-–]\s*10\s*балл|невыносим[а-яё]*\s+бол|очень\s+сильн[а-яё]*\s+головн[а-яё]*\s+бол)/i.test(i.text||'')&&/(?:свето[^.;·\n]{0,20}боязн|шумо[^.;·\n]{0,20}боязн|рвот|тошнот)/i.test(i.text||'');});
 var headacheDirection=result.directions.filter(function(d){return d.id==='neuro'&&d.tier<3&&(d.complexes||[]).some(function(c){return c.def&&c.def.id==='N_headache'&&c.tier<3;});})[0];
 function migraineEpisodeText(item){
  var anchors=[];(item.units||[]).forEach(function(u){(u.spans||[]).forEach(function(s){if(s.source&&s.source.start!=null)anchors.push({section:s.source.sourceSection,start:s.source.start,end:s.source.end});});});
  var related=active.filter(function(other){
   if(other===item||['photophobia','dx_migraine','aura','nausea'].indexOf(other.id)<0)return false;
   return (other.units||[]).some(function(u){return (u.spans||[]).some(function(s){return s.source&&anchors.some(function(a){return a.section===s.source.sourceSection&&Math.abs(a.start-s.source.start)<=1000;});});});
  });
  return [item.text||''].concat(related.map(function(other){
   var context=[];
   if(other.id==='dx_migraine')(other.units||[]).forEach(function(u){(u.spans||[]).forEach(function(s){var src=s.source;if(!src||!src.nearbyText)return;var linked=anchors.some(function(a){return a.section===src.sourceSection&&Math.abs(a.start-src.start)<=1000;});if(linked&&/(?:частот[а-яё]*[^.;\n]{0,80}(?:головн[а-яё]*\s+бол|мигрен|приступ)|приступ[а-яё]*[^.;\n]{0,80}(?:в\s+месяц|в\s+недел|час[а-яё]*|сутк))/i.test(src.nearbyText))context.push(src.nearbyText);});});
   return [other.text||''].concat(context).join(' ');
  })).join(' ');
 }
 var migrainePattern=active.filter(function(i){var t=migraineEpisodeText(i),features=[/(?:свето[^.;·\n]{0,20}боязн|шумо[^.;·\n]{0,20}боязн|ярк[а-яё]*\s+свет[^.;·\n]{0,24}(?:раздраж|меша|неприят|режет))/i.test(t),/(?:односторонн|справа|слева)[^.;·\n]{0,32}(?:голов|вис|лоб|затыл)|(?:голов|вис|лоб|затыл)[^.;·\n]{0,32}(?:односторонн|справа|слева)/i.test(t),/пульсир/i.test(t),/(?:свыше|более|дольше)\s*3(?:\s*х)?\s*(?:час[а-яё]*|ч\.)|(?:держит|длит|продолжа)[а-яё]*[^.;·\n]{0,20}(?:4\s*(?:час|ч\.)|четыр[её]\s+час)/i.test(t),/(?:усилива[а-яё]*[^.;·\n]{0,35}(?:физическ[а-яё]*\s+)?нагрузк|от\s+(?:быстр[а-яё]*\s+)?ходьб[а-яё]*[^.;·\n]{0,30}(?:хуже|усилива)|лестниц[а-яё]*[^.;·\n]{0,30}(?:хуже|усилива))/i.test(t)].filter(Boolean).length;return i.id==='headache'&&Core.evidenceState(i).current&&/(?:6\s*[-–]\s*10\s*балл|(?:[6-9](?:[,.]\d)?)\s*(?:из|\/)\s*10|(?:шесть|семь|восемь|девять)\s+из\s+десяти|невыносим[а-яё]*\s+бол|очень\s+сильн[а-яё]*\s+головн[а-яё]*\s+бол)/i.test(t)&&/(?:часто|част[а-яё]*|повтор|ежедневн[а-яё]*|кажд(?:ый|ую)\s+день|через\s+день|день\s+через\s+день|кажд(?:ый|ой)\s+второй\s+день|нескольк[а-яё]*\s+(?:раз[а-яё]*\s+в\s+месяц|дн[а-яё]*\s+в\s+недел)|(?:два|2)[-– ]?(?:три|3)\s+раз[а-яё]*\s+в\s+месяц|\d+\s*[-–]\s*\d+\s*(?:раз[а-яё]*\s+)?в\s+месяц|раз\s+в\s+(?:месяц|недел|две\s+недел|2\s+недел)|приступ[а-яё]*\s*\()/i.test(t)&&features>=2;});
 if(headacheDirection&&migrainePattern.length){var migraineWhy='Сильные повторяющиеся приступы головной боли сочетаются с несколькими мигренозными признаками';headacheDirection.tier=1;headacheDirection.tierWhy=migraineWhy;(headacheDirection.profile||[]).forEach(function(p){if(p.name==='мигрень'){p.tier=1;p.why=migraineWhy;}});(headacheDirection.complexes||[]).forEach(function(c){if(c.def&&c.def.id==='N_headache'){c.tier=1;c.tierScore=Math.max(c.tierScore||0,100);c.tierWhy=migraineWhy;}});(result.complexes||[]).forEach(function(c){if(c.def&&c.def.id==='N_headache'&&(c.members||[]).some(function(m){return m.it&&m.it.id==='headache';})){c.tier=1;c.tierScore=Math.max(c.tierScore||0,100);c.tierWhy=migraineWhy;}});(headacheDirection.rbProfile||[]).forEach(function(p){if(p.name==='мигрень'){p.dirTier=1;p.dirWhy=migraineWhy;if(p.match){p.match.tier=1;p.match.why=migraineWhy;p.match.ruleName='частые и длительные мигренозные приступы';}}});(headacheDirection.profileAdmissions||[]).forEach(function(p){if(p.name==='мигрень'&&p.decision){p.decision.tier=1;p.decision.why=migraineWhy;}});var recurrentMigraineStudies=((KB.NOSO||{})['мигрень']||{}).tests||[];headacheDirection.tests=Core.nosoTests((headacheDirection.tests||[]).concat(recurrentMigraineStudies));addStudyReason(headacheDirection,migrainePattern,recurrentMigraineStudies,1,'Повторная выраженная головная боль с несколькими мигренозными признаками');headacheDirection.testLines=true;}
 if(headacheDirection&&significantHeadache.length){var headacheTests=((KB.NOSO||{})['мигрень']||{}).tests||[];var namedNeuro=[].concat.apply([],(headacheDirection.named||[]).map(function(n){return n.tests1||[];}));var missingHeadache=headacheTests.filter(function(study){return Core.nosoTests(namedNeuro.concat([study])).length>Core.nosoTests(namedNeuro).length;});headacheDirection.tests=Core.nosoTests((headacheDirection.tests||[]).concat(missingHeadache));addStudyReason(headacheDirection,significantHeadache,headacheTests,1,'Выраженная головная боль с сопутствующими признаками');headacheDirection.testLines=true;}
 var bowelUrgency=active.filter(function(i){return i.id==='anal'&&/не(?:возможност|\s+могу)[^.;·]{0,20}удержать\s+кал/i.test(i.text||'')&&/(?:терпеть\s+нет\s+возможности|не\s+могу\s+терпеть|позыв[а-яё]*[^.;·]{0,35}(?:внезапн|резк|срочн))/i.test(i.text||'');});
 if(bowelUrgency.length)result.questions.push({type:'Уточнение',key:'bowel-urgency-or-incontinence',ref:{item:'anal'},text:'Уточнить: бывает ли непроизвольное выделение кала или возникает внезапный позыв, который трудно терпеть; как часто это происходит. Уточнить у клиента и оценить значимость.'});
 var bowelControl=active.filter(function(i){return i.id==='anal'&&/не(?:возможност|\s+могу)[^.;·]{0,20}удержать\s+кал/i.test(i.text||'');});
 if(gastroDirection&&bowelControl.length){var analTests=((KB.NOSO||{})['болезни прямой кишки и заднего прохода (парапроктит, выпадение прямой кишки, недостаточность сфинктера)']||{}).tests||[];gastroDirection.tests=Core.nosoTests((gastroDirection.tests||[]).concat(analTests));addStudyReason(gastroDirection,bowelControl,analTests,1,'Отмечена невозможность удержать кал');gastroDirection.testLines=true;}
 var fastSpeech=active.filter(function(i){return (i.id==='n_absence'||i.id==='speech')&&/несвязанн[а-яё]*\s+реч/i.test(i.text||'')&&/(?:быстро\s+говор|много\s+и\s+быстро\s+говор|не\s+успева[а-яё]*\s+за\s+(?:своими\s+)?мысля)/i.test(i.text||'');});
 if(fastSpeech.length)result.questions.push({type:'Уточнение',key:'speech-coherence-or-speed',ref:{item:fastSpeech[0].id},text:'Уточнить, замечают ли окружающие именно несвязную речь или речь становится быстрой и человек не успевает за мыслями. Уточнить у клиента и оценить значимость.'});
 var limitedFlexibility=active.filter(function(i){return i.id==='paresis'&&/одна\s+конечност[а-яё]*\s+работает\s+хуже/i.test(i.text||'')&&/(?:не\s+такая\s+гибкая|менее\s+гибк|хуже\s+сгибает|ограничен[а-яё]*\s+подвижност)/i.test(i.text||'');});
 if(limitedFlexibility.length)result.questions.push({type:'Уточнение',key:'limb-strength-or-flexibility',ref:{item:'paresis'},text:'Уточнить, есть ли снижение мышечной силы или описанное отличие связано с ограничением подвижности конечности. Уточнить у клиента и оценить значимость.'});
 var cardio=result.directions.filter(function(d){return d.id==='cardio';})[0];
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
 // An unspecified prior blood-test change does not create a Heme direction
 // or raise its grade by itself. Once independent evidence has opened a
 // prospective or doubtful Heme route, however, the agreed first-line CBC
 // and clarification of the old result still belong to that assessment.
 if(h&&h.tier<=2&&active.some(function(i){return i.id==='lab_any';})){
  addStudyReason(h,active.filter(function(i){return i.id==='lab_any';}),['ОАК с лейкоцитарной формулой и тромбоцитами'],1,'Уточнение изменения анализа крови');
  var all=(h.tests||[]).concat.apply(h.tests||[],(h.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);}));
  if(!all.some(function(t){return /ОАК.*формул.*тромбоцит/i.test(t);})){h.tests=(h.tests||[]).filter(function(t){return !/^ОАК$/i.test(t);}).concat('ОАК с лейкоцитарной формулой и тромбоцитами');}
 }
 if(active.some(function(i){return i.id==='lab_any'&&!(i.agreed&&i.agreed.id==='unknown-glucose-result');})){
  if(!result.questions.some(function(q){return q.key==='hemat-previous-blood-results';}))result.questions.push({type:'Уточнение',key:'hemat-previous-blood-results',text:'Уточнить прежние результаты анализа крови: какие показатели изменены, значения, референсы и даты. Уточнить у клиента и оценить значимость.'});
 }
 var unconfirmedLowWbc=active.filter(function(i){var t=norm(i.text||'');return i.id==='lab_wbc'&&/(?:сниж[а-яё]*|понижен[а-яё]*|низк[а-яё]*)[^.;·\n]{0,40}(?:лейкоцит|лимфоцит|нейтрофил)|(?:лейкоцит|лимфоцит|нейтрофил)[а-яё]*[^.;·\n]{0,30}(?:сниж[а-яё]*|понижен[а-яё]*|низк[а-яё]*)/i.test(t)&&/\d/.test(t);}),frequentHematInfections=active.some(function(i){return ['freq_inf','infections_freq'].indexOf(i.id)>=0&&/(?:част|более\s+\d|повторн|регулярн|кажд[а-яё]*\s+(?:месяц|год))/i.test(norm(i.text||''));}),immuneDiagnosis=active.some(function(i){return i.spec&&(i.spec.dx||i.spec.noso)&&/иммунодефицит/i.test(i.text||'');}),hematLowWbc=result.directions.filter(function(d){return d.id==='hemat'&&d.tier<3;})[0];
 if(hematLowWbc&&unconfirmedLowWbc.length){var wbcRepeat='ОАК (с лейкоцитарной формулой, повторно)';hematLowWbc.tests=Core.nosoTests((hematLowWbc.tests||[]).concat([wbcRepeat]));addStudyReason(hematLowWbc,unconfirmedLowWbc,[wbcRepeat],1,'Повторить анализ после сообщения о сниженных лейкоцитах без единиц и референса');hematLowWbc.testLines=true;if(!result.questions.some(function(q){return q.key==='hemat-previous-wbc-result';}))result.questions.push({type:'Уточнение',key:'hemat-previous-wbc-result',ref:{block:unconfirmedLowWbc[0].block,item:unconfirmedLowWbc[0].id},text:'Уточнить, к какому показателю относится значение, его единицы измерения, референсный интервал, дату и повторялось ли снижение; приложить результат общего анализа крови. Уточнить у клиента и оценить значимость.'});if(!frequentHematInfections&&!immuneDiagnosis){var dropHiv=function(list){return (list||[]).filter(function(s){return !/антитела\s+к\s+вич|анализ\s+на\s+вич/i.test(s);});};hematLowWbc.tests=dropHiv(hematLowWbc.tests);hematLowWbc.tests2=dropHiv(hematLowWbc.tests2);(hematLowWbc.complexes||[]).forEach(function(c){c.tests=dropHiv(c.tests);c.tests2=dropHiv(c.tests2);if(c.def){c.def.tests=dropHiv(c.def.tests);c.def.tests2=dropHiv(c.def.tests2);}});hematLowWbc.studyEvidence=(hematLowWbc.studyEvidence||[]).filter(function(s){return !/антитела\s+к\s+вич|анализ\s+на\s+вич/i.test(s.study||'');});(result.complexes||[]).forEach(function(c){if(c.def&&c.def.dir==='hemat'){c.tests=dropHiv(c.tests);c.tests2=dropHiv(c.tests2);c.def.tests=dropHiv(c.def.tests);c.def.tests2=dropHiv(c.def.tests2);}});}}
 var mildGumBleeding=active.some(function(i){return i.id==='gum_bleed'&&/чистк[а-яё]*\s+зуб/i.test(norm(i.text||''))&&/(?:иногда|редк[а-яё]*|изредк[а-яё]*)/i.test(norm(i.text||''));});
 var currentGiBlood=active.some(function(i){return i.id==='gi_blood'||i.id==='hemorrhoids';});
 var majorHematBleeding=active.some(function(i){if(i.agreed&&i.agreed.id==='explicit-hematuria-denial')return false;return ['hemarthrosis','ag_bruising','hematuria'].indexOf(i.id)>=0||i.id==='nosebleed'&&/(?:более\s+10|дольше\s+10|свыше\s+10)\s*мин/i.test(norm(i.text||''));});
 var minorMucosalBleeding=mildGumBleeding||active.some(function(i){return i.id==='nosebleed'&&!/(?:более\s+10|дольше\s+10|свыше\s+10)\s*мин/i.test(norm(i.text||''));});
 if(h&&h.tier===1&&/коагулопатия/.test(norm(h.tierWhy||''))&&minorMucosalBleeding&&currentGiBlood&&!majorHematBleeding){h.tier=2;h.tierWhy='Сомнительная гематология: кровь из ЖКТ оценивается по гастроэнтерологии; краткие или неуточнённые носовые/десневые кровотечения сами по себе не повышают степень выше P2';}
 var endo=result.directions.filter(function(d){return d.id==='endo';})[0];
 var stressExplainedGonadal=allItems.some(function(i){var t=norm(i.text||'');return !i.family&&i.id==='hypogonad'&&/снижен[а-яё]*\s+либид|либид[а-яё]*/.test(t)&&/утренн[а-яё]*[^.;·]{0,40}эрекц/.test(t)&&/стресс|нервн|тревог/.test(t)&&/плох[а-яё]*\s+сн[а-яё]*|недосып|плохо\s+сплю/.test(t);});
 if(endo&&stressExplainedGonadal){var gonadalProfile=(endo.complexes||[]).filter(function(c){return c.def&&c.def.id==='E_gonad'&&c.tier===1;});gonadalProfile.forEach(function(c){c.tier=2;c.tierWhy='Снижение либидо и утренних эрекций клиент связывает со стрессом и плохим сном; профиль остаётся сомнительным';});if(gonadalProfile.length&&!(endo.complexes||[]).some(function(c){return c.tier===1;})){endo.tier=2;endo.tierWhy='Сомнительное эндокринологическое направление: признаки половой функции объяснены стрессом и недосыпом';}}
 var screenEyePain=allItems.some(function(i){return !i.family&&['eye_pain','eyelid'].indexOf(i.id)>=0&&/(?:компьютер|за\s+экраном)/i.test(i.text||'')&&/(?:крайне\s+редк|очень\s+редк|реже\s+1\s+раза)/i.test(i.text||'')&&/(?:перерыв|отдых)/i.test(i.text||'');});
 var normalVisionCheck=allItems.some(function(i){return !i.family&&i.id==='vision_check'&&/(?:идеал|всё\s+норм|все\s+норм|нормальн)/i.test(i.text||'');});
 var mildPtosis=allItems.some(function(i){return !i.family&&['eyelid','vision'].indexOf(i.id)>=0&&/(?:сильно\s+не\s+опущ|не\s+сильно\s+опущ|немного|слегка)/i.test(i.text||'');});
 var noSeriousEyeSignal=!allItems.some(function(i){return !i.family&&['floaters','retinal_detachment','sudden_vision_loss','eye_trauma'].indexOf(i.id)>=0&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep;});
 var eyeDirection=result.directions.filter(function(d){return d.id==='ophth';})[0];
 if(eyeDirection&&screenEyePain&&normalVisionCheck&&mildPtosis&&noSeriousEyeSignal&&!(eyeDirection.named||[]).length){eyeDirection.tier=3;eyeDirection.tierWhy='Стойкое офтальмологическое основание не подтверждено: редкая боль проходит после перерыва от экрана, зрение на проверках нормальное, птоз описан как небольшой';eyeDirection.tests=[];eyeDirection.tests2=[];eyeDirection.testLines=false;(eyeDirection.complexes||[]).forEach(function(c){c.tier=3;c.tests=[];c.tests2=[];c.tierWhy=eyeDirection.tierWhy;});if(!result.questions.some(function(q){return q.key==='eye-screen-strain-context';}))result.questions.push({type:'Уточнение',key:'eye-screen-strain-context',text:'Уточнить, возникают ли покраснение, слезотечение и боль вне длительной работы за экраном, как часто они появляются и мешает ли асимметрия века зрению. Уточнить у клиента и оценить значимость.'});}
 var remoteReflexSyncope=[].concat.apply([],result.blocks.map(function(b){return b.items;})).some(function(i){return i.agreed&&i.agreed.id==='remote-reflex-syncope';}),briefPleuriticPain=active.some(function(i){return i.id==='chest_pain'&&/(?:усилива[а-яё]*\s+при\s+дыхани|секунд[а-яё]*|буквально\s+секунд)/i.test(i.text||'');}),explainedExertionalDyspnea=active.some(function(i){return i.id==='dyspnea'&&/(?:мало\s+спорт|курен|низк[а-яё]*\s+физическ[а-яё]*\s+активност)/i.test(i.text||'');}),transientFacialEdema=active.some(function(i){return i.id==='edema'&&/лиц[а-яё]*/i.test(i.text||'')&&/симметр/i.test(i.text||'')&&/(?:уменьша[а-яё]*\s+за\s+ночь|проход[а-яё]*\s+за\s+ночь)/i.test(i.text||'');}),cardio=result.directions.filter(function(d){return d.id==='cardio';})[0];
 if(remoteReflexSyncope&&briefPleuriticPain&&explainedExertionalDyspnea&&transientFacialEdema&&cardio&&cardio.tier===1&&!(cardio.named||[]).some(function(n){return n.tier===1;})){cardio.tier=2;cardio.tierWhy='Сомнительная кардиология: старые обмороки имели рефлекторный триггер; остальные симптомы описаны как редкие, краткие или проходящие. Оценивать их отдельно, не повышая направление выше P2';(cardio.profile||[]).forEach(function(p){if(p.tier===1){p.tier=2;p.why=cardio.tierWhy;}});(cardio.complexes||[]).forEach(function(c){if(c.tier===1){c.tier=2;c.tierWhy=cardio.tierWhy;}});var independentPalpitations=active.some(function(i){return i.id==='palp'&&i.block==='cardio'&&Core.evidenceState(i).current;});if(!independentPalpitations){cardio.tests=Core.nosoTests((cardio.tests||[]).filter(function(s){return !/холтер|ортостатическ|тилт-тест/i.test(s);}));cardio.tests2=Core.nosoTests((cardio.tests2||[]).filter(function(s){return !/холтер|ортостатическ|тилт-тест/i.test(s);}));}}
}
// Один и тот же признак может участвовать в нескольких профилях. Ограничения
// относятся к конкретным процедурам, а не ко всем исследованиям органов.
function studyOwner(study,source){
 if(/(?:^|[ (])неврологическая\s+панель(?:$|[ )])/i.test(study))return 'neuro';
 if(/(?:^|[ (])кардиологическая\s+панель(?:$|[ )])/i.test(study))return 'cardio';
 var t=String(study).replace(/\s+/g,' ').trim();
 if(/^(?:холтер|холтеровск[а-яё]*\s+(?:монитор|экг)|(?:(?:суточн[а-яё]*|амбулаторн[а-яё]*|длительн[а-яё]*)\s+)?мониторир[а-яё]*\s+(?:ЭКГ|АД(?![а-яё])|артериального давления)|СМАД(?![а-яё])|(?:ЭКГ|электрокардиографи[яию])(?![а-яёa-z])|тилт[- ]тест)/i.test(t))return 'cardio';
 if(/^(?:осмотр|консультация)\s+(?:психиатра|нарколога)(?![а-яё])/i.test(t))return 'psych';
 if(/^(?:осмотр|консультация)\s+невролога(?![а-яё])/i.test(t))return 'neuro';
 if(/^(?:ЭНМГ|ЭМГ|электронейромиография|электромиография|игольчатая ЭМГ)(?![а-яё])/i.test(t)){
  // В этих двух профилях исследование имеет собственное основание.
  if((source==='ophth'&&/лицевого нерва/i.test(t))||(source==='rheum'&&/^(?:игольчатая )?ЭМГ(?:$|\s|\()/i.test(t)))return source;
  return 'neuro';
 }
 return null;
}
function studyBelongs(id,study){
 var owner=studyOwner(study,id);
 return !owner||owner===id;
}
function specialtyStudyRouting(result,Core){
 var cardiac=result.directions.filter(function(d){return d.id==='cardio';})[0];if(!cardiac)return;
 function belongs(study){return studyOwner(study)==='cardio';}
 result.directions.forEach(function(d){if(d.id!=='neuro')return;var first=[],second=[];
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
function radiculopathyNeuroRouting(result,Core,KB){
 var ortho=result.directions.filter(function(d){return d.id==='ortho';})[0];if(!ortho)return;
 var radicularProfile=(ortho.profile||[]).filter(function(p){return p.tier===1&&/(?:корешков|радикулопат)/i.test(p.name||'');})[0];if(!radicularProfile)return;
 var members=ortho.members||[];
 var explicitRadiculopathy=members.some(function(m){var it=m.it;return it&&it.id==='dx_disc'&&/(?:радикулопат|корешков[а-яё]*\s+синдром)/i.test(it.text||'');});
 var linkedRadiation=members.some(function(m){var it=m.it;return it&&['syn_dx_disc','dx_disc'].indexOf(it.id)>=0&&/(?:ирради|распростран[а-яё]*\s+(?:в|по)|отда[её]т\s+(?:в|по)|цервикобрах)/i.test(it.text||'');});
 if(!explicitRadiculopathy||!linkedRadiation)return;
 var neuro=result.directions.filter(function(d){return d.id==='neuro';})[0];
 var reason='Врачебная запись указывает радикулопатию, и в анкете описана связанная иррадиация; учитывать перспективную неврологию вместе с ортопедией';
 if(!neuro){neuro={id:'neuro',title:KB.DIRECTIONS.neuro,tier:1,score:36,tierWhy:reason,complexes:[],members:[],profile:[],rbProfile:[],tests:[],tests2:[],named:[],studyRules:[],testLines:false};result.directions.push(neuro);if(result.funnel)result.funnel.directions=(result.funnel.directions||0)+1;}
 neuro.tier=1;neuro.score=Math.max(neuro.score||0,36);neuro.tierWhy=reason;
 var noso=KB.NOSO['остеохондроз с корешковым синдромом']||KB.NOSO.радикулопатия||{},first=Core.nosoTests(noso.tests||[]);
 neuro.tests=Core.nosoTests((neuro.tests||[]).concat(first));neuro.testLines=true;
 var radMembers=members.filter(function(m){return m.it&&['dx_disc','syn_dx_disc','lbp','neck_pain','numb','paresis','weak_muscle'].indexOf(m.it.id)>=0;});
 var profileName='радикулопатия';if(!(neuro.profile||[]).some(function(p){return p.name===profileName;})){neuro.profile=neuro.profile||[];neuro.profile.push({name:profileName,tier:1,score:36,why:reason,typical:['Радикулопатия с иррадиацией'],typIds:['dx_disc','syn_dx_disc'],tests:first,tests2:[]});}
 if(!(neuro.complexes||[]).some(function(c){return c.def&&c.def.id==='N_radiculopathy_from_ortho';})){
  var def={id:'N_radiculopathy_from_ortho',dir:'neuro',title:'Радикулопатия с иррадиацией',hyp:['радикулопатия'],tests:first,tests2:[],q:[]};
  var complex={def:def,hyp:['радикулопатия'],tier:1,tierWhy:reason,score:36,members:radMembers,tests:first,tests2:[]};neuro.complexes=neuro.complexes||[];neuro.complexes.push(complex);result.complexes=result.complexes||[];result.complexes.push(complex);if(result.funnel)result.funnel.complexes=(result.funnel.complexes||0)+1;
 }
 var assigned=neuro.members||[];radMembers.forEach(function(m){if(!assigned.some(function(x){return x.it===m.it;}))assigned.push(m);});neuro.members=assigned;
 if(first.length)addStudyReason(neuro,radMembers.map(function(m){return m.it;}),first,1,'Врачебная запись о радикулопатии и связанная иррадиирующая боль');
}
function neurologicalStudyRouting(result,Core){
 var neuro=result.directions.filter(function(d){return d.id==='neuro';})[0];if(!neuro)return;
 // Общие снимки остаются у каждого врача со своим основанием. Не переносим
 // ЭМГ при миозите и исследования лицевого нерва при лагофтальме.
 result.directions.forEach(function(d){
  if(d.id!=='ortho')return;
  var first=[],second=[];
  function belongs(study){
   return studyOwner(study,d.id)==='neuro';
  }
  function move(list,line){return (list||[]).filter(function(study){if(!belongs(study))return true;(line===1?first:second).push(study);return false;});}
  d.tests=move(d.tests,1);if(d.tests2)d.tests2=move(d.tests2,2);(d.named||[]).forEach(function(n){n.tests1=move(n.tests1,1);n.tests2=move(n.tests2,2);});
  if(!first.length&&!second.length)return;
  (d.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(function(study){return !belongs(study);});});
  neuro.tests=Core.nosoTests((neuro.tests||[]).concat(first));neuro.tests2=Core.nosoTests((neuro.tests2||[]).concat(second));neuro.testLines=true;
  var items=(d.members||[]).map(function(m){return m.it;}).filter(function(it){return ['dx_disc','lbp','neck_pain','numb','paresis','weak_muscle'].indexOf(it.id)>=0;});
  if(first.length)addStudyReason(neuro,items,first,1,'Неврологическое обследование корешковых / нервно-мышечных жалоб');if(second.length)addStudyReason(neuro,items,second,2,'Дополнительное неврологическое обследование');
 });
}
// Final output policy: preserve indications and normalize only the studies actually prescribed.
function natriureticIndication(direction){
 if(direction.id!=='cardio')return {allowed:false,reason:'Исследование относится к кардиологической оценке',items:[]};
 var own=(direction.members||[]).map(function(mm){return mm.it;}).filter(function(it){return !it.family&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 function text(it){return (it.units||[]).length?it.units.map(function(u){return episodeBindings.unitTexts(u,'cardio').join(' ');}).join(' · '):it.text||'';}
 var negative=false,positive=[],orthopnea=[],dyspnea=[],edema=[],negativeSpans=[],negativeUnits=[];
 function failureSpans(it){return [].concat.apply([],(it.units||[]).map(function(unit){return unit.spans||[];})).filter(function(span){return /сердечн[а-яё]*\s+недостаточност|(?:^|[^а-яёa-z])хсн(?![а-яёa-z])/i.test(span.text);});}
 own.forEach(function(it){
  var value=text(it).replace(/[·]/g,' ').replace(/\s+/g,' '),localNegative=false,localPositive=false,re=/(?:сердечн[а-яё]*\s+недостаточност[а-яё]*|(?:^|[^а-яёa-z])хсн(?![а-яёa-z]))/gi,m;
  while((m=re.exec(value))){
   var before=value.slice(Math.max(0,m.index-65),m.index),after=value.slice(m.index+m[0].length,m.index+m[0].length+55);
   if(/(?:без(?:\s*\([^)]*\))?(?:\s+признаков)?|нет(?:\s+признаков)?|не\s+выявлен[а-яё]*|не\s+подтвердил[а-яё]*|отриц[а-яё]*)\s*$/i.test(before)||/^\s*(?:нет|не\s+(?:выявлен|подтвержд)|исключен)/i.test(after)){negative=true;localNegative=true;}
   else {localPositive=true;if(positive.indexOf(it)<0)positive.push(it);}
  }
  if(localNegative&&!localPositive){negativeSpans=negativeSpans.concat(failureSpans(it));(it.units||[]).forEach(function(unit){var quote=unit.t.join(' ').replace(/\s+/g,' ').trim();if(/сердечн[а-яё]*\s+недостаточност|хсн/i.test(quote))negativeUnits.push({section:unit.sourceSection,quote:quote});});}
  if(/одышк[а-яё]*[^.;·]{0,35}л[её]жа|(?:ночью[^.;·]{0,30}задыха|задыха[^.;·]{0,30}ночью)|сплю\s+(?:полусидя|сидя|на\s+нескольк[а-яё]*\s+подушк)|не\s+могу\s+лежать[^.;·]{0,35}(?:одышк|дыш|воздух)/i.test(value))orthopnea.push(it);
  if(['dyspnea','dysp_insp','dysp_exp'].indexOf(it.id)>=0)dyspnea.push(it);
  if(it.id==='edema'&&!/аллерг|крапив|зуд|укуса|контакт|в\s+области\s+паха/i.test(value)&&/нижн[а-яё]*\s+конечност|ног|голен|лодыж|стоп|симметричн|анасарк/i.test(value))edema.push(it);
 });
 positive=positive.filter(function(it){var spans=failureSpans(it);if(spans.length)return spans.some(function(span){return !negativeSpans.some(function(other){return span.source.sourceSection===other.source.sourceSection&&span.source.start<other.source.end&&other.source.start<span.source.end;});});
  // Some imported line fragments have no character spans. Link only an identical
  // fragment in this source section to its enclosing explicitly negative assertion.
  var units=(it.units||[]).filter(function(unit){return /сердечн[а-яё]*\s+недостаточност|хсн/i.test(unit.t.join(' '));});
  return !units.length||units.some(function(unit){var quote=unit.t.join(' ').replace(/\s+/g,' ').trim();return !negativeUnits.some(function(other){return other.section===unit.sourceSection&&other.quote===quote;});});
 });
 if(positive.length)return {allowed:true,reason:'Собственное указание на сердечную недостаточность',items:positive};
 if(orthopnea.length)return {allowed:true,reason:'Ортопноэ или ночные приступы одышки',items:orthopnea};
 if(!negative&&dyspnea.length&&edema.length)return {allowed:true,reason:'Сочетание одышки и отёков в кардиологической картине',items:dyspnea.concat(edema)};
 return {allowed:false,reason:negative?'В тексте указано отсутствие сердечной недостаточности; самостоятельных специфических признаков не найдено':'Нет самостоятельного основания для оценки сердечной недостаточности',items:[]};
}
function withoutInflammatoryMarkers(study){
 var marker=/(?:высокочувствительн[а-яё]*\s+)?(?:СОЭ|СРЭ|СРБ|CRP|ESR)(?![а-яёa-z])(?:\s*\([^)]*\))?|(?:высокочувствительн[а-яё]*\s+)?с[-\s]?реактивн[а-яё]*\s+бел(?:ок|к)[а-яё]*|скорост[а-яё]*\s+оседани[а-яё]*\s+эритроцит[а-яё]*/gi;
 // Разделитель «/» может задавать варианты одного назначения. Переписывать
 // его в запятую допустимо только при реальном удалении маркера из панели.
 if(!marker.test(study))return study;
 var value=String(study).replace(marker,'').replace(/\s+(?:с|и|на)\s*(?=[,;+\/]|$)/gi,'').replace(/(?:[,;+\/]\s*)+/g,', ').replace(/^[\s,;+\/]+|[\s,;+\/]+$/g,'').replace(/\(\s*\)/g,'').replace(/\s+/g,' ').trim();
 return /^(?:(?:анализ|исследование|определение)(?:\s+крови)?(?:\s+на)?\s*)?$/i.test(value)?'':value;
}
function recommendationPolicy(result,Core){
 var forbidden=/химико[-\s]?токсиколог|(?:^|[^а-яё])хти(?:$|[^а-яё])|ларингоскоп|(?:^|[^a-zа-яё])ipss(?![a-zа-яё])|пикфлоу|peak[-\s]*flow|манометри[а-яё]*(?:\s+высок[а-яё]*\s+разрешени[а-яё]*)?\s+пищевод|пищеводн[а-яё]*\s+манометри|эзофаг[а-яё]*[-\s]*манометри/i;
 var sources=[].concat.apply([],result.blocks.map(function(b){return b.items;}));
 var peptide=/(?:NT[- ]?proBNP|(?:^|[^a-z])BNP(?:$|[^a-z])|натрийуретическ)/i;
 function allowed(list,direction,line,explicitTexts,recordIds){
  var out=[];
  (list||[]).forEach(function(study){
   if(!studyBelongs(direction.id,study)||forbidden.test(study)||/(?:ортостатическ[а-яё]*\s+проб|тилт[-\s]?тест)/i.test(study))return;
   var value=study;
   value=value.replace(/(?:передняя\s+риноскопия\s*\/\s*)?эндоскопи[а-яё]*\s+(?:полости\s+)?носа/gi,function(m){return /риноскоп/i.test(m)?'передняя риноскопия':'';});
   if(/бронхоскоп/i.test(value))return;
   if(/^(?:бактериологическ[а-яё]*\s+)?посев[а-яё]*\s+мокрот/i.test(value))return;
   if(/мокрот/i.test(value))value=value.replace(/(?:бактериологическ[а-яё]*\s+)?посев[а-яё]*\s+мокрот[а-яё]*/gi,'').replace(/[,;]\s*посев(?:$|[,;])/gi,'');
   if(direction.id==='ortho')value=value.replace(/(?:ОАК|общий\s+(?:клинический\s+)?анализ\s+крови|клинический\s+анализ\s+крови)(?:\s*\([^)]*\))?(?:\s+с\s+лейкоцитарной\s+формулой(?:\s+и\s+тромбоцитами)?)?/gi,'');
   value=value.replace(/^[\s,;\/]+|[\s,;\/]+$/g,'').replace(/(?:[,;]\s*){2,}/g,', ').trim();
   // Keep explicitly configured GI inflammatory-marker studies; blanket removal hid
   // the bowel-complex CRP and profile-owned GI markers at final output time.
   value=direction.id==='rheum'||direction.id==='gastro'?value:withoutInflammatoryMarkers(value);
   if(!value||peptide.test(value)&&!natriureticIndication(direction).allowed)return;
   out=out.concat(studyAnatomy.expand(value,direction,line,explicitTexts,recordIds,sources,study));
  });
  return Core.nosoTests(studyAnatomy.dedupe(out)).map(function(t){return /^(?:холтер(?:[- ]экг)?|суточное\s+мониторирование\s+ЭКГ(?:\s*\(Холтер(?:\s+ЭКГ)?\))?)$/i.test(t)?'суточное мониторирование ЭКГ(Холтер ЭКГ)':t;});
 }
 (result.complexes||[]).forEach(function(c){var direction=result.directions.filter(function(d){return d.id===c.def.dir;})[0]||{id:c.def.dir,members:c.members||[]};var records=(c.members||[]).map(function(mm){return mm.it.recordId;}).filter(Boolean);c.tests=allowed(c.tests,direction,1,null,records);if(c.tests2)c.tests2=allowed(c.tests2,direction,2,null,records);if(c.def)c.def=Object.assign({},c.def,{tests:allowed(c.def.tests,direction,1,null,records),tests2:allowed(c.def.tests2,direction,2,null,records)});});
 result.directions.forEach(function(d){
  d.tests=allowed(d.tests,d,1);if(d.tests2)d.tests2=allowed(d.tests2,d,2);
  (d.named||[]).forEach(function(n){n.tests1=allowed(n.tests1,d,1,n.texts);n.tests2=allowed(n.tests2,d,2,n.texts);});
  (d.studyRules||[]).forEach(function(rule){rule.studies=allowed(rule.studies,d,rule.line,null,rule.records);});
  var indication=natriureticIndication(d);d.natriureticPolicy={allowed:indication.allowed,reason:indication.reason,records:indication.items.map(function(it){return it.recordId;}).filter(Boolean)};
  [1,2].forEach(function(line){var studies=(line===1?d.tests||[]:d.tests2||[]).concat([].concat.apply([],(d.named||[]).map(function(n){return line===1?n.tests1||[]:n.tests2||[];}))).filter(function(t){return peptide.test(t);});if(studies.length)addStudyReason(d,indication.items,studies,line,indication.reason);});
 });
 var related=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(it){return !it.family&&it.id==='substance'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var psych=result.directions.filter(function(d){return d.id==='psych';})[0];
 if(psych&&related.length){var named=[].concat.apply([],(psych.named||[]).map(function(n){return n.tests1||[];})),visit='осмотр нарколога';if(Core.nosoTests(named.concat([visit])).length>Core.nosoTests(named).length)psych.tests=Core.nosoTests((psych.tests||[]).concat(visit));addStudyReason(psych,related,[visit],1,'Указано употребление психоактивных веществ / зависимость');}
}
function addAllergyNoExacerbationsQuestion(result,KB){
 var ranges=KB&&KB.questionRanges||[],noExacerbations=ranges.some(function(entry){var r=entry.row||entry;return /обострен/i.test(entry.questionText||r.questionText||'')&&/^(?:нет(?:у)?|не\s+было|ни\s+разу|0)$/i.test(norm(r.text||'').trim());}),diagnosedWhen=ranges.filter(function(entry){var r=entry.row||entry;return /когда\s+было\s+установлено\s+заболевание/i.test(entry.questionText||r.questionText||'')&&norm(r.block||'')==='аллергология'&&String(r.text||'').trim();})[0];
 if(!noExacerbations)return;
 var block=(result.blocks||[]).filter(function(b){return b.id==='allergy'||b.title==='Аллергология';})[0];if(!block)return;
 var symptoms=(block.items||[]).filter(function(i){return !i.family&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep&&['allergy','skin_irrit','eye_tearing','nasal_disch','dyspnea','cough','wheeze','chest_tight','edema','itch'].indexOf(i.id)>=0;});
 if(!symptoms.length||result.questions.some(function(q){return q.key==='allergy-no-exacerbations-currentness';}))return;
 var when=diagnosedWhen&&String((diagnosedWhen.row||diagnosedWhen).text||'').trim();
 result.questions.push({type:'Актуальность',key:'allergy-no-exacerbations-currentness',ref:{block:'allergy',item:symptoms[0].id},text:(when?'Для аллергического заболевания указано время установления: «'+when+'». ':'')+'Обострения отрицаются, но отдельно перечислены проявления аллергии. Уточнить, какие из них сохраняются сейчас, как часто возникают и с чем связаны; оценивать каждую жалобу отдельно.'});
}
function unquantifiedUrinaryPlan(result,Core){
 var items=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return i.agreed&&i.agreed.id==='unquantified-urinary-hesitancy';}),direction=result.directions.filter(function(d){return d.id==='urol';})[0];
 if(!items.length||!direction)return;
 function diseaseSpecific(study){return /(?:ПСА|ТРУЗИ|урофлоуметр)/i.test(study);}
 direction.tests=Core.nosoTests((direction.tests||[]).filter(function(s){return !diseaseSpecific(s);}).concat('ОАМ'));
 direction.tests2=Core.nosoTests((direction.tests2||[]).filter(function(s){return !diseaseSpecific(s);}));
 (direction.named||[]).forEach(function(n){n.tests1=Core.nosoTests((n.tests1||[]).filter(function(s){return !diseaseSpecific(s);}));n.tests2=Core.nosoTests((n.tests2||[]).filter(function(s){return !diseaseSpecific(s);}));});
 (direction.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(function(s){return !diseaseSpecific(s);});});
 (result.complexes||[]).filter(function(c){return c.def&&c.def.dir==='urol';}).forEach(function(c){c.tests=(c.tests||[]).filter(function(s){return !diseaseSpecific(s);});c.tests2=(c.tests2||[]).filter(function(s){return !diseaseSpecific(s);});});
 addStudyReason(direction,items,['ОАМ'],1,'Минимальная проверка при неописанном затруднении мочеиспускания');direction.testLines=true;
}
function unquantifiedWeightLossPlan(result,Core){
 var items=[].concat.apply([],result.blocks.map(function(b){return b.items;})).filter(function(i){return i.agreed&&i.agreed.id==='unquantified-weight-loss-endo';}),direction=result.directions.filter(function(d){return d.id==='endo';})[0];
 if(!items.length||!direction||direction.tier!==2)return;
 function removeThyroidUltrasound(study){return !/УЗИ\s+щитовидн[а-яё]*\s+желез/i.test(study);}
 direction.tests=Core.nosoTests((direction.tests||[]).filter(removeThyroidUltrasound).concat(['ТТГ, свободный Т4']));
 direction.tests2=Core.nosoTests((direction.tests2||[]).filter(removeThyroidUltrasound));
 (direction.named||[]).forEach(function(n){n.tests1=Core.nosoTests((n.tests1||[]).filter(removeThyroidUltrasound));n.tests2=Core.nosoTests((n.tests2||[]).filter(removeThyroidUltrasound));});
 (direction.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(removeThyroidUltrasound);});
 (result.complexes||[]).filter(function(c){return c.def&&c.def.dir==='endo';}).forEach(function(c){c.tests=(c.tests||[]).filter(removeThyroidUltrasound);c.tests2=(c.tests2||[]).filter(removeThyroidUltrasound);});
 addStudyReason(direction,items,['ТТГ, свободный Т4'],1,'Базовая проверка при снижении веса неуточнённой величины');direction.testLines=true;
}
function enrich(result,Core,KB){existingScales(result,KB);examinationRouting(result,Core,KB);specialtyStudyRouting(result,Core);radiculopathyNeuroRouting(result,Core,KB);neurologicalStudyRouting(result,Core);recommendationPolicy(result,Core);
 var allForClinicalLimits=[].concat.apply([],result.blocks.map(function(b){return b.items;}));
 var historicalStructuralFindings=allForClinicalLimits.filter(function(it){return !it.family&&it.id==='dx_heart'&&it.agreed&&it.agreed.id==='historical-unverified-mvp-needs-basic-review'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 if(historicalStructuralFindings.length){var basicCardiacReview=result.directions.filter(function(d){return d.id==='cardio';})[0];if(!basicCardiacReview){basicCardiacReview={id:'cardio',title:KB.DIRECTIONS.cardio,tier:2,score:0,tierWhy:'Давняя неподтверждённая находка на УЗИ требует базовой проверки и уточнения заключения',complexes:[],members:[],rbProfile:[],tests:[],tests2:[],named:[]};result.directions.push(basicCardiacReview);}else if(basicCardiacReview.tier>2){basicCardiacReview.tier=2;basicCardiacReview.tierWhy='Давняя неподтверждённая находка на УЗИ требует базовой проверки и уточнения заключения';}var structuralCoreTests=['ЭКГ в 12 отведениях','ЭхоКГ'];basicCardiacReview.tests=Core.nosoTests((basicCardiacReview.tests||[]).concat(structuralCoreTests));basicCardiacReview.testLines=true;addStudyReason(basicCardiacReview,historicalStructuralFindings,structuralCoreTests,1,'Уточнение давней неподтверждённой находки клапана/хорды');var advancedStructuralTests=/(?:чреспищеводн[а-яё]*\s+эхо|мрт\s+сердц|холтер)/i;basicCardiacReview.tests=(basicCardiacReview.tests||[]).filter(function(test){return !advancedStructuralTests.test(test);});basicCardiacReview.tests2=(basicCardiacReview.tests2||[]).filter(function(test){return !advancedStructuralTests.test(test);});(basicCardiacReview.named||[]).forEach(function(n){if(/структурн[а-яё]*\s+патолог[а-яё]*\s+сердц|порок[а-яё]*\s+сердц|пролапс/i.test(n.name||'')){n.tests1=Core.nosoTests((n.tests1||[]).filter(function(test){return !advancedStructuralTests.test(test);}).concat(structuralCoreTests));n.tests2=(n.tests2||[]).filter(function(test){return !advancedStructuralTests.test(test);});}});}
 // A documented concussion is historical by itself, but with a current
 // neurological complaint it warrants a prospective assessment of sequelae.
 // Apply after S1/S2 and direction formation: the generic history filter must
 // continue to exclude an isolated old injury, while this active combination
 // elevates the specialty without relabeling the past injury as a current dx.
 var documentedConcussionItems=allForClinicalLimits.filter(function(it){return !it.family&&it.id==='ac_concuss'&&/(?:\bS06\.0\d?\b|выписк[а-яё]*\s+эпикриз|заключительн[а-яё]*\s+клиническ[а-яё]*\s+диагноз)/i.test(norm(it.text||''))&&/(?:сотрясени[а-яё]*\s+головн[а-яё]*\s+мозг|\bзчмт\b|\bS06\.0\d?\b)/i.test(norm(it.text||''));});
 var currentNeuroAfterDocumentedConcussion=allForClinicalLimits.some(function(it){if(it.family||['headache','numb','weak_muscle','memory','n_seiz'].indexOf(it.id)<0)return false;var state=Core.evidenceState(it);return state.current&&!state.resolved&&state.s1.keep&&state.s2.keep;});
 if(documentedConcussionItems.length&&currentNeuroAfterDocumentedConcussion){var concussionDirection=result.directions.filter(function(d){return d.id==='neuro';})[0];if(concussionDirection&&concussionDirection.tier>1){concussionDirection.tier=1;concussionDirection.tierWhy='Документированная ЧМТ/сотрясение сочетается с сохраняющейся неврологической жалобой; нужна перспективная оценка последствий';concussionDirection.agreedBasis=(concussionDirection.agreedBasis||[]).concat({ruleId:'documented-concussion-with-current-neurological-symptoms',why:concussionDirection.tierWhy,tier:1,subject:'patient'});}}
 var posturalPhotopsiaItems=allForClinicalLimits.filter(function(it){return !it.family&&it.agreed&&it.agreed.id==='postural-photopsia-needs-eye-assessment'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var independentOcularRedFlag=allForClinicalLimits.some(function(it){if(it.family||!it.s1||!it.s1.keep||!it.s2||!it.s2.keep)return false;var t=norm(it.text||'');if(['floaters','scotoma','dxn33','dxn34','curtain'].indexOf(it.id)>=0)return true;if(it.id==='vision')return /(?:внезапн[а-яё]*|резк[а-яё]*|стойк[а-яё]*|постоянн[а-яё]*)[^.;·]{0,45}(?:сниж|ухудш|потер|пропада)[а-яё]*\s+(?:острот[а-яё]*\s+)?зрен|(?:сниж|ухудш|потер)[а-яё]*\s+(?:острот[а-яё]*\s+)?зрен[^.;·]{0,45}(?:внезапн|резк|стойк|постоянн)/i.test(t);if(it.id==='eye_pain')return !(/(?:при\s+сильн[а-яё]*\s+головн[а-яё]*\s+бол|на\s+фоне\s+головн[а-яё]*\s+бол)/i.test(t)||(allForClinicalLimits.some(function(other){return other.id==='headache'&&/(?:при\s+сильн[а-яё]*\s+головн[а-яё]*\s+бол|при\s+сильн[а-яё]*\s+бол)/i.test(norm(other.text||''));})&&/(?:глазниц|глаз[а-яё]*)/i.test(t)));return false;});
 var posturalEyeDirection=result.directions.filter(function(d){return d.id==='ophth';})[0];
 if(posturalPhotopsiaItems.length&&posturalEyeDirection&&!independentOcularRedFlag){posturalEyeDirection.tier=2;posturalEyeDirection.tierWhy='Вспышки возникают при резком вставании; без отдельного стойкого зрительного дефицита оставить сомнительную офтальмологию с осмотром';posturalEyeDirection.tests=Core.nosoTests((posturalEyeDirection.tests||[]).concat(['осмотр офтальмолога']));posturalEyeDirection.testLines=true;addStudyReason(posturalEyeDirection,posturalPhotopsiaItems,['осмотр офтальмолога'],1,'Вспышки возникают при резком изменении положения тела');(posturalEyeDirection.profile||[]).forEach(function(p){if(p.tier===1){p.tier=2;p.why=posturalEyeDirection.tierWhy;}});(posturalEyeDirection.complexes||[]).forEach(function(c){if(c.tier===1){c.tier=2;c.tierWhy=posturalEyeDirection.tierWhy;}});}
 var objectiveReducedAcuity=allForClinicalLimits.some(function(check){if(check.family||check.id!=='vision_check')return false;var t=norm(check.text||''),m=t.match(/острот[а-яё]*[^.;\n]{0,70}?((?:[1-9]?\d)|100)\s*%/i);return !!m&&Number(m[1])<100;});
 var activeVisionComplaint=allForClinicalLimits.some(function(it){return !it.family&&it.id==='vision'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
 var objectivelyReducedVisionDirection=result.directions.filter(function(d){return d.id==='ophth';})[0];
 if(objectiveReducedAcuity&&activeVisionComplaint&&objectivelyReducedVisionDirection){var acuityWhy='Текущее снижение зрения подтверждено результатом проверки остроты зрения ниже 100%; требуется перспективная офтальмологическая оценка';objectivelyReducedVisionDirection.tier=1;objectivelyReducedVisionDirection.tierWhy=acuityWhy;(objectivelyReducedVisionDirection.profile||[]).forEach(function(p){if(p.name==='миопия и другие нарушения рефракции'&&p.tier>1){p.tier=1;p.why=acuityWhy;}});(objectivelyReducedVisionDirection.rbProfile||[]).forEach(function(p){if(p.name==='миопия и другие нарушения рефракции'&&p.dirTier>1){p.dirTier=1;p.dirWhy=acuityWhy;}});var acuityStudies=['визометрия с коррекцией','осмотр офтальмолога'];objectivelyReducedVisionDirection.tests=Core.nosoTests((objectivelyReducedVisionDirection.tests||[]).concat(acuityStudies));objectivelyReducedVisionDirection.testLines=true;addStudyReason(objectivelyReducedVisionDirection,allForClinicalLimits.filter(function(it){return !it.family&&['vision','vision_check'].indexOf(it.id)>=0;}),acuityStudies,1,acuityWhy);}
 var retinalAngiopathyItems=allForClinicalLimits.filter(function(it){return !it.family&&it.agreed&&it.agreed.id==='retinal-angiopathy-needs-assessment'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
 var retinalAngiopathyDirection=result.directions.filter(function(d){return d.id==='ophth';})[0];
 if(retinalAngiopathyItems.length&&retinalAngiopathyDirection){if(retinalAngiopathyDirection.tier>2){retinalAngiopathyDirection.tier=2;retinalAngiopathyDirection.tierWhy='Ангиопатия сетчатки в выписке требует офтальмологической оценки';}var retinalExam=['осмотр офтальмолога'];retinalAngiopathyDirection.tests=Core.nosoTests((retinalAngiopathyDirection.tests||[]).concat(retinalExam));retinalAngiopathyDirection.testLines=true;addStudyReason(retinalAngiopathyDirection,retinalAngiopathyItems,retinalExam,1,'Уточнить значение записи «ангиопатия сетчатки» в эпикризе');}
 var activeOliguria=allForClinicalLimits.filter(function(it){return !it.family&&it.id==='oliguria'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
 var measuredOliguria=activeOliguria.filter(function(it){return /(?:менее|меньше|до|<)\s*500\s*мл\s*(?:\/|в\s*)?сут/i.test(norm(it.text||''));});
 if(measuredOliguria.length){var renalDirectionForOliguria=result.directions.filter(function(d){return d.id==='urol';})[0];if(!renalDirectionForOliguria){renalDirectionForOliguria={id:'urol',title:KB.DIRECTIONS.urol,tier:2,score:0,tierWhy:'Указан диурез менее 500 мл/сутки; нужна сомнительная почечная оценка и уточнение фактического объёма',complexes:[],members:[],profile:[],rbProfile:[],tests:[],tests2:[],named:[]};result.directions.push(renalDirectionForOliguria);}else if(renalDirectionForOliguria.tier>2){renalDirectionForOliguria.tier=2;renalDirectionForOliguria.tierWhy='Указан диурез менее 500 мл/сутки; нужна сомнительная почечная оценка и уточнение фактического объёма';}var oliguriaStudies=['ОАМ','креатинин крови, СКФ'];renalDirectionForOliguria.tests=Core.nosoTests((renalDirectionForOliguria.tests||[]).concat(oliguriaStudies));renalDirectionForOliguria.testLines=true;addStudyReason(renalDirectionForOliguria,measuredOliguria,oliguriaStudies,1,'Олигурия менее 500 мл/сутки требует первичной почечной проверки');if(!result.questions.some(function(q){return q.key==='oliguria-volume-confirmation';}))result.questions.push({type:'Уточнение',key:'oliguria-volume-confirmation',ref:{item:'oliguria'},text:'Уточнить, как измерялся объём мочи менее 500 мл за сутки, сколько жидкости выпито за этот период и повторялось ли такое снижение диуреза.'});}
 var renalSupport=allForClinicalLimits.filter(function(it){return !it.family&&['dark_urine','edema','proteinuria','hematuria'].indexOf(it.id)>=0&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
 var objectiveRenalPattern=activeOliguria.length&&renalSupport.length>=2&&renalSupport.some(function(it){return ['dark_urine','proteinuria','hematuria'].indexOf(it.id)>=0;});
 if(objectiveRenalPattern){
  var renalDirection=result.directions.filter(function(d){return d.id==='urol';})[0];
  if(!renalDirection){renalDirection={id:'urol',title:KB.DIRECTIONS.urol,tier:1,score:0,tierWhy:'Олигурия менее 500 мл/сутки сочетается с несколькими текущими почечными признаками',complexes:[],members:[],profile:[],rbProfile:[],tests:[],tests2:[],named:[]};result.directions.push(renalDirection);}
  renalDirection.tier=1;renalDirection.tierWhy='Олигурия менее 500 мл/сутки сочетается с тёмной мочой и отёками; требуется почечная оценка';
  var renalComplex=(KB.COMPLEXES||[]).filter(function(cx){return cx.id==='U_kidney';})[0],renalStudies=renalComplex&&renalComplex.tests||['ОАМ','суточная протеинурия','креатинин крови, СКФ','УЗИ почек'];
  var renalEvidence=activeOliguria.concat(renalSupport),renalProfileName='хронический гломерулонефрит / хроническая болезнь почек',renalProfile=(renalDirection.profile||[]).filter(function(p){return p.name===renalProfileName;})[0];
  if(!renalProfile){renalProfile={name:renalProfileName,tier:1,score:100,why:renalDirection.tierWhy,typical:renalComplex?(renalComplex.members||[]).map(function(m){return m.id;}):[],typIds:renalComplex?(renalComplex.members||[]).map(function(m){return m.id;}):[]};renalDirection.profile=renalDirection.profile||[];renalDirection.profile.push(renalProfile);}else{renalProfile.tier=1;renalProfile.why=renalDirection.tierWhy;}
  if(renalComplex&&!renalDirection.complexes.some(function(c){return c.def&&c.def.id==='U_kidney';})){var renalResultComplex={def:renalComplex,members:renalEvidence.map(function(it){return {it:it};}),blocks:[],ids:[],xref:[],xrefAdded:[],rbCheck:{ok:true,reason:'Сочетание текущей олигурии с несколькими почечными признаками'},hyp:(renalComplex.hyp||[]).slice(),hypDropped:[],routingOnly:false,rb:[],tier:1,tierScore:100,tierWhy:renalDirection.tierWhy,tests:renalStudies.slice()};renalDirection.complexes.push(renalResultComplex);result.complexes.push(renalResultComplex);}
  renalDirection.tests=Core.nosoTests((renalDirection.tests||[]).concat(renalStudies));renalDirection.testLines=true;
  addStudyReason(renalDirection,renalEvidence,renalStudies,1,'Олигурия менее 500 мл/сутки вместе с другими текущими почечными признаками');
 }
 var migraineAuraWeakness=allForClinicalLimits.some(function(it){return !it.family&&it.id==='weakness'&&/(?:половин[а-яё]*\s+(?:лиц|тел)|одн[а-яё]*\s+сторон)/i.test(it.text||'')&&/(?:мигрен[а-яё]*\s+со\s+зрительн[а-яё]*\s+аур|во\s+время\s+головн[а-яё]*\s+бол[а-яё]*[^.;\n]{0,100}слабост)/i.test(it.text||'');});
 var migraineFaceSpeechProfile=allForClinicalLimits.some(function(it){return !it.family&&it.id==='numb'&&/половин[а-яё]*\s+лиц/i.test(norm(it.text||''));})&&allForClinicalLimits.some(function(it){return !it.family&&it.id==='n_absence'&&/несвязанн[а-яё]*\s+реч/i.test(norm(it.text||''));})&&allForClinicalLimits.some(function(it){var h=norm(it.text||'');return !it.family&&it.id==='headache'&&/(?:односторонн|пульсирующ)/i.test(h)&&/(?:свето|фотофоб|шумо|фонофоб)/i.test(h)&&/(?:физическ[а-яё]*\s+нагрузк|более\s+3\s*час|свыше\s+3)/i.test(h);});
 var neuroDirectionForAura=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if((migraineAuraWeakness||migraineFaceSpeechProfile)&&neuroDirectionForAura){var tiaName='преходящие нарушения мозгового кровообращения',tia=KB.NOSO&&KB.NOSO[tiaName],tiaAuraWhy=migraineFaceSpeechProfile?'Мигренеподобная головная боль сочетается с односторонним нарушением чувствительности/силы лица и замеченной окружающими несвязной речью; сосудистый профиль перспективный по решению владельца':'Преходящая односторонняя слабость лица в контексте мигрени с аурой требует перспективной оценки сосудистого профиля по решению владельца';neuroDirectionForAura.tier=1;neuroDirectionForAura.tierWhy=tiaAuraWhy;(neuroDirectionForAura.rbProfile||[]).forEach(function(p){if(p.name===tiaName){p.dirTier=1;p.dirWhy=tiaAuraWhy;if(p.match){p.match.tier=1;p.match.why=tiaAuraWhy;}}});var tiaProfile=(neuroDirectionForAura.profile||[]).filter(function(p){return p.name===tiaName;})[0];if(!tiaProfile){tiaProfile={name:tiaName,tier:1,score:100,why:tiaAuraWhy,typical:(tia&&tia.typical||[]).slice(),typIds:(tia&&tia.typical||[]).slice()};neuroDirectionForAura.profile=neuroDirectionForAura.profile||[];neuroDirectionForAura.profile.push(tiaProfile);}else{tiaProfile.tier=1;tiaProfile.why=tiaAuraWhy;}var vascularEvidence=allForClinicalLimits.filter(function(it){return !it.family&&['numb','weakness','paresis','n_absence'].indexOf(it.id)>=0&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});if(tia){var vascularFirst=tia.tests||[],vascularSecond=tia.tests2||[],testsBase=neuroDirectionForAura.tests||[];if(vascularFirst.some(function(study){return /диффузионно-взвешенн/i.test(study);}))testsBase=testsBase.filter(function(study){return !/^МРТ головного мозга$/i.test(study);});neuroDirectionForAura.tests=Core.nosoTests(testsBase.concat(vascularFirst));neuroDirectionForAura.tests2=Core.nosoTests((neuroDirectionForAura.tests2||[]).concat(vascularSecond));if(vascularFirst.length)addStudyReason(neuroDirectionForAura,vascularEvidence,vascularFirst,1,tiaAuraWhy);if(vascularSecond.length)addStudyReason(neuroDirectionForAura,vascularEvidence,vascularSecond,2,tiaAuraWhy);neuroDirectionForAura.studyEvidence=(neuroDirectionForAura.studyEvidence||[]).filter(function(e){return e.study!=='МРТ головного мозга';});neuroDirectionForAura.testLines=true;}}
 var varicoceleFinding=allForClinicalLimits.filter(function(it){return !it.family&&it.agreed&&it.agreed.id==='48-varicocele';})[0];
 var urologyDirection=result.directions.filter(function(d){return d.id==='urol';})[0];
 if(varicoceleFinding&&urologyDirection){
  var varicoceleWhy='Названное варикоцеле: перспективная урология независимо от степени и раздела анкеты';
  urologyDirection.tier=1;urologyDirection.tierWhy=varicoceleWhy;
  (urologyDirection.profile||[]).forEach(function(p){if(/варикоцел/.test(p.name||'')){p.tier=1;p.why=varicoceleWhy;}});
  (urologyDirection.rbProfile||[]).forEach(function(p){if(/варикоцел/.test(p.name||'')){p.dirTier=1;p.dirWhy=varicoceleWhy;}});
 }
 if(urologyDirection){
  // The questionnaire lexicon routes genitourinary concepts under `urin`, while
  // older agreed rules use `urol`. Accept both canonical homes so diagnosis-based
  // imaging constraints are actually applied to those records.
  var currentUrinaryFacts=allForClinicalLimits.filter(function(it){return !it.family&&!it.dupOf&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current&&it.spec&&['urol','urin'].indexOf(it.spec.home)>=0;});
  var prostateRelatedIds=['weak_stream','dysuria','nocturia','polyuria','incont','retention','hesitancy','urinary_frequency'];
  var hasProstateRelatedSymptoms=currentUrinaryFacts.some(function(it){return prostateRelatedIds.indexOf(it.id)>=0;});
  // A pain/mass symptom is not itself a named scrotal diagnosis. The prostate
  // imaging rule is for a named scrotal condition without urinary/prostate facts.
  var hasScrotalDiagnosis=currentUrinaryFacts.some(function(it){return ['num_varico_dx','num_varico_susp','dxn77','dxn102'].indexOf(it.id)>=0;});
  if(hasScrotalDiagnosis&&!hasProstateRelatedSymptoms){
   function withoutProstateImaging(study){return !/(?:ТРУЗИ|трансректальн[а-яё]*\s+УЗИ|УЗИ[^;\n]{0,45}предстательн[а-яё]*\s+желез)/i.test(study);}
   urologyDirection.tests=Core.nosoTests((urologyDirection.tests||[]).filter(withoutProstateImaging));
   urologyDirection.tests2=Core.nosoTests((urologyDirection.tests2||[]).filter(withoutProstateImaging));
   (urologyDirection.named||[]).forEach(function(n){n.tests1=Core.nosoTests((n.tests1||[]).filter(withoutProstateImaging));n.tests2=Core.nosoTests((n.tests2||[]).filter(withoutProstateImaging));});
   (urologyDirection.studyRules||[]).forEach(function(rule){rule.studies=(rule.studies||[]).filter(withoutProstateImaging);});
   urologyDirection.studyEvidence=(urologyDirection.studyEvidence||[]).filter(function(e){return withoutProstateImaging(e.study||'');});
  }
 }
 var cardioDirection=result.directions.filter(function(d){return d.id==='cardio';})[0];
 var pendingChildHeartItems=allForClinicalLimits.filter(function(it){return !it.family&&it.agreed&&it.agreed.id==='childhood-heart-defect-records-pending';});
 if(!cardioDirection&&pendingChildHeartItems.length){cardioDirection={id:'cardio',title:KB.DIRECTIONS.cardio,tier:2,score:0,tierWhy:'Детский врождённый порок описан как закрывшийся, но подтверждающие документы ожидаются',complexes:[],members:[],profile:[],rbProfile:[],tests:[],tests2:[],named:[],studyRules:[]};result.directions.push(cardioDirection);}
 if(cardioDirection){
  if(pendingChildHeartItems.length){if(cardioDirection.tier>2)cardioDirection.tier=2;var echo='ЭхоКГ (с допплером)';cardioDirection.tests=Core.nosoTests((cardioDirection.tests||[]).concat(echo));cardioDirection.testLines=true;addStudyReason(cardioDirection,pendingChildHeartItems,[echo],1,'Уточнить статус врождённого порока сердца, о закрытии которого сообщает клиент');}
  var structural=(cardioDirection.rbProfile||[]).filter(function(p){return p.name==='структурная патология сердца'&&p.dirTier===1;})[0];
  function cardiacAnchor(mm){return mm.block==='Кардиология'&&['syncope','orthopnea','murmur','chest_pain','dx_heart','dx_arrhythmia','bp'].indexOf(mm.it.id)>=0;}
  function transientFacialEdema(mm){return mm.it.id==='edema'&&/отек[а-яё]*\s+на\s+лице/i.test(mm.it.text||'')&&/быстро\s+(?:появля[а-яё]*|исчеза[а-яё]*|проход[а-яё]*)/i.test(mm.it.text||'');}
  var namedHeartDisease=(cardioDirection.named||[]).some(function(n){return n.tier===1;});
  var hasCardiacAnchor=(cardioDirection.members||[]).some(cardiacAnchor)||allForClinicalLimits.some(function(it){return !it.family&&['dx_heart','dx_arrhythmia','murmur','syncope','orthopnea'].indexOf(it.id)>=0&&Core.evidenceState(it).current;});
  var genericCrossSource=structural&&(structural.typItems||[]).length>0&&(structural.typItems||[]).every(function(mm){return mm.it.id==='edema'&&transientFacialEdema(mm)||['dyspnea','chest_pain'].indexOf(mm.it.id)>=0&&mm.block!=='Кардиология';});
  if(structural&&genericCrossSource&&!namedHeartDisease&&!hasCardiacAnchor){
   structural.dirTier=2;structural.dirWhy='Структурная сердечная гипотеза набрана из одышки/дискомфорта в лёгочном блоке и быстро проходящего отёка лица; без отдельного кардиологического основания — не выше сомнительного';
   if(structural.match){structural.match.tier=2;structural.match.why=structural.dirWhy;}
   (cardioDirection.profile||[]).forEach(function(p){if(p.name===structural.name&&p.tier===1){p.tier=2;p.why=structural.dirWhy;}});
   var remainingCardiacTiers=(cardioDirection.rbProfile||[]).filter(function(p){return p.ok&&p.dirTier<3;}).map(function(p){return p.dirTier;});
   cardioDirection.tier=remainingCardiacTiers.length?Math.min.apply(Math,remainingCardiacTiers):2;
   cardioDirection.tierWhy=structural.dirWhy;
   cardioDirection.tests=Core.nosoTests((cardioDirection.tests||[]).filter(function(t){return /ЭКГ\s+в\s+12\s+отведени|Холтер/i.test(t);}));
   cardioDirection.tests2=Core.nosoTests((cardioDirection.tests2||[]).filter(function(t){return /ЭКГ\s+в\s+12\s+отведени|Холтер/i.test(t);}));
   (cardioDirection.studyEvidence||[]).forEach(function(e){if(!/ЭКГ\s+в\s+12\s+отведени|Холтер/i.test(e.study||''))e.reasons=[];});
   cardioDirection.studyEvidence=(cardioDirection.studyEvidence||[]).filter(function(e){return /ЭКГ\s+в\s+12\s+отведени|Холтер/i.test(e.study||'')&&e.reasons.length;});
  }
 }
 var pulmonaryDirection=result.directions.filter(function(d){return d.id==='pulmo';})[0];
 if(pulmonaryDirection){
  var pulmonaryItems=allForClinicalLimits.filter(function(it){return !it.family&&!it.dupOf&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
  var hasProductiveCough=pulmonaryItems.some(function(it){return it.id==='cough';})&&pulmonaryItems.some(function(it){return it.id==='sputum';});
  var independentLowerAirway=pulmonaryItems.some(function(it){return ['dyspnea','dysp_insp','dysp_exp','chest_tight','chest_pain','hemoptysis','dx_asthma','dx_copd','dx_sarc'].indexOf(it.id)>=0;});
  function upperAirwayExplainsWheeze(it){
   var units=(it.units||[]).filter(function(u){var state=Core.readContext({id:it.id,spec:it.spec,text:u.t.join(' · '),hasCx:u.s==='cx',hasHx:u.s==='hx'});return state.current&&!state.resolved;});
   return units.length>0&&units.every(function(u){return /(?:из-за|из\s+за|потому\s+что|связан[а-яё]*\s+с)[^.;·]{0,100}(?:слиз|мокрот)[^.;·]{0,80}(?:стека[а-яё]*\s+в\s+горло|в\s+горл|из\s+носа|носоглот)/i.test(u.t.join(' · '));});
  }
  var activeWheeze=pulmonaryItems.filter(function(it){return it.id==='wheeze';});
  var explainedWheeze=activeWheeze.length>0&&activeWheeze.every(upperAirwayExplainsWheeze);
  if(hasProductiveCough&&!independentLowerAirway&&(!activeWheeze.length||explainedWheeze)&&!pulmonaryItems.some(function(it){return ['dx_arrhythmia','dx_pneumonia'].indexOf(it.id)>=0;})){
   var respiratoryWhy='Кашель с мокротой без независимой одышки, стеснения в груди или кровохарканья не поднимает пульмонологию выше сомнительной; хрипы, прямо связанные со стекающей слизью, не используются как самостоятельное основание астматического P1-профиля';
   pulmonaryDirection.tier=2;pulmonaryDirection.tierWhy=respiratoryWhy;
   (pulmonaryDirection.profile||[]).forEach(function(p){if(p.tier<2){p.tier=2;p.why=respiratoryWhy;}});
   (pulmonaryDirection.rbProfile||[]).forEach(function(p){if(p.dirTier<2){p.dirTier=2;p.dirWhy=respiratoryWhy;}});
   pulmonaryDirection.tests=Core.nosoTests(['спирометрия с бронходилатационной пробой']);pulmonaryDirection.tests2=[];
   pulmonaryDirection.studyEvidence=(pulmonaryDirection.studyEvidence||[]).filter(function(e){var keep=/спирометр/i.test(e.study||'');if(!keep)e.reasons=[];return keep;});
   if(KB.agreedGlobal&&KB.agreedGlobal.indexOf('productive-cough-not-pulmonary-P1')<0)KB.agreedGlobal.push('productive-cough-not-pulmonary-P1');
  }
  var namedAsthma=pulmonaryItems.some(function(it){return it.id==='dx_asthma'&&Core.readContext(it).namedEligible;});
  var linkedAllergicAirway=pulmonaryItems.some(function(it){return it.id==='allergy'&&hasSpecificNonDrugAllergen(it.text||'')&&linkedAllergyEvidence(it,allForClinicalLimits,Core.evidenceState).active;});
  if(!namedAsthma&&!linkedAllergicAirway){
   var allergyStudy=/эозинофил|общий\s+IgE|кожн[а-яё]*\s+аллергопроб|специфическ[а-яё]*\s+IgE/i;
   function withoutUnsupportedAllergyStudies(list){return (list||[]).filter(function(study){return !allergyStudy.test(study||'');});}
   pulmonaryDirection.tests=withoutUnsupportedAllergyStudies(pulmonaryDirection.tests);
   pulmonaryDirection.tests2=withoutUnsupportedAllergyStudies(pulmonaryDirection.tests2);
   (pulmonaryDirection.profile||[]).forEach(function(profile){profile.tests=withoutUnsupportedAllergyStudies(profile.tests);profile.tests2=withoutUnsupportedAllergyStudies(profile.tests2);});
   (pulmonaryDirection.rbProfile||[]).forEach(function(profile){profile.tests=withoutUnsupportedAllergyStudies(profile.tests);profile.tests2=withoutUnsupportedAllergyStudies(profile.tests2);});
   (pulmonaryDirection.complexes||[]).forEach(function(profile){profile.tests=withoutUnsupportedAllergyStudies(profile.tests);profile.tests2=withoutUnsupportedAllergyStudies(profile.tests2);if(profile.def){profile.def.tests=withoutUnsupportedAllergyStudies(profile.def.tests);profile.def.tests2=withoutUnsupportedAllergyStudies(profile.def.tests2);}});
   pulmonaryDirection.studyEvidence=(pulmonaryDirection.studyEvidence||[]).filter(function(evidence){return !allergyStudy.test(evidence.study||'');});
  }
 }
 var gastroDirection=result.directions.filter(function(d){return d.id==='gastro';})[0];
 if(gastroDirection){
  // A profile exclusion rejects one disease hypothesis, not the underlying current symptom.
  // Keep that fact in system-level aggregation; the disease matcher applies profileExcluded separately.
  var gastroItems=[].concat.apply([],result.blocks.filter(function(b){return /Гастроэнтеролог/i.test(b.title||'');}).map(function(b){return b.items;})).filter(function(it){return !it.family&&!it.dupOf&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
  var giIds=gastroItems.map(function(it){return it.id;});
  var giPain=giIds.some(function(id){return ['g_pain','rh_pain'].indexOf(id)>=0;});
  var giUpper=gastroItems.some(function(it){return ['heartburn','belch','regurgitation','dysphagia','choke','vomit','nausea'].indexOf(it.id)>=0;});
  var giTransit=gastroItems.some(function(it){return ['stool_alt','stool_loose','stool_dis','stool_hard','tenesmus','stool_mucus','fecal_incontinence'].indexOf(it.id)>=0;});
  var giMalabsorption=gastroItems.some(function(it){return it.id==='steator';});
  var giRectal=gastroItems.some(function(it){return ['gi_blood','anal','num_hemor_susp'].indexOf(it.id)>=0;});
  var giHepatobiliary=gastroItems.some(function(it){return ['stool_light','jaundice'].indexOf(it.id)>=0;});
  var giNutrition=gastroItems.some(function(it){return ['appetite_low','weightloss'].indexOf(it.id)>=0;});
  var giIndependentGroups=[giPain,giUpper,giTransit,giMalabsorption,giRectal,giHepatobiliary,giNutrition].filter(Boolean).length;
  var giUnique={};gastroItems.forEach(function(it){if(['meals','stool_norm','coated_tongue','bloating'].indexOf(it.id)<0)giUnique[it.id]=1;});
  var giIndependentSymptoms=Object.keys(giUnique).length;
  var lowerBowelIds=['stool_alt','stool_light','tenesmus','steator','stool_loose','stool_dis','stool_hard','gi_blood','stool_mucus'];
  var lowerBowelUnique={};gastroItems.forEach(function(it){if(lowerBowelIds.indexOf(it.id)>=0)lowerBowelUnique[it.id]=1;});
  var lowerBowelSupport=gastroItems.some(function(it){return ['tenesmus','steator','gi_blood','stool_mucus','fecal_incontinence','stool_light'].indexOf(it.id)>=0;});
  var lowerBowelCluster=Object.keys(lowerBowelUnique).length>=3&&lowerBowelSupport;
  if(gastroDirection.tier===2&&((giIndependentGroups>=3&&giIndependentSymptoms>=3)||lowerBowelCluster)){gastroDirection.tier=1;gastroDirection.tierWhy=lowerBowelCluster?'Несколько разных актуальных кишечных признаков, включая дополнительный признак помимо самого изменения консистенции/частоты стула, суммируются внутри одного клинического кластера':'Несколько независимых текущих ЖКТ-доменов и не менее трёх разных жалоб; перспективность складывается из их совокупности, а не одной нозологии';}
 }
 var lowerBowelFacts=allForClinicalLimits.filter(function(it){return !it.family&&!it.dupOf&&['stool_alt','stool_light','tenesmus','steator','stool_loose','stool_dis','stool_hard','gi_blood','stool_mucus'].indexOf(it.id)>=0&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current;});
 var bowelPattern=lowerBowelFacts.some(function(it){return ['stool_alt','stool_light','stool_loose','stool_dis'].indexOf(it.id)>=0;})&&lowerBowelFacts.some(function(it){return ['tenesmus','steator','gi_blood','stool_mucus'].indexOf(it.id)>=0;});
 var bowelDirection=result.directions.filter(function(d){return d.id==='gastro';})[0];
 if(bowelPattern&&bowelDirection){var bowelStudies=['кал на скрытую кровь','фекальный кальпротектин'];var bowelExisting=(bowelDirection.tests||[]).concat([].concat.apply([],(bowelDirection.named||[]).map(function(n){return (n.tests1||[]).concat(n.tests2||[]);})));var bowelMissing=bowelStudies.filter(function(study){return Core.nosoTests(bowelExisting.concat([study])).length>Core.nosoTests(bowelExisting).length;});if(bowelMissing.length){bowelDirection.tests=Core.nosoTests((bowelDirection.tests||[]).concat(bowelMissing));addStudyReason(bowelDirection,lowerBowelFacts,bowelMissing,1,'Сочетание текущего изменения стула с дополнительным кишечным признаком');bowelDirection.testLines=true;}}
 var pulmonary=result.directions.filter(function(d){return d.id==='pulmo';})[0];
 var activePulmonary=allForClinicalLimits.filter(function(it){return !it.family&&!it.dupOf&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current&&['cough','sputum','dyspnea','dysp_insp','dysp_exp','wheeze','chest_tight','hemoptysis','clubbing','cyanosis','smoking','dx_asthma','dx_copd','dx_sarc'].indexOf(it.id)>=0;});
 var currentCough=activePulmonary.some(function(it){return it.id==='cough';}),currentSputum=activePulmonary.some(function(it){return it.id==='sputum';});
 var coughDuration=activePulmonary.some(function(it){return it.id==='cough'&&/(?:3\s*(?:и\s+)?более\s+недел|более\s+3\s+недел|месяц[а-яё]*|полгода|год[а-яё]*|длительн[а-яё]*|хроническ[а-яё]*|постоянн[а-яё]*|ежедневн[а-яё]*)/i.test(it.text||'');});
 var activeWheeze=activePulmonary.some(function(it){return it.id==='wheeze'&&!/(?:раньше|в\s+прошлом|сейчас\s+нет|больше\s+не)/i.test(it.text||'');});
 var respiratoryDiagnosis=activePulmonary.some(function(it){return ['dx_asthma','dx_copd','dx_sarc'].indexOf(it.id)>=0&&Core.readContext(it).namedEligible;});
 var onlyEffortDyspnea=activePulmonary.filter(function(it){return it.id==='dyspnea';}).every(function(it){return /(?:при\s+нагрузк|усилива[а-яё]*\s+при\s+нагрузк)/i.test(it.text||'')&&!/(?:в\s+покое|в\s+положении\s+покоя|при\s+разговоре|ночью|удуш|не\s+могу\s+дышать)/i.test(it.text||'');});
 if(pulmonary&&pulmonary.tier===1&&currentCough&&currentSputum&&!coughDuration&&!activeWheeze&&!respiratoryDiagnosis&&onlyEffortDyspnea){pulmonary.tier=2;pulmonary.tierWhy='Текущая длительность кашля не уточнена; продолжительный эпизод описан в анамнезе, есть кашель с мокротой и нагрузочная одышка — оставить сомнительную пульмонологию, сохранив сформированный план исследований';(pulmonary.profile||[]).forEach(function(profile){if(profile.tier===1){profile.tier=2;profile.why=pulmonary.tierWhy;}});(pulmonary.rbProfile||[]).forEach(function(profile){if(profile.dirTier===1){profile.dirTier=2;profile.dirWhy=pulmonary.tierWhy;}});(pulmonary.complexes||[]).forEach(function(cx){if(cx.tier===1){cx.tier=2;cx.tierWhy=pulmonary.tierWhy;}});}
 addAllergyNoExacerbationsQuestion(result,KB);
 var unqualifiedCurrentCough=allForClinicalLimits.filter(function(it){return !it.family&&!it.dupOf&&it.id==='cough'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&!Core.evidenceState(it).resolved&&!/(?:длительн|хроническ|постоян|ежеднев|недел|месяц|полгод|год|с\s*\d{1,2}\s*(?:дн|нед|мес|год)|редк|част|часто|иногда|еженедел|по\s+утрам|по\s+ночам)/i.test(norm(it.text||''));});
 var coughHasTemporalDetail=allForClinicalLimits.some(function(it){return !it.family&&!it.dupOf&&it.id==='cough'&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep&&Core.evidenceState(it).current&&/(?:длительн|хроническ|постоян|ежеднев|недел|месяц|полгод|год|с\s*\d{1,2}\s*(?:дн|нед|мес|год)|редк|част|часто|иногда|еженедел|по\s+утрам|по\s+ночам)/i.test(norm(it.text||''));});
 if(coughHasTemporalDetail)unqualifiedCurrentCough=[];
 var coughQuestionAlready=result.questions.some(function(q){return /каш(?:е|ё)?л/i.test(q.text||'')&&/(?:длительност|как\s+долго|сохраняется\s+сейчас)/i.test(q.text||'');});if(unqualifiedCurrentCough.length&&!coughQuestionAlready){result.questions.push({type:'Уточнение',key:'pulmonary-cough-duration-current-status',ref:{block:unqualifiedCurrentCough[0].block,item:'cough'},text:'Уточнить, сохраняется ли кашель сейчас, как давно и как часто он возникает, есть ли мокрота, хрипы или связь с нагрузкой, курением либо симптомами носа. Уточнить у клиента и оценить значимость.'});}
 var isolatedUnquantifiedCough=!!(pulmonary&&unqualifiedCurrentCough.length&&!currentSputum&&!activeWheeze&&!respiratoryDiagnosis&&!activePulmonary.some(function(it){return ['dyspnea','dysp_insp','dysp_exp','chest_tight','hemoptysis','cyanosis'].indexOf(it.id)>=0;}));
 if(isolatedUnquantifiedCough){
  pulmonary.tier=2;pulmonary.tierWhy='Изолированный текущий кашель без установленной длительности/частоты и без других актуальных нижнедыхательных признаков требует уточнения; не создавать исследования по историческому эпизоду кашля';
  (pulmonary.profile||[]).forEach(function(p){if(p.tier<2){p.tier=2;p.why=pulmonary.tierWhy;}p.tests=[];p.tests2=[];});
  (pulmonary.rbProfile||[]).forEach(function(p){if(p.dirTier<2){p.dirTier=2;p.dirWhy=pulmonary.tierWhy;}p.tests=[];p.tests2=[];});
  (pulmonary.complexes||[]).forEach(function(p){if(p.tier<2){p.tier=2;p.tierWhy=pulmonary.tierWhy;}p.tests=[];p.tests2=[];if(p.def){p.def.tests=[];p.def.tests2=[];}});
  pulmonary.tests=[];pulmonary.tests2=[];
 }
 unquantifiedUrinaryPlan(result,Core);
 unquantifiedWeightLossPlan(result,Core);
 result.blocks.forEach(function(b){var photo=b.items.filter(function(i){return i.id==='photopsia'&&!i.family;})[0],mushki=b.items.filter(function(i){return i.id==='floaters'&&!i.family;})[0];if(!photo||!mushki||!(mushki.texts||[]).some(function(t){return /мушк|мошк/i.test(t)&&(photo.texts||[]).indexOf(t)>=0;}))return;result.questions.push({type:'Уточнение',key:'visual-phenomena|'+b.id,ref:{block:b.id,item:mushki.id},text:'Уточнить характер зрительных явлений: вспышки света, плавающие мушки или оба проявления. Уточнить у клиента и оценить значимость.'});});
 result.blocks.forEach(function(b){b.items.forEach(function(i){if(i.id!=='dysp_insp'||i.family||!/боль|болев/i.test(i.text))return;var key='inspiration-with-pain|'+b.id+'|'+i.id;if(!result.questions.some(function(q){return q.key===key;}))result.questions.push({type:'Уточнение',key:key,ref:{block:b.id,item:i.id},text:'Уточнить характер затруднения вдоха, его повторяемость и связь с болью в груди. Уточнить у клиента и оценить значимость.'});});});
 result.blocks.forEach(function(b){b.items.forEach(function(i){if(i.family||!i.s1||!i.s1.keep||!i.s2||!i.s2.keep||!exertionalSyncope(i)||!Core.evidenceState(i).current)return;var key='exertional-syncope|'+b.id;if(!result.questions.some(function(q){return q.key===key;}))result.questions.push({type:'Уточнение',key:key,ref:{block:b.id,item:i.id},text:'Уточнить эпизоды потери сознания при физической нагрузке: обстоятельства, частоту, предвестники, восстановление и результаты прежнего обследования. Причину по анкете не считать установленной.'});});});
 (result.structured&&result.structured.records||[]).forEach(function(r){var item;result.blocks.some(function(b){return b.items.some(function(i){if(i.recordId===r.id){item=i;return true;}});});
  if(!item)return;
  if(item.agreed&&item.agreed.id==='radicular-checkbox-corrected-by-answer'){
   r.conceptId='lbp';r.label='Боль в пояснице без распространения в ногу';r.home='ortho';r.kind='corrected';r.assertion='corrected';r.reason=item.agreed.why;r.original=sourceAnswerContext(item)||r.original;r.reviewPriority=item.agreed;r.reviewPriority.evidence=r.source;return;
  }
  if(item.agreed&&item.agreed.id==='psychosis-expression-not-diagnosis'){
   r.label='Описание эпизодов агрессии/психоза';r.diagnosisStatus={status:'symptom-description',note:'Слова описывают эпизоды, но не утверждают, что психотическое расстройство установлено'};r.reason=item.agreed.why;r.reviewPriority=item.agreed;r.reviewPriority.evidence=r.source;return;
  }
  if(item.agreed&&item.agreed.id==='childhood-heart-defect-records-pending'){
   r.label='Врождённый порок сердца в детстве, со слов клиента, описан как закрывшийся';r.diagnosisStatus={status:'reported-pending-documentation',note:'Диагноз и закрытие пока не подтверждены документами; выписка ожидается'};r.reason=item.agreed.why;r.reviewPriority=item.agreed;r.reviewPriority.evidence=r.source;return;
  }
  if(item.questionnaireExcludedUnits&&item.questionnaireExcludedUnits.length){
   var excluded=item.questionnaireExcludedUnits.map(function(x){return norm(x);});
   r.units=(r.units||[]).filter(function(u){return excluded.indexOf(norm(u.text||''))<0;});
   r.excludedUnits=item.questionnaireExcludedUnits.map(function(text){return {text:text,reason:'в соответствующей опции анкеты указан отрицательный ответ; в основание направления не включено'};});
  }
  if(item.agreed&&item.agreed.id==='transient-concussion-visual-blur-history'){
   r.label='Преходящее затуманивание зрения после сотрясения';r.assertion='past';r.reason=item.agreed.why;
   if(r.context){r.context.time='past';r.context.resolved=false;r.context.facts=Object.assign({},r.context.facts||{},{past:true,current:false,resolved:false});}
  }
  if(item.agreed&&item.agreed.id==='uncertain-presence-of-condition'){r.kind='context-review';r.polarity='uncertain';r.assertion='uncertain';r.reason=item.agreed.why;r.reviewPriority=item.agreed;r.reviewPriority.evidence=r.source;r.diagnosisStatus={status:'uncertain',note:'Клиент не уверен, существует ли диагноз/признак; требуется уточнение'};return;}
  if(item.spec.dx||item.spec.noso){var namedFacts=Core.readContext(item),unconfirmed=!!(item.s1&&item.s1.doubt||item.spec.dx&&!namedFacts.namedEligible);r.diagnosisStatus={status:unconfirmed?'unconfirmed-in-text':diagnosisStatus(item.assertionTexts?item.assertionTexts.join(' · '):r.original,item.spec),note:unconfirmed?'Формулировка не подтверждает, что это установленный диагноз; требуется уточнение':'Статус по тексту клиента, без независимой проверки документов'};if(unconfirmed&&item.spec.dx)r.label='Уточнить: '+String(r.original||item.text).replace(/\s*·\s*$/,'');}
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
 var reportedHemorrhoidDiagnosis=result.blocks.some(function(b){return b.items.some(function(i){return i.agreed&&i.agreed.id==='reported-hemorrhoid-diagnosis-review';});});
 if(reportedHemorrhoidDiagnosis){var surgery=result.directions.filter(function(d){return d.id==='surg';})[0],hemorrhoidName=/геморро/i;if(surgery){surgery.tier=1;surgery.tierWhy='Клиент прямо сообщает о диагнозе геморроя; по принятому правилу названный диагноз сохраняет перспективное направление и после лечения, даже если сейчас жалоб нет';(surgery.named||[]).forEach(function(n){if(hemorrhoidName.test(n.name)){n.tier=1;n.why=surgery.tierWhy;}});(surgery.profile||[]).forEach(function(p){if(hemorrhoidName.test(p.name)){p.tier=1;p.why=surgery.tierWhy;}});}}
 // A past murmur warrants echo, but it does not independently warrant Holter.
 // Remove any Holter inherited from a low-scoring arrhythmia profile unless a
 // current palpitation, arrhythmia history, or syncope supplies its own basis.
 var finalMurmur=result.blocks.some(function(b){return b.items.some(function(i){return i.id==='murmur'&&i.block==='cardio'&&!i.family&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep;});});
 var finalRhythmAnchor=result.blocks.some(function(b){return b.items.some(function(i){return !i.family&&i.block==='cardio'&&['palp','palp_irreg','palp_attack','syncope','arr_hx'].indexOf(i.id)>=0&&i.s1&&i.s1.keep&&i.s2&&i.s2.keep&&Core.evidenceState(i).current;});});
 var finalCardio=result.directions.filter(function(d){return d.id==='cardio';})[0];
 if(finalMurmur&&!finalRhythmAnchor&&finalCardio){finalCardio.tests=Core.nosoTests((finalCardio.tests||[]).filter(function(t){return !/холтер|мониторировани[ея]\s+ЭКГ/i.test(t);}));finalCardio.tests2=Core.nosoTests((finalCardio.tests2||[]).filter(function(t){return !/холтер|мониторировани[ея]\s+ЭКГ/i.test(t);}));}
 var neuroProfileDirection=result.directions.filter(function(d){return d.id==='neuro';})[0];
 if(neuroProfileDirection){
  function lowerUnsubstantiatedProfile(complex,reason){complex.tier=2;complex.tierWhy=reason;var hypotheses=complex.def&&complex.def.hyp||[];(neuroProfileDirection.profile||[]).forEach(function(profile){if(hypotheses.some(function(h){return norm(h)===norm(profile.name||'');})){profile.tier=2;profile.why=reason;if(Number.isFinite(complex.tierScore))profile.score=complex.tierScore;}});neuroProfileDirection._agreedTierRecalc=true;}
  (neuroProfileDirection.complexes||[]).forEach(function(complex){
   if(complex.tier!==1||!complex.def)return;
   if(complex.def.id==='N_numb'&&(complex.hyp||[]).some(function(h){return /радикулопат/i.test(h);})){
    var radicularMembers=(complex.members||[]).map(function(member){return member.it;}).filter(function(item){return item&&['lbp','neck_pain','syn_dx_disc','dx_disc'].indexOf(item.id)>=0&&Core.evidenceState(item).current;}),numbMembers=(complex.members||[]).map(function(member){return member.it;}).filter(function(item){return item&&item.id==='numb'&&Core.evidenceState(item).current;}),linkedRadiation=radicularMembers.some(function(item){var text=norm(item.text||''),site='';if(item.id==='lbp'&&/(?:ирради|распростран[а-яё]*\s+(?:в|по)|отда[её]т\s+(?:в|по))[^.;·\n]{0,35}(?:ног|стоп)/i.test(text))site='leg';if(item.id==='neck_pain'&&/(?:ирради|распростран[а-яё]*\s+(?:в|по)|отда[её]т\s+(?:в|по))[^.;·\n]{0,35}(?:рук|кист|пальц)/i.test(text))site='arm';if(item.id==='syn_dx_disc'||item.id==='dx_disc'){if(/(?:ирради|распростран[а-яё]*\s+(?:в|по)|отда[её]т\s+(?:в|по))[^.;·\n]{0,35}(?:ног|стоп)/i.test(text))site='leg';else if(/(?:ирради|распростран[а-яё]*\s+(?:в|по)|отда[её]т\s+(?:в|по))[^.;·\n]{0,35}(?:рук|кист|пальц)/i.test(text))site='arm';}if(!site)return false;return numbMembers.some(function(numb){var nt=norm(numb.text||'');return site==='leg'?/(?:ног|стоп|голеностоп)/i.test(nt):/(?:рук|кист|пальц)/i.test(nt);});});
    if(!linkedRadiation)lowerUnsubstantiatedProfile(complex,'Корешковый профиль остаётся сомнительным: онемение/парестезии и боль в шее или спине без описанной иррадиации или подтверждённого двигательного дефицита');
   }
   if(complex.def.id==='N_vascular'&&(complex.hyp||[]).some(function(h){return /дисциркуляторн/i.test(h);})){
    var focalEvidence=(complex.members||[]).some(function(member){var item=member.it;if(!item||['paresis','speech','gait'].indexOf(item.id)<0||!Core.evidenceState(item).current)return false;var text=norm(item.text||'');return /(?:внезапн|резк[а-яё]*\s+начал|длилось|длительност|минут|час|полностью\s+прош|восстановил[а-яё]*|стойк[а-яё]*\s+(?:слабост|нарушени)|подтвержд[а-яё]*\s+(?:врач|осмотр|мрт|кт))/i.test(text);});
    if(!focalEvidence)lowerUnsubstantiatedProfile(complex,'Сосудистый профиль P1 не подтверждён: есть только неспецифические или контекстно объяснённые жалобы, без описанного очагового эпизода; оценивать симптомы отдельно и уточнить детали');
   }
  });
 }
 // Late evidence filters may downgrade a profile after the direction summary
 // was initially calculated. Keep the summary tier/reason in sync with the
 // profile that actually supplies it, while preserving any independent stronger basis.
 result.directions.forEach(function(direction){
  var wasFiltered=!!direction._agreedTierRecalc||(result.blocks||[]).some(function(block){return block.items.some(function(item){return (item._tierRecalcDirections||[]).indexOf(direction.id)>=0;});});if(!wasFiltered)return;
  var summary=norm(direction.tierWhy||''),label=summary.split(/\s+—/)[0].trim();if(!label)return;
  var matching=(direction.complexes||[]).filter(function(complex){var hypotheses=complex.def&&complex.def.hyp||[];return hypotheses.some(function(h){return norm(h)===label;})&&complex.tier!=null;});
  if(!matching.length)return;
  var best=matching.reduce(function(current,complex){return !current||complex.tier<current.tier?complex:current;},null);
  if(!best||best.tier<=direction.tier)return;
  var matchingProfiles=(direction.profile||[]).filter(function(profile){return norm(profile.name||'')===label;});
  matchingProfiles.forEach(function(profile){profile.tier=best.tier;profile.why=best.tierWhy;if(Number.isFinite(best.tierScore))profile.score=best.tierScore;});
  var otherStrong=(direction.named||[]).some(function(entry){return entry.tier<best.tier;})||
   (direction.complexes||[]).some(function(complex){return matching.indexOf(complex)<0&&complex.tier<best.tier;})||
   (direction.profile||[]).some(function(profile){return matchingProfiles.indexOf(profile)<0&&profile.tier<best.tier;});
  if(!otherStrong){direction.tier=best.tier;direction.tierWhy=best.tierWhy;if(Number.isFinite(best.tierScore))direction.score=best.tierScore;}
 });
 applyCryptorchidismHistory(result,Core);
 hcvMarkerPlan(result,Core);
 ensureRefractionFirstLine(result,Core);
}
var api={studyBelongs:studyBelongs,applyStudyPolicy:recommendationPolicy,apply:apply,prepare:prepare,enrich:enrich,classify:classify};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AgreedRules=api;
})(typeof window!=='undefined'?window:globalThis);
