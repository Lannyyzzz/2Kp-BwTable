'use strict';

(() => {
  if(!globalThis.bwAccess?.admin)return;
  const panel=document.getElementById('bw-sdk-debug');
  if(!panel)return;
  const output=panel.querySelector('pre');
  const copy=panel.querySelector('button');
  const status=panel.querySelector('output');
  const lines=[];
  const log=(text)=>{
    const stamp=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
    lines.push(stamp+' · '+text);
    if(lines.length>100)lines.shift();
    output.textContent=lines.join('\n');
  };
  const errorType=error=>{
    const code=Number(error?.response?.status ?? error?.status);
    if(code>=100 && code<=599)return 'HTTP '+code;
    const name=error?.name;
    return typeof name==='string' && /^[a-zA-Z][a-zA-Z ]{0,30}$/.test(name)?name:'Fehler';
  };
  copy.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(output.textContent);status.textContent='Diagnose kopiert.';}
    catch{
      const selection=window.getSelection();
      if(!selection){status.textContent='Bitte Diagnose manuell markieren und kopieren.';return;}
      const range=document.createRange();range.selectNodeContents(output);selection.removeAllRanges();selection.addRange(range);
      status.textContent='Diagnose markiert. Bitte kopieren.';
    }
  });
  const prototype=globalThis.HTMLPageSDK?.prototype;
  log('Seite '+document.title+' · Paket '+panel.dataset.package);
  if(!prototype)log('SDK '+panel.dataset.sdk+': HTMLPageSDK fehlt. Lokale Skriptdatei und Browserkonsole prüfen.');
  else {
    log('SDK '+panel.dataset.sdk+': geladen.');
    for(const method of ['getCurrentUser','addLink'])log(method+': '+(typeof prototype[method]==='function'?'vorhanden':'fehlt'));
    for(const method of ['init','getCurrentUser','listRows','queryRows','addRow','updateRow','deleteRow','batchAddRows','batchUpdateRows','batchDeleteRows','addLink','deleteLink','uploadFile','uploadImage']){
      const original=prototype[method];
      if(typeof original!=='function')continue;
      prototype[method]=async function(...args){
        const arg=args[0],table=typeof arg?.tableName==='string'?' · '+arg.tableName.slice(0,100):'';
        const start=performance.now(),title=method+table;
        log(title+' · gestartet');
        try{
          const answer=await original.apply(this,args);
          const elapsed=Math.round(performance.now()-start);
          const count=Array.isArray(answer?.data?.results)?' · '+answer.data.results.length+' Zeilen':'';
          const http=Number(answer?.status);
          log(title+' · '+(http>=100&&http<=599?'HTTP '+http:'Antwort')+' · '+elapsed+' ms'+count);
          return answer;
        }catch(error){
          log(title+' · '+errorType(error)+' · '+Math.round(performance.now()-start)+' ms');
          throw error;
        }
      };
    }
  }
  window.addEventListener('error',event=>{
    const file=event.filename || event.target?.src || event.target?.href;
    if(!file)return;
    const basename=file.split('/').at(-1)?.split('?')[0] || '';
    if(!/^[a-zA-Z0-9._-]+$/.test(basename))return;
    if(event.error){
      const detail=typeof event.error.message==='string'?event.error.message.replace(/[\r\n]+/g,' ').slice(0,200):'';
      log('Seitenfehler · '+basename+':'+(Number(event.lineno)||0)+' · '+errorType(event.error)+(detail?' · '+detail:''));
    }
    else if(event.target?.tagName==='SCRIPT'||event.target?.tagName==='LINK')log('Datei nicht geladen · '+basename);
  },true);
  window.addEventListener('unhandledrejection',event=>log('Nicht abgefangener Fehler · '+errorType(event.reason)));
  const current=document.getElementById('bw-current-user');
  if(current && typeof MutationObserver==='function'){
    new MutationObserver(()=>log(current.textContent)).observe(current,{childList:true,characterData:true,subtree:true});
  }
})();
