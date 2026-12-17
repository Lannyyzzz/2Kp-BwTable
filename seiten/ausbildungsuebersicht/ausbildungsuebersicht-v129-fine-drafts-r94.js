'use strict';

let fineLocalBase='',fineOnlyChanges=false,fineShowPrevious=false;
const fineLocalKey=booking=>'training-fine-unsaved:'+booking._id;

function fineFingerprint(booking) {
  const rowKeys=['Status','Beginn','Ende','Ausbildungsbezeichnung','Dauer geplant','Teilnehmer extern'];
  const fields=(row,keys)=>keys.map(key=>row[key] ?? '');
  return JSON.stringify([
    fields(booking,['Status','Beginn','Ende','Buchungsart','Teilnehmer extern']),...['Teilnehmer','Module','Unterrichte'].map(key=>fineIds(booking[key])),
    detailsFor(booking).filter(row=>!cancelled(row)).sort((a,b)=>a._id.localeCompare(b._id)).map(row=>[
      row._id,fields(row,rowKeys),...['Buchungen','Unterrichte','Teilnehmer','Raum','Ausbilder'].map(key=>fineIds(row[key]))
    ])
  ]);
}

function readLocalFineDraft(booking) {
  try {
    const saved=JSON.parse(localStorage.getItem(fineLocalKey(booking)) || 'null');
    return saved?.version===1 && Array.isArray(saved.items) ? saved : null;
  } catch {return null;}
}

function writeLocalFineDraft() {
  if(!fineDraft || !fineDirty || !fineAccess()) return false;
  try {
    const snapshot=fineSnapshot(), {preferences}=snapshot;
    const items=snapshot.items.map(({row,...item})=>({...item,rowId:row?._id}));
    fineLocalBase ||= fineFingerprint(fineDraft.booking);
    const before=readLocalFineDraft(fineDraft.booking);
    const snapshotData={version:1,base:fineLocalBase,correcting:fineCorrecting,week:fineWeek,items,
      preferences:Object.fromEntries(Object.entries(preferences).map(([key,value])=>[key,[...value]]))};
    if(before && JSON.stringify({...before,at:undefined})===JSON.stringify(snapshotData)) return true;
    localStorage.setItem(fineLocalKey(fineDraft.booking),JSON.stringify({...snapshotData,at:new Date().toISOString()}));
    return true;
  } catch {return false;}
}

function removeLocalFineDraft(booking) {
  try {localStorage.removeItem(fineLocalKey(booking));} catch {}
}

function fineRestorePanel() {
  if(fineDirty) return null;
  const draft=fineDraft, saved=readLocalFineDraft(draft.booking);
  if(!saved) return null;
  const panel=node('div',null,'card fine-restore');
  const date=new Date(saved.at);
  const dateLabel=Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short'}).format(date) : 'Ohne Zeitangabe';
  const sameBase=saved.base===fineFingerprint(draft.booking);
  panel.append(node('p','Lokaler Entwurf · '+dateLabel));
  if(!sameBase) panel.append(node('p','Die Buchung oder Feinplanung wurde inzwischen geändert. Der lokale Entwurf kann nicht sicher wiederhergestellt werden.','error'));
  const restore=fineButton('Entwurf wiederherstellen',()=>{
    if(!fineAccess() || busy || fineDraft!==draft || saved.base!==fineFingerprint(draft.booking)) return;
    try {
      const previous=new Map(draft.items.filter(item=>item.row).map(item=>[item.row._id,item.row]));
      const items=saved.items.map(({rowId,...item})=>{
        if(rowId && !previous.has(rowId)) throw new Error('Verknüpfter Eintrag fehlt.');
        return {...item,row:rowId ? previous.get(rowId) : null};
      });
      const preferences={...saved.preferences,weeks:new Map(saved.preferences.weeks),days:new Map(saved.preferences.days),
        pins:new Map(saved.preferences.pins),excluded:new Set(saved.preferences.excluded)};
      recordFineChange();
      Object.assign(draft,{items,preferences});
      fineLocalBase=saved.base;fineCorrecting=!!saved.correcting;fineDirty=true;
      if(validDate(saved.week)) fineWeek=saved.week;
      fineNotice('Lokaler Entwurf wiederhergestellt.');
      drawFineBoard();
    } catch {fineNotice('Der lokale Entwurf konnte nicht gelesen werden.','error');}
  });
  restore.disabled=!sameBase;
  panel.append(restore,fineButton('Lokalen Entwurf verwerfen',()=>{
    removeLocalFineDraft(draft.booking);drawFineBoard();
  }));
  return panel;
}

function fineChangeType(item) {
  if(!item.row) return item.day ? 'new' : '';
  if(!item.changed) return '';
  const before=fineStamp(item.row.Beginn);
  if(!item.day) return before ? 'pool' : '';
  const moved=before && before!==fineKey(item.day,item.minutes);
  return moved ? 'moved' : before ? 'edited' : 'new';
}

const fineChangeLabels={new:'Neu',moved:'Verschoben',pool:'Zurück im Vorrat',edited:'Bearbeitet'};

function fineChangeTools() {
  const bar=node('div',null,'toolbar fine-change-tools');
  const count={new:0,moved:0,pool:0,edited:0};
  for(const item of fineDraft.items) {
    const type=fineChangeType(item);
    if(type) count[type]++;
  }
  for(const [label,value,change] of [
    ['Nur Änderungen',fineOnlyChanges,checked=>{fineOnlyChanges=checked;}],
    ['Gespeicherte Positionen anzeigen',fineShowPrevious,checked=>{fineShowPrevious=checked;}]
  ]) {
    const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=value;
    checkbox.addEventListener('change',()=>{change(checkbox.checked);drawFineBoard();});
    const entry=node('label');entry.append(checkbox,' '+label);bar.append(entry);
  }
  const summary=Object.entries(count).filter(([,value])=>value).map(([type,value])=>value+' '+fineChangeLabels[type].toLocaleLowerCase('de')).join(' · ');
  return {bar,summary:summary || (fineDirty ? 'Weitere ungespeicherte Änderungen' : '')};
}

function finePreviousBlocks(column,items,day,start,end,pct) {
  if(!fineShowPrevious) return;
  for(const item of items) {
    if(!['moved','pool','edited'].includes(fineChangeType(item))) continue;
    const begin=fineStamp(item.row.Beginn), finish=fineStamp(item.row.Ende || item.row.Ende_berechnet);
    if(dateKey(begin)!==day || begin.length<16 || finish.length<16) continue;
    const minute=fineClock(begin.slice(11)), last=dateKey(finish)>day ? 1440 : fineClock(finish.slice(11));
    if(fineChangeType(item)==='edited' && fineKey(item.day,item.minutes+item.duration)===finish) continue;
    if(minute>=end || last<=start || last<=minute) continue;
    const ghost=node('div','Gespeichert · '+fineTime(minute)+' · '+fineDisplayTitle(item),'fine-saved-outline');
    ghost.style.setProperty('top',pct(Math.max(start,minute)));
    ghost.style.setProperty('height',(Math.min(end,last)-Math.max(start,minute))/(end-start)*100+'%');
    column.append(ghost);
  }
}

function requestFineSwitch(next) {
  if(!fineDirty || !fineDraft) {next();return;}
  const draft=fineDraft, panel=openFineTool('Ungespeicherte Änderungen');
  panel.append(node('p','Was soll mit dem aktuellen Entwurf geschehen?'));
  const message=node('p',null,'error');panel.append(message);
  const leave=()=>{get('fine-tool-dialog').close();next();};
  panel.append(fineButton('Entwurf lokal behalten',()=>{
    if(fineDraft!==draft || busy) return;
    if(!writeLocalFineDraft()) {message.textContent='Der Browser konnte den Entwurf nicht speichern.';return;}
    leave();
  }));
  if(draft.booking.Status!=='Planung abgeschlossen') panel.append(fineButton('In BwTable speichern und wechseln',async()=>{
    if(fineDraft!==draft || busy) return;
    if(!await saveFinePlanning('draft')) {message.textContent=fineSaveOutput.textContent;return;}
    if(fineDirty && !writeLocalFineDraft()) {message.textContent='Der verbleibende Entwurf konnte nicht lokal gespeichert werden.';return;}
    leave();
  }));
  panel.append(fineButton('Entwurf verwerfen und wechseln',()=>{
    if(fineDraft!==draft || busy) return;
    removeLocalFineDraft(draft.booking);
    leave();
  }));
}
