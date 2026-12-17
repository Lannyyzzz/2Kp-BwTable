'use strict';

globalThis.bwWachplan = (() => {
  const tableName = 'Wachplan';
  const kinds = ['OVWA', 'KvD', 'Wachmannschaft'];
  const stateOptions = ['Offen', 'Genehmigt', 'Abgelehnt', 'Zurückgezogen'];
  const values = {
    Datum: ['0000', {}],
    Art: ['vLqZ', {567598:'OVWA',180184:'KvD',735191:'Wachmannschaft'}],
    Name: ['2AkS', {}],
    Buchungsart: ['LqXc', {358585:'Selbstbuchung',534548:'Eingetragen',924123:'Storniert'}],
    Dienstbezug: ['k57K', {}],
    Antragsstatus: ['0W8O', {692209:'Offen',177499:'Genehmigt',571522:'Abgelehnt',365555:'Zurückgezogen'}]
  };
  const id = value => value?.row_id ?? value?._id ?? value?.id ?? value;
  const personIds = row => (Array.isArray(row?.Name) ? row.Name : [row?.Name]).map(id).filter(Boolean);
  const localDate = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(date);
  const today = () => localDate(new Date());
  const day = value => String(value ?? '').slice(0,10);
  const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
  const addDays = (value,count) => {
    const date=new Date(value+'T00:00:00Z');
    date.setUTCDate(date.getUTCDate()+count);
    return date.toISOString().slice(0,10);
  };
  const weekday = value => (new Date(value+'T00:00:00Z').getUTCDay()+6)%7;
  const monday = value => addDays(value,-weekday(value));
  const weekLabel = start => {
    const thursday = addDays(start,3);
    const year = thursday.slice(0,4);
    const first = monday(year+'-01-04');
    const week = 1+Math.round((Date.parse(start)-Date.parse(first))/604800000);
    return 'KW '+week+' · '+year;
  };
  const dateLabel = value => validDay(value) ? value.split('-').reverse().join('.') : '—';
  const isService = row => !row.Dienstbezug && !row.Antragsstatus && validDay(day(row.Datum)) &&
    kinds.includes(row.Art) && row.Buchungsart !== 'Storniert';
  const services = rows => rows.filter(isService).sort((a,b) => day(a.Datum).localeCompare(day(b.Datum)) ||
    kinds.indexOf(a.Art)-kinds.indexOf(b.Art));
  const requests = rows => rows.filter(row => row.Dienstbezug && stateOptions.includes(row.Antragsstatus));
  const open = rows => services(rows).filter(row => day(row.Datum)>=today() && !personIds(row).length);
  function groupedDays(rows){
    const byDay = new Map();
    for(const row of rows){
      const date=day(row.Datum);
      if(!byDay.has(date))byDay.set(date,[]);
      byDay.get(date).push(row);
    }
    return byDay;
  }
  async function read(sdk){
    const rows=[];
    let hasStatus=false,hasReference=false;
    const columns=new Map();
    for(let start=0;;){
      const {data}=await sdk.listRows({tableName,start,limit:100});
      if(!Array.isArray(data?.results))throw Error('Die Tabelle Wachplan konnte nicht gelesen werden.');
      const metadata=Array.isArray(data.metadata)?data.metadata:[];
      hasStatus ||= metadata.some(column=>column.name==='Antragsstatus');
      hasReference ||= metadata.some(column=>column.name==='Dienstbezug');
      for(const column of metadata)columns.set(column.name,column);
      const decode=Object.entries(values).map(([field,[key,fallback]])=>{
        const column=columns.get(field);
        const names=new Map((column?.data?.options??column?.options??[]).map(option=>[String(option.id),option.name]));
        return [field,column?.key??key,value=>names.get(String(value?.id??value))??
          fallback[value?.id??value]??value?.name??value];
      });
      for(const source of data.results){
        hasStatus ||= (Object.hasOwn(source,'Antragsstatus')||Object.hasOwn(source,values.Antragsstatus[0]));
        hasReference ||= (Object.hasOwn(source,'Dienstbezug')||Object.hasOwn(source,values.Dienstbezug[0]));
        const row={_id:source._id};
        for(const [field,key,format] of decode){
          const value=source[field]??(key?source[key]:undefined);
          row[field]=field==='Name'?value:format(value);
        }
        rows.push(row);
      }
      if(data.results.length<100)break;
      start+=data.results.length;
    }
    return {rows,requestsAvailable:hasStatus&&hasReference};
  }
  const update = (sdk,rowId,rowData) => sdk.updateRow({tableName,rowId,rowData});
  async function add(sdk,rowData){
    const response=await sdk.addRow({tableName,rowData});
    const rowId=response?.data?.row?._id;
    if(!rowId)throw Error('BwTable hat die neue Zeile nicht bestätigt. Bitte aktualisieren.');
    return rowId;
  }
  const changeLink = (sdk,method,rowId,personId) => sdk[method]({tableName,rowId,linkColumnName:'Name',otherRowId:personId});
  function requireRequestFields(data){
    if(!data.requestsAvailable)throw Error('Bitte Dienstbezug und Antragsstatus in Wachplan zum Anzeigen freigeben.');
  }
  async function createNeed(sdk,dates,counts){
    const {rows}=await read(sdk);
    const existing=services(rows);
    let created=0;
    for(const date of dates){
      for(const kind of kinds){
        const current=existing.filter(row=>day(row.Datum)===date&&row.Art===kind).length;
        for(let slot=current;slot<(counts[kind]||0);slot++){
          await add(sdk,{Datum:date,Art:kind});
          created++;
        }
      }
    }
    return created;
  }
  async function cancelNeed(sdk,rowId){
    const {rows}=await read(sdk);
    const slot=services(rows).find(row=>row._id===rowId);
    if(!slot)throw Error('Der Dienstplatz ist nicht mehr verfügbar.');
    await update(sdk,rowId,{Buchungsart:'Storniert'});
    if(services((await read(sdk)).rows).some(row=>row._id===rowId))throw Error('Das Entfernen wurde nicht bestätigt.');
  }
  async function assign(sdk,rowId,personId,booking='Eingetragen',expected){
    const {rows}=await read(sdk);
    const service=services(rows).find(row=>row._id===rowId);
    if(!service)throw Error('Der Dienstplatz ist nicht mehr verfügbar.');
    const before=personIds(service);
    if(expected!==undefined && before.join()!==expected.join())throw Error('Die Besetzung hat sich geändert. Bitte erneut öffnen.');
    const removed=before.filter(old=>old!==personId);
    for(const old of removed)await changeLink(sdk,'deleteLink',rowId,old);
    try{
      if(personId && !before.includes(personId))await changeLink(sdk,'addLink',rowId,personId);
    }catch(error){
      const current=(await read(sdk)).rows.find(row=>row._id===rowId);
      if(current && !personIds(current).length && removed.length===1){
        try{await changeLink(sdk,'addLink',rowId,removed[0]);}catch{}
      }
      throw error;
    }
    const saved=(await read(sdk)).rows.find(row=>row._id===rowId);
    if(!saved || personIds(saved).join()!==(personId||''))throw Error('Die Besetzung wurde nicht eindeutig bestätigt. Bitte den Platz prüfen.');
    const type=personId?booking:null;
    await update(sdk,rowId,{Buchungsart:type});
    const confirmed=services((await read(sdk)).rows).find(row=>row._id===rowId);
    if(!confirmed || personIds(confirmed).join()!==(personId||'') || (confirmed.Buchungsart||null)!==type)
      throw Error('Die gespeicherte Besetzung konnte nicht bestätigt werden. Bitte aktualisieren.');
  }
  async function apply(sdk,slotId,personId){
    const data=await read(sdk);
    requireRequestFields(data);
    const slot=open(data.rows).find(row=>row._id===slotId);
    if(!slot)throw Error('Der Dienstplatz ist nicht mehr offen.');
    const existing=data.rows.find(row=>row.Dienstbezug===slotId && personIds(row).includes(personId) &&
      !['Abgelehnt','Zurückgezogen'].includes(row.Antragsstatus));
    if(existing?.Antragsstatus)throw Error('Für diesen Platz hast du bereits einen Antrag.');
    const rowId=existing?._id||await add(sdk,{Datum:day(slot.Datum),Dienstbezug:slotId});
    if(!existing)await changeLink(sdk,'addLink',rowId,personId);
    const pending=(await read(sdk)).rows.find(row=>row._id===rowId);
    if(!pending || pending.Dienstbezug!==slotId || personIds(pending).join()!==personId)
      throw Error('Der Antrag konnte vor dem Speichern nicht bestätigt werden.');
    await update(sdk,rowId,{Art:slot.Art,Antragsstatus:'Offen'});
    const saved=(await read(sdk)).rows.find(row=>row._id===rowId);
    if(saved?.Antragsstatus!=='Offen'||saved.Art!==slot.Art)throw Error('Der Antrag wurde nicht bestätigt.');
  }
  async function decide(sdk,requestId,status){
    if(!['Genehmigt','Abgelehnt'].includes(status))throw Error('Ungültige Entscheidung.');
    const data=await read(sdk);
    requireRequestFields(data);
    const request=requests(data.rows).find(row=>row._id===requestId);
    const previouslyApproved=status==='Genehmigt' && request?.Antragsstatus==='Genehmigt';
    if(request?.Antragsstatus!=='Offen' && !previouslyApproved)throw Error('Der Antrag wurde bereits bearbeitet.');
    const slot=services(data.rows).find(row=>row._id===request.Dienstbezug);
    const [personId]=personIds(request);
    if(status==='Abgelehnt' && slot?.Buchungsart==='Selbstbuchung' && personIds(slot).includes(personId)){
      throw Error('Die Person ist bereits für diesen Platz eingetragen. Bitte die Genehmigung abschließen oder zuerst die Besetzung korrigieren.');
    }
    if(status==='Genehmigt' && !previouslyApproved){
      if(!slot||day(slot.Datum)<today()||!personId)throw Error('Der Dienstplatz oder die Person ist nicht mehr verfügbar.');
      const current=personIds(slot);
      if(current.length && current.join()!==personId)throw Error('Der Platz ist bereits anderweitig besetzt.');
      await assign(sdk,slot._id,personId,'Selbstbuchung',current);
    }
    if(!previouslyApproved)await update(sdk,requestId,{Antragsstatus:status});
    const rows=(await read(sdk)).rows;
    if(rows.find(row=>row._id===requestId)?.Antragsstatus!==status)throw Error('Die Entscheidung wurde nicht bestätigt.');
    if(status==='Genehmigt'){
      const competing=items=>requests(items).filter(row=>row.Dienstbezug===request.Dienstbezug &&
        row.Antragsstatus==='Offen' && !personIds(row).includes(personId));
      try{
        for(const row of competing(rows))await update(sdk,row._id,{Antragsstatus:'Abgelehnt'});
        if(competing((await read(sdk)).rows).length)throw Error('Es sind weiterhin Konkurrenzanträge offen.');
      }catch(error){
        throw Error('Der Antrag ist genehmigt. Andere Anträge konnten nicht vollständig abgelehnt werden. Unter „Genehmigt“ kann der Vorgang fortgesetzt werden.',{cause:error});
      }
    }
  }
  return {kinds,today,day,validDay,addDays,weekday,monday,weekLabel,dateLabel,personIds,services,
    requests,open,groupedDays,read,createNeed,cancelNeed,assign,apply,decide};
})();
