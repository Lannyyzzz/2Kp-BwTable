'use strict';

document.addEventListener('DOMContentLoaded', async () => {
  const links = new Map();
  for (const control of document.querySelectorAll('[data-bw-link]')) {
    const name = control.dataset.bwLink.trim().toLowerCase();
    if (!links.has(name)) links.set(name, {matches: 0, url: ''});
    control.addEventListener('click', event => {
      const url = links.get(name).url;
      if (!url) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.open(url, '_blank', 'noopener');
    }, true);
  }
  if (!links.size || window.parent === window || typeof HTMLPageSDK !== 'function') return;

  let timeout;
  async function load() {
    const sdk = globalThis.bwAccess?.sdk ?? new HTMLPageSDK();
    if (sdk !== globalThis.bwAccess?.sdk) await sdk.init();
    for (let start = 0;; start += 100) {
      const {data} = await sdk.listRows({tableName: 'Links', start, limit: 100});
      if (!Array.isArray(data?.results)) throw new Error('Links konnte nicht gelesen werden.');
      const keyFor = name => data.metadata?.find(column => column.name === name)?.key;
      const nameKey = keyFor('Seitenname');
      const urlKey = keyFor('URL-Link');
      for (const row of data.results) {
        const name = row.Seitenname ?? row[nameKey];
        if (typeof name !== 'string') continue;
        const link = links.get(name.trim().toLowerCase());
        if (!link) continue;
        link.matches++;
        const value = row['URL-Link'] ?? row[urlKey];
        if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) continue;
        try {
          const url = new URL(value.trim());
          if (!url.username && !url.password) link.candidate = url.href;
        } catch {
          // A malformed URL leaves the local navigation available.
        }
      }
      if (data.results.length < 100) break;
    }
  }

  try {
    await Promise.race([
      load(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Links lädt zu lange.')), 8000);
      })
    ]);
    for (const link of links.values()) {
      if (link.matches === 1 && link.candidate) link.url = link.candidate;
    }
  } catch (error) {
    console.debug('BwTable-Links sind auf dieser Seite nicht verfügbar.', error?.message);
  } finally {
    clearTimeout(timeout);
  }
}, {once: true});
