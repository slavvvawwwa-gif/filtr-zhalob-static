(function(){
  const sizeKey='v4-doctors-result-share';
  let share=null;
  try{
    const stored=Number(localStorage.getItem(sizeKey));
    if(stored>0&&stored<1)share=stored;
  }catch(e){}
  function addDivider(panel,list,preview){
    const grip=document.createElement('div');
    grip.className='doctor-divider';
    grip.setAttribute('role','separator');
    grip.setAttribute('aria-orientation','vertical');
    grip.setAttribute('aria-label','Ширина общего итога');
    grip.setAttribute('aria-controls','v4-text');
    grip.title='Потяните влево или вправо. Двойной щелчок возвращает исходную ширину.';
    grip.tabIndex=0;
    preview.before(grip);
    function measure(){
      const left=list.getBoundingClientRect().left,right=panel.getBoundingClientRect().right;
      const scale=panel.getBoundingClientRect().width/panel.offsetWidth;
      const space=(right-left)/scale-grip.offsetWidth;
      return {space,scale,min:Math.max(252,space*.20),max:space-Math.max(321,space*.32)};
    }
    function layout(){
      if(!grip.offsetWidth)return;
      const {min,max,space}=measure();
      const ideal=share===null?Math.min(426,Math.max(286,document.body.clientWidth*.26)):space*share;
      const size=Math.round(Math.max(min,Math.min(ideal,max)));
      panel.style.setProperty('--result-size',size+'px');
      grip.setAttribute('aria-valuemin',Math.round(min));
      grip.setAttribute('aria-valuemax',Math.round(max));
      grip.setAttribute('aria-valuenow',size);
      grip.setAttribute('aria-valuetext',size+' пикселей');
    }
    function adjust(width){
      const {space,max,min}=measure();
      share=Math.max(min,Math.min(width,max))/space;
      layout();
    }
    function save(){
      try{
        if(share===null)localStorage.removeItem(sizeKey);
        else localStorage.setItem(sizeKey,String(share));
      }catch(e){}
    }
    function reset(){share=null;layout();save();}
    let drag=null;
    grip.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      drag={id:e.pointerId,x:e.clientX,width:preview.offsetWidth};
      grip.setPointerCapture(e.pointerId);
      grip.classList.add('moving');
    });
    grip.addEventListener('pointermove',e=>{
      if(!drag||e.pointerId!==drag.id||e.clientX===drag.x&&!drag.moved)return;
      drag.moved=true;
      adjust(drag.width+(drag.x-e.clientX)/measure().scale);
    });
    grip.addEventListener('lostpointercapture',()=>{
      drag=null;grip.classList.remove('moving');save();
    });
    grip.addEventListener('dblclick',reset);
    grip.addEventListener('keydown',e=>{
      const step=e.shiftKey?60:16;
      const width=preview.offsetWidth;
      if(e.key==='ArrowLeft')adjust(width+step);
      else if(e.key==='ArrowRight')adjust(width-step);
      else if(e.key==='Enter'||e.key==='Home')reset();
      else return;
      e.preventDefault();save();
    });
    // The last mounted panel owns the resize observer, including after a rebuild.
    if(observer)observer.disconnect();
    observer=new ResizeObserver(layout);
    observer.observe(panel);
    observer.observe(list);
    layout();
  }
  let observer;
  function mount(out){
    const panel=out.querySelector('.v4-panel');
    const groups=Array.from(panel.querySelectorAll('.study-group'));
    const list=panel.querySelector('.study-groups');
    const field=panel.querySelector('#v4-text');
    const nav=document.createElement('nav');
    nav.className='doctor-nav';
    nav.setAttribute('aria-label','Направления');
    nav.innerHTML='<h3>Направления</h3>';
    const preview=document.createElement('aside');
    preview.className='doctor-result';
    preview.setAttribute('aria-label','Общий итог');
    preview.append(panel.querySelector('.v4-panel-head'),field,panel.querySelector('.v4-hint'));
    preview.querySelector('h2').textContent='Общий итог';
    preview.querySelector('.v4-hint').textContent='Правки жалоб в карточке и общем итоге автоматически переносятся в раздел терапевта. Отменить — Ctrl+Z или ⌘Z. Повторить — Ctrl+Shift+Z или ⇧⌘Z.';
    panel.querySelectorAll('.v4-label').forEach(label=>label.remove());
    field.setAttribute('aria-label','Редактируемый итог для копирования');
    field.removeAttribute('aria-labelledby');
    const bar=document.createElement('div');
    bar.className='doctor-bar';
    bar.innerHTML='<h2>Выбор исследований</h2><span role="status"></span><button type="button" class="btn to-result">К итогу ↓</button>';
    bar.querySelector('button').onclick=()=>preview.scrollIntoView({block:'start'});
    const density=document.createElement('button');
    density.type='button';density.className='btn density';
    function refreshDensity(){
      const tight=document.body.dataset.density!=='normal';
      density.textContent=tight?'Крупнее':'Компактнее';
      density.setAttribute('aria-label',tight?'Крупнее: увеличить шрифт и интервалы':'Компактнее: уменьшить шрифт и интервалы');
    }
    density.onclick=()=>{
      document.body.dataset.density=document.body.dataset.density==='normal'?'compact':'normal';
      refreshDensity();
    };
    refreshDensity();bar.insertBefore(density,bar.querySelector('.to-result'));
    panel.prepend(bar,nav);
    panel.append(preview);
    addDivider(panel,list,preview);
    const entries=groups.map(group=>{
      // Keep full labels in the appointment text and in accessible checkbox names.
      group.querySelectorAll('.study-option span').forEach(span=>{
        const full=span.textContent;
        const short=full.replace(/(МРТ|КТ|УЗИ|УЗДС) \((?:магнитно-резонансная томография|компьютерная томография|ультразвуковое исследование|ультразвуковое дуплексное сканирование)\)/gi,'$1');
        if(short!==full){span.title=full;span.textContent=short;}
      });
      const id=group.querySelector('.study-add').dataset.direction;
      const heading=group.querySelector('summary');
      const title=heading.querySelector('span').textContent;
      const button=document.createElement('button');
      button.type='button';
      const name=document.createElement('span'),badge=document.createElement('span');
      name.textContent=title;badge.className='doc-count';
      button.append(name,badge);nav.append(button);
      group.id='direction-'+id;
      button.setAttribute('aria-controls',group.id);
      heading.addEventListener('click',event=>event.preventDefault());
      heading.tabIndex=-1;
      const counter=document.createElement('span');
      counter.className='doc-count';
      heading.querySelector('span').after(counter);
      const entry={id,button,group,badge,counter};
      button.onclick=()=>{
        choose(entry);
        if(innerWidth<940||panel.getBoundingClientRect().top<0)bar.scrollIntoView({block:'start',behavior:'instant'});
      };
      return entry;
    });
    function choose(active){
      panel.dataset.activeDoctor=active.id;
      entries.forEach(({group,button,id})=>{
        group.hidden=id!==active.id;
        group.open=true;
        button.setAttribute('aria-pressed',String(id===active.id));
      });
      list.scrollTop=0;
      if(active.button.offsetLeft<nav.scrollLeft||active.button.offsetLeft+active.button.offsetWidth>nav.scrollLeft+nav.clientWidth)
        nav.scrollLeft=active.button.offsetLeft-nav.offsetLeft-6;
    }
    function update(){
      let total=0;
      entries.forEach(({group,badge,counter})=>{
        const picked=group.querySelectorAll('[data-study]:checked').length;
        total+=picked;
        badge.textContent=picked;
        counter.textContent=picked+' из '+group.querySelectorAll('[data-study]').length;
      });
      bar.querySelector('span').textContent='Направлений: '+entries.length+'  ·  Выбрано: '+total;
    }
    if(entries.length)choose(entries.find(e=>e.id===panel.dataset.activeDoctor)||entries[0]);
    else nav.hidden=true;
    update();
    return {update};
  }
  window.DoctorsView={mount};
})();
