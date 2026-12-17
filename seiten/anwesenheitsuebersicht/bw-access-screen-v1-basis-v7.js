"use strict";

function showBwAccessError(error, phase, failureTitle = 'Seite konnte nicht geladen werden') {
  const panel = document.getElementById('bw-access-notice');
  const title = document.getElementById('bw-access-title');
  const detail = document.getElementById('bw-access-detail');
  const code = Number(error?.response?.status ?? error?.status);
  const message = error?.message || 'Die Freigabe konnte nicht geprüft werden.';
  title.textContent = failureTitle;
  detail.textContent = code === 403
    ? 'BwTable verweigert den Zugriff. Bitte die Freigabe in der Seitenkonfiguration prüfen.'
    : code === 401
      ? 'BwTable verlangt eine gültige Anmeldung. Bitte melde dich erneut an.'
      : message;
  detail.textContent = [phase, code >= 400 && code <= 599 ? 'HTTP ' + code : '', detail.textContent].filter(Boolean).join(' · ');
  detail.hidden = false;
  panel.setAttribute('bw-access-state', 'error');
  panel.hidden = false;
}
