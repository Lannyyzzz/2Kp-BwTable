'use strict';

const canOpenWatchDuties=()=>globalThis.bwAccess.has('offene-wachdienste');
const canApplyForWatchDuties=()=>canOpenWatchDuties()&&
 globalThis.bwAccess.has('wachantrag-stellen')&&!globalThis.bwAccess.guest&&!!profile?._id;
const watchDutyKind=slot=>slot.Art==='KvD'?'KVD':slot.Art;
let openDutyData=null, openDutyError='', applyingForDuty=false, watchDutyLoad=null;

function loadOpenWatchDuties(){
 if(watchDutyLoad)return watchDutyLoad;
 watchDutyLoad=(async()=>{
   try{
     openDutyData=await bwWachplan.read(boundedReadSdk());
     openDutyError='';
   }catch(error){
     openDutyData=null;
     openDutyError=error?.response?.status===403?'BwTable verweigert den Lesezugriff auf Wachplan.':
       error?.message||'Wachplan konnte nicht geladen werden.';
   }finally{watchDutyLoad=null;}
 })();
 return watchDutyLoad;
}

function confirmOpenWatchDuty(slot){
 if(applyingForDuty||!canApplyForWatchDuties()||!openDutyData?.requestsAvailable)return;
 const title=watchDutyKind(slot)+' · '+bwWachplan.dateLabel(bwWachplan.day(slot.Datum));
 const output=node('p');output.setAttribute('role','status');
 const yes=button('Antrag stellen',()=>void apply());
 const cancel=button('Abbrechen',()=>$('dialog').close());
 const actions=node('div',undefined,'watch-duty-actions');actions.append(yes,cancel);
 modal(title,node('p','Möchtest du dich hierfür eintragen?'),actions,output);
 async function apply(){
   if(applyingForDuty||!canApplyForWatchDuties()||!openDutyData?.requestsAvailable)return;
   applyingForDuty=true;yes.disabled=true;cancel.disabled=true;
   const personId=profile._id;
   output.textContent='Antrag wird gespeichert …';
   try{
     await bwWachplan.apply(sdk,slot._id,personId);
     output.textContent='Antrag gestellt. Du findest ihn unter „Offene Dienste“.';
   }catch(error){
     output.textContent=error?.response?.status===403?'BwTable verweigert den Schreibzugriff auf Wachplan.':
       error?.message||'Antrag konnte nicht gespeichert werden.';
   }finally{
     if(watchDutyLoad)await watchDutyLoad;
     await loadOpenWatchDuties();
     applyingForDuty=false;
     if(page==='Wachdienste')render();
     if($('dialog').open&&output.isConnected)actions.replaceChildren(button('Schließen',()=>$('dialog').close()));
   }
 }
}

function openWatchDuties(){
 const wrap=node('div',undefined,'watch-duty-sections');
 if(openDutyError){wrap.append(pending(openDutyError));return wrap;}
 const data=openDutyData;
 if(!data){wrap.append(pending('Wachdienste werden geladen …'));return wrap;}
 const personId=profile?._id;
 const upcoming=bwWachplan.services(data.rows).filter(row=>bwWachplan.day(row.Datum)>=bwWachplan.today());
 const myDuties=personId?upcoming.filter(row=>bwWachplan.personIds(row).includes(personId)):[];
 const available=upcoming.filter(row=>!bwWachplan.personIds(row).length);
 const requested=new Set(personId?bwWachplan.requests(data.rows)
   .filter(row=>row.Antragsstatus==='Offen'&&bwWachplan.personIds(row).includes(personId)).map(row=>row.Dienstbezug):[]);
 wrap.append(section('Meine Dienste',myDuties,'Du bist für keinen kommenden Dienst eingetragen.',true),
   section('Offene Dienste',available,'Keine offenen Dienste.',false));
 return wrap;

 function section(heading,slots,empty,mine){
   const section=node('section');
   section.append(node('h3',heading));
   if(!mine&&!data.requestsAvailable)section.append(pending('Für Anträge bitte Dienstbezug und Antragsstatus in Wachplan zum Anzeigen freigeben.'));
   const days=bwWachplan.groupedDays(slots);
   if(!days.size){section.append(pending(empty));return section;}
   if(mine)section.append(dayCards(days,true));
   else{
     const weeks=new Map();
     for(const [date,slots] of days){
       const monday=bwWachplan.monday(date);
       if(!weeks.has(monday))weeks.set(monday,[]);
       weeks.get(monday).push([date,slots]);
     }
     for(const [monday,weekDays] of weeks){
       const week=node('div',undefined,'watch-duty-week');
       week.append(node('h4',bwWachplan.weekLabel(monday)),dayCards(weekDays,false));
       section.append(week);
     }
   }
   return section;
 }

 function dayCards(days,mine){
   const grid=node('div',undefined,'watch-duty-grid');
   for(const [date,slots] of days){
     const card=node('article',undefined,'card dashboard-card watch-duty-card '+(mine?'watch-duty-mine':'watch-duty-open'));
     card.append(node(mine?'h4':'h5',bwWachplan.dateLabel(date),'watch-duty-date'));
     const counts=new Map();
     for(const slot of slots){
       const count=(counts.get(slot.Art)||0)+1;
       counts.set(slot.Art,count);
       const entry=node('div',undefined,'watch-duty-entry');
       const duplicate=slots.filter(row=>row.Art===slot.Art).length>1;
       const name=watchDutyKind(slot)+(duplicate?' · Platz '+count:'');
       if(!mine&&!requested.has(slot._id)&&canApplyForWatchDuties()&&data.requestsAvailable){
         const apply=button(name,()=>confirmOpenWatchDuty(slot),'watch-duty-apply');
         apply.setAttribute('aria-label',name+' am '+bwWachplan.dateLabel(date)+' beantragen');
         apply.disabled=applyingForDuty;
         entry.append(apply);
       }else{
         entry.append(node('strong',name,'watch-duty-label'));
         if(!mine&&requested.has(slot._id))entry.append(node('span','Von dir beantragt','watch-duty-requested'));
         else if(!mine)entry.append(node('span','Offen','watch-duty-requested'));
       }
       card.append(entry);
     }
     grid.append(card);
   }
   return grid;
 }
}
