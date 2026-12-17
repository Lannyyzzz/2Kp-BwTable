'use strict';
(()=>{
  const access=globalThis.bwAccess;
  if(!access?.has('todo-ansehen'))return;
  const get=id=>document.getElementById(id);
  const tableName='Verwaltungsaufgaben';
  const exportColumns={"Titel": {"key": "0000", "options": []}, "Notiz": {"key": "TIvU", "options": []}, "Status": {"key": "lPy1", "options": [{"id": "711347", "name": "Neu"}, {"id": "658473", "name": "Abgeschlossen"}]}};
  const canCreate=access.has('todo-anlegen'),canChangeStatus=access.has('todo-status');
  const canEdit=access.has('todo-bearbeiten'),canDelete=access.has('todo-loeschen');
  const hasActions=canChangeStatus || canEdit || canDelete;
  const panel=get('bw-todo-panel'),form=get('todo-form'),rows=get('todo-rows'),filter=get('todo-filter');
  const title=get('todo-title'),note=get('todo-note'),message=get('todo-message');
  const refresh=get('todo-refresh'),add=get('todo-add');
  const dialog=get('todo-edit-dialog'),editForm=get('todo-edit-form');
  const editTitle=get('todo-edit-title'),editNote=get('todo-edit-note');
  const editMessage=get('todo-edit-message'),editSave=get('todo-edit-save');
  let sdkPromise,records=[],columns=new Map(),loaded=false,busy=false,editingId;
  form.hidden=!canCreate;
  get('todo-actions-heading').hidden=!hasActions;

  async function connect(){
    if(!sdkPromise){
      sdkPromise=(async()=>{
        const sdk=new HTMLPageSDK();
        await sdk.init();
        return sdk;
      })().catch(error=>{sdkPromise=null;throw error;});
    }
    return sdkPromise;
  }
  async function read(sdk){
    const result=[];
    const fields=new Map();
    for(let start=0;;){
      const {data}=await sdk.listRows({tableName,start,limit:100});
      if(!Array.isArray(data?.results))throw Error('Ungültige Tabellenantwort für „'+tableName+'“.');
      for(const column of data.metadata || [])fields.set(column.name,column);
      result.push(...data.results);
      if(data.results.length<100)break;
      start+=data.results.length;
    }
    records=result;columns=fields;loaded=true;
  }
  function value(row,name){
    const column=columns.get(name),fallback=exportColumns[name];
    const raw=row[name] ?? row[column?.key ?? fallback?.key];
    const options=column?.data?.options ?? column?.options ?? fallback?.options;
    return (Array.isArray(options)?options.find(item=>String(item.id)===String(raw?.id ?? raw))?.name:undefined) ?? raw?.name ?? raw?.text ?? raw;
  }
  function errorText(error){
    const status=Number(error?.response?.status);
    if(status===403 || status===404)return 'BwTable meldet HTTP '+status+'. Bitte Tabelle „'+tableName+'“ und deren Freigaben für die Verwaltungsseite prüfen.';
    return error?.message || 'Der Vorgang ist fehlgeschlagen.';
  }
  function addAction(cell,record,text,action){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=text;
    button.disabled=busy || !record._id;
    button.addEventListener('click',action);
    cell.append(button);
    return button;
  }
  function render(){
    rows.replaceChildren();
    for(const record of [...records].reverse()){
      const current=value(record,'Status') || 'Ohne Status';
      if(filter.value && filter.value!==current)continue;
      const row=rows.insertRow();
      row.insertCell().textContent=value(record,'Titel') || '—';
      row.insertCell().textContent=value(record,'Notiz') || '—';
      const badge=document.createElement('span');
      badge.className='feedback-status-badge';
      badge.dataset.state=current;
      badge.textContent=current;
      row.insertCell().append(badge);
      if(hasActions){
        const actions=row.insertCell();
        actions.className='todo-row-actions';
        if(canEdit)addAction(actions,record,'Bearbeiten',()=>openEditor(record)).dataset.todoEdit='';
        if(canChangeStatus){
          const next=current==='Abgeschlossen'?'Neu':'Abgeschlossen';
          addAction(actions,record,next==='Neu'?'Wieder auf Neu setzen':'Abschließen',()=>setStatus(record._id,next)).dataset.todoAction=next;
        }
        if(canDelete){
          const remove=addAction(actions,record,'×',()=>deleteTask(record));
          remove.dataset.todoDelete='';
          remove.setAttribute('aria-label','Löschen: '+(value(record,'Titel') || 'Offener Punkt'));
        }
      }
    }
    if(!rows.rows.length){
      const empty=rows.insertRow().insertCell();
      empty.colSpan=hasActions?4:3;
      empty.textContent=loaded?'Keine Punkte für diesen Status.':'Noch keine Daten geladen.';
    }
  }
  function lock(value){
    busy=value;refresh.disabled=value;add.disabled=value || !loaded;
    editSave.disabled=value;
    render();
  }
  async function load(){
    if(busy)return;
    lock(true);message.textContent='To-dos werden geladen …';
    try{await read(await connect());message.textContent='';}
    catch(error){message.textContent=errorText(error);}
    finally{lock(false);}
  }
  async function setStatus(id,next){
    if(busy || !canChangeStatus)return;
    lock(true);message.textContent='Status wird gespeichert …';
    try{
      const sdk=await connect();
      await sdk.updateRow({tableName,rowId:id,rowData:{Status:next}});
      await read(sdk);
      if(!records.some(row=>row._id===id && value(row,'Status')===next))
        throw Error('Status konnte beim Nachlesen nicht bestätigt werden. Bitte aktualisieren.');
      message.textContent='Status auf '+next+' gesetzt.';
    }catch(error){message.textContent=errorText(error);}
    finally{lock(false);}
  }
  function openEditor(record){
    if(busy || !canEdit || !record._id)return;
    editingId=record._id;
    editTitle.value=value(record,'Titel') ?? '';
    editNote.value=value(record,'Notiz') ?? '';
    editMessage.textContent='';
    dialog.showModal();
  }
  get('todo-edit-cancel').addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{editingId=undefined;});
  editForm.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy || !canEdit || !editingId)return;
    const rowId=editingId;
    const topic=editTitle.value.trim(),description=editNote.value.trim();
    if(!topic){editTitle.focus();return;}
    lock(true);editMessage.textContent='Änderungen werden gespeichert …';
    try{
      const sdk=await connect();
      await sdk.updateRow({tableName,rowId,rowData:{Titel:topic,Notiz:description}});
      dialog.close();
      message.textContent='Änderungen wurden an BwTable gesendet.';
      try{
        await read(sdk);
        const row=records.find(item=>item._id===rowId);
        if(!row || value(row,'Titel')!==topic || (value(row,'Notiz') ?? '')!==description){
          throw Error('Änderungen beim Nachlesen nicht bestätigt. Bitte aktualisieren.');
        }
        message.textContent='Titel und Notiz gespeichert.';
      }catch(error){message.textContent+=' '+errorText(error);}
    }catch(error){editMessage.textContent=errorText(error);}
    finally{lock(false);}
  });
  async function deleteTask(record){
    if(busy || !canDelete || !record._id)return;
    const topic=value(record,'Titel') || 'Offener Punkt';
    if(!window.confirm('„'+topic+'“ aus Verwaltungsaufgaben löschen?'))return;
    lock(true);message.textContent='Offener Punkt wird gelöscht …';
    try{
      const sdk=await connect();
      await sdk.deleteRow({tableName,rowId:record._id});
      try{
        await read(sdk);
        if(records.some(item=>item._id===record._id)){
          throw Error('Löschen beim Nachlesen nicht bestätigt. Bitte aktualisieren.');
        }
        message.textContent='Offener Punkt gelöscht.';
      }catch(error){message.textContent='BwTable hat den Löschaufruf angenommen. '+errorText(error);}
    }catch(error){message.textContent=errorText(error);}
    finally{lock(false);}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy || !canCreate || !loaded)return;
    const topic=title.value.trim(),description=note.value.trim();
    if(!topic){title.focus();return;}
    lock(true);message.textContent='Offener Punkt wird gespeichert …';
    try{
      const sdk=await connect();
      const {data}=await sdk.addRow({tableName,rowData:{Titel:topic,Notiz:description,Status:'Neu'}});
      const id=data?.row?._id;
      if(!id)throw Error('Speicherung nicht bestätigt. Bitte vor erneutem Senden aktualisieren und die Tabelle prüfen.');
      form.reset();
      message.textContent='Offener Punkt angelegt.';
      try{await read(sdk);}
      catch(error){message.textContent+=' Anzeige konnte nicht aktualisiert werden. '+errorText(error);}
    }catch(error){message.textContent=errorText(error);}
    finally{lock(false);}
  });
  refresh.addEventListener('click',load);
  filter.addEventListener('change',render);
  panel.addEventListener('bw-admin-section-open',()=>{if(!loaded)void load();});
})();
