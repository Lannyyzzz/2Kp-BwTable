'use strict';
globalThis.basisSig=(()=>{
 const {PDFName:N,PDFHexString:H,degrees}=PDFLib;
 const name=N.of;
 function valid(items){
   return Array.isArray(items)&&items.every(s=>s&&typeof s.label==='string'&&s.label.trim()&&
     Number.isInteger(s.page)&&s.page>0&&Array.isArray(s.rect)&&s.rect.length===4&&s.rect.every(Number.isFinite)&&
     s.rect[2]>s.rect[0]&&s.rect[3]>s.rect[1]);
 }
 function native(doc,remove=false){
   const list=[],form=doc.getForm(),pages=doc.getPages();
   for(const field of form.getFields()){
     if(!(field instanceof PDFLib.PDFSignature))continue;
     if(field.acroField.dict.lookup(name('V')))throw Error('Das PDF ist bereits signiert. Bitte eine unsignierte Vorlage verwenden.');
     for(const w of field.acroField.getWidgets()){
       const page=pages.find(p=>p.node.Annots()?.asArray().some(a=>doc.context.lookup(a)===w.dict));
       if(!page)throw Error('Signaturfeld ohne zugehörige Seite: '+field.getName());
       const {x,y,width,height}=w.getRectangle();
       if(width>0&&height>0)list.push({label:field.getName(),page:pages.indexOf(page)+1,rect:[x,y,x+width,y+height]});
       if(remove){
         const a=page.node.Annots();
         for(let i=a.size()-1;i>=0;i--)if(doc.context.lookup(a.get(i))===w.dict)a.remove(i);
       }
     }
     if(remove)form.acroForm.removeField(field.acroField);
   }
   return list;
 }
 async function finish(doc,items){
   if(!valid(items))throw Error('Ungültige Position eines Unterschriftenfeldes.');
   let number=0;
   for(const s of items){
     if(s.mode==='blank')continue;
     const page=doc.getPage(s.page-1),[x,y,r,t]=s.rect,width=r-x,height=t-y;
     if(s.mode==='image'||s.mode==='draw'){
       if(!s.png)throw Error(s.label+' – Unterschrift fehlt.');
       const img=await doc.embedPng(s.png),angle=(page.getRotation().angle%360+360)%360;
       const swap=angle%180!==0,dim=img.scaleToFit(swap?height:width,swap?width:height);
       const dx=dim.width/2,dy=dim.height/2;
       page.drawImage(img,{...dim,x:x+width/2+({0:-dx,90:dy,180:dx,270:-dy})[angle],
        y:y+height/2+({0:-dy,90:-dx,180:dy,270:dx})[angle],rotate:degrees(angle)});
       continue;
     }
     const form=doc.catalog.getOrCreateAcroForm(),ctx=doc.context;
     form.dict.set(name('SigFlags'),ctx.obj(3));
     const ap=ctx.register(ctx.flateStream('0.39 0.47 0.33 RG 0.8 w 0.4 0.4 '+(width-.8).toFixed(2)+' '+(height-.8).toFixed(2)+' re S',
       {Type:'XObject',Subtype:'Form',BBox:[0,0,width,height],Resources:{}}));
     const ref=ctx.register(ctx.obj({Type:'Annot',Subtype:'Widget',FT:'Sig',F:4,Rect:s.rect,P:page.ref,
       T:H.fromText('Signatur_'+(++number)+'_'+s.label.replaceAll('.','_')),TU:H.fromText(s.label),AP:{N:ap}}));
     form.addField(ref);page.node.addAnnot(ref);
   }
   return doc.save({updateFieldAppearances:false});
 }
 return {valid,native,finish};
})();
