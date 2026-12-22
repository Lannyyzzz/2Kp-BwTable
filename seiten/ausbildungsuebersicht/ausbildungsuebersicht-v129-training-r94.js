'use strict';

const get = id => document.getElementById(id);
const status = get('status');
const tables = {};
let sdk=globalThis.bwAccess?.sdk;
let busy = false;
let selectedPerson;

function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text ?? '';
  if (className) element.className = className;
  return element;
}
function trainingPrivacyLink() {
  const link=node('a','Datenschutzhinweise','training-privacy-link');
  link.href='./datenschutz.html';
  link.target='_blank';
  link.rel='noopener';
  return link;
}

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}
const items = value => Array.isArray(value) ? value : value == null ? [] : [value];
const idOf = item => typeof item === 'string' ? item : item?.row_id ?? item?._id ?? item?.id;
const ids = value => items(value).map(idOf).filter(Boolean);
const display = item => typeof item === 'string' ? item : item?.display_value ?? item?.name;
const distinct = values => [...new Set(values.filter(Boolean))];
const byRow = (table,id) => {
  const row=tables[table]?.get(id);
  return trainingRowVisible(table,row)?row:undefined;
};
function trainingLessonName(row,fallback='Unterricht ohne Bezeichnung'){
  const names=value=>items(value).flatMap(entry=>Array.isArray(entry)?names(entry):
    [String(entry?.display_value ?? entry?.text ?? entry?.name ?? entry ?? '').trim()])
    .filter(name=>name && name!=='[object Object]');
  const column=distinct(names(row?.['Bezeichnung Unterrichte']));
  if(column.length)return column.join(' · ');
  const lessons=distinct(items(row?.Unterrichte ?? row?.Unterricht).flatMap(entry=>
    names(byRow('Unterricht',idOf(entry))?.Bezeichnung || (typeof entry==='object'?display(entry):''))));
  return lessons.join(' · ') || row?.Ausbildungsbezeichnung || fallback;
}
const title = row => row?.Ausbildungsbezeichnung || 'Ausbildung ohne Bezeichnung';
const dateKey = value => String(value ?? '').slice(0,10);
const cancelled = row => /^stor?niert$/i.test(row.Status ?? '');
const finished = row => /^(durchgeführt|abgeschlossen|absolviert)$/i.test(row.Status ?? '');
function today() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
}
function upcoming(row) {
  const end = dateKey(row.Ende || row.Beginn);
  return !cancelled(row) && !finished(row) && /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= today();
}
function time(value) {
  const raw = String(value ?? '');
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/);
  return match ? [match[3]+'.'+match[2]+'.'+match[1],match[4]].filter(Boolean).join(' ') : raw;
}
function period(row) {
  return distinct([time(row.Beginn),time(row.Ende)]).join(' – ') || 'Termin offen';
}
function labels(value,table,field = 'Bezeichnung') {
  if(table==='2Kp Personal' && scopedTrainingPeople)value=items(value).filter(item=>byRow(table,idOf(item)));
  return distinct(items(value).map(item => byRow(table,idOf(item))?.[field] || display(item)));
}
const trainingEditorNames=new Map();
const trainingEditorText=value=>typeof value==='string' && value.trim() && !/^\d+$/.test(value.trim()) ? value.trim() : '';
function trainingEditorName(user){
  const values=[user?.display_name,user?.displayName,user?.full_name,user?.name,user?.display_value];
  return values.map(trainingEditorText).find(Boolean) || '';
}
function trainingEditorIds(value){
  if(typeof value==='string' || typeof value==='number')return [String(value)];
  return [value?.user_id,value?.id,value?._id,value?.username,value?.email]
    .filter(item=>item!=null && item!=='').map(String);
}
async function resolveTrainingEditor(entry){
  const direct=trainingEditorName(entry) || (typeof entry==='string' && /\p{L}.*\s.*\p{L}/u.test(entry) ? trainingEditorText(entry) : '');
  if(direct)return direct;
  const identifiers=trainingEditorIds(entry);
  if(!identifiers.length)return '';
  const person=rows('2Kp Personal').find(row=>items(row.Benutzername)
    .some(item=>trainingEditorIds(item).some(id=>identifiers.includes(id))));
  if(person)return personName(person);
  if(typeof sdk?.resolveUsers!=='function')return '';
  const key=identifiers[0];
  if(!trainingEditorNames.has(key)){
    const query=sdk.resolveUsers({userIds:[key]}).then(({data})=>{
      const users=data?.users ?? data?.results ?? data ?? [];
      if(users[key])return trainingEditorName(users[key]) || trainingEditorText(users[key]);
      return Object.values(users).filter(user=>trainingEditorIds(user).includes(key))
        .map(trainingEditorName).find(Boolean) || '';
    }).catch(()=>{trainingEditorNames.delete(key);return '';});
    trainingEditorNames.set(key,query);
  }
  return trainingEditorNames.get(key);
}
function appendTrainingEditor(host,value,tag='p'){
  const editors=items(value).filter(entry=>entry!=null && entry!=='');
  if(!editors.length)return;
  const line=node(tag,'Letzter Bearbeiter · Name wird geladen …','meta');
  host.append(line);
  void Promise.all(editors.map(resolveTrainingEditor)).then(resolved=>{
    line.textContent='Letzter Bearbeiter · '+(distinct(resolved).join(', ') || 'Name nicht verfügbar');
  }).catch(()=>{line.textContent='Letzter Bearbeiter · Name nicht verfügbar';});
}

const trainingColumns=new Map();

async function loadTable(tableName) {
  const rows = new Map();
  let start = 0;
  for (;;) {
    const {data} = await sdk.listRows({tableName,start,limit:100});
    if (!Array.isArray(data?.results)) throw new Error('Unerwartete Antwort für '+tableName);
    const metadata=Array.isArray(data.metadata)?data.metadata:[];
    if(metadata.length)trainingColumns.set(tableName,new Map(metadata.map(column=>[column.name,column])));
    const columns=trainingColumns.get(tableName);
    for (const raw of data.results) {
      const row = {_id:raw._id,_ctime:raw._ctime};
      for (const [name,[key,options]] of Object.entries(schema[tableName])) {
        const personGroup=tableName==='2Kp Personal' && Object.values(requestPersonFields).includes(name);
        if (!internalView && tableName==='2Kp Personal' && !personGroup && !['Vorname','Name'].includes(name)) continue;
        const fieldKey=columns?.get(name)?.key || key;
        const value = name==='Rollen' && Object.hasOwn(raw,name) ? raw[name] : raw[name] ?? raw[fieldKey];
        const filter=tableName==='Buchungen' && trainingFilterFields.find(def=>def.field===name);
        if(filter){
          const column=columns?.get(name) ?? [...(columns?.values() ?? [])].find(c=>trainingFilterNormalize(c.name)===trainingFilterNormalize(name));
          const choice=trainingFilterChoice(filter,column,value ?? raw[column?.key]);
          (row.trainingFilterIds ??= {})[name]=choice?encodeURIComponent(choice.id):undefined;
          row[name]=choice?.name ?? value;
        }else{
          const column=columns?.get(name);
          const choices=column?.data?.options ?? column?.options;
          const appointmentType=tableName==='Buchungen' && name==='Buchungsart'
            ? choices?.find(option=>String(option.id)===String(value?.id??value))?.name : undefined;
          if(name==='Status'||(tableName==='Module'&&name==='Art')){
            const id=value?.id ?? value;
            row[name]=choices?.find(option=>String(option.id)===String(id))?.name ?? options[id] ?? value?.name ?? value?.display_value ?? value;
          }else if(personGroup){
            const decode=item=>{
              const id=item?.id ?? item;
              return choices?.find(option=>String(option.id)===String(id))?.name ?? options[id] ?? item?.display_value ?? item?.name ?? item;
            };
            row[name]=Array.isArray(value)?value.map(decode):decode(value);
          }else row[name] = appointmentType ?? (typeof value === 'string' && Object.hasOwn(options,value) ? options[value] : value);
        }
      }
      if(tableName==='2Kp Personal' && !trainingPersonVisible(row._id,row))continue;
      rows.set(row._id,row);
    }
    if (data.results.length < 100) return rows;
    start += data.results.length;
  }
}
function trainingRowVisible(table,row){
  if(!row)return false;
  if(table==='Buchungen')return trainingVisible(row);
  if(table==='Module'||table==='Unterricht')return artAllowed(row,table);
  if((table==='Feinplanung'||table==='Ausbildungen')&&!lessonsAllowed(row))return false;
  if(table==='Planen' && !bookingModulesAllowed(row))return false;
  if(!hasTrainingFilter && !trainingAccess?.moduleRestricted)return true;
  if(table!=='Feinplanung')return true;
  const parents=ids(row.Buchungen);
  if(parents.length)return parents.some(id=>trainingVisible(tables.Buchungen?.get(id)));
  if(row.Buchungsart==='Raumbuchung')return true;
  return [...(tables.Buchungen?.values() ?? [])].some(booking=>trainingVisible(booking) && ids(booking.Feinplanung).includes(row._id));
}
const rows = name => [...(tables[name]?.values() ?? [])].filter(row=>trainingRowVisible(name,row));
function sorted(records) {
  return [...records].sort((a,b)=>String(a.Beginn ?? '').localeCompare(String(b.Beginn ?? '')));
}
function detailsFor(booking) {
  const direct = new Set(ids(booking.Feinplanung));
  return sorted(rows('Feinplanung').filter(row => !cancelled(row)
    && (direct.has(row._id) || ids(row.Buchungen).includes(booking._id))));
}
function bookingCard(booking) {
  const card = node('details',null,'card');
  const summary = node('summary');
  const modules = labels(booking.Module,'Module');
  const topics = labels(booking.Unterrichte,'Unterricht');
  summary.append(node('strong',title(booking)),node('span',period(booking)+' · '+(booking.Status || 'Status offen'),'meta'));
  if (modules.length) summary.append(node('span',modules.join(' · '),'meta'));
  if (topics.length) summary.append(node('span',topics.join(' · '),'meta'));
  card.append(summary);
  if (booking['Ergänzende Angaben']) card.append(node('p',booking['Ergänzende Angaben']));
  card.append(node('h3','Feinplanung'));
  const details = detailsFor(booking);
  for (const detail of details) {
    const roomNames = labels(detail.Raum,'Räume','Eindeutiger Name der Ressource');
    const entry = node('div',null,'entry');
    entry.append(node('strong',trainingLessonName(detail,'Planungseintrag')));
    entry.append(node('div',period(detail)+' · '+(roomNames.join(', ') || 'Raum offen')));
    const notes=finePublicNotes(detail['Ergänzende Angaben']);
    if(notes) entry.append(node('div',notes));
    card.append(entry);
  }
  if (!details.length) card.append(node('p','Keine Feinplanung hinterlegt.','empty'));
  return card;
}
function renderBookings() {
  const term = get('booking-search').value.trim().toLowerCase();
  const matches = sorted(rows('Buchungen').filter(row => upcoming(row)
    && [title(row),...labels(row.Module,'Module'),...labels(row.Unterrichte,'Unterricht')].join(' ').toLowerCase().includes(term)));
  get('bookings').replaceChildren(...(matches.length ? matches.map(bookingCard) : [node('p','Keine kommenden Ausbildungen gefunden.','empty')]));
}
function personName(person) {
  return [person.DGrad,person.Vorname,person.Name].filter(Boolean).join(' ') || 'Person ohne Namen';
}
function renderPeople() {
  const term = get('person-search').value.trim().toLowerCase();
  const people = rows('2Kp Personal').filter(person => (personName(person)+' '+(person.Fachbereich || '')).toLowerCase().includes(term))
    .sort((a,b)=>(a.Name || '').localeCompare(b.Name || '','de'));
  get('person-cards').replaceChildren(...people.map(person => {
    const card = node('article',null,'card');
    const button = node('button',personName(person));
    button.type = 'button';
    button.setAttribute('aria-pressed',String(person._id === selectedPerson));
    button.addEventListener('click',() => {
      selectedPerson = person._id;
      renderPeople();
      renderPerson();
      get('person-detail').querySelector('h2')?.focus();
    });
    card.append(button,node('span',[person.Fachbereich,labels(person.Rollen,'Rollen').join(', ')].filter(Boolean).join(' · '),'meta'));
    return card;
  }));
  if (!people.length) get('person-cards').append(node('p','Keine passenden Personen gefunden.','empty'));
}
function listCard(heading, values, fallback) {
  const card = node('article',null,'card');
  card.append(node('h3',heading));
  if (values.length) {
    const list = node('ul');
    for (const value of values) list.append(node('li',value));
    card.append(list);
  } else card.append(node('p',fallback,'empty'));
  return card;
}
function stars(role) {
  const value = role.Ausbildungshöhe;
  const count = Number(value);
  if (value == null || value === '' || !Number.isInteger(count) || count < 0 || count > 10) return '';
  return count ? '★'.repeat(count)+' ('+count+')' : '0 Sterne';
}
function renderPerson() {
  const panel = get('person-detail');
  panel.replaceChildren();
  const person = byRow('2Kp Personal',selectedPerson);
  if (!person) return;
  const name = node('h2',personName(person));
  name.tabIndex = -1;
  panel.append(name);
  const relatedIds = new Set(ids(person.Ausbildungen));
  const records = rows('Ausbildungen').filter(row => relatedIds.has(row._id)
    || ids(row['2Kp Personal_Teilnehmer']).includes(person._id));
  const completed = records.filter(finished);
  const done = distinct([...labels(person['Absolvierte Unterrichte'],'Unterricht'),
    ...completed.flatMap(row => labels(row.Unterricht,'Unterricht').length ? labels(row.Unterricht,'Unterricht') : [title(row)])]);
  const doneIds = new Set([...ids(person['Absolvierte Unterrichte']),...completed.flatMap(row=>ids(row.Unterricht))]);
  const pending = distinct(items(person['Pflicht Unterrichte']).filter(item => !doneIds.has(idOf(item)))
    .flatMap(item => labels(item,'Unterricht')).filter(label => !done.includes(label)));
  const future = sorted(rows('Buchungen').filter(row => upcoming(row)
    && (ids(row.Teilnehmer).includes(person._id) || detailsFor(row).some(detail=>ids(detail.Teilnehmer).includes(person._id)))));
  const futureDetails = sorted(rows('Feinplanung').filter(row=>upcoming(row) && ids(row.Teilnehmer).includes(person._id)
    && !future.some(booking=>detailsFor(booking).includes(row))));
  const grid = node('div',null,'grid');
  grid.append(listCard('Absolviert',done,'Keine absolvierten Ausbildungen in den geladenen Daten.'),
    listCard('Offene Pflichtunterrichte',pending,person['Pflicht Unterrichte'] == null ? 'Pflichtunterrichte sind im Tabellenabruf nicht verfügbar.' : 'Keine offenen Pflichtunterrichte gefunden.'),
    listCard('Kommende persönliche Termine',distinct([...future.map(row=>period(row)+' · '+title(row)),
      ...futureDetails.map(row=>period(row)+' · '+trainingLessonName(row)),
      ...records.filter(upcoming).map(row=>period(row)+' · '+trainingLessonName(row))]),
      'Keine kommenden Termine mit dieser Person gefunden.'));
  panel.append(grid);
  renderRoles(panel,person);
}
function renderRoles(panel,person,onSave) {
  if (!internalView || !approvalVisible) return;
  const form = node('form');
  const fieldset = node('fieldset');
  fieldset.append(node('legend','Ausbildungsrollen'));
  const selected = new Set(ids(person.Rollen));
  if (person.Rollen === undefined) {
    panel.append(node('p','Die Spalte „Rollen“ ist im Tabellenabruf nicht verfügbar.','error'));
    return;
  }
  const inputs = [];
  for (const role of rows('Rollen').sort((a,b)=>(a.Bezeichnung || '').localeCompare(b.Bezeichnung || '','de'))) {
    const label = node('label',null,'role');
    const input = node('input');
    input.type = 'checkbox';
    input.name = 'roles';
    input.value = role._id;
    input.checked = selected.has(role._id);
    inputs.push(input);
    label.append(input,node('span',role.Bezeichnung || 'Rolle ohne Namen'),node('span',stars(role),'stars'));
    fieldset.append(label);
  }
  const output = node('output');
  output.setAttribute('role','status');
  const save = node('button','Rollen speichern');
  save.type = 'submit';
  save.disabled = !inputs.length;
  fieldset.append(save,output);
  form.append(fieldset);
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || !internalView || !approvalVisible) return;
    if (!sdk) {output.textContent = 'BwTable ist noch nicht verbunden.';return;}
    busy = true;
    fieldset.disabled = true;
    output.textContent = ' Rollen werden gespeichert …';
    try {
      const known = new Set(rows('Rollen').map(role=>role._id));
      const wanted = new Set(inputs.filter(input=>input.checked).map(input=>input.value));
      const before = await loadTable('2Kp Personal');
      const current = before.get(person._id);
      if (!current || current.Rollen === undefined) throw new Error('Person oder Rollenfeld konnte nicht erneut gelesen werden.');
      const actual = new Set(ids(current.Rollen));
      if ([...known].some(id=>selected.has(id) !== actual.has(id))) {
        throw new Error('Die Rollen wurden zwischenzeitlich geändert. Bitte aktualisieren.');
      }
      for (const id of actual) if (!known.has(id)) wanted.add(id);
      if (wanted.size !== actual.size || [...wanted].some(id=>!actual.has(id))) {
        await sdk.updateRow({tableName:'2Kp Personal',rowId:person._id,rowData:{Rollen:[...wanted]}});
      }
      const after = await loadTable('2Kp Personal');
      const confirmed = new Set(ids(after.get(person._id)?.Rollen));
      if (after.get(person._id)?.Rollen === undefined || confirmed.size !== wanted.size || [...wanted].some(id=>!confirmed.has(id))) {
        throw new Error('BwTable hat die Rollenverknüpfung nicht bestätigt. Bitte die Spalte „Rollen“ in „2Kp Personal“ prüfen.');
      }
      tables['2Kp Personal'] = after;
      renderPeople();
      renderPerson();
      onSave?.();
      message('Rollen gespeichert und erneut aus BwTable gelesen.');
    } catch (error) {
      output.textContent = ' '+(error.message || 'Rollen konnten nicht gespeichert werden.');
    } finally {
      fieldset.disabled = false;
      busy = false;
    }
  });
  panel.append(form);
}
const coreTables=['Buchungen','Module','Unterricht'];
const qualificationTables=['Feinplanung','Unterricht','2Kp Personal','Ausbildungen','Rollen'];
const examTables=['Feinplanung','Unterricht','2Kp Personal','Ausbildungen'];
const tableLoads=new Map();
const tableErrors=new Map();
let audienceGeneration=0;
let sdkLoading;

async function connectTraining() {
  if(sdk) return sdk;
  if(!sdkLoading) {
    sdkLoading=(async()=>{
      const client=new HTMLPageSDK();
      let timer;
      try {
        await Promise.race([client.init(),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(new Error('Keine Antwort bei der SDK-Initialisierung.')),10000);
        })]);
        sdk=client;
        void globalThis.bwCurrentUser?.(sdk);
        return sdk;
      } catch(error) {globalThis.bwCurrentUserUnavailable?.();throw error;} finally {clearTimeout(timer);}
    })().finally(()=>{sdkLoading=null;});
  }
  return sdkLoading;
}

function resetAudienceLoads() {
  audienceGeneration++;
  tableLoads.clear();
  tableErrors.clear();
  delete tables['2Kp Personal'];
}

async function ensureTrainingTables(names,{force=false}={}) {
  if(window.parent===window) return;
  const generation=audienceGeneration;
  const allowed=internalView ? names : names.filter(name=>externalTables.has(name) ||
    canSeeOwnLessons() && activeTrainingPage()==='own-lessons' && name==='Räume');
  await Promise.all([...new Set(allowed)].map(name=>{
    if(tableLoads.has(name)) return tableLoads.get(name);
    if(!force && tables[name]) return;
    tableErrors.delete(name);
    const pending=(async()=>{
      try {
        await connectTraining();
        if(generation!==audienceGeneration) return;
        const data=await loadTable(name);
        if(generation===audienceGeneration) tables[name]=data;
      } catch(error) {
        if(generation===audienceGeneration) tableErrors.set(name,error.message || 'Abruf fehlgeschlagen');
      } finally {
        if(generation===audienceGeneration) tableLoads.delete(name);
      }
    })();
    tableLoads.set(name,pending);
    return pending;
  }));
}

function activeTrainingPage() {
  return [...document.querySelectorAll('nav button')].find(button=>button.hasAttribute('aria-current'))?.dataset.page
    || 'dashboard';
}

function showTrainingLoadErrors() {
  if(tableErrors.size) message('BwTable: Abruf fehlgeschlagen für '+[...tableErrors.keys()].join(', ')+'.',true);
  else if(sdk) message('BwTable verbunden · SDK 1.0.2');
}

async function loadDashboardExtras(force=false) {
  if(!internalView || !approvalVisible) return;
  const generation=audienceGeneration;
  const render=()=>{
    if(generation===audienceGeneration && internalView && approvalVisible) {
      renderDashboard();
      showTrainingLoadErrors();
    }
  };
  const pending=[ensureTrainingTables([requestTable],{force}).then(render),
    ensureTrainingTables(examTables,{force}).then(render)];
  renderDashboard();
  await Promise.all(pending);
}

async function loadTrainingPage(page,forceSources=false) {
  const view={
    year:{tables:[],render:renderTrainingYear},
    curriculum:{tables:['Unterricht','2Kp Personal'],render:curriculumRender,feedback:'curriculum-modules'},
    completion:{tables:examTables,render:renderTrainingCompletion,feedback:'completion-results'},
    timeline:{tables:['Feinplanung'],render:drawTimeline},
    training:{tables:[],render:renderBookings},
    qualifications:{tables:qualificationTables,render:renderQualificationOverview,feedback:'qualification-results'},
    exams:{tables:examTables,render:renderExamResults,feedback:'exam-results'},
    requests:{tables:[requestTable,'2Kp Personal'],render:renderRequestsOverview,feedback:'requests-results'},
    'own-lessons':{tables:['Feinplanung','Unterricht','Räume','2Kp Personal'],render:renderOwnInstructorLessons,feedback:'own-lessons-results'},
    fine:{tables:['Unterricht','2Kp Personal','Feinplanung','Räume'],render:renderFinePlanning,feedback:'fine-board'},
    planning:{tables:['Unterricht','2Kp Personal'],render:renderPlanningChoices},
    'booking-edit':{tables:[],render:renderBookingEditor},
    'external-planning':{tables:['Unterricht','2Kp Personal'],render:renderExternalPlanningChoices},
    participants:{tables:['Feinplanung','2Kp Personal'],render:drawParticipants,feedback:'participants-grid'},
    issues:{tables:['Feinplanung','2Kp Personal','Räume'],render:renderIssues,feedback:'issue-list'}
  }[page];
  if(!view) return;
  const generation=audienceGeneration;
  const missing=[...coreTables,...view.tables].filter(name=>!tables[name]);
  if(window.parent!==window && missing.length && view.feedback) {
    get(view.feedback).replaceChildren(node('p','BwTable-Daten werden geladen …','meta'));
  }
  const pending=ensureTrainingTables([...coreTables,...view.tables]);
  await pending;
  if(generation!==audienceGeneration || activeTrainingPage()!==page) return;
  view.render();
  showTrainingLoadErrors();
  if(internalView && ['timeline','participants'].includes(page)) {
    await loadInitiativeTables(forceSources);
    if(generation===audienceGeneration && activeTrainingPage()===page) view.render();
  }
}

async function refresh({force=true}={}) {
  if(busy) return;
  if(window.parent===window) {
    message('Diese Seite als HTML-Seite in BwTable öffnen.');
    return;
  }
  const generation=audienceGeneration;
  const button=get('refresh');
  button.disabled=true;
  if(!tables.Buchungen) message('Buchungen werden geladen …');
  try {
    const cached=force ? Object.keys(tables).filter(name=>!coreTables.includes(name)) : [];
    const wasCached=ensureTrainingTables(cached,{force});
    await ensureTrainingTables(coreTables,{force});
    if(generation!==audienceGeneration) return;
    trackBookingChanges();
    renderBookings();
    renderDashboard();
    showTrainingLoadErrors();
    if(activeTrainingPage()==='dashboard') void loadDashboardExtras();
    await Promise.all([loadTrainingPage(activeTrainingPage(),force),
      force && internalView && ensureTrainingTables([requestTable,waitTable].filter(name=>cached.includes(name)))]);
    void wasCached.then(()=>{
      if(generation!==audienceGeneration) return;
      renderDashboard();
      showTrainingLoadErrors();
    });
  } catch(error) {
    if(generation===audienceGeneration)message('Ausbildungsübersicht konnte nicht geladen werden: '+(error.message || 'Unbekannter Fehler'),true);
  } finally {
    if(generation===audienceGeneration) button.disabled=false;
  }
}
const trainingScrollPositions=new Map();
let trainingNavigation=0;
function trainingViewScroll(page,restore=false) {
  if(!page) return;
  if(!restore) {
    trainingScrollPositions.set(page,{top:window.scrollY || 0,sections:[...get(page).querySelectorAll(
      '.fine-scroll,.attendance-scroll,.calendar-hour-scroll')].map(element=>[element.scrollLeft,element.scrollTop])});
    return;
  }
  const saved=trainingScrollPositions.get(page);
  window.scrollTo?.(0,saved?.top || 0);
  if(saved) [...get(page).querySelectorAll('.fine-scroll,.attendance-scroll,.calendar-hour-scroll')].forEach((element,index)=>{
    const position=saved.sections[index];
    if(position) [element.scrollLeft,element.scrollTop]=position;
  });
}
for (const button of document.querySelectorAll('nav button')) button.addEventListener('click',()=>{
  if(button.dataset.page==='external-planning'){
    if(!trainingPermission('planung-extern'))return;
  }else if(button.dataset.page==='booking-edit'){
    if(!canEditBooking())return;
  }else if(button.dataset.page==='own-lessons'){
    if(!canSeeOwnLessons())return;
  }else if(!internalView && !['dashboard','timeline','training','year'].includes(button.dataset.page))return;
  if(['requests','planning','exams','fine','completion','curriculum'].includes(button.dataset.page) && !approvalVisible) return;
  if(button.dataset.page==='planning' && !canPlanInternally())return;
  const previous=activeTrainingPage(),navToken=++trainingNavigation;
  if(previous!==button.dataset.page) trainingViewScroll(previous);
  for (const tab of document.querySelectorAll('nav button')) {
    get(tab.dataset.page).hidden = tab !== button;
    if (tab === button) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  if(previous!==button.dataset.page) trainingViewScroll(button.dataset.page,true);
  if(button.dataset.page==='dashboard') void loadDashboardExtras();
  else void loadTrainingPage(button.dataset.page).then(()=>{
    if(navToken===trainingNavigation && previous!==button.dataset.page) trainingViewScroll(button.dataset.page,true);
  });
});
const originalBookingRender = renderBookings;
get('booking-search').addEventListener('input',originalBookingRender);
get('person-search').addEventListener('input',renderPeople);
get('refresh').addEventListener('click',refresh);
