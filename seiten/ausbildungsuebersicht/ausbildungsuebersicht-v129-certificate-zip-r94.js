'use strict';

const certificateCrcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++) value=(value>>>1)^((value&1) ? 0xedb88320 : 0);
  return value;
});

function certificateCrc(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes) crc=(crc>>>8)^certificateCrcTable[(crc^byte)&255];
  return (crc^0xffffffff)>>>0;
}

// Store small PDFs without compression. The central directory repeats each file's metadata.
function certificateZip(files) {
  if(files.length>65535) throw new Error('Zu viele Zertifikate für ein ZIP.');
  const encoder=new TextEncoder(), data=[], directory=[];
  let offset=0, directorySize=0;
  for(const {name,pdf} of files) {
    const filename=encoder.encode(name), bytes=encoder.encode(pdf);
    const crc=certificateCrc(bytes);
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
  return new Blob([...data,...directory,end.buffer],{type:'application/zip'});
}
