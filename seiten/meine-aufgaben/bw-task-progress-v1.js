'use strict';

globalThis.bwTaskProgress=(()=>{
  const list=value=>Array.isArray(value)?value:value?[value]:[];
  const ids=value=>list(value).map(link=>link?.row_id ?? link?._id ?? link?.id ?? link).filter(id=>typeof id==='string' && id);
  const memory=new Map();
  const storageKey=(personId,taskId)=>'bwtable-task-reply-seen-v1:'+personId+':'+taskId;

  function digest(text){
    let hash=2166136261;
    for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
    return (hash>>>0).toString(36);
  }

  function progress(task,messages,personId){
    const recipients=new Set(ids(task.Für).filter(id=>id!==personId));
    const received=messages.filter(message=>ids(message.Ersteller).some(id=>recipients.has(id)));
    const responded=new Set(received.flatMap(message=>ids(message.Ersteller)).filter(id=>recipients.has(id)));
    const files=received.some(message=>list(message.Datei).some(file=>!!file?.url));
    const fingerprint=received.length?digest(JSON.stringify(received.map(message=>JSON.stringify([
      message._id,message.Status?.name ?? message.Status,message.Rückgabetext?.text ?? message.Rückgabetext,
      list(message.Datei).map(file=>[file?.name,file?.url,file?.size])
    ])).sort())):'';
    const key=storageKey(personId,task._id);
    let known=memory.get(key);
    try{known=localStorage.getItem(key) ?? known;}catch{}
    return {waiting:recipients.size-responded.size,total:recipients.size,answered:responded.size,files,fingerprint,
      fresh:task.Freigabe==='Veröffentlicht' && !!fingerprint && fingerprint!==known};
  }

  function markSeen(task,messages,personId){
    const {fingerprint}=progress(task,messages,personId);
    if(!fingerprint)return;
    const key=storageKey(personId,task._id);
    memory.set(key,fingerprint);
    try{localStorage.setItem(key,fingerprint);}catch{}
  }

  function label({answered,total,files,fresh}){
    if(!total)return 'Selbst vergeben';
    if(!answered)return 'Vergeben · Rückmeldung ausstehend';
    return (fresh?'Neue Rückmeldung · ':'Rückmeldung · ')+answered+' von '+total+(files?' · Datei dabei':'');
  }

  async function setClosure(sdk,read,task,personId){
    const current=(await read('Aufgaben')).find(row=>row._id===task._id);
    if(!current || !ids(current.Ersteller).includes(personId) || !['Veröffentlicht','Abgeschlossen'].includes(current.Freigabe))
      throw Error('Nur der Auftraggeber darf diese Aufgabe abschließen oder wieder öffnen.');
    if(current.Freigabe!==task.Freigabe)throw Error('Der Aufgabenstatus hat sich geändert. Bitte aktualisieren.');
    const Freigabe=current.Freigabe==='Abgeschlossen'?'Veröffentlicht':'Abgeschlossen';
    const response=await sdk.updateRow({tableName:'Aufgaben',rowId:current._id,rowData:{Freigabe}});
    if(response?.error || response?.data?.error || response?.data?.success===false)
      throw Error('BwTable hat die Statusänderung nicht bestätigt.');
    const updated=(await read('Aufgaben')).find(row=>row._id===current._id);
    if(updated?.Freigabe!==Freigabe)throw Error('Der Aufgabenstatus konnte nicht bestätigt werden. Bitte aktualisieren.');
    return updated;
  }
  return {progress,markSeen,label,setClosure};
})();
