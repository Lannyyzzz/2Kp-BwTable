'use strict';
(()=>{
  const launch=document.getElementById('bw-feedback-open');
  const dialog=document.getElementById('bw-feedback-dialog');
  const form=document.getElementById('bw-feedback-form');
  const output=document.getElementById('bw-feedback-result');
  const inbox=document.getElementById('bw-feedback-inbox');
  const tableName="Feedback";
  const feedbackColumns={"Name": {"key": "0000", "options": []}, "Art": {"key": "Xh7q", "options": [{"id": "191012", "name": "Feedback"}, {"id": "185836", "name": "Fehler"}, {"id": "405897", "name": "Verbesserung"}]}, "Nachricht": {"key": "E25t", "options": []}, "Screenshot": {"key": "lq4F", "options": []}, "Seite": {"key": "nFu8", "options": []}, "Status": {"key": "Wd9y", "options": [{"id": "211618", "name": "Neu"}, {"id": "499045", "name": "Gesehen"}, {"id": "417102", "name": "Umgesetzt"}]}};
  let connection;
  async function connect(){
    if(!connection){
      connection=(async()=>{
        if(window.parent===window)throw Error('Bitte die Seite in BwTable öffnen.');
        const sdk=new HTMLPageSDK();
        await sdk.init();
        return sdk;
      })().catch(error=>{connection=null;throw error;});
    }
    return connection;
  }
  const element=(tag,text)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    return node;
  };
  function errorText(error){
    const code=Number(error?.response?.status);
    if(code===403)return 'BwTable verweigert den Zugriff auf „'+tableName+'“. Bitte die Tabellenfreigabe dieser HTML-Seite prüfen.';
    if(code===404)return 'Die Tabelle „'+tableName+'“ wurde nicht gefunden. Bitte den Tabellennamen und die Freigabe prüfen.';
    return error?.message || 'Die Anfrage ist fehlgeschlagen.';
  }
  function status(statusNode,text){statusNode.textContent=text;}
  const nameInput=form.elements.name;
  const accountLabel=document.getElementById('bw-current-user');
  let nameEdited=false;
  function prefillName(){
    if(!nameEdited)nameInput.value=accountLabel?.dataset.accountName || '';
  }
  nameInput.addEventListener('input',()=>{nameEdited=true;});
  accountLabel?.addEventListener('bw-account-name-changed',()=>{
    if(dialog.open)prefillName();
  });
  launch.addEventListener('click',()=>{
    prefillName();
    if(!dialog.open)dialog.showModal();
  });
  document.getElementById('bw-feedback-close').addEventListener('click',()=>dialog.close());
  for(const button of form.querySelectorAll('[data-format]')){
    button.addEventListener('click',()=>{
      const text=form.elements.message,{selectionStart:start,selectionEnd:end}=text;
      const selected=text.value.slice(start,end);
      const mark=button.dataset.format;
      const inserted=mark==='liste' ? (start && text.value[start-1]!=='\n'?'\n':'')+(selected || 'Listeneintrag').split('\n').map(line=>'- '+line).join('\n')
        : mark+(selected || 'Text')+mark;
      text.setRangeText(inserted,start,end,'select');text.focus();
    });
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const send=form.querySelector('button[type="submit"]');
    if(send.disabled || globalThis.bwAccess && !globalThis.bwAccess.has('feedback-senden'))return;
    const name=form.elements.name.value.trim(),message=form.elements.message.value.trim();
    const type=form.elements.type.value,file=form.elements.screenshot.files[0];
    if(!name || !message){status(output,'Bitte Namen und Beschreibung eingeben.');return;}
    if(file && (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type) || file.size>10*1024*1024)){
      status(output,'Bitte einen Screenshot als PNG, JPG, WebP oder GIF mit höchstens 10 MB wählen.');return;
    }
    const view=form.elements.feedbackView.value;
    const feature=form.elements.feedbackFunction.value;
    const page=[launch.dataset.page,view && 'Ansicht: '+view,feature && 'Funktion: '+feature].filter(Boolean).join(' · ');
    send.disabled=true;
    status(output,'Feedback wird gespeichert …');
    try{
      const sdk=await connect();
      const rowData={Art:type,Name:name,Nachricht:page+'\n\n'+message,Seite:page,Status:'Neu'};
      if(file){
        status(output,'Screenshot wird hochgeladen …');
        const attachment=await sdk.uploadFile({file});
        if(!attachment?.url)throw Error('Der Screenshot konnte nicht hochgeladen werden.');
        rowData.Screenshot=[attachment];
      }
      const {data}=await sdk.addRow({tableName,rowData});
      if(!data?.row?._id)throw Error('Speicherung nicht bestätigt. Bitte vor erneutem Senden prüfen, ob der Eintrag vorhanden ist.');
      form.reset();nameEdited=false;prefillName();status(output,'Feedback wurde gesendet.');
    }catch(error){status(output,errorText(error));}
    finally{send.disabled=false;}
  });
  if(!inbox || !globalThis.bwAccess?.has('feedback-eingang'))return;
  const list=inbox.querySelector('[data-feedback-list]');
  const note=inbox.querySelector('[data-feedback-status]');
  const reload=inbox.querySelector('[data-feedback-reload]');
  const statusFilters=inbox.querySelector('[data-feedback-status-filters]');
  const kindFilter=inbox.querySelector('[data-feedback-kind]');
  const pageFilter=inbox.querySelector('[data-feedback-page]');
  const query=inbox.querySelector('[data-feedback-search]');
  const count=inbox.querySelector('[data-feedback-count]');
  const hiddenStates=new Set();
  const canWrite=globalThis.bwAccess.has('feedback-status');
  let loaded=false,saving=false,snapshot;
  const normal=value=>String(value??'').trim().toLocaleLowerCase('de');

  async function read(sdk){
    const rows=[];
    let columns=new Map();
    for(let start=0;;){
      const {data}=await sdk.listRows({tableName,start,limit:100});
      if(!Array.isArray(data?.results))throw Error('Ungültige Tabellenantwort für „'+tableName+'“.');
      if(Array.isArray(data.metadata) && data.metadata.length)columns=new Map(data.metadata.map(column=>[column.name,column]));
      rows.push(...data.results);
      if(data.results.length<100)return {rows,columns};
      start+=data.results.length;
    }
  }
  function value(row,columns,name){
    const column=columns.get(name),fallback=feedbackColumns[name];
    const raw=row[name] ?? row[column?.key ?? fallback?.key];
    const options=column?.data?.options ?? column?.options ?? fallback?.options;
    return options?.find(entry=>String(entry.id)===String(raw?.id ?? raw))?.name ?? raw?.name ?? raw;
  }
  function formatted(text){
    const container=element('div');
    let list=null;
    for(const line of String(text ?? '').split(/\r?\n/)){
      if(line.startsWith('- ')){
        if(!list){list=element('ul');container.append(list);}
      }else list=null;
      const target=element(list?'li':'p');
      for(const token of (list?line.slice(2):line).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/u)){
        if(token.startsWith('**') && token.endsWith('**') && token.length>4)target.append(element('strong',token.slice(2,-2)));
        else if(token.startsWith('*') && token.endsWith('*') && token.length>2)target.append(element('em',token.slice(1,-1)));
        else target.append(document.createTextNode(token));
      }
      (list || container).append(target);
    }
    return container;
  }
  function optionsFor(columns,name){
    const column=columns.get(name);
    return (column?.data?.options ?? column?.options ?? feedbackColumns[name].options).map(entry=>entry.name);
  }
  function fillSelect(select,label,values){
    const before=select.value;
    select.replaceChildren(new Option(label,''),...values.map(value=>new Option(value,value)));
    select.value=values.includes(before)?before:'';
  }
  function basePage(page){
    return String(page ?? '').split(/ · (?:Ansicht|Funktion): /,1)[0];
  }
  function renderFilters({rows,columns}){
    const choices=name=>[...new Set([...optionsFor(columns,name),...rows.map(row=>value(row,columns,name))].filter(Boolean))];
    statusFilters.replaceChildren();
    for(const state of [...new Set([...choices('Status'),...rows.map(row=>value(row,columns,'Status') || 'Ohne Status')])]){
      const label=element('label'),check=element('input');
      check.type='checkbox';check.checked=!hiddenStates.has(state);
      check.addEventListener('change',()=>{
        if(check.checked)hiddenStates.delete(state);else hiddenStates.add(state);
        draw();
      });
      label.append(check,document.createTextNode(state));statusFilters.append(label);
    }
    fillSelect(kindFilter,'Alle Arten',choices('Art'));
    fillSelect(pageFilter,'Alle Seiten',[...new Set(choices('Seite').map(basePage))].sort((a,b)=>a.localeCompare(b,'de')));
  }
  async function changeStatus(row,next,view){
    if(saving || reload.disabled || !canWrite || !row._id || next===view.badge.dataset.state)return;
    saving=true;reload.disabled=true;
    view.tr.setAttribute('aria-busy','true');
    status(note,'Status wird gespeichert …');
    try{
      const sdk=await connect();
      await sdk.updateRow({tableName,rowId:row._id,rowData:{Status:next}});
      const result=await read(sdk);
      const updated=result.rows.find(item=>item._id===row._id);
      if(!updated || value(updated,result.columns,'Status')!==next)throw Error('Der neue Status konnte nicht bestätigt werden. Bitte aktualisieren.');
      snapshot=result;
      view.badge.textContent=view.badge.dataset.state=next;
      for(const button of view.buttons.children)
        button.setAttribute('aria-disabled',String(button.dataset.feedbackAction===next));
      count.textContent=view.body.rows.length+' von '+result.rows.length+' Meldungen';
      status(note,'Status auf '+next+' gesetzt.');
    }catch(error){status(note,errorText(error));}
    finally{saving=false;reload.disabled=false;view.tr.removeAttribute('aria-busy');}
  }
  function draw(){
    if(!snapshot)return;
    const {rows,columns}=snapshot;
    const table=element('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of ['Status','Kontext','Meldung',...(canWrite?['Aktionen']:[])]){
      const th=element('th',label);th.scope='col';head.append(th);
    }
    const wanted=normal(query.value);
    let shown=0;
    for(const row of [...rows].reverse()){
      const get=name=>value(row,columns,name);
      const state=get('Status') || 'Ohne Status';
      const text=get('Nachricht')?.text ?? get('Nachricht');
      if(hiddenStates.has(state) || kindFilter.value && get('Art')!==kindFilter.value ||
        pageFilter.value && basePage(get('Seite'))!==pageFilter.value ||
        wanted && !normal([get('Name'),text,get('Seite'),get('Art')].join(' ')).includes(wanted))continue;
      shown++;
      const tr=body.insertRow(),badge=element('span',state);
      badge.className='feedback-status-badge';badge.dataset.state=state;
      const statusCell=tr.insertCell();
      statusCell.className='feedback-state';statusCell.append(badge);
      const context=tr.insertCell();context.className='feedback-entry-context';
      context.append(element('strong',get('Seite') || '—'),element('span',[get('Art'),get('Name')].filter(Boolean).join(' · ') || '—'));
      const message=tr.insertCell(),preview=element('div');
      message.className='feedback-message-cell';
      preview.className='feedback-message';preview.append(formatted(text));
      for(const file of Array.isArray(get('Screenshot'))?get('Screenshot'):[]){
        try{
          const url=new URL(file.url,location.href);
          if(url.origin!==location.origin || !['https:','http:'].includes(url.protocol))continue;
          const link=element('a',file.name || 'Screenshot öffnen');
          link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';preview.append(link);
        }catch{}
      }
      message.append(preview);
      if(canWrite){
        const actions=tr.insertCell(),buttons=element('div');
        buttons.className='feedback-actions';
        for(const next of ['Gesehen','Umgesetzt']){
          const button=element('button',next);
          button.type='button';button.dataset.feedbackAction=next;
          button.disabled=!row._id;
          button.setAttribute('aria-disabled',String(next===state));
          button.addEventListener('click',()=>changeStatus(row,next,{tr,badge,buttons,body}));buttons.append(button);
        }
        actions.append(buttons);
      }
    }
    if(!shown){
      const empty=body.insertRow().insertCell();empty.colSpan=canWrite?4:3;
      empty.textContent=rows.length?'Keine Meldung entspricht den Filtern.':'Noch kein Feedback vorhanden.';
    }
    list.replaceChildren(table);
    count.textContent=shown+' von '+rows.length+' Meldungen';
  }
  async function refresh(){
    if(reload.disabled)return;
    reload.disabled=true;status(note,'Feedback wird geladen …');
    try{
      const sdk=await connect();
      snapshot=await read(sdk);
      renderFilters(snapshot);draw();loaded=true;
      status(note,'');
    }catch(error){status(note,errorText(error));}
    finally{reload.disabled=false;}
  }
  for(const filter of [kindFilter,pageFilter])filter.addEventListener('change',draw);
  query.addEventListener('input',draw);
  reload.addEventListener('click',refresh);
  inbox.addEventListener('bw-admin-section-open',()=>{if(!loaded)void refresh();});
})();
