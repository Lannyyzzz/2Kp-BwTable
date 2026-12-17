;(()=>{
'use strict';
const spec={"pages": {"11": {"title": "Dashboard", "release": 18, "tables": ["2Kp Personal", "Zugriffsmatrix", "Rechte_Rollen", "Links", "Feedback", "Buchungen", "Anfragen_Ausbildungen", "Abwesenheiten", "Informationen", "Aufgaben", "Aufgabenrueckmeldungen", "Personal_Favoriten", "Personal_Vorlagen", "Wachplan", "Vorhaben"]}}, "columns": {"2Kp Personal": [["Name", "0000", "text", null], ["Vorname", "j3t1", "text", null], ["DGrad", "5VXY", "single-select", null], ["Fachbereich", "GkJ4", "single-select", null], ["Benutzername", "681e", "collaborator", null], ["ZgFhr", "sexJ", "collaborator", null]], "Zugriffsmatrix": [["Name", "0000", "text", null], ["Seite", "6A9Q", "single-select", null], ["Rollen", "0CeQ", "link", "LN2K"], ["Rechte", "hy4N", "link", "L1Ea"], ["Nutzer", "VY71", "link", "CD91"]], "Rechte_Rollen": [["Bezeichung", "0000", "text", null], ["Art", "WLpb", "single-select", null], ["Seite", "6y47", "multiple-select", null], ["Funktionen", "02dX", "text", null], ["Rechte", "el1c", "link", "L1Ea"]], "Links": [["Seitenname", "0000", "text", null], ["URL-Link", "Z9is", "url", null]], "Feedback": [["Name", "0000", "text", null], ["Art", "Xh7q", "single-select", null], ["Nachricht", "E25t", "text", null], ["Screenshot", "lq4F", "file", null], ["Seite", "nFu8", "text", null], ["Status", "Wd9y", "single-select", null]], "Buchungen": [["Status", "0000", "single-select", null], ["Buchungs-ID", "teQH", "formula", null], ["Ausbildungsbezeichnung", "L7T3", "text", null], ["Beginn", "9Y4K", "date", null], ["Ende", "4cZT", "date", null], ["Anmeldeschluss", "bikZ", "date", null], ["Teilnehmer", "2uNE", "link", "CD91"]], "Anfragen_Ausbildungen": [["Name", "IOT2", "text", null], ["Vorname", "C826", "text", null], ["Status", "out0", "single-select", null], ["Buchungen", "nj3R", "link", "JUZ2"], ["Beginn", "0s63", "link-formula", null], ["Ende", "7SKr", "link-formula", null]], "Abwesenheiten": [["Zuordnung", "8kEn", "single-select", null], ["Status", "89tR", "single-select", null], ["2Kp Personal_Mitarbeiter", "58oF", "link", "QhJQ"], ["Beginn", "e8AG", "date", null], ["Ende", "e77r", "date", null], ["Abwesenheitsgrund", "Y1XN", "single-select", null]], "Informationen": [["Titel", "0000", "text", null], ["Art", "HgnN", "single-select", null], ["Status", "DMNK", "text", null], ["Text", "0fb4", "text", null], ["Datum", "Pj2m", "date", null]], "Aufgaben": [["Titel", "0000", "text", null], ["Text", "eQy0", "text", null], ["Meldeschluss", "6KI7", "date", null], ["Freigabe", "L92e", "single-select", null]], "Aufgabenrueckmeldungen": [["Titel", "0000", "text", null], ["Status", "J8TO", "single-select", null], ["An", "lQmM", "link", "CD91"], ["Ersteller", "kmkv", "link", "CD91"]], "Personal_Favoriten": [["Name", "0000", "text", null], ["Nutzer", "PeId", "link", "CD91"], ["Vorlage", "tF0j", "link", "jQp8"]], "Personal_Vorlagen": [["Name", "0000", "text", null], ["Tabellenname", "9fFC", "text", null], ["Datei", "vnC0", "file", null], ["Tabelle", "mZB7", "checkbox", null], ["Zugrifffuer", "f8Yf", "link", "L1Ea"], ["Seiten", "93YW", "multiple-select", null]], "Wachplan": [["Datum", "0000", "date", null], ["Art", "vLqZ", "single-select", null], ["Name", "2AkS", "link", "CD91"], ["Buchungsart", "LqXc", "single-select", null], ["Dienstbezug", "k57K", "text", null], ["Antragsstatus", "0W8O", "single-select", null]], "Vorhaben": [["Bezeichnung", "0000", "text", null], ["Beginn", "3l5t", "date", null], ["Ende", "U643", "date", null], ["Kategorie", "CS36", "single-select", null]]}},local="11",version=1;
const E=(p,t,s,c)=>{const a=document.createElement(t);if(s!=null)a.textContent=s;if(c)a.className=c;p.append(a);return a};
const option=(s,v,t)=>s.add(new Option(t,v));
function assess(expected,meta){
 if(!Array.isArray(meta)||!meta.length)return {level:1,issues:['Keine Spaltenmetadaten erhalten. Freigabe und SDK prüfen.']};
 const issues=[];let level=0;
 for(const [name,key,type,target] of expected){
  const found=meta.find(x=>x.name===name),same=meta.find(x=>x.key===key);
  if(!found){level=2;issues.push(name+(same?' · Name geändert. Schlüssel '+key+' prüfen.':' · fehlt oder ist ausgeblendet. Spaltenfreigabe prüfen.'));continue}
  if(found.key!==key){level=Math.max(level,1);issues.push(name+' · Feldschlüssel '+key+' nicht bestätigt. Zuordnung prüfen.')}
  if(found.type&&found.type!==type){level=2;issues.push(name+' · Feldtyp weicht ab. Erwartet wird '+type+'.')}
  if(!found.type){level=Math.max(level,1);issues.push(name+' · Feldtyp nicht prüfbar.')}
  if(target&&found.data?.other_table_id!==target){
   level=Math.max(level,found.data?.other_table_id?2:1);issues.push(name+' · '+(found.data?.other_table_id?'Verknüpfungsziel weicht ab.':'Verknüpfungsziel nicht prüfbar.'))
  }
 }
 return {level,issues}
}
async function check(sdk,table){
 let timer;
 try{
  const result=await Promise.race([sdk.listRows({tableName:table,start:0,limit:1}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),10000)})]);
  if(result?.error||result?.data?.error||!Array.isArray(result?.data?.results))throw Error('read');
  return assess(spec.columns[table],result.data.metadata)
 }catch(e){return {level:2,issues:[e.message==='timeout'?'Zeitüberschreitung. Verbindung prüfen und erneut testen.':'Tabelle nicht lesbar. Seitenfreigabe, Tabellenname und Verbindung prüfen.']}}
 finally{clearTimeout(timer)}
}
function exportFile(report){
 const a=document.createElement('a');a.download='BASIS-Diagnose-'+report.page+'.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function validate(r){
 const item=spec.pages[r?.page];
 if(!Object.hasOwn(spec.pages,r?.page)||r.format!=='BASIS-Diagnose'||r.schema!==version||!Number.isSafeInteger(r.time)||!Number.isSafeInteger(r.release)||!Array.isArray(r.rows)||r.rows.length!==item.tables.length||new Set(r.rows.map(x=>x.table)).size!==r.rows.length)throw Error('Bericht passt nicht zu diesem Prüfplan.');
 for(const x of r.rows)if(!item.tables.includes(x.table)||![0,1,2].includes(x.level)||!Array.isArray(x.issues)||x.issues.length>400||!x.issues.every(y=>typeof y==='string'&&y.length<500)||(x.level===0)!==(x.issues.length===0))throw Error('Ungültiger Prüfeintrag.');
 return r
}
function mount(host,central){
 const source=spec.pages[local],reports=new Map();let busy=false;
 host.classList.add('bd-panel');
 E(host,'h2',central?'Systemdiagnose':'Seitenprüfung · '+source.title);
 E(host,'p','Lesetest mit dem aktuellen Konto. Verglichen werden ausgewählte Spalten, Feldtypen, Schlüssel und Verknüpfungsziele. Es werden keine Datensätze verändert oder in den Bericht übernommen.');
 const tools=E(host,'div',null,'bd-line'),run=E(tools,'button','Prüfung starten');run.type='button';
 const save=E(tools,'button','Bericht speichern');save.type='button';save.disabled=true;
 const status=E(host,'p','Noch keine Prüfung durchgeführt.');status.setAttribute('role','status');
 const selects=E(host,'div',null,'bd-line'),page=E(selects,'select'),filter=E(selects,'select'),search=E(selects,'input');
 page.setAttribute('aria-label','Seite');filter.setAttribute('aria-label','Prüfstatus');search.placeholder='Tabelle oder Spalte suchen';search.setAttribute('aria-label',search.placeholder);
 if(central)option(page,'*','Alle Seiten');
 for(const [k,v] of Object.entries(spec.pages))option(page,k,v.title+' · V'+v.release);
 page.value=local;page.hidden=!central;
 for(const [k,v] of [['*','Alle Ergebnisse'],['problems','Nur Auffälligkeiten'],['2','Rot · Fehler'],['1','Gelb · Prüfen'],['0','Grün · OK'],['3','Grau · Ohne Bericht']])option(filter,k,v);
 const counts=E(host,'div',null,'bd-line'),out=E(host,'div');
 const labels=['OK','Prüfen','Fehler','Ohne Bericht'];
 function render(){
  counts.replaceChildren();out.replaceChildren();const sums=[0,0,0,0];
  save.disabled=!reports.has(page.value);
  for(const [k,v] of Object.entries(spec.pages)){
   if(page.value!=='*'&&k!==page.value)continue;
   const report=reports.get(k),group=document.createElement('section');
   E(group,'h3',v.title+' · Soll V'+v.release);
   if(report){
    E(group,'small',(k===local?'Lokale Prüfung':'Importierter Bericht')+' · V'+report.release+' · '+new Date(report.time).toLocaleString('de-DE'));
   }
   const rows=report?[...report.rows]:[{table:'Lokale Prüfung ausstehend',level:3,issues:['Auf der Seite „Seite prüfen“ wählen und den Bericht hier einlesen.']}];
   if(report&&(report.release!==v.release||Date.now()-report.time>86400000||report.time>Date.now()+60000))rows.unshift({level:1,table:'Berichtsstand',issues:['Version oder Zeitstempel prüfen. Bitte neuen Bericht erzeugen.']});
   let n=0;
   for(const x of rows.sort((a,b)=>b.level-a.level)){
    sums[x.level]++;
    if(filter.value==='problems'?![1,2].includes(x.level):filter.value!=='*'&&filter.value!==String(x.level))continue;
    if(![x.table,...x.issues,...(spec.columns[x.table]||[]).map(f=>f[0])].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))continue;
    n++;let row=E(group,'details');row.open=x.level===2;
    let title=E(row,'summary');E(title,'span',labels[x.level],'bd-'+x.level);E(title,'strong',x.table);
    for(const s of x.issues)E(row,'p',s);
    if(spec.columns[x.table])E(row,'small','Prüfumfang · '+spec.columns[x.table].map(c=>c[0]).join(', '))
   }
   if(n)out.append(group)
  }
  sums.forEach((v,i)=>E(counts,'span',v+' '+labels[i],'bd-'+i));
  if(!out.children.length)E(out,'p','Keine passenden Ergebnisse.')
 }
 if(central){
  const file=E(tools,'input');file.type='file';file.accept='.json';file.multiple=true;file.hidden=true;
  const imp=E(tools,'button','Seitenberichte einlesen');imp.type='button';imp.onclick=()=>file.click();
  file.onchange=async()=>{
   let accepted=0,skipped=0;
   for(const f of file.files)try{
    if(f.size>524288)throw Error();
    const r=validate(JSON.parse(await f.text()));
    if(r.page===local||reports.get(r.page)?.time>=r.time)throw Error();
    reports.set(r.page,r);accepted++
   }catch{skipped++}
   file.value='';status.textContent=accepted+' eingelesen · '+skipped+' übersprungen (älter, ungültig oder Verwaltung).';page.value='*';render()
  };
  E(host,'p','Importierte Berichte gelten nur bis zum Neuladen. Sie zeigen den Prüfzeitpunkt und werden nicht automatisch aktualisiert. Grün bestätigt ausschließlich die aufgeführten Strukturprüfungen. Schreibrechte werden nicht getestet.')
 }
 save.onclick=()=>{if(reports.has(page.value))exportFile(reports.get(page.value))};
 page.onchange=filter.onchange=search.oninput=render;render();
 run.onclick=async()=>{
  if(busy)return;busy=run.disabled=true;page.value=local;filter.value='*';search.value='';reports.delete(local);render();
  try{
   let sdk=globalThis.bwAccess?.sdk;
   if(!sdk){sdk=new HTMLPageSDK();await sdk.init()}
   const rows=[];let i=0;
   async function worker(){while(i<source.tables.length){let name=source.tables[i++];status.textContent='Prüfe '+source.title+' · '+i+' / '+source.tables.length+' · '+name;rows.push({table:name,...await check(sdk,name)})}}
   await Promise.all([worker(),worker(),worker()]);
   reports.set(local,{format:'BASIS-Diagnose',schema:version,time:Date.now(),page:local,release:source.release,rows});
   status.textContent=source.title+' · '+rows.length+' Tabellen geprüft. Für die Ergebnisse dieser Seite den Bericht speichern.';render()
  }catch{status.textContent='Keine Verbindung. Bitte die Seite in BwTable öffnen und erneut prüfen.'}
  finally{busy=run.disabled=false}
 }
}
globalThis.basisEnableDiagnosis=()=>{
 if(local==='15'){
  const host=document.getElementById('bw-diagnose-panel');if(host)mount(host,true);return
 }
 const wrap=document.querySelector('.basis-role-choice');if(!wrap)return;
 const b=document.createElement('button');b.type='button';b.textContent='Seite prüfen';b.className='bd-open';wrap.parentElement.append(b);
 b.onclick=()=>{
  const dialog=E(document.body,'dialog',null,'bd-dialog');dialog.setAttribute('aria-label','Seitenprüfung');
  const close=E(dialog,'button','Schließen');close.type='button';close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
  mount(E(dialog,'section'),false);dialog.showModal()
 }
};
})();
