'use strict';
const $=id=>document.getElementById(id);
const table='Zugriffsmatrix', staff='2Kp Personal', link='Nutzer';
const sdk=new HTMLPageSDK();
const asArray=value=>Array.isArray(value)?value:value?[value]:[];
const ids=value=>asArray(value).map(item=>typeof item==='object'?item.row_id ?? item._id ?? item.id:item).filter(Boolean);
const normal=value=>String(value ?? '').trim().toLocaleLowerCase('de');
const assistantPage='Abfrage-Assistent', legacyAssistantPage='Personal';
function normalizeAssistantPage(value){
  if(['verwaltung','zugriffe','zugriffsverwaltung'].includes(normal(value)))return 'Verwaltung';
  return [normal(assistantPage),normal(legacyAssistantPage)].includes(normal(value)) ? assistantPage : value;
}
function storedPageName(page,column){
  const aliases=page===assistantPage?[assistantPage,legacyAssistantPage]:
    page==='Verwaltung'?['Verwaltung','Zugriffe','Zugriffsverwaltung']:[];
  if(!aliases.length)return page;
  const choices=(column?.options||[]).map(option=>option.name);
  const actual=aliases.map(name=>choices.find(choice=>normal(choice)===normal(name))).find(Boolean);
  if(!actual)throw Error('In der Spalte Seite fehlt die Auswahloption '+page+'.');
  return actual;
}
let people=[],matrix=[],person=null,roles=new Set(),rights=new Set(),busy=false,ready=false,connected=false,optionColumn='';
let savedSignature='',editingId='';
const selectedPagesByPerson=new Map();
let matrixReadIssue='';
let catalog={},staffColumns={},definitions=[],personnelReady=false;
let titleColumnAvailable=false, titleDraft='', originalTitle='';
const state=()=>JSON.stringify([[...roles].sort(),[...rights].sort()]);
const status=message=>{$('status').textContent='V65 · '+message;};
const name=p=>[p.Name,p.Vorname].filter(Boolean).join(', ');
function button(label,action){
  const element=document.createElement('button');
  element.type='button';element.textContent=label;element.onclick=action;return element;
}
function withDeadline(work,label){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(label+' · Zeitüberschreitung')),10000);
    Promise.resolve(work).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });
}
async function read(tableName){
  const rows=[],visibleColumns=new Map();const columns={...schema[tableName]};
  if(tableName==='Rechte_Rollen'){
    columns.Rechte={key:'el1c'};
    columns.Seitentitel={key:''};
  }
  for(let start=0;;){
    const {data}=await withDeadline(sdk.listRows({tableName,start,limit:100}),tableName);
    if(!Array.isArray(data?.results))throw Error('Keine gültige Antwort für '+tableName+'.');
    for(const column of data.metadata || []){
      visibleColumns.set(column.name,column);
      if(!columns[column.name])continue;
      columns[column.name]={...columns[column.name],key:column.key ?? columns[column.name].key,
        options:column.data?.options ?? column.options ?? columns[column.name].options};
    }
    for(const raw of data.results){
      const row={_id:raw._id};
      for(const [field,column] of Object.entries(columns)){
        const value=raw[field] ?? raw[column.key];
        const decode=item=>!column.options?.length ? item : column.options?.find(option=>option.id===String(item?.id ?? item))?.name ?? item?.name ?? item;
        const decoded=Array.isArray(value)?value.map(decode):decode(value);
        row[field]=field==='Seite' ? (Array.isArray(decoded) ?
          [...new Set(decoded.map(normalizeAssistantPage))] : normalizeAssistantPage(decoded)) : decoded;
      }
      rows.push(row);
    }
    if(data.results.length<100){
      if(tableName==='Rechte_Rollen')titleColumnAvailable=visibleColumns.get('Seitentitel')?.type==='long-text';
      return {rows,columns,visibleColumns};
    }
    start+=data.results.length;
  }
}
function options(field){
  if(field==='Seite')return [...new Set((catalog[field]?.options || []).map(option=>normalizeAssistantPage(option.name)))];
  return definitions.filter(row=>row.Art===(field==='Rolle'?'Rolle':'Recht') &&
    asArray(row.Seite).some(name=>pageMatches($('page').value,name))).map(row=>row._id);
}
function rowState(row){
  return JSON.stringify([ids(row?.Rollen).sort(),ids(row?.Rechte).sort()]);
}
let savedRowState='';
function pageMatches(page,name){
  return [page,...(matrixRuntimeRules[page]?.pageAliases || [])].some(candidate=>normal(candidate)===normal(name));
}
function findRows(personId,page,rows=matrix){
  return rows.filter(row=>asArray(row.Seite).some(name=>pageMatches(page,name)) && ids(row[link]).includes(personId));
}
function findPeople(value){
  const query=normal(value);
  return query?people.filter(p=>[p.Name,p.Vorname,name(p),[p.Vorname,p.Name].join(' ')].some(text=>normal(text).includes(query))).slice(0,20):[];
}
function drawSearch(){
  const matches=findPeople($('search').value);
  $('matches').replaceChildren(...matches.map(p=>{
    const item=button([name(p),p.Teileinheit].filter(Boolean).join(' · '),()=>selectPerson(p));
    item.className='chip';return item;
  }));
  return matches;
}
function collaboratorKeys(value){
  return asArray(value).flatMap(item=>typeof item==='object'?[item.user_id,item.username,item.email,item.contact_email,item.id]:[item]).filter(Boolean).map(normal);
}
async function showLeader(value){
  const entries=asArray(value.ZgFhr);
  const known=entries.map(item=>{
    const identifiers=collaboratorKeys(item);
    const match=people.find(p=>collaboratorKeys(p.Benutzername).some(id=>identifiers.includes(id)));
    return {
      label:match ? name(match) : item?.name || item?.display_value || '',
      id:typeof item==='object' ? item.user_id || item.id || item.username : String(item)
    };
  });
  const render=()=>{
    if(person!==value)return;
    const labels=[...new Set(known.map(item=>item.label || item.id).filter(Boolean))];
    $('leader').textContent=labels.join(', ') || 'Nicht eingetragen';
  };
  render();
  const unresolved=known.filter(item=>!item.label && item.id);
  if(!unresolved.length || typeof sdk.resolveUsers!=='function')return;
  try{
    const response=await withDeadline(sdk.resolveUsers({userIds:[...new Set(unresolved.map(item=>item.id))]}),'Zugführer');
    const users=response.data?.users || response.data?.results || response.data || [];
    const byId=new Map(Object.entries(users).flatMap(([key,user])=>
      [...collaboratorKeys(user),normal(key)].map(id=>[id,user?.name || user?.display_name || user?.username])));
    for(const entry of unresolved)entry.label=byId.get(normal(entry.id)) || '';
    render();
  }catch{}
}
function showPerson(){
  if(!person){for(const id of ['leader','unit-readonly','person','current-rank'])$(id).textContent='';return;}
  $('person').textContent=name(person);
  $('unit-readonly').textContent=person.Teileinheit || 'Nicht eingetragen';
  $('current-rank').textContent=person.DG_Grp || 'Nicht eingetragen';
  void showLeader(person);
}
function selectPerson(value){
  if(busy || state()!==savedSignature && !window.confirm('Ungespeicherte Änderungen verwerfen?'))return;
  const previousPerson=person?._id;
  person=value;showPerson();$('search').value='';drawSearch();
  drawPages(previousPerson!==person._id);
}
function preferredPage(previous,remembered,assigned,pages,personChanged){
  if(!personChanged && pages.includes(previous))return previous;
  return [remembered,previous].find(page=>assigned.includes(page)) ?? assigned[0] ??
    [remembered,previous].find(page=>pages.includes(page)) ?? '';
}
function drawPages(personChanged=false){
  const picker=$('page'),previous=picker.value,pages=options('Seite');
  const assigned=person?pages.filter(page=>findRows(person._id,page).length):[];
  picker.replaceChildren(new Option('Seite wählen',''),...pages.map(page=>
    new Option(page+(assigned.includes(page)?' · zugewiesen':''),page)));
  picker.disabled=!person;
  picker.value=person?preferredPage(previous,selectedPagesByPerson.get(person._id),assigned,pages,personChanged):'';
  openEntry();
}
function openEntry(){
  const page=$('page').value;
  const found=person && page?findRows(person._id,page):[];
  const row=found[0], invalid=!!matrixReadIssue || found.length>1 || row && ids(row[link]).length!==1;
  $('editor').hidden=!person || !page || !!invalid;
  $('entry').textContent=person && matrixReadIssue?matrixReadIssue:invalid?'Mehrdeutige Zuordnung. Bitte die Matrixzeilen in BwTable prüfen.':
    person&&page?(row?'Bestehende Zuordnung':'Neue Zuordnung'):'';
  editingId=invalid?'':row?._id ?? '';
  roles=new Set(ids(invalid?null:row?.Rollen));
  rights=new Set(ids(invalid?null:row?.Rechte));savedSignature=state();savedRowState=rowState(row);
  if(person && page)selectedPagesByPerson.set(person._id,page);
  $('page').dataset.active=page;
  drawEditor();
}
function grantDescription(row){
  return String(row?.Beschreibung?.text ?? row?.Beschreibung ?? '').replace(/&#x20;|&nbsp;/g,' ').trim();
}
function grantTitle(row){
  return row?.Bezeichung || row?.Bezeichnung || '';
}
function drawAssignment(field,hostId){
  const host=$(hostId),selected=field==='Rolle'?roles:rights;
  const choices=[...new Set([...options(field),...selected])];
  choices.sort((a,b)=>grantTitle(definitions.find(row=>row._id===a)).localeCompare(
    grantTitle(definitions.find(row=>row._id===b)),'de'));
  host.replaceChildren();
  if(!choices.length){host.textContent='Für diese Seite sind keine '+(field==='Rolle'?'Rollen':'Rechte')+' hinterlegt.';return;}
  for(const id of choices){
    const row=definitions.find(item=>item._id===id);
    const label=document.createElement('label'),input=document.createElement('input');
    const text=document.createElement('span'),title=document.createElement('strong');
    input.type='checkbox';
    input.name=field==='Rolle'?'assigned-role':'assigned-right';
    input.checked=selected.has(id);input.disabled=busy || !ready;
    title.textContent=id?grantTitle(row) || 'Verknüpfter Eintrag · '+id:'Keine Rolle';
    text.append(title);
    if(grantDescription(row)){
      const description=document.createElement('small');description.textContent=grantDescription(row);
      text.append(description);
    }
    input.onchange=()=>{
      if(busy || !ready || $('editor').hidden)return;
      if(input.checked)selected.add(id);
      else selected.delete(id);
      updateAssignmentActions();
    };
    label.append(input,text);host.append(label);
  }
}
function updateAssignmentActions(){
  $('save').disabled=busy || !ready || state()===savedSignature && !!editingId || !editingId && !roles.size && !rights.size;
  $('reset').disabled=busy || state()===savedSignature;
  drawPersonPermissions();
}
function drawEditor(){
  drawAssignment('Rolle','roles');
  drawAssignment('Rechte','rights');
  updateAssignmentActions();
}
function lock(value){
  busy=value;
  $('search').disabled=value || !personnelReady;$('page').disabled=value || !person;
  for(const id of ['refresh','new-role','new-right','option-save','option-close'])$(id).disabled=value || id!=='refresh' && !ready;
  
  drawEditor();
  drawFunctionEditor();
}
function describeReadError(error){
  const code=Number(error?.response?.status);
  return code>=400 && code<=599?'HTTP '+code:error?.message || 'Unbekannter Fehler';
}
function definitionGroups(records){
  const groups=new Map();
  for(const row of records){
    const pages=asArray(row.Seite);
    const kind=row.Art==='Rolle'?'Rollen':row.Art==='Recht'?'Rechte':'Weitere Einträge';
    for(const page of pages.length?pages:['Ohne Seite']){
      const label=page+' · '+kind;
      if(!groups.has(label))groups.set(label,[]);
      groups.get(label).push(row);
    }
  }
  return [...groups].sort(([x],[y])=>{
    const rank=label=>label.replace(/ · Rollen$/,' · 0').replace(/ · Rechte$/,' · 1');
    return rank(x).localeCompare(rank(y),'de');
  });
}
function fillDefinitionSelect(select,previous,placeholder){
  select.replaceChildren(new Option(placeholder,''));
  for(const [label,rows] of definitionGroups(definitions)){
    const group=document.createElement('optgroup');group.label=label;
    for(const row of rows.sort((a,b)=>grantTitle(a).localeCompare(grantTitle(b),'de')))
      group.append(new Option(grantTitle(row) || 'Ohne Bezeichnung',row._id));
    select.append(group);
  }
  select.value=definitions.some(row=>row._id===previous)?previous:'';
}
function drawDefinitions(){
  fillDefinitionSelect($('definition'),$('definition').value,'Rolle oder Recht auswählen');
  $('definition').disabled=!definitions.length;
  $('definition-empty').textContent=definitions.length?'':'Keine Einträge aus Rechte_Rollen geladen. Bitte die Lesefreigabe prüfen.';
  loadDefinition();
  drawAccessReviewChoices();
}
function selectedDefinition(){
  return definitions.find(row=>row._id===$('definition').value);
}
function supportsPageTitle(row){
  return row?.Art==='Rolle' && asArray(row.Seite).includes(assistantPage);
}
function drawTitleEditors(row){
  for(const [prefix,inputId] of [['function','function-page-title'],['catalog','catalog-page-title']]){
    const show=supportsPageTitle(row) &&
      (prefix==='function' || !$('catalog-page').value || $('catalog-page').value===assistantPage);
    $(prefix+'-title-panel').hidden=!show;
    const input=$(inputId);
    input.disabled=busy || !titleColumnAvailable;
    $(prefix==='function' ? 'save-functions' : 'catalog-save').textContent=show && titleColumnAvailable ?
      'Funktionen und Titel speichern' : 'Funktionen speichern';
    if(input.value!==titleDraft)input.value=titleDraft;
    $(prefix+'-title-hint').textContent=titleColumnAvailable ?
      'Leer lassen für den Standardtitel. Bei widersprüchlichen Rollentiteln gilt ebenfalls der Standardtitel.' :
      'In Rechte_Rollen die Spalte „Seitentitel“ als Langtext anlegen und zum Lesen und Bearbeiten freigeben.';
  }
}
for(const id of ['function-page-title','catalog-page-title']){
  $(id).oninput=event=>{
    titleDraft=event.target.value;
    const other=id==='function-page-title' ? 'catalog-page-title' : 'function-page-title';
    $(other).value=titleDraft;
  };
}
function loadDefinition(){
  const row=selectedDefinition(),raw=splitCodes(row?.Funktionen);
  baseline=row ? [...new Set(asArray(row.Seite).flatMap(page=>definitionCodes(row,page)))] : [];
  activeDefinitionId=row?._id ?? '';
  $('functions').value=(raw.length?raw:baseline).join(', ');
  $('functions').dataset.original=$('functions').value;
  titleDraft=originalTitle=supportsPageTitle(row) ? globalThis.bwPageTitle.get(row.Seitentitel,assistantPage) : '';
  $('definition-description').textContent=grantDescription(row);
  drawFunctionEditor();
}
function changeDefinition(value){
  const original=activeDefinitionId;
  if(value!==original && functionDraftChanged() && !window.confirm('Ungespeicherte Änderungen an Funktionen oder Seitentitel verwerfen?')){
    $('definition').value=original;$('catalog-definition').value=original;return;
  }
  $('definition').value=value;loadDefinition();
}
$('definition').onchange=event=>changeDefinition(event.target.value);
function functionSaveStatus(message){
  status(message);$('catalog-status').textContent=message;
}
$('save-functions').onclick=async()=>{
  if(busy)return;
  const row=definitions.find(item=>item._id===$('definition').value);
  if(!row)return;
  const desired=globalThis.bwPageTitle.clean(titleDraft);
  const changeTitle=supportsPageTitle(row) && desired!==originalTitle;
  const writeFunctions=!changeTitle || $('functions').value!==$('functions').dataset.original;
  const codes=[...new Set($('functions').value.split(/[\s,;]+/).filter(Boolean))];
  if(writeFunctions && !validCodes(codes,asArray(row.Seite))){functionSaveStatus('Unbekannte Funktionskennung: '+codes.filter(code=>!validCodes([code],asArray(row.Seite))).join(', ')+'.');return;}
  if(writeFunctions && !codes.length){functionSaveStatus('Zum Abschalten aller Funktionen „keine“ eintragen.');return;}
  const draft=$('functions').value;
  let confirmed=false;
  lock(true);
  try{
    const value=codes.join(', ');
    const rowData=writeFunctions ? {Funktionen:value} : {};
    if(changeTitle){
      const {rows}=await read('Rechte_Rollen');
      const current=rows.find(item=>item._id===row._id);
      if(!titleColumnAvailable)throw Error('Die Langtextspalte „Seitentitel“ ist derzeit nicht lesbar.');
      if(!supportsPageTitle(current) || globalThis.bwPageTitle.get(current.Seitentitel,assistantPage)!==originalTitle)
        throw Error('Der Seitentitel wurde inzwischen geändert. Bitte aktualisieren.');
      rowData.Seitentitel=globalThis.bwPageTitle.set(current.Seitentitel,assistantPage,desired);
    }
    await sdk.updateRow({tableName:'Rechte_Rollen',rowId:row._id,rowData});
    definitions=(await read('Rechte_Rollen')).rows;
    const saved=definitions.find(item=>item._id===row._id);
    if(!saved || writeFunctions && splitCodes(saved.Funktionen).join(', ')!==value ||
      changeTitle && globalThis.bwPageTitle.get(saved.Seitentitel,assistantPage)!==desired)
      throw Error('Die Speicherung konnte nicht bestätigt werden.');
    confirmed=true;drawDefinitions();functionSaveStatus(changeTitle ? 'Seitentitel gespeichert.' : 'Funktionszuordnung gespeichert.');
  }catch(error){functionSaveStatus(error.message+' Bitte die Schreibrechte prüfen.');}
  finally{lock(false);if(!confirmed){$('functions').value=draft;drawFunctionEditor();}}
};
let liveTrainingChoices=new Map();
let trainingChoicesFallback=true;
const artKey=name=>'artsicht-'+Array.from(new TextEncoder().encode(name.trim().toLowerCase()),b=>b.toString(16).padStart(2,'0')).join('');
const hiddenKey=key=>key.replace('artsicht-','artaus-');
const moduleChecked=(codes,key)=>key===artKey('Test')?codes.includes(key):!codes.includes(hiddenKey(key));
const liveModules={};
function installArts(names){
 for(const name of names)if(name?.trim())liveModules[artKey(name)]=name.trim();
}
installArts(Object.values(basisArtOptions).flatMap(Object.values));
async function loadModules(){
 const sets=await Promise.all(Object.entries(basisArtOptions).map(async([tableName,fallback])=>{
  try{
   const {data}=await withDeadline(sdk.listRows({tableName,start:0,limit:1}),tableName);
   const col=data.metadata?.find(c=>c.name==='Art'||c.key==='M3P6');
   const opts=col?.data?.options??col?.options;
   if(opts?.length)return opts.map(o=>o.name);
  }catch{}
  return Object.values(fallback);
 }));
 for(const k of Object.keys(liveModules))delete liveModules[k];
 installArts(sets.flat());
}
async function loadTrainingChoices(){
  const {data}=await withDeadline(sdk.listRows({tableName:'Buchungen',start:0,limit:1}),'Ausbildungsfilter');
  const columns=Array.isArray(data?.metadata)?data.metadata:[];
  trainingChoicesFallback=trainingFilterFields.some(def=>{
    const col=columns.find(c=>trainingFilterNormalize(c.name)===trainingFilterNormalize(def.field));
    return !Array.isArray(col?.data?.options ?? col?.options);
  });
  setTrainingChoices(columns);
}
function setTrainingChoices(columns){
  liveTrainingChoices=new Map(trainingFilterFields.flatMap(def=>{
    const col=columns.find(c=>trainingFilterNormalize(c.name)===trainingFilterNormalize(def.field));
    return trainingFilterOptions(def,col).map(option=>[def.prefix+'id:'+encodeURIComponent(option.id),def.group+': '+option.name]);
  }));
}
setTrainingChoices([]);
async function refresh(){
  lock(true);
  try{
    if(!connected){await withDeadline(sdk.init(),'BwTable-Verbindung');connected=true;}
    ready=false;
    const problems=[];
    const load=async(tableName,apply)=>{
      try{apply(await read(tableName));return true;}
      catch(error){problems.push(tableName+' · '+describeReadError(error));return false;}
    };
    const [staffOK,matrixOK,definitionsOK]=await Promise.all([
      load(staff,result=>{
        staffColumns=result.columns;personnelReady=true;
        const id=person?._id;
        people=result.rows.filter(p=>p._id && (p.Name || p.Vorname)).sort((a,b)=>name(a).localeCompare(name(b),'de'));
        if(id){person=people.find(p=>p._id===id) || null;showPerson();}
        drawSearch();
      }),
      load(table,result=>{
        matrix=result.rows;catalog=result.columns;
        try{
          checkMatrixLinkColumns(result.visibleColumns,['Nutzer','Rollen','Rechte']);
          matrixReadIssue='';
        }catch(error){matrixReadIssue=error.message;}
      }),
      load('Rechte_Rollen',result=>{definitions=result.rows;drawDefinitions();}),
      loadModules().catch(()=>{}),
      loadTrainingChoices().catch(()=>{trainingChoicesFallback=true;setTrainingChoices([]);})
    ]);
    if(!matrixOK)matrixReadIssue='Die Zugriffsmatrix konnte nicht gelesen werden. Bitte aktualisieren.';
    ready=staffOK && matrixOK && definitionsOK && !matrixReadIssue;
    if(!definitionsOK){definitions=[];drawDefinitions();}
    drawPages();
    status('Rechte_Rollen: '+definitions.length+' Einträge'+(problems.length?' · '+problems.join(' · '):' · BwTable verbunden.'));

  }catch(error){status(error.message);}
  finally{lock(false);loadDefinition();drawAccessReview();drawReviewPerson();}
}
function checkMatrixLinkColumns(visibleColumns,fields){
  if(!visibleColumns.size)return;
  for(const field of fields){
    const column=visibleColumns.get(field);
    if(!column)throw Error('Zugriffsmatrix → '+field+' fehlt in den lesbaren Spalten. Bitte in BwTable für diese HTML-Seite zum Anzeigen und Bearbeiten freigeben.');
    if(column.type && column.type!=='link')throw Error('Zugriffsmatrix → '+field+' ist keine Verknüpfungsspalte.');
  }
}
function linkWriteError(error,field){
  const code=Number(error?.response?.status);
  if(![400,403].includes(code))return error;
  const data=error.response?.data;
  const message=typeof data==='string'?data:data?.error_msg ?? data?.message ?? data?.detail;
  const hint=typeof message==='string'?message.trim().slice(0,240):'';
  return Error('HTTP '+code+(hint?' · '+hint:'')+'. In den Tabellenberechtigungen dieser HTML-Seite Zugriffsmatrix → '+field+' für Anzeigen und Bearbeiten prüfen.');
}
async function save(){
  if(!ready || busy || $('editor').hidden || $('save').disabled)return;
  const personId=person._id,page=$('page').value,expected=editingId;
  const desired={Nutzer:[personId],Rollen:[...roles],Rechte:[...rights]};
  let phase='Zuordnung lesen';
  lock(true);
  try{
    const snapshot=await read(table);
    const before=findRows(personId,page,snapshot.rows);
    phase='Verknüpfungsspalten prüfen';
    checkMatrixLinkColumns(snapshot.visibleColumns,Object.keys(desired));
    if(roles.size>1 && snapshot.visibleColumns.get('Rollen')?.data?.is_multiple===false)
      throw Error('Die Verknüpfungsspalte Zugriffsmatrix → Rollen muss mehrere Werte erlauben.');
    phase='Zuordnung prüfen';
    if(before.length>1 || expected!==(before[0]?._id ?? '') ||
      before[0] && (ids(before[0][link]).length!==1 || rowState(before[0])!==savedRowState))
      throw Error('Zuordnung wurde geändert. Bitte aktualisieren.');
    if(typeof sdk.addLink!=='function' || typeof sdk.deleteLink!=='function')throw Error('Das SDK stellt die Verknüpfungsfunktionen nicht bereit.');
    let rowId=expected;
    if(!rowId){
      phase='Matrixzeile anlegen';
      const {data}=await sdk.addRow({tableName:table,rowData:{Name:name(person),Seite:storedPageName(page,snapshot.columns.Seite)}});
      rowId=data?.row?._id;
      if(!rowId)throw Error('Zeile nicht bestätigt. Bitte vor einem neuen Versuch aktualisieren.');
    }
    for(const [field,wanted] of Object.entries(desired)){
      const current=ids(before[0]?.[field]);
      const change=async(method,id)=>{
        phase=field+' · '+(method==='addLink'?'verknüpfen':'lösen');
        try{
          await withDeadline(sdk[method]({tableName:table,rowId,linkColumnName:field,otherRowId:id}),phase);
        }catch(error){
          const fresh=await read(table).catch(()=>null);
          const updated=fresh?.rows.find(row=>row._id===rowId);
          if(updated && ids(updated[field]).includes(id)===(method==='addLink'))return;
          throw linkWriteError(error,field);
        }
      };
      for(const id of current.filter(id=>!wanted.includes(id)))await change('deleteLink',id);
      for(const id of wanted.filter(id=>!current.includes(id)))await change('addLink',id);
    }
    phase='Gespeicherte Links prüfen';
    const result=await read(table);matrix=result.rows;catalog=result.columns;
    const matches=findRows(personId,page),saved=matches[0];
    if(matches.length!==1 || saved._id!==rowId ||
      Object.entries(desired).some(([field,wanted])=>JSON.stringify(ids(saved[field]).sort())!==JSON.stringify([...wanted].sort())))
      throw Error('Verknüpfungen beim Rücklesen nicht bestätigt.');
    drawPages();status('Zuordnung gespeichert.');
  }catch(error){
    status(phase+' · '+describeReadError(error)+'. Vor erneutem Speichern bitte aktualisieren und die Verknüpfungen prüfen.');
    ready=false;
  }
  finally{lock(false);}
}

$('search').oninput=drawSearch;
$('search').onkeydown=event=>{
  if((event.key!=='Tab' && event.key!=='Enter') || event.shiftKey)return;
  const matches=drawSearch(),query=normal($('search').value);
  const exact=matches.filter(p=>normal(p.Name)===query || normal(name(p))===query || normal([p.Vorname,p.Name].join(' '))===query);
  const match=exact.length===1?exact[0]:matches.length===1?matches[0]:null;
  if(match){event.preventDefault();selectPerson(match);$('page').focus();}
};
$('page').onchange=()=>{
  if(state()!==savedSignature && !window.confirm('Ungespeicherte Änderungen verwerfen?')){$('page').value=$('page').dataset.active;return;}
  openEntry();
};
$('save').onclick=save;$('reset').onclick=openEntry;
$('refresh').onclick=()=>{if((state()===savedSignature && !functionDraftChanged()) || !ready || window.confirm('Ungespeicherte Änderungen verwerfen?'))void refresh();};
function openOption(column){
  optionColumn=column;$('option-title').textContent=column==='Rolle'?'Neue Rolle anlegen':'Neues Recht anlegen';
  $('option-name').value='';$('option-status').textContent='';$('option-functions').value='';
  const pages=options('Seite');
  $('option-page').replaceChildren(new Option('Seite wählen',''),...pages.map(page=>new Option(page,page)));
  $('option-page').value=pages.includes($('page').value)?$('page').value:'';
  drawNewFunctions();$('option-dialog').showModal();
}
$('new-role').onclick=()=>openOption('Rolle');$('new-right').onclick=()=>openOption('Rechte');
$('option-close').onclick=()=>$('option-dialog').close();
$('option-form').onsubmit=async event=>{
  event.preventDefault();
  const label=$('option-name').value.trim(),field=optionColumn,output=$('option-status');
  if(busy || !label)return;
  if(options(field).some(value=>normal(value)===normal(label))){output.textContent='Diese Option existiert bereits.';return;}
  const page=$('option-page').value;
  if(!page){output.textContent='Bitte zuerst eine Seite auswählen.';return;}
  const art=field==='Rolle'?'Rolle':'Recht';
  const codes=splitCodes($('option-functions').value);
  if(!validCodes(codes,[page])){output.textContent='Mindestens eine Kennung ist für diese Seite unbekannt.';return;}
  if(definitions.some(row=>normal(row.Bezeichung)===normal(label) && row.Art===art && asArray(row.Seite).includes(page))){
    output.textContent='Dieser Eintrag existiert für die Seite bereits.';return;
  }
  lock(true);
  try{
    const storedPage=[assistantPage,'Verwaltung'].includes(page) ? storedPageName(page,(await read('Rechte_Rollen')).columns.Seite) : page;
    await sdk.addRow({tableName:'Rechte_Rollen',rowData:{Bezeichung:label,Art:art,Seite:[storedPage],...(codes.length?{Funktionen:codes.join(', ')}:{})}});
    definitions=(await read('Rechte_Rollen')).rows;
    const created=definitions.find(row=>normal(row.Bezeichung)===normal(label) && row.Art===art && asArray(row.Seite).includes(page));
    if(!created)throw Error('Neuer Eintrag konnte nicht bestätigt werden.');
    drawDefinitions();$('definition').value=created._id;$('option-dialog').close();status('Eintrag in Rechte_Rollen angelegt.');
  }catch(error){output.textContent=error.message;}
  finally{lock(false);loadDefinition();}
};
const matrixRuntimeRules={
  "Anwesenheitsübersicht":{"defaults": {"nutzer": [], "standard": ["seite", "team", "zeitstrahl", "anwesenheit-buchen", "anwesenheitszahlen", "anwesenheit-gesamt", "abwesenheit-stornieren-eigen"], "te-fhr": ["seite", "gefuehrte-personen", "status", "zeitstrahl", "kapazitaetspruefung", "anwesenheitszahlen", "anwesenheit-gesamt", "abwesenheit-stornieren-eigen", "abwesenheit-stornieren-zug"], "gezi": ["seite", "alle-personen", "kapazitaetsuebersicht", "druck"], "kpfu": ["seite", "team", "gefuehrte-personen", "alle-personen", "status", "zeitstrahl", "kapazitaetsuebersicht", "kapazitaetspruefung", "anwesenheit-buchen", "abwesenheiten-bearbeiten", "druck", "anwesenheitszahlen", "anwesenheit-gesamt"]}, "aliases": {"status": ["tagesstatus", "heute-abwesend"], "anwesenheit-buchen": ["anwesenheit-auswahl-buchen", "selbst-buchen"], "abwesenheiten-bearbeiten": ["abwesenheit-pflegen", "abwesenheit-stornieren", "abwesenheit-korrigieren"]}, "gate": {"selbst-buchen": ["anwesenheit-buchen-eigen", "anwesenheit-buchen-teileinheit", "anwesenheit-buchen-einheit"], "anwesenheit-auswahl-buchen": ["anwesenheit-buchen-teileinheit", "anwesenheit-buchen-einheit"], "anwesenheitszahlen": ["anwesenheitszahlen-teileinheit", "anwesenheitszahlen-einheit"], "anwesenheit-gesamt": ["anwesenheitszahlen-einheit"], "abwesenheit-stornieren": ["abwesenheit-stornieren-eigen", "abwesenheit-stornieren-zug"]}},
  "Ausbildungsübersicht":{"defaults": {"nutzer": [], "standard": ["seite", "kalender", "ausbildungen", "anfragen"], "kpfu": ["seite", "intern", "kalender", "ausbildungen", "personal", "anfragen"]}, "aliases": {"kalender": ["ausbildungskalender", "jahresansicht"], "personal": ["qualifikationen", "teilnehmeruebersicht", "ausbildungskonflikte"], "araa": ["buchungsplanung", "feinplanung", "ausbildungsanfragen-verwalten", "pruefungen", "curriculum", "ausbildungsabschluss"]}, "gate": {"araa": ["buchungsplanung", "feinplanung", "ausbildungsanfragen-verwalten", "pruefungen", "curriculum", "ausbildungsabschluss"]}},
  "Dashboard":{"defaults": {"nutzer": ["seite"], "standard": ["seite"]}},
  "IT - Ausstattung":{"defaults": {"nutzer": []}, "aliases": {"geraete-bearbeiten": ["geraete-anlegen", "geraete-aendern"]}},
  "KTF":{},
  "Kalenderübersicht":{"defaults": {"nutzer": ["seite", "kalender-monatsansicht", "kalender-quellenwahl"]}},
  "Meine Aufgaben":{},
  "Abfrage-Assistent":{"pageAliases":["Personal"]},
  "Raummanagement":{"defaults": {"nutzer": [], "standard": ["seite", "anfragen"]}, "aliases": {"verwaltung": ["raumanfragen-verwalten", "raumpflege", "raum-direkt-buchen"]}},
  "Schwarzes Brett":{"gate": {"korrektur-aenderung": ["beitrag-bearbeiten", "beitrag-loeschen", "meldeliste-loeschen"], "eintragungslisten-ansehen": ["eintragungslisten-selbst", "eintragungslisten-namen", "eintragungslisten-pdf", "eintragungslisten-entfernen"]}},
  "Wachplan":{},
  "Verwaltung":{"gate": {"feedback-eingang": ["feedback-status"], "todo-ansehen": ["todo-anlegen", "todo-status", "todo-bearbeiten", "todo-loeschen"]}, "pageAliases": ["Zugriffe", "Zugriffsverwaltung"]}
};
'use strict';
matrixRuntimeRules.Verwaltung.aliases={'verwaltung-vollzugriff':["seite", "zugriffsmatrix-verwalten", "feedback-eingang", "feedback-status", "feedback-senden", "todo-ansehen", "todo-anlegen", "todo-status", "todo-bearbeiten", "todo-loeschen", "ausbilder-zuordnen", "zugehoerigkeit-zuordnen", "datensaetze-loeschen"]};
const pagesWithUnits=['Anwesenheitsübersicht','Ausbildungsübersicht'];
const scopes=new Set(['nur-ich','team','gefuehrte-personen','alle-personen','bestimmte-teileinheiten']);
const splitCodes=globalThis.bwSplitGrantCodes;
const unitPrefix='teileinheit:';
function unitCode(value){return unitPrefix+encodeURIComponent(String(value).trim());}
function unitName(code){
  if(!code.startsWith(unitPrefix))return '';
  try{return decodeURIComponent(code.slice(unitPrefix.length)).trim();}catch{return '';}
}
function expanded(codes,page){
  const config=matrixRuntimeRules[page] || {};
  return [...globalThis.bwExpandGrantCodes(codes,config)];
}
function definitionCodes(row,page){
  return globalThis.bwGrantCodes(row,matrixRuntimeRules[page] || {},{
    fallback:row?.Art==='Rolle' && normal(grantTitle(row))==='extern'
  });
}
function units(){
  return [...new Set([...(staffColumns.Teileinheit?.options || []).map(option=>option.name),...people.map(p=>p.Teileinheit)]
    .filter(unit=>typeof unit==='string' && unit.trim()))].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}));
}
function validCodes(codes,pages){
  const known=new Set(pages.flatMap(page=>matrixFeatureCodes[normalizeAssistantPage(page)] || []));
  return codes.every(code=>code==='keine' || known.has(code) || (pages.includes('Ausbildungsübersicht') && (/^(?:art|modul)(sicht|aus)-[0-9a-f]+$/.test(code)||isTrainingChoiceCode(code) || !!parseRequestPersonCode(code))) || (pages.some(page=>pagesWithUnits.includes(page)) && !!unitName(code)));
}
function isTrainingChoiceCode(code){
  return trainingFilterFields.some(def=>code.startsWith(def.prefix+'id:') && code.length>(def.prefix+'id:').length);
}
const requestScopeGroups={sehen:'Ausbildungsanfragen · Sichtbarer Personenkreis',buchen:'Ausbildungsanfragen · Buchbarer Personenkreis'};
const requestFieldLabels={einheit:'Einheit',teileinheit:'Teileinheit',zugehoerigkeit:'Zugehörigkeit',fachbereich:'Fachbereich',dienstgradgruppe:'Dienstgradgruppe'};
function requestScopeName(code){
  const scope=parseRequestPersonCode(code);
  if(!scope)return '';
  return requestFieldLabels[scope.field]+' · '+scope.value+' · '+requestPersonActions[scope.action];
}
function functionGroup(code,page){
  if(code.startsWith('statistik-'))return 'Statistiken';
  if(page===assistantPage && (code==='abfragen'||code.startsWith('personal-')&&!code.startsWith('personal-quelle-')&&!code.startsWith('personal-vorlagengruppe-')))return 'Datenabfragen';
if(code.startsWith('artsicht-'))return 'Ausbildungsfilter · Art';
  if((page===assistantPage||page==='Dashboard')&&Object.hasOwn(basisSourceNames,code))return 'Datenquellen';
  if(page==='Dashboard'&&code.startsWith('arbeitsbereich-'))return 'Arbeitsbereich';
  if(page===assistantPage&&code.startsWith('personal-quelle-'))return 'Frühere Datenquellen';
  if(page===assistantPage && code.startsWith('personal-vorlagengruppe-'))return 'Vorlagengruppen';
  const action=/^anfrage-personen-(sehen|buchen)[-:]/.exec(code)?.[1];
  if(page==='Ausbildungsübersicht' && action)return requestScopeGroups[action];
  if(page==='Anwesenheitsübersicht' && /^anwesenheit-buchen-(eigen|teileinheit|einheit)$/.test(code))return 'Anwesenheit buchen · Personenkreis';
  if(page==='Anwesenheitsübersicht' && /^anwesenheitszahlen-(teileinheit|einheit)$/.test(code))return 'Anwesenheitszahlen · Personenkreis';
  if(code.startsWith('it-sicht-'))return 'IT-Geräte · Personenkreis';
  if(page==='Anwesenheitsübersicht' && code.startsWith('personengruppe-'))return 'Personenkreis · Personengruppen';
  if(scopes.has(code))return 'Personenkreis · Grundfreigabe';
  if(unitName(code))return 'Personenkreis · Einzelne Teileinheiten';
  if(code.startsWith('ausbildung-status-'))return 'Ausbildungsfilter · Planungsstatus';
  if(code.startsWith('ausbildung-buchbarkeit-'))return 'Ausbildungsfilter · Buchbarkeit';
  if(code==='ausbildungen-alle-status')return 'Ausbildungsfilter · Alle Werte';
  if(code.startsWith('sammelfreigabe-')||Object.hasOwn(matrixRuntimeRules[page]?.aliases || {},code))return 'Sammelfreigaben';
  const actions=/buchen|anlegen|erstellen|bearbeiten|aendern|loeschen|pflegen|stornieren|korrigieren|vergeben|zuweisen|rueckmelden|druck|pdf|verwaltung|anfragen|abschluss|planung/i;
  return code!=='kapazitaetspruefung' && actions.test(code)?'Aktionen':'Ansichten';
}
const functionGroupOrder=['Ansichten','Aktionen','Datenquellen','Vorlagengruppen','Personenkreis · Grundfreigabe','Personenkreis · Einzelne Teileinheiten','Personenkreis · Personengruppen',
  'Anwesenheit buchen · Personenkreis','Anwesenheitszahlen · Personenkreis','IT-Geräte · Personenkreis',
  'Ausbildungsfilter · Planungsstatus','Ausbildungsfilter · Buchbarkeit','Ausbildungsfilter · Alle Werte',...Object.values(requestScopeGroups),'Sammelfreigaben'];
function functionRows(page,codes){
  const features={...matrixFeatureCatalog[page],...catalogDescriptions[page]};
  if(page==='Ausbildungsübersicht'){
    for(const key of Object.keys(features))if(key.startsWith('modulsicht-'))delete features[key];
    for(const [key,name] of Object.entries(liveModules))features[key]='Zeigt **Module** und **Unterrichte** der Art **'+name+'** sowie zugehörige Buchungen.'+(name==='Test'?' Standardmäßig **ausgeblendet**.':'');
    for(const key of oldTrainingCodes.keys())delete features[key];
    Object.assign(features,Object.fromEntries(liveTrainingChoices));
    for(const key of codes.filter(isTrainingChoiceCode))features[key] ??= 'Gespeicherte Option aus Buchungen';
    for(const key of codes.filter(code=>parseRequestPersonCode(code)))features[key]='Personen aus **'+requestScopeName(key)+'** in **Ausbildungsanfragen** berücksichtigen.';
    for(const [field,column] of Object.entries(requestPersonFields)){
      const values=new Set([...(staffColumns[column]?.options || []).map(option=>option.name),
        ...people.flatMap(person=>asArray(person[column]))].filter(value=>typeof value==='string' && value.trim()));
      for(const value of [...values].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}))) {
        for(const [action,adjective] of Object.entries(requestPersonActions))
          features[requestPersonCode(action,field,value)]='Personen aus **'+requestFieldLabels[field]+' '+value+'** sind '+adjective+' in **Ausbildungsanfragen**.';
      }
    }
  }
  if(pagesWithUnits.includes(page)){
    delete features['bestimmte-teileinheiten'];
    for(const unit of new Set([...units(),...codes.map(unitName).filter(Boolean)])){
      features[unitCode(unit)]='Gibt '+unit+' für die dafür vorgesehenen Personenansichten frei.';
    }
  }
  return Object.entries(features).map(([code,description])=>({code,description,group:functionGroup(code,page)}));
}
function changeFunctionCode(codes,pages,code,checked){
  const next=new Set(codes.filter(code=>code!=='keine'));
  if(code.startsWith('artsicht-')){
   for(const k of codes)if(/^modul(sicht|aus)-/.test(k))next.delete(k);
   next.delete(code);next.delete(hiddenKey(code));
   if(code===artKey('Test')&&checked)next.add(code);
   if(code!==artKey('Test')&&!checked)next.add(hiddenKey(code));
   return next.size?[...next]:['keine']
  }
  const aliases=Object.assign({},...pages.map(page=>matrixRuntimeRules[page]?.aliases || {}));
  if(!checked)for(const [bundle,children] of Object.entries(aliases)){
    if(children.includes(code) && next.delete(bundle))children.forEach(child=>next.add(child));
  }
  if(checked)next.add(code);else next.delete(code);
  if(next.has('nur-ich') && checked){
    if(code==='nur-ich'){for(const key of next)if(key!==code && (scopes.has(key) || (!pages.includes('Anwesenheitsübersicht')&&unitName(key))))next.delete(key);}
    else if(scopes.has(code) || (!pages.includes('Anwesenheitsübersicht')&&unitName(code)))next.delete('nur-ich');
  }
  if(![...next].some(key=>unitName(key)))next.delete('bestimmte-teileinheiten');
  return [...next];
}
function markCatalogTerms(host,text){
  let value=String(text??'');
  if(!/\*\*|„|`/.test(value)){
    let n=0;
    value=value.replace(/(?<![\p{L}\d])(?:nur eigene|eigene Einträge|alle Personen|öffentliche Ansicht|lesend|schreibgeschützt|Handlungsbedarf|Rollenvorschau|Zeitstrahl|Vorhabenkategorien|Vorhaben|Einschiffungslisten|Meldelisten|Systemdiagnose|Statistik|Spalten|Verlinkungen|Dashboard|Abfrage-Assistent|Vorlagen|Ausbildungsanfragen|Buchungen|Ausbildungsübersicht|Planung|Funktionen|Berechtigungen|Erstellen|Bearbeiten|Anlegen|Löschen|Freigeben|Exportieren|Anzeigen|Entfernen|Stornieren|Öffnen|Speichern|Lesen|Ansehen|Pflegen|Drucken|Duplizieren|Buchen|Genehmigen|Ablehnen|Ändern)(?![\p{L}\d])/giu,m=>n++<2?'**'+m+'**':m);
  }
  const parts=value.split(/(\*\*[^*]+\*\*|„[^“]+“|`[^`]+`)/);
  for(const part of parts){
    const marked=part.startsWith('**') && part.endsWith('**');
    const quoted=part.startsWith('„') && part.endsWith('“') || part.startsWith('`') && part.endsWith('`');
    if(marked || quoted){
      const label=document.createElement('strong');
      label.className='catalog-term';
      label.textContent=marked?part.slice(2,-2):part.slice(1,-1);
      host.append(label);
    }else host.append(part);
  }
}
function catalogName(page,code){
  if(page==='Planungsassistent' && code==='planung-ansehen')return 'Planungen ansehen – öffentliche Ansicht';
  if(page==='Planungsassistent' && code==='planung-bearbeiten')return 'Planungen bearbeiten';
  const scope=requestScopeName(code);
  if(scope)return scope;
  const scoped=code.match(/^anfrage-personen-(sehen|buchen)-(alle|eigen|team|gefuehrt)$/);
  if(scoped){
    const scopeNames={alle:'Alle freigegebenen Personen',eigen:'Eigener Datensatz',team:'Eigener Zug',gefuehrt:'Geführte Personen'};
    return scopeNames[scoped[2]]+' · '+requestPersonActions[scoped[1]];
  }
  if(liveModules&&Object.hasOwn(liveModules,code))return liveModules[code];
  if(isTrainingChoiceCode(code))return liveTrainingChoices.get(code)?.split(': ').slice(1).join(': ') || 'Gespeicherter Filterwert';
  if(unitName(code))return unitName(code);
  if(code==='anfragen')return page==='Raummanagement'?'Raumbuchung beantragen':'Ausbildungsanfrage erstellen';
  const fallback=code.replaceAll('ae','ä').replaceAll('oe','ö').replaceAll('ue','ü').replace(/-(pdf|ktf|it)\b/gi,(_,word)=>' '+word.toUpperCase()).replaceAll('-',' ');
  return catalogLabels[code] || fallback.charAt(0).toUpperCase()+fallback.slice(1);
}
function catalogRows(page,codes){
  const groups=guidedSubpages[page] || [];
  const rows=functionRows(page,codes).map(item=>({
    ...item, title:catalogName(page,item.code),
    group:groups.find(([,keys])=>keys.split(' ').includes(item.code))?.[0] || item.group
  }));
  for(const [group,title,description,coveredBy] of catalogExtras[page] || [])
    rows.push({group,title,description,code:'',coveredBy});
  return rows;
}
function paintChoices(host,pages,codes,change,{query='',disabled=false,showPage=false,include,showTrainingNote=true,catalogView=false,assignmentPages=pages}={}){
  const focused=host.contains(document.activeElement)?document.activeElement?.dataset?.functionKey:'';
  const top=host.scrollTop;
  const doc=document,fragment=doc.createDocumentFragment(),groups=new Map();
  if(pages.includes('Ausbildungsübersicht')){
    codes=[...new Set(codes.map(canonicalTrainingCode))];
    if(change && showTrainingNote){
      const note=doc.createElement('p');
      note.className='function-note';
      markCatalogTerms(note,'**Art** gilt gemeinsam für Module und Unterrichte. Alle Arten außer **Test** sind zunächst sichtbar. Eine weitere Rolle kann eine abgewählte Art freigeben. **Planungsstatus** und **Buchbarkeit** müssen gemeinsam zutreffen.');
      if(trainingChoicesFallback)note.append(' Für fehlende Spalten aus Buchungen wird die mitgelieferte Auswahl angezeigt.');
      fragment.append(note);
    }
  }
  const filters=normal(query).split(/\s+/).filter(Boolean);
  for(const page of pages){
    for(const item of catalogView?catalogRows(page,codes):functionRows(page,codes)){
      if(include && !include.has(item.code))continue;
      if(!filters.every(filter=>normal([page,catalogPageLabels[page],item.title,item.code,item.description,item.group,item.coveredBy].join(' ')).includes(filter)))continue;
      const key=(showPage || pages.length>1?page+' · ':'')+item.group;
      if(!groups.has(key))groups.set(key,{page,group:item.group,rows:[]});
      groups.get(key).rows.push(item);
    }
  }
  if(!groups.size){
    const note=doc.createElement('p');
    note.textContent=pages.length?'Keine Funktionen gefunden.':'Wähle eine Rolle oder ein Recht aus.';
    fragment.append(note);
  }
  const groupPosition=(page,group)=>{
    const groups=catalogView?[...(guidedSubpages[page] || []).map(([name])=>name),...functionGroupOrder]:functionGroupOrder;
    const index=groups.indexOf(group);
    return index<0?groups.length:index;
  };
  const sections=[...groups].sort(([,x],[,y])=>x.page.localeCompare(y.page,'de') ||
    groupPosition(x.page,x.group)-groupPosition(y.page,y.group));
  const table=doc.createElement('table');
  table.className='function-table';
  const head=table.createTHead().insertRow();
  for(const text of [...(change?['Aktiv']:[]),catalogView?'Funktion oder Ansicht':'Kennung','Wirkung']){
    const th=doc.createElement('th');th.scope='col';th.textContent=text;head.append(th);
  }
  let restore;
  for(const [heading,section] of sections){
    const body=table.createTBody(),caption=doc.createElement('th');
    caption.scope='rowgroup';caption.colSpan=change?3:2;caption.textContent=heading;caption.className='function-group';
    body.insertRow().append(caption);
    const effective=new Set(expanded(codes,section.page));
    const gate=matrixRuntimeRules[section.page]?.gate || {};
    for(const {code,description,title,coveredBy} of section.rows){
      const row=body.insertRow(),key=doc.createElement('code');
      key.textContent=code;
      let implied=false;
      if(change && !code)row.insertCell().textContent='—';
      if(change && code){
        const cell=row.insertCell(),input=doc.createElement('input');
        input.type='checkbox';input.checked=code.startsWith('artsicht-')?moduleChecked(codes,code):effective.has(code);
        implied=!codes.includes(code) && (gate[code] || []).some(child=>effective.has(child));
        input.disabled=disabled || implied;
        input.setAttribute('aria-label',[title,code,description.replaceAll('**','')].filter(Boolean).join(' · '));
        input.dataset.functionKey=section.page+'/'+code;
        input.onchange=()=>change(changeFunctionCode(codes,assignmentPages,code,input.checked));
        cell.append(input);
        if(input.dataset.functionKey===focused)restore=input;
      }
      const nameCell=row.insertCell();
      if(title){
        const name=doc.createElement('strong');name.className='catalog-name';name.textContent=title;nameCell.append(name);
        key.className='catalog-key';
      }
      if(code&&liveModules[code]){if(!title)nameCell.append(liveModules[code]);}else if(code)nameCell.append(key);
      const what=row.insertCell();
      markCatalogTerms(what,description);
      if(!code){
        const included=doc.createElement('small');included.className='catalog-included';
        if(coveredBy)markCatalogTerms(included,'Enthalten in **'+catalogName(section.page,coveredBy)+'**');
        else included.textContent='Bestandteil der Ansicht';
        what.append(included);
      }
      if(implied){
        const hint=doc.createElement('small');hint.textContent='Durch eine andere Auswahl aktiv';what.append(hint);
      }
    }
  }
  if(groups.size)fragment.append(table);
  host.replaceChildren(fragment);
  host.scrollTop=top;
  restore?.focus({preventScroll:true});
}
const guidedSubpages={
  Planungsassistent:[
    ['Seitenzugang','seite'],
    ['Planungen ansehen – öffentliche Ansicht','planung-ansehen'],
    ['Planungen bearbeiten','planung-bearbeiten'],
    ['Vorlagen erstellen und bearbeiten','vorlagen-bearbeiten'],
    ['Teilnehmerliste exportieren','planung-exportieren'],
    ['Feedback','feedback-senden']
  ],
  Jahresvorhaben:[
    ['Ausbildungen im Zeitstrahl','jv-ausbildungsbalken'],
    ['Offene Plätze','jv-start'],
    ['Vorhabenkarten','jv-vorhaben'],
    ['Einschiffungslisten','jv-listen'],
    ['Zeitstrahl über den Vorhabenkarten','jv-zeitstrahl'],
    ['Filter Handlungsbedarf','jv-handlungsbedarf'],
    ['Nur eigene Verpflegung, Anreise und Kommentar bearbeiten','jv-eigene-angaben'],
    ['Öffentliche Planungsansicht','planung-ansehen'],
    ['Planung öffnen und bearbeiten','planung-bearbeiten'],
    ['Vorlagen erstellen','vorlagen-bearbeiten'],
    ['Planung exportieren','planung-exportieren'],

    ['Seitenzugang','seite'],
    ['Mitarbeiteransicht und Export','jahresvorhaben-oeffentlich'],
    ['Interne Ansicht und Export','jahresvorhaben-intern'],
    ['Vorhaben und Sollbesetzung','jahresvorhaben-vorhaben-bearbeiten jahresvorhaben-vorhaben-loeschen'],
    ['Hafenplanung','jahresvorhaben-haefen-pflegen'],
    ['Personendetails pflegen','jahresvorhaben-personendetails-pflegen'],
    ['Einschiffungsliste und Reachback bearbeiten','jahresvorhaben-listen-bearbeiten'],
    ['Feedback','feedback-senden']
  ],
  Zugang:[['Person anlegen','seite zugang-anlegen feedback-senden']],
  Formularverwaltung:[['Vorlagen','seite vorlagen-pflegen vorlagen-loeschen'],['Seriendruck','seriendruck']],
  'Anwesenheitsübersicht':[
    ['Seitenweite Einstellungen','seite ansicht-button'],
    ['Wachbuch','sammelfreigabe-wachbuch'],
    ['Reachback und Training','sammelfreigabe-reachback sammelfreigabe-training'],
    ['Anwesenheitsübersicht','anwesenheitszahlen anwesenheit-gesamt tagesstatus heute-abwesend anwesenheit-auswahl-buchen selbst-buchen abwesenheit-pflegen abwesenheit-stornieren abwesenheit-stornieren-eigen abwesenheit-stornieren-zug'],
    ['Zeitstrahl','zeitstrahl abwesenheit-korrigieren'],
    ['Kapazitätsübersicht','kapazitaetsuebersicht druck'],
    ['Kapazitätsprüfung','kapazitaetspruefung'],
    ['Anwesenheit heute','anwesenheit-heute anwesenheit-heute-druck']
  ],
  'Ausbildungsübersicht':[
    ['Seitenweite Einstellungen','seite intern'],
    ['Kalender','ausbildungskalender'],['Jahresübersicht','jahresansicht'],
    ['Kommende Ausbildungen','ausbildungen anfragen anfrage-konflikte-anzeigen kommende-planung-anzeigen buchung-teilnehmer-extern'],['Teilnehmer-Zeitstrahl','teilnehmeruebersicht'],
    ['Buchung bearbeiten','buchung-bearbeiten'],['Planung erstellen','buchungsplanung planung-einfach stornierte-planung-loeschen'],
    ['Extern – Planung erstellen','planung-extern externe-planung-sehen'],
    ['Feinplanung Ausbildung','feinplanung feinplanung-teilnehmer wochenplan-pdf dateien-hochladen'],
    ['Ausbildungsstand','qualifikationen'],['Anfragenübersicht','ausbildungsanfragen-verwalten externe-planung-genehmigen teilnehmerliste-pdf'],
    ['Meine Unterrichte','meine-unterrichte'],['Prüfungsergebnisse','pruefungen pruefung-pdf'],['Module und Unterrichte','curriculum curriculum-modul-anlegen curriculum-unterricht-anlegen'],
    ['Ausbildungsabschluss','ausbildungsabschluss durchfuehrung-bestaetigen'],['Offene Punkte','ausbildungskonflikte']
  ],
  Raummanagement:[
    ['Seitenweite Einstellungen','seite intern'],['Zeitstrahl und Monatsplan','seite'],['Raum buchen','anfragen'],['Raumanfragen','raumanfragen-verwalten'],
    ['Direkt buchen','raum-direkt-buchen'],['Kapazitätsprüfung','kapazitaet raumliste-druck'],['Raumpflege','raumpflege']
  ],
  'IT - Ausstattung':[
    ['Seitenweite Einstellungen','seite'],['Startseite · Grundriss','grundriss'],['Suche','suche geraete-anlegen geraete-aendern'],
    ['Mein Bereich','meine-it']
  ],
  KTF:[['Zugang und Personenkreis','seite ktf-einsehen ktf-alle-personen'],['Pflege','ktf-bearbeiten'],['Persönliche Ansicht','ktf-persoenlich-erweitert'],['Feedback','feedback-senden']],
  Kalenderübersicht:[['Kalenderübersicht','seite kalender-monatsansicht kalender-quellenwahl']],
  Dashboard:[['Persönliches Dashboard','seite'],['Arbeitsbereich','arbeitsbereich-ansehen arbeitsbereich-bearbeiten'],['Datenquellen',basisSourceKeys],['Dienste','offene-wachdienste wachantrag-stellen']],
  Wachplan:[
    ['Seitenweite Einstellungen','seite'],['Startseite','wachplan-ansehen wachdienst-zuweisen wachdienst-aendern'],
    ['Bedarf planen','wachbedarf-ansehen wachbedarf-anlegen wachbedarf-entfernen'],
    ['Anträge','wachantraege-ansehen wachantraege-entscheiden']
  ],
  'Schwarzes Brett':[
    ['Seitenweite Einstellungen','seite'],['Schwarzes Brett','schwarzes-brett'],
    ['Für mich relevant','fuer-mich'],['Melden bei','melden-bei meldeliste-selbst-austragen'],
    ['Eintragung','eintragung brett-erstellen meldeliste-erstellen personen-zuweisen eintragungslisten-erstellen eintragungslisten-hinzufuegen'],
    ['Listen','eintragungslisten-ansehen eintragungslisten-selbst eintragungslisten-namen eintragungslisten-pdf'],
    ['Korrektur und Änderung','korrektur-aenderung beitrag-bearbeiten beitrag-loeschen meldeliste-loeschen eintragungslisten-entfernen eintragungslisten-loeschen'],
    ['Termine und Vorhaben','termine vorhaben befehle']
  ],
  Verwaltung:[['Seitenzugang','seite verwaltung-vollzugriff'],['Datensätze löschen','datensaetze-loeschen'],['Ausbilder zuordnen','ausbilder-zuordnen'],['Zugehörigkeit zuordnen','zugehoerigkeit-zuordnen'],['To-do','todo-ansehen todo-anlegen todo-status todo-bearbeiten todo-loeschen'],['Feedback-Eingang','feedback-eingang feedback-status'],['Zugriffsmatrix','seite zugriffsmatrix-verwalten feedback-senden']],
  'Abfrage-Assistent':[
    ['Abfragen','seite abfragen personal-export personal-bearbeiten personal-vorlagen-laden personal-vorlagen-speichern personal-vorlagen-aktualisieren'],
    ['Datenquellen',basisSourceKeys],
    ['Vorlagengruppen','personal-vorlagengruppe-allgemein personal-vorlagengruppe-personal personal-vorlagengruppe-ausbildung personal-vorlagengruppe-ktf personal-vorlagengruppe-material'],
    ['Feedback','feedback-senden']
  ],
  'Meine Aufgaben':[
    ['Meine Aufgaben','seite eigene-aufgaben'],['Aufgaben anlegen','aufgaben-anlegen'],['Rückmeldung','ruecklaeufer rueckmelden']
  ]
};
function guidedContext(page,code,item){
  if(page==='Anwesenheitsübersicht'){
    if(['anwesenheitszahlen','anwesenheit-gesamt','kapazitaetsuebersicht','druck'].includes(code))
      return item.group==='Anwesenheitszahlen · Personenkreis' || (code==='druck' && item.code==='kapazitaetsuebersicht');
    if(['anwesenheit-auswahl-buchen','selbst-buchen','anwesenheit-buchen-eigen','anwesenheit-buchen'].includes(code))
      return item.group==='Anwesenheit buchen · Personenkreis';
    if(code==='anwesenheit-heute-druck' && item.code==='anwesenheit-heute')return true;
    if(!['seite','ansicht-button'].includes(code))return item.group.startsWith('Personenkreis ·');
  }
  if(page==='Ausbildungsübersicht'){
    if(['anfragen','buchungsplanung','anfrage-konflikte-anzeigen'].includes(code)
      && Object.values(requestScopeGroups).includes(item.group))return true;
    if(['qualifikationen','teilnehmeruebersicht','anfragen','ausbildungsanfragen-verwalten','teilnehmerliste-pdf','buchungsplanung','feinplanung'].includes(code)
      && item.group.startsWith('Personenkreis ·'))return true;
    if(['ausbildungskalender','jahresansicht','ausbildungen','anfragen'].includes(code))
      return item.group.startsWith('Ausbildungsfilter ·');
  }
  return page==='IT - Ausstattung' && code!=='seite' && item.group==='IT-Geräte · Personenkreis';
}
function guidedOptions(pages,codes){
  return pages.flatMap(page=>{
    const rows=functionRows(page,codes);
    const available=new Map(rows.map(item=>[item.code,item]));
    const mapped=guidedSubpages[page] || [];
    const used=new Set(mapped.flatMap(([,keys])=>keys.split(' ')));
    const extras=rows.filter(item=>!used.has(item.code));
    const groups=mapped.map(([label,keys])=>({
      label,page,rows:keys.split(' ').map(key=>available.get(key)).filter(Boolean)
    }));
    const remaining=[
      ['Weitere Funktionen',extras.filter(item=>!item.group.includes('Personenkreis') && !item.group.startsWith('Ausbildungsfilter ·') && item.group!=='Sammelfreigaben')],
      ['Geltungsbereiche und Sichtfilter',extras.filter(item=>item.group.includes('Personenkreis') || item.group.startsWith('Ausbildungsfilter ·'))],
      ['Sammelfreigaben',extras.filter(item=>item.group==='Sammelfreigaben')]
    ];
    for(const [label,rows] of remaining)groups.push({label,page,rows});
    return groups.filter(group=>group.rows.length);
  });
}
function fillGuidedSelect(select,choices,label){
  const before=select.value;
  select.replaceChildren(new Option(label,''),...choices.map(([value,text])=>new Option(text,value)));
  select.value=choices.some(([value])=>value===before)?before:'';
  select.disabled=!choices.length || busy;
}
function renderGuided(prefix,pages,codes,change){
  const selectArea=$(prefix+'-guided-area'),selectFunction=$(prefix+'-guided-function');
  const note=$(prefix+'-guided-note'),choice=$(prefix+'-guided-choice'),context=$(prefix+'-guided-context');
  const contextPanel=$(prefix+'-guided-context-panel'),groups=guidedOptions(pages,codes);
  const areaKey=group=>JSON.stringify([group.page,group.label]);
  fillGuidedSelect(selectArea,groups.map(group=>[areaKey(group),(pages.length>1?group.page+' · ':'')+group.label]),'Unterseite auswählen');
  const group=groups.find(item=>areaKey(item)===selectArea.value);
  fillGuidedSelect(selectFunction,(group?.rows || []).map(item=>[item.code,item.code+' · '+item.description]),'Funktion auswählen');
  const code=selectFunction.value;
  note.textContent=pages.length>1?'Die Auswahl wird für alle im Eintrag hinterlegten Seiten gemeinsam gespeichert. ':'';
  if(!code)note.textContent+=pages.length?'Wähle eine Unterseite und eine Funktion.':'Wähle zuerst eine Rolle oder ein Recht mit zugehöriger Seite.';
  contextPanel.hidden=true;
  if(!group || !code){choice.replaceChildren();context.replaceChildren();return;}
  if(code==='seite')note.textContent+='Seitenzugriff gilt für die gesamte HTML-Seite.';
  paintChoices(choice,[group.page],codes,change,{include:new Set([code]),disabled:busy,showTrainingNote:false});
  const relevant=functionRows(group.page,codes).filter(item=>item.code!==code && guidedContext(group.page,code,item));
  if(!relevant.length){context.replaceChildren();return;}
  contextPanel.hidden=false;
  note.textContent+='Personenkreise und Sichtfilter gelten gemäß ihrer Kennung auch für weitere passende Funktionen derselben Seite.';
  paintChoices(context,[group.page],codes,change,{include:new Set(relevant.map(item=>item.code)),disabled:busy});
}
for(const [prefix,redraw] of [['function',drawFunctionEditor],['option',drawNewFunctions]]){
  $(prefix+'-guided-area').onchange=()=>{
    $(prefix+'-guided-function').value='';redraw();
  };
  $(prefix+'-guided-function').onchange=redraw;
}
let editorMode='neu';
try{const mode=localStorage.getItem('bw-matrix-editor');if(['alt','gefuehrt'].includes(mode))editorMode=mode;}catch{}
let baseline=[],activeDefinitionId='';
function functionDraftChanged(){
  return !!activeDefinitionId && ($('functions').value!==$('functions').dataset.original ||
    globalThis.bwPageTitle.clean(titleDraft)!==originalTitle);
}
function setEditorMode(){
  $('functions-mode').value=editorMode;
  $('functions-text').hidden=editorMode!=='alt';
  $('function-checkboxes').hidden=editorMode!=='neu';
  $('function-search-label').hidden=editorMode!=='neu';
  $('option-functions').hidden=editorMode!=='alt';
  $('option-checkboxes').hidden=editorMode!=='neu';
  for(const prefix of ['function','option'])$(prefix+'-guided').hidden=editorMode!=='gefuehrt';
}
$('functions-mode').onchange=()=>{
  editorMode=$('functions-mode').value;
  try{localStorage.setItem('bw-matrix-editor',editorMode);}catch{}
  setEditorMode();drawFunctionEditor();drawNewFunctions();
};
function consumeCodeInput(input,next){input.value=(next.length?next:['keine']).join(', ');}
function updateFunctionDraft(next){
  consumeCodeInput($('functions'),next);
  drawFunctionEditor();
}
function drawFunctionEditor(){
  const row=selectedDefinition(),pages=asArray(row?.Seite),codes=splitCodes($('functions').value);
  if(editorMode==='neu')paintChoices($('function-checkboxes'),pages,codes,updateFunctionDraft,
    {query:$('function-search').value,disabled:busy});
  if(editorMode==='gefuehrt')renderGuided('function',pages,codes,updateFunctionDraft);
  const plus=codes.filter(code=>code!=='keine' && !baseline.includes(code)),minus=baseline.filter(code=>code!=='keine' && !codes.includes(code));
  $('function-diff').textContent=[plus.length?'Dazu: '+plus.join(', '):'',minus.length?'Entfällt: '+minus.join(', '):''].filter(Boolean).join(' · ');
  $('functions').disabled=$('save-functions').disabled=!row || busy;
  drawTitleEditors(row);
  if($('catalog-dialog').open)drawFunctionCatalog();
}
function drawNewFunctions(){
  const pages=[$('option-page').value].filter(Boolean);
  const codes=splitCodes($('option-functions').value);
  const change=next=>{consumeCodeInput($('option-functions'),next);drawNewFunctions();};
  if(editorMode==='neu')paintChoices($('option-checkboxes'),pages,codes,change,{disabled:busy});
  if(editorMode==='gefuehrt')renderGuided('option',pages,codes,change);
}
function drawFunctionCatalog(){
  const row=selectedDefinition(),select=$('catalog-definition'),pageFilter=$('catalog-page'),search=$('catalog-search');
  fillDefinitionSelect(select,row?._id ?? '','Nur nachschlagen – alle Seiten');
  select.disabled=busy;
  $('catalog-save').disabled=busy || !row;
  const pages=row?asArray(row.Seite):[...new Set([...Object.keys(matrixFeatureCatalog),...Object.keys(catalogExtras)])];
  const pageName=page=>catalogPageLabels[page] || page;
  pages.sort((a,b)=>pageName(a).localeCompare(pageName(b),'de'));
  const previous=pageFilter.value;
  pageFilter.replaceChildren(new Option('Alle Seiten',''),...pages.map(page=>new Option(pageName(page),page)));
  pageFilter.value=pages.includes(previous)?previous:'';
  drawTitleEditors(row);
  const host=$('catalog-contents');
  const openPages=new Set([...host.querySelectorAll('details[open]')].map(section=>section.dataset.page));
  const top=host.scrollTop;
  const focused=host.contains(document.activeElement)?document.activeElement?.dataset?.functionKey:'';
  const codes=row?splitCodes($('functions').value):[];
  const query=search.value.trim();
  const shown=pageFilter.value?pages.filter(page=>page===pageFilter.value):pages;
  const blocks=[];
  for(const page of shown){
    const body=document.createElement('div');
    paintChoices(body,[page],codes,row?updateFunctionDraft:null,{assignmentPages:pages,
      query,disabled:busy,catalogView:true,showTrainingNote:false
    });
    if(!body.querySelector('table'))continue;
    const details=document.createElement('details'),label=document.createElement('summary');
    details.className='catalog-page-group';details.dataset.page=page;
    details.open=shown.length===1 || !!query || openPages.has(page);
    label.textContent=pageName(page);
    details.append(label,body);blocks.push(details);
  }
  if(!blocks.length){
    const empty=document.createElement('p');empty.textContent='Keine passenden Funktionen gefunden.';blocks.push(empty);
  }
  host.replaceChildren(...blocks);host.scrollTop=top;
  if(focused)[...host.querySelectorAll('input[data-function-key]')]
    .find(input=>input.dataset.functionKey===focused)?.focus({preventScroll:true});
}
$('catalog').onclick=()=>{
  $('catalog-status').textContent='';
  $('catalog-dialog').showModal();drawFunctionCatalog();
};
$('catalog-definition').onchange=event=>changeDefinition(event.target.value);
$('catalog-search').oninput=drawFunctionCatalog;
$('catalog-page').onchange=drawFunctionCatalog;
$('catalog-save').onclick=()=>$('save-functions').click();
$('function-search').oninput=drawFunctionEditor;
let reviewPersonId='', reviewMatchIndex=0, reviewMatches=[];
const reviewSearch=$('review-person-search'), reviewMatchesHost=$('review-person-matches');
function drawReviewPersonMatches(){
  reviewMatches=findPeople(reviewSearch.value);
  reviewMatchIndex=Math.max(0,Math.min(reviewMatchIndex,reviewMatches.length-1));
  reviewMatchesHost.replaceChildren(...reviewMatches.map((person,index)=>{
    const choice=button([name(person),person.Teileinheit].filter(Boolean).join(' · '),()=>selectReviewPerson(person));
    choice.className='chip';
    choice.dataset.active=String(index===reviewMatchIndex);
    choice.addEventListener('mousedown',event=>event.preventDefault());
    return choice;
  }));
  reviewMatchesHost.hidden=!reviewMatches.length;
}
function selectReviewPerson(person){
  reviewPersonId=person._id;
  reviewSearch.value='';
  drawReviewPersonMatches();
  drawReviewPerson();
  reviewSearch.focus();
}
reviewSearch.addEventListener('input',()=>{reviewMatchIndex=0;drawReviewPersonMatches();});
reviewSearch.addEventListener('focus',drawReviewPersonMatches);
reviewSearch.addEventListener('blur',event=>{
  if(!reviewMatchesHost.contains(event.relatedTarget))reviewMatchesHost.hidden=true;
});
reviewSearch.addEventListener('keydown',event=>{
  if(event.key==='Escape'){reviewMatchesHost.hidden=true;return;}
  if(reviewMatchesHost.hidden)return;
  if(event.key==='ArrowDown' || event.key==='ArrowUp'){
    event.preventDefault();
    reviewMatchIndex+=event.key==='ArrowDown'?1:-1;
    drawReviewPersonMatches();
  }
  if((event.key==='Tab' && !event.shiftKey || event.key==='Enter') && reviewMatches[reviewMatchIndex]){
    event.preventDefault();
    selectReviewPerson(reviewMatches[reviewMatchIndex]);
  }
});
function drawReviewPerson(){
  const person=people.find(entry=>entry._id===reviewPersonId);
  const summary=$('review-person-summary'), results=$('review-person-results');
  results.replaceChildren();
  summary.textContent=person?name(person):'';
  if(!person)return;
  const personRows=matrix.filter(row=>ids(row[link]).includes(person._id));
  const canonical=name=>Object.keys(matrixRuntimeRules).find(page=>pageMatches(page,name)) ?? name;
  const pages=[...new Set([...Object.keys(matrixFeatureCodes),...personRows.flatMap(row=>asArray(row.Seite).map(canonical))])]
    .filter(Boolean).sort((a,b)=>(catalogPageLabels[a]||a).localeCompare(catalogPageLabels[b]||b,'de'));
  function sectionText(tag,text){
    const elem=document.createElement(tag);elem.textContent=text;return elem;
  }
  for(const page of pages){
    const config={page,link,...matrixRuntimeRules[page]};
    const stored=personRows.filter(row=>asArray(row.Seite).some(value=>pageMatches(page,value)));
    const block=document.createElement('article');
    block.append(sectionText('h4',catalogPageLabels[page]||page));
    try{
      const resolved=globalThis.bwResolvePageRoles({config,matrixRows:matrix,definitions,person});
      const allCodes=resolved.assigned.flatMap(grant=>globalThis.bwGrantCodes(grant,config));
      if(!stored.length && !resolved.admin && !allCodes.includes('seite'))continue;
      const activeRoles=resolved.assigned.filter(grant=>grant.Art==='Rolle');
      const additionalRights=resolved.assigned.filter(grant=>grant.Art==='Recht');
      const explicitRoles=new Set(stored.flatMap(row=>ids(row.Rollen)));
      const explicitRights=new Set(stored.flatMap(row=>ids(row.Rechte)));
      const roleNames=activeRoles.map(grant=>grantTitle(grant)+(explicitRoles.has(grant._id)?'':' (automatisch)'));
      if(resolved.admin && !activeRoles.some(grant=>normal(grantTitle(grant))==='administrator'))roleNames.push('Administrator (seitenübergreifend)');
      const rightNames=additionalRights.map(grant=>{
        const origins=activeRoles.filter(role=>ids(role.Rechte).includes(grant._id)).map(grantTitle);
        if(explicitRights.has(grant._id))origins.unshift('direkt');
        return grantTitle(grant)+(origins.length?' ('+origins.join(', ')+')':'');
      });
      for(const [heading,labels] of [['Rollen',roleNames],['Zusatzrechte',rightNames]]){
        block.append(sectionText('h5',heading));
        const list=document.createElement('ul');
        if(labels.length){list.append(...labels.map(label=>sectionText('li',label)));block.append(list);}
        else block.append(sectionText('p','Keine'));
      }
      const usedRights=new Set(additionalRights.map(grant=>grant._id));
      if([...explicitRights].some(id=>!usedRights.has(id)))
        block.append(sectionText('p','Mindestens ein zugewiesenes Zusatzrecht ist auf dieser Seite nicht wirksam.'));
      if(!resolved.admin && !allCodes.includes('seite'))
        block.append(sectionText('p','Öffnen der Seite ist nicht freigegeben.'));
    }catch(error){
      if(!stored.length)continue;
      block.append(sectionText('p',error.message));
    }
    results.append(block);
  }
  if(!results.childElementCount)results.append(sectionText('p','Keine wirksamen oder gespeicherten Zuordnungen gefunden.'));
}
function drawAccessReviewChoices(){
  drawReviewPerson();
  const select=$('review-definition');
  const previous=select.value;
  select.replaceChildren(new Option('Rolle oder Recht auswählen',''));
  for(const [kind,label] of [['Rolle','Rollen'],['Recht','Rechte']]){
    const entries=definitions.filter(row=>row.Art===kind)
      .sort((a,b)=>grantTitle(a).localeCompare(grantTitle(b),'de'));
    if(!entries.length)continue;
    const group=document.createElement('optgroup');group.label=label;
    for(const entry of entries){
      const name=grantTitle(entry) || 'Ohne Bezeichnung';
      const pages=asArray(entry.Seite).filter(Boolean).join(', ');
      group.append(new Option([name,pages].filter(Boolean).join(' · '),entry._id));
    }
    select.append(group);
  }
  select.value=definitions.some(row=>row._id===previous)?previous:'';
  select.disabled=select.options.length===1;
  drawAccessReview();
}
function reviewCodes(row,page){
  const isAdministrator=row.Art==='Rolle' && normal(grantTitle(row))==='administrator';
  const raw=definitionCodes(row,page);
  const known=new Set(matrixFeatureCodes[page] || []);
  const compatible=code=>known.has(code) || (pagesWithUnits.includes(page) && !!unitName(code))
    || (page==='Ausbildungsübersicht' && (/^(?:art|modul)(sicht|aus)-[0-9a-f]+$/.test(code)||isTrainingChoiceCode(code) || !!parseRequestPersonCode(code)));
  // Administrator already receives every base feature. Explicitly configured scope filters can still apply.
  const explicit=raw.map(code=>page==='Ausbildungsübersicht'?canonicalTrainingCode(code):code);
  const base=isAdministrator?[...known,...explicit.filter(code=>!known.has(code))]:explicit;
  const codes=expanded(base.filter(compatible),page);
  return {codes,ignored:[...new Set(explicit.filter(code=>code!=='keine' && !compatible(code)))],isAdministrator};
}
function drawAccessReview(){
  const host=$('review-results'),summary=$('review-summary');
  host.replaceChildren();
  const row=definitions.find(item=>item._id===$('review-definition').value);
  if(!row){
    summary.textContent=definitions.length?'Wähle eine Rolle oder ein Recht aus.':'Die Auswertung benötigt lesbare Einträge aus Rechte_Rollen.';
    return;
  }
  summary.textContent=[row.Art,grantTitle(row),grantDescription(row)].filter(Boolean).join(' · ');
  const pages=[...new Set(asArray(row.Seite).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
  if(!pages.length){
    host.textContent='Diesem Eintrag ist keine Seite zugeordnet.';
    return;
  }
  const doc=document;
  for(const page of pages){
    const section=doc.createElement('section'),heading=doc.createElement('h3');
    heading.textContent=page;section.append(heading);host.append(section);
    if(!Object.hasOwn(matrixFeatureCatalog,page)){
      const message=doc.createElement('p');message.textContent='Für diese Seite ist kein Funktionskatalog hinterlegt.';
      section.append(message);continue;
    }
    const {codes,ignored,isAdministrator}=reviewCodes(row,page);
    const origin=doc.createElement('p');origin.className='review-note';
    const raw=splitCodes(row.Funktionen).length;
    origin.textContent=isAdministrator?'Administrator erhält die Funktionen dieser Seite automatisch.'
      :raw?'Gespeicherte Funktionen einschließlich Sammelfreigaben.':'Standardfreigaben für diesen Eintrag.';
    if(!codes.length)origin.textContent='Für diesen Eintrag sind auf dieser Seite keine Funktionen freigegeben.';
    section.append(origin);
    if(codes.length){
      if(!codes.includes('seite')){
        const hint=doc.createElement('p');hint.className='review-note';
        hint.textContent='Zum Öffnen der Seite muss eine zugewiesene Rolle oder ein zugewiesenes Recht zusätzlich „seite“ liefern.';
        section.append(hint);
      }
      const table=doc.createElement('div');table.className='review-table';
      section.append(table);
      paintChoices(table,[page],codes,null,{include:new Set(codes),showTrainingNote:false});
    }
    if(ignored.length){
      const warning=doc.createElement('p');warning.className='review-note';
      warning.textContent='Auf dieser Seite ohne passende Funktion: '+ignored.join(', ')+'.';
      section.append(warning);
    }
  }
}
$('review-definition').addEventListener('change',drawAccessReview);
$('bw-review-panel').addEventListener('bw-admin-section-open',drawAccessReviewChoices);

function drawPersonPermissions(){
  const host=$('effective-permissions');host.replaceChildren();
  const page=$('page').value;
  if(!person || !page || $('editor').hidden)return;
  const config={page,link,...matrixRuntimeRules[page]};
  const draft={_id:editingId || 'draft',Seite:page,[link]:[person._id],Rollen:[...roles],Rechte:[...rights]};
  const prior=editingId ? matrix.find(row=>row._id===editingId) : undefined;
  if(prior?.Seite)draft.Seite=prior.Seite;
  const rows=matrix.filter(row=>row._id!==editingId);
  if(editingId || roles.size || rights.size)rows.push(draft);
  let result;
  try{
    result=globalThis.bwResolvePageRoles({config,matrixRows:rows,definitions,person});
  }catch(error){
    const note=document.createElement('p');note.textContent=error.message;host.append(note);return;
  }
  const sources=new Map();
  const add=(code,origin)=>{if(!sources.has(code))sources.set(code,new Set());sources.get(code).add(origin);};
  if(result.admin)for(const code of matrixFeatureCodes[page] || [])add(code,'Rolle · Administrator');
  const assignedRoles=result.assigned.filter(grant=>grant.Art==='Rolle');
  for(const grant of result.assigned){
    const role=grant.Art==='Rolle';
    const via=role?[]:assignedRoles.filter(entry=>ids(entry.Rechte).includes(grant._id)).map(grantTitle);
    const origin=role?'Rolle · '+grantTitle(grant):'Zusatzrecht · '+grantTitle(grant)+(via.length?' (über '+via.join(', ')+')':'');
    const codes=globalThis.bwGrantCodes(grant,config,{fallback:result.fallback});
    for(const code of expanded(codes,page))
      if(code!=='keine' && validCodes([code],[page]))add(code,origin);
  }
  const caption=document.createElement('p');
  caption.textContent=!sources.size?'Keine Funktionen ermittelt.':state()===savedSignature?'Gespeicherte Freigaben':'Vorschau der noch nicht gespeicherten Zuordnung';
  host.append(caption);
  if(!sources.size)return;
  if(!sources.has('seite')){
    const note=document.createElement('p');
    note.textContent='Diese Zuordnung enthält keine Freigabe zum Öffnen der Seite (seite).';
    host.append(note);
  }
  const list=document.createElement('ul');
  for(const [code,origins] of sources){
    const item=document.createElement('li');
    item.textContent=(unitName(code) || requestScopeName(code) || liveTrainingChoices.get(canonicalTrainingCode(code)) || code)+' · '+[...origins].join(', ');
    list.append(item);
  }
  host.append(list);
}
$('functions').addEventListener('input',drawFunctionEditor);
$('option-page').addEventListener('change',()=>{$('option-functions').value='';drawNewFunctions();});
setEditorMode();

savedSignature=state();
if(window.parent===window){status('Bitte das ZIP in BwTable als HTML-Seite öffnen.');lock(false);}
else void refresh();

