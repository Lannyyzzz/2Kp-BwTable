'use strict';

globalThis.formAccess = (async () => {
  let timer;
  try {
    const demo = new URLSearchParams(location.search).has('demo');
    const session = demo ? null : await Promise.race([
      formData.connect(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Die Zugriffsprüfung hat nach 20 Sekunden keine Antwort erhalten. Bitte die Seite neu laden.')), 20000);
      })
    ]);
    document.getElementById('bw-access-notice').hidden = true;
    document.documentElement.removeAttribute('data-bw-access-pending');
    document.getElementById('status').textContent = 'Vorlagen werden geladen …';
    return {granted: true, session};
  } catch (error) {
    showBwAccessError(error, 'Zugriffsprüfung');
    return {granted: false};
  } finally {
    clearTimeout(timer);
  }
})();
