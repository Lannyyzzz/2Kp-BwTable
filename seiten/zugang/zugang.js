'use strict';

(() => {
  const access=globalThis.bwAccess;
  const {tableName,sections,snapshot,collaboratorChoices,payloadFor,duplicateFor}=globalThis.zugangData;
  const $=id=>document.getElementById(id);
  const form=$('zugang-form'), host=$('zugang-fields'), save=$('zugang-save'), refresh=$('zugang-refresh');
  const status=$('zugang-status'), confirm=$('zugang-confirm-name'), nameWarning=$('zugang-same-name');
  const controls=new Map();
  let accounts=new Map(), ready=false, busy=false, unknownWrite=false;
  const allowed=()=>access.personId && access.has('seite') && access.has('zugang-anlegen');
  const values=()=>new Map([...controls].map(([key,control])=>[key,control.value.trim()]));
  const say=(message,error=false)=>{
    status.textContent=message;
    status.dataset.error=String(error);
  };

  function updateButtons() {
    save.disabled=!ready || busy || unknownWrite || !allowed();
    refresh.disabled=busy;
    host.inert=busy;
  }

  function render(columns,previous,initial) {
    controls.clear();
    host.replaceChildren();
    const missing=[];
    for(const section of sections) {
      const group=document.createElement('fieldset');
      const legend=document.createElement('legend');
      legend.textContent=section.title;
      group.append(legend);
      let count=0;
      for(const field of section.fields) {
        const column=columns.get(field.key);
        const title=field.label ?? field.name;
        if(!column || column.type==='single-select' && !column.options.length || column.type==='collaborator' && !accounts.size) {
          missing.push(title);
          continue;
        }
        const label=document.createElement('label');
        label.textContent=title+(field.required?' *':'');
        const choices=column.type==='single-select' ? column.options.map(value=>[value,value])
          : column.type==='collaborator' ? [...accounts].map(([id,account])=>[account.label,id]) : null;
        const control=document.createElement(choices?'select':'input');
        control.name=field.key;
        control.required=!!field.required;
        control.dataset.field=field.key;
        if(choices) {
          control.add(new Option('—',''));
          for(const [text,value] of choices)control.add(new Option(text,value));
        }else control.type=column.type;
        const initialValue=initial && column.options.includes(field.preferred)?field.preferred:'';
        control.value=previous.get(field.key) ?? initialValue;
        controls.set(field.key,control);
        label.append(control);
        group.append(label);
        count++;
      }
      if(count)host.append(group);
    }
    const note=$('zugang-columns');
    note.hidden=!missing.length;
    note.textContent=missing.length?'Derzeit nicht zur Eingabe verfügbar: '+missing.join(', ')+'.':'';
  }

  async function load() {
    if(busy || !allowed())return;
    busy=true;
    updateButtons();
    const before=values();
    say('Felder werden geladen …');
    try {
      const {columns}=await snapshot(access.sdk);
      if(columns.has('681e')) {
        try { accounts=collaboratorChoices(await access.sdk.listCollaborators()); }
        catch { accounts=new Map(); }
      }
      render(columns,before,!ready);
      ready=true;
      form.hidden=false;
      say(unknownWrite ? 'Bitte in 2Kp Personal prüfen, ob der letzte Eintrag angelegt wurde. Öffne anschließend die Seite neu.' : '',unknownWrite);
    } catch (error) {
      say(error.message || 'Die Felder konnten nicht geladen werden.',true);
    } finally {
      busy=false;
      updateButtons();
    }
  }

  form.addEventListener('input',event=>{
    if(event.target.dataset.field && !nameWarning.hidden) {
      nameWarning.hidden=true;
      confirm.checked=false;
    }
  });

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!allowed() || !ready || busy || unknownWrite)return;
    const entered=values();
    busy=true;
    updateButtons();
    let writing=false;
    try {
      say('Personaleintrag wird geprüft …');
      const fresh=await snapshot(access.sdk);
      const data=payloadFor(entered,fresh.columns,accounts);
      const duplicate=duplicateFor(entered,fresh,accounts);
      if(duplicate.block)throw Error(duplicate.block);
      if(duplicate.named && !confirm.checked) {
        nameWarning.hidden=false;
        confirm.focus();
        say('Eine Person mit demselben Namen ist bereits eingetragen. Bitte prüfe, ob es sich um einen anderen Zugang handelt.');
        return;
      }
      writing=true;
      const response=await access.sdk.addRow({tableName,rowData:data});
      const rowId=response?.data?.row?._id;
      if(response?.data?.error || !rowId)throw Error('Anlegen wurde nicht eindeutig bestätigt.');
      render(fresh.columns,new Map(),true);
      nameWarning.hidden=true;
      confirm.checked=false;
      say([entered.get('j3t1'),entered.get('0000')].join(' ')+' wurde in 2Kp Personal angelegt.');
      controls.get('0000')?.focus();
    } catch(error) {
      const code=error.response?.status;
      if(writing && !(Number(code)>=400 && Number(code)<500)) {
        unknownWrite=true;
        say('BwTable hat das Anlegen nicht eindeutig bestätigt. Prüfe den Eintrag zuerst in 2Kp Personal und öffne danach diese Seite neu.',true);
      }else if(Number(code)===403) {
        say('BwTable hat das Anlegen verweigert. Prüfe die Tabellenfreigabe für diese Seite.',true);
      }else {
        say(writing?'BwTable hat den Eintrag abgelehnt. Prüfe die Eingaben und Spaltenfreigaben.':error.message,true);
      }
    } finally {
      busy=false;
      updateButtons();
    }
  });
  refresh.addEventListener('click',load);
  void load();
})();
