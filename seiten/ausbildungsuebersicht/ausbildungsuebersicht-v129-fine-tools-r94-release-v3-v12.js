'use strict';

const fineTemplateTable='Ausbildungsvorlagen';
schema[fineTemplateTable]={Name:['0000',{}],JSON:['Le0Y',{}]};

function fineInstructorIds(item){
  return new Set([
    ...item.lessonIds.flatMap(id=>ids(byRow('Unterricht',id)?.Ausbilder)),
    ...rows('Module').filter(module=>ids(module.Unterricht_Link).some(id=>item.lessonIds.includes(id)) ||
      item.lessonIds.some(id=>ids(byRow('Unterricht',id)?.['BAZ Module']).includes(module._id)))
      .flatMap(module=>ids(module.Ausbilder))
  ]);
}

function fineInstructorAvailability(personId,item,parts){
  const spans=parts.map(part=>[fineKey(part.day,part.minutes).replace(' ','T'),
    fineKey(part.day,part.minutes+part.duration).replace(' ','T')]);
  const overlaps=row=>{
    const term=interval(row);
    if(term)return spans.some(([start,end])=>start<term[1] && end>term[0]);
    const start=dateKey(row.Beginn),end=dateKey(row.Ende || row.Beginn);
    return validDate(start) && validDate(end) && parts.some(part=>part.day>=start && part.day<=end);
  };
  if(rows('Abwesenheiten').some(row=>['Genehmigt','Übertragen'].includes(row.Status)
    && /^(PersAbw|DienstAbw|GeplAbw)$|Abwesenheit/i.test(row.Abwesenheitsgrund || '')
    && ids(row['2Kp Personal_Mitarbeiter']).includes(personId) && overlaps(row))){
    return {rank:3,text:'Abwesend'};
  }
  const editing=new Set(fineSplitMembers(item));
  const owned=new Set(fineDraft.items.map(block=>block.row?._id).filter(Boolean));
  const matches=(teachers,people)=>ids(teachers).includes(personId) || ids(people).includes(personId);
  const local=fineDraft.items.find(block=>!editing.has(block) && block.day && !fineExcluded(block)
    && matches(block.teachers,block.people) && overlaps({Beginn:fineKey(block.day,block.minutes),
      Ende:fineKey(block.day,block.minutes+block.duration)}));
  const stored=rows('Feinplanung').find(row=>!owned.has(row._id) && !cancelled(row)
    && matches(row.Ausbilder,row.Teilnehmer) && overlaps(row));
  if(local || stored)return {rank:2,text:'Belegt · '+(local?fineDisplayTitle(local):eventName(stored,true))};
  if(['Abwesenheiten','Feinplanung'].some(table=>!tables[table] || tableErrors.has(table))){
    return {rank:1,text:'Verfügbarkeit offen · Daten fehlen'};
  }
  if(hasTrainingFilter)return {rank:1,text:'Verfügbarkeit offen · Terminsicht eingeschränkt'};
  return {rank:0,text:'Kein Konflikt erfasst'};
}

function fineInstructorReplacement(item,select,timing,eligible,placement){
  const panel=node('details',null,'fine-substitute');
  panel.append(node('summary','Ersatz suchen'));
  const context=node('p',null,'meta'),message=node('p',null,'meta');
  message.setAttribute('role','status');
  const currentLabel=node('label','Zu ersetzender Ausbilder ');
  const current=node('select');
  currentLabel.append(current);
  const list=node('div',null,'fine-substitute-list');
  const confirm=fineButton('Wechsel übernehmen',apply);
  let candidate='',checked=false,loading=false;
  const draft=fineDraft;
  const chosen=()=>[...select.options].filter(option=>option.selected);
  function redraw(){
    const selection=chosen(),previous=current.value;
    current.replaceChildren(...(selection.length?selection.map(option=>new Option(option.text,option.value)):[new Option('Kein Ausbilder eingetragen','')]));
    if(selection.some(option=>option.value===previous))current.value=previous;
    const {parts,issue}=placement();
    context.textContent=timing.day.value && timing.clock.value
      ? time(timing.day.value)+' · '+timing.clock.value+' Uhr · '+timing.length.value+' Min.' : '';
    list.replaceChildren();confirm.disabled=true;
    if(loading || !checked || issue || !parts.length){
      message.textContent=loading?'Verfügbarkeit wird geprüft …':issue || 'Termin und Dauer für die Ersatzsuche eintragen.';
      return;
    }
    const selectedIds=new Set(selection.map(option=>option.value));
    const options=[...select.options].filter(option=>eligible.has(option.value) && !selectedIds.has(option.value))
      .map(option=>({option,...fineInstructorAvailability(option.value,item,parts)}))
      .sort((a,b)=>a.rank-b.rank || qualificationSort(a.option.text,b.option.text));
    const proposed=options.find(entry=>entry.option.value===candidate && entry.rank<2);
    if(!proposed)candidate='';
    for(const entry of options){
      const button=fineButton(entry.option.text+' · '+entry.text,()=>{candidate=entry.option.value;redraw();});
      button.disabled=entry.rank>=2;
      button.setAttribute('aria-pressed',String(entry.option.value===candidate));
      list.append(button);
    }
    message.textContent=proposed ? (current.selectedOptions[0]?.text || 'Offen')+' → '+proposed.option.text
      +(proposed.rank===1?' · Verfügbarkeit offen':'')
      : options.length?'Ersatz auswählen.':'Keine weiteren zugeordneten Ausbilder verfügbar.';
    confirm.disabled=!proposed;
  }
  async function check(){
    if(loading || busy || !fineAccess())return;
    checked=true;loading=true;candidate='';redraw();
    await ensureTrainingTables(['Feinplanung','Abwesenheiten'],{force:true});
    loading=false;
    if(draft===fineDraft && panel.isConnected)redraw();
  }
  function apply(){
    if(!candidate || !fineAccess() || busy || draft!==fineDraft)return;
    const {parts,issue}=placement();
    if(issue || !parts.length || fineInstructorAvailability(candidate,item,parts).rank>=2){redraw();return;}
    const next=[...select.options].find(option=>option.value===candidate);
    if(!next || next.selected || !eligible.has(next.value))return;
    const old=[...select.options].find(option=>option.value===current.value && option.selected);
    if(old)old.selected=false;
    next.selected=true;
    candidate='';
    select.dispatchEvent(new Event('change'));
    message.textContent='Auswahl übernommen. Mit „Termin übernehmen“ bestätigen.';
  }
  panel.addEventListener('toggle',()=>{if(panel.open)void check();});
  current.addEventListener('change',redraw);
  select.addEventListener('change',()=>{if(panel.open)redraw();});
  for(const field of Object.values(timing))field.addEventListener('input',()=>{
    if(panel.open){candidate='';redraw();}
  });
  panel.append(context,currentLabel,fineButton('Erneut prüfen',check),list,message,confirm);
  return panel;
}

function fineResourceControls(item,attach,timing,placement) {
  if(fineIsLunch(item) && fineDraft.booking.Buchungsart!=='Planung') return null;
  const panel=node('details',null,'fine-people');
  const allowTeachers=item.lessonIds.length || fineDraft.booking.Buchungsart==='Planung';
  panel.append(node('summary',allowTeachers?'Raum und Ausbilder':'Raum'));
  const fields=node('div',null,'fine-resource-fields');
  panel.append(fields);
  const selectors={};
  let teachersEdited=false;
  const eligible=item.lessonIds.length ? fineInstructorIds(item) : null;
  for(const [key,table,label,field] of [
    ['rooms','Räume','Räume','Eindeutiger Name der Ressource'],['teachers','2Kp Personal','Ausbilder','Name']
  ]) {
    if(key==='teachers' && !allowTeachers)continue;
    const select=node('select');
    select.multiple=true;select.size=4;
    const current=new Set(item[key] || []);
    const options=new Map(rows(table).filter(row=>row._id && (key!=='teachers' || !eligible || eligible.has(row._id) || current.has(row._id))).map(row=>[row._id,table==='2Kp Personal' ? personName(row) : row[field] || row._id]));
    for(const id of current) if(!options.has(id)) options.set(id,id);
    if(key==='teachers')select.addEventListener('change',()=>{teachersEdited=true;});
    for(const [id,name] of [...options].sort((a,b)=>qualificationSort(a[1],b[1]))) {
      const option=new Option(name,id);option.selected=current.has(id);select.append(option);
    }
    selectors[key]=select;attach(fields,label,select);
  }
  if(eligible)panel.append(fineInstructorReplacement(item,selectors.teachers,timing,eligible,placement));
  const refreshRooms=()=>{
    const selected=new Set([...selectors.rooms.options].filter(option=>option.selected).map(option=>option.value));
    const proposed=placement();
    const priority=['Frei','Ungeprüft','Belegt','Gesperrt'];
    const roomStates=new Map();
    const timings=proposed.issue ? [{day:'',minutes:0,duration:0}] : proposed.parts;
    for(const part of timings)for(const {room,state} of fineRoomOptions(item,part.day,part.minutes,part.duration)){
      if(priority.indexOf(state)>priority.indexOf(roomStates.get(room)?.state))roomStates.set(room,{room,state});
    }
    const options=[...roomStates.values()].map(({room,state})=>{
        const option=new Option((room['Eindeutiger Name der Ressource'] || room._id)+' · '+state+(room.Mängel?' · Mängel gemeldet':''),room._id);
        option.selected=selected.has(room._id);
        option.disabled=!option.selected && ['Belegt','Gesperrt'].includes(state);
        selected.delete(room._id);
        return option;
      });
    for(const id of selected) {const option=new Option(id+' · Ungeprüft',id);option.selected=true;options.push(option);}
    selectors.rooms.replaceChildren(...options);
  };
  for(const input of Object.values(timing)) input.addEventListener('input',refreshRooms);
  panel.addEventListener('toggle',()=>{if(panel.open)refreshRooms();});
  return {panel,values:()=>Object.fromEntries(Object.entries(selectors).map(([key,select])=>
    [key,key==='teachers' && !teachersEdited ? item.teachers || [] : [...select.options].filter(option=>option.selected).map(option=>option.value)]))};
}

function fineWarnings(items) {
  const warnings=new Map();
  const owned=new Set(items.map(item=>item.row?._id).filter(Boolean));
  const others=rows('Feinplanung').filter(row=>!owned.has(row._id) && !cancelled(row));
  for(const item of items.filter(item=>item.day && !fineExcluded(item) && (item.lessonIds.length || item.rooms?.length))) {
    const start=fineKey(item.day,item.minutes),end=fineKey(item.day,item.minutes+item.duration);
    const overlaps=row=>{const span=interval(row);return span && start.replace(' ','T')<span[1] && end.replace(' ','T')>span[0];};
    const candidates=others.filter(overlaps);
    const findings=[];
    if(!item.rooms?.length) findings.push('Raum fehlt');
    for(const id of item.rooms||[]){
      const room=byRow('Räume',id);
      if(fineRoomBlocked(room,start,end))findings.push('Raum gesperrt · '+(room?.['Eindeutiger Name der Ressource']||id));
      if(room?.Mängel)findings.push('Raummängel · '+room.Mängel);
    }
    if(item.lessonIds.length && !item.teachers?.length) findings.push('Ausbilder fehlt');
    for(const [key,field,label] of [['rooms','Raum','Raumkonflikt'],['teachers','Ausbilder','Ausbilderkonflikt'],['people','Teilnehmer','Teilnehmerkonflikt']]) {
      const assigned=item[key] || [];
      const clashes=candidates.filter(row=>ids(row[field]).some(id=>assigned.includes(id)));
      if(clashes.length) findings.push(label+' · '+clashes.map(row=>eventName(row,true)).join(', '));
    }
    if(findings.length) warnings.set(item.id,findings);
  }
  return warnings;
}

function fineWarningPanel(warnings,open=false) {
  const panel=node('details',null,'card fine-conflicts');
  const total=[...warnings.values()].reduce((sum,items)=>sum+items.length,0);
  panel.append(node('summary',total ? total+' Konflikte und Hinweise' : 'Keine Konflikthinweise'));
  panel.open=!!open;
  if(total) {
    for(const [id,issues] of warnings) {
      const item=fineDraft.items.find(block=>block.id===id);
      panel.append(fineButton(fineDisplayTitle(item)+' · '+issues.join(' · '),()=>{
        fineWeek=fineMonday(item.day);drawFineBoard();
        const board=get('fine-board');
        const block=[...board.querySelectorAll('.fine-block')].find(element=>element.dataset.fineItem===id);
        block?.scrollIntoView?.({block:'center'});
        openFineBlock(item);
      }));
    }
  }
  panel.append(node('p','Abgleich mit aktiven Terminen in Feinplanung.','meta'),
    fineButton('Konflikte erneut prüfen',async()=>{
      if(!fineAccess() || busy || !sdk) return;
      const draft=fineDraft;
      await ensureTrainingTables(['Feinplanung'],{force:true});
      if(!fineAccess() || fineDraft!==draft) return;
      fineOutput.textContent=tableErrors.has('Feinplanung') ? 'Aktuelle Konfliktdaten konnten nicht geladen werden.' : 'Konflikte neu geprüft.';
      drawFineBoard();
    }));
  return panel;
}

function fineTools(closed) {
  const tools=node('div',null,'toolbar fine-action-bar');
  const group=(label,...buttons)=>{
    const element=node('div',null,'fine-action-group');
    element.setAttribute('role','group');
    element.setAttribute('aria-label',label);
    element.append(...buttons);
    tools.append(element);
  };
  const pdf=fineButton('Wochenplan als PDF',()=>exportFineWeek('pdf'));
  const ics=fineButton('Wochenplan als ICS',()=>exportFineWeek('ics'));
  for(const button of [pdf,ics])button.classList.add('bw-week-pdf');
  tools.append(pdf,ics);
  if(!closed || fineCorrecting) {
    const undo=fineButton('Rückgängig',()=>travelFineHistory(true));
    const redo=fineButton('Wiederholen',()=>travelFineHistory(false));
    undo.disabled=!fineUndo.length;
    redo.disabled=!fineRedo.length;
    group('Verlauf',undo,redo);
  }
  if(!fineCorrecting) {
    const templates=[];
    templates.push(fineButton('Vorlage laden',chooseFineTemplate));
    templates.push(fineButton('Als Vorlage speichern',saveFineTemplate));
    group('Vorlagen',...templates);
  }
  if(!closed || fineCorrecting) {
    const movement=[fineButton('Blöcke gemeinsam verschieben',()=>fineBatchMove(false))];
    if(!closed) movement.push(fineButton('Lücken schließen',()=>fineBatchMove(true)));
    group('Blöcke verschieben',...movement);
  }
  if(!closed) tools.append(fineButton('Freie Zeitfenster anzeigen',chooseFineFreeSlots));
  return tools;
}

function exportFineWeek(format) {
  if(!fineAccess() || !trainingPermission('wochenplan-pdf') || !fineDraft)return;
  const booking=fineDraft.booking;
  const range=fineRange(booking);
  const days=fineVisibleDays(fineWeek).filter(day=>day>=range.first && day<=range.last);
  const selected=new Set(days);
  const entries=fineDraft.items.filter(item=>selected.has(item.day) && !fineExcluded(item))
    .map(item=>({
      ...finePayload(item,booking,'in Planung'),
      _id:item.row?._id ?? 'entwurf-'+item.id,
      'Teilnehmer extern':item.externalParticipants ?? item.row?.['Teilnehmer extern']
    }));
  try{
    if(!entries.length)throw Error('Keine terminierten Blöcke in der angezeigten Woche gefunden.');
    const preview={...booking,Beginn:days[0],Ende:days.at(-1)};
    const filename=fineHandoutFilename(preview,format);
    if(format==='ics'){
      const calendar=fineHandoutCalendar(preview,entries);
      saveExamDownload(new Blob([calendar],{type:'text/calendar'}),filename);
    }else{
      const file=new File([fineHandoutPdf(preview,entries)],filename,{type:'application/pdf'});
      saveExamDownload(file,filename,{onSave:()=>attachFinePreview(booking,file)});
    }
  }catch(error){fineOutput.textContent=error.message;}
}

function fineTemplatePayload(draft) {
  const {first,last}=fineRange(draft.booking);
  const offset=day=>fineDate(day)-fineDate(first);
  const days=[];
  for(let day=first;day<=last;day=advance(day,1)) days.push(fineHours(day));
  return {version:1,days,margins:[...fineMargins()],items:draft.items.filter(item=>!item.superseded && (item.day || item.lessonIds.length && fineExcluded(item))).map(item=>({
    title:item.title,lessonIds:item.lessonIds,day:item.day ? offset(item.day) : null,minutes:item.minutes,
    duration:item.duration,excluded:fineExcluded(item),pinned:finePinned(item),
    occurrence:item.occurrence,
    extra:item.lessonIds.length===1 && draft.preferences.extras?.includes(item.lessonIds[0])
  }))};
}

function saveFineTemplate() {
  if(!fineAccess() || busy || !sdk || !fineDraft) return;
  const draft=fineDraft,plan=fineTemplatePayload(draft);
  if(!plan.items.some(item=>item.day!==null)){
    fineOutput.textContent='Für eine Vorlage mindestens einen Block terminieren.';
    return;
  }
  const panel=openFineTool('Ausbildungsvorlage speichern'),dialog=get('fine-tool-dialog');
  const form=node('form'),label=node('label','Name der Vorlage '),input=node('input');
  input.required=true;input.maxLength=120;input.autocomplete='off';
  const save=node('button','Vorlage speichern');save.type='submit';
  const output=node('p');output.setAttribute('role','status');
  label.append(input);form.append(label,save,output);panel.append(form);
  input.focus();
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const name=input.value.trim();
    if(!name){output.textContent='Bitte einen Namen eingeben.';input.focus();return;}
    if(!fineAccess() || busy || !sdk || fineDraft!==draft || !dialog.open)return;
    const close=dialog.querySelector('form[method="dialog"] button');
    const cancel=event=>event.preventDefault();
    dialog.addEventListener('cancel',cancel);
    busy=input.disabled=save.disabled=true;if(close)close.disabled=true;
    let writing=false;
    try{
      output.textContent='JSON-Datei wird hochgeladen …';
      const filename=name.replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,90) || 'Ausbildungsvorlage';
      const file=new File([JSON.stringify(plan,null,2)],filename+'.json',{type:'application/json'});
      const attachment=await sdk.uploadFile({file});
      if(!attachment?.url || !attachment.name)throw new Error('Der JSON-Upload wurde nicht bestätigt.');
      output.textContent='Name und Datei werden in Ausbildungsvorlagen gespeichert …';
      writing=true;
      const {data}=await sdk.addRow({tableName:fineTemplateTable,rowData:{Name:name,JSON:[attachment]}});
      const saved=(await loadTable(fineTemplateTable)).get(data?.row?._id);
      if(!saved || saved.Name!==name || !items(saved.JSON).some(file=>file?.url && new URL(file.url,location.href).href===new URL(attachment.url,location.href).href))
        throw new Error('Die angelegte Vorlage konnte nicht bestätigt werden.');
      fineOutput.textContent='Vorlage „'+name+'“ gespeichert.';
      dialog.close();
    }catch(error){
      output.textContent=(error.message || 'Vorlage konnte nicht gespeichert werden.')+
        (writing?' Bitte zuerst in „Vorlage laden“ prüfen, ob der Eintrag bereits existiert.':'');
    }finally{
      busy=input.disabled=false;save.disabled=writing;
      if(close)close.disabled=false;dialog.removeEventListener('cancel',cancel);
    }
  });
}

function prepareFineTemplate(plan,draft) {
  if(plan?.version!==1 || !Array.isArray(plan.days) || !Array.isArray(plan.items)) throw new Error('Unbekanntes Vorlagenformat.');
  const {first,last}=fineRange(draft.booking);
  const sourceItems=[...new Map(draft.items.filter(item=>item.lessonIds.length && !item.occurrence && !item.id.startsWith('part:')).map(item=>[fineIds(item.lessonIds).join(),item])).values()];
  const matches=new Map(sourceItems.map(item=>[fineIds(item.lessonIds).join(),item]));
  const preferences={weeks:new Map(),days:new Map(),excluded:new Set(),pins:new Map(),extras:[...(draft.preferences?.extras || [])]};
  const wait=new Map(sourceItems.map(item=>[item.id,{...item,day:'',changed:false}]));
  const covered=new Set();
  const occurrences=new Map();
  const items=[];
  for(const entry of plan.items) {
    if(!entry || !Array.isArray(entry.lessonIds)) throw new Error('Ungültiger Block in der Vorlage.');
    const identity=fineIds(entry.lessonIds).join();
    let model=matches.get(identity);
    if(!model && entry.extra && entry.lessonIds.length===1 && byRow('Unterricht',identity)) {
      model={id:'lesson:'+identity,lessonIds:[identity],title:qualificationLabel(byRow('Unterricht',identity)),
        people:fineIds(draft.booking.Teilnehmer),minutes:480,duration:fineDuration(byRow('Unterricht',identity).Dauer)};
      matches.set(identity,model);
      if(!preferences.extras.includes(identity)) preferences.extras.push(identity);
    }
    if(entry.lessonIds.length && !model) throw new Error('Unterricht aus der Vorlage fehlt in dieser Buchung: '+entry.title);
    let occurrence;
    if(model && typeof entry.occurrence==='string') {
      if(!occurrences.has(entry.occurrence)) occurrences.set(entry.occurrence,crypto.randomUUID());
      occurrence=occurrences.get(entry.occurrence);
    }
    const itemId=occurrence ? 'repeat:'+crypto.randomUUID()
      : model ? (covered.has(model.id) ? 'part:'+crypto.randomUUID() : model.id) : 'block:'+crypto.randomUUID();
    if(model && !occurrence) {covered.add(model.id);wait.delete(model.id);}
    if(entry.excluded===true && model) {
      preferences.excluded.add(itemId);
      items.push({...model,id:itemId,occurrence,day:'',changed:false});
      continue;
    }
    if(!Number.isInteger(entry.day) || entry.day<0 || entry.day>fineDate(last)-fineDate(first)
      || !Number.isInteger(entry.minutes) || entry.minutes<0 || !Number.isInteger(entry.duration)
      || entry.duration<1 || entry.minutes+entry.duration>1440 || !String(entry.title || '').trim()) {
      throw new Error('Ein Block passt zeitlich nicht in die neue Buchung.');
    }
    items.push({...model,id:itemId,occurrence,title:entry.title,day:advance(first,entry.day),
      minutes:entry.minutes,duration:entry.duration,lessonIds:model?.lessonIds || [],
      people:model ? fineIds(draft.booking.Teilnehmer) : [],rooms:[],teachers:[],pinned:entry.pinned,changed:true});
  }
  plan.days.slice(0,fineDate(last)-fineDate(first)+1).forEach((hours,index)=>{
    if(goodFineHours(hours)) preferences.days.set(advance(first,index),hours);
  });
  if(Array.isArray(plan.margins) && plan.margins.length===2 && plan.margins.every(value=>Number.isInteger(value) && value>=0 && value<=240))preferences.margins=[...plan.margins];
  restoreFineSplitGroups(items);
  return {items:[...items,...wait.values()],preferences};
}

function openFineTool(title,{wide=false}={}) {
  const dialog=get('fine-tool-dialog'), panel=get('fine-tool-content');
  dialog.classList.toggle('fine-resource-dialog',wide);
  panel.replaceChildren(node('h2',title));
  if(!dialog.open) dialog.showModal();
  return panel;
}

async function loadFineTemplateFile(template) {
  const attachment=items(template?.JSON).find(file=>typeof file?.url==='string' && /\.json$/i.test(file.name || ''));
  if(!attachment) throw new Error('In der Spalte JSON fehlt eine JSON-Datei.');
  const url=new URL(attachment.url,location.href);
  if(!['http:','https:'].includes(url.protocol) || url.origin!==new URL(location.href).origin || url.username || url.password) {
    throw new Error('Die Vorlagendatei liegt nicht auf demselben BwTable-Server.');
  }
  const response=await fetch(url.href,{mode:'same-origin',credentials:'same-origin',cache:'no-store'});
  if(!response.ok) throw new Error('Die JSON-Datei konnte nicht geladen werden (HTTP '+response.status+').');
  try {return await response.json();}
  catch {throw new Error('Die angehängte Datei enthält kein gültiges JSON.');}
}

async function chooseFineTemplate() {
  if(!fineAccess() || busy || !sdk || !fineDraft)return;
  const draft=fineDraft;
  const panel=openFineTool('Vorlage laden'), output=node('p','Vorlagen werden geladen …');
  panel.append(output);
  try {
    const templates=[...(await loadTable(fineTemplateTable)).values()].sort((a,b)=>qualificationSort(a.Name,b.Name));
    if(fineDraft!==draft || !get('fine-tool-dialog').open) return;
    if(!templates.length) {output.textContent='Keine Vorlagen vorhanden.';return;}
    const select=node('select');
    select.setAttribute('aria-label','Vorlage');
    select.append(new Option('Vorlage auswählen',''),...templates.map(row=>new Option(row.Name || 'Ohne Namen',row._id)));
    const preview=node('div');
    panel.append(select,preview);
    output.textContent='';
    let selection=0;
    const show=async()=>{
      const current=++selection;
      if(!select.value){preview.replaceChildren();return;}
      preview.replaceChildren(node('p','JSON-Datei wird geladen …','meta'));
      try {
        const template=templates.find(row=>row._id===select.value);
        const plan=await loadFineTemplateFile(template);
        if(current!==selection || fineDraft!==draft || !fineAccess() || !get('fine-tool-dialog').open) return;
        if(draft.booking.Status==='Planung abgeschlossen' || draft.items.some(item=>item.row)){
          const blocks=Array.isArray(plan?.items)?plan.items.filter(item=>item && typeof item.title==='string'):null;
          if(plan?.version!==1 || !blocks)throw new Error('Unbekanntes Vorlagenformat.');
          const list=node('ul');
          for(const item of blocks)list.append(node('li',item.title));
          preview.replaceChildren(node('p','Zum Übernehmen bitte eine Feinplanung ohne gespeicherte Unterrichtsblöcke öffnen.'),list);
          return;
        }
        const prepared=prepareFineTemplate(plan,draft);
        preview.replaceChildren();
        const list=node('ul');
        for(const item of prepared.items) {
          const detail=item.day ? time(item.day)+' · '+fineTime(item.minutes)+' · '+item.duration+' Min.'
            : prepared.preferences.excluded.has(item.id) ? 'Nicht eingeplant' : 'Noch offen';
          list.append(node('li',detail+' · '+item.title));
        }
        preview.append(list,fineButton('In Entwurf übernehmen',()=>{
          if(busy || !fineAccess() || fineDraft!==draft || draft.items.some(item=>item.row) || draft.booking.Status==='Planung abgeschlossen')return;
          if(fineDirty && !window.confirm('Den aktuellen Entwurf durch die Vorlage ersetzen?')) return;
          recordFineChange();Object.assign(draft,prepared);fineDirty=true;
          fineWeek=fineMonday(fineRange(draft.booking).first);
          get('fine-tool-dialog').close();drawFineBoard();
        }));
      } catch(error) {if(current===selection) preview.replaceChildren(node('p',error.message,'error'));}
    };
    select.addEventListener('change',show);show();
  } catch(error) {output.textContent='Vorlagen konnten nicht geladen werden. Bitte Tabelle und Lesezugriff prüfen.';}
}

function fineRemovedPeople(item){
  const keep=new Set(fineIds(item.people));
  return new Set(fineIds(item.row?.Teilnehmer).filter(id=>!keep.has(id)));
}

function fineRemovedPersonal(item,row,personal){
  const removed=fineRemovedPeople(item);
  if(!removed.size)return [];
  if(!trainingPermission('feinplanung-teilnehmer'))
    throw Error('Die Freigabe zur Teilnehmerpflege fehlt.');
  const lessons=new Set(fineIds(item.row.Unterrichte));
  const forward=new Set(ids(row.Ausbildungen));
  if([...forward].some(id=>!personal.has(id)))
    throw Error(fineDisplayTitle(item)+' · Verknüpfte Zeilen in Ausbildungen können nicht vollständig gelesen werden.');
  return [...personal.values()].filter(record=>{
    const parents=ids(record.Feinplanung);
    if(!parents.includes(row._id) && !forward.has(record._id))return false;
    const people=fineIds(record['2Kp Personal_Teilnehmer']);
    if(!people.some(id=>removed.has(id)))return false;
    const linkedLessons=fineIds(record.Unterricht);
    if(people.length!==1 || parents.some(id=>id!==row._id) || linkedLessons.length!==1 || !lessons.has(linkedLessons[0]))
      throw Error(fineDisplayTitle(item)+' · Ein persönlicher Termin ist nicht eindeutig einer Person und diesem Unterricht zugeordnet.');
    return true;
  });
}

async function cancelFineRemovedPersonal(targets){
  if(!targets.length)return;
  for(const target of targets)if(!cancelled(target))
    await sdk.updateRow({tableName:'Ausbildungen',rowId:target._id,rowData:{Status:'Storniert'}});
  const saved=await loadTable('Ausbildungen');
  if(targets.some(target=>!cancelled(saved.get(target._id)||{})))
    throw Error('Das Stornieren der persönlichen Termine wurde nicht vollständig bestätigt.');
  tables.Ausbildungen=saved;
}

const fineStoredInPool=row=>row?.Status==='in Planung' && !row.Beginn && !row.Ende;

function fineCorrectionChanges(draft,details,personal) {
  const changes=[];
  for(const item of draft.items.filter(item=>item.changed && (item.day || item.row))){
    const toPool=!item.day && !item.superseded;
    const ending=toPool || item.superseded;
    const issue=ending?'':fineProblem(item,item.day,item.minutes,item.duration);
    if(issue) throw new Error(fineDisplayTitle(item)+' · '+issue);
    const next=item.superseded?{Status:'Storniert'}:toPool?{Status:'in Planung',Beginn:null,Ende:null}:
      {Status:'Planung abgeschlossen',Beginn:fineKey(item.day,item.minutes),Ende:fineKey(item.day,item.minutes+item.duration)};
    if(!item.row) {
      const payload=finePayload(item,draft.booking,'Planung abgeschlossen');
      changes.push({item,row:null,next,targets:[],payload});
      continue;
    }
    const row=details.get(item.row._id);
    const resources={},personalResources={};
    for(const [detailKey,personalKey,value] of [['Raum','Raum',item.rooms],['Ausbilder','2Kp Personal_Ausbilder',item.teachers]]) {
      if(!sameFineLinks(item.row[detailKey],value)) {
        resources[detailKey]=value || [];
        personalResources[personalKey]=value || [];
      }
    }
    if(!sameFineLinks(item.row.Teilnehmer,item.people))resources.Teilnehmer=item.people;
    Object.assign(resources,fineParticipantTextPatch(item,draft.booking));
    const notes=fineStoredNotes(item);
    if(notes!==String(item.row['Ergänzende Angaben'] ?? ''))resources['Ergänzende Angaben']=notes;
    const at=(record,value)=>fineStamp(record.Beginn)===fineStamp(value.Beginn) && fineStamp(record.Ende)===fineStamp(value.Ende);
    if(!row || (row.Status!=='Planung abgeschlossen' && !fineStoredInPool(row) && !(item.superseded && cancelled(row))) || !sameFineLinks(row.Buchungen,[draft.booking._id])
      || !['Unterrichte','Teilnehmer','Raum','Ausbilder'].every(key=>sameFineLinks(row[key],item.row[key])
        || (Object.hasOwn(resources,key) && sameFineLinks(row[key],resources[key])))
      || (!fineParticipantTextMatches(row,item.row) && !fineParticipantTextMatches(row,resources))
      || (!at(row,item.row) && !at(row,next))) throw new Error(fineDisplayTitle(item)+' wurde geändert oder ist nicht eindeutig verknüpft.');
    const forward=ids(row.Ausbildungen);
    if(ending && forward.some(id=>!personal.has(id)))
      throw Error(fineDisplayTitle(item)+' · Verknüpfte persönliche Termine können nicht vollständig gelesen werden.');
    const cancellations=ending?[]:fineRemovedPersonal(item,row,personal);
    const removedIds=new Set(cancellations.map(target=>target._id));
    const targets=[...personal.values()].filter(record=>!removedIds.has(record._id)
      && (!cancelled(record) || ending && at(record,item.row))
      && (ids(record.Feinplanung).includes(row._id) || forward.includes(record._id)));
    for(const target of targets) {
      if((target.Status!=='Planung abgeschlossen' && !(ending && cancelled(target))) || ids(target.Feinplanung).some(id=>id!==row._id)
        || fineIds(target.Unterricht).length!==1 || !ids(row.Unterrichte).includes(fineIds(target.Unterricht)[0])
        || fineIds(target['2Kp Personal_Teilnehmer']).length!==1 || !ids(row.Teilnehmer).includes(fineIds(target['2Kp Personal_Teilnehmer'])[0])
        || (!at(target,item.row) && !at(target,next))) {
        throw new Error(fineDisplayTitle(item)+' hat bereits durchgeführte, abweichende oder nicht eindeutig verknüpfte persönliche Termine.');
      }
    }
    changes.push({item,row,next,targets,resources,personalResources,cancellations,toPool});
  }
  return changes;
}

function fineResourcesMatch(row,resources) {
  return fineParticipantTextMatches(row,resources || {}) &&
    Object.entries(resources || {}).every(([field,links])=>field==='Teilnehmer extern' || (field==='Ergänzende Angaben' ? String(row?.[field] ?? '')===links : sameFineLinks(row?.[field],links)));
}

function fineCorrectionSignature(changes) {
  return JSON.stringify(changes.map(({item,row,next,targets,payload,resources,cancellations=[]})=>[row?._id || item.id,next,targets.map(target=>target._id).sort(),cancellations.map(target=>target._id).sort(),payload,resources]));
}

function fineCorrectionHours({weeks,days,margins}) {
  return JSON.stringify([[...weeks].sort(),[...days].sort(),margins || [60,60]]);
}

function fineCorrectionHasChanges() {
  return fineCorrectionHours(fineDraft.preferences)!==fineCorrectionHours(finePreferences(fineDraft.booking))
    || fineDraft.items.some(item=>item.changed && (item.row || item.day && item.lessonIds.length));
}

async function previewFineCorrection() {
  if(!fineAccess() || !fineCorrecting || busy || !sdk || !fineDraft) return;
  const hours = fineCorrectionHours(fineDraft.preferences);
  const hoursChanged = hours!==fineCorrectionHours(finePreferences(fineDraft.booking));
  if(!fineCorrectionHasChanges()) {
    fineOutput.textContent='Ändere zuerst einen Termin oder die Rahmendienstzeit.';return;
  }
  if(hoursChanged) {
    const invalid=fineDraft.items.find(item=>item.day && !fineExcluded(item) && fineHoursProblem(item,item.day,item.minutes,item.duration));
    if(invalid) {fineOutput.textContent=invalid.title+' liegt außerhalb der neuen Dienstzeit. Bitte verschieben.';return;}
  }
  const draft=fineDraft, panel=openFineTool('Korrektur prüfen');
  const output=node('p','Betroffene Termine werden geladen …');
  panel.append(output);
  busy=true;
  try {
    const [details,personal]=await Promise.all([loadTable('Feinplanung'),loadTable('Ausbildungen')]);
    const changes=fineCorrectionChanges(draft,details,personal);
    const signature=fineCorrectionSignature(changes);
    if(fineDraft!==draft || !get('fine-tool-dialog').open) return;
    output.textContent='Prüfe die Änderungen vor dem Speichern. Bei Unterrichten im Vorrat werden die zugehörigen aktiven persönlichen Termine storniert.';
    if(hoursChanged) panel.append(node('p','Die geänderte Rahmendienstzeit wird für diese Buchung im Browser gespeichert.'));
    if(!changes.length) output.textContent='Nur die Rahmendienstzeit wurde geändert.';
    const list=node('ul');
    for(const {item,row,next,targets,resources,cancellations=[],toPool} of changes) {
      const group=node('li',item.superseded ? fineDisplayTitle(item)+' · entfällt durch Zusammenführen' :
        toPool ? fineDisplayTitle(item)+' · zurück in den Vorrat · '+targets.filter(target=>!cancelled(target)).length+' persönliche Termine werden storniert' : fineDisplayTitle(item)+' · '+(row ? time(item.row.Beginn)+' → ' : 'Neuer Unterricht · ')+time(next.Beginn)+' bis '+time(next.Ende)
        +(row ? ' · '+targets.length+' persönliche Termine' : ''));
      if(resources && Object.keys(resources).length) {
        const names=values=>fineIds(values).map(id=>byRow('2Kp Personal',id)).filter(Boolean).map(personName).join(', ') || '—';
        const rooms=values=>labels(values,'Räume','Eindeutiger Name der Ressource').join(', ') || '—';
        const updates=node('ul');
        if(Object.hasOwn(resources,'Raum')) updates.append(node('li','Raum: '+rooms(item.row.Raum)+' → '+rooms(resources.Raum)));
        if(Object.hasOwn(resources,'Ausbilder')) updates.append(node('li','Ausbilder: '+names(item.row.Ausbilder)+' → '+names(resources.Ausbilder)));
        if(Object.hasOwn(resources,'Teilnehmer')) updates.append(node('li','Interne Teilnehmer: '+names(item.row.Teilnehmer)+' → '+names(resources.Teilnehmer)));
        if(Object.hasOwn(resources,'Teilnehmer extern')) updates.append(node('li','Nicht angelegte Teilnehmer: '+(resources['Teilnehmer extern'] || '—')));
        group.append(updates);
      }
      if(cancellations.length){
        const names=cancellations.map(target=>byRow('2Kp Personal',fineIds(target['2Kp Personal_Teilnehmer'])[0])).filter(Boolean).map(personName);
        group.append(node('p',cancellations.length+' persönliche Termine werden storniert'+(names.length?' · '+distinct(names).join(', '):'')+'.'));
      }
      if(targets.length) {
        const names=node('ul');
        for(const target of targets) {
          const id=fineIds(target['2Kp Personal_Teilnehmer'])[0], person=byRow('2Kp Personal',id);
          names.append(node('li',person ? personName(person) : id));
        }
        group.append(names);
      }
      list.append(group);
    }
    panel.append(list,fineButton('Korrektur bestätigen',()=>applyFineCorrection(draft,signature,output,hoursChanged)));
  } catch(error) {output.textContent=error.message || 'Vorschau konnte nicht geladen werden.';}
  finally {busy=false;}
}

async function applyFineCorrection(draft,signature,output,hoursChanged) {
  if(!fineAccess() || !fineCorrecting || busy || draft!==fineDraft) return;
  busy=true;
  output.textContent='Termine werden aktualisiert …';
  try {
    const [details,personal,bookings]=await Promise.all([loadTable('Feinplanung'),loadTable('Ausbildungen'),loadTable('Buchungen')]);
    if(bookings.get(draft.booking._id)?.Status!=='Planung abgeschlossen') throw new Error('Der Buchungsstatus wurde geändert.');
    const changes=fineCorrectionChanges(draft,details,personal);
    tables.Räume=await loadTable('Räume');
    const blocked=changes.find(({item})=>item.day&&!item.superseded&&(item.rooms||[]).some(id=>fineRoomBlocked(
      byRow('Räume',id),fineKey(item.day,item.minutes),fineKey(item.day,item.minutes+item.duration))));
    if(blocked)throw Error('Für „'+fineDisplayTitle(blocked.item)+'“ ist ein gesperrter Raum eingetragen.');
    if(signature!==fineCorrectionSignature(changes)) throw new Error('Die betroffenen Termine haben sich geändert. Bitte Vorschau erneut öffnen.');
    const prefix=String(draft.booking['Buchungs-ID'] || draft.booking._id)+'-';
    const reserved=new Set([...details.values()].map(row=>row['Ausbildungs-ID']));
    let sequence=Math.max(0,...[...reserved].filter(value=>typeof value==='string' && value.startsWith(prefix))
      .map(value=>/^\d+$/.test(value.slice(prefix.length)) ? Number(value.slice(prefix.length)) : 0));
    for(const {item,row,next,targets,payload,resources,personalResources,cancellations=[],toPool} of changes) {
      if(!row) {
        item.writeId ||= prefix+String(++sequence).padStart(2,'0');
        const found=[...details.values()].filter(entry=>entry['Ausbildungs-ID']===item.writeId);
        if(found.length) {
          if(found.length!==1 || !fineRowMatches(found[0],payload)) throw new Error('Der neue Unterricht ist bereits anders hinterlegt. Bitte Feinplanung neu laden.');
        } else await sdk.addRow({tableName:'Feinplanung',rowData:{...payload,'Ausbildungs-ID':item.writeId,Buchungsart:'Planung'}});
        continue;
      }
      if(item.superseded){
        for(const target of targets)if(!cancelled(target))await sdk.updateRow({tableName:'Ausbildungen',rowId:target._id,rowData:next});
        if(!cancelled(row))await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:next});
        continue;
      }
      if(toPool){
        await cancelFineRemovedPersonal(targets.filter(target=>!cancelled(target)));
        const patch={...next,...resources,'Dauer geplant':item.duration*60,Ausbildungsbezeichnung:item.title};
        if(!fineStoredInPool(row) || !fineResourcesMatch(row,resources) || row.Ausbildungsbezeichnung!==item.title
          || fineDuration(row['Dauer geplant'])!==item.duration)
          await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:patch});
        continue;
      }
      await cancelFineRemovedPersonal(cancellations);
      const same=record=>fineStamp(record.Beginn)===next.Beginn && fineStamp(record.Ende)===next.Ende;
      if(row.Status!==next.Status || !same(row) || fineDuration(row['Dauer geplant'])!==item.duration || !fineResourcesMatch(row,resources) || row.Ausbildungsbezeichnung!==item.title) await sdk.updateRow({
        tableName:'Feinplanung',rowId:row._id,rowData:{...next,...resources,'Dauer geplant':item.duration*60,Ausbildungsbezeichnung:item.title}
      });
      for(const target of targets) if(!same(target) || !fineResourcesMatch(target,personalResources)) await sdk.updateRow({
        tableName:'Ausbildungen',rowId:target._id,rowData:{...next,...personalResources}
      });
    }
    const [savedDetails,savedPersonal]=await Promise.all([loadTable('Feinplanung'),loadTable('Ausbildungen')]);
    for(const {item,row,next,targets,payload,resources,personalResources,cancellations=[],toPool} of changes) {
      if(!row) {
        const matches=[...savedDetails.values()].filter(entry=>entry['Ausbildungs-ID']===item.writeId);
        if(matches.length!==1 || !fineRowMatches(matches[0],payload)) throw new Error('Der neue Unterricht konnte nicht bestätigt werden.');
        continue;
      }
      if(item.superseded){
        if(!cancelled(savedDetails.get(row._id)||{}) || targets.some(target=>!cancelled(savedPersonal.get(target._id)||{})))
          throw new Error('Das Stornieren des zusammengeführten Teilblocks konnte nicht bestätigt werden.');
        continue;
      }
      if(toPool){
        const saved=savedDetails.get(row._id);
        if(!fineStoredInPool(saved) || !fineResourcesMatch(saved,resources) || saved.Ausbildungsbezeichnung!==item.title
          || fineDuration(saved['Dauer geplant'])!==item.duration || targets.some(target=>!cancelled(savedPersonal.get(target._id)||{})))
          throw new Error('Das Zurücklegen in den Vorrat konnte nicht bestätigt werden.');
        continue;
      }
      const confirmed=record=>record?.Status===next.Status && fineStamp(record.Beginn)===next.Beginn && fineStamp(record.Ende)===next.Ende;
      if(!confirmed(savedDetails.get(row._id)) || !fineResourcesMatch(savedDetails.get(row._id),resources)
        || savedDetails.get(row._id).Ausbildungsbezeichnung!==item.title
        || cancellations.some(target=>!cancelled(savedPersonal.get(target._id)||{}))
        || targets.some(target=>!confirmed(savedPersonal.get(target._id)) || !fineResourcesMatch(savedPersonal.get(target._id),personalResources))) {
        throw new Error('Nicht alle Änderungen konnten bestätigt werden.');
      }
    }
    tables.Feinplanung=savedDetails;tables.Ausbildungen=savedPersonal;tables.Buchungen=bookings;
    if(hoursChanged && !saveFinePreferences(draft)) throw new Error('Die Rahmendienstzeit konnte nicht im Browser gespeichert werden.');
    fineDraft=readFineDraft(bookings.get(draft.booking._id));
    removeLocalFineDraft(draft.booking);fineLocalBase=fineFingerprint(fineDraft.booking);
    clearFineHistory();fineCorrecting=fineDirty=false;
    get('fine-tool-dialog').close();
    const returned=changes.filter(change=>change.toPool);
    const updated=changes.filter(change=>!change.toPool && !change.item.superseded).reduce((sum,change)=>sum+change.targets.length,0);
    const cancelledCount=changes.reduce((sum,change)=>sum+(change.cancellations?.length || 0)
      +(change.toPool || change.item.superseded?change.targets.length:0),0);
    fineOutput.textContent='Korrektur gespeichert · '+returned.length+' zurück im Vorrat · '+updated
      +' persönliche Termine aktualisiert · '+cancelledCount+' storniert · '+changes.filter(change=>!change.row).length+' Unterrichte ergänzt.';
    if(hoursChanged) fineOutput.textContent+= ' Rahmendienstzeit gespeichert.';
    try {
      const published=await publishFineHandout(fineDraft.booking._id);
      fineSaveNotice(published?'Korrektur gespeichert · Wochenplan und Outlook-Kalenderdatei angehängt.'
        :'Korrektur gespeichert · Veralteter Wochenplan und Kalenderanhang entfernt.','success');
      renderBookings();renderDashboard();
    } catch(error) {
      fineSaveNotice('Korrektur gespeichert. '+(error.message || 'Anhänge konnten nicht gespeichert werden.')
        +' Über „Unterrichtsplan anhängen / aktualisieren“ kannst du beide Dateien erneut hochladen.','error');
      renderDashboard();
    }
    drawFineBoard();
  } catch(error) {
    output.textContent='Korrektur nicht vollständig bestätigt. '+(error.message || 'Bitte BwTable prüfen.')+' Bei einem Teilfehler kannst du dieselbe Korrektur erneut bestätigen.';
  } finally {busy=false;}
}

async function assignFineResources(){
  if(!fineAccess() || busy || !fineDraft)return;
  const draft=fineDraft;
  const items=draft.items.filter(item=>item.day && item.lessonIds.length && !fineExcluded(item)
    && !finished(item.row || {})).sort((a,b)=>a.day.localeCompare(b.day) || a.minutes-b.minutes);
  if(!items.length)return;
  const panel=openFineTool('Räume und Ausbilder zuweisen',{wide:true});
  const dialog=get('fine-tool-dialog');
  const status=node('p','Verfügbarkeit wird geprüft …','meta');status.setAttribute('role','status');
  panel.append(status);
  const sources=['Räume','Feinplanung','Unterricht','2Kp Personal'];
  busy=true;
  try {await ensureTrainingTables(sources,{force:true});}
  finally {busy=false;}
  if(fineDraft!==draft || !dialog.open || !status.isConnected || !fineAccess())return;
  if(sources.some(table=>!tables[table] || tableErrors.has(table))){
    status.textContent='Raumbelegung oder Ausbilderzuordnung konnte nicht geprüft werden.';return;
  }
  status.textContent='';
  const roomNames=new Map(rows('Räume').map(row=>[row._id,row['Eindeutiger Name der Ressource'] || row._id]));
  const teachers=new Map(rows('2Kp Personal').filter(row=>row.Name || row.Vorname)
    .map(row=>[row._id,personName(row)]).sort((a,b)=>qualificationSort(a[1],b[1])));
  const batch=node('div',null,'fine-batch-toolbar'),list=node('div',null,'fine-batch-list');
  const batchRoom=roomPicker('Raum für Auswahl',[],false);
  const batchTeacher=node('select'),teacherLabel=node('label','Ausbilder für Auswahl');
  teacherLabel.append(batchTeacher);
  const controls=[];
  const selected=()=>controls.filter(entry=>entry.check.checked);
  const applyBatch=fineButton('Auf Auswahl anwenden',()=>{
    for(const entry of selected()){
      if(batchRoom.ids.size)entry.room.ids=new Set(batchRoom.ids);
      if(batchTeacher.value)setTeachers(entry.teacher,[batchTeacher.value]);
    }
    refresh();
  });
  const pickAll=fineButton('Alle auswählen',()=>setSelection(controls));
  batch.append(pickAll,batchRoom.element,teacherLabel,applyBatch);
  panel.append(batch,list);
  let group,day='',entries=[];
  for(const item of items){
    if(item.day!==day){
      day=item.day;entries=[];
      const dayEntries=entries;
      group=node('fieldset');
      group.append(node('legend',time(day)),fineButton('Tag auswählen',()=>setSelection(dayEntries)));
      list.append(group);
    }
    const row=node('div',null,'fine-batch-row');
    const check=node('input');check.type='checkbox';
    const title=node('label',null,'fine-batch-title');
    title.append(check,' '+fineTime(item.minutes)+'–'+fineTime(item.minutes+item.duration)+' · '+fineDisplayTitle(item,false));
    const room=roomPicker('Räume',item.rooms || [],true);
    const eligible=new Set(item.lessonIds.flatMap(id=>ids(byRow('Unterricht',id)?.Ausbilder)));
    const teacher=node('select'),wrapper=node('label','Ausbilder');
    teacher.multiple=true;teacher.size=2;
    const current=item.teachers || [];
    const teacherOptions=new Map([...teachers].filter(([id])=>eligible.has(id)));
    for(const id of current)if(!teacherOptions.has(id))teacherOptions.set(id,(teachers.get(id) || id)+' · bisher eingetragen');
    for(const [id,name] of teacherOptions)teacher.append(new Option(name,id,false,current.includes(id)));
    wrapper.append(teacher);
    const warning=node('small',null,'meta');warning.setAttribute('role','status');
    row.append(title,room.element,wrapper,warning);group.append(row);
    const entry={item,check,room,teacher,eligible,warning};
    controls.push(entry);entries.push(entry);
    for(const control of [check,teacher])control.addEventListener('change',refresh);
  }
  batchTeacher.addEventListener('change',refresh);
  const submit=fineButton('Übernehmen',async()=>{
    if(!fineAccess() || busy || fineDraft!==draft)return;
    const changes=controls.filter(({item,room,teacher})=>!sameFineLinks(item.rooms,[...room.ids]) || !sameFineLinks(item.teachers,teacherValues(teacher)));
    if(changes.length){
      busy=true;submit.disabled=true;
      status.textContent='Verfügbarkeit wird erneut geprüft …';
      try {await ensureTrainingTables(sources,{force:true});}
      finally {busy=false;submit.disabled=false;}
      if(fineDraft!==draft || !dialog.open || !status.isConnected || !fineAccess())return;
      const roomStates=refresh();
      if(sources.some(table=>tableErrors.has(table)) || changes.some(({item,room,teacher})=>{
        const currentEligible=new Set(item.lessonIds.flatMap(id=>ids(byRow('Unterricht',id)?.Ausbilder)));
        return [...room.ids].some(id=>!item.rooms?.includes(id) && roomStates.get(item).get(id)!=='Frei')
          || teacherValues(teacher).some(id=>!item.teachers?.includes(id) && !currentEligible.has(id));
      })){
        status.textContent='Die Auswahl konnte nicht bestätigt werden. Bitte prüfe die verfügbaren Räume und Ausbilder.';return;
      }
      recordFineChange();
      for(const {item,room,teacher} of changes)Object.assign(item,{rooms:[...room.ids],teachers:teacherValues(teacher),changed:true});
      fineDirty=true;
      fineNotice(changes.length+' Unterrichtstermine aktualisiert.','success');
    }
    dialog.close();drawFineBoard();
  });
  panel.append(submit);refresh();

  function teacherValues(select){return [...select.selectedOptions].map(option=>option.value);}
  function setTeachers(select,ids){
    for(const option of select.options)option.selected=ids.includes(option.value);
  }
  function setSelection(entries){
    const select=entries.some(entry=>!entry.check.checked);
    for(const entry of entries)entry.check.checked=select;
    refresh();
  }
  function roomPicker(label,values,multiple){
    const element=node('details',null,'training-choice fine-room-choice'),summary=node('summary');
    const menu=node('div',null,'training-choice-menu');
    const chooser={element,ids:new Set(values),render};
    element.append(summary,menu);
    let last='';
    function render(allowed){
      if(!multiple)for(const id of chooser.ids)if(!allowed.has(id))chooser.ids.delete(id);
      const picked=[...chooser.ids];
      summary.textContent=label+' · '+(picked.map(id=>roomNames.get(id) || id).join(', ') || 'auswählen');
      const signature=JSON.stringify([[...allowed],picked]);
      if(signature===last)return;
      last=signature;
      menu.replaceChildren();
      if(!multiple && picked.length)menu.append(fineButton('Unverändert',()=>{chooser.ids.clear();refresh();}));
      for(const [id,name] of allowed){
        if(!multiple){
          menu.append(fineButton(name,()=>{chooser.ids=new Set([id]);element.open=false;refresh();}));continue;
        }
        const option=node('label'),check=node('input');check.type='checkbox';check.checked=chooser.ids.has(id);
        check.addEventListener('change',()=>{
          if(check.checked)chooser.ids.add(id);else chooser.ids.delete(id);
          refresh();
        });
        option.append(check,node('span',name));menu.append(option);
      }
      for(const id of picked.filter(id=>!allowed.has(id))){
        menu.append(fineButton((roomNames.get(id) || id)+' entfernen',()=>{chooser.ids.delete(id);refresh();}));
      }
      if(!menu.children.length)menu.append(node('p','Keine freien Räume für diesen Zeitraum.','meta'));
    }
    return chooser;
  }
  function refresh(){
    const projected=new Map(controls.map(({item,room})=>[item,{...item,rooms:[...room.ids]}]));
    const blocks=draft.items.map(item=>projected.get(item) || item);
    const states=new Map();
    for(const {item,room,warning} of controls){
      const options=fineRoomOptions(projected.get(item),item.day,item.minutes,item.duration,blocks);
      const byId=new Map(options.map(({room,state})=>[room._id,state]));
      states.set(item,byId);
      room.render(new Map([...roomNames].filter(([id])=>byId.get(id)==='Frei')));
      warning.textContent=[...room.ids].filter(id=>byId.get(id)!=='Frei')
        .map(id=>(roomNames.get(id) || id)+' · '+(byId.get(id) || 'Ungeprüft')).join(' · ');
    }
    const marked=selected(),previous=batchTeacher.value;
    batchRoom.render(new Map([...roomNames].filter(([id])=>marked.length && marked.every(({item})=>states.get(item).get(id)==='Frei'))));
    batchTeacher.replaceChildren(new Option('Unverändert',''),...[...teachers]
      .filter(([id])=>marked.length && marked.every(entry=>entry.eligible.has(id))).map(([id,name])=>new Option(name,id)));
    if([...batchTeacher.options].some(option=>option.value===previous))batchTeacher.value=previous;
    applyBatch.disabled=!marked.length || (!batchRoom.ids.size && !batchTeacher.value);
    return states;
  }
}

get('fine-edit-participants').addEventListener('click',()=>{
  if(!fineAccess() || !trainingPermission('feinplanung-teilnehmer') || !fineDraft)return;
  if(busy){fineOutput.textContent='Ein Speichervorgang läuft. Öffne die Teilnehmerpflege danach erneut.';return;}
  const draft=fineDraft, booking=draft.booking;
  const panel=openFineTool('Teilnehmer bearbeiten');
  if(fineDirty){
    panel.append(node('p','Speichere zuerst die offenen Änderungen in der Feinplanung.'));
    return;
  }
  const original=fineIds(booking.Teilnehmer);
  const selected=new Set(original);
  const people=rows('2Kp Personal');
  const choices=people.map(person=>[person._id,personName(person)]).sort((a,b)=>qualificationSort(a[1],b[1]));
  const status=node('p',null,'meta');status.setAttribute('role','status');
  const save=fineButton('Teilnehmer speichern',async()=>{
    if(busy || draft!==fineDraft || fineDirty || !fineAccess() || !trainingPermission('feinplanung-teilnehmer'))return;
    if(sameFineLinks(original,[...selected])){get('fine-tool-dialog').close();return;}
    busy=save.disabled=true;
    const picker=panel.querySelectorAll('input,button');
    for(const control of picker)control.disabled=true;
    status.textContent='Teilnehmer werden gespeichert …';
    try{
      const names=['Buchungen','Feinplanung','Ausbildungen','2Kp Personal'];
      const [bookings,details,personal,currentPeople]=await Promise.all(names.map(name=>loadTable(name)));
      const current=bookings.get(booking._id);
      if(!trainingRowVisible('Buchungen',current) || cancelled(current) || finished(current)
        || !sameFineLinks(current.Teilnehmer,original))throw Error('Die Buchung wurde geändert. Bitte Feinplanung neu laden.');
      const [added,removed]=[[...selected].filter(id=>!original.includes(id)),new Set(original.filter(id=>!selected.has(id)))];
      if(added.some(id=>!currentPeople.has(id)))throw Error('Eine neu ausgewählte Person ist nicht mehr verfügbar.');
      const forward=fineIds(current.Feinplanung);
      if(forward.some(id=>!details.has(id)))throw Error('Verknüpfte Feinplanung konnte nicht vollständig geladen werden.');
      const updates=[], transferDetails=[];
      for(const row of details.values()){
        const parents=fineIds(row.Buchungen);
        if(!forward.includes(row._id) && !parents.includes(booking._id))continue;
        if(cancelled(row) || finished(row) || !fineIds(row.Unterrichte).length)continue;
        if(parents.some(id=>id!==booking._id))throw Error('Ein Unterricht ist mehreren Buchungen zugeordnet.');
        if(current.Status==='Planung abgeschlossen' && row.Status==='Planung abgeschlossen' && added.length)
          transferDetails.push(row._id);
        const wanted=distinct([...fineIds(row.Teilnehmer).filter(id=>!removed.has(id)),...added]);
        if(sameFineLinks(row.Teilnehmer,wanted))continue;
        const cancellations=fineRemovedPersonal({row,people:wanted},row,personal);
        if(cancellations.some(finished))throw Error('Ein abzuwählender Teilnehmer wurde in diesem Unterricht bereits als durchgeführt bestätigt.');
        updates.push({row,wanted,cancellations});
      }
      await cancelFineRemovedPersonal(updates.flatMap(update=>update.cancellations));
      for(const {row,wanted} of updates)
        await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:{Teilnehmer:wanted}});
      const savedDetails=updates.length ? await loadTable('Feinplanung') : details;
      if(updates.some(({row,wanted})=>!savedDetails.has(row._id)||!sameFineLinks(savedDetails.get(row._id).Teilnehmer,wanted)))
        throw Error('Die Teilnehmer in der Feinplanung konnten nicht vollständig bestätigt werden.');
      const created=transferDetails.length
        ? await fineExport(current,{detailIds:transferDetails,people:added}) : 0;
      await sdk.updateRow({tableName:'Buchungen',rowId:booking._id,rowData:{Teilnehmer:[...selected]}});
      const savedBookings=await loadTable('Buchungen');
      if(!savedBookings.has(booking._id)||!sameFineLinks(savedBookings.get(booking._id).Teilnehmer,[...selected]))
        throw Error('Die Teilnehmer in der Buchung konnten nicht bestätigt werden.');
      tables.Buchungen=savedBookings;tables.Feinplanung=transferDetails.length ? tables.Feinplanung : savedDetails;
      get('fine-tool-dialog').close();
      switchFineBooking(booking._id);
      fineSaveNotice('Teilnehmer in Buchung und '+updates.length+' Unterrichtsterminen gespeichert.'+(created?' '+created+' persönliche Termine angelegt.':''),'success');
      renderDashboard();renderBookings();
    }catch(error){
      status.textContent=error.message || 'Die Teilnehmeränderung konnte nicht bestätigt werden.';
    }finally{
      busy=false;
      for(const control of picker)control.disabled=false;
      save.disabled=false;
    }
  });
  panel.append(node('p',eventName(booking,false)),bookingEditPeople(choices,selected,true,people,original),status,save);
});
