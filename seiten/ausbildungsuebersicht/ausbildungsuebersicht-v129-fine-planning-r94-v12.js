'use strict';

schema.Unterricht.Dauer=['Fwy3',{}];
schema.Module.Beschreibung=['dgeN',{}];
Object.assign(schema.Ausbildungen,{Raum:['CD9w',{}],'2Kp Personal_Ausbilder':['Huv6',{}]});
schema.Feinplanung['Dauer geplant']=['60s8',{}];

const fineSelect=get('fine-booking'), fineOutput=get('fine-output'),fineSaveOutput=get('fine-save-output');
let fineDraft=null, fineWeek='', fineDragging='', fineDirty=false, fineCorrecting=false, fineShowWeekend=false;
const fineAccess=()=>internalView && approvalVisible && trainingPermission('feinplanung');
const fineDate=value=>Math.floor(Date.parse(value+'T00:00:00Z')/86400000);
const fineMonday=day=>advance(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
const fineTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const fineClock=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5));
const fineKey=(day,minute)=>minute===1440 ? advance(day,1)+' 00:00' : day+' '+fineTime(minute);
const fineStamp=value=>String(value ?? '').replace('T',' ').slice(0,16);
const fineIds=value=>[...new Set(ids(value))].sort();
const sameFineLinks=(a,b)=>fineIds(a).join()===fineIds(b).join();

const fineUndo=[],fineRedo=[];
let fineSlotItem='';
function clearFineHistory() {
  fineUndo.length=fineRedo.length=0;
  fineSlotItem='';
}
function fineSnapshot() {
  const {items,preferences}=fineDraft;
  return {items:items.map(item=>({...item})),preferences:{
    weeks:new Map(preferences.weeks),days:new Map(preferences.days),pins:new Map(preferences.pins),
    excluded:new Set(preferences.excluded),parts:[...(preferences.parts || [])],extras:[...(preferences.extras || [])],margins:[...fineMargins()]
  },dirty:fineDirty};
}
function recordFineChange() {
  fineUndo.push(fineSnapshot());
  if(fineUndo.length>40) fineUndo.shift();
  fineRedo.length=0;
}
function travelFineHistory(undo) {
  const from=undo ? fineUndo : fineRedo,to=undo ? fineRedo : fineUndo;
  if(!fineAccess() || busy || !fineDraft || !from.length) return;
  to.push(fineSnapshot());
  const {dirty,...snapshot}=from.pop();
  Object.assign(fineDraft,snapshot);
  fineDirty=dirty;fineSlotItem='';fineOutput.textContent='';
  if(!dirty) removeLocalFineDraft(fineDraft.booking);
  drawFineBoard();
}

function fineDuration(value) {
  if(typeof value==='string' && /^\d+:\d{2}$/.test(value)) return fineClock(value.padStart(5,'0'));
  const seconds=Number(value);
  return seconds>0 && Number.isFinite(seconds) ? Math.ceil(seconds/60) : 0;
}

function fineLessons(booking) {
  const find=qualificationLookup(rows('Unterricht'));
  const all=[...new Map(find(booking.Unterrichte).map(lesson=>[lesson._id,lesson])).values()];
  if(booking.Buchungsart==='Unterrichtsbuchung') return all;
  const booked=qualificationLookup(rows('Module'))(booking.Module);
  for(const module of booked) all.push(...find(module.Unterricht_Link));
  const moduleIds=new Set(booked.map(module=>module._id));
  for(const lesson of rows('Unterricht')) if(ids(lesson['BAZ Module']).some(id=>moduleIds.has(id))) all.push(lesson);
  return [...new Map(all.map(lesson=>[lesson._id,lesson])).values()];
}

function fineRange(booking) {
  const first=dateKey(booking.Beginn), last=dateKey(booking.Ende || booking.Beginn);
  return validDate(first) && validDate(last) && first<=last ? {first,last} : null;
}

function fineBookingRows() {
  return sorted(modules().filter(row=>['Neu','in Planung','Planung abgeschlossen'].includes(row.Status)
    && fineRange(row) && (row.Buchungsart==='Planung' || ids(row.Module).length || ids(row.Unterrichte).length)));
}

const fineDefaultHours=[7*60,15*60+30];
const fineFridayHours=[7*60,11*60];
const fineWeekendHours=[7*60,16*60];
const fineMargins=()=>fineDraft?.preferences.margins || [60,60];
const fineServiceWindow=day=>{
  const [start,end]=fineHours(day),[before,after]=fineMargins();
  return [Math.max(0,start-before),Math.min(1440,end+after)];
};
const finePreferencesKey=booking=>'training-fine-preferences:'+booking._id;
const goodFineHours=value=>Array.isArray(value) && value.length===2 && value.every(Number.isInteger)
  && value[0]>=0 && value[1]<=1440 && value[0]<value[1];

function finePreferences(booking) {
  const preferences={weeks:new Map(),days:new Map(),excluded:new Set(),pins:new Map(),parts:[],extras:[],repetitions:[],margins:[60,60]};
  try {
    const stored=JSON.parse(localStorage.getItem(finePreferencesKey(booking)) || '{}');
    if(Array.isArray(stored.margins) && stored.margins.length===2 &&
      stored.margins.every(value=>Number.isInteger(value) && value>=0 && value<=240)) preferences.margins=stored.margins;
    for(const [name,entries] of [['weeks',stored.weeks],['days',stored.days]]) {
      for(const [day,hours] of entries || []) if(typeof day==='string' && validDate(name==='weeks' ? day.replace(/:(thu|fri)$/,'') : day) && goodFineHours(hours)) preferences[name].set(day,hours);
    }
    for(const [id,pinned] of stored.pins || []) if(typeof id==='string' && typeof pinned==='boolean') preferences.pins.set(id,pinned);
    preferences.parts=(stored.parts || []).filter(item=>typeof item.id==='string' && (item.id.startsWith('part:') || item.manualId && item.id.startsWith('lesson:'))
      && typeof item.lesson==='string' && Number.isInteger(item.duration) && item.duration>0 && item.duration<=1440);
    preferences.extras=(stored.extras || []).filter(id=>typeof id==='string');
    preferences.repetitions=(stored.repetitions || []).filter(item=>item && typeof item.id==='string'
      && typeof item.lesson==='string' && typeof item.occurrence==='string'
      && Number.isInteger(item.duration) && item.duration>=0);
    for(const id of stored.excluded || []) if(typeof id==='string') preferences.excluded.add(id);
  } catch {}
  return preferences;
}

function saveFinePreferences(draft) {
  const {weeks,days,excluded,pins,extras,margins}=draft.preferences;
  const parts=draft.items.filter(item=>(item.id.startsWith('part:') || item.manualId) && !item.occurrence && !item.row && !item.day && !item.superseded)
    .map(item=>({id:item.id,lesson:item.lessonIds[0],duration:item.duration,manualId:item.manualId}));
  const repetitions=draft.items.filter(item=>item.occurrence && !item.row && !item.day && !item.superseded)
    .map(item=>({id:item.id,lesson:item.lessonIds[0],duration:item.duration,occurrence:item.occurrence,manualId:item.manualId}));
  for(const item of draft.items) if(item.row && typeof item.pinned==='boolean') pins.set(item.row._id,item.pinned);
  try {
    localStorage.setItem(finePreferencesKey(draft.booking),JSON.stringify({weeks:[...weeks],days:[...days],excluded:[...excluded],pins:[...pins],parts,extras,repetitions,margins}));
    return true;
  } catch {return false;}
}

function fineWeekHours(week,group) {
  return fineDraft.preferences.weeks.get(week+':'+group) || fineDraft.preferences.weeks.get(week)
    || (group==='fri' ? fineFridayHours : fineDefaultHours);
}

function fineHours(day) {
  const weekdays=new Date(day+'T00:00:00Z').getUTCDay();
  const week=fineMonday(day);
  const standard=weekdays===0 || weekdays===6 ? fineDraft.preferences.weeks.get(week) || fineWeekendHours
    : fineWeekHours(week,weekdays===5 ? 'fri' : 'thu');
  return fineDraft.preferences.days.get(day) || standard;
}

function fineHoursProblem(item,day,minutes,duration) {
  if(!item.lessonIds.length) return '';
  const [start,end]=fineServiceWindow(day);
  if(minutes<start || minutes>=end) return 'Unterricht muss zwischen '+fineTime(start)+' und '+fineTime(end)+' beginnen.';
  if(minutes+duration>end) return 'Ein Teil liegt nach dem Planungsschluss dieses Tages.';
  return '';
}

function fineCanExclude(item) {
  return !item.day && !(item.row && finished(item.row));
}

function fineExcluded(item) {
  return !!item.superseded || fineCanExclude(item) && fineDraft.preferences.excluded.has(item.id);
}

function setFineExclusion(items,exclude) {
  if(!fineAccess() || busy || !fineDraft || (fineDraft.booking.Status==='Planung abgeschlossen' && !fineCorrecting)) return;
  const selected=items.filter(item=>fineCanExclude(item) && fineExcluded(item)!==exclude);
  if(!selected.length) return;
  recordFineChange();
  const excluded=fineDraft.preferences.excluded;
  for(const item of selected) {
    if(exclude) excluded.add(item.id);
    else excluded.delete(item.id);
  }
  fineDirty=true;
  fineOutput.textContent=selected.length+' ungeplante Blöcke '+(exclude?'abgewählt.':'ausgewählt.');
  drawFineBoard();
}

function toggleFineExclusion(item) {
  setFineExclusion([item],!fineExcluded(item));
}

const fineOccurrenceMarker=/^\[Unterrichtswiederholung: ([0-9a-f-]{36})\]$/im;
const fineOccurrence=row=>String(row?.['Ergänzende Angaben'] ?? '').match(fineOccurrenceMarker)?.[1];
const fineManualMarker=/^\[Manuell geteilter Unterricht: ([0-9a-f-]{36})\]$/im;
const fineAutomaticMarker=/^\[Unterrichtsteile: ([0-9a-f-]{36})\]$/im;
const finePublicNotes=value=>String(value ?? '').split(/\r?\n/)
  .filter(line=>![fineOccurrenceMarker,fineManualMarker,fineAutomaticMarker].some(pattern=>pattern.test(line))).join('\n');

function readFineDraft(booking) {
  const people=fineIds(booking.Teilnehmer);
  const preferences=finePreferences(booking);
  const timeline=detailsFor(booking).filter(row=>!cancelled(row));
  const covered=new Set(timeline.filter(row=>!fineOccurrence(row)).flatMap(row=>ids(row.Unterrichte)));
  const linked=timeline.map(row=>{
    const start=fineStamp(row.Beginn), end=fineStamp(row.Ende || row.Ende_berechnet);
    const lessonIds=fineIds(row.Unterrichte);
    const clock=start.slice(11,16);
    const minutes=/^\d\d:\d\d$/.test(clock) ? fineClock(clock) : 0;
    const span=(fineDate(dateKey(end))-fineDate(dateKey(start)))*1440+fineClock(end.slice(11,16))-minutes;
    const material=lessonIds.map(id=>byRow('Unterricht',id)).filter(Boolean);
    const notes=String(row['Ergänzende Angaben'] ?? '');
    const manualId=notes.match(fineManualMarker)?.[1],automaticId=notes.match(fineAutomaticMarker)?.[1];
    return {id:row._id,row,lessonIds,occurrence:fineOccurrence(row),manualId,automaticId,title:row.Ausbildungsbezeichnung || material.map(qualificationLabel).join(' · ') || 'Termin',
      day:validDate(dateKey(start)) && clock ? dateKey(start) : '',minutes,duration:span>0 ? span
        : fineDuration(row['Dauer geplant']) || (material.length===1 ? fineDuration(material[0].Dauer) : 0),
      people:fineIds(row.Teilnehmer),externalParticipants:String(row['Teilnehmer extern'] ?? ''),pinned:preferences.pins.get(row._id),rooms:fineIds(row.Raum),teachers:fineIds(row.Ausbilder),wholeDay:String(row['Ergänzende Angaben'] ?? '').split('\n').includes('[Rahmendienstzeit]'),changed:false};
  });
  restoreFineSplitGroups(linked);
  const material=[...new Map([...fineLessons(booking),...preferences.extras.map(id=>byRow('Unterricht',id)).filter(Boolean)].map(row=>[row._id,row])).values()];
  const pendingParts=preferences.parts.filter(part=>(covered.has(part.lesson) || part.manualId) && material.some(lesson=>lesson._id===part.lesson))
    .map(part=>({id:part.id,manualId:part.manualId,lessonIds:[part.lesson],title:qualificationLabel(byRow('Unterricht',part.lesson)),
      day:'',minutes:480,duration:part.duration,people:[...people],changed:false}));
  const pool=material.filter(lesson=>!covered.has(lesson._id) && !pendingParts.some(part=>part.manualId && part.lessonIds[0]===lesson._id)).map(lesson=>({
    id:'lesson:'+lesson._id,lessonIds:[lesson._id],title:qualificationLabel(lesson),
    day:'',minutes:480,duration:fineDuration(lesson.Dauer),people:[...people],changed:false
  }));
  const pendingRepetitions=preferences.repetitions.flatMap(({id,lesson,duration,occurrence,manualId})=>{
    const row=byRow('Unterricht',lesson);
    return row ? [{id,lessonIds:[lesson],title:qualificationLabel(row),duration,occurrence,manualId,
      day:'',minutes:480,people:[...people],changed:false}] : [];
  });
  return {booking,items:[...linked,...pool,...pendingParts,...pendingRepetitions],preferences};
}

function resetFinePlanning() {
  clearFineHistory();fineLocalBase='';
  fineSaveOutput.textContent='';
  fineDraft=null;fineWeek='';fineDragging='';fineDirty=fineCorrecting=fineShowWeekend=false;
  updateFineNavigation();
  if(get('fine-tool-dialog').open) get('fine-tool-dialog').close();
  get('fine-tool-content').replaceChildren();
  fineSelect.replaceChildren();
  get('fine-board').replaceChildren();
  fineOutput.textContent='';
}

function renderFinePlanning() {
  if(!fineAccess()) return;
  const preferred=fineSelect.value;
  const bookings=fineBookingRows();
  fineSelect.replaceChildren(new Option('Buchung auswählen',''),...bookings.map(row=>new Option(
    eventName(row,false)+' · '+period(row)+' · '+row.Status,row._id)));
  fineSelect.value=bookings.some(row=>row._id===preferred) ? preferred : '';
  if(fineDraft && fineDraft.booking._id!==fineSelect.value && !busy) fineDraft=null;
  if(!fineDraft && fineSelect.value) {
    fineDraft=readFineDraft(byRow('Buchungen',fineSelect.value));
    fineLocalBase=fineFingerprint(fineDraft.booking);
    fineWeek=fineMonday(fineRange(fineDraft.booking).first);
  }
  drawFineBoard();
}

function fineProblem(item,day,minutes,duration,ignore=[]) {
  if(!fineDraft || !validDate(day) || !Number.isInteger(minutes) || !Number.isInteger(duration) || duration<1
    || minutes<0 || minutes+duration>1440) return 'Bitte gültige Uhrzeit und Dauer innerhalb eines Tages eintragen.';
  const {first,last}=fineRange(fineDraft.booking);
  if(!fineShowWeekend && !fineVisibleDays(fineMonday(day)).includes(day) && item.day!==day) return 'Bitte Wochenende anzeigen, um an diesem Tag zu planen.';
  if(day<first || day>last) return 'Der Termin liegt außerhalb des Buchungszeitraums.';
  if(fineExcluded(item)) return 'Dieser Unterricht ist für die Buchung ausgeblendet.';
  const outside=fineHoursProblem(item,day,minutes,duration);
  if(outside) return outside;
  if(fineDraft.items.some(other=>other!==item && !ignore.includes(other) && !fineExcluded(other) && other.day===day && minutes<other.minutes+other.duration && minutes+duration>other.minutes)) {
    return 'Der Termin überschneidet sich mit einem anderen Block.';
  }
  return '';
}

function fineNotice(text,state='info') {
  fineOutput.textContent=text;
  fineOutput.dataset.state=state;
}

function fineSaveNotice(text,state) {
  fineSaveOutput.textContent=text;
  fineSaveOutput.dataset.state=state;
}

const fineSplitSuffix=/ · Teil (\d+)\/(\d+)$/;
const fineTitle=item=>item.title.replace(fineSplitSuffix,'');
function fineDisplayTitle(item,includePart=true){
  if(!item.lessonIds.length)return includePart?item.title:fineTitle(item);
  const title=trainingLessonName({...item.row,Unterrichte:item.row?.Unterrichte || item.lessonIds,
    Ausbildungsbezeichnung:fineTitle(item)});
  return title+(includePart?(item.title.match(fineSplitSuffix)?.[0] || ''):'');
}
function restoreFineSplitGroups(items){
  const groups=new Map();
  for(const item of items){
    const match=item.title.match(fineSplitSuffix);
    if(!match || !item.day || !item.lessonIds.length)continue;
    const key=JSON.stringify([fineTitle(item),item.lessonIds,match[2],item.occurrence,item.manualId,item.automaticId]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({item,index:Number(match[1]),size:Number(match[2])});
  }
  for(const group of groups.values()){
    group.sort((a,b)=>a.index-b.index);
    if(group.length!==group[0].size || group.some(({index},offset)=>index!==offset+1))continue;
    for(const {item,index} of group)Object.assign(item,{splitId:group[0].item.id,splitIndex:index});
  }
}
function fineSplitMembers(item){
  if(!item.splitId)return [item];
  return fineDraft.items.filter(other=>other.splitId===item.splitId && !other.superseded)
    .sort((a,b)=>a.splitIndex-b.splitIndex);
}
function fineWholeDuration(item){
  return fineSplitMembers(item).reduce((total,part)=>total+part.duration,0);
}

function fineIsLunch(item) {
  return !item.lessonIds.length && /^mittagspause$/i.test(fineTitle(item).trim());
}

function fineLunchPlacement(item,day,minutes,duration){
  const parts=[{day,minutes,duration}];
  const overlaps=fineDraft.items.filter(other=>other!==item && !fineExcluded(other) && other.day===day &&
    other.minutes<minutes+duration && minutes<other.minutes+other.duration);
  if(!overlaps.length)return {parts,issue:fineProblem(item,day,minutes,duration)};
  const groups=new Map();
  for(const other of overlaps){
    const members=fineSplitMembers(other),anchor=members[0];
    if(fineIsLunch(other) || members.some(part=>!part.day || part.row && (finished(part.row) || ids(part.row.Ausbildungen).length))){
      return {parts:[],issue:'Die Mittagspause überschneidet sich mit einem festen Termin.'};
    }
    groups.set(anchor,members);
  }
  const ignored=[...groups.values()].flat();
  const issue=fineProblem(item,day,minutes,duration,ignored);
  if(issue)return {parts:[],issue};
  const original=fineDraft.items, moved=[];
  const pause={...item,...parts[0]};
  fineDraft.items=original.map(other=>other===item?pause:other).filter(other=>!ignored.includes(other));
  try {
    for(const [anchor,members] of [...groups].sort(([a],[b])=>a.day.localeCompare(b.day) || a.minutes-b.minutes)){
      const duration=members.reduce((total,part)=>total+part.duration,0);
      const projected={...anchor,splitId:null};
      const next=finePlacement(projected,anchor.day,anchor.minutes,duration,anchor.wholeDay);
      if(next.issue)return {parts:[],issue:fineDisplayTitle(anchor)+' · '+next.issue};
      moved.push({anchor,parts:next.parts});
      fineDraft.items.push(...next.parts.map(part=>({...projected,...part})));
    }
    return {parts,moved,issue:''};
  } finally {fineDraft.items=original;}
}

function fineDayParts(item,day,minutes,duration,limit){
  const parts=[];
  let remaining=duration;
  const pauses=fineDraft.items.filter(other=>other!==item && other.day===day && !fineExcluded(other)
    && fineIsLunch(other)).sort((a,b)=>a.minutes-b.minutes);
  for(const pause of pauses){
    if(pause.minutes>=limit || pause.minutes+pause.duration<=minutes)continue;
    if(pause.minutes>minutes){
      const length=Math.min(remaining,pause.minutes-minutes);
      parts.push({day,minutes,duration:length});remaining-=length;
    }
    minutes=Math.max(minutes,pause.minutes+pause.duration);
    if(!remaining || minutes>=limit)break;
  }
  const length=Math.min(remaining,limit-minutes);
  if(length>0){parts.push({day,minutes,duration:length});remaining-=length;}
  return {parts,remaining};
}

function finePlacement(item,day,minutes,duration,wholeDay=item.wholeDay,endMinute=null) {
  if(!validDate(day))
    return {issue:'Bitte ein gültiges Datum eintragen.',parts:[]};
  if(wholeDay){
    [minutes,endMinute]=fineHours(day);
    duration=endMinute-minutes;
  }
  if(!Number.isInteger(minutes) || minutes<0 || minutes>=1440 || !Number.isInteger(duration) || duration<1
    || endMinute!==null && (!Number.isInteger(endMinute) || endMinute<=minutes || endMinute>1440))
    return {issue:'Bitte gültige Uhrzeiten und eine positive Dauer eintragen.',parts:[]};
  if(fineIsLunch(item))return fineLunchPlacement(item,day,minutes,duration);
  const siblings=fineSplitMembers(item);
  if(siblings.some(part=>part.row && finished(part.row)))return {issue:'Ein Teil wurde bereits durchgeführt.',parts:[]};
  const parts=[],{first,last}=fineRange(fineDraft.booking);
  if(day<first || day>last) return {issue:'Der Termin liegt außerhalb des Buchungszeitraums.',parts:[]};
  if(!fineShowWeekend && !fineVisibleDays(fineMonday(day)).includes(day) && item.day!==day)
    return {issue:'Bitte Wochenende anzeigen, um an diesem Tag zu planen.',parts:[]};
  const startIssue=fineHoursProblem(item,day,minutes,1);
  if(startIssue)return {issue:startIssue,parts:[]};
  let remaining=duration;
  const firstDay=day;
  while(day<=last && remaining>0){
    const [opening,closing]=fineHours(day);
    const limit=endMinute ?? (item.lessonIds.length ? closing : item.day===day || !parts.length ? 1440 : fineServiceWindow(day)[1]);
    let daily=fineDayParts(item,day,minutes,remaining,limit);
    if(item.lessonIds.length && endMinute===null && day===firstDay && daily.remaining){
      if(minutes<opening)daily=fineDayParts(item,day,opening,remaining,closing);
      if(minutes>=closing){
        const sameDay=fineDayParts(item,day,minutes,remaining,fineServiceWindow(day)[1]);
        if(!sameDay.remaining)daily=sameDay;
      }
    }
    parts.push(...daily.parts);
    remaining=daily.remaining;
    if(!remaining || endMinute!==null)break;
    do {day=advance(day,1);} while(day<=last && !fineShowWeekend && !fineVisibleDays(fineMonday(day)).includes(day));
    minutes=fineHours(day)[0];
  }
  if(!parts.length)return {issue:'In diesem Zeitraum bleibt keine Zeit für den Block.',parts:[]};
  const invalid=parts.map(part=>fineProblem(item,part.day,part.minutes,part.duration,siblings)).find(Boolean);
  return {parts,issue:invalid || (endMinute===null && remaining?'Für den Rest gibt es im Buchungszeitraum keinen weiteren Planungstag.':'')};
}
function finePlace(id,day,minutes,duration,remember=true,placement) {
  const item=fineDraft?.items.find(value=>value.id===id);
  if(!fineAccess() || busy || !item || (fineDraft.booking.Status==='Planung abgeschlossen' && !fineCorrecting) || (item.row && finished(item.row))) return;
  const {issue,parts,moved}=placement ?? finePlacement(item,day,minutes,duration ?? fineWholeDuration(item));
  if(issue) {fineNotice(issue,'error');return;}
  if(remember) recordFineChange();
  fineSlotItem='';
  applyFineParts(item,parts);
  for(const entry of moved || [])applyFineParts(entry.anchor,entry.parts);
  fineDirty=true;fineNotice('Im Entwurf übernommen: '+fineDisplayTitle(item)+' · '+time(fineKey(parts[0].day,parts[0].minutes))+(fineCorrecting?'. Änderungen prüfen und bestätigen.':'. Zum Speichern in BwTable „Entwurf speichern“ wählen.'),'success');
  drawFineBoard();
}

function applyFineParts(item,parts) {
  const siblings=fineSplitMembers(item),anchor=siblings[0],splitId=item.splitId || anchor.id;
  const title=fineTitle(item);
  const archived=fineDraft.items.filter(part=>part.superseded && part.splitId===splitId);
  const automaticId=parts.length>1 ? item.automaticId || crypto.randomUUID() : null;
  for(const [index,part] of parts.entries()){
    let target=siblings[index] || archived.find(entry=>entry.splitIndex===index+1);
    if(!target){target={id:'part:'+crypto.randomUUID(),lessonIds:[...item.lessonIds],occurrence:item.occurrence,manualId:item.manualId};fineDraft.items.push(target);}
    if(target.superseded)target.superseded=false;
    if(target===item || !target.people){
      Object.assign(target,{people:item.people,externalParticipants:item.externalParticipants,rooms:item.rooms,teachers:item.teachers});
    }
    Object.assign(target,part,{wholeDay:item.wholeDay,automaticId,title:title+(parts.length>1?' · Teil '+(index+1)+'/'+parts.length:''),splitId,splitIndex:index+1,changed:true});
  }
  for(const spare of siblings.slice(parts.length)){
    if(spare.row)Object.assign(spare,{day:'',superseded:true,changed:true});
    else fineDraft.items=fineDraft.items.filter(entry=>entry!==spare);
  }
}

function fineButton(label,click) {
  const button=node('button',label);button.type='button';button.addEventListener('click',click);return button;
}

function fineHoursControls(first,last) {
  const panel=node('details',null,'card fine-hours-settings');
  panel.append(node('summary','Rahmendienstzeit'));
  panel.append(node('p','Unterricht, der über das Ende inklusive Nachlauf hinausgeht, wird am nächsten verfügbaren Tag fortgesetzt.','meta'));
  const form=node('form',null,'toolbar');
  const scope=node('select'), date=node('select'), start=node('input'), end=node('input');
  scope.append(new Option('Montag bis Donnerstag','thu'),new Option('Freitag','fri'),new Option('Einzelner Tag','day'));
  const dates=fineVisibleDays(fineWeek).filter(day=>day>=first && day<=last);
  if(!dates.length) scope.options[2].disabled=true;
  date.append(...dates.map(day=>new Option(time(day),day)));
  start.type=end.type='time';start.required=end.required=true;
  const attach=(caption,input)=>{const label=node('label',caption+' ');label.append(input);form.append(label);return label;};
  attach('Gültig für',scope);
  const dateLabel=attach('Tag',date);
  attach('Von',start);attach('Bis',end);
  const before=node('input'),after=node('input');
  for(const [input,index] of [[before,0],[after,1]]){
    input.type='number';input.min='0';input.max='240';input.step='1';input.required=true;
    input.value=String(fineMargins()[index]);
  }
  attach('Vorlauf (Min.)',before);attach('Nachlauf (Min.)',after);
  const apply=node('button','Dienstzeit übernehmen');apply.type='submit';
  const reset=fineButton('Tag auf Wochenzeit zurücksetzen',()=>{
    if(busy || !fineAccess()) return;
    recordFineChange();fineDraft.preferences.days.delete(date.value);fineDirty=true;drawFineBoard();
  });
  form.append(apply,reset);
  function fill() {
    const daily=scope.value==='day' && !!date.value;
    dateLabel.hidden=reset.hidden=!daily;
    const hours=daily ? fineHours(date.value) : fineWeekHours(fineWeek,scope.value);
    start.value=fineTime(hours[0]);end.value=fineTime(hours[1]);
  }
  scope.addEventListener('change',fill);date.addEventListener('change',fill);fill();
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!fineAccess() || busy) return;
    const hours=[fineClock(start.value),fineClock(end.value)];
    if(!start.value || !end.value || !goodFineHours(hours)) {
      fineOutput.textContent='Das Dienstzeitende muss nach dem Beginn liegen.';return;
    }
    const daily=scope.value==='day' && !!date.value;
    recordFineChange();
    fineDraft.preferences.margins=[Number(before.value),Number(after.value)];
    (daily ? fineDraft.preferences.days : fineDraft.preferences.weeks).set(daily ? date.value : fineWeek+':'+scope.value,hours);
    const invalid=fineDraft.items.filter(item=>item.day && !fineExcluded(item) && fineHoursProblem(item,item.day,item.minutes,item.duration)).length;
    fineDirty=true;
    fineOutput.textContent=invalid ? invalid+' Unterrichtsblöcke liegen außerhalb der neuen Dienstzeit. Bitte verschieben.' : 'Dienstzeit übernommen.';
    drawFineBoard();
  });
  panel.append(form);
  return panel;
}

function fineVisibleDays(week) {
  return Array.from({length:fineShowWeekend ? 7 : 5},(_,i)=>advance(week,i));
}

function fineGridRange(days,first,last) {
  const windows=days.filter(day=>day>=first && day<=last).map(fineHours);
  if(!windows.length) windows.push(fineDefaultHours);
  return [Math.max(0,Math.min(...windows.map(hours=>hours[0]))-fineMargins()[0]),
    Math.min(1440,Math.max(...windows.map(hours=>hours[1]))+fineMargins()[1])];
}

function fineDropMinute(y,rect,start,end) {
  const precise=start+(y-rect.top)/rect.height*(end-start);
  return Math.min(end-1,Math.max(start,Math.floor(precise/15)*15));
}

function chooseExtraFineLesson() {
  if(!fineAccess() || busy || !fineDraft || (fineDraft.booking.Status==='Planung abgeschlossen' && !fineCorrecting)) return;
  const draft=fineDraft,panel=openFineTool('Unterricht hinzufügen');
  const current=new Set(fineLessons(draft.booking).map(lesson=>lesson._id));
  const taken=new Set(draft.items.filter(item=>!item.superseded).flatMap(item=>item.lessonIds));
  const lessons=rows('Unterricht').filter(row=>row._id && (current.has(row._id) || !taken.has(row._id)))
    .sort((a,b)=>qualificationSort(qualificationLabel(a),qualificationLabel(b)));
  const search=node('input'), select=node('select');
  search.type='search';search.placeholder='Unterricht suchen';search.setAttribute('aria-label','Unterricht suchen');
  select.setAttribute('aria-label','Unterrichte auswählen');
  select.multiple=true;select.size=12;
  enableLessonClickSelection(select);
  const selected=new Set();
  const add=fineButton('Zum Vorrat hinzufügen',()=>{
    if(!fineAccess() || busy || fineDraft!==draft) return;
    const chosen=lessons.filter(lesson=>selected.has(lesson._id));
    if(!chosen.length) return;
    recordFineChange();
    for(const lesson of chosen) {
      const id=lesson._id;
      const occurrence=taken.has(id) ? crypto.randomUUID() : undefined;
      draft.items.push({id:occurrence ? 'repeat:'+occurrence : 'lesson:'+id,occurrence,
        lessonIds:[id],title:qualificationLabel(lesson),day:'',minutes:480,duration:fineDuration(lesson.Dauer),
        people:fineIds(draft.booking.Teilnehmer),changed:false});
      if(!current.has(id) && !draft.preferences.extras.includes(id)) draft.preferences.extras.push(id);
    }
    fineDirty=true;
    get('fine-tool-dialog').close();drawFineBoard();
  });
  const counter=node('p',null,'meta');
  const status=()=>{
    add.disabled=!selected.size;
    counter.textContent=selected.size+' ausgewählt';
  };
  const render=()=>{
    const query=qualificationText(search.value);
    const ownGroups=groupedLessonOptions(lessons.filter(lesson=>current.has(lesson._id)),selected,query);
    for(const group of ownGroups) group.label='Aktuelle Buchung · '+group.label;
    select.replaceChildren(...ownGroups,...groupedLessonOptions(lessons.filter(lesson=>!current.has(lesson._id)),selected,query));
    status();
  };
  search.addEventListener('input',render);
  select.addEventListener('change',()=>{
    for(const option of select.options) {
      if(option.selected) selected.add(option.value);
      else selected.delete(option.value);
    }
    status();
  });
  panel.append(search,select,counter,add);render();
}

function fineModuleDescriptions(booking) {
  const findModule=qualificationLookup(rows('Module'));
  let modules=findModule(booking.Module);
  if(!modules.length) {
    const direct=new Set(fineIds(booking.Unterrichte));
    const chosen=rows('Unterricht').filter(row=>direct.has(row._id));
    const findLesson=qualificationLookup(rows('Unterricht'));
    modules=[...chosen.flatMap(lesson=>findModule(lesson['BAZ Module'])),
      ...rows('Module').filter(module=>findLesson(module.Unterricht_Link).some(lesson=>direct.has(lesson._id)))];
  }
  return [...new Map(modules.map(module=>[module._id,module])).values()].map(module=>{
    const value=module.Beschreibung;
    return {title:qualificationLabel(module),text:(typeof value==='string' ? value : value?.text || value?.preview)?.trim() || 'Keine Beschreibung hinterlegt.'};
  });
}

function clearFineDropPreview() {
  const board=get('fine-board');
  const tooltip=board.querySelector('.fine-drag-tooltip');
  if(tooltip) tooltip.hidden=true;
  for(const ghost of board.querySelectorAll('.fine-drop-preview')) ghost.hidden=true;
}

function fineResourceText(rooms,teachers,{short=false,labels=true}={}){
  const room=distinct(items(rooms).map(link=>{
    const row=byRow('Räume',idOf(link));
    if(!row)return typeof link==='object'?display(link):'';
    const name=row['Eindeutiger Name der Ressource'];
    const number=row.RaumNr;
    return short?(number || name):distinct([number,name]).join(' · ');
  })).join(', ');
  const instructor=distinct(items(teachers).map(link=>{
    const person=byRow('2Kp Personal',idOf(link));
    if(!person)return typeof link==='object'?display(link):'';
    return short?(person.Name || personName(person)):personName(person);
  })).join(', ');
  return [room && (labels?'Raum: ':'')+room,instructor && (labels?'Ausbilder: ':'')+instructor].filter(Boolean);
}

function openFineBlock(item) {
  if(!fineAccess() || busy || !fineDraft || fineExcluded(item)) return;
  const {first,last}=fineRange(fineDraft.booking);
  const editable=!(item.row && finished(item.row))
    && (fineDraft.booking.Status!=='Planung abgeschlossen' || fineCorrecting);
  const panel=openFineTool(fineDisplayTitle(item));
  if(item.row){
    appendTrainingEditor(panel,item.row.Bearbeiter);
    panel.append(trainingAttachments('Feinplanung',item.row));
  }
  if(editable){
    for(const text of fineResourceText(item.rooms,item.teachers))panel.append(node('p',text));
    panel.append(fineEditor(item,first,last));
  }
  else {
    const names=values=>(values || []).map(id=>byRow('2Kp Personal',id)).filter(Boolean).map(personName).join(', ') || '—';
    for(const text of [
      item.day ? time(fineKey(item.day,item.minutes))+' – '+time(fineKey(item.day,item.minutes+item.duration)) : 'Ohne Termin',
      'Teilnehmer: '+names(item.people),'Räume: '+(labels(item.rooms,'Räume','Eindeutiger Name der Ressource').join(', ') || '—'),
      'Ausbilder: '+names(item.teachers)
    ]) panel.append(node('p',text));
  }
}

function openFineSlot(day,minute) {
  if(!fineAccess() || busy || !fineDraft || (fineDraft.booking.Status==='Planung abgeschlossen' && !fineCorrecting)) return;
  const panel=openFineTool(time(day)+' · '+fineTime(minute)+' Uhr');
  const available=fineDraft.items.filter(item=>!item.day && !fineExcluded(item)
    && !finePlacement(item,day,minute,item.duration || 1).issue);
  if(!available.length) panel.append(node('p','Für diese Startzeit ist kein ungeplanter Block verfügbar.'));
  const actions=node('div',null,'fine-slot-options');
  for(const item of available) actions.append(fineButton(fineDisplayTitle(item)+(item.duration ? ' · '+item.duration+' Min.' : ' · Dauer festlegen'),()=>{
    if(!fineAccess() || busy || item.day || !fineDraft?.items.includes(item)) return;
    if(!item.duration) {
      item.suggestedDay=day;item.minutes=minute;openFineBlock(item);return;
    }
    if(finePlacement(item,day,minute,item.duration).issue) return;
    get('fine-tool-dialog').close();
    finePlace(item.id,day,minute);
  }));
  if(available.length) panel.append(actions);
}

function canReturnFineToPool(item){
  if(!item?.day || !fineDraft || (fineDraft.booking.Status==='Planung abgeschlossen' && !fineCorrecting))return false;
  if(fineCorrecting && !item.lessonIds.length)return false;
  return !fineSplitMembers(item).some(part=>part.row && (finished(part.row)
    || (!fineCorrecting && ids(part.row.Ausbildungen).length)));
}

function returnFineToPool(item) {
  if(!fineAccess() || busy || !canReturnFineToPool(item))return false;
  const members=fineSplitMembers(item);
  recordFineChange();
  const anchor=members.find(part=>part.row) || item;
  const duration=members.reduce((total,part)=>total+part.duration,0);
  Object.assign(anchor,{title:fineTitle(anchor),duration,day:'',suggestedDay:'',changed:!!anchor.row,
    splitId:null,splitIndex:null,automaticId:null,wholeDay:false});
  for(const part of members.filter(part=>part!==anchor)){
    if(part.row)Object.assign(part,{day:'',superseded:true,changed:true});
    else fineDraft.items=fineDraft.items.filter(other=>other!==part);
  }
  fineDirty=true;
  fineNotice(fineCorrecting?'Unterricht im Vorrat. Änderungen prüfen und bestätigen.':'Block zurück im Vorrat.','success');
  drawFineBoard();
  return true;
  return true;
}

function fineNavigationBookingId(){
  const id=fineDraft?.booking._id;
  return id && fineSelect.value===id && fineAccess() && examAccess() ? id : '';
}
function updateFineNavigation(){
  const disabled=!fineNavigationBookingId();
  get('fine-to-exams').disabled=disabled;
  get('fine-to-completion').disabled=disabled;
  const people=get('fine-edit-participants');
  const permitted=trainingPermission('feinplanung-teilnehmer');
  people.disabled=!fineDraft || !fineAccess() || !permitted;
  people.title=permitted?'':'Freigabe für Teilnehmerpflege in der Feinplanung fehlt.';
}
function drawFineBoard() {
  const board=get('fine-board');

  updateFineNavigation();
  const priorScroll=board.querySelector('.fine-scroll')?.scrollTop;
  const showHours=board.querySelector('.fine-hours-settings')?.open;
  const showWarnings=board.querySelector('.fine-conflicts')?.open;
  const previousDescription=board.querySelector('.fine-descriptions');
  board.replaceChildren();
  if(!fineDraft) {
    board.append(node('p',tables.Feinplanung ? 'Wähle eine Buchung für die Feinplanung.' : 'Feinplanungsdaten werden geladen oder sind nicht verfügbar.','meta'));
    return;
  }
  const {booking}=fineDraft,items=fineDraft.items.filter(item=>!item.superseded), {first,last}=fineRange(booking);
  if(fineDirty) writeLocalFineDraft();
  const changeTools=fineChangeTools();
  const closed=booking.Status==='Planung abgeschlossen';
  const readOnly=closed && !fineCorrecting;
  const warnings=fineWarnings(items);
  const header=node('div',null,'toolbar fine-toolbar');
  const moveWeek=step=>{fineWeek=advance(fineWeek,7*step);drawFineBoard();};
  const previous=fineButton('‹ Vorige Woche',()=>moveWeek(-1));
  const next=fineButton('Nächste Woche ›',()=>moveWeek(1));
  previous.disabled=fineWeek<=fineMonday(first);
  next.disabled=fineWeek>=fineMonday(last);
  const weekend=node('input');weekend.type='checkbox';weekend.checked=fineShowWeekend;
  const weekendLabel=node('label');weekendLabel.append(weekend,' Wochenende anzeigen');
  weekend.addEventListener('change',()=>{fineShowWeekend=weekend.checked;drawFineBoard();});
  header.append(previous,node('strong',time(fineWeek)+' – '+time(advance(fineWeek,fineShowWeekend ? 6 : 4))),next,weekendLabel);
  appendTrainingEditor(header,booking.Bearbeiter,'small');
  board.append(header,fineTools(closed),fineWarningPanel(warnings,showWarnings));
  const restore=fineRestorePanel();if(restore) board.append(restore);
  if(!closed || fineCorrecting) board.append(changeTools.bar);
  if(!readOnly) {const settings=fineHoursControls(first,last);settings.open=!!showHours;board.append(settings);}
  const pool=node('div',null,'fine-pool');
  if(!readOnly) {
    pool.addEventListener('dragover',event=>{
      if(canReturnFineToPool(items.find(item=>item.id===fineDragging))) {event.preventDefault();event.dataTransfer.dropEffect='move';}
    });
    pool.addEventListener('drop',event=>{
      event.preventDefault();
      const item=items.find(item=>item.id===fineDragging);
      fineDragging='';clearFineDropPreview();returnFineToPool(item);
    });
  }
  for(const item of items.filter(item=>!item.day)) {
    const excluded=fineExcluded(item);
    const canExclude=(!closed || fineCorrecting && item.lessonIds.length) && fineCanExclude(item);
    const edit=()=>{if((!closed || fineCorrecting) && !excluded) openFineBlock(item);};
    const card=fineButton('',event=>{
      if(canExclude && !event?.shiftKey) toggleFineExclusion(item);
      else edit();
    });
    card.className='fine-pool-card'+(!item.lessonIds.length && /^mittagspause$/i.test(item.title.trim()) ? ' fine-lunch' : '')+(excluded?' fine-excluded':'');
    const change=fineChangeType(item);
    if(change) card.dataset.change=change;
    else if(fineOnlyChanges) card.classList.add('fine-muted');
    card.title=fineDisplayTitle(item)+(item.occurrence?' · Wiederholung':'');
    card.setAttribute('aria-label',card.title);
    if(canExclude) card.setAttribute('aria-pressed',String(excluded));
    if(canExclude) card.addEventListener('contextmenu',event=>{event.preventDefault();edit();});
    card.append(node('span',card.title,'fine-short-title'),node('small',(item.duration ? item.duration+' Min.' : 'Dauer fehlt')+(change ? ' · '+fineChangeLabels[change] : '')));
    fineDrag(card,item,readOnly || excluded);
    pool.append(card);
  }
  board.append(node('h3','Ungeplante Unterrichte und Blöcke'));
  const unplanned=items.filter(fineCanExclude);
  if(!closed && unplanned.length) {
    const actions=node('div',null,'toolbar');
    const include=fineButton('Alle ungeplanten auswählen',()=>setFineExclusion(unplanned,false));
    const exclude=fineButton('Alle ungeplanten abwählen',()=>setFineExclusion(unplanned,true));
    include.disabled=!unplanned.some(fineExcluded);
    exclude.disabled=!unplanned.some(item=>!fineExcluded(item));
    actions.append(include,exclude);board.append(actions);
  }
  board.append(pool);
  if(!readOnly && pool.children.length) board.append(node('p','Ziehen zum Einplanen oder zurück in den Vorrat · Umschalt+Klick zum Bearbeiten','meta'));
  if(!pool.children.length) pool.append(node('p',readOnly ? 'Alle Blöcke sind eingeplant.' : 'Blöcke zum Lösen hierher ziehen.','meta'));
  if(!readOnly) {
    const actions=node('div',null,'toolbar');
    for(const [label,duration] of [['Mittagspause',45],['Sonstiger Block',30]]) actions.append(fineButton(label+' hinzufügen',()=>{
      const id='block:'+crypto.randomUUID();
      recordFineChange();
      const item={id,lessonIds:[],title:label,duration,people:booking.Buchungsart==='Planung' && label!=='Mittagspause'?fineIds(booking.Teilnehmer):[],day:'',minutes:720,changed:false};
      fineDraft.items.push(item);
      fineDirty=true;drawFineBoard();
      if(label!=='Mittagspause') openFineBlock(item);
    }));
    actions.append(fineButton('Unterricht hinzufügen',chooseExtraFineLesson));
    board.append(actions);
  }
  board.append(trainingAttachments('Buchungen',booking));
  const descriptions=fineModuleDescriptions(booking);
  if(descriptions.length) {
    const panel=node('details',null,'card fine-descriptions');
    panel.dataset.booking=booking._id;
    panel.open=previousDescription?.dataset.booking===booking._id && !!previousDescription.open;
    panel.append(node('summary',descriptions.length===1 ? 'Modulbeschreibung' : 'Modulbeschreibungen'));
    for(const {title,text} of descriptions) panel.append(node('h4',title),node('p',text,'fine-description-text'));
    board.append(panel);
  }
  const scroll=node('div',null,'fine-scroll');
  const grid=node('div',null,'fine-week');
  grid.append(node('div','Uhrzeit','fine-day-head'));
  const days=fineVisibleDays(fineWeek);
  if(!fineShowWeekend && !days.some(day=>day>=first && day<=last)) {
    board.append(node('p','Die Buchung liegt in dieser Woche am Wochenende. Aktiviere die Wochenendansicht zum Planen.','meta'));
  }
  const [start,end]=fineGridRange(days,first,last);
  const span=end-start;
  const pct=minute=>(minute-start)/span*100+'%';
  grid.style.setProperty('--fine-days',days.length);
  grid.style.setProperty('--fine-height',span/60*78+'px');
  grid.style.setProperty('--fine-hour-step','78px');
  grid.style.setProperty('--fine-hour-offset',-(start%60)*78/60+'px');
  const tooltip=node('output',null,'fine-drag-tooltip');tooltip.hidden=true;board.append(tooltip);
  const weekdays=['Mo','Di','Mi','Do','Fr','Sa','So'];
  days.forEach((day,i)=>grid.append(bwMarkWeekStart(node('div',weekdays[i]+' · '+time(day),'fine-day-head'),day)));
  const hours=node('div',null,'fine-hours');
  for(let minute=Math.ceil(start/15)*15;minute<end;minute+=15) {
    const hour=minute%60===0;
    const tick=node('div',hour ? fineTime(minute) : '',hour?'fine-hour-tick':'fine-quarter-tick');
    tick.style.setProperty('top',pct(minute));hours.append(tick);
  }
  grid.append(hours);
  for(const day of days) {
    const outside=day<first || day>last;
    const column=node('div',null,outside?'fine-day fine-outside':'fine-day');
    const [opening,closing]=fineHours(day);
    column.style.setProperty('--fine-open',pct(opening));
    column.style.setProperty('--fine-close',pct(closing));
    if(!outside && !readOnly) {
      const ghost=node('div',null,'fine-drop-preview');ghost.hidden=true;column.append(ghost);
      const minuteAt=event=>fineDropMinute(event.clientY,column.getBoundingClientRect(),start,end);
      if(!closed || fineCorrecting) column.addEventListener('click',event=>{if(!event.target.closest('button')) openFineSlot(day,minuteAt(event));});
      column.addEventListener('dragover',event=>{
        const item=items.find(value=>value.id===fineDragging);
        if(!item) return;
        event.preventDefault();
        const minute=minuteAt(event);
        const {issue,parts}=item.duration ? finePlacement(item,day,minute,fineWholeDuration(item)) : {issue:'',parts:[]};
        event.dataTransfer.dropEffect=issue ? 'none' : 'move';
        ghost.style.setProperty('top',pct(parts[0]?.day===day?parts[0].minutes:minute));
        ghost.style.setProperty('height',Math.min(parts[0]?.duration || item.duration || 15,end-minute)/span*100+'%');
        ghost.classList.toggle('fine-drop-invalid',!!issue);
        ghost.hidden=false;
        const corner=ghost.getBoundingClientRect();
        tooltip.textContent=fineTime(minute)+' Uhr'+(issue ? ' · nicht verfügbar' : parts.length>1?' · '+parts.length+' Teile':'');
        tooltip.hidden=false;
        const width=tooltip.getBoundingClientRect().width;
        tooltip.style.setProperty('left',Math.max(0,Math.min(corner.right-width,window.innerWidth-width-4))+'px');
        tooltip.style.setProperty('top',Math.max(4,corner.top-24)+'px');
      });
      column.addEventListener('dragleave',event=>{if(!column.contains(event.relatedTarget)) {ghost.hidden=true;tooltip.hidden=true;}});
      column.addEventListener('drop',event=>{
        event.preventDefault();
        const item=items.find(value=>value.id===fineDragging),minute=minuteAt(event);
        fineDragging='';clearFineDropPreview();
        if(!item) return;
        if(!item.duration) {
          item.suggestedDay=day;item.minutes=minute;openFineBlock(item);return;
        }
        finePlace(item.id,day,minute);
      });
    }
    for(const item of items.filter(item=>item.day===day && !fineExcluded(item) && item.minutes<end && item.minutes+item.duration>start)) {
      const block=fineButton('',()=>openFineBlock(item));
      const blockTitle=fineDisplayTitle(item,false)+(item.occurrence?' · Wiederholung':'');
      block.append(node('span',blockTitle,'fine-block-title'));
      block.className=item.lessonIds.length ? 'fine-block' : 'fine-block fine-break';
      const split=item.title.match(/ · (Teil \d+\/\d+)$/);
      if(!readOnly && fineHoursProblem(item,item.day,item.minutes,item.duration)) block.className+=' fine-invalid';
      block.dataset.fineItem=item.id;
      const change=fineChangeType(item);
      if(change) block.dataset.change=change;
      else if(fineOnlyChanges) block.classList.add('fine-muted');
      block.style.setProperty('top',pct(Math.max(item.minutes,start)));
      const visibleMinutes=Math.min(item.minutes+item.duration,end)-Math.max(item.minutes,start);
      block.style.setProperty('height',visibleMinutes/span*100+'%');
      if(warnings.has(item.id)) block.className+=' fine-warning';
      const tiny=visibleMinutes<24;
      if(visibleMinutes<55)block.classList.add('fine-compact');
      if(visibleMinutes<37)block.classList.add('fine-short');
      if(tiny)block.classList.add('fine-tiny');
      const resources=fineResourceText(item.rooms,item.teachers);
      const timeLabel=fineTime(item.minutes)+' · '+item.duration+' Min.'+(finePinned(item) ? ' · fixiert' : '');
      const details=[change && fineChangeLabels[change],blockTitle,split?.[1],timeLabel,item.people.length+' Teilnehmer',...resources].filter(Boolean);
      block.title=details.join('\n');
      block.setAttribute('aria-label',details.join(' · '));
      const meta=node('span',null,'fine-block-meta');
      meta.append(node('span',timeLabel));
      if(split)meta.append(node('span',split[1],'fine-split-tag'));
      block.append(meta);
      if(resources.length){
        const footer=node('span',null,'fine-block-resources');
        for(const text of fineResourceText(item.rooms,item.teachers,{short:true,labels:!tiny})){
          footer.append(node('span',text));
        }
        block.append(footer);
      }
      fineDrag(block,item,readOnly || finished(item.row || {}));column.append(block);
    }
    const slotItem=!closed && items.find(item=>item.id===fineSlotItem && !item.day && !fineExcluded(item));
    if(slotItem && !outside) {
      for(const slot of fineFreeStarts(slotItem,day,start,end)) {
        const marker=fineButton(fineTime(slot),event=>{
          event?.stopPropagation?.();finePlace(slotItem.id,day,slot);
        });
        marker.className='fine-free-slot';
        marker.title=slotItem.title+' · '+time(fineKey(day,slot));
        marker.style.setProperty('top',pct(slot));
        column.append(marker);
      }
    }
    finePreviousBlocks(column,items,day,start,end,pct);
    grid.append(column);
  }
  scroll.append(grid);board.append(scroll);scroll.scrollTop=priorScroll ?? 0;
  const footer=node('div',null,'toolbar');
  if(fineCorrecting) {
    const review=fineButton('Änderungen prüfen',previewFineCorrection);
    review.disabled=!fineCorrectionHasChanges();
    footer.append(review,
      fineButton('Korrektur verwerfen',()=>{removeLocalFineDraft(booking);clearFineHistory();fineCorrecting=fineDirty=false;fineDraft=readFineDraft(booking);drawFineBoard();}));
  }
  else if(readOnly) footer.append(...(booking.Buchungsart==='Planung'?[]:[fineButton('In Ausbildungen übertragen',()=>saveFinePlanning('export'))]),
    fineButton('Termin korrigieren',()=>{fineCorrecting=true;drawFineBoard();}),
    fineButton('Unterrichtsplan anhängen / aktualisieren',attachFineHandout));
  else footer.append(fineButton('Entwurf speichern',()=>saveFinePlanning('draft')),
    fineButton('Planung abschließen',()=>saveFinePlanning('finish')));
  if(!readOnly && items.some(item=>item.day && item.lessonIds.length && !fineExcluded(item)))
    footer.append(fineButton('Räume und Ausbilder zuweisen',assignFineResources));
  if(changeTools.summary) footer.append(node('span',changeTools.summary,'fine-change-summary'));
  footer.append(fineSaveOutput);
  board.append(footer);
}

function fineDrag(element,item,readOnly) {
  if(readOnly) return;
  element.draggable=true;
  element.addEventListener('dragstart',event=>{
    if(busy) {event.preventDefault();return;}
    fineDragging=item.id;
    event.dataTransfer.setData('text/plain',item.id);
    event.dataTransfer.effectAllowed='move';
  });
  element.addEventListener('dragend',()=>{fineDragging='';clearFineDropPreview();});
}

function duplicateFineLesson(item){
  if(!fineAccess() || busy || !item.lessonIds.length) return;
  const occurrence=crypto.randomUUID();
  recordFineChange();
  fineDraft.items.push({...item,id:'repeat:'+occurrence,occurrence,title:fineTitle(item),
    lessonIds:[...item.lessonIds],people:[...item.people],rooms:[...(item.rooms || [])],teachers:[...(item.teachers || [])],
    row:null,writeId:null,day:'',suggestedDay:'',duration:fineWholeDuration(item),wholeDay:false,changed:false,
    pinned:false,superseded:false,splitId:null,splitIndex:null,manualId:null,automaticId:null});
  fineDirty=true;
  get('fine-tool-dialog').close();
  fineNotice('Ausbildung dupliziert und in den Vorrat gelegt.','success');
  drawFineBoard();
}

function fineMergeMembers(item){
  if(!item.manualId)return fineSplitMembers(item);
  return fineDraft.items.filter(other=>other.manualId===item.manualId && !other.superseded);
}

function mergeFineLessons(item){
  if(!fineAccess() || busy || fineDraft.booking.Status==='Planung abgeschlossen')return;
  const members=fineMergeMembers(item);
  if(members.length<2 || members.some(part=>part.row && (finished(part.row) || ids(part.row.Ausbildungen).length))){
    fineNotice('Diese Teile können wegen verknüpfter oder abgeschlossener Termine nicht zusammengeführt werden.','error');
    return;
  }
  const dated=members.filter(part=>part.day).sort((a,b)=>a.day.localeCompare(b.day) || a.minutes-b.minutes);
  const position=dated[0];
  const anchor=dated.find(part=>part.row) || members.find(part=>part.row) || position || members[0];
  const duration=members.reduce((total,part)=>total+part.duration,0);
  const fits=position && !fineProblem(anchor,position.day,position.minutes,duration,members);
  recordFineChange();
  Object.assign(anchor,{
    title:fineTitle(anchor),duration,day:fits?position.day:'',minutes:position?.minutes ?? anchor.minutes,
    people:[...new Set(members.flatMap(part=>part.people))],
    rooms:[...new Set(members.flatMap(part=>part.rooms || []))],
    teachers:[...new Set(members.flatMap(part=>part.teachers || []))],
    changed:!!anchor.row || !!fits,splitId:null,splitIndex:null,manualId:null,automaticId:null,wholeDay:false
  });
  fineDraft.preferences.excluded.delete(anchor.id);
  for(const part of members.filter(part=>part!==anchor)){
    if(part.row)Object.assign(part,{day:'',superseded:true,changed:true});
    else fineDraft.items=fineDraft.items.filter(other=>other!==part);
  }
  fineDirty=true;
  get('fine-tool-dialog').close();
  fineNotice(fits?'Unterrichtsteile zusammengeführt.':'Unterrichtsteile zusammengeführt und in den Vorrat gelegt.','success');
  drawFineBoard();
}

function fineEditor(item,first,last) {
  const editor=node('form',null,'card fine-editor');
  const title=node('input'), day=node('input'), clock=node('input'), length=node('input');
  title.value=fineTitle(item);title.required=true;
  day.type='date';day.min=first;day.max=last;day.value=item.day || item.suggestedDay || (fineWeek<first ? first : fineWeek);day.required=true;
  clock.type='time';clock.value=fineTime(item.minutes);clock.required=true;
  length.type='number';length.min='1';length.max='1440';length.value=fineWholeDuration(item) || '';length.required=true;
  const fields=node('div',null,'toolbar');
  const appendField=(container,label,input)=>{const field=node('label',label+' ');field.append(input);container.append(field);};
  if(!item.lessonIds.length)appendField(fields,'Bezeichnung',title);
  appendField(fields,'Tag',day);appendField(fields,'Beginn',clock);appendField(fields,'Gesamtdauer in Minuten',length);
  const freeBlock=!item.lessonIds.length && fineTitle(item)!=='Mittagspause';
  const endClock=node('input'),wholeDay=node('input');
  const flexibleTime=!fineIsLunch(item);
  if(flexibleTime){
    endClock.type='time';wholeDay.type='checkbox';wholeDay.checked=!!item.wholeDay;
    appendField(fields,'Endzeit (optional)',endClock);appendField(fields,'Ganzer Tag',wholeDay);
    const updateTime=()=>{
      const active=wholeDay.checked && validDate(day.value);
      clock.readOnly=length.readOnly=active;endClock.disabled=active;
      if(active){const [start,end]=fineHours(day.value);clock.value=fineTime(start);length.value=end-start;return;}
      if(endClock.value && clock.value)length.value=fineClock(endClock.value)-fineClock(clock.value);
    };
    for(const input of [day,clock,endClock,wholeDay])input.addEventListener('input',updateTime);
    length.addEventListener('input',()=>{if(!wholeDay.checked)endClock.value='';});
    updateTime();
  }
  editor.append(fields);

  const endMinute=()=>endClock.value ? fineClock(endClock.value) : null;
  const placement=()=>finePlacement(item,day.value,fineClock(clock.value),Number(length.value),wholeDay.checked,endMinute());
  if(flexibleTime){
    const preview=node('output',null,'meta');
    preview.setAttribute('aria-live','polite');editor.append(preview);
    const update=()=>{
      if(!day.value || !clock.value || !length.value){preview.textContent='';return;}
      const {parts,issue}=placement();
      preview.textContent=issue || parts.map(part=>time(part.day)+' · '+fineTime(part.minutes)+'–'+fineTime(part.minutes+part.duration)+' · '+part.duration+' Min.').join(' / ');
    };
    for(const input of [day,clock,length,endClock,wholeDay])input.addEventListener('input',update);
    update();
  }
  const editDetails=!fineCorrecting || !item.row;
  const participantsEditable=trainingPermission('feinplanung-teilnehmer');
  const selected=new Set(item.people);
  let externalField;
  if((item.lessonIds.length || freeBlock) && (editDetails || participantsEditable)) {
    const list=node('details',null,'fine-people');
    const summary=node('summary');
    const existing=node('div',null,'fine-participant-search');
    const candidateIds=[...new Set([...fineIds(fineDraft.booking.Teilnehmer),...fineIds(item.row?.Teilnehmer),...item.people])];
    const draw=()=>{
      summary.textContent='Teilnehmer · '+selected.size+' ausgewählt';
      existing.replaceChildren();
      for(const id of new Set([...candidateIds,...selected])) {
        const input=node('input');input.type='checkbox';input.checked=selected.has(id);
        input.disabled=!participantsEditable && fineIds(item.row?.Teilnehmer).includes(id);
        input.addEventListener('change',()=>{
          if(input.checked)selected.add(id);else selected.delete(id);
          summary.textContent='Teilnehmer · '+selected.size+' ausgewählt';
        });
        const person=byRow('2Kp Personal',id);
        appendField(existing,person ? personName(person) : id,input);
      }
    };
    list.append(summary);
    if(item.row && participantsEditable)list.append(node('p','Abgewählte Teilnehmer werden aus diesem Unterricht entfernt. Ihre verknüpften persönlichen Termine werden storniert.','meta'));
    if(freeBlock && (editDetails || participantsEditable))list.append(fineButton('Alle Teilnehmer auswählen',()=>{
      for(const id of candidateIds)selected.add(id);
      draw();
    }));
    list.append(existing);
    if(participantsEditable){
      const label=node('label','Interne Teilnehmer suchen','fine-text-field'), search=node('input');
      const suggestions=node('div',null,'planning-people');
      search.type='search';search.autocomplete='off';label.append(search);
      const match=()=>{
        const query=trainingNormalize(search.value);
        const people=query?rows('2Kp Personal').filter(person=>!selected.has(person._id)
          && (person.Name || person.Vorname) && trainingNormalize(personName(person)).includes(query)): [];
        suggestions.replaceChildren(...people.slice(0,8).map(person=>fineButton(personName(person),()=>{
          selected.add(person._id);search.value='';match();draw();search.focus();
        })));
      };
      search.addEventListener('input',match);
      search.addEventListener('keydown',event=>{
        const first=suggestions.querySelector('button');
        if(!event.shiftKey && first && ['Tab','Enter'].includes(event.key)){
          event.preventDefault();first.click();
        }
      });
      externalField=externalParticipantField(item.externalParticipants ??
        (fineDraft.booking.Buchungsart==='Planung'?fineDraft.booking['Teilnehmer extern']:''));
      list.append(label,suggestions,externalField.label);
    }
    draw();editor.append(list);
  }
  const resources=fineResourceControls(item,appendField,{day,clock,length,endClock,wholeDay},placement);
  if(resources) editor.append(resources.panel);
  if(item.lessonIds.length===1) editor.append(node('p',fineLessonProgress(item),'meta'));
  if(!editDetails) title.readOnly=true;
  else {
    editor.append(fineButton(finePinned(item)?'Fixierung lösen':'Block fixieren',()=>{
      if(!fineAccess() || busy) return;
      recordFineChange();item.pinned=!finePinned(item);fineDirty=true;drawFineBoard();openFineBlock(item);
    }));
    if(item.lessonIds.length===1 && item.duration>=2 && fineSplitMembers(item).length===1) editor.append(fineButton('Unterricht teilen',()=>{
      const value=window.prompt('Dauer des ersten Teils in Minuten',String(Math.floor(item.duration/2)));
      if(value!==null && !fineSplit(item,Number(value))) fineOutput.textContent='Bitte eine kürzere Dauer für den ersten Teil eintragen.';
      else if(value!==null) openFineBlock(item);
    }));
  }
  if(item.lessonIds.length){
    editor.append(fineButton('Ausbildung duplizieren',()=>duplicateFineLesson(item)));
    const editable=fineDraft.booking.Status!=='Planung abgeschlossen';
    if(canReturnFineToPool(item)) editor.append(fineButton('↑ Zurück in den Vorrat',()=>{
      if(returnFineToPool(item))get('fine-tool-dialog').close();
    }));
    if(editable && fineMergeMembers(item).length>1)
      editor.append(fineButton('Unterrichte wieder zusammenführen',()=>mergeFineLessons(item)));
  }
  const apply=node('button','Termin übernehmen');apply.type='submit';editor.append(apply);
  if(item.id.startsWith('block:') && !item.row) editor.append(fineButton('Block entfernen',()=>{
    recordFineChange();fineDraft.items=fineDraft.items.filter(other=>other!==item);fineDirty=true;get('fine-tool-dialog').close();drawFineBoard();
  }));
  const formOutput=node('p',null,'error');formOutput.setAttribute('role','status');editor.append(formOutput);
  editor.addEventListener('submit',event=>{
    event.preventDefault();
    if(!fineAccess() || busy) return;
    const start=fineClock(clock.value), duration=Number(length.value);
    const whole=flexibleTime && wholeDay.checked;
    const proposed=placement();
    const {issue}=proposed;
    if(issue || !item.lessonIds.length && !title.value.trim()) {formOutput.textContent=issue || 'Bitte eine Bezeichnung eintragen.';return;}
    recordFineChange();
    item.wholeDay=whole;
    if(editDetails && !item.lessonIds.length) item.title=title.value.trim();
    if(editDetails || participantsEditable)item.people=[...selected];
    if(externalField)item.externalParticipants=normalizeExternalParticipants(externalField.input.value);
    if(resources) Object.assign(item,resources.values());
    fineWeek=fineMonday(day.value);
    get('fine-tool-dialog').close();
    finePlace(item.id,day.value,start,duration,false,proposed);
  });
  return editor;
}

function fineParticipantTextPatch(item,booking){
  const before=String(item.row?.['Teilnehmer extern'] ?? '');
  const next=item.externalParticipants ?? (!item.row && booking.Buchungsart==='Planung'
    ? normalizeExternalParticipants(booking['Teilnehmer extern']) : before);
  return next===before?{}:{'Teilnehmer extern':next || null};
}

function fineStoredNotes(item){
  const notes=finePublicNotes(item.row?.['Ergänzende Angaben']).split('\n').filter(line=>line && line!=='[Rahmendienstzeit]');
  if(item.wholeDay) notes.push('[Rahmendienstzeit]');
  if(item.occurrence) notes.push('[Unterrichtswiederholung: '+item.occurrence+']');
  if(item.manualId) notes.push('[Manuell geteilter Unterricht: '+item.manualId+']');
  if(item.automaticId) notes.push('[Unterrichtsteile: '+item.automaticId+']');
  return notes.join('\n');
}

function finePayload(item,booking,status) {
  const former=String(item.row?.['Ergänzende Angaben'] ?? ''), savedNotes=fineStoredNotes(item);
  return {...(former!==savedNotes?{'Ergänzende Angaben':savedNotes}:{}),Status:status,Ausbildungsbezeichnung:item.title,Beginn:fineKey(item.day,item.minutes),
    Ende:fineKey(item.day,item.minutes+item.duration),'Dauer geplant':item.duration*60,
    ...fineParticipantTextPatch(item,booking),
    Buchungen:[booking._id],Unterrichte:item.lessonIds,Teilnehmer:item.people,Raum:item.rooms || [],Ausbilder:item.teachers || []};
}

function fineRowMatches(row,payload) {
  return row && row.Status===payload.Status && row.Ausbildungsbezeichnung===payload.Ausbildungsbezeichnung
    && fineStamp(row.Beginn)===payload.Beginn && fineStamp(row.Ende)===payload.Ende
    && (!Object.hasOwn(payload,'Ergänzende Angaben') || String(row['Ergänzende Angaben']??'')===payload['Ergänzende Angaben'])
    && fineParticipantTextMatches(row,payload)
    && fineDuration(row['Dauer geplant'])===fineDuration(payload['Dauer geplant'])
    && ['Buchungen','Unterrichte','Teilnehmer','Raum','Ausbilder'].every(key=>sameFineLinks(row[key],payload[key]));
}

function fineParticipantTextMatches(row,expected){
  return !Object.hasOwn(expected,'Teilnehmer extern') ||
    String(row?.['Teilnehmer extern'] ?? '')===String(expected['Teilnehmer extern'] ?? '');
}

function fineRowUnchanged(row,original) {
  return row && fineParticipantTextMatches(row,original) && String(row['Ergänzende Angaben']??'')===String(original['Ergänzende Angaben']??'') && row.Status===original.Status && row.Ausbildungsbezeichnung===original.Ausbildungsbezeichnung
    && ['Beginn','Ende'].every(key=>fineStamp(row[key])===fineStamp(original[key]))
    && ['Buchungen','Unterrichte','Teilnehmer','Raum','Ausbilder'].every(key=>sameFineLinks(row[key],original[key]));
}

async function writeFineDraft(finish,booking) {
  const {items}=fineDraft;
  const current=await loadTable('Feinplanung');
  tables.Feinplanung=current;
  const linked=detailsFor(booking).filter(row=>!cancelled(row));
  const known=new Set(items.flatMap(item=>[item.row?._id,item.writeId].filter(Boolean)));
  if(linked.some(row=>!known.has(row._id) && !known.has(row['Ausbildungs-ID']))) {
    throw new Error('In BwTable sind neue Termine hinzugekommen. Bitte lade die Feinplanung vor dem Speichern neu.');
  }
  const enabled=items.filter(item=>!fineExcluded(item));
  const targets=enabled.filter(item=>item.day && (item.changed || !item.row || finish));
  const status=finish ? 'Planung abgeschlossen' : 'in Planung';
  const detached=items.filter(item=>!item.day && item.row && item.changed);
  const removals=targets.filter(item=>item.row && fineRemovedPeople(item).size);
  const personalForRemovals=removals.length?await loadTable('Ausbildungen'):null;
  if(detached.length) {
    const personal=await loadTable('Ausbildungen');
    for(const item of detached) {
      const row=current.get(item.row._id);
      const hasPersonal=ids(row?.Ausbildungen).length || [...personal.values()].some(personalRow=>ids(personalRow.Feinplanung).includes(row?._id));
      const alreadyCleared=row && !row.Beginn && !row.Ende && row.Status==='in Planung'
        && fineRowUnchanged({...row,Beginn:item.row.Beginn,Ende:item.row.Ende},item.row);
      const alreadySuperseded=item.superseded && row && cancelled(row) && fineRowUnchanged({...row,Status:item.row.Status},item.row);
      if((!fineRowUnchanged(row,item.row) && !alreadyCleared && !alreadySuperseded) || !sameFineLinks(row?.Buchungen,[booking._id]) || finished(item.row) || hasPersonal) {
        throw new Error(fineDisplayTitle(item)+' kann wegen geänderter Daten oder verknüpfter persönlicher Termine nicht gelöst werden.');
      }
    }
  }
  for(const item of targets) {
    const issue=fineProblem(item,item.day,item.minutes,item.duration);
    if(issue) throw new Error(fineDisplayTitle(item)+' · '+issue);
    if(item.row && ((!fineRowUnchanged(current.get(item.row._id),item.row) && !fineRowMatches(current.get(item.row._id),finePayload(item,booking,status))) || fineIds(item.row.Buchungen).some(id=>id!==booking._id)
      || finished(item.row))) throw new Error(fineDisplayTitle(item)+' wurde inzwischen geändert oder gehört zu einer weiteren Buchung.');
  }
  if(finish && (!enabled.some(item=>booking.Buchungsart==='Planung' || item.lessonIds.length) || enabled.some(item=>!item.day))) {
    throw new Error(booking.Buchungsart==='Planung'?'Bitte mindestens einen Block und alle ausgewählten Blöcke einplanen.':'Bitte mindestens einen Unterricht und alle ausgewählten Blöcke einplanen.');
  }
  const prefix=String(booking['Buchungs-ID'] || booking._id)+'-';
  let sequence=Math.max(0,...[...current.values()].map(row=>{
    const id=String(row['Ausbildungs-ID'] || '');
    const suffix=id.startsWith(prefix) ? id.slice(prefix.length) : '';
    return /^\d+$/.test(suffix) ? Number(suffix) : 0;
  }));
  const cancellations=new Map(removals.map(item=>[
    item.row._id,fineRemovedPersonal(item,current.get(item.row._id),personalForRemovals)
  ]));
  const written=[];
  for(const item of targets) {
    const payload=finePayload(item,booking,status);
    let row=item.row && current.get(item.row._id);
    if(!row) {
      item.writeId ||= prefix+String(++sequence).padStart(2,'0');
      const previous=[...current.values()].filter(result=>result['Ausbildungs-ID']===item.writeId);
      if(previous.length>1) throw new Error('Mehr als ein Datensatz für '+fineDisplayTitle(item)+' gefunden.');
      row=previous[0];
      if(row && (!sameFineLinks(row.Buchungen,payload.Buchungen) || !sameFineLinks(row.Unterrichte,payload.Unterrichte) || fineOccurrence(row)!==item.occurrence || (item.lessonIds.length===0 && row.Ausbildungsbezeichnung!==item.title))) throw new Error('Eine zuvor angelegte Zeile konnte nicht der Buchung zugeordnet werden.');
    }
    if(row) {
      await cancelFineRemovedPersonal(cancellations.get(row._id) || []);
      if(!fineRowMatches(row,payload)) await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:payload});
      written.push({item,payload,id:row._id});
    } else {
      const {data}=await sdk.addRow({tableName:'Feinplanung',rowData:{...payload,'Ausbildungs-ID':item.writeId,Buchungsart:'Planung'}});
      written.push({item,payload,id:data?.row?._id});
    }
  }
  for(const item of detached) {
    const row=current.get(item.row._id);
    if(item.superseded){
      if(!cancelled(row))await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:{Status:'Storniert'}});
      continue;
    }
    const patch={Beginn:null,Ende:null,Status:'in Planung','Dauer geplant':item.duration*60,
      Ausbildungsbezeichnung:item.title,Teilnehmer:item.people,Raum:item.rooms || [],Ausbilder:item.teachers || [],
      ...fineParticipantTextPatch(item,booking)};
    const notes=fineStoredNotes(item);
    if(String(row['Ergänzende Angaben'] ?? '')!==notes)patch['Ergänzende Angaben']=notes;
    if(row.Beginn || row.Ende || !fineRowMatches(row,{...patch,Beginn:'',Ende:'',Buchungen:row.Buchungen,Unterrichte:row.Unterrichte}))
      await sdk.updateRow({tableName:'Feinplanung',rowId:row._id,rowData:patch});
  }
  const reloaded=written.length || detached.length ? await loadTable('Feinplanung') : current;
  tables.Feinplanung=reloaded;
  let unconfirmed=0;
  for(const {item,payload,id} of written) {
    const row=reloaded.get(id) || [...reloaded.values()].find(result=>item.writeId && result['Ausbildungs-ID']===item.writeId);
    if(fineRowMatches(row,payload)) {
      item.row=row;
      item.changed=false;
    } else unconfirmed++;
  }
  for(const item of detached) {
    const row=reloaded.get(item.row._id);
    if(item.superseded && row && cancelled(row)) {item.changed=false;fineDraft.items=fineDraft.items.filter(entry=>entry!==item);}
    else if(row && !row.Beginn && !row.Ende && row.Status==='in Planung') {item.row=row;item.changed=false;}
    else unconfirmed++;
  }
  if(unconfirmed) throw new Error(unconfirmed+' Termine konnten beim Rücklesen nicht bestätigt werden. Bitte prüfe Zeiten und Verknüpfungen in BwTable.');
  if(booking.Status!==status) {
    await sdk.updateRow({tableName:'Buchungen',rowId:booking._id,rowData:{Status:status}});
    tables.Buchungen=await loadTable('Buchungen');
    if(byRow('Buchungen',booking._id)?.Status!==status) throw new Error('Der Status der Buchung konnte nicht bestätigt werden.');
  }
  fineDraft.booking=byRow('Buchungen',booking._id) || booking;
  const preferencesSaved=saveFinePreferences(fineDraft);
  fineDirty=fineDraft.items.some(item=>item.changed || (!item.day && !item.lessonIds.length && !fineExcluded(item)));
  fineSaveNotice(finish ? 'Planung abgeschlossen und in BwTable bestätigt. Die persönlichen Termine können übertragen werden.'
    : 'In BwTable bestätigt: '+written.length+' Termine gespeichert, '+detached.length+' zurück in den Vorrat.','success');
  if(!preferencesSaved) fineSaveOutput.textContent+=' Dienstzeit und Auswahl konnten nicht im Browser gespeichert werden.';
}

async function fineExport(booking,{detailIds,people}={}) {
  tables.Feinplanung=await loadTable('Feinplanung');
  const records=detailIds
    ? detailIds.map(id=>tables.Feinplanung.get(id))
    : detailsFor(booking).filter(row=>!cancelled(row) && ids(row.Unterrichte).length && !fineStoredInPool(row));
  if(!records.length || records.some(row=>row?.Status!=='Planung abgeschlossen' || !sameFineLinks(row.Buchungen,[booking._id]))) {
    throw new Error('Für die Übertragung müssen die Unterrichte abgeschlossen geplant und mit dieser Buchung verknüpft sein.');
  }
  let existing=await loadTable('Ausbildungen');
  const keys=(rows,details)=>{
    const result=new Set(), detailIds=new Set(details.map(row=>row._id));
    for(const row of rows.values()) {
      if(cancelled(row)) continue;
      for(const detail of fineIds(row.Feinplanung).filter(id=>detailIds.has(id))) {
        for(const lesson of fineIds(row.Unterricht)) for(const person of fineIds(row['2Kp Personal_Teilnehmer'])) {
          result.add([detail,lesson,person].join('|'));
        }
      }
    }
    for(const detail of details) {
      for(const id of fineIds(detail.Ausbildungen)) {
        const row=rows.get(id);
        if(!row || cancelled(row)) continue;
        for(const lesson of fineIds(row.Unterricht)) for(const person of fineIds(row['2Kp Personal_Teilnehmer'])) {
          result.add([detail._id,lesson,person].join('|'));
        }
      }
    }
    return result;
  };
  const present=keys(existing,records), expected=new Set(), additions=[];
  const storedIds=new Set([...existing.values()].map(row=>String(row.AusbildungsID || '').trim()).filter(Boolean));
  const activeIds=new Set([...existing.values()].filter(row=>!cancelled(row)).map(row=>String(row.AusbildungsID || '').trim()));
  const sequences=new Map();
  for(const id of storedIds) {
    const match=id.match(/^(.*)-(\d+)$/);
    if(match) sequences.set(match[1],Math.max(sequences.get(match[1]) || 0,Number(match[2])));
  }
  const includedPeople=people && new Set(people);
  for(const row of records) {
    const begin=fineStamp(row.Beginn), end=fineStamp(row.Ende || row.Ende_berechnet);
    if(!validDate(dateKey(begin)) || !validDate(dateKey(end)) || begin.length!==16 || end.length!==16 || end<=begin) {
      throw new Error('Für '+trainingLessonName(row,'einen Unterricht')+' fehlen gültige Anfangs- und Endzeiten.');
    }
    const participants=fineIds(row.Teilnehmer).filter(id=>!includedPeople || includedPeople.has(id));
    if(includedPeople && participants.length!==includedPeople.size)
      throw Error('Ein neu ausgewählter Teilnehmer fehlt in der Feinplanung.');
    for(const lesson of fineIds(row.Unterrichte)) for(const person of participants) {
      const key=[row._id,lesson,person].join('|');
      expected.add(key);
      if(present.has(key)) continue;
      const legacyId='FP-'+[row._id,lesson,person].join(':');
      if(activeIds.has(legacyId)) throw new Error('Ein bereits angelegter Termin hat unvollständige Verknüpfungen. Bitte zuerst in BwTable prüfen.');
      const parent=String(row['Ausbildungs-ID'] || '').trim();
      if(!parent) throw new Error(trainingLessonName(row,'Ein Unterricht')+' hat keine Ausbildungs-ID in Feinplanung.');
      const next=(sequences.get(parent) || 0)+1;
      sequences.set(parent,next);
      const transferId=parent+'-'+String(next).padStart(2,'0');
      additions.push({Status:'Planung abgeschlossen',Beginn:begin,Ende:end,AusbildungsID:transferId,
        Ausbildungsbezeichnung:byRow('Unterricht',lesson)?.Bezeichnung || row.Ausbildungsbezeichnung || 'Unterricht',
        Unterricht:[lesson],'2Kp Personal_Teilnehmer':[person],Feinplanung:[row._id],
        Raum:fineIds(row.Raum),'2Kp Personal_Ausbilder':fineIds(row.Ausbilder)});
    }
  }
  if(!expected.size) throw new Error('Den Unterrichtsterminen sind keine Teilnehmer zugewiesen.');
  let written=0;
  const created=[];
  for(const payload of additions) {
    fineSaveNotice('Übertrage persönliche Termine · '+written+' / '+additions.length,'pending');
    const {data}=await sdk.addRow({tableName:'Ausbildungen',rowData:payload});
    if(!data?.row?._id) throw new Error('BwTable hat den neuen Datensatz nicht bestätigt. Bitte vor erneutem Übertragen prüfen.');
    created.push([data.row._id,payload.AusbildungsID]);
    written++;
  }
  if(written) {
    existing=await loadTable('Ausbildungen');
    tables.Feinplanung=await loadTable('Feinplanung');
  }
  tables.Ausbildungen=existing;
  const confirmed=keys(existing,detailsFor(booking));
  if([...expected].some(key=>!confirmed.has(key)) || created.some(([id,code])=>existing.get(id)?.AusbildungsID!==code)) {
    throw new Error('Einige Teilnehmer- oder Unterrichtsverknüpfungen konnten nicht bestätigt werden. Bitte in BwTable prüfen.');
  }
  fineSaveNotice(written+' persönliche Unterrichtstermine angelegt · '+(expected.size-written)+' bereits vorhanden.','success');
  return written;
}

async function saveFinePlanning(action) {
  if(!fineAccess() || busy || !sdk || !fineDraft) return;
  if(!tables.Feinplanung || !tables.Unterricht || !tables.Module) {
    fineSaveNotice('Feinplanung, Unterrichte oder Module konnten nicht geladen werden.','error');
    return;
  }
  const name=action==='export' ? 'Übertragung' : 'Speichern';
  busy=true;fineSelect.disabled=true;fineOutput.textContent='';fineSaveNotice(name+' läuft …','pending');
  try {
    tables.Buchungen=await loadTable('Buchungen');
    const booking=byRow('Buchungen',fineDraft.booking._id);
    if(!booking || booking.Status!==fineDraft.booking.Status || !fineRange(booking)
      || !fineParticipantTextMatches(booking,fineDraft.booking)
      || !sameFineLinks(booking.Teilnehmer,fineDraft.booking.Teilnehmer)
      || !sameFineLinks(booking.Module,fineDraft.booking.Module) || !sameFineLinks(booking.Unterrichte,fineDraft.booking.Unterrichte)
      || fineStamp(booking.Beginn)!==fineStamp(fineDraft.booking.Beginn) || fineStamp(booking.Ende)!==fineStamp(fineDraft.booking.Ende)) {
      throw new Error('Die Buchung wurde geändert. Bitte öffne sie erneut.');
    }
    if(action==='export' && booking.Status==='Planung abgeschlossen') await fineExport(booking);
    else if(action!=='export' && booking.Status!=='Planung abgeschlossen') {
      clearFineHistory();
      if(action==='finish'){
        tables.Räume=await loadTable('Räume');
        const blocked=fineDraft.items.find(item=>item.day&&!fineExcluded(item)&&(item.rooms||[]).some(id=>fineRoomBlocked(
          byRow('Räume',id),fineKey(item.day,item.minutes),fineKey(item.day,item.minutes+item.duration))));
        if(blocked)throw Error('Für „'+fineDisplayTitle(blocked)+'“ ist ein gesperrter Raum eingetragen.');
      }
      await writeFineDraft(action==='finish',booking);
      removeLocalFineDraft(booking);
      fineLocalBase=fineFingerprint(fineDraft.booking);
      if(action==='finish') {
        fineSaveNotice('Planung abgeschlossen. Unterrichtsplan wird angehängt …','pending');
        try {
          await publishFineHandout(booking._id);
          fineSaveNotice('Planung abgeschlossen · PDF und Outlook-Kalenderdatei angehängt.','success');
        } catch(error) {
          fineSaveNotice('Planung abgeschlossen. '+(error.message || 'Anhänge konnten nicht gespeichert werden.')
            +' Über „Unterrichtsplan anhängen / aktualisieren“ kannst du beide Dateien erneut hochladen.','error');
        }
      }
    }
    renderDashboard();renderBookings();
    return true;
  } catch(error) {
    fineSaveNotice(name+' nicht vollständig bestätigt. '+(error.message || 'Bitte BwTable prüfen.'),'error');
  } finally {
    busy=false;fineSelect.disabled=false;renderFinePlanning();
  }
}

function switchFineBooking(id) {
  fineSaveOutput.textContent='';fineOutput.textContent='';
  clearFineHistory();fineLocalBase='';
  fineDraft=null;fineDirty=fineCorrecting=false;
  fineSelect.value=id;
  renderFinePlanning();
}

fineSelect.addEventListener('change',()=>{
  const id=fineSelect.value;
  if(fineDraft) fineSelect.value=fineDraft.booking._id;
  requestFineSwitch(()=>switchFineBooking(id));
});

get('fine-reload').addEventListener('click',()=>{
  if(busy || !fineAccess()) return;
  const id=fineSelect.value;
  requestFineSwitch(async()=>{
    await ensureTrainingTables(['Buchungen','Module','Unterricht','Feinplanung','2Kp Personal','Räume'],{force:true});
    switchFineBooking(id);
  });
});

get('fine-to-exams').addEventListener('click',async()=>{
  const id=fineNavigationBookingId();
  if(!id)return;
  fineExamBookingId=id;
  completionExamRun='';
  examBooking.value='';
  examSearch.value='';
  examOpenOnly.checked=false;
  get('exams-tab').click();
  await loadTrainingPage('exams');
});

get('fine-to-completion').addEventListener('click',async()=>{
  const id=fineNavigationBookingId();
  if(!id)return;
  await jumpToCompletionBooking(id);
});
async function jumpToCompletionBooking(id){
  if(!id || !examAccess() || busy)return;
  completionFineBookingId=id;
  get('completion-tab').click();
  await loadTrainingPage('completion');
  if(activeTrainingPage()!=='completion')return;
  completionFilter.value=''; conductBooking.value=''; conductSelected.clear(); conductExcluded.clear();
  if([...completionFilter.options].some(option=>option.value===id))completionFilter.value=id;
  if([...conductBooking.options].some(option=>option.value===id)){
    conductBooking.value=id;
    conductSelected.clear();
    conductExcluded.clear();
  }
  renderTrainingCompletion();
  updateCompletionBack();
}

function fineFreeStarts(item,day,start,end) {
  const slots=[];
  for(let slot=Math.ceil(start/15)*15;slot<end;slot+=15) {
    if(!finePlacement(item,day,slot,item.duration).issue) slots.push(slot);
  }
  return slots;
}

async function jumpToFineBooking(id) {
  if(!fineAccess() || busy) return;
  if(get('event-dialog').open)get('event-dialog').close();
  const open=async()=>{
    get('fine-tab').click();
    await loadTrainingPage('fine');
    if(!fineAccess() || get('fine').hidden || !fineBookingRows().some(row=>row._id===id)) return;
    if(fineDraft?.booking._id!==id) switchFineBooking(id);
    fineSelect.focus();
  };
  if(fineDraft?.booking._id===id) await open();
  else requestFineSwitch(open);
}

function chooseFineFreeSlots() {
  if(!fineAccess() || busy || !fineDraft) return;
  const panel=openFineTool('Freie Zeitfenster anzeigen');
  const available=fineDraft.items.filter(item=>!item.day && !fineExcluded(item) && item.duration>0);
  if(!available.length) {panel.append(node('p','Keine ungeplanten Blöcke mit hinterlegter Dauer.'));return;}
  const options=node('div',null,'fine-slot-options');
  for(const item of available) options.append(fineButton(fineDisplayTitle(item)+' · '+item.duration+' Min.',()=>{
    fineSlotItem=item.id;
    get('fine-tool-dialog').close();
    const {first,last}=fineRange(fineDraft.booking),days=fineVisibleDays(fineWeek);
    const [start,end]=fineGridRange(days,first,last);
    const found=days.some(day=>fineFreeStarts(item,day,start,end).length);
    fineNotice(found ? 'Freie Startzeiten für '+fineDisplayTitle(item)+' sind markiert.' : 'Für diesen Block gibt es in der sichtbaren Woche keinen freien Startzeitpunkt.');
    drawFineBoard();
  }));
  panel.append(options);
}
