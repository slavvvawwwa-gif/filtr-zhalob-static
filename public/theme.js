/* Сохраняется только оформление, без анкет и медицинских данных. */
(function(){
  var key='complaint-filter-theme', theme='dark';
  try { var saved=localStorage.getItem(key); if(saved==='light'||saved==='dark')theme=saved; } catch(e){}
  function apply(value){
    theme=value;document.documentElement.setAttribute('data-theme',theme);
    var button=document.getElementById('theme-toggle');
    if(button){button.textContent=theme==='dark'?'Светлая тема':'Тёмная тема';button.setAttribute('aria-label',theme==='dark'?'Включить светлую тему':'Включить тёмную тему');button.setAttribute('aria-pressed',theme==='light'?'true':'false');}
  }
  apply(theme);
  function ready(){apply(theme);var button=document.getElementById('theme-toggle');if(button)button.addEventListener('click',function(){apply(theme==='dark'?'light':'dark');try{localStorage.setItem(key,theme);}catch(e){}});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
  window.addEventListener('storage',function(e){if(e.key===key)apply(e.newValue==='light'?'light':'dark');});
})();
