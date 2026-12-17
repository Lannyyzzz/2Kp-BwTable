'use strict';
(()=>{
  const access=globalThis.bwAccess, sdk=access.sdk;
  const personTable='2Kp Personal';
  const labels={Reachback:'Reachback',Training:'Training',ARAA:'ARAA'};
  const get=id=>document.getElementById(id);
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
  const button=(text,action)=>{
    const b=el('button',text);b.type='button';b.addEventListener('click',action);return b;
  };
  const names=p=>[p?.Name,p?.Vorname].filter(Boolean).join(', ');
  const searchText=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('de');
  const ids=value=>(Array.isArray(value)?value:value?[value]:[]).map(x=>typeof x==='object'?x?.row_id??x?._id??x?.id:x).filter(Boolean);
  const equal=(a,b)=>a.length===b.length && a.every(id=>b.includes(id));
  const definitions={
    [personTable]:{Name:'0000',Vorname:'j3t1',Zugehörigkeit:'e346'},
    Module:{Bezeichnung:'0000',Nummer:'EqpE',Unterricht_Link:'Zlgf',Ausbilder:'xzet'},
    Unterricht:{Bezeichnung:'0000',Nummer:'a81n',Ausbilder:'esAN','BAZ Module':'VpD7'}
  };
  const affiliationNames={'356609':'Reachback','735513':'Training','110336':'BET 424','244468':'ARAA'};
  let busy=false;
  async function read(table){
    const found=new Map();
    for(let start=0;;){
      const {data}=await sdk.listRows({tableName:table,start,limit:100});
      if(!Array.isArray(data?.results))throw Error('Lesefreigabe für '+table+' prüfen.');
      const metadata=new Map((data.metadata||[]).map(column=>[column.name,column]));
      for(const source of data.results){
        const row={_id:source._id};
        for(const [field,key] of Object.entries(definitions[table])){
          const column=metadata.get(field);
          const raw=source[field]??source[column?.key??key];
          const options=column?.data?.options??column?.options??[];
          const id=raw?.id??raw;
          row[field]=field==='Zugehörigkeit'?(options.find(option=>String(option.id)===String(id))?.name??affiliationNames[id]??raw??''):raw;
        }
        found.set(row._id,row);
      }
      if(data.results.length<100)return found;
      start+=data.results.length;
    }
  }
  function picker(getRows,describe=names){
    const container=el('div'), label=el('label','Person suchen'), input=el('input');
    const matches=el('div'), selected=el('div');
    input.type='search';input.autocomplete='off';label.append(input);
    [matches,selected].forEach(node=>node.className='zuordnung-auswahl');
    const chosen=new Set();
    function draw(){
      const rows=getRows();
      const query=searchText(input.value.trim());
      const results=query?[...rows.values()].filter(row=>!chosen.has(row._id)&&searchText(describe(row)).includes(query))
        .sort((a,b)=>names(a).localeCompare(names(b),'de')).slice(0,8):[];
      const choose=id=>{chosen.add(id);input.value='';draw();input.focus();};
      matches.replaceChildren(...results.map(row=>button(describe(row),()=>choose(row._id))));
      selected.replaceChildren(...[...chosen].filter(id=>rows.has(id)).map(id=>button('× '+describe(rows.get(id)),()=>{chosen.delete(id);draw();input.focus();})));
      input.onkeydown=event=>{
        if(!event.shiftKey && (event.key==='Tab'||event.key==='Enter') && results[0]){
          event.preventDefault();choose(results[0]._id);
        }
      };
    }
    input.addEventListener('input',draw);
    container.append(label,matches,selected);
    return {container,chosen,draw};
  }
  async function apply(status,work,reload){
    if(busy)return;
    busy=true;status.textContent='Wird gespeichert …';
    try{const message=await work();await reload();status.textContent=message;}
    catch(error){
      try{await reload();}catch{}
      status.textContent=(error.message||'Änderung fehlgeschlagen.')+' Bitte den angezeigten Stand prüfen.';
    }finally{busy=false;}
  }
  if(access.has('zugehoerigkeit-zuordnen')){
    const panel=get('bw-affiliation-panel'), status=el('p'),grid=el('div');
    status.setAttribute('role','status');grid.className='zuordnung-grid';
    let people=new Map(),loaded=false;
    const sections=[];
    for(const value of Object.keys(labels)){
      const block=el('section');block.className='card';block.append(el('h3',labels[value]));
      const find=picker(()=>people,p=>names(p)+' · '+(p.Zugehörigkeit||'ohne Zugehörigkeit'));
      const members=el('ul');
      async function change(selected,next){
        if(!selected.length){status.textContent='Bitte zuerst Personen auswählen.';return;}
        const expected=new Map(selected.map(id=>[id,people.get(id)?.Zugehörigkeit]));
        await apply(status,async()=>{
          const latest=await read(personTable);
          for(const [id,previous] of expected){
            if(!latest.has(id) || latest.get(id).Zugehörigkeit!==previous)throw Error('Eine Zugehörigkeit wurde inzwischen geändert.');
          }
          let count=0;
          for(const [id,previous] of expected){
            if(previous===(next??''))continue;
            await sdk.updateRow({tableName:personTable,rowId:id,rowData:{Zugehörigkeit:next}});
            count++;
          }
          const saved=await read(personTable);
          if(selected.some(id=>!saved.has(id)||saved.get(id).Zugehörigkeit!==(next??'')))throw Error('Die Änderung konnte nicht vollständig bestätigt werden.');
          selected.forEach(id=>find.chosen.delete(id));
          return count+' Zuordnungen gespeichert.';
        },load);
      }
      const add=button('Zu '+value+' zuordnen',()=>change([...find.chosen],value));
      block.append(find.container,add,members);grid.append(block);
      sections.push(()=>{
        find.draw();
        members.replaceChildren(...[...people.values()].filter(p=>p.Zugehörigkeit===value && p.Name).sort((a,b)=>names(a).localeCompare(names(b),'de')).map(p=>{
          const row=el('li');row.className='zuordnung-person';
          const remove=button('×',()=>change([p._id],null));
          remove.setAttribute('aria-label',names(p)+' aus '+value+' entfernen');
          row.append(remove,el('span',names(p)));
          return row;
        }));
      });
    }
    async function load(){people=await read(personTable);loaded=true;sections.forEach(draw=>draw());}
    const reload=()=>load().catch(error=>{status.textContent=error.message;});
    panel.append(button('Aktualisieren',()=>{if(!busy)void reload();}),grid,status);
    panel.addEventListener('bw-admin-section-open',()=>{if(!loaded && !busy)void reload();});
  }
  if(access.has('ausbilder-zuordnen')){
    const panel=get('bw-trainers-panel'),status=el('p'),choices=el('div'),overview=el('ul');
    status.setAttribute('role','status');choices.className='zuordnung-grid';
    const targets={Module:new Set(),Unterricht:new Set()}, controls={};
    let data={},loaded=false,parentsOf=new Map(),lessonsByModule=new Map();
    const lessonOnlyLabel=el('label',' Nur Unterrichte zuordnen'), lessonOnly=el('input');
    lessonOnly.type='checkbox';lessonOnlyLabel.className='zuordnung-ohne-modul';
    lessonOnlyLabel.prepend(lessonOnly);
    lessonOnly.addEventListener('change',()=>{
      if(lessonOnly.checked)targets.Unterricht.clear();
      else for(const id of targets.Module)selectModuleLessons(id);
      updateLessons();
    });
    const moduleTargets=()=>lessonOnly.checked ? [] : [...targets.Module].filter(id=>
      [...(lessonsByModule.get(id) ?? [])].every(lessonId=>targets.Unterricht.has(lessonId)));
    const unassignedLabel=el('label',' Ohne Modulzuordnung'), unassigned=el('input');
    unassigned.type='checkbox';unassignedLabel.className='zuordnung-ohne-modul';unassignedLabel.prepend(unassigned);
    for(const [table,title] of [['Module','Module'],['Unterricht','Unterrichte']]){
      const group=el('fieldset'),filter=el('input'),options=el('div');
      group.append(el('legend',title));
      filter.type='search';filter.placeholder=title+' suchen';
      filter.setAttribute('aria-label',filter.placeholder);options.className='zuordnung-ziele';
      if(table==='Module')group.append(unassignedLabel);
      group.append(filter,options);choices.append(group);
      filter.addEventListener('input',()=>drawChoices(table));
      controls[table]={filter,options};
    }
    unassigned.addEventListener('change',updateLessons);
    const find=picker(()=>data[personTable]??new Map());
    const optionName=row=>[row.Nummer,row.Bezeichnung].filter(Boolean).join(' · ');
    function drawSelection(){
      overview.replaceChildren();
      for(const [table,rowIds] of [['Module',moduleTargets()],['Unterricht',targets.Unterricht]])for(const id of rowIds){
        const row=data[table]?.get(id);
        if(!row)continue;
        const people=ids(row.Ausbilder).map(key=>names(data[personTable]?.get(key))||'Person ohne Lesefreigabe');
        overview.append(el('li',optionName(row)+' · '+(people.join(', ')||'Keine Ausbilder')));
      }
    }
    function selectModuleLessons(moduleId){
      for(const id of lessonsByModule.get(moduleId) ?? []){
        if(data.Unterricht?.get(id)?.Bezeichnung)targets.Unterricht.add(id);
      }
    }
    function lessonAllowed(row){
      const parents=parentsOf.get(row._id);
      if(!parents.size)return unassigned.checked || !targets.Module.size;
      if(!targets.Module.size)return !unassigned.checked;
      return [...parents].some(id=>targets.Module.has(id));
    }
    function updateLessons(){
      for(const id of targets.Unterricht){
        const row=data.Unterricht?.get(id);
        if(!row || !lessonAllowed(row))targets.Unterricht.delete(id);
      }
      drawChoices('Unterricht');
      drawSelection();
    }
    function drawChoices(table){
      const {filter,options}=controls[table];
      const query=searchText(filter.value.trim());
      const rows=[...(data[table]?.values() ?? [])]
        .filter(row=>row.Bezeichnung && (table!=='Unterricht' || lessonAllowed(row)) && searchText(optionName(row)).includes(query))
        .sort((a,b)=>optionName(a).localeCompare(optionName(b),'de'));
      options.replaceChildren(...rows.map(row=>{
        const label=el('label'),check=el('input');
        check.type='checkbox';check.checked=targets[table].has(row._id);
        check.addEventListener('change',()=>{
          if(check.checked)targets[table].add(row._id);else targets[table].delete(row._id);
          if(table==='Module'){
            if(check.checked && !lessonOnly.checked)selectModuleLessons(row._id);
            updateLessons();
          }else drawSelection();
        });
        label.append(check,' '+optionName(row));return label;
      }));
      if(!rows.length)options.append(el('p','Keine passenden Einträge.'));
    }
    function moduleLessons(modules,lessons){
      const links=new Map([...modules.values()].map(module=>[module._id,new Set(ids(module.Unterricht_Link))]));
      for(const row of lessons.values()){
        for(const id of ids(row['BAZ Module']))links.get(id)?.add(row._id);
      }
      return links;
    }
    async function load(){
      const tables=Object.keys(definitions);
      data=Object.fromEntries(await Promise.all(tables.map(async table=>[table,await read(table)])));
      lessonsByModule=moduleLessons(data.Module,data.Unterricht);
      parentsOf=new Map([...data.Unterricht.values()].map(row=>[row._id,new Set(ids(row['BAZ Module']))]));
      for(const [moduleId,lessonIds] of lessonsByModule){
        for(const id of lessonIds)parentsOf.get(id)?.add(moduleId);
      }
      loaded=true;find.draw();drawChoices('Module');updateLessons();
    }
    async function change(add){
      const who=[...find.chosen];
      const selected={Module:moduleTargets(),Unterricht:[...targets.Unterricht]};
      if(!who.length || !selected.Module.length && !selected.Unterricht.length){status.textContent='Bitte Ziele und Personen auswählen.';return;}
      await apply(status,async()=>{
        const [modules,lessons]=await Promise.all([read('Module'),read('Unterricht')]);
        const liveLinks=moduleLessons(modules,lessons);
        for(const id of selected.Module){
          if(!modules.has(id) || !equal([...liveLinks.get(id)],[...(lessonsByModule.get(id) ?? [])]))
            throw Error('Die Unterrichte des Moduls wurden geändert. Bitte Auswahl erneut prüfen.');
        }
        const changes=[];
        for(const [table,rows,rowIds] of [['Module',modules,selected.Module],['Unterricht',lessons,selected.Unterricht]]){
          for(const id of rowIds){
            const row=rows.get(id);
            if(!row)throw Error('Ein zugehöriger Unterricht ist nicht lesbar.');
            const previous=ids(row.Ausbilder);
            const next=add?[...new Set([...previous,...who])]:previous.filter(person=>!who.includes(person));
            if(!equal(previous,next))changes.push({table,id,next});
          }
        }
        for(const {table,id,next} of changes)await sdk.updateRow({tableName:table,rowId:id,rowData:{Ausbilder:next}});
        const confirmed={Module:await read('Module'),Unterricht:await read('Unterricht')};
        if(changes.some(({table,id,next})=>!confirmed[table].has(id)||!equal(ids(confirmed[table].get(id).Ausbilder),next)))
          throw Error('Ausbilder konnten nicht vollständig bestätigt werden.');
        who.forEach(id=>find.chosen.delete(id));
        return changes.length+' Zuordnungslisten gespeichert.';
      },load);
    }
    const reload=()=>load().catch(error=>{status.textContent=error.message;});
    panel.append(button('Aktualisieren',()=>{if(!busy)void reload();}),lessonOnlyLabel,choices,overview,find.container,
      button('Hinzufügen',()=>change(true)),button('Entfernen',()=>change(false)),status);
    panel.addEventListener('bw-admin-section-open',()=>{if(!loaded && !busy)void reload();});
  }
})();
