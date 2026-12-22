function annualUnitCategory(value) {
  const name=String(value?.name??value?.label??value?.display_value??value??'').trim();
  return ({'2./912':'Kompanie','912':'Bataillon','2./912 ARAA':'ARAA','Projekt FDB 424':'Projekt 424'})[name]??(name||'Ohne Einheit');
}

// Shared by the two timeline views.
const initiativeBookingColumns = {'Art':'FM2j','BAZ':'kTpN','BAZ Modul':'ra15','Fachbereich':'zs6P'};
const defaultHiddenInitiatives = ['Bataillon','Kompanie'];

function initiativeTags(value) {
  if (Array.isArray(value)) return value.flatMap(initiativeTags);
  if (value && typeof value === 'object') {
    return ['name','label','display_value','value','id'].flatMap(key=>initiativeTags(value[key]));
  }
  return String(value ?? '').toLocaleLowerCase('de').split(/[,;|\n]+/).map(tag=>tag.trim()).filter(Boolean);
}

function bookingInitiativeCategories(row) {
  const categories = [];
  if (initiativeTags(row.Art).some(tag=>['industrieschulung','409118'].includes(tag))) {
    categories.push('Industrieausbildung');
  }
  const projectTags = initiativeTags(row.Art);
  if (projectTags.some(tag=>['ausbildung 424','ausb 424','projekt 424','659121'].includes(tag))) {
    categories.push('Projekt 424');
  }
  return categories.length ? categories : ['Ausbildung ARAA'];
}

function timelineLanes(events, days, activeOn) {
  const intervals = events.map(event=>{
    const occupied = days.map((day,index)=>activeOn(event,day,index));
    return {event,occupied,first:occupied.indexOf(true),last:occupied.lastIndexOf(true)};
  }).filter(interval=>interval.first!==-1).sort((a,b)=>a.first-b.first || b.last-a.last);
  const lanes = [];
  for (const interval of intervals) {
    let lane = lanes.find(candidate=>candidate.last<interval.first);
    if (!lane) {
      lane = {last:-1,cells:Array(days.length).fill(null)};
      lanes.push(lane);
    }
    lane.last = interval.last;
    interval.occupied.forEach((active,index)=>{if (active) lane.cells[index]=interval.event;});
  }
  return lanes.map(lane=>lane.cells);
}

function annualInitiativeEvents(projects, assignments, linkedIds) {
  const clean=value=>String(value??'').trim();
  const day=value=>{const key=clean(value).slice(0,10); const date=new Date(key+'T00:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(key)&&Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===key?key:'';};
  const normalize=value=>clean(value).toLocaleLowerCase('de').replace(/[^a-z0-9äöüß]/g,'');
  const range=(from,to)=>{
    const start=day(from),end=day(to || from);
    return start&&end&&start<=end?{start,end}:null;
  };
  const periods=new Map();
  for(const row of assignments){
    const interval=row['Besetzung von']&&row['Besetzung bis']?range(row['Besetzung von'],row['Besetzung bis']):null;
    if(!interval)continue;
    for(const id of new Set([...linkedIds(row,'Anzeige'),...linkedIds(row,'Teilnahme')])){
      if(!periods.has(id))periods.set(id,[]);
      periods.get(id).push(interval);
    }
  }
  return projects.flatMap(row=>{
    const title=clean(row.Bezeichnung), bounds=range(row.Beginn,row.Ende);
    if(!title||!bounds)return [];
    const keys=initiativeTags(row.Kategorie).map(normalize);
    const key=keys[0];
    const category=['seefahrt','kdrgbootsyscheck','kdrgbootsystemcheck','kommandierungbootsystemcheck','kommandierungbootsyscheck'].includes(key)?'Einsätze':
      keys.some(tag=>['eu','ferien','schulferien'].includes(tag))?'Ferien':
      ['kompanievorhaben','igfgrüneausbildung','igfgrünermontag','grünermontag','polbil','ausbdurchkp','ausbdurchkompanie','ausbildungdurchkompanie','veranstaltung'].includes(key)?'Kompanievorhaben':'';
    
    const intervals=category==='Einsätze'?(periods.get(row._id)||[]).map(({start,end})=>({
      start:start<bounds.start?bounds.start:start,end:end>bounds.end?bounds.end:end
    })).filter(({start,end})=>start<=end):[];
    const merged=[];
    for(const current of intervals.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end))){
      const last=merged.at(-1);
      const adjacent=last&&Date.parse(current.start)-Date.parse(last.end)<=86400000;
      if(adjacent){if(current.end>last.end)last.end=current.end;}
      else merged.push({...current});
    }
    return (merged.length?merged:[bounds]).map(({start,end})=>({id:row._id,title,projectKind:projectKindName(row.Kategorie),category:"kat:"+projectKindName(row.Kategorie),start,end}));
  });
}

function annualHarborEvents(projects, rows, linkedIds) {
  const seaProjects = new Map(projects.filter(row=>initiativeTags(row.Kategorie).includes('seefahrt')).map(row=>[row._id,row]));
  return rows.flatMap(row=>{
    const project=seaProjects.get(linkedIds(row,'Vorhaben')[0]);
    const start=String(row.Ankunft??row['Hafen beginn']??'').slice(0,10), end=String(row.Abfahrt??row['Hafen ende']??'').slice(0,10);
    const valid=day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day));
    const name=row.Hafen??row.Name;
    if(!project||!name||!valid(start)||!valid(end)||start>end||
      start<String(project.Beginn??'').slice(0,10)||end>String(project.Ende??'').slice(0,10))return [];
    return [{id:row._id,title:name+' · '+project.Bezeichnung,category:"kat:"+projectKindName(project.Kategorie),start,end,harbor:true,sourceLabel:'Hafenplanung'}];
  });
}

const projectKindLabels={"609588": "Seefahrt", "430275": "Kdrg Boot / SysCheck", "697359": "Tagung / Seminar / DR", "557199": "IGF / grüne Ausbildung", "797843": "Ausb. durch Kp", "145076": "Reachback", "135410": "PolBil", "706679": "BAZ", "298581": "Ausb. durch Extern", "682791": "EU", "566483": "Veranstaltung"};
function projectKindName(v){
 const k=Array.isArray(v)?v[0]:v;
 const raw=k?.name??k?.display_value??k?.id??k;
 return projectKindLabels[raw]||String(raw||'Ohne Kategorie');
}
function appendProjectFilters(container,hidden,redraw){
 const box=document.createElement('details'),title=document.createElement('summary');
 const labels=[...Object.values(projectKindLabels),'Ohne Kategorie'];
 title.textContent='Vorhabenkategorien · '+labels.filter(v=>!hidden.has('kat:'+v)).length+' von '+labels.length;
 box.append(title);box.style.flexBasis='100%';
 for(const name of labels){
  const key='kat:'+name,label=document.createElement('label'),x=document.createElement('input');
  x.type='checkbox';x.checked=!hidden.has(key);x.style.width='auto';label.style.cssText='display:inline-flex;align-items:center;margin:6px;gap:5px';
  x.onchange=()=>{if(x.checked)hidden.delete(key);else hidden.add(key);
   try{localStorage.setItem('attendance-hidden-initiatives',JSON.stringify([...hidden]))}catch{}
   redraw();const next=container.querySelector('details');if(next)next.open=true;
  };
  label.append(x,name);box.append(label);
 }
 container.append(box);
}
