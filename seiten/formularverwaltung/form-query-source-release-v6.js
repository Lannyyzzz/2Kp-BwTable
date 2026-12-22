'use strict';

globalThis.formQuerySource=(()=>{
 const list=value=>Array.isArray(value)?value:value==null?[]:[value];
 const {compile,joinRelations,readRelations,search,noValue,listOps,predicate,linkIds}=personalQuery;
 const sourceConfig=dashboardQueryConfig.querySources;
 function rolesFor({matrixRows,definitions,person,user,sdk,read}){
   const {roleIds,templateIds,visible}=queryTemplateAccess;
   const scopes=['Abfrage-Assistent','Dashboard'].map(page=>{
     const config={page,pageAliases:page==='Abfrage-Assistent'?['Personal']:[],link:'Nutzer',defaults:{}};
     const {assigned,admin,fallback}=bwResolvePageRoles({config,matrixRows,definitions,person});
     const grants=new Set(assigned.flatMap(entry=>bwGrantCodes(entry,config)));
     const has=code=>!fallback&&(admin||grants.has(code)||
       page==='Dashboard'&&code==='personal-vorlagen-laden'&&
       (grants.has('arbeitsbereich-ansehen')||grants.has('arbeitsbereich-bearbeiten')));
     return {has,admin,templateIds:templateIds(assigned),templateRoleIds:roleIds(assigned)};
   });
   const visibility=(row,scope)=>visible({_id:row.id},row.named.Zugrifffuer??row.named['Zugriff für']??row.cells.f8Yf,scope);
   async function templates(){
     if(!scopes.some(scope=>scope.has('personal-vorlagen-laden')))return [];
     const {rows}=await read('Personal_Vorlagen');
     return rows.filter(row=>scopes.some(scope=>visibility(row,scope))&&attachment(row));
   }
   function attachment(row){return list(row.named.Datei??row.cells.vnC0).find(file=>file?.url);}
   async function load(id){
     const row=(await templates()).find(row=>row.id===id);
     if(!row)throw Error('Diese Abfrage ist nicht mehr verfügbar oder für dein Konto freigegeben.');
     const url=new URL(attachment(row).url,location.href);
     const origins=new Set([location.origin]);
     for(const address of [sdk.options?.server,document.referrer])if(address){
       try{origins.add(new URL(address).origin);}catch{}
     }
     if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!origins.has(url.origin))
       throw Error('Die Abfrage hat keine gültige BwTable-Dateiadresse.');
     const response=await fetch(url,{credentials:url.origin===location.origin?'same-origin':'include',cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(!response.ok)throw Error('Abfragevorlage konnte nicht geladen werden (HTTP '+response.status+').');
     const json=await response.text();
     if(json.length>524288)throw Error('Die Abfragevorlage überschreitet 512 KB.');
     const draft=JSON.parse(json);
     if(![1,2,3].includes(draft.version)||!Array.isArray(draft.nodes)||draft.nodes.length>32)
       throw Error('Ungültige Abfragevorlage.');
     const relations=readRelations(draft.nodes.find(node=>node.id==='start'),draft.source);
     const sources=[draft.source,...relations.map(relation=>relation.table)];
     if(!scopes.some(scope=>visibility(row,scope)&&sources.every(name=>
       Object.hasOwn(sourceConfig,name)&&scope.has(sourceConfig[name].grant))))
       throw Error('Für mindestens eine Abfragequelle fehlt die Freigabe.');
     function snapshot(table){
       return read(({SU_Buchung:'SU_Buchungen','Begründende Unterlage':'begründende Unterlagen',Laufbahnausbildung:'Laufbahnausb'})[table]??table).then(data=>{
         const fields=new Map(data.columns.map(col=>[col.key,col]));
         const records=data.rows.map(item=>({id:item.id,raw:{...item.raw},values:item.cells}));
         return {fields,records,loadedAt:new Date()};
       });
     }
     const byTable=new Map(await Promise.all(sources.map(async table=>[table,await snapshot(table)])));
     const rawValue=(row,field)=>field.joined?row.joinedRaw[field.key]:row[field.name]??row[field.key];
     const data=joinRelations(byTable.get(draft.source),byTable,relations,rawValue,draft.source);
     const nodeMap=new Map(draft.nodes.map(node=>[node.id,node]));
     const condition=(node,field)=>{
       if(!node.variable)return predicate(node,field);
       if(node.variable==='currentUser'){
         const identities=new Set([person._id,user?.id,user?.user_id,user?.username,user?.email,user?.contact_email].map(search).filter(Boolean));
         return (values,raw)=>{
           const ids=list(rawValue(raw,field)).flatMap(value=>typeof value==='object'&&value
             ?[value.row_id,value._id,value.id,value.user_id,value.email,value.username,value.contact_email]:[value]).map(search).filter(Boolean);
           return ids.length>0&&((node.op==='eq')===ids.some(id=>identities.has(id)));
         };
       }
       if(!['today','tomorrow','yesterday'].includes(node.variable)||noValue.has(node.op))throw Error('Unbekannte Abfragevariable.');
       const date=new Date();date.setDate(date.getDate()+({today:0,tomorrow:1,yesterday:-1}[node.variable]));
       const value=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(part=>String(part).padStart(2,'0')).join('-');
       return predicate({...node,value:listOps.has(node.op)?[value]:value},field);
     };
     const plan=compile(nodeMap,data.fields,condition);
     const columns=list(draft.columns).map(key=>data.fields.get(key));
     if(!columns.length||columns.some(col=>!col||col.key.includes('__formRelatedId')))throw Error('Mindestens eine Ausgabespalte fehlt in der Abfrage.');
     const peopleIds=sources.includes('2Kp Personal')?null:new Set((await read('2Kp Personal')).rows.map(item=>item.id));
     function linkedPerson(record){
       const ids=[...new Set([...data.fields.values()].filter(col=>col.type==='link')
         .flatMap(col=>linkIds(rawValue(record.raw,col))).filter(id=>peopleIds.has(id)))];
       if(ids.length>1)throw Error('Eine Abfragezeile hat mehrere Personenverknüpfungen. Verwende 2Kp Personal als Haupt- oder verknüpfte Tabelle.');
       return ids;
     }
     return {columns,rows:data.records.filter(record=>plan.evaluate(record.values,record.raw)).map(record=>({
       id:JSON.stringify([record.id,...relations.map(relation=>record.joinedIds?.[relation.table]??null)]),cells:record.values,queryName:row.named.Name,personIds:draft.source==='2Kp Personal'?[record.id]:
        sources.includes('2Kp Personal')?list(record.joinedIds?.['2Kp Personal']).filter(Boolean):
        linkedPerson(record)
     }))};
   }
   return {templates,load,projects:scopes.some(scope=>scope.has(sourceConfig.Vorhaben.grant)&&scope.has(sourceConfig['2Kp Personal'].grant))?()=>read('Vorhaben'):null};
 }
 return {rolesFor};
})();
