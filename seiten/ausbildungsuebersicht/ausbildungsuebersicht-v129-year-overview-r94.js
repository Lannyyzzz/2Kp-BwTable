'use strict';

schema.Buchungen.Fachbereich=['zs6P',{}];
const yearPicker=get('year-picker');
const yearToday=Number(today().slice(0,4));

function yearBookingDepartments(booking) {
  return distinct(items(booking.Fachbereich).flatMap(value=>{
    const label=display(value);
    return typeof label==='string' ? [label] : [];
  }));
}

function renderTrainingYear() {
  const grid=get('year-grid');
  grid.replaceChildren();
  if(!tables.Buchungen) {
    grid.append(node('p','Buchungen sind noch nicht verfügbar.'));
    return;
  }
  const bookings=sorted(calendarBookings().filter(row=>row.Buchungsart!=='Raumbuchung' && !cancelled(row) && validDate(dateKey(row.Beginn))
    && validDate(dateKey(row.Ende || row.Beginn)) && dateKey(row.Beginn)<=dateKey(row.Ende || row.Beginn)));
  options('year-module',bookings.flatMap(moduleNamesFor));
  options('year-department',bookings.flatMap(yearBookingDepartments));
  const year=String(Number(yearPicker.value) || yearToday);
  const module=get('year-module').value, department=get('year-department').value;
  const visible=bookings.filter(row=>(!module || moduleNamesFor(row).includes(module))
    && (!department || yearBookingDepartments(row).includes(department)));
  for(let month=1;month<=12;month++) {
    const first=year+'-'+String(month).padStart(2,'0')+'-01';
    const next=month===12 ? Number(year)+1+'-01-01' : year+'-'+String(month+1).padStart(2,'0')+'-01';
    const matches=visible.filter(row=>dateKey(row.Beginn)<next && dateKey(row.Ende || row.Beginn)>=first);
    const card=node('section',null,'card year-month');
    card.append(node('h3',new Intl.DateTimeFormat('de-DE',{month:'long',timeZone:'UTC'}).format(new Date(first+'T00:00:00Z'))+' · '+matches.length));
    for(const booking of matches) {
      const button=node('button',null,'year-event');
      button.type='button';
      button.append(node('strong',eventName(booking,false)),node('span',bwWeekNumber(dateKey(booking.Beginn))+' · '+period(booking)+' · '+(booking.Status || 'Status offen'),'meta'));
      button.addEventListener('click',()=>openEvent(booking,false));
      card.append(button);
    }
    if(!matches.length) card.append(node('p','Keine Ausbildungen','meta'));
    grid.append(card);
  }
}

yearPicker.value=String(yearToday);
for(const id of ['year-picker','year-module','year-department']) get(id).addEventListener('change',renderTrainingYear);
for(const [id,step] of [['year-previous',-1],['year-next',1],['year-current',0]]) {
  get(id).addEventListener('click',()=>{
    yearPicker.value=String(step ? Math.max(1900,Math.min(2199,(Number(yearPicker.value) || yearToday)+step)) : yearToday);
    renderTrainingYear();
  });
}
