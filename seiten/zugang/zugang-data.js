'use strict';

globalThis.zugangData = (() => {
  const tableName = '2Kp Personal';
  const sections = [
    {title:'Stammdaten', fields:[
      {key:'0000', name:'Name', label:'Nachname', type:'text', required:true},
      {key:'j3t1', name:'Vorname', type:'text', required:true},
      {key:'5VXY', name:'DGrad', label:'Dienstgrad', type:'single-select'},
      {key:'q3gd', name:'DG_Grp', label:'Dienstgradgruppe', type:'single-select'},
      {key:'K1G0', name:'PersNr', label:'Personalnummer', type:'text', required:true},
      {key:'x12k', name:'PK', label:'Personenkennziffer', type:'text'},
      {key:'0s6g', name:'Geburtsdatum', type:'date'},
      {key:'2xd2', name:'Geschlecht', type:'single-select'},
      {key:'Ur6l', name:'Status', label:'Dienstverhältnis', type:'single-select'}
    ]},
    {title:'Dienstliche Zuordnung', fields:[
      {key:'eIXB', name:'Einheit', type:'single-select', preferred:'2./912'},
      {key:'fJfe', name:'Teileinheit', type:'single-select', required:true},
      {key:'73YD', name:'TE', label:'TE (Zuordnung)', type:'single-select'},
      {key:'GkJ4', name:'Fachbereich', type:'single-select'},
      {key:'e346', name:'Zugehörigkeit', type:'single-select'}
    ]},
    {title:'Kontakt und Konto', fields:[
      {key:'o91M', name:'E-Mail', label:'Dienstliche E-Mail', type:'email'},
      {key:'681e', name:'Benutzername', label:'BwTable-Konto', type:'collaborator'}
    ]}
  ];
  const fields = sections.flatMap(section=>section.fields);
  const scope = value=>String(value??'').trim();
  const normalized = value=>scope(value).normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('de');
  const accountIds = value=>(Array.isArray(value)?value:[value]).flatMap(account=>
    account && typeof account==='object' ? [account.email,account.contact_email,account.username,account.user_id,account.id] : [account]
  ).map(normalized).filter(Boolean);
  function columnsFor(metadata) {
    return new Map(fields.flatMap(field=>{
      const column=metadata.find(item=>item.key===field.key) ?? metadata.find(item=>item.name===field.name);
      if(!column || !column.name || column.type!==field.type)return [];
      const options=column.data?.options ?? column.options ?? [];
      return [[field.key,{...field,wireKey:column.key,wireName:column.name,
        options:(Array.isArray(options)?options:Object.values(options))
          .map(option=>scope(option?.name ?? option)).filter(Boolean)}]];
    }));
  }
  async function snapshot(sdk) {
    const rows=[];
    let columns=new Map();
    for(let start=0;;) {
      const result=await sdk.listRows({tableName,start,limit:100});
      if(!Array.isArray(result?.data?.results) || result.data.error)throw Error('2Kp Personal konnte nicht gelesen werden.');
      if(Array.isArray(result.data.metadata) && result.data.metadata.length)columns=columnsFor(result.data.metadata);
      rows.push(...result.data.results);
      if(result.data.results.length<100)break;
      start+=result.data.results.length;
    }
    for(const field of fields)if(field.required && !columns.has(field.key))
      throw Error('Bitte die Spalte „'+field.name+'“ in 2Kp Personal für diese Seite freigeben.');
    return {columns,rows};
  }
  function collaboratorChoices(result) {
    const raw=result?.data?.results ?? result?.data?.collaborators ?? result?.data?.users ?? result?.data;
    const entries=Array.isArray(raw)?raw:raw && typeof raw==='object'?Object.values(raw):[];
    const choices=new Map();
    for(const entry of entries) {
      const value=scope(entry?.email ?? entry?.contact_email ?? entry?.username ?? entry?.user_id ?? entry?.id);
      if(!value)continue;
      const name=scope(entry.name ?? entry.display_name ?? entry.full_name ?? entry.username) || value;
      choices.set(value,{label:name===value ? name : name+' ('+value+')',aliases:accountIds(entry)});
    }
    return choices;
  }
  function payloadFor(values,columns,accounts) {
    const rowData={};
    for(const field of fields) {
      const value=scope(values.get(field.key));
      if(!value) {
        if(field.required)throw Error('Bitte „'+(field.label??field.name)+'“ ausfüllen.');
        continue;
      }
      const column=columns.get(field.key);
      if(!column)throw Error('Die Spalte „'+field.name+'“ ist nicht mehr verfügbar.');
      if(column.type==='single-select' && !column.options.includes(value))
        throw Error('Der Auswahlwert für „'+(field.label??field.name)+'“ ist nicht mehr verfügbar.');
      if(column.type==='collaborator' && !accounts.has(value))
        throw Error('Bitte ein verfügbares BwTable-Konto wählen.');
      rowData[column.wireName]=column.type==='collaborator' ? [value] : value;
    }
    return rowData;
  }
  function duplicateFor(values,{columns,rows},accounts) {
    const read=(row,key)=>{
      const column=columns.get(key);
      return column ? row[column.wireName] ?? row[column.wireKey] : undefined;
    };
    for(const [key,label] of [['K1G0','Personalnummer'],['x12k','Personenkennziffer']]) {
      const value=normalized(values.get(key));
      if(value && rows.some(row=>normalized(read(row,key))===value))
        return {block:'Die '+label+' ist in 2Kp Personal bereits eingetragen.'};
    }
    const selected=scope(values.get('681e'));
    const aliases=new Set([normalized(selected),...(accounts.get(selected)?.aliases??[])].filter(Boolean));
    if(aliases.size && rows.some(row=>accountIds(read(row,'681e')).some(account=>aliases.has(account))))
      return {block:'Das ausgewählte BwTable-Konto ist bereits einem Personaleintrag zugeordnet.'};
    const name=normalized(values.get('0000')),given=normalized(values.get('j3t1'));
    const named=rows.some(row=>normalized(read(row,'0000'))===name && normalized(read(row,'j3t1'))===given);
    return {named};
  }
  return {tableName,sections,snapshot,collaboratorChoices,payloadFor,duplicateFor};
})();
