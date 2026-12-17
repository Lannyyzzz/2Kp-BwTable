'use strict';
for(const table of ['Buchungen','Feinplanung']){
  schema[table].Dateien=['Dateien',{}];
  schema[table]['Teilnehmer extern']=['Teilnehmer extern',{}];
}
schema.Module.Ausbilder=['xzet',{}];
schema.Unterricht.Ausbilder=['esAN',{}];

function trainingAttachments(table,record){
  const area=node('details',null,'card');
  area.append(node('summary','Dateien · '+items(record.Dateien).length));
  const links=node('ul');
  function draw(files){
    links.replaceChildren();
    for(const file of items(files)){
      try{
        const url=new URL(file.url,location.href);
        if(!['https:','http:'].includes(url.protocol))continue;
        const line=node('li'),a=node('a',file.name || 'Datei öffnen');
        a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
        line.append(a);links.append(line);
      }catch{}
    }
  }
  draw(record.Dateien);area.append(links);
  if(!trainingPermission('dateien-hochladen'))return area;
  const form=node('form',null,'training-attachment-upload toolbar');
  const label=node('label','Dateien auswählen'),input=node('input'),submit=node('button','Anhängen'),status=node('p');
  input.type='file';input.multiple=true;input.required=true;
  label.append(input);status.setAttribute('role','status');form.append(label,submit,status);area.append(form);
  if(trainingColumns.get(table)?.get('Dateien')?.type!=='file'){
    input.disabled=submit.disabled=true;
    status.textContent='Bitte die Dateispalte „Dateien“ in '+table+' anlegen und für die HTML-Seite freigeben.';
  }
  let pending=[];
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy || !fineAccess() || !trainingPermission('dateien-hochladen'))return;
    busy=true;input.disabled=submit.disabled=true;status.textContent='Dateien werden gespeichert …';
    try{
      const latest=(await loadTable(table)).get(record._id);
      if(!latest || !trainingRowVisible(table,latest))throw Error('Der Datensatz ist nicht verfügbar.');
      {
        for(const file of [...input.files].slice(pending.length)){
          const uploaded=await sdk.uploadFile({file});
          if(!uploaded?.url)throw Error('Upload nicht bestätigt: '+file.name);
          pending.push(uploaded);
        }
      }
      const fresh=(await loadTable(table)).get(record._id);
      if(!fresh || !trainingRowVisible(table,fresh))throw Error('Der Datensatz wurde inzwischen geändert.');
      const files=new Map(items(fresh.Dateien).map(file=>[file.url,file]));
      pending.forEach(file=>files.set(file.url,file));
      await sdk.updateRow({tableName:table,rowId:record._id,rowData:{Dateien:[...files.values()]}});
      const saved=(await loadTable(table)).get(record._id);
      if(!pending.every(file=>items(saved?.Dateien).some(entry=>entry.url===file.url)))throw Error('Anhänge konnten nicht bestätigt werden.');
      record.Dateien=saved.Dateien;
      const cached=byRow(table,record._id);
      if(cached)cached.Dateien=saved.Dateien;
      draw(saved.Dateien);area.firstElementChild.textContent='Dateien · '+items(saved.Dateien).length;
      pending=[];form.reset();status.textContent='Dateien angehängt.';
    }catch(error){status.textContent=error.message||'Dateien konnten nicht gespeichert werden.';}
    finally{busy=false;input.disabled=submit.disabled=false;}
  });
  input.addEventListener('change',()=>{pending=[];});
  return area;
}
