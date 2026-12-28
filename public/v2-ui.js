(function(root){
  function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var subjects={patient:'Клиент',relative:'Родственник',uncertain:'Принадлежность не ясна','uncertain-or-not-patient':'Не относится к жалобам клиента / требует проверки'};
  var times={current:'Текущее',past:'В прошлом',resolved:'Эпизод завершился',residual:'Последствия сохраняются',mixed:'Есть прошлые и текущие сведения',unspecified:'Время не указано'};
  var frequencies={recurring:'Повторяется',once:'Однократно',rare:'Редко',veryRare:'Крайне редко',daily:'Ежедневно',unspecified:'Частота не указана'};
  var interpretationReasons={'nonpsychiatric-reactive-state':'Реактивное состояние относится к указанному органу. Эта формулировка не устанавливает психиатрический диагноз.','procedure-object-mismatch':'Указанная процедура относится к другому органу. Основания считать её операцией на глазах нет.','conditional-manifestation-not-diagnosis':'Описано затруднение речи при волнении. Само по себе это описание не устанавливает заикание или самостоятельное нарушение речи.'};
  function render(r){
    var records=(r.structured||{}).records||[];
    return '<section class="v2-compare"><span>Структурированный разбор · v2</span><button type="button" class="btn sm" id="compare-v1" title="Сравнение с зафиксированной v1 от 06.11.2026, локально в браузере">Сравнить с v1</button><p id="comparison-result" role="status" aria-live="polite"></p></section>'+
      '<details class="sec secd" id="language-inspector" hidden style="display:none"><summary class="sec-hd"><h2>Что распознано и почему</h2><span class="note">'+records.length+' записей</span></summary><div class="language-records">'+records.map(function(c){
        var state=c.kind==='supporting-info'?'Сведения из анкеты':c.kind==='interpretation-excluded'?'Интерпретация отклонена':(c.kind==='unknown'||c.kind==='context-review')?'Требует уточнения':c.polarity==='absent'?'Отрицается':c.polarity==='excluded'?'Исключено из жалоб клиента':'Распознано';
        var decisions=c.decisions||{},why=[decisions.actuality&&decisions.actuality.why,decisions.significance&&decisions.significance.why].filter(Boolean);
        return '<article class="language-record"><div class="language-heading"><b>'+esc(c.label)+'</b><span>'+state+'</span></div><blockquote>'+esc(c.original)+'</blockquote><div class="language-facts"><span>'+esc(subjects[c.subject]||c.subject)+'</span><span>'+esc(times[c.context.time])+'</span><span>'+esc(frequencies[c.context.frequency])+'</span></div>'+
          (c.reviewPriority?'<p class="note">Основание оценки: '+esc(c.reviewPriority.why)+'</p>':'')+
          (c.diagnosisStatus?'<p class="note">Статус сведений: '+esc(c.diagnosisStatus.status==='confirmed-in-text'?'подтверждено согласно тексту клиента':c.diagnosisStatus.status==='unconfirmed-in-text'?'диагноз не подтверждён по тексту клиента':c.diagnosisStatus.status==='reported'?'диагноз со слов клиента':'результат анализа или жалоба со слов клиента')+'</p>':'')+
          (c.localizedFacts&&c.localizedFacts.length?'<p class="note">Привязка признаков: '+c.localizedFacts.map(function(f){return esc(f.site+' — '+f.feature);}).join('; ')+'</p>':'')+
          (c.units.length>1?'<details><summary>Контекст по отдельным упоминаниям · '+c.units.length+'</summary>'+c.units.map(function(u){return '<p>«'+esc(u.text)+'» · '+esc(times[u.context.time])+' · '+esc(frequencies[u.context.frequency])+'</p>';}).join('')+'</details>':'')+
          (c.units.some(function(u){return u.question&&u.question.question;})?'<p class="note">Вопрос анкеты (по формулировке ответа): '+c.units.filter(function(u){return u.question&&u.question.question;}).map(function(u){return esc(u.question.question);}).filter(function(q,i,a){return a.indexOf(q)===i;}).join('; ')+'</p>':'')+
          (c.episodes&&c.episodes.length>1?'<details><summary>Эпизоды и предшествующие события · '+c.episodes.length+'</summary>'+c.episodes.map(function(e){return '<p>«'+esc(e.mentions[0].text)+'» · '+esc(e.role==='antecedent'?'Предшествующее событие':e.role==='related-closure'?'Указанное улучшение':times[e.context.time])+'</p>';}).join('')+'</details>':'')+
          (c.formAliases&&c.formAliases.length?'<p class="note">Распознана стандартная формулировка анкеты. Применены общие фильтры и критерии.</p>':'')+
          (why.length?'<p class="language-reason">'+esc(why.join('; '))+'</p>':'')+
          (c.reason?'<p>'+esc(interpretationReasons[c.reason]||c.reason)+'</p>':'')+
          (c.context.uncertainty||[]).map(function(t){return '<p class="language-uncertainty">'+esc(t)+'</p>';}).join('')+
          (c.sourceAmbiguous?'<p class="note">Фраза повторяется в анкете: точное место требует проверки.</p>':'')+'</article>';
      }).join('')+'</div></details>';
  }
  function bind(container,compare){
    var button=container.querySelector('#compare-v1');if(!button)return;
    button.addEventListener('click',function(){button.disabled=true;button.textContent='Сравниваю…';setTimeout(function(){
      var result=container.querySelector('#comparison-result');
      Promise.resolve().then(compare).then(function(diff){
        var names={directions:'направления',blocks:'разбор жалоб',complexes:'комплексы',questions:'уточнения',removed:'отсеянные жалобы',funnel:'счётчики',unknownTotal:'нераспознанные фразы'};
        result.textContent=diff.equal?'Результаты v2 и v1 от 06.11.2026 совпадают: направления, оценки, обследования и уточнения.':'Есть различия: '+(diff.differences.map(function(k){return names[k]||k;}).join(', ')||'детали разбора')+'. Требуется проверка.';
        result.dataset.equal=diff.equal?'true':'false';
      }).catch(function(e){result.textContent='Не удалось выполнить сравнение: '+e.message;}).then(function(){
        button.disabled=false;button.textContent='Сравнить с v1';
      });
    },0);});
  }
  root.V2UI={render:render,bind:bind};
})(typeof window!=='undefined'?window:globalThis);
