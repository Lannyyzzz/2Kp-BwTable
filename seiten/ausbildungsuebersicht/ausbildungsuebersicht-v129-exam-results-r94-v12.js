'use strict';

Object.assign(schema.Ausbildungen,{
  'Punkte Prüfung':['33Q9',{}],'Max Punkte':['GVd7',{}],
  'Prüfung bestanden':['SP2p',{}],Feinplanung:['goNe',{}]
});
schema.Unterricht['Max Punkte']=['6uAq',{}];
schema.Feinplanung.Ausbildungen=['4AS2',{}];

const examAccess=()=>internalView && approvalVisible;
const examPointsFormat=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2});
const examDrafts=new Map();
let completionExamRun='', fineExamBookingId='';
const examBooking=get('exam-booking'), examSearch=get('exam-search');
const examForm=get('exam-form'), examOutput=get('exam-output');
const examOpenOnly=get('exam-open-only'), examZip=get('exam-zip'), examRetake=get('exam-retake');

function numberOrNull(value) {
  if (typeof value!=='number' && (typeof value!=='string' || !value.trim())) return null;
  const number=Number(value);
  return Number.isFinite(number) ? number : null;
}

function examType(lesson) {
  const title=qualificationText(lesson.Bezeichnung);
  if (!/erfolgskontrolle|prüfung/.test(title)) return '';
  if (/theorie/.test(title) && !/praxis/.test(title)) return 'Theorie';
  if (/praxis/.test(title) && !/theorie/.test(title)) return 'Praxis';
  return '';
}

function examCatalog() {
  const findLessons=qualificationLookup(rows('Unterricht'));
  const modules=rows('Module');
  const findModules=qualificationLookup(modules);
  const catalog=new Map(modules.map(module=>[module._id,new Map()]));
  const add=(exams,lesson)=>{
    if(examType(lesson)) exams.set(lesson._id,lesson);
  };
  for(const module of modules) for(const lesson of findLessons(module.Unterricht_Link)) add(catalog.get(module._id),lesson);
  for(const lesson of rows('Unterricht').filter(examType)) for(const module of findModules(lesson['BAZ Module'])) add(catalog.get(module._id),lesson);
  return catalog;
}

const examDate=row=>String(row.Ende || row.Beginn || '');
const examPassed=row=>row['Prüfung bestanden']===true || row['Prüfung bestanden']===1;
const examScore=row=>numberOrNull(row['Punkte Prüfung']);
const examMax=(row,lesson)=>numberOrNull(row['Max Punkte']) || numberOrNull(lesson['Max Punkte']);
const examKey=lesson=>examType(lesson)+'|'+(lesson.Nummer || lesson._id);
const examPercent=(points,max)=>points!==null && max>0 ? examPointsFormat.format(Math.round(points/max*1000)/10)+' %' : '—';
const examDateLabel=row=>time(examDate(row)) || '—';

function examEntries(lessons) {
  const result=[];
  for(const row of rows('Ausbildungen')) {
    if(cancelled(row)) continue;
    const people=[...new Set(ids(row['2Kp Personal_Teilnehmer']))];
    const topics=[...new Set(ids(row.Unterricht))];
    if(people.length!==1 || topics.length!==1) continue;
    const person=byRow('2Kp Personal',people[0]), lesson=lessons.get(topics[0]);
    if(person && lesson) result.push({row,person,lesson});
  }
  return result;
}

function examRuns(catalog,includePastPlans=false,selectedBookingId='') {
  const result=[];
  const findModules=qualificationLookup(rows('Module'));
  const allExams=new Map([...catalog.values()].flatMap(lessons=>[...lessons]));
  const entriesByLesson=new Map([...allExams.keys()].map(id=>[id,[]]));
  for(const entry of examEntries(allExams)) entriesByLesson.get(entry.lesson._id).push(entry);
  const moduleEntries=lessons=>[...lessons.keys()].flatMap(id=>entriesByLesson.get(id))
    .sort((a,b)=>Number(examType(a.lesson)==='Praxis')-Number(examType(b.lesson)==='Praxis')
      || examDate(b.row).localeCompare(examDate(a.row)));
  const used=new Set();
  for(const booking of modules()) {
    const start=dateKey(booking.Beginn), end=dateKey(booking.Ende || booking.Beginn);
    const planned=includePastPlans && booking.Status==='Planung abgeschlossen';
    const selected=booking._id===selectedBookingId && booking.Status==='Planung abgeschlossen';
    if(!(finished(booking) || planned || selected) || !validDate(start) || !validDate(end) || end<start) continue;
    for(const module of findModules(booking.Module)) {
      const lessons=catalog.get(module._id);
      if(!lessons?.size) continue;
      const details=detailsFor(booking);
      const detailIds=new Set(details.map(row=>row._id));
      const linkedIds=new Set(details.flatMap(row=>ids(row.Ausbildungen)));
      const entries=moduleEntries(lessons).filter(({row})=>linkedIds.has(row._id)
        || [...ids(row.Feinplanung),...ids(row.Planen)].some(id=>detailIds.has(id)));
      for(const {row} of entries) used.add(row._id);
      const participants=[...new Set([...ids(booking.Teilnehmer),...details.flatMap(row=>ids(row.Teilnehmer))])];
      const when=[time(start),time(end)].filter((day,index,days)=>days.indexOf(day)===index).join(' – ');
      const name=eventName(booking,false);
      const label=[qualificationLabel(module),name===module.Bezeichnung ? '' : name,when].filter(Boolean).join(' · ');
      result.push({id:'booking:'+booking._id+':'+module._id,module,lessons,entries,participants,end,label,archive:false,details,bookingId:booking._id});
    }
  }
  for(const module of rows('Module')) {
    const lessons=catalog.get(module._id);
    // An archived date is a recorded exam day, not an inferred booking period.
    const days=new Map();
    for(const entry of moduleEntries(lessons)) {
      const day=dateKey(examDate(entry.row));
      if(used.has(entry.row._id) || !finished(entry.row) || !validDate(day)) continue;
      if(!days.has(day)) days.set(day,[]);
      days.get(day).push(entry);
    }
    for(const [day,entries] of days) {
      result.push({id:'archive:'+module._id+':'+day,module,lessons,entries,participants:[],end:day,
        label:qualificationLabel(module)+' · Prüfungsarchiv '+time(day),archive:true});
    }
  }
  return [...new Map(result.map(run=>[run.id,run])).values()]
    .sort((a,b)=>b.end.localeCompare(a.end) || Number(a.archive)-Number(b.archive) || qualificationSort(a.label,b.label));
}

function examCertificate(lessons,entries,{allowFuture=false}={}) {
  const groups=new Map([...lessons.values()].map(lesson=>[examKey(lesson),{lesson,attempts:[]}]));
  for(const entry of entries) groups.get(examKey(entry.lesson)).attempts.push(entry.row);
  const todayKey=today(), types=new Set([...lessons.values()].map(examType));
  const issues=['Theorie','Praxis'].filter(type=>!types.has(type)).map(type=>type+' fehlt im Modul.');
  const attempts=new Map(), dates=[], counted=new Set();
  for(const {lesson,attempts:records} of groups.values()) {
    const label=[examType(lesson),lesson.Nummer].filter(Boolean).join(' ');
    records.sort((a,b)=>examDate(a).localeCompare(examDate(b)));
    let ordinal=0, previous;
    for(const row of records) {
      const date=examDate(row);
      if(date!==previous) ordinal++;
      attempts.set(row._id,ordinal===1 ? 'Erstversuch' : 'Wiederholungsversuch '+(ordinal-1));
      previous=date;
    }
    const conducted=records.filter(finished);
    if(!conducted.length) {
      issues.push(label+(records.length ? ' · Durchführung offen' : ' · Datensatz fehlt'));
      continue;
    }
    const last=examDate(conducted.at(-1));
    const day=dateKey(last);
    if(!validDate(day) || (!allowFuture && day>todayKey)) {
      issues.push(label+' · gültiges Prüfungsdatum fehlt');
      continue;
    }
    const latest=conducted.filter(row=>examDate(row)===last);
    const passed=latest.filter(examPassed).length;
    if(passed && passed!==latest.length) issues.push(label+' · widersprüchliche Bestehensvermerke');
    else if(!passed) issues.push(label+(latest.every(row=>examScore(row)!==null && [false,0].includes(row['Prüfung bestanden']))
      ? ' · nicht bestanden' : ' · Bestehensvermerk offen'));
    else {
      for(const row of latest) counted.add(row._id);
      dates.push(day);
    }
    if(passed && records.some(row=>!finished(row) && examDate(row)>last && dateKey(examDate(row))<=todayKey)) {
      issues.push(label+' · neuerer Versuch offen');
    }
  }
  return {reason:issues[0],issues,attempts,counted,date:issues.length ? '' : dates.sort().at(-1)};
}

function resetExamResults() {
  completionExamRun=fineExamBookingId='';
  examForm.reset();
  examZip.onclick=null;
  examZip.disabled=true;
  if(examRetake.open) examRetake.close();
  get('exam-retake-form').reset();
  get('exam-retake-form').onsubmit=null;
  get('exam-retake-lesson').replaceChildren();
  get('exam-retake-person').textContent='';
  get('exam-retake-output').textContent='';
  examForm.onsubmit=null;
  get('exam-print').onclick=null;
  examBooking.replaceChildren();
  examSearch.value='';
  get('exam-results').replaceChildren();
  examOutput.textContent='';
  examDrafts.clear();
}

function examRunRoster(run) {
  const roster=new Map();
  for(const id of run.participants) {
    const person=byRow('2Kp Personal',id);
    if(person) roster.set(id,{person,entries:[]});
  }
  for(const entry of run.entries) {
    const {person}=entry;
    if(!roster.has(person._id)) roster.set(person._id,{person,entries:[]});
    roster.get(person._id).entries.push(entry);
  }
  return [...roster.values()];
}

function renderExamResults() {
  if(!examAccess()) return;
  const results=get('exam-results');
  const print=get('exam-print'), save=get('exam-save'), saveReturn=get('exam-save-return'), toCompletion=get('exam-save-completion');
  results.replaceChildren();
  print.onclick=null;
  examForm.onsubmit=null;
  examZip.onclick=null;
  examZip.disabled=print.disabled=save.disabled=toCompletion.disabled=saveReturn.disabled=true;
  if(!tables.Ausbildungen || !tables.Unterricht || !tables.Module || !tables['2Kp Personal']) {
    examBooking.replaceChildren();
    results.append(node('p','Prüfungsdaten konnten nicht vollständig geladen werden. Bitte die Tabellenrechte prüfen.'));
    return;
  }

  const catalog=examCatalog();
  const runs=examRuns(catalog,true,fineExamBookingId);
  const old=examBooking.value;
  const fromFine=runs.find(run=>run.bookingId===fineExamBookingId && run.id===old)
    || runs.find(run=>run.bookingId===fineExamBookingId);
  const previous=completionExamRun || old || fromFine?.id;
  completionExamRun='';
  if(previous && !runs.some(run=>run.id===previous)) {
    const target=examRuns(catalog,true).find(run=>run.id===previous);
    if(target) runs.unshift(target);
  }
  examBooking.replaceChildren(new Option('Durchführung wählen',''),...runs.map(run=>new Option(run.label,run.id)));
  examBooking.value=runs.some(run=>run.id===previous) ? previous : '';
  const run=runs.find(run=>run.id===examBooking.value);
  if(!run) {
    results.append(node('p',fineExamBookingId ? 'Für die ausgewählte Buchung sind keine Prüfungsunterrichte verfügbar.' : runs.length ? 'Wähle eine Durchführung oder ein Prüfungsarchiv.' : 'Keine durchgeführten Module mit Prüfungsunterrichten gefunden.'));
    return;
  }
  if(run.archive) results.append(node('p','Prüfungsarchiv: Teilnehmer und Datum stammen aus den durchgeführten Prüfungen. Für diese Ergebnisse liegt keine Zuordnung zu einer durchgeführten Buchung vor.','meta'));
  const all=examRunRoster(run).map(section=>({...section,certificate:examCertificate(run.lessons,section.entries)}));
  const ready=all.filter(section=>section.certificate.date);
  const pending=all.length-ready.length;
  const summary=node('div',null,'exam-summary');
  for(const [count,label] of [[all.length,'Teilnehmer'],[pending,'Personen mit offenen Ergebnissen'],[ready.length,'Zertifikate verfügbar']]) {
    const item=node('span');
    item.append(node('strong',count),node('span',label));
    summary.append(item);
  }
  results.append(summary);
  examZip.disabled=!ready.length;
  examZip.onclick=()=>{
    if(!examAccess() || busy) return;
    if(all.some(({entries})=>entries.some(({row})=>examDrafts.has(row._id)))) {
      examOutput.textContent='Speichere zuerst die geänderten Prüfungsergebnisse dieser Durchführung.';
      return;
    }
    try {
      downloadExamCertificates(run,ready);
      examOutput.textContent=ready.length+' Zertifikat(e) als ZIP bereitgestellt'+(pending ? ' · '+pending+' offen.' : '.');
    } catch(error) {
      examOutput.textContent=error.message || 'ZIP konnte nicht erstellt werden.';
    }
  };
  const query=qualificationText(examSearch.value);
  const sections=all.filter(({person,certificate})=>(!examOpenOnly.checked || !certificate.date)
    && qualificationText([personName(person),person.Name,person.Vorname].join(' ')).includes(query))
    .sort((a,b)=>qualificationSort(a.person.Name,b.person.Name) || qualificationSort(a.person.Vorname,b.person.Vorname));
  if(!sections.length) {
    results.append(node('p',examOpenOnly.checked && !pending ? 'Keine offenen Ergebnisse.' : 'Keine Teilnehmer für diese Auswahl gefunden.'));
    return;
  }
  const displayed=sections.flatMap(({entries})=>entries);
  const allEntries=all.flatMap(({entries})=>entries);
  const updateSave=()=>{
    save.disabled=!displayed.some(({row})=>examDrafts.has(row._id));
    toCompletion.disabled=busy || !run.bookingId || !completionStatusAllowed(byRow("Buchungen",run.bookingId) || {Status:"Storniert"}) || !allEntries.some(({row})=>examDrafts.has(row._id));
    saveReturn.disabled=busy || !(fineExamBookingId || run.bookingId)
      || !allEntries.some(({row})=>examDrafts.has(row._id));
  };

  const table=node('table',null,'request-overview-table exam-table');
  const headings=table.createTHead().insertRow();
  for(const heading of ['Teilnehmer','Prüfung','Termin','Punkte','Maximal','Prozent','Bestanden','Durchgeführt','Zertifikat']) {
    const cell=node('th',heading);
    cell.scope='col'; headings.append(cell);
  }
  for(const {person,entries,certificate} of sections) {
    const body=table.createTBody();
    const name=node('th',personName(person));
    name.scope='rowgroup';
    name.rowSpan=Math.max(1,entries.length);
    const download=node('td');
    download.rowSpan=name.rowSpan;
    if(certificate.date) {
      const button=node('button','PDF herunterladen','bw-certificate-pdf');
      const printCertificate=node('button','PDF zum Drucken herunterladen','bw-certificate-pdf');
      button.type=printCertificate.type='button';
      const exportCertificate=action=>{
        if(!examAccess() || busy) return;
        if(entries.some(({row})=>examDrafts.has(row._id))) {
          examOutput.textContent='Speichere zuerst die geänderten Prüfungsergebnisse.';
          return;
        }
        action(person,run.module,certificate.date);
      };
      button.addEventListener('click',()=>exportCertificate(downloadExamCertificate));
      printCertificate.addEventListener('click',()=>exportCertificate(printExamCertificate));
      download.append(button,printCertificate);
    } else {
      const issues=node('ul',null,'exam-issues');
      for(const issue of certificate.issues) issues.append(node('li',issue));
      download.append(issues);
    }
    if(!run.archive && entries.some(entry=>finished(entry.row) && examRetakeLinks(run,entry).length)) {
      const retake=node('button','Nachprüfung erfassen');
      retake.type='button';
      retake.addEventListener('click',()=>openExamRetake(run,person,entries));
      download.append(retake);
    }
    if(!entries.length) {
      const empty=node('td','Keine Prüfungsdatensätze zugeordnet.');
      empty.colSpan=7;
      body.insertRow().append(name,empty,download);
      continue;
    }
    entries.forEach(({row,person,lesson},index)=>{
      const line=body.insertRow();
      if(index===0) line.append(name);
      const maximum=examMax(row,lesson);
      const savedScore=examScore(row);
      const draft=examDrafts.get(row._id);
      const points=node('input'), passed=node('input'), conducted=node('input');
      points.type='number'; points.min='0'; points.step='any';
      if(maximum>0) points.max=String(maximum);
      points.value=draft?.points ?? (savedScore===null ? '' : String(savedScore));
      passed.type=conducted.type='checkbox';
      passed.checked=draft?.passed ?? examPassed(row);
      conducted.checked=finished(row) || (draft?.conducted ?? false);
      const label=personName(person)+' · '+qualificationLabel(lesson);
      points.setAttribute('aria-label','Punkte '+label);
      passed.setAttribute('aria-label','Bestanden '+label);
      conducted.setAttribute('aria-label','Durchgeführt '+label);
      points.disabled=passed.disabled=!(maximum>0);
      conducted.disabled=points.disabled || finished(row);
      const percentage=node('td',examPercent(numberOrNull(points.value),maximum));
      const adjust=()=>{
        percentage.textContent=examPercent(numberOrNull(points.value),maximum);
        const value={points:points.value,passed:passed.checked,conducted:conducted.checked,row,maximum,lesson};
        if(numberOrNull(value.points)===savedScore && value.passed===examPassed(row) && value.conducted===finished(row)) examDrafts.delete(row._id);
        else examDrafts.set(row._id,value);
        updateSave();
      };
      points.addEventListener('input',adjust);
      passed.addEventListener('change',adjust);
      conducted.addEventListener('change',adjust);
      const pointsCell=node('td'), passedCell=node('td'), conductedCell=node('td');
      pointsCell.append(points); passedCell.append(passed); conductedCell.append(conducted);
      const exam=node('td',qualificationLabel(lesson));
      exam.append(node('small',certificate.attempts.get(row._id),'exam-attempt'));
      if(certificate.date && certificate.counted.has(row._id)) exam.append(node('small','Zählt fürs Zertifikat','exam-attempt exam-counted'));
      line.append(exam,node('td',examDateLabel(row)),
        pointsCell,node('td',maximum>0 ? examPointsFormat.format(maximum) : 'Fehlt'),percentage,passedCell,conductedCell);
      if(index===0) line.append(download);
    });
  }
  results.append(table);
  updateSave();
  print.disabled=false;
  print.onclick=()=>{
    if(examAccess() && !busy) printExamResults(run.label,sections);
  };
  examForm.onsubmit=async event=>{
    event.preventDefault();
    const finish=event.submitter===toCompletion;
    const back=finish || event.submitter===saveReturn;
    const origin=run.bookingId || fineExamBookingId;
    const drafts=[...new Set((back?allEntries:displayed).map(({row})=>examDrafts.get(row._id)).filter(Boolean))];
    if(await saveExamResults(drafts) && back && origin && activeTrainingPage()==='exams') {
      fineExamBookingId='';
      if(finish) await jumpToCompletionBooking(origin); else await jumpToFineBooking(origin);
    }
  };
}

function sameExamResult(a,b) {
  return examScore(a)===examScore(b) && examPassed(a)===examPassed(b) && a.Status===b.Status;
}

async function saveExamResults(drafts) {
  if(!examAccess() || busy || !sdk || !drafts.length) return;
  const save=get('exam-save');
  const pending=drafts.map(draft=>({...draft,score:numberOrNull(draft.points)}));
  const valid=({score,maximum})=>score!==null && score>=0 && maximum>0 && score<=maximum;
  if(pending.some(draft=>!valid(draft))) {
    examOutput.textContent='Bitte für geänderte Ergebnisse jeweils Punkte zwischen 0 und der Maximalpunktzahl eintragen.';
    return;
  }

  busy=save.disabled=true;
  examForm.querySelector('fieldset').disabled=true;
  let written=0, errorMessage='', verified=false;
  examOutput.textContent='Prüfungsergebnisse werden gespeichert …';
  try {
    const current=await loadTable('Ausbildungen');
    if(!confirmFutureTraining(pending.map(draft=>current.get(draft.row._id)).filter(Boolean),'Prüfungsergebnisse trotzdem speichern?')){
      examOutput.textContent='Speichern abgebrochen.';
      return false;
    }
    for(const draft of pending) {
      const row=current.get(draft.row._id);
      if(!row || !sameExamResult(row,draft.row) || examMax(row,draft.lesson)!==draft.maximum
        || ids(row.Unterricht).join()!==ids(draft.row.Unterricht).join()
        || ids(row['2Kp Personal_Teilnehmer']).join()!==ids(draft.row['2Kp Personal_Teilnehmer']).join()) {
        throw new Error('Ein Datensatz wurde in BwTable geändert. Aktualisiere die Seite und prüfe die Eingaben.');
      }
    }
    for(const {row,score,passed,conducted} of pending) {
      const rowData={'Punkte Prüfung':score,'Prüfung bestanden':passed};
      if(conducted && !finished(row)) rowData.Status='Durchgeführt';
      await sdk.updateRow({tableName:'Ausbildungen',rowId:row._id,rowData});
      written++;
    }
  } catch(error) {
    errorMessage=error.message || 'BwTable hat das Speichern abgebrochen.';
  }
  try {
    tables.Ausbildungen=await loadTable('Ausbildungen');
    let confirmed=0;
    for(const {row,score,passed,conducted} of pending) {
      const saved=byRow('Ausbildungen',row._id);
      if(saved && examScore(saved)===score && examPassed(saved)===passed && (!conducted || finished(saved))) {
        confirmed++;
        examDrafts.delete(row._id);
      }
    }
    verified=confirmed===pending.length;
    examOutput.textContent=confirmed+' von '+pending.length+' Ergebnissen bestätigt.'
      +(errorMessage ? ' '+errorMessage : confirmed<pending.length ? ' Die übrigen Ergebnisse konnten nicht bestätigt werden.' : '');
  } catch(error) {
    examOutput.textContent=written+' Schreibvorgänge gemeldet. Rücklesen fehlgeschlagen. Bitte in BwTable prüfen.'
      +(errorMessage ? ' '+errorMessage : '');
  } finally {
    examForm.querySelector('fieldset').disabled=false;
    busy=false;
    renderExamResults();
  }
  return verified;
}

function printExamResults(label,sections) {
  if(sections.some(({entries})=>entries.some(({row})=>examDrafts.has(row._id)))) {
    examOutput.textContent='Speichere zuerst die geänderten Prüfungsergebnisse.';
    return;
  }
  const table=node('table');
  const headings=table.createTHead().insertRow();
  for(const heading of ['Teilnehmer','Prüfung','Termin','Punkte','Maximal','Prozent','Bestanden']) headings.append(node('th',heading));
  for(const {person,entries,certificate} of sections) {
    const body=table.createTBody();
    const name=node('th',personName(person));
    name.scope='rowgroup';
    name.rowSpan=Math.max(1,entries.length);
    if(!entries.length) {
      const empty=node('td','Keine Prüfungsdatensätze zugeordnet.');
      empty.colSpan=6;
      body.insertRow().append(name,empty);
    }
    entries.forEach(({row,lesson},index)=>{
      const line=body.insertRow();
      if(index===0) line.append(name);
      const score=examScore(row), max=examMax(row,lesson);
      line.append(...[[qualificationLabel(lesson),certificate.attempts.get(row._id)].filter(Boolean).join(' · '),examDateLabel(row),
        score===null ? '—' : examPointsFormat.format(score),max>0 ? examPointsFormat.format(max) : '—',
        examPercent(score,max),examPassed(row) ? 'Ja' : finished(row) ? 'Nein' : '—'].map(value=>node('td',value)));
    });
  }
  printExamDocument(node('h1','Prüfungsergebnisse'),node('h2',label),table);
}

function printExamDocument(...content) {
  const clean=value=>String(value??'').replace(/\s+/gu,' ').trim();
  const lines=[];
  const walk=element=>{
    if(element.tagName==='TABLE'){
      for(const row of element.rows)lines.push([...row.cells].map(cell=>clean(cell.textContent)).join('  |  '));
    }else if(element.matches('article,section,div')){
      for(const child of element.children)walk(child);
    }else lines.push(clean(element.textContent));
  };
  content.forEach(walk);
  const wrapped=lines.flatMap(line=>line.match(/.{1,95}(?:\s|$)|.{1,95}/gu) || ['']);
  const pages=[];
  for(let start=0;start<Math.max(1,wrapped.length);start+=38){
    pages.push(wrapped.slice(start,start+38).map((text,index)=>
      'BT /F1 '+(index===0 && start===0?16:10)+' Tf 36 '+(800-index*19)+' Td ('+pdfLiteral(text)+') Tj ET\n').join(''));
  }
  saveExamDownload(new Blob([buildTrainingPdf(pages,595,842)],{type:'application/pdf'}),
    examFilename(lines[0] || 'Ausbildungsübersicht')+'.pdf');
}

function printExamCertificate(person,module,completed) {
  const page=node('article',null,'exam-certificate');
  page.append(node('p','Ausbildungsübersicht'),node('h1','Zertifikat zum Modulabschluss'),
    node('p','Hiermit wird bestätigt, dass'),node('h2',personName(person)),
    node('p','das folgende Modul erfolgreich abgeschlossen hat:'),node('h3',qualificationLabel(module)),
    node('p','Theorie- und Praxisprüfungen bestanden.'),node('p','Abschlussdatum: '+time(completed)));
  printExamDocument(page);
}

  // WinAnsi uses single-byte glyph codes. Octal escaping keeps byte offsets equal to string lengths.
const pdfLiteral=value=>Array.from(String(value).normalize('NFC').replace(/[–—]/g,'-').replace(/’/g,"'"),
    char=>{
      const code=char.charCodeAt(0);
      if(code<32 || code>255) return '?';
      return code>126 || /[()\\]/.test(char) ? '\\'+code.toString(8).padStart(3,'0') : char;
    }).join('');

function certificatePdf(name,module,completed) {
  const wrap=(value,max)=>String(value).split(/\s+/).reduce((lines,word)=>{
    const line=lines.at(-1);
    if(line && (line+' '+word).length<=max) lines[lines.length-1]=line+' '+word;
    else lines.push(word);
    return lines;
  },[]);
  const text=(size,y,value)=>'BT /F1 '+size+' Tf 65 '+y+' Td ('+pdfLiteral(value)+') Tj ET\n';
  const lines=['0.18 0.22 0.15 rg\n','0.38 0.43 0.31 RG 65 741 m 530 741 l S\n',text(13,708,'Ausbildungsübersicht'),
    text(29,638,'Zertifikat zum Modulabschluss'),text(12,580,'Hiermit wird bestätigt, dass')];
  let y=537;
  for(const line of wrap(name,42)) {lines.push(text(22,y,line));y-=29;}
  lines.push(text(12,y-14,'das folgende Modul erfolgreich abgeschlossen hat:'));
  y-=56;
  for(const line of wrap(qualificationLabel(module),57)) {lines.push(text(16,y,line));y-=22;}
  lines.push(text(12,y-21,'Theorie- und Praxisprüfungen bestanden.'),text(12,y-58,'Abschlussdatum: '+time(completed)));
  return buildTrainingPdf([lines.join('')],595,842);
}

function buildTrainingPdf(streams,width,height) {
  const pageIds=streams.map((_,index)=>4+2*index);
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] /Count '+streams.length+' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  streams.forEach((stream,index)=>{
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(pageIds[index]+1)+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  });
  let pdf='%PDF-1.4\n';
  const offsets=objects.map((object,index)=>{
    const offset=pdf.length;
    pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const start=pdf.length;
  return pdf+'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
    +offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')
    +'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
}

const examFilename=value=>value.replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,130);

function saveExamDownload(blob,filename,{onSave}={}) {
  const url=URL.createObjectURL(blob);
  if(blob.type==='application/pdf'){
    const dialog=get('training-pdf-preview');
    const download=get('training-pdf-download'),open=get('training-pdf-open'),frame=dialog.querySelector('iframe');
    const save=get('training-pdf-save-plan'),status=get('training-pdf-save-status');
    download.href=open.href=frame.src=url;download.download=filename;
    download.hidden=!!onSave;save.hidden=!onSave;save.disabled=false;status.textContent='';
    if(onSave)save.onclick=async()=>{
      save.disabled=true;status.textContent='Unterrichtsplan wird gespeichert …';
      try {
        await onSave();
        if(!dialog.open || frame.getAttribute('src')!==url)return;
        status.textContent='PDF an der Buchung gespeichert.';
        download.click();
      }catch(error){
        if(dialog.open && frame.getAttribute('src')===url)
          status.textContent=error.message || 'PDF konnte nicht gespeichert werden.';
      }finally{
        if(dialog.open && frame.getAttribute('src')===url)save.disabled=false;
      }
    };
    dialog.addEventListener('close',()=>{
      frame.removeAttribute('src');save.onclick=null;URL.revokeObjectURL(url);
    },{once:true});
    if(!dialog.open)dialog.showModal();
    return;
  }
  const link=node('a');
  link.href=url;
  link.download=filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function downloadExamCertificate(person,module,completed) {
  const name=personName(person);
  const pdf=new Blob([certificatePdf(name,module,completed)],{type:'application/pdf'});
  saveExamDownload(pdf,examFilename('Zertifikat-'+(module.Nummer || module.Bezeichnung)+'-'+name)+'.pdf');
}

function downloadExamCertificates(run,ready) {
  const files=ready.map(({person,certificate},index)=>{
    const name=personName(person);
    return {name:String(index+1).padStart(3,'0')+'-'+examFilename(name)+'.pdf',pdf:certificatePdf(name,run.module,certificate.date)};
  });
  saveExamDownload(certificateZip(files),examFilename('Zertifikate-'+(run.module.Nummer || run.module.Bezeichnung)+'-'+run.end)+'.zip');
}

examBooking.addEventListener('change',renderExamResults);
examOpenOnly.addEventListener('change',renderExamResults);
examSearch.addEventListener('input',renderExamResults);
get('exams-tab').addEventListener('click',renderExamResults);

function examRetakeLinks(run,entry) {
  return run.details.filter(detail=>ids(entry.row.Feinplanung).includes(detail._id)
    || ids(detail.Ausbildungen).includes(entry.row._id)).map(detail=>detail._id);
}

function openExamRetake(run,person,entries) {
  if(!examAccess() || busy) return;
  const choices=new Map();
  for(const entry of [...entries].sort((a,b)=>examDate(b.row).localeCompare(examDate(a.row)))) {
    const key=examKey(entry.lesson);
    if(finished(entry.row) && examRetakeLinks(run,entry).length && !choices.has(key)) choices.set(key,entry);
  }
  const form=get('exam-retake-form'), select=get('exam-retake-lesson');
  const points=get('exam-retake-points'), date=get('exam-retake-date'), passed=get('exam-retake-passed');
  const output=get('exam-retake-output'), save=get('exam-retake-submit');
  form.reset();
  save.disabled=false;
  output.textContent='';
  get('exam-retake-person').textContent=personName(person)+' · '+run.label;
  const options=[...choices.values()];
  select.replaceChildren(...options.map(entry=>new Option(qualificationLabel(entry.lesson),entry.row._id)));
  const selected=()=>options.find(entry=>entry.row._id===select.value);
  const update=()=>{
    const entry=selected();
    const max=entry && examMax(entry.row,entry.lesson);
    points.max=max>0 ? String(max) : '';
    save.disabled=!(max>0);
    output.textContent=max>0 ? 'Maximal '+examPointsFormat.format(max)+' Punkte' : 'Maximalpunkte fehlen.';
  };
  select.onchange=update;
  update();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!examAccess() || busy || !sdk) return;
    const entry=selected(), score=numberOrNull(points.value);
    const timestamp=date.value;
    if(!entry || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(timestamp) || !validDate(dateKey(timestamp))
      || dateKey(timestamp)>today() || score===null || score<0 || score>examMax(entry.row,entry.lesson)) {
      output.textContent='Bitte einen vergangenen oder heutigen Termin und gültige Punkte eintragen.';
      return;
    }
    await saveExamRetake(run,entry,person,timestamp,score,passed.checked);
  };
  examRetake.showModal();
}

const examMinute=value=>String(value).replace(' ','T').slice(0,16);

async function saveExamRetake(run,entry,person,timestamp,score,passed) {
  const {lesson,row}=entry;
  const links=examRetakeLinks(run,entry);
  const output=get('exam-retake-output'), fieldset=get('exam-retake-fields');
  if(!examAccess() || busy || !sdk || !links.length) return;
  busy=fieldset.disabled=true;
  output.textContent='Nachprüfung wird gespeichert …';
  let accepted=false;
  try {
    const current=await loadTable('Ausbildungen');
    const source=current.get(row._id);
    if(!source || !finished(source) || !ids(source.Unterricht).includes(lesson._id)
      || !ids(source['2Kp Personal_Teilnehmer']).includes(person._id)) {
      throw new Error('Der bisherige Versuch wurde geändert. Bitte aktualisieren.');
    }
    const samePersonAndExam=record=>ids(record['2Kp Personal_Teilnehmer']).includes(person._id)
      && ids(record.Unterricht).some(id=>run.lessons.has(id) && examKey(run.lessons.get(id))===examKey(lesson));
    if(timestamp<=examMinute(examDate(source))) throw new Error('Die Nachprüfung muss nach dem bisherigen Versuch liegen.');
    if([...current.values()].some(record=>!cancelled(record) && samePersonAndExam(record)
      && examMinute(examDate(record))===timestamp)) throw new Error('Für diesen Termin gibt es schon einen Versuch.');
    const maximum=examMax(source,lesson);
    if(!(maximum>0 && score>=0 && score<=maximum)) throw new Error('Die Maximalpunkte wurden geändert. Bitte Eingabe prüfen.');
    const date=timestamp.replace('T',' ');
    const rowData={Status:'Durchgeführt',Beginn:date,Ende:date,
      Ausbildungsbezeichnung:lesson.Bezeichnung,Unterricht:[lesson._id],
      '2Kp Personal_Teilnehmer':[person._id],Feinplanung:links,'Punkte Prüfung':score,'Prüfung bestanden':passed};
    const {data}=await sdk.addRow({tableName:'Ausbildungen',rowData});
    accepted=true;
    const latest=await loadTable('Ausbildungen');
    tables.Ausbildungen=latest;
    const created=latest.get(data?.row?._id);
    if(!created || !samePersonAndExam(created) || !links.every(id=>ids(created.Feinplanung).includes(id))
      || !finished(created) || examMinute(examDate(created))!==timestamp || examScore(created)!==score || examPassed(created)!==passed) {
      throw new Error('Nachprüfung angelegt, aber Zuordnung oder Ergebnis konnten nicht bestätigt werden. Bitte in BwTable prüfen.');
    }
    examRetake.close();
    examOutput.textContent='Nachprüfung gespeichert.';
  } catch(error) {
    output.textContent=(error.message || 'Speichern fehlgeschlagen.')+(accepted ? ' Datensatz vor einer Wiederholung in BwTable prüfen.' : '');
    if(accepted) get('exam-retake-submit').disabled=true;
  } finally {
    busy=fieldset.disabled=false;
    renderExamResults();
  }
}
