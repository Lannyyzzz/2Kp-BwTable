'use strict';
(async()=>{
  const config=window.bwAccessConfig, notice=document.getElementById('bw-access-notice');
  const normalize=value=>String(value??'').trim().toLocaleLowerCase('de');
  const array=value=>Array.isArray(value)?value:value?[value]:[];
  const keys=value=>array(value).flatMap(item=>typeof item==='object'?
    [item.user_id,item.username,item.email,item.contact_email,item.id]:[item]).map(normalize).filter(Boolean);
  const links=value=>array(value).map(item=>item && typeof item==='object'?item.row_id ?? item._id ?? item.id:item).filter(Boolean);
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
    let initialProfile;
    const read=async(tableName,fallback)=>{
      const out=[];
      for(let start=0;;){
        const {data}=await timeout(sdk.listRows({tableName,start,limit:100}));
        if(!Array.isArray(data?.results))throw Error('Leserechte für '+tableName+' prüfen.');
        for(const row of data.results){
          const record={_id:row._id};
          for(const [name,[key,options]] of Object.entries(tableName==='Rechte_Rollen'?{...fallback,Rechte:['el1c',{}]}:fallback)){
            const col=data.metadata?.find?.(c=>c.name===name);
            const value=row[name] ?? row[col?.key || key];
            const decode=x=>(col?.data?.options || col?.options)?.find?.(o=>o.id===x)?.name ?? options[x] ?? x;
            record[name]=Array.isArray(value)?value.map(decode):decode(value);
          }
          if(tableName==='2Kp Personal' && keys(record.Benutzername).some(key=>userKeys.has(key))){
            initialProfile=decodeDashboardRows(tableName,{results:[row],metadata:data.metadata})[0];
          }
          out.push(record);
        }
        if(data.results.length<100)return out;
        start+=data.results.length;
      }
    };
    phase='Zugriffsprüfung';
    const [matrixRows,definitions,people]=await Promise.all([
      read('Zugriffsmatrix',config.schema.Zugriffsmatrix),
      read('Rechte_Rollen',{...config.schema.Rechte_Rollen,Personal_Vorlagen:['d9is',{}]}),
      guest?[]:read('2Kp Personal',config.schema['2Kp Personal'])
    ]);
    let person;
    if(!guest){
      const matches=people.filter(p=>keys(p.Benutzername).some(key=>userKeys.has(key)));
      if(matches.length>1)throw Error('Das Konto ist in 2Kp Personal mehrfach zugeordnet.');
      person=matches[0];
    }
    function grants(target){
      const {fallback,admin,assigned,labels}=globalThis.bwResolvePageRoles({config:target,matrixRows,definitions,person});
      const capabilities=new Set(admin?Object.keys(target.features):[]);
      for(const entry of assigned){
        const codes=globalThis.bwGrantCodes(entry,target,{fallback});
        for(const code of codes)if(Object.hasOwn(target.features,code))capabilities.add(code);
      }
      for(const code of globalThis.bwExpandGrantCodes(capabilities,target))capabilities.add(code);
      if(!capabilities.has('seite'))throw Error('Für diese Seite ist keine Ansicht freigeschaltet.');
      return {fallback,admin,capabilities,labels};
    }
    const {fallback,admin,capabilities,labels}=grants(config);
    const sourceGrants=new Map();
    for(const [name,target] of Object.entries(config.sourcePages)){
      try{sourceGrants.set(name,grants(target).capabilities);}catch{}
    }
    const groupKeys=new Set(keys(person?.ZgFhr));
    const ownTeam=people.filter(p=>p._id===person?._id || keys(p.ZgFhr).some(id=>groupKeys.has(id))).map(p=>p._id);
    const ledTeam=people.filter(p=>!!person && (p._id===person._id || keys(p.ZgFhr).some(id=>userKeys.has(id)))).map(p=>p._id);
    globalThis.bwAccountLabel.show({user,person,guest,roles:labels});
    if(admin){
      document.body.dataset.bwDiagnostics='allowed';
      const panel=document.getElementById('bw-sdk-debug');if(panel)panel.hidden=false;
    }
    globalThis.bwAccess={sdk,external:fallback,user,guest,admin,personId:person?._id,team:new Set(ownTeam),ledTeam:new Set(ledTeam),has:code=>capabilities.has(code),queryAccess:(queryConfig)=>{
      const dashboard=bwResolvePageRoles({config,matrixRows,definitions,person});
      const enabled=admin||capabilities.has('arbeitsbereich-ansehen')||capabilities.has('arbeitsbereich-bearbeiten');
      const allowed=new Set();
      if(enabled){allowed.add('seite');allowed.add('abfragen');allowed.add('personal-vorlagen-laden');}
      if(enabled&&(admin||capabilities.has('arbeitsbereich-bearbeiten')))allowed.add('personal-bearbeiten');
      for(const code of [...Object.values(queryConfig.querySources).map(source=>source.grant),'personal-export']){
        if(admin||capabilities.has(code))allowed.add(code);
      }
      return {sdk,admin,user,personName:[initialProfile?.Vorname,initialProfile?.Name].filter(Boolean).join(' '),personId:person?._id,assignedRoles:dashboard.assigned,roleDefinitions:definitions,
        has:code=>!guest&&!dashboard.fallback&&enabled&&allowed.has(code)};
    },sourceHas:(page,code)=>sourceGrants.get(page)?.has(code)===true};
    for(const [code,feature] of Object.entries(config.features)){
      if(capabilities.has(code) || !feature.selectors?.length)continue;
      document.head.append(Object.assign(document.createElement('style'),{textContent:feature.selectors.join(',')+'{display:none!important}'}));
      for(const eventName of ['click','submit']){
        document.addEventListener(eventName,event=>{
          if(event.target instanceof Element && event.target.closest(feature.selectors.join(','))){
            event.preventDefault();event.stopImmediatePropagation();
          }
        },true);
      }
    }
    globalThis.bwDashboardSession={sdk,profile:initialProfile};
    const guardRoute=()=>{
      const entry=Object.entries(config.features).find(([,feature])=>feature.route===route());
      if(entry && !capabilities.has(entry[0]))history.replaceState(null,'',location.pathname+location.search);
    };
    guardRoute();window.addEventListener('hashchange',guardRoute,true);
    for(const file of config.scripts)await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=file+(file.includes('?')?'&':'?')+'v=261218b';script.onload=resolve;
      script.onerror=()=>reject(Error('Seitenskript konnte nicht geladen werden.'));document.body.append(script);
    });
    document.documentElement.removeAttribute('data-bw-access-pending');
  }catch(error){
    showBwAccessError(error, phase);
  }
})();
