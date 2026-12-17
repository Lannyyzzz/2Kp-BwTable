'use strict';

function holidayDates(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const h = (19*a + b - d - Math.floor((b - Math.floor((b+8)/25)+1)/3) + 15) % 30;
  const l = (32 + 2*(b%4) + 2*Math.floor(c/4) - h - c%4) % 7;
  const m = Math.floor((a+11*h+22*l)/451);
  const easter = h+l-7*m+114;
  const dates = new Set(['01-01','05-01','10-03','10-31','12-25','12-26'].map(day => year+'-'+day));
  for (const offset of [-2,1,39,50]) {
    dates.add(new Date(Date.UTC(year,Math.floor(easter/31)-1,easter%31+1+offset)).toISOString().slice(0,10));
  }
  return dates;
}
const timelineState={date:'',mode:'month',kind:'',training:true,trainingMode:'modules',hidden:new Set()};
let personalTimelineState=null,personalTimelineId='';
function renderPersonalTimeline(content,person){
 if(person._id!==personalTimelineId || !personalTimelineState){
   personalTimelineId=person._id;
   personalTimelineState={...timelineState,date:'',kind:'',training:true,trainingMode:'lessons',hidden:new Set()};
 }
 drawPersonalTimeline(content,person,personalTimelineState);
}
function resetPersonalTimeline(){
 personalTimelineId='';personalTimelineState=null;
}
const utcDay=value=>new Date(value+'T12:00:00Z');
function addDay(value,offset){
 const date=utcDay(value);date.setUTCDate(date.getUTCDate()+offset);return date.toISOString().slice(0,10);
}
function stepMonth(value,offset){
 const date=utcDay(value.slice(0,7)+'-01');date.setUTCMonth(date.getUTCMonth()+offset);return date.toISOString().slice(0,10);
}
function timelineEntries(person,state=timelineState){
 const events=absences(person).filter(row=>row.Beginn).map(row=>({
   title:row.Abwesenheitsgrund||'Abwesenheit',kind:row.Abwesenheitsgrund||'Abwesenheit',status:row.Status,start:row.Beginn,end:row.Ende||row.Beginn
 }));
 const myId=person._id;
 for(const row of tables.Vorhaben??[]){
   for(const {start,end,personIds} of bwPlanungsdaten.periods(row)){
     if(personIds.includes(myId))events.push({title:bwPlanungsdaten.title(row),kind:'Vorhaben',start,end});
   }
 }
 if(state.training){
   const planned=courses(person).filter(item=>!finished(item)&&item.Beginn);
   if(state.trainingMode==='lessons'){
     for(const row of distinctPlannedCourses(planned))events.push({title:courseTitle(row)||'Unterricht',kind:'Unterricht',
       status:row.Status,start:row.Beginn,end:row.Ende||row.Beginn,row});
   }else{
     const unique=new Map();
     function addModule(booking,lesson){
       if(!booking || !(booking.Buchungsart==='Modulbuchung'||ids(booking.Module).length&&booking.Buchungsart!=='Unterrichtsbuchung'))return;
       if(!unique.has(booking._id))unique.set(booking._id,{booking,lessons:new Map()});
       if(lesson)unique.get(booking._id).lessons.set(lesson._id,lesson);
     }
     for(const row of planned){
       const detail=ids(row.Feinplanung).map(id=>get('Feinplanung',id)).filter(Boolean);
       for(const id of detail.flatMap(item=>ids(item.Buchungen)))addModule(get('Buchungen',id),row);
     }
     for(const row of related('Buchungen','Teilnehmer',person._id))addModule(row);
     for(const {booking:row,lessons} of unique.values())if(row.Beginn&&!finished(row)&&norm(row.Status)!=='storniert'){
       events.push({title:row.Ausbildungsbezeichnung||'Modul',kind:'Modul',status:row.Status,start:row.Beginn,end:row.Ende||row.Beginn,
         row,lessons:distinctPlannedCourses([...lessons.values()]).sort((a,b)=>String(a.Beginn).localeCompare(String(b.Beginn)))});
     }
   }
 }
 return events;
}
function timelineDays(state=timelineState){
 const focus=state.date || day(),week=state.mode==='week';
 const first=week?addDay(focus,-((utcDay(focus).getUTCDay()+6)%7)):focus.slice(0,7)+'-01';
 const count=week?7:Number(addDay(stepMonth(first,1),-1).slice(8));
 return Array.from({length:count},(_,i)=>addDay(first,i));
}
function placeTimeline(events,days){
 const sorted=events.slice().sort((a,b)=>String(a.start).localeCompare(String(b.start)));
 const byDay=days.map(day=>sorted.filter(item=>String(item.start).slice(0,10)<=day&&String(item.end).slice(0,10)>=day));
 const bars=[];
 for(const [index,items] of byDay.entries()){
   if(items.length!==1)continue;
   const item=items[0],last=bars.at(-1);
   if(last?.item===item&&last.end===index-1)last.end=index;
   else bars.push({item,start:index,end:index});
 }
 return {bars,byDay};
}
function timelineDetail(person,item){
 const result=node('div');
 result.append(node('p',full(person)),node('p',range(item.start,item.end)),node('p',item.status||''));
 if(item.kind==='Modul'){
   const children=item.lessons.map(row=>button(course(row),()=>recordDetails(course(row),'Ausbildungen',row,person),'record-link'));
   const list=node('div',undefined,'card');
   list.append(node('h3','Zugehörige Unterrichte ('+children.length+')'),...children);
   if(!children.length)list.append(node('p','Keine verknüpften Unterrichtstermine für diese Person.'));
   result.append(list);
 }
 return result;
}
function drawPersonalTimeline(content,person,state){
 const bar=node('div',undefined,'bar timeline-toolbar'),scroll=node('div',undefined,'personal-timeline-scroll');
 const legend=node('div',undefined,'bar timeline-toolbar');
 const mode=select([['Monat','month'],['Woche','week']]),kind=select([['Alle Buchungsarten','']]);
 mode.value=state.mode;
 const training=node('input');training.type='checkbox';training.checked=state.training;
 const period=node('strong'),trainingMode=select([['Module','modules'],['Unterrichte','lessons']]);
 trainingMode.value=state.trainingMode;
 const go=offset=>{
   const value=state.date||day();
   state.date=offset===0?day():state.mode==='week'?addDay(value,offset*7):stepMonth(value,offset);
   draw();
 };
 bar.append(label('Ansicht',mode),button('‹',()=>go(-1)),button('Heute',()=>go(0)),button('›',()=>go(1)),period,
   label('Buchungsart',kind),label('Ausbildungen zeigen',training),label('Ausbildungsansicht',trainingMode));
 content.append(bar,node('p','Rote Linie · heute. Grau · Wochenende. Beige · Feiertag in Niedersachsen.'),legend,scroll);
 mode.addEventListener('change',()=>{state.mode=mode.value;draw();});
 kind.addEventListener('change',()=>{state.kind=kind.value;draw();});
 trainingMode.addEventListener('change',()=>{state.trainingMode=trainingMode.value;draw();});
 training.addEventListener('change',()=>{state.training=training.checked;draw();});
 const colors=['#e0e9cb','#ddd9ee','#f1dec4','#d9e8ef','#f0dcd9'];
 const colorFor=value=>colors[Array.from(value).reduce((sum,c)=>sum+c.codePointAt(0),0)%colors.length];
 function draw(){
   const days=timelineDays(state),today=day(),holidays=new Set(days.flatMap(value=>Array.from(holidayDates(Number(value.slice(0,4))))));
   const entries=timelineEntries(person,state);
   const problem=failed.includes('Vorhaben')?'Vorhaben nicht geladen. Tabellenfreigabe prüfen.':'';
   bwPlanungsdaten.diagnose(content,tables.Vorhaben,globalThis.bwAccess?.personId,days[0],days.at(-1),problem);
   const diagnosis=content.querySelector('#basis-plan-diagnose');
   if(diagnosis)scroll.before(diagnosis);
   const kinds=[...new Set(entries.map(item=>item.kind))].sort((a,b)=>a.localeCompare(b,'de'));
   kind.replaceChildren(new Option('Alle Buchungsarten',''),...kinds.map(value=>new Option(value,value)));
   if(!kinds.includes(state.kind))state.kind='';
   kind.value=state.kind;
   legend.replaceChildren(...kinds.map(value=>{
     const b=button(value,()=>{if(state.hidden.has(value))state.hidden.delete(value);else state.hidden.add(value);draw();},'timeline-key');
     b.style.backgroundColor=colorFor(value);b.setAttribute('aria-pressed',String(!state.hidden.has(value)));return b;
   }));
   const dateLabel=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
   period.textContent=dateLabel.format(utcDay(days[0]))+' – '+dateLabel.format(utcDay(days.at(-1)));
   const grid=node('div',undefined,'personal-timeline'),head=node('div',undefined,'time-row time-head');
   grid.style.setProperty('--days',days.length);head.append(node('strong','Person','time-name'));
   const dayClass=value=>(value===today?' today-column':'')+(holidays.has(value)?' holiday':[0,6].includes(utcDay(value).getUTCDay())?' weekend':'');
   days.forEach(value=>head.append(bwMarkWeekStart(node('span',value.slice(8)+'.', 'time-day'+dayClass(value)),value)));
   grid.append(head);
   const events=entries.filter(item=>(!state.kind||item.kind===state.kind)&&!state.hidden.has(item.kind));
   const {bars,byDay}=placeTimeline(events,days);
   const row=node('div',undefined,'time-row time-person-row');
   row.append(button(full(person),()=>modal('Ausbildungsstand und Profil',profileLayout(person,{inPopup:true})),'time-name'));
   days.forEach((value,index)=>{
     const cell=node('span',undefined,'time-day'+dayClass(value));cell.style.gridColumn=String(index+2);cell.style.gridRow='1';row.append(cell);
   });
   for(const {item,start,end} of bars){
     const b=button(item.title,()=>modal(item.title,timelineDetail(person,item)),'time-event');
     b.title=item.title+' · '+range(item.start,item.end);
     b.style.backgroundColor=colorFor(item.kind);b.style.gridColumn=(start+2)+' / '+(end+3);b.style.gridRow='1';row.append(b);
   }
   for(const [index,items] of byDay.entries())if(items.length>1){
     const date=days[index],readable=dateLabel.format(utcDay(date));
     const more=button('+'+items.length,()=>{
       const body=node('div');
       for(const item of items){
         const details=node('details',undefined,'card timeline-day-detail');details.open=true;
         details.append(node('summary',item.title+' · '+item.kind),timelineDetail(person,item));body.append(details);
       }
       modal(full(person)+' · '+readable,body);
     },'time-more');
     more.title=items.length+' Termine am '+readable;
     more.setAttribute('aria-label',more.title+' anzeigen');
     more.style.gridColumn=String(index+2);more.style.gridRow='1';row.append(more);
   }
   grid.append(row);
   const left=scroll.scrollLeft,top=scroll.scrollTop;scroll.replaceChildren(grid);scroll.scrollLeft=left;scroll.scrollTop=top;
 }
 draw();
}
