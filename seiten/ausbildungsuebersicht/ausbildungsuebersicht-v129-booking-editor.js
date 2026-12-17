'use strict';

const bookingEditLinks=new Map([
  ['Module','Module'],['Unterrichte','Unterricht'],['Teilnehmer','2Kp Personal']
]);
const bookingEditName=name=>trainingNormalize(name).replace(/[^a-z0-9]/g,'');
const bookingEditHidden=new Set(['aktion','feinplanung','anfragenausbildung','anfragenausbildungen','fehlermeldung',
  'id','idarch','archived','locked','archivedlocked','idarchivedlocked','buchungsid']);
const bookingEditApplicantGroups=[
  ['Dienstgrad',/^(dienstgrad|dienstgradamtsbezeichnung|dgrad)$/],
  ['Antragsteller',/^(name)?antrags?steller$/],
  ['Dienstliche E-Mail-Adresse',/^(dienstliche?email(adresse)?)$/],
  ['Erreichbarkeit',/erreichbarkeit/],
  ['Buchungseingang',/^buchungseingang$/]
];
const bookingEditApplicant=document.getElementById('booking-edit-applicant');
const bookingEditPriority=['buchungsart','ausbildungsbezeichnung','bezeichnung','beginn','ende',
  'module','unterrichte','teilnehmer','teilnehmerextern'];
const bookingEditRank=column=>{
  const index=bookingEditPriority.indexOf(bookingEditName(column.name));
  return index<0?bookingEditPriority.length:index;
};
const bookingEditTypes=new Set(['text','long-text','email','url','number','date','checkbox','single-select','multiple-select','link','file','image']);
const bookingEditStatus=get('booking-edit-status');
const bookingEditSearch=get('booking-edit-search');
const bookingEditSelect=get('booking-edit-select');
const bookingEditFields=get('booking-edit-fields');
let bookingEditState=null,bookingEditGeneration=0;

function canEditBooking(){
  return !!trainingAccess && !trainingAccess.external && !trainingAccess.guest && trainingPermission('buchung-bearbeiten');
}

function renderBookingEditor(){
  if(!canEditBooking())return;
  const query=trainingNormalize(bookingEditSearch.value);
  const old=bookingEditSelect.value;
  const label=row=>[row.Ausbildungsbezeichnung || row['Buchungs-ID'] || row._id,period(row),row.Status].filter(Boolean).join(' · ');
  const bookings=[...rows('Buchungen')].filter(row=>row._id===old || trainingNormalize(label(row)+' '+(row['Buchungs-ID'] || '')).includes(query))
    .sort((a,b)=>String(b.Beginn ?? '').localeCompare(String(a.Beginn ?? '')) || qualificationSort(label(a),label(b)));
  bookingEditSelect.replaceChildren(new Option('Buchung auswählen',''),...bookings.map(row=>new Option(label(row),row._id)));
  bookingEditSelect.value=bookings.some(row=>row._id===old)?old:'';
}

async function readEditableBooking(id){
  const limit=100;
  let columns=[];
  for(let start=0;;start+=limit){
    const {data}=await sdk.listRows({tableName:'Buchungen',start,limit});
    if(!Array.isArray(data?.results))throw Error('Buchungen konnten nicht gelesen werden.');
    if(Array.isArray(data.metadata) && data.metadata.length)columns=data.metadata;
    const row=data.results.find(candidate=>candidate._id===id);
    if(row)return {row,columns};
    if(data.results.length<limit)throw Error('Die Buchung ist nicht mehr verfügbar.');
  }
}

function bookingEditWritable(column){
  return bookingEditTypes.has(column.type) && !column.readonly && !column.readOnly
    && !column.is_readonly && !column.is_read_only && column.writable!==false && column.editable!==false;
}

function bookingEditValue(row,column){
  return Object.hasOwn(row,column.name)?row[column.name]:row[column.key];
}

function bookingEditChoices(column){
  return column.data?.options || column.options || [];
}

function bookingEditCanonical(value,column,withTime=false){
  if(column.type==='link')return fineIds(value);
  if(column.type==='file' || column.type==='image')
    return items(value).map(file=>typeof file==='string'?file:file?.url || '').filter(Boolean);
  if(['single-select','multiple-select'].includes(column.type)){
    const normalize=entry=>{
      const key=entry?.id ?? entry?.name ?? entry;
      return bookingEditChoices(column).find(choice=>choice.id===key || choice.name===key)?.name ?? key;
    };
    return column.type==='multiple-select'?items(value).map(normalize).filter(Boolean).sort():normalize(value) || '';
  }
  if(column.type==='date')return String(value ?? '').replace(' ','T').slice(0,withTime?16:10);
  if(column.type==='number')return value===null || value===undefined || value===''?null:Number(value);
  if(column.type==='checkbox')return Boolean(value);
  return String(value?.text ?? value?.preview ?? value ?? '');
}

function bookingEditControl(column,value,related){
  const {name,type}=column;
  const withTime=type==='date' && (/HH|hh/.test(column.data?.format || '') || /^\d{4}-\d{2}-\d{2}[T ]\d\d:\d\d/.test(String(value ?? '')));
  const original=bookingEditCanonical(value,column,withTime);
  const label=node('label',name);
  if(type==='link' && !related)return null;
  let input;
  if(type==='file' || type==='image'){
    const box=node('div',null,'booking-edit-files');
    const keep=new Set(original);
    const uploaded=new Map();
    for(const entry of items(value)){
      const url=typeof entry==='string'?entry:entry?.url;
      if(!url)continue;
      const line=node('label'),check=node('input');
      check.type='checkbox';check.checked=true;
      check.addEventListener('change',()=>{if(check.checked)keep.add(url);else keep.delete(url);});
      line.append(check,' '+(entry?.name || 'Vorhandene Datei'));box.append(line);
    }
    input=node('input');input.type='file';input.multiple=true;
    if(type==='image')input.accept='image/*';
    input.addEventListener('change',()=>uploaded.clear());
    label.append(input);
    box.prepend(label);
    return {element:box,original,withTime,
      changed:()=>Boolean(input.files.length) || original.some(url=>!keep.has(url)),
      value:async()=>{
        const results=[];
        for(const [index,file] of [...input.files].entries()){
          if(!uploaded.has(index)){
            const saved=await (type==='image'?sdk.uploadImage({file}):sdk.uploadFile({file}));
            if(!saved?.url)throw Error('Datei konnte nicht hochgeladen werden: '+file.name);
            uploaded.set(index,saved);
          }
          results.push(type==='image'?uploaded.get(index).url:uploaded.get(index));
        }
        return [...items(value).filter(file=>keep.has(typeof file==='string'?file:file?.url)),...results];
      }};
  }
  if(['link','single-select','multiple-select'].includes(type)){
    const multiple=type==='multiple-select' || type==='link' && column.data?.is_multiple!==false;
    const selected=new Set(items(original));
    const known=new Map(type==='link'?related.map(row=>[row._id,bookingEditLinkLabel(row,name)]):
      bookingEditChoices(column).map(option=>[option.name,option.name]));
    for(const entry of items(value)){
      const key=type==='link'?idOf(entry):bookingEditCanonical(entry,{...column,type:'single-select'});
      if(key && !known.has(key))known.set(key,entry?.display_value || entry?.name || key);
    }
    const choices=[...known].sort((a,b)=>qualificationSort(a[1],b[1]));
    let element=label,own;
    if(name==='Teilnehmer' && type==='link'){
      element=bookingEditPeople(choices,selected,multiple,related);
      own=()=>[...selected].sort();
    }else if(multiple){
      const dropdown=node('details',null,'training-choice');
      const summary=node('summary');
      const menu=node('div',null,'training-choice-menu');
      const update=()=>{summary.textContent=name+(selected.size?' · '+selected.size+' ausgewählt':' auswählen');};
      for(const [key,text] of choices){
        const option=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(key);
        check.addEventListener('change',()=>{if(check.checked)selected.add(key);else selected.delete(key);update();});
        option.append(check,node('span',text));menu.append(option);
      }
      dropdown.append(summary,menu);update();element=dropdown;
      own=()=>[...selected].sort();
    }else{
      input=node('select');
      input.append(new Option('Keine Auswahl',''),...choices.map(([key,text])=>new Option(text,key,false,selected.has(key))));
      label.append(input);
      own=()=>type==='link'?items(input.value).filter(Boolean):input.value;
    }
    const baseline=type==='link' || multiple?items(original).sort():original;
    return {element,original,withTime,changed:()=>JSON.stringify(own())!==JSON.stringify(baseline),
      value:()=>type==='link'?own():own() || null};
  }

  input=node(type==='long-text'?'textarea':'input');
  if(type==='long-text')input.rows=4;
  else if(type==='date')input.type=withTime?'datetime-local':'date';
  else if(type==='number'){input.type='number';input.step=name==='Max Teilnehmer'?'1':'any';if(name==='Max Teilnehmer')input.min='0';}
  else input.type=type;
  if(type==='checkbox')input.checked=original;
  else input.value=original ?? '';
  label.append(input);
  const own=()=>type==='checkbox'?input.checked:type==='number'?(input.value===''?null:Number(input.value)):input.value;
  return {element:label,original,withTime,changed:()=>own()!==original,
    value:()=>type==='date'?own().replace('T',' ') || null:own()};
}

function bookingEditPeople(choices,selected,multiple,related,checklist){
  const element=node('div'),label=node('label','Teilnehmer suchen'),search=node('input');
  search.type='search';search.autocomplete='off';label.append(search);
  const hint=node('small',null,'meta');hint.setAttribute('role','status');
  const results=node('div',null,'planning-people'),selection=node('div',null,'planning-people');
  const available=new Map(related.map(row=>[row._id,row]));
  const known=new Map(choices);
  const button=(text,handler)=>{
    const control=node('button',text);control.type='button';
    control.addEventListener('click',handler);return control;
  };
  function add(id){
    if(!multiple)selected.clear();
    selected.add(id);search.value='';draw();search.focus();
  }
  function draw(redrawSelection=true){
    const query=trainingNormalize(search.value);
    const matches=query?choices.filter(([id,text])=>available.has(id) && !selected.has(id)
      && trainingNormalize(text).includes(query)).map(([id,text])=>({id,text,key:trainingNormalize(text)}))
      .sort((a,b)=>Number(b.key===query)-Number(a.key===query)
        || Number(b.key.startsWith(query))-Number(a.key.startsWith(query)) || qualificationSort(a.text,b.text)):[];
    results.replaceChildren(...matches.map(({id,text})=>button(text,()=>add(id))));
    if(checklist && redrawSelection) {
      selection.replaceChildren(...distinct([...checklist,...selected]).map(id=>{
        const text=known.get(id) || 'Verknüpfter Teilnehmer';
        const label=node('label',null,'check');
        const check=node('input');check.type='checkbox';check.checked=selected.has(id);
        check.addEventListener('change',()=>{
          if(check.checked)selected.add(id);else selected.delete(id);
          draw(false);
        });
        label.append(check,document.createTextNode(text));
        return label;
      }));
    } else if(!checklist) {
      selection.replaceChildren(...[...selected].map(id=>{
        const text=known.get(id) || id;
        const remove=button(text+' ×',()=>{selected.delete(id);draw();search.focus();});
        remove.setAttribute('aria-label',text+' entfernen');return remove;
      }));
    }
    const first=matches[0];
    const ambiguous=first && matches.filter(match=>match.key===first.key).length>1;
    hint.textContent=ambiguous?'Bitte die Person in der Trefferliste auswählen.':
      first?first.text+' · Tab zum Auswählen':query?'Kein passender Name.':'';
    return ambiguous?null:first;
  }
  search.addEventListener('input',draw);
  search.addEventListener('keydown',event=>{
    if(event.key==='Enter')event.preventDefault();
    if(event.key!=='Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey)return;
    const match=draw();
    if(match){event.preventDefault();add(match.id);}
  });
  element.append(label,hint,results,selection);draw();return element;
}

function renderBookingEditApplicant(row,columns){
  const list=node('dl');
  for(const [label,pattern] of bookingEditApplicantGroups){
    for(const column of columns.filter(column=>pattern.test(bookingEditName(column.name)))){
      const raw=bookingEditValue(row,column);
      const value=column.type==='link' || Array.isArray(raw)
        ? items(raw).map(entry=>entry?.display_value || entry?.name || entry?.text || entry).join(', ')
        : bookingEditCanonical(raw,column);
      list.append(node('dt',label==='Erreichbarkeit'?column.name:label),node('dd',value || '—'));
    }
  }
  bookingEditApplicant.replaceChildren(node('h3','Antragsteller'),list);
  bookingEditApplicant.hidden=!list.children.length;
}

function bookingEditLinkLabel(row,name){
  if(name==='Teilnehmer')return personName(row);
  return [row.Ausbildungsbezeichnung || row.Bezeichnung || row['Ausbildungs-ID'] || row.Name || row._id,
    row.Beginn && period(row)].filter(Boolean).join(' · ');
}

async function openBookingEditor(){
  if(!canEditBooking() || busy)return;
  const id=bookingEditSelect.value;
  if(bookingEditState?.controls.some(([,control])=>control.changed()) && !window.confirm('Ungespeicherte Änderungen an dieser Buchung verwerfen?')){
    bookingEditSelect.value=bookingEditState.id;return;
  }
  const generation=++bookingEditGeneration;
  bookingEditState=null;
  bookingEditFields.replaceChildren();
  bookingEditApplicant.hidden=true;
  bookingEditApplicant.replaceChildren();
  bookingEditStatus.textContent='';
  get('booking-edit-save').disabled=true;
  if(!id || !byRow('Buchungen',id))return;
  bookingEditStatus.textContent='Buchung wird geladen …';
  try {
    const {row,columns}=await readEditableBooking(id);
    if(!columns.length)throw Error('BwTable hat keine lesbaren Spalten für Buchungen geliefert.');
    const writable=columns.filter(column=>bookingEditWritable(column) && !bookingEditHidden.has(bookingEditName(column.name))
      && !bookingEditApplicantGroups.some(([,pattern])=>pattern.test(bookingEditName(column.name))))
      .sort((a,b)=>bookingEditRank(a)-bookingEditRank(b));
    const linked=[...new Set(writable.filter(column=>column.type==='link').map(column=>bookingEditLinks.get(column.name)).filter(Boolean))];
    const linkedRows=new Map(await Promise.all(linked.map(async table=>{
      try{
        const records=await loadTable(table);
        return [table,[...records.values()].filter(record=>trainingRowVisible(table,record))];
      }catch{return [table,null];}
    })));
    if(generation!==bookingEditGeneration || !canEditBooking())return;
    const controls=writable.flatMap(column=>{
      const related=linkedRows.get(bookingEditLinks.get(column.name));
      const control=bookingEditControl(column,bookingEditValue(row,column),related);
      return control?[[column,control]]:[];
    });
    const primary=new Set(['buchungsart','ausbildungsbezeichnung','bezeichnung']);
    const participants=new Set(['teilnehmer','teilnehmerextern']);
    let group=null;
    for(const [column,control] of controls){
      const name=bookingEditName(column.name);
      const key=primary.has(name)?'primary':participants.has(name)?'participants':'';
      if(!key){group=null;bookingEditFields.append(control.element);continue;}
      if(group?.dataset.group!==key){
        group=node('div',null,'booking-edit-pair planning-wide');group.dataset.group=key;
        bookingEditFields.append(group);
      }
      group.append(control.element);
    }
    renderBookingEditApplicant(row,columns);
    bookingEditState={id,controls};
    get('booking-edit-save').disabled=!controls.length;
    const unavailable=writable.filter(column=>!controls.some(([other])=>other===column)).map(column=>column.name);
    bookingEditStatus.textContent=unavailable.length ? 'Keine Auswahldaten für: '+unavailable.join(', ')+'.' : '';
  }catch(error){
    if(generation===bookingEditGeneration)bookingEditStatus.textContent=error.message || 'Die Buchung konnte nicht geladen werden.';
  }
}

function bookingEditConflicts(latest,changes){
  return changes.filter(([column,control])=>JSON.stringify(bookingEditCanonical(
    bookingEditValue(latest,column),column,control.withTime))!==JSON.stringify(control.original)).map(([column])=>column.name);
}

async function saveBookingEditor(event){
  event.preventDefault();
  const state=bookingEditState;
  if(!canEditBooking() || busy || !state)return;
  const changes=state.controls.filter(([,control])=>control.changed());
  if(!changes.length){bookingEditStatus.textContent='Keine Änderungen.';return;}
  const save=get('booking-edit-save');
  busy=save.disabled=bookingEditSelect.disabled=bookingEditFields.disabled=true;
  try {
    const current=(await loadTable('Buchungen')).get(state.id);
    if(!trainingVisible(current))throw Error('Die Buchung ist nicht mehr in deinem freigegebenen Bereich sichtbar.');
    const {row}=await readEditableBooking(state.id);
    const conflicts=bookingEditConflicts(row,changes);
    if(conflicts.length)throw Error('In BwTable inzwischen geändert: '+conflicts.join(', ')+'. Bitte Buchung neu öffnen.');
    const data={};
    for(const [column,control] of changes.filter(([column])=>!['file','image'].includes(column.type)))data[column.name]=await control.value();
    const effective=name=>Object.hasOwn(data,name)?data[name]:current[name];
    const begin=dateKey(effective('Beginn')),end=dateKey(effective('Ende'));
    if((Object.hasOwn(data,'Beginn') || Object.hasOwn(data,'Ende')) && begin && end && end<begin)
      throw Error('Das Ende muss am oder nach dem Beginn liegen.');
    if(Object.hasOwn(data,'Max Teilnehmer') && data['Max Teilnehmer']!==null &&
      (!Number.isSafeInteger(data['Max Teilnehmer']) || data['Max Teilnehmer']<0))
      throw Error('Max. Teilnehmer muss eine nichtnegative ganze Zahl sein.');
    const files=changes.filter(([column])=>['file','image'].includes(column.type));
    for(const [column,control] of files)data[column.name]=await control.value();
    if(files.length){
      const latest=await readEditableBooking(state.id);
      if(bookingEditConflicts(latest.row,changes).length)throw Error('Die Buchung wurde während des Uploads geändert. Bitte neu öffnen.');
    }
    if(!canEditBooking())throw Error('Die Freigabe zur Buchungsbearbeitung fehlt.');
    await sdk.updateRow({tableName:'Buchungen',rowId:state.id,rowData:data});
    const {row:saved}=await readEditableBooking(state.id);
    const unconfirmed=changes.filter(([column,control])=>JSON.stringify(bookingEditCanonical(
      bookingEditValue(saved,column),column,control.withTime))!==JSON.stringify(bookingEditCanonical(data[column.name],column,control.withTime)));
    if(unconfirmed.length)throw Error('Nicht bestätigt: '+unconfirmed.map(([column])=>column.name).join(', ')+'. Bitte Buchung neu öffnen.');
    tables.Buchungen=await loadTable('Buchungen');
    bookingEditState=null;
    renderBookingEditor();
    renderBookings();renderDashboard();
  }catch(error){
    bookingEditStatus.textContent=error.message || 'Die Buchung konnte nicht gespeichert werden.';
    return;
  }finally{busy=save.disabled=bookingEditSelect.disabled=bookingEditFields.disabled=false;}
  await openBookingEditor();
  if(!bookingEditStatus.textContent)bookingEditStatus.textContent='Änderungen gespeichert.';
}

bookingEditSearch.addEventListener('input',renderBookingEditor);
bookingEditSelect.addEventListener('change',openBookingEditor);
get('booking-edit-form').addEventListener('submit',saveBookingEditor);
