'use strict';

globalThis.bwEintragungslisten = (() => {
  const tableName = 'Informationen';
  const peopleTable = '2Kp Personal';
  const open = 'Eintragung offen';
  const fields = {Titel:'0000', Art:'HgnN', Status:'DMNK', Text:'0fb4', Datum:'Pj2m',
    Ort:'CUfX', 'Melden bei':'05kn', Meldepflichtige:'rYlF'};
  const collator = new Intl.Collator('de', {sensitivity:'base'});
  const text = value => String(value?.text ?? value?.name ?? value ?? '').trim();
  const links = value => Array.isArray(value) ? value : value ? [value] : [];
  const linkId = value => typeof value === 'string' ? value : value?.row_id ?? value?._id ?? value?.id;
  const ids = value => [...new Set(links(value).map(linkId).filter(Boolean))];
  const selection = value => value?.name ?? value?.id ?? value;
  function element(tag, label, cls) {
    const node = document.createElement(tag);
    if (label != null) node.textContent = label;
    if (cls) node.className = cls;
    return node;
  }
  function button(label, action) {
    const control = element('button', label);
    control.type = 'button';
    control.addEventListener('click', action);
    return control;
  }
  function checked(response) {
    if (response?.error || response?.data?.error || response?.success === false) {
      throw Error('BwTable hat die Aktion abgelehnt.');
    }
    return response?.data;
  }
  async function read(sdk, table) {
    const rows = [], columns = new Map();
    for (let start=0;;) {
      const data = checked(await sdk.listRows({tableName:table,start,limit:100}));
      if (!Array.isArray(data?.results)) throw Error('Lesefreigabe für „'+table+'“ prüfen.');
      for (const column of data.metadata ?? []) columns.set(column.name, column);
      rows.push(...data.results);
      if (data.results.length<100) return {rows,columns};
      start += data.results.length;
    }
  }
  function connect({sdk, personId, has, ownName}) {
    let rows = [], people = new Map(), pending, changing = false;
    const may = code => !!personId && has('eintragungslisten-'+code);
    const canSeeNames = row => may('ansehen') && (may('namen') || row.stations.includes(personId));
    const permitted = right => {
      if (!may(right)) throw Error('Für diese Aktion fehlt die Freigabe.');
    };

    async function readLists() {
      const data = await read(sdk,tableName);
      function value(raw, name) {
        return raw[name] ?? raw[data.columns.get(name)?.key ?? fields[name]];
      }
      const artOptions = data.columns.get('Art')?.data?.options ?? data.columns.get('Art')?.options ?? [];
      return data.rows.filter(row => {
        const art = selection(value(row,'Art'));
        const label = artOptions.find(option=>String(option.id)===String(art))?.name ?? art;
        return row._id && (label==='Meldung' || String(label)==='985851') && text(value(row,'Status'))===open;
      }).map(raw => {
        const participantField = data.columns.get('Meldepflichtige')?.key ?? fields.Meldepflichtige;
        if (data.columns.size && !data.columns.has('Meldepflichtige') &&
            !Object.hasOwn(raw,'Meldepflichtige') && !Object.hasOwn(raw,participantField)) {
          throw Error('Lesefreigabe für „Informationen → Meldepflichtige“ prüfen.');
        }
        const stationLinks = value(raw,'Melden bei');
        const members = value(raw,'Meldepflichtige');
        return {id:raw._id, title:text(value(raw,'Titel')) || 'Eintragungsliste',
          note:text(value(raw,'Text')), date:text(value(raw,'Datum')).slice(0,10), place:text(value(raw,'Ort')),
          stations:ids(stationLinks), stationLinks:links(stationLinks), memberLinks:links(members), members:ids(members)};
      });
    }
    const labelFromLink = (list,id) => {
      const link = list.find(entry=>linkId(entry)===id);
      return text(link?.display_value ?? link?.displayValue ?? link?.name);
    };
    const station = row => row.stations.map(id=>people.get(id) || labelFromLink(row.stationLinks,id) || 'Meldestelle').join(', ') || 'Ohne Meldestelle';
    const name = (row,id) => people.get(id) || labelFromLink(row.memberLinks,id) ||
      (id===personId ? ownName?.() || 'Eigener Eintrag' : 'Verknüpfte Person');
    const names = row => row.members.map(id=>name(row,id)).sort(collator.compare);

    async function load() {
      if (pending) return pending;
      pending = (async()=>{
        rows = await readLists();
        const needPeople = rows.some(canSeeNames) || ['erstellen','hinzufuegen','entfernen'].some(may);
        if (!needPeople || people.size) return;
        try {
          const {rows: records,columns} = await read(sdk,peopleTable);
          const title = columns.get('DGrad');
          const grades = title?.data?.options ?? title?.options ?? [];
          people = new Map(records.filter(row=>row._id).map(row=>{
            const rank = selection(row.DGrad ?? row[title?.key ?? '5VXY']);
            const grade = grades.find(option=>String(option.id)===String(rank))?.name ?? (typeof rank === 'string' && !/^\d+$/.test(rank) ? rank : '');
            const full = [grade,row.Vorname ?? row[columns.get('Vorname')?.key ?? 'j3t1'],row.Name ?? row[columns.get('Name')?.key ?? '0000']].filter(Boolean).join(' ');
            return [row._id,full];
          }).filter(([,label])=>label));
        } catch { /* Link labels still support display if the personnel table is restricted. */ }
      })().finally(()=>{pending=undefined;});
      return pending;
    }
    async function write(action, verify) {
      if (changing) throw Error('Eine Änderung wird bereits gespeichert.');
      changing = true;
      try {
        if (pending) await pending;
        rows = await readLists();
        const id = await action();
        rows = await readLists();
        if (verify && !verify(id)) throw Error('BwTable hat die Änderung beim erneuten Lesen nicht bestätigt. Bitte aktualisieren.');
      } finally { changing = false; }
    }
    const current = id => {
      const row = rows.find(item=>item.id===id);
      if (!row) throw Error('Die Eintragungsliste ist nicht mehr offen oder verfügbar.');
      return row;
    };
    async function change(rowId, peopleIds, add, own=false) {
      permitted(own?'selbst':add?'hinzufuegen':'entfernen');
      const selected = [...new Set(peopleIds.filter(Boolean))];
      if (!selected.length) throw Error('Bitte eine Person auswählen.');
      if (own && (selected.length!==1 || selected[0]!==personId)) throw Error('Nur der eigene Eintrag ist erlaubt.');
      if (add && !own && selected.some(id=>!people.has(id))) throw Error('Mindestens eine Person ist nicht mehr verfügbar.');
      return write(async()=>{
        const row = current(rowId);
        for (const otherRowId of selected) {
          if (row.members.includes(otherRowId)===add) continue;
          checked(await sdk[add?'addLink':'deleteLink']({tableName,rowId,linkColumnName:'Meldepflichtige',otherRowId}));
        }
      },()=>{
        const row=rows.find(item=>item.id===rowId);
        return !!row && selected.every(id=>row.members.includes(id)===add);
      });
    }
    async function create({title,stationId,note,date,place}) {
      permitted('erstellen');
      if (!title || !people.has(stationId)) throw Error('Titel und Meldestelle angeben.');
      return write(async()=>{
        const row = checked(await sdk.addRow({tableName,rowData:{
          Titel:title, Art:'Meldung', Status:'Entwurf', Text:note, ...(date?{Datum:date}:{}), Ort:place
        }}))?.row;
        if (!row?._id) throw Error('BwTable hat die neue Zeile nicht bestätigt. Bitte „Informationen“ vor dem erneuten Speichern prüfen.');
        try {
          checked(await sdk.addLink({tableName,rowId:row._id,linkColumnName:'Melden bei',otherRowId:stationId}));
          checked(await sdk.updateRow({tableName,rowId:row._id,rowData:{Status:open}}));
          return row._id;
        } catch (error) {
          throw Error('Die Liste konnte nicht geöffnet werden. Prüfe den Entwurf in „Informationen“. '+error.message);
        }
      },id=>rows.some(row=>row.id===id && row.stations.includes(stationId) && !row.members.length));
    }
    const removeList = rowId => {
      permitted('loeschen');
      return write(async()=>{
        current(rowId);
        checked(await sdk.deleteRow({tableName,rowId}));
      },()=>!rows.some(row=>row.id===rowId));
    };
    return {may, load, change, create, removeList, canSeeNames, station, name, names, ownName:row=>name(row,personId),
      rows:()=>rows, people:()=>people, own:row=>row.members.includes(personId),
      changeOwn:(row,add)=>change(row.id,[personId],add,true)};
  }

  function printList(row, data) {
    if (!data.may('pdf') || !data.canSeeNames(row)) return;
    if (document.getElementById('bw-listen-print')) return;
    const printable = element('section');
    printable.id = 'bw-listen-print';
    printable.append(element('h1',row.title),element('p',data.station(row)));
    const details = [row.date && row.date.split('-').reverse().join('.'),row.place].filter(Boolean).join(' · ');
    if (details) printable.append(element('p',details));
    const table = element('table'), heading = table.createTHead().insertRow();
    const title = element('th','Teilnehmer'); title.scope='col';
    heading.append(title);
    const body = table.createTBody();
    for (const name of data.names(row)) body.insertRow().insertCell().textContent=name;
    if (!row.members.length) body.insertRow().insertCell().textContent='Keine Eintragungen';
    printable.append(table);
    document.body.append(printable);
    document.body.classList.add('bw-listen-printing');
    const cleanup=()=>{
      document.body.classList.remove('bw-listen-printing');
      printable.remove();
    };
    window.addEventListener('afterprint',cleanup,{once:true});
    try { window.print(); } catch (error) { cleanup(); throw error; }
  }

  function downloadList(row,data) {
    if (!data.may('pdf') || !data.canSeeNames(row)) return;
    const date=row.date ? row.date.split('-').reverse().join('.') : '';
    const rows=[['Liste',row.title],['Meldestelle',data.station(row)]];
    if(date)rows.push(['Termin',date]);
    if(row.place)rows.push(['Ort',row.place]);
    rows.push([],['Teilnehmer']);
    rows.push(...data.names(row).map(name=>[name]));
    const url=URL.createObjectURL(bwRosterWorkbook(rows,'Eintragungsliste'));
    const link=element('a');
    link.href=url;
    link.download=(row.title.replace(/[\x00-\x1f<>:"/\\|?*]/g,'-').trim().slice(0,100) || 'Eintragungsliste')+'.xlsx';
    link.hidden=true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }

  function render(host, data, {dashboard=false, onChange, openNames=false}={}) {
    host.replaceChildren();
    if (!data.may('ansehen')) return;
    function groups(target, rows) {
      const grouped = new Map();
      for (const row of rows) {
        const title = data.station(row);
        const key = row.stations.length ? JSON.stringify([...row.stations].sort()) : '';
        if (!grouped.has(key)) grouped.set(key,{title,rows:[]});
        grouped.get(key).rows.push(row);
      }
      if (!grouped.size) {
        target.append(element('p','Keine Listen in diesem Bereich.'));
        return;
      }
      const grid = element('div',null,dashboard?'bw-listen-grid bw-listen-dashboard-grid':'bw-listen-grid');
      for (const {title,rows:stationRows} of [...grouped.values()].sort((a,b)=>collator.compare(a.title,b.title))) {
        const group = element('section',null,'bw-listen-station');
        group.append(element(dashboard?'h4':'h3',title));
        for (const row of stationRows.sort((a,b)=>collator.compare(a.title,b.title))) {
          const card = element('article',null,'bw-listen-card');
          const heading = element('div',null,'bw-listen-card-head');
          heading.append(element(dashboard?'h5':'h4',row.title));
          const actions = element('div',null,'bw-listen-card-actions');
          const own = data.own(row);
          const status = element('p',null,'bw-listen-status');
          status.setAttribute('role','status');
          if (data.may('selbst')) actions.append(button(own?'Mich austragen':'Mich eintragen',async event=>{
            const control=event.currentTarget;
            control.disabled=true;
            try {
              await data.changeOwn(row,!own);
              if(onChange) onChange();
              else render(host,data,{dashboard,onChange});
            } catch(error) {
              status.textContent=error.message;
              control.disabled=false;
            }
          }));
          if (!dashboard && data.may('pdf') && data.canSeeNames(row)) {
            const pdf=button('↓ PDF',()=>printList(row,data));
            pdf.title='Liste als PDF drucken oder speichern';
            pdf.setAttribute('aria-label',pdf.title);
            const excel=button('↓ X',()=>{
              try {
                downloadList(row,data);
                status.textContent='';
              } catch(error) { status.textContent=error.message; }
            });
            excel.title='Liste als Excel herunterladen';
            excel.setAttribute('aria-label',excel.title);
            excel.className='bw-listen-excel';
            actions.append(pdf,excel);
          }
          heading.append(actions);
          card.append(heading);
          const details = [row.date && row.date.split('-').reverse().join('.'),row.place].filter(Boolean).join(' · ');
          if (details) card.append(element('p',details));
          if (row.note) card.append(element('p',row.note));
          card.append(element('p',row.members.length+' eingetragen'));
          if (data.canSeeNames(row) && row.members.length) {
            const roster=element('details'), list=element('ul');
            roster.open=openNames;
            roster.append(element('summary','Namensliste'));
            for(const name of data.names(row)) list.append(element('li',name));
            roster.append(list);
            card.append(roster);
          } else if (own) {
            card.append(element('p','Eigener Eintrag: '+data.ownName(row)));
          }
          card.append(status);
          group.append(card);
        }
        grid.append(group);
      }
      target.append(grid);
    }
    if (!dashboard) { groups(host,data.rows()); return; }
    for (const [heading,joined] of [['Ich bin eingetragen',true],['Ich bin nicht eingetragen',false]]) {
      const block=element('section',null,'bw-listen-block');
      block.append(element('h3',heading));
      groups(block,data.rows().filter(row=>data.own(row)===joined));
      host.append(block);
    }
  }
  return {connect, render};
})();
