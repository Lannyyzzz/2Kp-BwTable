'use strict';

const trainingPermission=name=>globalThis.bwAccess?.has(name) ?? false;
const trainingAccess=globalThis.bwAccess;
const trainingRules=trainingAccess?.admin?[]:trainingAccess?.trainingRules || [];
const hasTrainingFilter=trainingRules.length>0;
const trainingNormalize=value=>String(value??'').trim().toLocaleLowerCase('de');
const matchDimension=(values,value)=>!values.length || values.some(choice=>trainingNormalize(choice)===trainingNormalize(value));
const trainingArtKey=name=>'artsicht-'+Array.from(new TextEncoder().encode(name.trim().toLowerCase()),b=>b.toString(16).padStart(2,'0')).join('');
function artAllowed(row,table){
 if(trainingAccess?.admin)return true;
 if(!row)return false;
 const raw=row.Art, v=raw?.id??raw;
 const col=trainingColumns.get(table)?.get('Art');
 const name=(col?.data?.options??col?.options)?.find(o=>String(o.id)===String(v))?.name??schema[table]?.Art?.[1]?.[v]??raw?.name??raw?.display_value??v;
 if(!name)return true;
 const key=trainingArtKey(String(name));
 return trainingAccess?.allowsArt?.(key)??(key!==trainingArtKey('Test'));
}
const moduleAllowed=id=>artAllowed(tables.Module?.get(id),'Module');
const lessonsAllowed=row=>ids(row.Unterrichte??row.Unterricht).every(id=>artAllowed(tables.Unterricht?.get(id),'Unterricht'));
const bookingModulesAllowed=row=>ids(row.Module).every(moduleAllowed)&&lessonsAllowed(row);
const trainingVisible=row=>!!row && bookingModulesAllowed(row) && (row.Status==='Extern' && trainingPermission('externe-planung-sehen')
  || standardTrainingVisible(row) && (!hasTrainingFilter || trainingRules.some(rule=>
    matchDimension(rule.states,row.trainingFilterIds?.Status) && matchDimension(rule.availability,row.trainingFilterIds?.buchbar))));
const scopedTrainingPeople=!!trainingAccess && !trainingAccess.admin && !trainingPermission('alle-personen') &&
  (['nur-ich','team','gefuehrte-personen','bestimmte-teileinheiten'].some(trainingPermission) || !!trainingAccess.allowedUnits?.size);
const trainingPersonVisible=(id,person)=>!scopedTrainingPeople || id===trainingAccess.personId ||
  trainingPermission('team') && trainingAccess.team.has(id) ||
  trainingPermission('gefuehrte-personen') && trainingAccess.ledTeam.has(id) ||
  !!trainingAccess.allowedUnits?.has(trainingNormalize(person?.Teileinheit));

const canShowRequestConflicts=()=>trainingPermission('anfrage-konflikte-anzeigen');
function requestPersonAllowed(person,action){
  if(!person?._id)return false;
  const prefix='anfrage-personen-'+action+'-';
  return trainingPermission(prefix+'alle')
    || trainingPermission(prefix+'eigen') && person._id===trainingAccess.personId
    || trainingPermission(prefix+'team') && trainingAccess.team.has(person._id)
    || trainingPermission(prefix+'gefuehrt') && trainingAccess.ledTeam.has(person._id)
    || (trainingAccess?.requestPersonGroups?.[action] || []).some(({field,value})=>
      items(person[requestPersonFields[field]]).some(entry=>trainingNormalize(entry)===value));
}
const requestPersonBookable=person=>requestPersonAllowed(person,'sehen') && requestPersonAllowed(person,'buchen');
function requestPersonSearchAllowed(){
  return ['alle','eigen','team','gefuehrt'].some(scope=>trainingPermission('anfrage-personen-sehen-'+scope))
    || !!trainingAccess?.requestPersonGroups?.sehen.length;
}

const internalView=trainingPermission('intern') || trainingPermission('araa') ||
  ['qualifikationen','teilnehmeruebersicht','ausbildungskonflikte'].some(trainingPermission);
const externalPlanningVisible=row=>row?.Status==='Extern' && (trainingPermission('externe-planung-sehen')
  || trainingRules.some(rule=>rule.states.includes(encodeURIComponent('383090'))
    && matchDimension(rule.availability,row.trainingFilterIds?.buchbar)));
const standardTrainingVisible=row=>row?.Status!=='Extern' || externalPlanningVisible(row);
const externalTables = new Set(['Buchungen','Feinplanung','Module','Unterricht','2Kp Personal']);
const isExternalBooking = row => row?.Status === 'Planung abgeschlossen'
  && ['Buchbar','Nicht mehr buchbar'].includes(row.buchbar);

function displayedBookings() {
  return hasTrainingFilter ? modules().filter(trainingVisible) : internalView ? modules() : modules().filter(row=>isExternalBooking(row) || externalPlanningVisible(row));
}

const isCalendarPlanningModule=row=>row?.Status==='in Planung' && row.buchbar==='Buchbar'
  && (row.Buchungsart==='Modulbuchung' || ids(row.Module).length>0);
function calendarBookings() {
  return hasTrainingFilter ? modules().filter(trainingVisible) : internalView ? modules() : modules().filter(row=>isExternalBooking(row) || isCalendarPlanningModule(row) || externalPlanningVisible(row));
}
function calendarChildren(booking) {
  return detailsFor(booking).filter(row=>!cancelled(row) && (internalView || row.Status==='Planung abgeschlossen'));
}

function displayedLessons() {
  if (internalView) return lessons();
  return [...new Map(displayedBookings().flatMap(booking=>detailsFor(booking))
    .filter(lesson=>!cancelled(lesson) && lesson.Status==='Planung abgeschlossen')
    .map(lesson=>[lesson._id,lesson])).values()];
}

function initAudience(){
  updatePlanningAccess();
  get('own-lessons-tab').hidden=!canSeeOwnLessons();
  get('booking-edit-tab').hidden=!canEditBooking();
  get('internal-view-options').hidden=!internalView;
  get('qualifications-tab').hidden=!internalView || !trainingPermission('qualifikationen');
  for(const [tab,feature] of [['participants','teilnehmeruebersicht'],['issues','ausbildungskonflikte']]){
    const button=document.querySelector('[data-page="'+tab+'"]');
    if(button)button.hidden=!internalView || !trainingPermission(feature);
  }
}

function externalRequestBooking(booking) {
  const end=dateKey(booking?.Ende || booking?.Beginn);
  const deadline=dateKey(booking?.Anmeldeschluss);
  return (hasTrainingFilter ? trainingVisible(booking) && ['Planung abgeschlossen','in Planung'].includes(booking?.Status) :
    isExternalBooking(booking) || isCalendarPlanningModule(booking)) && booking.buchbar==='Buchbar' && validDate(end)
    && end>=today() && (!validDate(deadline) || deadline>=today()) && freeTrainingPlaces(booking)!==0;
}

function externalEventDetails(row,lesson) {
  const panel=node('article',null,'entry');
  panel.append(node('h3',eventName(row,lesson)),node('p',period(row)));
  if(!lesson) {
    panel.append(node('p',row.Status+' · '+row.buchbar));
    if(row.Anmeldeschluss) panel.append(node('p','Anmeldeschluss · '+time(row.Anmeldeschluss)));
    const free=freeTrainingPlaces(row);
    if(free!==null) panel.append(node('p','Freie Plätze · '+free));
  }
  if(!lesson && !isCalendarPlanningModule(row)) documentLinks(panel,row);
  appendModuleRequirements(panel,row);
  const targets=lesson ? displayedBookings().filter(booking=>detailsFor(booking).some(item=>item._id===row._id)) : [row];
  const bookable=targets.filter(externalRequestBooking);
  if(bookable.length && (globalThis.bwAccess?.has('anfragen') ?? true)) {
    const request=node('button','Ausbildungsanfrage erstellen');request.type='button';
    request.addEventListener('click',()=>appendExternalRequest(panel,bookable,lesson ? row : null));
    panel.append(request);
  }
  return panel;
}

function appendExternalRequest(panel,bookable,lesson) {
  if(internalView || !trainingPermission('anfragen') || panel.querySelector('.external-request')) return;
  const form=node('form',null,'training-request external-request');
  form.append(node('h4','Teilnehmer für die Ausbildung'));
  const target=node('select');target.required=true;target.setAttribute('aria-label','Buchung');
  target.append(...bookable.map(row=>new Option(requestBookingLabel(row),row._id)));
  if(bookable.length>1) form.append(target);
  if(lesson) form.append(node('p',requestBookingLabel(lesson)));
  const searchLabel=node('label','Teilnehmer intern');
  const search=node('input');search.type='search';search.autocomplete='off';
  searchLabel.append(search);
  const hints=node('p');hints.setAttribute('role','status');
  const results=node('div',null,'planning-people');
  const selection=node('div',null,'planning-people');
  selection.setAttribute('aria-label','Ausgewählte Teilnehmer');
  const selected=new Map(), sent=new Set();
  function renderPeopleSearch() {
    const query=search.value.trim().toLocaleLowerCase('de');
    const already=new Set(ids(bookable.find(row=>row._id===target.value)?.Teilnehmer));
    const matches=rows('2Kp Personal').filter(person=>requestPersonAllowed(person,'sehen')).map(person=>{
      const name=[person.Vorname,person.Name].filter(Boolean).join(' ');
      return {id:person._id,name,key:name.toLocaleLowerCase('de'),bookable:requestPersonBookable(person)};
    }).filter(person=>query && person.id && !already.has(person.id) && !selected.has(person.id)
      && !sent.has(person.id) && person.key.includes(query))
      .sort((a,b)=>Number(b.key===query)-Number(a.key===query)
        || Number(b.key.startsWith(query))-Number(a.key.startsWith(query)) || a.key.localeCompare(b.key,'de'));
    results.replaceChildren(...matches.map(person=>{
      const conflict=canShowRequestConflicts() ? participantConflictText(person.id,bookable.find(row=>row._id===target.value),lesson) : '';
      const button=node('button',person.name+(person.bookable?'':' · Nur sichtbar')+(conflict?' · '+conflict:''));button.type='button';button.disabled=!person.bookable;
      button.addEventListener('click',()=>selectPerson(person));
      return button;
    }));
    selection.replaceChildren(...[...selected].map(([id,name])=>{
      const conflict=canShowRequestConflicts() ? participantConflictText(id,bookable.find(row=>row._id===target.value),lesson) : '';
      const button=node('button',name+(conflict?' · '+conflict:'')+' ×');button.type='button';
      button.addEventListener('click',()=>{selected.delete(id);renderPeopleSearch();});
      return button;
    }));
    const first=matches.find(person=>person.bookable);
    const ambiguous=first && matches.filter(person=>person.bookable && person.key===first.key).length>1;
    hints.textContent=!tables['2Kp Personal'] ? 'Die Teilnehmerliste konnte nicht geladen werden.'
      : ambiguous ? 'Mehrere Personen mit diesem Namen. Bitte in der Liste auswählen.'
      : first ? first.name+' · Tab zum Auswählen' : query ? 'Kein passender Name.' : '';
    return ambiguous ? null : first;
  }
  function selectPerson({id,name}) {
    if(!requestPersonBookable(byRow('2Kp Personal',id)))return;
    selected.set(id,name);
    search.value='';
    renderPeopleSearch();
    hints.textContent=name+' ausgewählt.';
    search.focus();
  }
  search.addEventListener('input',renderPeopleSearch);
  search.addEventListener('keydown',event=>{
    if(event.key==='Enter') {event.preventDefault();return;}
    if(event.key!=='Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const match=renderPeopleSearch();
    if(match) {event.preventDefault();selectPerson(match);}
  });
  target.addEventListener('change',()=>{selected.clear();sent.clear();renderPeopleSearch();});
  const external=externalParticipantField('');
  const externalHint=node('p');
  externalHint.setAttribute('role','status');
  const externalColumnAvailable=()=>['text','long-text'].includes(
    trainingColumns.get(requestTable)?.get('Teilnehmer extern')?.type);
  const allowExternalNames=()=>{
    external.input.disabled=!externalColumnAvailable();
    externalHint.textContent=external.input.disabled
      ? 'Für externe Namen muss die Textspalte „Teilnehmer extern“ in Anfragen_Ausbildungen freigegeben sein.' : '';
  };
  if(requestPersonSearchAllowed())form.append(searchLabel,hints,results,selection);
  form.append(external.label,externalHint);
  allowExternalNames();
  if(!trainingColumns.has(requestTable))void loadTable(requestTable).then(allowExternalNames).catch(()=>{});
  renderPeopleSearch();
  if(requestPersonSearchAllowed())void ensureTrainingTables(['2Kp Personal']).then(()=>{
    if(form.isConnected)renderPeopleSearch();
  });
  const submit=node('button','Anfrage senden');submit.type='submit';
  const output=node('p');output.setAttribute('role','status');
  form.append(trainingPrivacyLink(),submit,output);panel.append(form);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(internalView || !trainingPermission('anfragen') || busy || submit.disabled) return;
    if(!sdk) {output.textContent='BwTable ist noch nicht verbunden.';return;}
    const people=[...selected.keys()];
    const names=new Map();
    for(const name of externalRequestNames(external.input.value)) {
      const key='extern:'+trainingNormalize(name);
      if(!sent.has(key) && !names.has(key))names.set(key,name);
    }
    if(!people.length&&!names.size) {output.textContent='Bitte mindestens einen Teilnehmer auswählen oder eintragen.';return;}
    if(!window.confirm('Hast du die Voraussetzungen für diese Ausbildung für alle ausgewählten Personen geprüft?')) return;
    const bookingId=target.value;
    submit.disabled=true;
    target.disabled=true;
    busy=true;
    try {
      if(people.length){
        tables['2Kp Personal']=await loadTable('2Kp Personal');
        if(people.some(id=>!requestPersonBookable(byRow('2Kp Personal',id))))
          throw Error('Mindestens eine Person liegt außerhalb des buchbaren Personenkreises.');
      }
      const current=(await loadTable('Buchungen')).get(bookingId);
      if(!bookable.some(row=>row._id===bookingId) || !externalRequestBooking(current)) {
        throw new Error('Für diese Buchung sind keine Anfragen mehr möglich.');
      }
      if(lesson) {
        tables.Feinplanung=await loadTable('Feinplanung');
        if(!trainingColumns.has(requestTable)) await loadTable(requestTable).catch(()=>null);
        if(!requestLessonSupported(current,lesson))throw new Error('Für diesen Einzelunterricht braucht Anfragen_Ausbildungen eine Verknüpfungsspalte Feinplanung.');
        if(!detailsFor(current).some(item=>item._id===lesson._id && item.Status==='Planung abgeschlossen')) {
          throw new Error('Die Freigabe oder Zuordnung des Unterrichts hat sich geändert. Bitte die Seite aktualisieren.');
        }
      }
      const latestRequests=await loadTable(requestTable).catch(error=>{
        if(names.size)throw error;
        return tables[requestTable];
      });
      if(names.size && !externalColumnAvailable())
        throw Error('Für externe Teilnehmer muss die Textspalte „Teilnehmer extern“ in Anfragen_Ausbildungen freigegeben sein.');
      const openRequests=[...(latestRequests?.values() || [])].filter(row=>
        ids(row.Buchungen).includes(bookingId) && row.Status!=='Abgelehnt'
        && (!lesson ? !ids(row.Feinplanung).length
          : !ids(row.Feinplanung).length || ids(row.Feinplanung).includes(lesson._id)));
      const existingPeople=new Set(openRequests.flatMap(row=>ids(row['2Kp Personal_Teilnehmer'])));
      const existingNames=new Set([
        ...externalRequestNames(current['Teilnehmer extern']),
        ...openRequests.flatMap(row=>externalRequestNames(row['Teilnehmer extern']))
      ].map(name=>'extern:'+trainingNormalize(name)));
      const pendingPeople=people.filter(id=>!existingPeople.has(id));
      const pendingNames=[...names].filter(([key])=>!existingNames.has(key));
      const free=freeTrainingPlaces(current,latestRequests?[...latestRequests.values()]:undefined);
      if(free!==null && pendingPeople.length+pendingNames.length>free) throw new Error('Für die ausgewählten Teilnehmer sind nicht genügend Plätze frei.');
      if(pendingPeople.some(id=>!byRow('2Kp Personal',id) || ids(current.Teilnehmer).includes(id))) {
        throw new Error('Mindestens ein interner Teilnehmer ist nicht verfügbar oder bereits gebucht.');
      }
      const shared={Zugehörigkeit:'Extern',Buchungen:[bookingId],Status:'Neu',
        ...(lesson && trainingColumns.get(requestTable)?.has('Feinplanung')?{Feinplanung:[lesson._id]}:{})};
      const requests=[
        ...pendingPeople.map(id=>({key:id,field:'2Kp Personal_Teilnehmer',value:[id],unit:requestParticipantUnit(byRow('2Kp Personal',id))})),
        ...pendingNames.map(([key,name])=>({key,field:'Teilnehmer extern',value:name}))
      ];
      const unconfirmed=[];
      for(const {key,field,value,unit} of requests) {
        const {data}=await sdk.addRow({tableName:requestTable,rowData:{...shared,[field]:value,...(unit?{Einheit:unit}:{})}});
        if(!data?.row?._id)throw Error('BwTable hat den Eintrag nicht bestätigt. Bitte vor erneutem Senden prüfen.');
        sent.add(key);
        if(field==='2Kp Personal_Teilnehmer')selected.delete(key);
        const row=data.row;
        const participantMatches=field==='2Kp Personal_Teilnehmer'
          ? ids(row[field] ?? row['7a86']).includes(key)
          : (row[field] ?? row[trainingColumns.get(requestTable)?.get(field)?.key])===value;
        if(!ids(row.Buchungen ?? row.nj3R).includes(bookingId) || !participantMatches) {
          unconfirmed.push({id:row._id,field,value});
        }
      }
      const stored=unconfirmed.length ? await loadTable(requestTable).catch(()=>null) : null;
      const verified=unconfirmed.every(({id,field,value})=>{
        const row=stored?.get(id);
        return ids(row?.Buchungen).includes(bookingId)
          && (Array.isArray(value)?ids(row?.[field]).includes(value[0]):row?.[field]===value);
      });
      const total=requests.length;
      const skipped=people.length+names.size-total;
      output.textContent=(total?total+(total===1?' Anfrage gespeichert.':' Anfragen gespeichert.'):'Keine neue Anfrage gespeichert.')
        +(skipped?' '+skipped+' bereits vorhandene Anmeldung(en) übersprungen.':'')
        +(!verified?' Bitte die Teilnehmer- und Buchungsdaten in BwTable prüfen.':'');
    } catch(error) {
      submit.disabled=false;
      const completed=people.filter(id=>sent.has(id)).length+[...names.keys()].filter(key=>sent.has(key)).length;
      target.disabled=sent.size>0;
      output.textContent=(completed?completed+' Anfrage(n) gespeichert. ':'')+(error.message || 'Die Anfrage konnte nicht gespeichert werden.');
    } finally {
      renderPeopleSearch();
      busy=false;
    }
  });
}
