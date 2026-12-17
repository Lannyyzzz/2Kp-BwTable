"use strict";

function showBwAccessError(error, phase) {
  const panel = document.getElementById('bw-access-notice');
  const title = document.getElementById('bw-access-title');
  const detail = document.getElementById('bw-access-detail');
  const code = Number(error?.response?.status);
  const message = error?.message || 'Die Freigabe konnte nicht geprüft werden.';
  const denied = code === 401 || code === 403 ||
    /^(?:Das (?:BwTable-)?Konto ist|Das persönliche Dashboard benötigt|Die verknüpfte persönliche Rolle|Für diese Seite (?:fehlt|ist)|Leserechte für)/u.test(message);
  title.textContent = denied ? 'Kein Zugriff' : 'Seite konnte nicht geladen werden';
  detail.textContent = code === 403
    ? (phase ? phase + ' · ' : '') + 'BwTable verweigert den Zugriff. Freigabe in der Seitenkonfiguration prüfen.'
    : code === 401
      ? 'BwTable verlangt eine gültige Anmeldung. Bitte melde dich erneut an.'
      : (!phase ? message : phase + ' · ' + message);
  detail.hidden = false;
  panel.setAttribute('bw-access-state', 'error');
  panel.hidden = false;
}
