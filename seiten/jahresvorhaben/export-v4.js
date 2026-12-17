'use strict';
window.basisExport=async function(format,title,period,rows){
 const modal=document.createElement('dialog'),status=document.createElement('p');
 modal.className='file-dialog';
 const add=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;modal.append(e);return e};
 document.body.append(modal);
 add('h3','Teilnehmerliste · '+format);
 const close=add('button','Schließen'); close.onclick=()=>modal.close();
 modal.append(status);status.textContent='Datei wird erstellt …';
 let url;
 modal.onclose=()=>{modal.remove();if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)};
 modal.showModal();
 try{
  if(!rows.length)throw Error('Bitte zuerst Teilnehmer hinzufügen.');
  const pdf=format==='PDF',ext=pdf?'pdf':'xlsx';
  const file='Teilnehmerliste-'+title.replace(/[^\p{L}\p{N}-]+/gu,'-').slice(0,90)+'.'+ext;
  const labels=['Nr.','Nachname','Vorname','Unterschrift'];
  let blob;
  if(!pdf)blob=bwRosterWorkbook([[title],[period],labels,...rows],'Teilnehmer',['A1:D1','A2:D2']);
  else{
   const doc=await PDFLib.PDFDocument.create();
   const font=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
   const bold=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
   const green=PDFLib.rgb(.22,.29,.17),white=PDFLib.rgb(1,1,1);
   for(let first=0;first<rows.length;first+=23){
    const page=doc.addPage([595,842]);
    const paint=(value,x,y,size,width,f=font,color=green)=>{
     const text=Array.from(String(value).normalize('NFC').replace(/\s+/g,' '),c=>{try{f.encodeText(c);return c}catch{return '?'}}).join('');
     const w=f.widthOfTextAtSize(text,size);
     page.drawText(text,{x,y,size:w>width?size*width/w:size,font:f,color});
    };
    paint('BASIS    /    TEILNEHMERLISTE',35,795,10,430,bold);
    paint(title,35,760,19,520,bold);paint(period,35,736,11,520);
    const line=(data,y,head=false)=>{
     page.drawRectangle({x:35,y,width:525,height:28,color:head?green:white,borderWidth:.5,borderColor:PDFLib.rgb(.76,.8,.73)});
     data.forEach((v,i)=>paint(v,[42,78,244,395][i],y+9,10,[28,153,140,155][i],head?bold:font,head?white:green));
    };
    line(labels,694,true);
    rows.slice(first,first+23).forEach((r,i)=>line(r,666-i*28));
    paint(rows.length+' Teilnehmer',35,26,9,260);
    paint('Seite '+(first/23+1)+' / '+Math.ceil(rows.length/23),474,26,9,86);
   }
   blob=new Blob([await doc.save()],{type:'application/pdf'});
  }
  if(!modal.open)return;
  url=URL.createObjectURL(blob);
  status.textContent='Datei bereit. Zum Speichern den Link auswählen.';
  const link=add('a',file);link.href=url;link.download=file;
  link.onclick=()=>{status.textContent='Falls der Download blockiert wird, nutze eine der Alternativen.'};
  if(window.showSaveFilePicker){
   add('button','Speichern unter …').onclick=async()=>{
    try{const h=await window.showSaveFilePicker({suggestedName:file});const out=await h.createWritable();await out.write(blob);await out.close();status.textContent='Datei gespeichert.'}
    catch(e){if(e.name!=='AbortError')status.textContent='Speichern blockiert. Bitte den Dateilink oder eine Alternative verwenden.'}
   };
  }
  if(pdf){const open=add('a','PDF öffnen / drucken');open.href=url;open.target='_blank';open.rel='noopener';}
  add('button','Tabelle kopieren').onclick=async()=>{
   const area=add('textarea','');area.readOnly=true;
   area.value=[labels,...rows].map(r=>r.map(v=>String(v).replace(/[\r\n\t]/g,' ').replace(/^(\s*[+=@-])/,"'$1")).join('\t')).join('\n');
   area.focus();area.select();
   try{await navigator.clipboard.writeText(area.value);area.remove();status.textContent='Tabelle kopiert.'}catch{status.textContent='Markierte Tabelle mit Strg+C kopieren.'}
  };
  link.focus();
 }catch(e){status.textContent='Export nicht möglich. '+e.message}
};
