(()=>{
const key='basis.print.pending.v1', channel=id=>new BroadcastChannel('basis.print.'+id);
window.basisSend=(url,payload,note)=>{
 const id=crypto.randomUUID(),c=channel(id),until=Date.now()+60000;
 localStorage.setItem(key,JSON.stringify({id,until}));
 const stop=()=>{c.close();if(JSON.parse(localStorage.getItem(key)||'null')?.id===id)localStorage.removeItem(key)};
 const timer=setTimeout(()=>{stop();note.textContent='Keine Übergabe bestätigt. Ziel, Popup-Freigabe und gemeinsamen Browserspeicher prüfen.'},60000);
 c.onmessage=e=>{if(e.data==='ready'&&Date.now()<until){c.postMessage(payload);clearTimeout(timer);stop();note.textContent='Auswahl übertragen. Bitte im Seriendruck prüfen.'}};
 note.textContent='Warte auf Formularverwaltung …';window.open(url,'_blank','noopener');
};
window.basisReceive=callback=>{
 let p;try{p=JSON.parse(localStorage.getItem(key))}catch{return}
 if(!p||p.until<Date.now())return;
 const c=channel(p.id);c.onmessage=e=>{if(e.data?.ids&&Date.now()<p.until){c.close();callback(e.data)}};c.postMessage('ready');setTimeout(()=>c.close(),60000);
};
window.basisSubset=(result,p)=>{
 const {predicate,search}=personalQuery;
 const tests=p.filters.map(f=>{const col=result.columns.find(x=>x.key===f.field);if(!col)throw Error('Filterspalte fehlt');return predicate(f,col)});
 const words=search(p.search).split(/\s+/).filter(Boolean),ids=new Set(p.ids);
 const rows=result.rows.filter(r=>ids.has(r.id)&&tests.every(t=>t(r.cells))&&words.every(w=>search(result.columns.map(({key})=>{
 const v=r.cells[key];return typeof v==='boolean'?(v?'Ja':'Nein'):basisDashboardDate([v].flat().join(', '))}).join(' ')).includes(w)));
 if(rows.length!==ids.size||!rows.length||rows.some(r=>!r.personIds.length))throw Error('Treffer geändert oder Person fehlt. Dashboard aktualisieren und erneut übertragen.');
 return rows;
};
})();
