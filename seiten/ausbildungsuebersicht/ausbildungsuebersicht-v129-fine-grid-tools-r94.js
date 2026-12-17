'use strict';

schema.Räume.RaumNr=['yqkY',{}];
schema.Räume['Verfügbar?']=['w0OF',{'569052':'Ja','845248':'Nein'}];

schema.Räume['Sperre beginn']=['Z5UW',{}];
schema.Räume['Sperre ende']=['6S7P',{}];
schema.Räume.Mängel=['JKR1',{}];

function fineRoomBlocked(room,start,end){
  const from=dateKey(room?.['Sperre beginn']),until=dateKey(room?.['Sperre ende']);
  return room?.['Verfügbar?']==='Nein' || Boolean(start&&end&&from&&until&&
    start.replace('T',' ')<advance(until,1)+' 00:00' && from+' 00:00'<end.replace('T',' '));
}

schema.Feinplanung.Ende_berechnet=['APge',{}];
schema.Feinplanung.Status[1]['64523']='Neu';

function fineRoomRange(row){
  const before=fineStamp(row.Beginn),after=fineStamp(row.Ende || row.Ende_berechnet);
  const from=before.length===10 && validDate(before)?fineKey(before,0):before;
  const to=after.length===10 && validDate(after)?fineKey(advance(after,1),0):after;
  if(!validDate(dateKey(from)) || !validDate(dateKey(to)) || from.length!==16 || to.length!==16 || from>=to)return null;
  const line=String(row['Ergänzende Angaben'] ?? '').split('\n').find(text=>text.startsWith('[Raummanagement] '));
  if(!line)return [from,to];
  try {
    const {before,after}=JSON.parse(line.slice('[Raummanagement] '.length));
    const shift=(stamp,minutes,direction)=>{
      const offset=Math.max(0,Math.min(240,parseInt(minutes,10)||0));
      const date=new Date(stamp.replace(' ','T')+':00Z');
      date.setUTCMinutes(date.getUTCMinutes()+offset*direction);
      return fineStamp(date.toISOString());
    };
    return [shift(from,before,-1),shift(to,after,1)];
  }catch{return [from,to];}
}

function fineRoomOptions(item,day,minutes,duration,blocks=fineDraft.items) {
  const known=validDate(day) && Number.isInteger(minutes) && duration>0 && minutes+duration<=1440;
  const start=known ? fineKey(day,minutes) : '', end=known ? fineKey(day,minutes+duration) : '';
  const occupied=new Set();
  function occupy(rooms,from,to) {
    if(known && from && to && start<to && from<end) for(const id of rooms) occupied.add(id);
  }
  const draftIds=new Set(blocks.map(block=>block.row?._id).filter(Boolean));
  for(const row of tables.Feinplanung?.values() ?? []) {
    if(cancelled(row) || row.Status==='Neu' || draftIds.has(row._id)) continue;
    const range=fineRoomRange(row);
    if(range) occupy(ids(row.Raum),...range);
  }
  for(const block of blocks) {
    if(block===item || item.splitId && block.splitId===item.splitId || !block.day || fineExcluded(block)) continue;
    occupy(block.rooms || [],fineKey(block.day,block.minutes),fineKey(block.day,block.minutes+block.duration));
  }
  return rows('Räume').map(room=>{
    const state=fineRoomBlocked(room,start,end) ? 'Gesperrt' : occupied.has(room._id) ? 'Belegt'
      : known && tables.Feinplanung && !tableErrors.has('Feinplanung') && !tableErrors.has('Räume') && room['Verfügbar?']==='Ja' ? 'Frei' : 'Ungeprüft';
    return {room,state};
  }).sort((a,b)=>['Frei','Ungeprüft','Belegt','Gesperrt'].indexOf(a.state)-['Frei','Ungeprüft','Belegt','Gesperrt'].indexOf(b.state)
    || qualificationSort(a.room['Eindeutiger Name der Ressource'] || '',b.room['Eindeutiger Name der Ressource'] || ''));
}

const finePinned=item=>item.pinned ?? (/^mittagspause$/i.test(item.title) && !item.lessonIds.length);

function fineLessonProgress(item) {
  if(item.lessonIds.length!==1) return '';
  const id=item.lessonIds[0], planned=fineDraft.items.filter(other=>other.day && !fineExcluded(other)
    && other.lessonIds.length===1 && other.lessonIds[0]===id && other.occurrence===item.occurrence).reduce((minutes,other)=>minutes+other.duration,0);
  const total=fineDuration(byRow('Unterricht',id)?.Dauer);
  return planned+(total ? ' / '+total : '')+' Min. verplant';
}

function fineSplit(item,first) {
  const editable=fineAccess() && !busy && fineDraft?.booking.Status!=='Planung abgeschlossen';
  if(!editable || item.lessonIds.length!==1 || fineExcluded(item) || !Number.isInteger(first) || first<1 || first>=item.duration) return false;
  const manualId=item.manualId || crypto.randomUUID();
  const remainder={...item,manualId,id:'part:'+crypto.randomUUID(),row:null,writeId:null,day:'',duration:item.duration-first,
    pinned:false,changed:false,splitId:null,splitIndex:null};
  recordFineChange();
  item.duration=first;item.manualId=manualId;item.changed=!!item.day;
  fineDraft.items.push(remainder);
  fineDirty=true;fineOutput.textContent='Unterricht geteilt. Der zweite Teil liegt im Vorrat.';
  drawFineBoard();
  return true;
}

function fineMoveProblem(proposal) {
  const original=fineDraft.items;
  const projected=original.map(item=>proposal.has(item.id) ? {...item,...proposal.get(item.id)} : item);
  try {
    fineDraft.items=projected;
    for(const item of projected.filter(row=>proposal.has(row.id))) {
      const issue=fineProblem(item,item.day,item.minutes,item.duration);
      if(issue) return fineDisplayTitle(item)+' · '+issue;
    }
    return '';
  } finally {fineDraft.items=original;}
}

function fineMovePreview(panel,proposal,draft) {
  panel.replaceChildren();
  if(!proposal.size) {panel.append(node('p','Es gibt keine Blöcke zu verschieben.'));return;}
  const issue=fineMoveProblem(proposal);
  if(issue) {panel.append(node('p',issue,'error'));return;}
  const list=node('ul');
  for(const item of draft.items.filter(row=>proposal.has(row.id))) {
    const next=proposal.get(item.id);
    list.append(node('li',fineDisplayTitle(item)+' · '+time(item.day)+' '+fineTime(item.minutes)+' → '+time(next.day)+' '+fineTime(next.minutes)));
  }
  panel.append(list,fineButton('Verschiebung übernehmen',()=>{
    if(!fineAccess() || busy || fineDraft!==draft || (!fineCorrecting && draft.booking.Status==='Planung abgeschlossen')) return;
    const revised=fineMoveProblem(proposal);
    if(revised) {panel.append(node('p',revised,'error'));return;}
    recordFineChange();
    for(const item of draft.items) if(proposal.has(item.id)) Object.assign(item,proposal.get(item.id),{changed:true});
    fineDirty=true;get('fine-tool-dialog').close();drawFineBoard();
  }));
}

function fineCompact(day,items) {
  let cursor=fineHours(day)[0];
  const proposal=new Map();
  for(const item of items.filter(item=>item.day===day && !fineExcluded(item)).sort((a,b)=>a.minutes-b.minutes)) {
    if(finePinned(item) || finished(item.row || {})) {
      cursor=Math.max(cursor,item.minutes+item.duration);
      continue;
    }
    const earlier=Math.min(item.minutes,Math.max(cursor,item.lessonIds.length ? fineHours(day)[0] : 0));
    if(earlier!==item.minutes) proposal.set(item.id,{day,minutes:earlier});
    cursor=earlier+item.duration;
  }
  return proposal;
}

function fineBatchMove(compact) {
  if(!fineAccess() || busy || !fineDraft) return;
  const draft=fineDraft, panel=openFineTool(compact?'Lücken schließen':'Blöcke gemeinsam verschieben');
  const result=node('div');
  if(compact) {
    const {first,last}=fineRange(draft.booking);
    const select=node('select');
    select.setAttribute('aria-label','Tag');
    select.append(...fineVisibleDays(fineWeek).filter(day=>day>=first && day<=last)
      .map(day=>new Option(time(day),day)));
    panel.append(select,node('p','Fixierte Blöcke bleiben an ihrem Platz.','meta'),result);
    const preview=()=>fineMovePreview(result,fineCompact(select.value,draft.items),draft);
    select.addEventListener('change',preview);preview();return;
  }
  const form=node('form');
  const fields=node('div',null,'fine-people');
  const choices=[];
  for(const item of draft.items.filter(item=>item.day && !fineExcluded(item) && !finished(item.row || {}))
    .sort((a,b)=>a.day.localeCompare(b.day) || a.minutes-b.minutes)) {
    const checkbox=node('input');checkbox.type='checkbox';checkbox.disabled=finePinned(item);
    const label=node('label',time(item.day)+' · '+fineTime(item.minutes)+' · '+fineDisplayTitle(item)+(checkbox.disabled?' · fixiert':''));
    label.append(checkbox);fields.append(label);choices.push({item,checkbox});
  }
  const offset=node('input');offset.type='number';offset.step='1';offset.required=true;offset.value=30;
  const label=node('label','Minuten verschieben (+ später, − früher) ');label.append(offset);
  const show=node('button','Vorschau');show.type='submit';
  form.append(fields,label,show);panel.append(form,result);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const delta=Number(offset.value);
    const proposal=new Map();
    const range=fineRange(draft.booking);
    const span=(fineDate(range.last)-fineDate(range.first)+1)*1440;
    if(!Number.isSafeInteger(delta) || Math.abs(delta)>=span) {result.replaceChildren(node('p','Die Verschiebung liegt außerhalb des Buchungszeitraums.','error'));return;}
    if(delta) {
      for(const {item,checkbox} of choices.filter(choice=>choice.checkbox.checked)) {
        const total=item.minutes+delta, days=Math.floor(total/1440);
        proposal.set(item.id,{day:advance(item.day,days),minutes:total-days*1440});
      }
    }
    fineMovePreview(result,proposal,draft);
  });
}
