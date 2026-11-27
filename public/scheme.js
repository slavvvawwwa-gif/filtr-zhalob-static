(function(){
  // Synthesis data: chips (left→right), complexes (left→right), links chip→complex
  var DATA = {
    gastro: {
      chips: [
        {t:"Изжога после еды"},
        {t:"Поперхивание после отрыжки"},
        {t:"Боль жгучая, внезапная", m:1},
        {t:"Боль от жирной пищи", s:"мезогастрий, левый бок"},
        {t:"Кал плохо смывается"},
        {t:"Стул 1 типа", u:"второстепенное"},
        {t:"Метеоризм", u:"второстепенное"},
        {t:"Боль после нагрузки"},
        {t:"Выпячивание на животе стоя"},
        {t:"Вздутие без причины", s:"общие жалобы", u:"дубль"},
        {t:"Усиление аппетита"}
      ],
      cx: [
        {n:"№1", b:"Пищевод и желудок", s:"изжога, поперхивание, жгучая боль", h:["эзофагит (ГЭРБ)","ГПОД","ЯБЖ и ДПК"]},
        {n:"№2", b:"Поджелудочная / желчные пути", s:"боль от жирной пищи, кал плохо смывается", h:["хронический панкреатит","патология желчевыводящих путей"]},
        {n:"№3", b:"Хирургический", s:"выпячивание при нагрузке и вздутии", h:["грыжа передней брюшной стенки"]},
        {n:"№4", b:"Эндокринный", s:"аппетит + жажда + частое мочеиспускание", h:["сахарный диабет"], fl:"уточнить эндокринный блок"}
      ],
      links: [[0,0],[1,0],[2,0,"m"],[2,1],[3,1],[4,1],[7,2],[8,2],[10,3]]
    },
    cardio: {
      chips: [
        {t:"Судороги и спутанность", s:"последний обморок"},
        {t:"Звуки, запахи до обморока"},
        {t:"Предвестники: жар, пот, пятна", u:"описание обморока"},
        {t:"Обмороки 5–6 раз", m:1},
        {t:"Аритмия в анамнезе", s:"спортивный осмотр"},
        {t:"Внезапное начало и окончание"},
        {t:"Сердцебиение при нагрузке"},
        {t:"Одышка", s:"тяжелее выдохнуть", m:1},
        {t:"Усиленное сердцебиение", s:"общие жалобы", u:"дубль"}
      ],
      cx: [
        {n:"№2", b:"Неврологический", s:"обмороки с судорогами, звуками и запахами до приступа, спутанностью после", h:["эпилепсия","рефлекторный обморок с судорогами"], fl:"уточнить неврологический блок"},
        {n:"№1", b:"Кардиологический", s:"пароксизмальное сердцебиение, аритмия в анамнезе, обмороки, одышка при нагрузке", h:["пароксизмальная тахикардия","аритмогенный обморок"]},
        {n:"№3", b:"Пульмонологический", s:"затруднённый выдох у курящего", h:["ХОБЛ","бронхиальная астма"]}
      ],
      links: [[0,0],[1,0],[3,0,"m"],[3,1],[4,1],[5,1],[6,1],[7,1,"m"],[7,2]]
    },
    ent: {
      chips: [
        {t:"Снижение слуха слева"},
        {t:"Отит в анамнезе"},
        {t:"Затруднённое носовое дыхание"},
        {t:"Боль в глубине головы", m:1},
        {t:"Головная боль", u:"дубль"}
      ],
      cx: [
        {n:"№1", b:"ЛОР · ухо", s:"снижение слуха после перенесённого отита", h:["хронический средний отит","тугоухость"]},
        {n:"№2", b:"ЛОР · нос", s:"нарушение носового дыхания, боль в глубине головы", h:["искривление перегородки носа","хронический синусит"]},
        {n:"№3", b:"Неврологический", s:"головная боль", h:["мигрень","головная боль напряжения"], fl:"уточнить неврологический блок"}
      ],
      links: [[0,0],[1,0],[2,1],[3,1,"m"],[3,2]]
    }
  };
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
  function cxHtml(c){return '<div class="cplx"><div class="n">Симптомокомплекс '+c.n+'</div><b>'+esc(c.b)+'</b><span>'+esc(c.s)+'</span>'+(c.h?'<div class="hyp"><em>Предположение · исключить</em>'+c.h.map(function(x){return '<i>'+esc(x)+'</i>'}).join('')+'</div>':'')+(c.fl?'<i class="fl">'+esc(c.fl)+'</i>':'')+'</div>'}
  function build(key){
    var d=DATA[key], el=document.getElementById("syn-"+key), N=d.chips.length, M=d.cx.length;
    var chips=d.chips.map(function(c){
      return '<div><div class="sc'+(c.u?' dup':'')+(c.m?' multi':'')+'">'+(c.m?'<i class="badge">×2</i>':'')+'<span>'+esc(c.t)+'</span>'+(c.s?'<small>'+esc(c.s)+'</small>':'')+(c.u?'<small>→ '+esc(c.u)+'</small>':'')+'</div></div>';
    }).join("");
    var paths="";
    d.links.forEach(function(l){
      var x1=(l[0]+.5)*100/N, x2=(l[1]+.5)*100/M;
      paths+='<path class="'+(l[2]||"")+'" d="M'+x1+' 0 C'+x1+' 46 '+x2+' 38 '+x2+' 84"/>';
    });
    d.chips.forEach(function(c,i){ if(c.u){ var x=(i+.5)*100/N; paths+='<path class="u" d="M'+x+' 0 V22"/>'; } });
    var wide='<div class="syn-wide"><div class="g" style="grid-template-columns:repeat('+N+',minmax(0,1fr))">'+chips+'</div>'+
      '<svg viewBox="0 0 100 84" preserveAspectRatio="none" aria-hidden="true">'+paths+'</svg>'+
      '<div class="g" style="grid-template-columns:repeat('+M+',minmax(0,1fr))">'+d.cx.map(function(c){return '<div>'+cxHtml(c)+'</div>'}).join("")+'</div></div>';
    var narrow='<div class="syn-narrow">'+d.cx.map(function(c,j){
      var mem=d.links.filter(function(l){return l[1]===j}).map(function(l){var ch=d.chips[l[0]];return '<i class="'+(ch.m?'m':'')+'">'+esc(ch.t)+(ch.m?' ×2':'')+'</i>'}).join("");
      return cxHtml(c).replace(/<\/div>$/,'<div class="mem">'+mem+'</div></div>');
    }).join("")+'<div class="out">Убрано: '+d.chips.filter(function(c){return c.u}).map(function(c){return esc(c.t)+' ('+esc(c.u)+')'}).join(", ")+'</div></div>';
    el.innerHTML=wide+narrow;
  }
  build("gastro"); build("cardio"); build("ent");

  document.querySelectorAll("[data-dots]").forEach(function(el){
    el.innerHTML=el.getAttribute("data-dots").split("").map(function(ch){return '<i class="d'+(ch==="k"?"":" "+ch)+'"></i>'}).join("");
  });

  function set(k){
    document.querySelectorAll("[data-c]").forEach(function(el){el.hidden=el.getAttribute("data-c")!==k});
    document.querySelectorAll(".seg button").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.set===k?"true":"false")});
    try{localStorage.setItem("case",k)}catch(e){}
  }
  document.querySelectorAll(".seg button").forEach(function(b){b.addEventListener("click",function(){set(b.dataset.set)})});
  var init="gastro";
  try{ var h=location.hash.slice(1), s=localStorage.getItem("case"); if(DATA[h]) init=h; else if(DATA[s]) init=s; }catch(e){}
  set(init);
})();
