'use strict';
globalThis.bwWeekNumber=(day)=>{
  const date=new Date(day instanceof Date?day.getTime():String(day).slice(0,10)+'T00:00:00Z');
  if(!Number.isFinite(date.getTime()))return '';
  date.setUTCHours(0,0,0,0);
  date.setUTCDate(date.getUTCDate()+3-((date.getUTCDay()+6)%7));
  const first=new Date(Date.UTC(date.getUTCFullYear(),0,1));
  return 'KW '+String(Math.ceil(((date-first)/86400000+1)/7)).padStart(2,'0');
};
globalThis.bwMarkWeekStart=(cell,day,force=false)=>{
  const date=day instanceof Date?day:new Date(String(day).slice(0,10)+'T00:00:00Z');
  if(!force && date.getUTCDay()!==1)return cell;
  const label=bwWeekNumber(date);
  if(!label)return cell;
  const marker=document.createElement('span');
  marker.className='bw-calendar-week-number';
  marker.textContent=label;
  cell.prepend(marker);
  return cell;
};
