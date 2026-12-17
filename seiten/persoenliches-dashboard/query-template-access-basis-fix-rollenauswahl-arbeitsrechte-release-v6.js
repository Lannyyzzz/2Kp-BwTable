"use strict";
globalThis.queryTemplateAccess = (() => {
  const list = value => Array.isArray(value)?value:value==null?[]:[value];
  const ids = value => list(value).flatMap(item=>{
    if(item?.rows)return ids(item.rows);
    const id=typeof item==='object'?item?.row_id??item?._id??item?.id:item;
    return typeof id==='string'?[id]:[];
  });
  const roles = assigned => assigned.filter(role=>role.Art==='Rolle');
  const roleIds = assigned => new Set(roles(assigned).map(role=>role._id).filter(Boolean));
  const templateIds = assigned => new Set(roles(assigned).flatMap(role=>ids(role.Personal_Vorlagen)));
  const normalize=value=>String(value??'').trim().toLocaleLowerCase('de');
  function shareableRoles(definitions,config){
    const pages=new Set([config.page,...(config.pageAliases??[]),'Dashboard'].map(normalize));
    return roles(definitions??[]).filter(role=>role._id&&role.Bezeichung&&
      list(role.Seite).some(page=>pages.has(normalize(page?.name??page))))
      .sort((a,b)=>a.Bezeichung.localeCompare(b.Bezeichung,'de'));
  }
  function visible(row, roleValue, access){
    return access.has('personal-vorlagen-laden') &&
      (access.admin||access.templateIds.has(row._id)||ids(roleValue).some(id=>access.templateRoleIds.has(id)));
  }
  async function listTables(sdk,access){
    const tables=[];
    for(let start=0;;start+=100){
      const response=await sdk.listRows({tableName:'Personal_Vorlagen',start,limit:100});
      const {results,metadata}=response.data??{};
      if(!Array.isArray(results))throw Error('Personal_Vorlagen ist nicht lesbar.');
      const field=(row,name,key)=>row[name]??row[metadata?.find(col=>col.name===name)?.key??key];
      for(const row of results){
        if(!visible(row,field(row,'Zugrifffuer','f8Yf'),access))continue;
        if(![true,1,'true','1'].includes(field(row,'Tabelle','mZB7')))continue;
        if(!list(field(row,'Datei','vnC0')).some(file=>file?.url))continue;
        const title=String(field(row,'Tabellenname','9fFC')||field(row,'Name','0000')||'').trim();
        const pageColumn=metadata?.find(col=>['Seiten','Seite'].includes(col.name));
        const pageOptions=pageColumn?.data?.array_data?.options??pageColumn?.data?.options??[];
        const pages=[...new Set(list(field(row,pageColumn?.name??'Seiten',pageColumn?.key??'93YW')).flat(Infinity).flatMap(value=>{
          const name=pageOptions.find(option=>String(option.id)===String(value?.id??value))?.name??
            value?.name??value?.display_value??value?.label??value;
          if(typeof name!=='string'||!name.trim())return [];
          return pageColumn?.type==='multiple-select'?[name.trim()]:name.trim().split(/\s*[,;]\s*/).filter(Boolean);
        }))];
        if(title&&row._id)tables.push({id:row._id,title,pages,pin:list(field(row,'Datei','vnC0')).map(f=>/^BASIS-Tab-(\d+)-/.exec(f?.name||'')?.[1]).find(Boolean)});
      }
      if(results.length<100)break;
    }
    return tables.sort((a,b)=>a.title.localeCompare(b.title,'de'));
  }
  function editKeys(policy, linked, assigned, fields, hasEdit){
    const edits=new Set();
    if(!hasEdit||!policy||!Array.isArray(policy))return edits;
    const validRoles=new Set(ids(linked).filter(id=>assigned.has(id)));
    for(const entry of policy){
      if(!entry||!validRoles.has(entry.role))continue;
      if(entry.mode==='edit')for(const key of fields)edits.add(key);
      if(entry.mode==='partial'&&Array.isArray(entry.columns))
        for(const key of entry.columns)if(fields.has(key))edits.add(key);
    }
    return edits;
  }
  return {roleIds,templateIds,ids,shareableRoles,visible,listTables,editKeys};
})();
