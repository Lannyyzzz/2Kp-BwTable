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
    if(send.disabled)return;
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
  if(!inbox)return;
  const list=inbox.querySelector('[data-feedback-list]');
  const note=inbox.querySelector('[data-feedback-status]');
  const reload=inbox.querySelector('[data-feedback-reload]');
  let loaded=false;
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
  function draw(rows,columns,sdk){
    list.replaceChildren();
    const statusColumn=columns.get('Status');
    const choices=(statusColumn?.data?.options ?? statusColumn?.options)?.map(entry=>entry.name) ?? feedbackColumns.Status.options.map(entry=>entry.name);
    for(const row of [...rows].reverse()){
      const get=name=>value(row,columns,name);
      const item=element('details'),summary=element('summary',[get('Status'),get('Art'),get('Seite'),get('Name')].filter(Boolean).join(' · ') || 'Feedback');
      item.append(summary,formatted(get('Nachricht')?.text ?? get('Nachricht')));
      for(const file of Array.isArray(get('Screenshot'))?get('Screenshot'):[]){
        try{
          const url=new URL(file.url,location.href);
          if(url.origin!==location.origin || !['https:','http:'].includes(url.protocol))continue;
          const link=element('a',file.name || 'Screenshot öffnen');
          link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';item.append(link);
        }catch{}
      }
      const label=element('label','Status '),select=element('select'),initial=get('Status');
      select.append(new Option('Status auswählen',''),...[...new Set([...choices,...(initial?[initial]:[])])].map(choice=>new Option(choice,choice)));
      select.value=initial || '';
      const save=element('button','Status speichern'),feedback=element('p');
      save.type='button';feedback.setAttribute('role','status');
      save.addEventListener('click',async()=>{
        if(save.disabled || !select.value || !row._id)return;
        save.disabled=select.disabled=true;
        const next=select.value;
        try{
          await sdk.updateRow({tableName,rowId:row._id,rowData:{Status:next}});
          const result=await read(sdk),updated=result.rows.find(item=>item._id===row._id);
          if(!updated || value(updated,result.columns,'Status')!==next)throw Error('Der neue Status konnte nicht bestätigt werden.');
          summary.textContent=[next,get('Art'),get('Seite'),get('Name')].filter(Boolean).join(' · ');
          status(feedback,'Status gespeichert.');
        }catch(error){status(feedback,errorText(error));}
        finally{save.disabled=select.disabled=false;}
      });
      label.append(select);item.append(label,save,feedback);list.append(item);
    }
  }
  async function refresh(){
    if(reload.disabled)return;
    reload.disabled=true;status(note,'Feedback wird geladen …');
    try{
      const sdk=await connect(),result=await read(sdk);
      draw(result.rows,result.columns,sdk);loaded=true;
      status(note,result.rows.length?result.rows.length+' Einträge':'Noch kein Feedback vorhanden.');
    }catch(error){status(note,errorText(error));}
    finally{reload.disabled=false;}
  }
  reload.addEventListener('click',refresh);
  const tab=document.getElementById('bw-feedback-tab');
  const access=document.getElementById('bw-access-panel');
  const accessTab=document.getElementById('bw-access-tab');
  function showFeedback(open){
    inbox.hidden=!open;access.hidden=open;
    tab.setAttribute('aria-pressed',String(open));accessTab.setAttribute('aria-pressed',String(!open));
    if(open && !loaded)void refresh();
  }
  tab.addEventListener('click',()=>showFeedback(true));
  accessTab.addEventListener('click',()=>showFeedback(false));
})();
