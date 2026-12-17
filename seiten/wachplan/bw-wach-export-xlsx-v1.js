'use strict';

const crc32Table=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++) value=(value>>>1)^((value&1) ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes) crc=(crc>>>8)^crc32Table[(crc^byte)&255];
  return (crc^0xffffffff)>>>0;
}

// Store the worksheet and workbook XML parts without compression.
function packageWorkbook(files) {
  if(files.length>65535) throw new Error('Zu viele Dateien für ein ZIP.');
  const encoder=new TextEncoder(), data=[], directory=[];
  let offset=0, directorySize=0;
  for(const {name,contents} of files) {
    const filename=encoder.encode(name), bytes=encoder.encode(contents);
    const crc=crc32(bytes);
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(6,0x800,true);
    local.setUint16(12,33,true);
    local.setUint32(14,crc,true);
    local.setUint32(18,bytes.length,true);
    local.setUint32(22,bytes.length,true);
    local.setUint16(26,filename.length,true);
    const central=new DataView(new ArrayBuffer(46));
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer,4,26),6);
    central.setUint32(42,offset,true);
    data.push(local.buffer,filename,bytes);
    directory.push(central.buffer,filename);
    offset+=30+filename.length+bytes.length;
    directorySize+=46+filename.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  return new Blob([...data,...directory,end.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

function bwWachWorkbook(rows,dayStarts){
  const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const schema='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packageSchema='http://schemas.openxmlformats.org/package/2006/relationships';
  const xml=value=>String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[<>&]/g,
    char=>({'<':'&lt;','>':'&gt;','&':'&amp;'})[char]);
  const cells=rows.map((row,index)=>{
    const rowNumber=index+1;
    const values=row.map((value,column)=>`<c r="${String.fromCharCode(65+column)}${rowNumber}" t="inlineStr"${dayStarts.has(rowNumber)?' s="1"':''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`).join('');
    return `<row r="${rowNumber}">${values}</row>`;
  }).join('');
  return packageWorkbook([
    {name:'[Content_Types].xml',contents:'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name:'_rels/.rels',contents:`<Relationships xmlns="${packageSchema}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
    {name:'xl/workbook.xml',contents:`<workbook xmlns="${schema}" xmlns:r="${office}"><sheets><sheet name="Wachplan" sheetId="1" r:id="rId1"/></sheets></workbook>`},
    {name:'xl/_rels/workbook.xml.rels',contents:`<Relationships xmlns="${packageSchema}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`},
    {name:'xl/styles.xml',contents:`<styleSheet xmlns="${schema}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF879575"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`},
    {name:'xl/worksheets/sheet1.xml',contents:`<worksheet xmlns="${schema}"><cols><col min="1" max="7" width="23" customWidth="1"/></cols><sheetData>${cells}</sheetData></worksheet>`}
  ]);
}
