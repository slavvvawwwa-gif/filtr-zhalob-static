/* Resolve already prescribed imaging against its own evidence. Never creates an indication. */
(function(root){
  var B=typeof module!=='undefined'&&module.exports?require('./episode-bindings'):root.EpisodeBindings;
  var spine=[
    {key:'cervical',name:'шейного',re:/шейн[а-яё]*(?:\s+(?:отдел|позвон)|(?=\s*(?:[,;]|\s+и\s+)[^.;·]{0,45}отдел))|шейно[-\s]*грудн|цервик|(^|[^а-яё])ше[яиюе](?![а-яё])|(?:^|[^a-zа-яё0-9])[CС]\s*\d{1,2}(?!\d)/i},
    {key:'thoracic',name:'грудного',re:/грудн[а-яё]*(?:\s+(?:отдел|позвон)|(?=\s*(?:[,;]|\s+и\s+)[^.;·]{0,45}отдел))|торакал|между\s+лопат|(?:^|[^a-zа-яё0-9])(?:Th|T)\s*\d{1,2}(?!\d)/i},
    {key:'lumbosacral',name:'пояснично-крестцового',re:/пояснично[\s-]*крестцов/i},
    {key:'lumbar',name:'поясничного',re:/поясни[а-яё]*|люмбал|низ\s+спины|нижн[а-яё]*\s+(?:част[а-яё]*\s+)?спин|(?:^|[^a-zа-яё0-9])L\s*\d{1,2}(?!\d)/i},
    {key:'sacral',name:'крестцового',re:/крестцов|(?:^|[^a-zа-яё0-9])S\s*\d{1,2}(?!\d)/i},
    {key:'coccygeal',name:'копчикового',re:/копчик/i}
  ];
  var joints=[
    {re:/колен[а-яё]*/gi,plural:'коленных суставов',singular:'коленного сустава'},
    {re:/голеностоп[а-яё]*/gi,plural:'голеностопных суставов',singular:'голеностопного сустава'},
    {re:/тазобедрен[а-яё]*/gi,plural:'тазобедренных суставов',singular:'тазобедренного сустава'},
    {re:/плеч[а-яё]*/gi,plural:'плечевых суставов',singular:'плечевого сустава'},
    {re:/(?:локт|локот)[а-яё]*/gi,plural:'локтевых суставов',singular:'локтевого сустава'},
    {re:/(?:лучезапяст|запяст)[а-яё]*/gi,plural:'лучезапястных суставов',singular:'лучезапястного сустава'},
    {re:/кист(?:ей|и|ь|ях|ям|ями)(?![а-яё])/gi,plural:'суставов кистей'},
    {re:/сустав[а-яё]*\s+стоп[а-яё]*/gi,plural:'суставов стоп'}
  ];
  var bones=[[/предплеч/i,'предплечья'],[/ключиц/i,'ключицы'],[/р[её]бр/i,'рёбер'],[/череп/i,'черепа'],[/бедренн[а-яё]*\s+кост/i,'бедренной кости'],[/большеберцов/i,'большеберцовой кости'],[/малоберцов/i,'малоберцовой кости'],[/плечев[а-яё]*\s+кост/i,'плечевой кости'],[/пяточн/i,'пяточной кости'],[/голен(?!остоп)/i,'голени'],[/бедр/i,'бедра'],[/кист(?:и|ь|ей)(?![а-яё])/i,'кисти'],[/стоп/i,'стопы'],[/таз(?!обедр)/i,'таза']];
  var facet=/дугоотрост|дугоотросч|фасеточ|межпозвон[а-яё]*\s+сустав|сустав[а-яё]*\s+позвоноч/i;
  function positive(text,re){
    var m=re.exec(text);if(!m)return false;
    var before=text.slice(Math.max(0,m.index-55),m.index).split(/[,;.!?·]/).pop(),after=text.slice(m.index+m[0].length,m.index+m[0].length+50).split(/[,;.!?·]/)[0];
    return !/(?:не\s+(?:болит|болят|беспокоит|беспокоят)|нет\s+бол[а-яё]*)[^.;·]{0,25}$/i.test(before)&&!/^\s*(?:(?:отдел[а-яё]*|позвоночник[а-яё]*)\s*){0,2}(?:не\s+(?:болит|болят|беспокоит|беспокоят)|нет|отсутству)/i.test(after);
  }
  function spineTargets(texts){
    var found={};texts.forEach(function(text){
      var compound=positive(text,spine[2].re),rest=compound?text.replace(/пояснично[\s-]*крестцов[а-яё]*/gi,''):text;
      spine.forEach(function(site){if(positive(site.key==='lumbar'||site.key==='sacral'?rest:text,site.re))found[site.key]=site.name;});
    });if(found.lumbosacral)delete found.lumbar;return Object.keys(found).map(function(k){return found[k];});
  }
  function jointTargets(texts){
    var found={};texts.forEach(function(text){joints.forEach(function(site,index){site.re.lastIndex=0;var m;while((m=site.re.exec(text))){
      var local=new RegExp(site.re.source,'i');if(!positive(text.slice(Math.max(0,m.index-55),m.index+m[0].length+50),local))continue;
      var nearby=text.slice(Math.max(0,m.index-65),m.index+m[0].length+65),pastProcedure=/(?:были\s+операци|операци[а-яё]*\s+(?:на|по\s+поводу)|оперирован[а-яё]*|удален[а-яё]*|удалени[ея]\s+множественн[а-яё]*\s+экзостоз)/i.test(nearby),currentSiteComplaint=/(?:бол[а-яё]*|припух|от[её]к|скован|ограничен[а-яё]*|беспокоит|не\s+могу|нарушен[а-яё]*\s+движ|диагноз|остеомиелит|артрит|артроз)/i.test(nearby);
      if(pastProcedure&&!currentSiteComplaint)continue;
      var before=text.slice(Math.max(0,m.index-30),m.index).split(/[,;.!?·]/).pop(),after=text.slice(m.index+m[0].length,m.index+m[0].length+25);
      var left=/лев[а-яё]*\s*$/i.test(before)||/^\s*лев[а-яё]*/i.test(after),right=/прав[а-яё]*\s*$/i.test(before)||/^\s*прав[а-яё]*/i.test(after),side=left&&!right?'left':right&&!left?'right':'both';
      var entry=found[index]||(found[index]={site:site,sides:{}});entry.sides[side]=true;
    }});});
    return Object.keys(found).map(function(k){var e=found[k];return !e.site.singular||e.sides.both||e.sides.left&&e.sides.right?e.site.plural:(e.sides.left?'левого ':'правого ')+e.site.singular;});
  }
  function context(direction,study,line,explicit,recordIds,sources,kind){
    var ids=recordIds||[].concat.apply([],(direction.studyRules||[]).filter(function(r){return r.line===line&&(r.studies||[]).indexOf(study)>=0;}).map(function(r){return r.records||[];}));
    var own=(direction.members||[]).map(function(m){return m.it;}),pool=own.concat((sources||[]).filter(function(it){return ids.indexOf(it.recordId)>=0&&own.indexOf(it)<0;}));
    pool=pool.filter(function(it){return !it.family&&it.s1&&it.s1.keep&&it.s2&&it.s2.keep;});
    function eligible(it){return kind==='joint'?['joints','joint_stiff','gout','ankylosis','disloc','hand'].indexOf(it.id)>=0||/(?:артрит|артроз|синовит|вывих|анкилоз|сустав)/i.test(it.spec.label||''):['neck_pain','lbp','rom','spine_inj','fracture','dx_disc','kyphosis','bone_limb','nb_metal'].indexOf(it.id)>=0||it.spec.dx||it.spec.noso;}
    function collect(items){return [].concat.apply([],items.map(function(it){return (it.units||[]).length?[].concat.apply([],it.units.map(function(u){return B.unitTexts(u,direction.id);})):it.texts||[it.text];}));}
    var texts=(explicit||[]).concat(collect(pool.filter(function(it){return ids.indexOf(it.recordId)>=0&&eligible(it);}))); 
    // An explicit spinal/joint location must never borrow an unrelated location elsewhere in the specialty.
    var located=spineTargets(texts).length||jointTargets(texts).length||texts.some(function(t){return facet.test(t);});
    if(!located)texts=texts.concat(collect(own.filter(function(it){return pool.indexOf(it)>=0&&eligible(it);})));
    return texts;
  }
  function cleanSuffix(text){return text.replace(/[();]/g,' ').replace(/^[\s,]+|[\s,]+$/g,'').replace(/\s+/g,' ').trim().replace(/^(?:и|или)\s+|\s+(?:и|или)$/gi,'').replace(/^(?:и|или)$/i,'');}
  function expand(study,direction,line,explicit,recordIds,sources,sourceStudy){
    var value=String(study).replace(/^(МРТ|КТ|УЗИ)\s*\((?:магнитно-резонансная томография|компьютерная томография|ультразвуковое исследование)\)\s*/i,'$1 '),m=/^(рентгенография|МРТ|КТ|УЗИ)\s+/i.exec(value);
    if(!m)return [study];var modality=m[1],tail=value.slice(m[0].length),genericSegment=/^(?:пораж[её]нн[а-яё]*|беспокоящ[а-яё]*)\s+сегмент[а-яё]*/i.test(tail),genericJoint=/^(?:(?:пораж[её]нн[а-яё]*|беспокоящ[а-яё]*)\s+)?сустав(?:а|ов)?(?=$|[\s(])/i.test(tail);
    if(/^УЗИ$/i.test(modality)&&facet.test(value))return [];
    if(genericJoint){
      // The study may already carry its anatomical suffix («суставов кистей»).
      // Treat that suffix as the selected target instead of re-expanding it against
      // every joint in the context and appending the same body part a second time.
      var explicitJointTargets=jointTargets([tail]);
      if(explicitJointTargets.length)return explicitJointTargets.map(function(target){return modality+' '+target;});
      var jt=context(direction,sourceStudy||study,line,explicit,recordIds,sources,'joint'),targets=jointTargets(jt);
      if(/^УЗИ$/i.test(modality)&&!targets.length&&jt.some(function(t){return facet.test(t)||spineTargets([t]).length;}))return [];
      var extra=tail.replace(/^(?:(?:пораж[её]нн[а-яё]*|беспокоящ[а-яё]*)\s+)?сустав(?:а|ов)?/i,'').trim();
      if(targets.length)return targets.map(function(t){return modality+' '+t+(extra?' '+extra:'');});
      return [modality+' суставов — уточнить локализацию на приёме'];
    }
    if(!/позвоноч|позвонк|отдел[а-яё]*\s*\(/i.test(value)&&!genericSegment)return [study];
    // Scoliosis is intentionally measured along the whole spine, even if only one area hurts.
    if(/стоя\s+и\s+лежа|всего\s+позвоноч|всех\s+отдел|весь\s+позвоноч/i.test(value))return [study];
    var texts=context(direction,sourceStudy||study,line,explicit,recordIds,sources,'spine'),explicitSites=spineTargets([tail]),sites=explicitSites.length?explicitSites:spineTargets(texts);
    if(/^УЗИ$/i.test(modality)&&(sites.length||/позвоноч/i.test(value)))return [];
    if(!sites.length&&genericSegment){
      var boneTargets=[];texts.forEach(function(t){bones.forEach(function(b){if(positive(t,b[0])&&boneTargets.indexOf(b[1])<0)boneTargets.push(b[1]);});});
      if(boneTargets.length){var extra=cleanSuffix(tail.replace(/^(?:пораж[её]нн[а-яё]*|беспокоящ[а-яё]*)\s+сегмент[а-яё]*/i,''));return boneTargets.map(function(t){return modality+' '+t+(extra?' '+extra:'');});}
    }
    var suffix=tail.replace(/(?:пораж[её]нн[а-яё]*|беспокоящ[а-яё]*)\s+(?:отдел[а-яё]*|сегмент[а-яё]*)/gi,'').replace(/пояснично[\s-]*крестцов[а-яё]*|шейн[а-яё]*|грудн[а-яё]*|поясничн[а-яё]*|крестцов[а-яё]*|копчиков[а-яё]*/gi,'').replace(/отдел[а-яё]*|позвоночник[а-яё]*/gi,'');
    suffix=cleanSuffix(suffix).replace(/^оценка\s+/i,'для оценки ').replace(/в\s+двух\s+проекциях/i,'в 2 проекциях');
    var functional=/функциональн[а-яё]*\s+проб/i.test(suffix),projection=/проекци/i.test(suffix),names=sites.length?sites.map(function(s){return s+' отдела позвоночника';}):[/позвоноч/i.test(value)?'отдела позвоночника':'области жалоб'];
    if(/^рентгенография$/i.test(modality)&&!functional&&!projection)suffix=(suffix?suffix+' ':'')+'в 2 проекциях';
    var rows=[];names.forEach(function(name){
      var base=modality+' '+name;
      // A merged list of normal views and functional views represents two separate acquisitions.
      if(functional&&/в\s+2\s+проекциях/i.test(suffix)){rows.push(base+' в 2 проекциях');rows.push(base+' '+cleanSuffix(suffix.replace(/в\s+2\s+проекциях/ig,'')));}
      else rows.push(base+(suffix?' '+suffix:''));
    });
    if(!sites.length)rows=rows.map(function(r){return r+' — уточнить локализацию на приёме';});
    return rows;
  }
  function dedupe(list){
    function key(t){var m=/^(МРТ|КТ|рентгенография)\s+(поясничного|пояснично-крестцового)\s+отдела(?:\s+позвоночника)?(.*)$/i.exec(t);return m?{modality:m[1].toLowerCase(),region:m[2].toLowerCase(),method:m[3].toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim()}:null;}
    var seen={};
    return list.filter(function(study,index){
      if(list.indexOf(study)!==index)return false;
      var a=key(study);if(!a)return true;
      // «МРТ пояснично-крестцового отдела» and «…отдела позвоночника» are
      // the same study; omit only a repeated modality, region and method.
      var canonical=a.modality+'|'+a.region+'|'+a.method;
      if(seen[canonical])return false;seen[canonical]=true;
      // A lumbosacral study also covers an otherwise identical lumbar study.
      return !(a.region==='поясничного'&&list.some(function(other){var b=key(other);return b&&b.region==='пояснично-крестцового'&&b.modality===a.modality&&b.method===a.method;}));
    });
  }
  var api={dedupe:dedupe,expand:expand,spineTargets:spineTargets,jointTargets:jointTargets};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.StudyAnatomy=api;
})(typeof window!=='undefined'?window:globalThis);
