'use strict';

function dashboardAction(label,page) {
  const button=node('button',label,'dashboard-tile');
  button.type='button';
  button.addEventListener('click',()=>document.querySelector('[data-page="'+page+'"]')?.click());
  return button;
}

function dashboardCard(title) {
  const card=node('section',null,'card dashboard-card');
  card.append(node('h3',title));
  return card;
}

function dashboardList(card,entries,empty) {
  if(!entries.length) {
    card.append(node('p',empty,'meta'));
    return;
  }
  const list=node('ul',null,'dashboard-list');
  for(const {title,detail,open} of entries.slice(0,5)) {
    const item=node('li'), button=node('button',null,'dashboard-tile');
    button.type='button';
    button.append(node('strong',title),node('small',detail));
    button.addEventListener('click',open);
    item.append(button); list.append(item);
  }
  card.append(list);
}

const dashboardHandoutFailures=new Set();
function setDashboardHandoutPending(id,pending) {
  const key='training-handout-pending:'+id;
  if(pending) dashboardHandoutFailures.add(id);else dashboardHandoutFailures.delete(id);
  try {if(pending) localStorage.setItem(key,'1');else localStorage.removeItem(key);} catch {}
}

function dashboardHandoutPending(id) {
  try {return dashboardHandoutFailures.has(id) || localStorage.getItem('training-handout-pending:'+id)==='1';}
  catch {return dashboardHandoutFailures.has(id);}
}

function dashboardFollowups() {
  if(!tables.Feinplanung || !tables.Ausbildungen || !tables.Buchungen) return [];
  const personal=rows('Ausbildungen').filter(row=>!cancelled(row));
  const byDetail=new Map();
  for(const row of personal) for(const id of ids(row.Feinplanung)) {
    if(!byDetail.has(id)) byDetail.set(id,[]);
    byDetail.get(id).push(row);
  }
  const followups=[];
  for(const booking of sorted(modules()).filter(row=>row.Status==='Planung abgeschlossen')) {
    const detail=detailsFor(booking).filter(row=>['Planung abgeschlossen','Durchgeführt'].includes(row.Status) && interval(row) && ids(row.Unterrichte).length);
    if(!detail.length) continue;
    let missing=0;
    for(const entry of detail) {
      const assigned=[...(byDetail.get(entry._id) || []),...ids(entry.Ausbildungen).map(id=>byRow('Ausbildungen',id)).filter(row=>row && !cancelled(row))];
      const present=new Set(assigned.flatMap(row=>ids(row.Unterricht)
        .flatMap(lesson=>ids(row['2Kp Personal_Teilnehmer']).map(person=>lesson+'|'+person))));
      for(const lesson of fineIds(entry.Unterrichte)) for(const person of fineIds(entry.Teilnehmer)) {
        if(!present.has(lesson+'|'+person)) missing++;
      }
    }
    const attachments=items(booking.Unterrichtsplan), notes=[];
    if(missing) notes.push(missing===1 ? '1 persönlicher Termin fehlt' : missing+' persönliche Termine fehlen');
    if(dashboardHandoutPending(booking._id)) notes.push('PDF und Outlook-Datei aktualisieren');
    else if(!attachments.some(file=>isFineHandoutPdf(file,booking)) ||
      !attachments.some(file=>isFineHandoutIcs(file,booking))) notes.push('PDF oder Outlook-Datei fehlt');
    if(notes.length) followups.push({title:eventName(booking,false),detail:notes.join(' · '),
      open:()=>jumpToFineBooking(booking._id)});
  }
  return followups;
}

function canSeeOwnLessons(){
  return !!trainingAccess?.personId && trainingPermission('meine-unterrichte');
}

function ownInstructorLessons(personId){
  if(!personId)return [];
  return sorted(rows('Feinplanung').filter(row=>ids(row.Ausbilder).includes(personId)
    && ids(row.Unterrichte).length && !cancelled(row) && !finished(row)
    && interval(row) && dateKey(row.Ende || row.Ende_berechnet)>=today()));
}

function renderOwnInstructorLessons(){
  const target=get('own-lessons-results');
  target.replaceChildren();
  if(!canSeeOwnLessons())return;
  if(!tables.Feinplanung){
    target.append(node('p','Feinplanung konnte nicht geladen werden. Bitte Lesefreigabe prüfen.'));
    return;
  }
  const lessons=ownInstructorLessons(trainingAccess.personId);
  if(!lessons.length){target.append(node('p','Keine kommenden eigenen Unterrichte.'));return;}
  for(const row of lessons){
    const card=node('details',null,'card'), heading=node('summary');
    heading.append(node('strong',eventName(row,true)),node('span',period(row),'meta'));
    card.append(heading,node('p','Status: '+(row.Status || 'Offen')));
    const rooms=labels(row.Raum,'Räume','Eindeutiger Name der Ressource');
    card.append(node('p','Raum: '+(rooms.join(', ') || (ids(row.Raum).length?'Raumname nicht lesbar':'Offen'))));
    const people=ids(row.Teilnehmer).map(id=>byRow('2Kp Personal',id)).filter(Boolean);
    card.append(node('h3','Teilnehmer'));
    const roster=node('ul');
    for(const person of people)roster.append(node('li',personName(person)));
    if(people.length)card.append(roster);
    if(ids(row.Teilnehmer).length>people.length)card.append(node('p','Weitere Teilnehmer sind im freigegebenen Personenkreis nicht lesbar.','meta'));
    else if(!people.length && !row['Teilnehmer extern'])card.append(node('p','Keine Teilnehmer zugeordnet.','meta'));
    if(row['Teilnehmer extern'])card.append(node('p','Nicht angelegte Teilnehmer: '+row['Teilnehmer extern']));
    const documents=node('div',null,'toolbar');
    const direct=new Set(ids(row.Buchungen));
    const bookings=rows('Buchungen').filter(booking=>!cancelled(booking)
      && (direct.has(booking._id) || ids(booking.Feinplanung).includes(row._id)));
    for(const booking of bookings){
      documentLinks(documents,booking);
      documentLinks(documents,{Unterrichtsplan:booking.Dateien});
    }
    documentLinks(documents,{Unterrichtsplan:row.Dateien});
    if(documents.childElementCount)card.append(node('h3','Unterrichtsplan und Unterlagen'),documents);
    target.append(card);
  }
}

function renderDashboard() {
  const container=get('dashboard-content'), day=today();
  const upcoming=sorted(displayedBookings().filter(activeUpcoming));
  const deadlines=upcoming.filter(row=>row.buchbar==='Buchbar' && validDate(dateKey(row.Anmeldeschluss))
      && dateKey(row.Anmeldeschluss)>=day && dateKey(row.Anmeldeschluss)<=advance(day,14))
    .sort((a,b)=>String(a.Anmeldeschluss).localeCompare(String(b.Anmeldeschluss)));
  const stats=node('div',null,'dashboard-stats');
  function stat(value,label,page) {
    const button=dashboardAction('',page);
    button.classList.add('dashboard-metric');
    button.append(node('strong',value),node('span',label));
    stats.append(button);
  }
  if(trainingPermission('ausbildungen')){
    stat(tables.Buchungen ? upcoming.length : '—','Kommende Ausbildungen','training');
    stat(tables.Buchungen ? deadlines.length : '—','Anmeldefristen in den nächsten 14 Tagen','training');
  }
  if(internalView && approvalVisible && trainingPermission('ausbildungsanfragen-verwalten')) {
    stat(tables[requestTable] ? rows(requestTable).filter(row=>row.Status==='Neu').length : '—','Neue Anfragen','requests');
  }

  const grid=node('div',null,'dashboard-grid');
  const next=dashboardCard('Nächste Ausbildungen'), due=dashboardCard('Anmeldefristen');
  if(trainingPermission('ausbildungen')||trainingPermission('ausbildungskalender'))dashboardList(next,upcoming.map(row=>({
    title:eventName(row,false),detail:period(row),open:()=>openEvent(row,false)
  })),tables.Buchungen ? 'Keine kommenden Ausbildungen.' : 'Buchungen sind noch nicht verfügbar.');
  if(trainingPermission('ausbildungen'))dashboardList(due,deadlines.map(row=>({
    title:eventName(row,false),detail:'Anmeldeschluss '+time(row.Anmeldeschluss),open:()=>openEvent(row,false)
  })),tables.Buchungen ? 'In den nächsten 14 Tagen läuft keine Anmeldefrist ab.' : 'Buchungen sind noch nicht verfügbar.');
  const calendar=dashboardAction('Zum Kalender','timeline');
  const training=dashboardAction('Zu den Ausbildungen','training');
  calendar.classList.add('dashboard-footer');
  training.classList.add('dashboard-footer');
  if(trainingPermission('ausbildungskalender'))next.append(calendar);
  if(trainingPermission('jahresansicht')&&!trainingAccess.external)next.append(dashboardAction('Jahresübersicht','year'));
  if(canSeeOwnLessons())next.append(dashboardAction('Meine Unterrichte','own-lessons'));
  if(trainingPermission('ausbildungen'))due.append(training);
  if(next.children.length>1)grid.append(next);
  if(internalView && trainingPermission('ausbildungsanfragen-verwalten') && trainingPermission('externe-planung-genehmigen')){
    const requests=node('section');
    requests.append(node('h4','Angefragte Ausbildung'));
    dashboardList(requests,sorted([...(tables.Buchungen?.values() || [])].filter(row=>row.Status==='Extern')).map(row=>({
      title:eventName(row,false),detail:period(row),open:()=>openEvent(row,false)
    })),'Keine angefragten Ausbildungen.');
    due.append(requests);
  }
  if(due.children.length>1)grid.append(due);
  if(trainingPermission('planung-extern')){
    const request=dashboardCard('Ausbildung anfragen');
    request.append(dashboardAction('Extern – Planung erstellen','external-planning'));grid.append(request);
  }

  if(internalView) {
    const internal=dashboardCard('Interne Ansichten'), links=node('div',null,'dashboard-shortcuts');
    if(trainingPermission('qualifikationen'))links.append(dashboardAction('Ausbildungsstand','qualifications'));
    for(const [page,label] of [['participants','Teilnehmer-Zeitstrahl'],['issues','Offene Punkte']]) {
      const tab=document.querySelector('[data-page="'+page+'"]');
      if(tab && !tab.hidden) links.append(dashboardAction(label,page));
    }
    if(links.children.length){internal.append(links);grid.append(internal);}
  }

  if(internalView && approvalVisible) {
    const management=dashboardCard('Verwaltung'), links=node('div',null,'dashboard-shortcuts');
    for(const [code,page,label] of [
      ['ausbildungsanfragen-verwalten','requests','Anfragenübersicht'],
      ['buchungsplanung','planning','Planung erstellen'],
      ['pruefungen','exams','Prüfungsergebnisse'],
      ['ausbildungsabschluss','completion','Ausbildungsabschluss'],
      ['curriculum','curriculum','Module und Unterrichte'],
      ['feinplanung','fine','Feinplanung Ausbildung']
    ])if(trainingPermission(code))links.append(dashboardAction(label,page));
    if(links.children.length){management.append(links);grid.append(management);}

    const exams=dashboardCard('Offene Prüfungsergebnisse');
    const loaded=tables.Ausbildungen && tables.Unterricht && tables.Module && tables['2Kp Personal'];
    const openRuns=[];
    for(const run of loaded ? examRuns(examCatalog()) : []) {
      const pending=examRunRoster(run).filter(({entries})=>!examCertificate(run.lessons,entries).date).length;
      if(!pending) continue;
      openRuns.push({title:run.label,detail:pending===1 ? '1 Person mit offenem Ergebnis' : pending+' Personen mit offenen Ergebnissen',open:()=>{
        if(!internalView || !approvalVisible) return;
        get('exams-tab').click();
        examBooking.value=run.id;
        examSearch.value='';
        examOpenOnly.checked=true;
        renderExamResults();
      }});
      if(openRuns.length===5) break;
    }
    dashboardList(exams,openRuns,loaded ? 'Keine offenen Prüfungsergebnisse gefunden.' : examTables.some(name=>tableLoads.has(name))
      ? 'Prüfungsdaten werden im Hintergrund geladen …' : 'Prüfungsdaten sind noch nicht verfügbar.');
    if(trainingPermission('pruefungen'))grid.append(exams);
    const followups=dashboardCard('Nacharbeiten');
    const dataReady=tables.Feinplanung && tables.Ausbildungen;
    dashboardList(followups,dashboardFollowups(),dataReady ? 'Keine Nacharbeiten gefunden.' : 'Feinplanung und persönliche Termine werden geladen oder sind nicht verfügbar.');
    if(trainingPermission('feinplanung'))grid.append(followups);
  }
  container.replaceChildren(stats,grid);
}

get('dashboard-tab').addEventListener('click',renderDashboard);

const headerLogo=get('header-logo');
const logoDialog=get('logo-dialog');
function openLogoDialog() {
  const image=get('logo-dialog-image');
  if(!image.hasAttribute('src')) image.setAttribute('src',image.dataset.src);
  if(!logoDialog.open) logoDialog.showModal();
}
headerLogo.addEventListener('dblclick',openLogoDialog);
headerLogo.addEventListener('click',event=>{
  if(event.detail===0) openLogoDialog();
});
