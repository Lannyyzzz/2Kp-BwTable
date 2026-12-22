'use strict';

Object.assign(schema['2Kp Personal'],{
  Einheit:['eIXB',{'735792':'2./912','145130':'StZg','160294':'4./912','466463':'5./912','839365':'3./912','890306':'FAZS','786714':'1./912','613003':'OKER','99101':'OSTE','61107':'Keine','41645':'932','110010':'931','487052':'ZUST','748376':'KdoAW','898193':'AusbZ CIR','920760':'4./932','956193':'CIMIC','189253':'DZE','807044':'911','568601':'3./911'}],
  Teileinheit:['fJfe',{'304768':'BET I','69996':'BET II','679554':'BET III','702136':'BET IV',
    '118528':'ARAA','423635':'IT-Betrieb','811499':'ML','441271':'KpFü','159035':'DauerKdrg',
    '267998':'Extern','554490':'in Ausbildung','514370':'DZE','949521':'BET V'}],
  'Fachlich Einsatzklar':['Z4R3',{'651829':'Einsatzbereit','173217':'Nicht Einsatzbereit'}],
  Module:['YgPl',{}]
});
Object.assign(schema.Module,{Nummer:['EqpE',{}],Unterricht_Link:['Zlgf',{}]});
schema.Unterricht.Nummer=['a81n',{}];
Object.assign(schema.Ausbildungen,{Nummer:['aQLy',{}],AusbildungsID:['fldL',{}]});
schema.Rollen.Nummer=['PD7Z',{}];

const qualificationText=value=>String(value ?? '').trim().toLocaleLowerCase('de');
const qualificationSort=(a,b)=>String(a).localeCompare(String(b),'de',{numeric:true});
const qualificationLabel=row=>[row.Nummer,row.Bezeichnung].filter(Boolean).join(' · ') || 'Ohne Bezeichnung';

function qualificationLookup(records) {
  const byId=new Map(records.map(row=>[row._id,row]));
  const byNumber=new Map(),byName=new Map();
  for(const record of records) {
    for(const [index,value] of [[byNumber,record.Nummer],[byName,record.Bezeichnung]]) {
      const key=qualificationText(value);
      if(key) index.set(key,index.has(key)?null:record);
    }
  }
  return value=>items(value).flat(Infinity).map(item=>{
    const direct=byId.get(idOf(item));
    if(typeof item==='object' && idOf(item))return direct;
    const text=qualificationText(typeof item==='number'?item:display(item));
    return direct || (text && (byNumber.get(text) || byName.get(text)));
  }).filter(Boolean);
}

function qualificationProfiles() {
  const curriculum=rows('Unterricht'),modules=rows('Module');
  const findLessons=qualificationLookup(curriculum);
  const findModules=qualificationLookup(modules);
  const findRoles=qualificationLookup(rows('Rollen'));
  const dedupe=list=>[...new Map(list.map(row=>[row._id,row])).values()];
  const moduleLessons=new Map(modules.map(module=>[module._id,findLessons(module.Unterricht_Link)]));
  for(const lesson of curriculum) for(const module of findModules(lesson['BAZ Module'])) {
    moduleLessons.get(module._id).push(lesson);
  }
  for(const [key,list] of moduleLessons) moduleLessons.set(key,dedupe(list));
  const completedRecords=rows('Ausbildungen').filter(finished);
  const completedByPerson=new Map();
  for(const record of completedRecords) for(const id of ids(record['2Kp Personal_Teilnehmer'])) {
    if(!completedByPerson.has(id)) completedByPerson.set(id,[]);
    completedByPerson.get(id).push(record);
  }

  return rows('2Kp Personal').filter(person=>person._id && (person.Name || person.Vorname)).map(person=>{
    const recordIds=new Set(ids(person.Ausbildungen));
    const records=dedupe([...(completedByPerson.get(person._id) || []),
      ...completedRecords.filter(record=>recordIds.has(record._id))]);
    const done=dedupe([
      ...findLessons(person['Absolvierte Unterrichte']),
      ...records.flatMap(record=>ids(record.Unterricht).length?findLessons(record.Unterricht):findLessons(record.Nummer))
    ]);
    const doneIds=new Set(done.map(row=>row._id));
    const assignedModules=dedupe(findModules(person.Module));
    const required=dedupe([...findLessons(person['Pflicht Unterrichte']),
      ...assignedModules.flatMap(module=>moduleLessons.get(module._id))]);
    const gaps=required.filter(row=>!doneIds.has(row._id));
    const completeModules=modules.filter(module=>{
      const lessons=moduleLessons.get(module._id);
      return lessons.length && lessons.every(row=>doneIds.has(row._id));
    });
    const missingModules=assignedModules.map(module=>({
      module,lessons:moduleLessons.get(module._id).filter(row=>!doneIds.has(row._id))
    })).filter(entry=>entry.lessons.length);
    const otherCompleted=records.filter(record=>!findLessons(record.Unterricht).length && !findLessons(record.Nummer).length)
      .map(record=>[record.AusbildungsID,record.Ausbildungsbezeichnung].filter(Boolean).join(' · ')).filter(Boolean);
    return {person,done,gaps,completeModules,missingModules,otherCompleted,roles:dedupe(findRoles(person.Rollen)),
      moduleLessons, requiredKnown:person['Pflicht Unterrichte']!=null || person.Module!=null};
  }).sort((a,b)=>qualificationSort(a.person.Name,b.person.Name) || qualificationSort(a.person.Vorname,b.person.Vorname));
}

function readiness(person) {
  const value=qualificationText(person['Fachlich Einsatzklar']);
  if(value==='einsatzbereit') return ['Einsatzbereit','ready'];
  if(value==='nicht einsatzbereit') return ['Nicht einsatzbereit','not-ready'];
  return ['Einsatzbereitschaft offen','unknown'];
}

const readinessOrder=['ready','not-ready','unknown'];
const selectedQualificationUnits=new Set(['2./912']);
const qualificationUnit=person=>person.Einheit || 'Ohne Einheit';

const qualificationDepartment=person=>person.Fachbereich || 'Ohne Fachbereich';

function renderQualificationFilters(people) {
  const filters=[
    ['qualification-units',people.map(qualificationUnit),selectedQualificationUnits],
    ['qualification-departments',[...defaultQualificationDepartments,...people.map(qualificationDepartment)],selectedQualificationDepartments]
  ];
  for(const [id,values,selection] of filters) {
    const controls=get(id);
    controls.replaceChildren(...distinct(values).sort(qualificationSort).map(value=>{
      const label=node('label');
      const input=node('input');input.type='checkbox';input.checked=selection.has(value);
      input.addEventListener('change',()=>{
        if(input.checked) selection.add(value);
        else selection.delete(value);
        renderQualificationOverview();
        [...controls.querySelectorAll('input')].find(item=>item.value===value)?.focus();
      });
      input.value=value;
      label.append(input,' '+value);
      return label;
    }));
  }
}

function groupedLessons(heading,lessons,profile,fallback,offers=null,showLessonOffers=false) {
  const section=node('section',null,'qualification-detail-section');
  section.append(node('h3',heading));
  const groups=new Map();
  const hideUnassigned=get('qualification-hide-unassigned').checked;
  for(const lesson of lessons) {
    const modules=rows('Module').filter(module=>(!offers||profile.missingModules.some(m=>m.module._id===module._id))&&profile.moduleLessons.get(module._id)?.some(row=>row._id===lesson._id));
    if(!modules.length && hideUnassigned) continue;
    for(const module of modules.length ? modules : [null]) {
      const title=module ? qualificationLabel(module) : 'Ohne Modulzuordnung';
      const key=module?._id || 'unassigned';
      if(!groups.has(key)) groups.set(key,{title,module,entries:[]});
      groups.get(key).entries.push(lesson);
    }
  }
  for(const {title,module,entries} of [...groups.values()].sort((a,b)=>qualificationSort(a.title,b.title))) {
    const card=node('article',null,'card');
    card.append(node('h3',title));
    if(offers && module) {
      const dates=moduleQualificationOffers(module,entries,offers);
      card.append(node('p',dates.length ? 'Nächster Modultermin: '+qualificationOfferLabel(dates[0]) : 'Kein Modultermin geplant','meta'));
      if(dates.some(offer=>qualificationRequestable(offer.booking))) {
        const button=node('button','Modultermin anfragen');button.type='button';
        button.addEventListener('click',()=>openQualificationRequests(module,[profile],dates,true,module));
        card.append(button);
      }
    }
    const list=node('ul');
    for(const lesson of entries.sort((a,b)=>qualificationSort(qualificationLabel(a),qualificationLabel(b)))) {
      const item=node('li');
      item.append(node('span',qualificationLabel(lesson)));
      if(offers) {
        const dates=(offers.get(lesson._id) || []).filter(offer=>offer.source!=='Modulzeitraum');
        const exact=dates.filter(offer=>standaloneLessonOffer(offer,lesson) && qualificationRequestable(offer.booking));
        const next=dates[0];
        if(showLessonOffers) item.append(node('p',next ? 'Nächster Termin: '+qualificationOfferLabel(next) : 'Kein Termin geplant','meta'));
        const button=node('button',exact.length ? 'Unterricht nachholen' : 'Nachholtermine prüfen');button.type='button';
        button.addEventListener('click',()=>openQualificationRequests(lesson,[profile],dates,true,null,true));
        item.append(button);
      }
      list.append(item);
    }
    card.append(list);section.append(card);
  }
  if(!groups.size) section.append(node('p',lessons.length && hideUnassigned?'Keine Unterrichte mit Modulzuordnung.':fallback));
  return section;
}

const readinessTrainingFields={
  'comint sprache':{'Grundlagen COMINT Spr':'eao1','Modul A COMINT Spr':'zHm6','Modul B COMINT Spr':'0t8c'},
  'comint terf':{'Grundlagen TErf':'b959','Modul A TErf':'K4Yk','Modul B TErf':'0kbw'},
  'elint':{'Grundlagen ELINT':'e5bg','Modul A ELINT':'tEX0','Modul B1 ELINT':'26h0'},
  'saw':{'Modul A SAW':'2Dff','Modul B1 SAW':'mQda'},
  'ltgderf':{'Modul A SAW':'2Dff','Modul B1 SAW':'mQda'}
};
for(const [name,key] of Object.entries({
  DP_Ausb:'R88z','Sprachausbildung erfüllt':'9Ieq','Russisch SLP':'W9zI','Gültigkeit Russisch SLP':'NChc',
  ...Object.assign({},...Object.values(readinessTrainingFields))
})) schema['2Kp Personal'][name]=[key,{}];

function readinessReasons(person) {
  const department=qualificationText(person.Fachbereich);
  const dp=qualificationText(person.DP_Ausb);
  const reasons=[];
  if(dp==='spezialisierung fehlt') reasons.push('Spezialisierung fehlt');
  else if(dp.startsWith('nicht erfüllt')) reasons.push('Dienstpostenausbildung nicht erfüllt');
  const missing=Object.keys(readinessTrainingFields[department] || {})
    .filter(name=>qualificationText(person[name]).startsWith('nicht erfüllt'));
  if(missing.length) reasons.push('Fachausbildung offen: '+missing.join(', '));
  if(department==='comint sprache') {
    const language=qualificationText(person['Sprachausbildung erfüllt']);
    const expiry=dateKey(person['Gültigkeit Russisch SLP']);
    if(language.startsWith('nicht erfüllt') || validDate(expiry) && expiry<=today()) {
      reasons.push(!qualificationText(person['Russisch SLP'])?'Russisch-SLP fehlt oder ist nicht erfasst'
        : validDate(expiry) && expiry<=today()?'Russisch-SLP abgelaufen':'Gültiger Russisch-SLP fehlt');
    }
  }
  return reasons.length ? reasons : ['Keine konkrete Ursache aus den vorliegenden Feldern erkennbar.'];
}

function openQualificationProfile(profile) {
  if(!internalView) return;
  const {person,done,gaps,completeModules,missingModules,roles,otherCompleted,requiredKnown}=profile;
  const content=get('qualification-profile');
  const [state,color]=readiness(person);
  const badge=node('p',state,'qualification-status');badge.dataset.readiness=color;
  const sortedLabels=list=>list.map(qualificationLabel).sort(qualificationSort);
  const header=node('div',null,'qualification-profile-header');
  const identity=node('div');
  identity.append(node('h2',personName(person)),badge,
    node('p',[person.Einheit,person.Teileinheit,person.Fachbereich].filter(Boolean).join(' · '),'meta'));
  header.append(identity);
  if(color==='not-ready') {
    const note=node('aside',null,'qualification-readiness-note');
    note.append(node('strong','Grund für den Status'));
    for(const reason of readinessReasons(person)) note.append(node('div',reason));
    header.append(note);
  }
  content.replaceChildren(header);
  const moduleSection=node('section',null,'qualification-detail-section');
  moduleSection.append(node('h3','Module'));
  const modules=node('div',null,'grid');
  modules.append(listCard('Offene Pflichtmodule',missingModules.map(entry=>qualificationLabel(entry.module)+' · '+entry.lessons.length+' offen'),'Keine offenen zugewiesenen Module gefunden.'),
    listCard('Abgeschlossene Module',sortedLabels(completeModules),'Kein Modul vollständig abgeschlossen.'));
  moduleSection.append(modules);
  const roleCard=node('section',null,'card qualification-role-card');
  function drawRoles(currentPerson,roles,saved=false) {
    roleCard.replaceChildren(node('h3','Rollen'));
    if(roles.length) {
      const list=node('ul',null,'qualification-role-list');
      for(const role of roles.slice().sort((a,b)=>qualificationSort(qualificationLabel(a),qualificationLabel(b)))) {
        const line=node('li');
        const rating=stars(role);
        const count=rating.match(/★/g)?.length || 0;
        const awarded=node('span',rating ? '★'.repeat(count) || '—' : '', 'qualification-role-stars');
        if(rating) awarded.setAttribute('aria-label',count+(count===1?' Stern':' Sterne'));
        line.append(node('span',qualificationLabel(role)),awarded);
        list.append(line);
      }
      roleCard.append(list);
    } else roleCard.append(node('p','Keine Rollen verfügbar.','empty'));
    if(internalView && approvalVisible) {
      const editor=node('details',null,'qualification-role-editor');
      editor.append(node('summary','Rollen bearbeiten'));
      renderRoles(editor,currentPerson,()=>{
        const updated=qualificationProfiles().find(entry=>entry.person._id===currentPerson._id);
        if(updated) drawRoles(updated.person,updated.roles,true);
      });
      roleCard.append(editor);
    }
    if(saved) {
      const confirmation=node('p','Rollen gespeichert.','meta');
      confirmation.setAttribute('role','status');
      roleCard.append(confirmation);
    }
  }
  drawRoles(person,roles);
  content.append(moduleSection,roleCard);
  const toggle=node('label',null,'qualification-hide-detail');
  const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=get('qualification-hide-unassigned').checked;
  toggle.append(checkbox,' Unterrichte ohne Modulzuordnung ausblenden');
  const dateToggle=node('label',null,'qualification-hide-detail');
  const lessonDates=node('input');lessonDates.type='checkbox';
  dateToggle.append(lessonDates,' Termine je Unterricht anzeigen');
  const lessonsArea=node('div');
  const offers=qualificationOffers(profile.moduleLessons);
  function redrawLessons() {
    const previousOpen=lessonsArea.querySelector('.qualification-open-lessons')?.open;
    const wasOpen=lessonsArea.querySelector('.qualification-completed-lessons')?.open;
    const pending=node('details',null,'card qualification-gap qualification-open-lessons');
    pending.open=previousOpen ?? false;
    pending.append(node('summary','Offene Pflichtunterrichte · '+gaps.length),
      groupedLessons('Nach Modul',gaps,profile,requiredKnown?'Keine offenen Pflichtunterrichte gefunden.':'Pflichtzuordnung nicht verfügbar.',offers,lessonDates.checked));
    const completed=node('details',null,'card qualification-gap qualification-completed-lessons');
    completed.open=Boolean(wasOpen);
    completed.append(node('summary','Absolvierte Unterrichte anzeigen'),
      groupedLessons('Absolvierte Unterrichte',done,profile,'Keine Abschlüsse erfasst.'));
    if(otherCompleted.length) completed.append(listCard('Weitere dokumentierte Abschlüsse',otherCompleted,''));
    lessonsArea.replaceChildren(pending,completed);
  }
  checkbox.addEventListener('change',()=>{
    get('qualification-hide-unassigned').checked=checkbox.checked;
    redrawLessons();
    renderQualificationOverview();
  });
  lessonDates.addEventListener('change',redrawLessons);
  content.append(toggle,dateToggle,lessonsArea);
  redrawLessons();
  const dialog=get('qualification-dialog');
  if(!dialog.open) dialog.showModal();
}

const readinessGaugeGroups={
  Teileinheit:[['ARAA','ARAA'],['BET I','BET I'],['BET II','BET II'],['BET III','BET III'],['BET IV','BET IV']],
  Fachbereich:[['Sprache','COMINT Sprache'],['TaFu','COMINT TaFu'],['ELINT','ELINT'],
    ['TErf','COMINT TErf'],['LtgdErf','LtgdErf'],['SAW','SAW']]
};

const defaultQualificationDepartments=readinessGaugeGroups.Fachbereich.map(([,value])=>value);
const selectedQualificationDepartments=new Set(defaultQualificationDepartments);

function renderReadinessStatistics(people) {
  const target=get('qualification-stats');
  target.replaceChildren();
  for(const [field,groups] of Object.entries(readinessGaugeGroups)) {
    const panel=node('section',null,'qualification-detail-section');
    panel.append(node('h3','Nach '+field));
    const grid=node('div',null,'qualification-gauges');
    for(const [name,value] of groups) {
      const counts=[0,0,0];
      for(const person of people.filter(person=>qualificationText(person[field])===qualificationText(value))) {
        counts[readinessOrder.indexOf(readiness(person)[1])]++;
      }
      const [ready,notReady,unknown]=counts;
      const total=ready+notReady+unknown;
      const card=node('article',null,'card qualification-gauge-card');
      card.append(node('h4',name));
      const gauge=node('div',null,'qualification-gauge');
      const arc=node('div',null,'qualification-gauge-arc');
      gauge.append(arc);
      if(total) {
        arc.style.setProperty('--ready-angle',180*ready/total+'deg');
        arc.style.setProperty('--known-angle',180*(ready+notReady)/total+'deg');
        const needle=node('span',null,'qualification-gauge-needle');
        needle.style.setProperty('--needle-angle',180*ready/total-90+'deg');
        gauge.append(needle);
        const meter=node('meter');meter.min=0;meter.max=total;meter.value=ready;
        meter.className='qualification-sr-only';
        meter.setAttribute('aria-label',name+': Anteil einsatzbereit');
        card.append(meter);
      } else {
        gauge.classList.add('no-data');
        card.append(node('span','Keine Daten','qualification-gauge-empty'));
      }
      gauge.setAttribute('aria-hidden','true');
      const count=node('p',null,'qualification-gauge-count');
      count.append(node('strong',ready+' von '+total),node('span',' einsatzbereit'));
      card.append(gauge,count);
      grid.append(card);
    }
    panel.append(grid);target.append(panel);
  }
}

function renderQualificationOverview() {
  if(!internalView) return;
  const results=get('qualification-results'),gapsResults=get('qualification-gaps'),demand=get('qualification-demand');
  demand.replaceChildren();
  get('qualification-demand-modules').replaceChildren();
  results.replaceChildren();
  gapsResults.replaceChildren();
  const people=rows('2Kp Personal').filter(person=>person._id && (person.Name || person.Vorname));
  renderQualificationFilters(people);
  renderReadinessStatistics(people.filter(person=>selectedQualificationUnits.has(qualificationUnit(person))));
  if(!tables['2Kp Personal']) {
    results.append(node('p','Personaldaten konnten nicht geladen werden.'));
    gapsResults.append(node('p','Personaldaten konnten nicht geladen werden.'));
    demand.append(node('p','Personaldaten konnten nicht geladen werden.'));
    return;
  }
  if(!tables.Unterricht || !tables.Ausbildungen || !tables.Module) {
    const notice='Ausbildungsdaten sind unvollständig. Bitte den Lesezugriff auf Unterricht, Module und Ausbildungen prüfen.';
    results.append(node('p',notice));
    gapsResults.append(node('p',notice));
    demand.append(node('p',notice));
    return;
  }
  const profiles=qualificationProfiles().filter(profile=>selectedQualificationUnits.has(qualificationUnit(profile.person)));
  const offers=qualificationOffers(profiles[0]?.moduleLessons || new Map());
  renderQualificationDemand(profiles,offers);
  const groupMode=get('qualification-group').value;
  const sortMode=get('qualification-sort').value;
  const readinessRank=profile=>readinessOrder.indexOf(readiness(profile.person)[1]);
  const sortRank=profile=>sortMode==='not-ready'?[1,0,2][readinessRank(profile)]:readinessRank(profile);
  if(sortMode) profiles.sort((a,b)=>sortRank(a)-sortRank(b));
  const personQuery=qualificationText(get('qualification-search').value);
  const groups=new Map();
  for(const profile of profiles) {
    const {person}=profile;
    if(!selectedQualificationDepartments.has(qualificationDepartment(person))) continue;
    if(!qualificationText([personName(person),person.Fachbereich,person.Teileinheit].join(' ')).includes(personQuery)) continue;
    const group=groupMode==='readiness' ? readiness(person)[0] : groupMode==='department'
      ? person.Fachbereich || 'Ohne Fachbereich'
      : (person.Name || person.Vorname || '#').slice(0,1).toLocaleUpperCase('de');
    if(!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(profile);
  }
  for(const [name,group] of [...groups].sort(([a,first],[b,second])=>groupMode==='readiness'
    ? sortRank(first[0])-sortRank(second[0]) : qualificationSort(a,b))) {
    const section=node('section',null,'qualification-group'),cards=node('div',null,'grid qualification-cards');
    section.append(node('h3',name),cards);
    for(const profile of group) {
      const {person}=profile;
      const [state,color]=readiness(person);
      const card=node('button',null,'card qualification-card');
      card.type='button';card.dataset.readiness=color;card.setAttribute('aria-haspopup','dialog');
      card.append(node('strong',personName(person)),
        node('span',[person.Fachbereich || 'Ohne Fachbereich',person.Teileinheit || 'Ohne Teileinheit'].join(' · '),'meta'),
        node('span',state,'qualification-status'),
        node('span',profile.done.length+' absolviert · '+(profile.requiredKnown?profile.gaps.length+' Pflichtunterrichte offen':'Pflichtzuordnung offen'),'meta'));
      card.addEventListener('click',()=>openQualificationProfile(profile));
      cards.append(card);
    }
    results.append(section);
  }
  if(!groups.size) results.append(node('p','Keine passenden Personen gefunden.'));

  const type=get('qualification-gap-type').value;
  const trainingQuery=qualificationText(get('qualification-gap-training').value);
  const gapPersonQuery=qualificationText(get('qualification-gap-person').value);
  const reverse=new Map();
  for(const profile of profiles) {
    if(!qualificationText(personName(profile.person)).includes(gapPersonQuery)) continue;
    const add=(kind,row)=>{
      const key=kind+':'+row._id;
      if(!reverse.has(key)) reverse.set(key,{kind,row,profiles:[]});
      reverse.get(key).profiles.push(profile);
    };
    if(type!=='module') for(const row of profile.gaps) {
      if(!get('qualification-hide-unassigned').checked
        || [...profile.moduleLessons.values()].some(lessons=>lessons.some(lesson=>lesson._id===row._id))) add('Unterricht',row);
    }
    if(type!=='lesson') for(const {module} of profile.missingModules) add('Modul',module);
  }
  const reverseGroups=new Map();
  for(const {kind,row,profiles} of [...reverse.values()].sort((a,b)=>qualificationSort(qualificationLabel(a.row),qualificationLabel(b.row)))) {
    const label=qualificationLabel(row);
    const moduleNames=kind==='Unterricht'
      ? rows('Module').filter(module=>profiles[0].moduleLessons.get(module._id)?.some(lesson=>lesson._id===row._id)).map(qualificationLabel)
      : [label];
    const headings=moduleNames.length ? moduleNames : ['Ohne Modulzuordnung'];
    const matchingHeadings=headings.filter(name=>qualificationText(label+' '+name).includes(trainingQuery));
    if(!matchingHeadings.length) continue;
    for(const name of matchingHeadings) {
      if(!reverseGroups.has(name)) {
        const section=node('section',null,'qualification-detail-section');
        section.append(node('h3',name));
        reverseGroups.set(name,section);
      }
      const group=node('details',null,'card qualification-gap');
      group.append(node('summary',label+' · '+kind+' · '+profiles.length+' offen'));
      const list=node('div',null,'toolbar');
      for(const profile of profiles) {
        const button=node('button',personName(profile.person));
        button.type='button';button.addEventListener('click',()=>openQualificationProfile(profile));list.append(button);
      }
      group.append(list);
      if(kind==='Unterricht') {
        const dates=offers.get(row._id) || [];
        if(dates.some(offer=>qualificationRequestable(offer.booking))) {
          const button=node('button','Sammelanfrage');button.type='button';
          button.addEventListener('click',()=>openQualificationRequests(row,profiles,dates));
          group.append(button);
        } else group.append(node('p',dates.length?'Derzeit kein buchbarer Termin.':'Kein Termin geplant.','meta'));
      }
      reverseGroups.get(name).append(group);
    }
  }
  for(const [,section] of [...reverseGroups].sort(([a],[b])=>qualificationSort(a,b))) gapsResults.append(section);
  if(!gapsResults.children.length) gapsResults.append(node('p','Keine offenen Pflichtausbildungen für diese Auswahl gefunden.'));
}

get('qualifications-tab').addEventListener('click',renderQualificationOverview);
for(const id of ['qualification-search','qualification-gap-training','qualification-gap-person']) {
  get(id).addEventListener('input',renderQualificationOverview);
}
for(const id of ['qualification-group','qualification-sort','qualification-gap-type','qualification-hide-unassigned']) {
  get(id).addEventListener('change',renderQualificationOverview);
}
function showQualificationMode(mode) {
  for(const item of ['person','gap','stats','demand']) {
    get('qualification-'+item+'-view').hidden=item!==mode;
    get('qualification-'+item+'-button').setAttribute('aria-pressed',String(item===mode));
  }
}
for(const mode of ['person','gap','stats','demand']) get('qualification-'+mode+'-button').addEventListener('click',()=>showQualificationMode(mode));
