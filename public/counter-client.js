// Statistics are optional. The only questionnaire-derived value on the wire is its digest.
(function () {
  'use strict';
  var base=document.documentElement.dataset.runCounterUrl;
  var display=document.getElementById('analysis-count');
  var note=document.getElementById('analysis-count-status');
  if(!base||!display||!note)return;
  var pending=new Map(),socket=null,retryTimer,refreshTimer,backoff=2000;
  var running=false,httpAvailable=false;
  function status(){
    var online=socket&&socket.readyState===1;
    note.textContent=online?'В реальном времени':httpAvailable?'Обновляется с интервалом':'Нет связи со счётчиком';
    note.classList.toggle('is-online',!!online);
  }
  function show(n){
    if(Number.isSafeInteger(n)&&n>=0)display.textContent=n.toLocaleString('ru-RU');
  }
  async function send(run){
    if(run.busy||!running)return;
    run.busy=true;
    try{
      var reply=await fetch(base+'/api/increment',{
        method:'POST',mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({eventId:run.eventId,fingerprint:run.fingerprint}),
        signal:AbortSignal.timeout(10000)
      });
      if(reply.ok){
        var data=await reply.json();
        if(Number.isSafeInteger(data.count)){
          pending.delete(run.eventId);
          show(data.count);
          httpAvailable=true;
        }
      }else if(reply.status===400)pending.delete(run.eventId);
    }catch(e){httpAvailable=false;}
    finally{run.busy=false;status();}
  }
  async function refresh(){
    if(!running)return;
    pending.forEach(send);
    if(socket&&socket.readyState===1)return;
    try{
      var response=await fetch(base+'/api/count',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
      if(!response.ok)throw new Error();
      show((await response.json()).count);
      httpAvailable=true;
    }catch(e){httpAvailable=false;}
    status();
  }
  function connect(){
    if(!running||socket)return;
    function retry(){
      socket=null;
      if(!running)return;
      status();
      retryTimer=setTimeout(connect,backoff);
      backoff=Math.min(60000,2*backoff);
    }
    try{socket=new WebSocket(base.replace(/^https:/,'wss:')+'/ws');}
    catch(e){retry();return;}
    socket.onopen=function(){backoff=2000;status();};
    socket.onmessage=function(e){
      try{var msg=JSON.parse(e.data);if(msg.type==='count')show(msg.value);}catch(err){}
    };
    socket.onclose=retry;
  }
  function start(){
    if(running)return;
    running=true;
    refresh();
    connect();
    refreshTimer=setInterval(refresh,60000);
  }
  window.addEventListener('pagehide',function(){
    running=false;
    clearTimeout(retryTimer);
    clearInterval(refreshTimer);
    if(socket){socket.onclose=null;socket.close();socket=null;}
    pending.clear();
  });
  window.addEventListener('pageshow',start);
  window.addEventListener('online',refresh);
  window.addEventListener('analysis-fingerprint',function(event){
    var hash=event.detail;
    if(!running||typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash))return;
    var run={eventId:crypto.randomUUID(),fingerprint:hash,busy:false};
    pending.set(run.eventId,run);
    send(run);
  });
  start();
})();
