import { archiveFilename, archiveZip, reserveFilename, saveToDirectory } from './archive.mjs';
import { sharePointFolderUrl } from './sharepoint-config.mjs';
import { makeMail } from './mail.mjs';
let pdfjs;

const vendor=new URL('./vendor/',import.meta.url);
const {templateTable,peopleTable,resolve,personName,versionText}=globalThis.formData;
const $=id=>document.getElementById(id);
const rule=$('rule'), source=$('source');
const tables=new Map(), selection=new Set(), sourcePicks=new Map();
let session,template,activeStep='templates',target,ruleIndex=-1,revision=0,sourceJob=0,previewJob=0;
let runPeopleIds=null, runQueryId='', runQueryListRequest=0;
let mailDraft, displayedPdf, archiveFiles, archiveBusy=false;
let editView,runView,previewRun,previewIndex=0,locked=false;

function el(tag,text){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 return node;
}
function btn(text,action){
 const button=el('button',text);
 button.type='button';
 button.addEventListener('click',action);
 return button;
}
function label(text,input){
 const wrap=el('label',text);
 wrap.append(input);
 return wrap;
}
function choice(values,placeholder){
 const select=el('select');
 if(placeholder)select.add(new Option(placeholder,''));
 for(const [text,value] of values)select.add(new Option(text,value));
 return select;
}
function status(text,error=false){
 $('status').textContent=text;
 $('status').dataset.error=String(error);
}
function report(error){status(error?.message||String(error),true);}
function clearPreview(){
 previewJob++;
 previewRun=null;
 displayedPdf=null;
 $('mail-person').disabled=true;
 $('archive-person').disabled=true;
 $('preview-person').textContent='';
 $('prev-person').disabled=$('next-person').disabled=true;
 runView?.clear();
}
function updateTabs(){
 $('forms-refresh').disabled=locked;
 $('mail-all').disabled=locked;
 $('check-results').disabled=locked;
 $('run').inert=locked; $('run-people-query').disabled=locked; $('people-filters').disabled=locked;
 $('archive-all').disabled=locked;
 $('archive-person').disabled=locked||!displayedPdf;
 $('mail-person').disabled=locked||!displayedPdf;
 for(const button of document.querySelectorAll('#forms-nav button')){
   const step=button.dataset.step;
   button.disabled=locked||step==='mapping'&&(!template||template.parts||!session.can('vorlagen-pflegen'))||
     step==='run'&&(!template||!session.can('seriendruck'));
   if(activeStep===step)button.setAttribute('aria-current','page');
   else button.removeAttribute('aria-current');
 }
}
function go(step){
 if(!['templates','packages'].includes(step)&&!template||step==='mapping'&&(template.parts||!session.can('vorlagen-pflegen'))||
    step==='run'&&!session.can('seriendruck'))return;
 if(activeStep==='run'&&step!=='run'){sigValues.clear();commonKey='';$('sig-run').replaceChildren();clearPreview();}
 activeStep=step;
 for(const id of ['templates','packages','mapping','run'])$(id).hidden=id!==step;
 updateTabs();
 if(step==='run'){drawPeople();drawManual();if(session.queries)void loadPeopleQueries().catch(report);}
}
function busy(action){
 return async (...args)=>{
   if(locked)return;
   locked=true;updateTabs();
   try{await action(...args);}catch(error){report(error);}
   finally{locked=false;updateTabs();}
 };
}
async function pdfDocument(bytes){
 if(!pdfjs){
   pdfjs=await import('./vendor/pdf.min.mjs');
   pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',vendor).href;
 }
 const url=name=>new URL(name+'/',vendor).href;
 return pdfjs.getDocument({data:bytes.slice(),cMapUrl:url('cmaps'),cMapPacked:true,
   standardFontDataUrl:url('standard_fonts'),wasmUrl:url('wasm'),iccUrl:url('iccs'),isEvalSupported:false}).promise;
}
function makeView(host,interactive=false){
 let pdf,pageNumber=1,token=0,view,renderer,widgets=[];
 const canvas=el('canvas'),sheet=el('div'),pageLabel=el('span');
 sheet.className='sheet';
 sheet.append(canvas);
 const bar=el('div');bar.className='actions';
 const back=btn('Vorige Seite',()=>void display(pageNumber-1).catch(report));
 const next=btn('Nächste Seite',()=>void display(pageNumber+1).catch(report));
 bar.append(back,pageLabel,next);
 const built={markers(){paintMarkers();},clear,async reveal(name){
   if(!pdf||widgets.some(widget=>widget.fieldName===name))return;
   const document=pdf;
   for(let number=1;number<=document.numPages;number++){
     const page=await document.getPage(number);
     const annotations=await page.getAnnotations();
     if(document!==pdf||target?.name!==name)return;
     if(annotations.some(widget=>widget.fieldName===name)){await display(number);return;}
   }
 }};
 function clear(){
   token++;
   renderer?.cancel();
   if(pdf)void pdf.destroy().catch(()=>{});
   pdf=null;
   view=null;
   host.replaceChildren();
 }
 function signatureMarkers(){
   if(!interactive)return;
   sheet.querySelectorAll('.sig-frame').forEach(n=>n.remove());
   const list=$('sig-list');list.replaceChildren();
   if(!template?.signatures||!view)return;
   const clamp=(n,max)=>Math.max(0,Math.min(n,max));
   const rect=(x,y,w,h)=>{
     const [a,b]=view.convertToPdfPoint(x,y),[c,d]=view.convertToPdfPoint(x+w,y+h);
     return [Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)];
   };
   function changed(){
     revision++;clearPreview();sigValues.clear();commonKey='';
     signatureMarkers();status('Unterschriftenfelder geändert. Bitte Zuordnungen speichern.');
   }
   $('sig-add').onclick=()=>{
     if(locked||!session.can('vorlagen-pflegen'))return;
     const w=Math.min(170*view.scale,view.width*.8),h=Math.min(48*view.scale,view.height*.2);
     template.signatures.push({label:'Unterschrift '+(template.signatures.length+1),page:pageNumber,rect:rect((view.width-w)/2,(view.height-h)/2,w,h)});
     changed();list.lastChild.querySelector('input').select();
   };
   template.signatures.forEach((s,i)=>{
     const row=el('div');row.className='sig-card';
     const title=textInput(s.label,true);title.maxLength=100;
     title.onchange=()=>{if(!title.value.trim()){title.value=s.label;return;}s.label=title.value.trim();revision++;clearPreview();const frame=sheet.querySelector('[data-sig="'+i+'"]');if(frame)frame.textContent=s.label;};
     row.append(label('Bezeichnung · Seite '+s.page,title));
     const actions=el('div');actions.className='actions';
     actions.append(btn('Anzeigen',async()=>{try{await display(s.page);sheet.querySelector('[data-sig="'+i+'"]')?.focus();}catch(e){report(e);}}),
       btn('Entfernen',()=>{if(!locked){template.signatures.splice(i,1);changed();}}));
     list.append(row);
     if(s.page===pageNumber){
       const [a,b,c,d]=view.convertToViewportRectangle(s.rect);
       let x=Math.min(a,c),y=Math.min(b,d),w=Math.abs(c-a),h=Math.abs(d-b);
       const frame=btn(s.label,()=>{});frame.className='sig-frame';frame.dataset.sig=i;frame.title=s.label+' · Zum Verschieben ziehen';
       function place(){
         Object.assign(frame.style,{left:x/view.width*100+'%',top:y/view.height*100+'%',width:w/view.width*100+'%',height:h/view.height*100+'%'});
       }
       function commit(){s.rect=rect(x,y,w,h);changed();}
       const dims=el('div');dims.className='actions';
       const factor=view.scale*72/25.4;
       for(const [caption,value] of [['Breite',w],['Höhe',h]]){
         const n=el('input');n.type='number';n.min=1;n.step='any';n.value=(value/factor).toFixed(1);
         n.onchange=()=>{
           if(n.valueAsNumber>=1){
             if(caption==='Breite')w=Math.min(view.width,n.valueAsNumber*factor);
             else h=Math.min(view.height,n.valueAsNumber*factor);
             x=clamp(x,view.width-w);y=clamp(y,view.height-h);commit();
           }else n.value=(value/factor).toFixed(1);
         };
         dims.append(label(caption+' (mm)',n));
       }
       row.append(dims);
       let drag;
       frame.onpointerdown=e=>{
         if(locked||e.button!==0)return;
         frame.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,x,y];
       };
       frame.onpointermove=e=>{
         if(!drag)return;
         const box=canvas.getBoundingClientRect();
         x=clamp(drag[2]+(e.clientX-drag[0])*view.width/box.width,view.width-w);
         y=clamp(drag[3]+(e.clientY-drag[1])*view.height/box.height,view.height-h);place();
       };
       frame.onpointercancel=()=>{drag=null;signatureMarkers();};
       frame.onpointerup=()=>{if(drag&&(drag[2]!==x||drag[3]!==y))commit();else title.focus();drag=null;};
       frame.onkeydown=e=>{
         const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
         if(!dir)return;e.preventDefault();
         x=clamp(x+dir[0]*view.scale,view.width-w);y=clamp(y+dir[1]*view.scale,view.height-h);
         commit();sheet.querySelector('[data-sig="'+i+'"]')?.focus({preventScroll:true});
       };
       place();sheet.append(frame);
     }
     row.append(actions);
   });
 }
 function paintMarkers(){
   signatureMarkers();
   for(const node of sheet.querySelectorAll('.marker,.widget-frame'))node.remove();
   if(!interactive||!view||!template)return;
   for(const widget of widgets){
     const rect=template.moves[widget.id]??widget.rect;
     const frame=btn('',event=>{
       if(event.shiftKey&&view){
         const box=canvas.getBoundingClientRect();
         const [x,y]=view.convertToPdfPoint((event.clientX-box.left)*view.width/box.width,
           (event.clientY-box.top)*view.height/box.height);
         editRule({kind:'point',page:pageNumber,x,y,rotation:view.rotation,mark:false});
       }else selectField(widget.fieldName);
     });
     frame.className='widget-frame';
     frame.title=widget.fieldName;
     frame.setAttribute('aria-label',widget.fieldName);
     const selected=target?.kind==='field'&&target.name===widget.fieldName;
     frame.setAttribute('aria-pressed',String(selected));
     function position(rectangle){
       const [x1,y1,x2,y2]=view.convertToViewportRectangle(rectangle);
       frame.style.left=Math.min(x1,x2)/view.width*100+'%';
       frame.style.top=Math.min(y1,y2)/view.height*100+'%';
       frame.style.width=Math.abs(x2-x1)/view.width*100+'%';
       frame.style.height=Math.abs(y2-y1)/view.height*100+'%';
     }
     position(rect);
     if(/^\d+R\d*$/.test(widget.id)){
       let start, next;
       frame.onpointerdown=event=>{
         if(locked||event.button!==0||event.shiftKey)return;
         start=[event.clientX,event.clientY];
         frame.setPointerCapture(event.pointerId);
       };
       frame.onpointermove=event=>{
         if(!start||locked)return;
         const box=canvas.getBoundingClientRect();
         const [x,y]=view.convertToPdfPoint((event.clientX-start[0])*view.width/box.width,
           (event.clientY-start[1])*view.height/box.height);
         const [ox,oy]=view.convertToPdfPoint(0,0);
         if(!next&&Math.hypot(event.clientX-start[0],event.clientY-start[1])<4)return;
         const [minX,minY,maxX,maxY]=view.viewBox;
         const dx=Math.min(maxX-rect[2],Math.max(minX-rect[0],x-ox));
         const dy=Math.min(maxY-rect[3],Math.max(minY-rect[1],y-oy));
         next=rect.map((value,index)=>value+(index%2?dy:dx));
         position(next);
       };
       frame.onpointercancel=()=>{start=null;next=null;position(rect);};
       frame.onpointerup=()=>{
         start=null;
         if(!next)return;
         template.moves[widget.id]=next;
         next=null;
         revision++;clearPreview();
         if(target?.name!==widget.fieldName)selectField(widget.fieldName);
         else paintMarkers();
         status('PDF-Feld verschoben. Speichere die Zuordnung, um die Position zu übernehmen.');
       };
     }
     sheet.append(frame);
   }
   template.mappings.forEach((mapping,index)=>{
     const {target:position}=mapping;
     if(position.kind!=='point'||position.page!==pageNumber)return;
     const [x,y]=view.convertToViewportPoint(position.x,position.y);
     const mark=btn(String(index+1),()=>editRule(position,index));
     mark.className='marker';
     mark.style.left=x/view.width*100+'%';mark.style.top=y/view.height*100+'%';
     mark.title=mapping.label;
     let from, next;
     mark.onpointerdown=event=>{
       if(locked||event.button!==0)return;
       from=[event.clientX,event.clientY];
       mark.setPointerCapture(event.pointerId);
     };
     mark.onpointermove=event=>{
       if(!from||locked)return;
       const dx=event.clientX-from[0],dy=event.clientY-from[1];
       if(!next&&Math.hypot(dx,dy)<4)return;
       const box=canvas.getBoundingClientRect();
       const px=Math.max(0,Math.min(view.width,x+dx*view.width/box.width));
       const py=Math.max(0,Math.min(view.height,y+dy*view.height/box.height));
       next=view.convertToPdfPoint(px,py);
       mark.style.left=px/view.width*100+'%';mark.style.top=py/view.height*100+'%';
     };
     mark.onpointercancel=()=>{from=null;next=null;paintMarkers();};
     mark.onpointerup=()=>{
       from=null;
       if(!next)return;
       [position.x,position.y]=next;
       if(ruleIndex===index&&target)[target.x,target.y]=next;
       next=null;revision++;clearPreview();paintMarkers();
       status('Position geändert. Speichere die Zuordnung, um sie zu übernehmen.');
     };
     sheet.append(mark);
   });
 }
 if(interactive)canvas.addEventListener('click',event=>{
   if(locked||!view)return;
   const box=canvas.getBoundingClientRect();
   const [x,y]=view.convertToPdfPoint((event.clientX-box.left)*view.width/box.width,
     (event.clientY-box.top)*view.height/box.height);
   const widget=!event.shiftKey&&widgets.find(({rect})=>rect&&
     x>=Math.min(rect[0],rect[2])&&x<=Math.max(rect[0],rect[2])&&
     y>=Math.min(rect[1],rect[3])&&y<=Math.max(rect[1],rect[3]));
   if(widget&&!template.moves[widget.id])selectField(widget.fieldName);
   else editRule({kind:'point',page:pageNumber,x,y,rotation:view.rotation,mark:false});
 });
 async function display(number){
   if(!pdf||number<1||number>pdf.numPages)return;
   const stamp=++token;
   renderer?.cancel();
   const page=await pdf.getPage(number);
   if(stamp!==token)return;
   const annotations=interactive?await page.getAnnotations():[];
   if(stamp!==token)return;
   widgets=annotations.filter(entry=>entry.rect&&template?.native.some(field=>field.name===entry.fieldName));
   const viewport=page.getViewport({scale:1.55});
   const offscreen=el('canvas');
   offscreen.width=Math.ceil(viewport.width);
   offscreen.height=Math.ceil(viewport.height);
   renderer=page.render({canvasContext:offscreen.getContext('2d'),viewport,annotationMode:interactive?pdfjs.AnnotationMode.DISABLE:pdfjs.AnnotationMode.ENABLE});
   try{await renderer.promise;}catch(error){if(stamp!==token||error.name==='RenderingCancelledException')return;throw error;}
   if(stamp!==token)return;
   canvas.width=offscreen.width;canvas.height=offscreen.height;
   canvas.getContext('2d').drawImage(offscreen,0,0);
   view=viewport;pageNumber=number;
   pageLabel.textContent='Seite '+number+' / '+pdf.numPages;
   back.disabled=number===1;next.disabled=number===pdf.numPages;
   paintMarkers();
 }
 built.open=async bytes=>{
   clear();
   const stamp=token;
   const opened=await pdfDocument(bytes);
   if(stamp!==token){await opened.destroy();return;}
   pdf=opened;
   host.replaceChildren(bar,sheet);
   await display(1);
 };
 return built;
}

async function hash(bytes){
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
async function loadTable(name,refresh=false){
 if(refresh||!tables.has(name))tables.set(name,await session.read(name));
 return tables.get(name);
}
function templateRoleSelection(form){
 return new FormData(form).getAll('template-role');
}
function roleChoices(host,selected=[]){
 const enabled=new Set(selected);
 host.replaceChildren(el('legend','Zugriff für Rollen'));
 for(const role of session.roleOptions){
   const input=el('input');input.type='checkbox';input.name='template-role';input.value=role.id;input.checked=enabled.has(role.id);
   const line=el('label');line.className='template-role-choice';line.append(input,role.name);host.append(line);
 }
 host.append(el('small','Ohne Auswahl gilt die bisherige allgemeine Seitenfreigabe.'));
}
let editorReady=false;
const excluded=new Set();
const packKey=(person,part)=>JSON.stringify([person.id,part.row.id]);
function packageIds(row){
 try{
   const data=JSON.parse(versionText(row));
   if(data.kind==='basis-package-v1'&&Array.isArray(data.ids)&&data.ids.length&&data.ids.every(id=>typeof id==='string'))return [...new Set(data.ids)];
 }catch{}
}
function renderPacks(all,valid){
 const host=$('pack-list'),form=$('pack-editor'),options=$('pack-options');
 host.replaceChildren();form.hidden=!session.can('vorlagen-pflegen');
 const available=new Map(valid.map(r=>[r.id,r]));
 if(!form.hidden){
   const old=new Set(new FormData(form).getAll('part'));
   roleChoices($('pack-roles'),templateRoleSelection(form));options.replaceChildren();
   for(const row of valid){
     const input=el('input');input.type='checkbox';input.name='part';input.value=row.id;input.checked=old.has(row.id);
     const line=el('label');line.append(input,formPdf.valueOf(row.named.Name));options.append(line);
   }
   form.onsubmit=e=>{
     e.preventDefault();
     void busy(async()=>{
       const ids=new FormData(form).getAll('part'),name=form.elements.packname.value.trim();
       if(!name||!ids.length)throw Error('Bitte Paketnamen und mindestens ein Formular auswählen.');
       for(const id of ids)await session.checkUse(available.get(id));
       await session.add(name,null,JSON.stringify({kind:'basis-package-v1',ids}),templateRoleSelection(form));
       form.reset();await renderTemplates();status('Formularpaket gespeichert.');
     })();
   };
 }
 for(const row of all){
   const ids=packageIds(row);
   if(!ids||!session.mayUse(row))continue;
   const complete=ids.every(id=>available.has(id));
   if(!complete&&!session.can('vorlagen-pflegen'))continue;
   const card=el('article'),actions=el('div');actions.className='actions';
   card.append(el('strong',formPdf.valueOf(row.named.Name)),el('small',complete?ids.map(id=>formPdf.valueOf(available.get(id).named.Name)).join(' · '):'Mindestens ein Formular fehlt oder ist nicht freigegeben.'));
   if(complete&&session.can('seriendruck'))actions.append(btn('Öffnen',busy(async()=>{
     await session.checkUse(row);
     const parts=[];
     for(const id of ids)parts.push(await readForm(available.get(id)));
     const signatures=new Map();
     for(const part of parts)for(const m of part.mappings){
       if(m.source.kind!=='manual')continue;
       const descriptor=part.native.find(f=>f.name===m.target.name);
       const signature=JSON.stringify([m.target.mark?'Checkbox':descriptor?.type||'Text',descriptor?.options]);
       const previous=signatures.get(m.source.key);
       if(previous&&previous!==signature)m.source.key=formPdf.valueOf(part.row.named.Name)+' · '+m.source.key;
       signatures.set(m.source.key,signature);
     }
     const mappings=parts.flatMap(p=>p.mappings.filter(m=>m.source.kind==='manual').map(m=>({...m,packDescriptor:p.native.find(f=>f.name===m.target.name)})));
     await activateForm({row,parts,mappings,native:[],moves:{}},'run');
   })));
   if(session.can('vorlagen-loeschen'))actions.append(btn('Paket löschen',busy(async()=>{
     if(!confirm('Nur das Formularpaket löschen? Die Formulare bleiben erhalten.'))return;
     await session.remove(row);
     if(template?.row.id===row.id){template=null;clearPreview();updateTabs();}
     await renderTemplates();
   })));
   card.append(actions);host.append(card);
 }
 if(!host.children.length)host.append(el('p','Keine verfügbaren Formularpakete.'));
}
const sigValues=new Map();
let commonKey='';
function sigKey(part,i){return JSON.stringify([part.row.id,i]);}
function sigState(key){
 if(!sigValues.has(key))sigValues.set(key,{all:true,shared:{mode:'digital'},byPerson:new Map(),person:''});
 return sigValues.get(key);
}
function sigValue(state,id){
 return state.all?state.shared:state.byPerson.get(id)||{mode:'blank'};
}
function sigSnapshot(part,people){
 return people.map(p=>part.signatures.map((s,i)=>{
   const key=sigKey(part,i),v=sigValue(sigState(key),p.id);
   if(['image','draw'].includes(v.mode)&&!v.png)throw Error(personName(p)+' · '+s.label+' – Bitte Unterschrift ergänzen.');
   return {...s,key,mode:v.mode,png:v.png};
 }));
}
function drawSignatures(){
 const root=$('sig-run');root.replaceChildren();
 if(!template)return;
 const people=session.people.rows.filter(p=>selection.has(p.id));
 const entries=(template.parts||[template]).flatMap(part=>(part.signatures||[]).map((s,i)=>({
   key:sigKey(part,i),title:(template.parts?formPdf.valueOf(part.row.named.Name)+' · ':'')+s.label+' · Seite '+s.page,
   people:people.filter(p=>!template.parts||!excluded.has(packKey(p,part)))
 }))).filter(e=>e.people.length);
 if(!entries.length){commonKey='';return;}
 root.append(el('h3','Unterschriften'),el('p','Bilder und Zeichnungen sind sichtbare Unterschriften ohne Zertifikat. Sie werden nur für diesen Druckauftrag im Arbeitsspeicher gehalten und in die erzeugten PDFs eingebettet.'));
 const scope=choice([['Je Formular',''],...entries.map(e=>['Ein gemeinsames Signaturfeld · '+e.title,e.key])]);
 if(!entries.some(e=>e.key===commonKey))commonKey='';
 scope.value=commonKey;scope.onchange=()=>{commonKey=scope.value;clearPreview();drawSignatures();};
 root.append(label('Digitale Signatur im Gesamt-PDF',scope));
 if(commonKey)root.append(el('small','Im Gesamt-PDF bleibt nur das gewählte digitale Feld beim letzten zugehörigen Formular. Einzeldateien und Personenvorschau behalten ihre eigenen Felder. Bilder und Zeichnungen bleiben erhalten.'));
 for(const entry of entries){
   const {key,title,people}=entry,state=sigState(key);
   const card=el('div');card.className='sig-card';root.append(card);
   card.append(el('strong',title));
   if(!people.some(p=>p.id===state.person))state.person=people[0].id;
   const id=state.person;
   const v=sigValue(state,id);
   if(!state.all)state.byPerson.set(id,v);
   const who=choice(people.map(p=>[personName(p),p.id]));who.value=id;
   who.onchange=()=>{state.person=who.value;drawSignatures();};
   if(state.all&&people.length>1){
     const only=el('details');only.append(el('summary','Auf eine Person beschränken'));
     who.onchange=null;
     only.append(label('Person',who),btn('Nur für diese Person verwenden',()=>{
       state.person=who.value;state.byPerson.clear();state.byPerson.set(state.person,{...v});
       delete state.shared;state.all=false;clearPreview();drawSignatures();
     }));card.append(only);
   }
   if(!state.all){
     card.append(label('Person',who),el('small','Für weitere Personen bleibt dieses Feld leer, bis du es ihnen einzeln zuweist.'));
     card.append(btn('Nur für diese Person verwenden',()=>{
       state.byPerson.clear();state.byPerson.set(id,v);clearPreview();drawSignatures();
     }));
   }
   const all=ivCheck(state.all,on=>{
     if(on){state.shared={...v};state.byPerson.clear();}
     else{state.byPerson.set(id,{...state.shared});delete state.shared;}
     state.all=on;clearPreview();drawSignatures();
   });
   const check=label('Für alle ausgewählten Personen übernehmen',all);check.className='sig-check';card.append(check);
   const mode=choice([['Digitales Signaturfeld für Acrobat','digital'],['Bild hochladen','image'],['Direkt zeichnen','draw'],['Leer lassen','blank']]);
   mode.value=v.mode;mode.onchange=()=>{v.mode=mode.value;delete v.png;clearPreview();drawSignatures();};
   card.append(label('Unterschriftsart',mode));
   if(v.mode==='digital'){card.append(el('small','PDF in Acrobat öffnen und das Feld mit der Chipkarte signieren.'));continue;}
   if(v.mode==='blank')continue;
   if(v.mode==='image'){
     const file=el('input');file.type='file';file.accept='image/png,image/jpeg';
     file.onchange=busy(async()=>{
       const f=file.files[0];if(!f)return;
       delete v.png;clearPreview();
       try{
         if(!['image/png','image/jpeg'].includes(f.type)||f.size>10000000)throw Error('Bitte PNG oder JPG bis 10 MB wählen.');
         const img=await createImageBitmap(f),c=el('canvas'),scale=Math.min(1,1800/Math.max(img.width,img.height));
         c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
         c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();v.png=c.toDataURL();
       }finally{drawSignatures();}
     });
     card.append(label('PNG oder JPG',file));
     if(v.png){const preview=el('img');preview.alt='Unterschrift';preview.src=v.png;card.append(preview);}
   }else{
     const c=el('canvas');c.width=960;c.height=280;c.setAttribute('aria-label','Hier unterschreiben');
     const ctx=c.getContext('2d');ctx.lineWidth=4;ctx.lineCap='round';ctx.strokeStyle='#162948';
     if(v.png){const img=new Image();img.onload=()=>{if(!drawing&&v.png===img.src)ctx.drawImage(img,0,0);};img.src=v.png;}
     let drawing=false;
     const point=e=>{const b=c.getBoundingClientRect();return [(e.clientX-b.left)*c.width/b.width,(e.clientY-b.top)*c.height/b.height];};
     c.onpointerdown=e=>{if(!e.isPrimary)return;drawing=true;c.setPointerCapture(e.pointerId);clearPreview();ctx.beginPath();ctx.moveTo(...point(e));};
     c.onpointermove=e=>{if(drawing&&e.isPrimary){ctx.lineTo(...point(e));ctx.stroke();}};
     c.onpointerup=e=>{if(drawing&&e.isPrimary){ctx.lineTo(...point(e));ctx.stroke();drawing=false;v.png=c.toDataURL();}};
     c.onpointercancel=()=>{drawing=false;drawSignatures();};
     card.append(el('small','Mit Maus, Finger oder Stift im Feld unterschreiben.'),c);
   }
   card.append(btn('Unterschrift löschen',()=>{delete v.png;clearPreview();drawSignatures();}));
 }
 root.append(btn('Alle Unterschriftseingaben zurücksetzen',()=>{sigValues.clear();commonKey='';clearPreview();drawSignatures();}));
}

function drawPackPeople(){
 const box=$('pack-people');box.hidden=!template?.parts;box.replaceChildren();
 if(box.hidden)return;
 box.append(el('strong','Formulare pro Person'));
 const grid=el('table'),head=grid.createTHead().insertRow();head.append(el('th','Person'));
 for(const part of template.parts)head.append(el('th',formPdf.valueOf(part.row.named.Name)));
 const body=grid.createTBody();
 for(const p of session.people.rows.filter(p=>selection.has(p.id))){
   const row=body.insertRow();row.insertCell().textContent=personName(p);
   for(const part of template.parts){
     const key=packKey(p,part),box=ivCheck(!excluded.has(key),on=>{
       if(on)excluded.delete(key);else excluded.add(key);
       clearPreview();resetRunCheck();drawSignatures();
     });
     box.setAttribute('aria-label',personName(p)+' · '+formPdf.valueOf(part.row.named.Name));
     row.insertCell().append(box);
   }
 }
 box.append(grid);
}
async function packageRun(checkOnly){
 await session.checkUse(template.row);
 const jobs=[],people=session.people.rows.filter(p=>selection.has(p.id));
 if(!people.length)throw Error('Bitte mindestens eine Person auswählen.');
 for(const p of people)if(template.parts.every(part=>excluded.has(packKey(p,part))))throw Error('Bitte für '+personName(p)+' ein Formular auswählen oder die Person abwählen.');
 for(const part of template.parts){
   const ids=people.filter(p=>!excluded.has(packKey(p,part))).map(p=>p.id);
   if(!ids.length)continue;
   const name=formPdf.valueOf(part.row.named.Name);
   try{
     const run=await currentRun({part,ids,checkOnly});
     if(checkOnly){
       if(run.without||run.needingChoice){$('run-check-heading').textContent='Treffer prüfen · '+name;return run;}
     }else run.people.forEach((person,index)=>jobs.push({run,index,person}));
   }catch(e){throw Error(name+' · '+e.message);}
 }
 if(checkOnly){$('run-check').replaceChildren(el('p','Alle ausgewählten Formulare geprüft.'));return {without:0,needingChoice:0};}
 const order=new Map(people.map((p,i)=>[p.id,i]));
 jobs.sort((a,b)=>order.get(a.person.id)-order.get(b.person.id));
 return {jobs,people,name:formPdf.valueOf(template.row.named.Name)};
}
async function rawJob({run,index}){
 return formPdf.fill(run.bytes,run.outputMappings,run.resolved[index],run.manual,run.moves);
}
async function singleJob(job){
 const bytes=await rawJob(job),items=job.run.signatures[job.index];
 if(!items.length)return bytes;
 return basisSig.finish(await PDFLib.PDFDocument.load(bytes),items);
}
async function combineJobs(jobs,shared=''){
 if(!jobs.length)throw Error('Keine Formulare ausgewählt.');
 if(jobs.length===1&&!shared)return singleJob(jobs[0]);
 const out=await PDFLib.PDFDocument.create(),items=[];
 let common;
 for(const job of jobs){
   const src=await PDFLib.PDFDocument.load(await rawJob(job));
   const offset=out.getPageCount();
   for(const s of job.run.signatures[job.index]){
     const field={...s,page:s.page+offset};
     if(shared&&s.mode==='digital'){if(s.key===shared)common=field;}
     else items.push(field);
   }
   for(const page of await out.copyPages(src,src.getPageIndices()))out.addPage(page);
 }
 if(shared&&!common)throw Error('Für das gemeinsame Feld bitte „Digitales Signaturfeld für Acrobat“ auswählen.');
 if(common)items.push(common);
 return basisSig.finish(out,items);
}
function personPdf(run,index){
 return run.jobs?combineJobs(run.jobs.filter(j=>j.person.id===run.people[index].id)):singleJob({run,index});
}
async function zipRun(mode){
 const run=await currentRun(),used=new Set(),files=[];
 const jobs=mode==='each'&&run.jobs?run.jobs:run.people.map((person,index)=>({run,person,index}));
 for(const job of jobs){
   const name=reserveFilename(archiveFilename(job.run.name,[job.person.named.Nachname||job.person.named.Name,job.person.named.Vorname].filter(Boolean).map(formPdf.valueOf).join(' ')||job.person.id,formPdf.valueOf(job.person.named.DGrad||job.person.named.Dienstgrad),new Date()),used);
   const bytes=await personPdf(job.run,job.index);
   files.push({name,bytes});status(files.length+' von '+jobs.length+' PDFs erstellt.');
 }
 download(archiveZip(files),outputName(run.name,'-Seriendruck.zip'));
}
function projectSource(){
 const host=$('project-source');host.replaceChildren();
 if(!session.queries?.projects)return;
 host.append(btn('Personen aus Jahresvorhaben',busy(async()=>{
   const {rows}=await session.queries.projects();
   const picker=choice(rows.map(r=>[[formPdf.valueOf(r.named.Bezeichnung),formPdf.valueOf(r.named.Beginn)].filter(Boolean).join(' · '),r.id]),'Vorhaben wählen');
   const accept=btn('Übernehmen',()=>{
     const r=rows.find(x=>x.id===picker.value);if(!r)return;
     const v=r.named;
     let plan={};try{plan=JSON.parse(v.Planungsdaten?.text??v.Planungsdaten)||{};}catch{}
     const ids=new Set(formData.linkIds(v.Teilnehmer_Planung));
     if(!ids.size&&!plan.participantsLinked)for(const id of formData.linkIds(plan.participants))ids.add(id);
     if(!session.people.rows.some(p=>ids.has(p.id))){status('Keine lesbaren Planungsteilnehmer gefunden.',true);return;}
     if((selection.size||ivValues.size)&&!confirm('Personenauswahl und individuelle Eingaben durch die neue Vorhabenauswahl ersetzen?'))return;
     resetRules();$('run-people-query').value='';excluded.clear();switchPeopleQuery('',ids);
     const date=x=>String(x||'').slice(0,10).split('-').reverse().join('.');
     const defaults={zeitraum:[date(v.Beginn),date(v.Ende)].filter(Boolean).join(' bis '),beginn:date(v.Beginn),ende:date(v.Ende),von:date(v.Beginn),bis:date(v.Ende),vorhaben:v.Bezeichnung,ort:v.Ort??v.Veranstaltungsort,veranstaltungsort:v.Veranstaltungsort??v.Ort};
     for(const n of $('manual').querySelectorAll('input[data-manual]')){
       const val=defaults[n.dataset.manual.trim().toLowerCase()];
       if(val&&!n.value&&typeof val==='string')n.value=val;
     }
     ivDraw();$('run-people-query-status').textContent=selection.size+' Personen aus '+formPdf.valueOf(v.Bezeichnung);
   });
   host.replaceChildren(label('Jahresvorhaben',picker),accept,btn('Aufheben',()=>{resetRules();switchPeopleQuery('',null);$('run-people-query').value='';projectSource();}));
 })));
}

async function renderTemplates(refresh=true){
 const {rows:all}=await loadTable(templateTable,refresh);
 const filter=$('template-role-filter').value;
 const valid=all.filter(row=>row.named.Vorlage?.length&&session.mayUse(row));
 const rows=valid.filter(row=>!filter||
   (filter==='unlinked'?!session.templateRoles(row).length:session.templateRoles(row).includes(filter)));
 renderPacks(all,valid);
 const section=$('templates-list');
 section.replaceChildren();
 if(!rows.length)section.append(el('p','Keine PDF-Vorlagen vorhanden.'));
 for(const row of rows){
   const item=el('div'), actions=el('div');
   const name=formPdf.valueOf(row.named.Name)||'Unbenannte Vorlage';
   actions.className='actions';
   if(session.can('seriendruck'))actions.append(btn('Öffnen',busy(()=>openTemplate(row,'run'))));
   if(session.can('vorlagen-pflegen'))actions.append(btn('Bearbeiten',busy(()=>openTemplate(row,'mapping'))));
   if(session.can('vorlagen-loeschen'))actions.append(btn('Löschen',busy(async()=>{
     if(!window.confirm('Vorlage „'+name+'“ dauerhaft löschen?'))return;
     await session.remove(row);
     if(template?.row.id===row.id){
       template=null;closeRule();clearPreview();editView.clear();go('templates');
     }
     await renderTemplates();
     status('Vorlage gelöscht.');
   })));
   const linked=session.templateRoles(row);
   const names=linked.map(id=>session.roleOptions.find(role=>role.id===id)?.name).filter(Boolean);
   item.append(el('strong',name),el('small',linked.length?(names.join(', ')||'Rollenfreigabe'):'Allgemeine Seitenfreigabe'),actions);
   section.append(item);
 }
}
async function readForm(row){
 status('PDF wird geöffnet …');
 const bytes=await session.bytes(row);
 const doc=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});
 const fingerprint=await hash(bytes);
 const saved=versionText(row);
 let mappings=[], moves={}, signatures=basisSig.native(doc);
 if(saved){
   const stored=formPdf.decodeMappings(saved);
   if(stored.pdfSha256!==fingerprint)throw Error('Die PDF-Datei wurde ersetzt. Bitte als neue Vorlage anlegen, damit keine alten Positionen übernommen werden.');
   mappings=stored.mappings;signatures=stored.signatures??signatures;
   moves=stored.moves??{};
 }
 if(formPdf.hasXfa(doc))throw Error('Diese dynamische XFA-Vorlage wird nicht unterstützt.');
 const next={bytes,row,fingerprint,mappings,moves,signatures,native:formPdf.fields(doc)};
 return next;
}
async function openTemplate(row,step='mapping'){
 await activateForm(await readForm(row),step);
}
async function activateForm(next,step){
 
 const {row,bytes}=next;
 editView.clear();editorReady=false;template=next;sigValues.clear();commonKey='';$('sig-run').replaceChildren();
 $('manual').replaceChildren();excluded.clear();projectSource();
 $('output-kind').value='all';$('output-kind').options[2].hidden=!next.parts;
 $('run').querySelector('h2').textContent='Seriendruck · '+formPdf.valueOf(row.named.Name);
 $('mapping').querySelector('h2').textContent='Felder zuordnen · '+formPdf.valueOf(row.named.Name);
 resetRules();runPeopleIds=null;runQueryId='';runQueryListRequest++;
 $('basis-query-search').value='';filterQueryNames();$('run-people-query').value='';$('run-people-query-status').textContent='';
 ivReset();selection.clear();sourcePicks.clear();resetRunCheck();clearPreview();closeRule();drawRules();
 const native=$('native');
 native.replaceChildren(...choice(next.native.map(field=>[field.name+' · '+field.type,field.name]),'PDF-Feld wählen').options);
 if(step==='mapping'&&session.can('vorlagen-pflegen')){
   go('mapping');
   await editView.open(bytes);editorReady=true;
 }else go(session.can('seriendruck')?'run':'templates');
 if(step==='run'&&pendingTransfer){
   const p=pendingTransfer;
   try{
     await loadPeopleQueries();
     const picker=$('run-people-query');
     if(![...picker.options].some(o=>o.value===p.query))throw Error('Abfrage nicht freigegeben.');
     const res=await session.queries.load(p.query),rows=basisSubset(res,p);
     const ids=new Set(rows.flatMap(r=>r.personIds));
     if([...ids].some(id=>!session.people.rows.some(x=>x.id===id)))throw Error('Person nicht lesbar.');
     importDashboard(res,p);
     picker.value=p.query;switchPeopleQuery(p.query,ids);
     pendingTransfer=null;document.getElementById('basis-incoming')?.remove();
   }catch(e){resetRules();switchPeopleQuery('',new Set());$('run-people-query').value='';$('run-people-query-status').textContent='Keine Übernahme · '+e.message;return}
 }
 status('Vorlage: '+formPdf.valueOf(row.named.Name));
}
function closeRule(){
 target=null;ruleIndex=-1;rule.hidden=true;$('native').value='';sourceJob++;editView?.markers();
}
function selectField(name){
 if(target?.kind==='field'&&target.name===name)return;
 editRule({kind:'field',name},template.mappings.findIndex(mapping=>mapping.target.kind==='field'&&mapping.target.name===name));
 void editView.reveal(name).catch(report);
}
function editRule(destination,index=-1){
 if(locked||!template||!session.can('vorlagen-pflegen'))return;
 const previous=template.mappings[index];
 target={...destination};ruleIndex=index;
 rule.hidden=false;
 $('target').textContent=destination.kind==='field'?destination.name:'Position auf Seite '+destination.page;
 rule.elements.label.value=previous?.label??(destination.kind==='field'?destination.name:'');
 rule.elements.mode.value=destination.mark?'mark':'text';
 rule.elements.size.value=previous?.size??10;
 for(const option of rule.elements.kind.querySelectorAll('[data-legacy]'))option.remove();
 const prior=previous?.source.kind;
 if(['person','related','record'].includes(prior)){
   const option=el('option','Bisherige Wertequelle');option.value=prior;option.dataset.legacy='true';
   rule.elements.kind.append(option);
 }
 rule.elements.kind.value=prior??'query';
 $('position-mode').hidden=destination.kind==='field';
 $('size').hidden=destination.kind==='field'&&fieldType()!=='Text';
 if(destination.kind==='field')$('native').value=destination.name;
 editView.markers();
 void renderSource(previous?.source).catch(report);
}
function fieldType(){
 if(target?.kind==='point')return rule.elements.mode.value==='mark'?'Checkbox':'Text';
 return template.native.find(field=>field.name===target?.name)?.type??'Text';
}
function named(input,name){input.name=name;return input;}
function textInput(value='',required=false){
 const input=el('input');input.value=value;input.required=required;return input;
}
function columns(table){return table.columns.map(col=>[col.name,col.key]);}
function suggestedColumn(dataset){
 if(target?.kind!=='field')return '';
 const normalize=value=>value.normalize('NFKD').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
 const name=normalize(target.name);
 const eligible=dataset.columns.filter(col=>fieldType()!=='Checkbox'||col.type==='checkbox');
 const exact=eligible.filter(col=>name&&normalize(col.name)===name);
 if(exact.length)return exact.length===1?exact[0].key:'';
 const equivalents=[['nachname','name'],['dienstgrad','dgrad'],['personalnummer','persnr']].find(group=>group.includes(name));
 const aliases=equivalents?eligible.filter(col=>equivalents.includes(normalize(col.name))):[];
 return aliases.length===1?aliases[0].key:'';
}
async function renderSource(old={}){
 const ticket=++sourceJob;
 source.replaceChildren();
 $('rule-apply').disabled=false;
 const kind=rule.elements.kind.value, type=fieldType();
 if(kind==='query'){
   $('rule-apply').disabled=true;
   const entries=await session.queries.templates();
   if(ticket!==sourceJob)return;
   const picker=named(choice(entries.map(row=>[formPdf.valueOf(row.named.Name)||row.id,row.id]),'Abfrage wählen'),'queryId');
   picker.required=true; picker.value=old.queryId??'';
   const panel=el('div');source.append(label('Abfrage aus Personal_Vorlagen',picker),panel);
   async function load(){
     const stamp=++sourceJob;
     panel.replaceChildren();
     $('rule-apply').disabled=true;
     if(!picker.value)return;
     const dataset=await session.queries.load(picker.value);
     if(stamp!==sourceJob)return;
     const select=named(choice(columns(dataset),'Spalte wählen'),'key');
     select.required=true;select.value=old.queryId===picker.value?old.key??'':suggestedColumn(dataset);
     panel.append(label('Ausgabespalte',select));
     $('rule-apply').disabled=false;
   }
   picker.onchange=()=>void load().catch(report);
   await load();return;
 }
 if(kind==='person'){
   const select=named(choice(columns(session.people),'Spalte wählen'),'key');
   select.required=true;select.value=old.key??suggestedColumn(session.people);
   source.append(label('Personalspalte',select));return;
 }
 if(kind==='fixed'){
   let input=textInput(old.key??'');
   if(type==='Checkbox')input=choice([['Angehakt','Ja'],['Leer','Nein']]);
   if(type==='Auswahl')input=choice(template.native.find(field=>field.name===target.name).options.map(option=>[option,option]),'Leer');
   if(old.key!==undefined)input.value=old.key;
   source.append(label('Wert für alle',named(input,'key')));return;
 }
 if(kind==='manual'){
   source.append(label('Beschriftung für die Eingabe im Seriendruck',named(textInput(old.key??'',true),'key')));return;
 }
 $('rule-apply').disabled=true;
 const tableInput=named(textInput(old.table??'',true),'table');
 const body=el('div');
 source.append(label('Exakter Name der BwTable-Quelltabelle',tableInput),btn('Tabelle laden',()=>void load().catch(report)),body);
 tableInput.addEventListener('input',()=>{
   sourceJob++;body.replaceChildren();$('rule-apply').disabled=true;
 });
 async function load(){
   const thisJob=++sourceJob, name=tableInput.value.trim();
   if(!name)throw Error('Bitte den Tabellennamen eingeben.');
   body.replaceChildren(el('p','Spalten werden geladen …'));
   try{
     const dataset=await loadTable(name);
     if(thisJob!==sourceJob)return;
     body.replaceChildren();
     const select=named(choice(columns(dataset),'Spalte wählen'),'key');select.required=true;
     select.value=old.table===name&&old.key!==undefined?old.key:suggestedColumn(dataset);
     if(kind==='record'){
       const first=dataset.columns[0]?.key;
       const row=named(choice(dataset.rows.map(entry=>[formPdf.valueOf(entry.cells[first])||entry.id,entry.id]),'Datensatz wählen'),'rowId');
       row.required=true;row.value=old.table===name?old.rowId??'':'';
       body.append(label('Fester Datensatz für alle',row));
     }else{
       const relation=named(choice([['Quelltabelle verweist auf 2Kp Personal','from'],['2Kp Personal verweist auf die Quelltabelle','to']]),'direction');
       const link=named(choice([]),'link');link.required=true;
       relation.value=old.direction??'from';
       function updateLinks(){
         const pool=relation.value==='from'?dataset:session.people;
         link.replaceChildren(...choice(columns({...pool,columns:pool.columns.filter(col=>['link','link-formula'].includes(col.type))}),'Linkspalte wählen').options);
         link.value=old.table===name&&relation.value===old.direction?old.link??'':'';
       }
       relation.addEventListener('change',updateLinks);updateLinks();
       body.append(label('Richtung der Verknüpfung',relation),label('Linkspalte',link));
     }
     body.append(label('Wertspalte',select));
     $('rule-apply').disabled=false;
   }catch(error){
     if(thisJob===sourceJob)body.replaceChildren(el('p',error.message));
     throw error;
   }
 }
 if(old.table&&ticket===sourceJob)await load();
}
function drawRules(){
 const list=$('mapping-list');
 list.replaceChildren();
 template.mappings.forEach((mapping,index)=>{
   const item=el('li'), type=mapping.target.kind==='field'?'PDF-Feld':'Seite '+mapping.target.page;
   item.append(el('span',mapping.label+' · '+type),btn('Bearbeiten',()=>editRule(mapping.target,index)),btn('Entfernen',()=>{
     if(locked)return;
     template.mappings.splice(index,1);revision++;closeRule();clearPreview();drawRules();
   }));
   list.append(item);
 });
 if(!template.mappings.length&&!template.signatures?.length)list.append(el('li','Noch keine Felder zugeordnet.'));
 editView.markers();
}
let peopleResult=null, rules=[], combine='all';
const comparisons=[['ist gleich','eq'],['ist ungleich','ne']];
const orderOps=[['größer als','gt'],['größer oder gleich','ge'],['kleiner als','lt'],['kleiner oder gleich','le']];
const blankOps=[['ist leer','empty'],['ist nicht leer','filled']];
function kindOf(c){
 if(['number','percent','duration','rating'].includes(c.type))return 'number';
 if(['date','ctime','mtime'].includes(c.type))return 'date';
 if(c.type==='checkbox')return 'bool';
 return 'text';
}
function selectionField(c){
 return ['single-select','multiple-select'].includes(c.type);
}
function optionLabel(c,x){
 const options=c.data?.options??c.options??c.data?.array_data?.options;
 const id=x?.id??x;
 const match=Array.isArray(options)?options.find(o=>o?.id!=null&&String(o.id)===String(id)):null;
 return String(match?.name??formPdf.valueOf(x)).trim();
}
function filterChoices(c,result){
 const options=c.data?.options??c.options??c.data?.array_data?.options;
 const names=new Set((Array.isArray(options)?options:[]).map(o=>String(o?.name??o?.label??(typeof o==='string'?o:'')).trim()).filter(Boolean));
 for(const row of result.rows){
   const raw=row.cells[c.key];
   for(const item of Array.isArray(raw)?raw:[raw]){
     const text=optionLabel(c,item);
     if(text)names.add(text);
   }
 }
 return [...names];
}
function operations(c,result=peopleResult){
 const kind=kindOf(c);
 if(selectionField(c)){
   const names=filterChoices(c,result);
   const numeric=names.length&&names.every(n=>Number.isFinite(numberValue(n)));
   return [...comparisons,['enthält','has'],['enthält nicht','lacks'],['beginnt mit','starts'],['endet mit','ends'],...(numeric?orderOps:[]),...blankOps];
 }
 return [...comparisons,...(kind==='bool'?[]:kind==='text'?[['enthält','has'],['enthält nicht','lacks'],['beginnt mit','starts'],['endet mit','ends'],...orderOps]:orderOps),...blankOps];
}
function numberValue(v){
 const s=String(v).trim().replace(/\s/g,'').replace(/\.(?=\d{3}(?:\.|,))/g,'').replace(',','.');
 return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)?Number(s):NaN;
}
let pendingTransfer=null,fromDashboard=false,dashboardSearch='',pickedRows=null,limitPicked=false;
function importDashboard(result,p){
 peopleResult=result;combine='all';fromDashboard=true;dashboardSearch=p.search||'';
 rules=p.filters.map(f=>({dashboard:true,key:f.field,op:f.op,value:structuredClone(f.value)}));
 pickedRows=null;limitPicked=false;
 const full=filterRows(result);
 const ids=new Set(p.ids);
 if(full.some(row=>!ids.has(row.id))){pickedRows=ids;limitPicked=true;}
 drawRulesPanel();
}
function filterRows(result){
 if(limitPicked&&pickedRows)result={...result,rows:result.rows.filter(r=>pickedRows.has(r.id))};
 const words=personalQuery.search(dashboardSearch).split(/\s+/).filter(Boolean);
 if(words.length)result={...result,rows:result.rows.filter(r=>{
   const text=personalQuery.search(result.columns.map(({key})=>{
     const v=r.cells[key];return typeof v==='boolean'?(v?'Ja':'Nein'):basisDashboardDate([v].flat().join(', '));
   }).join(' '));
   return words.every(w=>text.includes(w));
 })};
 if(!rules.length)return result.rows;
 const checks=rules.map(({key,op,value,dashboard})=>{
   if(dashboard){
     const col=result.columns.find(c=>c.key===key);
     if(!col)throw Error('Filterspalte fehlt. Bitte Filter ändern oder entfernen.');
     const convert=x=>['number','percent','duration'].includes(col.type)?String(x).replace(',','.'):x;
     const test=personalQuery.predicate({op,value:Array.isArray(value)?value.map(convert):convert(value)},col);
     return row=>test(row.cells);
   }
   const col=result.columns.find(c=>c.key===key);
   if(!col||!operations(col,result).some(([,id])=>id===op))throw Error('Bitte Filterspalte und Vergleich wählen.');
   const kind=kindOf(col), blank=op==='empty'||op==='filled';
   const numeric=kind==='number'||(kind==='text'&&orderOps.some(([,id])=>id===op));
   const norm=x=>String(x).trim().toLocaleLowerCase('de');
   const convert=x=>numeric?numberValue(x):kind==='date'?String(x).slice(0,10):norm(x);
   const target=convert(value);
   if(!blank&&(!value.trim()||numeric&&!Number.isFinite(target)))throw Error(numeric?'Bitte eine gültige Zahl eingeben.':'Bitte einen Vergleichswert eingeben.');
   return row=>{
     const raw=row.cells[key];
     const values=(Array.isArray(raw)?raw:[raw]).map(x=>selectionField(col)?optionLabel(col,x):kind==='bool'&&x!=null&&x!==''?([true,1,'1','true','Ja'].includes(x)?'Ja':'Nein'):formPdf.valueOf(x)).filter(v=>v.trim());
     if(blank)return op==='empty'?!values.length:!!values.length;
     if(!values.length)return false;
     const hit=values.some(v=>{
       const a=convert(v);
       switch(op){
         case 'eq':case 'ne':return a===target;
         case 'has':case 'lacks':return a.includes(target);
         case 'starts':return a.startsWith(target);
         case 'ends':return a.endsWith(target);
         case 'gt':return a>target;
         case 'ge':return a>=target;
         case 'lt':return a<target;
         case 'le':return a<=target;
       }
     });
     return op==='ne'||op==='lacks'?!hit:hit;
   };
 });
 return result.rows.filter(row=>combine==='all'?checks.every(test=>test(row)):checks.some(test=>test(row)));
}
function applyRules(){
 let rows=[],error='';
 try{rows=filterRows(peopleResult);}catch(e){error=e.message;}
 const ids=new Set(rows.flatMap(r=>r.personIds));
 const search=$('search').value;
 switchPeopleQuery(runQueryId,ids);
 $('search').value=search;if(search)drawPeople();
 $('run-people-query-status').textContent=error||selection.size+' Personen vorausgewählt · '+rows.length+' von '+peopleResult.rows.length+' Abfragezeilen';
}
function resetRules(result=null){
 peopleResult=result;rules=[];combine='all';fromDashboard=false;dashboardSearch='';pickedRows=null;limitPicked=false;drawRulesPanel();
}
function dashboardInputs(line,rule,col){
 const {operators,labels,listOps,noValue,listValue}=personalQuery;
 const op=choice(operators(col.type).map(id=>[labels[id],id]));
 op.value=rule.op;
 op.onchange=()=>{
   const multi=listOps.has(op.value),old=[rule.value].flat().filter(x=>x!=null&&String(x).trim());
   rule.op=op.value;rule.value=multi?old:old[0]??'';
   drawRulesPanel();applyRules();
 };
 line.append(label('Vergleich',op));
 if(noValue.has(rule.op))return;
 const multi=listOps.has(rule.op),kind=kindOf(col);
 const values=[rule.value].flat().map(x=>listValue(x,col.type)).filter(Boolean);
 const names=new Set(selectionField(col)?filterChoices(col,peopleResult):kind==='bool'?['true','false']:[]);
 const wrap=el('div');line.append(wrap);
 const display=v=>kind==='bool'?v==='true'?'Ja':'Nein':v;
 if(multi){
   for(const row of peopleResult.rows)for(const x of [row.cells[col.key]].flat()){
     const v=listValue(x,col.type);if(v)names.add(v);
   }
   values.forEach(v=>names.add(v));
   const details=el('details'),summary=el('summary'),picked=new Set(values);
   const update=()=>summary.textContent=picked.size?[...picked].map(display).join(', '):'Werte wählen';
   update();details.append(summary);
   const search=el('input');search.type='search';search.placeholder='Werte suchen';
   const list=el('div');list.className='basis-filter-options';
   function draw(){
     list.replaceChildren();
     for(const v of [...names].sort((a,b)=>Number(picked.has(b))-Number(picked.has(a))||a.localeCompare(b,'de',{numeric:true}))){
       if(!personalQuery.search(display(v)).includes(personalQuery.search(search.value)))continue;
       const box=ivCheck(picked.has(v),on=>{
         if(on)picked.add(v);else picked.delete(v);
         rule.value=[...picked];update();applyRules();
       });
       const item=label(display(v),box);item.prepend(box);list.append(item);
     }
   }
   search.oninput=draw;details.ontoggle=()=>{if(details.open)draw();};
   details.append(search,list);wrap.append(details);return;
 }
 const current=values[0]??'';
 if(names.size&&current)names.add(current);
 const input=names.size?choice([...names].map(v=>[display(v),v]),'Wert wählen'):el('input');
 if(!names.size){input.type=kind==='date'?'date':'text';if(kind==='number')input.inputMode='decimal';}
 input.value=current;
 input[names.size?'onchange':'oninput']=()=>{rule.value=input.value;applyRules();};
 wrap.append(label('Wert',input));
}
function drawRulesPanel(){
 const box=$('people-filters');box.replaceChildren();box.hidden=!peopleResult;
 if(!peopleResult)return;
 const head=el('div');head.className='filter-head';
 head.append(el('strong','Abfrage verfeinern'),btn('+ Filter',()=>{
   rules.push({key:'',op:'eq',value:''});drawRulesPanel();applyRules();
   box.querySelector('.filter-line:last-of-type select')?.focus();
 }));
 if(rules.length||fromDashboard)head.append(btn('Zurücksetzen',()=>{resetRules(peopleResult);applyRules();}));
 box.append(head);
 if(fromDashboard){
   box.append(el('small','Aus dem Dashboard übernommen. Änderungen gelten nur für diesen Seriendruck.'));
   const q=el('input');q.type='search';q.value=dashboardSearch;q.placeholder='Alle Spalten durchsuchen';
   q.oninput=()=>{dashboardSearch=q.value;applyRules();};
   box.append(label('Dashboard-Suche',q));
   if(pickedRows){
     const c=ivCheck(limitPicked,on=>{limitPicked=on;applyRules();});
     const line=label('Auf die '+pickedRows.size+' übergebenen Zeilen beschränken',c);
     line.className='sig-check';line.prepend(c);line.style.display='flex';line.style.alignItems='center';box.append(line);
   }
 }
 if(rules.length>1){
   const mode=choice([['UND · alle Bedingungen','all'],['ODER · mindestens eine','any']]);
   mode.value=combine;mode.setAttribute('aria-label','Filter verknüpfen');
   mode.onchange=()=>{combine=mode.value;applyRules();};box.append(mode);
 }
 for(const rule of rules){
   const line=el('div');line.className='filter-line';
   const field=choice(peopleResult.columns.map(c=>[c.name,c.key]),'Spalte wählen');
   field.value=rule.key;
   field.onchange=()=>{Object.assign(rule,{key:field.value,op:'eq',value:'',free:false});drawRulesPanel();applyRules();};
   line.append(label('Spalte',field));
   const col=peopleResult.columns.find(c=>c.key===rule.key);
   if(col&&rule.dashboard)dashboardInputs(line,rule,col);
   else if(col){
     const op=choice(operations(col));op.value=rule.op;
     op.onchange=()=>{rule.op=op.value;
       if(selectionField(col)&&['eq','ne'].includes(rule.op)){
         rule.free=false;
         if(!filterChoices(col,peopleResult).includes(rule.value))rule.value='';
       }
       drawRulesPanel();applyRules();};
     line.append(label('Vergleich',op));
     if(!['empty','filled'].includes(rule.op)){
       const kind=kindOf(col);
       const names=selectionField(col)?filterChoices(col,peopleResult):[];
       const dropdown=names.length>0&&!rule.free;
       const input=dropdown?choice(names.map(n=>[n,n]),'Wert wählen'):kind==='bool'?choice([['Ja','Ja'],['Nein','Nein']],'Wählen'):el('input');
       if(!dropdown&&kind!=='bool')input.type=kind==='date'?'date':'text';
       if(kind==='number'){input.inputMode='decimal';input.placeholder='z. B. 1';}
       input.value=rule.value;
       input[dropdown||kind==='bool'?'onchange':'oninput']=()=>{rule.value=input.value;applyRules();};
       line.append(label('Wert',input));
       if(names.length&&!['eq','ne'].includes(rule.op)){
         const toggle=btn(rule.free?'Aus Liste wählen':'Frei eingeben',()=>{
           rule.free=!rule.free;rule.value='';drawRulesPanel();applyRules();
         });
         toggle.className='value-mode';line.append(toggle);
       }
     }
   }
   const remove=btn('×',()=>{rules.splice(rules.indexOf(rule),1);drawRulesPanel();applyRules();});
   remove.setAttribute('aria-label','Filter entfernen');line.append(remove);box.append(line);
 }
 if(rules.length)box.append(el('small','Bei jeder Filteränderung werden alle Treffer neu ausgewählt.'));
}

function filterQueryNames(){
 const picker=$('run-people-query'),input=$('basis-query-search');
 const norm=s=>s.normalize('NFC').toLocaleLowerCase('de');
 const terms=norm(input.value).trim().split(/\s+/).filter(Boolean);
 let count=0,keep=false;
 for(const option of picker.options){
   const match=terms.every(term=>norm(option.textContent).includes(term));
   option.hidden=!!option.value&&!match&&!option.selected;
   if(option.value&&match)count++;
   if(option.value&&!match&&option.selected)keep=true;
 }
 $('basis-query-count').textContent=terms.length?(count?count+' Treffer':'Keine passende Abfrage')+(keep?' · Aktive Abfrage bleibt sichtbar.':''):'';
}
async function loadPeopleQueries(){
 const ticket=++runQueryListRequest;
 const entries=await session.queries.templates();
 if(ticket!==runQueryListRequest)return;
 const picker=$('run-people-query');
 const items=entries.map(row=>[formPdf.valueOf(row.named.Name)||row.id,row.id]);
 picker.replaceChildren(...choice(items,'Alle lesbaren Personen').options);
 if(runQueryId&&!items.some(([,id])=>id===runQueryId)){
   switchPeopleQuery('',null);
   $('run-people-query-status').textContent='Die bisherige Abfrage ist nicht mehr verfügbar.';
 }
 picker.value=runQueryId;filterQueryNames();
}
function switchPeopleQuery(id,ids){
 if(!id)resetRules();

 runQueryId=id;runPeopleIds=ids;filterQueryNames();
 ivReset();selection.clear();sourcePicks.clear();
 if(ids)for(const person of session.people.rows)if(ids.has(person.id))selection.add(person.id);
 $('search').value='';
 resetRunCheck();clearPreview();drawPeople();
 $('run-people-query-status').textContent=ids
   ?selection.size+' Personen aus der Abfrage vorausgewählt.': '';
}
async function selectPeopleQuery(){
 
 const picker=$('run-people-query'), id=picker.value;
 if(!id){switchPeopleQuery('',null);return;}
 const statusLine=$('run-people-query-status');
 statusLine.textContent='Abfrage wird ausgeführt …';
 try{
   const result=await session.queries.load(id);
   const ids=new Set(result.rows.flatMap(row=>row.personIds));
   resetRules(result);$('search').value='';switchPeopleQuery(id,ids);
   if(!ids.size)statusLine.textContent='Die Abfrage liefert keine eindeutig zugeordneten Personen.';
 }catch(error){
   picker.value=runQueryId;filterQueryNames();
   statusLine.textContent=error.message;
   throw error;
 }
}
function matchingPeople(){
 const filter=$('search').value.trim().toLocaleLowerCase('de');
 return session.people.rows.filter(person=>(!runPeopleIds||runPeopleIds.has(person.id))&&personName(person).toLocaleLowerCase('de').includes(filter));
}
function drawPeople(){
 const group=$('people');group.replaceChildren();
 for(const person of matchingPeople()){
   const input=el('input');input.type='checkbox';input.checked=selection.has(person.id);
   input.addEventListener('change',()=>{
     input.checked?selection.add(person.id):selection.delete(person.id);resetRunCheck();clearPreview();drawCount();
   });
   const row=label(personName(person),input);row.prepend(input);group.append(row);
 }
 drawCount();
}
function drawCount(){drawSignatures();drawPackPeople();ivDraw();$('selected').textContent=selection.size+' ausgewählt';}
let ivValues=new Map(),ivUndo=null;
const ivFields=new Set(), ivMarked=new Set();
function ivReset(){
 ivValues.clear();ivFields.clear();ivMarked.clear();ivUndo=null;
 $('iv-on').checked=$('iv-only').checked=false;$('iv-find').value='';
}
function ivKey(id,k){return JSON.stringify([id,k]);}
function ivSnapshot(){
 return $('iv-on').checked?new Map([...ivValues].filter(([key])=>ivFields.has(JSON.parse(key)[1]))):new Map();
}
function ivResolve(people,resolved,mappings,values,manual){
 return mappings.map((m,i)=>{
   if(m.source.kind!=='manual'||!values.size)return m;
   const k=m.source.key,key='__individual'+i;
   people.forEach((p,j)=>resolved[j][key]=values.get(ivKey(p.id,k))??manual[k]);
   return {...m,source:{kind:'resolved',key}};
 });
}
function ivChange(ids,keys,value){
 ivUndo=new Map(ivValues);
 for(const id of ids)for(const k of keys){
   const key=ivKey(id,k);
   if(value===undefined)ivValues.delete(key);else ivValues.set(key,value);
 }
 clearPreview();ivDraw();
}
function ivCheck(on,fn){
 const c=el('input');c.type='checkbox';c.checked=on;c.onchange=()=>fn(c.checked);return c;
}
function ivDraw(){
 const inputs=new Map([...$('manual').querySelectorAll('[data-manual]')].map(n=>[n.dataset.manual,n]));
 $('individual').hidden=!inputs.size;
 $('iv-panel').hidden=!$('iv-on').checked;
 for(const id of ivMarked)if(!selection.has(id))ivMarked.delete(id);
 for(const k of ivFields)if(!inputs.has(k))ivFields.delete(k);
 const grid=$('iv-grid'),tools=$('iv-tools'),fields=$('iv-fields');
 grid.replaceChildren();tools.replaceChildren();fields.replaceChildren();
 if(!inputs.size||!$('iv-on').checked)return;
 for(const k of inputs.keys())fields.append(label(k,ivCheck(ivFields.has(k),on=>{
   if(on)ivFields.add(k);else ivFields.delete(k);
   clearPreview();ivDraw();
 })));
 const keys=[...ivFields], defaults=manualData();
 const people=session.people.rows.filter(p=>selection.has(p.id));
 const differs=p=>keys.some(k=>(ivValues.get(ivKey(p.id,k))??defaults[k])!==defaults[k]);
 const term=$('iv-find').value.trim().toLowerCase();
 const rows=people.filter(p=>personName(p).toLowerCase().includes(term)&&(!$('iv-only').checked||differs(p)));
 const ids=rows.map(p=>p.id);
 const chosen=ids.filter(id=>ivMarked.has(id));
 $('iv-count').textContent=people.length+' Personen · '+people.filter(differs).length+' mit Abweichungen · '+rows.length+' sichtbar';
 if(!keys.length)return;
 function control(k,val,bulk=false){
   const src=inputs.get(k);
   if(src.dataset.check&&!bulk)return ivCheck(val==='Ja',()=>{});
   const n=src.cloneNode(true);delete n.dataset.manual;n.value=val;
   if(n.tagName==='INPUT'&&/\b(datum|anreise|abreise|geburtsdatum|beginn|ende)\b/i.test(k)){
     const iso=val.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/,'$3-$2-$1');
     if(!iso||/^\d{4}-\d\d-\d\d$/.test(iso)){
       n.type='date';n.value=iso;
       if(iso&&!n.value){n.type='text';n.value=val;}
     }
   }
   return n;
 }
 function read(n){if(n.type==='date')return n.value.split('-').reverse().join('.');return n.type==='checkbox'?(n.checked?'Ja':'Nein'):n.value;}
 if(chosen.length){
   const pick=choice(keys.map(k=>[k,k]));
   let editor=control(pick.value,defaults[pick.value],true);
   pick.onchange=()=>{const next=control(pick.value,defaults[pick.value],true);editor.replaceWith(next);editor=next;};
   tools.append(el('strong',chosen.length+' markiert'),pick,editor,
    btn('Für Auswahl übernehmen',()=>ivChange(chosen,[pick.value],read(editor))),
    btn('Auf Standard setzen',()=>ivChange(chosen,[pick.value])));
 }
 if(ivUndo)tools.append(btn('Letzte Änderung rückgängig',()=>{ivValues=ivUndo;ivUndo=null;clearPreview();ivDraw();}));
 const head=grid.createTHead().insertRow(),first=el('th');
 first.append(label('Alle sichtbaren',ivCheck(ids.length>0&&chosen.length===ids.length,on=>{
   ids.forEach(id=>on?ivMarked.add(id):ivMarked.delete(id));ivDraw();
 })));head.append(first);
 keys.forEach(k=>head.append(el('th',k)));
 const body=grid.createTBody();
 for(const p of rows){
   const row=body.insertRow(),cell=row.insertCell();
   cell.append(label(personName(p),ivCheck(ivMarked.has(p.id),on=>{
     if(on)ivMarked.add(p.id);else ivMarked.delete(p.id);ivDraw();
   })));
   for(const k of keys){
     const key=ivKey(p.id,k),td=row.insertCell(),n=control(k,ivValues.get(key)??defaults[k]);
     n.setAttribute('aria-label',personName(p)+' · '+k);
     n.oninput=()=>{if(n.type==='text'&&n.tagName==='INPUT'){
       if(!td.classList.contains('typing'))ivUndo=new Map(ivValues);
       td.classList.add('typing','custom');ivValues.set(key,read(n));clearPreview();
     }};
     n.onchange=()=>{if(td.classList.contains('typing'))ivDraw();else ivChange([p.id],[k],read(n));};
     td.append(n);
     if(ivValues.has(key)){
       td.className='custom';const reset=btn('↺',()=>ivChange([p.id],[k]));reset.title='Standard wiederherstellen';td.append(reset);
     }
   }
 }
}
for(const id of ['iv-on','iv-only','iv-find'])$(id).oninput=()=>{ivMarked.clear();if(id==='iv-on')clearPreview();ivDraw();};
$('manual').addEventListener('input',ivDraw);

function drawManual(){
 const group=$('manual'), existing=manualData(), keys=new Map();
 for(const mapping of template.mappings){
   if(mapping.source.kind!=='manual')continue;
   const descriptor=mapping.packDescriptor??template.native.find(field=>field.name===mapping.target.name);
   const type=mapping.target.mark?'Checkbox':descriptor?.type;
   const previous=keys.get(mapping.source.key);
   const field={type,options:descriptor?.options};
   keys.set(mapping.source.key,previous&&JSON.stringify(previous)!==JSON.stringify(field)?{}:field);
 }
 group.replaceChildren();
 for(const [name,{type,options}] of keys){
   const input=type==='Checkbox'?choice([['Leer','Nein'],['Angehakt','Ja']]):
     type==='Auswahl'?choice(options.map(x=>[x,x]),'Leer'):textInput();
   if(Object.hasOwn(existing,name))input.value=existing[name];
   if(type==='Checkbox')input.dataset.check='yes';
   input.dataset.manual=name;
   input.addEventListener('input',clearPreview);
   group.append(label(name,input));
 }
 ivDraw();
}
function manualData(){
 return Object.fromEntries([...$('manual').querySelectorAll('[data-manual]')].map(input=>[input.dataset.manual,input.value]));
}
function renderSourcePicks(unresolved){
 const container=$('record-picks');
 container.replaceChildren();
 if(!unresolved.size)return;
 container.append(el('h3','Passende Datensätze auswählen'));
 for(const {choiceKey,person,source,options} of unresolved.values()){
   const input=choice(options.map((row,index)=>[
     [row.title,row.values.join(' · ')].filter(Boolean).join(' – ')+' (Treffer '+(index+1)+')',row.id]),'Datensatz wählen');
   input.value=sourcePicks.get(choiceKey)??'';
   input.addEventListener('change',()=>{
     if(input.value)sourcePicks.set(choiceKey,input.value);
     else sourcePicks.delete(choiceKey);
     clearPreview();
     void busy(()=>currentRun({checkOnly:true}))();
   });
   container.append(label(personName(person)+' · '+source.table,input));
 }
}

function resetRunCheck(){
 const check=$('run-check');
 check.hidden=true;check.replaceChildren();
 $('record-picks').replaceChildren();
}
function renderRunCheck(people,missing,unresolved){
 const check=$('run-check');
 const heading=el('h3','Treffer vor dem Seriendruck');heading.id='run-check-heading';
 const ambiguous=new Set([...unresolved.values()].filter(item=>!item.options.some(row=>row.id===sourcePicks.get(item.choiceKey))).map(item=>item.person.id));
 const without=people.filter(person=>missing.has(person.id)).length;
 const needingChoice=people.filter(person=>!missing.has(person.id)&&ambiguous.has(person.id)).length;
 const ready=people.length-without-needingChoice;
 const status=el('p',people.length+' ausgewählt · '+ready+' bereit · '+without+' ohne Treffer · '+needingChoice+' mit offenen Mehrfachtreffern');
 status.setAttribute('role','status');
 check.replaceChildren(heading,status);
 if(without){
   const list=el('ul');
   for(const {person,labels} of missing.values())list.append(el('li',personName(person)+' · Kein Treffer für '+[...labels].join(', ')));
   check.append(list,el('p','Passe die Abfrage an oder entferne diese Personen aus der Auswahl.'));
 }
 if(needingChoice)check.append(el('p','Wähle unten je Person den passenden Datensatz.'));
 check.hidden=false;
 return {without,needingChoice};
}
async function currentRun({checkOnly=false,part=null,ids=null}={}){
 if(template?.parts&&!part)return packageRun(checkOnly);
 const current=part||template;
 if(current)await session.checkUse(current.row);
 if(!session.can('seriendruck')||!template)throw Error('Für den Seriendruck fehlt die Freigabe.');
 if(!current.mappings.length&&!current.signatures.length)throw Error('Bitte zuerst mindestens ein PDF-Feld zuordnen.');
 const selected=new Set(ids||selection), manual=manualData(), individual=ivSnapshot(), sourceTemplate=current, chosenQuery=runQueryId;
 const mappings=structuredClone(sourceTemplate.mappings);
 if(!selected.size)throw Error('Bitte mindestens eine Person auswählen.');
 const sourceNames=[...new Set([peopleTable,...mappings.filter(mapping=>mapping.source.table).map(mapping=>mapping.source.table)])];
 const data=new Map(await Promise.all(sourceNames.map(async name=>[name,await loadTable(name,true)])));
 const people=data.get(peopleTable).rows.filter(person=>selected.has(person.id));
 if(people.length!==selected.size)throw Error('Mindestens eine ausgewählte Person ist nicht mehr lesbar. Bitte die Vorlage neu öffnen.');
 for(const {source,label} of mappings){
   if(source.kind==='person'&&!data.get(peopleTable).columns.some(col=>col.key===source.key))
     throw Error(label+': Die Personalspalte ist nicht mehr vorhanden.');
 }
 const unresolved=new Map(), missing=new Map();
 const collectMissing=({person,label})=>{
   if(!missing.has(person.id))missing.set(person.id,{person,labels:new Set()});
   missing.get(person.id).labels.add(label);
 };
 const collectIssue=issue=>{
   const previous=unresolved.get(issue.choiceKey);
   if(previous)previous.options.forEach((row,index)=>{if(issue.options[index]?.value)row.values.push(issue.options[index].value);});
   else unresolved.set(issue.choiceKey,{...issue,options:issue.options.map(row=>({...row,values:[row.value].filter(Boolean)}))});
 };
 const resolved=resolve(people,mappings,data,sourcePicks,collectIssue,collectMissing);
 const queryIds=new Set(mappings.filter(mapping=>mapping.source.kind==='query').map(mapping=>mapping.source.queryId));
 if(chosenQuery)queryIds.add(chosenQuery);
 const queries=new Map(await Promise.all([...queryIds].map(async id=>[id,await session.queries.load(id)])));
 if(chosenQuery){
   const fresh=queries.get(chosenQuery);
   const filtered=filterRows(fresh);
   peopleResult=fresh;
   queries.set(chosenQuery,{...fresh,rows:filtered});
   const currentIds=new Set(filtered.flatMap(row=>row.personIds));
   runPeopleIds=currentIds;drawPeople();
   if([...selected].some(id=>!currentIds.has(id))){
     for(const id of selected)if(!currentIds.has(id))selection.delete(id);
     resetRunCheck();clearPreview();drawPeople();
     $('run-people-query-status').textContent='Die Abfrage hat sich geändert. Prüfe die aktualisierte Personenauswahl.';
     throw Error('Ausgewählte Personen sind nicht mehr im Abfrageergebnis.');
   }
 }
 for(const [index,{source,label}] of mappings.entries()){
   if(source.kind!=='query')continue;
   const result=queries.get(source.queryId);
   if(!result.columns.some(col=>col.key===source.key))throw Error(label+': Abfragespalte fehlt.');
   people.forEach((person,personIndex)=>{
     const matches=result.rows.filter(row=>row.personIds.includes(person.id));
     if(!matches.length){collectMissing({person,label});return;}
     const choiceKey=JSON.stringify([person.id,'query',source.queryId]);
     const picked=matches.length===1?matches[0]:matches.find(row=>row.id===sourcePicks.get(choiceKey));
     if(picked)resolved[personIndex]['__linked'+index]=picked.cells[source.key];
     if(matches.length>1)collectIssue({choiceKey,person,source:{table:result.rows[0]?.queryName||'Abfrage'},options:matches.map(row=>({
       id:row.id,title:formPdf.valueOf(row.cells[result.columns[0].key]),value:formPdf.valueOf(row.cells[source.key])
     }))});
   });
 }
 const {without,needingChoice}=renderRunCheck(people,missing,unresolved);
 renderSourcePicks(unresolved);
 if(checkOnly)return {without,needingChoice};
 if(without||needingChoice)throw Error('Seriendruck kann noch nicht gestartet werden. Prüfe die Trefferliste.');

 return {
   people, manual, signatures:sigSnapshot(current,people), moves:structuredClone(sourceTemplate.moves), bytes:sourceTemplate.bytes, name:formPdf.valueOf(sourceTemplate.row.named.Name),
   resolved,
   outputMappings:ivResolve(people,resolved,mappings,individual,manual).map((mapping,index)=>['record','related','query'].includes(mapping.source.kind)?
     {...mapping,source:{kind:'resolved',key:'__linked'+index}}:mapping)
 };
}
async function showPerson(position){
 const run=previewRun;
 if(!run||position<0||position>=run.people.length)return;
 displayedPdf=null;
 const stamp=++previewJob;
 const bytes=await personPdf(run,position);
 if(stamp!==previewJob)return;
 previewIndex=position;
 await runView.open(bytes);
 if(stamp!==previewJob)return;
 $('preview-person').textContent=personName(run.people[position])+' · '+(position+1)+' / '+run.people.length;
 displayedPdf={bytes,name:run.name,person:run.people[position],date:new Date()};
 $('prev-person').disabled=position===0;
 $('next-person').disabled=position===run.people.length-1;
}
function outputName(name,suffix){
 const stem=Array.from((name||'Formular').replace(/[^\p{L}\p{N} _.-]/gu,'_').trim()).slice(0,60).join('');
 return (stem||'Formular')+suffix;
}
function download(blob,filename){
 const link=el('a');
 const url=URL.createObjectURL(blob);
 link.href=url;link.download=filename;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
function prepareMail(bytes,name,series){
 const filename=outputName(name,series?'-Seriendruck.pdf':'-Einzelformular.pdf');
 const subject='Formular: '+Array.from((name||'PDF').replace(/\s+/g,' ')).slice(0,160).join('');
 mailDraft={bytes,filename,subject};
 $('mail-file').textContent=filename;
 $('mail-open').href='mailto:?subject='+encodeURIComponent(subject)+'&body='+
   encodeURIComponent('Guten Tag,\r\n\r\nim Anhang finden Sie das Formular.\r\n');
 $('mail-dialog').showModal();
}
async function createCombinedPdf(){
 status('Personen und Datenquellen werden geprüft …');
 const run=await currentRun();
 const jobs=run.jobs||run.people.map((person,index)=>({run,person,index}));
 const bytes=await combineJobs(jobs,commonKey);
 status((run.jobs?.length??run.people.length)+' Formulare als gemeinsames PDF erstellt.');
 return {bytes,name:run.name};
}
function archiveFile(bytes,name,person,date,used){
 const {Nachname,Name,DGrad,Dienstgrad}=person.named;
 const filename=archiveFilename(name,formPdf.valueOf(Nachname)||formPdf.valueOf(Name),
   formPdf.valueOf(DGrad)||formPdf.valueOf(Dienstgrad),date);
 return {bytes,name:reserveFilename(filename,used)};
}
function showArchive(files){
 archiveFiles=files;
 const link=$('archive-link');
 link.hidden=true;
 if(sharePointFolderUrl){
   try{
     const url=new URL(sharePointFolderUrl);
     if(url.protocol==='https:'&&!url.username&&!url.password){link.href=url.href;link.hidden=false;}
   }catch{/* Ein ungültiger Link blendet nur die Verknüpfung aus. */}
 }
 $('archive-files').replaceChildren(...files.map(file=>el('li',file.name)));
 $('archive-folder').hidden=typeof window.showDirectoryPicker!=='function';
 $('archive-download').textContent=files.length===1?'PDF herunterladen':'Einzel-PDFs als ZIP herunterladen';
 $('archive-status').textContent=files.length===1?'1 PDF bereit.':files.length+' PDFs bereit.';
 $('archive-dialog').showModal();
}
async function archiveAction(action){
 if(archiveBusy||!archiveFiles)return;
 archiveBusy=true;
 const buttons=['archive-folder','archive-download','archive-close'].map($);
 for(const button of buttons)button.disabled=true;
 try{await action();}
 catch(error){$('archive-status').textContent=error.message||String(error);}
 finally{
   archiveBusy=false;
   for(const button of buttons)button.disabled=false;
 }
}
async function demo(){
 const make=(key,name,type='text')=>({key,name,type});
 const rows=[
   {id:'p1',named:{Name:'Musterfrau',Vorname:'Jana',DGrad:'Fw'},cells:{name:'Musterfrau',vorname:'Jana',dienstgrad:'Fw',nr:'T-001'}},
   {id:'p2',named:{Name:'Beispiel',Vorname:'Tobias',DGrad:'Uffz'},cells:{name:'Beispiel',vorname:'Tobias',dienstgrad:'Uffz',nr:'T-002'}}
 ];
 const people={rows,columns:[make('name','Name'),make('vorname','Vorname'),make('dienstgrad','DGrad'),make('nr','Personalnummer')]};
 const example={columns:[make('description','Bezeichnung'),make('person','Person','link'),make('anspruch','Wert','number')],rows:[
   {id:'s1',cells:{description:'Beispielwert A',person:['p1'],anspruch:12}},
   {id:'s2',cells:{description:'Beispielwert B',person:['p2'],anspruch:0}}
 ]};
 const forms=[], PDFs=new Map(), datasets=new Map([[peopleTable,people],['Beispielwerte',example]]);
 for(const [id,title,native] of [['fill','Ausfüllbare Vorlage',true],['flat','Flache Vorlage',false]]){
   const pdf=await PDFLib.PDFDocument.create(), sheet=pdf.addPage([595,842]), form=pdf.getForm();
   sheet.drawText('Unverbindliche Muster-PDF',{x:55,y:765,size:20});
   for(const [i,name] of ['Name','Wert','Vermerk','Bestätigt'].entries()){
     const y=700-i*62;
     sheet.drawText(name,{x:55,y:y+8,size:12});
     if(native){
       if(name==='Bestätigt')form.createCheckBox(name).addToPage(sheet,{x:175,y,width:18,height:18});
       else form.createTextField(name).addToPage(sheet,{x:175,y,width:265,height:23});
     }else{
       sheet.drawRectangle({x:175,y,width:name==='Bestätigt'?18:265,height:23,borderWidth:1});
     }
   }
   PDFs.set(id,await pdf.save());
   forms.push({id,named:{Name:title,Zuordnung:'',Vorlage:[{url:'demo'}]}});
 }
 datasets.set(templateTable,{columns:[],rows:forms});
 return {
   account:'Demo · synthetische Daten',roles:['Demo'],can:()=>true,people,roleOptions:[{id:'demo',name:'Demo'}],templateRoles:row=>row.named.Rechte_Rollen??[],mayUse:()=>true,checkUse:async()=>{},
   async read(name){
     if(!datasets.has(name))throw Error('In der Demo gibt es „2Kp Personal“ und „Beispielwerte“.');
     return datasets.get(name);
   },
   async bytes(row){return PDFs.get(row.id);},
   async add(name,file,value,roles){
     const id='demo-'+crypto.randomUUID();
     if(file)PDFs.set(id,new Uint8Array(await file.arrayBuffer()));forms.push({id,named:{Name:name,Zuordnung:value??'',Rechte_Rollen:roles,Vorlage:file?[{url:'demo'}]:[]}});return id;
   },
   async save(row,value){row.named.Zuordnung=value;return row;},
   async remove(row){forms.splice(forms.findIndex(item=>item.id===row.id),1);PDFs.delete(row.id);}
 };
}
async function boot(){
 try{
   const access=await globalThis.formAccess;
   if(!access?.granted)return;
   session=access.session??await demo();
   tables.set(peopleTable,session.people);
   editView=makeView($('editor-view'),true);runView=makeView($('run-view'));
   const accountLabel=$('bw-current-user');
   $('account').textContent='Konto: '+session.account;
   $('roles').textContent='Rollen: '+(session.roles.join(', ')||'Keine zugewiesen');
   accountLabel.dataset.accountName=session.account;
   accountLabel.dispatchEvent(new Event('bw-account-name-changed'));
   $('forms-refresh').addEventListener('click',busy(async()=>{
     status('Vorlagen und Personendaten werden aktualisiert …');
     const [people]=await Promise.all([session.read(peopleTable),renderTemplates()]);
     if(runQueryId){
       const fresh=await session.queries.load(runQueryId);
       runPeopleIds=new Set(filterRows(fresh).flatMap(row=>row.personIds));
       peopleResult=fresh;
       for(const id of selection)if(!runPeopleIds.has(id))selection.delete(id);
       drawRulesPanel();resetRunCheck();
       $('run-people-query-status').textContent='Abfrage aktualisiert · '+runPeopleIds.size+' Personen im Ergebnis';
     }
     session.people=people;
     tables.set(peopleTable,people);
     const personIds=new Set(people.rows.map(person=>person.id));
     for(const id of selection)if(!personIds.has(id))selection.delete(id);
     clearPreview();
     if(activeStep==='run')drawPeople();
     status('Vorlagen und Personendaten sind aktuell.');
   }));
   $('upload').hidden=!session.can('vorlagen-pflegen');
   roleChoices($('upload-roles'));
   const filter=$('template-role-filter');
   filter.replaceChildren(...choice([['Alle freigegebenen Vorlagen',''],['Allgemeine Seitenfreigabe','unlinked'],
     ...session.roleOptions.map(role=>[role.name,role.id])]).options);
   filter.value='';
   filter.addEventListener('change',busy(()=>renderTemplates(false)));
   for(const button of document.querySelectorAll('#forms-nav button')){
     button.addEventListener('click',busy(async()=>{
       go(button.dataset.step);
       if(activeStep==='mapping'&&!editorReady){await editView.open(template.bytes);editorReady=true;}
     }));
   }
   $('upload').addEventListener('submit',event=>{
     event.preventDefault();
     void busy(async()=>{
       const inputs=event.target.elements, name=inputs.title.value.trim(), file=inputs.pdf.files[0];
       if(!name||!file)throw Error('Bitte einen Namen und eine PDF-Datei angeben.');
       const pdf=await PDFLib.PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});
       if(formPdf.hasXfa(pdf))throw Error('Diese dynamische XFA-Vorlage wird nicht unterstützt.');
       basisSig.native(pdf);status('Vorlage wird gespeichert …');
       const id=await session.add(name,file,undefined,templateRoleSelection(event.target));
       event.target.reset();
       await renderTemplates();
       const row=(await loadTable(templateTable)).rows.find(item=>item.id===id);
       if(row&&session.mayUse(row))await openTemplate(row);
       else status('Vorlage für die ausgewählten Rollen gespeichert.');
     })();
   });
   $('native').addEventListener('change',()=>{
     const name=$('native').value;
     if(name)selectField(name);else closeRule();
   });
   rule.elements.kind.addEventListener('change',()=>void renderSource().catch(report));
   rule.elements.mode.addEventListener('change',()=>void renderSource().catch(report));
   $('rule-cancel').addEventListener('click',closeRule);
   rule.addEventListener('submit',event=>{
     event.preventDefault();
     if(!target||locked||$('rule-apply').disabled)return;
     const fields=new FormData(rule), kind=fields.get('kind'), identifier=String(fields.get('key')??'');
     const label=String(fields.get('label')).trim();
     if(!label||kind==='manual'&&!identifier.trim()){status('Bitte eine Bezeichnung eingeben.',true);return;}
     const source={kind,key:kind==='manual'?identifier.trim():identifier};
     if(kind==='related'||kind==='record')source.table=String(fields.get('table')).trim();
     if(kind==='related'){source.direction=fields.get('direction');source.link=fields.get('link');}
     if(kind==='record')source.rowId=fields.get('rowId');
     if(kind==='query')source.queryId=String(fields.get('queryId'));
     if(target.kind==='point')target.mark=fields.get('mode')==='mark';
     const item={target,source,label,size:Number(fields.get('size')),nativeSize:target.kind==='field'&&fieldType()==='Text'};
     if(ruleIndex<0)template.mappings.push(item);
     else template.mappings[ruleIndex]=item;
     revision++;closeRule();clearPreview();drawRules();
     status('Zuordnung übernommen. Mit „Zuordnungen speichern“ bleibt sie für spätere Aufrufe erhalten.');
   });
   function mappingJSON(){
     if(!rule.hidden)throw Error('Übernimm zuerst die bearbeitete Feldzuordnung oder brich sie ab.');
     const value=JSON.stringify({version:1,pdfSha256:template.fingerprint,mappings:template.mappings,moves:template.moves,signatures:template.signatures});
     formPdf.decodeMappings(value);
     return value;
   }
   $('save-copy').addEventListener('click',()=>{
     const form=$('copy-form');
     form.elements.title.value=(formPdf.valueOf(template.row.named.Name).slice(0,150)+' – Kopie');
     roleChoices($('copy-roles'),session.templateRoles(template.row));
     $('copy-dialog').showModal();
   });
   $('cancel-copy').addEventListener('click',()=>$('copy-dialog').close());
   $('copy-form').addEventListener('submit',event=>{
     event.preventDefault();
     const name=event.target.elements.title.value.trim();
     if(!name)return;
     $('copy-dialog').close();
     void busy(async()=>{
       await session.checkUse(template.row);
       const value=mappingJSON();
       const file=new File([template.bytes],'Vorlage.pdf',{type:'application/pdf'});
       const id=await session.add(name,file,value,templateRoleSelection(event.target));
       await renderTemplates();
       const row=(await loadTable(templateTable)).rows.find(item=>item.id===id);
       if(!row||versionText(row)!==value)throw Error('Die Kopie wurde nicht vollständig bestätigt. Bitte Vorlagenliste prüfen.');
       status('Neue Vorlage gespeichert: '+name);
     })();
   });
   $('save').addEventListener('click',busy(async()=>{
     const value=mappingJSON();
     template.row=await session.save(template.row,value);
     await renderTemplates();
     status('Zuordnungen gespeichert.');
   }));
   $('basis-query-search').addEventListener('input',filterQueryNames);
   $('basis-query-search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('run-people-query').focus()}});
   $('run-people-query').addEventListener('change',busy(selectPeopleQuery));
   $('search').addEventListener('input',drawPeople);
   $('all').addEventListener('click',()=>{for(const person of matchingPeople())selection.add(person.id);resetRunCheck();clearPreview();drawPeople();});
   $('none').addEventListener('click',()=>{selection.clear();resetRunCheck();clearPreview();drawPeople();});
   $('check-results').addEventListener('click',busy(async()=>{
     resetRunCheck();
     const result=await currentRun({checkOnly:true});
     status(result.without||result.needingChoice?'Trefferliste prüfen.':'Trefferprüfung abgeschlossen.');
   }));
   $('preview').addEventListener('click',busy(async()=>{
     clearPreview();
     const stamp=previewJob, version=revision;
     const run=await currentRun();
     if(stamp!==previewJob||version!==revision)return;
     previewRun=run;
     await showPerson(0);
     if(previewRun)status('Vorschau bereit.');
   }));
   $('prev-person').addEventListener('click',busy(()=>showPerson(previewIndex-1)));
   $('next-person').addEventListener('click',busy(()=>showPerson(previewIndex+1)));
   $('export').addEventListener('click',busy(async()=>{
     if($('output-kind').value!=='all')return zipRun($('output-kind').value);
     const {bytes,name}=await createCombinedPdf();
     download(new Blob([bytes],{type:'application/pdf'}),outputName(name,'-Seriendruck.pdf'));
   }));
   $('mail-all').addEventListener('click',busy(async()=>{
     const {bytes,name}=await createCombinedPdf();
     prepareMail(bytes,name,true);
   }));
   $('mail-person').addEventListener('click',()=>{
     if(!locked&&displayedPdf&&session.can('seriendruck')){
       prepareMail(displayedPdf.bytes,displayedPdf.name,false);
     }
   });
   $('archive-all').addEventListener('click',busy(async()=>{
     const run=await currentRun();
     const files=[], used=new Set(), date=new Date();
     for(const [index,person] of run.people.entries()){
       status('Ablage-PDFs werden erstellt: '+(index+1)+' von '+run.people.length);
       const bytes=await personPdf(run,index);
       files.push(archiveFile(bytes,run.name,person,date,used));
     }
     status('');
     showArchive(files);
   }));
   $('archive-person').addEventListener('click',()=>{
     if(!locked&&displayedPdf&&session.can('seriendruck')){
       const {bytes,name,person,date}=displayedPdf;
       showArchive([archiveFile(bytes,name,person,date,new Set())]);
     }
   });
   $('archive-dialog').addEventListener('cancel',event=>{
     if(archiveBusy)event.preventDefault();
   });
   $('archive-dialog').addEventListener('close',()=>{archiveFiles=null;});
   $('archive-folder').addEventListener('click',()=>void archiveAction(async()=>{
     const files=archiveFiles;
     let directory;
     try{directory=await window.showDirectoryPicker({id:'bwtable-formulare',mode:'readwrite'});}
     catch(error){
       if(error.name==='AbortError')return;
       throw Error('Die Ordnerauswahl ist hier nicht verfügbar. Verwende den PDF- oder ZIP-Download.');
     }
     let saved=0;
     try{
       await saveToDirectory(directory,files,()=>{saved++;});
     }catch(error){
       throw Error(saved+' von '+files.length+' PDFs wurden im Ordner gespeichert. '+error.message);
     }
     $('archive-status').textContent=saved+' PDF(s) in „'+directory.name+'“ gespeichert. Den Upload-Status zeigt OneDrive.';
   }));
   $('archive-download').addEventListener('click',()=>void archiveAction(async()=>{
     if(archiveFiles.length===1){
       const [{bytes,name}]=archiveFiles;
       download(new Blob([bytes],{type:'application/pdf'}),name);
       return;
     }
     download(archiveZip(archiveFiles),'Formulare-SharePoint.zip');
   }));
   $('mail-eml').addEventListener('click',()=>{
     const {bytes,filename,subject}=mailDraft;
     download(makeMail(subject,bytes,filename),filename.replace(/\.pdf$/i,'.eml'));
   });
   $('mail-pdf').addEventListener('click',()=>{
     const {bytes,filename}=mailDraft;
     download(new Blob([bytes],{type:'application/pdf'}),filename);
   });
   $('mail-dialog').addEventListener('close',()=>{mailDraft=null;});
   go('templates');
   if(session.can('seriendruck'))basisReceive(p=>{
     pendingTransfer=p;
     const t=document.createElement('p');t.id='basis-incoming';t.textContent='Dashboard · '+p.title+' · '+p.ids.length+' Zeilen. Bitte Formular öffnen.';$('templates').prepend(t)
   });
   $('app').hidden=false;
   $('forms-nav').hidden=false;
   document.querySelector('.bw-start-button').disabled=false;
   $('bw-feedback-open').disabled=false;
   await busy(async()=>{
     await renderTemplates();
     status('');
   })();
 }catch(error){report(error);}
}
void boot();
