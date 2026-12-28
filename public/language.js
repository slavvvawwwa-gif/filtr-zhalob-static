/* Language boundary v2. The initial extractor deliberately uses the verified v1 lexicon.
   Records and source evidence are independent of clinical decisions; nothing is persisted. */
(function(root){
  var Temporal=typeof module!=='undefined'&&module.exports?require('./temporal'):root.TemporalContext;
  function copy(x){return x==null?x:JSON.parse(JSON.stringify(x));}
  function locate(text,fragment){
    var result=[],pos=0,at;
    if(!fragment)return result;
    while((at=text.indexOf(fragment,pos))>=0){result.push({quote:text.slice(at,at+fragment.length),start:at,end:at+fragment.length,origin:'questionnaire'});pos=at+Math.max(fragment.length,1);}
    if(!result.length){
      var escaped=fragment.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+'),re=new RegExp(escaped,'gi'),m;
      while((m=re.exec(text))){result.push({quote:m[0],start:m.index,end:m.index+m[0].length,origin:'questionnaire'});if(!m[0])break;}
    }
    return result.length?result:[{quote:fragment,start:null,end:null,origin:'unmapped-or-doctor-note'}];
  }
  function describe(facts,subject){
    var uncertainty=[];
    if(facts.resolved&&facts.residual&&!(facts.temporal&&(facts.temporal.events||[]).some(function(e){return e.state==='current';})))uncertainty.push('Указаны завершение эпизода и признаки последствий — проверить смысл.');
    return {subject:subject,time:facts.temporal&&facts.temporal.status==='resolved-with-consequences'&&(facts.temporal.events||[]).some(function(e){return e.state==='current';})?'residual':facts.resolved?'resolved':facts.past?(facts.current?'mixed':'past'):(facts.current?'current':'unspecified'),
      frequency:facts.dailyFrequency?'daily':facts.veryRare?'veryRare':facts.rare?'rare':facts.many?'recurring':facts.once?'once':'unspecified',resolved:!!facts.resolved,
      residual:!!facts.residual,functionMentioned:!!(facts.functionalFlag||facts.dysfunction),uncertainty:uncertainty};
  }
  function temporalEvidence(text,facts,context){
    if(!facts.temporal)return;
    context.temporal=copy(facts.temporal);
    ['evidence','events'].forEach(function(key){(context.temporal[key]||[]).forEach(function(e){e.source=locate(text,e.quote);});});
  }
  function unitSources(unit, fragment) {
    var sources = [];
    (unit.spans || []).forEach(function (entry) {
      if (entry.text !== fragment) return;
      var src = entry.source, at = src.quote.indexOf(fragment);
      if (at < 0 || src.quote.indexOf(fragment, at + 1) >= 0) return;
      sources.push(Object.assign({},src,{quote:fragment,start:src.start+at,end:src.start+at+fragment.length}));
    });
    return sources;
  }
  function attach(text,KB,prepared,readContext){
    var records=[],links=[],next=0;
    prepared.blocks.forEach(function(b){
      b.items.forEach(function(it){
        var facts=readContext(it),id='claim-'+(++next),subject=it.family?'relative':'patient';
        it.contextFacts=copy(facts);it.recordId=id;
        var units=(it.units||[]).map(function(u,unitIndex){
          var unitText=u.t.join(' · '),f=readContext({id:it.id,spec:it.spec,family:it.family,text:unitText,assertionTexts:u.t,units:[u],hasCx:u.s==='cx',hasHx:u.s==='hx',sectionContext:u.sectionContext,contextRelations:u.contextRelations});
          u.contextFacts=copy(f);
          var context=describe(f,subject);context.facts=u.contextFacts;temporalEvidence(text,f,context);
          return {contextExclusions:u.contextExclusions||[],uncertainComments:u.uncertainComments||[],commentFacts:u.commentFacts||[],answer:u.answer||null,sourceSection:u.sourceSection||null,sectionEvidence:u.sectionEvidence||[],id:id+'-unit-'+(unitIndex+1),questionId:(u.spans||[]).map(function(e){return e.source.questionId;}).filter(Boolean)[0]||u.question&&u.question.questionId||null,questionCandidates:u.question?u.question.candidates:[],question:u.question||null,boundary:(u.spans||[]).some(function(e){return e.source.questionId;})?'questionnaire-field':'text-export-inferred',section:u.s,text:unitText,context:context,source:u.t.map(function(t){var exact=unitSources(u,t);return exact.length?exact:locate(text,t);})};
        });
        var source=[].concat.apply([], (it.texts||[it.text]).map(function(t){
          var exact=[].concat.apply([], (it.units||[]).map(function(u){return unitSources(u,t);}));
          return exact.length?exact:locate(text,t);
        }));
        var record={id:id,kind:'recognized',conceptId:it.id,label:it.spec.label,home:it.spec.home,subject:subject,polarity:'present',
          original:(it.texts||[it.text]).join(' · '),normalized:KB.normalizeLay?KB.normalizeLay(it.text):it.text,
          source:source,sourceAmbiguous:(it.texts||[it.text]).some(function(t){
            return !(it.units||[]).some(function(u){return unitSources(u,t).length;}) && locate(text,t).length>1;
          }),
          context:describe(facts,subject),units:units,doctorNotes:(it.notes||[]).slice(),duplicateOf:it.dupOf||null,
          method:'v1-lexicon-and-context-compatibility'};
        record.context.facts=it.contextFacts;record.relations=copy(it.contextRelations||[]);temporalEvidence(text,facts,record.context);
        records.push(record);links.push({item:it,record:record});
      });
      (b.negated||[]).forEach(function(n){records.push({id:'claim-'+(++next),kind:'excluded',conceptId:null,label:n.label,home:n.home,
        subject:n.why?'uncertain-or-not-patient':'patient',polarity:n.why?'excluded':'absent',original:n.text,normalized:n.text,
        source:locate(text,n.text),context:{time:'unspecified',frequency:'unspecified',uncertainty:[]},reason:n.why||'Признак отрицается в тексте.',units:[],method:'v1-lexicon-and-context-compatibility'});});
      (b.supportingInfo||[]).forEach(function(info){records.push({id:'claim-'+(++next),kind:'supporting-info',conceptId:null,label:info.label,home:b.id,
        subject:'patient',polarity:'present',original:info.text,source:locate(text,info.text),context:{time:'unspecified',frequency:'unspecified',uncertainty:[]},units:[],method:info.type});});
      (b.unknown||[]).forEach(function(t){records.push({id:'claim-'+(++next),kind:'unknown',conceptId:null,label:'Не распознано',home:b.id,
        subject:'uncertain',polarity:'uncertain',original:t,normalized:t,source:locate(text,t),context:{time:'unspecified',frequency:'unspecified',uncertainty:['Недостаточно данных для автоматического сопоставления.']},units:[],method:'unrecognized'});});
    });
    return {schemaVersion:1,extractor:'compatibility-v1',records:records,finish:function(){links.forEach(function(link){var it=link.item,record=link.record;record.decisions={temporality:Temporal.state(it.contextFacts),actuality:copy(it.s1),significance:copy(it.s2),synthesis:copy(it.s4)};if((it.spec.dx||it.spec.noso)&&it.s1&&it.s1.doubt){record.polarity='uncertain';record.assertion='uncertain';record.reason=it.s1.why;if(record.context&&record.context.uncertainty.indexOf(it.s1.why)<0)record.context.uncertainty.push(it.s1.why);}});}};
  }
  var api={attach:attach,locate:locate};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Language=api;
})(typeof window!=='undefined'?window:globalThis);
