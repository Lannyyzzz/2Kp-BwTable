'use strict';

const curriculumColumns={
  Module:{
    "Bezeichnung":['0000',{}],
    "Beschreibung":['dgeN',{}],
    "Voraussetzungen":['buXE',{}],
    "Nummer":['EqpE',{}],
    "Art":schema.Module.Art,
    "BAZ":['hHwI',{
      "579915":"COMINT Sprache",
      "740237":"COMINT TErf",
      "376095":"ELINT",
      "284519":"SAW",
      "957850":"LtgdErf",
      "236665":"Übergreifend",
      "16817":"Projekt 424",
    }],
    "BAZ Modul":['H6rq',{
      "919901":"COMINT Spr Grundlagen",
      "584115":"COMINT Spr Modul A",
      "884888":"COMINT Spr Modul B",
      "676029":"TErf Grundlagen",
      "704356":"TErf A",
      "875165":"TErf B",
      "631904":"TErf D",
      "464331":"TErf E",
      "162359":"ELINT Grundlagen",
      "66263":"ELINT Modul A",
      "374744":"ELINT Modul B1",
      "562817":"ELINT Modul B2",
      "675405":"ELINT Modul B3",
      "360806":"ELINT Modul E",
      "56624":"SAW Modul A",
      "559891":"SAW Modul B1",
      "15703":"SAW Modul B2",
      "997436":"SAW Lageführung",
      "59979":"BAZ bedarfsorientiert",
      "191179":"AusbB ELINT",
      "328756":"Ausb 424",
      "315628":"Projekt 424",
      "228441":"SAW Grundlagen",
    }],
    "Unterricht_Link":['Zlgf',{}],
  },
  Unterricht:{
    "Bezeichnung":['0000',{}],
    "Nummer":['a81n',{}],
    "Art":['M3P6',{"539225": "BAZ", "441488": "Unterricht", "409118": "Industrieschulung", "358277": "Termine", "41029": "SonderLg"}],
    "BAZ":['hHwI',{"579915": "COMINT Sprache", "740237": "COMINT TErf", "376095": "ELINT", "284519": "SAW", "146694": "Übergreifend"}],
    "BAZ Modul":['H6rq',{
      "919901":"COMINT Spr Grundlagen",
      "584115":"COMINT Spr Modul A",
      "884888":"COMINT Spr Modul B",
      "676029":"TErf Grundlagen",
      "704356":"TErf A",
      "875165":"TErf B",
      "631904":"TErf D",
      "464331":"TErf E",
      "162359":"ELINT Grundlagen",
      "66263":"ELINT Modul A",
      "374744":"ELINT Modul B1",
      "562817":"ELINT Modul B2",
      "675405":"ELINT Modul B3",
      "360806":"ELINT Modul E",
      "605913":"SAW Grundlagen",
      "56624":"SAW Modul A",
      "559891":"SAW Modul B1",
      "15703":"SAW Modul B2",
      "118727":"SAW Lageführung",
      "874280":"SAW Bedarfsorientiert",
      "477648":"AusbB ELINT",
    }],
    "BAZ Module":['VpD7',{}],
    "Modul Grobziel":['TXvc',{
      "546564":"Grundlagen",
      "185322":"Zivile und militärische Flugsicherung/Grundlagen Einsatzführungsdienst",
      "562820":"International Civil Aviation Organisation (ICAO)",
      "245091":"Grundlagen der Luftstreitkräfte der aufzuklärenden Nationen/Staaten.",
      "524147":"Einsatzarten und Operationsformen von Luftkriegsmitteln",
      "467979":"Verschriftung und Meldeerstattung",
      "27078":"Grundlagen der Seestreitkräfte",
      "593731":"Betriebliche Grundlagen Seestreitkräfte",
      "129378":"Grundlagen der Luftverteidigungskräfte",
      "127244":"Betriebliche Grundlagen Luftverteidigungskräfte",
      "173835":"Allgemeine und Betriebliche Grundlagen Landstreitkräfte",
      "857015":"Grundsätze für das Betreiben von FmAufklStellen",
      "178215":"Vorstellung/Einweisung auf den seegestützten Sensor und die Referenzanlage",
      "863942":"Einführung in die Schulungsumgebung und grundlegenden Softwaretools",
      "677048":"Grundlagen Modem- und Verfahrensparameter",
      "410352":"Fortgeschrittene Signalklassifikation",
      "594437":"Einweisung in das aktuelle AZG",
      "754950":"Bedienung und Nutzung TAC-Anlage FD-Boot",
      "348290":"Bedienung und Nutzung TAC Mobil",
      "934328":"Einweisung in die taktisch betriebliche Auswertung",
      "916952":"Einweisung Verfahrensanalyse",
      "335327":"Radarparameter",
      "972064":"CW-Radar (Continuous Wave-Radar)",
      "915917":"Pulsradargeräte",
      "80279":"Wellenausbreitung",
      "341717":"Antennentechnik",
      "678477":"Digitalisierung",
      "431804":"Melde- und Berichtswesen (MuB)",
      "173065":"ELINT-Toolbox (ETB)",
      "104724":"Signal Eingabe Schablone (SES)",
      "615504":"Technical Pulse Analyzer (TPA)",
      "82953":"WPU 500/2000 – GUI Theorie",
      "610368":"WPU 500/2000 GUI Praxis",
      "790561":"Bearbeitung von Rohdaten mit ETB und TPA",
      "93585":"Bedienung/Nutzung des Realtime Pulse Processing (RPP)",
      "537853":"Vertiefungsausbildung",
      "44051":"Aufklärungsanlage FD-Boot",
      "19499":"Einweisung Geräte der Aufklärungsanlage (Radarparameter Erfassungsanlage I)",
      "927900":"Praxis Live-Erfassung I",
      "33236":"Radarparameter Erfassungsanlage II",
      "587418":"Praxis Live-Erfassung II",
      "464718":"Radarparameter Erfassungsanlage III",
      "869184":"Praxis Live-Erfassung III",
      "667039":"Erfolgskontrolle/Leistungsnachweis",
      "275617":"Wiederholung/Auffrischung Teilmodul B1 – ELINT-Operator",
      "60468":"Radarparameter Erfassungsanlage IV",
      "445444":"TPA und ETB",
      "816054":"SES und XPS-ELINT",
      "642576":"Aufzeichnung WPU 500/2000",
      "823022":"Fehlersuche Signalweg Erfassungsanlage FD-Boot",
      "674232":"Wiederholung/Auffrischung Teilmodul B2 – Wachleiter",
      "118265":"Aufzeichnung von Signalen für die Technische Analyse",
      "824664":"Administration Erfassungsanlage FD-Boot",
      "725314":"Betriebsartenklassifikation (vertiefende Fähigkeit)",
      "173279":"Erstellung Parametrierungsprotokolle",
      "642508":"Erstellung Radarprofile",
      "367576":"Einführung in das Modul",
      "160632":"Grundlagen Taktik/Lage Rot",
      "814897":"Einführung in Softwareanwendungen und Grundlagendatenbanken",
      "615175":"Grundlagen Melde- und Berichtswesen (MuB)",
      "539612":"Ausbildung EMZe (2.Kp)",
      "773308":"Einweisung in die Aufgaben der EMZe (2.Kp)",
      "614321":"Einweisung in systemspezifische Abläufe und Softwareanwendungen in der EMZe (2.Kp)",
      "484097":"Dislozierung, Ausrüstung und Verfahren RUS-SK im AZG",
      "662542":"Einsatz als SIGINT-Operator an Bord von Flottendienstbooten",
      "126409":"Einweisung zum SIGINT Meister (Aufklärungsfahrt FD-Boot)",
      "577067":"Grundlagen der Landstreitkräfte",
      "992888":"Exkursion",
      "740882":"Organisatorisch",
    }],
    "Max Punkte":['6uAq',{}],
    "Dauer":['Fwy3',{}],
    "Ausbilder":['esAN',{}],
  },
};
for(const [table,columns] of Object.entries(curriculumColumns)) Object.assign(schema[table],columns);
for(const name of ['Beschreibung','Voraussetzungen'])schema.Unterricht[name]=[name,{}];

const curriculumAccess=()=>internalView && approvalVisible && trainingPermission('curriculum');
const curriculumCreatePermission=table=>table==='Module'?'curriculum-modul-anlegen':'curriculum-unterricht-anlegen';
const curriculumOutput=()=>get('curriculum-output');
let curriculumModule='', curriculumDrag=null;
function clearCurriculumDrag() {
  curriculumDrag=null;
  for(const id of ['curriculum-pool','curriculum-assigned']) get(id).classList.remove('curriculum-drop-ready');
}
const curriculumFields={
  Module:[['Bezeichnung','text'],['Nummer','text'],['Art','choice'],['BAZ','choice'],['BAZ Modul','choice'],['Beschreibung','long'],['Voraussetzungen','long']],
  Unterricht:[['Bezeichnung','text'],['Nummer','text'],['Art','choice'],['BAZ','choice'],['BAZ Modul','choice'],['Modul Grobziel','choice'],
    ['Dauer','number','Dauer in Minuten'],['Max Punkte','number'],['Ausbilder','people']]
};
const curriculumIdList=value=>[...new Set(ids(value))];
const curriculumOption=(input,label,value)=>input.append(new Option(label,value));
const curriculumFieldValue=(field,record)=>{
  const value=record?.[field]?.text ?? record?.[field];
  if(field==='Dauer' && value!=null && value!=='') return /^\d+:\d{2}$/.test(String(value)) ? fineDuration(value) : Number(value)/60;
  return value ?? '';
};
function curriculumAssignments() {
  const memberships=new Map(rows('Unterricht').map(lesson=>[lesson._id,new Set(curriculumIdList(lesson['BAZ Module']))]));
  for(const module of rows('Module')) {
    for(const id of curriculumIdList(module.Unterricht_Link)) memberships.get(id)?.add(module._id);
  }
  return memberships;
}
function curriculumRender() {
  if(!curriculumAccess()) return;
  const list=get('curriculum-modules'),available=get('curriculum-pool'),assigned=get('curriculum-assigned');
  const membership=curriculumAssignments();
  const modules=rows('Module').sort((a,b)=>qualificationSort(qualificationLabel(a),qualificationLabel(b)));
  const lessons=rows('Unterricht').sort((a,b)=>qualificationSort(qualificationLabel(a),qualificationLabel(b)));
  list.replaceChildren();available.replaceChildren();assigned.replaceChildren();
  get('curriculum-link-mode').textContent=typeof sdk?.addLink==='function' ? 'addLink verfügbar' : 'addLink fehlt im SDK · Zuordnung über updateRow';
  if(!tables.Module || !tables.Unterricht) {
    list.append(node('p','Module oder Unterricht konnten nicht geladen werden.'));
    return;
  }
  const moduleQuery=qualificationText(get('curriculum-module-search').value);
  for(const module of modules.filter(row=>qualificationText(qualificationLabel(row)+' '+(row.BAZ || '')).includes(moduleQuery))) {
    const button=fineButton(qualificationLabel(module),()=>{curriculumModule=module._id;curriculumRender();});
    button.setAttribute('aria-pressed',String(module._id===curriculumModule));
    const count=lessons.filter(lesson=>membership.get(lesson._id).has(module._id)).length;
    const tile=node('article',null,'curriculum-module');
    tile.append(button,node('small',[module.BAZ,count+' Unterricht(e)'].filter(Boolean).join(' · '),'meta'));
    list.append(tile);
  }
  if(!list.children.length) list.append(node('p','Keine passenden Module.'));
  const selected=byRow('Module',curriculumModule);
  get('curriculum-edit-module').disabled=!selected || busy;
  get('curriculum-target').textContent=selected ? qualificationLabel(selected) : 'Modul auswählen';
  const filter=get('curriculum-baz'),previous=filter.value;
  filter.replaceChildren(new Option('Alle Fachbereiche',''),...distinct(lessons.map(lesson=>lesson.BAZ)).sort(qualificationSort).map(value=>new Option(value,value)));
  filter.value=[...filter.options].some(option=>option.value===previous) ? previous : '';
  const query=qualificationText(get('curriculum-lesson-search').value);
  const visible=lessons.filter(lesson=>(!filter.value || lesson.BAZ===filter.value)
    && qualificationText([qualificationLabel(lesson),lesson.Art,lesson['BAZ Modul'],lesson['Modul Grobziel']].join(' ')).includes(query));
  const already=lesson=>!!selected && membership.get(lesson._id).has(selected._id);
  const showAll=get('curriculum-all').checked;
  renderCurriculumLessons(available,visible.filter(lesson=>!already(lesson) && (showAll || !membership.get(lesson._id).size)),membership,selected,false);
  renderCurriculumLessons(assigned,visible.filter(already),membership,selected,true);
  if(!assigned.children.length) assigned.append(node('p',selected?'Keine passenden Unterrichte im Modul.':'Wähle ein Modul aus der Liste.','meta'));
  if(!available.children.length) available.append(node('p','Keine passenden Unterrichte im Vorrat.','meta'));
}
function renderCurriculumLessons(panel,lessons,membership,selected,isAssigned) {
  const groupBy=get('curriculum-group').value;
  const groups=new Map();
  for(const lesson of lessons) {
    const key=groupBy ? lesson[groupBy] || 'Ohne Angabe' : '';
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(lesson);
  }
  for(const [key,entries] of [...groups].sort(([a],[b])=>qualificationSort(a,b))) {
    if(key) panel.append(node('h4',key,'curriculum-group'));
    for(const lesson of entries) {
      const card=node('article',null,'curriculum-lesson');
      card.draggable=Boolean(selected) && !busy;
      card.addEventListener('dragstart',event=>{
        if(!curriculumAccess() || !selected || busy) {event.preventDefault();return;}
        curriculumDrag={id:lesson._id,module:selected._id,assigned:isAssigned};
        get(isAssigned?'curriculum-pool':'curriculum-assigned').classList.add('curriculum-drop-ready');
        event.dataTransfer.setData('text/plain',lesson._id);
        event.dataTransfer.effectAllowed='move';
      });
      card.addEventListener('dragend',clearCurriculumDrag);
      const edit=fineButton(qualificationLabel(lesson),()=>openCurriculumEditor('Unterricht',lesson));
      const action=fineButton(isAssigned?'Entfernen':'Zuordnen',()=>void updateCurriculumLink(selected?._id,lesson._id,!isAssigned));
      action.disabled=!selected || busy;
      const otherModules=[...membership.get(lesson._id)].filter(id=>id!==selected?._id).map(id=>byRow('Module',id)).filter(Boolean).map(qualificationLabel);
      const detail=[fineDuration(lesson.Dauer)?fineDuration(lesson.Dauer)+' Min.':'Dauer offen',lesson.BAZ,otherModules.length?'Auch in '+otherModules.join(', '):''].filter(Boolean).join(' · ');
      const content=node('div');content.append(edit,node('small',detail,'meta'));
      card.append(content,action);panel.append(card);
    }
  }
}
async function runCurriculum(action) {
  if(!curriculumAccess() || busy) return;
  if(!sdk) {curriculumOutput().textContent='Keine Verbindung zu BwTable.';return;}
  busy=true;curriculumOutput().textContent='Wird gespeichert …';curriculumRender();
  try {
    const message=await action();
    curriculumOutput().textContent=message;
  } catch(error) {
    curriculumOutput().textContent=error.message || 'Änderung konnte nicht bestätigt werden.';
    if(get('curriculum-dialog').open) get('curriculum-editor-output').textContent=curriculumOutput().textContent;
  } finally {busy=false;curriculumRender();}
}
async function updateCurriculumLink(moduleId,lessonId,add) {
  if(!moduleId || !lessonId) return;
  await runCurriculum(async()=>{
    const [modules,lessons]=await Promise.all([loadTable('Module'),loadTable('Unterricht')]);
    tables.Module=modules;tables.Unterricht=lessons;
    const module=modules.get(moduleId),lesson=lessons.get(lessonId);
    if(!module || !lesson) throw new Error('Modul oder Unterricht wurde zwischenzeitlich entfernt.');
    const existing=curriculumIdList(module.Unterricht_Link);
    const reverse=curriculumIdList(lesson['BAZ Module']);
    if(!add && !existing.includes(lessonId) && reverse.includes(moduleId)) throw new Error('Die Verknüpfung wird nur auf der Unterrichtsseite geliefert. Bitte in BwTable prüfen.');
    const next=add ? [...new Set([...existing,lessonId])] : existing.filter(id=>id!==lessonId);
    let method='';
    if(next.length!==existing.length){
      if(add && typeof sdk.addLink==='function'){
        method='addLink';
        try {await sdk.addLink({tableName:'Module',rowId:moduleId,linkColumnName:'Unterricht_Link',otherRowId:lessonId});}
        catch(error){
          const status=Number(error?.response?.status ?? error?.status);
          throw new Error('addLink: '+(status>=400&&status<=599?'HTTP '+status:'Aufruf nicht bestätigt')+'. Bitte den Datensatz vor einer Wiederholung prüfen.');
        }
      } else {
        method=add?'updateRow · addLink fehlt im SDK':'updateRow';
        await sdk.updateRow({tableName:'Module',rowId:moduleId,rowData:{Unterricht_Link:next}});
      }
    }
    [tables.Module,tables.Unterricht]=await Promise.all([loadTable('Module'),loadTable('Unterricht')]);
    const saved=curriculumIdList(byRow('Module',moduleId)?.Unterricht_Link);
    const savedReverse=curriculumIdList(byRow('Unterricht',lessonId)?.['BAZ Module']);
    if(saved.length!==next.length || !next.every(id=>saved.includes(id)) || (!add && savedReverse.includes(moduleId))) {
      throw new Error((method?method+' · ':'')+'Die Zuordnung konnte nicht bestätigt werden. Bitte den Datensatz in BwTable prüfen.');
    }
    return (add?'Unterricht zugeordnet.':'Unterricht aus diesem Modul entfernt.')+(method?' · '+method:'');
  });
}
function moduleTypes(){
  const column=trainingColumns.get('Module')?.get('Art');
  const choices=column?.data?.options ?? column?.options;
  return Array.isArray(choices) ? choices.map(o=>o.name).filter(Boolean) : Object.values(schema.Module.Art[1]);
}
function openCurriculumEditor(table,record) {
  if(!curriculumAccess() || busy || !tables[table] || (!record && !trainingPermission(curriculumCreatePermission(table)))) return;
  const dialog=get('curriculum-dialog'),content=get('curriculum-editor');
  const title=table==='Module'?'Modul':'Unterricht';
  get('curriculum-dialog-title').textContent=title+(record?' bearbeiten':' anlegen');
  get('curriculum-editor-output').textContent='';
  content.replaceChildren();
  const form=node('form'),fields=node('div',null,'curriculum-form');
  const inputs=new Map();
  const extra=table==='Unterricht' ? ['Beschreibung','Voraussetzungen'].filter(name=>
    ['text','long-text'].includes(trainingColumns.get('Unterricht')?.get(name)?.type)).map(name=>[name,'long']) : [];
  for(const [field,type,label=field] of [...curriculumFields[table],...extra]) {
    const wrapper=node('label',label,type==='long'?'curriculum-full':'');
    const input=node(type==='long'?'textarea':type==='choice' || type==='people'?'select':'input');
    if(type==='choice') {
      const moduleType=table==='Module' && field==='Art';
      input.required=moduleType;
      if(moduleType)wrapper.textContent='Art *';
      curriculumOption(input,moduleType?'Bitte Art auswählen':'Keine Angabe','');
      const values=moduleType ? [...new Set(moduleTypes())] : distinct([...Object.values(curriculumColumns[table][field][1]),record?.[field]]);
      for(const value of values) curriculumOption(input,value,value);
    } else if(type==='people') {
      input.multiple=true;input.size=5;input.disabled=!tables['2Kp Personal'];
      const people=rows('2Kp Personal').sort((a,b)=>qualificationSort(personName(a),personName(b)));
      for(const person of people) curriculumOption(input,personName(person),person._id);
      for(const option of input.options) option.selected=curriculumIdList(record?.Ausbilder).includes(option.value);
    } else if(type==='long') input.rows=7;
    else {
      input.type=type;input.required=field==='Bezeichnung';
      if(type==='number') {input.step='any';input.min='0';}
    }
    if(type!=='people') input.value=curriculumFieldValue(field,record);
    wrapper.append(input);fields.append(wrapper);inputs.set(field,{input,type});
  }
  const save=node('button','Speichern');save.type='submit';form.append(fields,save);content.append(form);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!curriculumAccess() || busy || save.disabled || (!record && !trainingPermission(curriculumCreatePermission(table)))) return;
    if(!inputs.get('Bezeichnung').input.value.trim()) {get('curriculum-editor-output').textContent='Bitte eine Bezeichnung eingeben.';return;}
    if(table==='Module'&&!inputs.get('Art').input.value.trim()){get('curriculum-editor-output').textContent='Bitte eine Art auswählen.';return;}
    const patch={};
    for(const [field,{input,type}] of inputs) {
      if(input.disabled) continue;
      let value=input.value.trim();
      const prior=curriculumFieldValue(field,record);
      if(type==='people') {
        value=[...input.selectedOptions].map(option=>option.value);
        const old=curriculumIdList(record?.[field]);
        value.push(...old.filter(id=>!byRow('2Kp Personal',id)));
        if(value.length===old.length && value.every(id=>old.includes(id))) continue;
      } else {
        if(value===String(prior)) continue;
        if(type==='number' && value!=='') {
          value=Number(value);
          if(!Number.isFinite(value) || value<0) {get('curriculum-editor-output').textContent='Bitte gültige, positive Zahlen verwenden.';return;}
          if(field==='Dauer') value=Math.round(value*60);
        }
        if(value==='') value=null;
      }
      patch[field]=value;
    }
    if(record && !Object.keys(patch).length) {dialog.close();return;}
    save.disabled=true;
    void runCurriculum(async()=>{
      let id=record?._id;
      if(id) {
        const current=(await loadTable(table)).get(id);
        if(!current || Object.keys(patch).some(field=>field==='Ausbilder'
          ? !sameFineLinks(current[field],record[field])
          : String(curriculumFieldValue(field,current))!==String(curriculumFieldValue(field,record)))) {
          throw new Error('Der Eintrag wurde inzwischen geändert. Bitte erneut öffnen.');
        }
        await sdk.updateRow({tableName:table,rowId:id,rowData:patch});
      } else {
        const {data}=await sdk.addRow({tableName:table,rowData:patch});
        id=data?.row?._id;
      }
      tables[table]=await loadTable(table);
      const saved=byRow(table,id);
      if(!saved || Object.entries(patch).some(([field,value])=>field==='Ausbilder' ? !sameFineLinks(saved[field],value)
        : field==='Dauer' && value!==null ? !(Math.abs(Number(curriculumFieldValue(field,saved))*60-value)<0.01)
        : String(saved[field] ?? '')!==String(value ?? ''))) throw new Error('Speichern konnte nicht bestätigt werden. Bitte die Tabelle vor einem neuen Versuch prüfen.');
      if(table==='Module') curriculumModule=id;
      dialog.close();
      return title+' gespeichert.';
    }).finally(()=>{save.disabled=false;});
  });
  if(!dialog.open) dialog.showModal();
}
function resetCurriculum() {
  curriculumModule='';clearCurriculumDrag();
  if(get('curriculum-dialog').open) get('curriculum-dialog').close();
  for(const id of ['curriculum-modules','curriculum-pool','curriculum-assigned','curriculum-output','curriculum-editor','curriculum-editor-output']) get(id).replaceChildren();
}
get('curriculum-new-module').addEventListener('click',()=>openCurriculumEditor('Module'));
get('curriculum-new-lesson').addEventListener('click',()=>openCurriculumEditor('Unterricht'));
get('curriculum-edit-module').addEventListener('click',()=>openCurriculumEditor('Module',byRow('Module',curriculumModule)));
for(const id of ['curriculum-module-search','curriculum-lesson-search']) get(id).addEventListener('input',curriculumRender);
for(const id of ['curriculum-all','curriculum-group','curriculum-baz']) get(id).addEventListener('change',curriculumRender);
for(const [id,assigned] of [['curriculum-pool',false],['curriculum-assigned',true]]) {
  const panel=get(id);
  panel.addEventListener('dragover',event=>{
    if(curriculumAccess() && !busy && curriculumDrag && curriculumDrag.assigned!==assigned) event.preventDefault();
  });
  panel.addEventListener('drop',event=>{
    const drag=curriculumDrag;clearCurriculumDrag();
    if(!drag || drag.assigned===assigned || drag.module!==curriculumModule) return;
    event.preventDefault();
    void updateCurriculumLink(drag.module,drag.id,assigned);
  });
}
