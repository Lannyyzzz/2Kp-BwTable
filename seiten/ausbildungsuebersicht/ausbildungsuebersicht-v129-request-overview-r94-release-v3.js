'use strict';

Object.assign(schema[requestTable],{
  Einheit:['oca1',{}], 'E-Mail-Adresse für Bestätigung':['ydLa',{}]
});
schema.Abwesenheiten={
  Status:['89tR',{'160673':'Genehmigt','652323':'Übertragen'}],
  Abwesenheitsgrund:['Y1XN',{'576244':'Anw','409216':'PersAbw','595713':'DienstAbw','540872':'GeplAbw'}],
  Beginn:['e8AG',{}],Ende:['e77r',{}],'2Kp Personal_Mitarbeiter':['58oF',{}]
};

const requestPageTab=get('requests-tab');
const requestPageFilters=['requests-booking','requests-unit','requests-status'];
const selectedRequests=new Set();

function participantConflictText(personId,target,lesson) {
  const reference=lesson || target;
  const begin=dateKey(reference?.Beginn),end=dateKey(reference?.Ende || reference?.Ende_berechnet || reference?.Beginn);
  if(!validDate(begin) || !validDate(end)) return '';
  const overlaps=row=>{
    const start=dateKey(row.Beginn),finish=dateKey(row.Ende || row.Ende_berechnet || row.Beginn);
    if(!validDate(start) || !validDate(finish) || start>end || finish<begin) return false;
    const wantedTime=interval(reference), bookedTime=interval(row);
    return !wantedTime || !bookedTime || wantedTime[0]<bookedTime[1] && bookedTime[0]<wantedTime[1];
  };
  const bookings=internalView ? modules() : displayedBookings();
  const conflicts=bookings.filter(row=>row._id!==target?._id && !cancelled(row)
    && ids(row.Teilnehmer).includes(personId) && overlaps(row));
  if(!internalView) return conflicts.length ? 'Terminüberschneidung' : '';
  const detailsForTarget=new Set(target && !lesson ? detailsFor(target).map(row=>row._id) : []);
  const lessonsBooked=lessons().filter(row=>row._id!==lesson?._id && !cancelled(row)
    && !detailsForTarget.has(row._id) && ids(row.Teilnehmer).includes(personId) && overlaps(row));
  const absences=rows('Abwesenheiten').filter(row=>['Genehmigt','Übertragen'].includes(row.Status)
    && /^(PersAbw|DienstAbw|GeplAbw)$|Abwesenheit/i.test(row.Abwesenheitsgrund || '')
    && ids(row['2Kp Personal_Mitarbeiter']).includes(personId) && overlaps(row));
  return distinct([
    ...conflicts.map(row=>eventName(row,false)+' ('+period(row)+')'),
    ...lessonsBooked.map(row=>eventName(row,true)+' ('+period(row)+')'),
    ...absences.map(row=>'Abwesenheit ('+period(row)+')')
  ]).join(' · ');
}

const participantConflictTables=['Buchungen','Feinplanung','Abwesenheiten'];
async function checkParticipantSources(force=false){
  const errorMessage='Konfliktprüfung nicht möglich. Bitte Leserechte für Buchungen, Feinplanung und Abwesenheiten prüfen.';
  if(force){
    const generation=audienceGeneration;
    let loaded;
    try{loaded=await Promise.all(participantConflictTables.map(loadTable));}
    catch{throw new Error(errorMessage);}
    if(generation!==audienceGeneration)throw new Error('Die Ansicht wurde gewechselt.');
    for(const [index,table] of participantConflictTables.entries())tables[table]=loaded[index];
    return;
  }
  await ensureTrainingTables(participantConflictTables);
  if(participantConflictTables.some(table=>!tables[table] || tableErrors.has(table)))throw new Error(errorMessage);
}
function participantConflicts(personIds,booking){
  return personIds.map(id=>{
    const conflict=participantConflictText(id,booking);
    return conflict ? (byRow('2Kp Personal',id) ? personName(byRow('2Kp Personal',id)) : id)+': '+conflict : '';
  }).filter(Boolean);
}
function externalRequestNames(value) {
  return distinct(String(value ?? '').split(',').map(name=>name.trim()).filter(Boolean));
}

function normalizeExternalParticipants(value) {
  return externalRequestNames(value).join(', ');
}

function externalParticipantField(value) {
  const label=node('label','Nicht angelegte Teilnehmer (Max Mustermann 11545812, Sybille Musterfrau 10123453)','fine-text-field');
  const input=node('input');
  input.type='text';input.value=String(value ?? '');
  label.append(input);
  return {label,input};
}

function appendDirectExternalEnrollment(section,booking){
  if(!trainingPermission('buchung-teilnehmer-extern'))return;
  const details=node('details',null,'card');
  let original=String(booking['Teilnehmer extern'] ?? '');
  const {label,input}=externalParticipantField(original);
  const output=node('p');output.setAttribute('role','status');
  const save=fineButton('Nicht angelegte Teilnehmer speichern',async()=>{
    if(busy || !sdk || !internalView || !approvalVisible || !trainingPermission('buchung-teilnehmer-extern'))return;
    busy=true;save.disabled=true;
    try{
      const latest=await loadTable('Buchungen');
      const current=latest.get(booking._id);
      if(!trainingRowVisible('Buchungen',current) || cancelled(current) || finished(current) ||
        dateKey(current.Ende || current.Beginn)<today())throw Error('Der Termin ist nicht mehr bearbeitbar.');
      const planned=normalizeExternalParticipants(input.value);
      const existing=String(current['Teilnehmer extern'] ?? '');
      if(existing!==original && existing!==planned){
        original=existing;input.value=existing;
        throw Error('Die Liste wurde inzwischen geändert. Der aktuelle Stand wurde geladen.');
      }
      if(existing!==planned)await sdk.updateRow({tableName:'Buchungen',rowId:current._id,
        rowData:{'Teilnehmer extern':planned || null}});
      tables.Buchungen=await loadTable('Buchungen');
      const confirmed=tables.Buchungen.get(current._id);
      if(!confirmed || String(confirmed['Teilnehmer extern'] ?? '')!==planned)
        throw Error('Nicht angelegte Teilnehmer konnten beim Rücklesen nicht bestätigt werden.');
      original=planned;input.value=planned;output.textContent='Nicht angelegte Teilnehmer gespeichert.';
    }catch(error){output.textContent=error.message || 'Speichern fehlgeschlagen.';}
    finally{busy=false;save.disabled=false;}
  });
  details.append(node('summary','Nicht angelegte Teilnehmer'),label,save,output);
  section.append(details);
}

function appendDirectEnrollment(panel,booking){
  if((globalThis.bwAccess && !globalThis.bwAccess.has('buchungsplanung')) || !internalView || !approvalVisible || cancelled(booking) || finished(booking) || dateKey(booking.Ende || booking.Beginn)<today())return;
  const section=node('details',null,'card');
  section.append(node('summary','Teilnehmer direkt buchen'));
  const search=node('input');search.type='search';search.placeholder='Person suchen';search.setAttribute('aria-label','Teilnehmer suchen');
  const results=node('div',null,'planning-people'),selection=node('div',null,'planning-people');
  const output=node('p');output.setAttribute('role','status');
  const button=fineButton('Ausgewählte Personen direkt buchen',save);
  const chosen=new Set();
  const people=()=>rows('2Kp Personal').filter(person=>requestPersonAllowed(person,'sehen') && (person.Name || person.Vorname));
  const latest=()=>byRow('Buchungen',booking._id) || booking;
  let loaded=false;
  function draw(){
    const current=latest(),query=search.value.trim().toLocaleLowerCase('de');
    results.replaceChildren();selection.replaceChildren();
    for(const person of people()){
      if(ids(current.Teilnehmer).includes(person._id)){chosen.delete(person._id);continue;}
      const name=personName(person);
      if(!chosen.has(person._id) && (!query || !name.toLocaleLowerCase('de').includes(query)))continue;
      const conflict=canShowRequestConflicts() ? participantConflictText(person._id,current) : '';
      const canBook=requestPersonBookable(person);
      const selected=chosen.has(person._id);
      const control=fineButton(name+(selected?' ×':canBook?'':' · Nur sichtbar'),()=>{
        if(!canBook)return;
        if(selected)chosen.delete(person._id);else chosen.add(person._id);
        search.value='';draw();search.focus();
      });
      control.disabled=!canBook;
      const field=node('div');field.append(control);
      if(conflict)field.append(node('small','Überschneidung: '+conflict,'person-conflict'));
      (selected?selection:results).append(field);
    }
    button.disabled=busy || !loaded || !chosen.size;
  }
  search.addEventListener('input',draw);
  search.addEventListener('keydown',event=>{
    const first=results.querySelector('button:not(:disabled)');
    if(first && !event.shiftKey && ['Tab','Enter'].includes(event.key)){
      event.preventDefault();first.click();
    }
  });
  section.addEventListener('toggle',async()=>{
    if(!section.open || loaded)return;
    try{await Promise.all([ensureTrainingTables(['2Kp Personal']),...(canShowRequestConflicts()?[checkParticipantSources()]:[])]);loaded=true;}
    catch(error){output.textContent=error.message;}
    draw();
  });
  async function save(){
    if(!internalView || !approvalVisible || busy || !sdk || !chosen.size)return;
    busy=true;button.disabled=true;let written=0;
    try{
      await checkParticipantSources(true);
      tables['2Kp Personal']=await loadTable('2Kp Personal');
      if(!internalView || !approvalVisible)throw new Error('Die ARAA-Ansicht wurde geschlossen.');
      const current=byRow('Buchungen',booking._id);
      if(!current || cancelled(current) || finished(current) || dateKey(current.Ende || current.Beginn)<today())
        throw new Error('Die Ausbildung ist nicht mehr verfügbar.');
      const pending=[...chosen].filter(id=>!ids(current.Teilnehmer).includes(id));
      if(pending.some(id=>!requestPersonBookable(byRow('2Kp Personal',id))))
        throw Error('Mindestens eine Person liegt außerhalb des buchbaren Personenkreises.');
      const conflicts=participantConflicts(pending,current);
      if(conflicts.length)throw Error(canShowRequestConflicts()?conflicts.join(' · '):'Mindestens eine ausgewählte Person ist für diesen Termin nicht verfügbar.');
      const free=freeTrainingPlaces(current),max=seatNumber(current['Max Teilnehmer']);
      if((free!==null && pending.length>free) || (pending.length && max!==null && new Set(ids(current.Teilnehmer)).size+pending.length>max))throw new Error('Nicht genügend freie Plätze für die Auswahl.');
      if(typeof sdk.addLink!=='function')throw new Error('Teilnehmerverknüpfungen sind mit diesem SDK nicht verfügbar.');
      for(const otherRowId of pending){
        if(!internalView || !approvalVisible)throw new Error('Die ARAA-Ansicht wurde geschlossen.');
        await sdk.addLink({tableName:'Buchungen',rowId:current._id,linkColumnName:'Teilnehmer',otherRowId});
        written++;
      }
      tables.Buchungen=await loadTable('Buchungen');
      if(pending.some(id=>!ids(latest().Teilnehmer).includes(id)))throw new Error('Die Teilnehmer konnten beim Rücklesen nicht bestätigt werden.');
      chosen.clear();output.textContent=written+' Personen direkt gebucht.';
    }catch(error){
      if(written)try{tables.Buchungen=await loadTable('Buchungen');}catch{}
      output.textContent=(written?written+' Schreibvorgänge gemeldet. ':'')+(error.message || 'Buchung fehlgeschlagen.');
    }finally{busy=false;draw();}
  }
  section.append(search,results,selection,button,output);
  appendDirectExternalEnrollment(section,booking);panel.append(section);draw();
}

function requestParticipantUnit(person){
  const unit=String(person?.Einheit ?? '').trim();
  return /^(keine|[-—])$/i.test(unit) ? '' : unit;
}

function requestOverviewRows() {
  return rows(requestTable).filter(row=>!isExternalPlanningRequest(row)).map(row=>({
    row,bookings:ids(row.Buchungen).map(id=>byRow('Buchungen',id)).filter(Boolean),
    unit:requestParticipantUnit(byRow('2Kp Personal',requestPerson(row))) || row.Einheit || 'Ohne Einheit',status:row.Status || 'Offen'
  }));
}

function renderRequestsOverview() {
  if(!internalView || !approvalVisible) return;
  renderExternalPlanningApprovals();
  const records=requestOverviewRows();
  const bookingFilter=get('requests-booking'),previous=bookingFilter.value;
  const linkedBookings=new Map(records.flatMap(record=>record.bookings.map(booking=>[booking._id,booking])));
  bookingFilter.replaceChildren(new Option('Alle',''),...[...linkedBookings.values()]
    .sort((a,b)=>eventName(a,false).localeCompare(eventName(b,false),'de'))
    .map(booking=>new Option(eventName(booking,false)+' · '+period(booking),booking._id)));
  bookingFilter.value=linkedBookings.has(previous)?previous:'';
  options('requests-unit',records.map(record=>record.unit));
  options('requests-status',records.map(record=>record.status));
  const unit=get('requests-unit').value,status=get('requests-status').value;
  const from=get('requests-from').value,to=get('requests-to').value;
  const shown=records.filter(record=>{
    if((unit && record.unit!==unit) || (status && record.status!==status)) return false;
    if(!bookingFilter.value && !from && !to) return true;
    return record.bookings.some(booking=>{
      const deadline=dateKey(booking.Anmeldeschluss);
      return (!bookingFilter.value || booking._id===bookingFilter.value)
        && (!(from || to) || validDate(deadline) && (!from || deadline>=from) && (!to || deadline<=to));
    });
  });
  const eligible=new Set(shown.filter(record=>['Neu','Genehmigt'].includes(record.status)).map(record=>record.row._id));
  for(const id of selectedRequests) if(!eligible.has(id)) selectedRequests.delete(id);
  const target=get('requests-results');target.replaceChildren();
  if(!shown.length) {
    target.append(node('p',tables[requestTable]?'Keine passenden Anfragen.':'Anfragen konnten nicht geladen werden. Bitte Lesezugriff prüfen.'));
    return;
  }
  const table=node('table',null,'request-overview-table');
  const heading=table.createTHead().insertRow();
  for(const label of ['Auswahl','Ausbildung','Anmeldeschluss','Nicht angelegte Teilnehmer','Teilnehmer intern','Einheit','Status']) heading.append(node('th',label));
  const body=table.createTBody();
  for(const {row,bookings,unit,status} of shown) {
    const entry=body.insertRow(),select=node('td');
    const participant=byRow('2Kp Personal',requestPerson(row));
    const personName=participant ? [participant.Vorname,participant.Name].filter(Boolean).join(' ')
      : items(row['2Kp Personal_Teilnehmer']).map(link=>typeof link==='object'?display(link):'').filter(Boolean).join(', ');
    if(['Neu','Genehmigt'].includes(status)) {
      const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=selectedRequests.has(row._id);
      checkbox.setAttribute('aria-label','Anfrage für '+(row['Teilnehmer extern'] || personName || 'diese Person')+' auswählen');
      checkbox.addEventListener('change',()=>{if(checkbox.checked) selectedRequests.add(row._id);else selectedRequests.delete(row._id);});
      select.append(checkbox);
    }
    const lessons=ids(row.Feinplanung).map(id=>byRow('Feinplanung',id)).filter(Boolean);
    entry.append(select,node('td',(lessons.length?lessons:bookings).map(requestBookingLabel).join(' · ') || '—'),
      node('td',bookings.map(booking=>time(booking.Anmeldeschluss)).filter(Boolean).join(' · ') || '—'),
      node('td',row['Teilnehmer extern'] || '—'),node('td',personName || '—'),node('td',unit),node('td',status));
  }
  target.append(table);
}

async function processOverviewRequests(nextStatus) {
  if(!internalView || !approvalVisible || !trainingPermission('ausbildungsanfragen-verwalten') || busy || !sdk) return;
  const output=get('requests-output');
  if(!selectedRequests.size) {output.textContent='Bitte mindestens eine offene Anfrage auswählen.';return;}
  busy=true;
  let completed=0;
  const submitted=[];
  const selection=[...selectedRequests];
  const errors=[];
  try {
    const requests=await loadTable(requestTable);
    for(const id of selection) {
      try {
        const request=requests.get(id);
        if(!request || isExternalPlanningRequest(request) || !['Neu','Genehmigt'].includes(request.Status)) throw new Error('Anfrage ist nicht mehr offen.');
        if(nextStatus==='Genehmigt')await approveTrainingRequest(request);
        else await sdk.updateRow({tableName:requestTable,rowId:id,rowData:{Status:nextStatus}});
        submitted.push(id);
      } catch(error) {errors.push(error.message || 'Anfrage konnte nicht gespeichert werden.');}
    }
    if(submitted.length) {
      const saved=await loadTable(requestTable);
      completed=submitted.filter(id=>saved.get(id)?.Status===(nextStatus==='Genehmigt'?'Übernommen':nextStatus)).length;
      if(completed<submitted.length) errors.push('Mindestens eine Statusänderung konnte nicht bestätigt werden.');
    }
  } catch(error) {errors.push(error.message || 'Anfragen konnten nicht geladen werden.');}
  finally {
    selectedRequests.clear();
    busy=false;
    await refresh();
    renderRequestsOverview();
    output.textContent=completed+' Anfrage(n) bearbeitet.'+(errors.length?' '+errors.join(' · '):'');
  }
}

requestPageTab.addEventListener('click',renderRequestsOverview);
for(const id of [...requestPageFilters,'requests-from','requests-to']) get(id).addEventListener('change',renderRequestsOverview);
get('requests-approve').addEventListener('click',()=>processOverviewRequests('Genehmigt'));
get('requests-reject').addEventListener('click',()=>processOverviewRequests('Abgelehnt'));

function canApproveExternalPlanning(){
  return internalView && approvalVisible && trainingPermission('ausbildungsanfragen-verwalten')
    && trainingPermission('externe-planung-genehmigen');
}

function pendingExternalPlannings(bookings,requests){
  const tracked=new Set(requests.filter(row=>isExternalPlanningRequest(row) && ['Neu','Genehmigt'].includes(row.Status))
    .flatMap(row=>ids(row.Buchungen)));
  return bookings.filter(row=>row.Status==='Extern' || row.Status==='in Planung' && tracked.has(row._id));
}

function renderExternalPlanningApprovals(){
  const allowed=canApproveExternalPlanning();
  get('external-planning-approvals').hidden=!allowed;
  if(!allowed)return;
  const target=get('external-planning-results');
  target.replaceChildren();
  const candidates=pendingExternalPlannings([...(tables.Buchungen?.values() || [])],rows(requestTable));
  if(!candidates.length){target.append(node('p','Keine offenen externen Planungsanfragen.'));return;}
  const table=node('table',null,'request-overview-table');
  const head=table.createTHead().insertRow();
  for(const name of ['Ausbildung','Zeitraum','Status','Aktion'])head.append(node('th',name));
  const body=table.createTBody();
  for(const booking of sorted(candidates)){
    const row=body.insertRow(),action=node('td');
    const approve=node('button',booking.Status==='Extern'?'Annehmen':'Übernahme bestätigen');
    approve.type='button';
    approve.setAttribute('aria-label',eventName(booking,false)+' · '+approve.textContent);
    approve.addEventListener('click',()=>approveExternalPlanning(booking._id,approve));
    action.append(approve);
    const info=node('td',requestBookingLabel(booking));
    const extra=booking['Ergänzende Angaben'];
    const notes=String(extra?.text ?? extra?.preview ?? extra ?? '').trim();
    if(notes){
      const section=node('details');
      const body=node('p',notes);
      body.style.whiteSpace='pre-wrap';
      section.append(node('summary','Ergänzende Angaben'),body);
      info.append(section);
    }
    row.append(info,node('td',period(booking)),node('td',booking.Status),action);
  }
  target.append(table);
}

async function approveExternalPlanning(bookingId,button){
  if(busy || !sdk || !canApproveExternalPlanning())return;
  busy=button.disabled=true;
  const output=get('external-planning-status');
  output.textContent='Planungsanfrage wird geprüft …';
  try{
    const booking=(await loadTable('Buchungen')).get(bookingId);
    if(!['Extern','in Planung'].includes(booking?.Status))throw Error('Die Planung ist nicht mehr offen.');
    if(booking.Status==='Extern')await ensureExternalPlanningRequest(bookingId,originOrExternal(booking.Buchungseingang));
    const requests=[...(await loadTable(requestTable)).values()].filter(row=>isExternalPlanningRequest(row)
      && ids(row.Buchungen).length===1 && ids(row.Buchungen).includes(bookingId));
    if(requests.length!==1 || !['Neu','Genehmigt'].includes(requests[0].Status))
      throw Error('Die Planung hat keine eindeutige offene Anfrage.');
    const requestId=requests[0]._id;
    const fresh=(await loadTable('Buchungen')).get(bookingId);
    if(fresh?.Status==='Extern'){
      await sdk.updateRow({tableName:requestTable,rowId:requestId,rowData:{Status:'Genehmigt'}});
      if((await loadTable(requestTable)).get(requestId)?.Status!=='Genehmigt')
        throw Error('Die Annahme der Anfrage wurde nicht bestätigt.');
      await sdk.updateRow({tableName:'Buchungen',rowId:bookingId,rowData:{Status:'in Planung'}});
    }else if(fresh?.Status!=='in Planung')throw Error('Die Buchung wurde zwischenzeitlich geändert.');
    if((await loadTable('Buchungen')).get(bookingId)?.Status!=='in Planung')
      throw Error('Die Anfrage ist genehmigt. Der Wechsel zu „in Planung“ konnte noch nicht bestätigt werden.');
    await sdk.updateRow({tableName:requestTable,rowId:requestId,rowData:{Status:'Übernommen'}});
    if((await loadTable(requestTable)).get(requestId)?.Status!=='Übernommen')
      throw Error('Die Buchung ist in Planung. Bitte die Übernahme der Anfrage erneut bestätigen.');
    output.textContent='Planungsanfrage angenommen · Buchung ist in Planung.';
  }catch(error){output.textContent=error.message||'Die Planungsanfrage konnte nicht angenommen werden.';}
  finally{
    busy=button.disabled=false;
    await refresh();
    renderRequestsOverview();
  }
}
