import { archiveFilename, archiveZip, reserveFilename, saveToDirectory } from './archive.mjs';
import { sharePointFolderUrl } from './sharepoint-config.mjs';
import { makeMail } from './mail.mjs';
let pdfjs;

const vendor=new URL('./vendor/',import.meta.url);
const {templateTable,peopleTable,resolve,personName,versionText}=globalThis.formData;
const $=id=>document.getElementById(id);
const rule=$('rule'), source=$('source');
const tables=new Map(), selection=new Set(), sourcePicks=new Map();
let session,template,activeStep='templates',target,ruleIndex=-1,revision=0,sourceJob=0,previewJob=0;
let runPeopleIds=null, runQueryId='', runQueryListRequest=0;
let mailDraft, displayedPdf, archiveFiles, archiveBusy=false;
let editView,runView,previewRun,previewIndex=0,locked=false;

function el(tag,text){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 return node;
}
function btn(text,action){
 const button=el('button',text);
 button.type='button';
 button.addEventListener('click',action);
 return button;
}
function label(text,input){
 const wrap=el('label',text);
 wrap.append(input);
 return wrap;
}
function choice(values,placeholder){
 const select=el('select');
 if(placeholder)select.add(new Option(placeholder,''));
 for(const [text,value] of values)select.add(new Option(text,value));
 return select;
}
function status(text,error=false){
 $('status').textContent=text;
 $('status').dataset.error=String(error);
}
function report(error){status(error?.message||String(error),true);}
function clearPreview(){
 previewJob++;
 previewRun=null;
 displayedPdf=null;
 $('mail-person').disabled=true;
 $('archive-person').disabled=true;
 $('preview-person').textContent='';
 $('prev-person').disabled=$('next-person').disabled=true;
 runView?.clear();
}
function updateTabs(){
 $('forms-refresh').disabled=locked;
 $('mail-all').disabled=locked;
 $('check-results').disabled=locked;
 $('run-people-query').disabled=locked;
 $('archive-all').disabled=locked;
 $('archive-person').disabled=locked||!displayedPdf;
 $('mail-person').disabled=locked||!displayedPdf;
 for(const button of document.querySelectorAll('#forms-nav button')){
   const step=button.dataset.step;
   button.disabled=locked||step==='mapping'&&(!template||!session.can('vorlagen-pflegen'))||
     step==='run'&&(!template||!session.can('seriendruck'));
   if(activeStep===step)button.setAttribute('aria-current','page');
   else button.removeAttribute('aria-current');
 }
}
function go(step){
 if(step!=='templates'&&!template||step==='mapping'&&!session.can('vorlagen-pflegen')||
    step==='run'&&!session.can('seriendruck'))return;
 activeStep=step;
 for(const id of ['templates','mapping','run'])$(id).hidden=id!==step;
 updateTabs();
 if(step==='run'){drawPeople();drawManual();void loadPeopleQueries().catch(report);}
}
function busy(action){
 return async (...args)=>{
   if(locked)return;
   locked=true;updateTabs();
   try{await action(...args);}catch(error){report(error);}
   finally{locked=false;updateTabs();}
 };
}
async function pdfDocument(bytes){
 if(!pdfjs){
   pdfjs=await import('./vendor/pdf.min.mjs');
   pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',vendor).href;
 }
 const url=name=>new URL(name+'/',vendor).href;
 return pdfjs.getDocument({data:bytes.slice(),cMapUrl:url('cmaps'),cMapPacked:true,
   standardFontDataUrl:url('standard_fonts'),wasmUrl:url('wasm'),iccUrl:url('iccs'),isEvalSupported:false}).promise;
}
function makeView(host,interactive=false){
 let pdf,pageNumber=1,token=0,view,renderer,widgets=[];
 const canvas=el('canvas'),sheet=el('div'),pageLabel=el('span');
 sheet.className='sheet';
 sheet.append(canvas);
 const bar=el('div');bar.className='actions';
 const back=btn('Vorige Seite',()=>void display(pageNumber-1).catch(report));
 const next=btn('Nächste Seite',()=>void display(pageNumber+1).catch(report));
 bar.append(back,pageLabel,next);
 const built={markers(){paintMarkers();},clear,async reveal(name){
   if(!pdf||widgets.some(widget=>widget.fieldName===name))return;
   const document=pdf;
   for(let number=1;number<=document.numPages;number++){
     const page=await document.getPage(number);
     const annotations=await page.getAnnotations();
     if(document!==pdf||target?.name!==name)return;
     if(annotations.some(widget=>widget.fieldName===name)){await display(number);return;}
   }
 }};
 function clear(){
   token++;
   renderer?.cancel();
   if(pdf)void pdf.destroy().catch(()=>{});
   pdf=null;
   view=null;
   host.replaceChildren();
 }
 function paintMarkers(){
   for(const node of sheet.querySelectorAll('.marker,.widget-frame'))node.remove();
   if(!interactive||!view||!template)return;
   for(const widget of widgets){
     const rect=template.moves[widget.id]??widget.rect;
     const frame=btn('',event=>{
       if(event.shiftKey&&view){
         const box=canvas.getBoundingClientRect();
         const [x,y]=view.convertToPdfPoint((event.clientX-box.left)*view.width/box.width,
           (event.clientY-box.top)*view.height/box.height);
         editRule({kind:'point',page:pageNumber,x,y,rotation:view.rotation,mark:false});
       }else selectField(widget.fieldName);
     });
     frame.className='widget-frame';
     frame.title=widget.fieldName;
     frame.setAttribute('aria-label',widget.fieldName);
     const selected=target?.kind==='field'&&target.name===widget.fieldName;
     frame.setAttribute('aria-pressed',String(selected));
     function position(rectangle){
       const [x1,y1,x2,y2]=view.convertToViewportRectangle(rectangle);
       frame.style.left=Math.min(x1,x2)/view.width*100+'%';
       frame.style.top=Math.min(y1,y2)/view.height*100+'%';
       frame.style.width=Math.abs(x2-x1)/view.width*100+'%';
       frame.style.height=Math.abs(y2-y1)/view.height*100+'%';
     }
     position(rect);
     if(/^\d+R\d*$/.test(widget.id)){
       let start, next;
       frame.onpointerdown=event=>{
         if(locked||event.button!==0||event.shiftKey)return;
         start=[event.clientX,event.clientY];
         frame.setPointerCapture(event.pointerId);
       };
       frame.onpointermove=event=>{
         if(!start||locked)return;
         const box=canvas.getBoundingClientRect();
         const [x,y]=view.convertToPdfPoint((event.clientX-start[0])*view.width/box.width,
           (event.clientY-start[1])*view.height/box.height);
         const [ox,oy]=view.convertToPdfPoint(0,0);
         if(!next&&Math.hypot(event.clientX-start[0],event.clientY-start[1])<4)return;
         const [minX,minY,maxX,maxY]=view.viewBox;
         const dx=Math.min(maxX-rect[2],Math.max(minX-rect[0],x-ox));
         const dy=Math.min(maxY-rect[3],Math.max(minY-rect[1],y-oy));
         next=rect.map((value,index)=>value+(index%2?dy:dx));
         position(next);
       };
       frame.onpointercancel=()=>{start=null;next=null;position(rect);};
       frame.onpointerup=()=>{
         start=null;
         if(!next)return;
         template.moves[widget.id]=next;
         next=null;
         revision++;clearPreview();
         if(target?.name!==widget.fieldName)selectField(widget.fieldName);
         else paintMarkers();
         status('PDF-Feld verschoben. Speichere die Zuordnung, um die Position zu übernehmen.');
       };
     }
     sheet.append(frame);
   }
   template.mappings.forEach((mapping,index)=>{
     const {target:position}=mapping;
     if(position.kind!=='point'||position.page!==pageNumber)return;
     const [x,y]=view.convertToViewportPoint(position.x,position.y);
     const mark=btn(String(index+1),()=>editRule(position,index));
     mark.className='marker';
     mark.style.left=x/view.width*100+'%';mark.style.top=y/view.height*100+'%';
     mark.title=mapping.label;
     let from, next;
     mark.onpointerdown=event=>{
       if(locked||event.button!==0)return;
       from=[event.clientX,event.clientY];
       mark.setPointerCapture(event.pointerId);
     };
     mark.onpointermove=event=>{
       if(!from||locked)return;
       const dx=event.clientX-from[0],dy=event.clientY-from[1];
       if(!next&&Math.hypot(dx,dy)<4)return;
       const box=canvas.getBoundingClientRect();
       const px=Math.max(0,Math.min(view.width,x+dx*view.width/box.width));
       const py=Math.max(0,Math.min(view.height,y+dy*view.height/box.height));
       next=view.convertToPdfPoint(px,py);
       mark.style.left=px/view.width*100+'%';mark.style.top=py/view.height*100+'%';
     };
     mark.onpointercancel=()=>{from=null;next=null;paintMarkers();};
     mark.onpointerup=()=>{
       from=null;
       if(!next)return;
       [position.x,position.y]=next;
       if(ruleIndex===index&&target)[target.x,target.y]=next;
       next=null;revision++;clearPreview();paintMarkers();
       status('Position geändert. Speichere die Zuordnung, um sie zu übernehmen.');
     };
     sheet.append(mark);
   });
 }
 if(interactive)canvas.addEventListener('click',event=>{
   if(locked||!view)return;
   const box=canvas.getBoundingClientRect();
   const [x,y]=view.convertToPdfPoint((event.clientX-box.left)*view.width/box.width,
     (event.clientY-box.top)*view.height/box.height);
   const widget=!event.shiftKey&&widgets.find(({rect})=>rect&&
     x>=Math.min(rect[0],rect[2])&&x<=Math.max(rect[0],rect[2])&&
     y>=Math.min(rect[1],rect[3])&&y<=Math.max(rect[1],rect[3]));
   if(widget&&!template.moves[widget.id])selectField(widget.fieldName);
   else editRule({kind:'point',page:pageNumber,x,y,rotation:view.rotation,mark:false});
 });
 async function display(number){
   if(!pdf||number<1||number>pdf.numPages)return;
   const stamp=++token;
   renderer?.cancel();
   const page=await pdf.getPage(number);
   if(stamp!==token)return;
   const annotations=interactive?await page.getAnnotations():[];
   if(stamp!==token)return;
   widgets=annotations.filter(entry=>entry.rect&&template?.native.some(field=>field.name===entry.fieldName));
   const viewport=page.getViewport({scale:1.55});
   const offscreen=el('canvas');
   offscreen.width=Math.ceil(viewport.width);
   offscreen.height=Math.ceil(viewport.height);
   renderer=page.render({canvasContext:offscreen.getContext('2d'),viewport,annotationMode:interactive?pdfjs.AnnotationMode.DISABLE:pdfjs.AnnotationMode.ENABLE});
   try{await renderer.promise;}catch(error){if(stamp!==token||error.name==='RenderingCancelledException')return;throw error;}
   if(stamp!==token)return;
   canvas.width=offscreen.width;canvas.height=offscreen.height;
   canvas.getContext('2d').drawImage(offscreen,0,0);
   view=viewport;pageNumber=number;
   pageLabel.textContent='Seite '+number+' / '+pdf.numPages;
   back.disabled=number===1;next.disabled=number===pdf.numPages;
   paintMarkers();
 }
 built.open=async bytes=>{
   clear();
   const stamp=token;
   const opened=await pdfDocument(bytes);
   if(stamp!==token){await opened.destroy();return;}
   pdf=opened;
   host.replaceChildren(bar,sheet);
   await display(1);
 };
 return built;
}

async function hash(bytes){
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
async function loadTable(name,refresh=false){
 if(refresh||!tables.has(name))tables.set(name,await session.read(name));
 return tables.get(name);
}
function templateRoleSelection(form){
 return new FormData(form).getAll('template-role');
}
function roleChoices(host,selected=[]){
 const enabled=new Set(selected);
 host.replaceChildren(el('legend','Zugriff für Rollen'));
 for(const role of session.roleOptions){
   const input=el('input');input.type='checkbox';input.name='template-role';input.value=role.id;input.checked=enabled.has(role.id);
   const line=el('label');line.className='template-role-choice';line.append(input,role.name);host.append(line);
 }
 host.append(el('small','Ohne Auswahl gilt die bisherige allgemeine Seitenfreigabe.'));
}
async function renderTemplates(refresh=true){
 const {rows:all}=await loadTable(templateTable,refresh);
 const filter=$('template-role-filter').value;
 const valid=all.filter(row=>row.named.Vorlage?.length&&session.mayUse(row));
 const rows=valid.filter(row=>!filter||
   (filter==='unlinked'?!session.templateRoles(row).length:session.templateRoles(row).includes(filter)));
 const section=$('templates-list');
 section.replaceChildren();
 if(!rows.length)section.append(el('p','Keine PDF-Vorlagen vorhanden.'));
 for(const row of rows){
   const item=el('div'), actions=el('div');
   const name=formPdf.valueOf(row.named.Name)||'Unbenannte Vorlage';
   actions.className='actions';
   actions.append(btn('Öffnen',busy(()=>openTemplate(row))));
   if(session.can('vorlagen-loeschen'))actions.append(btn('Löschen',busy(async()=>{
     if(!window.confirm('Vorlage „'+name+'“ dauerhaft löschen?'))return;
     await session.remove(row);
     if(template?.row.id===row.id){
       template=null;closeRule();clearPreview();editView.clear();go('templates');
     }
     await renderTemplates();
     status('Vorlage gelöscht.');
   })));
   const linked=session.templateRoles(row);
   const names=linked.map(id=>session.roleOptions.find(role=>role.id===id)?.name).filter(Boolean);
   item.append(el('strong',name),el('small',linked.length?(names.join(', ')||'Rollenfreigabe'):'Allgemeine Seitenfreigabe'),actions);
   section.append(item);
 }
}
async function openTemplate(row){
 status('PDF wird geöffnet …');
 const bytes=await session.bytes(row);
 const doc=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});
 const fingerprint=await hash(bytes);
 const saved=versionText(row);
 let mappings=[], moves={};
 if(saved){
   const stored=formPdf.decodeMappings(saved);
   if(stored.pdfSha256!==fingerprint)throw Error('Die PDF-Datei wurde ersetzt. Bitte als neue Vorlage anlegen, damit keine alten Positionen übernommen werden.');
   mappings=stored.mappings;
   moves=stored.moves??{};
 }
 if(formPdf.hasXfa(doc))throw Error('Diese dynamische XFA-Vorlage wird nicht unterstützt.');
 const next={bytes,row,fingerprint,mappings,moves,native:formPdf.fields(doc)};
 template=next;
 runPeopleIds=null;runQueryId='';runQueryListRequest++;
 $('run-people-query').value='';$('run-people-query-status').textContent='';
 selection.clear();sourcePicks.clear();resetRunCheck();clearPreview();closeRule();drawRules();
 const native=$('native');
 native.replaceChildren(...choice(next.native.map(field=>[field.name+' · '+field.type,field.name]),'PDF-Feld wählen').options);
 if(session.can('vorlagen-pflegen')){
   go('mapping');
   await editView.open(bytes);
 }else go(session.can('seriendruck')?'run':'templates');
 status('Vorlage: '+formPdf.valueOf(row.named.Name));
}
function closeRule(){
 target=null;ruleIndex=-1;rule.hidden=true;$('native').value='';sourceJob++;editView?.markers();
}
function selectField(name){
 if(target?.kind==='field'&&target.name===name)return;
 editRule({kind:'field',name},template.mappings.findIndex(mapping=>mapping.target.kind==='field'&&mapping.target.name===name));
 void editView.reveal(name).catch(report);
}
function editRule(destination,index=-1){
 if(locked||!template||!session.can('vorlagen-pflegen'))return;
 const previous=template.mappings[index];
 target={...destination};ruleIndex=index;
 rule.hidden=false;
 $('target').textContent=destination.kind==='field'?destination.name:'Position auf Seite '+destination.page;
 rule.elements.label.value=previous?.label??(destination.kind==='field'?destination.name:'');
 rule.elements.mode.value=destination.mark?'mark':'text';
 rule.elements.size.value=previous?.size??10;
 for(const option of rule.elements.kind.querySelectorAll('[data-legacy]'))option.remove();
 const prior=previous?.source.kind;
 if(['person','related','record'].includes(prior)){
   const option=el('option','Bisherige Wertequelle');option.value=prior;option.dataset.legacy='true';
   rule.elements.kind.append(option);
 }
 rule.elements.kind.value=prior??'query';
 $('position-mode').hidden=destination.kind==='field';
 $('size').hidden=destination.kind==='field'&&fieldType()!=='Text';
 if(destination.kind==='field')$('native').value=destination.name;
 editView.markers();
 void renderSource(previous?.source).catch(report);
}
function fieldType(){
 if(target?.kind==='point')return rule.elements.mode.value==='mark'?'Checkbox':'Text';
 return template.native.find(field=>field.name===target?.name)?.type??'Text';
}
function named(input,name){input.name=name;return input;}
function textInput(value='',required=false){
 const input=el('input');input.value=value;input.required=required;return input;
}
function columns(table){return table.columns.map(col=>[col.name,col.key]);}
function suggestedColumn(dataset){
 if(target?.kind!=='field')return '';
 const normalize=value=>value.normalize('NFKD').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
 const name=normalize(target.name);
 const eligible=dataset.columns.filter(col=>fieldType()!=='Checkbox'||col.type==='checkbox');
 const exact=eligible.filter(col=>name&&normalize(col.name)===name);
 if(exact.length)return exact.length===1?exact[0].key:'';
 const equivalents=[['nachname','name'],['dienstgrad','dgrad'],['personalnummer','persnr']].find(group=>group.includes(name));
 const aliases=equivalents?eligible.filter(col=>equivalents.includes(normalize(col.name))):[];
 return aliases.length===1?aliases[0].key:'';
}
async function renderSource(old={}){
 const ticket=++sourceJob;
 source.replaceChildren();
 $('rule-apply').disabled=false;
 const kind=rule.elements.kind.value, type=fieldType();
 if(kind==='query'){
   $('rule-apply').disabled=true;
   const entries=await session.queries.templates();
   if(ticket!==sourceJob)return;
   const picker=named(choice(entries.map(row=>[formPdf.valueOf(row.named.Name)||row.id,row.id]),'Abfrage wählen'),'queryId');
   picker.required=true; picker.value=old.queryId??'';
   const panel=el('div');source.append(label('Abfrage aus Personal_Vorlagen',picker),panel);
   async function load(){
     const stamp=++sourceJob;
     panel.replaceChildren();
     $('rule-apply').disabled=true;
     if(!picker.value)return;
     const dataset=await session.queries.load(picker.value);
     if(stamp!==sourceJob)return;
     const select=named(choice(columns(dataset),'Spalte wählen'),'key');
     select.required=true;select.value=old.queryId===picker.value?old.key??'':suggestedColumn(dataset);
     panel.append(label('Ausgabespalte',select));
     $('rule-apply').disabled=false;
   }
   picker.onchange=()=>void load().catch(report);
   await load();return;
 }
 if(kind==='person'){
   const select=named(choice(columns(session.people),'Spalte wählen'),'key');
   select.required=true;select.value=old.key??suggestedColumn(session.people);
   source.append(label('Personalspalte',select));return;
 }
 if(kind==='fixed'){
   let input=textInput(old.key??'');
   if(type==='Checkbox')input=choice([['Angehakt','Ja'],['Leer','Nein']]);
   if(type==='Auswahl')input=choice(template.native.find(field=>field.name===target.name).options.map(option=>[option,option]),'Leer');
   if(old.key!==undefined)input.value=old.key;
   source.append(label('Wert für alle',named(input,'key')));return;
 }
 if(kind==='manual'){
   source.append(label('Beschriftung für die Eingabe im Seriendruck',named(textInput(old.key??'',true),'key')));return;
 }
 $('rule-apply').disabled=true;
 const tableInput=named(textInput(old.table??'',true),'table');
 const body=el('div');
 source.append(label('Exakter Name der BwTable-Quelltabelle',tableInput),btn('Tabelle laden',()=>void load().catch(report)),body);
 tableInput.addEventListener('input',()=>{
   sourceJob++;body.replaceChildren();$('rule-apply').disabled=true;
 });
 async function load(){
   const thisJob=++sourceJob, name=tableInput.value.trim();
   if(!name)throw Error('Bitte den Tabellennamen eingeben.');
   body.replaceChildren(el('p','Spalten werden geladen …'));
   try{
     const dataset=await loadTable(name);
     if(thisJob!==sourceJob)return;
     body.replaceChildren();
     const select=named(choice(columns(dataset),'Spalte wählen'),'key');select.required=true;
     select.value=old.table===name&&old.key!==undefined?old.key:suggestedColumn(dataset);
     if(kind==='record'){
       const first=dataset.columns[0]?.key;
       const row=named(choice(dataset.rows.map(entry=>[formPdf.valueOf(entry.cells[first])||entry.id,entry.id]),'Datensatz wählen'),'rowId');
       row.required=true;row.value=old.table===name?old.rowId??'':'';
       body.append(label('Fester Datensatz für alle',row));
     }else{
       const relation=named(choice([['Quelltabelle verweist auf 2Kp Personal','from'],['2Kp Personal verweist auf die Quelltabelle','to']]),'direction');
       const link=named(choice([]),'link');link.required=true;
       relation.value=old.direction??'from';
       function updateLinks(){
         const pool=relation.value==='from'?dataset:session.people;
         link.replaceChildren(...choice(columns({...pool,columns:pool.columns.filter(col=>['link','link-formula'].includes(col.type))}),'Linkspalte wählen').options);
         link.value=old.table===name&&relation.value===old.direction?old.link??'':'';
       }
       relation.addEventListener('change',updateLinks);updateLinks();
       body.append(label('Richtung der Verknüpfung',relation),label('Linkspalte',link));
     }
     body.append(label('Wertspalte',select));
     $('rule-apply').disabled=false;
   }catch(error){
     if(thisJob===sourceJob)body.replaceChildren(el('p',error.message));
     throw error;
   }
 }
 if(old.table&&ticket===sourceJob)await load();
}
function drawRules(){
 const list=$('mapping-list');
 list.replaceChildren();
 template.mappings.forEach((mapping,index)=>{
   const item=el('li'), type=mapping.target.kind==='field'?'PDF-Feld':'Seite '+mapping.target.page;
   item.append(el('span',mapping.label+' · '+type),btn('Bearbeiten',()=>editRule(mapping.target,index)),btn('Entfernen',()=>{
     if(locked)return;
     template.mappings.splice(index,1);revision++;closeRule();clearPreview();drawRules();
   }));
   list.append(item);
 });
 if(!template.mappings.length)list.append(el('li','Noch keine Felder zugeordnet.'));
 editView.markers();
}
async function loadPeopleQueries(){
 const ticket=++runQueryListRequest;
 const entries=await session.queries.templates();
 if(ticket!==runQueryListRequest)return;
 const picker=$('run-people-query');
 const items=entries.map(row=>[formPdf.valueOf(row.named.Name)||row.id,row.id]);
 picker.replaceChildren(...choice(items,'Alle lesbaren Personen').options);
 if(runQueryId&&!items.some(([,id])=>id===runQueryId)){
   switchPeopleQuery('',null);
   $('run-people-query-status').textContent='Die bisherige Abfrage ist nicht mehr verfügbar.';
 }
 picker.value=runQueryId;
}
function switchPeopleQuery(id,ids){
 runQueryId=id;runPeopleIds=ids;
 selection.clear();sourcePicks.clear();
 if(ids)for(const person of session.people.rows)if(ids.has(person.id))selection.add(person.id);
 $('search').value='';
 resetRunCheck();clearPreview();drawPeople();
 $('run-people-query-status').textContent=ids
   ?selection.size+' Personen aus der Abfrage vorausgewählt.': '';
}
async function selectPeopleQuery(){
 const picker=$('run-people-query'), id=picker.value;
 if(!id){switchPeopleQuery('',null);return;}
 const statusLine=$('run-people-query-status');
 statusLine.textContent='Abfrage wird ausgeführt …';
 try{
   const result=await session.queries.load(id);
   const ids=new Set(result.rows.flatMap(row=>row.personIds));
   switchPeopleQuery(id,ids);
   if(!ids.size)statusLine.textContent='Die Abfrage liefert keine eindeutig zugeordneten Personen.';
 }catch(error){
   picker.value=runQueryId;
   statusLine.textContent=error.message;
   throw error;
 }
}
function matchingPeople(){
 const filter=$('search').value.trim().toLocaleLowerCase('de');
 return session.people.rows.filter(person=>(!runPeopleIds||runPeopleIds.has(person.id))&&personName(person).toLocaleLowerCase('de').includes(filter));
}
function drawPeople(){
 const group=$('people');group.replaceChildren();
 for(const person of matchingPeople()){
   const input=el('input');input.type='checkbox';input.checked=selection.has(person.id);
   input.addEventListener('change',()=>{
     input.checked?selection.add(person.id):selection.delete(person.id);resetRunCheck();clearPreview();drawCount();
   });
   const row=label(personName(person),input);row.prepend(input);group.append(row);
 }
 drawCount();
}
function drawCount(){$('selected').textContent=selection.size+' ausgewählt';}
function drawManual(){
 const group=$('manual'), existing=manualData(), keys=new Map();
 for(const mapping of template.mappings){
   if(mapping.source.kind!=='manual')continue;
   const descriptor=template.native.find(field=>field.name===mapping.target.name);
   const type=mapping.target.mark?'Checkbox':descriptor?.type;
   const previous=keys.get(mapping.source.key);
   const field={type,options:descriptor?.options};
   keys.set(mapping.source.key,previous&&JSON.stringify(previous)!==JSON.stringify(field)?{}:field);
 }
 group.replaceChildren();
 for(const [name,{type,options}] of keys){
   const input=type==='Checkbox'?choice([['Leer','Nein'],['Angehakt','Ja']]):
     type==='Auswahl'?choice(options.map(x=>[x,x]),'Leer'):textInput();
   if(Object.hasOwn(existing,name))input.value=existing[name];
   input.dataset.manual=name;
   input.addEventListener('input',clearPreview);
   group.append(label(name,input));
 }
}
function manualData(){
 return Object.fromEntries([...$('manual').querySelectorAll('[data-manual]')].map(input=>[input.dataset.manual,input.value]));
}
function renderSourcePicks(unresolved){
 const container=$('record-picks');
 container.replaceChildren();
 if(!unresolved.size)return;
 container.append(el('h3','Passende Datensätze auswählen'));
 for(const {choiceKey,person,source,options} of unresolved.values()){
   const input=choice(options.map((row,index)=>[
     [row.title,row.values.join(' · ')].filter(Boolean).join(' – ')+' (Treffer '+(index+1)+')',row.id]),'Datensatz wählen');
   input.value=sourcePicks.get(choiceKey)??'';
   input.addEventListener('change',()=>{
     if(input.value)sourcePicks.set(choiceKey,input.value);
     else sourcePicks.delete(choiceKey);
     clearPreview();
     void busy(()=>currentRun({checkOnly:true}))();
   });
   container.append(label(personName(person)+' · '+source.table,input));
 }
}

function resetRunCheck(){
 const check=$('run-check');
 check.hidden=true;check.replaceChildren();
 $('record-picks').replaceChildren();
}
function renderRunCheck(people,missing,unresolved){
 const check=$('run-check');
 const heading=el('h3','Treffer vor dem Seriendruck');heading.id='run-check-heading';
 const ambiguous=new Set([...unresolved.values()].filter(item=>!item.options.some(row=>row.id===sourcePicks.get(item.choiceKey))).map(item=>item.person.id));
 const without=people.filter(person=>missing.has(person.id)).length;
 const needingChoice=people.filter(person=>!missing.has(person.id)&&ambiguous.has(person.id)).length;
 const ready=people.length-without-needingChoice;
 const status=el('p',people.length+' ausgewählt · '+ready+' bereit · '+without+' ohne Treffer · '+needingChoice+' mit offenen Mehrfachtreffern');
 status.setAttribute('role','status');
 check.replaceChildren(heading,status);
 if(without){
   const list=el('ul');
   for(const {person,labels} of missing.values())list.append(el('li',personName(person)+' · Kein Treffer für '+[...labels].join(', ')));
   check.append(list,el('p','Passe die Abfrage an oder entferne diese Personen aus der Auswahl.'));
 }
 if(needingChoice)check.append(el('p','Wähle unten je Person den passenden Datensatz.'));
 check.hidden=false;
 return {without,needingChoice};
}
async function currentRun({checkOnly=false}={}){
 if(template)await session.checkUse(template.row);
 if(!session.can('seriendruck')||!template)throw Error('Für den Seriendruck fehlt die Freigabe.');
 if(!template.mappings.length)throw Error('Bitte zuerst mindestens ein PDF-Feld zuordnen.');
 const selected=new Set(selection), manual=manualData(), sourceTemplate=template, chosenQuery=runQueryId;
 const mappings=structuredClone(sourceTemplate.mappings);
 if(!selected.size)throw Error('Bitte mindestens eine Person auswählen.');
 const sourceNames=[...new Set([peopleTable,...mappings.filter(mapping=>mapping.source.table).map(mapping=>mapping.source.table)])];
 const data=new Map(await Promise.all(sourceNames.map(async name=>[name,await loadTable(name,true)])));
 const people=data.get(peopleTable).rows.filter(person=>selected.has(person.id));
 if(people.length!==selected.size)throw Error('Mindestens eine ausgewählte Person ist nicht mehr lesbar. Bitte die Vorlage neu öffnen.');
 for(const {source,label} of mappings){
   if(source.kind==='person'&&!data.get(peopleTable).columns.some(col=>col.key===source.key))
     throw Error(label+': Die Personalspalte ist nicht mehr vorhanden.');
 }
 const unresolved=new Map(), missing=new Map();
 const collectMissing=({person,label})=>{
   if(!missing.has(person.id))missing.set(person.id,{person,labels:new Set()});
   missing.get(person.id).labels.add(label);
 };
 const collectIssue=issue=>{
   const previous=unresolved.get(issue.choiceKey);
   if(previous)previous.options.forEach((row,index)=>{if(issue.options[index]?.value)row.values.push(issue.options[index].value);});
   else unresolved.set(issue.choiceKey,{...issue,options:issue.options.map(row=>({...row,values:[row.value].filter(Boolean)}))});
 };
 const resolved=resolve(people,mappings,data,sourcePicks,collectIssue,collectMissing);
 const queryIds=new Set(mappings.filter(mapping=>mapping.source.kind==='query').map(mapping=>mapping.source.queryId));
 if(chosenQuery)queryIds.add(chosenQuery);
 const queries=new Map(await Promise.all([...queryIds].map(async id=>[id,await session.queries.load(id)])));
 if(chosenQuery){
   const currentIds=new Set(queries.get(chosenQuery).rows.flatMap(row=>row.personIds));
   runPeopleIds=currentIds;
   if([...selected].some(id=>!currentIds.has(id))){
     for(const id of selected)if(!currentIds.has(id))selection.delete(id);
     resetRunCheck();clearPreview();drawPeople();
     $('run-people-query-status').textContent='Die Abfrage hat sich geändert. Prüfe die aktualisierte Personenauswahl.';
     throw Error('Ausgewählte Personen sind nicht mehr im Abfrageergebnis.');
   }
 }
 for(const [index,{source,label}] of mappings.entries()){
   if(source.kind!=='query')continue;
   const result=queries.get(source.queryId);
   if(!result.columns.some(col=>col.key===source.key))throw Error(label+': Abfragespalte fehlt.');
   people.forEach((person,personIndex)=>{
     const matches=result.rows.filter(row=>row.personIds.includes(person.id));
     if(!matches.length){collectMissing({person,label});return;}
     const choiceKey=JSON.stringify([person.id,'query',source.queryId]);
     const picked=matches.length===1?matches[0]:matches.find(row=>row.id===sourcePicks.get(choiceKey));
     if(picked)resolved[personIndex]['__linked'+index]=picked.cells[source.key];
     if(matches.length>1)collectIssue({choiceKey,person,source:{table:result.rows[0]?.queryName||'Abfrage'},options:matches.map(row=>({
       id:row.id,title:formPdf.valueOf(row.cells[result.columns[0].key]),value:formPdf.valueOf(row.cells[source.key])
     }))});
   });
 }
 const {without,needingChoice}=renderRunCheck(people,missing,unresolved);
 renderSourcePicks(unresolved);
 if(checkOnly)return {without,needingChoice};
 if(without||needingChoice)throw Error('Seriendruck kann noch nicht gestartet werden. Prüfe die Trefferliste.');

 return {
   people, manual, moves:structuredClone(sourceTemplate.moves), bytes:sourceTemplate.bytes, name:formPdf.valueOf(sourceTemplate.row.named.Name),
   resolved,
   outputMappings:mappings.map((mapping,index)=>['record','related','query'].includes(mapping.source.kind)?
     {...mapping,source:{kind:'resolved',key:'__linked'+index}}:mapping)
 };
}
async function showPerson(position){
 const run=previewRun;
 if(!run||position<0||position>=run.people.length)return;
 displayedPdf=null;
 const stamp=++previewJob;
 const bytes=await formPdf.fill(run.bytes,run.outputMappings,run.resolved[position],run.manual,run.moves);
 if(stamp!==previewJob)return;
 previewIndex=position;
 await runView.open(bytes);
 if(stamp!==previewJob)return;
 $('preview-person').textContent=personName(run.people[position])+' · '+(position+1)+' / '+run.people.length;
 displayedPdf={bytes,name:run.name,person:run.people[position],date:new Date()};
 $('prev-person').disabled=position===0;
 $('next-person').disabled=position===run.people.length-1;
}
function outputName(name,suffix){
 const stem=Array.from((name||'Formular').replace(/[^\p{L}\p{N} _.-]/gu,'_').trim()).slice(0,60).join('');
 return (stem||'Formular')+suffix;
}
function download(blob,filename){
 const link=el('a');
 const url=URL.createObjectURL(blob);
 link.href=url;link.download=filename;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
function prepareMail(bytes,name,series){
 const filename=outputName(name,series?'-Seriendruck.pdf':'-Einzelformular.pdf');
 const subject='Formular: '+Array.from((name||'PDF').replace(/\s+/g,' ')).slice(0,160).join('');
 mailDraft={bytes,filename,subject};
 $('mail-file').textContent=filename;
 $('mail-open').href='mailto:?subject='+encodeURIComponent(subject)+'&body='+
   encodeURIComponent('Guten Tag,\r\n\r\nim Anhang finden Sie das Formular.\r\n');
 $('mail-dialog').showModal();
}
async function createCombinedPdf(){
 status('Personen und Datenquellen werden geprüft …');
 const run=await currentRun();
 const bytes=await formPdf.merge(run.bytes,run.outputMappings,run.resolved,run.manual,
   (done,total)=>status('Formulare erstellt: '+done+' von '+total),run.moves);
 status(run.people.length+' Formulare als gemeinsames PDF erstellt.');
 return {bytes,name:run.name};
}
function archiveFile(bytes,name,person,date,used){
 const {Nachname,Name,DGrad,Dienstgrad}=person.named;
 const filename=archiveFilename(name,formPdf.valueOf(Nachname)||formPdf.valueOf(Name),
   formPdf.valueOf(DGrad)||formPdf.valueOf(Dienstgrad),date);
 return {bytes,name:reserveFilename(filename,used)};
}
function showArchive(files){
 archiveFiles=files;
 const link=$('archive-link');
 link.hidden=true;
 if(sharePointFolderUrl){
   try{
     const url=new URL(sharePointFolderUrl);
     if(url.protocol==='https:'&&!url.username&&!url.password){link.href=url.href;link.hidden=false;}
   }catch{/* Ein ungültiger Link blendet nur die Verknüpfung aus. */}
 }
 $('archive-files').replaceChildren(...files.map(file=>el('li',file.name)));
 $('archive-folder').hidden=typeof window.showDirectoryPicker!=='function';
 $('archive-download').textContent=files.length===1?'PDF herunterladen':'Einzel-PDFs als ZIP herunterladen';
 $('archive-status').textContent=files.length===1?'1 PDF bereit.':files.length+' PDFs bereit.';
 $('archive-dialog').showModal();
}
async function archiveAction(action){
 if(archiveBusy||!archiveFiles)return;
 archiveBusy=true;
 const buttons=['archive-folder','archive-download','archive-close'].map($);
 for(const button of buttons)button.disabled=true;
 try{await action();}
 catch(error){$('archive-status').textContent=error.message||String(error);}
 finally{
   archiveBusy=false;
   for(const button of buttons)button.disabled=false;
 }
}
async function demo(){
 const make=(key,name,type='text')=>({key,name,type});
 const rows=[
   {id:'p1',named:{Name:'Musterfrau',Vorname:'Jana',DGrad:'Fw'},cells:{name:'Musterfrau',vorname:'Jana',dienstgrad:'Fw',nr:'T-001'}},
   {id:'p2',named:{Name:'Beispiel',Vorname:'Tobias',DGrad:'Uffz'},cells:{name:'Beispiel',vorname:'Tobias',dienstgrad:'Uffz',nr:'T-002'}}
 ];
 const people={rows,columns:[make('name','Name'),make('vorname','Vorname'),make('dienstgrad','DGrad'),make('nr','Personalnummer')]};
 const example={columns:[make('description','Bezeichnung'),make('person','Person','link'),make('anspruch','Wert','number')],rows:[
   {id:'s1',cells:{description:'Beispielwert A',person:['p1'],anspruch:12}},
   {id:'s2',cells:{description:'Beispielwert B',person:['p2'],anspruch:0}}
 ]};
 const forms=[], PDFs=new Map(), datasets=new Map([[peopleTable,people],['Beispielwerte',example]]);
 for(const [id,title,native] of [['fill','Ausfüllbare Vorlage',true],['flat','Flache Vorlage',false]]){
   const pdf=await PDFLib.PDFDocument.create(), sheet=pdf.addPage([595,842]), form=pdf.getForm();
   sheet.drawText('Unverbindliche Muster-PDF',{x:55,y:765,size:20});
   for(const [i,name] of ['Name','Wert','Vermerk','Bestätigt'].entries()){
     const y=700-i*62;
     sheet.drawText(name,{x:55,y:y+8,size:12});
     if(native){
       if(name==='Bestätigt')form.createCheckBox(name).addToPage(sheet,{x:175,y,width:18,height:18});
       else form.createTextField(name).addToPage(sheet,{x:175,y,width:265,height:23});
     }else{
       sheet.drawRectangle({x:175,y,width:name==='Bestätigt'?18:265,height:23,borderWidth:1});
     }
   }
   PDFs.set(id,await pdf.save());
   forms.push({id,named:{Name:title,Zuordnung:'',Vorlage:[{url:'demo'}]}});
 }
 datasets.set(templateTable,{columns:[],rows:forms});
 return {
   account:'Demo · synthetische Daten',roles:['Demo'],can:()=>true,people,roleOptions:[{id:'demo',name:'Demo'}],templateRoles:row=>row.named.Rechte_Rollen??[],mayUse:()=>true,checkUse:async()=>{},
   async read(name){
     if(!datasets.has(name))throw Error('In der Demo gibt es „2Kp Personal“ und „Beispielwerte“.');
     return datasets.get(name);
   },
   async bytes(row){return PDFs.get(row.id);},
   async add(name,file,value,roles){
     const id='demo-'+crypto.randomUUID();
     PDFs.set(id,new Uint8Array(await file.arrayBuffer()));forms.push({id,named:{Name:name,Zuordnung:value??'',Rechte_Rollen:roles,Vorlage:[{url:'demo'}]}});return id;
   },
   async save(row,value){row.named.Zuordnung=value;return row;},
   async remove(row){forms.splice(forms.findIndex(item=>item.id===row.id),1);PDFs.delete(row.id);}
 };
}
async function boot(){
 try{
   const access=await globalThis.formAccess;
   if(!access?.granted)return;
   session=access.session??await demo();
   tables.set(peopleTable,session.people);
   editView=makeView($('editor-view'),true);runView=makeView($('run-view'));
   const accountLabel=$('bw-current-user');
   $('account').textContent='Konto: '+session.account;
   $('roles').textContent='Rollen: '+(session.roles.join(', ')||'Keine zugewiesen');
   accountLabel.dataset.accountName=session.account;
   accountLabel.dispatchEvent(new Event('bw-account-name-changed'));
   $('forms-refresh').addEventListener('click',busy(async()=>{
     status('Vorlagen und Personendaten werden aktualisiert …');
     const [people]=await Promise.all([session.read(peopleTable),renderTemplates()]);
     session.people=people;
     tables.set(peopleTable,people);
     const personIds=new Set(people.rows.map(person=>person.id));
     for(const id of selection)if(!personIds.has(id))selection.delete(id);
     clearPreview();
     if(activeStep==='run')drawPeople();
     status('Vorlagen und Personendaten sind aktuell.');
   }));
   $('upload').hidden=!session.can('vorlagen-pflegen');
   roleChoices($('upload-roles'));
   const filter=$('template-role-filter');
   filter.replaceChildren(...choice([['Alle freigegebenen Vorlagen',''],['Allgemeine Seitenfreigabe','unlinked'],
     ...session.roleOptions.map(role=>[role.name,role.id])]).options);
   filter.value='';
   filter.addEventListener('change',busy(()=>renderTemplates(false)));
   for(const button of document.querySelectorAll('#forms-nav button')){
     button.addEventListener('click',()=>go(button.dataset.step));
   }
   $('upload').addEventListener('submit',event=>{
     event.preventDefault();
     void busy(async()=>{
       const inputs=event.target.elements, name=inputs.title.value.trim(), file=inputs.pdf.files[0];
       if(!name||!file)throw Error('Bitte einen Namen und eine PDF-Datei angeben.');
       const pdf=await PDFLib.PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});
       if(formPdf.hasXfa(pdf))throw Error('Diese dynamische XFA-Vorlage wird nicht unterstützt.');
       status('Vorlage wird gespeichert …');
       const id=await session.add(name,file,undefined,templateRoleSelection(event.target));
       event.target.reset();
       await renderTemplates();
       const row=(await loadTable(templateTable)).rows.find(item=>item.id===id);
       if(row&&session.mayUse(row))await openTemplate(row);
       else status('Vorlage für die ausgewählten Rollen gespeichert.');
     })();
   });
   $('native').addEventListener('change',()=>{
     const name=$('native').value;
     if(name)selectField(name);else closeRule();
   });
   rule.elements.kind.addEventListener('change',()=>void renderSource().catch(report));
   rule.elements.mode.addEventListener('change',()=>void renderSource().catch(report));
   $('rule-cancel').addEventListener('click',closeRule);
   rule.addEventListener('submit',event=>{
     event.preventDefault();
     if(!target||locked||$('rule-apply').disabled)return;
     const fields=new FormData(rule), kind=fields.get('kind'), identifier=String(fields.get('key')??'');
     const label=String(fields.get('label')).trim();
     if(!label||kind==='manual'&&!identifier.trim()){status('Bitte eine Bezeichnung eingeben.',true);return;}
     const source={kind,key:kind==='manual'?identifier.trim():identifier};
     if(kind==='related'||kind==='record')source.table=String(fields.get('table')).trim();
     if(kind==='related'){source.direction=fields.get('direction');source.link=fields.get('link');}
     if(kind==='record')source.rowId=fields.get('rowId');
     if(kind==='query')source.queryId=String(fields.get('queryId'));
     if(target.kind==='point')target.mark=fields.get('mode')==='mark';
     const item={target,source,label,size:Number(fields.get('size')),nativeSize:target.kind==='field'&&fieldType()==='Text'};
     if(ruleIndex<0)template.mappings.push(item);
     else template.mappings[ruleIndex]=item;
     revision++;closeRule();clearPreview();drawRules();
     status('Zuordnung übernommen. Mit „Zuordnungen speichern“ bleibt sie für spätere Aufrufe erhalten.');
   });
   function mappingJSON(){
     if(!rule.hidden)throw Error('Übernimm zuerst die bearbeitete Feldzuordnung oder brich sie ab.');
     const value=JSON.stringify({version:1,pdfSha256:template.fingerprint,mappings:template.mappings,moves:template.moves});
     formPdf.decodeMappings(value);
     return value;
   }
   $('save-copy').addEventListener('click',()=>{
     const form=$('copy-form');
     form.elements.title.value=(formPdf.valueOf(template.row.named.Name).slice(0,150)+' – Kopie');
     roleChoices($('copy-roles'),session.templateRoles(template.row));
     $('copy-dialog').showModal();
   });
   $('cancel-copy').addEventListener('click',()=>$('copy-dialog').close());
   $('copy-form').addEventListener('submit',event=>{
     event.preventDefault();
     const name=event.target.elements.title.value.trim();
     if(!name)return;
     $('copy-dialog').close();
     void busy(async()=>{
       await session.checkUse(template.row);
       const value=mappingJSON();
       const file=new File([template.bytes],'Vorlage.pdf',{type:'application/pdf'});
       const id=await session.add(name,file,value,templateRoleSelection(event.target));
       await renderTemplates();
       const row=(await loadTable(templateTable)).rows.find(item=>item.id===id);
       if(!row||versionText(row)!==value)throw Error('Die Kopie wurde nicht vollständig bestätigt. Bitte Vorlagenliste prüfen.');
       status('Neue Vorlage gespeichert: '+name);
     })();
   });
   $('save').addEventListener('click',busy(async()=>{
     const value=mappingJSON();
     template.row=await session.save(template.row,value);
     await renderTemplates();
     status('Zuordnungen gespeichert.');
   }));
   $('run-people-query').addEventListener('change',busy(selectPeopleQuery));
   $('search').addEventListener('input',drawPeople);
   $('all').addEventListener('click',()=>{for(const person of matchingPeople())selection.add(person.id);resetRunCheck();clearPreview();drawPeople();});
   $('none').addEventListener('click',()=>{selection.clear();resetRunCheck();clearPreview();drawPeople();});
   $('check-results').addEventListener('click',busy(async()=>{
     resetRunCheck();
     const result=await currentRun({checkOnly:true});
     status(result.without||result.needingChoice?'Trefferliste prüfen.':'Trefferprüfung abgeschlossen.');
   }));
   $('preview').addEventListener('click',busy(async()=>{
     clearPreview();
     const stamp=previewJob, version=revision;
     const run=await currentRun();
     if(stamp!==previewJob||version!==revision)return;
     previewRun=run;
     await showPerson(0);
     if(previewRun)status('Vorschau bereit.');
   }));
   $('prev-person').addEventListener('click',busy(()=>showPerson(previewIndex-1)));
   $('next-person').addEventListener('click',busy(()=>showPerson(previewIndex+1)));
   $('export').addEventListener('click',busy(async()=>{
     const {bytes,name}=await createCombinedPdf();
     download(new Blob([bytes],{type:'application/pdf'}),outputName(name,'-Seriendruck.pdf'));
   }));
   $('mail-all').addEventListener('click',busy(async()=>{
     const {bytes,name}=await createCombinedPdf();
     prepareMail(bytes,name,true);
   }));
   $('mail-person').addEventListener('click',()=>{
     if(!locked&&displayedPdf&&session.can('seriendruck')){
       prepareMail(displayedPdf.bytes,displayedPdf.name,false);
     }
   });
   $('archive-all').addEventListener('click',busy(async()=>{
     const run=await currentRun();
     const files=[], used=new Set(), date=new Date();
     for(const [index,person] of run.people.entries()){
       status('Ablage-PDFs werden erstellt: '+(index+1)+' von '+run.people.length);
       const bytes=await formPdf.fill(run.bytes,run.outputMappings,run.resolved[index],run.manual,run.moves);
       files.push(archiveFile(bytes,run.name,person,date,used));
     }
     status('');
     showArchive(files);
   }));
   $('archive-person').addEventListener('click',()=>{
     if(!locked&&displayedPdf&&session.can('seriendruck')){
       const {bytes,name,person,date}=displayedPdf;
       showArchive([archiveFile(bytes,name,person,date,new Set())]);
     }
   });
   $('archive-dialog').addEventListener('cancel',event=>{
     if(archiveBusy)event.preventDefault();
   });
   $('archive-dialog').addEventListener('close',()=>{archiveFiles=null;});
   $('archive-folder').addEventListener('click',()=>void archiveAction(async()=>{
     const files=archiveFiles;
     let directory;
     try{directory=await window.showDirectoryPicker({id:'bwtable-formulare',mode:'readwrite'});}
     catch(error){
       if(error.name==='AbortError')return;
       throw Error('Die Ordnerauswahl ist hier nicht verfügbar. Verwende den PDF- oder ZIP-Download.');
     }
     let saved=0;
     try{
       await saveToDirectory(directory,files,()=>{saved++;});
     }catch(error){
       throw Error(saved+' von '+files.length+' PDFs wurden im Ordner gespeichert. '+error.message);
     }
     $('archive-status').textContent=saved+' PDF(s) in „'+directory.name+'“ gespeichert. Den Upload-Status zeigt OneDrive.';
   }));
   $('archive-download').addEventListener('click',()=>void archiveAction(async()=>{
     if(archiveFiles.length===1){
       const [{bytes,name}]=archiveFiles;
       download(new Blob([bytes],{type:'application/pdf'}),name);
       return;
     }
     download(archiveZip(archiveFiles),'Formulare-SharePoint.zip');
   }));
   $('mail-eml').addEventListener('click',()=>{
     const {bytes,filename,subject}=mailDraft;
     download(makeMail(subject,bytes,filename),filename.replace(/\.pdf$/i,'.eml'));
   });
   $('mail-pdf').addEventListener('click',()=>{
     const {bytes,filename}=mailDraft;
     download(new Blob([bytes],{type:'application/pdf'}),filename);
   });
   $('mail-dialog').addEventListener('close',()=>{mailDraft=null;});
   go('templates');
   $('app').hidden=false;
   $('forms-nav').hidden=false;
   document.querySelector('.bw-start-button').disabled=false;
   $('bw-feedback-open').disabled=false;
   await busy(async()=>{
     await renderTemplates();
     status('');
   })();
 }catch(error){report(error);}
}
void boot();
