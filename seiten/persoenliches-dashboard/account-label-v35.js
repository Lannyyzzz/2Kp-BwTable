'use strict';
globalThis.bwAccountLabel=(()=>{
  const text=(...values)=>values.find(value=>typeof value==='string' && value.trim())?.trim() || '';
  const personName=person=>[text(person?.Vorname),text(person?.Name)].filter(Boolean).join(' ');
  const displayName=user=>text(user?.display_name,user?.displayName,user?.full_name,user?.fullName,user?.name,user?.nickname);
  function show({user,person,guest=false,unavailable=false,roles=[]}={}){
    const label=document.getElementById('bw-current-user');
    if(!label)return;
    const name=personName(person) || displayName(user) || text(user?.username,user?.user_name);
    label.dataset.accountName=guest || unavailable?'':name;
    label.style.display='';
    const account=document.createElement('span');
    account.textContent=guest?'Gast':unavailable?'Benutzerkonto nicht verfügbar':name?'Angemeldet: '+name:'Angemeldet · Name nicht verfügbar';
    const roleLine=document.createElement('span');
    roleLine.style.display='block';
    roleLine.textContent='Rollen: '+(roles.length?roles.join(', '):'Keine zugewiesen');
    label.replaceChildren(account,roleLine);
    label.hidden=false;
    label.dispatchEvent(new Event('bw-account-name-changed'));
  }
  return {show};
})();
