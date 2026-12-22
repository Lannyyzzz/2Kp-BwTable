(()=>{
'use strict';
const admin=document.currentScript.dataset.mode==='admin',tableName='Ankündigungen',linkColumnName='Nicht mehr anzeigen';
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
const button=(text,fn)=>Object.assign(el('button',text),{type:'button',onclick:fn});
const checked=r=>{if(!r||r.error||r.data?.error||r.success===false||r.data?.success===false)throw Error('Zugriff oder Speicherung abgelehnt.');return r.data};
const ids=v=>Array.isArray(v)?v.flatMap(ids):v?.rows?ids(v.rows):[typeof v==='string'?v:v?.row_id||v?._id||v?.id].filter(Boolean);
const yes=v=>[true,1,'1','true','Ja','TRUE'].includes(v);
async function read(sdk){
 const rows=[];
 for(let start=0;;start+=100){
  const d=checked(await sdk.listRows({tableName,start,limit:100}));
  if(!Array.isArray(d?.results))throw Error('Ankündigungen nicht lesbar.');
  const cols=[d.metadata,d.metadata?.columns,d.columns,d.table?.columns].find(Array.isArray)||[];
  const link=cols.find(x=>x.name===linkColumnName);
  if(cols.length&&(!link||link.type&&link.type!=='link'||link.data?.is_multiple===false))throw Error('Mehrfachverknüpfung zu 2Kp Personal prüfen.');
  for(const r of d.results){
   const get=n=>r[n]??r[cols.find(x=>x.name===n)?.key];
   if(r._id)rows.push({id:r._id,title:get('Titel')||'',ver:get('Version')||'',body:String(get('Inhalt')||''),date:get('Veröffentlichungsdatum')||'',live:yes(get('Veröffentlicht')),hidden:ids(get(linkColumnName))})
  }
  if(d.results.length<100)return rows.sort((a,b)=>String(a.date).localeCompare(String(b.date))||a.id.localeCompare(b.id));
 }
}
const pending=(rows,id)=>rows.filter(r=>r.live&&r.title&&!r.hidden.includes(id));
function format(host,value){
 host.replaceChildren();
 for(const line of value.split(/\r?\n/)){
  const node=el(/^#{1,4} /.test(line)?'h3':'div');
  for(const part of (line.replace(/^#{1,4} /,'').replace(/^[-*] /,'• ')||'\u00a0').split(/(\*\*[^*]+\*\*|\*[^*]+\*)/)){
   if(/^\*\*/.test(part))node.append(el('strong',part.slice(2,-2)));
   else if(/^\*.+\*$/.test(part))node.append(el('em',part.slice(1,-1)));
   else node.append(document.createTextNode(part))
  }host.append(node)
 }
}
function dialog(title,tag){
 const d=el('dialog');d.className='basis-note';d.setAttribute('aria-label',title);
 const head=el('div');head.className='bn-head';head.append(el('b','BASIS  /  Ankündigungen'),el('span',tag));
 d.append(head,el('h2',title));document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});return d
}
async function hide(sdk,id,personId){
 if(!personId)throw Error('Personenzuordnung fehlt.');
 const found=async()=> (await read(sdk)).find(r=>r.id===id)?.hidden.includes(personId);
 if(await found())return;
 checked(await sdk.addLink({tableName,rowId:id,linkColumnName,otherRowId:personId}));
 if(!await found())throw Error('Speicherung nicht bestätigt.');
}
async function show(sdk,personId){
 const items=pending(await read(sdk),personId);
 for(const [i,r] of items.entries()){
  const d=dialog(r.title,'Ankündigung '+(i+1)+' von '+items.length);
  const body=el('article'),foot=el('footer'),label=el('label'),check=el('input'),status=el('p');
  check.type='checkbox';check.disabled=!personId;status.setAttribute('role','status');
  label.append(check,' Nicht mehr anzeigen');format(body,r.body);
  if(!personId)status.textContent='Ohne Zuordnung zu 2Kp Personal ist dauerhaftes Ausblenden nicht möglich.';
  const close=button('Schließen',async()=>{
   if(check.checked){
    close.disabled=check.disabled=true;
    try{await hide(sdk,r.id,personId)}catch{status.textContent='Ausblenden nicht bestätigt. Erneut versuchen oder ohne Haken schließen.';return}
    finally{close.disabled=check.disabled=false}
   }d.close()
  });
  d.oncancel=e=>{if(close.disabled)e.preventDefault()};
  foot.append(label,close);d.append(el('small',[r.ver,r.date].filter(Boolean).join(' · ')),body,status,foot);
  await new Promise(resolve=>{d.addEventListener('close',resolve,{once:true});d.showModal()})
 }
}
function manage(sdk){
 const d=dialog('Ankündigungen verwalten','Verwaltung'),sel=el('select'),title=el('input'),ver=el('input'),body=el('textarea'),live=el('input'),preview=el('article'),msg=el('p');
 live.type='checkbox';body.rows=7;msg.setAttribute('role','status');
 let rows=[],current;
 const field=(name,input)=>{const label=el('label',name);label.append(input);d.append(label)};
 field('Eintrag',sel);field('Titel',title);field('Version',ver);field('Inhalt',body);
 d.append(el('small','## Überschrift  ·  **fett**  ·  *kursiv*  ·  - Liste'),el('h3','Vorschau'),preview);
 const l=el('label');l.append(live,' Veröffentlicht');d.append(l,msg);
 body.oninput=()=>format(preview,body.value);
 sel.onchange=()=>{current=rows.find(x=>x.id===sel.value);title.value=current?.title||'';ver.value=current?.ver||'';body.value=current?.body||'';live.checked=!!current?.live;body.oninput();msg.textContent=''};
 const load=async()=>{rows=await read(sdk);sel.replaceChildren(new Option('Neue Ankündigung',''),...rows.reverse().map(x=>new Option((x.live?'Veröffentlicht · ':'Entwurf · ')+x.title,x.id)));sel.onchange()};
 const save=button('Speichern',async()=>{
  if(!title.value.trim()||!body.value.trim()){msg.textContent='Titel und Inhalt fehlen oder sind unvollständig.';return}
  save.disabled=true;
  const rowData={Titel:title.value.trim(),Version:ver.value.trim(),Inhalt:body.value,Veröffentlicht:live.checked};
  if(live.checked&&!current?.date)rowData.Veröffentlichungsdatum=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
  try{
   checked(await (current?sdk.updateRow({tableName,rowId:current.id,rowData}):sdk.addRow({tableName,rowData})));
   await load();msg.textContent='Gespeichert.';save.disabled=false
  }catch{msg.textContent='Speicherung nicht bestätigt. Vor einem neuen Versuch Tabelle und Freigaben prüfen.'}
 });
 const f=el('footer');f.append(button('Schließen',()=>d.close()),save);d.append(f);d.showModal();save.disabled=true;
 load().then(()=>save.disabled=false).catch(e=>msg.textContent=e.message)
}
function start(){
 const a=window.bwAccess;if(!a?.sdk||!a.has('seite'))return;
 if(admin){document.getElementById('bw-admin-tabs')?.append(button('Ankündigungen',()=>manage(a.sdk)));return}
 show(a.sdk,a.personId).catch(e=>{console.warn('BASIS Ankündigungen',e);if(a.admin)document.querySelector('header')?.append(el('small','Ankündigungen nicht geladen. Tabelle und Rechte prüfen.'))})
}
const root=document.documentElement;
if(root.hasAttribute('data-bw-access-pending')){
 const watch=new MutationObserver(()=>{if(!root.hasAttribute('data-bw-access-pending')){watch.disconnect();start()}});
 watch.observe(root,{attributes:true,attributeFilter:['data-bw-access-pending']})
}else start();
})();
