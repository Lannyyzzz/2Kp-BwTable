'use strict';
(async()=>{
  const config=window.bwTrainingAccessV129, notice=document.getElementById('bw-access-notice');
  const normalize=value=>String(value??'').trim().toLocaleLowerCase('de');
  const array=value=>Array.isArray(value)?value:value?[value]:[];
  const keys=value=>array(value).flatMap(item=>typeof item==='object'?
    [item.user_id,item.username,item.email,item.contact_email,item.id]:[item]).map(normalize).filter(Boolean);
  const route=()=>location.hash.replace(/^#/,'');
  let phase='Ausbildungsübersicht · Paketprüfung';
  try{
    if(document.documentElement.dataset.trainingPackage!=='V133' || config?.page!=='Ausbildungsübersicht' || config.packageVersion!=='V133'
      || !Array.isArray(config.scripts) || !config.scripts.length
      || config.scripts.some(file=>typeof file!=='string' || !/^ausbildungsuebersicht-v129-[a-zA-Z0-9._-]+\.js$/.test(file))){
      throw Error('Die geladenen Dateien gehören nicht zur Ausbildungsübersicht. Bitte das Einzel-ZIP der Ausbildungsübersicht hochladen und die Seite neu laden.');
    }
    phase='BwTable-Verbindung';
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
          for(const [name,[key,options]] of Object.entries(tableName==='Rechte_Rollen'?{...fallback,Rechte:['el1c',{}]}:fallback)){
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
    const capabilities=new Set(admin?Object.keys(config.features):[]);
    const moduleRules=[];const allowedUnits=new Set(), trainingRules=[], requestPersonGroups={sehen:[],buchen:[]};
    for(const entry of assigned){
      const codes=globalThis.bwGrantCodes(entry,config,{fallback});
      for(const code of codes){
        if(/^modulsicht-[0-9a-f]+$/.test(code) || Object.hasOwn(config.features,code))capabilities.add(code);
        const scope=parseRequestPersonCode(code);
        if(scope)requestPersonGroups[scope.action].push(scope);
        if(code.startsWith('teileinheit:')){
          try{const unit=normalize(decodeURIComponent(code.slice('teileinheit:'.length)));if(unit)allowedUnits.add(unit);}catch{}
        }
      }
      if(entry.Art==='Rolle'||codes.some(k=>/^modul(sicht|aus)-/.test(k))){
        const include=codes.filter(k=>k.startsWith('modulsicht-'));
        const exclude=new Set(codes.filter(k=>k.startsWith('modulaus-')).map(k=>k.replace('modulaus-','modulsicht-')));
        moduleRules.push(key=>!exclude.has(key)&&(!include.length||include.includes(key)));
      }
      const selections=codes.map(canonicalTrainingCode);
      const choices=def=>selections.filter(code=>code.startsWith(def.prefix+'id:'))
        .map(code=>code.slice((def.prefix+'id:').length));
      const [states,availability]=trainingFilterFields.map(choices);
      if(codes.includes('ausbildungen-alle-status'))trainingRules.push({states:[],availability:[]});
      else if(states.length || availability.length)trainingRules.push({states,availability});
    }
    for(const code of globalThis.bwExpandGrantCodes(capabilities,config))capabilities.add(code);
    if(fallback)capabilities.delete('jahresansicht');
    if(!capabilities.has('seite'))throw Error('Für diese Seite ist keine Ansicht freigeschaltet.');
    const groupKeys=new Set(keys(person?.ZgFhr));
    const ownTeam=people.filter(p=>p._id===person?._id || keys(p.ZgFhr).some(id=>groupKeys.has(id))).map(p=>p._id);
    const ledTeam=people.filter(p=>!!person && (p._id===person._id || keys(p.ZgFhr).some(id=>userKeys.has(id)))).map(p=>p._id);
    globalThis.bwAccountLabel.show({user,person,guest,roles:labels});
    if(admin){
      document.body.dataset.bwDiagnostics='allowed';
      const panel=document.getElementById('bw-sdk-debug');if(panel)panel.hidden=false;
    }
    globalThis.bwAccess={allowsModule:key=>admin||!moduleRules.length||moduleRules.some(test=>test(key)),moduleRestricted:!admin && [...capabilities].some(code=>code.startsWith('modulsicht-'))||(!admin&&assigned.some(e=>globalThis.bwGrantCodes(e,config,{fallback}).some(k=>k.startsWith('modulaus-')))),external:fallback,profile:person,sdk,user,guest,admin,personId:person?._id,team:new Set(ownTeam),ledTeam:new Set(ledTeam),allowedUnits,trainingRules,requestPersonGroups,has:code=>capabilities.has(code)};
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
    for(const file of config.scripts){
      phase='Seitenskript '+file;
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        const fail=event=>{
          if(event.filename && event.filename===script.src){
            cleanup();
            reject(Error('JavaScript-Fehler in Zeile '+event.lineno+': '+event.message));
          }
        };
        const cleanup=()=>window.removeEventListener('error',fail);
        window.addEventListener('error',fail);
        script.src=file;
        script.onload=()=>{cleanup();resolve();};
        script.onerror=()=>{cleanup();reject(Error('Datei konnte nicht geladen werden.'));};
        document.body.append(script);
      });
    }
    phase='Ausbildungsübersicht starten';
    if(typeof globalThis.startTraining!=='function')throw Error('Startfunktion fehlt.');
    globalThis.startTraining();
    notice.hidden=true;
    document.documentElement.removeAttribute('data-bw-access-pending');
  }catch(error){
    showBwAccessError(error, phase);
  }
})();
