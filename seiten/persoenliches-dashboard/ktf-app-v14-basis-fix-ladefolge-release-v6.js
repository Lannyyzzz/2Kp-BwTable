'use strict';

globalThis.mountKtf = function mountKtf({root=document, access=globalThis.bwAccess, personalOnly=false,personalView=()=>'IGF-Daten'}={}) {
  const {table, fields, groups, standard, locked} = globalThis.ktfSchema;
  const sdk = access.sdk;
  const readAllowed = access.has('ktf-einsehen');
  const editAllowed = readAllowed && access.has('ktf-bearbeiten');
  const allPeople = !personalOnly && access.has('ktf-alle-personen');
  const extendedAllowed = access.has('ktf-persoenlich-erweitert');
  const get = id => root.getElementById(id);
  const input = id => get('ktf-' + id);
  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, action) => {
    const el = make('button', text);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  };
  const normalize = value => String(value ?? '').trim().toLocaleLowerCase('de');
  const list = value => Array.isArray(value) ? value : value == null ? [] : [value];
  const ownLinks = row => [row.id];
  const nameOf = row => String(row?.values['0000'] ?? '').trim();
  const editableTypes = new Set(['text','email','number','date','single-select','multiple-select','checkbox','file']);
  const sections = [...root.querySelectorAll('[data-section]')];
  const modes = [...root.querySelectorAll('[data-mode]')];
  const state = {
    section: 'IGF', mode: 'igf-home', tableTopic: '',
    rows: new Map(), columns: new Map(), selected: new Set(), topic: '', drafts: new Map(),
    dragging: '', badgePerson: '', busy: false, loaded: false
  };

  function columnOptions(column, fallback) {
    const options = column?.data?.options ?? column?.options;
    return Array.isArray(options) ? Object.fromEntries(options.map(item => [item.id, item.name])) : fallback;
  }

  function tableFields(metadata) {
    const byName = new Map(metadata.map(column => [column.name,column]));
    const columns = new Map();
    for (const field of Object.values(fields)) {
      const col = byName.get(field.source ?? field.name);
      if (!col) continue;
      columns.set(field.key, {
        ...field, wireName: col?.name ?? field.name, wireKey: col?.key ?? field.key, type: col?.type ?? field.type,
        options: columnOptions(col, field.options)
      });
    }
    return columns;
  }

  function decode(value, field) {
    const option = item => field.options?.[item?.id ?? item] ?? item?.name ?? item;
    if (field.type === 'single-select') return option(value);
    if (field.type === 'multiple-select') return list(value).map(option);
    return value;
  }

  async function snapshot() {
    const raw = [];
    let metadata = [];
    for (;;) {
      const {data} = await sdk.listRows({tableName: table, start: raw.length, limit: 100});
      if (!Array.isArray(data?.results)) throw new Error('BwTable hat keine lesbaren KTF-Datensätze geliefert.');
      if (Array.isArray(data.metadata) && data.metadata.length) metadata = data.metadata;
      raw.push(...data.results);
      if (data.results.length < 100) break;
    }
    const columns = tableFields(metadata);
    const rows = new Map();
    for (const row of raw) {
      const values = Object.fromEntries([...columns.values()].map(field => [
        field.key, decode(row[field.wireName] ?? row[field.wireKey] ?? row[field.name],field)
      ]));
      if (!row._id || (!personalOnly&&!nameOf({values}))) continue;
      const record = {id: row._id, values};
      if (allPeople || (access.personId && ownLinks(record).length === 1 && ownLinks(record)[0] === access.personId))
        rows.set(row._id,record);
    }
    if (!allPeople && rows.size > 1) throw new Error('Für dein Konto wurden mehrere Personaldatensätze gefunden.');
    return {rows,columns};
  }

  function install(data) {
    state.rows = data.rows;
    state.columns = data.columns;
    state.loaded = true;
    for (const id of state.selected) if (!state.rows.has(id)) state.selected.delete(id);
  }

  const personnel = row => ownLinks(row).length===1 ? access.ktfPeople?.get(ownLinks(row)[0]) : undefined;
  function ownRow(rows=state.rows) {
    if(!access.personId)return undefined;
    const matches=[...rows.values()].filter(row=>ownLinks(row).length===1 && ownLinks(row)[0]===access.personId);
    return matches.length===1 ? matches[0] : undefined;
  }
  const inCompany=row=>/^(?:2\.\s*kompanie|2\s*\.?(?:\s*\/\s*)912)$/i.test(String(personnel(row)?.Einheit ?? '').trim());
  const contactNotes = new Set(['72Ov','0z7u']);
  const contactColumns = [
    {key:'rank',label:'Dienstgrad',staff:'DGrad'},
    {key:'surname',label:'Nachname',staff:'Name'},
    {key:'given',label:'Vorname',staff:'Vorname',noWrap:true},
    ...['wD0u','c4gE','FkuZ','CKTk','tCxs','72Ov','0z7u'].map(key=>({key,label:key==='tCxs'?'Personenkennziffer':key==='CKTk'?'Fachbereich':fields[key].label,
      noWrap:key==='FkuZ' || key==='CKTk'}))
  ];
  const batchGroups=()=>sectionGroups().filter(group=>group.id!=='stamm');
  const careOrder=['glaeser','helm','maske'];
  const careGroups=()=>careOrder.map(id=>groups.find(group=>group.id===id));
  function mayEdit(row,key,mode,records=state.rows) {
    if(!editAllowed || !row)return false;
    if(mode==='badges')return badgeKeys.has(key);
    if(mode==='care')return ownRow(records)?.id===row.id && careGroups().some(group=>group.keys.includes(key));
    if(state.section==='Stammdaten') {
      const own=ownRow(records)?.id===row.id;
      if(mode==='tables'){
        const topic=sectionGroups().find(group=>group.id===state.tableTopic);
        const permitted=own || topic?.id!=='stamm' && allPeople && records.has(row.id);
        return permitted && (topic?.keys.includes(key) ?? false);
      }
      return own && batchGroups().some(group=>group.keys.includes(key));
    }
    return (state.section==='IGF' || state.section==='MatBew' && mode==='tables')
      && sectionGroups().some(group=>group.keys.includes(key));
  }

  function sortableRows(query = '') {
    return [...state.rows.values()].filter(row => !query || normalize(nameOf(row)).includes(query))
      .sort((a,b) => nameOf(a).localeCompare(nameOf(b),'de',{sensitivity:'base'}));
  }

  function writeable(field) {
    return field && editableTypes.has(field.type) && !locked.includes(field.key)
      && (!field.type.endsWith('-select') || Object.keys(field.options || {}).length > 0);
  }

  const sectionGroups = () => groups.filter(group => group.section === state.section);
  const selectedGroups = () => batchGroups().filter(group => state.topic === group.id);
  const keysFor = (group, edit = false) => group.keys.filter(key =>
    edit ? writeable(state.columns.get(key)) : state.columns.has(key));

  function renderSearch() {
    const search = input('search'), query = normalize(search.value);
    const matches = query ? sortableRows(query).filter(row => !state.selected.has(row.id)
      && (state.section!=='Stammdaten' || ownRow()?.id===row.id)) : [];
    matches.sort((a,b) => {
      const rank = row => normalize(nameOf(row)) === query ? 0 : normalize(nameOf(row)).startsWith(query) ? 1 : 2;
      return rank(a)-rank(b);
    });
    const names = new Map();
    for (const row of matches) {
      const name = normalize(nameOf(row));
      names.set(name,(names.get(name) || 0) + 1);
    }
    input('matches').replaceChildren(...matches.slice(0,12).map(row => {
      const name = nameOf(row);
      const label = names.get(normalize(name)) > 1 ? name + ' · Datensatz ' + row.id.slice(-6) : name;
      return button(label,() => selectPerson(row.id));
    }));
    const first = matches[0];
    const ambiguous = first && matches.filter(row => normalize(nameOf(row)) === normalize(nameOf(first))).length > 1;
    input('search-hint').textContent = ambiguous ? 'Mehrere Datensätze haben diesen Namen. Bitte in der Trefferliste auswählen.'
      : first ? nameOf(first) + ' · Tab zum Auswählen'
        : query ? 'Keine passenden Personen.' : 'Namen eingeben und Treffer mit Tab übernehmen.';
    return ambiguous ? undefined : first;
  }

  function chip(text, action) {
    const item = make('li');
    const remove = button(text + ' ×',action);
    remove.setAttribute('aria-label',text + ' entfernen');
    item.append(remove);
    return item;
  }

  function drawPeople() {
    renderSearch();
    input('selected').replaceChildren(...[...state.selected].map(id =>
      chip(nameOf(state.rows.get(id)),() => {
        state.selected.delete(id);
        drawPeople();
        drawEntries();
      })));
  }

  function selectPerson(id) {
    if(!editAllowed || !state.rows.has(id) || state.section==='Stammdaten' && ownRow()?.id!==id)return;
    state.selected.add(id);
    input('search').value = '';
    drawPeople();
    drawEntries();
    input('search-hint').textContent = nameOf(state.rows.get(id)) + ' ausgewählt.';
    input('search').focus();
  }

  if (!personalOnly) {
    input('search').addEventListener('input',renderSearch);
    input('search').addEventListener('keydown',event => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      const match = renderSearch();
      if (match) {
        event.preventDefault();
        selectPerson(match.id);
      }
    });
  }

  function selectTopic(id) {
    if(!editAllowed || !batchGroups().some(group=>group.id===id && keysFor(group,true).length))return;
    state.topic = id;
    drawTopics();
    drawEntries();
  }

  function endDrag() {
    state.dragging = '';
    input('drop').classList.remove('ktf-drag-over');
  }

  function drawTopics() {
    input('topics').replaceChildren(...batchGroups().filter(group => state.topic !== group.id && keysFor(group,true).length)
      .map(group => {
        const card = button(group.label,() => selectTopic(group.id));
        card.draggable = true;
        card.addEventListener('dragstart',event => {
          state.dragging = group.id;
          event.dataTransfer.setData('text/plain',group.id);
          event.dataTransfer.effectAllowed = 'move';
          input('drop').classList.add('ktf-drag-over');
        });
        card.addEventListener('dragend',endDrag);
        return card;
      }));
    input('chosen').replaceChildren(...selectedGroups().map(group => chip(
      group.section === state.section ? group.label : group.section + ' · ' + group.label,
      () => {
        state.topic = '';
        drawTopics();
        drawEntries();
      })));
  }

  if (!personalOnly) {
    input('drop').addEventListener('dragover',event => {
      if (state.dragging) event.preventDefault();
    });
    input('drop').addEventListener('drop',event => {
      const id = state.dragging;
      endDrag();
      if (!id) return;
      event.preventDefault();
      selectTopic(id);
    });
  }

  function canonical(value,field) {
    if (field.type === 'number') return value == null || value === '' ? null : Number(value);
    if (field.type === 'date') return value ? String(value).slice(0,10) : null;
    if (field.type === 'checkbox') return value === true || value === 1 || value === '1' || value === 'true';
    if (field.type === 'file') return list(value).map(file => file?.url).filter(Boolean).sort();
    if (field.type === 'multiple-select') return list(value).map(String).sort();
    return value == null || value === '' ? null : String(value);
  }

  function equal(left,right) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  function change(row,field,value) {
    const key = row.id + ':' + field.key;
    const draft = state.drafts.get(key);
    const before = draft ? draft.before : canonical(row.values[field.key],field);
    if (field.type === 'file' ? !value : equal(canonical(value,field),before)) state.drafts.delete(key);
    else state.drafts.set(key,{rowId:row.id,fieldKey:field.key,before,value});
    updateSaveButton();
  }

  function renderValue(host,value,field) {
    if (field.type === 'file') {
      const urls = [];
      for (const file of list(value)) {
        if (!file?.url) continue;
        try {
          const url = new URL(file.url,location.href);
          if (!['https:','http:'].includes(url.protocol)) continue;
          const link = make('a',file.name || 'Datei öffnen');
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          urls.push(link);
        } catch { /* Invalid file paths have no link. */ }
      }
      host.append(...urls);
      if (!urls.length) host.textContent = '—';
      return;
    }
    const label = item => typeof item === 'object' && item !== null
      ? item.display_value ?? item.display_name ?? item.name ?? item.text ?? item.value ?? ''
      : item;
    const display = field.type === 'date' ? canonical(value,field)
      : field.type === 'checkbox' ? value == null ? '' : canonical(value,field) ? 'Ja' : 'Nein'
        : list(value).map(label).filter(item => item !== '' && item != null).join(', ');
    host.textContent = display == null || display === '' ? '—' : display;
  }

  function checkboxDropdown(cell,row,field,value,label){
    const choices=[...new Set([...Object.values(field.options),...list(value).filter(Boolean)])];
    const selected=new Set(list(value));
    const menu=make('div',undefined,'ktf-check-menu');
    const summary=()=> selected.size ? [...selected].join(', ') : 'Auswählen';
    const title=make('span',summary());
    const recollect=()=>{
      title.textContent=summary();
      title.parentElement.title=summary();
      change(row,field,[...selected]);
    };
    for(const choice of choices){
      const option=make('label'),checkbox=make('input');
      checkbox.type='checkbox';
      checkbox.checked=selected.has(choice);
      checkbox.addEventListener('change',()=>{
        if(checkbox.checked)selected.add(choice);
        else selected.delete(choice);
        recollect();
      });
      option.append(checkbox,make('span',choice));
      menu.append(option);
    }

    if(typeof HTMLElement.prototype.showPopover==='function'){
      const trigger=button('',()=>{
        if(menu.matches(':popover-open')){menu.hidePopover();return;}
        const anchor=trigger.getBoundingClientRect();
        menu.showPopover();
        const box=menu.getBoundingClientRect();
        menu.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-box.width-8))+'px';
        menu.style.top=Math.max(8,anchor.bottom+box.height+11<=window.innerHeight
          ? anchor.bottom+3 : anchor.top-box.height-3)+'px';
        menu.querySelector('input')?.focus();
      });
      trigger.append(title);
      trigger.className='ktf-check-trigger';
      trigger.title=summary();
      trigger.setAttribute('aria-label',label);
      trigger.setAttribute('aria-expanded','false');
      menu.setAttribute('aria-label',label);
      menu.setAttribute('role','group');
      menu.popover='auto';
      menu.addEventListener('toggle',event=>trigger.setAttribute('aria-expanded',String(event.newState==='open')));
      menu.addEventListener('keydown',event=>{
        if(event.key==='Escape'){
          event.preventDefault();
          menu.hidePopover();
          trigger.focus();
        }
      });
      menu.append(button('Schließen',()=>{menu.hidePopover();trigger.focus();}));
      cell.append(trigger,menu);
      return trigger;
    }

    const details=make('details',undefined,'ktf-check-fallback');
    const trigger=make('summary',undefined,'ktf-check-trigger');
    trigger.append(title);
    trigger.title=summary();
    trigger.setAttribute('aria-label',label);
    details.append(trigger,menu);
    cell.append(details);
    return trigger;
  }

  function editor(cell,row,field,compact=false) {
    const draft = state.drafts.get(row.id + ':' + field.key);
    const value = draft ? draft.value : row.values[field.key];
    const select = field.type.endsWith('-select');
    const control = make(select ? 'select' : 'input');
    const label = nameOf(row) + ' · ' + field.label;
    control.setAttribute('aria-label',label);
    if(field.type==='multiple-select')return checkboxDropdown(cell,row,field,value,label);
    if(contactNotes.has(field.key) && !select){
      const area=make('textarea');
      area.rows=compact?1:6;
      area.value=value ?? '';
      area.setAttribute('aria-label',label);
      area.addEventListener('input',()=>change(row,field,area.value || null));
      cell.append(area);
      return area;
    }
    if (select) {
      control.append(new Option('—',''));
      const choices = [...new Set([...Object.values(field.options),...list(value).filter(Boolean)])];
      for (const choice of choices) {
        const option = new Option(choice,choice);
        option.selected = list(value).includes(choice);
        control.append(option);
      }
    } else {
      control.type = field.type;
      if (field.type === 'number') control.step = 'any';
      if (compact && field.type === 'date') openDateOnClick(control);
      if (field.type === 'checkbox') control.checked = canonical(value,field);
      else if (field.type === 'file') {
        cell.classList.add('ktf-file');
        const attachments = make('span');
        renderValue(attachments,row.values[field.key],field);
        const pending = make('small',draft ? 'Vorgemerkt: ' + draft.value.name : '');
        pending.setAttribute('role','status');
        control.accept = '.pdf,application/pdf';
        control.addEventListener('change',() => {
          const file = control.files[0];
          change(row,field,file);
          pending.textContent = file ? 'Vorgemerkt: ' + file.name : '';
        });
        const clear = button('Dateiauswahl verwerfen',() => {
          control.value = '';
          pending.textContent = '';
          change(row,field,undefined);
        });
        cell.append(attachments,control,pending,clear);
        return;
      } else control.value = canonical(value,field) ?? '';
    }
    control.addEventListener('input',() => {
      if (!control.validity.valid) return;
      const next = field.type === 'checkbox' ? control.checked
          : field.type === 'number' && control.value ? control.valueAsNumber : control.value;
      change(row,field,next === '' ? null : next);
    });
    cell.dataset.fieldType=field.type;
    if(select){
      const size=Object.values(field.options).reduce((longest,value)=>Math.max(longest,value.length),8);
      cell.style.setProperty('--ktf-select-width',Math.min(size+2,24)+'ch');
    }
    cell.append(control);
    return control;
  }

  const expandedCell = input('cell-dialog');
  function cellEditor(row,field,anchor,onClose){
    if(anchor.dataset.edit==='true' && !contactNotes.has(field.key) && typeof HTMLElement.prototype.showPopover==='function'){
      const panel=make('div',undefined,'ktf-inline-editor');
      panel.popover='auto';
      panel.setAttribute('role','group');
      panel.setAttribute('aria-label',nameOf(row)+' · '+field.label);
      const host=make('div');
      panel.append(make('strong',field.label),host,button('Übernehmen',()=>panel.hidePopover()));
      const control=editor(host,row,field);
      document.body.append(panel);
      panel.addEventListener('toggle',event=>{
        if(event.newState==='closed'){panel.remove();onClose();}
      });
      const rect=anchor.getBoundingClientRect();
      panel.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-296))+'px';
      panel.style.top=Math.max(8,Math.min(rect.bottom+3,window.innerHeight-230))+'px';
      panel.showPopover();
      (control || host.querySelector('input,select'))?.focus();
      return;
    }
    input('cell-title').textContent=nameOf(row)+' · '+field.label;
    const host=input('cell-body');
    host.replaceChildren();
    if(writeable(field) && anchor.dataset.edit==='true')editor(host,row,field)?.focus();
    else renderValue(host,badgeValue(row,field.key),field);
    expandedCell.addEventListener('close',()=>{
      host.replaceChildren();
      onClose();
    },{once:true});
    expandedCell.showModal();
    host.querySelector('input,select')?.focus();
  }

  function compactCell(cell,row,column,editable){
    const field=state.columns.get(column.key);
    if(column.staff){
      cell.textContent=personnel(row)?.[column.staff] || '—';
      cell.title=cell.textContent;
      return;
    }
    if(!field){cell.textContent='—';return;}
    const refresh=host=>{
      host.replaceChildren();
      if(field.type==='file' && state.drafts.has(row.id+':'+field.key))host.textContent='PDF vorgemerkt';
      else if(field.type==='file' && editable)host.textContent=list(row.values[field.key]).length
        ? list(row.values[field.key]).length+' PDF' : '—';
      else renderValue(host,badgeValue(row,field.key),field);
    };
    if(editable && field.type!=='file'){
      editor(cell,row,field,true);
    }else if(editable || contactNotes.has(field.key)){
      const control=button('',()=>cellEditor(row,field,control,()=>{
        refresh(control);
        control.title=editable ? label : control.textContent;
      }));
      control.dataset.edit=String(editable);
      const label=nameOf(row)+' · '+field.label+(editable?' bearbeiten':' lesen');
      control.setAttribute('aria-label',label);
      refresh(control);
      control.title=editable ? label : control.textContent;
      control.classList.add('ktf-cell-button');
      cell.append(control);
    }else{
      refresh(cell);
      cell.title=cell.textContent;
    }
  }

  function fitColumnPages(columns,available,contact,bft){
    const pages=[];
    let page=[], remaining=available;
    for(const column of columns){
      const date=state.columns.get(column.key)?.type==='date';
      const preferred=contact ? {given:145,surname:145,CKTk:180,FkuZ:255}[column.key] ?? 115
        : bft ? date ? 112 : 66 : 108;
      const columnWidth=Math.min(preferred,available);
      if(page.length && columnWidth>remaining){
        pages.push(page);
        page=[];
        remaining=available;
      }
      page.push({...column,width:columnWidth});
      remaining-=columnWidth;
    }
    if(page.length)pages.push(page);
    return pages;
  }

  function compactGrid(host,people,columns,{mode,contact=false,common=[],grouped=false,bft=false}={}){
    const canChange=date=>mode==='edit' && !!date;
    const masterTable=mode==='tables' && state.section==='Stammdaten';
    const fullTable=masterTable || bft;
    const toolbar=make('div',undefined,'ktf-compact-controls');
    const info=make('p',undefined,'ktf-meta ktf-header-info');
    info.setAttribute('aria-live','polite');
    host.append(toolbar,info);
    const grid=make('table',undefined,'ktf-compact-table'+(contact?' ktf-contact-table':'')+(masterTable?' ktf-master-table':'')+(bft?' ktf-bft-table':''));
    host.append(grid);
    let offset=0;
    let lastLayout='';
    function draw(width){
      const fitPerson=Math.max(0,Math.min(bft?106:124,Math.floor(width*.25),width-176));
      const personWidth=fullTable?fitPerson:Math.min(160,Math.max(82,Math.floor(width*.24)));
      const dense=!fullTable && !contact && columns.length>=7 && width-personWidth<columns.length*112;
      const columnWidth=contact?100:dense?87:112;
      const pages=fullTable?fitColumnPages(columns,Math.max(1,Math.floor(width-personWidth)),contact,bft):[];
      const size=Math.max(1,Math.floor((width-personWidth)/columnWidth));
      const layout=[size,Math.round(personWidth),Math.round(width),dense].join('/');
      if(lastLayout===layout && grid.tHead)return;
      lastLayout=layout;
      offset=Math.min(offset,Math.max(0,(fullTable?pages.length:columns.length)-1));
      update();
      function update(){
        grid.replaceChildren();
        toolbar.replaceChildren();
        const view=fullTable ? pages[offset] ?? [] : columns.slice(offset,offset+size);
        const from=fullTable ? pages.slice(0,offset).reduce((sum,page)=>sum+page.length,0) : offset;
        const showName=!contact || offset>0;
        const nameWidth=showName?personWidth:0;
        const assignedWidth=fullTable ? view.reduce((sum,column)=>sum+column.width,0) : 0;
        const spare=fullTable && view.length ? Math.max(0,width-nameWidth-assignedWidth)/view.length : 0;
        grid.style.width=fullTable?'100%':Math.min(width,nameWidth+view.length*columnWidth)+'px';
        grid.classList.toggle('ktf-dense-headings',dense);
        if(fullTable ? pages.length>1 : columns.length>size){
          const step=fullTable?1:size;
          const prev=button('Vorherige Spalten',()=>{offset=Math.max(0,offset-step);update();toolbar.querySelector('button:not(:disabled)')?.focus();});
          const next=button('Weitere Spalten',()=>{offset+=step;update();toolbar.querySelector('button:not(:disabled)')?.focus();});
          prev.disabled=offset===0;
          next.disabled=from+view.length>=columns.length;
          toolbar.append(prev,make('span','Spalten '+(from+1)+'–'+(from+view.length)+' von '+columns.length,'ktf-meta'),next);
        }
        const head=make('thead');
        const groups=grouped ? head.insertRow() : null;
        const headers=head.insertRow();
        if(showName){
          const personGroup=make('colgroup'), nameCol=make('col');
          nameCol.style.width=nameWidth+'px';
          personGroup.append(nameCol);
          grid.append(personGroup);
          const th=make('th','Person');
          th.scope='col';
          th.rowSpan=grouped?2:1;
          (groups ?? headers).append(th);
        }
        let currentTopic, topicHeading, colgroup;
        for(const column of view){
          if(!colgroup || grouped && column.topic!==currentTopic){
            currentTopic=column.topic;
            colgroup=make('colgroup');
            grid.append(colgroup);
            if(groups){
              topicHeading=make('th',currentTopic,'ktf-topic-heading ktf-topic-start');
              topicHeading.scope='colgroup';
              groups.append(topicHeading);
            }
          }
          const tableCol=make('col');
          if(fullTable)tableCol.style.width=Math.floor(column.width+spare)+'px';
          colgroup.append(tableCol);
          if(groups)topicHeading.colSpan=colgroup.children.length;
        }
        grid.append(head);
        for(const [index,column] of view.entries()){
          const th=make('th');
          th.scope='col';
          if(column.topic && column.topic!==view[index-1]?.topic)th.classList.add('ktf-topic-start');
          const label=button(column.label,()=>{info.textContent=[column.topic,column.label].filter(Boolean).join(' · ');});
          label.title=[column.topic,column.label].filter(Boolean).join(' · ');
          if(dense && column.label.length>12 && column.label.length<=27){
            label.classList.add('ktf-diagonal-heading');
          }
          label.addEventListener('focus',()=>{info.textContent=label.title;});
          label.addEventListener('pointerenter',()=>{info.textContent=label.title;});
          th.append(label);headers.append(th);
        }
        const body=grid.createTBody();
        for(const row of people){
          const tr=body.insertRow();
          if(showName){const label=make('th',nameOf(row));label.scope='row';tr.append(label);}
          for(const [index,column] of view.entries()){
            const cell=tr.insertCell();
            if(contact && column.noWrap)cell.classList.add('ktf-contact-nowrap');
            if(contact && column.key==='FkuZ')cell.classList.add('ktf-contact-email');
            if(bft && state.columns.get(column.key)?.type==='date')cell.classList.add('ktf-bft-date');
            if(column.topic && column.topic!==view[index-1]?.topic)cell.classList.add('ktf-topic-start');
            if(canChange(column.common)) {
              commonDate(cell,row,common);
            }else{
              compactCell(cell,row,column,mode!=='bft-overview' && mayEdit(row,column.key,mode) && writeable(state.columns.get(column.key)));
            }
          }
        }
      }
    }
    draw(host.clientWidth || 320);
    const observer=new ResizeObserver(([entry])=>{
      if(!grid.isConnected){observer.disconnect();return;}
      if(entry.contentRect.width>0)draw(entry.contentRect.width);
    });
    observer.observe(host);
    grid.onDetach=()=>observer.disconnect();
  }
  function clearGrid(host){
    for(const table of host.querySelectorAll('table'))table.onDetach?.();
    host.replaceChildren();
  }

  function activeDrafts() {
    const keys = new Set(selectedGroups().flatMap(group => keysFor(group,true)));
    return [...state.drafts.values()].filter(draft => state.selected.has(draft.rowId) && keys.has(draft.fieldKey) && mayEdit(state.rows.get(draft.rowId),draft.fieldKey,'edit'));
  }

  function tablePeople(){
    return sortableRows(normalize(input('table-search').value)).filter(row=>
      state.section!=='IGF' || input('unit').value!=='company' || inCompany(row));
  }
  function tableDrafts(){
    const topic=sectionGroups().find(group=>group.id===state.tableTopic);
    if(topic?.id==='bft')return [];
    const rows=new Set(tablePeople().map(row=>row.id));
    return [...state.drafts.values()].filter(draft=>rows.has(draft.rowId)
      && topic?.keys.includes(draft.fieldKey) && mayEdit(state.rows.get(draft.rowId),draft.fieldKey,'tables'));
  }
  function careDrafts(){
    const row=ownRow();
    return [...state.drafts.values()].filter(draft=>draft.rowId===row?.id && mayEdit(row,draft.fieldKey,'care'));
  }

  function updateSaveButton() {
    const careChanges = careDrafts().length;
    input('care-save').hidden = !editAllowed || !ownRow();
    input('care-save').disabled = state.busy || !careChanges;
    input('care-discard').hidden = !editAllowed || !careChanges;
    input('care-discard').disabled = state.busy;
    if (personalOnly) return;
    const save = input('save');
    const hasChanges = activeDrafts().length > 0;
    save.disabled = state.busy || !hasChanges;
    input('discard').hidden = !hasChanges;
    for(const [id,drafts] of [['table',tableDrafts()]]){
      const allowed=['IGF','Stammdaten','MatBew'].includes(state.section)
        && !(state.section==='IGF' && state.tableTopic==='bft');
      input(id+'-save').hidden=!editAllowed || !allowed;
      input(id+'-save').disabled=state.busy || !drafts.length;
      input(id+'-discard').hidden=!editAllowed || !drafts.length;
    }
    const topSave=input('table-save-top'),topDiscard=input('table-discard-top');
    topSave.hidden=input('table-save').hidden;
    topSave.disabled=input('table-save').disabled;
    topDiscard.hidden=input('table-discard').hidden;
    topDiscard.disabled=state.busy;
    const badgeChanges = badgeDrafts().length > 0;
    input('badge-save').hidden = !editAllowed || !state.rows.has(state.badgePerson);
    input('badge-discard').hidden = !badgeChanges || !editAllowed;
    input('badge-save').disabled = state.busy || !badgeChanges;
  }

  function openDateOnClick(control){
    control.addEventListener('click',()=>{
      try{control.showPicker?.();}catch{ /* The browser's date control remains available. */ }
    });
  }

  function commonDate(cell,person,topics){
    const dates=topics.filter(topic=>topic.date).map(topic=>({label:topic.label,field:state.columns.get(topic.date)}));
    if(!dates.length){cell.textContent='—';return;}
    const control=make('input');
    const details=make('small',undefined,'ktf-date-details');
    control.type='date';
    openDateOnClick(control);
    control.setAttribute('aria-label',nameOf(person)+' · Datum');
    const drawDates=()=>{
      const values=dates.map(({field,label})=>({label,value:canonical(badgeValue(person,field.key),field)}));
      const combined=new Set(values.map(value=>value.value));
      control.value=combined.size===1 ? values[0].value || '' : '';
      details.textContent=combined.size>1 ? values.map(({label,value})=>label+' '+(value || '—')).join(' · ') : '';
    };
    drawDates();
    control.addEventListener('change',()=>{
      if(!control.validity.valid)return;
      for(const {field} of dates)change(person,field,control.value || null);
      drawDates();
    });
    cell.append(control,details);
  }

  function entryColumns(topics){
    return topics.flatMap(topic=>topic.keys.map(key=>({key,label:state.columns.get(key).label,topic:topic.label})));
  }

  function drawEntries() {
    const target=input('entries');
    const people=[...state.selected].map(id=>state.rows.get(id)).filter(row=>row &&
      (state.section!=='Stammdaten' || ownRow()?.id===row.id));
    const grouped=state.section==='IGF';
    const topics=selectedGroups().map(group=>{
      const keys=keysFor(group,true);
      const date=!grouped && keys.includes(group.entryDate) && state.columns.get(group.entryDate)?.type==='date' ? group.entryDate : '';
      return {label:group.label,date,keys:keys.filter(key=>key!==date)};
    }).filter(topic=>topic.date || topic.keys.length);
    clearGrid(target);
    input('save').hidden=!people.length || !topics.length;
    if(input('save').hidden)target.append(make('p','Wähle mindestens eine Person und ein Thema aus.','ktf-meta'));
    else{
      const columns=entryColumns(topics);
      if(topics.some(topic=>topic.date))columns.unshift({key:'date',label:'Datum',common:true});
      compactGrid(target,people,columns,{mode:'edit',common:topics,grouped});
    }
    updateSaveButton();
  }

  if (!personalOnly) {
    input('reset-selection').addEventListener('click',()=>{
      state.selected.clear();
      state.topic = '';
      input('search').value='';
      drawPeople();
      drawTopics();
      drawEntries();
      input('save-status').textContent='Personen und Themen zurückgesetzt.';
      input('search').focus();
    });

    input('discard').addEventListener('click',() => {
      for (const draft of activeDrafts()) state.drafts.delete(draft.rowId + ':' + draft.fieldKey);
      input('save-status').textContent = 'Eingaben für die aktuelle Auswahl verworfen.';
      drawEntries();
    });
  }

  const bftBlocks=[
    ['Ausdauerlauf (1.000 m)',[['YGNN','Zeit (s)'],['4tEP','Punkte'],['6g2n','Note']]],
    ['Klimmhang',[['F4CL','Zeit (s)'],['EIl5','Punkte'],['CDNf','Note']]],
    ['11 × 10 m Sprint',[['z8r0','Zeit (s)'],['h80D','Punkte'],['Mr1r','Note']]],
    ['BFT-Gesamtwertung',[['tjo6','Abnahme'],['q4jn','Geprüft'],['B6cn','Alterszuschlag'],['b316','Bewertung'],['8hqj','Gesamtnote']]]
  ];
  function drawBftOverview(target,people){
    target.append(make('p','Eingaben für alle drei Disziplinen findest du unter IGF → Sammelpflege → BFT.','ktf-meta'));
    const overview=make('div',undefined,'ktf-bft-overview');
    target.append(overview);
    for(const [heading,fields] of bftBlocks){
      const section=make('section',undefined,'ktf-bft-block');
      const title=make('h3',heading);
      title.id='ktf-bft-block-'+bftBlocks.findIndex(([label])=>label===heading);
      section.setAttribute('aria-labelledby',title.id);
      section.append(title);
      overview.append(section);
      const columns=fields.filter(([key])=>state.columns.has(key)).map(([key,label])=>({key,label}));
      if(columns.length)compactGrid(section,people,columns,{mode:'bft-overview',bft:true});
      else section.append(make('p','Für diesen Block sind keine Felder freigegeben.','ktf-meta'));
    }
  }

  function drawTable() {
    const topic = sectionGroups().find(group => group.id === state.tableTopic);
    const people = tablePeople();
    const target = input('table-result');
    input('unit-filter').hidden=state.section!=='IGF';
    clearGrid(target);
    target.removeAttribute('tabindex');
    target.removeAttribute('aria-label');
    if(people.length && topic){
      const contact=topic.id==='stamm';
      const bft=state.section==='IGF' && topic.id==='bft';
      if(state.section==='Stammdaten' || bft){
        target.tabIndex=0;
        target.setAttribute('aria-label',topic.label);
      }
      if(bft)drawBftOverview(target,people);
      else {
        const columns=contact?contactColumns:keysFor(topic).map(key=>({key,label:state.columns.get(key).label}));
        compactGrid(target,people,columns,{mode:'tables',contact});
      }
    }else{
      const message=state.section==='IGF' && input('unit').value==='company' && !sortableRows().some(inCompany)
        ? 'Keine freigegebenen Datensätze mit Zuordnung zur 2. Kompanie. Über „Einheit“ kannst du alle freigegebenen Datensätze anzeigen.'
        : 'Keine passenden Datensätze.';
      target.append(make('p',message,'ktf-meta'));
    }
    updateSaveButton();
  }

  function drawCare(){
    const target=input('care-cards'),row=ownRow();
    target.replaceChildren();
    if(!row){target.append(make('p','Für dein Konto ist kein eindeutiger KTF-Datensatz verknüpft.','ktf-meta'));updateSaveButton();return;}
    for(const group of careGroups()){
      const card=make('section',undefined,'ktf-card');
      card.append(make('h3',group.label));
      const details=make('dl',undefined,'ktf-care-fields');
      for(const key of keysFor(group)){
        const field=state.columns.get(key),cell=make('dd');
        if(writeable(field) && mayEdit(row,key,'care')){
          editor(cell,row,field);
        }else renderValue(cell,row.values[key],field);
        details.append(make('dt',field.label),cell);
      }
      card.append(details);target.append(card);
    }
    updateSaveButton();
  }

  const personalDisciplines = [
    {title:'BFT', status:'q4jn', date:'tjo6', metrics:[
      ['Pendellauf · 11 × 10 m','z8r0','s'], ['Klimmhang','F4CL','s'], ['Ausdauerlauf · 1.000 m','YGNN','s']
    ]},
    {title:'Schwimmen', status:'hs0O', metrics:[
      ['100 m Kleiderschwimmen','6B39','s','QWNk'], ['200 m Schwimmen','qw6i','s','6EDQ']
    ]},
    {title:'Marsch', status:'51ii', date:'Iyo3', metrics:[['Marschzeit','kOm5','min'],['Strecke','Ds1H']]},
    {title:'Schießen', status:'WeWs', metrics:[['P-ES-6',null,null,'Fqal'],['G-ES-7',null,null,'beNm'],['G-S-3',null,null,'Yx5f']]},
    {title:'ABC', status:'7KB0', metrics:[['Ausbildung BAS 0–4',null,null,'K4sE'],['Aufsetzen der Schutzmaske',null,null,'i30R']]},
    {title:'San / EEH-A', status:'hDWc', metrics:[['Praktische Ausbildung',null,null,'7i39'],['Gültig bis',null,null,'Gz2s']]}
  ];
  const personalNumber = new Intl.NumberFormat('de-DE',{maximumFractionDigits:6});

  function personalDate(value) {
    const text = readableText(value).trim();
    const parts = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(text);
    return parts ? [parts[3],parts[2],parts[1]].join('.') : text;
  }

  function readableText(value) {
    return String(value?.display_value ?? value?.name ?? value?.text ?? value?.value ?? value ?? '');
  }

  function personalMetric(value,unit) {
    if (value == null || value === '') return '';
    if (!unit) return readableText(value);
    const number = Number(readableText(value).replace(',','.'));
    return Number.isFinite(number) ? personalNumber.format(number)+' '+unit : '';
  }

  function personalStatus(value) {
    const text = readableStatus(value);
    if (text.includes('befreit') || text.includes('☑')) return ['Befreit','neutral'];
    if (text.includes('nicht abgelegt') || text.includes('❌')) return ['Nicht abgelegt','open'];
    if (text.includes('in prüfung') || text.includes('⏳')) return ['In Prüfung','open'];
    if (text.includes('abgelegt') || text.includes('✅')) return ['Abgelegt','done'];
    return [readableText(value).trim() || 'Kein Status erfasst','neutral'];
  }

  function personalStatusLabel([text,tone]) {
    const label = make('span',text,'ktf-person-status');
    label.dataset.tone = tone;
    return label;
  }

  function drawOwnProfile() {
    const target = input('own-overview'), row = ownRow();
    target.replaceChildren();
    input('personal-care').hidden = !row;
    if (!row) {
      target.append(make('p','Für dein Konto ist kein eindeutiger KTF-Datensatz verknüpft.','ktf-card'));
      return;
    }
    const staff = personnel(row) ?? {};
    const header = make('header',undefined,'ktf-person-summary');
    const name = [staff.DGrad,[staff.Vorname,staff.Name].filter(Boolean).join(' ') || nameOf(row)].filter(Boolean).join(' ');
    header.append(make('h2',name));
    if (staff.Einheit) header.append(make('p',staff.Einheit));

    const contact = make('section',undefined,'ktf-card ktf-person-card');
    const details = make('dl',undefined,personalOnly&&personalView()!=='Übersicht'?'ktf-person-measures':'ktf-person-contact');
    const mode=personalView();
    const categoryKeys=mode==='Kontaktdaten'?['FkuZ','CKTk']:['wD0u','c4gE','tCxs','72Ov','0z7u'];
    for (const column of contactColumns.filter(column=>!column.staff&&(!personalOnly||mode==='Übersicht'||categoryKeys.includes(column.key)))) {
      const field = state.columns.get(column.key);
      const content = make('dd');
      if (column.key==='CKTk' && staff.Fachbereich) content.textContent=staff.Fachbereich;
      else if (field) renderValue(content,row.values[column.key],field);
      else continue;
      const item = make('div');
      item.append(make('dt',column.label),content);
      details.append(item);
    }
    contact.append(make('h3',personalOnly&&mode!=='Übersicht'?(mode==='Kontaktdaten'?'KTF-Kontaktdaten':'Weitere Stammdaten'):'Stammdaten und Kontakt'),details);

    const igf = make('section',undefined,'ktf-person-igf');
    const heading = make('div',undefined,'ktf-person-heading');
    const total = overallIgf(row);
    heading.append(make('h3','IGF-Status'),personalStatusLabel({
      done:['Gesamtstand erfüllt','done'],open:['Gesamtstand offen','open'],unknown:['Gesamtstand nicht erfasst','neutral']
    }[total]));
    const grid = make('div',undefined,'ktf-person-igf-grid');
    for (const {title,status,date,metrics} of personalDisciplines) {
      const card = make('section',undefined,'ktf-card ktf-person-card');
      const top = make('div',undefined,'ktf-person-heading');
      const [text,tone] = personalStatus(row.values[status]);
      top.append(make('h4',title),personalStatusLabel(state.columns.has(status) ? [text,tone] : ['Status nicht verfügbar','neutral']));
      card.append(top);
      if (date && row.values[date]) card.append(make('p','Abnahme am '+personalDate(row.values[date]),'ktf-meta'));
      const data = make('dl',undefined,'ktf-person-measures');
      for (const [label,key,unit,dateKey] of metrics) {
        if (!state.columns.has(key) && !state.columns.has(dateKey)) continue;
        const value = personalMetric(row.values[key],unit), on = personalDate(row.values[dateKey]);
        const line = make('div'), content = make('dd',value || on || '—');
        if (value && on) content.append(make('small',on));
        line.append(make('dt',label),content);
        data.append(line);
      }
      card.append(data);
      grid.append(card);
    }
    igf.append(heading,grid);
    if(!personalOnly){target.append(header,contact,igf);drawCare();return;}
    input('personal-care').hidden=mode!=='Materialdaten';
    if(mode==='Materialdaten'){drawCare();return;}
    if(mode==='Übersicht')target.append(contact,igf);
    if(mode==='IGF-Daten')target.append(igf);
    if(mode==='Ausbildungspassdaten'){
      const grid=make('div',undefined,'ktf-person-igf-grid');
      const topics=groups.filter(group=>group.section==='Stammdaten'&&group.id!=='stamm');
      const preferred=['wache','quali'];
      topics.sort((a,b)=>(preferred.includes(a.id)?preferred.indexOf(a.id):preferred.length)-
        (preferred.includes(b.id)?preferred.indexOf(b.id):preferred.length));
      for(const group of topics){
        const details=make('dl',undefined,'ktf-person-measures');
        for(const key of keysFor(group)){
          const field=state.columns.get(key);
          if(!field)continue;
          const item=make('div'), value=make('dd');
          const data=key==='p7Te'&&!list(row.values[key]).length?staff.SSichA:row.values[key];
          renderValue(value,data,field);
          item.append(make('dt',field.label),value);details.append(item);
        }
        if(details.childElementCount||preferred.includes(group.id)){
          const block=make('section',undefined,'ktf-card ktf-person-card');
          block.append(make('h3',group.label),details.childElementCount?details:make('p','Keine lesbaren Felder für dieses Thema.','ktf-meta'));
          grid.append(block);
        }
      }
      if(grid.childElementCount)target.append(grid);
      else target.append(make('p','Keine freigegebenen Ausbildungspassdaten vorhanden.','ktf-meta'));
    }
    if(mode==='Kontaktdaten'&&details.childElementCount)target.append(contact);
    if(mode==='Personaldaten'&&details.childElementCount)target.append(contact);
  }

  function drawTableOptions() {
    const topics = sectionGroups().filter(group => group.id==='stamm' || keysFor(group).length);
    if (!topics.some(group => group.id === state.tableTopic)) state.tableTopic = topics[0]?.id ?? '';
    const select = input('table-topic');
    select.replaceChildren(...topics.map(group => new Option(group.label,group.id)));
    select.value = state.tableTopic;
    drawTable();
  }

  function drawProfile() {
    const person = state.rows.get(input('profile-person').value);
    const expanded = extendedAllowed && input('profile-mode').value === 'extended';
    const target = input('profile');
    target.replaceChildren();
    if (!person) {
      target.append(make('p','Kein KTF-Datensatz verfügbar.','ktf-meta'));
      return;
    }
    for (const section of sections.map(tab => tab.dataset.section)) {
      const filtered = groups.filter(group => group.section === section).map(group => ({
        ...group,keys:keysFor(group).filter(key => expanded || standard.includes(key))
      })).filter(group => group.keys.length);
      if (!filtered.length) continue;
      const block = make('section');
      block.append(make('h2',section));
      for (const group of filtered) {
        const details = make('dl',undefined,'ktf-profile-fields');
        for (const key of group.keys) {
          const field = state.columns.get(key);
          const item = make('div'), content = make('dd');
          renderValue(content,person.values[key],field);
          item.append(make('dt',field.label),content);
          details.append(item);
        }
        block.append(make('h3',group.label),details);
      }
      target.append(block);
    }
  }

  function profileOptions() {
    const control = input('profile-person'), before = control.value;
    const people = sortableRows();
    control.replaceChildren(...people.map(row => new Option(nameOf(row),row.id)));
    control.value = state.rows.has(before) ? before
      : people.find(row => access.personId && ownLinks(row).includes(access.personId))?.id ?? people[0]?.id ?? '';
    input('profile-choice').hidden = !extendedAllowed;
    drawProfile();
  }

  const badgeLevels = ['Kein Abzeichen','Bronze','Silber','Gold'];
  const badges = [
    {label:'Sonderabzeichen Seefahrendes Personal',short:'Seefahrendes Personal',
      date:'2Yse',rank:'9VSj',limits:[1,3,5],images:{
        Bronze:'seefahrt-bronze.jpg', Silber:'seefahrt-silber.jpg'
      }},
    {label:'Tätigkeitsabzeichen Führungsdienst',short:'Führungsdienst',
      date:'h709',rank:'e5NE',limits:[1,5,10],images:{Bronze:'fuehrungsdienst-bronze.png'}}
  ];
  const badgeKeys = new Set(badges.flatMap(badge => [badge.date,badge.rank]));

  function badgeRank(value) {
    return Math.max(0,...list(value).map(item => badgeLevels.indexOf(item)));
  }

  function yearsSince(value,today) {
    const date = String(value ?? '').slice(0,10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return null;
    return Number(today.slice(0,4)) - Number(date.slice(0,4)) - Number(today.slice(5) < date.slice(5));
  }

  function badgeTarget(value,badge,today) {
    const years = yearsSince(value,today);
    return years === null ? 0 : badge.limits.filter(limit => years >= limit).length;
  }

  function badgeToday() {
    const parts = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',
      year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const date = Object.fromEntries(parts.map(part => [part.type,part.value]));
    return [date.year,date.month,date.day].join('-');
  }

  function badgeDrafts() {
    return [...state.drafts.values()].filter(draft =>
      draft.rowId === state.badgePerson && badgeKeys.has(draft.fieldKey));
  }

  function badgeValue(row,key) {
    const draft = state.drafts.get(row.id + ':' + key);
    return draft ? draft.value : row.values[key];
  }

  function drawBadgePicture(host,badge,rank) {
    host.replaceChildren();
    if (!rank) return;
    const level = badgeLevels[rank];
    const original = badge.images[level];
    const img = make('img');
    img.src = 'abzeichen/' + (original ?? badge.images.Bronze);
    img.alt = badge.label + ' · ' + level;
    if (!original) img.className = 'ktf-preview-' + (rank === 2 ? 'silver' : 'gold');
    host.append(img,make('figcaption',original ? level : level + ' · Farbvariante','ktf-meta'));
  }

  function drawBadgeSearch() {
    const query = normalize(input('badge-search').value);
    const matches = query ? sortableRows(query) : [];
    const counts = new Map();
    for (const row of matches) {
      const name = normalize(nameOf(row));
      counts.set(name,(counts.get(name) || 0) + 1);
    }
    input('badge-matches').replaceChildren(...matches.slice(0,12).map(row => button(
      counts.get(normalize(nameOf(row))) > 1 ? nameOf(row) + ' · Datensatz ' + row.id.slice(-6) : nameOf(row),
      () => selectBadgePerson(row.id)
    )));
    if (query && !matches.length) input('badge-matches').append(make('span','Keine passende Person.','ktf-meta'));
    return matches;
  }

  function selectBadgePerson(id) {
    if (state.busy || !state.rows.has(id)) return;
    state.badgePerson = id;
    input('badge-search').value = '';
    input('badge-status').textContent = '';
    drawBadgeSearch();
    drawBadgePerson();
  }

  function drawBadgePerson() {
    const host = input('badge-person');
    const row = state.rows.get(state.badgePerson);
    host.replaceChildren();
    if (!row) {
      host.append(make('p','Person über die Suche oder die Prüfliste öffnen.','ktf-meta'));
      updateSaveButton();
      return;
    }
    host.append(make('h3',nameOf(row)));
    const today = badgeToday();
    for (const badge of badges) {
      const dateField = state.columns.get(badge.date), rankField = state.columns.get(badge.rank);
      const block = make('div',undefined,'ktf-badge-fields');
      const controls = make('div');
      const date = make('label',dateField?.label ?? 'Startdatum');
      const starter = make('input');
      starter.type = 'date';
      starter.value = String(badgeValue(row,badge.date) ?? '').slice(0,10);
      starter.disabled = !editAllowed || !writeable(dateField);
      date.append(starter);
      const stage = make('label','Vorhandene Stufe');
      const select = make('select');
      const rank = badgeRank(badgeValue(row,badge.rank));
      for (const [index,level] of badgeLevels.entries()) {
        const option = new Option(level,String(index));
        option.disabled = index > 0 && !Object.values(rankField?.options ?? {}).includes(level);
        select.append(option);
      }
      select.value = String(rank);
      select.disabled = !editAllowed || !writeable(rankField);
      stage.append(select);
      const comparison = make('small',undefined,'ktf-meta');
      const picture = make('figure',undefined,'ktf-badge-picture');
      const drawComparison = () => {
        const years = yearsSince(starter.value,today);
        const target = badgeTarget(starter.value,badge,today);
        comparison.textContent = years === null ? 'Kein auswertbares Startdatum.'
          : years + (years === 1 ? ' Jahr' : ' Jahre') + ' · Soll: ' + badgeLevels[target]
            + (target > Number(select.value) ? ' · ' + badgeLevels[target] + ' prüfen' : '');
      };
      starter.addEventListener('change',() => {
        if (!starter.validity.valid) return;
        change(row,dateField,starter.value || null);
        drawComparison();
      });
      select.addEventListener('change',() => {
        const next = Number(select.value);
        const originalRank = badgeRank(row.values[badge.rank]);
        const value = next === originalRank ? row.values[badge.rank]
          : rankField.type === 'multiple-select' ? (next ? [badgeLevels[next]] : [])
            : next ? badgeLevels[next] : null;
        change(row,rankField,value);
        drawBadgePicture(picture,badge,next);
        drawComparison();
      });
      drawBadgePicture(picture,badge,rank);
      drawComparison();
      controls.append(make('h3',badge.label),date,stage,comparison);
      block.append(controls,picture);
      host.append(block);
    }
    updateSaveButton();
  }

  function drawBadgeReport() {
    const host = input('badge-report'), today = badgeToday();
    const grid = make('table');
    const head = grid.createTHead().insertRow();
    for (const label of ['Person','Abzeichen','Ist → prüfen']) {
      const column = make('th',label);
      column.scope = 'col';
      head.append(column);
    }
    const body = grid.createTBody();
    for (const row of sortableRows()) {
      for (const badge of badges) {
        if (!state.columns.has(badge.date) || !state.columns.has(badge.rank)) continue;
        const current = badgeRank(row.values[badge.rank]);
        const target = badgeTarget(row.values[badge.date],badge,today);
        if (target <= current) continue;
        const tr = body.insertRow();
        tr.insertCell().append(button(nameOf(row),() => selectBadgePerson(row.id)));
        tr.insertCell().textContent = badge.short;
        tr.insertCell().textContent = badgeLevels[current] + ' → ' + badgeLevels[target];
      }
    }
    host.replaceChildren(body.rows.length ? grid : make('p','Keine offenen Prüffälle für die sichtbaren Personen.','ktf-meta'));
  }

  if (!personalOnly) {
    input('badge-search').addEventListener('input',drawBadgeSearch);
    input('badge-search').addEventListener('keydown',event => {
      if (event.key !== 'Enter') return;
      const matches = drawBadgeSearch();
      if (matches.length === 1) selectBadgePerson(matches[0].id);
    });
    input('badge-discard').addEventListener('click',() => {
      for (const draft of badgeDrafts()) state.drafts.delete(draft.rowId + ':' + draft.fieldKey);
      input('badge-status').textContent = 'Eingaben verworfen.';
      drawBadgePerson();
    });
  }

  const requirements=[
    ['WeWs','Schießen'],['q4jn','BFT'],['7KB0','ABC'],
    ['51ii','Marsch'],['hs0O','Schwimmen'],['hDWc','EEH-A / San']
  ];
  const readableStatus=value=> normalize(value?.display_value ?? value?.name ?? value?.text ?? value?.value ?? value);
  function overallIgf(row){
    const status=readableStatus(row.values['1E7g']);
    if(status.includes('✅'))return 'done';
    if(status.includes('❌'))return 'open';
    const verified=readableStatus(row.values['4g6o']);
    if(verified==='true' || verified==='1')return 'done';
    if(verified==='false' || verified==='0')return 'open';
    return 'unknown';
  }
  function missingIgf(row){
    const open=[];
    for(const [key,name] of requirements){
      if(!state.columns.has(key))continue;
      const status=readableStatus(row.values[key]);
      if(status.includes('❌') || status.includes('nicht abgelegt'))open.push(name);
      else if(status.includes('⏳') || status.includes('in prüfung'))open.push(name+' (in Prüfung)');
      else if(!status)open.push(name+' (kein Eintrag)');
      else if(!/abgelegt|befreit|[✅☑]/.test(status))open.push(name+' (Status unklar)');
    }
    return open;
  }
  function drawIgfHome(){
    const host=input('igf-status-grid');
    const people=sortableRows().filter(row=>input('igf-unit').value==='all' || inCompany(row));
    const totals={done:[],open:[],unknown:[]};
    for(const row of people)totals[overallIgf(row)].push(row);
    const totalCard=make('section',undefined,'ktf-card');
    const missingCard=make('section',undefined,'ktf-card');
    totalCard.append(make('h2','Gesamt IGF-Check'));
    missingCard.append(make('h2','Was noch fehlt'));
    if(!people.length){
      totalCard.append(make('p','Keine freigegebenen Personen in dieser Auswahl.','ktf-meta'));
      missingCard.append(make('p','Keine passenden Datensätze.','ktf-meta'));
    }else{
      const buttons=make('div',undefined,'ktf-igf-counts');
      totalCard.append(buttons);
      for(const [key,label,icon] of [['done','Mit Haken','✓'],['open','Mit X','✕'],['unknown','Ohne Gesamtstatus','—']]){
        if(key==='unknown' && !totals[key].length)continue;
        const group=make('div',undefined,'ktf-igf-count');
        const names=make('div',undefined,'ktf-igf-names');
        names.hidden=true;
        names.id='ktf-igf-names-'+key;
        let pinned=false;
        const listButton=button('',()=>{
          pinned=!pinned;
          show(pinned);
        });
        listButton.className='ktf-igf-count-button ktf-igf-'+key;
        listButton.setAttribute('aria-controls',names.id);
        listButton.setAttribute('aria-expanded','false');
        listButton.append(make('strong',icon+' '+totals[key].length+' von '+people.length),make('span',label));
        function show(visible){
          names.hidden=!visible;
          listButton.setAttribute('aria-expanded',String(visible));
        }
        if(totals[key].length){
          const list=make('ul');
          for(const row of totals[key])list.append(make('li',nameOf(row)));
          names.append(list);
        }else names.append(make('p','Keine Personen.'));
        group.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')show(true);});
        group.addEventListener('pointerleave',()=>{if(!pinned)show(false);});
        group.addEventListener('keydown',event=>{if(event.key==='Escape'){pinned=false;show(false);}});
        group.append(listButton,names);
        buttons.append(group);
      }
      const table=make('table',undefined,'ktf-igf-missing');
      const heading=table.createTHead().insertRow();
      for(const text of ['Person','Fehlende oder offene Nachweise']){
        const th=make('th',text);th.scope='col';heading.append(th);
      }
      const rows=table.createTBody();
      for(const row of people){
        const open=missingIgf(row);
        if(!open.length && overallIgf(row)!=='open')continue;
        const tr=rows.insertRow(),name=make('th',nameOf(row));name.scope='row';tr.append(name);
        tr.insertCell().textContent=open.length?open.join(', '):'Gesamtstatus offen, Einzelnachweise nicht ermittelbar';
      }
      if(rows.rows.length)missingCard.append(table);
      else missingCard.append(make('p','Keine fehlenden Nachweise in den freigegebenen IGF-Spalten.','ktf-meta'));
    }
    totalCard.append(make('p','Die Zahlen stammen aus dem Gesamtstatus in BwTable. Leere Einzelfelder erscheinen zusätzlich unter „Was noch fehlt“.','ktf-meta'));
    host.replaceChildren(totalCard,missingCard);
  }

  const modeAvailable=mode=>mode==='igf-home'?state.section==='IGF':mode==='personal-care'?state.section==='MatBew':mode==='edit'?editAllowed && state.section!=='MatBew':true;
  function render() {
    if (personalOnly) {
      input('content').hidden = !readAllowed || !state.loaded;
      if (readAllowed && state.loaded) drawOwnProfile();
      return;
    }
    const showPersonal = state.section === 'Persönliche Ansicht';
    const showBadges = state.section === 'Abzeichen';
    const showContent = readAllowed && state.loaded;
    const ownSection = input('own');
    const careHost = showPersonal ? ownSection : input('content');
    if (input('personal-care').parentElement !== careHost) careHost.append(input('personal-care'));
    ownSection.hidden = !showPersonal || !showContent;
    input('content').hidden = !readAllowed || !state.loaded;
    input('badges').hidden = !showBadges;
    input('modes').hidden = showBadges || showPersonal;
    if(!modeAvailable(state.mode))state.mode='tables';
    input('refresh').hidden = !readAllowed;
    input('home').hidden = !readAllowed;
    for (const tab of sections) {
      tab.hidden = !readAllowed || !state.loaded;
      tab.toggleAttribute('aria-current',tab.dataset.section === state.section);
      if (tab.hasAttribute('aria-current')) tab.setAttribute('aria-current','page');
    }
    for (const tab of modes) {
      const mode = tab.dataset.mode;
      tab.hidden = !modeAvailable(mode);
      tab.toggleAttribute('aria-current',mode === state.mode);
      if (tab.hasAttribute('aria-current')) tab.setAttribute('aria-current','page');
      input(mode).hidden = showBadges || showPersonal || mode !== state.mode || !readAllowed || !modeAvailable(mode);
    }
    if (!readAllowed || !state.loaded) return;
    if (showPersonal) drawOwnProfile();
    else if (showBadges) {
      drawBadgeSearch();
      drawBadgePerson();
      drawBadgeReport();
    } else if (state.mode === 'edit') {
      drawPeople();
      drawTopics();
      drawEntries();
    } else if (state.mode === 'tables') drawTableOptions();
    else if(state.mode==='personal-care')drawCare();
    else if(state.mode==='igf-home')drawIgfHome();
    else profileOptions();
  }

  if (!personalOnly) {
    for (const tab of sections) tab.addEventListener('click',() => {
      if (state.busy) return;
      state.section = tab.dataset.section;
      state.mode = state.section==='IGF'?'igf-home':'tables';
      render();
    });
    for (const tab of modes) tab.addEventListener('click',() => {
      const mode = tab.dataset.mode;
      if (state.busy || !modeAvailable(mode)) return;
      state.mode = mode;
      render();
    });
    input('home').addEventListener('click',() => {
      if (state.busy) return;
      state.section = 'IGF';
      state.mode = 'igf-home';
      render();
    });
    input('table-topic').addEventListener('change',event => {
      state.tableTopic = event.target.value;
      drawTable();
    });
    input('table-search').addEventListener('input',drawTable);
    input('unit').addEventListener('change',()=>{input('igf-unit').value=input('unit').value;drawTable();});
    input('igf-unit').addEventListener('change',()=>{input('unit').value=input('igf-unit').value;drawIgfHome();});
    input('profile-person').addEventListener('change',drawProfile);
    input('profile-mode').addEventListener('change',drawProfile);
  }

  function setBusy(busy) {
    state.busy = busy;
    if (!personalOnly) input('refresh').disabled = input('home').disabled = busy;
    input('content').inert = busy;
    updateSaveButton();
  }

  function loadStatus() {
    const count = state.rows.size;
    if (count) input('status').textContent = count === 1 ? '1 KTF-Datensatz geladen.' : count + ' KTF-Datensätze geladen.';
    else input('status').textContent = allPeople ? 'Keine KTF-Datensätze mit Name verfügbar.'
      : 'Deinem Konto ist noch kein Datensatz über „Name1“ zugeordnet.';
  }

  async function refresh() {
    if (state.busy || !readAllowed) return;
    setBusy(true);
    input('status').textContent = 'KTF-Daten werden geladen …';
    try {
      install(await snapshot());
      loadStatus();
      render();
    } catch (error) {
      input('status').textContent = error.message || 'KTF-Daten konnten nicht geladen werden.';
    } finally {setBusy(false);}
  }

  function groupDrafts(drafts) {
    const byRow = new Map();
    for (const draft of drafts) {
      if (!byRow.has(draft.rowId)) byRow.set(draft.rowId,[]);
      byRow.get(draft.rowId).push(draft);
    }
    return byRow;
  }

  async function writePerson(row,drafts,columns) {
    const payload = {};
    const expected = new Map();
    for (const draft of drafts) {
      const field = columns.get(draft.fieldKey);
      if (!writeable(field)) throw new Error('Das Feld ist nicht mehr verfügbar.');
      const current = canonical(row.values[field.key],field);
      const target = field.type === 'file'
        ? draft.attachment && [...draft.before,draft.attachment.url].sort()
        : canonical(draft.value,field);
      if (target !== undefined && equal(current,target)) expected.set(field.key,current);
      else if (!equal(current,draft.before)) {
        throw new Error(field.label + ' wurde inzwischen geändert. Eingabe prüfen und bei Bedarf verwerfen.');
      }
      if (field.type === 'file' && (draft.value.size === 0 || !(
        draft.value.type === 'application/pdf' || !draft.value.type && /\.pdf$/i.test(draft.value.name)
      ))) {
        throw new Error('Bitte ein PDF für das EEH-A-Zertifikat wählen.');
      }
    }
    for (const draft of drafts) {
      const field = columns.get(draft.fieldKey);
      if (expected.has(field.key)) continue;
      let value = draft.value;
      if (field.type === 'file') {
        const upload = draft.attachment ?? await sdk.uploadFile({file:value});
        if (!upload?.url) throw new Error('Der Zertifikats-Upload wurde nicht bestätigt.');
        draft.attachment = upload;
        value = [...list(row.values[field.key]),upload];
      }
      payload[field.wireName ?? field.name] = value;
      expected.set(field.key,canonical(value,field));
    }
    if (Object.keys(payload).length) {
      const response = await sdk.updateRow({tableName:table,rowId:row.id,rowData:payload});
      if (response?.error || response?.data?.error) throw new Error('BwTable hat die Änderung abgelehnt.');
    }
    return expected;
  }

  async function saveDrafts(event,drafts,output,mode) {
    event.preventDefault();
    if (state.busy || !editAllowed) return;
    const changes = groupDrafts(drafts);
    if (!changes.size) return;
    setBusy(true);
    output.textContent = 'Änderungen werden gespeichert …';
    const reports = [], pending = new Map();
    try {
      const current = await snapshot();
      for (const [id,drafts] of changes) {
        const row = current.rows.get(id);
        const name = nameOf(state.rows.get(id));
        if (!row) {
          reports.push(name + ' · Datensatz ist nicht mehr verfügbar.');
          continue;
        }
        try {
          if(drafts.some(draft=>!mayEdit(row,draft.fieldKey,mode,current.rows)))
            throw Error('Die Freigabe zur Pflege dieses Datensatzes fehlt.');
          pending.set(id,await writePerson(row,drafts,current.columns));
        } catch (error) {
          reports.push(name + ' · ' + (error.message || 'Speichern fehlgeschlagen.'));
        }
      }
      if (pending.size) {
        const confirmed = await snapshot();
        let count = 0;
        for (const [id,expected] of pending) {
          const row = confirmed.rows.get(id);
          let verified = true;
          for (const [key,value] of expected) {
            const field = confirmed.columns.get(key);
            if (row && field && equal(canonical(row.values[key],field),value)) state.drafts.delete(id + ':' + key);
            else verified = false;
          }
          if (verified) count++;
          else reports.push(nameOf(state.rows.get(id)) + ' · BwTable konnte nicht alle Änderungen bestätigen.');
        }
        reports.unshift(count + ' von ' + changes.size + ' Personen vollständig gespeichert.');
        install(confirmed);
        loadStatus();
        render();
      }
      output.textContent = reports.join('\n');
    } catch (error) {
      output.textContent = [...reports,error.message || 'Speicherung oder Prüfung fehlgeschlagen.'].join('\n');
    } finally {setBusy(false);}
  }

  if (!personalOnly) {
    input('form').addEventListener('submit',event => saveDrafts(event,activeDrafts(),input('save-status'),'edit'));
    input('badge-form').addEventListener('submit',event => saveDrafts(event,badgeDrafts(),input('badge-status'),'badges'));
  }

  const editors = [['care',careDrafts,drawCare,'care']];
  if (!personalOnly) editors.push(['table',tableDrafts,drawTable,'tables']);
  for(const [id,drafts,redraw,mode] of editors){
    input(id+'-form').addEventListener('submit',event=>saveDrafts(event,drafts(),input(id+'-status'),mode));
    const discard=()=>{
      if(state.busy)return;
      for(const draft of drafts())state.drafts.delete(draft.rowId+':'+draft.fieldKey);
      redraw();
      input(id+'-status').textContent='Eingaben verworfen.';
    };
    input(id+'-discard').addEventListener('click',discard);
    if(id==='table')input('table-discard-top').addEventListener('click',discard);
  }
  if (!personalOnly) input('refresh').addEventListener('click',refresh);
  render();
  if (readAllowed) void refresh();
  else input('status').textContent = 'Für die KTF-Daten ist eine Lesefreigabe erforderlich.';
  return {refresh,render};
};
