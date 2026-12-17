"use strict";
(() => {
  const versions=[...document.querySelectorAll('.bw-header-version')];
  const account=document.getElementById('bw-current-user');
  const roleText=()=>document.getElementById('roles')?.textContent ||
    [...(account?.children??[])].find(el=>el.textContent.startsWith('Rollen:'))?.textContent || '';
  function renderVersion(){
    const administrator=roleText().replace(/^Rollen:\s*/,'').split(',').some(role=>role.trim().toLowerCase()==='administrator');
    for(const version of versions)version.hidden=!administrator;
  }
  if(account){
    new MutationObserver(renderVersion).observe(account,{subtree:true,childList:true,characterData:true});
    account.addEventListener('bw-account-name-changed',renderVersion);
  }
  renderVersion();
  const identity=document.querySelector('.bw-unified-header .bw-header-identity');
  const text=identity?.lastElementChild;
  if(text&&typeof ResizeObserver==='function'){
    const align=()=>identity.style.setProperty('--basis-mark-width',Math.ceil(text.getBoundingClientRect().height*343/420)+'px');
    new ResizeObserver(align).observe(text);
    align();
  }
})();
