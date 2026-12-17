'use strict';
(async()=>{
  const config=window.bwAccessConfig, notice=document.getElementById('bw-access-notice');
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
    const definitions=await read('Rechte_Rollen',config.schema.Rechte_Rollen);
    const {fallback,admin,assigned,labels}=globalThis.bwResolvePageRoles({config,matrixRows,definitions,person});
    const sourceGrants=Object.values(config.querySources).map(source=>source.grant);
    const knownGrants=new Set([...Object.keys(config.features),...sourceGrants,...Object.values(config.templateGroups)]);
    const capabilities=new Set(admin?knownGrants:[]);
    for(const entry of assigned){
      const codes=globalThis.bwGrantCodes(entry,config,{fallback});
      for(const code of codes)if(knownGrants.has(code))capabilities.add(code);
    }
    for(const code of globalThis.bwExpandGrantCodes(capabilities,config))capabilities.add(code);
    if(guest || fallback || !capabilities.has('seite') || (!capabilities.has('abfragen')&&!capabilities.has('statistik-ansehen'))) {
      throw Error('Für dieses Konto ist Abfrage-Assistent → Abfragen nicht freigeschaltet.');
    }
    const resolved=globalThis.bwPageTitle.resolve(config.page,assigned);const title=resolved===config.page?'Abfrage- und Statistik-Assistent':resolved;
    document.getElementById('page-title').textContent=title;
    document.title=title;
    const groupKeys=new Set(keys(person?.ZgFhr));
    const ownTeam=people.filter(p=>p._id===person?._id || keys(p.ZgFhr).some(id=>groupKeys.has(id))).map(p=>p._id);
    const ledTeam=people.filter(p=>!!person && (p._id===person._id || keys(p.ZgFhr).some(id=>userKeys.has(id)))).map(p=>p._id);
    globalThis.bwAccountLabel.show({user,person,guest,roles:labels});
    if(admin){
      document.body.dataset.bwDiagnostics='allowed';
      const panel=document.getElementById('bw-sdk-debug');if(panel)panel.hidden=false;
    }
    let dashboardRoles=[];
    try{
      dashboardRoles=globalThis.bwResolvePageRoles({config:{page:'Dashboard',link:'Nutzer'},matrixRows,definitions,person}).assigned;
    }catch{/* An ambiguous dashboard assignment grants no additional templates. */}
    globalThis.bwAccess={sdk,external:fallback,user,guest,admin,personName:[person?.Vorname,person?.Name].filter(Boolean).join(' '),personId:person?._id,assignedRoles:[...new Map([...assigned,...dashboardRoles].map(entry=>[entry._id,entry])).values()],roleDefinitions:definitions,team:new Set(ownTeam),ledTeam:new Set(ledTeam),has:code=>capabilities.has(code)};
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
    const guardRoute=()=>{
      const entry=Object.entries(config.features).find(([,feature])=>feature.route===route());
      if(entry && !capabilities.has(entry[0]))history.replaceState(null,'',location.pathname+location.search);
    };
    guardRoute();window.addEventListener('hashchange',guardRoute,true);
    for(const file of config.scripts)await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=file;script.onload=resolve;
      script.onerror=()=>reject(Error('Seitenskript konnte nicht geladen werden.'));document.body.append(script);
    });
    notice.hidden=true;
    document.documentElement.removeAttribute('data-bw-access-pending');
  }catch(error){
    showBwAccessError(error, phase);
  }
})();
