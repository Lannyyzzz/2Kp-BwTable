'use strict';
(() => {
  const {sdk, has} = window.bwAccess;
  const $ = id => document.getElementById(id);
  const el = (tag, text) => Object.assign(document.createElement(tag), text == null ? {} : {textContent:text});
  const tabs=['vorhaben','listen','start'].filter(k=>has('jv-'+k));
  for(const key of ['vorhaben','listen','start'])$(key).hidden=!tabs.includes(key);
  const own=id=>!!id && id===bwAccess.personId && !bwAccess.guest && has('jv-eigene-angaben');
  const readable = has('jahresvorhaben-oeffentlich');
  const internal = has('jahresvorhaben-intern');
  const projectWrite = internal && has('jahresvorhaben-vorhaben-bearbeiten');
  const rosterWrite = internal && has('jahresvorhaben-listen-bearbeiten');
  const projectDelete=projectWrite||internal&&has('jahresvorhaben-vorhaben-loeschen');
  const harborWrite=projectWrite||internal&&has('jahresvorhaben-haefen-pflegen');
  const detailsWrite=rosterWrite||internal&&has('jahresvorhaben-personendetails-pflegen');
  const projectsTable = 'Vorhaben', rosterTable = 'Einschiffungslisten';
  const peopleTable = '2Kp Personal';
  let setupProblem=null;
  const publicView = !internal;
  let page = tabs[0], selected = '', projects = [], roster = [], people = [], busy = false;
  const meta = new Map();
  const status = message => {$('status').textContent = message;};
  const column = (table,name) => (meta.get(table) || []).find(c => c.name === name);
  const value = (row,table,name) => row?.[name] ?? row?.[column(table,name)?.key];
  const options = (table,name) => {
    const c = column(table,name);
    return c?.data?.options || c?.options || [];
  };
  const display = (row,table,name) => {
    const v = value(row,table,name);
    return options(table,name).find(o => o.id === v)?.name ?? (typeof v === 'string' || typeof v === 'number' ? v : '');
  };
  const links = (row,name) => {
    const v = value(row,rosterTable,name);
    return (Array.isArray(v) ? v : v ? [v] : []).map(x => typeof x === 'string' ? x : x?.row_id || x?._id || x?.id).filter(Boolean);
  };
  const checked = response => {
    if (!response?.data || response.data.error || response.data.success === false) throw Error(response?.data?.error || 'BwTable hat die Aktion nicht bestätigt.');
    return response.data;
  };
  async function read(table) {
    const rows = [];
    for (let start=0;;) {
      let data;
      try {
        data = checked(await sdk.listRows({tableName:table,start,limit:100}));
        if (!Array.isArray(data.results)) throw Error('BwTable liefert keine Zeilenliste.');
      } catch (error) {
        const detail = error?.response?.data?.error_msg || error.message;
        const issue=Error('Tabelle „'+table+'“ nicht lesbar. Name und Lesefreigabe der HTML-Seite prüfen. '+detail);
        issue.response=error?.response;
        throw issue;
      }
      if (Array.isArray(data.metadata)) meta.set(table,data.metadata);
      rows.push(...data.results);
      if (data.results.length < 100) return rows;
      start += data.results.length;
    }
  }
  function checkSetup() {
    const problems=[];
    function check(table, name, type, target) {
      const metadata=meta.get(table);
      if (!metadata?.length) return;
      const c=column(table,name);
      if (!c) {problems.push('„'+table+'“ → „'+name+'“ fehlt oder ist nicht freigegeben.'); return;}
      if (type && c.type && c.type!==type) {problems.push('„'+table+'“ → „'+name+'“ braucht den Typ '+type+'.');return;}
      if (!target || !c.data) return;
      const targetNames=[c.data.other_table_name,c.data.table_name].filter(Boolean);
      if (targetNames.length && targetNames.some(n=>n.toLowerCase()===table.toLowerCase()) &&
          !targetNames.some(n=>n.toLowerCase()===target.toLowerCase())) {
        problems.push('„'+table+'“ → „'+name+'“ muss auf „'+target+'“ verweisen.');
      }
      const targetTableId=meta.get(target)?.map(col=>col.table_id).find(Boolean);
      if(targetTableId && c.data.other_table_id && c.data.table_id && ![c.data.other_table_id,c.data.table_id].includes(targetTableId)){
        problems.push('„'+table+'“ → „'+name+'“ muss auf „'+target+'“ verweisen.');
      }
    }
    for (const [name,type] of Object.entries({Bezeichnung:'text',Einheit:'single-select',Beginn:'date',Ende:'date',Kategorie:'single-select'})) check(projectsTable,name,type);
    for (const [name,type] of Object.entries({Bereich:'single-select',LfdNr:'number',Art:'single-select'})) check(rosterTable,name,type);
    check(rosterTable,'Name','link',peopleTable);
    check(rosterTable,'Anzeige','link',projectsTable);
    check(rosterTable,'Teilnahme','link',projectsTable);
    if(problems.length)throw Error('Einrichtung prüfen: '+problems.join(' '));
  }
  function report(error, phase) {
    const target=$('pruefbericht');
    const code=Number(error?.response?.status);
    const message=error?.message || error?.response?.data?.error_msg || 'Unbekannter Fehler';
    const next=code===403 ? 'Datenfreigabe für diese Aktion in BwTable prüfen.' :
      code===401 ? 'Erneut in BwTable anmelden.' :
      phase==='Einrichtung und Laden' ? 'Tabellennamen, Spaltentypen und Tabellenfreigaben mit Einrichtung.md abgleichen.' :
      'Aktualisieren und den genannten Eintrag erneut prüfen.';
    if (!target) {status(message);return;}
    target.hidden=false;
    target.replaceChildren(el('h2','Prüfbericht'),el('p','Fehlerort: '+phase),el('p','Meldung: '+message),
      el('p','Nächster Schritt: '+next),el('p','Für die Fehlersuche Fehlerort und Meldung weitergeben.'));
  }
  async function action(fn,phase='Änderung speichern') {
    if (busy) return;
    busy = true;
    const active = document.querySelectorAll('main button, main input, main select');
    active.forEach(node => {node.disabled=true;});
    status('Bitte warten …');
    try { await fn(); status(''); if(setupProblem)report(setupProblem,'Einrichtung und Laden'); else if($('pruefbericht')) $('pruefbericht').hidden=true; }
    catch (error) { status(''); report(error,phase); }
    finally { busy = false; active.forEach(node => {node.disabled=false;}); }
  }
  const button = (label,fn) => {
    const b = el('button',label); b.type='button'; b.onclick=fn; return b;
  };
  const personValue = (person,names) => names.map(n=>display(person,peopleTable,n)).find(v=>v!=='' ) || '';
  const personName = p => [personValue(p,['Name','Nachname']),personValue(p,['Vorname'])].filter(Boolean).join(', ');
  const publicRosterFields = ['Bereich','Besetzung','Dienstgrad','Nachname','Vorname','Zeitraum'];
  const internalRosterFields = [
    'Bereich','Besetzung','Dienstgrad','Nachname','Vorname','Personalnummer','Einheit',
    'Teileinheit','Schiffsicherungsausbildung','Geschlecht','Verpflegung','Anreise','Zeitraum'
  ];
  function rosterValue(row, table, names) {
    for (const name of names) {
      const field = value(row,table,name);
      if (field == null || field === '') continue;
      const text = (Array.isArray(field)?field:[field]).map(item=>{
        const key = item && typeof item === 'object' ? item.id : item;
        return options(table,name).find(option=>String(option.id)===String(key))?.name
          ?? (typeof item === 'boolean' ? item?'Ja':'Nein'
            : item && typeof item === 'object' ? item.name ?? item.display_value ?? item.label ?? ''
              : String(item ?? ''));
      }).filter(Boolean).join(', ');
      if (text) return text;
    }
    return '';
  }
  function rosterPublicName(row, id) {
    const linked = value(row,rosterTable,'Name');
    const entry = Array.isArray(linked) ? linked.find(item=>typeof item==='object' &&
      (item?.row_id || item?._id || item?.id)===id) ?? linked[0] : linked;
    const label = entry && typeof entry==='object' ? entry.display_value ?? entry.label ?? entry.name : '';
    const nameText = raw => {
      const field=Array.isArray(raw)?raw[0]:raw;
      const text=String(field && typeof field==='object'
        ? field.display_value ?? field.name ?? field.label ?? '' : field ?? '').trim();
      return /\p{L}/u.test(text)&&text!==id&&!/^\d+[A-Za-z]?$/u.test(text)?text:'';
    };
    const lookup = names => names.map(name=>nameText(value(row,rosterTable,name))).find(Boolean)||'';
    return {
      first:lookup(['Vorname (öffentlich)','Vorname']),
      last:lookup(['Nachname (öffentlich)','Nachname']),
      linked:lookup(['Anzeigename (öffentlich)','Name (öffentlich)'])||nameText(label)
    };
  }
  function openPersonDetails(fields, title, headers, row, personId, pendingChange, project) {
    const self=own(personId)&&links(row,'Name').length===1;
    if(publicView&&!self)return;
    if(self&&!detailsWrite)headers=['Verpflegung','Anreise'];
    const details=$('roster-person-fields'), dialog=$('roster-person-dialog'), form=$('person-assignment-form');
    const actions=$('person-assignment-actions'), message=$('person-assignment-status'), save=$('person-assignment-save');
    $('roster-person-title').textContent=title;
    details.replaceChildren();
    message.textContent='';
    const editable=(detailsWrite||self)&&row?._id&&!pendingChange;
    const inputs=new Map();
    const datesEnabled=detailsWrite&&hasPeriods();
    const bounds=period(project);
    const detailValue=(r,name)=>periodFields.includes(name)?period(project,r)[periodFields.indexOf(name)]:display(r,rosterTable,name);
    const names=datesEnabled?[...headers.filter(n=>n!=='Zeitraum'),...periodFields]:headers;
    for(const name of new Set([...names,'Kommentar'])){
      const card=el('div'), label=el('dt',name), body=el('dd');
      const current=detailValue(row,name), col=column(rosterTable,name);
      const choices=options(rosterTable,name);
      const isDate=datesEnabled&&periodFields.includes(name);
      const editableField=editable&&(isDate||(name==='Kommentar'&&['text','long-text'].includes(col?.type))||
        (['Verpflegung','Anreise'].includes(name)&&col?.type==='single-select'&&choices.length));
      if(name==='Kommentar')card.className='roster-person-comment';
      if(editableField){
        const input=isDate?el('input'):name==='Kommentar'?el('textarea'):selector([['','–'],...choices.map(option=>[option.name,option.name])],current);
        if(isDate){input.type='date';input.min=bounds[0];input.max=bounds[1];input.required=true;}
        input.id='roster-edit-'+inputs.size;
        input.value=current;
        if(name==='Kommentar'){input.rows=3;input.placeholder='Kommentar eingeben';}
        const caption=el('label',name);caption.htmlFor=input.id;label.replaceChildren(caption);
        body.append(input);
        inputs.set(name,{input,before:input.value});
      }else body.textContent=fields[name]||current||'–';
      card.append(label,body);details.append(card);
    }
    actions.hidden=!inputs.size;
    save.disabled=false;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(save.disabled||!inputs.size)return;
      const changes=[...inputs].filter(([,entry])=>entry.input.value!==entry.before);
      if(!changes.length){dialog.close();return;}
      save.disabled=true;
      for(const {input} of inputs.values())input.disabled=true;
      try{
        const refreshed=await read(rosterTable);
        const latest=refreshed.find(entry=>entry._id===row._id);
        if(!latest||(!detailsWrite && (!own(personId)||links(latest,'Name').length!==1))||!links(latest,'Name').includes(personId))throw Error('Die Besetzung hat sich geändert. Bitte öffne die Kachel erneut.');
        for(const [name,{input,before}] of changes){
          const current=detailValue(latest,name);
          if(current!==before&&current!==input.value)throw Error('„'+name+'“ wurde inzwischen geändert. Bitte öffne die Kachel erneut.');
        }
        if(changes.some(([name])=>periodFields.includes(name))){
          if(!datesEnabled||!['Anzeige','Teilnahme'].some(n=>links(latest,n).includes(project._id)))
            throw Error('Zuordnung geändert. Bitte öffne die Person erneut.');
          const dates=periodFields.map(n=>inputs.get(n).input.value);
          if(periodFields.some(n=>detailValue(latest,n)!==inputs.get(n).before))
            throw Error('Die Besetzungsdaten wurden inzwischen geändert. Bitte öffne die Person erneut.');
          const freshProject=(await read(projectsTable)).find(r=>r._id===project._id);
          if(!freshProject||period(freshProject).some((d,i)=>d!==bounds[i]))throw Error('Das Vorhaben wurde geändert. Bitte aktualisieren.');
          if(!dates[0]||!dates[1]||dates[0]>dates[1])throw Error('Besetzung bis darf nicht vor Besetzung von liegen.');
          if(dates[0]<bounds[0]||dates[1]>bounds[1])throw Error('Beide Daten müssen innerhalb des Vorhabens liegen.');
          roster=refreshed;
          const slot=slotRows(project,display(latest,rosterTable,'Bereich'),Number(value(latest,rosterTable,'LfdNr')),display(latest,rosterTable,'Art'));
          const coverage=splitCoverage(bounds,slot.map(r=>({key:r._id,personId:links(r,'Name')[0],dates:r._id===latest._id?dates:period(project,r)})));
          const warnings=[];
          if(coverage?.overlaps.has(latest._id))warnings.push('Der Zeitraum überschneidet sich mit einer anderen Besetzung dieses Platzes.');
          const checks=await loadPlanningTable(absenceTable);
          absences=checks.rows;absenceIssue=checks.issue;
          for(const hit of conflicts(project,latest,personId,dates))warnings.push(hit.label+' · '+displayRange(hit.dates));
          if(absenceIssue)warnings.push('Abwesenheiten konnten nicht geprüft werden.');
          if(warnings.length&&!window.confirm([...new Set(warnings)].join('\n')+'\nTrotzdem speichern?'))return;
        }
        const rowData=Object.fromEntries(changes.map(([key,{input}])=>[key,input.value||null]));
        checked(await sdk.updateRow({tableName:rosterTable,rowId:row._id,rowData}));
        roster=await read(rosterTable);
        dialog.close();render();
      }catch(error){message.textContent=error.message;}
      finally{
        save.disabled=false;
        for(const {input} of inputs.values())input.disabled=false;
      }
    };
    dialog.showModal();
  }
  async function loadRosterPeople() {
    if (!internal && !readable) return [];
    try {
      return await read(peopleTable);
    } catch (error) {
      if (internal) throw error;
      return [];
    }
  }
  const harborTable = 'Hafenplanung', absenceTable = 'Abwesenheiten';
  const qualificationField = 'Schiffssicherung – Sollbesetzung';
  const trainingFields = ['SSchiA','SSichA','Schiffsicherungsausbildung','Schiffssicherungsausbildung','Schiffsicherung','Schiffssicherung','Schiff sicher'];
  const travelFields = ['Anreise','Anreiseart','Anreise dienstlich/privat'];
  let harbors=[], absences=[], harborIssue='', absenceIssue='';
  async function loadPlanningTable(table) {
    try { return {rows:await read(table),issue:''}; }
    catch(error) { return {rows:[],issue:error.message}; }
  }
  const linkedIn=(row,table,field)=>{
    const items=value(row,table,field);
    return (Array.isArray(items)?items:[items]).map(item=>typeof item==='string'?item:item?.row_id||item?._id||item?.id).filter(Boolean);
  };
  function harborColumns(){
    return Object.fromEntries([['Hafen','Name'],['Ankunft','Hafen beginn'],['Abfahrt','Hafen ende']].map(([label,alias])=>[
      label,column(harborTable,label)?label:column(harborTable,alias)?alias:label
    ]));
  }
  function projectHarbors(project) {
    const cols=harborColumns();
    return harbors.filter(row=>linkedIn(row,harborTable,'Vorhaben').includes(project._id))
      .map(row=>({id:row._id,name:display(row,harborTable,cols.Hafen),start:datePart(value(row,harborTable,cols.Ankunft)),end:datePart(value(row,harborTable,cols.Abfahrt))}))
      .filter(port=>port.name&&port.start&&port.end&&port.start<=port.end)
      .sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
  }
  function dateStep(day,amount) {
    const parsed=new Date(day+'T00:00:00Z');
    parsed.setUTCDate(parsed.getUTCDate()+amount);
    return parsed.toISOString().slice(0,10);
  }
  function overlap(first,second) {
    const from=first[0]>second[0]?first[0]:second[0];
    const to=first[1]<second[1]?first[1]:second[1];
    return from&&to&&from<=to?[from,to]:null;
  }
  const displayRange=pair=>pair.join(' bis ');
  function conflicts(project,row,id,bounds=period(project,row),ignoreRows=[]) {
    const hits=[];
    const ignored=new Set([row?._id,...ignoreRows]);
    for(const assignment of roster){
      if(ignored.has(assignment._id)||!links(assignment,'Name').includes(id))continue;
      const linked=new Set([...links(assignment,'Anzeige'),...links(assignment,'Teilnahme')]);
      for(const other of projects){
        if(!linked.has(other._id))continue;
        const dates=overlap(bounds,period(other,assignment));
        if(dates)hits.push({label:'Vorhaben '+projectName(other),dates});
      }
    }
    for(const entry of absences){
      const status=String(display(entry,absenceTable,'Status')).toLowerCase();
      if(!['genehmigt','übertragen','beantragt','geprüft'].includes(status)||
        display(entry,absenceTable,'Abwesenheitsgrund')==='Anw'||
        !['2Kp Personal_Mitarbeiter','2Kp Personal','Mitarbeiter'].some(field=>linkedIn(entry,absenceTable,field).includes(id)))continue;
      const start=datePart(value(entry,absenceTable,'Beginn'));
      const end=datePart(value(entry,absenceTable,'Ende'))||start;
      const dates=overlap(bounds,[start,end]);
      if(dates)hits.push({label:'Abwesenheit ('+status+')',dates});
    }
    return hits;
  }
  function coversPeriod(periods,bounds) {
    const [start,end]=bounds;
    if(!start||!end)return false;
    let next=start;
    for(const [from,to] of [...periods].filter(([from,to])=>from&&to&&from<=to).sort((a,b)=>a[0].localeCompare(b[0]))){
      if(!from||!to||from>next)break;
      if(to>=end)return true;
      if(to>=next)next=dateStep(to,1);
    }
    return false;
  }
  function availabilityLabel(hits,bounds) {
    if(!hits.length)return absenceIssue?'Abwesenheiten ungeprüft':'Verfügbar';
    const ordered=hits.map(hit=>hit.dates).sort((a,b)=>a[0].localeCompare(b[0]));
    let next=bounds[0];
    for(const [start,end] of ordered){
      if(start>next)break;
      if(end>=next)next=dateStep(end,1);
    }
    return next>bounds[1]?'Konflikt':'Teilweise verfügbar';
  }
  function qualificationRules(raw) {
    const rules=new Map();
    for(const line of String(raw??'').split(/\r?\n/)){
      if(!line.trim())continue;
      const match=line.match(/^(.+?)\s*=\s*(\d+)\s*$/);
      const name=match?.[1]?.trim(), count=Number(match?.[2]);
      if(!name||!Number.isSafeInteger(count)||count<1||rules.has(name.toLocaleLowerCase('de'))){
        throw Error('Je Zeile eine eindeutige Qualifikation und eine positive Mindestzahl angeben, beispielsweise Qualifikation A = 3.');
      }
      rules.set(name.toLocaleLowerCase('de'),{name,count});
    }
    return [...rules.values()];
  }
  function qualificationText(project) {
    return value(project,projectsTable,qualificationField)??'';
  }
  let bookingSource={rows:[]};
  const tables = async () => {
    if(has('jv-zeitstrahl')&&has('jv-ausbildungsbalken'))bookingSource=await loadPlanningTable('Buchungen');
    [projects,roster,people] = await Promise.all([read(projectsTable),read(rosterTable),loadRosterPeople()]);
    const [portResult,absenceResult]=await Promise.all([
      loadPlanningTable(harborTable), internal?loadPlanningTable(absenceTable):Promise.resolve({rows:[],issue:''})
    ]);
    harbors=portResult.rows; harborIssue=portResult.issue;
    absences=absenceResult.rows; absenceIssue=absenceResult.issue;
    setupProblem=null;
    try {checkSetup();} catch(error){setupProblem=error;}
    if (!projects.some(row => row._id === selected)) selected = '';
  };
  function selector(entries,selectedValue) {
    const s = el('select');
    for (const [v,label] of entries) {
      const option = el('option',label); option.value=v; s.append(option);
    }
    s.value=selectedValue; return s;
  }
  function field(name,node) {
    const label=el('label',name); label.append(node); return label;
  }
  function projectName(row) { return display(row,projectsTable,'Bezeichnung'); }
  function projectForm(row) {
    const form=el('form'); form.className='fields';
    const inputs = new Map();
    for (const name of ['Bezeichnung','Einheit','Beginn','Ende','Kategorie']) {
      const choices=options(projectsTable,name);
      const current=display(row,projectsTable,name);
      const input=choices.length ? selector([['','Bitte wählen'],...choices.map(o=>[o.name,o.name])],current) : el('input');
      if (!choices.length) {
        input.type=['Beginn','Ende'].includes(name)?'date':'text';
        input.value=input.type==='date'?String(current).slice(0,10):String(current);
      }
      input.required=true; inputs.set(name,input); form.append(field(name,input));
    }
    const section=el('details');
    section.append(el('summary','SSchiA-Qualifikationsschlüssel'));
    const canStoreQualification=Boolean(column(projectsTable,qualificationField));
    const ruleInputs=[];
    const stored=qualificationText(row);
    let initialRules=[], invalidStored=false;
    try{initialRules=qualificationRules(stored);}catch(error){invalidStored=true;section.append(el('p',error.message));}
    if(canStoreQualification){
      const host=el('div');
      const known=[...new Set([...initialRules.map(rule=>rule.name),...roster.map(qualificationStatus),
        ...options(peopleTable,'SSichA').map(option=>option.name)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
      function addRule(initial){
        const line=el('div');line.className='toolbar';
        const choice=selector([['','Qualifikation wählen'],...known.map(name=>[name,name])],initial?.name??'');
        const count=el('input');count.type='number';count.min='1';count.step='1';count.value=initial?.count??1;
        const entry={choice,count};
        ruleInputs.push(entry);
        line.append(field('Qualifikation',choice),field('Mindestanzahl',count),button('Entfernen',()=>{
          ruleInputs.splice(ruleInputs.indexOf(entry),1);line.remove();invalidStored=false;
        }));
        choice.onchange=()=>{invalidStored=false;};
        host.append(line);
      }
      initialRules.forEach(addRule);
      if(!initialRules.length)addRule();
      section.append(host,button('Qualifikation hinzufügen',()=>addRule()));
    }else section.append(el('p','In „Vorhaben“ die Textspalte „'+qualificationField+'“ anlegen.'));
    const toggleQualification=()=>{section.hidden=Boolean(inputs.get('Kategorie').value)&&listCategory(inputs.get('Kategorie').value)!=='Seefahrt';};
    inputs.get('Kategorie').addEventListener('change',toggleQualification);
    toggleQualification();
    form.append(section);
    const save=el('button',row?'Änderungen speichern':'Vorhaben anlegen'); form.append(save);
    form.onsubmit=event=>{
      event.preventDefault();
      action(async()=>{
        const rowData=Object.fromEntries([...inputs].map(([key,node])=>[key,node.value.trim()]));
        if (!rowData.Bezeichnung || rowData.Beginn>rowData.Ende) throw Error('Bezeichnung und gültigen Zeitraum eingeben.');
        if(canStoreQualification&&listCategory(rowData.Kategorie)==='Seefahrt'){
          if(!invalidStored){
            const raw=ruleInputs.filter(({choice})=>choice.value).map(({choice,count})=>choice.value+' = '+count.value).join('\n');
            rowData[qualificationField]=qualificationRules(raw).map(rule=>rule.name+' = '+rule.count).join('\n');
          }
        }
        if (row) checked(await sdk.updateRow({tableName:projectsTable,rowId:row._id,rowData}));
        else selected=checked(await sdk.addRow({tableName:projectsTable,rowData})).row?._id || '';
        await tables(); render();
      },row?'Vorhaben bearbeiten':'Vorhaben anlegen');
    };
    return form;
  }
  const areaGroup = area => area.replace(/^(ELINT|COMINT TErf)-(WL|OP)$/, '$1');
  const areaLabel = area => area === 'LtgdErf' ? 'Leitung der Erfassung' : area;
  const projectCategories=['Seefahrt','Kommandierung Boot-System-Check'];
  function listCategory(value) {
    const key=String(value ?? '').toLocaleLowerCase('de').replace(/[^a-z]/g,'');
    if(key==='seefahrt')return projectCategories[0];
    if(/^(?:kdrg|kommandierung)boot(?:sys|system)check$/.test(key))return projectCategories[1];
    return '';
  }
  const allCategories=()=>[...new Set([
    ...(has('jv-zeitstrahl')&&has('jv-ausbildungsbalken')?['ARAA']:[]),
    ...options(projectsTable,'Kategorie').map(option=>option.name),
    ...projects.map(row=>display(row,projectsTable,'Kategorie')).filter(Boolean)
  ])];
  const categorySelection={vorhaben:'Alle',listen:projectCategories[0]};
  const datePart=value=>String(value??'').slice(0,10);
  function projectDetails(row) {
    const dates=['Beginn','Ende'].map(name=>{
      const iso=datePart(value(row,projectsTable,name));
      return /^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split('-').reverse().join('.'):'';
    });
    const [from,to]=dates;
    const range=from&&to?from+' bis '+to:from||to;
    return [display(row,projectsTable,'Einheit'),range].filter(Boolean).join(' · ');
  }
  const titleSizer=new ResizeObserver(entries=>{
    for(const {target} of entries){
      const title=target.firstElementChild;
      title.style.fontSize='';
      let size=parseFloat(getComputedStyle(title).fontSize);
      while(title.scrollHeight>target.clientHeight&&size>11){
        size=Math.max(11,size-1);
        title.style.fontSize=size+'px';
      }
    }
  });
  function deleteProject(project) {
    if(!projectDelete||publicView||setupProblem||busy)return;
    const name=projectName(project);
    if(!window.confirm('Vorhaben „'+name+'“ endgültig löschen?'))return;
    void action(async()=>{
      const rows=await read(rosterTable);
      const hasSlots=rows.some(row=>['Anzeige','Teilnahme'].some(field=>links(row,field).includes(project._id)));
      const ports=listCategory(display(project,projectsTable,'Kategorie'))==='Seefahrt'
        ?await loadPlanningTable(harborTable):{rows:[],issue:''};
      const hasPorts=ports.rows.some(row=>linkedIn(row,harborTable,'Vorhaben').includes(project._id));
      if(hasSlots||hasPorts)throw Error('Das Vorhaben hat noch '+[hasSlots?'verknüpfte Listenplätze':'',hasPorts?'Hafenaufenthalte':''].filter(Boolean).join(' und ')+'. Löse die Verknüpfungen vor dem Löschen.');
      if(ports.issue&&column(harborTable,'Vorhaben'))
        throw Error('Verknüpfte Hafenaufenthalte konnten nicht sicher geprüft werden.');
      checked(await sdk.deleteRow({tableName:projectsTable,rowId:project._id}));
      await tables();
      render();
    },'Vorhaben löschen');
  }
  let projectSearch='', reverseStart=false;
  function needs(r){
    const groups=blocks(r);
    if(groups.length){
      let missing=0;
      for(const [,art,areas] of groups)for(const {area,index} of listSlots(r,art,areas)){
        const slots=slotRows(r,area,index,art).filter(x=>links(x,'Name').length);
        if(!slots.length||!coversPeriod(slots.map(x=>period(r,x)),period(r)))missing++;
      }
      return missing?missing+' offene Plätze':'';
    }
    const plan=bwPlanungsdaten.plan({...r,Planungsdaten:value(r,projectsTable,'Planungsdaten')});
    if(!plan)return 'Planung fehlt';
    const jobs=plan.tasks.filter(t=>t.required&&!t.done).length;
    const staff=plan.roles.reduce((n,x)=>n+Math.max(0,(x.minimum||0)-(x.people||[]).length),0);
    return [staff?staff+' unbesetzte Funktionen':'',jobs?jobs+' offene Pflichtpunkte':''].filter(Boolean).join(' · ');
  }
  function openProject(r){
    if(blocks(r).length&&tabs.includes('listen'))return navigate('listen',r._id);
    if(!blocks(r).length&&(has('planung-bearbeiten')||bwAccess.planEntry&&bwAccess.personId&&bwPlanungsdaten.plan(r)?.roles.some(role=>bwPlanungsdaten.ids(role.people).includes(bwAccess.personId))))return window.openBasisPlan('plans',r._id);
    if(has('planung-ansehen')&&bwPlanungsdaten.plan({...r,Planungsdaten:value(r,projectsTable,'Planungsdaten')}))return window.openBasisPlan('public',r._id);
    const dialog=el('dialog');dialog.append(el('h2',projectName(r)),el('p',projectDetails(r)),button('Schließen',()=>dialog.close()));
    dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
  }
  function bookingProjectId(r){
    const notes=value(r,'Buchungen','Ergänzende Angaben')??r.M05N;
    return String(notes?.text??notes??'').match(/\[Vorhaben-ID: ([^\]\r\n]+)\]\s*$/)?.[1]||'';
  }
  function activeBookings(){
    if(!has('jv-zeitstrahl')||!has('jv-ausbildungsbalken'))return [];
    return bookingSource.rows.map(r=>({...r,project:bookingProjectId(r),
      Bezeichnung:display(r,'Buchungen','Ausbildungsbezeichnung')||'Ausbildung ohne Bezeichnung',
      Beginn:datePart(value(r,'Buchungen','Beginn')),Ende:datePart(value(r,'Buchungen','Ende')||value(r,'Buchungen','Beginn')),
      Status:display(r,'Buchungen','Status')
    })).filter(r=>!/^stor?niert$/i.test(String(r.Status).trim())&&/^\d{4}-\d{2}-\d{2}$/.test(r.Beginn)&&r.Ende>=r.Beginn&&Number.isFinite(Date.parse(r.Ende))&&Number.isFinite(Date.parse(r.Beginn)));
  }
  function drawTime(root,rows,current,bookings=[]){
    const norm=(r,t,names)=>Object.assign({...r},Object.fromEntries(names.map(k=>[k,display(r,t,k)])));
    const projects=rows.map(r=>norm(r,projectsTable,['Beginn','Ende','Kategorie','Einheit','Bezeichnung']));
    const ports=harbors.map(r=>norm(r,harborTable,['Hafen','Ankunft','Abfahrt']));
    const slots=roster.map(r=>norm(r,rosterTable,periodFields));
    const trainings=bookings.map(r=>({...r,Ausbildungsbezeichnung:r.Bezeichnung}));
    yearTimeline(root,projects,slots,ports,(r,k)=>linkedIn(r,k==='Vorhaben'?harborTable:k==='Teilnehmer'?'Buchungen':rosterTable,k),openProject,trainings,allCategories(),current);
    if(bookingSource.issue)root.append(el('small',bookingSource.issue));
  }
  function projectLead(row){
    const plan=bwPlanungsdaten.plan({Planungsdaten:value(row,projectsTable,'Planungsdaten')});
    const first=plan?.roles[0];
    if(!first)return '';
    const assigned=new Set(plan.roles.filter(role=>role.group===first.group).flatMap(role=>bwPlanungsdaten.ids(role.people)));
    const names=[];
    for(const id of assigned){
      const person=people.find(p=>p._id===id);
      if(!person||!personName(person))continue;
      const rank=personValue(person,['DGrad','Dienstgrad']);
      names.push([/^\d+$/.test(rank)?'':rank,personValue(person,['Vorname']),personValue(person,['Name','Nachname'])].filter(Boolean).join(' '));
    }
    return names.length?(first.group?.trim()||first.name?.trim()||'Leitung')+': '+names.join(', '):'';
  }
  function projectCards(root,view) {
    const categories=view==='vorhaben'?['Alle',...allCategories()]:projectCategories;
    if(!categories.includes(categorySelection[view]))categorySelection[view]=categories[0];
    const current=categorySelection[view];
    const nav=el('nav');nav.className='category-nav';nav.setAttribute('aria-label','Vorhabenkategorie');
    for(const category of categories) {
      const tab=button(category,()=>{categorySelection[view]=category;navigate(view,'');});
      if(category===current)tab.setAttribute('aria-current','page');
      nav.append(tab);
    }
    const grid=el('div');grid.className='project-cards';if(view==='vorhaben')grid.classList.add('vorhaben-grid');
    const categoryOf = row => {
      const name=display(row,projectsTable,'Kategorie');
      return view==='listen'?listCategory(name):name;
    };
    const active=view==='vorhaben'?activeBookings():[];
    const replaced=new Set(active.map(r=>r.project).filter(Boolean));
    const bookings=['Alle','ARAA'].includes(current)?active:[];
    let searchControl;const timeline=el('section'),update=()=>{
      const visible=shown.filter((r,i)=>{
        const item=grid.children[i];
        item.hidden=!item.textContent.toLowerCase().includes(projectSearch.trim().toLowerCase());
        return !item.hidden;
      });
      if(has('jv-zeitstrahl'))drawTime(timeline,visible.filter(r=>!bookings.includes(r)),current,visible.filter(r=>bookings.includes(r)));
    };
    const shown=projects.filter(row=>projectName(row)&&!replaced.has(row._id)&&(current==='Alle'||categoryOf(row)===current)).concat(bookings);
    if(view==='vorhaben'){
      const search=el('input'); search.type='search'; search.placeholder='Vorhaben suchen';search.setAttribute('aria-label',search.placeholder);search.value=projectSearch;
      const sort=el('select');sort.setAttribute('aria-label','Nach Beginn sortieren');
      sort.append(new Option('Frühester Beginn zuerst','asc'),new Option('Spätester Beginn zuerst','desc'));sort.value=reverseStart?'desc':'asc';
      sort.onchange=()=>{reverseStart=sort.value==='desc';render();};
      search.oninput=()=>{projectSearch=search.value;update();};

      searchControl=search;root.append(search,sort);
      shown.sort((a,b)=>{
        const x=value(a,projectsTable,'Beginn'),y=value(b,projectsTable,'Beginn');
        return !x||!y?Number(!x)-Number(!y):(reverseStart?-1:1)*String(x).localeCompare(String(y));
      });
    }
    for(const row of shown){
      if(bookings.includes(row)){
        const item=el('div');item.className='project-card-item';
        const text=[row.Beginn,row.Ende].map(d=>d.split('-').reverse().join('.')).join(' – ');
        const card=button('',()=>{
          const d=el('dialog');d.append(el('h2',row.Bezeichnung),el('p',text),el('p','Buchungen · '+row.Status),button('Schließen',()=>d.close()));
          d.onclose=()=>d.remove();document.body.append(d);d.showModal();
        });
        card.className='project-card';card.append(el('strong',row.Bezeichnung),el('span',text),el('small','ARAA · Buchungen · '+row.Status));
        item.append(card);grid.append(item);continue;
      }
      const details=projectDetails(row);
      const card=button('',()=>view==='vorhaben'?openProject(row):navigate(view,row._id));
      card.className='project-card';card.setAttribute('aria-pressed',String(selected===row._id));
      const title=el('span');title.className='project-card-title';title.title=projectName(row);
      title.append(el('strong',projectName(row)));
      card.append(title,el('span',details));
      if(view==='vorhaben'){
        const lead=projectLead(row);
        if(lead){const line=el('small',lead);line.className='project-lead';card.append(line);}
      }
      titleSizer.observe(title);
      const item=el('div');item.className='project-card-item';item.append(card);
      if(view==='vorhaben'&&!setupProblem&&!publicView){
        if(projectWrite)item.append(button('Bearbeiten',()=>navigate('vorhaben',row._id)));
        if(projectDelete){
        const remove=button('×',()=>deleteProject(row));
        remove.className='project-card-delete';
        remove.title='Vorhaben löschen';
        remove.setAttribute('aria-label',projectName(row)+' löschen');
        item.append(remove);
        }
      }
      if(view==='vorhaben'&&has('jv-handlungsbedarf')){
        item.dataset.issue=needs(row);if(item.dataset.issue)card.append(el('small',item.dataset.issue));
      }
      grid.append(item);
    }
    if(view==='vorhaben')for(const item of grid.children)item.hidden=!item.textContent.toLowerCase().includes(projectSearch.trim().toLowerCase());

    if(view==='vorhaben'&&has('jv-zeitstrahl')){
      const box=el('details'),head=el('summary','Zeitstrahl');
      box.open=true;
      try{box.open=localStorage.getItem('basis-jv-timeline')!=='closed'}catch{}
      box.ontoggle=()=>{try{localStorage.setItem('basis-jv-timeline',box.open?'open':'closed')}catch{}};
      head.style.cssText='font-weight:700;cursor:pointer;padding:.7rem 0';
      box.append(head,timeline);root.insertBefore(box,searchControl);
    }
    root.append(nav,grid);if(view==='vorhaben')update();
    if(!grid.children.length)root.append(el('p','Keine Vorhaben für diese Auswahl.'));
  }
  function renderProjects(root) {
    const panel=el('section'); panel.className='panel'; panel.append(el('h2','Vorhaben'));
    if (!setupProblem && !publicView && projectWrite) {
      const row=projects.find(row=>row._id===selected);
      panel.append(el('h3',row?'Vorhaben bearbeiten':'Neues Vorhaben anlegen'),projectForm(row));
      if(row)panel.append(button('Neues Vorhaben anlegen',()=>navigate('vorhaben','')));
    }
    projectCards(panel,'vorhaben');
    root.append(panel);
  }
  function blocks(project) {
    const category=listCategory(display(project,projectsTable,'Kategorie'));
    if (category===projectCategories[0]) return [['Einschiffungsliste','Ostsee',jahresVorlagen.Ostsee],['Reachback','Ostsee',jahresVorlagen.Reachback]];
    if (category===projectCategories[1]) return [['Einschiffungsliste','SysCheck',jahresVorlagen.SysCheck]];
    return [];
  }
  const periodFields=['Besetzung von','Besetzung bis'];
  const hasPeriods=()=>periodFields.every(name=>column(rosterTable,name)?.type==='date');
  const period=(project,row)=>periodFields.map((name,i)=>datePart(value(row,rosterTable,name)||value(project,projectsTable,['Beginn','Ende'][i])));
  function projectRosterRows(project, art) {
    return roster.filter(row=>display(row,rosterTable,'Art')===art &&
      (links(row,'Anzeige').includes(project._id)||links(row,'Teilnahme').includes(project._id)));
  }
  function listSlots(project, art, areas) {
    const slots=areas.map((area,i)=>({area,index:i+1}));
    const allowed=new Set(areas);
    const extras=new Map();
    for(const row of projectRosterRows(project,art)){
      const area=display(row,rosterTable,'Bereich');
      const index=Number(value(row,rosterTable,'LfdNr'));
      if(allowed.has(area)&&Number.isSafeInteger(index)&&index>areas.length){
        extras.set(JSON.stringify([area,index]),{area,index});
      }
    }
    return slots.concat([...extras.values()].sort((a,b)=>a.index-b.index));
  }
  async function addExtraSlot(project, art, areas, area) {
    if(publicView||!rosterWrite||!areas.includes(area))throw Error('Bitte einen Bereich dieser Liste auswählen.');
    roster=await read(rosterTable);
    const templateMax=Math.max(...blocks(project).filter(([,kind])=>kind===art).map(([, , template])=>template.length));
    const maxIndex=projectRosterRows(project,art).reduce((max,row)=>{
      const index=Number(value(row,rosterTable,'LfdNr'));
      return Number.isSafeInteger(index)?Math.max(max,index):max;
    },templateMax);
    const index=maxIndex+1;
    const rowId=checked(await sdk.addRow({tableName:rosterTable,rowData:{Bereich:area,LfdNr:index,Art:art}})).row?._id;
    if(!rowId)throw Error('Der neue Platz wurde nicht bestätigt.');
    try{
      checked(await sdk.addLink({tableName:rosterTable,rowId,linkColumnName:'Anzeige',otherRowId:project._id}));
      roster=await read(rosterTable);
      if(slotRows(project,area,index,art).some(row=>row._id!==rowId)){
        throw Error('Zeitgleich wurde bereits ein Platz angelegt. Bitte erneut versuchen.');
      }
    } catch(error){
      try {checked(await sdk.deleteRow({tableName:rosterTable,rowId}));}
      catch {throw Error(error.message+' Der neue Platz konnte nicht automatisch entfernt werden.');}
      throw error;
    } finally{
      roster=await read(rosterTable);
      render();
    }
  }
  function extraSlotForm(project, name, art, areas) {
    const form=el('form');form.className='toolbar extra-slot-form';
    const choices=[...new Set(areas)];
    const initial=choices.includes('Ergänzung')?'Ergänzung':'';
    const select=selector([['','Bereich auswählen'],...choices.map(area=>[area,areaLabel(area)])],initial);
    select.required=true;
    const add=el('button','Zusatzplatz hinzufügen');add.type='submit';
    form.append(field('Bereich',select),add);
    form.onsubmit=event=>{
      event.preventDefault();
      action(()=>addExtraSlot(project,art,areas,select.value),name+' · Zusatzplatz');
    };
    return form;
  }
  function slotRows(project,area,index,art) {
    return roster.filter(r=>(links(r,'Anzeige').includes(project._id)||links(r,'Teilnahme').includes(project._id)) && display(r,rosterTable,'Art')===art && display(r,rosterTable,'Bereich')===area && Number(value(r,rosterTable,'LfdNr'))===index)
      .sort((a,b)=>period(project,a)[0].localeCompare(period(project,b)[0]));
  }
  function splitCoverage(bounds,segments) {
    const day=value=>Date.parse(value+'T00:00:00Z')/86400000;
    const iso=value=>new Date(value*86400000).toISOString().slice(0,10);
    const [start,end]=bounds.map(day);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)return null;
    const entries=segments.map(segment=>({...segment,from:day(segment.dates[0]),to:day(segment.dates[1])}));
    const invalid=new Set(entries.filter(item=>!Number.isFinite(item.from)||!Number.isFinite(item.to)||
      item.from<start||item.to>end||item.from>item.to).map(item=>item.key));
    const valid=entries.filter(item=>!invalid.has(item.key)).sort((a,b)=>a.from-b.from||a.to-b.to);
    const overlaps=new Set();
    for(let i=0;i<valid.length;i++){
      for(let j=i+1;j<valid.length&&valid[j].from<=valid[i].to;j++){
        const left=valid[i],right=valid[j];
        const handover=left.to===right.from && left.personId && right.personId && left.personId!==right.personId;
        if(handover && valid.filter(v=>v.from<=right.from&&v.to>=right.from).length===2)continue;
        overlaps.add(valid[i].key);overlaps.add(valid[j].key);
      }
    }
    const gaps=[];
    let next=start,covered=0;
    for(const entry of valid.filter(item=>item.personId)){
      if(entry.to<next)continue;
      if(entry.from>next)gaps.push([iso(next),iso(entry.from-1)]);
      covered+=entry.to-Math.max(next,entry.from)+1;
      next=entry.to+1;
    }
    if(next<=end)gaps.push([iso(next),iso(end)]);
    return {covered,total:end-start+1,gaps,invalid,overlaps};
  }
  function harborBoundary(port,side){
    return side===0?port.end:port.start;
  }
  function periodEditor(project,area,index,art,rows,onSave) {
    const form=el('form');form.className='period-editor';
    const bounds=period(project);
    const ports=projectHarbors(project);
    const periods=el('div');periods.className='period-editor-rows';
    const sections=new Map();
    const coverage=el('p');coverage.className='split-coverage';coverage.setAttribute('role','status');
    function updateCoverage(){
      const result=splitCoverage(bounds,[...sections].map(([key,{pair,personId}])=>({
        key,dates:pair.map(input=>input.value),personId
      })));
      if(!result){coverage.textContent='Der Gesamtzeitraum ist ungültig.';return;}
      const count=result.covered+' von '+result.total+' Tagen besetzt';
      const gaps=result.gaps.length?' · Offen: '+result.gaps.map(([from,to])=>from===to?from:displayRange([from,to])).join(', '):'';
      coverage.textContent=count+gaps;
      for(const [part,{warning}] of sections){
        warning.textContent=result.invalid.has(part)?'Zeitraum fehlt oder liegt außerhalb des Vorhabens.':
          result.overlaps.has(part)?'Überschneidet sich mit einem anderen Split.':'';
        warning.hidden=!warning.textContent;
        part.classList.toggle('split-warning',!warning.hidden);
      }
    }
    function appendPeriod(dates,existing,copy,after) {
      const part=el('fieldset');
      part.append(el('legend','Split'));
      const pair=dates.map((day,j)=>{
        const input=el('input');input.type='date';input.value=day;input.required=true;
        input.min=bounds[0];input.max=bounds[1];
        const available=ports.filter(p=>harborBoundary(p,j)>=input.min&&harborBoundary(p,j)<=input.max);
        if(available.length){
          const select=selector([['','Datum selbst wählen'],...available.map(p=>[p.id,p.name+' · '+(j?'Ankunft ':'Abfahrt ')+harborBoundary(p,j).split('-').reverse().join('.')])],'');
          select.style.maxWidth='100%';
          select.onchange=()=>{
            const port=available.find(p=>p.id===select.value);
            if(port){input.value=harborBoundary(port,j);updateCoverage();}
            else input.focus();
          };
          input.addEventListener('input',()=>{select.value='';});
          input.resetPort=()=>{select.value='';};
          part.append(field(j?'Bis Hafen':'Ab Hafen',select));
        }
        part.append(field(j?'Bis':'Von',input));return input;
      });
      const oldId=links(existing||copy,'Name')[0];
      const warning=el('p');warning.className='split-message';
      const entry={pair,existing,copy,personId:oldId,warning};
      const who=el('strong');who.className='split-person-name';
      function choose(person){
        showPerson(person?._id);
        updateCoverage();
      }
      const search=picker(choose,areaLabel(area),person=>{
        const dates=pair.map(input=>input.value);
        const hits=conflicts(project,existing,person._id,dates,rows.filter(Boolean).map(item=>item._id));
        return {label:availabilityLabel(hits,dates),details:hits.map(hit=>hit.label+' · '+displayRange(hit.dates)).join(' / ')};
      });
      const release=button('Freigeben',()=>{choose(null);search.querySelector('input')?.focus();});
      function showPerson(id){
        entry.personId=id;
        who.textContent=id?(personName(people.find(item=>item._id===id))||'Person zugeordnet'):'Frei';
        search.hidden=Boolean(id);
        release.hidden=!id;
      }
      entry.showPerson=showPerson;
      showPerson(oldId);
      part.append(who,search,release,warning);
      for(const input of pair)input.addEventListener('input',updateCoverage);
      if(after)after.after(part);else periods.append(part);
      sections.set(part,entry);
      [...periods.children].forEach((item,index)=>item.firstElementChild.textContent='Split '+(index+1));
      updateCoverage();
      return {part,pair,entry};
    }
    for(const row of rows)appendPeriod(period(project,row),row);
    if(!rows.length)appendPeriod(bounds);
    const add=button('Weiteren Split hinzufügen',()=>{
      const tail=[...sections.values()].at(-1)?.pair;
      if(tail?.every(input=>input.value)&&tail[0].value<tail[1].value){
        const end=tail[1].value;
        const span=Math.round((Date.parse(end)-Date.parse(tail[0].value))/86400000);
        const next=dateStep(tail[0].value,Math.ceil(span/2));
        tail[1].resetPort?.();tail[1].value=dateStep(next,-1);
        appendPeriod([next,end]).pair[0].focus();
      }else appendPeriod(['','']).pair[0].focus();
    });
    const takeover=el('div');takeover.className='toolbar';
    const [from,to]=['Von','Bis'].map(label=>{const input=el('input');input.type='date';takeover.append(field(label,input));return input;});
    if(ports.length){
      const choice=selector([['','Hafen auswählen'],...ports.map(port=>[port.id,port.name+' · '+displayRange([port.start,port.end])])],'');
      choice.onchange=()=>{
        const port=ports.find(item=>item.id===choice.value);
        if(!port)return;
        const [start,end]=period(project);
        if(port.start<start||port.end>end){
          choice.value='';
          choice.setCustomValidity('Dieser Hafenaufenthalt liegt außerhalb des Vorhabens.');
          choice.reportValidity();
          choice.setCustomValidity('');
          return;
        }
        from.value=port.start;to.value=port.end;
      };
      takeover.prepend(field('Übergabe im Hafen',choice));
    }
    const message=el('p');message.setAttribute('role','status');
    takeover.append(button('Teilzeitraum für Wechsel einfügen',()=>{
      const match=[...sections].find(([part,{pair}])=>pair[0].value<from.value&&
        from.value<=to.value&&to.value<pair[1].value&&periods.contains(part));
      if(!match){message.textContent='Der Wechselzeitraum muss vollständig innerhalb eines bestehenden Abschnitts liegen.';return;}
      const [part,{pair,existing,copy,personId}]=match;
      const end=pair[1].value;
      pair[1].resetPort?.();pair[1].value=dateStep(from.value,-1);
      const middle=appendPeriod([from.value,to.value],undefined,undefined,part);
      const returning=appendPeriod([dateStep(to.value,1),end],undefined,existing||copy,middle.part);
      returning.entry.showPerson(personId);
      updateCoverage();
      message.textContent='Der mittlere Abschnitt ist frei. Die bisherige Besetzung bleibt davor und danach erhalten.';
    }));
    const save=el('button','Zeiträume speichern');save.type='submit';
    form.append(el('p','Gesamtzeitraum · '+displayRange(bounds)),coverage,periods,add,takeover,message,save,button('Abbrechen',()=>form.remove()));
    form.onsubmit=event=>{
      event.preventDefault();
      onSave([...periods.children].map(part=>{
        const {pair,existing,copy,personId}=sections.get(part);
        return {dates:pair.map(input=>input.value),existing,copy,personId};
      }));
    };
    return form;
  }
  async function savePeriods(project,area,index,art,previous,segments) {
    if([...assignmentDrafts.values()].some(draft=>draft.project._id===project._id&&draft.area===area&&draft.index===index&&draft.art===art)){
      throw Error('Bitte zuerst die geänderte Besetzung dieses Platzes speichern oder verwerfen.');
    }
    segments.sort((a,b)=>a.dates[0].localeCompare(b.dates[0]));
    const dates=segments.map(segment=>segment.dates);
    if(publicView||!rosterWrite||!hasPeriods())throw Error('Für Zeiträume sind zwei Datumsspalten und Schreibrechte nötig.');
    const [start,end]=period(project);
    if(dates.some(([from,to])=>!from||!to||from<start||to>end||from>to)){
      throw Error('Zeiträume müssen vollständig innerhalb des Vorhabens liegen. Das Enddatum darf nicht vor dem Beginn liegen.');
    }
    const signature=rows=>JSON.stringify(rows.map(row=>[row._id,...period(project,row),...links(row,'Name')]));
    roster=await read(rosterTable);
    if(signature(slotRows(project,area,index,art))!==signature(previous)){
      render();throw Error('Die Zeiträume wurden inzwischen geändert. Bitte erneut öffnen.');
    }
    const fields=pair=>Object.fromEntries(periodFields.map((name,i)=>[name,pair[i]||null]));
    const result=await loadPlanningTable(absenceTable);
    absences=result.rows;absenceIssue=result.issue;
    const warnings=segments.flatMap(segment=>{
      const source=segment.existing||segment.copy;
      const id=segment.personId;
      return id?conflicts(project,source,id,segment.dates,previous.map(row=>row._id)): [];
    });
    if((warnings.length||absenceIssue)&&segments.some(segment=>segment.personId)){
      const details=[...new Set(warnings.map(hit=>hit.label+' · '+displayRange(hit.dates)))];
      if(absenceIssue)details.push('Abwesenheiten konnten nicht geprüft werden.');
      if(!window.confirm(details.join('\n')+'\nZeiträume trotzdem speichern?'))return;
    }
    const created=[],updated=[],changedLinks=[];
    const linkPerson=(method,rowId,personId)=>sdk[method]({tableName:rosterTable,rowId,linkColumnName:'Name',otherRowId:personId}).then(checked);
    try {
      for(const segment of segments){
        if(segment.existing)continue;
        const rowData={Bereich:area,LfdNr:index,Art:art,...fields(segment.dates)};
        // A returning person keeps the source section's editable travel and catering values.
        for(const label of ['Anreise','Verpflegung']){
          const type=column(rosterTable,label)?.type;
          if(segment.copy&&['text','long-text','single-select'].includes(type)){
            const current=display(segment.copy,rosterTable,label);
            if(current)rowData[label]=current;
          }
        }
        const rowId=checked(await sdk.addRow({tableName:rosterTable,rowData})).row?._id;
        if(!rowId)throw Error('Die neue Zeitraumzeile wurde nicht bestätigt.');
        created.push(rowId);
        checked(await sdk.addLink({tableName:rosterTable,rowId,linkColumnName:'Anzeige',otherRowId:project._id}));
        if(segment.personId)await linkPerson('addLink',rowId,segment.personId);
      }
      for(const {existing,dates:pair,personId} of segments){
        if(!existing)continue;
        await sdk.updateRow({tableName:rosterTable,rowId:existing._id,rowData:fields(pair)}).then(checked);
        updated.push(existing);
        const oldId=links(existing,'Name')[0];
        if(oldId===personId)continue;
        if(oldId){await linkPerson('deleteLink',existing._id,oldId);changedLinks.push(['addLink',existing._id,oldId]);}
        if(personId){await linkPerson('addLink',existing._id,personId);changedLinks.push(['deleteLink',existing._id,personId]);}
      }
    } catch(error) {
      const undo=await Promise.allSettled([
        ...created.map(rowId=>sdk.deleteRow({tableName:rosterTable,rowId}).then(checked)),
        ...updated.map(row=>sdk.updateRow({tableName:rosterTable,rowId:row._id,rowData:fields(periodFields.map(name=>value(row,rosterTable,name)))}).then(checked))
      ]);
      for(const change of changedLinks.reverse()){
        try{await linkPerson(...change);}catch(reason){undo.push({status:'rejected',reason});}
      }
      if(undo.some(result=>result.status==='rejected'))throw Error(error.message+' Rückgängig machen war unvollständig. Bitte aktualisieren und die Zeiträume in BwTable prüfen.');
      throw error;
    }
    roster=await read(rosterTable);render();
  }
  const assignmentDrafts=new Map();
  const slotKey=(project,area,index,art)=>JSON.stringify([project._id,area,index,art]);
  const assignmentKey=(project,area,index,art,row)=>slotKey(project,area,index,art)+'/'+(row?._id||'');
  function queueAssignment(project,area,index,art,row,person) {
    if(busy||publicView||!rosterWrite)return;
    const key=assignmentKey(project,area,index,art,row);
    if((links(row,'Name')[0]||'')===(person?._id||''))assignmentDrafts.delete(key);
    else assignmentDrafts.set(key,{project,area,index,art,row,person});
    render();
  }
  async function saveAssignments(project) {
    roster=await read(rosterTable);
    projects=await read(projectsTable);
    const result=await loadPlanningTable(absenceTable);
    absences=result.rows; absenceIssue=result.issue;
    try {
      for(const [key,draft] of assignmentDrafts) {
        if(draft.project._id!==project._id)continue;
        const current=projects.find(item=>item._id===project._id);
        if(!current)throw Error('Das Vorhaben ist nicht mehr vorhanden.');
        if(await assign(current,draft.area,draft.index,draft.art,draft.row,draft.person)!==false)assignmentDrafts.delete(key);
      }
    } finally {
      roster=await read(rosterTable);
      render();
    }
  }
  async function assign(project,area,index,art,row,person) {
    if (publicView || !rosterWrite) throw Error('Für diese Aktion fehlt die Freigabe.');
    const rows=slotRows(project,area,index,art);
    const latest=row ? rows.find(entry=>entry._id===row._id) : rows[0];
    if (row?._id!==latest?._id || JSON.stringify(row ? links(row,'Name') : [])!==JSON.stringify(latest ? links(latest,'Name') : [])) {
      throw Error('Die Besetzung wurde inzwischen geändert. Bitte die Änderung verwerfen und den Platz erneut auswählen.');
    }
    row=latest;
    const existing = row && links(row,'Name');
    if (existing?.length>1) throw Error('Der Platz ist mehrfach besetzt.');
    if ((existing?.[0] || '') === (person?._id || '')) return;
    const hits=person?conflicts(project,row,person._id):[];
    if(person&&(hits.length||absenceIssue)){
      const notice=hits.map(hit=>hit.label+' · '+displayRange(hit.dates));
      if(absenceIssue)notice.push('Abwesenheiten konnten nicht geprüft werden.');
      if(!window.confirm(personName(person)+'\n'+notice.join('\n')+'\nTrotzdem zuordnen?'))return false;
    }
    let rowId=row?._id, created=false, added=false;
    const link=(method,id,name,other)=>sdk[method]({tableName:rosterTable,rowId:id,linkColumnName:name,otherRowId:other}).then(checked);
    try {
      if (!row && person) {
        rowId=checked(await sdk.addRow({tableName:rosterTable,rowData:{Bereich:area,LfdNr:index,Art:art}})).row?._id;
        if(!rowId) throw Error('Die neue Listenzeile wurde nicht bestätigt.');
        created=true;
        await link('addLink',rowId,'Anzeige',project._id);
      }
      if (person) {
        await link('addLink',rowId,'Name',person._id);
        added=true;
      }
      if (existing?.[0]) await link('deleteLink',rowId,'Name',existing[0]);
    } catch (error) {
      if (created) await sdk.deleteRow({tableName:rosterTable,rowId}).catch(()=>{});
      else if(added) await link('deleteLink',rowId,'Name',person._id).catch(()=>{});
      throw error;
    }
    if(created)roster.push({_id:rowId,Bereich:area,LfdNr:index,Art:art,Anzeige:[project._id],Name:[person._id]});
    else if(row)row.Name=person?[person._id]:[];
  }
  function picker(onChoose,area,assessment) {
    const box=el('div'), input=el('input'), list=el('div');
    input.type='search'; input.placeholder='Person suchen';
    input.setAttribute('aria-label','Person für '+area); input.autocomplete='off';
    list.className='suggestions'; list.setAttribute('role','listbox'); list.hidden=true;
    let choices=[], active=0, pointer=0;
    function close(){list.hidden=true; pointer=0;}
    function show(){
      const q=input.value.toLocaleLowerCase('de').trim().split(/[,\s]+/).filter(Boolean);
      choices=q.length?people.filter(p=>personName(p)&&q.every(x=>personName(p).toLocaleLowerCase('de').includes(x))).slice(0,8):[];
      list.replaceChildren(...choices.map((p,i)=>{
        const result=assessment?.(p);
        const b=button([personName(p),personValue(p,['DGrad','Dienstgrad']),result?.label].filter(Boolean).join(' · '),()=>onChoose(p));
        if(result?.details)b.title=result.details;
        b.tabIndex=-1; b.setAttribute('role','option'); b.setAttribute('aria-selected',String(i===active));
        b.onpointerdown=()=>{pointer=1;}; return b;
      }));
      list.hidden=!choices.length;
    }
    input.oninput=()=>{active=0;show();};
    input.onblur=()=>{if(!pointer){close();input.value='';}};
    input.onkeydown=e=>{
      if(e.key==='Escape'){close();input.value='';return;}
      if(list.hidden || !choices.length) return;
      if(e.key==='Tab'&&!e.shiftKey || e.key==='Enter'){e.preventDefault();onChoose(choices[active]);close();}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;show();}
    };
    box.append(input,list);
    return box;
  }
  let exportUrl = '', exportRequest = 0;
  let exportFile;
  const exportDialog=$('roster-export-dialog');
  const saveExport=$('roster-export-save');
  const copyExport=$('roster-export-copy');
  function embeddedDownloadPolicy(){
    if(window.parent===window)return '';
    try{
      const sandbox=window.frameElement?.sandbox;
      if(sandbox&&window.frameElement.hasAttribute('sandbox')&&!sandbox.contains('allow-downloads')){
        return 'Der BwTable-Rahmen erlaubt keine Datei-Downloads. Die Datei wurde erzeugt. Bitte die Seite mit Downloadfreigabe öffnen.';
      }
    }catch{}
    return 'Wenn im Browser keine Datei ankommt, prüfe die Downloadfreigabe der eingebetteten HTML-Seite.';
  }
  exportDialog.addEventListener('close',()=>{
    exportRequest++;
    const completedUrl=exportUrl;
    if(completedUrl)setTimeout(()=>URL.revokeObjectURL(completedUrl),30000);
    exportUrl='';exportFile=undefined;
    $('roster-export-link').removeAttribute('href');
    $('roster-export-open').removeAttribute('href');
  });
  async function prepareExport(format,name,headers,rows,project) {
    const request=++exportRequest;
    const link=$('roster-export-link');
    const message=$('roster-export-status');
    const open=$('roster-export-open');
    const diagnostic=$('roster-export-diagnostic');
    link.hidden=open.hidden=saveExport.hidden=copyExport.hidden=true;
    diagnostic.textContent='';
    message.textContent='Datei wird erstellt …';
    exportDialog.showModal();
    try{
      const mime=format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf';
      const blob=format==='xlsx'
        ?bwRosterWorkbook([[name],[projectName(project)],headers,...rows],name,[],true)
        :await bwRosterPdf(name,projectName(project),headers,rows);
      if(!exportDialog.open||request!==exportRequest)return;
      if(!(blob instanceof Blob)||!blob.size)throw Error('Der Export hat eine leere Datei erzeugt.');
      const content=new Uint8Array(await blob.slice(0,4).arrayBuffer());
      const signature=String.fromCharCode(...content);
      if(format==='pdf'?signature!=='%PDF':signature!=='PK\x03\x04')
        throw Error('Die erzeugte Datei hat ein ungültiges Format.');
      if(!exportDialog.open||request!==exportRequest)return;
      const stem=[name,projectName(project)].filter(Boolean).join(' - ').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,110);
      const filename=(stem||'Einschiffungsliste')+'.'+format;
      exportFile={blob,filename,mime,format,rows,headers};
      exportUrl=URL.createObjectURL(blob);
      link.href=exportUrl;
      link.download=filename;
      link.textContent=format==='xlsx'?'Excel herunterladen':'PDF herunterladen';
      link.hidden=false;
      if(format==='pdf'){open.href=exportUrl;open.hidden=false;}
      saveExport.hidden=typeof window.showSaveFilePicker!=='function';
      copyExport.hidden=format!=='xlsx';
      message.textContent='Datei erstellt · '+rows.length+' Zeilen · '+Math.ceil(blob.size/1024)+' KB';
      diagnostic.textContent=embeddedDownloadPolicy();
      link.onclick=()=>{message.textContent='Download angefordert. Ob der Browser speichert, siehst du in seiner Downloadliste.';};
      link.focus();
    }catch(error){
      if(request===exportRequest)message.textContent='Datei konnte nicht erstellt werden. '+error.message;
    }
  }
  saveExport.onclick=async()=>{
    if(!exportFile)return;
    const {blob,filename,mime,format}=exportFile, request=exportRequest;
    try{
      const file=await window.showSaveFilePicker({suggestedName:filename,types:[{
        description:format==='xlsx'?'Excel-Arbeitsmappe':'PDF-Dokument',accept:{[mime]:['.'+format]}
      }]});
      const stream=await file.createWritable();
      try{await stream.write(blob);await stream.close();}
      catch(error){await stream.abort().catch(()=>{});throw error;}
      if(request===exportRequest)$('roster-export-status').textContent='Datei gespeichert.';
    }catch(error){
      if(error.name!=='AbortError'&&request===exportRequest)$('roster-export-diagnostic').textContent=
        'Direktes Speichern ist hier nicht verfügbar. Verwende den Download oder die alternative Schaltfläche.';
    }
  };
  copyExport.onclick=async()=>{
    if(!exportFile)return;
    const request=exportRequest;
    const lines=[exportFile.headers,...exportFile.rows].map(row=>row.map(value=>{
      const text=String(value??'').replace(/[\t\r\n]+/g,' ');
      return /^\s*[=+@-]/.test(text)||/^0\d+$/.test(text)?"'"+text:text;
    }).join('\t')).join('\n');
    try{
      await navigator.clipboard.writeText(lines);
      if(request===exportRequest)$('roster-export-status').textContent='Tabelle kopiert. Du kannst sie in Excel einfügen.';
    }catch{
      if(request===exportRequest)$('roster-export-diagnostic').textContent='BwTable oder der Browser blockiert die Zwischenablage. Verwende den Dateidownload.';
    }
  };
  async function removeHarbor(project,port){
    if(!harborWrite||publicView||busy||setupProblem||!port.id)return;
    const label=port.name+' · '+displayRange([port.start,port.end]);
    const old=harbors.find(r=>r._id===port.id);
    if(!old)return;
    const shared=linkedIn(old,harborTable,'Vorhaben').length>1;
    const prompt=shared?'Nur aus diesem Vorhaben entfernen?':'Diesen Hafenaufenthalt endgültig löschen?';
    if(!window.confirm(projectName(project)+' · '+label+'\n'+prompt+' Bereits gespeicherte Personalzeiträume bleiben erhalten.'))return;
    await action(async()=>{
      const fresh=(await read(harborTable)).find(r=>r._id===port.id);
      const cols=harborColumns();
      if(!fresh||!linkedIn(fresh,harborTable,'Vorhaben').includes(project._id)||
        (linkedIn(fresh,harborTable,'Vorhaben').length>1)!==shared||
        display(fresh,harborTable,cols.Hafen)!==port.name||
        datePart(value(fresh,harborTable,cols.Ankunft))!==port.start||
        datePart(value(fresh,harborTable,cols.Abfahrt))!==port.end)
        throw Error('Der Hafeneintrag wurde verändert. Bitte aktualisieren.');
      const target={tableName:harborTable,rowId:port.id};
      if(shared)checked(await sdk.deleteLink({...target,linkColumnName:'Vorhaben',otherRowId:project._id}));
      else checked(await sdk.deleteRow(target));
      harbors=await read(harborTable);
      if(harbors.some(r=>r._id===port.id&&(!shared||linkedIn(r,harborTable,'Vorhaben').includes(project._id))))
        throw Error('Entfernung konnte nicht bestätigt werden. Bitte aktualisieren.');
      render();
    },'Hafenaufenthalt entfernen');
  }
  function harborPanel(project) {
    const panel=el('section'); panel.className='panel';
    panel.append(el('h3','Hafenplanung und Personalwechsel'));
    if(harborIssue){panel.append(el('p',harborIssue));return panel;}
    const ports=projectHarbors(project);
    const grid=el('div');grid.className='harbor-grid';panel.append(grid);
    const assignments=projectRosterRows(project,'Ostsee').filter(row=>jahresVorlagen.Ostsee.includes(display(row,rosterTable,'Bereich')));
    function editor(port) {
      const form=el('form'); form.className='toolbar';
      const fields=[['Hafen','text',port?.name],['Ankunft','date',port?.start],['Abfahrt','date',port?.end]].map(([label,type,current])=>{
        const input=el('input');input.type=type;input.required=true;input.value=current||'';
        form.append(field(label,input));return [label,input];
      });
      const save=el('button',port?'Hafenaufenthalt speichern':'Hafenaufenthalt hinzufügen');
      form.append(save);
      form.onsubmit=event=>{
        event.preventDefault();
        action(async()=>{
          const formValues=Object.fromEntries(fields.map(([label,input])=>[label,input.value.trim()]));
          const alias=harborColumns();
          const rowData=Object.fromEntries(Object.entries(formValues).map(([label,value])=>[alias[label],value]));
          const current=(await read(projectsTable)).find(row=>row._id===project._id);
          if(!current)throw Error('Das Vorhaben ist nicht mehr verfügbar.');
          const [start,end]=period(current);
          if(!start||!end||!formValues.Ankunft||!formValues.Abfahrt||!formValues.Hafen||formValues.Ankunft<start||formValues.Abfahrt>end||formValues.Ankunft>formValues.Abfahrt){
            throw Error('Hafen und gültige Aufenthaltsdaten innerhalb des Vorhabens angeben.');
          }
          if(port)checked(await sdk.updateRow({tableName:harborTable,rowId:port.id,rowData}));
          else{
            const rowId=checked(await sdk.addRow({tableName:harborTable,rowData})).row?._id;
            if(!rowId)throw Error('Der Hafenaufenthalt wurde nicht bestätigt.');
            try{checked(await sdk.addLink({tableName:harborTable,rowId,linkColumnName:'Vorhaben',otherRowId:project._id}));}
            catch(error){checked(await sdk.deleteRow({tableName:harborTable,rowId}));throw error;}
          }
          harbors=await read(harborTable);render();
        },'Hafenplanung');
      };
      return form;
    }
    const daily=new Map();
    for(const port of ports){
      const section=el('details');section.className='harbor-stop';
      section.append(el('summary',port.name+' · '+displayRange([port.start,port.end])));
      const list=el('ul');
      for(const row of assignments){
        const id=links(row,'Name')[0];
        if(!id)continue;
        const span=period(project,row);
        const area=display(row,rosterTable,'Bereich');
        const index=value(row,rosterTable,'LfdNr');
        const person=personName(people.find(candidate=>candidate._id===id))||rosterPublicName(row,id).last||rosterPublicName(row,id).linked||'Person zugeordnet';
        const travel=rosterValue(row,rosterTable,travelFields)||'Anreise offen';
        span.forEach((day,i)=>{
          const adjacent=dateStep(day,i===0?-1:1);
          const continuous=assignments.some(other=>other._id!==row._id&&links(other,'Name').includes(id)&&
            display(other,rosterTable,'Bereich')===area&&value(other,rosterTable,'LfdNr')===index&&overlap(period(project,other),[adjacent,adjacent]));
          if(continuous||day<port.start||day>port.end)return;
          const line=(i===0?'Einschiffen: ':'Ausschiffen: ')+person+' · '+areaLabel(area)+(i===0?' · '+travel:'');
          list.append(el('li',day+' · '+line));
          if(!daily.has(day))daily.set(day,new Set());
          daily.get(day).add(port.name+' · '+line);
        });
      }
      section.append(list.children.length?list:el('p','Keine Personalwechsel für diese Hafentage.'));
      if(harborWrite&&!setupProblem)section.append(button('Hafenaufenthalt bearbeiten',event=>{
        event.currentTarget.replaceWith(editor(port));
      }));
      if(harborWrite&&!setupProblem)section.append(button('Hafeneintrag löschen',()=>removeHarbor(project,port)));
      grid.append(section);
    }
    if(!ports.length)panel.append(el('p','Keine Hafenaufenthalte eingetragen.'));
    if(daily.size){
      const summary=el('details');summary.append(el('summary','An- und Abreisen nach Tag'));
      for(const [day,lines] of [...daily].sort(([a],[b])=>a.localeCompare(b))){
        const list=el('ul');for(const line of lines)list.append(el('li',line));
        summary.append(el('h4',day),list);
      }
      panel.append(summary);
    }
    if(harborWrite&&!setupProblem)panel.append(editor());
    return panel;
  }
  function qualificationStatus(row){
    return rosterValue(row,rosterTable,['SSich_Stat','Schiffssicherungsstatus','Schiffssicherung Status']).trim();
  }
  function meetsQualification(training,required,saoRequired){
    const value=String(training??'').trim().toLocaleUpperCase('de');
    const target=String(required??'').trim().toLocaleUpperCase('de');
    return value===target||(!saoRequired&&target==='LAE'&&value==='SAO');
  }
  function qualificationSummary(project, assignments) {
    const section=el('details');section.append(el('summary','Schiffssicherungsprüfung'));
    let rules;
    try{rules=qualificationRules(qualificationText(project));}
    catch(error){section.append(el('p',error.message));return section;}
    if(!rules.length){section.append(el('p','Für dieses Vorhaben ist kein Qualifikationsschlüssel hinterlegt.'));return section;}
    const bounds=period(project);
    const saoRequired=rules.some(rule=>rule.name.trim().toLocaleUpperCase('de')==='SAO');
    for(const rule of rules){
      const eligible=assignments.filter(item=>item.id&&meetsQualification(item.training,rule.name,saoRequired));
      const boundaries=new Set(bounds[0]&&bounds[1]?[bounds[0],dateStep(bounds[1],1)]:[]);
      const periods=[];
      for(const item of eligible){
        const clipped=overlap(bounds,item.dates);
        if(!clipped)continue;
        periods.push({id:item.id,dates:clipped});
        boundaries.add(clipped[0]);boundaries.add(dateStep(clipped[1],1));
      }
      const days=[...boundaries].sort();
      const gaps=[];
      for(let i=0;i<days.length-1;i++){
        const start=days[i], end=dateStep(days[i+1],-1);
        const count=new Set(periods.filter(item=>overlap(item.dates,[start,start])).map(item=>item.id)).size;
        if(count>=rule.count)continue;
        const previous=gaps.at(-1);
        if(previous?.count===count&&dateStep(previous.end,1)===start)previous.end=end;
        else gaps.push({count,start,end});
      }
      if(!gaps.length)section.append(el('p',rule.name+' · Soll '+rule.count+' im gesamten Zeitraum erfüllt'));
      for(const gap of gaps)section.append(el('p',rule.name+' · '+gap.count+' von '+rule.count+' · '+displayRange([gap.start,gap.end])));
    }
    return section;
  }
  const rosterFilters=new Map();
  function renderLists(root) {
    const selectedProject=projects.find(row=>row._id===selected);
    root.append(el('h2','Vorhaben auswählen'));
    projectCards(root,'listen');
    if(!selectedProject || !blocks(selectedProject).length)return;
    const p=selectedProject, sections=el('div');sections.className='lists';
    root.append(el('p',projectDetails(p)));
    const seafaring=listCategory(display(p,projectsTable,'Kategorie'))==='Seefahrt';
    if(seafaring&&internal)root.append(harborPanel(p));
    if(internal&&absenceIssue)root.append(el('p','Konfliktprüfung: '+absenceIssue));
    root.append(sections);
    const groups=blocks(p);
    if(!groups.length){sections.append(el('p','Für diese Kategorie ist keine Vorlage hinterlegt.'));return;}
    const pending=[...assignmentDrafts].filter(([,draft])=>draft.project._id===p._id);
    for(const [name,art,areas] of groups){
      const panel=el('section');panel.className='panel';panel.id=name==='Reachback'?'reachback-liste':'einschiffung-liste';panel.append(el('h2',name));
      const data=[], editing=!setupProblem&&!publicView&&rosterWrite, periods=hasPeriods();
      const privateDetails=internal&&!publicView;
      const headers=privateDetails?internalRosterFields:publicRosterFields;
      if(editing&&!periods)panel.append(el('p','Für „Platz teilen“ in Einschiffungslisten zwei Datumsspalten anlegen: Besetzung von und Besetzung bis.'));
      const grid=el('div');grid.className='roster-cards';
      let occupied=0;
      const cards=new Map(), planningRows=[], issueSlots=[];
      function addSlot(area,slot){
        const group=areaGroup(area);
        if(!cards.has(group)){
          const card=el('section');card.className='roster-card';
          const slots=el('div');slots.className='roster-slots';
          card.append(el('h3',areaLabel(group)),slots);
          grid.append(card);cards.set(group,slots);
        }
        if(area!==group)slot.prepend(el('span',area.slice(group.length+1)));
        cards.get(group).append(slot);
      }
      const slots=listSlots(p,art,areas);
      slots.forEach(({area,index})=>{
        const rows=slotRows(p,area,index,art);
        const editingId = row=>{
          const draft=editing&&assignmentDrafts.get(assignmentKey(p,area,index,art,row));
          return draft ? draft.person?._id : links(row,'Name')[0];
        };
        const occupiedPeriods=(rows.length?rows:[undefined]).filter(editingId).map(row=>period(p,row));
        const filled=coversPeriod(occupiedPeriods,period(p));
        if(filled)occupied++;
        const slot=el('div');slot.className='roster-slot';
        if(index>areas.length)slot.append(el('small','Zusatzplatz'));
        const issues=new Set(filled?[]:['Offene Besetzung']);
        const entries=[];
        for(const row of rows.length?rows:[undefined]){
          const pendingChange=editing&&assignmentDrafts.has(assignmentKey(p,area,index,art,row));
          const id=editingId(row);
          const person=id?people.find(s=>s._id===id):null;
          const publicName=rosterPublicName(row,id);
          const rank=personValue(person,['DGrad','Dienstgrad'])||display(row,rosterTable,'DGrad');
          const last=personValue(person,['Name','Nachname'])||publicName.last||publicName.linked;
          const first=personValue(person,['Vorname'])||(publicName.linked&&last===publicName.linked&&!publicName.last?'':publicName.first);
          const dates=period(p,row).filter(Boolean).join(' bis ');
          const fields={Bereich:areaLabel(area),Besetzung:id?'Besetzt':'Frei',Dienstgrad:id?rank:'',
            Nachname:id?last:'',Vorname:id?first:'',Zeitraum:dates};
          if(id&&privateDetails){
            const personal=names=>rosterValue(person,peopleTable,names);
            const assignment=names=>rosterValue(row,rosterTable,names);
            Object.assign(fields,{
              Personalnummer:personal(['PersNr','Personalnummer'])||assignment(['PersNr','Personalnummer']),
              Einheit:personal(['Einheit']),
              Teileinheit:personal(['Teileinheit','Teil-Einheit','TE']),
              Schiffsicherungsausbildung:personal(trainingFields)||assignment(trainingFields),
              Geschlecht:personal(['Geschlecht'])||assignment(['Geschlecht']),
              Verpflegung:assignment(['Verpflegung','Verpflegungsart'])||personal(['Verpflegung','Verpflegungsart']),
              Anreise:assignment(travelFields)
            });
          }
          if(id&&privateDetails){
            planningRows.push({id,dates:period(p,row),training:!pendingChange?qualificationStatus(row):''});
            if(!fields.Anreise||!fields.Verpflegung)issues.add('Fehlende Angaben');
            const hits=conflicts(p,row,id);
            if(hits.length){
              issues.add('Konflikte');
            }
          }
          data.push(headers.map(header=>fields[header] || '-'));
          const entry=el('div');entry.className='roster-entry';entry.dataset.occupied=String(Boolean(id));
          const identity=el('div');identity.className='roster-identity';
          const tag=el('span',id?'Besetzt':'Frei');tag.className='roster-badge';
          if(pendingChange)identity.append(el('span','Ungespeichert'));
          if(id){
            const nameParts=privateDetails?[last]:[first,last];
            const nameLabel=[rank,...nameParts].filter(Boolean).join(' ')||'Person zugeordnet';
            identity.append(el('strong',nameLabel));
            if(privateDetails||own(id)){
              const fullName=[rank,first,last].filter(Boolean).join(' ')||nameLabel;
              const hitArea=button('',()=>openPersonDetails(fields,fullName,headers,row,id,pendingChange,p));
              hitArea.className='roster-person-hit-area';
              hitArea.setAttribute('aria-haspopup','dialog');
              hitArea.setAttribute('aria-label','Personendetails für '+fullName);
              entry.append(hitArea);
            }
          }
          identity.append(tag);
          entry.append(identity);
          if(rows.length>1&&dates)entry.append(el('span',dates));
          if(fields.Schiffsicherungsausbildung){
            const training=el('small','Schiffsicherungsausbildung · '+fields.Schiffsicherungsausbildung);
            training.className='roster-training';
            entry.append(training);
          }
          if(editing){
            const selectPerson=target=>queueAssignment(p,area,index,art,row,target);
            const actions=el('div');actions.className='roster-entry-actions';
            actions.append(id?button('Freigeben',()=>selectPerson(null)):picker(selectPerson,areaLabel(area),candidate=>{
              const hits=conflicts(p,row,candidate._id);
              return {label:availabilityLabel(hits,period(p,row)),details:hits.map(hit=>hit.label+' · '+displayRange(hit.dates)).join('\n')};
            }));
            if(periods){
              actions.append(button(rows.length>1?'Zeiträume bearbeiten':'Platz teilen',()=>{
                const editor=slot.querySelector('.period-editor')||periodEditor(p,area,index,art,rows.length?rows:[undefined],dates=>
                  action(()=>savePeriods(p,area,index,art,rows,dates),name+' · '+area+' · Zeiträume'));
                entry.append(editor);
                editor.querySelector('input').focus();
              }));
            }
            entry.append(actions);
          }
          if(privateDetails&&id){
            const hits=conflicts(p,row,id);
            if(hits.length){
              identity.title=hits.map(hit=>hit.label+' · '+displayRange(hit.dates)).join(' / ');
            }
          }
          entries.push(entry);
        }
        slot.append(entries[0]);
        if(entries.length>1){
          const extra=el('dialog');extra.setAttribute('aria-label','Teilzeiträume für '+areaLabel(area));
          const close=button('Schließen',()=>extra.close());
          extra.append(el('h3',areaLabel(area)+' · Teilzeiträume'),...entries.slice(1),close);
          const more=button('+'+(entries.length-1),()=>extra.showModal());
          more.className='roster-split-more';more.setAttribute('aria-haspopup','dialog');
          more.setAttribute('aria-label','Weitere Teilzeiträume für '+areaLabel(area)+' anzeigen');
          slot.append(more,extra);
        }
        if(privateDetails&&issues.has('Fehlende Angaben'))slot.append(el('small','Anreise oder Verpflegung fehlt.'));
        if(privateDetails&&issues.has('Offene Besetzung'))slot.append(el('small','Besetzung fehlt im ganzen Zeitraum oder in einem Teilzeitraum.'));
        issueSlots.push({slot,issues});
        addSlot(area,slot);
      });
      const heading=el('div');heading.className='roster-summary';
      const progress=el('progress');progress.max=slots.length;progress.value=occupied;
      progress.setAttribute('aria-label','Besetzte Plätze');
      heading.append(el('strong',occupied+' von '+slots.length+' besetzt'),el('span',(slots.length-occupied)+' offen'),progress);
      const exportButtons=el('div');exportButtons.className='toolbar';
      const exportData=format=>{
        if(pending.length&&!publicView&&!window.confirm('Die Liste enthält ungespeicherte Änderungen. Die aktuell angezeigte Liste trotzdem exportieren?'))return;
        void prepareExport(format,name,headers,data,p);
      };
      exportButtons.append(button('Excel',()=>exportData('xlsx')),button('PDF',()=>exportData('pdf')));
      panel.append(heading,exportButtons);
      if(privateDetails){
        const key=p._id+' · '+name;
        const kinds=['Offene Besetzung','Konflikte','Fehlende Angaben'];
        const filter=selector([['','Alle Plätze'],...kinds.map(kind=>[kind,kind+' ('+issueSlots.filter(item=>item.issues.has(kind)).length+')'])],rosterFilters.get(key)||'');
        const apply=()=>{
          rosterFilters.set(key,filter.value);
          for(const {slot,issues} of issueSlots)slot.hidden=Boolean(filter.value&&!issues.has(filter.value));
          for(const node of grid.children)node.hidden=![...node.querySelectorAll('.roster-slot')].some(slot=>!slot.hidden);
        };
        filter.onchange=apply;apply();
        const check=el('section');check.className='roster-review';
        check.append(el('h3','Listenprüfung'),field('Plätze filtern',filter));
        if(seafaring&&name==='Einschiffungsliste')check.append(qualificationSummary(p,planningRows));
        panel.append(check);
      }
      if(editing)panel.append(extraSlotForm(p,name,art,areas));
      panel.append(grid);
      sections.append(panel);
    }
    if(!publicView&&rosterWrite&&pending.length){
      const footer=el('div');footer.className='roster-save';
      footer.append(el('span',pending.length+' ungespeichert'),
        button('Speichern',()=>action(()=>saveAssignments(p),'Besetzungen · '+projectName(p))),
        button('Änderungen verwerfen',()=>{for(const [key] of pending)assignmentDrafts.delete(key);render();}));
      root.append(footer);
    }
  }
  function renderStart(root) {
    root.append(el('h2','Offene Plätze nach Vorhaben'));
    let shown=0;
    for(const project of projects.filter(projectName)){
      const entries=blocks(project);
      if(!entries.length)continue;
      const holder=el('section');holder.className='open-project';
      holder.append(el('h3',projectName(project)));
      const details=projectDetails(project);
      if(details)holder.append(el('p',details));
      const cards=el('div');cards.className='vacancy-lists';
      let openTotal=0;
      for(const [name,art,areas] of entries){
        const counts=new Map();
        listSlots(project,art,areas).forEach(({area,index})=>{
          const rows=slotRows(project,area,index,art);
          if(!coversPeriod(rows.filter(row=>links(row,'Name').length).map(row=>period(project,row)),period(project)))counts.set(area,(counts.get(area)||0)+1);
        });
        const open=[...counts.values()].reduce((sum,n)=>sum+n,0);
        openTotal+=open;
        const card=el('article');card.className='panel vacancy-list open-slot-card';
        const badge=el('span',open?open+' offen':'Vollständig besetzt');badge.className='vacancy-count';
        card.append(el('h4',name),badge);
        if(open){
          const list=el('ul');list.className='vacancy-areas';
          for(const [area,count] of counts){
            const item=el('li');
            item.append(el('span',areaLabel(area)),el('strong',String(count)));list.append(item);
          }
          card.append(list);
        }
        card.append(button(name+' öffnen',()=>navigate('listen',project._id,name)));
        cards.append(card);
      }
      if(openTotal){holder.append(cards);root.append(holder);shown++;}
    }
    if(!shown) root.append(el('p','Keine offenen Plätze in Vorhaben mit Listenvorlage.'));
  }
  function navigate(next,projectId=selected,section) {
    if(!tabs.includes(next))return;
    const returning=!$('planBox').hidden;
    window.hideBasisPlan();
    page=next;selected=projectId;
    if(returning){action(async()=>{await tables();render();},'Vorhaben aktualisieren');return;}
    const project=projects.find(row=>row._id===projectId);
    if(project && next==='listen'){
      const category=listCategory(display(project,projectsTable,'Kategorie'));
      if(category)categorySelection.listen=category;
    }
    try {
      render();
      if(setupProblem)report(setupProblem,'Einrichtung und Laden');
      if(section) $(section==='Reachback'?'reachback-liste':'einschiffung-liste')?.scrollIntoView?.({block:'start'});
    } catch(error){report(error,'Ansicht · '+next);}
  }
  function render(){
    if(!page)return;const root=$('content');titleSizer.disconnect();root.replaceChildren();
    root.setAttribute('aria-labelledby',page);
    for(const id of ['vorhaben','listen','start']) {
      const tab=$(id);
      if(!tab)continue;
      tab.tabIndex=page===id?0:-1;
      tab.setAttribute('aria-selected',String(page===id));
      if(page===id)tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
    ({start:renderStart,vorhaben:renderProjects,listen:renderLists})[page](root);
  }

  tabs.forEach((id,index)=>{
    const tab=$(id);
    if(!tab)return;
    const open=()=>navigate(id,id==='vorhaben'?'':selected);
    tab.onclick=open;
    tab.onkeydown=event=>{
      const target={
        ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,
        Home:0,End:tabs.length-1
      }[event.key];
      if(target===undefined)return;
      event.preventDefault();
      const next=$(tabs[target]);
      next.focus();
      next.click();
    };
  });
  $('personal-refresh').onclick=()=>action(async()=>{await tables();render();},'Einrichtung und Laden');
  $('bw-feedback-open').hidden=!has('feedback-senden');
  if(page)action(async()=>{await tables();render();},'Einrichtung und Laden');
  else if(!window.planDirect)window.openBasisPlan(has('planung-bearbeiten')?'plans':has('planung-ansehen')?'public':has('vorlagen-bearbeiten')?'templates':'plans');
})();
