'use strict';

(() => {
  const access = globalThis.bwAccess;
  if (!access?.has('datensaetze-loeschen')) return;

  const sdk = access.sdk;
  const get = id => document.getElementById(id);
  const el = (tag,text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const out = get('delete-status');
  const panel = get('delete-preview');
  const tableControl = get('delete-table');
  const recordControl = get('delete-record');
  const search = get('delete-search');
  const planning = ['Buchungen','Feinplanung','Ausbildungen'];
  const statusLabels = {
    '977762':'in Planung','686155':'Durchgeführt','234042':'Planung abgeschlossen',
    '565328':'Storniert','646055':'Durchgeführt','31244':'in Planung',
    '820950':'Storniert','829981':'durchgeführt','623164':'Neu','383090':'Extern'
  };
  const list = value => Array.isArray(value) ? value : value == null || value === '' ? [] : [value];
  const idOf = value => typeof value === 'string' ? value : value?.row_id ?? value?._id ?? value?.id;
  const norm = value => String(value ?? '').trim().toLocaleLowerCase('de');
  const day = value => String(value ?? '').slice(0,10);
  const display = value => typeof value === 'object' && value !== null
    ? value.display_value ?? value.name ?? value.value ?? '' : String(value ?? '');
  const dateFormat = value => value ? value.split('-').reverse().join('.') : '';
  const rowKey = (table,id) => table + ':' + id;
  let loaded, busy = false;

  async function read(table) {
    const columns = new Map(), rows = new Map();
    for (let start=0;;) {
      const {data} = await sdk.listRows({tableName:table,start,limit:100});
      if (!Array.isArray(data?.results)) throw Error('Lesefreigabe für „'+table+'“ prüfen.');
      for (const column of data.metadata ?? []) columns.set(column.name,column);
      for (const row of data.results) {
        if (!row._id || rows.has(row._id)) throw Error('Die Zeilen aus „'+table+'“ konnten nicht eindeutig gelesen werden.');
        rows.set(row._id,row);
      }
      if (data.results.length<100) return {rows,columns};
      start+=data.results.length;
    }
  }

  function field(source,row,name) {
    return row[name] ?? row[source.columns.get(name)?.key];
  }

  function required(source,table,names) {
    const missing = names.filter(name=>!source.columns.has(name));
    if (missing.length) throw Error('In „'+table+'“ fehlen lesbare Spalten: '+missing.join(', ')+'.');
  }

  function record(table,source,row) {
    const readField = name => field(source,row,name);
    const status = readField('Status');
    const option = source.columns.get('Status');
    const choices = option?.data?.options ?? option?.options;
    const label = display(readField('Ausbildungsbezeichnung')) ||
      list(readField('2Kp Personal_Mitarbeiter') ?? readField('2Kp Personal_Teilnehmer')).map(display).filter(Boolean).join(', ') ||
      list(readField('Unterrichte') ?? readField('Unterricht')).map(display).filter(Boolean).join(', ') ||
      display(readField('Buchungs-ID') ?? readField('Ausbildungs-ID')) ||
      (table==='Abwesenheiten' ? 'Anwesenheit' : 'Ohne Bezeichnung');
    return {table,id:row._id,key:rowKey(table,row._id),label,
      start:day(readField('Beginn')),end:day(readField('Ende') ?? readField('Ende_berechnet')) || day(readField('Beginn')),
      status:choices?.find?.(choice=>String(choice.id)===String(status?.id ?? status))?.name ??
        statusLabels[status?.id ?? status] ?? display(status)};
  }

  function caption(row) {
    return [row.label,dateFormat(row.start),row.end!==row.start ? dateFormat(row.end) : '',row.status,row.id].filter(Boolean).join(' · ');
  }

  const sortRecords = (a,b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label,'de') || a.key.localeCompare(b.key);

  async function attendance(from,to) {
    const source = await read('Abwesenheiten');
    required(source,'Abwesenheiten',['Abwesenheitsgrund','Beginn','Ende']);
    const rows = [], crossing = [], people=new Map(), unresolved=new Set();
    for (const row of source.rows.values()) {
      const reason = field(source,row,'Abwesenheitsgrund');
      const option = source.columns.get('Abwesenheitsgrund');
      const choices = option?.data?.options ?? option?.options;
      const raw = reason?.id ?? reason;
      const name = display(choices?.find?.(choice=>String(choice.id)===String(raw))?.name ?? reason);
      if (norm(name)!=='anw' && String(raw)!=='576244') continue;
      const entry = record('Abwesenheiten',source,row);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.start) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.end) || entry.end<entry.start) continue;
      if(entry.start>to || entry.end<from)continue;
      entry.people=[...new Set(list(field(source,row,'2Kp Personal_Mitarbeiter')).map(idOf).filter(Boolean))].sort();
      for(const member of list(field(source,row,'2Kp Personal_Mitarbeiter'))){
        const id=idOf(member);
        if(!id)continue;
        const name=typeof member==='object'?display(member):'';
        if(name)people.set(id,name);
        else if(!people.has(id))unresolved.add(id);
      }
      (entry.start>=from && entry.end<=to ? rows : crossing).push(entry);
    }
    if([...unresolved].some(id=>!people.has(id))){
      try{
        const staff=await read('2Kp Personal');
        for(const id of unresolved){
          const person=staff.rows.get(id);
          if(person && !people.has(id)){
            const name=[field(staff,person,'Vorname') ?? person.j3t1,field(staff,person,'Name') ?? person['0000']].filter(Boolean).join(' ');
            if(name)people.set(id,name);
          }
        }
      }catch{ /* The link ID still keeps people distinct when the personnel table is unavailable. */ }
    }
    for(const entry of [...rows,...crossing]){
      entry.personLabel=entry.people.map(id=>people.get(id) || 'Person '+id).join(', ')
        || (entry.label==='Anwesenheit'?'Ohne zugeordnete Person':entry.label);
    }
    return {rows:rows.sort(sortRecords),crossing:crossing.sort(sortRecords),links:new Map(),missing:[]};
  }

  async function linkedPlanning(table,id) {
    const sources = new Map(await Promise.all(planning.map(async name=>[name,await read(name)])));
    const relationColumns = [
      ['Buchungen','Feinplanung','Feinplanung'],
      ['Feinplanung','Buchungen','Buchungen'],
      ['Feinplanung','Ausbildungen','Ausbildungen'],
      ['Ausbildungen','Feinplanung','Feinplanung']
    ];
    for (const [source,column] of relationColumns) required(sources.get(source),source,[column]);
    if (sources.get('Buchungen').columns.get('Buchungen')?.type==='link')
      relationColumns.push(['Buchungen','Buchungen','Buchungen']);

    const root = rowKey(table,id);
    if (!sources.get(table).rows.has(id)) throw Error('Der ausgewählte Datensatz ist nicht mehr lesbar.');
    const graph = new Map(), invalid = new Map(), records = new Map();
    for (const [name,source] of sources)
      for (const row of source.rows.values()) records.set(rowKey(name,row._id),record(name,source,row));

    function edge(start,end,description) {
      if (start===end) return;
      for (const [left,right] of [[start,end],[end,start]]) {
        if (!graph.has(left)) graph.set(left,new Map());
        const neighbours=graph.get(left);
        if (!neighbours.has(right)) neighbours.set(right,new Set());
        neighbours.get(right).add(description);
      }
    }

    for (const [name,column,target] of relationColumns) {
      const source=sources.get(name);
      for (const row of source.rows.values()) {
        const start=rowKey(name,row._id);
        for (const item of list(field(source,row,column))) {
          const linked=idOf(item);
          if (linked) edge(start,rowKey(target,linked),name+' → '+column);
          else invalid.set(start,name+' → '+column+' enthält einen nicht lesbaren Link.');
        }
      }
    }

    const bookings=sources.get('Buchungen'), details=sources.get('Feinplanung'), codes=new Map();
    for (const row of bookings.rows.values()) {
      const code=display(field(bookings,row,'Buchungs-ID')).trim();
      if (code) codes.set(code,[...(codes.get(code) ?? []),row._id]);
    }
    for (const row of details.rows.values()) {
      const detailKey=rowKey('Feinplanung',row._id);
      if ([...(graph.get(detailKey)?.keys() ?? [])].some(key=>key.startsWith('Buchungen:'))) continue;
      const code=display(field(details,row,'Ausbildungs-ID')).match(/^(.+)-\d+$/)?.[1];
      const parents=codes.get(code);
      if (parents?.length===1) edge(detailKey,rowKey('Buchungen',parents[0]),'Zuordnung über Buchungs-ID');
      else if (parents?.length>1) {
        const message='Buchungs-ID '+code+' ist mehrfach vorhanden.';
        invalid.set(detailKey,message);
        for (const parent of parents) invalid.set(rowKey('Buchungen',parent),message);
      }
    }

    const group = new Set([root]), missing = new Set();
    for (const key of group) {
      if (invalid.has(key)) missing.add(invalid.get(key));
      for (const linked of graph.get(key)?.keys() ?? []) {
        if (records.has(linked)) group.add(linked);
        else missing.add('Nicht lesbarer verknüpfter Datensatz: '+linked);
      }
    }
    const rows = [...group].map(key=>records.get(key)).sort((a,b)=>
      (a.key===root ? -1 : b.key===root ? 1 : planning.indexOf(a.table)-planning.indexOf(b.table) || sortRecords(a,b)));
    return {rows,links:new Map(rows.map(row=>[row.key,[...(graph.get(row.key) ?? [])].map(([key,via])=>({
      key,label:records.get(key)?.label ?? key,table:records.get(key)?.table,
      via:[...via].sort().join(' / ')
    })).sort((a,b)=>a.key.localeCompare(b.key))])),missing:[...missing].sort()};
  }

  function signature(preview) {
    return JSON.stringify([preview.rows,preview.crossing,preview.missing,[...preview.links]]);
  }

  function lock(value) {
    busy=value;
    get('delete-attendance-controls').disabled=value;
    get('delete-planning-controls').disabled=value;
    panel.inert=value;
  }

  function reset() { panel.replaceChildren();out.textContent=''; }

  function fillChoices() {
    const old=recordControl.value;
    const query=norm(search.value);
    const rows=(loaded ?? []).filter(row=>norm(caption(row)).includes(query));
    recordControl.replaceChildren(new Option(rows.length?'Bitte auswählen':'Keine passenden Datensätze',''),
      ...rows.slice(0,150).map(row=>new Option(caption(row),row.id)));
    recordControl.value=rows.slice(0,150).some(row=>row.id===old)?old:'';
    recordControl.disabled=!rows.length;
    return rows.length;
  }

  function appendAttendanceGroups(host,rows) {
    const groups=new Map();
    for(const row of rows){
      const key=JSON.stringify(row.people.length?row.people:[row.personLabel]);
      if(!groups.has(key))groups.set(key,{name:row.personLabel,rows:[]});
      groups.get(key).rows.push(row);
    }
    for(const {name,rows} of [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'de'))){
      const details=el('details');details.className='delete-person';
      const list=el('ul');
      for(const row of rows){
        list.append(el('li',[dateFormat(row.start),row.end!==row.start?dateFormat(row.end):'',row.status,row.id].filter(Boolean).join(' · ')));
      }
      details.append(el('summary',name+' · '+rows.length+(rows.length===1?' Eintrag':' Einträge')),list);
      host.append(details);
    }
  }

  function showPlanningRows(host,preview,picks) {
    const table=el('table');
    const header=table.createTHead().insertRow();
    for(const title of ['Auswahl','Tabelle','Datensatz','Von','Bis','Status','Verknüpfungen']){
      const th=el('th',title);th.scope='col';header.append(th);
    }
    const body=table.createTBody();
    for(const row of preview.rows){
      const tr=body.insertRow(),checkbox=el('input');checkbox.type='checkbox';
      checkbox.setAttribute('aria-label',row.table+' · '+caption(row)+' zum Löschen auswählen');
      tr.insertCell().append(checkbox);tr.insertCell().textContent=row.table;picks.set(row.key,checkbox);
      tr.insertCell().append(el('strong',row.label),el('br'),el('small',row.id));
      for(const text of [dateFormat(row.start),dateFormat(row.end),row.status || '—'])tr.insertCell().textContent=text;
      const target=tr.insertCell(),links=preview.links.get(row.key);
      if(!links.length){target.textContent='—';continue;}
      const details=el('details');details.className='delete-links';
      const list=el('ul');
      for(const link of links)list.append(el('li',(link.table?link.table+' · ':'')+link.label+' · '+link.via));
      details.append(el('summary',links.length+(links.length===1?' Verknüpfung':' Verknüpfungen')),list);
      target.append(details);
    }
    const wrap=el('div');wrap.className='delete-table-wrap';wrap.append(table);
    host.append(wrap);
  }

  function showPreview(preview,recheck,heading,allAttendance=false) {
    panel.replaceChildren(el('h3',heading));
    if (preview.missing.length) {
      const list=el('ul');
      for (const issue of preview.missing) list.append(el('li',issue));
      panel.append(el('p','Die Verknüpfungen sind unvollständig. Die Löschaktion ist gesperrt.'),list);
    }
    if (preview.crossing?.length) {
      const details=el('details');
      details.append(el('summary',preview.crossing.length+' ANW-Einträge reichen über den Zeitraum hinaus'));
      appendAttendanceGroups(details,preview.crossing);
      panel.append(details);
    }
    if (!preview.rows.length) {panel.append(el('p','Keine passenden Datensätze.'));return;}
    const picks=new Map();
    if(allAttendance)appendAttendanceGroups(panel,preview.rows);
    else showPlanningRows(panel,preview,picks);
    const summary=el('p'), actions=el('div');actions.className='actions';
    const apply=el('button','Endgültig löschen');apply.type='button';apply.className='delete-danger';
    const selection=()=>preview.rows.filter(row=>allAttendance || picks.get(row.key)?.checked);
    const update=()=>{
      const count=selection().length;
      summary.textContent=count+' von '+preview.rows.length+' Datensätzen zum Löschen ausgewählt.';
      apply.disabled=!count || !!preview.missing.length;
    };
    if (!allAttendance) {
      const all=el('button','Alle angezeigten auswählen');all.type='button';
      all.disabled=!!preview.missing.length;
      all.addEventListener('click',()=>{for(const box of picks.values())box.checked=true;update();});
      for (const box of picks.values()) {
        box.disabled=!!preview.missing.length;
        box.addEventListener('change',update);
      }
      actions.append(all);
    }
    actions.append(apply);
    apply.addEventListener('click',()=>void remove(preview,recheck,selection()));
    update();
    panel.append(summary,actions);
  }

  async function remove(preview,recheck,selected) {
    if (busy || !access.has('datensaetze-loeschen') || !selected.length || preview.missing.length) return;
    if (!window.confirm(selected.length+' ausgewählte Datensätze endgültig löschen? Die Löschung kann hier nicht rückgängig gemacht werden.')) return;
    lock(true);
    out.textContent='Auswahl und Verknüpfungen werden erneut geprüft …';
    const attempted=new Map();
    let failure='';
    try {
      if (signature(preview)!==signature(await recheck())) throw Error('Die Datensätze oder Verknüpfungen haben sich geändert. Bitte Vorschau neu erstellen.');
      for (const table of ['Abwesenheiten',...planning.slice().reverse()]) {
        for (const row of selected.filter(item=>item.table===table)) {
          if (!access.has('datensaetze-loeschen')) throw Error('Die Freigabe wurde geändert.');
          if (!attempted.has(table)) attempted.set(table,[]);
          attempted.get(table).push(row.id);
          out.textContent='Datensätze werden gelöscht …';
          const result=await sdk.deleteRow({tableName:table,rowId:row.id});
          if (result?.error || result?.data?.error || result?.success===false || result?.data?.success===false)
            throw Error('BwTable hat eine Löschung in „'+table+'“ abgelehnt.');
        }
      }
    } catch (error) { failure=error.message || 'Die Löschung wurde unterbrochen.'; }

    let confirmed=0, unverified=0;
    for (const [table,ids] of attempted) {
      try {
        const remaining=(await read(table)).rows;
        confirmed+=ids.filter(id=>!remaining.has(id)).length;
        unverified+=ids.filter(id=>remaining.has(id)).length;
      } catch { unverified+=ids.length; }
    }
    panel.replaceChildren();
    if (attempted.size && loaded) {
      try {
        const source=await read(tableControl.value);
        loaded=[...source.rows.values()].map(row=>record(tableControl.value,source,row)).sort(sortRecords);
      } catch { loaded=undefined; }
      fillChoices();
    }
    out.textContent=(failure?failure+' ':'')+confirmed+' von '+selected.length+' Löschungen bestätigt.'
      +(unverified?' '+unverified+' aufgerufene Löschungen konnten nicht bestätigt werden.':'')
      +(confirmed<selected.length?' Bitte eine neue Vorschau erstellen.':'');
    lock(false);
  }

  async function prepare(recheck,heading,allAttendance=false) {
    if (busy) return;
    reset();
    lock(true);
    out.textContent='Datensätze werden geprüft …';
    try {
      const preview=await recheck();
      showPreview(preview,recheck,heading,allAttendance);
      out.textContent='';
    } catch (error) { out.textContent=error.message || 'Vorschau konnte nicht geladen werden.'; }
    finally {lock(false);}
  }

  get('delete-attendance').addEventListener('submit',event=>{
    event.preventDefault();
    const from=get('delete-from').value,to=get('delete-to').value;
    if (!from || !to || from>to) {reset();out.textContent='Bitte einen gültigen Zeitraum eingeben.';return;}
    void prepare(()=>attendance(from,to),'ANW · '+dateFormat(from)+' bis '+dateFormat(to),true);
  });

  get('delete-load').addEventListener('click',async()=>{
    if (busy) return;
    reset();
    lock(true);
    const table=tableControl.value;
    out.textContent='Datensätze werden geladen …';
    try {
      const source=await read(table);
      loaded=[...source.rows.values()].map(row=>record(table,source,row)).sort(sortRecords);
      const count=fillChoices();
      out.textContent=count>150 ? 'Die ersten 150 Treffer sind sichtbar. Suche eingrenzen.' : count+' Datensätze gefunden.';
    } catch(error) {
      loaded=undefined;fillChoices();
      out.textContent=error.message || 'Datensätze konnten nicht geladen werden.';
    } finally {lock(false);}
  });
  tableControl.addEventListener('change',()=>{loaded=undefined;fillChoices();reset();});
  search.addEventListener('input',()=>{
    reset();
    const count=fillChoices();
    if (loaded) out.textContent=count>150?'Die ersten 150 Treffer sind sichtbar. Suche eingrenzen.':count+' passende Datensätze.';
  });
  for (const field of [recordControl,get('delete-from'),get('delete-to')]) field.addEventListener('change',reset);
  get('delete-planning').addEventListener('submit',event=>{
    event.preventDefault();
    const table=tableControl.value,id=recordControl.value;
    if (planning.includes(table) && id) void prepare(()=>linkedPlanning(table,id),'Verknüpfte Datensätze · '+table);
  });
  if (access.has('personen-loeschen')) {
    const personTable='2Kp Personal';
    const personTableId="CD91";
    const tableLinks={
  "Module": [
    "2.Kp Personal",
    "Ausbilder"
  ],
  "Unterricht": [
    "Ausbilder",
    "Offene_Unterrichte"
  ],
  "Planen": [
    "2Kp Personal_Teilnehmer",
    "2Kp Personal_Ausbilder"
  ],
  "Kalender": [
    "Teilnehmer"
  ],
  "Korrekturanfragen": [],
  "ARAA intern Users": [],
  "2.EloKaBtl 912 ARAA Users": [],
  "Buchungen": [
    "Teilnehmer"
  ],
  "Feinplanung": [
    "Teilnehmer",
    "Ausbilder"
  ],
  "Ausbildungen": [
    "2Kp Personal_Teilnehmer",
    "2Kp Personal_Ausbilder"
  ],
  "Anfragen_Ausbildungen": [
    "2Kp Personal_Teilnehmer"
  ],
  "Rollen": [
    "Absolviert"
  ],
  "IT-Ausstattung": [
    "Verantwortlicher"
  ],
  "Räume": [],
  "Anwesenheitsübersicht": [],
  "Abwesenheiten": [
    "2Kp Personal_Mitarbeiter"
  ],
  "Passwoerter": [],
  "Ausbildungsvorlagen": [],
  "Token": [
    "Benutzer_link"
  ],
  "Zugriffsmatrix": [
    "Nutzer"
  ],
  "Rechte_Rollen": [],
  "Feedback": [],
  "Verwaltungsaufgaben": [],
  "Informationen": [
    "Personen",
    "Melden bei",
    "Meldepflichtige"
  ],
  "Aufgaben": [
    "Für",
    "Ersteller"
  ],
  "Aufgabenrueckmeldungen": [
    "An",
    "Ersteller"
  ],
  "Personal_Favoriten": [
    "Nutzer"
  ],
  "Personal_Vorlagen": [],
  "SU_Buchungen": [
    "PersNr"
  ],
  "SLP": [
    "Name"
  ],
  "begründende Unterlagen": [],
  "Dienstposten": [
    "PersNr"
  ],
  "Laufbahnausb": [
    "2Kp Personal"
  ],
  "Meldelisten": [
    "Meldepflichtige"
  ],
  "Wachplan": [
    "Name"
  ],
  "Links": [],
  "Formulare": [],
  "KTF_komplett_BAZ": [
    "2Kp Personal"
  ],
  "Vorhaben": [],
  "Einschiffungslisten": [
    "Name"
  ],
  "Hafenplanung": [],
  "KTF_Personalübersicht": [
    "Name1"
  ],
  "Personalübersicht_alt": [
    "Name"
  ]
};
    const sharedTables=new Set(['Module','Unterricht','Rollen','IT-Ausstattung','Dienstposten','Personal_Vorlagen','Meldelisten']);
    const form=get('delete-person-form'), picker=get('delete-person-picker'), load=get('delete-person-load');
    const status=get('delete-person-status'), result=get('delete-person-preview');
    let running=false;
    form.hidden=false;

    function threshold() {
      const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const [year,month,date]=current.split('-').map(Number);
      const oldYear=year-5;
      const last=new Date(Date.UTC(oldYear,month,0)).getUTCDate();
      return oldYear+'-'+String(month).padStart(2,'0')+'-'+String(Math.min(last,date)).padStart(2,'0');
    }
    function inactive(source,row) {
      const date=day(field(source,row,'inaktiv'));
      return /^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=threshold();
    }
    function personLinks(value) {
      return [...new Set(list(value).flatMap(item=>{
        if (Array.isArray(item)) return personLinks(item);
        if (Array.isArray(item?.rows)) return personLinks(item.rows);
        const id=idOf(item);
        if (!id) throw Error('Eine Personenverknüpfung hat keine lesbare Zeilen-ID.');
        return [id];
      }))].sort();
    }
    async function readPersonScope(table,known) {
      const source=await read(table);
      required(source,table,known);
      const columns=[...source.columns.values()].filter(column=>{
        if (known.includes(column.name) && column.type!=='link')
          throw Error('„'+table+' → '+column.name+'“ ist keine Verknüpfung mehr.');
        const endpoints=[column.data?.table_id,column.data?.other_table_id];
        if (known.includes(column.name) && endpoints.every(Boolean) && !endpoints.includes(personTableId))
          throw Error('Das Ziel von „'+table+' → '+column.name+'“ hat sich geändert.');
        return column.type==='link' && (known.includes(column.name)||endpoints.includes(personTableId));
      });
      return {table,source,columns};
    }
    async function planPerson(id) {
      const staff=await read(personTable);
      required(staff,personTable,['inaktiv']);
      const person=staff.rows.get(id);
      if (!person || !inactive(staff,person)) throw Error('Die Person erfüllt die Fünfjahresfrist nicht mehr.');
      const ownLabel=[field(staff,person,'Vorname'),field(staff,person,'Name')].map(display).filter(Boolean).join(' ');
      const entries=[];
      for (const [table,known] of Object.entries(tableLinks)) {
        const {source,columns}=await readPersonScope(table,known);
        for (const row of source.rows.values()) {
          const linked=columns.map(column=>[column.name,personLinks(field(source,row,column.name))]);
          const targets=linked.filter(([,people])=>people.includes(id)).map(([name])=>name);
          if (!targets.length) continue;
          const other=linked.some(([,people])=>people.some(otherId=>otherId!==id));
          const mode=other||sharedTables.has(table)?'unlink':'delete';
          const label=['Name','Bezeichnung','Ausbildungsbezeichnung','Titel','Beginn'].map(name=>display(field(source,row,name))).find(Boolean)||'Datensatz';
          entries.push({table,id:row._id,mode,targets,linked,label,modified:row._mtime??''});
        }
      }
      entries.sort((a,b)=>a.table.localeCompare(b.table,'de')||a.id.localeCompare(b.id));
      entries.push({table:personTable,id,mode:'delete',targets:[],linked:[],label:ownLabel,modified:person._mtime??''});
      return entries;
    }
    function setRunning(value) {
      running=value;
      load.disabled=value;
      picker.disabled=value||!picker.options.length;
      for (const button of form.querySelectorAll('button:not(#delete-person-load)')) button.disabled=value;
    }
    function verify(response) {
      if (!response||response.error||response.data?.error||response.success===false||response.data?.success===false||Number(response.status)>=400)
        throw Error('BwTable hat die Änderung abgelehnt.');
    }
    load.onclick=async()=>{
      if(running)return;
      setRunning(true);
      picker.replaceChildren();
      result.replaceChildren();
      status.textContent='Inaktive Personen werden geladen …';
      try{
        const staff=await read(personTable);
        required(staff,personTable,['inaktiv']);
        const options=[...staff.rows.values()].filter(row=>inactive(staff,row)).map(row=>{
          const name=['Name','Vorname'].map(key=>display(field(staff,row,key))).filter(Boolean).join(', ');
          return new Option((name||row._id)+' · inaktiv seit '+dateFormat(day(field(staff,row,'inaktiv'))),row._id);
        }).sort((a,b)=>a.text.localeCompare(b.text,'de'));
        if(options.length)picker.replaceChildren(new Option('Person auswählen',''),...options);
        status.textContent=options.length?options.length+' Personen erfüllen die Fünfjahresfrist.':'Keine Person erfüllt die Fünfjahresfrist.';
      }catch(error){status.textContent=error.message;}finally{setRunning(false);}
    };
    picker.onchange=()=>result.replaceChildren();
    form.onsubmit=async event=>{
      event.preventDefault();
      if(running||!picker.value)return;
      const id=picker.value;
      setRunning(true);
      result.replaceChildren();
      status.textContent='Tabellen und Personenverknüpfungen werden geprüft …';
      try{
        const entries=await planPerson(id);
        const groups=new Map();
        for(const row of entries){
          if(!groups.has(row.table))groups.set(row.table,[]);
          groups.get(row.table).push(row);
        }
        for(const [table,group] of groups){
          const details=el('details'), list=el('ul');
          details.append(el('summary',table+' · '+group.length+' betroffen'));
          for(const row of group)list.append(el('li',row.label+' · '+row.id+' · '+(row.mode==='delete'?'ganzen Datensatz löschen':'Person aus '+row.targets.join(', ')+' entfernen')));
          details.append(list);
          result.append(details);
        }
        const confirm=el('button','Person und bestätigte Datensätze endgültig löschen');
        confirm.type='button';
        result.append(confirm);
        status.textContent=entries.length+' betroffene Datensätze gefunden. Prüfe die Vorschau.';
        confirm.onclick=async()=>{
          if(running||picker.value!==id||!access.has('personen-loeschen')||!access.has('datensaetze-loeschen'))return;
          if(!window.confirm('Die Person und die in der Vorschau markierten Datensätze endgültig löschen?'))return;
          setRunning(true);
          status.textContent='Vorschau wird vor der Ausführung erneut geprüft …';
          let completed=0;
          try{
            const fresh=await planPerson(id);
            if(JSON.stringify(fresh)!==JSON.stringify(entries))throw Error('Die Daten haben sich geändert. Bitte die Vorschau neu erstellen.');
            for(const row of fresh){
              if(row.mode==='delete')verify(await sdk.deleteRow({tableName:row.table,rowId:row.id}));
              else for(const column of row.targets)verify(await sdk.deleteLink({tableName:row.table,rowId:row.id,linkColumnName:column,otherRowId:id}));
              completed++;
            }
            picker.remove(picker.selectedIndex);
            status.textContent=completed+' Datensätze verarbeitet. Die Person wurde gelöscht.';
          }catch(error){
            status.textContent=error.message+(completed?' '+completed+' Datensätze wurden bereits verarbeitet.':'')+' Bitte neu prüfen.';
          }finally{result.replaceChildren();setRunning(false);}
        };
      }catch(error){status.textContent=error.message;}finally{setRunning(false);}
    };
  }
})();
