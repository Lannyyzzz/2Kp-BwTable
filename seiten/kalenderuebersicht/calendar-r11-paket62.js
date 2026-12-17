'use strict';

const sourceConfig=[
  {table:'GeZi__Abwesenheiten',label:'GeZi · Abwesenheiten',start:'Beginn',end:'Ende',allDay:true,bg:'#eee6cf',line:'#a28341'},
  {table:'JVÜ_Kalender_Einschiffungsliste',label:'JVÜ · Einschiffungsliste',start:'Start',end:'Ende',fallback:['Start_errechnet','Ende_errechnet'],allDay:true,bg:'#dceaf0',line:'#65899a'},
  {table:'BAZ_Ausbildungen_Kalender',label:'BAZ · Ausbildungen',start:'Beginn',end:'Ende',bg:'#dceace',line:'#6a8b52'},
  {table:'JVÜ_Vorhaben_Kalender',label:'JVÜ · Vorhaben',start:'Beginn',end:'Ende',allDay:true,bg:'#e9dff0',line:'#8e6c9e'},
  {table:'Gesamtliste',label:'Gesamtliste',start:'Beginn',end:'Ende',bg:'#f0e0d8',line:'#a87963'}
];
const getCalendar=id=>document.getElementById(id);
const sourceSelection=new Set(sourceConfig.map(source=>source.table));
const dateBerlin=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const germanDay=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'UTC'});
const germanMonth=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
const weekLabel=new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const sourceData=new Map();
let calendarSdk,loading=false,peopleById=new Map();
let monthAnchor=calendarNow().slice(0,7)+'-01';

function calendarNow(date=new Date()) {return dateBerlin.format(date).replace(' ','T');}
function utc(day) {return new Date(day+'T12:00:00Z');}
function validDay(day) {return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(+utc(day)) && utc(day).toISOString().slice(0,10)===day;}
function shiftDay(day,count) {
  const date=utc(day);
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}
function monday(day) {return shiftDay(day,-((utc(day).getUTCDay()+6)%7));}
function shiftMonth(day,count) {
  const date=utc(day.slice(0,7)+'-01');
  date.setUTCMonth(date.getUTCMonth()+count);
  return date.toISOString().slice(0,10);
}
function readDate(value,allDay=false) {
  if(typeof value!=='string') return '';
  const raw=value.trim(),day=raw.slice(0,10);
  if(!validDay(day)) return '';
  if(raw.length===10) return day;
  const clock=raw.match(/^\d{4}-\d{2}-\d{2}[ T]([01]\d|2[0-3]):([0-5]\d)/);
  if(!clock) return '';
  const timestamp=/(?:Z|[+-]\d\d:?\d\d)$/i.test(raw) ? new Date(raw.replace(' ','T')) : null;
  if(timestamp && !Number.isNaN(+timestamp)) {
    const local=calendarNow(timestamp);
    return allDay?local.slice(0,10):local;
  }
  return allDay?day:day+'T'+clock[1]+':'+clock[2];
}
const meaningful=value=>value!==null && value!==undefined && value!=='' && (!Array.isArray(value) || value.length>0);
function formatDate(value,allDay=false) {
  const stamp=readDate(value,allDay);
  if(!stamp) return String(value ?? '');
  return germanDay.format(utc(stamp.slice(0,10)))+(stamp.length>10?' · '+stamp.slice(11)+' Uhr':'');
}
function fieldText(value,options={},type='') {
  if(Array.isArray(value)) return value.map(item=>fieldText(item,options,type)).filter(Boolean).join(type==='file'?'\n':', ');
  if(value==null) return '';
  if(typeof value==='object') {
    const id=value.row_id ?? value._id ?? value.id;
    return value.display_value ?? value.name ?? value.label ?? value.text ?? value.email ?? (type==='link' ? peopleById.get(id) || id || '' : id || '');
  }
  if(type==='link' && peopleById.has(String(value))) return peopleById.get(String(value));
  const text=String(value);
  return Object.hasOwn(options,text)?options[text]:text;
}
function decodeRecord(table,raw) {
  const result={};
  for(const [name,key,type,options] of calendarSchema[table]) {
    const value=raw[name] ?? raw[key];
    if(meaningful(value)) result[name]=type==='single-select' || type==='multiple-select' ? fieldText(value,options,type) : value;
  }
  return result;
}
function makeCalendarEvent(source,row) {
  const allDay=source.allDay || (String(row[source.start] || '').length===10 && String(row[source.end] || '').length<=10);
  const first=readDate(row[source.start],allDay) || readDate(row[source.fallback?.[0]],allDay);
  if(!first) return null;
  const rawEnd=readDate(row[source.end],allDay) || readDate(row[source.fallback?.[1]],allDay);
  const last=rawEnd || first;
  if(last.slice(0,10)<first.slice(0,10) || (first.length===16 && last.length===16 && last<first)) return null;
  const person=[row.DGrad,row.Vorname,row.Name].filter(Boolean).join(' ') || row['2Kp Personal_Teilnehmer'] || row.Personalübersicht;
  const personText=fieldText(person,{},Array.isArray(person)?'link':'');
  const title=source.table==='GeZi__Abwesenheiten'
    ? [row.Abwesenheitsgrund || 'Abwesenheit',row.Name || fieldText(row['Verk_Personalübersicht'],{},'link') || personText].filter(Boolean).join(' · ')
    : source.table==='JVÜ_Kalender_Einschiffungsliste'
      ? [row.Bezeichnung || row.Anzeige || 'Einschiffung',personText].filter(Boolean).join(' · ')
      : source.table==='BAZ_Ausbildungen_Kalender'
        ? [row.Unterricht || row.Bezeichnung || 'Ausbildung',personText].filter(Boolean).join(' · ')
        : row.Bezeichnung || row.Titel || row.Anzeige || 'Termin';
  // The date columns of all-day sources use an inclusive end date.
  const lastDay=!allDay && last.length===16 && last.endsWith('T00:00') && last.slice(0,10)>first.slice(0,10)
    ? shiftDay(last.slice(0,10),-1) : last.slice(0,10);
  const cancelled=/^(storniert|abgewiesen)$/i.test(String(row.Status || ''));
  return {source,row,title,first,last,lastDay,allDay,cancelled,hasEnd:!!rawEnd};
}
function element(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function button(text,action,cls) {
  const control=element('button',text,cls);
  control.type='button';control.addEventListener('click',action);
  return control;
}
function setColor(node,source) {
  node.style.setProperty('--event-bg',source.bg);
  node.style.setProperty('--event-line',source.line);
}
function eventCompare(a,b) {return a.first.localeCompare(b.first) || a.title.localeCompare(b.title,'de');}
function existingEvents(source) {
  const query=getCalendar('search').value.trim().toLocaleLowerCase('de');
  const showCancelled=getCalendar('cancelled').checked;
  return (sourceData.get(source.table)?.events || []).filter(event=>(showCancelled || !event.cancelled) && (!query ||
    [event.title,event.source.label,...calendarSchema[source.table].map(([name,unused,type])=>fieldText(event.row[name],{},type))]
      .join(' ').toLocaleLowerCase('de').includes(query)));
}
const overlapsDay=(event,day)=>event.first.slice(0,10)<=day && event.lastDay>=day;
function placeEvents(events,days,limit=3) {
  const lanes=Array.from({length:limit},()=>new Set()),bars=[],hidden=days.map(()=>[]);
  for(const event of [...events].sort(eventCompare)) {
    const columns=days.flatMap((day,index)=>day && overlapsDay(event,day)?[index]:[]);
    if(!columns.length) continue;
    const lane=lanes.findIndex(used=>columns.every(index=>!used.has(index)));
    if(lane<0) {for(const index of columns) hidden[index].push(event);continue;}
    for(const index of columns) lanes[lane].add(index);
    bars.push({event,lane,first:columns[0],last:columns.at(-1)});
  }
  return {bars,hidden};
}
function eventRange(event) {
  const first=formatDate(event.first,event.allDay);
  const last=formatDate(event.last,event.allDay);
  return event.hasEnd && last!==first ? first+' – '+last : first;
}
function eventButton(event,withTime=true) {
  const time=withTime && !event.allDay && event.first.includes('T') ? event.first.slice(11)+' · ' : '';
  const result=button(time+event.title,()=>showEvent(event),'event'+(event.cancelled?' cancelled':''));
  result.title=event.title+' · '+eventRange(event)+' · '+event.source.label;
  setColor(result,event.source);
  return result;
}
function showDialog(title,content) {
  const dialog=getCalendar('dialog');
  getCalendar('dialog-title').textContent=title;
  getCalendar('dialog-content').replaceChildren(content);
  if(!dialog.open) dialog.showModal();
}
function showEvent(event) {
  const content=element('div');
  const summary=element('p',event.source.label+' · '+eventRange(event),'key');
  setColor(summary,event.source);
  content.append(summary);
  const list=element('dl',undefined,'details');
  for(const [label,unused,type,options] of calendarSchema[event.source.table]) {
    const value=event.row[label];
    if(!meaningful(value)) continue;
    const text=type==='date' || type==='mtime' ? formatDate(value,type==='date' && Boolean(event.source.allDay)) : fieldText(value,options,type);
    if(text) list.append(element('dt',label),element('dd',String(text)));
  }
  content.append(list);
  showDialog(event.title,content);
}
function showDay(day,events,label='') {
  const list=element('div',undefined,'event-list');
  for(const event of [...events].sort(eventCompare)) list.append(eventButton(event));
  showDialog(germanDay.format(utc(day))+(label?' · '+label:''),list);
}
function limitToSource(source) {
  sourceSelection.clear();sourceSelection.add(source.table);
  monthAnchor=getCalendar('date').value.slice(0,7)+'-01';
  renderCalendarOverview();
  getCalendar('month-section').scrollIntoView({block:'start',behavior:'smooth'});
}
function renderTimeline() {
  const selected=getCalendar('date').value;
  if(!validDay(selected)) return;
  const monthly=getCalendar('mode').value==='month';
  const first=monthly?selected.slice(0,7)+'-01':monday(selected);
  const days=Array.from({length:monthly?Number(shiftDay(shiftMonth(first,1),-1).slice(8)):7},(_,index)=>shiftDay(first,index));
  const today=calendarNow().slice(0,10);
  getCalendar('period').textContent=monthly ? germanMonth.format(utc(first))
    : germanDay.format(utc(first))+' – '+germanDay.format(utc(days.at(-1)));
  const grid=element('div',undefined,'timeline-grid');grid.style.setProperty('--days',days.length);
  const head=element('div',undefined,'timeline-row timeline-head');
  head.append(element('strong','Kalenderquelle','source-cell'));
  for(const day of days) head.append(bwMarkWeekStart(element('strong',monthly?String(Number(day.slice(8))):weekLabel.format(utc(day)),day===today?'is-today':''),day));
  grid.append(head);
  for(const source of sourceConfig) {
    const row=element('div',undefined,'timeline-row');
    const events=existingEvents(source);
    const visible=events.filter(event=>event.first.slice(0,10)<=days.at(-1) && event.lastDay>=first);
    const sourceButton=button(source.label,()=>limitToSource(source),'source-cell');
    sourceButton.setAttribute('aria-pressed',String(sourceSelection.size===1 && sourceSelection.has(source.table)));
    sourceButton.append(element('small',sourceData.get(source.table)?.error?'Abruf fehlgeschlagen':visible.length+' Termine'));
    row.append(sourceButton);
    const {bars,hidden}=placeEvents(visible,days);
    days.forEach((day,index)=>{
      const bg=element('div',undefined,'day-bg'+(day===today?' is-today':'')+([0,6].includes(utc(day).getUTCDay())?' weekend':''));
      bg.style.gridColumn=String(index+2);row.append(bg);
      if(hidden[index].length) {
        const more=button('+'+hidden[index].length,()=>showDay(day,visible.filter(event=>overlapsDay(event,day)),source.label),'more');
        more.setAttribute('aria-label',hidden[index].length+' weitere Termine am '+germanDay.format(utc(day)));
        more.style.gridColumn=String(index+2);more.style.gridRow='4';row.append(more);
      }
    });
    for(const {event,lane,first:start,last} of bars) {
      const bar=eventButton(event);
      bar.style.gridColumn=(start+2)+' / '+(last+3);bar.style.gridRow=String(lane+1);row.append(bar);
    }
    if(!visible.length) {
      const status=element('span',sourceData.get(source.table)?.error?'Tabellenzugriff prüfen.':'Keine Termine im Zeitraum.','muted source-note');
      status.style.gridColumn='2 / -1';row.append(status);
    }
    grid.append(row);
  }
  const container=getCalendar('timeline'),left=container.scrollLeft;
  container.replaceChildren(grid);container.scrollLeft=left;
}
function renderCalendarMonth() {
  const today=calendarNow().slice(0,10),month=monthAnchor.slice(0,7),first=monday(monthAnchor);
  getCalendar('month-label').textContent=germanMonth.format(utc(monthAnchor));
  const output=getCalendar('month');
  if(!sourceSelection.size) {output.replaceChildren(element('p','Keine Kalender ausgewählt.','empty'));return;}
  const calendar=element('div',undefined,'month-grid');
  const header=element('div',undefined,'month-week month-head');
  for(const label of ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag']) header.append(element('strong',label));
  calendar.append(header);
  const events=sourceConfig.filter(source=>sourceSelection.has(source.table)).flatMap(existingEvents);
  for(let offset=0;offset<42;offset+=7) {
    const days=Array.from({length:7},(_,index)=>shiftDay(first,offset+index));
    if(days[0].slice(0,7)>month) break;
    const activeDays=days.map(day=>day.slice(0,7)===month?day:'');
    const week=element('div',undefined,'month-week');
    const {bars,hidden}=placeEvents(events,activeDays);
    days.forEach((day,index)=>{
      const tile=element('div',undefined,'month-cell'+(!activeDays[index]?' out':'')+(day===today?' is-today':'')+(index>=5?' weekend':''));
      tile.style.gridColumn=String(index+1);tile.append(element('b',String(Number(day.slice(8)))));week.append(bwMarkWeekStart(tile,day));
      if(hidden[index].length) {
        const more=button('+'+hidden[index].length+' weitere',()=>showDay(day,events.filter(event=>overlapsDay(event,day))),'more');
        more.style.gridColumn=String(index+1);more.style.gridRow='5';week.append(more);
      }
    });
    for(const {event,lane,first:start,last} of bars) {
      const bar=eventButton(event);
      bar.style.gridColumn=(start+1)+' / '+(last+2);bar.style.gridRow=String(lane+2);week.append(bar);
    }
    calendar.append(week);
  }
  const left=output.scrollLeft;output.replaceChildren(calendar);output.scrollLeft=left;
}
function renderCalendarOverview() {
  for(const input of getCalendar('sources').querySelectorAll('input')) input.checked=sourceSelection.has(input.value);
  renderTimeline();renderCalendarMonth();
}
async function readCalendarTable(name) {
  const result=[];
  for(let start=0;;) {
    const {data}=await calendarSdk.listRows({tableName:name,start,limit:100});
    if(!Array.isArray(data?.results)) throw new Error('Unerwartete Tabellenantwort');
    result.push(...data.results);
    if(data.results.length<100) return result;
    start+=data.results.length;
  }
}
async function reloadCalendars() {
  if(loading) return;
  const message=getCalendar('connection');
  if(window.parent===window) {
    message.textContent='Öffne diese HTML-Seite in der Kalender-Base, um Termine zu laden.';
    return;
  }
  loading=true;getCalendar('refresh').disabled=true;message.className='';
  message.textContent='Kalender werden geladen …';
  try {
    if(!calendarSdk) {
      const sdk=new HTMLPageSDK();
      let timeout;
      try {
        await Promise.race([sdk.init(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('BwTable antwortet nicht.')),8000);})]);
        calendarSdk=sdk;
        void globalThis.bwCurrentUser?.(calendarSdk);
      } finally {clearTimeout(timeout);}
    }
    const [staff,...result]=await Promise.allSettled(['Personalübersicht',...sourceConfig.map(item=>item.table)].map(readCalendarTable));
    peopleById=new Map(staff.status==='fulfilled'?staff.value.map(row=>{
      const person=decodeRecord('Personalübersicht',row);
      return [row._id,[person.Vorname,person.Name].filter(Boolean).join(' ')];
    }):[]);
    const failed=[];
    let total=0,undated=0;
    result.forEach((answer,index)=>{
      const source=sourceConfig[index];
      if(answer.status==='rejected') {
        sourceData.set(source.table,{events:[],error:true});failed.push(source.label);return;
      }
      const events=answer.value.map(row=>makeCalendarEvent(source,decodeRecord(source.table,row))).filter(Boolean);
      sourceData.set(source.table,{events});
      total+=events.length;undated+=answer.value.length-events.length;
    });
    message.textContent=total+' Termine geladen'+(undated?' · '+undated+' ohne gültigen Zeitraum':'')
      +(failed.length?' · Abruf fehlgeschlagen: '+failed.join(', '):'');
    message.className=failed.length?'error':'muted';
    renderCalendarOverview();
  } catch(error) {if(!calendarSdk)globalThis.bwCurrentUserUnavailable?.();message.className='error';message.textContent=error.message || 'BwTable konnte nicht verbunden werden.';}
  finally {loading=false;getCalendar('refresh').disabled=false;}
}
function calendarNavigation() {
  const date=getCalendar('date');
  date.value=calendarNow().slice(0,10);
  function setDate(value) {
    if(!validDay(value)) return;
    date.value=value;monthAnchor=value.slice(0,7)+'-01';renderCalendarOverview();
  }
  for(const [id,offset] of [['previous',-1],['next',1]]) getCalendar(id).addEventListener('click',()=>{
    const picked=validDay(date.value)?date.value:calendarNow().slice(0,10);
    setDate(getCalendar('mode').value==='month'?shiftMonth(picked,offset):shiftDay(picked,offset*7));
  });
  getCalendar('today').addEventListener('click',()=>setDate(calendarNow().slice(0,10)));
  date.addEventListener('change',()=>setDate(date.value));
  getCalendar('mode').addEventListener('change',renderTimeline);
  getCalendar('search').addEventListener('input',renderCalendarOverview);
  getCalendar('cancelled').addEventListener('change',renderCalendarOverview);
  for(const [id,offset] of [['month-previous',-1],['month-next',1],['month-today',0]]) getCalendar(id).addEventListener('click',()=>{
    monthAnchor=offset?shiftMonth(monthAnchor,offset):calendarNow().slice(0,7)+'-01';
    renderCalendarMonth();
  });
  for(const source of sourceConfig) {
    const label=element('label',undefined,'key');setColor(label,source);
    const input=element('input');input.type='checkbox';input.value=source.table;input.checked=true;
    input.addEventListener('change',()=>{
      if(input.checked) sourceSelection.add(source.table);else sourceSelection.delete(source.table);
      renderCalendarOverview();
    });
    label.append(input,source.label);getCalendar('sources').append(label);
  }
  getCalendar('all-sources').addEventListener('click',()=>{
    for(const source of sourceConfig) sourceSelection.add(source.table);
    renderCalendarOverview();
  });
  getCalendar('refresh').addEventListener('click',reloadCalendars);
}
calendarNavigation();
renderCalendarOverview();
void reloadCalendars();
