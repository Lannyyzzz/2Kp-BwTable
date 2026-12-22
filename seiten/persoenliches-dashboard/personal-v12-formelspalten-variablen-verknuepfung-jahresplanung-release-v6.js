'use strict';

globalThis.mountBasisQuery = function mountBasisQuery({root=document,access=globalThis.bwAccess,templateId='',config=globalThis.bwAccessConfig}={}) {
  const {sdk, has, admin, personId} = access;
  const {roleIds,templateIds,ids:templateLinkIds,shareableRoles,visible,editKeys}=globalThis.queryTemplateAccess;
  const templateAccess={has,admin,templateRoleIds:roleIds(access.assignedRoles),templateIds:templateIds(access.assignedRoles)};
  const {operators,labels,noValue,listOps,listValue,multiGate,maxInputs,allowedInputCount,unitField,predicate,compile,preview,search,joinRelations,readRelations,joinedKey,linkIds,rowKey} = globalThis.personalQuery;
  const schema = globalThis.personalSchema;
  const querySources = config.querySources;
  const physicalSource=table=>({'SU_Buchung':'SU_Buchungen','Begründende Unterlage':'begründende Unterlagen','Laufbahnausbildung':'Laufbahnausb'})[table]??table;
  const allowedSources = new Set(Object.keys(querySources).filter(table=>has(querySources[table].grant)));

  const availableRoles=shareableRoles(access.roleDefinitions,config);
  const dashboardRoles=new Set(availableRoles.filter(role=>listRolePages(role).some(value=>String(value?.name??value).trim().toLowerCase()==='dashboard')).map(role=>role._id));
  function listRolePages(role){return Array.isArray(role.Seite)?role.Seite:[role.Seite];}
  let activePolicy=[], activeEditKeys=new Set(), editingTemplate=null;
  const availableRoleIds=new Set(availableRoles.map(role=>role._id));
  const element = id => root.getElementById(id);
  const source = element('source');
  if(allowedSources.size) options(source,[...allowedSources].map(table=>[table,querySources[table].label??table]));
  const board = element('board');
  const names = {start:'Start', output:'Ausgabe', condition:'Bedingung', AND:'∧ UND', OR:'∨ ODER', NOT:'! NICHT', XOR:'⊕ XOR'};
  const inputs = {start:0, output:1, condition:1, AND:2, OR:2, NOT:1, XOR:2};
  const allowedEdits = new Set(['text','long-text','email','number','date','checkbox','single-select','multiple-select','url']);
  const list = value => Array.isArray(value) ? value : value == null ? [] : [value];
  const printValue = value => list(value).join(', ');
  const tableName = 'Personal_Vorlagen';
  const favoritesTable = 'Personal_Favoriten';
  const collator = new Intl.Collator('de', {numeric:true, sensitivity:'base'});
  const snapshots = new Map(), drafts = new Map();
  const pendingSourceSnapshots = new Map();
  const personalViews = new Map();
  const snapshotClock = new Intl.DateTimeFormat('de-DE',{timeStyle:'medium'});
  const histories = new Map(), loadedTemplates = new Map();
  let active, selectedPort, drag, result, editing = false, busy = false;
  let generation = 0, templateRows = [], valueSelection;
  let activeTable = null, builderSource = source.value, builderOpen = true;
  let templateView, columnWidths = {};
  let previewTimer, favoriteRows = [], favoritesReady = false, favoriteBusy = false;
  const templateLimit = 512*1024;
  const builder = element('personal-builder'), tableTabs = element('personal-table-tabs');
  const resultSearch = element('personal-result-search');
  const resultFilters=[];
  const filtersPanel=element('result-filters');
  const templateToggle = element('template-table'), templateTitle = element('template-title');
  const workspace = element('workspace');
  const roleColumnName = 'Zugrifffuer';
  const templateFile = row => row.files.find(entry=>entry?.url && /\.json$/i.test(entry.name ?? '')) ??
    row.files.find(entry=>entry?.url);

  const portCenter = index => 24 + index * 22;

  function make(tag, label, attrs = {}) {
    const node = Object.assign(document.createElement(tag), attrs);
    if (label != null) node.textContent = label;
    return node;
  }
  function options(select, choices, value) {
    select.replaceChildren(...choices.map(([id,label]) => make('option',label,{value:id})));
    if (choices.some(([id]) => id === value)) select.value = value;
  }
  function defaultDraft() {
    return {
      nodes:new Map([
        ['start',{id:'start',kind:'start',x:32,y:55,inputs:[]}],
        ['output',{id:'output',kind:'output',x:520,y:55,inputs:['start']}]
      ]),
      columns:null, sort:'', direction:'asc', group:''
    };
  }
  let joinedCache;
  const relationsFor=draft=>draft.nodes.get('start')?.relations??[];
  const tableTitle=table=>querySources[table]?.label??table;
  function resultData(table=source.value, draft=active){
    const primary=snapshots.get(table), relations=relationsFor(draft);
    if(!primary||!relations.length)return primary;
    const secondary=relations.map(relation=>snapshots.get(relation.table));
    if(secondary.some(data=>!data))return undefined;
    if(joinedCache?.primary!==primary||joinedCache?.relations!==relations||
       secondary.some((data,i)=>data!==joinedCache.secondary[i])){
      joinedCache={primary,secondary,relations,data:joinRelations(primary,snapshots,relations,rawValue,table)};
    }
    return joinedCache.data;
  }
  async function loadQuerySources(table,relations,reuse){
    const names=[table,...relations.map(relation=>relation.table)];
    return new Map(await Promise.all(names.map(async name=>[name,await requestSourceSnapshot(name,reuse)])));
  }
  function cacheQuerySources(sources){
    for(const [name,data] of sources)snapshots.set(name,data);
  }
  async function freshJoinedData(table,primary){
    const relations=relationsFor(active);
    if(!primary){
      const sources=await loadQuerySources(table,relations,false);
      return joinRelations(sources.get(table),sources,relations,rawValue,table);
    }
    const secondary=new Map(await Promise.all(relations.map(async relation=>[relation.table,await snapshot(relation.table)])));
    return joinRelations(primary,secondary,relations,rawValue,table);
  }
  function fields() {
    return resultData()?.fields ?? snapshots.get(source.value)?.fields ??
      new Map((schema[source.value]??[]).map(field=>[field.key,field]));
  }
  function chosen() {
    const available = fields();
    const defaults = [...available.values()].filter(field => querySources[source.value].columns.includes(field.name));
    return (active.columns ?? (defaults.length?defaults:[...available.values()].filter(field=>!field.joined).slice(0,6)).map(field => field.key)).map(key => available.get(key)).filter(Boolean);
  }
  function plan() {
    requireSource(source.value);
    if(relationsFor(active).length&&!resultData())throw Error('Die verknüpften Tabellen werden noch geladen.');
    const columns = chosen();
    if (!columns.length) throw Error('Wähle mindestens eine Ausgabespalte.');
    return {columns, ...compile(active.nodes,fields(),conditionWithVariable)};
  }
  const variablesById={
    currentUser:'Angemeldeter Benutzer',today:'Heute',tomorrow:'Morgen',yesterday:'Gestern'
  };
  function variableChoices(field,operator){
    if(['date','ctime','mtime'].includes(field.type)&&!noValue.has(operator))
      return ['today','tomorrow','yesterday'];
    if(['eq','ne'].includes(operator)&&!['number','checkbox','percent','duration'].includes(field.type))
      return ['currentUser'];
    return [];
  }
  function clearVariableButton(node){
    const button=make('button','Festwert eingeben',{type:'button'});
    button.onclick=()=>{delete node.variable;changed();};
    return button;
  }
  function openVariables(node,field){
    const dialog=make('dialog');
    const heading=make('h2','Variablen');
    dialog.setAttribute('aria-label','Variablen für '+field.name);
    dialog.append(heading);
    for(const id of variableChoices(field,node.op)){
      const button=make('button',variablesById[id],{type:'button'});
      button.onclick=()=>{node.variable=id;node.value='';dialog.close();changed();};
      dialog.append(button);
    }
    const close=make('button','Schließen',{type:'button'});
    close.onclick=()=>dialog.close();
    dialog.append(close);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    element('workspace').after(dialog);
    dialog.showModal();
  }
  function identityValues(value){
    return list(value).flatMap(item=>{
      if(typeof item!=='object')return [item];
      return [item.user_id,item.username,item.email,item.contact_email,item.id,item._id,item.row_id,
        ...identityValues(item.rows)];
    }).map(search).filter(Boolean);
  }
  function conditionWithVariable(node,field){
    if(!node.variable || !field)return predicate(node,field);
    if(!variableChoices(field,node.op).includes(node.variable))
      throw Error('Die Variable passt nicht zur Bedingung für „'+field.name+'“.');
    if(node.variable==='currentUser'){
      const identities=new Set([...identityValues(access.user),...identityValues(personId)]);
      const fullName=access.personName;
      if(fullName&&['text','long-text'].includes(field.type))identities.add(search(fullName));
      if(!identities.size)throw Error('Das angemeldete Konto konnte nicht aufgelöst werden.');
      return (row,raw)=>{
        const ids=identityValues(raw?rawValue(raw,field):row[field.key]);
        return ids.length>0&&((node.op==='eq')===ids.some(id=>identities.has(id)));
      };
    }
    const date=new Date();
    date.setDate(date.getDate()+({yesterday:-1,today:0,tomorrow:1}[node.variable]));
    const value=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(part=>String(part).padStart(2,'0')).join('-');
    return predicate({...node,value:listOps.has(node.op)?[value]:value},field);
  }
  function permittedRelations(node,primary){
    const relations=readRelations(node,primary);
    for(const relation of relations)requireSource(relation.table);
    return relations;
  }
  function requireSource(table) {
    if(!allowedSources.has(table)) throw Error('Diese Datenquelle ist für dein Konto in Personal nicht freigegeben.');
  }
  function invalidate() {
    result = undefined;
    element('message').textContent = '';
    renderResult();
    updateOverview();
  }
  function updateOverview() {
    schedulePreview();
    try {
      const current = plan(), description = new Map();
      for (const [id,{node,kind,inputs:edges}] of current.visited) {
        const parts = edges.map((key,index) => node.negated?.[index] ? '! ('+description.get(key)+')' : description.get(key));
        const [a] = parts;
        let text = names[kind];
        if (kind === 'output') text = a === 'Start' ? 'Alle Zeilen' : a;
        if (kind === 'condition') {
          const field = fields().get(node.field);
          const condition = [field.name, labels[node.op], noValue.has(node.op) ? '' : (variablesById[node.variable]??printValue(node.value))].filter(value => value !== '').join(' ');
          text = a === 'Start' ? condition : '(' + a + ' ∧ ' + condition + ')';
        }
        if (kind === 'NOT') text = '! (' + a + ')';
        if (['AND','OR','XOR'].includes(kind)) text = '('+parts.join(' '+names[kind]+' ')+')';
        description.set(id,text.length>280 ? text.slice(0,279)+'…' : text);
      }
      const relations=relationsFor(active);
      element('query-overview').textContent=[tableTitle(source.value),...relations.map(item=>tableTitle(item.table)),
        current.unit&&'Einheit: '+current.unit,description.get('output')].filter(Boolean).join(' · ');
      const sql=preview(current,fields(),source.value,current.columns,relations.map(item=>({
        ...item,leftName:fields().get(item.leftKey)?.originalName??fields().get(item.leftKey)?.name??item.leftKey,
        rightName:snapshots.get(item.table)?.fields.get(item.rightKey)?.name??item.rightKey
      })));
      const group = current.columns.find(field=>field.key===active.group), sort = current.columns.find(field=>field.key===active.sort);
      const order = [group && [group,'ASC'], sort && sort.key !== group?.key && [sort,active.direction.toUpperCase()]].filter(Boolean);
      element('sql').value = order.length ? sql.slice(0,-1) + '\nORDER BY ' +
        order.map(([field,direction]) => '"' + field.name.replaceAll('"','""') + '" ' + direction).join(', ') + ';' : sql;
    } catch (error) {
      element('sql').value = '';
      element('query-overview').textContent = source.value + ' · ' + error.message;
    }
  }
  function schedulePreview() {
    clearTimeout(previewTimer);
    const panel=element('quick-preview'), table=element('preview-table'), status=element('preview-status');
    let data;
    try{data=resultData();}catch{}
    panel.hidden=!!activeTable || !workspace.open || !data;
    table.replaceChildren();
    if(panel.hidden)return;
    status.textContent='Vorschau wird berechnet …';
    previewTimer=setTimeout(()=>{
      try{
        const query=plan();
        const sample=[];
        let count=0;
        for(const row of data.records){
          if(!query.evaluate(row.values,row.raw))continue;
          count++;
          if(sample.length<5)sample.push(row);
        }
        status.textContent=count===0 ? 'Keine Treffer.' :
          count.toLocaleString('de')+' Treffer · '+sample.length+' Beispielzeilen';
        if(!sample.length)return;
        const header=table.createTHead().insertRow();
        header.append(...query.columns.map(field=>make('th',field.name,{scope:'col'})));
        const body=table.createTBody();
        for(const row of sample){
          const line=body.insertRow();
          line.append(...query.columns.map(field=>make('td',format(row.values[field.key]))));
        }
      }catch(error){status.textContent=error.message;}
    },180);
  }
  workspace.addEventListener('toggle',schedulePreview);

  function svgPath(x1,y1,x2,y2) {
    const curve = Math.max(35,Math.abs(x2-x1)*.45);
    return `M${x1} ${y1} C${x1+curve} ${y1}, ${x2-curve} ${y2}, ${x2} ${y2}`;
  }
  function drawWires() {
    const layer = element('wires').querySelector('g');
    layer.replaceChildren();
    for (const block of active.nodes.values()) {
      block.inputs.forEach((id,index) => {
        const from = active.nodes.get(id);
        if (!from) return;
        const path = document.createElementNS('http://www.w3.org/2000/svg','path');
        path.setAttribute('marker-end','url(#arrow)');
        path.setAttribute('d',svgPath(from.x+200,from.y+portCenter(0),block.x,block.y+portCenter(index)));
        layer.append(path);
      });
    }
  }
  function connect(id,index) {
    if (!selectedPort) {
      const node=active.nodes.get(id);
      if (multiGate(node.kind)) {
        node.negated ??= [];
        node.negated[index]=!node.negated[index];
        element('wiring-status').textContent='Eingang '+(index+1)+(node.negated[index]?' negiert (NICHT).':' ohne Negation.');
        changed();
        root.getElementById(id)?.querySelector('[data-input="'+index+'"]')?.focus();
      } else element('wiring-status').textContent='Wähle zuerst einen Ausgang.';
      return;
    }
    const from = selectedPort;
    selectedPort = undefined;
    if (from === id || dependsOn(from,id)) {
      element('wiring-status').textContent = 'Diese Verbindung würde eine Schleife erzeugen.';
      renderNodes();
      return;
    }
    active.nodes.get(id).inputs[index] = from;
    element('wiring-status').textContent = 'Verbindung gesetzt.';
    changed();
  }
  function dependsOn(from,target,seen = new Set()) {
    if (from === target) return true;
    if (!from || seen.has(from)) return false;
    seen.add(from);
    return active.nodes.get(from)?.inputs.some(next => dependsOn(next,target,seen)) ?? false;
  }
  function changed() {
    recordHistory();
    renderNodes();
    invalidate();
  }
  function updateHistoryButtons(history) {
    element('flow-undo').disabled=history.index===0;
    element('flow-redo').disabled=history.index===history.states.length-1;
  }
  function recordHistory() {
    if(activeTable)return;
    const state=JSON.stringify({nodes:[...active.nodes],columns:active.columns});
    let history=histories.get(source.value);
    if(!history){
      history={states:[state],index:0};
      histories.set(source.value,history);
    }else if(history.states[history.index]!==state){
      history.states.splice(history.index+1);
      history.states.push(state);
      if(history.states.length>51)history.states.shift();
      history.index=history.states.length-1;
    }
    updateHistoryButtons(history);
  }
  function restoreHistory(step) {
    if(busy || editing || activeTable || drag)return;
    const history=histories.get(source.value);
    const index=history.index+step;
    if(index<0 || index>=history.states.length)return;
    history.index=index;
    const {nodes,columns}=JSON.parse(history.states[index]);
    active.nodes=new Map(nodes);
    active.columns=columns;
    selectedPort=undefined;
    element('wiring-status').textContent='';
    changed();
    if(element(step<0 ? 'flow-undo' : 'flow-redo').disabled)
      element(step<0 ? 'flow-redo' : 'flow-undo').focus();
  }
  element('flow-undo').onclick=()=>restoreHistory(-1);
  element('flow-redo').onclick=()=>restoreHistory(1);
  function point(event) {
    const bounds = board.getBoundingClientRect();
    return [event.clientX-bounds.left,event.clientY-bounds.top];
  }
  function add(kind, coordinates) {
    if (!Object.hasOwn(names,kind) || ['start','output'].includes(kind) || active.nodes.size >= 32) return;
    const id = 'node-' + Array.from(crypto.getRandomValues(new Uint8Array(18)), byte => byte.toString(16).padStart(2,'0')).join('');
    const index = active.nodes.size-2;
    const [x,y] = coordinates ?? [278+Math.floor(index/5)*232,264+index%5*218];
    active.nodes.set(id,{id,kind,x:Math.max(14,x),y:Math.max(14,y),inputs:Array(inputs[kind]).fill(null),field:'',op:'eq',value:''});
    changed();
    const card = root.getElementById(id);
    card.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function control(label, choices, value, listener) {
    const select = make('select');
    select.setAttribute('aria-label',label);
    options(select,choices,value);
    select.addEventListener('change',() => listener(select.value));
    return select;
  }
  function chooseValue(field, value, mode) {
    const choices = field.options ?? [];
    if (field.type === 'checkbox' && mode === 'edit') return make('input',null,{type:'checkbox',checked:value === true});
    if (field.type === 'checkbox') {
      return control('Vergleichswert',[['','Wert wählen'],['true','Ja'],['false','Nein']],String(value),()=>{});
    }
    if (['single-select','multiple-select'].includes(field.type) && choices.length) {
      const select = make('select');
      const multiple = field.type === 'multiple-select' && mode === 'edit';
      select.multiple = multiple;
      if (multiple) select.size = Math.min(4,choices.length);
      const keys = choices.map(option => [option.name,option.name]);
      options(select,multiple ? keys : [['','Wert wählen'],...keys],String(value ?? ''));
      if (multiple) for (const option of select.options) option.selected = list(value).includes(option.value);
      return select;
    }
    if (field.type === 'long-text' && mode === 'edit') return make('textarea',null,{value:value ?? '',rows:2});
    const type = ['number','percent','duration'].includes(field.type) ? 'number' :
      ['date','mtime','ctime'].includes(field.type) ? 'date' : mode === 'edit' && field.type === 'email' ? 'email' : 'text';
    return make('input',null,{
      type, value:type === 'date' ? String(value ?? '').slice(0,10) : printValue(value),
      step:type === 'number' ? 'any' : '',placeholder:'Wert'
    });
  }
  function fieldValues(field) {
    const values=[...(field.options ?? []).map(option=>option.name),
      ...(resultData()?.records ?? []).flatMap(row=>list(row.values[field.key]))];
    if(field.type==='checkbox') values.push(true,false);
    return [...new Set(values.map(value=>listValue(value,field.type)).filter(Boolean))].sort(collator.compare);
  }
  function drawValueOptions(){
    const query=search(element('values-search').value);
    const {selected, available, field}=valueSelection;
    const values=[...new Set([...selected,...available])].filter(value=>search(value).includes(query)).slice(0,200);
    element('values-options').replaceChildren(...values.map(value=>{
      const label=make('label');
      const check=make('input',null,{type:'checkbox',checked:selected.has(value)});
      check.onchange=()=>{if(check.checked)selected.add(value);else selected.delete(value);};
      const visible=field.type==='checkbox'?(value==='true'?'Ja':'Nein'):value;
      label.append(check,' '+visible);
      return label;
    }));
  }
  function openValues(node,field,apply=changed){
    valueSelection={node,field,apply,available:fieldValues(field),selected:new Set(list(node.value).filter(Boolean))};
    const searchBox=element('values-search'), entry=element('values-entry');
    searchBox.value='';
    entry.replaceChildren();
    if(!['single-select','multiple-select','checkbox'].includes(field.type)){
      const custom=chooseValue(field,'','filter');
      custom.setAttribute('aria-label','Zusätzlicher Vergleichswert');
      const add=make('button','Wert hinzufügen',{type:'button'});
      const addValue=()=>{
        const value=listValue(custom.value,field.type);
        if(!value || !custom.reportValidity()) return;
        valueSelection.selected.add(value);
        searchBox.value='';
        custom.value='';
        drawValueOptions();
      };
      add.onclick=addValue;
      custom.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();addValue();}};
      entry.append(custom,add);
    }
    drawValueOptions();
    element('values-dialog').showModal();
  }
  element('values-search').oninput=drawValueOptions;
  element('values-apply').onclick=()=>{
    valueSelection.node.value=[...valueSelection.selected];
    element('values-dialog').close();
    valueSelection.apply();
  };
  element('values-cancel').onclick=()=>element('values-dialog').close();

  function renderNodes() {
    const area = element('nodes');
    area.replaceChildren();
    let width = 760, height = 392;
    for (const node of active.nodes.values()) {
      const card = make('div',null,{className:'block',id:node.id});
      card.dataset.kind = node.kind;
      card.style.left = node.x+'px'; card.style.top = node.y+'px';
      width = Math.max(width,node.x+225);
      const minHeight = node.inputs.length ? portCenter(node.inputs.length-1)+13 : 37;
      card.style.minHeight=minHeight+'px';
      card.dataset.collapsed=String(!!node.collapsed);
      const field = node.kind === 'condition' ? fields().get(node.field) : undefined;
      const titleText = node.collapsed && field ? names[node.kind]+' · '+field.name : names[node.kind];
      const title = make('div',null,{className:'block-title'});
      title.append(make('span',titleText,{className:'block-title-label'}));
      title.addEventListener('pointerdown',event => {
        if (event.button !== 0 || event.target.closest('button')) return;
        drag = {node,card,x:event.clientX-node.x,y:event.clientY-node.y,pointer:event.pointerId};
        title.setPointerCapture(event.pointerId);
      });
      card.append(title);
      const titleActions=make('div',null,{className:'block-actions'});
      title.append(titleActions);
      const collapse=make('button',node.collapsed?'▸':'▾',{type:'button'});
      collapse.setAttribute('aria-label',titleText+(node.collapsed?' aufklappen':' zuklappen'));
      collapse.setAttribute('aria-expanded',String(!node.collapsed));
      collapse.onclick=()=>{
        node.collapsed=!node.collapsed;
        recordHistory();
        renderNodes();
        root.getElementById(node.id)?.querySelector('.block-actions button')?.focus();
      };
      titleActions.append(collapse);
      if (!['start','output'].includes(node.kind)) {
        const remove=make('button','×',{type:'button',title:'Karte entfernen'});
        remove.setAttribute('aria-label',names[node.kind]+' entfernen');
        remove.onclick=() => {
          active.nodes.delete(node.id);
          for (const other of active.nodes.values()) other.inputs=other.inputs.map(id=>id===node.id?null:id);
          if(selectedPort===node.id) selectedPort=undefined;
          changed();
        };
        titleActions.append(remove);
      }
      if (node.kind !== 'output') {
        const output=make('button',null,{type:'button',className:'port out',title:'Ausgang · '+names[node.kind]});
        output.setAttribute('aria-label',output.title);
        output.setAttribute('aria-pressed',String(selectedPort===node.id));
        output.addEventListener('click',()=>pickPort(node.id));
        output.addEventListener('pointerdown',event=>{
          if(event.button!==0) return;
          drag={wire:node.id,x:event.clientX,y:event.clientY,pointer:event.pointerId};
          output.setPointerCapture(event.pointerId);
        });
        card.append(output);
      }
      node.inputs.forEach((id,index)=>{
        const flipped=multiGate(node.kind) && !!node.negated?.[index];
        const description='Eingang '+(index+1)+' · '+names[node.kind];
        const input=make('button',flipped?'×':'',{type:'button',className:'port in'+(id?' connected':'')+(flipped?' negated':''),title:description});
        if(multiGate(node.kind)) input.setAttribute('aria-pressed',String(flipped));
        input.dataset.node=node.id; input.dataset.input=String(index);
        input.style.top=(portCenter(index)-9)+'px';
        input.setAttribute('aria-label',description+(id?' · verbunden':'')+(flipped?' · NICHT':''));
        input.onclick=()=>connect(node.id,index);
        input.onkeydown=event=>{
          if(!['Delete','Backspace'].includes(event.key)) return;
          event.preventDefault();
          node.inputs[index]=null;
          changed();
        };
        card.append(input);
      });
      const body=make('div',null,{className:'block-body',hidden:!!node.collapsed});
      card.append(body);
      if (multiGate(node.kind)) {
        const addInput=make('button','+ Bedingung hinzufügen',{type:'button',disabled:node.inputs.length>=maxInputs});
        addInput.onclick=()=>{node.inputs.push(null);changed();};
        body.append(addInput);
        if(node.inputs.length>2){
          const removeInput=make('button','− Letzten Eingang entfernen',{type:'button'});
          removeInput.onclick=()=>{node.inputs.pop();node.negated?.splice(node.inputs.length);changed();};
          body.append(removeInput);
        }
      }
      if (node.kind === 'condition') {
        // A text match in the field label narrows the available column choices.
        const searchField=make('input',null,{type:'search',placeholder:'Spalte suchen…'});
        searchField.setAttribute('aria-label','Spalte suchen');
        const columns=[...fields().values()];
        const columnChoices=query=>[['','Spalte wählen'],...columns.filter(item=>item.key===node.field ||
          search(item.name).includes(search(query))).map(item=>[item.key,item.name])];
        const picker=control('Filterspalte',columnChoices(''),node.field,value=>{
          node.field=value; node.op='eq'; node.value=''; delete node.variable; changed();
        });
        searchField.oninput=()=>options(picker,columnChoices(searchField.value),node.field);
        const compare=control('Vergleich',operators(field?.type).map(id=>[id,labels[id]]),node.op,value=>{
          node.op=value; node.value=''; delete node.variable; changed();
        });
        body.append(searchField,picker,compare);
        if(field && variableChoices(field,node.op).length){
          const variables=make('button','Variablen öffnen',{type:'button'});
          variables.onclick=()=>openVariables(node,field);
          body.append(variables);
        }
        if(field && node.variable){
          const label=variablesById[node.variable];
          body.append(make('strong',label),clearVariableButton(node));
        }else if(field && listOps.has(node.op)){
          const count=Array.isArray(node.value)?node.value.length:0;
          const values=make('button',count?'Werte wählen ('+count+')':'Werte wählen',{type:'button'});
          values.onclick=()=>openValues(node,field);
          body.append(values);
        } else if (field && !noValue.has(node.op)) {
          const value=chooseValue(field,node.value,'filter');
          value.setAttribute('aria-label','Vergleichswert');
          value.addEventListener('input',()=>{node.value=value.value; invalidate();});
          value.addEventListener('change',recordHistory);
          body.append(value);
        }
      }
      if (node.kind === 'output') {
        const button=make('button','Spalten wählen ('+chosen().length+')',{type:'button'});
        button.onclick=openColumns;
        body.append(button);
      }
      if (node.kind === 'start') {
        const field=unitField(fields());
        const units=field?[...new Set([...fieldValues(field),...(node.unit?[node.unit]:[])])]:[];
        const picker=control('Einheit für die Abfrage',[['','Alle Einheiten'],...units.map(value=>[value,value])],node.unit ?? '',value=>{
          node.unit=value; recordHistory(); invalidate();
        });
        picker.disabled=!field;
        const caption=make('label','Einheit (optional)');
        caption.append(picker);
        body.append(caption);
      }
      area.append(card);
      height=Math.max(height,node.y+card.offsetHeight+22);
    }
    board.style.minWidth=width+'px';
    board.style.minHeight=height+'px';
    drawWires();
  }
  function pickPort(id) {
    selectedPort=selectedPort===id?undefined:id;
    element('wiring-status').textContent=selectedPort?'Wähle einen Eingang.':'';
    renderNodes();
    root.getElementById(id)?.querySelector('.out')?.focus();
  }
  root.addEventListener('pointermove',event=>{
    if(!drag || drag.pointer!==event.pointerId) return;
    if(drag.node) {
      drag.node.x=Math.max(14,Math.round(event.clientX-drag.x));
      drag.node.y=Math.max(14,Math.round(event.clientY-drag.y));
      drag.card.style.left=drag.node.x+'px';
      drag.card.style.top=drag.node.y+'px';
      drawWires();
    } else if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>5) {
      drag.moved=true;
      const node=active.nodes.get(drag.wire);
      element('wire-preview').setAttribute('d',svgPath(node.x+200,node.y+portCenter(0),...point(event)));
    }
  });
  root.addEventListener('pointerup',event=>{
    if(!drag || drag.pointer!==event.pointerId) return;
    const action=drag; drag=undefined;
    element('wire-preview').removeAttribute('d');
    if(action.node){recordHistory();renderNodes();return;}
    if(!action.moved) return;
    const target=root.elementFromPoint(event.clientX,event.clientY)?.closest('button.in');
    selectedPort=action.wire;
    if(target) connect(target.dataset.node,Number(target.dataset.input));
    else renderNodes();
  });
  root.addEventListener('pointercancel',event=>{
    if(!drag || drag.pointer!==event.pointerId)return;
    if(drag.node)recordHistory();
    drag=undefined;
    element('wire-preview').removeAttribute('d');
  });
  for (const button of element('palette').querySelectorAll('[data-block]')) {
    button.onclick=()=>add(button.dataset.block);
    button.ondragstart=event=>event.dataTransfer.setData('text/plain',button.dataset.block);
  }
  board.ondragover=event=>event.preventDefault();
  board.ondrop=event=>{
    event.preventDefault();
    add(event.dataTransfer.getData('text/plain'),point(event));
  };

  function renderColumnList() {
    const query=search(element('column-search').value);
    const selected=new Set(chosen().map(field=>field.key));
    const badges=new Map();
    const updatePositions=(focusKey,direction)=>{
      const positions=new Map(chosen().map((field,index)=>[field.key,index+1]));
      for(const [key,badge] of badges){
        const position=positions.get(key);
        badge.hidden=position===undefined;
        badge.textContent=position ?? '';
        badge.setAttribute('aria-label',position===undefined ? '' : 'Position '+position);
      }
      renderColumnOrder(updatePositions,focusKey,direction);
    };
    const labels=[...fields().values()].filter(field=>search(field.name).includes(query)).map(field=>{
      const label=make('label');
      const input=make('input',null,{type:'checkbox',checked:selected.has(field.key)});
      const badge=make('span',null,{className:'column-position'});
      badges.set(field.key,badge);
      input.onchange=()=>{
        const keys=chosen().map(item=>item.key);
        active.columns=input.checked ? [...keys,field.key] : keys.filter(key=>key!==field.key);
        recordHistory();
        updatePositions();
        invalidate();
      };
      label.append(input,' '+field.name+' ',badge);
      return label;
    });
    updatePositions();
    element('column-list').replaceChildren(...labels);
  }
  function renderColumnOrder(refresh,focusKey,focusDirection) {
    const order=chosen();
    const dragType='application/x-bwtable-column';
    let focus;
    const move=(key,to,direction)=>{
      const keys=order.map(field=>field.key), from=keys.indexOf(key);
      if(from===-1 || to===from || to<0 || to>=keys.length)return;
      keys.splice(from,1);
      keys.splice(to,0,key);
      active.columns=keys;
      recordHistory();
      refresh(key,direction);
      invalidate();
    };
    element('column-order').replaceChildren(...order.map((field,index)=>{
      const item=make('li',null,{draggable:true});
      const up=make('button','↑',{type:'button',disabled:index===0});
      const down=make('button','↓',{type:'button',disabled:index===order.length-1});
      for(const [button,direction,shift] of [[up,'hoch',-1],[down,'runter',1]]){
        button.setAttribute('aria-label',field.name+' '+direction);
        button.onclick=()=>move(field.key,index+shift,direction);
      }
      item.ondragstart=event=>event.dataTransfer.setData(dragType,field.key);
      item.ondragover=event=>{
        if(event.dataTransfer.types.includes(dragType))event.preventDefault();
      };
      item.ondrop=event=>{
        event.preventDefault();
        move(event.dataTransfer.getData(dragType),index);
      };
      const buttons=make('span',null,{className:'column-order-actions'});
      buttons.append(up,down);
      const name=make('span',field.name);
      const content=make('div',null,{className:'column-order-row'});
      content.append(name,buttons);
      item.append(content);
      if(field.key===focusKey && focusDirection){
        const preferred=focusDirection==='hoch' ? up : down;
        focus=preferred.disabled ? (preferred===up ? down : up) : preferred;
      }
      return item;
    }));
    element('column-order-empty').hidden=order.length>0;
    focus?.focus();
  }
  function openColumns() {
    element('column-search').value='';
    renderColumnList();
    element('columns-dialog').showModal();
  }
  element('column-search').oninput=renderColumnList;
  element('select-columns').onclick=()=>{
    active.columns=[...new Set([...chosen().map(field=>field.key),...fields().keys()])];
    recordHistory();renderColumnList();invalidate();
  };
  element('clear-columns').onclick=()=>{active.columns=[];recordHistory();renderColumnList();invalidate();};
  element('columns-dialog').onclose=renderNodes;
  element('reset').onclick=()=>{
    drafts.set(source.value,defaultDraft());
    active=drafts.get(source.value);
    changed();
  };

  function checked(response) {
    if (response?.error || response?.data?.error || response?.success===false || response?.data?.success===false) throw Error('BwTable hat die Aktion abgelehnt.');
    return response?.data;
  }
  async function readRows(table) {
    const rows=[];
    let columns=[],tableId;
    for (let start=0;;) {
      const data=checked(await sdk.listRows({tableName:physicalSource(table),start,limit:100}));
      if (!Array.isArray(data?.results)) throw Error('Leserechte für „'+table+'“ prüfen.');
      const live=[data.metadata,data.metadata?.columns,data.columns,data.table?.columns].find(cols=>Array.isArray(cols)&&cols.length&&cols.some(c=>c?.key&&c.name&&c.type));
      if(live)columns=live.filter(c=>c?.key&&c.name&&c.type);
      else if(data.metadata&&Object.keys(data.metadata).length&&!columns.length)throw Error('Spalteninformationen unvollständig. Bitte aktualisieren.');
      tableId??=data.table_id??data.table?._id??data.table?.id;
      rows.push(...data.results);
      if (data.results.length<100) return {rows,columns,tableId};
      start+=data.results.length;
    }
  }
  function rawValue(row,field) {
    if(field.joined)return row.joinedRaw?.[field.key];
    return Object.hasOwn(row,field.name) ? row[field.name] : row[field.key];
  }
  const personnelFields={"0000": ["Name", "text"], "j3t1": ["Vorname", "text"], "5VXY": ["DGrad", "single-select"], "K1G0": ["PersNr", "text"], "eIXB": ["Einheit", "single-select"], "fJfe": ["Teileinheit", "single-select"], "GkJ4": ["Fachbereich", "single-select"], "499t": ["BET 424", "checkbox"], "X2cC": ["DP-ID", "text"], "Ur6l": ["Status", "single-select"], "WO75": ["DE", "date"], "x12k": ["PK", "text"], "g6zm": ["DZE", "date"], "OsDg": ["BFD", "date"], "7nl4": ["PST kurz", "text"], "21s3": ["PSt lang", "text"], "MXCL": ["TSK/OrgBer", "single-select"], "p5mX": ["UTB", "single-select"], "9Y16": ["BVA", "single-select"], "szGM": ["Familienstand", "single-select"], "2xd2": ["Geschlecht", "single-select"], "58ga": ["Kdrg an", "text"], "pcWw": ["Bemerkungen PersFw", "text"], "A1iF": ["BDV", "single-select"], "2L8C": ["Gültigkeit BDV", "date"], "H4B1": ["Status 90/5", "text"], "oNNa": ["Fw/Offz/A7 seit", "text"], "5vF1": ["Kaltstartakte", "checkbox"], "Nzfs": ["TelNr Mobil", "text"], "1fKO": ["TelNr Festnetz", "text"], "PCE2": ["KFZ-Kennzeichen", "text"], "N5r6": ["Strasse", "text"], "n79n": ["HausNr", "text"], "YG7w": ["PLZ", "text"], "qCdp": ["Ort", "text"], "pS5O": ["TG", "single-select"], "fxV7": ["Vergleich", "text"], "uY5e": ["Geprüft Schießen", "single-select"], "wxXD": ["Datum Schießen P-ES-6 (WÜ)", "date"], "XL0h": ["Wertung P-ES-6 (WÜ)", "single-select"], "L1tN": ["Datum Schießen G-ES-7 (WÜ)", "date"], "6OIW": ["Wertung Schießen G-ES-7 (WÜ)", "single-select"], "8poe": ["Datum Schießen G-S-3", "date"], "7r0p": ["Wertung G-S-3", "single-select"], "DWit": ["Geprüft BFT", "single-select"], "4YVB": ["Datum Abnahme BFT", "date"], "kiTT": ["Sprinttest", "number"], "xP00": ["Klimmhang", "number"], "f74n": ["1000m Lauf", "number"], "J07s": ["Geprüft ABC", "single-select"], "53iP": ["Datum Ausbildung BAS 0-4", "date"], "43WQ": ["Datum Aufsetzen Schutzmaske", "date"], "8bhL": ["Geprüft Marsch", "single-select"], "sFSa": ["Datum Marsch", "date"], "F1M7": ["Kilometer", "single-select"], "huA1": ["Zeit (in Min)", "number"], "IVjV": ["Geprüft Schwimmen", "single-select"], "Lu6X": ["Datum 100m", "date"], "9YE6": ["Zeit 100m", "number"], "7tzS": ["Datum 200m", "date"], "1rHU": ["Zeit 200m", "number"], "9N6s": ["Geprüft EEH-A", "single-select"], "4oP1": ["EEH-A gültig bis", "date"], "Q91X": ["Wachausb Theorie", "date"], "Pan1": ["Wachausb Praxis", "date"], "uW29": ["Größe Gefechtshelm", "single-select"], "lElg": ["IHF Gefechtshelm", "date"], "wUS1": ["SN (nur letzte 8 Ziffern)", "text"], "59A1": ["Größe ABC-Maske", "single-select"], "v2mj": ["IHF ABC-Maske", "date"], "i9Uf": ["Maskenbrille", "single-select"], "hPfF": ["Dichtigkeitsprüfung Stufe 2", "date"], "NuRt": ["Schutzfaktor (Partikel/cm³)", "number"], "geLl": ["Größe Gläser", "single-select"], "9RYS": ["Herstellungsdatum Gläser", "date"], "Um03": ["EEH-B (gültig bis)", "date"], "2l3d": ["SSichA", "multiple-select"], "yt86": ["Zusatz ATN", "multiple-select"], "BYoi": ["DFE Klasse", "multiple-select"], "neai": ["Fahrzeugmuster", "multiple-select"], "JfFO": ["Klasse C1E (bis)", "date"], "t8Yw": ["Klasse CE (bis)", "date"], "OH0M": ["Letzte WB für Ladungssicherung PKW", "date"], "jWvw": ["Letzte WB für Ladungssicherung Transporter (3J/4h)", "date"], "5Lt6": ["Letzte WB für Ladungssicherung LKW (3J/16h)", "date"], "0qWw": ["Nassausbildung MRS", "date"], "xQ5n": ["ÜBLtr", "date"], "0j4t": ["Rettungsschwimmer", "date"], "fYIR": ["Muttersprachen", "multiple-select"], "mAHn": ["Sonstige SLP", "single-select"], "Pb26": ["Einsatzklar Zahl", "number"], "Z4R3": ["Fachlich Einsatzklar", "single-select"], "h97S": ["SU_Aufbau", "number"], "DKIF": ["SU_Abbau", "number"], "wxhB": ["SU_Anspruch", "number"], "2jB2": ["SU_Buchungen", "text"], "vS3N": ["Sonstige SLP Wert", "text"], "UbQK": ["Sprachschulausbildung", "multiple-select"], "UglM": ["SLP", "text"], "0s6g": ["Geburtsdatum", "date"], "qqle": ["Alter dieses Jahr", "number"], "4tt5": ["Auszeichnung Seefahrt", "multiple-select"], "7Q49": ["SÜ", "single-select"], "SZca": ["Zulage", "text"], "MxLP": ["Erste Seefahrt", "date"], "0hNV": ["Auf DP seegehend", "date"], "R853": ["Benutzerdaten", "text"], "3mYW": ["Unterbrechung auf DP", "text"], "oAA0": ["Seefahrtsabzeichen", "single-select"], "z78k": ["Auf DP Führungsdienst", "date"], "m0WF": ["Führungsdienst", "single-select"], "Os86": ["Kp-Zugehörigkeit", "date"], "9UG5": ["I-ABU", "text"], "L1Lq": ["II-ABU", "text"], "H031": ["letzte PBU", "text"], "y7b7": ["nächste PBU", "text"], "nrxA": ["VglGrp", "single-select"], "8Lgc": ["BU Bemerkung", "text"], "e346": ["Zugehörigkeit", "single-select"], "TNei": ["Verfügbar", "single-select"], "q3gd": ["DG_Grp", "single-select"], "K7yG": ["inaktiv", "date"], "o91M": ["E-Mail", "email"], "KNx8": ["Mail_ZgFhr", "email"], "f9wL": ["Online-Modul EEH-A", "single-select"], "k69X": ["EEH-A Datum Praktische Ausbildung", "date"], "89QM": ["Wachausb AGSHP", "date"], "25UT": ["AGSHP Bediener", "checkbox"], "hhU7": ["nSAK ATN", "multiple-select"]};
  function buildFields(table, metadata, rows=[]) {
    const knownFields=schema[table]??[];
    const fallback=new Map(knownFields.map(field=>[field.key,field]));
    const fallbackByName=new Map(knownFields.map(field=>[field.name,field]));
    const calculated=field=>field && (
      [field.type,field.column_type,field.columnType,field.data?.type,field.data?.column_type,field.data?.columnType,field.original_type,field.data?.original_type]
        .some(type=>/formula|lookup|rollup|calculated|computed/i.test(String(type??''))) ||
      [field.formula,field.data?.formula,field.data?.formula_text].some(value=>value!=null&&value!==''&&value!==false) ||
      [field.is_formula,field.isFormula,field.calculated,field.computed,
        field.data?.is_formula,field.data?.isFormula].includes(true)
    );
    return new Map((metadata.length ? metadata : knownFields).map(field => {
      const known=fallback.get(field.key)??fallbackByName.get(field.name);
      const choices=field.data?.options ?? field.options ?? known?.options;
      const verified=!metadata.length&&table==='2Kp Personal'&&personnelFields[field.key];
      const fallbackWritable=verified&&verified[0]===field.name&&verified[1]===field.type&&
        rows.some(r=>Object.hasOwn(r,field.key)||Object.hasOwn(r,field.name));
      const readonly=(!metadata.length&&!fallbackWritable) || calculated(field) || calculated(known) ||
        [field,field.data].some(info=>info && (info.editable===false || info.readonly===true ||
          info.read_only===true || info.readOnly===true));
      return [field.key,{
        key:field.key, name:field.name, type:field.type, missingMetadata:!metadata.length, readonly, calculated:!!(calculated(field)||calculated(known)),
        options:Array.isArray(choices)?choices:[],
        sourceKey:field.key,linkInfo:field.data??{},linkTarget:field.data?.other_table_name??field.data?.table_name??field.data?.other_table_id??field.link_table_name
      }];
    }));
  }
  function linkLabels(value) {
    return list(value).flatMap(item=>{
      if (typeof item !== 'object') return item;
      if (item.rows) return linkLabels(item.rows);
      return item.display_value ?? item.displayValue ?? item.name ?? item.title ?? item.value ?? item.email ?? item._id ?? item.row_id ?? item.id ?? [];
    });
  }
  function displayValue(raw, field, surnames) {
    if (raw == null) return null;
    const label=item=>field.options.find(option=>String(option.id)===String(item?.id ?? item))?.name ?? item?.name ?? item;
    if(field.type==='single-select') return label(raw);
    if(field.type==='multiple-select') return list(raw).map(label);
    if(field.type==='checkbox') return raw === true || raw === 1 || raw === '1' || raw === 'true';
    if(field.type==='link' && field.name==='Name' && surnames.size) return linkLabels(raw).map(item=>surnames.get(item) ?? item);
    if(Array.isArray(raw) || typeof raw==='object') return linkLabels(raw);
    return raw;
  }
  async function snapshot(table) {
    requireSource(table);
    const {rows,columns,tableId}=await readRows(table);
    const metadata=buildFields(table,columns,rows);
    const surnames=new Map();
    if(table==='Personalübersicht_alt' && allowedSources.has('2Kp Personal') &&
      [...metadata.values()].some(field=>field.name==='Name' && field.type==='link')) {
      const people=await readRows('2Kp Personal');
      for(const row of people.rows) surnames.set(row._id,row.Name ?? row['0000']);
    }
    const records=rows.filter(row=>row._id).map(row=>({
      id:row._id, raw:row,
      values:Object.fromEntries([...metadata.values()].map(field=>[field.key,displayValue(rawValue(row,field),field,surnames)]))
    }));
    return {records,fields:metadata,tableId,loadedAt:new Date()};
  }
  function requestSourceSnapshot(table,reuse) {
    let pending=reuse ? pendingSourceSnapshots.get(table) : undefined;
    if(!pending){
      pending=snapshot(table).finally(()=>{
        if(pendingSourceSnapshots.get(table)===pending)pendingSourceSnapshots.delete(table);
      });
      pendingSourceSnapshots.set(table,pending);
    }
    return pending;
  }
  function setBusy(value) {
    busy=value;
    for(const id of ['source','personal-refresh','run','template-load','template-save','template-update','edit','save-edits','cancel-edits']) {
      element(id).disabled = value || (editing && ['source','personal-refresh','run','template-load','template-save','template-update'].includes(id));
    }
    element('workspace').inert=value || editing;
    element('result-table').inert=value;
    element('template-edit-tab').disabled=value || editing;
    resultSearch.disabled=value || editing;
    filtersPanel.inert=value || editing;
    for(const button of element('personal-nav').querySelectorAll('button'))
      button.disabled=value || editing;
    updateFavoriteControls();
    for(const toolbar of rowToolbars)for(const button of toolbar.querySelectorAll('button'))button.disabled=value||editing||(button.textContent==='−'&&!selectedRows.size);
  }
  async function loadSource({execute=false,initial=false,reuse=false}={}) {
    const table=source.value, request=++generation, relations=relationsFor(active);
    if(initial)element('run').disabled=true;
    else setBusy(true);
    element('message').textContent='Daten werden geladen …';
    try {
      const sources=await loadQuerySources(table,relations,reuse);
      if(request!==generation)return;
      cacheQuerySources(sources);
      const data=sources.get(table);
      if(!activeTable)renderNodes();
      invalidate();
      element('message').textContent=data.records.length+' lesbare Datensätze.';
      if(execute) run();
    } catch (error) {
      snapshots.delete(table);
      if(activeTable)invalidate();
      else changed();
      element('message').textContent=error.message;
    } finally {
      if(request===generation){
        if(initial)element('run').disabled=false;
        else setBusy(false);
      }
    }
  }
  async function refreshOpenTable() {
    const table=source.value, request=++generation, message=element('message');
    const pending=loadQuerySources(table,relationsFor(active),true);
    message.textContent='';
    if(result)result.refreshing=true;
    renderDataStatus();
    try {
      const sources=await pending;
      if(request!==generation)return;
      cacheQuerySources(sources);
      run();
    }catch(error){
      if(request!==generation)return;
      // Remove the cached view when the source rejects or cannot confirm read access.
      const status=Number(error?.response?.status);
      if(error instanceof TypeError || status===408 || status===429 || status>=500){
        message.textContent='Aktualisierung fehlgeschlagen. Die zuletzt geladenen Daten werden angezeigt.';
      }else{
        snapshots.delete(table);
        invalidate();
        message.textContent=error.message;
      }
    }finally{
      if(request===generation && result){
        result.refreshing=false;
        renderDataStatus();
      }
    }
  }
  function selectSource({initial=false}={}) {
    if(!allowedSources.has(source.value)) return;
    selectedPort=undefined;
    if(!drafts.has(source.value)) drafts.set(source.value,defaultDraft());
    active=drafts.get(source.value);
    changed();
    updateTemplateControls();
    void loadSource({initial,reuse:true});
  }
  source.onchange=()=>selectSource();
  element('personal-refresh').onclick=async()=>{
    if(busy || editing || !allowedSources.size)return;
    const table=activeTable, execute=!!result;
    ++generation;
    setBusy(true);
    await Promise.all([readTemplates(),readFavorites()]);
    setBusy(false);
    if(table){
      const updated=templateRows.find(row=>row.id===table.id && row.asTable);
      if(updated)await openTable(updated,{keepSearch:true,force:true});
      else showBuilder();
    }else await loadSource({execute});
  };
  function run() {
    try {
      const data=resultData();
      if(!data) throw Error('Lade die Datenquelle über „Aktualisieren“.');
      const current=plan();
      if(activeTable)updateActiveEditKeys();
      if(!current.columns.some(field=>field.key===active.sort)) active.sort='';
      if(!current.columns.some(field=>field.key===active.group)) active.group='';
      updateOverview();
      result={
        columns:current.columns,
        records:data.records.filter(row=>current.evaluate(row.values,row.raw)),
        loadedAt:data.loadedAt
      };
      drawResultFilters();
      element('message').textContent='';
      renderResult();
      element('workspace').open=false;
    } catch(error) {
      element('message').textContent=error.message;
    }
  }
  element('run').onclick=run;
  function personalViewKey() {
    const app=sdk.options?.appUuid;
    return app && personId && activeTable ?
      'bwtable-personal-view:'+JSON.stringify([sdk.options.server || location.origin,app,personId,activeTable.id]) : '';
  }
  let hiddenResultColumns=new Set();
  function restorePersonalView() {
    templateView={sort:active.sort,direction:active.direction,group:active.group};
    let view=personalViews.get(activeTable.id);
    if(!view){
      try{
        const key=personalViewKey();
        if(key)view=JSON.parse(window.localStorage.getItem(key));
      }catch{}
    }
    columnWidths={};
    hiddenResultColumns=new Set();
    linkViews.clear();
    if(!view || view.source!==source.value)return;
    for(const [k,v] of Object.entries(view.linkColumns||{}))if(Array.isArray(v))linkViews.set(k,v);
    hiddenResultColumns=new Set(Array.isArray(view.hiddenColumns)?view.hiddenColumns:[]);
    if(typeof view.sort==='string')active.sort=view.sort;
    if(typeof view.group==='string')active.group=view.group;
    if(['asc','desc'].includes(view.direction))active.direction=view.direction;
    for(const [key,value] of Object.entries(view.widths ?? {}))
      if(Number.isFinite(value) && value>=72 && value<=900)columnWidths[key]=value;
  }
  function savePersonalView() {
    if(!activeTable)return;
    const view={linkColumns:Object.fromEntries(linkViews),source:source.value,sort:active.sort,direction:active.direction,group:active.group,widths:{...columnWidths},hiddenColumns:[...hiddenResultColumns]};
    personalViews.set(activeTable.id,view);
    try{
      const key=personalViewKey();
      if(key)window.localStorage.setItem(key,JSON.stringify(view));
    }catch{}
  }
  element('reset-personal-view').onclick=()=>{
    if(!activeTable || !templateView)return;
    const available=new Set(result.columns.map(field=>field.key));
    active.sort=available.has(templateView.sort) ? templateView.sort : '';
    active.group=available.has(templateView.group) ? templateView.group : '';
    active.direction=templateView.direction;
    columnWidths={};
    hiddenResultColumns.clear();
    linkViews.clear();
    personalViews.delete(activeTable.id);
    try{
      const key=personalViewKey();
      if(key)window.localStorage.removeItem(key);
    }catch{}
    updateOverview();
    renderResult();
  };
  function resultColumnHeader(field,i) {
    resultTable.style.removeProperty("--basis-col-"+i);
    const head=make('th',null,{scope:'col'});
    if(field.joined)head.append(make('small',tableTitle(field.table),{className:'result-column-source',title:tableTitle(field.table)}));
    head.append(make('span',field.originalName??field.name,{className:'result-column-label',title:field.name}));
    if(!activeTable)return head;
    const owner=activeTable;
    const grip=make('button',null,{type:'button',className:'column-resize',title:'Ziehen oder Pfeiltasten verwenden'});
    grip.setAttribute('aria-label','Spaltenbreite ändern · '+field.name);
    head.append(grip);
    const setWidth=value=>{
      columnWidths[field.key]=Math.max(72,Math.min(900,Math.round(value)));
      resultTable.style.setProperty('--basis-col-'+i,(columnWidths[field.key]-20)+'px');
      head.style.width=head.style.minWidth=columnWidths[field.key]+'px';
      head.style.setProperty('--result-label-width',Math.max(32,columnWidths[field.key]-30)+'px');
    };
    if(Object.hasOwn(columnWidths,field.key))setWidth(columnWidths[field.key]);
    let drag;
    grip.onpointerdown=event=>{
      if(event.button!==0)return;
      drag={x:event.clientX,width:head.getBoundingClientRect().width};
      grip.setPointerCapture(event.pointerId);
    };
    grip.onpointermove=event=>{
      if(drag && activeTable===owner)setWidth(drag.width+event.clientX-drag.x);
    };
    grip.onlostpointercapture=()=>{
      if(!drag)return;
      drag=undefined;
      if(activeTable===owner)savePersonalView();
    };
    grip.onkeydown=event=>{
      if(event.key!=='ArrowLeft' && event.key!=='ArrowRight')return;
      event.preventDefault();
      setWidth(head.getBoundingClientRect().width+(event.key==='ArrowRight' ? 16 : -16));
      savePersonalView();
    };
    return head;
  }
  function sourceRowUrl(table) {
    const url=config.rowLinks?.[table];
    if(!url)return null;
    try{
      const target=new URL(url);
      const server=new URL(sdk.options.server);
      if(target.origin!==server.origin || target.username || target.password || !target.searchParams.get('row-id'))return null;
      return target;
    }catch{return null;}
  }
  for (const [id,key] of [['sort-column','sort'],['sort-direction','direction'],['group-column','group']]) {
    element(id).onchange=()=>{
      active[key]=element(id).value;
      savePersonalView();
      updateOverview();
      renderResult();
    };
  }
  function activeResultFilters(){
    if(!activeTable || !result)return [];
    return resultFilters.flatMap(filter=>{
      const field=result.columns.find(column=>column.key===filter.field);
      if(!field || !noValue.has(filter.op) && !list(filter.value).some(value=>String(value).trim()))return [];
      return [predicate(filter,field)];
    });
  }
  function drawResultFilters(){
    const host=element('result-filter-rows');
    host.replaceChildren();
    if(!activeTable || !result)return;
    for(const [index,filter] of resultFilters.entries()){
      const row=make('div',null,{className:'result-filter-row'});
      const selected=result.columns.find(column=>column.key===filter.field);
      const column=control('Filterspalte '+(index+1),[['','Spalte wählen'],...result.columns.map(field=>[field.key,field.name])],filter.field,key=>{
        filter.field=key;
        filter.op=operators(result.columns.find(field=>field.key===key)?.type).includes('contains')?'contains':'eq';
        filter.value='';
        drawResultFilters();
        renderResult();
      });
      row.append(column);
      if(selected){
        const compare=control('Vergleich '+(index+1),operators(selected.type).map(op=>[op,labels[op]]),filter.op,op=>{
          filter.op=op;
          filter.value='';
          drawResultFilters();
          renderResult();
        });
        row.append(compare);
        if(listOps.has(filter.op)){
          const count=Array.isArray(filter.value)?filter.value.length:0;
          const choose=make('button',count?'Werte wählen ('+count+')':'Werte wählen',{type:'button'});
          choose.onclick=()=>openValues(filter,selected,()=>{drawResultFilters();renderResult();});
          row.append(choose);
        }else if(!noValue.has(filter.op)){
          const value=chooseValue(selected,filter.value,'filter');
          value.setAttribute('aria-label','Filterwert '+(index+1));
          value.oninput=()=>{filter.value=value.value;renderResult();};
          row.append(value);
        }
      }
      const remove=make('button','Entfernen',{type:'button'});
      remove.setAttribute('aria-label','Filter '+(index+1)+' entfernen');
      remove.onclick=()=>{resultFilters.splice(index,1);drawResultFilters();renderResult();};
      row.append(remove);
      host.append(row);
    }
  }
  element('result-filter-add').onclick=()=>{
    resultFilters.push({field:'',op:'eq',value:''});
    drawResultFilters();
    element('result-filter-rows').lastElementChild?.querySelector('select').focus();
  };
  element('result-filter-reset').onclick=()=>{resultFilters.length=0;drawResultFilters();renderResult();};
  function filteredRecords(){
    if(!result)return [];
    if(editing && element('changed-only').checked)
      return result.records.filter(row=>result.columns.some(field=>changes.get(editTarget(row,field))?.has(field.key)));
    const words=activeTable ? search(resultSearch.value).split(/\s+/).filter(Boolean) : [];
    const predicates=activeResultFilters();
    return result.records.filter(row=>{
      if(!predicates.every(matches=>matches(row.values)))return false;
      if(!words.length)return true;
      const visible=result.columns.map(field=>format(row.values[field.key])).join(' ');
      return words.every(word=>search(visible).includes(word));
    });
  }
  resultSearch.addEventListener('input',renderResult);
  function sortedResults(records=filteredRecords()) {
    if(!result)return [];
    function compare(a,b,key) {
      const left=a.values[key], right=b.values[key];
      if(typeof left==='number' && typeof right==='number') return left-right;
      return collator.compare(printValue(left),printValue(right));
    }
    return records.sort((a,b)=>{
      const group=active.group ? compare(a,b,active.group) ||
        printValue(a.values[active.group]).localeCompare(printValue(b.values[active.group]),'de',{sensitivity:'variant'}) : 0;
      const sort=active.sort ? compare(a,b,active.sort)*(active.direction==='desc'?-1:1) : 0;
      return (active.group===active.sort && active.direction==='desc'?-group:group) || sort;
    });
  }
  function groupName(row) {
    return row && active.group ? format(row.values[active.group]) : null;
  }
  function format(value) {
    return typeof value==='boolean' ? (value?'Ja':'Nein') : window.basisDashboardDate(printValue(value));
  }
  if(templateId){
    const b=document.createElement('button'),note=document.createElement('span');
    b.type='button';b.textContent='Seriendruck vorbereiten ↗';
    b.style.cssText='background:#33656c!important;color:white!important;border:1px solid #28565c;border-radius:6px;padding:8px 12px;cursor:pointer';
    element('result-count').after(b,note);
    let url;
    b.disabled=true;
    (async()=>{
      const hits=[];
      for(let start=0;;start+=100){
        const {data}=await sdk.listRows({tableName:'Links',start,limit:100});
        const get=(r,n)=>r[n]??r[data.metadata?.find(x=>x.name===n)?.key];
        for(const r of data.results)if(String(get(r,'Seitenname')).trim().toLowerCase()==='formularverwaltung')hits.push(get(r,'URL-Link'));
        if(data.results.length<100)break;
      }
      if(hits.length!==1)throw Error();
      url=new URL(hits[0]);if(url.protocol!=='https:'||url.username||url.password)throw Error();
      b.disabled=false;
    })().catch(()=>note.textContent='In Links wird ein eindeutiger HTTPS-Link für Formularverwaltung benötigt.');
    b.onclick=()=>{try{
      if(busy||editing||!result||activeTable?.id!==templateId)throw Error('Bitte Bearbeitung abschließen und Abfrage laden.');
      const ids=filteredRecords().filter(r=>!selectedRows.size||selectedRows.has(r.id)).map(r=>JSON.stringify([r.id,...relationsFor(active).map(x=>r.joinedIds?.[x.table]??null)]));
      if(!ids.length)throw Error('Keine Treffer.');
      const filters=resultFilters.filter(f=>result.columns.some(c=>c.key===f.field)&&(noValue.has(f.op)||list(f.value).some(v=>String(v).trim()))).map(f=>({...f,name:result.columns.find(c=>c.key===f.field).name}));
      basisSend(url.href,structuredClone({ids,filters,search:resultSearch.value,query:templateId,title:activeTable.name}),note);
    }catch(e){note.textContent=e.message}};
  }
  const changes=new Map(), renderedEditors=new Map();
  function editTarget(row,field){
    const table=field.table??source.value;
    if(field.missingMetadata){
      const raw=field.joined?row.raw?.joinedRaw:row.raw;
      if(!raw||(!Object.hasOwn(raw,field.key)&&!Object.hasOwn(raw,field.name)))return null;
    }
    const id=field.joined?row.joinedIds?.[table]:row.id;
    return id?JSON.stringify([table,id]):null;
  }
  function isSourceWritable(field){
    const table=field.table??source.value;
    return allowedSources.has(table)&&(querySources[table]?.editable||querySources[table]?.cellEditable||field.joined&&querySources[table]?.linkedEditable);
  }
  function renderEditChangeCount() {
    let fields=0;
    for(const values of changes.values())fields+=values.size;
    element('edit-change-count').textContent=changes.size+' '+(changes.size===1?'Zeile':'Zeilen')+
      ', '+fields+' '+(fields===1?'Feld':'Felder')+' geändert';
  }
  element('changed-only').onchange=renderResult;
  const tableNamesById={"CD91": "2Kp Personal", "pz9s": "Module", "jV3F": "Unterricht", "L5cV": "Planen", "Wz6W": "Kalender", "4eFo": "Korrekturanfragen", "5keO": "ARAA intern Users", "w7d5": "2.EloKaBtl 912 ARAA Users", "JUZ2": "Buchungen", "6T82": "Feinplanung", "TqY8": "Ausbildungen", "Ks47": "Anfragen_Ausbildungen", "dmG9": "Rollen", "jjie": "IT-Ausstattung", "i300": "R\u00e4ume", "osiy": "Anwesenheits\u00fcbersicht", "QhJQ": "Abwesenheiten", "48OU": "Passwoerter", "sp5I": "Ausbildungsvorlagen", "rGtw": "Token", "LN2K": "Zugriffsmatrix", "L1Ea": "Rechte_Rollen", "e83g": "Feedback", "bHNL": "Verwaltungsaufgaben", "vsB9": "Informationen", "ghYs": "Aufgaben", "UaE0": "Aufgabenrueckmeldungen", "iIT6": "Personal_Favoriten", "jQp8": "Personal_Vorlagen", "DGAJ": "SU_Buchungen", "0K6z": "SLP", "I5Ko": "begr\u00fcndende Unterlagen", "cURB": "Dienstposten", "8QPw": "Laufbahnausb", "D9ib": "Meldelisten", "jil4": "Wachplan", "3xkP": "Links", "xbYw": "Formulare", "4eQw": "KTF_komplett_BAZ", "lfbq": "Vorhaben", "DD9t": "Einschiffungslisten", "PVa8": "Hafenplanung", "cKeW": "Planungsvorlagen", "XHGQ": "KTF_Personal\u00fcbersicht", "QgRA": "Personal\u00fcbersicht_alt"};
  function linkSource(field){
    const from=physicalSource(field.table??source.value), m=field.linkInfo;
    const target=[m.other_table_id,m.table_id].map(id=>tableNamesById[id]).find(n=>n&&n!==from)??m.other_table_name??m.table_name??tableNamesById[field.linkTarget]??field.linkTarget;
    return [...allowedSources].find(n=>physicalSource(n)===target);
  }
  function linkBlock(field){
    if(field.type!=='link')return '';
    if(relationsFor(active).some(r=>r.leftKey===field.key||r.table===field.table&&r.rightKey===field.sourceKey))
      return 'Diese Spalte verbindet die Tabellen der Abfrage und ist deshalb gesperrt.';
    if(!linkSource(field))return 'Zieltabelle unbekannt oder nicht freigegeben.';
    const m=field.linkInfo;
    if(m.only_adding_new_record||m.enable_filter_row_selection||m.is_row_from_view)return 'Diese Auswahl ist in BwTable eingeschränkt.';
    return '';
  }
  async function linkOptions(field){
    const table=linkSource(field);
    if(!table||linkBlock(field))throw Error('Keine Freigabe für diese Verknüpfung.');
    requireSource(table);
    const {rows,columns,tableId}=await readRows(table);
    const m=field.linkInfo;
    if(tableId&&m.table_id&&m.other_table_id&&![m.table_id,m.other_table_id].includes(tableId))throw Error('Zieltabelle hat sich geändert.');
    const col=columns.find(c=>c.key===m.display_column_key)??columns.find(c=>c.key==='0000');
    if(!col)throw Error('Anzeigespalte der Zieltabelle fehlt.');
    const records=new Map(rows.filter(r=>r._id).map(r=>[r._id,r]));
    const opts=new Map(),fields=buildFields(table,columns);
    opts.title=col.key;
    opts.fields=[fields.get(col.key),...[...fields.values()].filter(c=>c.key!==col.key)];
    opts.value=(id,c)=>String(format(displayValue(rawValue(records.get(id),c),c,new Map()))??'');
    for(const id of records.keys())opts.set(id,opts.value(id,fields.get(col.key))||id);
    return opts;
  }
  const linkViews=new Map();

  function recordDialog(field,opts,initial,apply){

    const dialog=make('dialog'), searchBox=make('input',null,{type:'search',placeholder:'In sichtbaren Spalten suchen …'});
    dialog.style.cssText='width:min(980px,94vw);max-height:90vh;padding:20px;border:1px solid #87977a;border-radius:12px;background:white;color:#243521';
    const chosen=new Set(initial), multi=field.linkInfo.is_multiple!==false;
    const key=JSON.stringify([activeTable?.id,source.value,field.key,linkSource(field)]);
    const visible=new Set(linkViews.get(key)||[opts.title]);
    visible.add(opts.title);
    const menu=make('details'),panel=make('div'),scroll=make('div'),count=make('p');

    const summary=make('summary','Spalten');
    const find=make('input',null,{type:'search',placeholder:'Spalte suchen …'});
    find.setAttribute('aria-label','Spalten durchsuchen');
    const empty=make('span','Keine passende Spalte');
    empty.hidden=true;
    const items=[];
    const caption=()=>{summary.textContent='Spalten · '+opts.fields.filter(c=>visible.has(c.key)).length+' / '+opts.fields.length};
    caption();
    find.oninput=()=>{
      const q=find.value.trim().toLocaleLowerCase('de');
      for(const [label,name] of items){label.hidden=!name.toLocaleLowerCase('de').includes(q);label.style.display=label.hidden?'none':'flex';}
      empty.hidden=items.some(([label])=>!label.hidden);
    };
    find.style.cssText='display:block;width:100%;box-sizing:border-box;margin:12px 0 8px;padding:8px 11px;background:white;border:1px solid #b6c4ae;border-radius:7px;font:inherit';
    panel.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:7px;max-height:24vh;overflow:auto;padding:3px';
    menu.style.cssText='margin-bottom:12px';
    summary.style.cssText='background:#eff4eb;color:#35502f;font-weight:600;cursor:pointer;width:fit-content;font-size:.82rem;padding:3px 8px;border:1px solid #87977a;border-radius:5px';
    menu.append(summary,find,panel,empty);
    scroll.style.cssText='overflow:auto;max-height:48vh;margin:12px 0';
    for(const c of opts.fields){
      const label=make('label'),check=make('input',null,{type:'checkbox',checked:visible.has(c.key),disabled:c.key===opts.title});
      check.style.cssText='flex:none;width:16px;height:16px;margin:0;accent-color:#496640';
      const paint=()=>{label.style.cssText='display:flex;align-items:center;gap:9px;min-width:0;padding:9px 11px;border-radius:8px;font-size:.88rem;line-height:1.3;overflow-wrap:anywhere;cursor:'+(check.disabled?'default':'pointer')+';border:1px solid '+(check.checked?'#a1b998;background:#eaf3e6;color:#304e29':'#dce2d8;background:#fafbf9;color:#384135')};
      paint();items.push([label,c.name]);
      check.onchange=()=>{paint();if(check.checked)visible.add(c.key);else visible.delete(c.key);caption();linkViews.set(key,[...visible]);savePersonalView();draw()};
      label.append(check,make('span',c.name));if(check.disabled)label.append(make('small','Fest'));
      panel.append(label);
    }
    function draw(){
      const cols=opts.fields.filter(c=>visible.has(c.key)).sort((a,b)=>Number(b.key===opts.title)-Number(a.key===opts.title)),table=make('table'),header=table.createTHead().insertRow(),body=table.createTBody();
      table.style.cssText='width:100%;border-collapse:collapse;table-layout:auto';
      for(const name of [...(apply?['Auswahl']:[]),...cols.map(c=>c.name)]){
        const h=make('th',name);h.style.cssText='position:sticky;top:0;background:#334831;color:white;text-align:left;padding:9px';header.append(h)
      }
      const term=searchBox.value.trim().toLocaleLowerCase('de');
      for(const id of [...chosen,...(apply?[...opts.keys()].filter(k=>!chosen.has(k)):[])]){
        if(!opts.has(id))continue;
        const values=cols.map(c=>opts.value(id,c));
        if(!chosen.has(id)&&term&&!values.join(' ').toLocaleLowerCase('de').includes(term))continue;
        const tr=body.insertRow();
        if(apply){
          const x=make('input',null,{type:multi?'checkbox':'radio',name:'link-choice',checked:chosen.has(id)});
          x.setAttribute('aria-label',opts.get(id));x.style.width='auto';
          x.onchange=()=>{if(!multi)chosen.clear();if(x.checked)chosen.add(id);else chosen.delete(id);draw()};
          tr.insertCell().append(x);
        }
        for(const v of values){const td=tr.insertCell();td.textContent=v||'–';td.style.cssText='padding:9px;min-width:9rem;white-space:normal;overflow-wrap:anywhere;border-bottom:1px solid #dfe6dc;background:'+(chosen.has(id)?'#edf5e9':'white')}
      }
      count.textContent=apply?chosen.size+' ausgewählt · '+body.rows.length+' angezeigt':body.rows.length+' von '+chosen.size+' verknüpften Datensätzen lesbar';
      scroll.replaceChildren(table);
    }
    function action(text,fn){const b=make('button',text,{type:'button'});b.onclick=fn;dialog.append(b)}
    dialog.append(make('h3',field.name+' · '+linkSource(field)),menu);
    if(apply){dialog.append(searchBox);searchBox.oninput=draw}
    dialog.append(count,scroll);
    if(apply)action('Auswahl leeren',()=>{chosen.clear();draw()});
    action(apply?'Abbrechen':'Schließen',()=>dialog.close());
    if(apply)action('Übernehmen',()=>{apply([...chosen]);dialog.close()});
    dialog.onclose=()=>dialog.remove();draw();document.body.append(dialog);dialog.showModal();
    if(apply)searchBox.focus();
  }
  function linkControl(field,initial,row){
    const box=make('div'), label=make('button','',{type:'button'});
    let selected=initial.slice(),names=new Map();
    const before=linkIds(rawValue(row.raw,field)), shown=linkLabels(rawValue(row.raw,field));
    before.forEach((v,i)=>names.set(v,shown[i]??v));
    function paint(){label.textContent=selected.map(id=>names.get(id)||id).join(', ')||'Verknüpfung wählen'}
    Object.defineProperty(box,'value',{get:()=>selected.slice(),set:v=>{selected=v.slice();paint()}});
    paint();box.append(label);
    label.onclick=async()=>{
      label.disabled=true;
      try{
        const opts=await linkOptions(field);
        if(!box.isConnected)return;
        for(const [id,n] of opts)names.set(id,n);
        if(selected.some(id=>!opts.has(id)))throw Error('Nicht alle bestehenden Verknüpfungen sind lesbar. Keine Änderung möglich.');
        recordDialog(field,opts,selected,ids=>{box.value=ids;box.oninput()});
      }catch(e){alert(e.message)}finally{label.disabled=false}
    };
    return box
  }
  async function writeLinks(table,rowId,field,now,next){
    const opts=await linkOptions(field);
    if([...now,...next].some(id=>!opts.has(id))||field.linkInfo.is_multiple===false&&next.length>1)throw Error('Verknüpfung nicht mehr verfügbar.');
    const change=async(method,otherRowId)=>checked(await sdk[method]({tableName:physicalSource(table),rowId,linkColumnName:field.originalName??field.name,otherRowId}));
    const added=next.filter(id=>!now.includes(id)),removed=now.filter(id=>!next.includes(id)),undo=[];
    const step=async(method,ids,reverse)=>{for(const id of ids){await change(method,id);undo.push(()=>change(reverse,id))}};
    try{
      if(field.linkInfo.is_multiple===false)await step('deleteLink',removed,'addLink');
      await step('addLink',added,'deleteLink');
      if(field.linkInfo.is_multiple!==false)await step('deleteLink',removed,'addLink')
    }catch(e){
      let failed=false;for(const revert of undo.reverse())try{await revert()}catch{failed=true}
      throw Error((failed?'Teiländerung möglich. Bitte Verknüpfung prüfen. ':'Verknüpfung nicht gespeichert. ')+e.message)
    }
  }
  function editValue(row,field) {
    if(field.type==="link")return linkIds(rawValue(row.raw,field));
    const raw=rawValue(row.raw,field);
    const choice=item=>field.options.find(option=>String(option.id)===String(item?.id ?? item))?.name ?? item?.name ?? item;
    if(field.type==='single-select') return choice(raw) ?? '';
    if(field.type==='multiple-select') return list(raw).map(choice);
    if(field.type==='checkbox') return row.values[field.key];
    return raw ?? '';
  }
  const equal=(a,b)=>Array.isArray(a) && Array.isArray(b) ?
    JSON.stringify([...a].sort())===JSON.stringify([...b].sort()) : a===b;
  function baseEditable(field){
    return !!field&&isSourceWritable(field)&&(allowedEdits.has(field.type)||field.type==='link'&&!linkBlock(field))&&!field.readonly&&
      (!['single-select','multiple-select'].includes(field.type)||field.options.length);
  }
  function linkedRoleIds(row){
    const ids=new Set(templateLinkIds(row?.roleLinks));
    if(row)for(const role of access.assignedRoles??[])if(templateIds([role]).has(row.id))ids.add(role._id);
    return [...ids];
  }
  function updateActiveEditKeys(){
    activeEditKeys=activeTable
      ?editKeys(activePolicy,linkedRoleIds(activeTable),templateAccess.templateRoleIds,new Set(active.columns??chosen().map(c=>c.key)),has('personal-bearbeiten'))
      :new Set();
  }
  function mayEditField(field){
    if(!baseEditable(field)||!has('personal-bearbeiten'))return false;
    return admin||(activeTable?activeEditKeys.has(field.key):!templateId);
  }
  function editable(field){
    return mayEditField(field);
  }
  function editor(row,field,cell) {
    const target=editTarget(row,field);
    const previous=changes.get(target)?.get(field.key);
    const loaded=editValue(row,field);
    const before=previous?.before ?? loaded;
    const input=field.type==='link'?linkControl(field,previous?.value??loaded,row):chooseValue(field,previous?.value ?? loaded,'edit');
    input.setAttribute('aria-label',field.name+' · '+format(row.values[field.key]));
    const read=()=>{
      if(field.type==='checkbox') return input.checked;
      if(field.type==='multiple-select') return [...input.selectedOptions].map(option=>option.value);
      if(field.type==='number' && input.value!=='') return input.valueAsNumber;
      return input.value;
    };
    input.oninput=()=>{
      const values=changes.get(target) ?? new Map();
      const value=read();
      if(equal(value,before)) values.delete(field.key);
      else values.set(field.key,{before,value});
      if(values.size)changes.set(target,values);
      else changes.delete(target);
      for(const peer of controls){
        if(peer.input!==input){
          if(field.type==='checkbox')peer.input.checked=value;
          else if(field.type==='multiple-select')for(const option of peer.input.options)option.selected=value.includes(option.value);
          else peer.input.value=value;
        }
        peer.cell.classList.toggle('changed',values.has(field.key));
      }
      renderEditChangeCount();
      if(!values.size && element('changed-only').checked){
        renderResult();
        element('changed-only').focus();
      }
    };
    const key=editDifferenceKey(target,field.key), controls=renderedEditors.get(key)??[];
    controls.push({cell,input});
    renderedEditors.set(key,controls);
    cell.classList.toggle('changed',!!previous);
    return input;
  }
  function renderDataStatus() {
    const label=element('result-data-status'), time=element('result-data-time');
    label.hidden=!result?.loadedAt;
    if(label.hidden)return;
    time.dateTime=result.loadedAt.toISOString();
    time.textContent=snapshotClock.format(result.loadedAt)+' Uhr';
    element('result-data-refresh').hidden=!result.refreshing;
  }
  const resultTable=element('result-table');
  function showCell(value){
    const box=document.createElement('dialog');
    box.className='basis-full';
    box.setAttribute('aria-label','Vollständiger Zellinhalt');
    const close=document.createElement('button');
    close.type='button';close.textContent='Schließen';
    close.onclick=()=>box.close();
    box.append(close,document.createElement('hr'),document.createTextNode(value.textContent));
    box.onclose=()=>box.remove();
    resultTable.parentElement.append(box);box.showModal();
  }
  for(const event of ['mouseover','click','keydown']){
    resultTable.addEventListener(event,e=>{
      const v=e.target.closest('.basis-value');
      if(!v)return;
      if(v.scrollWidth<=v.clientWidth){v.removeAttribute('title');return;}
      v.title=v.textContent;
      if(event==='click'||(event==='keydown'&&e.key==='Enter')){e.preventDefault();showCell(v);}
    });
  }
  const clipped=new ResizeObserver(entries=>{
    for(const {target:v} of entries){
      const cut=v.scrollWidth>v.clientWidth;
      v.classList.toggle('cut',cut);
      if(cut){v.tabIndex=0;v.setAttribute('role','button');}
      else{v.removeAttribute('tabindex');v.removeAttribute('role');}
    }
  });
  new MutationObserver(()=>{
    clipped.disconnect();
    resultTable.querySelectorAll('.basis-value').forEach(v=>clipped.observe(v));
  }).observe(resultTable,{childList:true,subtree:true});
  const resultScroller=resultTable.parentElement;
  const scrollbars=['oben','unten'].map(position=>{
    const bar=make('div',null,{className:'result-horizontal-scroll result-horizontal-scroll-'+position,tabIndex:0,hidden:true});
    bar.setAttribute('role','region');
    bar.setAttribute('aria-label','Abfrage horizontal verschieben · '+position);
    bar.append(make('div'));
    bar.onscroll=()=>{
      if(!bar.hidden && resultScroller.scrollLeft!==bar.scrollLeft)resultScroller.scrollLeft=bar.scrollLeft;
    };
    return bar;
  });
  resultScroller.before(scrollbars[0]);
  resultScroller.after(scrollbars[1]);
  function syncScrollbars(){
    const visible=resultScroller.clientWidth>0 && resultScroller.scrollWidth>resultScroller.clientWidth;
    for(const bar of scrollbars){
      bar.hidden=!visible;
      if(!visible)continue;
      bar.firstElementChild.style.width=(resultScroller.scrollWidth-resultScroller.clientWidth+bar.clientWidth)+'px';
      if(bar.scrollLeft!==resultScroller.scrollLeft)bar.scrollLeft=resultScroller.scrollLeft;
    }
  }
  resultScroller.addEventListener('scroll',syncScrollbars,{passive:true});
  const resultResize=new ResizeObserver(syncScrollbars);
  resultResize.observe(resultScroller);
  resultResize.observe(resultTable);

  const selectedRows=new Set();
  const resultElement=element('result-table');
  const resultWrapper=resultElement.parentElement;
  const rowToolbars=[make('div'),make('div')];
  const hideFormulas=make('input',null,{type:'checkbox'});
  const formulaToggle=make('label');
  formulaToggle.append(hideFormulas,' Formelspalten ausblenden');
  hideFormulas.onchange=renderResult;
  resultWrapper.before(formulaToggle);
  resultWrapper.before(rowToolbars[0]);
  resultWrapper.after(rowToolbars[1]);
  function mayChangeRows(action,owner=activeTable){
    if(!owner||!allowedSources.has(source.value)||!mayOpenTemplate(owner))return false;
    if(querySources[source.value]?.editable!==true)return false;
    if(admin)return true;
    const linked=new Set(linkedRoleIds(owner));
    return activePolicy.some(entry=>entry?.[action]===true&&
      templateAccess.templateRoleIds.has(entry.role)&&linked.has(entry.role));
  }
  function updateRowToolbars(records){
    const visibleIds=new Set(records.map(row=>row.id));
    for(const id of selectedRows)if(!visibleIds.has(id))selectedRows.delete(id);
    for(const toolbar of rowToolbars){
      toolbar.className='toolbar query-row-actions';
      toolbar.replaceChildren();
      for(const [action,symbol,label,handler] of [
        ['add','+','Eintrag hinzufügen',addResultRow],
        ['delete','−','Ausgewählte Einträge löschen',removeResultRows]
      ]){
        if(!result||!mayChangeRows(action))continue;
        const button=make('button',symbol,{type:'button',title:label,disabled:busy||editing||(action==='delete'&&!selectedRows.size)});
        button.setAttribute('aria-label',label);
        button.onclick=handler;
        toolbar.append(button);
      }
      toolbar.hidden=!toolbar.childElementCount;
    }
  }
  async function changeRows(action,owner,table,apply){
    const status=element('message');
    setBusy(true);
    updateRowToolbars(filteredRecords());
    try{
      const latest=await checkTemplateVersion(owner);
      if(activeTable!==owner||source.value!==table||!mayChangeRows(action,latest))throw Error('Die Aktion ist nicht mehr freigegeben.');
      await apply(await snapshot(table));
      status.textContent=action==='add'?'Eintrag angelegt.':'Ausgewählte Einträge gelöscht.';
      const feedback=status.textContent;
      selectedRows.clear();
      setBusy(false);
      await openTable(latest,{keepSearch:true,force:true});
      if(!status.textContent)status.textContent=feedback;
    }catch(error){status.textContent=error.message;}
    finally{setBusy(false);updateRowToolbars(filteredRecords());}
  }
  function addResultRow(){
    if(busy||editing||!result||!mayChangeRows('add'))return;
    const owner=activeTable,table=source.value, dialog=make('dialog');
    const form=make('form');
    dialog.setAttribute('aria-label','Eintrag hinzufügen');
    form.append(make('h2','Eintrag hinzufügen'));
    const controls=new Map();
    for(const field of result.columns.filter(field=>field.type!=='link'&&!field.joined&&baseEditable(field))){
      const label=make('label',field.name);
      const input=chooseValue(field,'','edit');
      label.append(input);
      controls.set(field.key,input);
      form.append(label);
    }
    const save=make('button','Hinzufügen',{type:'submit'});
    let portProject;
    if(table==='Hafenplanung'&&allowedSources.has('Vorhaben')){
      portProject=make('select');
      const info=make('p','Vorhaben werden geladen …');
      const label=make('label','Vorhaben');
      label.append(portProject);form.append(label,info);
      save.disabled=true;
      void requestSourceSnapshot('Vorhaben',true).then(data=>{
        const title=[...data.fields.values()].find(field=>field.name==='Bezeichnung');
        const choices=data.records.map(row=>[row.id,title?format(row.values[title.key]):row.id]);
        options(portProject,[['','Vorhaben wählen'],...choices]);
        portProject.required=true;
        info.textContent='';
      }).catch(error=>{info.textContent=error.message;})
        .finally(()=>{save.disabled=false;});
    }
    const cancel=make('button','Abbrechen',{type:'button'});
    cancel.onclick=()=>dialog.close();
    if(!controls.size)form.append(make('p','Keine der angezeigten Spalten kann beim Anlegen befüllt werden.'));
    form.append(save,cancel);
    form.onsubmit=event=>{
      event.preventDefault();
      if(busy||editing||activeTable!==owner||save.disabled)return;
      dialog.close();
      void changeRows('add',owner,table,async latest=>{
        const rowData={};
        for(const [key,input] of controls){
          const field=latest.fields.get(key);
          if(!baseEditable(field))throw Error('Eine Spalte ist nicht mehr bearbeitbar. Bitte lade die Abfrage neu.');
          if(field.type==='checkbox')rowData[field.name]=input.checked;
          else if(field.type==='multiple-select')rowData[field.name]=[...input.selectedOptions].map(option=>option.value);
          else if(input.value!=='')rowData[field.name]=field.type==='number'?input.valueAsNumber:input.value;
        }
        const projectId=portProject?.value;
        const created=checked(await sdk.addRow({tableName:physicalSource(table),rowData}));
        if(projectId){
          const rowId=created?.row?._id;
          if(!rowId)throw Error('BwTable hat den neuen Hafenaufenthalt ohne Datensatz-ID zurückgegeben. Prüfe die Tabelle vor einem erneuten Versuch.');
          try{
            checked(await sdk.addLink({tableName:physicalSource(table),rowId,linkColumnName:'Vorhaben',otherRowId:projectId}));
          }catch(error){
            try{checked(await sdk.deleteRow({tableName:physicalSource(table),rowId}));}
            catch{throw Error('Die Verknüpfung ist fehlgeschlagen und der neue Hafenaufenthalt blieb bestehen. Prüfe die Tabelle.');}
            throw error;
          }
        }
      });
    };
    dialog.append(form);
    resultWrapper.after(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
  }
  function removeResultRows(){
    if(busy||editing||!mayChangeRows('delete')||!selectedRows.size)return;
    const owner=activeTable,table=source.value,ids=[...selectedRows];
    if(!window.confirm(ids.length+' ausgewählte Einträge aus „'+table+'“ endgültig löschen?'))return;
    void changeRows('delete',owner,table,async latest=>{
      const data=await freshJoinedData(table,latest);
      const query=compile(active.nodes,data.fields,conditionWithVariable);
      const matching=new Set(data.records.filter(row=>query.evaluate(row.values,row.raw)).map(row=>row.id));
      if(ids.some(id=>!matching.has(id)))throw Error('Mindestens ein Eintrag hat sich geändert. Bitte lade die Abfrage neu.');
      checked(await sdk.batchDeleteRows({tableName:physicalSource(table),rowsIds:ids}));
    });
  }
  const editHint=make('p',null,{className:'hint',hidden:true});
  element('edit-actions').before(editHint);
  function editReason(cols){
    if(!has('personal-bearbeiten'))return 'Deiner Rolle fehlt „Arbeitsbereich bearbeiten“.';
    const granted=cols.filter(c=>admin||activeEditKeys.has(c.key));
    if(!granted.length)return 'Für deine Rolle ist keine Ausgabespalte zum Bearbeiten freigegeben.';
    if(granted.every(c=>c.missingMetadata))return 'BwTable liefert keine Spalteninformationen. Bitte aktualisieren.';
    if(granted.every(c=>!isSourceWritable(c)))return 'Für diese Datenquelle ist keine Bearbeitung freigegeben.';
    const links=granted.filter(c=>c.type==='link').map(linkBlock).filter(Boolean);
    return links[0]||'Die freigegebenen Spalten sind berechnet, schreibgeschützt oder haben keinen unterstützten Eingabetyp.';
  }
  function renderResult() {
    const table=element('result-table');
    table.replaceChildren();
    renderedEditors.clear();
    element('template-edit-tab').hidden=!!templateId || !activeTable || !result || !has('personal-vorlagen-aktualisieren');
    table.hidden=!result;
    formulaToggle.hidden=!result?.columns.some(field=>field.calculated);
    const visibleFields=result?.columns.filter(field=>
      (!hideFormulas.checked||!field.calculated)&&!hiddenResultColumns.has(field.key))??[];
    const hiddenControls=element('hidden-column-options');
    if(result){
      const labelFor=field=>(field.joined?tableTitle(field.table)+' · ':'')+(field.originalName??field.name);
      hiddenControls.replaceChildren(...result.columns.map(field=>{
        const label=make('label'), box=make('input',null,{type:'checkbox',checked:hiddenResultColumns.has(field.key)});
        box.dataset.columnKey=field.key;
        box.onchange=()=>{
          if(box.checked)hiddenResultColumns.add(field.key);
          else hiddenResultColumns.delete(field.key);
          savePersonalView();
          renderResult();
          [...hiddenControls.querySelectorAll('input')].find(input=>input.dataset.columnKey===field.key)?.focus();
        };
        label.append(box,labelFor(field));return label;
      }));
    }else hiddenControls.replaceChildren();
    element('ordering').hidden=!result;
    element('reset-personal-view').hidden=!activeTable || !result;
    element('personal-result-search-label').hidden=!activeTable || !result;
    filtersPanel.hidden=!activeTable || !result;
    const records=filteredRecords();
    updateRowToolbars(records);
    const visibleCount=records.length;
    const filterCount=activeResultFilters().length;
    element('result-filter-count').textContent=filterCount?'('+filterCount+' aktiv)':'';
    element('result-count').textContent=result ? visibleCount+' Treffer' : '';
    renderDataStatus();
    element('exports').hidden=!has('personal-export');
    const canEdit=result?.columns.some(editable);
    editHint.hidden=!result||editing||!activeTable||!!canEdit;
    if(!editHint.hidden)editHint.textContent='Nur Ansicht · '+editReason(result.columns);
    element('edit-actions').hidden=!result || (!editing&&!canEdit);
    element('edit').hidden=editing || !result?.columns.some(editable);
    element('save-edits').hidden=!editing;
    element('cancel-edits').hidden=!editing;
    element('changed-only-control').hidden=element('edit-change-count').hidden=!editing;
    renderEditChangeCount();
    for(const button of element('exports').querySelectorAll('button')) button.disabled=!result || editing;
    if(!result){syncScrollbars();return;}
    const columns=result.columns.map(field=>[field.key,field.name]);
    options(element('sort-column'),[['','Keine Sortierung'],...columns],active.sort);
    options(element('group-column'),[['','Keine Gruppierung'],...columns],active.group);
    element('sort-direction').value=active.direction;
    element('sort-direction').disabled=!active.sort;
    const nativeUrl=editing ? null : sourceRowUrl(source.value);
    const head=table.createTHead().insertRow();
    const selectable=mayChangeRows('delete');
    if(selectable){
      const selection=make('th',null,{scope:'col',className:'result-selection'});
      selection.setAttribute('aria-label','Zeilenauswahl');
      head.append(selection);
    }
    visibleFields.forEach((field,i)=>head.append(resultColumnHeader(field,i)));
    if(nativeUrl)head.append(make('th','Original',{scope:'col',className:'original-row-link'}));
    const body=table.createTBody();
    let previous;
    if(!visibleCount||!visibleFields.length){
      const empty=body.insertRow().insertCell();
      empty.colSpan=head.children.length;
      empty.textContent=!visibleFields.length?'Alle Ausgabespalten sind ausgeblendet.':editing && element('changed-only').checked ? 'Keine offenen Änderungen.' : 'Keine Treffer.';
    }
    for(const row of visibleFields.length?sortedResults(records):[]) {
      const group=groupName(row);
      if(active.group && group!==previous) {
        const heading=make('th',group || 'Ohne Wert',{colSpan:head.children.length});
        heading.className='result-group';
        body.insertRow().append(heading);
        previous=group;
      }
      const line=body.insertRow();
      if(selectable){
        const checkbox=make('input',null,{type:'checkbox',checked:selectedRows.has(row.id),disabled:editing});
        checkbox.dataset.recordChoice=row.id;
        checkbox.setAttribute('aria-label','Zeile auswählen · '+format(row.values[result.columns[0]?.key]));
        checkbox.onchange=()=>{
          if(checkbox.checked)selectedRows.add(row.id);
          else selectedRows.delete(row.id);
          for(const input of table.querySelectorAll('input[data-record-choice]'))
            if(input.dataset.recordChoice===row.id)input.checked=checkbox.checked;
          updateRowToolbars(records);
        };
        const selection=line.insertCell();selection.className='result-selection';selection.append(checkbox);
      }
      for(const field of visibleFields) {
        const cell=line.insertCell();
        if(field.type==='link')cell.classList.add('basis-link-cell');
        if(editing && editable(field)&&editTarget(row,field)) cell.append(editor(row,field,cell));
        else {
          const value=make('span',format(row.values[field.key]),{className:'basis-value'});
          value.style.setProperty('--limit','var(--basis-col-'+visibleFields.indexOf(field)+',420px)');
          cell.append(value);
          if(field.type==='link'&&!linkBlock(field)){
            const linked=linkIds(rawValue(row.raw,field));
            if(linked.length){
              const view=make('button','Details',{type:'button'});
              view.onclick=async()=>{view.disabled=true;try{
                const opts=await linkOptions(field);
                if(view.isConnected)recordDialog(field,opts,linked,null);
              }catch(e){alert(e.message)}finally{view.disabled=false}};
              cell.append(' ',view);
            }
          }
          if(field.type==='link'&&linkBlock(field)){
           const hint=make('button','ⓘ',{className:'basis-link-info',type:'button',title:linkBlock(field)});hint.onclick=()=>alert(hint.title);cell.append(hint)
          }
        }
      }
      if(nativeUrl){
        nativeUrl.searchParams.set('row-id',row.id);
        line.insertCell().append(make('a','Öffnen',{href:nativeUrl.href,target:'_blank',rel:'noopener noreferrer',className:'original-row-link'}));
      }
    }
    syncScrollbars();
  }
  function toggleEdit(value) {
    editing=value;
    element('changed-only').checked=false;
    element('workspace').open=false;
    const details=element('workspace');
    details.querySelector('summary').setAttribute('aria-disabled',String(value));
    setBusy(false);
    renderResult();
  }
  element('workspace').querySelector('summary').onclick=event=>{
    if(editing)event.preventDefault();
  };
  element('edit').onclick=()=>{
    if(!result || !result.columns.some(editable)) return;
    ++generation;
    element('message').textContent='';
    result.refreshing=false;
    element('export-message').textContent='';
    toggleEdit(true);
  };
  element('cancel-edits').onclick=()=>{
    if(changes.size && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return;
    changes.clear();
    toggleEdit(false);
    if(activeTable)void refreshOpenTable();
  };
  function editDifferenceKey(id,key) {
    return JSON.stringify([id,key]);
  }
  function currentEditTargets(data){
    const current=new Map();
    for(const row of data.records)for(const field of data.fields.values()){
      if(!changes.size)break;
      const key=editTarget(row,field);
      if(changes.get(key)?.has(field.key)){
        if(!current.has(key))current.set(key,new Map());
        current.get(key).set(field.key,{row,field});
      }
    }
    return current;
  }
  function collectEditDifferences(current) {
    const differences=[];
    for(const [target,values] of changes){
      const [table,id]=JSON.parse(target);
      for(const [key,draft] of values){
        const matched=current.get(target)?.get(key);
        if(!matched||!editable(matched.field))continue;
        const {row,field}=matched;
        const now=editValue(row,field);
        if(equal(draft.before,now)||equal(draft.value,now))continue;
        differences.push({
          key:editDifferenceKey(target,key),label:tableTitle(table)+' · '+id,field:field.originalName??field.name,
          before:draft.before,now,proposed:draft.value,conflict:true
        });
      }
    }
    return differences;
  }
  function askAboutEditDifferences(differences) {
    const dialog=element('edit-conflict-dialog');
    const hasConflicts=differences.some(item=>item.conflict);
    element('edit-conflict-summary').textContent=hasConflicts ?
      'Einige deiner Eingaben würden inzwischen geänderte Werte ersetzen.' :
      'Seit dem Laden haben sich Daten geändert. Deine Eingaben können gespeichert werden, ohne diese Änderungen zu überschreiben.';
    element('edit-conflict-keep').textContent=hasConflicts ? 'BwTable-Werte behalten' : 'Meine Änderungen speichern';
    element('edit-conflict-overwrite').hidden=!hasConflicts;
    const display=value=>value==null || value==='' || Array.isArray(value) && !value.length ? '–' : format(value);
    const body=element('edit-conflict-rows');
    body.replaceChildren(...differences.map(item=>{
      const row=make('tr');
      row.append(...[
        item.label,item.field,display(item.before),display(item.now),display(item.proposed),
        item.conflict ? 'Konflikt' : 'Wird nicht überschrieben'
      ].map(value=>make('td',value)));
      return row;
    }));
    dialog.returnValue='cancel';
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true});
      dialog.showModal();
    });
  }
  element('save-edits').onclick=async()=>{
    if(busy || !editing || !has('personal-bearbeiten') || !allowedSources.has(source.value)) return;
    if(!changes.size) {
      toggleEdit(false);
      if(activeTable)void refreshOpenTable();
      return;
    }
    const invalid=element('result-table').querySelector(':invalid');
    if(invalid){invalid.reportValidity();return;}
    const table=source.value;
    const status=element('export-message');
    setBusy(true);
    status.textContent='Daten werden vor dem Speichern geprüft …';
    let saved=0, failed=0, firstError='', kept=0;
    try {
      if(templateId&&!activeTable)throw Error('Für diese Vorlage ist keine Bearbeitung freigegeben.');
      let current;
      const decisions=new Map();
      for(;;){
        const latest=await freshJoinedData(table);
        current=currentEditTargets(latest);
        const pending=collectEditDifferences(current).filter(item=>{
          const decision=decisions.get(item.key);
          return !decision || !equal(decision.now,item.now) || decision.conflict!==item.conflict;
        });
        if(!pending.length)break;
        const answer=await askAboutEditDifferences(pending);
        if(answer!=='overwrite' && answer!=='keep'){
          status.textContent='Speichern abgebrochen. Deine Eingaben bleiben im Entwurf.';
          return;
        }
        for(const item of pending)decisions.set(item.key,{
          now:item.now,conflict:item.conflict,overwrite:answer==='overwrite'
        });
      }
      status.textContent='Änderungen werden gespeichert …';
      if(activeTable){
        activeTable=await checkTemplateVersion(activeTable);
        updateActiveEditKeys();
      }
      for(const [target,values] of changes) {
        try {
          const [targetTable,id]=JSON.parse(target);
          const targetFields=current.get(target);
          if(!targetFields)throw Error('Eine verknüpfte Zeile ist nicht mehr erreichbar.');
          const updates={};
          let keepForRow=0;
          for(const [key,draft] of values) {
            const {field,row}=targetFields.get(key)??{};
            if(!field || !editable(field))throw Error('Ein Feld ist nicht mehr bearbeitbar.');
            const now=editValue(row,field);
            if(equal(now,draft.value)) continue;
            if(!equal(now,draft.before)){
              const decision=decisions.get(editDifferenceKey(target,key));
              if(!decision?.conflict || !equal(now,decision.now))throw Error('„'+field.name+'“ wurde inzwischen geändert.');
              if(!decision.overwrite){keepForRow++;continue;}
            }
            if(field.type==='link'){await writeLinks(targetTable,id,field,now,draft.value);saved++;continue}
            updates[field.originalName??field.name]=draft.value==='' && ['date','number','single-select'].includes(field.type) ? null : draft.value;
          }
          if(Object.keys(updates).length){
            checked(await sdk.updateRow({tableName:physicalSource(targetTable),rowId:id,rowData:updates}));
            saved++;
          }
          changes.delete(target);
          kept+=keepForRow;
        } catch(error) {
          failed++;
          firstError ||= error.message;
        }
      }
      if(!failed) {
        toggleEdit(false);
        await loadSource({execute:true});
      }else{
        await loadSource({execute:true});
      }
      status.textContent=saved+(saved===1?' Zeile gespeichert.':' Zeilen gespeichert.')+
        (kept?' Aktuelle BwTable-Werte in '+kept+(kept===1?' Feld beibehalten.':' Feldern beibehalten.'):'')+
        (failed?' '+failed+' offen. '+firstError:'');
    } catch(error) {
      status.textContent=saved+(saved===1?' Zeile gespeichert. ':' Zeilen gespeichert. ')+error.message;
    } finally {setBusy(false);}
  };
  function exportRows() {
    const rows=[result.columns.map(field=>field.name)];
    let previous;
    for(const row of sortedResults()){
      const group=groupName(row);
      if(active.group && group!==previous) {
        rows.push([group || 'Ohne Wert',...Array(result.columns.length-1).fill('')]);
        previous=group;
      }
      rows.push(result.columns.map(field=>typeof row.values[field.key]==='boolean'?(row.values[field.key]?'Ja':'Nein'):printValue(row.values[field.key])));
    }
    return rows;
  }
  element('exports').onclick=async event=>{
    const method=event.target.dataset.export;
    if(!method || !result || editing || !has('personal-export'))return;
    const status=element('export-message');
    try {
      if(method==='print') {window.print();return;}
      if(method==='copy') {
        const tsv=exportRows().map(row=>row.map(value=>{
          const clean=String(value).replace(/[\r\n\t]/g,' ');
          return /^\s*[=+\-@]/.test(clean) ? "'"+clean : clean;
        }).join('\t')).join('\n');
        await navigator.clipboard.writeText(tsv);
        status.textContent='Ergebnis in die Zwischenablage kopiert.';
        return;
      }
      const url=URL.createObjectURL(bwRosterWorkbook(exportRows()));
      const link=make('a',null,{href:url,download:'Personal-Abfrage.xlsx'});
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
      status.textContent='Excel-Datei erstellt.';
    } catch(error) { status.textContent=error.message; }
  };

  function decodeTemplate(payload) {
    const sourceName=payload?.source==='Personalübersicht'?'Personalübersicht_alt':payload?.source;
    if(!payload || ![1,2,3].includes(payload.version) || !Object.hasOwn(querySources,sourceName) || !Array.isArray(payload.nodes) ||
      payload.nodes.length<2 || payload.nodes.length>32) throw Error('Das Vorlagenformat ist ungültig.');
    requireSource(sourceName);
    const nodes=new Map();
    for(const data of payload.nodes) {
      if(!data || typeof data.id!=='string' || !/^(?:start|output|node-[0-9a-f-]{36})$/.test(data.id) ||
        nodes.has(data.id) || !Object.hasOwn(inputs,data.kind) ||
        (['start','output'].includes(data.kind) ? data.id!==data.kind : ['start','output'].includes(data.id)) ||
        !Array.isArray(data.inputs) || !allowedInputCount(data.kind,data.inputs.length)) throw Error('Die Vorlage enthält ungültige Karten.');
      nodes.set(data.id,{
        id:data.id, kind:data.kind, x:Math.min(8000,Math.max(14,Number(data.x)||14)),
        y:Math.min(8000,Math.max(14,Number(data.y)||14)), inputs:[...data.inputs],
        field:String(data.field ?? ''), op:String(data.op ?? 'eq'),
        value:Array.isArray(data.value)?data.value.filter(value=>typeof value==='string'):String(data.value ?? ''),
        variable:Object.hasOwn(variablesById,data.variable)?data.variable:undefined,
        relations:data.kind==='start'?permittedRelations(data,sourceName):undefined,
        unit:data.kind==='start' && typeof data.unit==='string'?data.unit:'',
        collapsed:data.collapsed===true,
        negated:multiGate(data.kind)?data.inputs.map((_,index)=>data.negated?.[index]===true):[]
      });
    }
    if(!nodes.has('start') || !nodes.has('output') || [...nodes.values()].some(node=>
      node.inputs.some(input=>input!==null && (input==='output' || !nodes.has(input))))) throw Error('Die Vorlage enthält ungültige Verbindungen.');
    const columns=Array.isArray(payload.columns) ? [...new Set(payload.columns.filter(key=>typeof key==='string'))] : null;
    return {sourceName,policy:Array.isArray(payload.roleAccess)?payload.roleAccess:[],draft:{nodes,columns,sort:String(payload.sort ?? ''),group:String(payload.group ?? ''),
      direction:payload.direction==='desc'?'desc':'asc'}};
  }

  function renderTableTabs(){
    const marked=templateRows.filter(row=>row.asTable);
    tableTabs.replaceChildren(...marked.map(row=>{
      const control=make('button',row.tableTitle || row.name,{type:'button',disabled:busy || editing});
      if(activeTable?.id===row.id)control.setAttribute('aria-current','page');
      control.addEventListener('click',()=>void openTable(row));
      control.dataset.template=row.id;
      const tab=make('span',null,{className:'personal-tab-with-star'});
      tab.append(control);
      return tab;
    }));
    if(activeTable)element('personal-query-tab').removeAttribute('aria-current');
    else element('personal-query-tab').setAttribute('aria-current','page');
    renderFavorites();
  }
  function linkedIds(value) {
    return list(value).map(item=>typeof item==='object' ? item?.row_id ?? item?._id ?? item?.id : item).filter(Boolean);
  }
  async function favoriteSource() {
    const source=await readRows(tableName);
    const column=source.columns.find(field=>field.name==='Favorisiert von' && field.type==='link');
    return {source,column};
  }
  async function ownFavoriteRows() {
    const {source,column}=await favoriteSource();
    if(column)return source.rows.filter(row=>linkedIds(rawValue(row,column)).includes(personId))
      .map(row=>({id:row._id,templateId:row._id}));

    const {rows,columns}=await readRows(favoritesTable);
    const user=columns.find(field=>field.name==='Nutzer' && field.type==='link');
    const template=columns.find(field=>field.name==='Vorlage' && field.type==='link');
    if(!user || !template)throw Error('Prüfe die Linkspalten Nutzer und Vorlage in Personal_Favoriten.');
    return rows.flatMap(row=>{
      const users=linkedIds(rawValue(row,user)), templates=linkedIds(rawValue(row,template));
      return row._id && users.length===1 && users[0]===personId && templates.length===1 ?
        [{id:row._id,templateId:templates[0]}] : [];
    });
  }
  async function readFavorites() {
    if(!personId || !has('personal-vorlagen-laden'))return;
    try {
      favoriteRows=await ownFavoriteRows();
      favoritesReady=true;
      element('favorites-message').hidden=true;
    }catch(error){
      favoritesReady=false;
      favoriteRows=[];
      favoriteMessage('Favoriten sind derzeit nicht verfügbar. Prüfe „Favorisiert von“ in Personal_Vorlagen und die Lesefreigaben.');
    }
    renderTableTabs();
  }
  function favoriteMessage(message) {
    const status=element('favorites-message');
    status.textContent=message;
    status.hidden=!message;
    element('result-favorite-status').textContent=message;
  }
  function star(button,row) {
    const marked=!!row && favoriteRows.some(entry=>entry.templateId===row.id);
    const label=marked ? 'Aus Favoriten entfernen' : 'Als Favorit markieren';
    button.textContent=marked ? '★' : '☆';
    button.title=label;
    button.setAttribute('aria-pressed',String(marked));
    button.setAttribute('aria-label',row ? row.name+' · '+label : label);
    button.hidden=!row || !favoritesReady;
    button.disabled=busy || editing || favoriteBusy;
    button.onclick=()=>void toggleFavorite(row);
  }
  function favoriteButton(row) {
    const button=make('button',null,{type:'button',className:'favorite-star'});
    star(button,row);
    return button;
  }
  function updateFavoriteControls() {
    const row=templateRows.find(entry=>entry.id===element('template-select').value);
    star(element('template-favorite'),row);
    star(element('result-favorite'),activeTable ?? loadedTemplates.get(source.value));
    for(const button of element('favorites-list').querySelectorAll('button'))
      button.disabled=busy || editing || favoriteBusy;
    for(const button of tableTabs.querySelectorAll('.favorite-star'))
      button.disabled=busy || editing || favoriteBusy;
  }
  function renderFavorites() {
    const favorites=new Set(favoriteRows.map(row=>row.templateId));
    const rows=templateRows.filter(row=>favorites.has(row.id));
    element('personal-favorites').hidden=!favoritesReady || !rows.length;
    element('favorites-list').replaceChildren(...rows.map(row=>{
      const open=make('button',row.asTable ? row.tableTitle || row.name : row.name,{type:'button'});
      open.onclick=()=>row.asTable ? openTable(row) : loadTemplate(row);
      const item=make('span',null,{className:'personal-tab-with-star'});
      item.append(open,favoriteButton(row));
      return item;
    }));
    updateFavoriteControls();
  }
  async function toggleFavorite(row) {
    if(busy || editing || favoriteBusy || !favoritesReady || !row || !templateRows.some(entry=>entry.id===row.id))return;
    const remove=favoriteRows.some(entry=>entry.templateId===row.id);
    favoriteBusy=true;
    updateFavoriteControls();
    favoriteMessage('');
    let created;
    try{
      const {source,column}=await favoriteSource();
      if(column){
        const current=source.rows.find(entry=>entry._id===row.id);
        if(!current)throw Error('Die Vorlage ist nicht mehr verfügbar.');
        const marked=linkedIds(rawValue(current,column)).includes(personId);
        if(marked===remove)checked(await sdk[remove?'deleteLink':'addLink']({
          tableName,rowId:row.id,linkColumnName:column.name,otherRowId:personId
        }));
      }else{
      const current=(await ownFavoriteRows()).filter(entry=>entry.templateId===row.id);
      if(remove){
        for(const entry of current)checked(await sdk.deleteRow({tableName:favoritesTable,rowId:entry.id}));
      }else if(!current.length){
        const saved=checked(await sdk.addRow({tableName:favoritesTable,rowData:{Name:row.name}}));
        created=saved?.row?._id;
        if(!created)throw Error('BwTable hat die Favoritenzeile nicht bestätigt.');
        checked(await sdk.addLink({tableName:favoritesTable,rowId:created,linkColumnName:'Nutzer',otherRowId:personId}));
        checked(await sdk.addLink({tableName:favoritesTable,rowId:created,linkColumnName:'Vorlage',otherRowId:row.id}));
      }
      }
      favoriteRows=await ownFavoriteRows();
      if(favoriteRows.some(entry=>entry.templateId===row.id)===remove)throw Error('Die Änderung ist in BwTable noch nicht bestätigt.');
    }catch(error){
      const fresh=await ownFavoriteRows().catch(()=>null);
      if(fresh){
        favoriteRows=fresh;
        if(created && !fresh.some(entry=>entry.id===created))
          await sdk.deleteRow({tableName:favoritesTable,rowId:created}).catch(()=>{});
      }
      if(!fresh || fresh.some(entry=>entry.templateId===row.id)===remove)
        favoriteMessage(error.message || 'Der Favorit konnte nicht gespeichert werden.');
    }finally{
      favoriteBusy=false;
      renderTableTabs();
    }
  }
  function mayOpenTemplate(row) {
    return visible({_id:row.id},row.roleLinks,templateAccess);
  }
  async function openTable(row,{keepSearch=false,payload,force=false}={}){
    if(busy || editing || !row.asTable || !mayOpenTemplate(row))return;
    ++generation;
    if(!activeTable){
      builderSource=source.value;
      builderOpen=element('workspace').open;
    }
    activeTable=row;
    activeEditKeys=new Set();
    builder.hidden=true;
    result=undefined;
    if(!keepSearch){resultSearch.value='';resultFilters.length=0;filtersPanel.open=false;}
    element('export-message').textContent='';
    element('result-heading').textContent=row.tableTitle || row.name;
    setBusy(true);
    renderTableTabs();
    renderResult();
    element('message').textContent='Tabelle wird geladen …';
    try {
      const loaded=decodeTemplate(payload ?? await fetchTemplate(templateFile(row)));
      source.value=loaded.sourceName;
      active=loaded.draft;
      activePolicy=payload?[]:loaded.policy;
      updateActiveEditKeys();
      restorePersonalView();
      if(!force && snapshots.has(source.value)&&relationsFor(active).every(relation=>snapshots.has(relation.table))){
        run();
        void refreshOpenTable();
      }else await loadSource({execute:true,reuse:!force});
    } catch(error) {
      element('message').textContent=error.message;
      if(!templateId&&error instanceof TemplateDownloadError)
        showTemplateFileDialog(error, imported=>openTable(row,{keepSearch:true,payload:imported,force}));
    } finally {setBusy(false);}
  }
  function showBuilder(){
    if(busy || editing || !activeTable)return;
    activeTable=null;
    builder.hidden=false;
    source.value=builderSource;
    resultSearch.value='';
    element('result-heading').textContent='Ergebnis';
    element('export-message').textContent='';
    renderTableTabs();
    source.onchange();
    element('workspace').open=builderOpen;
  }
  element('personal-query-tab').onclick=showBuilder;
  async function getTemplateRows(){
    const {rows,columns}=await readRows(tableName);
    const keys=new Map(columns.map(column=>[column.name,column.key]));

    const entries=rows.map(row=>({
      id:row._id,name:String(row.Name ?? row[keys.get('Name') ?? '0000'] ?? '').trim(),
      files:list(row.Datei ?? row[keys.get('Datei') ?? 'vnC0']),
      roleLinks:row.Zugrifffuer ?? row[keys.get('Zugrifffuer') ?? 'f8Yf'],
      tableTitle:String(row.Tabellenname ?? row[keys.get('Tabellenname') ?? '9fFC'] ?? '').trim(),
      asTable:[true,1,'true','1'].includes(row.Tabelle ?? row[keys.get('Tabelle') ?? 'mZB7'])
    })).filter(row=>!row.name.startsWith("[BASIS:") && row.id && row.name && row.files.some(file=>file?.url) && mayOpenTemplate(row));
    return {entries};
  }
  function updateTemplateControls() {
    const loaded=loadedTemplates.get(source.value);
    const update=element('template-update');
    update.hidden=!loaded || !has('personal-vorlagen-aktualisieren');
    update.title=loaded ? loaded.name : '';
    element('template-save').textContent=loaded ? 'Als Kopie speichern' : 'Als Vorlage speichern';
    const select=element('template-select');
    if(loaded && templateRows.some(row=>row.id===loaded.id))select.value=loaded.id;
    updateFavoriteControls();
  }
  async function readTemplates() {
    const status=element('template-message');
    if(!has('personal-vorlagen-laden')) return;
    try {
      const {entries}=await getTemplateRows();
      templateRows=entries;
      templateRows.sort((a,b)=>collator.compare(a.name,b.name));
      options(element('template-select'),[['','Vorlage auswählen'],...templateRows.map(row=>[row.id,row.name])]);
      updateTemplateControls();
      renderTableTabs();
      status.textContent='';
    } catch(error) {
      templateRows=[];
      options(element('template-select'),[['','Vorlage auswählen']]);
      renderTableTabs();
      status.textContent=error.message;
    }
  }
  element('templates').hidden=!has('personal-vorlagen-laden') && !has('personal-vorlagen-speichern');
  element('template-load').hidden=element('template-select').parentElement.hidden=!has('personal-vorlagen-laden');
  element('template-save').hidden=!has('personal-vorlagen-speichern');
  class TemplateDownloadError extends Error {
    constructor(message,url){
      super(message);
      this.url=url;
    }
  }
  function templateUrl(file){
    const applicationOrigins=[location.origin];
    for(const address of [sdk.options?.server,document.referrer]){
      if(!address)continue;
      try{applicationOrigins.push(new URL(address).origin);}catch{}
    }
    const url=new URL(file?.url ?? '',location.href);
    if(!file?.url || !['https:','http:'].includes(url.protocol) || url.username || url.password ||
       !applicationOrigins.includes(url.origin))
      throw new TemplateDownloadError('Die Vorlagendatei hat keine gültige BwTable-Adresse.');
    return url;
  }
  async function readTemplateJSON(file){
    const content=await file.text();
    if(content.length>templateLimit)throw Error('Die Vorlagendatei ist größer als 512 KB.');
    try{return JSON.parse(content);}
    catch{throw Error('Die Datei enthält keine gültige JSON-Abfragevorlage.');}
  }
  async function fetchTemplate(file){
    const url=templateUrl(file);
    if(file.size>templateLimit)throw Error('Die Vorlagendatei ist größer als 512 KB.');
    const sameOrigin=url.origin===location.origin;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try {
      // Match the request used by the training planner for attachments on the BwTable host.
      const response=await fetch(url.href,{
        mode:sameOrigin?'same-origin':'cors',
        credentials:sameOrigin?'same-origin':'include',
        cache:'no-store',
        signal:controller.signal
      });
      if(!response.ok)throw new TemplateDownloadError('BwTable konnte die Vorlagendatei nicht öffnen (HTTP '+response.status+').',url);
      if(Number(response.headers.get('Content-Length'))>templateLimit)
        throw Error('Die Vorlagendatei ist größer als 512 KB.');
      if(response.headers.get('Content-Type')?.toLowerCase().includes('text/html'))
        throw new TemplateDownloadError('BwTable hat eine Anmelde- oder Fehlerseite anstelle der JSON-Datei zurückgegeben.',url);
      return await readTemplateJSON(response);
    } catch(error) {
      if(error.name==='AbortError')
        throw new TemplateDownloadError('Die Datei konnte nicht rechtzeitig von BwTable geladen werden.',url);
      if(error instanceof TypeError)
        throw new TemplateDownloadError('Der Browser konnte den BwTable-Anhang aus dieser HTML-Seite nicht abrufen.',url);
      throw error;
    } finally {clearTimeout(timeout);}
  }

  const fileDialog=element('template-file-dialog'), fileInput=element('template-file-input');
  const fileApply=element('template-file-apply');
  let manualLoad;
  function showTemplateFileDialog(error,load){
    manualLoad=load;
    fileInput.value='';
    fileApply.disabled=true;
    const link=element('template-file-link');
    link.hidden=!error.url;
    if(error.url)link.href=error.url.href;
    else link.removeAttribute('href');
    element('template-file-reason').textContent=error.message;
    element('template-file-status').textContent='';
    if(!fileDialog.open)fileDialog.showModal();
  }
  fileInput.onchange=()=>{fileApply.disabled=!fileInput.files.length;};
  element('template-file-cancel').onclick=()=>fileDialog.close();
  fileDialog.onclose=()=>{manualLoad=undefined;};
  fileApply.onclick=async()=>{
    const file=fileInput.files[0], load=manualLoad;
    if(!file || !load)return;
    const status=element('template-file-status');
    fileApply.disabled=true;
    try{
      if(file.size>templateLimit)throw Error('Die Vorlagendatei ist größer als 512 KB.');
      const payload=await readTemplateJSON(file);
      decodeTemplate(payload);
      if(!fileDialog.open || manualLoad!==load)return;
      fileDialog.close();
      await load(payload);
    }catch(error){status.textContent=error.message;}
    finally{fileApply.disabled=!fileInput.files.length;}
  };
  function loadIntoBuilder(payload,row){
    const loaded=decodeTemplate(payload);
    activeTable=null;
    builder.hidden=false;
    element('result-heading').textContent='Ergebnis';
    resultSearch.value='';
    resultFilters.length=0;
    renderTableTabs();
    histories.delete(loaded.sourceName);
    drafts.set(loaded.sourceName,loaded.draft);
    loadedTemplates.set(loaded.sourceName,{...row,policy:loaded.policy});
    source.value=loaded.sourceName;
    source.onchange();
    element('workspace').open=true;
    element('template-message').textContent='Vorlage geladen.';
  }
  async function loadTemplate(row){
    if(busy || editing || !has('personal-vorlagen-laden'))return;
    const status=element('template-message');
    if(!row || !mayOpenTemplate(row)){status.textContent='Wähle eine freigegebene Vorlage aus.';return;}
    setBusy(true);
    status.textContent='Vorlage wird geladen …';
    let installing=false;
    try {
      loadIntoBuilder(await fetchTemplate(templateFile(row)),row);
      installing=true;
    } catch(error) {
      status.textContent=error.message;
      if(activeTable)element('message').textContent=error.message;
      if(error instanceof TemplateDownloadError)showTemplateFileDialog(error,payload=>loadIntoBuilder(payload,row));
    }
    finally {if(!installing)setBusy(false);}
  }
  element('template-load').onclick=()=>loadTemplate(templateRows.find(entry=>entry.id===element('template-select').value));
  element('template-edit-tab').onclick=()=>{if(!templateId)void loadTemplate(activeTable);};
  element('template-select').onchange=updateFavoriteControls;
  function templateDefinition(roleAccess=[]) {
    const {columns}=plan();
    return JSON.stringify({
      version:3,source:source.value,nodes:[...active.nodes.values()],columns:columns.map(field=>field.key),
      sort:active.sort,direction:active.direction,group:active.group,roleAccess
    });
  }
  async function uploadDefinition(definition) {
    const file=new File([definition],'Personal-Abfrage-'+crypto.randomUUID()+'.json',{type:'application/json'});
    if(file.size>templateLimit)throw Error('Die Abfragevorlage ist größer als 512 KB.');
    const attachment=await sdk.uploadFile({file});
    if(!attachment?.url)throw Error('BwTable hat den Upload der Vorlagendatei nicht bestätigt.');
    return attachment;
  }
  function attachmentVersion(file) {
    if(!file?.url)return '';
    return new URL(file.url,location.href).pathname+'|'+(file.name ?? '');
  }
  async function checkTemplateVersion(loaded) {
    const {entries}=await getTemplateRows();
    const current=entries.find(row=>row.id===loaded.id);
    if(!current || attachmentVersion(templateFile(current))!==attachmentVersion(templateFile(loaded)))
      throw Error('Die Vorlage wurde geändert oder ist nicht mehr freigegeben. Lade sie erneut.');
    return current;
  }
  function openTemplateDialog(update=false){
    if(templateId||busy||editing||!has(update?'personal-vorlagen-aktualisieren':'personal-vorlagen-speichern'))return;
    try{
      const {columns}=plan();
      const loaded=loadedTemplates.get(source.value);
      editingTemplate=update?loaded:null;
      if(update&&!loaded)return;
      if(!availableRoles.length)throw Error('Keine Rollen für Dashboard oder Personal sind lesbar.');
      element('template-form').reset();
      element('template-heading').textContent=update?'Vorlage und Freigaben aktualisieren':loaded?'Als Kopie speichern':'Als Vorlage speichern';
      if(loaded){
        element('template-name').value=update?loaded.name:loaded.name.slice(0,112)+' (Kopie)';
        templateToggle.checked=loaded.asTable;
        templateTitle.value=loaded.tableTitle||'';
      }
      const linked=new Set(linkedRoleIds(loaded));
      const eligible=columns.filter(baseEditable);
      element('template-groups').replaceChildren(...availableRoles.map(role=>{
        const group=make('fieldset',null,{className:'personal-template-role'});
        const selected=make('input',null,{type:'checkbox',name:'template-role',value:role._id,checked:linked.has(role._id)});
        const title=make('label',null,{className:'personal-template-check'});
        title.append(selected,role.Bezeichung+(dashboardRoles.has(role._id)?' · Dashboard':' · Personal'));
        const options=make('select',null,{name:'template-mode-'+role._id,'aria-label':'Bearbeitungsfreigabe für '+role.Bezeichung});
        for(const [value,name] of [['view','Nur ansehen'],['edit','Bearbeiten'],['partial','Nur ausgewählte Spalten bearbeiten']]){
          if(value==='view'||dashboardRoles.has(role._id))options.add(new Option(name,value));
        }
        const previous=loaded?.policy?.find(entry=>entry?.role===role._id);
        options.value=dashboardRoles.has(role._id)&&['view','edit','partial'].includes(previous?.mode)?previous.mode:'view';
        const checks=make('div',null,{className:'personal-template-column-access'});
        for(const field of eligible){
          const label=make('label',null,{className:'personal-template-check'});
          label.append(make('input',null,{type:'checkbox',name:'template-column-'+role._id,value:field.key,
            checked:previous?.columns?.includes(field.key)??false}),field.name);
          checks.append(label);
        }
        const sync=()=>{options.disabled=!selected.checked;checks.hidden=!selected.checked||options.value!=='partial';};
        selected.onchange=options.onchange=sync;
        sync();
        group.append(title,options,checks);return group;
      }));
      templateToggle.onchange();
      element('template-error').textContent='';
      element('template-dialog').showModal();
    }catch(error){element('template-message').textContent=error.message;}
  }
  element('template-save').onclick=()=>openTemplateDialog();
  element('template-update').onclick=()=>openTemplateDialog(true);
  element('template-cancel').onclick=()=>element('template-dialog').close();
  templateToggle.onchange=()=>{templateTitle.required=templateToggle.checked;};
  element('template-form').onsubmit=async event=>{
    event.preventDefault();
    if(templateId||busy||!has(editingTemplate?'personal-vorlagen-aktualisieren':'personal-vorlagen-speichern'))return;
    try { plan(); }
    catch(error) {
      element('template-error').textContent=error.message;
      return;
    }
    const name=element('template-name').value.trim();
    const asTable=templateToggle.checked, tableTitle=templateTitle.value.trim();
    if(asTable && !tableTitle){
      element('template-error').textContent='Gib dem Tabellenreiter einen Namen.';
      return;
    }
    if(!name){element('template-error').textContent='Gib der Vorlage einen Namen.';return;}
    const selectedRoles=[...new Set(new FormData(event.currentTarget).getAll('template-role'))].filter(id=>availableRoleIds.has(id));
    if(!selectedRoles.length){
      element('template-error').textContent='Wähle mindestens eine zugriffsberechtigte Rolle aus.';
      return;
    }
    const form=new FormData(event.currentTarget);
    const editableKeys=new Set(plan().columns.filter(baseEditable).map(field=>field.key));
    const roleAccess=selectedRoles.map(role=>{
      const requested=form.get('template-mode-'+role);
      const mode=dashboardRoles.has(role)&&['edit','partial'].includes(requested)?requested:'view';
      const columns=mode==='partial'?[...new Set(form.getAll('template-column-'+role))].filter(key=>editableKeys.has(key)):[];
      return {role,mode,columns};
    });
    if(roleAccess.some(entry=>entry.mode==='partial'&&!entry.columns.length)){
      element('template-error').textContent='Wähle für jede Teilfreigabe mindestens eine bearbeitbare Spalte.';
      return;
    }
    const definition=templateDefinition(roleAccess);
    setBusy(true);
    const button=event.submitter;
    if(button)button.disabled=true;
    let created;
    try {
      const metadata=checked(await sdk.listRows({tableName,start:0,limit:1}))?.metadata;
      const column=metadata?.find(field=>field.key==='f8Yf'||field.name===roleColumnName);
      if(column?.type!=='link')throw Error('Gib Personal_Vorlagen → Zugrifffuer als Verknüpfung zum Lesen und Bearbeiten frei.');
      if(editingTemplate)await checkTemplateVersion(editingTemplate);
      const attachment=await uploadDefinition(definition);
      const checkedLink=async(method,rowId,roleId)=>{
        const result=await sdk[method]({tableName,rowId,linkColumnName:column.name,otherRowId:roleId});
        checked(result);
        if(result?.success===false||result?.data?.success===false)throw Error('BwTable hat eine Rollenverknüpfung abgelehnt.');
      };
      if(editingTemplate){
        const current=await checkTemplateVersion(editingTemplate);
        const existing=templateLinkIds(current.roleLinks);
        if(!existing.length && linkedRoleIds(current).length)throw Error('Die aktuellen Rollenlinks müssen zum Lesen freigegeben sein.');
        created=current.id;
        // Revoke obsolete links before replacing permissions or granting new ones.
        for(const id of existing)if(!selectedRoles.includes(id))await checkedLink('deleteLink',created,id);
        const previous=templateFile(current);
        checked(await sdk.updateRow({tableName,rowId:created,rowData:{
          Name:name,Tabellenname:tableTitle,Tabelle:asTable,Datei:current.files.map(file=>file===previous?attachment:file)
        }}));
        for(const id of selectedRoles)if(!existing.includes(id))await checkedLink('addLink',created,id);
        loadedTemplates.set(source.value,{...current,name,tableTitle,asTable,roleLinks:selectedRoles,policy:roleAccess,
          files:current.files.map(file=>file===previous?attachment:file)});
      }else{
        const saved=checked(await sdk.addRow({tableName,rowData:{
          Name:name,Datei:[attachment],Tabellenname:tableTitle,Tabelle:false
        }}));
        created=saved?.row?._id;
        if(!created)throw Error('Speicherung nicht bestätigt. Bitte „Personal_Vorlagen“ prüfen.');
        for(const id of selectedRoles)await checkedLink('addLink',created,id);
        if(asTable)checked(await sdk.updateRow({tableName,rowId:created,rowData:{Tabelle:true}}));
      }
      element('template-dialog').close();
      element('template-form').reset();
      templateToggle.onchange();
      await readTemplates();
      element('template-message').textContent='Vorlage und Rollenfreigaben gespeichert.';
    } catch(error) {
      if(created){
        element('template-dialog').close();
        await readTemplates();
        element('template-message').textContent='Die Vorlage „'+name+'“ wurde gespeichert oder teilweise geändert. Bitte die Rollenverknüpfungen in Personal_Vorlagen prüfen. '+error.message;
      }else element('template-error').textContent=error.message;
    }
    finally {
      if(button)button.disabled=false;
      setBusy(false);
    }
  };
  element('bw-feedback-open').hidden=!has('feedback-senden');
  const statBridge={access,readRows,fetchTemplate,uploadDefinition,checked,availableRoles,
    queries:async()=>has('abfragen')?(await getTemplateRows()).entries:[],
    async evaluate(id){
      const row=(await this.queries()).find(r=>r.id===id);
      if(!row)throw Error('Keine Freigabe für diese Abfrage.');
      const {sourceName:t,draft}=decodeTemplate(await fetchTemplate(templateFile(row)));
      const rel=relationsFor(draft), map=await loadQuerySources(t,rel,false);
      const data=rel.length?joinRelations(map.get(t),map,rel,rawValue,t):map.get(t);
      const test=compile(draft.nodes,data.fields,conditionWithVariable);
      const cols=(draft.columns||[...data.fields.keys()].filter(k=>querySources[t].columns.includes(data.fields.get(k).name))).map(k=>data.fields.get(k)).filter(Boolean);
      return {cols:cols.map(({key,name})=>[key,name]),rows:data.records.filter(r=>test.evaluate(r.values,r.raw)).map(r=>Object.fromEntries(cols.map(c=>[c.key,typeof r.values[c.key]==='number'?r.values[c.key]:format(r.values[c.key])]))),personal:[...draft.nodes.values()].some(n=>n.variable==='currentUser')};
    }};
  if(arguments[0]?.statsOnly)return statBridge;
  if(root===document)globalThis.basisStats.assistant(statBridge,()=>activeTable?.id||loadedTemplates.get(source.value)?.id);
  if(allowedSources.size && has('abfragen')){
    if(templateId){
      element('templates').hidden=true;
      builder.hidden=true;
      void Promise.all([readTemplates(),readFavorites()]).then(()=>{
        const row=templateRows.find(entry=>entry.id===templateId&&entry.asTable);
        if(row)void openTable(row);
        else element('message').textContent='Diese Abfrage ist nicht freigegeben oder nicht lesbar.';
      });
    }else{
      selectSource({initial:true});
      Promise.all([readTemplates(),readFavorites()]);
    }
  }else{
    source.disabled=true;
    element('personal-refresh').disabled=true;
    element('workspace').hidden=true;
    element('templates').hidden=true;
    element('message').textContent='Für dein Konto ist in Personal keine Datenquelle freigegeben.';
  }
};
if(document.getElementById('personal-query-tab'))globalThis.mountBasisQuery();
