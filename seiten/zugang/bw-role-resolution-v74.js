'use strict';

globalThis.bwResolvePageRoles=({config,matrixRows,definitions,person})=>{
  const normalize=value=>String(value??'').trim().toLocaleLowerCase('de');
  const list=value=>Array.isArray(value)?value:value?[value]:[];
  const links=value=>[...new Set(list(value).map(item=>
    typeof item==='object'&&item?item.row_id??item._id??item.id:item).filter(Boolean))];
  const pageNames=new Set([config.page,...(config.pageAliases||[])].map(normalize));
  const matchesPage=value=>list(value).some(page=>pageNames.has(normalize(page)));
  const role=(entry,name)=>entry?.Art==='Rolle'&&normalize(entry.Bezeichung)===name;
  const byId=new Map(definitions.map(entry=>[entry._id,entry]));
  const pageRows=matrixRows.filter(row=>matchesPage(row.Seite));
  const personRows=person?matrixRows.filter(row=>links(row[config.link]).includes(person._id)):[];
  const personal=personRows.filter(row=>matchesPage(row.Seite));
  if(personal.length>1 || personal[0]&&links(personal[0][config.link]).length!==1)
    throw Error('Für diese Seite ist die persönliche Zuordnung mehrdeutig.');

  const valid=definitions.filter(entry=>matchesPage(entry.Seite));
  let grant=personal[0];
  let roles=[];
  const fallback=!person;
  if(fallback){
    const defaults=pageRows.filter(row=>{
      const title=normalize(row.Name);
      return !links(row[config.link]).length && (!title||title==='extern')
        && links(row.Rollen).some(id=>role(byId.get(id),'extern'));
    });
    if(defaults.length!==1 || links(defaults[0].Rollen).length!==1)
      throw Error('Für diese Seite fehlt eine eindeutige personlose Extern-Zeile mit verlinkter Rolle in der Zugriffsmatrix.');
    grant=defaults[0];
    roles=valid.filter(entry=>links(grant.Rollen).includes(entry._id)&&role(entry,'extern'));
    if(!roles.length)throw Error('Die Extern-Rolle ist für diese Seite nicht freigegeben.');
  }else{
    roles=links(grant?.Rollen).map(id=>byId.get(id));
    if(roles.some(entry=>entry?.Art!=='Rolle'||!matchesPage(entry.Seite)))
      throw Error('Eine verknüpfte persönliche Rolle ist für diese Seite nicht verfügbar.');
    roles=roles.filter(entry=>!role(entry,'extern'));
    if(!roles.length){
      roles=valid.filter(entry=>role(entry,'nutzer'));
      if(roles.length>1)throw Error('Für diese Seite sind mehrere Nutzer-Rollen definiert.');
      if(!roles.length)roles=[{Bezeichung:'Nutzer',Art:'Rolle'}];
    }
  }

  const admin=personRows.some(row=>links(row[config.link]).length===1
    && personRows.filter(other=>normalize(other.Seite)===normalize(row.Seite)).length===1
    && links(row.Rollen).some(id=>{
      const entry=byId.get(id);
      return role(entry,'administrator')&&list(entry.Seite).some(page=>normalize(page)===normalize(row.Seite)
        || (matchesPage(page)&&matchesPage(row.Seite)));
    }));
  const rights=new Set([...links(grant?.Rechte),...roles.flatMap(entry=>links(entry.Rechte))]);
  const assigned=[...roles,...valid.filter(entry=>entry.Art==='Recht'&&rights.has(entry._id))];
  const labels=[...new Set([...roles.map(entry=>entry.Bezeichung),...(admin?['Administrator']:[])])];
  return {fallback,admin,assigned,labels};
};

// SDK responses can contain text, rich text or arrays of these values.
globalThis.bwSplitGrantCodes=value=>{
  const parts=Array.isArray(value)?value.flat(Infinity):[value];
  return [...new Set(parts.flatMap(part=>{
    const text=part?.text ?? part;
    return typeof text==='string'?text.split(/[\s,;]+/).filter(Boolean):[];
  }))];
};
globalThis.bwGrantCodes=(entry,config,{fallback=false}={})=>{
  const explicit=globalThis.bwSplitGrantCodes(entry?.Funktionen);
  if(explicit.length || fallback)return explicit;
  const key=String(entry?.Bezeichung ?? '').trim().toLocaleLowerCase('de');
  return config.defaults?.[key] || [];
};
// A section derived from a gate must never trigger the broader alias of that same section.
globalThis.bwExpandGrantCodes=(codes,config)=>{
  const result=new Set(codes);
  for(const [alias,children] of Object.entries(config.aliases || {}))
    if(result.has(alias))for(const child of children)result.add(child);
  for(const [gate,children] of Object.entries(config.gate || {}))
    if(children.some(child=>result.has(child)))result.add(gate);
  return result;
};

;(()=>{
 'use strict';
 const resolve=globalThis.bwResolvePageRoles;
 const norm=v=>String(v?.name??v??'').trim().toLocaleLowerCase('de');
 const arr=v=>Array.isArray(v)?v:v?[v]:[];
 const id=v=>v?.row_id??v?._id??v?.id??v;
 const pageKey='BASIS:once:'+location.pathname+':'+document.title;
 let requested,active,started=false;
 try{
  const raw=sessionStorage.getItem(pageKey);
  sessionStorage.removeItem(pageKey);
  if(raw){const p=JSON.parse(raw);if(Date.now()-p.at<45000&&p.at<=Date.now())requested=p}
 }catch{}
 const goBack=()=>{try{sessionStorage.removeItem(pageKey)}catch{}location.reload()};
 function blockWrites(){
  const proto=globalThis.HTMLPageSDK?.prototype;
  if(!proto)throw Error('Keine sichere SDK-Vorschau verfügbar.');
  for(const name of Object.getOwnPropertyNames(proto)){
   if(!/^(?:add|update|delete|batch|upload|send|runScript)/.test(name))continue;
   proto[name]=async()=>{throw Error('Rollenvorschau ist schreibgeschützt. Zur Bearbeitung bitte Vorschau beenden.')};
  }
  window.addEventListener('click',e=>{
   const b=e.target.closest?.('.bw-header-actions .bw-header-action');
   if(b&&(/refresh|reload/.test(b.id)||b.textContent.trim()==='Aktualisieren')){e.preventDefault();e.stopImmediatePropagation();goBack()}
  },true);
  window.addEventListener('pageshow',e=>{if(e.persisted)goBack()});
 }
 function controls(available,who){
  const home=document.querySelector('.bw-header-actions [data-bw-link="Startseite"],.bw-header-actions .bw-start-button');
  if(!home)return;
  const label=document.createElement('label'),select=document.createElement('select');
  label.className='basis-role-choice';label.textContent='Ansicht als Rolle';
  select.setAttribute('aria-label','Ansicht als Rolle');
  select.add(new Option('Administrator · eigene Ansicht',''));
  const counts=new Map();
  for(const entry of available)counts.set(entry.Bezeichung,(counts.get(entry.Bezeichung)||0)+1);
  for(const entry of available){
   const suffix=counts.get(entry.Bezeichung)>1?' · '+arr(entry.Seite).join(', ')+' · '+entry._id.slice(-4):'';
   select.add(new Option(entry.Bezeichung+suffix,entry._id))
  }
  select.value=active?._id||'';
  select.onchange=()=>{
   const value=select.value;
   if(!value)return goBack();
   try{
    sessionStorage.setItem(pageKey,JSON.stringify({value,who,at:Date.now()}));
    location.reload();
   }catch{select.value=active?._id||'';alert('Die Vorschau benötigt Zugriff auf den Sitzungsspeicher.')}
  };
  label.append(select);home.after(label);
  if(active){
   const strip=document.createElement('aside'),exit=document.createElement('button');
   strip.className='basis-role-exit';strip.setAttribute('aria-label','Rollenvorschau');
   strip.textContent='Vorschau · '+active.Bezeichung+' · schreibgeschützt';
   exit.type='button';exit.textContent='Zurück zur Administratoransicht';exit.onclick=goBack;
   strip.append(exit);document.documentElement.append(strip);
   document.documentElement.classList.add('basis-role-active')
  }
 }
 globalThis.bwResolvePageRoles=function(args){
  const {config,person,definitions}=args;
  const pages=new Set([config.page,...(config.pageAliases||[])].map(norm));
  const matches=r=>arr(r.Seite).some(s=>pages.has(norm(s)));
  const privacy=config.page==='Datenschutz';
  if(!started){
   const actual=resolve(args);started=true;
   if(!actual.admin||!person?._id)return actual;
   const available=definitions.filter(r=>r.Art==='Rolle'&&r._id&&r.Bezeichung&&norm(r.Bezeichung)!=='administrator'&&(privacy||matches(r))).sort((a,b)=>a.Bezeichung.localeCompare(b.Bezeichung,'de'));
   if(requested?.who===person._id)active=available.find(r=>r._id===requested.value);
   if(active)blockWrites();
   controls(available,person._id);if(!active)globalThis.basisEnableDiagnosis?.();
   if(!active)return actual;
  }
  if(!active)return resolve(args);
  const role=definitions.find(r=>r.Art==='Rolle'&&r._id===active._id&&(privacy||matches(r)));
  const ids=new Set(arr(role?.Rechte).flatMap(x=>arr(x?.rows??x)).map(id));
  const assigned=role?[role,...definitions.filter(r=>r.Art==='Recht'&&matches(r)&&ids.has(r._id))]:[];
  return {admin:false,assigned,labels:role?[role.Bezeichung]:[],fallback:norm(active.Bezeichung)==='extern'};
 };
})();
