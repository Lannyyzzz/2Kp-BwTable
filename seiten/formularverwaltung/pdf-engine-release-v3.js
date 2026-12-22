'use strict';

globalThis.formPdf=(()=>{
  const {PDFDocument,PDFTextField,PDFCheckBox,PDFDropdown,PDFOptionList,PDFRadioGroup,StandardFonts,degrees}=PDFLib;
  const checkboxType='Checkbox';
  const isChoice=field=>field instanceof PDFDropdown||field instanceof PDFOptionList||field instanceof PDFRadioGroup;

  function hasXfa(doc){return doc.catalog.getAcroForm()?.dict.has(PDFLib.PDFName.of('XFA'))===true;}

  function fields(doc){
    return doc.getForm().getFields().flatMap(field=>{
      let type,options=[];
      if(field instanceof PDFTextField)type='Text';
      if(field instanceof PDFCheckBox)type=checkboxType;
      if(isChoice(field)){type='Auswahl';options=field.getOptions();}
      return type?[{name:field.getName(),type,options}]:[];
    });
  }

  function checked(value){
    const token=value.trim().toLowerCase();
    if(['ja','true','1','x','on'].includes(token))return true;
    if(['nein','false','0','off',''].includes(token))return false;
    throw Error('Für ein Kontrollkästchen bitte Ja oder Nein verwenden.');
  }

  function applyField(form,name,value,fontSize){
    const field=form.getField(name);
    if(field instanceof PDFTextField){if(fontSize)field.setFontSize(fontSize);field.setText(value||undefined);return;}
    if(field instanceof PDFCheckBox){checked(value)?field.check():field.uncheck();return;}
    if(isChoice(field)){
      if(!value){field.clear();return;}
      if(!field.getOptions().includes(value))throw Error('Kein gültiger Auswahlwert: '+value);
      field.select(value);
      return;
    }
    throw Error('Dieser Formularfeldtyp wird nicht unterstützt.');
  }

  function valueOf(value){
    if(value==null)return '';
    if(Array.isArray(value))return value.map(valueOf).filter(Boolean).join(', ');
    if(typeof value==='object')return valueOf(value.display_value??value.text??value.name??value.label??'');
    if(typeof value==='boolean')return value?'Ja':'Nein';
    return String(value);
  }

  async function fill(template,mappings,person,manual,moves={}){
    const doc=await PDFDocument.load(template,{updateMetadata:false});
    if(hasXfa(doc))throw Error('Diese dynamische XFA-Vorlage wird nicht unterstützt.');
    basisSig.native(doc,true);
    const form=doc.getForm();
    const font=await doc.embedFont(StandardFonts.Helvetica);
    for(const field of form.getFields()){
      for(const widget of field.acroField.getWidgets()){
        const ref=doc.context.getObjectRef(widget.dict);
        const id=ref?ref.objectNumber+'R'+(ref.generationNumber||''):'';
        const rect=Object.hasOwn(moves,id)?moves[id]:null;
        if(rect){
          const [x,y,right,top]=rect;
          widget.setRectangle({x,y,width:right-x,height:top-y});
          field.markAsDirty();
        }
      }
    }
    for(const {source,target,size,label,nativeSize} of mappings){
      const row=source.kind==='person'?person:manual;
      const value=valueOf(source.kind==='fixed'?source.key:source.kind==='resolved'?person[source.key]:row[source.key]);
      try{
        if(target.kind==='field'){
          applyField(form,target.name,value,nativeSize?size:undefined);
        }else{
          const {page,x,y,rotation}=target;
          const printable=target.mark?(checked(value)?'X':''):value.replace(/\r?\n/g,' ');
          if(printable)doc.getPage(page-1).drawText(printable,{x,y,rotate:degrees(rotation),size,font});
        }
      }catch(error){throw Error(label+' – '+error.message);}
    }
    if(form.getFields().length){
      form.updateFieldAppearances(font);
      form.flatten({updateFieldAppearances:false});
      for(const page of doc.getPages()){
        const annotations=page.node.Annots();
        if(!annotations)continue;
        // Flatten can leave references to removed field widgets in the page array.
        for(let index=annotations.size()-1;index>=0;index--){
          if(!doc.context.lookup(annotations.get(index)))annotations.remove(index);
        }
      }
    }
    return doc.save();
  }

  async function merge(template,mappings,people,manual,onProgress,moves){
    const output=await PDFDocument.create();
    for(const [index,person] of people.entries()){
      const filled=await fill(template,mappings,person,manual,moves);
      const document=await PDFDocument.load(filled);
      for(const page of await output.copyPages(document,document.getPageIndices()))output.addPage(page);
      onProgress?.(index+1,people.length);
    }
    return output.save();
  }

  function decodeMappings(value){
    const parsed=JSON.parse(value);
    function validTarget(target){
      return target?.kind==='field'&&typeof target.name==='string'||
        target?.kind==='point'&&Number.isInteger(target.page)&&target.page>0&&
        Number.isFinite(target.x)&&Number.isFinite(target.y)&&[0,90,180,270].includes(target.rotation)&&
        (!('mark' in target)||typeof target.mark==='boolean');
    }
    const validMoves=parsed?.moves===undefined||parsed.moves&&typeof parsed.moves==='object'&&
      !Array.isArray(parsed.moves)&&Object.entries(parsed.moves).every(([id,rect])=>/^\d+R\d*$/.test(id)&&
        Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite)&&rect[2]>rect[0]&&rect[3]>rect[1]);
    if((parsed?.signatures!==undefined&&!basisSig.valid(parsed.signatures))||!validMoves||parsed?.version!==1||typeof parsed.pdfSha256!=='string'||!Array.isArray(parsed.mappings)||
      parsed.mappings.some(item=>!item||typeof item.label!=='string'||('nativeSize' in item&&typeof item.nativeSize!=='boolean')||!validTarget(item.target)||
        !['person','manual','fixed','related','record','query'].includes(item.source?.kind)||typeof item.source.key!=='string'||
        (['related','record'].includes(item.source.kind)&&typeof item.source.table!=='string')||
        (item.source.kind==='related'&&(typeof item.source.link!=='string'||!['from','to'].includes(item.source.direction)))||
        (item.source.kind==='record'&&typeof item.source.rowId!=='string')||
        (item.source.kind==='query'&&typeof item.source.queryId!=='string')||
        !Number.isInteger(item.size)||item.size<5||item.size>72)){
      throw Error('Die gespeicherte Zuordnung hat ein unbekanntes oder fehlerhaftes Format.');
    }
    return parsed;
  }
  return {fields,fill,merge,valueOf,decodeMappings,hasXfa};
})();
