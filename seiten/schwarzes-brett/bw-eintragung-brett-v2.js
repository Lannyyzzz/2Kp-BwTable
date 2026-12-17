'use strict';

globalThis.bwEintragungBrett = (() => {
  const $ = id=>document.getElementById(id);
  const a = globalThis.bwAccess;
  const signedIn = !a.guest && !!a.personId;
  const has = suffix=>signedIn && a.has('eintragungslisten-'+suffix);
  let data, bound = false;

  function setOptions(select, placeholder, entries) {
    const previous = select.multiple ? [...select.selectedOptions].map(item=>item.value) : [select.value];
    select.replaceChildren(...(select.multiple?[]:[new Option(placeholder,'')]),
      ...entries.map(([value,label])=>new Option(label,value)));
    for (const option of select.options) option.selected=previous.includes(option.value);
    if (!select.multiple && !select.value) select.value='';
    select.dispatchEvent(new Event('info-people-updated'));
  }
  function refreshView() {
    bwEintragungslisten.render($('bw-eintragung-listen'),data,{onChange:refreshView,openNames:true});
    const rows=data.rows();
    const sorted=entries=>[...entries].sort((a,b)=>a[1].localeCompare(b[1],'de'));
    const options=sorted(rows.map(row=>[row.id,row.title+' · '+data.station(row)]));
    for (const id of ['bw-eintragung-hinzufuegen','bw-eintragung-entfernen','bw-eintragung-loeschen']) {
      const form=$(id);
      if (form.hidden) continue;
      const available=id.endsWith('-entfernen') ? options.filter(([key])=>data.canSeeNames(rows.find(row=>row.id===key))) : options;
      setOptions(form.elements.liste,'Liste auswählen',available);
    }
    const people=sorted(data.people());
    const create=$('bw-eintragung-erstellen'), add=$('bw-eintragung-hinzufuegen');
    if (!create.hidden) setOptions(create.elements.meldestelle,'Meldestelle auswählen',people);
    if (!add.hidden) {
      const row=rows.find(row=>row.id===add.elements.liste.value);
      setOptions(add.elements.personen,'',row?people.filter(([id])=>!row.members.includes(id)):[]);
    }
    const remove=$('bw-eintragung-entfernen');
    if (!remove.hidden) {
      const row=rows.find(row=>row.id===remove.elements.liste.value);
      setOptions(remove.elements.personen,'',row && data.canSeeNames(row) ? sorted(row.members.map(id=>[id,data.name(row,id)])) : []);
    }
  }

  function bind(suffix, action) {
    const form=$('bw-eintragung-'+suffix);
    form.hidden=!has(suffix);
    if (form.hidden) return;
    const fieldset=form.querySelector('fieldset'), status=form.querySelector('output');
    form.elements.liste?.addEventListener('change',()=>refreshView());
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (fieldset.disabled || !data || !has(suffix)) return;
      fieldset.disabled=true;
      status.textContent='Wird gespeichert …';
      try {
        const updated=await action(form.elements);
        if (updated===false) { status.textContent=''; return; }
        form.reset();
        refreshView();
        status.textContent='Änderung gespeichert.';
      } catch(error) {
        try { await data.load(); refreshView(); } catch {}
        status.textContent=error.message;
      } finally { fieldset.disabled=false; }
    });
  }

  async function load(sdk) {
    if (!['ansehen','erstellen','hinzufuegen','entfernen','loeschen'].some(has)) return;
    data ??= bwEintragungslisten.connect({sdk,personId:a.personId,has:a.has,
      ownName:()=>$('bw-current-user')?.dataset.accountName});
    if (!bound) {
      const selected=select=>[...select.selectedOptions].map(option=>option.value);
      bind('erstellen',fields=>data.create({title:fields.titel.value.trim(),
        stationId:fields.meldestelle.value,note:fields.hinweis.value.trim(),
        date:fields.datum.value,place:fields.ort.value.trim()}));
      bind('hinzufuegen',fields=>data.change(fields.liste.value,selected(fields.personen),true));
      bind('entfernen',fields=>{
        const row=data.rows().find(row=>row.id===fields.liste.value);
        if (!row || !data.canSeeNames(row)) throw Error('Für diese Namensliste fehlt die Freigabe.');
        return data.change(row.id,selected(fields.personen),false);
      });
      bind('loeschen',fields=>{
        const row=data.rows().find(row=>row.id===fields.liste.value);
        if (!row) throw Error('Bitte eine Eintragungsliste auswählen.');
        if (!confirm('„'+row.title+'“ und alle zugehörigen Einträge endgültig löschen?')) return false;
        return data.removeList(row.id);
      });
      bound=true;
    }
    try {
      await data.load();
      refreshView();
      $('bw-eintragung-fehler').textContent='';
    } catch(error) { $('bw-eintragung-fehler').textContent=error.message; $('info-correction-message').textContent=error.message; }
  }
  return {has,load,
    showEntry:()=>['erstellen','hinzufuegen'].some(has),
    showCorrection:()=>['entfernen','loeschen'].some(has)};
})();
