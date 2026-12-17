'use strict';

function fineHandoutParticipants(booking,entries){
  const participants=new Map();
  for(const source of [booking,...entries]){
    for(const id of ids(source.Teilnehmer)){
      const person=byRow('2Kp Personal',id);
      if(person)participants.set(id,personName(person));
    }
    for(const entry of String(source['Teilnehmer extern'] ?? '').split(',')){
      const name=entry.trim();
      if(name)participants.set('extern:'+name.toLocaleLowerCase('de'),name);
    }
  }
  return [...participants.values()].sort((a,b)=>a.localeCompare(b,'de'));
}

function fineHandoutFilename(booking,extension='pdf'){
  const name=String(booking.Ausbildungsbezeichnung || 'Ausbildung').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim().slice(0,125);
  const {first,last}=fineRange(booking) || {};
  if(!first)return (name || 'Ausbildung')+'.'+extension;
  return (name || 'Ausbildung')+' - '+time(first)+(first===last?'':' bis '+time(last))+'.'+extension;
}

function isFineHandoutPdf(file,booking){
  return file?.name===fineHandoutFilename(booking) || file?.name?.startsWith('Wochenplan-Ausbildungsuebersicht-');
}

function fineHandoutPdf(booking,entries) {
  const startOfWeek=fineMonday(fineRange(booking).first);
  const weeks=new Map([[startOfWeek,[]]]);
  for(const row of entries) {
    const span=interval(row);
    if(!span) continue;
    const [start,end]=span.map(fineStamp);
    const day=dateKey(start), week=fineMonday(day);
    if(!weeks.has(week)) weeks.set(week,[]);
    weeks.get(week).push({title:eventName(row,true),day,
      start:fineClock(start.slice(11)),end:dateKey(end)>day ? 1440 : fineClock(end.slice(11)),
      resources:fineResourceText(row.Raum,row.Ausbilder,{short:true}),
      lesson:ids(row.Unterrichte).length>0});
  }
  const streams=[];
  const text=(x,y,size,value)=>'0.12 0.16 0.11 rg BT /F1 '+size+' Tf '+x.toFixed(2)+' '+y.toFixed(2)+' Td ('+pdfLiteral(value)+') Tj ET\n';
  const box=(x,y,w,h,fill)=>fill+' rg '+[x,y,w,h].map(value=>value.toFixed(2)).join(' ')+' re f\n';
  const clip=(label,max)=>label.length>max ? label.slice(0,max-3)+'...' : label;
  const blockTimes=block=>fineTime(block.start)+' - '+(block.end===1440?'24:00':fineTime(block.end));
  const textWidth=value=>[...value].reduce((width,character)=>
    width+(/[MW@%]/.test(character)?1 : /[mw]/.test(character)?.92 : /[A-ZÄÖÜ]/.test(character)?.86 : .65),0);
  function cardLines(values,maxWidth){
    const lines=[];
    for(const value of values){
      let line='';
      for(const token of value.split(/\s+/)){
        const next=line ? line+' '+token : token;
        if(line && textWidth(next)>maxWidth){lines.push(line);line=token;}
        else line=next;
      }
      if(line)lines.push(line);
    }
    return lines;
  }
  function blockText(block,x,yTop,yBottom,width){
    const height=yTop-yBottom;
    const topPadding=Math.min(5,height*.16);
    const bottomPadding=Math.min(3,height*.10);
    const available=height-topPadding-bottomPadding;
    let scale=1,title,resources;
    for(;;){
      title=cardLines([block.title],width/(8.5*scale));
      resources=cardLines(block.resources,width/(7*scale));
      const required=(title.length*10+resources.length*8.6)*scale;
      if(required<=available || scale<=.25){
        scale*=Math.min(1,available/required);
        break;
      }
      scale=Math.max(.25,scale*.9);
    }
    const fit=(line,size)=>Math.min(size*scale,width/textWidth(line));
    const parts=[];
    title.forEach((line,i)=>{
      const size=fit(line,8.5);
      parts.push(text(x,yTop-topPadding-i*10*scale-size,size.toFixed(2),line));
    });
    resources.forEach((line,i)=>{
      const size=fit(line,7);
      const baseline=yBottom+bottomPadding+(resources.length-1-i)*8.6*scale;
      parts.push(text(x,baseline,size.toFixed(2),line));
    });
    const extra=available-(title.length*10+resources.length*8.6)*scale;
    if(extra>=9){
      const size=fit(blockTimes(block),7);
      parts.push(text(x,yTop-topPadding-title.length*10*scale-size,size.toFixed(2),blockTimes(block)));
    }
    return parts;
  }
  function participantPages(){
    const names=fineHandoutParticipants(booking,entries);
    const range=fineRange(booking);
    const perPage=28;
    for(let start=0;start<Math.max(1,names.length);start+=perPage){
      const parts=[text(24,560,19,'Vollzähligkeitsliste'),
        text(24,537,11,clip(eventName(booking,false),100)),
        text(24,520,10,time(range.first)+' - '+time(range.last)),
        text(25,492,9,'Anw.'),text(58,492,10,'Name')];
      const page=names.slice(start,start+perPage);
      if(!page.length)parts.push(text(24,465,10,'Keine Teilnehmer eingetragen.'));
      page.forEach((name,index)=>{
        const y=476-index*16;
        parts.push(box(24,y-6,794,.45,'0.77 0.80 0.75'),box(29,y-2,9,9,'0.39 0.43 0.38'),
          box(29.7,y-1.3,7.6,7.6,'1 1 1'),text(58,y,10,name));
      });
      streams.push(parts.join(''));
    }
  }
  for(const [week,blocks] of [...weeks].sort(([a],[b])=>a.localeCompare(b))) {
    if(!blocks.length) continue;
    const weekend=blocks.some(block=>dateKey(block.day)>=advance(week,5));
    const days=Array.from({length:weekend?7:5},(_,i)=>advance(week,i));
    const first=Math.min(420,...blocks.map(block=>Math.floor(block.start/30)*30));
    const last=Math.max(960,...blocks.map(block=>Math.ceil(block.end/30)*30));
    const top=505,bottom=38,left=65,w=750/days.length;
    const y=minute=>top-(minute-first)/(last-first)*(top-bottom);
    const parts=[text(24,560,19,'Unterrichtsplan'),text(24,537,11,clip(eventName(booking,false),110)),
      text(600,550,10,bwWeekNumber(week)+' | '+time(week)+' - '+time(days.at(-1)))];
    const weekdays=['Mo','Di','Mi','Do','Fr','Sa','So'];
    days.forEach((day,index)=>{
      const x=left+w*index;
      parts.push(box(x,top,w-1,19,'0.87 0.91 0.84'),text(x+5,top+6,9,weekdays[index]+' '+time(day)));
      parts.push(box(x,bottom,.65,top-bottom,'0.72 0.76 0.70'));
    });
    const gridLines=[],blockLabels=[];
    for(let minute=first;minute<=last;minute+=30) {
      const height=y(minute),wholeHour=minute%60===0;
      gridLines.push(box(left,height,750,wholeHour?.55:.35,wholeHour?'0.65 0.69 0.64':'0.80 0.83 0.79'),
        text(26,height-3,wholeHour?8:7,minute===1440?'24:00':fineTime(minute)));
    }
    parts.push(...gridLines);
    for(const block of [...blocks].sort((a,b)=>a.day.localeCompare(b.day) || a.start-b.start)) {
      const index=days.indexOf(block.day);
      if(index<0 || block.end<=block.start) continue;
      const x=left+w*index+2,y0=y(block.start),y1=y(block.end),height=y0-y1;
      const gap=Math.min(1.25,height/8);
      const yBottom=y1+gap,yTop=y0-gap;
      const border=Math.min(1.15,(yTop-yBottom)/6);
      parts.push(box(x,yBottom,w-5,yTop-yBottom,block.lesson?'0.25 0.37 0.24':'0.50 0.36 0.19'));
      parts.push(box(x+border,yBottom+border,w-5-2*border,yTop-yBottom-2*border,
        block.lesson?'0.72 0.83 0.68':'0.93 0.84 0.65'));
      blockLabels.push(...blockText(block,x+5,yTop-border,yBottom+border,w-15));
    }
    streams.push([...parts,...blockLabels].join(''));
  }
  if(!streams.length) throw new Error('Keine terminierten Unterrichte für das PDF gefunden.');
  participantPages();
  return buildTrainingPdf(streams,842,595);
}

function fineCalendarText(value) {
  return String(value ?? '').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/([;,])/g,'\\$1');
}

function fineCalendarFold(line,encoder) {
  const parts=[];
  let chunk='',length=0;
  for(const character of line) {
    const size=encoder.encode(character).length;
    if(length+size>75) {parts.push(chunk);chunk=' ';length=1;}
    chunk+=character;length+=size;
  }
  parts.push(chunk);
  return parts.join('\r\n');
}

function fineCalendarModules(booking,row){
  const lessons=ids(row.Unterrichte);
  const related=new Set(lessons.flatMap(id=>ids(byRow('Unterricht',id)?.['BAZ Module'])));
  if(lessons.length)for(const module of rows('Module')){
    if(ids(module.Unterricht_Link).some(id=>lessons.includes(id)))related.add(module._id);
  }
  const booked=ids(booking.Module);
  const matching=booked.filter(id=>related.has(id));
  return labels(matching.length ? matching : booked.length ? booking.Module : [...related],'Module');
}

function fineCalendarRooms(value){
  return distinct(items(value).map(link=>{
    const room=byRow('Räume',idOf(link));
    if(!room)return display(link);
    const number=String(room.RaumNr ?? '').trim();
    const name=String(room['Eindeutiger Name der Ressource'] ?? '').trim();
    const parts=number.match(/^([^-]+)-(.+)$/);
    const location=parts ? 'Gebäude '+parts[1].trim()+', Raum '+parts[2].trim() : number && 'Raum '+number;
    return distinct([location,name]).join(' – ');
  }));
}

function fineCalendarInstructors(value){
  return distinct(ids(value).map(id=>byRow('2Kp Personal',id)).filter(Boolean).map(personName));
}

function isFineHandoutIcs(file,booking){
  return file?.name===fineHandoutFilename(booking,'ics') || file?.name?.startsWith('Outlook-Ausbildungsuebersicht-');
}

function fineHandoutCalendar(booking,entries) {
  const stamp=value=>fineStamp(value).replace(/-/g,'').replace(':','').replace(' ','T')+'00';
  const now=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BwTable Ausbildungsuebersicht//Unterrichtsplan//DE','CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE','TZID:Europe/Berlin',
    'BEGIN:DAYLIGHT','DTSTART:19960331T020000','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'TZOFFSETFROM:+0100','TZOFFSETTO:+0200','TZNAME:CEST','END:DAYLIGHT',
    'BEGIN:STANDARD','DTSTART:19961027T030000','RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'TZOFFSETFROM:+0200','TZOFFSETTO:+0100','TZNAME:CET','END:STANDARD','END:VTIMEZONE'];
  for(const row of entries) {
    const range=interval(row);
    if(cancelled(row) || !range || (booking.Buchungsart!=='Planung' && !ids(row.Unterrichte).length)) continue;
    const modules=fineCalendarModules(booking,row);
    const instructors=fineCalendarInstructors(row.Ausbilder);
    const rooms=fineCalendarRooms(row.Raum);
    const description=[
      eventName(booking,false),
      booking['Buchungs-ID'] && 'Buchungs-ID: '+booking['Buchungs-ID'],
      'Modul: '+(modules.join('; ') || 'Ohne Modulzuordnung'),
      'Ausbilder: '+(instructors.join('; ') || 'Offen'),
      'Raum: '+(rooms.join('; ') || 'Offen')
    ].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT','UID:'+fineCalendarText(booking._id+'-'+row._id+'@ausbildungsuebersicht'),
      'DTSTAMP:'+now,'DTSTART;TZID=Europe/Berlin:'+stamp(range[0]),'DTEND;TZID=Europe/Berlin:'+stamp(range[1]),
      'SUMMARY:'+fineCalendarText(eventName(row,true)),
      'DESCRIPTION:'+fineCalendarText(description));
    if(rooms.length)lines.push('LOCATION:'+fineCalendarText(rooms.join('; ')));
    lines.push('END:VEVENT');
  }
  if(!lines.includes('BEGIN:VEVENT'))throw Error('Keine Unterrichtstermine für die Kalenderdatei gefunden.');
  lines.push('END:VCALENDAR');
  const encoder=new TextEncoder();
  return lines.map(line=>fineCalendarFold(line,encoder)).join('\r\n')+'\r\n';
}

async function uploadFineHandoutFile(file,label=file.name){
  try {
    let attachment;
    try {
      attachment=await sdk.uploadFile({file});
    } catch(error) {
      // Some upload endpoints reject text/calendar while accepting the same .ics bytes as a file.
      const message=String(error.message || '');
      if(file.type!=='text/calendar' || !/\b415\b|unsupported media type/i.test(message))throw error;
      const binaryCalendar=new File([file],file.name,{type:'application/octet-stream'});
      attachment=await sdk.uploadFile({file:binaryCalendar});
    }
    if(!attachment?.url)throw new Error('BwTable hat keine Datei-URL zurückgegeben.');
    // BwTable may append a suffix when the asset filename is already in use.
    return {...attachment,name:file.name};
  } catch(error) {
    const detail=String(error.message || '').replace(/^Failed to get upload link:\s*/i,'');
    throw new Error(label+' konnte nicht hochgeladen werden. '+(detail || 'BwTable hat den Upload nicht bestätigt.'));
  }
}

function generateFineHandoutFile(label,filename,type,content){
  try {return new File([content()],filename,{type});}
  catch(error) {
    throw new Error(label+' konnte nicht erzeugt werden. '+(error.message || 'Bitte die Feinplanung prüfen.'));
  }
}

async function saveFineHandoutAttachments(booking,attachments,replace){
  const latest=(await loadTable('Buchungen')).get(booking._id);
  if(!latest || latest.Status!==booking.Status)throw new Error('Die Buchung wurde während des Uploads geändert.');
  const retained=items(latest.Unterrichtsplan).filter(file=>!replace(file));
  await sdk.updateRow({tableName:'Buchungen',rowId:booking._id,rowData:{Unterrichtsplan:[...retained,...attachments]}});
  tables.Buchungen=await loadTable('Buchungen');
  const attached=items(byRow('Buchungen',booking._id)?.Unterrichtsplan);
  if((!attachments.length && attached.some(replace)) || !attachments.every(attachment=>attached.some(file=>file?.url && new URL(file.url,location.href).href===new URL(attachment.url,location.href).href))){
    throw new Error('Der Anhang konnte in der Buchung nicht bestätigt werden.');
  }
}

async function attachFinePreview(booking,file){
  if(!fineAccess() || !trainingPermission('wochenplan-pdf') || !sdk || busy)throw new Error('Der Wochenplan kann gerade nicht gespeichert werden.');
  busy=true;
  try {
    const attachment=await uploadFineHandoutFile(file);
    await saveFineHandoutAttachments(booking,[attachment],entry=>entry?.name===file.name);
    renderDashboard();renderBookings();
  }finally{busy=false;}
}

async function publishFineHandout(id) {
  setDashboardHandoutPending(id,true);
  const [bookings,details]=await Promise.all([loadTable('Buchungen'),loadTable('Feinplanung')]);
  const booking=bookings.get(id);
  if(!booking || !['Planung abgeschlossen','Durchgeführt'].includes(booking.Status) || !fineRange(booking)) {
    throw new Error('Der Unterrichtsplan kann erst nach Planungsabschluss angehängt werden.');
  }
  tables.Buchungen=bookings;tables.Feinplanung=details;
  const current=detailsFor(booking);
  const entries=current.filter(row=>!cancelled(row) && interval(row));
  const generated=file=>isFineHandoutPdf(file,booking) || isFineHandoutIcs(file,booking);
  if(current.some(fineStoredInPool) && !entries.some(row=>ids(row.Unterrichte).length)
    && (booking.Buchungsart!=='Planung' || !entries.length)){
    if(items(booking.Unterrichtsplan).some(generated))await saveFineHandoutAttachments(booking,[],generated);
    setDashboardHandoutPending(id,false);
    return false;
  }
  if(!entries.length || (booking.Buchungsart!=='Planung' && !entries.some(row=>ids(row.Unterrichte).length)) ||
    entries.some(row=>!['Planung abgeschlossen','Durchgeführt'].includes(row.Status))) {
    throw new Error('Es liegt keine vollständig abgeschlossene Feinplanung vor.');
  }
  const pdf=generateFineHandoutFile('Wochenplan (PDF)',fineHandoutFilename(booking),'application/pdf',
    ()=>fineHandoutPdf(booking,entries));
  const ics=generateFineHandoutFile('Outlook-Kalenderdatei (ICS)',fineHandoutFilename(booking,'ics'),'text/calendar',
    ()=>fineHandoutCalendar(booking,entries));
  const pdfAttachment=await uploadFineHandoutFile(pdf,'Wochenplan (PDF)');
  const calendarAttachment=await uploadFineHandoutFile(ics,'Outlook-Kalenderdatei (ICS)');
  try {
    await saveFineHandoutAttachments(booking,[pdfAttachment,calendarAttachment],
      file=>isFineHandoutPdf(file,booking) || isFineHandoutIcs(file,booking));
  } catch(error) {
    throw new Error('Beide Dateien wurden hochgeladen. Das Speichern an der Buchung konnte nicht bestätigt werden. '+(error.message || ''));
  }
  setDashboardHandoutPending(id,false);
  return true;
}

async function attachFineHandout() {
  if(!fineAccess() || !fineDraft || busy || !sdk) return;
  busy=true;fineSaveNotice('PDF und Outlook-Kalenderdatei werden erstellt …','pending');
  try {
    const published=await publishFineHandout(fineDraft.booking._id);
    fineSaveNotice(published?'Unterrichtsplan und Outlook-Kalenderdatei angehängt.':'Alle Unterrichte liegen im Vorrat.','success');
    renderDashboard();renderBookings();
  } catch(error) {fineSaveNotice((error.message || 'Anhänge konnten nicht gespeichert werden.')+' Über „Unterrichtsplan anhängen / aktualisieren“ kannst du beide Dateien erneut hochladen.','error');}
  finally {busy=false;}
}
