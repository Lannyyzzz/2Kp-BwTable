'use strict';
globalThis.bwCurrentUser=async()=>globalThis.bwAccess?.user ? {user:globalThis.bwAccess.user} : {reason:'Kein angemeldeter Nutzer verfügbar.'};
globalThis.bwCurrentUserUnavailable=()=>{};
const bwIdentityFields=['user_id','username','email','contact_email','id'];
const bwIdentityKeys=value=>(Array.isArray(value)?value:[value]).flatMap(entry=>
  entry && typeof entry==='object' ? bwIdentityFields.map(field=>entry[field]) : [entry])
  .filter(entry=>typeof entry==='string' || typeof entry==='number')
  .map(entry=>String(entry).trim().toLowerCase()).filter(Boolean);
globalThis.bwMatchingPeople=function(user,people){
  const keys=new Set(bwIdentityKeys(user));
  return [...people].filter(person=>bwIdentityKeys(person.Benutzername ?? person['681e']).some(key=>keys.has(key)));
};
