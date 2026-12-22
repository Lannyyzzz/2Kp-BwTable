'use strict';

globalThis.formData=(()=>{
 const templateTable='Formulare', peopleTable='2Kp Personal';
 const main=['seite','vorlagen-pflegen','vorlagen-loeschen','seriendruck'];
 const list=value=>Array.isArray(value)?value:value==null||value===''?[]:[value];
 const linkIds=value=>list(value).flatMap(item=>{
   if(Array.isArray(item?.rows))return linkIds(item.rows);
   const id=item?.row_id??item?._id??item?.id??item;
   return typeof id==='string'?[id]:[];
 });
 const norm=value=>String(value??'').trim().toLowerCase();
 const accounts=value=>list(value).flatMap(item=>typeof item==='object'?
   [item?.user_id,item?.username,item?.email,item?.contact_email,item?.id]:[item]).map(norm).filter(Boolean);
 const shape=(raw,metadata)=>{
   const cells=Object.create(null),named=Object.create(null);
   for(const column of metadata){
     const choice=value=>{const id=value?.id??value;return (column.data?.options??column.options??[]).find(option=>option.id===id)?.name??value;};
     const value=raw[column.name]??raw[column.key];
     cells[column.key]=Array.isArray(value)?value.map(choice):choice(value);
     named[column.name]=cells[column.key];
   }
   return {id:raw._id,cells,named,raw};
 };
 const personName=row=>[row.named.DGrad,row.named.Nachname??row.named.Name,row.named.Vorname].filter(Boolean).map(formPdf.valueOf).join(' ')||row.id;
 const versionText=row=>formPdf.valueOf(row.named.Zuordnung);
 const attachment=row=>list(row.named.Vorlage)[0];

 function resolve(people,mappings,tables,picks=new Map(),choose,missing){
   const joins=new Map();
   function index(source){
     const key=JSON.stringify([source.table,source.link,source.direction]);
     if(joins.has(key))return joins.get(key);
     const byId=new Map(),table=tables.get(source.table);
     for(const row of table.rows){
       for(const id of new Set(source.direction==='from'?linkIds(row.cells[source.link]):[row.id])){
         if(!byId.has(id))byId.set(id,[]);
         byId.get(id).push(row);
       }
     }
     joins.set(key,byId);
     return byId;
   }
   return people.map(person=>{
     const cells=Object.assign(Object.create(null),person.cells);
     for(const [number,{source,label}] of mappings.entries()){
       if(!['related','record'].includes(source.kind))continue;
       const table=tables.get(source.table);
       if(!table?.columns.some(column=>column.key===source.key))throw Error(label+': Wertspalte in „'+source.table+'“ fehlt.');
       let matches;
       if(source.kind==='record')matches=table.rows.filter(row=>row.id===source.rowId);
       else {
         const linkColumns=source.direction==='from'?table.columns:tables.get(peopleTable)?.columns;
         if(!linkColumns?.some(column=>column.key===source.link&&['link','link-formula'].includes(column.type)))
           throw Error(label+': Die Personenverknüpfung ist nicht verfügbar.');
         const byId=index(source);
         const keys=source.direction==='from'?[person.id]:new Set(linkIds(person.cells[source.link]));
         matches=[...keys].flatMap(id=>byId.get(id)||[]);
       }
       if(!matches.length){
         if(!missing)throw Error(personName(person)+' · '+label+': Kein passender Datensatz in „'+source.table+'“.');
         missing({person,label,source:source.table});
         continue;
       }
       const choiceKey=JSON.stringify([person.id,source.table,source.direction,source.link]);
       const selected=matches.length===1?matches[0]:matches.find(row=>row.id===picks.get(choiceKey));
       if(!selected){
         if(!choose)throw Error(personName(person)+' · '+label+': Bitte einen Datensatz in „'+source.table+'“ auswählen.');
         choose({choiceKey,person,source,label,options:matches.map(row=>({
           id:row.id,title:formPdf.valueOf(row.cells[table.columns[0]?.key]),value:formPdf.valueOf(row.cells[source.key])
         }))});
       }else cells['__linked'+number]=selected.cells[source.key];
     }
     return cells;
   });
 }

 async function connect(){
   const sdk=new HTMLPageSDK();
   await sdk.init();
   const user=(await sdk.getCurrentUser()).data;
   const keys=new Set(accounts(user));
   if(!keys.size)throw Error('Bitte mit einem BwTable-Konto anmelden.');
   async function read(table){
     const rawRows=[];
     let columns=[];
     for(let start=0;;){
       const {data}=await sdk.listRows({tableName:table,start,limit:100});
       if(!Array.isArray(data?.results))throw Error('„'+table+'“ konnte nicht gelesen werden.');
       columns=data.metadata?.length?data.metadata:columns;
       rawRows.push(...data.results);
       if(data.results.length<100)break;
       start+=data.results.length;
     }
     return {columns,rows:rawRows.map(row=>shape(row,columns))};
   }
   const [people,matrix,roles]=await Promise.all([read(peopleTable),read('Zugriffsmatrix'),read('Rechte_Rollen')]);
   const matches=people.rows.filter(row=>accounts(row.named.Benutzername).some(key=>keys.has(key)));
   if(matches.length!==1)throw Error('Das Konto muss eindeutig in „2Kp Personal → Benutzername“ zugeordnet sein.');
   const config={page:'Formularverwaltung',link:'Nutzer',defaults:{}};
   const matrixRows=matrix.rows.map(row=>({...row.named,_id:row.id}));
   const definitions=roles.rows.map(row=>({...row.named,_id:row.id}));
   const {assigned,admin,labels}=bwResolvePageRoles({config,matrixRows,definitions,person:{_id:matches[0].id}});
   const permissions=new Set(admin?main:assigned.flatMap(entry=>bwGrantCodes(entry,config)));
   if(!permissions.has('seite'))throw Error('Für „Formularverwaltung“ fehlt die Seitenfreigabe.');
   const can=code=>permissions.has(code);
   const roleOptions=definitions.filter(row=>row.Art==='Rolle'&&list(row.Seite).some(page=>norm(page)==='formularverwaltung'))
     .map(row=>({id:row._id,name:row.Bezeichung})).filter(row=>row.id&&row.name)
     .sort((a,b)=>a.name.localeCompare(b.name,'de'));
   const ownRoles=new Set(assigned.filter(row=>row.Art==='Rolle').map(row=>row._id).filter(Boolean));
   const templateRoles=row=>linkIds(row?.named.Rechte_Rollen??row?.cells.ZqW1);
   const mayUse=row=>{
     if(!row)return false;
     if(admin)return true;
     if(!Object.hasOwn(row.cells,'ZqW1')&&!Object.hasOwn(row.named,'Rechte_Rollen'))
       throw Error('Gib Formulare → Rechte_Rollen zum Lesen frei.');
     const selected=templateRoles(row);
     return !selected.length||selected.some(id=>ownRoles.has(id));
   };
   const checkWrite=result=>{
     if(result?.error||result?.data?.error||result?.success===false||result?.data?.success===false)
       throw Error('BwTable hat den Schreibvorgang abgelehnt.');
   };
   async function currentTemplate(row){
     const current=(await read(templateTable)).rows.find(item=>item.id===row.id);
     if(!current||!mayUse(current))throw Error('Diese Vorlage ist für deine Rollen nicht mehr freigegeben.');
     return current;
   }
   return {
     queries:formQuerySource.rolesFor({matrixRows,definitions,person:{_id:matches[0].id},user,sdk,read}),
     can,read,people,roleOptions,templateRoles,mayUse,account:personName(matches[0]),roles:labels,
     async checkUse(row){const fresh=await currentTemplate(row);if(versionText(fresh)!==versionText(row))throw Error('Vorlage geändert. Bitte neu öffnen.');},
     async add(name,file,value,roles=[]){
       if(!can('vorlagen-pflegen'))throw Error('Die Vorlagenpflege ist nicht freigegeben.');
       const selected=[...new Set(roles)];
       if(selected.some(id=>!roleOptions.some(role=>role.id===id)))
         throw Error('Mindestens eine Rolle ist für Formularverwaltung nicht verfügbar.');
       const pack=file===null&&JSON.parse(value).kind==='basis-package-v1';
       const uploaded=pack?null:await sdk.uploadFile({file});
       if(!pack&&!uploaded?.url)throw Error('BwTable hat den PDF-Upload nicht bestätigt.');
       const payload=pack?{Zuordnung:value}:{Vorlage:[uploaded],...(value===undefined?{}:{Zuordnung:value})};
       const {data}=await sdk.addRow({tableName:templateTable,rowData:{Name:name,...(selected.length?{}:payload)}});
       const rowId=data?.row?._id;
       if(!rowId)throw Error('Speicherung nicht bestätigt. Bitte vor einem erneuten Upload die Vorlagenliste prüfen.');
       if(selected.length){
         try{
           for(const roleId of selected)checkWrite(await sdk.addLink({
             tableName:templateTable,rowId,linkColumnName:'Rechte_Rollen',otherRowId:roleId
           }));
           checkWrite(await sdk.updateRow({tableName:templateTable,rowId,rowData:payload}));
         }catch(error){
           throw Error('Der Eintrag „'+name+'“ wurde angelegt. Prüfe Rollen und PDF in Formulare, bevor du es erneut versuchst. '+error.message);
         }
       }
       return rowId;
     },
     async remove(row){
       if(!can('vorlagen-loeschen'))throw Error('Das Löschen von Vorlagen ist nicht freigegeben.');
       const current=await currentTemplate(row);
       if(versionText(current)!==versionText(row)||attachment(current)?.url!==attachment(row)?.url||
          current.named.Name!==row.named.Name)throw Error('Die Vorlage hat sich geändert. Bitte aktualisieren.');
       const result=await sdk.deleteRow({tableName:templateTable,rowId:row.id});
       if(result?.error||result?.data?.error||result?.data?.success===false||
          (await read(templateTable)).rows.some(item=>item.id===row.id))throw Error('Löschen wurde nicht bestätigt.');
     },
     async save(row,value){
       if(!can('vorlagen-pflegen'))throw Error('Die Vorlagenpflege ist nicht freigegeben.');
       const current=await currentTemplate(row);
       if(versionText(current)!==versionText(row)||attachment(current)?.url!==attachment(row)?.url)
         throw Error('Die Vorlage oder Zuordnung wurde geändert. Bitte neu öffnen.');
       const response=await sdk.updateRow({tableName:templateTable,rowId:row.id,rowData:{Zuordnung:value}});
       if(response?.error||response?.data?.error||response?.data?.success===false)
         throw Error('BwTable hat die Zuordnung nicht gespeichert.');
       const updated=(await read(templateTable)).rows.find(item=>item.id===row.id);
       if(!updated||versionText(updated)!==value)throw Error('Speicherung konnte nicht bestätigt werden. Bitte Vorlage neu öffnen.');
       return updated;
     },
     async bytes(row){
       const current=await currentTemplate(row);
       const candidate=attachment(current)?.url;
       if(!candidate)throw Error('Die Vorlage enthält keine PDF-Datei.');
       const url=new URL(candidate,location.href);
       if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('PDF-Dateilink ist ungültig.');
       const response=await fetch(url,{credentials:'same-origin'});
       if(!response.ok)throw Error('PDF konnte nicht geladen werden (HTTP '+response.status+').');
       return new Uint8Array(await response.arrayBuffer());
     }
   };
 }
 return {templateTable,peopleTable,connect,resolve,personName,versionText,linkIds};
})();
