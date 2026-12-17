'use strict';
globalThis.basisStats=(()=>{
const types=['Balken','Säulen','Ring','Kreis','Linie','Fläche','Tacho','Fortschritt','Kennzahl','Tabelle','Gestapelt'];
const modes=['Anzahl','Eindeutig','Summe','Mittelwert','Minimum','Maximum','Anteil (%)','Formel'];
const palettes={BASIS:['#41563a','#99aa78','#c99948','#466b79','#883e37','#796689'],Küste:['#16455d','#288991','#50b8ad','#d5a854','#94677d'],Kontrast:['#233d83','#df642a','#009168','#bf4390','#897ac5']};
const fmt=x=>Number(x).toLocaleString('de-DE',{maximumFractionDigits:2}), num=x=>typeof x==='number'?x:Number(String(x).trim().replace(/\s/g,'').replace(/\.(?=\d{3}(?:\.|,|$))/g,'').replace(',','.').replace(/%$/,''));
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x)), str=x=>String(x??''), tableName='Personal_Vorlagen';
function formula(s,vars){
 const tokens=s.replace(/\s+/g,'').match(/\d+(?:[.,]\d+)?|[A-Za-z]+|./g)||[];let i=0;
 function atom(){let t=tokens[i++];if(t==='-')return -atom();if(t==='('){let x=sum();if(tokens[i++]===')')return x}if(Object.hasOwn(vars,t))return vars[t];if(/^\d/.test(t))return Number(t.replace(',','.'));throw Error('Formel prüfen.')}
 function product(){let x=atom();while(['*','/'].includes(tokens[i]))x=tokens[i++]==='*'?x*atom():x/atom();return x}
 function sum(){let x=product();while(['+','-'].includes(tokens[i]))x=tokens[i++]==='+'?x+product():x-product();return x}
 let v=sum();if(i!==tokens.length||!Number.isFinite(v))throw Error('Ungültige Formel oder Division durch null.');return v
}
// Die Grundgesamtheit ist das vollständige Abfrageergebnis vor den Anzeigefiltern.
function withTarget(c,data){
 if(c.targetMode!=='auto')return c;
 const target=data?(c.mode==='Eindeutig'&&c.value
    ?new Set(data.rows.map(r=>r[c.value]).filter(v=>str(v).trim())).size
    :data.rows.length):c.snapshotTarget;
 if(!Number.isSafeInteger(target)||target<0)throw Error('Zielwert fehlt. Bitte die Statistik neu veröffentlichen.');
 return {...c,target,base:'Ziel'}
}
function conditions(c){
 return [c,...(c.extraFilters||[])].filter(f=>f.where).map(f=>({where:f.where,match:f.match,negate:!!f.negate,id:f.groupIndex||0,logic:c.filterGroups?.[f.groupIndex||0]??{},combine:c.combine||'UND'}));
}
function aggregate(c,data){
 c=withTarget(c,data);
 const keys=new Set(data.cols.map(x=>x[0]));
 for(const k of [c.group,c.value,c.series,...conditions(c).map(f=>f.where)])if(k&&!keys.has(k))throw Error('Ausgabespalten der Abfrage prüfen.');
 const rules=conditions(c);
 const groupsById=new Map();
 for(const rule of rules){
  if(!groupsById.has(rule.id))groupsById.set(rule.id,[]);
  groupsById.get(rule.id).push(rule)
 }
 const blocks=[...groupsById.values()];
 const rows=data.rows.filter(row=>!blocks.length||blocks[c.combine==='ODER'?'some':'every'](block=>{
  const {mode,exclude}=block[0].logic;
  return !!exclude!==block[mode==='ODER'?'some':'every'](f=>(str(row[f.where])===f.match)!==f.negate)
 }));
 const groups=new Map();
 for(const r of rows){
  const name=c.group?str(r[c.group])||'Ohne Wert':'Gesamt',series=c.series?str(r[c.series])||'Ohne Wert':'',id=JSON.stringify([name,series]);
  if(!groups.has(id))groups.set(id,{name,series,rows:[]});groups.get(id).rows.push(r)
 }
 if(['Summe','Mittelwert','Minimum','Maximum','Eindeutig'].includes(c.mode)&&!c.value)throw Error('Wertspalte auswählen.');
 if(!rows.length&&!c.group&&!c.series)groups.set('',{name:'Gesamt',series:'',rows:[]});
 return [...groups.values()].map(g=>{
  const vals=g.rows.map(r=>r[c.value]).filter(v=>str(v).trim()),ns=vals.map(num).filter(Number.isFinite),n=g.rows.length,total=ns.reduce((a,b)=>a+b,0);
  if(['Summe','Mittelwert','Minimum','Maximum'].includes(c.mode)&&n&&!ns.length)throw Error('Bitte numerische Wertspalte wählen.');
  g.v=({'Anzahl':()=>n,Eindeutig:()=>new Set(vals).size,Summe:()=>total,Mittelwert:()=>total/(ns.length||1),Minimum:()=>ns.length?ns.reduce((a,b)=>Math.min(a,b)):0,Maximum:()=>ns.length?ns.reduce((a,b)=>Math.max(a,b)):0,'Anteil (%)':()=>100*n/((c.targetMode==='auto'?c.target:rows.length)||1),Formel:()=>formula(c.formula,{Summe:total,Anzahl:n,Ziel:+c.target,Gesamt:rows.length})})[c.mode]();
  return g
 })
}
function label(c,v,total){
 const target=+c.target||0,base=c.mode==='Anteil (%)'?(c.targetMode==='auto'&&!target?0:100):c.base==='Summe'?total:target;
 const vars={Wert:fmt(v),Ziel:fmt(target),Prozent:base?fmt(v*100/base)+' %':'–',Summe:fmt(total),Einheit:c.unit||''};
 return (c.custom||'').replace(/\{(Wert|Ziel|Prozent|Summe|Einheit)\}/g,(_,k)=>vars[k]).trim()
}
const E=(tag,parent,text,cls)=>{let x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;parent?.append(x);return x};
function btn(p,t,f,cls){let b=E('button',p,t,cls);b.type='button';b.onclick=async e=>{try{await f(e)}catch(err){alert(err.message)}};return b}
function field(p,t,o,k,options,change=()=>{}){
 let l=E('label',p,t),x=E(Array.isArray(options)?'select':'input',l);
 if(Array.isArray(options))for(let item of options){let [key,name]=Array.isArray(item)?item:[item,item];x.add(new Option(name,key))}
 else x.type=options||'text';
 if(options==='checkbox'){l.className='tick';x.checked=!!o[k]}else x.value=o[k]??'';
 x.onchange=()=>{o[k]=options==='checkbox'?x.checked:options==='number'?Number(x.value):x.value;change()};return x
}
const bar=p=>E('div',p,null,'stbar'),box=p=>E('div',p,null,'stbox');
function grid(p,rows){let t=E('table',E('div',p,null,'stscroll'));rows.forEach((row,i)=>{let tr=E('tr',t);row.forEach(v=>E(i?'td':'th',tr,v))});return t}
function dl(blob,name){let a=E('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
function graph(p,c,groups,detail){
 const total=groups.reduce((a,g)=>a+g.v,0),pal=palettes[c.palette]||palettes.BASIS;
 const simple=['Tacho','Kennzahl','Fortschritt'].includes(c.type);
 const W=600,H=simple?300:['Balken','Tabelle','Gestapelt'].includes(c.type)?Math.max(145,groups.length*44+75):335;
 const canvas=E('canvas',p);canvas.width=W*2;canvas.height=H*2;canvas.style.width='100%';
 const ctx=canvas.getContext('2d');ctx.scale(2,2);ctx.fillStyle='white';ctx.fillRect(0,0,W,H);
 const hits=[],text=(s,x,y,size=17,align='center',max=565)=>{ctx.font='600 '+size+'px Arial';ctx.fillStyle='#213327';ctx.textAlign=align;ctx.fillText(s,x,y,max)};
 const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
 const arc=(x,y,r,a,b,color,width)=>{ctx.beginPath();ctx.arc(x,y,r,a,b);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()};
 const title=g=>[g.name,g.series].filter(Boolean).join(' · '),color=i=>pal[i%pal.length],val=g=>label(c,g.v,total);
 const pi=Math.PI;
 if(c.showTitle)text(c.title,20,29,21,'left');
 if(!groups.length){text('Keine Treffer',300,H/2);return canvas}
 if(simple){
  if(groups.length>1)throw Error('Für diese Darstellung bitte Gruppierung entfernen.');
  const g=groups[0],ratio=c.targetMode==='auto'&&c.mode==='Anteil (%)'?clamp(g.v/100,0,1):c.targetMode==='auto'&&!c.target?0:clamp(g.v/(+c.target||1),0,1),col=c.limits?(ratio*100<c.low?'#a63e36':ratio*100<c.high?'#d9a330':'#39714f'):color(0);
  if(c.type==='Tacho'){arc(300,215,145,pi,2*pi,'#e5eae2',34);arc(300,215,145,pi,pi*(1+ratio),col,34);
   if(c.scale){text('0',155,241);text(fmt(c.target),445,241)}}
  if(c.type==='Fortschritt'){rect(50,121,500,35,'#e5eae2');rect(50,121,500*ratio,35,col)}
  text(val(g),300,c.position==='Oben'?57:c.position==='Unten'?276:c.type==='Kennzahl'?175:207,c.type==='Kennzahl'?54:32);
  hits.push(()=>g)
 }else if(['Ring','Kreis'].includes(c.type)){
  if(groups.some(g=>g.v<0)||total<=0)throw Error('Kreis und Ring benötigen positive Anteile.');
  let a=-pi/2,r=c.type==='Ring'?102:65,w=c.type==='Ring'?56:130;
  const outside=[];
  groups.forEach((g,i)=>{let b=a+2*pi*g.v/total,start=a;arc(300,184,r,a,b,color(i),w);
   if(c.custom&&g.v&&c.position==='Außen'){
    const angle=(a+b)/2;
    outside.push({g,x:300+Math.cos(angle)*131,y:184+Math.sin(angle)*131,i})
   }else if(c.custom&&g.v)text(val(g),300+Math.cos((a+b)/2)*r,189+Math.sin((a+b)/2)*r,15,'center',100);
   hits.push((x,y)=>{let angle=Math.atan2(y-184,x-300);if(angle< -pi/2)angle+=pi*2;let d=Math.hypot(y-184,x-300);return d>=r-w/2&&d<=130&&angle>=start&&angle<b&&g});a=b})
  for(const right of [false,true]){
   const side=outside.filter(t=>(t.x>=300)===right).sort((a,b)=>a.y-b.y);
   side.forEach(({x,y,g,i},j)=>{
    const yy=side.length===1?184:57+250*j/(side.length-1);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(right?454:146,yy);ctx.strokeStyle=color(i);ctx.lineWidth=1.5;ctx.stroke();
    text(val(g),right?460:140,yy+5,Math.min(16,246/side.length),right?'left':'right',136)
   })
  }
 }else if(c.type==='Gestapelt'){
  let names=[...new Set(groups.map(g=>g.name))],series=[...new Set(groups.map(g=>g.series))];
  if(groups.some(g=>g.v<0))throw Error('Gestapelte Werte müssen positiv sein.');
  let max=Math.max(1,...names.map(n=>groups.filter(g=>g.name===n).reduce((s,g)=>s+g.v,0)));
  names.forEach((n,i)=>{let x=164,y=50+i*44;text(n,10,y+19,16,'left',145);
   groups.filter(g=>g.name===n).forEach(g=>{const left=x,w=420*g.v/max;rect(x,y,w,28,color(series.indexOf(g.series)));if(w>5)text(val(g),x+w/2,y+(c.position==='Oben'?-3:c.position==='Unten'?41:20),15,'center',w-4);hits.push((a,b)=>a>=left&&a<left+w&&b>=y&&b<=y+28&&g);x+=w})})
 }else{
  let max=Math.max(0,...groups.map(g=>g.v)),min=Math.min(0,...groups.map(g=>g.v)),span=max-min||1;
  let dx=560/groups.length,Y=v=>270-190*(v-min)/span;
  if(['Linie','Fläche'].includes(c.type)){ctx.beginPath();groups.forEach((g,i)=>ctx.lineTo(20+(i+.5)*dx,Y(g.v)));ctx.strokeStyle=color(0);ctx.lineWidth=3;ctx.stroke();if(c.type==='Fläche'){ctx.lineTo(580-dx/2,Y(0));ctx.lineTo(20+dx/2,Y(0));ctx.fillStyle=color(0)+'33';ctx.fill()}}
  groups.forEach((g,i)=>{
   if(['Balken','Tabelle'].includes(c.type)){let y=53+i*44;text(title(g),12,y+18,16,'left',c.type==='Tabelle'?335:143);
    if(c.type==='Balken')rect(169-min/span*266,y,266*g.v/span,24,color(i));if(c.type==='Tabelle')text(val(g),c.position==='Links'?362:c.position==='Mitte'?470:585,y+18,16,c.position==='Links'?'left':c.position==='Mitte'?'center':'right',200);
    else if(c.position==='Innen'&&Math.abs(g.v/span*266)>35)text(val(g),169+(g.v/2-min)/span*266,y+18,15,'center',Math.abs(g.v/span*266)-4);
    else text(val(g),c.position==='Oben'?430:585,c.position==='Oben'?y-3:y+18,16,'right',145);hits.push((a,b)=>b>=y&&b<y+32&&g)
   }else{let x=20+(i+.5)*dx,y=Y(g.v);
    if(c.type==='Säulen')rect(x-dx*.33,Y(0),dx*.66,y-Y(0),color(i));else rect(x-5,y-5,10,10,color(0));
    text(val(g),x,c.position==='Unten'?y+18:c.position==='Mitte'?(y+Y(0))/2+5:y-10,15,'center',dx*.96);if(c.scale)text(title(g),x,303,15,'center',dx*.95);
    hits.push((a,b)=>Math.abs(a-x)<dx/2&&b>46&&g)}
  })
 }
 if(detail){canvas.style.cursor='pointer';canvas.onclick=e=>{let r=canvas.getBoundingClientRect();for(let hit of hits){let g=hit((e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height);if(g){detail(g);break}}}}
 if(c.legend&&!simple){let l=bar(p);groups.forEach((g,i)=>{let x=detail?btn(l,title(g),()=>detail(g)):E('span',l,title(g));x.style.borderLeft='10px solid '+color(c.type==='Gestapelt'?[...new Set(groups.map(z=>z.series))].indexOf(g.series):['Linie','Fläche'].includes(c.type)?0:i)})}
 return canvas
}
const fresh=()=>({title:'Auswertung',type:'Balken',mode:'Anzahl',group:'',value:'',series:'',where:'',match:'',base:'Ziel',custom:'{Wert}',unit:'',targetMode:'auto',target:100,scale:true,legend:true,showTitle:true,palette:'BASIS',low:50,high:80,formula:'Anzahl / Ziel * 100',columns:[],roles:[],w:6,h:385});
function app(api,root,dash,nav,show){
 const {access,readRows,checked,fetchTemplate,uploadDefinition}=api,{personId,admin,sdk}=access;
 const has=k=>admin||bwAccess.has('statistik-'+k),assigned=queryTemplateAccess.roleIds(access.assignedRoles);
 const roles=api.availableRoles.filter(r=>[r.Seite].flat().some(x=>str(x?.name??x).toLowerCase()==='dashboard'));
 const linked=r=>r.ids.some(id=>assigned.has(id)),own=d=>!dash&&personId&&d.owner===personId;
 let items=[],pages,kind='Diagramm',epoch=0;
 const allow=(r,d)=>admin||own(d)||linked(r)&&r.ids.some(id=>assigned.has(id)&&['view','edit'].includes(d.grants?.[id]));
 const edit=(r,d)=>has(d.kind==='Diagramm'?'diagramme':'layout')&&(admin||own(d)||r?.ids.some(id=>assigned.has(id)&&d.grants?.[id]==='edit'));
 const share=d=>!dash&&has('freigeben')&&(admin||own(d));
 async function rows(){
  const {rows,columns}=await readRows(tableName);
  pages=columns.find(x=>x.name==='Seiten');
  const get=(r,n)=>r[n]??r[columns.find(c=>c.name===n)?.key];
  return rows.filter(r=>/^\[BASIS:(Diagramm|Übersicht)\] /.test(get(r,'Name'))).map(r=>({id:r._id,name:get(r,'Name').split('] ').slice(1).join('] '),file:get(r,'Datei')?.[0],ids:queryTemplateAccess.ids(get(r,'Zugrifffuer'))}))
 }
 async function load(){
  const all=await rows();items=[];
  for(const r of all.filter(r=>!dash||admin||linked(r))){
   try{let d=await fetchTemplate(r.file);if(d.schema==='BASIS-Statistik-1'&&allow(r,d))items.push({...r,d})}catch(err){console.warn('Statistikvorlage nicht lesbar',r.id,err.message)}
  }
  items.sort((a,b)=>a.d.order-b.d.order||a.name.localeCompare(b.name,'de'));
 }
 async function verify(r){
  let now=(await rows()).find(x=>x.id===r.id);
  if(!now||now.file?.url!==r.file?.url||now.ids.slice().sort().join()!==r.ids.slice().sort().join())throw Error('Vorlage geändert. Bitte neu öffnen.');
  const d=await fetchTemplate(now.file);if(!allow(now,d)||!edit(now,d))throw Error('Keine Bearbeitungsfreigabe.');return d
 }
 async function save(d,r){
  if(d.parts.some(c=>!c.textOnly&&!c.query))throw Error('Bitte eine Abfrage auswählen.');
  if(!d.name.trim()||!d.parts.length)throw Error('Name und mindestens ein Element erforderlich.');
  if(!edit(r,d)||!personId)throw Error('Keine Bearbeitungsfreigabe.');
  if(r)await verify(r);
  if(!share(d)&&r){d.grants=r.d.grants;d.pin=r.d.pin;d.tab=r.d.tab;d.order=r.d.order}
  const published=d.parts.filter(c=>c.publish&&!c.textOnly);
  if(!share(d)&&r){
   for(const c of published){
    const same=r.d.parts.some(old=>JSON.stringify(conditions(old))===JSON.stringify(conditions(c))&&['query','value','mode','where','match','series','formula','target','targetMode','snapshotTarget','group','stamp'].every(k=>c[k]===old[k]));
    if(!same)throw Error('Die Daten eines veröffentlichten Stands können nur im Assistenten mit Freigaberecht geändert werden.');
   }
  }
  if(share(d)&&published.length){
   const lines=[];
   for(const c of published){
    const data=await api.evaluate(c.query);if(data.personal)throw Error('Persönliche Abfragen können nur live angezeigt werden.');
    if(c.targetMode==='auto')c.snapshotTarget=withTarget(c,data).target;else delete c.snapshotTarget;
    c.snapshot=aggregate(c,data).map(({name,series,v})=>({name,series,v}));c.stamp=Date.now();
    lines.push(c.title+(c.targetMode==='auto'?' · Gesamtzahl '+c.snapshotTarget:'')+' · '+c.snapshot.length+' Gruppen: '+c.snapshot.slice(0,4).map(g=>g.name+' '+g.series+' '+fmt(g.v)).join(', '));
   }
   if(!confirm('Diese Gruppenbezeichnungen und Zahlen als festen Stand in Personal_Vorlagen speichern? Alle mit direktem Dateizugriff können sie lesen. Keine vertraulichen Gruppen verwenden.\n'+lines.join('\n')))return
  }
  for(const c of d.parts)if(!c.publish){delete c.snapshotTarget;delete c.snapshot;delete c.stamp}
  const file=await uploadDefinition(JSON.stringify(d)),ids=Object.keys(d.grants).filter(k=>['edit','view'].includes(d.grants[k]));
  const rowData={Name:'[BASIS:'+d.kind+'] '+d.name.trim(),Tabellenname:d.tab||d.name,Tabelle:false,Datei:[file]};
  if((pages?.data?.options??pages?.data?.array_data?.options??[]).some(x=>x.name==='Statistiken'))rowData.Seiten=['Statistiken'];
  let rowId=r?.id;
  const link=async(method,otherRowId)=>checked(await sdk[method]({tableName,rowId,linkColumnName:'Zugrifffuer',otherRowId}));
  if(r){
   await verify(r);
   if(share(d))for(const id of r.ids)if(!ids.includes(id))await link('deleteLink',id);
   checked(await sdk.updateRow({tableName,rowId,rowData}))
  }else{
   rowId=checked(await sdk.addRow({tableName,rowData}))?.row?._id;if(!rowId)throw Error('Speicherung nicht bestätigt.')
  }
  if(share(d))for(const id of ids)if(!r?.ids.includes(id))await link('addLink',id);
  await load();tabs();await list(d.kind,false)
 }
 const make=kind=>({schema:'BASIS-Statistik-1',kind,owner:personId,grants:{},name:'',desc:'',order:10,tab:'',parts:kind==='Diagramm'?[fresh()]:[]});
 function tabs(){
  if(!dash)return;
  nav.replaceChildren();if(access.has('abfragen'))btn(nav,'Abfragen',()=>show(false));btn(nav,'Statistiken',()=>list('Übersicht'));
  for(const r of items.filter(r=>r.d.pin))btn(nav,'▥ '+(r.d.tab||r.name),()=>open(r)).style.order=String(1+Math.max(0,r.d.order||0))
 }
 function open(r){show(true);view(structuredClone(r.d),r,false)}
 async function list(k,reload=true){
  kind=k;const n=++epoch;show(true,k);root.replaceChildren();let top=bar(root);
  E('h2',top,dash?'Statistiken':k==='Diagramm'?'Diagramme':'Statistikübersichten');
  if(!dash&&has(k==='Diagramm'?'diagramme':'layout'))btn(top,k==='Diagramm'?'＋ Neues Diagramm':'＋ Neue Übersicht',()=>view(make(k),null,true),'primary');
  let q=E('input',top);q.placeholder='Suchen …';let out=box(root);out.textContent='Vorlagen werden geladen …';
  if(reload)await load();if(n!==epoch)return;
  function paint(){
   out.replaceChildren();
   for(const r of items.filter(x=>(dash||x.d.kind===k)&&x.name.toLowerCase().includes(q.value.toLowerCase()))){
    const line=bar(out);line.classList.add('strow');btn(line,r.name,()=>open(r),'primary');E('span',line,r.d.desc||r.d.kind);
    if(edit(r,r.d))btn(line,'Bearbeiten',()=>view(structuredClone(r.d),r,true));
    if(!dash&&edit(r,r.d)){
     btn(line,'Duplizieren',()=>{let d=structuredClone(r.d);d.name+=' – Kopie';d.owner=personId;d.grants={};d.pin=false;for(let c of d.parts){delete c.snapshotTarget;delete c.snapshot;c.publish=false}view(d,null,true)});
     if(has('loeschen')&&(admin||own(r.d)))btn(line,'Löschen',async()=>{if(confirm(r.name+' dauerhaft löschen?')){await verify(r);checked(await sdk.deleteRow({tableName,rowId:r.id}));await list(k)}})
    }
   }
   if(!out.children.length)E('p',out,'Keine passenden Vorlagen.')
  }
  q.oninput=paint;paint()
 }
 function view(d,r,editing){
  ++epoch;root.replaceChildren();let top=bar(root),single=d.kind==='Diagramm';
  btn(top,'‹ Zur Liste',()=>list(d.kind));E('h2',top,d.name||d.kind);
  if(!editing&&edit(r,d))btn(top,'Bearbeiten',()=>view(d,r,true));
  if(editing){
   let saveBtn=btn(top,'Speichern',async()=>{saveBtn.disabled=true;try{await save(d,r)}finally{saveBtn.disabled=false}},'primary');
   let a=bar(root);field(a,'Name',d,'name');field(a,'Beschreibung',d,'desc');
   if(share(d)){
    let s=E('details',root,null,'stbox');E('summary',s,'Dashboard und Rollenfreigaben');
    let t=bar(s);field(t,'Eigener Reiter',d,'pin','checkbox');field(t,'Reitername',d,'tab');field(t,'Reihenfolge',d,'order','number');
    let l=bar(s);for(let role of roles)field(l,role.Bezeichung,d.grants,role._id,[['','Keine Freigabe'],['view','Anzeigen'],['edit','Bearbeiten']]);
   }
   if(!single){
    let t=bar(root);
    for(const entry of items.filter(x=>x.d.kind==='Diagramm'&&edit(x,x.d)))btn(t,'＋ '+entry.name,()=>{let c=structuredClone(entry.d.parts[0]);c.publish=false;delete c.snapshotTarget;delete c.snapshot;d.parts.push(c);draw()});
    E('small',t,'Gespeicherte Diagramme werden mit ihren Filtern kopiert. Für andere Filter das Diagramm im Assistenten ändern und neu einfügen.');
    for(const type of ['Überschrift','Text','Trennlinie'])btn(t,'＋ '+type,()=>{d.parts.push({textOnly:type,title:type,w:12,h:110});draw()})
   }
  }else if(d.desc)E('p',root,d.desc);
  const area=E('div',root,null,'starea');let dragging;
  function draw(){
   area.replaceChildren();
   d.parts.forEach((c,i)=>{
    const card=box(area);card.style.gridColumn='span '+(single?12:clamp(c.w||6,1,12));if(!single){card.style.height=clamp(c.h||385,85,2000)+'px';card.style.overflow='auto'}
    const line=bar(card);
    if(editing&&!single){
     let move=E('strong',line,'⠿ Verschieben');move.draggable=true;move.ondragstart=e=>{dragging=i;e.dataTransfer.setData('text/plain',String(i))};card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();if(Number.isInteger(dragging)){d.parts.splice(i,0,d.parts.splice(dragging,1)[0]);dragging=null;draw()}};
     let size=E('input',line);size.type='range';size.min=3;size.max=12;size.value=c.w;size.title='Breite';size.oninput=()=>{c.w=+size.value;card.style.gridColumn='span '+c.w};
     card.style.resize='vertical';card.onpointerup=()=>c.h=card.offsetHeight;
     btn(line,'Entfernen',()=>{d.parts.splice(i,1);draw()})
    }
    if(c.textOnly){if(editing&&c.textOnly!=='Trennlinie')field(card,c.textOnly,c,'title');else E(c.textOnly==='Überschrift'?'h2':c.textOnly==='Text'?'p':'hr',card,c.title);return}
    const split=E('div',card,null,'stsplit'),settings=E('div',split),plot=E('div',split);settings.hidden=true;
    let data,serial=0;
    async function read(){
     const task=++serial;data=null;plot.textContent='Lade Daten …';
     if(c.query)try{const result=await api.evaluate(c.query);if(task!==serial)return;data=result}catch(e){plot.textContent=e.message}
     if(task!==serial)return;
     render()
    }
    function render(){
     plot.replaceChildren();
     try{
      
      let gs=data?aggregate(c,data):c.snapshot;
      if(!gs){E('p',plot,c.query?'Keine Live-Daten verfügbar. Abfrage, Quellrechte und Veröffentlichung prüfen.':'Wähle eine gespeicherte Abfrage.');return}
      const cols=(data?.cols||[]).filter(([k])=>c.columns.includes(k)),authorized=data&&cols.length&&(admin||!c.roles.length||c.roles.some(id=>assigned.has(id)));
      const records=g=>[cols.map(x=>x[1]),...g.rows.map(r=>cols.map(x=>r[x[0]]))];
      const details=E('div'),detail=authorized&&c.detail?g=>{details.replaceChildren();E('h3',details,g.name+' · '+g.rows.length+' Datensätze');grid(details,records(g));btn(details,'Schließen',()=>details.replaceChildren())}:null;
      const canvas=graph(plot,withTarget(c,data),gs,detail);E('small',plot,data?'Live · '+new Date().toLocaleString('de-DE'):'Veröffentlichter Stand · '+new Date(c.stamp).toLocaleString('de-DE'));
      let tools=bar(plot);
      if(c.png)btn(tools,'PNG',()=>canvas.toBlob(b=>dl(b,c.title+'.png')));
      if(c.pdf)btn(tools,'PDF / Druck',()=>{let img=E('img',document.body,null,'stprint');img.src=canvas.toDataURL();img.onload=()=>{window.print();img.remove()}});
      if(c.xlsx)btn(tools,'Excel',()=>dl(bwRosterWorkbook([['Gruppe','Serie','Wert'],...gs.map(g=>[g.name,g.series,g.v])]),c.title+'.xlsx'));
      if(authorized&&c.raw)btn(tools,'Einzeldaten',()=>dl(bwRosterWorkbook(records({rows:gs.flatMap(g=>g.rows)})),c.title+'-Details.xlsx'));
      plot.append(details)
     }catch(e){plot.replaceChildren();E('p',plot,e.message)}
    }
    async function configure(){
     settings.hidden=false;settings.replaceChildren();const author=single&&!dash;let qs=author?await api.queries():[];
     let src=bar(settings);
     if(author)field(src,'1 · Abfrage',c,'query',[['','Bitte wählen'],...qs.map(q=>[q.id,q.name])],async()=>{Object.assign(c,{value:'',where:'',match:'',negate:false,filterGroups:{},combine:'UND',extraFilters:[],group:'',series:'',columns:[],publish:false});delete c.snapshotTarget;delete c.snapshot;await read();await configure()});
     field(src,'Titel',c,'title','text',render);
     let opts=[['','Gesamt'],...(data?.cols||[])],group=bar(settings);
     function redraw(){render();configure().catch(e=>alert(e.message))}
     if(data){
      field(group,'2 · Berechnung',c,'mode',modes,redraw);
      if(!['Anzahl','Anteil (%)'].includes(c.mode))field(group,'Wertspalte',c,'value',[['','Auswählen'],...data.cols],render);
      if(c.mode==='Formel'){field(group,'Formel',c,'formula','text',render);E('small',group,'Anzahl, Gesamt, Summe, Ziel und + − * / ( )')}
      if(!['Kennzahl','Fortschritt','Tacho'].includes(c.type))field(group,'Gruppieren nach',c,'group',opts,render);
      if(c.type==='Gestapelt')field(group,'Serie',c,'series',opts,render);
      if(author){
       const panel=box(settings);
       E('strong',panel,'Feste Diagrammfilter');
       E('small',panel,'UND verlangt alle Bedingungen, ODER mindestens eine. Die Übersicht und das Dashboard übernehmen diese Auswahl.');
       const rules=E('div',panel);
       function paintRules(){
        rules.replaceChildren();
        const all=[c,...(c.extraFilters||[])];
        const groups=[...new Set([0,...all.map(f=>f.groupIndex||0)])].sort((a,b)=>a-b);
        const modes=['UND','ODER'];
        c.filterGroups??={};c.combine??='UND';
        if(groups.length>1)field(rules,'Gruppen verbinden',c,'combine',modes,render);
        for(const id of groups){
         const block=box(rules),head=bar(block);
         const config=c.filterGroups[id]??={mode:'UND',exclude:false};
         E('strong',head,'Gruppe '+(groups.indexOf(id)+1));
         field(head,'Bedingungen verbinden',config,'mode',modes,render);
         field(head,'Gruppe ausschließen',config,'exclude','checkbox',render);
         all.forEach((f,i)=>{
          if((f.groupIndex||0)!==id)return;
          const line=bar(block),opts=[['','Alle'],...data.cols];
          if(f.where&&!data.cols.some(([k])=>k===f.where))opts.push([f.where,'Spalte fehlt · bitte neu wählen']);
          const values=()=>[...new Set(data.rows.map(row=>str(row[f.where])))].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}));
          field(line,i?'Spalte '+(i+1):'Filter',f,'where',opts,()=>{
           f.match=f.where?(values()[0]??''):'';
           paintRules();render()
          });
          if(f.where){
           const choices=values().map(v=>[v,v||'(leer)']);
           if(!choices.some(([v])=>v===f.match))choices.unshift([f.match,(f.match||'(leer)')+' · derzeit ohne Treffer']);
           field(line,i?'Wert '+(i+1):'Filterwert',f,'match',choices,render);
           field(line,'Ist nicht',f,'negate','checkbox',render)
          }
          if(i)btn(line,'Entfernen',()=>{c.extraFilters.splice(i-1,1);paintRules();render()})
         });
         btn(block,'＋ Bedingung',()=>{(c.extraFilters??=[]).push({where:'',match:'',groupIndex:id});paintRules()});
         if(id)btn(block,'Gruppe entfernen',()=>{c.extraFilters=c.extraFilters.filter(f=>f.groupIndex!==id);delete c.filterGroups[id];paintRules();render()})
        }
        btn(rules,'＋ Filtergruppe',()=>{const id=Math.max(...groups)+1;delete c.filterGroups[id];(c.extraFilters??=[]).push({where:'',match:'',groupIndex:id});paintRules()});
        E('small',rules,'Leere Gruppen werden ignoriert. Der automatische Zielwert bezieht sich auf die gesamte Abfrage.')
       }
       paintRules()
      }
     }
     let style=bar(settings);
     field(style,'3 · Diagramm',c,'type',types,()=>{if(['Kennzahl','Fortschritt','Tacho'].includes(c.type))c.group='';if(c.type!=='Gestapelt')c.series='';redraw()});
     field(style,'Farbpalette',c,'palette',Object.keys(palettes),render);
     c.targetMode??='manual';
     field(style,'Zielwert',c,'targetMode',[['auto','Maximalwert der Abfrage'],['manual','Frei definieren']],redraw);
     if(c.targetMode==='auto'){
      const hint=E('small',style);
      const explain=()=>{hint.textContent=(data||Number.isSafeInteger(c.snapshotTarget)?'100 % = '+fmt(withTarget(c,data).target):'Gesamtzahl aus der Abfrage')+(c.mode==='Eindeutig'&&c.value?' eindeutige Werte':' Zeilen')+' vor den Diagrammfiltern.'};
      explain();group.addEventListener('change',explain);
     }else{
      field(style,'Freier Zielwert',c,'target','number',render);
      field(style,'Prozentbasis',c,'base',['Ziel','Summe'],render);
     }
     const formats=[['{Wert}','Zahl'],['{Prozent}','Prozent'],['{Wert} von {Ziel}','Ist von Soll'],['{Wert} von {Ziel} ({Prozent})','Kombiniert'],['','Ausblenden'],['frei','Eigener Text']];
     let select={format:formats.some(([k])=>k===c.custom)?c.custom:'frei'};
     field(style,'Wertanzeige',select,'format',formats,()=>{if(select.format!=='frei'){c.custom=select.format;input.value=c.custom;render()}else input.focus()});
     let input=field(style,'Text mit Platzhaltern',c,'custom','text',render);
     input.oninput=()=>{c.custom=input.value;render()};
     E('small',settings,'Beispiel: {Wert} von {Ziel} Plätzen · {Prozent} · {Einheit}');
     field(style,'Einheit',c,'unit','text',render);
     const positions=['Ring','Kreis'].includes(c.type)?['Innen','Außen']:['Kennzahl','Fortschritt','Tacho'].includes(c.type)?['Mitte','Oben','Unten']:c.type==='Balken'?['Rechts','Innen','Oben']:c.type==='Tabelle'?['Rechts','Mitte','Links']:c.type==='Gestapelt'?['Innen','Oben','Unten']:['Oben','Mitte','Unten'];
     if(!positions.includes(c.position))c.position=positions[0];
     field(style,'Position',c,'position',positions,render);
     let a=E('details',settings);E('summary',a,'Darstellung und Interaktion');
     let b=bar(a);
     for(const [k,t] of Object.entries({showTitle:'Titel',legend:'Legende',scale:'Skala / Achse',limits:'Ampel'}))field(b,t,c,k,'checkbox',render);
     field(b,'Gelb ab %',c,'low','number',render);field(b,'Grün ab %',c,'high','number',render);
     if(share(d)){
      E('h4',a,'Freigaben pro Diagramm');b=bar(a);
      for(const [k,t] of Object.entries({detail:'Detailansicht',xlsx:'Excel',pdf:'PDF',png:'PNG',raw:'Einzeldaten exportieren',publish:'Gruppenwerte als festen Stand veröffentlichen'}))field(b,t,c,k,'checkbox',render);
      function checks(header,entries,key){
       E('p',a,header);let l=bar(a);
       for(const [id,title] of entries){let o={on:c[key].includes(id)};field(l,title,o,'on','checkbox',()=>{c[key]=c[key].filter(x=>x!==id);if(o.on)c[key].push(id);render()})}
      }
      checks('Detailspalten und Einzeldatenexport · keine Auswahl sperrt beides',data?.cols||[],'columns');
      checks('Detailrollen · leer erlaubt alle mit Datenzugriff',roles.map(r=>[r._id,r.Bezeichung]),'roles')
     }
    }
    const ready=read();
    if(editing&&has('diagramme')){
     if(single){split.classList.add('twocol');ready.then(configure).catch(e=>E('p',settings,e.message))}
     else btn(line,'Einstellungen',async()=>{if(settings.hidden){await ready;await configure()}else settings.hidden=true})
    }
   });
  }
  draw()
 }
 return {list,load,tabs,start:async id=>{await load();show(true,'Diagramm');const d=make('Diagramm');d.parts[0].query=id||'';view(d,null,true)}}
}
function assistant(api,getId){
 const has=k=>api.access.has(k),nav=document.querySelector('#personal-nav'),main=document.querySelector('#abfragen');
 if(!has('statistik-ansehen'))return;
 const root=E('section',null,null,'stroot'),tabs=E('nav',null,null,'stroot stnav');nav.before(tabs,root);let buttons={};
 function show(on,k){root.hidden=!on;nav.hidden=main.hidden=on;for(let [name,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(name===(on?k:'Abfragen')))}
 const instance=app(api,root,false,null,show);
 if(has('abfragen'))buttons.Abfragen=btn(tabs,'Abfragen',()=>show(false));
 buttons.Diagramm=btn(tabs,'Diagramme',()=>instance.list('Diagramm'));
 buttons.Übersicht=btn(tabs,'Statistikübersichten',()=>instance.list('Übersicht'));
 if(has('statistik-diagramme')&&has('abfragen'))btn(document.querySelector('#result-heading').parentElement,'Diagramm erstellen',()=>instance.start(getId()));
 show(false);if(!has('abfragen'))buttons.Diagramm.click()
}
function dashboard(host,navigation,status,cards){
 if(!bwAccess.has('statistik-ansehen'))return;
 const nav=E('nav',null,null,'stroot stnav'),root=E('section',null,null,'stroot');host.prepend(nav,root);
 function show(on){root.hidden=!on;navigation.hidden=status.hidden=cards.hidden=on}
 show(false);
 return {async refresh(access,config){
  const shadow=E('div').attachShadow({mode:'open'});shadow.append(document.getElementById('dashboard-query-template').content.cloneNode(true));
  try{
   const api=mountBasisQuery({root:shadow,access,config,statsOnly:true,templateId:'stats'});
   const instance=app(api,root,true,nav,show);root.replaceChildren();await instance.load();instance.tabs();
   if(!access.has('abfragen')||!root.hidden)await instance.list('Übersicht',false)
  }catch(e){root.replaceChildren();nav.replaceChildren();E('span',nav,'Statistiken · '+e.message)}
 }}
}
return {assistant,dashboard};
})();
