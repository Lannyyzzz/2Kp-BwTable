'use strict';

const requestTable = 'Anfragen_Ausbildungen';
const waitTable = 'Warteliste_Ausbildungen';
const waitSetting = get('show-waitlist');
const waitSettingKey = 'training-show-waitlist';
try { waitSetting.checked = localStorage.getItem(waitSettingKey) === 'true'; } catch {}
const waitlistEnabled = () => waitSetting.checked === true;
waitSetting.addEventListener('change',()=>{
  try { localStorage.setItem(waitSettingKey,String(waitlistEnabled())); } catch {}
  if (waitlistEnabled()) void ensureTrainingTables([waitTable]);
});
const approvalVisible=globalThis.bwAccess?.has('araa') ?? false;
const approvedRequest = status => status === 'Genehmigt' || status === 'Übernommen';
schema[requestTable] = {
  Status:['out0',{'194085':'Neu','188337':'Übernommen','989752':'Genehmigt','179361':'Abgelehnt'}],
  Name:['IOT2',{}], Vorname:['C826',{}], '2Kp Personal_Teilnehmer':['7a86',{}], Buchungen:['nj3R',{}], Feinplanung:['Feinplanung',{}], Einheit:['oca1',{}], 'Teilnehmer extern':['Teilnehmer extern',{}]
};
schema[waitTable] = {Eingang:['Eingang',{}], Name:['Name',{}], Vorname:['Vorname',{}], '2Kp Personal_Teilnehmer':['2Kp Personal_Teilnehmer',{}], Buchungen:['Buchungen',{}]};

function linkedRequests(booking, table = requestTable, records = rows(table)) {
  return records.filter(row=>!isExternalPlanningRequest(row) && ids(row.Buchungen).includes(booking._id));
}

function waitingOrder(a,b) {
  return String(a.Eingang || a._ctime || '').localeCompare(String(b.Eingang || b._ctime || '')) || a._id.localeCompare(b._id);
}

function requestPerson(row) {
  return ids(row['2Kp Personal_Teilnehmer'])[0];
}

async function approveTrainingRequest(request) {
  const personal=await loadTable('2Kp Personal');
  const personIds=ids(request['2Kp Personal_Teilnehmer']);
  const external=normalizeExternalParticipants(request['Teilnehmer extern']);
  if((!personIds.length && !external) || personIds.some(id=>!personal.has(id))){
    const warning='Die angefragte Person ist nicht mit 2Kp Personal verknüpft. Bitte die Person anlegen und zuordnen oder die Zubuchung manuell durchführen.';
    window.alert(warning);throw new Error(warning);
  }
  const fineIds=ids(request.Feinplanung);
  const bookingIds=ids(request.Buchungen);
  let tableName=fineIds.length?'Feinplanung':'Buchungen',targets=fineIds.length?fineIds:bookingIds;
  if(!fineIds.length && bookingIds.length===1){
    const parent=(await loadTable('Buchungen')).get(bookingIds[0]);
    if(parent?.Buchungsart==='Unterrichtsbuchung'){
      const lessonIds=ids(parent.Unterrichte);
      const fineRows=[...(await loadTable('Feinplanung')).values()].filter(row=>!cancelled(row) &&
        ids(row.Buchungen).includes(parent._id) && ids(row.Unterrichte).some(id=>lessonIds.includes(id)));
      if(fineRows.length===1){tableName='Feinplanung';targets=[fineRows[0]._id];}
    }
  }
  if(targets.length!==1)throw new Error('Die Anfrage braucht genau eine verknüpfte Ausbildung.');
  const rowId=targets[0], booking=(await loadTable(tableName)).get(rowId);
  if(!booking || cancelled(booking))throw new Error('Die verknüpfte Ausbildung fehlt oder wurde storniert.');
  if(personIds.length && typeof sdk.addLink!=='function')throw new Error('addLink ist auf dieser Seite nicht verfügbar.');
  if(request.Status==='Neu')await sdk.updateRow({tableName:requestTable,rowId:request._id,rowData:{Status:'Genehmigt'}});
  const current=(await loadTable(tableName)).get(rowId);
  if(!current || cancelled(current))throw new Error('Die verknüpfte Ausbildung wurde inzwischen geändert.');
  for(const otherRowId of new Set(personIds)){
    if(ids(current.Teilnehmer).includes(otherRowId))continue;
    try{await sdk.addLink({tableName,rowId,linkColumnName:'Teilnehmer',otherRowId});}
    catch(error){
      const reread=(await loadTable(tableName)).get(rowId);
      if(!ids(reread?.Teilnehmer).includes(otherRowId))throw error;
    }
  }
  if(external){
    if(!trainingColumns.get(tableName)?.has('Teilnehmer extern'))
      throw Error('Bitte die Textspalte „Teilnehmer extern“ in '+tableName+' für diese HTML-Seite freigeben.');
    const current=(await loadTable(tableName)).get(rowId);
    if(!current||cancelled(current))throw Error('Die verknüpfte Ausbildung wurde inzwischen geändert.');
    const names=normalizeExternalParticipants([current['Teilnehmer extern'],external].filter(Boolean).join(', '));
    await sdk.updateRow({tableName,rowId,rowData:{'Teilnehmer extern':names}});
  }
  const stored=(await loadTable(tableName)).get(rowId);
  if(external && !external.split(', ').every(name=>normalizeExternalParticipants(stored?.['Teilnehmer extern']).split(', ').includes(name)))
    throw Error('Teilnehmer ohne Account unbestätigt. Anfrage bleibt auf Genehmigt.');
  if(personIds.some(id=>!ids(stored?.Teilnehmer).includes(id)))throw new Error('Teilnehmerverknüpfung unbestätigt. Anfrage bleibt auf Genehmigt und kann erneut übernommen werden.');
  await sdk.updateRow({tableName:requestTable,rowId:request._id,rowData:{Status:'Übernommen'}});
}

function requestLessonSupported(booking,lesson){
  if(trainingColumns.get(requestTable)?.has('Feinplanung'))return true;
  const planned=detailsFor(booking).filter(row=>ids(row.Unterrichte).length);
  return booking.Buchungsart==='Unterrichtsbuchung' && planned.length===1 && planned[0]._id===lesson._id;
}

function requestBookingLabel(booking){
  return [eventName(booking,!!ids(booking.Buchungen).length),period(booking)].filter(Boolean).join(' · ');
}

function writablePlaces(booking, records) {
  const capacity = seatNumber(booking['Max Teilnehmer']);
  if (capacity === null || !Array.isArray(booking.Teilnehmer)) return null;
  const participants = new Set(ids(booking.Teilnehmer));
  const external=new Set(normalizeExternalParticipants(booking['Teilnehmer extern']).split(', ').filter(Boolean));
  const loaded = new Set(records.map(row=>row._id));
  if (ids(booking.Anfragen_Ausbildungen).some(id=>!loaded.has(id))) return null;
  const reserved = linkedRequests(booking,requestTable,records).filter(row=>{
    const id = requestPerson(row);
    return (row.Status === 'Neu' || !row.Status || approvedRequest(row.Status))
      && !participants.has(id) && !external.has(row['Teilnehmer extern']);
  }).length;
  return Math.max(0,capacity-participants.size-external.size-reserved);
}

function requestName(row,waiting=false) {
  const person = byRow('2Kp Personal',requestPerson(row));
  const linkedName=items(row['2Kp Personal_Teilnehmer']).map(item=>typeof item==='object'?display(item):'').filter(Boolean).join(', ');
  return row['Teilnehmer extern'] || [person?.Vorname,person?.Name].filter(Boolean).join(' ') || linkedName
    || (waiting && [row.Vorname,row.Name].filter(Boolean).join(' ')) || 'Person ohne Namen';
}

function appendRequestManagement(panel,booking) {
  if (!approvalVisible || !trainingPermission('ausbildungsanfragen-verwalten')) return;
  const section = node('details',null,'request-management');
  section.append(node('summary',waitlistEnabled()?'Anfragen und Warteliste':'Anfragen'));
  panel.append(section);
  const content = node('div');
  section.append(content);
  function draw() {
    content.replaceChildren();
    const list = linkedRequests(booking);
    if (!tables[requestTable]) content.append(node('p','Anfragen konnten nicht geladen werden. Bitte Lesezugriff prüfen.'));
    const selectable = [];
    for (const status of ['Neu','Genehmigt','Übernommen','Abgelehnt','Status offen']) {
      const matches = list.filter(row=>(row.Status || 'Status offen')===status);
      content.append(node('h4',status+' · '+matches.length));
      for (const row of matches) {
        const label = node('label',null,'request-row');
        if (['Neu','Genehmigt'].includes(status) && approvalVisible) {
          const input = node('input'); input.type='checkbox';input.value=row._id;
          label.append(input);selectable.push(input);
        }
        label.append(node('span',requestName(row)));
        content.append(label);
      }
    }
    const output = node('p'); output.setAttribute('role','status');
    const actions = node('div',null,'toolbar');
    const setStatus = (label,status) => {
      const button = node('button',label);
      button.disabled = !selectable.length;
      button.addEventListener('click',()=>act(status,selectable.filter(input=>input.checked).map(input=>input.value)));
      return button;
    };
    if (approvalVisible) {
      actions.append(setStatus('Auswahl zusagen','Genehmigt'),setStatus('Auswahl ablehnen','Abgelehnt'));
      content.append(actions);
    }
    if (waitlistEnabled()) {
      const waiting = linkedRequests(booking,waitTable).sort(waitingOrder);
      content.append(node('h4','Warteliste · '+waiting.length));
      if (!tables[waitTable]) content.append(node('p','Warteliste ist noch nicht eingerichtet oder nicht lesbar.'));
      waiting.forEach((row,index)=>content.append(node('p',(index+1)+'. '+requestName(row,true)+' · '+time(row.Eingang || row._ctime))));
      const first = waiting[0];
      if (first) {
        const promote = node('button','Erste Person nachrücken lassen');
        const current = byRow('Buchungen',booking._id) || booking;
        const alreadyMoved = list.some(row=>requestPerson(row)===requestPerson(first) && (row.Status==='Neu' || approvedRequest(row.Status)))
          || ids(current.Teilnehmer).includes(requestPerson(first));
        promote.disabled = !tables[requestTable] || (!alreadyMoved && !(freeTrainingPlaces(current)>0));
        promote.addEventListener('click',()=>act('Nachrücken',[first._id]));
        content.append(promote);
      }
    }
    content.append(output);
    async function act(status,idsToProcess) {
      if (busy || !sdk || (status==='Nachrücken' ? !waitlistEnabled() : !approvalVisible)) return;
      if (!idsToProcess.length) {output.textContent='Bitte mindestens eine Anfrage auswählen.';return;}
      busy=true;
      let completed=0;
      try {
        for (const id of idsToProcess) {
          const current = (await loadTable('Buchungen')).get(booking._id);
          if (!current) throw new Error('Buchung nicht gefunden.');
          const requests = await loadTable(requestTable);
          if (status==='Nachrücken') {
            const queue = linkedRequests(current,waitTable,[...(await loadTable(waitTable)).values()])
              .sort(waitingOrder);
            const next = queue[0];
            if (next?._id!==id) throw new Error('Warteliste wurde geändert. Bitte erneut prüfen.');
            const personId = requestPerson(next);
            if (!personId) throw new Error('Die Personenverknüpfung fehlt.');
            const existing = linkedRequests(current,requestTable,[...requests.values()])
              .some(row=>requestPerson(row)===personId && (row.Status==='Neu' || approvedRequest(row.Status)));
            if (!existing && !ids(current.Teilnehmer).includes(personId)) {
              if (current.buchbar!=='Buchbar' || cancelled(current) || dateKey(current.Ende || current.Beginn)<today()
                || !(freeTrainingPlaces(current,[...requests.values()])>0)) throw new Error('Kein buchbarer Platz verfügbar.');
              const {data} = await sdk.addRow({tableName:requestTable,rowData:{Status:'Neu',Buchungen:[current._id],
                '2Kp Personal_Teilnehmer':[personId],Name:next.Name || '',Vorname:next.Vorname || ''}});
              const saved = (await loadTable(requestTable)).get(data?.row?._id);
              if (requestPerson(saved || {})!==personId || !ids(saved?.Buchungen).includes(current._id)) {
                throw new Error('Anfrage konnte nicht bestätigt werden. Bitte Tabellen prüfen.');
              }
            }
            await sdk.deleteRow({tableName:waitTable,rowId:id});
            if ((await loadTable(waitTable)).has(id)) throw new Error('Wartelisteneintrag konnte nicht entfernt werden.');
          } else {
            const row = requests.get(id);
            if (!row || !['Neu','Genehmigt'].includes(row.Status) || !ids(row.Buchungen).includes(booking._id)) throw new Error('Anfrage wurde bereits geändert.');
            if (status==='Genehmigt' && cancelled(current)) throw new Error('Die Ausbildung wurde storniert.');
            if(status==='Genehmigt')await approveTrainingRequest(row);
            else await sdk.updateRow({tableName:requestTable,rowId:id,rowData:{Status:status}});
            if ((await loadTable(requestTable)).get(id)?.Status!==(status==='Genehmigt'?'Übernommen':status)) throw new Error('Statusänderung wurde nicht bestätigt.');

          }
          completed++;
        }
        output.textContent=completed+' Einträge verarbeitet.';
      } catch(error) {output.textContent=completed+' Einträge verarbeitet. '+error.message;}
      finally {
        const feedback=output.textContent;
        busy=false;
        await refresh();
        draw();
        content.append(node('p',feedback));
      }
    }
  }
  section.addEventListener('toggle',()=>{if(section.open) draw();});
  panel.addEventListener('training-requests-updated',()=>{if(section.open) draw();});
}

const bookingChanges = new Map();
const snapshotKey = 'training-booking-snapshot-v1';
let previousVisit = null;
try { previousVisit = JSON.parse(localStorage.getItem(snapshotKey)); } catch {}

function trackBookingChanges() {
  if (!tables.Buchungen) return;
  const snapshot = Object.create(null);
  bookingChanges.clear();
  for (const row of rows('Buchungen')) {
    if (!row._id || !validDate(dateKey(row.Beginn))) continue;
    const fields = [String(row.Beginn || ''),String(row.Ende || ''),String(row.Anmeldeschluss || '')];
    snapshot[row._id] = fields;
    if (!previousVisit) continue;
    const old = previousVisit[row._id];
    if (!Array.isArray(old)) bookingChanges.set(row._id,'Neu seit dem letzten Besuch');
    else {
      const changes = [];
      if (old[0]!==fields[0] || old[1]!==fields[1]) changes.push('Termin geändert');
      if (old[2]!==fields[2]) changes.push('Anmeldeschluss geändert');
      if (changes.length) bookingChanges.set(row._id,changes.join(' · '));
    }
  }
  try { localStorage.setItem(snapshotKey,JSON.stringify(snapshot)); } catch {}
}

function appendParticipantPrint(panel,row,lesson) {
  if (!approvalVisible) return;
  const button=node('button','Teilnehmerliste als PDF','bw-participant-pdf');
  button.type='button';
  button.addEventListener('click',()=>{
    if (!approvalVisible) return;
    const sheet=get('training-print');
    const children=lesson?[]:detailsFor(row).filter(item=>!cancelled(item));
    const names=new Map();
    for(const entry of [row,...children]) for(const item of items(entry.Teilnehmer)) {
      const id=idOf(item);
      const person=byRow('2Kp Personal',id);
      if(scopedTrainingPeople && !person)continue;
      const name=person?[person.Vorname,person.Name].filter(Boolean).join(' '):display(item) || 'Name nicht verfügbar';
      if(name) names.set(id || name,name);
    }
    const rooms=distinct([row,...children].flatMap(entry=>labels(entry.Raum,'Räume','Eindeutiger Name der Ressource')));
    sheet.replaceChildren(node('h1','Teilnehmerliste'),node('h2',eventName(row,lesson)),
      node('p','Termin · '+period({...row,Ende:row.Ende || row.Ende_berechnet})),
      node('p','Raum · '+(rooms.join(', ') || 'Nicht hinterlegt')));
    const table=node('table');
    const heading=table.createTHead().insertRow();
    for(const label of ['Nr.','Name','Unterschrift']) heading.append(node('th',label));
    const body=table.createTBody();
    [...names.values()].sort((a,b)=>a.localeCompare(b,'de')).forEach((name,index)=>{
      body.insertRow().append(node('td',index+1),node('td',name),node('td',''));
    });
    if(names.size) sheet.append(table);
    else sheet.append(node('p','Keine Teilnehmer eingetragen.'));
    printExamDocument(...[...sheet.children]);
    sheet.replaceChildren();
  });
  panel.append(button);
}
