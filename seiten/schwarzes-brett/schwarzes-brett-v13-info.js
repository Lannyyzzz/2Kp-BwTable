'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const a=globalThis.bwAccess,tableName='Informationen';
  const bookingTable='Meldelisten';
  const categories={"termine": "Termine", "vorhaben": "Vorhaben", "befehle": "Befehle"};
  const notice=$('info-notice');
  const personTable='2Kp Personal';
  const canPost=a.has('brett-erstellen') && !a.guest && !!a.personId;
  const canUseEntry=a.has('eintragung') && ['brett-erstellen','personen-zuweisen'].some(a.has);
  const canCreateLegacyList=a.has('eintragung') && a.has('meldeliste-erstellen');
  const canRemove=canUseEntry && !a.guest && !!a.personId;
  const canRemoveSelf=()=>a.has('melden-bei') && a.has('meldeliste-selbst-austragen') && !a.guest && !!a.personId;
  let removing=false;
  const canEditPost=a.has('beitrag-bearbeiten') && !a.guest && !!a.personId;
  const canDeletePost=a.has('beitrag-loeschen') && !a.guest && !!a.personId;
  const canDeleteList=a.has('meldeliste-loeschen') && !a.guest && !!a.personId;
  const canCorrect=canRemove || canDeleteList || a.has('korrektur-aenderung') && (canEditPost || canDeletePost);
  let correcting=false, editingPost;

  const array=x=>Array.isArray(x)?x:x==null || x===''?[]:[x];
  const id=x=>typeof x==='object' && x!==null?x.row_id ?? x._id ?? x.id:x;
  const ids=x=>array(x).map(id).filter(Boolean);
  const equal=(x,y)=>String(x??'').trim().toLocaleLowerCase('de')===String(y??'').trim().toLocaleLowerCase('de');
  const groups=x=>String(x?.text ?? x ?? '').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
  const label=p=>[p?.DGrad,p?.Vorname,p?.Name].filter(Boolean).join(' ');
  const errorText=e=>e?.response?.status===403?'BwTable verweigert den Tabellenzugriff (HTTP 403).':e?.message || 'BwTable-Anfrage fehlgeschlagen.';
  const node=(tag,text)=>{
    const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;
  };
  const informationColumns=[{"name": "Titel", "key": "0000", "type": "text", "options": []}, {"name": "Art", "key": "HgnN", "type": "single-select", "options": [{"id": "463726", "name": "Schwarzes Brett"}, {"id": "432759", "name": "Termine"}, {"id": "713395", "name": "Vorhaben"}, {"id": "979340", "name": "Befehle"}, {"id": "985851", "name": "Meldung"}]}, {"name": "Status", "key": "DMNK", "type": "text", "options": []}, {"name": "Text", "key": "0fb4", "type": "text", "options": []}, {"name": "Autor", "key": "k0Mt", "type": "text", "options": []}, {"name": "Personengruppen", "key": "EVWI", "type": "text", "options": []}, {"name": "Datum", "key": "Pj2m", "type": "date", "options": []}, {"name": "Personen", "key": "B098", "type": "link", "options": []}, {"name": "Melden bei", "key": "05kn", "type": "link", "options": []}, {"name": "Meldepflichtige", "key": "rYlF", "type": "link", "options": []}];
  // Column keys from the current Ausbildungsübersicht export. They decode only
  // values the SDK actually returns when its metadata is partial.
  const bookingColumns=[
    {name:'Listenname',key:'0000'},
    {name:'Meldestelle',key:'DIc1',options:[{"id": "177788", "name": "PersFw"}, {"id": "166773", "name": "GeZi"}, {"id": "347685", "name": "KEO"}, {"id": "697158", "name": "KpChef"}, {"id": "376258", "name": "KTF"}, {"id": "312422", "name": "MatBew"}, {"id": "644799", "name": "KpFw"}, {"id": "24743", "name": "ARAA"}]},
    {name:'Meldepflichtige',key:'hGe0'},
    {name:'Hinweis',key:'3Rxm'},
    {name:'Melden bis',key:'cFcI'},
    {name:'Datum',key:'Ibpp'},
    {name:'Autor',key:'78dL',type:'text'}
  ];
  const tableColumns=new Map();
  let visibleInformationColumns, bookingRows=[], bookingError='';
  let sdk,people=new Map(),reports=[],own,lastTab='';
  async function read(table){
    const records=[];
    const schema=table===bookingTable?bookingColumns:table===tableName?informationColumns:table===personTable?
      [{name:'Name',key:'0000'},{name:'Vorname',key:'j3t1'},{name:'DGrad',key:'5VXY'}]:[];
    const columns=new Map(schema.map(column=>[column.name,column]));
    const visible=new Map();
    for(let start=0;;){
      const {data}=await sdk.listRows({tableName:table,start,limit:100});
      if(!Array.isArray(data?.results))throw Error('Ungültige Antwort für '+table+'.');
      for(const field of Array.isArray(data.metadata)?data.metadata:[]){
        const name=field?.name?.trim();
        if(!name)continue;
        const column={...columns.get(name),...field,name};
        visible.set(name,column);
        columns.set(name,column);
      }
      for(const raw of data.results){
        const row={...raw};
        for(const [name,column] of columns){
          const value=raw[name] ?? raw[column.key];
          const options=column.data?.options ?? column.options ?? [];
          const decode=x=>{
            if(!Array.isArray(options) || !options.length)return x;
            const key=x?.id ?? x;
            return options.find(o=>String(o.id)===String(key))?.name ?? x?.name ?? x;
          };
          row[name]=Array.isArray(value)?value.map(decode):decode(value);
        }
        if(table===bookingTable)row.Hinweis=row.Begründung ?? row.Hinweis;
        records.push(row);
      }
      if(data.results.length<100){
        tableColumns.set(table,visible);
        if(table===tableName)visibleInformationColumns=visible;
        return records;
      }
      start+=data.results.length;
    }
  }
  function personLabel(value){
    return array(value).map(item=>label(people.get(id(item))) || item?.display_value || item?.name || 'Verknüpfte Person').join(', ');
  }
  function relevant(row){
    if(!a.personId)return false;
    return ids(row.Personen).includes(a.personId) || groups(row.Personengruppen).some(group=>{
      if(equal(group,'Alle'))return true;
      const split=group.indexOf(':');
      if(split<0)return false;
      const field=group.slice(0,split),value=group.slice(split+1);
      return ['Teileinheit','Einheit','DG_Grp','Fachbereich'].includes(field) && array(own?.[field]).some(x=>equal(x,value));
    });
  }
  function isImportant(row){
    return row.Wichtig===true || row.Wichtig===1 || row.Wichtig==='true' || row.Wichtig==='1';
  }
  const textValue=value=>String(value?.text ?? value?.name ?? value ?? '').trim();
  const bookingKey=row=>JSON.stringify([textValue(row.Meldestelle),textValue(row.Listenname)]);
  const bookingLabel=row=>textValue(row.Listenname)+' · '+textValue(row.Meldestelle);
  const ownBooking=row=>!!a.personId && ids(row.Meldepflichtige).includes(a.personId);
  const isBooking=row=>!!textValue(row?.Meldestelle) && !!textValue(row?.Listenname);
  const dateValue=value=>String(value ?? '').slice(0,10);
  const displayDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('.'):value || '—';
  function bookingCreatedDate(row){
    const created=new Date(row._ctime ?? NaN);
    return displayDate(Number.isFinite(created.getTime()) ? calendarDay.format(created) : dateValue(row.Datum));
  }

  function groupBookings(rows){
    const groups=new Map();
    for(const row of rows){
      const key=bookingKey(row);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(row);
    }
    return [...groups.values()].sort(([x],[y])=>bookingLabel(x).localeCompare(bookingLabel(y),'de'));
  }
  function reportPersonName(value){
    const person=people.get(id(value));
    return [textValue(person?.DGrad),textValue(person?.Name)].filter(Boolean).join(' ') || 'Verknüpfte Person';
  }
  function reportPeople(rows){
    return [...new Map(rows.flatMap(row=>array(row.Meldepflichtige)).map(person=>[id(person),person])).values()];
  }
  function ownReportDetails(row){
    const fields=node('dl');
    fields.className='info-report-detail-fields';
    for(const [name,value] of [
      ['Meldepflichtige',reportPersonName(a.personId)],
      ['Melden bis',displayDate(dateValue(row['Melden bis']))],
      ['Hinweis',textValue(row.Hinweis) || '—']
    ]){
      fields.append(node('dt',name),node('dd',value));
    }
    return fields;
  }
  function showOwnReportDetails(rows,choose){
    const modal=$('info-report-dialog');
    $('info-report-dialog-title').textContent=textValue(rows[0].Listenname);
    $('info-report-dialog-content').replaceChildren(...rows.map(row=>{
      const entry=node('section');
      entry.append(ownReportDetails(row));
      if(choose){
        const button=node('button','Aus diesem Eintrag austragen');
        button.type='button';
        button.addEventListener('click',()=>{
          modal.close();
          choose(row);
        });
        entry.append(button);
      }
      return entry;
    }));
    modal.showModal();
  }
  function selfRemovalButton(rows,message){
    const button=node('button','Mich austragen');
    button.type='button';
    button.className='info-own-remove';
    button.disabled=removing || correcting;
    button.setAttribute('aria-label','Mich aus der Meldeliste '+textValue(rows[0].Listenname)+' austragen');
    button.addEventListener('click',()=>{
      const remove=row=>removeReportPerson(row._id,a.personId,message,true);
      if(rows.length===1)remove(rows[0]);
      else showOwnReportDetails(rows,remove);
    });
    return button;
  }
  function reportHeading(rows,tag,message){
    const heading=node('div');
    heading.className='info-report-title';
    heading.append(node(tag,textValue(rows[0].Listenname)));
    const ownRows=rows.filter(ownBooking);
    if(ownRows.length && canRemoveSelf())heading.append(selfRemovalButton(ownRows,message));
    return heading;
  }
  function reportCard(rows){
    const card=node('article');
    card.append(reportHeading(rows,'h4',$('info-report-action')));
    const persons=reportPeople(rows);
    if(persons.length){
      const list=node('ul');
      list.className='info-report-names';
      for(const person of persons)list.append(node('li',reportPersonName(person)));
      card.append(list);
    }else{
      card.append(node('p','Keine offenen Meldungen'));
    }
    return card;
  }
  function ownReportCard(rows,message){
    const card=node('article'),labels=node('div');
    labels.className='info-own-report-labels';
    labels.setAttribute('aria-hidden','true');
    labels.append(node('span','Meldepflichtige'),node('span','Melden bis'));
    card.append(reportHeading(rows,'h4',message),labels);
    for(const row of rows){
      const name=reportPersonName(a.personId),deadline=displayDate(dateValue(row['Melden bis']));
      const entry=node('button');
      entry.type='button';
      entry.className='info-own-report-row';
      entry.setAttribute('aria-haspopup','dialog');
      entry.setAttribute('aria-label',name+', Melden bis '+deadline+', Hinweis öffnen');
      entry.append(node('span',name),node('span',deadline));
      entry.addEventListener('click',()=>showOwnReportDetails([row]));
      card.append(entry);
    }
    return card;
  }
  function bookingGrid(rows,message){
    const table=node('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const field of ['Meldepflichtige','Hinweis','Melden bis','Eingetragen am','Eingetragen von'])head.append(node('th',field));
    for(const row of rows){
      const line=body.insertRow(),names=node('td');
      for(const person of array(row.Meldepflichtige)){
        const name=reportPersonName(person),entry=node('div',name);
        const personId=id(person);
        if(personId){
          const remove=node('button','×');
          remove.type='button';
          remove.className='info-remove-person';
          remove.disabled=removing || correcting;
          remove.setAttribute('aria-label',name+' als gemeldet markieren');
          remove.addEventListener('click',()=>removeReportPerson(row._id,personId,message));
          entry.append(' ',remove);
        }
        names.append(entry);
      }
      if(!names.childNodes.length)names.textContent='Keine offenen Meldungen';
      const reason=node('td',textValue(row.Hinweis) || '—');
      reason.className='info-booking-reason';
      line.append(names,reason,node('td',displayDate(dateValue(row['Melden bis']))),node('td',bookingCreatedDate(row)),
        node('td',array(row.Autor ?? row._creator).map(textValue).filter(Boolean).join(', ') || '—'));
    }
    const wrapper=node('div');
    wrapper.className='info-booking-grid';
    wrapper.append(table);
    return wrapper;
  }
  function attachmentUrl(file){
    if(!file?.url)return null;
    try{
      const url=new URL(file.url,location.href);
      return ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
    }catch{return null;}
  }
  function showAttachments(card,files){
    const list=node('ul');list.className='info-attachments';
    for(const file of array(files)){
      const url=attachmentUrl(file);
      if(!url)continue;
      const link=node('a',file.name || 'Datei öffnen');
      link.href=url.href;
      link.target='_blank';
      link.rel='noopener noreferrer';
      const item=node('li');item.append(link);list.append(item);
    }
    if(list.childElementCount)card.append(list);
  }
  function sameAttachments(expected,actual){
    const names=files=>array(files).map(file=>file.name || file.url).sort();
    return JSON.stringify(names(expected))===JSON.stringify(names(actual));
  }
  async function uploadAttachments(files){
    if(!files.length)return [];
    checkFileColumn();
    const attachments=[];
    for(const file of files){
      try{
        const attachment=await sdk.uploadFile({file});
        if(!attachmentUrl(attachment))throw Error('Keine gültige Datei-URL erhalten.');
        attachments.push(attachment);
      }catch(error){throw Error('„'+file.name+'“: '+errorText(error));}
    }
    return attachments;
  }
  function checkFileColumn(){
    if(visibleInformationColumns?.size && !visibleInformationColumns.has('Datei')){
      throw Error('Bitte die Dateispalte „Datei“ in „Informationen“ zum Anzeigen freigeben.');
    }
  }
  function article(row){
    const card=node('article');
    const heading=node('h3',row.Titel || 'Information');
    if(isImportant(row)){
      card.classList.add('info-important');
      const marker=node('span','!');
      marker.className='info-important-mark';
      marker.setAttribute('aria-label','Wichtig');
      heading.prepend(marker);
    }
    card.append(heading);
    const date=new Date(row.Datum || row._ctime || '');
    card.append(node('p',[row.Autor,Number.isNaN(date.valueOf())?'':(row.Datum?date.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'}):date.toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}))].filter(Boolean).join(' · ')));
    if(row.Datum && row._ctime){
      const created=new Date(row._ctime);
      if(!Number.isNaN(created.valueOf()))card.append(node('p','Eingetragen am '+created.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'})));
    }
    if(row.Ort)card.append(node('p','Ort: '+row.Ort));
    if(row.Text)card.append(node('p',row.Text?.text ?? row.Text));
    showAttachments(card,row.Datei);
    const audience=[...groups(row.Personengruppen),personLabel(row.Personen)].filter(Boolean);
    card.append(node('p','Relevant für: '+(audience.join(', ') || 'Keine Zielgruppe eingetragen')));
    return card;
  }
  const calendarDay = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const dayNumber = date => Date.parse(calendarDay.format(date)+'T00:00:00Z') / 86400000;
  const periodNames = ['Heute','Gestern','Diese Woche','Letzte Woche','Älter'];
  function period(timestamp, today){
    if(!Number.isFinite(timestamp))return 4;
    const day = dayNumber(new Date(timestamp));
    const monday = today - ((today + 3) % 7);
    if(day === today)return 0;
    if(day === today - 1)return 1;
    if(day >= monday && day < today)return 2;
    if(day >= monday - 7 && day < monday)return 3;
    return 4;
  }
  const filters = $('info-filters');
  const search = $('info-search');
  const timeFilter = $('info-period');
  const sort = $('info-sort');
  const fold = value => String(value ?? '').toLocaleLowerCase('de');
  function matchesSearch(row,query){
    const details=[row.Autor,row.Ort].join(' ');
    return !query || fold([row.Titel,row.Text?.text ?? row.Text,details].join(' ')).includes(query);
  }
  function display(id,list,empty){
    const today=dayNumber(new Date()),query=fold(search.value.trim());
    const important=[],grouped=periodNames.map(()=>[]);
    for(const row of list){
      const timestamp=Date.parse(row._ctime || '');
      const bucket=period(timestamp,today);
      if(timeFilter.value!=='all' && Number(timeFilter.value)!==bucket)continue;
      if(!matchesSearch(row,query))continue;
      (isImportant(row)?important:grouped[bucket]).push({row,timestamp:Number.isFinite(timestamp)?timestamp:0});
    }
    const ascending=sort.value==='old';
    const sections=[];
    function appendSection(heading,entries,isToday=false){
      if(!entries.length)return;
      const section=node('section'),cards=node('div');
      cards.className='info-list';
      entries.sort((a,b)=>ascending?a.timestamp-b.timestamp:b.timestamp-a.timestamp);
      for(const {row} of entries){
        const card=article(row);
        if(isToday)card.classList.add('info-today');
        cards.append(card);
      }
      section.append(node('h3',heading),cards);
      sections.push(section);
    }
    appendSection('Wichtig',important);
    for(const index of (ascending?[4,3,2,1,0]:[0,1,2,3,4]))appendSection(periodNames[index],grouped[index],index===0);
    $(id).replaceChildren(...(sections.length?sections:[node('p',query || timeFilter.value!=='all'?'Keine passenden Einträge.':empty)]));
  }
  function displayReports(rows){
    const query=fold(search.value.trim()), stations=new Map();
    for(const group of groupBookings(rows)){
      if(!fold([bookingLabel(group[0]),...reportPeople(group).map(reportPersonName)].join(' ')).includes(query))continue;
      const station=textValue(group[0].Meldestelle);
      if(!stations.has(station))stations.set(station,[]);
      stations.get(station).push(group);
    }
    const columns=[...stations].sort(([x],[y])=>x.localeCompare(y,'de')).map(([station,groups])=>{
      const column=node('section');
      column.className='info-report-station';
      column.append(node('h3',station),...groups.map(reportCard));
      return column;
    });
    const target=$('info-report-list');
    target.tabIndex=columns.length>1 ? 0 : -1;
    target.replaceChildren(...(columns.length?columns:[node('p',bookingError || (query?'Keine passenden Meldelisten.':'Keine Meldelisten vorhanden.'))]));
  }
  function selected(select){return Array.from(select.selectedOptions,option=>option.value);}
  const targetUnit='2./912';
  const unitAudience='Einheit: '+targetUnit;
  const rankGroups=['Offz','PUO','Uffz','Mansch'];
  const audienceFields=[['DG_Grp','Dienstgradgruppen'],['Fachbereich','Fachbereiche'],['Teileinheit','Teileinheiten']];
  const audience=$('info-groups');
  let offeredGroups=new Set();
  function audienceOptions(personnel){
    const members=[...personnel].filter(person=>array(person.Einheit).some(unit=>equal(unit,targetUnit)));
    return audienceFields.map(([field,heading])=>{
      const values=new Set(field==='DG_Grp'?rankGroups:[]);
      for(const person of members)for(const value of array(person[field])){
        if(typeof value==='string' && value.trim() && (field!=='Fachbereich' || !equal(value,'Keinen')))values.add(value.trim());
      }
      const options=[...values].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}))
        .map(value=>[value,field+': '+value]);
      return [heading,options];
    });
  }
  function selectedGroups(){
    return [...audience.querySelectorAll('input:checked')].map(input=>input.value);
  }
  function fillAudience(){
    const previous=new Set(selectedGroups());
    offeredGroups=new Set();
    function checkbox(text,value){
      offeredGroups.add(value);
      const label=node('label'),input=node('input');
      input.type='checkbox';input.name='gruppen';input.value=value;
      input.checked=previous.has(value);
      label.append(input,text);
      return label;
    }
    const openGroups=new Set([...audience.querySelectorAll('details[open]')].map(section=>section.dataset.group));
    const sections=[];
    for(const [heading,options] of audienceOptions(people.values())){
      const section=node('details');
      section.dataset.group=heading;
      section.open=openGroups.has(heading);
      section.append(node('summary',heading));
      if(options.length)for(const [text,value] of options)section.append(checkbox(text,value));
      else section.append(node('small','Keine Auswahl verfügbar.'));
      sections.push(section);
    }
    audience.replaceChildren(node('legend','Personengruppen'),checkbox('Gesamte Einheit '+targetUnit,unitAudience),...sections);
  }
  function fillPeople(){
    for(const select of document.querySelectorAll('[data-people]')){
      const previous=new Set(selected(select));
      select.replaceChildren(...(select.multiple?[]:[new Option('Bitte auswählen','')]),
        ...[...people.values()].sort((x,y)=>label(x).localeCompare(label(y),'de')).map(p=>{
          const option=new Option(label(p),p._id);if(previous.has(p._id))option.selected=true;return option;
        }));
      select.dispatchEvent(new Event('info-people-updated'));
    }
    fillAudience();
  }
  const removeSelect=$('info-remove-list');
  const removeMessage=$('info-remove-message');
  const removePanel=$('info-remove-panel');
  removePanel.hidden=!(canCorrect && canRemove);
  function showRemovePeople(){
    const rows=bookingRows.filter(row=>isBooking(row) && bookingKey(row)===removeSelect.value);
    $('info-remove-people').replaceChildren(...(rows.length?[bookingGrid(rows,removeMessage)]:[]));
  }
  removeSelect.addEventListener('change',()=>{
    removeMessage.textContent='';
    showRemovePeople();
  });
  async function removeReportPerson(rowId,personId,message,self=false){
    const authorized=self ? canRemoveSelf() && personId===a.personId : canRemove && canCorrect;
    if(!authorized || !sdk || removing || correcting || !rowId || !personId)return;
    removing=true;
    message.textContent='Meldepflicht wird entfernt …';
    draw();
    try{
      const current=(await read(bookingTable)).find(row=>row._id===rowId && isBooking(row));
      checkLinkAccess({Meldepflichtige:[personId]},bookingTable);
      if(!current)throw Error('Die Meldeliste ist nicht mehr verfügbar.');
      if(ids(current.Meldepflichtige).includes(personId)){
        try{
          await sdk.deleteLink({tableName:bookingTable,rowId,linkColumnName:'Meldepflichtige',otherRowId:personId});
        }catch(error){
          throw Error(saveError('Meldepflicht konnte nicht entfernt werden',error)+' Bitte die Bearbeitungsfreigabe für „Meldepflichtige“ prüfen.');
        }
      }
      bookingRows=await read(bookingTable);
      const updated=bookingRows.find(row=>row._id===rowId);
      if(!updated || ids(updated.Meldepflichtige).includes(personId))throw Error('Entfernung konnte beim Nachlesen nicht bestätigt werden. Bitte aktualisieren.');
      message.textContent=self?'Du wurdest aus der Meldeliste ausgetragen.':'Person als gemeldet markiert.';
    }catch(error){message.textContent=errorText(error);}
    finally{removing=false;draw();}
  }
  function draw(){
    const visible=reports.filter(r=>r.Status==='Veröffentlicht' && !['Aufgaben','Meldung'].includes(r.Art));
    const board=visible.filter(r=>r.Art==='Schwarzes Brett'),meldungen=bookingRows.filter(isBooking);
    if(a.has('schwarzes-brett'))display('info-board-list',board,'Noch keine Einträge am Schwarzen Brett.');
    if(a.has('fuer-mich')){
      const information=visible.filter(row=>
        !Object.entries(categories).some(([key,name])=>row.Art===name && !a.has(key)) && relevant(row));
      display('info-personal-list',information,'Keine für dich relevanten Einträge.');
    }
    $('info-personal-list').hidden=!a.has('fuer-mich');
    if(a.has('fuer-mich') || canRemoveSelf()){
      const cards=groupBookings(meldungen.filter(ownBooking))
        .map(group=>ownReportCard(group,$('info-own-report-action')));
      $('info-own-reports').replaceChildren(...(cards.length?cards:[node('p',bookingError || 'Keine offenen Meldelisten für dich.')]));
    }
    for(const [key,name] of Object.entries(categories)){
      if(!a.has(key))continue;
      const entries=visible.filter(row=>row.Art===name);
      display('info-'+key+'-list',entries,'Derzeit keine Einträge.');
    }
    if(a.has('melden-bei'))displayReports(meldungen);
    if(a.has('personen-zuweisen')){
      fillReportSelect($('info-report-select'),reportOptions(meldungen));
    }
    if(a.has('personen-zuweisen') || canCreateLegacyList)fillBookingStations();
    if(canCorrect && canRemove){
      fillReportSelect(removeSelect,reportOptions(meldungen));
      showRemovePeople();
    }
    if(canCorrect)drawCorrectionChoices(visible);
  }
  function reportOptions(rows){
    return groupBookings(rows).map(([row])=>new Option(bookingLabel(row),bookingKey(row)));
  }
  function fillReportSelect(select,options){
    const current=select.value;
    select.replaceChildren(new Option('Meldeliste auswählen',''),...options);
    if(options.some(option=>option.value===current))select.value=current;
  }
  function show(tab){
    lastTab=tab.dataset.infoTab;
    filters.hidden=['eintragung','listen','korrektur-aenderung'].includes(lastTab);
    const reportsOnly=lastTab==='melden-bei';
    timeFilter.closest('label').hidden=reportsOnly;
    sort.closest('label').hidden=reportsOnly;
    for(const button of document.querySelectorAll('[data-info-tab]'))button.setAttribute('aria-pressed',String(button===tab));
    for(const panel of document.querySelectorAll('[data-info-panel]'))panel.hidden=panel.dataset.infoPanel!==lastTab;
  }
  for(const tab of document.querySelectorAll('[data-info-tab]')){
    const key=tab.dataset.infoTab;
    const allowed=key==='listen'?bwEintragungBrett.has('ansehen'):key==='eintragung'?canPost || canUseEntry || canCreateLegacyList || bwEintragungBrett.showEntry():key==='korrektur-aenderung'?canCorrect || bwEintragungBrett.showCorrection():
      a.has(key) || key==='fuer-mich' && canRemoveSelf();
    tab.hidden=!allowed;
    if(allowed){tab.addEventListener('click',()=>show(tab));if(!lastTab)show(tab);}
  }
  search.addEventListener('input',draw);
  timeFilter.addEventListener('change',draw);
  sort.addEventListener('change',draw);

  for(const select of document.querySelectorAll('select[data-people]')){
    const control = node('div');
    control.className = 'person-search';
    const input = node('input');
    input.type = 'search';
    input.autocomplete = 'off';
    input.setAttribute('aria-label',select.labels[0]?.firstChild?.textContent.trim() || 'Personen suchen');
    input.placeholder = 'Name eingeben';
    const suggestions = node('div');
    const chosen = node('div');
    chosen.className = 'person-chosen';
    const hint = node('small','Tab oder Enter übernimmt den markierten Vorschlag.');
    let matches = [], active = 0;
    function showSuggestions(){
      const words = fold(input.value.trim()).split(/\s+/).filter(Boolean);
      matches = words.length ? Array.from(select.options).filter(option =>
        option.value && (!option.selected || !select.multiple) &&
        words.every(word=>fold(option.textContent).includes(word))
      ).slice(0,8) : [];
      active = Math.max(0,Math.min(active,matches.length-1));
      suggestions.replaceChildren(...matches.map((option,index)=>{
        const button = node('button',option.textContent);
        button.type = 'button';
        button.tabIndex = -1;
        button.classList.toggle('person-active',index === active);
        button.addEventListener('mousedown',event=>event.preventDefault());
        button.addEventListener('click',()=>pick(option));
        return button;
      }));
      suggestions.hidden = !matches.length;
    }
    function showSelected(){
      chosen.replaceChildren(...Array.from(select.selectedOptions).filter(option=>option.value).map(option=>{
        const remove = node('button',option.textContent+' ×');
        remove.type = 'button';
        remove.setAttribute('aria-label',option.textContent+' entfernen');
        remove.addEventListener('click',()=>{
          option.selected = false;
          if(!select.multiple)select.value = '';
          showSelected();
          input.focus();
        });
        return remove;
      }));
    }
    function pick(option){
      option.selected = true;
      input.value = '';
      showSuggestions();
      showSelected();
      input.focus();
    }
    input.addEventListener('input',()=>{active=0;showSuggestions();});
    input.addEventListener('focus',showSuggestions);
    input.addEventListener('blur',()=>{suggestions.hidden=true;});
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'){suggestions.hidden=true;return;}
      if(suggestions.hidden || !matches.length){
        if(event.key==='Enter' && input.value.trim())event.preventDefault();
        return;
      }
      if(event.key==='ArrowDown' || event.key==='ArrowUp'){
        event.preventDefault();
        active += event.key==='ArrowDown'?1:-1;
        showSuggestions();
      }
      if((event.key==='Tab' && !event.shiftKey) || event.key==='Enter'){
        event.preventDefault();
        pick(matches[active]);
      }
    });
    if(select.required)select.dataset.wasRequired='true';
    select.required=false;
    // Keep the original value and validation on the search input to preserve native form submission.
    const validate = () => {
      input.setCustomValidity(select.dataset.wasRequired && !selected(select).some(Boolean)?'Bitte eine Person wählen.':'');
    };
    select.addEventListener('info-people-updated',()=>{showSelected();validate();showSuggestions();});
    chosen.addEventListener('click',validate);
    suggestions.addEventListener('click',validate);
    input.addEventListener('keydown',validate);
    select.form.addEventListener('reset',()=>queueMicrotask(()=>{
      input.value='';showSelected();validate();showSuggestions();
    }));
    select.hidden=true;
    const caption = node('label',input.getAttribute('aria-label'));
    caption.append(input);
    control.append(caption,hint,suggestions,chosen);
    select.closest('label').after(control);
    select.closest('label').hidden=true;
    validate();
  }
  const author=()=>[$('bw-current-user')?.textContent?.replace(/^Angemeldet:\s*/, '')].find(Boolean) || label(own);
  function checkedPeople(values){
    const unique=[...new Set(values.filter(Boolean))];
    if(unique.some(id=>!people.has(id)))throw Error('Mindestens eine Person ist nicht mehr verfügbar. Bitte aktualisieren.');
    return unique;
  }
  function requiredLinks(fields){
    return Object.entries(fields).filter(([,values])=>values.length);
  }
  function checkLinkAccess(fields,table=tableName){
    const visible=tableColumns.get(table);
    if(table===bookingTable || !visible?.size)return;
    const unreadable=requiredLinks(fields).map(([field])=>field)
      .filter(field=>!visible.has(field));
    if(unreadable.length){
      throw Error('In „'+table+'“ fehlen bei „Anzeigen“ die Spalten '+unreadable.map(field=>'„'+field+'“').join(', ')+'. Bitte die Tabellenfreigabe der HTML-Seite ergänzen.');
    }
  }
  function saveError(step,error){
    const status=Number(error?.response?.status ?? error?.status);
    const code=status>=100 && status<=599?' (HTTP '+status+')':'';
    return step+code+'.';
  }
  async function addLinks(rowId,fields,table=tableName){
    checkLinkAccess(fields,table);
    for(const [linkColumnName,values] of requiredLinks(fields)){
      for(const otherRowId of values){
        try{
          await sdk.addLink({tableName:table,rowId,linkColumnName,otherRowId});
        }catch(error){
          throw Error(saveError('„'+linkColumnName+'“ konnte nicht verknüpft werden',error)+' Bitte die Bearbeitungsfreigabe dieser Spalte in „'+table+'“ prüfen.');
        }
      }
    }
  }
  async function create(type,fields,links){
    const table=tableName;
    checkLinkAccess(links,table);
    let response;
    try{
      response=await sdk.addRow({tableName:table,rowData:{...(type?{Art:type}:{}),Autor:author(),Status:'Entwurf',...fields}});
    }catch(error){
      throw Error(saveError('Entwurf in „'+table+'“ konnte nicht angelegt werden',error));
    }
    const rowId=response?.data?.row?._id;
    if(!rowId)throw Error('BwTable hat keine Zeile bestätigt. Bitte „'+table+'“ vor einem erneuten Versuch prüfen.');
    try{
      await addLinks(rowId,links,table);
      if(requiredLinks(links).length || fields.Datei?.length){
        let current;
        try{
          current=(await read(table)).find(row=>row._id===rowId);
        }catch(error){
          throw Error(saveError('Entwurf konnte nicht erneut gelesen werden',error));
        }
        const unconfirmed=requiredLinks(links).filter(([field,values])=>!current || values.some(person=>!ids(current[field]).includes(person)));
        if(unconfirmed.length)throw Error('Verknüpfungen konnten nicht bestätigt werden: '+unconfirmed.map(([field])=>'„'+field+'“').join(', ')+'.');
        if(fields.Datei?.length && (!current || !sameAttachments(fields.Datei,current.Datei))){
          throw Error('Die Anhänge konnten im Entwurf nicht bestätigt werden. Bitte die Freigabe für „Datei“ prüfen.');
        }
      }
      try{
        await sdk.updateRow({tableName:table,rowId,rowData:{Status:'Veröffentlicht'}});
      }catch(error){
        throw Error(saveError('Status „Veröffentlicht“ konnte nicht gespeichert werden',error)+' Bitte die Bearbeitungsfreigabe für „Status“ prüfen.');
      }
    }catch(error){throw Error(errorText(error)+' Der Entwurf bleibt in „'+table+'“. Bitte vor erneutem Senden prüfen.');}
    return rowId;
  }
  function bind(formId,capability,action,table=tableName){
    const form=$(formId),out=form.querySelector('output');
    const permitted=(capability==='brett-erstellen' ? canPost : a.has('eintragung') && array(capability).some(a.has)) && !a.guest && !!a.personId;
    form.hidden=!permitted;
    form.querySelector('fieldset').disabled=!permitted;
    if(!permitted)return;
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const fields=form.querySelector('fieldset');
      if(!sdk || fields.disabled)return;
      fields.disabled=true;out.textContent='Wird gespeichert …';
      try{
        const verify=await action(form.elements);
        const updated=await read(table);
        if(table===bookingTable){
          bookingRows=updated;
          if(bookingRows.some(isBooking))bookingError='';
        }else reports=updated;
        draw();
        if(!verify(updated))throw Error('Die Änderung konnte beim Rücklesen nicht bestätigt werden. Bitte vor erneutem Senden aktualisieren.');
        form.reset();
        if(form===postForm)setDefaultPostDate();
        out.textContent='Gespeichert.';
      }catch(error){out.textContent=errorText(error);}
      finally{fields.disabled=false;}
    });
  }
  const postForm=$('info-post');
  function setDefaultPostDate(){
    const today=calendarDay.format(new Date());
    postForm.elements.datum.defaultValue=today;
    postForm.elements.datum.value=today;
  }
  setDefaultPostDate();
  const postCategory=postForm.elements.rubrik;
  postCategory.add(new Option('Informationen','Schwarzes Brett'));
  for(const [key,name] of Object.entries(categories))if(a.has(key))postCategory.add(new Option(name,name));
  bind('info-post','brett-erstellen',async f=>{
    const people=checkedPeople(selected(f.personen)),targetGroups=selectedGroups(),text=f.text.value.trim(),title=f.titel.value.trim();
    if(!title || !text || (!people.length && !targetGroups.length))throw Error('Bitte Titel, Text und mindestens eine Zielgruppe oder Person wählen.');
    if(targetGroups.some(group=>!offeredGroups.has(group)))throw Error('Eine ausgewählte Personengruppe ist nicht verfügbar.');
    const type=f.rubrik.value;
    if(type!=='Schwarzes Brett' && !Object.entries(categories).some(([key,name])=>name===type && a.has(key)))throw Error('Diese Rubrik ist nicht freigegeben.');
    if(type==='Termine' && !f.datum.value)throw Error('Bitte ein Datum für den Termin wählen.');
    const fields={Titel:title,Text:text,Personengruppen:targetGroups.join(', ')};
    if(f.datum.value)fields.Datum=f.datum.value;
    const location=f.ort.value.trim();
    if(location){
      if(visibleInformationColumns?.size && !visibleInformationColumns.has('Ort'))throw Error('Bitte die Textspalte „Ort“ in „Informationen“ anlegen und zum Anzeigen und Anlegen freigeben.');
      fields.Ort=location;
    }
    if(f.wichtig.checked){
      if(visibleInformationColumns?.size && !visibleInformationColumns.has('Wichtig'))throw Error('Bitte die Checkbox-Spalte „Wichtig“ in „Informationen“ anlegen und zum Anzeigen und Anlegen freigeben.');
      fields.Wichtig=true;
    }
    checkLinkAccess({Personen:people});
    const attachments=await uploadAttachments(Array.from(f.datei.files));
    if(attachments.length)fields.Datei=attachments;
    const rowId=await create(type,fields,{Personen:people});
    return rows=>rows.some(r=>r._id===rowId && r.Status==='Veröffentlicht' && (!fields.Wichtig || isImportant(r)) && (!location || r.Ort===location) && (!attachments.length || sameAttachments(attachments,r.Datei)));
  });
  const assignForm=$('info-assign');
  const assignedList=assignForm.elements.meldung;
  assignedList.addEventListener('change',()=>{
    const deadlines=new Set(bookingRows.filter(row=>isBooking(row) && bookingKey(row)===assignedList.value)
      .map(row=>dateValue(row['Melden bis'])).filter(Boolean));
    assignForm.elements.frist.value=deadlines.size===1?[...deadlines][0]:'';
  });
  const newListForm=$('info-new-report-list');
  function bookingStations(){
    const column=tableColumns.get(bookingTable)?.get('Meldestelle');
    const options=column?.data?.options ?? column?.options ?? bookingColumns.find(field=>field.name==='Meldestelle').options;
    return Array.isArray(options) ? options.map(option=>textValue(option.name)).filter(Boolean) : [];
  }
  function fillBookingStations(){
    const select=newListForm.elements.meldestelle, previous=select.value;
    const stations=bookingStations().sort((x,y)=>x.localeCompare(y,'de'));
    select.replaceChildren(new Option('Meldestelle auswählen',''),...stations.map(name=>new Option(name,name)));
    if(stations.includes(previous))select.value=previous;
  }
  async function saveBooking(fields,form,assigned){
    const columns=tableColumns.get(bookingTable);
    const hint=form.hinweis.value.trim(),deadline=form.frist.value;
    const hintColumn=columns?.has('Begründung') || !columns?.has('Hinweis') ? 'Begründung' : 'Hinweis';
    const details={Listenname:fields.Listenname};
    if(hint)details[hintColumn]=hint;
    if(deadline)details['Melden bis']=deadline;
    const authorColumn=columns?.get('Autor');
    if(authorColumn){
      const account=a.user?.email || a.user?.username;
      const value=authorColumn.type==='collaborator' ? (account ? [account] : null) : author() || account;
      if(value)details.Autor=value;
    }
    if(!assigned.length)details.Meldestelle=fields.Meldestelle;
    let response;
    try{
      // Rows with initial bookings appear only after the people are linked.
      response=await sdk.addRow({tableName:bookingTable,rowData:details});
    }catch(error){
      throw Error(saveError('Zeile in „Meldelisten“ konnte nicht angelegt werden',error));
    }
    const rowId=response?.data?.row?._id;
    if(!rowId)throw Error('BwTable hat keine Zeile bestätigt. Bitte „Meldelisten“ vor einem erneuten Versuch prüfen.');
    const matches=row=>row?._id===rowId && assigned.every(person=>ids(row.Meldepflichtige).includes(person)) &&
      textValue(row.Hinweis)===hint && dateValue(row['Melden bis'])===deadline;
    if(assigned.length){
      try{
        await addLinks(rowId,{Meldepflichtige:assigned},bookingTable);
        if(!(await read(bookingTable)).some(matches)){
          throw Error('Personen, Hinweis oder Meldefrist konnten beim Rücklesen nicht bestätigt werden.');
        }
        await sdk.updateRow({tableName:bookingTable,rowId,rowData:{Meldestelle:fields.Meldestelle}});
      }catch(error){
        throw Error(errorText(error)+' Bitte die Zeile in „Meldelisten“ vor einem erneuten Versuch prüfen.');
      }
    }
    const key=bookingKey(fields);
    return rows=>rows.some(row=>matches(row) && bookingKey(row)===key);
  }
  bind('info-assign','personen-zuweisen',async form=>{
    const current=(await read(bookingTable)).find(row=>isBooking(row) && bookingKey(row)===form.meldung.value);
    const assigned=checkedPeople(selected(form.personen));
    if(!current || !assigned.length)throw Error('Bitte eine gültige Meldeliste und mindestens eine Person auswählen.');
    const fields={Meldestelle:textValue(current.Meldestelle),Listenname:textValue(current.Listenname)};
    return saveBooking(fields,form,assigned);
  },bookingTable);
  bind('info-new-report-list',['personen-zuweisen','meldeliste-erstellen'],async form=>{
    const title=form.listenname.value.trim(),station=form.meldestelle.value;
    const current=await read(bookingTable);
    if(!title || !bookingStations().includes(station))throw Error('Bitte einen Listennamen und eine Meldestelle wählen.');
    if(current.some(row=>isBooking(row) && equal(row.Listenname,title) && equal(row.Meldestelle,station))){
      throw Error('Diese Meldeliste gibt es bereits. Weitere Personen kannst du über die bestehende Meldeliste zubuchen.');
    }
    const assigned=checkedPeople(selected(form.personen));
    return saveBooking({Listenname:title,Meldestelle:station},form,assigned);
  },bookingTable);
  const deleteListSelect=$('info-delete-list');
  const deleteListButton=$('info-delete-list-button');
  const deleteListMessage=$('info-delete-list-message');
  $('info-delete-list-panel').hidden=!canDeleteList;
  deleteListSelect.addEventListener('change',()=>{
    deleteListMessage.textContent='';
    updateCorrectionButtons();
  });
  deleteListButton.addEventListener('click',()=>void deleteReportList(deleteListSelect.value));

  async function deleteReportList(key){
    if(!sdk || !canDeleteList || !key || correcting || removing)return;
    beginCorrection();
    deleteListMessage.textContent='';
    let deleted=0;
    try{
      const current=await read(bookingTable);
      bookingRows=current;
      const matches=current.filter(row=>isBooking(row) && bookingKey(row)===key);
      if(!matches.length)throw Error('Die Meldeliste ist nicht mehr verfügbar.');
      const count=matches.length;
      const details=count===1?'1 Zeile wird gelöscht.':count+' Zeilen werden gelöscht.';
      if(!window.confirm('Meldeliste „'+bookingLabel(matches[0])+'“ mit allen Buchungen löschen? '+details))return;
      deleteListMessage.textContent='Meldeliste wird gelöscht …';
      for(const row of matches){
        const result=await sdk.deleteRow({tableName:bookingTable,rowId:row._id});
        if(result?.error || result?.data?.error || result?.data?.success===false)throw Error('BwTable hat eine Löschung abgelehnt.');
        deleted++;
      }
      bookingRows=await read(bookingTable);
      if(bookingRows.some(row=>isBooking(row) && bookingKey(row)===key)){
        throw Error('Zu dieser Meldeliste sind weiterhin Zeilen vorhanden.');
      }
      deleteListMessage.textContent='Meldeliste gelöscht.';
    }catch(error){
      if(deleted)try{bookingRows=await read(bookingTable);}catch{}
      deleteListMessage.textContent=(deleted?'Löschung möglicherweise teilweise erfolgt. ':'')+errorText(error);
    }finally{finishCorrection();}
  }

  const editDialog=$('info-edit-dialog');
  const editForm=$('info-edit-form');
  const editSelect=$('info-correct-post');
  const correctionMessage=$('info-correction-message');
  const editMessage=$('info-edit-message');
  const postTypes=['Schwarzes Brett',...Object.values(categories)];
  const isPost=row=>row?.Status==='Veröffentlicht' && postTypes.includes(row.Art);
  $('info-correct-post-panel').hidden=!(canCorrect && (canEditPost || canDeletePost));
  $('info-edit-post-button').hidden=!canEditPost;
  $('info-delete-post-button').hidden=!canDeletePost;
  function updateCorrectionButtons(){
    const busy=correcting || removing;
    $('info-edit-post-button').disabled=busy || !editSelect.value;
    $('info-delete-post-button').disabled=busy || !editSelect.value;
    deleteListButton.disabled=busy || !deleteListSelect.value;
  }
  function drawCorrectionChoices(visible){
    if(canEditPost || canDeletePost){
      const previous=editSelect.value;
      const posts=visible.filter(isPost);
      editSelect.replaceChildren(new Option('Beitrag auswählen',''),...posts.map(row=>
        new Option((row.Titel || 'Ohne Titel')+' · '+row.Art,row._id)));
      if(posts.some(row=>row._id===previous))editSelect.value=previous;
    }
    if(canDeleteList)fillReportSelect(deleteListSelect,reportOptions(bookingRows.filter(isBooking)));
    updateCorrectionButtons();
  }
  function editValues(row){
    return {Titel:String(row.Titel ?? ''),Text:String(row.Text?.text ?? row.Text ?? ''),
      Datum:String(row.Datum ?? '').slice(0,10),Ort:String(row.Ort ?? ''),Wichtig:isImportant(row),
      Art:row.Art};
  }
  function openPostEditor(){
    if(!canCorrect || !canEditPost || correcting || removing)return;
    const row=reports.find(item=>item._id===editSelect.value && isPost(item));
    if(!row)return;
    editingPost=row;
    const values=editValues(row),f=editForm.elements;
    editForm.reset();
    f.rubrik.replaceChildren(...postTypes.map(type=>new Option(type==='Schwarzes Brett'?'Informationen':type,type)));
    f.rubrik.value=values.Art;
    f.titel.value=values.Titel;
    f.text.value=values.Text;
    f.datum.value=values.Datum;
    f.ort.value=values.Ort;
    f.wichtig.checked=values.Wichtig;
    const files=array(row.Datei);
    $('info-edit-files').hidden=!files.length;
    $('info-edit-file-list').replaceChildren(...files.map((file,index)=>{
      const label=node('label'),checkbox=node('input');
      checkbox.type='checkbox';checkbox.value=String(index);checkbox.checked=true;
      label.append(checkbox,' '+(file.name || 'Datei'));
      return label;
    }));
    editMessage.textContent='';
    editDialog.showModal();
  }
  function beginCorrection(){
    correcting=true;
    updateCorrectionButtons();
  }
  function finishCorrection(){
    correcting=false;
    draw();
  }
  editForm.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!sdk || !canCorrect || !canEditPost || !editingPost || correcting || removing)return;
    const original=editingPost,f=editForm.elements;
    const after={Titel:f.titel.value.trim(),Text:f.text.value.trim(),Datum:f.datum.value,Ort:f.ort.value.trim(),
      Wichtig:f.wichtig.checked,Art:f.rubrik.value};
    if(!after.Titel || !after.Text || !postTypes.includes(after.Art) || (after.Art==='Termine' && !after.Datum)){
      editMessage.textContent='Bitte Titel und Text sowie bei Terminen ein Datum eintragen.';return;
    }
    const before=editValues(original);
    const changed=Object.keys(after).filter(field=>after[field]!==before[field]);
    const oldFiles=array(original.Datei);
    const kept=[...$('info-edit-file-list').querySelectorAll('input:checked')].map(input=>oldFiles[Number(input.value)]);
    const newFiles=Array.from(f.datei.files);
    const attachmentsChanged=kept.length!==oldFiles.length || newFiles.length>0;
    if(!changed.length && !attachmentsChanged){editDialog.close();return;}
    beginCorrection();
    $('info-edit-save').disabled=true;
    editMessage.textContent='Änderungen werden gespeichert …';
    try{
      const current=(await read(tableName)).find(row=>row._id===original._id && isPost(row));
      if(!current || changed.some(field=>editValues(current)[field]!==before[field]) ||
        (attachmentsChanged && !sameAttachments(current.Datei,oldFiles))){
        throw Error('Der Beitrag wurde zwischenzeitlich geändert oder entfernt. Bitte neu auswählen.');
      }
      const fields=Object.fromEntries(changed.map(field=>{
        if(visibleInformationColumns?.size && !visibleInformationColumns.has(field))throw Error('Bitte die Spalte „'+field+'“ zum Anzeigen und Bearbeiten freigeben.');
        return [field,field==='Datum' && !after.Datum?null:after[field]];
      }));
      if(attachmentsChanged){
        checkFileColumn();
        fields.Datei=[...kept,...await uploadAttachments(newFiles)];
      }
      await sdk.updateRow({tableName,rowId:current._id,rowData:fields});
      editDialog.close();
      correctionMessage.textContent='Änderung an BwTable gesendet.';
      reports=await read(tableName);
      const saved=reports.find(row=>row._id===current._id && isPost(row));
      if(!saved || changed.some(field=>editValues(saved)[field]!==after[field]) ||
        (attachmentsChanged && !sameAttachments(saved.Datei,fields.Datei)))throw Error('Änderung konnte beim Nachlesen nicht bestätigt werden. Bitte aktualisieren.');
      correctionMessage.textContent='Beitrag geändert.';
    }catch(error){
      (editDialog.open?editMessage:correctionMessage).textContent=errorText(error);
    }finally{
      $('info-edit-save').disabled=false;
      finishCorrection();
    }
  });
  async function deletePost(rowId){
    if(!sdk || !canCorrect || !canDeletePost || correcting || removing)return;
    const record=reports.find(row=>row._id===rowId && isPost(row));
    if(!record || !window.confirm('Beitrag „'+(record.Titel || 'Eintrag')+'“ löschen?'))return;
    beginCorrection();
    correctionMessage.textContent='Eintrag wird gelöscht …';
    try{
      const current=(await read(tableName)).find(row=>row._id===rowId && isPost(row));
      if(!current)throw Error('Der Eintrag wurde entfernt oder ist nicht mehr veröffentlicht.');
      await sdk.deleteRow({tableName,rowId});
      reports=await read(tableName);
      if(reports.some(row=>row._id===rowId))throw Error('Löschen konnte beim Nachlesen nicht bestätigt werden.');
      correctionMessage.textContent='Beitrag gelöscht.';
    }catch(error){correctionMessage.textContent=errorText(error);}
    finally{finishCorrection();}
  }
  editSelect.addEventListener('change',updateCorrectionButtons);
  $('info-edit-post-button').addEventListener('click',openPostEditor);
  $('info-delete-post-button').addEventListener('click',()=>deletePost(editSelect.value));
  $('info-edit-cancel').addEventListener('click',()=>{if(!correcting)editDialog.close();});
  editDialog.addEventListener('cancel',event=>{if(correcting)event.preventDefault();});
  editDialog.addEventListener('close',()=>{editingPost=undefined;});
  updateCorrectionButtons();
  const reload=$('info-refresh');
  async function refresh(){
    if(reload.disabled)return;
    reload.disabled=true;notice.textContent='Informationen werden geladen …';
    try{
      if(!sdk){
        const client=new HTMLPageSDK();await client.init();sdk=client;
      }
      await bwEintragungBrett.load(sdk);
      if(!a.guest && (a.has('fuer-mich') || a.has('melden-bei') || canPost || a.has('eintragung'))){
        people=new Map((await read(personTable)).map(p=>[p._id,p]));own=people.get(a.personId);
        if(canPost || a.has('eintragung'))fillPeople();
      }
      reports=await read(tableName);
      reports.sort((x,y)=>String(y.Datum || y._ctime || '').localeCompare(String(x.Datum || x._ctime || '')));
      bookingError='';
      if(a.has('melden-bei') || a.has('fuer-mich') || canUseEntry || canCreateLegacyList || canDeleteList){
        try{
          bookingRows=await read(bookingTable);
          if(bookingRows.length && !bookingRows.some(isBooking)){
            const missing=['Listenname','Meldestelle'].filter(name=>!bookingRows.some(row=>textValue(row[name])));
            if(missing.length){
              bookingError='In „Meldelisten“ fehlen Werte für '+missing.map(name=>'„'+name+'“').join(' und ')+
                '. Prüfe, ob die Seite diese Spalten lesen kann und eine Zeile mit beiden Werten vorhanden ist.';
            }
          }
        }catch(error){
          bookingRows=[];
          bookingError='Meldelisten konnten nicht geladen werden. '+errorText(error);
        }
      }
      draw();
      notice.textContent=bookingError || (lastTab?'':'Für dieses Konto ist kein Bereich des Schwarzen Bretts freigegeben.');
    }catch(error){notice.textContent=errorText(error);}
    finally{reload.disabled=false;}
  }
  reload.addEventListener('click',refresh);void refresh();
})();
