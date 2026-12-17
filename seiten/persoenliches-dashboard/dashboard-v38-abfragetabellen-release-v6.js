'use strict';
const $=id=>document.getElementById(id);
const tables={};
const arr=v=>Array.isArray(v)?v:v==null||v===''?[]:[v];
const ids=v=>arr(v).map(x=>typeof x==='string'?x:x?.row_id||x?._id||x?.id).filter(Boolean);
const users=v=>arr(v).flatMap(x=>typeof x==='string'?[x]:[x?.user_id,x?.username,x?.contact_email,x?.email,x?.id]).filter(Boolean).map(norm);
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
const full=p=>[p.Vorname,p.Name].filter(Boolean).join(' ');
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
const get=(table,id)=>tables[table]?.find(row=>row._id===id);
const related=(table,field,id)=>(tables[table]||[]).filter(row=>ids(row[field]).includes(id));
const links=(value,table,field='Bezeichnung')=>arr(value).map(x=>get(table,ids(x)[0])?.[field]||x?.display_value||'').filter(Boolean);
const dashboardDateLabel=value=>window.basisDashboardDate(String(value));
const range=(a,b)=>[a,b].filter(Boolean).map(v=>dashboardDateLabel(v)).join(' – ');
const roomName=r=>[r.RaumNr,r['Eindeutiger Name der Ressource']].filter(Boolean).join(' · ');
const canSeeDashboardTasks=()=>sourceHas(tasksPage,'eigene-aufgaben')||sourceHas(tasksPage,'ruecklaeufer');
const groups=[
 {name:'Praxis',page:'Ausbildungsprofil',tables:['Ausbildungen','Unterricht','Module','Rollen']},
 {name:'Zeitstrahl',page:'Mein Zeitstrahl',tables:['Abwesenheiten','Feinplanung','Buchungen']},
 {name:'Termine',page:'Mein Zeitstrahl',tables:['Kalender','Räume','Vorhaben']},
 {name:'Aufgaben',page:'Meine Aufgaben',tables:['Aufgaben','Aufgabenrueckmeldungen'],allowed:canSeeDashboardTasks},
 {name:'Brett',page:'Schwarzes Brett',tables:['Informationen','Meldelisten'],allowed:()=>sourceHas(boardPage,'fuer-mich')},
 {name:'IT',page:'IT-Ausstattung',tables:['IT-Ausstattung']},
 {name:'Anfragen',page:'Anfragen',tables:['Anfragen_Ausbildungen']},
 {name:'Listen',page:'Listen',tables:[],allowed:()=>canOpenSignups()},
 {name:'Wachplan',page:'Wachdienste',tables:[],allowed:canOpenWatchDuties}
];
const loaded=new Set();
let sdk,profile,failed=[],page='Übersicht',requestedTask='';
let signups, signupFailure='';
const runningGroups=new Set();
const tableReads=new Map();
let personalKtf, personalKtfHost, workspace;
let personalPane='Übersicht';
const canOpenSignups=()=>!!globalThis.bwAccess.personId && sourceHas(boardPage,'eintragungslisten-ansehen');
async function loadSignups(){
  if(!canOpenSignups())return;
  signups ??= bwEintragungslisten.connect({sdk:boundedReadSdk(),personId:globalThis.bwAccess.personId,
    has:code=>sourceHas(boardPage,code),ownName:()=>full(profile)});
  try{await signups.load();signupFailure='';}
  catch(error){signupFailure=error.message;}
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn,cls){const n=node('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;}
function select(values){
 const control=node('select');
 for(const [label,value] of values)control.add(new Option(label,value));
 return control;
}
function label(text,input){const n=node('label',text);n.append(input);return n;}
function modal(title,...body){$('dialog-title').textContent=title;$('dialog-body').replaceChildren(...body);if(!$('dialog').open)$('dialog').showModal();}
async function listDashboardRows(table,start,limit=100){
  let timer;
  try{
    return await Promise.race([
      sdk.listRows({tableName:table,start,limit}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Zeitüberschreitung: '+table)),12000);})
    ]);
  }finally{clearTimeout(timer);}
}
function boundedReadSdk(){
 const wrapper=Object.create(sdk);
 wrapper.listRows=({tableName,start=0,limit=100})=>listDashboardRows(tableName,start,limit);
 return wrapper;
}
async function read(table){
  if(table==='Vorhaben')return (await bwPlanungsdaten.read(boundedReadSdk(),table)).rows;
  const out=[];
  for(let start=0;;){
    const {data}=await listDashboardRows(table,start);
    if(!Array.isArray(data?.results))throw new Error('Tabellenzugriff prüfen: '+table);
    out.push(...decodeDashboardRows(table,data));
    if(data.results.length<100)return out;
    start+=data.results.length;
  }
}
function pending(text){
 const message=node('p',text,'dashboard-empty');
 message.setAttribute('role','status');
 return message;
}
function requiredGroups(){
 if(page==='Übersicht')return homeLoadOrder;
 if(page==='Mein Zeitstrahl')return ['Zeitstrahl','Termine','Praxis'];
 if(page==='Anfragen')return ['Anfragen','Zeitstrahl','Termine'];
 if(page==='Persönliche Daten'&&personalPane==='Ausbildungsprofil')return ['Praxis'];
 return groups.filter(group=>group.page===page).map(group=>group.name);
}
function redraw(){
 try{render();}
 catch(error){
   console.error('Dashboard · '+page,error);
   $('content').append(pending('Diese Ansicht konnte nicht vollständig dargestellt werden: '+error.message));
 }
}
function loadDashboard({refresh=false}={}){
 const required=requiredGroups();
 if(refresh){
   if($('dialog').open)$('dialog').close();
   for(const group of groups){
     if(!required.includes(group.name)||runningGroups.has(group.name))continue;
     loaded.delete(group.name);
     failed=failed.filter(name=>!group.tables.includes(name)&&name!==group.name);
   }
 }
 const next=required.map(name=>groups.find(group=>group.name===name))
   .filter(group=>group&&(!group.allowed||group.allowed())&&!loaded.has(group.name)&&!runningGroups.has(group.name));
 while(next.length&&runningGroups.size<2){
   const group=next.shift();
   runningGroups.add(group.name);
   void loadGroup(group).catch(error=>{
     failed.push(group.name);
     console.error('Dashboard · '+group.name,error);
   }).finally(()=>{
     loaded.add(group.name);
     runningGroups.delete(group.name);
     if(requiredGroups().includes(group.name))redraw();
     loadDashboard();
   });
 }
}
async function loadGroup(group){
 if(group.name==='Listen')await loadSignups();
 if(group.name==='Wachplan')await loadOpenWatchDuties();
 for(const table of group.tables){
   try{
     if(!tableReads.has(table))tableReads.set(table,read(table));
     tables[table]=await tableReads.get(table);
   }catch(error){
     delete tables[table];
     failed.push(table);
     console.error('Dashboard · '+table,error);
   }finally{tableReads.delete(table);}
   if(requiredGroups().includes(group.name))redraw();
 }
}
const finished=r=>['durchgeführt','abgeschlossen','absolviert'].includes(norm(r.Status));
const courses=p=>related('Ausbildungen','2Kp Personal_Teilnehmer',p._id).filter(r=>norm(r.Status)!=='storniert');
const course=r=>[courseTitle(r),range(r.Beginn,r.Ende)].filter(Boolean).join(' · ');
const openLessons=p=>{
 const done=new Set([...ids(p['Absolvierte Unterrichte']),...courses(p).filter(finished).flatMap(r=>ids(r.Unterricht))]);
 return [...new Set(ids(p['Pflicht Unterrichte']))].filter(id=>!done.has(id));
};
const absences=p=>related('Abwesenheiten','2Kp Personal_Mitarbeiter',p._id).filter(r=>norm(r.Abwesenheitsgrund)!=='anw'&&['genehmigt','übertragen'].includes(norm(r.Status)));
function card(title,items){
 const c=node('article',undefined,'card');c.append(node('h3',title));
 for(const item of items)c.append(node('div',item,'line'));
 if(!items.length)c.append(node('p','Keine Einträge.'));
 return c;
}
function roleCard(person){
 const entries=arr(person.Rollen).map(value=>{
   const row=get('Rollen',ids(value)[0]),name=row?.Bezeichnung||value?.display_value;
   return name ? [name,Math.max(0,Math.min(5,Number(row?.Ausbildungshöhe)||0))] : null;
 }).filter(Boolean);
 const section=node('section',undefined,'card');section.append(node('h3','Ausbildungsrollen'));
 if(!entries.length)section.append(node('p','Keine Einträge.'));
 for(const [name,stars] of entries){
   const line=node('div',undefined,'role-line line');
   line.append(node('span',name),node('span','★'.repeat(stars),'role-stars'));section.append(line);
 }
 return section;
}
const readinessFields={
 'comint sprache':['Grundlagen COMINT Spr','Modul A COMINT Spr','Modul B COMINT Spr'],
 'comint terf':['Grundlagen TErf','Modul A TErf','Modul B TErf'],
 elint:['Grundlagen ELINT','Modul A ELINT','Modul B1 ELINT'],
 saw:['Modul A SAW','Modul B1 SAW'],ltgderf:['Modul A SAW','Modul B1 SAW']
};
function readiness(person){
 const status=norm(person['Fachlich Einsatzklar']);
 if(status==='einsatzbereit')return ['Einsatzbereit','ready'];
 if(status==='nicht einsatzbereit')return ['Nicht einsatzbereit','not-ready'];
 return ['Einsatzbereitschaft offen','unknown'];
}
function readinessReasons(person){
 const reasons=[],department=norm(person.Fachbereich),dp=norm(person.DP_Ausb);
 if(dp==='spezialisierung fehlt')reasons.push('Spezialisierung fehlt');
 else if(dp.startsWith('nicht erfüllt'))reasons.push('Dienstpostenausbildung nicht erfüllt');
 const missing=(readinessFields[department]||[]).filter(field=>norm(person[field]).startsWith('nicht erfüllt'));
 if(missing.length)reasons.push('Fachausbildung offen: '+missing.join(', '));
 if(department==='comint sprache'){
   const expiry=String(person['Gültigkeit Russisch SLP']||'').slice(0,10);
   if(norm(person['Sprachausbildung erfüllt']).startsWith('nicht erfüllt') || expiry && expiry<=day()){
     reasons.push(!person['Russisch SLP']?'Russisch-SLP fehlt oder ist nicht erfasst':expiry && expiry<=day()?'Russisch-SLP abgelaufen':'Gültiger Russisch-SLP fehlt');
   }
 }
 return reasons.length?reasons:['Aus den vorliegenden Feldern ist keine konkrete Ursache erkennbar.'];
}
function recordDetails(title,table,row,person){
 const fields=node('dl',undefined,'record-details');
 const visible={
   Ausbildungen:['Status','Beginn','Ende','Bezeichnung','Inhalte','Ausbildungsbezeichnung','Raum','RaumNr','Unterricht'],
   Feinplanung:['Status','Raum','Beginn','Ende','Ausbildungsbezeichnung','Ergänzende Angaben'],
   'IT-Ausstattung':['Seriennummer','Gerät','Bezeichnung/Typ','Systemzugehörigkeit','Status','Raumnummer','Raum','Monitor','Bemerkung','Telefonnummer'],
   Unterricht:['Bezeichnung','Nummer','Art','BAZ','BAZ Modul','Modul Grobziel','Dauer']
 };
 const relation={Raum:['Räume','Eindeutiger Name der Ressource'],Unterricht:['Unterricht','Bezeichnung'],
   '2Kp Personal_Teilnehmer':['2Kp Personal','Name'],Verantwortlicher:['2Kp Personal','Name']};
 for(const [key,value] of Object.entries(row)){
   if(!(visible[table]||[]).includes(key) || value==null || value==='' || Array.isArray(value)&&!value.length)continue;
   const linkedField=relation[key];
   let text=linkedField ? links(value,...linkedField).join(', ') : arr(value).map(item=>typeof item==='object'?item.display_value||item.name||'':String(item)).filter(Boolean).join(' · ');
   if(key==='Bemerkungen'||key==='Ergänzende Angaben')text=text.split('\n').filter(line=>!line.startsWith('[Raummanagement] ')).join('\n');
   if(text)fields.append(node('dt',key),node('dd',text));
 }
 modal(title,fields,button('Zurück zum Profil',()=>modal('Ausbildungsstand und Profil',profileLayout(person,{inPopup:true}))));
}
function recordCard(title,table,records,description,person,fold=false){
 const c=node(fold?'details':'article',undefined,'card profile-records');
 c.append(node(fold?'summary':'h3',fold?title+' ('+records.length+')':title));
 if(!records.length)c.append(node('p','Keine Einträge.'));
 for(const row of records){
   const text=description(row)||'Datensatz öffnen';
   c.append(button(text,()=>recordDetails(text,table,row,person),'record-link'));
 }
 return c;
}
function profileLayout(person,{inPopup=false}={}){
 const block=node('div'),header=node('div',undefined,'profile-header'),grid=node('div',undefined,'grid profile-grid');
 const [status,state]=readiness(person),badge=node('span',status,'profile-badge');
 badge.dataset.readiness=state;
 header.append(node('h2',[person.DGrad,full(person)].filter(Boolean).join(' ')),
   node('p',[person.Einheit,person.Teileinheit,person.Fachbereich].filter(Boolean).join(' · ')),badge);
 if(state==='not-ready'){
   const reasons=node('aside',undefined,'readiness-note');reasons.append(node('strong','Grund für den Status'));
   for(const reason of readinessReasons(person))reasons.append(node('div',reason));
   header.append(reasons);
 }
 if(!loaded.has('Praxis')){
   block.append(header,pending('Ausbildungsdaten werden geladen …'));
   return block;
 }
 const all=courses(person), completedCourses=all.filter(finished), planned=distinctPlannedCourses(all.filter(row=>!finished(row))).sort((a,b)=>String(a.Beginn||'').localeCompare(String(b.Beginn||'')));
 const open=openLessons(person).map(id=>get('Unterricht',id) || {_id:id,Bezeichnung:arr(person['Pflicht Unterrichte']).find(item=>ids(item)[0]===id)?.display_value||'Unterricht ohne Bezeichnung'});
 const done=new Set([...ids(person['Absolvierte Unterrichte']),...completedCourses.flatMap(row=>ids(row.Unterricht))]);
 const complete=[],pendingModules=[];
 for(const id of ids(person.Module)){
   const module=get('Module',id);if(!module)continue;
   const topics=ids(module.Unterricht_Link),name=[module.Nummer,module.Bezeichnung].filter(Boolean).join(' · ');
   if(topics.length && topics.every(topic=>done.has(topic)))complete.push(name);
   else pendingModules.push(name+(topics.length?' · '+topics.filter(topic=>!done.has(topic)).length+' offen':''));
 }
 grid.append(card('Offene Module',pendingModules),card('Abgeschlossene Module',complete),
   recordCard('Geplante Ausbildungen','Ausbildungen',planned,course,person,inPopup),
   roleCard(person),
   recordCard('Absolvierte Ausbildungen','Ausbildungen',completedCourses,course,person,true),
   recordCard('Offene Pflichtunterrichte','Unterricht',open,r=>[r.Nummer,r.Bezeichnung].filter(Boolean).join(' · '),person,true));
 block.append(header,grid);return block;
}
function trainingRequests(person){
 return related('Anfragen_Ausbildungen','2Kp Personal_Teilnehmer',person._id);
}
function roomRequests(person){
 return (tables.Feinplanung||[]).filter(row=>row.Buchungsart==='Raumbuchung'&&belongsToDashboardPerson(row,person));
}
function trainingRequestTitle(row){
 return links(row.Buchungen,'Buchungen','Ausbildungsbezeichnung').join(', ')||
   ['Ausbildungsanfrage',row.LfdNr_Anfrage].filter(Boolean).join(' ');
}
function roomRequestTitle(row){
 const marker='[Raummanagement] ';
 let title='';
 try{
   const metadata=text(row['Ergänzende Angaben']).split('\n').find(line=>line.startsWith(marker));
   title=JSON.parse(metadata?.slice(marker.length)||'{}')?.title;
 }catch{}
 return row.Ausbildungsbezeichnung||title||'Raumanfrage';
}
function requestBlocks(){
 const grid=node('div',undefined,'grid request-blocks');
 const training=card('Ausbildungsanfragen',trainingRequests(profile).map(row=>
   [trainingRequestTitle(row),row.Status].filter(Boolean).join(' · ')));
 const rooms=card('Raumanfragen',roomRequests(profile).map(row=>
   [roomRequestTitle(row),links(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', '),
     range(row.Beginn,row.Ende),row.Status].filter(Boolean).join(' · ')));
 grid.append(training,rooms);return grid;
}
function updateIdentity(){
 $('identity').textContent=[profile.DGrad,full(profile),profile.Teileinheit].filter(Boolean).join(' · ');
}
const canReadPersonalKtf=()=>!!globalThis.bwAccess.personId;
function personalKtfView() {
 if (!personalKtfHost) {
   const host=node('div');
   const root=host.attachShadow({mode:'open'});
   root.append($('dashboard-igf-template').content.cloneNode(true));
   personalKtf=mountKtf({root,personalOnly:true,personalView:()=>personalPane,access:{
     sdk,personId:globalThis.bwAccess.personId,
     ktfPeople:{get:id=>id===profile._id ? profile : undefined},
     has:code=>code==='ktf-einsehen'?canReadPersonalKtf():
       code==='ktf-bearbeiten'&&globalThis.bwAccess.has('materialdaten-bearbeiten')
   }});
   personalKtfHost=host;
 }
 return personalKtfHost;
}
function appendPersonalKtf(content){
 try{
   content.append(personalKtfView());
   personalKtf.render();
 }catch(error){
   personalKtfHost=undefined;
   personalKtf=undefined;
   content.append(pending('Persönliche KTF-Daten konnten nicht geöffnet werden: '+error.message));
 }
}
function render(){
 const content=$('content');
 for(const tab of $('nav').querySelectorAll('[data-page]')){
   if(tab.dataset.page===page)tab.setAttribute('aria-current','page');
   else tab.removeAttribute('aria-current');
 }
 content.replaceChildren(node('h2',page));
 if(page==='Übersicht'){
   content.append(dashboardHome(profile));
 }else if(page==='Persönliche Daten'){
   const nav=node('div',null,'dashboard-subnav');
   nav.setAttribute('role','group');
   nav.setAttribute('aria-label','Persönliche Daten');
   for(const name of ['Übersicht','Ausbildungsprofil','Kontaktdaten','Ausbildungspassdaten','IGF-Daten','Materialdaten']){
     const tab=button(name,()=>{personalPane=name;loadDashboard();redraw();});
     tab.setAttribute('aria-pressed',String(name===personalPane));
     nav.append(tab);
   }
   const summary=node('section',null,'dashboard-person-summary');
   const name=[profile?.DGrad,profile?.Vorname,profile?.Name].filter(Boolean).join(' ');
   summary.append(node('h3',name||'Persönliche Daten'));
   if(profile?.Einheit)summary.append(node('p',profile.Einheit));
   content.append(summary,nav);
   nav.classList.add('dashboard-person-subnav');
   if(personalPane==='Ausbildungsprofil'){
     if(!loaded.has('Praxis'))content.append(pending('Ausbildungsprofil wird geladen …'));
     else{
       const missing=failed.filter(name=>['Ausbildungen','Unterricht','Module','Rollen'].includes(name));
       if(missing.length)content.append(pending('Daten konnten nicht geladen werden: '+missing.join(', ')+'.'));
       content.append(profileLayout(profile));
     }
   }else if(personalPane==='Kontaktdaten'){
     const grid=node('div',null,'dashboard-person-grid');
     const groups=[['Dienstlicher Kontakt',[['E-Mail','Dienstliche E-Mail'],['Fachbereich','Fachbereich']]]];
     for(const [heading,fields] of groups){
       const card=node('section',null,'dashboard-person-card');
       const details=node('dl',null,'dashboard-person-measures');
       for(const [key,title] of fields){
         const row=node('div');
         row.append(node('dt',title),node('dd',profile?.[key]||'—'));
         details.append(row);
       }
       card.append(node('h3',heading),details);
       grid.append(card);
     }
     content.append(grid);
     if(canReadPersonalKtf()){appendPersonalKtf(content);}
   }else if(canReadPersonalKtf()){
     appendPersonalKtf(content);
   }else content.append(pending('Für diese persönlichen KTF-Daten fehlt die Freigabe.'));
 }else if(page==='Arbeitsbereich'){
   if(!workspace){workspace=makeDashboardWorkspace(boundedReadSdk());void workspace.refresh();}
   content.append(workspace.host);
 }else if(page==='Ausbildungsprofil'){
   const missing=failed.filter(name=>['Ausbildungen','Unterricht','Module','Rollen'].includes(name));
   if(missing.length)content.append(pending('Daten konnten nicht geladen werden: '+missing.join(', ')+'.'));
   content.append(profileLayout(profile));
 }else if(page==='Mein Zeitstrahl'){
   if(!loaded.has('Zeitstrahl')&&!tables.Abwesenheiten){
     content.append(pending('Zeitstrahl wird geladen …'));
     return;
   }
   const personal=node('div',undefined,'personal-timeline-panel');
   if(failed.includes('Abwesenheiten'))personal.append(pending('Abwesenheiten konnten nicht geladen werden.'));
   renderPersonalTimeline(personal,profile);
   content.append(personal);
   if(loaded.has('Termine'))content.append(timelineAppointments(profile));
   else content.append(pending('Termine und Raumbuchungen werden geladen …'));
 }else if(page==='Anfragen'){
   if(!['Anfragen','Zeitstrahl','Termine'].every(group=>loaded.has(group)))content.append(pending('Anfragen werden geladen …'));
   else {
     const unavailable=failed.filter(name=>['Anfragen_Ausbildungen','Feinplanung','Buchungen','Räume'].includes(name));
     if(unavailable.length)content.append(pending('Daten konnten nicht geladen werden: '+unavailable.join(', ')+'.'));
     content.append(requestBlocks());
   }
 }else if(page==='Wachdienste'){
   content.append(loaded.has('Wachplan')?openWatchDuties():pending('Wachdienste werden geladen …'));
 }else if(page==='Listen'){
   const host=node('div');
   content.append(host);
   if(!loaded.has('Listen'))host.append(pending('Eintragungslisten werden geladen …'));
   else if(signupFailure)host.append(pending(signupFailure));
   else bwEintragungslisten.render(host,signups,{dashboard:true,onChange:render});
 }else if(page==='Schwarzes Brett'){
   content.append(node('h2','Für mich relevant'));
   if(sourceHas(boardPage,'fuer-mich')&&!loaded.has('Brett'))content.append(pending('Schwarzes Brett wird geladen …'));
   if(loaded.has('Brett')||tables.Informationen||tables.Meldelisten||!sourceHas(boardPage,'fuer-mich'))content.append(boardColumns(profile));
 }else if(page==='IT-Ausstattung'){
   content.append(loaded.has('IT')?equipmentCard(profile):pending('IT-Ausstattung wird geladen …'));
 }else if(page==='Meine Aufgaben'){
   if(!canSeeDashboardTasks())content.append(pending('Für „Meine Aufgaben“ fehlt die Freigabe.'));
   else if(!loaded.has('Aufgaben'))content.append(pending('Aufgaben werden geladen …'));
   else if(failed.includes('Aufgaben'))content.append(pending('Aufgaben konnten nicht geladen werden.'));
   else {
     if(failed.includes('Aufgabenrueckmeldungen'))content.append(pending('Rückmeldungen konnten nicht geladen werden.'));
     content.append(dashboardTaskView(profile,requestedTask));
     requestedTask='';
   }
 }
}
{
 const session=globalThis.bwDashboardSession;
 delete globalThis.bwDashboardSession;
 if(session?.profile){
   sdk=session.sdk;
   profile=session.profile;
   tables['2Kp Personal']=[profile];
   for(const tab of $('nav').querySelectorAll('[data-page]')){
     if(tab.dataset.page==='Wachdienste'&&!canOpenWatchDuties()){tab.hidden=true;continue;}
     if(tab.dataset.page==='Listen'){
       tab.hidden=!canOpenSignups();
       if(tab.hidden)continue;
     }
     tab.disabled=false;
     tab.addEventListener('click',()=>{
       const next=tab.dataset.page;
       if(next!=='Meine Aufgaben')requestedTask='';
       if(page!==next){page=next;loadDashboard();redraw();}
       else {loadDashboard();if(next==='Persönliche Daten')redraw();}
     });
   }
   $('bw-access-notice').hidden=true;
   $('app').hidden=false;
   $('dashboard-refresh').hidden=false;
   $('bw-feedback-open').hidden=false;
   $('dashboard-refresh').addEventListener('click',()=>{
     if(page==='Arbeitsbereich' && workspace)void workspace.refresh();
     else if(page==='Persönliche Daten' && personalPane!=='Ausbildungsprofil' && personalKtf)void personalKtf.refresh();
     else {loadDashboard({refresh:true});redraw();}
   });
   page='Übersicht';
   updateIdentity();
   loadDashboard();
   redraw();
 }else showBwAccessError(Error('Das BwTable-Konto ist in 2Kp Personal → Benutzername keinem eindeutigen Profil zugeordnet.'));
}
