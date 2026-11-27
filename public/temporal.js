/* Scoped temporal facts. Clinical thresholds and significant-history lists stay in the rules engine. */
(function(root){
 var ORTHO=/^(bone_limb|fracture|ankylosis|rom|hand|joint_pain|disloc|nerve_inj)$/;
 var PAST=/(?:^|\s)(?:раньше|ранее|в\s+прошлом|был[аои]?|были|хромал[аи]?)(?:\s|[,.;:]|$)/i;
 var NOW=/(?:сейчас|теперь|до\s+сих\s+пор|по[\s-]прежнему|остал[а-яё]*|сохраня[а-яё]*)/i;
 var CLOSE=/(?:перестал[аи]?\s+хромать|(?:больше|уже|давно)\s+не\s+хромаю)(?=$|[\s,.;])|(?:сейчас|теперь|на\s+данный\s+момент)\s+(?:(?:вс[её]|уже|я)\s+)?(?:нормально|хорошо|не\s+хромаю|хромот[а-яё]*\s+нет|(?:хожу|двигаюсь)\s+нормально)(?=$|[\s,.;])/i;
 var PHYSICAL=/не\s+(?:могу|может)\s+(?:нормально\s+)?(?:ходить|идти|встать|наступить|согнуть|разогнуть|поднять|двигать|пользоваться)|(?:нога|рука|колено|локоть|сустав|палец)[а-яё]*\s+(?:полностью\s+)?не\s+(?:сгиба|разгиба|поднима|двига)[а-яё]*/i;
 var LIMP=/(?:^|\s)(?:(?:отмечаю|беспокоит)\s+(?:у\s+себя\s+)?хромот[а-яё]*|хромаю|хромает|хромота\s+(?:сохраняется|осталась)|(?:осталась|сохраняется)\s+хромота)(?=$|[\s,.;])/i;
 var NEGATIVE=/не\s+хромаю|(?:нет|без)\s+(?:сейчас\s+)?(?:хромот|ограничени|нарушени|дефект|рубц|шрам|деформаци)[а-яё]*|(?:хромот|ограничени|нарушени|дефект|рубц|шрам|деформаци)[а-яё]*(?:\s+(?:движений|функции|сейчас))?\s+(?:нет|не\s+остал[а-яё]*|не\s+сохраня[а-яё]*)/i;
 function apply(it,facts,readers){
  var s=it.spec||{};if(it.family||s.family||s.dx||s.hx==='verified'||s.num||s.isNum||/^num_/.test(it.id||'')||s.sig==='context')return facts;
  var t=it.text||'',eligible=ORTHO.test(it.id||''),limpItem=it.id==='bone_limb'&&/хром/i.test(t+' '+(it.originalText||''));
  var globalClose=/(?:сейчас|теперь|на\s+данный\s+момент)\s+(?:(?:вс[её]|уже)\s+)?(?:нормально|хорошо)(?=$|[\s,.;])/i;
  var extraClose=globalClose.test(t)||(limpItem&&CLOSE.test(t)),closed=facts.resolved||extraClose;
  if(!eligible&&!extraClose)return facts;
  var separated=t.replace(/,?\s+(?=(?:сейчас|теперь|на\s+данный\s+момент)\s)/gi,'; ');
  var parts=separated.split(/[.;·\n]+|,\s*(?:но|а|зато|однако)\s+/i).filter(Boolean),physical=[],limp=[],evidence=[],lastClose=-1;
  parts.forEach(function(part,i){if(readers.resolved.test(part)||globalClose.test(part)||(limpItem&&CLOSE.test(part)))lastClose=i;});
  parts.forEach(function(part,i){
   var current=(!PAST.test(part)||NOW.test(part))&&i>lastClose;
   if(current&&PHYSICAL.test(part))physical.push(part.trim());
   if(current&&LIMP.test(part)&&!NEGATIVE.test(part))limp.push(part.trim());
  });
  if(!eligible){physical=[];limp=[];}
  if(!closed&&!physical.length&&!limp.length){
   if(limpItem&&PAST.test(t)&&!NOW.test(t)){facts.past=true;facts.current=false;facts.temporal={status:'past',function:'unspecified',evidence:[{quote:t,ruleId:'explicit-past-limp'}]};}
   return facts;
  }
  var positive=physical.length||limp.length,probe=parts.map(function(part,i){
   if(NEGATIVE.test(part)&&!PHYSICAL.test(part))return '';
   if(closed&&i<=lastClose&&/(хром|ограничени)/i.test(part)&&!/(рубец|шрам|дефект|деформаци)/i.test(part))return '';
   if(closed&&!positive)return part.replace(/хромот[а-яё]*|ограничени[а-яё]*/gi,' ');
   return part;
  }).join(' · ');
  var residual=closed?readers.residual.test(probe)||!!positive:facts.residual;
  if(closed&&!positive){
   facts.resolved=true;facts.current=false;facts.past=true;facts.residual=residual;
   if(!residual){facts.functionalFlag=false;facts.persistentFlag=false;}
   facts.dysfunction=readers.dysfunction.test(probe);
   var closure=parts.filter(function(part){return readers.resolved.test(part)||globalClose.test(part)||(limpItem&&CLOSE.test(part));});
   (closure.length?closure:[t]).forEach(function(quote){evidence.push({quote:quote.trim(),ruleId:'explicit-resolution-scoped'});});
  }
  if(eligible&&positive){
   facts.current=true;facts.residual=!!(closed||PAST.test(t)||readers.residual.test(t.replace(/хромот[а-яё]*/gi,' ')));
   if(physical.length){facts.functionalFlag=true;facts.dysfunction=true;facts.episodeFunction=true;}
   physical.concat(limp).forEach(function(quote){evidence.push({quote:quote,ruleId:'current-positive-consequence'});});
  }
  if(extraClose)facts.resolved=true;
  if(eligible&&/срос[а-яё]*|зажил[а-яё]*/i.test(t)&&positive){facts.resolved=true;facts.residual=true;}
  var antecedent=/перелом|травм|операци|срос[а-яё]*|зажил[а-яё]*|с\s+тех\s+пор|остал[а-яё]*|сохраня[а-яё]*|до\s+сих\s+пор/i.test(t);
  if(closed&&positive&&!antecedent){facts.resolved=false;facts.residual=false;}
  var recurrent=!!(closed&&positive&&parts.some(function(part,i){return i>lastClose&&/снова|опять|возобнов/i.test(part)&&(PHYSICAL.test(part)||LIMP.test(part));}));
  if(recurrent){facts.resolved=false;facts.residual=false;facts.many=true;facts.recurring=true;}
  var events=[];
  if(lastClose>=0){var closing=parts[lastClose].trim(),sameSymptom=parts.slice(0,lastClose+1).some(function(part){return new RegExp((s.re||/a^/).source,'i').test(part);});events.push({state:'resolved',role:sameSymptom?'symptom':'related-closure',conceptId:sameSymptom?it.id:null,quote:closing});}
  parts.forEach(function(part){if(/(?:перелом[^.;]{0,35}срос|срос[а-яё]*[^.;]{0,20}перелом)/i.test(part))events.push({state:'healed',role:'antecedent',conceptId:'fracture',quote:part.trim()});});
  physical.concat(limp).forEach(function(quote){events.push({state:'current',role:facts.residual?'current-consequence':'symptom',conceptId:it.id,quote:quote});});
  facts.temporal={status:recurrent?'recurrent':facts.resolved?(facts.residual?'resolved-with-consequences':'resolved'):(positive?'current':'unspecified'),function:physical.length?'impaired':closed&&!residual?'no-current-complaint':'unspecified',evidence:evidence,events:events};
  return facts;
 }
 // Time is independent of clinical significance: a rare current complaint can remain doubtful.
 // A closed episode is not current unless the scoped facts explicitly retain a current consequence.
 function state(facts){
  var f=facts||{},t=f.temporal||{},currentConsequence=(t.events||[]).some(function(e){return e.state==='current';});
  var current=!!f.current&&(!f.resolved||currentConsequence);
  return {source:'context-facts',ruleId:'temporal-state-v1',state:current?'current':f.resolved?'resolved':f.past?'past':'unspecified',
   current:current,past:!!f.past,resolved:!!f.resolved,residual:!!f.residual,
   frequency:f.dailyFrequency?'daily':f.veryRare?'veryRare':f.rare?'rare':f.many?'recurring':f.once?'once':'unspecified'};
 }
 var api={apply:apply,state:state};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TemporalContext=api;
})(typeof window!=='undefined'?window:globalThis);
