/* Context interpretation before clinical concept merging. Text stays local. */
(function(root){
var Language=typeof module!=='undefined'&&module.exports?require('./language'):root.Language;
var Bindings=typeof module!=='undefined'&&module.exports?require('./episode-bindings'):root.EpisodeBindings;
var template=typeof module!=='undefined'&&module.exports?require('./data/questionnaire'):root.QuestionnaireSchema,questionIndex=Object.create(null);
(template||[]).forEach(function(r){if(!r||typeof r.label!=='string')return;var label=r.label.toLowerCase().replace(/\s+/g,' ').trim(),key=label.split(' ')[0];(questionIndex[key]||(questionIndex[key]=[])).push({label:label,row:r});});
function questionFor(seg){
 var value=seg.toLowerCase().replace(/\s+/g,' ').trim(),key=value.split(' ')[0],best=[],size=0;
 (questionIndex[key]||[]).forEach(function(x){if(value.indexOf(x.label)!==0||value.length>x.label.length&&/[а-яёa-z0-9]/i.test(value.charAt(x.label.length)))return;if(x.label.length>size){best=[];size=x.label.length;}if(x.label.length===size)best.push(x.row);});
 if(!best.length)return null;var ids=[];best.forEach(function(r){if(ids.indexOf(r.questionId)<0)ids.push(r.questionId);});
 return {questionId:ids.length===1?ids[0]:null,candidates:ids,label:best[0].label,question:ids.length===1?best[0].question:null,inferred:true,method:'exact-option-label'};
}
function clauses(text){
 const out=[];const re=/[^.!?;·]+[.!?;]?/g;let m;
 while((m=re.exec(text))){let part=m[0];let offset=0;const cut=/,\s*(?:но|а|зато|однако|хотя)\s+/gi;let c;while((c=cut.exec(part))){if(c.index>offset)out.push(part.slice(offset,c.index));offset=c.index+c[0].length;}if(offset<part.length)out.push(part.slice(offset));}
 return out;
}
function evidence(text,quote,rule){return Language.locate(text,quote).map(s=>({quote:s.quote,start:s.start,end:s.end,ruleId:rule}));}
function classify(before,numeric,measurement){
 before=before.replace(/[A-ZАВСЕНКМОРТХДГФЛ]\d{2}(?:[.,]\d{1,2})?\s*\(\s*$/i,'');
 if(numeric&&(/(?:^|[\s,:])(?:допустим|предположим)(?:\s+у\s+меня)?\s*$/i.test(before)||/(?:^|[\s,:])если(?:\s+бы)?(?:\s+(?:у\s+меня|будет|станет|повысится|поднимется))*\s*$/i.test(before)&&/будет|станет|повысится|поднимется/i.test(before+' '+(measurement||''))))return {assertion:'hypothetical',rule:'conditional-measurement',cue:before.trim()};
 const rules=[
  ['uncertain','uncertainty',/(?:не\s+могу\s+(?:точно\s+)?сказать|не\s+уверен[а]?|не\s+знаю)\s*[,—:]?\s*(?:что(?!\s+(?:такое|значит|означает|считать)(?:\s|$))|есть\s+ли)\s+[^,.;!?·]*$/i],
  ['questioned','reported-question',/(?:врач\s+спросил[а]?|меня\s+спросили|спрашивал[аи]?|спрашивали)(?:[^.!?;·]{0,90})$/i],
  ['hypothetical','future-fear',/(?:боюсь|опасаюсь|страшусь)[^.!?;·]{0,65}(?:будет|разовь[её]тся|появится|начн[её]тся)\s*$/i]
 ];
 for(const[assertion,rule,re]of rules){const m=before.match(re);if(m)return {assertion,rule,cue:m[0]};}
 return {assertion:'affirmed',rule:'existing-recognized-assertion',cue:null};
}
function sourceScopes(text,fragment,anchor){
 const found=(anchor?[anchor]:Language.locate(text,fragment)).filter(s=>s.start!==null);if(!found.length)return [{text:fragment,start:null,anchorStart:null,anchorEnd:null}];
 return found.map(s=>{
  let start=s.start,end=s.end;
  while(start>0&&!/[.!?;\n·]/.test(text[start-1]))start--;
  while(end<text.length&&!/[.!?;\n·]/.test(text[end]))end++;
  return {text:text.slice(start,end),start,anchorStart:s.start,anchorEnd:s.end};
 });
}
function assertionParts(text,spec){
 const out=[];
 let cursor=0;
 for(const c of clauses(text)){
  const base=text.indexOf(c,cursor);cursor=base+c.length;
  let start=0;const commas=/,\s*/g;let m;
  while((m=commas.exec(c))){
   const left=c.slice(start,m.index),right=c.slice(m.index+m[0].length);
   const test=t=>new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).test(t);
   if(test(left)&&test(right)){out.push({text:left,offset:base+start});start=m.index+m[0].length;}
  }
  if(start<c.length)out.push({text:c.slice(start),offset:base+start});
 }
 return out;
}

function create(text,KB,notes,options){
 var origin=(options||{}).origin||'questionnaire';
 var reviews=[],rejections=[],bindingSeen=Object.create(null),seen=Object.create(null),cache=Object.create(null),scopeCache=Object.create(null);
 var hasCues=/(?:не\s+могу\s+(?:точно\s+)?сказать|не\s+уверен|не\s+знаю|боюсь|опасаюсь|страшусь|спросил|спрашивал|если|допустим|предположим)/i.test(text);
 var partialEpisodes=Bindings.partialEpisodes(text);
 function eventFor(seg,hint){
  if(!partialEpisodes.length)return null;
  var sources=hint&&hint.source?[hint.source]:[];
  if(!sources.length&&hint&&hint.content){var lines=Language.locate(text,hint.content).filter(function(s){return s.start!==null;});if(lines.length===1){var found=Language.locate(lines[0].quote,seg).filter(function(s){return s.start!==null;}),one=found[hint.occurrence||0];if(one)sources=[{start:lines[0].start+one.start,end:lines[0].start+one.end}];}}
  if(!sources.length)sources=Language.locate(text,seg).filter(function(s){return s.start!==null;});
  return sources.length?partialEpisodes.filter(function(e){return sources.every(function(s){return s.start>=e.start&&s.end<=e.end;});})[0]||null:null;
 }
 function isSegmentForbidden(spec,text){
  var rule=spec&&spec.segNot;if(!rule)return false;
  if(typeof rule.source==='string'&&typeof rule.flags==='string')return new RegExp(rule.source,rule.flags.replace(/[gy]/g,'')).test(text);
  return typeof rule.test==='function'?rule.test(text):false;
 }
 function process(spec,seg,section,block,anchor){
  var key=spec.id+'|'+!!spec.family+'|'+block+'|'+section+'|'+seg+'|'+(anchor?anchor.start:'');
  if(cache[key])return cache[key];
  // Polysemous disease words found in another system's symptom answer need
  // explicit diagnosis language (or a matching question domain) before they
  // can become a named diagnosis. This preserves symptom-level recognition.
  if(spec.dx&&spec.ambiguousDx&&block!==spec.home){
   var prompt=anchor&&anchor.source&&anchor.source.questionPrompt||'',nearby=anchor&&anchor.source&&anchor.source.nearbyText||'';
   var evidenceText=seg+' '+nearby;
   var explicitDiagnosis=/(?:\bдиагноз\b[^.;]{0,55}\bколит\b|\bколит\b[^.;]{0,55}\b(?:диагноз|мне\s+ставил|врач\s+ставил|у\s+меня)\b|\b(?:мне|врач)\s+(?:поставил|установил|диагностировал)[^.;]{0,55}\bколит\b|\bболею\s+колитом\b)/i.test(evidenceText);
   var matchingPrompt=/(?:живот|кишеч|стул|дефекац|испражнен|колит|диагноз)/i.test(prompt);
   if(!explicitDiagnosis&&!matchingPrompt)return cache[key]={fragments:[],mentions:[],original:seg,filtered:true,relations:[]};
  }
  if(!hasCues)return {fragments:[seg],mentions:[],original:seg};
  var numeric=!!(spec.num||spec.isNum||/^num_/.test(spec.id));
  if(numeric&&spec.numOf){var parent=KB.SPECS.filter(function(s){return s.id===spec.numOf;})[0];if(parent)spec=Object.assign({},spec,{re:parent.re});}
  var protectedItem=spec.family||(spec.sig==='context'&&!spec.dx&&!spec.noso&&!numeric);
  if(protectedItem)return cache[key]={fragments:[seg],mentions:[],original:seg};
  var factualNote=(notes||[]).some(function(n){
   if((n.item!==spec.id&&n.block!==spec.home)||!n.text)return false;
   if(n.contextFactualIds&&n.contextFactualIds.indexOf(spec.id)<0)return false;
   var normalizedNote=KB.normalizeLay(n.text),m=new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).exec(normalizedNote);
   return !!m&&classify(normalizedNote.slice(0,m.index)).assertion==='affirmed'&&!/(?:не\s+подтвер|диагноз[^.;]{0,12}нет|исключ[её]н|только\s+(?:страх|опасение))/i.test(n.text);
  });
  var scopeKey=seg+'|'+(anchor?anchor.start:'');
  var mentions=[];
  for(var sourceScope of (scopeCache[scopeKey]||(scopeCache[scopeKey]=sourceScopes(text,seg,anchor))))for(var part of assertionParts(sourceScope.text,spec)){
   var clause=part.text;if(isSegmentForbidden(spec,clause))continue;
   var flags=spec.re.flags.replace(/[gy]/g,'')+'g',re=new RegExp(spec.re.source,flags),match,previousEnd=0;
   while((match=re.exec(clause))){
    var left=match.index,right=match.index+match[0].length;
    while(left<right&&!/[а-яёa-z0-9]/i.test(clause[left]))left++;
    var inside=sourceScope.start===null||(sourceScope.start+part.offset+left>=sourceScope.anchorStart&&sourceScope.start+part.offset+right<=sourceScope.anchorEnd);
    if(!inside){previousEnd=right;continue;}
    var decision=classify(clause.slice(previousEnd,match.index),numeric,match[0]);
    mentions.push({assertion:decision.assertion,rule:decision.rule,cue:decision.cue,quote:clause.trim(),source:evidence(text,clause.trim(),decision.rule),section:section,block:block,subject:spec.family?'relative':'patient',questionId:null,boundary:'text-export-inferred'});
    previousEnd=right;if(!match[0])re.lastIndex++;
   }
  }
  // For a normalized term, the whole original assertion remains the evidence.
  // No character positions inside an inserted ICD expansion are invented.
  if(!mentions.length&&new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).test(KB.normalizeLay(seg))){
   for(var scopeSource of (scopeCache[scopeKey]||(scopeCache[scopeKey]=sourceScopes(text,seg,anchor))))for(var normalizedPart of assertionParts(scopeSource.text,spec)){
    if(isSegmentForbidden(spec,normalizedPart.text))continue;
    var norm=KB.normalizeLay(normalizedPart.text),nr=new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')+'g'),nm,decisions=[];
    var codes=/(^|[^A-Za-zА-Яа-яЁё0-9])([A-ZАВСЕНКМОРТХДГФЛ]\d{2}(?:[.,]\d{1,2})?)(?![0-9])/g,cm;
    while((cm=codes.exec(normalizedPart.text))){
     if(new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).test(KB.normalizeLay(cm[2])))decisions.push(classify(normalizedPart.text.slice(0,cm.index+cm[1].length),numeric));
    }
    if(!decisions.length)while((nm=nr.exec(norm))){decisions.push(classify(norm.slice(0,nm.index),numeric,nm[0]));if(!nm[0])nr.lastIndex++;}
    if(decisions.length&&decisions.every(function(d){return d.assertion!=='affirmed'&&d.assertion===decisions[0].assertion;})){
     mentions.push({assertion:decisions[0].assertion,rule:decisions[0].rule,cue:decisions[0].cue,quote:normalizedPart.text.trim(),source:evidence(text,normalizedPart.text.trim(),decisions[0].rule),section:section,block:block,subject:spec.family?'relative':'patient',questionId:null,boundary:'text-export-inferred',recognition:'normalized-assertion-scope'});
    }
   }
  }
  var denied=mentions.filter(function(m){return m.assertion!=='affirmed';});
  if(!protectedItem&&!factualNote&&denied.length){
   denied.forEach(function(m){
    m.source.forEach(function(s){s.origin=origin;});
    var source=m.source[0]||{},reviewKey=origin+'|'+String(source.start)+'|'+String(source.end)+'|'+m.quote;
    if(!seen[reviewKey]){seen[reviewKey]={key:'ctx|'+reviewKey,id:spec.id,conceptIds:[spec.id],label:spec.label,block:spec.home,text:m.quote,assertion:m.assertion,reason:'Уточнить у клиента и оценить значимость',source:m.source,mentions:[m]};reviews.push(seen[reviewKey]);}
    else if(seen[reviewKey].conceptIds.indexOf(spec.id)<0)seen[reviewKey].conceptIds.push(spec.id);
   });
   var accepted=mentions.filter(function(m){return m.assertion==='affirmed';});
   var fragments=[];accepted.forEach(function(m){if(fragments.indexOf(m.quote)<0)fragments.push(m.quote);});
   return cache[key]={fragments:fragments,mentions:accepted,original:seg,filtered:true};
  }
  var clean=seg.replace(/,\s*(?:но|а|зато|однако|хотя)\s*$/i,'');
  return cache[key]={fragments:[clean],mentions:mentions,original:seg,filtered:clean!==seg};
 }
 return {process:function(spec,seg,section,block,hint){
  if(hint && hint.conflict) {
   var src=hint.source, key='option-comment|'+src.questionId+'|'+src.column;
   if(!seen[key]){
    seen[key]={key:key,id:spec.id,conceptIds:[spec.id],label:spec.label,block:spec.home,text:seg,
     assertion:'uncertain',reason:'Выбранный вариант сопровождается отрицательным комментарием.',
     source:[src,hint.conflict],mentions:[]};
    reviews.push(seen[key]);
   } else if(seen[key].conceptIds.indexOf(spec.id)<0)seen[key].conceptIds.push(spec.id);
   return {fragments:[],mentions:[],relations:[],original:seg,filtered:true};
  }
  var episode=eventFor(seg,hint),replacement=null;
  if(spec.id==='syncope'&&episode){replacement=KB.SPECS.filter(function(s){return s.id==='presyncope';})[0];if(replacement)spec=replacement;}
  var binding=Bindings.inspect(spec,seg),question=questionFor(seg);
  if(episode)binding.relations.push({type:'episode-attribute',from:episode.from,to:episode.to,quote:episode.quote,ruleId:episode.ruleId});
  binding.relations.forEach(function(relation){relation.source=evidence(text,relation.quote,relation.ruleId);});
  if(!binding.accept){
   var key=spec.id+'|'+section+'|'+block+'|'+seg;
   if(!bindingSeen[key]){bindingSeen[key]=true;rejections.push({id:'binding-'+(rejections.length+1),kind:'interpretation-excluded',conceptId:spec.id,label:spec.label,home:spec.home,subject:spec.family?'relative':'patient',polarity:'excluded',original:seg,source:Language.locate(text,seg),context:{time:'unspecified',frequency:'unspecified',uncertainty:[]},units:[],reason:binding.reason,relations:binding.relations});}
   return {fragments:[],mentions:[],relations:binding.relations,original:seg,question:question};
  }
  var fragments=[],mentions=[],filtered=false;
  (binding.fragments||[seg]).forEach(function(fragment){var part=process(spec,fragment,section,block,hint&&hint.source&&hint.source.quote===fragment?hint.source:null);fragments=fragments.concat(part.fragments);mentions=mentions.concat(part.mentions||[]);filtered=filtered||!!part.filtered;});
  return {fragments:fragments,mentions:mentions,relations:binding.relations,original:seg,question:question,filtered:filtered,replacementSpec:replacement};
 },commentTarget:function(seg,hint){return eventFor(seg,hint)?'presyncope':null;},reviews:reviews,rejections:rejections};
}
function episodes(record){
 var result=[],groups={};
 (record.units||[]).forEach(function(u){
  var c=u.context,events=c.temporal&&c.temporal.events||[];
  if(events.length){events.forEach(function(e){result.push({id:record.id+'-episode-'+(result.length+1),subject:record.subject,assertion:'affirmed',conceptId:e.conceptId,role:e.role,section:u.section,temporalResolution:'inferred',context:{time:e.state==='current'?'current':e.state==='healed'?'past':'resolved',frequency:e.state==='current'?c.frequency:'unspecified',resolved:e.state!=='current',residual:e.role==='current-consequence',functionMentioned:e.state==='current'&&c.functionMentioned,uncertainty:[]},mentions:[{text:e.quote,source:e.source,questionId:u.questionId||null,boundary:'text-export-inferred'}]});});return;}
  var key=[record.subject,u.section,c.time,c.frequency,c.resolved,c.residual,c.functionMentioned,u.questionId,JSON.stringify(u.source),u.text].join('|');
  if(!groups[key]){groups[key]={id:record.id+'-episode-'+(result.length+1),subject:record.subject,assertion:'affirmed',section:u.section,context:c,temporalResolution:'inferred',mentions:[]};result.push(groups[key]);}
  groups[key].mentions.push({text:u.text,source:u.source,questionId:u.questionId||null,boundary:'text-export-inferred'});
 });return result;
}
function prepareNotes(KB,notes,Core){
 var accepted=[],reviews=[];
 (notes||[]).forEach(function(note,index){
  if(!note.text){accepted.push(note);return;}
  var model=create(note.text,KB,[],{origin:'doctor-note'}),view={};
  Object.keys(KB).forEach(function(k){view[k]=KB[k];});view.contextGate=model.process;
  var prepared=Core.prepare(note.text,view,[]);
  ['_lex','_mcache','_split','_fam','_home'].forEach(function(k){if(view[k])KB[k]=view[k];});
  var annotated={};Object.keys(note).forEach(function(k){annotated[k]=note[k];});
  annotated.contextFactualIds=[].concat.apply([],prepared.blocks.map(function(b){return b.items.filter(function(it){return !it.family;}).map(function(it){return it.id;});}));
  if(!model.reviews.length){accepted.push(annotated);return;}
  model.reviews.forEach(function(review){review.key='note|'+index+'|'+review.key;review.text='Уточнение врача: '+review.text;reviews.push(review);});
  var texts=[];prepared.blocks.forEach(function(b){b.items.forEach(function(it){it.texts.forEach(function(t){if(texts.indexOf(t)<0)texts.push(t);});});});
  if(texts.length){var n=annotated;n.text=texts.join('; ');accepted.push(n);}
 });return {notes:accepted,reviews:reviews};
}
function cleanUnknown(prepared,reviews,text,questionRanges){
 prepared.blocks.forEach(function(b){b.unknown=b.unknown.filter(function(u){
  var sourceSpans=Language.locate(text,u),locatable=sourceSpans.length>0&&sourceSpans.every(function(s){return s.start!==null&&s.end!==null;}),contextRanges=(questionRanges||[]).filter(function(r){return r.row&&r.row.answerContextOnly;});
  if(locatable&&sourceSpans.every(function(s){
   var covered=false;
   for(var pos=s.start;pos<s.end;pos++){
    if(contextRanges.some(function(r){return r.start<=pos&&r.end>=pos+1;})){covered=true;continue;}
    if(/[\s·,;:|()\[\]{}–—-]/.test(text.charAt(pos)))continue;
    return false;
   }
   return covered;
  }))return false;
  var contextTokens=String(u).split(/[·\n;,]+/).map(function(part){return part.trim();}).filter(Boolean),tokenMapped=contextTokens.length>0&&contextTokens.every(function(token){var spans=Language.locate(text,token);return spans.length>0&&spans.every(function(s){return s.start!==null&&s.end!==null&&contextRanges.some(function(r){return r.start<=s.start&&r.end>=s.end;});});});
  if(tokenMapped)return false;
  if(!reviews.length)return true;
  if(!/^(?:боюсь|опасаюсь|страшусь|не\s+знаю|не\s+уверен[а]?|не\s+могу\s+(?:точно\s+)?сказать)[,.:]?$/i.test(u.trim()))return true;
  return !locatable||!sourceSpans.every(function(s){return reviews.some(function(r){return r.source.some(function(q){return q.origin==='questionnaire'&&q.start!==null&&q.start<=s.start&&q.end>=s.end;});});});
 });});
}
// Снимаем только непосредственно исправленную отметку до деления её на признаки.
// Сохраняем длину строки для привязки к исходным ответам и комментариям.
// Отмена относится к одному выбранному пункту, а не ко всему разделу.
// Маскируем только опровергнутую фразу. Смещения исходных ответов сохраняются.
function scopedCorrections(text,blank){
 var marker=/[ \t]*[·•|][ \t]*/;
 var usuallyNo=/^(?:(?:не\s+(?:знаю|помню)|затрудняюсь\s+ответить)[, ]+)?(?:обычно\s+)?нет[.! ]*$/i;
 var attackNausea=/^(?:беспокоит\s+)?тошнота\s*\/\s*рвота\s+(?:во время|при)\s+головной боли$/i;
 var duration=/^длительность головной боли (?:может достигать\s+)?(?:свыше|более|дольше)\s*3[- ]?[хx]?\s*час[а-яё]*$/i;
 var dental=/^отсутствуют\s+8\s+(?:и|или)\s+более\s+коренных зубов\s*[·•|]\s*(?:только|всего)\s+([1-7](?:\s*(?:или|[-–])\s*[1-7])?)(?=\s*(?:из них|зуб|коренн|[.,]|$))/i;
 return text.replace(/[^\r\n]+/g,function(line){
  var parts=line.split(marker);
  if(parts.length<2)return line;
  // Уточнение о числе зубов сохранится в том же сегменте.
  if(dental.test(line))return line.replace(dental,function(m,count){
   var corrected='Отсутствуют зубы ('+count+')';
   return corrected+blank(m.slice(corrected.length));
  });
  var edits=[],at=0;
  parts.forEach(function(part,i){
   var start=line.indexOf(part,at);at=start+part.length;
   var reply=(parts[i+1]||'').trim(),option=part.trim();
   if((attackNausea.test(option)&&usuallyNo.test(reply)) ||
      (duration.test(option)&&/^нет(?:[.! ]*$|,\s*но\s+[^·]{0,42}напряжени)/i.test(reply))){
    var replyAt=line.indexOf(parts[i+1],at);
    if(duration.test(option)){
     var end=/напряжени/i.test(reply)?replyAt+parts[i+1].search(/но\s+/i):replyAt+parts[i+1].length;
     var durationText='Головная боль до трёх часов';
     edits.push([start,end,durationText+(end<replyAt+parts[i+1].length?',':'')]);
    }else edits.push([start,replyAt+parts[i+1].length]);
   }
  });
  edits.reverse().forEach(function(e){
   var label=e[2]||'';
   line=line.slice(0,e[0])+label+blank(line.slice(e[0]+label.length,e[1]))+line.slice(e[1]);
  });
  return line;
 });
}
function correctedAnswers(text){
 function blank(value){return value.replace(/[^\r\n]/g,' ');}
 text=scopedCorrections(text,blank);
 var mistake=/^(?:я\s+)?(?:перепутал[аи]?|(?:отметил[аи]?|выбрал[аи]?|поставил[аи]?\s+галочку)\s+(?:по\s+ошибке|ошибочно|не\s+туда|случайно)|(?:ошибочно|неправильно|по\s+ошибке)\s+(?:выбрал[аи]?|отметил[аи]?))(?=$|[\s,–—-])/i;
 var relative=/^(?:уточняю,?\s+)?это\s+был[аои]?\s+у\s+(?:брата|сестры|мамы|папы|отца|матери|сына|дочери),?\s+(?:я\s+)?(?:отметил[аи]?|выбрал[аи]?)\s+по\s+ошибке\s*$/i;
 return text.replace(/[^.:;!?\n]+/g,function(segment,start){
  var next=text.slice(start+segment.length,start+segment.length+200).match(/^[.!;][ \t]*(?:\r?\n[ \t]*)?([^.:;!?\n]{1,160})/);
  var comment=next?next[1].trim():'';
  if(segment.length>120)return segment;
  // Ручное исправление в одной строке относится к отметке перед тире.
  // Если в ней несколько самостоятельных жалоб, оставляем их для обычного разбора.
  if(/^\s*(?:тут|здесь|это)\s+(?:неправильно|ошибочно|по ошибке)\s+(?:выбрал[аи]?|отметил[аи]?)\s*$/i.test(segment))return blank(segment);
  if(relative.test(segment.trim()) && /[.!;]\s*$/.test(text.slice(Math.max(0,start-12),start)))return blank(segment);
  var mark=segment.search(/\s*[-–—,]\s*(?=(?:я\s+)?(?:отметил|выбрал|поставил|ошибочно|неправильно|по ошибке|перепутал))/i);
  if(mark<0){
    var inline=segment.match(/\s+(?:я\s+)?(?:выбрал[аи]?|отметил[аи]?)\s+(?:случайно|по ошибке|не туда)(?=,|$)/i);
    if(inline)mark=inline.index;
  }
  if(mark>0&&mistake.test(segment.slice(mark).replace(/^[,–—\s-]+/,''))&&!/[,·•]/.test(segment.slice(0,mark))){
    var end=segment.indexOf(',',mark+1);
    return end<0?blank(segment):blank(segment.slice(0,end+1))+segment.slice(end+1);
  }
  if(!/[,·•]/.test(segment)&&(relative.test(comment)||mistake.test(comment.replace(/^(?:тут|здесь|это)\s+/i,''))))return blank(segment);
  // Явный пересчёт того же объекта отменяет прежний количественный ответ.
  if(/^(?:пересчитал[аи]?|перепроверил[аи]?)[, :–—-]+/i.test(comment)&&
     /отсутству[а-яё]*\s+\d+[^,]{0,40}зуб/i.test(segment)&&
     /отсутству[а-яё]*\s+(?:только\s+)?(?:\d+|одна|один|две|два|три|четыре)\s+(?:восьм[её]рк|зуб)/i.test(comment))return blank(segment);
  return segment;
 });
}
function clinicalText(text,reviews){
 if(!reviews.length)return text;
 var chars=text.split('');reviews.forEach(function(r){r.source.forEach(function(s){
  if(s.origin!=='questionnaire'||s.start===null)return;
  for(var i=s.start;i<s.end;i++)if(chars[i]!=='\n'&&chars[i]!=='\r')chars[i]=' ';
 });});return chars.join('');
}
var api={correctedAnswers:correctedAnswers,clinicalText:clinicalText,create:create,cleanUnknown:cleanUnknown,prepareNotes:prepareNotes,episodes:episodes,classify:classify};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ComplaintContext=api;
})(typeof window!=='undefined'?window:globalThis);
