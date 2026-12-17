'use strict';

schema.Ausbildungen.Planen=['brQT',{}];
const notAttendedStatus='Nicht Teilgenommen';
schema.Ausbildungen.Status[1]['432327']=notAttendedStatus;
const completionSelected=new Set();
const completionFilter=get('completion-booking');
let completionFineBookingId='';

const completionStatusAllowed = booking => !cancelled(booking) && !finished(booking);
const completionDetails = booking => detailsFor(booking).filter(detail=>detail.Buchungsart!=='Raumbuchung' && ids(detail.Unterrichte).length);

function completionReports() {
  if(!examTables.every(name=>tables[name]) || !tables.Buchungen || !tables.Module) return [];
  const examByBooking=new Map();
  for(const run of examRuns(examCatalog(),true).filter(item=>item.bookingId)) {
    if(!examByBooking.has(run.bookingId)) examByBooking.set(run.bookingId,[]);
    examByBooking.get(run.bookingId).push(run);
  }
  const recordsByLink=new Map();
  const recordsById=new Map();
  for(const record of rows('Ausbildungen').filter(row=>!cancelled(row))) {
    recordsById.set(record._id,record);
    for(const key of [...ids(record.Feinplanung),...ids(record.Planen)]) {
      if(!recordsByLink.has(key)) recordsByLink.set(key,[]);
      recordsByLink.get(key).push(record);
    }
  }
  return sorted(modules().filter(booking=>{
    const end=booking.Ende || booking.Beginn;
    return booking.Buchungsart!=='Raumbuchung' && (finished(booking) || completionStatusAllowed(booking)) && validDate(dateKey(end));
  })).reverse().map(booking=>{
    const details=completionDetails(booking);
    const participants=distinct([...ids(booking.Teilnehmer),...details.flatMap(detail=>[...ids(detail.Teilnehmer),...conductRecords(detail).flatMap(r=>ids(r['2Kp Personal_Teilnehmer']))])]);
    const profiles=new Map(participants.map(id=>[id,{id,person:byRow('2Kp Personal',id),expected:0,attendance:[],exams:[],certificates:[]}]));
    for(const detail of details) {
      const records=distinct([...(recordsByLink.get(detail._id) || []),...ids(detail.Ausbildungen).map(id=>recordsById.get(id))]);
      const expected=distinct([...ids(detail.Teilnehmer),...records.flatMap(r=>ids(r['2Kp Personal_Teilnehmer']))]);
      for(const id of expected) {
        const profile=profiles.get(id);
        if(!profile) continue;
        profile.expected++;
        const confirmed=ids(detail.Unterrichte).every(topic=>records.some(row=>(finished(row)||row.Status===notAttendedStatus)
          && ids(row['2Kp Personal_Teilnehmer']).includes(id) && ids(row.Unterricht).includes(topic)));
        if(!confirmed) profile.attendance.push(detail);
      }
    }
    for(const run of booking.Buchungsart==='Unterrichtsbuchung' ? [] : examByBooking.get(booking._id) || []) {
      const entriesByPerson=new Map(examRunRoster(run).map(section=>[section.person._id,section.entries]));
      for(const profile of profiles.values()) {
        const entries=entriesByPerson.get(profile.id) || [];
        const certificate=examCertificate(run.lessons,entries,{allowFuture:true});
        const name=qualificationLabel(run.module);
        const points=[];
        for(const lesson of run.lessons.values()) {
          const attempts=entries.filter(entry=>examKey(entry.lesson)===examKey(lesson) && finished(entry.row))
            .sort((a,b)=>examDate(b.row).localeCompare(examDate(a.row)));
          if(!attempts.length || examScore(attempts[0].row)===null || !(examMax(attempts[0].row,lesson)>0)) {
            points.push(examType(lesson)+' · Punkte oder Maximalpunkte fehlen');
          }
        }
        profile.exams.push(...distinct([...points,...certificate.issues]).map(issue=>({run,issue:name+' · '+issue})));
        if(certificate.date && !points.length) profile.certificates.push({module:run.module,date:certificate.date,entries});
      }
    }
    const people=[...profiles.values()].sort((a,b)=>qualificationSort(a.person?.Name,b.person?.Name));
    return {booking,people,hasDetails:!!details.length,ready:!!details.length && !!people.length && people.every(person=>person.person && person.expected && !person.attendance.length && !person.exams.length)};
  });
}

function renderTrainingCompletion() {
  if(!examAccess()) return;
  const output=get('completion-results');
  output.replaceChildren();
  get('completion-save').disabled=true;
  if(!examTables.every(name=>tables[name]) || !tables.Buchungen || !tables.Module) {
    output.append(node('p','Die Abschlussprüfung braucht Zugriff auf Buchungen, Feinplanung, Ausbildungen, Module, Unterricht und Personal.'));
    return;
  }
  renderConduct();
  updateCompletionBack();
  const reports=completionReports();
  const openReports=reports.filter(({booking})=>completionStatusAllowed(booking));
  const chosen=completionFilter.value;
  completionFilter.replaceChildren(new Option('Alle Durchführungen',''),...openReports.map(({booking})=>
    new Option(eventName(booking,false)+' · '+period(booking),booking._id)));
  completionFilter.value=openReports.some(({booking})=>booking._id===chosen) ? chosen : '';
  updateCompletionBack();
  const filtered=reports.filter(report=>(!completionFilter.value || report.booking._id===completionFilter.value)
    && (!get('completion-open').checked || !finished(report.booking)));
  const eligible=new Set(filtered.filter(report=>report.ready && !finished(report.booking)).map(report=>report.booking._id));
  for(const id of completionSelected) if(!eligible.has(id)) completionSelected.delete(id);
  const update=()=>{get('completion-save').disabled=!completionSelected.size || busy;};
  for(const {booking,people,hasDetails,ready} of filtered) {
    const section=node('details',null,'card completion-card');
    section.open=Boolean(completionFilter.value);
    section.append(node('summary',eventName(booking,false)+' · '+period(booking)+' · '
      +(finished(booking) ? 'Durchgeführt' : ready ? 'Abschluss möglich' : 'Angaben offen')));
    if(eligible.has(booking._id)) {
      const label=node('label');
      const check=node('input');
      check.type='checkbox';check.checked=completionSelected.has(booking._id);
      check.addEventListener('change',()=>{
        if(check.checked) completionSelected.add(booking._id);
        else completionSelected.delete(booking._id);
        update();
      });
      label.append(check,' Für den Sammelabschluss auswählen');
      section.append(label);
    }
    const details=fineButton('Buchung öffnen',()=>openEvent(booking,false));
    section.append(details);
    if(!people.length || !hasDetails) {
      section.append(node('p','Teilnehmer oder zugeordnete Feinplanung fehlen. Ein Sammelabschluss ist nicht möglich.'));
    }
    const grid=node('div',null,'grid');
    const showDetails=get('completion-details').checked;
    for(const profile of people.filter(p=>showDetails || !p.person || !p.expected || p.attendance.length || p.exams.length)) {
      const card=node('div',null,'card completion-person');
      card.append(node('strong',profile.person ? personName(profile.person) : 'Teilnehmer nicht verfügbar'));
      if(!showDetails) {card.append(node('span',(!profile.expected?'Keine Zuordnung · ':'')+profile.attendance.length+' offene Teilnahmen · '+profile.exams.length+' Prüfungspunkte offen','meta'));grid.append(card);continue;}
      if(!profile.expected) card.append(node('p','Kein Unterricht für diese Person in der Feinplanung zugeordnet.'));
      if(profile.attendance.length) {
        card.append(node('p','Teilnahme offen'));
        for(const detail of profile.attendance) {
          card.append(fineButton(eventName(detail,true)+' · '+period(detail),()=>openEvent(detail,true)));
        }
      }
      for(const {run,issue} of profile.exams) {
        card.append(node('p',issue),fineButton('Prüfung öffnen',()=>{
          completionExamRun=run.id;
          examSearch.value=profile.person ? personName(profile.person) : '';
          get('exams-tab').click();
        }));
      }
      for(const {module,date,entries} of profile.certificates) {
        card.append(fineButton('Zertifikat · '+qualificationLabel(module),()=>{
          if(!examAccess() || busy) return;
          if(entries.some(({row})=>examDrafts.has(row._id))) {
            get('completion-output').textContent='Speichere zuerst die geänderten Prüfungsergebnisse.';
            return;
          }
          downloadExamCertificate(profile.person,module,date);
        }));
      }
      if(profile.expected && !profile.attendance.length && !profile.exams.length && !profile.certificates.length) card.append(node('span','Teilnahme bestätigt','meta'));
      grid.append(card);
    }
    section.append(grid);
    if(!grid.children.length) section.append(node('p','Keine offenen Aufgaben.','meta'));
    output.append(section);
  }
  if(!filtered.length) output.append(node('p','Keine Durchführungen für diese Auswahl.'));
  update();
}

async function closeTrainingBookings() {
  if(!examAccess() || busy || !sdk || !completionSelected.size) return;
  const idsToClose=[...completionSelected];
  const output=get('completion-output');
  busy=true;
  get('completion-save').disabled=true;
  output.textContent='Durchführungen werden geprüft …';
  let written=0;
  try {
    const required=distinct(['Buchungen','Module',...examTables]);
    const loaded=await Promise.all(required.map(async name=>[name,await loadTable(name)]));
    Object.assign(tables,Object.fromEntries(loaded));
    const reports=new Map(completionReports().map(report=>[report.booking._id,report]));
    if(idsToClose.some(id=>!reports.get(id)?.ready || !completionStatusAllowed(reports.get(id).booking))) {
      throw new Error('Mindestens eine Durchführung ist nicht mehr bereit. Bitte die Auswahl erneut prüfen.');
    }
    const details=new Map(idsToClose.flatMap(id=>completionDetails(reports.get(id).booking)).map(detail=>[detail._id,detail]));
    if(!confirmFutureTraining([...idsToClose.map(id=>reports.get(id).booking),...details.values()],'Ausbildung trotzdem abschließen?')){
      output.textContent='Abschluss abgebrochen.';
      return;
    }
    for(const [id,detail] of details) {
      if(finished(detail)) continue;
      await sdk.updateRow({tableName:'Feinplanung',rowId:id,rowData:{Status:'Durchgeführt'}});
      written++;
    }
    tables.Feinplanung=await loadTable('Feinplanung');
    if([...details.keys()].some(id=>!finished(tables.Feinplanung.get(id) || {}))) throw Error('Der Status der Feinplanung konnte nicht bestätigt werden.');
    for(const id of idsToClose) {
      await sdk.updateRow({tableName:'Buchungen',rowId:id,rowData:{Status:'Durchgeführt'}});
      written++;
    }
    tables.Buchungen=await loadTable('Buchungen');
    if(idsToClose.some(id=>tables.Buchungen.get(id)?.Status!=='Durchgeführt')) throw new Error('Der neue Status konnte nicht für alle Buchungen bestätigt werden.');
    completionSelected.clear();
    output.textContent='Durchgeführt bestätigt · '+written+' Buchung(en).';
    renderDashboard();
  } catch(error) {
    if(written) {
      try {tables.Buchungen=await loadTable('Buchungen');} catch {}
    }
    output.textContent=error.message || 'Der Abschluss konnte nicht bestätigt werden.';
  } finally {
    busy=false;
    renderTrainingCompletion();
  }
}
completionFilter.addEventListener('change',renderTrainingCompletion);
get('completion-open').addEventListener('change',renderTrainingCompletion);
get('completion-save').addEventListener('click',closeTrainingBookings);

get('completion-details').addEventListener('change',renderTrainingCompletion);

// Sammelbestätigung: ausschließlich bereits übertragene persönliche Termine.
const conductAllowed=()=>examAccess() && !!globalThis.bwAccess?.has('ausbildungsabschluss') && !!globalThis.bwAccess?.has('durchfuehrung-bestaetigen');
const conductBooking=get('conduct-booking'), conductMode=get('conduct-mode');
let conductSelected=new Set(), conductExcluded=new Set();
function conductEnded(end) {
  return validDate(dateKey(end)) && fineStamp(end)<=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
}
function confirmFutureTraining(records,action){
  const future=records.some(record=>{
    const date=record.Ende || record.Beginn;
    return validDate(dateKey(date)) && !conductEnded(date);
  });
  return !future || confirm('Mindestens ein Termin liegt in der Zukunft oder endet erst später. '+action);
}
function conductBlocks(booking) {
  return booking && completionStatusAllowed(booking)
    ? completionDetails(booking).filter(d=>validDate(dateKey(d.Ende || d.Beginn)))
    : [];
}
function conductRecords(detail) {
  return rows('Ausbildungen').filter(r=>!cancelled(r) && (ids(r.Feinplanung).includes(detail._id) || ids(r.Planen).includes(detail._id) || ids(detail.Ausbildungen).includes(r._id)) && ids(r.Unterricht).some(id=>ids(detail.Unterrichte).includes(id)));
}
function conductDetailConfirmed(detail) {
  const people=ids(detail.Teilnehmer), topics=ids(detail.Unterrichte);
  const records=conductRecords(detail);
  const accountedFor=record=>finished(record) || record.Status===notAttendedStatus;
  if(!people.length) return records.length>0 && records.every(accountedFor);
  return topics.length>0 && people.every(person=>topics.every(topic=>records.some(record=>
    accountedFor(record) && ids(record['2Kp Personal_Teilnehmer']).includes(person) && ids(record.Unterricht).includes(topic))));
}
function conductBookingReport(id) {
  const booking=byRow('Buchungen',id);
  if(!booking || !completionStatusAllowed(booking) || !completionDetails(booking).every(finished)) return;
  return completionReports().find(report=>report.booking._id===id && report.ready);
}
function conductGroups(booking) {
  const blocks=conductBlocks(booking), groups=new Map();
  const add=(key,label,d)=>{if(!groups.has(key))groups.set(key,{label,blocks:[]});groups.get(key).blocks.push(d);};
  for(const d of blocks) {
    if(conductMode.value==='all') add('all','Gesamte Ausbildung',d);
    else if(conductMode.value==='day') add(dateKey(d.Beginn),dateKey(d.Beginn),d);
    else if(conductMode.value==='module') {
      const modules=rows('Module').filter(m=>ids(booking.Module).includes(m._id) && ids(d.Unterrichte).some(id=>ids(m.Unterricht_Link).includes(id) || ids(byRow('Unterricht',id)?.['BAZ Module']).includes(m._id)));
      if(modules.length) for(const m of modules)add(m._id,m.Bezeichnung,d);
      else add('other','Ohne Modulzuordnung',d);
    } else add(d._id,eventName(d,true)+' · '+period(d),d);
  }
  return groups;
}
function conductSelection() {
  const booking=byRow('Buchungen',conductBooking.value);
  const groups=conductGroups(booking);
  return [...new Map([...conductSelected].flatMap(k=>groups.get(k)?.blocks || []).map(d=>[d._id,d])).values()];
}
function conductRoster(blocks) {
  const result=new Map();
  for(const d of blocks) for(const r of conductRecords(d)) for(const id of ids(r['2Kp Personal_Teilnehmer'])) {
    // Bereits entfernte Nichtteilnehmer bleiben sichtbar, aber nicht erneut bestätigbar.
    if(!result.has(id))result.set(id,[]);
    result.get(id).push({d,r});
  }
  return result;
}
function renderConductPeople() {
  const blocks=conductSelection(), roster=conductRoster(blocks), output=get('conduct-people');
  output.replaceChildren();
  let unsafe=false, pending=0;
  for(const [id,entries] of [...roster].sort((a,b)=>qualificationSort(byRow('2Kp Personal',a[0])?.Name,byRow('2Kp Personal',b[0])?.Name))) {
    const person=byRow('2Kp Personal',id);
    if(!person){unsafe=true;continue;}
    const open=entries.filter(e=>!finished(e.r) && ids(e.d.Teilnehmer).includes(id));pending+=open.length;
    const card=node('label',null,'card');const check=node('input');check.type='checkbox';check.checked=open.length ? !conductExcluded.has(id) : entries.every(e=>finished(e.r));check.disabled=!open.length || busy;
    check.addEventListener('change',()=>{if(check.checked)conductExcluded.delete(id);else conductExcluded.add(id);});
    card.append(check,node('strong',personName(person)),node('span',person.Fachbereich || '','meta'),node('span',open.length+' offen · '+entries.filter(e=>finished(e.r)).length+' bestätigt · '+entries.filter(e=>!finished(e.r) && !ids(e.d.Teilnehmer).includes(id)).length+' nicht teilgenommen','meta'));output.append(card);
  }
  if(unsafe)output.append(node('p','Nicht alle Teilnehmer liegen im freigegebenen Personenkreis. Sammelbestätigung gesperrt.'));
  if(!roster.size)output.append(node('p','Keine übertragenen Teilnehmer in der Auswahl.','meta'));
  const statusPending=blocks.some(d=>!finished(d) && conductDetailConfirmed(d));
  const bookingPending=blocks.length && conductBookingReport(conductBooking.value);
  get('conduct-save').disabled=busy || unsafe || !(pending || statusPending || bookingPending) || !conductAllowed();
}
function renderConductChoices() {
  const output=get('conduct-choices');output.replaceChildren();
  for(const [key,group] of conductGroups(byRow('Buchungen',conductBooking.value))) {
    const label=node('label',null,'card'),check=node('input');check.type='checkbox';check.checked=conductSelected.has(key);
    check.addEventListener('change',()=>{if(check.checked)conductSelected.add(key);else conductSelected.delete(key);conductExcluded.clear();renderConductPeople();});
    label.append(check,node('strong',group.label),node('span',group.blocks.length+' Termin(e)','meta'));output.append(label);
  }
  renderConductPeople();
}
function renderConduct() {
  get('conduct-panel').hidden=!conductAllowed();if(!conductAllowed())return;
  const old=conductBooking.value;
  const bookings=sorted(rows('Buchungen').filter(b=>completionStatusAllowed(b) && b.Buchungsart!=='Raumbuchung' && (b._id===completionFineBookingId || conductBlocks(b).some(d=>conductRecords(d).length))));
  conductBooking.replaceChildren(new Option('Ausbildung auswählen',''),...bookings.map(b=>new Option(eventName(b,false)+' · '+period(b),b._id)));
  if(bookings.some(b=>b._id===old))conductBooking.value=old;else {conductSelected.clear();conductExcluded.clear();}
  renderConductChoices();
}
for(const el of [conductBooking,conductMode])el.addEventListener('change',()=>{conductSelected.clear();conductExcluded.clear();renderConductChoices();});
function conductSnapshot(blocks) {
  return JSON.stringify(blocks.map(d=>[d._id,ids(d.Teilnehmer).sort(),conductRecords(d).map(r=>[r._id,r.Status,ids(r['2Kp Personal_Teilnehmer']).sort(),ids(r.Feinplanung).sort(),ids(r.Unterricht).sort()]).sort((a,b)=>a[0].localeCompare(b[0]))]).sort((a,b)=>a[0].localeCompare(b[0])));
}
get('conduct-save').addEventListener('click',async()=>{
  if(!conductAllowed() || busy || !sdk)return;
  const bookingId=conductBooking.value, blocks=conductSelection(), snapshot=conductSnapshot(blocks), excluded=new Set(conductExcluded), output=get('conduct-output');
  if(!blocks.length || !confirm('Teilnahmen für '+blocks.length+' Termin(e) bestätigen? Abgewählte Personen werden aus der Feinplanung entfernt.'))return;
  busy=true;get('conduct-save').disabled=true;for(const el of get('conduct-panel').querySelectorAll('input,select'))el.disabled=true;let written=0;
  const reload=async()=>Object.assign(tables,Object.fromEntries(await Promise.all(['Buchungen','Module',...examTables].map(async n=>[n,await loadTable(n)]))));
  try {
    await reload();const fresh=conductSelection();
    if(snapshot!==conductSnapshot(fresh) || !conductAllowed())throw Error('Daten wurden geändert. Bitte Auswahl erneut prüfen.');
    if(!confirmFutureTraining(fresh,'Durchführung trotzdem bestätigen?')){
      output.textContent='Bestätigung abgebrochen.';
      return;
    }
    const roster=conductRoster(fresh), updates=new Map(), removals=new Map();
    for(const [id,entries] of roster) {
      if(!byRow('2Kp Personal',id))throw Error('Teilnehmer außerhalb des freigegebenen Personenkreises.');
      for(const {d,r} of entries) {
        if(finished(r) || !ids(d.Teilnehmer).includes(id))continue;
        if(ids(r['2Kp Personal_Teilnehmer']).length!==1 || ids(r.Feinplanung).length>1 || ids(r.Unterricht).length!==1)throw Error('Mehrdeutiger persönlicher Termin: bitte in BwTable prüfen.');
        if(excluded.has(id)) {
          updates.set(r._id,notAttendedStatus);
          if(entries.some(e=>e.d._id===d._id && finished(e.r)))throw Error('Teilnehmer hat in einem gemeinsamen Termin bereits bestätigte Unterrichte. Bitte einzeln in BwTable prüfen.');
          if(!removals.has(d._id))removals.set(d._id,new Set());removals.get(d._id).add(id);
        } else updates.set(r._id,'Durchgeführt');
      }
    }
    for(const [id,Status] of updates){await sdk.updateRow({tableName:'Ausbildungen',rowId:id,rowData:{Status}});written++;}
    for(const [id,remove] of removals){const d=tables.Feinplanung.get(id);await sdk.updateRow({tableName:'Feinplanung',rowId:id,rowData:{Teilnehmer:ids(d.Teilnehmer).filter(p=>!remove.has(p))}});written++;}
    await reload();
    if([...updates].some(([id,status])=>tables.Ausbildungen.get(id)?.Status!==status) || [...removals].some(([id,remove])=>ids(tables.Feinplanung.get(id)?.Teilnehmer).some(p=>remove.has(p))))throw Error('Nicht alle Änderungen konnten verifiziert werden.');
    const detailsToClose=fresh.map(d=>tables.Feinplanung.get(d._id)).filter(d=>d && !cancelled(d) && !finished(d) && conductDetailConfirmed(d));
    for(const detail of detailsToClose) {
      await sdk.updateRow({tableName:'Feinplanung',rowId:detail._id,rowData:{Status:'Durchgeführt'}});
      written++;
    }
    if(detailsToClose.length) {
      tables.Feinplanung=await loadTable('Feinplanung');
      if(detailsToClose.some(d=>!finished(tables.Feinplanung.get(d._id) || {}))) throw Error('Der Status der Feinplanung konnte nicht bestätigt werden.');
    }
    const report=conductBookingReport(bookingId);
    const openDetails=fresh.filter(d=>!finished(tables.Feinplanung.get(d._id) || {})).length;
    const booking=byRow('Buchungen',bookingId);
    const bookingNote=finished(booking || {}) ? '' : openDetails
      ? ' · '+openDetails+' ausgewählte Feinplanungstermine offen: Teilnahme oder Unterrichtszuordnung fehlt.'
      : ' · Buchung noch offen. Weitere Termine oder Prüfungsangaben unter Ausbildungsabschluss prüfen.';
    if(report) {
      await sdk.updateRow({tableName:'Buchungen',rowId:bookingId,rowData:{Status:'Durchgeführt'}});
      written++;
      tables.Buchungen=await loadTable('Buchungen');
      if(!finished(tables.Buchungen.get(bookingId) || {})) throw Error('Der Status der Buchung konnte nicht bestätigt werden.');
    }
    output.textContent=[...updates.values()].filter(status=>status==='Durchgeführt').length+' persönliche Termine bestätigt · '+[...removals.values()].reduce((n,s)=>n+s.size,0)+' Teilnehmerzuordnungen entfernt · '+detailsToClose.length+' Feinplanungstermine abgeschlossen'+(report ? ' · Buchung durchgeführt.' : bookingNote || '.');
    conductSelected.clear();conductExcluded.clear();renderDashboard();
  }catch(error){output.textContent=(error.message || 'Speichern fehlgeschlagen')+' · '+written+' Schreibvorgänge ausgeführt. Bitte Daten prüfen.';try{await reload();}catch{}}
  finally{busy=false;conductBooking.disabled=false;conductMode.disabled=false;renderTrainingCompletion();}
});

let completionLastSelector;
function updateCompletionBack(){
 const button=get('completion-back-fine');
 button.hidden=!fineAccess();
 button.disabled=!(completionLastSelector?.value || conductBooking.value || completionFilter.value);
}
for(const selector of [conductBooking,completionFilter]) selector.addEventListener('change',()=>{completionLastSelector=selector;updateCompletionBack();});
get('completion-back-fine').addEventListener('click',async()=>{
 const id=completionLastSelector?.value || conductBooking.value || completionFilter.value;
 if(id && fineAccess() && !busy)await jumpToFineBooking(id);
});
