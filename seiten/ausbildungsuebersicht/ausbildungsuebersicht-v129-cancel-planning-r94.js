'use strict';

const cancelSelect=get('cancel-booking'), cancelOutput=get('cancel-output');
const canDeleteCancelled=()=>fineAccess()&&trainingPermission('stornierte-planung-loeschen');

function renderCancelChoices() {
  const selected=cancelSelect.value;
  const bookings=sorted(modules().filter(row=>row._id && (!cancelled(row)||canDeleteCancelled())));
  cancelSelect.replaceChildren(new Option('Buchung auswählen',''),...bookings.map(row=>new Option(
    eventName(row,false)+' · '+period(row)+' · '+(row.Status || 'Ohne Status'),row._id)));
  cancelSelect.value=bookings.some(row=>row._id===selected) ? selected : '';
}

function cancellationScope(booking,details,personal,bookings=new Map()) {
  const detailIds=new Set(ids(booking.Feinplanung));
  const bookingCode=String(booking['Buchungs-ID'] || '').trim();
  const legacyUnique=bookingCode && [...bookings.values()].filter(row=>row['Buchungs-ID']===bookingCode).length===1;
  const legacyDetail=row=>{
    const detailCode=String(row['Ausbildungs-ID'] || '');
    return legacyUnique && !ids(row.Buchungen).length && detailCode.startsWith(bookingCode+'-')
      && /^\d+$/.test(detailCode.slice(bookingCode.length+1));
  };
  const childRows=[...details.values()].filter(row=>detailIds.has(row._id) || ids(row.Buchungen).includes(booking._id) || legacyDetail(row));
  const takenByOther=new Set([...bookings.values()].filter(row=>row._id!==booking._id).flatMap(row=>ids(row.Feinplanung)));
  if(childRows.length<detailIds.size || [...detailIds].some(id=>!details.has(id))) {
    throw new Error('Nicht alle verknüpften Feinplanungen sind lesbar.');
  }
  if(childRows.some(row=>takenByOther.has(row._id) || ids(row.Buchungen).some(id=>id!==booking._id))) {
    throw new Error('Mindestens ein Feinplanungseintrag gehört noch zu einer anderen Buchung.');
  }
  const children=new Set(childRows.map(row=>row._id));
  const reverseIds=new Set(childRows.flatMap(row=>ids(row.Ausbildungen)));
  if([...reverseIds].some(id=>!personal.has(id))) throw new Error('Nicht alle verknüpften Ausbildungen sind lesbar.');
  const personalRows=[...personal.values()].filter(row=>reverseIds.has(row._id) || ids(row.Feinplanung).some(id=>children.has(id)));
  const otherPersonal=new Set([...details.values()].filter(row=>!children.has(row._id)).flatMap(row=>ids(row.Ausbildungen)));
  if(personalRows.some(row=>otherPersonal.has(row._id) || ids(row.Feinplanung).some(id=>!children.has(id)))) {
    throw new Error('Mindestens ein persönlicher Termin gehört noch zu einer anderen Feinplanung.');
  }
  return {booking,Feinplanung:childRows,Ausbildungen:personalRows};
}

async function readCancellation(id) {
  const [bookings,details,personal]=await Promise.all(['Buchungen','Feinplanung','Ausbildungen'].map(loadTable));
  const booking=bookings.get(id);
  if(!booking) throw new Error('Die ausgewählte Buchung ist nicht mehr lesbar.');
  return cancellationScope(booking,details,personal,bookings);
}

function cancellationSignature(scope) {
  return JSON.stringify([
    scope.booking._id,...['Feinplanung','Ausbildungen'].map(table=>scope[table].map(row=>row._id).sort())
  ]);
}

function cancellationPreviewRows(panel,scope) {
  panel.append(node('p',scope.Feinplanung.length+' Feinplanungen · '+scope.Ausbildungen.length+' persönliche Termine'));
  const list=node('ul');
  for(const row of scope.Feinplanung) list.append(node('li',eventName(row,true)+' · '+period(row)+(cancelled(row)?' · bereits storniert':'')));
  if(list.children.length) panel.append(list);
}

function sameCancellationState(before,after) {
  if(cancellationSignature(before)!==cancellationSignature(after)) return false;
  for(const table of ['Feinplanung','Ausbildungen']) {
    const old=new Map(before[table].map(row=>[row._id,row]));
    if(after[table].some(row=>!cancelled(row) && row.Status!==old.get(row._id)?.Status)) return false;
  }
  return cancelled(after.booking) || before.booking.Status===after.booking.Status;
}

function refreshCancellationViews() {
  renderCancelChoices();renderDashboard();renderBookings();drawTimeline();
}

async function applyCancellation(preview,panel) {
  if(!fineAccess() || busy || !sdk) return;
  busy=true;
  panel.textContent='Buchung wird storniert …';
  try {
    const current=await readCancellation(preview.booking._id);
    if(!sameCancellationState(preview,current)) throw new Error('Status oder Verknüpfungen haben sich geändert. Bitte Vorschau erneut öffnen.');
    for(const tableName of ['Ausbildungen','Feinplanung']) {
      for(const row of current[tableName]) if(!cancelled(row)) {
        await sdk.updateRow({tableName,rowId:row._id,rowData:{Status:'Storniert'}});
      }
    }
    const checked=await readCancellation(current.booking._id);
    if(cancellationSignature(checked)!==cancellationSignature(current)
      || [...checked.Ausbildungen,...checked.Feinplanung].some(row=>!cancelled(row))) {
      throw new Error('Nicht alle abhängigen Stornierungen sind bestätigt.');
    }
    if(!cancelled(checked.booking)) await sdk.updateRow({tableName:'Buchungen',rowId:checked.booking._id,rowData:{Status:'Storniert'}});
    const [bookings,details,personal]=await Promise.all(['Buchungen','Feinplanung','Ausbildungen'].map(loadTable));
    const saved=bookings.get(checked.booking._id);
    if(saved) {
      const finalScope=cancellationScope(saved,details,personal,bookings);
      if(cancellationSignature(finalScope)!==cancellationSignature(current) || [...finalScope.Feinplanung,...finalScope.Ausbildungen].some(row=>!cancelled(row))) {
        throw new Error('Verknüpfte Termine haben sich während der Stornierung geändert. Bitte in BwTable prüfen.');
      }
    }
    if(!saved || !cancelled(saved)) throw new Error('Die Stornierung der Buchung wurde nicht bestätigt.');
    tables.Buchungen=bookings;tables.Feinplanung=details;tables.Ausbildungen=personal;
    if(fineDraft?.booking._id===saved._id) resetFinePlanning();
    get('fine-tool-dialog').close();
    cancelOutput.textContent='Buchung und verknüpfte Termine storniert.';
    refreshCancellationViews();
  } catch(error) {
    panel.textContent=(error.message || 'Die Stornierung wurde nicht bestätigt.')+
      ' Bereits stornierte Einträge bleiben erhalten. Bei einem Teilfehler kannst du erneut prüfen.';
  } finally {busy=false;}
}

get('cancel-preview').addEventListener('click',async()=>{
  if(!fineAccess() || busy || !sdk || !cancelSelect.value) {
    cancelOutput.textContent='Bitte eine Buchung auswählen.';
    return;
  }
  const id=cancelSelect.value;
  busy=true;
  cancelOutput.textContent='Verknüpfte Datensätze werden ermittelt …';
  try {
    const scope=await readCancellation(id);
    if(cancelled(scope.booking)&&!canDeleteCancelled())throw Error('Die Buchung ist bereits storniert.');
    const panel=openFineTool('Buchung stornieren');
    panel.append(node('h3',eventName(scope.booking,false)+' · '+period(scope.booking)));
    cancellationPreviewRows(panel,scope);
    const notice=node('p','Alle angezeigten Datensätze erhalten den Status „Storniert“.');
    if(!cancelled(scope.booking))panel.append(notice,fineButton('Buchung und Termine stornieren',()=>applyCancellation(scope,notice)));
    if(canDeleteCancelled()){
      const status=node('p');panel.append(status,fineButton(cancelled(scope.booking)?'Endgültig löschen':'Stornieren und endgültig löschen',
        ()=>deleteCancelledPlanning(scope,status)));
    }
    cancelOutput.textContent='';
  } catch(error) {cancelOutput.textContent=error.message || 'Vorschau konnte nicht geladen werden.';}
  finally {busy=false;}
});

async function deleteCancelledPlanning(preview,output){
  if(!canDeleteCancelled()||busy||!sdk||!confirm('Buchung und alle angezeigten Termine endgültig löschen?'))return;
  busy=true;
  let removed=0;
  try {
    let scope=await readCancellation(preview.booking._id);
    if(!sameCancellationState(preview,scope))throw Error('Status oder Verknüpfungen haben sich geändert. Bitte Vorschau neu öffnen.');
    const ordered=['Ausbildungen','Feinplanung'];
    for(const tableName of ordered)
      for(const row of scope[tableName])
        if(!cancelled(row))await sdk.updateRow({tableName,rowId:row._id,rowData:{Status:'Storniert'}});
    if(!cancelled(scope.booking))await sdk.updateRow({tableName:'Buchungen',rowId:scope.booking._id,rowData:{Status:'Storniert'}});
    scope=await readCancellation(preview.booking._id);
    if(cancellationSignature(scope)!==cancellationSignature(preview)
      || ![scope.booking,...scope.Ausbildungen,...scope.Feinplanung].every(cancelled))
      throw Error('Die Stornierung aller Einträge konnte nicht bestätigt werden.');
    for(const tableName of [...ordered,'Buchungen']){
      const records=tableName==='Buchungen'?[scope.booking]:scope[tableName];
      for(const row of records){
        await sdk.deleteRow({tableName,rowId:row._id});
        removed++;
      }
      tables[tableName]=await loadTable(tableName);
      if(records.some(row=>tables[tableName].has(row._id)))throw Error('BwTable hat das Löschen in '+tableName+' nicht bestätigt.');
    }
    if(fineDraft?.booking._id===scope.booking._id)resetFinePlanning();
    get('fine-tool-dialog').close();
    cancelOutput.textContent=removed+' Einträge endgültig gelöscht.';
    refreshCancellationViews();
  } catch(error) {
    output.textContent=(error.message||'Löschen fehlgeschlagen.')+' Entfernte Einträge: '+removed+'. Bitte Vorschau neu öffnen.';
  } finally {busy=false;}
}
