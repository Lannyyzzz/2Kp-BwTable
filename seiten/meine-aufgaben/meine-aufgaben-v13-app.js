'use strict';
(async()=>{
 const $=id=>document.getElementById(id);
 const expectedIds=['task-create','task-list-panel','task-dialog','task-person-input'];
 if($('task-page')?.dataset.taskVersion!=='13'||expectedIds.some(id=>!$(id))){
   throw Error('Die HTML-Seite und das Skript gehören zu unterschiedlichen Versionen. Lade Meine Aufgaben V13 als vollständiges ZIP hoch.');
 }
 const access=globalThis.bwAccess, me=access.personId;
 const tasks='Aufgaben', replies='Aufgabenrueckmeldungen', staff='2Kp Personal';
 const taskLink='Verknüpfung zu anderen Einträgen';
 const notice=$('task-notice');
 const list=x=>Array.isArray(x)?x:x?[x]:[];
 const ids=x=>list(x).map(v=>typeof v==='object'?v.row_id??v._id??v.id:v);
 const str=x=>String(x?.text??x??'');
 const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
 const name=p=>[p?.DGrad,p?.Vorname,p?.Name].filter(Boolean).join(' ');
 if(!me || access.guest){notice.textContent='Ein verknüpftes BwTable-Konto ist erforderlich.';return;}
 const sdk=new HTMLPageSDK();
 const init=sdk.init();
 async function read(tableName){
   const rows=[];
   for(let start=0;;start+=100){
     const {data}=await sdk.listRows({tableName,start,limit:100});
     if(!Array.isArray(data?.results))throw Error('Ungültige Antwort für '+tableName);
     for(const raw of data.results){
       const row={...raw};
       for(const col of data.metadata||[]){
         const value=raw[col.name]??raw[col.key];
         const decode=x=>(col.data?.options??col.options??[]).find(o=>String(o.id)===String(x))?.name??x;
         row[col.name]=Array.isArray(value)?value.map(decode):decode(value);
       }
       rows.push(row);
     }
     if(data.results.length<100)return rows;
   }
 }
 const update=(tableName,rowId,rowData)=>sdk.updateRow({tableName,rowId,rowData});
 const link=(tableName,rowId,linkColumnName,otherRowId)=>sdk.addLink({tableName,rowId,linkColumnName,otherRowId});
 async function create(tableName,rowData){
   const {data}=await sdk.addRow({tableName,rowData});
   if(!data?.row?._id)throw Error('BwTable hat die neue Zeile nicht bestätigt.');
   return data.row._id;
 }
 async function uploadFiles(selectedFiles){
   const attachments=[];
   for(const file of selectedFiles){
     const attachment=await sdk.uploadFile({file});
     if(!attachment?.url)throw Error('Dateiupload fehlgeschlagen: '+file.name);
     attachments.push(attachment);
   }
   return attachments;
 }
 function files(parent,items){
   for(const file of list(items)){
     if(!file?.url)continue;
     try{
       const url=new URL(file.url,location.href);
       if(!['http:','https:'].includes(url.protocol))continue;
       const item=make('a',file.name||'Datei öffnen');
       item.href=url.href;item.target='_blank';item.rel='noopener noreferrer';
       const line=make('p');line.append(item);parent.append(line);
     }catch{}
   }
 }
 function submit(form,action){
   form.addEventListener('submit',async e=>{
     e.preventDefault();
     const fields=form.querySelector('fieldset'), out=form.querySelector('output');
     if(fields.disabled)return;
     fields.disabled=true;out.textContent='Wird gespeichert …';
     try{await action(form.elements,e.submitter);out.textContent='Gespeichert.';await refresh();}
     catch(error){out.textContent=error.message||'Speichern fehlgeschlagen.';}
     finally{fields.disabled=false;}
   });
 }
 const participants=task=>new Set([...ids(task.Ersteller),...ids(task.Für)].filter(Boolean));
 const canSeeTask=task=>participants(task).has(me)&&['Veröffentlicht','Abgeschlossen'].includes(task.Freigabe);
 const messageTime=row=>Date.parse(row._ctime)||0;
 const nameOf=person=>{
   const id=ids(person)[0];
   return person?.display_value||person?.displayValue||name(people.find(p=>p._id===id))||(id===me?'Du':'Verknüpfte Person');
 };
 const displayNames=links=>list(links).map(nameOf).join(', ');
 const dateFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'});
 function dateLabel(value){
   const input=str(value);
   const local=/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?$/.exec(input);
   if(local)return local[3]+'.'+local[2]+'.'+local[1]+(local[4]?', '+local[4]:'');
   const time=Date.parse(input);
   return Number.isNaN(time)?input:dateFormat.format(time);
 }
 function metadata(parent,details,className='task-meta'){
   const present=details.filter(([,value])=>value);
   if(!present.length)return;
   const definitions=make('dl');
   definitions.className=className;
   for(const [label,value] of present){
     const pair=make('div');
     pair.append(make('dt',label),make('dd',value));
     definitions.append(pair);
   }
   parent.append(definitions);
 }
 function card(task){
   const el=make('article');
   const title=make('h3',str(task.Titel));
   if(task.Wichtig){
     el.className='task-important';
     title.prepend(make('span','❗ Wichtig: '));
   }
   el.append(title,make('p',str(task.Text)));
   const facts=make('div');
   facts.className='task-facts';
   metadata(facts,[
     ['Ersteller',displayNames(task.Ersteller)],
     ['Erstellt am',dateLabel(task._ctime)]
   ]);
   metadata(facts,[
     ['Meldeschluss',dateLabel(task.Meldeschluss)],
     ['Freigabe',str(task.Freigabe)],
     ['Für',displayNames(task.Für)],
     ['Personengruppen',str(task.Personengruppen)]
   ]);
   el.append(facts);
   files(el,task.Datei);
   if((canCreate||canSent)&&ids(task.Ersteller).includes(me)){
     const form=make('form');
     form.className='task-owner-actions';
     form.innerHTML='<fieldset><button type="submit" name="wichtig" value="priority"></button><button type="submit" name="archiv" value="archive"></button></fieldset><output role="status"></output>';
     form.elements.wichtig.hidden=!canCreate;
     form.elements.wichtig.textContent=task.Wichtig?'Wichtig-Markierung entfernen':'Als wichtig markieren';
     form.elements.archiv.textContent=task.Freigabe==='Abgeschlossen'?'Wieder öffnen':'Abschließen';
     submit(form,async (_fields,button)=>{
       if(button?.value==='archive'){
         await bwTaskProgress.setClosure(sdk,read,task,me);
         return;
       }
       if(!canCreate)throw Error('Die Freigabe zum Markieren fehlt.');
       const fresh=(await read(tasks)).find(row=>row._id===task._id);
       if(!fresh||!canSeeTask(fresh)||!ids(fresh.Ersteller).includes(me))throw Error('Diese Aufgabe kann nicht mehr geändert werden.');
       await update(tasks,task._id,{Wichtig:!fresh.Wichtig});
     });
     el.append(form);
   }
   return el;
 }
 const pendingMessages=new Map();

 function answeredPeople(messages){
   return new Set(messages.flatMap(row=>ids(row.Ersteller)).filter(Boolean));
 }
 function conversation(task,messages){
   const el=card(task);
   const thread=make('section');
   thread.className='task-thread';
   thread.append(make('h4','Gemeinsamer Verlauf'));
   if(ids(task.Ersteller).includes(me)){
     const recipients=new Map(list(task.Für).flatMap(person=>ids(person).filter(Boolean).map(id=>[id,person])));
     if(recipients.size){
       const answered=answeredPeople(messages);
       const waiting=[...recipients].filter(([id])=>!answered.has(id)).map(([,person])=>nameOf(person));
       const progress=make('div');
       progress.className='task-reply-progress';
       progress.append(make('strong',(recipients.size-waiting.length)+' von '+recipients.size+' haben zurückgemeldet'));
       if(waiting.length)progress.append(make('p','Antwort offen: '+waiting.join(', ')));
       thread.append(progress);
     }
   }
   if(!messages.length)thread.append(make('p','Noch keine Nachrichten.'));
   for(const row of messages){
     const block=make('div');
     const author=list(row.Ersteller)[0];
     const own=ids(author).includes(me);
     const authorName=author?nameOf(author):'Unbekannt';
     const sender=own&&authorName!=='Du'?'Du · '+authorName:authorName;
     block.className=own?'task-reply task-reply-own':'task-reply';
     const heading=make('div');
     heading.className='task-reply-heading';
     heading.append(make('h5',str(row.Titel)||('Nachricht zu '+str(task.Titel))));
     metadata(heading,[
       ['Ersteller',sender],
       ['Gesendet',dateLabel(row._ctime)||'—'],
       ['Status',row.Status==='Abgeschlossen'?'Erledigung gemeldet':str(row.Status)||'—']
     ],'task-reply-meta');
     block.append(heading);
     metadata(block,[['An',displayNames(row.An)]],'task-reply-recipients');
     if(row.Rückgabetext)block.append(make('p',str(row.Rückgabetext)));
     files(block,row.Datei);
     thread.append(block);
   }
   if(access.has('rueckmelden')&&task.Freigabe==='Veröffentlicht'){
     const form=make('form');
     form.innerHTML='<fieldset><label>Nachricht<textarea name="antwort" rows="3"></textarea></label><label>Status der Rückmeldung<select name="status"><option>Neu</option><option>Bearbeitet</option><option value="Abgeschlossen">Erledigung gemeldet</option></select></label><label>Dateien (optional)<input name="datei" type="file" multiple></label><button>Nachricht senden</button></fieldset><output role="status"></output>';
     submit(form,async f=>{
       const fresh=(await read(tasks)).find(row=>row._id===task._id);
       if(!fresh||!canSeeTask(fresh)||fresh.Freigabe!=='Veröffentlicht')throw Error('Diese Aufgabe kann nicht mehr beantwortet werden.');
       let draft=pendingMessages.get(task._id);
       if(!draft){
         const body=f.antwort.value.trim();
         if(!body&&!f.datei.files.length)throw Error('Bitte gib eine Nachricht ein oder füge eine Datei hinzu.');
         const attachments=await uploadFiles(f.datei.files);
         const fields={Titel:'Nachricht zu '+str(fresh.Titel),Status:f.status.value,Rückgabetext:body};
         if(attachments.length)fields.Datei=attachments;
         draft={id:await create(replies,fields),linked:new Set()};
         pendingMessages.set(task._id,draft);
       }
       const add=async (column,id)=>{
         const key=column+' '+id;
         if(draft.linked.has(key))return;
         await link(replies,draft.id,column,id);
         draft.linked.add(key);
       };
       await add('Ersteller',me);
       for(const recipient of participants(fresh)){
         if(recipient!==me)await add('An',recipient);
       }
       await add(taskLink,task._id);
       pendingMessages.delete(task._id);
       form.reset();
     });
     thread.append(form);
   }
   el.append(thread);
   return el;
 }
 const editor=$('task-create');
 const canCreate=access.has('aufgaben-anlegen');
 const canOwn=access.has('eigene-aufgaben');
 const canSent=access.has('ruecklaeufer');
 const isOwn=task=>canOwn&&ids(task.Für).includes(me);
 const isSent=task=>canSent&&ids(task.Ersteller).includes(me);
 const availableTabs={own:canOwn||canSent,messages:canOwn||canSent,create:canCreate};
 const tabButtons=[...document.querySelectorAll('[data-task-tab]')];
 const listPanel=$('task-list-panel');
 const dialog=$('task-dialog');
 const selectedPeople=new Set();
 const personInput=$('task-person-input');
 const personMatches=$('task-person-matches');
 const personSelection=$('task-person-selection');
 const tabLabels={own:'Meine Aufgaben',messages:'Rückmeldung'};
 const formats={
   own:{view:'cards',sort:'received',archive:false,filter:''},
   messages:{view:'cards',sort:'received',archive:false,filter:''}
 };
 let activeTab=Object.keys(availableTabs).find(key=>availableTabs[key]);
 let people=[],ready=false,pending=null,taskRows=[],openId=null,focusOrigin=null,activeMatch=0;
 const berlinDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
 const berlinClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const dayLength=86400000;
 const dayNumber=stamp=>Math.floor(stamp/dayLength);
 function deadlineTime(value){
   const input=str(value);
   const local=/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(input);
   if(local)return Date.parse(input.replace(' ','T')+(input.length===10?'T00:00:00Z':'Z'));
   const stamp=Date.parse(input);
   if(!Number.isFinite(stamp))return NaN;
   return Date.parse(berlinDay.format(stamp)+'T'+berlinClock.format(stamp)+'Z');
 }
 function dayBucket(entry,sort,today){
   const isDeadline=sort==='deadline';
   const day=isDeadline ? dayNumber(entry.deadline) :
     entry.received ? dayNumber(Date.parse(berlinDay.format(entry.received))) : NaN;
   if(!Number.isFinite(day))return isDeadline?'Ohne Meldeschluss':'Ohne Eingangsdatum';
   const distance=today-day;
   if(distance<0)return 'Kommend';
   if(distance===0)return 'Heute';
   if(distance===1)return 'Gestern';
   if(distance<=7)return 'Letzte Woche';
   return 'Davor';
 }
 const buckets=['Kommend','Heute','Gestern','Letzte Woche','Davor','Ohne Meldeschluss','Ohne Eingangsdatum'];
 function sortEntries(entries,sort){
   return [...entries].sort((a,b)=>{
     if(sort==='deadline'){
       const first=Number.isFinite(a.deadline)?a.deadline:Infinity;
       const second=Number.isFinite(b.deadline)?b.deadline:Infinity;
       if(first!==second)return first-second;
     }
     return b.received-a.received||str(a.task.Titel).localeCompare(str(b.task.Titel),'de');
   });
 }
 function renderDialog(entry){
   $('task-dialog-body').replaceChildren(conversation(entry.task,entry.messages));
 }
 function openTask(entry,source){
   openId=entry.task._id;
   focusOrigin=source;
   if(isSent(entry.task))bwTaskProgress.markSeen(entry.task,entry.messages,me);
   renderDialog(entry);
   if(isSent(entry.task))renderView();
   if(!dialog.open)dialog.showModal();
 }
 $('task-dialog-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
   openId=null;
   if(focusOrigin?.isConnected)focusOrigin.focus();
   else tabButtons.find(button=>button.dataset.taskTab===activeTab)?.focus();
 });
 function taskButton(entry,appearance){
   const {task}=entry;
   const button=make('button');
   button.type='button';
   button.className=appearance;
   const title=(task.Wichtig?'❗ ':'')+(str(task.Titel)||'Aufgabe');
   button.append(make('strong',title));
   if(isSent(task)){
     const progress=bwTaskProgress.progress(task,entry.messages,me);
     const badge=make('small',bwTaskProgress.label(progress));
     badge.className='task-response-badge';
     button.classList.toggle('task-response-new',progress.fresh);
     button.append(badge);
   }
   if(appearance==='task-tile'){
     if(task.Meldeschluss)button.append(make('small','Meldeschluss: '+dateLabel(task.Meldeschluss)));
     if(task.Ersteller)button.append(make('small',displayNames(task.Ersteller)));
   }
   button.addEventListener('click',()=>openTask(entry,button));
   return button;
 }
 function renderTable(entries){
   const wrap=make('div');
   wrap.className='task-table-wrap';
   const table=make('table'),head=make('thead'),headers=make('tr'),body=make('tbody');
   for(const name of ['Aufgabe','Ersteller','Freigabe','Eingang','Meldeschluss']){
     const cell=make('th',name);
     cell.scope='col';
     headers.append(cell);
   }
   head.append(headers);
   for(const entry of entries){
     const {task}=entry;
     const row=make('tr'),title=make('td');
     title.append(taskButton(entry,'task-table-button'));
     row.append(title,make('td',displayNames(task.Ersteller)),make('td',str(task.Freigabe)),
       make('td',entry.received?dateFormat.format(entry.received):''),
       make('td',dateLabel(task.Meldeschluss)));
     body.append(row);
   }
   table.append(head,body);
   wrap.append(table);
   return wrap;
 }
 function renderBuckets(parent,entries,preferences){
   const classified=new Map();
   const today=dayNumber(Date.parse(berlinDay.format(new Date())));
   for(const entry of sortEntries(entries,preferences.sort)){
     const label=dayBucket(entry,preferences.sort,today);
     if(!classified.has(label))classified.set(label,[]);
     classified.get(label).push(entry);
   }
   for(const label of buckets){
     if(!classified.has(label))continue;
     const block=make('section');
     block.className='task-period';
     block.append(make('h4',label));
     if(preferences.view==='table')block.append(renderTable(classified.get(label)));
     else {
       const cards=make('div');
       cards.className='task-tiles';
       cards.append(...classified.get(label).map(entry=>taskButton(entry,'task-tile')));
       block.append(cards);
     }
     parent.append(block);
   }
 }
 function renderPriorityGroups(parent,entries,preferences){
   const important=entries.filter(entry=>entry.task.Wichtig);
   const normal=entries.filter(entry=>!entry.task.Wichtig);
   if(important.length){
     parent.append(make('h3','Wichtig'));
     renderBuckets(parent,important,preferences);
   }
   if(normal.length){
     if(important.length)parent.append(make('h3','Weitere Aufgaben'));
     renderBuckets(parent,normal,preferences);
   }
 }
 function renderActionFilters(entries,preferences){
   const now=deadlineTime(new Date().toISOString());
   const today=dayNumber(now);
   const filters=[
     ['late','Überfällig',entry=>Number.isFinite(entry.deadline)&&entry.deadline<now],
     ['today','Heute fällig',entry=>dayNumber(entry.deadline)===today],
     ['waiting','Noch nicht zurückgemeldet',entry=>isOwn(entry.task)&&!answeredPeople(entry.messages).has(me)],
     ...(canSent?[
       ['sent-waiting','Warte auf Rückmeldung',entry=>isSent(entry.task)&&bwTaskProgress.progress(entry.task,entry.messages,me).waiting>0],
       ['sent-new','Neue Rückmeldungen',entry=>isSent(entry.task)&&bwTaskProgress.progress(entry.task,entry.messages,me).fresh]
     ]:[])
   ];
   const buttons=filters.map(([id,label,matches])=>{
     const button=make('button',label+' · '+entries.filter(matches).length);
     button.type='button';
     button.setAttribute('aria-pressed',String(preferences.filter===id));
     button.addEventListener('click',()=>{
       preferences.filter=preferences.filter===id?'':id;
       renderView();
       $('task-action-filters').children[filters.findIndex(([key])=>key===id)]?.focus();
     });
     return button;
   });
   $('task-action-filters').replaceChildren(...buttons);
   const selected=filters.find(([id])=>id===preferences.filter);
   return selected?entries.filter(selected[2]):entries;
 }
 function renderView(){
   if(!formats[activeTab])return;
   const preferences=formats[activeTab];
   const entries=taskRows;
   const open=entries.filter(entry=>entry.task.Freigabe!=='Abgeschlossen');
   const closed=entries.filter(entry=>entry.task.Freigabe==='Abgeschlossen');
   $('task-count-open').textContent=String(open.length);
   $('task-count-assigned-open').textContent=String(taskRows.filter(({task})=>task.Freigabe==='Veröffentlicht' && ids(task.Ersteller).includes(me) && ids(task.Für).length).length);
   $('task-count-closed').textContent=String(closed.length);
   const visible=renderActionFilters(open,preferences);
   const list=$('task-list'),urgent=$('task-important-list');
   list.replaceChildren();
   if(visible.length)renderPriorityGroups(list,visible,preferences);
   else list.append(make('p',preferences.filter?'Keine offenen Aufgaben für diesen Filter.':'Keine offenen Aufgaben.'));
   if(preferences.archive&&!preferences.filter){
     const archive=make('section');
     archive.className='task-archive';
     archive.append(make('h3','Archiv'));
     if(closed.length)renderPriorityGroups(archive,closed,preferences);
     else archive.append(make('p','Keine abgeschlossenen Aufgaben.'));
     list.append(archive);
   }
   const priority=sortEntries(taskRows.filter(entry=>entry.task.Wichtig&&entry.task.Freigabe!=='Abgeschlossen'),preferences.sort);
   urgent.replaceChildren(...(priority.length?priority.map(entry=>taskButton(entry,'task-important-button')):[make('p','Keine offenen wichtigen Aufgaben.')]));
 }
 function selectTab(key){
   if(!availableTabs[key])return;
   activeTab=key;
   for(const button of tabButtons){
     const current=button.dataset.taskTab===key;
     if(current)button.setAttribute('aria-current','page');
     else button.removeAttribute('aria-current');
   }
   editor.hidden=key!=='create';
   listPanel.hidden=key==='create';
   if(formats[key]){
     $('task-list-title').textContent=tabLabels[key];
     $('task-view').value=formats[key].view;
     $('task-sort').value=formats[key].sort;
     $('task-archive').checked=formats[key].archive;
     renderView();
   }
 }
 for(const button of tabButtons){
   const key=button.dataset.taskTab;
   button.hidden=!availableTabs[key];
   button.addEventListener('click',()=>selectTab(key));
 }
 selectTab(activeTab);
 $('task-view').addEventListener('change',event=>{
   formats[activeTab].view=event.target.value;
   renderView();
 });
 $('task-sort').addEventListener('change',event=>{
   formats[activeTab].sort=event.target.value;
   renderView();
 });
 $('task-archive').addEventListener('change',event=>{
   formats[activeTab].archive=event.target.checked;
   if(event.target.checked)formats[activeTab].filter='';
   renderView();
 });
 function groupValues(person){
   return ['Fachbereich','Teileinheit'].flatMap(field=>list(person[field])
     .filter(value=>typeof value==='string'&&value.trim()).map(value=>field+': '+value.trim()));
 }
 function renderGroups(){
   const selected=new Set(Array.from(editor.querySelectorAll('input[name="gruppe"]:checked'),input=>input.value));
   const groups=[...new Set(people.flatMap(groupValues))].sort((a,b)=>a.localeCompare(b,'de'));
   for(const [field,containerId] of [['Fachbereich','task-fields'],['Teileinheit','task-units']]){
     const elements=groups.filter(value=>value.startsWith(field+': ')).map(value=>{
       const label=make('label');
       label.className='task-check';
       const input=make('input');
       input.type='checkbox';
       input.name='gruppe';
       input.value=value;
       input.checked=selected.has(value);
       label.append(input,make('span',value.slice(field.length+2)));
       return label;
     });
     $(containerId).replaceChildren(...(elements.length?elements:[make('p','Keine Auswahl verfügbar.')]));
   }
 }
 const searchKey=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('de');
 function personSuggestions(){
   const query=searchKey(personInput.value.trim());
   if(!query)return [];
   return people.filter(person=>{
     const text=searchKey(name(person));
     return !selectedPeople.has(person._id)&&query.split(/\s+/).every(token=>text.includes(token));
   }).slice(0,8);
 }
 function choosePerson(person){
   selectedPeople.add(person._id);
   activeMatch=0;
   personInput.value='';
   renderPeople();
   personInput.focus();
 }
 function renderPeople(){
   const matches=personSuggestions();
   if(activeMatch>=matches.length)activeMatch=0;
   personMatches.replaceChildren(...matches.map((person,index)=>{
     const button=make('button',name(person));
     button.type='button';
     if(index===activeMatch)button.className='task-suggestion-active';
     button.addEventListener('click',()=>choosePerson(person));
     return button;
   }));
   if(personInput.value.trim()&&!matches.length)personMatches.append(make('p','Keine passenden Personen.'));
   personSelection.replaceChildren(...people.filter(person=>selectedPeople.has(person._id)).map(person=>{
     const button=make('button',name(person)+' ×');
     button.type='button';
     button.setAttribute('aria-label',name(person)+' aus der Auswahl entfernen');
     button.addEventListener('click',()=>{
       selectedPeople.delete(person._id);
       renderPeople();
       personInput.focus();
     });
     return button;
   }));
 }
 function renderRecipients(){
   renderGroups();
   renderPeople();
 }
 personInput.addEventListener('input',()=>{
   activeMatch=0;
   renderPeople();
 });
 personInput.addEventListener('keydown',event=>{
   const matches=personSuggestions();
   if(event.key==='Enter'||event.key==='Tab'&&!event.shiftKey&&matches.length){
     event.preventDefault();
     if(matches.length)choosePerson(matches[activeMatch]);
   }else if(['ArrowDown','ArrowUp'].includes(event.key)&&matches.length){
     event.preventDefault();
     const direction=event.key==='ArrowDown'?1:-1;
     activeMatch=(activeMatch+direction+matches.length)%matches.length;
     renderPeople();
   }else if(event.key==='Escape'){
     personInput.value='';
     renderPeople();
   }
 });
 async function refresh(){
   const button=$('task-refresh');
   if(button.disabled)return;
   button.disabled=true;notice.textContent='Wird geladen …';
   try{
     await init;
     const [jobRows,replyRows,staffRows]=await Promise.all([read(tasks),read(replies),canCreate?read(staff):[]]);
     people=staffRows;
     if(canCreate)renderRecipients();
     const messagesByTask=new Map();
     for(const message of replyRows){
       for(const id of new Set(ids(message[taskLink]))){
         if(!messagesByTask.has(id))messagesByTask.set(id,[]);
         messagesByTask.get(id).push(message);
       }
     }
     const repliesById=new Map(replyRows.map(row=>[row._id,row]));
     taskRows=jobRows.filter(canSeeTask).filter(task=>isOwn(task)||isSent(task)).map(task=>{
       const linkedHere=ids(task.Aufgabenrueckmeldungen)
         .map(id=>repliesById.get(id))
         .filter(row=>row&&(!ids(row[taskLink]).length||ids(row[taskLink]).includes(task._id)));
       const messages=[...new Map([...linkedHere,...(messagesByTask.get(task._id)||[])].map(row=>[row._id,row])).values()]
         .sort((a,b)=>messageTime(a)-messageTime(b));
       const latest=messages.filter(row=>!ids(row.Ersteller).includes(me)).at(-1);
       return {task,messages,received:Math.max(messageTime(task),latest?messageTime(latest):0),deadline:deadlineTime(task.Meldeschluss)};
     });
     renderView();
     if(dialog.open){
       const entry=taskRows.find(item=>item.task._id===openId);
       if(entry)renderDialog(entry);
       else dialog.close();
     }
     ready=true;notice.textContent='';
   }catch(error){ready=false;notice.textContent=error.message||'Laden fehlgeschlagen.';}
   finally{button.disabled=false;}
 }
 if(canCreate)submit(editor,async f=>{
   if(!ready)throw Error('Bitte zuerst die Personalliste laden.');
   if(!pending){
     const groups=new Set(Array.from(editor.querySelectorAll('input[name="gruppe"]:checked'),input=>input.value));
     const recipients=people.filter(p=>selectedPeople.has(p._id)||groupValues(p).some(g=>groups.has(g)));
     if(!recipients.length)throw Error('Bitte mindestens eine Zielgruppe oder Person auswählen.');
     const title=f.titel.value.trim(),description=f.text.value.trim();
     if(!title||!description)throw Error('Titel und Aufgabentext sind erforderlich.');
     const attachments=await uploadFiles(f.datei.files);
     const fields={Titel:title,Text:description,Freigabe:'Entwurf',Wichtig:f.wichtig.checked};
     if(groups.size)fields.Personengruppen=[...groups].join(', ');
     if(f.frist.value)fields.Meldeschluss=f.frist.value.replace('T',' ');
     if(attachments.length)fields.Datei=attachments;
     const rowId=await create(tasks,fields);
     pending={rowId,recipients};
   }
   const job=pending;
   try{
     const current=(await read(tasks)).find(t=>t._id===job.rowId);
     if(!current)throw Error('Der Aufgabenentwurf ist nicht verfügbar.');
     if(!ids(current.Ersteller).includes(me))await link(tasks,job.rowId,'Ersteller',me);
     const existing=new Set(ids(current.Für));
     for(const person of job.recipients){
       if(!existing.has(person._id))await link(tasks,job.rowId,'Für',person._id);
     }
     await update(tasks,job.rowId,{Freigabe:'Veröffentlicht'});
   }catch(error){throw Error(error.message+' Entwurf angelegt. Erneut speichern setzt die Zuordnung fort.');}
   pending=null;editor.reset();selectedPeople.clear();personInput.value='';renderRecipients();
 });
 $('task-refresh').addEventListener('click',()=>refresh());
 await refresh();
})().catch(error=>{
 const notice=document.getElementById('task-notice')||document.getElementById('bw-access-notice');
 if(notice){
   notice.hidden=false;
   notice.textContent=error.message;
 }else console.error(error);
});
