'use strict';

let selectedRoom='', monthDay='', expandedWeek=null, expandedGroup='';
let requests=null, snapshot=null;
const roomStateLabels={free:'Frei',busy:'Belegt',closed:'Gesperrt'};
const dayFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'});
const berlinClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const currentClock=()=>berlinClock.format(new Date()).replace(' ','T');
const utcDay=day=>new Date(day+'T12:00:00Z');
function shiftDay(day,offset) {
  const date=utcDay(day);date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
}
const prettyDay=day=>dayFormat.format(utcDay(day));
const monday=day=>shiftDay(day,-((utcDay(day).getUTCDay()+6)%7));
const roomButton=(label,action,style)=>{
  const button=element('button',label,style);button.type='button';button.addEventListener('click',action);return button;
};
const eventSort=(a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title,'de');
const isBlock=event=>event.title.startsWith(blockPrefix);

function roomState(room,now=currentClock()) {
  if(room['Verfügbar?']!=='Ja') return 'closed';
  const active=events.filter(event=>event.room===room._id && overlapsRoomTime(now,shiftMinute(now,1),event));
  return active.some(isBlock) ? 'closed' : active.length ? 'busy' : 'free';
}

function visibleRoomEvents(room) {
  const sources=new Set([...document.querySelectorAll('[name="booking-source"]:checked')].map(input=>input.value));
  return events.filter(event=>event.room===room && (isBlock(event) || sources.has(event.source))).sort(eventSort);
}
function dayEvents(entries,day) {
  return entries.filter(event=>overlap(day+'T00:00',shiftDay(day,1)+'T00:00',event.start,event.end));
}
function eventGroupKey(event) {
  if(isBlock(event)) return event.table+':'+event.id;
  if(event.parent) return 'booking:'+event.parent;
  return 'title:'+event.title.toLocaleLowerCase('de').trim().replace(/\s+/g,' ');
}
function groupRoomEvents(entries) {
  const groups=new Map();
  for(const event of entries) {
    const key=eventGroupKey(event);
    if(!groups.has(key)) groups.set(key,{key,title:event.moduleTitle || event.title,entries:[]});
    const group=groups.get(key);
    if(event.moduleTitle) group.title=event.moduleTitle;
    group.entries.push(event);
  }
  return [...groups.values()];
}
function selectRoom(id,scroll=false) {
  if(!rooms.some(room=>room._id===id)) return;
  selectedRoom=id;monthDay=currentClock().slice(0,7)+'-01';expandedGroup='';
  byId('month-room').value=id;
  renderWeek();
  renderRoomMonth();
  if(scroll) {document.querySelector('[data-view="monatsplan"]').click();byId('monatsplan').scrollIntoView({block:'nearest'});}
}
function openBooking(room=selectedRoom) {
  const direct=roomAllowed('raum-direkt-buchen');
  if(!direct && !roomAllowed('anfragen'))return;
  const page=direct?'buchung':'antrag', form=direct?booking:requestForm;
  byId('capacity-booking-context').hidden=true;
  document.querySelector('[data-view="'+page+'"]').click();
  if(room) form.elements.room.value=room;
  form.elements.start.focus();
}
function renderRoomStatus() {
  const panel=byId('room-status');
  if(!ready) {panel.textContent='Raumstatus derzeit nicht verfügbar.';return;}
  const counts={free:0,busy:0,closed:0};
  const now=currentClock();
  const states=rooms.map(room=>{const state=roomState(room,now);counts[state]++;return {room,state};});
  if(adminOpen) {
    const statusCards=states.map(({room,state})=>{
      const card=roomButton('',()=>openRoomAdmin(room._id),'room-status-card room-'+state);
      card.append(element('strong',roomName(room)),element('span',roomStateLabels[state]));
      if(room.Mängel)card.append(element('small','Mängel: '+room.Mängel));
      return card;
    });
    panel.replaceChildren(...(statusCards.length ? statusCards : [element('p','Keine Räume vorhanden.')]));
  }
  const metrics=Object.entries(counts).map(([key,count])=>{
    const card=element('div',undefined,'metric room-'+key);
    card.append(element('strong',count),element('span',{free:'Jetzt frei',busy:'Gerade belegt',closed:'Gesperrt'}[key]));
    return card;
  });
  const requestCount=element('div',undefined,'metric');
  requestCount.append(element('strong',requests===null?'–':requests.filter(item=>item.status==='Neu').length),element('span','Offene Raumanfragen'));
  byId('room-metrics').replaceChildren(...metrics,requestCount);
  const free=states.filter(({state})=>state==='free').map(({room})=>roomButton(roomName(room),()=>selectRoom(room._id,true),'dashboard-row'));
  byId('room-free-list').replaceChildren(...(free.length ? free : [element('p','Aktuell kein Raum frei.','muted')]));
}

function renderRecent() {
  if(!adminOpen) {byId('room-request-list').replaceChildren();byId('room-recent-list').replaceChildren();return;}
  byId('snapshot').textContent=snapshot ? 'Datenstand '+snapshot.toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'})+' Uhr' : '';
  const requestList=byId('room-request-list');
  const upcoming=(requests || []).filter(item=>item.status==='Neu' && (!item.end || item.end>currentClock()));
  const actions=[
    ...upcoming.map(request=>({start:request.start,button:roomButton('Offene Anfrage · '+request.name+(request.start?' · '+formatTime(request.start):''),()=>openRoomRequest(request),'dashboard-row')})),
    ...affectedBookings().map(event=>({start:event.start,button:roomButton('Sperrkonflikt · '+event.title+' · '+roomName(roomResource(event.room)),()=>{
      selectRoom(event.room,true);showRoomDay(event.room,event.start.slice(0,10),[event]);
    },'dashboard-row')}))
  ].sort((a,b)=>(a.start || '9999').localeCompare(b.start || '9999')).slice(0,8);
  requestList.replaceChildren(...(actions.length ? actions.map(item=>item.button) : [element('p','Keine offenen Vorgänge.','muted')]));
  const changes=[...new Map(historyEvents.map(event=>[event.table+':'+event.id,event])).values()]
    .filter(event=>event.modified || event.created)
    .sort((a,b)=>(b.modified || b.created).localeCompare(a.modified || a.created)).slice(0,5);
  byId('room-recent-list').replaceChildren(...(changes.length ? changes.map(event=>{
    const item=roomButton('',()=>{
      selectRoom(event.room);
      showRoomDay(event.room,event.start.slice(0,10),[event]);
    },'dashboard-row');
    const stamp=event.modified || event.created;
    const action=event.cancelled ? 'Storniert' : event.created && stamp<=event.created ? 'Neu' : 'Geändert';
    item.append(element('strong',event.title),element('span',action+' · '+event.source+' · '+formatTime(dateValue(stamp)),'muted'));
    return item;
  }) : [element('p','Keine Zeitstempel für Buchungen verfügbar.','muted')]));
}

function weekEntriesForView(entries,mode) {
  if(mode!=='modules') return entries;
  const groups=new Map(), output=[];
  for(const event of entries) {
    if(event.source!=='Feinplanung' || !event.parent) {output.push(event);continue;}
    if(!groups.has(event.parent)) groups.set(event.parent,[]);
    groups.get(event.parent).push(event);
  }
  for(const group of groups.values()) {
    const sorted=[...group].sort(eventSort);
    const first=sorted[0];
    output.push({...first,title:first.moduleTitle || 'Modul',children:sorted,
      end:sorted.reduce((latest,event)=>event.end>latest?event.end:latest,first.end)});
  }
  return output;
}
const weekEventLabel=event=>event.children ? event.title : event.lessonTitle || event.title;
function weekLanes(entries,days) {
  const slots=days.map(day=>entries.filter(event=>dayEvents(event.children || [event],day).length)
    .sort((a,b)=>eventSort(dayEvents(a.children || [a],day)[0],dayEvents(b.children || [b],day)[0])));
  const segments=daySegments(slots,3,event=>event);
  return {bars:segments.map(({entry,...segment})=>({event:entry,...segment})),overflow:slots.map(list=>Math.max(0,list.length-3))};
}
function daySegments(slots,limit,key) {
  const segments=[];
  let prior=[];
  for(const [index,entries] of slots.entries()) {
    const current=[];
    for(const [lane,entry] of entries.slice(0,limit).entries()) {
      const existing=prior[lane];
      if(existing && key(existing.entry)===key(entry)) {
        existing.last=index;current[lane]=existing;
      } else {
        const segment={entry,lane,first:index,last:index};
        segments.push(segment);current[lane]=segment;
      }
    }
    prior=current;
  }
  return segments;
}
function shortEventTime(event) {
  if(event.dateOnly) return '';
  const from=event.start.slice(11),to=event.end.slice(11);
  return event.start.slice(0,10)===event.end.slice(0,10) ? from+'–'+to+' · ' : from+' → '+to+' · ';
}
function renderWeek() {
  if(!ready || !/^\d{4}-\d{2}-\d{2}$/.test(week.value)) return;
  const monthly=byId('room-timeline-period').value==='month';
  const first=monthly ? week.value.slice(0,7)+'-01' : monday(week.value),today=currentClock().slice(0,10);
  const end=utcDay(first);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
  const days=Array.from({length:monthly?end.getUTCDate():7},(_,index)=>shiftDay(first,index))
    .filter(day=>byId('show-weekend').checked || [1,2,3,4,5].includes(utcDay(day).getUTCDay()));
  byId('week-title').textContent=monthly?'Monatsbelegung':'Wochenbelegung';
  byId('calendar').setAttribute('aria-label',(monthly?'Monats':'Wochen')+'belegung aller Räume');
  byId('calendar-period').textContent=prettyDay(days[0])+' – '+prettyDay(days.at(-1));
  const grid=element('div',undefined,'week-grid'+(monthly?' compact-room-month':''));
  grid.style.setProperty('--days',days.length);
  const head=element('div',undefined,'week-grid-line week-grid-head');
  head.append(element('strong','Raum'));
  for(const day of days) head.append(bwMarkWeekStart(element('strong',new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'}).format(utcDay(day)),day===today?'is-today':''),day));
  grid.append(head);
  const search=byId('search').value.trim().toLocaleLowerCase('de');
  for(const room of rooms.filter(row=>(roomName(row)+' '+notes(row)[1]).toLocaleLowerCase('de').includes(search))) {
    const closed=room['Verfügbar?']!=='Ja';
    const row=element('div',undefined,'week-grid-line'+(closed?' week-closed':''));
    const name=roomButton(roomName(room),()=>selectRoom(room._id,true),'week-room');
    if(closed) name.append(element('small','Gesperrt','week-lock-label'));
    name.setAttribute('aria-pressed',String(room._id===selectedRoom));row.append(name);
    const entries=visibleRoomEvents(room._id);
    const view=weekEntriesForView(entries,byId('week-training-view').value);
    const {bars,overflow}=weekLanes(view,days);
    days.forEach((day,index)=>{
      const blocked=events.some(event=>event.room===room._id && isBlock(event) && dayEvents([event],day).length);
      const bg=element('div',undefined,'week-grid-bg'+(blocked?' week-temporary-lock':'')+(day===today?' is-today':'')+([0,6].includes(utcDay(day).getUTCDay())?' weekend':''));
      bg.style.gridColumn=String(index+2);row.append(bg);
      const matching=dayEvents(entries,day);
      const add=roomButton('+',()=>openBookingAssistant(room._id,day),'week-add'+(overflow[index]?' has-overflow':''));
      add.disabled=closed;
      add.style.gridColumn=String(index+2);add.setAttribute('aria-label','Termin hinzufügen · '+roomName(room)+' · '+prettyDay(day));row.append(add);
      if(overflow[index]) {
        const toggle=roomButton('+'+overflow[index],()=>{
          expandedWeek=expandedWeek?.room===room._id && expandedWeek.day===day ? null : {room:room._id,day};
          renderWeekDetails();
        },'week-more');
        toggle.style.gridColumn=String(index+2);toggle.setAttribute('aria-controls','week-detail');
        toggle.setAttribute('aria-label',matching.length+' Buchungen am '+prettyDay(day)+' anzeigen');
        toggle.dataset.room=room._id;toggle.dataset.day=day;row.append(toggle);
      }
    });
    for(const {event,lane,first,last} of bars) {
      const day=days[first];
      const related=event.children || [event];
      const label=event.children ? event.title+' · '+related.length+(related.length===1?' Unterricht':' Unterrichte')
        : shortEventTime(event)+weekEventLabel(event);
      const button=eventButton(monthly?'':label+(byId('show-source').checked?' · '+event.source:''),related,()=>showRoomDay(room._id,day,related,
        eventGroupKey(related[0])));
      if(monthly) button.setAttribute('aria-label',button.title);
      button.style.gridColumn=(first+2)+' / '+(last+3);button.style.gridRow=String(lane+1);row.append(button);
    }
    grid.append(row);
  }
  const target=byId('calendar'),left=target.scrollLeft;
  target.replaceChildren(grid);target.scrollLeft=left;renderWeekDetails();
}
function renderWeekDetails() {
  const output=byId('week-detail');
  for(const button of byId('calendar').querySelectorAll('.week-more')) {
    button.setAttribute('aria-expanded',String(button.dataset.room===expandedWeek?.room && button.dataset.day===expandedWeek?.day));
  }
  output.hidden=!expandedWeek;
  if(!expandedWeek) {output.replaceChildren();return;}
  const {room,day}=expandedWeek;
  const resource=rooms.find(item=>item._id===room);
  const entries=dayEvents(visibleRoomEvents(room),day);
  if(!resource || !entries.length) {expandedWeek=null;renderWeekDetails();return;}
  output.replaceChildren(element('h3',roomName(resource)+' · '+prettyDay(day)),eventDetailsList(entries),roomButton('Freie Zeitfenster prüfen',()=>openBookingAssistant(room,day)));
}
function eventButton(title,entries,action) {
  const [event]=entries;
  const button=roomButton(title,action,'room-event '+(isBlock(event)?'blocked':event.source==='Raummanagement'?'source-plan':''));
  button.title=entries.map(row=>row.title+' · '+row.source+' · '+formatTime(row.start)+' – '+formatTime(row.end)).join('\n');
  return button;
}
function eventDetailsList(entries) {
  const list=element('ul',undefined,'entry-list');
  for(const event of entries) {
    const item=element('li');
    const heading=event.lessonTitle || event.title;
    item.append(element('strong',heading),element('span',formatTime(event.start)+' – '+formatTime(event.end)+' · '+event.source
      +((event.before || event.after)?' · Puffer '+minutes(event.before)+' / '+minutes(event.after)+' Min.':'')+(event.status?' · '+event.status:''),'muted'));
    if(event.moduleTitle && event.moduleTitle!==heading) item.append(element('span','Modul · '+event.moduleTitle,'muted'));
    if(roomAllowed('raum-direkt-buchen') && directBooking(event)) item.append(roomButton('Buchung bearbeiten',()=>openBookingEditor(event)));
    list.append(item);
  }
  return list;
}
function showRoomDay(room,day,entries=dayEvents(visibleRoomEvents(room),day),groupKey='') {
  const resource=rooms.find(item=>item._id===room);
  if(!resource) return;
  const dialog=byId('room-day-dialog'),content=byId('room-day-content');
  byId('room-day-title').textContent=roomName(resource)+' · '+prettyDay(day);
  const sections=groupRoomEvents(entries).map(group=>{
    if(group.entries.length===1) return eventDetailsList(group.entries);
    const details=element('details');details.open=group.key===groupKey || expandedGroup===group.key;
    details.setAttribute('name','room-booking-group');
    details.append(element('summary',group.title+' · '+group.entries.length+' Einträge'),eventDetailsList(group.entries));
    details.addEventListener('toggle',()=>{
      if(!details.open) {if(expandedGroup===group.key) expandedGroup='';return;}
      expandedGroup=group.key;
      for(const sibling of content.querySelectorAll('details[open]')) if(sibling!==details) sibling.open=false;
    });
    return details;
  });
  content.replaceChildren(...sections,roomButton('Freie Zeitfenster prüfen',()=>openBookingAssistant(room,day)));
  if(!dialog.open) dialog.showModal();
}
function monthSegments(slots) {
  const segments=[], counted=slots.map(()=>0);
  let prior=new Map();
  for(const [day,groups] of slots.entries()) {
    const current=new Map();
    for(const group of groups) {
      let segment=prior.get(group.key);
      if(segment && (group.key.startsWith('booking:') || segment.entry.entries.some(item=>group.entries.includes(item)))) {
        segment.last=day;
        segment.entry.entries=unique([...segment.entry.entries,...group.entries]);
      } else {
        segment={entry:{...group},first:day,last:day};
        segments.push(segment);
      }
      current.set(group.key,segment);
    }
    prior=current;
  }
  const lanes=[new Set(),new Set()],shown=[];
  segments.sort((a,b)=>(b.last-b.first)-(a.last-a.first) || a.first-b.first || eventSort(a.entry.entries[0],b.entry.entries[0]));
  for(const segment of segments) {
    const days=Array.from({length:segment.last-segment.first+1},(_,index)=>segment.first+index);
    const lane=lanes.findIndex(used=>days.every(day=>!used.has(day)));
    if(lane<0) continue;
    for(const day of days) {lanes[lane].add(day);counted[day]++;}
    shown.push({...segment,lane});
  }
  return {segments:shown,overflow:slots.map((items,index)=>items.length-counted[index])};
}
function renderRoomMonth() {
  const output=byId('month-calendar');
  output.replaceChildren();
  byId('book-selected').textContent=adminOpen?'Raum buchen':'Raumbuchung beantragen';
  byId('book-selected').disabled=!ready || !selectedRoom || rooms.find(room=>room._id===selectedRoom)?.['Verfügbar?']!=='Ja';
  if(!ready || !selectedRoom) {output.append(element('p','Kein Raum ausgewählt.'));return;}
  const month=monthDay.slice(0,7), today=currentClock().slice(0,10);
  const calendar=element('div',undefined,'month-grid');
  byId('month-label').textContent=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(utcDay(monthDay));
  for(const name of ['Mo','Di','Mi','Do','Fr','Sa','So']) calendar.append(element('div',name,'month-weekday'));
  const entries=visibleRoomEvents(selectedRoom),first=monday(monthDay);
  for(let offset=0;offset<42;offset+=7) {
    const days=Array.from({length:7},(_,i)=>shiftDay(first,offset+i));
    if(days[0].slice(0,7)>month) break;
    const band=element('div',undefined,'month-band');
    const slots=days.map(day=>day.slice(0,7)===month ? groupRoomEvents(dayEvents(entries,day)) : []);
    const {segments,overflow}=monthSegments(slots);
    days.forEach((day,index)=>{
      const outside=day.slice(0,7)!==month;
      const tile=element('div',undefined,'month-day'+(outside?' outside':'')+(day===today?' is-today':''));
      tile.style.gridColumn=String(index+1);
      tile.append(element('strong',String(Number(day.slice(8)))));band.append(bwMarkWeekStart(tile,day));
      if(overflow[index]>0) {
        const more=roomButton('+'+overflow[index]+' weitere',()=>{
          expandedGroup='';showRoomDay(selectedRoom,day,dayEvents(entries,day));
        },'month-more');
        more.style.gridColumn=String(index+1);more.style.gridRow='4';band.append(more);
      }
    });
    for(const {entry:group,lane,first,last} of segments) {
      const label=group.title+(byId('show-source').checked?' · '+unique(group.entries.map(event=>event.source)).join(' / '):'')
        +(group.entries.length>1?' ▸ '+group.entries.length:'');
      const button=eventButton(label,group.entries,()=>{
        expandedGroup='';showRoomDay(selectedRoom,days[first],group.entries,group.key);
      });
      button.style.gridColumn=(first+1)+' / '+(last+2);button.style.gridRow=String(lane+2);
      band.append(button);
    }
    calendar.append(band);
  }
  const scroll=element('div',undefined,'month-scroll');scroll.append(calendar);output.append(scroll);
}
function renderRoomDashboard() {
  if(!rooms.some(room=>room._id===selectedRoom)) selectedRoom=rooms[0]?._id || '';
  const picker=byId('month-room');
  picker.replaceChildren(...rooms.map(room=>new Option(roomName(room),room._id)));
  picker.value=selectedRoom;
  renderRoomStatus();renderRecent();renderWeek();renderRoomMonth();renderRequestPage();
}
function initRoomDashboard() {
  week.value=currentClock().slice(0,10);
  monthDay=week.value.slice(0,7)+'-01';
  const navigateWeek=offset=>{
    const current=week.value || currentClock().slice(0,10);
    if(offset && byId('room-timeline-period').value==='month'){
      const date=utcDay(current.slice(0,7)+'-01');date.setUTCMonth(date.getUTCMonth()+offset);
      week.value=date.toISOString().slice(0,10);
    }else week.value=offset?shiftDay(current,offset*7):currentClock().slice(0,10);
    expandedWeek=null;renderWeek();
  };
  const navigateMonth=offset=>{
    const date=utcDay(monthDay);date.setUTCMonth(date.getUTCMonth()+offset);
    monthDay=offset ? date.toISOString().slice(0,10) : currentClock().slice(0,7)+'-01';
    expandedGroup='';renderRoomMonth();
  };
  for(const [name,offset] of [['prev',-1],['current',0],['next',1]]) {
    byId('week-'+name).addEventListener('click',()=>navigateWeek(offset));
    byId('month-'+name).addEventListener('click',()=>navigateMonth(offset));
  }
  byId('room-timeline-period').addEventListener('change',()=>{expandedWeek=null;renderWeek();});
  week.addEventListener('change',()=>{expandedWeek=null;renderWeek();});
  byId('month-room').addEventListener('change',event=>selectRoom(event.target.value));
  byId('book-selected').addEventListener('click',()=>openBooking());
  byId('search').addEventListener('input',()=>{expandedWeek=null;renderWeek();});
  for(const input of document.querySelectorAll('[name="booking-source"]')) input.addEventListener('change',()=>{renderWeek();renderRoomMonth();});
  byId('show-weekend').addEventListener('change',()=>{expandedWeek=null;renderWeek();});
  byId('week-training-view').addEventListener('change',()=>{expandedWeek=null;renderWeek();});
  byId('show-source').addEventListener('change',()=>{renderWeek();renderRoomMonth();});
  let lastDay=week.value;
  setInterval(()=>{
    if(!ready) return;
    const today=currentClock().slice(0,10);
    renderRoomStatus();
    if(today!==lastDay) {lastDay=today;renderWeek();renderRoomMonth();}
  },15000);
}
