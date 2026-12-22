'use strict';

Object.assign(schema.Buchungen,{
  Buchungseingang:['0m92',{
    '427946':'Extern','224223':'1./912','925579':'2./912','696884':'3./912',
    '457892':'4./912','607269':'5./912','230104':'StZg/912'
  }]
});
schema.Buchungen.Status[1]['623164']='Neu';
schema.Buchungen.Status[1]['383090']='Extern';
schema.Buchungen.Bearbeiter=['_last_modifier',{}];
schema.Feinplanung.Bearbeiter=['_last_modifier',{}];
schema.Unterricht['BAZ Module']=['VpD7',{}];

schema['2Kp Personal'].Einheit=['eIXB',{"735792":"2./912","145130":"StZg","160294":"4./912","466463":"5./912","839365":"3./912","890306":"FAZS","786714":"1./912","613003":"OKER","99101":"OSTE","61107":"Keine","41645":"932","110010":"931","487052":"ZUST","748376":"KdoAW","898193":"AusbZ CIR","920760":"4./932","956193":"CIMIC","189253":"DZE","807044":"911","568601":"3./911"}];
schema['2Kp Personal'].Benutzername=['681e',{}];
const planningTab=get('planning-tab');
const externalPlanningRequestMarker='Externe Planung';
const isExternalPlanningRequest=row=>row?.Name===externalPlanningRequestMarker
  && !ids(row['2Kp Personal_Teilnehmer']).length && !row['Teilnehmer extern'];
const originOrExternal=origin=>Object.values(schema.Buchungen.Buchungseingang[1]).includes(origin)?origin:'Extern';

function canPlanInternally(){
  return internalView && approvalVisible && !!trainingAccess.personId && trainingPermission('buchungsplanung');
}

function applicantUnit(profile){
  const unit=String(profile?.Einheit??'').replace(/\s/g,'');
  return unit==='StZg'?'StZg/912':unit;
}

function internalPlanningContact(profile){
  return {
    'Name Antragssteller':[profile?.Vorname,profile?.Name].filter(Boolean).join(' '),
    'Dienstliche E-Mail Adresse':profile?.['E-Mail'],
    'Dienstgrad / Amtsbezeichnung':profile?.DGrad,
    'Telefonische Erreichbarkeit':profile?.Telefon
  };
}

async function ensureExternalPlanningRequest(bookingId,origin){
  const linked=await loadTable(requestTable);
  if([...linked.values()].some(row=>isExternalPlanningRequest(row) && ids(row.Buchungen).includes(bookingId)))return;
  const {data}=await sdk.addRow({tableName:requestTable,rowData:{
    Status:'Neu',Name:externalPlanningRequestMarker,Buchungen:[bookingId],Zugehörigkeit:origin
  }});
  const saved=data?.row;
  const confirmed=saved?._id && (saved.Name ?? saved.IOT2)===externalPlanningRequestMarker
    && ids(saved.Buchungen ?? saved.nj3R).includes(bookingId);
  if(!confirmed && ![...(await loadTable(requestTable)).values()].some(row=>isExternalPlanningRequest(row) && ids(row.Buchungen).includes(bookingId)))
    throw Error('Die verknüpfte Planungsanfrage konnte nicht bestätigt werden.');
}

function updatePlanningAccess() {
  planningTab.hidden=!canPlanInternally();
  get('external-planning-tab').hidden=!trainingPermission('planung-extern');
  get('curriculum-tab').hidden=get('completion-tab').hidden=get('requests-tab').hidden=get('exams-tab').hidden=get('fine-tab').hidden=!internalView || !approvalVisible;
  if(!internalView || !approvalVisible) {
    get('requests-results').replaceChildren();
    get('requests-output').textContent='';
    selectedRequests.clear();
    resetExamResults();
    completionSelected.clear();
    completionFilter.replaceChildren();
    get('completion-results').replaceChildren();
    get('completion-output').textContent='';
    resetFinePlanning();
    resetCurriculum();
    get('cancel-booking').replaceChildren();
    get('cancel-output').textContent='';
  }
  if(!approvalVisible && (!get('planning').hidden || !get('requests').hidden || !get('exams').hidden || !get('fine').hidden || !get('completion').hidden || !get('curriculum').hidden)) get('dashboard-tab').click();
}

function groupedLessonOptions(lessons,selected=new Set(),query='') {
  const groups=new Map(), findModules=qualificationLookup(rows('Module'));
  const findLessons=qualificationLookup(rows('Unterricht'));
  const backlinks=new Map();
  for(const module of rows('Module')) for(const lesson of findLessons(module.Unterricht_Link)) {
    if(!backlinks.has(lesson._id)) backlinks.set(lesson._id,new Set());
    backlinks.get(lesson._id).add(qualificationLabel(module));
  }
  for(const lesson of lessons) {
    const names=distinct([...(backlinks.get(lesson._id) || []), ...findModules(lesson['BAZ Module']).map(qualificationLabel)])
      .sort(qualificationSort);
    const title=qualificationLabel(lesson);
    if(query && !qualificationText(title+' '+names.join(' ')).includes(query)) continue;
    const label=names.join(' / ') || 'Ohne Modulzuordnung';
    if(!groups.has(label)) {const group=node('optgroup');group.label=label;groups.set(label,group);}
    const option=new Option(title,lesson._id);
    option.selected=selected.has(lesson._id);
    groups.get(label).append(option);
  }
  return [...groups.values()].sort((a,b)=>Number(a.label==='Ohne Modulzuordnung')-Number(b.label==='Ohne Modulzuordnung')
    || qualificationSort(a.label,b.label));
}

function enableLessonClickSelection(select,enabled=()=>true) {
  select.addEventListener('mousedown',event=>{
    const option=event.target;
    if(!enabled() || option?.tagName!=='OPTION' || option.disabled || select.disabled || event.button!==0
      || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    select.focus();
    option.selected=!option.selected;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
}

function renderPlanningRequirements(value) {
  const block=node('div');
  const raw=typeof value==='string' ? value : value?.text ?? value?.preview ?? '';
  const decoder=node('textarea');
  const decode=text=>text.replace(/&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi,entity=>{
    decoder.innerHTML=entity;
    return decoder.value;
  });
  const appendText=(element,text)=>{
    for(const part of decode(text).split(/(\*\*[^*]+\*\*)/)) {
      if(part.startsWith('**') && part.endsWith('**')) element.append(node('strong',part.slice(2,-2)));
      else element.append(document.createTextNode(part));
    }
  };
  let list=null;
  for(const line of raw.split(/\r?\n/)){
    const text=line.trim();
    if(!text)continue;
    const item=/^(?:([0-9]+)[.)]|[-*+])\s+(.+)$/.exec(text);
    if(item){
      const tag=item[1]?'OL':'UL';
      if(list?.tagName!==tag){
        list=node(tag.toLowerCase());
        if(item[1])list.start=Number(item[1]);
        block.append(list);
      }
      const entry=node('li');
      appendText(entry,item[2]);
      list.append(entry);
    }else{
      list=null;
      const paragraph=node('p');
      appendText(paragraph,text);
      block.append(paragraph);
    }
  }
  return block;
}

function addProjectReference(notes,id){
 return [notes,'[Vorhaben-ID: '+id+']'].filter(Boolean).join('\n');
}
function initializePlanningForm(external){
  const planningForm=get(external?'external-planning-form':'planning-form');
  const prefix=external?'external-':'';
  if(!planningForm || !planningForm.querySelector('#'+prefix+'plan-target-search'))
    throw Error('Planungsformular V129 fehlt. Bitte das vollständige Einzelpaket Ausbildungsübersicht V129 hochladen.');
  const field=id=>planningForm.querySelector('#'+(external?'external-':'')+id) ||
    planningForm.querySelector('[data-output="'+id+'"]');
  const planningTab=get(external?'external-planning-tab':'planning-tab');
  let unlinkedBooking='';
  function updateSubmitLabel(){
    if(external){
      field('plan-submit').textContent=unlinkedBooking?'Planungsanfrage erneut verknüpfen':'Planung anfragen';
      field('plan-submit').formNoValidate=Boolean(unlinkedBooking);
    }
  }
  async function finishExternalRequest(){
    busy=true;
    const controls=field('plan-controls');
    controls.disabled=true;
    try{
      const booking=(await loadTable('Buchungen')).get(unlinkedBooking);
    if(booking?.Status!=='Extern')throw Error('Die Buchung ist nicht mehr als externe Planung verfügbar.');
    await ensureExternalPlanningRequest(unlinkedBooking,originOrExternal(booking.Buchungseingang));
      unlinkedBooking='';
      planningForm.reset();
      selectedPlanningPeople.clear();
      planningOutput.textContent='Planung eingereicht · Status Extern.';
    }catch(error){planningOutput.textContent=error.message||'Die Anfrage konnte nicht verknüpft werden.';}
    finally{busy=false;controls.disabled=false;updateSubmitLabel();renderPlanningChoices();}
  }
  const bookingType=field('plan-type');
  const bookingTargets=field('plan-targets');
  const planningTargetSearch=field('plan-target-search');
  const planningSearch=field('plan-search');
  const planningPeople=field('plan-people');
  const planningSelection=field('plan-selection');
  const planningHint=field('plan-hint');
  const planningOutput=field('plan-output');
  const selectedPlanningPeople=new Set();

  let project=null;
  if(!external){
    const select=field('plan-project'),find=field('plan-find'),base=field('plan-base'),msg=field('plan-linked'),unlink=field('plan-unlink');
    let list=[],loading=false;
    const available=p=>validDate(p.start)&&validDate(p.end)&&p.start<=p.end&&p.end>=today()&&!finished(p)&&!cancelled(p);
    function refresh(){
      const term=find.value.trim().toLowerCase(),prev=select.value;
      const options=list.filter(p=>available(p)&&p.label.toLowerCase().includes(term)).map(p=>new Option(p.label,p.id));
      select.replaceChildren(new Option(options.length?'Bitte wählen':'Keine passenden Vorhaben',''),...options);
      select.value=options.some(o=>o.value===prev)?prev:'';
    }
    base.ontoggle=async()=>{
      if(!base.open||loading||!canPlanInternally())return;
      loading=true;select.replaceChildren(new Option('Lade Vorhaben …',''));list=[];
      try{
        const data=await fetchProjects();
        if(!canPlanInternally())return;
        list=data.sort((a,b)=>a.start.localeCompare(b.start));refresh();
      }catch{select.replaceChildren(new Option('Vorhaben nicht lesbar – Freigabe prüfen',''))}
      finally{loading=false}
    };
    async function fetchProjects(){
      const result=[];
      for(let start=0;;start+=100){
        const {data}=await sdk.listRows({tableName:'Vorhaben',start,limit:100});
        const cols=data.metadata?.columns??data.metadata??[];
        for(const row of data.results){
          const col=n=>Array.isArray(cols)&&cols.find(c=>c.name===n);
          const val=(n,k)=>row[n]??row[col(n)?.key??k];
          const title=val('Bezeichnung','0000'),from=dateKey(val('Beginn','3l5t')),to=dateKey(val('Ende','U643'))||from;
          const dt=d=>d.split('-').reverse().join('.');
          const st=val('Status'),Status=col('Status')?.data?.options?.find(o=>o.id===st)?.name??st?.name??st;
          const people=val('Teilnehmer_Planung','CD41');
          if(row._id&&title)result.push({id:row._id,title,start:from,end:to,Status,people:ids(people?.rows??people),label:title+' · '+dt(from)+' – '+dt(to)});
        }
        if(data.results.length<100)return result;
      }
    }
    find.oninput=refresh;find.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();select.focus()}};
    field('plan-apply').onclick=()=>{
      const p=list.find(p=>p.id===select.value&&available(p));
      if(!p||!canPlanInternally()){refresh();return}
      if((field('plan-name').value||selectedPlanningPeople.size||field('plan-begin').value)&&!confirm('Bezeichnung, Zeitraum und Teilnehmer durch die Vorlage ersetzen?'))return;
      project=p;selectedPlanningPeople.clear();
      const allowed=new Set(rows('2Kp Personal').map(r=>r._id));
      for(const id of p.people)if(allowed.has(id))selectedPlanningPeople.add(id);
      for(const [key,value] of [['name',p.title],['begin',p.start],['end',p.end]]){
        const input=field('plan-'+key);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));
      }
      renderPlanningPeople();base.open=false;unlink.hidden=false;
      msg.textContent='Vorlage · '+p.label+' · '+selectedPlanningPeople.size+' Teilnehmer übernommen.'+(p.people.some(id=>!allowed.has(id))?' Nicht sichtbare Personen wurden ausgelassen.':'');
    };
    unlink.onclick=()=>{project=null;msg.textContent='';unlink.hidden=true};
    planningForm.addEventListener('reset',()=>{unlink.onclick();base.open=false});
  }
  function planningSource() {
    return bookingType.value!=='Unterrichtsbuchung'
      ? {table:'Module',column:'Module',label:'Module'}
      : {table:'Unterricht',column:'Unterrichte',label:'Unterrichte'};
  }

  function renderPlanningChoices() {
    if(!external)renderCancelChoices();
    const simpleOption=field('plan-simple-option');
    simpleOption.disabled=simpleOption.hidden=!(external || trainingPermission('planung-einfach'));
    if(simpleOption.disabled && bookingType.value==='Planung')bookingType.selectedIndex=0;
    const source=planningSource();
    const selected=new Set([...bookingTargets.options].filter(option=>option.selected).map(option=>option.value));
    const simple=bookingType.value==='Planung';
    bookingTargets.required=!simple;
    if(!external) for(const id of ['plan-capacity','plan-bookable'])field(id).required=!simple;
    field('plan-target-label').textContent=source.label+(simple?' (optional)':'');
    const available=rows(source.table).filter(row=>row._id && row.Bezeichnung)
      .sort((a,b)=>a.Bezeichnung.localeCompare(b.Bezeichnung,'de'));
    const optionFor=row=>{
      const option=new Option(row.Bezeichnung,row._id);
      option.selected=selected.has(row._id);
      return option;
    };
    if(source.table==='Unterricht') bookingTargets.replaceChildren(...groupedLessonOptions(available,selected));
    else bookingTargets.replaceChildren(...available.map(optionFor));
    field('plan-lesson-hint').hidden=source.table!=='Unterricht';
    filterPlanningTargets();
    showPlanningTargetDetails();
    for(const [id,column] of [['plan-bookable','buchbar'],['plan-origin','Buchungseingang']]) {
      const select=field(id);
      if(!select)continue;
      const current=select.value;
      const values=Object.values(schema.Buchungen[column][1]);
      select.replaceChildren(new Option('Bitte auswählen',''),...values.map(value=>new Option(value,value)));
      const preferred=current;
      select.value=values.includes(preferred) ? preferred : '';
    }
    if(!external && planningSearch && planningPeople && planningSelection && planningHint)renderPlanningPeople();
  }

  function renderPlanningPeople() {
    const query=planningSearch.value.trim().toLocaleLowerCase('de');
    const matching=[];
    planningPeople.replaceChildren();
    planningSelection.replaceChildren();
    const people=rows('2Kp Personal').filter(person=>person._id && (person.Name || person.Vorname))
      .sort((a,b)=>String(a.Name || '').localeCompare(String(b.Name || ''),'de'));
    for(const person of people) {
      const name=[person.Vorname,person.Name].filter(Boolean).join(' ');
      const normalized=name.toLocaleLowerCase('de');
      if(selectedPlanningPeople.has(person._id)) {
        const remove=node('button',name+' ×');
        remove.type='button';
        remove.setAttribute('aria-label',name+' entfernen');
        remove.addEventListener('click',()=>{selectedPlanningPeople.delete(person._id);renderPlanningPeople();});
        const block=node('div');block.append(remove);
        const conflict=canShowRequestConflicts() ? participantConflictText(person._id,{Beginn:field('plan-begin').value,Ende:field('plan-end').value}) : '';
        if(conflict)block.append(node('small','Überschneidung: '+conflict,'person-conflict'));
        planningSelection.append(block);
      } else if(query && normalized.includes(query)) {
        const add=node('button',name);
        add.type='button';
        add.addEventListener('click',()=>selectPlanningPerson(person._id,name));
        planningPeople.append(add);
        matching.push({id:person._id,name,normalized});
      }
    }
    matching.sort((a,b)=>Number(b.normalized===query)-Number(a.normalized===query)
      || Number(b.normalized.startsWith(query))-Number(a.normalized.startsWith(query))
      || a.normalized.localeCompare(b.normalized,'de'));
    const first=matching[0];
    const duplicate=first && matching.filter(person=>person.normalized===first.normalized).length>1;
    planningHint.textContent=duplicate ? 'Mehrere Personen mit diesem Namen. Bitte in der Liste auswählen.'
      : first ? first.name+' · Tab zum Auswählen' : query ? 'Kein passender Name.' : '';
    return duplicate ? null : first;
  }

  function selectPlanningPerson(id,name) {
    selectedPlanningPeople.add(id);
    planningSearch.value='';
    renderPlanningPeople();
    planningHint.textContent=name+' ausgewählt.';
    planningSearch.focus();
  }

  function filterPlanningTargets(){
    const query=qualificationText(planningTargetSearch.value);
    for(const option of bookingTargets.options){
      const text=qualificationText(option.text+' '+(option.parentElement.label || ''));
      option.hidden=!option.selected&&!text.includes(query);
    }
    for(const group of bookingTargets.querySelectorAll('optgroup'))
      group.hidden=[...group.children].every(option=>option.hidden);
  }
  function showPlanningTargetDetails(){
    const source=planningSource(),target=field('plan-target-details');
    target.replaceChildren();
    const options=[...bookingTargets.selectedOptions];
    const modules=source.table==='Module'?options.map(option=>byRow('Module',option.value))
      : rows('Module').filter(module=>ids(module.Unterricht_Link).some(id=>options.some(option=>option.value===id))
        || options.some(option=>ids(byRow('Unterricht',option.value)?.['BAZ Module']).includes(module._id)));
    for(const module of modules.filter(Boolean)){
      if(external){
        const requirements=renderPlanningRequirements(module.Voraussetzungen);
        if(requirements.childElementCount)target.append(node('strong',module.Bezeichnung),node('p','Voraussetzungen','meta'),requirements);
        continue;
      }
      target.append(node('strong',module.Bezeichnung));
      for(const key of ['Voraussetzungen','Beschreibung']){
        const block=renderPlanningRequirements(module[key]);
        if(block.childElementCount)target.append(node('h4',key),block);
      }
    }
  }
  planningTargetSearch.addEventListener('input',filterPlanningTargets);
  bookingTargets.addEventListener('change',()=>{filterPlanningTargets();showPlanningTargetDetails();});
  bookingType.addEventListener('change',()=>{planningTargetSearch.value='';bookingTargets.replaceChildren();renderPlanningChoices();});
  if(!external && field('plan-begin'))for(const id of ['plan-end','plan-deadline']){
    const date=field(id);
    if(date)window.bwAnchorDate?.(date,field('plan-begin'));
  }
  planningTab.addEventListener('click',()=>{
    renderPlanningChoices();
    if(!external && planningSearch && planningPeople && planningSelection && planningHint && canPlanInternally() && canShowRequestConflicts() && window.parent!==window)
      void checkParticipantSources().then(renderPlanningPeople).catch(error=>{planningHint.textContent=error.message;});
  });
  if(!external && planningSearch && planningPeople && planningSelection && planningHint){
    for(const id of ['plan-begin','plan-end'])field(id)?.addEventListener('change',renderPlanningPeople);
    planningSearch.addEventListener('input',renderPlanningPeople);
    planningSearch.addEventListener('keydown',event=>{
      if(event.key==='Enter') {event.preventDefault();return;}
      if(event.key!=='Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      const match=renderPlanningPeople();
      if(!match) return;
      event.preventDefault();
      selectPlanningPerson(match.id,match.name);
    });
  }

  function planningRow() {
    const source=planningSource();
    const targets=distinct([...bookingTargets.options].filter(option=>option.selected).map(option=>option.value));
    const value=id=>field(id)?.value.trim() || '';
    const type=bookingType.value;
    const begin=value('plan-begin'),end=value('plan-end'),deadline=value('plan-deadline');
    const capacity=external?'':value('plan-capacity'),bookable=external?'':value('plan-bookable');
    const origin=external?value('plan-origin'):applicantUnit(trainingAccess.profile);
    const people=[...selectedPlanningPeople];
    const name=value('plan-name');
    if(type==='Planung'){
      if(!(external || trainingPermission('planung-einfach')))throw new Error('Die Freigabe für Planung fehlt.');
      const column=trainingColumns.get('Buchungen')?.get('Buchungsart');
      const choices=column?.data?.options ?? column?.options;
      if(Array.isArray(choices) && !choices.some(option=>option.name==='Planung'))
        throw new Error('Bitte „Planung“ in Buchungen → Buchungsart ergänzen.');
    }
    if((type!=='Planung' && !targets.length) || targets.some(id=>!byRow(source.table,id))){
      throw new Error('Bitte vorhandene Module oder Unterrichte auswählen.');
    }
    if(!name || (!external && (!validDate(begin) || !validDate(end) || end<begin
      || (deadline && !validDate(deadline))))) throw new Error('Bitte Bezeichnung und gültige Buchungsdaten prüfen.');
    if(!external && (type!=='Planung' || capacity) && (!capacity || !Number.isSafeInteger(Number(capacity)) || Number(capacity)<people.length)) {
      throw new Error('Max. Teilnehmer muss eine ganze Zahl sein und mindestens der Teilnehmerzahl entsprechen.');
    }
    if(people.some(id=>!byRow('2Kp Personal',id))) throw new Error('Mindestens eine ausgewählte Person ist nicht mehr verfügbar.');
    if(!external && (type!=='Planung' || bookable) && !Object.values(schema.Buchungen.buchbar[1]).includes(bookable))
      throw new Error('Bitte Buchbarkeit prüfen.');
    if(external && !Object.values(schema.Buchungen.Buchungseingang[1]).includes(origin))
      throw new Error('Bitte Buchungseingang prüfen.');
    const rowData={
      Status:external?'Extern':'Neu',Buchungsart:type,...(targets.length?{[source.column]:targets}:{}),Ausbildungsbezeichnung:name,
      ...(!external?{Beginn:begin,Ende:end}:{}),...(capacity?{'Max Teilnehmer':Number(capacity)}:{}),
      ...(bookable?{buchbar:bookable}:{}),...(Object.values(schema.Buchungen.Buchungseingang[1]).includes(origin)?{Buchungseingang:origin}:{})
    };
    if(people.length) rowData.Teilnehmer=people;
    if(deadline) rowData.Anmeldeschluss=deadline;
    const externalNames=normalizeExternalParticipants(value('plan-external'));
    if(externalNames) rowData['Teilnehmer extern']=externalNames;
    if(capacity && Number(capacity)<people.length+externalRequestNames(externalNames).length)
      throw Error('Max. Teilnehmer muss mindestens der Zahl der internen und externen Teilnehmer entsprechen.');
    if(value('plan-notes'))rowData['Ergänzende Angaben']=value('plan-notes');
    if(project){
      if(project.end<today()||end<today())throw Error('Das Vorhaben oder die Planung ist bereits beendet.');
      rowData['Ergänzende Angaben']=addProjectReference(value('plan-notes'),project.id);
    }
    const contact=external?{
      'Name Antragssteller':value('plan-contact'),'Dienstliche E-Mail Adresse':value('plan-mail'),
      'Dienstgrad / Amtsbezeichnung':value('plan-rank'),'Telefonische Erreichbarkeit':value('plan-phone')
    }:internalPlanningContact(trainingAccess.profile);
    if(external && (Object.values(contact).some(text=>!text) || !field('plan-mail').validity.valid))
      throw Error('Bitte alle Antragstellerdaten und eine gültige E-Mail-Adresse eingeben.');
    for(const [name,text] of Object.entries(contact))if(text)rowData[name]=text;
    return {rowData,linkColumn:source?.column};
  }

  planningForm.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy || !(external?trainingPermission('planung-extern'):canPlanInternally()))return;
    if(!sdk) {planningOutput.textContent='Die Verbindung zu BwTable ist noch nicht verfügbar.';return;}
    if(unlinkedBooking){await finishExternalRequest();return;}
    let payload;
    try {payload=planningRow();}
    catch(error) {planningOutput.textContent=error.message;return;}
    const controls=field('plan-controls');
    busy=true;
    controls.disabled=true;
    planningOutput.textContent='Buchung wird angelegt …';
    let createdId,confirmed=false;
    const goToFine=!external && event.submitter?.value==='fine';
    try {
      if(!external && payload.rowData.Teilnehmer?.length){
        await checkParticipantSources(true);
        if(!internalView || !approvalVisible)throw new Error('Die ARAA-Ansicht wurde geschlossen.');
        const conflicts=participantConflicts(payload.rowData.Teilnehmer,payload.rowData);
        if(conflicts.length)throw Error(canShowRequestConflicts()?'Teilnehmerkonflikt. '+conflicts.join(' · '):'Mindestens eine ausgewählte Person ist für diesen Termin nicht verfügbar.');
      }
      if(external)await loadTable(requestTable);
      const {data}=await sdk.addRow({tableName:'Buchungen',rowData:payload.rowData});
      createdId=data?.row?._id;
      if(!createdId) throw new Error('BwTable hat keinen neuen Datensatz bestätigt. Bitte vor einem erneuten Versuch die Tabelle prüfen.');
      if(external)unlinkedBooking=createdId;
      const saved=(await loadTable('Buchungen')).get(createdId);
      if(!saved) throw new Error('Der Eintrag konnte nicht erneut gelesen werden.');
      if(payload.rowData.Buchungsart==='Planung' && saved.Buchungsart!=='Planung')throw Error('Die Buchungsart Planung konnte nicht bestätigt werden.');
      const links=[payload.linkColumn,'Teilnehmer'].filter(Boolean);
      if(payload.rowData['Teilnehmer extern'] && saved['Teilnehmer extern']!==payload.rowData['Teilnehmer extern']) throw new Error('Teilnehmer extern konnte nicht bestätigt werden.');
      if(links.some(column=>(payload.rowData[column] || []).some(id=>!ids(saved[column]).includes(id)))) {
        throw new Error('Mindestens eine Modul-, Unterrichts- oder Teilnehmerverknüpfung fehlt.');
      }
      if(saved.Status!==payload.rowData.Status)throw Error('Der Buchungsstatus konnte nicht bestätigt werden.');
      if(external){
        await ensureExternalPlanningRequest(createdId,originOrExternal(payload.rowData.Buchungseingang));
        unlinkedBooking='';
      }
      planningForm.reset();
      selectedPlanningPeople.clear();
      confirmed=true;
      planningOutput.textContent=external?'Planung eingereicht · Status Extern.':'Buchung angelegt und Verknüpfungen geprüft.';
    } catch(error) {
      planningOutput.textContent=(createdId?'Buchung angelegt. Bitte den Datensatz in BwTable prüfen. ':'')
        +(error.message || 'Buchung konnte nicht bestätigt werden.');
    } finally {
      busy=false;
      try {if(createdId) await refresh();}
      finally {controls.disabled=false;updateSubmitLabel();renderPlanningChoices();}
    }
    if(confirmed && goToFine)await jumpToFineBooking(createdId);
  });

  enableLessonClickSelection(bookingTargets,()=>planningSource()?.table==='Unterricht');
  updateSubmitLabel();
  return renderPlanningChoices;
}
const renderPlanningChoices=initializePlanningForm(false);
const renderExternalPlanningChoices=initializePlanningForm(true);
get('training-start-home').addEventListener('click',()=>get('dashboard-tab').click());
