'use strict';
(()=>{
  const sections=[

    ['bw-access-tab','bw-access-panel','zugriffsmatrix-verwalten'],
    ['bw-review-tab','bw-review-panel','zugriffsmatrix-verwalten'],
    ['bw-feedback-tab','bw-feedback-inbox','feedback-eingang'],
    ['bw-todo-tab','bw-todo-panel','todo-ansehen'],
    ['bw-trainers-tab','bw-trainers-panel','ausbilder-zuordnen'],
    ['bw-affiliation-tab','bw-affiliation-panel','zugehoerigkeit-zuordnen'],
    ['bw-delete-tab','bw-delete-panel','datensaetze-loeschen'],['bw-diagnose-tab','bw-diagnose-panel','systemdiagnose']
  ].map(([tab,panel,feature])=>({
    tab:document.getElementById(tab), panel:document.getElementById(panel),
    allowed:feature==='systemdiagnose'?globalThis.bwAccess.admin===true:globalThis.bwAccess.has(feature)
  }));
  function open(active){
    for(const entry of sections){
      entry.panel.hidden=entry!==active;
      if(entry===active)entry.tab.setAttribute('aria-current','page');
      else entry.tab.removeAttribute('aria-current');
    }
    const feedback=document.getElementById('bw-feedback-inbox');
    feedback.closest('main')?.classList.toggle('bw-feedback-wide',active?.panel===feedback);
    active?.panel.dispatchEvent(new Event('bw-admin-section-open'));
  }
  for(const entry of sections){
    entry.tab.hidden=!entry.allowed;
    if(entry.allowed)entry.tab.addEventListener('click',()=>open(entry));
  }
  const deletion=sections.find(entry=>entry.panel.id==='bw-delete-panel');
  const deleteRoute='#datensaetze-loeschen';
  const fromRoute=()=>open(location.hash===deleteRoute && deletion.allowed ? deletion : sections.find(entry=>entry.allowed));
  for(const entry of sections.filter(entry=>entry.allowed)){
    entry.tab.addEventListener('click',()=>{
      if(entry===deletion && location.hash!==deleteRoute)history.replaceState(null,'',deleteRoute);
      else if(entry!==deletion && location.hash===deleteRoute)history.replaceState(null,'',location.pathname+location.search);
    });
  }
  window.addEventListener('hashchange',fromRoute);
  fromRoute();
})();
