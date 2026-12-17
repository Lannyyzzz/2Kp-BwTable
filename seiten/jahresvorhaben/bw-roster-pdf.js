'use strict';

async function bwRosterPdf(title, project, headers, rows) {
  const {PDFDocument, StandardFonts, rgb} = PDFLib;
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width,height] = [595.28,841.89];
  const margin = 22, size = headers.length > 8 ? 8 : 10, leading = size + 3, padding = 3;
  const weights = headers.map(label => ['Schiffsicherungsausbildung','Zeitraum','Verpflegung','Bereich'].includes(label) ? 1.4 : 1);
  const total = weights.reduce((sum,weight)=>sum+weight,0);
  const columns = weights.map(weight=>(width-2*margin)*weight/total);
  let page, y;
  function wrap(value, font, maxWidth) {
    const lines = [];
    let line = '', lastSpace = -1;
    for (const original of String(value ?? '')) {
      if (original === '\n') {
        lines.push(line);
        line = ''; lastSpace = -1;
        continue;
      }
      let char = original === '\t' ? ' ' : original;
      try { font.encodeText(char); } catch { char = '?'; }
      if (line && font.widthOfTextAtSize(line+char,size)>maxWidth) {
        const split = lastSpace > 0 ? lastSpace : line.length;
        lines.push(line.slice(0,split));
        line = line.slice(split).trimStart();
        lastSpace = line.lastIndexOf(' ');
      }
      if (char === ' ') lastSpace = line.length;
      line += char;
    }
    lines.push(line);
    return lines;
  }
  function drawRow(lines, offset, count, heading) {
    const rowHeight = count*leading+2*padding;
    let x = margin;
    lines.forEach((cell,index)=>{
      const w = columns[index];
      page.drawRectangle({x,y:y-rowHeight,width:w,height:rowHeight,borderWidth:.5,borderColor:rgb(.68,.72,.66),
        color:heading?rgb(.87,.91,.85):rgb(1,1,1)});
      cell.slice(offset,offset+count).forEach((line,i)=>{
        page.drawText(line,{x:x+padding,y:y-padding-size-i*leading,size,font:heading?bold:regular});
      });
      x += w;
    });
    y -= rowHeight;
  }
  const narrowHeadings = {
    Besetzung:'Be-\nsetzung', Dienstgrad:'Dienst-\ngrad', Nachname:'Nach-\nname', Vorname:'Vor-\nname',
    Personalnummer:'Pers.-Nr.', Teileinheit:'Teil-\neinheit',
    Schiffsicherungsausbildung:'Schiff-\nsicherung\nAusbildung', Geschlecht:'Ge-\nschlecht'
  };
  const header = headers.map((label,i)=>wrap(
    headers.length > 8 ? narrowHeadings[label] ?? label : label,bold,columns[i]-2*padding
  ));
  function newPage() {
    page = pdf.addPage([width,height]);
    y = height-margin;
    for(const text of wrap(title+' · '+project,bold,width-2*margin)){
      page.drawText(text,{x:margin,y:y-size,size,font:bold});
      y -= leading;
    }
    y -= 8;
    drawRow(header,0,Math.max(...header.map(cell=>cell.length)),true);
  }
  newPage();
  const pageCapacity=Math.floor((y-margin-2*padding)/leading);
  for(const row of rows) {
    const lines = row.map((value,i)=>wrap(value,regular,columns[i]-2*padding));
    const count = Math.max(...lines.map(cell=>cell.length));
    const available=Math.floor((y-margin-2*padding)/leading);
    if(count<=pageCapacity && count>available) newPage();
    let offset = 0;
    while(offset<count){
      let capacity = Math.floor((y-margin-2*padding)/leading);
      if(capacity<1){newPage(); capacity=Math.floor((y-margin-2*padding)/leading);}
      const chunk = Math.min(capacity,count-offset);
      drawRow(lines,offset,chunk,false);
      offset += chunk;
    }
  }
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
