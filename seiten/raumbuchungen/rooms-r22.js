'use strict';
const byId = id => document.getElementById(id);
const booking = byId('booking');
const roomBlock = byId('room-block');
const manage = byId('manage');
const capacity = byId('capacity');
const requestForm=byId('request-form');
let projects = [];
const week = byId('week');
let sdk, rooms = [], events = [], historyEvents = [], busy = false, ready = false, adminOpen = ['intern','raumpflege','raum-direkt-buchen','raumanfragen-verwalten','kapazitaet'].some(key=>globalThis.bwAccess?.has(key));
const roomAllowed=key=>globalThis.bwAccess?.has(key) ?? false;
const standardEquipment=['Beamer','Leinwand','Bildschirm','Videokonferenz','Whiteboard','Flipchart','Audioanlage','HDMI','USB-C','WLAN','LAN'];
schema.Feinplanung.Status[1]['64523']='Neu';
schema.Räume['Sperre beginn']=['Z5UW',{}];
schema.Räume['Sperre ende']=['6S7P',{}];
schema.Räume['IT-Ausstattung']=['568c',{}];
schema['IT-Ausstattung']={Seriennummer:['0000',{}],Gerät:['MhDU',{}],'Bezeichnung/Typ':['cU5o',{}]};
let roomDevices=null;
const blockPrefix = 'Raumsperre: ';
const dateValue = value => String(value ?? '').replace(' ', 'T').slice(0,16);
const overlap = (start, end, otherStart, otherEnd) => start < otherEnd && end > otherStart;

function status(message, error = false) {
  byId('message').textContent = message;
  byId('message').classList.toggle('error', error);
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text ?? '';
  if (className) node.className = className;
  return node;
}
function linkIds(value) {
  return (Array.isArray(value) ? value : value ? [value] : [])
    .map(item => typeof item === 'string' ? item : item?.row_id ?? item?._id ?? item?.id)
    .filter(Boolean);
}
async function rows(tableName) {
  const result = [];
  for (;;) {
    const {data} = await sdk.listRows({tableName, start:result.length, limit:100});
    if (!Array.isArray(data?.results)) throw new Error('Ungültige Tabellenantwort');
    for (const raw of data.results) {
      const row = {_id:raw._id,created:raw._ctime,creator:raw._creator,editor:raw._last_modifier,modified:raw._mtime ?? raw._last_modified ?? raw._last_modified_time};
      for (const [name,[key,options]] of Object.entries(schema[tableName])) {
        const value = raw[name] ?? raw[key];
        row[name] = typeof value === 'string' && Object.hasOwn(options,value) ? options[value] : value;
      }
      result.push(row);
    }
    if (data.results.length < 100) return result;
  }
}
function roomName(room) {
  return [room.RaumNr, room['Eindeutiger Name der Ressource']].filter(Boolean).join(' · ') || 'Raum ohne Bezeichnung';
}
function notes(room) {
  const value = room.Bemerkungen || '';
  const seatMatch = value.match(/\n\n\[Sitzplätze\]\n([1-9]\d*)$/);
  const content = seatMatch ? value.slice(0,seatMatch.index) : value;
  const marker = '\n\n[Raumtechnik]\n';
  const index = content.lastIndexOf(marker);
  const remarks = index < 0 ? content : content.slice(0,index);
  const equipment = index < 0 ? '' : content.slice(index+marker.length);
  return [remarks,equipment,seatMatch?.[1] ?? ''];
}
function matchesRoomCriteria(room, minimumSeats, equipment) {
  const [,technology,seats] = notes(room);
  const normalized = technology.toLocaleLowerCase('de');
  return (!minimumSeats || Number(seats) >= minimumSeats)
    && equipment.every(term => normalized.includes(term));
}

function linkedLabels(value) {
  return (Array.isArray(value) ? value : value ? [value] : [])
    .map(item=>typeof item==='object' ? item?.display_value ?? item?.name : item)
    .filter(item=>typeof item==='string' && item.trim()).join(' · ');
}
async function load() {
  const optional = name=>rows(name).catch(()=>null);
  const [resources,fine,bookings,devices] = await Promise.all([
    ...['Räume','Feinplanung'].map(async name=>{
      try {return await rows(name);} catch(error) {
        const code=error.response?.status ?? error.status;
        throw new Error('Tabelle '+name+' konnte nicht geladen werden'+(code?' (HTTP '+code+')':'')+'.');
      }
    }),
    optional('Buchungen'),roomAllowed('raumpflege')?optional('IT-Ausstattung'):null
  ]);
  roomDevices=devices;
  const bookingNames=new Map((bookings || []).map(row=>[row._id,row.Ausbildungsbezeichnung]));
  const resourceIds=new Set(resources.map(room=>room._id));
  const history=[];
  const table='Feinplanung';
  for(const row of fine) {
      if(row.Status==='Neu') continue;
      const start=projectDate(row.Beginn,false);
      const end=projectDate(row.Ende || row.Ende_berechnet,true);
      if(!start || !end || start>=end) continue;
      const info=readRoomMeta(row['Ergänzende Angaben']);
      const rawTitle=row.Ausbildungsbezeichnung;
      const title=(rawTitle && rawTitle!==row['Ausbildungs-ID'] && rawTitle!==row._id ? rawTitle : info.title)
        || row.Buchungsart || 'Belegung';
      const parent=linkIds(row.Buchungen)[0] || '';
      const roomIds=unique(linkIds(row.Raum));
      const moduleTitle=bookingNames.get(parent) || '';
      const lessonTitle=linkedLabels(row['Bezeichnung Unterrichte']);
      const cancelled=/^stor?niert$/i.test(row.Status ?? '');
      for(const room of roomIds.filter(id=>resourceIds.has(id))) history.push({
        id:row._id,room,start,end,title,table,dateOnly:dateValue(row.Beginn).length===10,before:info.before,after:info.after,notes:row['Ergänzende Angaben'],source:row.Buchungsart==='Raumbuchung' && !parent ? 'Raummanagement' : 'Feinplanung',parent,moduleTitle,lessonTitle,status:row.Status,cancelled,kind:row.Buchungsart,roomCount:roomIds.length,
        created:typeof row.created==='string' ? row.created : '',modified:typeof row.modified==='string' ? row.modified : ''
      });
  }
  rooms=resources.sort((a,b)=>roomName(a).localeCompare(roomName(b),'de',{numeric:true}));
  for(const room of rooms){
    const from=room['Sperre beginn'],to=room['Sperre ende'];
    if(!from || !to) continue;
    const start=projectDate(from,false),end=projectDate(to,true);
    if(!start || !end || start>=end) continue;
    history.push({id:room._id,room:room._id,start,end,title:blockPrefix+'Zeitraum',
      table:'Räume',source:'Raummanagement',status:'Gesperrt',dateOnly:dateValue(from).length===10});
  }
  historyEvents=history;
  events=history.filter(event=>!event.cancelled);
  requests=fine.filter(row=>row.Buchungsart==='Raumbuchung' && !linkIds(row.Buchungen).length &&
    !linkIds(row.Unterrichte).length && linkIds(row.Raum).length && !row.Ausbildungsbezeichnung?.startsWith(blockPrefix) &&
    ['Neu','Planung abgeschlossen','Storniert'].includes(row.Status)).map(row=>{
    const notes=row['Ergänzende Angaben'];
    const info=readRoomMeta(notes);
    return {id:row._id,name:row.Ausbildungsbezeichnung || info.title || 'Raumanfrage',status:row.Status,rooms:unique(linkIds(row.Raum)),
      before:info.before,after:info.after,originalRooms:adminOpen && Array.isArray(info.originalRooms)?info.originalRooms:[],
      allDay:dateValue(row.Beginn).length===10 && dateValue(row.Ende).length===10,
      details:roomAllowed('raumanfragen-verwalten')?{...row,AnfrageNr:row['Ausbildungs-ID'],Bemerkungen:notes}:null,
      start:projectDate(row.Beginn,false),end:projectDate(row.Ende,true),created:row.created || ''};
  }).sort((a,b)=>(a.start || '9999').localeCompare(b.start || '9999') || a.created.localeCompare(b.created));
  ready=true;
  snapshot=new Date();
}
function equipmentItems(value) {
  return [...new Set(value.split(/[,;\n]+/).map(item=>item.trim()).filter(Boolean))];
}
function fillManage() {
  const room=rooms.find(item=>item._id===manage.elements.room.value);
  if(!room || !adminOpen) return;
  const [remarks,equipment,seats]=notes(room);
  manage.elements.name.value=room['Eindeutiger Name der Ressource'] || '';
  manage.elements.number.value=room.RaumNr ?? '';
  const types=[...new Set([...Object.values(schema.Räume.Typ[1]),...rooms.map(item=>item.Typ).filter(Boolean)])];
  manage.elements.type.replaceChildren(new Option('Ohne Typ',''),...types.map(type=>new Option(type,type)));
  manage.elements.type.value=room.Typ||'';
  manage.elements.defects.value=room.Mängel||'';
  const selected=new Set(linkIds(room['IT-Ausstattung']));
  manage.elements.devices.replaceChildren(...(roomDevices||[]).map(device=>{
    const option=new Option([device['Bezeichnung/Typ'],device.Seriennummer].filter(Boolean).join(' · ')||'IT-Gerät',device._id);
    option.selected=selected.has(device._id);return option;
  }));
  manage.elements.devices.disabled=!roomDevices;
  byId('room-device-status').textContent=!roomDevices?'IT-Ausstattung konnte nicht gelesen werden.'
    :[...selected].some(id=>!roomDevices.some(device=>device._id===id))?'Weitere, hier nicht lesbare Verknüpfungen bleiben gespeichert.':'';
  manage.elements.available.value=room['Verfügbar?']==='Ja' ? 'Ja' : 'Nein';
  manage.elements.notes.value=remarks;
  manage.elements.seats.value=seats;
  const existing=equipmentItems(equipment);
  const known=new Map();
  for(const item of [...standardEquipment,...rooms.flatMap(row=>equipmentItems(notes(row)[1])),...existing]) known.set(item.toLocaleLowerCase('de'),item);
  const checked=new Set(existing.map(item=>item.toLocaleLowerCase('de')));
  const labels=[...known].sort((a,b)=>a[1].localeCompare(b[1],'de')).map(([key,item])=>{
    const label=element('label'),input=element('input');
    input.type='checkbox';input.name='tech';input.value=item;input.checked=checked.has(key);
    label.append(input,' '+item);return label;
  });
  byId('equipment-options').replaceChildren(...labels);
}
function renderBlocks() {
  const panel=byId('room-blocks');
  panel.replaceChildren();
  if(!adminOpen) return;
  const active=events.filter(event=>event.room===roomBlock.elements.room.value && isBlock(event) && event.end>currentClock()).sort(eventSort);
  panel.append(element('h3','Aktive und geplante Sperren'));
  if(!active.length) panel.append(element('p','Keine befristeten Sperren.','muted'));
  for(const block of active) {
    const item=element('div',undefined,'toolbar');
    item.append(element('span',block.title+' · '+formatTime(block.start)+' – '+formatTime(block.end)),
      roomButton('Sperre aufheben',()=>{
        if(!roomAllowed('raumpflege') || busy || !window.confirm('Diese befristete Sperre aufheben?')) return;
        run(async ()=>{
          const resourceLock=block.table==='Räume';
          await sdk.updateRow({tableName:block.table,rowId:block.id,rowData:resourceLock?
            {'Sperre beginn':null,'Sperre ende':null,'Verfügbar?':'Ja'}:{Status:'Storniert'}});
          await load();render();
          if(events.some(event=>event.id===block.id && event.table===block.table && isBlock(event))) throw new Error('Aufhebung konnte nicht bestätigt werden.');
          status('Befristete Sperre aufgehoben.');
        });
      }));
    panel.append(item);
  }
}
function updateFormState() {
  for(const form of [booking,capacity,manage,roomBlock,requestForm]) {
    form.querySelector('fieldset').disabled=busy || !ready || !rooms.length || (form!==requestForm && !adminOpen);
  }
}
const internalRoomPages=new Set(['anfragen','buchung','kapazitaet','verwaltung']);

function render() {
  for (const form of [booking,roomBlock,manage,capacity,requestForm]) {
    const select = form.elements.room;
    const previous = select.value;
    select.replaceChildren(...rooms.map(room => new Option(roomName(room)+(room['Verfügbar?']==='Ja'?'':' · gesperrt')+(room.Mängel?' · Mängel gemeldet':''),room._id)));
    if (rooms.some(room => room._id === previous)) select.value = previous;
  }
  fillManage();
  renderBlocks();
  renderRoomDashboard();
}
async function run(action,{feedback}={}) {
  if (busy) return;
  busy = true;
  updateFormState();
  byId('refresh').disabled = true;
  status('BwTable wird abgefragt …');
  if(feedback) feedback.textContent='BwTable wird abgefragt …';
  try {
    await action();
  } catch (error) {
    const code = error.response?.status ?? error.status;
    const message=code ? 'BwTable-Anfrage fehlgeschlagen (HTTP '+code+').' : error.message || 'BwTable-Anfrage fehlgeschlagen.';
    status(message,true);
    if(feedback) feedback.textContent=message;
  } finally {
    busy = false;
    byId('refresh').disabled = false;
    updateFormState();
  }
}
for(const form of [booking,roomBlock]) form.addEventListener('submit',event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form)),isBlock=form===roomBlock;
  if(busy || !ready || !roomAllowed(form===roomBlock?'raumpflege':'raum-direkt-buchen')) return;
  const feedback=isBlock ? byId('room-admin-output') : undefined;
  const tell=message=>{status(message,true);if(feedback) feedback.textContent=message;};
  if(!data.start || !data.end || (isBlock?data.start>data.end:data.start>=data.end)) {tell('Das Ende muss nach dem Beginn liegen.');return;}
  if(!isBlock && (!data.title.trim() || data.title.trim().startsWith(blockPrefix))) {tell('Bitte eine gültige Bezeichnung eingeben.');return;}
  const title=isBlock?blockPrefix+'Zeitraum':data.title.trim();
  const save=plan=>run(async()=>{
    await load();render();
    const room=roomResource(data.room);
    if(!room || room['Verfügbar?']!=='Ja') throw new Error('Dieser Raum ist derzeit gesperrt.');
    const [from,to]=occupiedTime(data);
    if(isBlock){
      const lockStart=data.start.slice(0,10),lockEnd=data.end.slice(0,10);
      if(events.some(event=>event.room===data.room && event.table==='Räume' && event.end>currentClock()))
        throw new Error('Der Raum hat bereits eine Sperre. Bitte diese zuerst aufheben.');
      await moveForRoomLock(data.room,lockStart+'T00:00',shiftDay(lockEnd,1)+'T00:00',plan);
      await sdk.updateRow({tableName:'Räume',rowId:data.room,rowData:{'Sperre beginn':lockStart,'Sperre ende':lockEnd}});
      await load();render();
      const saved=roomResource(data.room);
      if(dateValue(saved?.['Sperre beginn']).slice(0,10)!==lockStart || dateValue(saved?.['Sperre ende']).slice(0,10)!==lockEnd)
        throw new Error('Die Sperrzeiten konnten beim Rücklesen nicht bestätigt werden.');
      status('Raum zeitweise gesperrt.');feedback.textContent='Raum zeitweise gesperrt.';byId('room-swap-preview').replaceChildren();
      return;
    }
    else if(events.some(item=>item.room===data.room && overlapsRoomTime(from,to,item))) throw new Error('Der Raum ist im gewählten Zeitraum bereits belegt oder gesperrt.');
    const id=await writeStandalone({...data,title});
    await load();render();
    if(!events.some(item=>item.table==='Feinplanung' && item.id===id && item.room===data.room && item.title===title && item.start===data.start && item.end===data.end
      && minutes(item.before)===minutes(data.before) && minutes(item.after)===minutes(data.after))) throw new Error('Raumbuchung konnte beim Rücklesen nicht bestätigt werden. Bitte Feinplanung prüfen.');
    const message='Raumbuchung gespeichert.';
    status(message);
    if(feedback) {feedback.textContent=message;byId('room-swap-preview').replaceChildren();}
  },{feedback});
  if(isBlock) previewRoomLock(data.room,data.start.slice(0,10)+'T00:00',shiftDay(data.end.slice(0,10),1)+'T00:00',save);
  else save(null);
});
manage.addEventListener('submit',event=>{
  event.preventDefault();
  if(!roomAllowed('raumpflege') || busy) return;
  const formData=new FormData(manage),data=Object.fromEntries(formData),feedback=byId('room-admin-output');
  const equipment=formData.getAll('tech').join(', ');
  const devices=roomDevices?new Set(formData.getAll('devices')):null;
  const name=data.name.trim(),number=data.number.trim();
  if(!name) {feedback.textContent='Bitte eine Raumbezeichnung eingeben.';return;}
  const remarks=data.notes+(equipment?'\n\n[Raumtechnik]\n'+equipment:'')+(data.seats?'\n\n[Sitzplätze]\n'+data.seats:'');
  const updated={'Eindeutiger Name der Ressource':name,RaumNr:number,Typ:data.type||null,'Verfügbar?':data.available,Bemerkungen:remarks,Mängel:data.defects.trim()};
  const locking=data.available!=='Ja' && roomResource(data.room)?.['Verfügbar?']==='Ja';
  const from=currentClock().slice(0,10)+'T00:00',to='2999-12-31T23:59';
  const permanent=dateValue(roomResource(data.room)?.['Sperre ende']).slice(0,10)==='2999-12-31';
  if(data.available!=='Ja') Object.assign(updated,{'Sperre beginn':permanent ? dateValue(roomResource(data.room)['Sperre beginn']).slice(0,10) || from.slice(0,10) : from.slice(0,10),'Sperre ende':'2999-12-31'});
  else if(permanent) Object.assign(updated,{'Sperre beginn':null,'Sperre ende':null});
  const save=plan=>run(async()=>{
    if(locking) {await load();await moveForRoomLock(data.room,from,to,plan);}
    await sdk.updateRow({tableName:'Räume',rowId:data.room,rowData:updated});
    if(devices&&roomAllowed('raumpflege')){
      const [current,inventory]=await Promise.all([rows('Räume'),rows('IT-Ausstattung')]);
      const resource=current.find(room=>room._id===data.room);
      if(!resource)throw Error('Raum nicht mehr verfügbar.');
      const visible=new Set(inventory.map(device=>device._id));
      const linked=new Set(linkIds(resource['IT-Ausstattung']));
      if([...devices].some(id=>!visible.has(id)))throw Error('Ein IT-Gerät ist inzwischen nicht mehr lesbar.');
      for(const id of devices)if(!linked.has(id))
        await sdk.addLink({tableName:'Räume',rowId:data.room,linkColumnName:'IT-Ausstattung',otherRowId:id});
      for(const id of linked)if(visible.has(id)&&!devices.has(id))
        await sdk.deleteLink({tableName:'Räume',rowId:data.room,linkColumnName:'IT-Ausstattung',otherRowId:id});
      const saved=(await rows('Räume')).find(room=>room._id===data.room);
      if(!saved||[...visible].some(id=>linkIds(saved['IT-Ausstattung']).includes(id)!==devices.has(id)))
        throw Error('Die Verknüpfungen zur IT-Ausstattung konnten nicht bestätigt werden.');
    }
    await load();render();
    const saved=rooms.find(item=>item._id===data.room);
    if(!saved || Object.entries(updated).some(([key,value])=>(key.startsWith('Sperre ')?dateValue(saved[key]).slice(0,10):String(saved[key] ?? ''))!==(value ?? ''))) throw new Error('Raumdaten konnten nach dem Speichern nicht vollständig bestätigt werden.');
    status('Raumdaten gespeichert.');feedback.textContent='Raumdaten gespeichert.';
    byId('room-swap-preview').replaceChildren();
  },{feedback});
  if(locking) previewRoomLock(data.room,from,to,save);
  else save(null);
});
manage.elements.room.addEventListener('change',fillManage);
roomBlock.elements.room.addEventListener('change',renderBlocks);
for (const button of document.querySelectorAll('nav button')) button.addEventListener('click',() => {
  if(!adminOpen && internalRoomPages.has(button.dataset.view)) return;
  for (const item of document.querySelectorAll('nav button')) {
    item.removeAttribute('aria-current');
    byId(item.dataset.view).hidden = item !== button;
  }
  button.setAttribute('aria-current','page');
});
async function connect() {
  if (window.parent === window) {
    byId('connection').textContent = 'BwTable-HTML-Seite';
    status('Für den Datenzugriff das ZIP als eigene HTML-Seite in BwTable öffnen.');
    return;
  }
  await run(async () => {
    if (!sdk) {
      const client = new HTMLPageSDK();
      let timeout;
      try {
        await Promise.race([client.init(),new Promise((_,reject) => {
          timeout = setTimeout(() => reject(new Error('Keine Antwort bei der SDK-Initialisierung.')),8000);
        })]);
        sdk = client;
        void globalThis.bwCurrentUser?.(sdk);
      } catch(error) {globalThis.bwCurrentUserUnavailable?.();throw error;} finally {
        clearTimeout(timeout);
      }
    }
    await load();
    render();
    byId('connection').textContent = 'BwTable · SDK 1.0.2';
    status(rooms.length+' Räume geladen.');
  });
}
byId('refresh').addEventListener('click',connect);

function syncCapacityMode() {
  const mode = capacity.elements.mode.value;
  byId('project-field').hidden = mode !== 'project';
  byId('room-field').hidden = mode !== 'room';
  byId('room-criteria').hidden = mode === 'room';
  byId('capacity-dates').hidden = mode === 'project';
  capacity.elements.start.required = mode !== 'project';
  capacity.elements.project.required = mode === 'project';
  byId('capacity-result').replaceChildren();
}
function freeWindows(room, start, end) {
  const busyTimes = events.filter(event => event.room === room && overlapsRoomTime(start,end,event))
    .sort((a,b) => occupiedTime(a)[0].localeCompare(occupiedTime(b)[0]));
  const free = [];
  let cursor = start;
  for (const event of busyTimes) {
    const [from,to]=occupiedTime(event);
    if (cursor < from) free.push([cursor,from]);
    if (cursor < to) cursor=to;
  }
  if (cursor < end) free.push([cursor,end]);
  return free;
}
function projectDate(value,inclusiveEnd) {
  const date=dateValue(value);
  if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?$/.test(date) || Number.isNaN(+utcDay(date.slice(0,10)))) return '';
  if(date.length!==10) return date;
  return (inclusiveEnd ? shiftDay(date,1) : date)+'T00:00';
}
function formatTime(value) {
  const date=new Date(value.length===10 ? value+'T00:00:00Z' : value+'Z');
  return Number.isNaN(+date) ? value : date.toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'UTC'});
}
async function loadProjects() {
  projects = (await rows('Buchungen')).filter(row =>
    !/^stor?niert$/i.test(row.Status ?? '') && dateValue(row.Beginn).slice(0,10) > currentClock().slice(0,10)
    && projectDate(row.Ende,true) > projectDate(row.Beginn,false)
  ).sort((a,b) => dateValue(a.Beginn).localeCompare(dateValue(b.Beginn)));
  const select = capacity.elements.project;
  const previous = select.value;
  select.replaceChildren(new Option('Vorhaben wählen',''), ...projects.map(row =>
    new Option(dateValue(row.Beginn).slice(0,10)+' · '+(row.Ausbildungsbezeichnung || row['Buchungs-ID'] || 'Vorhaben'),row._id)));
  if (projects.some(row => row._id === previous)) select.value = previous;
}
capacity.addEventListener('change',syncCapacityMode);
function capacityBookingHit(roomId,start,end,label,projectName,criteria) {
  return roomButton(label,()=>{
    if(!roomAllowed('raum-direkt-buchen') || busy || !roomResource(roomId)) return;
    prefillBooking(roomId,start,end);
    if(projectName) booking.elements.title.value=projectName;
    const context=byId('capacity-booking-context');
    context.textContent=criteria;
    context.hidden=!criteria;
  },'capacity-hit');
}
capacity.addEventListener('submit', event => {
  event.preventDefault();
  if(!adminOpen) return;
  const input = capacity.elements;
  const mode = input.mode.value;
  const selectedRoom = input.room.value;
  const selectedProject = input.project.value;
  const minimumSeats = Number(input.minSeats.value);
  const equipment = input.equipment.value.toLocaleLowerCase('de').split(',').map(term => term.trim()).filter(Boolean);
  byId('capacity-result').replaceChildren();
  run(async () => {
    await load();
    render();
    let projectName='';
    let start=projectDate(input.start.value,false);
    let end=projectDate(input.end.value || input.start.value,true);
    if (mode === 'project') {
      await loadProjects();
      const project = projects.find(row => row._id === selectedProject);
      if (!project) throw new Error('Das gewählte Vorhaben ist nicht mehr verfügbar.');
      projectName=project.Ausbildungsbezeichnung || '';
      start = projectDate(project.Beginn,false);
      end = projectDate(project.Ende,true);
    }
    if (!start || !end || start >= end) throw new Error('Bitte einen Zeitraum mit Ende nach dem Beginn angeben.');
    const result = byId('capacity-result');
    result.append(element('h3',formatTime(start)+' bis '+formatTime(end)));
    if (mode === 'room') {
      const room = rooms.find(row => row._id === selectedRoom);
      const windows = room?.['Verfügbar?'] === 'Ja' ? freeWindows(selectedRoom,start,end) : [];
      result.append(element('p',room ? roomName(room) : 'Raum nicht verfügbar'));
      for (const [from,to] of windows) result.append(capacityBookingHit(selectedRoom,from,to,formatTime(from)+' bis '+formatTime(to),'',''));
      if (!windows.length) result.append(element('p','Keine freien Zeitfenster.'));
    } else {
      const available = rooms.filter(room => room['Verfügbar?'] === 'Ja'
        && matchesRoomCriteria(room,minimumSeats,equipment) && !events.some(event =>
        event.room === room._id && overlapsRoomTime(start,end,event)));
      const criteria=[minimumSeats?'Mindestens '+minimumSeats+' Sitzplätze':'', input.equipment.value.trim()].filter(Boolean).join(' · ');
      for (const room of available) {
        const [,technology,seats] = notes(room);
        result.append(capacityBookingHit(room._id,start,end,[roomName(room),seats && seats+' Sitzplätze',technology].filter(Boolean).join(' · '),projectName,criteria));
      }
      if (!available.length) result.append(element('p','Kein Raum erfüllt die Kriterien für den gesamten Zeitraum.'));
    }
    status('Verfügbarkeit geprüft.');
  });
});
syncCapacityMode();
capacity.elements.mode.addEventListener('change',() => {
  if (capacity.elements.mode.value !== 'project') return;
  run(async () => {
    await loadProjects();
    status(projects.length ? projects.length+' zukünftige Vorhaben geladen.' : 'Keine zukünftigen Vorhaben gefunden.');
  });
});

byId('room-admin').hidden=!roomAllowed('raumpflege');
byId('internal-dashboard').hidden=!adminOpen;
for(const tab of document.querySelectorAll('nav button')){
  const feature={anfragen:'raumanfragen-verwalten',buchung:'raum-direkt-buchen',kapazitaet:'kapazitaet',verwaltung:'raumpflege'}[tab.dataset.view];
  if(feature)tab.hidden=!roomAllowed(feature);
}
capacity.elements.start.value=currentClock().slice(0,10);
initRoomUpdates();
byId('series-preview').addEventListener('click',previewRoomSeries);
initRoomDashboard();
connect();
