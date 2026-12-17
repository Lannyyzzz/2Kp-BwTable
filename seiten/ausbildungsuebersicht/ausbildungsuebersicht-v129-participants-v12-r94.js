'use strict';

Object.assign(schema['2Kp Personal'],{Zugehörigkeit:['e346',{'356609':'Reachback','735513':'Training','110336':'BET 424','244468':'ARAA'}]});
for (const [name,key] of Object.entries(initiativeBookingColumns)) schema.Buchungen[name]=[key,{}];
const initiativeCategories = [
  {id:'Kompanie',label:'Kompanie',color:'#687a54'},
  {id:'ARAA',label:'ARAA',color:'#376b78'},
  {id:'Projekt 424',label:'Projekt 424',color:'#c18a3c'},
  {id:'Industrieausbildung',label:'Industrieausbildung',color:'#427d70'},
  {id:'Bataillon',label:'Bataillon',color:'#7a4c5d'},
  {id:'Ausbildung ARAA',label:'Ausbildung ARAA',color:'#687a54'}
];
const trainingColors = {'in Planung':'#B7CEF9','Planung abgeschlossen':'#DEF7C4','Durchgeführt':'#59CB74','Storniert':'#F4667C'};
const initiativeSources = [];
const initiativeTableSources = [];
let savedHiddenInitiatives = defaultHiddenInitiatives;
try { savedHiddenInitiatives = JSON.parse(localStorage.getItem('training-hidden-initiatives') || JSON.stringify(defaultHiddenInitiatives)); } catch {}
const hiddenInitiatives = new Set(Array.isArray(savedHiddenInitiatives) ? savedHiddenInitiatives : defaultHiddenInitiatives);
const sourceSettings = node('fieldset');
sourceSettings.append(node('legend','Vorhaben im Teilnehmer-Zeitstrahl'));
document.querySelector('.settings-panel').append(sourceSettings);
for (const category of initiativeCategories) {
  const label = node('label');
  const input = node('input'); input.type='checkbox'; input.checked=!hiddenInitiatives.has(category.id);
  input.addEventListener('change',()=>{
    if(input.checked) hiddenInitiatives.delete(category.id); else hiddenInitiatives.add(category.id);
    try { localStorage.setItem('training-hidden-initiatives',JSON.stringify([...hiddenInitiatives])); } catch {}
    drawParticipants();drawTimeline();
  });
  label.append(input,' '+category.label); sourceSettings.append(label);
}

function initiativeEvents() {
  const own = modules().filter(row=>!cancelled(row) && row.Status!=='in Planung').flatMap(row=>bookingInitiativeCategories(row).map(category=>({
    id:row._id,title:eventName(row,false),start:row.Beginn,end:row.Ende || row.Beginn,
    status:row.Status,category,color:trainingColors[row.Status],
    sourceId:'training',sourceLabel:'Buchungen',row,lesson:false
  })));
  for(const source of initiativeSources) {
    try {
      own.push(...source.getEvents().map(event=>({...event,sourceId:source.id,sourceLabel:source.label || source.id})));
    } catch(error) { message('Vorhabenquelle '+source.id+': '+error.message,true); }
  }
  return own.filter(event=>initiativeCategories.some(category=>category.id===event.category)
    && validDate(dateKey(event.start)) && validDate(dateKey(event.end)) && event.end>=event.start);
}
window.TrainingCalendar = Object.freeze({
  registerInitiativeSource(source) {
    if(!source?.id || typeof source.getEvents!=='function') throw new TypeError('Ungültige Vorhabenquelle');
    if(source.id==='training' || initiativeSources.some(item=>item.id===source.id)) throw new Error('Quelle bereits vorhanden');
    initiativeSources.push(source); drawParticipants();drawTimeline();
  },
  registerTableSource(config) {
    if(!config?.id || !config.tableName || typeof config.mapRow!=='function') throw new TypeError('Quelle benötigt id, tableName und mapRow');
    if(config.id==='training' || initiativeSources.some(item=>item.id===config.id)) throw new Error('Quelle bereits vorhanden');
    const source={...config,events:[]};
    initiativeTableSources.push(source);
    initiativeSources.push({id:config.id,label:config.label || config.tableName,getEvents:()=>source.loaded===audienceGeneration ? source.events : []});
    if(sdk) loadInitiativeTables().then(()=>{drawParticipants();drawTimeline();});
  },
  refreshInitiatives() { drawParticipants();drawTimeline(); }
});

async function loadInitiativeTables(force=false) {
  if(!sdk || !internalView) return;
  const generation=audienceGeneration;
  await Promise.all(initiativeTableSources.map(source=>{
    if(source.loading?.generation===generation) return source.loading.promise;
    if(!force && source.loaded===generation) return;
    const promise=(async()=>{
      try {
        const result=[];
        for(let start=0;;start+=100) {
          const {data}=await sdk.listRows({tableName:source.tableName,start,limit:100});
          if(generation!==audienceGeneration) return;
          if(!Array.isArray(data?.results)) throw new Error('Unerwartete Tabellenantwort');
          result.push(...data.results.map(source.mapRow).filter(Boolean));
          if(data.results.length<100) break;
        }
        source.events=result;
        source.loaded=generation;
      } catch(error) {
        if(generation===audienceGeneration) message('Vorhabenquelle '+source.tableName+': '+error.message,true);
      } finally {
        if(source.loading?.generation===generation) source.loading=null;
      }
    })();
    source.loading={generation,promise};
    return promise;
  }));
}

function openSourceEvent(event) {
  eventOpenRequest++;
  const content=get('event-content');
  content.replaceChildren(node('h2',event.title),node('p','Vorhaben · '+event.category),node('p','Quelle · '+event.sourceLabel),node('p',time(event.start)+' – '+time(event.end)),node('p',event.status || ''));
  if(!get('event-dialog').open) get('event-dialog').showModal();
}

function trainingHolidays(year) {
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4);
  const h=(19*a+b-d-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
  const m=Math.floor((a+11*h+22*l)/451),easter=h+l-7*m+114;
  const result=new Set(['01-01','05-01','10-03','10-31','12-25','12-26'].map(day=>year+'-'+day));
  for(const offset of [-2,1,39,50]) result.add(new Date(Date.UTC(year,Math.floor(easter/31)-1,easter%31+1+offset)).toISOString().slice(0,10));
  return result;
}
function attendanceParticipantTimeline() {
  const controls=get('participants-controls'),panel=get('participants-grid');
  panel.className='attendance-timelines';
  const mode=node('select'); mode.append(new Option('Monat','month'),new Option('Woche','week'));
  const date=node('input'); date.type='date';date.value=today();
  const query=node('input');query.type='search';query.placeholder='Person suchen';query.setAttribute('aria-label','Person suchen');
  const department=node('select');department.setAttribute('aria-label','Fachbereich');
  const title=node('strong');
  const showLessons=node('input');showLessons.type='checkbox';
  const lessonToggle=node('label');lessonToggle.append(showLessons,' Einzelne Unterrichte');
  controls.append(mode,date,lessonToggle);
  for(const [text,step] of [['‹',-1],['Heute',0],['›',1]]) {
    const button=node('button',text);button.setAttribute('aria-label',step===-1?'Vorheriger Zeitraum':step===1?'Nächster Zeitraum':'Heute');
    button.addEventListener('click',()=>{
      if(!step) date.value=today();
      else if(mode.value==='month') { const day=new Date(date.value+'T00:00:00Z');date.value=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+step,1)).toISOString().slice(0,10); }
      else date.value=advance(date.value,step*7);
      draw();
    }); controls.append(button);
  }
  const grouping=node('select');
  grouping.setAttribute('aria-label','Personen gruppieren nach');
  grouping.append(new Option('Nach Zuordnung gruppieren','assignment'),new Option('Nach Fachbereich gruppieren','department'));
  const groupFilter=node('details',null,'group-filter');
  groupFilter.append(node('summary','Personengruppen ein- und ausblenden'));
  const groupChoices=node('div');
  groupFilter.append(groupChoices);
  const hiddenGroups=new Set();
  controls.append(title,query,department,grouping,groupFilter);
  const legend=node('div',null,'toolbar');controls.after(legend);
  const hiddenStatuses=new Set();
  function draw() {
    if(!validDate(date.value)) return;
    const selected=department.value;
    department.replaceChildren(new Option('Alle Fachbereiche',''),...distinct(rows('2Kp Personal').map(person=>person.Fachbereich)).sort().map(value=>new Option(value,value)));
    department.value=selected;
    const anchor=new Date(date.value+'T00:00:00Z'),monthly=mode.value==='month';
    lessonToggle.hidden=monthly;
    const showLessonEvents=!monthly && showLessons.checked;
    const first=monthly?date.value.slice(0,7)+'-01':advance(date.value,-((anchor.getUTCDay()+6)%7));
    const count=monthly?new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0)).getUTCDate():7;
    const days=Array.from({length:count},(_,index)=>advance(first,index));
    title.textContent=monthly?monthLabel(first):time(first)+' – '+time(days.at(-1));
    const holidays=new Set(days.flatMap(day=>[...trainingHolidays(Number(day.slice(0,4)))]));
    const marks=days.map(day=>[(new Date(day+'T00:00:00Z').getUTCDay()%6===0)?'weekend':'',holidays.has(day)?'holiday':'',day===today()?'today-column':''].filter(Boolean).join(' '));
    let events=modules().filter(row=>!cancelled(row)).map(row=>({
      id:row._id,row,lesson:false,title:eventName(row,false),start:row.Beginn,end:row.Ende || row.Ende_berechnet || row.Beginn,
      status:row.Status,sourceLabel:'Buchungen',color:trainingColors[row.Status] || '#687a54',
      personIds:distinct([...ids(row.Teilnehmer),...detailsFor(row).filter(item=>!cancelled(item)).flatMap(item=>ids(item.Teilnehmer))])
    }));
    if(showLessonEvents) events=lessons().filter(row=>!cancelled(row) && interval(row)).map(row=>({
      id:row._id,row,lesson:true,title:eventName(row,true),start:row.Beginn,end:row.Ende || row.Ende_berechnet,
      status:row.Status,sourceLabel:'Feinplanung',color:trainingColors[row.Status] || '#687a54',personIds:ids(row.Teilnehmer)
    }));
    const initiatives=initiativeEvents();
    events.push(...initiatives.filter(event=>event.sourceId!=='training' && Array.isArray(event.personIds)));
    legend.replaceChildren();
    for(const status of distinct([...events,...initiatives].map(event=>event.status || 'Status offen'))) {
      const button=node('button',status,'legend-toggle');button.setAttribute('aria-pressed',String(!hiddenStatuses.has(status)));
      button.style.borderLeft='10px solid '+(trainingColors[status] || '#687a54');
      button.addEventListener('click',()=>{if(hiddenStatuses.has(status)) hiddenStatuses.delete(status);else hiddenStatuses.add(status);draw();});legend.append(button);
    }
    panel.replaceChildren();
    const active=(event,day)=>{
      const start=dateKey(event.start),end=dateKey(event.end);
      if(!validDate(start)||!validDate(end)) return false;
      return start<=day && end>=day;
    };
    const tooltip=event=>[event.title,event.sourceLabel,time(event.start)+' – '+time(event.end),event.status].filter(Boolean).join(' · ');
    function open(event) {
      if(event.row) {openEvent(event.row,event.lesson);return;}
      openSourceEvent(event);
    }
    function tableBlock(heading,entries) {
      panel.append(node('h3',heading));
      const article=node('article',null,showLessonEvents && heading!=='Vorhaben' ? 'attendance-scroll participant-lessons' : 'attendance-scroll'),table=node('table');table.setAttribute('aria-label',heading);
      table.style.setProperty('--days',count);
      const header=table.createTHead().insertRow();header.append(node('th',heading==='Vorhaben'?'Vorhaben':'Person'));
      days.forEach((day,index)=>{const cell=node('th',new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))+' '+Number(day.slice(-2)),marks[index]);cell.scope='col';header.append(bwMarkWeekStart(cell,day));});
      const body=table.createTBody();
      for(const entry of entries) {
        const row=body.insertRow(),name=node('th',entry.name);name.scope='row';name.title=entry.name;row.append(name);
        const matching=entry.events.filter(event=>!hiddenStatuses.has(event.status || 'Status offen'));
        const lanes=timelineLanes(matching,days,active);
        days.forEach((day,index)=>{
          const cell=node('td',null,marks[index]);
          for(const lane of lanes) {
            const event=lane[index];
            if(!event){cell.append(node('span',null,'booking-slot'));continue;}
            const bar=node('button',null,'booking-bar');bar.type='button';bar.title=tooltip(event);
            if(event.lesson) {
              const rooms=labels(event.row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ');
              if(rooms) bar.title+=' · '+rooms;
              bar.classList.add('participant-lesson-bar');
              bar.textContent=[period(event.row),event.title,rooms].filter(Boolean).join(' · ');
            }bar.setAttribute('aria-label',entry.name+' · '+bar.title);
            bar.style.setProperty('--booking-color',event.color || '#687a54');
            bar.classList.toggle('start',index===0 || lane[index-1]!==event);bar.classList.toggle('end',index===count-1 || lane[index+1]!==event);
            bar.addEventListener('click',()=>open(event));cell.append(bar);
          }
          row.append(cell);
        });
      }
      article.append(table);panel.append(article);
    }
    const categories=initiativeCategories.filter(category=>!hiddenInitiatives.has(category.id));
    if(categories.length) tableBlock('Vorhaben',categories.map(category=>({name:category.label,events:initiatives.filter(event=>event.category===category.id)})));
    const participantIds=new Set([...lessons(),...modules()].filter(row=>!cancelled(row)).flatMap(row=>ids(row.Teilnehmer)));
    for(const event of initiatives) for(const id of event.personIds || []) participantIds.add(id);
    const people=rows('2Kp Personal').filter(person=>participantIds.has(person._id)
      && (!department.value || person.Fachbereich===department.value)
      && [person.Vorname,person.Name].join(' ').toLocaleLowerCase('de').includes(query.value.trim().toLocaleLowerCase('de')))
      .sort((a,b)=>String(a.Name).localeCompare(String(b.Name),'de'));
    const groupOf=person=>grouping.value==='department'
      ? person.Fachbereich || 'Ohne Fachbereich'
      : person.Zuordnung || (person.Zugehörigkeit==='Reachback'?'Externe':person.Zugehörigkeit || 'Ohne Zuordnung');
    const groups=distinct(rows('2Kp Personal').filter(person=>participantIds.has(person._id)).map(groupOf))
      .sort((a,b)=>a.localeCompare(b,'de'));
    const groupKey=group=>grouping.value+':'+group;
    groupChoices.replaceChildren();
    for(const group of groups) {
      const label=node('label'),input=node('input');
      input.type='checkbox';input.checked=!hiddenGroups.has(groupKey(group));
      input.addEventListener('change',()=>{
        if(input.checked) hiddenGroups.delete(groupKey(group)); else hiddenGroups.add(groupKey(group));
        draw();
      });
      label.append(input,group);groupChoices.append(label);
    }
    let visiblePeople=0;
    for(const group of groups) {
      if(hiddenGroups.has(groupKey(group))) continue;
      const groupPeople=people.filter(person=>groupOf(person)===group);
      if(!groupPeople.length) continue;
      visiblePeople+=groupPeople.length;
      tableBlock(group,groupPeople.map(person=>({name:[person.Vorname,person.Name].filter(Boolean).join(' '),
        events:events.filter(event=>event.personIds.includes(person._id))})));
    }
    if(!visiblePeople) panel.append(node('p','Keine Teilnehmer für die gewählten Filter.'));
  }
  for(const input of [mode,date,department,grouping,showLessons]) input.addEventListener('change',draw);
  query.addEventListener('input',draw);
  return draw;
}

function appendTrainingRequest(panel,row,lesson,waiting = false,settings = {}) {
  if(!trainingPermission('anfragen'))return;
  const allowed=settings.allowedIds ? new Set(settings.allowedIds) : null;
  const bookable=booking=>booking?.Status!=='Extern' && booking?.buchbar==='Buchbar' && !cancelled(booking) && freeTrainingPlaces(booking)!==0;
  const canWait=booking=>booking && booking.Status!=='Extern' && ['Buchbar','Nicht mehr buchbar'].includes(booking.buchbar)
    && !cancelled(booking) && freeTrainingPlaces(booking)===0;
  const tableName=waiting?waitTable:requestTable;
  if(waiting && (!waitlistEnabled() || !tables[waitTable] || !canWait(row))) return;
  const parents=(lesson?modules().filter(module=>detailsFor(module).some(item=>item._id===row._id)):[row]).filter(waiting?canWait:bookable);
  const end=dateKey(row.Ende || row.Ende_berechnet || row.Beginn);
  const button=node('button',waiting?'Auf die Warteliste setzen':'Ausbildungsanfrage erstellen','training-request-button');
  button.type='button';
  button.disabled=!parents.length || cancelled(row) || !validDate(end) || end<today();
  panel.append(button);
  if(button.disabled) return;
  function showRequestForm() {
    if(panel.querySelector('.training-request')) return;
    const form=node('form',null,'training-request');
    form.append(node('h4',waiting?'Personen für die Warteliste auswählen':'Teilnehmer anfragen'));
    const target=node('select');target.required=true;target.setAttribute('aria-label','Verknüpfte Buchung');
    target.append(new Option('Buchung auswählen',''),...parents.map(parent=>new Option(requestBookingLabel(parent),parent._id)));
    if(parents.length===1) target.value=parents[0]._id;
    if(!settings.lockTarget) form.append(target);
    if(lesson) form.append(node('p',requestBookingLabel(row)));
    const search=node('input');search.type='search';search.placeholder='Person suchen';search.setAttribute('aria-label','Teilnehmer suchen');
    const list=node('div',null,'request-people'),chosen=new Set(settings.preselected || []),confirmed=new Set();
    const hint=node('p',null,'person-suggestion');hint.setAttribute('role','status');
    let suggestion;
    const output=node('output');output.setAttribute('role','status');
    const submit=node('button',waiting?'Auf Warteliste eintragen':'Anfrage senden');submit.type='submit';
    function drawPeople() {
      list.replaceChildren();
      const query=search.value.trim().toLocaleLowerCase('de'),matching=[];
      const booking=byRow('Buchungen',target.value);
      const already=new Set(ids(booking?.Teilnehmer));
      if(booking) {
        for(const record of linkedRequests(booking).filter(item=>item.Status!=='Abgelehnt')) already.add(requestPerson(record));
        if(waiting) for(const record of linkedRequests(booking,waitTable)) already.add(requestPerson(record));
      }
      for(const id of already) chosen.delete(id);
      for(const person of rows('2Kp Personal').filter(person=>requestPersonAllowed(person,'sehen')).sort((a,b)=>String(a.Name).localeCompare(String(b.Name),'de'))) {
        const name=[person.Vorname,person.Name].filter(Boolean).join(' ');
        if((allowed && !allowed.has(person._id)) || already.has(person._id) || !name.toLocaleLowerCase('de').includes(query)) continue;
        const label=node('label'),input=node('input');input.type='checkbox';input.value=person._id;input.checked=chosen.has(person._id);
        input.disabled=!requestPersonBookable(person);
        if(input.disabled){chosen.delete(person._id);input.checked=false;}
        input.addEventListener('change',()=>{if(input.checked) chosen.add(person._id);else chosen.delete(person._id);});label.append(input,' '+name+(input.disabled?' · Nur sichtbar':''));list.append(label);
        const conflict=canShowRequestConflicts() ? participantConflictText(person._id,booking,settings.conflictLesson || (lesson ? row : null)) : '';
        if(conflict) label.append(node('span',' · Überschneidung: '+conflict,'person-conflict'));
        if(query && !input.disabled && !chosen.has(person._id)) matching.push({id:person._id,name,normalized:name.toLocaleLowerCase('de')});
      }
      matching.sort((a,b)=>Number(b.normalized===query)-Number(a.normalized===query)
        || Number(b.normalized.startsWith(query))-Number(a.normalized.startsWith(query)) || a.normalized.localeCompare(b.normalized,'de'));
      const duplicate=matching[0] && matching.filter(person=>person.normalized===matching[0].normalized).length>1;
      suggestion=duplicate?null:matching[0];
      hint.textContent=duplicate?'Mehrere Personen mit diesem Namen. Bitte in der Liste auswählen.':suggestion?suggestion.name+' · Tab zum Auswählen':query?'Kein passender Name.':'';
      hint.hidden=!hint.textContent;
    }
    search.addEventListener('keydown',event=>{
      if(event.key!=='Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      drawPeople();if(!suggestion) return;
      event.preventDefault();const selected=suggestion;chosen.add(selected.id);search.value='';drawPeople();
      hint.textContent=selected.name+' ausgewählt.';hint.hidden=false;
    });
    search.addEventListener('input',drawPeople);target.addEventListener('change',()=>{chosen.clear();if(external)external.input.value='';drawPeople();});
    const external=!waiting && !allowed ? externalParticipantField('') : null;
    const externalHint=node('p','', 'meta');
    const syncExternal=()=>{
      if(!external)return;
      external.input.disabled=!['text','long-text'].includes(trainingColumns.get(requestTable)?.get('Teilnehmer extern')?.type);
      externalHint.textContent=external.input.disabled?'Textspalte „Teilnehmer extern“ in Anfragen_Ausbildungen freigeben.':'';
    };
    if(requestPersonSearchAllowed())form.append(search,hint,list);
    if(external)form.append(external.label,externalHint);
    syncExternal();
    form.append(submit,output);panel.append(form);drawPeople();
    const generation=audienceGeneration;
    const wanted=[requestTable,...(requestPersonSearchAllowed()?['2Kp Personal']:[]),...(canShowRequestConflicts()?['Abwesenheiten']:[])];
    if(window.parent!==window && wanted.some(table=>!tables[table])) {
      const conflictStatus=node('p','Anfragedaten werden geladen …','meta');
      form.append(conflictStatus);
      void ensureTrainingTables(wanted).then(()=>{
        if(!form.isConnected || generation!==audienceGeneration) return;
        syncExternal();
        conflictStatus.textContent=canShowRequestConflicts() && !tables.Abwesenheiten ? 'Abwesenheiten konnten nicht für die Konfliktprüfung geladen werden.' : '';
        drawPeople();
      });
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(!internalView || !trainingPermission('anfragen') || busy || (waiting && !waitlistEnabled())) return;
      const personIds=[...chosen].filter(id=>!confirmed.has(target.value+':'+id));
      const names=new Map();
      for(const name of externalRequestNames(external?.input.value)){
        const key=trainingNormalize(name);
        if(!names.has(key) && !confirmed.has(target.value+':extern:'+key))names.set(key,name);
      }
      if(!target.value || (!personIds.length && !names.size)){output.textContent='Bitte Buchung und mindestens eine Person auswählen.';return;}
      if(!sdk){output.textContent='Keine Verbindung zu BwTable.';return;}
      if(!waiting && !window.confirm('Hast du die Voraussetzungen für diese Ausbildung für alle ausgewählten Personen geprüft?'))return;
      busy=true;submit.disabled=true;target.disabled=true;search.disabled=true;
      if(external)external.input.disabled=true;
      settings.onSaving?.(true);
      let completed=0;
      try {
        if(personIds.length){
          tables['2Kp Personal']=await loadTable('2Kp Personal');
          if(personIds.some(id=>!requestPersonBookable(byRow('2Kp Personal',id)) || allowed && !allowed.has(id)))
            throw Error('Mindestens eine Person liegt außerhalb des buchbaren Personenkreises.');
        }
        const current=await loadTable('Buchungen');
        tables.Buchungen=current;
        const booking=current.get(target.value);
        const requests=[...(await loadTable(requestTable)).values()];
        await settings.validateBooking?.(booking,requests);
        if(lesson && !requestLessonSupported(booking,row)) throw new Error('Für diesen Einzelunterricht braucht Anfragen_Ausbildungen eine Verknüpfungsspalte Feinplanung.');
        const lessonLink=lesson && trainingColumns.get(requestTable)?.has('Feinplanung') ? {Feinplanung:[row._id]} : {};
        const free=freeTrainingPlaces(booking,requests);
        if(!booking || booking.Status==='Extern' || cancelled(booking) || dateKey(booking.Ende || booking.Beginn)<today()) throw new Error('Die Buchung ist nicht mehr verfügbar.');
        const openRequests=linkedRequests(booking,requestTable,requests).filter(record=>record.Status!=='Abgelehnt');
        const existing=new Set([...ids(booking.Teilnehmer),...openRequests.map(requestPerson)]);
        if(waiting) {
          if(free!==0 || !['Buchbar','Nicht mehr buchbar'].includes(booking.buchbar)) throw new Error('Die Warteliste ist für diese Ausbildung derzeit nicht geöffnet.');
          const waitRows=[...(await loadTable(waitTable)).values()];
          for(const record of linkedRequests(booking,waitTable,waitRows)) existing.add(requestPerson(record));
        }
        if(personIds.some(id=>existing.has(id))) throw new Error('Mindestens eine Person ist bereits angemeldet oder vorgemerkt.');
        if(!waiting && free===0) throw new Error('Diese Ausbildung ist voll. Es wurde keine Anfrage erstellt.');
        if(!waiting && booking.buchbar!=='Buchbar') throw new Error('Diese Ausbildung ist nicht mehr buchbar. Es wurde keine Anfrage erstellt.');
        if(names.size && !['text','long-text'].includes(trainingColumns.get(requestTable)?.get('Teilnehmer extern')?.type))
          throw Error('Bitte die Textspalte „Teilnehmer extern“ freigeben.');
        const existingNames=new Set([
          ...externalRequestNames(booking['Teilnehmer extern']),
          ...openRequests.flatMap(request=>externalRequestNames(request['Teilnehmer extern']))
        ].map(trainingNormalize));
        const pendingNames=[...names].filter(([key])=>!existingNames.has(key));
        const total=personIds.length+pendingNames.length;
        if(!waiting && free!==null && total>free) throw new Error('Noch freie Plätze: '+free+'. Bitte wähle entsprechend weniger Personen aus.');
        const entries=personIds.map(id=>{
          const person=byRow('2Kp Personal',id),unit=requestParticipantUnit(person);
          return {id,rowData:{'2Kp Personal_Teilnehmer':[id],Name:person?.Name || '',Vorname:person?.Vorname || '',
            ...(!waiting && unit ? {Einheit:unit} : {})}};
        }).concat(pendingNames.map(([key,name])=>({id:'extern:'+key,rowData:{'Teilnehmer extern':name,Zugehörigkeit:'Extern'}})));
        for(const {id,rowData} of entries) {
          output.textContent='Anfrage '+(completed+1)+' von '+total+' wird gespeichert …';
          const {data}=await sdk.addRow({tableName,rowData:{
            ...rowData,Buchungen:[target.value],...lessonLink,...(waiting?{Eingang:new Date().toISOString()}:{Status:'Neu'})
          }});
          if(!data?.row?._id) throw new Error('Der Server hat keinen neuen Datensatz bestätigt. Bitte vor erneutem Senden die Tabelle prüfen.');
          confirmed.add(target.value+':'+id);chosen.delete(id);completed++;
          let saved=data.row;
          const verifiedLesson=record=>!lessonLink.Feinplanung || ids(record.Feinplanung ?? record[trainingColumns.get(requestTable)?.get('Feinplanung')?.key]).includes(row._id);
          const verifiedPerson=record=>id.startsWith('extern:')
            ? (record['Teilnehmer extern'] ?? record[trainingColumns.get(requestTable)?.get('Teilnehmer extern')?.key])===rowData['Teilnehmer extern']
            : ids(record['2Kp Personal_Teilnehmer'] ?? record['7a86']).includes(id);
          if(!verifiedPerson(saved) || !ids(saved.Buchungen ?? saved.nj3R).includes(target.value) || !verifiedLesson(saved)) {
            for(let start=0;;start+=100) {
              const check=await sdk.listRows({tableName,start,limit:100});
              if(!Array.isArray(check.data?.results)) throw new Error('Anfrage angelegt, Prüfung nicht möglich. Bitte Tabellenzugriff prüfen.');
              const found=check.data.results.find(item=>item._id===data.row._id);
              if(found){saved=found;break;}
              if(check.data.results.length<100) break;
            }
          }
          if(!verifiedPerson(saved) || !ids(saved.Buchungen ?? saved.nj3R).includes(target.value) || !verifiedLesson(saved)) throw new Error('Anfrage angelegt, Teilnehmer- oder Buchungsverknüpfung nicht bestätigt. Bitte den Datensatz in BwTable prüfen.');
        }
        if(external)external.input.value='';
        output.textContent=completed+(waiting?' Wartelisteneinträge gespeichert.':' Anfrage(n) erstellt.');
      } catch(error) {output.textContent=completed+' Einträge gespeichert. Fehler: '+(error.message || 'Schreibzugriff prüfen.');}
      finally {
        busy=false;submit.disabled=false;target.disabled=false;search.disabled=false;
        syncExternal();
        try {await refresh();}
        finally {settings.onSaving?.(false);}
        drawPeople();
        panel.dispatchEvent(new Event('training-requests-updated'));
        const updated=parents.map(parent=>byRow('Buchungen',parent._id));
        button.disabled=!updated.some(waiting?canWait:bookable);
        submit.disabled=button.disabled;
      }
    });
  }
  button.addEventListener('click',showRequestForm);
  if(settings.showForm) {button.hidden=true;showRequestForm();}
}
