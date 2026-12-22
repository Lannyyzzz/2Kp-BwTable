'use strict';


const boardPage='Schwarzes Brett';
const tasksPage='Meine Aufgaben';
const boardCategories={Termine:'termine',Vorhaben:'vorhaben',Befehle:'befehle'};
const messageTaskLink='Verknüpfung zu anderen Einträgen';
const sourceHas=(page,code)=>globalThis.bwAccess.sourceHas(page,code);
const important=value=>[true,1,'true','1'].includes(value);
const ownLink=(row,field,person)=>ids(row[field]).includes(person._id);
const text=value=>String(value?.text??value??'');
const dateKey=value=>String(value||'').slice(0,10);
const ascending=(first,second)=>String(first||'').localeCompare(String(second||''));
const here=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function includesTime(start,end){
 if(!start)return false;
 const last=String(end||start), now=here.format(new Date());
 if(/^\d{4}-\d{2}-\d{2}(?:[ T]00:00(?::00(?:\.0+)?)?Z?)?$/.test(last))return last.slice(0,10)>=now.slice(0,10);
 const stamp=Date.parse(last);
 if(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(last)&&Number.isFinite(stamp))return here.format(stamp)>=now;
 return last.replace('T',' ').slice(0,16)>=now;
}

function datasetCard(title,items,required=[],empty='Keine Einträge.'){
 const card=node('section',undefined,'card dashboard-card');
 card.append(node('h3',title));
 const unavailable=required.filter(table=>failed.includes(table));
 if(unavailable.length)card.append(node('p','Daten konnten nicht geladen werden: '+unavailable.join(', ')+'.','dashboard-empty'));
 if(!items.length){
   if(!unavailable.length)card.append(node('p',empty,'dashboard-empty'));
   return card;
 }
 const list=node('div',undefined,'dashboard-items');
 list.append(...items.slice(0,5));
 card.append(list);
 if(items.length>5){
   const more=node('details',undefined,'dashboard-more');
   more.append(node('summary',(items.length-5)+' weitere anzeigen'),...items.slice(5));
   card.append(more);
 }
 return card;
}

function overviewItem(title,details=[],open){
 const item=open?button('',open,'dashboard-entry'):node('div',undefined,'dashboard-entry');
 item.append(node('strong',title||'Ohne Titel'));
 const secondary=details.filter(Boolean).join(' · ');
 if(secondary)item.append(node('span',secondary));
 return item;
}

function attachmentList(value){
 const block=node('div',undefined,'dashboard-attachments');
 for(const file of arr(value)){
   if(!file?.url)continue;
   try{
     const url=new URL(file.url,location.href);
     if(!['http:','https:'].includes(url.protocol)||url.username||url.password)continue;
     const link=node('a',file.name||'Datei öffnen');
     link.href=url.href;
     link.target='_blank';
     link.rel='noopener noreferrer';
     block.append(link);
   }catch{}
 }
 return block;
}

function preview(title,details,body,files=[]){
 const block=node('div',undefined,'dashboard-detail');
 for(const line of details.filter(Boolean))block.append(node('p',line));
 if(body)block.append(node('p',text(body),'dashboard-text'));
 block.append(attachmentList(files));
 modal(title,block);
}

function absenceCard(person){
 const today=day();
 const rows=absences(person).filter(row=>row.Beginn&&
   dateKey(row.Ende||row.Beginn)>=addDay(today,-14)&&dateKey(row.Beginn)<=addDay(today,30));
 const items=rows.sort((a,b)=>ascending(b.Beginn,a.Beginn)).map(row=>
   overviewItem(row.Abwesenheitsgrund||'Abwesenheit',[range(row.Beginn,row.Ende),row.Status]));
 const card=datasetCard('Meine Abwesenheiten',items,['Abwesenheiten'],'Keine Abwesenheiten im angezeigten Zeitraum.');
 card.insertBefore(node('small','Letzte 14 und nächste 30 Tage'),card.children[1]);
 return card;
}

function upcomingCalendar(person){
 return related('Kalender','Teilnehmer',person._id).filter(row=>includesTime(row.Anfangszeit,row.Endzeit))
   .sort((a,b)=>ascending(a.Anfangszeit,b.Anfangszeit));
}

const appointmentClock=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
function appointmentTime(value){
 const stamp=String(value??'').trim();
 if(/^\d{4}-\d{2}-\d{2}[ T]00:00(?::00(?:\.0+)?)?Z?$/.test(stamp))return stamp.slice(0,10);
 if(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(stamp)){
   const instant=Date.parse(stamp);
   if(Number.isFinite(instant))return appointmentClock.format(instant);
 }
 const local=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\.0+)?$/.exec(stamp);
 return local?local[1]+' '+local[2]+':'+(local[3]??'00'):stamp;
}
function courseTitle(row){
 return text(row.Bezeichnung)||text(row.Ausbildungsbezeichnung)||links(row.Unterricht,'Unterricht').join(', ');
}
function distinctAppointments(entries){
 const groups=new Map();
 const visible=[];
 for(const entry of entries){
   const {row,title}=entry;
   const start=appointmentTime(row.Beginn);
   const rooms=[...new Set(ids(row.Raum))].sort();
   const room=rooms.length?rooms:norm(text(row.RaumNr));
   const lessonIds=[...new Set(ids(row.Unterricht??row.Unterrichte))].sort();
   if(!start||!title||title==='Ausbildung'||!room.length){
     visible.push(entry);
     continue;
   }
   const key=JSON.stringify([norm(title),start,appointmentTime(row.Ende),room,lessonIds]);
   if(!groups.has(key)){
     groups.set(key,visible.length);
     visible.push(entry);
   }else{
     const index=groups.get(key);
     const current=visible[index];
     const preferred=!ids(current.row.Feinplanung).length&&ids(row.Feinplanung).length?entry:current;
     const roles=[...new Set([...(current.roles||[current.role]),entry.role].filter(Boolean))];
     visible[index]={...preferred,roles,role:roles.join(' / ')||undefined};
   }
 }
 return visible;
}
function distinctPlannedCourses(rows){
 return distinctAppointments(rows.map(row=>({row,title:courseTitle(row)}))).map(({row})=>row);
}

function trainingEvents(person){
 const events=[];
 const add=(rows,table,description,role)=>rows.forEach(row=>events.push({row,table,title:description(row),role}));
 const ownCourses=(tables.Ausbildungen||[]).filter(row=>
   (ownLink(row,'2Kp Personal_Teilnehmer',person)||ownLink(row,'2Kp Personal_Ausbilder',person))&&
   includesTime(row.Beginn,row.Ende)&&!finished(row)&&norm(row.Status)!=='storniert');
 const fineIds=new Set(ownCourses.flatMap(row=>ids(row.Feinplanung)));
 const fine=(tables.Feinplanung||[]).filter(row=>row.Buchungsart!=='Raumbuchung'&&
   (ownLink(row,'Teilnehmer',person)||ownLink(row,'Ausbilder',person))&&
   includesTime(row.Beginn,row.Ende)&&!finished(row)&&norm(row.Status)!=='storniert');
 const bookingIds=new Set(fine.flatMap(row=>ids(row.Buchungen)));
 for(const row of ownCourses){
   add([row],'Ausbildungen',r=>courseTitle(r)||'Ausbildung',ownLink(row,'2Kp Personal_Teilnehmer',person)?'Teilnahme':'Ausbilder');
 }
 for(const row of fine.filter(row=>!fineIds.has(row._id))){
   add([row],'Feinplanung',r=>r.Ausbildungsbezeichnung||links(r.Unterrichte,'Unterricht').join(', ')||'Ausbildung',ownLink(row,'Teilnehmer',person)?'Teilnahme':'Ausbilder');
 }
 add(related('Buchungen','Teilnehmer',person._id).filter(row=>!bookingIds.has(row._id)&&
   !ids(row.Feinplanung).some(id=>fineIds.has(id))&&row.Buchungsart!=='Raumbuchung'&&
   includesTime(row.Beginn,row.Ende)&&!finished(row)&&norm(row.Status)!=='storniert'),
   'Buchungen',row=>row.Ausbildungsbezeichnung||'Ausbildung','Teilnahme');
 return distinctAppointments(events).sort((a,b)=>ascending(a.row.Beginn,b.row.Beginn));
}

function belongsToDashboardPerson(row,person){
 const keys=new Set(users([globalThis.bwAccess.user,...arr(person.Benutzername)]));
 const email=norm(person['E-Mail']);
 return ownLink(row,'Teilnehmer',person)||users(row._creator).some(key=>keys.has(key))||
   Boolean(email&&email===norm(row['Dienstliche E-Mail Adresse'])&&!ids(row.Teilnehmer).length);
}

function ownRooms(person){
 return (tables.Feinplanung||[]).filter(row=>row.Buchungsart==='Raumbuchung'&&row.Status==='Planung abgeschlossen'&&
   belongsToDashboardPerson(row,person))
   .sort((a,b)=>{
     const upcomingA=includesTime(a.Beginn,a.Ende),upcomingB=includesTime(b.Beginn,b.Ende);
     return Number(upcomingB)-Number(upcomingA)||(upcomingA?ascending(a.Beginn,b.Beginn):ascending(b.Beginn,a.Beginn));
   });
}

function boardRelevant(row,person){
 if(row.Status!=='Veröffentlicht'||['Aufgaben','Meldung'].includes(row.Art))return false;
 if(boardCategories[row.Art]&&!sourceHas(boardPage,boardCategories[row.Art]))return false;
 return ownLink(row,'Personen',person)||text(row.Personengruppen).split(/[,;\n]+/).map(x=>x.trim()).some(group=>{
   if(norm(group)==='alle')return true;
   const split=group.indexOf(':');
   if(split<0)return false;
   const field=group.slice(0,split),value=group.slice(split+1);
   return ['Teileinheit','Einheit','DG_Grp','Fachbereich'].includes(field)&&arr(person[field]).some(item=>norm(item)===norm(value));
 });
}

const canLeaveDashboardReport=()=>sourceHas(boardPage,'melden-bei') &&
 sourceHas(boardPage,'meldeliste-selbst-austragen') && !globalThis.bwAccess.guest;
const reportValue=value=>String(value?.text??value?.name??value??'').trim();
const dashboardReportName=person=>[reportValue(person.DGrad),reportValue(person.Name)].filter(Boolean).join(' ');
const dashboardReportDeadline=row=>{
 const date=dateKey(row['Melden bis']);
 return /^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('.'):date || '—';
};
const ownDashboardReport=(row,person)=>Boolean(reportValue(row.Listenname)&&reportValue(row.Meldestelle)&&ownLink(row,'Meldepflichtige',person));
let leavingDashboardReport=false,dashboardReportStatus='';
async function leaveDashboardReport(row,person){
 if(leavingDashboardReport||!canLeaveDashboardReport()||profile?._id!==person._id)return;
 leavingDashboardReport=true;
 dashboardReportStatus='Meldepflicht wird entfernt …';
 if($('dialog').open)$('dialog').close();
 render();
 try{
   const current=(await read('Meldelisten')).find(entry=>entry._id===row._id);
   if(current && ownDashboardReport(current,person)){
     await sdk.deleteLink({tableName:'Meldelisten',rowId:current._id,linkColumnName:'Meldepflichtige',otherRowId:person._id});
   }
   tables.Meldelisten=await read('Meldelisten');
   if(tables.Meldelisten.some(entry=>entry._id===row._id && ownLink(entry,'Meldepflichtige',person))){
     throw Error('Das Austragen konnte nicht bestätigt werden.');
   }
   dashboardReportStatus='Du wurdest aus der Meldeliste ausgetragen.';
 }catch(error){
   dashboardReportStatus=error?.response?.status===403?'BwTable verweigert den Bearbeitungszugriff auf „Meldepflichtige“.':
     error?.message || 'Austragen fehlgeschlagen.';
 }finally{
   leavingDashboardReport=false;
   render();
 }
}
function dashboardReportCard(row,person){
 const title=reportValue(row.Listenname),name=dashboardReportName(person),deadline=dashboardReportDeadline(row);
 const card=node('article',undefined,'dashboard-report');
 const header=node('div',undefined,'dashboard-report-title');
 header.append(node('h4',title));
 if(canLeaveDashboardReport()){
   const leave=button('Mich austragen',()=>leaveDashboardReport(row,person),'dashboard-report-leave');
   leave.disabled=leavingDashboardReport;
   header.append(leave);
 }
 const labels=node('div',undefined,'dashboard-report-labels');
 labels.setAttribute('aria-hidden','true');
 labels.append(node('span','Meldepflichtige'),node('span','Melden bis'));
 const detail=button('',()=>{
   const details=node('dl',undefined,'dashboard-report-detail');
   for(const [label,value] of [['Meldepflichtige',name],['Melden bis',deadline],['Hinweis',reportValue(row.Hinweis)||'—']]){
     details.append(node('dt',label),node('dd',value));
   }
   modal(title,details);
 },'dashboard-entry dashboard-report-row');
 detail.setAttribute('aria-haspopup','dialog');
 detail.setAttribute('aria-label',name+', Melden bis '+deadline+', Hinweis öffnen');
 detail.append(node('span',name),node('span',deadline));
 card.append(header,labels,detail);
 return card;
}
function boardColumns(person){
 const columns=node('div',undefined,'grid board-columns');
 if(!sourceHas(boardPage,'fuer-mich'))return datasetCard('Schwarzes Brett',[],[],'Für „Für mich relevant“ fehlt die Freigabe am Schwarzen Brett.');
 const information=(tables.Informationen||[]).filter(row=>boardRelevant(row,person)).sort((a,b)=>
   Number(important(b.Wichtig))-Number(important(a.Wichtig))||ascending(b.Datum,a.Datum)).map(row=>{
   const title=(important(row.Wichtig)?'❗ ':'')+(row.Titel||'Information');
   const details=[row.Art,range(row.Datum),row.Ort];
   return overviewItem(title,details,()=>preview(title,[...details,row.Autor],row.Text,row.Datei));
 });
 const stations=new Map();
 for(const row of (tables.Meldelisten||[]).filter(row=>ownDashboardReport(row,person)).sort((a,b)=>
   ascending(a['Melden bis']||'9999',b['Melden bis']||'9999')||ascending(a.Listenname,b.Listenname))){
   const key=reportValue(row.Meldestelle);
   if(!stations.has(key)){
    const col=node('section',undefined,'basis-meldestelle');
    col.append(node('h4',key));stations.set(key,col);
   }
   stations.get(key).append(dashboardReportCard(row,person));
 }
 const grid=node('div',undefined,'basis-meldelisten');
 grid.append(...[...stations.keys()].sort((a,b)=>a.localeCompare(b,'de')).map(k=>stations.get(k)));
 const reportCard=datasetCard('Meine Meldelisten',stations.size?[grid]:[],['Meldelisten'],'Keine offenen Meldelisten für dich.');
 if(dashboardReportStatus)reportCard.insertBefore(pending(dashboardReportStatus),reportCard.children[1]);
 columns.append(datasetCard('Wichtige Informationen',information,['Informationen'],'Keine für dich relevanten Informationen.'),reportCard);
 return columns;
}

function timelineAppointments(person){
 const grid=node('div',undefined,'grid dashboard-grid profile-appointments');
 const calendar=upcomingCalendar(person).map(row=>overviewItem(row.Titel,[range(row.Anfangszeit,row.Endzeit),row.Ort,row.Kategorie],
   ()=>preview(row.Titel,[range(row.Anfangszeit,row.Endzeit),row.Ort,row.Kategorie],row.Beschreibung)));
 for(const row of tables.Vorhaben||[]){
   const plan=bwPlanungsdaten.plan(row);
   for(const {start,end,personIds} of bwPlanungsdaten.periods(row,plan)){
     if(!personIds.includes(person._id)||end.slice(0,10)<day())continue;
     const title=bwPlanungsdaten.title(row), details=[range(start,end),'Vorhaben'];
     calendar.push(overviewItem(title,details,()=>preview(title,details,plan?.name)));
   }
 }
 const training=trainingEvents(person).map(({row,title,role,table})=>{
   const room=links(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ');
   const details=[range(row.Beginn,row.Ende),role,room,row.Status];
   return overviewItem(title,details,()=>preview(title,details,row.Inhalte||row['Ergänzende Angaben'],table==='Ausbildungen'?row['ICS Datei']:row.Unterrichtsplan));
 });
 const rooms=ownRooms(person).map(row=>{
   const room=links(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ');
   const title=row.Ausbildungsbezeichnung||room||'Raumbuchung';
   const details=[range(row.Beginn,row.Ende),room,row.Status];
   const notes=text(row['Ergänzende Angaben']).split('\n').filter(line=>!line.startsWith('[Raummanagement] ')).join('\n');
   return overviewItem(title,details,()=>preview(title,details,notes));
 });
 grid.append(absenceCard(person),datasetCard('Meine nächsten Termine',calendar,['Kalender','Vorhaben']),
   datasetCard('Meine Ausbildungstermine',training,['Ausbildungen','Feinplanung','Buchungen']),
   datasetCard('Meine gebuchten Räume',rooms,['Feinplanung']));
 return grid;
}

function equipmentCard(person){
 const equipment=related('IT-Ausstattung','Verantwortlicher',person._id).map(row=>{
   const title=[row.Gerät,row['Bezeichnung/Typ']].filter(Boolean).join(' · ')||'IT-Gerät';
   const details=[row.Seriennummer,row.Raumnummer&&'Raum '+row.Raumnummer,row.Status];
   return overviewItem(title,details,()=>preview(title,[...details,row.Systemzugehörigkeit,row.Monitor,row.Telefonnummer],row.Bemerkung,[...arr(row.Übergabebelege),...arr(row.Prüfberichte)]));
 });
 return datasetCard('Meine IT-Ausstattung',equipment,['IT-Ausstattung']);
}



const taskPreferences={view:'cards',sort:'received',archive:false,filter:''};

function dashboardTaskThreads(tasks){
 const messageTime=row=>Date.parse(row._ctime)||0;
 const replies=tables.Aufgabenrueckmeldungen||[];
 const repliesById=new Map(replies.map(row=>[row._id,row]));
 const messagesByTask=new Map();
 for(const row of replies){
   for(const taskId of new Set(ids(row[messageTaskLink]))){
     if(!messagesByTask.has(taskId))messagesByTask.set(taskId,[]);
     messagesByTask.get(taskId).push(row);
   }
 }
 return tasks.map(task=>{
   const linkedHere=ids(task.Aufgabenrueckmeldungen).map(id=>repliesById.get(id))
     .filter(row=>row&&!ids(row[messageTaskLink]).length);
   const messages=[...new Map([...linkedHere,...(messagesByTask.get(task._id)||[])].map(row=>[row._id,row])).values()]
     .sort((a,b)=>messageTime(a)-messageTime(b));
   return {task,messages};
 });
}

function dashboardTaskView(profile,openTaskId){
 const me=profile._id;
 const canReceive=sourceHas(tasksPage,'eigene-aufgaben'),canSent=sourceHas(tasksPage,'ruecklaeufer');
 const receivedTask=task=>canReceive && ids(task.Für).includes(me);
 const sentTask=task=>canSent && ids(task.Ersteller).includes(me);
 const canReadReplies=!failed.includes('Aufgabenrueckmeldungen');
 const list=arr,str=text,make=node;
 const actionFilters=node('div',undefined,'task-action-filters');
 actionFilters.setAttribute('aria-label','Handlungsbedarf');
 const messageTime=row=>Date.parse(row._ctime)||0;
 const nameOf=person=>{
   const id=ids(person)[0];
   return person?.display_value||person?.displayValue||(id===me?full(profile):'Verknüpfte Person');
 };
 const displayNames=links=>list(links).map(nameOf).join(', ');
 const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const dateFormat={format:stamp=>window.basisDashboardDate(clock.format(stamp).replace(',',''))};
 function dateLabel(value){
   const input=str(value);
   const local=/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?$/.exec(input);
   if(local)return local[3]+'.'+local[2]+'.'+local[1]+(local[4] && local[4]!=='00:00'?', '+local[4]:'');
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
 function taskButton(entry,appearance){
   const {task}=entry;
   const button=make('button');
   button.type='button';
   button.className=appearance;
   const title=(important(task.Wichtig)?'❗ ':'')+(str(task.Titel)||'Aufgabe');
   button.append(make('strong',title));
   if(sentTask(task)){
     const progress=bwTaskProgress.progress(task,entry.messages,me);
     button.classList.toggle('task-response-new',canReadReplies && progress.fresh);
     button.append(node('small',canReadReplies ? bwTaskProgress.label(progress) : 'Rückmeldungen konnten nicht geladen werden.','task-response-badge'));
   }
   if(appearance==='task-tile'){
     if(task.Meldeschluss)button.append(make('small','Meldeschluss: '+dateLabel(task.Meldeschluss)));
     if(task.Ersteller)button.append(make('small',displayNames(task.Ersteller)));
   }
   button.addEventListener('click',()=>{
     if(sentTask(task) && canReadReplies)bwTaskProgress.markSeen(task,entry.messages,me);
     modal(str(task.Titel)||'Aufgabe',conversation(task,entry.messages));
     if(sentTask(task))renderView();
   });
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
   const priorityEntries=entries.filter(entry=>important(entry.task.Wichtig));
   const normal=entries.filter(entry=>!important(entry.task.Wichtig));
   if(priorityEntries.length){
     parent.append(make('h3','Wichtig'));
     renderBuckets(parent,priorityEntries,preferences);
   }
   if(normal.length){
     if(priorityEntries.length)parent.append(make('h3','Weitere Aufgaben'));
     renderBuckets(parent,normal,preferences);
   }
 }
 function renderActionFilters(entries,preferences){
   const now=deadlineTime(new Date().toISOString());
   const today=dayNumber(now);
   const filters=[
     ['late','Überfällig',entry=>Number.isFinite(entry.deadline)&&entry.deadline<now],
     ['today','Heute fällig',entry=>dayNumber(entry.deadline)===today],
     ...(canReadReplies?[
       ['waiting','Noch nicht zurückgemeldet',entry=>receivedTask(entry.task)&&!answeredPeople(entry.messages).has(me)],
       ...(canSent?[
         ['sent-waiting','Warte auf Rückmeldung',entry=>sentTask(entry.task)&&bwTaskProgress.progress(entry.task,entry.messages,me).waiting>0],
         ['sent-new','Neue Rückmeldungen',entry=>sentTask(entry.task)&&bwTaskProgress.progress(entry.task,entry.messages,me).fresh]
       ]:[])
     ]:[])
   ];
   const buttons=filters.map(([id,label,matches])=>{
     const button=make('button',label+' · '+entries.filter(matches).length);
     button.type='button';
     button.setAttribute('aria-pressed',String(preferences.filter===id));
     button.addEventListener('click',()=>{
       preferences.filter=preferences.filter===id?'':id;
       renderView();
       actionFilters.children[filters.findIndex(([key])=>key===id)]?.focus();
     });
     return button;
   });
   actionFilters.replaceChildren(...buttons);
   const selected=filters.find(([id])=>id===preferences.filter);
   return selected?entries.filter(selected[2]):entries;
 }
 function answeredPeople(messages){
   return new Set(messages.flatMap(row=>ids(row.Ersteller)).filter(Boolean));
 }
 function conversation(task,messages){
   const el=make('article');
   el.className='dashboard-task-details';
   if(important(task.Wichtig))el.append(make('strong','❗ Wichtig'));
   el.append(node('p',str(task.Text),'dashboard-text'));
   const facts=node('div',undefined,'task-facts');
   metadata(facts,[['Ersteller',displayNames(task.Ersteller)],['Erstellt am',dateLabel(task._ctime)]]);
   metadata(facts,[['Meldeschluss',dateLabel(task.Meldeschluss)],['Freigabe',str(task.Freigabe)],['Für',displayNames(task.Für)],
     ['Personengruppen',str(task.Personengruppen)]]);
   el.append(facts,attachmentList(task.Datei));
   if(sentTask(task)){
     const message=make('p');
     message.setAttribute('role','status');
     const action=button(task.Freigabe==='Abgeschlossen'?'Wieder öffnen':'Abschließen',async()=>{
       if(action.disabled || !sentTask(task))return;
       action.disabled=true;
       message.textContent='Aufgabenstatus wird gespeichert …';
       try{
         const updated=await bwTaskProgress.setClosure(sdk,read,task,me);
         tables.Aufgaben=tables.Aufgaben.map(row=>row._id===updated._id?updated:row);
         if($('dialog').open && message.isConnected)modal(str(updated.Titel)||'Aufgabe',conversation(updated,messages));
         if(page==='Meine Aufgaben')render();
       }catch(error){message.textContent=error.message||'Die Aufgabe konnte nicht geändert werden.';}
       finally{action.disabled=false;}
     });
     el.append(action,message);
   }
   const thread=make('section');
   thread.className='task-thread';
   thread.append(make('h4','Gemeinsamer Verlauf'));
   if(ids(task.Ersteller).includes(me)&&!failed.includes('Aufgabenrueckmeldungen')){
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
   if(failed.includes('Aufgabenrueckmeldungen'))thread.append(make('p','Rückmeldungen konnten nicht geladen werden.'));
   else if(!messages.length)thread.append(make('p','Noch keine Nachrichten.'));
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
     block.append(attachmentList(row.Datei));
     thread.append(block);
   }
   el.append(thread);
   return el;
 }

 const ownTasks=(tables.Aufgaben||[]).filter(task=>
   (receivedTask(task)||sentTask(task))&&['Veröffentlicht','Abgeschlossen'].includes(task.Freigabe));
 const entries=dashboardTaskThreads(ownTasks).map(({task,messages})=>{
   const latest=messages.filter(row=>!ids(row.Ersteller).includes(me)).at(-1);
   return {task,messages,received:Math.max(messageTime(task),latest?messageTime(latest):0),deadline:deadlineTime(task.Meldeschluss)};
 });
 const open=entries.filter(entry=>entry.task.Freigabe!=='Abgeschlossen');
 const closed=entries.filter(entry=>entry.task.Freigabe==='Abgeschlossen');
 const view=node('div',undefined,'task-layout'), main=node('div'), sidebar=node('aside',undefined,'task-side');
 const toolbar=node('div',undefined,'task-toolbar'), taskList=node('div',undefined,'task-list');
 const appearance=select([['Kacheln','cards'],['Tabelle','table']]),sort=select([['Zuletzt eingegangen','received'],['Meldeschluss','deadline']]);
 const archive=node('input');archive.type='checkbox';
 const archiveLabel=label('Archiv einblenden',archive);archiveLabel.prepend(archive);archiveLabel.className='task-check';
 appearance.value=taskPreferences.view;sort.value=taskPreferences.sort;archive.checked=taskPreferences.archive;
 appearance.addEventListener('change',()=>{taskPreferences.view=appearance.value;renderView();});
 sort.addEventListener('change',()=>{taskPreferences.sort=sort.value;renderView();});
 archive.addEventListener('change',()=>{
   taskPreferences.archive=archive.checked;
   if(archive.checked)taskPreferences.filter='';
   renderView();
 });
 toolbar.append(label('Ansicht',appearance),label('Sortieren nach',sort),archiveLabel);
 main.append(toolbar,actionFilters,taskList);
 const counts=node('div',undefined,'task-counts');
 for(const [count,title] of [[open.length,'Offene Aufgaben'],[closed.length,'Abgeschlossen']]){
   const box=node('div');box.append(node('strong',count),node('span',title));counts.append(box);
 }
 const priority=node('section',undefined,'important-panel'), priorityList=node('div',undefined,'task-important-list');
 priority.append(node('h3','Wichtige Aufgaben'),priorityList);
 sidebar.append(counts,priority);
 view.append(main,sidebar);
 function renderView(){
   const visible=renderActionFilters(open,taskPreferences);
   taskList.replaceChildren();
   if(visible.length)renderPriorityGroups(taskList,visible,taskPreferences);
   else taskList.append(node('p',taskPreferences.filter?'Keine offenen Aufgaben für diesen Filter.':'Keine offenen Aufgaben.'));
   if(taskPreferences.archive&&!taskPreferences.filter){
     const archived=node('div',undefined,'task-archive');
     archived.append(node('h3','Archiv'));
     if(closed.length)renderPriorityGroups(archived,closed,taskPreferences);
     else archived.append(node('p','Keine abgeschlossenen Aufgaben.'));
     taskList.append(archived);
   }
   const urgent=sortEntries(open.filter(entry=>important(entry.task.Wichtig)),taskPreferences.sort);
   priorityList.replaceChildren(...(urgent.length?urgent.map(entry=>taskButton(entry,'task-important-button')):[node('p','Keine offenen wichtigen Aufgaben.')]));
 }
 renderView();
 const selected=entries.find(entry=>entry.task._id===openTaskId);
 if(selected)taskButton(selected,'task-tile').click();
 return view;
}



const homeLoadOrder=['Aufgaben','Zeitstrahl','Termine','Praxis','Anfragen','Wachplan'];

function openDashboardSection(name,taskId=''){
 if(name==='Ausbildungsprofil'){personalPane='Ausbildungsprofil';name='Persönliche Daten';}
 const tab=[...$('nav').querySelectorAll('[data-page]')].find(item=>item.dataset.page===name);
 if(!tab||tab.disabled||tab.hidden)return;
 requestedTask=taskId;
 tab.click();
 if(!taskId)tab.focus();
 window.scrollTo({top:0});
}

function homeCard(title,groups,required,readEntries,empty,actions){
 let entries=[], displayError='';
 try{entries=readEntries();}
 catch(error){
   displayError='Diese Karte konnte nicht dargestellt werden: '+error.message;
   console.error('Dashboard · '+title,error);
 }
 const section=node('section',undefined,'dashboard-home-card');
 section.append(node('h3',title));
 const missing=required.filter(table=>failed.includes(table));
 if(missing.length)section.append(pending('Nicht geladen: '+missing.join(', ')+'.'));
 if(displayError)section.append(pending(displayError));
 else if(groups.some(group=>!loaded.has(group)))section.append(pending('Wird geladen …'));
 else if(!entries.length&&!missing.length)section.append(node('p',empty,'dashboard-empty'));
 if(entries.length){
   const list=node('div',undefined,'dashboard-items');
   list.append(...entries.slice(0,3));
   section.append(list);
   if(entries.length>3){
     const more=node('details',undefined,'dashboard-more');
     more.append(node('summary',(entries.length-3)+' weitere anzeigen'),...entries.slice(3));
     section.append(more);
   }
 }
 const linksBar=node('div',undefined,'dashboard-home-actions');
 for(const [label,destination] of actions){
   linksBar.append(button(label,()=>openDashboardSection(destination)));
 }
 section.append(linksBar);
 return section;
}

function homeDate(value){
 const local=appointmentTime(value);
 if(!/^\d{4}-\d{2}-\d{2}/.test(local))return local;
 return local?local.slice(8,10)+'.'+local.slice(5,7)+'.'+local.slice(0,4)+
   (local.length>10&&local.slice(11,16)!=='00:00'?' · '+local.slice(11,16)+' Uhr':''):'';
}

function homeTasks(person){
 const me=person._id;
 const receive=sourceHas(tasksPage,'eigene-aufgaben');
 const sent=sourceHas(tasksPage,'ruecklaeufer');
 const readReplies=loaded.has('Aufgaben')&&!failed.includes('Aufgabenrueckmeldungen');
 const tasks=(loaded.has('Aufgaben')?tables.Aufgaben||[]:[]).filter(task=>task.Freigabe==='Veröffentlicht'&&
   (receive&&ids(task.Für).includes(me)||sent&&ids(task.Ersteller).includes(me)));
 const actions=[];
 for(const {task,messages} of dashboardTaskThreads(tasks)){
   const mine=receive&&ids(task.Für).includes(me);
   const answered=messages.some(row=>ids(row.Ersteller).includes(me));
   const progress=sent&&ids(task.Ersteller).includes(me)&&readReplies?bwTaskProgress.progress(task,messages,me):null;
   const deadline=appointmentTime(task.Meldeschluss);
   if(mine&&(!readReplies||!answered)){
     const late=deadline&&!includesTime(task.Meldeschluss);
     const state=late?'Überfällig':deadline.slice(0,10)===day()?'Heute fällig':'Offen';
     actions.push({task,deadline,rank:late?0:state==='Heute fällig'?1:3,
       label:readReplies?state:'Rückmeldestatus unbekannt'});
   }else if(progress&&(progress.fresh||progress.total>0&&!progress.waiting)){
     actions.push({task,deadline:'',rank:2,label:progress.fresh?'Neue Rückmeldung':'Rückmeldungen vollständig'});
   }
 }
 return actions.sort((a,b)=>a.rank-b.rank||Number(important(b.task.Wichtig))-Number(important(a.task.Wichtig))||
   ascending(a.deadline||'9999',b.deadline||'9999')).map(({task,label,deadline})=>
   overviewItem(text(task.Titel)||'Aufgabe',[label,deadline&&'Meldeschluss '+homeDate(task.Meldeschluss)],
     ()=>openDashboardSection('Meine Aufgaben',task._id)));
}

function homeSchedule(person,lastDay){
 const events=[];
 const add=(start,title,details,target,show)=>{
   if(!start||dateKey(appointmentTime(start))>lastDay)return;
   events.push({start:appointmentTime(start),item:overviewItem(title,[homeDate(start),...details],
     show||(()=>openDashboardSection(target)))});
 };
 for(const row of tables.Vorhaben||[]){
   const plan=bwPlanungsdaten.plan(row);
   for(const {start,end,personIds} of bwPlanungsdaten.periods(row,plan)){
     if(!personIds.includes(person._id)||end.slice(0,10)<day())continue;
     add(start,row.Bezeichnung,['Vorhaben',plan?.name],'Mein Zeitstrahl',
       ()=>preview(row.Bezeichnung,[range(start,end),'Vorhaben'],plan?.name));
   }
 }
 for(const row of tables.Kalender?upcomingCalendar(person):[]){
   add(row.Anfangszeit,row.Titel,[row.Ort,row.Kategorie],'Mein Zeitstrahl',
     ()=>preview(row.Titel,[range(row.Anfangszeit,row.Endzeit),row.Ort,row.Kategorie],row.Beschreibung));
 }
 for(const {row,title,role,table} of loaded.has('Praxis')&&loaded.has('Zeitstrahl')?trainingEvents(person):[]){
   const room=links(row.Raum,'Räume','Eindeutiger Name der Ressource').join(', ');
   const status=[role,room,row.Status];
   add(row.Beginn,title,status,'Mein Zeitstrahl',
     ()=>preview(title,[range(row.Beginn,row.Ende),...status],row.Inhalte||row['Ergänzende Angaben'],
       table==='Ausbildungen'?row['ICS Datei']:row.Unterrichtsplan));
 }
 if(loaded.has('Wachplan')&&openDutyData&&canOpenWatchDuties()){
   for(const row of bwWachplan.services(openDutyData.rows)){
     const start=bwWachplan.day(row.Datum);
     if(start>=day()&&bwWachplan.personIds(row).includes(person._id)){
       add(start,watchDutyKind(row),['Wachdienst'],'Wachdienste');
     }
   }
 }
 return events.sort((a,b)=>ascending(a.start,b.start)).map(event=>event.item);
}

function dashboardHome(person){
 const grid=node('div',undefined,'dashboard-home');
 const tasksVisible=canSeeDashboardTasks(), watchVisible=canOpenWatchDuties();
 const scheduleNav=[['Zum Zeitstrahl','Mein Zeitstrahl']];
 if(watchVisible)scheduleNav.push(['Zu Wachdiensten','Wachdienste']);
 const schedule=homeCard('Meine nächsten 14 Tage',['Zeitstrahl','Termine','Praxis',...(watchVisible?['Wachplan']:[])],
   ['Kalender','Ausbildungen','Feinplanung','Buchungen','Räume'],()=>homeSchedule(person,addDay(day(),13)),
   watchVisible&&openDutyError?'Keine übrigen Termine in diesem Zeitraum.':'Keine Termine in diesem Zeitraum.',scheduleNav);
 if(watchVisible&&openDutyError)schedule.insertBefore(pending('Wachdienste konnten nicht geladen werden.'),schedule.children[1]);
 if(tasksVisible)grid.append(homeCard('Mein Handlungsbedarf',['Aufgaben'],['Aufgaben','Aufgabenrueckmeldungen'],
   ()=>homeTasks(person),'Aktuell ist keine Aktion erforderlich.',[['Zu meinen Aufgaben','Meine Aufgaben']]));
 const problem=failed.includes('Vorhaben')?'Vorhaben nicht geladen. Tabellenfreigabe und Verbindung prüfen.':!loaded.has('Termine')?'Vorhaben werden geladen …':'';
 bwPlanungsdaten.diagnose(schedule,problem?null:tables.Vorhaben,person._id,day(),addDay(day(),13),problem);
 grid.append(schedule);
 grid.append(homeCard('Meine gebuchten Räume',['Zeitstrahl','Termine'],['Feinplanung','Räume'],()=>
   (loaded.has('Zeitstrahl')||tables.Feinplanung?ownRooms(person):[]).filter(row=>includesTime(row.Beginn,row.Ende)).map(row=>{
     const room=links(row.Raum,'Räume','Eindeutiger Name der Ressource').join(' · ');
     const title=row.Ausbildungsbezeichnung||room||'Raumbuchung';
     const details=[range(row.Beginn,row.Ende),room];
     const notes=text(row['Ergänzende Angaben']).split('\n').filter(line=>!line.startsWith('[Raummanagement] ')).join('\n');
     return overviewItem(title,details,()=>preview(title,details,notes));
   }), 'Keine bevorstehenden Raumbuchungen.',[['Zu Terminen und Räumen','Mein Zeitstrahl']]));
 grid.append(homeCard('Meine offenen Anfragen',['Anfragen','Zeitstrahl','Termine'],['Anfragen_Ausbildungen','Feinplanung','Buchungen','Räume'],()=>{
   const enquiries=(tables.Anfragen_Ausbildungen?trainingRequests(person):[]).filter(row=>!row.Status||['Neu','Genehmigt'].includes(row.Status)).map(row=>
     overviewItem(trainingRequestTitle(row),['Ausbildung',row.Status==='Genehmigt'?'Genehmigt · Übernahme ausstehend':'Bearbeitung ausstehend'],
       ()=>openDashboardSection('Anfragen')));
   enquiries.push(...(tables.Feinplanung?roomRequests(person):[]).filter(row=>row.Status==='Neu').map(row=>
     overviewItem(roomRequestTitle(row),['Raumanfrage',homeDate(row.Beginn),'Bearbeitung ausstehend'],()=>openDashboardSection('Anfragen'))));
   return enquiries;
 }, 'Keine offenen Anfragen.',[['Zu meinen Anfragen','Anfragen']]));

 return grid;
}
