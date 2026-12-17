'use strict';

const dateForWrite=value=>value.replace('T',' ');
const minutes=value=>Math.max(0,Math.min(240,parseInt(value,10)||0));
function shiftMinute(value,offset) {
  if(!offset) return value;
  const date=new Date(value+'Z');
  date.setUTCMinutes(date.getUTCMinutes()+offset);
  return Number.isNaN(+date) ? value : date.toISOString().slice(0,16);
}
const occupiedTime=event=>[shiftMinute(event.start,-minutes(event.before)),shiftMinute(event.end,minutes(event.after))];
const overlapsRoomTime=(start,end,event)=>overlap(start,end,...occupiedTime(event));
const metaMarker='[Raummanagement] ';
function readRoomMeta(value) {
  try {
    const text=String(value || '').split('\n').find(line=>line.startsWith(metaMarker));
    if(text) return JSON.parse(text.slice(metaMarker.length)) || {};
  } catch {}
  return {};
}
const writeRoomMeta=data=>metaMarker+JSON.stringify({title:data.title,before:minutes(data.before),after:minutes(data.after)});
const unique=values=>[...new Set(values)];
const sameEvent=(a,b)=>a.table===b.table && a.id===b.id;
const directBooking=event=>!event.cancelled && !isBlock(event) && event.kind==='Raumbuchung'
  && event.table==='Feinplanung' && !event.parent && event.roomCount===1;
const roomResource=id=>rooms.find(room=>room._id===id);
function bookingProblem(room,start,end,exclude,extra=[]) {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(end) || start>=end) return 'Ungültiger Zeitraum.';
  if(roomResource(room)?.['Verfügbar?']!=='Ja') return 'Raum gesperrt oder nicht verfügbar.';
  const conflict=[...events,...extra].find(event=>event.room===room && (!exclude || !sameEvent(event,exclude))
    && overlapsRoomTime(start,end,event));
  return conflict ? 'Überschneidung mit '+conflict.title : '';
}
function compatibleRooms(start,end,minimum,technology,exclude) {
  return rooms.filter(room=>matchesRoomCriteria(room,minimum,equipmentItems(technology.toLocaleLowerCase('de')))
    && !bookingProblem(room._id,start,end,exclude));
}
async function writeStandalone(data) {
  const {data:response}=await sdk.addRow({tableName:'Feinplanung',rowData:{
    Raum:[data.room],Beginn:dateForWrite(data.start),Ende:dateForWrite(data.end),
    Ausbildungsbezeichnung:data.title,'Ergänzende Angaben':writeRoomMeta(data),Buchungsart:'Raumbuchung',Status:'Planung abgeschlossen'
  }});
  if(!response?.row?._id) throw new Error('Die neue Zeile wurde nicht bestätigt. Bitte Feinplanung prüfen.');
  return response.row._id;
}
function openRoomAction(title) {
  const day=byId('room-day-dialog');
  if(day.open) day.close();
  const dialog=byId('room-action-dialog');
  byId('room-action-title').textContent=title;
  const content=byId('room-action-content');
  content.replaceChildren();
  if(!dialog.open) dialog.showModal();
  return content;
}
function actionField(panel,labelText,type,value='') {
  const label=element('label',labelText);
  const input=element('input');input.type=type;input.value=value;label.append(input);panel.append(label);return input;
}
function actionRooms(panel,selected) {
  const label=element('label','Raum'), select=element('select');
  select.append(...rooms.map(room=>new Option(roomName(room),room._id)));
  select.value=selected;label.append(select);panel.append(label);return select;
}
function prefillBooking(room,start,end) {
  byId('room-action-dialog').close();
  openBooking(room);
  if(!roomAllowed('raum-direkt-buchen') && !roomAllowed('anfragen'))return;
  const form=roomAllowed('raum-direkt-buchen')?booking:requestForm;
  form.elements.start.value=start;
  form.elements.end.value=end;
  form.elements.title.focus();
}
function openBookingAssistant(room,day) {
  const content=openRoomAction('Buchungsassistent · '+roomName(roomResource(room))+' · '+prettyDay(day));
  const start=actionField(content,'Beginn','datetime-local',day+'T09:00');
  const end=actionField(content,'Ende','datetime-local',day+'T10:00');
  window.bwAnchorDate?.(end,start);
  const seats=actionField(content,'Mindestens Sitzplätze','number');seats.min='1';
  const equipment=actionField(content,'Ausstattung (mit Kommas trennen)','text');
  const result=element('div');
  function draw() {
    const issue=bookingProblem(room,start.value,end.value) || (!matchesRoomCriteria(roomResource(room),Number(seats.value),equipmentItems(equipment.value.toLocaleLowerCase('de'))) ? 'Der Raum erfüllt die Ausstattungskriterien nicht.' : '');
    result.replaceChildren(element('p',issue || 'Dieser Zeitraum ist im gewählten Raum frei.'));
    if(!issue) result.append(roomButton('Zeitraum übernehmen',()=>prefillBooking(room,start.value,end.value)));
    else if(start.value && start.value<end.value) {
      const alternatives=compatibleRooms(start.value,end.value,Number(seats.value),equipment.value).filter(item=>item._id!==room);
      result.append(element('h3','Passende Alternativräume'));
      for(const alternative of alternatives) result.append(roomButton(roomName(alternative),()=>prefillBooking(alternative._id,start.value,end.value),'dashboard-row'));
      if(!alternatives.length) result.append(element('p','Keine freien Alternativräume für diese Kriterien.'));
    }
  }
  for(const input of [start,end,seats,equipment]) input.addEventListener('input',draw);
  const windows=element('div',undefined,'toolbar');
  content.append(element('h3','Freie Zeitfenster'),windows,result);
  const free=roomResource(room)['Verfügbar?']==='Ja' ? freeWindows(room,day+'T00:00',shiftDay(day,1)+'T00:00') : [];
  for(const [from,to] of free) windows.append(roomButton(from.slice(11)+' – '+(to.startsWith(day)?to.slice(11):'24:00'),()=>{
    start.value=from;end.value=to;draw();
  }));
  if(!free.length) windows.append(element('span','Kein freies Zeitfenster.'));
  draw();
}
function openBookingEditor(event) {
  if(!roomAllowed('raum-direkt-buchen') || !directBooking(event)) return;
  const content=openRoomAction('Raumbuchung bearbeiten');
  const room=actionRooms(content,event.room);
  const start=actionField(content,'Beginn','datetime-local',event.start);
  const end=actionField(content,'Ende','datetime-local',event.end);
  window.bwAnchorDate?.(end,start);
  const title=actionField(content,'Bezeichnung','text',event.title);
  const before=actionField(content,'Aufbau (Min.)','number',event.before || '0');
  const after=actionField(content,'Abbau (Min.)','number',event.after || '0');
  const notice=element('output');
  const controls=element('div',undefined,'toolbar');
  const save=roomButton('Änderungen speichern',()=>persist(false));
  const cancel=roomButton('Buchung stornieren',()=>{if(window.confirm('Diese Buchung stornieren?')) persist(true);});
  const draw=()=>{
    const problem=(!start.value || !end.value || start.value>=end.value) ? 'Ungültiger Zeitraum.' : bookingProblem(room.value,...occupiedTime({start:start.value,end:end.value,before:before.value,after:after.value}),event);
    notice.textContent=problem || 'Zeitraum verfügbar.';
    save.disabled=!!problem;
  };
  for(const input of [room,start,end,before,after]) input.addEventListener('input',draw);
  controls.append(save,cancel);content.append(controls,notice);draw();
  function persist(cancelled) {
    if(busy) return;
    run(async()=>{
      await load();render();
      const current=events.find(item=>sameEvent(item,event));
      if(!current || !directBooking(current) || ['room','start','end','title','modified','status'].some(key=>current[key]!==event[key])) throw new Error('Die Buchung hat sich geändert. Bitte erneut öffnen.');
      const name=title.value.trim(),target=room.value,from=start.value,to=end.value;
      if(!cancelled && (!name || name.startsWith(blockPrefix) || name.length>120)) throw new Error('Bitte eine gültige Bezeichnung eingeben.');
      if(!cancelled && (!from || !to || from>=to)) throw new Error('Ungültiger Zeitraum.');
      const problem=cancelled ? '' : bookingProblem(target,...occupiedTime({start:from,end:to,before:before.value,after:after.value}),event);
      if(problem) throw new Error(problem);
      const rowData=cancelled ? {Status:'Storniert'} : {
        Raum:[target],Ausbildungsbezeichnung:name,Beginn:dateForWrite(from),Ende:dateForWrite(to),
        'Ergänzende Angaben':event.notes ? event.notes.split('\n').filter(line=>!line.startsWith(metaMarker)).filter(Boolean).join('\n')+'\n'+writeRoomMeta({title:name,before:before.value,after:after.value}) : writeRoomMeta({title:name,before:before.value,after:after.value})
      };
      await sdk.updateRow({tableName:event.table,rowId:event.id,rowData});
      await load();render();
      const saved=historyEvents.find(item=>sameEvent(item,event));
      if(!saved || (cancelled ? !saved.cancelled : saved.room!==target || saved.start!==from || saved.end!==to || saved.title!==name)) throw new Error('Änderung konnte beim Rücklesen nicht bestätigt werden.');
      byId('room-action-dialog').close();
      status(cancelled?'Buchung storniert.':'Raumbuchung geändert.');
    },{feedback:notice});
  }
}
function openRoomRequest(request) {
  if(!roomAllowed('raumanfragen-verwalten')) return;
  const content=openRoomAction(request.name);
  content.append(element('p',request.status+' · '+(request.start && request.end ? formatTime(request.start)+' – '+formatTime(request.end) : 'Zeitraum fehlt.')));
  const detail=request.details || {};
  const identity=value=>linkedLabels(value) || value?.email || '';
  const items=[
    ['Antragsnummer',detail.AnfrageNr],['Raum',request.rooms.map(id=>roomName(roomResource(id) || {})).join(', ')],
    ['Antrag gestellt von',detail['Name Antragssteller']],['Dienstgrad / Amtsbezeichnung',detail['Dienstgrad / Amtsbezeichnung']],
    ['Dienstliche E-Mail',detail['Dienstliche E-Mail Adresse']],['Telefon',detail['Telefonische Erreichbarkeit']],
    ['Beschreibung / Ausbildungsinhalt',detail.Ausbildungsinhalte],['Eingang',detail.Buchungseingang],
    ['Erstellt am',detail.created && formatTime(dateValue(detail.created))],['Erfasst durch',identity(detail.creator)],
    ['Zuletzt bearbeitet von',identity(detail.editor)],['Zuletzt bearbeitet am',detail.modified && formatTime(dateValue(detail.modified))],
    ['Puffer',request.before || request.after ? 'Aufbau '+minutes(request.before)+' Min. · Abbau '+minutes(request.after)+' Min.' : ''],
    ['Bemerkungen',String(detail.Bemerkungen || '').split('\n').filter(line=>!line.startsWith(metaMarker)).join('\n').trim()]
  ];
  const summary=element('dl',undefined,'request-info');
  for(const [label,value] of items) if(value) summary.append(element('dt',label),element('dd',value));
  content.append(summary);
  if(request.status!=='Neu') {appendRoomReply(content,request);return;}
  const room=actionRooms(content,request.rooms[0]);
  const notice=element('output');
  const confirm=roomButton('Anfrage bestätigen',()=>decide(true));
  const controls=element('div',undefined,'toolbar');
  controls.append(confirm,roomButton('Anfrage ablehnen',()=>{if(window.confirm('Diese Raumanfrage ablehnen?')) decide(false);}));
  content.append(controls,notice);
  const preview=()=>{
    const problem=bookingProblem(room.value,...occupiedTime(request));
    notice.textContent=problem || 'Der gewählte Raum ist im Zeitraum frei.';
    confirm.disabled=!!problem || request.rooms.length!==1;
  };
  room.addEventListener('input',preview);preview();
  function decide(approved) {
    if(!roomAllowed('raumanfragen-verwalten')) return;
    run(async()=>{
      await load();render();
      const current=requests?.find(item=>item.id===request.id);
      if(!current || current.status!=='Neu' || ['start','end','before','after'].some(key=>current[key]!==request[key])
        || current.rooms.join()!==request.rooms.join()) throw new Error('Die Anfrage wurde geändert. Bitte erneut öffnen.');
      const target=room.value;
      if(approved) {
        if(current.rooms.length!==1) throw new Error('Bitte eine eindeutige Raumanfrage auswählen.');
        const problem=bookingProblem(target,...occupiedTime(current));
        if(problem) throw new Error(problem);
      }
      const next=approved?'Planung abgeschlossen':'Storniert';
      const rowData={Status:next,...(approved?{Raum:[target]}:{})};
      if(approved && target!==current.rooms[0]) {
        const existing=String(current.details?.Bemerkungen || '');
        const info={...readRoomMeta(existing),originalRooms:current.rooms};
        rowData['Ergänzende Angaben']=[...existing.split('\n').filter(line=>!line.startsWith(metaMarker)),metaMarker+JSON.stringify(info)].filter(Boolean).join('\n');
      }
      await sdk.updateRow({tableName:'Feinplanung',rowId:request.id,rowData});
      await load();render();
      const saved=requests.find(row=>row.id===request.id);
      if(!saved || saved.status!==next || approved && saved.rooms.join()!==target) throw new Error('Der Anfragestatus konnte nicht bestätigt werden.');
      openRoomRequest(saved);
      status(approved?'Raumanfrage gebucht.':'Raumanfrage abgelehnt.');
    },{feedback:notice});
  }
}
function seriesOccurrences(data,count) {
  return Array.from({length:count},(_,index)=>{
    const advance=value=>shiftDay(value.slice(0,10),index*7)+value.slice(10);
    return {...data,start:advance(data.start),end:advance(data.end)};
  });
}
function previewRoomSeries() {
  if(busy || !ready || !roomAllowed('raum-direkt-buchen')) return;
  const data=Object.fromEntries(new FormData(booking));
  const count=Number(data.weeks);
  if(!Number.isInteger(count) || count<2 || count>26 || !data.title.trim() || data.title.trim().startsWith(blockPrefix)
    || !data.start || !data.end || data.start>=data.end) {
    status('Für die Serie bitte eine gültige Buchung und 2 bis 26 Wochen eingeben.',true);return;
  }
  data.title=data.title.trim();
  const content=openRoomAction('Wöchentliche Serie · Konfliktvorschau');
  const proposed=seriesOccurrences(data,count);
  const selected=[],seen=[];
  for(const item of proposed) {
    const issue=bookingProblem(item.room,...occupiedTime(item),null,seen);
    const label=element('label',formatTime(item.start)+' – '+formatTime(item.end)+(issue?' · '+issue:''));
    const check=element('input');check.type='checkbox';check.checked=!issue;check.disabled=!!issue;
    selected.push([item,check]);label.prepend(check);content.append(label);
    if(!issue) seen.push(item);
  }
  const feedback=element('output');let save;
  save=roomButton('Ausgewählte Termine buchen',()=>{
    if(busy) return;
    const wanted=selected.filter(([,check])=>check.checked).map(([item])=>item);
    if(!wanted.length) {feedback.textContent='Wähle mindestens einen freien Termin aus.';return;}
    run(async()=>{
      await load();render();
      const scheduled=[];
      for(const item of wanted) {
        const problem=bookingProblem(item.room,...occupiedTime(item),null,scheduled);
        if(problem) throw new Error(formatTime(item.start)+' · '+problem+'. Bitte Serie erneut prüfen.');
        scheduled.push(item);
      }
      const created=[];
      try {
        for(const item of wanted) {
          const id=await writeStandalone(item);
          created.push({id,item});
        }
        await load();render();
        if(created.some(({id,item})=>!events.some(event=>event.id===id && event.table==='Feinplanung' && ['room','start','end','title'].every(key=>event[key]===item[key]) && minutes(event.before)===minutes(item.before) && minutes(event.after)===minutes(item.after)))) {
          throw new Error('Nicht alle Termine konnten beim Rücklesen bestätigt werden.');
        }
      } catch(error) {
        save.disabled=true;
        try {await load();render();} catch {}
        throw new Error(created.length+' Schreibvorgänge gemeldet. '+error.message+' Bitte vor erneutem Speichern die Belegung prüfen.');
      }
      byId('room-action-dialog').close();
      status(created.length+' Serientermine gespeichert.');
    },{feedback});
  });
  content.append(save,feedback);
}
