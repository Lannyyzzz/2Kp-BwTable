'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const access=globalThis.bwAccess, api=globalThis.bwWachplan;
 const sdk=new HTMLPageSDK();
 const content=$('wach-content'),status=$('wach-status'),dialog=$('wach-dialog');
 const can=code=>access.has(code);
 const writer=code=>!access.guest && !!access.personId && can(code);
 const canEdit=()=>writer('wachdienst-zuweisen')||writer('wachdienst-aendern');
 const node=(tag,text,cls)=>{
   const element=document.createElement(tag);
   if(text!==undefined)element.textContent=text;
   if(cls)element.className=cls;
   return element;
 };
 const button=(text,action,cls)=>{
   const element=node('button',text,cls);
   element.type='button';
   element.addEventListener('click',action);
   return element;
 };
 const field=(title,input,cls)=>{
   const label=node('label',undefined,cls);
   label.append(textNode(title),input);
   return label;
 };
 const textNode=text=>document.createTextNode(text);
 const option=(text,val)=>new Option(text,val);
 const weekdays=['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
 const tabs=[
   ['start','Startseite',()=>can('wachplan-ansehen')||canEdit()],
   ['bedarf','Bedarf planen',()=>can('wachbedarf-ansehen')||writer('wachbedarf-anlegen')||writer('wachbedarf-entfernen')],
   ['antraege','Anträge',()=>can('wachantraege-ansehen')||writer('wachantraege-entscheiden')],
   ['export','Export',()=>!access.guest && (can('wachbedarf-ansehen')||writer('wachbedarf-anlegen')||writer('wachbedarf-entfernen'))]
 ];
 let current=tabs.find(([, ,allowed])=>allowed())?.[0], busy=false, people=new Map(), peopleError='';
 let state={rows:[],requestsAvailable:false}, statusFilter='Offen';
 const personName=id=>people.get(id)?.full||'Verknüpfte Person';
 const shortPersonName=id=>people.get(id)?.short||'Verknüpfte Person';
 const assigned=(slot,display=personName)=>api.personIds(slot).map(display).join(', ');
 const dateOf=row=>api.day(row.Datum);
 const opens=()=>api.groupedDays(api.services(state.rows));
 function setBusy(value){
   busy=value;
   $('wach-refresh').disabled=value;
   content.inert=value;
   $('wach-nav').inert=value;
   $('wach-dialog-content').inert=value;
 }
 function describe(error){
   return error?.response?.status===403?'BwTable verweigert den Zugriff. Bitte Tabellen- und Spaltenfreigaben prüfen.':
     error?.message||'BwTable-Anfrage fehlgeschlagen.';
 }
 async function refresh(){
   state=await api.read(sdk);
   render();
 }
 async function run(action){
   if(busy)return;
   setBusy(true);
   status.textContent='Wird verarbeitet …';
   try{
     const message=await action();
     await refresh();
     status.textContent=message||'Gespeichert.';
   }catch(error){
     const message=describe(error);
     try{await refresh();}catch{}
     status.textContent=message;
   }finally{setBusy(false);}
 }
 async function loadPersonnel(){
   const list=new Map();
   for(let start=0;;){
     const {data}=await sdk.listRows({tableName:'2Kp Personal',start,limit:100});
     if(!Array.isArray(data?.results))throw Error('Das Personal konnte nicht geladen werden.');
     const rank=data.metadata?.find?.(c=>c.name==='DGrad');
     const ranks=new Map((rank?.data?.options??rank?.options??[]).map(o=>[String(o.id),o.name]));
     for(const row of data.results){
       const unit=data.metadata?.find?.(c=>c.name==='Teileinheit');
       const raw=row.Teileinheit??row[unit?.key||'fJfe'];
       const label=raw?.name??(unit?.data?.options??unit?.options??[]).find(o=>String(o.id)===String(raw?.id??raw))?.name??raw;
       const value=row.DGrad??row[rank?.key||'5VXY'];
       const rankName=ranks.get(String(value?.id??value))??value?.name??(/^[0-9]+$/.test(String(value))?'':value);
       const given=row.Vorname??row.j3t1,surname=row.Name??row['0000'];
       list.set(row._id,{excluded:/^(dze|extern)$/i.test(String(label).trim()),
         full:[rankName,given,surname].filter(Boolean).join(' '),
         short:[rankName,surname].filter(Boolean).join(' '),
         rank:rankName??'', surname:surname??'', given:given??'', number:row.PersNr??row.K1G0??''
       });
     }
     if(data.results.length<100)break;
     start+=data.results.length;
   }
   return list;
 }
 function summary(date,slots){
   const showKind=(kind,label)=>{
     const entries=slots.filter(row=>row.Art===kind);
     const block=node('span',undefined,'wach-card-duty');
     block.append(node('b',label+':'),node('span',entries.map(row=>assigned(row,shortPersonName)||'Offen').join(', ')||'Nicht benötigt'));
     return block;
   };
   const personnel=slots.filter(row=>row.Art==='Wachmannschaft');
   const filled=personnel.filter(slot=>api.personIds(slot).length===1).length;
   const complete=slots.every(slot=>api.personIds(slot).length===1);
   const partial=!complete&&slots.some(slot=>api.personIds(slot).length>0);
   const className='wach-card'+(complete?' complete':partial?' partial':'');
   const card=canEdit()?button('',()=>showDay(date),className):node('article',undefined,className);
   card.append(node('strong',api.dateLabel(date)),showKind('OVWA','OVWA'),showKind('KvD','KVD'));
   card.append(node('small',personnel.length?'Weitere Wachmannschaft · '+filled+'/'+personnel.length+' besetzt':'Keine weitere Wachmannschaft',
     personnel.length?'wach-card-footer':'wach-card-footer wach-card-note'));
   return card;
 }
 function groupedWeeks(days){
   const weeks=new Map();
   for(const [date,slots] of days){
     const start=api.monday(date);
     if(!weeks.has(start))weeks.set(start,[]);
     weeks.get(start).push([date,slots]);
   }
   return weeks;
 }
 function renderStart(){
   content.append(node('h2','Wachplan'));
   const days=opens();
   if(!days.size){content.append(node('p','Keine geplanten Dienste.'));return;}
   const weeks=groupedWeeks(days);
   for(const [start,items] of weeks){
     const section=node('section',undefined,'wach-week');
     const scroll=node('div',undefined,'wach-week-scroll');
     scroll.tabIndex=0;
     scroll.setAttribute('aria-label',api.weekLabel(start));
     const grid=node('div',undefined,'wach-week-grid');
     for(const label of weekdays)grid.append(node('strong',label));
     for(const [date,slots] of items){
       const card=summary(date,slots);
       card.style.gridColumn=String(api.weekday(date)+1);
       card.style.gridRow='2';
       grid.append(card);
     }
     scroll.append(grid);
     section.append(node('h3',api.weekLabel(start)),scroll);
     content.append(section);
   }
 }
 function renderNeed(){
   content.append(node('h2','Bedarf planen'));
   if(writer('wachbedarf-anlegen')){
     const form=node('form',undefined,'wach-form');
     const mode=node('select');
     mode.append(option('Einzelner Tag','day'),option('Ganze Kalenderwoche','week'));
     const date=node('input');date.type='date';date.required=true;date.value=api.today();
     const checks={},counts=node('div',undefined,'wach-fields');
     for(const kind of api.kinds){
       const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=kind!=='Wachmannschaft';
       checks[kind]=checkbox;
       counts.append(field(kind,checkbox,'check'));
     }
     const number=node('input');number.type='number';number.min='1';number.max='50';number.value='1';
     const countField=field('Plätze Wachmannschaft',number);countField.hidden=true;number.disabled=true;
     checks.Wachmannschaft.onchange=()=>{countField.hidden=!checks.Wachmannschaft.checked;number.disabled=countField.hidden;};
     const hint=node('small');
     const weekFields=node('div',undefined,'wach-fields');
     const year=node('input');year.type='number';year.min='1000';year.max='9998';year.step='1';
     const week=node('select');
     weekFields.append(field('KW-Jahr',year),field('Kalenderwoche',week));
     const firstWeek=y=>api.monday(y+'-01-04');
     const weekStart=()=>{
       if(!year.checkValidity()||!year.value||!week.value)return '';
       return api.addDays(firstWeek(year.value),7*(Number(week.value)-1));
     };
     const fillWeeks=value=>{
       if(!year.checkValidity()||!year.value){week.replaceChildren();return;}
       const count=Math.round((Date.parse(firstWeek(Number(year.value)+1))-Date.parse(firstWeek(year.value)))/604800000);
       week.replaceChildren(...Array.from({length:count},(_,i)=>option('KW '+(i+1),String(i+1))));
       week.value=String(Math.max(1,Math.min(count,Number(value)||1)));
     };
     const readDate=()=>{
       if(!api.validDay(date.value))return;
       const start=api.monday(date.value);
       year.value=api.addDays(start,3).slice(0,4);
       fillWeeks(1+Math.round((Date.parse(start)-Date.parse(firstWeek(year.value)))/604800000));
     };
     const updateHint=()=>{
       const daily=mode.value==='day';
       weekFields.hidden=daily;year.disabled=daily;week.disabled=daily;
       const start=daily?'':weekStart();
       hint.textContent=start?api.weekLabel(start)+' · '+api.dateLabel(start)+' bis '+api.dateLabel(api.addDays(start,6)):'';
     };
     const pickWeek=()=>{
       const start=weekStart();
       if(start)date.value=start;
       updateHint();
     };
     mode.onchange=()=>{readDate();updateHint();};
     date.addEventListener('input',()=>{readDate();updateHint();});
     year.onchange=()=>{fillWeeks(week.value);pickWeek();};
     week.onchange=pickWeek;
     const fields=node('div',undefined,'wach-fields');
     fields.append(field('Zeitraum',mode),field('Datum',date));
     form.append(fields,weekFields,hint,counts,countField,node('button','Bedarf speichern'));
     readDate();updateHint();
     form.addEventListener('submit',event=>{
       event.preventDefault();
       const value=date.value;
       if(!api.validDay(value))return;
       const start=mode.value==='week'?weekStart():'';
       if(mode.value==='week'&&!start){status.textContent='Bitte eine gültige Kalenderwoche auswählen.';return;}
       const dates=start?weekdays.map((_,i)=>api.addDays(start,i)):[value];
       const requested=Object.fromEntries(api.kinds.map(kind=>[kind,checks[kind].checked?(kind==='Wachmannschaft'?Number(number.value):1):0]));
       if(!Object.values(requested).some(Boolean)){status.textContent='Bitte mindestens eine Dienstart auswählen.';return;}
       void run(async()=>{
         const count=await api.createNeed(sdk,dates,requested);
         return count?count+' Dienstplätze ergänzt.':'Alle ausgewählten Plätze waren bereits vorhanden.';
       });
     });
     content.append(form);
   }
   content.append(node('h3','Geplante Tage und Dienste'));
   const days=opens();
   if(!days.size){content.append(node('p','Keine Dienstplätze vorhanden.'));return;}
   for(const [start,weekDays] of groupedWeeks(days)){
     const section=node('section',undefined,'wach-need-week');
     const grid=node('div',undefined,'wach-need-grid');
     for(const [date,slots] of weekDays){
       const card=node('article',undefined,'wach-need-card');
       card.append(node('h5',api.dateLabel(date)));
       for(const slot of slots){
         const row=node('div',undefined,'wach-row');
         row.append(node('span',slot.Art+' · '+(assigned(slot,shortPersonName)||'Offen')));
         if(writer('wachbedarf-entfernen'))row.append(button('Entfernen',()=>{
           if(window.confirm(slot.Art+' am '+api.dateLabel(date)+' aus dem Wachplan entfernen?'))void run(()=>api.cancelNeed(sdk,slot._id));
         }));
         card.append(row);
       }
       grid.append(card);
     }
     section.append(node('h4',api.weekLabel(start)),grid);
     content.append(section);
   }
 }
 function canChange(slot){
   return api.personIds(slot).length?writer('wachdienst-aendern'):writer('wachdienst-zuweisen');
 }
 function drawAssignment(date){
   const target=$('wach-dialog-content');
   const actions=$('wach-dialog-actions');
   const message=$('wach-dialog-status');
   target.replaceChildren();
   actions.replaceChildren();
   const slots=opens().get(date)||[];
   if(!slots.length)target.append(node('p','Für diesen Tag sind keine Dienste geplant.'));
   if(peopleError)target.append(node('p',peopleError));
   const changes=[];
   const peopleOptions=[...people.keys()].filter(id=>!people.get(id).excluded).map(id=>[id,personName(id)]).sort((a,b)=>a[1].localeCompare(b[1],'de'));
   const normalize=value=>value.trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
   const save=button('Speichern',()=>void saveDay());
   const close=button('Schließen',()=>dialog.close());
   const updateSave=()=>{
     save.disabled=busy||!changes.some(edit=>edit.input.value.trim()||edit.touched&&edit.ids.join()!==edit.chosen);
     close.disabled=busy;
   };
   for(const slot of slots){
     const row=node('section',undefined,'wach-dialog-row');
     const ids=api.personIds(slot);
     row.append(node('strong',slot.Art==='KvD'?'KVD':slot.Art));
     if(!canChange(slot)){row.append(node('p',assigned(slot)||'Offen'));target.append(row);continue;}
     const input=node('input');input.type='search';input.autocomplete='off';
     input.placeholder='Name oder Dienstgrad eingeben';
     const edit={slot,ids,input,chosen:ids[0]||'',touched:false};
     changes.push(edit);
     const selected=node('div',undefined,'wach-actions wach-selection');
     const results=node('div',undefined,'wach-search-results');
     const hint=node('small');hint.setAttribute('role','status');
     function renderMatch(){
       const query=normalize(input.value);
       const matches=query?peopleOptions.filter(([id,name])=>id!==edit.chosen&&query.split(' ').every(word=>normalize(name).includes(word)))
         .sort((a,b)=>Number(normalize(b[1])===query)-Number(normalize(a[1])===query)
           || Number(normalize(b[1]).startsWith(query))-Number(normalize(a[1]).startsWith(query))):[];
       const first=matches[0];
       const ambiguous=first&&matches.some(([id,name])=>id!==first[0]&&normalize(name)===normalize(first[1]));
       results.replaceChildren(...matches.map(([id,name])=>button(name,()=>choose(id))));
       hint.textContent=ambiguous?'Bitte die Person in der Trefferliste auswählen.':
         first?first[1]+' · Tab zum Auswählen':query?'Keine passende Person.':'';
       selected.replaceChildren(node('span',!edit.touched&&edit.ids.length>1?edit.ids.map(personName).join(', '):edit.chosen?personName(edit.chosen):'Offen'));
       if(edit.chosen){
         const clear=button('Auswahl entfernen',()=>choose(''));
         clear.setAttribute('aria-label',personName(edit.chosen)+' entfernen');
         selected.append(clear);
       }
       updateSave();
       return ambiguous?null:first;
     }
     function choose(id){
       edit.chosen=id;edit.touched=true;input.value='';renderMatch();input.focus();
     }
     input.addEventListener('input',renderMatch);
     input.addEventListener('keydown',event=>{
       if(!['Tab','Enter'].includes(event.key)||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
       const match=renderMatch();
       if(match){event.preventDefault();choose(match[0]);}
     });
     row.append(selected,field('Person suchen',input),hint,results);
     target.append(row);
     renderMatch();
   }
   actions.append(save,close);
   updateSave();
   async function saveDay(){
     if(busy)return;
     const unconfirmed=changes.find(edit=>edit.input.value.trim());
     if(unconfirmed){message.textContent='Bitte die gesuchte Person auswählen oder den Suchtext löschen.';unconfirmed.input.focus();return;}
     const pending=changes.filter(edit=>edit.touched&&edit.ids.join()!==edit.chosen);
     if(!pending.length)return;
     setBusy(true);updateSave();
     message.textContent='Besetzung wird gespeichert …';
     let saved=0,complete=false;
     try{
       for(const edit of pending){
         if(!canChange(edit.slot))throw Error('Die Freigabe zum Speichern fehlt.');
         await api.assign(sdk,edit.slot._id,edit.chosen,'Eingetragen',edit.ids);
         edit.ids=edit.chosen?[edit.chosen]:[];
         saved++;
       }
       await refresh();
       complete=true;
       message.textContent=saved===1?'Ein Dienstplatz gespeichert.':saved+' Dienstplätze gespeichert.';
     }catch(error){
       try{await refresh();}catch{}
       message.textContent=(saved?saved+' Dienstplätze gespeichert. ':'')+describe(error);
     }finally{
       setBusy(false);
       if(complete)drawAssignment(date);
       else updateSave();
     }
   }
 }
 function showDay(date){
   $('wach-dialog-title').textContent='Besetzung am '+api.dateLabel(date);
   $('wach-dialog-status').textContent='';
   drawAssignment(date);
   dialog.showModal();
 }
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 function renderRequests(){
   content.append(node('h2','Anträge'));
   if(!state.requestsAvailable){content.append(node('p','Bitte Dienstbezug und Antragsstatus in Wachplan zum Anzeigen freigeben.'));return;}
   const filters=node('select');
   for(const label of ['Offen','Genehmigt','Abgelehnt','Zurückgezogen','Alle'])filters.append(option(label,label));
   filters.value=statusFilter;
   filters.onchange=()=>{statusFilter=filters.value;render();};
   content.append(field('Antragsstatus',filters));
   const slots=new Map(api.services(state.rows).map(row=>[row._id,row]));
   const list=node('div',undefined,'wach-rows');
   for(const row of api.requests(state.rows).filter(row=>statusFilter==='Alle'||row.Antragsstatus===statusFilter)){
     const slot=slots.get(row.Dienstbezug),line=node('div',undefined,'wach-row');
     line.append(node('span',[api.dateLabel(dateOf(row)),row.Art,assigned(row),row.Antragsstatus,
       !slot?'Dienstplatz entfernt':assigned(slot)?'Besetzt: '+assigned(slot):'Dienstplatz offen'].filter(Boolean).join(' · ')));
     if(row.Antragsstatus==='Offen'&&writer('wachantraege-entscheiden')){
       const actions=node('div',undefined,'wach-actions');
       const approve=button('Genehmigen',()=>void run(()=>api.decide(sdk,row._id,'Genehmigt')));
       approve.disabled=!slot||dateOf(slot)<api.today()||
         Boolean(api.personIds(slot).length && api.personIds(slot).join()!==api.personIds(row).join());
       actions.append(approve,button('Ablehnen',()=>void run(()=>api.decide(sdk,row._id,'Abgelehnt'))));
       line.append(actions);
     }
     if(row.Antragsstatus==='Genehmigt' && writer('wachantraege-entscheiden') &&
       api.requests(state.rows).some(other=>other.Dienstbezug===row.Dienstbezug && other.Antragsstatus==='Offen' &&
         !api.personIds(other).some(id=>api.personIds(row).includes(id)))){
       line.append(button('Weitere Anträge ablehnen',()=>void run(()=>api.decide(sdk,row._id,'Genehmigt'))));
     }
     list.append(line);
   }
   if(!list.children.length)list.append(node('p','Keine Anträge für diesen Status.'));
   content.append(list);
 }
 const exportHeaders=['Datum','Wochentag','Dienstgrad','Name','Vorname','Personalnummer','Dienstart'];
 const exportColumns=new Set(exportHeaders.map((_,index)=>index));
 function exportRows(){
   return [...api.groupedDays(api.services(state.rows))].map(([date,slots])=>slots.flatMap(slot=>{
     const peopleIds=api.personIds(slot);
     return (peopleIds.length ? peopleIds : [null]).map(id=>{
       const person=people.get(id);
       const label=slot.Art==='KvD'?'KVD':slot.Art;
       return [api.dateLabel(date),weekdays[api.weekday(date)],person?.rank??'',
         person?.surname??(id?'Verknüpfte Person':''),person?.given??'',person?.number??'',label];
     });
   }));
 }
 function copyExport(text){
   if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(text).catch(()=>copyFallback(text));
   return copyFallback(text);
 }
 async function copyFallback(text){
   const buffer=node('textarea');
   buffer.value=text;
   buffer.style.position='fixed';
   buffer.style.insetInlineStart='-9999px';
   document.body.append(buffer);
   const active=document.activeElement;
   buffer.select();
   try{
     if(!document.execCommand('copy'))throw Error('Kopieren ist in diesem BwTable-Fenster nicht möglich.');
   }finally{
     buffer.remove();
     active?.focus();
   }
 }
 function renderExport(){
   const heading=node('h2','Export'), controls=node('div',undefined,'wach-export-controls');
   const chooser=node('fieldset'), grid=node('div',undefined,'wach-export-table');
   const message=node('p','');message.setAttribute('role','status');
   chooser.append(node('legend','Spalten anzeigen'));
   const fields=exportHeaders.map((title,index)=>{
     const input=node('input');input.type='checkbox';input.checked=exportColumns.has(index);
     input.addEventListener('change',()=>{
       if(input.checked)exportColumns.add(index);
       else exportColumns.delete(index);
       draw();
     });
     chooser.append(field(title,input));
     return input;
   });
   const filtered=row=>row.filter((_,index)=>exportColumns.has(index));
   const days=exportRows();
   const printable=button('PDF drucken',()=>{
     document.body.classList.add('wach-export-print');
     try{window.print();}finally{document.body.classList.remove('wach-export-print');}
   });
   const excel=button('Excel herunterladen',()=>{
     const groups=days.map(day=>day.map(filtered));
     const starts=new Set();
     let row=2;
     for(const [index,group] of groups.entries()){
       if(index)starts.add(row);
       row+=group.length;
     }
     const book=bwWachWorkbook([filtered(exportHeaders),...groups.flat()],starts);
     const url=URL.createObjectURL(book),link=node('a');
     link.href=url;link.download='Wachplan-'+api.today()+'.xlsx';
     document.body.append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(url),1000);
   });
   const copy=button('Für Excel kopieren',async()=>{
     const safe=value=>{
       const text=String(value??'').replace(/[\t\r\n]+/g,' ');
       return /^\s*[=+@-]/.test(text) ? "'"+text : text;
     };
     const line=row=>filtered(row).map(safe).join('\t');
     try{
       await copyExport(line(exportHeaders)+'\n'+days.map(day=>day.map(line).join('\n')).join('\n\n'));
       message.textContent='Wachplan für Excel kopiert.';
     }catch(error){message.textContent=describe(error);}
   });
   const actions=node('div',undefined,'wach-actions');
   actions.append(printable,excel,copy);
   controls.append(chooser,actions,message);
   content.append(heading,controls,grid);
   function draw(){
     for(const [index,input] of fields.entries())input.disabled=exportColumns.size===1 && exportColumns.has(index);
     for(const button of [printable,excel,copy])button.disabled=!days.length;
     if(!days.length){grid.replaceChildren(node('p','Keine geplanten Dienste.'));return;}
     const table=node('table'), title=table.createCaption();
     title.textContent='Geplante Wachdienste';
     const header=table.createTHead().insertRow();
     for(const label of filtered(exportHeaders)){
       const cell=node('th',label);cell.scope='col';header.append(cell);
     }
     for(const day of days){
       const body=table.createTBody();
       for(const values of day){
         const row=body.insertRow();
         for(const value of filtered(values))row.insertCell().textContent=value;
       }
     }
     grid.replaceChildren(table);
   }
   draw();
 }
 function render(){
   const nav=$('wach-nav');
   nav.replaceChildren();
   for(const [key,label,allowed] of tabs){
     if(!allowed())continue;
     const tab=button(label,()=>{current=key;render();});
     if(key===current)tab.setAttribute('aria-current','page');
     nav.append(tab);
   }
   content.replaceChildren();
   if(current==='start')renderStart();
   else if(current==='bedarf')renderNeed();
   else if(current==='antraege')renderRequests();
   else if(current==='export')renderExport();
   else content.append(node('p','Für dieses Konto ist kein Wachplan-Bereich freigegeben.'));
 }
 $('wach-refresh').addEventListener('click',()=>void run(async()=>{
   try{people=await loadPersonnel();peopleError='';}catch(error){peopleError=describe(error);}
   return peopleError||'Wachplan aktualisiert.';
 }));
 (async()=>{
   setBusy(true);
   status.textContent='Wachplan wird geladen …';
   try{
     await sdk.init();
     try{people=await loadPersonnel();}catch(error){peopleError=describe(error);}
     await refresh();
     status.textContent=peopleError;
   }catch(error){status.textContent=describe(error);}
   finally{setBusy(false);}
 })();
})();
