'use strict';

Object.assign(schema.Buchungen,{
  'Buchungs-ID':['teQH',{}],Gruppierung:['ayU6',{}],
  Buchungsart:['k4Q5',{'136703':'Unterrichtsbuchung','493399':'Modulbuchung'}],
  Anmeldeschluss:['bikZ',{}],Unterrichtsplan:['FqvB',{}],
  'freie Plätze':['vt9i',{}], 'Max Teilnehmer':['4xpi',{}],
  'angemeldete Teilnehmer':['p3Xk',{}], Anfragen_Ausbildungen:['XVn9',{}],
  buchbar:['8Hmy',{'406365':'Buchbar','70688':'Nicht mehr buchbar','257609':'Nicht öffentlich'}]
});
Object.assign(schema.Feinplanung,{
  'Bezeichnung Unterrichte':['Wc4a',{}],
  'Ausbildungs-ID':['ZLL9',{}],Ende_berechnet:['APge',{}],Ausbilder:['UK7f',{}],
  Buchungsart:['8sKP',{'393879':'Raumbuchung','512417':'Planung','407540':'Zur Steuerung','196932':'Unterrichtsbuchung','468687':'Modulbuchung'}]
});
const modules = () => rows('Buchungen');
const seatNumber = value => (typeof value === 'number' || (typeof value === 'string' && value.trim()))
    && Number.isFinite(Number(value)) ? Number(value) : null;
function freeTrainingPlaces(booking, records = tables[requestTable] && rows(requestTable)) {
  if (booking && records) {
    const adjusted = writablePlaces(booking,records);
    if (adjusted !== null) return adjusted;
  }
  const free = seatNumber(booking?.['freie Plätze']);
  if (free !== null) return Math.max(0,free);
  const capacity = seatNumber(booking?.['Max Teilnehmer']);
  if (capacity === null) return null;
  if (capacity <= 0) return 0;
  const enrolled = seatNumber(booking['angemeldete Teilnehmer']) ?? (
    Array.isArray(booking.Teilnehmer) && Array.isArray(booking.Anfragen_Ausbildungen)
      ? ids(booking.Teilnehmer).length + ids(booking.Anfragen_Ausbildungen).length : null);
  return enrolled === null ? null : Math.max(0,capacity-enrolled);
}
const lessons = () => rows('Feinplanung').filter(row => row.Buchungsart !== 'Raumbuchung'
  && (ids(row.Unterrichte).length || ids(row.Buchungen).length || row['Ausbildungs-ID']));
const eventName = (row,lesson) => lesson
  ? trainingLessonName(row)
  : row.Ausbildungsbezeichnung || labels(row.Module,'Module').join(' · ') || title(row);
const participantNames = row => labels(row.Teilnehmer,'2Kp Personal','Name');
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
const advance = (day,offset) => {
  const date = new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
};

detailsFor = booking => {
  const direct = new Set(ids(booking.Feinplanung));
  const reference = String(booking['Buchungs-ID'] ?? '').trim();
  const group = String(booking.Gruppierung ?? '').trim();
  const computed = booking.Buchungsart && group ? booking.Buchungsart+'-'+group : '';
  return sorted(lessons().filter(row => {
    if (direct.has(row._id) || ids(row.Buchungen).includes(booking._id)) return true;
    if (ids(row.Buchungen).length) return false;
    const match = String(row['Ausbildungs-ID'] ?? '').trim().match(/^(.*)-\d+$/);
    if (!match) return false;
    const parent = match[1];
    if (reference || computed) return parent === reference || parent === computed;
    return !!group && parent.endsWith('-'+group)
      && modules().filter(item => String(item.Gruppierung ?? '').trim() === group).length === 1;
  }));
};

function documentLinks(target,row) {
  for (const file of items(row.Unterrichtsplan)) {
    if (typeof file?.url !== 'string' || !file.url.trim()) continue;
    try {
      const url = new URL(file.url,location.href);
      if (!['http:','https:'].includes(url.protocol)) continue;
      const link = node('a',file.name || 'Unterrichtsplan herunterladen');
      link.href = url.href;
      link.download = file.name || '';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      target.append(link);
    } catch {}
  }
}
function planning(row) {
  const entries = detailsFor(row).filter(item => !cancelled(item));
  const missingRooms = entries.filter(item => !ids(item.Raum).length).length;
  const missingTeachers = entries.filter(item => !ids(item.Ausbilder).length).length;
  return {entries,missingRooms,missingTeachers,incomplete:!entries.length || !!(missingRooms || missingTeachers)
    || entries.some(item => !interval(item))};
}
function interval(row) {
  const stamp = value => {
    const match = String(value ?? '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    return match && validDate(match[1]) ? match[1]+'T'+match[2] : '';
  };
  const start = stamp(row.Beginn);
  const end = stamp(row.Ende || row.Ende_berechnet);
  return start && end > start ? [start,end] : null;
}
function conflicts(row,field,subset = ids(row[field])) {
  const range = interval(row);
  if (!range || cancelled(row) || !subset.length) return [];
  const candidates = field === 'Teilnehmer' ? lessons() : rows('Feinplanung');
  return candidates.filter(other => {
    if (other._id === row._id || cancelled(other)) return false;
    const otherRange = interval(other);
    return otherRange && range[0] < otherRange[1] && otherRange[0] < range[1]
      && ids(other[field]).some(id => subset.includes(id));
  });
}
function appendModuleRequirements(panel,row){
  const lessons=ids(row.Unterrichte);
  const linked=new Set(ids(row.Module));
  for(const id of lessons)for(const moduleId of ids(byRow('Unterricht',id)?.['BAZ Module']))linked.add(moduleId);
  for(const module of rows('Module')){
    if(!linked.has(module._id)&&!ids(module.Unterricht_Link).some(id=>lessons.includes(id)))continue;
    const sections=['Voraussetzungen','Beschreibung'].filter(field=>module[field]);
    if(!sections.length)continue;
    const details=node('details');details.append(node('summary',module.Bezeichnung||'Modul'));
    for(const field of sections)details.append(node('h4',field),node('p',String(module[field]?.text??module[field])));
    panel.append(details);
  }
}

function eventDetails(row,lesson) {
  if(!internalView) return externalEventDetails(row,lesson);
  const panel = node('article',null,'entry');
  panel.append(node('h3',eventName(row,lesson)));
  const entry = (label,value) => panel.append(node('p',label+' · '+(value || '—')));
  entry('Status',row.Status);
  entry('Beginn',time(row.Beginn));
  entry('Ende',time(row.Ende || row.Ende_berechnet));
  entry(lesson ? 'Ausbildungs-ID' : 'Buchungs-ID',row[lesson ? 'Ausbildungs-ID' : 'Buchungs-ID']);
  if (lesson) {
    entry('Raum',labels(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', '));
    entry('Ausbilder',labels(row.Ausbilder,'2Kp Personal','Name').join(', '));
    for (const [field,label] of [['Raum','Raumkonflikt'],['Ausbilder','Ausbilderkonflikt']]) {
      const matches = conflicts(row,field);
      if (matches.length) panel.append(node('p',label+' · '+matches.map(item=>eventName(item,true)+' ('+period(item)+')').join(', '),'error'));
    }
    const parents = modules().filter(module => detailsFor(module).includes(row));
    if (parents.length === 1) {
      const parent = node('button','Zum Modul: '+eventName(parents[0],false));
      parent.addEventListener('click',()=>openEvent(parents[0],false));
      panel.append(parent);
    } else panel.append(node('p','Modulzuordnung prüfen','error'));
    if (validDate(dateKey(row.Beginn))) {
      const jump = node('button','Im Zeitstrahl anzeigen');
      jump.addEventListener('click',()=>{
        get('event-dialog').close();
        document.querySelector('[data-page="timeline"]').click();
        drawTimeline.jump(dateKey(row.Beginn));
      });
      panel.append(jump);
    }
  } else {
    entry('Module',labels(row.Module,'Module').join(', '));
    entry('Anmeldeschluss',time(row.Anmeldeschluss));
    entry('Buchbarkeit',row.buchbar);
  }
  appendModuleRequirements(panel,row);
  entry('Teilnehmer',participantNames(row).join(', '));
  if(row['Teilnehmer extern'] && (trainingPermission('buchung-teilnehmer-extern') || trainingPermission('feinplanung-teilnehmer')))
    entry('Nicht angelegte Teilnehmer',row['Teilnehmer extern']);
  const notes=finePublicNotes(row['Ergänzende Angaben']);
  if(notes) entry('Angaben',notes);
  documentLinks(panel,row);
  if(!lesson)appendDirectEnrollment(panel,row);
  appendTrainingRequest(panel,row,lesson);
  appendParticipantPrint(panel,row,lesson);
  if (!lesson) {
    appendTrainingRequest(panel,row,false,true);
    appendRequestManagement(panel,row);
  }
  return panel;
}
let eventOpenRequest=0;
function openEvent(row,lesson) {
  const request=++eventOpenRequest;
  const generation=audienceGeneration;
  const required=['Feinplanung','Unterricht','2Kp Personal'];
  if(internalView) {
    required.push('Räume',requestTable);
    if(waitlistEnabled()) required.push(waitTable);
  }
  if(window.parent!==window && required.some(name=>!tables[name])) {
    const dialog=get('event-dialog');
    get('event-content').replaceChildren(node('p','Ausbildungsdetails werden geladen …'));
    if(!dialog.open) dialog.showModal();
    return ensureTrainingTables(required).then(()=>{
      if(request!==eventOpenRequest || generation!==audienceGeneration || !dialog.open) return;
      const latest=byRow(lesson ? 'Feinplanung' : 'Buchungen',row._id) || row;
      renderTrainingEvent(latest,lesson);
      showTrainingLoadErrors();
    });
  }
  renderTrainingEvent(row,lesson);
}

function renderTrainingEvent(row,lesson) {
  if((hasTrainingFilter || !internalView) && !(lesson ? calendarBookings().some(booking=>calendarChildren(booking).some(item=>item._id===row._id)) : hasTrainingFilter ? trainingVisible(row) : isExternalBooking(row) || isCalendarPlanningModule(row) || externalPlanningVisible(row))) {
    if(get('event-dialog').open) get('event-dialog').close();
    return;
  }
  const content = get('event-content');
  content.replaceChildren(eventDetails(row,lesson));
  if(internalView)appendTrainingEditor(content,row.Bearbeiter);
  if (!lesson) {
    if(fineAccess() && fineBookingRows().some(booking=>booking._id===row._id)) content.append(fineButton('Feinplanung öffnen',()=>jumpToFineBooking(row._id)));
    const children = detailsFor(row).filter(item=>internalView || (!cancelled(item) && item.Status==='Planung abgeschlossen'));
    const section = node('section',null,'event-lessons');
    section.append(node('h2','Unterrichte'));
    if(internalView) section.append(node('p','Konfliktprüfung anhand der erfassten Zeiten in Feinplanung.'));
    for (const entry of children) section.append(eventDetails(entry,true));
    if (!children.length) section.append(node('p','Keine zugehörigen Unterrichte gefunden.'));
    content.append(section);
  }
  if (!get('event-dialog').open) get('event-dialog').showModal();
}

function options(id,values) {
  const select = get(id);
  const previous = select.value;
  select.replaceChildren(new Option('Alle',''), ...distinct(values).sort((a,b)=>a.localeCompare(b,'de')).map(value=>new Option(value,value)));
  select.value = [...select.options].some(option=>option.value===previous) ? previous : '';
}
const hiddenBookingStatuses = new Set(['Storniert']);
const hiddenModules = new Set();
const moduleNamesFor = row => {
  const names = labels(row.Module,'Module').sort((a,b)=>a.localeCompare(b,'de'));
  return names.length ? names : ['Ohne Modulzuordnung'];
};
function renderModuleFilter(bookings) {
  const panel = get('booking-modules');
  const names = distinct(bookings.flatMap(moduleNamesFor)).sort((a,b)=>a.localeCompare(b,'de'));
  const key = JSON.stringify(names);
  if (panel.dataset.values === key) return;
  panel.dataset.values = key;
  panel.replaceChildren(...names.map(name=>{
    const label = node('label');
    const checkbox = node('input');
    checkbox.type = 'checkbox';
    checkbox.checked = !hiddenModules.has(name);
    checkbox.addEventListener('change',()=>{
      if (checkbox.checked) hiddenModules.delete(name);
      else hiddenModules.add(name);
      renderBookings();
    });
    label.append(checkbox,' '+name);
    return label;
  }));
}
renderBookings = () => {
  const showPlanning=trainingPermission('kommende-planung-anzeigen');
  get('booking-hide-planning-field').hidden=!showPlanning;
  const bookings=displayedBookings().filter(row=>row.Buchungsart!=='Planung' || showPlanning);
  renderModuleFilter(bookings);
  const statusPanel = get('booking-status');
  const statuses = distinct(bookings.map(row=>row.Status || 'Status offen').filter(status=>trainingNormalize(status)!=='planen')).sort((a,b)=>a.localeCompare(b,'de'));
  if (JSON.stringify(statuses) !== statusPanel.dataset.values) {
    statusPanel.dataset.values = JSON.stringify(statuses);
    statusPanel.replaceChildren(...statuses.map(status=>{
      const label = node('label');
      const checkbox = node('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !hiddenBookingStatuses.has(status);
      checkbox.addEventListener('change',()=>{
        if (checkbox.checked) hiddenBookingStatuses.delete(status);
        else hiddenBookingStatuses.add(status);
        renderBookings();
      });
      label.append(checkbox,' '+status);
      return label;
    }));
  }
  options('booking-available',bookings.map(row=>row.buchbar));
  const query = get('booking-search').value.trim().toLocaleLowerCase('de');
  const available = get('booking-available').value;
  const deadline = get('booking-deadline').value;
  const hideFull = get('booking-hide-full').checked;
  const changesOnly = get('booking-changes-only').checked;
  const sort = get('booking-sort').value;
  const currentDay = today();
  const preset = get('booking-preset').value;
  const monday = advance(currentDay,-((new Date(currentDay+'T12:00:00Z').getUTCDay()+6)%7));
  const future = bookings.filter(row => {
    const start = dateKey(row.Beginn);
    const end = dateKey(row.Ende || row.Beginn);
    const closing = dateKey(row.Anmeldeschluss);
    const category = !validDate(closing) ? 'missing' : closing < currentDay ? 'past' : 'open';
    return validDate(start) && validDate(end) && end >= currentDay
      && (!get('booking-hide-planning').checked || row.Buchungsart!=='Planung')
      && (!changesOnly || bookingChanges.has(row._id))
      && (!hideFull || freeTrainingPlaces(row) !== 0)
      && !hiddenBookingStatuses.has(row.Status || 'Status offen') && (!available || row.buchbar === available)
      && moduleNamesFor(row).some(name=>!hiddenModules.has(name))
      && (!deadline || deadline === category)
      && (preset !== 'open' || (!cancelled(row) && row.buchbar === 'Buchbar' && freeTrainingPlaces(row) !== 0 && category === 'open'))
      && (preset !== 'week' || start < advance(monday,7))
      && (preset !== 'incomplete' || planning(row).incomplete)
      && [eventName(row,false),...labels(row.Module,'Module')].join(' ').toLocaleLowerCase('de').includes(query);
  });
  const key = row => sort === 'module' ? moduleNamesFor(row).join(' · ')
    : sort === 'name' ? eventName(row,false) : sort === 'deadline' ? dateKey(row.Anmeldeschluss) || '9999' : dateKey(row.Beginn);
  future.sort((a,b)=>key(a).localeCompare(key(b),'de'));
  const blocks = new Map();
  for (const row of future) {
    const card = node('button',null,'card module-card');
    card.type = 'button';
    card.setAttribute('aria-haspopup','dialog');
    const badge = node('span',row.Status || 'Status offen','training-status');
    badge.dataset.status = row.Status ?? '';
    card.dataset.status = badge.dataset.status;
    const free = freeTrainingPlaces(row);
    card.append(node('strong',eventName(row,false)),badge,
      node('span','Freie Plätze · '+(free ?? 'Unbekannt'),free === 0 ? 'training-seats full' : 'training-seats'),
      node('span',period(row),'meta'),node('span','Anmeldeschluss · '+(time(row.Anmeldeschluss) || 'Nicht hinterlegt'),'meta'));
    if(items(row.Unterrichtsplan).some(file=>file?.url)) card.append(node('span','Unterrichtsplan verfügbar','meta'));
    if (!internalView) card.append(node('span',row.buchbar,'meta'));
    if (bookingChanges.has(row._id)) card.append(node('span',bookingChanges.get(row._id),'training-change'));
    card.append(node('span',moduleNamesFor(row).join(' · '),'meta'));
    if(internalView) {
      const plan = planning(row);
      const enrolled = new Set([...ids(row.Teilnehmer),...plan.entries.flatMap(item=>ids(item.Teilnehmer))]);
      card.append(node('span',plan.entries.length+' Unterrichte · '+enrolled.size+' Teilnehmer','meta'));
      const warnings = [
        !plan.entries.length && 'Keine Unterrichte hinterlegt',
        plan.missingRooms && plan.missingRooms+' ohne Raum',
        plan.missingTeachers && plan.missingTeachers+' ohne Ausbilder',
        plan.entries.some(item=>!interval(item)) && 'Unterrichtszeiten unvollständig',
        dateKey(row.Anmeldeschluss) === advance(currentDay,1) && 'Anmeldeschluss morgen'
      ].filter(Boolean);
      if (warnings.length) card.append(node('span',warnings.join(' · '),'plan-warning'));
    }
    card.addEventListener('click',()=>openEvent(row,false));
    const grouping = get('booking-group').value;
    const group = grouping === 'month' ? monthLabel(dateKey(row.Beginn))
      : grouping === 'module' ? moduleNamesFor(row).join(' · ')
      : grouping === 'status' ? row.Status || 'Status offen' : '';
    if (!blocks.has(group)) {
      const section = node('section',null,'training-block');
      const grid = node('div',null,'grid');
      if (group) section.append(node('h3',group));
      else section.classList.remove('training-block');
      section.append(grid);
      blocks.set(group,{section,grid,key:grouping === 'month' ? dateKey(row.Beginn).slice(0,7) : group});
    }
    blocks.get(group).grid.append(card);
  }
  get('bookings').replaceChildren(...(blocks.size ? [...blocks.values()].sort((a,b)=>a.key.localeCompare(b.key,'de')).map(block=>block.section) : [node('p','Keine passenden Ausbildungen gefunden.')]));
};

function monthLabel(day) {
  return new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'));
}
function monthCalendar() {
  const controls=get('timeline-controls'), caption=node('strong');
  let anchor=today(), expanded='';
  const kind=node('select');
  kind.append(new Option('Monat','module'),new Option('Woche','week'));
  kind.setAttribute('aria-label','Kalenderansicht');
  const weekStart=day=>advance(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
  for(const [text,label,step] of [['‹','Vorheriger Zeitraum',-1],['Heute','Zum heutigen Datum',0],['›','Nächster Zeitraum',1]]) {
    const button=node('button',text);
    button.setAttribute('aria-label',label);
    button.addEventListener('click',()=>{
      if(!step) anchor=today();
      else if(kind.value==='week') anchor=advance(anchor,7*step);
      else {
        const date=new Date(anchor.slice(0,7)+'-01T00:00:00Z');
        date.setUTCMonth(date.getUTCMonth()+step);
        anchor=date.toISOString().slice(0,10);
      }
      draw();
    });
    controls.append(button);
  }
  const moduleDisplay=node('select');
  moduleDisplay.append(new Option('Detailansicht rechts','side'),new Option('Im Kalender aufklappen','inline'));
  moduleDisplay.setAttribute('aria-label','Moduldetails anzeigen');
  controls.append(caption,kind,moduleDisplay);
  moduleDisplay.addEventListener('change',draw);
  kind.addEventListener('change',draw);
  const statusFilter=node('div',null,'toolbar');
  statusFilter.setAttribute('aria-label','Statusfilter');controls.after(statusFilter);
  const hiddenStatuses=new Set(['Storniert']);
  const status=row=>row.Status || 'Status offen';
  const range=row=>[dateKey(row.Beginn),dateKey(row.Ende || row.Ende_berechnet || row.Beginn)];
  const contains=(row,day)=>{const [start,end]=range(row);return validDate(start) && validDate(end) && start<=day && day<=end;};
  const launch=entry=>entry.sourceEvent ? openSourceEvent(entry.sourceEvent) : openEvent(entry.row,entry.lesson);
  function entryButton(entry,allowExpand=true) {
    const {row,lesson,sourceEvent}=entry;
    const expandable=allowExpand && !lesson && !sourceEvent
      && (row.Buchungsart!=='Unterrichtsbuchung' && (row.Buchungsart==='Modulbuchung' || ids(row.Module).length || calendarChildren(row).length));
    const label=eventName(row,!!lesson)+(isCalendarPlanningModule(row) ? ' · in Planung' : '');
    const button=node('button',label);
    button.type='button';button.dataset.status=status(row);
    button.title=period(row)+(lesson ? ' · '+labels(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ') : '');
    if(expandable) button.setAttribute('aria-expanded',String(expanded===row._id));
    button.addEventListener('click',()=>{
      if(!expandable) {launch(entry);return;}
      const dialog=get('event-dialog');if(dialog.open) dialog.close();
      expanded=expanded===row._id ? '' : row._id;draw();
    });
    return button;
  }

  function detailPanel(booking,children,showList=true) {
    const panel=node('aside',null,'card calendar-details');
    panel.append(node('h3',eventName(booking,false)),node('p',period(booking)+' · '+status(booking),'meta'));
    const close=node('button','Zuklappen'),details=node('button','Buchungsdetails');
    close.addEventListener('click',()=>{expanded='';draw();});
    details.addEventListener('click',()=>openEvent(booking,false));
    const actions=node('div',null,'toolbar');actions.append(details,close);panel.append(actions);
    if(!children.length) panel.append(node('p','Unterrichtsplan in Vorbereitung.'));
    if(!showList) return panel;
    const days=distinct(children.map(row=>dateKey(row.Beginn)));
    for(const day of days) {
      panel.append(node('h4',time(day) || 'Ohne Datum'));
      for(const row of children.filter(row=>dateKey(row.Beginn)===day)) {
        const button=entryButton({row,lesson:true});
        button.append(node('small',period(row)+(labels(row.Raum,'Räume','Eindeutiger Name der Ressource').length
          ? ' · '+labels(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ') : '')));
        panel.append(button);
      }
    }
    return panel;
  }

  function monthGrid(month,entries,children) {
    const date=new Date(month+'T00:00:00Z'), offset=(date.getUTCDay()+6)%7;
    const count=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    const grid=node('div',null,'month-calendar');
    for(const label of ['Mo','Di','Mi','Do','Fr','Sa','So']) grid.append(node('div',label,'calendar-weekday'));
    for(let week=0;week<Math.ceil((count+offset)/7);week++) {
      const start=advance(month,week*7-offset), days=Array.from({length:7},(_,index)=>advance(start,index));
      const band=node('div',null,'calendar-week'), occupied=Array.from({length:3},()=>new Set()), overflow=days.map(()=>[]);
      days.forEach((day,index)=>{
        const cell=node('section',null,'calendar-day');
        cell.classList.toggle('outside',day.slice(0,7)!==month.slice(0,7));
        cell.classList.toggle('weekend',index>=5);cell.classList.toggle('today',day===today());
        cell.classList.toggle('focused-day',day===anchor);
        cell.style.gridColumn=String(index+1);cell.style.gridRow='1';
        if(day===today()) {
          band.dataset.today='';
          const fraction=(index+.5)/7;
          band.style.setProperty('--today-column',`calc(${fraction*100}% + ${3+3*index-24*fraction}px)`);
        }
        cell.append(node('strong',String(Number(day.slice(-2)))));band.append(bwMarkWeekStart(cell,day));
      });
      for(const entry of entries) {
        const covered=days.map((day,index)=>contains(entry.row,day)?index:-1).filter(index=>index>=0);
        if(!covered.length) continue;
        const lane=occupied.findIndex(row=>covered.every(index=>!row.has(index)));
        if(lane<0) {for(const index of covered) overflow[index].push(entry);continue;}
        for(const index of covered) occupied[lane].add(index);
        const button=entryButton(entry);
        button.style.gridColumn=(covered[0]+1)+' / '+(covered.at(-1)+2);
        button.style.gridRow=String(lane+2);band.append(button);
      }
      overflow.forEach((hidden,index)=>{
        if(!hidden.length) return;
        const button=node('button','+'+hidden.length+' weitere','calendar-overflow');
        button.style.gridColumn=String(index+1);button.style.gridRow='5';
        button.addEventListener('click',()=>{
          const part=node('section',null,'calendar-day-list');
          part.append(node('h2',time(days[index])));
          for(const entry of entries.filter(entry=>contains(entry.row,days[index]))) {
            const item=entryButton(entry);part.append(item);
          }
          get('event-content').replaceChildren(part);
          if(!get('event-dialog').open) get('event-dialog').showModal();
        });
        band.append(button);
      });
      days.forEach((day,index)=>{
        children.filter(row=>contains(row,day)).forEach((row,position)=>{
          const lesson=entryButton({row,lesson:true});
          const start=day===dateKey(row.Beginn) ? fineStamp(row.Beginn).slice(11) : '';
          lesson.textContent=(start ? start+' · ' : '')+eventName(row,true);
          lesson.className='calendar-inline-lesson';
          lesson.style.gridColumn=String(index+1);
          lesson.style.gridRow=String(6+position);
          band.append(lesson);
        });
      });
      grid.append(band);
    }
    return grid;
  }

  function weekGrid(start,entries,children) {
    const days=Array.from({length:7},(_,index)=>advance(start,index)), wrapper=node('div');
    const listing=node('div',null,'toolbar');
    for(const entry of entries.filter(entry=>days.some(day=>contains(entry.row,day)))) listing.append(entryButton(entry));
    if(!listing.children.length) listing.append(node('p','Keine sichtbaren Buchungen in dieser Woche.'));
    wrapper.append(listing);
    const grid=node('div',null,'calendar-hour-grid');
    grid.append(node('strong','Uhrzeit'));
    for(const day of days) grid.append(bwMarkWeekStart(node('strong',time(day)),day));
    const timed=children.filter(row=>interval(row) && days.includes(dateKey(row.Beginn)));
    const earliest=Math.min(420,...timed.map(row=>Math.floor(fineClock(fineStamp(row.Beginn).slice(11))/60)*60));
    const latest=Math.max(960,...timed.map(row=>dateKey(row.Ende || row.Ende_berechnet)!==dateKey(row.Beginn)
      ? 1440 : Math.ceil(fineClock(fineStamp(row.Ende || row.Ende_berechnet).slice(11))/60)*60));
    const height=(latest-earliest)/60*44;
    grid.style.setProperty('--calendar-hours-height',height+'px');
    const clock=node('div',null,'calendar-hour-column');
    for(let minute=earliest;minute<latest;minute+=60) {
      const tick=node('span',fineTime(minute));tick.style.setProperty('top',(minute-earliest)/60*44+'px');clock.append(tick);
    }
    grid.append(clock);
    for(const day of days) {
      const col=node('div',null,'calendar-hour-column');
      const lanes=[];
      const blocks=timed.filter(row=>dateKey(row.Beginn)===day).sort((a,b)=>fineStamp(a.Beginn).localeCompare(fineStamp(b.Beginn))).map(row=>{
        const from=fineClock(fineStamp(row.Beginn).slice(11)), end=row.Ende || row.Ende_berechnet;
        const to=dateKey(end)!==day ? 1440 : fineClock(fineStamp(end).slice(11));
        const available=lanes.findIndex(ending=>ending<=from);
        const lane=available<0 ? lanes.length : available;
        lanes[lane]=to;
        return {row,from,to,lane};
      });
      for(const {row,from,to,lane} of blocks) {
        const button=entryButton({row,lesson:true});
        button.style.setProperty('left','calc('+lane/lanes.length*100+'% + 2px)');
        button.style.setProperty('right','calc('+(1-(lane+1)/lanes.length)*100+'% + 2px)');
        button.style.setProperty('top',(from-earliest)/60*44+'px');
        button.style.setProperty('height',(to-from)/60*44+'px');
        button.append(node('small',time(row.Beginn).slice(11)+' · '+labels(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ')));
        col.append(button);
      }
      grid.append(col);
    }
    const scroller=node('div',null,'calendar-hour-scroll');scroller.append(grid);wrapper.append(scroller);
    return wrapper;
  }

  function draw() {
    const month=anchor.slice(0,7)+'-01', week=weekStart(anchor);
    const bookings=calendarBookings();
    const allBookings=modules();
    const parents=new Set(allBookings.flatMap(booking=>detailsFor(booking).map(row=>row._id)));
    const standalone=internalView ? lessons().filter(row=>!cancelled(row) && !parents.has(row._id) && !ids(row.Buchungen).length) : [];
    const entries=[...bookings.flatMap(row=>{
      const separate=row.Buchungsart==='Unterrichtsbuchung' && calendarChildren(row);
      return separate?.length ? separate.map(row=>({row,lesson:true})) : [{row,lesson:false}];
    }),...standalone.map(row=>({row,lesson:true})),
      ...(internalView ? initiativeEvents() : []).filter(event=>event.sourceId!=='training' && !hiddenInitiatives.has(event.category)).map(event=>({
        row:{Beginn:event.start,Ende:event.end,Status:event.status,Ausbildungsbezeichnung:event.title},sourceEvent:event
      }))].sort((a,b)=>String(a.row.Beginn || '').localeCompare(String(b.row.Beginn || '')));
    const visible=entries.filter(entry=>!hiddenStatuses.has(status(entry.row)));
    const visibleBooking=bookings.find(row=>row._id===expanded && !hiddenStatuses.has(status(row)));
    const children=visibleBooking ? sorted(calendarChildren(visibleBooking)).filter(row=>!hiddenStatuses.has(status(row))) : [];
    statusFilter.replaceChildren(...distinct([...entries.map(entry=>status(entry.row)),
      ...bookings.flatMap(row=>calendarChildren(row).map(status))]).map(value=>{
      const label=node('label'), input=node('input');input.type='checkbox';input.checked=!hiddenStatuses.has(value);
      input.addEventListener('change',()=>{if(input.checked) hiddenStatuses.delete(value);else hiddenStatuses.add(value);draw();});
      label.append(input,' '+value);return label;
    }));
    caption.textContent=kind.value==='week' ? time(week)+' – '+time(advance(week,6)) : monthLabel(month);
    const side=moduleDisplay.value!=='inline';
    const layout=node('div',null,visibleBooking && side ? 'calendar-layout calendar-with-details' : 'calendar-layout');
    const calendar=node('div',null,'calendar-main');
    if(visibleBooking && !side) calendar.append(detailPanel(visibleBooking,children,false));
    const expandedLessons=side ? [] : children;
    if(kind.value==='week') {
      const timed=[...new Map([...expandedLessons,...visible.filter(entry=>entry.lesson).map(entry=>entry.row)].map(row=>[row._id,row])).values()];
      calendar.append(weekGrid(week,visible,timed));
    } else calendar.append(monthGrid(month,visible,expandedLessons));
    layout.append(calendar);
    if(visibleBooking && side) layout.append(detailPanel(visibleBooking,children));
    get('timeline-grid').replaceChildren(layout);
  }
  draw.jump=day=>{anchor=day;draw();get('timeline-grid').querySelector('.focused-day')?.scrollIntoView({block:'nearest'});};
  return draw;
}
for (const id of ['booking-sort','booking-status','booking-available','booking-deadline','booking-preset','booking-group','booking-hide-full','booking-changes-only','booking-hide-planning']) {
  get(id).addEventListener('change',renderBookings);
}
get('booking-search').removeEventListener('input',originalBookingRender);
get('booking-search').addEventListener('input',renderBookings);
const drawTimeline = monthCalendar();
const drawParticipants = attendanceParticipantTimeline();
const activeUpcoming = row => !cancelled(row) && !finished(row)
  && validDate(dateKey(row.Ende || row.Ende_berechnet || row.Beginn))
  && dateKey(row.Ende || row.Ende_berechnet || row.Beginn) >= today();

function renderIssues() {
  const cards = [];
  function add(row,lesson,notes) {
    if (!notes.length) return;
    const card = node('article',null,'card');
    const summary = node('div');
    summary.append(node('strong',eventName(row,lesson)),node('p',period(row),'meta'),node('p',notes.join(' · '),'plan-warning'));
    const open = node('button','Details öffnen');
    open.addEventListener('click',()=>openEvent(row,lesson));
    card.append(summary,open);
    cards.push(card);
  }
  const parentCounts = new Map();
  for (const row of modules()) {
    const entries = detailsFor(row);
    for (const item of entries) parentCounts.set(item._id,(parentCounts.get(item._id) ?? 0)+1);
    if (activeUpcoming(row) && !entries.some(item=>!cancelled(item))) add(row,false,['Keine aktiven Unterrichte hinterlegt']);
  }
  for (const row of sorted(lessons()).filter(activeUpcoming)) {
    add(row,true,[
      !ids(row.Raum).length && 'Raum fehlt',
      !ids(row.Ausbilder).length && 'Ausbilder fehlt',
      !interval(row) && 'Unterrichtszeiten prüfen',
      parentCounts.get(row._id) !== 1 && 'Modulzuordnung prüfen',
      conflicts(row,'Raum').length && 'Raumkonflikt',
      conflicts(row,'Ausbilder').length && 'Ausbilderkonflikt',
      conflicts(row,'Teilnehmer').length && 'Teilnehmerkonflikt'
    ].filter(Boolean));
  }
  get('issue-list').replaceChildren(...(cards.length ? cards : [node('p','Keine offenen Punkte gefunden.')]));
}

