'use strict';
(()=>{
  const launch=document.getElementById('bw-feedback-open');
  const dialog=document.getElementById('bw-feedback-dialog');
  const form=document.getElementById('bw-feedback-form');
  const output=document.getElementById('bw-feedback-result');
  const tableName='Feedback';
  const sdk=globalThis.bwDashboardSession?.sdk;
  if(!sdk || !globalThis.bwDashboardSession.profile)return;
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
})();
