/* V2 orchestrator: recognition -> structured facts -> verified clinical rules. */
(function(root){
  var Core,Language,V1,Forms,Context,Agreed,Anatomy,Questionnaire;
  if(typeof module!=='undefined'&&module.exports){Core=require('./rules-engine');Language=require('./language');V1=require('./engine-v1');Forms=require('./form-aliases');Context=require('./context');Agreed=require('./agreed-rules');Anatomy=require('./study-anatomy');Questionnaire=require('./data/questionnaire');}
  else{Core=root.RulesEngine;Language=root.Language;V1=root.LegacyEngine;Forms=root.FormAliases;Context=root.ComplaintContext;Agreed=root.AgreedRules;Anatomy=root.StudyAnatomy;Questionnaire=root.QuestionnaireSchema||[];}
  function inputValue(value){
    if(typeof value!=='string'||value.trim().charAt(0)!=='{')return value;
    try {
      var parsed=JSON.parse(value);
      if(parsed && typeof parsed.text==='string' && Array.isArray(parsed.sources))return parsed;
    } catch(ignore) {}
    return value;
  }
  function run(text,KB,notes,opts){
    text=inputValue(text);
    var projection = typeof text==='object' && text && Array.isArray(text.sources) ? text : null;
    if (projection) text=projection.text;
    KB=Forms.apply(KB);if(!opts||opts.agreed!==false)KB=Agreed.apply(KB);var sharedKB=KB;
    var noteContext=Context.prepareNotes(KB,notes,Core);notes=noteContext.notes;
    text=Context.correctedAnswers(text);
    var context=Context.create(text,KB,notes),view={};context.reviews.push.apply(context.reviews,noteContext.reviews);Object.keys(KB).forEach(function(k){view[k]=KB[k];});view.questionnaireSchema=Questionnaire||[];if (projection) {
      var cursor=0;
      view.questionRanges=projection.sources.reduce(function(rows,row){
        var at=text.indexOf(row.text,cursor);
        if(at>=0){cursor=at+row.text.length;var schema=Questionnaire.filter(function(q){return q.questionId===row.question_id;});var questionText=schema.length?schema[0].question:'';rows.push({start:at,end:cursor,row:Object.assign({},row,{questionText:questionText,answerContextOnly:/когда\s+было\s+установлено\s+заболевание|как\s+часто\s+происходят\s+обострения/i.test(questionText)})});}
        return rows;
      },[]);
    }
    view.contextGate=context.process;view.contextComment=context.commentTarget;KB=view;
    if(!opts||opts.agreed!==false)KB.agreedPrepare=function(p){Agreed.prepare(text,KB,p,Core);};
    var prepared=Core.prepare(text,KB,notes);Context.cleanUnknown(prepared,context.reviews,text,KB.questionRanges);
    var language=Language.attach(text,KB,prepared,Core.readContext),options={};
    Object.keys(opts||{}).forEach(function(k){if(k!=='prepared')options[k]=opts[k];});options.prepared=prepared;
    var result=Core.run(Context.clinicalText(text,context.reviews),KB,notes,options);
    ['_lex','_mcache','_split','_fam','_home'].forEach(function(k){if(KB[k])sharedKB[k]=KB[k];});
    language.finish();if(!result.funnel)return result;
    language.records.forEach(function(record){var evidence=Forms.evidence(record);if(evidence.length){record.formAliases=evidence;record.method="questionnaire-alias-and-context-compatibility";}});
    language.records.forEach(function(record){if(record.kind==='recognized')record.episodes=Context.episodes(record);});
    result.structured={schemaVersion:language.schemaVersion,extractor:language.extractor,records:language.records};
    if(context.rejections.length){result.structured.records=result.structured.records.concat(context.rejections);result.funnel.interpretationExcluded=context.rejections.length;}
    if(context.reviews.length){
      result.contextReview=context.reviews;result.funnel.contextReview=context.reviews.length;
      result.funnel.input+=context.reviews.length;result.funnel.recognized+=context.reviews.length;
      context.reviews.forEach(function(review){
        result.questions.push({type:'Контекст',key:review.key,ref:{block:review.block,item:review.id},text:'«'+review.text+'» — это '+({hypothetical:'опасение',questioned:'вопрос',uncertain:'неуверенное утверждение'}[review.assertion]||'неопределённое утверждение')+'. Уточнить у клиента и оценить значимость.'});
        result.structured.records.push({id:review.key,kind:'context-review',conceptId:review.id,label:review.label,home:review.block,subject:'patient',polarity:'uncertain',original:review.text,source:review.source,context:{time:'unspecified',frequency:'unspecified',uncertainty:[review.reason]},units:[],reason:review.reason,assertion:review.assertion});
      });
    }
    if(!opts||opts.agreed!==false){Agreed.enrich(result,Core,KB);result.agreedGlobal=(KB.agreedGlobal||[]).slice();}result.directions.forEach(explainStudies);return result;
  }
  function explainStudies(direction) {
    var basis = direction.studyRules || [];
    function explain(tests, line, names) {
      return (tests || []).map(function(test) {
        var reasons=basis.filter(function(rule) {
          if (rule.line!==line || names && rule.profile && names.indexOf(rule.profile)<0) return false;
          return rule.studies.some(function(study) {
            if (study===test) return true;
            var merged=Core.nosoTests([test, study]);
            return merged.length===1 && merged[0]===test;
          });
        });
        return {study:test,line:line,reasons:reasons};
      });
    }
    direction.studyEvidence=explain(direction.tests,1).concat(explain(direction.tests2,2));
    (direction.named||[]).forEach(function(n){
      var names=n.names||[n.name];
      n.studyEvidence=explain(n.tests1,1,names).concat(explain(n.tests2,2,names));
    });
    delete direction.studyRules;
  }
  function clinicalView(result){
    return JSON.parse(JSON.stringify(result,function(key,value){
      if(key==='studyEvidence'||key==='ranges'||key==='spans'||key==='structured'||key==='agreedGlobal'||key==='agreed'||key==='agreedMentions'||key==='agreedBasis'||key==='diagnosisStatus'||key==='contextFacts'||key==='recordId'||key==='contextMentions'||key==='question'||key==='assertionTexts')return undefined;
      if(value instanceof Map)return Array.from(value.entries()).map(function(entry){var k=entry[0];return [k&&typeof k==='object'?{id:k.id,text:k.text,family:!!k.family}:k,entry[1]];});
      return value;
    }));
  }
  function compare(text,KB,notes,opts){
    if (!V1 && root.ComplaintBoot) return root.ComplaintBoot.load('legacy').then(function () { V1=root.LegacyEngine; if (!V1) throw new Error('Компонент сравнения не запустился.'); return compare(text,KB,notes,opts); });
    text=inputValue(text);var legacy=clinicalView(V1.run(typeof text==='string'?text:text.text,KB,notes)),modern=clinicalView(run(text,KB,notes,opts));
    var fields=['directions','blocks','complexes','questions','removed','funnel','unknownTotal'],differences=[];
    fields.forEach(function(field){if(JSON.stringify(legacy[field])!==JSON.stringify(modern[field]))differences.push(field);});
    return {equal:JSON.stringify(legacy)===JSON.stringify(modern),differences:differences,
      v1:{directions:legacy.directions.map(function(d){return {id:d.id,tier:d.tier};}),unknown:legacy.unknownTotal},
      v2:{directions:modern.directions.map(function(d){return {id:d.id,tier:d.tier};}),unknown:modern.unknownTotal}};
  }
  var api={studyBelongs:Agreed.studyBelongs,run:run,compare:compare,clinicalView:clinicalView};
  ['parse','segment','fixTypos','dedupeTests','nosoTests'].forEach(function(name){api[name]=Core[name];});
  function coagulationFactors(list){
    var out=[],prefix='Активность фактора свёртывания ';
    (list||[]).forEach(function(t){
      var m=/^активность факторов св[её]ртывания\s+([IVX]+(?:\s*,\s*[IVX]+)+)$/i.exec(t);
      if(m){m[1].split(/\s*,\s*/).forEach(function(n){out.push(prefix+n.toUpperCase());});return;}
      if(/^[IVX]+$/.test(t)&&out.length&&/^активность фактор(?:а|ов) св[её]ртывания\s+[IVX]+$/i.test(out[out.length-1])){
        out.push(prefix+t);return;
      }
      out.push(t.replace(/^активность факторов св[её]ртывания\s+([IVX]+)$/i,prefix+'$1'));
    });
    return out;
  }
  function immunoglobulinClasses(list){
    var out=[],continuation=false;
    function className(letter){return 'Ig'+letter.toUpperCase().replace(/[АЕМ]/g,function(c){return ({'А':'A','Е':'E','М':'M'})[c];});}
    (list||[]).forEach(function(t){
      var m=/^иммуноглобулин(?:ы|\s+класса)\s+([AEMGDАЕМ](?:\s*,\s*[AEMGDАЕМ])*)$/i.exec(t);
      if(m){
        m[1].split(/\s*,\s*/).forEach(function(c){out.push(className(c));});
        continuation=true;return;
      }
      if(continuation&&/^[AEMGDАЕМ]$/i.test(t)){out.push(className(t));return;}
      continuation=false;out.push(t);
    });
    return out;
  }
  api.dedupeTests=function(list,canon){return Anatomy.dedupe(Core.dedupeTests(coagulationFactors(immunoglobulinClasses(list)),canon));};
  api.nosoTests=function(list){return Anatomy.dedupe(Core.nosoTests(list));};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Engine=api;
})(typeof window!=='undefined'?window:globalThis);
