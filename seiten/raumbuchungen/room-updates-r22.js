'use strict';

function renderRequestPage() {
  const output=byId('request-results'),status=byId('request-status').value;
  const entries=(adminOpen ? requests || [] : []).filter(item=>!status || item.status===status);
  const groups=new Map();
  for(const request of entries) {
    for(const id of request.rooms.length ? request.rooms : ['']) {
      if(!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(request);
    }
  }
  const title=id=>id ? (roomResource(id) ? roomName(roomResource(id)) : 'Raum nicht mehr verfügbar') : 'Ohne Raum';
  const ordered=[...groups].sort(([a],[b])=>Number(!a)-Number(!b) || title(a).localeCompare(title(b),'de',{numeric:true}));
  output.replaceChildren(...ordered.map(([id,items])=>{
    const group=element('div',undefined,'request-room-group');
    group.append(element('h3',title(id)+' · '+items.length));
    const cards=element('div',undefined,'request-cards');
    for(const request of items) {
      const card=roomButton('',()=>openRoomRequest(request),'request-card');
      const applicant=request.details?.['Name Antragssteller'];
      const range=[request.start,request.end].filter(Boolean).map(formatTime).join(' – ');
      card.append(element('strong',request.name),element('span',range || 'Zeitraum offen'),
        ...(applicant?[element('span',applicant,'muted')]:[]),element('small',request.status || 'Status offen','request-state'));
      cards.append(card);
    }
    group.append(cards);return group;
  }));
  if(!entries.length) output.append(element('p','Keine Raumanfragen für diese Auswahl.','muted'));
}
function openRoomAdmin(id) {
  if(!roomAllowed('raumpflege') || busy) return;
  for(const form of [manage,roomBlock]) form.elements.room.value=id;
  byId('room-admin-title').textContent=roomName(roomResource(id));
  byId('room-admin-output').textContent='';
  byId('room-swap-preview').replaceChildren();
  fillManage();renderBlocks();
  const dialog=byId('room-admin-dialog');
  if(!dialog.open) dialog.showModal();
}
function affectedBookings(room,start=currentClock(),end='9999-12-31T23:59') {
  const locks=events.filter(isBlock);
  return events.filter(event=>!isBlock(event) && (!room || room===event.room)
    && overlapsRoomTime(start,end,event) && (room || roomResource(event.room)?.['Verfügbar?']!=='Ja'
      || locks.some(lock=>lock.room===event.room && overlapsRoomTime(lock.start,lock.end,event)))).sort(eventSort);
}
const movableRoomBooking=event=>directBooking(event);
function roomSwapKey(event) {return JSON.stringify([event.table,event.id,event.room,event.start,event.end,event.before,event.after,event.modified,event.status]);}
function previewRoomLock(room,start,end,submit) {
  const entries=affectedBookings(room,start,end),panel=byId('room-swap-preview');
  panel.replaceChildren();
  if(!entries.length) {submit(null);return;}
  panel.append(element('h3','Betroffene Buchungen und Ersatzräume'));
  const options=[];
  const original=notes(roomResource(room));
  for(const event of entries) {
    const line=element('div',undefined,'toolbar');
    line.append(element('span',event.title+' · '+formatTime(event.start)+' – '+formatTime(event.end)));
    if(movableRoomBooking(event)) {
      const candidates=compatibleRooms(...occupiedTime(event),Number(original[2]),original[1],event).filter(item=>item._id!==room);
      const select=element('select');
      select.setAttribute('aria-label','Ersatz für '+event.title);
      select.append(new Option('Ohne Ersatz lassen',''),...candidates.map(item=>new Option(roomName(item),item._id)));
      options.push({event,select});line.append(select);
    } else line.append(element('span','Ersatz in der Ausbildungsplanung zuweisen.','muted'));
    panel.append(line);
  }
  const summary=element('p');summary.setAttribute('role','status');
  const chosen=()=>options.filter(({select})=>select.value).map(({event,select})=>({event,target:select.value}));
  const confirm=roomButton('Sperre und gewählten Raumtausch speichern',()=>{
    if(busy || !adminOpen || confirm.disabled) return;
    submit({keys:entries.map(roomSwapKey).sort(),moves:chosen()});
  });
  function recap() {
    const moves=chosen();
    const collision=moves.some(({event,target},index)=>moves.slice(0,index).some(other=>
      other.target===target && overlap(...occupiedTime(event),...occupiedTime(other.event))));
    confirm.disabled=collision;
    summary.textContent=entries.length-moves.length+' Buchung(en) ohne Ersatz.'
      +(collision?' Zwei gewählte Ersatztermine überschneiden sich.':'');
  }
  for(const {select} of options) select.addEventListener('change',recap);
  recap();panel.append(summary,confirm);
  panel.scrollIntoView({block:'nearest'});
}
async function moveForRoomLock(room,start,end,plan) {
  const current=affectedBookings(room,start,end);
  if(!plan && !current.length) return;
  if(!plan || current.map(roomSwapKey).sort().join()!==plan.keys.join()) throw new Error('Die betroffenen Buchungen haben sich geändert. Bitte Sperre erneut prüfen.');
  const moved=[],original=notes(roomResource(room));
  for(const {event,target} of plan.moves) {
    if(!movableRoomBooking(event) || !matchesRoomCriteria(roomResource(target) || {},Number(original[2]),equipmentItems(original[1].toLocaleLowerCase('de')))) throw new Error('Ein Ersatzraum erfüllt die Anforderungen nicht mehr.');
    const issue=bookingProblem(target,...occupiedTime(event),event,moved);
    if(issue) throw new Error(event.title+' · '+issue);
    moved.push({...event,room:target});
  }
  let written=0;
  try {
    for(const event of moved) {
      await sdk.updateRow({tableName:event.table,rowId:event.id,rowData:{Raum:[event.room]}});
      written++;
    }
    if(moved.length) {
      await load();
      if(moved.some(event=>!events.some(row=>sameEvent(event,row) && event.room===row.room && row.roomCount===1))) throw new Error('Raumtausch konnte nicht vollständig bestätigt werden.');
    }
  } catch(error) {
    throw new Error(written+' Raumwechsel gemeldet. '+error.message+' Bitte Belegung vor einem neuen Versuch aktualisieren.');
  }
}
function printRoomDay() {
  if(!selectedRoom || !byId('room-print-day').value) return;
  const day=byId('room-print-day').value, room=roomResource(selectedRoom), output=byId('room-print');
  if(!room) return;
  const entries=dayEvents(events.filter(event=>event.room===selectedRoom).sort(eventSort),day);
  output.replaceChildren(element('h1','Tagesplan'),element('h2',roomName(room)+' · '+prettyDay(day)));
  if(room['Verfügbar?']!=='Ja') output.append(element('p','Raum dauerhaft gesperrt.'));
  const list=element('ul',undefined,'entry-list');
  for(const event of entries) {
    const item=element('li');
    item.append(element('strong',event.lessonTitle || event.title),element('span',formatTime(event.start)+' – '+formatTime(event.end)+' · '+event.source));
    if(event.before || event.after) item.append(element('span','Aufbau '+minutes(event.before)+' Min. · Abbau '+minutes(event.after)+' Min.'));
    list.append(item);
  }
  output.append(entries.length ? list : element('p','Keine Belegungen.'));
  output.hidden=false;
  try {window.print();} finally {output.hidden=true;}
}
function initRoomUpdates() {
  byId('request-status').addEventListener('change',renderRequestPage);
  byId('room-print-day').value=currentClock().slice(0,10);
  byId('room-print-btn').addEventListener('click',printRoomDay);
  requestForm.addEventListener('submit',event=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(requestForm)),title=data.title.trim(),applicant=data.applicant.trim();
    run(async()=>{
      if(!title || !applicant || !data.start || !data.end || data.start>=data.end) throw new Error('Bitte Bezeichnung, Namen und gültigen Zeitraum eingeben.');
      const {data:response}=await sdk.addRow({tableName:'Feinplanung',rowData:{
        Raum:[data.room],Buchungsart:'Raumbuchung',Status:'Neu',
        'Name Antragssteller':applicant,'Dienstgrad / Amtsbezeichnung':data.rank.trim(),
        'Dienstliche E-Mail Adresse':data.email.trim(),'Telefonische Erreichbarkeit':data.phone.trim(),
        Ausbildungsbezeichnung:title,'Ergänzende Angaben':[data.description.trim(),writeRoomMeta({...data,title})].filter(Boolean).join('\n'),
        Beginn:dateForWrite(data.start),Ende:dateForWrite(data.end)
      }});
      const stored=(await rows('Feinplanung')).find(row=>row._id===response?.row?._id);
      await load();render();
      const saved=requests.find(item=>item.id===response?.row?._id);
      if(!stored || stored['Name Antragssteller']!==applicant || String(stored.Ausbildungsbezeichnung || '')!==title || !saved || saved.status!=='Neu' || saved.rooms.join()!==data.room || saved.start!==data.start || saved.end!==data.end || saved.name!==title
        || minutes(saved.before)!==minutes(data.before) || minutes(saved.after)!==minutes(data.after)) throw new Error('Raumanfrage konnte nicht bestätigt werden. Bitte Tabelle prüfen.');
      byId('request-status').value='Neu';requestForm.reset();renderRequestPage();status('Raumanfrage gespeichert.');
    });
  });
}

function roomReply(request) {
  const accepted=request.status==='Planung abgeschlossen';
  const roomLabel=id=>roomResource(id) ? roomName(roomResource(id)) : 'Raum nicht mehr in der Raumliste';
  const label=request.rooms.map(roomLabel).join(', ');
  const original=request.originalRooms.filter(id=>!request.rooms.includes(id)).map(roomLabel).join(', ');
  const range=request.start && request.end ? request.allDay
    ? prettyDay(request.start.slice(0,10))+' bis '+prettyDay(shiftDay(request.end.slice(0,10),-1))+' (ganztägig)'
    : formatTime(request.start)+' bis '+formatTime(request.end) : '';
  return [
    'Betreff: '+(accepted?'Raumbuchung bestätigt':'Raumanfrage abgelehnt')+' – '+request.name,
    '',
    'Guten Tag'+(request.details?.['Name Antragssteller']?' '+request.details['Name Antragssteller']:'')+',',
    '',
    'Ihre Raumanfrage „'+request.name+'“ wurde '+(accepted?'bestätigt.':'abgelehnt.'),
    '',
    label ? (accepted?'Gebuchter Raum: ':'Angefragter Raum: ')+label : '',
    range ? 'Zeitraum: '+range : '',
    accepted && original ? 'Ursprünglich angefragter Raum: '+original : '',
    accepted && (request.before || request.after) ? 'Puffer: '+minutes(request.before)+' Min. Aufbau, '+minutes(request.after)+' Min. Abbau' : '',
    '',
    'Mit freundlichen Grüßen'
  ].join('\n').replace(/\n{3,}/g,'\n\n');
}

function roomCalendarFile(request,now=new Date()) {
  if(request.status!=='Planung abgeschlossen' || !request.start || !request.end || request.start>=request.end || !request.rooms.length) return '';
  const escape=value=>String(value ?? '').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/([;,])/g,'\\$1');
  const roomsText=request.rooms.map(roomResource).filter(Boolean).map(roomName).join(', ');
  const stamp=value=>value.replace(/[-:]/g,'')+'00';
  const dateProperty=(key,value)=>request.allDay
    ? key+';VALUE=DATE:'+value.slice(0,10).replace(/-/g,'') : key+';TZID=Europe/Berlin:'+stamp(value);
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BwTable Raummanagement//Raumbuchung//DE','CALSCALE:GREGORIAN'];
  if(!request.allDay) lines.push('BEGIN:VTIMEZONE','TZID:Europe/Berlin',
    'BEGIN:DAYLIGHT','DTSTART:19960331T020000','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'TZOFFSETFROM:+0100','TZOFFSETTO:+0200','TZNAME:CEST','END:DAYLIGHT',
    'BEGIN:STANDARD','DTSTART:19961027T030000','RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'TZOFFSETFROM:+0200','TZOFFSETTO:+0100','TZNAME:CET','END:STANDARD','END:VTIMEZONE');
  lines.push('BEGIN:VEVENT','UID:'+escape(request.id)+'@raummanagement.bwtable',
    'DTSTAMP:'+now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z'),
    dateProperty('DTSTART',request.start),dateProperty('DTEND',request.end),
    'SUMMARY:'+escape(request.name),'LOCATION:'+escape(roomsText),'STATUS:CONFIRMED','END:VEVENT','END:VCALENDAR');
  const encoder=new TextEncoder();
  return lines.map(line=>{
    let text='',length=0;
    for(const char of line) {
      const bytes=encoder.encode(char).length;
      if(length+bytes>75) {text+='\r\n ';length=1;}
      text+=char;length+=bytes;
    }
    return text;
  }).join('\r\n')+'\r\n';
}
function appendRoomReply(content,request) {
  if(!['Planung abgeschlossen','Storniert'].includes(request.status)) return;
  const label=element('label',request.status==='Planung abgeschlossen'?'Buchungsbestätigung':'Rückmeldung zur Ablehnung');
  const text=element('textarea');text.setAttribute('rows','11');text.readOnly=true;text.value=roomReply(request);label.append(text);
  const output=element('output');output.setAttribute('role','status');
  const controls=element('div',undefined,'toolbar');
  controls.append(roomButton('Rückmeldung kopieren',async()=>{
    if(!adminOpen) return;
    try {await navigator.clipboard.writeText(text.value);output.textContent='Rückmeldung kopiert.';}
    catch {text.focus();text.select();output.textContent='Text markiert. Mit Strg+C oder Cmd+C kopieren.';}
  }));
  if(roomCalendarFile(request)) controls.append(roomButton('Outlook-Kalenderdatei herunterladen',()=>{
    if(!adminOpen) return;
    const calendar=roomCalendarFile(request);
    const url=URL.createObjectURL(new Blob([calendar],{type:'text/calendar;charset=utf-8'}));
    const link=element('a');link.href=url;
    const name=request.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim().slice(0,100);
    link.download=(name || 'Raumbuchung')+'.ics';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }));
  content.append(label,controls,output);
}
