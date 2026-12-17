"use strict";
globalThis.makeDashboardWorkspace = function(sdk){
  const host=document.createElement('section');
  const navigation=document.createElement('div'), cards=document.createElement('div');
  const status=document.createElement('p');
  navigation.className='dashboard-subnav dashboard-workspace-nav';
  navigation.setAttribute('aria-label','Freigegebene Abfragen');
  status.setAttribute('role','status');
  host.className='dashboard-workspace';
  host.append(navigation,status,cards);
  const stats=globalThis.basisStats.dashboard(host,navigation,status,cards);
  let entries, access, job=0;
  const opened=new Map();
  async function refresh(){
    navigation.querySelectorAll('details[open]').forEach(other=>other.dispatchEvent(new Event('dismiss')));
    const stamp=++job;
    status.textContent='Abfragen werden geladen …';
    try{
      const config=globalThis.dashboardQueryConfig;
      access={...globalThis.bwAccess.queryAccess(config),sdk};
      await stats?.refresh(access,config);
      const {roleIds,templateIds,listTables}=globalThis.queryTemplateAccess;
      const rows=access.has('personal-vorlagen-laden')?await listTables(sdk,{
        has:access.has,admin:access.admin,templateRoleIds:roleIds(access.assignedRoles),templateIds:templateIds(access.assignedRoles)
      }):[];
      if(stamp!==job)return;
      entries=rows;
      const known=new Set(entries.map(row=>row.id));
      for(const [id,card] of opened)if(!known.has(id)){card.remove();opened.delete(id);}
      const buttons=entries.map(row=>{
        const toggle=document.createElement('button');
        toggle.type='button';toggle.textContent=row.title;
        toggle.setAttribute('aria-pressed',String(opened.has(row.id)&&!opened.get(row.id).hidden));
        toggle.onclick=()=>{
          let card=opened.get(row.id);
          if(card){
            card.hidden=!card.hidden;
            if(!card.hidden)cards.append(card);
          }else{
            card=document.createElement('section');
            card.className='dashboard-query-card';
            const shadow=card.attachShadow({mode:'open'});
            shadow.append(document.getElementById('dashboard-query-template').content.cloneNode(true));
            const style=document.createElement('style');
            const denied=Object.entries(config.features).filter(([code,feature])=>!access.has(code)&&feature.selectors?.length)
              .flatMap(([,feature])=>feature.selectors);
            style.textContent=':host{display:block;color:#222;min-width:0} #abfragen{width:100%;max-width:none;min-width:0;margin-inline:0} #result-table{width:100%;margin-inline:0;text-align:left} #result-table th,#result-table td{text-align:left} #personal-nav,#bw-feedback-open,#personal-favorites,#template-edit-tab,#template-save,#template-update,#template-dialog{display:none!important}'+
              (denied.length?denied.join(',')+'{display:none!important}':'');
            shadow.append(style);
            cards.append(card);
            try{globalThis.mountBasisQuery({root:shadow,access,templateId:row.id,config});}
            catch(error){card.remove();status.textContent=error.message;return;}
            opened.set(row.id,card);
          }
          for(const peer of navigation.querySelectorAll('button[data-query-id]'))
            if(peer.dataset.queryId===row.id)peer.setAttribute('aria-pressed',String(!card.hidden));
        };
        toggle.dataset.queryId=row.id;
        return toggle;
      });
      const pinbar=host.querySelector('.stnav');
      for(const [i,row] of entries.entries())if(row.pin&&pinbar){
        const pin=document.createElement('button');pin.type='button';pin.textContent='▤ '+row.title;pin.style.order=String(1+Number(row.pin));
        pin.onclick=()=>{host.querySelector('.stroot:not(.stnav)').hidden=true;navigation.hidden=cards.hidden=status.hidden=false;buttons[i].onclick()};
        pinbar.append(pin);
      }
      const groups=new Map();
      entries.forEach((row,index)=>{
        for(const page of row.pages?.length?row.pages:['Ohne Seite']){
          if(!groups.has(page))groups.set(page,[]);
          const copy=buttons[index].cloneNode(true);copy.onclick=buttons[index].onclick;
          groups.get(page).push(copy);
        }
      });
      navigation.replaceChildren(...(!pinbar?entries.flatMap((r,i)=>r.pin?[buttons[i]]:[]):[]),...[...groups].sort(([a],[b])=>a.localeCompare(b,'de')).map(([name,items])=>{
        const details=document.createElement('details'), title=document.createElement('summary'), menu=document.createElement('div');
        details.className='dashboard-workspace-group';title.textContent=name;menu.append(...items);details.append(title,menu);
        let pinned=false, listeners;
        function close(){
          listeners?.abort();
          pinned=false;
          details.open=false;
        }
        function show(){
          if(details.open)return;
          navigation.querySelectorAll('details[open]').forEach(other=>other.dispatchEvent(new Event('dismiss')));
          details.open=true;
          listeners=new AbortController();
          const options={signal:listeners.signal,capture:true};
          function position(){
            if(!details.isConnected || !details.getClientRects().length)return close();
            const r=details.getBoundingClientRect();
            const below=innerHeight-r.bottom-8, above=r.top-8;
            const up=below<180 && above>below;
            menu.style.top=up?'auto':'100%';
            menu.style.bottom=up?'100%':'auto';
            menu.style.maxHeight=Math.max(40,up?above:below)+'px';
            menu.style.left=Math.max(8-r.left,Math.min(0,innerWidth-8-r.left-menu.offsetWidth))+'px';
          }
          position();
          const outside=e=>{if(!details.contains(e.target))close()};
          document.addEventListener('pointerdown',outside,options);
          document.addEventListener('click',outside,options);
          document.addEventListener('focusin',outside,options);
          document.addEventListener('keydown',e=>{if(e.key==='Escape'){close();title.focus()}},options);
          window.addEventListener('resize',position,options);
          window.addEventListener('scroll',position,options);
        }
        details.addEventListener('dismiss',close);
        title.addEventListener('click',event=>{event.preventDefault();if(pinned)close();else{show();pinned=true}});
        details.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')show()});
        details.addEventListener('pointerleave',()=>{if(!pinned)close()});
        menu.addEventListener('click',event=>{if(event.target.closest('button'))close()},true);
        return details;
      }));
      status.textContent=entries.length||stats?'':'Für dich sind keine Tabellenabfragen freigegeben.';
    }catch(error){if(stamp===job){navigation.replaceChildren();cards.replaceChildren();opened.clear();status.textContent=error.message;}}
  }
  return {host,refresh};
};
