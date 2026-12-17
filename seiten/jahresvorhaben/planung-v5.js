'use strict';

(async () => {
  const d = bwPlanungsdaten;
  const sdk = bwAccess.sdk;
  const access = bwAccess;
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), {textContent:text ?? '', className:cls ?? ''});
  const button = (text, fn, cls) => {
    const node = el('button', text, cls);
    node.type = 'button';
    node.onclick = fn;
    return node;
  };
  const labeled = (text, control) => {
    const label = el('label', text);
    label.append(control);
    return label;
  };
  const input = (value, type = 'text') => Object.assign(el('input'), {type, value:value ?? ''});
  const select = (options, value) => {
    const control = el('select');
    options.forEach(([key, text]) => control.add(new Option(text, key)));
    control.value = value ?? '';
    return control;
  };
  const checkbox = (text, checked, onChange) => {
    const control = input('', 'checkbox');
    control.checked = checked;
    control.onchange = () => onChange(control.checked);
    const label = el('label', '', 'check');
    label.append(control, text);
    return label;
  };
  const optionList = (source, name) => {
    const column = source.columns.get(name);
    return column?.data?.options ?? column?.options ?? [];
  };
  const cell = value => String(value?.name ?? value?.id ?? value ?? '');
  const labels = {ready:'Kann durchgeführt werden', progress:'In Vorbereitung', empty:'Noch nicht begonnen'};
  const permitted = code => !access.guest && !!access.personId && access.has(code);
  $('bw-feedback-open').hidden=!permitted('feedback-senden');
  const canRead=permitted('planung-ansehen');
  const canEdit = permitted('planung-bearbeiten');
  const identified = !access.guest && !!access.personId;
  const assigned = row => identified && (d.plan(row)?.roles ?? [])
    .some(role => d.ids(role.people).includes(access.personId));
  const mayEdit = row => canEdit || (access.planEntry && assigned(row));
  let hasAssigned = false;
  const canExport = permitted('planung-exportieren');
  const canTemplate = permitted('vorlagen-bearbeiten');
  const content = $('planContent');
  const say = text => { $('planMessage').textContent = text; };
  const clone = value => JSON.parse(JSON.stringify(value));
  const blank = () => ({version:1, category:'', name:'', roles:[], tasks:[], participants:[], removed:[], signup:''});
  let projectTable, peopleTable, templates, signups, people, qualificationOptions, tab = canEdit?'plans':canRead?'public':'templates', selected = '', busy = false;

  async function load() {
    [projectTable, peopleTable, templates] = await Promise.all([
      identified?d.read(sdk, 'Vorhaben'):{rows:[]}, d.read(sdk, '2Kp Personal'), canEdit||canTemplate?d.read(sdk, 'Planungsvorlagen'):{rows:[]}
    ]);
    hasAssigned = access.planEntry && projectTable.rows.some(assigned);
    if (hasAssigned && !canRead && !canTemplate) tab = 'plans';
    $('plans').hidden = !(canEdit || hasAssigned);
    if (canEdit || hasAssigned) {
      try {
        signups = (await d.read(sdk, 'Informationen')).rows.filter(row =>
          ['Meldung','985851'].includes(cell(row.Art ?? row.HgnN)) &&
          cell(row.Status ?? row.DMNK) === 'Eintragung offen');
      } catch {
        signups = null;
      }
    }
    people = new Map(peopleTable.rows.map(person => [person._id, person]));
    qualificationOptions = optionList(peopleTable, 'Zusatz ATN');
    render();
  }

  function nameOf(id) {
    const person = people.get(id);
    return person ? [person.Vorname, person.Name].filter(Boolean).join(' ') || 'Person ohne Namen' : 'Verknüpfte Person';
  }
  const values = value => Array.isArray(value) ? value : value ? [value] : [];
  const optionId = (options,value) => {
    const option = options.find(item => [value?.id,value?.name,cell(value)].some(key =>
      key != null && [String(item.id),item.name].includes(String(key))));
    return option ? String(option.id) : cell(value);
  };
  function qualified(person, qualification, options = qualificationOptions) {
    const available = values(person['Zusatz ATN']).map(value => optionId(options,value));
    return values(qualification).every(value => available.includes(optionId(options,value)));
  }

  async function verifyCurrent(row) {
    const source = await d.read(sdk,'Vorhaben');
    const current = source.rows.find(item => item._id === row._id);
    const fields = [d.field,'Bezeichnung','Beginn','Ende'];
    if (!current || !mayEdit(current) || (!d.plan(row) && !eligible(current)) ||
        fields.some(field => cell(current[field]?.text ?? current[field]) !== cell(row[field]?.text ?? row[field])) ||
        JSON.stringify(d.linkedParticipants(current).sort()) !== JSON.stringify(d.linkedParticipants(row).sort())) {
      throw Error('Das Vorhaben oder deine Freigabe wurde geändert. Bitte aktualisieren.');
    }
    return current;
  }

  async function writePlan(current, wanted, fields) {
    const before = d.linkedParticipants(current);
    const removals = before.filter(id => !wanted.includes(id));
    const additions = wanted.filter(id => !before.includes(id));
    const applied = [];
    async function change(method,otherRowId) {
      d.checked(await sdk[method]({tableName:'Vorhaben',rowId:current._id,
        linkColumnName:'Teilnehmer_Planung',otherRowId}));
    }
    try {
      for (const id of additions) {
        await change('addLink',id);
        applied.push(['deleteLink',id]);
      }
      for (const id of removals) {
        await change('deleteLink',id);
        applied.push(['addLink',id]);
      }
      await write('Vorhaben',current._id,fields,current);
    } catch (error) {
      const row = await d.read(sdk,'Vorhaben').then(result =>
        result.rows.find(item => item._id === current._id)).catch(() => null);
      const sameLinks = row && JSON.stringify(d.linkedParticipants(row).sort()) === JSON.stringify([...wanted].sort());
      if (sameLinks && cell(row[d.field]?.text ?? row[d.field]) === cell(fields[d.field])) return;
      if (!row || cell(row[d.field]?.text ?? row[d.field]) !== cell(current[d.field]?.text ?? current[d.field])) {
        throw Error('Speicherstand unklar. Bitte aktualisieren und Teilnehmerverknüpfungen prüfen.');
      }
      for (const [method,id] of applied.reverse()) {
        try { await change(method,id); }
        catch { throw Error('Teilnehmerverknüpfungen konnten nur teilweise gespeichert werden. Bitte aktualisieren und erneut speichern.'); }
      }
      throw error;
    }
  }

  async function write(tableName, rowId, rowData, current) {
    if (tableName === 'Vorhaben' && !(rowId ? mayEdit(current ?? {}) : canEdit)) {
      throw Error('Für dieses Vorhaben fehlt die Bearbeitungsfreigabe.');
    }
    if(!(tableName==='Vorhaben' && tab==='plans' ||
         tableName==='Planungsvorlagen' && canTemplate && tab==='templates'))throw Error('Keine Schreibfreigabe.');
    const response = rowId ? await sdk.updateRow({tableName,rowId,rowData}) : await sdk.addRow({tableName,rowData});
    return d.checked(response);
  }

  function action(task) {
    return async () => {
      if (busy) return;
      busy = true;
      content.inert = true;
      say('');
      try { await task(); } catch (error) { say(error.message || 'Die Aktion ist fehlgeschlagen.'); }
      finally { busy = false; content.inert = false; }
    };
  }

  const collator=new Intl.Collator('de',{sensitivity:'base'});
  const compare=(a,b)=>collator.compare(people.get(a)?.Name||'',people.get(b)?.Name||'')||collator.compare(nameOf(a),nameOf(b));
  const sorted=ids=>[...new Set(ids)].sort(compare);
  function exportsFor(get){
    const tools=el('div','','part-tools');
    for(const format of ['PDF','Excel'])tools.append(button(format+' herunterladen',action(async()=>{
      if(!permitted('planung-exportieren'))throw Error('Export nicht freigegeben.');
      const [title,start,end,ids]=get();
      const rows=sorted(ids).map((id,i)=>[String(i+1),people.get(id)?.Name||nameOf(id),people.get(id)?.Vorname||'','']);
      await window.basisExport(format,title,pretty(start)+' – '+pretty(end),rows);
    })));
    return tools;
  }
  function sizeGrid(slots){slots.style.setProperty('--places',String(Math.min(4,slots.children.length)||1))}
  function countSlots(role){return Math.max(role.people.length,role.maximum??Math.max(1,role.minimum||0))}
  function planEditor(host, row, initial, isNew) {
    const saved = d.plan(row),fresh=new Set();
    let plan = clone(saved ?? initial ?? blank());
    plan.participants = d.participants(row, saved);
    const linked=d.ids(row.Teilnehmerliste_Information);
    if(!saved && linked.length===1 && signups?.some(s=>s._id===linked[0]))plan.signup=linked[0];
    const requestId = saved?.requestId ?? crypto.randomUUID();
    const dateTime = value => d.date(value).replace(' ','T') + (d.date(value).length === 10 ? 'T00:00' : '');
    const title = input(row.Bezeichnung);
    const start = input(dateTime(row.Beginn), 'datetime-local');
    const end = input(dateTime(row.Ende), 'datetime-local');
    const display = select([['','Anzeige auswählen'], ...d.companyDisplays(projectTable).map(option => [option.name,option.name])]);
    const choices = templates.rows.filter(t => d.parse(t.Vorlagendaten));
    const templateControl = select([['','Vorlage auswählen'], ...choices.map(t => [t._id,t.Name])]);
    const signupControl = select([['','Ohne Eintragungsliste'], ...(signups ?? []).map(item => [
      item._id, [item.Titel ?? item['0000'], d.date(item.Datum ?? item.Pj2m)].filter(Boolean).join(' · ')
    ]), ...(plan.signup && !signups?.some(item => item._id === plan.signup) ? [[plan.signup,'Bisherige Eintragungsliste']] : [])], plan.signup);
    const editor = el('section', '', 'card');
    const fields = el('div', '', 'fields');
    const attendance = el('div', '', 'editor-people');
    const checklist = el('aside', '', 'group editor-checklist');
    const layout = el('div', '', 'editor-layout');
    const indicator = el('p');
    const actions = el('div', '', 'actions');
    layout.append(attendance, checklist);
    editor.append(el('h3',isNew ? 'Neue Planung' : d.title(row)),fields,indicator,layout,actions);
    const allowed = mayEdit(row);
    for (const control of [title,start,end,display,templateControl,signupControl]) control.disabled = !allowed;
    fields.append(labeled('Bezeichnung',title),labeled('Beginn',start),labeled('Ende',end));
    if (isNew) fields.append(labeled('Anzeige',display));
    const updateStatus = () => {
      const state = d.status(plan);
      editor.dataset.state = state;
      indicator.textContent = labels[state];
    };
    function peoplePicker(label, selectedPeople, candidates, maximum, onChange = updateStatus) {
      if (!allowed) {
        const group = el('section', '', 'group');
        group.append(el('h4', label), ...selectedPeople.map(id=>el('p',nameOf(id))));
        return group;
      }
      return bwPlanungPersonen.picker({label, selected:selectedPeople, candidates, nameOf, maximum, onChange});
    }
    function renderBlocks() {
      attendance.replaceChildren(el('h3','Funktionspersonal'));
      const byGroup = Map.groupBy ? Map.groupBy(plan.roles, role => role.group) :
        plan.roles.reduce((map,role) => map.set(role.group,[...(map.get(role.group) ?? []),role]),new Map());
      for (const [group, roles] of byGroup) {
        const block=el('section','','roster-card'), slots=el('div','','roster-slots');
        block.append(el('h4',group || 'Funktionen'),slots);
        for(const role of roles){
          const required=values(role.qualification);
          const candidates=[...people.values()].filter(person=>qualified(person,required)&&!role.people.includes(person._id));
          const count=role.maximum==null?Math.max(countSlots(role),role.people.length+1):countSlots(role);
          for(let index=0;index<count;index++){
            const id=role.people[index], choice=id?[id]:[];
            const slot=el('div','','roster-slot');
            slot.append(el('div',role.name,'function-name'));
            if(required.length) {
              const labels=required.map(value=>qualificationOptions.find(option=>String(option.id)===optionId(qualificationOptions,value))?.name ?? cell(value));
              slot.append(el('small','Erforderliche Zusatz-ATN: '+labels.join(', ')));
            }
            const entry=el('div','','roster-entry');
            entry.append(el('small',id?'Besetzt':'Frei',id?'filled':'free'));
            const picker=peoplePicker(role.name,choice,candidates,1,()=>{
              if(id)role.people.splice(index,1);
              else if(choice.length)role.people.push(choice[0]);
              renderBlocks();
              const vacant=attendance.querySelector('.roster-entry input');
              if(vacant)vacant.focus({preventScroll:true});
            });
            picker.querySelector('h4').hidden=true;
            entry.append(picker);
            slot.append(entry);
            slots.append(slot);
          }
        }
        sizeGrid(slots);attendance.append(block);
      }
      plan.participants=sorted(plan.participants);
      let previous=[...plan.participants];
      const importButton=button('Aus Eintragungsliste übernehmen',action(async()=>{
        if(!signupControl.value)throw Error('Bitte eine offene Eintragungsliste auswählen.');
        const list=(await d.read(sdk,'Informationen')).rows.find(row=>row._id===signupControl.value &&
          ['Meldung','985851'].includes(cell(row.Art??row.HgnN)) && cell(row.Status??row.DMNK)==='Eintragung offen');
        if(!list)throw Error('Eintragungsliste ist nicht mehr offen oder nicht lesbar.');
        const incoming=sorted(d.ids(list.Meldepflichtige??list.rYlF)).filter(id=>!plan.participants.includes(id)&&!plan.removed?.includes(id));
        for(const id of incoming){fresh.add(id);plan.participants.push(id)}
        renderBlocks();
        say(incoming.length?incoming.length+' neu übernommen. Bitte Planung speichern.':'Keine neuen Teilnehmer.');
      }),'primary');
      attendance.append(bwPlanungPersonen.picker({label:'Teilnehmer',selected:plan.participants,candidates:[...people.values()],nameOf,compare,fresh,importButton,onChange:()=>{
        plan.removed = [...new Set([...(plan.removed ?? []),...previous.filter(id => !plan.participants.includes(id))])]
          .filter(id => !plan.participants.includes(id));
        previous = [...plan.participants];
        updateStatus();
      }}));
      checklist.replaceChildren(el('h3','Checkliste'));
      if (!plan.tasks.length) checklist.append(el('p','Keine Punkte in der Vorlage.'));
      for (const task of plan.tasks) {
        const item = checkbox(task.name + (task.required ? '' : ' (optional)'),task.done,done => {
          task.done = done;
          updateStatus();
        });
        item.querySelector('input').disabled = !allowed;
        checklist.append(item);
      }
      updateStatus();
    }
    if (!saved && allowed) {
      fields.append(labeled('Vorlage',templateControl));
      templateControl.onchange = () => {
        const choice = choices.find(t => t._id === templateControl.value);
        const template = d.parse(choice?.Vorlagendaten);
        if (!template) return;
        plan = {...blank(), ...template, templateId:choice._id, name:choice.Name,
          category:choice.Kategorie, participants:plan.participants, removed:plan.removed, signup:plan.signup,
          roles:template.roles.map(role => ({...role,people:[]})), tasks:template.tasks.map(task => ({...task,done:false}))};
        if (!title.value) title.value = choice.Name;
        renderBlocks();
      };
    }
    if (allowed) {
      fields.append(labeled('Eintragungsliste',signupControl));
      signupControl.onchange = () => {plan.signup = signupControl.value;};
      if (signups === null) editor.append(el('p','Eintragungslisten konnten nicht geladen werden.'));
      actions.append(button('Planung speichern',action(async () => {
        if (!title.value.trim() || !start.value || !end.value || end.value < start.value) {
          throw Error('Bezeichnung und gültigen Zeitraum eintragen.');
        }
        if (!plan.templateId) throw Error('Bitte eine Vorlage wählen.');
        if (isNew && !display.value) throw Error('Bitte eine Anzeige wählen.');
        const assignedRoles=plan.roles.filter(role=>values(role.qualification).length && role.people.length);
        if(assignedRoles.length) {
          const currentPeople=await d.read(sdk,'2Kp Personal');
          const currentOptions=optionList(currentPeople,'Zusatz ATN');
          const byId=new Map(currentPeople.rows.map(person=>[person._id,person]));
          for(const role of assignedRoles) {
            if(role.people.some(id=>!qualified(byId.get(id) ?? {},role.qualification,currentOptions))) {
              throw Error('Erforderliche Zusatz-ATN fehlt: '+role.name+'. Bitte Person neu auswählen.');
            }
          }
        }
        let current;
        if (isNew) {
          const loaded = await d.read(sdk,'Vorhaben');
          current = loaded.rows.find(item => d.plan(item)?.requestId === requestId);
          if (!current) {
            const result = await write('Vorhaben',null,{...d.newProjectFields(display.value),
              Bezeichnung:title.value.trim(),Beginn:start.value.replace('T',' '),Ende:end.value.replace('T',' '),
              [d.field]:JSON.stringify({...blank(),templateId:plan.templateId,requestId})});
            const id = result?._id ?? result?.row?._id;
            current = (await d.read(sdk,'Vorhaben')).rows.find(item =>
              (id && item._id === id) || d.plan(item)?.requestId === requestId);
          }
          if (!current) throw Error('Das neu angelegte Vorhaben konnte nicht gelesen werden.');
        } else {
          current = await verifyCurrent(row);
        }
        plan.requestId = requestId;
        plan.participantsLinked = true;
        await writePlan(current,plan.participants,{Bezeichnung:title.value.trim(),
          Beginn:start.value.replace('T',' '),Ende:end.value.replace('T',' '),[d.field]:JSON.stringify(plan)});
        selected = current._id;
        await load();
        say('Planung gespeichert.');
      }),'primary'));
    }
    if (saved && canEdit) actions.append(button('Planung löschen',action(async () => {
      if (!window.confirm('Planung „'+d.title(row)+'“ und ihre Teilnehmerverknüpfungen löschen? Das Vorhaben bleibt erhalten.')) return;
      const current = await verifyCurrent(row);
      await writePlan(current,[],{[d.field]:''});
      selected = '';
      await load();
      say('Planung gelöscht.');
    })));
    if(canExport)actions.append(exportsFor(()=>[title.value,start.value,end.value,plan.participants]));
    renderBlocks();
    host.replaceChildren(editor);
  }

  function categoryName(row){
    const raw=row.Kategorie??row.CS36;
    const value=Array.isArray(raw)?raw.length===1?raw[0]:null:raw;
    const key=String(value?.id??value??'').trim();
    const options=optionList(projectTable,'Kategorie');
    return String(options.find(o=>String(o.id)===key)?.name??value?.name??value?.display_value??
      ((!options.length&&({'557199':'IGF / grüne Ausbildung','797843':'Ausb. durch Kp'})[key])||key)).normalize('NFC').trim();
  }
  function eligible(row){
    return !/^(seefahrt|(?:kdrg|kommandierung)boot(?:sys|system)check)$/.test(categoryName(row).toLowerCase().replace(/[^a-z]/g,''));
  }
  const pretty=value=>d.date(value).replace(/^(\d{4})-(\d{2})-(\d{2})/,'$3.$2.$1');
  function renderPlans() {
    const cards = el('div','','cards');
    const editor = el('div');
    const rows = projectTable.rows.filter(row => d.plan(row) && mayEdit(row)).sort((a,b) => d.date(a.Beginn).localeCompare(d.date(b.Beginn)));
    const newRow = {};
    let selectedExisting;
    const choose = id => {
      selected = id;
      if(selectedExisting && selectedExisting.value!==id)selectedExisting.value='';
      for (const card of [...cards.children,...past.children]) card.setAttribute('aria-pressed',String(card.dataset.id === id));
      if (id === 'new') planEditor(editor,newRow,null,true);
      else {
        const chosen = projectTable.rows.find(row => row._id === id);
        if (chosen && mayEdit(chosen) && (d.plan(chosen)||eligible(chosen))) planEditor(editor,chosen,null,false);
      }
    };
    const archive=el('details'), past=el('div','','cards');
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
    for (const row of rows) {
      const plan = d.plan(row);
      const state = d.status({...plan,participants:d.participants(row,plan)});
      const card = button('',() => choose(row._id),'card');
      card.dataset.state = state;
      card.dataset.id = row._id;
      card.setAttribute('aria-pressed',String(selected === row._id));
      card.append(el('strong',d.title(row)),el('span',pretty(row.Beginn)),el('small',labels[state]));
      (d.date(row.Ende||row.Beginn).slice(0,10)<today?past:cards).append(card);
    }
    if (canEdit) {
      const controls = el('div','','actions');
      selectedExisting = select([['','Bitte auswählen'], ...projectTable.rows.filter(row => eligible(row) && !d.plan(row) && !(row.Planungsdaten?.text??row.Planungsdaten))
        .sort((a,b) => d.date(a.Beginn).localeCompare(d.date(b.Beginn)))
        .map(row => [row._id,[d.title(row),pretty(row.Beginn)].join(' · ')])]);
      selectedExisting.title='Vorhaben ohne Listenvorlage';
      selectedExisting.onchange = () => { if (selectedExisting.value) choose(selectedExisting.value); };
      controls.append(button('Neue Planung',() => choose('new'),'primary'),labeled('Bestehendes Vorhaben',selectedExisting));
      controls.append(el('small','Vorhaben ohne Listenvorlage','hint'));
      content.append(controls);
    }
    content.append(el('h2','Laufende Planungen','divider'),cards);
    if(past.children.length){
      archive.append(el('summary','Vergangene Planungen ('+past.children.length+')'),past);
      content.append(archive);
    }
    editor.className='editor';
    content.append(editor);
    if (!cards.children.length) cards.append(el('p','Keine laufenden Planungen.'));
    if (selected){choose(selected);if(selectedExisting && [...selectedExisting.options].some(o=>o.value===selected))selectedExisting.value=selected;}
  }

  function renderTemplates() {
    const editor = el('div');
    const cards = el('div','','cards');
    function open(row) {
      const template = clone(d.parse(row?.Vorlagendaten) ?? {roles:[],tasks:[]});
      for (const role of template.roles) {
        role.qualification = values(role.qualification).map(value => optionId(qualificationOptions,value));
      }
      const name = input(row?.Name);
      const categories = optionList(templates,'Kategorie');
      const category = select([['','Kategorie auswählen'], ...categories.map(o=>[o.id,o.name])],
        optionId(categories,row?.Kategorie));
      const head = el('div','','fields');
      head.append(labeled('Vorlagenname',name),labeled('Kategorie',category));
      const body = el('section','','card');
      const roles = el('div'), tasks = el('div');
      function draw() {
        roles.replaceChildren();
        const groups = [...new Set(template.roles.map(role => role.group))];
        for (const group of groups) {
          const block = el('section','','group');
          const groupRoles = template.roles.filter(role => role.group === group);
          const groupControl = input(group);
          groupControl.oninput = () => {
            for (const role of groupRoles) role.group = groupControl.value.trim();
          };
          block.append(labeled('Gruppe',groupControl));
          for (const role of groupRoles) {
            const line = el('div','','fields');
            const fields = [
              ['Funktion','name',input(role.name)],
              ['Mindestanzahl','minimum',input(role.minimum,'number')],
              ['Höchstanzahl (leer = variabel)','maximum',input(role.maximum,'number')],
            ];
            const qualifications = el('div','','qualification-picker');
            const selectedOptions = new Set(role.qualification);
            const summary = el('button','','qualification-toggle');
            summary.type = 'button';
            summary.setAttribute('aria-expanded','false');
            const options = el('div','','qualification-options');
            options.hidden = true;
            const setExpanded = expanded => {
              options.hidden = !expanded;
              summary.setAttribute('aria-expanded',String(expanded));
            };
            summary.addEventListener('click',()=>setExpanded(options.hidden));
            qualifications.addEventListener('keydown',event=>{
              if(event.key!=='Escape' || options.hidden) return;
              event.stopPropagation();
              setExpanded(false);
              summary.focus();
            });
            const updateSummary = () => {
              summary.textContent = 'Zusatz-ATN · ' + (selectedOptions.size ? selectedOptions.size + ' ausgewählt' : 'Keine ausgewählt');
            };
            const addQualification = (id, label) => {
              options.append(checkbox(label,selectedOptions.has(id),checked=>{
                if (checked) selectedOptions.add(id); else selectedOptions.delete(id);
                role.qualification = [...selectedOptions];
                updateSummary();
              }));
            };
            for (const option of qualificationOptions) addQualification(String(option.id),option.name);
            for (const id of role.qualification.filter(id=>!qualificationOptions.some(o=>String(o.id)===id))) {
              addQualification(id,id);
            }
            if (!options.children.length) options.append(el('p','Keine Zusatz-ATN verfügbar.'));
            updateSummary();
            qualifications.append(summary,options);
            for (const [label,key,control] of fields) {
              if (control.type === 'number') { control.min = '0'; control.step = '1'; }
              control.oninput = () => { role[key] = control.type === 'number' ? (control.value === '' ? null : Number(control.value)) : control.value; };
              line.append(labeled(label,control));
            }
            line.append(qualifications,button('Funktion entfernen',() => {
              template.roles.splice(template.roles.indexOf(role),1);
              draw();
            }));
            block.append(line);
          }
          block.append(button('+ Funktion',() => {
            template.roles.push({group:groupControl.value.trim(),name:'',minimum:1,maximum:1,qualification:[]});
            draw();
          }));
          roles.append(block);
        }
        tasks.replaceChildren();
        for (const task of template.tasks) {
          const line = el('div','','fields');
          const text = input(task.name);
          text.oninput = () => {task.name = text.value;};
          line.append(labeled('Prüfpunkt',text),checkbox('Pflicht',task.required,value => {task.required = value;}),
            button('Entfernen',() => {template.tasks.splice(template.tasks.indexOf(task),1);draw();}));
          tasks.append(line);
        }
      }
      const actions = el('div','','actions');
      actions.append(button('Vorlage speichern',action(async () => {
        if (!name.value.trim() || !category.value.trim()) throw Error('Name und Kategorie eintragen.');
        if (template.roles.some(role => !role.group.trim() || !role.name.trim() || !Number.isInteger(role.minimum)
          || role.minimum < 0 || role.maximum != null && (!Number.isInteger(role.maximum) || role.maximum < Math.max(1,role.minimum)))) {
          throw Error('Gruppen, Funktionen und gültige Besetzungszahlen eintragen.');
        }
        if (template.tasks.some(task => !task.name.trim())) throw Error('Checklistenpunkte benennen.');
        if (row?._id) {
          const current = (await d.read(sdk,'Planungsvorlagen')).rows.find(item => item._id === row._id);
          if (!current || ['Name','Kategorie','Vorlagendaten'].some(key =>
            (current[key]?.text ?? current[key]) !== (row[key]?.text ?? row[key]))) {
            throw Error('Die Vorlage wurde inzwischen geändert. Bitte aktualisieren.');
          }
        }
        await write('Planungsvorlagen',row?._id,{Name:name.value.trim(),Kategorie:categories.find(o=>String(o.id)===category.value).name,
          Vorlagendaten:JSON.stringify(template)});
        await load();
        say('Vorlage gespeichert.');
      }),'primary'));
      if (row?._id) actions.append(button('Duplizieren',() => open({...row,_id:null,Name:row.Name+' (Kopie)',Vorlagendaten:JSON.stringify(template)})));
      body.append(head,el('h3','Funktionsgruppen'),roles,button('+ Gruppe',() => {
        let index = 1;
        while (template.roles.some(role => role.group === 'Gruppe '+index)) index++;
        template.roles.push({group:'Gruppe '+index,name:'',minimum:1,maximum:1,qualification:[]});
        draw();
      }),el('h3','Checkliste'),tasks,button('+ Prüfpunkt',() => {template.tasks.push({name:'',required:true});draw();}),actions);
      draw();
      editor.replaceChildren(body);
    }
    for (const row of templates.rows.filter(item => item.Name)) {
      const data=d.parse(row.Vorlagendaten);
      const card=button('',()=>{
        for(const other of cards.children)other.setAttribute('aria-pressed',String(other===card));
        open(row);
      },'card');
      const groups=[...new Set((data?.roles||[]).map(r=>r.group).filter(Boolean))];
      card.append(el('strong',row.Name),el('span',groups.join(' · ')||'Keine Gruppen'),
        el('small',(data?.roles?.length||0)+((data?.roles?.length||0)===1?' Funktion · ':' Funktionen · ')+(data?.tasks?.length||0)+((data?.tasks?.length||0)===1?' Prüfpunkt':' Prüfpunkte')));
      if(!data){card.disabled=true;card.append(el('small','Vorlagendaten prüfen'));}
      cards.append(card);
    }
    content.append(button('Neue Vorlage',() => open(null),'primary'),el('h2','Vorlagen','divider'),cards,editor);
  }

  function renderPublic(){
    const rows=projectTable.rows.filter(d.plan).sort((a,b)=>d.date(a.Beginn).localeCompare(d.date(b.Beginn)));
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
    const grid=el('div','','cards'),archive=el('details'),past=el('div','','cards'),details=el('div');
    function show(row){
      const plan=d.plan(row);
      const panel=el('section','','card');
      panel.append(el('h3',d.title(row)),el('p','Beginn · '+pretty(row.Beginn)+'    |    Ende · '+pretty(row.Ende)),el('h3','Funktionspersonal'));
      for(const group of new Set(plan.roles.map(r=>r.group))){
        const box=el('div','','roster-card'), slots=el('div','','roster-slots');
        for(const role of plan.roles.filter(r=>r.group===group)){
          const n=countSlots(role);
          for(let i=0;i<n;i++){
            const slot=el('div','','roster-slot'),id=role.people[i];
            slot.append(el('strong',role.name+(n>1?' · '+(i+1):'')),el('div',id?nameOf(id):'Ohne Eintragung','roster-entry'));
            slots.append(slot);
          }
        }
        sizeGrid(slots);
        box.append(el('h4',group||'Funktionen'),slots);
        panel.append(box);
      }
      const list=el('ol'),ids=sorted(d.participants(row,plan));
      for(const id of ids)list.append(el('li',nameOf(id)));
      panel.append(el('h3','Teilnehmer ('+ids.length+')'),list);
      if(canExport)panel.append(exportsFor(()=>[d.title(row),row.Beginn,row.Ende,ids]));
      details.replaceChildren(panel);
      for(const item of [...grid.children,...past.children])item.setAttribute('aria-pressed',String(item.dataset.id===row._id));
    }
    for(const row of rows){
      const card=button('',()=>show(row),'card');
      card.dataset.id=row._id;
      card.append(el('strong',d.title(row)),el('span',pretty(row.Beginn)+' – '+pretty(row.Ende)));
      (d.date(row.Ende||row.Beginn).slice(0,10)<today?past:grid).append(card);
    }
    content.append(el('h2','Öffentliche Ansicht · Nur Lesen','divider'),grid);
    if(!grid.children.length)grid.append(el('p','Keine laufenden Planungen.'));
    if(past.children.length){archive.append(el('summary','Vergangene Planungen ('+past.children.length+')'),past);content.append(archive);}
    content.append(details);
    const first=rows.find(r=>r._id===selected)||rows.find(r=>r._id===grid.querySelector('button')?.dataset.id);if(first)show(first);
  }
  function render() {
    content.replaceChildren();
    $('plans').setAttribute('aria-current',tab === 'plans' ? 'page' : 'false');
    $('templates').setAttribute('aria-current',tab === 'templates' ? 'page' : 'false');
    if (tab === 'templates' && canTemplate) renderTemplates();
    else if(tab==='plans' && (canEdit||hasAssigned))renderPlans();
    else if(tab==='public' && canRead)renderPublic();
    else say('Für dieses Konto ist keine Ansicht freigeschaltet.');
    $('publicPlans').setAttribute('aria-current',tab==='public'?'page':'false');
  }

  $('plans').hidden=!canEdit;
  $('publicPlans').hidden=!canRead;
  $('publicPlans').onclick=()=>{if(!canRead)return;if(busy)return say('Aktion läuft noch. Bitte danach erneut auswählen.');tab='public';say('');try{render()}catch(e){say('Öffentliche Ansicht konnte nicht geladen werden. '+e.message)}};
  $('plans').onclick = () => {if(!(canEdit||hasAssigned)||busy)return;tab = 'plans';say('');render();};
  $('templates').hidden = !canTemplate;
  $('templates').onclick = () => {if(!canTemplate||busy)return;tab = 'templates';say('');render();};
  $('planRefresh').onclick = action(load);
  try {
    const box=$('planBox'), main=document.querySelector('main');
    let ready=false;
    const show=async(mode,id='')=>{
      if(busy)return;
      if(mode==='plans'&&!access.planEntry&&!canEdit||mode==='templates'&&!canTemplate||mode==='public'&&!canRead)return;
      selected=id;tab=mode;main.hidden=true;box.hidden=false;say('');content.replaceChildren();
      for(const b of document.querySelectorAll('#personal-table-tabs button'))b.removeAttribute('aria-current');
      try{if(!ready){await load();ready=true;}else render();
        if(id)content.lastElementChild?.scrollIntoView?.({block:'start'});
      }catch(e){say('Planung konnte nicht geladen werden. '+e.message);}
    };
    window.openBasisPlan=show;
    for(const [id,mode] of [['plans','plans'],['templates','templates'],['publicPlans','public']])$(id).onclick=()=>show(mode);
    $('planRefresh').onclick=()=>{ready=false;show(tab,selected)};
    window.hideBasisPlan=()=>{main.hidden=false;box.hidden=true;ready=false;for(const id of ['plans','templates','publicPlans'])$(id).removeAttribute('aria-current')};
    if(window.planDirect)show(!canEdit&&!canRead&&!canTemplate?'plans':tab);
    else if(access.planEntry&&!canEdit&&identified){
      try{hasAssigned=(await d.read(sdk,'Vorhaben')).rows.some(assigned);$('plans').hidden=!hasAssigned;}catch{}
    }
  } catch (error) {
    say(error.message || 'Planungsdaten konnten nicht geladen werden.');
  }
})();
