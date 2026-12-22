(()=>{
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
let calendarDate=new Date(today()+'T00:00:00Z'), mode='month',showInitiatives=true;
try{showInitiatives=localStorage.getItem('basis-jv-abschnitt')!=='hidden'}catch{}
const displayDate=new Intl.DateTimeFormat('de-DE',{timeZone:'UTC'}),hiddenTimelineKinds=new Set();
const element=(tag,text,cls)=>Object.assign(document.createElement(tag),{textContent:text??'',className:cls||''});
const formatCalendarRange=e=>displayDate.format(new Date(e.start))+' – '+displayDate.format(new Date(e.end));
const initiativeCategories = [
  {id:'Kompanie',label:'Kompanie',color:'#687a54'},
  {id:'ARAA',label:'ARAA',color:'#376b78'},
  {id:'Projekt 424',label:'Projekt 424',color:'#c18a3c'},
  {id:'Industrieausbildung',label:'Industrieausbildung',color:'#427d70'},
  {id:'Bataillon',label:'Bataillon',color:'#7a4c5d'},
  {id:'Ausbildung ARAA',label:'Ausbildung ARAA',color:'#687a54'}
];
const trainingStatusOptions = [
  {id:'977762',name:'in Planung',color:'#B7CEF9'},
  {id:'234042',name:'Planung abgeschlossen',color:'#DEF7C4'},
  {id:'686155',name:'Durchgeführt',color:'#59CB74'},
  {id:'565328',name:'Storniert',color:'#F4667C'}
];
const trainingColors = new Map(trainingStatusOptions.map(({name,color}) => [name,color]));
const hiddenInitiativeCategories = new Set();
try { for(const key of JSON.parse(localStorage.getItem("basis-jv-kategorien")||"[]"))if(typeof key==="string"&&!key.startsWith("kat:"))hiddenInitiativeCategories.add(key); } catch {}

function holidayDates(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const h = (19*a + b - d - Math.floor((b - Math.floor((b+8)/25)+1)/3) + 15) % 30;
  const l = (32 + 2*(b%4) + 2*Math.floor(c/4) - h - c%4) % 7;
  const m = Math.floor((a+11*h+22*l)/451);
  const easter = h+l-7*m+114;
  const dates = new Set(['01-01','05-01','10-03','10-31','12-25','12-26'].map(day => year+'-'+day));
  for (const offset of [-2,1,39,50]) {
    dates.add(new Date(Date.UTC(year,Math.floor(easter/31)-1,easter%31+1+offset)).toISOString().slice(0,10));
  }
  return dates;
}
function calendarEventActiveOn(event,day) {
  return event.start <= day && day <= event.end;
}
function initiativeTooltip(event) {
  return [event.title || event.category,formatCalendarRange(event),event.status,event.sourceLabel].filter(Boolean).join(' · ');
}
const initiativeStatusKey = event => 'Ausbildung · ' + event.status;

window.yearTimeline=(host,projects,assignments,ports,linkedIds,open,trainingRows,categoryOptions=[],currentCategory="Alle")=>{
 host.className='yearTime';host.innerHTML=`<div class="toolbar"><label>Ansicht <select id="timeline-mode"><option value="month">Monat</option><option value="week">Woche</option></select></label><button id="timeline-today">Heute</button><button id="prev-month">Voriger Monat</button><h2 id="month-title"></h2><button id="next-month">Nächster Monat</button></div>
<p class="muted">Rote Linie: heute · Grau: Wochenende · Beige: Feiertag in Niedersachsen</p>
<div class="toolbar"><div id="initiative-options" class="timeline-legend" role="group" aria-label="Vorhaben-Zeitstrahlen"></div></div>
<div class="toolbar"><div id="timeline-legend" class="timeline-legend"></div></div>
<div id="timeline-grid"></div><dialog id="booking-details"><form method="dialog"><button>Schließen</button></form><div id="booking-detail-rows"></div></dialog>`;
 const byId=id=>host.querySelector('#'+id),timelineMode=byId('timeline-mode');
 timelineMode.value=mode;
 const datePart=v=>String(v||'').slice(0,10);
 const initiativeUnits=[...new Set([...categoryOptions,...projects.map(r=>projectKindName(r.Kategorie))])];
 const harborEvents=annualHarborEvents(projects,ports,linkedIds);
 const annual=annualInitiativeEvents(projects,assignments,linkedIds).map(e=>({...e,sourceLabel:'Vorhaben'}));
 let trainingEvents;
  trainingEvents = trainingRows.filter(row => !['storniert','stoniert'].includes(String(row.Status ?? '').trim().toLowerCase()))
    .flatMap(row => ['kat:ARAA'].map(category=>({
      id:row._id,title:String(row.Ausbildungsbezeichnung ?? '').trim() || 'Ausbildung ohne Bezeichnung',
      category,start:datePart(row.Beginn),end:datePart(row.Ende || row.Beginn),
      personIds:linkedIds(row,'Teilnehmer'),status:row.Status || 'Ohne Status',
      color:trainingColors.get(row.Status) ?? '#687a54'
    }))).filter(event => /^\d{4}-\d{2}-\d{2}$/.test(event.start)
      && /^\d{4}-\d{2}-\d{2}$/.test(event.end) && event.start <= event.end
      && Number.isFinite(Date.parse(event.start)) && Number.isFinite(Date.parse(event.end)));

 const initiatives=[...annual,...trainingEvents.map(e=>({...e,sourceId:'training',sourceLabel:'Buchungen'}))];
function visibleInitiativeCategories() {
  return allInitiativeCategories().filter(category => !hiddenInitiativeCategories.has(category.id));
}
function allInitiativeCategories(){
  const categories=new Map();
  const colors=['#385e6f','#806c39','#62774f','#7a4c5d','#427d70'];
  for(const [index,id] of initiativeUnits.entries())if(currentCategory==="Alle"||id===currentCategory)
    categories.set('kat:'+id,{id:'kat:'+id,label:id,color:colors[index%colors.length]});
  for(const e of trainingEvents)if(!categories.has(e.category))categories.set(e.category,{id:e.category,label:'Ausbildung · '+e.category,color:e.color});
  return [...categories.values()];
}
function makeTimelineLegendToggle(key,definition,pressed,toggle) {
  const button = element('button',undefined,'legend-toggle');
  button.type = 'button';
  button.dataset.legendKey = key;
  button.setAttribute('aria-pressed',String(pressed));
  button.addEventListener('click',toggle);
  const swatch = element('i');
  swatch.style.setProperty('--booking-color',definition.color);
  swatch.setAttribute('aria-hidden','true');
  button.append(swatch,definition.label);
  return button;
}

function renderInitiativeOptions(container=byId('initiative-options')) {
  if(!container)throw Error('Das Seitenelement initiative-options fehlt. Bitte das vollständige Anwesenheitspaket hochladen.');
  container.replaceChildren(...allInitiativeCategories().filter(c=>!c.id.startsWith('kat:')).map(category=>makeTimelineLegendToggle(
    category.id,category,!hiddenInitiativeCategories.has(category.id),()=>{
      if(hiddenInitiativeCategories.has(category.id))hiddenInitiativeCategories.delete(category.id);
      else hiddenInitiativeCategories.add(category.id);
      try {
        localStorage.setItem('basis-jv-kategorien',JSON.stringify([...hiddenInitiativeCategories]));
      } catch {}
      renderTimeline();
      [...container.children].find(button=>button.dataset.legendKey===category.id)?.focus();
    }
  )));

}

function openInitiativeDetails(events) {
  const details = byId('booking-detail-rows');
  details.replaceChildren();
  for (const event of events) {
    const card = element('article');
    card.append(
      element('h3',event.title || event.category),
      element('p','Ebene · ' + event.category),
      element('p',formatCalendarRange(event)),
      element('p','Quelle · ' + event.sourceLabel)
    );
    if (event.description) card.append(element('p',event.description));
    if (event.status) card.append(element('p','Status · ' + event.status));
    const id=event.harbor?linkedIds(ports.find(r=>r._id===event.id),'Vorhaben')[0]:event.id;
    const project=projects.find(r=>r._id===id);
    if(project&&event.sourceId!=='training'){
      const go=element('button','Vorhaben öffnen');go.onclick=()=>{byId('booking-details').close();open(project)};card.append(go);
    }
    details.append(card);
  }
  byId('booking-details').showModal();
}

 function renderTimeline(){
  const year = calendarDate.getUTCFullYear();
  const month = calendarDate.getUTCMonth();
  const week = timelineMode.value === 'week';
  const firstDay = week ? calendarDate.getUTCDate() - (calendarDate.getUTCDay() + 6) % 7 : 1;
  const count = week ? 7 : new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const days = Array.from({length:count},(_,i) => new Date(Date.UTC(year,month,firstDay+i)));
  byId('month-title').textContent = week
    ? displayDate.format(days[0]) + ' – ' + displayDate.format(days[6])
    : new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(calendarDate);
  byId('prev-month').textContent = week ? 'Vorige Woche' : 'Voriger Monat';
  byId('next-month').textContent = week ? 'Nächste Woche' : 'Nächster Monat';
  const holidays = new Set(days.map(day => day.getUTCFullYear()).filter((value,index,years) =>
    years.indexOf(value) === index).flatMap(value => [...holidayDates(value)]));
  const keys = days.map(day => day.toISOString().slice(0,10));
  const currentDay = today();

 const panel=byId('timeline-grid'),kindDefinitions=new Map();
  panel.replaceChildren();
  const legend = byId('timeline-legend');
  legend.replaceChildren();
  const legendDefinitions = new Map(kindDefinitions);
  for (const event of initiatives) {
    if (event.sourceId === 'training') {
      const key = initiativeStatusKey(event);
      legendDefinitions.set(key,{label:key,color:event.color});
    }
  }
  for (const [key,definition] of legendDefinitions) {
    legend.append(makeTimelineLegendToggle(key,definition,!hiddenTimelineKinds.has(key),()=>{
      if (hiddenTimelineKinds.has(key)) hiddenTimelineKinds.delete(key);
      else hiddenTimelineKinds.add(key);
      renderTimeline();
      [...legend.children].find(button => button.dataset.legendKey === key)?.focus();
    }));
  }
  renderInitiativeOptions();
  const styles = days.map((day,i) => [
    holidays.has(keys[i]) ? 'holiday' : [0,6].includes(day.getUTCDay()) ? 'weekend' : '',
    keys[i] === currentDay ? 'today-column' : ''
  ].filter(Boolean).join(' '));
  const weekday = new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'});
  const visibleInitiatives = visibleInitiativeCategories();
  const heading=element('h3');
  const toggle=element('button','Vorhaben','initiative-heading-toggle');
  toggle.type='button';
  toggle.setAttribute('aria-expanded',String(showInitiatives));
  toggle.setAttribute('aria-controls','initiative-timeline-section');
  toggle.addEventListener('click',()=>{
    showInitiatives=!showInitiatives;
    try {localStorage.setItem('basis-jv-abschnitt',showInitiatives?'visible':'hidden');} catch {}
    renderTimeline();
    byId('timeline-grid').querySelector('.initiative-heading-toggle')?.focus();
  });
  heading.append(toggle);panel.append(heading);
  const initiativeSection=element('div');
  initiativeSection.id='initiative-timeline-section';
  initiativeSection.dataset.rendererVersion='V9';
  initiativeSection.hidden=!showInitiatives;
  panel.append(initiativeSection);
  if (showInitiatives && visibleInitiatives.length) {
    const visibleEvents = initiatives.filter(event => event.end >= keys[0] && event.start <= keys.at(-1)
      && (event.sourceId !== 'training' || !hiddenTimelineKinds.has(initiativeStatusKey(event))));
    const grid = element('table');
    grid.setAttribute('aria-label','Vorhaben');
    const header = grid.createTHead().insertRow();
    header.append(element('th','Vorhaben'));
    days.forEach((day,i) => {
      const cell = element('th',weekday.format(day)+' '+day.getUTCDate()+'.',styles[i]);
      cell.scope = 'col';
      header.append(bwMarkWeekStart(cell,day));
    });
    const body = grid.createTBody();
    for (const category of visibleInitiatives) {
      const row = body.insertRow();
      const title = element('th',category.label);
      title.scope = 'row';
      row.append(title);
      const categoryEvents = [...visibleEvents,...harborEvents].filter(event => event.category === category.id);
      const eventsByDay = keys.map(day => categoryEvents.filter(event => calendarEventActiveOn(event,day)));
      eventsByDay.forEach((events,i) => {
        const cell = element('td',undefined,styles[i]);
        if (events.length) {
          const first = events[0];
          const extra = events.length - 1;
          const bar = element('button',undefined,'booking-bar initiative-bar');
          if (events.some(event=>event.harbor)) bar.append(element('span','⚓','initiative-count'));
          if (extra) bar.append(element('span','+' + extra,'initiative-count'));
          bar.type = 'button';
          bar.title = events.map(initiativeTooltip).join('\n');
          bar.setAttribute('aria-label',events.length > 1 ? events.length + ' Einträge. ' + bar.title : bar.title);
          bar.classList.toggle('start',!eventsByDay[i-1]?.length);
          bar.classList.toggle('end',!eventsByDay[i+1]?.length);
          bar.style.setProperty('--booking-color',first.color || category.color);
          bar.addEventListener('click',() => openInitiativeDetails(events));
          cell.append(bar);
        } else {
          cell.setAttribute('aria-label','Kein Vorhaben');
        }
        row.append(cell);
      });
    }
    const scroll = element('article',undefined,week ? 'timeline-scroll week initiative-timeline' : 'timeline-scroll initiative-timeline');
    scroll.append(grid);
    initiativeSection.append(scroll);
  }

 }
 timelineMode.onchange=()=>{mode=timelineMode.value;renderTimeline()};
 byId('timeline-today').onclick=()=>{calendarDate=new Date(today()+'T00:00:00Z');renderTimeline()};
 for(const [id,n] of [['prev-month',-1],['next-month',1]])byId(id).onclick=()=>{
 if(mode==='week')calendarDate.setUTCDate(calendarDate.getUTCDate()+7*n);else calendarDate.setUTCMonth(calendarDate.getUTCMonth()+n,1);
 renderTimeline()};
 renderTimeline();
};
})();
