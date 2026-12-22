'use strict';

// One offer per booking and lesson. A module without loaded scheduled dates
// uses its booking dates as a fallback for the associated curriculum.
function qualificationOffers(moduleLessons, bookings=modules()) {
  const result=new Map();
  const day=today();
  const findLessons=qualificationLookup(rows('Unterricht'));
  const findModules=qualificationLookup(rows('Module'));
  for(const booking of bookings) {
    const bookingEnd=dateKey(booking.Ende || booking.Beginn);
    if(cancelled(booking) || finished(booking) || !validDate(bookingEnd) || bookingEnd<day) continue;
    const perLesson=new Map();
    const scheduled=new Set();
    const remember=(lesson,entry,source)=>{
      const start=dateKey(entry.Beginn),end=dateKey(entry.Ende || entry.Ende_berechnet || entry.Beginn);
      if(!validDate(start) || !validDate(end) || start>end || end<day) return;
      const old=perLesson.get(lesson._id);
      if(!old || start<old.start) perLesson.set(lesson._id,{booking,start,end,source,entry});
    };
    for(const entry of detailsFor(booking)) {
      for(const lesson of findLessons(entry.Unterrichte)) {
        scheduled.add(lesson._id);
        if(!cancelled(entry) && !finished(entry)) remember(lesson,entry,'Unterricht');
      }
    }
    for(const lesson of findLessons(booking.Unterrichte)) {
      if(!scheduled.has(lesson._id)) remember(lesson,booking,'Buchung');
    }
    for(const module of findModules(booking.Module)) for(const lesson of moduleLessons.get(module._id) || []) {
      if(!scheduled.has(lesson._id) && !perLesson.has(lesson._id)) remember(lesson,booking,'Modulzeitraum');
    }
    for(const [id,offer] of perLesson) {
      if(!result.has(id)) result.set(id,[]);
      result.get(id).push(offer);
    }
  }
  for(const values of result.values()) values.sort((a,b)=>a.start.localeCompare(b.start)
    || eventName(a.booking,false).localeCompare(eventName(b.booking,false),'de'));
  return result;
}

function standaloneLessonOffer(offer,lesson) {
  const booking=offer.booking;
  const idsInBooking=distinct(ids(booking.Unterrichte));
  return booking.Buchungsart==='Unterrichtsbuchung' && idsInBooking.length===1 && idsInBooking[0]===lesson._id;
}

function qualificationRequestable(booking, records) {
  const deadline=dateKey(booking?.Anmeldeschluss);
  return booking?.buchbar==='Buchbar' && !cancelled(booking) && !finished(booking)
    && (!validDate(deadline) || deadline>=today()) && freeTrainingPlaces(booking,records)!==0;
}

function qualificationOfferLabel(offer) {
  const timeRange=time(offer.start)+(offer.end===offer.start?'':' – '+time(offer.end));
  const free=freeTrainingPlaces(offer.booking);
  const seats=free===null?'Freie Plätze unbekannt':free+' '+(free===1?'freier Platz':'freie Plätze');
  return timeRange+' · '+eventName(offer.booking,false)+' · '+seats
    +(offer.source==='Modulzeitraum'?' · Modulzeitraum':'');
}

function moduleQualificationOffers(module,lessons,offers) {
  const matches=new Map();
  const findModules=qualificationLookup(rows('Module'));
  for(const lesson of lessons) for(const offer of offers.get(lesson._id) || []) {
    const booking=offer.booking;
    if(!findModules(booking.Module).some(item=>item._id===module._id)) continue;
    const start=dateKey(booking.Beginn),end=dateKey(booking.Ende || booking.Beginn);
    if(validDate(start) && validDate(end) && start<=end) {
      matches.set(booking._id,{booking,start,end,source:'Modulzeitraum',entry:booking});
    }
  }
  return [...matches.values()].sort((a,b)=>a.start.localeCompare(b.start));
}

function openQualificationRequests(lesson,profiles,offers,preselect=false,module=null,exactLesson=false) {
  if(!internalView) return;
  const dialog=get('qualification-request-dialog');
  const content=get('qualification-request-content');
  const profileDialog=get('qualification-dialog');
  if(profileDialog.open) profileDialog.close();
  const people=profiles.map(profile=>profile.person._id);
  const available=offers.filter(offer=>qualificationRequestable(offer.booking) && (!exactLesson || standaloneLessonOffer(offer,lesson)));
  if(exactLesson) {
    const moduleOffers=offers.filter(offer=>!standaloneLessonOffer(offer,lesson));
    if(moduleOffers.length) {
      const dates=node('details',null,'card');
      dates.append(node('summary','Termine innerhalb eines Moduls · '+moduleOffers.length));
      const list=node('ul');
      for(const offer of moduleOffers) list.append(node('li',qualificationOfferLabel(offer)));
      dates.append(list,node('p','Für eine gezielte Nachholanfrage braucht der Unterricht eine eigene Buchung mit genau diesem Unterricht.','meta'));
      content.replaceChildren(node('h2',qualificationLabel(lesson)),dates);
    } else content.replaceChildren(node('h2',qualificationLabel(lesson)));
  } else content.replaceChildren(node('h2',qualificationLabel(lesson)));
  if(!available.length) content.append(node('p','Derzeit kein buchbarer Termin für eine Anfrage.'));
  else {
    const label=node('label','Termin ');
    const select=node('select');
    select.append(...available.map(offer=>new Option(qualificationOfferLabel(offer),offer.booking._id)));
    label.append(select);
    const requestArea=node('div');
    function renderForm() {
      const offer=available.find(item=>item.booking._id===select.value);
      requestArea.replaceChildren();
      if(!offer) return;
      appendTrainingRequest(requestArea,offer.booking,false,false,{
        allowedIds:people,preselected:preselect ? people : [],showForm:true,lockTarget:true,
        conflictLesson:offer.entry!==offer.booking ? offer.entry : null,
        validateBooking:async(booking,records)=>{
          if(!qualificationRequestable(booking,records)) throw new Error('Dieser Termin ist nicht mehr buchbar.');
          if(exactLesson && !standaloneLessonOffer({booking},lesson)) throw new Error('Die Buchung enthält nicht mehr genau den ausgewählten Unterricht.');
          tables.Feinplanung=await loadTable('Feinplanung');
          const updated=qualificationOffers(profiles[0].moduleLessons,[booking]);
          const matches=module
            ? moduleQualificationOffers(module,profiles[0].gaps,updated).length
            : updated.has(lesson._id);
          if(!matches) throw new Error('Die Zuordnung zu diesem Termin hat sich geändert. Bitte aktualisieren.');
        },
        onSaving:saving=>{select.disabled=saving;}
      });
    }
    select.addEventListener('change',renderForm);
    content.append(label,node('p','Die Anfrage wird zur ausgewählten Buchung gespeichert.','meta'),requestArea);
    renderForm();
  }
  if(!dialog.open) dialog.showModal();
}

const hiddenDemandModules=new Set();

function renderQualificationDemand(profiles,offers) {
  const results=get('qualification-demand');
  const filters=get('qualification-demand-modules');
  results.replaceChildren();
  const query=qualificationText(get('qualification-demand-search').value);
  const hideUnassigned=get('qualification-hide-unassigned').checked;
  const gaps=new Map();
  for(const profile of profiles) for(const lesson of profile.gaps) {
    if(!gaps.has(lesson._id)) gaps.set(lesson._id,{lesson,profiles:[]});
    gaps.get(lesson._id).profiles.push(profile);
  }
  const groups=new Map();
  for(const entry of gaps.values()) {
    const {lesson,profiles}=entry;
    for(const profile of profiles){
      const assigned=profile.missingModules.filter(m=>m.lessons.some(l=>l._id===lesson._id)).map(m=>m.module);
      for(const module of assigned.length?assigned:[null]){
        if(!module&&hideUnassigned)continue;
        const id=module?._id||'unassigned';
        if(!groups.has(id))groups.set(id,{name:module?qualificationLabel(module):'Ohne Modulzuordnung',entries:[]});
        const entries=groups.get(id).entries;
        let match=entries.find(x=>x.lesson._id===lesson._id);
        if(!match){match={lesson,profiles:[]};entries.push(match)}
        match.profiles.push(profile);
      }
    }
  }
  const ordered=[...groups].sort(([id,a],[other,b])=>Number(id==='unassigned')-Number(other==='unassigned') || qualificationSort(a.name,b.name));
  filters.replaceChildren(...ordered.map(([id,{name}])=>{
    const label=node('label');
    const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=!hiddenDemandModules.has(id);checkbox.value=id;
    checkbox.addEventListener('change',()=>{
      if(checkbox.checked) hiddenDemandModules.delete(id);
      else hiddenDemandModules.add(id);
      renderQualificationDemand(profiles,offers);
      [...filters.querySelectorAll('input')].find(input=>input.value===id)?.focus();
    });
    label.append(checkbox,' '+name);
    return label;
  }));
  for(const [id,{name,entries:lessons}] of ordered) {
    if(hiddenDemandModules.has(id)) continue;
    const entries=lessons.filter(({lesson})=>qualificationText(qualificationLabel(lesson)+' '+name).includes(query)).map(entry=>{
      const possible=(offers.get(entry.lesson._id) || []).filter(offer=>qualificationRequestable(offer.booking));
      const capacities=possible.map(offer=>freeTrainingPlaces(offer.booking));
      const total=capacities.filter(value=>value!==null).reduce((sum,value)=>sum+value,0);
      const unknown=capacities.includes(null);
      return {...entry,possible,total,unknown,shortfall:Math.max(0,entry.profiles.length-total)};
    }).sort((a,b)=>Number(a.unknown)-Number(b.unknown) || b.shortfall-a.shortfall
      || qualificationSort(qualificationLabel(a.lesson),qualificationLabel(b.lesson)));
    if(!entries.length) continue;
    const section=node('section',null,'qualification-detail-section');
    section.append(node('h3',name));
    const table=node('table',null,'request-overview-table');
    const heading=table.createTHead().insertRow();
    for(const label of ['Unterricht','Offener Bedarf','Buchbare Termine','Freie Plätze','Unterdeckung','Anfrage']) heading.append(node('th',label));
    const body=table.createTBody();
    for(const {lesson,profiles,possible,total,unknown,shortfall} of entries) {
      const row=body.insertRow();
      const peopleCell=node('th');
      const people=node('details',null,'qualification-demand-people');
      people.append(node('summary',qualificationLabel(lesson)));
      const list=node('ul');
      for(const profile of profiles) {
        const item=node('li'),person=node('button',personName(profile.person));
        person.type='button';person.addEventListener('click',()=>openQualificationProfile(profile));
        item.append(person);list.append(item);
      }
      people.append(list);peopleCell.append(people);
      const action=node('td');
      if(possible.length) {
        const button=node('button','Sammelanfrage');button.type='button';
        button.addEventListener('click',()=>openQualificationRequests(lesson,profiles,possible));
        action.append(button);
      } else action.textContent='—';
      row.append(peopleCell,node('td',profiles.length),node('td',possible.length),
        node('td',unknown?total+' + unbekannt':total),node('td',unknown && shortfall?'Offen':shortfall),action);
    }
    section.append(table);results.append(section);
  }
  if(!results.children.length) results.append(node('p','Kein offener Unterrichtsbedarf für diese Auswahl.'));
}
get('qualification-demand-search').addEventListener('input',renderQualificationOverview);
