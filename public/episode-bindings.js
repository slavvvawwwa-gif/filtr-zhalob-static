/* Local semantic relations, before concept merging. No grades, diagnoses or studies here. */
(function(root){
 var PROCEDURE_TARGETS={op_eye:'eye'}; // Migrate other procedure concepts only with their own reviewed full contexts.
 var ANATOMY=[['eye',/^(?:глаз|сетчат|хрустал|роговиц|катаракт)/i],['dental',/^(?:зуб|десн|челюст)/i],['appendix',/^аппендик/i],['tonsil',/^(?:миндалин|гланд|аденоид)/i],['nose',/^(?:нос|перегородк)/i],['ear',/^(?:ух|уш|барабан)/i],['limb',/^(?:колен|сустав|плеч|ног|рук|кист|палец|пальц)/i],['abdomen',/^(?:желуд|киш|желч|печен|печён|селезен|селезён|почк)/i]];
 var ACTION=/^(?:операц|оперир|прооперир|удал|выреза|резекц|ушива|зашива|пересад|трансплант|протезир)/i;
 var EFFECT_BOUNDARY=/^(?:после|затем|потом|стало|начало|начал|темне|потемне|появи|закруж|когда)$/i;
 function pieces(text,commas){var re=commas?/[^,;.!?·]+/g:/[^;.!?·]+/g,m,out=[];while((m=re.exec(text)))out.push({text:m[0],start:m.index});return out;}
 function target(word){for(var i=0;i<ANATOMY.length;i++)if(ANATOMY[i][1].test(word))return ANATOMY[i][0];return null;}
 function procedures(text){
  var events=[];
  pieces(text,true).forEach(function(part){
   var tokens=[],re=/[а-яёa-z]+/gi,m;while((m=re.exec(part.text)))tokens.push({word:m[0],start:m.index,end:m.index+m[0].length});
   var actionCount=tokens.filter(function(t){return ACTION.test(t.word);}).length;
   tokens.forEach(function(t,i){
    if(!ACTION.test(t.word))return;
    var object=null;
    for(var j=i+1;j<Math.min(tokens.length,i+7);j++){
     if(ACTION.test(tokens[j].word)||EFFECT_BOUNDARY.test(tokens[j].word))break;
     var group=target(tokens[j].word);if(group){object={group:group,token:tokens[j],order:'action-object'};break;}
    }
    if(!object)for(var k=i-1;k>=Math.max(0,i-4);k--){
     if(ACTION.test(tokens[k].word)||EFFECT_BOUNDARY.test(tokens[k].word))break;
     var before=target(tokens[k].word);if(before){object={group:before,token:tokens[k],order:'object-action'};break;}
    }
    if(object){
     var start=object.order==='action-object'?t.start:object.token.start,end=object.order==='action-object'?object.token.end:t.end;
     events.push({type:'procedure-object',target:object.group,action:t.word,object:object.token.word,quote:actionCount>1?part.text.slice(start,end).trim():part.text.trim(),ruleId:'local-procedure-object',order:object.order});
    }
   });
   // These names already encode the eye object in the existing operation lexicon.
   var intrinsic=/(?:лазерн[а-яё]*\s+коррекц[а-яё]*|ласик|lasik|витрэктом[а-яё]*|кератопласт[а-яё]*|факоэмульсиф[а-яё]*)/gi,im;
   while((im=intrinsic.exec(part.text)))events.push({type:'procedure-object',target:'eye',action:im[0],object:'eye',quote:im[0],ruleId:'intrinsic-procedure-object',order:'intrinsic'});
  });return events;
 }
 function conditionalSpeech(text){
  var relations=[];
  pieces(text,false).forEach(function(part){
   // A patient explicitly naming stuttering/logoneurosis is independent evidence.
   if(/заика|логоневроз|не\s+только|в\s+спокойном\s+состоянии|без\s+волнения|после\s+инсульт/i.test(part.text))return;
   var effects=/(?:не\s+(?:могу|может)|не\s+получается)\s+(?:сразу\s+)?(?:выговорить|произнести|начать\s+говорить)[^,;.!?·]{0,100}/gi,m;
   while((m=effects.exec(part.text))){
    var prefix=part.text.slice(0,m.index),trigger=/(?:при\s+(?:сильном\s+)?волнении|от\s+волнения|когда\s+волнуюсь|волнуюсь\s+при\s+[^,;.!?·]+|при\s+(?:сильном\s+)?стрессе)/gi,tm,last=null;
    while((tm=trigger.exec(prefix)))last=tm;
    if(!last||prefix.length-last.index>180)continue;
    var effect=m[0].split(/\s+и\s+(?=не\s+|мне\s+|у\s+меня\s+)/i)[0].trim();
    relations.push({type:'conditional-manifestation',trigger:last[0],effect:effect,quote:part.text.trim(),ruleId:'situational-speech-production',interpretation:'speech-hesitation',scope:'this-manifestation'});
   }
  });return relations;
 }
 function inspect(spec,text){
  if(spec.id==='dxn61'){
   var invalid=[],re=/реактивн[а-яё]*\s+состояни[а-яё]*/gi,m;
   while((m=re.exec(text))){
    var rest=text.slice(m.index+m[0].length).split(/[,;.!?·]/)[0],tokens=rest.match(/[а-яё]+/gi)||[];
    if(tokens.slice(0,4).some(function(word){return /^(?:печ[её]н|поджелуд|желуд|кишеч|желчн|почк|почек|селез[её]н)/i.test(word);}))invalid.push({start:m.index,end:m.index+m[0].length+rest.length,type:'medical-state-object',target:'nonpsychiatric-organ',quote:text.slice(m.index,m.index+m[0].length+rest.length),ruleId:'reactive-state-object'});
   }
   if(invalid.length){
    var pieces=[],cursor=0;invalid.forEach(function(r){if(r.start>cursor)pieces.push(text.slice(cursor,r.start));cursor=r.end;});if(cursor<text.length)pieces.push(text.slice(cursor));
    var accepted=pieces.filter(function(t){return new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).test(t);});
    return accepted.length?{accept:true,fragments:accepted,relations:invalid}:{accept:false,reason:'nonpsychiatric-reactive-state',relations:invalid};
   }
  }
  if(spec.id==='upper_vein_prominence'){
   var local=new RegExp(spec.re.source,spec.re.flags.replace(/[gy]/g,'')).exec(text);
   if(local)return {accept:true,fragments:[local[0]],relations:[{type:'manifestation-location',target:'upper-limb',quote:local[0],ruleId:'upper-limb-vein-location'}]};
  }
  var expected=PROCEDURE_TARGETS[spec.id],relations=[];
  if(expected){
   var events=procedures(text),accepted=events.filter(function(e){return e.target===expected;});
   if(events.length&&!accepted.length)return {accept:false,reason:'procedure-object-mismatch',relations:events};
   if(accepted.length)return {accept:true,fragments:accepted.map(function(e){return e.quote;}).filter(function(q,i,a){return a.indexOf(q)===i;}),relations:accepted};
  }
  if(['stutter','speech','anxiety'].indexOf(spec.id)>=0){
   relations=conditionalSpeech(text);
   if(relations.length&&(spec.id==='stutter'||spec.id==='speech'))return {accept:false,reason:'conditional-manifestation-not-diagnosis',relations:relations};
  }
  return {accept:true,relations:relations};
 }
 function functionalText(it){
  var text=it.text||'';
  (it.contextRelations||[]).forEach(function(r){
   if(r.type==='conditional-manifestation'&&r.effect&&r.quote){
    // Only the bound assertion is masked, never an identical phrase in another episode.
    text=text.split(r.quote).join(r.quote.replace(r.effect,' '));
   }
  });
  return text;
 }
 // A continuation must name the same topic; it cannot silently turn into a new complaint.
 var COMMENT_LINKS=[
  {ids:['tooth'],re:/^но\s+если[^.!?]*сладк[^.!?]*бол[ьи][^.!?]*усилив/i},
  {ids:['vision','vision_check'],re:/^(?:там[^.!?]*изменени[^.!?]*зрени|по\s+таблиц[^.!?]*букв)/i},
  {ids:['fracture'],re:/^(?:долго\s+)?восстанавл[^.!?]*(?:ходить|ходьб|опор)/i},
  {ids:['allergy'],re:/^(?:принимаю|пью)[^.!?]*(?:в\s+случае\s+укуса|при\s+аллерги)/i}
  ,{ids:['dyspnea','dysp_insp','dysp_exp'],re:/^физкультур[^.!?]*(?:бег|нагрузк)/i}
  ,{ids:['dyspnea','dysp_insp','dysp_exp'],re:/^ну\s+мне\s+кажется[^.!?]*нагрузк[^.!?]*(?:усилива|появля)/i}
  ,{ids:['social_anx'],re:/^только\s+люд[а-яё]*[^.!?]*испортить\s+(?:(?:мне|ему|ей|нам|им)\s+)?настроени/i}
 ];
 function commentOwner(lastSet,text){
  if((lastSet||[]).length===1 && /^(?:например\s*:|конкретно\s+с\s+утверждением|мне\s+кажется,?\s+что\s+(?:вс[её]\s+)?это\s+(?:пошло|началось|связано))/i.test(text))return lastSet[0];
  for(var i=0;i<COMMENT_LINKS.length;i++){
   var rule=COMMENT_LINKS[i];if(!rule.re.test(text))continue;
   var found=(lastSet||[]).filter(function(it){return rule.ids.indexOf(it.id)>=0;});
   if(found.length===1)return found[0];
  }
  return null;
 }
 function leadingCommentOwner(lastSet,text){
  var found=(lastSet||[]).filter(function(it){return ['dyspnea','dysp_insp','dysp_exp'].indexOf(it.id)>=0;});
  return found.length===1&&/^тяжело\s+да[её]тся\s+физическ[а-яё]*\s+активност/i.test(text)?found[0]:null;
 }
 // A single reported episode can be refined by an explicit denial of full loss.
 // A later, separately introduced episode closes this scope.
 function partialEpisodes(text){
  var out=[],offset=0; text.split('\n').forEach(function(line){
   var deny=/до\s+конца\s+сознани[ея]\s+не\s+потерял[а-яё]*/gi,m;
   while((m=deny.exec(line))){
    var anchor=/ранее\s+терял[а-яё]*\s+сознани[ея]/gi,a,start=-1;
    while((a=anchor.exec(line))&&a.index<m.index)start=a.index;
    if(start<0)continue;
    var tail=line.slice(m.index+m[0].length),next=/(?:отдельно[^.!?]{0,35}(?:эпизод|обморок)|в\s+(?:другой|следующий)\s+раз|был\s+(?:второй|другой)\s+эпизод)/i.exec(tail),end=next?m.index+m[0].length+next.index:line.length;
    out.push({start:offset+start,end:offset+end,quote:line.slice(start,end),ruleId:'explicit-partial-consciousness',from:'syncope',to:'presyncope'});
   }offset+=line.length+1;
  });return out;
 }
 function supportingInfo(text){
  if(/^(?:в\s+\d{4}(?:\s+или\s+\d{4})?\s+году\s+)?(?:я\s+)?(?:был|была|проходил|прош[её]л)[^.;!?]{0,20}(?:фгдс|эгдс)[.!?]?$/i.test(text))return {label:'Сведения о проведённой ЭГДС',type:'examination-history'};
  if(/^(?:у\s+меня\s+)?(?:есть|имеется)[^.;!?]{0,45}амбулаторн[а-яё]*\s+карт[а-яё]*[^.;!?]*(?:могу|готов)[^.;!?]*(?:фото|копи|страниц)[^.;!?]*[.!?]?$/i.test(text))return {label:'Наличие медицинских документов',type:'document-availability'};
  if(/^в\s+остальн[а-яё]*\s+вс[её]\s+жалоб[а-яё]*[^.;!?]*(?:указан|описан)[^.;!?]*[.!?]?$/i.test(text))return {label:'Ссылка на ранее описанные жалобы',type:'prior-text-reference'};
  return null;
 }
 function annotateClinicalContext(item){
  (item.units||[]).forEach(function(unit){
   var unitText=(unit.t||[]).join(' · ');
   // Explicit local explanations can arrive as separate exported answer
   // fragments. Apply them after answer ownership is reconstructed, per unit.
   if(item.id==='clubbing'&&/(?:только\s+при\s+(?:ушиб[а-яё]*|замерзан|замерз)|(?:ушиб[а-яё]*|замерзан|замерз)[^.;·]{0,35}\s+только)/i.test(unitText)){
    unit.contextExclusions=unit.contextExclusions||[];if(unit.contextExclusions.indexOf('pulmo')<0)unit.contextExclusions.push('pulmo');
    unit.contextRelations=(unit.contextRelations||[]).concat({type:'local-explanation',direction:'pulmo',reason:'Изменение появляется только после ушиба или на холоде и не описывает постоянное утолщение концевых фаланг',ruleId:'clubbing-not-persistent-after-trauma-or-cold',quote:unitText});
   }
   // “My leg switches off for a second” describes a limb event, not loss of
   // consciousness. A separate genuine fainting episode in another answer
   // remains eligible for cardiology.
   if(item.id==='syncope'&&/(?:нога|рука|конечност[а-яё]*)[^.;·\n]{0,45}(?:отключа[а-яё]*|отнима[а-яё]*)|(?:отключа[а-яё]*|отнима[а-яё]*)[^.;·\n]{0,45}(?:нога|рука|конечност[а-яё]*)/i.test(unitText)&&!/(?:сознани[ея]|обморок|потер[яи]\s+сознани)/i.test(unitText)){
    unit.contextExclusions=unit.contextExclusions||[];if(unit.contextExclusions.indexOf('cardio')<0)unit.contextExclusions.push('cardio');
    unit.contextRelations=(unit.contextRelations||[]).concat({type:'anatomical-scope',direction:'neuro',reason:'Отключение конечности не означает потерю сознания',ruleId:'limb-switch-off-is-not-syncope',quote:unitText});
   }
   (unit.t||[]).forEach(function(text){
    // Два разных места отёка могут быть записаны в одном ответе.
    if(item.id==='edema'&&/(?:век[аи]?|глаз)[^.;!?]*[.;!?]/i.test(text)){
     var legParts=text.split(/(?<=[.!?;])\s+/).filter(function(part){
      return /голен|лодыж|отекают\s+(?:обе\s+)?ноги|от[её]к[а-яё]*\s+(?:обеих\s+)?ног/i.test(part);
     });
     if(legParts.length)(unit.vascularText||(unit.vascularText=[])).push({original:text,selected:legParts.join(' ')});
    }
    var excludes=[];
    // A single row may contain independent episodes. Use the location of
    // each fragment instead of propagating it across all swelling complaints.
    if(item.id==='edema'){
     var legs=/(?:ног[аиу]|ногах|голен[а-яё]*|лодыж[а-яё]*|стоп[а-яё]*|нижн[а-яё]*\s+конечност|икр[а-яё]*)(?![а-яё])/i;
     var lids=/(?:^|[^а-яё])(?:веко|века|веки|век|век[а-яё]*\s+глаз|под\s+глазами|вокруг\s+глаз)(?![а-яё])/i;
     var hasLegs=legs.test(text),hasLids=lids.test(text);
     if(hasLids&&!hasLegs){
      excludes.push('vasc');
      if(/цветени|пыльц|аллерг|бер[её]з|весной|весн[а-яё]*\s+на\s+улице/i.test(text))excludes=excludes.concat(['cardio','endo','urol','rheum','derm']);
     }
     if(/без\s+(?:(?:сыпи|зуда|покраснения|высыпаний)[,\s]+(?:и\s+)?){0,5}от[её]к/i.test(text)&&!/(?:отекают|отекает|отекал[аи]?|от[её]к[аи]?\s+(?:ног|стоп|голен))/i.test(text))
       excludes=excludes.concat(['vasc','endo','urol','cardio','rheum','derm','allergy']);
     if(!hasLegs&&!hasLids&&lids.test(unitText)&&/(?:пыльц|бер[её]з|цветени|аллерг|молок[ао])/.test(text.toLowerCase()))excludes.push('vasc');
    }
    if(item.id==='skin_irrit'&&/(?:зуд\s+(?:в\s+)?глаз|чешутся\s+глаза|слезотечени|от[её]к\s+век)/i.test(text)&&!/(?:кож|высып|папул|крапивниц|дерматит|покраснени[а-яё]*\s+лица|сыпь)/i.test(text))excludes=excludes.concat(['derm','rheum','endo']);

    // Melena/black stool is a GI observation, not hematologic bleeding by itself.
    // Scope the exclusion to this answer unit so a separate red-blood answer can
    // still contribute independently to a hematology profile.
    if(item.id==='gi_blood'&&/(?:ч[её]рн[а-яё]*\s+стул|мелен[а-яё]*)/i.test(text)&&!/(?:кров|кровя|прожилк|бордов)/i.test(text)){unit.contextExclusions=unit.contextExclusions||[];if(unit.contextExclusions.indexOf('hemat')<0)unit.contextExclusions.push('hemat');unit.contextRelations=(unit.contextRelations||[]).concat({type:'specialty-scope',direction:'gastro',reason:'Цвет стула без отдельного сообщения о крови относится к гастроэнтерологии',ruleId:'black-stool-gi-only',quote:text});}
    if(['vomit','nausea'].indexOf(item.id)>=0){
     if(/(?:на\s+фоне|во\s+время|при)\s+головн[а-яё]*\s+бол/i.test(text)){excludes=excludes.concat(['gastro','urol']);(unit.contextDetails||(unit.contextDetails=[])).push({text:text,direction:'neuro',concept:'headache'});}
     else if(/(?:связан[а-яё]*\s+с\s+при[её]мом\s+пищ|на\s+(?:высоте|пике)\s+боли\s+в\s+животе|повышени[а-яё]*\s+температуры\s+тела,\s*тошнот[а-яё]*,\s*рвот[а-яё]*,\s*общую\s+слабость)/i.test(text)&&!/головн[а-яё]*\s+бол|мигрен/i.test(text))excludes.push('neuro');
     else if(/после\s+завтрак|после\s+(?:при[её]ма\s+)?пищ|непереваренн[а-яё]*\s+пищ|рвота\s+приносит\s+облегчени/i.test(text))excludes.push('neuro');
     // A single free-text answer can describe both abdominal vomiting and a
     // separate migraine episode. Remove only the explicitly headache-linked
     // clause from GI evidence; keep the independent abdominal symptom intact.
     var mixedMigraine=/(?:рвот|тошнот)[^·;.!?\n]{0,100}(?:боли?\s+в\s+живот|животн[а-яё]*\s+бол)|(?:боли?\s+в\s+живот|животн[а-яё]*\s+бол)[^·;.!?\n]{0,100}(?:рвот|тошнот)/i.test(text);
     if(mixedMigraine){var migraineClause=/(?:,?\s*)(?:если|когда)\s+(?:у\s+меня\s+)?голов[а-яё]*\s+забол[а-яё]*[^·;.!?\n]*(?:рвот|тошнот|рефлекс)[^·;.!?\n]*/i.exec(text);if(migraineClause){(unit.contextFragmentRemovals||(unit.contextFragmentRemovals=[])).push({fragment:migraineClause[0],directions:['gastro','urol'],reason:'Отдельный мигренозный эпизод не считается самостоятельной ЖКТ-рвотой',ruleId:'mixed-abdominal-and-migraine-vomiting'});(unit.contextRelations||(unit.contextRelations=[])).push({type:'episode-scope',scope:'fragment',direction:'neuro',concept:'headache',quote:migraineClause[0],ruleId:'mixed-abdominal-and-migraine-vomiting'});}}
    }
    if(item.id==='lbp'&&/протрузи|нервн[а-яё]*\s+кореш|с\s+распространени[а-яё]*\s+в\s+(?:рук|ног)|нога\s+слушается|позвоночник|отда[а-яё]*\s+в\s+(?:рук|ног)/i.test(text))excludes.push('urol');
    if(item.id==='lbp'&&/^(?:(?:одна|правая|левая)\s+)?(?:ног[а-яё]*|конечност[а-яё]*)\s+(?:слушается|работает)\s+хуже/i.test(text))excludes.push('ortho');
    if(item.id==='bp'&&/брадикарди/i.test(text)&&/пульс/i.test(text))excludes.push('urol');
    if(excludes.length)(unit.contextFragmentExclusions||(unit.contextFragmentExclusions=[])).push({text:text,directions:excludes,reason:'Пояснение связывает проявление с другим клиническим контекстом'});
   });
  });
  (item.units||[]).forEach(function(unit){
   // A questionnaire example of a feared interpretation is not a bodily complaint.
   var answer=unit.answer,spans=unit.spans||[];
   if(answer&&answer.questionId==='6a0a301d-90f7-4534-a734-159f6790bdd1'&&item.spec.home!=='psych'&&spans.length&&spans.every(function(span){return span.source.start>=answer.start&&span.source.end<=answer.labelEnd;})){
    unit.contextOnlyDirections=['psych'];
    unit.contextRelations=(unit.contextRelations||[]).concat({type:'cognitive-appraisal-example',quote:unit.t.join(' · '),ruleId:'questionnaire-psychological-appraisal'});
   }
   if(item.id==='syncope'&&!/после\s+(?:плох[а-яё]*\s+сна|недосып)|судорог|спутан|дезориент|прикус|завис|ранее\s+терял/i.test(unit.t.join(' · ')))unit.copyExclusions=['neuro'];
  });
  if(item.id!=='skin_irrit'||item.family)return;
  var groups={};
  (item.units||[]).forEach(function(unit){
   var key=unit.sourceSection||item.block;
   (groups[key]||(groups[key]=[])).push(unit);
  });
  Object.keys(groups).forEach(function(key){
   var units=groups[key],text=units.map(function(unit){return unit.t.join(' · ');}).join(' · ');
   var skin=/высыпан|сыпь|сыпи/i.test(text);
   var relation=/(?:высыпан[а-яё]*|сыпь|сыпи)[^.!?]{0,80}(?:провоцир|возника|появля)|провоцир[^.!?]{0,40}(?:высыпан|сыпь|сыпи)/i.test(text);
   var exposure=/контакт[^.!?]{0,60}(?:растени|пыль|пылью|пух)|продукт|антибиот|цветени|при[её]м[а-яё]*\s+пищ|материал|раздражител/i.test(text);
   var denied=/не\s+(?:провоцир|связан)[^.!?]{0,80}(?:растени|пыль|пух|продукт|антибиот|цветени)/i.test(text);
   if(!skin||!relation||!exposure||denied)return;
   units.forEach(function(unit){
    unit.contextExclusions=['rheum'];
    unit.contextRelations=(unit.contextRelations||[]).concat({
     type:'reported-provocation',scope:'this-source-skin-episode',
     reason:'Кожное проявление описано с контактными, пищевыми или лекарственными провоцирующими факторами; само по себе не является специфическим системным признаком',
     quote:unit.t.join(' · '),source:(unit.spans||[]).map(function(span){return span.source;})
    });
   });
  });
 }
 // Resolve an answer's explicit meaning before merging concepts into disease profiles.
 // Evidence belongs to this answer; only an immediately following location option can refine its generic parent.
 function refineAnswers(blocks,KB){
  var byId={};KB.SPECS.forEach(function(spec){byId[spec.id]=spec;});
  function unique(values){return values.filter(function(v,i,a){return a.indexOf(v)===i;});}
  function rebuild(item){item.texts=unique([].concat.apply([],(item.units||[]).map(function(u){return u.t;})));item.text=item.texts.join(' · ');item.hasCx=item.units.some(function(u){return u.s==='cx';});item.hasHx=item.units.some(function(u){return u.s==='hx';});delete item.contextFacts;}
  blocks.forEach(function(block){
   var groups={};
   function groupKey(unit){return unit.answer?unit.sourceSection+'|'+unit.answer.id:unit.localContextKey||null;}
   block.items.forEach(function(item){
    var previous=null;
    (item.units||[]).forEach(function(unit){
     var spans=unit.spans||[],first=spans[0]&&spans[0].source,last=spans.length&&spans[spans.length-1].source;
     if(unit.answer||!first||!last){previous=null;return;}
     // Only immediately adjacent occurrences of the same complaint, without another answer between them.
     var adjacent=previous&&previous.sourceSection===unit.sourceSection&&first.start>=previous.end&&first.start-previous.end<=3;
     unit.localContextKey=adjacent?previous.key:(unit.sourceSection||block.id)+'|'+item.id+'|free-'+first.start;
     previous={key:unit.localContextKey,end:last.end,sourceSection:unit.sourceSection};
    });
   });
   block.items.forEach(function(item){(item.units||[]).forEach(function(unit){
    var key=groupKey(unit);if(!key)return;
    var group=groups[key]||(groups[key]={texts:[],comments:[]});
    if(!unit.answer){group.comments=group.comments.concat(unit.t||[]);return;}
    (unit.t||[]).forEach(function(t){group.texts.push(t);});
    (unit.spans||[]).forEach(function(span){if(span.source.start>=unit.answer.labelEnd&&span.source.end<=unit.answer.end)group.comments.push(span.text);});
    (unit.commentFacts||[]).forEach(function(fact){if(fact.source.start>=unit.answer.labelEnd&&fact.source.end<=unit.answer.end)group.comments.push(fact.text);});
   });});
   function comments(unit){var g=groups[groupKey(unit)];return unique(g?g.comments:unit.t||[]);}
   function thermalSkin(text){return /(?:горяч|т[её]пл)[а-яё]*\s+(?:душ|ванн|вод)/i.test(text)&&/(?:вс[её]\s+тел|по\s+всему\s+тел)/i.test(text)&&/пятн|высыпан|сыпь|чеш|зуд/i.test(text)&&!/(?:не\s+после|не\s+связан[а-яё]*\s+с)[^.!?]{0,25}(?:душ|ванн|вод)/i.test(text);}
   var additions=[];
   block.items.forEach(function(item){
    if(item.family)return;
    var moved=[],moves=[];
    (item.units||[]).forEach(function(unit){
     var detail=comments(unit),comment=detail.join(' · '),text=unit.t.join(' '),target=null,reason='';
     if(item.id==='g_pain'){
      var location=/в\s+(?:области\s+)?пах(?:у|а)(?![а-яё])|пахов[а-яё]*\s+област|надлобков[а-яё]*\s+област|над\s+лобком/i;
      var mixed=/эпигастр|подребер|подр[её]бер|(?:в\s+)?желудк|около\s+пупка|отда[а-яё]*[^.!?]{0,35}(?:пах|лобк)/i;
      if(location.test(text)&&!mixed.test(text)&&!/(?:не\s+в\s+(?:области\s+)?пах|не\s+над\s+лобком)/i.test(text)){target='gyn_pain';reason='Локализация той же боли уточнена как паховая/надлобковая область';}
     }
     if(item.id==='raynaud'&&thermalSkin(comment)&&!/на\s+холод|от\s+холод|рейно|эритромелалг|акроцианоз/i.test(comment)){target='skin_irrit';reason='Пояснение описывает распространённую кожную реакцию после горячей воды, а не изменение цвета пальцев';}
     if(item.id==='skin_irrit'&&thermalSkin(comment)){
      unit.contextExclusions=unique((unit.contextExclusions||[]).concat('rheum'));
      unit.contextRelations=(unit.contextRelations||[]).concat({type:'reported-provocation',scope:'this-answer',ruleId:'local-thermal-skin-context',quote:comment});
     }
     if(target)moves.push({unit:unit,target:target,reason:reason,detail:target==='skin_irrit'?detail:null});
    });
    // A location option refines only a generic answer immediately before it, never a preceding free explanation.
    moves.slice().forEach(function(move){
     if(move.target!=='gyn_pain'||!move.unit.answer||!/^в\s/i.test(move.unit.answer.label))return;
     (item.units||[]).forEach(function(parent){
      if(parent===move.unit||!parent.answer||parent.sourceSection!==move.unit.sourceSection||parent.answer.end!==move.unit.answer.start)return;
      if(comments(parent).length||moves.some(function(m){return m.unit===parent;}))return;
      moves.push({unit:parent,target:move.target,reason:move.reason,detail:null,linkedAnswer:move.unit.answer.id});
     });
    });
    moves.sort(function(a,b){return item.units.indexOf(a.unit)-item.units.indexOf(b.unit);});
    moves.forEach(function(move){
     if(!byId[move.target])return;
     var unit=Object.assign({},move.unit),relation={type:'answer-refinement',from:item.id,to:move.target,reason:move.reason,ruleId:'explicit-local-answer-refinement',quote:move.unit.t.join(' · '),answerId:move.unit.answer&&move.unit.answer.id,linkedAnswer:move.linkedAnswer||null};
     unit.refinedFrom={id:item.id,texts:move.unit.t.slice()};unit.contextRelations=(unit.contextRelations||[]).concat(relation);
     if(move.detail&&move.detail.length)unit.t=move.detail.slice();
     if(move.target==='gyn_pain'&&unit.answer&&/^в\s/i.test(unit.answer.label))unit.t=[unit.answer.label].concat(comments(move.unit));
     if(move.target==='skin_irrit')unit.contextExclusions=unique((unit.contextExclusions||[]).concat('rheum'));
     additions.push({id:move.target,spec:byId[move.target],units:[unit],family:false,block:item.block,contextRelations:[relation],contextMentions:[]});moved.push(move.unit);
    });
    if(moved.length){item.units=item.units.filter(function(u){return moved.indexOf(u)<0;});rebuild(item);}
   });
   block.items=block.items.filter(function(item){return item.units.length;});
   additions.forEach(function(addition){
    var same=block.items.filter(function(item){return item.id===addition.id&&!item.family;})[0];
    if(same){same.units=same.units.concat(addition.units);same.contextRelations=(same.contextRelations||[]).concat(addition.contextRelations);rebuild(same);}
    else{rebuild(addition);block.items.push(addition);}
   });
  });
 }
 function eventContextAllowed(config,members){
  if(!config)return true;
  var own=members.filter(function(member){return !member.it.family;});
  if(own.some(function(member){return (config.anchors||[]).indexOf(member.it.id)>=0;}))return true;
  return own.some(function(member){
   if((config.events||[]).indexOf(member.it.id)<0)return false;
   return (member.it.units||[]).some(function(unit){
    var text=unit.t.concat((unit.commentFacts||[]).map(function(f){return f.text;})).join(' · ');
    if(/без\s+последств|полностью\s+восстанов/i.test(text))return false;
    return /(?:после|с\s+момента)[^.!?]{0,20}(?:операц|вмешательств|резекц)[^.!?]{0,100}(?:сохраня|появи|остал|продолжа|наруш|не\s+проход)/i.test(text)||/послеоперационн[а-яё]*[^.!?]{0,50}(?:боли|нарушени|осложнени|свищ)/i.test(text);
   });
  });
 }

 function unitTexts(unit,direction){
  if((unit.contextExclusions||[]).indexOf(direction)>=0||unit.contextOnlyDirections&&unit.contextOnlyDirections.indexOf(direction)<0)return [];
  return (unit.t||[]).filter(function(text){return !(unit.contextFragmentExclusions||[]).some(function(rule){return rule.text===text&&rule.directions.indexOf(direction)>=0;});}).map(function(text){return (unit.contextFragmentRemovals||[]).reduce(function(current,rule){return rule.directions.indexOf(direction)>=0?current.replace(rule.fragment,' '):current;},text).trim();}).filter(Boolean).map(function(t){
   var scoped=direction==='vasc'&&(unit.vascularText||[]).find(function(e){return e.original===t;});
   return scoped?scoped.selected:t;
  });
 }
 function directionAllowed(item,direction){var units=item.units||[];return !units.length||units.some(function(unit){return unitTexts(unit,direction).length>0;});}
 function directionText(item,direction){return (item.units||[]).length?[].concat.apply([],(item.units||[]).map(function(unit){return unitTexts(unit,direction);})).join(' · '):item.text||'';}

 var api={refineAnswers:refineAnswers,eventContextAllowed:eventContextAllowed,unitTexts:unitTexts,directionText:directionText,annotateClinicalContext:annotateClinicalContext,directionAllowed:directionAllowed,inspect:inspect,functionalText:functionalText,commentOwner:commentOwner,leadingCommentOwner:leadingCommentOwner,supportingInfo:supportingInfo,partialEpisodes:partialEpisodes};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.EpisodeBindings=api;
})(typeof window!=='undefined'?window:globalThis);
