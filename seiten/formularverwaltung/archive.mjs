const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit'
});

function component(value, fallback, limit) {
  const clean = String(value ?? '').normalize('NFC')
    .replace(/[\x00-\x1f"*:<>?/\\|#%]/g, '-').replace(/\s+/g,' ')
    .replace(/^[. ]+|[. ]+$/g,'');
  return Array.from(clean || fallback).slice(0,limit).join('').replace(/_vti_/gi,'-vti-');
}

export function archiveFilename(form, surname, rank, date = new Date()) {
  const stem = [component(form,'Formular',60),component(surname,'Ohne Nachnamen',45),
    component(rank,'Ohne Dienstgrad',20),dateFormat.format(date)].join(' - ');
  return (/^(?:~\$|\.|CON(?:\.| )|PRN(?:\.| )|AUX(?:\.| )|NUL(?:\.| )|COM[0-9](?:\.| )|LPT[0-9](?:\.| ))/i.test(stem)
    ? '_' + stem : stem) + '.pdf';
}

export function reserveFilename(name, used) {
  const stem = name.slice(0,-4);
  let candidate = name;
  for (let version = 2; used.has(candidate.toLowerCase()); version++) {
    candidate = stem + ' (' + version + ').pdf';
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function saveToDirectory(directory, files, onSaved) {
  const used = new Set();
  for await (const name of directory.keys()) used.add(name.toLowerCase());
  for (const file of files) {
    const name = reserveFilename(file.name,used);
    const handle = await directory.getFileHandle(name,{create:true});
    const writable = await handle.createWritable();
    try {
      await writable.write(file.bytes);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(()=>{});
      throw error;
    }
    onSaved(name);
  }
}

const crcTable = Uint32Array.from({length:256}, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// PDFs already contain compressed streams. Store them as UTF-8 ZIP entries.
export function archiveZip(files) {
  const local = [], central = [];
  let offset = 0, centralSize = 0;
  if (files.length >= 65535) throw Error('Bitte die Auswahl für den ZIP-Download verkleinern.');
  for (const {name, bytes} of files) {
    const filename = new TextEncoder().encode(name);
    if (offset + centralSize + bytes.length + 100 + 2 * filename.length >= 0xffffffff)
      throw Error('Bitte die Auswahl für den ZIP-Download verkleinern.');
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(6,0x0800,true);
    header.setUint16(12,33,true);
    header.setUint32(14,crc32(bytes),true);
    header.setUint32(18,bytes.length,true);
    header.setUint32(22,bytes.length,true);
    header.setUint16(26,filename.length,true);

    const index = new DataView(new ArrayBuffer(46));
    index.setUint32(0,0x02014b50,true);
    index.setUint16(4,20,true);
    new Uint8Array(index.buffer).set(new Uint8Array(header.buffer,4,26),6);
    index.setUint32(42,offset,true);
    local.push(header.buffer,filename,bytes);
    central.push(index.buffer,filename);
    offset += 30+filename.length+bytes.length;
    centralSize += 46+filename.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,centralSize,true);
  end.setUint32(16,offset,true);
  return new Blob([...local,...central,end.buffer],{type:'application/zip'});
}
