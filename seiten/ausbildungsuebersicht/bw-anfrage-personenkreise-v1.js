'use strict';

const requestPersonFields={
  einheit:'Einheit',teileinheit:'Teileinheit',zugehoerigkeit:'Zugehörigkeit',
  fachbereich:'Fachbereich',dienstgradgruppe:'DG_Grp'
};
const requestPersonActions={sehen:'sichtbar',buchen:'buchbar'};
const requestPersonCode=(action,field,value)=>
  'anfrage-personen-'+action+':'+field+':'+encodeURIComponent(String(value).trim().toLocaleLowerCase('de'));
function parseRequestPersonCode(code){
  const match=/^anfrage-personen-(sehen|buchen):([a-z]+):(.+)$/.exec(code);
  if(!match || !Object.hasOwn(requestPersonFields,match[2]))return null;
  try{
    const value=decodeURIComponent(match[3]).trim().toLocaleLowerCase('de');
    return value?{action:match[1],field:match[2],value}:null;
  }catch{return null;}
}
