'use strict';

globalThis.bwPlanungsdaten = (() => {
  const field = 'Planungsdaten';
  const date = value => String(value ?? '').replace('T', ' ').slice(0, 16);
  const title = row => String(row.Bezeichnung ?? '').trim();
  const ids = value => (Array.isArray(value) ? value : value ? [value] : [])
    .map(item => typeof item === 'string' ? item : item?.row_id ?? item?._id ?? item?.id)
    .filter(Boolean);
  function parse(value) {
    try {
      return JSON.parse(value?.text ?? value) ?? null;
    } catch {
      return null;
    }
  }
  function plan(row) {
    const data = parse(row[field]);
    return data?.version === 1 && Array.isArray(data.roles) && Array.isArray(data.tasks)
      && Array.isArray(data.participants) ? data : null;
  }
  function linkedParticipants(row) {
    return ids(row.Teilnehmer_Planung ?? row.CD41);
  }
  function participants(row, data = plan(row)) {
    const linked = linkedParticipants(row);
    const exposed = row.Teilnehmer_Planung !== undefined || row.CD41 !== undefined;
    return data?.participantsLinked && exposed || linked.length
      ? linked : ids(data?.participants);
  }
  function members(data) {
    return [...new Set([...data.participants, ...data.roles.flatMap(role => role.people)])];
  }
  function status(data) {
    const started = members(data).length || data.tasks.some(task => task.done);
    const complete = data.roles.every(role => role.people.length >= role.minimum)
      && data.tasks.every(task => !task.required || task.done) && data.participants.length > 0;
    return complete ? 'ready' : started ? 'progress' : 'empty';
  }
  function checked(response) {
    if (!response || response.error || response.success === false || response.data?.error || response.data?.success === false) {
      throw Error('BwTable hat die Aktion abgelehnt.');
    }
    return response.data;
  }
  const fallbackKeys = {"Vorhaben": {"Bezeichnung": "0000", "Kategorie": "CS36", "Beginn": "3l5t", "Ende": "U643", "Planungsdaten": "hWvX", "Teilnehmer_Planung": "CD41"}, "Planungsvorlagen": {"Name": "0000", "Kategorie": "4Y2t", "Vorlagendaten": "l9p8"}, "2Kp Personal": {"Name": "0000", "Vorname": "j3t1", "Zusatz ATN": "yt86"}};
  async function read(sdk, tableName) {
    const rows = [];
    const columns = new Map();
    for (let start = 0;;) {
      const data = checked(await sdk.listRows({tableName, start, limit:100}));
      if (!Array.isArray(data?.results)) throw Error('Tabelle „'+tableName+'“ konnte nicht geladen werden.');
      for (const column of data.metadata ?? []) columns.set(column.name, column);
      for (const raw of data.results) {
        const row = {...raw};
        for (const [name, column] of columns) row[name] = Object.hasOwn(raw,name) ? raw[name] : raw[column.key];
        for (const [name,key] of Object.entries(fallbackKeys[tableName] ?? {})) {
          if (row[name] === undefined) row[name] = raw[key];
        }
        rows.push(row);
      }
      if (data.results.length < 100) return {rows, columns};
      start += data.results.length;
    }
  }
  const companyUnit = '2./912';
  const companyTraining = 'Ausb. durch Kp';
  function options(columns, name) {
    const column = columns.get(name);
    return column?.data?.options ?? column?.options ?? [];
  }
  function companyDisplays({rows, columns}) {
    const unit = options(columns, 'Einheit').find(option => option.name === companyUnit);
    const used = new Set(rows.filter(row => {
      const value = row.Einheit;
      return [companyUnit, unit?.id].filter(Boolean).includes(value?.id ?? value?.name ?? value);
    }).map(row => row.Anzeige?.id ?? row.Anzeige?.name ?? row.Anzeige));
    return options(columns, 'Anzeige').filter(option => used.has(option.id) || used.has(option.name));
  }
  function newProjectFields(display) {
    return {Einheit:companyUnit, Kategorie:companyTraining, Anzeige:display};
  }
  return {field, date, title, ids, parse, plan, participants, linkedParticipants, members, status, checked, read,
    companyDisplays, newProjectFields};
})();

bwPlanungsdaten.periods = (row, plan = bwPlanungsdaten.plan(row)) => {
  const d = bwPlanungsdaten;
  const personIds = [...new Set([...d.participants(row, plan),
    ...(plan?.roles ?? []).flatMap(role => d.ids(role.people))])];
  const start = d.date(row.Beginn), end = d.date(row.Ende || row.Beginn);
  return personIds.length && /^\d{4}-\d{2}-\d{2}/.test(start)
    && Number.isFinite(Date.parse(start.slice(0,10))) && Number.isFinite(Date.parse(end.slice(0,10)))
    && end >= start ? [{start,end,personIds}] : [];
};
bwPlanungsdaten.diagnose=function(host,rows,personId,from,to,problem='',filter=''){
 document.getElementById('basis-plan-diagnose')?.remove();
 const access=globalThis.bwAccess;
 if(!host||access?.admin!==true||access.guest)return;
 const box=document.createElement('section');
 box.id='basis-plan-diagnose';
 box.style.cssText='margin:.7rem 0;padding:.65rem .85rem;background:#f1f4ec;border-left:4px solid #62774f;font-size:13px;line-height:1.55;color:#283523';
 const line=(text,tag='div')=>{const el=document.createElement(tag);el.textContent=text;box.append(el)};
 line('Vorhaben · Diagnose für Administratoren','strong');
 if(problem)line(problem);
 if(Array.isArray(rows)){
  let parsed=0,own=0,inRange=0,invalid=0,badDate=0,filled=0, linkedRows=0, ownLinked=0, missing=0;
  for(const row of rows){
   const value=row.Planungsdaten;
   const populated=!!String(value?.text??value??'').trim();
   const linked=this.linkedParticipants(row);
   if(row.Teilnehmer_Planung===undefined && row.CD41===undefined)missing++;
   if(linked.length)linkedRows++;
   if(linked.includes(personId))ownLinked++;
   if(populated)filled++;
   const data=this.plan(row);
   if(data)parsed++;
   else if(populated)invalid++;
   const mine=this.participants(row,data).includes(personId) ||
     (data?.roles??[]).some(role=>this.ids(role.people).includes(personId));
   if(!mine)continue;
   own++;
   const period=this.periods(row,data)[0];
   if(!period){badDate++;continue;}
   if(period.start.slice(0,10)<=to&&period.end.slice(0,10)>=from)inRange++;
  }
  line('Teilnehmer_Planung · befüllte Zeilen: '+linkedRows+' · eigene Links: '+ownLinked+' · Feldwert fehlt in '+missing+' Zeilen');
  line('Vorhaben geladen: '+rows.length+' · Planungsdaten befüllt: '+filled+' · Planungen erkannt: '+parsed);
  line('Eigene Zuordnungen: '+own+' · Davon im Zeitraum '+from+' bis '+to+': '+inRange);
  line('Lesefehler: '+invalid+' · Ungültige Zeiträume: '+badDate);
  if(!personId)line('Kein Personalbezug ermittelt.');

  if(filter)line(filter);
 }
 host.append(box);
};
