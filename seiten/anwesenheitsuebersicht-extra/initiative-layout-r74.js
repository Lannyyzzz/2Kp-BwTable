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
  const projectTags = [row.BAZ,row['BAZ Modul'],row.Fachbereich].flatMap(initiativeTags);
  if (projectTags.some(tag=>['ausbildung 424','ausb 424','projekt 424','328756','16817','315628'].includes(tag))) {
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
