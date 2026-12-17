function base64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return btoa(binary);
}

const encodeText = text => base64(new TextEncoder().encode(text));
const wrap = encoded => encoded.match(/.{1,76}/g)?.join('\r\n') ?? '';

export function makeMail(subject, pdf, filename) {
  // Fold encoded subject words without splitting UTF-8 characters.
  const words = [];
  let chunk = '';
  let size = 0;
  const encoder = new TextEncoder();
  for (const char of subject) {
    const length = encoder.encode(char).length;
    if (size + length > 39) {
      words.push(chunk);
      chunk = '';
      size = 0;
    }
    chunk += char;
    size += length;
  }
  if (chunk) words.push(chunk);
  const title = words.map(word => '=?UTF-8?B?' + encodeText(word) + '?=').join('\r\n ');
  const fallback = filename.replace(/[^a-zA-Z0-9._ -]/g, '_');
  const encodedName = encodeURIComponent(filename).replace(/['()*]/g, char => '%'+char.charCodeAt(0).toString(16));
  const boundary = 'bwtable-' + crypto.randomUUID();
  return new Blob([
    ['X-Unsent: 1', 'Subject: ' + title, 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="' + boundary + '"', '',
      '--' + boundary, 'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64', '', wrap(encodeText('Guten Tag,\r\n\r\nim Anhang finden Sie das Formular.\r\n')),
      '--' + boundary, 'Content-Type: application/pdf', 'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="' + fallback + '";',
      " filename*=UTF-8''" + encodedName, '', wrap(base64(pdf)), '--' + boundary + '--', ''].join('\r\n')
  ], {type:'message/rfc822'});
}
