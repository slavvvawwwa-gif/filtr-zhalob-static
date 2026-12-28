/* Forward answer/comment ownership and conservative same-section completion. */
(function(root){
  var schema=typeof module!=='undefined'&&module.exports?require('./data/questionnaire'):root.QuestionnaireSchema;
  var labels=[],seen={};
  (schema||[]).forEach(function(row){
    if(!row||typeof row.label!=='string')return;
    var label=row.label.trim();
    if(label.length<8 || seen[label])return;
    seen[label]=true;
    var pattern=label.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
    labels.push({row:row,re:new RegExp(pattern,'gi')});
  });
  function index(text,blocks){
    blocks.forEach(function(block){
      var groups={};
      ['hx','cx'].forEach(function(section){
        (block.ranges&&block.ranges[section]||[]).forEach(function(range){
          var key=range.sectionKey||block.id;
          if(!groups[key])groups[key]={start:range.start,end:range.end,hits:[]};
          var group=groups[key];group.end=Math.max(group.end,range.end);
          var raw=text.slice(range.start,range.end);
          labels.forEach(function(entry){
            entry.re.lastIndex=0;var m;
            while((m=entry.re.exec(raw))){
              var before=raw[m.index-1]||'',after=raw[m.index+m[0].length]||'';
              if(/[а-яёa-z0-9]/i.test(before)||/[а-яёa-z0-9]/i.test(after))continue;
              // A familiar label inside prose is not a new questionnaire answer.
              var prefix=raw.slice(0,m.index).split(/[\n·;]/).pop();
              if(!/^\s*(?:[-—•]\s*)?$/.test(prefix))continue;
              group.hits.push({id:'answer-'+(range.start+m.index),start:range.start+m.index,
                labelEnd:range.start+m.index+m[0].length,label:entry.row.label,
                questionId:entry.row.questionId,sourceSection:key});
            }
          });
        });
      });
      block.answerScopes=[];
      Object.keys(groups).forEach(function(key){
        var group=groups[key],end=-1;
        group.hits.sort(function(a,b){return a.start-b.start||b.labelEnd-a.labelEnd;});
        var hits=group.hits.filter(function(hit){
          if(hit.start<end)return false;end=hit.labelEnd;return true;
        });
        hits.forEach(function(hit,i){hit.end=i+1<hits.length?hits[i+1].start:group.end;block.answerScopes.push(hit);});
      });
    });
  }
  function at(scopes,position){
    return (scopes||[]).filter(function(scope){return position>=scope.start&&position<scope.end;})[0]||null;
  }
  function compatible(a,b){
    if(/друг(?:ой|ого|ом)\s+(?:эпизод|случа)|отдельн[а-яё]*\s+(?:эпизод|случа)/i.test(a.unit.t.join(' ')+' '+b.unit.t.join(' ')))return false;
    return a.family===b.family && a.id===b.id &&
      a.facts.past===b.facts.past && a.facts.resolved===b.facts.resolved && a.facts.current===b.facts.current;
  }
  function resolve(blocks,readContext){
    var entries=[];
    blocks.forEach(function(block){block.items.forEach(function(item){
      (item.units||[]).forEach(function(unit){
        unit.sourceSection=unit.sourceSection||block.id;
        entries.push({unit:unit,id:item.id,family:!!item.family,
          facts:readContext({id:item.id,spec:item.spec,text:unit.t.join(' · '),units:[unit],
            hasCx:unit.s==='cx',hasHx:unit.s==='hx',family:item.family,contextRelations:unit.contextRelations})});
      });
    });});
    entries.forEach(function(entry){
      var fields=['many','recurring','rare','veryRare','dailyFrequency','once'];
      if(fields.some(function(key){return entry.facts[key];}))return;
      var donors=entries.filter(function(other){
        return other!==entry && other.unit.sourceSection===entry.unit.sourceSection &&
          compatible(entry,other) && fields.some(function(key){return other.facts[key];});
      });
      if(!donors.length)return;
      var signatures=donors.map(function(d){return fields.map(function(k){return !!d.facts[k];}).join('|');});
      if(signatures.some(function(s){return s!==signatures[0];}))return;
      entry.unit.sectionContext={};
      fields.forEach(function(key){entry.unit.sectionContext[key]=donors[0].facts[key];});
      entry.unit.sectionEvidence=donors.map(function(d){return {rule:'same-concept-compatible-section-frequency',
        answerId:d.unit.answer&&d.unit.answer.id||null,source:d.unit.spans||[]};});
    });
  }
  function questions(questions,blocks){
    var decisions=[],items=[].concat.apply([],blocks.map(function(b){return b.items;}));
    var kept=questions.filter(function(q){
      if(!q.ref||!q.ref.item||q.type==='Актуальность')return true;
      var targets=items.filter(function(it){return it.id===q.ref.item&&it.block===q.ref.block;});
      if(!targets.length)return true;
      var needs=[];
      if(/спонтанност|обстоятельств/i.test(q.text))needs.push('circumstances');
      if(/частот/i.test(q.text))needs.push('frequency');
      if(/выраженност/i.test(q.text))needs.push('severity');
      if(/ограничени.*ходьб/i.test(q.text))needs.push('walking');
      if(!needs.length)return true;
      var local=[],section=[];
      targets.forEach(function(it){
        (it.units||[]).forEach(function(unit){
          var spans=(unit.spans||[]).filter(function(span){
            return unit.answer && span.source.start>=unit.answer.labelEnd && span.source.end<=unit.answer.end;
          });
          if(spans.length)local.push({unit:unit,text:spans.map(function(span){return span.text;}).join(' '),method:'following-comment'});
          var origins=(it.units||[]).map(function(u){return u.sourceSection;}).filter(Boolean);
          items.filter(function(other){return other.id===it.id && other.family===it.family;}).forEach(function(other){
            (other.units||[]).forEach(function(donor){
              if(origins.indexOf(donor.sourceSection)<0)return;
              var a=unit.contextFacts,b=donor.contextFacts;
              if(a && b && (a.past!==b.past || a.resolved!==b.resolved || a.current!==b.current))return;
              section.push({unit:donor,text:donor.t.join(' '),method:'same-source-section'});
            });
          });
        });
      });
      function answered(need,text){
        if(/не\s+(?:знаю|помню|могу\s+(?:сказать|оценить))|сложно\s+(?:сказать|оценить)/i.test(text))return false;
        if(need==='circumstances')return /после\s+(?:травм|ушиб|удар|падени)|(?:травм|ушиб|удар|падени)[^.!?]{0,70}(?:гематом|синяк|кровоподт)/i.test(text);
        if(need==='frequency')return /кажд|ежеднев|постоянно|периодическ|иногда|редко|часто|однократно|один раз|пару раз|\d+\s*раз/i.test(text);
        if(need==='severity')return /сильн|выраженн|умеренн|незначительн/i.test(text);
        return /(?:не\s+)?(?:могу|может)\s+(?:пройти|ходить)|огранич[^.!?]{0,30}ходьб|\d+\s*(?:метр|километр|км)/i.test(text);
      }
      var evidence=[];
      var known=needs.filter(function(need){
        var matches=local.filter(function(e){return answered(need,e.text);});
        if(!matches.length)matches=section.filter(function(e){return answered(need,e.text);});
        evidence=evidence.concat(matches);return !!matches.length;
      });
      decisions.push({key:q.key,needs:needs,known:known,evidence:evidence.filter(function(e){
        return known.some(function(n){return answered(n,e.text);});
      }).map(function(e){return {method:e.method,answerId:e.unit.answer&&e.unit.answer.id||null,source:e.unit.spans||[]};}),
        status:known.length===needs.length?'answered':'missing'});
      if(known.length===needs.length)return false;
      if(known.length && q.key && /^agreed\|/.test(q.key)){
        var missing=needs.filter(function(n){return known.indexOf(n)<0;});
        var names={frequency:'частоту',severity:'выраженность',walking:'ограничение ходьбы',circumstances:'обстоятельства появления'};
        q.text='«'+targets[0].spec.label+'»: уточнить '+missing.map(function(n){return names[n];}).join(', ')+'.';
      }
      return true;
    });
    return {questions:kept,decisions:decisions};
  }
  var api={index:index,at:at,resolve:resolve,questions:questions};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AnswerContext=api;
})(typeof window!=='undefined'?window:globalThis);
