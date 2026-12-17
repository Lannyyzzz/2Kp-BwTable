'use strict';
(async()=>{
  const config={page:'Datenschutz',link:'Nutzer',schema:{
 '2Kp Personal':{Benutzername:['681e',{}]},
 Zugriffsmatrix:{Seite:['6A9Q',{}],Nutzer:['VY71',{}],Rollen:['0CeQ',{}]},
 Rechte_Rollen:{Bezeichung:['0000',{}],Art:['WLpb',{'994578':'Rolle','250632':'Recht'}],Seite:['6y47',{}]}
}}, notice=document.getElementById('bw-access-notice');
  const normalize=value=>String(value??'').trim().toLocaleLowerCase('de');
  const array=value=>Array.isArray(value)?value:value?[value]:[];
  const keys=value=>array(value).flatMap(item=>typeof item==='object'?
    [item.user_id,item.username,item.email,item.contact_email,item.id]:[item]).map(normalize).filter(Boolean);
  const route=()=>location.hash.replace(/^#/,'');
  let phase='BwTable-Verbindung';
  try{
    if(parent===window)throw Error('Bitte die Seite innerhalb von BwTable öffnen.');
    const sdk=new HTMLPageSDK();
    const timeout=(promise)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Zeitüberschreitung bei der Zugriffsprüfung.')),12000);
      promise.then(resolve,reject).finally(()=>clearTimeout(timer));
    });
    await timeout(sdk.init());
    phase='Angemeldetes Konto';
    let user;
    try{({data:user}=await timeout(sdk.getCurrentUser()));}
    catch{}
    const userKeys=new Set(keys(user));
    const guest=!userKeys.size;
    const read=async(tableName,fallback)=>{
      phase=tableName;
      const out=[];
      for(let start=0;;){
        const {data}=await timeout(sdk.listRows({tableName,start,limit:100}));
        if(!Array.isArray(data?.results))throw Error('Leserechte für '+tableName+' prüfen.');
        for(const row of data.results){
          const record={_id:row._id};
          for(const [name,[key,options]] of Object.entries(tableName==='Rechte_Rollen'?
            {...fallback,Rechte:['el1c',{}],Seitentitel:['',{}],Personal_Vorlagen:['d9is',{}]}:fallback)){
            const col=data.metadata?.find?.(c=>c.name===name);
            const value=row[name] ?? row[col?.key || key];
            const decode=x=>(col?.data?.options || col?.options)?.find?.(o=>o.id===x)?.name ?? options[x] ?? x;
            record[name]=Array.isArray(value)?value.map(decode):decode(value);
          }
          out.push(record);
        }
        if(data.results.length<100)return out;
        start+=data.results.length;
      }
    };
    const matrixRows=await read('Zugriffsmatrix',config.schema.Zugriffsmatrix);
    let people=[],person=null;
    if(!guest){
      people=await read('2Kp Personal',config.schema['2Kp Personal']);
      const matches=people.filter(p=>keys(p.Benutzername).some(key=>userKeys.has(key)));
      if(matches.length>1)throw Error('Das Konto ist in 2Kp Personal mehrfach zugeordnet.');
      person=matches[0];
    }
    if(!person)return;
    const definitions=await read('Rechte_Rollen',config.schema.Rechte_Rollen);
    const {fallback,admin,assigned,labels}=globalThis.bwResolvePageRoles({config,matrixRows,definitions,person});

    const account=document.querySelector('.bw-header-account-placeholder');
    if(account&&document.querySelector('.basis-role-choice'))account.textContent='Ansicht · '+labels.join(', ')+' · Öffentliche Hinweise';
  }catch{ /* Öffentliche Hinweise bleiben auch ohne Lesefreigaben verfügbar. */ }
})();
