const byId = id => document.getElementById(id);
const tableName = 'IT-Ausstattung';
const searchFields = ['Seriennummer','Status','Raumnummer','Systemzugehörigkeit','Gerät','Bezeichnung/Typ'];
let suggestionId = 0;
const fields = [
  ['Seriennummer','0000'],['Verantwortlicher','914Z','link'],['Monitor','Nrn7'],
  ['Bemerkung','yyK3'],['Raumnummer','yagk','number'],['Raum','s6t1','link'],['Systemzugehörigkeit','4HH9'],
  ['Gerät','MhDU'],['Bezeichnung/Typ','cU5o'],['Status','SgWY'],['Telefonnummer','Ez7z','tel'],['Zonenvermessung','vreg','date'],
  ['Prüfberichtnummer','KYBw'],['Prüfbericht Anmerkung','Fe9C'],
  ['Prüfberichte','e4yP','url'],['Übergabebelege','Otwu','url']
];
const linkId = value => {
  const item = Array.isArray(value) ? value[0] : value;
  return string(typeof item === 'object' ? item?.row_id ?? item?._id ?? item?.id : item);
};
const references = new Map();
const selectOptions = new Map([["Systemzugehörigkeit",[["924382","KAFE 12"],["813543","Referenzanlage"],["79524","BWI"],["147123","Test und Ausbildung"]]],["Gerät",[["866042","PC"],["424289","Switch"],["887996","Telefon"]]],["Bezeichnung/Typ",[["475815","HP Elite Tower 600 G9"],["89083","HP EliteDesk 800 G5"],["399189","Rack-PC"],["787862","Hyrican"],["895341","EliteDesk 800 G3"],["802457","SMART BOARD SBID-RX286"],["29437","Tower-PC"],["848552","RECHNERANLAGE, DIGITAL TIMBER EXPRESS"],["586544","CISCO"],["721227","Beamer / EPSON"],["733079","Tower-PC (be quiet)"]]]].map(([name,options]) => [name,new Map(options)]));
const suggested = name => [...new Set(rows.map(row => string(row[name])).filter(Boolean))].sort((a,b) => a.localeCompare(b,'de',{numeric:true}));
const roomNumber = row => string(references.get('Raum')?.get(row.Raum) || row.roomDisplay || row.Raumnummer);
const filterValue = (row,name) => name === 'Raumnummer' ? roomNumber(row) : string(row[name]);
const positions = [
  [201,83,63],[204,330,63],[205,398,63],[206,491,63],[207,588,63],
  [208,685,63],[209,782,63],[210,852,63],[211,925,63],[212,1023,63],
  [222,83,205],[221,205,205],[220,295,205],[219,393,205],[218,492,205],
  [217,588,205],[216,685,205],[215,782,205],[213,975,205]
];
const basementRooms=['57-009','57-015'];
const mapped=new Set([...positions.map(([room])=>String(room)),...basementRooms]);
function mappedRoom(row) {
  const number=roomNumber(row).replace(/^Raum\s+/i,'');
  const match=/^(?:(\d+)\s*[-/.]\s*)?(\d+)$/.exec(number);
  if(!match || match[1] && match[1]!=='57')return '';
  const bare=String(Number(match[2])), cellar='57-'+bare.padStart(3,'0');
  if(basementRooms.includes(cellar))return cellar;
  return mapped.has(bare)?bare:'';
}
function devicesInRoom(room) {
  return rows.filter(row=>mappedRoom(row)===room);
}
function openRoom(room) {
  openedRoom=room;
  renderRoom();
  byId('detail').showModal();
}
let sdk=globalThis.bwAccess?.sdk, rows = [], busy = false, loaded = false, openedRoom;
let staffRows=null, myIdentity=null;
const string = value => String(value ?? '').trim();
const normalize = value => string(value).toLocaleLowerCase('de');
function node(tag,text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}
function icon(type) {
  const name = normalize(type);
  if (/\bar[\s–—-]*brillen?\b|augmented reality/.test(name)) return '🥽';
  if (/monitor|display|bildschirm/.test(name)) return '🖥️';
  if (/druck|scanner/.test(name)) return '🖨️';
  if (/telefon|handy/.test(name)) return '☎️';
  if (/notebook|laptop|computer|client|pc/.test(name)) return '💻';
  return '⚙️';
}
async function readRows(tableName) {
  const result = [];
  for (;;) {
    const {data} = await sdk.listRows({tableName,start:result.length,limit:100});
    if (!Array.isArray(data?.results)) throw new Error('Tabellenantwort fehlt.');
    if (tableName === 'IT-Ausstattung') for (const col of data.metadata ?? []) {
      const options = col.data?.options ?? col.options;
      if (Array.isArray(options)) selectOptions.set(col.name,new Map(options.map(item => [String(item.id),item.name])));
    }
    result.push(...data.results);
    if(data.results.length<100)return result;
  }
}
function linkedRecordIds(value) {
  return (Array.isArray(value)?value:[value]).map(item=>linkId(item)).filter(Boolean);
}
function inventoryOwnerAllowed(id,access=globalThis.bwAccess){
  if(access?.admin || access?.has('it-sicht-alle'))return true;
  if(!id || !access?.personId)return false;
  return id===access.personId || access.has('it-sicht-teileinheit') && access.unitMembers.has(id);
}
function roomLinkLabel(value) {
  const link=Array.isArray(value)?value[0]:value;
  return link?.display_value ?? link?.name ?? '';
}
async function readInventory() {
  return (await readRows(tableName)).map(row => ({
    _id:row._id,Name:row.Name??row['3x7O'],roomDisplay:roomLinkLabel(row.Raum ?? row.s6t1),ownerIds:linkedRecordIds(row.Verantwortlicher ?? row['914Z']),
    ...Object.fromEntries(fields.map(([name,key,type]) => {
      const value = row[name] ?? row[key];
      return [name,type === 'link' ? linkId(value) : selectOptions.get(name)?.get(string(value)) ?? value];
    }))
  })).filter(row=>inventoryOwnerAllowed() || row.ownerIds.some(id=>inventoryOwnerAllowed(id)));
}
function accountKeys(value) {
  return new Set((Array.isArray(value)?value:[value]).flatMap(item=>{
    if(['string','number'].includes(typeof item))return [item];
    return ['user_id','username','id','email','contact_email'].map(key=>item?.[key]).filter(id=>['string','number'].includes(typeof id));
  }).map(normalize).filter(Boolean));
}
function myDevices(inventory,staff,identity) {
  const keys=accountKeys({user_id:identity.user_id,username:identity.username,email:identity.email,contact_email:identity.contact_email});
  const candidates=staff.filter(row=>[...accountKeys(row.Benutzername ?? row['681e'])].some(key=>keys.has(key)));
  if(candidates.length!==1)return {matches:candidates.length, devices:[]};
  const person=candidates[0];
  return {matches:1, person, devices:inventory.filter(row=>row.ownerIds.includes(person._id))};
}
function renderMyIT() {
  const status=byId('my-it-status'),target=byId('my-it-items');
  target.replaceChildren();
  if(!myIdentity){status.textContent='BwTable-Konto wird geprüft …';return;}
  if(!myIdentity.user){status.textContent=myIdentity.reason;return;}
  if(!staffRows){status.textContent='2Kp Personal konnte nicht gelesen werden.';return;}
  if(!loaded){status.textContent='Inventar konnte noch nicht geladen werden.';return;}
  const {matches,person,devices}=myDevices(rows,staffRows,myIdentity.user);
  if(matches!==1){
    status.textContent=matches?'Das BwTable-Konto ist mehreren Personalzeilen zugeordnet.':'Keine Personalzeile mit passendem Benutzername gefunden.';
    return;
  }
  status.textContent=[person.Vorname ?? person.j3t1,person.Name ?? person['0000'],devices.length+' zugeordnete Geräte'].filter(Boolean).join(' · ');
  showGroups(target,devices,true);
}
const openInventoryDevices=new Set();
function inventoryDocumentURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}
function inventoryDocumentLink(name,value) {
  const url = inventoryDocumentURL(value);
  if (!url) return;
  const link = node('a',name + ' öffnen');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function inventoryDocumentLinks(row) {
  const links = node('div');
  links.className = 'inventory-document-pair';
  for (const [name,,type] of fields) {
    if (type !== 'url') continue;
    const link = inventoryDocumentLink(name,row[name]);
    if (link) links.append(link);
  }
  return links;
}
function deviceCard(row, creating = false, readOnly = false, showRemark = false) {
  const card = node('details');
  if(row._id){
    card.open=openInventoryDevices.has(row._id);
    card.addEventListener('toggle',()=>{
      if(card.open)openInventoryDevices.add(row._id);else openInventoryDevices.delete(row._id);
    });
  }
  const room = roomNumber(row);
  const report = string(row.Prüfberichtnummer);
  const summary=node('summary',[row['Bezeichnung/Typ'],row.Seriennummer,references.get('Verantwortlicher')?.get(row.Verantwortlicher) || row.Name,
    room ? 'Raum '+room : 'Kein Raum zugeordnet',report ? 'Prüfbericht '+report : ''].filter(Boolean).join(' · '));
  const remark=string(row.Bemerkung?.text ?? row.Bemerkung);
  if(showRemark && remark){
    const text=node('span',' · Bemerkung: '+remark);
    text.className='inventory-remark';
    summary.append(text);
  }
  card.append(summary);
  if(readOnly){
    const details=node('dl');
    for(const [name,,type] of fields){
      const value=type==='link'?references.get(name)?.get(row[name])||'':name==='Raumnummer'?room:row[name];
      if (type !== 'url' && string(value))details.append(node('dt',name),node('dd',string(value)));
    }
    const documents = inventoryDocumentLinks(row);
    card.append(details);
    if (documents.children.length) card.append(documents);
    return card;
  }
  const form = node('form');
  const documentFields = node('div');
  documentFields.className = 'inventory-document-pair';
  if (creating) card.open = true;
  const controls = new Map();
  for (const [name,,type = 'text'] of fields) {
    const label = node('label',name);
    const input = node(type === 'link' ? 'select' : 'input');
    if (type === 'link') {
      input.append(new Option('Keine Verknüpfung',''));
      for (const [id,value] of references.get(name) ?? []) if(name!=='Verantwortlicher' || inventoryOwnerAllowed(id))input.append(new Option(value,id));
      if (row[name] && ![...input.options].some(option => option.value === row[name])) {
        input.append(new Option('Bestehende Verknüpfung',row[name]));
      }
      input.disabled = !references.has(name);
    } else {
      input.type = type;
      if (creating || searchFields.includes(name)) {
        const suggestions = node('datalist');
        suggestions.id = 'inventory-value-'+(++suggestionId);
        for (const value of suggested(name)) suggestions.append(new Option(value));
        input.setAttribute('list',suggestions.id);
        label.append(suggestions);
      }
    }
    input.value = type === 'date' ? string(row[name]).slice(0,10) : string(row[name]);
    if (creating && name === 'Gerät') input.required = true;
    label.append(input);
    if (type === 'url') {
      input.placeholder = 'https://…';
      input.readOnly = !globalThis.bwAccess?.has(creating ? 'geraete-anlegen' : 'geraete-aendern');
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
    controls.set(name,input);
    (type === 'url' ? documentFields : form).append(label);
  }
  form.append(documentFields);
  const save = node('button',creating ? 'Gerät speichern' : 'Änderungen speichern');
  save.disabled = !creating && !row._id;
  save.classList.add('inventory-write');
  form.append(save);
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (globalThis.bwAccess && !globalThis.bwAccess.has(creating?'geraete-anlegen':'geraete-aendern')) return;
    if (busy || (creating && !controls.get('Gerät').value.trim())) return;
    if(!inventoryOwnerAllowed() && (creating || controls.get('Verantwortlicher').value!==row.Verantwortlicher)
      && !inventoryOwnerAllowed(controls.get('Verantwortlicher').value)){
      alert('Bitte eine Person aus deinem IT-Geltungsbereich auswählen.');return;
    }
    for (const [name,,type] of fields) {
      if (type !== 'url') continue;
      const input = controls.get(name);
      const value = input.value.trim();
      if (value && value !== string(row[name]) && !inventoryDocumentURL(value)) {
        input.setCustomValidity('Bitte eine vollständige URL mit https:// oder http:// eingeben.');
        input.reportValidity();
        return;
      }
    }
    busy = save.disabled = true;
    let created = false;
    try {
      if (!creating) {
      const current = (await readInventory()).find(item => item._id === row._id);
      if (!current || fields.some(([name]) => string(current[name]) !== string(row[name]))) {
        throw new Error('Der Eintrag wurde geändert. Bitte zuerst aktualisieren.');
      }
      }
      const rowData = {};
      for (const [name,,type] of fields) {
        const value = controls.get(name).value.trim();
        const previous = type === 'date' ? string(row[name]).slice(0,10) : string(row[name]);
        if (creating ? value !== '' : value !== previous) {
          rowData[name] = type === 'link' ? (value ? [value] : [])
            : type === 'number' ? (value === '' ? null : Number(value)) : value;
        }
      }
      if (!Object.keys(rowData).length) return;
      let rowId = row._id;
      if (creating) {
        const {data} = await sdk.addRow({tableName,rowData});
        created = true;
        rowId = data?.row?._id;
      } else {
        await sdk.updateRow({tableName,rowId,rowData});
      }
      rows = await readInventory();
      byId('filters').dataset.rebuild = 'yes';
      const saved = rowId && rows.find(item => item._id === rowId);
      const confirmed = saved && Object.entries(rowData).every(([key,value]) =>
        (key === 'Zonenvermessung' ? string(saved[key]).slice(0,10) : string(saved[key])) === string(value));
      render();
      byId('status').textContent = confirmed ? (creating ? 'Gerät angelegt.' : 'Änderungen gespeichert.') : 'BwTable hat die Änderung beim Nachlesen nicht bestätigt.';
      if (creating) byId('new-device').close();
      if (byId('detail').open) byId('room-title').focus();
    } catch (error) {
      alert(error.response?.status ? 'Speichern oder Nachlesen fehlgeschlagen (HTTP '+error.response.status+').' : error.message || 'Änderung nicht bestätigt.');
    } finally {
      busy = false;
      save.disabled = created;
    }
  });
  card.append(form);
  const documents = inventoryDocumentLinks(row);
  if (documents.children.length) card.append(documents);
  return card;
}
function showGroups(target,items,readOnly=false) {
  const groups = new Map();
  for (const row of items) {
    const type = string(row.Gerät) || 'Ohne Geräteart';
    if (!groups.has(type)) groups.set(type,[]);
    groups.get(type).push(row);
  }
  target.replaceChildren();
  for (const [type,devices] of [...groups].sort(([a],[b]) => a.localeCompare(b,'de'))) {
    const searchable = target.id === 'results';
    const section = node(searchable ? 'details' : 'article');
    if (searchable){
      section.className='result-group';
      section.open=devices.some(row=>openInventoryDevices.has(row._id));
    }
    section.append(node(searchable ? 'summary' : 'h3',icon(type)+' '+type+' ('+devices.length+')'),
      ...devices.map(row => deviceCard(row,false,readOnly,searchable)));
    target.append(section);
  }
  if (!items.length) target.append(node('p','Keine Geräte gefunden.'));
}
function render() {
  if (!loaded) return;
  renderMyIT();
  const filters = byId('filters');
  const selected = new Map();
  for (const input of filters.querySelectorAll('input:checked')) {
    if (!selected.has(input.name)) selected.set(input.name,new Set());
    selected.get(input.name).add(input.value);
  }
  if (filters.dataset.rebuild === 'yes') {
    filters.replaceChildren();
    for (const name of searchFields) {
      const values = [...new Set(rows.map(row => filterValue(row,name)).filter(Boolean))];
      const dropdown = node('div');
      dropdown.className = 'filter-picker';
      const heading = node('label',name === 'Raumnummer' ? 'Raum Nummer' : name);
      const query = node('input');
      query.type = 'search';
      query.autocomplete = 'off';
      query.placeholder = 'Werte suchen';
      heading.append(query);
      const list = node('div');
      list.className = 'system-options';
      const selection = node('small');
      selection.style.color = 'inherit';
      selection.setAttribute('aria-live','polite');
      const summarize = () => {
        const checked = [...list.querySelectorAll('input:checked')].map(input => input.value);
        selection.textContent = checked.length ? checked.join(', ') : 'Alle Werte';
      };
      query.addEventListener('input',event => {
        event.stopPropagation();
        for (const option of list.querySelectorAll('label')) {
          option.hidden = !normalize(option.textContent).includes(normalize(query.value));
        }
      });
      list.addEventListener('input',summarize);
      dropdown.append(heading,list,selection);
      for (const value of values.sort((a,b) => a.localeCompare(b,'de',{numeric:true}))) {
        const label = node('label');
        const input = node('input');
        input.type = 'checkbox';
        input.name = name;
        input.value = value;
        input.checked = selected.get(name)?.has(value) ?? false;
        label.append(input,value);
        list.append(label);
      }
      if (!values.length) list.append(node('p','Keine Werte vorhanden.'));
      summarize();
      filters.append(dropdown);
    }
    filters.dataset.rebuild = '';
    for (const [name,values] of selected) {
      const available = new Set(rows.map(row => filterValue(row,name)));
      for (const value of values) if (!available.has(value)) values.delete(value);
      if (!values.size) selected.delete(name);
    }
  }
  const plan = byId('plan');
  plan.querySelectorAll('button').forEach(button => button.remove());
  for (const [room,x,y] of positions) {
    const count = devicesInRoom(String(room)).length;
    const button = node('button',String(room)+' · '+count);
    button.classList.toggle('empty',!count);
    button.style.left = x/1081*100+'%';
    button.style.top = y/244*100+'%';
    button.setAttribute('aria-label','Raum '+room+', '+count+' Geräte');
    button.addEventListener('click',()=>openRoom(String(room)));
    plan.append(button);
  }
  const rooms=byId('keller-rooms');
  rooms.replaceChildren();
  for(const room of basementRooms){
    const count=devicesInRoom(room).length;
    const button=node('button');
    button.type='button';
    button.className='basement-room';
    button.classList.toggle('empty',!count);
    button.append(node('strong',room),node('small',count+(count===1?' Gerät':' Geräte')));
    button.setAttribute('aria-label','Raum '+room+', '+count+(count===1?' Gerät':' Geräte'));
    button.addEventListener('click',()=>openRoom(room));
    rooms.append(button);
  }
  const reserve=node('div','Reserveplatz');
  reserve.className='basement-room basement-reserve';
  rooms.append(reserve);
  const items = rows.filter(row => [...selected].every(([name,values]) => values.has(filterValue(row,name)))
    && (!byId('unmapped').checked || !mappedRoom(row)));
  showGroups(byId('results'),items);
  byId('print').disabled = !items.length;
  if (byId('detail').open) renderRoom();
}
function renderRoom() {
  const title = byId('room-title');
  title.tabIndex = -1;
  title.textContent = 'Raum '+openedRoom+' · '+(basementRooms.includes(openedRoom)?'Keller':'Gebäude 57');
  showGroups(byId('room-items'),devicesInRoom(openedRoom));
}
async function reload() {
  if (busy) return;
  if (window.parent === window) {
    byId('status').textContent = 'Diese Seite als HTML-Seite in BwTable öffnen.';
    return;
  }
  busy = true;
  byId('status').textContent = 'Inventar wird geladen …';
  try {
    if (!sdk) {
      const client = new HTMLPageSDK();
      await client.init();
      sdk = client;
    }
    myIdentity=null;
    const identity=globalThis.bwCurrentUser(sdk).then(result=>{myIdentity=result;});
    await Promise.all([['Raum','Räume','RaumNr','yqkY'],['Verantwortlicher','2Kp Personal','Name','0000']].map(async ([field,table,key,id]) => {
      try {
        const records = await readRows(table);
        if(field==='Verantwortlicher')staffRows=records;
        references.set(field,new Map(records.map(row => [row._id,string(row[key] ?? row[id])]).filter(([,value]) => value)));
      } catch { references.delete(field);if(field==='Verantwortlicher')staffRows=null; }
    }));
    rows = await readInventory();
    byId('filters').dataset.rebuild = 'yes';
    loaded = true;
    byId('add-device').disabled = false;
    render();
    byId('status').textContent = rows.length+' Geräte geladen.';
    await identity;
    renderMyIT();
  } catch (error) {
    if(!sdk)globalThis.bwCurrentUserUnavailable?.();
    const code = error.response?.status;
    byId('status').textContent = 'IT-Ausstattung konnte nicht geladen werden'+(code ? ' (HTTP '+code+')' : '')+'. Bitte Tabellenfreigabe prüfen.';
  } finally { busy = false; }
}
for (const id of ['unmapped','filters']) byId(id).addEventListener('input',render);
const tabs = [...document.querySelectorAll('nav [data-page]')];
for (const tab of tabs) tab.addEventListener('click',() => {
  for (const item of tabs) {
    byId(item.dataset.page).hidden = item !== tab;
    if (item.dataset.page === 'map-page') {
      for(const id of ['halle-81','keller-plan'])byId(id).hidden=item!==tab;
    }
    if (item === tab) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
});
byId('reset').addEventListener('click',() => {
  for (const input of byId('filters').querySelectorAll('input')) {
    if (input.type === 'checkbox') input.checked = false;
  }
  byId('filters').dataset.rebuild = 'yes';
  byId('unmapped').checked = false;
  render();
});
byId('print').addEventListener('click',() => {
  const closed = [...document.querySelectorAll('#results .result-group:not([open])')];
  for (const group of closed) group.open = true;
  document.body.classList.add('print-inventory');
  try { window.print(); }
  finally {
    document.body.classList.remove('print-inventory');
    for (const group of closed) group.open = false;
  }
});
byId('close').addEventListener('click',() => byId('detail').close());
byId('add-device').addEventListener('click',() => {
  if (busy || !loaded) return;
  byId('new-device-form').replaceChildren(deviceCard({},true));
  byId('new-device').showModal();
});
byId('close-new-device').addEventListener('click',() => byId('new-device').close());
byId('reload').addEventListener('click',reload);
reload();
