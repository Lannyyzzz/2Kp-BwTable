'use strict';
globalThis.bwPageTitle = (() => {
  const normalize=value=>String(value ?? '').trim().toLocaleLowerCase('de');
  const clean=value=>typeof value==='string' ? value.trim().replace(/\s+/g,' ').slice(0,100) : '';
  function parse(value){
    const text=value?.text ?? value;
    if(text==null || text==='')return {};
    if(typeof text!=='string')return null;
    if(!text.trim())return {};
    try{
      const data=JSON.parse(text);
      return data && typeof data==='object' && !Array.isArray(data) ? data : null;
    }catch{return null;}
  }
  function get(value,page){
    const titles=parse(value);
    if(!titles)return '';
    const match=Object.keys(titles).find(key=>normalize(key)===normalize(page));
    return clean(titles[match]);
  }
  function set(value,page,title){
    const titles=parse(value);
    if(!titles)throw Error('Die gespeicherten Angaben in „Seitentitel“ sind ungültig.');
    for(const key of Object.keys(titles))if(normalize(key)===normalize(page))delete titles[key];
    if(clean(title))titles[page]=clean(title);
    return Object.keys(titles).length ? JSON.stringify(titles) : '';
  }
  function resolve(page,assigned){
    const titles=new Set(assigned.filter(entry=>entry.Art==='Rolle').map(entry=>get(entry.Seitentitel,page)).filter(Boolean));
    return titles.size===1 ? [...titles][0] : page;
  }
  return {clean,get,set,resolve};
})();
